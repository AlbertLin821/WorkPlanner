# 工讀排班 v2 設計（短版）

## 目的
期末報告專案，之後開源。讓學生能在任何年月排工讀班，並依自己的課表與限制自動擋掉不可排時段。

## 目標
1. 任意年份／月份切換，每月資料與目標工時各自保存；舊 11 月資料自動遷移。
2. 「限制設定」可編輯：課表（週幾＋起訖時分，含學期起訖日，學期外不擋課）、禁排日、週末是否可排、可排時間範圍、午休、連續工時上限與休息、每日上限。
3. 桌面單頁不捲動：頂部精簡統計列；左月曆；右側分頁「當日時段／排班明細」。手機改為分頁切換。
4. 互動式使用教學：聚光框＋說明卡＋上一步／下一步／跳過，首次自動啟動，「？」可重看。
5. PWA：manifest＋service worker，可安裝、可離線。

## 非目標
帳號、雲端同步、多人排班、30 分鐘班別（維持整點）。

## 作法（Approaches）
- **PWA 網頁（採用）**：一份程式碼跨 OS/手機，免費 GitHub Pages。
- 桌面 App（Tauri/Electron）：各 OS 打包與簽章成本高。
- 原生手機 App：iOS 上架年費、需重寫。

## 技術決定
純 HTML/CSS/JS、無建置工具。檔案：`index.html`、`styles.css`、`app.js`、`manifest.webmanifest`、`sw.js`、`icon.svg`。資料存 localStorage（key `workplanner-v4`）：`{settings, months:{'YYYY-MM':{plan,labels,target}}, tourDone}`。
