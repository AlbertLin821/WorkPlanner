/* 介面邏輯：月曆、當日時段、排班明細、限制設定、教學啟動 */
(() => {
  'use strict';
  const R = window.Rules, St = window.Store;
  const { pad, WEEKDAYS } = R;
  const $ = id => document.getElementById(id);
  const PRESET_SHIFTS = ['早班', '中班', '晚班', '假日班', '值班'];
  const MONTH_ZH = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二'];
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const timeRange = h => `${pad(h)}:00–${pad(h + 1)}:00`;
  const isMobile = () => matchMedia('(max-width:760px)').matches;

  function nowTaipei() {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Taipei', year: 'numeric', month: 'numeric', day: 'numeric' })
      .formatToParts(new Date()).filter(p => p.type !== 'literal');
    const p = Object.fromEntries(parts.map(x => [x.type, +x.value]));
    return { y: p.year, m: p.month, d: p.day };
  }
  const today = nowTaipei();

  /* ---------- 狀態 ---------- */
  let storage;
  try { storage = window.localStorage; storage.getItem('x'); } catch (e) { storage = { getItem: () => null, setItem() {} }; }
  const state = St.loadState(storage);
  let view = state.view || { y: today.y, m: today.m };
  let cur = St.getMonth(state, view.y, view.m);
  let activeDay = 1;
  const filters = new Set();

  const S = () => state.settings;
  const persist = () => { state.view = { ...view }; St.saveState(storage, state); };
  const total = () => Object.values(cur.plan).reduce((a, v) => a + v.length, 0);
  const dayLabels = d => cur.labels[d] || [];
  const isThisMonth = () => view.y === today.y && view.m === today.m;

  let toastTimer;
  function notify(msg) {
    const t = $('toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
  }

  function defaultActiveDay() {
    if (isThisMonth()) return today.d;
    const days = R.daysInMonth(view.y, view.m);
    for (let d = 1; d <= days; d++) if (!R.isClosedDay(S(), view.y, view.m, d)) return d;
    return 1;
  }

  function setMonth(y, m) {
    while (m < 1) { m += 12; y--; }
    while (m > 12) { m -= 12; y++; }
    view = { y, m };
    cur = St.getMonth(state, y, m);
    activeDay = defaultActiveDay();
    filters.clear();
    persist(); render();
  }

  /* ---------- 月份選擇 ---------- */
  let popYear = view.y;
  function renderMonthPop() {
    $('popYear').textContent = `${popYear} 年`;
    const box = $('popMonths'); box.replaceChildren();
    for (let m = 1; m <= 12; m++) {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = `${m} 月`;
      if (popYear === view.y && m === view.m) b.classList.add('on');
      if (popYear === today.y && m === today.m) b.classList.add('now');
      b.addEventListener('click', () => { closeMonthPop(); setMonth(popYear, m); });
      box.append(b);
    }
  }
  function openMonthPop() { popYear = view.y; renderMonthPop(); $('monthPop').hidden = false; $('monthLabel').setAttribute('aria-expanded', 'true'); }
  function closeMonthPop() { $('monthPop').hidden = true; $('monthLabel').setAttribute('aria-expanded', 'false'); }
  $('monthLabel').addEventListener('click', e => { e.stopPropagation(); $('monthPop').hidden ? openMonthPop() : closeMonthPop(); });
  $('monthPop').addEventListener('click', e => e.stopPropagation());
  document.addEventListener('click', closeMonthPop);
  $('popPrevYear').addEventListener('click', () => { popYear--; renderMonthPop(); });
  $('popNextYear').addEventListener('click', () => { popYear++; renderMonthPop(); });
  $('prevMonth').addEventListener('click', () => setMonth(view.y, view.m - 1));
  $('nextMonth').addEventListener('click', () => setMonth(view.y, view.m + 1));
  $('todayBtn').addEventListener('click', () => setMonth(today.y, today.m));

  /* ---------- 頂列與統計 ---------- */
  function renderHeader() {
    $('monthLabel').textContent = `${view.y} 年 ${view.m} 月`;
    $('calTitle').textContent = `${MONTH_ZH[view.m - 1]}月`;
    $('todayBtn').hidden = isThisMonth();
    document.title = `${view.y} 年 ${view.m} 月｜工讀排班`;
  }
  function renderMetrics() {
    const n = total();
    $('selectedTotal').textContent = n;
    $('remaining').textContent = Math.max(0, cur.target - n);
    $('workdays').textContent = Object.values(cur.plan).filter(a => a.length).length;
    let cap = 0;
    const days = R.daysInMonth(view.y, view.m);
    for (let d = 1; d <= days; d++) cap += R.maxHours(S(), view.y, view.m, d, cur.plan[d] || []);
    $('capacity').textContent = cap;
    $('progress').style.width = `${cur.target ? Math.min(n / cur.target * 100, 100) : 0}%`;
    if (document.activeElement !== $('targetInput')) $('targetInput').value = cur.target;
  }
  $('targetInput').addEventListener('input', () => {
    cur.target = Math.max(0, Math.min(300, Math.round(Number($('targetInput').value) || 0)));
    persist(); renderMetrics(); renderDetail(); renderTable();
  });
  $('targetInput').addEventListener('blur', () => { $('targetInput').value = cur.target; });

  function renderRulesSummary() {
    const s = S();
    const first = R.ymd(view.y, view.m, 1), last = R.ymd(view.y, view.m, R.daysInMonth(view.y, view.m));
    const semOverlap = (!s.semester.start || last >= s.semester.start) && (!s.semester.end || first <= s.semester.end);
    const prefix = `${R.ymd(view.y, view.m, 1).slice(0, 7)}-`;
    const blocked = s.blockedDates.filter(x => x.startsWith(prefix)).length;
    const parts = [
      semOverlap ? `課表 ${s.courses.length} 段` : '本月非學期，不套用課表',
      `禁排 ${blocked} 天${s.allowWeekend ? '' : '＋週末'}`,
      `${pad(s.dayStart)}–${pad(s.dayEnd)} 點`,
      `連續 ${s.maxStreak}h 休 ${s.restHours}h`,
      `每日 ≤ ${s.maxDaily}h`
    ];
    $('rulesSummary').textContent = parts.join(' · ');
  }

  function renderConflicts() {
    const list = R.conflicts(S(), view.y, view.m, cur.plan);
    $('conflictBar').hidden = !list.length;
    if (list.length) {
      const days = new Set(list.map(x => x.d)).size;
      $('conflictText').textContent = `有 ${list.length} 個已排時段（${days} 天）與目前限制衝突，已用紅點標示。`;
    }
    return list;
  }
  $('fixConflicts').addEventListener('click', () => {
    const list = R.conflicts(S(), view.y, view.m, cur.plan);
    for (const { d, h } of list) {
      cur.plan[d] = cur.plan[d].filter(x => x !== h);
      if (!cur.plan[d].length) delete cur.plan[d];
    }
    persist(); render(); notify(`已移除 ${list.length} 個衝突時段。`);
  });

  /* ---------- 月曆 ---------- */
  function renderCalendar() {
    const s = S(), grid = $('calendar'); grid.replaceChildren();
    const { offset, days } = R.monthGrid(view.y, view.m);
    const cells = Math.ceil((offset + days) / 7) * 7;
    grid.style.setProperty('--rows', cells / 7);
    const conflictDays = new Set(R.conflicts(s, view.y, view.m, cur.plan).map(x => x.d));
    for (let i = 0; i < offset; i++) { const b = document.createElement('div'); b.className = 'day blank'; grid.append(b); }
    for (let d = 1; d <= days; d++) {
      const picked = (cur.plan[d] || []).length;
      const closed = R.isClosedDay(s, view.y, view.m, d);
      const avail = [];
      for (let h = s.dayStart; h < s.dayEnd; h++) if (!R.whyUnavailable(s, view.y, view.m, d, h)) avail.push(h);
      const cap = R.maxHours(s, view.y, view.m, d, cur.plan[d] || []);
      const matches = !filters.size || dayLabels(d).some(n => filters.has(n));
      const b = document.createElement('button'); b.type = 'button';
      b.className = 'day' + (activeDay === d ? ' active' : '') + (closed ? ' off' : '') + (picked ? ' picked' : '') + (matches ? '' : ' dim') + (conflictDays.has(d) ? ' conflict' : '');
      b.dataset.day = d;
      b.setAttribute('aria-label', `${view.m}月${d}日 星期${WEEKDAYS[R.dayOfWeek(view.y, view.m, d)]}，已排 ${picked} 小時`);
      const isToday = isThisMonth() && today.d === d;
      const ranges = R.toRanges(avail).map(x => `${pad(x.start)}–${pad(x.end)}`).join(' ');
      const tags = dayLabels(d);
      let foot;
      if (tags.length) foot = `<span class="foot tagline">${tags.map(esc).join('・')}${picked ? ` · ${picked}h` : ''}</span>`;
      else if (picked) foot = `<span class="foot has">已排 ${picked}h</span>`;
      else foot = `<span class="foot">${closed ? '—' : (cap ? `可加 ${cap}h` : '不可加')}</span>`;
      b.innerHTML = `<span class="date">${d}${isToday ? '<span class="today">今天</span>' : ''}</span>` +
        `<span class="slots">${closed ? closed : (avail.length ? ranges : '無時段')}</span>` + foot;
      b.addEventListener('click', () => {
        activeDay = d; setSideTab('day');
        if (isMobile()) setMobileView('day');
        render();
      });
      grid.append(b);
    }
    for (let i = offset + days; i < cells; i++) { const b = document.createElement('div'); b.className = 'day blank'; grid.append(b); }
  }

  /* ---------- 當日時段 ---------- */
  function hourState(d, h, picked) {
    const s = S();
    const chosen = picked.includes(h);
    const reason = R.whyUnavailable(s, view.y, view.m, d, h);
    if (chosen) return reason ? { cls: 'chosen conflict', desc: `衝突：${reason}`, block: false } : { cls: 'chosen', desc: '已排', block: false };
    if (reason) return { cls: 'blocked', desc: reason, block: true };
    if (!R.validHours(s, [...picked, h].sort((a, b) => a - b))) {
      return { cls: 'blocked', desc: picked.length >= s.maxDaily ? `單日滿 ${s.maxDaily}h` : `須休息 ${s.restHours}h`, block: true };
    }
    if (cur.target > 0 && total() >= cur.target) return { cls: 'blocked', desc: `已達 ${cur.target}h`, block: true };
    return { cls: '', desc: '可排', block: false };
  }

  function renderDetail() {
    const s = S(), d = activeDay, picked = cur.plan[d] || [];
    $('dayTitle').textContent = `${view.m} 月 ${d} 日（${WEEKDAYS[R.dayOfWeek(view.y, view.m, d)]}）`;
    const closed = R.isClosedDay(s, view.y, view.m, d);
    const remaining = R.maxHours(s, view.y, view.m, d, picked);
    const pill = $('dayPill');
    pill.textContent = closed ? closed : (remaining ? `可加 ${remaining}h` : (picked.length ? `已排 ${picked.length}h` : '不可排'));
    pill.className = 'pill' + ((closed || (!remaining && !picked.length)) ? ' no' : (remaining ? ' ok' : ''));
    $('dayTip').textContent = closed
      ? (closed === '週末' ? '週末不排班（可在「限制設定 → 禁排日」開放）。' : '這天設定為不排班。')
      : `點時段新增／取消一小時。連續滿 ${s.maxStreak} 小時須休息 ${s.restHours} 小時。`;
    const list = $('hourList'); list.replaceChildren();
    const hours = new Set(picked);
    for (let h = s.dayStart; h < s.dayEnd; h++) hours.add(h);
    if (!hours.size) { const p = document.createElement('p'); p.className = 'empty-note'; p.textContent = '工作時間設定有誤，請到「限制設定 → 工時規則」調整。'; list.append(p); }
    for (const h of [...hours].sort((a, b) => a - b)) {
      const st = hourState(d, h, picked);
      const b = document.createElement('button'); b.type = 'button';
      b.className = 'hour ' + st.cls; b.disabled = st.block;
      b.setAttribute('aria-pressed', picked.includes(h) ? 'true' : 'false');
      b.innerHTML = `<span class="time">${timeRange(h)}</span><span class="desc">${esc(st.desc)}</span>`;
      b.addEventListener('click', () => toggle(d, h));
      list.append(b);
    }
    renderLabels();
  }

  function toggle(d, h) {
    const s = S();
    let hours = [...(cur.plan[d] || [])];
    if (hours.includes(h)) hours = hours.filter(x => x !== h);
    else {
      const reason = R.whyUnavailable(s, view.y, view.m, d, h);
      if (reason) return notify(`此時段不可排：${reason}`);
      if (cur.target > 0 && total() >= cur.target) return notify(`已達目標 ${cur.target} 小時，可先調高目標或取消其他時段。`);
      const next = [...hours, h].sort((a, b) => a - b);
      if (next.length > s.maxDaily) return notify(`同一天最多 ${s.maxDaily} 小時。`);
      if (!R.validHours(s, next)) return notify(`連續工作滿 ${s.maxStreak} 小時後，必須至少休息 ${s.restHours} 小時。`);
      hours = next;
    }
    if (hours.length) cur.plan[d] = hours; else delete cur.plan[d];
    persist(); render();
  }

  function renderLabels() {
    const d = activeDay, current = dayLabels(d);
    const tagBox = $('tagList'); tagBox.replaceChildren();
    if (!current.length) { const p = document.createElement('span'); p.className = 'empty-note'; p.textContent = '尚未設定班別'; tagBox.append(p); }
    for (const name of current) {
      const t = document.createElement('span'); t.className = 'tag'; t.textContent = name;
      const x = document.createElement('button'); x.type = 'button'; x.textContent = '×'; x.title = `移除 ${name}`;
      x.addEventListener('click', () => setLabels(d, dayLabels(d).filter(n => n !== name)));
      t.append(x); tagBox.append(t);
    }
    const chipBox = $('chipRow'); chipBox.replaceChildren();
    for (const name of PRESET_SHIFTS) {
      const c = document.createElement('button'); c.type = 'button'; c.className = 'chip' + (current.includes(name) ? ' on' : ''); c.textContent = name;
      c.addEventListener('click', () => {
        const list = dayLabels(d);
        setLabels(d, list.includes(name) ? list.filter(n => n !== name) : [...list, name]);
      });
      chipBox.append(c);
    }
  }
  function setLabels(d, list) {
    list = [...new Set(list)].slice(0, 6);
    if (list.length) cur.labels[d] = list; else delete cur.labels[d];
    persist(); render();
  }
  function addCustomLabel() {
    const input = $('tagInput'), name = input.value.trim().slice(0, 12);
    if (!name) return;
    if (dayLabels(activeDay).length >= 6) return notify('每天最多 6 個班別名稱。');
    setLabels(activeDay, [...dayLabels(activeDay), name]);
    input.value = '';
  }
  $('tagAddBtn').addEventListener('click', addCustomLabel);
  $('tagInput').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); addCustomLabel(); } });

  /* ---------- 排班明細 ---------- */
  function allShiftNames() {
    const set = new Set();
    for (const d of Object.keys(cur.labels)) for (const n of cur.labels[d]) set.add(n);
    return [...set].sort((a, b) => a.localeCompare(b, 'zh-Hant'));
  }
  function filteredDays() {
    const days = Object.keys(cur.plan).map(Number).filter(d => cur.plan[d] && cur.plan[d].length).sort((a, b) => a - b);
    return filters.size ? days.filter(d => dayLabels(d).some(n => filters.has(n))) : days;
  }
  function renderFilters() {
    const bar = $('filterBar'); bar.replaceChildren();
    const names = allShiftNames();
    for (const n of [...filters]) if (!names.includes(n)) filters.delete(n);
    if (!names.length) { bar.hidden = true; return; }
    bar.hidden = false;
    const lbl = document.createElement('span'); lbl.className = 'flabel'; lbl.textContent = '篩選班別'; bar.append(lbl);
    const all = document.createElement('button'); all.type = 'button'; all.className = 'fchip' + (filters.size ? '' : ' on'); all.textContent = '全部';
    all.addEventListener('click', () => { filters.clear(); render(); });
    bar.append(all);
    for (const n of names) {
      const c = document.createElement('button'); c.type = 'button'; c.className = 'fchip' + (filters.has(n) ? ' on' : '');
      const count = Object.keys(cur.labels).filter(d => cur.labels[d].includes(n)).length;
      c.innerHTML = `${esc(n)}<span class="n">${count}</span>`;
      c.addEventListener('click', () => { filters.has(n) ? filters.delete(n) : filters.add(n); render(); });
      bar.append(c);
    }
  }
  function renderTable() {
    const tbody = $('planRows'); tbody.replaceChildren();
    const days = filteredDays();
    const shown = days.reduce((a, d) => a + cur.plan[d].length, 0);
    $('listCount').textContent = total() ? `${total()}h` : '';
    if (!days.length) {
      const tr = document.createElement('tr');
      tr.innerHTML = `<td colspan="4" class="empty">${filters.size ? '此班別沒有排班紀錄' : '在月曆點選日期，再勾選想排的時段'}</td>`;
      tbody.append(tr); return;
    }
    for (const d of days) {
      const ranges = R.toRanges(cur.plan[d]).map(x => `${pad(x.start)}:00–${pad(x.end)}:00`).join('<br>');
      const tags = dayLabels(d).map(t => `<span class="celltag">${esc(t)}</span>`).join('') || '<span style="color:var(--muted)">—</span>';
      const tr = document.createElement('tr'); tr.className = 'clickable';
      tr.innerHTML = `<td>${view.m}/${pad(d)}（${WEEKDAYS[R.dayOfWeek(view.y, view.m, d)]}）</td><td>${ranges}</td><td>${tags}</td><td class="num">${cur.plan[d].length} h</td>`;
      tr.addEventListener('click', () => { activeDay = d; setSideTab('day'); if (isMobile()) setMobileView('day'); render(); });
      tbody.append(tr);
    }
    const tr = document.createElement('tr'); tr.className = 'totrow';
    tr.innerHTML = `<td colspan="3">合計${filters.size ? '（篩選）' : ''}</td><td class="num">${shown} / ${cur.target} h</td>`;
    tbody.append(tr);
  }

  /* ---------- 分頁（側欄 / 手機） ---------- */
  function setSideTab(tab) {
    document.body.dataset.tab = tab;
    for (const b of document.querySelectorAll('.side .tabs button')) b.setAttribute('aria-selected', String(b.dataset.tab === tab));
  }
  function setMobileView(v) {
    document.body.dataset.mview = v;
    if (v !== 'cal') setSideTab(v);
    for (const b of document.querySelectorAll('.mobilenav button')) b.classList.toggle('on', b.dataset.mview === v);
  }
  for (const b of document.querySelectorAll('.side .tabs button')) b.addEventListener('click', () => setSideTab(b.dataset.tab));
  for (const b of document.querySelectorAll('.mobilenav button')) b.addEventListener('click', () => setMobileView(b.dataset.mview));

  function render() {
    renderHeader(); renderMetrics(); renderRulesSummary(); renderConflicts();
    renderCalendar(); renderDetail(); renderFilters(); renderTable();
  }

  /* ---------- 動作列 ---------- */
  function planText() {
    const days = filteredDays();
    const title = `${view.y} 年 ${view.m} 月工讀排班`;
    if (!days.length) return `${title}：尚無排班`;
    const shown = days.reduce((a, d) => a + cur.plan[d].length, 0);
    return [title, ...(filters.size ? [`（班別：${[...filters].join('、')}）`] : []), ...days.map(d => {
      const ranges = R.toRanges(cur.plan[d]).map(x => `${pad(x.start)}:00–${pad(x.end)}:00`).join('、');
      return `${view.m}/${pad(d)}（${WEEKDAYS[R.dayOfWeek(view.y, view.m, d)]}）\t${ranges}\t${dayLabels(d).join('/') || '-'}\t${cur.plan[d].length} 小時`;
    }), `合計：${shown} / ${cur.target} 小時`].join('\n');
  }
  $('copyBtn').addEventListener('click', async () => {
    const text = planText();
    try { await navigator.clipboard.writeText(text); }
    catch (e) { const ta = document.createElement('textarea'); ta.value = text; document.body.append(ta); ta.select(); document.execCommand('copy'); ta.remove(); }
    notify('已複製排班表，可直接貼到訊息或試算表。');
  });
  $('csvBtn').addEventListener('click', () => {
    const days = filteredDays();
    const rows = [['日期', '星期', '開始', '結束', '班別', '工時'], ...days.flatMap(d => R.toRanges(cur.plan[d]).map(r =>
      [R.ymd(view.y, view.m, d), WEEKDAYS[R.dayOfWeek(view.y, view.m, d)], `${pad(r.start)}:00`, `${pad(r.end)}:00`, dayLabels(d).join('/'), r.end - r.start]))];
    rows.push(['總計', '', '', '', '', days.reduce((a, d) => a + cur.plan[d].length, 0)], ['目標', '', '', '', '', cur.target]);
    const csv = '\ufeff' + rows.map(r => r.map(v => '"' + String(v).replaceAll('"', '""') + '"').join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = `${view.y}-${pad(view.m)}-工讀排班.csv`;
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify('已下載 CSV。');
  });
  $('clearBtn').addEventListener('click', () => {
    if (!total() && !Object.keys(cur.labels).length) return notify('本月沒有排班資料。');
    if (!confirm(`確定清空 ${view.y} 年 ${view.m} 月的所有時段與班別嗎？`)) return;
    cur.plan = {}; cur.labels = {}; filters.clear(); persist(); render(); notify('已清空本月排班。');
  });
  $('draftBtn').addEventListener('click', () => {
    const before = total();
    if (cur.target && before >= cur.target) return notify(`已達目標 ${cur.target} 小時。`);
    const from = isThisMonth() ? today.d : 1;
    cur.plan = R.autoDraft(S(), view.y, view.m, cur.plan, cur.target, from);
    const added = total() - before;
    persist(); render();
    notify(added ? `已自動補上 ${added} 小時（共 ${total()} / ${cur.target}），僅供參考。` : '沒有可以再補的時段了。');
  });

  /* ---------- 限制設定 ---------- */
  const dlg = $('settingsDlg');
  let draft = null, bView = { ...view }, hlCourse = null;
  const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

  function openSettings(tab = 'course') {
    draft = R.cloneSettings(S()); bView = { ...view }; hlCourse = null;
    fillSettings(); setSettingsTab(tab);
    if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
  }
  function closeSettings() { if (dlg.open) dlg.close(); }
  function setSettingsTab(tab) {
    for (const b of dlg.querySelectorAll('[data-stab]')) b.setAttribute('aria-selected', String(b.dataset.stab === tab));
    for (const p of dlg.querySelectorAll('[data-spane]')) p.hidden = p.dataset.spane !== tab;
  }
  for (const b of dlg.querySelectorAll('[data-stab]')) b.addEventListener('click', () => setSettingsTab(b.dataset.stab));

  function fillSettings() {
    $('semStart').value = draft.semester.start; $('semEnd').value = draft.semester.end;
    $('allowWeekend').checked = draft.allowWeekend;
    const hourOpts = (sel, from, to, val) => {
      sel.replaceChildren();
      for (let h = from; h <= to; h++) { const o = document.createElement('option'); o.value = h; o.textContent = `${pad(h)}:00`; if (h === val) o.selected = true; sel.append(o); }
    };
    hourOpts($('rDayStart'), 0, 23, draft.dayStart);
    hourOpts($('rDayEnd'), 1, 24, draft.dayEnd);
    $('rLunchOn').checked = draft.lunch.enabled;
    $('rLunchStart').value = draft.lunch.start.padStart(5, '0'); $('rLunchEnd').value = draft.lunch.end.padStart(5, '0');
    $('rMaxDaily').value = draft.maxDaily; $('rMaxStreak').value = draft.maxStreak; $('rRest').value = draft.restHours;
    renderCourseList(); renderWeek(); renderBlocked();
  }

  function renderWeek() {
    const box = $('weekGrid'); box.replaceChildren();
    const lo = Math.min(draft.dayStart, ...draft.courses.map(c => Math.floor(R.toHour(c.start))));
    const hi = Math.max(draft.dayEnd, ...draft.courses.map(c => Math.ceil(R.toHour(c.end))));
    const start = Math.max(0, Math.min(lo, 23)), end = Math.min(24, Math.max(hi, start + 1));
    const HH = 22, height = (end - start) * HH;
    box.style.setProperty('--hh', `${HH}px`);
    box.append(Object.assign(document.createElement('div'), { className: 'wh' }));
    for (const w of WEEK_ORDER) box.append(Object.assign(document.createElement('div'), { className: 'wh', textContent: WEEKDAYS[w] }));
    const times = document.createElement('div'); times.className = 'times'; times.style.height = `${height}px`;
    for (let h = start + 1; h < end; h++) { const s = document.createElement('span'); s.style.top = `${(h - start) * HH}px`; s.textContent = pad(h); times.append(s); }
    box.append(times);
    for (const w of WEEK_ORDER) {
      const col = document.createElement('div'); col.className = 'col'; col.style.height = `${height}px`;
      col.title = `點擊新增週${WEEKDAYS[w]}的課`;
      if (draft.lunch.enabled) {
        const a = R.toHour(draft.lunch.start), b = R.toHour(draft.lunch.end);
        if (b > a) { const l = document.createElement('div'); l.className = 'blk lunch'; l.style.top = `${(a - start) * HH}px`; l.style.height = `${(b - a) * HH}px`; l.textContent = '午休'; col.append(l); }
      }
      for (const c of draft.courses.filter(c => +c.weekday === w)) {
        const a = R.toHour(c.start), b = R.toHour(c.end);
        if (!(b > a)) continue;
        const el = document.createElement('div'); el.className = 'blk' + (hlCourse === c.id ? ' hl' : '');
        el.style.top = `${(a - start) * HH}px`; el.style.height = `${Math.max(12, (b - a) * HH - 1)}px`;
        el.textContent = `${c.name || '上課'} ${c.start}`;
        el.title = `${c.name || '上課'} 週${WEEKDAYS[w]} ${c.start}–${c.end}`;
        el.addEventListener('click', e => { e.stopPropagation(); hlCourse = c.id; renderCourseList(); renderWeek(); const row = $('courseList').querySelector(`[data-id="${c.id}"] input`); if (row) row.focus(); });
        col.append(el);
      }
      col.addEventListener('click', e => {
        const h = Math.min(end - 1, start + Math.floor(e.offsetY / HH));
        const c = { id: `c${Date.now()}`, name: '上課', weekday: w, start: `${pad(h)}:00`, end: `${pad(h + 1)}:00` };
        draft.courses.push(c); hlCourse = c.id; renderCourseList(); renderWeek();
      });
      box.append(col);
    }
  }

  function renderCourseList() {
    const box = $('courseList'); box.replaceChildren();
    if (!draft.courses.length) { const p = document.createElement('p'); p.className = 'hint'; p.textContent = '還沒有課程。點左邊課表空白處或按「新增課程」。'; box.append(p); }
    const sorted = [...draft.courses].sort((a, b) => WEEK_ORDER.indexOf(+a.weekday) - WEEK_ORDER.indexOf(+b.weekday) || R.toHour(a.start) - R.toHour(b.start));
    for (const c of sorted) {
      const row = document.createElement('div'); row.className = 'courserow' + (hlCourse === c.id ? ' hl' : ''); row.dataset.id = c.id;
      const name = Object.assign(document.createElement('input'), { type: 'text', value: c.name, placeholder: '課名', maxLength: 16 });
      name.setAttribute('aria-label', '課名');
      const wd = document.createElement('select'); wd.setAttribute('aria-label', '星期');
      for (const w of WEEK_ORDER) { const o = document.createElement('option'); o.value = w; o.textContent = `週${WEEKDAYS[w]}`; if (+c.weekday === w) o.selected = true; wd.append(o); }
      const st = Object.assign(document.createElement('input'), { type: 'time', value: c.start.padStart(5, '0'), step: 300 }); st.setAttribute('aria-label', '開始');
      const en = Object.assign(document.createElement('input'), { type: 'time', value: c.end.padStart(5, '0'), step: 300 }); en.setAttribute('aria-label', '結束');
      const del = Object.assign(document.createElement('button'), { type: 'button', className: 'del', textContent: '×', title: '刪除這門課' });
      name.addEventListener('input', () => { c.name = name.value; renderWeek(); });
      wd.addEventListener('change', () => { c.weekday = +wd.value; renderWeek(); });
      st.addEventListener('change', () => { if (st.value) c.start = st.value; renderWeek(); });
      en.addEventListener('change', () => { if (en.value) c.end = en.value; renderWeek(); });
      del.addEventListener('click', () => { draft.courses = draft.courses.filter(x => x !== c); renderCourseList(); renderWeek(); });
      row.append(name, wd, st, en, del); box.append(row);
    }
  }
  $('addCourse').addEventListener('click', () => {
    const c = { id: `c${Date.now()}`, name: '上課', weekday: 1, start: '09:00', end: '10:00' };
    draft.courses.push(c); hlCourse = c.id; renderCourseList(); renderWeek();
    const input = $('courseList').querySelector(`[data-id="${c.id}"] input`); if (input) input.select();
  });
  $('semStart').addEventListener('change', () => { draft.semester.start = $('semStart').value; });
  $('semEnd').addEventListener('change', () => { draft.semester.end = $('semEnd').value; });

  function renderBlocked() {
    $('bTitle').textContent = `${bView.y} 年 ${bView.m} 月`;
    const grid = $('bGrid'); grid.replaceChildren();
    const { offset, days } = R.monthGrid(bView.y, bView.m);
    for (let i = 0; i < offset; i++) grid.append(document.createElement('span'));
    for (let d = 1; d <= days; d++) {
      const key = R.ymd(bView.y, bView.m, d), w = R.dayOfWeek(bView.y, bView.m, d);
      const b = document.createElement('button'); b.type = 'button'; b.textContent = d;
      b.className = (draft.blockedDates.includes(key) ? 'on' : '') + (w === 0 || w === 6 ? ' we' : '');
      b.setAttribute('aria-pressed', String(draft.blockedDates.includes(key)));
      b.addEventListener('click', () => {
        draft.blockedDates = draft.blockedDates.includes(key) ? draft.blockedDates.filter(x => x !== key) : [...draft.blockedDates, key].sort();
        renderBlocked();
      });
      grid.append(b);
    }
    const list = $('bList'); list.replaceChildren();
    if (!draft.blockedDates.length) { const p = document.createElement('span'); p.className = 'empty-note'; p.textContent = '目前沒有'; list.append(p); }
    for (const key of draft.blockedDates) {
      const [y, m, d] = key.split('-').map(Number);
      const t = document.createElement('span'); t.className = 'tag red'; t.textContent = `${y}/${m}/${d}（${WEEKDAYS[R.dayOfWeek(y, m, d)]}）`;
      const x = Object.assign(document.createElement('button'), { type: 'button', textContent: '×', title: '移除' });
      x.addEventListener('click', () => { draft.blockedDates = draft.blockedDates.filter(k => k !== key); renderBlocked(); });
      t.append(x); list.append(t);
    }
  }
  $('bPrev').addEventListener('click', () => { bView.m--; if (bView.m < 1) { bView.m = 12; bView.y--; } renderBlocked(); });
  $('bNext').addEventListener('click', () => { bView.m++; if (bView.m > 12) { bView.m = 1; bView.y++; } renderBlocked(); });
  $('allowWeekend').addEventListener('change', () => { draft.allowWeekend = $('allowWeekend').checked; });

  const numIn = (id, key) => $(id).addEventListener('input', () => { const v = Math.round(Number($(id).value)); if (Number.isFinite(v) && v > 0) draft[key] = v; });
  numIn('rMaxDaily', 'maxDaily'); numIn('rMaxStreak', 'maxStreak'); numIn('rRest', 'restHours');
  $('rDayStart').addEventListener('change', () => { draft.dayStart = +$('rDayStart').value; renderWeek(); });
  $('rDayEnd').addEventListener('change', () => { draft.dayEnd = +$('rDayEnd').value; renderWeek(); });
  $('rLunchOn').addEventListener('change', () => { draft.lunch.enabled = $('rLunchOn').checked; renderWeek(); });
  $('rLunchStart').addEventListener('change', () => { if ($('rLunchStart').value) draft.lunch.start = $('rLunchStart').value; renderWeek(); });
  $('rLunchEnd').addEventListener('change', () => { if ($('rLunchEnd').value) draft.lunch.end = $('rLunchEnd').value; renderWeek(); });

  $('saveSettings').addEventListener('click', () => {
    if (draft.dayEnd <= draft.dayStart) { setSettingsTab('rules'); return notify('「每天最晚」必須晚於「每天最早」。'); }
    const bad = draft.courses.find(c => !(R.toHour(c.end) > R.toHour(c.start)));
    if (bad) { setSettingsTab('course'); hlCourse = bad.id; renderCourseList(); renderWeek(); return notify('有課程的結束時間早於開始時間，請修正標示的那一列。'); }
    if (draft.semester.start && draft.semester.end && draft.semester.start > draft.semester.end) { setSettingsTab('course'); return notify('學期結束日期不能早於開始日期。'); }
    if (draft.lunch.enabled && !(R.toHour(draft.lunch.end) > R.toHour(draft.lunch.start))) { setSettingsTab('rules'); return notify('午休結束時間必須晚於開始時間。'); }
    state.settings = St.cleanSettings(draft);
    if (activeDay > R.daysInMonth(view.y, view.m)) activeDay = 1;
    persist(); closeSettings(); render();
    const n = R.conflicts(S(), view.y, view.m, cur.plan).length;
    notify(n ? `已更新限制。本月有 ${n} 個已排時段與新限制衝突（紅點標示）。` : '已更新限制。');
  });
  $('cancelSettings').addEventListener('click', closeSettings);
  $('resetSettings').addEventListener('click', () => {
    if (!confirm('把課表、禁排日與工時規則全部還原成預設值？（按「儲存」後才會生效）')) return;
    draft = R.cloneSettings(R.DEFAULT_SETTINGS); hlCourse = null; fillSettings();
  });
  $('settingsBtn').addEventListener('click', () => openSettings());
  $('rulesSummary').addEventListener('click', () => openSettings());

  /* ---------- 使用教學 ---------- */
  const tourSteps = [
    { el: '#monthNav', title: '切換年份與月份', text: '用 ‹ › 換月，點中間的年月可以直接跳到任何一年的任一個月。每個月的排班與目標工時都分開保存。' },
    { el: '#stats', title: '本月目標與進度', text: '點「目標」數字可以修改本月想排幾小時。旁邊會即時算出還差多少、已排幾天，以及在限制下最多還能排多少。' },
    { el: '#calendar', title: '月曆總覽', text: '每格顯示當天可排的時段。灰色是不排班的日子，紅點代表已排時段和新限制衝突。點一下日期就會在右側打開那天。', before: () => setMobileView('cal') },
    { el: '#paneDay', title: '勾選整點工時', text: '點時段即可新增或取消一小時；灰色的時段會寫出原因（上課、午休、需要休息…）。下方可以替這天加上班別名稱。', before: () => { setSideTab('day'); if (isMobile()) setMobileView('day'); } },
    { el: '#paneList', title: '排班明細', text: '整個月的排班列表，可以依班別篩選；點任一列會跳回那一天。', before: () => { setSideTab('list'); if (isMobile()) setMobileView('list'); } },
    { el: '#actions', title: '快速操作', text: '「自動補滿目標」會依限制幫你排出草案；也可以複製成文字、下載 CSV，或清空本月。', before: () => { setSideTab('day'); setMobileView('cal'); } },
    { el: '#rulesSummary', title: '目前套用的限制', text: '這裡列出正在使用的規則。點它（或右上角「限制設定」）就能編輯你的課表、學期期間、不排班日期與工時規則。' },
    { el: '#helpBtn', title: '隨時重看教學', text: '之後想再看一次，按右上角的「?」就好。開始排班吧！' }
  ];
  function startTour() {
    closeMonthPop(); closeSettings();
    window.Tour.start(tourSteps, {
      onEnd: () => { state.tourDone = true; persist(); setSideTab('day'); if (isMobile()) setMobileView('cal'); }
    });
  }
  $('helpBtn').addEventListener('click', startTour);

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') closeMonthPop();
    if (document.querySelector('.tour-card') || dlg.open || /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) return;
    if (e.key === 'PageUp') setMonth(view.y, view.m - 1);
    if (e.key === 'PageDown') setMonth(view.y, view.m + 1);
  });

  /* ---------- 啟動 ---------- */
  activeDay = defaultActiveDay();
  setMobileView('cal');
  persist();
  render();
  if (!state.tourDone) setTimeout(startTour, 400);

  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();
