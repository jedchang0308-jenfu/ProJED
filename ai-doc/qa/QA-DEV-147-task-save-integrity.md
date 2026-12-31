# DEV-147 任務儲存隔離驗證

[規格](../specs/SPEC-147-task-save-integrity.md) · [任務](../dev_task.md#dev-147-task-save-integrity)

[開發範圍與測試版本](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/dev_task.md#L100-L106)

- **A／B**　正常任務詳情、清單（GoalView）在隔離 HTTP + PostgreSQL 通過 26 步，涵蓋儲存、關閉、復原重做、重載、角色排序、400 修正、回傳舊值後讀回不重送。未掛載的 WBS 列另用模擬 HTTP 跑 5 次寫入、2 項阻擋，隔離檢查拒絕後 IndexedDB 草稿、跨帳號、晚到回應及確認後各項副作用只執行一次。甘特日期由共用規則及排程測試覆蓋，未以真人拖曳驗收。
- **C**　Windows、Node 24.12、PostgreSQL 18.4，1,000 筆合成任務，單次 HTTP 往返至 JSON 解析，每組預熱 1 次後 5 次。基準 334b50d5 單筆 17 SQL、讀回 1,000 列，中位 1,912.5 ms，10／100 筆均 0/5 成功。改版各 5/5 成功，1／10／100 筆為 15／33／213 SQL、各一次讀回 1／10／100 列，中位 52.6／109.3／1,134.1 ms。五筆樣本不足以推估正式 p95，負載未控制。共用日期函式整合後再各測一次，38.1／86.9／555.9 ms，SQL 與列數相同。
- **D／證據**　前後端型別與差額 ESLint 通過，S3 單元 265/265，隔離套件 87 項含批次回滾、權限、AI 合成身分、未歸位衝突與備份還原。另通過草稿、主責、相依復原、複製、子樹移動、復原與剪貼簿驗證。首輪並行逾時、第二輪重載舊回應及行事曆 500 留存，限定新頁請求並分開重驗後第三輪通過。工作樹證據為 `output/qa/dev147/`、`output/qa/dev147-ui/`、`output/qa/dev-139/s3/20261216T014950Z-0376a6d6/result.json`、`output/playwright/dev-139-http-ui/result.json`。
- **交付邊界**　既有 CI 執行 S3 單元與隔離 PostgreSQL，開啟 browser_smoke 執行真實前端。正式部署、歷史資料回填與原使用者驗收不在本次開發內。
