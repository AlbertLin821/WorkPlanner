const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../js/rules.js');

// 範例設定：一般大學生的課表（預設值本身是空白的）
const SAMPLE = {
  ...R.DEFAULT_SETTINGS,
  blockedDates: ['2026-11-19', '2026-11-20'],
  semester: { start: '2026-09-01', end: '2027-01-15' },
  courses: [
    { id: 'c1', name: '上課', weekday: 1, start: '09:10', end: '12:00' },
    { id: 'c2', name: '上課', weekday: 2, start: '09:10', end: '12:00' },
    { id: 'c3', name: '上課', weekday: 3, start: '08:00', end: '12:00' },
    { id: 'c4', name: '上課', weekday: 4, start: '09:10', end: '12:00' },
    { id: 'c5', name: '上課', weekday: 5, start: '16:20', end: '18:10' }
  ]
};
const S = () => R.cloneSettings(SAMPLE);

test('預設值是空白的：沒有課表、沒有禁排日', () => {
  assert.deepEqual(R.DEFAULT_SETTINGS.courses, []);
  assert.deepEqual(R.DEFAULT_SETTINGS.blockedDates, []);
  assert.equal(R.whyUnavailable(R.DEFAULT_SETTINGS, 2026, 11, 16, 9), null);
});
const avail = (s, y, m, d) => {
  const out = [];
  for (let h = s.dayStart; h < s.dayEnd; h++) if (!R.whyUnavailable(s, y, m, d, h)) out.push(h);
  return out;
};

test('原始規則：11/13（五）可排時段', () => {
  assert.deepEqual(avail(S(), 2026, 11, 13), [8, 9, 10, 11, 13, 14, 15]);
});

test('原始規則：11/16（一）08 可排、09 因上課不可排', () => {
  const s = S();
  assert.equal(R.whyUnavailable(s, 2026, 11, 16, 8), null);
  assert.equal(R.whyUnavailable(s, 2026, 11, 16, 9), '上課');
  assert.equal(R.whyUnavailable(s, 2026, 11, 16, 12), '午休');
});

test('指定不排班與週末', () => {
  const s = S();
  assert.equal(R.whyUnavailable(s, 2026, 11, 19, 14), '指定不排班');
  assert.equal(R.whyUnavailable(s, 2026, 11, 21, 14), '週末');
  s.allowWeekend = true;
  assert.equal(R.whyUnavailable(s, 2026, 11, 21, 14), null);
});

test('validHours：連續 5 小時不行、每日上限', () => {
  const s = S();
  assert.equal(R.validHours(s, [8, 9, 10, 11]), true);
  assert.equal(R.validHours(s, [8, 9, 10, 11, 12]), false);
  assert.equal(R.validHours(s, [8, 9, 10, 11, 13, 14, 15, 16]), true);
  s.maxDaily = 6;
  assert.equal(R.validHours(s, [8, 9, 10, 11, 13, 14, 15]), false);
});

test('validHours：休息時數 2 小時', () => {
  const s = S();
  s.restHours = 2;
  assert.equal(R.validHours(s, [8, 9, 10, 11, 13]), false);
  assert.equal(R.validHours(s, [8, 9, 10, 11, 14]), true);
  assert.equal(R.validHours(s, [8, 9, 11, 12]), true);
});

test('maxHours', () => {
  const s = S();
  assert.equal(R.maxHours(s, 2026, 11, 13, []), 7);
  assert.equal(R.maxHours(s, 2026, 11, 13, [8, 9]), 5);
  assert.equal(R.maxHours(s, 2026, 11, 19, []), 0);
  s.maxStreak = 1;
  assert.equal(R.maxHours(s, 2026, 11, 13, []), 4);
});

test('極端設定不當機', () => {
  const s = S();
  s.dayStart = 18; s.dayEnd = 8;
  assert.equal(R.maxHours(s, 2026, 11, 13, []), 0);
});

test('月份天數與月曆格', () => {
  assert.equal(R.daysInMonth(2028, 2), 29);
  assert.equal(R.daysInMonth(2027, 2), 28);
  assert.deepEqual(R.monthGrid(2026, 11), { offset: 6, days: 30 }); // 2026/11/1 是週日
  assert.deepEqual(R.monthGrid(2027, 2), { offset: 0, days: 28 });  // 2027/2/1 是週一
});

test('學期外不擋上課；學期空白則全年生效', () => {
  const s = S();
  assert.equal(R.whyUnavailable(s, 2027, 2, 1, 9), null);
  s.semester = { start: '', end: '' };
  assert.equal(R.whyUnavailable(s, 2027, 2, 1, 9), '上課');
});

test('conflicts：新增課程後回報既有排班衝突', () => {
  const s = S();
  const plan = { 13: [13, 14, 15] };
  assert.deepEqual(R.conflicts(s, 2026, 11, plan), []);
  s.courses.push({ id: 'x', name: '專題', weekday: 5, start: '13:00', end: '14:00' });
  assert.deepEqual(R.conflicts(s, 2026, 11, plan), [{ d: 13, h: 13, reason: '專題' }]);
});

test('toRanges', () => {
  assert.deepEqual(R.toRanges([14, 8, 9, 13]), [{ start: 8, end: 10 }, { start: 13, end: 15 }]);
});

test('autoDraft：達到目標且全部合法', () => {
  const s = S();
  const plan = R.autoDraft(s, 2026, 11, {}, 40, 1);
  let total = 0;
  for (const [d, hours] of Object.entries(plan)) {
    total += hours.length;
    assert.equal(R.validHours(s, hours), true);
    for (const h of hours) assert.equal(R.whyUnavailable(s, 2026, 11, +d, h), null);
  }
  assert.equal(total, 40);
});

test('autoDraft：每天選最長的可排區段（週一跳過 08 單獨一小時，排 13–17）', () => {
  const s = S();
  const plan = R.autoDraft(s, 2026, 11, {}, 4, 16);
  assert.deepEqual(plan, { 16: [13, 14, 15, 16] });
});

test('autoDraft：一天一段不夠時，第二輪補到目標', () => {
  const s = S();
  s.blockedDates = [];
  const plan = R.autoDraft(s, 2026, 11, {}, 130, 1);
  const total = Object.values(plan).reduce((a, v) => a + v.length, 0);
  assert.ok(total > 21 * 4, `total ${total}`);
  for (const [d, hours] of Object.entries(plan)) assert.equal(R.validHours(s, hours), true, `day ${d}`);
});
