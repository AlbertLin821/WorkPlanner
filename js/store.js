/* 儲存與舊版資料遷移。瀏覽器下掛在 window.Store，Node 下用 require。 */
(function (root) {
  'use strict';
  const R = (typeof module !== 'undefined' && module.exports) ? require('./rules.js') : root.Rules;

  const KEY = 'workplanner-v4';
  const LEGACY_V3 = 'workplanner-nov-2026-v3';
  const LEGACY_V2 = 'workplanner-nov-2026-hourly-v2';
  const DEFAULT_TARGET = 40;

  const monthKey = (y, m) => `${y}-${R.pad(m)}`;
  const isObj = v => v && typeof v === 'object' && !Array.isArray(v);

  function readJSON(storage, key) {
    try { return JSON.parse(storage.getItem(key) || 'null'); } catch (e) { return null; }
  }

  function cleanMonth(raw, y, m) {
    const days = R.daysInMonth(y, m);
    const plan = {}, labels = {};
    const p = isObj(raw && raw.plan) ? raw.plan : {};
    for (const k of Object.keys(p)) {
      const d = +k;
      if (!(d >= 1 && d <= days) || !Array.isArray(p[k])) continue;
      const hours = [...new Set(p[k].map(Number))].filter(h => Number.isInteger(h) && h >= 0 && h < 24).sort((a, b) => a - b);
      if (hours.length) plan[d] = hours;
    }
    const l = isObj(raw && raw.labels) ? raw.labels : {};
    for (const k of Object.keys(l)) {
      const d = +k;
      if (!(d >= 1 && d <= days) || !Array.isArray(l[k])) continue;
      const names = l[k].filter(x => typeof x === 'string' && x.trim()).map(x => x.trim().slice(0, 12)).slice(0, 6);
      if (names.length) labels[d] = names;
    }
    const t = Math.round(Number(raw && raw.target));
    return { plan, labels, target: Number.isFinite(t) ? Math.max(0, Math.min(300, t)) : DEFAULT_TARGET };
  }

  function cleanSettings(raw) {
    const d = R.cloneSettings(R.DEFAULT_SETTINGS);
    if (!isObj(raw)) return d;
    const int = (v, lo, hi, def) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : def; };
    const time = (v, def) => (Number.isFinite(R.toHour(v)) ? String(v) : def);
    const date = v => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '');
    d.dayStart = int(raw.dayStart, 0, 23, d.dayStart);
    d.dayEnd = int(raw.dayEnd, 1, 24, d.dayEnd);
    if (isObj(raw.lunch)) {
      d.lunch = { enabled: raw.lunch.enabled !== false, start: time(raw.lunch.start, d.lunch.start), end: time(raw.lunch.end, d.lunch.end) };
    }
    if (typeof raw.allowWeekend === 'boolean') d.allowWeekend = raw.allowWeekend;
    if (Array.isArray(raw.blockedDates)) d.blockedDates = [...new Set(raw.blockedDates.map(date).filter(Boolean))].sort();
    d.maxDaily = int(raw.maxDaily, 1, 24, d.maxDaily);
    d.maxStreak = int(raw.maxStreak, 1, 24, d.maxStreak);
    d.restHours = int(raw.restHours, 1, 12, d.restHours);
    if (isObj(raw.semester)) d.semester = { start: date(raw.semester.start), end: date(raw.semester.end) };
    if (Array.isArray(raw.courses)) {
      d.courses = raw.courses.filter(c => isObj(c) && +c.weekday >= 0 && +c.weekday <= 6 && Number.isFinite(R.toHour(c.start)) && Number.isFinite(R.toHour(c.end)))
        .map((c, i) => ({ id: String(c.id || `c${Date.now()}${i}`), name: String(c.name || '').slice(0, 16), weekday: +c.weekday, start: c.start, end: c.end }));
    }
    return d;
  }

  function loadState(storage) {
    const raw = readJSON(storage, KEY);
    const state = { settings: cleanSettings(raw && raw.settings), months: {}, tourDone: !!(raw && raw.tourDone), view: null };
    if (isObj(raw)) {
      if (isObj(raw.months)) {
        for (const k of Object.keys(raw.months)) {
          const m = /^(\d{4})-(\d{2})$/.exec(k);
          if (m) state.months[k] = cleanMonth(raw.months[k], +m[1], +m[2]);
        }
      }
      if (isObj(raw.view) && Number.isInteger(raw.view.y) && raw.view.m >= 1 && raw.view.m <= 12) state.view = { y: raw.view.y, m: raw.view.m };
      return state;
    }
    // 沒有 v4：嘗試遷移舊版 11 月資料
    const v3 = readJSON(storage, LEGACY_V3);
    if (isObj(v3)) state.months['2026-11'] = cleanMonth(v3, 2026, 11);
    else {
      const v2 = readJSON(storage, LEGACY_V2);
      if (isObj(v2)) state.months['2026-11'] = cleanMonth({ plan: v2 }, 2026, 11);
    }
    return state;
  }

  function saveState(storage, state) {
    try { storage.setItem(KEY, JSON.stringify(state)); return true; } catch (e) { return false; }
  }

  function getMonth(state, y, m) {
    const k = monthKey(y, m);
    if (!state.months[k]) state.months[k] = { plan: {}, labels: {}, target: DEFAULT_TARGET };
    else state.months[k] = cleanMonth(state.months[k], y, m);
    return state.months[k];
  }

  const API = { KEY, DEFAULT_TARGET, monthKey, loadState, saveState, getMonth, cleanSettings };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.Store = API;
})(typeof window !== 'undefined' ? window : globalThis);
