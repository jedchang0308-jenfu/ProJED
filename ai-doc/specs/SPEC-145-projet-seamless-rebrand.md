# SPEC-145：ProJet 無縫品牌更名（保留原網址與安裝身分）

- 文件狀態：`RD Implemented / Local Static & Build Verified / NOT RELEASED`
- 建立日期：2026-12-10（Asia/Taipei）
- 對應任務：[DEV-145](../dev_task.md#dev-145-projet-seamless-rebrand)
- 關聯契約：[SPEC-034](SPEC-034-fast-start-pwa-install-guidance.md)、[SPEC-041](SPEC-041-pwa-update-notification-cache-recovery.md)、[SPEC-122](SPEC-122-mobile-zero-data-quick-task.md)、[SPEC-139](SPEC-139-projed-jenfu-platform-onboarding.md)

## 1. 目標與已確認產品決策

將使用者可見的產品品牌由 `ProJED`／`ProJED-建待辦` 無縫更名為 **`ProJet`**／**`ProJet-快記`**，對齊現行水藍匯流箭頭 LOGO 與軟體使命——「將個人零散的想法與工作，逐一匯流連接上組織目標，形成共識，進而形成強大的力量」。

2026-12-10 使用者拍板決策：

1. **主程式顯示名稱**：`ProJet`（移除舊版 `3.0`）。
2. **快速入口顯示名稱**：`ProJet-快記`。
3. **過渡呈現**：不加「原 ProJED」過渡提示，使用者可見介面一律直接呈現 `ProJet`／`ProJet-快記`。
4. **無縫切換邊界**：不更換現行網址（origin／路徑不變）；可接受使用者點擊更新與重新登入，但不得要求更換書籤／分享連結／行事曆訂閱，亦不得造成未同步草稿、本機待辦或業務資料遺失。
5. **外部登入同意畫面**：因現役正式環境統一透過 `jenfu-platform-prod` 中央 SSO Broker 登入，Google OAuth 同意畫面維持共用平台名稱，不改成單一產品名 `ProJet`（2026-12-10 使用者確認）。

## 2. 明確範圍（改什麼 vs. 絕對不動什麼）

### 2.1 In Scope（使用者可見品牌層）

| 類別 | 修改檔案 | 更名契約 |
|---|---|---|
| 單一品牌常數 | `src/constants/brand.ts` | 匯出純字串常數 `APP_BRAND_NAME = 'ProJet'`、`QUICK_APP_BRAND_NAME = 'ProJet-快記'`、`APP_MAIN_LABEL = 'ProJet 主程式'` 等；不得引入 React、Zustand 或任何業務模組，確保 Quick Task 零業務載入契約（SPEC-122）不受破壞。 |
| 入口 HTML | `index.html`、`quick-task/index.html` | 主頁 `<title>` 改為 `ProJet 破界 \| 匯流想法，推進目標`；快速入口 `<title>`、`apple-mobile-web-app-title`、`<h1>` 改為 `ProJet-快記`，主程式連結改為 `前往ProJet-主程式`。 |
| PWA Manifest | `public/manifest.webmanifest`、`public/quick-task/manifest.webmanifest` | 主 Manifest `name` 與 `short_name` 改為 `ProJet`，`description` 對齊新使命，`shortcuts[0].name` 與 `short_name` 改為 `ProJet-快記`；快速 Manifest `name` 與 `short_name` 改為 `ProJet-快記`。**嚴格保留 `id`、`start_url`、`scope`、`display`、`icons` 不變。** |
| 版本化載入入口 | `scripts/pwa-version-entry.mjs` | 載入頁 `<title>`、狀態文與載入未完成標題改為 `ProJet`。 |
| 前端 UI 與提示文案 | `src/components/AuthGate.tsx`、`src/components/LocalHostLogin.tsx`、`src/components/AppInstallAssistant.tsx`、`src/components/OptionalIconReinstallGuide.tsx`、`src/features/originSwitch/OriginSwitchGuide.tsx`、`src/features/originSwitch/installGuidance.ts`、`src/quickTask/main.ts`、`src/features/quickTaskCapture/install.ts`、`src/components/Rag/RagSidebar.tsx`、`src/services/authService.ts`、`src/services/googleCalendarService.ts`、`src/store/useWbsStore.ts`、`src/features/backup/package.ts`、`src/features/meetingTaskResolution/meetingAnalysisService.ts` | 使用者可見名稱全面改為 `ProJet`／`ProJet-快記`；不新增「原 ProJED」過渡提示。`OptionalIconReinstallGuide.tsx` 與 `quickTaskCapture/install.ts` 在 Android「設定 → 應用程式」解除安裝排查說明中，保留搜尋舊版已安裝 App 名稱的實用說明即可，主標與所有按鈕均改為 `ProJet`／`ProJet-快記`。 |
| 後端可見頁面與 AI 提示 | `server/http.ts`、`server/meetingSynthesis.ts`、`server/ragHttp.ts` | 登入失敗回退頁 `<title>` 改為 `ProJet 登入`、連結改為 `開啟快記`；AI 會議統整與 RAG 系統提示改稱 `ProJet`。 |
| 驗證腳本與測試夾具 | `scripts/verify-dev-145-projet-rebrand.mjs`（新增）、既有斷言 `ProJED`／`ProJED-建待辦` 品牌字串的 verifier 與 `qa/dev-139/s3/origin-guide.fixture.tsx` | 更新受品牌顯示字串影響的驗證斷言，並新增 DEV-145 專屬契約檢查，同時驗證技術識別碼未被誤改。 |

### 2.2 Out of Scope（絕對不動，確保無縫相容）

- **網址與來源**：不更換現有網站 origin、`/`、`/quick-task/`、Firebase Hosting、Cloud Run URL、OAuth redirect URL、看板邀請連結與行事曆 `.ics` 訂閱網址。
- **PWA 安裝身分與快取機制**：不改 `manifest.id`（`/` 與 `/quick-task/`）、`start_url`、`scope`、`/sw.js`、圖示資產路徑與 `meta[name="projed-shell-version"]`。
- **本機儲存、Session 與 HTTP 協定**：不改 `localStorage` key（`projed*`）、IndexedDB 名稱、Cookie 名稱、`x-projed-*` headers、window diagnostics 識別名。
- **資料庫、API 與備份格式**：不改 PostgreSQL schema（`projed_core`／`projed_contract`）、RLS、migration、API 路徑、ICS `PRODID`／`UID`／`X-PROJED-*`、備份 JSON 內部 schema、Repo 名稱與既有發布收據。
- **遠端與正式操作**：本階段只做本機開發、文件與驗證；不執行遠端 migration、不修改 GCP／Firebase／Supabase 設定、不自動發布正式環境。

## 3. PWA 與平台過渡行為（沿用 SPEC-041 契約）

本更名同時包含「網頁畫面更新」與「Manifest `name`/`short_name` 安裝資訊變更」，依 [SPEC-041](SPEC-041-pwa-update-notification-cache-recovery.md) 分層認定：

1. **網頁與 App 內部畫面**：使用者點擊既有「更新」按鈕（或重新載入／重新登入）後，即刻顯示 `ProJet`／`ProJet-快記`，且本機未同步待辦與草稿保持完整。
2. **Android 已安裝 WebAPK 桌面名稱**：因 `id`、`start_url`、`scope` 維持不變，不要求重裝或清除資料；但依 Chrome／Android 原生安全規則，名稱變更會由系統排程觸發一次原生名稱確認，不宣稱發布後立即於所有手機同步改字。
3. **iOS 已加入主畫面捷徑**：開啟後內容立即顯示 `ProJet`／`ProJet-快記`；系統桌面捷徑底下的文字由 iOS 鎖定於安裝當下，不影響正常使用。

## 4. 驗收標準

- **AC-145-01（主／快速入口名稱）**：`index.html`、`quick-task/index.html`、`public/manifest.webmanifest`、`public/quick-task/manifest.webmanifest` 與 `scripts/pwa-version-entry.mjs` 全面呈現 `ProJet`／`ProJet-快記`，不殘留 `ProJED 3.0` 或「原 ProJED」過渡提示。
- **AC-145-02（安裝身分與無縫邊界保留）**：兩個 Manifest 的 `id`、`start_url`、`scope`、`display` 與 `icons` 路徑與改名前完全一致；Quick Task 零業務依賴契約（DEV-122）維持通過；`localStorage`／IndexedDB／HTTP header／ICS 技術識別碼未變更。
- **AC-145-03（前端與後端可見文案一致）**：登入頁、安裝助理、快速建待辦、跨網址引導、RAG 快捷提示與後端登入回退頁全面使用 `ProJet`／`ProJet-快記`。
- **AC-145-04（本機靜態與建置回歸）**：`npm run verify:dev-145-projet-rebrand`、`npm run verify:dev-034-pwa-install-guidance`、`npm run verify:dev-122-mobile-zero-data-quick-task`、`npm run verify:daily`、TypeScript 與 `build:test` 通過。
- **AC-145-05（真機安裝名稱遷移分層）**：本機自動化驗收不替代 Android WebAPK 原生名稱變更實機確認；正式發布時若需驗證已安裝 Android 手機桌面改名，依 SPEC-041 另記實機證據。

## 5. 本機驗證紀錄（2026-12-10）

- `npm run verify:dev-145-projet-rebrand`：7/7 PASS（驗證單一品牌常數純淨性、雙 Manifest 名稱與 `id`/`start_url`/`scope` 保留、HTML／版本化載入入口／前後端可見文案一致性與無「原 ProJED」過渡提示）。
- `npm run verify:dev-034-pwa-install-guidance`：23/23 PASS。
- `npm run build:test`：Vite + PWA Service Worker 建置通過，已確認 `dist/manifest.webmanifest` 與 `public/manifest.webmanifest` 一致。
- `npm run verify:dev-122-mobile-zero-data-quick-task`：26/26 PASS（含 Quick Task 零業務載入契約與雙 Manifest 一致性）。
- `tsc --noEmit` 與 `tsc -p tsconfig.server.s2.json --noEmit`：PASS。
- 受影響檔案 ESLint：0 errors（9 pre-existing warnings）。
- `npm run verify:daily:contract`、`npm run verify:core-regression-static`（11/11）、`npm run verify:calendar-feed-ics`：全部 PASS。
- **未執行／後續項**：Google OAuth 同意畫面依使用者確認維持 `jenfu-platform-prod` 共用平台名稱；Android 已安裝 WebAPK 原生名稱變更列為正式發布後實機確認。
