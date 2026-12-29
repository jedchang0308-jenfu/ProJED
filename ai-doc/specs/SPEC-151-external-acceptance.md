# DEV-151｜ProJet 外部協作與看板驗收

**責任**　ProJet 管原生邀請、成員、看板、任務與 AI 交易。依 [SPEC-139](SPEC-139-projed-jenfu-platform-onboarding.md)、[外部邀請判定](../../server/externalBoardInvites.ts)、[裝置效期](SPEC-143-projed-remembered-device-session.md) 及 [DEV-144 隔離驗證](../../qa/dev-144/verify-pg.ts)。既有識別 `projed` 不變。

<a id="autonomy-p0"></a>

## 本站工作與驗收

**主站與快記**　由 Platform 核身後回原頁。有效資格首次建關聯，並行只建一次，衝突不接管。主站、快記及已啟用的 AI 共用 [runActorTransaction](../../server/actorTransaction.ts)。從驗證過的工作階段取本人及原世代，入場與提交前以新讀取核對 `login_active_v1`，保留本站交易鎖與看板判權。

**來源**　`portal` 與 `projed` 僅限同人同世代的已驗來源。不得以任一來源回真替代原綁定、驗證強度或 AI 同意。只有確認原登入自然到期才可切換來源，沿 [DEV-023](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/main/ai-doc/specs/DEV-023-unified-ai-access.md#on-demand-ai) 核對重疊與空窗。原來源遭撤銷或查無證據即拒絕，裝置不得續期。單查本站不呼叫 PDM 或 FMS，員工與外部依原生及 AI 可見集合逐筆比對。

[七站分工與順序](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/main/ai-doc/specs/DEV-026-risk-based-acceptance.md#autonomy-p0) · [共同規則與授權決策](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/main/ai-doc/specs/jenfu-system-architecture-rules.md#operating-decisions)

<a id="stg-prod-parity"></a>

<a id="on-demand-ai"></a>

| 核對項目 | 本站條件 |
| --- | --- |
| 環境 | 比對建置網址、回呼、健康檢查、舊裝置憑證失效及原生判權。從任一入口登出後，主站、快記與 AI 均拒絕。移除板權後重登不恢復。建置替換改變行為時先補驗。 |
| 續用與拒絕 | 原手機、原 Muse 連線隔日唯讀同一看板及任務，待本人補驗。換人先全域登出，確認前取消保留原登入，完成後取消新登入不得復活舊世代。移除板權後驗搜尋、附件及工作區資格。主站、快記、AI 及回復版都拒絕舊世代，才移除舊裝置續期相容路徑。 |
| 身分 | 接 DEV-075 的 TEST-01，原生只授測試板 A，逐筆核對任務及板 B 拒絕。真正外部人員須由原生邀請、核准、接受進入 UI，未受邀及撤權後舊連線拒絕。限時讀取工具不計 UI 驗收。 |
| 原生權限 | 看板與快速記事沿用原生資格。驗受邀者僅見指定看板，撤權後真人及 AI 均拒絕，其他板權與登入不受影響，禁止中央角色取代成員檢查。 |
| 快速記事 | 斷網後重開仍可見本人待同步提醒，只存原裝置，不另備份。離線發起登出時本機鎖定，先於同步核對原帳號與登入上下文，換人或失權不得送出。未確認只可前往 Platform 確認頁，取消不發登出。已確認的重送及回執由 Platform 負責。同人有權且確認未生效才用原編號自動補送，重連兩次只生效一次。 |
| 並行操作 | 真人與 AI 沿用版本與原生鎖，獨立欄位可合併，同欄衝突保留輸入。驗明確單筆編輯、刪除前確認、批次逐筆結果及本站稽核的本人與工具。 |

### 先驗原生，再驗本人 AI

1. ProJet 依受測版鎖檔安裝套件，以原生程序套用本站遷移，確認邀請簽章模組可載入。與 Platform 並行準備，建立可重置工作區、受邀看板 A、未授權看板 B、不同工作區 C。放入能逐筆核對的合成任務、成員與附件。一般員工和外部受邀者在 A 有同等檢視能力，另備可編輯者及錯人。原生建立後重開驗 ID、內容和版本。
2. 接 OrgMaster DEV-075。確認主站與快記登入都能回到原頁。由有邀請權者送出 A 邀請，OrgMaster 確認人、範圍、角色與期限後核准，受邀本人登入並接受。只讀者能查 A，不能寫入。合格編輯者修改一次後重新載入，核對只有一次有效結果。
3. 未核准、已拒、撤回、到期、錯 Google 身分、跨工作區與停用者須拒絕。從收件匣、舊連結、Main／Quick、原生 API 與 AI 重送，不能取得 B／C 的名稱、ID、成員、附件或工具資訊。撤權後舊會話及更新憑證不得恢復，其他獨立授權仍有效。
4. STG 真正外部入口合規可用後，驗 IAP 或等效入口、服務狀態、SSO 回程與原生資格分界。正確回呼能登入並讀 A，錯回呼拒絕。用原生清單對照 [Platform DEV-023 六格](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/main/ai-doc/specs/DEV-026-risk-based-acceptance.md#a1)，確認隔日恢復及改權後拒絕。外部 Google 核身或管理員建立空看板均不足以通過。

### 自動化與發布

- P1 接 [AI 請求入口](../../server/aiHttp.ts)，依原分母驗 0、1、多看板的並行建連、舊工作、回應遺失後查回、撤權與重登。只能在隔離環境注入逾時。限時入口曾在建置時更換服務名、網址、同源健康檢查。先區分執行設定與編譯輸入，保留精確服務及回呼核對。重建時逐一補驗差異、裝置及冷啟動，不得拿私站版當正式來源。
- P2 回報邀請狀態、資格版本、實際可見集合與拒絕結果，驗錯回呼、舊分頁及測後入口回收。依 [SPEC-142](SPEC-142-projed-production-data-migration.md) 及現行站點流程確認遷移、相容讀取與回復。未解的跨網域准入阻擋真正外部切片。

## A7 外部撤回順序與復原

ProJet 0070 的唯讀檢視 `projed_contract.v_external_withdrawal_receipts_v1` 僅提供已撤回的外部邀請 UUID。先在原站提交移除、使舊會話失效，再送撤回通知。若通知失敗，保留本機撤權，核對原 ID 後再依原流程重送。不可因上游仍顯示 ACTIVE 恢復本機授權。

先驗證可同時讀取 71、72 筆遷移的候選與回復版本，再套用 0070、驗 OrgMaster 遷移角色可讀，最後才可啟用 OrgMaster 144。僅支援 71 筆的舊程式不得作為擴充後回復版本。共享庫發布及回復演練待驗。隔離聯測以 DEV023_JOINT_INVITE=1 執行，另開 DEV023_REVERSE_WITHDRAWAL=1 驗提前通知 409、移除後舊連線失效及同 ID 重送成功。

在 ProJet 專案根目錄設定 DEV023_PLATFORM_QA_ROOT 和 DEV023_ORGMASTER_QA_ROOT 為對應工作樹絕對路徑，執行 `npm run verify:dev-144:shared`。測試使用獨立的本機 PostgreSQL 與 12123 連接埠。依序建立 ProJet 71 筆基線、套用並重播第 72 筆、套用 OrgMaster 144。原生簽章 HTTP 通知由 OrgMaster 接收，直接查同庫檢視。其他邀請、撤權未提交及回滾後均須 409，缺少讀取權須 503，資格與版本維持不變。提交後通知及重送須 200 且只生效一次。

本案以合成邀請及交易直接控制收據提交時間。原生移除、三工具與舊連線拒絕另跑 DEV023_JOINT_INVITE 及逆序案例。尚須確認實際環境角色和發布前後版本。

通知回應遺失時，依原收據查回並驗逆序、重複、錯誤對象及交易回滾。啟用 DEV023_CHECKED_REMOVAL 驗受檢移除與原生移除一致。

### STG 71 → 72 與收據讀權

只適用既有非正式遷移工作。服務仍以原生判權運作。部署前由 owner 核對受測來源、映像、資料庫標記及能同時接受兩版帳本的回復版本。現役僅認 71 筆的映像不可作為擴充後回復目標。

1. 在已綁定的 projed-stg-migrate 工作使用 inspect 參數。沿用固定遷移身分，唯讀交易核對 STG 標記、OrgMaster 專用角色、已收回建庫內 schema 的權限及完整 71 或 72 筆 checksum。71 筆時不可已有收據檢視。此步不會執行安裝或授權。
2. 確認相容程序已能在 71 筆工作後才執行 migrate。取得既有遷移鎖後重查前置，原有 0070 提交後核對 72 筆、檢視擁有者、安全屏障、唯一 UUID 欄位、消費端讀權與隔離。中途失聯或後驗失敗先 inspect，禁止假定已回滾、重寫帳本或還原到只支援 71 筆的版本。缺授權另循 owner 核准與修復流程。
3. OrgMaster owner 以自身身分核對可讀及 STG 014，才套用 015。用原生邀請驗證移除後舊連線拒絕、通知查回和重送冪等。若應用回復，保留已套用的 0070 及 015，重驗撤權邊界。
4. 空庫首次安裝仍須先有指定角色及 STG 標記，僅在兩個應用 schema 都不存在且已具初始建置權時走首次流程。看到 seal-required 後由既有基礎設施流程收回權限，inspect 通過才可啟用。CI 的本機角色與資料庫僅供演練，不是 Cloud SQL 操作指令。

非正式建置先從同一提交匯出不含 db/migrations 的既有來源集合，再以 git -c core.autocrlf=true archive HEAD db/migrations 匯入空白建置目錄的 SQL 部分，遵循 .gitattributes。以舊工作映像的 binding.json 核對 71/71 檔案相符，0070 仍固定 LF。bind.mjs 以路徑排序後的 [路徑, SHA-256] 清單固定歷史輸入。不可更新既有帳本、放寬雜湊或套用到正式建置。候選及回復均須重建，重驗雙版本相容及線上 inspect 後再評估遷移。

## 看板、撤權與快記回歸

- **多看板**　曾因逐板讀取逾時回 503。以 `verify:dev-144:pg` 啟用 DEV023_CHECKED_REMOVAL、DEV023_JOINT_INVITE、DEV023_REQUIRE_CHECKED_INVOKE、DEV023_JOINT_DUTIES、DEV023_LOCK_QA。在 0、1、10、128 板下並行同人兩次、另一人一次准入，撤邀及移除另一板讀權後逐筆核對。
- **任務**　`tasks.open.mine` 保留原生 RLS、工作台、排序及父任務判斷，排除僅協作與已完成。用 DEV023_BOARD_PLAN 比對新增 0 與 128 板時的三次查詢，撤權後不得續讀舊頁。
- **檢視者**　只見同工作區受邀板，讀另一板任務 404，改任務及建板 403。移板後舊工作階段無法再讀該板，保留其他有效板權。回收後無殘留。
- **交易**　提交前撤權不得寫入或留下成功回執。提交後回應遺失，舊連線與他人不得查回，同人另一有效連線依原編號查唯一結果，不重送命令。另驗交易中停權與全域登出。
- **快記**　離線確認登出即鎖本機，先補送原登出事件再判斷能否同步。跨頁換人先隔離原編輯再核身，單筆 401 先暫停同步，依 [登入決策](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/main/ai-doc/specs/DEV-025-release-session-work-continuity.md#41-登入決策)查證。確認失效才封鎖舊世代，失聯只留原裝置草稿。同人仍有權時查原操作，確認未生效才用原編號補送。驗衝突、回應遺失及同標題獨立操作。合成測試不代替原手機跨夜。

針對具有有效請求 UUID 的建連，projed_ai_admission 僅記錄請求編號、最後階段、狀態、白名單結果與各階段毫秒。input 為讀取輸入，workload 為服務驗證，contract 為請求解析，prepare 為入站準備，exchange 含換碼和驗證，establish 為原生建連。未執行階段不填零，容器啟動與網路另查 Cloud Run。不得記錄交接碼、工作階段、身分或原始例外。

[原測試版本與收據](https://github.com/jedchang0308-jenfu/ProJED/blob/ddbd1ddbc615897e453e8c99442c93e5cfd2bbcc/ai-doc/specs/SPEC-151-external-acceptance.md)
