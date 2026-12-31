# SPEC-143 ProJED 同一裝置保持登入

[DEV-151](SPEC-151-external-acceptance.md#autonomy-p0) 的單一登入生命週期 取代相衝的舊條文，現役及回復版依原契約保護至驗收通過。

## DEV-143 · 服務提示與快記恢復（2026-12-25）

服務狀態無法確認時保留提示。主站與快記依實際高度留出空間，維護期間仍受原寫入限制。手機與桌機須能正常開啟看板。

快記建立請求在伺服器寫入前因帳號不符明確回覆 409 ACTOR_CHANGED 且附請求編號，才解除該次待查收據標記。原帳號重新核身後沿用原 captureId。只有本地切換、回應遺失或先前結果未明時仍限查收據，查無收據不自動重送。不同帳號不可讀取原草稿，衝突不得自動解鎖。原有未決記錄不批次更改。

驗收沿用 verify:dev-143:browser，使用無頭 Edge、隔離 HTTP 與實際 IndexedDB。測試需確認未知結果實際發出收據查詢且未建立第二筆任務。

<a id="device-health-20261213"></a>

## DEV-143 · 舊版裝置相容與六站回歸（2026-12-13）

沿 [#103 合併版本的持續登入規格](https://github.com/jedchang0308-jenfu/ProJED/blob/ac8b4129733843b7901702d36a0679cc9f75feb0/ai-doc/specs/SPEC-143-projed-remembered-device-session.md) 與 [DEV-139 整合驗收](SPEC-139-projed-jenfu-platform-onboarding.md#board-and-quick-health)。以下 11/26 的固定 90 天和待發布狀態僅供追溯。

相容版主站與 Quick 預設勾選保持登入，未勾選仍受來源期限限制。0061 的 v4 裝置保存實際資格期限，無截止日才允許空值。前景使用更新最長 400 天的瀏覽器 Cookie，清除或遺失 Cookie 須重新登入。仍有效的 v2 裝置經前景身分及資格核對可原地升級，已過期或已撤銷者不可復活。停用、登出、撤權與任期邊界繼續生效。

重用相同輸入的第 1、91、399 天驗證。變更裝置續期、來源或 schema 時補驗舊列升級、未勾選、有限管理資格、撤權競態與短暫斷線。權限無法確認時保留原使用者草稿，恢復後由同帳號重新確認。復原映像須能讀 v4 和現有帳本。

**本輪驗證**　沿用 #103 的 0061、裝置表、撤權與 v2／v4 讀取，未調整 Cookie 期限。Quick 僅對同一身分、同一次驗證中的續期共用回應。登入狀態變更時拒收舊結果，短暫故障可另向本站讀回。隱藏期間不主動重連，草稿、原帳號屏障及收據沿用原路徑。

- [原生回歸](https://github.com/jedchang0308-jenfu/ProJED/actions/runs/49117523634) 及[擴充回歸的裝置步驟](https://github.com/jedchang0308-jenfu/ProJED/actions/runs/49120718542) 使用隔離 PG 與合成身分。實查主站及 Quick 的 v4 無限期列、來源逾期後同身分續期、未勾選者禁止續期、v2 有效原地升級及過期拒絕。第 1、91、399 天僅在主站 store 注入時間讀回，未實等數百天。兩入口使用同一 61 筆帳本。
- [原生裝置案例](../../qa/dev-139/s3/verify-remembered-device-only-pg.ts) 移除合成 Principal 投影後續期拒絕且原 Session 仍在。另驗 auth epoch 改變、主站登出與續期競態不復活、Quick 獨立性、中央撤銷、本站撤權後兩入口舊操作與舊登入意圖失效、個人管理員撤權及有限資格到期。未連正式身分來源。
- 第五輪 CI 的 A06 以舊 Quick 實際建置及隔離 PG 驗證離線未送出、已提交但回應遺失兩種情境。錯帳號無法承接，同人恢復後讀回唯一結果。該輪主站標題還原另有失敗。[第六輪 CI](https://github.com/jedchang0308-jenfu/ProJED/actions/runs/49123131978) 兩項與裝置驗證均通過。
- 合成 HTTP 搭配實際 PWA 與 IndexedDB，無視窗 Edge 21/21。包含瀏覽器程序離線重開、另一帳號不得讀取前人草稿、同帳號重登與 503 恢復。收據 `output/playwright/dev-143/e07776ad-dc9a-451a-a768-70e9948cd3d4/result.json`。此為初版 Quick 修正後的證據，之後的排序與遷移檢查另驗。
- 2026-12-14 主控使用本機合成員工，分別在取得 OrgMaster 管理資格前、取得後、撤回後，以同一份原始登入憑證讀取 ProJED 主站。三次 `GET /api/v1/session` 均為 200，`localUserId` 與 `authContextId` 維持原值。三次 `GET /api/v1/workspaces` 也均為 200，[HTTP 測試端](../../qa/dev-139/s2/ownerSessionHttpConsumer.ts)記錄直接上游授權查詢 `ownerAuthorizationQueries` 為 0，原 JF-FMS 登入仍有效。該案例在隔離 PG 預置主站 Session，使用真實 HTTP 讀取，驗證其他系統改權不誤登出。未在此例操作 v4 裝置續期、Quick 或真人 SSO。本站撤權仍依前列裝置案例判定。
- 跨站來源為 Jenfu-Platform `61e61b72`、OrgMaster `97581c5`（另含當時四個驗證工具檔的修改）、AI-PDM `96b257f6`、JF-FMS `0994e837`、ProJED `a481b22e`。主控工作樹 `output/dev-015/six-health/projed-scoped-45/` 下的 `before.txt`、`after.txt` 記錄相同來源及差異清單，`exit.txt` 為 0，`run.log` 的 SHA-256 為 `3995467F15724009E8603DB12DF3F8E68987AF41A9235F990CDA6B3A793990D7`。
- 原生回呼、重開、離線草稿回送與實際收據、CI 首敗及待驗範圍見 [DEV-139 本站驗收](SPEC-139-projed-jenfu-platform-onboarding.md#board-and-quick-health)。保留於草稿 PR #104，尚未發布。

- 日期 2026-11-26（Asia/Taipei）
- 任務 [DEV-143](../dev_task.md#dev-143-projed-remembered-device-session)
- 本次候選與驗收見 [§6 裝置持續登入與快速進入](#device-continuity-v4)。以下原始規格記錄 v2 的 90 天滾動續期。

## 1. 交付目標

以下獨立裝置續期及期限僅供舊版遷移、測試與回復參考。新入口用 Platform 有效登入返回主站或快記，不另發獨立長效登入。

ProJED 用於隨時記事與規劃。同一裝置完成一次登入後，平常打開主站或 Quick 可以直接進入原帳號，隔夜、關閉重開或常用一段時間都不因原平台登入期限而中斷。功能只適用於 ProJED，沿用既有主站與 Quick 網址、PWA、帳號及原有工作區權限。裝置綁定不得跨越中央登出。

| 情境 | 使用者看到的結果 |
| --- | --- |
| 第一次使用或新裝置 | 沿現有入口登入。成功後，該瀏覽器設定檔與目前入口可使用 ProJED 保持登入。共用裝置可保留原本的登入期限。 |
| 原裝置持續使用 | 以最近一次成功續期起算 90 天。前景開啟或恢復操作時背景續期，畫面保留原工作區與輸入。隱藏分頁、週期輪詢及背景工作不延長期限。 |
| 超過 90 天未續期、主動登出或瀏覽器已清除登入資料 | 雲端功能要求重新登入，仍可從「先記事」開始本機輸入。重登後只同步同帳號可認領的草稿。 |
| 弱網、斷網或上游暫時無法確認 | 續期可以稍後再試。有效 Session 仍依既有期限與權限可用。到期後沿用本機草稿流程，畫面反映待同步狀態。 |
| 帳號停用、全域撤銷或看板撤權 | 帳號層級撤銷作用於所有受影響入口。工作區／看板撤權沿用既有影響範圍。受影響的舊 Session 和續期資格均失效，恢復資格後由正常登入取得新權限。 |

## 2. 工程契約

- **沿用現行登入。** [App Session 服務](../../server/appSessionService.ts)、[PostgreSQL Session 儲存](../../server/postgresAppSessionStore.ts)與 [Cookie](../../server/sessionCookies.ts)目前都依賴上游來源 Session 到期時間，[現行資料庫契約](../../db/migrations/0019_app_sessions_v1.sql)也有同樣約束。新增版本化的 ProJED 裝置 Session，原合約和已發出的舊 Session 沿原期限運作。使用者在新版本首次正常登入時取得保持登入資格。保持登入由使用者在可信裝置選用，主站與 Quick 分別核發、續期及登出，沿用同源邊界。
- **裝置 Session 由 ProJED 管理。** 續期使用既有同源 HTTPS API 模式，由伺服器持有憑證雜湊、有效期限、Principal／本地帳號 UUID、原登入身分版本、入口與撤銷狀態。瀏覽器憑證用 Secure、HttpOnly、host-only Cookie，沿用同源寫入及 CSRF 防護。保持登入的憑證及其期限由伺服器驗證，日誌與診斷只記錄去識別結果。
- **續期確認身分，沿用原權限。** 先查證既有 ProJED 消費者可在原 Platform Session 到期後，透過[中央身分狀態讀取](../../server/runtimeSessionAuth.ts)核實指定 Principal。續期時確認啟用資格、映射、撤銷時間與版本仍有效，並在與登出／撤權一致的本地交易與鎖定順序下更新期限。日常讀寫、輪詢與重連沿用 [SPEC-139 §4.3](SPEC-139-projed-jenfu-platform-onboarding.md#43-保護查詢與寫入) 的 Session 快照與資料隔離。續期沿用同帳號、入口與原有效快照，新增權限在下次完整登入時取得。若現行中央契約不足，先明確界定只供 ProJED 使用的變更，再行接線。
- **續期與撤權競合按提交順序處理。** 延用 [SPEC-139 §5.7](SPEC-139-projed-jenfu-platform-onboarding.md#57-交易撤權競態與結果不明) 和[中央撤權函式](../../db/migrations/0045_central_session_revocation_v1.sql)。撤權、換帳或登出後，滯留分頁、先前已送出的續期回應或舊 Cookie 都不能恢復有效登入。多分頁同時續期與回覆遺失時，使用同一有效期狀態及既有讀回原則，後端回覆應足以辨別「已續期」「可再試」及「請重新登入」。
- **草稿存取沿既有帳號隔離。** 暫時續期失敗與明確身分失效分流。保留目前尚未提交的輸入和同帳號待同步資料。換帳只載入新帳號資料。雲端同步前再次確認帳號與入口，結果不明時先查回原操作再處理。主站沿用 [Session adapter](../../src/services/httpApi/sessionAdapter.ts)，Quick 沿用既有獨立入口、同步和草稿流程。

## 3. 開發順序

| 階段 | 工作與交付 |
| --- | --- |
| 1. 核對現有契約 | 核對 ProJED 主站／Quick 的 Session 讀取、登出、撤權與草稿流程。驗證來源 Session 已到期但 Principal 仍有效時，既有中央讀取可否支援指定 Principal 的續期，並查證停用、撤權與來源全域撤銷的傳播路徑。以此確定是否需要上游契約增補。 |
| 2. 實作伺服器與資料層 | 在 ProJED 實作裝置 Session 核發、續期、登出與撤銷。必要 schema 採向前追加並保留舊 Session 的有效期限及已撤銷狀態。舊執行版本的 migration 清單採精確比對，發布時讓 schema 及應用程式版本保持相容，先證明兩者可共同冷啟動。 |
| 3. 接上主站與 Quick | 新增保持登入選項，接上前景續期、清楚的重登狀態及草稿復原。正常起用沿舊網址和既有 PWA 更新方式。續期呼叫應在背景合併，不擋記事介面，也不在每次讀寫加上中央身分查詢。 |
| 4. 完成驗證與交接 | 先用可控時鐘、隔離 PostgreSQL 與瀏覽器驗證以下案例。實際發布時沿現有候選流程，讀回服務版本、冷啟動、正式登入和正常記事。先備妥能讀同一 schema 的恢復版及停止新續期的方式，保留原資料與本機草稿。 |

## 4. 驗收條件

| 驗收 | 通過條件 |
| --- | --- |
| 維持登入 | 主站和 Quick 分別登入。用可控時鐘跨過原 Platform 來源到期，隔夜及關閉重開後可用原帳號正常操作。驗證每次成功續期把有效期延至其後 90 天，背景輪詢無法延長。 |
| 到期與登出 | 前景最後續期的第 90 天邊界正確拒絕。共用裝置沿舊期限。主動登出後，該入口 Session 與續期皆失效。舊 Session 仍按原規則可用或到期。 |
| 權限與隔離 | 員工、個人、外部協作者沿用原資格和本地 UUID。停用與全域撤銷後受影響的主站與 Quick 不能讀寫或續期。撤掉一個看板的權限後，既有授權邊界生效。跨帳號、跨入口或已撤銷 Cookie 無法取用私人資料。新增權限下次完整登入才生效。 |
| 續期競態 | 多分頁同時續期、續期與登出／撤權交錯，以及回覆遺失的重試，不會復活舊登入、把期限往回縮、重送未知結果的業務寫入，或把另一帳號的成功狀態套到目前帳號。 |
| 記事與復原 | 弱網／離線開啟 Quick 可先記事。重開、網路恢復與正確帳號重登後，草稿可復原並依原規則同步，且重載後可查到原操作結果。測量有快取且同裝置留存登入時，從開啟到可輸入的時間。 |
| 正常發布與恢復 | 以主站與 Quick 舊網址驗證正常登入、PWA 更新、可記事及匿名拒絕。候選冷啟動和正式版本都使用相容的 migration 清單。停用續期或回到相容版本後，既有帳號、私人資料及草稿仍可使用原復原流程。 |

## 5. 實作交接

- 登入 API `POST /api/v1/session/login` 增加選用的 `rememberDevice: boolean`，API 未提供欄位時沿用短期登入；主站、Quick 登入與 Quick 草稿重新登入入口均預選保持登入，共用裝置可取消。選擇只綁定該次登入意圖，不從其他帳號或入口推定。
- [0054](../../db/migrations/0054_remembered_device_session_v1.sql) 追加 `remember_device` 及 `session_version`。既有 Session 為 v1，繼續受來源期限限制；正常登入依畫面送出的保持登入選擇核發 v2。保留原身分 CHECK、RLS、權限快照、UUID 及撤銷 guard，既有 migration 不改寫。
- `POST /api/v1/session/renew` 接受空 JSON `{}`，沿用同源 Cookie、CSRF 與 expected-account/context 標頭。僅原有效 v2 可續期，回傳與 Session GET 相同的 profile，加上 `rememberedDevice: true`。續期不換 token、context 或權限快照，不建立新業務資料；交易提交結果不明時先讀回同一憑證。
- [前景續期](../../src/services/httpApi/foregroundSession.ts) 在開啟、回到前景或恢復連線時合併呼叫，同一頁成功後 12 小時內不重複續期，不使用週期計時器續期。續期不阻擋記事介面。暫時 503 保留有效登入；明確失效後沿既有帳號隔離，私人草稿保留在本機，原帳號重登才恢復。
- 綁定目前帳號與 Session 的 HTTP 讀寫或音訊請求收到 `401 IDENTITY_INVALID`、`401 ACTOR_INVALID`，或含伺服器 requestId 的 `409 ACTOR_CHANGED` 時，由共用 HTTP client 通知入口恢復登入。主站停止原身分同步並保留私人編輯復原資料，Quick 沿原帳號草稿與綁定屏障處理。舊 Session 的延遲回應、看板 403／404、斷線與暫時 503 不使新 Session 登出，失敗寫入不因失效通知立即重送。Quick 的 `409 ACTOR_CHANGED` 待辦歸類為等待原帳號登入，重新驗證同帳號成功後，沿既有 captureId 與冪等收據恢復同步；舊版誤記為永久失敗的同錯誤待辦亦依此復原，其他帳號及真正的永久衝突維持原隔離。
- `PROJED_REMEMBERED_DEVICE_ENABLED=false` 可停止新保持登入核發及續期，回覆暫時不可用；已核發 Session 仍按原有效期限讀取，普通登入不受影響。恢復版仍須支援 0054，不能將舊版不認識的 schema 當成相容；正式 migration／發布未在本次本機驗證執行。
- 不新增上游身分契約：既有中央 Principal 狀態讀取依 Principal 鍵查詢，不依賴原 Platform Session 存活。一般業務請求維持原快照；續期核對目前啟用、映射與撤銷版本。零留存要求、模型啟用與雲端容量不變。

## 6. 驗證紀錄與重現

- Session／store／Cookie／runtime 專項 81 tests 通過；前端 S3 單元 232 tests、發布工具 55 tests 通過。前端 TypeScript 通過；本機共用依賴缺少既有 `@types/pg`，伺服器型別以任務專用依賴目錄補齊後檢查通過，沒有改動共用 `node_modules`。
- PostgreSQL 18.4 真實隔離庫已驗證 migration 套用與重覆核對、跨來源期限續期、v1 拒絕續期、並行單調性、中央狀態故障、撤權／登出競態、入口隔離及 worker ACL。最終專項收據（當時本機位置 `../../output/qa/dev-139/s3/20261126T014200Z-c6f27ef0/result.json`）；既有完整資料庫回歸（當時本機位置 `../../output/qa/dev-139/s3/20261126T014034Z-a01c5c1d/result.json`）亦通過。這些是本機產物。
- 無視窗 Edge 使用合成 HTTP 身分、真實 PWA 與 IndexedDB，12 項通過，涵蓋主站／Quick 選項、成功續期與 503、離線輸入、整個瀏覽器程序關閉重開、撤銷後隱藏但保留草稿、跨帳號拒絕與原帳號重登復原。瀏覽器收據（當時本機位置 `../../output/playwright/dev-143/849eebfc-02c2-4fb4-80ac-baf2cc8975fa/result.json`）。該次首次 Quick 可輸入約 124ms、快取離線重開約 135ms，為本機單次觀察，沒有修改前基準，不能宣稱正式環境改善幅度。
- 首輪真 PG 發現來源期限 CHECK 的實際名稱為 `app_sessions_check1`，已修正新增 migration 並證實原身分 CHECK 保留。瀏覽器首輪曾誤等 `clientsClaim`、誤將失效後隱藏私人草稿判為遺失；依既有手動更新與隔離契約修正測試前提及判定，沒有改產品去顯示未登入的私人草稿。失敗紀錄保留在 `output/dev143-browser*.log`。
- 重現：`npx tsx --test qa/dev-139/s2/*.test.ts qa/dev-139/s3/*.test.ts`；`& ./qa/dev-139/s3/verify-isolated.ps1 -RememberedDeviceOnly -PostgresBin <本機 PostgreSQL bin>`；`npm run verify:dev-143:browser`（隔離無視窗 Edge，合成資料，不接正式服務）。既有 CI 同一 job 執行資料庫專項，不新增獨立 required gate。

<a id="device-continuity-v4"></a>

## 6. 裝置持續登入與快速進入

2026-12-12 的候選涵蓋主站與快速建任務。按登入會沿現有 PKCE 流程直接使用有效的 Platform 身分；選「使用其他帳號登入」才要求重新選帳號。已登入的 ProJED 裝置重開時直接從本身的 Session 進入。正式站省略本機設定探測。

勾選「在此裝置保持登入」完成新登入後，0061 以 v4 資料列保存實際資格期限。沒有任職或管理授權截止日的裝置 Session 將期限存為 NULL。正常前景使用更新最長 400 天的瀏覽器 Cookie。使用者清除網站資料、瀏覽器自行移除 Cookie，或超過瀏覽器的保存時間，仍需登入。使用者登出、帳號停用、授權變動的撤銷及有限期資格繼續生效。原先勾選保持登入且仍有效的 v2 裝置，在下一次前景續期通過身分與資格驗證時自動升級，沿用原帳號及 Session。已過期或已撤銷者須重新登入。未勾選者沿用來源期限。

Cloud Run 候選以每 2 秒檢查一次實際 readiness，保留 180 秒啟動容許時間與 min instances 0。首次資料庫連線遇到已知暫時性連線錯誤時，從 250 毫秒開始退避。既有服務更新時須將 ProJED 應用容器的 startup probe 一併套用並讀回；只換映像會沿用原探針設定。

| 驗收範圍 | 可重現步驟與判定 |
| --- | --- |
| 已記住的裝置 | 以隔離 PostgreSQL 核對第 1、91、399 天的同一 Session。主站和 Quick 在來源期限過後可繼續操作。手動登出、撤權、管理授權到期、舊 v2 到期都會拒絕；暫時無法確認時允許重試。 |
| 實際介面 | 無視窗 Edge 的本機 HTTP 測試從開啟主站量到成功展開工作區選擇器，另量 Quick 可輸入及離線重開。撤權後的草稿只允許原帳號認領。 |
| 正式速度 | 相同入口、帳號類型與負載，分開已記住 ProJED、已有 Platform 身分以及需要 Google 登入三種情境，再分冷、暖容器。逐筆紀錄從開啟到操作成功，列樣本數、中位數與 p95；HTTP 首頁和授權端點時間只作定位。 |
| 發布與恢復 | 改版前冷容器的兩筆首頁 HTTP 約 6.24、6.30 秒。同一容器再次回應約 4 毫秒。正式 59 筆 ledger 的現役舊映像無法冷啟動於 61 筆 ledger。切換前依既有 owner 流程準備能讀取 61 及 v4 的恢復映像，在隔離資料庫驗證舊列及新列的登入和撤權，並在候選讀回探針、認證結果和實際畫面時間。 |
