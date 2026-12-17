# DEV-148 ProJet 全系統更名與相容遷移

主控 ProJet · 2026-12-17 · 開發中，未發布。基準 ad526f58。沿用 [SPEC-145](SPEC-145-projet-seamless-rebrand.md) 的網址與資料保護，另行擴大技術識別碼遷移範圍。[分專案指令](DEV-148-handoffs.md)

## 目標及邊界

產品 ProJet／ProJet-快記（破界），代碼 projet，前綴 PROJET_。所有現行可遷移名稱均納入。保留網址的 host、path、查詢參數、callback、分享、邀請、圖示、訂閱、Git 入口與 PWA 安裝身分。不可變識別碼和歷史證據單列。不得全庫取代使用者文字，或把別名當作新帳號或額外授權。

## 主控進度與依賴

1. **已開始**。先修正 PWA bridge、AI 工具說明、登入錯誤、行事曆顯示與測試夾具。既有 PRODID、UID、X-PROJED、編輯器 namespace 及診斷 API 等待消費端驗證。執行 node --import tsx --test qa/dev-148/brand.test.mjs、node scripts/verify-dev-145-projet-rebrand.mjs、npm run verify:dev-144:unit、tsc --noEmit -p tsconfig.server.json。
2. **基準待補**。正式 jenfu-platform-prod／jenfu_prod 的 PostgreSQL 17 管理面可見，備份與 PITR 已開，尚未演練。65 份 migration 不等同正式 ledger。唯讀列舉物件、角色／ACL、RLS、函式、動態 SQL、跨 schema 依賴、app_key 分布及相容讀者。以一致快照或增量水位比較各表主鍵集合、筆數、關聯、時間及內容摘要，不匯出私人資料。補 Firebase Hosting 403、歷史 GCP 用途、資源層 IAM 及 ERP 回報。
3. **接收端先行**。等 Platform、OrgMaster 新版測試向量。舊／新讀寫端四種配對明列允許或拒絕。綁定身分、權限、撤權序號與操作 ID。新舊環境變數同值可共存，衝突停止啟動，不輸出值。同步 HTTP header、Cookie、AI、診斷、程式符號、檔名、CI、npm 名稱與現行文件。舊版仍使用時保留讀取能力。
4. **資料與用戶端**。依角色分工新增 forward-only migration，先驗證舊程式仍能讀寫，禁止改已套用檔。處理 projed_core／projed_contract、角色、marker、函式和政策。瀏覽器逐帳號搬移 IndexedDB、草稿、錄音、偏好與快記。測容量不足、中斷重試、跨分頁衝突及舊備份匯入，驗證後才淘汰來源。Google 事件辨識 PROJED_ID，訂閱 UID 不得造成複製或刪除。驗證舊 PWA 原地升級、離線重連與分享。
5. **雲端隔離演練**。保留 projed-prod 原入口。逐項規劃 17 個服務變數、Platform 七個設定、五個服務帳號、兩個自訂角色、兩組共六個 SQL 登入、migration 與 meeting jobs、音訊桶、映像庫、Secret 引用及排程。舊桶逐物件比對版本、摘要、讀取權限和增量，驗證既有播放。排程維持 PAUSED。盤點六個 probe jobs 與 projed-cc78d、projed-test、projed-485502、gen-lang-client-0565144420，先釐清 owner 和復原依賴。
6. **正式切換未授權**。各 owner 回報版本、CI、契約、隔離復原及核准範圍後再安排。先接收端，後發送端，最後淘汰舊寫入。錯誤、資料差異、權限或效能異常立即停止擴大，保持舊契約與原資料，依已演練流程切回相容版本並核對增量。禁止 down migration 或重放未知結果。
7. **工具與收尾**。核對 GitHub URL 保留能力再決定 repo 名稱。最後搬本機目錄、Codex、BAT、私人設定及工作樹。先查程序與路徑占用，比對前後 refs、HEAD、dirty/untracked 雜湊、Junction、雙向指標及啟動入口。不得影響其他工作階段。

## 結案條件

主控收齊每個 owner 回報，以相同版本驗證真人 Main／Quick、記住裝置、停權與跨站登出、AI 授權及操作去重、WBS 與任務清空重載、會議附件與錄音、排程、備份還原、行事曆、跨站權限與容量。重掃大小寫、檔名及部署資源。每項剩餘舊名註明必要性、責任方及退場條件。舊版本仍有讀者或任一必要案例未通過不得結案。

## 2026-12-17 開發交付邊界

本輪僅交付分支、PR、CI 和隔離驗證。禁止合併後直接切換正式服務。執行 npm run verify:dev-148 及 npm run verify:dev-139:s2:unit。新版備份由新客戶端產生，舊 Supabase RPC 仍收到既有格式。發布順序須先升級所有 reader，再開放新版下載，舊客戶端不能保證可讀新格式。四個導覽偏好在並存期以舊分頁的鍵為準，保留刪除語意。未切換會議錄音、草稿、授權或其他持久儲存。

Platform #332 和 ProJet #117 使用同一份八組版本向量，v7 僅隔離解碼。OrgMaster #362 提供行政 v6、principal 和目錄 v2 候選。正式 v4 維持，不允許跨版消費授權碼。候選不等於端到端登入、實際撤權或正式 SQL 權限驗收。

在 Windows 使用 npm run verify:dev-139:s3:db:isolated。以 DEV-139 nonce 資料庫及 seed 在交易內更名兩個 schema，逐一重建引用舊 schema 的函式並比較權限與 RLS，驗證無 actor 不能查看 profiles，最後 rollback 並跑原有 HTTP 回歸。這是隔離測試，不能將動態 DDL 用於正式資料庫。正式 migration 須有實際 catalog、相容期呼叫端與復原演練。維持舊資料身分、AI 去重範圍及 GCP 資源，直到各 owner 核准切換。

## 2026-12-17 儲存遷移與發布

使用者已授權完成隔離驗證後正式切換，原網址不變。沿用既有 IAM、Secret 和音訊桶，不建立重複權限或額外儲存。既有正式 PostgreSQL 物件需按既有契約驗證，演練腳本禁止用於正式庫。

任務草稿、會議草稿及音訊佇列按原 origin 首次開啟時遷移。原 v1 的升版交易排除同時寫入，目的端先以嚴格 durability 寫入，再檢查完整欄位、Blob MIME 與逐段位元，來源交易最後才將舊 store 替換為識別標記。任何不一致不得合併或覆寫。遇到舊分頁占用先關閉該程式的其他舊頁再重試，來源交易中斷會保留原庫；不得清站台資料。新舊標記不符需保留兩側並診斷。版本切換後禁止將舊版前端當成可直接回退的讀取程式，復原建置須包含相同的儲存讀取層。保留快記原佇列、會議 session 緊急備份及其既有 scope，避免離線資料重送。

在具備 Playwright 的環境執行 npm run verify:dev-148:drafts，可指定 DEV148_PLAYWRIGHT 套件目錄與 DEV148_CHROMIUM 無視窗執行檔。採用新 context 與攔截的測試來源，無需正式帳號。測試應覆蓋舊頁占用、額度不足、交易中斷、同鍵衝突、兩個帳號、錄音讀取、登出清除與避免刪除後復活。
