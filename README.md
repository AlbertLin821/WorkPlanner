# 工讀排班 Work Shift Planner

替學生排每月工讀時段的小工具。先輸入課表與限制，它會自動擋掉上課、午休、禁排日，並檢查「連續工作要休息」「每日上限」等規則。

- 可切換任何年份、月份，每月的排班與目標工時分開保存
- 「限制設定」可編輯課表（含學期起訖）、不排班日期、工作時間、午休與休息規則
- 修改限制後，與新規則衝突的既有時段會標紅，並可一鍵移除
- 自動補滿目標、複製排班表、下載 CSV
- 第一次開啟有互動式教學，按右上角「?」可重看
- PWA：可安裝到 Windows／macOS／Android／iPhone 主畫面，離線也能用
- 資料只存在使用者自己的瀏覽器（localStorage），不會上傳

## 使用

直接雙擊 `index.html` 就能使用。若要啟用「安裝成 App」與離線功能，需要透過 http 開啟：

```bash
npm start            # 等同 python -m http.server 5173
# 瀏覽器開 http://localhost:5173
```

### 自架部署（Docker + nginx）

`deploy/` 內有 nginx 設定與 docker compose 檔，`deploy/deploy.sh` 會先跑測試，再把網站檔案上傳到伺服器並啟動容器（只開在 `127.0.0.1:8088`）：

```bash
DEPLOY_HOST=你的伺服器 bash deploy/deploy.sh
```

對外網址可用 Cloudflare Tunnel 或任何反向代理指到 `http://localhost:8088`。也可以直接放到 GitHub Pages 等靜態空間。

## 測試

```bash
npm test             # Node 內建 node:test，不需安裝任何套件
```

## 專案結構

| 檔案 | 說明 |
|---|---|
| `index.html` | 頁面結構 |
| `styles.css` | 版面（桌面單頁不捲動、手機底部分頁） |
| `js/rules.js` | 規則引擎：可排判斷、休息規則驗證、單日最多可排時數（動態規劃）、自動草案 |
| `js/store.js` | localStorage 讀寫與舊版資料遷移 |
| `js/tour.js` | 互動式教學導覽 |
| `js/app.js` | 介面邏輯 |
| `sw.js`、`manifest.webmanifest`、`icons/` | PWA |
| `tests/` | 單元測試 |

## 授權

MIT
