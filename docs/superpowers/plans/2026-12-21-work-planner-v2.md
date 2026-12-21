# 工讀排班 v2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把單檔 11 月排班頁改成可跨年月、限制可編輯、單頁不捲動、含互動教學的 PWA。

**Architecture:** 純函式規則引擎（`js/rules.js`）與儲存遷移（`js/store.js`）以 UMD 形式同時給瀏覽器與 Node 測試用；`js/app.js` 負責 UI；`js/tour.js` 負責導覽。不使用 ES modules，讓直接雙擊 `index.html`（file://）也能運作。

**Tech Stack:** HTML/CSS/JS（無建置工具）、Node 內建 `node:test` 做單元測試。

**Spec:** `docs/superpowers/specs/2026-12-21-work-planner-v2-design.md`

## Global Constraints
- 介面文字為繁體中文；時區以 Asia/Taipei 判定「今天」。
- 時段單位：整點一小時；課程／午休時間可到分鐘，只要與該小時重疊就擋掉。
- localStorage key `workplanner-v4`；需遷移 `workplanner-nov-2026-v3` 與 `workplanner-nov-2026-hourly-v2`。
- 預設限制＝原檔規則（週一二四 09:10–12:00、週三 08:00–12:00、週五 16:20–18:10、11/19、11/20 禁排、週末不排、08–18、午休 12–13、連續 4h 休 1h、每日 8h）。
- 桌面視窗 ≥ 900×600 時，整頁不出現捲軸。

## Review Focus
- 修改限制後，既有排班與新限制衝突 → 標紅並可一鍵移除，不可默默刪除。（Task 1 `conflicts` 測試）
- 2 月（28/29 天）、從週日開始的月份 → 月曆格數正確。（Task 1 `daysInMonth`、`monthGrid` 測試）
- 學期起訖空白 → 課表每天都生效；學期外日期不擋課。（Task 1 測試）
- 舊版資料遷移後不重複遷移、壞資料不讓程式崩潰。（Task 2 測試）
- 限制設成極端值（開始≥結束、連續上限 1）→ 不當機、`maxHours` 回傳合理值。（Task 1 測試）

---

### Task 1: 規則引擎 `js/rules.js`
**Files:** Create `js/rules.js`, `tests/rules.test.js`, `package.json`（`"test": "node --test tests/"`）

**Produces:**
- `DEFAULT_SETTINGS`：`{dayStart:8, dayEnd:18, lunch:{enabled:true,start:'12:00',end:'13:00'}, allowWeekend:false, blockedDates:['2026-11-19','2026-11-20'], maxDaily:8, maxStreak:4, restHours:1, semester:{start:'2026-09-01',end:'2027-01-15'}, courses:[{id,name,weekday,start,end}...]}`
- `daysInMonth(y,m)`, `dayOfWeek(y,m,d)`, `monthGrid(y,m) -> {offset, days}`（週一為首）, `ymd(y,m,d) -> 'YYYY-MM-DD'`
- `whyUnavailable(s,y,m,d,h) -> string|null`（指定不排班／週末／午休／課程名稱）
- `validHours(s,hours) -> bool`：每段連續 ≤ maxStreak、總數 ≤ maxDaily、相鄰兩段間隔 < restHours 時兩段都必須 < maxStreak
- `maxHours(s,y,m,d,already) -> int`：DP（state = 目前連續長度、上一段長度、間隔），結果取 `min(maxDaily, best) - already.length`
- `conflicts(s,y,m,plan) -> [{d,h,reason}]`, `toRanges(hours)`, `autoDraft(s,y,m,plan,target,fromDay) -> plan`

- [ ] 寫測試：原檔規則下 2026/11/13（五）可排 8–11,13–15；11/16（一）08、09 被「上課」擋；11/19 回傳「指定不排班」；`validHours([8,9,10,11,12])` false；`maxHours(11/13)`=6；2028/2 有 29 天；學期外 2027/02/01（一）09 點可排；`conflicts` 在新增週五 13:00 課程後回報該小時；`dayStart>=dayEnd` 時 `maxHours` 為 0。
- [ ] 跑 `npm test` 確認失敗 → 實作 → 通過 → commit。

### Task 2: 儲存與遷移 `js/store.js`
**Files:** Create `js/store.js`, `tests/store.test.js`
**Produces:** `loadState(storage) -> {settings, months, tourDone, view}`、`saveState(storage,state)`、`monthKey(y,m)`、`getMonth(state,y,m) -> {plan,labels,target}`（不存在則建立 target 40）。
- [ ] 測試：v3 資料遷到 `months['2026-11']`；v2 資料遷入 plan；壞 JSON 回預設；已有 v4 不再遷移；settings 缺欄位以預設補齊。
- [ ] 失敗 → 實作 → 通過 → commit。

### Task 3: UI 與單頁版面
**Files:** Create `index.html`, `styles.css`, `js/app.js`；Delete `November_2026_work_planner.html`（保留於 git 歷史）。
- 頂列：標題、月份切換（‹ 年月 ›＋`<input type=month>`、「今天」）、精簡統計、按鈕「限制設定」「?」。
- 主區：左月曆（列數依月份 5/6 列平均撐滿）＋動作列（自動排草案／複製／CSV／清空）；右側分頁「當日時段」「排班明細」。
- 限制設定 `<dialog>`：分頁「課表」「禁排日」「工時規則」；儲存後若有衝突顯示數量與「移除衝突時段」。
- <900px：底部分頁列切換「月曆／當日／明細」，仍 100dvh 不捲動。
- [ ] 瀏覽器實測 2026/11 既有資料、切到 2027/2、修改課表、窄螢幕。commit。

### Task 4: 互動教學 `js/tour.js`
**Produces:** `Tour.start(steps)`；step = `{el, title, text, before?}`。遮罩聚光框以 transition 移動並有脈動外框；卡片含「上一步／下一步／跳過」與進度；←/→/Enter/Esc；resize 重算。首次（`tourDone` false）自動啟動，「?」重看。
- [ ] 實測桌面與手機寬度各跑一次。commit。

### Task 5: PWA 與文件
**Files:** `manifest.webmanifest`, `sw.js`（快取 app shell，cache-first）、`icons/icon-192.png`, `icons/icon-512.png`, `icons/icon.svg`, `README.md`
- [ ] 以本機 http server 確認 manifest 與 service worker 註冊無錯誤。commit。
