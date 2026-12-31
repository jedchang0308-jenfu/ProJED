# DEV-152 通知中心驗證紀錄

[驗收條件](../specs/SPEC-152-notification-center.md#acceptance) · [任務進度](../dev_task.md#dev-152-notification-center)

## DEV-152 開發與隔離驗收紀錄

受測範圍為 #196 基線加 [PR #197](https://github.com/jedchang0308-jenfu/ProJED/pull/197) 的 DEV-152 變更。Windows 本機使用測試建置、無視窗 Chromium／Edge、合成身分與隔離 PostgreSQL。瀏覽器整合測試攔截 HTTP，資料庫及權限另以原生 API 測試。以下結果不代表正式服務、真人或獨立 QC 簽核。

| 案例 | 實測結果與範圍 |
| --- | --- |
| N01 | 通過。兩篇公告、展開、Esc、重開與設定共用，無未讀標記。 |
| N02 | 隔離通過，正式對象辨識未完成。測無名單、修訂不符、符合、非本人、重複確認及另一用戶端讀回。展開教學保留計數。未觀察 Google 抓取。 |
| N03 | 通過。全站、停寫、收起與中心回查、修訂及取消由服務狀態測試和主站瀏覽器驗證。 |
| N04 | 隔離通過。維護及降級停寫、讀取、禁止重送、任務草稿和 Quick 保留輸入。 |
| N05 | 任務與 Quick 通過，無修改時安靜退場，身分不符不解鎖。另於會議與個人工作紀錄側欄實測停寫時修改標題、恢復、還原，提示正確退場。 |
| N06 | 通過。三版建置驗證手動採用、啟動、舊版保留、延後與操作頁更新。 |
| N07 | 隔離通過。明細、稍後、婉拒確認與接受、撤回、逾期，原生邀請權限另驗。 |
| N08 | 通過。兩封邀請、更新、日曆合計 4，逐筆降至隱藏。驗證邀請先完成及更新先完成。 |
| N09 | 隔離通過。同一瀏覽器兩頁共用測試服務狀態，另一頁接受後原婉拒確認失效。另測焦點、背景回應亂序與前景定時查詢。 |
| N10 | 隔離通過。驗撤權、錯人、等候核准、核准後加入、逾時、結果不明及重複點擊。以測試契約代替真人外部審核。 |
| N11 | 本機通過。主站及 Quick 版本保護、輸入與忙碌、目標改變、失敗回復及既有安裝見 DEV-141 測試。未使用實機麥克風或實體手機。 |
| N12 | 模擬視窗通過。280 工具列、320／390／1280 面板、高度 285、11 封含長標題、9+ 與輔具名稱、Esc 和焦點。實體鍵盤升降、讀屏器及裝置旋轉未驗。 |

### 重跑與證據

- [通知整合](../../scripts/verify-dev-152-notifications.mjs)用 `npm run verify:dev-152:notifications`。圖檔在本機 `output/dev152/`。另跑 [收件匣撤權及競態](../../qa/dev-139/s2/inboxRevocation.browser.mjs)。
- 主站 TypeScript、S1 型別、`verify:dev-139:s2` 659 項、`verify:dev-139:s3:frontend` 287 項通過。隔離資料庫 `verify:dev-139:s3:db:isolated` 和 `verify:dev-144:pg` 通過，本機結果目錄分別為 `output/qa/dev-139/s3/20261231T054024Z-8b02e176`、`20261231T053903Z-6a2336b6`。
- 版本驗收見 `output/playwright/dev-141/dev141-27476fde-recheck-7ef38717/result.json`，共 12 組。任務草稿 28 項見 `output/dev-152-maintenance/modal-isolated.json`。上述輸出留本機，不隨原始碼提交。

首次隔離 CI [52911130285](https://github.com/jedchang0308-jenfu/ProJED/actions/runs/52911130285) 的通知整合與 Quick 升級通過。HTTP 權限與行事曆驗證在重新進入設定時誤按「回到看板」，改依現有按鈕標題判斷。RAG 驗證等待 #194 已移除的 AI 按鈕，依 #195 改由隔離建置開啟既有側欄。RAG 仍驗真實 HTTP、回應、草稿與身分切換，證據僅代表側欄，沒有恢復產品入口。其他案例仍使用原候選建置。後續 CI 狀態見 [PR #197](https://github.com/jedchang0308-jenfu/ProJED/pull/197)。
