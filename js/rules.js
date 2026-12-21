/* 排班規則引擎：純函式，不碰 DOM。瀏覽器下掛在 window.Rules，Node 下用 require。 */
(function (root) {
  'use strict';

  const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];

  const DEFAULT_SETTINGS = {
    dayStart: 8,
    dayEnd: 18,
    lunch: { enabled: true, start: '12:00', end: '13:00' },
    allowWeekend: false,
    blockedDates: ['2026-11-19', '2026-11-20'],
    maxDaily: 8,
    maxStreak: 4,
    restHours: 1,
    semester: { start: '2026-09-01', end: '2027-01-15' },
    courses: [
      { id: 'c1', name: '上課', weekday: 1, start: '09:10', end: '12:00' },
      { id: 'c2', name: '上課', weekday: 2, start: '09:10', end: '12:00' },
      { id: 'c3', name: '上課', weekday: 3, start: '08:00', end: '12:00' },
      { id: 'c4', name: '上課', weekday: 4, start: '09:10', end: '12:00' },
      { id: 'c5', name: '上課', weekday: 5, start: '16:20', end: '18:10' }
    ]
  };

  const cloneSettings = s => JSON.parse(JSON.stringify(s));
  const pad = n => String(n).padStart(2, '0');
  const ymd = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
  const daysInMonth = (y, m) => new Date(y, m, 0).getDate();
  const dayOfWeek = (y, m, d) => new Date(y, m - 1, d, 12).getDay();
  /** 週一為一週第一天：offset = 第一天前面空幾格 */
  const monthGrid = (y, m) => ({ offset: (dayOfWeek(y, m, 1) + 6) % 7, days: daysInMonth(y, m) });

  /** 'HH:MM' → 小時（含小數）；格式錯誤回 NaN */
  function toHour(t) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(t || '').trim());
    return m ? +m[1] + +m[2] / 60 : NaN;
  }
  const overlap = (a, b, c, d) => a < d && b > c;

  function inSemester(s, date) {
    const sem = s.semester || {};
    if (sem.start && date < sem.start) return false;
    if (sem.end && date > sem.end) return false;
    return true;
  }

  function isClosedDay(s, y, m, d) {
    if ((s.blockedDates || []).includes(ymd(y, m, d))) return '指定不排班';
    const w = dayOfWeek(y, m, d);
    if (!s.allowWeekend && (w === 0 || w === 6)) return '週末';
    return null;
  }

  /** 這一小時為什麼不能排；可排回傳 null */
  function whyUnavailable(s, y, m, d, h) {
    const closed = isClosedDay(s, y, m, d);
    if (closed) return closed;
    if (h < s.dayStart || h >= s.dayEnd) return '非工作時間';
    if (s.lunch && s.lunch.enabled && overlap(h, h + 1, toHour(s.lunch.start), toHour(s.lunch.end))) return '午休';
    if (inSemester(s, ymd(y, m, d))) {
      const w = dayOfWeek(y, m, d);
      for (const c of s.courses || []) {
        if (+c.weekday === w && overlap(h, h + 1, toHour(c.start), toHour(c.end))) return (c.name || '').trim() || '上課';
      }
    }
    return null;
  }

  function toRanges(hours) {
    const sorted = [...hours].sort((a, b) => a - b);
    const ranges = [];
    for (const h of sorted) {
      const r = ranges[ranges.length - 1];
      if (r && r.end === h) r.end = h + 1; else ranges.push({ start: h, end: h + 1 });
    }
    return ranges;
  }

  /** 單日工時是否符合：每段 ≤ 連續上限、總數 ≤ 每日上限、滿連續上限的段落前後須休息 restHours */
  function validHours(s, hours) {
    if (hours.length > s.maxDaily) return false;
    const runs = toRanges(hours);
    for (let i = 0; i < runs.length; i++) {
      const len = runs[i].end - runs[i].start;
      if (len > s.maxStreak) return false;
      if (i > 0) {
        const prevLen = runs[i - 1].end - runs[i - 1].start;
        const gap = runs[i].start - runs[i - 1].end;
        if (gap < s.restHours && (prevLen >= s.maxStreak || len >= s.maxStreak)) return false;
      }
    }
    return true;
  }

  /** 在已選 already 的前提下，這天最多還能再加幾小時（動態規劃） */
  function maxHours(s, y, m, d, already = []) {
    if (!(s.dayEnd > s.dayStart) || isClosedDay(s, y, m, d)) return 0;
    const forced = new Set(already);
    const hours = [];
    for (let h = s.dayStart; h < s.dayEnd; h++) hours.push(h);
    const ok = hours.map(h => forced.has(h) || !whyUnavailable(s, y, m, d, h));
    const rest = Math.max(1, s.restHours);
    const memo = new Map();
    const NEG = -1e9;
    // run：目前連續段長度；last：上一段長度；gap：上一段結束後已空幾小時（上限 rest）
    function go(i, run, last, gap) {
      if (i === hours.length) return 0;
      const key = `${i},${run},${last},${gap}`;
      if (memo.has(key)) return memo.get(key);
      let best = NEG;
      if (ok[i]) {
        const nr = run + 1;
        const blocked = nr > s.maxStreak || (last > 0 && gap < rest && (last >= s.maxStreak || nr >= s.maxStreak));
        if (!blocked) best = Math.max(best, 1 + go(i + 1, nr, last, gap));
      }
      if (!forced.has(hours[i])) {
        best = Math.max(best, run > 0 ? go(i + 1, 0, run, 1) : go(i + 1, 0, last, Math.min(gap + 1, rest)));
      }
      memo.set(key, best);
      return best;
    }
    const total = go(0, 0, 0, rest);
    if (total < 0) return 0;
    return Math.max(0, Math.min(s.maxDaily, total) - already.length);
  }

  /** 既有排班與目前限制衝突的時段 */
  function conflicts(s, y, m, plan) {
    const out = [];
    for (const key of Object.keys(plan).map(Number).sort((a, b) => a - b)) {
      for (const h of plan[key]) {
        const reason = whyUnavailable(s, y, m, key, h);
        if (reason) out.push({ d: key, h, reason });
      }
    }
    return out;
  }

  /** 自動草案：保留既有排班，從 fromDay 起每天排一段（最多連續上限），直到達到目標 */
  function autoDraft(s, y, m, plan, target, fromDay = 1) {
    const next = {};
    for (const [k, v] of Object.entries(plan)) next[k] = [...v];
    let total = Object.values(next).reduce((a, v) => a + v.length, 0);
    const days = daysInMonth(y, m);
    const free = d => {
      const out = [];
      for (let h = s.dayStart; h < s.dayEnd; h++) if (!whyUnavailable(s, y, m, d, h)) out.push(h);
      return out;
    };
    // 第一輪：空白的日子各排一段，挑當天最長的連續可排區段
    for (let d = Math.max(1, fromDay); d <= days && total < target; d++) {
      if (next[d] && next[d].length) continue;
      const runs = toRanges(free(d)).sort((a, b) => (b.end - b.start) - (a.end - a.start) || a.start - b.start);
      if (!runs.length) continue;
      const len = Math.min(runs[0].end - runs[0].start, s.maxStreak, s.maxDaily, target - total);
      const block = [];
      for (let h = runs[0].start; h < runs[0].start + len; h++) block.push(h);
      next[d] = block; total += block.length;
    }
    // 第二輪：還沒達標就逐小時補在合法的位置
    for (let d = Math.max(1, fromDay); d <= days && total < target; d++) {
      for (const h of free(d)) {
        if (total >= target) break;
        const curHours = next[d] || [];
        if (curHours.includes(h)) continue;
        const trial = [...curHours, h].sort((a, b) => a - b);
        if (validHours(s, trial)) { next[d] = trial; total++; }
      }
    }
    return next;
  }

  const API = {
    WEEKDAYS, DEFAULT_SETTINGS, cloneSettings, pad, ymd, daysInMonth, dayOfWeek, monthGrid, toHour,
    inSemester, isClosedDay, whyUnavailable, toRanges, validHours, maxHours, conflicts, autoDraft
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.Rules = API;
})(typeof window !== 'undefined' ? window : globalThis);
