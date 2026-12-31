# ProJet Dev Task Control Board

<a id="dev-152-notification-center"></a>

## DEV-152 ProJet 通知中心

**V6 方向已確認，僅完成開發文件。尚未實作、驗收或發布。** [規格與驗收案例](specs/SPEC-152-notification-center.md)涵蓋主站單一鈴鐺、看板邀請、手動更新、維護與恢復、公告及行事曆訂閱提醒。Quick 保留快速輸入與必要的更新、維護保護。

下一步待使用者開放實作後，依[開發順序](specs/SPEC-152-notification-center.md#delivery)先驗證計數與解除，再接原生流程。行事曆精準提醒須核實舊訂閱來源與本人確認的保存方式。原型模擬不計產品驗收。

<a id="acceptance-dev-151"></a>

- **[DEV-151　看板、快速記事與 AI](specs/SPEC-151-external-acceptance.md#autonomy-p0)**　驗共用登入、外部邀請、跨日續用及離線換人。 · [Git 歷史索引](https://github.com/jedchang0308-jenfu/ProJED/blob/f86d394c79e569bd30422c17ba18569d528c7f9b/ai-doc/dev_task.md)

## DEV-144 AI 連線與原生工作階段

來源 [JENFU/DEV-023#snapshot](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/4773b960/ai-doc/specs/DEV-023-unified-ai-access.md#snapshot)。沿用 DEV-144 測試與原生接線。P0-1 在同一交易內以一次集合查詢讀取所有候選邀請，每筆仍由 OrgMaster v1 函式確認，保留本人、邀請、看板、角色、有效狀態及唯一結果比對。管理員沿用原核定能力，略過未使用的逐能力計算。

- 隔離驗證入口為 `verify:dev-144:unit`、`verify:dev-144:pg`、`verify:dev-144:effects`。比對 0、1、10、128 筆，拒絕缺失、重複、錯人、錯板、錯角色及停用資格。另驗行事曆讀取與撤銷。只在受信任本機候選設定 `DEV023_PLATFORM_QA_ROOT` 執行同程序整合，預設不載入。
- 交回主控時分列候選與對照結果。跨站並行、真實身分及鎖逾時改善須另測，無正式發布。

### DEV-144 / Platform DEV-026 員工檢視者回收

2026-12-25 本機三站隔離驗收。Platform 508be4a2、OrgMaster 58cee45f、ProJet 1c10c034 加本案例。指定 DEV023_PLATFORM_QA_ROOT、DEV023_ORGMASTER_QA_ROOT 本機整合來源及 DEV026_VIEWER_CLEANUP=1 執行 npm run verify:dev-144:pg。首次缺少 OrgMaster 路徑，補入後 20261225T090712Z-a324f6db 通過，追加舊連線與其他看板比對後 20261225T090859Z-f3da4c09 通過。

拋棄式 PostgreSQL 以新工作區、單板及合成任務驗證員工接受 viewer 邀請。原生與 AI 讀取內容相同。移除看板成員後舊原生工作階段失效，舊 AI 401、新 AI 404，工作區成員仍有效。透過原生刪除本案例專用工作區後，成員、看板、邀請與授權範圍資料查無殘留，原生及 AI 的其他看板集合與測前一致。此案例不觸及 STG，不授權刪除共用工作區，亦不代表真人已驗收。

### DEV-144 / Platform DEV-023 P2-1 建連鎖

- 依序取得 runtime 共用鎖、同一 AI connection 的獨占鎖、原生帳號共用鎖。準備登入意圖只取第一把鎖，不含網路交換。所有鎖隨交易釋放。一般讀取共用，真人登入、改權、中央失效及單一連線撤銷沿用全站獨占。資格採既有權限與邀請上限交集，提前跳過必被排除的能力，仍執行原生判權。
- 0069 同步修正 0057 登入意圖與 0063 工作階段兩處 INSERT 觸發器。僅改應用的初次並行準備在 0057 因升鎖死結，已將兩處納入同一次前向遷移。中央撤銷寫入仍需獨占，登入時照常核對 cursor。禁止先用舊版應用承接 71 列。未來發布先讓相容執行檔在 70 列使用舊獨占模式，備妥可接受 71 列的回復版本再遷移。此處僅隔離測試，未正式發布或演練正式回復。
- 執行 `DEV023_LOCK_QA=1` 搭配 `npm run verify:dev-144:pg`，測 0、1、10、128 筆已接受邀請，驗同一 intent 競爭只生效一次、在途建連與撤銷、改權等待後可見集合縮減，以及新舊鎖 SQL 分支。CI 同步執行。舊分支用不存在的版本測鎖，未實際啟動舊映像。完整輸出含 queue、lock、boards、qualification、commit，單位毫秒。
- 128 筆合成邀請的本機對照如下。三筆為 A、A、B 不同連線，pair 為 A、B。時間自準備完成至快照讀回，不含 Platform。鎖欄為每筆鎖 SQL 合計四捨五入，0 表示低於 0.5 ms。每格單次，失敗組不作等量效能比例推論。只改查詢組採新板權限查詢配 #147 應用獨占鎖，資料庫雖已含 0069，外層獨占仍持續到提交。
[鎖等待與改權隔離量測](https://github.com/jedchang0308-jenfu/ProJED/blob/ddbd1ddbc615897e453e8c99442c93e5cfd2bbcc/ai-doc/dev_task.md#L26-L34)

### DEV-144 / Platform DEV-023 第 70、71 列回復演練

相容版本維持 #147 的 70 列來源、既有獨占寫入與舊操作端點。只新增一個可接受的完整校驗集合，為既有 70 列後接 #149 的 `0069_ai_admission_fence_v1` 原始 LF 版本。缺列、錯版、錯雜湊、額外列仍拒絕。Windows 取出 0069 時固定 LF，避免換行轉換造成不同校驗值。不得對已套用的遷移改寫或刪除。

預定順序為 #147 → #152 相容版本 → #149 → #150。#149 已接上 #152，採 71 列來源與相容 70 列讀取，保留 0069 的 LF 規則。相容版本限於升版前先提供可退回的應用程式，完成切換後不得再以 70 列的 migrator 對 71 列重跑。若需回復則保留 71 列資料庫，只切回已驗相容應用。回復期間新端點未提供，應先由主控停用該站索引或重新探索，命令不自動重送。再進入 #150 後重驗授權與回執。

`DEV-139 isolated validation` 的 `admission-recovery` 工作從三份固定提交讀取實際後端，搭配當前 71 列候選執行 `verify-isolated.ps1 -AdmissionRecoveryOnly`。專用的暫時 PostgreSQL 先驗既有 61→70 路徑，再使用 #149 migrator 前進及重播至 71。每次以該來源自己的 runtime、原生判權、簽章 HTTP 和 readiness 驗證。資格為合成，無真實登入或正式服務。比較舊版拒絕、跨版任務資料與命令回執、私人看板拒絕、跨版撤銷，以及讓不同版本先持鎖的兩種排隊順序。報告中 elapsedMs 是整筆本機建連時間，不是純鎖等待或正式延遲。

本演練不生成正式映像或指定回復 digest。正式操作仍須由 owner 依既有發布契約，先確認受保護來源、回復成品及相容證據。若待用來源改變，先確認輸入等價或以新來源重驗。

## DEV-139 站內看板邀請（整合驗證中）

- 分享看板以完整信箱或已可見的協作對象送出邀請，角色及外部邀請權限沿用原契約。連結改為按需分享，重新產生保留原審核、期限及邀請。
- 依最新定案，寄件者可選填 500 字純文字。受邀者在既有設定中心的系統通知見摘要，點開完整信件接受或婉拒。有待處理邀請才在帳號旁顯示獨立信封；點開直達信件，多封可切換。帳號選單不加邀請。維持工作區尺寸，AI、寵物及休眠不變。切換帳號隔離資料和操作，無永久已讀狀態。
- 站內與連結共用唯一邀請。身分、有效信箱、期限、看板、撤權及 OrgMaster 綁定與核准均須成立才授權。婉拒使舊連結失效並撤回外部申請。失敗重查，不因單一邀請失敗登出。
- 驗收涵蓋隔離 PostgreSQL、個人／公司／雙帳號桌機及手機、等待核准、撤銷、過期、刪板、重送及競爭、登入權限更新及版本回復。必要 CI 和隔離驗收通過後合併、正式發布並核對線上版本。

- 相容前版 4f31af65，隔離 PostgreSQL 66→68 回復通過（20261221T153538Z-8eb67aed）。既有工作樹 C:/Users/user/.codex/worktrees/projet-scope-fix/ProJED 保存受測版本與發布依賴，待正式讀回後由本任務檢查收尾。

## DEV-150 主站與 Quick 可視範圍

[開發與驗收規格](specs/SPEC-150-mobile-viewport.md) · 本機模擬通過，待截圖確認，未發布

## DEV-149 看板入口與觸控選單

已完成本機開發與模擬驗證，已授權正式發布。見 [桌機與手機操作規格](specs/SPEC-149-board-touch-actions.md)。

<a id="dev-148-projet"></a>

## DEV-148 ProJet 全系統更名與相容遷移

2026-12-17 · ProJet 主控 · 開發中，未發布。網址、資料與功能維持不變。PR #117 已涵蓋顯示、設定雙讀、備份、導覽偏好、SSO v7 隔離接收及 PostgreSQL 改名演練。Platform #332 共用八組向量，OrgMaster #362 仍為候選。正式契約、IAM、資料及網址未切換，須另核准。

[計畫與驗收](specs/SPEC-148-projet-system-rename.md) · [交接指令](specs/DEV-148-handoffs.md)

<a id="dev-146-mobile-list-mindmap"></a>

## DEV-146 手機開放清單與心智圖模式

- **首欄常駐與樹狀線修正後實機通過**　版本 26bae5cc，Samsung SM-S9210 手機橫捲 0 → 731 → 0 px，名稱左緣固定 9 px。線條與收合按鈕距標題至少 4 px，目的欄能讀到末段。詳見 SPEC-146。

- **任務名稱常駐修訂**　手機橫捲時左側任務名稱常駐，右側保留完整目的欄寬度供逐行閱讀。修訂後建置成品七組無視窗情境、DEV-121 靜態 28 項及 TypeScript 通過。以下實機紀錄對應修訂前版本。

- **2026-12-16｜前端已實作，本機驗證完成，未發布**　[規格及 A1–A6](specs/SPEC-146-mobile-list-mindmap.md)。手機「視角」開放看板、清單及心智圖。共用原表格，以捲動保留任務目的和父子對照。支援心智圖平移、雙指縮放、點選及分支收合。
- **本機證據**　無視窗 Chromium 合成看板 360／390／820／1440 px 通過，含 780 px 橫向、唯讀和異看板資料。結果目錄 `output/dev146/984652d5-01c6-4610-89e4-6859d7719a48/`。DEV-029 相關瀏覽器 9 項、DEV-031、DEV-140 清單編輯重載通過。DEV-029／031／074／081／121 靜態或純邏輯檢查通過。
- **建置成品補驗**　直接恢復檢視曾略過切換器，390 px 裝置只剩 24 px。修正後清單及心智圖各有 372 px，手動開合和快速新增交接正常。七組無視窗情境通過，截圖見 `output/dev146/dc3609e3-4308-40dd-8fe4-0d36e69b3bef/`，執行紀錄見 `output/dev146/restore-build-browser.log`。TypeScript、測試建置通過，MainLayout ESLint 0 錯誤、1 項既有警告。
- **回歸差異**　DEV-042 靜態 17/22，主線 334b50d5 同樣 5 項失敗（舊 inline 側欄、寬度及按鈕順序）。DEV-081 瀏覽器 R01／02／03／08 仍要求 e2fee56d 已移除的看板尺寸按鈕，R10 桌機層級縮排未通過，R04–07／09 通過。補測成品 844 px 橫向切換三模式後，看板雙指縮放欄寬 252 → 630 → 252 px，手勢回到 idle。1024 px 桌機首層縮排 24.28 px，次層增加 7.28 px，符合主線樹狀樣式（17 + 10.4 × 0.7），與 R10 預期的 4／6 px 不同。量測見 `output/dev146/legacy-geometry.log`，保留舊套件失敗結果。DEV-070／073／117 已更新受影響的預期，未跑完整套件。
- **Android 實機補驗通過**　Samsung SM-S9210、Android 17、Chrome 159，透過 USB 自動送出觸控事件。長文可捲到末段，外表格可繼續捲動。心智圖載入完成後雙指放大至 200%，中斷後可平移及適應全圖。載入時網頁縮放現象及測試範圍見 SPEC-146。未進行正式發布或正式資料寫入。

- **2026-12-07 / DEV-139 中央有效員工登入修復**：managed Main／Quick／Calendar 統一讀取 OrgMaster 088 typed 中央員工關係，移除 immutable Principal kind 捷徑；中央有效員工無須逐人確認，原 082 已確認關係相容。登入快照、同交易撤權、期限上限及原 membership／角色能力仍有效；不搬移帳號、不改原 UUID／權限／業務資料。來源與驗證見 [SPEC-139](specs/SPEC-139-projed-jenfu-platform-onboarding.md#verified-employee-link)。RD 自查 S2＋S3 854 項與 native PostgreSQL／HTTP 通過；三人原 UUID／五個可見看板角色的隔離重登入驗證另由 OrgMaster fixture 記錄。這是系統端隔離驗證，非正式三人 Google 登入；新來源尚未正式發布。原 calendar 首次 fixture schema 共用失敗已修正；其後一次 57014 timeout 保留，未調高限時，乾淨 nonce 重跑通過。證據存於主專案 `output/central-employee-login-20261207/`。

- **2026-12-07 DEV-021 日常 normal 初始化入口**：local:prepare -- <private-owner.json> --daily 以native managed marker/loopback/實際目標驗證後沿原59 migration，保留53461 fixture相容。產生.projed-local.env讓solo/joint同用daily backend，Windows路徑dotenv正斜線讀回；原UI dirty/舊1040資料保留。daily native solo登入/受保護read/logout PASS，權威Org projection缺口明列而不造view；詳README。

- **2026-12-10 / JENFU DEV-021 本機持續登入（沿 ProJED DEV-139）**：新增 solo/joint 原生 session policy 與 0060 forward-only migration；central-test v1 有限、v2 明確 persistent；Google local wire 已依 Platform ProJED audience extension 接回 immutable subject／個人與員工／原生 state verifier；105 項聚焦回歸通過（含 401 天模擬回訪、撤銷與臨時資格到期）。正常 launcher／PostgreSQL、Google browser 與組合驗證待完成，草稿 PR #100；交接與阻塞見 `output/dev021-local-persistent-login/handoff.json`。

- **2026-12-09 DEV-021 統一本機入口**：`npm run dev:local` 預設 solo，明確 joint 才整合，無舊入口 fallback。統一 `npm run dev:local [solo|joint] -- --status|--stop`，保留動詞別名；Windows BAT 使用啟動本系統／停止本系統／查看本系統狀態，無英文重複入口，控制通道驗工作樹／模式／instance；等待原生 cleanup，不依 PID／埠號 kill。資料／私人設定與仍有呼叫端的工具保留。隔離 stub 回歸 `npm run verify:dev-local` 19/19 PASS（含 canonical flags／中文 BAT；ProJED 另含真 Vite EOF 存活、stdin／IPC cleanup；首輪失敗保留，非 live 驗收）；主控 live 首敗 PID25176 ready 後 exit0／1041 refused 已保留；修正 Vite stdin EOF 提早退出，主控已完成三輪新程序 strict solo 正常登入／保護資料讀取及重整／登出／舊會話拒絕／正常停止，其他五站均關閉，後兩輪診斷關閉；native endpoints／既有 acceptance scripts 見 README DEV-021。

- **2026-12-04 / DEV-139 員工關係修復**：新增 OrgMaster verified employee-link reader，接入 Main／Quick 權限擷取、Calendar 與邀請接受，沿用原 UUID、Principal、membership／角色及資料；無 ProJED migration。相關契約與隔離驗證見 [SPEC-139 員工關係](specs/SPEC-139-projed-jenfu-platform-onboarding.md#verified-employee-link)。本輪為 source 交付，正式發布與實際帳號關係確認尚未執行。

Active repo：`C:\VIBE CODING\ProJED\ProJED`。不要從 `C:\VIBE CODING\ProJED`
外層遞迴讀取 sibling clone 或備份資料夾。

<a id="dev-147-task-save-integrity"></a>

## DEV-147 任務儲存一致性與讀寫效率

- **2026-12-16｜P1｜A–D 已實作，隔離驗證通過，尚未正式發布**　[契約與 13 組驗收](specs/SPEC-147-task-save-integrity.md)。修正清空日期與最後一位主責、未修改欄位覆寫、假成功及固定工期連動。寫入確認後才執行活動、會議及相依排程，單筆與批次限定讀回目標。
- **A／B**　正常任務詳情、清單（GoalView）在隔離 HTTP + PostgreSQL 通過 26 步，涵蓋儲存、關閉、復原重做、重載、角色排序、400 修正、回傳舊值後讀回不重送。未掛載的 WBS 列另用模擬 HTTP 跑 5 次寫入、2 項阻擋，隔離檢查拒絕後 IndexedDB 草稿、跨帳號、晚到回應及確認後各項副作用只執行一次。甘特日期由共用規則及排程測試覆蓋，未以真人拖曳驗收。
- **C**　Windows、Node 24.12、PostgreSQL 18.4，1,000 筆合成任務，單次 HTTP 往返至 JSON 解析，每組預熱 1 次後 5 次。基準 334b50d5 單筆 17 SQL、讀回 1,000 列，中位 1,912.5 ms，10／100 筆均 0/5 成功。改版各 5/5 成功，1／10／100 筆為 15／33／213 SQL、各一次讀回 1／10／100 列，中位 52.6／109.3／1,134.1 ms。五筆樣本不足以推估正式 p95，負載未控制。共用日期函式整合後再各測一次，38.1／86.9／555.9 ms，SQL 與列數相同。
- **D／證據**　前後端型別與差額 ESLint 通過，S3 單元 265/265，隔離套件 87 項含批次回滾、權限、AI 合成身分、未歸位衝突與備份還原。另通過草稿、主責、相依復原、複製、子樹移動、復原與剪貼簿驗證。首輪並行逾時、第二輪重載舊回應及行事曆 500 留存，限定新頁請求並分開重驗後第三輪通過。工作樹證據為 `output/qa/dev147/`、`output/qa/dev147-ui/`、`output/qa/dev-139/s3/20261216T014950Z-0376a6d6/result.json`、`output/playwright/dev-139-http-ui/result.json`。
- **交付邊界**　既有 CI 執行 S3 單元與隔離 PostgreSQL，開啟 browser_smoke 執行真實前端。正式部署、歷史資料回填與原使用者驗收不在本次開發內。

<a id="dev-145-projet-seamless-rebrand"></a>

## DEV-145：ProJet 無縫品牌更名（保留原網址與安裝身分）

- **目標**　將使用者可見品牌由 `ProJED`／`ProJED-建待辦` 無縫更名為 `ProJet`／`ProJet-快記`，不更換現有網址與 PWA 安裝身分（可接受使用者點更新與重新登入），不加「原 ProJED」過渡提示。
- **規格權威**　[SPEC-145](specs/SPEC-145-projet-seamless-rebrand.md)
- **現況**　2026-12-10 已完成本機程式實作與靜態／建置回歸（`verify:dev-145-projet-rebrand` 7/7、`verify:dev-034-pwa-install-guidance` 23/23、`verify:dev-122-mobile-zero-data-quick-task` 26/26、`build:test`、`tsc`、targeted ESLint 0 errors、`verify:daily:contract`、`verify:core-regression-static` 11/11、`verify:calendar-feed-ics` 均通過）；Google OAuth 同意畫面維持 `jenfu-platform-prod` 共用平台名稱，Android 已安裝 WebAPK 桌面名稱變更列為正式發布後實機確認。
- **邊界**　只修改品牌顯示層（HTML、Manifest 名稱與描述、前端／後端可見文案、對應 verifier）；嚴格保留原 origin／路徑、`manifest.id`／`start_url`／`scope`／icons、`localStorage`／IndexedDB／HTTP headers／DB schema／備份格式識別碼。

<a id="dev-143-projed-remembered-device-session"></a>

## DEV-143 ProJED 同一裝置保持登入

- **2026-12-14 現況**　[DEV-143 現行裝置規則](specs/SPEC-143-projed-remembered-device-session.md#device-health-20261213)已隨 #103、0061 發布。續期依實際資格期限。主控以合成員工驗證 OrgMaster 管理資格授予前、授予後、撤回後，原 ProJED 工作階段及工作區讀取皆為 200，原 JF-FMS 登入仍有效。[DEV-139](specs/SPEC-139-projed-jenfu-platform-onboarding.md#board-and-quick-health) 記錄草稿 #104 的本機原生回呼、雙入口重開、離線回送與待驗範圍。

- **目標**　主站和 Quick 可各自在可信裝置保留登入，新登入或前景驗證後升級的裝置可直接重開，沒有 90 天閒置登出，保留登出、撤權與本機草稿流程。
- **本次候選**　一般登入沿用有效 Platform 身分，可明確切換帳號。新裝置 Session 保留實際資格期限與撤權。正式速度按同入口分冷、暖分別驗收，見 [SPEC-143 §6](specs/SPEC-143-projed-remembered-device-session.md#device-continuity-v4)。
- **前版**　2026-11-26 已實作主站／Quick opt-in、v2 裝置 Session、90 天續期及停止新續期開關；本機 Session、真 PG、無視窗 Edge 與最新 main 整合 CI 均通過，尚未正式發布。契約及證據見 [SPEC-143](specs/SPEC-143-projed-remembered-device-session.md)。
- **後續**　PR 合併、正式 migration／發布另依實際授權與相容恢復版本進行，不改 IAM／Secret／billing／容量。共用權限沿 [DEV-139](#dev-139-jenfu-platform-onboarding)。

<a id="dev-141-manual-app-updates"></a>

## DEV-141：新版先通知，由使用者手動更新

後續變更見 [DEV-152 手動套用與計數](specs/SPEC-152-notification-center.md#updates)。以下保留既有基線與歷史結果。

- **2026-12-01 現行修訂：全分頁確認安全後自動更新（尚未正式發布）。** 精確目標版 worker 逐一取得同 origin 所有開啟頁面的 prepare／commit 新安全回覆，只有前景發起分頁自動導航；新、未回應、舊文件、dirty、未保存／同步與既有 reservation 均阻擋。保留稍後、版次確認、固定入口、手動更新及恢復；不同 origin 分別確認。已固定在舊手動版的安裝須先正常手動更新一次，不能靠伺服器發布更換既有 JS。現行權威見 [SPEC-041 修訂](specs/SPEC-041-pwa-update-notification-cache-recovery.md#dev-141-manual-app-updates)。下列驗收與發布紀錄仍只屬原手動版。

- 後續邊界：仍須依實際使用情況確認尚未取得 DEV-141 的舊更新器首次導入安排；本輪已安裝主程式與快速待辦的正常更新及分頁觀察通過，不擴張為所有歷史版本或其他裝置的實機驗證；手機「稍後」重開僅在快速待辦完成。
- 待定：正式舊版支援期限。封裝以至少 14 天為預設，從確認舊版已被取代後保守計算。

<a id="dev-140-okr-list-consolidation"></a>

## DEV-140：以 OKR 模式整合清單模式

- 狀態：已實作，DEV-140 本機瀏覽器驗收通過。A01–A04 共 22 項操作檢查通過，桌面與手機限制皆以隔離的本機資料驗證。
- 目標：使用者在「視角」只需選擇「清單模式」，即可在同一張階層任務表格查看目標、追蹤進度及進行日常排程。

### 產品範圍

| 項目 | 整合後行為 |
| --- | --- |
| 視角選單 | 桌面只保留「清單模式」入口，移除重複的「OKR 模式」入口；實作沿用原 OKR 階層表格。 |
| OKR 表格 | 保留任務目的、會議紀錄、欄位收合與顯示偏好、逐層展開／收合，以及原有的編輯、篩選、拖放和任務明細操作。 |
| 清單功能 | 納入追蹤／參照任務、進度和依賴關係的設定及標示。新增根任務入口位於空看板提示區。進度以小圓餅顯示，懸浮時顯示百分比。依賴選取提示放在日期表頭，會議紀錄提示放在會議紀錄欄。 |
| 舊偏好 | 舊值 `list` 載入時解析為 `goal`，有效看板切換時繼續顯示 OKR。新選擇儲存 `goal`，避免重新整理還原到舊清單。 |
| 手機 | 沿用現行手機的看板模式限制。讀到舊清單或 OKR 值時，依現有手機行為顯示看板。開放手機 OKR 屬後續範圍。 |

### 工程交接

1. 以 [GoalView](../src/components/GoalView.tsx) 為基礎，沿用 [SPEC-116](specs/SPEC-116-goal-mode-adaptive-sparse-reading.md)、[SPEC-119](specs/SPEC-119-goal-cell-direct-edit-and-content-fit.md) 與 [SPEC-121](specs/SPEC-121-goal-hierarchy-comparison-grid.md) 的階層、合併儲存格及內容編輯規則。整合時先確認參照列與一般任務列如何共用樹狀列模型，保持列識別、階層、篩選與操作對象一致。任務目的與會議紀錄仍依各欄原有的內容歸屬呈現及操作。
2. 對照 [WbsListView](../src/components/Wbs/WbsListView.tsx) 盤點清單獨有能力及其相關呼叫端，沿用追蹤任務放置、依賴檢查與排序新增邏輯。追蹤列的操作權限依既有規則判斷，移動參照位置時仍操作參照本身。資料庫結構、原任務及參照 ID、權限模型皆在本次變更範圍外。
3. 補齊功能後，收斂 [MainLayout](../src/components/MainLayout.tsx) 的選單與 [App](../src/App.tsx) 的畫面入口。在 [useBoardStore](../src/store/useBoardStore.ts) 處理 `projed-last-view` 舊值及切板相容性。移除清單畫面前，查清 `list` 在共用右鍵選單、拖放或其他任務操作中的用途。若它仍代表供其他畫面使用的互動類型，保留該契約。

### 驗收條件

| 編號 | 操作與通過條件 |
| --- | --- |
| A01 | 桌面開啟「視角」只看到一個階層表格入口「清單模式」。以既存 `list` 偏好登入後進入原有有效看板，直接呈現整合後表格。切換到另一個有效看板並重新整理，仍呈現整合後表格。以手機限制模式開啟同一舊偏好，正常進入看板。 |
| A02 | 看板同時包含一般任務與追蹤任務時，兩者依既有階層與放置順序顯示。篩選、收合、開啟明細及允許的拖放操作均對應正確任務或參照。 |
| A03 | 在 OKR 新增根任務，確認首筆可建立、排序且重載後仍存在。既有的進度、有效依賴、禁止自我或循環依賴等行為，依清單原有規則比對。唯讀或無權限身分不可因整合而取得額外修改能力。 |
| A04 | 在含多層子任務及各自內容的看板切換任務、收合欄位並編輯任務目的，重新開啟後讀回正確內容。會議紀錄、合併儲存格及既有編輯、拖放與篩選行為維持可用。 |

<a id="dev-139-jenfu-platform-onboarding"></a>

## DEV-139：ProJED 納入 Jenfu-Platform，Cloud Run／Cloud SQL 對齊並保留 Vite

- **2026-12-15 · 登入與看板**　[首次讀取、裝置續期與驗收](specs/SPEC-139-projed-jenfu-platform-onboarding.md#login-first-board-1215)。6 次看板重開各一次 Session、一次版本與清單，無立即續期。隔離瀏覽器開啟 18/18、裝置 22/22。保留首輪 4 次計數失敗。未驗正式 Google 或跨站加速，停在草稿 PR。
- **2026-12-14 · 連線配額**　[七站共用資料庫與本站量測](specs/SPEC-139-projed-jenfu-platform-onboarding.md#seven-site-connections)。正式 Web 與分析 Job 原先各可連 5 條。草稿 #104 改為 Web 4、分析 Job 1，連線前取得唯一執行資格。隔離 PG 峰值 5，340/340 次就緒請求成功，關池後 0。會議兩項逾時已保留，行事曆過濾器點擊修正已在本機驗證。`f72d5e72` 隔離 CI 成功，`812716dd` 合成 HTTP 登入回呼 10/10。[分析 Job 配對與復原](specs/SPEC-139-projed-jenfu-platform-onboarding.md#analysis-admission-recovery)已驗本機工具 12 項。桶權限成立，runtime 自動接手權限未確認，保留既有維運身分的條件復原。未改正式。
- **2026-12-14 · P1**　[DEV-139／143 看板與 Quick 開啟、持續登入及 503 回歸](specs/SPEC-139-projed-jenfu-platform-onboarding.md#board-and-quick-health)。以已發布 #103 為起點，分開驗本站裝置、Platform、Google 與冷暖容器。草稿 #104 已配對看板和 Quick 操作，原冷開看板中位數超標 60 ms，渲染修訂交替短測為 769.5／903 ms。6 小時耐久採渲染修訂前固定版本，334/334 次恢復，原定 72 小時程序按新時限停止。Luna 另驗 10 人併發 HTTP 登入 10/10，無 503 或逾時，逐人核對身分。記憶體走勢、退出狀態與跨站範圍另列。

### 2026-12-03 · JENFU/DEV-021 本機接入

沿用 `npm run verify:dev-local` 驗資料服務生命週期與診斷。正常執行用原生 client，僅在排障時開啟 `PROJED_LOCAL_TRACE_PHASES=1`。保留 solo 與整合啟動、主站與 Quick 同人登入、撤權及回復差異。

**SQL 撤權交接**。候選 [revocation.sql](../scripts/local-host/revocation.sql) 提供 `projed_contract.invalidate_test_sessions_v1(identity_issuer text,identity_subject text,principal_id text,expected_mapping_revision text,expected_auth_epoch bigint,next_mapping_revision text,next_auth_epoch bigint)`。issuer 固定 `urn:jenfu:local-principal-sandbox`。於 ProJED app mutex 內 CAS 比對完整測試身分，遞增同一 account guard，再推進本機映射 epoch／版次。回傳 `TABLE(local_user_id uuid,guard_revision bigint)`，未建立對應回零列。相同 next epoch／版次重播回現有 guard，版本衝突拒絕。OrgMaster 在自己的發布交易內呼叫並核對結果後再發布，不需 HTTP relay。安裝由 ProJED owner 執行，若 `jenfu_orgmaster_migrator` 已存在，腳本授予 exact function、兩個版本化 view 所需欄位權限。對應角色於安裝後建立時須重新由 owner 套用末段 grants。Google 繼續使用 0045 的 `invalidate_google_sessions_v1`。

**共用隔離庫入口**。主控可將 `PROJED_LOCAL_RUNTIME_ENV_FILE` 指向私有 JSON（內含現行 `PROJED_SOURCE_PROFILE`、`PROJED_RUNTIME_BINDING_FILE`、`PROJED_DATABASE_URL`）。兩模式均從本 repo 的 `npm run local:host` 進入，整合加 `-- --integrated`。此入口只驗既有 profile／ledger／runtime 角色並連用外部管理的 loopback PG。資料庫必須已由 owner 套用完整 56 份 profile migrations、local-schema.sql、測試人物及 revocation.sql，schema 不由 runtime 自動修改。整合另以 `PROJED_LOCAL_PORTAL_BINDING` 指向 `{brokerOrigin,callerToken}` 私有檔。中央測試 UUID 及成員資料的初始化採 [accounts.ts](../scripts/local-host/accounts.ts) 的 `seedCentralPeople`，identitySubject／principalId／localUserId／mappingRevision／authEpoch／role 均明確綁定，role 是 ProJED 成員資料。

[本機接入、移轉及原始失敗](https://github.com/jedchang0308-jenfu/ProJED/blob/ddbd1ddbc615897e453e8c99442c93e5cfd2bbcc/ai-doc/dev_task.md#L210-L349)

Platform owner 請將本機目錄 ProJED 啟動指向整合 origin，設定 `PORTAL_APP_PROJED_BASE_URL=http://127.0.0.1:1042`，client/audience `projed`、exact redirect URI `http://127.0.0.1:1042/api/auth/jenfu-sso/callback`、issuer `http://localhost:1000/api/sso`。主程式沿 DEV-007 採 S256 PKCE、state、單次 code、後端呼叫 `POST /api/sso/token` 及固定 caller proof。Portal 入口本身不授工作區權限。Google v4 強制 `signInProvider=google.com`、verified email、immutable googleSubject 與有效 principal state。中央測試人物缺少 Google proof；需中央提供獨立的版本化身分聲明（精確 issuer/subject、principalId、來源、epoch、mappingRevision、session 到期）及 local caller proof 綁定；不可把虛構人物填作 Google 或按姓名/email 對應原帳號。中央撤銷沿 DEV-007 barrier／本機階段失效，先撤銷再發布。Google 實測、中央測試 wire 與組合驗收仍待證。

- **2026-11-30 已結案。** [ProJED / DEV-139 主站與 Quick 工作階段授權驗收](specs/DEV-139-main-quick-session-verification-task.md#結案紀錄)完成雙入口中央撤權、本地看板降權及 Quick 回執讀回驗收，沿用正式換址收據。後續登入或協作權限改動時補驗。

- 唯一交接契約：[SPEC-139](specs/SPEC-139-projed-jenfu-platform-onboarding.md)；核心實作讀[§11 S1定案](specs/SPEC-139-projed-jenfu-platform-onboarding.md#11-架構決策與-s1-定案契約)、[§13 S2 consumer seam](specs/SPEC-139-projed-jenfu-platform-onboarding.md#13-s2-projed-identity-consumer-seam2026-10-26)、[§28 Data Migration](specs/SPEC-139-projed-jenfu-platform-onboarding.md#28-s3-data-migration-rehearsal-w142026-10-27)、[§29 Legacy Calendar URL](specs/SPEC-139-projed-jenfu-platform-onboarding.md#29-s3-legacy-calendar-url-compatibility-w152026-10-27)、[§30 Managed Cloud Run Candidate](specs/SPEC-139-projed-jenfu-platform-onboarding.md#30-s3-managed-cloud-run-candidate-w162026-10-27)、[§31 Managed Snapshot Connection](specs/SPEC-139-projed-jenfu-platform-onboarding.md#31-s3-managed-snapshot-connection-w172026-10-27)、[§32 Local Development Closure](specs/SPEC-139-projed-jenfu-platform-onboarding.md#32-s3-local-development-closure-w182026-10-27)及[§6.3既有使用者切換基線](specs/SPEC-139-projed-jenfu-platform-onboarding.md#63-既有使用者切換基線)；架構決策：[ADR-054](decisions/ADR-054-projed-cloud-run-cloud-sql-boundary.md)。本地正常UI煙霧不能替代真Session、正式資料及既有使用者切換驗收。

## DEV-137 AI 整理任務路徑補正與失敗診斷 - 2026-10-06

- 文件成熟度：RD Implementation Ready；狀態：本機及正式版本／合成 API 驗證通過／正式 UI 與草稿流程使用者回報 PASS；類型：開發點；父任務：DEV-012，相容 DEV-024／136。
- 人類來源：本 chat 正式環境失敗截圖、改善方案、「請執行」及後續明確授權部署 Firebase `projed-cc78d` 與 Supabase `knodlkxqpcqyrtgwpdst` 並驗證；使用者於 2026-10-06 回報已測試正式登入後會議 UI／草稿生命週期且「測過OK」。最初部署曾受核准審查阻擋；取得明確授權與可用專案登入後，Edge 及 Hosting 均已部署。不延伸至其他專案或業務資料修改。
- 直接證據：正式 `synthesize_meeting_record` 於 2026-10-06 00:54:28（台灣時間）回報 `INCOMPLETE_TASK_PATH`，run `4bdd51d2-eee9-4a3c-ade4-4489ab08cb1e`；原生成內容沒有保存，不宣稱掌握漏路徑的具體任務。
- Spec Impact：SPEC-012 compatible correction。維持自然語言正文、來源 grounding、v2 外部成功契約及 DEV-024 preserve；只將可唯一識別的完整路徑生成責任移交程式。未知 ID、跨分支／多任務標題或無來源識別不得猜測補正。
- 實作：Edge 共用純函式補正 `2.x` 標題並從正文生成 linkedTaskIds，補正後仍通過完整品質 gate；失敗 response/log 增加 run ID、function version、違規代碼及任務 ID，避免紀錄正文。前端保留診斷、顯示單一中文錯誤，原稿維持不變。
- QA／targeted QC：涵蓋漏父層、順序、同名、未知 ID、歧義、無直接證據、重複章節、正文 byte parity、補正冪等；執行實際 Edge handler mock provider、相關 preserve 回歸、型別、lint 與 browser 成功／失敗／儲存重開。模擬與正式結果分別記錄。
- 正式邊界與結果：Supabase `knodlkxqpcqyrtgwpdst/synthesize_meeting_record` 第 6 版 ACTIVE，`verify_jwt=true`；未改模型／Secret／schema。合成 DEV-137 請求得到 HTTP 200、函式版本 `synthesize_meeting_record-2026-10-06-v4`、v2 contract 及品質 gate PASS，`linkedTaskIds` 包含合成父子 ID，回傳完整路徑。Firebase `projed-cc78d` Hosting 已發布 artifact `20261005231837-de651b`，live release `1791248410504000`／version `275451cd3513e687`；80/80 entries provenance 與匿名 browser shell smoke PASS。沒有使用真實會議資料。正式登入後會議 UI／草稿生命週期由使用者於 2026-10-06 回報 PASS；DEV-083 receipt 因未附專用 authenticated feature-smoke，工具欄位仍為 `feature-pending`／`complete=false`。完整證據見 [QA-DEV-137 正式部署與驗證](qa/QA-DEV-137-production-deployment.md)。
- 成功條件：本次可補正的漏路徑案例通過；無法確認任務時原稿完整保留，中文錯誤只出現一次；正式後端版本與前端資產讀回吻合，必要功能驗證有實際證據。
- 證據：`npm run verify:dev-137-meeting-synthesis` 18/18（含實際 Edge handler mock、HTTP 錯誤經實際 client service 的中文與 trace）；DEV-011／012／024 回歸、TypeScript、受影響 lint、test strict typecheck 與 diff check 通過。獨立 task-owned browser `dev137-20261006` 的 7 項 UI 斷言通過：單一中文錯誤、原稿 bytes、1024px overflow、重試、校稿保存、紀錄庫重開與 trace 恢復；截圖 `output/playwright/dev-137/`。正式 80/80 asset provenance、匿名 browser shell smoke 與合成 API 功能 smoke 見 [QA-DEV-137](qa/QA-DEV-137-production-deployment.md)。本機 provider failure injection 不冒充正式 Gemini／登入 UI 驗收。
- 前置驗證缺陷：首次依賴入口缺失，已按 lockfile 安裝；首次 browser fixture 缺少 canonical seed size／board selection，第二次用了錯誤 named store export，均為 harness 問題，修復後重跑通過。保留原正式失敗證據，不將本機通過宣稱為原正式畫面已復驗。
- 路徑上限：來源路徑保留至 80 層；超過上限在 provider 生成前回 400，不再靜默截斷八層後造成前後端不一致。
- 發布產物：產品 commit `fd0c2256212169326c8bd6a932327854edabd0ef`；clean source sealed artifact `20261005231837-de651b`，manifest `output/release/dev-083/20261005231837-de651b/manifest.json`，80 entries 完整性通過，tree SHA-256 `49014a202966cdb2edf35e0faff26449f450b2d9563abececac11daee368cc88`。保留前版 manifest `20261005141011-b3b16a` 與 Edge source `output/release/dev-137/function-before.json`；正式回復錨點及 receipt 見 QA-DEV-137。
- 臨時環境清理：task-owned browser `dev137-20261006` 與正式 shell smoke session 均已關閉；DEV-137 Vite PID `133432` 已核對後停止，port `4173` 釋放；resource governor runtime／lease／session 已結束。
- 計入產品交付：否；正式發布及合成 API smoke 通過，正式登入後 UI／草稿流程由使用者回報 PASS；DEV-083 receipt 的 feature-smoke 欄位仍 pending。

## DEV-136 既有會議草稿續接 AI 整理與校稿流程 - 2026-10-05

- 人類來源：使用者指出已保存草稿無法繼續 AI 整理，要求保留整個流程以便完整編輯。目標為 ProJED 主程式。
- 架構定案：未發布 meeting draft（包含紀錄庫重開）均顯示 `速記 → AI整理 → 校稿 → 發布`；AI 為選用動作，校稿可存為草稿，發布仍須明確操作。既有有效 synthesis trace 可恢復 ready 狀態；內容已改動時不沿用舊 ready。
- 即時會議的錄音、任務事件擷取、recovery 與專案變更匯入繼續限於 live mode；工作紀錄不顯示會議流程；沒有 schema、migration、權限或正式環境變更。
- 父／相容任務：DEV-019、DEV-020、DEV-107、DEV-117；本次以 DEV-136 作 native task，不把來源回饋改掛為既有 DEV 的歷史 PASS。
- 工程契約：[SPEC-019 DEV-136 addendum](specs/SPEC-019-record-type-and-meeting-workflow-layering.md#dev-136-架構定案既有會議草稿續接完整流程---2026-10-05)；驗收權威：[QA-DEV-136](qa/QA-DEV-136-meeting-draft-ai-continuation.md)。
- 狀態：RD implementation complete；本機 targeted QA PASS；Firebase Hosting release `20261005141011-b3b16a` 已發布。正式站 sealed artifact provenance 83/83、匿名 shell smoke、Google OAuth redirect smoke，以及登入後限定草稿生命週期 smoke PASS；完整 N01～N09／AI trace matrix 仍 pending。測試草稿與唯一臨時看板已清理；未改 schema、migration 或設定。
- 2026-10-05 驗證與發布：DEV-136 state 14/14、DEV-092 55 checks、DEV-020 13 file groups、DEV-107 browser 6/6、DEV-135 browser 6/6、TypeScript、完整 repo lint（0 errors，64 warnings）、`npm run verify:source` 與 `git diff --check` PASS。乾淨來源 artifact `20261005141011-b3b16a` 綁定 commit `42731b1e86883782069479655bfedaf2cd87ac77`；正式站 release `1791209475419000`／version `ae0e7e4538ce30bd`，remote provenance 83/83 與匿名 browser shell smoke 通過。Direct receipt 為 `feature-pending`；未登入 MainLayout，沒有正式資料或 schema 操作。部署限制與證據見 [QA-DEV-136](qa/QA-DEV-136-meeting-draft-ai-continuation.md#2026-10-05-正式-hosting-發布補記) 與 [REL-016](release/REL-016-DEV-135-136-HOSTING-20261005.md)。DEV-107 verifier 已對齊 DEV-135 將紀錄庫／會議入口移至右上更多選項的 UI；本機驗收限制見 [QA-DEV-136](qa/QA-DEV-136-meeting-draft-ai-continuation.md#2026-10-05-本機驗收紀錄)。
- 2026-10-06 正式 smoke：在 `DEV136-SMOKE-20261006` 建立標記草稿，確認保存、離開、重開、編輯、再次保存及第二次重開讀回一致；封存後紀錄庫 0 筆，刪除唯一臨時看板後工作區 0 個看板。未呼叫 AI、錄音或發布。四個 Supabase Realtime channel 記錄 `socket closed: 1006`，但草稿流程成功，根因未知。完整 matrix 仍 pending；細節見 [QA-DEV-136](qa/QA-DEV-136-meeting-draft-ai-continuation.md#2026-10-06-登入後正式草稿生命週期-smoke) 與 [REL-016](release/REL-016-DEV-135-136-HOSTING-20261005.md)。

## DEV-135 主程式三點選單整合導覽、帳號與看板操作 - 2026-10-05

- UI 調整補充：選單第一項改為「設定」，紀錄庫順延第二；分享入口顯示為「分享看板」；頂列工作區／看板切換鈕移除圖示，全域任務平台入口顯示「所有任務」取代 `All`。正式版自動偵測行為維持，人工檢查按鈕改名為「立即檢查更新」；偵測到尚未略過的可用更新時，三點按鈕顯示「1」通知徽章並提供無障礙提示，更新完成或略過時清除；帳號名稱、信箱及登出移至選單底部，不增加常駐說明文字，保留既有更新安全邊界。

- 人類來源：本 chat「這三個功能都移到右上角的三點按鈕清單裡」。目標為 ProJED 主程式。
- 狀態：RD implementation complete；DEV-135 targeted browser UI 6/6、型別、lint 與相關靜態契約通過；外部 OAuth／Google API／行事曆服務採隔離 stub；隨 source `42731b1` 發布於 Firebase Hosting，正式站驗證範圍見 [REL-016](release/REL-016-DEV-135-136-HOSTING-20261005.md)。
- 變更：將紀錄庫、設定、帳號顯示及登出收進頂列 AppMoreMenu；把分享看板、開始會議模式及未開放的個人紀錄入口一併移入選單，從頂列移除重複動作。依後續使用者回饋，選單項目全面移除圖示、頭像圓點與登出箭頭，保留三點選單觸發按鈕；保留分享成員數、會議進行中狀態、個人紀錄停用原因、紀錄草稿離開確認、目前頁面的回到看板切換及窄版側欄收合行為；三點按鈕依既有 PWA 狀態顯示／清除更新通知徽章。
- 邊界：產品變更只改 ProJED 原始碼與此任務索引／驗證器；本次後續發布限 Firebase Hosting 靜態網站，沒有修改遠端設定、資料、權限或正式業務環境資源。
- 2026-10-05 本機驗收補記：使用者核准重啟 4000 服務。已核對並停止由同一 ProJED repo 舊 worktree `C:\Users\user\.codex\worktrees\dev133-independent-auth-release\ProJED` 啟動的 listener PID 45064／wrapper PID 78340；隨後從 canonical repo `C:\VIBE CODING\ProJED\ProJED` 啟動持續運作的 `ProJED local-test`，port 4000，listener PID 83048／wrapper PID 39492。服務保留供使用者驗收；未操作既有瀏覽器頁籤，沿用使用者既有本機服務生命週期管理。
- 驗證：TypeScript、完整 lint（0 errors，64 warnings）、DEV-020 workflow 13 file groups、DEV-026 share 16/16、DEV-043 system-page 13/13、DEV-117 continuity 21 assertions 與 `git diff --check` 均通過。DEV-135 browser 6/6：更新徽章、更多選項入口、分享對話框／成員數、個人紀錄 disabled state、會議 active state；結果與截圖在 `output/playwright/dev-135-topbar-actions/repair-final/`，console/page／HTTP／request errors 均為 0。browser 將 Google OAuth／Google API／Google Fonts／TaiwanCalendar 外部請求隔離 stub，未覆蓋真實外部服務。DEV-031 初始檢查曾因 verifier 契約已漂移為 17/19；本輪同步更新 verifier 後為 21/21。使用者既有 4000 local-test 服務保留供驗收。

## DEV-131 Android 獨立快速入口雙網址修復 - 2026-09-29

使用者 Android 實機確認：`chrome://webapks/` 只有 ProJED 主程式，沒有「快速建待辦」；Android 應用程式清單也找不到後者。主程式 manifest scope `/` 涵蓋 quick scope `/quick-task/`，同源巢狀 PWA 會讓 Chrome 把內層入口視為已安裝的外層 App。使用者明確授權 ProJED、Firebase `projed-cc78d` 正式雙網址方案及必要 Supabase 登入回呼設定、驗證、部署；不強迫現有使用者重裝主程式。

實作：主程式仍由 `web.app` 提供；獨立 quick 安裝導引改走同一 Firebase Hosting 站點的 `firebaseapp.com/quick-task/`，快速入口的任務資料仍送同一 ProJED Supabase 專案，但另一 origin 需首次以同一 Google 帳號登入。舊 `web.app/quick-task/` 保持可記錄並提示尚未同步資料；主程式 manifest shortcut 仍留在主程式 scope。成功後「前往工作台」返回 `web.app`。不跨 origin 複製 token、IndexedDB 或未同步待辦。避免把 display-mode 當作 Android 已安裝證據。

Auth 變更限於 Supabase `knodlkxqpcqyrtgwpdst` 追加 `https://projed-cc78d.firebaseapp.com/quick-task/*` 回呼範圍；既有白名單保留。驗收：雙網址同版、quick manifest 與首屏可用、舊安裝頁轉往新網址、OAuth 回到新網址且 server owner 與主程式同帳號、實機 `chrome://webapks/` 及 Android 應用程式清單有兩筆獨立 App。前面幾項可自動驗證；Google 帳號選擇與原生安裝必須由 Android 實機確認，不以瀏覽器視窗冒充 PASS。架構與驗證見 [SPEC-122 DEV-131 修訂](specs/SPEC-122-mobile-zero-data-quick-task.md#dev-131-雙網址獨立安裝修訂2026-09-29)、[QA-DEV-131](qa/QA-DEV-131-dual-origin-quick-install.md)。

正式雙網址已由 clean source `afa758c35e907569f88e241e1fe72a231001e7bc` 發布為 release `20260929055645-fad159`。首次即時核對短暫遇到 `app-shell-meta.json` 雜湊不一致；同一不可變發布包的本地／遠端原始位元組後續一致，使用 `--verify-only` 重試後 54/54 provenance、一般 browser 與雙網址 feature smoke 均 PASS，沒有再部署。Supabase Auth 白名單讀回正確；OAuth 起點 302 不代表同帳號登入完成。狀態：`Production Deployed / Web Verified / Android Independent Install Pending`，實機兩筆 App 與真實同帳號任務仍須驗收。見 [REL-013](release/REL-013-DEV-131-DUAL-ORIGIN-20260929.md)。

2026-09-29 使用者回報獨立「快速建待辦」安裝成功；這是使用者實機結果，尚未提供 `chrome://webapks/` 與同帳號任務讀回證據，因此不改寫上述完整驗收狀態。

## DEV-132 自願換圖指引與系統通知歷史 - 2026-09-29

使用者確認雙 App 安裝成功後，選定自由選擇、一次重裝一個 App 的換圖方式，要求簡單乾淨的指引，並在「設定中心 → 系統通知」保留通知，避免提醒消失後找不到。此為 DEV-130 圖示更新交接的使用者介面補充，不修改 Chrome／Android 的系統安裝行為。

本地實作：設定中心新增「系統通知」分類與一則帶日期的換圖公告；公告於重新載入後仍可查看，清單列本身就是明細入口，點擊任一通知列會開啟共用彈窗，不增加專屬「查看更換方式」按鈕。彈窗外框統一負責日期、標題、關閉、Esc、背景點擊、焦點管理與捲動；通知只提供自己的明細內容。「安裝APP」分類初始只呈現主程式與快速建待辦兩個選擇，選定後才顯示對應安裝動作。換圖引導保留同步檢查、保存連結、只移除目標 App 並在 Chrome 重裝；主程式與快速入口的圖示及安裝連結同時分列，快速入口連結直達 `firebaseapp.com` 獨立 origin。系統通知採版本化、全裝置可讀的產品公告清單，不把會自動消失的操作 toast 當作歷史，也不虛構過去未儲存的提示；新增公告需隨後續產品更新加入清單。無資料庫、權限、登入或正式環境變更。

驗收：390×844 設定頁公告可見、重新載入仍可讀、操作後以彈窗呈現指引、兩組舊／新圖示可載入、「安裝APP」分類不出現換圖資訊，且沒有橫向溢出；快速入口連結在正式 origin 對應獨立網址，主程式連結不變。主程式未同步快記仍警示；獨立快速入口列明確提示需到該 App 內確認同步，避免跨網址不可見的資料被誤判為零。移位前的系統通知及安裝指引已通過 TypeScript、`build:test`、DEV-132 手機 browser、DEV-130 自願重裝 browser、DEV-034 static/browser、DEV-038 static/browser 與 DEV-131 origin 檢查。移位後 `tsc --noEmit`、DEV-034 static 23/23、targeted ESLint 0 errors（既有 effect warning 1）與 390×844 本機 headless Edge 實際操作 PASS：通知原位展開、主程式待同步 1 筆警示、快速入口跨網址警示、兩張圖載入、選項連結、「安裝APP」分類無換圖指引、無橫向溢出；截圖在 `output/playwright/dev-132/*-mobile-cdp.png`。狀態：`Local Implemented / Targeted QA PASS / Production Not Deployed`。

2026-09-29 圖示對照補充：所選 App 下方並排顯示舊版與新版圖示；主程式舊 J 使用 `public/icons/icon-vibrant-02-aqua-lime.png`，快速建待辦舊版依使用者提供的圖重建為紅底白標誌 `public/icons/projed-quick-task-icon-legacy-red.png`，兩者新版均指向目前各自 manifest 的 192px 品牌圖。切換 App 時同步切換對照素材，已隨通知移位完成 390×844 畫面驗收；部署狀態不變。

2026-09-29 通知文案重構：先交代網站圖示已更新、已安裝 App 可能仍顯示舊圖示，再說明保留舊圖不影響使用與自願更換；展開後依序選擇目標 App、看新舊對照、確認同步、在移除前保存該 App 連結、只移除所選 App 並用原帳號重裝。移除重複引言，將「保存安裝連結」按鈕移入對應步驟，避免先看到卸載指令才找到連結。`tsc --noEmit`、targeted ESLint、DEV-034 static 23/23 PASS；390×844 本機 Edge 核對兩個 App 的圖示、同步警示、連結與無橫向溢出 PASS，截圖 `output/playwright/dev-132/*-comms-cdp.png`。仍未正式部署。

2026-09-29 單頁統整：依使用者對兩個內容重複切換按鈕的回饋，移除主程式／快速入口頁籤，在同一通知內以兩列對照四張圖，並在共同三步引導中各列同步提醒與各自的保存連結按鈕。使用者仍只需重裝想換圖的那個 App；獨立快速入口的本機待辦不可跨 origin 查讀。`tsc --noEmit`、targeted ESLint、390×844／320×844 本機 Edge 手機畫面檢查通過：兩個安裝網址正確、四張圖可載入、零頁籤與零橫向溢出。截圖 `output/playwright/dev-132/guide-unified-390-*.png`。狀態仍為本地完成、未正式部署。

2026-09-29 重裝操作說明補充：將第三步拆成四個可跟做的動作：在 Android 應用程式設定只解除安裝所選 App、在 Chrome 新分頁開啟對應安裝連結、在 Chrome 選「安裝應用程式」並說明「建立捷徑」只是網頁捷徑、最後從 App 清單開啟並用原 Google 帳號登入。補充 Android 設定名稱可能因手機不同、找不到目標 App 時保留另一 App 並直接進入安裝。此次僅調整通知內操作文案，沒有新增測試或重新部署。

2026-09-29 安裝頁重構：依使用者要求與 #溝通思考、#設計思考，設定中心「安裝APP」初始畫面只顯示 `ProJED 主程式`與`快速建待辦`兩個可點選圖示；主程式選後提供裝置適用的安裝動作／步驟，快速入口選後提供獨立安裝連結及同帳號提醒。移除常駐作用範圍徽章、提示狀態面板及長篇快速入口說明，自動提示服務本身未改。相關規格更新見 [SPEC-034 8.6](specs/SPEC-034-fast-start-pwa-install-guidance.md#86-dev-132安裝app頁面簡化2026-09-29)、[SPEC-038 更新](specs/SPEC-038-settings-scope-consistency-and-risk-guardrails.md)與[SPEC-122/QA B24 更新](specs/SPEC-122-mobile-zero-data-quick-task.md)。新版畫面型別、靜態契約與建置已通過；瀏覽器操作尚未驗證，未部署。

同日後續需求：電腦版在主程式或獨立快速入口取得瀏覽器安裝事件時提供一鍵安裝；Android 手機版提供 Chrome 選單的兩步教學，仍容許可用的直接安裝按鈕；iPhone 維持 Safari 流程。兩個入口無事件時顯示可執行的手動方式，不偽裝成可強制安裝。

電腦本機畫面回饋：原條件式渲染讓未收到安裝事件的瀏覽器完全沒有按鈕。已改為主程式始終顯示「安裝 ProJED 主程式」；有事件時直接喚起瀏覽器安裝視窗，無事件時點擊後顯示 Chrome／Edge 安裝指引。快速建待辦在主程式顯示獨立安裝頁入口，該頁電腦版也始終顯示安裝按鈕並在無事件時提供相同回饋。跨網址安裝仍需在獨立頁完成，不將「前往頁面」冒充安裝成功。

## DEV-130 Android 主程式重裝失敗修復 - 2026-09-29

使用者已在 Android 設定解除安裝 ProJED 主程式，重新開啟正式站時，Chrome「安裝並建立捷徑」顯示「無法安裝這個應用程式」，僅提供「建立捷徑」。因此 REL-011 的選用重新安裝流程在此裝置 **FAIL**；不可把捷徑說成已安裝的 WebAPK。調查發現兩份正式 manifest 只有 1024×1024 圖示，缺少 Chromium 安裝建議的 192×192 與 512×512 `any` 尺寸。此為可修正的安裝相容性缺口，尚未證明是手機失敗的唯一原因。

修復範圍：由已定案的品牌圖產生主程式／快速入口各 192 與 512 PNG；兩份 manifest、主程式 shortcut、HTML、執行時 favicon 指向同版資產，保持各自 `id`／`start_url`／`scope` 與選用重裝規則。需驗證 PNG 真實尺寸、建置產物一致性、桌面 Chrome installability 診斷與正式 HTTPS readback；Android 原生 WebAPK 是否可安裝仍須使用者在同一手機重試，不以桌面診斷冒充實機 PASS。詳見 [SPEC-041](specs/SPEC-041-pwa-update-notification-cache-recovery.md#dev-130-android-重新安裝失敗修復2026-09-29) 與 [QA-DEV-130](qa/QA-DEV-130-pwa-identity-update-handoff.md)。

正式站已由 source `3e979358ceaf036bd629f5e16a1ecbae23eb9599` 發布 release `20260928161446-318ce1`；首次發布後核對遇到短暫 `app-shell-meta.json` 雜湊不一致，沿用同一發布包 `--verify-only` 重試後 54/54 provenance、一般 browser 與圖示專項 smoke PASS，未重複部署。結果見 [REL-012](release/REL-012-DEV-130-ANDROID-INSTALL-ICONS-20260929.md)。Android 實機安裝仍 Pending。

## DEV-130 自願重新安裝補充 - 2026-09-28

使用者更新決策：允許將「移除舊 App 後重新安裝」作為**自願選項**，不得自動解除安裝、強迫更新或反覆彈窗。主程式在 Android「設定中心 → 快速開啟」提供收合式引導，可選主程式／快速建待辦；快速入口在安裝說明頁提供自身的收合式引導。兩者均提醒先同步未完成的快速待辦與保存其他草稿，並提供保留安裝連結。舊 `appinstalled` localStorage 紀錄不得在解除安裝後誤判仍已安裝。網站不可保證既有 WebAPK 自動換圖；新安裝後桌面及 App 資訊的新圖示仍待 Android 實機確認。此補充取代下方「使用者不接受要求重新安裝」的歷史決策，不改寫當時驗證結果。

本機證據：`npx tsc --noEmit`、targeted ESLint、`npm run build:test`、`scripts/verify-dev-130-optional-reinstall.ts` 與 390×844 主程式／快速入口瀏覽器操作 PASS。正式站 release `20260928064049-735933` 的 50/50 provenance、通用 smoke 與 390×844 快速入口選用引導 PASS；Android 解除安裝／重裝後的系統圖示尚未列為 PASS。契約見 [SPEC-041](specs/SPEC-041-pwa-update-notification-cache-recovery.md#dev-130-自願重新安裝圖示契約2026-09-28)，案例見 [QA-DEV-130](qa/QA-DEV-130-pwa-identity-update-handoff.md)，正式發布見 [REL-011](release/REL-011-DEV-130-OPTIONAL-REINSTALL-20260928.md)。

## DEV-130 補正紀錄 - 2026-09-28

Android Chrome 實機 `chrome://webapks` 顯示更新 `Succeeded`，但 Android「應用程式資訊」仍顯示舊 J 圖示；既有 WebAPK 圖示更換驗收判定 **未通過**。REL-009 僅證明網頁指引已發布，不證明系統 App 圖示已換。本站不再顯示「更新桌面圖示」提醒，也不把一般 PWA 網站更新稱為系統圖示更新；新版圖示資產與 manifest 維持供新安裝及 Chrome 後續自有更新機制使用。使用者明確不接受要求既有使用者重新安裝，且暫不採原生 App／受管理捷徑；因此不承諾現有 WebAPK 圖示可由網站一鍵變更。驗證見 [QA-DEV-130](qa/QA-DEV-130-pwa-identity-update-handoff.md)。

網站補正已由 clean source `baeb2390cce3e1b0d854dd067528b01523800307` 發布至 Firebase Hosting 正式站 `projed-cc78d`，release ID `20260928034535-d4c2ec`。50/50 遠端檔案一致性、通用瀏覽器及 390×844 圖示專項檢查均 PASS；驗證腳本的兩項穩定性補正見後續 commit `a18f133`、`e066edd`，未重複部署。詳見 [REL-010](release/REL-010-DEV-130-ICON-GUIDANCE-20260928.md)。

## 總任務清單
<a id="dev-142-production-data-migration"></a>
- → DEV-142 [獨立交付點] [完成／正式搬遷、舊網址與草稿同步PASS] [P1] 正式資料一次搬遷與舊網址啟用新後端；所屬整合目標 DEV-139，完成不等待新網址、不重複計入父項。[SPEC-142](specs/SPEC-142-projed-production-data-migration.md)。 · 後續沿用同庫，禁止重搬。
- ✓ DEV-141 [交付點] [A01–A08 本機通過／手機主程式與快速待辦人工補驗通過／已發布 2026-11-19] [ProJED] [新版先通知，由使用者手動更新](#dev-141-manual-app-updates)
- ✓ DEV-140 [交付點] [已實作／本機瀏覽器驗收通過] [ProJED] [以 OKR 模式整合清單模式](#dev-140-okr-list-consolidation)
- ✓ DEV-139 [整合交付點] [已完成／Cloud Run新入口公開100%／舊網址與主Quick換址引導回歸PASS] [P1] ProJED 納入 Jenfu-Platform，保留 Vite · [規格](specs/SPEC-139-projed-jenfu-platform-onboarding.md)
<a id="dev-138-dev-133-guard-恢復分支整合與正式驗證後清理---2026-10-06"></a>
- ✓ DEV-138 [開發點] [已完成／正式發布、限定登入與 RPC 驗收及清理 PASS] [P1] [ProJED] DEV-133 guard 恢復、分支整合與正式驗證後清理 · [QA-DEV-138](qa/QA-DEV-138-branch-consolidation.md)

- ◇ DEV-137 [開發點] [RD／本機 QA PASS／正式部署、資產與合成 API 驗證 PASS／登入後 UI 與草稿流程使用者回報 PASS] [P1] [ProJED AI 整理] 任務路徑補正與失敗診斷
  - 摘要：以來源路徑補正可唯一識別的任務標題；失敗保留原稿並提供單一中文原因與執行追溯。
  - 父任務：DEV-012；相容 DEV-024／136。
  - 下一步：無待執行的 DEV-137 功能驗收；使用者已回報正式登入後 UI／草稿流程通過。DEV-083 receipt 未含專用 authenticated feature-smoke，故收據欄位仍為 `feature-pending`。
  - 證據：本文件 DEV-137；[QA-DEV-137](qa/QA-DEV-137-production-deployment.md)；SPEC-012 的 DEV-137 補記。
  - 計入交付：否。

- ◦ DEV-136 [開發點] [RD完成／本機 targeted QA PASS／正式 Hosting 已發布；登入後限定草稿 smoke PASS／完整驗收 pending] [P1] 既有會議草稿續接 AI 整理與校稿流程
  - 已存會議草稿回到完整四階段；有效 AI trace 重開後可續編與重跑，AI optional、草稿與發布分開；即時擷取控制仍只在 live meeting。
  - [SPEC-019 架構定案](specs/SPEC-019-record-type-and-meeting-workflow-layering.md#dev-136-架構定案既有會議草稿續接完整流程---2026-10-05)；[QA-DEV-136](qa/QA-DEV-136-meeting-draft-ai-continuation.md)。
<a id="dev-134pwa-載入失敗恢復與前版資產相容"></a>
<a id="更新操作優化提案架構定案2026-10-03"></a>
- ✓ DEV-134 [開發點] [完成] [P1] [第一批1～3已部署並驗收；手機更新成功] PWA 載入失敗恢復與前版資產相容 · [關聯規格](specs/SPEC-041-pwa-update-notification-cache-recovery.md) · [驗收](qa/QA-DEV-134-pwa-recovery-local-verification.md)

開發狀態見本索引。正式結果以各站發布收據為準。
- ✓ DEV-001 [交付點] [完成] [P2] [已交付] 四模式一致化緊湊 UI 系統 · [規格](specs/SPEC-001-unified-compact-ui-system.md)
- ✓ DEV-002 [交付點] [完成] [P1] [已交付] 會議紀錄與個人工作紀錄 MVP · [規格](specs/SPEC-002-whole-person-todo-platform.md)
- ✓ DEV-003 [開發點] [完成] [P2] [已交付] 紀錄內容 inline task tag · [規格](specs/SPEC-003-meeting-work-records-workflow.md)

- ↷ DEV-004 [交付點] [延後] [P3] [等待重啟] 全人個人與團隊待辦平台 MVP
  - 摘要：待使用者重新啟動的 whole-person 待辦平台 umbrella。
  - 阻塞 / 恢復條件：使用者重新確認產品範圍
  - 證據：`SPEC-002`
  - 計入交付：否
- ✓ DEV-005 [交付點] [完成] [P1] [已交付] 會議看板主畫面紀錄工作流 · [規格](specs/SPEC-005-meeting-board-primary-workflow.md)
- ✓ DEV-006 [交付點] [完成] [P1] [已交付] Gmail-like 會議紀錄輸入器 · [規格](specs/SPEC-006-gmail-like-record-editor.md)
- ✓ DEV-007 [交付點] [完成] [P1] [已交付] 會議中看板編輯與任務活動 · [規格](specs/SPEC-007-meeting-board-native-edit-activity-capture.md)
- ✓ DEV-008 [交付點] [完成／UI 後續退場] [P2] [Local-only / NOT RELEASED] 任務會議細節快速查找 · [規格](specs/SPEC-008-task-meeting-detail-lookup.md)
- ✓ DEV-009 [交付點] [完成] [P2] [已交付] 任務詳情會議快速補記 · [規格](specs/SPEC-009-meeting-task-detail-quick-note.md)
- ✓ DEV-010 [交付點] [完成] [P2] [已交付] 會議紀錄操作狀態溝通 · [規格](specs/SPEC-010-meeting-record-action-feedback.md)
- ✓ DEV-011 [交付點] [完成] [P1] [正式環境已交付] AI 任務導向會議紀錄統整 · [規格](specs/SPEC-011-ai-meeting-record-synthesis.md)

- ◇ DEV-012 [交付點] [驗證中] [P1] [Contract v2 本機 QA/QC 通過／正式環境待驗證] AI 會議紀錄自然語言品質
  - 摘要：使用者已確實執行 AI整理；重開後完成 `meeting-synthesis-v2` 握手、Edge/client 雙重品質閘門、執行追溯與 metadata persistence、AI／規則整理來源揭露、直接證據與 merge idempotency 修正。本機 verifier、TypeScript、真實瀏覽器 5/5 已通過；尚未部署或驗證 production v2。
  - 證據：`SPEC-012`、`QA-DEV-012`、`QC-DEV-011-012-production-ai-smoke` 的 2026-08-07 addendum、`CAPA-20260807-dev-012-ai-synthesis-verification-gap`
  - 下一關：同一 commit 部署 frontend + Edge，production UI/DB/Edge trace run ID 一致，並以同型失敗案例完成前後對照與連續整理驗證。
  - 計入交付：否
- ✓ DEV-013 [交付點] [完成] [P2] [已交付] 任務子樹複製 · [規格](specs/SPEC-013-task-tree-duplicate-context-menu.md)
- ✓ DEV-014 [開發點] [完成] [P3] [已交付] 會議紀錄階層編號
- ✓ DEV-015 [開發點] [完成] [P3] [已交付] 會議紀錄主線摘要品質
- ✓ DEV-016 [開發點] [完成] [P3] [已交付] 紀錄庫條列清單
- ✓ DEV-017 [開發點] [完成] [P3] [已交付] 紀錄側欄寬度調整
- ✓ DEV-018 [開發點] [完成] [P2] [已交付] 會議紀錄防呆流程重設計 · [規格](specs/SPEC-018-meeting-record-guardrail-workflow-redesign.md)
- ✓ DEV-019 [開發點] [完成] [P2] [已交付] 紀錄類型與會議流程層級 · [規格](specs/SPEC-019-record-type-and-meeting-workflow-layering.md)
- ✓ DEV-020 [交付點] [完成] [P1] [已交付] 紀錄重構與專案變化匯入 · [規格](specs/SPEC-020-record-workflow-redesign-with-project-change-import.md)
- ✓ DEV-021 [開發點] [完成] [P2] [已交付] 專案變化 AI整理保留 · [規格](specs/SPEC-021-project-change-ai-preserve.md)
- ✓ DEV-022 [開發點] [完成] [P2] [已交付] 專案變化單一紀錄整合 · [規格](specs/SPEC-022-project-change-single-record-integration.md)
- ✓ DEV-023 [開發點] [完成] [P2] [已交付] 專案變化匯入流程第一步 · [規格](specs/SPEC-023-record-project-change-import-workflow-step.md) · 證據：`SPEC-023`、`QA/QC-DEV-023`
- ✓ DEV-024 [開發點] [完成] [P1] [正式環境已驗證] AI 整理保留手寫內容 · [規格](specs/SPEC-024-ai-synthesis-preserve-human-draft.md)

- ◇ DEV-025 [交付點] [驗證中] [P1] [需受控 DB fixture] 受控跨工作區移動專案
  - 摘要：產品實作與 read-only preflight 已完成，尚待受控 mutating DB QC。
  - 下一步：在安全 fixture 執行 role / RLS / audit / consistency matrix
  - 阻塞 / 恢復條件：需 staging 或 production-safe test workspace
  - 證據：`SPEC-025`、`QA/QC-DEV-025`
  - 計入交付：是
- ✓ DEV-026 [交付點] [完成] [P2] [本機已驗證] Trello-like 看板分享 · [規格](specs/SPEC-026-trello-like-board-share-ui.md)
- ✓ DEV-027 [交付點] [完成] [P2] [本機已驗證] Xmind-like 心智圖模式 · [規格](specs/SPEC-027-xmind-like-mind-map-mode.md) · DEV-027B 心智圖插入順序（selection-first insert）

- ◇ DEV-028 [交付點] [驗證中] [P1] [本機 QC 通過 / 選取生命週期增補待人工補證] 四模式任務操作契約
  - 摘要：原跨模式任務操作一致性已完成；本輪依使用者回饋增補選取生命週期，詳情關閉、ESC、空白點擊與切換檢視後不得殘留選取框，心智圖清除後不得自動回選根節點。
  - 來源 ID：`USER-20260805-SELECTION-LIFECYCLE-CLEAR`
  - 下一步：若要上正式環境，另走 release gate；本輪未獲部署授權。
  - 阻塞 / 恢復條件：不得改變 click-to-details、拖曳／關聯線／會議紀錄選取模式；若後續再調整選取視覺，需維持 close、ESC、空白點擊與切換檢視後零殘留。
  - 證據：`SPEC-028`、`QA-DEV-028`（Selection Lifecycle Addendum）；DEV-028 static 45/45、browser 四模式 click-to-details + close／ESC selected count = 0 + mindmap blank/Escape 皆通過，console 0 errors、TypeScript、ESLint、test build、1440／390 viewport smoke 與截圖通過；1024／人工點擊仍依 QA 矩陣待補。
  - 計入交付：是
- ✓ DEV-029 [交付點] [完成] [P1] [本機已驗證] 手機 Pan-First 與 compact action rail · [規格](specs/SPEC-029-mobile-pan-first-touch-interactions.md)
- ✓ DEV-034 [交付點] [完成] [P2] [本機已驗證] App 快速啟動與加入主畫面 · [規格](specs/SPEC-034-fast-start-pwa-install-guidance.md)
- ✓ DEV-035 [交付點] [完成] [P1] [DB role QC 已通過] 工作區刪除持久化 · [規格](specs/SPEC-035-workspace-delete-persistence-fix.md) · QA/QC-DEV-035
- ✓ DEV-036 [交付點] [完成] [P1] [本機已驗證] Trello-like Workspace Governance · [規格](specs/SPEC-036-trello-like-workspace-governance.md) · QA/QC-DEV-036
- ✓ DEV-037 [交付點] [完成] [P1] [正式環境已交付] 行事曆訂閱來源範圍 · [規格](specs/SPEC-037-calendar-subscription-source-scope-clarity.md)
- ✓ DEV-038 [交付點] [完成] [P1] [正式環境已交付] 設定中心範圍一致性與防呆 · [規格](specs/SPEC-038-settings-scope-consistency-and-risk-guardrails.md)

- ◇ DEV-039 [交付點] [驗證中] [P1] [正式環境已交付 / authenticated two-device smoke待補] 全域任務工作台與任務過濾器
  - 2026-12-02 後續切片「所有任務過濾器保存」：已完成本機實作。移除載入時的選板寫回、改為分板儲存，並完成各帳號首次升級、跨分頁同步與儲存失敗重試；本機驗收及五組契約見 [SPEC-039 開發契約](specs/SPEC-039-task-filter-core-and-workbench-profiles.md#workbench-filter-persistence)。既有正式發布與 smoke 紀錄屬前期功能。
  - 同日正式發布：[PR #78](https://github.com/jedchang0308-jenfu/ProJED/pull/78) 已合併，Cloud Run revision `projed-prod-dev039-20261202-r2` 承接 100% 流量。正式 runtime 健康、新舊入口版本與資產及匿名瀏覽器檢查通過；正式登入態過濾器操作因 Edge 控制連線逾時尚未驗收。詳見 SPEC-039 本機開發結果與[發布收據](../output/release/dev039-20261202/result.json)。
  - 摘要：完成任務 filter core、跨看板工作台、row-root parity、跨看板 `所有任務排序`，並新增 Supabase 帳號歸屬的未歸位任務同步與本機一次性合併；Supabase migration 已套用 production，Firebase Hosting 已部署。
  - 下一步：使用者登入正式站後補同帳號桌機/手機新增、修改、刪除與移入已歸位的 authenticated two-device smoke；目前自動化環境沒有 production OAuth 測試帳號，因此不冒稱已完成。
  - 證據：`SPEC-039` Phase 2B、`QA/QC-DEV-039`、status-filter refresh static／browser QC；`20260715143000` 與 `20260810093403` migration history/readback、RLS table/policy/grant readback、TypeScript、lint、build、Level 2 artifact smoke、Firebase production deploy 與 Level 4 app-shell/artifact provenance smoke；release commit `963befe`，production bundle `assets/index-DiYPWj3V.js` / `assets/index-CwBhkroa.css`，並保留 `setNodes(activeBoardNodes)` 不得覆蓋工作台來源的回歸條件。
  - 計入交付：是
- ◇ DEV-040 [交付點] [驗證中] [P0] [remote Edge gate pending] 正式環境同型 BUG 風險硬化
  - 摘要：原始 BUG 已發布驗證，P0 bounded-failure addendum 尚待 remote Edge gate。
  - 下一步：依專項 release gate 處理 remote Edge / injection evidence
  - 證據：`SPEC-040`、`QA/QC-DEV-040`
  - 計入交付：是
- ✓ DEV-041 [交付點] [完成] [P1] [正式環境已交付] PWA 更新通知與快取恢復 · [規格](specs/SPEC-041-pwa-update-notification-cache-recovery.md)
- ✓ DEV-042 [交付點] [本機驗證完成] [P1] [共用 Inline 寬度與 Topbar 看板切換器已通過 / 尚未部署] 手機與桌機共用左側面板排列 · [規格](specs/SPEC-042-mobile-left-sidebar-offcanvas-collapse.md) · DEV-030 回歸
- ✓ DEV-044 [交付點] [完成] [P1] [safe scope 正式環境已交付] 上一步復原範圍擴充 · [規格](specs/SPEC-044-undo-recovery-scope-expansion.md) · QA/QC-DEV-044
- ✓ DEV-045 [交付點] [完成] [P1] [正式環境已交付 / Level 4通過] 行事曆訂閱逐看板篩選器 · [規格](specs/SPEC-045-calendar-subscription-filter-builder-preview.md) · 訂閱 v1相容

- ◇ DEV-046 [交付點] [驗證中] [P1] [人工真機 supplemental pending] 全任務表面拖曳一致化
  - 摘要：桌機 / 手機 whole-task drag 與把手退役已完成本機自動驗證。
  - 下一步：需要時補人工真機 supplemental；production release另行 gate
  - 證據：`SPEC-046`、`QA-DEV-046`
  - 計入交付：是
- ✓ DEV-047 [交付點] [完成] [P0] [Phase 1 本機開發與 QA/QC 完成 / 待批次發版] 看板備份套件 V2 與交易式匯入 · [規格](specs/SPEC-047-board-backup-package-transactional-import.md)
- ✓ DEV-048 [交付點] [完成] [P1] [TEST + production 已驗證 / Level 4通過] 多人主責與協作指派 · [規格](specs/SPEC-048-task-multi-person-assignment.md)

- ↷ DEV-051 [交付點] [延後] [P1] [已回復 main 基準] 看板跨父層拖拉停留鎖定
  - 摘要：DEV-051 新拖拉架構因反覆出現定位、預覽與抖動問題已撤出；目前看板拖拉
    回復 `main` 的既有行為，DEV-051 規格與 QA/QC 只保留歷史參考。
  - 來源 ID：`USER-20260716-kanban-cross-parent-drag-lock`
  - 父任務：DEV-046、DEV-029
  - 下一步：若再次啟動，先以 `main` 建立 characterization baseline，經使用者確認後
    才能重新導入跨父層鎖定；不得直接恢復已撤出的 DEV-051 模組。
  - 阻塞 / 恢復條件：需有可重現的分層拖拉案例、單一落點權威與真實操作通過標準。
  - 證據：runtime 與 DEV-029／046 基準檔已對齊 `main`；DEV-029 32/32 + browser、
    DEV-046 27/27 + browser、DEV-039 26/26 + browser、DEV-044 25/25 + browser、
    DEV-048、TypeScript 與 `build:test` 均通過。`SPEC-051`、`QA-DEV-051`、
    `QC-DEV-051` 均標記為歷史／已撤回。
  - 計入交付：是
- ✓ DEV-053 [交付點] [完成] [P1] [本機 QA True Operation Gate 已通過] 任務拖拉肌肉記憶一致化 · [規格](specs/SPEC-053-task-drag-muscle-memory-consistency.md) · DEV-051、DEV-052 舊鎖定不可恢復
- ✓ DEV-054 [交付點] [開發完成] [P1] [RD Development Complete / Local Automated PASS / 自用裝置驗收待確認] 手機任務拖拉定位精準度優化 · [規格](specs/SPEC-054-mobile-task-drag-precision.md)
- ✓ DEV-055 [交付點] [完成] [P1] [正式環境歷史已交付 / 2026-08-25 本機邊界修正未 Release] 電腦版任務拖拉落點清晰化與跨階層定位升級 · [規格](specs/SPEC-055-desktop-task-drag-target-clarity.md) · [驗收](qa/QA-DEV-055-desktop-task-drag-target-clarity.md)
- ✓ DEV-056 [交付點] [完成] [P0] [正式環境已交付 / Level 4 通過] 正式環境手機長按完整選單誤開修正 · `USER-20260718-`
- ✓ DEV-057 [交付點] [完成] [P1] [正式環境已交付 / Level 4 通過] 任務詳情明確儲存與桌面游標預選框 · `USER-20260718-`
- ✓ DEV-058 [開發點] [完成] [P2] [正式環境已交付 / Level 4 通過] 跨裝置拖曳原地文字欄位藍色回饋 · [規格](specs/SPEC-058-desktop-drag-origin-insertion-feedback.md) · [驗收](qa/QA-DEV-058-desktop-drag-origin-insertion-feedback.md)
- ✓ DEV-059 [開發點] [完成] [P2] [正式環境已交付 / Level 4 通過] 看板階層統計徽章精簡 · `USER-20260803-`
  - 下一步：既有 DEV 已交付正式環境；本輪進度條與框線精簡目前僅完成本機實作與 QC，尚未部署。後續若調整卡片 metadata，需重跑 DEV-028 與登入後視覺抽查。
- ✓ DEV-060 [開發點] [完成] [P2] [到期日單值本機 QC 通過 / 尚未部署] 看板任務日期僅顯示到期日 · `USER-20260803-`
- ✓ DEV-061 [開發點] [完成] [P2] [堆疊貼紙本機 QC 通過 / 尚未部署] 看板標籤堆疊式尾標貼紙 · `USER-20260804-`
- ✓ DEV-062 [開發點] [完成] [P1] [本機 QC 通過 / 尚未部署] 任務狀態精簡與截止日衍生逾期 · [規格](specs/SPEC-062-simplified-task-status-and-derived-overdue.md)
- ✓ DEV-063 [交付點] [完成] [P1] [本機 QC 通過 / 尚未部署] 看板 L2／L3+ 視覺層級強化 · `USER-20260804-KANBAN-L2-L3-HIERARCHY-VISUAL`
- ✓ DEV-064 [交付點] [完成] [P1] [本機 QC 通過 / 尚未部署] 全系統品牌藍統一 · [規格](specs/SPEC-064-brand-blue-unification.md)

- ◇ DEV-066 [交付點] [驗證中] [P1] [Rework 4 Implemented / Local Simulated QC PASS / Physical Device Pending / 未 Release] 任務備註語意富文字與 AI 可讀內容
  - 摘要：移除手機唯讀＋純文字追加分流，所有 viewport 統一使用既有 Lexical 任務備註編輯器；只保留 RWD 差異，canonical rich state、plain compatibility alias 與 AI 安全投影不變。
  - 來源 ID：`USER-20260812-TASK-NOTE-RICH-TEXT-AI-READABLE`、`USER-20260820-DEV066-UNIFIED-MOBILE-TASK-NOTE-EDITOR`
  - 父任務：DEV-006、DEV-008、DEV-057
  - 下一步：以 iOS Safari／Android Chrome 實機完成觸控選字、中文 IME、貼上、soft keyboard、保存與重開 gate；若要正式交付，另走 release gate。
  - 阻塞 / 恢復條件：不得新增第二套手機 editor、改變資料／API／權限／格式 allowlist／會議紀錄 editor，或以手機純文字全文覆寫 canonical rich state；命中任一項即停止並回 PM。
  - 證據：`SPEC-066`、`ADR-042`、`QA-DEV-066`、`QC-DEV-066`；static、TypeScript、targeted ESLint、test build、DEV-066 1440／1024／390／320／landscape browser、DEV-033／050 regressions與 rendered screenshots 通過。舊 mobile zero-editor／append PASS 只保留為歷史證據。
  - 計入交付：是（RD 已實作；完整 mobile physical gate 尚未完成）
- ● DEV-067 [交付點] [已完成] [P1] [QC PASS / 未 Release] 看板任務拖曳升級為 L1 列表 · [規格](specs/SPEC-067-kanban-l1-drag-promotion.md)

- ◐ DEV-068 [交付點] [執行中] [P1] [Targeted Browser 40/40 PASS / Physical Mobile 未充分驗證 / 未 Release] 任務完整預選範圍停留移入子任務
  - 摘要：把「移到指定任務底下」改成跨 L1／L2／L3+ 一致的完整 hover-scope 落點；前 1 秒保留既有同階／lane 操作，滿 1,000ms 後插入線固定對齊放開後最終階層的同層標題起點。L2／L3+ 標題固定在條件式控制項之前；空層級以相同版面 token 提供 title anchor。Candidate standard `after` marker 在展開任務時固定使用完整 task scope bottom，不得出現在 L2 標題正下方。
  - 來源 ID：`USER-20260815-TASK-TITLE-CENTER-CHILD-DROP`
  - 父任務：DEV-053、DEV-054、DEV-055、DEV-058、DEV-065、DEV-067
  - 下一步：接入 AI 可控 iPhone Safari 與 Android Chrome 完成 physical precision gate。若要交付正式環境，另走 release gate。
  - 阻塞 / 恢復條件：本輪不含部署或 release。缺 iPhone Safari／Android Chrome AI 可控實機時，只能標記 browser gate 通過，不得宣稱完整 physical mobile sign-off。
  - 證據：歷史基線與 QC 證據保留。2026-08-25 Rework 15～16 已證實完整 scope boundary。2026-09-16 DEV-068 static 101/101、browser 完整矩陣 40/40（含 7 種 desktop cancel、invalid cycle、viewport 與 mobile trials）、console／HTTP／visible error=0；未部署、未 release。Physical iPhone／Android gate 仍待執行。
  - 計入交付：是
- ◐ DEV-069 [交付點] [RD Implemented / Local QA-QC PASS / Provider Smoke Pending / 未 Release] [P1] 會議草稿 F5 復原與低成本雲端備份
  - 2026-09-08 corrective amendment：修正啟動時自動進入會議紀錄的行為；有效 local snapshot 僅顯示恢復提示，使用者明確按「恢復」後才進入 meeting mode，關閉提示不刪除草稿。沿用既有 snapshot schema、scope、TTL 與保存契約。
  - 摘要：桌機／筆電會議紀錄採本機即時復原與低頻雲端 checkpoint，避免 F5 丟失並限制寫入、重試與 RAG 成本；手機版不開放會議紀錄功能。
  - 來源 ID：`USER-20260817-MEETING-DRAFT-RECOVERY-COST-CONTROL`
  - 父任務：DEV-002、DEV-005、DEV-010、DEV-020
  - 下一步：補 Supabase／Firestore 真實 provider smoke 與 QA-069-014～020、QA-069-023；本輪不含 deploy／release。
  - 阻塞 / 恢復條件：不得以每次按鍵呼叫完整 `saveDraft()`；若需要 migration、server 全域硬限流、多端 merge 或開放手機功能，停止並 Human Re-entry。
  - 證據：`SPEC-069`、`QA-DEV-069`、`QC-DEV-069`、DEV-069 static/browser verifier、DEV-007/008/009/010/020 regression、TypeScript、build、1440/1024/390 screenshots。
  - 計入交付：是
- ✓ DEV-070 [開發點] [完成] [P1] [RD Implemented / QC Functional PASS / Release Gate Blocked] 跨模式互動策略核心與差異治理 · [規格](specs/SPEC-070-cross-mode-interaction-policy-kernel.md)
- ✓ DEV-071 [開發點] [完成] [P1] [RD Implemented / Local QA-QC PASS / 未 Release] 心智圖選取與明細入口差異 · `USER-20260818-MINDMAP-SELECTION-DETAILS`
- ✓ DEV-072 [開發點] [完成] [P1] [RD Implemented / Local QA-QC PASS / 未 Release] 共用彈窗按鈕鍵盤導航 · [規格](specs/SPEC-072-global-dialog-keyboard-navigation.md)
- ✓ DEV-073 [開發點] [完成] [P1] [RD Implemented / Local QA-QC PASS / Published / Feature Smoke Pending] 心智圖 XMind 式快速命名 · [規格](specs/SPEC-073-task-title-edit-defaults.md)
- ✓ DEV-074 [開發點] [完成] [P1] [RD Implemented / QA-QC PASS / 未 Release] 心智圖單一 Scene 座標系重構 · [規格](specs/SPEC-074-mindmap-single-scene-coordinate-system.md)
- ✓ DEV-075 [開發點] [完成] [P1] [RD Implemented / QA-QC PASS / 未 Release] 心智圖方向鍵快速巡覽效能 · [規格](specs/SPEC-075-mindmap-keyboard-navigation-performance.md)
- × DEV-076 [開發點] [跳過] [P1] [已撤回] 心智圖左鍵抓取畫布平移 · [規格](specs/SPEC-076-mindmap-left-mouse-canvas-pan.md)
- ✓ DEV-077 [開發點] [完成／契約誤讀已由 DEV-085 更正] [P2] [歷史實作；未 Release] 心智圖關係線多餘中央導引線清理 · [規格](specs/SPEC-077-mindmap-relationship-redline-cleanup.md)
- ✓ DEV-078 [開發點] [完成] [P2] [RD Implemented / QA-QC PASS / 未 Release] 心智圖工具列新增入口與快捷提示清理 · [規格](specs/SPEC-078-mindmap-toolbar-cleanup.md)
- ✓ DEV-079 [開發點] [完成] [P1] [RD Implemented / QA-QC PASS / 未 Release] 心智圖右鍵選單建立關聯線 · [規格](specs/SPEC-079-mindmap-context-menu-create-relationship.md)
<a id="projed-independent-local-1040"></a>
- ✓ DEV-080 [開發點] [完成] [P1] [RD Implemented / QA-QC PASS / 未 Release] 固定地端測試入口改用 localhost:4000 · `USER-20260820-CANONICAL-LOCALHOST-4000`

- ◐ DEV-081 [交付點] [進行中] [P1] [Implemented / Automated UI PASS（9 cases）/ Physical Mobile Pending / 未 Release] 手機看板 A／B 2～3 倍閱讀尺寸與雙指切換
  - 摘要：保留手機看板現行 A 緊湊模式，新增 B 放大閱讀模式；B 的主要文字與幾何相對 A 必須為 2.0～3.0 倍（預設 2.5 倍），以看板內 pinch-out／pinch-in 或可見控制切換。
  - 來源 ID：`USER-20260820-MOBILE-KANBAN-DUAL-SCALE-PINCH`
  - 父任務：DEV-001、DEV-029；DEV-054 為 mobile drag regression authority。
  - 下一步：QA／QC 依 `QA-DEV-081` 補完 20-case matrix、DEV-029／054 regression 與 iPhone Safari／Android Chrome physical gate；本輪不宣告 release。
  - 阻塞 / 恢復條件：若 B 低於 2 倍、pinch 與 pan／tap／long-press／drag 雙 owner、需禁用全頁原生 zoom、需改資料／API／權限，或只能靠直接 store／API mutation 通過，停止並回 PM／RD。
  - 證據：`SPEC-081`（Implemented / Automated UI PASS）、`QA-DEV-081`（21 項 FMEA；9-case browser smoke PASS；完整 matrix／實機 Not Run）、`output/playwright/dev-081-mobile-kanban-dual-scale-pinch/result.json`。
  - 計入交付：是（RD implemented；完整 mobile QA 尚未完成）
- ◇ DEV-082 [交付點] [驗證中] [P1] [Remote Gate Pending] 看板多人即時同步
  - 摘要：補齊 Supabase Realtime publication、訂閱競態關閉、事件合併與標籤／成員同步，讓同一看板的其他已授權使用者自動收到更新。
  - 來源 ID：`USER-20260820-BOARD-REALTIME-COLLABORATION`
  - 父任務：DEV-026、DEV-036
  - 下一步：release lane 先在 ProJED-TEST 套用 migration 並以兩個授權帳號完成新增／改名／拖曳／封存／標籤／依賴的雙瀏覽器 smoke；通過後才可套用 production migration 與部署。
  - 阻塞 / 恢復條件：本輪未授權遠端 migration 或 deploy；沒有 authenticated two-user fixture，不宣稱正式環境即時同步已啟用。
  - 證據：`SPEC-082`、`scripts/verify-dev-082-board-realtime-sync.ts` PASS、TypeScript、targeted ESLint、`build:test`、DEV-081 rendered browser 9/9 PASS（console／page／network errors=0）、`git diff --check`。
  - 計入交付：是（本地實作完成；Remote Gate Pending）
- ◇ DEV-083 [交付點] [驗證中] [P0] [風險分級已實作／本機驗證通過] 正式發版環境隔離與 artifact 完整性閘門
  - 摘要：以 production env隔離、sealed artifact與單一正式發版入口，阻止測試Supabase／localhost設定再次進入production。
  - 來源 ID：`USER-20260821-PRODUCTION-OAUTH-LOCALHOST-INCIDENT`
  - 下一步：後續明確部署任務依風險選 direct 或保護三 phase，補該次 canonical／功能證據；本輪不部署。
  - 阻塞 / 恢復條件：若 canonical smoke、artifact identity或OAuth回歸失敗，回滾至Firebase version `93c2a80ddc1a798e`；DEV-081實機與DEV-082 production remote gate仍由各自DEV管理。
  - 證據：release `20260821144058-509110`、commit `4ee8bf8`、candidate version `880dfc3bbbc5d8b3`、live version `ca48cc7d514432d8`、39/39 remote hash、OAuth與authenticated smoke PASS。
    2026-09-21 風險分級修訂：RD 本機 gate 61/61、edge-key regression、targeted ESLint／Node syntax／whitespace PASS；真實 direct 雲端驗證未執行。
  - 計入交付：是（P0＋P1已發布；PAT strict gate依使用者FMEA例外不宣稱PASS）
- ✓ DEV-084 [開發點] [完成] [P1] [RD Implemented / QA-QC PASS / 未 Release] 非主按鍵不得觸發主按鍵互動 · [規格](specs/SPEC-084-primary-pointer-button-isolation.md)
- ✓ DEV-085 [開發點] [完成] [P1] [RD Implemented / QA-QC PASS / 未 Release] 心智圖關聯線方向搖桿、端點外側定位與 DEV-077 意圖更正 · [規格](specs/SPEC-085-mindmap-relationship-direction-joysticks.md)
- ✓ DEV-086 [開發點] [完成] [P1] [RD Implemented / QA-QC PASS / 未 Release] 全域工作台子樹暫存與跨看板搬移 · [規格](specs/SPEC-086-task-workbench-subtree-staging.md)
- ✓ DEV-087 [開發點] [完成] [P1] [RD Implemented / QA-QC PASS / 未 Release] 跨模式任務階層縮排一致化 · `USER-20260825-CROSS-VIEW-HIERARCHY-INDENT`
- ✓ DEV-088 [交付點] [完成] [P1] [RD Implemented / QA-QC PASS / 未 Release] 任務完成、封存與永久刪除生命週期 · [規格](specs/SPEC-088-task-lifecycle-complete-archive-delete.md)

- ◐ DEV-089 [開發點] [執行中] [P0] [Production Reopen / Rework 1 RD Implementation Ready / Stop-Ship] 全域工作台權威任務搬移交易
  - 摘要：production 證實「未歸位→看板」在 RPC 前被混合 ownership batch 拒絕；重構為共用 `MoveTaskSubtreeCommand v2`，由 server 依完整 PlacementScope 鎖定目的 siblings 並回傳 canonical order，失敗保留完整來源子樹。
  - 來源 ID：`USER-20260825-TASK-PLACEMENT-MOBILE-DIVERGENCE`、`USER-20260825-CAPA-COMPLETE`、`USER-20260826-UNPLACED-TO-BOARD-SCOPE-LEAK`、`USER-20260826-RD-ARCHITECTURE-REVIEW`。
  - 父任務：DEV-086、DEV-039；CAPA：`CAPA-20260825-01`。
  - 下一步：RD 依 SPEC-089 Rework 1 完成 WP1-WP6；QA 執行 scope property、DB01-DB04、桌機／手機雙向與 Level 3；完成前禁止 production release。
  - Spec Impact：`Compatible corrective amendment + Intentional replacement`；保留 v1 transaction invariants，但以 v2 intent command 取代跨 ownership generic node batch／client sibling order。
  - 證據：production toast、browser boundary error、operation ledger=0、canonical來源保留與 parent-only root bucket code trace；2026-08-25 Local／TEST／單向 Level 3 只列歷史基線，不再構成現行 PASS。
  - 計入交付：否（Rework 未實作、QA/QC 未通過、production stop-ship）
- ✓ DEV-090 [交付點] [P1] [RD Implemented / Local QA-QC PASS / Not Released / Release Gate Required] 預設全顯示與帳號看板篩選一致性 · `USER-20260826-FILTER-DEFAULT-SHOW-ALL` · [關聯規格](specs/SPEC-039-task-filter-core-and-workbench-profiles.md)
- ✓ DEV-091 [開發點] [完成] [P1] [Local QA-QC PASS / 未 Release] 工作台上下區域高度調整與帳號偏好 · `USER-20260827-TASK-WORKBENCH-Y-SPLIT` · [關聯規格](specs/SPEC-039-task-filter-core-and-workbench-profiles.md)
- ✓ DEV-092 [開發點] [完成] [P2] [Local QA-QC PASS / 未 Release] 會議紀錄側欄資訊精簡 · `USER-20260827-RECORD-SIDEBAR-QUIETNESS` · [關聯規格](specs/SPEC-020-record-workflow-redesign-with-project-change-import.md)
- ⊘ DEV-093 [交付點] [已撤銷] [P1] [Removed by DEV-104 / Never Released] 收藏任務與子任務資產化

- ◐ DEV-094 [開發點] [開發中] [P1] [RD Implementation In Progress / Human Confirmed / static＋pure＋browser smoke PASS / QA・QC NOT RUN / 未 Release] 免匯入直接會議速記
  - 摘要：新會議直接聚焦內容；`速記` 只聚焦；`帶入上次會議後變更` 依上次已發布成功截止點
    至本次點擊時間一鍵加入 delta。首次回溯七天，另提供可覆寫下次截止點的低頻自訂日期；
    會議內容下方保留 `存草稿`；`發布` 只由會議 workflow 提供。
  - 來源 ID：`USER-20260828-MEETING-DIRECT-NOTE-WITHOUT-IMPORT`、response annotation 1。
  - 父任務：DEV-020；相容 DEV-018、DEV-019、DEV-023、DEV-069、DEV-092。
  - 下一步：補齊 QA-DEV-094 TC-094-001～020 與 ROT-094-001～008 的完整 evidence，再交獨立 QA/QC；不直接進 release。
  - Spec Impact：`Compatible corrective addendum + intentional meeting-import interaction replacement`；落實既有「匯入 optional、可直接速記」契約，並取代 meeting 固定日期／必經設定互動；work-log 匯入維持。
  - 證據：`src/utils/meetingProjectChangeImport.ts`、`MeetingProjectChangeImportControl.tsx`、store focus／atomic import／publish projection、local-test／Supabase exclusive boundary、`scripts/verify-dev-094-meeting-direct-note.mjs` 13 checks、`scripts/verify-dev-094-meeting-direct-note.pure.ts` 7 checks、`output/qa/dev-094/result.json`、`output/qa/dev-094/pure-result.json`、1440×900 browser smoke 截圖／artifact `output/playwright/dev-094/desktop-no-import.png`／`result.json`、390×844 negative `mobile-meeting-negative.png`、TypeScript、targeted ESLint、`npm.cmd run build:test`、DEV-020／023／092 static regressions；完整 QA/QC、Firebase negative與 release 仍未完成。
  - 計入交付：是（implementation smoke 完成；完整 QA／QC 未完成，對完成率貢獻仍為 0）
- ◇ DEV-095 [交付點] [驗證中] [P1] [Local Interaction Parity QA-QC PASS / Supabase TEST 未執行 / 未 Release] 任務追蹤副本與跨看板多重投影
  - 摘要：任務保留單一 canonical 身分與主要父任務；追蹤副本除外層虛線與 placement command route 外，必須與正本共用相同 surface view、點擊／右鍵 interaction、pointer／keyboard／mobile DnD 與 recursive 子任務 tree。
  - 來源 ID：`USER-20260828-TASK-TRACKING-COPY-MULTI-BOARD-PROJECTION`
  - 相容任務：DEV-036、DEV-039、DEV-044、DEV-086、DEV-088、DEV-089。
  - 下一步：本地interaction parity已完成；待release授權後先對齊remote migration history、受控套用Supabase TEST schema並執行T01～T09兩使用者RLS／Realtime readback，再進deployment/release gate。
  - 阻塞 / 恢復條件：目前 TEST read-only preflight 已驗證 authentication／scope，但 capability RPC、`wbs_item_placements` 與 projection RPC 尚未存在；另 `supabase db push --dry-run --linked` 因 `LegacyDbPushMissingLocalError` 拒絕（remote 有 3 筆 local 缺少的 migration，DEV-093／DEV-095 等 local migration 尚未出現在 remote），未寫入任何遠端資料。待 migration history reconciliation、受控 migration 套用且 read-only readiness probe 通過後，才可恢復 T01～T09 與 release gate。
  - 進度：已移除`TrackingReferenceItem`，primary／tracking共用`TaskSurfaceFrame`、`useTaskPlacementController`、`TaskPlacementTree`與相同List／Kanban／Checklist renderer。S07～S10 4/4、B17～B24 8/8、獨立QC-IP01～08 8/8、cross-mode 12/12、backup 4/4、TypeScript、targeted ESLint 0 error與build均PASS；最新證據含390／320 short-tap／scroll negative、long-press commit、兩層subtree、capability revoke、stale revision及provider fault。
  - Spec Impact：`Compatible product extension + Intentional data-model expansion + Intentional interaction-contract replacement`；
    保留 DEV-089 單一 canonical ownership，但實作時必須拆開 task identity 與
    placement identity，不得複製任務列或以 `parentIds[]` 代替。
  - 證據：current `output/qa/dev-095/interaction-parity-source-result.json`、`output/playwright/dev-095/interaction-parity-result.json`、三張1440／390／320 PNG及`output/qc/dev-095/interaction-parity-qc-result.json`；historical model／DB／B01～B16另保留。Supabase TEST／migration history與release阻塞維持原紀錄。
  - 計入交付：是（本地interaction slice已完成；整體交付仍待Supabase TEST與release gate，不標為完成）
- ✓ DEV-096 [交付點] [完成] [P0] [RD Implemented / Local QA-QC PASS / 未 Release] PWA 更新交易收斂與提示精簡 · `USER-20260830-PWA-UPDATE-REPEATED-PROMPT-AND-COMPACT-UI`

- ◐ DEV-097 [交付點] [驗證中] [P1] [RD Implemented / Local Automated QA + Independent QC PASS / Physical Device Supplemental Not Verified / 未 Release] PWA 安全重新載入協調
  - 摘要：把更新機制從「請使用者同意取得新版」改為只在可能中斷工作時協調 reload；
    safe client 於自然邊界靜默收斂，dirty／unsafe client 才顯示最小提示。
  - 來源 ID：`USER-20260831-PWA-SAFE-RELOAD-DESIGN-CRITIQUE`
  - 父任務：DEV-041；建立於 DEV-096 的版本真值與單次 activation transaction，架構決策見 ADR-047。
  - 下一步：DEV-054自用裝置確認不再是前置；依DEV-097自身dirty owner／cancel／flush、資料保留與更新恢復證據判定。若需正式上線，另走deployment/release gate。
  - 證據：`ADR-047`、`SPEC-041` DEV-097 addendum、`QA-DEV-097`、`QC-DEV-097`；static 23/23、真實九-owner／dual-tab／flush-cancel-failure readback browser、real-SW A→B→C two-tab convergence、DEV-028／034／041／045／047／054／069／092／095／RAG regressions、TypeScript、32-file ESLint 0 errors、`build:test`與`git diff --check` PASS。
  - 計入交付：是（原交付點保留；local automated QA／independent QC為歷史已驗範圍，正式release仍未執行，不因解除DEV-054連動直接增加完成率）
- ◐ DEV-098 [交付點] [驗證中] [P1] [RD Implemented / Core Local QA-QC PASS / Adjacent Regression Audit PASS / Persistence Re-development Gate Pending / 未 Release] 任務明細子任務管理區
  - 摘要：在任務明細底部加入預設展開、可收合的子任務樹，與看板 L3+ 共用任務列、
    interaction controller 與 placement commit；支援編輯入口、明細導航、右鍵及桌機／手機／鍵盤拖曳。
  - 來源 ID：`USER-20260901-TASK-DETAIL-SUBTASK-SURFACE`
  - 父任務：DEV-028、DEV-046、DEV-070；相容 DEV-053、DEV-089、DEV-095。
  - 執行文件：`SPEC-098-task-detail-subtask-management.md`、`QA-DEV-098-task-detail-subtask-management.md`。
  - 下一步：任務儲存可靠性必須依 DEV-099 的最小 capsule 從目前程式重新設計與驗證；既有 DEV-098 callback-only evidence 不作 persistence release authority。實機 supplemental 與 release 另走對應 gate。
  - 證據：`SPEC-098`、`QA-DEV-098`、`QC-DEV-098`；`verify:dev-098-task-detail-subtasks` 22/22、pure P01～P10 10/10、DEV-098 browser B01～B16 16/16、diagnostics 0；獨立 QC-098-01～10 10/10；`npx tsc --noEmit`、`build:test`；DEV-046 static/browser 32/32＋5/5、DEV-053 31/31＋10/10、DEV-055 34/34＋18/18、DEV-095 4/4；完整 disposition 見 `output/qa/dev-098/adjacent-audit-final-20260902.json`，基線摘要見 `output/qa/dev-098/baseline-audit.json`，QC artifact 見 `output/qc/dev-098/task-detail-subtasks-qc-result.json`。
  - 計入交付：是（local implementation、核心 QA/QC 與指定相鄰 regression 已完成；儲存可靠性重開發、實機 supplemental 與 release gate 未完成，完成率仍依專案規則處理）
- ↷ DEV-099 [交付點] [延後] [P1] [舊實作已放棄 / Brief Ready / 重新開發需另行授權 / 禁止發版] 任務儲存可靠性重新設計
  - 摘要：舊候選實作、整合方式及驗證證據已依使用者決策全部放棄；未來只從目前分支與當時正式環境重新盤點，不沿用舊程式或舊設計。
  - 來源 ID：`USER-20260910-CLEAN-REDEVELOP`
  - 父任務：相容 DEV-057、DEV-097、DEV-098。
  - 下一步：只有使用者重新啟動時，才依目前程式與正式環境建立全新的 RD contract、實作及 QA/QC。
  - 阻塞 / 恢復條件：重新開發完成前，不得把目前分支視為此問題的 release-ready source；不得以已放棄的實作或證據作為驗收依據。
  - 證據：本索引的最小重開發驗收契約；無舊分支、commit、worktree 或測試 artifact 依賴。
  - 計入交付：是（延後，完成率貢獻 0）
- ↷ DEV-100 [交付點] [待排] [P1] [Future Phase Captured / Lane 3 / Not Requested] 一般任務建立重試冪等
  - 摘要：為一般任務create建立可證明的operation identity與冪等replay，避免使用者在狀態未知下合理重試時產生第二筆資料。
  - 來源 ID：`USER-20260902-TASK-CREATE-RETRY-DUPLICATE`；使用者已確認第二筆「大陸PCT」是其重試產物。
  - 下一步：重啟時先確認同一次操作的key lifetime、跨分頁與response-lost語意，再建立Lane 3 SPEC／QA與DB方案；不得以title／parent／時間窗猜測重複。
  - 阻塞 / 恢復條件：需PM／使用者另行啟動實作，並核准schema／RPC／migration與TEST rehearsal邊界。
  - 證據：使用者回報；尚無 implementation 或 QA evidence。
  - 計入交付：是（future phase，完成率貢獻0）
- ↷ DEV-101 [交付點] [待排] [P1] [Future Phase Captured / Lane 3 / Independent Closure] 任務排序整數契約
  - 摘要：修正前端可產生fractional order、DB `bigint`拒絕`8.5`的已確認系統缺陷；與永久saving事故保持獨立因果與closure。
  - 來源 ID：`PRODUCTION-POSTGRES-20260902-ORDER-BIGINT-EVIDENCE`。
  - 下一步：重啟時盤點全部order writers並決定bigint-compatible integer canonical order或經核准的numeric migration；目前建議integer方案。
  - 阻塞 / 恢復條件：需RD lead／DB owner完成資料契約決策與Lane 3 migration impact、backup／rollback review。
  - 證據：production Postgres 2026-09-02 09:11:13 記錄；事故 operation linkage 未確認，尚無 implementation 或 QA evidence。
  - 計入交付：是（future phase，完成率貢獻0）
- ☑ DEV-102 [交付點] [已實作] [P1] [Implemented / Local Automated QA-QC Passed / Tech Lead Reviewed R3 + UI Follow-up / Human Confirmed / Local-only / 未 Release] 心智圖矩形圈選、多選右鍵與剪貼操作 · [規格](specs/SPEC-102-mindmap-marquee-multiselect-clipboard.md)
- ⊘ DEV-103 [交付點] [已撤銷] [P1] [Removed by DEV-104 / Never Released] 工作區收藏任務系統看板
- ✓ DEV-104 [開發點] [完成] [P1] [Implemented / Local QA-QC Passed / Never Released] 完整移除收藏任務功能 · [規格](specs/SPEC-104-task-collection-feature-removal.md)

- ○ DEV-105 [交付點] [待排] [P1] [Brief Ready / Human Confirmed] 會議任務討論時間預約
  - 摘要：主持人在會議模式從任務右鍵選單填入單一預約數字；有值時在任務截止日後、展開按鈕前顯示純數字標記，沒有值時不顯示。
  - 來源 ID：`USER-20260904-MEETING-TASK-RESERVATION-NUMBER`
  - 父任務：DEV-005
  - 相容任務：DEV-007、DEV-070
  - 下一步：使用者要求開始實作時，將同一 DEV 補到 `RD Contract Ready`，確認主持人身分來源、會議範圍資料生命週期與持久化邊界後交 RD 評估。
  - 阻塞 / 恢復條件：目前無 Brief blocker；未達 `RD Contract Ready` 前不得直接修改產品程式或資料結構。
  - 證據：本文件 `DEV-105` 詳細段落；使用者於 2026-09-04 確認 UI、權限與排除範圍。
  - 計入交付：是（Brief 階段，完成率貢獻 0）
- ✓ DEV-106 [交付點] [完成] [P1] [Phase 0 Implemented / QA-QC PASS / Phase 1 Contract Ready / NOT RELEASED] 會議安全草稿、結束與待整理生命週期 · [規格](specs/SPEC-106-meeting-safe-draft-lifecycle.md)
- ✓ DEV-107 [開發點] [完成] [P1] [Implemented / Targeted QA-QC PASS / Local-only / NOT RELEASED] 會議草稿側欄模式與排版收斂
- ✓ DEV-108 [交付點] [完成] [P1] [Implemented / QA-QC PASS / Local-only / NOT RELEASED] 任務明細會議補記持續呈現 · [規格](specs/SPEC-108-task-detail-meeting-note-persistent-list.md) · [原本機驗收範圍](https://github.com/jedchang0308-jenfu/ProJED/blob/f86d394c79e569bd30422c17ba18569d528c7f9b/ai-doc/dev_task.md#L4670-L4872)

- ◐ DEV-109 [開發點] [開發中] [P1] [Implemented Candidate / QA-QC Pending / NOT RELEASED] 會議期間看板變更即時記錄與 AI 整理修復
  - 摘要：會議功能開啟後，有意義的看板變更須即時成為目前會議紀錄內容；AI 只重新整理既有會議內容，不回溯匯入過去專案變更。
  - 來源 ID：`USER-20260907-MEETING-PROJECT-CHANGE-IMPORT-QUALITY-GATE-GAP`、`USER-20260908-LIVE-MEETING-CHANGE-CAPTURE-AI-ORGANIZE-ONLY`
  - 父任務：DEV-007；相容 DEV-011、DEV-012、DEV-020、DEV-021、DEV-022、DEV-024、DEV-094。
  - 下一步：QA 依 `QA-DEV-109` 執行完整 deterministic、browser、failure injection 與 targeted regression gate；正式 release 另走 deployment gate。
  - 阻塞 / 恢復條件：無 P0/P1 產品決策或工程契約阻塞；candidate implementation 與 smoke 已完成，但尚未標 QA PASS 或 release ready。
  - 證據：`SPEC-109`、`QA-DEV-109`、`RD-TECH-LEAD-REVIEW-DEV-109`、SPEC-007／011／012／020／069／106 定向修訂；deterministic verifier、TypeScript、targeted ESLint、build:test 與 DEV-109 browser B01～B04 artifact 已通過。
  - 計入交付：否（DEV-007 corrective 開發點）

- ◐ DEV-110 [開發點] [驗證中] [P1] [RD Implementation Complete / QA PASS with evidence boundary / L3 Pending / NOT RELEASED] 未歸位任務會議紀錄邊界修正
  - 摘要：阻止account-unplaced與跨板tracking reference誤入project-scoped會議紀錄讀寫，並將Supabase unresolved task link由silent skip改為mutation前拒絕。
  - 來源 ID：`CAPA-DRAFT-20260908-unplaced-task-meeting-record-boundary`、`USER-20260908-CAPA-RD-IMPLEMENTATION-READY`。
  - 父任務：DEV-108；相容DEV-009、DEV-039、DEV-095。
  - 下一步：完成L3 preview同版證據與production-bound candidate；不得啟動正式流量。
  - 阻塞 / 恢復條件：無P0/P1工程阻塞；若需unplaced record schema、跨project link、transactional RPC、production mutation或migration apply，停止並回PM。
  - 證據：`SPEC-110`、`QA-DEV-110`、`QC-DEV-110`、CAPA draft；DEV-110 static 19/19、browser B01～B04、
    DEV-108 static 16 assertions＋browser B01～B09、DEV-095 source/cross-mode/browser、Supabase TEST T00～T07 10/10、
    TypeScript、`verify:source`與`git diff --check` PASS；B05/B06保留deterministic／TEST evidence boundary。
  - 計入交付：否（DEV-108 corrective開發點；文件ready不算產品完成）
- ✓ DEV-111 [交付點] [完成] [P2] [Local QA-QC PASS / NOT RELEASED] 任務說明跨閱讀模式懸浮視窗 · [規格](specs/SPEC-111-task-description-hover-card.md)
- ✓ DEV-112 [開發點] [完成] [P2] [Local QA-QC PASS / NOT RELEASED] 任務詳情基本資料列對齊 · [規格](specs/SPEC-112-task-details-metadata-alignment.md)
- ✓ DEV-113 [開發點] [完成] [P2] [Local QA-QC PASS / NOT RELEASED] 任務說明單行預設與底邊縱向尺寸 · [規格](specs/SPEC-113-task-note-autosize-board-width.md)
<a id="dev-114任務說明全介面覆蓋與重複名稱懸浮清理"></a>
- ✓ DEV-114 [交付點] [完成] [P2] [RD Implementation Complete / Tech Lead Review PASS / QA-QC PASS / NOT RELEASED] 任務說明全介面覆蓋與重複名稱懸浮清理 · [規格](specs/SPEC-114-task-description-global-surfaces.md)
<a id="dev-115空白任務建立契約與任務說明污染修正"></a>
- ☑ DEV-115 [交付點] [完成] [P1] [CAPA-002 / RD Implementation Complete / Targeted QA-QC PASS / NOT RELEASED] 空白任務建立契約與任務說明污染修正 · [規格](specs/SPEC-115-blank-task-creation-contract.md) · [發布 smoke 與 T+7 唯讀查核](https://github.com/jedchang0308-jenfu/ProJED/blob/f86d394c79e569bd30422c17ba18569d528c7f9b/ai-doc/dev_task.md#L5428-L5551)
<a id="dev-116全層級目標模式與自適應留白閱讀"></a>
- ✓ DEV-116 [交付點] [完成] [P1] [Interaction parity implemented / Targeted QA-QC PASS / NOT RELEASED] 全層級 OKR 模式與自適應留白閱讀 · [規格](specs/SPEC-116-goal-mode-adaptive-sparse-reading.md) · [原互動及無障礙驗收](https://github.com/jedchang0308-jenfu/ProJED/blob/f86d394c79e569bd30422c17ba18569d528c7f9b/ai-doc/dev_task.md#L5553-L6259)
- ✓ DEV-117 [交付點] [完成] [P1] [Six-view Amendment Implemented / Targeted QA-QC PASS / NOT RELEASED] 會議紀錄六模式不中斷 · [規格](specs/SPEC-117-cross-mode-meeting-session-continuity.md)

<a id="dev-118-selection-matrix-20261019"></a>
<a id="dev-118任務篩選器正向包含邏輯與跨介面共用架構"></a>
- ✓ DEV-118 [開發點] [已實作／本機驗證通過／正式 Hosting 已部署／targeted production smoke PASS；migration 未套用] [P2] 任務篩選器正向包含邏輯與跨介面共用架構 · `USER-20260910-TASK-FILTER-UI-UNIFICATION` · [關聯規格](specs/SPEC-039-task-filter-core-and-workbench-profiles.md) · [驗收](qa/QA-DEV-118-task-filter-positive-inclusion-and-shared-controls.md)
<a id="dev-119okr-內容儲存格直接編輯與自動展開收合"></a>
- ✓ DEV-119 [開發點] [完成] [P1] [Implemented / Targeted QA-QC PASS / NOT RELEASED] OKR 內容儲存格直接編輯與自動展開／收合 · [規格](specs/SPEC-119-goal-cell-direct-edit-and-content-fit.md) · [驗收](qa/QA-DEV-119-goal-cell-direct-edit-and-content-fit.md)
<a id="dev-120okr-規劃欄極簡高密度介面"></a>
- ✓ DEV-120 [交付點] [完成] [P1] [Implemented / Targeted QA-QC PASS / NOT RELEASED] OKR 規劃欄極簡高密度介面 · [規格](specs/SPEC-120-goal-planning-minimal-density.md) · [驗收](qa/QA-DEV-120-goal-planning-minimal-density.md)
<a id="dev-121okr-父子任務樹狀對照與群組範圍"></a>
- ✓ DEV-121 [交付點] [完成] [P1] [R39 RD Implementation Complete / Targeted QA PASS / Production Verified with Scoped Feature Evidence / REL-006] OKR 父子任務樹狀對照與群組範圍 · [規格](specs/SPEC-121-goal-hierarchy-comparison-grid.md) · [驗收](qa/QA-DEV-121-goal-hierarchy-comparison-grid.md) · 階層縮排 10.4px

<details>
<summary>DEV-121 自動驗收索引</summary>

- R18 Neutral Task-name Surface Closure
- R19 Uniform Task-name Surface Closure
- R20 Soft Located Task-name Tint Closure
- R21 Description Column Collapse Closure
- R22 All Goal Columns Collapse Preference Closure
- R23 Fixed Task-name Lane Closure
- R24 Compact Column Toggle Visual Closure
- R25 Compact Collapsed Width Closure
- R26 Date Placeholder and Content-fit Width Closure
- R27 Remove Duration-lock Marker Closure
- R28 Meeting History Scroll Clipping Closure
- R29 Two-color Parent／Child Task Tint Closure
- R32 Descendant Marker Contrast Closure
- R33 Descendant Surface Tint Closure
- R38 Quiet Tree Connector Tone Closure
- R39 Browser Regression Repair Closure
- R37 Descendant Tint Softening Closure
- R36 Descendant Tint Softening Closure
- R35 Descendant Tint Color Closure
- R34 Original Task-title Style Closure

</details>
<a id="dev-122projed-手機零資料載入快速建待辦"></a>
- ✓ DEV-122 [交付點] [完成] [P1] [Production Verified with Accepted Exceptions] ProJED 手機零資料載入快速建待辦 · [規格](specs/SPEC-122-mobile-zero-data-quick-task.md) · [驗收](qa/QA-DEV-122-mobile-zero-data-quick-task.md)
  - 下一步：本次release已結案；accepted residual risks只屬REL-002，後續若要補實機或完整QA/QC，以新的DEV／release範圍處理，不回寫本次未執行案例為PASS。
  - 阻塞 / 恢復條件：若實作需要第二 worker／origin、新 API／schema／RLS、把 root start URL 改成 quick、移除獨立 quick manifest，或以未驗證的平台 UI 宣稱普遍支援，立即停止並回 ADR-050 amendment。

- ◐ DEV-123 [交付點] [架構已定案] [P2] [Production Backend Deployed / Frontend Feature-Gated / Hosted Synthetic PASS / Provider Qualification Gate Pending] 會議任務辨識與滑鼠停留輔助連結
  - 摘要：會中同步錄音與滑鼠線索，會後以雲端轉錄與 AI 辨識既有任務；明確匹配加入草稿、模糊者待確認，
    保留原文追溯與人工修正，講者標籤延後；會議室麥克風收音、錄音保留 7 天。
    已確認：試點每月 NT$1,000、上傳後 24 小時內草稿、正確率至少 95%／涵蓋至少 90%。
    `10A 11A 12A` 已確認：每場手動錄音、草稿就地修正，原始錄音與完整逐字稿限會議編輯者。
    供應商不得保留可回取的會議內容；若採 Gemini，需專案級 ZDR、`store=false` 及用畢清理；ProJED 自己的 7 日音訊與會議保存規則維持不變。
  - 來源 ID：`USER-20260914-MEETING-TASK-RESOLUTION-POINTER-CONTEXT`、
    `USER-20260914-DEV123-GUIDED-1A-2A-3A`、`USER-20260914-DEV123-GUIDED-4A-5A-6C`、
    `USER-20260914-DEV123-GUIDED-7A-8C-9C`、`USER-20260914-DEV123-GUIDED-10A-11A-12A`、
    `USER-20260914-PROVIDER-RETENTION-BOUNDARY`（本段對話需求追蹤碼）。
  - 父任務：DEV-002；相容 DEV-003、DEV-011／012、DEV-109／110、DEV-111／114、DEV-117。
  - 下一步：完成 `WP-123-0a` 的專案級 ZDR／model／API／pricing 證據，再以合格 Provider 執行 `WP-123-0b` synthetic probe、Files cleanup readback、品質校準與真實 browser/media；通過前正式 build 固定隱藏 DEV-123 錄音／review 入口。
  - 阻塞 / 恢復條件：產品與架構決策已補齊；provider ZDR核准、各model/API、Files清理及繁中timestamp尚無專案級證據。
    Gate通過前不得傳真實會議內容；若無法符合ZDR、24h、7日、NT$1,000、95%／90%或raw權限，依SPEC stop condition回規劃。
  - 證據：SPEC-123、ADR-051、QA-DEV-123 與 Tech Lead 文件修訂；`npx tsc --noEmit`、DEV-123 pure verifier、targeted ESLint、`npm run verify:dev-123-provider-contract`（fake mode=`PENDING`、無 network dispatch）、`npm run verify:dev-123-meeting-task-resolution-db-isolated`、`npx supabase db lint --local`、`npm run build:test` PASS；`npm run verify:dev-123-meeting-task-resolution-browser` 的 B01～B03入口smoke PASS（artifact：`output/playwright/dev-123-meeting-task-resolution/result.json`），`npm run verify:dev-123-meeting-task-resolution-browser-media` 的 B04～B11 route-mocked candidate smoke PASS（artifact：`output/playwright/dev-123-meeting-task-resolution-media/result.json`；fake MediaRecorder／getUserMedia／Edge route mock，非完整 browser/media QA）。隔離 DB artifact 為 `output/qa/dev-123/db-isolated-result.json`；八份 migration 已在 task-owned PostgreSQL loopback 完成 control-plane core readback（source-version unique、cleanup identity unique、budget reserve／settle、`SKIP LOCKED` claim、decision CAS、complete upload 原子重送與 manifest timeline guard、manual retry `retryAtomicity`、accepted decision 缺省 link 由projection補入、published projection guard 與 frozen partial downgrade rejection、projection request key 同內容重送 no-op／異內容衝突）並清理 runtime；browser review callback會把accepted task同步進draft，save-projection仍由server accepted rows作最終authority；progress 不再寫入 verified audio row，append-pointer 另驗 tenant／project、live task／milestone／非 archived scope，cancel 只釋放未 dispatch 預留；worker／purge 已加獨立排程 secret fail-closed gate，worker 遇 published/archived record 不能建立新 transcript/projection；purge 對 provider cleanup obligation 已補上 fail-closed／retryable marker，不再靜默略過，且以 `lease_token／lease_expires_at` 避免重複處理、`deleting` row 會依 `due_at` 重掃、ledger update 失敗會 fail-fast；完整真實 browser/media、hosted authenticated DB／Storage、provider 0a/0b、95/90、24h、7日、budget 與 QA/QC 尚未取得證據。
  - 計入交付：否（control plane 已部署並以 disposable fixture 驗證；產品入口仍 feature-gated，provider、品質與完整 QA/QC 通過後才可視為功能交付）。
  - Local preflight：`npm run verify:dev-123-local-preflight` 已串接 pure/provider contract、isolated DB、task-owned Auth／Storage、含 Edge runtime 的 Control API、schema lint、typecheck、lint/build、protected regressions 與 browser/media candidate checks；結果為 `PASS_WITH_EXTERNAL_GATES_PENDING`（18 steps／7 artifacts，`output/qa/dev-123/local-preflight-result.json`）。同時保留 fake `PENDING` 與未具資格 mode 的 `FAIL_CLOSED` provider artifact，只收斂 local evidence，不取代 hosted authenticated DB／Storage、provider、完整 QA/QC 或 release gate。
  - Auth/Storage local readback：task-owned Supabase full-stack 已通過 `npm run verify:dev-123-auth-storage-local`（Auth、raw table RLS、private `meeting-audio` bucket/object、service-role readback、synthetic fixture cleanup；artifact：`output/qa/dev-123/auth-storage-local-result.json`）；不替代 hosted authenticated DB／Storage gate。
  - Control API local readback：含 Edge runtime 的 task-owned Supabase full-stack 已通過 `npm run verify:dev-123-control-api-local`（Auth actor、missing／invalid auth、same-project begin/status、cross-project begin／pointer deny、pointer append replay、signed upload／SHA-256 verify、stop freeze、complete-upload replay、fake worker ready／transcript／budget settlement、manual retry atomic／same-key idempotency／conflict no-orphan、purge secret／expired audio cleanup、signed playback、cancel／cancel後 playback deny、service-role raw readback；artifact：`output/qa/dev-123/control-api-local-result.json`）。驗證器對 token／signed URL 做遞迴 evidence redaction，不將 capability 寫入 artifact；retry RPC 的 enum boundary 已以 text cast 固定，避免 enum 與空字串比較造成誤失敗。private schema 僅供 service-role Edge 路徑使用，private table／RPC grants 仍拒絕 PUBLIC／anon／authenticated；不替代 hosted authenticated DB／Storage、provider 或完整 QA/QC gate。
  - Hosted follow-up：已將 hosted PostgREST schema exposure 收斂為 `public,private,graphql_public`；private table／RPC grants 仍拒絕 PUBLIC／anon／authenticated，只由 service-role Edge 路徑使用。Provider adapter、Cron/Vault 啟用與真實內容仍維持封鎖。
  - Hosted readiness／control readback：正式 project `knodlkxqpcqyrtgwpdst` 已套用授權範圍內 9 份 migration，部署 `meeting_capture_control`、`process_meeting_analysis`、`purge_meeting_audio`；`npm run verify:dev-123-hosted-readiness` 6/6 PASS。另以 disposable Auth user／tenant／project／WBS task／meeting／synthetic audio／pointer interval 跑完整 control API 與 Storage，18/18 PASS；辨識回同一合法任務，pointer feature `0.4166666666666667`、semantic score `0.5`，清理後 fixture tenant／capture 均為 0。worker 固定 fake、provider dispatch=false、費用=0，故不得解讀為 ZDR／真實轉錄／品質 PASS。artifact：`output/qa/dev-123/hosted-readiness-result.json`、`output/qa/dev-123/hosted-control-api-result.json`。
  - Lifecycle hardening：`MeetingRecordingControls` 只有在 `MediaRecorder.start()` 成功後才更新 recording／resumed UI；建立／啟動失敗沿 server-stop／missing-source recovery 收斂，B04 start-failure evidence 已通過。

- ◇ DEV-124 [交付點] [驗證中] [P1] [RD Implementation Complete / 架構已定案 / R14 Targeted QA PASS / QC Pending / NOT RELEASED] OKR 共用看板任務拖拉核心
  - 摘要：Board／Goal共用drag presenter、canonical commit與child dwell狀態機；Goal預覽與正式樹線改由同一
    `GoalHierarchyGuides`／segment renderer呈現，並在同一semantic anchor恢復共用Kanban定位線；樹分支端點仍直接對齊放開後title edge。
  - 來源 ID：`USER-20260916-OKR-SHARED-KANBAN-TASK-DRAG`、`USER-20260916-GOAL-INSERTION-LINE-REENTRY`、`USER-20260917-CROSS-MODE-DRAG-BEHAVIOR-PARITY`、`USER-20260917-GOAL-DRAG-TREE-PREVIEW`、`USER-20260917-GOAL-ALL-PLACEMENT-TREE-PREVIEW`、`USER-20260917-GOAL-DRAG-TREE-PREVIEW-EXCLUSIVITY`、`USER-20260917-GOAL-DRAG-PREVIEW-COMMITTED-TREE-PARITY`、`USER-20260917-GOAL-RESTORE-INSERTION-MARKER`、`USER-20260917-GOAL-DRAG-OVERLAY-HALF-SIZE`、`USER-20260917-GOAL-EQUIVALENT-BOUNDARY-RIGHT-STYLE`、`USER-20260917-GOAL-TREE-STEM-TOP-DOWN-ONLY`、`USER-20260917-GOAL-CHILD-ENTRY-WINDOW-70-CANDIDATE-LOCATION`、`USER-20260917-GOAL-ARMED-CHILD-PARENT-LOCATION-PERSIST`。
  - 父任務：DEV-116；相容 DEV-053、DEV-055、DEV-058、DEV-068、DEV-120、DEV-121。
  - 本輪完成：WP-124-Y／Z將Goal child-entry window縮為primary surface中心70%寬×70%高，candidate起算即只定位目標列；WP-124-AA／AB讓1000ms後切換child線時父任務定位持續存在，子孫不染色。Board維持原行為。
  - 阻塞 / 恢復條件：未決架構選擇0；若必須改Board approved marker樣式、schema／API／permission／rowSpan或canonical commit即停止回送規劃模型。TD-124-01／02仍為已揭露限制。
  - 證據：R14 fail-first S40／B52重現armed後父任務定位消失；修正後DEV-124 static 40/40、Chromium 27/27，browser／HTTP error=0。
  - 回歸：B51證明outer guard candidate=0、中心target-only tint=1；B52證明armed target parent=1、descendant=0且child feedback；B49／B50、Board shared presenter與Goal定位／樹線／浮卡／commit均PASS。TypeScript、targeted ESLint、`build:test`與diff check PASS。
  - 計入交付：是（R14 RD implementation與targeted QA已完成；獨立QC、真機／正式持久化與release gate未完成，維持驗證中）
- ✓ DEV-125 [開發點] [完成] [P1] [Production Verified] 任務目的欄位統整 · [規格](specs/SPEC-125-task-purpose-consolidation.md)
- ✓ DEV-126 [開發點] [完成] [P2] [Production Verified] OKR 表格橫向追視
- ✓ DEV-127 [開發點] [完成] [P2] [Production Verified] OKR 表格頂部欄深色對比
- ✓ DEV-128 [開發點] [完成] [P2] [Production Verified] OKR rowSpan 左側分隔線降噪
- ✓ DEV-129 [開發點] [完成] [P2] [Production Verified] OKR 定位時補回任務目的與會議紀錄渲染

- ◇ DEV-130 [交付點] [驗證中] [P1] [Android WebAPK icon FAIL / optional reinstall guidance] PWA 圖示更新 Chrome 交接
  - 摘要：正式網站已提供新版青綠色主程式與快速建立圖示，但 Android 實機 `chrome://webapks` 顯示 `Succeeded` 後，「應用程式資訊」仍是舊 J；原定既有安裝圖示更新未通過。移除誤導的圖示更新提醒，保留一般網站版本更新與新安裝圖示資產。
  - 來源 ID：既有同 repo DEV-130／REL-009；使用者 2026-09-28 實機畫面、App 資訊回覆與「請依此執行」。
  - 父任務：DEV-041、DEV-096；相容 DEV-034、DEV-097、DEV-122。
  - 下一步：192／512 安裝圖示已發布；仍需同一 Android 裝置實際完成主程式安裝，確認 App 資訊與桌面皆顯示新版，才能把實際換圖標記完成。
  - 阻塞 / 恢復條件：使用者已改為接受**自由選擇**重新安裝，仍不接受強迫更新；Chrome 未提供可由網站強制執行的圖示更換介面。
  - 證據：[QA-DEV-130](qa/QA-DEV-130-pwa-identity-update-handoff.md)、`SPEC-041` DEV-130 addendum、[REL-011](release/REL-011-DEV-130-OPTIONAL-REINSTALL-20260928.md)、[REL-012](release/REL-012-DEV-130-ANDROID-INSTALL-ICONS-20260929.md)；Android 套件安裝與換圖仍待實機證據。
  - 計入交付：否（既有 Android WebAPK 圖示尚未更新）。

- ◇ DEV-131 [交付點] [驗證中] [P1] Android 獨立快速建待辦雙網址修復
  - 摘要：讓主程式與選用 quick 圖示分屬 `web.app`、`firebaseapp.com` 兩個 origin，維持同一 Supabase 帳號與無強制重裝。
  - 來源 ID：使用者 2026-09-29 Android `chrome://webapks/` 與應用程式清單反證及本輪雙網址正式授權。
  - 父任務：DEV-122；相容 DEV-130。
  - 證據：[SPEC-122 DEV-131 修訂](specs/SPEC-122-mobile-zero-data-quick-task.md#dev-131-雙網址獨立安裝修訂2026-09-29)、[QA-DEV-131](qa/QA-DEV-131-dual-origin-quick-install.md)、[REL-013](release/REL-013-DEV-131-DUAL-ORIGIN-20260929.md)；使用者回報 Android 安裝成功。
  - 計入交付：否（正式網頁驗證通過；同帳號及完整 Android 實機證據仍待補齊）。

- ◐ DEV-132 [交付點] [本地實作／型別、lint、build PASS；瀏覽器操作未重新驗證] [P2] 自願換圖指引與系統通知歷史
  - 摘要：設定中心的換圖公告可回看，點擊通知列本身即可用共用彈窗閱讀自願重裝指引；「安裝APP」分類只呈現兩個安裝選擇與選後動作，兩個 App 一次只重裝一個，換圖公告保留舊／新圖示對照。
  - 來源 ID：使用者 2026-09-29「採用自願重裝方案」與新增「系統通知」要求。
  - 父任務：DEV-130；相容 DEV-131。
  - 下一步：依既有正式發版授權流程處理，再以正式站及 Android 實機確認通知入口和兩個 App 的換圖結果。
  - 證據：本地 390×844 headless Edge 操作與 `output/playwright/dev-132/*-mobile-cdp.png`、`tsc --noEmit`、DEV-034 static 23/23、targeted ESLint 0 errors；移位前 DEV-132／130／034／038 回歸與本節執行紀錄。
  - 計入交付：否（尚未正式發布）。
<a id="dev-133-快速建任務同帳號與自動同步---2026-09-30"></a>
- ✓ DEV-133 [交付點] [Rev12 原產品交付與 PR #5 已結案] [P1] [既有 Rev12 production release 完成；後續整合由 DEV-138 追蹤] 快速建任務各自登入與自動同步 · [規格](specs/SPEC-133-quick-task-shared-identity-sync.md) · [驗收](qa/QA-DEV-133-quick-task-shared-identity-sync.md) · 快記僅同人同步，未綁定須本人確認。僅清除有遠端回執且已同步滿 7 日的副本，登出、切帳及升級保留待送與失敗資料。

## DEV-066：任務備註語意富文字與 AI 可讀內容

- 文件成熟度：Rework 4 `Implemented / Local Simulated QC PASS / Physical Device Pending`；Rework 1～3 為歷史 `Implemented / QC PASS`
- 狀態：驗證中 / Rework 4 已實作 / Physical Device Pending / 未 Release
- 節點類型：交付點
- 父交付點：DEV-006、DEV-008、DEV-057
- 是否計入產品交付完成：是（Rework 4 完成前不得視為目前契約已交付）
- 原始需求邊界：`USER-20260812-TASK-NOTE-RICH-TEXT-AI-READABLE`；2026-08-20 `USER-20260820-DEV066-UNIFIED-MOBILE-TASK-NOTE-EDITOR`
- 風險等級：Medium（跨桌機／手機 UI、內容相容與 AI indexing）
- Spec Impact：`Intentional replacement`；只取代舊 `1A` 手機 zero-editor／append-only 契約，`2A／3A`、canonical rich state 與 AI 投影維持。

### 問題與使用者價值

既有 DEV-066 已在桌機提供 Lexical 語意富文字編輯器，但低於 768px 時切換成格式化唯讀內容與常駐純文字追加欄。這個手機專用分流占用狹窄 viewport、阻止使用者直接修改原備註，也讓同一個工作物件存在兩套操作心智模型。

Rework 4 的真正需求不是新增手機編輯能力模組，而是移除裝置分流：手機與電腦共用同一個任務備註 editor、同一格式 allowlist、同一資料與儲存方向，只以 responsive layout 適應 viewport。完成後手機不再出現「追加文字」區塊，可直接編輯原備註且不降級桌機格式。

### Human Decision Brief

- `1A`（2026-08-20 superseded）：手機不提供富文字編輯器，改用格式化唯讀與純文字追加。
- `2A`：桌機第一版只提供語意格式：本文／小標題、粗體、斜體、底線、刪除線、項目清單、編號清單、連結與清除格式。
- `3A`：每一個備註欄使用相同行為，各自具有按需叫出的格式按鈕與工具，不限定第一個預設備註。
- `4A`（Human Confirmed）：手機與電腦使用同一個既有 Lexical 任務備註 editor；完全刪除手機追加欄與 append-only 操作，不另寫手機 editor 模組。
- 保留：`2A／3A`、既有格式 allowlist、每則備註獨立 editor、canonical rich state、plain compatibility alias、AI 安全投影與權限行為。
- 已拒絕：手機專用第二套 editor、手機純文字全文覆寫、維持 append-only 分流，以及擴張字型／任意字級／顏色／對齊／表格／圖片。

### 主要流程

#### 所有 viewport

1. 每個備註標題右側顯示低干擾的「文字格式」按鈕，與該備註的新增／刪除動作相鄰但語意分離。
2. 每個可編輯備註直接掛載同一個 Lexical editor；不得依 `768px` breakpoint 切換成另一個內容編輯流程。
3. 工具列預設關閉且不占版位；點擊按鈕後顯示同一組格式功能。桌機維持 header-inline placement，手機只做必要 responsive placement／overflow，不建立另一套 toolbar 行為。
4. 工具列開啟後保持顯示；點進內容、持續輸入、點外部或按 `Escape` 均不收起，只有再次按同一個格式按鈕才關閉。
5. 工具列操作需保留原本文字 selection；儲存、關閉前寫入、undo／redo、中文 IME、複製貼上與多備註行為不得退步。
6. 沒有編輯權限時，同一 editor 以 readonly／disabled 狀態安全呈現，且不顯示可提交或格式控制。

#### 手機 responsive 邊界

1. 不顯示舊「追加文字」label、textarea、追加按鈕或 append-only error surface。
2. 手機可直接修改既有格式化本文，使用與桌機相同的本文／小標題／強調／清單／連結／清除格式及 undo／redo 能力。
3. 軟鍵盤、觸控選字與格式按鈕不得造成 selection 遺失、modal 雙捲動、內容遮蔽、水平 overflow 或儲存失敗。
4. 手機與桌機功能契約相同；允許的差異僅限工具列排列、可見寬度、觸控尺寸與 viewport/safe-area 適配。

### 初步範圍

- 任務詳情中的所有 `TaskDetailNote` 內容欄。
- 所有 viewport 共用既有 Lexical 任務備註 editor、按需開啟且 toggle-only 關閉的語意格式工具，以及可見 focus／pressed 狀態與 accessible name。
- 本文／小標題、粗體、斜體、底線、刪除線、項目清單、編號清單、連結、清除格式。
- Gmail／Word 貼上時只保留允許的語意格式；一般 `Ctrl+C/V`、純文字貼上、中文 IME、undo／redo 與 editor focus 內快捷鍵需一致。
- 移除 `useDesktopNoteEditor`、`TaskDetailNoteMobile` 與手機 append-only UI；現有 editor 元件改成不含裝置語意的共用元件，可重新命名但不得另建手機 editor。
- `appendPlainTextToTaskNote` 僅在確認無其他 consumer 後移除；不得影響 safe renderer／projection 中仍被其他路徑使用的 utility。
- 舊純文字備註向下相容，以及所有 viewport 保存／重開後格式 round-trip。
- AI indexing 使用由受控內容模型產生的 Markdown 或等效語意文字投影，不把 raw HTML 直接送入 AI。
- AI 文件需以備註為單位保留 `taskId`、`noteId`、`noteTitle` 與可用的更新資訊，並避免第一個備註由 `description` 與 `detailNotes` 重複索引。

### 初步範圍外

- 新增手機專用 editor engine、第二套儲存流程或不同格式 allowlist。
- 字型、任意字級、文字／背景顏色、對齊、表格、圖片、附件、嵌入內容與程式碼區塊。
- Excel 儲存格轉原生表格；第一版只保證可安全貼成純文字或允許的基本段落。
- 多人即時協作、留言／修訂模式、版本歷史與 Word 等級版面能力。
- 修改會議紀錄 `RecordContentEditor` 的既有產品行為；若 RD 後續抽共用 editor core，必須維持 DEV-006 回歸契約。
- 本 Brief 階段的 schema migration、production 操作、部署與 release artifact。

### 驗收方向

- 1440／1024／390 viewport 的每個可編輯備註都由同一 Lexical editor 模組擁有，具有相同格式功能；手機 DOM 不存在 append-only UI。
- 語意格式、連結、清單、selection、中文 IME、貼上、undo／redo、明確儲存與 X 關閉前寫入，在跨裝置保存並重開後結果一致。
- 桌機既有 header-inline toolbar 幾何不得退步；手機格式工具完整可達、沒有 viewport 裁切或非預期水平 overflow。
- 手機實際觸控選字後可套用格式且 selection 不遺失；軟鍵盤開啟時目前備註、工具列與儲存／關閉路徑仍可操作。
- 舊的純文字備註不需人工轉檔即可閱讀、編輯與被 AI 搜尋；任何 lazy upgrade 必須可回復且不得產生空內容。
- AI 輸入能保留標題、段落、清單、強調、連結與備註 metadata，不包含未清理 HTML／script，且相同第一備註不重複出現在同一份 RAG document。
- 真實 rendered surface 的 desktop／laptop／mobile QC 必須包含主要互動、可見錯誤掃描、長內容、長連結、空內容、多備註與 readonly／disabled 狀態。

### 限制、風險與待 RD 決定事項

- 現有 `recordLexicalContent` serializer 只保存純文字與 task mention token；不能直接加格式工具後沿用原 serializer，否則格式會在儲存時消失。
- `ADR-042` 已固定單一 canonical rich state、純文字 fallback、AI 語意投影與 schema/version 邊界；Rework 4 不重新決策或修改這些契約。
- 移除手機 append merge 路徑後，所有裝置都只能由 Lexical editor state 更新 canonical rich state，再單向產生 plain compatibility alias；不得引入裝置別寫入來源。
- Gmail／Word HTML 貼上需 allowlist、URL protocol 檢查與清理；未知 node 或轉換失敗時降級為純文字，不得中斷輸入或保存不安全內容。
- 既有 `description = 第一個備註` 相容別名與 RAG adapter 同時輸出 description／detailNotes 的重複風險，需在實作契約中指定唯一 AI owner 與 legacy fallback。

### Architecture Memory Capsule

- 直接泛化既有任務備註 Lexical editor，不抽出新手機 core、不引入第二套 editor engine，也不修改會議紀錄 editor。
- 富文字原稿與 AI 輸入分層：原稿負責無損重開，AI 只讀安全且去重的語意投影；raw HTML 不作 canonical source，也不直接送入 AI。
- 任務備註只有一個 editor responsibility boundary；desktop/mobile 是同一元件的 responsive 呈現，不是兩個產品模式或兩套寫入來源。

### 既有 Architecture Contract 與 Rework 4 Direction（非 Implementation Ready）

- Canonical：`TaskDetailNote.richContent` 儲存帶 `task-note.lexical-v1` 版本的 Lexical JSON；`content` 為由 canonical state 衍生的純文字相容別名，`description` 繼續只鏡像第一則備註純文字。投影不可反向覆寫 rich state。
- Legacy：沒有 `richContent` 的舊備註以 `content` 開啟，只在任一 viewport 首次實際編輯時 lazy upgrade；無 migration，現有 Supabase `detail_notes` JSONB 繼續完整儲存可選欄位。
- Unified Editor：移除 `min-width: 768px` editor gate；每則可編輯備註在所有 viewport 掛載同一 Lexical editor、同一格式 toggle／commands／save flow。桌機維持既有 header-inline 幾何，手機只新增同元件內的 responsive style 與必要 touch selection protection。
- Module Boundary：不得新增 mobile editor module；原 `TaskDetailNoteDesktopEditor` 已泛化／重新命名為裝置中立 `TaskDetailNoteEditor`。readonly renderer 只保留為 lazy loading fallback，不再作為手機專用寫入分支。
- Clipboard/security：不儲存 raw HTML；未知 node 轉成其文字 children，連結只允許 `http:`、`https:`、`mailto:`、`tel:`，其餘以純文字顯示。
- AI：`wbsRagAdapter` 由 rich state 生成受控 Markdown 投影並加入 note id/title metadata；有 `detailNotes` 時不再另輸出 `description`，無 detail notes 時才使用 legacy description fallback。
- Rework 4 repo impact：`src/components/TaskNotes/TaskDetailNoteField.tsx`、`TaskDetailNoteEditor.tsx` 的裝置中立泛化、`src/utils/taskNoteRichContent.ts` 未使用 append helper 清理、DEV-066 verifier 與受影響 browser verifier。`src/types/index.ts`、`TaskDetailsModal` save contract、`wbsRagAdapter`、Lexical dependency 與 schema 未改產品行為，只做 regression gate。

### 執行邊界與下一步

- 本輪執行邊界：已授權並完成本機產品程式、targeted tests 與 simulated browser QC；未授權 migration、production 資料操作、部署或 release。
- 下一步：補 iOS Safari／Android Chrome 實機觸控選字、中文 IME、貼上、soft keyboard、保存／關閉／重開 evidence；完成前維持驗證中。
- Quality gate：TypeScript、targeted verifier、DEV-033／050、test build、1440／1024／390／320／landscape rendered QC 已通過；physical mobile gate 尚未執行。
- Stop condition：若必須新增第二套 editor、改 schema／API／權限／格式 allowlist／會議紀錄 editor，或只能以 plain text 覆寫 canonical rich state，停止並回到 PM／Human Decision；本輪不自動 release。

### 歷史 Completion Evidence（Rework 1～3）

- RD：完成版本化 Lexical JSON canonical、desktop on-demand semantic editor、mobile safe renderer＋append-only merge、plain compatibility alias 與 AI safe Markdown projection。
- QA：targeted contract suite、TypeScript、ESLint、P9 RAG local smoke、test build、DEV-006／008 static 與 DEV-033／050 browser regressions 通過。
- QC：1440 desktop、1024 laptop、390 mobile 共 13 cases PASS；popover geometry 穩定，手機為 0 editor／0 format toggle／0 contenteditable，append 前段 rich nodes byte-for-byte 不變，console/page error 與 visible alert 皆為 0。
- Rework 1：將不直覺的 `¶`、`H3`、刪除線等格式 glyph 改為完整中文標籤；targeted lint、TypeScript、static verifier 與 1440／1024／390 browser suite 再驗 PASS，沒有規格契約漂移。
- Rework 2：依使用者標註恢復粗體／斜體／底線的 B／I／U 圖示，刪除線改用不含 S 的 Aa 加水平線圖示；三種 viewport browser suite 再驗 PASS，沒有規格契約漂移。
- Rework 3：依使用者圖片將工具列移到 header 的 A 按鈕左側；輸入、outside click 與 Escape 不收起，只有再次點 A 關閉。SPEC／QA 已按明示需求作 `Intentional replacement`，targeted lint、TypeScript、static verifier 與 1440／1024／390 browser suite PASS。
- 證據文件：SPEC-066、ADR-042、QA-DEV-066、QC-DEV-066；screenshots 位於 output/playwright/dev-066-task-note-*.png。
- Rework 4：2026-08-28 已移除 mobile breakpoint／readonly append branch，泛化為單一 `TaskDetailNoteEditor`；390px 直接編輯、格式 round-trip、零 append UI、320／landscape overflow、DEV-033／050 regression與可見錯誤掃描通過。iOS／Android 實機 touch／IME／soft-keyboard仍未充分驗證。
- Release：未執行；physical mobile gate 或明確 release risk decision 前不得宣稱完整完成或 release-ready。

### Spec Governance 結論

- SPEC-006：`Intentional successor`；保留其「DEV-006 不含富文字工具列與 editor JSON」歷史完成邊界，DEV-066 另行承接新能力。
- SPEC-008／DEV-057：`Compatible extension`；任務知識仍由任務詳情查找，儲存與 X 關閉前寫入不可退步。
- ADR：建立 `ADR-042`，記憶 canonical Lexical JSON／plain compatibility alias／safe AI projection 的跨模組單向資料契約。
- Rework 4：使用者 2026-08-20 明確取代舊 `1A`，分類為 `Intentional replacement`；`2A／3A` 與資料／AI architecture 相容保留，不新增 DEV 或 ADR。
- Spec／ADR／QA／QC／documentation map：已同步新的 authoritative direction；QC 僅保留歷史 evidence validity notice。
- 剩餘產品決策：無。下一個 re-entry 是使用者要求實作時補至 `RD Implementation Ready`，不是再詢問是否需要手機專用模組。

## DEV-068：任務完整預選範圍停留移入子任務

- 狀態：Implemented / Targeted Title-Anchor Browser Passed / Adjacent L1 Placeholder Regression Open / Physical Mobile 未充分驗證 / 未 Release
- 節點類型：交付點
- 父交付點：DEV-053、DEV-054、DEV-055、DEV-058、DEV-065、DEV-067
- 是否計入產品交付完成：是
- 原始需求邊界：`USER-20260815-TASK-TITLE-CENTER-CHILD-DROP`
- 風險等級：Medium-to-High（核心拖曳意圖、parent/order、跨階層與桌機／手機手勢衝突）

### 問題與使用者價值

舊版只有 L2 卡片底部透明追加區，後續 title-only 方案仍與使用者看見的任務範圍不一致。最終方案把 DEV-065 完整預選範圍（主任務＋可見子樹）當作 child dwell scope；未滿 1 秒不顯示子任務藍框、放開仍走既有 standard drop，滿 1 秒後只顯示「下一子階插入線」並由 child intent 接管。2026-08-25 再將插入線起點明確收斂為「放開後最終階層的同層標題起點」，不再受展開鍵、紀錄勾選框或空層 fallback 影響。

### Human Decision / RD Contract

- L1／L2／L3+ 共用 DEV-065 complete-hover-scope child intent；canonical target 是 outer scope，不是 title span。標題尾端與主表面空白都屬於 scope；內層任務以 exact innermost ownership 接管，展開、輸入、連結、選單等內部控制依實際矩形排除。
- 真正開始拖曳後才計 child dwell；同一 source、target 與完整hover scope連續 1,000ms 才 armed。未滿 1 秒放開依當下 standard drop，不得提交 child。
- Candidate 與 armed 都不顯示子任務 target 藍框；candidate 保留 standard insertion marker，armed 清除後只顯示下一子階唯一 child insertion marker。插入線沿用既有圓點＋線條樣式，起點與放開後最終同層 title anchor 差≤1px，並依 L2／L3／L4+ 逐層右移；無既有任務時使用同 token 的 empty-level anchor。Preview 使用 overlay／portal，不得推動 layout。
- 原始任務卡以raw pointer／finger為anchor固定於右上方16px；靠右時改放左上方並保留8px viewport margin，且不得遮住child insertion marker。
- 任務拖離後，原位置保留唯一 `primary-400` 2px 內縮虛線框；L1/L2/L3+ 與手機共用視覺語言，框的 left/top/width/height 與原佔位差≤1px，結束或取消後清除。
- Release 重新驗證 exact target、geometry、permission、cycle 與 store freshness；通過才寫入一次並提供單次 undo。
- 桌機保留 8px threshold、click/right-click 與一般排序；手機保留 pan-first、long-press、raw finger 與 action rail priority。
- DEV-055 的 L2 卡片底部透明 child commit 入口退役；column body L2 drop、root L1 append、非中央同階排序與 L1 promotion 保留。
- Authoritative source：`ai-doc/specs/SPEC-068-task-title-center-child-drop.md`。

### QA / QC Gate

- QA authoritative source：`ai-doc/qa/QA-DEV-068-task-title-center-child-drop.md`。
- AI 必須在真實 rendered page 使用 mouse down/move/hold/up 與 mobile touch/long-press 路徑；直接改 store 只可建立 fixture，不得代替操作。
- 必測 1440x900、1024x768、390x844、430x932 與 320x844；需保存 timing、座標、preview、before/after store、screenshot/video、console/network/visible-error evidence。
- wrong parent、未滿 1 秒提交、stale timer、double commit、cycle、subtree loss、permission bypass 或 visible runtime error 任一發生即不通過。
- iPhone Safari 與 Android Chrome 實機是完整 mobile sign-off gate；若 AI 無可控實機，結果必須標記 `AI Browser QA/QC Passed / Physical Mobile 未充分驗證`。

### Spec Governance 結論

- DEV-055 底部透明 L2 child append target：`Intentional replacement`。
- DEV-067 同階定位：`Compatible extension`；candidate 前 1 秒不顯示子任務藍框並保留既有 insertion/promotion/lane target，只有 armed 後改由 child intent 獨占 release。
- DEV-053／054／058／065 的 session safety、mobile input、origin feedback 與 drag 前 subtree hover：`Compatible exception`。
- ADR 不需要：看板內局部、可逆，無 schema、外部 API、權限模型或跨模組資料架構變更。
- 本輪已完成產品實作與本機 AI 真實 rendered QA/QC；physical iPhone Safari／Android Chrome 未執行，部署與 release 也未執行。

### Execution Evidence（2026-08-16）

- 開發前基線 commit：`56baa77 docs: define DEV-068 child drop contract`。
- RD 續作前 checkpoint commit：`ca41403 feat: implement DEV-068 child drop workflow`。
- 使用者重驗修正：最終明示命中區不是 flex slot 或 shrink-wrapped title `SPAN`，而是圖片中 DEV-065 完整藍框；已改為 whole hover scope，並新增 task-source `role="button"` 保留、內部控制排除與 candidate/standard coexist gate。
- 使用者重驗遮擋修正：來源任務卡原先覆蓋parent frame／當時的child ghost；直接修改dnd-kit modifier的第一輪與仍有1.75px／2px相交的第二輪均判FAIL並留存證據，最終改為與collision解耦的pointer-upper-right fixed overlay。
- 使用者重驗階層語言修正：可見文字ghost退役，改用現有`KanbanInsertionMarker`；L2／L3／L4+起點相對欄位左側實測19／29／43px。
- 使用者重驗顯示修正：candidate 與 armed 的子任務 primary/subtree/scope frame 全為0；armed 只顯示下一子階 insertion marker。
- 使用者重驗原位修正：child append 若父層／型態／兄弟順序均不變，armed 改顯示既有藍底白字來源名稱欄位；一般 marker=0，release 完整 node snapshot 不變且無成功播報。同父層但實際換序仍維持一般 marker 與 commit。
- 使用者重驗來源位置修正：三階來源離開後共用2px虛線框；failure-first rendered gate抓到L1舊有scale/rotate與固定高度使原位偏移，移除transform並恢復36px原高後，desktop與mobile的L1/L2/L3+座標／尺寸全數差≤1px。
- Commit 後 RD 稽核：failure-first 抓到 desktop orientationchange 後仍可提交，補 orientationchange／resize cancel 後 7 種終止來源回歸通過。
- 核心 gate：DEV-068 static 73/73、desktop/mobile browser true operation 30/30；70 個 QA case 均已連回 AI 操作證據。
- 相鄰回歸：DEV-065 40/40＋15/15、DEV-053 30/30＋10/10、DEV-054 44/44＋15/15、DEV-055 28/28＋16/16、DEV-058 26/26、DEV-067 13/13＋8/8，全部 PASS。
- 工程 gate：TypeScript PASS；targeted ESLint 0 error；test build `output/build-dev068-no-child-blue-20260816` PASS（2000 modules）。
- Rendered viewports：1440x900、1024x768、390x844、430x932、320x844；console／network／visible-error／overflow sweep PASS。
- QC authoritative evidence：`ai-doc/qc/QC-DEV-068-task-title-center-child-drop.md`。
- Remaining gate：本機未偵測到 ADB 或 Windows iPhone／Android portable device；依 QA 契約維持執行中，不標記 Complete 或 release ready。

### Rework 15 Execution Evidence（2026-08-25）

- Failure-first static gate 先攔下 L2 標題前仍有條件式展開鍵／紀錄勾選框；RD 將 L2/L3+ title slot 移到列首，三層 scope 補 canonical empty-level anchor，desktop/mobile/armed resolver 共用 `taskTitleAnchor.ts`。
- DEV-068 static 73/73、TypeScript `--noEmit`、`build:test` 與 `git diff --check` PASS。
- 完整 rendered mouse/touch 重跑中，`DEV068-DESK-DEPTH-LINE` PASS；L2／L3／L4+ marker 與最終同層標題、實際／空層 anchor 均在 1px 內，L2 有／無展開鍵的 title left 一致。視覺證據：`output/playwright/dev-068-title-child-drop-1787590112800-desktop-depth-insertion.png`。
- 唯一剩餘失敗為既存 L1 source placeholder 高度 28.09375px vs 32px，已在 DEV-053 相鄰證據中記錄且不歸因於本輪 title-anchor 修改；未放寬斷言、未部署、未 release。

### RD Readiness Gate

- 共用 `task-title-child` target、complete-hover-scope geometry、candidate/standard coexist、desktop/mobile child-intent state、timer cleanup、release revalidation、single commit與 success feedback 的檔案級契約已寫入 `SPEC-068`。
- 無 schema／migration／API／remote／權限模型變更；P0/P1 產品決策與工程 readiness 缺口均已清除。
- 本輪可執行產品程式、targeted verifier與本機 RD→QC；production deploy／release仍需另走 release gate。

## DEV-069：會議草稿 F5 復原與低成本雲端備份

- 狀態：RD Implemented / Local QA-QC PASS / Provider Smoke Pending / 未 Release
- 節點類型：交付點
- 父交付點：DEV-002、DEV-005、DEV-010、DEV-020
- 是否計入產品交付完成：是
- 原始需求邊界：`USER-20260817-MEETING-DRAFT-RECOVERY-COST-CONTROL`
- 風險等級：Medium（跨瀏覽器生命週期、本機持久化、多 backend adapter 與伺服器成本邊界）

### 問題與使用者價值

會議紀錄的核心任務是不中斷捕捉討論、決議與追蹤事項。現況草稿主要留在前端記憶體，應用程式內的 dirty guard 無法覆蓋 F5，造成已輸入內容永久遺失。反之，若每次輸入都呼叫現有完整儲存路徑，會放大資料庫寫入、task link 重建、重試與後續 RAG 誤觸發風險。

交付後，桌機／筆電使用者誤按 F5 可恢復最新未完成草稿，並能區分「已保存在此裝置」與「已備份至雲端」；伺服器使用量由明確上限控制，不隨按鍵數量線性成長。

### Human Decision Brief

- 2026-08-17 使用者確認：必須解決 F5 造成的會議草稿遺失，且必須控制伺服器成本。
- 2026-08-17 使用者確認：手機版不開放會議紀錄功能；不建立手機會議編輯、復原或保存狀態 UI。
- 保留現有「存草稿」與「發布」語意；自動復原不得自動發布。
- `SPEC-010` 的桌機／筆電限定為目前手機邊界依據；`SPEC-005` 早期 Mobile 右側欄設想視為歷史方向，不是 DEV-069 現行契約。

### 主要流程

1. 使用者在桌機／筆電會議紀錄編輯器輸入內容。
2. 系統先寫入本機可復原快照，不發送伺服器請求。
3. 符合內容已變更、最小間隔與最大過期條件後，只將最新草稿送往輕量雲端 checkpoint。
4. 誤按 F5 後，系統在相同帳號、workspace 與 board 下恢復較新的本機草稿，並顯示復原結果。
5. 手動「存草稿」會立即完成雲端儲存；「發布」才進入正式紀錄與 RAG lifecycle。

### Current Scope

- 桌機／筆電會議紀錄的標題、內容、與會者、task links、會議活動 buffer 與必要草稿識別資訊。
- 本機即時快照、F5 復原、過期清理、登出清理與 terminal action 清理；meeting mode 持續期間即使雲端已確認仍保留最新本機快照。
- 輕量雲端 checkpoint，只儲存最新草稿，不建立每次輸入版本歷史。
- 保存狀態的桌機 UI 只在需要使用者注意時顯示：「已備份至雲端 HH:mm」、「雲端備份失敗，本機內容仍安全」；正常本機保存不另佔用畫面列。
- 離線期間合併成單一最新快照，重新連線時最多補送一份。
- 維持 draft 不產生 RAG document version、chunk、sync job 或 embedding；發布時才依 content hash 進入現有 RAG 流程。

### Out of Scope

- 手機版會議紀錄入口、編輯器、本機復原、雲端備份狀態與會議流程驗收。
- 多人即時共編、跨裝置文字合併、每次輸入版本歷史或完整事件溯源。
- 每次按鍵即呼叫雲端儲存，或用現有完整 `saveDraft()` 作為高頻自動儲存。
- draft 期間觸發 AI 整理、RAG、embedding 或重建所有 task links。
- 不含 schema／migration、production 操作、部署或 release。

### Frozen Implementation Contract

- 本機層：500ms debounce 同步產生 sessionStorage emergency copy 與 IndexedDB v1 durable snapshot；TTL 7 天，以 user/workspace/board/draft 分區。latest IndexedDB 成功後保持內部 committed state，但正常本機保存不顯示狀態列；只有 degraded、error、conflict 等需要注意的狀態才顯示提示。
- F5 restore：auth 與 scope ready、record load settle 後取兩種媒介較新有效值；離線仍恢復。remote published 或 remote newer+different 時不得覆寫，提供「本機另存新草稿／使用雲端／稍後決定」，不做 merge。
- 雲端層：首個 checkpoint 需 idle 20 秒；持續輸入最晚 5 分鐘；任兩次 attempt 至少 180 秒；rolling 60 分鐘最多 20 attempts；單次 payload <=512KiB；single-flight、latest-only、3m/5m/15m/30m backoff。
- 同瀏覽器多 tab 以 Web Locks、localStorage lease/ledger 協調；跨裝置全域 20/h 硬限流不在本版承諾範圍，若需要則 re-entry server quota 設計。
- provider-neutral `recordService.checkpointDraft()`：Supabase 每次最多 1 次 `knowledge_records` mutation、0 task-link mutation、0 full reload、0 RAG；Firestore 最多 1 transaction read + 1 write；local-test 0 server request。
- Supabase recovery payload 使用既有 `metadata.projedDraftRecovery`，沿用現有 RLS/grants，不新增 migration、RPC、Edge Function 或 service-role。
- checkpoint 不更新 `draftBaselineSignature`、不寫 undo、不讓 UI 誤判已手動存草稿或已發布；手動存草稿／發布仍走完整既有路徑。
- 手機 authoritative boundary：`coarse pointer || viewport <=640px` 時不 render meeting 入口、list row、editor、restore/conflict/save status，也不執行 snapshot/checkpoint；非 meeting work log 不受影響，390x844 僅負向回歸。

### Repo / Module Impact

- 新增：`meetingDraftRecoveryService.ts`、`recordDraftCheckpointPolicy.ts`、`useMeetingDraftRecovery.ts`、`useMeetingRecordAvailability.ts`、DEV-069 static/browser verifier。
- 修改：`types/index.ts`、`App.tsx`、record/auth stores、dataBackend、Supabase/Firestore/local-test record adapters、MainLayout、Sidebar、RecordsView、RecordSidebar、TaskRecordTimeline、record guards、meeting workflow、package scripts。
- 不新增 runtime dependency；使用 browser native IndexedDB、sessionStorage、Web Locks / localStorage lease。

### RD Work Packages

1. WP1：型別、signature、validator、IndexedDB/sessionStorage 與純 checkpoint policy。
2. WP2：store subscription、page lifecycle、restore/conflict、terminal cleanup。
3. WP3：local-test、Supabase、Firestore adapter 與可稽核 request/RAG cost seam。
4. WP4：桌機單一狀態位置、產品化錯誤、共用手機 availability hard guard。
5. WP5：targeted verifier、既有 meeting regression、1440/1024 rendered QC、390 negative QC。

### 驗收方向

- 桌機 1440x900 與筆電 1024x768：輸入後立即 F5，標題、內容、任務關聯與必要會議 buffer 完整恢復，不得自動發布。
- 本機快照完成前不得誤顯示「已保存在此裝置」；雲端確認前不得誤顯示「已備份至雲端」。
- 模擬一小時持續輸入，自動 checkpoint 不超過 20 次；每次按鍵不產生伺服器請求。
- 模擬離線十分鐘後 F5 仍可復原；重新連線後僅補送最新快照一次，不重播中間版本。
- draft 內容變更期間，RAG job、document version、chunk 與 embedding 增量均為 0；發布後才依有效 content hash 進入現有同步流程。
- 手機 390x844 只做負向回歸：不出現會議紀錄入口、編輯器或保存狀態；不執行手機會議紀錄功能驗收。
- 雲端儲存失敗時，桌機 UI 必須說明「本機內容仍安全」與可恢復路徑，不得顯示 raw HTTP 或 API 錯誤。

### 限制與 Re-entry Trigger

- 7 天本機保留、3 分鐘最小 attempt 間隔、5 分鐘持續輸入上限、20 attempts/hour/browser-account 與 512KiB payload 已固化為本版工程決策；更短跨裝置 RPO 或全域硬 quota 必須連同成本模型重新決策。
- 不做即時共編或跨裝置 merge；若未來開放同一草稿多端同時編輯，另立 conflict/version contract。
- 若公司安全政策禁止 IndexedDB/sessionStorage 保存會議內容，停止 WP1 並 Human Re-entry；不得暗中退化為高頻 server write。

### 文件成熟度與下一步

- `SPEC-069` 已固化資料封包、狀態機、restore/conflict、provider adapter、成本計數、失敗恢復、手機排除、repo impact 與 RD work packages。
- `QA-DEV-069` 已定義 25 項 required cases、provider request/RAG cost evidence 與 rendered QC；P0/P1 readiness gap 為 0，可直接派 RD。
- 下一步：RD 依 WP1→WP5 實作並交 QA/QC；未通過 QC 前不得標 Implemented / PASS，未走 release gate 前不得部署。

## DEV-081：手機看板 A／B 2～3 倍閱讀尺寸與雙指切換

### 2026-08-24 `4a947ef` 階層回歸修復與提交盤點

- 根因：`4a947ef` 將 `KanbanChecklist` 原本全 viewport 的 inline `paddingLeft = depth * 14 + 4` 改成 `--kanban-checklist-depth`，但當時只有手機／touch selector 會消費該變數，造成桌機父子任務 computed `padding-left` 同為 `0px`。
- 修復：保留共用 `KanbanChecklist` 與單一深度變數，在全域 `.kanban-checklist-item` 建立唯一的 depth-to-padding 規則；桌機／手機緊湊 fallback 為 base `4px`、每層 `14px`，手機放大只透過既有 token 覆寫為 base `10px`、每層 `35px`，沒有新增桌機或手機分支元件。
- Prevention：DEV-081 static verifier 新增「consumer 必須位於 mobile media 之外」契約；browser verifier 新增同一卡片 depth 0／1 的 computed padding 與 title X 差，並增加 `QA-081-R10` desktop hierarchy case。
- Rendered evidence：1024×768 desktop=`4/18px`、delta=`14px`、title delta=`14px`；390×844 compact=`4/18px`、delta=`14px`；390×844 large=`10/45px`、delta=`35px`。三種模式均由真實 localhost DOM computed geometry 量測。
- 提交盤點：該提交共 146 files、`+5308/-741`，混合 DEV-076～079、DEV-081～082、TaskDetails autosave、realtime 與 local-origin test infrastructure。逐一檢查 production source deletion／replacement 後，唯一確認的產品回歸是本次桌機 hierarchy indentation；另確認一個 QA 缺口（原 `R09` 只驗 mobile toggle／effective size，沒有量父子幾何）與一個 change-isolation 風險（多個獨立 DEV 合併於單一提交，降低 rollback／bisect 精準度）。
- 相關 gate：DEV-076 `12/12`、DEV-077 `6/6`、DEV-078 `5/5`、DEV-079 `6/6`、DEV-081 static `32/32`、DEV-082 contract PASS；遠端 Supabase two-user 與 iPhone／Android physical gates 仍是既有 pending，不列為本提交已確認 defect。
- Engineering gate：`tsc --noEmit`、targeted ESLint、canonical local-origin 478-file scan、`build:test`（2020 modules）與 `git diff --check` PASS。
- Runtime：重用既有 primary `http://localhost:4000/`；卡住的隔離 CLI browser 啟動流程及其 task-owned process 已停止，改用 in-app browser 完成只讀幾何驗證；primary server 保留。

- 文件成熟度：`Implemented / Automated UI PASS`
- 狀態：完成 RD 本地實作／9-case browser smoke PASS／完整 QA 與實機待補／未 Release
- 節點類型：交付點
- 父交付點：DEV-001、DEV-029；DEV-054 為 task drag regression authority
- 原始需求邊界：使用者要求保留手機看板現況 A，新增明顯較大的 B，於看板工作區以雙指放大切 B、雙指縮小切 A；後續明確更正放大幅度至少 2～3 倍。
- 風險等級：Medium（手機核心 UI、多指手勢仲裁、捲動／拖曳幾何與可存取性）
- Spec Impact：`Compatible extension`；不取代 `SPEC-029` Pan-First、`SPEC-054` drag owner，不改 schema、API、permission 或 domain data。

### 問題與產品決策

現行緊湊看板適合總覽，但部分文字與操作面過小。B 不採 12～16px 的微調方案，而是把欄頭、L2／L3+ 標題、日期／標籤、欄寬、卡片內距及主要點擊目標協調放大；六組代表性線性尺寸的 `B/A` 都必須在 `2.0～3.0`，RD 預設基準為 `2.5`。

2.5 倍線性放大約需 6.25 倍面積，因此 B 只顯示局部內容是預期行為。產品以看板內平移、pinch 中點錨定與唯一 scroll owner 維持方向感；不得用縮小幅度換取假總覽，也不得把 App shell 一起放大。

### Authoritative Package

- 產品／RD 契約：`ai-doc/specs/SPEC-081-mobile-kanban-dual-scale-pinch.md`
- QA FMEA／AI UI-only 驗證：`ai-doc/qa/QA-DEV-081-mobile-kanban-dual-scale-pinch.md`
- 既有互動 authority：`SPEC-029`／`QA-DEV-029`、`SPEC-054`／`QA-DEV-054`
- 不新增 ADR；若未來要全 App 連續縮放、browser viewport zoom 或跨模式縮放引擎，再另立決策。

### Implemented Package / QA Evidence

- 新增 `kanbanViewSize.ts`、`KanbanViewSizeProvider.tsx`、`kanbanViewSizeAnchor.ts`，分別擁有純契約／本機帳號偏好、React state與anchor adapter、board scroll capture／restore。
- `App.tsx`負責authenticated provider；`MainLayout.tsx`負責mobile board可見toggle；`BoardView.tsx`以單一canvas ref接合provider、pan broker、drag cancel與root selectors。
- `useMobilePanBroker.ts`是唯一multi-touch owner；`useLongPress.ts`、`useTouchTapGuard.ts`只做defense in depth；`useTaskDragSession.ts`固定暴露reason=`multitouch`的零提交cancel。
- preference key固定`projed-kanban-view-size:v1:account:<encoded-account-id>`，只存本機`compact|large`；不修改`accountPreferencesService`、profiles、schema、API或permission。
- CSS以board-root tokens將A現況與B=2.5倍離散重排；L3 indent改用CSS depth variable。禁止CSS `zoom`、`transform: scale`、全頁touch-action或viewport禁縮。
- 逐檔patch manifest、typed contract、threshold、anchor演算法、failure recovery、S0～S4 slice、commands、artifact與本機feature recovery已寫入`SPEC-081`；P0／P1 readiness gap=`0`。

### 核心契約

- A=`compact/1.0`；B=`large/2.0～3.0`，預設 `2.5`。看板 root 暴露穩定 mode state，工具列提供可見且可存取的 A／B toggle，pinch 不得是唯一入口。
- 手勢狀態機為 `IDLE → PINCH_CANDIDATE → COMMITTED → WAIT_ALL_RELEASE → IDLE`；第二指先取消尚未提交的 tap／pan／long-press，單次 gesture 最多切換一次。
- A→B 需同時達 `d/d0 >= 1.15` 與距離增加至少 24px；B→A 需 `d/d0 <= 0.87` 與距離減少至少 24px。兩指等距平移、門檻內抖動、第三指或 cancel 不得誤切。
- active task drag 後加入第二指時，只能零提交取消 drag，不得 drop 或切模式；modal／input／popover／action rail 等受保護 owner 內手勢不得穿透看板。
- 切換採 layout reflow 與 canonical geometry；不用 CSS `zoom`，不得以視覺 transform 建立第二套 hit-test／drag／overlay 座標。
- 顯示模式僅為同帳號同裝置 preference，不 dirty board／task，不寫 activity log，不新增 schema／API／permission。

### QA 交付與驗收

- QA 已完成 21 項 pre-implementation FMEA，風險包含倍率不足、long-press／drag 雙 owner、pinch release 誤點、browser 原生 zoom 衝突、active drag 誤 drop、stuck state、scroll owner、anchor drift、transform 座標錯位、偏好污染、desktop 外溢與 emulator／真機落差。
- AI 計畫包含 20 項 browser UI-only cases；只允許真實 locator／keyboard／pointer 與 CDP multi-touch 操作，加上唯讀 DOM／geometry／error 收證。禁止直接 store、API、storage、DOM mutation 或 `dispatchEvent` 製造通過狀態。
- Automated browser matrix：320x844、390x844、430x932、844x390、touch 1024x768；desktop 1024x768／1440x900 為 negative boundary。
- iPhone Safari 與 Android Chrome 各需 physical supplemental gate。只有 automated evidence 時，結論最多為 `Automated UI PASS / Physical device pending / 未充分驗證`。
- 本輪 evidence：`npm run verify:dev-081-mobile-kanban-dual-scale-pinch` PASS；browser `QA-081-R01～R09` 全 PASS，artifact=`output/playwright/dev-081-mobile-kanban-dual-scale-pinch/result.json`，console／page／request errors=0；320／430／touch-1024、DEV-029／054 regression 與實機尚未執行。

### 下一步、停止條件與 release boundary

- 下一步：QA／QC 補完 20-case matrix、DEV-029／054 regression 與 iPhone Safari／Android Chrome physical gate；第一個 slice failure 或 scope 升級即停止。
- 任一倍率低於 2.0／高於 3.0、pinch 造成資料異動或誤觸、body overflow、控制項不可用、stuck owner、需停用全頁 browser zoom、需改 schema／API／permission，立即停止。
- 本輪已完成 S0～S4 產品與 verifier 實作，啟動並清理本地 test runtime，執行 pure verifier、typecheck、test build 與 9-case browser smoke；未執行完整 20-case QA、實機、commit、push、PR、merge、deploy、production data 或 release。

## DEV-082：看板多人即時同步

- 文件成熟度：`Implemented / Local QA-QC PASS`
- 狀態：本地實作完成／remote migration 與 authenticated two-user smoke 待 release gate／未 Release
- 節點類型：交付點
- 父交付點：DEV-026、DEV-036
- 是否計入產品交付完成：是（Remote Gate Pending）
- 原始需求邊界：不同已授權使用者同時開啟同一看板時，任務與其可見協作資料需自動同步，不要求重新整理。
- 風險等級：Medium（共享資料即時訂閱、publication、跨使用者一致性；正式 migration 屬 High gate）
- Spec Impact：`Intentional extension`；沿用 Supabase、現行 RLS、partial update 與 optimistic UI，不改 role capability 或資料欄位。

### 效用決策與範圍

現有產品已使用 Supabase Postgres Changes client channel，但 migration history 沒有 publication contract，且 callback 對每個事件平行整板重讀。相較另建 Broadcast trigger／private topic／Realtime Authorization，補強既有 Postgres Changes 的導入成本與回歸風險較低，能最快取得目前團隊規模所需的同步效用；未來若 event volume、授權檢查成本或延遲超過 gate，再以 Broadcast 作 re-entry。

ADR not needed：本輪不更換 provider 或既有 realtime 架構，只把現行 Postgres Changes 補到可運作且可驗證；Broadcast 是規模門檻觸發後的 future re-entry，不是本輪互斥架構決策。

本 DEV 包含 task、dependency、tag assignment、workspace／board metadata、member／role／profile 的現行 channel tables；不包含 presence、逐字共編、CRDT／OT、離線 merge、欄位鎖或版本歷史。同一欄位同時寫入仍由資料庫最後提交者生效。

### Authoritative Package / Implemented Package

- `ai-doc/specs/SPEC-082-board-realtime-collaboration.md`：資料流、race closure、single-flight、failure recovery、migration、驗收與 release boundary。
- `supabase/migrations/20260820080310_board_realtime_collaboration.sql`：以 `pg_publication`／`pg_publication_tables` 可重複檢查後，把現行 subscription tables 加入 `supabase_realtime`；不改 RLS。
- `src/utils/coalescedAsyncRefresh.ts`：40ms burst coalescing、single in-flight、one trailing read 與 cleanup cancellation。
- `useSupabaseSync.ts`：active board subscription、`SUBSCRIBED` 後一致性讀取、tag assignment、unfiltered hard DELETE 補抓、online／visibility recovery。
- `useTagSync.ts`／`useMemberSync.ts`：同一 scheduler 與 subscription race closure，避免 task 已更新但標籤或成員顯示停留舊狀態。

### QA／QC Evidence

- `npx tsx scripts/verify-dev-082-board-realtime-sync.ts`：burst coalescing、single-flight + trailing read、cleanup、subscription race、DELETE／tag coverage、publication contract PASS。
- `npx tsc --noEmit`、targeted ESLint、`npm run build:test`、`git diff --check` PASS。
- Rendered QC：重用 `http://localhost:4000/` primary runtime，DEV-081 browser 390x844、844x390、1024x768 共 9/9 PASS；console errors=0、page errors=0、HTTP 4xx/5xx=0，最新 screenshot=`output/playwright/dev-081-mobile-kanban-dual-scale-pinch-1787213265640-final.png`。
- QC 結論：本地程式與 rendered app `PASS`；因 local-test backend 不會啟用 Supabase hook，且本輪沒有兩個 authenticated Supabase 測試帳號，遠端 two-user 行為為 `未充分驗證`，不得等同 production ready。

### Spec Drift／Runtime／Release Boundary

- Spec Drift：`In sync`。SPEC-082、migration、三個 sync hooks、scheduler 與 verifier 一致；既有 App／BoardView 工作中變更未被覆蓋。
- Runtime：只重用既有 primary `localhost:4000`（listener PID 18288）；Playwright session 已由 runner 關閉，沒有新增 cleanup obligation；primary runtime 維持運作。
- 未執行 commit、push、PR、merge、Supabase remote migration、deploy、production data 或 release。下一步必須進 deployment/release gate，先 test project 再 production。

## DEV-083：正式發版環境隔離與 artifact 完整性閘門

### 2026-09-21 風險分級修訂（目前工作）

- 來源：使用者要求評估 deployment-release-gate 是否過重，並核准「請執行修改」。
- Spec Impact：`Intentional replacement`；同步 ADR-037、Level 3 runbook、SPEC-083、QA-DEV-083 與直接索引。以下原三 phase／credential policy 紀錄保留歷史；現行規則以本修訂與 SPEC-083 的 direct 契約為準。
- 成熟度：`RD Implementation Ready`；owner 為本輪 RD，branch `持續優化3`，起點 `8931ba0`；本輪保留未提交 diff 供檢視。
- 範圍：同 release 入口新增 direct、重用 sealed env/artifact/recovery/canonical checks、維持 protected phases、加強 Level 3 evidence 内容檢查；skill 只加流程過重的辨識與授權邊界說明。
- 驗收：快速路徑無 Level 3/candidate/local server/未受影響的 backend gates；錯 env/target/artifact 仍阻擋；缺 feature check 不得 complete；重驗不重建／重部署；protected 負向案例保持拒絕。
- 驗證：QA-DEV-083 本機 doubles 61/61 PASS、edge-key regression PASS、targeted ESLint／Node syntax／whitespace PASS；本輪為 RD 自我驗證，沒有獨立 QC 或真實 direct 雲端證據。
- Spec Drift：`In sync`；ADR-037、runbook、SPEC-083、QA、程式及索引採相同快速／保護邊界，缺功能證據保持 pending。部署 workflow 已本機實作，正式使用時仍需另有該次部署授權。
- 範圍外：既有 GoalView／其測試修改、app logo 已有提交及原發布作業。全域 skill 不屬 ProJED Git，單獨列檔案邊界。

- 文件成熟度：`Implemented / Released / Permanent Credential Unrecoverable Policy`
- 狀態：P0＋P1已實作並發布；Edge Functions新key遷移與legacy停用完成；DEV-083 retired credential set 已由使用者永久判定不可回收，strict gate改採 project-bound policy waiver
- 節點類型：交付點
- 父交付點：無（Release Governance；相容延伸 ADR-037）
- 是否計入產品交付完成：是（實作與 QC 通過前不得計為已交付）
- 原始需求邊界：使用者確認執行P0＋P1並不做P2；P0＋P1程式與開發文件已完成，P2不納入。
- 風險等級：Medium implementation／Lane 2 release；正式Edge Function與legacy停用為Lane 3；歷史 PAT 值不可回收為已接受High residual risk，現行 credential active probe仍保留
- Spec Impact：P0＋P1為 `Compatible extension`；2026-08-26使用者以`Intentional replacement`明確核准 DEV-083 retired credential set 的永久 policy waiver，僅對該 credential set 缺值時不再阻擋，其餘candidate、activation與canonical smoke保留。
- 規格／驗證權威：`ai-doc/specs/SPEC-083-production-release-environment-integrity.md`、
  `ai-doc/qa/QA-DEV-083-production-release-environment-integrity.md`

### Human Confirmed Execution Boundary

- Current phase：P0環境／artifact fail-closed與P1入口已完成；sealed release `20260821144058-509110`通過candidate後啟用正式Hosting，canonical smoke PASS。
- Credential phase：`calendar-feed`／`match_project_knowledge`已改用新key、部署與停用legacy均完成；使用者於2026-08-26確認 DEV-083 retired credential set 永久不可回收，policy 綁定production project ref，現行 PAT／publishable／secret key 仍保持 active probe。
- P2：使用者明確不採用；不建立CI workflow、protected environment、IAM或direct-deploy技術封鎖。
- 必要人類決策：本次production activation go/no-go已由使用者確認；未發生額外re-auth／2FA。
- 本機一次性 env profile migration 已提供 `npm run migrate:test-env-profile`；目前 dry-run 因 `.env.local` 與 `.env.test.local` 的 `VITE_DATA_BACKEND` 值不同而 fail-closed，未自動覆寫，需人類先決定保留哪個 test profile。
- 成本：P0＋P1沿用既有 Firebase Hosting／Supabase／Playwright，不新增固定月費；candidate／activation仍可能消耗既有 Hosting preview quota與網路流量。
- 本輪已完成local、candidate與canonical production驗證；credential policy 已納入 release gate，strict check 在缺少既定 retired credential set 值時可通過，但不得套用到新 project 或新 credential generation。

### 問題、影響與使用者價值

2026-08-20 18:05 的 Firebase Hosting 版本 `d8b523` 將測試 Supabase project
`fhisnnufoeulxqrchldf` 寫入 production bundle `assets/index-DG4UDv9H.js`；Google OAuth
因而使用測試專案的 callback 設定，登入後導向 `localhost:3000`。2026-08-21 09:09 已將
Hosting rollback 至 2026-08-20 12:10 的 `1a798e`，正式站改載
`assets/index-DcU8rMpv.js`、只包含 production project
`knodlkxqpcqyrtgwpdst`，OAuth callback 與登入後資料載入 smoke 通過。

Rollback 只修復目前事故，未改變造成錯誤的發版機制。本 DEV 的使用者價值是：任何正式發布在
啟用流量前，系統都能客觀證明 build 使用正確 production 環境、部署的是同一份已驗證 artifact，
且 OAuth 最終回到正式網域；錯誤環境應自動阻擋，而不是依賴發布者人工注意。

使用思考習慣：#多層次分析、#效用理論、#可驗證性

### 已確認根因與控制失效

| 層次 | 已確認事實 | 控制失效 |
|---|---|---|
| 症狀 | Google 登入後跳到 `localhost:3000` | 正式站使用了錯誤 Auth 專案 |
| 直接原因 | production JS 內嵌 ProJED-TEST Supabase ref | build artifact 沒有環境身分檢查 |
| 作用機制 | `p7-release-gate.mjs` import `load-local-env.mjs`，再把污染後的 `process.env` 傳給包含 `verify:source`／Vite build 的所有 child process | 測試驗證與 production build 共用同一個可變 process environment |
| 貢獻因素 | 通用 loader 依序讀取 `.env.p8.local`、`.env.local`、development／production local 與 `.env`，並把 `VITE_SUPABASE_*` alias 成 `SUPABASE_*` | 沒有 profile allowlist、環境一致性 invariant 或 cross-profile rejection |
| 漏檢原因 | 現有 production auth verifier 檢查 auth mode／test credentials 清除，browser smoke 檢查 app shell／asset／console，但未驗證 bundle 中實際 Supabase ref、redirect 與 callback 最終 Location | gate 證明「build 可運作」，沒有證明「build 屬於 production」 |
| 系統性根因 | staging、production build、remote readiness 與人工確認未綁定同一 artifact identity | release gate 不是 fail-closed、artifact-centric contract |

反事實檢查：若 production build 使用獨立且拒絕污染的環境、artifact 必須通過預期 project／redirect
掃描、OAuth callback 必須回正式網域，則相同的測試 ref 即使存在於本機，也無法進入可部署 artifact；
同類事故會在啟用前被阻擋。

### CAPA／PA 追溯

| 根因 | 立即矯正 CA | 永久預防 PA | 效用判斷 | 驗證證據 | 建議流向 |
|---|---|---|---|---|---|
| 錯誤 artifact 已上線 | Hosting rollback `d8b523` → `1a798e` | 不以 rollback 取代 release gate 修正 | 已恢復服務，但不降低下一次污染機率 | 正式 bundle、Supabase ref、OAuth callback 與登入後 app smoke | QC incident evidence |
| process env 污染 production build | 無追加 production 變更 | 測試 `VITE_*` 移出通用 `.env.local`；release 使用明確 production profile 與 allowlist | 高效益、低 runtime 風險 | 污染注入 negative test、缺 env fail-closed | dev_task／release gate |
| build 與 remote verifier 共用 env | 無 | P7／P8 不得用通用 loader 建 production artifact；build env 與 server-only verification env 分離 | 同時降低錯環境與管理金鑰傳入 Vite 風險 | child env contract、secret boundary test | dev_task／project SOP |
| artifact 身分未驗證 | 無 | build 後掃描 project ref／redirect／forbidden origin，記錄 entry bundle 與 SHA-256 | 可直接攔截本事故 | artifact manifest、forbidden-value verifier | release gate |
| OAuth 只驗證起始 URL或人工旗標 | 安全 cancel callback 已手動驗證 | 自動模擬 OAuth cancel callback，最終 Location 必須為正式網域；evidence 綁定 artifact hash | 不需真實登入或寫資料即可驗證核心風險 | authorize/callback 302 chain | QA plan／release gate |
| staging 證據被誤當 production artifact 證據 | 無 | Level 3 繼續驗證 ProJED-TEST 整合；production artifact 另做 env／artifact／production-bound read-only gate | 保留既有測試效益並消除證據越界 | 各層 artifact identity 與 evidence boundary | ADR-037 addendum／release gate |

### Current Phase Scope（P0＋P1）

- P0：`.env.production`成為production public-env唯一authority；test/local與`.env.p8.local` server env分流。
- P0：Vite使用task-owned isolated envDir與sanitized child env；P7／P8改為per-step server-key allowlist。
- P0：build once後建立release-meta、deterministic manifest/tree hash、project-ref／secret／tamper verifier。
- P0：OAuth manual boolean gate改為不登入、不寫資料的safe cancel callback 302-chain verifier。
- P1：唯一正式入口`release:production`分成prepare、candidate、activate三phase；candidate不可自動activation。
- P1：inactive Firebase candidate與live production都需remote entry hash、release-meta與OAuth provenance。
- P1 remediation：Edge Functions已改讀新publishable／secret JSON key maps，production smoke後已停用legacy；DEV-083 retired credential set 由永久 policy 取代找回要求，並保留現行 credential active probe與 project-bound scope。
- 完整loader、public/server keys、manifest schema、逐檔impact、failure recovery與phase contract見`SPEC-083`。

### Out of Scope

- 不建立CI workflow、protected production environment、Firebase credential owner或IAM/direct-deploy限制（P2）。
- 不修改DB schema、RLS、migration、正式資料、Supabase Auth dashboard、Google OAuth scope或登入UI。
- 不把ProJED-TEST的localhost redirect視為錯誤；錯誤是production artifact指向test project。
- 不以硬編碼URL、擴大redirect allowlist、教育訓練或人工checklist作為唯一PA。
- 不自動rollback；post-deploy失敗由release gate保留previous version並回到go/no-go決策。

### Final Acceptance Summary

- Conflicting parent env、缺production key、錯Supabase ref／redirect／Firebase target都在build或deploy前失敗。
- `.env.local`不得影響sealed build；`.env.p8.local`的service role／DB password／PAT不得進入Vite或artifact。
- production artifact只允許`knodlkxqpcqyrtgwpdst`與`https://projed-cc78d.web.app/`的resolved identity；
  app-owned local origin、test ref或test credential literal命中即失敗，vendor generic localhost不得假陽性。
- manifest tree hash可重算，任一byte改變即使candidate／activate失效；不得自動修manifest或rebuild接續證據。
- OAuth authorize→safe cancel callback最終Location回正式origin，不需真實登入或資料寫入。
- prepare沒有remote side effect、candidate不啟用live、activate缺獨立approval release ID必須失敗。
- canonical smoke驗證HTTP／asset、app shell、errors、remote hashes、release-meta、Supabase ref與OAuth callback。
- P2不得出現在code/config；manual direct deploy仍可繞過P1，列為使用者已接受殘留風險。
- 本次永久 policy 僅對 `scripts/release/credential-rotation-policy.json` 明列的 DEV-083 retired credential set 生效；strict gate 對該 set 缺值時通過，提供值時仍探測，其他 project／generation／release gates 不受豁免。

### RD Slices、QA/QC 與 Evidence

- S0：先建立process-env、local-env、secret、tamper、OAuth與phase negative fixtures。
- S1：production contract、local/server loader與sanitized child env。
- S2：sealed build、release-meta、manifest與artifact verifier。
- S3：OAuth safe cancel self-check與production-bound adapter。
- S4：`release:production` prepare／candidate／activate orchestration與browser provenance。
- S5：依`QA-DEV-083`完成local mandatory matrix、Spec Drift與QC handoff；第一個失敗即停止。
- S6：Function rollback snapshot、新key部署／smoke、legacy停用／readback已完成；Management PAT歷史值以永久不可回收 policy 收斂，現行 credential active probe與 strict gate evidence 已通過。
- Evidence root：`output/release/dev-083/<release-id>/`；generated artifact/evidence不加入Git，secret不落盤。

### 文件、執行與 Release Boundary

- RD Readiness：`PASS`。P0＋P1具repo/file impact、env/manifest/phase contract、failure recovery、QA FMEA、QC cases、stop conditions與evidence path；S0～S5及受控release已完成。
- ADR：不新增。DEV-083保持ADR-037 compatible extension，Level 3 authority、provider與activation ownership未改。
- Release Feasibility：現有Firebase Hosting/Supabase能力足夠，不需新固定月費；實際release屬Lane 2，
  仍需Layer 1-2、targeted Level 3、inactive production candidate、獨立activation decision與canonical smoke。
- 實作與證據：`npm run verify:source` PASS（lint 0 errors／tsc／sealed build／既有 Supabase static、migration alias、calendar、core regression、P9 gate）；
  `npm run verify:dev-083-production-release-gate` PASS（19項 local fixture／negative／sanitized runtime child／credential evidence mode／full-manifest remote hash／supported command contract／live-channel snapshot與phase safety；QA-083-01～05 local PASS）；
  `npm run verify:production-artifact` PASS（最新 manifest tree／contract／ref／secret／tamper scan）；
  `npm run verify:dev-083-oauth-cancel` PASS（valid／invalid synthetic 302 chain）；`npm run verify:dev-083-layer2` PASS（exact artifact browser／provenance／cleanup）；`node scripts/p8-preflight.mjs --strict` PASS、`npm run verify:production-bound-readiness` PASS。`node scripts/p8-credential-rotation-check.mjs --strict` PASS（policy `DEV-083-retired-credential-set-20260826`；current keys active，retired set 缺值以`permanently-unrecoverable`通過）；flags=false fixture亦 PASS。
- Release evidence：commit `4ee8bf8024daf3c7a92a208c733404d7cc63058a`、release `20260821144058-509110`、tree `c8abe0ce...b113c54`；candidate `https://projed-cc78d--production-candidate-k86qbpc8.web.app`／version `880dfc3bbbc5d8b3`，live version `ca48cc7d514432d8`。
- Candidate與canonical均39/39 entries hash、release-meta、browser root、console/page/network、OAuth callback PASS；既有authenticated Chrome session重載後留在canonical URL、工作區與真實資料可見、無visible alert／inline error／localhost。回滾reference為version `93c2a80ddc1a798e`。
- Generated evidence：`output/release/dev-083/20260821144058-509110/{risk-acceptance,candidate-evidence,activation-evidence}.json`（gitignored、無secret）。

## DEV-089：全域工作台權威任務搬移交易

- 文件成熟度：Rework 1 `RD Implemented / Local QA-QC PASS`；2026-08-25 實作／TEST／Level 3 為歷史 baseline
- 狀態：Production Reopen／Local Rework PASS／Supabase TEST與Level 3待執行／P0 Stop-Ship／未 Release
- 節點類型：開發點
- 父任務：DEV-086、DEV-039
- 是否計入產品交付完成：否（RD local完成；production 反向 flow仍是既知失敗，release gates未通過）
- 風險：P0 資料 ownership 一致性
- Spec Impact：`Compatible corrective amendment + Intentional replacement`；保留 SPEC-089 v1 的 transaction/security invariants，以 v2 intent command 取代 generic placement batch 與 client sibling order。

### Production reopen 事實

- 2026-08-26 production 真實操作「未歸位→看板」顯示 `歸位失敗，任務已保留在未歸位。`。
- Browser error：`Task placement transaction must cross the unplaced ownership boundary.`
- operation ledger 本次紀錄為 0，故 defect 位於 RPC 前的 client normalization／validation，不是 DB permission 或 rollback。
- canonical task 仍在未歸位，目的看板 identity 正常，無資料遺失。
- 直接 root cause：`buildTaskParentIndex` 只以 `parentId || 'root'` 分組；`normalizeTaskMoveUpdates` 因而夾帶不同 workspace／board root siblings，形成 mixed ownership batch。
- 桌機／手機共用 path，不能定義為 mobile-only hotfix；Level 3 先前只驗看板→未歸位，coverage 不完整。

### Rework 1 RD handoff contract

- 架構：`shared DropIntent → MoveTaskSubtreeCommand v2 → single Supabase atomic transaction → canonical placement/order result → frontend apply`。
- `TaskOwnershipRef` 區分 `board(workspaceId, boardId)` 與 `account_unplaced(auth.uid)`；`PlacementScope=ownership+parentId`，未歸位保持帳號級單一全域 lane，placement／reorder 不得再用 parent-only index。
- cross-boundary client 只送 root、exact subtree IDs、source、destination parent、anchor、before/after/append；不得送 task content、generic `BatchNodeUpdates` 或目的 sibling patches。
- server 鎖定 exact source subtree及 source／destination direct siblings，驗證 anchor scope、permission、hierarchy、idempotency，依穩定 scope 順序取 lock 並計算 dense order，在單一 transaction 內寫目的、刪來源、activity與 ledger result。
- 新增 forward-only v2 migration，不修改已套用 v1 migration；v1 不得成為新 UI path fallback。
- pending／failure／unknown 保留既有來源穩定與 success-effects-only；不改雙向拖曳、500ms mobile gesture、定位線、已歸位唯讀或視覺排版。

### RD work packages

1. WP1：`taskDropIntent.ts`／`taskDragCommit.ts` 導入 scope-safe index，補 randomized multi-board property test。
2. WP2：新增共用 `taskPlacementCommand.ts`，建立 intent→command 唯一 adapter。
3. WP3：`useWbsStore.ts` cross-boundary durable owner 改送 v2 command，成功才套 canonical result。
4. WP4：Supabase service／types 新增 v2 RPC adapter，移除新 path 的 v1 fallback。
5. WP5：建立 `20260826083940_dev_089_scope_safe_task_placement_command.sql`，完成 ledger amendment、locks、ordering、RLS/grants。
6. WP6：補 source/property、DB01-DB04、桌機／手機 rendered UI、Level 3/4 雙向 gates。

### Authoritative package

- CAPA：`ai-doc/reports/CAPA-20260825-task-placement-disappears-on-mobile.md`
- RD contract：`ai-doc/specs/SPEC-089-authoritative-task-placement-transaction.md`
- QA plan：`ai-doc/qa/QA-DEV-089-authoritative-task-placement-transaction.md`
- QC verdict：`ai-doc/qc/QC-DEV-089-authoritative-task-placement-transaction.md`
- Historical v1 migration：`supabase/migrations/20260825093621_dev_089_transactional_task_workbench_placement.sql`
- Implemented v2 migration：`supabase/migrations/20260826083940_dev_089_scope_safe_task_placement_command.sql`

### QA／QC acceptance 與 stop conditions

- Property：至少 1,000 組 multi-workspace／board／parent fixtures，所有非 affected scope deep equal。
- DB：TEST backup、migration/RLS/grants、兩方向／before／after／append／跨 workspace、rejection、replay、parallel placement 全部 PASS。
- Browser：desktop 與 390×844 mobile 都要真實拖曳「看板→未歸位→同看板」及「未歸位→另一看板」，每步 canonical／ledger／reload readback。
- Level 3／Level 4 必須同 artifact 雙向完成；單向 evidence 不得判 PASS。
- v1 fallback、generic patches、parent-only index、跨 scope mutation、missing readback、migration mismatch、visible error、partial/duplicate/lost task 任一出現即 stop-ship。

### Rework evidence、historical baseline 與 release boundary

- 2026-08-26 RD：WP1-WP5 已完成；cross-boundary desktop/mobile 共用 `MoveTaskSubtreeCommand v2`，client不再送 sibling patches；server 回 canonical placement，並以 exactly-one-source／canonical moved IDs postcondition fail-safe rollback。
- Source/property：DEV-089 static contract PASS；seed `0x5908926` 的1,000組 multi-workspace／board fixtures雙向 PASS；DEV-039、DEV-068、DEV-086 targeted regression PASS；TypeScript與ESLint 0 error。
- Local DB：可丟棄 PostgreSQL 18 instance 完成 migration compile、root/nested雙向、dense order、same-operation replay、immutable mismatch、來源零殘留與canonical moved IDs完整；runtime已停止、port 55489釋放、資料目錄移除。此證據不等於Supabase TEST/RLS/concurrency。
- Rendered UI：desktop、390×844、320×844成功路徑PASS；390×844完成看板→未歸位→跨工作區另一看板；DEV-089 fault injection證明來源三層子樹保留、目的0、parent chain preserved、transient/pending清空。localhost:4000 runtime已停止並確認釋放。

- 2026-08-25 Local、TEST DB01-DB03、commit `60907d3` 單向 Level 3 保留作 v1 baseline，不代表 Rework 1 或 production通過。
- 2026-08-26 production reverse flow 是目前最高權重 evidence，QC 判定 FAIL、CAPA ineffective。
- 本文件只授權 RD 依契約實作與送驗，不授權 production migration、deploy 或 data mutation。
- 重新進入 release 前，必須 reconcile repo／production migration history，再由獨立 deployment/release gate 執行 backup、migration、deploy與 Level 4。
- 結論：`RD Implemented／Local QA-QC PASS；Supabase TEST DB/RLS/concurrency與Level 3 NOT RUN；Production known FAIL；Production Stop-Ship`。

## DEV-094：免匯入直接會議速記

- 文件成熟度：`RD Implementation In Progress / Human Confirmed / static＋pure＋browser smoke PASS / QA・QC NOT RUN / 未 Release`
- 狀態：開發中／implementation smoke PASS／待 QA・QC
- 節點類型：開發點
- 父交付點：DEV-020
- 是否計入產品交付完成：否
- 原始需求邊界：`USER-20260828-MEETING-DIRECT-NOTE-WITHOUT-IMPORT`、response annotation 1
- 風險等級：Medium（改變使用者可見主要互動、焦點與保存入口，並新增跨會議 cutoff metadata／query boundary）
- Spec Impact：`Compatible corrective addendum + intentional meeting-import interaction replacement`

### 問題與使用者價值

使用者不一定需要匯入專案變化，但目前 pending `匯入` 的主色樣式與 `速記 -> saveDraft` 的隱含 command，讓未先操作匯入的使用者點擊速記後看不到相符結果。目標是讓會議草稿從建立當下即可直接輸入，同時保留匯入、AI整理、存草稿、發布與離開防呆。

2026-08-28 已完成 WP-094-A～E 的第一版產品 wiring：metadata／cutoff／stable-ID pure contract、exclusive activity boundary、focus token、meeting one-click／custom UI、原子內容＋metadata append、publish-only cutoff projection、local-test／Supabase adapter與 static／browser smoke verifier；尚未宣稱完整 QA/QC 或 release。

2026-09-01 最新 UI refinement：meeting 匯入改為內容區第一層單一 `匯入專案變化` 入口，點擊後以覆蓋式第二層提供 `帶入上次會議後變更`／`自訂日期`；自訂日期表單在第二層內切換，第一層排版維持不變。
同日補充：會議模式不再顯示 `關聯任務` 管理入口；個人工作紀錄的任務關聯操作維持。
同日補充：移除會議與工作紀錄底部控制列的 `目前狀態／草稿` 摘要；會議模式將 `存草稿` 與分享範圍合併為同一列，流程與保存結果沿用既有 workflow／就地回饋。

### Human Confirmed 方案

- 只有正常新建 meeting draft 時自動聚焦內容編輯器；existing／recovery／conflict／dialog 不得被搶焦點。
- `速記` step 點擊只聚焦內容，不執行存草稿。
- `匯入` 保留第一格並改用次要選用樣式；預設點擊直接匯入目前看板「上一筆已發布且成功匯入的截止時間（不含）→本次點擊時間（含）」；首次沒有前次截止點時，從本次會議記錄時間往前七天開始。預設路徑不顯示設定、預覽、確認或跳過面板，固定六天方案淘汰。
- meeting import 的第一層只顯示 `匯入專案變化`；點擊後以不改變第一層排版的覆蓋式第二層呈現預設匯入與 `自訂日期`，自訂日期欄位在第二層內切換並可返回或關閉。
- `存草稿` 移到會議內容編輯器下方成為獨立次要文字按鈕；`發布` 只保留 workflow 入口；保留空白草稿可存契約。
- 加入完全不點匯入也能輸入、存草稿、AI整理及發布的回歸驗證。
- 相同來源防重複；成功後只顯示 `已完成`，不顯示區間、筆數或匯入專用撤銷；無資料或失敗時不得改動草稿。既有編輯器通用 undo 能力不主動移除。
- 匯入內容附加在現有內容最後方，完成後游標位於區塊後方；再次匯入只加入尚未匯入的新事件，不覆蓋或重複既有內容。
- 會後十二小時是 soft window；期間與逾時後皆可再次匯入 delta，不封鎖、不自動發布。
- 只有含成功匯入事件的會議紀錄發布後，才以最後成功匯入時間推進同看板下次預設起點；開啟、存草稿、未匯入、查無資料、失敗或撤銷均不得推進。
- 預設一鍵動作文案固定為 `帶入上次會議後變更`；這是簡化顯示名稱，實際起點仍是同看板上次已發布成功截止點。
- `自訂日期` 是低頻次要入口，不得成為預設匯入的必經步驟；有效自訂範圍成功加入至少一筆事件並發布後，自訂結束時間一律取代下次截止點，即使範圍不連續或使截止點往前調整。
- 自訂範圍造成缺口或截止點倒退時不警告、不確認、不阻擋；預設與自訂匯入成功後都只顯示 `已完成`，不揭露區間、筆數或匯入專用撤銷。此為 15C／16C accepted risk，取代先前 6A 的可見成功回饋部分。

### RD Entry Contract

- UI Entry：MainLayout `新增會議記錄` 與 RecordsView／RecordSidebar `補一筆會後紀錄`；只有 guard 完成後真的建立新 meeting draft 才自動 focus。existing／recovery／conflict／dialog 不發 focus token。
- Normal delivery：one-click capture time → refresh board records → resolve published cutoff → `(start,end]` activity query → stable event ID delta → AI synthesis → protected block＋metadata atomic append → draft save／publish → reload 後供下一 meeting baseline。
- Metadata：沿用 `KnowledgeRecord.metadata.meetingProjectChangeImport` v1；draft只保存 batches，publish payload 才寫 `effectiveCutoffAt`。未知 schema／wrong board／非法 timestamp／缺 event ID fail closed；沒有 DB migration/backfill。
- Query API：`ActivityEventListQuery.startBoundary?: 'inclusive'|'exclusive'`，default inclusive；DEV-094 使用 exclusive，end維持 inclusive。local-test `>`、Supabase `.gt()`；Firebase activity仍 explicit empty，不得假成功。
- Focus API：meeting workflow capture command 改 `focusContent`；store提供 ephemeral `contentFocusRequestId`，editor只在 token改變時 focus/select end。點 `速記` request count=0。
- Recovery：draft save／checkpoint／F5可 round-trip batches但不生效；editor undo回到 `beforeContentSignature` 使 batch失效；AI成功才標 `ai_integrated`；publish failure／record undo／archive都不能作 baseline。
- Scope：meeting composer初始焦點、`帶入上次會議後變更`、自訂日期、周會 cutoff、十二小時 soft window、末端附加／delta-only、防重複、content-below save／workflow publish、免匯入回歸。
- Out of Scope：重做整條 workflow、移除 import step、增加新模式、改 work-log 匯入、改 project-change allowlist／AI output、擴張 Firebase activity、解禁手機會議、deploy／release。

### 逐檔影響與 work packages

- `WP-094-A Pure contract`：`src/types/index.ts`、新增 `src/utils/meetingProjectChangeImport.ts`、`src/utils/projectChangeImport.ts`；完成 metadata parser、cutoff/window、stable-ID dedupe、undo reconciliation與 publish projection。
- `WP-094-B Store／Focus`：`src/store/useRecordStore.ts`、`src/utils/meetingRecordWorkflow.ts`、`src/components/Records/RecordContentEditor.tsx`；完成 atomic apply、signature、AI integration、publish-only cutoff與 focus token。
- `WP-094-C UI`：`src/components/Records/RecordSidebar.tsx`、新增 `MeetingProjectChangeImportControl.tsx`；完成 two-layer one-click／custom disclosure／secondary tone／minimal feedback／bottom actions，隔離 work-log panel。
- `WP-094-D Provider`：`src/services/localTestService.ts`、`src/services/supabase/projedService.ts` 與既有 adapter；只擴 exclusive start，不建 migration／RLS／grant。
- `WP-094-E Verification`：新增 DEV-094 static/pure/browser verifier與 package commands，更新 DEV-020／023 過時的 meeting panel假設，執行 `QA-DEV-094` evidence gate。

Sequencing 固定 A→B→C→D→E；A 未通過不得接 active UI。P0產品決策 gap=0、P1 implementation gap=0；ADR不建立，因 record metadata／provider ownership未改變。

### 驗收方向

- 正常入口新建 meeting draft 後，不操作匯入即可直接輸入。
- `速記` click 只移動焦點，不保存、不改狀態、不遺失內容。
- idle `匯入` 是次要選用訊號；預設點擊後直接加入「同看板上次已發布成功截止點（不含）→本次點擊時間（含）」的事件，首次使用回溯七天，不出現設定／預覽／確認／跳過面板。
- 第一層入口顯示 `匯入專案變化`；第二層預設動作文案為 `帶入上次會議後變更`，只有進入第二層後選擇 `自訂日期` 才按需出現日期範圍控制。
- loading 不可重複觸發；相同來源防重複，成功只顯示 `已完成` 且不顯示區間、筆數或匯入專用撤銷；無資料或失敗時內容不變。
- 匯入內容附加在末端並將游標放到區塊後方；再次點擊只加入新事件，不覆蓋人工文字或既有匯入區塊。
- 會後十二小時內外皆可匯入 delta；不得因逾時封鎖、自動發布或縮短查詢區間。
- 只有含成功匯入事件的紀錄發布後才推進下次起點；存草稿、未匯入、查無資料、失敗與撤銷均不推進。
- 自訂開始不得晚於結束、結束不得晚於操作當下；自訂範圍成功加入至少一筆事件並發布後，不論是否與原截止點連續，一律以自訂結束時間覆寫下次起點。
- 自訂開始晚於原截止點或結束早於原截止點時，不警告、不確認、不阻擋；完成後不額外揭露因此產生的缺口或重疊。
- 獨立 `存草稿` 可保存空白與有內容草稿，失敗保留輸入。
- 不操作匯入時，AI整理與發布只依既有內容條件啟用。
- 既有匯入、AI preserve、發布、未儲存防呆、1440×900／390×844、鍵盤與 visible-error sweep 列為後續 QA/QC 必驗。

### QA／QC 與 evidence

- 可執行計畫：`ai-doc/qa/QA-DEV-094-meeting-direct-note-and-delta-import.md`，含 deterministic fixture、FMEA、TC-094-001～020、ROT-094-001～008、provider boundary、focus／request count、viewport與 evidence JSON。
- evidence path：`output/qa/dev-094/result.json`、`output/playwright/dev-094/result.json` 及 desktop／mobile screenshots；目前已產生 static artifact 與 desktop smoke screenshot，完整 QA/QC evidence 仍 NOT RUN，不得預填 QA PASS。
- required regressions：DEV-020／021／022／023／069／092、TypeScript、targeted ESLint、build:test、git diff check。

### 執行邊界與下一步

- 本輪已完成 WP-094-A～E implementation wiring、provider boundary、static／browser smoke verifier與 package scripts；未新增 migration、未修改 Git index、未套用遠端、未 deploy 或 release。瀏覽器 smoke 重用既有 local-test runtime。
- 下一步補齊 QA-DEV-094 TC/ROT factual evidence並交獨立 QA/QC；不得以 implementation smoke 誤稱完整驗收或可 release。

### 相關文件

- Authoritative addendum：`ai-doc/specs/SPEC-020-record-workflow-redesign-with-project-change-import.md`
- Executable QA plan：`ai-doc/qa/QA-DEV-094-meeting-direct-note-and-delta-import.md`
- Existing optional-import contract：`ai-doc/specs/SPEC-023-record-project-change-import-workflow-step.md`
- 文件索引：`ai-doc/documentation_map.md`

## DEV-095：任務追蹤副本與跨看板多重投影

- 文件成熟度：`RD Implementation Ready / Human Confirmed / Local Interaction Parity Implemented`
- 狀態：Local Automated QA-QC PASS／Supabase TEST與L3 NOT RUN／未 Deploy／未 Release
- 節點類型：交付點
- 父交付點：無
- 是否計入產品交付完成：是（本地interaction slice已完成；整體DEV仍待Supabase TEST與release gate，不宣稱完成）
- 原始需求邊界：`USER-20260828-TASK-TRACKING-COPY-MULTI-BOARD-PROJECTION`
- 風險等級：High（任務 identity／placement 拆分、跨看板讀取權、生命週期、拖曳與跨 UI／service／DB 路徑）
- Spec Impact：`Compatible product extension + Intentional data-model expansion + Intentional interaction-contract replacement`

### 問題與使用者價值

同一任務可能同時被研發看板、主管看板與具有相關關係的父任務追蹤。目前 `TaskNode` 將任務內容、`boardId` 與單一 `parentId` 綁在同一個 board-scoped adjacency node；若用複製任務或 `parentIds[]` 解決，會產生多份狀態、重複統計、刪除歧義與雙邊維護成本。

目標是「單一任務、一個主要歸屬、多個非 owning 追蹤投影」。任務內容、執行狀態、負責人、日期、備註與生命週期只維護一份；不同看板只維護各自的顯示位置、父層與順序。

### Human Decision Brief

- 不為追蹤者新增主管狀態、關注狀態或任何 placement-local 工作流狀態；追蹤副本只是 canonical 任務的投影。
- 每個任務只有一個主要父任務負責工時、成本、進度與完成率彙總；其他位置均為追蹤引用，不重複計算。
- 任務新增可發現的「建立追蹤副本」文字按鈕；成功後先在被點選 placement 的同一父層、相鄰後方建立虛線副本，再由使用者拖曳到要追蹤的位置。
- 實線 primary placement 拖曳維持現行主要歸屬搬移語意；虛線 tracking placement 拖曳只搬移該副本，即使跨看板也不得改變 canonical ownership。
- 建立追蹤副本就是授權目標看板成員查看完整原任務；授權適用目標看板現有與未來成員。
- 投影衍生的只有讀取權；使用者只有在原任務權限邊界本來就具有 `edit_task` 時，才能從副本進入編輯。
- 移除某個副本只代表「移除此處追蹤」；最後一個可見投影移除後，撤銷該看板衍生讀取權，但不影響來源看板或其他直接授權。
- 原任務完成時所有副本同步顯示完成；封存時一同離開一般看板，還原時恢復，永久刪除時移除全部副本。
- 把副本放到相關或有依賴性的父任務下，只代表視覺追蹤；不因建立或拖曳副本而自動建立 formal dependency。
- 追蹤任務與正本必須共用相同元件與功能行為，包括單擊／雙擊／右鍵、pointer／keyboard／mobile拖曳、展開／收合與recursive子任務；唯一常駐視覺差異是外層虛線。
- 互動parity不放寬資料權限：target Board衍生讀取者使用同一details／action元件但mutation受guard；本來具有canonical source capability者才可從reference執行相同合法更新。
- 建立一筆tracking reference只建立一個placement，不自動複製整棵canonical子樹；要在reference下追蹤子任務，為對應canonical task建立明確tracking placement並掛在該reference placement下。

### Architecture Memory Capsule

- `Task identity != Placement identity`。Task 是內容與生命週期的單一真相；placement 是某張看板內的顯示位置。
- 每個 task 必須恰有一個 active `primary` placement，並可有零至多個 active `tracking_reference` placement。
- 父層關係、看板、排序與虛線類型屬於 placement；標題、內容、狀態、人員、日期、備註與封存屬於 task。
- 看板 tree 與 drag identity 必須使用 `placementId`；任務詳情、dependency、會議紀錄關聯與 canonical 更新繼續使用 `taskId`。
- 主要階層彙總只沿 `primary` placement edge 計算；看板統計與跨投影查詢使用 distinct `taskId`，不因投影數量放大。
- 投影可見性是活性關係：使用者可讀取任一自己可讀看板中的 active tracking placement，但 task mutation 仍只依 canonical source capability 決定。
- surface架構固定為`TaskPlacementController + TaskSurfaceFrame + pure surface views + TaskPlacementTree`；List／Kanban／Checklist保留各自pure view，但primary／tracking不得各做一份內容、gesture或child renderer。

### UX Intent 與主要流程

- 使用者與結果：希望在不複製任務內容的前提下，把同一任務放到多個上下文追蹤。
- 主物件與主焦點：任務 placement；每次操作只聚焦「建立副本」或「搬移此 placement」。
- 可發現入口：沿用既有任務 action surface，加入一個文字按鈕「建立追蹤副本」；不新增常駐工具列、helper、教學卡或第二個追蹤面板。
- 視覺區分：副本只以虛線外框作為主要可見訊號，不疊加狀態 badge、色塊或說明文字；accessible name 需包含「追蹤副本」，不得只靠視覺外框。
- 成功回饋：新副本在原 placement 下方即時可見、為虛線並可拖曳；不顯示常駐成功宣告。
- 失敗與復原：建立失敗不產生 ghost copy；副本拖曳失敗保留原位置與讀取權，並以最短可恢復錯誤訊息回饋。
- 行為一致：primary／tracking從正常入口使用同一interaction binding、action catalog、drag sensors、collision／insertion marker、focus return、live region與recursive placement tree；placement kind只在frame與commit command分流。

### Scope

- 同一 Workspace 內，同看板與跨 Board 的手動追蹤副本建立、拖曳、排序、移除與 reload 後持久。
- 每任務一個 primary placement、多個 tracking placements，並保持任務內容、生命週期與主要彙總的單一來源。
- 建立副本導致的目標看板衍生讀取權，以及副本移除後的有效權限重算。
- 完成、封存、還原、永久刪除與「移除此處追蹤」的明確生命週期。
- 既有 dependency、record link、undo／activity、realtime、backup／import 與五種任務模式的 identity 相容性盤點。
- shared surface/controller/tree refactor，以及tracking reference的click、context action、pointer／keyboard／mobile DnD與nested child parity。

### Out of Scope

- 不新增主管追蹤狀態、placement-local workflow、審核狀態或可自訂追蹤欄位。
- 不讓多個父任務同時彙總工時、成本或完成率；不建立加權分攤模型。
- 不因副本的父層、建立或拖曳而自動新增 dependency。
- 不自動建立 smart view、條件式投影、訂閱或通知。
- 建立一筆parent reference時不自動物化canonical descendants；子任務追蹤使用明確tracking placements。
- 不因target Board具有derived read就新增canonical edit／archive／delete授權。
- 第一期不支援跨 Workspace 投影，不將投影當作跨租戶分享機制。
- 本輪已建立 implementation contract、ADR、QA plan、schema／migration／RPC／RLS、provider adapter、store／UI 與 local verifier；仍不套用 production migration、不 deploy、不 release。

### 驗收方向

- 從正常 task action 入口點選「建立追蹤副本」後，在被點選 placement 同父層、相鄰後方只建立一個虛線 tracking placement，且 task ID 與 canonical 內容不變。
- 虛線副本可在同看板跨父層與跨看板拖曳；只改 placement 的 board／parent／order，primary ownership 與其他投影不變。
- 任務在任一位置所見標題、內容、狀態、人員、日期與備註必須來自同一 task；reload／realtime 後仍一致。
- 只有 primary placement 參與主要父層彙總；看板與跨看板計數對 `taskId` 去重，不因多重投影放大。
- 目標看板現有與未來成員可查看完整任務，但不因投影取得編輯權；最後一個可見投影移除後，無其他資格者不得繼續讀取。
- 完成、封存、還原與永久刪除在所有投影上收旂；「移除此處追蹤」不改變原任務或其他投影。
- 副本的建立、搬移、移除都不得新增、刪除或改寫 formal dependency。
- 虛線是副本唯一常駐可見區分；無說明卡、狀態 badge 或新面板，但鍵盤、焦點、screen reader 與 1440×900／390×844 仍可完成建立、辨識、搬移與移除。
- 建立、拖曳、RLS 或 realtime 失敗時不產生 ghost／duplicate／partial grant，不讓任務同時「兩邊都有」或「兩邊都沒有」的不明結果。
- primary／tracking必須由同一surface view與interaction controller呈現；不得以相同`data-*` marker掩蓋duplicate JSX。
- reference點擊、action、pointer／keyboard／mobile DnD、focus與visible error需和primary走同一binding；只有command與capability結果可不同。
- tracking placement與其nested children使用同一recursive `TaskPlacementTree`；展開／收合、click、drag、remove／undo均可操作，parent reference移動整個tracking subtree且不影響primary roll-up。

### RD Implementation Entry Contract

- Authoritative source 為 `ai-doc/specs/SPEC-095-task-tracking-reference-projections.md`；架構記憶來源為 `ADR-046`，QA 入口為 `QA-DEV-095`。RD 不得只依本 capsule 猜測 schema 或權限。
- 第一版 provider 固定 Supabase＋local-test；Firebase explicit unsupported 且 action 隱藏。正式環境 Supabase schema readiness probe 通過前不得顯示功能。
- DB 採 expand-first：新增 `wbs_item_placements`、operation ledger、primary backfill、compatibility mirror、`manage_task_reference`、derived-read RLS與 create/move/remove/restore RPC；不得改寫既有 migration。
- client 採 `tasksById + placementsById` normalization；task filter／dependency／record link用 taskId，render tree／parent／drag/drop用 placementId；primary-only roll-up與 distinct task count 為硬 invariant。
- reference 跨 Board 使用工作台 destination Board 的 atomic root drop，不進 account-unplaced；有 active reference 的 canonical task 本期禁止移入 account-unplaced。
- UI rework依SPEC-095 WP5→WP6→WP6A→WP9：先抽取`TaskPlacementInteractionContext`與shared controller，再抽取三個pure surface views／frame／recursive tree，最後接回Board／List／Kanban／Checklist與interaction browser verifier。`TrackingReferenceItem`不得保留task content／action／gesture／child JSX。
- 進QA前必須有source duplication gate、primary/reference action capability matrix、pointer／keyboard／mobile drag、nested child與desktop／390／320 rendered evidence；既有B01～B16不得預填為新parity PASS。

### Existing Implementation Evidence／Rework Gap（2026-08-29）

- 已新增 `src/features/taskTracking/{types,errors,model,localService}.ts`：task/placement identity、同 scope 去重、cycle guard、idempotency、remove/restore 與 projection builder。
- 已新增 `src/services/supabase/taskTrackingReferenceService.ts`，並在 `dataBackend.ts` 固定 Supabase＋local-test；Firebase explicit unsupported 且 action hidden。
- `useWbsStore` 保留既有 canonical `nodes`，新增 `trackingReferences`、capability、create/move/remove/restore、projection selector；移往 account-unplaced 時遇 active reference 回傳 `TRACKING_REFERENCE_BLOCKS_UNPLACED`。
- `GlobalContextMenu`／task action catalog保留「建立追蹤副本」；`TrackingReferenceItem.tsx`已移除，List／Kanban／Checklist直接以同一renderer接收optional reference，點擊／action／drag統一由`useTaskPlacementController`處理，虛線只由`TaskSurfaceFrame`提供。
- Gantt／Calendar／共用時間側欄維持跨看板 collapsed canonical projection；Mind Map 改用 expanded placement projection，讓同一 task 的多個追蹤位置各自顯示，並以 ephemeral `canonicalTaskId` 回到唯一內容。所有 projection 均加入虛線與 accessible name；時間側欄與 Mind Map hierarchy drag 使用 placement identity 呼叫 reference move，不回寫 canonical `TaskNode`。Supabase create action 未帶 primary revision 時改送 `null`，由 RPC 鎖定現況；backup v3 對 payload 外 canonical task 以 `OUT_OF_PACKAGE_REFERENCE` fail closed。
- `BoardView`／`TaskWorkbenchPanel` 已接上 cross-board reference root drop（目標看板由工作台選擇）；失敗由 toast 回饋且不改變來源位置，DEV-095 browser core 已以真實 local-test delivery path 驗證工作台跨板 root drop 與目標看板可見。
- `supabase/migrations/20260828100000_dev_095_task_tracking_references.sql` 為 expand-first migration，包含 primary backfill、operation ledger、derived-read RLS、canonical-source write guard、create/move/remove/restore RPC、Realtime publication。
- Current interaction evidence：S07～S10 4/4、browser B17～B24 8/8、independent QC-IP01～08 8/8；B20含390／320 short-tap／scroll negative、cancel與commit，B21含Board／List／Checklist style parity，B24含source capability revoke、stale revision與provider fault。Historical model 14、source 21、B01～B16 16/16與isolated DB 15/15仍只用於原契約baseline。
- Isolated evidence：`npm run verify:dev-095-task-tracking-references-db-isolated` PASS（migration／RLS／RPC／concurrency＋tenant／grant boundary＋10k tasks／25k placements EXPLAIN，共15 checks；artifact：`output/qa/dev-095/db-isolated-result.json`，plan：`output/qa/dev-095/db-performance.txt`，runtime cleanup confirmed）。
- Pending evidence只剩remote gate：兩使用者Supabase TEST T01～T09、migration history reconciliation、受控remote migration、L3／remote QC、deploy與release；本地shared component／interaction／gesture／recursive child／desktop-mobile visible-error evidence已完成。

### Future Phase Capsule：跨 Workspace 投影

- 目的：讓不同 Workspace 的看板可引用同一任務，同時保持唯一真相來源。
- 邊界：本期不實作，不允許以直接 FK／RLS 放寬偷渡跨 Workspace 資料。
- Re-entry trigger：使用者明確要求跨 Workspace 追蹤、外部協作或公司級 portfolio 投影時，另評估 workspace／tenant ownership、跨邊界 ACL、移除生命週期、稽核與 export／backup。

### Spec Governance 結論

- DEV-089／SPEC-089：`Compatible extension`。「每個 task ID 只有一個 canonical ownership surface」保留；tracking placements 明確為非 owning projection，不是第二 canonical source。
- DEV-039／SPEC-039：`Compatible extension`。保留 canonical matched task identities；新多重投影查詢與統計必須以 `taskId` 去重，不得把 placement 當新任務結果。
- DEV-036／ADR-036：`Compatible extension`。Board 仍是實際執行與授權邊界；追蹤副本新增的是可撤銷衍生讀取路徑，不取代 Workspace／Board 治理。
- DEV-044／086／088：`Compatible extension requiring regression contract`。undo、工作台搬移與 archive／restore／delete 需區分 task 與 placement，但不改其現行主要任務語意。
- Interaction contract：`Intentional replacement`。最新使用者指令取代「reference另做簡化renderer／固定唯讀context」；primary／tracking改以shared controller／surface／tree及capability-aware action為authority。
- ADR：`ADR-046`已加入interaction parity amendment，拒絕duplicate reference renderer與單一mega variant component。
- QC：既有QC01～QC07只保留為interaction rework前baseline；current independent QC-IP01～08已8/8 PASS。
- 衝突：0 個 `Unresolved conflict`；權限、子任務物化邊界、元件責任與stop conditions均維持。文件成熟度仍為`RD Implementation Ready`，產品狀態更新為`Local Interaction Parity QA-QC PASS／Supabase TEST NOT RUN`。

### 執行邊界與下一步

  - 本地interaction parity rework與獨立QA／QC已完成；既有DB migration未因UI refactor重寫。
  - 下一可執行phase需另有release授權：先處理remote migration history與Supabase TEST readiness，再執行T01～T09、remote QC及release gate。本地artifacts不得替代兩使用者RLS／Realtime證據。
- 任何遠端／正式 migration、權限資料修補、deploy 或 production release 都需另行 release gate，不屬本文件任務。

## DEV-097：PWA 安全重新載入協調

- 文件成熟度：`RD Implementation Ready / Human Confirmed / Tech Lead Review Remediated`
- 狀態：RD Implemented／Local Automated QA PASS／Independent QC PASS／Physical Device Supplemental Not Verified／未 Release
- 節點類型：交付點
- 父交付點：DEV-041；依賴DEV-096，並相容DEV-034、DEV-083；架構authority為ADR-047
- 是否計入產品交付完成：是（RD 已實作且local automated QA與independent QC PASS；實機補充與release gate尚未完成，對完成率貢獻仍為0）
- 原始需求邊界：`USER-20260831-PWA-SAFE-RELOAD-DESIGN-CRITIQUE`、
  `USER-20260831-GUIDED-DECISIONS-1A-2A-3A`
- 風險等級：Medium（改變所有 web／PWA 使用者可見的更新時機與中斷行為）
- Spec Impact：`Intentional replacement / SPEC-041 DEV-097 addendum is product-and-implementation authority / RD implemented`。
  本契約取代 DEV-096「一般更新一律等待使用者點擊」的產品語意；目前已完成RD實作、
  local automated QA與independent QC，但實機補充與release gate前不得宣稱正式交付。

### Human Decision Brief

- `1A`：只有可能遺失或中斷工作的狀態阻止自動 reload。包含未儲存文字／表單、
  active drag、尚未 durable 的 import／publish、pending write 與 dirty modal。
- 可恢復且已有 durable server identity 的背景 AI／server job、唯讀 modal 不阻止 reload；
  若結果只存在 client memory 或 reload 後無法取回，仍視為 dirty／unsafe。
- `2A`：自然安全邊界依序為下一次開啟、回到前景且 safe，以及目前操作完成後的
  route transition；不得用任意 idle timeout 在原畫面中途 reload。
- `3A`：normal update 在 dirty 期間不以時間強制；dirty 清除後於下一個自然邊界收斂。
  舊版本超出支援期限時另進 critical policy，不偷渡到 normal update。
- Rejected：任何工作執行中一律阻止、dirty 清除立即在原畫面 reload、只等下次開啟、
  固定期限後強制 reload，以及讓使用者永久拒絕同一 normal target。
- Current phase 無剩餘 P0／P1 人類產品決策；repo mapping 與介面細節由後續 RD readiness
  review 決定，不回頭詢問產品選擇。

### 問題與批判結論

瀏覽器在首次開站、無既有 Service Worker 控制或已取得新 app shell 時，本來就會直接載入
目前版本；此時沒有舊版介面可先詢問使用者。已被舊 Service Worker 控制的 client 則可能
先執行舊 bundle，偵測新版後才有機會顯示提示。因此「電腦沒提示、手機仍顯示舊 UI」
可能是 lifecycle／cache state 不同，而不是裝置類型的產品差異。

現行提示把選擇描述成「是否更新」，但系統真正需要使用者決定的是「現在 reload 是否會
中斷工作」。任何更新都要求同意會形成假選擇、增加版本碎片與支援成本。舊版 client 在
完成更新前也只能顯示舊 bundle 內建 UI，新 UI 無法回頭改變已執行的舊程式，必須以
N→N+1 實際轉版驗證。

### 產品核心與使用者價值

更新機制的核心不是取得「使用新版本」的同意，而是同時完成四件事：

1. 讓 client 在合理時間內收斂到可信且受支援的版本。
2. 不在編輯、拖曳、送出或其他不可安全中斷的工作中突然 reload。
3. 保留登入、業務資料與尚未提交內容，失敗時提供有界限恢復。
4. 同一版本只處理一次，跨分頁結果一致，不把通知本身當成功條件。

使用者只在其選擇會改變結果時被打擾。沒有工作中斷風險時，系統自行完成技術維護；有資料遺失或流程中斷風險時，系統才讓使用者選擇重新載入時機。

### 主要流程

1. 系統偵測 N+1 並在背景完成可安全執行的準備，不先用提示打斷使用者。
2. 每個document依自己的產品層owners判定`safe`或`dirty／unsafe`；readiness或signal未知時
   local fail closed。
3. safe document可在自己的下一個自然邊界activation／reload；不顯示一般提示，也不在操作中途
   強制navigation。activation不claim其他documents，舊release cache保留。
4. 任一 client dirty／unsafe 時，只在該 client 顯示「新版已就緒／重新載入／稍後」。
5. 點「重新載入」先請local dirty owners flush、commit或安全取消transient action；全部成功後才
   取得activation owner或執行local reload。任一失敗不得navigation。
6. 點「稍後」只延後 reload；dirty 清除後於下一個自然邊界靜默收斂，不再次要求同意。
7. reload 後沿用 DEV-096 current／target 對帳、completed suppression 與跨分頁 transaction；
   相同 target 不再提示或重載。
8. 更新失敗或版本不一致時進入有界限 recovery／failed UI，才顯示必要原因與恢復動作。

### Current Phase RD Handoff Contract

#### Scope

- 定義 normal update 的 `safe`、`dirty／unsafe` 與 recovery 可見狀態，以及各狀態是否需要使用者決策。
- 建立產品層 reload-safety authority，由編輯、拖曳、匯入／發布、pending write 與 modal
  owners 依本文件固定 interface 提供可聚合訊號。
- `safe` client 在自然邊界靜默套用，`dirty／unsafe` client 才顯示最小重新載入提示。
- 跨分頁採 controller／cache isolation，不採 heartbeat all-safe gate；任一 dirty client只延後
  自己的reload，其他分頁可activation waiting worker，但不得接管、刪除其舊資產或迫使它navigation。
- 桌機與手機採同一狀態契約；只有排版依 viewport 響應。
- 保留 DEV-096 release identity、單一 transaction、跨分頁 owner、post-reload verification、
  bounded recovery 與 business storage 安全邊界。
- 以真實 Service Worker N→N+1 fixture 驗證 safe、dirty、跨分頁與舊 UI bootstrap 路徑。

#### Out of Scope

- 不承諾在 fresh／uncontrolled client 首次取得目前 app shell 前詢問更新同意，也不做每位使用者的 server-side 版本 pinning。
- 不新增 backend coordination、公共 lifecycle platform、第二套 router 或第二個 global store；
  repo file list、interface、Workbox ownership、cache isolation、failure code與測試命令已於下方固定。
- 不擴充 release notes API、analytics、push／email、原生 App Store／Play Store 更新流程。
- 不在 normal update 清除登入或業務資料；cache／Service Worker 清理仍限可見的失敗恢復。
- critical／security mandatory update 不納入 normal update 第一版實作，另以下方 future capsule 保存。

#### 行為、所有權與相容契約

- `safe`／`dirty` 只描述目前 document。所有目前 scope 要求的 owner 都已 ready，且沒有可能
  遺失或不可恢復的 client-only 工作時才是 safe；未知 owner、manifest缺口、signal fault或
  prepare timeout一律 unsafe。
- `dirty／unsafe`：至少一個 local owner 有未 durable工作、active drag、未完成 mutation、dirty
  modal，或 background job結果只存在 client memory。
- Durable background job／唯讀 modal不阻止；重新載入後必須可由 stable ID重新查詢或恢復。
- Natural boundary限 app open、foreground resume且safe，或目前操作完成後的view transition。
  view intent必須在reload後保留；`pagehide`、hidden、任意idle timer不得自行apply。
- 跨分頁安全不採 all-live consensus。依 ADR-047，worker activation固定不 claim既有documents、
  舊release cache保留；因此另一分頁dirty只阻止自己的reload，不阻止safe分頁activation，且不會
  被controllerchange或套件fallback迫使navigation。
- 點「重新載入」是 local flush-and-reload，不是放棄變更。所有 local owners成功確認
  durable／recoverable後才可取得DEV-096 apply owner或執行per-client reload；失敗或timeout保留原頁。
- 點「稍後」只隱藏目前document／target的normal prompt；不清target、不標local已收斂，也不
  形成永久版本pin。dirty→safe後等待自己的下一個natural boundary。
- DEV-096 transaction只約束target detection／activation／有效owner reload／current===target
  verification並保留五分鐘stale；其他documents的延後收斂是session-local obligation，不是
  transaction `verifying`，不得因長時間dirty把已成功activation改判失敗。

#### UI Entry Contract

- Actor：所有 web／PWA 使用者，登入狀態與業務角色不改變更新能力。
- Fresh／uncontrolled 或 controlled-safe：沒有一般更新提示；只在 natural boundary reload。
- Controlled-dirty exact visible set：「新版已就緒」、「重新載入」、「稍後」。不顯示 icon、
  說明段落、版本 badge、close 或一般成功宣告。
- Applying：主動作改為「準備重新載入」或等效最短狀態並 disabled；「稍後」不可重入。
- Prepare 失敗或另一分頁仍 dirty：保留最短原因與恢復動作，不得 reload 或清除資料。
- Recovery／failed：可顯示必要原因、重試與人工 cache recovery；不受 normal exact set 限制。
- 1440×900、390×844、320×844 必須無 overflow、重疊、裁切、safe-area 遮擋與焦點遺失。

#### 資料、API、權限與依賴

- Backend／DB／schema／RLS／RPC／業務 API：預期無變更；若 RD 發現必須新增，停止並回到
  contract review，不得自行擴 scope。
- Client storage：沿用 DEV-096 PWA-owned metadata；不得讀寫 auth token、業務 IndexedDB
  或非 PWA-owned keys。reload-safety owner 只回報狀態或執行既有 save／flush 能力。
- Permission：AuthGate 內外與所有業務角色套用相同更新契約；不新增管理者 override。
- 依賴：DEV-096 version truth／transaction、既有 draft recovery／save 行為、view lifecycle、
  drag lifecycle，以及 cross-tab change signal。實作固定如下，不得另建 router、第二套 global
  state framework 或 backend coordination service。

### RD Implementation Architecture

#### Effect ownership 與啟動順序

1. 先完成 ADR-047 的 worker isolation。`package.json`把 `workbox-window`列為直接依賴；
   `src/services/pwaUpdateService.ts`移除`virtual:pwa-register`，自行建立`Workbox` instance、監聽
   waiting／activated／redundant並送`messageSkipWaiting()`。不得保留套件內建reload handler。
2. `vite.config.js`維持`injectRegister:false`，改為`clientsClaim:false`、`skipWaiting:false`、
   `cleanupOutdatedCaches:false`，並以DEV-083不可變release ID設定release-scoped `cacheId`。production
   release ID缺失時fail closed；不同release不得共用precache namespace。
3. 新增`src/services/pwaReloadSafety.ts`，只持有目前document的owner registry、readiness tokens、
   prepare aggregation、boundary gate與session reload reservation；不得持有heartbeat／TTL或用遠端
   client狀態決定local safety，也不得import React、Zustand或業務service。
4. 新增`src/services/pwaReloadOwnerManifest.ts`，以typed owner ID、repo authority、適用surface與
   readiness scope固定mandatory owner set；static verifier必須證明matrix每個owner均有adapter與case。
5. 新增`src/hooks/usePwaReloadSafetyOwner.ts`，只把React component的signal／prepare callback註冊到
   domain service。component與owner不得呼叫worker、navigation、transaction writer或cache recovery。
6. 新增`src/components/PwaReloadSafetyBridge.tsx`。AuthGate外層只回報app-open、hidden→visible與
   `currentView` intent，不得宣告safe；`AuthGate`與`AppContent`內部分別明確回報`auth-shell`、
   `active-view` readiness。專案沒有React Router，view transition仍沿用
   `useBoardStore.currentView`，不得引入router。
7. `pwaUpdateService.ts`是detection、single activation、navigation、verification與recovery的唯一
   effect owner。owner、Bridge與prompt只能送intent；`controllerchange`／Workbox event只更新狀態，
   不直接reload。
8. 初始document為`booting`且不可auto apply。只有version readback、auth-shell、active-view與目前
   manifest-required owners全部ready後才可分類`safe／dirty`；animation frame只可debounce revision，
   不得作為owner完整註冊的證據。任何readiness缺口fail closed為`blocked`。

#### Natural-boundary orchestration

- `app-open`：Bridge ready、document visible、目前 app shell 完成 version readback後送一次。
- `foreground`：只接受 `hidden → visible`；hidden、`pagehide`、一般 timer 不是 boundary。
- `view-transition`：Bridge 觀察 `currentView` 真正變更後送出；reload 前必須 readback
  `localStorage['projed-last-view'] === currentView`。workspace／board intent 沿用既有
  `projed-last-ws`、`projed-last-board`。readback 失敗回 `VIEW_INTENT_NOT_DURABLE` 並留在原頁。
- 使用者點「重新載入」在 owners prepare 成功後本身即為 explicit boundary；不必再等待下一個
  view transition。dirty 自行清除不是 boundary，不得立刻在原畫面 reload。
- waiting worker已由其他client activation、但目前document仍是N時，不再送`messageSkipWaiting()`或
  重開activation transaction；目前client只在自己的下一個boundary取得session reservation後reload。
- activation後舊document的application不得自動navigation；若old lazy asset／API無法readback、
  application因controllerchange意外reload或normal path刪除舊cache，視為`OLD_RELEASE_ISOLATION_FAILED`
  並停止交付。controllerchange本身需記錄，但不是單獨 failure。

### Local Reload-Safety Interface 與 Transaction Boundary

```ts
export type PwaReloadSafetyState = 'booting' | 'safe' | 'dirty' | 'preparing' | 'blocked';
export type PwaReloadBoundary = 'app-open' | 'foreground' | 'view-transition' | 'user-confirmed';
export type PwaReloadReadinessScope = 'version-shell' | 'auth-shell' | 'active-view';

export type PwaReloadSafetyReason =
  | 'RECORD_DRAFT_UNSAVED'
  | 'RECORD_SAVE_IN_FLIGHT'
  | 'CLIENT_JOB_IN_FLIGHT'
  | 'FORM_DRAFT_UNSAVED'
  | 'PENDING_WRITE'
  | 'BACKUP_RESTORE_IN_FLIGHT'
  | 'TRANSIENT_DRAG_ACTIVE'
  | 'DIRTY_MODAL'
  | 'OWNER_SIGNAL_UNKNOWN';

export type PwaReloadSafetyFailureCode =
  | 'SAFETY_NOT_READY'
  | 'OWNER_SIGNAL_FAULT'
  | 'OWNER_ACTION_REQUIRED'
  | 'OWNER_PREPARE_FAILED'
  | 'OWNER_PREPARE_TIMEOUT'
  | 'LOCAL_READBACK_DIRTY'
  | 'OWNER_MANIFEST_INCOMPLETE'
  | 'VIEW_INTENT_NOT_DURABLE'
  | 'RELOAD_RESERVATION_FAILED'
  | 'RELOAD_NAVIGATION_NOT_STARTED'
  | 'WORKER_ACTIVATION_FAILED'
  | 'OLD_RELEASE_ISOLATION_FAILED';

export interface PwaReloadSafetyOwnerSnapshot {
  ownerId: string;
  state: 'safe' | 'dirty';
  reasonCodes: PwaReloadSafetyReason[];
  revision: number;
}

export interface PwaReloadSafetyOwner {
  ownerId: string;
  getSnapshot(): PwaReloadSafetyOwnerSnapshot;
  prepareForReload(): Promise<
    | { ok: true; revision: number }
    | { ok: false; code: PwaReloadSafetyFailureCode }
  >;
}

export type PwaReloadGateResult =
  | { ok: true; code: null; localState: 'safe' }
  | {
      ok: false;
      code: PwaReloadSafetyFailureCode;
      localState: PwaReloadSafetyState;
    };

export function registerPwaReloadSafetyOwner(owner: PwaReloadSafetyOwner): () => void;
export function setPwaReloadReadiness(
  scope: PwaReloadReadinessScope,
  epoch: string,
  ready: boolean,
): void;
export function requestPwaReloadBoundary(
  boundary: PwaReloadBoundary,
  currentView: ViewMode | null,
): Promise<PwaReloadGateResult>;
export function preparePwaReloadOwners(): Promise<PwaReloadGateResult>;
export function reservePwaReloadForTarget(targetVersion: string): boolean;
```

- `ownerId` 在同一 document 必須唯一；duplicate、throw、invalid revision 或未知 reason 均為
  `OWNER_SIGNAL_FAULT`。prepare 使用同一個 15 秒 global deadline 平行執行，完成後重新讀取所有
  owner snapshots；任一仍 dirty、revision 倒退或 timeout 都不得 navigation。
- `src/services/pwaReloadOwnerManifest.ts`固定typed owner IDs、適用surface與readiness producer；目前
  scope宣告ready時若expected owner未註冊，回`OWNER_MANIFEST_INCOMPLETE`。owner mount數量或一個
  animation frame不得替代manifest對帳。
- session reservation key固定為`projed.pwa-reload.reserved-target.v1`，同一document／target最多一次
  normal reload。reservation只保存target與startedAt，不存user／workspace／board／內容。
- 不建立per-document heartbeat、TTL、all-live ack array或remote safety record。跨分頁只沿用
  DEV-096 transaction／completed change signal；任何absence／expired metadata都不得推論遠端safe。
- `PwaUpdateTransactionV1`維持schema 1與五分鐘stale。它在有效owner document
  `currentVersion===targetVersion`時completed，不等待其他documents；其他documents的
  `currentVersion!==latestVersion`只形成local pending target，不讓global transaction維持verifying。
- 修正DEV-096 suppression：`completedVersion===latestVersion`只有在目前document同時
  `currentVersion===latestVersion`時可suppress。舊／恢復client看到global completed後，仍依local
  owner safety在自己的boundary收斂。
- `controllerchange`、Workbox `activated`與BroadcastChannel只更新target／controller狀態，不得直接
  navigation。跨分頁dirty protection由`clientsClaim:false`與release cache isolation提供，不以
  preflight timing或local hard gate宣稱阻止套件內部reload。
- reservation 在呼叫 reload前寫入並 readback；新 document只有在 `currentVersion===reservedTarget`
  時清除。若 reload後仍 mismatch，保留 reservation並進 DEV-096 bounded recovery，不再 normal
  reload；若3秒內未收到本 document的 `pagehide`，清除本次 reservation、回
  `RELOAD_NAVIGATION_NOT_STARTED`，讓使用者可在原頁重試。transaction完成retarget後，舊 target
  reservation才可由 service以新 target取代。
- normal activation不得清除precache。每個production release使用獨立cache namespace，且新worker
  不claim舊document；N dirty tab在N+1 activation後仍須能由N controller載入N lazy asset。自動舊
  cache回收留在ADR-047 future capsule，不能以TTL或「應該沒有分頁」猜測實作。

### V1 Reload-Safety Owner Matrix

以下是 repo audit 後的 mandatory owner set；未列出的唯讀 panel、filter、popover、單純 pan／resize
與已有 durable stable ID 的 server job 不註冊。RD 不得只實作 record draft 或單一 drag surface。

| Owner ID／檔案 | Dirty signal | `prepareForReload`／readback |
|---|---|---|
| `record-draft`：`src/components/Records/RecordSidebar.tsx`、`src/hooks/useMeetingDraftRecovery.ts`、`src/store/useRecordStore.ts` | draft signature≠baseline、`saving`、meeting synthesis／project-import client job in flight | 一般紀錄呼叫既有 `saveDraft` 並驗 signature；會議草稿先 `saveMeetingDraftSnapshot`，只接受 `saved／degraded` 且可 load readback。client-only job 等待完成；deadline 到則失敗，不中止並假裝 durable。 |
| `task-details`：`src/components/TaskDetailsModal.tsx` | local title／notes 與 node 不同、pending persist count、failed updates、collection pending | 重用 `savePendingTaskDetails／retryFailedSave`；等待 pending=0 且 failed map empty，否則 prepare failed／timeout。 |
| `calendar-subscription-form`：`src/components/CalendarSubscriptionsView.tsx` | builder payload／name 已改、`isSaving` | 已送出的 save 等待 readback；未提交／不完整 form 不自動建立訂閱，回 `OWNER_ACTION_REQUIRED`，要求先儲存或取消。 |
| `backup-import`：`src/components/BackupSettings.tsx` | selected inspection／plan 尚未完成，或 `inspectLoading／planLoading／executeLoading` | inspection／plan draft 回 action-required；execute 中禁止 cancel／reload，等待完成或 timeout。沿用目前 `beforeunload` guard。 |
| `rag-query`：`src/components/Rag/RagSidebar.tsx`、`src/store/useRagStore.ts` | 未送出的 input，或 `isLoading` 且結果僅在 client memory | 未送 input 回 action-required；現行 RAG 無 stable job ID，in-flight 一律等完成或 timeout，不能誤列 durable job。 |
| `board-member-invite`：`src/components/BoardMembersPanel.tsx` | invite form 已輸入或 invite write in flight | 未送 form 回 action-required；pending write 等 settled readback。 |
| `inline-editor`：`src/components/Sidebar.tsx`、`src/components/Tags/TagPicker.tsx`、`src/components/MindMap/MindMapNode.tsx`、`src/components/MindMap/MindMapView.tsx` | workspace／board／tag／mind-map title 或 relationship label local draft | 呼叫各 component 既有 commit callback並比對 store／local durable value；invalid value 回 action-required。不得靠 synthetic blur 當成功證據。 |
| `dirty-dialog`：`src/components/GlobalDialog.tsx` | input dialog 有尚未決定的 value／action | 不替使用者確認 destructive 或 semantic action；回 action-required。純 confirm／read-only dialog 不 dirty。 |
| `task-drag`：`src/components/BoardView.tsx`、`src/components/Wbs/WbsListView.tsx`、`src/components/SharedTaskSidebar.tsx`、`src/components/Gantt/GanttTaskBar.tsx`、`src/components/MindMap/MindMapView.tsx`、`src/components/Wbs/taskDrag/useTaskDragSession.ts` | 任一 desktop／mobile drag、Gantt resize、mind-map node／relationship pointer drag active | 呼叫現有 cancel／clear path，Gantt 清 preview不 commit，再驗 active state、overlay、simulated dates 全清。不得半套 commit task position。 |

新增 local editor、modal、client-only job 或 pending mutation 時，若可能在 reload 遺失，必須在同一
PR 註冊 owner 並補 verifier；這是 extension rule，不是本 DEV 要建立通用 workflow platform。

### State、Failure 與 UI Mapping

`PwaUpdateState`增加`reloadSafetyState`、`reloadSafetyCode`、`pendingBoundary`、
`pendingLocalTarget`；不新增第二個global store。normal target detected時：

- `safe`：`updateAvailable=true` 可供 orchestration，但 `AppUpdatePrompt` 不 render；boundary取得
  gate 後進既有 `applying／awaiting-controller／verifying`。
- `dirty`：render exact set「新版已就緒／重新載入／稍後」。點 primary 後為 `preparing`，
  文字固定「準備重新載入」、兩按鈕 disabled。
- `booting`：不 apply、不顯示 normal prompt；readiness完成後再決定。
- `blocked`：留在原頁；可見文字依 code 最短化，不能清資料。`recovering／failed` 仍沿用
  DEV-096必要 retry／cache-recovery UI。

| Code | 觸發 | 可見／恢復行為 |
|---|---|---|
| `SAFETY_NOT_READY`、`OWNER_SIGNAL_FAULT`、`OWNER_MANIFEST_INCOMPLETE` | readiness未完成、owner缺漏／throw／invalid | 不reload；「目前無法確認內容是否已保存。」 |
| `OWNER_ACTION_REQUIRED` | form／dirty dialog 不能代替使用者 commit | 不 reload；「請先儲存或取消目前編輯。」 |
| `OWNER_PREPARE_FAILED`、`OWNER_PREPARE_TIMEOUT` | save／flush／cancel failure 或超過 15 秒 | 不 reload；「內容尚未保存，請完成後再試。」 |
| `LOCAL_READBACK_DIRTY` | prepare 後 snapshot 仍 dirty／revision 不可信 | 不 reload；同 prepare failure。 |
| `VIEW_INTENT_NOT_DURABLE` | `projed-last-view` readback 不符 destination | 不 reload；保留已切換畫面並允許稍後重試。 |
| `RELOAD_RESERVATION_FAILED` | session target reservation無法寫入／readback | 不 reload，避免同 target loop。 |
| `RELOAD_NAVIGATION_NOT_STARTED` | 呼叫reload後3秒仍無`pagehide` | 清本次reservation、保留頁面並允許重試。 |
| `WORKER_ACTIVATION_FAILED` | waiting worker未進activated／redundant／message失敗 | 不reload；沿用DEV-096 bounded recovery。 |
| `OLD_RELEASE_ISOLATION_FAILED` | 舊document被claim、舊lazy asset遺失或normal path刪precache | P0 Stop-Ship；保留資料並進recovery，不宣稱safe rollout。 |

DEV-096 的 `TARGET_UNSTABLE`、`CONTROLLER_TIMEOUT`、`OWNER_LEASE_LOST`、
`POST_RELOAD_MISMATCH`、`TRANSACTION_STALE`、`COMPLETED_VERSION_WRITE_FAILED` 維持原 recovery
authority；不得用 safety code 吞掉 transaction failure。

### Repo Impact 與 RD Work Packages

| WP | 檔案／模組 | 交付內容 | Exit evidence |
|---|---|---|---|
| WP-097-A Workbox isolation | 修改`package.json`／lock、`vite.config.js`、`src/services/pwaUpdateService.ts` | `workbox-window`直接依賴；移除virtual helper；`clientsClaim=false`、release cacheId、no normal cleanup；application-owned waiting／activation events | source assertion＋real-SW證明無內建reload、N cache／controller在N+1 activation後仍可用 |
| WP-097-B Local safety／readiness | 新增`src/services/pwaReloadSafety.ts`、`src/services/pwaReloadOwnerManifest.ts`、`src/hooks/usePwaReloadSafetyOwner.ts`、`src/components/PwaReloadSafetyBridge.tsx`；修改`src/App.tsx`與`AuthGate.tsx` | local registry、typed manifest、explicit version/auth/view readiness、prepare deadline、boundary、session reservation；無heartbeat／TTL／all-live gate | pure＋browser覆蓋manifest缺漏、readiness epochs、revision、same-target reservation與三種boundary |
| WP-097-C Owner adapters | 修改 owner matrix 所列 component／hook／store | mandatory local drafts、pending writes、client jobs與全部 drag surfaces 註冊 signal／prepare／readback | owner matrix fixture逐項 PASS；任一省略即未完成 |
| WP-097-D Transaction split／UI | 修改`src/services/pwaUpdateService.ts`、`src/components/AppUpdatePrompt.tsx`；`src/services/pwaUpdateTransaction.ts`只允許相容assertion、不升schema | activation transaction與per-client convergence分離、local boundary reload、completed suppression correction、compact prompt／failure mapping | browser＋real-SW N→N+1／N+2、多分頁dirty isolation、5分鐘stale與同target reload count |
| WP-097-E Verifiers | 新增 `scripts/verify-dev-097-pwa-safe-reload.ts`、`scripts/verify-dev-097-pwa-safe-reload-browser.pw.js`、`scripts/verify-dev-097-pwa-safe-reload-sw.mjs`；修改 `package.json` | static／browser／real-SW commands 與 deterministic result JSON | 三個 DEV-097 commands exit 0 且 artifacts complete |
| WP-097-F QA／QC handoff | 更新 DEV、SPEC-041、QA-DEV-097、documentation map；RD完成後新增 QC evidence | frozen revision、fresh rerun、visible-error、runtime cleanup、regression | QA／QC各自 evidence；readiness 不等於 PASS |

Backend／Supabase／migration／RLS／hosting capability預期無變更；`vite.config.js`、package dependency與
build artifact cache namespace是本期明確scope。`PwaUpdateTransactionV1`維持schema 1，不新增client
heartbeat metadata或business migration。normal path不得刪Cache Storage、SW registration、auth、
draft-recovery或業務localStorage／IndexedDB；normal release在舊client收斂期間必須維持API相容，
否則停止並轉critical／mandatory contract。

### Executable Verification Contract

RD 完成後依序執行，任一 fail 不得交 QA：

```powershell
npm.cmd run verify:dev-097-pwa-safe-reload
npm.cmd run verify:dev-097-pwa-safe-reload-browser
npm.cmd run verify:dev-097-pwa-safe-reload-sw
npm.cmd run verify:dev-096-pwa-update-transaction-convergence
npm.cmd run verify:dev-096-pwa-update-transaction-convergence-browser
npm.cmd run verify:dev-096-pwa-update-transaction-convergence-sw
npm.cmd run verify:dev-041-pwa-update-notification-cache-recovery
npm.cmd run verify:dev-041-pwa-update-notification-cache-recovery-browser
npm.cmd run verify:dev-034-pwa-install-guidance
npm.cmd run verify:dev-034-pwa-install-guidance-browser
npm.cmd run verify:dev-069-meeting-draft-recovery
npm.cmd run verify:dev-092-record-sidebar-quietness
npm.cmd run verify:dev-045-calendar-subscription-builder-preview
npm.cmd run verify:dev-047-backup-package-contract
npm.cmd run verify:p9-rag-local
npm.cmd run verify:dev-028-cross-mode-task-interactions
npm.cmd run verify:dev-054-mobile-task-drag-precision
npm.cmd run verify:dev-095-task-tracking-interaction-parity
npm.cmd exec tsc -- --noEmit
$dev097LintFiles = @(
  'vite.config.js', 'src/App.tsx', 'src/components/AuthGate.tsx',
  'src/services/pwaUpdateService.ts', 'src/services/pwaUpdateTransaction.ts',
  'src/services/pwaReloadSafety.ts', 'src/services/pwaReloadOwnerManifest.ts',
  'src/hooks/usePwaReloadSafetyOwner.ts', 'src/components/PwaReloadSafetyBridge.tsx',
  'src/components/AppUpdatePrompt.tsx', 'src/components/Records/RecordSidebar.tsx',
  'src/hooks/useMeetingDraftRecovery.ts', 'src/store/useRecordStore.ts',
  'src/components/TaskDetailsModal.tsx', 'src/components/CalendarSubscriptionsView.tsx',
  'src/components/BackupSettings.tsx', 'src/components/Rag/RagSidebar.tsx',
  'src/store/useRagStore.ts', 'src/components/BoardMembersPanel.tsx',
  'src/components/GlobalDialog.tsx', 'src/components/Sidebar.tsx',
  'src/components/Tags/TagPicker.tsx', 'src/components/MindMap/MindMapNode.tsx',
  'src/components/MindMap/MindMapView.tsx', 'src/components/BoardView.tsx',
  'src/components/Wbs/WbsListView.tsx', 'src/components/SharedTaskSidebar.tsx',
  'src/components/Gantt/GanttTaskBar.tsx',
  'src/components/Wbs/taskDrag/useTaskDragSession.ts'
)
npm.cmd exec eslint -- $dev097LintFiles
npm.cmd run build:test
git diff --check
```

固定 artifacts：`output/qa/dev-097/static-result.json`、
`output/playwright/dev-097/ui-result.json`、
`output/playwright/dev-097/sw-integration-result.json`，以及同目錄 1440×900、390×844、320×844
screenshots。real-SW result必須含immutable N／N+1／N+2 identity、served-byte parity、Workbox
registration owner、waiting／activated state、N／N+1 controller與cache namespace、local
boundary／reason、transaction／fence、activation count、per-client navigation count、completed write
與runtime cleanup。上述verifier已在2026-08-31 frozen candidate fresh執行並通過；詳細結果以
`QA-DEV-097` execution record與固定JSON為準，仍不等同independent QC或production release evidence。

### Acceptance、Evidence 與 Stop Conditions

- Fresh／uncontrolled client 直接取得目前版本且不顯示更新提示；此結果屬預期行為，不宣稱使用者曾同意版本切換。
- controlled-safe client 只在 natural boundary 收斂 N+1；無一般提示、不在操作中途 reload，
  reload 後 current===target。
- controlled-dirty client 只顯示 exact visible set，不遺失未提交內容；flush 成功後才執行一次
  transaction，flush 失敗則保持原頁並顯示可恢復錯誤。
- Tab A safe可由單一owner activation N+1；Tab B dirty保持 application navigation count=0、N release
  asset與原資料可 readback；shared-scope `controllerchange`若發生不得觸發 application reload。B只在
  自己的boundary reload，且不重開activation transaction。
- activation transaction在有效owner document `current===target`後completed；其他dirty／hidden client
  不延長五分鐘transaction，也不能被global completed誤判為local已收斂。
- 同一 lifecycle 與 dirty state 的桌機／手機行為一致；1440×900、390×844、320×844 的必要提示無 overflow、遮擋或不可達操作。
- 真實 N 舊 bundle 必須先顯示 N 內建 UI，完成 N→N+1 後才驗證新 UI；不得用 N+1 fresh load 截圖冒充舊 client 已獲得新提示。
- 連點、hide／show、reload、多分頁、owner crash 與 target retarget 後，相同 target 仍只有一筆有效 transaction、一次有效 apply，且 completed 後不再出現。
- Evidence 分開記錄 source／artifact identity、真實 SW trace、dirty fixture、跨分頁 gate、
  使用者操作與 viewport screenshot；build 或 synthetic event 不單獨支持 UI／SW PASS。
- QA authority：`ai-doc/qa/QA-DEV-097-pwa-safe-reload-orchestration.md`。

以下任一成立即 stop：dirty work／登入或業務資料遺失、任一分頁可迫使另一dirty分頁reload、
任意 idle／pagehide apply、normal target 以時間強制、safe path 顯示一般提示、dirty path 缺 CTA
或多出被刪除元素、同 target 多 transaction／多 apply／重複提示、current≠target 卻 completed、
仍import`virtual:pwa-register`、`clientsClaim=true`、activation刪除舊release資產、ready只靠animation
frame、owner manifest缺漏、visible error／白畫面，或缺真實N→N+1／多分頁／viewport evidence卻
宣稱PASS。

### Future Phase Capsule：Critical／Security Mandatory Update

狀態：`Future Phase Captured / Not Requested`。

- 目的：在安全漏洞、資料相容性破壞或後端不再支援舊 client 時，縮短不可接受的版本暴露時間。
- 邊界：不得直接沿用 normal update 的靜默規則；需要版本支援政策、critical 判定來源、draft save／restore、倒數或阻擋語意與可稽核 release evidence。
- 驗收方向：先保存可恢復工作，再清楚告知原因並要求重新載入；不得造成登入或業務資料遺失，也不得形成 reload loop。
- Re-entry trigger：產品確認需要 mandatory update，或 release／security incident 明確宣告舊版本必須停止使用時，另升級 contract；目前不建立獨立 DEV。

### Future Phase Capsule：Verified Old-Cache Reclamation

狀態：`Future Phase Captured / Not Requested`；Architecture Memory Source為ADR-047。

- 目的：在不破壞仍由舊controller服務的documents前提下，自動回收已無client使用的release cache。
- 邊界／依賴：需要可靠的Service Worker client census、client↔release identity、PWA-owned cache
  allowlist、quota failure evidence與版本支援政策；heartbeat／TTL或record absence不得當成client死亡證據。
- 驗收方向：N client仍存在時N lazy assets持續可用；最後client離開後只刪允許的舊release cache；
  census未知或不支援時fail safe為不刪除。
- Re-entry trigger：至少一個DEV-097 release完成真實production lifecycle驗證，且產品要求自動回收
  Cache Storage時另立DEV／spec；本期normal path固定不自動清precache。

### Spec Governance、執行邊界與下一步

- Cross-spec：`Intentional replacement`。SPEC-041 DEV-097 addendum 成為新產品／實作 contract；
  DEV-096 保留歷史 implementation／evidence，現行程式標 `Implementation needs correction`。
- ADR：已建立`ADR-047`，固定application-owned Workbox registration、`clientsClaim:false`、
  release-scoped cache retention、activation transaction／per-client convergence分離與explicit readiness。
- Deferred Scope Audit：critical／security mandatory update與verified old-cache reclamation皆已以上方
  capsule保存；兩者未被偷渡到normal第一版。
- Tech Lead Review Remediation：已移除virtual helper隱藏reload、all-live completion／五分鐘stale衝突、
  heartbeat TTL safety推論與one-frame readiness；QA同時擴到全部owner adapters與相鄰regressions。
- Readiness Gate：scope、ADR、repo／module impact、Workbox／cache contract、local owner interface、
  transaction boundary、failure／recovery、work packages、commands、evidence與stop conditions已固定；
  P0／P1 readiness gap=0，可直接由RD依WP-097-A～F實作。
- 執行邊界：本輪已修改DEV-097 scope內產品、verifier、build config、package lock與文件；未修改
  migration、deploy或release。`Local Automated QA PASS`與`Independent QC PASS`均不代表production
  release PASS；實機補充仍未驗證。
- Git boundary：readiness baseline固定為branch `持續優化3`、HEAD
  `3a924ae5890f958d1010beb66db4c57c9cd76e20`（相對`origin/持續優化3` ahead 15）。目前文件變更
  未提交，屬本 DEV既有工作樹；RD開工前須重讀status並保留其他未提交變更，不得自動commit／push。
- 下一步：2026-10-19依使用者精簡指示解除DEV-054雙平台實機前置。DEV-097仍須自身dirty owner、
  cancel／flush、資料保留及更新恢復證據；有正式上線要求後才走deployment-release-gate與production
  smoke。歷史HeadlessChrome證據不改稱實機PASS，也不因取消不相關門檻改稱已發布。

## DEV-098：任務明細子任務管理區

- 文件成熟度：`RD Implementation Ready / Human Confirmed / Tech Lead Reviewed → RD Implemented`
- 狀態：`Implemented / Core Local QA-QC PASS / Adjacent Regression Audit PASS / Persistence Re-development Gate Pending / 未 Release`
- 節點類型：交付點
- 父交付點：DEV-028、DEV-046、DEV-070；相容 DEV-053、DEV-089、DEV-095
- 是否計入產品交付完成：是（核心 implementation、local automated QA、獨立 QC 與指定相鄰 regression 已完成；儲存可靠性重開發、實機 supplemental 與 release gate 未完成，完成率仍依專案規則處理）
- 原始需求邊界：`USER-20260901-TASK-DETAIL-SUBTASK-SURFACE`
- 風險等級：Medium（新增可見入口、明細內導航、拖曳作用域、overlay／focus 與權限一致性）
- Spec Impact：`Compatible extension / prior out-of-scope re-entry`。DEV-028／046／070 先前不改
  `TaskDetailsModal` 內部資訊架構的限制只約束當時 DEV；本 DEV 明確重新進入該範圍，但不改
  canonical task／placement、權限或 authoritative transaction 語意。
- 執行規格：`ai-doc/specs/SPEC-098-task-detail-subtask-management.md`
- QA 計畫：`ai-doc/qa/QA-DEV-098-task-detail-subtask-management.md`
- QC 報告：`ai-doc/qc/QC-DEV-098-task-detail-subtask-management.md`
- ADR：不需要；局部 drag host 是本 DEV 可逆 UI 架構決策，領域權威已在 SPEC-089／095。

### 問題與使用者價值

目前使用者在父任務明細中無法直接看見與操作其子任務，必須關閉明細、回到看板尋找對應
L3+ 任務，再重新進入其他任務明細。此切換破壞父子脈絡，也讓同一批任務在看板與明細產生
兩套操作位置。成功結果是在父任務明細內直接完成子任務瀏覽、建立、編輯入口、拖曳、明細
切換與右鍵操作，同時維持看板既有資料、權限、交易、復原與互動語意。

### Human Confirmed 決策與 Architecture Memory Capsule

- 任務明細底部新增「子任務」區，預設展開並可收合；收合時仍保留標題與直屬子任務數量。
- 子任務採看板 L3+ 的扁平階層列與遞迴樹，不複製另一份 task/date/tag/action JSX。
- 看板與任務明細各自擁有局部 drag host；共用任務列、`useTaskPlacementController`、drop intent、
  placement commit 與 failure／undo contract。不得為追求同一 runtime context 而把看板
  `DndContext`、L1／欄位／工作台碰撞規則提升為全域 Provider。
- 任務明細遮住看板期間，拖曳目標只包含目前明細的可見子樹與「目前任務直屬層」；不允許
  拖向遮罩後方的看板、工作台或其他檢視。
- 點開子任務使用同一個明細視窗切換，不疊第二個 modal；需保留返回父任務的可辨識路徑。
- 從看板等入口直接開啟有父任務的明細時，標題列提供「回到上一階任務」按鈕，沿用同一 modal
  navigation stack 與 save guard。
- 父任務本機草稿必須先安全寫入；保存 pending或失敗時阻止切換，不能用導航掩蓋資料風險。
- 右鍵選單位於明細 overlay 上層；Escape 關閉順序固定為右鍵／子層浮窗優先，最後才是明細。
- 不新增第二層捲軸；子任務區跟隨明細主內容捲動。手機短滑維持捲動優先，長按才進入拖曳。

RD 執行時不得把「明細也在拖曳範圍內」解讀成背景看板也可命中。可拖曳範圍精確固定為：

```text
TaskDetailsModal 內目前可見 placement subtree
+ current details root 的 append-child drop target
- modal 外 Board／Workbench／other view targets
```

### RD 技術主管 Gate

- 結論：`通過（文件修正後）`。本方案處理 private Board row、Board-only drag host與單 ID details host
  的直接根因；沒有引入第二套 transaction或資料模型。
- 最小實作：抽一份 neutral checklist row／tree；Details建立local drag host；將既有 close-save
  continuation泛化為單一 typed transition；由小型 `useTaskDetailsNavigation` hook保存 stack。
- 明確不做：global `DndContext`、通用 overlay manager、多 modal／breadcrumb framework、完整重構
  `GlobalContextMenu`、或無 provider readback依據的 10 秒 save unknown狀態。
- 有界技術債：`GlobalContextMenu` 暫留 details host。只有未來出現第二個非 menu details host時，
  才另立 DEV／ADR拆為 details provider；不得在 DEV-098 預作框架。

### 主要流程

1. 使用者從既有任務入口開啟任務明細，向下即可看到預設展開的子任務區。
2. 區內依 placement order 顯示直屬子任務並遞迴呈現更深層任務；收合只隱藏樹，不改資料。
3. 點擊子任務前先完成目前明細草稿保存；成功後在同一 modal 切換至子任務，可返回父任務。
4. 右鍵或鍵盤選單沿用同一 task action catalog 與 permission guard；編輯仍進入任務明細，
   不新增 checklist row 行內改名。
5. 拖曳可在可見子樹內同層排序、改掛為其他可見任務的下層，或拉回目前任務直屬層；
   durable commit 成功才收斂畫面，失敗保留原位置並提供既有錯誤／復原回饋。
6. 合法 primary placement沒有子任務時顯示最小空白狀態與唯一「新增子任務」入口，沿用既有
   create-child command；tracking／readonly empty依 UI Entry Contract不顯示誤導 CTA。

### Current Scope

- [x] 明細底部的預設展開／可收合子任務區、直屬數量與最小空白狀態。
- [x] 看板 L3+ 與明細共用 task row／recursive placement tree／interaction controller；只由 host
      adapter 提供不同拖曳作用域與表面識別。
- [x] 細滑鼠點擊／右鍵、鍵盤 Enter／Shift+F10、手機 tap／scroll／long-press 行為一致。
- [x] 同層排序、可見子樹改掛、拉回目前任務直屬層，以及 primary／tracking placement 權限路由。
- [x] 同 modal 子任務導航、父路徑返回、draft flush、pending／failure 阻擋與 focus restore。
- [x] context menu／popover／modal 的 layer、outside click 與 Escape ownership。
- [x] 正常、載入、空白、錯誤、唯讀、權限拒絕、窄版、長內容與鍵盤狀態。

### Out of Scope

- 將看板與明細合併為單一全域 `DndContext`，或搬入看板專屬 L1／欄位／工作台 collision 邏輯。
- 從 modal 拖到被遮住的看板、跨檢視拖曳、工作台 staging 或新增跨看板導航。
- 重做任務明細為 drawer／route、堆疊多個 modal，或重設看板 L3+ 視覺語言。
- 在 checklist row 新增行內 title editor，或建立第二套右鍵、權限、gesture、transaction／undo 實作。
- 修改 task／placement schema、API、migration、RLS／角色能力、canonical ownership 或追蹤副本物化規則。
- 強化既有 task create 的 durable／rollback 語意；本 DEV 只共用現行 create-child command。
- commit、merge、push、deploy、production smoke 或 release。

### UI Entry Contract

- 子任務區固定插入 `TaskDetailsModal` notes section之後、歷史資訊 trigger之前，使用既有 modal body
  作唯一 vertical scroll owner。
- 扁平 header只有 chevron、「子任務」、直屬 placement count與合法時的「新增子任務」；
  展開後直接接共用 checklist tree，不新增 card shell、說明卡或內層 scrollbar。
- 目前任務直屬層仍保留可拖放語意，但移除「拖曳到此處新增為直屬子任務」文字、虛線與額外容器，
  不再佔用一整列版面；拖曳提示只在實際 hover 時顯示最小化底線。
- 直接開啟或切換到的子任務若存在可讀父 placement，標題列只顯示可聚焦的「回到上一階任務」按鈕；
  不顯示 navigation stack Back 控制。
- 標題下方完整階層路徑的每個祖先任務名稱均為可聚焦文字連結入口；點擊後沿用同一 modal
  navigation stack 與 save guard 導覽到該任務，當前任務標題維持非連結。
- `aria-expanded`、`aria-controls`、Enter／Space完整；entry首次 mount預設展開，同 entry可收合，
  navigate／back／reopen後重新預設展開，不寫 localStorage或 provider。
- primary empty且有create capability時只有一個 CTA；readonly只有中性空白文字。tracking root只投影
  explicit tracking children，empty時不顯示會暗示不存在 atomic tracking-child create的 CTA。
- 1440×900、1024×768、390×844、320×844不得有水平 overflow、menu／preview裁切或雙層縱向捲動。

### Implementation Contract

#### Shared surface

- 從 `KanbanChecklist.tsx` 抽出 neutral `TaskChecklistTree`／row，Board與Details都直接使用；
  task title／status／date／tag／action／gesture JSX只能存在一份。
- 看板專屬 dependency selection、record capture與filter projection改由 Board host adapter提供；
  Details adapter固定一般互動，不得 import `BoardView` context。
- `useTaskPlacementController` 只新增可選 `origin`／`commandDependencies`，其他 surface預設行為不變。
- `TaskInteractionSurfaceId` 新增 `task-details.subtask-row`；primary／tracking仍帶完整
  `taskId + placementId + placementKind`。

#### Local drag host

- `TaskDetailsSubtaskDragHost` 擁有 local `DndContext`、`MobileTaskActionContext`、desktop preview與
  `useTaskDragSession`。Board保留自己的 host，兩者不可巢狀或全域合併。
- `useTaskDragSession` 將 `boardSurfaceRef` 泛化為 drag／scroll／target scope refs；Details target adapter
  只接受 scope內 element，同 session mobile action rail是唯一例外。
- before／after、append-child與root append都必須 normalize至既有 drop intent，再呼叫
  `commitDesktopTaskDrag`／`commitTaskDragObservation`；Details不得自行改 `parentId`／`order`。
- root task不是 drag source；self、descendant、primary-under-reference、archived、missing、cross-workspace、
  scope外、permission-denied一律 no-op並清 transient。
- mobile short-scroll維持 scroll優先；long-press才進 session。auto-scroll owner是 modal body；
  presenter／rail layer必須高於 modal且低於 details-open context menu。

#### Same-modal navigation／draft gate

- `GlobalContextMenu` 透過 `useTaskDetailsNavigation` 把單一 `detailsNodeId` 改為 details entry stack，
  保存 task／placement／tracking identity、`returnFocusPlacementId`與 optional title focus intent；不保存DOM element。
- child click／Enter／menu open-details成功後 push；Back成功後 pop；Close清 stack與selection。
  DOM中 `TaskDetailsModal`數量恆為 1。
- `TaskDetailsModal` 將既有 `closeRequestedRef` 泛化為單一 `pendingTransitionRef`，共用 close、push、back、
  create-and-navigate：取消title／notes debounce、收集draft與failed updates、等待目前task版本既有callbacks settle。
- 只有 pending=0且failed=0且source task/version仍一致才執行一次 transition。save reject停留目前task、
  保留draft／Retry並清該次transition。此callback-only流程是歷史implementation baseline；2026-09-02起，
  accepted／not-accepted terminal、deadline／unknown 與 canonical readback 必須在任務儲存可靠性重開發時重新定案。
- pending期間其他transition請求no-op；placement pending、target missing／forbidden也不得切換。
- `taskDetailsHasLocalChanges` 在 transition pending／saving／failed期間保持 dirty，維持 DEV-097 safety。

#### Context menu／Escape／focus

- details-open時 global task menu backdrop／menu高於 modal與drag presenter；details關閉時保持既有層級。
- Escape一次只處理一層：active drag → context menu／popover／nested dialog → modal。
- context menu open、collapse、navigate、back、close前取消 local drag並清 preview、indicator、timer、body flag。
- menu／Back後優先回觸發 row；row消失時回 section heading；Close仍回既有外部 details origin。

### Repo／file impact

Implemented new files：

- `src/components/Wbs/TaskChecklistTree.tsx`
- `src/components/Wbs/taskDrag/taskMoveUpdateNormalization.ts`
- `src/components/TaskDetailsSubtaskSection.tsx`
- `src/components/taskDetailsNavigation.ts`
- `scripts/verify-dev-098-task-detail-subtasks.mjs`
- `scripts/verify-dev-098-task-detail-subtasks-pure.ts`
- `scripts/verify-dev-098-task-detail-subtasks-browser.pw.js`

Implemented modified files：

- `src/components/Wbs/KanbanChecklist.tsx`
- `src/components/Wbs/TaskPlacementTree.tsx`
- `src/components/Wbs/useTaskPlacementController.ts`
- `src/components/Wbs/taskDrag/taskDragCommit.ts`
- `src/components/Wbs/taskDrag/taskChildDropTarget.ts`
- `src/components/Wbs/taskDrag/useTaskDragSession.ts`
- `src/components/Wbs/taskDrag/taskDragTargetAdapter.ts`
- `src/components/Wbs/taskDrag/TaskDragPresenter.tsx`
- `src/components/TaskDetailsModal.tsx`
- `src/components/GlobalContextMenu.tsx`
- `src/interactions/task/types.ts`
- `src/interactions/task/resolveTaskInteraction.ts`
- `src/services/localTestService.ts`
- `package.json`
- `ai-doc/dev_task.md`、`ai-doc/documentation_map.md`、`ai-doc/specs/SPEC-098-task-detail-subtask-management.md`、
  `ai-doc/qa/QA-DEV-098-task-detail-subtask-management.md`

Schema、migration、provider／API、RLS、permission model、backup format與deployment environment均無變更。
若 RD 判定必須修改其中任一項，立即停止並回 PM／技術主管做 scope expansion review。

### Work Packages

| WP | 內容 | Gate |
|---|---|---|
| WP-098-A | 抽 shared checklist row／tree、Board adapter、controller command dependencies | source duplication＋DEV-095 parity |
| WP-098-B | focused navigation hook、單一 pending transition、push／back／close、focus | pure navigation＋save failure browser |
| WP-098-C | local drag host、root target、scope filter、section UI、overlay／Escape與4 viewports | background rejection＋gesture／RWD evidence |
| WP-098-D | verifier、targeted regression、artifacts與 QA handoff | S01～S08、P01～P10、B01～B16且no P0/P1 open |

執行順序固定 A→B→C→D；A未證明 Board baseline不變前不得保留兩份 row，B未完成前不得啟用
child navigation，C scope rejection未通過前不得開啟 drag。

### Acceptance Criteria

- `AC-098-001`：有／無子任務的明細都能辨識子任務區；首次開啟預設展開，切換可由 pointer
  與鍵盤操作，收合不改任何任務資料。
- `AC-098-002`：明細與看板 L3+ 的 primary／tracking 任務使用同一 task content、controller、
  tree 與 action source；host 差異不得形成 duplicate renderer 或第二套 commit。
- `AC-098-003`：桌面、手機與鍵盤可在明細可見子樹完成排序、改掛與回到直屬層；背景看板
  不可命中。
- `AC-098-004`：無效 self／descendant、唯讀或缺權限 drop 必須 fail closed，且不得產生重複、
  遺失或循環。
- `AC-098-005`：點開子任務不堆疊 modal；直接開啟或切換到的子任務可由標題列唯一按鈕回父任務，不顯示
  Back 按鈕；Close stack 與 focus 結果正確。
- `AC-098-006`：父任務 title／notes 等本機草稿保存成功後才切換，
  pending或failure時停留原任務並顯示可恢復狀態。
- `AC-098-007`：右鍵選單完整可見於明細之上，outside click 與 Escape 只關閉最上層互動，
  不得誤關明細或遺留 selected／focus／drag transient state。
- `AC-098-008`：primary／tracking／viewer／derived／revoked actor使用相同 guard；tracking只顯示
  explicit descendants且不越權。
- `AC-098-009`：primary empty CTA與readonly／tracking empty狀態符合 UI Entry Contract。
- `AC-098-010`：同一動作沿用 DEV-089 authoritative placement transaction 與既有 undo／failure
  contract；provider fault 後來源位置與完整子樹仍可讀且不出現假成功。
- `AC-098-011`：明細只有一個主要縱向捲動 owner；1440×900、1024×768、390×844、320×844
  無水平 overflow、浮層裁切、重疊或手機短滑誤拖。
- `AC-098-012`：從清單、看板、甘特、行事曆及心智圖既有明細入口進入時功能一致；
  正常 fixture 不得出現 visible error、異常空資料或權限外 action。

### Failure／Recovery Contract

| Failure | 必要結果 |
|---|---|
| save pending／failed | current task、draft、stack不變；callback settle／Retry前不導航 |
| target missing／forbidden | current entry不變，section近端顯示錯誤 |
| placement pending | navigation暫停；source subtree仍可讀 |
| invalid／scope外 drop | no-op、清 transient、無 success feedback |
| placement persistence failure／unknown | 沿用 SPEC-089 source retention，parent／order不 optimistic |
| create command未產生 target | 不 push；沿用既有 create-child error feedback，不另造第二個 shell |

### Verification／Evidence Contract

- Executed commands：`verify:dev-098-task-detail-subtasks`、
  `verify:dev-098-task-detail-subtasks-pure`、`verify:dev-098-task-detail-subtasks-browser`、
  `verify:dev-098-task-detail-subtasks-qc`、
  `npx tsc --noEmit`、`npm run build:test`。
- Artifacts：`output/qa/dev-098/result.json`、`output/playwright/dev-098/result.json`、
  `output/playwright/dev-098/screenshots/`、`output/qc/dev-098/task-detail-subtasks-qc-result.json`、
  `output/qa/dev-098/runtime-cleanup.json`、`output/qa/dev-098/runtime-cleanup-final-20260902.json`、
  `output/qa/dev-098/adjacent-audit-final-20260902.json`。
- 核心 gate為 S01～S08、P01～P10、B01～B16；詳見 `QA-DEV-098`。本輪 S00～S08 已 22/22 PASS，
  pure P01～P10 已 10/10 PASS，browser B01～B16 已 16/16 PASS、diagnostics 0；完整 DEV-098 核心證據
  已取代早期 targeted 5/5 紀錄。獨立 QC 已由獨立 read-only verifier 另行確認，不由 local automated evidence 推定。
- 首要 regression：DEV-028、046、053、054、055、070、089、095、097；source assertion／build不得
  取代 normal UI rendered evidence。
- 暫時 server必須記錄 project／purpose／port／process tree／cleanup condition，完成前只停止 task-owned
  runtime並確認 port released。

### Stop Conditions

- Details存在 duplicate row／action／commit，或為共用而提升 global Board `DndContext`。
- modal可命中背景 surface，或 task／placement／tracking identity混用。
- dirty／pending／failed／unknown仍可切換，或舊 callback污染新 entry。
- context menu／drag presenter被遮、Escape一次關兩層、focus落 body。
- tracking descendants／mutation越權，或 placement failure產生 ghost／duplicate／cycle／假成功。
- 任一必要 viewport水平 overflow、雙層 scrollbar、short pan誤 drag。
- P0／P1未關閉、必要 verifier／normal UI evidence／受影響 regression缺失。

### RD Readiness Gate

- 產品決策待確認：0。
- 歷史 Spec preflight：`Compatible extension / prior out-of-scope re-entry`；舊 persistence amendment 已放棄，文件衝突必須在重新開發時重新判定。
- Persistence amendment：新契約尚未建立；
  任務儲存可靠性尚未重新開發與驗證，故 DEV-098 不得視為 persistence release-ready。
- DEV-098 原 scope 文件缺口：0；新增 P1 persistence 缺口由 DEV-099 最小 capsule 管制，不能沿用本行宣稱 release ready。
- RD implementation：完成；shared surface、local drag scope、single-modal navigation、typed save continuation、
  overlay ownership與verifiers已落地。
- Local automated QA：DEV-098 核心 S00～S08 22/22、pure P01～P10 10/10、browser B01～B16 16/16、
  diagnostics 0，並通過 TypeScript、build:test、DEV-002、DEV-028、DEV-054、DEV-070、DEV-089、DEV-095、
  DEV-097；fresh affected-case regression audit 的 DEV-046 32/32＋5/5、DEV-053 31/31＋10/10、
  DEV-055 34/34＋18/18、DEV-095 4/4 均 PASS，未使用 waiver。狀態為
  `Core Local Automated QA PASS / Independent QC PASS / Adjacent Regression Audit PASS`；任務儲存可靠性重開發、
  實機 supplemental 與 release gate pending。

## DEV-099：任務儲存可靠性重新設計

狀態：延後
開發文件成熟度：Brief Ready
節點類型：交付點
是否計入產品交付完成：是（延後，完成率貢獻 0）
原始需求邊界：使用者於 2026-09-10 決定放棄既有候選實作、設計與驗證歷史，未來從目前程式重新開發。

### 重開發目的

任務儲存流程必須有可觀察、可收斂且不遺失使用者輸入的結果。重新開發前需重新比對目前分支與正式環境，任何舊實作、舊測試結果或舊 release 資料都不具權威性。

### 最小驗收契約

- 已接受的儲存操作必須能從 canonical source 讀回；未接受的操作不得留下永久 pending。
- request 成功、失敗、逾時或 response lost 都必須收斂為明確狀態，重試不得產生重複資料。
- 快速連續編輯、自動儲存、切換任務及晚到回應不得以舊值覆蓋新值。
- 關閉、返回、重新開啟與重新載入後，標題及其他已確認欄位不得遺失。
- 測試必須涵蓋權限拒絕、網路中斷、並行寫入、canonical readback 與 fixture 完整清理。
- 新實作通過同一 source revision 的 QA/QC 與 release gate 前，不得部署。

### Re-entry trigger

只有使用者明確重新啟動此需求後，才建立新的 SPEC、QA、QC 與實作分支。第一步是重新盤點現行程式、正式環境行為、資料契約及可重現案例，不得從已放棄內容直接移植。

## DEV-100：一般任務建立重試冪等

- 文件成熟度：`Future Phase Captured / Brief Ready / Lane 3 / Not Requested`
- 狀態：待排；未授權實作
- 節點類型：交付點
- 來源：`USER-20260902-TASK-CREATE-RETRY-DUPLICATE`；使用者確認第二筆「大陸PCT」為其重試產物
- 是否計入產品交付完成：是（目前完成率貢獻0）

### Future Phase Capsule

- 問題：一般任務create缺少operation key／authoritative replay；使用者在UI狀態未知下合理重試，可建立第二筆。
- 先決產品決策：定義「同一次建立操作」identity、key lifetime、reload／跨分頁／response-lost retry語意。
- 建議方向：client持有stable operation key，DB unique或authoritative RPC回傳canonical row與replay結果；不得用title、parent或短時間窗猜測重複。
- Acceptance方向：同key sequential、parallel、response-lost retry最終exactly one row；不同operation即使同名也可建立兩筆。
- 風險／Lane：任何schema、unique、RPC或migration屬Lane 3，需Supabase TEST rehearsal、backup／rollback、RLS與release gate。
- 關係：與 DEV-099 分開重開發；兩者均不得沿用已放棄的實作或證據。
- 重新進入：PM／使用者另行啟動後，建立獨立SPEC／QA；目前不得產生migration或預填PASS。

## DEV-101：任務排序整數契約

- 文件成熟度：`Future Phase Captured / Brief Ready / Lane 3 / Independent Closure`
- 狀態：待排；未授權實作
- 節點類型：交付點
- 來源：`PRODUCTION-POSTGRES-20260902-ORDER-BIGINT-EVIDENCE`
- 是否計入產品交付完成：是（目前完成率貢獻0）

### Future Phase Capsule

- 問題：`wbs_items.sort_order`為bigint，但前端多個排序入口可產生fractional order；這是production已確認缺陷。
- 因果邊界：錯誤時間與任務儲存事件接近，但沒有 operation correlation 證明兩者相同；必須獨立處理。
- 建議方向：維持bigint-compatible integer canonical order，由共用command／server依before／after／parent intent計算；非safe integer在boundary fail closed，不可silent round。
- 替代方向：只有產品確定長期需要fractional ranking，且完成migration／index／RPC／backup效能盤點後，才評估numeric。
- Acceptance方向：drag、insert、Mind Map、context menu、primary／tracking placement、Realtime與backup roundtrip均不讓decimal抵達bigint。
- 風險／Lane：Lane 3；需writer inventory、ADR／SPEC、Supabase TEST migration rehearsal、rollback與獨立release evidence。
- 關係：獨立 P1 缺陷；未完成前不得宣稱 order defect 已關閉。
- 重新進入：RD lead／DB owner核准資料契約後，建立獨立SPEC／QA；目前不得修改既有migration或production schema。

## DEV-105：會議任務討論時間預約

- 文件成熟度：`Brief Ready / Human Confirmed`
- 狀態：待排
- 節點類型：交付點
- 父交付點：DEV-005
- 相關契約：DEV-007、DEV-070
- 是否計入產品交付完成：是（尚未實作，完成率貢獻 0）
- 原始需求邊界：`USER-20260904-MEETING-TASK-RESERVATION-NUMBER`
- 風險等級：Medium（新增會議模式右鍵入口、主持人限定寫入、會議與任務關聯資料、任務卡可見狀態）
- Spec Impact：`Intentional scope extension`；使用者明確解除 SPEC-005「不做逐項時間控管」中與本功能衝突的局部非範圍，但仍不建立完整議程主持、計時、總額或投票系統。SPEC-007 的原生任務操作與 SPEC-070 的共用 Semantic Action／Guard／Command 邊界維持有效。

### 問題與使用者價值

- 會議主持人目前需在系統外收集各議題預約數字，任務卡本身無法顯示該議題已安排的值。
- 成功結果是主持人可在不中斷會議看板工作的情況下，直接從任務右鍵填值；所有觀看同一會議任務的人可從任務列辨識已預約數字。
- 任務名稱維持主要視覺焦點；預約值只在存在時占用最小空間，不替未預約任務建立提示、占位或額外列。

### Human Decision Brief（2026-09-04）

- 第一版由會議主持人統一預約；不開放其他參與者新增或修改。
- 一個會議中的一個任務只保留一個預約數字；不支援多人預約、合計或人員明細。
- 預約入口只放在任務右鍵選單；點擊「預約時間」後直接進入數字輸入。
- 任務有預約值時才顯示；沒有值時完全不顯示未預約狀態或空白占位。
- 卡片顯示單一無框亮黃色底黑字時間膠囊 token 與純數字，例如 `15`；不顯示圖示、單位或額外說明。
- 卡片資訊順序固定為「任務名稱 → 截止日 → `[預約數字]` → 下層任務展開按鈕」。無截止日或無下層任務時，缺少的既有元素自然省略，預約數字仍維持在標題後方的 metadata 區域。
- 已拒絕：參與者自行預約、多人預約、未預約提示、分鐘文案、總時數、卡片左側時間籤與完整會議時間管理。

### 主要流程

1. 主持人進入會議模式，在任務上開啟既有右鍵選單。
2. 選單顯示「預約時間」；點擊後在同一選單範圍直接顯示並聚焦數字輸入，不另開 Modal 或新面板。
3. 已有值時輸入框預選既有數字；主持人輸入正整數後以 `Enter` 儲存，或以 `Escape` 放棄修改。
4. 儲存成功後選單關閉，任務卡在截止日後、展開按鈕前顯示純數字標記。
5. 主持人清空既有值並儲存時取消預約；標記隨即消失。

### 角色與狀態矩陣

| 角色／狀態 | 右鍵「預約時間」 | 已預約數字 | 寫入能力 |
|---|---|---|---|
| 會議模式／主持人 | 顯示 | 有值才顯示 | 可新增、修改、清除 |
| 會議模式／非主持人 | 不顯示 | 有值才顯示 | 無 |
| 非會議模式／任何角色 | 不顯示 | 不顯示 | 無 |

### 第一版範圍

- 在會議模式的既有任務右鍵選單加入主持人限定的「預約時間」。
- 以同一選單中的最小 inline editor 接受數字輸入；不建立獨立 Modal、Drawer 或常駐工具列。
- 在會議看板可見的任務表面呈現單一純數字標記，且同一 canonical task 的投影不得出現互斥值。
- 預約資料邏輯上屬於「本次會議 × canonical task」；不得把跨會議會變動的值誤當成永久 TaskNode 屬性。
- 保留既有任務卡主要點擊、拖曳、右鍵開啟、截止日、標籤與下層任務展開行為。

### 非範圍

- 參與者自助預約、多人預約、預約者姓名、多人加總與明細。
- 未預約提示、空值 badge、主持人待排清單或自動提醒。
- 單位顯示、開始／結束時刻、倒數計時、超時提示、總時數、會議預算或自動議程排序。
- 完整議程管理、投票、跨 board 會議或新的會議操作列。
- 非會議模式的預約顯示與編輯。

### Architecture Memory Capsule

- Logical identity：每筆值由 active meeting identity 與 canonical task identity 唯一定位；tracking placement 只投影同一值，不建立第二份預約資料。
- Write owner：產品契約是「主持人唯一可寫」；主持人實際身分來源、Guard 與 provider 權限檢查點在升級 `RD Contract Ready` 時依現行 record／board role authority 固定。
- Presentation owner：新增動作需沿用 DEV-070 的 task action catalog、profile、permission guard 與 command 邊界；右鍵 presenter 不得直接自行寫資料。
- Display：新增共用 `MeetingTaskReservationMark` 集中純數字的單一無框亮黃色底黑字時間膠囊 token、semibold、tabular numbers 與空值 DOM=0 規則；不渲染圖示。L1、L2 與 L3+ presenter 都在 date 後使用；L2 另以 `rowTrailing` 把 toggle 固定在 mark 後。

### 驗收方向

- [ ] 從正常會議入口進入後，主持人右鍵任務可找到「預約時間」，非主持人與非會議模式看不到該動作。
- [ ] 點擊動作即出現已聚焦的數字輸入；已有值時可直接覆寫，`Enter` 儲存、`Escape` 取消，清空後儲存可移除。
- [ ] 任務只有在存在預約值時顯示純數字時間膠囊 token；不顯示圖示、`[]`、單位、預約者、未預約提示或占位。
- [ ] 顯示順序為「任務名稱 → 截止日 → `[數字]` → 展開按鈕」，且不增加任務卡高度或建立新資訊列。
- [ ] 正常卡片點擊、拖曳、右鍵、日期、標籤與下層任務展開行為沒有退化。
- [ ] 儲存、取消、清除、重新載入與同一 canonical task 投影的結果一致；失敗時不得顯示未持久化的成功值。
- [ ] 1440×900、1024×768 與 390×844 的實際畫面沒有水平 overflow、重疊、按鈕擠壓或必要標題異常截斷。
- [ ] 所有控制具有可存取名稱、鍵盤焦點與清楚的失敗狀態；不能只靠顏色判斷是否有預約。

### 驗證與證據方向

- UI Entry：以會議建立者／主持人從正常會議入口開啟看板，再從任務右鍵進入 inline editor；不得只用 direct component harness 證明入口存在。
- Happy path：新增、覆寫與清除預約值，驗證卡片顯示、持久化 readback 與重新載入一致。
- Fail-seeking：以非主持人開啟相同任務，確認 action 不進入 DOM 且 mutation 被 Guard 拒絕；另模擬保存失敗，確認卡片不出現假成功值。
- UI evidence：最終 frozen candidate 需記錄 source revision、角色、route、viewport、操作步驟、右鍵輸入狀態、保存後卡片截圖、visible-error sweep 與 overflow 量測。
- Engineering evidence：至少包含 action/profile/permission pure 或 integration test、meeting/task identity persistence test、TypeScript、targeted lint、test build 與受影響 task-menu／meeting-mode regression。

### 待 RD Contract Ready 固定的工程決策

- 主持人的權威身分來源與 meeting draft 尚未持久化時的識別生命週期。
- 預約值的正整數範圍、空值清除契約、並行寫入與失敗恢復方式。
- 現有 Local Test、Firebase、Supabase 各 provider 的最小持久化／讀取邊界，以及是否需要 migration。
- L2 卡片、L3+ checklist、tracking projection 與其他 task surface 的精確顯示／編輯矩陣。

### Execution Boundary

- 本輪只完成 `Brief Ready` 文件與 canonical map／DEV 登錄；不修改產品程式、測試、schema、migration、provider、Git index或 release artifacts。
- 使用者提出「交 RD 評估」時升級同一 DEV 到 `RD Contract Ready`；提出「開始開發」或「完成 dev_task」時，先補齊 Medium lane 的 `RD Implementation Ready`、最小 QA 與 targeted QC 契約再實作。

## DEV-109：會議期間看板變更即時記錄與 AI 整理修復

- 文件成熟度：`Implemented / Candidate Verification In Progress / QA-QC Pending / NOT RELEASED`
- 狀態：開發完成，候選驗證中；尚未進入正式 release
- 節點類型：開發點
- 父交付點：DEV-007；相容 DEV-011、DEV-012、DEV-020、DEV-021、DEV-022、DEV-024、DEV-066、DEV-094、DEV-106、DEV-108
- 是否計入產品交付完成：否（修正既有交付點，不新增獨立產品能力）
- 原始需求邊界：`USER-20260907-MEETING-PROJECT-CHANGE-IMPORT-QUALITY-GATE-GAP`、`USER-20260908-LIVE-MEETING-CHANGE-CAPTURE-AI-ORGANIZE-ONLY`
- 風險等級：Medium（使用者可見流程，跨 task mutation、meeting session activity、draft content 與 AI synthesis）

### 問題與使用者價值

使用者在會議中調整專案內容後，預期變更可成為會議紀錄草稿的一部分；正式環境目前卻顯示
`AI整理失敗，原草稿已保留` 與 `AI synthesis output did not pass the meeting record quality gate`，內容編輯器仍為空白。

真正問題不是 AI 沒有回溯匯入，而是既有 live meeting capture 沒有完整落實：部分內容修改沒有 meeting activity，
且已捕捉的 activity 只留在記憶體 buffer，沒有立即成為使用者可見的目前會議紀錄內容。使用者因此必須按 `AI整理`
才可能看見變更；一旦 AI 品質閘門失敗，editor 就像完全沒有記錄。

成功結果是：開啟會議功能的當下建立 capture boundary，之後有意義的看板變更在任務儲存成功時即時進入目前會議草稿；
`AI整理` 只重新組織這些既有內容與人工速記，不查詢或匯入會議開始前的專案變更。

### 已確認事實與根因鏈

1. `startMeetingRecord` 將 `isMeetingMode` 設為 `true` 並建立或沿用 meeting draft；這是既有 live capture 的啟停邊界。
2. `useWbsStore` 在看板 mutation 後呼叫 `recordMeetingTaskActivity`；record store 只在 live meeting 接受並寫入 `meetingActivities`。
3. 現行 `recordMeetingTaskActivity` 只追加 memory buffer，不更新 `draft.content`，所以使用者無法即時看到已捕捉內容。
4. `buildTaskUpdateActivities` 尚未涵蓋任務名稱、任務說明及備註內容修改，造成這些儲存級變更完全沒有 live source。
5. `synthesizeMeetingDraft` 使用目前草稿與目前 session 的 `meetingActivities`；不查詢 provider history 是正確責任邊界，不是缺陷。
6. `SPEC-007` 已定義會議開始後收集任務變更；DEV-011／012 只要求 AI 將來源整理成自然語言、避免發布逐筆流水帳。
7. `匯入專案變化` 是 DEV-020／094 的獨立明確操作，用於使用者主動選擇的過去區間，不得暗中併入 `AI整理`。
8. AI quality gate 失敗會保留原草稿；但若 live evidence 從未投影到原草稿，正確的 fail-closed 行為仍會呈現不合理空白。

### Spec Impact Preflight

- `SPEC-007`：`Implementation needs correction + intentional refinement`。保留會議開始後自動捕捉；補足內容欄位並把 activity 即時投影成可見 working content，但不得恢復無限逐筆流水帳。
- `SPEC-011／012`：`Compatible clarification`。AI source 仍限目前草稿、人工補記與會中實際變更；AI 只重新整理，不做歷史查詢或即時 AI 生成。
- `SPEC-020／094`：`No-change boundary`。過去專案變更仍只能由使用者明確操作 `匯入專案變化`；其日期、cutoff、protected batch 與 provider query 不納入本 DEV 主流程。
- `SPEC-012`：仍禁止把任務靜態狀態或未變更快照當會議內容；只允許 capture boundary 後實際發生且可追溯的差異。
- `SPEC-021／022／024`：保留單一紀錄、人工內容與明確匯入內容的 preserve guard；AI 失敗不得移除 live working content。
- `SPEC-109`：`Target authority / RD Implementation Ready`。固定 save-level ticket、segment／aggregate、內容最小化、
  working projection、recovery、AI source、failure 與 work package。
- `QA-DEV-109`：`QA Plan Ready / Execution Pending`。固定 deterministic、真實 browser、failure injection、privacy 與回歸 gate。
- `SPEC-069／106`：`No-change recovery boundary`。Snapshot v2、signature、IDB version／store／scope／TTL 全部不變；
  既有 `draft.content` 仍會被本機 snapshot 保存。F5／crash recovery 只恢復已可見正文，重新開啟後建立新 segment，
  不續接 reload 前的暫態 baseline、ticket 或 aggregate。
- ADR：不需要。沿用既有 task mutation、meeting draft、local recovery 與 synthesis authority；若後續需擴張長期保留、
  跨工作區可見性、provider schema、remote recovery 或權限，再停止並重新判斷。

### Human Decision Brief

- 2026-09-08 決策 1：第一版有意義變更 allowlist 為任務名稱、任務說明、備註、狀態、日期、主責／協作、標籤、建立與封存。
- 決策 1 邊界：只在完成儲存後建立事件；排除逐鍵輸入、純排序、純拖曳及不改變任務語意的版面操作。
- 2026-09-08 決策 2：任務名稱保存前後值；任務說明與備註保存實際改動的正規化純文字片段及不可逆的前後內容雜湊，不保存整份舊稿。
- 決策 2 修正邊界：上述資料只作目前 meeting session evidence 與 draft 去重；provider activity history 不是 live meeting 紀錄的權威來源，不新增長期內容事件保存。
- 2026-09-08 決策 3：開啟會議功能後才開始捕捉看板變更，並在任務儲存成功時即時寫入目前會議紀錄內容；會議開始前的變更不自動帶入。
- 決策 3 AI 邊界：`AI整理` 只重新整理目前會議紀錄內容與本次 meeting activity，不觸發過去專案變更查詢；歷史匯入維持獨立明確操作。
- 2026-09-08 決策 4：同一 meeting session 內，同一任務同一欄位的反覆修改，在可見 working content 中只合併為「會議開始值 → 最新值」，不顯示中間過程。
- 決策 4 淨值邊界：若最新值回到會議開始值，該欄位視為 net no-op，從 working content 與 AI source 移除；底層只保留去重與 reconcile 所需的 event identity，不在正文呈現。
- 2026-09-08 決策 5：離開會議模式即關閉目前 capture segment；重新開啟同一草稿時保留既有內容，但從重新開啟時間建立新的 segment 與欄位基準。
- 決策 5 中斷邊界：會議關閉期間的看板變更不補抓、不回溯，亦不得由 `AI整理` 帶入；不同 segment 的既有正文不得因新 segment 啟動而被清除。
- Rejected：完整任務快照、逐鍵記錄、內容 before／after 全文雙份保存、另建永久 audit archive、將所有拖曳／排序流水帳當會議內容。
- Allowed engineering assumptions：差異演算法、正規化與雜湊格式由 RD 依現有 TypeScript／provider 慣例決定，但必須 deterministic、不可由雜湊還原內容且可跨重試去重。
- Human decision gate：產品語意、資料邊界與主要驗收已完成；repo 級工程契約已由 `SPEC-109` 固定，不再需要使用者補工程選項。

### 目標流程

```text
開啟會議功能
  → 建立新的 capture segment 與 boundary
  → 使用者在看板完成一次有意義變更儲存
  → 建立資料最小化的 session activity
  → 即時更新目前 draft 的可見 working content
  → 使用者可繼續速記或按 AI整理
      ├─ AI 成功：重整目前 draft 與本次 activities，保留人工內容與 task links
      └─ AI 失敗：原 working content 原樣保留，可重試

離開會議功能
  → 關閉目前 capture segment
  → 會外看板變更不記錄、不補抓
  → 重開同一草稿時保留既有內容，另建新 segment 後繼續即時記錄

過去專案變更
  → 只有使用者明確操作「匯入專案變化」時才依既有 DEV-020／094 流程處理
```

### Current Scope

- 修復既有 meeting-mode live capture，不建立新的歷史匯入或 provider readback 路徑。
- 將 capture boundary 後的看板變更在儲存成功時即時正規化、去重並更新目前 draft working content。
- AI quality gate、timeout 或模型錯誤不得撤銷已存在於草稿的 live change evidence。
- 第一版 allowlist 固定為任務名稱、任務說明、備註、狀態、日期、主責／協作、標籤、建立與封存；一律在完成儲存後建立事件。
- 名稱保留前後值；說明／備註只使用實際變動的純文字片段與前後雜湊，不保存完整舊稿或新增永久 event payload。
- 以 `meeting draft + capture segment + task + field` 作為可見合併鍵；同 segment 後續儲存只更新最新值，不追加中間版本，回到該 segment 開始值時移除該欄位的淨變更。
- 離開會議模式即停止接受新 activity；重開同一草稿時保留舊 segment 正文，建立新 segment、時間邊界與欄位基準後再接受新變更。
- 保留同一事件只呈現一次、同一會議一份主紀錄與 task links 可追溯；歷史匯入 cutoff 契約維持獨立且不變。
- `AI整理` 只重整目前內容，不查詢 provider activity history，也不自動觸發 `匯入專案變化`。

### Out of Scope

- 不把任務目前完整 description／detail notes 快照直接灌入會議紀錄。
- 不記錄每次鍵盤輸入、游標移動、純排序、純拖曳或低價值版面操作。
- 不在會議正文或 AI 輸出保留同欄位的中間修改流水帳；使用者自行輸入的人工速記不受此限制。
- 不保存任務說明／備註的完整舊稿，不新增永久 audit archive 或擴張既有資料可見性／保存期限。
- 不讓 `AI整理` 回溯、補抓或自動匯入會議開始前的專案變更。
- 不捕捉、查詢或推測兩個 capture segment 之間的會外看板變更，也不跨 segment 改寫既有事件的起始基準。
- 不修改 `匯入專案變化` 的日期、cutoff、provider query、protected batch 或發布基準。
- 不把 `AI整理` 變成發布前必經條件；使用者仍可直接手寫、存草稿或依既有流程發布目前內容。
- 不建立逐字稿、錄音、跨看板匯入、完整 audit viewer、版本差異瀏覽器或新的會議流程面板。
- 原文件升級階段不修改 schema、migration、provider、Edge Function、產品程式、測試、Git index 或 release artifact；目前
  implementation 已依 `SPEC-109` 落在既有 TypeScript store／utility 路徑，仍未進行 schema、migration 或正式 release 變更。

### UX Intent 與 UI Entry

- Target actor：已進入會議模式、可編輯目前看板與會議草稿的使用者。
- 正常入口：使用者由既有入口開啟會議功能即開始 capture；看板任務儲存是即時記錄觸發點，右側 `AI整理` 只整理目前內容。
- 主物件仍是會議內容 editor；不得新增常駐摘要卡、事件計數面板或第二套結果容器。
- 正常成功以 editor 內出現內容為主要回饋；一般成功提示維持最小且短暫。
- AI 降級時使用「AI整理失敗，原內容已保留」的等效短訊息並保留重試；即時 working content 不得消失。
- `匯入專案變化` 維持既有獨立入口，不因點擊 AI 而改變狀態、日期或 cutoff。

### RD Engineering Contract

- Authoritative spec：`ai-doc/specs/SPEC-109-meeting-live-task-change-capture.md`。
- QA authority：`ai-doc/qa/QA-DEV-109-meeting-live-task-change-capture.md`。
- Capture truth：WBS mutation 前建立 immutable ticket，只有 provider ack 或 canonical readback 確認後才 commit；
  `mutationId` 跨 completion／readback／retry 穩定且 exactly-once。
- Segment truth：每次 `startMeetingRecord` 都新建 segment；主動離開、F5、crash 或頁面重載都終止原 segment。
  recovery 只保留既有 `draft.content`，不得續接 reload 前的暫態 baseline、ticket 或 aggregate。
- Aggregate truth：key 為 `draftId + segmentId + nodeId + fieldKey`；baseline 固定、latest 依 confirmed commit sequence 更新，
  hash 回到 baseline 即移除 net no-op。
- Content privacy：title 保存完整前後值；為正確計算「segment 起始值 → 最新值」，description／note 的完整純文字 baseline
  只允許存在目前分頁的 volatile runtime。每次 confirmed commit 由 baseline 與 latest 重新計算 deterministic bounded diff
  與 SHA-256；完整 baseline／latest 不得進 draft、metadata、recovery、provider payload、log 或 telemetry，segment 關閉／reload／logout 即釋放。
- Note alias：`detailNotes` 為 UI canonical；同 mutation 同時更新 `description` 時抑制 compatibility duplicate。Note 依 id 比對，純重排 no-op。
- Projection：在既有 editor 直接顯示 `- 會中變更｜@[任務](task:id)：欄位 before→after`；無常駐容器。
  以 `lineIndex + exactText` reconcile；人工修改／刪除後 preserve + detach，後續另開 projection generation。
- Recovery：不新增 recovery schema 或 signature 欄位；沿用 DEV-106 對 `draft.content` 的既有 round-trip。remote recovery request 維持 0。
- AI：權威輸入是目前 editor raw content；DEV-109 新 capture 不另寫 `meetingActivities`，避免同一證據出現第二份來源。
  每條 active system projection 在合併結果中恰好一次，且不得呼叫 history/import。AI 成功時同步 rebase
  `meetingSynthesis.sourceContent`／`outputContent`；若人工編輯使 trace 無法唯一 reconcile，保留正文、清除 stale trace 並 detach projection。
  任何 quality/provider/merge/reconcile failure 都 byte-preserve 原稿與 evidence。
- Historical import：DEV-109 不新增 live-only event type，也不得重用 `PROJECT_CHANGE` 表示 live capture；DEV-020／094
  provider query、cutoff、protected batch 與 publish baseline 維持原樣。

### Data／API 與 failure boundary

- 新增集中型別：`MeetingLiveCaptureTicket`、`MeetingLiveCaptureSegment`、`MeetingLiveFieldAggregate`、
  `MeetingLiveContentValue`、`MeetingLiveProjectionAnchor`、`MeetingLiveCaptureRuntime`；禁止 UI/store/service 重複定義。
- 新增 pure owner `src/utils/meetingLiveTaskChanges.ts`，負責 allowlist、normalization、SHA-256、bounded diff、net-change aggregate、
  projection 與 anchor reconcile；不得存取 provider／DOM／Zustand。差異演算法屬內部實作，但 golden vectors、fragment 上限與 deterministic output 必須固定。
- `useWbsStore.updateNode` 回傳／重試路徑必須攜帶 stable capture context；TaskDetails 不得因既有 `skipActivity` 漏掉後續
  confirmed live capture。Create、batch、forest、dependency schedule 與含 allowlist delta 的複合 placement 路徑各自在 persistence terminal success 後 commit；純 placement／drag 為 0 ticket。
- `useWbsStore` 對 allowlist mutation 不得再雙寫 record store legacy `meetingActivities`；provider audit/activity log 可維持獨立路徑，
  但其 success／failure 都不是 DEV-109 capture truth。
- 如果 task persistence 失敗／unknown，不顯示 live line；如果 task 已保存但 hash／projection 失敗，不回滾 task，保留 draft，
  於 editor 附近顯示最短可重試錯誤。
- late completion 若 segment closed、draft／board 不符，直接丟棄；不得寫入下一 segment。
- link removal 只能經既有 content sync，且無 manual／legacy／quick-note／import／其他 aggregate 引用時才可移除。
- reload／recovery 後僅以已恢復正文為權威並建立新 segment；不得從歷史任務資料推測 reload 前 aggregate。
  AI failure 保留 content、metadata、taskLinks 與目前 runtime aggregate／projection signature。

### Work Packages／依賴順序

1. `WP-109-A Pure contract`：型別、normalization、SHA-256、bounded diff、net no-op、projection reconcile 與 volatile-runtime privacy guard。
2. `WP-109-B Persistence truth`：update/create/batch/forest/placement/dependency 的 confirmed commit；TaskDetails stable retry identity。
3. `WP-109-C Draft projection/lifecycle`：record store segment、volatile aggregate、editor line、task links、reload 新 segment 與 late-close isolation；DEV-106 recovery schema 不變。
4. `WP-109-D AI source/preserve`：raw-content source、system-line exact-once、meetingSynthesis trace rebase、repeat synthesis、human/import/quick-note preserve 與 failure rollback；不新增 live event type。
5. `WP-109-E Candidate verification`：static、browser、failure injection、targeted regression、type/lint/build、evidence freeze。

順序固定 A→B→C→D→E。A 的 privacy/diff vectors 未過不得進 B；B 的 persistence truth 未過不得在 C 顯示成功；
D 的 preserve gate 未過不得覆蓋草稿。RD 只可在 E 後交 QA/QC，不能自封 PASS。

### File Ownership

| 檔案 | RD 責任 |
|---|---|
| `src/types/index.ts` | live runtime 集中型別；不新增 recovery／provider schema。 |
| `src/utils/meetingLiveTaskChanges.ts`（new） | pure capture、privacy、aggregation、projection 與 reconcile authority。 |
| `src/store/useWbsStore.ts` | persistence-confirmed ticket lifecycle；activity log 與 live capture 解耦。 |
| `src/components/TaskDetailsModal.tsx` | 保存／readback／retry 穩定 capture identity；不直接寫 draft。 |
| `src/store/useRecordStore.ts` | segment、aggregate、projection、task links、AI transaction。 |
| `src/hooks/useMeetingDraftRecovery.ts`、`src/services/meetingDraftRecoveryService.ts` | 預期 0 修改；以 regression 證明既有 content round-trip、signature、IDB 與 0 remote request 均未變。 |
| `src/utils/meetingRecordSynthesis.ts`、`src/utils/humanDraftSynthesisMerge.ts` | raw-content exact-once、trace rebase、preserve/reconcile。 |
| `supabase/functions/synthesize_meeting_record/index.ts` | 不新增 live event；僅在既有 contract 內強化 system-line preserve／dedupe，且不讀 project history。 |
| `scripts/verify-dev-109-*.ts/js`、`package.json` | deterministic／browser gate 與 scripts。 |

### 驗收方向

- [ ] 開啟會議功能後修改 allowlist 欄位並完成儲存，不需按 `AI整理`，變更即時出現在目前會議草稿內容。
- [ ] 任務名稱事件可辨識前後值；任務說明／備註事件只含實際差異純文字片段與前後雜湊，無完整舊稿或未變更快照。
- [ ] 逐鍵輸入、取消編輯、純排序與純拖曳不更新會議內容；完成儲存恰好產生一筆可去重 evidence。
- [ ] 同一任務同一欄位連續儲存三次時，working content 只有一條「會議開始值 → 最新值」，中間值不出現在正文或 AI 整理結果。
- [ ] 同一欄位最後改回會議開始值時，該欄位淨變更自動從 working content 與 AI source 移除；若任務已無其他 evidence，對應 task link 亦不殘留。
- [ ] 離開會議模式後修改看板，再重開同一草稿：舊內容仍存在、會外修改未出現，且重開後完成的新儲存以新 segment 基準即時加入。
- [ ] 同一任務同一欄位跨兩個 segment 修改時，各 segment 的已確認正文可追溯且互不覆蓋；`AI整理` 不得推測或補齊中斷區間。
- [ ] 會議開始前完成的變更不會因 `AI整理` 出現在草稿；只有明確操作 `匯入專案變化` 才可帶入過去變更。
- [ ] 模擬 `QUALITY_GATE_FAILED`、timeout 與 Edge error，既有人工內容及 live working content byte-for-byte 保留。
- [ ] 成功 AI 整理後只有一份 `1／2／3` 主結構，protected evidence、task mentions、taskLinks 與人工內容均未遺失。
- [ ] 空白、loading、complete、empty、AI-degraded 與 hard-error 可從原操作附近辨識，沒有新增框中框或常駐技術錯誤文字。
- [ ] 1440×900 與 1024×768 正常入口無 overflow、重疊或按鈕擠壓；手機版既有 unavailable 邊界不變。

### Implementation Readiness／風險

- Human confirmed：有意義欄位、save-level 邊界、內容差異最小化、live capture 時點、同欄位淨變更合併、重入新 segment 與 AI-only-reorganize 責任已固定。
- Tech Lead reviewed：已移除 recovery schema、live-only Edge event 與 symbolic diff composition 等非必要設計；權威資料收斂為既有 `draft.content`，另以單一分頁 volatile runtime 維持 segment baseline／aggregate。
- Implemented：WP-109-A～C 及現有 AI raw-content 邊界已落實於 `src/types/index.ts`、
  `src/utils/meetingLiveTaskChanges.ts`、`src/store/useWbsStore.ts` 與 `src/store/useRecordStore.ts`；
  新增 deterministic verifier，並完成 TypeScript、targeted ESLint、test build 與瀏覽器冒煙驗證。
- Pending：完整 QA-DEV-109 failure matrix、相依回歸與獨立 QC 尚未完成；目前不可宣稱 QA PASS 或 release ready。
- 相依：DEV-012 contract v2 quality gate、DEV-020／094 import metadata 與 cutoff、DEV-021／022／024 preserve guards、
  DEV-066 rich note projection、DEV-106 recovery、DEV-108 quick-note provenance。
- Stop：若需改變既有 retention／權限、將完整敏感文字長期寫入新遠端欄位、執行 migration 或正式資料修補，停止並升級風險。

### Evidence Direction

- Deterministic：meeting start boundary、allowlist、save-level dedupe、內容 diff／hash、同欄位淨值聚合、net no-op 移除、working-content reconcile、AI failure preserve、retry idempotency。
- Integration：start meeting → task mutation save → segment activity → visible draft content → stop → off-meeting mutation → reopen same draft/new segment → save → AI reorganize；不依賴 provider history readback。
- Browser：正常入口開始會議，驗證變更即時可見、停止後不捕捉、重開保留舊內容、AI 前後內容、AI-degraded、重試，以及 AI 不帶入會前或中斷期間變更。
- Production regression fixture：凍結 candidate 後以可清理 fixture 重現 `QUALITY_GATE_FAILED`；通過條件是 editor 仍保有專案變更。

### Execution Boundary

- 本輪已完成 RD 依 WP-109-A→D 的產品實作與候選驗證：不新增 schema、migration、provider、Edge Function 或 recovery schema。
- 下一步是 QA/QC 依 `QA-DEV-109` 執行完整 failure／回歸矩陣；正式 release 仍須另走 deployment gate。

使用思考習慣：#問對問題、#系統描繪、#可驗證性

## DEV-110：未歸位任務會議紀錄邊界修正

- 文件成熟度：`RD Implementation In Progress / Local Candidate Implemented / NOT RELEASED`
- 狀態：RD本機候選已完成；等待QA/QC
- 節點類型：開發點
- 父交付點：DEV-108；相容DEV-009、DEV-039、DEV-095
- 是否計入產品交付完成：否（corrective開發點；文件ready貢獻0）
- 原始需求邊界：Production截圖顯示未歸位任務的會議紀錄區出現
  `Supabase WBS item not found for legacy node id`；使用者於2026-09-08要求CAPA升級到RD可實作。
- 風險等級：Medium（使用者可見錯誤、跨ownership/provider、record task-link完整性）
- Authoritative spec：`ai-doc/specs/SPEC-110-unplaced-task-meeting-record-boundary.md`
- QA authority：`ai-doc/qa/QA-DEV-110-unplaced-task-meeting-record-boundary.md`
- CAPA source：`ai-doc/reports/CAPA-DRAFT-20260908-unplaced-task-meeting-record-boundary.md`（未正式編號）

### 問題與產品決策

同一個`TaskDetailsModal`會接收板內canonical task、tracking reference對應的canonical task與account-owned
unplaced task。DEV-108 hook目前只收裸`taskId`，並固定搭配active board呼叫板內`listByNode`；因此U1不在
`wbs_items`時必然not found，跨板reference也可能以target board查source task。Supabase write另會把無法解析
的requested task link靜默略過，讓record body成功與task traceability分離。

本期採current-phase最小例外：未歸位任務必須先進入目前會議的看板才能使用project-scoped會議紀錄；
tracking reference讀取使用canonical source board，只有source board meeting可append。這是對SPEC-039功能等價
的窄幅例外，不建立unplaced record schema，也不把placement identity寫成record task identity。

### Current scope／不變量

- capability以canonical `TaskNode.boardId`判定；不得依`task_workbench_unplaced_*` prefix判定，因任務歸位後
  可保留該legacy ID。
- unplaced：read/refresh零provider call；非meeting無空section，meeting只顯示單一歸位提示，無composer/retry。
- tracking reference：歷史查詢固定`node.workspaceId/node.boardId/node.id`；target board不是record owner。
- cross-board meeting append由UI隱藏與store denied雙層阻擋；不得改draft content/metadata/taskLinks。
- Supabase upsert在任何mutation前resolve全部requested links；任一unresolved即typed fail，record/body/舊links
  維持pre-call狀態。reload link exact set不等不得回傳成功。
- provider exception映射generic Traditional Chinese；Supabase/table/legacy ID/SQL/RLS不得出現在可見UI。
- DEV-108的metadata/projection、latest-3、archive、active draft、recovery、a11y與版面契約不變。

### RD執行計畫

- [x] WP-110-A：新增pure capability resolver；補unplaced、歸位後legacy prefix、same/cross-board reference與
  identity incomplete決策；store append增加task board defense。
- [x] WP-110-B：hook改用canonical scope並加入request generation；TaskDetailsModal/section落實unsupported、
  loading、error與composer矩陣，task切換清除前一task暫存輸入/error。
- [x] WP-110-C：新增record task-link typed contract；Supabase resolve-all preflight前移、移除silent skip、
  save reload exact-set gate；Firestore/local-test維持相同success invariant。
- [~] WP-110-D：建立DEV-110 deterministic/browser/Supabase TEST assets；目前 deterministic/static、browser B01～B04、
  DEV-108 static、TypeScript、lint、build:test與diff check已PASS，Supabase TEST、B05～B07及DEV-039／095 targeted
  regressions待QA執行。

實作依賴：A → B；A/C可平行；D可先建fixture但PASS依賴A～C。RD不得把舊DEV-108 local PASS重用為
DEV-110結果，也不得在本DEV內啟動deploy。

### 驗收標準

- [ ] 非meeting開unplaced detail沒有meeting section、query、error、retry或composer。
- [ ] meeting開unplaced detail只有「請先將任務放入目前會議的看板，再新增會議紀錄。」且direct store
  append仍denied、draft fingerprint不變。
- [ ] unplaced經正式placement進板後，即使ID prefix不變也恢復query/append能力。
- [ ] tracking reference以canonical source identity載入；cross-board只讀source history且不可append target record。
- [ ] A→unplaced→B快速切換沒有stale records/error/loading。
- [ ] transient/RLS failure只顯示generic錯誤與有效retry；可見technical error sweep=0。
- [ ] Supabase partial/all unresolved link皆在mutation前fail且existing body/metadata/status/links逐欄不變；
  0 unresolved可進入save並須通過reload exact-set。
- [ ] resolved save的requested/persisted `(nodeId,role)` exact set相等；不得silent partial success。
- [ ] QA-DEV-110 B01～B07、T01～T06、指定回歸、三viewport與cleanup全部PASS。

### Failure／recovery／stop

- Load失敗保留active draft/input；retry僅對supported canonical scope有效，scope改變後舊response失效。
- Preflight失敗沿用既有save failure/recovery並保留draft，不更新成功baseline。
- 若preflight後fault injection證實cross-table partial state，DEV-110停止進release並啟動SPEC-110 transactional
  RPC Future Phase Capsule；不得降低驗收。
- 若產品改為讓unplaced直接擁有records、需跨project links、RLS放寬、production data repair或migration apply，
  停止並回PM取得新決策／授權。

### Spec governance／release boundary

- Conflict：`Intentional narrow exception` to SPEC-039；`Corrective amendment` to SPEC-108；與SPEC-095 canonical
  task/placement identity一致，無unresolved conflict。
- ADR：不需要；目前為局部可逆guard/adapter。若啟動transactional RPC，再重新判斷。
- Deferred：unplaced專屬record ownership不在本期；transaction RPC已有re-entry capsule，無P0/P1 RD blocker。
- Release impact：會改frontend bundle與Supabase client write行為，但不改schema/migration。完成local QA/QC後仍需
  獨立deployment gate、exact artifact、production-bound smoke與post-deploy verification。
- 未授權：正式CAPA編號、production query/mutation、commit、push、deploy、activation或release。

使用思考習慣：#第一性原理、#效用理論、#多層次分析、#可驗證性

## DEV-123：會議任務辨識與滑鼠停留輔助連結

2026-10-29 人類確認真ASR納入本次[DEV-139](#dev-139-jenfu-platform-onboarding)完整交付；本節保留產品來源與歷史證據，真ASR／worker／cleanup的當前實作與驗收以SPEC-139為準，尚未宣稱完成。

- 狀態：架構已定案；`Production Backend Deployed / Hosted Synthetic PASS / Frontend Feature-Gated / Provider Qualification Gate Pending`。
- 類型：交付點候選，P2初排；control plane 已落地正式環境，但產品入口仍因 Provider Gate 關閉，不計完整功能完成。
- 本輪邊界：依 `dev-pm` 與 Tech Lead 契約完成 schema、Edge control plane、前端候選及 hosted synthetic 驗證；真實 Provider、品質校準與完整 QA/QC 仍由既定 Gate 管理。
- 風險：本機文件／後續隔離實作為Medium；功能包含敏感資料、並行及刪除，需QA/QC。遠端migration、正式權限、外部付費啟用與release另屬High。
- Source：canonical repo `C:\VIBE CODING\ProJED\ProJED`，branch `持續優化3`；release 以不可變 manifest 的 source commit、tree SHA 與逐檔 hash 為準，不在長期文件硬編會過期的 HEAD。

### 問題、價值與需求來源

核心是辨識「正在討論哪個既有任務」，在會議草稿建立可追溯、可修正的連結。鼠標停留與預覽提供時間附近線索；任務辨識優先於講者標籤。
需求來自本對話的Ambience AutoScribe分析、GitHub開源選型、鼠標輔助構想、寫入開發文件、引導補齊、架構確定及本輪Tech Lead優化。
已確認產品決策以下表為準；工程契約以SPEC-123為準，不在DEV再維護schema/API副本。

### Product Decision Brief（2026-09-14，產品決策完成）

決策來源：使用者分別從 DEV-123 決策卡送出 `1A 2A 3A`、`4A 5A 6C`、`7A 8C 9C`、`10A 11A 12A`，
並以文字確認供應商不得保留可回取的會議內容；此保存條件直接記為架構 invariant，不再以題號追蹤。

| 題號與選擇 | 已確認規則 | 對原 Brief 的影響 |
|---|---|---|
| 1A | 首版會中同步錄音與滑鼠線索，會後產生逐字稿、任務連結與整理草稿；不顯示會中 AI 配對建議。 | 取代「語音輸入僅列後續整合」的 AI 建議；文字基線仍是驗證方法，不是首版交付終點。 |
| 2A | 音訊可交雲端轉錄，逐字稿及必要任務內容可交雲端 AI 配對。 | 確認雲端處理方向；費用由 7A、ProJED 保存期由 5A、原始資料存取由 12A、供應商不得保留可回取內容；未啟用付費服務。 |
| 3A | 通過原文證據與合法任務檢查的明確匹配直接加入草稿；模糊者待確認；可追溯、取消或改連結。 | 確認原先自動加入草稿建議；不代表模型自報高信心即合格，門檻仍需樣本校準。發布由使用者執行。 |
| 4A | 首版以同一會議室、主持電腦的內建或會議麥克風收音，同步紀錄 ProJED 滑鼠線索。 | 收斂為單一麥克風來源；線上／混合會議的遠端音訊與系統音訊擷取不納入首版。 |
| 5A | ProJED 的錄音副本自錄音結束起保留 7 天，期限內可回聽與重新轉錄，到期刪除；逐字稿及配對依據隨會議紀錄保存。 | 新增錄音保存規則；不能以重新轉錄延長期限。此選擇不直接控制 AI 供應商副本或其內部資料保留政策。 |
| 6C | 先依候選服務及會議情境提出成本估算，再決定額度或逐場確認方式。 | 成本情境已補，額度後由 7A 補定；此決策的估算步驟已完成，沒有執行付費推論。 |
| 7A | 整體試點的轉錄、任務配對、摘要與重試每月預算 NT$1,000；預留額度內自動處理，額度不足停止新的付費工作。 | 補定 6C 留待估算的費用規則；既有主機／儲存另計，非每人或每場 NT$1,000。本輪只寫文件，未啟用付費服務。 |
| 8C | 60 分鐘會議，上傳完成後 24 小時內取得可檢查草稿，作為一般成功處理的首版目標。 | 選擇可隔日檢查，允許評估低急迫性方案；尚非特定供應商已達成承諾。不含錄音上傳、額度不足或服務中斷，這些狀態仍須可見。 |
| 9C | 自動連結正確率至少 95%、涵蓋至少 90%；以人工標註的「討論段落－任務」配對計算。 | 明確取代原先未定案的 98% 建議與 9A 的 98%／80% 提案；優先減少漏連，接受較多草稿核對。不放寬合法 ID／權限／原文證據要求，也不改 3A 的模糊待確認與人工發布。 |
| 10A | 每場建立會議後，由主持人按「開始錄音」，同步啟用音訊與任務停留紀錄；未啟用仍可手動記錄。 | 新增明確啟用動作；可見錄音／暫停狀態與停止控制。開啟舊紀錄、重整或恢復草稿不自動收音，不記住自動錄音偏好。 |
| 11A | 直接在會議草稿中點任務連結或待確認標記，查看原句及任務完整路徑，更換、補連或取消。 | 沿用草稿作主要核對入口，不另建獨立配對工作畫面。人工更正優先；具權限且錄音未到期時可回聽。 |
| 12A | 原始錄音與完整逐字稿限具該會議編輯權限的人存取；只有閱讀權限者不得取得。 | 新增原始資料權限，須映射真正的會議資料授權；發布正文及已引用原句沿用閱讀權限，不擴大任務或跨看板權限。5A 保存規則不變。 |
| Provider retention boundary | 供應商不得保留可回取的會議內容；若採 Gemini，需專案級 ZDR、`store=false`、用畢清理暫存。未取得證據前不傳送真實會議內容。 | 不接受一般內容保留；不把 `store=false` 或刪除 Files 單獨當作 ZDR 證明。ProJED 音訊仍保留 7 天、逐字稿／依據仍隨會議，NT$1,000 月額與 12A 權限不變。 |

本輪未選：首版會中串流建議、文字試點作為唯一交付、本機轉錄／全本機推論、所有建議逐筆先確認。
上述未選方向不默認永久禁止；需要改變時回到產品決策與架構修訂，不暗中改動已確認基線。
第 4–6 題未選：線上／混合會議作為首版來源、轉錄成功即刪或隨紀錄長期保留錄音、直接採用月額或逐場付費確認。
第 7–9 題未選：每月 NT$3,000、每場付費前確認、10／30 分鐘草稿目標，以及 98%／80% 或 99%／60% 品質組合。
第 10–12 題未選：記住錄音偏好並隨開始會議啟用、獨立配對清單作主要入口、原始資料僅啟動者或全體讀者可見。
未採納：接受供應商一般內容保留；目前採「不得保留可回取內容」方向，沒有尚待回答的產品選項。
既有成本試算仍不是實測帳單，已選等待時間與品質是驗收目標，不是已達成結果。

使用思考習慣：#效用理論、#可驗證性、#限制條件

### Current-phase 範圍與相容邊界

桌面單主持端、同會議室麥克風、會中手動錄音／滑鼠，會後雲端轉錄及同看板existing task配對。
明確者進草稿，模糊者待確認，一段可連多任務；支持人工更正及唯一人工發布。討論關聯不能改寫成執行待辦，例如「測試先不要做」仍可related，但不改task狀態。

不變契約：7日音訊、完整上傳後24h、全試點月額NT$1,000、人工前95% precision／90% recall、editor-only raw、provider不得保留可回取內容。
錄音開始與既有startMeetingRecord分開；SPEC-109 persistence-confirmed activity、SPEC-110 canonical owner及SPEC-117/ADR-049同看板session continuity均保留。

| 維護位置 | 唯一責任 |
|---|---|
| 本DEV | 人類決策、需求／優先序、執行邊界、派工、完成與future scope |
| [SPEC-123](specs/SPEC-123-meeting-task-resolution-audio-pointer.md) | §4–12 state/data/API/worker/budget/匹配/保存；§15檔案；§16工作順序；§17 stop；§18 AC |
| [ADR-051](decisions/ADR-051-projed-owned-meeting-analysis-pipeline.md) | 為何選ProJED排程、原始資料分離與stateless Gemini；重要替代方案及代價 |
| [QA-DEV-123](qa/QA-DEV-123-meeting-task-resolution-audio-pointer.md) | fixture／phase gate／gold分母／實際驗證方法；狀態NOT EXECUTED |

### 選型與成本記憶

首版重用現有canonical hover、Gemini 3072維RAG及record/task links，新增局限於錄音、配對與可靠保存所需責任。
[Sentence Transformers](https://github.com/huggingface/sentence-transformers) 僅在排序瓶頸經實測證實時重評；[Graphiti](https://github.com/getzep/graphiti) 留待跨會議記憶需求。
開源熱門度、demo與抽取新任務都不能證明ProJED既有task匹配已達標；採用前重驗授權與版本，不另加Python／圖資料庫服務。

### 6C 成本情境與供應商限制（2026-09-14，未採購／未實測）

以下是可重算的規劃情境，不是實測費用分布或帳單上限。首選評估方向為專用轉錄服務搭配既有 Gemini 整理；
供應商專案 ZDR 資格／適用性尚未驗證；原試算不代表已含取得資格、支援方案或替代供應商的費用。
現有整理入口的程式預設為 `gemini-3.5-flash`，環境變數可覆寫，正式設定尚未核實。
本輪不因價格較新而替換全域模型，也不把「會後處理」直接當成可享 Batch API 折扣。

| 項目 | 官方牌價或規劃假設 | 60 分鐘會議試算（美元） |
|---|---|---|
| Gemini 3.5 Transcribe | 每百萬音訊輸入 tokens $2、文字輸出 tokens $12；音訊約每秒 25 tokens。假設計費輸出 12,000–24,000 tokens，包含實際計費的時間標記等輸出。 | 音訊 90,000 tokens 為 $0.18；加輸出後 $0.324–0.468。 |
| Gemini 3.5 Flash 任務配對＋摘要 | 每百萬輸入 tokens $1.50、輸出（含 thinking）$9。假設所有分段、配對與合併合計輸入 30,000–100,000、輸出 4,000–12,000 tokens。 | $0.081–0.258。 |
| 合計 | 一次處理；未含失敗重試、額外重整、索引更新、主機／儲存／流量與稅。 | $0.405–0.726；以規劃匯率 1 美元＝NT$32，約 NT$13–24／小時。 |

牌價來源：[Gemini API pricing](https://ai.google.dev/gemini-api/docs/pricing)。
NT$32 是試算用固定匯率，非當日匯率。tokens 範圍是 AI 建議情境，尚未以繁中、術語及逐字時間標記的真實輸出校準；
時間標記密度、冗長上下文、thinking 或重試均可能使實際費用超出表列上緣。
官方約 $0.005／分鐘亦是特定輸出量下的換算，不能當成固定每分鐘封頂費率。

同一假設下，每月 20／40／80 小時分別約 NT$260–465／519–929／1,037–1,859。
若全部處理量加倍，40 小時約 NT$1,037–1,859；這只是敏感度情境，非重試率預測。
NT$1,000 已由 7A 接受為整體試點月預算；不能宣稱必定足夠處理 40 小時，也不將每月約 20 小時的建議誤列為使用時數硬限制。

備選價格參照：[Google Cloud Speech-to-Text V2](https://cloud.google.com/speech-to-text/pricing)
首級標準辨識 $0.016／分鐘、低急迫性的 dynamic batch $0.003／分鐘；以單聲道 60 分鐘加上述 AI 整理，
分別約 $1.041–1.218（NT$33–39）及 $0.261–0.438（NT$8–14）。
多聲道依各聲道計費；dynamic batch 的等待時間、繁中模型及時間標記組合須另驗證，價格較低不代表可直接替換。

音訊儲存量以假設 64 kbps 單聲道壓縮檔計，每小時約 28.8 MB；40 小時共 1.152 GB。
若均勻分布 30 天，7 天滾動保留約 0.269 GB；若集中同週，峰值可達 1.152 GB。
[Supabase Pro 公開價格](https://supabase.com/pricing) 超額檔案儲存 $0.0213／GB、一般 egress $0.09／GB；
本專案方案、共用額度與實際音訊格式未確認，不將既有額度視為免費承諾，亦未將固定方案費算成每場新增費。
既有 `gemini-embedding-001` 的索引更新費另行核實，不挪用新 embedding 模型價格，也不混用向量空間。

上述6C表為2026-09-14既有決策試算記憶，非本輪重新核價或dispatch上限。Provider精確型號、Files及ZDR限制、價格來源回查由SPEC第9/21節及WP-123-0維護；
預留／跨月／未知usage規則只在SPEC第10節維護。沒有新的付費授權，也不重新開啟已確認的保存條件。

### RD派工、入口與完成判定

下一步完成 **WP-123-0a 唯讀資格盤點**。hosted DB／Storage control path 已以 disposable fixture 通過；0a仍缺實際 Gemini project 的 ZDR、model／API／pricing及Files cleanup資格證據。fake/local與hosted synthetic可繼續，但不等同完整 browser/media或Provider Gate。
依SPEC：0a → WP1契約 → WP2資料／control → WP3錄音與WP4worker → **0b synthetic probe** → WP5配對／WP6投影 → WP7校準 → WP8 QA/QC。
0b用已核准project、synthetic內容與受7A控制的probe ledger取得API／cleanup／時間戳證據，不要求「完整qualification已PASS」才可測。沒有完整provider gate不得傳真實會議內容；沒有quality gate不得啟用正式auto-accept。

開發模型可決定局部命名、函式拆分、fixture及calibration參數；不准改人類決策、候選上限、pointer-only禁令、原權限或record/session權威。
命中SPEC第17節時帶具體失敗證據回Tech Lead；不自行換provider、放寬門檻或越過既有spec邊界。
預定的additive schema/API修訂已寫入SPEC，不把執行既定migration誤認為新產品決策。

完成需SPEC AC、QA/QC的正常UI路徑及資料readback、95/90、24h、7日、budget、權限與cleanup全數具證據；provider資格或fake單測不能取代產品完成。
遠端migration、Edge Functions 與 hosted synthetic 已完成；付費Provider與DEV-123產品入口仍須 Provider、品質及deployment activation gate。

### Tech Lead修訂與證據（2026-09-14）

根因：同一套工程決策在DEV／SPEC／ADR／map重複敘述，卻欠缺跨步驟的版本與清理契約；字面完整仍可能讓RD自行猜測。

- 補pointer batch、stop/finalize及來源快照，區分audio/discussion/gold段落；多任務分別驗證，不用單一top-two規則排除。
- 補resolution CAS、clear-all及跨ASR revision人工保護；正文／link ownership與既有saveDraft整合，避免雙寫與重複append。
- 統一一invocation一unit；先記attempt才dispatch，cleanup／usage ledger不隨record cascade遺失。
- 修正2小時upload token、播放TTL不得跨expiry、本機離線清除限制與跨月dispatch帳；0a/0b消除驗證循環。
- local candidate 的 stop endpoint 現在以 server stop time 設定七日音訊到期；pointer flush 會先批次送出並在 source freeze 前等待完成。
- worker 成功回寫 capture 改採 `queued`／`running`／`awaiting_budget` 狀態條件；取消若先取得 capture，晚到結果不能把 `cancelled` 復活成 `ready`，並保留 run／cleanup ledger 供後續對帳。
- worker 先以 active lease 結算 usage，再將 run 收斂為 `ready`；結算失敗時保留可重試狀態，不產生 ready／reserved 不一致。
- `save-projection` 的 Edge scope 改由 capture 解析並套用 private creator／recorded_by guard；security-definer projection RPC 同步重驗 actor，避免同 project writer 越過 private meeting 邊界。
- stop／complete-upload 現在要求 expected source version，並在 `complete_meeting_upload_v1` 的 capture lock 內再次驗證；isolated matrix 已加入 stale complete-upload 的 `SOURCE_CONFLICT` 案例。
- manual retry 改由 `retry_meeting_analysis_v1` 在同一 transaction 鎖 source run／capture、重驗 private meeting editor、保留原 deadline；同 request key 回既有 run，另一 request key 遇 queued／cancelled／expired capture 時拒絕，避免先 insert run 再 queue capture 造成 orphan work。isolated matrix 已加入 `retryAtomicity`。
- pointer merge 現在要求相同 `clockEpoch` 才能合併；pause/resume 邊界的同任務區間保留為兩段，不以相同 offset 或 surface 偽造連續停留；clamp 後的零長度／全負 offset 也會被丟棄。
- pointer batch 若 append 失敗，controller 會保留已封存音訊、標記 `pointerLoss`，停止時以 `partial` source completeness 完成凍結並禁止把遺失線索當成完整空集合；pause／stop／finalize/API 失敗則關閉 recorder、pointer observer 與 media tracks，清除錄音 UI 狀態並顯示可續傳的 recovery，而不是維持假錄音狀態。
- reload recovery 若只有本機 finalized audio，因無法重建記憶體中的 pointer batch／完整 manifest，一律以 `partial` 凍結並要求重新確認；不能使用空 pointer hash 或局部音訊清單靜默排入分析。
- projection RPC 現在逐筆重驗 task link 的 live、task 類型、tenant／project ownership 與非 archived 條件；stale、archived、deleted 或 cross-project link 整筆以 `TASK_OUTSIDE_PROJECT` fail closed，不以過濾 join 靜默遺失非法輸入。
- pointer append 同步要求 tenant／project、live task／milestone 與非 archived；MediaRecorder 建立／start 失敗會停止 server capture、以 `missing` 凍結並進入 recovery，避免只清 UI 狀態而留下 server recording。
- capture progress／stop 的 update 重新套用 server state predicate，並行 cancel 勝出時回 `MEETING_RECORD_CONFLICT`；cancelled／expired capture 不再簽發 playback URL。
- stop 現在凍結完整 `epoch_manifest`、`final_pointer_sequence` 與 `source_gaps`；append-pointer／reserve-segment 對 payload 上限、capture identity、epoch、offset、sequence、gap、overlap、digest 與冪等 reservation 重驗。pointer observer 遇 element disconnect、drag、pointer cancel 會結束區間，audio track `ended` 會走 missing-source recovery；這些是 server timeline 與 pointer evidence 的完整性控制，不改變講者標籤的低優先序。
- fake worker／review path 現在保存 word offsets 與 candidate `quoteRange`，候選旁顯示原句證據範圍；沒有 quote 的 pointer-only 候選明示仍需原句確認，維持任務辨識優先於講者標籤。
- `decide_meeting_match_v1` 與 review UI 同步拒絕不存在候選或 pointer-only 的直接 `accept`；只有帶原句候選可採用，明確 `add`／`replace` 才能作人工補連，避免鼠標停留單獨升格為任務關聯。
- save-projection Edge 不再把未知或跨 scope 的 task link 靜默丟掉；會保留 fail-closed 語意交由 projection scope 驗證，control API 的 auth／forbidden／conflict 也改回固定錯誤碼與 401／403／409，不回傳 SQL 或 provider 原文。
- begin 的非 private meeting 權限與一般 project editor 語意一致，private 才檢查 creator／recorded_by；published／archived record 不建立新的 capture。
- 各項失敗案例回鏈QA；刪除DEV工程副本及純轉呼叫provider wrapper。未更改已確認產品決策，SPEC-109/110/117及ADR-049維持原權威。

本輪文件證據仍不是獨立QC或Provider PASS；新增 local candidate 證據如下：

- `npx tsc --noEmit` PASS。
- `npm run lint` PASS（0 errors；既有程式碼含 65 warnings，未新增 DEV-123 lint error）。
- `npm run verify:dev-123-local-preflight` PASS_WITH_EXTERNAL_GATES_PENDING；已串接 pure/provider contract、isolated PostgreSQL、task-owned Auth／Storage、含 Edge runtime 的 Control API、schema lint、typecheck、全 repo lint/build、DEV-106/108/109/110/117 protected regressions、B01～B03 browser 與 B04～B11 browser/media，artifact：`output/qa/dev-123/local-preflight-result.json`（18 steps／7 artifacts）。此結果只代表 local evidence 收斂，不替代 hosted authenticated DB／Storage、provider、完整 QA/QC 或 release gate。
- Pure verifier 已補 auth／Storage static contract：Bearer `auth.getUser()` actor verification、raw/private tables 只允許 `service_role`、`meeting-audio` private bucket；此證據仍不宣稱 authenticated runtime PASS。
- `npm run verify:dev-123-provider-contract` PASS（fake mode=`PENDING`、`dispatchPerformed=false`、`networkCallPerformed=false`；artifact：`output/qa/dev-123/provider-contract-result.json`）。另以未具資格的 `gemini` mode 驗證 `FAIL_CLOSED`、零 dispatch。此 gate 只證明本地 fail-closed／無網路送出與契約存在，不代表 provider ZDR 或 synthetic qualification 已完成。
- Protected regressions static PASS：DEV-106、DEV-108、DEV-109、DEV-110、DEV-117；這些結果只證明既有會議／草稿／跨模式契約未被本輪 control-plane 修正破壞，不替代各自完整 browser／QA authority。
- `npm run verify:dev-123-meeting-task-resolution` PASS（segment rotation、pointer merge、pointer feature、projection revision）。
- `npx supabase db lint --local` PASS（public/private schema no errors）。
- `npm run build:test` PASS。
- `npm run verify:dev-123-meeting-task-resolution-browser` PASS（B01～B03：控制可見、預設安全狀態、鼠標輔助提示；artifact：`output/playwright/dev-123-meeting-task-resolution/result.json`）；`npm run verify:dev-123-meeting-task-resolution-browser-media` PASS（B04～B11：受控 fake MediaRecorder／getUserMedia／Edge route mock 下的開始、recorder start／stop failure、audio track device loss、暫停、恢復、停止、分段、outbox 清空、單次 finalize、review candidate 顯示與 human accept decision；recorder `stop()` 例外時已讀回 `stop`／`complete-upload` 且 capture=`queued`；artifact：`output/playwright/dev-123-meeting-task-resolution-media/result.json`）；後者只屬 local candidate smoke，不替代真實 browser/media、authenticated DB／Storage、provider 或品質 gate。隔離 PostgreSQL 另讀回 stop metadata 的 default empty gaps、frozen epoch manifest、final pointer sequence 與 worker／pointer／transcript／expiry／cleanup index plans。
- review/decision API、RecordSidebar 同草稿面板（含WBS補連／改連）、pause/resume 新 clock epoch、reservation／verify、source-version CAS、signed playback、review 原音回聽、atomic retry／cancel、worker claim／budget settlement、音訊 manifest 完整性與明確 recovery 已完成型別與靜態契約接線；isolated PostgreSQL control-plane core 已 readback PASS，但尚未宣稱完整 browser/media／authenticated DB／Storage／provider PASS。
- 完整真實 browser/media、provider 0a/0b、95/90、24h、7日、budget、QA/QC 尚未執行。hosted authenticated control API／Storage 已以一次性 fixture 18/18 PASS並完成資料清理；worker保持fake，沒有外部dispatch，故這份證據只關閉hosted control-plane缺口。
- DEV-123 八份 additive migration 與 DEV-122 一份 migration 已在正式 project 依 release scope 套用；三個 Edge Functions 已部署。正式前端以 `VITE_DEV123_MEETING_TASK_RESOLUTION_ENABLED=false` fail closed，staging／local保留驗證入口；只有 Provider Qualification、cleanup與品質Gate通過後才能改為true並重建不可變候選。

### Future Phase Captured / Not Requested

- 即時建議：會後版本驗收且出現明確需求再規劃streaming修訂／延遲／更正；目前錄音仍已包含。
- 跨會議別名／關係記憶：錯誤分析證實單場上下文不足，再評估Graphiti與權限、記憶更新及刪除。
- 多操作端、遠端／system audio、跨看板：單端試點達標且有需求，再定主持交接、clock、權重及授權。
- Speaker label、自動建任務／改狀態、自動發布及全桌面監控未納入首版。

使用思考習慣：#多層次分析、#系統描繪、#限制條件

## DEV-124：OKR 共用看板任務拖拉核心

- 狀態：驗證中；`RD Implementation Complete / 架構已定案 / R14 Targeted QA PASS / QC Pending / NOT RELEASED`。
- 開發文件成熟度：`RD Implementation Complete`。
- 架構定案：已定案（R14只加入Goal row-level parent location projection，延續candidate→armed；1000ms shared authority、Board、樹線與canonical commit維持）。
- 類型：P1交付點；父任務DEV-116；相容DEV-053／055／058／068／119／120／121。
- 計入產品交付：是；R14實作與targeted QA已完成，獨立QC、真機與release gate未完成，依治理維持驗證中。
- 需求來源：`USER-20260916-OKR-SHARED-KANBAN-TASK-DRAG`、`USER-20260916-ARCHITECTURE-FREEZE`、
  `USER-20260916-GOAL-INSERTION-LINE-REENTRY`、`USER-20260917-CROSS-MODE-DRAG-BEHAVIOR-PARITY`、
  `USER-20260917-GOAL-DRAG-TREE-PREVIEW`、`USER-20260917-GOAL-ALL-PLACEMENT-TREE-PREVIEW`、
  `USER-20260917-GOAL-DRAG-TREE-PREVIEW-EXCLUSIVITY`、`USER-20260917-GOAL-DRAG-PREVIEW-COMMITTED-TREE-PARITY`、
  `USER-20260917-GOAL-RESTORE-INSERTION-MARKER`、`USER-20260917-GOAL-DRAG-OVERLAY-HALF-SIZE`、
  `USER-20260917-GOAL-EQUIVALENT-BOUNDARY-RIGHT-STYLE`、`USER-20260917-GOAL-TREE-STEM-TOP-DOWN-ONLY`、
  `USER-20260917-GOAL-CHILD-ENTRY-WINDOW-70-CANDIDATE-LOCATION`、
  `USER-20260917-GOAL-ARMED-CHILD-PARENT-LOCATION-PERSIST`。
- 風險：Medium；涉及共用拖拉控制、parent／order、結構Undo、table geometry與Board回歸，
  但不改schema／permission／production或release。
- [SPEC-124 R14](specs/SPEC-124-shared-desktop-task-drag-host.md)：唯一實作契約，含Goal 70% child-entry window、candidate／armed parent target projection、top-down-only nested stem、shared presenter與canonical commit。
- [ADR-052 R9](decisions/ADR-052-shared-desktop-task-drag-surface-adapters.md)：lifecycle／dwell／semantic anchor／單一Goal hierarchy renderer ownership。
- [QA-DEV-124 R14](qa/QA-DEV-124-shared-desktop-task-drag-host.md)：70% geometry、candidate first-frame定位、armed父任務定位持續、1000ms切換與完整回歸。
- Readback：branch `持續優化3`、HEAD `7b16ddf6e3af1d3bf26e3267c19de33fe343ecd4`；既有dirty changes由使用者持有。

### 目標與固定範圍

OKR任務名稱以桌機主滑鼠拖拉，使用看板共用的8px啟動、fixed preview、origin、before／after、
root placement、1,000ms child dwell及一次本機結構Undo。保留native table、rowSpan、252px固定任務欄、
single X-scroll、DEV-119～121的editor／planning／tree／node-toggle與keyboard語意。

共用host持有session／terminal／external invalidation／release；layer只呈現；Board／Goal adapters只提供source capture與geometry measure。
child dwell phase由`taskChildDropTarget.ts`唯一管理，兩個surface effect只依remaining time喚醒下一次advance。
兩模式同看板primary move（含Board root reorder）進同一canonical commit，完整siblings依anchor插入排序。
Board tracking／Workbench／跨看板維持既有special facade；Goal不開這些入口。

### R3 re-entry、差距與架構定案

使用者指出Goal模式仍缺少插入定位線。working-tree readback確認這不是單純CSS問題：

1. Board standard feedback使用`KanbanInsertionMarker`，Goal仍自行畫`fixed h-0.5`線，未共用視覺primitive／presenter。
2. Goal rect以整個task lane與單列bottom計算，未提供title anchor、visible subtree bottom或next-depth child anchor。
3. armed child只更換data attribute，實際線沒有移到下一深度；exact midpoint也未依既有規格歸after。
4. 既有R2 browser B01～B04沒有驗證上述視覺與幾何，故舊PASS只能作baseline，不能維持完成判定。

架構固定為：在既有`DesktopTaskDragLayer.tsx`輸出無狀態`DesktopTaskInsertionIndicator`，內部重用
`KanbanInsertionMarker`；Board／Goal standard與armed child共用。presenter只render已計算rect，Board geometry不變，
Goal adapter負責row top、visible subtree bottom、title／next-depth anchors、cell right與viewport clipping。
不新增Goal-only線、第二controller、event bus、feature flag或資料模型。

使用思考習慣：#問對問題、#系統描繪、#限制條件

### R4 child dwell／定位線行為parity與架構定案

R4差距分析確認：兩模式雖已共用定位線presenter，Goal仍有獨立`1000ms` timer與candidate refs；Board則使用
`taskChildDropTarget.ts`共用state machine。這只能證明一般視覺相似，不能證明999／1000ms、換target、離區與scroll交錯一致。

定案與實作結果：

1. Board／Goal child intent唯一phase truth為`TASK_CHILD_DROP_DWELL_MS`、`advanceTaskChildIntent`、
   `getTaskChildIntentRemainingMs`；Goal-local timer／candidate refs已移除。
2. shared host scroll invalidation同時清除兩模式pending intent、standard marker與geometry cache；下一次pointer move重新命中並從0計時。
3. 定位線要求semantic parity而非pixel identity：standard從target title anchor開始，after位於visible subtree bottom，
   armed child從next-depth anchor開始；Board卡片與Goal table仍由各自adapter計算rect。
4. exact boundary由static注入clock證明：999ms candidate、1000ms armed；browser以足量margin驗證phase，不用不穩定的999ms sleep。

fail-first：新增S24～S27後僅S26因Goal-local timer失敗。修正後static 27/27；Chromium B01～B04、B30～B41
共16案全綠，browser／HTTP error=0。新增B37～B41分別覆蓋Goal dwell前standard、換target／離區、Goal scroll、
Board candidate→armed與Board scroll。source／verifier hash與artifact見SPEC／QA。

使用思考習慣：#問對問題、#限制條件、#可驗證性

### R5 armed-child 樹狀定位預覽與架構定案

使用者要求拖曳的定位預覽連同樹狀關係一起呈現。Spec Impact=`Compatible exception / additive re-entry`：
R4的shared marker、dwell、canonical commit與Board approved geometry不變；R5只補Goal armed-child的直系連接線。

固定契約：

1. candidate仍只顯示既有standard marker，避免1000ms前樹線閃動；只有shared child intent進入`armed`才顯示樹狀預覽。
2. 預覽只畫target父節點自身rail由row center向下的vertical stem，以及在child insertion semantic Y連至既有marker圓點中心的horizontal branch；
   不畫整棵假想樹、不移動row、不新增ghost row。
3. `goalDesktopTaskDragAdapter`輸出rail／stem／branch幾何；Goal專用無狀態presenter只render已計算rect，置於shared fixed layer內、既有marker後方。
4. marker仍由`DesktopTaskInsertionIndicator`→`KanbanInsertionMarker`呈現並維持唯一可提交feedback；connector為同一child feedback的輔助視覺，
   `aria-hidden`、`pointer-events:none`，不得被計為第二落點。
5. 換target、離開、scroll、cancel、release或unmount沿用R4 cleanup，同步清除marker與connector；不新增timer／session／commit authority。
6. Board不渲染Goal tree connector，也不修改Board marker或tree geometry。canonical hierarchy、parent／order、Undo、permission與release範圍不變。

本輪風險維持Medium；未決架構選擇為0。WP-124-J／K已完成：fail-first S28／S29先證明R4缺口，
修正後static 29/29、Chromium 18/18（B01～B04、B30～B43實際選定矩陣）全綠，browser／HTTP error=0。
B42量測stem 2px、branch 2px、父rail／row center／marker-dot endpoint皆在1px容差內，且代表截圖已人工複查；
B43證明armed後scroll與Escape同步清除connector／marker。

R5 protected regressions：DEV-068 static 101/101＋browser 40/40、DEV-116 static 30/30＋browser 42/42、
DEV-121 static 25/25＋browser 34/34；TypeScript、targeted ESLint（0 error）、`build:test`、`git diff --check`皆PASS。
candidate SHA-256：`GoalView.tsx` `15958332…4A44A9`、adapter `9001EB3F…B6BD9`、tree presenter
`1D6A0BB3…8A269`、`index.css` `E5E4B400…145DD1`、static verifier `6CDC4CB3…75BCFB`、browser verifier `4A888350…F7DC91`。
上述是同一working-tree的RD self-test／targeted QA，不是獨立QC或release證據。

使用思考習慣：#系統描繪、#限制條件、#可驗證性

### R6 全定位階樹狀預覽與架構定案

使用者確認「其他階任務定位」也要呈現樹狀線。Spec Impact=`Intentional replacement`：取代R5「candidate無connector」的
可見契約，但不改shared marker、dwell、canonical hierarchy、commit、parent／order、Undo、permission或Board。

固定契約：root standard只畫root rail至marker圓點的branch；任意深度nested standard以target parent rail畫stem＋branch，
stem連row center與before／after semantic boundary；armed child維持target own rail至child boundary。adapter輸出relation與完整幾何，
無狀態presenter只render；standard→armed只替換一組geometry，origin／invalid為0，所有cleanup同步清除。

WP-124-L／M已完成：fail-first只有S30／S31失敗，修正後static 31/31、browser 20/20、browser／HTTP error=0；
B44 root branch-only、B45 depth-2 before／after geometry與代表截圖PASS。DEV-068 101/101＋40/40、
DEV-116 30/30＋42/42、DEV-121 25/25＋34/34，以及TypeScript、targeted ESLint、build:test、diff check全綠。
candidate SHA-256：`GoalView.tsx` `46BE0FC…6B344C`、adapter `C8CA958…EA95AA`、presenter `FEA6DE8…9FA72C`、
static verifier `13A301D…7BE64`、browser verifier `509DC37…FDA16`。

使用思考習慣：#問對問題、#系統描繪、#可驗證性

### R7 拖曳樹線視覺互斥與架構定案

使用者提供畫面證據：拖曳定位connector已正確出現，但一般hover／focus的active hierarchy guide同時維持紫色高亮，
造成看似有多條定位樹線。Spec Impact=`Implementation needs correction`：R6已要求每個有效frame只有一組connector，
本輪只修正顯示優先權，不改R6幾何、shared marker、dwell、parent／order、Undo、permission或Board。

固定契約：`activeDragNode != null`期間，Goal一般hierarchy互動狀態仍可保留，但其可見投影必須為`null`；因此
`data-goal-hierarchy-guide-active="true"`與`data-goal-content-scope="active"`皆不得出現，只保留一組
`GoalTaskTreeInsertionPreview`與shared marker。中性樹狀底線是結構背景，持續保留。drag end／cancel後，一般hover／focus
依當下互動狀態恢復，不留下drag preview或永久關閉highlight。Board與共用host不修改。

WP-124-N：以單一derived visible scope在Goal projection邊界遮罩active guide與content tint；不改row DOM／CSS primitive。
WP-124-O：新增S32與B46；fail-first須重現拖曳時active guide非0，candidate須證明拖曳時active guide／content tint為0、
placement preview恰為1，取消後preview為0且hover可再次高亮。

執行結果：fail-first S32失敗；B46量得未修正時拖曳前／拖曳中active guide皆為3。修正後static 32/32、
browser 21/21，B46量得placement preview=1、active guide=0、active content=0、中性guide=11、取消後preview=0、
再次hover active guide=3，browser／HTTP error=0；代表截圖人工複查PASS。DEV-068 101/101＋40/40、
DEV-116 30/30＋42/42、DEV-121 25/25＋34/34、TypeScript、targeted ESLint、`build:test`與`git diff --check`皆PASS。
candidate SHA-256：`GoalView.tsx` `061393B1…FA1BA97`、static verifier `AE193680…6371F4E`、browser verifier
`D6F794DD…A7999C5`。同一working-tree的RD self-test／targeted QA不等於獨立QC或release證據。

使用思考習慣：#問對問題、#限制條件、#可驗證性

### R8 預覽／結果樹線同源與架構定案

使用者以拖曳中與放開後畫面指出：R7雖只剩一組active connector，預覽仍多出Kanban圓點後方長條，且branch端點
比正式樹線多4px；接著明確要求不要維護另一套預覽分支元件，而應沿用正式樹狀分支的元件與rendering。
Spec Impact=`Intentional replacement`：取代R3／R5／R6「Goal可見回饋必須render Kanban marker、connector只作輔助」條款；
不改shared host／presenter、hit-test、dwell、semantic boundary、canonical commit、Board marker或資料模型。

固定契約：

1. `DesktopTaskInsertionIndicator`仍是Board／Goal共用semantic anchor與metadata owner；Board使用預設`kanban-marker` presentation，
   Goal有效落點使用`surface-preview`，wrapper保留rect／target／position／feedback，但不render dot／bar。
2. Goal正式row與fixed drag preview皆由單一`GoalHierarchyGuides`及同一`GoalHierarchyGuideSegment` render；禁止另建
   `GoalTaskTreeInsertionPreview`或複製stroke／color／active規則。
3. preview只提供fixed座標；segment kind、active stroke、rounded style、owner metadata與branch endpoint處理由正式renderer持有。
   branch右端必須等於resulting title edge，不再加marker dot半徑4px。
4. R7互斥維持：拖曳時row-layer active guide=0，preview-layer恰為1組；中性row guide保留，terminal後正常hover恢復。
5. Board仍render既有`KanbanInsertionMarker`，其尺寸／外觀／geometry完全不變；跨模式共用的是host、presenter語意與狀態機，
   不是強迫不同layout使用同一可見shape。

fail-first：S33先因缺少`surface-preview`與title-edge endpoint失敗；B47量得preview branch `370.39→388.78px`，
result branch `370.39→384.78px`，dot／bar各1。第一輪修正後端點與tail已收斂；架構review再加入S34，移除獨立preview元件並把
row／preview收進同一renderer。最終DEV-124 static 34/34、Chromium 22/22；B47 preview／result X皆為
`370.39→384.78px`，dot／bar=0，browser／HTTP error=0，前後截圖人工複查PASS。

R8 candidate SHA-256：`GoalView.tsx` `A1894E2A…B42BCA5C`、`GoalHierarchyGuides.tsx` `84FE45B4…409059B6`、
shared layer `FE70172C…A4E8C5D0`、adapter `0229002B…3BC5F4FA`、CSS `A76D60D4…26B8D970`、
static verifier `C12C0152…467DD041`、browser verifier `0A521C68…153FF34`。

使用思考習慣：#問對問題、#系統描繪、#可驗證性

### R9 恢復共用定位插入線

使用者要求在R8「正式row與拖曳preview共用樹線renderer」的基礎上，把原本定位插入線加回來。
Spec Impact=`Intentional replacement`：只取代R8「Goal semantic anchor不可render dot／bar」條款；R8的單一樹線renderer、
title-edge endpoint、R7互斥、R6所有階層geometry、R4 dwell與canonical commit均不變。

固定契約：每個有效Goal standard／armed-child frame由同一`DesktopTaskInsertionIndicator`以`kanban-marker`呈現
8×8px dot與6px bar，同時由`GoalHierarchyGuides`呈現恰一組樹狀定位預覽。樹分支仍終止於resulting title edge／marker wrapper left，
不得重新接到dot中心，因此放開後branch parity維持≤1px。兩者是同一placement descriptor的複合視覺，不增加hit target、timer或commit path。

fail-first：更新S33後，R8 candidate因仍使用`surface-preview`而失敗。修正後static 34/34、Chromium 22/22；
B30驗證dot／bar皆存在，B42驗證armed child樹線與marker同時存在，B47驗證preview／result branch皆為
`370.39→384.78px`且dot／bar各1；browser／HTTP error=0，代表截圖人工複查PASS。
candidate SHA-256：`GoalView.tsx` `3C74C65D…C76CA77`、static verifier `2AE120A9…2D7351D`、
browser verifier `D0F61D78…49885F5`。

### R10 Goal 拖曳浮卡縮小 50%

使用者要求拖曳中的Goal浮動任務卡縮為原視覺的50%。Spec Impact=`Implementation needs correction`：SPEC-124既有
desktop overlay scale 0.5契約不變，但`GoalView`實作仍使用`scale-[1.02]`。本輪只把浮卡改為`scale-[0.5]`；保留
pointer中心定位、1°旋轉、文字截斷、來源ID與`pointer-events:none`，不改定位線、樹狀預覽、child dwell、hit-test或commit。

S35 fail-first先重現1.02 drift，修正後static 35/35。B48由正常Goal入口真實拖曳，讀回computed scale `0.5`；fixture浮卡
layout為128×38px、畫面外接矩形為64.36×20.11px（高度包含1°旋轉），來源ID與文字正確且不攔截pointer。Chromium 23/23、
browser／HTTP error=0；B30／B42／B47仍證明定位插入線、樹狀預覽與放開結果未回歸。TypeScript與targeted ESLint PASS。
代表截圖：`output/playwright/dev-124-shared-desktop-task-drag-host/B48-dev124-goal-half-size-floating-card.png`。
candidate SHA-256：`GoalView.tsx` `B6173C72…A9B50E8`、static verifier `3D0C3E27…5ED19C`、browser verifier
`5D8C0373…3E661`。同一working-tree的RD self-test／targeted QA不等於獨立QC或release證據。

使用思考習慣：#系統描繪、#限制條件、#可驗證性

### R11 等價兄弟邊界單一預覽樣式

使用者指出同一插入位置會因游標落在上一筆下半部或下一筆上半部而顯示兩種樹線方向。Spec Impact=`Intentional replacement`：
只將兩個等價可見邊界統一為右圖的previous-after視覺；不把semantic target由next-before改寫成previous-after。

Goal adapter先以原target計算canonical `orderingPosition`，再於相同parent、相鄰可見boundary且前一兄弟不是drag source／其descendant時，
將`standardTreePreview`的presentation anchor正規化為前一兄弟。marker semantic Y、title edge、shared renderer、host與commit ownership不變；
若前一筆subtree bottom不等於下一筆top、parent不同或不安全，維持原before幾何。

S36 fail-first先重現兩態stem方向不同；修正後static 36/36。B49由正常Goal入口分別命中Grandchild A下半部與Grandchild A2上半部，
兩態stem=`29.890625,157→31.890625,173`、branch=`30.390625,172.5→44.78125,174.5`、marker=`44.796875,165→247.5,181`，
preview anchor皆為Grandchild A；before-next仍回報target=Grandchild A2、position=before。放開後讀回previous order=0、moved=1、next=2，
parent為原共同parent。Chromium 24/24、browser／HTTP error=0，TypeScript與targeted ESLint PASS；兩張代表截圖人工複查一致。

R11 candidate SHA-256：`GoalView.tsx` `73958AABA66ECBC84F6D5BFFCC62062A02C73248DDD36BB1632BFAB7F20987A9`、
adapter `059049532176EC132D6261D628A6939C3328E2DDFA659E47A316399ADB82596E`、static verifier
`DA22781E11E0DF5E647A51FDFEFBA6033A490AC6EE5C155C329A0343A352BB3D`、browser verifier
`2B2BDDA54130BED2530BC46A3D6C478E247F7CDB2E31F3201D4858DA05F2CEC6`。

使用思考習慣：#差距分析、#系統描繪、#可驗證性

### R12 所有巢狀standard樹幹只由上往下

使用者實機指出R11仍遺漏`before first child`：因沒有前一個同parent兄弟，presentation anchor回退為目標列，造成stem由
boundary下方向上連。R12為`Intentional replacement`，將所有nested standard stem固定為`stemStartY <= boundaryY`。

Goal adapter的anchor選擇改為「等價前一兄弟 → 可見parent → candidate fallback」；candidate fallback再以boundary截斷，
因此即使parent不在可見rows也只會退化為零高度，絕不反向。rail仍由candidate depth計算，semantic target、orderingPosition、
marker、shared `GoalHierarchyGuides`、dwell與canonical commit均未改變。

Fail-first S30／S37先重現反向行為；修正後static 37/37。B50由正常Goal入口將Root B拖到第一個Grandchild A之前，
讀回target=`dev124-grandchild-a`、position=`before`、preview anchor=`dev124-child-a`，parent center=`125px`、boundary=`141px`、
stem=`125→141px`，marker／preview各1。Chromium 25/25、browser／HTTP error=0；B49、B42、B44～B47及Board案例維持PASS，
TypeScript、targeted ESLint與diff check PASS，代表截圖已人工複查。

R12 candidate SHA-256：`GoalView.tsx` `73958AABA66ECBC84F6D5BFFCC62062A02C73248DDD36BB1632BFAB7F20987A9`、
adapter `2C7CE7DBB9113449CB2615840C2E319DD0CF2B0E21F7C086717F73B4C6AE0A0A`、static verifier
`8C3182235DEEC52F71521437C270C201E97E0A76A13641C84AFF85A8F1E0889A`、browser verifier
`F71AF0422AAC2199197A3208B2BE87778659826C0ACCC5E9E0DFBA517DB21DDB`。

使用思考習慣：#差距分析、#系統描繪、#可驗證性

### R13 Goal child-entry 70%窗口與candidate目標定位

使用者要求Goal進入子任務的窗口縮小30%，並在1000ms開始計時時定位被指向的任務。Spec Impact=`Intentional replacement`：
只為R7的drag highlight suppression增加candidate例外；一般hover／focus仍不投影，Board既有child-entry window不改。

Goal adapter固定以primary task surface中心70%寬×70%高作child-entry rect，四邊各15%保留standard ordering。第一個candidate
frame只在目標row加暫態data state並沿用既有parent location tint，不擴散到子孫；standard marker／tree仍顯示。shared dwell滿1000ms後，
candidate tint清除並由child marker／tree取代。leave／switch／scroll／cancel／drop沿既有shared cleanup清除，不新增timer、元件或commit path。

Fail-first S38／S39與B51先證明舊實作沒有70% adapter規則與candidate定位。修正後static 39/39、Chromium 26/26，
browser／HTTP error=0；B51讀回outer edge candidate=0、中心candidate count=1、target=`dev124-root-a`、descendant=null、
background=`rgba(224, 231, 255, 0.72)`、standard feedback，1000ms後candidate=0且feedback=`child`。TypeScript、targeted ESLint、
`build:test`與diff check PASS，代表截圖人工複查PASS；既有localhost:4000未停止，task-owned browser已關閉。

R13 candidate SHA-256：`GoalView.tsx` `CC760959178D4B10DD11DB12019C9CF10989C736079881BB3AB76B2EF0581EC2`、adapter
`4893A5A65ED48F0076FBF433FA88D2B7235C045C9CBDD633ABB672F9D83EC357`、CSS `3D17FF66C7F70406CA7B2A59A234351126805A9687AD5257AAF9F0BF32192209`、
static verifier `F6DECE42EF77FEC6CB364C2FD3750558F563EBA41D7992DE5521E617C6FB26AE`、browser verifier
`7328BC9162EB9D2045C90E41E1F591BF5B8654756D0EF412E611A9CBCE614735`。

使用思考習慣：#差距分析、#系統描繪、#可驗證性

### R14 armed child持續父任務定位

R13在1000ms進入armed時只清除了candidate row state，造成畫面中的父任務失去定位。這是與使用者預期不一致的視覺狀態，
因此R14以`Intentional replacement`修正，不改shared dwell、marker／tree renderer、Board或canonical commit。

實作將Goal target分成兩個投影：`childDropCandidate`只在candidate phase存在；`childDropTarget`在candidate與armed phase皆存在，
兩者都指向同一個target parent。Goal row以既有location tint selectors渲染`data-goal-child-drop-target="true"`，armed時candidate
屬性歸零但父任務target仍恆為單一一列；子孫、其他列與一般hover／focus scope均維持中性，terminal／leave／switch／scroll／cancel／drop／unmount清理。

Fail-first S40／B52先證明舊實作armed `targetCount=0`；修正後static 40/40、Chromium 27/27，browser／HTTP error=0。
B52讀回`targetId=dev124-root-a`、`targetCount=1`、`descendantTarget=null`、`markerFeedback=child`，代表截圖
`output/playwright/dev-124-shared-desktop-task-drag-host/B52-dev124-goal-armed-parent-location.png`人工複查PASS；TypeScript、targeted ESLint、
`build:test`與diff check PASS。既有localhost:4000未停止，task-owned browser已關閉。

R14 source SHA-256：`GoalView.tsx` `6CD3A4E17D6AD0B5426263B12524C9923AB165BF620893BC55610A1B0BA16545`、adapter
`4893A5A65ED48F0076FBF433FA88D2B7235C045C9CBDD633ABB672F9D83EC357`、CSS `87BA9DC9324B25D31F6D5607AB5DC3AD82C676346098C4F71EEBD722FF8F5CF9`、
static verifier `A8E6BC26BE8D1699DBFEDCCA7BDF0395EFD2C4A18E2136397969551900AC57B0`、browser verifier
`7800DF700511057C2C327CB3CA4813CD9972FE2BC2B841EF1758C3A904D1CBC3`。

使用思考習慣：#差距分析、#系統描繪、#可驗證性

### R2 Tech Lead Review與既有基線

1. 移除adapter的revalidate／commit／cleanup callback，避免一個adapter變成另一套controller；type-only檔案可共置。
2. 收回Board root reorder的直寫分支；密集／重複order與hidden siblings依完整ID序列處理，不靠±0.5推算。
3. 固定release claim、已呈現frame、同步latest-access／plan檢查與一次dispatch；舊timer／Promise不得影響新session。
4. Goal先clip task-name lane與viewport，再以row Y判定；來源primary為origin、descendant為invalid，
   candidate保留standard feedback，scroll後重新呈現才可提交。
5. 修正R1過度承諾：one batch是local command、Undo驗收涵蓋parent／order／nodeType；
   遠端原子儲存與ancestor rollup Undo不屬現有保證，見下方限制。

R2核心ownership、canonical commit與既有targeted smoke／回歸保留為基線；DEV-068 browser 40/40已完成verifier re-entry。
R3沒有推翻R2架構，但因新增可見失效證據而重開。完整工程規則只維護在SPEC，本DEV只保留範圍、進度與交接摘要。

### 固定工作包

| 順序 | 交付與出口 |
|---|---|
| WP-124-A | 開工readback、Board baseline、Goal穩定插入／geometry的行為fail-first；module不存在不算行為證據 |
| WP-124-B | 抽shared host／layer＋Board geometry；root branch先收至facade，Board approved behavior不退化 |
| WP-124-C | root與normal primary共用commit、anchor plan、latest-access、session race與Goal pure geometry |
| WP-124-D | Goal接入、移除舊DnD／overlay／swap commit；browser／table geometry與Goal相容驗證 |
| WP-124-E | 同一candidate的必要回歸、三viewport、error sweep、hash／artifact／文件收斂 |
| WP-124-F | 先建定位線fail-first；新增shared presenter，補Goal subtree／depth／clipping／midpoint geometry，移除專用2px線 |
| WP-124-G | 凍結R3 candidate；執行三viewport、standard／child／origin／invalid與Board／Goal targeted regressions |
| WP-124-H | R4 fail-first與shared dwell authority closure；移除Goal-local timer，兩模式接shared scroll invalidation |
| WP-124-I | R4 cross-mode browser contract；dwell、switch、leave、scroll reset與semantic anchor evidence |
| WP-124-J | 已完成；R5 fail-first＋Goal armed-child直系tree connector；adapter輸出rail／stem／branch，無狀態presenter在shared layer呈現 |
| WP-124-K | 已完成；R5 targeted QA；candidate零connector、armed connector幾何、cleanup、Goal tree／Board marker protected regressions與視覺複查 |
| WP-124-L | 已完成；R6 root／任意深度standard tree connector、armed geometry互斥替換與fail-first S30／S31 |
| WP-124-M | 已完成；R6 B44／B45、代表截圖、error sweep、DEV-068／116／121與build gates |
| WP-124-N | 已完成；R7以derived visible hierarchy scope抑制拖曳中的一般active guide／content tint，保留中性底線與唯一placement connector |
| WP-124-O | 已完成；R7 S32／B46 fail-first、正常入口視覺證據、protected regressions與candidate收斂 |
| WP-124-P | 已完成；R8 S33／B47 fail-first、Goal semantic anchor改為surface-preview、移除Kanban tail並把branch endpoint收至title edge |
| WP-124-Q | 已完成；移除獨立`GoalTaskTreeInsertionPreview`，row／fixed preview共用`GoalHierarchyGuides`／segment renderer與S34架構gate |
| WP-124-R | 已完成；R9恢復共用Kanban dot／bar定位線，維持單一Goal hierarchy renderer與preview-result branch parity |
| WP-124-S | 已完成；R10將Goal浮卡scale由1.02修正為0.5，保留既有pointer定位與拖拉語意 |
| WP-124-T | 已完成；S35 fail-first、B48真實拖曳量測與代表截圖，並重驗既有定位／樹線browser矩陣 |
| WP-124-U | 已完成；R11在Goal adapter純幾何層正規化等價可見boundary的presentation anchor，semantic target／commit不變 |
| WP-124-V | 已完成；S36 fail-first、B49雙態geometry／canonical readback、代表截圖與DEV-124完整browser矩陣 |
| WP-124-W | 已完成；R12新增visible parent fallback與top-down clamp，消除before-first-child反向stem |
| WP-124-X | 已完成；S30／S37 fail-first、B50正常入口geometry／截圖與DEV-124完整browser矩陣 |
| WP-124-Y | 已完成；R13在Goal adapter建立中心70% child-entry window，candidate target以row state沿用既有location tint |
| WP-124-Z | 已完成；S38／S39／B51 fail-first、outer guard／first-frame target-only／1000ms armed切換、截圖與完整browser矩陣 |
| WP-124-AA | 已完成；R14拆分candidate-only marker state與candidate／armed共用parent location target state，沿用既有色階與row projection |
| WP-124-AB | 已完成；S40／B52 fail-first、armed target parent=1／descendant=0／child feedback、B52截圖與完整browser矩陣 |

QA命令已改為本機`build:test`，並列出Board／Goal、mobile、Workbench、tracking、Undo與primary pointer的相容集合。
因抽取失效的source-location assertion可遷移到新owner並保留等價行為證據，不能刪除行為oracle。

### 已知限制與future capsule

- `TD-124-01`：既有normal batch為optimistic local apply，沒有遠端原子receipt／rollback保證。
- `TD-124-02`：既有ancestor rollup不在batch Undo內，且不保證舊parent鏈重算；QA另存baseline差異，不宣稱本案解決。
- 兩項限制的隔離、移除觸發與驗證方法在SPEC-124 §6.1；本案不擴張store／history／persistence重構。
- mobile Goal、tracking／Workbench／跨看板Goal placement維持`Future Phase Captured / Not Requested`。
  桌機primary完成後，由明確的新需求觸發re-entry。
- schema、API、permission model、canonical hierarchy、filter、rowSpan／scroll ownership與release不在本期。

### Spec Governance與執行邊界

SPEC-124延續對SPEC-116／121拖拉ownership的intentional replacement，兩份既有amendment保留；
R3與R4是implementation correction；R5為compatible additive re-entry；R6依使用者明確要求有意取代R5 armed-only呈現條件；
R7修正R6視覺互斥的implementation drift；R8收斂正式／預覽樹線renderer；R9依使用者明確要求有意取代R8的
Goal marker suppression，恢復共用定位線但保留title-edge parity；R10修正既有0.5倍浮卡規格的實作漂移；
R11有意將等價兄弟boundary統一為previous-after預覽幾何，但保留next-before semantic commit；R12再把所有nested
standard stem固定為top-down-only，缺少可見上方anchor時退化為零高度；R13有意在candidate階段恢復單一target row定位，
並將Goal child-entry窗口收斂為中心70%寬×70%高，Board行為不變；R14再讓candidate→armed持續同一父任務location projection，
只清除candidate專用狀態，不改marker／tree／commit ownership。
WP-124-F～AB已完成；下一gate為獨立QC／真機supplemental。
要改protected surfaces或產品範圍即命中SPEC stop conditions。

實作模型可自行決定helper／fixture／局部型別名稱與不改契約的共置；不得變更shared presenter責任、
midpoint／subtree／clipping規則、canonical commit或Board approved marker樣式。Goal row與preview tree segments必須保持單一renderer。

R2已完成 WP-124-B～E 的 local implementation：Board／Goal 接入共用 `DesktopTaskDragHost`／`DesktopTaskDragLayer`，
primary move 使用 exact sibling splice 與 single local batch／Undo，Board root direct write 已收回 canonical commit，Goal row transform／自有 overlay／swap commit 已移除；
Goal task-lane geometry、candidate／armed child dwell、欄位收合 hook 與 account-scoped preference、cleanup 已接線。
R4 baseline：DEV-124 static 27/27、Chromium B01～B04與B30～B41共16案全綠，browser／HTTP error=0；
DEV-116 static 30/30／browser 42/42、DEV-121 static 25/25／browser 34/34、DEV-068 static 101/101／browser 40/40、
DEV-119 browser 17/17、DEV-120 browser 19/19，以及主要 Board／mobile／Workbench／tracking／Undo／pointer targeted regressions 均已通過；
R5 evidence為static 29/29與browser 18/18 baseline；R6為static 31/31與browser 20/20、R7為32/32與21/21；
R14 current evidence為static 40/40與browser 27/27，新增S40／B52 armed parent location continuity與B52畫面證據，並持續覆蓋R13 70% window／B51 candidate定位、R12 top-down-only、R11等價兄弟boundary、Goal浮卡computed scale 0.5、root／nested／armed connector、恢復的dot／bar、preview-result endpoint parity、單一renderer、cleanup與Board marker相容性。
獨立QC、真機、正式持久化與release gate仍未完成，故目前不是QC Ready或release ready；RD implementation與架構定案則已完成。

使用思考習慣：#多層次分析、#系統描繪、#可驗證性

2026-09-29 通知呈現採通用清單＋彈窗明細：整列可點擊並以右向符號提示可進入，沒有專屬「查看更換方式」按鈕；共用彈窗承載所選通知的標題、日期與明細內容。換圖公告的明細仍包括兩 App 圖示對照、同步檢查、各自安裝連結與重裝步驟。本次 `tsc --noEmit`、targeted ESLint、`build:test` 與 `git diff --check` PASS；瀏覽器互動未重新驗證，未部署正式環境。

2026-09-29 設定分類入口由「快速開啟」改名為「安裝APP」，分類內仍包含 App 安裝、啟動與快速開啟提示設定；內部 section id 不變。
