# DEV-151｜ProJet 外部協作與看板驗收

2026-12-23 · [Platform DEV-026 分工與相依](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/main/ai-doc/specs/DEV-026-risk-based-acceptance.md#sequence)／[共同規則](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/main/ai-doc/specs/jenfu-system-architecture-rules.md#risk-based-acceptance)。規劃已核定，本任務實作與驗收待辦。

**責任**　ProJet 管原生邀請、成員、看板、任務與 AI 交易。依 [SPEC-139](SPEC-139-projed-jenfu-platform-onboarding.md)、[外部邀請判定](../../server/externalBoardInvites.ts)、[裝置效期](SPEC-143-projed-remembered-device-session.md) 及 [DEV-144 隔離驗證](../../qa/dev-144/verify-pg.ts)。既有識別 `projed` 不變。

<a id="autonomy-p0"></a>

## P0　依操作縮減相依（待驗收）

依[共同架構原則](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/main/ai-doc/specs/jenfu-system-architecture-rules.md#architecture-principles)與[Platform 分工](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/main/ai-doc/specs/DEV-026-risk-based-acceptance.md#autonomy-p0)執行。只在 ProJet 路徑要求專屬准入，看板、任務與快速記事沿用原生判權。一般登入不授看板權。以員工與外部核對 AI 和原生可見集合，專站資格故障時本站拒絕且不牽連一般登入。未選 PDM／FMS 時不呼叫兩站。真人登出後同一連線立即拒絕。

<a id="stg-prod-parity"></a>

### STG 與 PROD 功能等效（待落實）

依 [共同規則](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/main/ai-doc/specs/jenfu-system-architecture-rules.md#stg-prod-parity)與 [Platform DEV-026](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/main/ai-doc/specs/DEV-026-risk-based-acceptance.md#parity-p0)，本站兩個環境共用部署定義，分別注入環境參數，沿既有流程自動比對生效設定與產物。

核對建置時注入的網址、回呼、健康檢查、記住裝置、全域登出與原生看板判權。既有 STG 建置替換若改變行為，先補驗差異再沿用證據。員工及核准外部本人在授權內可用看板及快速記事，AI 所見依原生權限與同意。從 ProJet 或 Platform 登出後，舊網頁、快記與 AI 皆須拒絕，撤銷看板後重登也不得取回。原手機 Muse 隔日首問另列待驗。

<a id="on-demand-ai"></a>
### 2026-12-26　外部 Muse 與快速記事按需驗收

**候選自查**　合成主站及快記的記住裝置工作階段在 72 小時仍可讀，取消選帳保留原工作階段，不延長來源登入。模擬全域登入世代與本地撤權版本變動後，兩者均拒絕讀取。外部核准收回時即使成員列仍在，重建權限也無法讀板。首次模擬誤取外層 state 而回 401，依原登入協定改讀 returnTo 內的 state 後，S2 單元 651/651、AI 單元 38/38、AI 型別通過。未新增本站保活。三站隔離與真實 Muse 跨日仍待驗。

依 [Platform DEV-023 按需判定](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/main/ai-doc/specs/DEV-023-unified-ai-access.md#on-demand-ai) 及 [AI 與真人同進同出](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/main/ai-doc/specs/jenfu-system-architecture-rules.md#ai-follows-human)。本輪為核定工作，未舉證項維持待驗。

優先配合 Platform 重現外部本人跨日沿用原 Muse，核對原生仍可見的同一張板與既有任務。驗證時只讀，不重送歷史記事。原生裝置保持登入與共同登入分別取證，任一方不能替另一方續期。

區分正常換登入、選錯帳號、取消與主動登出。全域登出後快記、主站及原 AI 全拒絕。移除板權後驗搜尋、附件及工作區資格來源，保留其他獨立合法權利。合成記事回覆遺失只查原操作，不新增第二筆。不加本站專屬喚醒或保活。

## P0 · 先驗原生，再驗本人 AI

1. 與 Platform 入口準備並行，建立可重置工作區、受邀看板 A、未授權看板 B、不同工作區 C。放入能逐筆核對的合成任務、成員與附件。一般員工和外部受邀者在 A 有同等檢視能力，另備可編輯者及錯人。原生建立後重開驗 ID、內容和版本。
2. 接 OrgMaster DEV-075。由有邀請權者送出 A 邀請，OrgMaster 確認人、範圍、角色與期限後核准，受邀本人登入並接受。只讀者能查 A，不能寫入。合格編輯者修改一次後重新載入，核對只有一次有效結果。
3. 未核准、已拒、撤回、到期、錯 Google 身分、跨工作區與停用者須拒絕。從收件匣、舊連結、Main／Quick、原生 API 與 AI 重送，不能取得 B／C 的名稱、ID、成員、附件或工具資訊。撤權後舊會話及更新憑證不得恢復，其他獨立授權仍有效。
4. STG 真正外部入口合規可用後，驗 IAP 或等效入口、服務狀態、SSO 回程與原生資格分界。正確回呼能登入並讀 A，錯回呼拒絕。用原生清單對照 [Platform DEV-023 六格](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/main/ai-doc/specs/DEV-026-risk-based-acceptance.md#a1)，確認隔日恢復及改權後拒絕。外部 Google 核身或管理員建立空看板均不足以通過。

## P1–P2 · 自動化與發布

- P1 接 [AI 請求入口](../../server/aiHttp.ts)，依原分母驗 0、1、多看板的並行建連、舊工作、回應遺失後查回、撤權與重登。只能在隔離環境注入逾時。限時入口曾在建置時更換服務名、網址、同源健康檢查。先區分執行設定與編譯輸入，保留精確服務及回呼核對。重建時逐一補驗差異、裝置及冷啟動，不得拿私站版當正式來源。
- P2 回報邀請狀態、資格版本、實際可見集合與拒絕結果，驗錯回呼、舊分頁及測後入口回收。依 [SPEC-142](SPEC-142-projed-production-data-migration.md) 及現行站點流程確認遷移、相容讀取與回復。未解的跨網域准入阻擋真正外部切片。

## A7 外部撤回順序與復原

ProJet 0070 的唯讀檢視 `projed_contract.v_external_withdrawal_receipts_v1` 僅提供已撤回的外部邀請 UUID。先在原站提交移除、使舊會話失效，再送撤回通知。若通知失敗，保留本機撤權，核對原 ID 後再依原流程重送。不可因上游仍顯示 ACTIVE 恢復本機授權。

先驗證可同時讀取 71、72 筆遷移的候選與回復版本，再套用 0070、驗 OrgMaster 遷移角色可讀，最後才可啟用 OrgMaster 144。僅支援 71 筆的舊程式不得作為擴充後回復版本。共享庫發布及回復演練待驗。隔離聯測以 DEV023_JOINT_INVITE=1 執行，另開 DEV023_REVERSE_WITHDRAWAL=1 驗提前通知 409、移除後舊連線失效及同 ID 重送成功。

### 同庫撤權交易驗收

在 ProJet 專案根目錄設定 DEV023_PLATFORM_QA_ROOT 和 DEV023_ORGMASTER_QA_ROOT 為對應工作樹絕對路徑，執行 `npm run verify:dev-144:shared`。測試使用獨立的本機 PostgreSQL 與 12123 連接埠。依序建立 ProJet 71 筆基線、套用並重播第 72 筆、套用 OrgMaster 144。原生簽章 HTTP 通知由 OrgMaster 接收，直接查同庫檢視。其他邀請、撤權未提交及回滾後均須 409，缺少讀取權須 503，資格與版本維持不變。提交後通知及重送須 200 且只生效一次。

本案以合成邀請及交易直接控制收據提交時間。原生移除、三工具與舊連線拒絕另跑 DEV023_JOINT_INVITE 及逆序案例。尚須確認實際環境角色和發布前後版本。

### DEV-023 A7｜撤權成功回應遺失

配對 Platform 9f6b0e81、OrgMaster d7520fc。上述同庫測試預設載入 OrgMaster 123 及 144。另設 DEV023_STAGING_WITHDRAWAL_QA=1，改用 STG 013 的查回函式與 015 的撤權保護，兩路各 11 項通過。STG SQL 僅在本機測試指定內文，未套用雲端。

取消 STG 旗標，設 DEV023_REQUIRE_CHECKED_INVOKE=1、DEV023_JOINT_INVITE=1，以 DEV023_REVERSE_WITHDRAWAL=0 與 1 分別執行 npm run verify:dev-144:pg。雙庫正常及逆序各 33 項通過，收據目錄分別為 20261223T122807Z-6cb7fa69、20261223T122629Z-5bf0dfe8。實際移除成員後，捨棄 OrgMaster 成功回應。舊 AI 連線 401，舊網頁工作階段已撤銷，新連線讀取看板 404。用原通知查回兩次取得相同收據，錯誤 Google 身分回傳未知。查回期間未重送，另行重送驗冪等。測試直接呼叫原生服務，未驗背景排程或真人 AI 客戶端。

另在雙庫正常順序設 DEV023_CHECKED_REMOVAL=1，從 invoke-checked 發出 board_members.delete。由 AI HTTP 路由與實際交易寫入操作及通知，原生發布後丟棄成功回應。首次回傳 unknown，受移除者以原操作編號查詢為 not_found。發起人以 operations/readback 查回 committed、confirmed 及 complete，第二次直接沿用已存證據。識別碼、種類與摘要須和 OrgMaster 同一筆收據一致。20261223T123357Z-87130308 共 34 項通過。此案例驗證主動查回，不推定工具會自動發起查詢。

### DEV-023｜STG 71 → 72 與收據讀權

只適用既有非正式遷移工作。服務仍以原生判權運作。部署前由 owner 核對受測來源、映像、資料庫標記及能同時接受兩版帳本的回復版本。現役僅認 71 筆的映像不可作為擴充後回復目標。

1. 在已綁定的 projed-stg-migrate 工作使用 inspect 參數。沿用固定遷移身分，唯讀交易核對 STG 標記、OrgMaster 專用角色、已收回建庫內 schema 的權限及完整 71 或 72 筆 checksum。71 筆時不可已有收據檢視。此步不會執行安裝或授權。
2. 確認相容程序已能在 71 筆工作後才執行 migrate。取得既有遷移鎖後重查前置，原有 0070 提交後核對 72 筆、檢視擁有者、安全屏障、唯一 UUID 欄位、消費端讀權與隔離。中途失聯或後驗失敗先 inspect，禁止假定已回滾、重寫帳本或還原到只支援 71 筆的版本。缺授權另循 owner 核准與修復流程。
3. OrgMaster owner 以自身身分核對可讀及 STG 014，才套用 015。用原生邀請驗證移除後舊連線拒絕、通知查回和重送冪等。若應用回復，保留已套用的 0070 及 015，重驗撤權邊界。
4. 空庫首次安裝仍須先有指定角色及 STG 標記，僅在兩個應用 schema 都不存在且已具初始建置權時走首次流程。看到 seal-required 後由既有基礎設施流程收回權限，inspect 通過才可啟用。CI 的本機角色與資料庫僅供演練，不是 Cloud SQL 操作指令。

隔離 CI 51340946753 已驗同一程序在 71 及 72 筆的健康與匿名拒絕、缺少角色、授權遺失、越權及重啟。未套用雲端或正式資料庫。

#### STG 歷史 SQL 來源綁定

首次 inspect 工作 projed-stg-migrate-vxgck 在帳本核對階段失敗。舊工作映像 sha256:a02a4e3886e2a3ce0d28370d47a9205a94a9514c9feefb2094b24c69cd8ffd77 與全 LF 候選有 55 份 SQL 換行差異。98481a48 與 90b61e15 的全 LF 映像均不得用於此庫的升級或回復。

非正式建置先從同一提交匯出不含 db/migrations 的既有來源集合，再以 git -c core.autocrlf=true archive HEAD db/migrations 匯入空白建置目錄的 SQL 部分，遵循 .gitattributes。以舊工作映像的 binding.json 核對 71/71 檔案相符，0070 仍固定 LF。bind.mjs 以路徑排序後的 [路徑, SHA-256] 清單固定歷史輸入。不可更新既有帳本、放寬雜湊或套用到正式建置。候選及回復均須重建，重驗雙版本相容及線上 inspect 後再評估遷移。

### DEV-151／Platform DEV-023 多看板首問 503

Platform 774a91c、OrgMaster 743a88e、ProJet 18eb636b 加本次修正。沿雙庫聯測同時開啟 DEV023_CHECKED_REMOVAL、DEV023_JOINT_INVITE、DEV023_REQUIRE_CHECKED_INVOKE、DEV023_JOINT_DUTIES、DEV023_LOCK_QA。原版在 128 看板鎖測試後 verify-pg.ts:592 的 tasks.open.mine 回 503。隔離重播定位逐板讀取超過交易期限，guardedClientQuery 拋 TRANSACTION_USAGE_INVALID。診斷已移除。

批次查原生可見工作區、看板及任務，沿用 RLS、排序及任務轉換，保留交易期限。收據 20261223T151403Z-4ceab68d 共 41 項通過，含原 200 後撤權 403、職掌、看板與邀請撤回。型別、AI 單元 36 項、資料庫邊界通過。僅為合成資料與本機整合，未驗雲端同因或真人客戶端。


### 128 個含任務的看板與撤權後分頁

沿前節五項旗標執行 npm run verify:dev-144:pg。ProJet efb287c0 加本次測試、Platform f28dcda0、OrgMaster ea871fd。保留既有首問與鎖競爭案例。每個測量用看板各新增一筆本人未完成任務，使用每頁 64 筆的 tasks.open.mine 核對完整 128 組任務與看板編號。同一 AI 工作階段撤權後再使用原游標，須為 403 且無 data、provenance。

首跑資料庫通過，型別檢查發現原回應宣告只有 id。改為先檢查 boardId 存在且為字串。重跑型別、資料庫邊界及雙庫驗證通過，output/qa/dev-139/s3/20261223T192826Z-3b3e64a0/result.json 43 項，browserSmoke NOT_RUN。僅驗本機隔離 API，未測真人、雲端或瀏覽器。


### tasks.open.mine 批次查詢成本

沿用上述聯測旗標與 --AiOnly 對應的 npm run verify:dev-144:pg。DEV023_BOARD_PLAN 只計入 tasksOpenMine 透過使用者交易發出的資料查詢，不含登入、交易初始化、分頁 HTTP。另於相同使用者唯讀交易對看板任務 SQL 執行 EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)。初測背景資料異動，改為緊鄰建立測量用看板前取得基準，核對實際列差 128。收據 20261223T193423Z-9036c361 共 44 項通過。

| 新增看板 | 主查詢可見列 | 應用查詢次數 | 主查詢執行時間 ms | shared hit blocks |
|---|---:|---:|---:|---:|
| 0 | 3 | 3 | 3.438 | 195 |
| 128 | 131 | 3 | 201.590 | 4551 |

兩次計畫均使用 actor_scope_access_project_idx、project_members_pkey、projects_tenant_id_id_key、tenant_members_pkey、tenants_pkey 及任務追蹤相關索引。查詢往返未隨看板增加，資料庫運算與緩衝區存取仍增加。單次隔離數值不作雲端延遲、百分位或驗收門檻。未改索引、RLS 或交易期限。

### DEV-023 P0 多看板混合任務回歸

原生 tasks.open.mine 在同一 actor 交易與 RLS 內先篩選本人受派且未完成的看板任務，保留原工作台、最終判斷與排序。父任務若被篩掉，只批次補查可見父項的 ID 對照。單板查詢維持原範圍。

拋棄式雙庫 verify:dev-144:pg（DEV023_LOCK_QA=1、聯合邀請、職責與撤權）在 128 個看板各加一筆僅協作及一筆本人完成任務。原版 20261223T211334Z-92893997 與修改版 20261223T211502Z-e71c7a59 均通過。混合資料主查詢從 387 列、581.227 ms、13263 shared hits 降至 129 列、200.549 ms、4719 hits。修改後加干擾資料前後同為 3 次讀取、結果 ID 與順序相同。另以 128 個僅協作父項驗證父 ID 全相符，共 4 次讀取。保留分頁與原生對照。單次 EXPLAIN 不含補查、網路及客戶端耗時，雲端 503 與真人首問仍待驗。

### DEV-023 P0-3 建連分段計時

2026-12-23 UTC 查非正式近十四天 ProJet /api/ai/v1/sessions 共 6 筆，5 筆 401、1 筆 503。15:48:39.665 的 947e1cac 在 322 ms 回 503，同次無效交接 Platform 8f666eb8 在 171 ms 回 400。對應既有 z5nh5 分類問題。018f7b16 的 w2pcx 同案例回 401。這些測試不能解釋其他環境的真人失敗，不調整 5 秒回呼期限。

針對具有有效請求 UUID 的建連，projed_ai_admission 僅記錄請求編號、最後階段、狀態、白名單結果與各階段毫秒。input 為讀取輸入，workload 為服務驗證，contract 為請求解析，prepare 為入站準備，exchange 含換碼和驗證，establish 為原生建連。未執行階段不填零，容器啟動與網路另查 Cloud Run。不得記錄交接碼、工作階段、身分或原始例外。

38 項 AI 單元、兩組型別及 20261223T213255Z-6b5b83a6 隔離雙庫通過，包含各階段中止、成功與記錄失敗不改結果。Platform 9aeee0fb、OrgMaster 461748b。分段紀錄尚待新版 STG 驗收。

## 固定測試帳號驗收（待驗）

依 [Platform 五帳號共同規則](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/main/ai-doc/specs/jenfu-system-architecture-rules.md#fixed-test-accounts) 與 DEV-026 交接。P0 接 DEV-075 的 TEST-01，原生只授測試板 A，逐筆核對任務及板 B 拒絕。真正外部人員須由原生邀請、核准、接受進入 UI，未受邀及撤權後舊連線拒絕。限時讀取工具不計 UI 驗收。 回報版本、環境、代號、成功與拒絕及回收結果。正式身分未證隔離不啟用。

## 2026-12-25　Platform DEV-023 A3 並行准入

ProJet 基底 b7d9caad、Platform 39dfbb69、OrgMaster 58cee45f，隔離驗收 20261225T062816Z-53f23fde 通過。合成身分 A 兩筆與 B 一筆同時准入，先在拋棄式 PostgreSQL 確認有讀取等待本交易，再提交邀請撤權（有板時）及第二板角色讀權移除（至少兩板時）。逐筆核對 A 的板號與讀權，B 驗證成功准入。0、1、10、128 板各耗時 41、42、53、311 毫秒。A 有待驗資格時僅一趟批次查詢。單次本機數字未代表正式延遲；未使用真人或正式資料。


## 2026-12-25　Platform DEV-023 A7 單連線撤權與任務寫入

ProJet d83fb89a 加本次測試，搭配 Platform bfb38847、OrgMaster 58cee45。使用 DEV023_PLATFORM_QA_ROOT、DEV023_ORGMASTER_QA_ROOT 指向工作樹，執行 npm run verify:dev-144:pg。隔離執行 20261225T122534Z-421c3b7d 通過 26 項。使用本機簽章 HTTP 與拋棄式 PostgreSQL，合成帳號，無真人瀏覽器。

- 工作階段解析後、業務交易前由另一個請求撤銷連線。舊命令被拒，任務標題未變、無操作紀錄，同人其他連線查無該操作。
- 命令提交成功後，客戶端丟棄回應本文。撤銷已提交、回執尚未送出時，舊連線查詢與查回均回 401，同人另一連線仍能查詢。重送撤銷取得相同回執。
- 未重送命令。另一人查不到操作，同人另一連線以原操作編號查回 committed，核對原生標題及唯一操作紀錄。

本輪沒有在寫入交易內插入停權或全域登出，其他站交易與真人測試另驗。


## 2026-12-25　DEV-026 檢視者的同工作區隔離與回收

ProJet 0d1c2d5e 加本次案例，Platform c6a439fd，OrgMaster 58cee45。指定 DEV023_PLATFORM_QA_ROOT、DEV023_ORGMASTER_QA_ROOT 及 DEV026_VIEWER_CLEANUP=1，執行 npm run verify:dev-144:pg。隔離執行 20261225T130141Z-1954c93c 共 30 項通過。須見 viewer-no-residual-scope-after-board-removal-preserves-unrelated-sessions 及 dev026-native-isolated-viewer-accept-ai-parity-deny-workspace-cleanup，未啟用旗標的一般套件不算此驗收。

- 同一拋棄式工作區放兩張合成板。原生與 AI 都只增加受邀板，另一板任務 404，改寫受邀板任務及建立看板均 403，任務不變且查無操作。移板後原工作階段失效，舊 AI 401，新 AI 讀原任務 404。
- 首次要求刪除工作區時一併註銷移板後登入，該斷言失敗。比對原生及 AI 權限快照，名冊仍有 active 成員，但兩者均無該工作區可見權、工作區授權或看板權。依實際權限損失核對，清理前後均只見原有看板，無關登入正常。
- 由建立者刪除合成工作區，再查工作區、成員、範圍、邀請、看板及任務皆無殘留。此為本機合成身分及資料，未寄信，未執行 STG TEST-02 或 TEST-03。

### 2026-12-26 快記換人及收據恢復

原本跨分頁換人等待新帳號逾時，前景檢查可能先將有效新身分當作登出。改為先隔離舊編輯，再透過既有登入讀取確認新身分。401 仍登出，暫時故障不代表登出。原測試沒有收據 GET，且誤要求多次建立。現要求同筆只建立一次，按原 ID 讀回，僅允許已建立收據及已核對的狀態與入口設定路徑。

以 28bf5e37 為基底，TypeScript 及變更檔 ESLint 通過，快記與登出 24 項通過。HTTP 建置包、合成身分、無視窗 Edge 及實際 Service Worker 54 項通過，涵蓋離線重開、換人、重新核身、跨頁衝突、遺失回應及相同標題的獨立意圖。未模擬正式寫入，未替代原手機跨夜。


## [角色單次發布與驗收](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/main/ai-doc/specs/jenfu-system-architecture-rules.md#role-authority)

看板與快速記事沿用原生資格。驗受邀者僅見指定看板，撤權後真人及 AI 均拒絕，禁止中央角色取代成員檢查。
