# DEV-139 ProJet 維護與回復

本工具只讀取 Cloud Run、排程、標記與維護回應，輸出單步計畫。它不送出 PATCH、不派送 Job、不連 SQL。必須在主控開放本站窗口後，才可用既有授權發布程序逐步套用。所有步驟使用同一對已核准的 Web 與分析映像。工具提交不替代其 sourceRevision。

DEV-151 登入保護沿用映像證據的 Web 來源。prepare 前核對基準及候選，activate／restore 前重核切流目標，須為 59a1aac7 或其後代。缺歷史時先補齊受保護來源。ec31a109 缺逐次登入查核，不可回切。維護及排空仍可執行。來源檢查不取代撤權驗收。

## DEV-144 AI 接線與 schema 回復

正式 AI audience 固定為目前 main origin；`shared/projedAiDeployment.mjs` 的既有 Platform workload subject/email 只用於服務驗簽。本人仍由原 Principal、Google proof、app-native ID、Session snapshot 與撤權流程決定。啟用不新增 IAM、Secret、角色或公司模型 fallback。

65 筆來源保留主線原 61 筆與 AI 三筆 SQL，再以 forward-only 0063 合併 Session fence。舊的 61 筆 binary 不支援 65 筆 ledger。發布分兩個維護切片：先發本版相容 binary，`aiConnection:"disabled"`，驗明原 61 筆正常登入與業務；再沿正常 migration executor 升至 65，並以這個相容 binary 作回復目標。之後才發 `aiConnection:"enabled"` 的配對候選。AI 關閉時僅接受 checksum 完整的 61 或 65；啟用時只接受 65。不得在 schema 升級後將更早的 61-only image 指回流量，也不做 down migration。

正常 maintenance config 可指定 `aiConnection:"disabled"|"enabled"`，並維持 `analysisEntryStage:"direct"`。涉及 schema binding 的候選，兩份 immutable image `buildProof` 都必須包含相同的完整 `binding`，其 `staticFixtureSha256` 與既有 proof 相符；可選的 `candidateBinding` 檔只能逐欄相等，不能自行替代 artifact 證據。planner 只允許同一 DB、roles、IAM logins 及不變的原 migration hashes 加上來源 suffix。回復仍沿原 maintenance/zero-connections/parked-worker 契約；AI env 只加入 Web，不傳給分析 worker。原有 model binding、排程及 worker 觸發資格不變。

`-AiRecoveryOnly` 的原隔離 runner 驗真 61→65 migration/replay 與兩種 feature 狀態的 startup/readiness；OIDC pure 測試只證本地生成金鑰的精確驗簽政策，不替代正式 Cloud Run token、本人業務資格或實際客戶端驗收。

原有配對映像的離線查核步驟，分別執行 `node scripts/lib/dev144-paired-proof.mjs runtime <sourceRevision> <releaseId>` 及同命令的 `asr-job` 版本產生容器內 `node -e` 參數。由對應 source Git blob 產生預期雜湊。各映像沿原非特權、無網路查核，收集同次建置的兩筆 `PLACEMENT_RELEASE_PROOF`，與 Cloud Build 的 `results.images`、來源 generation 及狀態一併交給原 planner。兩筆須為不同 target，逐一核對 release tag、provider digest、完整 binding 與前端樹。

## 輸入與執行

核對前版分析 Job。首次切換可省略 `analysisEntryStage` 或指定 `legacy`。已配對直連的前版須在輸入 JSON 指定 `"analysisEntryStage": "direct"`，全程與回復固定同一值。兩個直連網址及各自唯一舊別名均由原生設定產生，任何差異都停止。

若上次只更新 Web，分析 Job 仍使用較早的映像，另提供 `activeAnalysis` 和 `activeAnalysisEvidence` 指向該 Job 原建置的容量綁定與完整證據。兩版各自驗證配對映像，僅允許靜態檔雜湊、來源和版本不同。原 Job 必須符合其完整設定，回復時沿用該版本。候選仍須來自同一建置。

Node 24.12 以上。從專案根目錄執行。設定 JSON 的 `active`、`activeEvidence`、`candidate`、`candidateEvidence` 分別指向主控核准的兩份原生容量綁定及其雜湊證據檔。`serviceUid`、`jobUid` 取自開始前的 ProJet v2 正式讀回，全程固定。只接受同一 DB binding 與既有直連、別名組合，不含 migration。核對前任、候選 digest 與建置收據。先確認現役 revision、排程、是否有人工或帶 override 的啟動、發布鎖與在途作業。不得開啟 impersonation。

```powershell
$dir = 'output/health/release-1214'
$action = 'pause'
$plan = "$dir/$action-$([guid]::NewGuid()).json"
gcloud.cmd auth print-access-token --quiet | node scripts/plan-dev139-maintenance.mjs $action "$dir/maintenance-input.json" $plan
```

憑證僅經 stdin。計畫可能含受管設定，保留在受控目錄，不貼出內容或提交 Git。每次只取當步所需的最新讀回。套用前再比對兩個 etag、排程、當前流量和批准版本，嚴禁改寫計畫或移除條件。不允許並行維運。若回應不明或 etag 改變，唯讀查操作與資源，不重送舊計畫。等調和完成、UID 不變、被改資源 generation 前進，重新產生下一步。失敗留在最近的安全狀態。

## 舊站繼續服務

- `pause` 只在分析 Job 固定 `node dist-server/server/meetingAsrJob.js --check-only`。既有 Web 的完成上傳先提交交易才以空 body 呼叫 Job。仍可能產生 execution，但只做離線檢查，不領件、寫入、連 DB 或呼叫模型。維持排程 PAUSED，禁止人工啟動或 overrides。先前已啟動的正常任務仍須結束。
- `verify-paused` 檢查實際 Job template、完整執行清單、標記、修訂與路由。通過後才交主控檢查舊版 Web 5＋背景 0。這不證明上傳已禁用。暫停不延長分析期限，原始完成上傳的期限為 24 小時，另受原授權及保留期限約束。若無法保證待辦有足夠餘裕或不能安排恢復後的喚醒，不套用。無法安全暫停就不能用舊版宣告符合全站 5 條。

## 切換與回復

1. `prepare` 用既有 Node 映像建立獨立維護修訂，只有 HTTP 回應，沒有應用入口、DB 設定或代理。此時不改現役流量。`hold` 將 100% 指向維護並移除舊 tag。讀回舊 Active 條件為 RETIRED、無其他可連線修訂、無在途執行，正式網址應回 503。
2. `count-query` 只產生唯讀彙總查詢。由主控既有獨立觀察連線透過已驗明的 Cloud SQL 目標在 jenfu_prod 執行。查詢只統計本站 runtime 登入，包含閒置連線，無業務內容。觀察者提供 JSON 檔，`instance` 為觀察者實際連線的完整 instance connection name，`result` 為查詢返回的 JSON 物件。禁止從預期值補填實例或連線數。沒有獨立觀察來源就停止。
3. `stage`、`rollback-job`、`restore` 都要在範例命令的計畫路徑後加一個觀察檔路徑，每步重新取樣。僅接受 60 秒內、當前 Web 與 Job generation、零 runtime 連線。套用時仍須有效。`stage` 以固定維護流量建立候選，不給候選 tag。讀回後 `pair` 以原配對工具驗證新 Web，更新同版 Job 並解除檢查模式。無自動派送，保持維護直到兩映像驗明。`activate` 將流量及原 tag 一起指到新修訂。`verify-live` 確認單一 Web、Job 設定及工作清單。如已有正常執行，等其完成再確認。主控另驗登入、授權、CPU 與實際容量。
4. 如需回復且新版 Job 已解鎖，先 `pause`。若新版已接流量，再 `hold`。維護中等待所有 DB 修訂退役與連線清空。若已換 Job，先 `rollback-job` 退回舊映像並保留檢查模式。再 `restore` 把流量及原 tag 指回仍保留的舊修訂，接續 `verify-paused`。舊 Web 5 時禁止恢復舊 Job 正常模式。任何未辨識的漂移、候選調和失敗、連線未歸零均不得開放另一個 DB 版本。
5. 正常切換後依已授權的業務流程確認待處理項目由下一次有效觸發接續。恢復指令本身不派工，不會靠暫停中的排程自動補送。沒有處理業務資料的授權就交回主控，不可擅自觸發或改期限。

## 看板刪除與邀請重發的相容前版
先驗證 65 筆主線加上唯一 0064_board_scope_and_invite_rotation_v1 雜湊的相容映像。舊版讀寫不依賴新欄位。維護時保留此配對作回復，禁止把只認原 65 筆的舊映像指回已完成遷移的資料庫。沿用正式停止作業、零連線、配對與讀回檢查。未完成 66 筆精確核對前不得開放重發。

## 0064 看板與邀請
現版要求 66 筆。pre-board-scope 只用於原 65 筆背景作業的讀回比對，舊 profile、原始 Git blob、映像檔案筆數和雜湊都須相符。新候選仍執行全量驗證。既有 AI 關閉限定的 61 筆前版驗證由 61 升至 66。維護期間沿專用 migration Job 的 managed migrate 執行 0064，核對完整 ledger 及工作結果，失敗保留首敗並按實際 ledger 決定回復版本。保持撤權觸發器及外部核准資格，禁止清除或回寫舊遷移。

## 站內邀請回復
先發布 66 筆來源的相容前版，依序只接受 0065_recipient_inbox_v1 (b576299723ce44be3ce0b3a12ef28ae7bd418dc3ef003e717dc13309c187a052)。兩欄可空，原版不執行收件者婉拒。另固定後續 0066_invitation_letter_v1 (b3cc84c27e6e88bf67897ba4c27a293fbbd6a0f666fe54ff0c6479fa50c3da3d)；正式切換前需驗明 68 筆完整帳本，保留原配對回復及零連線檢查。

## JENFU/DEV-025 相容探測

舊根路徑保留原文，另在相同網址核對狀態、原生工作階段 API 與 HTML 導覽，全部要求 503、no-store、Retry-After 60、無 Cookie。只接受全舊格式或完整 v1，拒絕混合格式與任意 503。/_projed_hold 只代表啟動成功。沿原 DEV-139 切流及回復次序，保留容量與排空驗證。

### JENFU/DEV-025 預告交接

開發 migration 0067_release_notice_v1.sql 建立本站單筆公告。runtime 只能讀公開欄位。scripts/lib/release-notice-owner.mjs 由核實來源及目標的 owner 以原 migrator 連線使用，在同一受控發布取得 noticeGeneration 後，使用 changeNotice 發布、延期或取消。releaseDigest 必須綁定本次不可變發布識別，禁止接收瀏覽器輸入。eventId 另用公開 UUID，延期與取消保留相同識別。競爭或不明結果先由 owner 讀回核對，不以新版本號盲重送。有效期最多 24 小時。過期只撤除提示，維護仍由流量與實際服務判斷。

受控 68→70 升級先在原 68 筆上驗證本版配對映像並保留為相容回復目標，再以同源 managed-jobs 的 migrate 在同一交易套用第 69、70 筆。任何一筆失敗時兩筆均不提交，核對仍為 68 筆才能依原配對回復。第 70 筆僅將 ASR 預算判斷先按既有 run UUID 查找，保留原權限與月份條件。升級後不得回切不支援該 ledger 的舊映像。若尚無可用的已驗證回復映像，停止遷移。舊 schema 缺表時沿用原服務狀態。首次升級期間舊版不能顯示預告。

沿原 projed-prod-migration 綁定的 managed-jobs 映像，單一模式 notice，環境 PROJED_RELEASE_NOTICE 為 JSON，只有 sourceRevision、releaseId、change 三欄。前兩欄必須等於映像內 http-artifact-manifest.json，change 使用字串 read 讀取 generation 或提供上述操作物件。排程與延期提供 action、generation、eventId、scope、startsAt、expiresAt，取消只提供前三欄。只准在已完成的同源 ledger 經既有身分與鎖執行，不套用任何 DDL。未知結果另核對 /api/service-status 及 Job 回執，不得只憑 generation 推定成功。

## DEV-144 / DEV-151 · 70 → 72

現役 70 筆只作前版核對，pre-admission 綁定既有 profile 與 Git 來源每筆雜湊。候選仍須完整 72 筆與成對映像證明。先準備可讀 70 筆的相容版本，再沿既有維護流程追加 0069、0070。升級後回復僅可使用支援 72 筆的相容映像，禁止降版資料庫。

## 看板權限升級

pre-privacy 僅核對 72 筆前版，逐筆比對來源與固定 profile。新候選須證明完整 74 筆，維護期間依序追加 0071、0072。升級後只可回復至支援 74 筆的映像，不降版資料庫。
