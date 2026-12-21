const test = require('node:test');
const assert = require('node:assert/strict');
const St = require('../js/store.js');

function mem(init = {}) {
  const data = { ...init };
  return {
    getItem: k => (k in data ? data[k] : null),
    setItem: (k, v) => { data[k] = String(v); },
    removeItem: k => { delete data[k]; },
    data
  };
}

test('沒有任何資料 → 預設設定', () => {
  const st = St.loadState(mem());
  assert.equal(st.settings.maxStreak, 4);
  assert.equal(st.courses, undefined);
  assert.equal(st.settings.courses.length, 0);
  assert.deepEqual(st.settings.blockedDates, []);
  assert.deepEqual(st.months, {});
  assert.equal(st.tourDone, false);
});

test('v3（11 月）資料遷移到 months["2026-11"]', () => {
  const s = mem({ 'workplanner-nov-2026-v3': JSON.stringify({ plan: { 13: [8, 9] }, labels: { 13: ['早班'] }, target: 32 }) });
  const st = St.loadState(s);
  assert.deepEqual(st.months['2026-11'], { plan: { 13: [8, 9] }, labels: { 13: ['早班'] }, target: 32 });
});

test('v2 資料遷入 plan', () => {
  const st = St.loadState(mem({ 'workplanner-nov-2026-hourly-v2': JSON.stringify({ 16: [13, 14] }) }));
  assert.deepEqual(st.months['2026-11'].plan, { 16: [13, 14] });
  assert.equal(st.months['2026-11'].target, 40);
});

test('壞 JSON 不會崩潰', () => {
  const st = St.loadState(mem({ 'workplanner-v4': '{oops', 'workplanner-nov-2026-v3': 'nope' }));
  assert.deepEqual(st.months, {});
});

test('已有 v4 就不再遷移舊資料', () => {
  const s = mem({
    'workplanner-v4': JSON.stringify({ months: { '2027-01': { plan: { 5: [8] }, labels: {}, target: 10 } } }),
    'workplanner-nov-2026-v3': JSON.stringify({ plan: { 13: [8] } })
  });
  const st = St.loadState(s);
  assert.equal(st.months['2026-11'], undefined);
  assert.deepEqual(st.months['2027-01'].plan, { 5: [8] });
});

test('settings 缺欄位以預設補齊、存檔後讀回一致', () => {
  const s = mem({ 'workplanner-v4': JSON.stringify({ settings: { maxDaily: 6 } }) });
  const st = St.loadState(s);
  assert.equal(st.settings.maxDaily, 6);
  assert.equal(st.settings.dayStart, 8);
  assert.equal(st.settings.lunch.start, '12:00');
  St.getMonth(st, 2027, 2).plan[3] = [9, 10];
  St.saveState(s, st);
  assert.deepEqual(St.loadState(s).months['2027-02'].plan, { 3: [9, 10] });
});

test('getMonth 建立新月份、清掉超出天數的日期', () => {
  const s = mem({ 'workplanner-v4': JSON.stringify({ months: { '2027-02': { plan: { 30: [8], 3: [9] }, target: 20 } } }) });
  const st = St.loadState(s);
  assert.deepEqual(St.getMonth(st, 2027, 2).plan, { 3: [9] });
  assert.deepEqual(St.getMonth(st, 2030, 1), { plan: {}, labels: {}, target: 40 });
});
