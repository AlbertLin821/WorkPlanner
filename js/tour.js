/* 互動式導覽：聚光框會平滑移動到每一步的目標，並顯示說明卡與上一步／下一步。 */
(function (root) {
  'use strict';
  let active = null;

  function start(steps, opts = {}) {
    if (active) active.end(false);
    let i = 0;
    const mask = document.createElement('div'); mask.className = 'tour-mask';
    const spot = document.createElement('div'); spot.className = 'tour-spot';
    const card = document.createElement('div'); card.className = 'tour-card';
    card.setAttribute('role', 'dialog'); card.setAttribute('aria-modal', 'true'); card.setAttribute('aria-live', 'polite');
    document.body.append(mask, spot, card);
    let target = null;

    function visibleTarget(sel) {
      const el = document.querySelector(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return r.width && r.height ? el : null;
    }

    function place() {
      if (!target) return;
      const pad = 6, vw = innerWidth, vh = innerHeight;
      const r = target.getBoundingClientRect();
      const top = Math.max(4, r.top - pad), left = Math.max(4, r.left - pad);
      const w = Math.min(vw - 8, r.right + pad) - left, h = Math.min(vh - 8, r.bottom + pad) - top;
      Object.assign(spot.style, { top: `${top}px`, left: `${left}px`, width: `${w}px`, height: `${h}px` });
      const cw = card.offsetWidth, ch = card.offsetHeight, gap = 14;
      let ct, cl;
      if (top + h + gap + ch <= vh - 8) ct = top + h + gap;             // 下方
      else if (top - gap - ch >= 8) ct = top - gap - ch;               // 上方
      else if (left + w + gap + cw <= vw - 8) { ct = top + h / 2 - ch / 2; cl = left + w + gap; } // 右側
      else if (left - gap - cw >= 8) { ct = top + h / 2 - ch / 2; cl = left - gap - cw; }        // 左側
      else ct = vh - ch - 12;                                          // 塞不下：貼底
      if (cl === undefined) cl = left + w / 2 - cw / 2;
      card.style.top = `${Math.max(8, Math.min(vh - ch - 8, ct))}px`;
      card.style.left = `${Math.max(8, Math.min(vw - cw - 8, cl))}px`;
    }

    function show(n, dir = 1) {
      i = Math.max(0, Math.min(steps.length - 1, n));
      const step = steps[i];
      if (step.before) step.before();
      target = visibleTarget(step.el);
      if (!target) { // 這一步的目標目前不可見就跳過
        const nx = i + dir;
        if (nx >= 0 && nx < steps.length) return show(nx, dir);
        target = document.body;
      }
      const last = i === steps.length - 1;
      card.innerHTML = `
        <div class="step">步驟 ${i + 1} / ${steps.length}</div>
        <h4></h4><p></p>
        <div class="tour-dots">${steps.map((_, k) => `<i class="${k === i ? 'on' : ''}"></i>`).join('')}</div>
        <div class="tour-btns">
          <button type="button" class="linkbtn" data-act="skip">跳過教學</button>
          <span class="grow"></span>
          ${i > 0 ? '<button type="button" class="action" data-act="prev">上一步</button>' : ''}
          <button type="button" class="action strong" data-act="next">${last ? '開始使用' : '下一步'}</button>
        </div>`;
      card.querySelector('h4').textContent = step.title;
      card.querySelector('p').textContent = step.text;
      requestAnimationFrame(place);
      card.querySelector('[data-act="next"]').focus({ preventScroll: true });
    }

    function end(done = true) {
      removeEventListener('resize', place);
      document.removeEventListener('keydown', onKey, true);
      mask.remove(); spot.remove(); card.remove();
      active = null;
      if (opts.onEnd) opts.onEnd(done);
    }

    function onKey(e) {
      if (e.key === 'Escape') { e.preventDefault(); end(); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); i === steps.length - 1 ? end() : show(i + 1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); show(i - 1, -1); }
    }

    card.addEventListener('click', e => {
      const act = e.target.closest('[data-act]');
      if (!act) return;
      if (act.dataset.act === 'skip') end();
      else if (act.dataset.act === 'prev') show(i - 1, -1);
      else if (i === steps.length - 1) end(); else show(i + 1);
    });
    addEventListener('resize', place);
    document.addEventListener('keydown', onKey, true);
    active = { end };
    show(0);
  }

  root.Tour = { start };
})(window);
