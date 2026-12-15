# DEV-139 ProJED 維護與回復

本工具只讀取 Cloud Run、排程、標記與維護回應，輸出單步計畫。它不送出 PATCH、不派送 Job、不連 SQL。必須在主控開放本站窗口後，才可用既有授權發布程序逐步套用。所有步驟使用同一對已核准的 Web 與分析映像。工具提交不替代其 sourceRevision。

## 輸入與執行

核對前版分析 Job。首次切換可省略 `analysisEntryStage` 或指定 `legacy`。已配對直連的前版須在輸入 JSON 指定 `"analysisEntryStage": "direct"`，全程與回復固定同一值。兩個直連網址及各自唯一舊別名均由原生設定產生，任何差異都停止。

Node 24.12 以上。從專案根目錄執行。設定 JSON 的 `active`、`activeEvidence`、`candidate`、`candidateEvidence` 分別指向主控核准的兩份原生容量綁定及其雜湊證據檔。`serviceUid`、`jobUid` 取自開始前的 ProJED v2 正式讀回，全程固定。只接受同一 DB binding 與既有直連、別名組合，不含 migration。核對前任、候選 digest 與建置收據。先確認現役 revision、排程、是否有人工或帶 override 的啟動、發布鎖與在途作業。不得開啟 impersonation。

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
