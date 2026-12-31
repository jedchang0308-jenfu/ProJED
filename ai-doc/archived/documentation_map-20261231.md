> **歷史快照 · 2026-12-31**　僅供追溯。舊指示、狀態與授權不適用於新工作。回到[功能規格](../documentation_map.md)或[交付進度](../dev_task.md)。[原始版本](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/documentation_map.md)。

# ProJet Documentation Map

- [DEV-152 通知中心](dev_task-20261231.md#dev-152-notification-center) · [四級提醒與計數](../specs/SPEC-152-notification-center.md#levels) · [驗收案例](../specs/SPEC-152-notification-center.md#acceptance)

- [DEV-151 任務](dev_task-20261231.md#acceptance-dev-151) · [ProJet 外部協作與看板驗收](../specs/SPEC-151-external-acceptance.md) · [共同驗收規則](https://github.com/jedchang0308-jenfu/Jenfu-Platform/blob/main/ai-doc/specs/jenfu-system-architecture-rules.md#risk-based-acceptance)

- [DEV-148 ProJet 主控](dev_task-20261231.md#dev-148-projet) · [更名計畫](../specs/SPEC-148-projet-system-rename.md) · [跨專案交接](../specs/DEV-148-handoffs.md)

- [DEV-146 手機清單與心智圖](dev_task-20261231.md#dev-146-mobile-list-mindmap) · [SPEC-146 需求與驗收案例](../specs/SPEC-146-mobile-list-mindmap.md)

- [DEV-139 登入後開啟看板與裝置續期驗收](../specs/SPEC-139-projed-jenfu-platform-onboarding.md#login-first-board-1215)

- [DEV-145 ProJet 無縫品牌更名（原網址保留）](dev_task-20261231.md#dev-145-projet-seamless-rebrand) · [SPEC-145 規格與無縫邊界](../specs/SPEC-145-projet-seamless-rebrand.md)
- [DEV-147 任務儲存一致性與讀寫效率](dev_task-20261231.md#dev-147-task-save-integrity) · [SPEC-147 分工、資料契約與驗收案例](../specs/SPEC-147-task-save-integrity.md)
- [DEV-142 正式資料搬遷（獨立交付點／已規劃未執行）](dev_task-20261231.md#dev-142-production-data-migration) · [範圍、晚間窗口與完成判定](../specs/SPEC-142-projed-production-data-migration.md)
- [DEV-141 新版先通知，由使用者手動更新](dev_task-20261231.md#dev-141-manual-app-updates) · [工程契約與驗收](../specs/SPEC-041-pwa-update-notification-cache-recovery.md#dev-141-manual-app-updates)
- [DEV-140 以 OKR 模式整合清單模式](dev_task-20261231.md#dev-140-okr-list-consolidation)

## 2026-10-19：DEV-118 全選顯示與完整分類矩陣（本機實作與驗收完成／未發布）

產品入口為 [DEV-118 選取矩陣](dev_task-20261231.md#dev-118-selection-matrix-20261019)，工程authority為 [SPEC-039 本輪V6定案](../specs/SPEC-039-task-filter-core-and-workbench-profiles.md#dev-118-selection-matrix-v6-20261019)。統一為「勾選＝納入；預設全選；全不選＝零筆；同分類 OR、跨分類 AND」，補齊四個日期桶、無人員、無標籤、三態全選、搜尋與0～5分類計數。

使用者後續明確要求dev-autopilot完成DEV-118；本輪狀態為 `V6 Implemented / Local QA-QC PASS / NOT RELEASED`。新矩陣已實作，Model 17／17、偏好恢復18／18、主UI 12組、undo／redo 2組、Calendar完整browser回歸及typecheck／build／本機隔離SQL通過；獨立QC無剩餘缺陷或必要證據缺口。完整結果、失敗保留與版本綁定見[QA-DEV-118本輪驗收](../qa/QA-DEV-118-task-filter-positive-inclusion-and-shared-controls.md#dev-118-v6-local-acceptance-20261019)。既有dirty修改已整合為同一V6候選；工作樹未commit／push，未遠端migration或發布。

定案採V6明確all／none／selected；V5空值轉all、明確snapshot保留selected、舊日期保留legacy-v5分支並提供明確轉換入口。Board remote／local journal與Workbench keys升6，升級CAS含updated_at保護、完整readback後清舊值、未知版不覆寫；不修改option選取來迎合暫時空清單。Board／Workbench各自ownership與DEV-062逾期警示保留。Calendar以明確V5型別／helper及control variant隔離，既存snapshot／permission／feed保持；分別驗Board／Workbench V6 parity與Calendar V5 preview／Edge parity。source基線為 `持續優化@06079ce676b638cb7370b75c8c4d9a58d06aa5c6`，本地實作／必要驗證可執行，遠端migration與發布不在本輪範圍。

## 2026-10-26：DEV-054 開發完成、自用驗收分層與 DEV-097 解除連動

現行入口為 [SPEC-054](../specs/SPEC-054-mobile-task-drag-precision.md)、[QA-DEV-054](../qa/QA-DEV-054-mobile-task-drag-precision.md)、[QC-DEV-054](../qc/QC-DEV-054-mobile-task-drag-precision.md) 與 dev_task 的 DEV-054／097 索引。DEV-054 已完成 RD 開發；2026-10-26 於目前分支重跑 46/46 static、R01–R15 browser 15/15、console／network error 0。實際常用手機另列自用驗收待確認，未測實機不標 PASS，也不把未使用平台變成開發阻塞。

[QA-DEV-097](../qa/QA-DEV-097-pwa-safe-reload-orchestration.md)／[QC-DEV-097](../qc/QC-DEV-097-pwa-safe-reload-orchestration.md) 已解除 DEV-054 實機前置；PWA dirty owner／cancel／flush、資料保留、更新恢復及正式 release gate 仍有效。下方各日期為歷史快照，舊雙平台門檻與 Blocked 註記不覆蓋本段現行契約；歷史未執行不改成 PASS。本次 fresh 結果見 [QA §16](../qa/QA-DEV-054-mobile-task-drag-precision.md#16-2026-10-26-rd-開發完成重驗)。

## 2026-10-08：DEV-139 ProJED 納入 Jenfu-Platform 開發文件入口

**現行決策（2026-11-23，D6）**：先保留原主站／Quick 網址與PWA入口，讓新版前端、登入、API與資料改走中央Google Cloud；確認舊網址上的新系統日常運作後，最後才換Cloud Run新網址，不重搬DB／Storage。正式資料搬遷獨立為 [DEV-142／SPEC-142](../specs/SPEC-142-projed-production-data-migration.md)，已規劃未執行；偏好晚間低用量且可確認結果的時段，演練量測後另排。**目前 active 目標仍先完成切流前準備／候選驗證，原資料先不搬遷、原網址／既有PWA不切換。** 過渡入口的新資源／IAM及正式操作未由文件授權；零留存、原權限、草稿／CAS／receipt與費用限制維持。[兩階段架構與實作變更面](../specs/SPEC-139-projed-jenfu-platform-onboarding.md#dev139-two-stage-rollout)｜[資料與恢復契約](../specs/SPEC-139-projed-jenfu-platform-onboarding.md#6-資料移轉pwa-與恢復)｜[ADR-054 Rev17](../decisions/ADR-054-projed-cloud-run-cloud-sql-boundary.md)。

**最新候選（2026-11-23）**：source `41eede3` 的 CI45141685539 兩jobs SUCCESS（764 unit、型別／boundary／compiled artifact、隔離PG／snapshot／OCI20）；修正版Cloud Build `4566c830` 的原始blob來源、51 SQL／profile及三digests通過，私人Web `projed-prod-00003-bjv` 的16項唯讀HTTP／18項PWA通過。首次CRLF封包建置 `ac8cd88d` 已拒絕未部署；舊 `00002-str` 保留。IAM／網路／容量不變、migration仍原一次、analysis零次；入口／identity／provider bindings仍停用，原資料／網址／PWA未改、不切流。隔夜仍為時鐘模擬，真Session／既有使用者／實際舊入口／provider資格及DEV-142未結案。[目前結果與剩餘工作](../specs/SPEC-139-projed-jenfu-platform-onboarding.md#dev139-remaining-delivery-plan)；[PWA驗證入口與前輪歷史](../specs/SPEC-139-projed-jenfu-platform-onboarding.md#dev139-private-candidate-pwa)。

**其餘工作先文件化**：[SPEC-139 §3.0.1](../specs/SPEC-139-projed-jenfu-platform-onboarding.md#dev139-remaining-delivery-plan) 統一交接入口／真登入、原地 PWA／草稿、零留存背景處理及最後換址的修改面、必要驗證與執行順序；正式資料交付仍只維護於 SPEC-142。文件交接已單獨提交 `0f5eba7`，該回合未擴寫程式或執行正式操作；後續同範圍來源 `41eede3`／候選結果見上段。入口factory／Session 17項隔離案例已通過，但實際Hosting／provider接線、真身分與未資格模型仍未完成，不把私人候選PASS當完整交付。

**未部署的舊網址封裝**：[SPEC-139 §3.0.2](../specs/SPEC-139-projed-jenfu-platform-onboarding.md#dev139-legacy-entry-packaging) 記錄無DB entry／lean image、空public全rewrite、可攜前版staging、HTTP產物manifest與跨兩版保留。原manifest／public bytes及既有保留天數不改；本機必要案例通過，完整CI／Linux封裝待驗，不改當前私人候選或舊入口、不執行DEV-142。

以下日期／Rev／W 為原方案的來源與驗證歷史導覽，不覆蓋上述決策或構成新環境 PASS。

音訊同源 proxy、未知寫入 readback 與跨取消／刪除清理 proof 的現行 source／驗證界線見 [SPEC §42](../specs/SPEC-139-projed-jenfu-platform-onboarding.md#42-meeting-audio-transport-w282026-10-29)；完整錄音 UI／worker／cleanup 與正式接線仍計入交付。

會議 capture 控制、取消退款與 review scope 保護的本版 source／驗證界線見 [SPEC §41](../specs/SPEC-139-projed-jenfu-platform-onboarding.md#41-meeting-capture-control-w272026-10-29)；未以此取代錄音全功能、真身分或正式發布驗收。

目前持久 Session／正常登入／來源 guard 與未完成的身分功能見 [SPEC §13.2](../specs/SPEC-139-projed-jenfu-platform-onboarding.md#132-持久-session正常入口與-guard-匯入-source2026-10-29)。本機容量不足可使用 [§8.1 遠端隔離入口](../specs/SPEC-139-projed-jenfu-platform-onboarding.md#81-工程驗證案例與固定本地入口)，沿用原 PostgreSQL／HTTP 與移轉腳本；不要求容量例外或新增人工審查。下列 W18 為歷史證據，不代表新版 migration／真登入／正式發布已完成。

2026-10-29 選測與流程精簡：S3 DB／HTTP 可單獨執行，原完整驗證入口保留；已完成 S1 的固定順序與人工 freeze／QC／Spec Drift 不再作續行前置。命令與分層收據見 [SPEC §8.1](../specs/SPEC-139-projed-jenfu-platform-onboarding.md#81-工程驗證案例與固定本地入口)，開發／啟用及授權界線見 §9／§11.5；未縮減身分／資料／功能相容驗收，不新增 required gate。

2026-10-29 現行狀態：**整合與正式發布續行中，未 Release**。最新身分／Session 的分層證據見 [SPEC §13.3](../specs/SPEC-139-projed-jenfu-platform-onboarding.md#133-首次登入註冊與既有帳號相容2026-10-29)及 §36–§37；本輪 RAG mirror／索引 consumer／HTTP retrieval 與移轉 blocker 精簡見 [§38](../specs/SPEC-139-projed-jenfu-platform-onboarding.md#38-record-rag-lifecycle-and-retrieval-w242026-10-29)，RAG source／25-migration 隔離 CI 已通過；文字會議 AI／舊 Inbox 帳號隔離進度見 [§39](../specs/SPEC-139-projed-jenfu-platform-onboarding.md#39-meeting-text-synthesis-and-legacy-inbox-isolation-w252026-10-29)，本版隔離 CI 已通過，真 provider 資格與正式驗證仍未完成。11 類會議資料、原子 cascade 與 compiled artifact 的現行隔離結果見 [§40](../specs/SPEC-139-projed-jenfu-platform-onboarding.md#40-meeting-source-retention-and-compiled-artifact-w262026-10-29)。索引不複製每版 SHA／測試數，也不以本機容量預檢或 W18 歷史證據代替目前隔離結果。真 Firebase／OIDC、原使用者 proof、剩餘功能與資料、雲端、Hosting／舊入口、writer fence、切流及正式發布仍計入完整分母。

目前入口為 [DEV-139](dev_task-20261231.md#dev-139-jenfu-platform-onboarding)，唯一交接契約為 [SPEC-139](../specs/SPEC-139-projed-jenfu-platform-onboarding.md)。首次登入同交易註冊與驗證進度見 [§13.3](../specs/SPEC-139-projed-jenfu-platform-onboarding.md#133-首次登入註冊與既有帳號相容2026-10-29)；此 source 不代表正式帳號或啟用。核心交接讀[§11 S1定案契約](../specs/SPEC-139-projed-jenfu-platform-onboarding.md#11-架構決策與-s1-定案契約)、[§13 S2 consumer seam](../specs/SPEC-139-projed-jenfu-platform-onboarding.md#13-s2-projed-identity-consumer-seam2026-10-26)、[§28 Data Migration](../specs/SPEC-139-projed-jenfu-platform-onboarding.md#28-s3-data-migration-rehearsal-w142026-10-27)、[§29 Legacy Calendar URL](../specs/SPEC-139-projed-jenfu-platform-onboarding.md#29-s3-legacy-calendar-url-compatibility-w152026-10-27)、[§30 Managed Cloud Run Candidate](../specs/SPEC-139-projed-jenfu-platform-onboarding.md#30-s3-managed-cloud-run-candidate-w162026-10-27)、[§31 Managed Snapshot Connection](../specs/SPEC-139-projed-jenfu-platform-onboarding.md#31-s3-managed-snapshot-connection-w172026-10-27)、[§32 Local Development Closure](../specs/SPEC-139-projed-jenfu-platform-onboarding.md#32-s3-local-development-closure-w182026-10-27)、[§36 OrgMaster publication](../specs/SPEC-139-projed-jenfu-platform-onboarding.md#36-orgmaster-minimum-principal-publication-w222026-10-29)、[§37 Platform Session／handoff](../specs/SPEC-139-projed-jenfu-platform-onboarding.md#37-platform-projed-session-and-handoff-w232026-10-29)及[§6.3相容基線](../specs/SPEC-139-projed-jenfu-platform-onboarding.md#63-既有使用者切換基線)，架構決策為[ADR-054](../decisions/ADR-054-projed-cloud-run-cloud-sql-boundary.md)。**W18歷史切片：S1本地隔離PASS，S2 consumer seam 12/12 PASS／external wire blocked，S3 W1–W18本地PASS，含48/48 frontend unit、PostgreSQL 18 domain acceptance、full-snapshot rehearsal、舊Calendar代理、managed候選、exact來源／目標契約及正常HTTP產品UI＋reload煙霧；production resolver仍停用。** 真 Firebase／OIDC、ProJED opaque Session／既有 UUID proof、真資料blocker處置、Docker／雲端及相容入口readback、正式來源／目標與發布未完成，不把local seam、QA actor、synthetic fixture或未部署代理當整合證據。

人類已選 **Cloud Run＋Cloud SQL 完整對齊，保留 Vite**，保留個人與外部協作，成本採 **只要費用不大幅增加即可**。D1 已確認由 OrgMaster 登錄個人／外部最小 Principal／登入來源，私人內容仍由 ProJED 隔離。D2 最新決策為 **保留現有工作區、看板與權限功能，先雲端架構、資料庫及身分契約對齊**。SPEC-139 §4.4／A09 保留原 ID、membership、五種角色、每 Board 非預設／空集合權限、繼承及邀請／撤權；其餘資料／API／Session／PWA／移轉與驗收沿同一規格，不另建 QA 文件。

歷史 Rev6／2026-11-21～22 的網址先後順序由 D6 取代：第一階段原地更新並保留舊 origin／PWA身分，正式資料搬遷由DEV-142單獨判定；最後才處理新origin登入／PWA／草稿交接，不承諾零重登或永久保留舊入口。來源writer fence、單次一致性snapshot／reconciliation、未授權拒絕與新寫入後的恢復保護維持，不建立雙寫／CDC／delta平台或新簽核層；舊版本證據只支持原受測範圍。

Node24／npm11、node:http＋pg、PostgreSQL 17／18 local contract、projed_core／projed_contract、scoped query port／profile／binding／health及唯一ServerActorV1已落地。S2 server-only consumer seam要求exact producer與唯一mapping；production pins空集合。W14完成空白candidate full-snapshot單交易apply／reconcile；W15補舊Calendar URL代理；W16補managed runtime／artifact／Hosting候選；W17補exact Supabase來源與managed Cloud SQL importer；W18確保importer無管理能力／app role membership，`llm_access_logs`與Quick OAuth client非空時停止，並以QA Session完成編譯artifact→HTTP API→PostgreSQL的正常UI／reload smoke。沒有新增第二Cloud Run服務、snapshot檔、雙寫、CDC、delta服務、registry或簽核層。S2真owner wire、Docker及雲端runtime、舊origin／PWA部署、真資料plan／未承接domain、writer fence、費用／容量證據仍讀§4.5、§6、§8.1、§9.1及§28–§32；本地UI證據不代表真SSO、無縫切換、效能或費用PASS。

現役runtime仍沿 [SPEC-083](../specs/SPEC-083-production-release-environment-integrity.md)、[ADR-053](../decisions/ADR-053-quick-task-cross-origin-account-link.md) 與 [SPEC-133](../specs/SPEC-133-quick-task-shared-identity-sync.md) 保護；D6後續實作須同步舊網址HTTP發布／同源API與主／Quick Session／PWA綁定，不直接放寬舊正式env或清本機資料。現有私人候選不等於一般使用者入口；本輪只更新DEV-139／DEV-142文件與直接索引，不改正式backend／Hosting。Platform摘要／AI-PDM業務連結仍未要求，不新增為本階段阻塞。

## Documentation Map Update - 2026-10-06（DEV-138 DEV-133 分支整合）

本輪已完成，見 [QA-DEV-138](../qa/QA-DEV-138-branch-consolidation.md) 與 [DEV-138](dev_task-20261231.md#dev-138-dev-133-guard-恢復分支整合與正式驗證後清理---2026-10-06)：[PR #7](https://github.com/jedchang0308-jenfu/ProJED/pull/7) 合併後的 source `aefb933` 已發布 artifact `20261006063124-2c064e`，82/82 canonical provenance、browser／OAuth、正常 QA 登入、限定兩筆 online／offline committed receipts 與 UI 清理 PASS。不同 owner 本機恢復不可查看原 title 或呼叫 RPC；390／726 overflow PASS。原 boundary 84/84、recovery 27/27 仍為 SIMULATION，未改稱真實帳號切換／遠端錯誤注入。

本次容量 BLOCKED 請求經使用者明確接受後，Governor 回 `HUMAN_RISK_ACCEPTED`，兩次限定建置完成後 lease 已釋放；歷史 EMERGENCY 收據未改寫。6 個本地／5 個遠端舊分支、3 個本次預覽頻道及 128.4 MiB QA 副本／cache 已清除；僅 canonical worktree，archive tags／bundle、前版 artifact、raw QA profiles／原失敗證據、stash／snapshot refs 均保留。正式驗收入口 `output/qa/dev-138/production-acceptance.json`，發布 receipts 在 `output/release/dev-083/20261006063124-2c064e/`，清理 receipts 在 `output/qa/dev-138/`；後續結案文件提交不改 sealed product source。DEV-133 Rev12 原產品交付及 PR #5 已在 baseline `9577183` 結案，DEV-138 不新增交付計數；歷史邊界見 [QA-DEV-133](../qa/QA-DEV-133-quick-task-shared-identity-sync.md)、[REL-014](../release/REL-014-DEV-133-INDEPENDENT-AUTH-20261001.md)。

## Documentation Map Update - 2026-10-06（DEV-137 AI 任務路徑補正）

正式 AI 整理的 `INCOMPLETE_TASK_PATH` 修正，追蹤於 [DEV-137](dev_task-20261231.md#dev-137-ai-整理任務路徑補正與失敗診斷---2026-10-06)、[SPEC-012](../specs/SPEC-012-ai-meeting-record-natural-language-quality.md) 與 [QA-DEV-137](../qa/QA-DEV-137-production-deployment.md)。可唯一識別的任務標題依來源補齊路徑，未知或歧義任務仍拒絕；回傳最小失敗診斷，前端只顯示一處中文原因。18 個 Edge/client 模擬與 7 項本機 browser 斷言、原稿保護回歸、型別與 lint 通過。clean source `fd0c225` 的 artifact `20261005231837-de651b` 已部署到 Firebase `projed-cc78d`，80/80 canonical provenance、browser shell smoke 與 Supabase v6 合成 API 完整路徑 smoke 通過。正式登入後會議 UI／草稿生命週期於 2026-10-06 由使用者回報「測過OK」，記錄為使用者回報 PASS；DEV-083 direct receipt 因未附專用 authenticated feature-smoke，仍標示 `feature-pending`／`complete=false`。本機 deterministic／failure injection 與正式收據欄位各自保留其證據範圍。

## Documentation Map Update - 2026-10-05（既有會議草稿續接 AI 整理）

使用者回報紀錄庫重開的會議草稿不能接續 AI 整理，並要求完整保留後續編輯流程。此需求已建立為 DEV-136；架構契約更新在 [SPEC-019](../specs/SPEC-019-record-type-and-meeting-workflow-layering.md#dev-136-架構定案既有會議草稿續接完整流程---2026-10-05)，驗收案例在 [QA-DEV-136](../qa/QA-DEV-136-meeting-draft-ai-continuation.md)。

範圍為：未發布會議草稿顯示速記、AI整理、校稿、發布四階段；有效 AI trace 與警告可隨保存草稿恢復；AI 可選，校稿階段可存草稿而不發布。即時錄音／事件擷取與 recovery 不延伸到一般草稿，個人工作紀錄維持原流程。純狀態、靜態回歸、型別、lint 及隔離瀏覽器驗收通過。clean source `42731b1e86883782069479655bfedaf2cd87ac77` 已發布為 Firebase Hosting release `20261005141011-b3b16a`；83/83 canonical provenance 與匿名 shell smoke PASS，authenticated 草稿生命週期 smoke 已完成限定子集合；full N01～N09／AI trace matrix pending。沒有修改 Supabase schema、migration 或設定；限定 smoke 的正式測試草稿及臨時看板已清理。驗收限制與讀回證據見 [QA-DEV-136](../qa/QA-DEV-136-meeting-draft-ai-continuation.md#2026-10-06-登入後正式草稿生命週期-smoke)；發布與回復資料見 [REL-016](../release/REL-016-DEV-135-136-HOSTING-20261005.md)。

## Documentation Map Update - 2026-10-05（主程式三點選單整合常用入口）

人類要求把紀錄庫、設定與帳號功能移入右上角三點選單，後續再要求把頂列的分享看板、會議入口與未開放個人紀錄入口一起收進選單；會議動作顯示為「開始會議模式」。選單移除清單圖示、頭像圓點與登出箭頭，三點觸發按鈕仍保留。DEV-135 本地實作保留分享成員數、會議進行中狀態與停用說明；既有紀錄草稿保護仍由原 handler 負責。隔離瀏覽器驗收 `verify:dev-135-topbar-actions-browser` 6/6 PASS；正式 Hosting release `20261005141011-b3b16a` 的匿名 shell smoke 通過，登入後已驗證「紀錄庫」與「開始會議模式」入口；完整 DEV-135／DEV-136 feature matrix pending。先前對 4000 舊 worktree 的修正與服務重啟記錄見 [DEV-135](dev_task-20261231.md#dev-135-主程式三點選單整合導覽帳號與看板操作---2026-10-05)；正式發布範圍見 [REL-016](../release/REL-016-DEV-135-136-HOSTING-20261005.md)。

DEV-135 後續依使用者回饋，頂列工作區／看板切換鈕移除圖示，全域任務平台入口由 `All` 改為「所有任務」；另於偵測到尚未略過的可用 PWA 更新時，在三點按鈕顯示「1」通知徽章並提供無障礙提示，更新完成或略過後清除。驗證與狀態仍以 DEV-135 任務紀錄為準。

## Documentation Map Update - 2026-10-04（主程式三點按鈕對齊）

使用者要求主程式三點按鈕排版整齊。`AppMoreMenu` 將 32px 可見框置中於 44px 點擊範圍，沿用 topbar 邊框與圓角，浮層右緣對齊可見框；保留原鍵盤與更新操作。source `403e5fd` 已部署至 Firebase live：release `20261004082518-04e5e7`，source binding `291f397fa35463a7ccdb4ba4d94b103eda92ff8f`；81/81 canonical provenance、root browser及DEV-134 hosted feature smoke通過。匿名 smoke 未登入 MainLayout，沒有直接量測登入後的頂列視覺；本次變更的人工手機視覺確認仍未取得。使用者接受本次容量風險，建置完成後容量預留與Governor session均已關閉。驗證限制與收據見[QA正式部署補記](../qa/QA-DEV-134-pwa-recovery-local-verification.md#2026-10-04-主程式三點按鈕正式部署與驗證)及[REL-015](../release/REL-015-DEV-134-QUICK-TASK-PWA-20261002.md#2026-10-04-主程式三點按鈕排版修正)。

## Documentation Map Update - 2026-10-03（更新操作優化 / 架構定案）

本 chat 要求將更新優化提案寫成開發文件，並確認 **ProJED 主程式也要有三點選單**。
後續人類要求「補到架構定案」及「rd-tech-lead 審視並優化開發文件」；現行 **Rev 4／RD Implementation Ready＋架構定案：已定案（第一批1～3）**。
需求與執行邊界：[DEV-134 更新操作優化提案](dev_task-20261231.md#更新操作優化提案架構定案2026-10-03)；
工程權威：[SPEC-041 更新操作架構](../specs/SPEC-041-pwa-update-notification-cache-recovery.md#dev-134-更新操作架構定案2026-10-03)；
驗收：[QA U01～U10計畫](../qa/QA-DEV-134-pwa-recovery-local-verification.md#2026-10-03-更新操作優化驗收計畫與結果)。
主責為 DEV-134 PM／RD 技術主管，讀者為接手 RD／QA／QC；工程細節只在SPEC、驗收只在QA維護。
第一批為兩個App三點更新入口、返回提示恢復與檢查去重，沿用既有交易及reload writer。
Rev 4補自然邊界跨await、焦點DOM commit後的資格重驗與menu busy單一來源，延續Rev 3的重入及真返回契約。
第一批1～3本地驗收通過；正常入口、真SW／bfcache及sealed前版同profile升級有證據，平台／Auth／麥克風模擬與手機實機分開。
最新執行結果、失敗歷史與證據限制集中於 [QA Rev 4摘要](../qa/QA-DEV-134-pwa-recovery-local-verification.md#rev-4-現行驗證摘要2026-10-03本地驗收通過)，避免索引計數過期。
第一批1～3完成：live `20261004031015-7a155c`（`fcb84ad`）雙origin各79/79、root／Quick選單／Main updater正式功能通過；補正8/8、完整53/53及真sealed舊client重演通過。人類確認Quick手機呈現及Main「發現新版→按更新→已是最新版」。原網路／初始化失敗、未改artifact的證據沿用、實機回覆與scope限制集中[QA Main補正](../qa/QA-DEV-134-pwa-recovery-local-verification.md#2026-10-04-main-手機版本確認失敗與-worker-身分補正)、[REL-015](../release/REL-015-DEV-134-QUICK-TASK-PWA-20261002.md)。後續4～5未要求，不計入本批。
載入成功確認／版本資訊與診斷複製保留後續capsule。
沿用既有 DEV 與文件集，未新增交付點或計入產品完成；既有發布及手機未確認狀態保留，下方未提交／部署文字為各輪歷史快照。

## Documentation Map Update - 2026-10-03（略過相同提示重繪）

DEV-134 第二輪低風險優化：Quick Task 只在呈現或按鈕動作狀態有變化時寫入 DOM。四種狀態各 100 次背景 metadata 通知的 setter 寫入由 1,400 降為 0；完整 renderer 比對及 21/21 受影響回歸、型別、lint 通過。數據只代表 DOM 屬性寫入，未宣稱真機加速；保留上一輪 dirty changes，尚未提交／部署。見 [QA 第二輪](../qa/QA-DEV-134-pwa-recovery-local-verification.md#2026-10-03-第二輪略過相同提示重繪)、[SPEC-041](../specs/SPEC-041-pwa-update-notification-cache-recovery.md#2026-10-03-dev-134-更新提示維護補記)、[DEV-134](dev_task-20261231.md#dev-134pwa-載入失敗恢復與前版資產相容)。

## Documentation Map Update - 2026-10-03（更新提示規則去重）

使用者指定系統健康優化，本輪只執行 ProJED 本地低風險維護：DEV-134 將主程式與 Quick Task 的同義更新提示規則合併為純函式，並修正 DEV-041 依賴已移除元件造成的驗證誤報。原始 renderer 23,760 組狀態與 4 個操作比對一致；型別、lint、DEV-134／041／096／097 回歸通過。尚未提交／部署；2026-10-02 live 與手機實機限制保留。見 [SPEC-041 維護補記](../specs/SPEC-041-pwa-update-notification-cache-recovery.md#2026-10-03-dev-134-更新提示維護補記)、[QA-DEV-134](../qa/QA-DEV-134-pwa-recovery-local-verification.md#2026-10-03-更新提示規則去重)、[DEV-134](dev_task-20261231.md#dev-134pwa-載入失敗恢復與前版資產相容)。

## Documentation Map Update - 2026-10-02（Quick Task 更新提示）

Quick Task 沿用主程式 PWA updater、安全 reload gate 與提示行為：safe 狀態靜默更新，dirty／blocked 狀態可選「重新載入／稍後」，失敗提供同一套恢復動作。R12 static 19/19、隔離 UI browser 9/9（320×844）、正式 read-only smoke 與 canonical 78/78 provenance PASS。release `20261002091531-2a1246`（source `23a566bf49ae2e2cdf5e7b5bc6bad48cc174a18b`）已部署；兩個正式 origin 各 6 個 Quick Task 路徑 hash 符合 sealed manifest。真手機既有 app 結果仍待使用者確認。見 [SPEC-041](../specs/SPEC-041-pwa-update-notification-cache-recovery.md)、[QA-DEV-134](../qa/QA-DEV-134-pwa-recovery-local-verification.md#2026-10-02-quick-task-更新提示與主程式一致)、[REL-015](../release/REL-015-DEV-134-QUICK-TASK-PWA-20261002.md#2026-10-02-quick-task-更新提示與主程式一致)。

## Documentation Map Update - 2026-10-02（舊手機安裝 bootstrap）

DEV-134 補驗實際舊 sealed Quick Task／Workbox 升級：另一個同 origin 舊 client 可讓 shortcut 持續讀舊版；一次 network-bypass 只取得新 HTML，仍需關閉相關 ProJED 分頁與 App 才讓 waiting worker 啟用。保留本機任務的關閉／再開流程已在隔離 Chromium 驗證，正式雙 origin 更新連結仍為 current release；手機自身狀態／結果未確認。更正「只關 App 即可」指引，不要求重裝或清資料；此次只有證據文件更新，未重部署。見 [QA-DEV-134](../qa/QA-DEV-134-pwa-recovery-local-verification.md#2026-10-02-舊安裝-bootstrap-重現)、[REL-015](../release/REL-015-DEV-134-QUICK-TASK-PWA-20261002.md#2026-10-02-舊安裝-bootstrap-與操作指引更正)。

## Documentation Map Update - 2026-10-02（手機安裝模式 UI 一致性）

手機與本機差異已定位為平台／URL 與空任務清單的 UI 分支：Android installed 預設入口缺三點選單，零 pending 任務又連同 auth panel 被隱藏。DEV-133 Rev 10 統一各模式標頭選單，帳號狀態不再依 task count 消失，修正既有任務清單首次預設展開；安裝與選用換圖導引保留明確點擊與 pending-data guard。source `e69ac3f` 已推送、release `20261002054439-a538f0` 已部署 live；本機 38/38、兩正式 origin 平台 UI 71/71、79/79 canonical provenance、root smoke 與雙 origin entry hashes PASS。Android／iPhone display-mode 使用 Chromium 模擬，手機實機重開結果仍待使用者確認。詳見 [SPEC-133](../specs/SPEC-133-quick-task-shared-identity-sync.md)、[QA-DEV-133](../qa/QA-DEV-133-quick-task-shared-identity-sync.md)、[REL-015](../release/REL-015-DEV-134-QUICK-TASK-PWA-20261002.md#2026-10-02-手機安裝模式-ui-corrective-release)。

## Documentation Map Update - 2026-10-02（手機 Quick Task 舊版快取補正）

使用者回報手機 App 仍呈現舊 UI。根因是 quick-task MPA 未啟動共用 PWA updater，standalone shortcut 因此缺少安全套用 waiting worker 的版本更新流程。已在 reload-safety owner 就緒後延遲載入共用 updater，保留編輯／保存中的本機任務。DEV-122 static 26/26、DEV-134 static 17/17、真 Workbox A→B browser 10/10（R01～R11）、TypeScript、targeted ESLint、隔離建置、候選環境與 live 部署均 PASS。release `20261002034352-6ee8fb`（程式 commit `e9317e66e3cbe5c9163a27a2bf045611ea0760cf`）已由 `web.app` 與 `firebaseapp.com` 讀回相同 Quick Task HTML／bundle／updater hashes，正式網站 browser smoke 通過。手機既有安裝仍待完整關閉舊 app 後重開確認新 shell；未宣稱實機驗收。詳見 [DEV-134](dev_task-20261231.md#dev-134pwa-載入失敗恢復與前版資產相容)、[SPEC-041](../specs/SPEC-041-pwa-update-notification-cache-recovery.md)、[QA-DEV-134](../qa/QA-DEV-134-pwa-recovery-local-verification.md)、[REL-015](../release/REL-015-DEV-134-QUICK-TASK-PWA-20261002.md)。

## Documentation Map Update - 2026-10-02（分支部署前本機驗證）

目前 `持續優化3` 分支全部程式碼及開發文件的本機候選已完成 TypeScript、變更程式 ESLint、隔離 test／production-mode compile，以及 DEV-133 auth contract、DEV-034、DEV-038、DEV-122 static、DEV-083 release-gate mock 回歸；DEV-133 統一狀態面板 browser simulation 25/25 PASS。production-mode 編譯使用本機合成 release id，不等於 sealed production artifact 或 current-live provenance；hosted／production smoke、獨立 QC 與正式部署未執行。DEV-133 仍在執行中，狀態及完整限制見 [QA-DEV-133](../qa/QA-DEV-133-quick-task-shared-identity-sync.md#2026-10-02-分支部署前本機驗證) 與 [DEV-133](dev_task-20261231.md#dev-133-快速建任務同帳號與自動同步---2026-09-30)。

## Documentation Map Update - 2026-10-01（DEV-134 PWA 恢復修復）

[DEV-134](dev_task-20261231.md#dev-134pwa-載入失敗恢復與前版資產相容) 沿用 ADR-047 的本分頁 safety gate、non-claiming activation 與 release cache 隔離。使用者「請依此修復」授權 ProJED 本地程式及驗證；SPEC-041 DEV-134 addendum 是本輪失敗重試、錯誤分類及恢復導覽 authority，DEV-083 發布器加入前版資產 hash/provenance 保留。預期修改限定 PWA service／transaction／prompt、Vite／Hosting config、發布 builder／verifier／executor 及直接回歸測試；既有 DEV-133 dirty changes 保留。未部署、未改遠端資料／Auth／IAM；歷史正式故障及自動更新未通過紀錄不被本地結果覆寫。

本地修復及回歸已完成：service／artifact／Hosting 16/16、真 SW／UI 9/9、型別／targeted lint 及 DEV-096／097／083 受影響回歸 PASS；task-owned browser／runtime 已清理，未提交／部署。[QA-DEV-134](../qa/QA-DEV-134-pwa-recovery-local-verification.md) 記錄 source boundary、frozen R01～R10、證據層級與正式待辦；[SPEC-083 §18](../specs/SPEC-083-production-release-environment-integrity.md#18-dev-134-前版資產相容補正2026-10-01) 定義 current live artifact binding／bounded retention。

## Documentation Map Update - 2026-10-01（DEV-133 統一 UI 正式驗收）

**2026-10-01 DEV-133 同步核心與統一 UI 已正式發布並驗收。** 最新 UI product source `9b5f73a1b32bdd8dc984c3017dceaf7225967d40`／release `20261001074739-df101c`／live version `b88f428e0efa541e`，雙正式 origin 各 54/54、正式匿名 UI 10/10、隔離 UI／IDB＋Auth/RPC SIMULATION 25/25、型別及 lint PASS。這次僅三個 UI 來源，Auth／RPC／IDB／sync 模組沿用原 `8376086` 的真登入／同步40/40證據，未把該40項改算新套件實測。未改遠端設定、migration、業務資料或 IAM／Secret；暫時 browser／ports已清理。證據見 [REL-014](../release/REL-014-DEV-133-INDEPENDENT-AUTH-20261001.md)；Git目的地確認／push／PR仍待。

## Documentation Map Update - 2026-10-01（DEV-133 正式同步核心 REL-014）

[REL-014](../release/REL-014-DEV-133-INDEPENDENT-AUTH-20261001.md) 記錄 clean source `8376086`／release `20261001061118-144be8` 已正式發布、雙 origin 各 54/54 及正式功能 40/40 PASS，PROD migration NO_OP與manual cache recovery明確分層。官方啟動／safe-cancel／cleanup PASS；Git遠端目的地確認待回覆。canonical後續收合／最近同步UI候選排除，仍未驗收；以下較早「正式未部署」為當時快照，不覆蓋此更新。入口見 [DEV-133](dev_task-20261231.md#dev-133-快速建任務同帳號與自動同步---2026-09-30) 及 [QA 正式核心結果](../qa/QA-DEV-133-quick-task-shared-identity-sync.md#2026-10-01-正式同步核心驗收rel-014)。


## Documentation Map Update - 2026-10-01（DEV-133 最近同步狀態與恢復入口整併）

DEV-133 / `unified-sync-status-panel` 將最近任務的保存／同步狀態與恢復入口收進同一可展開容器，首次出現時預設展開；使用者手動收合後，狀態刷新保留收合狀態。展開後列出可認領的本機未綁定任務名稱，不顯示其他帳號的任務標題；未登入提示說明任務先存本機、登入後同步雲端。最近任務不重複計數；同帳號正常自動同步仍不列為人工介入。本機候選已實作，未執行驗收或部署；細節見 [SPEC-133 §5](../specs/SPEC-133-quick-task-shared-identity-sync.md#5-認領與前往工作台) 與 [SPEC-122](../specs/SPEC-122-mobile-zero-data-quick-task.md)。

## Documentation Map Update - 2026-10-01（DEV-122 成功畫面移除操作按鈕）

依使用者要求，Quick Task 成功畫面只保留保存狀態與任務名稱，移除「再記一筆」及「前往工作台」按鈕；下一筆仍可直接從名稱欄輸入。[SPEC-122](../specs/SPEC-122-mobile-zero-data-quick-task.md) 與既有本機 browser verifier 已同步。本次未執行驗收或部署；DEV-122既有release與歷史QA證據不代表此工作樹候選版本。

## Documentation Map Update - 2026-10-01（DEV-133 恢復入口收合呈現）

DEV-133 / `conditional-recovery-entry` 的原始呈現曾將「本機待同步任務」與登入提示、恢復動作整理成預設收合的原生展開容器；目前依 `unified-sync-status-panel` Rev 7 整併最近狀態，並在容器首次出現時預設展開。收合不認領也不刪除待辦。規格與既有 browser verifier 已同步，本次未執行驗收；先前 QA 證據仍只代表其記錄的候選版本。

## Documentation Map Update - 2026-10-01（DEV-034 停止自動安裝提示）

依使用者要求，登入、重新整理與啟動後不再自動顯示安裝助理；設定中心「安裝APP」的手動安裝選擇與按鈕保留。變更見 [SPEC-034 8.7](../specs/SPEC-034-fast-start-pwa-install-guidance.md#87-停止登入後自動顯示安裝提示2026-10-01)；DEV-034 static/browser verifier 已同步成「不自動彈出、手動安裝仍可用」契約，本輪未執行驗收或部署。

## Documentation Map Update - 2026-10-01（DEV-133 架構定案）

最新執行狀態（2026-10-01）：TEST 29/29 跨帳整合、B0/core27與 Google cancellation gate、forward correction readback、post-correction 7/7 核心權限案例均 PASS；普通 TEST Google 取消登入有 picker/browser Back 的 21/21 證據。PROD ordinary Google identity／canonical RPC schema preflight PASS；correction 對 PROD 為條件 no-op。DEV-133 仍執行中，正式 source scope／sealed package、將 no-op／hash 綁定 package、部署及 quick-task smoke 尚未完成；N01～N10 實際殘餘以 [QA 最新審核表](../qa/QA-DEV-133-quick-task-shared-identity-sync.md#2026-10-01-完成審核逐項證據與剩餘) 為準。下列時間序列段落保留其當時快照，不能覆蓋此最新狀態。

使用者採用「共用帳號、各自登入、各自保存 Session、離線任務依帳號同步」，並要求補齊架構定案。[DEV-133](dev_task-20261231.md#dev-133-快速建任務同帳號與自動同步---2026-09-30) 維持執行中；[SPEC-133 Rev 9](../specs/SPEC-133-quick-task-shared-identity-sync.md) 達 **RD Implementation Ready／架構定案：已定案**，[ADR-053 Rev 3](../decisions/ADR-053-quick-task-cross-origin-account-link.md) 為現行決策。以 `e868611` 為本機實作基準，已完成單一 SDK Auth、DB v2 auth_context＋capture receipt、owner/context revision CAS、登入後明確認領、local signOut barrier、strict receipt 驗證與退役舊 OAuth 路徑，並通過 typecheck／lint／test build／contract check；最新 TEST 跨帳及 correction 證據見本節狀態更新與 QA 報告。Rev 9 的 UI slice 尚未驗收。

早期交接快照：當時 B0 尚未完成，correction 尚未執行；該段狀態已由本節最新 execution update 取代。實體 Android 已取消，不作新版必要前置。

早期 actor-readiness evidence：Google B 的 `getUser`／profile／membership／workbench 前置曾 PASS；其當時「完整 N01～N10／TEST correction 未完成」狀態後由最新 integration report 更新。原結果仍作該 actor 前置案例證據。

早期 pre-correction metadata readback：當時 TEST RPC 為 definer、正式 RPC 為 invoker；目前 TEST correction 已套用且 readback 為 invoker，權限／資料不變。正式不單獨補套 retired v2；quick 不另做 profile／workspace 開通，缺依賴導回主程式設定，同 ID 人工重試。

2026-09-30 歷史：舊 A 本機、OAuth mock／桌面與 TEST synthetic 部分證據保留於 QA 歷史區及 [execution-boundary addendum](../qa/DEV-133-execution-boundary-addendum-20260930.md)，不能替代新方案／完整權限驗收。OAuth Server／Client 註冊與舊 B0／B1 不再是新版必要依賴，沒有補登舊 Gate 為 PASS。DEV-133 正式配置、部署及驗收未執行，DEV-122／131 狀態不變。

早期恢復入口精簡 snapshot：16 項隔離 browser UI／IDB＋Auth/RPC SIMULATION、typecheck、targeted lint PASS，320／390／614 畫面已目視／量測。來源與 cleanup 見 [QA 局部驗收](../qa/QA-DEV-133-quick-task-shared-identity-sync.md#2026-10-01-恢復入口精簡的局部驗收)；最新 TEST 狀態以上述更新為準。

早期真 TEST 跨帳整合 snapshot：固定 362-file source snapshot、23 assertions PASS。詳見 [QA 跨帳整合結果](../qa/QA-DEV-133-quick-task-shared-identity-sync.md#2026-10-01-跨帳整合結果)；原失敗、dirty boundary、去識別化結果與 cleanup 紀錄保留。後續 29-case runner 狀態見上方最新 update。

早期 DEV-133 邊界續驗 snapshot：[SPEC-133 Rev 4](../specs/SPEC-133-quick-task-shared-identity-sync.md)／[QA Rev 5 邊界續驗與修復](../qa/QA-DEV-133-quick-task-shared-identity-sync.md#2026-10-01-邊界續驗與修復)記錄 56 項 browser／IDB＋注入邊界、12 項 TEST A、SW／DB 案例，原 FAIL 及 source hashes 保留。該段「新版 A/B 與 hosted correction 仍待驗」已由最新 report 取代；正式站／預覽歷史及未發布狀態保留。

## Documentation Map Update - 2026-09-29（DEV-132 系統通知與換圖指引）

[DEV-132](dev_task-20261231.md#dev-132-自願換圖指引與系統通知歷史---2026-09-29) 記錄使用者選擇的自由重裝方式：設定中心「系統通知」採通用通知清單＋共用彈窗明細；點擊通知列本身即可看明細，不設專用「查看」按鈕。彈窗依所選通知顯示日期、標題及內容；換圖公告明細呈現兩個 App 的新舊圖示、各自同步提醒與安裝連結，以及完整重裝步驟。重裝說明列出 Android 移除所選 App、Chrome 開啟對應連結、選擇安裝應用程式及確認帳號等動作。「安裝APP」分類初始只顯示主程式與快速建待辦兩個選項，選定後顯示對應安裝動作；規格補充見 [SPEC-034 8.6](../specs/SPEC-034-fast-start-pwa-install-guidance.md#86-dev-132安裝app頁面簡化2026-09-29) 與 [SPEC-038](../specs/SPEC-038-settings-scope-consistency-and-risk-guardrails.md)。快速入口舊圖採使用者提供的 J 標誌紅底版；安裝連結直達獨立 origin。通知歷史從版本化產品公告開始，過去未保存的即時提示不回補。尚未正式發布。

## Documentation Map Update - 2026-09-29（DEV-131 獨立快速入口）

Android 實機先前 `chrome://webapks/` 只有主程式，沒有快速入口，證明「已在 App 視窗」文案不能作為獨立安裝證據。使用者已授權同一 ProJED Firebase 正式站雙網址方案與必要的 Supabase Auth 回呼設定。[DEV-131](dev_task-20261231.md#dev-131-android-獨立快速入口雙網址修復---2026-09-29) 記錄本輪交付；[SPEC-122 DEV-131 修訂](../specs/SPEC-122-mobile-zero-data-quick-task.md#dev-131-雙網址獨立安裝修訂2026-09-29) 覆蓋既有同源安裝假設；[QA-DEV-131](../qa/QA-DEV-131-dual-origin-quick-install.md) 定義正式與實機證據；[REL-013](../release/REL-013-DEV-131-DUAL-ORIGIN-20260929.md) 記錄正式雙網址發布與回復基準。網頁驗證通過，使用者已回報 Android 安裝成功；同帳號建立與完整實機證據仍待驗收。

## Documentation Map Update - 2026-09-29（DEV-130 Android 安裝失敗）

Android 主程式舊 App 已移除，Chrome 仍顯示「無法安裝這個應用程式」；REL-011 的 Android 重裝結果為 FAIL。新版 192／512 PNG、manifest 與畫面圖示一致性修復見 [DEV-130](dev_task-20261231.md#dev-130-android-主程式重裝失敗修復---2026-09-29)、[SPEC-041](../specs/SPEC-041-pwa-update-notification-cache-recovery.md#dev-130-android-重新安裝失敗修復2026-09-29)、[QA-DEV-130](../qa/QA-DEV-130-pwa-identity-update-handoff.md)。正式站發布與 54/54 檔案驗證見 [REL-012](../release/REL-012-DEV-130-ANDROID-INSTALL-ICONS-20260929.md)；Android 再安裝與系統圖示結果仍須實機重試。

## Documentation Map Update - 2026-09-28（DEV-130 自願重新安裝）

使用者已選擇讓 Android 使用者自行決定是否移除舊 App 並重新安裝新版圖示。主程式與快速入口的收合式引導、未同步快速待辦警示、安裝連結及舊安裝紀錄回復路徑，見 [DEV-130](dev_task-20261231.md#dev-130-自願重新安裝補充---2026-09-28)、[SPEC-041](../specs/SPEC-041-pwa-update-notification-cache-recovery.md#dev-130-自願重新安裝圖示契約2026-09-28) 與 [QA-DEV-130](../qa/QA-DEV-130-pwa-identity-update-handoff.md)。正式站已發布並完成網站驗證，見 [REL-011](../release/REL-011-DEV-130-OPTIONAL-REINSTALL-20260928.md)；Android 重裝後圖示仍須實機確認。

## Documentation Map Update - 2026-09-28（DEV-130 Android 圖示實機反證）

Android「應用程式資訊」仍顯示舊 J，故 REL-009 的 Web 端 PASS 不可延伸為既有 WebAPK 圖示更換 PASS。本次補正移除誤導的站內更新圖示提醒，維持一般網站更新提示；正式版主／快速入口 manifest 與圖示資產需保持一致。任務狀態見 [DEV-130](dev_task-20261231.md#dev-130-補正紀錄---2026-09-28)，實機證據與驗收邊界見 [QA-DEV-130](../qa/QA-DEV-130-pwa-identity-update-handoff.md)，正式站發布與回復基準見 [REL-010](../release/REL-010-DEV-130-ICON-GUIDANCE-20260928.md)。

## Documentation Map Update - 2026-09-21（REL-006 DEV-121 / Production Verified with Scoped Feature Evidence）

DEV-121 R39 已由 clean source commit `3579b4693c8d072a2958fc6e46240629ac311521` 以 release `20260921072547-f7bca7` 啟用至 Firebase canonical live；47 entries provenance、canonical app-shell smoke 與正式 CSS readback 通過。Direct receipt 保留 `feature-pending`，因既有 37-case fixture runner 是 localhost/local-test-only；同 commit 的 local Chromium 37/37 與 static 28/28 已通過，未建立或寫入 production fixture。完整證據見 [REL-006](../release/REL-006-DEV-121-20260921.md)。

| 權威入口 | 狀態與責任 |
|---|---|
| [DEV-121](dev_task-20261231.md#dev-121okr-父子任務樹狀對照與群組範圍) | `Production Verified with Scoped Feature Evidence`；REL-006 |
| [QA-DEV-121](../qa/QA-DEV-121-goal-hierarchy-comparison-grid.md#931-r39-execution-record2026-09-21) | local static/browser PASS；canonical artifact/CSS readback PASS；authenticated Goal smoke scope explicitly limited |
| [REL-006](../release/REL-006-DEV-121-20260921.md) | release identity、47 entries、canonical smoke、CSS readback、rollback anchor |

## Documentation Map Update - 2026-09-21（DEV-121 Browser Regression Repair / Local Implemented）

DEV-121 R39 修正 sticky header 收合 glyph 的色差與固定任務名稱欄的列面套用範圍；可捲動 comparison／planning cells 保留交錯列面，rowSpan owner 依起始任務列面渲染並沿用 native divider，不新增 inset shadow。B06／V15／V02 的 browser probe 同步回到 QA-DEV-128 契約；未改資料、權限、rowSpan ownership 或 scroll architecture。

| 權威入口 | 狀態與責任 |
|---|---|
| [DEV-121](dev_task-20261231.md#dev-121okr-父子任務樹狀對照與群組範圍) | `R39 Implemented / Targeted QA PASS / Production Verified with Scoped Feature Evidence / REL-006`；browser regression repair |
| [SPEC-121](../specs/SPEC-121-goal-hierarchy-comparison-grid.md#r39-browser-regression-repair-follow-up2026-09-21compatible-correction) | R39 fixed task-name white surface、comparison/planning row surface 與 rowSpan native divider |
| [QA-DEV-121](../qa/QA-DEV-121-goal-hierarchy-comparison-grid.md#931-r39-execution-record2026-09-21) | `R39 Executed`；static 28/28、Chromium 37/37、error gates 0 |

## Documentation Map Update - 2026-09-21（DEV-083 風險分級修訂／RD 本機驗證通過）

使用者核准精簡正式發布流程。現行權威：[ADR-037](../decisions/ADR-037-fixed-test-environment-and-level3-release-gate.md)、[SPEC-083](../specs/SPEC-083-production-release-environment-integrity.md) 的快速 `direct`／保護三 phase 分流；驗收見 [QA-DEV-083](../qa/QA-DEV-083-production-release-environment-integrity.md)，任務狀態見 `dev_task.md` 的 DEV-083 修訂。早期 DEV-083 三 phase 固定要求僅適用保護路徑，歷史 release evidence 不重寫。RD 本機 gate 61/61、edge-key regression、targeted ESLint／Node syntax／whitespace 通過；未執行真實部署。下一步為後續明確發布任務的 canonical／功能驗證，不因本機 PASS 宣稱正式驗證完成。

## Documentation Map Update - 2026-09-18（REL-005 DEV-126～DEV-129 / Production Verified）

DEV-126～DEV-129 已由 source commit `14590740052afd4513ba1797d97f6f5b1e44220d` 的 sealed artifact 啟用至 Firebase canonical live，release `20260918093103-794d79`、artifact tree `dbc59e91558909a51a8ff215e59d6d0dc70341b01545b1bc6c8849cdf0faa03f`；證據集中於 [REL-005](../release/REL-005-DEV-126-129-20260918.md)。

| 權威入口 | 狀態與責任 |
|---|---|
| [DEV-126](dev_task-20261231.md#dev-126okr-表格橫向追視) ～ [DEV-129](dev_task-20261231.md#dev-129okr-定位時補回任務目的與會議紀錄渲染) | `Production Verified`；Goal 列面、深色 header、rowSpan divider、定位內容可見性 |
| [QA-DEV-126](../qa/QA-DEV-126-goal-row-readability.md) ～ [QA-DEV-129](../qa/QA-DEV-129-goal-location-content.md) | local targeted UI 與 production release evidence |
| [REL-005](../release/REL-005-DEV-126-129-20260918.md) | release、45/45 provenance、canonical browser／OAuth smoke、rollback anchor |

正式資料、schema、migration、權限與 persistence 未因本 release 改動。

## Documentation Map Update - 2026-09-18（DEV-129 OKR 定位內容渲染恢復 / Local Implemented）

[DEV-129](dev_task-20261231.md#dev-129okr-定位時補回任務目的與會議紀錄渲染) 修正 Goal 定位 tint 與 rowSpan owner surface 的 selector 優先序，讓任務目的／會議紀錄在定位時維持可見文字與 quick-note，不改 projection、rowSpan、資料或互動契約。

| 權威入口 | 狀態與責任 |
|---|---|
| [DEV-129](dev_task-20261231.md#dev-129okr-定位時補回任務目的與會議紀錄渲染) | `Production Verified`；Goal-only 定位內容可見性 |
| [SPEC-121 amendment](../specs/SPEC-121-goal-hierarchy-comparison-grid.md#dev-129-定位時內容渲染-amendment2026-09-18compatible-additive-correction) | owner content 在 active location scope 下的可見性與底色優先序 |
| [QA-DEV-129](../qa/QA-DEV-129-goal-location-content.md) | description／meeting owner 定位 readback、rowSpan、alerts、build 與 diff check 證據 |

## Documentation Map Update - 2026-09-18（DEV-128 OKR rowSpan 左側分隔線降噪 / Local Implemented）

[DEV-128](dev_task-20261231.md#dev-128okr-rowspan-左側分隔線降噪) 移除 Goal rowSpan owner cell 額外的 2px inset 左側線，沿用 native table 欄位 divider，避免任務目的／會議紀錄合併區塊看起來被加粗框住；列面、sticky header、rowSpan ownership、single X-scroll 與資料／互動契約維持。

| 權威入口 | 狀態與責任 |
|---|---|
| [DEV-128](dev_task-20261231.md#dev-128okr-rowspan-左側分隔線降噪) | `Production Verified`；Goal-only rowSpan divider 降噪 |
| [SPEC-121 amendment](../specs/SPEC-121-goal-hierarchy-comparison-grid.md#dev-128-rowspan-左側分隔線-amendment2026-09-18intentional-replacement) | 不新增粗左線，沿用 native column divider |
| [QA-DEV-128](../qa/QA-DEV-128-goal-rowspan-divider.md) | 719×698 screenshot、computed style、overflow、alerts、build 與 diff check 證據 |

## Documentation Map Update - 2026-09-18（DEV-127 OKR 表格頂部欄深色對比 / Local Implemented）

[DEV-127](dev_task-20261231.md#dev-127okr-表格頂部欄深色對比) 將 Goal 表格欄位標題列改為深色底與白字，讓欄位邊界與資料列斑馬紋形成穩定視覺錨點；保留 sticky header、欄位收合 glyph、固定任務名稱欄、single X-scroll、rowSpan 與既有資料／互動契約。

| 權威入口 | 狀態與責任 |
|---|---|
| [DEV-127](dev_task-20261231.md#dev-127okr-表格頂部欄深色對比) | `Production Verified`；Goal-only header 對比與範圍 |
| [SPEC-121 amendment](../specs/SPEC-121-goal-hierarchy-comparison-grid.md#dev-127-表格頂部欄對比-amendment2026-09-18intentional-replacement) | 深色 header、白字、控制可見性與不變更結構契約 |
| [QA-DEV-127](../qa/QA-DEV-127-goal-header-contrast.md) | 928×698 screenshot、computed style、overflow、alerts、build 與 diff check 證據 |

## Documentation Map Update - 2026-09-18（DEV-126 OKR 表格橫向追視 / Local Implemented）

[DEV-126](dev_task-20261231.md#dev-126okr-表格橫向追視) 將 Goal 表格可捲動 comparison／planning cells 的 idle surface 改為依目前可見列順序交錯的低彩度斑馬紋；固定任務名稱欄依 R19 維持白色，rowSpan 的任務目的／會議紀錄區塊繼承起始所屬任務列面並沿用 native divider，保留既有階層 hover／focus tint、單一 X-scroll 與 planning controls，不新增資料、狀態或 persistence。

| 權威入口 | 狀態與責任 |
|---|---|
| [DEV-126](dev_task-20261231.md#dev-126okr-表格橫向追視) | `Production Verified`；Goal-only 表格列面與驗證邊界 |
| [SPEC-121 amendment](../specs/SPEC-121-goal-hierarchy-comparison-grid.md#dev-126-表格橫向追視-amendment2026-09-18intentional-replacement) | 取代可捲動 comparison／planning cells 的 idle 全白／不做斑馬紋條款；固定 task-name lane 仍依 R19 為白色，保留階層與 rowSpan 契約 |
| [QA-DEV-126](../qa/QA-DEV-126-goal-row-readability.md) | computed-style、fixed-column／rowSpan screenshot、build 與 diff check 證據 |

## Documentation Map Update - 2026-09-18（REL-004 DEV-125 任務目的欄位統整 / Production Verified）

[DEV-125](dev_task-20261231.md#dev-125任務目的欄位統整) 將 legacy「說明／達到目標／來源 WBS」在 Goal 看板與任務明細統一投影為「任務目的」；來源 WBS 與任務標題相同時刪除，不同時移入目的，並保留「歷程紀錄」等非目的備註。讀取採純投影，編輯／儲存才正規化 `detailNotes[0]` 與 `description`；不新增 schema、migration 或自動遠端 bulk mutation。

| 權威入口 | 狀態與責任 |
|---|---|
| [DEV-125](dev_task-20261231.md#dev-125任務目的欄位統整) | `Production Verified`；產品範圍、資料邊界、正式 release 與 rollback anchor |
| [SPEC-125](../specs/SPEC-125-task-purpose-consolidation.md) | 合併規則、唯一資料來源、保存契約與非目標；Production Verified |
| [QA-DEV-125](../qa/QA-DEV-125-task-purpose-consolidation.md) | local 8/8、TypeScript、targeted lint、test build、diff check、candidate／canonical smoke PASS |
| [REL-004](../release/REL-004-DEV-125-20260918.md) | release `20260918014117-658b30`、45/45 provenance、canonical browser／OAuth smoke、rollback anchor |

目前已部署並完成正式 smoke；一次性既有資料整理仍需另行確認全域或指定看板範圍，並以獨立 readback／rollback 證據執行。

## Documentation Map Update - 2026-09-17（REL-003 DEV-123 / Direct Production Verification）

DEV-123 已由 clean source commit `31df112b70f77061d1a69a3570d83c27d74e2be7` 以 `VITE_DEV123_MEETING_TASK_RESOLUTION_ENABLED=true` 建立 sealed artifact 並啟用至 Firebase canonical live，release ID `20260917150720-6533b0`。45/45 artifact provenance、production-bound readiness、credential rotation、canonical browser smoke、OAuth safe-cancel 與正式 bundle feature marker 均通過；terminal evidence 見 [REL-003](../release/REL-003-DEV-123-20260917.md)。

本次正式入口為授權的 verification exposure：fake provider 仍未呼叫外部 transcription，Provider ZDR／真實 API/model/pricing／Files cleanup／95-90 品質 qualification 保持 Pending。完整商用能力仍須走 Provider Qualification 後的 immutable artifact、candidate 與 activation 流程。

## Documentation Map Update - 2026-09-17（REL-002 DEV-122 / Production Verified with Accepted Exceptions）

DEV-122已由clean source commit `5ee11786da4db07b9f125b0e315873dda479d1c9`的sealed artifact啟用至Firebase canonical，release ID `20260917080116-1a5f27`、live release `1789648827546000`、version `59da8efd9cc1e02c`。45/45 provenance、root／OAuth、390×844 quick zero-read、同帳號建立／工作台唯一讀回／canonical DB唯一讀回與完整cleanup均PASS；terminal證據見[REL-002](../release/REL-002-DEV-122-20260917.md)。

本次依release-owner決策保留實機、DEV-096 real-SW最新FAIL及完整B／W／P／效能／獨立QA-QC缺口為accepted residual risks，原始狀態不改寫為PASS。DEV-122終態為`Production Verified with Accepted Exceptions`。

## Documentation Map Update - 2026-09-17（DEV-124 R14 armed child持續父任務定位 / Targeted QA PASS）

[DEV-124](dev_task-20261231.md#dev-124okr-共用看板任務拖拉核心) 已完成R14 armed child持續父任務定位修正，現為
`RD Implementation Complete / 架構已定案 / R14 Targeted QA PASS / QC Pending / NOT RELEASED`。Goal child-entry只在
primary task surface中心70%寬×70%高成立，四邊各15%維持standard ordering；第一個candidate frame立即只定位target row，
1000ms後清除candidate專用屬性並切換child marker／tree，但同一父任務定位持續存在且只保留一列。Board窗口與shared dwell authority不變。Goal shared presenter維持
`KanbanInsertionMarker`的8px dot／6px bar；正式row與fixed preview仍共用`GoalHierarchyGuides`／segment renderer，branch endpoint
直接對齊resulting title edge／marker wrapper left。同一可見兄弟邊界不論命中上一筆下半部或下一筆上半部，皆只呈現
previous-after樣式；第一個子項目前則以可見parent row center為anchor，所有nested standard stem皆只由上往下。
presentation anchor可正規化，但semantic target與canonical commit維持next-before。拖曳浮卡computed scale `0.5`、
R7 active-guide互斥、R6 all-placement geometry及R4 1000ms狀態機均維持。

| 權威入口 | 狀態與責任 |
|---|---|
| [dev_task：DEV-124](dev_task-20261231.md#dev-124okr-共用看板任務拖拉核心) | `驗證中 / RD Implementation Complete / 架構已定案 / R14 Targeted QA PASS / QC Pending`；WP-124-Y～AB已完成。 |
| [SPEC-124](../specs/SPEC-124-shared-desktop-task-drag-host.md) | `R14 Target Authority / RD Implementation Complete / 架構已定案 / NOT RELEASED`；Goal中心70% child-entry與candidate／armed parent location projection。 |
| [ADR-052](../decisions/ADR-052-shared-desktop-task-drag-surface-adapters.md) | `R9 Accepted / Architecture Confirmed / Targeted QA PASS`；shared marker與Goal hierarchy renderer ownership。 |
| [QA-DEV-124](../qa/QA-DEV-124-shared-desktop-task-drag-host.md) | `R14 Executed / Targeted QA PASS / QC Pending`；S38／S39／S40／B51／B52覆蓋70% geometry、起算定位、armed父任務定位持續與1000ms切換。 |
| [SPEC-116](../specs/SPEC-116-goal-mode-adaptive-sparse-reading.md) | intentional replacement amendment維持；Goal native table／rowSpan／content／planning／mobile boundary仍為DEV-124 R4 protected surface。 |
| [SPEC-121](../specs/SPEC-121-goal-hierarchy-comparison-grid.md) | 已加入 compatible amendment；R8～R25 tree geometry、252px frozen task lane、comparison grid、single X-scroll、22.4px compact column track、可收合欄位與帳號偏好為 protected surface。 |
| [SPEC-053](../specs/SPEC-053-task-drag-muscle-memory-consistency.md)／[SPEC-055](../specs/SPEC-055-desktop-task-drag-target-clarity.md)／[SPEC-058](../specs/SPEC-058-desktop-drag-origin-insertion-feedback.md)／[SPEC-068](../specs/SPEC-068-task-title-center-child-drop.md) | 看板 approved desktop drag baseline、落點、origin 與 child intent authority；DEV-124 不得造成其行為回歸。 |

R14未決架構選擇為0。每個有效Goal定位frame顯示一組由正式hierarchy renderer產生的connector與一組shared Kanban marker；
兩者由同一placement descriptor驅動。standard轉armed時只替換geometry；row-layer active guide與content tint在拖曳中為0。
R4 DEV-124 static 27/27、Chromium B01～B04與B30～B41共16案全綠且browser／HTTP error=0，只作re-entry baseline；相容回歸DEV-068 static 101/101／browser 40/40、
DEV-116 static 30/30／browser 42/42、DEV-121 static 25/25／browser 34/34亦全綠（DEV-068完整 log=`output/dev068-full-latest.log`）；
R2／R3 static／browser仍保留為歷史baseline；R5 static 29/29、browser 18/18與protected regressions只作R6 re-entry baseline。
R6 fail-first S30／S31已重現並轉綠；DEV-124 static 31/31、browser 20/20、DEV-068 101/101＋40/40、
DEV-116 30/30＋42/42、DEV-121 25/25＋34/34，TypeScript、lint、build:test與diff check PASS；B45代表截圖人工複查PASS。
R7 fail-first B46實測未修正時拖曳前／拖曳中active guide皆為3；修正後DEV-124 static 32/32、browser 21/21，
拖曳中placement preview=1、active guide=0、中性guide=11、取消後hover active guide恢復為3。DEV-068／116／121與所有build gates再度PASS；
代表截圖為`output/playwright/dev-124-shared-desktop-task-drag-host/B46-dev124-goal-exclusive-tree-preview.png`。
R8 fail-first B47實測preview branch右端388.78px、result右端384.78px且dot／bar各1；修正並統一renderer後DEV-124 static 34/34、browser 22/22，
preview／result皆為`370.39→384.78px`、dot／bar=0。證據：`B47-dev124-goal-final-tree-parity-preview.png`與`B47-dev124-goal-final-tree-parity-result.png`。
R9 fail-first S33證實Goal仍抑制原定位線；恢復`kanban-marker`後static 34/34、browser 22/22，preview／result branch仍皆為
`370.39→384.78px`，dot／bar各1，browser／HTTP error=0；B42與B45代表截圖人工複查PASS。
R10 Spec Impact=`Implementation needs correction`：既有scale 0.5契約未落實，`GoalView`仍為1.02。S35先重現失敗，修正後
static 35/35、Chromium 23/23、browser／HTTP error=0；B48讀回computed scale `0.5`，fixture浮卡由128×38px版面尺寸
渲染為64.36×20.11px（1°旋轉後外接矩形），代表截圖為`B48-dev124-goal-half-size-floating-card.png`。
R11 Spec Impact=`Intentional replacement`：S36先重現after-previous與before-next的stem方向差異；修正後static 36/36、
Chromium 24/24、browser／HTTP error=0。B49兩態的stem、branch與marker rect完全相同，preview anchor皆為前一兄弟；
before-next放開後仍以原next-before semantic target提交，排序讀回為previous=0、moved=1、next=2。代表截圖為
`B49-dev124-equivalent-boundary-after-previous.png`與`B49-dev124-equivalent-boundary-before-next.png`。
R12 fail-first S30／S37重現before-first-child反向stem；修正後static 37/37、Chromium 25/25、browser／HTTP error=0。
B50讀回parent center=`125px`、boundary=`141px`、stem=`125→141px`、marker／preview各1，代表截圖為
`B50-dev124-goal-before-first-child-top-down-preview.png`。B49、B42、B44～B47與Board shared presenter案例均維持PASS。
R13 fail-first S38／S39與B51重現完整child-entry窗口且candidate期間無target定位；修正後static 39/39、Chromium 26/26、
browser／HTTP error=0。B51讀回outer guard candidate=0、中心candidate target=`dev124-root-a`且descendant=null，
1000ms後candidate=0／feedback=`child`；TypeScript、targeted ESLint、`build:test`與diff check PASS，代表截圖為
`B51-dev124-goal-child-candidate-location.png`。
R14 fail-first S40／B52重現armed後父任務定位消失；修正後static 40/40、Chromium 27/27、browser／HTTP error=0。
B52讀回armed target parent=`dev124-root-a`恰1、descendant target=`null`、feedback=`child`；代表截圖為
`B52-dev124-goal-armed-parent-location.png`。armed只清除candidate專用屬性，不建立第二套renderer、timer或commit path。
目前未部署或release，獨立QC與真機／正式持久化仍待後續 gate。
TD-124-01／02與mobile OKR、tracking、Workbench／跨看板future boundary維持不變。

使用思考習慣：#問對問題、#系統描繪、#可驗證性

## Documentation Map Update - 2026-09-15（REL-001 DEV-119～DEV-123 / ACTIVATED）

DEV-119～DEV-123 已部署至正式 Firebase canonical channel，release ID `20260915032709-a1b629`。Migration、Edge Functions、candidate／activation provenance 與 rollback anchor 由 [REL-001 release record](../release/REL-001-DEV-119-123-20260915.md) 統一保存。DEV-123 production entry 仍由 feature gate 關閉，Provider Qualification Pending 的限制未被 release status 掩蓋。

## Documentation Map Update - 2026-09-17（DEV-122 手機零資料載入快速建待辦 / REL-002 Production Verified with Accepted Exceptions）

[dev_task：DEV-122](dev_task-20261231.md#dev-122projed-手機零資料載入快速建待辦)依使用者2026-09-16決策重新開啟。R12固定「安裝ProJED主程式即包含標準快速建待辦shortcut宣告；選用第二個quick圖示仍保留」，並已完成產品實作、local targeted QA-QC、同版 Level 3 HTTPS preview、production-sealed candidate及REL-002 canonical activation；完整發布證據見[REL-002](../release/REL-002-DEV-122-20260917.md)，分層驗證見[PREPRODUCTION-DEV-122-20260917](../release/PREPRODUCTION-DEV-122-20260917.md)，R10以前的preview只作歷史基線。使用者已於2026-09-17接受實機、DEV-096 real-SW及完整B／W／P／獨立QA-QC缺口的本次release殘餘風險；這些case仍保留原始FAIL／Not verified事實。
第二個手機入口固定為 `/quick-task/` raw HTML form + small TypeScript progressive enhancement；title在React、auth、
PWA service或任何業務資料載入前即可編輯。quick entry使用獨立manifest identity、同一root worker、quick navigation
denylist與main／quick共同artifact version；名稱旁直接顯示「語音」，依既定`1A 2A 3B`從游標加入、確認後建立，
並在IndexedDB durable readback後停留成功畫面。

R2改為private immutable create receipt，避免task改名／歸位／刪除後retry重建；RPC只回compact receipt。
voice隨小型controller載入，在tap內同步focus/start；OAuth保留SDK所需參數，outbox在重開時恢復。
raw form防JS未就緒誤submit，quick query明確命中precache；不承諾關App後背景上傳。
R3固定每筆request／claim的owner/token快照，避免切帳號時送錯身分；前往工作台使用一次性root intent開啟既有panel，
沒有board時也能到達；有backlog才提供本機逐筆恢復。同步補齊8次失敗暫停、IDB index與claim期間reload保護。
R4把`capture／claim／install` callback query的cache normalization集中在Workbox唯一設定點，並讓RPC對既有id碰撞與int32 order耗盡回傳穩定錯誤；不新增第二worker、client或queue framework。
R5在同一架構內補上raw form無JS submit guard與IME composition submit guard；R6修正outbox自動重試耗盡後的狀態轉移，讓第8次失敗後前景lease確實被阻擋，明確人工retry才可重置，並固定`Retry-After`不得解除永久暫停；同一輪再補上已登入帳號可看見未綁定 recovery record。R7釐清並修正DEV-097 browser相容回歸：既有驗證器未先展開預設收合側欄，且將會議模式 local IDB recovery safe誤當canonical owner safe；修正後以明確 user-confirmed canonical boundary 完成 recovery，browser gate已PASS並附診斷／PASS artifact，不改DEV-122架構。R8加入`install=1`快速安裝引導與原生`beforeinstallprompt`入口，仍保留名稱欄可立即使用；R9對齊quick create與既有placement的account-unplaced advisory scope，避免混合writer排序鎖分裂；R10修正fallback後舊voice session殘留造成再次點擊無法重試，SM05已覆蓋fallback→retry；40-client mixed-writer-compatible fixture（20 Quick RPC＋20 test-only existing append fixture）已取得40個連續唯一order，但不取代真實placement writer；quick browser以`local-smoke-v2`（SM01～SM15）覆蓋fallback、延遲module、outbox lease／claim／retry cap、安裝引導、iOS加入主畫面指引與零業務HTTP request案例，static/pure提升為22 assertions，新增quick／existing placement共用account-unplaced advisory lock guard；未增加新的state authority，且不把smoke case誤標成B01～B21全數完成。

R12不新增第七個runtime責任點：`public/manifest.webmanifest`是唯一root來源，root `id/start_url/scope='/'`不變，第一筆shortcut URL為`/quick-task/`；quick manifest仍為`id='/quick-task/'`，同一icon metadata校正為實際1024×1024。設定頁在mobile／desktop只用一個區塊說明主程式捷徑與選用第二圖示。root shortcut不傳帳號；同步身分由固定JWT、server `auth.uid()`與receipt owner equality證明，OAuth claim才使用`getUser(snapshot.accessToken)`。平台不實作或延後manifest shortcuts時沿用設定頁CTA與選用quick icon，不宣稱即時更新或自動產生兩個OS圖示。

| 權威入口 | 狀態與唯一責任 |
|---|---|
| [DEV-122](dev_task-20261231.md#dev-122projed-手機零資料載入快速建待辦) | `Production Verified with Accepted Exceptions / REL-002`；狀態、派工、accepted residual risks、production evidence與completion boundary。 |
| [SPEC-122](../specs/SPEC-122-mobile-zero-data-quick-task.md) | current implementation authority；root bundled shortcut、雙identity、exact file surface、entry/build、UI/voice、IDB、RPC/RLS、同帳號、工作台到達、drift與stop conditions。 |
| [ADR-050](../decisions/ADR-050-mobile-quick-task-entry-and-outbox.md) | Accepted Architecture Memory + R12 closure；root shortcut與選用第二identity、manifest發佈／更新、raw HTML MPA、one root SW、account outbox及server-owned idempotency。 |
| [QA-DEV-122](../qa/QA-DEV-122-mobile-zero-data-quick-task.md) | verification authority；S15、B22～B24、W07與受影響回歸已local PASS，Level 3 HTTPS smoke已PASS；實機、DEV-096 real-SW FAIL及完整B/W/P／獨立QA-QC缺口由使用者接受為本次release殘餘風險，原始case狀態不變；第10.4.3節定義production替代結案證據。 |
| [DEV-133](dev_task-20261231.md#dev-133-快速建任務同帳號與自動同步---2026-09-30) | REL-014 同步核心及後續統一 UI 正式發布／驗收 PASS；Git 遠端交付待確認目的地。 |
| [SPEC-133](../specs/SPEC-133-quick-task-shared-identity-sync.md) | Rev 9／架構已定案；共用帳號、各自 SDK Session、owner／claim／receipt 契約及統一狀態 UI 已落實。同步核心與後續 UI 正式驗收 PASS；Git 遠端交付待確認目的地。 |
| [ADR-053](../decisions/ADR-053-quick-task-cross-origin-account-link.md) | Accepted Rev 3；取代跨 App OAuth Server，採第一方使用者 RLS、各 origin Session、owner/context交易及普通登入相容修正。 |
| [QA-DEV-133](../qa/QA-DEV-133-quick-task-shared-identity-sync.md) | Rev 9：原正式同步核心 40/40；後續 UI 本機 SIMULATION 25/25、正式匿名 10/10、雙 origin 各 54/54 PASS。N01～N10 證據分層及人工 PWA recovery 邊界見 QA；Git 遠端交付待確認。 |
| [SPEC-034](../specs/SPEC-034-fast-start-pwa-install-guidance.md) | 一般 ProJED install/update 與 QuickCaptureShell 退役 authority；DEV-122 為 compatible extension。 |
| [SPEC-039](../specs/SPEC-039-task-filter-core-and-workbench-profiles.md) | account-owned 未歸位與完整工作台 authority；quick entry 只新增來源。 |
| [SPEC-115](../specs/SPEC-115-blank-task-creation-contract.md) | blank-task content authority；quick RPC 必須 parity，description absent。 |

REL-002已從核准source建立production sealed artifact與inactive candidate、保留rollback anchor、取得live activation明確授權，並完成canonical production smoke與production-safe同帳號唯一單筆建立readback／cleanup。`level3-smoke`僅作staging證據，正式站使用獨立production artifact。任何未來需要改identity、origin、worker、Vite manifest策略、API、schema、RLS、ownership或增加shortcut detection state的情況仍須回送規劃模型。

Architecture Closure R12：P0／P1 unresolved architecture blocker = 0；WP-122-0B產品與local targeted gates已完成。DEV-041／096／097／115 browser均PASS，DEV-097 real-SW PASS；DEV-096 real-SW最新兩次convergence FAIL保留為accepted residual risk。
R12已修改root／quick manifest metadata、單一設定區塊與直接verifier；S15、B22～B24、W07、DEV-034及既有quick／DB回歸已PASS。本輪已依明確授權完成Level 3、production-sealed inactive candidate、45檔candidate與canonical provenance、quick zero-read smoke及production-safe同帳號唯一單筆建立readback／cleanup；未執行遠端migration或push，live channel已依exact release核准啟用。DEV-122現為`Production Verified with Accepted Exceptions`。
驗證期間branch HEAD由外部流程推進到`5ee11786da4db07b9f125b0e315873dda479d1c9`；R12產品與verifier已在該HEAD，內容hash與local artifacts一致。本輪未執行commit；DEV-122狀態、release證據與verifier修正由本次working tree保存。

使用思考習慣：#第一性原理、#系統描繪、#可驗證性

## Documentation Map Update - 2026-09-15（DEV-123 會議任務辨識與滑鼠停留輔助連結 / Architecture Confirmed / Local Candidate Implemented / NOT RELEASED）

[DEV-123](dev_task-20261231.md#dev-123會議任務辨識與滑鼠停留輔助連結) 已完成產品與架構決策，並依本輪rd-tech-lead要求修訂實作交接；供應商不得保留可回取的會議內容，未取得資格證據前不傳送真實內容。
首版為桌面主持端錄音、會後辨識同看板既有任務、滑鼠輔助、同草稿修正與人工發布；speaker labels後順位。

| 入口 | 唯一責任 |
|---|---|
| [DEV-123](dev_task-20261231.md#dev-123會議任務辨識與滑鼠停留輔助連結) | `RD Implementation Ready / Architecture Confirmed / Local Candidate Implemented / NOT RELEASED`；產品決策、範圍、狀態／派工／future scope |
| [SPEC-123](../specs/SPEC-123-meeting-task-resolution-audio-pointer.md) | 實作契約；來源freeze、pointer API、audio/discussion版本、單unit worker、獨立cleanup／usage、人工CAS與投影ownership |
| [ADR-051](../decisions/ADR-051-projed-owned-meeting-analysis-pipeline.md) | 選擇ProJED durable pipeline及stateless provider的理由、代價與替代方案 |
| [QA-DEV-123](../qa/QA-DEV-123-meeting-task-resolution-audio-pointer.md) | Architecture Confirmed／Local Preflight PASS／Hosted Control API 18/18 PASS／Production Frontend Feature-Gated／Provider Qualification Pending；資格入口、frozen gold、跨層與失敗案例、phase gate |
| [SPEC-109](../specs/SPEC-109-meeting-live-task-change-capture.md)／[SPEC-110](../specs/SPEC-110-unplaced-task-meeting-record-boundary.md) | 保留task activity／canonical owner權威；pointer不是task mutation |
| [SPEC-117](../specs/SPEC-117-cross-mode-meeting-session-continuity.md)／[ADR-049](../decisions/ADR-049-meeting-session-view-independence.md) | 保留同看板六模式meeting session continuity |

下一步：**WP-123-0a 唯讀資格盤點 → browser/media與isolated DB → 0b synthetic probe**。
目前已完成 local candidate：新增八份 DEV-123 additive migration、capture control、5分鐘音訊分段／audio＋pointer IDB outbox、pause/resume clock epoch、canonical pointer evidence、reservation／verify、source-version CAS、signed playback、review 原音回聽、atomic retry／cancel、review/decision API與同草稿面板（含WBS補連／改連）、音訊 manifest timeline 完整性檢查、原子 complete-upload／manual-retry、projection request key 冪等／衝突邊界、fake one-unit worker、worker lease／budget ledger、7日清理與CAS projection；review callback會把已採用任務同步到draft，但最終projection transaction仍從stored accepted decisions補入缺漏link並重驗task scope；stop 凍結 epoch manifest／最後 pointer sequence／source gaps，append/reserve 重驗 identity、timeline、digest、payload 上限與冪等衝突，pointer surface 回收或 audio track ended 則收斂為 recovery；pointer append／control API失敗及reload後無法重建完整manifest均降級為partial，不靜默排入分析；provider與quality gate未PASS不啟用真實會議分析。
已通過 `npx tsc --noEmit`、DEV-123 pure verifier、`npm run verify:dev-123-provider-contract`（fake mode=`PENDING`、`dispatchPerformed=false`、`networkCallPerformed=false`；另以未具資格的 `gemini` mode 驗證 `FAIL_CLOSED`；artifact：`output/qa/dev-123/provider-contract-result.json`）、`npm run verify:dev-123-meeting-task-resolution-db-isolated`、`npx supabase db lint --local`、`npm run build:test`，以及 `npm run verify:dev-123-meeting-task-resolution-browser` 的 B01～B03入口smoke 與 `npm run verify:dev-123-meeting-task-resolution-browser-media` 的 B04～B11 route-mocked browser/media candidate smoke；後者使用 fake MediaRecorder／getUserMedia／Edge route mock，只證明 local UI lifecycle、finalize 與任務連結 decision 邊界，不等同真實 browser/media 或完整 QA。隔離 DB artifact 為 `output/qa/dev-123/db-isolated-result.json`，八份 migration 的 control-plane core、`completeUploadSourceVersionGuard`、`completeUploadTimelineGuard`、`cancelLateWorkerGuard`、`retryAtomicity`、`saveProjectionPrivateAuth`、`publishedProjectionGuard`、`acceptedDecisionProjection`、`projectionRequestIdempotency` 與 `projectionTaskScope` 亦在 task-owned PostgreSQL 完成 readback並清理 runtime；append-pointer 已收斂 tenant／project、live task／milestone／非 archived scope，worker 遇 published/archived record fail closed；worker／purge 已加入獨立排程 secret gate，purge 對 `kind=provider` obligation 已補上 `PROVIDER_CLEANUP_ADAPTER_REQUIRED` fail-closed/retryable marker，不再靜默略過；DEV-106／108／109／110／117 protected static regressions 亦通過。task-owned local Auth／Storage readback已通過 Auth、raw RLS、private bucket/object、service-role與synthetic cleanup；完整真實browser/media、hosted authenticated DB／Storage、provider 0a/0b、QA/QC與release仍待執行。

本輪 B04 media evidence 另覆蓋 recorder `stop()` throw：fake verifier 讀回 server `stop`／`complete-upload`，capture 收斂為 `queued`；這只補強 local recovery contract，不提升 provider、完整 QA/QC 或 release 狀態。
新增 `npm run verify:dev-123-local-preflight` 作為單一 local evidence 入口；它已串接 pure/provider contract、isolated PostgreSQL、task-owned Auth／Storage、含 Edge runtime 的 Control API、schema lint、typecheck、lint/build、protected regressions 與 browser/media candidate checks，artifact 為 `output/qa/dev-123/local-preflight-result.json`，結果 `PASS_WITH_EXTERNAL_GATES_PENDING`。其中同時保留 fake `PENDING` 與未具資格 mode 的 `FAIL_CLOSED` provider artifact。hosted authenticated DB／Storage、provider qualification、完整 QA/QC 與 release 仍維持待執行。
另新增 `npm run verify:dev-123-auth-storage-local`，以 task-owned Supabase full-stack readback Auth、raw table RLS、private bucket/object 與 service-role boundary；artifact 為 `output/qa/dev-123/auth-storage-local-result.json`，不替代 hosted authenticated gate。
另新增 `npm run verify:dev-123-control-api-local`，以含 Edge runtime 的 task-owned full-stack readback missing／invalid auth、cross-project deny、control API、pointer/audio signed upload／verify、complete replay、manual retry atomic／same-key idempotency／conflict no-orphan、fake worker ready／transcript／budget settlement、purge secret／expired audio cleanup、playback／cancel 與 service-role raw boundary；artifact 為 `output/qa/dev-123/control-api-local-result.json`。verifier 對 token／signed URL 做遞迴 evidence redaction，retry RPC 的 enum boundary 已固定 text cast；不替代 hosted authenticated gate。
另新增 `npm run verify:dev-123-hosted-readiness` 作為 read-only hosted readiness probe，檢查 remote migration history、Edge function presence、linked schema lint 與 DEV-123 table／private schema readback；artifact 為 `output/qa/dev-123/hosted-readiness-result.json`。目前結果維持 `PENDING`：remote 尚缺 9 份 DEV-122／DEV-123 migration 與 3 個 DEV-123 Edge function；probe 不會部署或寫入遠端。
Hosted gate 仍需另證 `private` schema exposure 與 service-role-only table／RPC grants，並重跑 control API／Storage readback。
Pure contract 亦檢查 `auth.getUser()` actor boundary、raw/private table service-role-only grants 與 private audio bucket；這是 static safety evidence，不替代 authenticated runtime。
WP-123-0a 的官方能力 readback 亦已更新：`gemini-3.5-transcribe` 的 word timestamps 與 timestamp／diarization 時 30 分鐘上限支持現行 5 分鐘分段；project ZDR、實際設定與 Files delete readback 仍待資格證據。

使用思考習慣：#系統描繪、#限制條件
## Documentation Map Update - 2026-09-21（DEV-121 OKR 父子任務樹狀對照與群組範圍 / R38 Implemented / Targeted QA PASS / QC Ready / NOT RELEASED）

DEV-121 回應 OKR 表格難以辨識父子歸屬、子樹終點與橫向資料列的差距。設計方向將看板模式的父層錨點、
L3+ inset rail、縮排與群組邊界轉譯為扁平樹狀對照表；任務名稱、樹線與展開控制維持在資料表格左側
frozen first column，右側欄位保留單一 native table／single X-scroll owner。

使用者明確拒絕取消跨任務合併儲存格；因此 description／meeting native `rowSpan`、內容所有權、
展開／收合與欄內捲動維持。個別任務 hover／focus 的 connector 閱讀導引只連接任務名稱與 planning
欄位；只有目前任務本身是 rowSpan owner 時套用 active tint，若目前任務落在 ancestor 的 covered 範圍，owner 維持群組底色，
避免把父層內容誤標為目前任務內容。游標／焦點進入 description／meeting owner cell 時，則以該 cell 的 `ownerTaskId`
  反向定位固定任務欄的真實 owner，沿用同一 active scope，不新增 selection 或第二事件流。可捲動的任務目的／會議紀錄／planning
  欄位顯示完整 cell grid；任務名稱固定欄維持無資料列格線，root boundary 只落在可捲動區。有子任務的展開／收合控制整併為
  own-lane 圓形 node toggle，原獨立 chevron 不再顯示。除固定任務名稱欄外，所有可見欄位表頭共用可存取的原生收合鈕：一般欄位收合後保留 22.4px 控制軌，任務名稱固定欄永遠維持 252px 且沒有欄位收合鈕；收合 key 以帳號 uid 保存。R24 將欄位控制收斂為 expanded 24px hit／focus target、18px 低對比視覺框與 11px 單一旋轉箭頭，R25 再將 collapsed 控制縮為 20px／16px，並鎖定 table 總寬避免多欄同時收合時被拉寬，collapsed 才使用柔和 primary tint。空白開始／結束日期不再額外渲染 `—`；owner／status／start／end／duration expanded 欄寬調整為 144／72／112／112／84px，表頭標題完整呈現，不改變 collapsed track 或 fixed task lane。R27 移除結束日期欄重複的工期鎖定 `L` 標記，保留工期約束與必要的依賴 Link 提示。
  定位 task 的上游 `incoming-vertical`／`incoming-branch`
  維持 1px 中性線，只強調 own child stem 與後代 lineage，避免多餘的粗藍線段搶走焦點。樹狀線每層 X 軸間隔由 8px
  增加 30% 為 10.4px，node、rail 與標題起點共用同一間隔 token；incoming branch 同步為 14.4px 以維持無斷點接合。R28 讓會議紀錄維持內部 Y 捲軸，視窗向下對齊 20px 文字行高，部分可視 quick-note row 整列暫隱藏，避免露出裁切字元。R29 保留父任務 surface tint；R30 補回可見子任務內容定位渲染；R31 的子任務淡色填色由 R33 取代，R32 marker 方案再由 R33 改為另一組淡藍色 surface tint，R34 恢復任務標題原樣式，R35 將子任務／後代定位色固定為 `#D1E9E9`，R36 再調淡為 `#E3F3F3`，R37 再調淡兩階為 `#EDF8F8`，R38 將樹狀線與節點改為低對比中性灰階。

| 權威入口 | 狀態與唯一責任 |
|---|---|
| [dev_task：DEV-121](dev_task-20261231.md#dev-121okr-父子任務樹狀對照與群組範圍) | `R38 RD Implementation Complete / Targeted QA PASS / QC Ready / NOT RELEASED`；實作範圍、架構 closure、證據與 release boundary。 |
| [SPEC-121](../specs/SPEC-121-goal-hierarchy-comparison-grid.md) | `R38 / RD Implementation Complete`；現行 solution authority。R8 保留 compact owned connector，R9～R14 完成線條、定位、rowSpan 與 grid scope，R15 將 disclosure 整併為 own-lane node toggle，R16 抑制 active task 的 self upstream vertical／branch，R17 將 Goal X 間隔調為 10.4px，R18～R19 統一 task-name surface，R20 使用柔和定位色，R21 增加任務目的欄收合／還原控制，R22 統一可收合欄位與帳號偏好保存，R23 移除任務名稱欄收合鈕並維持 252px fixed lane，R24 精簡 toggle 視覺與狀態回饋，R25 將 collapsed track 縮為 22.4px 並採 20px／16px compact control，R26 移除空白日期額外 `—` 並調整規劃欄寬以容納標題與內容，R27 移除結束日期欄重複的工期鎖定 `L` 標記，R28 保留會議紀錄內部捲軸並隱藏部分可視的 quick-note row，R29 保留 parent surface tint，R30 補回子任務內容定位，R31 由 R32 取代，R32 marker 方案由 R33 取代，R33 改用 descendant 淡藍色 surface tint，R34 恢復任務標題原樣式，R35 將 descendant tint 固定為 `#D1E9E9`，R36 再調淡為 `#E3F3F3`，R37 再調淡為 `#EDF8F8`，R38 將樹狀線與節點改為低對比中性灰階；無裝飾 endpoint。 |
| [QA-DEV-121](../qa/QA-DEV-121-goal-hierarchy-comparison-grid.md) | `R38 Executed / Targeted QA PASS / QC Ready`；controlled fixture、S／B／V／A／G cases、實際 commands 與 artifact。 |
| [SPEC-116](../specs/SPEC-116-goal-mode-adaptive-sparse-reading.md) | Preserved authority；shared hierarchy、native table／rowSpan、DnD／menu、mobile negative 與 accessibility；DEV-121 R5／R14／R17～R29 只調整 Goal 的 task-name lane、scrollable comparison grid、10.4px tree spacing、task-name surface、兩色定位藍、可收合欄位、compact toggle、account preference、內容適配寬度／日期空值、鎖定提示與會議文字不裁切視覺契約。 |
| [SPEC-119](../specs/SPEC-119-goal-cell-direct-edit-and-content-fit.md) | Preserved authority；content editor/session、rowSpan ownership、展開／收合、Y-scroll 與 PWA。 |
| [SPEC-120](../specs/SPEC-120-goal-planning-minimal-density.md) | Preserved authority；252px frozen task-name、single X-scroll、quiet controls 與 row density。 |

Architecture Closure R2 定案為：現有 `buildHierarchicalTaskItems` 分別產生實際 collapse 與 fully-expanded
eligible rows，新 Goal-only pure projector 輸出 parent、visible child、ancestor path、帶 owner 的 rails、last sibling 與 descendant count；
GoalView 在同一 native table 疊加 presentation。shared builder／row component、sparse projection、content session、
store／schema／API／permission／persistence 均不變。connector reading guide 只連接 task＋planning cells；
若目前任務本身是 shared `rowSpan` owner，該真實 owner cell 套用 active tint；若目前任務是 covered descendant，ancestor owner 維持 group surface，
不複製、改寫或誤標內容。任務名稱與每個一列一任務欄位都以 rendered row task id 定位；description／meeting owner cell 則以 `ownerTaskId` 反向定位。

Tech Lead R2 已刪除 projector 中重複的 taskId／level／root start-end，root boundary 與 planning selector
直接重用 rendered row facts及既有 hooks；R8 的 hover／focus scope 與 R13 的 content owner reverse location
只用 Goal-local ephemeral state，不進 selection／store／persistence 或額外 shared abstraction。

P0／P1 未決策為 0。WP-121-A～E 的 R8 correction、R9 soft connector addendum、R10 active self lineage addendum、R11 active contrast addendum、R12 rowSpan ownership contrast correction、R13 reverse content location addendum、R14 scrollable gridline scope addendum、R15 interactive tree node toggle、R16 active self upstream vertical suppression、R17 tree X-axis spacing、R18 neutral task-name surface、R19 uniform task-name surface、R20 soft located task-name tint、R21 description column collapse、R22 all-column collapse preference、R23 fixed task-name lane closure、R24 compact column toggle visual closure、R25 compact collapsed width closure、R26 date placeholder and content-fit width closure、R27 remove duration-lock marker closure 與 R28 meeting history scroll clipping closure 已完成；DEV-121 static 28/28、browser 37/37（含 B13～B18、V20），DEV-116／119／120
相容 static／browser regressions 全部 PASS，TypeScript／targeted ESLint／test build／diff check 全部 PASS。未 commit／push／deploy／release；
正式資料、原生 browser UI zoom 與獨立 release gate 仍保留。

R4～R6 evidence 保留為歷史紀錄。R7 依使用者確認重開：保留有線樹狀表格，以 relation owner、同列端點、
最後 sibling 中止及 root group 隔離重新建立線段語意，並將 disclosure 移到任務欄右側獨立操作槽。
R8 接續把 Goal depth 壓到 8px、branch 壓到 12px並移除端點；R15 再把 disclosure 整併為 own-lane node toggle；R17 將 Goal X 間隔調為 10.4px；
仍維持同一 native table、rowSpan、252px frozen first column、task-name lane 無資料列橫線與單一 X-scroll owner；R14 恢復 scrollable comparison grid。

使用思考習慣：#設計思考、#差距分析、#系統描繪、#限制條件、#可驗證性

## Documentation Map Update - 2026-09-14（DEV-120 OKR 規劃欄極簡高密度介面 / Implemented / QA-QC PASS / NOT RELEASED）

DEV-120 依使用者附圖與補充決策，將 OKR planning cluster 定案為 mounted quiet controls：既有控制始終掛載，正常狀態只顯示
負責人、狀態、日期與工期值，移除常駐 input frame、status pill、calendar/unlock icon、planning 內部垂直格線、
table 外框與深色 header。五欄基準寬度由 580px 降為 428px；資料表格內的任務名稱固定為左側 frozen
first column，其他欄位留在同一 native table，使用唯一 X 軸捲軸移動檢視。此處不是 app sidebar、
viewport-fixed panel 或 split table。

| 權威入口 | 狀態與唯一責任 |
|---|---|
| [dev_task：DEV-120](dev_task-20261231.md#dev-120okr-規劃欄極簡高密度介面) | Implemented／Targeted QA-QC PASS／NOT RELEASED；狀態、執行邊界、證據與交付判定。 |
| [SPEC-120](../specs/SPEC-120-goal-planning-minimal-density.md) | Implemented／Targeted QA-QC PASS／架構已定案；frozen column、single X-scroll、visual/interaction、surface、WP/AC與stop conditions。 |
| [QA-DEV-120](../qa/QA-DEV-120-goal-planning-minimal-density.md) | Executed／QA-QC PASS／NOT RELEASED；fixture、FMEA、19-case browser evidence 與 release residual。 |
| [SPEC-116](../specs/SPEC-116-goal-mode-adaptive-sparse-reading.md) | Preserved authority；完整格線、深色header、原planning widths為DEV-120 intentional replacement；其他Goal契約不變。 |
| [SPEC-119](../specs/SPEC-119-goal-cell-direct-edit-and-content-fit.md) | Preserved authority；content cell editor/session、scroll/expand、PWA與全域3px scrollbar不由DEV-120接管。 |

Architecture Closure Review R2：branch `持續優化3`、HEAD `e335eaa07c14313afb5a27607a2c009ace3bcbc3`、
current dirty tree；現有 GoalView native table／sticky-left 與 mounted native controls 已依定案完成演進，未新增
transient planning state、formatter、presenter 或 session owner，也未改 projection、store、schema/API、permission、
state machine、persistence 或 provider。P0／P1 blockers=0；DEV-120 static 13/13、browser 19/19（含 owner／viewer、
validation 保值、empty-date focus、lock／due signal、portal 與 2x 視覺 zoom），並完成
DEV-116／119／048 受影響回歸與 build quality。完整 persistence／dependency failure injection、原生瀏覽器 UI zoom、正式環境與
release 仍是獨立 gate；額外 DEV-048 collaborator-filter browser smoke 的 fixture boot timeout 保留為非本 DEV residual，
該案例需另案釐清 fixture／入口等待問題。

使用思考習慣：#系統描繪、#限制條件、#可驗證性

## Documentation Map Update - 2026-09-14（DEV-119 R10 全系統共用捲軸基底 / Targeted QA-QC PASS / NOT RELEASED）

DEV-119：A 就地編輯目的；B 展開全文／收合恢復 Y 軸捲動。R10 依使用者明確要求，將 3px、透明軌道、低對比滑塊與無箭頭提升為全系統原生 scroll owner 的低 specificity CSS 基底，移除重複 per-surface class；`.no-scrollbar` 與甘特圖 12px 直接拖曳維持語意例外，不新增 React wrapper／DOM 容器。R7 在 R6 編輯狀態辨識、R5 行距與 R4 收合命中修正上，將 editing state
精簡為單一 cell frame＋淡白 editor surface，並以同一 Lexical cell variant、唯一跨 view session、native table／rowSpan 與既有 PWA owner 收斂；不增加常駐裝飾 UI。

| 權威入口 | 狀態與唯一責任 |
|---|---|
| [dev_task：DEV-119](dev_task-20261231.md#dev-119okr-內容儲存格直接編輯與自動展開收合) | Implemented／Targeted QA-QC PASS／NOT RELEASED；狀態、進度與交付邊界。 |
| [SPEC-119](../specs/SPEC-119-goal-cell-direct-edit-and-content-fit.md) | R10 實作收斂；UX、資料／生命週期、共用捲軸基底與例外、surface、WP/AC、candidate hashes。 |
| [QA-DEV-119](../qa/QA-DEV-119-goal-cell-direct-edit-and-content-fit.md) | Executed／Targeted QA-QC PASS／NOT RELEASED；案例、命令、證據與剩餘 release gate。 |
| [SPEC-066](../specs/SPEC-066-task-note-semantic-rich-text.md)、[SPEC-116](../specs/SPEC-116-goal-mode-adaptive-sparse-reading.md) | 保留原權威；明列 DEV-119 的 cell variant／inline edit／scroll-fit 局部 target 修訂。 |

最小架構為同一 Lexical cell variant＋既有 pure rich-note utilities＋Goal-local presentation，
未完成 draft/save 由同帳號 AppContent 的唯一暫存 session 持有。task persistence、DEV-109 capture 與
DEV-108 人工 quick notes 分清責任；PWA 沿用既有 owner，不新增業務 store／schema／API。

R10 已同步產品與驗證器；DEV-119 static 18/18、browser 17/17（含 Goal／Workbench 3px、Gantt 12px 例外 computed-style、cell editor 行距、單一 editing frame 與捲軸／編輯中截圖），DEV-066／108／109／114／116／097 直接回歸與
TypeScript／build 均通過。這是本機 targeted QA/QC PASS，未宣稱完整 failure injection 或正式 release gate，
亦未 commit/push/deploy/release。

## Documentation Map Update - 2026-09-11（DEV-118 任務篩選器正向包含邏輯與跨介面共用架構 / Local Candidate QA-QC PASS / NOT RELEASED）

唯一心智模型為「未選不限、選取即包含；同組 OR、跨組 AND」。Architecture Closure與Tech Lead
文件複核、WP-118-A～F本機實作與candidate驗證均已完成；正式DB／Edge／release仍未執行。

| 權威入口 | 狀態 | 唯一責任 |
|---|---|---|
| `ai-doc/dev_task.md#dev-118任務篩選器正向包含邏輯與跨介面共用架構` | `Local Candidate QA-QC PASS / NOT RELEASED` | 任務範圍、WP-118-A～F、handoff、stop與release boundary。 |
| `ai-doc/specs/SPEC-039-task-filter-core-and-workbench-profiles.md` | `Local Candidate QA-QC PASS / NOT RELEASED` | v5 query、browser compiler、projection、Board／Workbench persistence與shared UI核心。 |
| `ai-doc/specs/SPEC-045-calendar-subscription-filter-builder-preview.md` | `v4 Local Candidate QA-QC PASS / NOT RELEASED` | Calendar snapshot、permission、strict DB validator、Edge adapter與preview／feed。 |
| `ai-doc/qa/QA-DEV-118-task-filter-positive-inclusion-and-shared-controls.md` | `Executed / Local Candidate PASS / Release Gate Pending` | fixture、FMEA、case IDs、exact commands、evidence與Pass／Fail／Stop。 |
| `ai-doc/specs/SPEC-062-simplified-task-status-and-derived-overdue.md` | `Preserved Authority` | manual status與`isTaskOverdue()`；不承接DEV-118 implementation細節。 |
| `src/components/ui/TaskConditionFilterControls.tsx` | `Implemented / shared controlled filter section` | Board／Workbench／Calendar preview共用full-value query control；不改檔名、不另建compatibility component。 |

核心與Calendar外部邊界分成browser compiler及Deno Edge adapter，兩者共用一份conformance
fixture；三個UI surface仍各自擁有state、shell、permission與persistence。文件複核已移除純命名
component／style搬移、重複command lists與未量測的100ms門檻；效能改採WP-118-A凍結v4 baseline的相對非退化gate。

正式DB migration、Edge／app deploy、live `.ics`與production smoke仍需獨立release指令；本輪未commit／push／deploy／release。

使用思考習慣：#系統描繪、#限制條件、#可驗證性

## Documentation Map Update - 2026-09-11（DEV-116 OKR全量會議紀錄、共用補記列與Y軸捲動 amendment / Implemented / Targeted QA-QC PASS / NOT RELEASED）

使用者最新決策有意取代Goal的details-only／no-DnD邊界：桌機OKR需具備清單既有的拖曳、標籤與
多欄planning編輯能力；進度條／百分比只保留清單模式。使用者明確表示標籤與欄位編輯不必抽成跨模式共用元件。兩模式只共用
layout-neutral階層縮排／disclosure primitive；List保留recursive Grid，Goal保留flat semantic Table與rowSpan。
OKR任務名稱區的right-click／`Shift+F10`則與Board共用同一profile、`GlobalContextMenu`／`TaskActionMenu`、
catalog／guards／commands；兩者不共用整列layout，也不新增第二套menu。Goal task write只可由editor／DnD或使用者
明確執行的既有menu command產生，record／task-link write維持0；mobile goal與tracking placement仍排除。
既有goal meeting continuity、資料、API、permission、schema、snapshot與capture aggregate不變。OKR負責人欄移除裝飾性
`Users` trigger icon，但文字、下拉、鍵盤／aria保留；清單模式維持原icon，共用`TaskAssignmentPicker`以`showIcon`控制。
任務目的／會議紀錄 owner `td` 各保留一層必要 `data-goal-content-scroll` 容器承擔Y軸捲動，保留 rowSpan／換行／格線與 table 語意；空白／covered cell不建立容器。
會議欄改為 exact workspace × board scope 內的全部有效、未封存 DEV-108 人工補記，依 occurredAt、recordId、entryId 穩定排序；不再只取最新一筆。
Goal 與 Task Details 共用無狀態 `MeetingQuickNoteRows` 呈現日期＋內容列；Task Details 備註欄與會議歷程共用
`TaskNoteContentSurface` 視覺元件，Y軸邊界、展開與新增入口仍由各自 surface 擁有。

| 文件／權威 | 現行狀態 | DEV-116 關聯與邊界 |
|---|---|---|
| `ai-doc/dev_task.md#dev-116全層級目標模式與自適應留白閱讀` | `Interaction amendment implemented / Targeted QA-QC PASS / NOT RELEASED` | WP-116-G／H、component／menu boundary、驗收與release boundary。 |
| `ai-doc/specs/SPEC-116-goal-mode-adaptive-sparse-reading.md` | `Target Authority / Implemented / Targeted QA-QC PASS` | pure projector、exact-scope records、shared hierarchy primitive、Goal-owned controls／DnD、Board-shared menu contract。 |
| `ai-doc/qa/QA-DEV-116-goal-mode-adaptive-sparse-reading.md` | `Executed / Targeted QA PASS` | P01～P28、browser 40-case（含兩筆 meeting records／六筆補記與欄內Y軸捲動）、canonical readback、shared context menu、sticky dark header與visual evidence。 |
| `ai-doc/qc/QC-DEV-116-goal-mode-adaptive-sparse-reading.md` | `Interaction candidate / Targeted QC PASS` | 最新candidate事實核對、mutation counters、回歸與release boundary。 |
| `ADR-049`、`SPEC-117`、`QA-DEV-117` | `Intentional replacement / Six-view contract` | goal加入meeting continuity allowlist；start／recovery保留goal，live options可用。 |

Evidence：`output/playwright/dev-116-goal-mode/static-result.json`為28/28 PASS，`result.json`為40/40 PASS；
V19證明Goal不呈現進度條／百分比但保留planning controls，B12～B14證明List保留progress indicator並可讀回canonical task；
V20 的歷史 R6 evidence 量得 List／Goal 階層6px step；SPEC-121 R8 將 Goal 局部定為8px compact owned-tree step／32px row，List維持6px／20px，V21保存desktop drag結果，
V22保存OKR沿用全域Board task menu的右鍵畫面；V23／V24保存252px任務名稱欄、固定深色表頭、各欄直接標題、捲動後畫面與表頭／資料列左右邊界對齊幾何證據；V25驗證兩筆 meeting records 的六筆補記全部保留，owner cell 以 bounded Y-scroll 顯示。
本輪重用既有 local-test runtime `localhost:4000`，未 commit／push／deploy／release；1024／200% zoom、viewer permission、
500-row performance、實機 mobile、production／remote provider matrix仍屬後續 gate。

## Documentation Map Update - 2026-09-10（DEV-117 會議紀錄六模式不中斷 / RD Tech Lead Review PASS / Architecture Confirmed / Implemented / Targeted QA-QC PASS / NOT RELEASED）

Spec Impact：`Intentional replacement + compatible exception`。使用者要求 live meeting 可在同一 active board 的
Board／List／Mindmap／Gantt／Calendar／Goal 間切換而不中斷。ADR-049 已把 meeting session authority 與 view projection
解耦；已完成的DEV-117 candidate把policy收斂為`useRecordStore`私有predicate。DEV-116 Architecture Closure Review
R2確認goal導入後雖增加recovery與live option consumer，classification仍是meeting lifecycle責任，不因consumer數量
另建module；store保留private readonly set並export pure predicate給MainLayout。最新需求把goal加入同一authority；
既有五模式DEV-117 Targeted QC PASS事實不回寫；六模式candidate已由新revision驗證，也不新增第二套meeting context。
SPEC-117 取代 SPEC-005 fixed-board、SPEC-106 continuity-view-as-exit 與 SPEC-109 view-close-segment 的局部契約。
DEV-105 reservation、mobile meeting-negative、跨 board／workspace safety、資料／API／權限均不變。
DEV-116 OKR模式已完成interaction amendment／targeted QA-QC，並依最新需求納入六 view allowlist；從 goal 開始
meeting、live switch與recovery均維持goal。

| 文件／權威 | 狀態 | DEV-117 關聯與邊界 |
|---|---|---|
| `ai-doc/dev_task.md` | `DEV-117 完成 / Implemented / Targeted QC PASS / NOT RELEASED` | Current phase、implementation boundary、acceptance、evidence 與 stop conditions；未執行 release。 |
| `ai-doc/decisions/ADR-049-meeting-session-view-independence.md` | `Accepted / DEV-117 Implemented / DEV-116 compatibility Implemented / Targeted QC PASS` | `useRecordStore`擁有session與classification；DEV-116只匯出predicate給MainLayout，allowlist仍private；不新增第二套context。 |
| `ai-doc/specs/SPEC-117-cross-mode-meeting-session-continuity.md` | `Target Authority / Six-view intentional replacement` | 六 view allowlist、state invariant、UI entry、file surface、順序與相容例外。 |
| `ai-doc/qa/QA-DEV-117-cross-mode-meeting-session-continuity.md` | `Six-view targeted QA-QC PASS` | 正常入口、六模式 sequence、state probe、FMEA、1440／1024／200%／390、visible-error與runtime provenance。 |
| `ai-doc/specs/SPEC-005-meeting-board-primary-workflow.md` | `Amended by DEV-117` | Board 不再是 live meeting runtime lock；其餘右側速記與 task tag 歷史契約保留。 |
| `ai-doc/specs/SPEC-106-meeting-safe-draft-lifecycle.md` | `Amended by DEV-117` | continuity view switch 不再是 exit；真正 exit、board／workspace／system navigation safety 保留。 |
| `ai-doc/specs/SPEC-109-meeting-live-task-change-capture.md` | `Amended by DEV-117` | 同 board view switch 維持同一 segment；capture allowlist、exactly-once 與 persistence-confirmed truth 保留。 |

Architecture Closure Review：branch `持續優化3`、HEAD `fea16712f2ff4093984f06336da2e045a8d9f696`；
P0／P1 architecture blockers=0；`AC-117-*`、system navigation evidence boundary與風險式QA已收斂，
DEV-117已完成Targeted QC但未release。工作樹另有DEV-042／116等user-owned dirty changes；本次DEV-116
interaction amendment完成產品與文件更新，並重新執行DEV-117 static 21/21與browser 8/8，未覆寫其產品權威。

使用思考習慣：#系統描繪、#限制條件、#可驗證性

## Documentation Map Update - 2026-09-10（DEV-116 全層級目標模式 architecture plan；已由上方 implementation update supersede）

DEV-116 已完成 actual repo Architecture Closure Review，將使用者確認的 OKR 閱讀需求收斂為可實作交付點：
在既有「視角」加入目標模式，所有任務層級
均可直接顯示自己的任務說明與近期會議紀錄；空白內容不顯示 placeholder、不保留列高，父層內容可在
同分支連續空白範圍內視覺跨列。跨列只屬 presentation，不建立資料繼承、複製或新的編輯限制；列內
「＋說明／＋紀錄」已明確排除，編輯沿用既有 Task Details。

Human decisions：第一版不開放手機目標模式，維持 mobile board-only navigation；目標模式主畫面只投影
DEV-108 近期且具 provenance 的人工會議補記。所有其他 task-linked records 降為按需查閱的次要資訊層，
由既有紀錄庫承接；第一版不新增完整聚合畫面，也不恢復已退場的 Task Details 歷史面板。

Current phase contract：只呈現 active board canonical primary placements；每任務最多投影最新一筆 persisted、
non-archived、具 DEV-108 provenance 的人工補記，資料由 board-level records 一次載入後建立索引，禁止逐列
`listByNode`／N+1。任務說明與會議欄獨立自動隱藏，父層內容只做 pure visual span；第一版排除 tracking
references、手機與 live meeting continuity。

Architecture closure：沿用 DEV-039 task filter／hierarchy與 DEV-070 interaction kernel；新增純 sparse projector、
DEV-108 batch latest-by-task index、details-only `goal.row` profile與 semantic table presenter。現行 App record loader
缺少 exact loaded scope／stale request guard，定案以單一discriminated `RecordListLoadState`取代泛用loading，並將
list load error與editor/action error分責，避免scope切換顯示舊會議資訊或把error誤當成功。DEV-117 allowlist仍由
record store擁有，只匯出pure predicate給MainLayout；當時goal為meeting-negative，此點已被頁首latest update取代。
資料、API、permission、schema、migration均不變。

Spec Impact：`Intentional scoped replacement + compatible extension / product code not changed`。新目標模式只在
自己的主畫面直接顯示內容，不改 DEV-111／114 在既有模式的 hover 歷史契約；預期相容 DEV-108 meeting
quick-note provenance、DEV-115 absent description、DEV-039 scope/filter 與 DEV-070 mode interaction boundary。

| 文件／權威 | 狀態 | DEV-116 關聯與邊界 |
|---|---|---|
| `ai-doc/dev_task.md#dev-116全層級目標模式與自適應留白閱讀` | `historical plan: RD Implementation Ready / 架構已定案 / NOT IMPLEMENTED` | 當時的交付索引、scope、逐檔surface、WP與stop conditions；現行狀態以上方 update 為準。 |
| `ai-doc/specs/SPEC-116-goal-mode-adaptive-sparse-reading.md` | `historical plan: Target Authority / RD Tech Lead R2 PASS / NOT IMPLEMENTED` | 當時的 authority與pure I/O；現行 implemented contract 以上方文件狀態為準。 |
| `ai-doc/qa/QA-DEV-116-goal-mode-adaptive-sparse-reading.md` | `historical plan: Plan Ready / NOT EXECUTED` | 當時的 FMEA、fixture、cases與commands；執行結果已追加於同一文件末段。 |
| `SPEC-111`、`SPEC-114` | `Implemented baseline / scoped exception pending` | 既有模式 hover 不變；新目標模式直接顯示相同說明時不得再疊加重複 hover。 |
| `SPEC-108` | `Implemented baseline / latest-one projection contract` | 第一版主畫面只讀最新一筆 persisted、non-archived 且具 provenance 的人工會議補記；Task Details 的 latest-3／include-archived 契約不變。其他 task-linked records 由既有紀錄庫按需查閱。 |
| `SPEC-115` | `Implemented baseline` | description absent 是合法空白；不得用 title、placeholder 或預設文案填補。 |
| `SPEC-039`、`SPEC-070` | `Compatibility boundary` | 沿用現行看板／工作區／filter scope、ModeSwitcher 與 interaction guard；桌機新增入口，手機維持 board-only 且不得出現目標模式。 |
| `DEV-095` | `Compatibility boundary / current phase excluded` | tracking references 不進入第一版目標模式；既有模式仍照常呈現，不更動 placement 資料。 |
| `ADR-049`、`SPEC-117`、`QA-DEV-117` | `Historical plan / superseded by page-top update` | 當時goal不加入continuity；此negative邊界已被現行六模式contract取代。 |

Execution boundary（historical plan）：DEV-116 當時已達 `RD Implementation Ready / 架構已定案 / P0-P1 blockers=0`；
現行 implementation、QA-QC與release boundary以上方 update及DEV-116 closure為準。手機、tracking parity與
新的任務導向完整 task-linked records 聚合畫面仍維持 `Future Phase Captured / Not Requested`；goal meeting
continuity已由本頁最上方latest update納入現行六模式契約。

Architecture Closure Review：branch `持續優化3`、HEAD `a7510fcbb1f8793fe8ea3cb2a37a7b07f4371286`，
並以當前 dirty tree 為review基線；MainLayout、Sidebar、TaskDetails、RecordStore、package與DEV-117 artifacts有
user-owned重疊，RD必須逐檔小patch保留。R2已收斂policy ownership、record-list state、sparse input與風險式
regression集合；P0／P1 unresolved architecture blockers=0，QA/QC仍未執行。

使用思考習慣：#系統描繪、#限制條件、#可驗證性

## Documentation Map Update - 2026-09-10（DEV-042 Topbar 看板切換器整合 / Local QA-QC PASS / NOT RELEASED）

Spec Impact：`Intentional replacement / DEV-030 rename safety retained`。使用者要求把 topbar 選單與目前看板名稱整合成單一 Sidebar 切換器，並放在顯示 `All` 的全域任務平台入口左側；看板名稱新增的是導航行為，不恢復直接改名或任何 metadata 寫入。

| 文件／程式權威 | 狀態 | 現行邊界 |
|---|---|---|
| `ai-doc/specs/SPEC-042-mobile-left-sidebar-offcanvas-collapse.md` | `Topbar addendum Local QA-QC PASS / NOT RELEASED` | 單一 switcher、順序、ARIA、窄版截斷與共用 Sidebar 契約。 |
| `src/components/MainLayout.tsx`、`Sidebar.tsx`、`src/index.css` | `Implemented / Verified` | menu icon＋active board title 合併；全域任務平台入口顯示 `All`；Sidebar id／expanded state；不改 IA、資料或權限。 |
| DEV-042／DEV-030 static + browser verifiers | `Targeted PASS` | 22/22、8/8、11/11、rename browser；390／320／1440 rendered evidence。 |
| `ai-doc/qa/QA-DEV-042-mobile-left-sidebar-offcanvas-collapse.md`、`ai-doc/qc/QC-DEV-042-mobile-left-sidebar-offcanvas-collapse.md` | `Executed / Local PASS` | 幾何順序、文字區 toggle、鍵盤、窄版 overflow 與 visible-error gate。 |

Execution boundary：本輪只完成本機 UI、測試與文件 convergence；未變更 workspace／board 資料、權限、schema、migration，未 push、deploy 或 release。DEV-031 額外全頁 browser gate 的既有備註列 3px 對齊失敗已保留在 QC，不冒稱為本次通過。

使用思考習慣：#使用者視角、#差距分析、#可驗證性

## Documentation Map Update - 2026-09-10（DEV-008 任務明細歷史資訊 UI 退場 / Local-only / NOT RELEASED）

Spec Impact：`Intentional replacement`。使用者明確要求刪除任務明細內「查看／收合歷史資訊」按鈕、
展開面板、標題、搜尋、空狀態與「補會後紀錄／補工作紀錄」動作。`TaskRecordTimeline` 元件同步移除；
`KnowledgeRecord`、task links、紀錄庫、DEV-108 會議補記列表與 `taskKnowledgeSnippets` 解析能力保留，
不刪除、不遷移任何既有紀錄資料。

| 文件／程式權威 | 狀態 | 現行邊界 |
|---|---|---|
| `ai-doc/specs/SPEC-008-task-meeting-detail-lookup.md` | `Task Details UI Retired / Utility Retained` | 現行退場契約與歷史 DEV-008 需求分層保存。 |
| `ai-doc/qa/QA-DEV-008-task-meeting-detail-lookup.md` | `Retirement QA Executed / Targeted QC PASS` | 靜態移除、真實畫面、DEV-108 與窄版回歸 gate。 |
| `src/components/TaskDetailsModal.tsx` | `Inline history UI removed` | 無 `TaskRecordTimeline` import、state、trigger 或 panel；任務說明、會議補記、子任務保留。 |
| `src/components/Records/TaskRecordTimeline.tsx` | `Removed` | 不保留未使用的第二套任務明細歷史表面。 |
| `src/utils/taskKnowledgeSnippets.ts`、record services | `Retained / no data change` | 片段解析與紀錄資料契約不因 UI 退場而刪除。 |

風險 lane：Medium；本輪需 static、TypeScript、build、DEV-108 browser 與空白任務明細 browser evidence。
Pre-deploy handoff：本輪已完成整合提交與 clean artifact 驗證；未 push、deploy、production data mutation 或 release。

使用思考習慣：#刪除優先、#系統描繪、#可驗證性

## Documentation Map Update - 2026-09-10（CAPA-002 / DEV-115 Implemented / Targeted QA-QC PASS / NOT RELEASED）

Root cause 已確認：工作台空白新增的專用 factory 把預設名稱 `新任務` 同時寫入 optional
`description`；其他十個空白 constructor 沒有此 assignment。各入口共用的是 `addNode` 之後的 naming／detail
流程，不是 `TaskNode` payload，所以「相同新增元件」只成立於後段互動。CAPA-002 採 shared blank-task domain
factory 作為長期 PA，不把不同閱讀模式 UI 合併成 mega component。

DEV-115 已完成 local implementation：`createBlankTaskNode()` 取代 7 檔 11 點 blank payload construction；targeted static／browser
QA 與 QC 均 PASS。這是停止新污染的 local candidate，不代表既有歷史資料已清理或正式版本已 release。

| 文件／程式權威 | 狀態 | CAPA-002／DEV-115 關聯與邊界 |
|---|---|---|
| `ai-doc/reports/CAPA-Register.md` | `CAPA-002 issued / next CAPA-003` | 使用者明確要求制定 CAPA；發號前已核對 Register、專案全文與 Git 歷史。 |
| `ai-doc/reports/CAPA-20260909-blank-task-description-prefill.md` | `Open / CA-01～02 + PA-01～03 Implemented / DEV-115 targeted PASS / Effectiveness Pending` | Facts、11-point inventory、多層根因、CA／PA、traceability、實作 evidence、歷史資料限制與結案 gate。 |
| `ai-doc/decisions/ADR-048-blank-task-creation-contract.md` | `Accepted / Architecture Confirmed / Tech Lead Optimized / DEV-115 Implemented / NOT RELEASED` | shared blank-task factory 決策不變；11 點遷移與實作證據已回寫，release／effectiveness 仍分流。 |
| `ai-doc/specs/SPEC-115-blank-task-creation-contract.md` | `Implemented / QA PASS / Targeted QC PASS / NOT RELEASED` | 實作權威：factory API、7 檔 11 點、protected zones、三個原子工作包、分層 evidence 與未完成 gate。 |
| `ai-doc/qa/QA-DEV-115-blank-task-creation-contract.md` | `Executed / DEV-115 targeted PASS / NOT RELEASED` | static 17/17、browser B01～B09、相容 regression 與 engineering gates；permission／mobile gate 明確保留。 |
| `ai-doc/qc/QC-DEV-115-blank-task-creation-contract.md` | `Targeted QC PASS / NOT RELEASED` | 獨立核對 B01 persisted readback、11-point manifest、非工作台 adapter、source mapping 與 artifact identity。 |
| `ai-doc/dev_task.md#dev-115空白任務建立契約與任務說明污染修正` | `RD Implementation Complete / Targeted QA-QC PASS / NOT RELEASED` | 三個工作包完成；歷史 dry-run、正式 release 與 CAPA effectiveness 不在本地完成宣告內。 |
| `src/features/taskCreation/createBlankTaskNode.ts` | `Implemented / Verified` | blank content authority；`description?: never`，output 不建立 own description。 |
| 7 個 blank constructor files | `Migrated 11/11 / Verified` | 只統一 blank defaults，不移轉 placement、permission、post-create 或 source-derived content ownership。 |
| `TaskInteractionScope.tsx`／DEV-070 | `Adjacent debt / out of direct correction` | new-mode registration 要明確聲明 creation adapter；unknown→list fail-closed migration 不在本 CAPA 順手改。 |

Execution boundary：本輪完成 DEV-115 local implementation、static／browser targeted QA、targeted QC 與文件 convergence；
未修改既有任務資料、schema、migration、權限；整合提交已完成，未 push、deploy 或 release。permission-denied、390×844、
歷史 dry-run 與 CAPA effectiveness 仍由各自 gate 管理。

Tech Lead optimization：架構選擇不變；文件已移除重複的 per-entry 完整 browser lifecycle、暫時雙軌工作包與
DEV-115 對歷史 dry-run 的不必要依賴。Spec impact：`No product-contract conflict / execution contract refinement`。

使用思考習慣：#多層次分析、#效用理論、#可驗證性

## Documentation Map Update - 2026-09-10（DEV-114 Task Details surfaces amendment / compatible regression PASS / NOT RELEASED）

Spec Impact：`Intentional replacement + compatible extension`。DEV-114 以 SPEC-114 有意取代 DEV-111 的五模式／
TaskDetails／工作台 scope 限制，保留其 1000ms、fine pointer、plain text、單例 overlay、dismissal 與歷史 Local
QA-QC 證據；新增全位置入口與重複名稱／位置 native tooltip 清理。Tech Lead 已補齊候選 identity、control ownership、
canonical preview ID、直接回歸與可重現 baseline；DEV-114 candidate、相容 regression、專用 QA/QC 與工程 gates 已完成。
2026-09-10 amendment 將 Task Details ancestor breadcrumb 納入 hover，Task Details checklist rows 補 scoped metadata，
並將 tooltip layer 提升至 `z-[10050]` 以跨越 `z-[10000]` modal；current task title、touch／control exclusions 維持。

| 文件／程式權威 | 狀態 | DEV-114 關聯與邊界 |
|---|---|---|
| `ai-doc/dev_task.md#dev-114任務說明全介面覆蓋與重複名稱懸浮清理` | `RD Implementation Complete / Tech Lead PASS / QA-QC PASS / NOT RELEASED` | Canonical 19 套用＋7 排除矩陣、五項技術審查結論、Task Details amendment、AC、evidence 與 stop conditions。 |
| `ai-doc/specs/SPEC-114-task-description-global-surfaces.md` | `Target Authority / Implementation Complete / Tech Lead PASS / compatible regression PASS` | `trigger＋taskId＋sourceKind` 候選快照、雙來源 resolver、精準 control boundary、canonical preview ID 與 candidate hash。 |
| `ai-doc/qa/QA-DEV-114-task-description-global-surfaces.md` | `Executed / DEV-114 + compatible regression PASS / NOT RELEASED` | 12 fixture、六欄 FMEA、UI Entry Contract、DEV-114 static 29／browser 27 cases（含 B02a）、1440／1024／390 evidence 與 release boundary。 |
| `ai-doc/qc/QC-DEV-114-task-description-global-surfaces.md` | `DEV-114 + compatible regression PASS / NOT RELEASED` | DEV-114 證據索引、runtime ownership、相容 static／browser gate 結果與 release boundary。 |
| `ai-doc/specs/SPEC-111-task-description-hover-card.md` | `Implemented baseline / DEV-114 amendment registered` | 歷史 PASS 不回寫；既有核心 behavior 保留，後續 scope 由 SPEC-114 取代。 |
| 工作台、回收桶、紀錄 link／mention、RAG task citation | `Implemented / DEV-114 browser PASS` | 以 canonical task ID 查目前 WBS store；回收桶／紀錄只在 identity zone 觸發，controls 排除；missing source no-op。 |
| 行事曆訂閱預覽 | `Implemented / DEV-114 browser PASS` | 唯一允許 inline content；hover 用 `event.node.id`，既有 preview/storage identity 不變。 |
| `MainLayout`、indicator、TaskDetailsSubtaskSection、RAG contract/store、backend/schema | `Protected no-change` | 不新增 controller、RAG payload、provider、schema、migration、權限或同期 DEV-098 檔案變更；TaskChecklistTree 僅有 scoped metadata extension。 |

Source boundary：`1b6450355ed81180c5abd419ac756564cff1b3c0`（`持續優化3`）＋ SPEC-114 review／candidate hashes；
TaskDetailsModal 的名稱 title 清理＋breadcrumb metadata amendment 已記錄，TaskDetailsSubtaskSection protected hash 維持一致。Execution boundary：
WP-114-A→F、DEV-114 static／browser（含 1024×768、Task Details modal layering）、compatible static／browser、engineering gates 與文件收斂已完成；
正式版本仍保留 deployment/release gate 邊界。

使用思考習慣：#系統描繪、#差距分析、#可驗證性

## Documentation Map Update - 2026-09-10（DEV-113 任務備註高度改為帳號 × 任務 × 備註欄 scope / Local QA-QC PASS / NOT RELEASED）

Spec Impact：`Intentional replacement`。任務說明仍沿用既有 Lexical rich content 與 plain-text projection；依使用者
2026-09-10 畫面回饋，高度偏好從 `boardId` 共用改為 `accountId + taskId + noteId`，同任務其他備註與同帳號其他任務互不影響；不新增任務資料欄位、schema、migration 或權限。

| 文件／程式權威 | 狀態 | DEV-113 關聯與邊界 |
|---|---|---|
| `ai-doc/dev_task.md` | `DEV-113 Completed / Local QA-QC PASS / NOT RELEASED` | Canonical account-task-note scope、驗收、local-only preference 與 release boundary。 |
| `ai-doc/specs/SPEC-113-task-note-autosize-board-width.md` | `Target Authority / In sync` | 單行預設、scrollHeight 自動增高、全寬底邊縱向 resize、account-task-note scope 與優先序。 |
| `ai-doc/qa/QA-DEV-113-task-note-autosize-board-width.md` | `Executed / PASS` | B01～B08 與跨備註／跨任務隔離驗證矩陣。 |
| `ai-doc/qc/QC-DEV-113-task-note-autosize-board-width.md` | `Local targeted QC PASS / NOT RELEASED` | 任務 A `204px` 重開讀回；同任務其他備註與任務 B 均維持 `36px`，另含底邊三點拖曳與 808×698 畫面。 |
| `src/components/TaskNotes/TaskDetailNoteEditor.tsx` | `Implemented / Verified` | account-task-note scoped height preference、full-width bottom-edge resize、未手動時 auto-size、手動縮小時 overflow scroll。 |

Execution boundary：本輪完成 local implementation、static／rendered QC 與文件 convergence；整合提交已完成，未 push、deploy 或 release。

使用思考習慣：#使用者視角、#最小介面、#可驗證性

## Documentation Map Update - 2026-09-09（DEV-112 任務詳情基本資料列對齊 Local QA-QC PASS / NOT RELEASED）

Spec Impact：`Compatible refinement`。依使用者對任務詳情基本資料區的實畫面回饋，桌機版統一狀態、日期、
主責／協作的標籤與控制項基線，並以精確日期子格線取代既有 overflow 接合；欄位、資料、儲存、權限、
TaskDetailsModal 入口、標籤第二列與低於 1024px 的響應式契約不變。

| 文件／程式權威 | 狀態 | DEV-112 關聯與邊界 |
|---|---|---|
| `ai-doc/dev_task.md` | `DEV-112 Completed / Local QA-QC PASS / NOT RELEASED` | Canonical scope、驗收、既有 mobile gate 限制與 release boundary。 |
| `ai-doc/specs/SPEC-112-task-details-metadata-alignment.md` | `Target Authority / In sync` | 桌機三欄格線、標籤／控制基線、日期精確軌道與 out-of-scope。 |
| `ai-doc/qa/QA-DEV-112-task-details-metadata-alignment.md` | `Executed / PASS with stated legacy-gate limit` | 靜態、rendered geometry、DEV-028 regression、工程 gate 與舊 mobile fixture timeout。 |
| `ai-doc/qc/QC-DEV-112-task-details-metadata-alignment.md` | `Local targeted QC PASS / NOT RELEASED` | 1298×698 實畫面量測、visible error、DEV-028 browser 與證據邊界。 |
| `src/components/TaskDetailsModal.tsx` | `Implemented / Verified` | 88px／384px／flex 三欄、12px gutter、128／32／128／96px 日期控制軌道。 |
| `scripts/verify-dev-028-cross-mode-task-interactions-browser.pw.js` | `Regression strengthened / PASS` | 新增 label baseline 與日期控制無重疊的 rendered assertions。 |

---

## Documentation Map Update - 2026-09-09（DEV-111 微型任務說明標示 Local QA-QC PASS / NOT RELEASED）

Spec Impact：`Intentional replacement`（僅替換 DEV-111 先前 no-icon 限制）。依使用者明確選擇，有非空任務說明的
任務在各閱讀模式標題旁顯示 9px `AlignLeft` 微型圖示／11px 固定槽位；它無背景、外框、文字、pointer 或 focus
ownership。既有說明仍由桌面 hover 完整 canonical task surface 1 秒後顯示；不新增 OKR／方向欄位，不改 editor、
資料、權限、interaction command 或拖曳 ownership。

| 文件／程式權威 | 狀態 | DEV-111 關聯與邊界 |
|---|---|---|
| `ai-doc/dev_task.md` | `DEV-111 Completed / Local QA-QC PASS / NOT RELEASED` | Canonical scope、驗收、相鄰限制與 release boundary。 |
| `ai-doc/specs/SPEC-111-task-description-hover-card.md` | `Target Authority / In sync` | 微型標示、五模式入口、藍框 surface ownership、1000ms dwell、plain text、portal、dismissal、a11y 與 no-data-change contract。 |
| `ai-doc/qa/QA-DEV-111-task-description-hover-card.md` | `Executed / PASS` | FMEA、fixture v3、34-case browser、38-case static、regression 與 runtime lifecycle。 |
| `ai-doc/qc/QC-DEV-111-task-description-hover-card.md` | `Local targeted QC PASS / NOT RELEASED` | 五模式與390px實畫面、9／11px量測、timing、geometry、content、dismissal、a11y、visible／console error。 |
| `src/components/TaskDescriptionIndicator.tsx`、`TaskDescriptionHoverCard.tsx`、五模式 task surfaces | `Implemented / Verified` | 共用非空標示契約＋MainLayout 單例 delegated listener；看板／清單直接解析既有 `data-task-surface-source`，其他模式沿用完整 task surface trigger。 |
| `SPEC-066` | No conflict / reused authority | `description` 仍是第一則備註 plain-text compatibility projection；canonical rich content 不變。 |
| `SPEC-065`、`SPEC-028`、`SPEC-070` | Compatible / targeted regression | subtree frame、click/details/selection/drag ownership 不變；DEV-065 legacy gate 漂移如 QC 限制。 |

Execution boundary：本輪完成 local implementation、static/browser QA-QC 與文件 convergence；未改 schema、migration、
provider、權限或 persisted data，也未 commit、push、deploy 或 release。ADR not needed；無 P0/P1 blocker。

使用思考習慣：#使用者視角、#溝通設計、#可驗證性

## Documentation Map Update - 2026-09-08（DEV-110 Local Candidate Implemented / CAPA Not Registered）

Spec Impact：`Intentional narrow exception + corrective amendment`。Production畫面證實account-unplaced task
被DEV-108 task-scoped loader當成active-board `wbs_items`查詢；同一裸ID/active-board假設也可能誤處理跨板
tracking reference。DEV-110以canonical node ownership分開read/append能力，並把Supabase unresolved
task-link由silent skip改成mutation前reject；不建立unplaced record schema。

| 文件／程式權威 | 狀態 | DEV-110關聯與邊界 |
|---|---|---|
| `ai-doc/reports/CAPA-DRAFT-20260908-unplaced-task-meeting-record-boundary.md` | `RD Implementation In Progress / Not Registered / Local Static+Browser Candidate PASS` | Facts、root cause、CA/PA、local evidence、effectiveness與production audit/release邊界；仍未占用正式號碼，CAPA-002 已於 2026-09-09 核發給另一案。 |
| `ai-doc/dev_task.md` | `DEV-110 執行中 / 開發點 / 不計入交付 / Static+Browser Candidate PASS` | Canonical index、工作包、AC、stop、evidence與QA下一步。 |
| `ai-doc/specs/SPEC-110-unplaced-task-meeting-record-boundary.md` | `Target Authority / Local Candidate Implemented / Browser B01-B04 PASS / QA-QC NOT RUN` | ownership capability、source-board read、same-board append、stale guard、link preflight/exact-set、UI matrix與file responsibility。 |
| `ai-doc/qa/QA-DEV-110-unplaced-task-meeting-record-boundary.md` | `QA Plan Ready / Execution NOT STARTED` | FMEA、B01～B07、Supabase TEST T01～T06、visible-error、viewport、regression與cleanup gate。 |
| `SPEC-039` | Targeted narrow exception registered | unplaced task detail/task fields維持；project-scoped meeting record須先歸位，prefix不得作capability判定。 |
| `SPEC-108` | Corrective amendment registered / Historical PASS preserved | provenance/list/archive/recovery維持；loader scope、unsupported與save integrity改由SPEC-110治理。 |
| `SPEC-095` | No conflict / compatibility authority | tracking placement ID不成為record identity；source canonical board決定read，target meeting不可跨project append。 |
| `src/hooks/useTaskMeetingQuickNotes.ts`、`TaskDetailsModal.tsx`、`TaskMeetingQuickNoteSection.tsx`、record providers | Local candidate implemented / QA pending | canonical capability、generation guard、UI boundary、store exact-set與Supabase preflight已修改；尚未代表release完成。 |

RD handoff：WP-110-A～C已完成，WP-110-D static與browser candidate B01～B04 PASS；下一步由QA依計畫執行Supabase TEST與指定
回歸。P0/P1 engineering blocker=0；ADR不需要。若preflight後failure injection證實不可補償partial state，
停止release並啟動SPEC-110 transactional RPC capsule。

Execution boundary：本次完成文件成熟度、DEV登錄、active spec convergence、local product candidate、static與browser candidate
gate；未修改schema/migration、正式資料，也未執行Supabase TEST、commit、push、deploy或release。後續QA
execution與正式CAPA登錄、production audit／repair、release仍需分開授權。

使用思考習慣：#第一性原理、#效用理論、#多層次分析、#可驗證性

## Documentation Map Update - 2026-09-08（DEV-109 Implemented Candidate / Tech Lead Reviewed / QA Pending）

Spec Impact：`Implementation needs correction + intentional live-capture refinement`。既有 DEV-007 已定義會議功能開啟後
捕捉看板變更；現行 `meetingActivities` 只留在 memory buffer，任務名稱／說明／備註又沒有對應事件，因此變更未即時成為
可見會議內容。DEV-109 修復 live capture 與 draft 投影；`AI整理` 只重整目前會議內容，不回溯或自動匯入過去專案變更。

| 文件／程式權威 | 狀態 | DEV-109 關聯與邊界 |
|---|---|---|
| `ai-doc/dev_task.md` | `Implemented / Candidate Verification In Progress / QA-QC Pending / NOT RELEASED` | Canonical 問題、human decisions、RD contract、WP-109-A→E、檔案責任、stop 與 release boundary。 |
| `ai-doc/specs/SPEC-109-meeting-live-task-change-capture.md` | `Target Authority / Implemented Candidate / QA Pending` | Save-level ticket、volatile segment/aggregate、內容最小化、純文字 projection、existing-content recovery boundary、AI source、failure 與 AC。 |
| `ai-doc/qa/QA-DEV-109-meeting-live-task-change-capture.md` | `QA Plan Ready / Candidate Smoke Evidence Captured / Full Execution Pending` | Deterministic、真實 browser、failure injection、volatile-data privacy、network-zero-history、viewport與回歸 gate。 |
| `ai-doc/reports/RD-TECH-LEAD-REVIEW-DEV-109.md` | `Reviewed / Conditional Pass / Conditions Incorporated` | 五項關鍵發現、最短根因鏈、單一持久化 truth、volatile runtime、AI trace rebase 與施工驗證 gate。 |
| `SPEC-007` | Targeted amendment registered | 保留原生看板操作；由 SPEC-109 取代 memory-only／save-time raw append，補足內容欄位與即時 net projection。 |
| `SPEC-011／012` | Compatible clarification registered | AI 只整理目前 raw content 與 legacy activities，不另送 DEV-109 aggregate、不查 provider history；靜態 task snapshot 仍禁止。 |
| `SPEC-020`、DEV-094 | Import boundary unchanged / amendment registered | 過去變更仍由使用者明確操作 `匯入專案變化`；日期、cutoff、provider query 與 protected batch 不變。 |
| `SPEC-021／022／024` | Required regression authority | 單一紀錄、明確匯入內容與人工草稿保護不得退化。 |
| `SPEC-069／106` | No-change recovery amendment registered | Snapshot v2、signature、IDB version/store/scope/TTL 不變；只 round-trip 既有 content，reload 後 live runtime 為空並建立新 segment，provider recovery request仍為0。 |
| `src/store/useRecordStore.ts`、`src/store/useWbsStore.ts` | Candidate implementation / QA Pending | confirmed persistence 後投影至既有 draft content；volatile runtime 不進 recovery，完整 QA/QC 尚未完成。 |

Human decisions（2026-09-08）：第一版 allowlist 為任務名稱、任務說明、備註、狀態、日期、主責／協作、標籤、建立與封存；
只在完成儲存後記錄，排除逐鍵輸入、純排序與純拖曳。名稱保存前後值；說明／備註只使用實際差異純文字片段與前後雜湊。
開啟會議功能後才開始捕捉並即時寫入目前紀錄；AI 只重新整理這些內容，不自動帶入會前變更。資料最小化只服務
session／draft evidence，不新增長期 provider content payload。同一任務同一欄位反覆修改時，只保留「會議開始值 → 最新值」；
回到開始值即視為 net no-op，從 working content 與 AI source 移除，中間值不呈現。離開會議模式即關閉目前 segment；
重開同一草稿保留舊內容並建立新 segment，會外變更不補抓，也不由 AI 帶入。

RD handoff：技術主管已把多重 truth source、recovery schema 擴張、live-only Edge event 與 symbolic diff composition 移除。
WP-109-A～D 已完成 candidate implementation，並完成 deterministic、TypeScript、targeted lint、build 與 localhost browser smoke；
仍依 `SPEC-109` 執行 WP-109-E failure／回歸驗證。`QA-DEV-109` 是唯一 DEV-109 QA authority；candidate smoke 不等於 QA PASS。

Execution boundary：文件升級與 product implementation 已分階段完成；未修改 schema、migration、provider、Edge Function 或 recovery
schema，尚未執行 Git commit、deploy 或 release artifact。完整 QA/QC 仍是下一個 gate。

使用思考習慣：#問對問題、#系統描繪、#可驗證性

## Documentation Map Update - 2026-09-07（DEV-108 Implemented / QA-QC PASS / Local-only / NOT RELEASED）

Spec Impact：`Intentional partial replacement / current implementation unchanged`。使用者確認任務明細的
人工會議補記在加入後須立即出現在第一層，會議結束後仍持續存在；列表只收任務明細人工補記，
原始 meeting record 維持唯一資料來源，預設顯示最新三筆並以「其餘 N 筆」原地展開；列表採日粒度 `MM/DD`，不顯示時分。DEV-108
已固化 metadata v1 provenance、正文 reconcile、含封存 task read、active draft identity 與 QA evidence；
技術主管並將 metadata／正文關係修正為 canonical／compatibility projection，anchor 收斂為
`lineIndex + sourceToken` fail-closed，避免同分鐘多候選錯配；
已完成本機實作與 QA/QC；正式 provider、production 與 release gate 仍未執行。

| 文件／程式權威 | 狀態 | DEV-108 關聯與邊界 |
|---|---|---|
| `ai-doc/dev_task.md` | `Implemented / QA-QC PASS / Local-only / NOT RELEASED` | DEV-108 canonical task、`1A／2A／3A`、Batch A→D、檔案責任、實作證據、受控技術債、stop 與 release boundary。 |
| `ai-doc/specs/SPEC-108-task-detail-meeting-note-persistent-list.md` | `Implemented / QA-QC PASS / Local-only / NOT RELEASED` | canonical metadata／content projection、anchor invariant、includeArchived read、active draft projection、compact UI、failure/recovery 與 AC。 |
| `ai-doc/qa/QA-DEV-108-task-detail-meeting-note-persistent-list.md` | `Executed / PASS / Local-only / NOT RELEASED` | deterministic + browser evidence、anchor ambiguity、fixtures、viewports、evidence schema 與 Pass/Fail gate。 |
| `ai-doc/reports/RD-TECH-LEAD-REVIEW-DEV-108.md` | `Reviewed / Conditions Resolved / Pass` | 五項關鍵發現、根因鏈、canonical/projection 修正、最小架構、技術債與開工 gate。 |
| `ai-doc/specs/SPEC-009-meeting-task-detail-quick-note.md` | Current implemented baseline / partial amendment registered | 保留 meeting draft append、task mention、空白 no-op 與快捷鍵；SPEC-108 完成後只取代成功回饋及非會議不可見的局部契約。 |
| `src/components/TaskDetailsModal.tsx` | Implemented / compact persistent section | 會議紀錄列表持續顯示；meeting mode 只控制新增入口，390px／coarse pointer 保留歷史但隱藏 composer；歷程使用單一 200px bounded Y-scroll，composer 位於容器外。 |
| `src/store/useRecordStore.ts`、`src/utils/meetingTaskQuickNotes.ts` | Implemented / canonical contract | 單次 state commit 同步正文、metadata provenance、taskLinks，並於人工 content update reconcile。 |
| `src/services/dataBackend.ts`、三 provider record services | Implemented / Local-only | `listByNode(..., { includeArchived: true })` 已落地；全域 `listByProject` 行為不變，無 schema migration。 |
| `src/utils/taskKnowledgeSnippets.ts` | Retained compatibility utility / not target UI | `TaskRecordTimeline` 已退場；DEV-108 不直接解析全量關聯片段。 |
| DEV-008 retained utilities、DEV-066、DEV-106 | Required compatibility inputs | 片段解析、備註編輯與會議安全草稿生命週期不得退化；mobile meeting composer 的既有 unavailable 邊界保留。 |

Human Decision：`1A` 只顯示任務明細人工補記；`2A` 原會議紀錄為唯一來源，修改同步、封存保留、
永久刪除移除；`3A` 最新三筆＋原地展開全部。會議模式只控制新增入口，不控制歷史列表可見性。

Execution boundary：本輪已完成產品程式、static/browser verifier 與 targeted QA/QC；未修改 DB/schema/migration、
Git index、deploy 或 release artifact。RD 技術主管已完成文件審查；目前為 Local-only / NOT RELEASED，
正式 provider、production 與 release gate 仍需另行授權並依 QA matrix 重跑。

使用思考習慣：#效用理論、#系統描繪、#可驗證性

## Documentation Map Update - 2026-09-07（DEV-107 Implemented / Targeted QA-QC PASS / NOT RELEASED）

Spec Impact：`Compatible corrective addendum`。DEV-107 修正既有會議草稿從紀錄庫開啟時，側欄同時以 `draft.type` 顯示會議標題、卻以 `isMeetingMode=false` 顯示個人流程與最近紀錄，造成同一畫面有兩套模式權威、編輯器與紀錄卡片互相擠壓。DEV-092 的歷史 PASS 只覆蓋「新建即時會議」，未覆蓋「一般紀錄模式開啟既有會議草稿」，因此保留其歷史結論但不得直接作為本缺陷的通過證據。

| 文件／程式權威 | 狀態 | DEV-107 關聯與邊界 |
|---|---|---|
| `ai-doc/dev_task.md` | `Implemented / Targeted QA-QC PASS / Local-only / NOT RELEASED` | DEV-107 canonical 任務入口、修復檔案、驗收結果、Git boundary 與 release stop conditions。 |
| `ai-doc/specs/SPEC-020-record-workflow-redesign-with-project-change-import.md` | `Target Authority / DEV-107 Implemented / Targeted QA-QC PASS` | 單一 composer variant、編輯與最近紀錄互斥、唯一垂直捲動邊界、失敗恢復及 viewport 契約。 |
| `ai-doc/qa/QA-DEV-107-record-sidebar-draft-layout.md` | `QA Executed / Targeted PASS / NOT RELEASED` | FMEA、TC-107-001～010、ROT-107-001～004、靜態／瀏覽器 evidence；完整 release matrix 仍待 frozen candidate。 |
| `ai-doc/qc/QC-DEV-107-record-sidebar-draft-layout.md` | `QC PASS（Local corrective slice）/ NOT RELEASED` | 20/20 source、5/5 browser、DEV-020／092／094／106 regression、TypeScript／lint／build／diff evidence。 |
| `src/components/Records/RecordSidebar.tsx`、`src/components/Records/RecordContentEditor.tsx` | Current implementation baseline / 本文件輪未修改 | 後續 RD 依 variant authority 收斂條件渲染、flex／overflow 與 editor geometry；不得建立第二套狀態。 |
| `src/store/useRecordStore.ts` | Expected no-change boundary | `openExistingRecord` 維持 `isMeetingMode=false`；既有會議紀錄不是即時開會狀態，不得為排版修復改寫 domain semantics。 |
| DEV-092 QA／QC | Historical baseline only | 可重用新建即時會議回歸，但沒有既有 non-live meeting draft 的正向案例。 |
| DEV-094、DEV-106 QA／QC | Required regression authorities | 驗證 record workflow 與草稿防遺失生命週期未被破壞；不得把本次 UI 修正擴張成 persistence redesign。 |

RD handoff：先建立 `live-meeting | meeting-record | work-log | empty | invalid` 的唯一 variant projector，再依 variant 統一標題、流程、editor、recent list 與 min-height。只要存在可編輯 draft 就不渲染最近紀錄；側欄本體是唯一垂直捲動 owner，內容編輯器不得以原生 `resize-y` 破壞幾何。既有會議草稿仍是 post-meeting record，不得強制切回 `isMeetingMode=true`。

Execution boundary：本輪只升級開發文件與 QA 計畫，沒有修改產品程式、測試程式、schema、API、provider、權限、migration、Git index、deploy 或 release artifact。QA／QC 尚未執行，不能宣告修復完成。ADR not needed；若後續實作需要改動 record domain semantics、持久化協定或 provider schema，立即停止並回 PM／RD 重新分案。

使用思考習慣：#系統描繪、#可驗證性、#當責

## Documentation Map Update - 2026-09-04（DEV-106 RD技術主管審查／Phase 0 QA-QC PASS）

Spec Impact：`Intentional replacement / Phase 0 QA-QC passed`。原Phase 0把本機防遺失與cloud CAS／privacy／remote restore綁在一起，經RD技術主管審查判定不通過；修正後只以transaction truth、離開前自動force-flush、一般離開保留recovery、explicit local discard與全provider 0 remote recovery request切斷核心因果鏈。Phase 0已完成 implementation、34/34 static assertions、deterministic runtime、14/14 browser、回歸與完整 side-effect failure-injection evidence（含canonical cleanup abort／retry readback、四個 provider adapter checkpoint spy、開新／開舊入口、discard 取消／abort focus、provider／正式紀錄／event／record store action／Undo push isolation）；Phase 1仍為Contract Ready，安全雲端復原改列需ADR的future capsule。

| 文件／權威 | 狀態 | DEV-106 關聯與邊界 |
|---|---|---|
| `ai-doc/dev_task.md` | `Phase 0 Implemented / QA-QC PASS / Phase 1 Contract Ready / NOT RELEASED` | Canonical任務入口、current-phase handoff、phase matrix、RD順序與stop boundary。 |
| `ai-doc/specs/SPEC-106-meeting-safe-draft-lifecycle.md` | `Target Authority / Phase 0 QA-QC PASS / Phase 1 RD Contract Ready / NOT RELEASED` | Phase 0固定WP-106-L0-A～E、IDB v1/v2 compatibility、transaction truth、latest queue、2秒force-flush、local terminal discard、0 remote request、side-effect isolation與exact verifier；Phase 1保留end-meeting／待整理方向與readiness gaps。 |
| `ai-doc/qa/QA-DEV-106-meeting-safe-draft-lifecycle.md` | `Phase 0 QA PASS (14/14 browser cases) / Phase 1 QA Pending Readiness / NOT RELEASED` | FMEA、TC-106-001～008、ROT-106-001～012、provider network count=0、adapter／store action／Undo spy、failure isolation與evidence provenance；Phase 0 QA gate 已封關。 |
| `ai-doc/qc/QC-DEV-106-meeting-safe-draft-lifecycle.md` | `Phase 0 QC PASS / Phase 1 Readiness Pending / NOT RELEASED` | Static／runtime／browser／regression evidence與 side-effect provenance；正式 release 仍需獨立 gate。 |
| `ai-doc/reports/RD-TECH-LEAD-REVIEW-DEV-106.md` | `Reviewed / Conditional Pass after correction` | 五項關鍵發現、最短因果鏈、最小架構、Phase 1 readiness blocker與future cloud技術債。 |
| `ai-doc/specs/SPEC-069-meeting-draft-recovery-cost-control.md` | Current implemented baseline / Target partially superseded | 保留stable ID、本機snapshot、timing與手機negative boundary；舊一般離開清理及cloud checkpoint不得進DEV-106 Phase 0候選。 |
| `ai-doc/qa/QA-DEV-069-meeting-draft-recovery-cost-control.md`、`ai-doc/qc/QC-DEV-069-meeting-draft-recovery-cost-control.md` | Historical/local baseline / Provider Smoke Pending / 未 Release | F5、timing/budget、desktop render與mobile negative可條件式重用；QA-069-006舊direct-leave expected不可作DEV-106 PASS。 |
| `ai-doc/specs/SPEC-020-record-workflow-redesign-with-project-change-import.md`、DEV-094 | Existing workflow / DEV-106 target amendment | 匯入、速記焦點、AI明確觸發、task links與publish-only cutoff保留；meeting改為end後needs_review再發布，work_log不變。 |
| Supabase／Firestore／Local Test record adapters | Existing implementation / Phase 0 cloud kill switch | 三個provider的meeting recovery read/write一律為0；舊checkpoint surface移除或明確unsupported。若要求cloud recovery或remote變更，停止並進ADR／provider安全gate。 |

已確認方向：一般導覽離開不顯示「不儲存離開」，且在未commit時先自動force-flush。2026-09-08 的 UI 意圖性替換移除 live meeting 標題列 X，既有 overflow 固定為 `儲存草稿`、`儲存並離開`、`刪除並離開`；最後一項只清目前scope的local/session recovery，canonical baseline保留。Phase 0不做任何remote recovery mutation。Phase 1的`結束會議`、needs_review與發布順序保留為方向，但原子性／冪等契約補足前不得實作。心跳偵測、草稿收件匣、智慧收尾、多版本與跨裝置續編保留為 future capsules，不因本次 local slice 自動開工。

Human re-entry：Phase 0不含cloud recovery、30天retention、永久刪除、archived restore UI、跨裝置merge、revision history、錄音／逐字稿與手機會議；任一remote recovery要求都必須重新進入ADR／provider／隱私風險gate。

Execution boundary：本輪已依WP-106-L0-A～E完成 Phase 0 local safety slice implementation、deterministic failure harness、14/14 browser evidence、完整 side-effect failure injection 與既有回歸；未修改 remote schema／migration／rules、正式資料、Git index、deploy或release artifact。Phase 0 QA/QC gate 已封關；Phase 1 readiness、future cloud與智慧收尾維持獨立 capsule。

使用思考習慣：#問對問題、#多層次分析、#可驗證性

## Documentation Map Update - 2026-09-04（DEV-105 Implemented / QA-QC PASS / 未 Release）

Spec Impact：`Intentional scope extension + Human-approved surface replacement`。使用者明確把會議模式從純看板／速記延伸為「主持人可為任務設定單一預約數字」，並以完整L1／L2／L3+取代前一版L2-only收斂，讓所有Board task surface使用同一規則；此決策只局部解除SPEC-005「不做逐項時間控管」的非範圍，不建立完整議程、計時、總額、投票或多人預約。SPEC-007的原生任務操作與SPEC-070的共用task action／Guard／Command契約維持。

| 文件／程式權威 | 狀態 | DEV-105 關聯與邊界 |
|---|---|---|
| `ai-doc/dev_task.md` | `Implemented / QA PASS / QC PASS / Release Not Requested` | DEV-105 canonical實作狀態、Human Decision、WP-105-A→E、acceptance、technical debt與release boundary。 |
| `ai-doc/specs/SPEC-105-meeting-task-reservation-number.md` | `Implemented / QA PASS / QC PASS / Release Not Requested` | 主持人／meeting／canonical task identity、metadata v1、`1..999`、menu overlay／Guard、inline editor、L1／L2／L3+ layout與failure contract。 |
| `ai-doc/qa/QA-DEV-105-meeting-task-reservation-number.md` | `QA PASS / 10 TC + 5 ROT PASS` | Medium lane FMEA、TC-105-01～10、ROT-105-01～05、viewport、provider boundary、regression與evidence contract。 |
| `ai-doc/qc/QC-DEV-105-meeting-task-reservation-number.md` | `Local QC PASS / Evidence Verified / 未 Release` | source、deterministic／browser JSON、viewport screenshots、回歸與禁止外推邊界。 |
| `ai-doc/reports/RD-TECH-LEAD-REVIEW-DEV-105.md` | `Reviewed / Conditions Resolved` | 五項核心發現、最短因果鏈、必要修正、最小架構、隔離技術債與開工gate結論。 |
| `ai-doc/specs/SPEC-005-meeting-board-primary-workflow.md` | Existing baseline / 局部非範圍由 DEV-105 擴充 | 看板仍是會議主畫面；只新增主持人右鍵設定與任務數字，不恢復完整會議操作列。 |
| `ai-doc/specs/SPEC-007-meeting-board-native-edit-activity-capture.md` | Compatible | 卡片主要點擊、拖曳、編輯與右鍵開啟行為不得被預約功能劫持。 |
| `ai-doc/specs/SPEC-069-meeting-draft-recovery-cost-control.md` | Compatible persistence authority | 預約namespace必須進draft signature並沿用local recovery／cloud checkpoint；390 mobile維持meeting不存在。 |
| `ai-doc/specs/SPEC-070-cross-mode-interaction-policy-kernel.md` | Compatible architecture authority | 新右鍵能力必須走集中 action catalog、profile、permission Guard 與 Command，不在 presenter 直接 mutation。 |
| `src/utils/meetingTaskReservation.ts` | Implemented | pure parse／normalize／metadata projection／stable signature；未建立TaskNode欄位或新feature subsystem。 |
| `src/components/Wbs/MeetingTaskReservationMark.tsx` | Implemented shared component | 集中三階共用的`[number]`、style、aria與empty DOM contract。 |
| `src/store/useRecordStore.ts`、`src/utils/meetingRecordWorkflow.ts` | Implemented | host recheck、set／clear／noop與dirty/recovery signature。 |
| task interaction catalog／profile／resolver／Guard、`GlobalContextMenu`、`TaskActionMenu` | Implemented | 同一meeting menu profile overlay套用`board.column-header`／`board.card`／`board.checklist-row`；Guard與store提交時重查。 |
| `KanbanColumn*`、`KanbanCard*`、`KanbanChecklist.tsx`、`TaskChecklistTree.tsx` | Implemented | Board L1／L2／L3+都在date後使用shared mark；L2為title → date → `[number]` → toggle；tracking使用canonical task ID。 |
| `App.tsx`、interaction scope／binding、Task Details adapter、其他mode presenter、provider schema／service | Explicit no-change boundary | 首版不得為此功能擴大workflow context、非Board surface或資料層。 |

Human Decision：第一版僅主持人可設定；每個會議／任務一個數字；完整L1／L2／L3+都由右鍵選單直接輸入且有值才顯示。各階mark位於截止日後；L2精確順序為「任務名稱 → 截止日 → `[數字]` → 展開按鈕」。明確排除多人預約、未預約提示、單位、總額、計時與完整議程管理。

RD contract：active meeting identity=`draft.id`；host=`draft.recordedBy === currentUserId`；value=`1..999`或empty clear；canonical shape=`metadata.meetingTaskReservations` with `schemaVersion: 1`。顯示限會議L1／L2／L3+ primary與同task tracking projection；Details與其他模式為negative，窄螢幕沿用SPEC-069的meeting-negative boundary。沿用現有record metadata與draft recovery，ADR／migration均不需要。

Execution boundary：WP-105-A→E已完成；QA／QC與targeted regressions均PASS。沒有修改TaskNode、provider schema、migration、Git index、deploy或release artifact；正式provider L3、server field ACL與release仍未執行，`Release Not Requested`。

Technical debt：現行provider只有record-level write policy，官方產品路徑以action visibility、execution Guard與store owner recheck實現host-only；不得宣稱server field ACL。Realtime／shared active meeting／server-authoritative host／security audit任一進入範圍時另案移除。

Re-entry：若需要Task Details、多人預約、單位、總額、timer、跨board、Realtime共編、server-enforced field ACL、非Board surface或變更`1..999`範圍，先回Human／PM更新SPEC，不得順手擴張。

使用思考習慣：#問對問題、#多層次分析、#可驗證性

## Documentation Map Update - 2026-09-04（DEV-104 完整移除收藏任務功能）

Spec Impact：`Intentional replacement / feature retirement`。使用者撤銷 DEV-093 與 DEV-103；目前產品不再提供收藏任務資產、收藏任務看板、收藏動作或相應permission／provider／migration。

| 文件／程式權威 | 狀態 | DEV-104 關聯與邊界 |
|---|---|---|
| `ai-doc/specs/SPEC-104-task-collection-feature-removal.md` | Implemented / Local QA-QC Passed | 退場範圍、資料處理、保留能力與重新啟動條件。 |
| `ai-doc/qa/QA-DEV-104-task-collection-feature-removal.md` | Executed | static、typecheck、build、targeted regression與browser delivery path。 |
| `ai-doc/qc/QC-DEV-104-task-collection-feature-removal.md` | Fact report | 區分已證明的本機退場與未執行的shared／remote mutation。 |
| `ai-doc/dev_task.md` | DEV-093／103 withdrawn；DEV-104 complete | canonical status與歷史追溯。 |
| `src`、`scripts`、`package.json`、`supabase/migrations` | 收藏能力已移除 | 不保留入口、domain/store、permission/action、provider、migration或專屬verifier。 |

Execution boundary：只修改本機工作樹。read-only preflight顯示共享local migration history未含DEV-093／103，未執行remote／shared migration、rollback、repair、reset、資料刪除、deploy或release。被刪除的來源仍可由Git歷史復原。

Human／AI decision boundary：停止功能與全部移除由使用者決定；AI採最小退場路徑，保留一般任務、看板、meeting／work_log與tracking reference能力，並以allowlist隔離舊Local Test record family。

使用思考習慣：#差距分析、#刪除優先、#可驗證性、#風險優先
## Documentation Map Update - 2026-09-04（DEV-102 Implemented / Local Automated QA-QC Passed / Tech Lead Reviewed R3 + UI Follow-up / 未 Release）

Spec Impact：`Intentional replacement + compatible extension`。DEV-102以`selectedPlacementIds + primaryPlacementId`取代SPEC-075單一selection cardinality，明確區分visual placement與canonical task；保留private keyed store、單一Scene、geometry isolation與interaction ownership。心智圖`複製`改為clipboard copy，其他模式`task.duplicate`立即複製不變；DEV-076空白畫布左鍵抓取平移維持已放棄／已回復，blank primary-left drag明確分配給矩形圈選。

| 文件／程式權威 | 狀態 | DEV-102 關聯與邊界 |
|---|---|---|
| `ai-doc/dev_task.md` | DEV-102已實作 / 本機交付100 / Release 0 | 總表與詳細交付入口；WP-102-A→E、驗證結果、技術債與release boundary已收斂。 |
| `ai-doc/specs/SPEC-102-mindmap-marquee-multiselect-clipboard.md` | Implemented / Local QA-QC Passed / Tech Lead Reviewed R3 + UI Follow-up | placement selection、心智圖專屬Kanban-equivalent menu、不可用action DOM hiding、shared clone plan、node／reindex／side transaction、recovery與clipboard/batch action的authoritative source。 |
| `ai-doc/qa/QA-DEV-102-mindmap-marquee-multiselect-clipboard.md` | Executed / Local Automated QA PASS / UI Follow-up Covered | 記錄pure、browser、不可用action visibility、Kanban樣式／對比、fault injection、performance、viewport、error arrays、regression與engineering evidence。 |
| `ai-doc/qc/QC-DEV-102-mindmap-marquee-multiselect-clipboard.md` | Local QC PASS / Evidence Verified / UI Follow-up Covered | 交叉核對source、result JSON、Kanban-equivalent rendered menu、screenshots與實際命令；限制外推至production／release。 |
| `ai-doc/reports/RD-TECH-LEAD-REVIEW-DEV-102.md` | Reviewed / Conditions Resolved | 五項核心發現、最短因果鏈、必要修正、已知技術債與review gate結論。 |
| `ai-doc/reports/RD-TECH-LEAD-REVIEW-DEV-102-R2.md` | Reviewed R2 / Conditions Resolved | 第二輪五項發現：side/reindex交易、reload recovery、success-effect／undo邊界、真實keyboard baseline與gesture lifecycle。 |
| `ai-doc/reports/RD-TECH-LEAD-REVIEW-DEV-102-R3.md` | Reviewed R3 + UI Follow-up / Implementation Approved | 實作整合缺陷、不可用action隱藏、Kanban-equivalent／contrast gate、performance／recovery／regression evidence與release boundary。 |
| `ai-doc/specs/SPEC-075-mindmap-keyboard-navigation-performance.md` | 既有Implemented authority；cardinality局部被取代 | private selection store、keyed notification、latest focus與render isolation仍有效；single selected ID改為set＋primary。 |
| `ai-doc/specs/SPEC-076-mindmap-left-mouse-canvas-pan.md` | 已放棄／回復 | 不恢復blank left-drag pan；中鍵與既有非衝突pan入口保留。 |
| `ai-doc/specs/SPEC-070-cross-mode-interaction-policy-kernel.md`、`SPEC-074-mindmap-single-scene-coordinate-system.md` | Compatible | menu／pointer／keyboard owner與單一Scene不變；marquee只用client-space transient overlay。 |
| `ai-doc/specs/SPEC-013-task-tree-duplicate-context-menu.md`、`SPEC-048-task-multi-person-assignment.md`、`SPEC-088-task-lifecycle-complete-archive-delete.md` | Compatible | 共用subtree field projection、role normalization與archive lifecycle；DEV-102只增加clipboard時點與atomic multi-target adapter。 |
| `src/components/MindMap/mindMapSelectionStore.ts`、`MindMapView.tsx`、`MindMapNode.tsx` | Implemented authority | 單一selection owner、registry、marquee／keyboard wiring與keyed visual state；沒有第二套state或整樹subscription。 |
| `src/components/MindMap/MindMapContextMenu.tsx`、`src/interactions/task/TaskActionMenu.tsx`、`mindMapClipboard.ts`、`src/features/taskClonePlan.ts`、`src/store/useWbsStore.ts` | Implemented authority | local Kanban-equivalent presenter、mindmap-only `hideDisabled`／shared action／clone rules、clipboard與same-board transactional commands；其他模式不變。 |

Execution boundary：DEV-102產品code、verifier、Kanban-equivalent rendered evidence、QA／QC與R3 UI follow-up已完成；本輪task-owned 4000 runtime已停止並確認port released。沒有執行commit、push、PR、deploy、production mutation、正式provider驗證或release。工作樹原先已有大量其他DEV未提交修改，DEV-102以增量patch完成，未覆寫或整理相鄰變更。

ADR not needed：既有SPEC-070／074／075已提供interaction、scene與selection authority；DEV-102不改schema、provider API、角色來源或跨模式資料flow。若實作需要DB transaction／migration、全域selection owner、fractional order或無readback的partial provider writes，依SPEC-102 stop condition回PM／RD，不得靜默擴張。

使用思考習慣：#系統描繪、#拆解問題、#可驗證性、#風險優先

## DEV-099 重開發入口（2026-09-10）

使用者已決定放棄既有候選實作、整合設計、專用驗證器與 release evidence。權威入口只保留於
`ai-doc/dev_task.md#dev-099任務儲存可靠性重新設計` 的 Brief Ready capsule。

重新開發前必須從目前分支及當時正式環境重新盤點；舊實作、舊測試結果與舊 release 資料不得作為
設計、合併或發布依據。新實作至少驗證 canonical readback、response-lost／重試冪等、自動儲存競態、
切換／關閉／重新載入安全、標題保留、權限拒絕及 fixture 完整清理。完成同一 source revision 的
QA/QC 與 release gate 前，DEV-099 維持延後且禁止發版。

## Documentation Map Historical Baseline - 2026-09-02（DEV-098 任務明細子任務管理區）

Spec Impact：`Compatible extension / prior out-of-scope re-entry / RD Implementation Ready → RD Implemented`。使用者確認在任務明細
底部加入預設展開、可收合的子任務區，並要求與看板 L3+ 共用編輯入口、拖曳、明細、右鍵等功能。
RD 技術主管 Gate 判定「共用元件與領域核心」通過，但拒絕把看板 `DndContext` 全域提升：明細採
獨立 drag host，與看板共用 task row、interaction controller、drop intent 與 authoritative placement
commit；modal 只接受目前可見子樹與目前任務 root target。當時review移除無 provider契約支撐的10秒
save unknown 狀態與獨立 layer module；舊 persistence amendment 已放棄，未來必須重新定案。DEV-098 當時以 focused navigation hook＋單一 typed save continuation 收斂；
QA由原11／15／32案例瘦身為8／10／16案例。產品已完成 local implementation，未修改 schema、migration、
provider、RLS、deploy或release。

| 文件 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/dev_task.md` | Historical Core QA-QC PASS / Persistence Re-development Gate Pending | DEV-098／099 | 可派工主索引；既有 S/P/B/QC 只證明 surface／navigation，persistence 必須重新開發。 |
| `ai-doc/specs/SPEC-098-task-detail-subtask-management.md` | Historical Core Implemented / Persistence Re-development Gate Pending | DEV-098／099 | 任務明細 local drag scope、shared row／tree、same-modal navigation、overlay／permission 保留；新的 persistence contract 尚待建立。 |
| `ai-doc/qa/QA-DEV-098-task-detail-subtask-management.md` | Historical Core QA-QC PASS / Persistence Re-development NOT RUN | DEV-098／099 | S01～S08、P01～P10、B01～B16 與 QC 只保留 surface／navigation baseline；新的 persistence 相容 Gate 尚未建立。 |
| `ai-doc/qc/QC-DEV-098-task-detail-subtask-management.md` | Local Independent QC PASS / Adjacent Regression Audit Blocked / Not Released | DEV-098 | 直接 readback核心 artifacts、source、drag scope、navigation／save、overlay、mobile／permission、failure retention與 baseline disposition；不宣稱 remote／release。 |
| `SPEC-028`、`SPEC-046`、`SPEC-053`、`SPEC-054`、`SPEC-055`、`SPEC-070`、`SPEC-041` DEV-097 addendum／`ADR-047` | Existing authority unchanged / regression inputs | DEV-098 | 保留唯一明細、detail-only title edit、整列拖曳、gesture、interaction kernel與 dirty owner；舊 TaskDetailsModal out-of-scope只約束當時 DEV。 |
| `SPEC-089`、`SPEC-095` | Compatible authority unchanged | DEV-098／089／095 | placement transaction、canonical／tracking identity、permission、explicit tracking subtree與 shared surface parity維持；不得建立第二套 commit或renderer。 |
| `output/qa/dev-098/adjacent-audit-followup-20260902.json` | Fresh follow-up evidence / disposition retained | DEV-098／046／053／055／095 | DEV-055 B10、DEV-095 interaction parity與DEV-055 static verifier重跑結果；仍保留DEV-046-D02、DEV-053-B13/B14與DEV-055其餘9個browser finding，未建立waiver。 |

Execution boundary：DEV-098 已依 WP-098-A→D 完成 local implementation、核心 local automated QA 與獨立 read-only QC；source gate 22/22、
pure P01～P10 10/10、browser B01～B16 16/16、diagnostics 0，並通過 TypeScript、build:test、DEV-002、DEV-028、
DEV-054、DEV-070、DEV-089、DEV-095、DEV-097。fresh regression audit 的 DEV-046-D02、DEV-053-B13/B14與
DEV-055 多個 desktop placement／menu／indicator案例 FAIL；其中 DEV-055 B10 已由相鄰 DEV-095 的最小 menu-order
修正解除並完成受影響案例重跑，DEV-055 static verifier 34/34、DEV-095 interaction parity 8/8；clean baseline已重現
DEV-046-D02、DEV-053-B14與DEV-055所列失敗，fresh dependency-optimized runtime仍重現 DEV-046-D02、
DEV-053-B13/B14與 DEV-055 其餘9個browser failure，故目前不得宣稱整體 regression 或 release ready；原始輸出、QC readback與基線摘要保留於
`output/qa/dev-098/`、`output/qc/dev-098/`。
runtime ownership 與 cleanup 邊界記於 `output/qa/dev-098/runtime-cleanup.json` 與
`output/qa/dev-098/adjacent-audit-20260902.json`。獨立 QC-098-01～10 已 10/10 PASS；
下一步為相鄰 finding disposition與 owner waiver／修正後重跑；實機 supplemental、commit、merge、push、deploy、remote operation與 release
仍不在本輪授權內。

2026-09-02 follow-up：同一 fresh dependency-optimized task-owned runtime 重跑 DEV-098 core browser B01～B16
16/16、diagnostics 0，source gate 22/22、pure P01～P10 10/10、TypeScript與獨立 QC-098-01～10 10/10；
DEV-046-D02 最小資料集歸因檢查未形成可安全套用的相鄰修正，未使用未授權 waiver，故以上 regression／release boundary 維持不變。

2026-09-02 adjacent follow-up：DEV-055 B10 的 `task.create-tracking-reference` 已移至 assignment 後的既有 tracking-reference 區段，
在 1440×900／1024×768 重跑均 PASS；DEV-095 B17～B24 8/8、DEV-055 static 34/34 通過。DEV-055 完整 browser 目前 9/18 PASS、
9/18 FAIL（B01、B02、B03、B04、B06、B08、B14、B15、B15A），另 DEV-046-D02 與 DEV-053-B13/B14 仍 FAIL；相鄰 owner 尚未提供 waiver，
因此 DEV-098 維持 Adjacent Regression Audit Blocked / Not Released。

2026-09-02 final adjacent audit：DEV-046 static/browser 32/32＋5/5、DEV-053 31/31＋10/10、DEV-055
34/34＋18/18、DEV-095 4/4 均 PASS；affected cases 已完成修正後重跑，未使用 waiver。最新證據為
`output/qa/dev-098/adjacent-audit-final-20260902.json`，任務儲存可靠性重開發、實機 supplemental 與 release
仍未執行，故目前狀態為 `Adjacent Regression Audit PASS / Not Released`。

## Documentation Map Update - 2026-08-31（DEV-097 RD Implemented / Local Automated QA + Independent QC PASS / Physical Device Supplemental Not Verified / 未 Release）

Spec Impact：`Intentional replacement / ADR-047 architecture authority / SPEC-041 DEV-097 executable authority / RD implemented / Local Automated QA PASS / Independent QC PASS`。使用者確認`1A／2A／3A`後，RD技術主管審查發現原方案仍受`virtual:pwa-register`內建reload、`clientsClaim:true`、all-live completion／五分鐘stale衝突、heartbeat TTL safety推論與one-frame readiness影響。文件已完成corrective replacement，且DEV-097已落地application-owned Workbox registration、non-claiming activation、release-scoped cache retention、activation transaction／per-client convergence split、explicit readiness、typed owner manifest與compact UI；九-owner、雙分頁、flush／取消／失敗讀回、A→B→C real-SW及相鄰regressions已由local automated QA與independent QC通過。physical device supplemental與release仍待執行。

| 文件／程式 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/dev_task.md` | RD Implemented / Local Automated QA PASS / Independent QC PASS / Physical Device Supplemental Not Verified / Not Released | DEV-097 / DEV-041 / DEV-096 | Authoritative DEV；固定ADR、Workbox／cache isolation、local interface、typed manifest、transaction split、owner matrix、WP-097-A～F、commands與stop conditions。 |
| `ai-doc/decisions/ADR-047-pwa-per-client-reload-isolation.md` | Accepted / RD Implemented / Local Automated QA PASS / Independent QC PASS / Physical Device Supplemental Not Verified | DEV-097 / DEV-096 / DEV-041 | Architecture Memory Source：application-owned Workbox、`clientsClaim:false`、release cache retention、per-client convergence與old-cache reclamation future capsule。 |
| `ai-doc/specs/SPEC-041-pwa-update-notification-cache-recovery.md` | DEV-097 Addendum Authoritative / RD Implemented / Local Automated QA PASS / Independent QC PASS / Physical Device Supplemental Not Verified | DEV-041 / DEV-096 / DEV-097 | 產品與實作authority：local safe boundary、dirty exact set、effect ownership、application navigation/cache retention isolation、transaction split、owner／failure／verification contract；shared-scope controllerchange boundary已記錄。 |
| `ai-doc/qa/QA-DEV-097-pwa-safe-reload-orchestration.md` | QA Executed / Local Automated QA PASS / Independent QC PASS / Physical Device Supplemental Not Verified / Not Released | DEV-097 | 記錄九-owner、dual-tab、flush／cancel／failed readback、A→B→C real-SW、RWD、visible-error與相鄰regression fresh evidence。 |
| `ai-doc/qc/QC-DEV-097-pwa-safe-reload-orchestration.md` | Local Independent QC PASS / Physical Device Supplemental Not Verified / Not Released | DEV-097 | 獨立事實驗證、artifact provenance、runtime cleanup與實機環境缺口。 |
| `src/services/pwaReloadSafety.ts`、`src/services/pwaReloadOwnerManifest.ts`、`src/hooks/usePwaReloadSafetyOwner.ts`、`src/components/PwaReloadSafetyBridge.tsx` | Implemented / Targeted Verifier PASS | DEV-097 / DEV-122 | local safety domain、typed owner manifest、React adapter與boundary intent bridge；9 類核心 owner 加上 DEV-122 quick-task-capture adapter。 |
| `package.json`／lock、`vite.config.js`、`src/services/pwaUpdateService.ts`、`src/components/AppUpdatePrompt.tsx`及owner matrix components | Implemented / Static＋browser＋real-SW QA／QC PASS | DEV-096 / DEV-097 | application-owned Workbox、release cache namespace、explicit readiness、local safety gate與compact prompt已落地；physical device supplemental與release pending。 |

Execution boundary：本輪已完成DEV-097 A→F的產品、verifier、build/package、QA evidence與文件變更；未修改migration或release artifact。Cross-spec為明示的`Intentional replacement`；原技術主管P0／P1 findings已由新architecture contract收斂，unresolved conflict=0。`Local Automated QA PASS`與`Independent QC PASS`均不等於release PASS；iOS／Android實機補充為`Not Verified`，固定結果已產生於`output/qa/dev-097`與`output/playwright/dev-097`。

## Documentation Map Update - 2026-08-30（DEV-096 PWA 更新交易收斂與提示精簡 Implemented / Local QA-QC PASS / 未 Release）

Spec Impact：`Implementation needs correction / Corrective addendum authoritative`。DEV-096 沿用同一任務完成 `RD Implemented / Local QA-QC PASS / 未 Release`；SPEC-041 已加入修正附錄，固定不可變 release ID、crash-safe target transaction、controllerchange reload fallback、跨分頁 lease、post-reload 對帳、有界限 recovery 與精簡 UI。舊 DEV-041 production evidence 仍是歷史事實，但舊 CTA、normal cache purge 與 background apply 不再是現行實作權威。

| 文件／程式 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/dev_task.md` | RD Implemented / Local QA-QC PASS / 未 Release | DEV-096 / DEV-041 | Authoritative DEV；transaction、version identity、Web Locks／IndexedDB 原子鎖、controllerchange reload fallback、retarget、post-reload 對帳與 compact UI 已落地；static 25/25、browser、real-SW、regression、TypeScript、build 與 targeted lint 通過。 |
| `ai-doc/specs/SPEC-041-pwa-update-notification-cache-recovery.md` | DEV-096 Corrective Addendum / Implemented / Local QA-QC PASS / Historical DEV-041 release retained | DEV-041 / DEV-096 | 修正現行 update authority：normal flow 走 waiting worker／controllerchange reload fallback；startup current===target 才完成；cache purge 只作人工 recovery。 |
| `ai-doc/qa/QA-DEV-096-pwa-update-transaction-convergence.md` | Local QA Executed / Core Acceptance PASS / Production Not Authorized | DEV-096 | CT／UI／TX／SW／MT-01／REG 核心 evidence 已執行；immutable A／B／C fixture、真實 SW、多分頁、retarget、viewport、visible-error、build 與 regression artifacts 已留下。 |
| `ai-doc/qc/QC-DEV-096-pwa-update-transaction-convergence.md` | Local Implementation QC PASS / 未 Deploy / 未 Release | DEV-096 | 獨立 readback local candidate；記錄 root-cause 修正、首輪失敗保留、static/UI/real-SW/雙分頁/storage safety/regression 結果與 production boundary。 |
| `ai-doc/qa/QA-DEV-041-pwa-update-notification-cache-recovery.md` | Historical Phase 1 baseline / DEV-096 authority note added | DEV-041 / DEV-096 | 歷史 PASS 保留；B02 舊 CTA 與 C01～C04 normal apply 語意已被 DEV-096 取代，其餘 cases 作 regression。 |
| `src/services/pwaUpdateTransaction.ts` | Implemented / pure PASS / WP-096-A | DEV-096 | transaction schema、strict parser、legal transition、lease／takeover 與 completed suppression 已建立。 |
| `src/services/pwaUpdateService.ts`、`src/components/AppUpdatePrompt.tsx` | Implemented / browser＋real-SW PASS / WP-096-C～D | DEV-096 | 已收斂多 writer、移除 background apply／normal cache purge、加入 startup verification、retarget、quiesce、bounded recovery 與 exact compact visible set。 |
| `vite.config.js`、`src/vite-env.d.ts`、`scripts/release/verify-production-artifact.mjs` | Implemented / artifact parity PASS / WP-096-B | DEV-096 / DEV-083 | sealed build 的 `PROJED_RELEASE_ID` 已注入 client；bundle／meta／manifest 三方 parity gate 通過。 |
| DEV-041 verifiers、DEV-096 static／browser／real-SW verifiers、`package.json` | Implemented / local evidence PASS / WP-096-E | DEV-041 / DEV-096 / DEV-034 | 已新增 A→B→C、B waiting→C、多分頁、post-reload、UI 與 regression evidence；結果存於 `output/qa/dev-096`、`output/playwright/dev-096`。 |

Execution boundary：WP-096-A→B→C→D→E 已在本地完成並交付 QA／QC evidence；不需 DB／migration。未以 DEV-041 歷史 release 充當本次 evidence。未授權 commit、merge、push、deploy 或 release；正式站 A→B 驗證仍需另走 deployment-release-gate。

## Documentation Map Update - 2026-08-29（DEV-095 RD Implementation Ready／Interaction Parity Rework Required／Existing Baseline Scoped／未 Release）

Spec Impact：`Compatible product extension + Intentional data-model expansion + Intentional interaction-contract replacement`。identity／placement、single primary roll-up、dynamic derived read、same-Workspace與provider boundary維持；最新使用者決策要求tracking reference除外層虛線與placement command route外，與primary共用相同surface view、click／context action、pointer／keyboard／mobile DnD及recursive child tree。程式審查確認現行`TrackingReferenceItem`仍複製List／card／checklist內容、直接處理details並使用獨立subtree renderer，因此舊B01～B16 16/16、QC01～QC07 7/7只能保留為identity／placement／外觀historical baseline；B16固定唯讀context acceptance已被capability-aware shared interaction contract取代。`SPEC-095`、`ADR-046`、`QA-DEV-095`與`QC-DEV-095`已同步到`RD Implementation Ready / Interaction Parity Rework Required`；新parity尚未實作或驗證，remote Supabase TEST、migration與release亦未執行。

| 文件／程式 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/dev_task.md` | RD Implementation Ready / Reopened / Interaction Parity Rework Required / 未 Release | DEV-095 | 登錄最新shared component／interaction／child-tree決策、現行gap、執行邊界與historical evidence限制。 |
| `ai-doc/specs/SPEC-095-task-tracking-reference-projections.md` | Authoritative / RD Implementation Ready / Interaction Parity Rework Required | DEV-095 | 固定`TaskPlacementInteractionContext`、shared controller／frame／pure surface views／recursive tree、capability-aware action parity、WP5～WP6A、AC-095-019～024與stop conditions。 |
| `ai-doc/decisions/ADR-046-task-identity-and-placement-projection.md` | Accepted / Interaction Parity Amendment Accepted / Implementation Rework Required | DEV-095 | Architecture Memory Source；拒絕reference duplicate renderer與mega variant component，採controller／surface／tree責任分層。 |
| `ai-doc/qa/QA-DEV-095-task-tracking-reference-projections.md` | QA Plan Ready / Existing B01～B16 Baseline Scoped / New Interaction Cases NOT RUN / L3 Not Run | DEV-095 | 新增source duplication、click/action、pointer-keyboard-mobile DnD、recursive child tree、capability與visible-error parity驗證；歷史artifacts不預填新PASS。 |
| `ai-doc/qc/QC-DEV-095-task-tracking-reference-projections.md` | Reopened / Existing Local Baseline PASS / Interaction Parity QC NOT RUN / 未 Release | DEV-095 | 保留舊artifact fresh facts，但明確不支持新互動契約；待RD frozen candidate後執行新parity QC。 |
| `TaskNode`、`useWbsStore`、task interaction／placement services | Incremental implementation / local PASS | DEV-095／DEV-089 | 保留既有 canonical `nodes` 相容路徑，新增 `trackingReferences`、provider capability、projection selectors 與 placement-only actions；Firebase不建立client-only reference。 |
| `SPEC-089`、`SPEC-039`、`SPEC-044/047/082/086/088`、`ADR-036` | Existing authorities / Resolved compatibility matrix | DEV-095 | canonical ownership、filter identity、undo、backup、Realtime、workbench、lifecycle與Board治理保留；SPEC-095對tracking projection的identity／permission／consumer行為為新authority。 |

Execution boundary：目前可執行的是本地interaction parity rework與新source/browser/QC evidence；不需為此UI refactor改寫既有migration。`result.json` B01～B16、DB 15/15、backup 4/4、cross-mode 12/12與QC 7/7均為historical baseline，新interaction artifact尚不存在。remote schema readiness仍BLOCKED，未套用remote migration、未deploy、未release；既有DEV-093與其他未提交變更保留。

## Documentation Map Update - 2026-08-28（DEV-094 免匯入直接會議速記 RD Implementation In Progress）

Spec Impact：`Compatible corrective addendum + intentional meeting-import interaction replacement`。使用者確認：只有正常新建 meeting draft 時直接聚焦內容編輯器，existing／recovery／conflict／dialog 不搶焦點；`速記` step 只聚焦、不暗中存草稿；`匯入` 保留第一格、使用次要樣式，預設一鍵控制顯示 `帶入上次會議後變更`，實際加入同看板「上一筆已發布且成功匯入的截止時間（不含）→本次點擊時間（含）」事件，首次回溯七天。低頻 `自訂日期` 可直接造成 gap／rollback 且不警告；成功只顯示 `已完成`。RD contract 已固定既有 `KnowledgeRecord.metadata.meetingProjectChangeImport` v1、draft batches／publish-only `effectiveCutoffAt`、stable event ID、exclusive start query、undo／AI／F5 recovery、ephemeral focus token、atomic no-commit error path與 WP-094-A～E；Supabase／local-test不需 migration，Firebase activity維持 explicit empty。`QA-DEV-094` 已固定 20 個 automated cases、8 個 rendered cases與 evidence paths，但產品、verifier、QA/QC、遠端及 release 均未執行。

| 文件／程式 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/specs/SPEC-020-record-workflow-redesign-with-project-change-import.md` | Authoritative addendum / RD Implementation Ready / Human Confirmed / implementation wiring landed | DEV-094／DEV-020 | 固定 metadata/API、cutoff algorithm、one-click transaction、undo／AI／recovery、focus、UI entry、逐檔 WP、provider／rollback與 error matrix；產品已依契約落地，完整 QA/QC 仍待執行。 |
| `ai-doc/dev_task.md` | RD Implementation In Progress / Human Confirmed / static＋pure＋browser smoke PASS / QA・QC NOT RUN | DEV-094 | 登錄不可變決策、RD entry contract、WP-094-A～E與 implementation evidence；不代表完整 QA/QC 或 release。 |
| `ai-doc/qa/QA-DEV-094-meeting-direct-note-and-delta-import.md` | QA Plan Ready / implementation smoke PASS / NOT RUN | DEV-094 | deterministic fixture、FMEA、TC-094-001～020、ROT-094-001～008、provider／focus／request-count／viewport與 evidence JSON；目前只有 static／pure／1440×900 smoke，未預填 QA PASS。 |
| `SPEC-023`、`QA-DEV-020`、`QA-DEV-023` | Existing authorities / meeting interaction superseded / work-log retained | DEV-094／DEV-023／DEV-020 | 已加 compatibility note，避免 RD 沿用舊 meeting 設定／preview／insert 驗收；歷史 PASS 不重寫，work-log 與 preserve regressions保留。 |
| `src/components/Records/RecordSidebar.tsx`、`src/components/Records/MeetingProjectChangeImportControl.tsx`、`src/store/useRecordStore.ts`、`src/utils/meetingRecordWorkflow.ts`、`src/utils/meetingProjectChangeImport.ts`、providers | Implementation landed / static 13＋pure 7＋1440×900／390×844 smoke PASS | DEV-094 | 新 meeting direct focus、`速記 -> focusContent`、meeting one-click／custom import、原子 append／metadata、publish-only cutoff與 exclusive boundary 已落地；完整 QA/QC、Firebase negative與 release仍待執行。 |

Execution boundary：DEV-094 已修改產品程式、provider boundary、static／browser verifier與 package command；未新增 schema／migration、未套用遠端、未 deploy、未 release。1440×900 browser smoke 使用既有 local-test runtime，未啟動新的 app server。

## Historical Update - 2026-08-28（DEV-093，已由 DEV-104 撤銷）

DEV-093曾定義收藏任務資產化，但從未Release，相關migration也未進入共享local／remote history。2026-09-04依使用者決策由DEV-104完整移除；舊實作與驗證細節只存在於Git歷史，不再是現行文件或產品authority。

現行authority：`SPEC-104-task-collection-feature-removal.md`、`QA-DEV-104-task-collection-feature-removal.md`、`QC-DEV-104-task-collection-feature-removal.md`。
## Documentation Map Update - 2026-08-27（DEV-092 會議紀錄側欄資訊精簡）

Spec Impact：`Intentional replacement`。依使用者瀏覽器 Comments 1–7 與後續留言，SPEC-020 原有功能說明入口視為歷史契約；現行側欄移除裝飾 icon、說明 modal、會議流程標題與輔助說明、各階段 icon／副標題、`AI選用`、`AI整理來源：任務變更` 摘要列與正常完成 checkpoint 常駐文案，新會議標題固定為「會議紀錄」，紀錄時間改為 24 小時制且不顯示上午／下午，會議標題與紀錄時間同列，內容編輯器填滿其他固定區塊後的剩餘高度並保留窄版最小高度，會議模式 `存草稿`／分享範圍控制列採單列緊湊版，會議流程階段列採緊湊高度並依可操作狀態提供 pointer／hover／不可操作游標，收合控制改用全域工作台同款方向並移到右側抽屜最左側、位於標題前，會議空白關聯任務不顯示摘要或 `選取任務` action，個人工作紀錄入口維持。保存失敗／衝突／暫停與保存中狀態、紀錄資料與未儲存防呆不變。DEV-092 狀態為 `Implemented / Local QA-QC PASS / 未 Release`。

| 文件／程式 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/specs/SPEC-020-record-workflow-redesign-with-project-change-import.md` | In sync | DEV-092／DEV-020 | 新增 UI 精簡 addendum，明確取代功能說明入口與空白摘要的歷史視覺契約。 |
| `RecordSidebar.tsx`、DEV-092 scripts | Implemented / Verified | DEV-092 | header、緊湊 workflow／控制列、內容編輯器剩餘高度 flex-fill、可操作游標／hover、AI整理來源列移除、標題／時間同列、空白任務狀態、收合／展開方向與 RWD 互動已落地。 |
| `QA-DEV-092`、`QC-DEV-092` | Executed / PASS | DEV-092 | static 43 checks、1440×900／390×844 rendered browser、內容區最小高度／控制列不重疊、互動、overflow 與 error sweep PASS。 |

## Documentation Map Update - 2026-08-27（DEV-091 工作台 Y 軸分隔線）

Spec Impact：`Compatible extension`。使用者要求調整未歸位／已歸位的 Y 軸版面並把喜好記錄在帳號；DEV-091 以單一水平 separator、18%～82% 比例、pointer／keyboard 操作與既有 account UI preference 路徑交付，不改 placement、task data、schema、permission 或 release。狀態為 `Implemented / Local QA-QC PASS / 未 Release`。

| 文件／程式 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/dev_task.md`、`SPEC-039` DEV-091 addendum | In sync / Local QA-QC PASS | DEV-091／DEV-039 | 固定比例式split、互動／A11y、帳號偏好、out-of-scope與release boundary。 |
| `TaskWorkbenchPanel.tsx`、task workbench／account preference modules | Implemented / Verified | DEV-091 | pointer move只更新UI、結束後保存；local cache＋`profiles.ui_preferences.layout.taskWorkbenchUnplacedRatio` hydration。 |
| `QA-DEV-091`、`QC-DEV-091`、DEV-091 scripts | Executed / PASS | DEV-091 | static 16 checks、1440×900／390×844 rendered、reload、keyboard、overflow、error sweep與DEV-039 regression PASS。 |
| `output/playwright/dev-091/*.png` | Human-inspected rendered evidence | DEV-091 | 桌機／窄版分隔線、兩區幾何與無重疊／裁切證據。 |

## Documentation Map Update - 2026-08-26（DEV-090 預設全顯示與帳號看板篩選一致性）

Spec Impact：`Intentional replacement + corrective follow-up`。使用者確認未設定篩選時必須顯示全部任務，主動篩選喜好歸屬個人帳號並按看板隔離；production 診斷同時證實現行 uid-only 本機偏好與清單／心智圖逐層 predicate 會造成同看板跨模式結果不一致。DEV-090 已完成 default／v4 migration、專用 preference table與RLS、version-safe repository、獨立store、五模式canonical projection、互斥visible states及local automated QA-QC；狀態為 `Implemented / Local QA-QC PASS / Not Released / Release Gate Required`。本狀態不授權 remote migration、正式資料、deploy 或 release。

| 文件 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/dev_task.md` | Implemented / Local QA-QC PASS / Not Released | DEV-090／DEV-039 | WP1～WP6與驗收清單完成；正式上線仍須獨立release gate。 |
| `ai-doc/specs/SPEC-039-task-filter-core-and-workbench-profiles.md` | Authoritative Addendum / Implemented / Local QA-QC PASS | DEV-090／DEV-039 | v4 state、table/RLS、repository、legacy reset、consumer matrix、failure recovery與release boundary已落實。 |
| `ai-doc/decisions/ADR-045-account-board-task-filter-preferences.md` | Accepted / Implemented / Local QA-QC PASS | DEV-090 | 專用 `account_board_task_filter_preferences`、exact-scope cache、unknown-version guard與五模式ownership已實作。 |
| `ai-doc/qa/QA-DEV-090-default-show-all-account-board-filter-consistency.md` | Executed / Local Automated QA PASS / QC PASS | DEV-090 | source/model、isolated PostgreSQL grants/RLS、五模式browser、failure feedback、viewport與targeted regressions全部PASS。 |
| `ai-doc/qc/QC-DEV-090-default-show-all-account-board-filter-consistency.md` | Local Automated QC PASS / Release Gate Required | DEV-090 | 彙整source boundary、DB/UI artifacts、第一次B18反例與修正後重跑結果；明確維持Not Released。 |
| task-filter core/store/projection、五模式 consumers、Supabase adapter/types/migration、DEV-090 scripts | Implemented / Verified Locally | DEV-090 | forward-only migration與client已完成；production target、migration apply、deploy與smoke待獨立release gate。 |

## Documentation Map Update - 2026-08-26（DEV-089 Production Reopen／Scope-safe Placement Command）

Spec Impact：`Compatible corrective amendment + Intentional replacement`。2026-08-26 production 證實「未歸位→看板」在 RPC 前因 parent-only root bucket 混入其他 workspace／board siblings 而被 ownership boundary guard 拒絕；先前 Local／TEST／單向 Level 3 PASS 降為歷史 baseline。SPEC-089 Rework 1 保留原子性與失敗保留 invariants，以共用 `MoveTaskSubtreeCommand v2`＋server canonical ordering 取代跨 ownership generic node batch／client sibling patches。2026-08-26 已完成RD local實作、1,000-fixture property、可丟棄PostgreSQL transaction harness與desktop/mobile rendered UI；Supabase TEST、Level 3及production仍stop-ship。

| 文件／程式 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/dev_task.md` | Rework 1 RD Implemented / Local QA-QC PASS / P0 Stop-Ship | DEV-089 | 原 DEV 重啟、不另建重複 DEV；登錄 production error、root cause、WP1-WP6、local evidence、QA/QC acceptance與 release re-entry boundary。 |
| `ai-doc/reports/CAPA-20260825-task-placement-disappears-on-mobile.md` | Reopened / RD Local Correction PASS / Effectiveness Pending | DEV-089／CAPA-20260825-01 | 保留來源未遺失的 containment；CA/PA local evidence已完成，Supabase TEST、Level 3、Level 4、T+7/T+30仍待執行。 |
| `ai-doc/specs/SPEC-089-authoritative-task-placement-transaction.md` | Authoritative / Rework 1 RD Implemented / Local PASS | DEV-089／DEV-086 | 固定 `PlacementScope`、command/canonical response、v2 RPC、server locks/order、exactly-one-source postcondition、UI Entry Contract、AC與release boundary。 |
| `ai-doc/qa/QA-DEV-089-authoritative-task-placement-transaction.md` | Local source/property/UI PASS / TEST-Level 3 NOT RUN | DEV-089 | 1,000 randomized property、local DB harness與desktop/mobile雙向通過；Supabase DB01-DB04完整矩陣、Level 3/4仍不可替代。 |
| `ai-doc/qc/QC-DEV-089-authoritative-task-placement-transaction.md` | RD Local Rework PASS / Production Known FAIL | DEV-089 | local return evidence可交下一階段；production既有反例仍有效，禁止在TEST/Level 3/Level 4前解除stop-ship。 |
| `taskPlacementCommand.ts`、`taskDropIntent.ts`、`taskDragCommit.ts`、`placementTransaction.ts`、`useWbsStore.ts`、Supabase service/types | Implemented / Local PASS | DEV-089 | discriminated ownership＋scope-safe index、shared desktop/mobile v2 command、canonical result store owner、fallback compensation與v2 provider adapter。 |
| `20260826083940_dev_089_scope_safe_task_placement_command.sql` | Created / Local PostgreSQL Harness PASS / TEST NOT APPLIED | DEV-089 | forward-only ledger amendment、v2 RPC、deterministic scope locks、dense order、exactly-one-source/canonical postconditions與explicit grants；既有 `20260825093621`未改寫。 |
| `scripts/verify-dev-089-*`、DEV-086 browser regression | Static + 1,000 Property + Local DB/UI PASS / Level 3-4 NOT RUN | DEV-089 | desktop、390×844、320×844雙向/跨工作區與failure containment通過；Supabase ledger/reload/concurrency仍須同artifact Level 3/4。 |

## Historical Snapshot - 2026-08-25（DEV-089／CAPA-20260825-01；已被 2026-08-26 production reopen 取代）

歷史 Spec Impact：`Intentional replacement`。本節只保存當日 evidence，不代表目前狀態；目前權威結論以正上方 2026-08-26 update 為準。當時 SPEC-089 取代 SPEC-086 的 optimistic failure recovery：看板 WBS 與帳號級未歸位之間必須先完成 idempotent canonical transaction，再收斂 local placement；failure 保留完整來源子樹。新增 operation ledger／RPC migration、手機 fault injection 與 exactly-one-source release gate；TEST DB01-DB03 與單向 Level 3 當時通過。

| 文件／程式 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/reports/CAPA-20260825-task-placement-disappears-on-mobile.md` | TEST DB01-DB03 + Level 3 PASS / Production effectiveness pending | DEV-089／CAPA-20260825-01 | 記錄跨裝置分歧、五層 root cause、containment、Correction／CA／PA、DB03 rejection matrix 與 T+7／T+30 effectiveness threshold。 |
| `ai-doc/specs/SPEC-089-authoritative-task-placement-transaction.md` | Authoritative / RD Implemented / Local QA-QC PASS | DEV-089／DEV-086 | 固定 await-before-local、exactly-one-source、exact subtree、idempotency、pending、failure、security 與 release boundary。 |
| `ai-doc/qa/QA-DEV-089-authoritative-task-placement-transaction.md`、`ai-doc/qc/QC-DEV-089-authoritative-task-placement-transaction.md` | Local PASS / TEST DB01-DB03 PASS / Level 3 PASS / 未 Release | DEV-089 | FMEA、source contract、390×844 mobile fault injection、TEST transaction/RLS/rejection matrix、authenticated preview smoke 與 production 未執行邊界。 |
| `placementTransaction.ts`、`useWbsStore.ts`、`taskDragCommit.ts`、`TaskPlacementPendingIndicator.tsx` | Implemented / Local PASS | DEV-089 | awaited durable commit、pending source stability、desktop/mobile failed result、success effects only 與共用 compact spinner。 |
| `20260825093621_dev_089_transactional_task_workbench_placement.sql`、`taskWorkbenchUnplacedService.ts` | TEST Applied `20260825125421` / Production migration pending | DEV-089 | owner operation ledger、RLS/grants、full-subtree transaction RPC、與 client 一致的 configurable `move_task` capability、row lock、fail-safe link/dependency guard、same-ID retry；TEST ACL/RLS/readback 與 backup evidence 已完成，production 未套用。 |
| `scripts/verify-dev-089-*`、`output/playwright/dev-089/mobile-placement-failure-retains-source.png` | Static + Browser + TEST DB01-DB03 + Level 3 PASS | DEV-089 | 手機 fault 後 source=3、destination duplicate=0、parents preserved、roll-up=0、pending/transient=0、page error=0；authenticated preview 看板→未歸位與 reload 通過，DB03 rejection 後 fixture=0。 |

## Documentation Map Update - 2026-08-25（DEV-088 任務生命週期）

Spec Impact：`Intentional replacement`。使用者採用 `完成／取消完成 → 封存 → 永久刪除`；SPEC-088 成為任務生命週期 authoritative source。DEV-029／038／070 的「刪除任務＝isArchived」舊語意保留為歷史，active task surfaces 改為封存，永久刪除只在目前看板回收桶。

| 文件／程式 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/specs/SPEC-088-task-lifecycle-complete-archive-delete.md` | RD Implemented / QA-QC PASS / 未 Release | DEV-088 | 固定完成、封存、還原、永久刪除狀態轉換、權限、失敗與驗收契約。 |
| `ai-doc/qa/QA-DEV-088-task-lifecycle-complete-archive-delete.md` | Executed / PASS | DEV-088 | P0/P1 FMEA、static、browser、dependency round trip、hard-delete reload、錯誤與 viewport gate。 |
| `ai-doc/qc/QC-DEV-088-task-lifecycle-complete-archive-delete.md` | PASS / local-test | DEV-088 | 完成切換、封存還原、failure injection、永久刪除、桌機／手機 rendered evidence 與 regression 結論。 |
| `SPEC-029`、`SPEC-038`、`SPEC-070` | Intentional replacement addendum | DEV-088／DEV-029／DEV-038／DEV-070 | 舊刪除 terminology 與 action key 被 archive semantics 取代；schema 與 permission source 不變。 |
| `ai-doc/dev_task.md` | RD Implemented / QA-QC PASS / 未 Release | DEV-088 | 本機 RD／QA／QC 已完成；不含 deploy、production data 或 release。 |

## Documentation Map Update - 2026-08-25（DEV-087 跨模式任務階層縮排一致化）

Spec Impact：`Intentional replacement / cross-view consolidation`。依使用者明確指示，以 `SPEC-001` 的共用 spacing contract 統一看板 L3+、清單、甘特與日曆左側清單的每層增量：desktop `6px`、≤767px `5px`。各模式保留原本 base inset、字級、列高、卡片內距與操作面；DEV-081 的 mobile large `35px` indent 舊例外被此決策取代，A/B 仍保留其餘 2.5x 閱讀與操作幾何。

| 文件／程式 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/dev_task.md`、`SPEC-001`、`SPEC-081`、`SPEC-086` | In sync / QA-QC PASS / 未 Release | DEV-087／DEV-001／DEV-081／DEV-086 | 固定單一 `--task-hierarchy-indent`、6px／5px breakpoint、各 surface base inset 與 DEV-081 明確例外。 |
| `src/index.css`、`KanbanChecklist.tsx`、`WbsNodeItem.tsx`、`SharedTaskSidebar.tsx`、`GanttView.tsx`、`CalendarView.tsx` | Implemented / Rendered PASS | DEV-087 | 四模式共用 depth increment；甘特／日曆展開鍵與 leaf placeholder 同為 18px，避免最後一層額外漂移 2px。 |
| `scripts/verify-dev-087-*`、`output/playwright/dev-087/result.json` | Static 9/9 + Browser 8/8 PASS | DEV-087 | 1440×900／760×900 逐層量測 computed padding 與 title X：全數 6px／5px；body overflow=0、console/page error=0，八張截圖已人工目視。 |
| `scripts/verify-dev-081-*`、`scripts/verify-dev-086-*` | Regression PASS | DEV-081／DEV-086／DEV-087 | DEV-081 static 32/32、browser 10/10（compact/large=5px、desktop=6px）；DEV-086 static／browser PASS，工作台 6px／5px 與跨看板流程維持。 |

## Documentation Map Update - 2026-08-25（DEV-086 全域工作台子樹暫存／跨看板搬移）

Spec Impact：`Intentional replacement`。全域工作台未歸位區升級為帳號級跨工作區 staging surface：桌機 pointer 與手機長按 touch 都可把看板完整子樹放入未歸位，切換目的看板後再整棵歸位；parent links、task ID 與單一 batch／undo 邊界保留。兩端拖曳 presenter 直接使用看板既有 `KanbanInsertionMarker` 顯示 append 落點，零高度 overlay 不推動清單。已歸位列仍唯讀不可拖；手機不新增 subtree hover，也不開放清單／甘特／日曆模式。不改 schema、API、permission 或 release。

| 文件／程式 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/dev_task.md` | RD Implemented / QA-QC PASS / 未 Release | DEV-086／DEV-039／DEV-053／DEV-065 | 記錄全域 staging、根因、子樹不變量、UI 決策、證據、runtime 與 non-release boundary。 |
| `ai-doc/specs/SPEC-086-task-workbench-subtree-staging.md` | Authoritative / Implemented / QA-QC PASS | DEV-086 | 固定來源／目的矩陣、跨工作區範圍、parent links、批次與 persistence order、placed no-drag、共用 append 定位線、mobile inclusion／exclusion 與 15 項 AC。 |
| `ai-doc/qa/QA-DEV-086-task-workbench-subtree-staging.md`、`ai-doc/qc/QC-DEV-086-task-workbench-subtree-staging.md` | Executed / QA PASS / QC PASS | DEV-086 | FMEA、static、desktop pointer、390px／320px 原生 touch、geometry、storage、負向邊界與 runtime evidence。 |
| `taskSubtreePlacement.ts`、`taskDragCommit.ts`、`placementModel.ts`、`taskWorkbenchUnplacedService.ts`、`useWbsStore.ts` | Implemented / Static + browser PASS | DEV-086 | pure subtree updates、parentId round-trip、單一 batch／undo、leaves-first／root-first 與目的先存來源後刪。 |
| `BoardView.tsx`、`TaskWorkbenchPanel.tsx`、`taskDragTargetAdapter.ts`、`taskDragCommit.ts`、`TaskDragPresenter.tsx`、`KanbanInsertionMarker.tsx`、`index.css` | Implemented / Rendered PASS | DEV-086 | desktop／mobile 共用 staging target、subtree commit 與零高度 marker；desktop 保留 subtree hover，mobile 明確不導入；placed rows 仍無 drag surface。 |
| `scripts/verify-dev-086-*`、`output/playwright/dev-086/*.png` | Static + Browser PASS | DEV-086 | desktop pointer＋390px／320px touch 完成 board→unplaced；390px 再完成 workspace A／board A→workspace B／board B；三節點、parent links、marker lifecycle、cleanup 與 RWD 通過。 |

## Documentation Map Update - 2026-08-25（DEV-085 關聯線方向搖桿／DEV-077 意圖更正）

Spec Impact：`Compatible correction / restore original relationship control intent`。使用者澄清 DEV-077 原意只刪除控制 UI 多畫的一條中央線，不是移除控制臂與方形控制點；DEV-085 恢復兩條端點控制臂與兩個可獨立拖曳的方形方向搖桿，同時維持中央 guide=0、舊重複 controls=0。2026-08-25 follow-up 再固定兩端各自貼齊所屬分支外側框線，舊 anchor `xRatio` 不得把端點拉回內側。未改 schema、API、permission、relationship identity 或 release。

| 文件／程式 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/dev_task.md` | RD Implemented / QA-QC PASS / 未 Release | DEV-085 / DEV-077 / DEV-027 | 記錄使用者澄清、歷史誤讀不計交付、現行契約、rendered evidence、runtime 與 non-release boundary。 |
| `ai-doc/specs/SPEC-085-mindmap-relationship-direction-joysticks.md` | Authoritative / Implemented / QA-QC PASS | DEV-085 | 固定 selected-only controls、兩端 arms／joysticks、中央 guide 排除、首拖 fallback、persistence、zoom、input isolation、端點外側框線與 12 項 AC。 |
| `ai-doc/qa/QA-DEV-085-mindmap-relationship-direction-joysticks.md`、`ai-doc/qc/QC-DEV-085-mindmap-relationship-direction-joysticks.md` | Executed / QA PASS / QC PASS | DEV-085 | failure-first、static、browser、FMEA、人工截圖、visible-error、responsive 與 runtime ownership 證據。 |
| `ai-doc/specs/SPEC-077-mindmap-relationship-redline-cleanup.md`、`ai-doc/qa/QA-DEV-077-mindmap-relationship-redline-cleanup.md` | Corrected / historical misread superseded | DEV-077 / DEV-085 | 現行意圖只刪除 `control-1 → control-2` 中央導引線；舊「所有 controls=0」artifact 僅保留稽核用途。 |
| `mindMapGeometry.ts`、`mindMapOverlayPaths.ts`、`MindMapRelationshipOverlay.tsx`、`MindMapRelationshipInteractionLayer.tsx`、`MindMapView.tsx`、`mindMapRelationshipCommands.ts` | Implemented / Static + rendered PASS | DEV-085 | 兩端依各自 branch direction 貼齊外側框線並保留 anchor Y；兩條 control arms、兩個 28px accessible joystick hit targets、72px 預設 control offset 上限、44px transparent hit window、Bezier 中點／切線置中、完整 click 選取、fallback pair、snapshot rollback 與持久化。 |
| `scripts/verify-dev-085-*.{mjs,js}`、`output/playwright/dev-085-mindmap-relationship-direction-joysticks/result.json` | Static 9/9 + Browser PASS | DEV-085 | selected counts=`2/2/2/0/0`；右→左 fixture 即使保存反向 xRatio，兩端外框誤差皆 `0.0044px`；曲線後 window centerline 距 path `0.24px`、中心與 18px edge-tolerance true click、拖曳／重載／非主按鍵／Escape／zoom／1024／390 與 error sweep通過。 |

## Documentation Map Update - 2026-08-24（DEV-081 `4a947ef` Regression CAPA；縮排數值已由 DEV-087 取代）

Spec Impact：`Compatible correction`。恢復共用 `KanbanChecklist` 的全 viewport 階層縮排，手機只覆寫倍率 token；補齊 desktop hierarchy geometry gate，未新增分支元件、資料變更或 release 行為。

| 文件／程式 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `src/index.css`、`src/components/Wbs/KanbanChecklist.tsx` | Historical correction / consumer retained / values superseded by DEV-087 | DEV-081 / DEV-063 / DEV-087 | 當時恢復全域 depth consumer；`14px／35px` 歷史數值已被現行 desktop 6px／narrow 5px 共用增量取代。 |
| `scripts/verify-dev-081-mobile-kanban-dual-scale-pinch.ts` | Static 32/32 PASS | DEV-081 | 防止 depth consumer 再次只存在 mobile media 內。 |
| `scripts/verify-dev-081-mobile-kanban-dual-scale-pinch-browser.pw.js` | Updated / 10/10 PASS | DEV-081 / DEV-087 | 同一卡片量測 depth 0／1 computed padding 與 title X delta；現行 compact／large=5px、desktop=6px。 |
| `ai-doc/dev_task.md`、`SPEC-081`、`QA-DEV-081` | CAPA / audit recorded | DEV-081 | 記錄 `4a947ef` 146-file 盤點、唯一確認產品回歸、QA coverage defect、change-isolation risk 與真實畫面 3-mode evidence。 |

## Documentation Map Update - 2026-08-24（DEV-084 Implemented／QA-QC PASS／非主按鍵隔離）

Spec Impact：`Compatible correction / raw-input isolation`。新增單一 pure primary-pointer eligibility guard，修正中鍵／右鍵被 sensor或 scattered handler誤解為左鍵語意的實作漂移；不改 Interaction Kernel profile、task／relationship資料、schema、API、permission、mobile gesture或release。心智圖中鍵 pan、右鍵 menu、左鍵、鍵盤與 primary touch／pen均為必守 regression boundary。ADR不新增；DEV-084直接落實ADR-043既有 `Raw Input → Trigger Normalizer`。

| 文件／權威 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/dev_task.md` | RD Implemented / QA-QC PASS / 未 Release | DEV-084 / DEV-070 | 記錄五類缺口已修正、pure helper、逐檔 owner、S0～S5、rendered evidence、Calendar local fixture、required regression與local-only execution boundary。 |
| `ai-doc/specs/SPEC-084-primary-pointer-button-isolation.md` | Authoritative RD Contract / Implemented / QA-QC PASS | DEV-084 | 固定button／pointer矩陣、root cause、safe/excluded入口、typed API、逐檔patch、12項AC、artifact與完整 verification evidence；physical mobile supplemental boundary 明確標示。 |
| `ai-doc/qa/QA-DEV-084-primary-pointer-button-isolation.md` | Executed / QA PASS / QC PASS | DEV-084 | 14項FMEA、8項static／pure、DEV-084 rendered 13/13、required DEV-028／029／046／053／054／070／076／077／DEV-017／resizable regression、1440／1024／390 boundary、data-sanity、visible-error與cleanup evidence。 |
| `ai-doc/specs/SPEC-070-cross-mode-interaction-policy-kernel.md`、`ai-doc/decisions/ADR-043-cross-mode-interaction-policy-kernel.md` | Existing architecture authority / Compatible | DEV-070 / DEV-084 | semantic dispatch API不變；raw button eligibility在進入 `pointer.primary`前fail closed，補齊既有Normalizer前置不變量。 |
| `ai-doc/specs/SPEC-053-task-drag-muscle-memory-consistency.md`、`SPEC-077-mindmap-relationship-redline-cleanup.md` | Existing behavior authority / Regression required | DEV-053 / DEV-077 / DEV-084 | 保留8px mouse drag、keyboard/mobile owner、既有 middle canvas pan與relationship左鍵endpoint行為。 |
| `src/interactions/pointerActivation.ts`、`src/hooks/useDragSensors.ts`、Gantt／三個panel resizer、Mindmap relationship layer、三個modal backdrop | Implemented / Static + rendered evidence PASS | DEV-084 | 共用 primary guard 已在第一個 side effect 前接入五類 owner；artifact `output/playwright/dev-084-primary-pointer-isolation/result.json`，Calendar local fixture rendered PASS；physical mobile維持 supplemental Not Run。 |

## Documentation Map Update - 2026-08-26（DEV-083 Released／Permanent Credential Unrecoverable Policy／P2不採用）

Spec Impact：`Compatible extension`。保留 ADR-037 的 ProJED production、ProJED-TEST staging／test
與 Firebase `level3-smoke` 分工；P0固定production public/server env隔離、sealed artifact與OAuth callback
fail-closed，P1固定單一`release:production`的prepare／candidate／activate phase。P2 CI/IAM防繞過由使用者
明確不採用。2026-08-26使用者確認 DEV-083 retired credential set 永久不可回收：strict gate 對該 set 的缺值採 project-bound policy waiver；exact sealed artifact、candidate、remote provenance、activation與canonical smoke均保留。

| 文件／權威 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/dev_task.md` | Released / Permanent Credential Unrecoverable Policy | DEV-083 / Release Governance | 記錄release identity、candidate/live evidence、回滾點、policy waiver、accepted residual risk與下一步。 |
| `ai-doc/specs/SPEC-083-production-release-environment-integrity.md` | Implemented / Released / Permanent Policy Recorded | DEV-083 | 固定P0＋P1契約；DEV-083 retired credential set 缺值時由 project-bound policy 取代找回要求，P2仍排除。 |
| `ai-doc/qa/QA-DEV-083-production-release-environment-integrity.md` | Candidate＋Activation＋Canonical PASS / Permanent Credential Policy | DEV-083 | 保留QA-083-06～12實際結果、policy evidence、candidate／activation／authenticated smoke與證據邊界。 |
| `ai-doc/decisions/ADR-037-fixed-test-environment-and-level3-release-gate.md` | Existing Authority / Compatible Extension | DEV-083 / Release Governance | TEST／Level 3決策維持；DEV-083不更換provider、Level 3 authority或activation ownership，ADR不需修改。 |
| `scripts/release/*`、`scripts/load-server-verification-env.mjs`、`scripts/p7-release-gate.mjs`、`scripts/p8-*.mjs`、`scripts/verify-dev-083-layer2.mjs` | Implemented / Local Gate PASS | DEV-083 | production contract、isolated envDir、sanitized preview/browser child、sealed artifact、full-manifest remote hash、project-bound permanent credential policy、credential evidence mode、OAuth safe-cancel、Layer2 browser provenance、live-channel-only snapshot與三 phase release orchestration。 |
| `scripts/load-local-env.mjs`、`vite.config.js`、`package.json`、`.env.production`、`.env.test.example` | Implemented / Boundary PASS | DEV-083 | local/test loader拒絕production profile；Vite sealed envDir；build與release命令已收斂到DEV-083入口。 |
| `scripts/migrate-test-env-profile.mjs` | Fail-closed / Human choice pending | DEV-083 | 只搬移release-controlled test keys；偵測 `.env.local`／`.env.test.local` conflict 時不覆寫、不輸出值；目前 `VITE_DATA_BACKEND` conflict 已被阻擋。 |
| Firebase live version `ca48cc7d514432d8`／release `20260821144058-509110` | Released / Canonical Smoke PASS | DEV-083 | commit `4ee8bf8`、39/39 remote hashes、release-meta、OAuth與authenticated smoke PASS；previous version `93c2a80ddc1a798e`保留為rollback reference。 |

## Documentation Map Update - 2026-08-20（DEV-082 看板多人即時同步 Local QA-QC PASS / Remote Gate Pending）

Spec Impact：`Intentional extension`。沿用既有 Supabase Postgres Changes、RLS 與 optimistic write，補齊 publication、初始讀取／訂閱 race closure、single-flight + trailing refresh、tag assignment／hard DELETE coverage，以及 online／visibility recovery；不新增 UI、presence、CRDT、欄位鎖或正式環境操作。本地契約與 rendered app 通過，remote migration／two-user smoke 尚未執行。

| 文件 / 程式 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/dev_task.md` | Local Implemented / QA-QC PASS / Remote Gate Pending | DEV-082 / DEV-026 / DEV-036 | 記錄效用決策、範圍、實作、證據、runtime 與 non-release boundary。 |
| `ai-doc/specs/SPEC-082-board-realtime-collaboration.md` | Implemented / Local QA-QC PASS / Authoritative | DEV-082 | 固定 publication、race closure、single-flight、DELETE／tag、failure recovery、conflict 與 release 契約。 |
| `supabase/migrations/20260820080310_board_realtime_collaboration.sql` | Local Migration Ready / Remote Not Applied | DEV-082 | 可重複將現行 realtime channel tables 加入 `supabase_realtime`；RLS 不變。 |
| `src/utils/coalescedAsyncRefresh.ts` | Implemented / Pure Verifier PASS | DEV-082 | 40ms burst 合併、single in-flight、one trailing read、cleanup cancellation。 |
| `src/hooks/useSupabaseSync.ts`、`useTagSync.ts`、`useMemberSync.ts` | Implemented / Typecheck + Lint + Build PASS | DEV-082 | active board／tag／member channel race closure、錯誤診斷、online／visibility recovery 與 bounded reload。 |
| `scripts/verify-dev-082-board-realtime-sync.ts` | Executed / PASS | DEV-082 | 驗證 scheduler concurrency、cleanup、subscription／DELETE／tag 與 publication contract。 |
| `output/playwright/dev-081-mobile-kanban-dual-scale-pinch/result.json` | Rendered Regression 9/9 PASS | DEV-081 / DEV-082 | 390×844、844×390、1024×768；console／page／network errors=0。 |

## Documentation Map Update - 2026-08-20（DEV-081 手機看板 A／B 2～3 倍閱讀尺寸 Implemented / Automated UI PASS）

Spec Impact：`Compatible extension`。保留 mobile Pan-First 與 task drag authority，新增看板局部 A=`1.0`／B=`2.0～3.0`（預設 `2.5`）顯示模式、單一 pinch 仲裁器、可見 fallback toggle 與 account/device-scoped UI preference；不改 domain data、schema、API、permission 或 release。S0～S4 已實作，9-case browser smoke PASS；完整 QA matrix 與 physical gate 尚未完成。

| 文件 / 權威 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/dev_task.md` | Implemented / Automated UI PASS（9 cases）/ Physical Pending | DEV-081 / DEV-001 / DEV-029 | 記錄2～3倍Human Decision、S0～S4實作、QA evidence、停止條件與non-release boundary。 |
| `ai-doc/specs/SPEC-081-mobile-kanban-dual-scale-pinch.md` | Implemented / Automated UI PASS / Authoritative | DEV-081 | 固定repo/file owner、typed contract、local preference、CSS tokens、pinch／anchor／drag cancel演算法、逐檔patch、slice、recovery、commands與evidence。 |
| `ai-doc/qa/QA-DEV-081-mobile-kanban-dual-scale-pinch.md` | Executed smoke / 9-case PASS / Full matrix + Physical Pending | DEV-081 | 21項FMEA、S0～S4 gate、20項planned browser cases、9-case artifact、acceptance traceability、physical gate與UI-only boundary。 |
| `src/features/kanbanViewSize/*`、`src/App.tsx`、`src/components/MainLayout.tsx`、`src/components/BoardView.tsx` | Implemented / Typecheck + Browser PASS | DEV-081 | 本機帳號偏好／provider、可見toggle、board root、pinch request與anchor adapter。 |
| `src/hooks/useMobilePanBroker.ts`、`useLongPress.ts`、`useTouchTapGuard.ts`、`src/components/Wbs/taskDrag/useTaskDragSession.ts`、`src/index.css` | Implemented / Browser PASS | DEV-081 / DEV-029 / DEV-054 | 單一multi-touch仲裁、defense-in-depth、零提交drag cancel與board-scoped 2.5倍layout tokens。 |
| `scripts/verify-dev-081-mobile-kanban-dual-scale-pinch.ts`、`...-browser.pw.js` | Implemented / PASS | DEV-081 | pure/static contract與AI UI-only rendered verifier；primary artifact固定`output/playwright/dev-081-mobile-kanban-dual-scale-pinch/result.json`。 |
| `ai-doc/specs/SPEC-029-mobile-pan-first-touch-interactions.md`、`ai-doc/qa/QA-DEV-029-mobile-pan-first-touch-interactions.md` | Existing behavior authority / unchanged | DEV-029 / DEV-081 | 單指 pan／tap／long-press 仍是基準；第二指只透過集中仲裁器提升 owner。 |
| `ai-doc/specs/SPEC-054-mobile-task-drag-precision.md`、`ai-doc/qa/QA-DEV-054-mobile-task-drag-precision.md` | Existing drag regression authority / unchanged | DEV-054 / DEV-081 | active drag＋第二指必須零提交取消；browser PASS 不取代 iOS／Android physical evidence。 |

## Documentation Map Update - 2026-08-20（DEV-079 心智圖右鍵選單建立關聯線 Implemented / QA-QC PASS）

Spec Impact：`Intentional extension / mindmap-only context-menu action`。心智圖 task 右鍵選單新增「建立關聯線」，以右鍵節點作為 source，沿用既有 relationship draft／target／inline label／Escape 流程；非心智圖 menu 排除，不涉及 schema、storage、API、permission model 或 release。

| 文件 / 程式 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/dev_task.md` | DEV-079 Implemented / QA-QC PASS / 未 Release | DEV-079 / DEV-027 | 記錄 context-menu action scope、event routing、既有 relationship flow reuse 與 local-only release boundary。 |
| `ai-doc/specs/SPEC-079-mindmap-context-menu-create-relationship.md` | Implemented / QA-QC PASS | DEV-079 | 固定 mindmap-only action、source／target／label／Escape、permission guard 與 responsive acceptance。 |
| `ai-doc/qa/QA-DEV-079-mindmap-context-menu-create-relationship.md` | Executed / QA PASS / QC PASS / 未 Release | DEV-079 | static 6/6、browser interaction／390 boundary、engineering gates 與 error sweep。 |
| `src/interactions/task/types.ts`、`taskActionCatalog.ts`、`profiles.ts`、`TaskActionMenu.tsx` | Implemented / QA-QC PASS | DEV-079 | 新增 action contract、catalog label／icon、mindmap-only profile 與 menu rendering。 |
| `src/components/GlobalContextMenu.tsx`、`src/components/MindMap/MindMapView.tsx`、`src/utils/taskInteractions.ts` | Implemented / QA-QC PASS | DEV-079 | 右鍵 action 透過 DOM event 啟動既有 relationship draft selection，並保留 task selection。 |
| `scripts/verify-dev-079-mindmap-context-menu-create-relationship.mjs`、`...-browser.pw.js` | Executed / PASS | DEV-079 | static 6/6；artifact 證明 source／target／label／Escape／board exclusion、390 overflow=0 與無錯誤。 |

## Documentation Map Update - 2026-08-20（DEV-078 心智圖工具列新增入口與快捷提示清理 Implemented / QA-QC PASS）

Spec Impact：`Intentional replacement / mindmap-only visual cleanup`。依 Browser Comment 1、Comment 2 移除心智圖工具列「新增任務」與快捷鍵提示；保留空畫布首個任務 fallback、Enter／Tab／Delete、關聯線與縮放控制，不涉及 schema、API、permission 或 release。

| 文件 / 程式 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/dev_task.md` | DEV-078 Implemented / QA-QC PASS / 未 Release | DEV-078 / DEV-027 | 記錄 toolbar cleanup scope、keyboard／empty-state compatibility、artifact 與 local-only release boundary。 |
| `ai-doc/specs/SPEC-078-mindmap-toolbar-cleanup.md` | Implemented / QA-QC PASS | DEV-078 | 固定 toolbar 元素移除與保留 controls、keyboard、empty-state、responsive acceptance。 |
| `ai-doc/qa/QA-DEV-078-mindmap-toolbar-cleanup.md` | Executed / QA PASS / QC PASS / 未 Release | DEV-078 | static 5/5、1440／1024／390 browser matrix、Enter browser + Tab／Delete source regression 與 visible-error gate。 |
| `src/components/MindMap/MindMapToolbar.tsx`、`MindMapView.tsx` | Implemented / QA-QC PASS | DEV-078 | 移除 toolbar create-task button／hint 與不再使用的 props；保留 relationship／zoom owner。 |
| `scripts/verify-dev-078-mindmap-toolbar-cleanup.mjs`、`...-browser.pw.js` | Executed / PASS | DEV-078 | static 5/5；artifact 證明三 viewport 的 DOM absence、keyboard regression、無錯誤與無 overflow。 |

## Documentation Map Update - 2026-08-20（DEV-077 歷史紀錄；2026-08-25 由 DEV-085 更正）

Spec Impact：`Corrected by DEV-085`。原段落把「刪除多畫的一條線」誤讀成移除全部控制臂與方形控制點；使用者已澄清現行意圖只移除 `control-1 → control-2` 中央導引線，兩側 `endpoint → control point` arms 與 square direction joysticks 必須保留。既有 `geometry.controlPoints` storage shape 與 path builder 相容性維持，不涉及 schema、API、permission 或 release。

| 文件 / 程式 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/dev_task.md` | Historical misread / superseded by DEV-085 | DEV-077 / DEV-085 / DEV-027 | 舊實作不計入現行交付；更正後 scope、證據與完成狀態見 DEV-085。 |
| `ai-doc/specs/SPEC-077-mindmap-relationship-redline-cleanup.md` | Corrected | DEV-077 / DEV-085 | 只移除中央 control guide；保留 endpoint、arms、square joysticks、path 與 label。 |
| `ai-doc/qa/QA-DEV-077-mindmap-relationship-redline-cleanup.md` | Corrected / old artifact historical only | DEV-077 / DEV-085 | 舊「controls 全 0」只證明誤讀契約，不作現行 acceptance；現行 browser evidence 見 QA/QC-DEV-085。 |
| `src/components/MindMap/MindMapRelationshipOverlay.tsx`、`MindMapRelationshipInteractionLayer.tsx`、`MindMapView.tsx` | Restored / QA-QC PASS under DEV-085 | DEV-077 / DEV-085 | 中央 guide 仍移除；兩條 control arms 與兩個 direction joysticks 已恢復。 |
| `scripts/verify-dev-077-mindmap-relationship-redline-cleanup.mjs`、`...-browser.pw.js` | Corrected / PASS | DEV-077 / DEV-085 | 更正後 static 6/6 驗證 endpoint=2、arm=2、joystick=2、center guide=0、legacy duplicate=0。 |

## Documentation Map Update - 2026-09-03（DEV-076 心智圖左鍵抓取畫布平移撤回）

Spec Impact：`Reverted / abandoned by user`。使用者明確要求放棄並復原 DEV-076；現行產品移除 desktop fine-pointer 空白畫布左鍵 direct pan，保留既有中鍵 velocity pan、DEV-074 單一 viewport／Scene、DEV-073 quick-title、task／relationship interaction owner 與 SPEC-029 mobile boundary。原始 pure/static 與 rendered evidence 保留為歷史紀錄；本輪未release。

| 文件 / 程式 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/dev_task.md` | DEV-076 Reverted / Abandoned / 歷史紀錄 | DEV-076 / DEV-027 | 記錄撤回決策、復原範圍與歷史 evidence；不計入現行產品交付。 |
| `ai-doc/specs/SPEC-076-mindmap-left-mouse-canvas-pan.md` | Reverted / Historical only | DEV-076 | 保留原始 6px threshold、direct pan、owner boundary 與 recovery 規格作稽核，不代表現行契約。 |
| `ai-doc/qa/QA-DEV-076-mindmap-left-mouse-canvas-pan.md` | Reverted / Historical only | DEV-076 | 保留原始 FMEA、pure/static、rendered 與 regression evidence，不再作為現行驗收。 |
| `ai-doc/specs/SPEC-074-mindmap-single-scene-coordinate-system.md` | Existing architecture authority / DEV-076 amendment withdrawn | DEV-074 | 現行僅保留既有 middle pan 與唯一 viewport scroll authority；DEV-076 左鍵增補已撤回。 |
| `src/components/MindMap/mindMapPan.ts`、`MindMapView.tsx`、`MindMapCanvasShell.tsx`、`src/index.css` | Reverted / middle pan retained | DEV-076 | 移除 left-pan kernel、owner、lifecycle、telemetry 與 grab/grabbing CSS；中鍵 pan 保留。 |
| `scripts/verify-dev-076-mindmap-left-mouse-pan.ts`、`verify-dev-076-mindmap-left-mouse-pan-browser.pw.js` | Removed / Historical evidence retained | DEV-076 | 移除現行驗證入口與專用 verifier；既有 artifact 僅作歷史稽核。 |

## Documentation Map Update - 2026-08-20（Active Board Topbar 改名入口移除）

使用者明確要求降低誤觸寫入 Board metadata 的風險。`MainLayout` Active Board topbar 名稱已改為 display-only；Sidebar 受控 `F2`／右鍵改名與 owner/admin 權限邊界保留。DEV-030 static 11/11、browser PASS；本輪未涉及資料模型、API、權限或 release。

## Documentation Map Update - 2026-08-20（DEV-075 心智圖方向鍵快速巡覽效能 Implemented / QA-QC PASS）

Spec Impact：`Intentional replacement / horizontal navigation is side-aware and bridges the center`。DEV-075已落地model-derived O(1) navigation index、node-keyed private selection store、node ref registry、latest-only focus rAF與test-only telemetry；2026-08-20依使用者明確要求補上左右root雙向穿越中央看板名稱，中心維持非TaskNode、非selection owner。上下順序、interaction owner、quick-title與DEV-074 scene／geometry authority不變；真實鍵盤、效能、geometry、viewport與targeted regression均通過。ADR不需要；本輪未release。

| 文件 / 程式 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/dev_task.md` | DEV-075 Implemented / QA-QC PASS / 未 Release | DEV-075 / DEV-027 | 記錄authoritative package、S0～S4完成狀態、repo/dirty boundary、量化驗收、失敗修復、evidence與非release execution boundary。 |
| `ai-doc/specs/SPEC-075-mindmap-keyboard-navigation-performance.md` | Implemented / Contract Verified / Center Bridge Addendum | DEV-075 | 固定並驗證selection/navigation end-state、side-aware水平導航、中央橋接、typed API、telemetry、fixture、failure recovery與done gate。 |
| `ai-doc/qa/QA-DEV-075-mindmap-keyboard-navigation-performance.md` | Executed / QA PASS / QC PASS / 未 Release | DEV-075 | 已執行FMEA、50／200／500 fixture、真實鍵盤與burst、左右root雙向center bridge、latency／render／geometry、interaction owner、viewport與visible-error gate。 |
| `src/components/MindMap/MindMapView.tsx`、`MindMapNode.tsx`、`mindMapKeyboard.ts`、`mindMapNavigation.ts`、`mindMapSelectionStore.ts` | Implemented / QA-QC PASS | DEV-075 | 已移除方向鍵hot path的DOM掃描與View selection state，改由含side／root metadata的model index、keyed store、node registry及latest-only focus處理；中央標題不加入selection model。 |
| `scripts/verify-dev-075-mindmap-keyboard-performance.ts`、`verify-dev-075-mindmap-keyboard-performance-browser.pw.js` | Executed / PASS | DEV-075 | immutable baseline、pure/static contract、13個browser cases、14項regression command results、screenshots、interaction evidence與error arrays皆已收斂。 |
| `ai-doc/specs/SPEC-027B-xmind-interaction-polish.md` | Behavior authority / Center Bridge Amended | DEV-027B / DEV-075 | 上下維持可見順序；水平鍵改依左右分支解析向內parent／向外first child，root向內可跳過中央標題選取對側root。 |
| `ai-doc/specs/SPEC-074-mindmap-single-scene-coordinate-system.md` | Existing architecture authority / unchanged | DEV-074 / DEV-075 | 純 selection 不應 dirty connector／relationship world geometry；方向鍵巡覽的 recompute delta 必須為 0。 |

## Documentation Map Update - 2026-08-19（DEV-074 心智圖單一 Scene 座標系重構 Implemented / QA-QC PASS）

Spec Impact：`Intentional replacement / No product contract drift`。使用者已指定「單一 Scene transform」為長期架構，並要求補到 RD 可直接實作。SPEC-074／ADR-044 只取代 SPEC-027B「zoom 後重算 connector」的技術策略；既有心智圖產品行為、資料／API／權限與其他模式 authority 不變。逐檔 patch、typed coordinate API、S0～S5 owner、dirty worktree 保護、fixture、commands、artifact schema、FMEA 與 failure recovery 已固定；本輪已完成實作與 QA/QC rendered evidence，未執行部署或 release。

| 文件 / 程式 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/dev_task.md` | DEV-074 Implemented / QA-QC PASS / 未 Release | DEV-074 | 記錄 S0～S5 handoff、repo/dirty boundary、owner、stop conditions、evidence 與非 release execution boundary。 |
| `ai-doc/specs/SPEC-074-mindmap-single-scene-coordinate-system.md` | Authoritative RD Implementation Contract / New | DEV-074 | 固定 DOM、stage 公式、typed API、dirty lifecycle、逐檔 patch intent、zoom時序、fixture/artifact/commands、recovery 與 done gate。 |
| `ai-doc/decisions/ADR-044-mindmap-single-scene-coordinate-system.md` | Accepted / Implemented / QA Evidence Ready | DEV-074 | 選定 StageSizer + 單一 Scene matrix，並鎖定 kernel、rAF zoom、single interaction owner 與 revisit conditions。 |
| `ai-doc/qa/QA-DEV-074-mindmap-single-scene-coordinate-system.md` | Executed / QA PASS / QC PASS | DEV-074 | 定義並執行量化 FMEA、fixture、25%～400% screen geometry、artifact、slice、regression、rendered QC 與 runtime cleanup gate。 |
| `ai-doc/qa/QA-DEV-074-ai-real-operation-verification.md` | Executed / AI Real-Operation PASS / QC PASS | DEV-074 | AI 已以真實滑鼠、鍵盤、滾輪、拖曳、mobile boundary 與極限／對抗操作完成 25/25；必跑 21/21、console/page errors 0；artifact=`output/playwright/dev-074-ai-real-operation/result.json`，RO-12 另由 DEV-027D browser evidence 支持。 |
| `src/components/MindMap/MindMapView.tsx`、`MindMapCanvasShell.tsx`、`mindMapLayoutStyle.ts` | Implemented / scene-matrix runtime | DEV-027 / DEV-074 | 已建立 scene、接管 zoom/dirty lifecycle；CSS zoom 已移除，world paths 純投影。 |
| `mindMapCoordinateSystem.ts`、`mindMapDomGeometry.ts`、`mindMapOverlayPaths.ts`、relationship／drag overlays | Implemented / QA-QC PASS | DEV-027B / DEV-027E / DEV-027G / DEV-074 | 已收斂 typed world mapper、single snapshot 與 exclusive interaction owner；artifact 與回歸證據已產出。 |

## Documentation Map Update - 2026-08-17（跨模式互動策略核心 QC Functional PASS）

Spec Impact：`DEV-070` 的產品契約維持 `No contract drift / behavior-preserving architecture refactor`。`SPEC-070` 固定 App-level scope、pure/effect module boundary、public API、逐檔 patch intent、S0～S11 binding manifest、`dev-070-v1` fixture、artifact path、single-executor、owner 與 rollback；`ADR-043` 鎖定長期決策。`QA-DEV-070` 已完成 post-implementation FMEA 修訂，57 項功能 cases／16 項 AC traceability、required regression 與 baseline/after/diff 均已由 QC local PASS；F-01～F-04 的 release overlay 仍維持 `Release Gate Blocked`。Phase 1 只建立架構，所有 task surface 的可觀察行為維持重構前 runtime；Calendar 現行點擊切到 List 亦納入相容 seed。本輪未執行 deploy、push 或 release。

| 文件 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/dev_task.md` | RD Implemented / QC Functional PASS / Release Gate Blocked | DEV-070 | 記錄 frozen scope、S0～S11 handoff、compatibility baseline、repo／data／permission 邊界、實作證據、stop conditions 與 release overlay。 |
| `ai-doc/specs/SPEC-070-cross-mode-interaction-policy-kernel.md` | Implemented / Compatibility Verified / Release Gate Blocked | DEV-070 | 固定 location／surface、typed API、pure/effect modules、逐檔 patch、binding manifest、fixture、Action／Guard／Command、16 項 AC 與 failure recovery。 |
| `ai-doc/decisions/ADR-043-cross-mode-interaction-policy-kernel.md` | Accepted / Implementation Contract Locked | DEV-070 | 採 App scope、Host／Origin 稀疏繼承、契約專屬 merge、deny-wins、open-time snapshot、single executor 與逐 binding migration。 |
| `ai-doc/qa/QA-DEV-070-cross-mode-interaction-policy-kernel.md` | Execution Complete / Functional PASS / Release Gate Blocked | DEV-070 | 量化 FMEA、frozen fixture、artifact contract、57 項功能 cases、16 項 AC traceability、12 項 release overlay、runtime lifecycle、evidence owner、viewport、regression、Firebase preview／production provenance 與 rollback gate。 |
| `ai-doc/specs/SPEC-028-cross-mode-trello-like-task-interactions.md` | Active Behavior Baseline / Unchanged | DEV-028 / DEV-070 | 現行 click-to-details、統一 task menu 與 detail-only title edit 契約；DEV-070 Phase 1 必須以 compatibility profile 完整保留。 |
| `ai-doc/specs/SPEC-027B-xmind-interaction-polish.md` | Selection-first Keyboard Baseline / DEV-071 Runtime Alignment | DEV-027B / DEV-071 | 心智圖 `Enter`／`Tab` 建立後只選取新任務、不自動開啟明細；命名改由任務詳情 title edit 入口處理。 |
| `ai-doc/specs/SPEC-029-mobile-pan-first-touch-interactions.md` | Active Mobile Gesture Authority | DEV-029 / DEV-070 | 保留手機短滑 pan-first、無位移 tap、長按 compact action rail 與危險操作確認；不得由 desktop profile 覆蓋。 |

## Documentation Map Update - 2026-08-18（DEV-071 心智圖選取與明細入口差異）

Spec Impact：`Intentional replacement`。本節記錄 DEV-071 當時將心智圖 `mindmap.node` 單擊改為 selection-only，並新增雙擊、右鍵「開啟明細」與鍵盤新增不開明細的歷史基線；看板、清單、甘特與其他 task origin 不變。現行單擊 side effect 已由下方 DEV-073 再次覆寫為 selection + quick-title，resolver 的 `task.select` 與明細入口仍沿用 DEV-071。

| 文件 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/dev_task.md` | RD Implemented / Local QA-QC PASS / 未 Release | DEV-071 | 記錄心智圖單擊 selection-only、雙擊／右鍵開明細、Enter／Tab 新增不開明細、Host Profile 邊界、證據與未 release 狀態。 |
| `ai-doc/specs/SPEC-070-cross-mode-interaction-policy-kernel.md` | DEV-071 Product Re-entry Implemented / Local QA-QC PASS / 未 Release | DEV-070 / DEV-071 | 記錄 Intentional replacement、mindmap Host Mode Profile override、Action／Command 共用與非受影響模式 negative boundary。 |
| `ai-doc/specs/SPEC-028-cross-mode-trello-like-task-interactions.md` | DEV-071 Addendum Implemented / Local QA-QC PASS | DEV-028 / DEV-071 | 修訂心智圖 node click／double-click／context menu／keyboard insertion 入口；清單、看板、甘特既有契約維持。 |
| `ai-doc/qa/QA-DEV-071-mindmap-selection-details.md` | Execution Complete / Functional PASS / 未 Release | DEV-071 | FMEA、acceptance、static/browser evidence 與 regression boundary。 |
| `scripts/verify-dev-071-mindmap-selection-details.ts`、`scripts/verify-dev-071-mindmap-selection-details-browser.pw.js` | Executed / PASS | DEV-071 | 驗證 resolver、menu、心智圖單擊／Enter／Tab／雙擊／右鍵明細與看板單擊不回歸。 |

## Documentation Map Update - 2026-08-18（DEV-072 共用彈窗按鈕鍵盤導航）

Spec Impact：`No conflict / shared default enhancement`。需求只增加共用 `GlobalDialog` 的鍵盤焦點與按鈕選擇預設，不改各模式的 task interaction profile；附圖視為 confirm dialog 的情境參考，不新增外部文件指令。Confirm／prompt／action 以同一個 component contract 提供初始焦點、左右鍵循環與 Enter 執行，避免每個模式重複設定。

| 文件 / 程式 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/dev_task.md` | RD Implemented / Local QA-QC PASS / 未 Release | DEV-072 | 記錄 shared default、focus／keyboard contract、實作邊界、FMEA 證據與 release boundary。 |
| `ai-doc/specs/SPEC-072-global-dialog-keyboard-navigation.md` | Implemented / Local QA-QC PASS / 未 Release | DEV-072 | 固定 confirm／prompt／action 的預設焦點、左右鍵循環、Enter、Escape／X、prompt caret 與 non-goals。 |
| `ai-doc/qa/QA-DEV-072-global-dialog-keyboard-navigation.md` | Execution Complete / Functional PASS / 未 Release | DEV-072 | FMEA、AC traceability、confirm browser smoke、prompt/action follow-up boundary 與 runtime lifecycle。 |
| `src/components/GlobalDialog.tsx` | Implemented / Shared default | DEV-072 | 集中處理決策按鈕 focus group、左右鍵、Enter、focus-visible 與穩定 DOM marker；不新增 mode-specific 分支。 |
| `scripts/verify-dev-072-global-dialog-keyboard-navigation.mjs`、`scripts/verify-dev-072-global-dialog-keyboard-navigation-browser.pw.js` | Executed / PASS | DEV-072 | 驗證 shared dialog static contract、confirm default focus、左右鍵循環與取消不執行 destructive action。 |

## Documentation Map Update - 2026-08-18（DEV-073 心智圖 XMind 式快速命名）

Spec Impact：`Intentional replacement / mindmap-only exception`。使用者將 XMind 式快速命名限定為心智圖，且明確把 fine-pointer 單擊既有任務納入相同狀態；清單、看板、甘特與其他模式維持既有詳情 title edit。心智圖雙擊／右鍵明細入口維持；toolbar／Enter／Tab 新增或 fine-pointer 單擊皆可直接打字，按一次 Enter 保存並離開且不新增，按一次 Tab 保存並建立子任務。

| 文件 / 程式 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/dev_task.md` | RD Implemented / Local QA-QC PASS / 未 Release | DEV-073 | 記錄 mindmap-only post-create／pointer quick-title、Enter 提交不新增、Tab 子任務延續、非心智圖 details naming、證據與 release boundary。 |
| `ai-doc/specs/SPEC-073-task-title-edit-defaults.md` | Implemented / Local QA-QC PASS / 未 Release | DEV-073 | 固定只有心智圖新增與 fine-pointer 單擊進入 XMind 式快速命名；輸入覆蓋原標題槽，節點選取不放大／縮小且不裁切中文／全形字，保留拖曳，Enter 保存離開、Tab 建子任務，其他模式維持詳情 title edit。 |
| `ai-doc/qa/QA-DEV-073-task-title-edit-defaults.md` | Execution Complete / Functional PASS / 未 Release | DEV-073 | FMEA、quick-title continuation／層級／IME／click-double-click 仲裁、視覺貼合／拖曳並存驗收、非心智圖負向邊界與 regression evidence。 |
| `src/components/MindMap/MindMapNode.tsx`、`src/components/MindMap/MindMapView.tsx` | Implemented / Local QA-QC PASS | DEV-073 | 心智圖 fine-pointer 單擊 quick-title、雙擊 details、右鍵明細與新增後 continuation；其他模式未改。 |
| `scripts/verify-dev-073-task-title-edit-defaults.mjs`、`scripts/verify-dev-073-task-title-edit-defaults-browser.pw.js` | Executed / PASS | DEV-073 | 驗證非心智圖 shared details naming、mindmap fine/coarse pointer boundary、雙擊仲裁、Enter 提交不新增、Tab 子任務延續、中文標題寬度與選取前後節點尺寸穩定及 focus。 |

## Documentation Map Update - 2026-08-18（心智圖關係線展開／收合控制）

Spec Impact：`Intentional replacement / mindmap connector control placement`。依使用者 XMind 參考圖，具子任務節點的展開／收合控制由任務欄移至父子關係線交會點；平時隱藏，滑鼠進入關係線感應區才顯示，鍵盤 focus 仍保持可見；資料、權限、拖曳與其他模式互動不變。

| 文件 / 程式 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/specs/SPEC-027B-xmind-interaction-polish.md` | UX Addendum / Local Implemented | DEV-027B | 定義圓形 `+/-` 控制、關係線中點對齊、預設隱藏／關係線 hover 顯示、aria/focus、可逆展開／收合與誤觸邊界。 |
| `ai-doc/qa/QA-DEV-027B-xmind-interaction-polish.md` | Verification Addendum | DEV-027B | 新增關係線控制位置、containment、viewport 與可逆切換驗收。 |
| `src/components/MindMap/MindMapNode.tsx`、`src/components/MindMap/mindMapGeometry.ts` | Implemented / Local Browser PASS | DEV-027B | 將 toggle 移出任務欄，讓 bracket trunk 以父子水平間距中點對齊控制項，並以關係線感應區控制預設隱藏／hover 顯示。 |
| `scripts/verify-dev-073-task-title-edit-defaults.mjs`、`scripts/verify-dev-073-task-title-edit-defaults-browser.pw.js` | Executed / PASS | DEV-027B / DEV-073 | 驗證 toggle 不在 node bar 內、預設 opacity 隱藏、關係線 hover 顯示、關係線中點幾何、收合／展開可逆、既有 quick-title 與明細入口不回歸。 |

## Documentation Map Update - 2026-09-08（會議草稿啟動復原改為明確操作）

Spec Impact：`Intentional refinement / local recovery contract preserved`。有效 meeting snapshot 仍由 IndexedDB／sessionStorage 保護，但登入、進站與 F5 不再直接開啟 meeting panel；產品先維持看板，透過輕量提示等待使用者明確恢復。schema、scope、TTL、provider request policy 與手機 negative boundary 不變。

| 文件 / 程式 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `src/hooks/useMeetingDraftRecovery.ts`、`src/components/Records/MeetingDraftRecoveryNotice.tsx` | Implemented / Local targeted QA PASS / NOT RELEASED | DEV-069 corrective amendment | startup 僅建立 `pendingSnapshot`；「恢復」才呼叫 `restoreMeetingDraftSnapshot`，dismiss 保留本機資料。 |
| `ai-doc/specs/SPEC-069-meeting-draft-recovery-cost-control.md`、`ai-doc/qa/QA-DEV-069-meeting-draft-recovery-cost-control.md` | Amendment recorded / Local browser regression PASS | DEV-069 | 固化啟動不自動導航與明確恢復驗收。 |

## Documentation Map Update - 2026-08-17（會議草稿 F5 復原與低成本雲端備份）

Spec Impact：`DEV-069` 已完成 RD 實作與 local-test／browser QA-QC，狀態為 Provider Smoke Pending / 未 Release。承接 `SPEC-003` 「輸入時自動儲存 draft」的未完成契約，並以 sessionStorage + IndexedDB 本機復原、低頻 provider-neutral checkpoint 與發布時 RAG 分層控制伺服器成本。`SPEC-069` 已固化 20s idle、180s 最小 attempt 間隔、20 attempts/hour/browser-account、512KiB payload、single-flight、provider request 上限、restore/conflict 與失敗降級。手機版不開放會議紀錄，390x844 只做功能不存在的負向驗證；`SPEC-005` 早期 Mobile 右側欄設想不得作為 DEV-069 驗收依據。

| 文件 / 程式 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/dev_task.md` | RD Implemented / Local QA-QC PASS / Provider Smoke Pending / 未 Release | DEV-069 | Human Decision、frozen contract、repo impact、WP1～WP5、實作證據與 re-entry gate 已固定。 |
| `ai-doc/specs/SPEC-069-meeting-draft-recovery-cost-control.md` | Implemented / Local QA-QC PASS / Provider Smoke Pending | DEV-069 | 本機 snapshot、restore/conflict、狀態機、checkpoint policy、Supabase/Firestore/local-test adapter、成本與手機 hard guard 的 authoritative contract。 |
| `ai-doc/qa/QA-DEV-069-meeting-draft-recovery-cost-control.md` | Executed local/browser PASS / Provider Smoke Pending | DEV-069 | 25 項 required cases 的執行邊界已記錄，涵蓋 F5、storage failure、timing/budget、provider request count、RAG=0、桌機 rendered UI 與 390 negative boundary。 |
| `ai-doc/qc/QC-DEV-069-meeting-draft-recovery-cost-control.md` | Local Browser QC PASS / Provider Smoke Pending / 未 Release | DEV-069 | 實測 F5、1440/1024/390、visible-error、既有 regression、TypeScript/build；不冒充 Supabase／Firestore 真實 provider sign-off。 |
| `ai-doc/specs/SPEC-003-meeting-work-records-workflow.md` | Historical source / Compatible completion | DEV-002 / DEV-069 | 原始契約已要求輸入時自動儲存 draft；DEV-069 負責補齊 F5 復原與成本邊界。 |
| `ai-doc/specs/SPEC-010-meeting-record-action-feedback.md` | Current mobile boundary reference | DEV-010 / DEV-069 | 維持手機版不開放會議紀錄，驗收以桌機 1440x900 與筆電 1024x768 為主；390x844 只驗證功能仍不可用。 |
| `src/store/useRecordStore.ts`、`src/services/dataBackend.ts`、三 provider record adapter | Implemented / Local QA-QC PASS | DEV-069 | 已新增獨立 `checkpointDraft()`、本機 recovery hook/service、成本 policy、desktop status 與 mobile hard guard；正式 provider smoke 仍待補。 |

## Documentation Map Update - 2026-08-25（展開 L2 standard marker 完整子樹邊界）

Spec Impact：對 DEV-055 primary collision geometry 為 `No conflict`，對舊 before／after primary bottom 顯示規則為 `Intentional replacement`。展開 L2／L3+ 的 standard `after` marker 改用完整 task scope bottom；primary geometry、innermost ownership、commit parent/order 與 child dwell 均不變。本輪未部署、未 release。

| 文件 / 程式 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `src/components/Wbs/taskDrag/taskOrderingGeometry.ts` | Added / Local Verified | DEV-055 / DEV-068 | 桌機與手機共用完整 task scope 的 reorder marker 顯示邊界。 |
| `src/components/Wbs/taskDrag/desktopTaskDropPreview.ts`、`taskDragTargetAdapter.ts` | Rework 16 / Local Browser PASS | DEV-055 / DEV-068 | 命中保留 primary rect；standard before／after marker 改用完整 scope top／bottom。 |
| `ai-doc/specs/SPEC-055-desktop-task-drag-target-clarity.md`、`SPEC-068-task-title-center-child-drop.md` | Intentional Replacement Recorded | DEV-055 / DEV-068 | 明定 marker 不得出現在 L2 標題與可見子樹之間。 |
| `ai-doc/qa/QA-DEV-055-desktop-task-drag-target-clarity.md`、`QA-DEV-068-task-title-center-child-drop.md` | DEV-055 Browser 16/16 + Targeted Desktop/Mobile PASS | DEV-055 / DEV-068 | failure-first、桌機／手機幾何、DEV-055 完整 browser、static、TypeScript、build 與 screenshot 證據已記錄。 |

## Documentation Map Update - 2026-08-16（任務完整預選範圍停留移入子任務）

Spec Impact：DEV-068 最終依使用者畫面重驗，把 child dwell target 從 title slot／shrink-wrapped title `SPAN` 改為 DEV-065 完整 hover scope（主任務＋可見子樹）。Candidate 與 armed 都不顯示子任務 target 藍框；candidate 保留 standard insertion/lane/promotion，armed 只顯示下一子階插入線並由 child intent 接管。來源卡使用與collision解耦的pointer／finger上方fixed overlay（16px gap、8px clamp、edge fallback）；拖離後原位置保留不改變geometry的2px虛線框。Physical iPhone／Android未偵測，故不標完整mobile sign-off、release ready或已部署。

| 文件 / 程式 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/specs/SPEC-068-task-title-center-child-drop.md` | Implemented / Targeted Title-Anchor + Reorder Boundary Browser Passed / Adjacent L1 Placeholder Regression Open / Physical Mobile 未充分驗證 / 未 Release | DEV-068 | L1／L2／L3+ 完整 DEV-065 hover scope、1,000ms dwell、最終同層標題起點，以及展開任務 standard marker 的完整 scope 邊界契約。 |
| `ai-doc/qa/QA-DEV-068-task-title-center-child-drop.md` | Executed / Targeted Title-Anchor + Reorder Boundary Browser Passed / Adjacent L1 Placeholder Regression Open / Physical Mobile 未充分驗證 | DEV-068 | 76/76 static、TypeScript、build、L2／L3／L4+ title-anchor 與 desktop/mobile 完整 scope boundary rendered gate PASS；既有 L1 placeholder 相鄰失敗仍保留。 |
| `ai-doc/qa/QA-DEV-068-coverage-matrix.md` | 70/70 AI Coverage PASS / Physical Mobile Pending | DEV-068 | 將70個風險案例逐項連到94項browser與254項static/deterministic evidence。 |
| `ai-doc/qc/QC-DEV-068-task-title-center-child-drop.md` | AI Browser QA-QC Passed / Physical Mobile 未充分驗證 / 未 Release | DEV-068 | QC 事實報告、操作矩陣、畫面證據、錯誤 sweep 與剩餘 physical gate。 |
| `ai-doc/dev_task.md` | DEV-068 Implemented / Browser PASS / Physical Pending | DEV-068 | 基線 commit `56baa77` 與續作前 checkpoint `ca41403` 後完成 whole-hover-scope revalidation、RD 與獨立 QC；未授權 release。 |

## Documentation Map Update - 2026-08-14（手機長按文字圈選修復）

Spec Impact：對 DEV-054 為 `Compatible hardening`；不改 raw-finger、canonical target、action rail、桌機 approved overlay 或 Workbench placed-row no-drag。可長按任務表面從 touchstart 抑制 native selection/callout，實際 TouchEvent 不再依 viewport 寬度判定輸入模式；Workbench 未歸位列仍保留 native pan。

| 文件 / 程式 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/specs/SPEC-054-mobile-task-drag-precision.md` | Rework 5 Implemented / Automated QA-QC Passed / Physical Pending | DEV-054 | 新增原生 selection/callout ownership、width-independent touch session 與 Workbench pan boundary。 |
| `ai-doc/qa/QA-DEV-054-mobile-task-drag-precision.md` | Automated QA 15/15 + regressions PASS / Physical Pending | DEV-054 | R12-R15 與擴充回歸涵蓋 L1/L2/L3+、gesture threshold、wide touch、Workbench。 |
| `ai-doc/qc/QC-DEV-054-mobile-task-drag-precision.md` | 歷史快照：Automated QA-QC PASS / Overall 未充分驗證 | DEV-054 | 當時記錄 45/45 static、15/15 browser、完整相鄰回歸、zero-tolerance 與舊 physical gate；現行狀態以上方 2026-10-26 入口為準。 |
| `ai-doc/dev_task.md` | 歷史快照：DEV-054 Blocked / Awaiting Physical Devices | DEV-054 | 當時尚以 iOS/Android 各 50 trials 為完成門檻；此門檻已被 2026-10-19 自用契約取代。 |

## Documentation Map Update - 2026-08-14（看板任務拖曳升級為 L1 列表）

Spec Impact：對 DEV-054／055 的舊 `column-header` 非 L1 落點語意為 `Intentional replacement`；對 DEV-053 canonical resolver、DEV-058 單一定位條與來源 no-op 為 `Compatible exception`／`No conflict`。L2／L3+ 拖到列表標頭會升級為 L1，拖到列表內容區仍是 L2；看板尾端另提供 L1 append target。DEV-051／052、Workbench placed row、schema、production 與 release 不在本輪。

| 文件 / 程式 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/specs/SPEC-067-kanban-l1-drag-promotion.md` | Implemented / QC PASS | DEV-067 | L1 header、root append、nodeType group、single marker、desktop/mobile canonical resolver 與不可變更邊界。 |
| `ai-doc/qa/QA-DEV-067-kanban-l1-drag-promotion.md` | Executed / PASS | DEV-067 | Resolver、桌機／手機 L1 promotion、L2 regression、zero-write、subtree、三 viewport 與 visible-error gate 已通過。 |
| `ai-doc/qc/QC-DEV-067-kanban-l1-drag-promotion.md` | QC PASS / 未 Release | DEV-067 | DEV-067 13/13 static、8/8 browser、DEV-055 16/16、DEV-054 11/11、TypeScript、ESLint、build 與 rendered evidence。 |
| `ai-doc/dev_task.md` | DEV-067 Completed / QC PASS / 未 Release | DEV-067 | 本機 RD／QA／QC 完成；正式環境須另走 release gate。 |

## Documentation Map Update - 2026-08-20（DEV-066 Rework 4：手機／電腦共用任務備註 editor）

Spec Impact：`Intentional replacement`。使用者 2026-08-20 明確取代 DEV-066 舊 `1A` mobile zero-editor＋append-only 契約：手機與電腦共用同一個既有 Lexical 任務備註 editor、格式 allowlist、canonical write path 與儲存流程，只保留 responsive layout／touch／soft-keyboard 差異；完全刪除手機「追加文字」UI，不新增手機 editor 模組。`2A／3A`、版本化 rich state、plain compatibility alias、AI safe projection、legacy/schema 與權限邊界不變。Rework 4 已於 2026-08-28 完成本機實作與 simulated viewport QC；iOS Safari／Android Chrome 實機 touch／IME／soft-keyboard仍待驗證，沒有 production、migration、部署或 release 授權。

| 文件 / 程式 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/dev_task.md` | DEV-066 Rework 4 Implemented / Physical Device Pending | DEV-066 | 單一 editor module、手機零 append UI 與 local simulated QC 已完成；實機 gate 前維持驗證中。 |
| `ai-doc/specs/SPEC-066-task-note-semantic-rich-text.md` | Rework 4 Implemented / Local Simulated QC PASS | DEV-066 | 所有 viewport 共用 editor；手機 append UI 為 0，responsive／touch／keyboard 為唯一裝置差異。 |
| `ai-doc/decisions/ADR-042-task-note-canonical-rich-content.md` | Accepted / 2026-08-20 Amended | DEV-066 | canonical／projection 架構不變；mobile append write path 改為同一 Lexical canonical write path，不另建 editor。 |
| `ai-doc/qa/QA-DEV-066-task-note-semantic-rich-text.md` | Rework 4 Local Simulated PASS / Physical Pending | DEV-066 | 單一元件、append absence、320／390／landscape、保存重開與 regression已執行；touch selection、IME、soft keyboard實機待補。 |
| `ai-doc/qc/QC-DEV-066-task-note-semantic-rich-text.md` | Rework 4 Local Simulated QC PASS / Physical Not Verified | DEV-066 | 保留 Rework 1～3 歷史事實，新增 2026-08-28 rendered evidence與實機證據限制。 |
| `src/components/TaskDetailsModal.tsx`、`src/components/TaskNotes/*`、`src/utils/taskNoteRichContent.ts` | Rework 4 Implemented | DEV-066 / DEV-057 | `TaskDetailNoteEditor` 為所有 viewport 單一 editor；移除 breakpoint／append branch與未使用 append helper，不新增手機模組。 |
| `src/components/Records/RecordContentEditor.tsx`、`src/utils/recordLexicalContent.ts` | Existing Lexical capability reference / no behavior change | DEV-066 / DEV-006 | 只重用 engine 經驗；不改會議紀錄 editor 或其 serializer。 |
| `src/services/rag/wbsRagAdapter.ts` | Existing verified baseline / no Rework 4 change | DEV-066 / DEV-008 | 由 rich state 產生安全 Markdown 與 note metadata；description/detailNotes 去重與 legacy fallback 契約維持。 |

## Documentation Map Update - 2026-08-10（未歸位任務帳號同步）

Spec Impact：使用者已授權執行未歸位任務跨裝置一致化。Supabase backend 現改採 `task_workbench_unplaced_items` 以 `owner_id` 隔離，首次載入以 `updatedAt` 合併 legacy localStorage 並在成功後清除 staging；Firebase / local-test 維持本機 fallback。Migration、RLS readback、正式部署與 production smoke 仍是 release gate，尚未宣稱完成。

| 文件 / 程式 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/specs/SPEC-039-task-filter-core-and-workbench-profiles.md` | Phase 2B Production Migration and Deploy Complete / Authenticated Smoke Pending | DEV-039 | 已完成帳號歸屬的未歸位任務資料表、owner RLS、CRUD service、一次性本機合併、remote readback 與 Firebase production deploy；authenticated two-device smoke 待補。 |
| `ai-doc/qa/QA-DEV-039-task-filter-core-and-workbench-profiles.md` | Phase 2B Release Gate Passed / Authenticated Smoke Pending | DEV-039 | 已驗證 migration history、table/RLS/policy/grant readback、artifact smoke 與 production app shell；同帳號 CRUD parity 仍需使用者登入正式站人工補測。 |
| `ai-doc/qc/QC-DEV-039-task-filter-core-and-workbench-profiles.md` | Production Migration and Deploy Passed / Authenticated Smoke Pending | DEV-039 | 已完成 migration/service/static、TypeScript、build、Firebase deploy、Level 4 artifact provenance smoke；production OAuth feature smoke 因無安全測試帳號待人工補測。 |
| `task_workbench_unplaced_items` migration、`taskWorkbenchUnplacedService`、`placement.ts`、`useWbsStore`、`TaskWorkbenchPanel` | Production Deployed / Manual Feature Smoke Pending | DEV-039 | Supabase 帳號資料優先；遠端未就緒時保留 account-scoped local fallback，不把全域 localStorage 泄漏給不同帳號。 |

## Documentation Map Update - 2026-08-05（任務子樹 hover 與拖曳影響範圍預覽）

Spec Impact：對 DEV-057 exact-innermost 單任務 hover 框為 `Intentional replacement`；保留 innermost 來源 ownership，但把可見提示擴張為來源任務的完整子樹，實際拖曳 overlay 另顯示 canonical 非封存後代數量。DEV-055 drop target、origin no-op、commit／undo、手機與資料契約不變。

| 文件 / 程式 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/specs/SPEC-065-task-subtree-hover-preview.md` | RD Rework 13 Implemented / Card + List Two-Layer QC Passed | DEV-065 | L1 欄位標頭與卡片內容區、L2 卡片最外層來源與子任務區、L3+ recursive scope 共用 primary-500 source／primary-400 group 語意；標題列不另加框；title color／cursor 穩定且移除原生 tooltip。 |
| `ai-doc/qa/QA-DEV-065-task-subtree-hover-preview.md` | Rework 14 Static 40/40 + Browser 15/15 Passed | DEV-065 | L1／L2／L3+ 統一拖動範圍框、outer scope／primary source 責任分離、selected/focus-visible、L1 卡片內容完整群組 overlay、L2 卡片最外層來源框＋子任務第二層、geometry、interaction 與 visible-error gate 通過。 |
| `KanbanColumn`、`KanbanCard`、`KanbanChecklist`、`BoardView`、`taskDragScope` | Rework 13 Local QC Passed | DEV-065 | L1 card lane overlay、L2 card-root source marker 與 subtree scope、L3+ 完整 inset group frame；標題列沒有額外內框、沒有原生黑色 tooltip、大片填色或第三層巢狀框。 |

## Documentation Map Update - 2026-08-04（全系統品牌藍統一）

Spec Impact：對 DEV-062 一般藍色與工作台 Morandi 藍灰為 `Intentional replacement`；對 DEV-058 legacy `bg-blue-500` class 為 `Compatible exception`，runtime 由 theme alias 轉為品牌藍。全系統主要操作、選取、focus、資訊、進行中、拖曳與心智圖藍色統一到 `#6366F1` 品牌色階；成功、警告、危險、逾期與中性灰不變。

| 文件 / 程式 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/specs/SPEC-064-brand-blue-unification.md` | RD Implemented / Local QC Passed | DEV-064 | 品牌藍 50–950、legacy alias、SVG／持久化色值、功能色與 out-of-scope 的 authoritative contract。 |
| `ai-doc/qa/QA-DEV-064-brand-blue-unification.md` | Static + Browser QC Passed | DEV-064 | 驗證 theme、看板、詳情、工作台、心智圖、手機與 visible-error gate；6/6、console 0 errors。 |
| `src/index.css`、`brandColors.ts` | Local Implemented / QC Passed | DEV-064 | CSS 與非 CSS 的品牌藍入口；blue／sky／indigo／cyan legacy utility 對應同一色階。 |
| `TaskWorkbenchPanel`、`compactTokens`、`StatusFilterBar` | Local Implemented / Browser QC Passed | DEV-064 / DEV-039 | 藍灰容器收斂為 slate；active、drop 與 filter 使用品牌藍。 |
| `MindMapRelationshipOverlay`、`mindMapGeometry`、`MindMapDragPreviewLayer` | Local Implemented / Browser QC Passed | DEV-064 / DEV-027E | SVG 與 legacy 關係線色收斂至 `BRAND_BLUE`。 |

## Documentation Map Update - 2026-08-04（看板 L2／L3+ 視覺層級強化）

Spec Impact：對 SPEC-028 先前「L2 無框、L3+ 無容器框」為 `Intentional replacement`，並依最新指示維持同層任務無逐列分隔線。L2 使用完整中性外框與陰影；L3+ 使用內嵌左導軌與無線條扁平列。互動、資料、日期、標籤、狀態與部署邊界不變。

| 文件 / 程式 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/specs/SPEC-028-cross-mode-trello-like-task-interactions.md` | DEV-063 Addendum / RD Implemented | DEV-063 / DEV-028 | L2／L3+ 新視覺層級 authoritative contract。 |
| `ai-doc/qa/QA-DEV-028-cross-mode-trello-like-task-interactions.md` | DEV-063 Browser QC Passed | DEV-063 | 驗證框線、陰影、左導軌、扁平列、geometry 與三 viewport。 |
| `KanbanCard`、`KanbanChecklist` | Local Implemented / Browser QC Passed | DEV-063 | 實作 framed-elevated L2 與 inset flat-unlined L3+；三 viewport 重驗通過。 |

## Active Repository / Cold Start Rule

- Active repo 固定為 `C:\VIBE CODING\ProJED\ProJED`。
- 不要從 active repo 外層遞迴讀取任何 sibling clone、已刪除 worktree 或備份資料夾。
- 冷啟動先讀 `ai-doc/dev_task.md` 的 `## 總任務清單` 與本檔最前方最新狀態；選定 DEV 後，只讀該 DEV 直接連結的 SPEC / QA / QC / release 文件。
- 歷史 PM Update 已歸檔至 `ai-doc/archived/dev_task_pm_updates_2026-07-15.md`；只有追查特定 DEV 歷史、release evidence 或 cross-task consistency 時才搜尋該檔。
- Spec Impact Preflight：修改產品程式前，若已知 DEV，先讀該 DEV 直接連結的 active SPEC / ADR / QA；若未知 DEV，先以功能名、component、route、API、table、status、permission 或錯誤訊息搜尋本檔與 `dev_task.md`，只讀命中項。結論需分類為 `No conflict`、`Compatible exception`、`Intentional replacement` 或 `Unresolved conflict`；`Unresolved conflict` 不得直接改碼。

## Documentation Map Update - 2026-08-04（任務狀態精簡與截止日衍生逾期）

Spec Impact：對 DEV-028「保留狀態刻痕」與 DEV-039 六種狀態 filter UI 為 `Intentional replacement`；對 Supabase legacy enum、備份與歷史資料為 `Compatible exception`。人工狀態只保留待辦、進行中、暫緩、完成；逾期由截止日自動判斷且不回寫 status。狀態 UI 使用純文字與深灰／藍／淺灰，逾期另用橘紅警示。正式資料 migration 與 production deploy 不在本輪。

| 文件 / 程式 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/specs/SPEC-062-simplified-task-status-and-derived-overdue.md` | RD Implemented / Local QC Passed | DEV-062 | 四種人工狀態、legacy compatibility、逾期公式、視覺與部署邊界的 authoritative source。 |
| `ai-doc/qa/QA-DEV-062-simplified-task-status-and-derived-overdue.md` | Static + Browser QC Passed | DEV-062 | 覆蓋狀態正規化、逾期邊界、純文字 UI、三 viewport 與 visible-error sweep。 |
| `src/utils/taskStatus.ts`、`src/store/useWbsStore.ts` | Local Implemented | DEV-062 | 共用人工狀態正規化與逾期判斷；停止自動 delayed 持久化。 |
| `TaskDetailsModal`、`WbsNodeItem`、`StatusFilterBar`、`TaskConditionFilterControls` | Local Implemented / Browser QC Passed | DEV-062 | 只顯示四種人工狀態，移除狀態圖示／圓點並套用三色角色。 |
| `TaskDateBadge`、`taskFilters/*`、`useBoardStore` | Local Implemented / Browser QC Passed | DEV-062 / DEV-039 / DEV-060 | 逾期日期以橘紅色呈現但只顯示日期；提供只讀逾期篩選並保存本機偏好版本 3。 |
| `scripts/verify-dev-062-simplified-task-status*` | Static + Browser Passed | DEV-062 | 驗證契約、邊界、三 viewport 與 screenshot evidence。 |

## Documentation Map Update - 2026-08-04（看板任務日期僅顯示到期日）

Spec Impact：對 DEV-060 原「L2／L3+ 顯示開始日 → 到期日並受 `showStartDate` 控制」為 `Intentional replacement`；對 DEV-028 卡片正面保留日期為 `Compatible exception`。看板 L1／L2／L3+ 固定只顯示格式化 `endDate`，沒有到期日就不顯示日期；開始日與到期日資料、排程、依賴、鎖定、警示、其他檢視與日期設定不變。舊 production 日期區間 evidence 保留為歷史，不代表本機到期日單值版已發布。

| 文件 / 程式 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/specs/SPEC-028-cross-mode-trello-like-task-interactions.md` | DEV-060 Replacement Addendum / Local Implemented | DEV-060 / DEV-028 | 定義所有看板階層只顯示到期日、無到期日不顯示、舊偏好隔離與不可變更資料邊界；acceptance 5/5。 |
| `ai-doc/qa/QA-DEV-028-cross-mode-trello-like-task-interactions.md` | QA-060 Browser QC Passed 5/5 | DEV-060 / DEV-028 | 已驗 L2／L3+ 到期日文字、舊偏好 true／false parity、三 viewport、無 overflow 與 console 0 errors。 |
| `src/components/Wbs/KanbanColumn.tsx`、`KanbanCard.tsx`、`KanbanChecklist.tsx` | Local Implemented / Browser QC Passed | DEV-060 | L1／L2／L3+ 固定傳入 `showStartDate={false}`，不再訂閱看板的 `showStartDate`。 |
| `src/components/Wbs/TaskDateBadge.tsx` | Reused / Unchanged | DEV-060 | 沿用既有到期格式、今日警示、end/duration lock 與 `data-task-due-date`。 |
| `scripts/verify-dev-060-kanban-due-date-browser.pw.js`、`verify-dev-028-cross-mode-task-interactions.mjs` | Browser 5/5 + Static 42/42 | DEV-060 / DEV-028 | 驗證日期只等於到期日、無箭頭、偏好隔離及三 viewport；static 鎖定所有看板 surface。 |

## Documentation Map Update - 2026-08-04（看板標籤堆疊式尾標貼紙）

Spec Impact：對 DEV-061 先前「全看板名稱收疊、單一實色圓點與 `showTagNames` 控制」為 `Intentional replacement`；對 DEV-028 卡片正面保留標籤為 `Compatible exception`。L2／L3+ 改用相同單行堆疊貼紙，貼在名稱尾端的預留安全區，點擊／鍵盤 focus 只開該任務完整標籤 popover。標籤資料、篩選、TagPicker、其他檢視、詳情與拖曳不變；舊 production evidence 保留為歷史，不代表本機替代版已發布。

| 文件 / 程式 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/specs/SPEC-028-cross-mode-trello-like-task-interactions.md` | DEV-061 Replacement Addendum / Local Implemented | DEV-061 / DEV-028 | 定義一致貼紙、名稱安全區、最多兩層、`+N`、task-local popover、鍵盤與互動隔離契約；acceptance 7/7。 |
| `ai-doc/qa/QA-DEV-028-cross-mode-trello-like-task-interactions.md` | QA-061 Replaced / Browser QC Passed 8/8 | DEV-061 / DEV-028 | 已驗 L2／L3 parity、單行 geometry、popover、舊偏好隔離與 1440／1024／390 viewport。 |
| `src/components/Tags/KanbanTagSticker.tsx` | Local Implemented / Browser QC Passed | DEV-061 | 新增共用看板貼紙、viewport-safe task-local popover 與 Escape 回焦抑制。 |
| `src/components/Wbs/KanbanCard.tsx`、`KanbanChecklist.tsx` | Local Implemented / Browser QC Passed | DEV-061 / DEV-028 | 將 L2／L3+ 標籤移入同一標題列，移除獨立 wrap 標籤列與全看板 toggle wiring。 |
| `scripts/verify-dev-061-kanban-tag-collapse.mjs`、`verify-dev-061-kanban-tag-collapse-browser.pw.js` | Passed 20/20 + 8/8 | DEV-061 | 檔名為歷史相容入口；內容已改驗堆疊貼紙替代契約與清理 local-test fixture。 |

## Documentation Map Update - 2026-08-04（看板進度條與巢狀框線精簡）

Spec Impact：對 DEV-059「保留藍色進度條」與 DEV-028「不做卡片正面降噪」為 `Intentional replacement`。依使用者最新明示決策，移除看板 L1 列表與 L2 卡片的可見進度條，以及標題、卡片、L3+ 容器／列、新增任務、日期與可展開標籤的非必要常駐框線；改以 L1 淡外框、L2 無框陰影、L3+ 淡底與間距分層。進度資料、清單模式百分比欄、必要資訊、狀態刻痕與所有互動不變。

| 文件 / 程式 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/specs/SPEC-028-cross-mode-trello-like-task-interactions.md` | Compact UI Addendum / Local Implemented | DEV-028 / DEV-059 / DEV-060 / DEV-061 | 新決策取代進度條與巢狀常駐框線限制，其他卡片必要資訊與互動維持。 |
| `src/components/BoardView.tsx`、`src/components/Wbs/KanbanColumn.tsx`、`KanbanCard.tsx`、`KanbanChecklist.tsx` | Local Implemented | DEV-028 / DEV-059 | 移除進度條、標題／卡片／L3+／兩層新增任務入口的常駐框線，以色面、陰影與間距維持階層。 |
| `src/components/Wbs/TaskDateBadge.tsx`、`src/components/Tags/KanbanTagSticker.tsx` | Local Implemented | DEV-060 / DEV-061 | 看板日期維持無描邊淡底；標籤已由後續堆疊貼紙決策取代。 |
| `scripts/verify-dev-028-cross-mode-task-interactions.mjs` | Updated / Passed 42/42 + Browser QC Passed | DEV-028 / DEV-059 / DEV-060 / DEV-061 | 鎖定進度條與非必要框線不得重新出現，並納入 `KanbanTagSticker`；1440×900、1024×768、390×844 無頁面溢出或可見錯誤。 |

## Historical Documentation Map - 2026-08-04（Trello 式看板標籤收疊，已被貼紙契約取代）

本節只記錄 commit `8713481` 的歷史 production 狀態；全看板收疊與圓點已被本檔最上方堆疊貼紙契約取代，不再是目前 source contract。

| 文件 / 程式 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/specs/SPEC-028-cross-mode-trello-like-task-interactions.md` | DEV-061 Addendum / Production Released | DEV-061 / DEV-028 | 定義全看板名稱收疊、單一實色圓點、hover disclosure、鍵盤操作與不可變更邊界；acceptance 7/7。 |
| `ai-doc/qa/QA-DEV-028-cross-mode-trello-like-task-interactions.md` | QA-061 Passed 8/8 / Level 4 Passed | DEV-061 / DEV-028 | 已覆蓋點擊、tooltip、持久化、鍵盤、詳情／拖曳隔離、手機 viewport 與 visible-error sweep。 |
| `src/components/Tags/TagChip.tsx` | Implemented / Production Released | DEV-061 | 沿用共用 TagChip，僅在看板傳入收疊控制時改為可操作的名稱／圓點切換。 |
| `src/components/Wbs/KanbanCard.tsx`、`KanbanChecklist.tsx` | Implemented / Production Released | DEV-061 / DEV-028 | L2 與 L3+ 共用同一 `showTagNames` 偏好與 toggle。 |
| `src/store/useBoardStore.ts`、`src/features/taskFilters/*` | Implemented / Production Released | DEV-061 / DEV-039 | 在既有本機顯示偏好中保存 `showTagNames`，預設展開並支援 undo。 |
| `scripts/verify-dev-061-kanban-tag-collapse.mjs`、`verify-dev-061-kanban-tag-collapse-browser.pw.js` | Passed 18/18 + 8/8 | DEV-061 | Static contract 與本機實際 UI 驗證已通過，測試資料已清理。 |
| `ai-doc/release/LEVEL4-production-deploy-evidence-20260804-continuous-optimization-3.md` | DEV-061 Production Released / Level 4 Passed | DEV-061 | 記錄 commit `8713481`、乾淨 minified artifact、Firebase preview／production smoke、35/35 線上雜湊、feature evidence 與 rollback。 |

## Documentation Map Update - 2026-08-04（持續優化3正式發布）

`持續優化3` 已快轉合併至 `main`，artifact commit `339bf27` 已部署 Firebase Hosting production。Level 2、Level 3 preview、Level 4 production smoke、正式產物 SHA-256 與登入後唯讀 UI 抽查均通過；本次未部署 Supabase migration、Edge Function 或資料變更。

| 文件 / 程式 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/release/LEVEL4-production-deploy-evidence-20260804-continuous-optimization-3.md` | Production Released / Level 4 Passed | DEV-058 / DEV-059 / DEV-060 / DEV-057 | 記錄 merge、來源驗證、Level 3 preview、production artifact provenance、登入後儲存鈕／日期／徽章／hover 抽查、非阻塞風險與 rollback。 |
| `ai-doc/dev_task.md` | Production Released / Level 4 Passed | DEV-058 / DEV-059 / DEV-060 | 三個開發點已由未部署更新為正式環境交付；手機正式資料拖曳仍保留為補充人工驗證。 |

## Documentation Map Update - 2026-08-03（L2 / L3+ 看板日期顯示一致化）

Spec Impact：對 DEV-028、DEV-054、DEV-055、DEV-059 為 `No conflict`。L2 不新增日期樣式，直接使用 L3+ 的 `TaskDateBadge surface="checklist"`，並同樣放在標題列右側；只統一可見樣式、位置與密度，不改日期內容、篩選、警示、鎖定、資料或拖曳契約。

| 文件 / 程式 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `src/components/Wbs/KanbanCard.tsx` | Production Released / Level 4 Passed | DEV-060 / DEV-028 | L2 日期改用既有 L3+ checklist surface，並移到標題列右側，統一樣式與位置。 |
| `src/components/Wbs/TaskDateBadge.tsx` | Reused / Unchanged | DEV-060 | 沿用既有 checklist 日期 token、今日到期 warning 與鎖定樣式，未新增分支。 |
| `scripts/verify-dev-028-cross-mode-task-interactions.mjs` | Updated / Passed 38/38 | DEV-060 / DEV-028 | 鎖定 KanbanCard 與 KanbanChecklist 都必須使用同一 checklist 日期 surface，且 L2 日期必須位於標題列。 |
| `scripts/verify-dev-055-desktop-task-drag-target-clarity-browser.pw.js` | Updated / Passed 16/16 | DEV-060 / DEV-055 | 卡片原地拖曳驗證明確從標題列起拖，不再依賴會受卡片高度影響的百分比座標。 |

## Documentation Map Update - 2026-08-03（看板階層統計徽章精簡）

Spec Impact：對 DEV-028 舊有 `CheckSquare` 子任務完成統計呈現為 `Intentional replacement`；對 DEV-054、DEV-055、DEV-058 為 `No conflict`。只刪除卡片頂部 `完成數/總數` 與下層任務列右側子項目數量兩種重複 Badge，保留日期、藍色進度條、階層展開、欄位標頭統計與所有拖曳契約。

| 文件 / 程式 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `src/components/Wbs/KanbanCard.tsx` | Production Released / Level 4 Passed | DEV-059 / DEV-028 | 移除卡片 metadata 列的下層任務完成數 Badge，保留藍色進度條與下層任務區。 |
| `src/components/Wbs/KanbanChecklist.tsx` | Production Released / Level 4 Passed | DEV-059 / DEV-028 | 移除深層任務列右側子項目數量 Badge，保留遞迴階層與日期。 |
| `scripts/verify-dev-028-cross-mode-task-interactions.mjs` | Updated / Passed 37/37 | DEV-059 / DEV-028 | 鎖定兩種重複階層數量 Badge 不得重新出現，其他卡片正面內容與詳情入口不變。 |

## Documentation Map Update - 2026-08-03（跨裝置拖曳原地文字欄位藍色回饋）

Spec Impact：對 DEV-055、DEV-054 為 `Compatible exception`；對 DEV-058 Attempt 1 與 Rework 1 mobile exclusion 為 `Intentional replacement`。桌面與手機都在來源範圍顯示藍底白字原地欄位，但不把來源改成可提交 target；DEV-054 的 raw finger、innermost ownership、target stability、action rail priority 與 zero-write 契約繼續有效。

| 文件 / 程式 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/specs/SPEC-058-desktop-drag-origin-insertion-feedback.md` | Rework 2 Complete / Production Released / Level 4 Passed | DEV-058 / DEV-055 / DEV-054 | 定義跨裝置來源範圍 no-op title field、視覺層級與不可變更邊界。 |
| `ai-doc/qa/QA-DEV-058-desktop-drag-origin-insertion-feedback.md` | Rework 2 Executed / Mobile 11/11 / Desktop 16/16 | DEV-058 / DEV-055 / DEV-054 | 驗證單一藍色 title field、正常 marker 分離、零寫入與跨裝置拖曳回歸。 |
| `src/components/BoardView.tsx` | Rework 2 shared visual / local verified | DEV-058 | 依實際滑鼠位置切換正常 target indicator 與 origin/no-op 藍色 title field。 |
| `src/components/Wbs/taskDrag/desktopTaskDropPreview.ts` | Rework 2 shared geometry / local verified | DEV-058 / DEV-055 / DEV-054 | 來源 title field 共用既有 task-title primary geometry，提供 placeholder fallback。 |
| `src/components/Wbs/taskDrag/TaskOriginTitleField.tsx` | Rework 2 implemented / local verified | DEV-058 | 桌面與手機共用既有 `bg-blue-500` / `text-white` 原地標題欄位。 |
| `src/components/Wbs/KanbanInsertionMarker.tsx` | Baseline restored | DEV-058 / DEV-055 | 移除 Attempt 1 emphasized variant，正常落點 marker 回復既有樣式。 |
| `scripts/verify-dev-058-desktop-drag-origin-insertion-feedback.mjs` | Rework 2 gate passed 26/26 | DEV-058 | 鎖定 no-op、overlay-only、跨裝置藍底白字 title field 與 browser 證據契約。 |
| `src/components/Wbs/taskDrag/TaskDragPresenter.tsx` | Rework 2 implemented / local verified | DEV-058 / DEV-054 | 手機 origin/no-op 狀態沿用藍底白字 title field，一般 target marker 不變。 |
| `src/components/Wbs/taskDrag/taskDragTargetAdapter.ts` | Rework 2 implemented / local verified | DEV-058 / DEV-054 | 以目前 source placeholder rect 判斷手機 origin，不改 canonical target resolver。 |

## Documentation Map Update - 2026-08-03（低價值會議活動過濾契約同步）

Spec Impact=`Intentional replacement`：DEV-007 的原生看板操作與有語意活動捕捉仍有效，但「拖曳移動必須收集並逐筆附加正文」已由 DEV-011/012 取代。現行契約在前端 buffer、deterministic fallback、專案變化匯入與 Edge Function 一致排除 `task_moved` 及純位置／排序制式摘要；只有此類事件的任務不得建立段落或 task link。含原因、決議、風險或下一步的人工文字仍需保留。

| 文件 / 程式 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/specs/SPEC-007-meeting-board-native-edit-activity-capture.md` | Historical contract amended | DEV-007 / DEV-011 / DEV-012 | 保留原生看板與有語意活動捕捉，標示逐筆 append 與純位置 activity 已被取代。 |
| `ai-doc/specs/SPEC-011-ai-meeting-record-synthesis.md` | Source package contract amended | DEV-011 / DEV-012 | AI source package 送出前排除純位置／排序 activity。 |
| `ai-doc/specs/SPEC-012-ai-meeting-record-natural-language-quality.md` | Active quality contract amended | DEV-012 | 定義低價值事件、跨邊界一致過濾、task section / linkedTaskIds 與人工內容保留規則。 |
| `ai-doc/qa/QA-DEV-012-ai-meeting-record-natural-language-quality.md` | QA matrix amended | DEV-012 | 新增 GS-005，驗證純位置事件不成文、有效活動不受影響、人工實質文字不誤刪。 |

## Documentation Map Update - 2026-08-07（會議整理文字密度最佳化）

Spec Impact=`Intentional replacement`：依使用者回饋，任務完整路徑改為同一標題行以「／」串接；只有階層用途的父節點不再獨立輸出，activity 先做 no-op 與 fingerprint 去重，日期變更改用自然語言呈現。進一步重開 DEV-012，新增 `meeting-synthesis-v2` 握手、Edge/client 雙重品質閘門、run trace、既有 metadata persistence、AI／規則整理來源揭露、source snapshot 與 merge integrity gate。資料庫 schema 與 record content persistence 格式未變；本機 verifier、TypeScript 與真實瀏覽器 5/5 通過，尚未部署或驗證 production v2。

| 文件 / 程式 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `src/utils/meetingRecordSynthesis.ts` / `src/utils/projectChangeImport.ts` | Contract v2 local implementation verified | DEV-012 | 單行完整路徑、直接證據節點、匯入 path + narrative evidence、activity 去重/no-op、日期自然語言化與 fail-closed quality report。 |
| `src/services/meetingSynthesisService.ts` / `src/store/useRecordStore.ts` | Contract + merge gate local implementation verified | DEV-012 | request version handshake、trace validation、source snapshot、merge integrity gate；不合格時保留原稿。 |
| `src/components/Records/RecordSidebar.tsx` / record services | Trace UI + persistence local verified | DEV-012 | UI 區分 AI／規則整理，提供 QC data attributes；trace 存入既有 `knowledge_records.metadata`。 |
| `supabase/functions/synthesize_meeting_record/index.ts` | Contract v2 source updated / not deployed | DEV-012 | Edge 強制 v2、執行輸出品質閘門並回傳／記錄 run trace；production 尚未部署。 |
| `scripts/verify-dev-012-meeting-record-quality.mjs` | Negative contract/quality verification passed | DEV-012 | 驗證 mismatch、trace missing source gate、空父節點／正文、task link 缺漏、重複與低價值內容。 |
| `scripts/verify-dev-024-ai-synthesis-preserve-human-draft-browser.pw.js` | Browser QC 5/5 passed | DEV-012 / DEV-024 | 真實操作驗證規則整理標示、v2/run ID/quality、metadata persistence、連續整理 idempotency 與發布。 |
| `ai-doc/reports/CAPA-20260807-dev-012-ai-synthesis-verification-gap.md` | Corrective action local done / production effectiveness pending | DEV-012 | 界定使用者操作無誤；根因為成功判定、契約、追溯、direct evidence 與跨版本結案證據缺口。 |

## Documentation Map Update - 2026-07-18（正式環境手機長按完整選單 hotfix）

使用者提供正式環境手機截圖：任務長按後除了頂部 compact action rail，畫面中央又出現完整 task context menu。Spec Impact=`Compatible exception`：不改手機拖拉定位、不改 action rail 內容、不改桌機右鍵功能；只補 mobile action session 對 `contextmenu` 的事件所有權，避免 Android / Chrome 長按合成事件穿透到桌機選單。

### DEV-056：正式環境手機長按完整選單誤開修正（Production Released / Level 4 Passed）

| 文件 / 程式 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `src/components/Wbs/taskDrag/useTaskGestureSurface.ts` | Hotfix Implemented | DEV-056 / DEV-029 / DEV-046 | mobile task action mode 的 task surface 在 React capture phase suppress `contextmenu`，不讓完整選單 handler 接到事件。 |
| `src/components/Wbs/taskDrag/useTaskDragSession.ts` | Hotfix Implemented | DEV-056 / DEV-054 | active mobile drag/action session 期間，以 document capture listener 作第二層防線，關閉 `GlobalContextMenu` 並記錄 `contextmenu:suppressed` debug。 |
| `src/components/GlobalContextMenu.tsx` | Testability Attribute Added | DEV-056 / DEV-055 | 加上 `data-global-context-menu` 與 kind attribute，讓 browser gate 能可靠驗證 mobile 不出現完整選單，同時保留桌機右鍵測試。 |
| DEV-029 / DEV-046 browser verifier | Executed / Passed | DEV-056 | 手機卡片、checklist row、欄位 header 長按後合成 `contextmenu`，驗證只保留頂部 action rail；`data-global-context-menu` 與完整選單 signature 為 0。 |
| DEV-054 / DEV-055 browser regression | Executed / Passed | DEV-056 | DEV-054 R01-R10 確認頂部欄 touch、action rail 點擊與手機定位未回歸；DEV-055 B10 確認桌機右鍵完整選單仍可用。 |
| `ai-doc/dev_task.md` | DEV-056 Production Released / Level 4 Passed | DEV-056 | 記錄 hotfix 根因、驗證、Firebase deploy、正式站 artifact provenance 與人工真機補驗邊界。 |

PM 治理註記：release branch `歷史 mobile-action release` 已由 clean worktree 建立並推送，runtime hotfix commit 為 `歷史 hotfix artifact`，deployed release evidence commit 為 `歷史部署 artifact`。`npx tsc --noEmit`、DEV-029 static 39/39、DEV-046 static 31/31、DEV-053 static 30/30、DEV-054 static 34/34、DEV-055 static 27/27、DEV-029/046/054/055 browser gates、production build 與 Level 2 local artifact smoke 均通過；帶 production env 的 artifact 載入 `assets/index-DKsVgGEA.js` / `assets/index-B8eLAVHK.css`。2026-07-18 Firebase CLI reauth 後已部署 Firebase Hosting production `https://projed-cc78d.web.app`；Level 4 app-shell smoke 通過，正式站線上 JS/CSS hash 與本機 production artifact 一致。Authenticated production mobile long-press operation 未由 Codex 自動登入執行，需使用者以正式站登入後補 Android 真機操作證據；本 release 不變更 DB/schema/Auth/data。

## Documentation Map Update - 2026-07-17（手機新增 CTA 平移死角修正）

使用者回報手機模式按住「新增任務」時無法移動畫面，表示 pan-first 的可選擇窗口尚未涵蓋全任務畫面。盤點後判定 Spec Impact=`Compatible exception`：精準控制如 input、filter popover、modal、action rail 仍是 pure interactive control；但畫布上的大型新增 CTA 必須同時支援無位移 tap 與 short-pan pass-through。

### DEV-029：手機 Pan-First 觸控手勢仲裁（Canvas CTA Pass-Through Covered）

| 文件 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/specs/SPEC-029-mobile-pan-first-touch-interactions.md` | Phase 1 + Phase 1B Implemented / Canvas CTA Pass-Through Covered | DEV-029 / DEV-053 / DEV-054 / DEV-046 | 補明大型畫布 CTA 的雙重語意：欄位新增任務、看板尾端新增 CTA、TaskWorkbench 未歸位新增 CTA 可 tap，但 short pan 必須交給 mobile pan broker。 |
| `ai-doc/qa/QA-DEV-029-mobile-pan-first-touch-interactions.md` | Local Automated Browser QA Passed / B10-B12 Added | DEV-029 | 新增 B10-B12 驗證欄位新增任務水平/垂直短滑與看板尾端新增 CTA 短滑均可 pan，且不新增任務/欄位、不開 modal、不進 action rail。 |
| `ai-doc/qc/QC-DEV-029-mobile-pan-first-touch-interactions.md` | Local Automated Browser QC Passed / Canvas CTA Pass-Through Covered | DEV-029 | 記錄 root cause、RD 修正事實、DEV-029 static 38/38、browser B10-B12、DEV-054/053/046 回歸、TypeScript 與 build 證據。 |
| `ai-doc/dev_task.md` | DEV-029 Complete / Hotfix Evidence Updated | DEV-029 | DEV-029 完成狀態不變，摘要補入大型新增 CTA 平移死角修正；production 與真機 supplemental 仍未執行。 |

PM 治理註記：不得把所有 button 都改為 pan pass-through。只有大型畫布 CTA 可採 `data-mobile-pan-pass-through="true"`；表單、輸入框、select、filter、modal、TaskDetails controls、action rail 與日期/依賴/負責人控制仍維持精準互動優先。DEV-055 桌機驗收已於 2026-07-17 Rework 1 後通過；本手機 hotfix 不回寫或改寫桌機完成證據。

## Documentation Map Update - 2026-07-17（電腦版任務拖拉升級驗證）

使用者確認 DEV-054 Rework 4 成功，手機版跨階層移動的落點呈現甚至比電腦版更清楚。此成功經驗另立 DEV-055；不回開 DEV-054 scope，也不直接將 mobile touch stability 邏輯移植到桌機。

### DEV-055：電腦版任務拖拉落點清晰化與跨階層定位升級（Production Released / Level 4 Passed）

| 文件 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/specs/SPEC-055-desktop-task-drag-target-clarity.md` | Production Released / Automated QA-QC + User Desktop Acceptance + Level 4 Passed | DEV-055 / DEV-053 / DEV-054 / DEV-046 / DEV-051 | 使用者 T01-T08 Attempt 1 回報同格定位線漂移與 L3+ 被推開；Rework 1 改為 fixed overlay-only indicator、overlay append hit area、sortable displacement freeze 與 rect micro-retain；2026-07-17 使用者重驗通過並已發布 Firebase production。 |
| `ai-doc/qa/QA-DEV-055-desktop-task-drag-target-clarity.md` | Executed / Automated + T01-T08 User Desktop Acceptance + Production Level 4 Passed | DEV-055 / DEV-053 / DEV-054 / DEV-046 | DEV-055 static 27/27、browser B01-B16 16/16、指定回歸、TypeScript 與 build 通過；T01-T08 共 38 次真實桌機重驗已由使用者回報通過；Firebase preview 與 production smoke 通過。 |
| `ai-doc/qc/QC-DEV-055-desktop-task-drag-target-clarity.md` | QC Passed / Production Released / Level 4 Passed | DEV-055 | 記錄使用者驗收失敗回送 RD、Rework 1 事實、browser/store 證據、representative screenshots、user acceptance pass、release branch `歷史 DEV-055 artifact`、Level 3 preview 與 Level 4 production smoke。 |
| `ai-doc/dev_task.md` | DEV-055 Production Released / Level 4 Passed | DEV-055 / DEV-053 / DEV-054 | RD Rework 1、自動 QC、使用者 T01-T08 重驗、Firebase production deploy 與 Level 4 smoke 均通過。 |

PM 治理註記：DEV-055 為新交付點且計入完成率。第一次自動化 pass 不等於完成，因使用者 T01-T08 Attempt 1 已回報失敗；RD Rework 1 自動 QA/QC 通過後，2026-07-17 使用者回報 T01-T08 重驗通過，並明確要求部署正式環境。Release 走 clean worktree branch `歷史 DEV-055 release`，artifact commit `歷史 DEV-055 artifact`，排除主工作樹中會議紀錄 / Supabase Edge 相關未確認變更；production live 於 2026-07-17 23:56:26 發布並通過 Level 4 unauthenticated app-shell smoke。Authenticated production drag smoke 未由 Codex 自動登入執行，需使用者登入正式站後補人工操作證據。不得將手機 retain/hysteresis、action rail 或 touch lifecycle 搬到桌機；不得改變已獲使用者核准的桌機 DragOverlay、起手門檻、click/right-click、commit/undo 契約。任一 displayed/committed mismatch、ancestor fallback、same-cell drift、L3+ push、placed row 可拖或桌機手感回歸皆為 stop condition。

## Documentation Map Update - 2026-07-17（手機任務拖拉定位精準度）

使用者操作回饋：DEV-054 第四次模擬手機證明 Rework 3 的 preview-to-indicator docking 讓拖曳物跳離手指，且 checklist source 在 innermost target 無效後會 fall through 到 expanded parent card。R10 已用 `636x764` 重現。RD rework 4 改為 preview 永遠跟 raw finger、exact innermost ownership、invalid ancestor blocking、bounded card primary rect，並移除 nearest-target 磁吸。使用者已於 2026-07-17 以原失敗路徑重驗通過；DEV-053 歷史完成證據與桌機 frozen baseline 維持。當時 physical gate 規則保留為歷史，現已由上方 2026-10-26 現行入口取代。

### DEV-054 歷史快照：手機任務拖拉定位精準度優化（RD Rework 4 Implemented / Automated Browser + User Revalidation Passed / Physical Gate Pending）

| 文件 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/specs/SPEC-054-mobile-task-drag-precision.md` | RD Rework 4 Implemented / Automated Browser + User Revalidation Passed / Physical Gate Pending | DEV-054 / DEV-053 / DEV-029 / DEV-046 | 保留 desktop approved baseline；preview 永遠跟 raw finger；target 採 innermost exact hit、ancestor blocking、bounded card primary geometry；retain 外 direct handover；mobile source placeholder 不畫 marker；pan / edge-scroll 契約維持。 |
| `ai-doc/qa/QA-DEV-054-mobile-task-drag-precision.md` | 歷史：RD Rework 4 Automated + User Revalidation Passed / Full Matrix + Physical Not Executed | DEV-054 | 四次使用者失敗與修正證據均保留；當時 DEV-054 static 34/34、browser R01-R10，且 B01-B12 與雙平台 trials 尚為 required；現已被自用契約取代。 |
| `ai-doc/dev_task.md` | 歷史：DEV-054 Verifying / P1 / Physical Gate Required | DEV-054 | 當時 physical device gate 與 QC report 是完成前置；現行狀態以上方 2026-10-26 入口為準。 |

PM 歷史治理註記：Spec Impact=`Compatible exception`。當時 physical iOS / Android 任一未通過即不得宣稱完整驗收；此舊門檻已被自用契約取代，但未測平台仍不能標示實機 PASS。Workbench placed row 仍不能拖；desktop drag UI 仍以使用者核准的 DragOverlay / threshold / click-right-click 為 baseline。DEV-055 Rework 1 後 user revalidation 已通過，桌機升級本機完成；仍未 production deploy。

## Documentation Map Update - 2026-07-17（任務拖拉肌肉記憶一致化）

使用者已確認 Workbench `placed row` 不能拖。這是目前權威產品決策，覆寫 DEV-039 舊版
Phase 1B / Phase 2A 中「已歸位 row 可雙向拖回未歸位」與「已歸位 row 也應共用 draggable
root」的描述。DEV-039 既有 QA/QC 中對應案例保留為歷史證據，不再作為目前產品契約。

### DEV-053：任務拖拉肌肉記憶一致化（Implemented / QA True Operation Gate Passed）

| 文件 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/specs/SPEC-053-task-drag-muscle-memory-consistency.md` | Implemented / Local Static + Browser + QA True Operation Passed / Production Not Deployed | DEV-053 / DEV-029 / DEV-039 / DEV-046 | HCS `1C 2A 3A` 的完整拖拉子系統重構已完成；Workbench placed row 不可拖且手機長按不進 action rail；Desktop Drag UI Freeze 保留使用者核准 baseline。後續真機定位精準度由 DEV-054 處理。 |
| `ai-doc/qa/QA-DEV-053-task-drag-muscle-memory-consistency.md` | Executed / T01-T14 Passed / Physical Phone Supplemental Not Executed | DEV-053 | static / browser / regression 與真實滑鼠、合成觸控、cancel lifecycle 操作均通過；T01-T14 為 DEV-053 歷史完成 gate，不代表 physical precision 已簽核。 |
| `ai-doc/qc/QC-DEV-053-task-drag-muscle-memory-consistency.md` | Local QA True Operation Gate Passed / Production Not Deployed | DEV-053 | 記錄 T01-T14 route、viewport、操作前後狀態、截圖、console/network sweep、required command 與 placed-row no-drag 證據。 |
| `ai-doc/specs/SPEC-039-task-filter-core-and-workbench-profiles.md` | Superseded in placed-row drag scope | DEV-039 / DEV-053 | DEV-039 的 placed-row draggable parity / bidirectional drag 描述由 DEV-053 覆寫；placed row 目前應視為 read-only placement list entry。 |
| `ai-doc/specs/SPEC-046-universal-task-surface-drag.md` | Superseded in workbench placed-row drag scope | DEV-046 / DEV-053 | DEV-046 whole-surface drag 仍適用於看板、清單、checklist 與 workbench unplaced row；workbench placed row 依 DEV-053 不能拖。 |
| `ai-doc/qa/QA-DEV-046-universal-task-surface-drag.md` | QA cases amended / Regression Passed | DEV-046 / DEV-053 | Workbench placed row 可拖回 unplaced / reorder 的舊案例已改為不可拖驗收方向；DEV-046 static/browser regression 已於 DEV-053 QC 通過。 |
| `ai-doc/dev_task.md` | DEV-053 Complete / DEV-054 Follow-up Active | DEV-053 / DEV-054 | DEV-053 本機功能與架構交付已完成；手機定位精準度另由 DEV-054 執行。 |

PM 治理註記：Spec Impact=`Intentional replacement`。使用者 HCS 決策為 `1C 2A 3A`：
完整拖拉子系統重構、placed row 手機長按不進 action rail、static + browser 作為自動化門檻。
2026-07-17 使用者再確認 QA 真實操作驗證計畫必須通過才算 DEV-053 完成；Physical iOS / Android 仍為 supplemental。
2026-07-17 使用者補充：電腦版拖拉 UI / 操作方式目前已滿意，DEV-053 RD 只能保留與穩定化，
不得以重構名義重設計桌機拖拉體驗。
本輪已完成產品程式重構、static/browser verifier、指定回歸與 QA True Operation Gate；未修改 DB/schema/API，未執行 production release。
DEV-052 已封存，不得作為 DEV-053 的實作基準；只可作 historical reference。

## Documentation Map Update - 2026-07-16（拖拉回復 main）

目前權威狀態：DEV-051 的 drop-intent／parent-lock 實作已從工作樹撤出；看板拖拉 runtime、
DEV-029 browser verifier 與 DEV-046 browser verifier回復 `main` 基準。DEV-051 的 SPEC／QA／QC
改為歷史證據，不得作為目前產品行為；DEV-052 因依賴已撤回基準而封存且不可執行。

### DEV-052：看板拖拉子系統重構與行為穩定化（Archived）

| 文件 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/archived/SPEC-052-kanban-drag-subsystem-refactor.md` | Archived / Historical / Do Not Execute | DEV-052 / DEV-051 / DEV-046 / DEV-029 | 歷史重構提案；依賴的 DEV-051 行為已撤回，不得直接實作。 |
| `ai-doc/archived/QA-DEV-052-kanban-drag-subsystem-refactor.md` | Archived / Historical / Not Executed | DEV-052 | 保留真實操作 gate 作未來參考；目前不執行。 |
| `ai-doc/backlog.md` | DEV-052 removed from backlog | DEV-052 | DEV-052 不再保留為 backlog 候選；若重啟需另立以 `main` 為基準的新 DEV。 |
| `ai-doc/dev_task.md` | DEV-052 removed from active index / Archived | DEV-052 | Active 總任務清單不再列 DEV-052；不計入產品交付完成率。 |

PM 治理註記：Spec Impact=`Intentional replacement`。使用者明確要求回復 `main`，因此
SPEC-052 已封存且不再是 active implementation contract。ADR 不另建；DB/schema/API/release boundary 不變。

### DEV-051: 看板跨父層拖拉停留鎖定與落點定位（Withdrawn / Historical）

| 文件 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/specs/SPEC-051-kanban-cross-parent-drag-lock.md` | Withdrawn / Historical | DEV-051 / DEV-046 / DEV-029 | 保留已嘗試的 750ms parent-lock 契約，不再描述目前 runtime。 |
| `ai-doc/qa/QA-DEV-051-kanban-cross-parent-drag-lock.md` | Historical Evidence / Not Current | DEV-051 | 舊測試與人工腳本可作未來研究資料，不得當成目前版本通過證據。 |
| `ai-doc/qc/QC-DEV-051-kanban-cross-parent-drag-lock.md` | Historical Evidence / Superseded | DEV-051 | 記錄已撤回版本曾執行的 QC；結論不適用目前 runtime。 |
| `ai-doc/backlog.md` | Deferred / Restored to main | DEV-051 / DEV-046 / DEV-029 | 目前採 `main` 的既有拖拉行為。 |
| `ai-doc/dev_task.md` | DEV-051 延後 / 已回復 main | DEV-051 | 不宣稱 DEV-051 交付完成。 |

PM 治理註記：`main` 的 DEV-029／046 行為重新成為 active baseline。DEV-051／052 都不得
在未重新確認需求與 characterization gate 前恢復；既有多人指派與任務卡編輯改善不在回復範圍。

## Documentation Map Update - 2026-07-15

### DEV-048: 多人主責與協作指派

| 文件 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/specs/SPEC-048-task-multi-person-assignment.md` | Implemented / TEST + Production Migration Verified / Firebase Production Released / Level 4 Passed | DEV-048 | Authoritative contract：任務支援多位主責與多位協作，主責/協作互斥，canonical `assigneeIds` 保留 legacy `assigneeId` alias；明確排除「最終負責人」。 |
| `ai-doc/qa/QA-DEV-048-task-multi-person-assignment.md` | QA-QC Executed / TEST + Production Release Gate Passed / Alias Governance Residual Accepted | DEV-048 | 驗證計畫與 release addendum 涵蓋 helper、UI picker、TEST/production migration、authenticated Level 3、production Level 4 與 rollback evidence。 |
| `ai-doc/qc/QC-DEV-048-task-multi-person-assignment.md` | QC Passed / TEST + Production Release Gate Passed / Existing Alias Residual | DEV-048 | 記錄 verifier、TypeScript、build、TEST authenticated Level 3、production schema/data checks、Firebase Level 4 與 5 個未改動舊 production source hash residual。 |
| `ai-doc/dev_task.md` | DEV-048 Released / Level 4 Passed | DEV-048 | DEV-048 已完成 TEST/production migration、Firebase production release 與 Level 4；既有 migration provenance residual 與 DEV-047 RPC boundary 仍保留治理註記。 |

PM 治理註記：本輪依使用者註記不新增「最終負責人」。TEST/production 已驗證 `wbs_items.assignee_ids` migration、trigger、legacy alias、role/data API 行為，並完成 authenticated Level 3 與 Firebase Level 4。既有 DEV-047 遠端 backup RPC 仍可能是 first-primary compatible，維持 frozen boundary。`verify:supabase:migration-aliases` 的 5 個舊 production source hash mismatch 未修改，保留為 release governance residual。

## Documentation Map Update - 2026-07-14

### DEV-047: 看板備份套件 V2 與交易式匯入

| 文件 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/decisions/ADR-041-board-backup-package-v2-transactional-import.md` | Accepted / Human Confirmed / Implemented Locally / Release Pending | DEV-047 / DEV-038 / DEV-040 | 決定第一階段採 board-only `projed-backup` v2、canonical backend read、copy-to-new-board default、same-origin replace、Supabase transaction/fingerprint/idempotency、out-of-package reference blocker與legacy inspect-first。 |
| `ai-doc/specs/SPEC-047-board-backup-package-transactional-import.md` | Phase 1 Implemented / Local Automated QA-QC Passed / Release Gate Required / Production Not Deployed | DEV-047 / DEV-038 | Authoritative product/engineering contract與完成證據：manifest/checksum/exclusions、package schema、import modes、inspection/plan、ID/tag/member mapping、transaction RPC、error taxonomy、UI communication及future workspace/account capsules。 |
| `ai-doc/qa/QA-DEV-047-board-backup-package-transactional-import.md` | Local QA-QC Executed and Passed / Level 3 Not Executed / Release Gate Required | DEV-047 | 已驗證 package canonicality、round-trip、transaction failure injection、idempotency、concurrency、role/RLS、record-link blocker、legacy/tamper/oversize、browser communication與viewport；遠端 Level 3 保留。 |
| `ai-doc/qc/QC-DEV-047-board-backup-package-transactional-import.md` | Local Automated QC Passed / Isolated Supabase Transaction Passed / Production Not Deployed | DEV-047 | 記錄 static `30/30`、model `10/10`、local transaction `9/9`、isolated Supabase RPC matrix、browser/RWD、regression、TypeScript/build與release residual risks。 |
| `ai-doc/dev_task.md` | DEV-047 Phase 1 Local Complete / Batch Release Pending | DEV-047 | 任務狀態已更新為本機開發與QA/QC完成；記錄Level 3、production、Phase 2/3與release artifact仍需Human Re-entry。 |

PM 治理註記：DEV-047 是 DEV-038 的後續資料架構交付，不回寫或否定 DEV-038 已發布的過渡 UI。Phase 1 產品碼、migration/RPC source 與本機 automated QA/QC 已完成；新流程不再把 Zustand 已載入資料視為完整全域備份，也不讓 legacy global/ambiguous 檔案直接攤平成單一看板。TEST mutation、遠端 migration、Firebase preview、production release與release artifacts均未執行；收到release型指令後才進入固定ProJED-TEST Level 3與deployment-release-gate。Phase 2/3需另行Human Re-entry。

## Documentation Map Update - 2026-07-13

### DEV-045 production release + Level 4 execution

| 文件 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/decisions/ADR-040-production-migration-history-reconciliation.md` | Accepted / Production Executed / 38-of-38 Aligned | DEV-045 / Release Governance | Production 11筆history-only repair經schema hash hard gate證明無DDL；5筆真實migration已套用，DB lint與contract query通過。 |
| `ai-doc/release/PREPRODUCTION-DEV-045-20260713.md` | Production Released / Level 4 Passed / Cleanup Complete | DEV-045 / DEV-037 | 記錄TEST Level 3、production backup / migration / Edge / Firebase provenance、authenticated v3 preview / ICS identity、token lifecycle、既有v1 client觀察、rollback與0 residual證據。 |
| `ai-doc/qa/QA-DEV-045-pre-production-release-validation.md` | Executed / Level 3 + Level 4 Passed | DEV-045 / DEV-037 | 正式部署gate已執行；Google Calendar符合外部client要求，Outlook維持non-blocking supplemental。 |
| `ai-doc/qc/QC-DEV-045-calendar-subscription-builder-preview.md` | Production Released / Level 4 QC Passed | DEV-045 | 保留v2歷史證據並新增production DB / Edge / Hosting、v3 identity、token lifecycle、v1 observation與cleanup事實。 |
| `ai-doc/dev_task.md` | DEV-037 + DEV-045 Production Delivered | DEV-037 / DEV-045 | 任務狀態已關閉production release gate；正式環境與Level 4證據均已連結。 |
| `scripts/verify-supabase-migration-aliases.mjs` | 65/65 Passed | Release Governance | 鎖定11份comment-only alias、canonical hash、remote evidence與5份production source migration SHA-256。 |

PM治理註記：release owner已核准並完成production DB → Edge → Firebase順序部署；Level 4與cleanup全綠。Outlook為QA明定的non-blocking supplemental，不影響本次release完成判定。

## Documentation Map Update - 2026-07-12

### DEV-045: 逐看板獨立篩選快照取代 v2 繼承模型

| 文件 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/decisions/ADR-038-calendar-subscription-per-board-filter-snapshot.md` | Accepted / Human Confirmed / Release Gate Required | DEV-045 / DEV-037 / DEV-039 | 記錄逐看板快照取代 global / override、state isolation、batch copy、v3 data contract、v1/v2 compatibility與舊 remote gate freeze的架構決策。 |
| `ai-doc/decisions/ADR-039-supabase-migration-version-aliases.md` | Accepted / TEST Reconciliation Authorized / Production Pending | DEV-045 / Release Governance | 保存ProJED-TEST四組remote/canonical migration等價證據、comment-only alias策略、history repair guardrails與production排除邊界。 |
| `ai-doc/specs/SPEC-045-calendar-subscription-filter-builder-preview.md` | Phase 1-2 Local Implemented / Automated QA-QC Passed / Former v2 Remote Gate Frozen | DEV-045 / DEV-037 / DEV-039 | Authoritative v3 contract與已完成本機實作：Calendar / Workbench共用條件 UI語意但隔離 state；每張看板持有獨立 task filters與 `date_types` snapshot；預覽以task + date type呈現實際行事曆事件、開始／到期統計與未產生原因；支援included toggle、一次性批次複製、v1/v2 materialization與per-board permission recheck。 |
| `ai-doc/qa/QA-DEV-045-pre-production-release-validation.md` | QA Plan Ready / Level 3 Static + Unauthenticated Preview Passed / Auth Smoke Pending / Production Deploy Not Authorized | DEV-045 / DEV-037 | 正式部署前專用Gate：Git與artifact provenance、ProJED-TEST migration / Edge、Firebase level3-smoke、preview / ICS事件identity、v1/v2/v3相容、角色與token安全、外部calendar client、cleanup、rollback與Go / No-Go。 |
| `ai-doc/qa/QA-DEV-045-calendar-subscription-filter-builder-preview.md` | Revised v3 QA Executed / Phase 1-2 Local Gates Passed / Release Gate Required | DEV-045 | 已執行 shared controls、state isolation、board draft、batch copy、v3 normalization、v1/v2 compatibility、permission matrix、preview/feed fixture與 320-1440 viewport gates。 |
| `ai-doc/qc/QC-DEV-045-calendar-subscription-builder-preview.md` | Per-Board v3 Phase 1-2 Local QC Passed / Historical v2 Evidence Preserved | DEV-045 | v3 addendum記錄 static/browser/model/feed、local DB 20-behavior rollback smoke、Deno check、DB lint、TypeScript/build與 regression evidence；舊 v2 remote path仍 frozen。 |
| `ai-doc/dev_task.md` | DEV-045 Phase 1-2 Local Complete / Release Hygiene Fixed / Phase 3-4 Release Gate Required | DEV-045 | 總任務清單與 PM Update已關閉本機 RD/QA/QC；production artifact 已加入 test credential guard，remote migration、Edge deploy、live `.ics`與 production release仍等待 release gate。 |

PM 治理註記：本次不新增重複 DEV，而是 intentional replacement。HCS 引導未逐題回覆後，使用者以「繼續」採建議 `1A / 2A / 3A`：只共用 UI / filter 語意、所有當下可讀看板建立獨立安全預設 snapshot、提供一次性批次複製且複製後不連動。2026-07-12批判修訂再把事件日期類型納入逐看板 snapshot，v3不保留頂層 `date_types`。production尚未部署 DEV-045 v2 migration / Edge matcher，read-only evidence為 v2 rows 0；目前 v3 Phase 1/2本機實作與驗證已完成，remote migration、Edge deploy、production release與 background row rewrite仍需人類重返 / release gate。

## Documentation Map Update - 2026-07-09

### Release Governance: Fixed TEST Environment + Level 3 Gate

| 文件 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/decisions/ADR-037-fixed-test-environment-and-level3-release-gate.md` | Accepted | Release governance / Supabase / Firebase Hosting | 固定 `ProJED` 為 production、`ProJED-TEST` 為 staging/test/controlled blast-zone、Firebase Hosting `level3-smoke` preview 為正式部署前 Level 3 production-like smoke；AI 後續需自動判斷是否需要 Level 3，但 production deploy、Supabase Branch、破壞性測試與正式資料操作仍需明確授權。 |
| `ai-doc/release/LEVEL3-firebase-preview-supabase-test-runbook.md` | Active Fixed Runbook | Release governance / Level 3 smoke | 定義固定低成本路徑：staging build 指向 `ProJED-TEST`、部署到 Firebase preview channel `level3-smoke --expires 1d`、執行 HTTPS browser smoke、手動 auth/read-write/reload/cleanup smoke，並記錄證據。 |
| `scripts/verify-level3-firebase-preview.ps1` | Active Helper | Release governance / Level 3 smoke | 對 Firebase preview URL 執行 Playwright browser smoke；僅驗證 preview URL，不替代手動登入與 `ProJED-TEST` read/write cleanup smoke。 |
| `ai-doc/dev_task.md` | Release Gate Rule Updated | Release governance | Release Gate 指令已補固定規則：正式部署前預設需要 Level 3；`ProJED-TEST` 是固定測試環境與受控試爆場；Supabase Branch 預設不用，只保留明確授權例外。 |
| `ai-doc/decisions/ADR-037-fixed-test-environment-and-level3-release-gate.md` | Accepted / Local browser origin addendum | Local test runtime | 固定測試瀏覽器入口為 `http://localhost:4000/`；`127.0.0.1` 僅作 loopback bind、相容性 CORS 或歷史證據，並由 `npm run verify:local-origin` 防回歸。 |
| `ai-doc/dev_task.md` | DEV-080 完成／Local QA-QC PASS／未 Release | Local test runtime | 統一 launcher、Auth redirect、active browser verifier 與新 QA/QC 證據的 canonical origin；不改 production、DB loopback、P9／preview 或歷史 evidence。 |

PM 治理註記：本決策採 HCS 引導模式 `1B/2B/3B`。後續 AI 可自動判斷 Level 3 是否 required / not required / blocked；若判定 skip，必須記錄理由。此規則不授權自動 production deploy、不授權自動接受 Supabase Branch 成本、不授權在未備份下執行破壞性 `ProJED-TEST` 測試。

## Documentation Map Update - 2026-07-07

### DEV-046: 全任務表面拖曳一致化與拖曳把手退役

| 文件 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/specs/SPEC-046-universal-task-surface-drag.md` | Implemented / Local Automated QA Passed / Production Not Authorized | DEV-046 / DEV-028 / DEV-029 / DEV-039 / DEV-044 | 定義並記錄桌機與手機所有階層 task surface 都從整個任務本體拖曳，不再依賴拖曳把手；已完成 WBS list、Kanban card、checklist row、task-backed column header、shared sidebar 與 workbench row-root implementation，並保留 click-to-details、桌機右鍵、手機 pan-first、mobile compact action rail、workbench row-root drag 與 undo grouping。 |
| `ai-doc/qa/QA-DEV-046-universal-task-surface-drag.md` | Automated QA Passed / Manual QC Not Executed / Physical-Phone Supplemental Not Executed / Production Not Authorized | DEV-046 | QA 真實操作驗證計畫與本機自動化證據，包含所有階層 desktop/list/card/checklist/workbench whole-surface drag、mobile quick tap / short pan / long press、deep hierarchy、interactive controls、permission、undo、visible error sweep 與極限操作測試；人工真機 supplemental 尚未執行。 |
| `ai-doc/dev_task.md` | DEV-046 Implemented / Local Automated QA Passed / Production Not Authorized | DEV-046 | 登錄 Human Decision Brief、授權邊界、RD Handoff Contract、Deferred Scope Audit、All-Phase Coverage Matrix、完成 gates 與未完成的人工真機 / production release 邊界。 |

PM 治理註記：DEV-046 是新的交付點，不能被視為 DEV-039 Phase 2A 的小修。DEV-039 只處理全域任務平台 row-root drag parity；DEV-046 擴大到桌機/手機、所有階層的列表/卡片/待辦清單任務 surface 與拖曳把手退役。2026-07-07 已完成本機 RD implementation 與 automated QA gates；production deploy、merge/PR/release artifacts 與手機實機 supplemental 仍未授權/未執行。

## Documentation Map Update - 2026-07-06

### Current Direct-Work Boundary

本輪續接 `[$dev-pm] 完成DEV-045開發` 時，`ai-doc/dev_task.md` 是唯一任務排序與授權入口。2026-07-12 DEV-045 Phase 1 shared condition UI / per-board Builder與 Phase 2 local v3 service / validator / Edge source已完成本機 RD/QA/QC。DEV-025 mutating DB QC、DEV-040 remote Edge / production injection、DEV-044 destructive recovery與 DEV-045 Phase 3/4仍需 Supabase、deployment-release-gate、人類重返或受控 production gate。

2026-07-09 使用者回報 DEV-028 人工親自點擊 QC 通過；後續開發排序不再把 DEV-028 manual QC 當作 active blocker，但 production deploy 仍需另行授權。`verify:remaining-external-gates` 是 read-only PM evidence，用來確認剩餘 gate 邊界未被誤關閉，不代表任一外部 Gate 完成。

| 類別 | 目前狀態 | 下一步 |
|---|---|---|
| 產品 RD | DEV-045 Per-Board v3 Phase 1-2 Local Implemented / Automated QA-QC Passed | 本機開發已完成；舊 v2 remote path frozen。需要發布時以 v3 source進入 Level 3與 deployment-release-gate。 |
| PM task board | Canonical Index Added / DEV-045 v3 Redirect Applied | `dev_task.md` 已補總任務清單；DEV-045 / DEV-037 維持同一行事曆 workstream；`verify:remaining-external-gates` 已更新為現行 v3 release-boundary evidence，仍只讀且不代表 remote gate 完成。其他 DEV 邊界不變。 |
| DEV-011 / DEV-012 | Done / Production Release Deployed / Production UI Smoke Passed | `verify:dev-011-012-production-ui-smoke-readiness` 與 guarded executor self-check 已通過；2026-07-09 使用者允許 production fixture 後第一次實跑揭露 `rag_sync_jobs` first-publish ordering 問題，已以 hotfix branch `歷史 RAG release` commit `目前分支既有 RAG 修正` 走 release gate 部署。正式站載入 `assets/index-BkwGqGCZ.js` / `assets/index-BrAYM5iH.css`，重跑 production fixture smoke 通過，DB 查證 `published_record_found=true`、`record_task_links=2`、`rag_enabled=true`、`source_document_present=true`，cleanup 通過。 |
| DEV-025 | DB Read-only Preflight Passed / Fixture + Execution Readiness Gates Added / Guarded Mutating Executor Added / Mutating QC Pending | 正式 DB 已具備 RPC / grants / constraints；已新增 read-only fixture-readiness harness、execution-readiness static gate 與 guarded mutating executor self-check。下一步需 staging / disposable fixture 或 production-safe test workspace/board，先驗證腳本防呆、fixture 標記、最小資料形狀與 mutation opt-in，再驗證 RPC、RLS、audit log、資料一致性與 RAG visibility。 |
| DEV-028 | Local Automated QA Passed / Manual Click QC Readiness Gate Added / User-Reported Manual Click QC Passed | `verify:dev-028-manual-click-qc-readiness` 已補 read-only checklist gate；2026-07-09 使用者回報 MAN-028-001 至 MAN-028-028 人工親自點擊通過，若需稽核級證據仍應補逐項截圖/錄影。 |
| DEV-035 | Supabase DB Role QC Passed / Production Not Deployed | `delete_workspace` owner/admin/member/viewer/outsider matrix、workspace list reload、tenant-scoped cascade 與 execute grants 已通過；production front-end release 需另行授權。 |
| DEV-037 / DEV-045 / DEV-040 | Calendar workstream + P0 guards | DEV-045 v3 Phase 1/2本機 RD/QA/QC已完成，舊 v2 remote gate frozen；DEV-037 v1 compatibility由 v3 materialization / feed regression承接；DEV-040 remote Edge仍走獨立 Supabase / release gate。 |
| DEV-038 / DEV-042 / DEV-044 | Production Release Deployed / Local + Production Smoke Passed | Firebase Hosting 正式站載入 `assets/index-BU14rK7W.js` / `assets/index-CYqvildz.css`；HTTP artifact check、production browser smoke 與 authenticated production UI smoke passed；DEV-042 真機驗證已由使用者回報通過。DEV-044 durable/destructive recovery 仍需另行 gate。 |
| DEV-045 | Production Released / Level 4 Passed / Cleanup Complete | 逐看板獨立filter snapshot、v3 DB / Edge、Firebase live、preview / ICS identity、token lifecycle、v1 client觀察與cleanup均已完成。 |

### DEV-045: 行事曆訂閱篩選器建構器與即時預覽

| 文件 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/specs/SPEC-045-calendar-subscription-filter-builder-preview.md` | Per-Board v3 Phase 1-2 Local Implemented / Automated QA-QC Passed / Release Gate Required | DEV-045 / DEV-037 / DEV-039 | 逐看板 `board_filters`、shared controls、state isolation、batch copy、v1/v2 materialization、permission與 preview/feed parity已完成本機實作；v2 inheritance被 intentional replacement。 |
| `ai-doc/qa/QA-DEV-045-calendar-subscription-filter-builder-preview.md` | Revised v3 QA Executed / Local Gates Passed / Release Gate Required | DEV-045 | 已執行 v3 UI、state、payload、compatibility、DB/Edge source、permission與 viewport驗證；舊 v2 passes維持歷史證據。 |
| `ai-doc/qc/QC-DEV-045-calendar-subscription-builder-preview.md` | Per-Board v3 Phase 1-2 Local QC Passed / Historical v2 Evidence Preserved | DEV-045 | 保存舊 v2事實，並新增 current v3 automated QC、local DB rollback、Deno與 regression evidence。 |
| `ai-doc/dev_task.md` | DEV-045 Phase 1-2 Local Complete / Phase 3-4 Release Gate Required | DEV-045 | 登錄完成狀態、current evidence、Deferred Scope Audit與 release re-entry boundary。 |

PM 治理註記：DEV-045 仍承接 DEV-037 的 source-scope / permission / feed safety，但 v3 不再使用 global / override。v1 rows保持可讀與原 feed；編輯時 materialize 成逐看板 draft，使用者預覽並儲存後才升級。預設所有當下可讀看板進入 snapshot，未來新增看板不自動進入既有外部連結。

### DEV-044: 上一步復原範圍擴充與低資料庫成本治理

| 文件 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/specs/SPEC-044-undo-recovery-scope-expansion.md` | Phase 1 + Phase 2 Safe Slice Production Release Deployed / Local + Production Smoke Passed | DEV-044 / DEV-001 / DEV-028 / DEV-039 | 定義 ordinary undo 與 destructive recovery 分流；Phase 1 已擴充低成本 client-side command stack，Phase 2 safe slice 已加入 batch/reorder/placement command grouping；已發布 safe scope，不新增 DB history table，不把 workspace delete、權限、匯入覆蓋、AI 批次改寫或 board workspace transfer 納入一般 Ctrl+Z。 |
| `ai-doc/qa/QA-DEV-044-undo-recovery-scope-expansion.md` | Phase 1 + Phase 2 Safe Slice Production Release Deployed / Local + Production Smoke Passed | DEV-044 | 記錄 Phase 1 undo coverage、async/suppress stack guard、record snapshot restore、board stable id、editor history scope、service write count、Phase 2 batch/placement/reorder gate、destructive action exclusion cases 與 production release evidence。 |
| `ai-doc/qc/QC-DEV-044-undo-recovery-scope-expansion.md` | Phase 1 + Phase 2 Safe Slice Production Release Deployed / Local + Production QC Passed | DEV-044 | 記錄 DEV-044 本機 QC 事實與 release evidence：static 25/25、browser board title / suppress / record archive restore、Phase 2 batch/reorder/placement static gate、DEV-013/039/006 regression、TypeScript、production build、artifact/browser/auth smoke。 |
| `ai-doc/dev_task.md` | DEV-044 Phase 1 + Phase 2 Safe Slice Production Release Deployed / Local + Production Smoke Passed | DEV-044 | 登錄目前交付邊界：Phase 1 local ordinary undo 與 Phase 2 safe slice 已完成並發布；DB migration、durable recovery、board workspace transfer undo 與 destructive recovery 仍需另行 gate。 |

PM 治理註記：DEV-044 不是建立遠端歷史紀錄系統，而是先把既有 `useUndoStore` Command Pattern 擴充到高頻、低成本、可用既有 service 反向操作復原的範圍。Phase 1 + Phase 2 safe slice 已完成本機實作、自動化 gate 與 Firebase Hosting production release；資料庫費用 guardrail 仍是本 DEV 的一級驗收：push undo 不得新增遠端寫入；只有使用者真的按 undo / redo 時才執行等同正常操作的反向寫入。Durable recovery、跨裝置 undo、workspace / board delete 完整復原、board workspace transfer undo、權限 audit、匯入 rollback、AI 批次版本化仍需另行授權。

## Documentation Map Update - 2026-07-05

### DEV-042: 手機與桌機共用左側 Inline 面板排列

| 文件 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/specs/SPEC-042-mobile-left-sidebar-offcanvas-collapse.md` | Shared Inline Width Alignment Local Verification Passed / Production Not Deployed | DEV-042 / DEV-039 / DEV-054 | 目前權威契約為手機與桌機共用同一 `Sidebar`／`TaskWorkbenchPanel`，且手機兩面板 computed width 必須一致；舊 Off-Canvas／234px／default-open 只保留歷史。 |
| `ai-doc/qa/QA-DEV-042-mobile-left-sidebar-offcanvas-collapse.md` | Shared Inline Width Alignment Local QA Passed / Production Not Deployed | DEV-042 / DEV-054 | 390／320 mobile 兩面板同寬、1440 desktop、單／雙面板、無 overlay/backdrop、Escape、visible error 與未歸位任務回歸均已驗證。 |
| `ai-doc/qc/QC-DEV-042-mobile-left-sidebar-offcanvas-collapse.md` | Shared Inline Width Alignment Local QC Passed / Production Not Deployed / Physical Supplemental Pending | DEV-042 / DEV-054 | static 22/22 + browser 8/8，390px=340px、320px=272px，且兩面板共用同一 width helper 與 viewport clamp；未部署 production。 |
| `ai-doc/dev_task.md` | DEV-042 Shared Inline Width Alignment Local Verification Passed / Production Not Deployed | DEV-042 | 共用元件、inline reflow 與手機工作區清單／全域工作台同寬契約均已本機驗證；production deploy 仍需另行 release gate。 |

PM 治理註記：2026-08-24 使用者明確要求手機面板不得覆蓋看板且不得另寫元件，因此 Shared Inline 契約是對 Off-Canvas、default-open、234px 與 128px gutter 的 `Intentional replacement`。本輪再依使用者指令補上手機 Sidebar 與 TaskWorkbench computed width 必須一致，兩者共用同一 width helper 與 viewport clamp；實際內容與狀態來源仍和桌機共用。未歸位任務可由 Workbench 跨 inline 邊界拖入看板，placed row 不可拖。本輪 width alignment 已完成本機驗證，未部署；2026-07-06 production／真機證據只代表舊 Off-Canvas 版本。DB schema、migration、RLS/RPC、完整 Sidebar IA redesign 不在本輪範圍。

### DEV-028 Addendum: 任務名稱僅限詳情頁編輯

| 文件 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/specs/SPEC-028-cross-mode-trello-like-task-interactions.md` | Detail-Only Title Edit Addendum Implemented / Local Automated QA Passed / Manual Click QC Readiness Gate Added / User-Reported Manual Click QC Passed | DEV-028 / DEV-029 | 任務名稱唯一編輯入口已落到 `TaskDetailsModal` / 任務詳情頁 title input；看板卡片、L3+ 待辦列、工作台排序列、清單列、甘特列與心智圖節點不再提供 pencil、F2、`t`、右鍵重新命名、雙擊標題或直接打字 rename。 |
| `ai-doc/qa/QA-DEV-028-cross-mode-trello-like-task-interactions.md` | Detail-Only Title Edit QA Updated / Local Automated QA Passed / Manual Click QC Readiness Gate Added / User-Reported Manual Click QC Passed | DEV-028 / DEV-029 | 更新 Zero-Tolerance、MAN-028、FMEA 與 QC handoff evidence；`verify:dev-028-manual-click-qc-readiness` 保護人工 checklist 與證據邊界；自動化已覆蓋外層 task surface 無 rename、詳情頁 title edit、context menu 無重新命名、新增任務導向詳情 title edit、DEV-029 mobile pan-first regression；2026-07-09 使用者回報人工親自點擊通過。 |
| `ai-doc/qc/QC-DEV-028-detail-only-title-edit-addendum.md` | Local Automated QC Passed / Manual Click QC Readiness Gate Added / User-Reported Manual Click QC Passed | DEV-028 / DEV-029 | 記錄本輪 RD/QC 事實驗證、通過命令、manual readiness gate、lint 既有 unrelated blocker、production 未部署與 2026-07-09 使用者回報 MAN-028 人工親自點擊通過。 |
| `ai-doc/dev_task.md` | DEV-028 Addendum Implemented / Local Automated QA Passed / Manual Click QC Readiness Gate Added / User-Reported Manual Click QC Passed / Production Not Deployed | DEV-028 | 記錄授權邊界：已完成產品碼與 verifier 實作，並新增 manual readiness gate；2026-07-09 使用者回報人工親自點擊 QC 通過；production deploy、schema/migration 另行 gate。 |

PM 治理註記：本 addendum 取代 DEV-028 舊版「明確改名入口 / 桌機直接打字 / 手機命名鍵盤 / 外層 rename」契約。本輪已依使用者授權完成 RD：任務名稱編輯集中到任務詳情頁 title edit；外層任務 surface 只負責開詳情、拖曳、選取與其他非 rename 控制。資料模型、DB schema、production deploy 不在本輪授權範圍。

### DEV-029 Addendum: 手機精簡任務操作列與長按拖放

| 文件 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/specs/SPEC-029-mobile-pan-first-touch-interactions.md` | Phase 1B Implemented / Local Automated QA Passed / Production Not Deployed / Hotfix Covered | DEV-029 / DEV-028 | 依 HCS `1B 2B 3A` 完成手機限定 addendum：手機長按任務後任務浮起，viewport 上方顯示有文字標籤的 compact action rail；只保留標示完成/取消完成、新增同階、新增下層、刪除；可拖曳到任務位置排序，也可 drop 到低風險操作；drop 到刪除只開確認。2026-07-05 已補手機拖曳把手短滑 pan、把手長按分流、drag-action 邊緣 auto-scroll 與 touchcancel / pointercancel / blur / visibility / Escape / timeout 退出不卡死。電腦版完全不改。 |
| `ai-doc/qa/QA-DEV-029-mobile-pan-first-touch-interactions.md` | Phase 1B Local Automated Browser QA Passed / Physical Phone Supplemental Not Executed / Hotfix Covered | DEV-029 | 新增並執行 QA-029-I 與 hotfix 可自動化案例，驗證手機頂部文字 compact action rail 精簡、任務浮起、拖曳排序、手機拖曳把手短滑 pan、拖曳把手長按進 mobile action mode、drag-action 右邊緣 auto-scroll board、欄位底部 auto-scroll column、touchcancel 退出不卡死、drop 到完成/新增下層/刪除確認、短滑 pan 不被破壞、quick tap 開詳情、工作台列長按 action rail 與桌機 click regression。 |
| `ai-doc/dev_task.md` | DEV-029 Addendum Implemented / Local Automated QA Passed / Production Not Deployed | DEV-029 | 記錄本輪已授權並完成產品程式碼、verifier 與本機自動化 QA；production deploy、schema/migration、手機非 board modes 與 physical-phone supplemental 仍未授權 / 未執行。 |

PM 治理註記：DEV-029 Phase 1B 是 mobile-only interaction addendum，不推翻 Phase 1 pan-first。短滑仍優先 pan，quick tap 仍開詳情，長按才進 drag-action mode。刪除、改名、指派、依賴、複製、升降階等桌機或高風險功能不得回流到手機 compact action rail；桌機 context menu 必須保持原樣。本輪 RD implementation、拖曳把手 / touchcancel 防卡死 hotfix、edge auto-scroll hotfix 與 local automated QA 已完成；production deploy 與 physical-phone supplemental 尚未執行。

### DEV-041: PWA 更新通知與快取恢復

| 文件 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/specs/SPEC-041-pwa-update-notification-cache-recovery.md` | Production Release Deployed / Local + Production Smoke Passed / One-Click Latest Local Hotfix Passed | DEV-041 / DEV-034 | 定義並實作正式部署前的新版本可見更新提示、更新按鈕、PWA lifecycle state、stale chunk/cache recovery、reload loop guard、ErrorBoundary recovery 整合、DEV-034 regression 與 production release gate 邊界；2026-07-07 已補一鍵更新到最新版 local hotfix，production redeploy 未執行。 |
| `ai-doc/qa/QA-DEV-041-pwa-update-notification-cache-recovery.md` | Local + Production QC Passed / Production Release Deployed / One-Click Latest QA Updated | DEV-041 / DEV-034 | 規劃 static/browser QA：`onNeedRefresh` 顯示更新提示、更新按鈕 latest reload flow、dismiss/later、offline ready、chunk-load recovery、cache clear scope、ErrorBoundary integration、mobile/desktop UI、accessibility、DEV-034 regression、TypeScript/build 與 production deploy evidence 禁止過度宣稱。 |
| `ai-doc/qc/QC-DEV-041-pwa-update-notification-cache-recovery.md` | Production Release Deployed / Local + Production QC Passed / Mobile Visibility Hotfix Passed / One-Click Latest Local Hotfix Passed | DEV-041 / DEV-034 / DEV-039 / DEV-029 | 記錄 release boundary、local QC、production build artifact、pre-deploy production-like smoke、Firebase deploy、post-deploy HTTP/browser smoke、authenticated production UI smoke、mobile update visibility hotfix、2026-07-07 one-click latest local hotfix、residual risks 與 rollback target。 |

PM 治理註記：DEV-041 已完成 Phase 1 implementation、local QC 與 Firebase Hosting production release；正式站 `https://projed-cc78d.web.app/` 已於 hotfix 後載入 `assets/index-BXtRfIba.js` 並通過 post-deploy browser smoke。手機未看到更新提示的缺口已補：app shell bundle hash check、`updated` state 與「已更新到新版」提示。2026-07-07 已完成 local one-click latest hotfix：使用者按更新時清 app Cache Storage / service worker registration 後 reload 最新 app shell，避免 stale queued worker callback；此 hotfix 尚未部署 production。強制更新、release notes 後端、版本 API、analytics、push/email notification、DB schema / migration / RLS / RPC 不屬於目前授權範圍。

## Documentation Map Update - 2026-07-04

### DEV-029: 手機 Pan-First 觸控手勢仲裁

| 文件 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/specs/SPEC-029-mobile-pan-first-touch-interactions.md` | Phase 1 + Phase 1B Implemented / Local Automated QA Passed / Production Not Deployed / Hotfix Covered | DEV-029 / DEV-028 | 定義並記錄手機 coarse pointer 的 pan-first 手勢仲裁：任務卡、子任務列、欄位、空白處與手機拖曳把手短滑優先移動畫面並 suppress click-through；手機 task surface 無位移 tap 仍開任務詳情；長按進入 compact action rail 與 drag-action mode，可排序、完成、新增下層、刪除確認；drag-action 靠近 board / column 邊緣會 auto-scroll；touchcancel / pointercancel / blur / visibility / Escape / timeout 可退出不卡死；桌機不變。 |
| `ai-doc/qa/QA-DEV-029-mobile-pan-first-touch-interactions.md` | Phase 1 + Phase 1B Local Automated Browser QA Passed / Physical Phone Supplemental Not Executed / Hotfix Covered | DEV-029 | 驗證手機任務卡主體、L2+ 子任務列與拖曳把手不需找縫隙即可 pan，短滑不得開 `TaskDetailsModal`、rename、context menu 或 drag；L2+ 垂直/水平 pan 需產生 `scrollTop` / `scrollLeft` 位移；Phase 1B compact action rail、長按浮起、把手長按、edge auto-scroll、touchcancel 退出、drop target、工作台列與桌機不變回歸均已納入 browser matrix；真機 H01-H04 未執行。 |
| `ai-doc/qc/QC-DEV-029-mobile-pan-first-touch-interactions.md` | Local Automated Browser QC Passed / Physical Phone Supplemental Not Executed / Production Not Deployed / Hotfix Covered | DEV-029 | 記錄 RD 修正、DEV-029 static 32/32、browser matrix 覆蓋 L2+ scroll displacement、手機拖曳把手短滑 pan、把手長按、edge auto-scroll、touchcancel 退出不卡死、DEV-028 regression、TypeScript、build:test evidence；明確標示未執行 production deploy、Phase 2 與 physical-phone supplemental cases。 |
| `ai-doc/specs/SPEC-028-cross-mode-trello-like-task-interactions.md` | Compatibility Note Added for DEV-029 / Existing Implementation Preserved | DEV-028 / DEV-029 | 補充手機相容例外：DEV-028 的單擊開詳情仍治理桌機與一般 cross-mode 契約，但手機 coarse pointer 的任務卡短滑安全由 DEV-029 優先；長按任務操作選單仍保留。 |
| `ai-doc/qa/QA-DEV-028-cross-mode-trello-like-task-interactions.md` | Compatibility Note Added for DEV-029 / Manual Click QC Readiness Gate Added / User-Reported Manual Click QC Passed | DEV-028 / DEV-029 | 補充 QA 相容註記：MAN-028 mobile cases 若在 DEV-029 實作後執行，需把手機短滑任務卡不開詳情納入零容忍；手機 tap-to-details 不得覆蓋 pan-first；manual readiness gate 已保護 checklist 與 evidence boundary；2026-07-09 使用者回報人工親自點擊通過。 |

PM 治理註記：DEV-029 是 DEV-028 mobile interaction follow-up，不推翻桌機 click-to-details，也不取消手機 quick tap 開詳情。Phase 1 已依使用者要求完成 RD implementation 與本機 automated/browser QC；真機回饋後已恢復手機無位移 tap 開詳情。2026-07-05 Phase 1B 已完成手機 compact action rail 與長按拖放實作及本機自動化 QA；同日依真機回饋補強手機拖曳把手 pan pass-through、drag-action edge auto-scroll、touchcancel / pointercancel / blur / visibility / Escape / timeout 退出防卡死，並通過本機 browser QA。production deploy、手機非 board modes 重新開放、再次取消或重定義手機 tap-to-details、桌機 context menu 修改仍需要使用者另行授權。H01-H04 physical-phone 補充案例尚未完整執行，不得宣稱真機手感已簽核。

### DEV-039 Phase 2A Addendum: 全域任務平台任務列拖曳觸發窗口一致化

| 文件 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/specs/SPEC-039-task-filter-core-and-workbench-profiles.md` | Phase 2A Implemented / Local Automated QC Passed / Release Not Authorized | DEV-039 / DEV-028 / DEV-029 | 已完成 `已歸位任務` 與 `未歸位任務` 拖曳觸發窗口一致化，採未歸位任務的整列 root 觸發方式為主；只收斂 `TaskWorkbenchPanel.WorkbenchDragCard` row shell / root hit area，保留左鍵詳情、右鍵 `GlobalContextMenu`、手機長按 compact action rail、hierarchy cue 與日期資訊，不改 sensor、資料模型、DB/RLS/migration 或 production deploy。 |
| `ai-doc/qa/QA-DEV-039-task-filter-core-and-workbench-profiles.md` | Phase 2A QA Passed / Local Automated QC Passed | DEV-039 | 已執行真實操作驗證：static gate 檢查兩種 row root 都掛 draggable/touch/click/context-menu bindings，browser gate 驗證未歸位 row 與所有任務排序 row 的左側、title 中段、右側三個 sample points 都命中 row root，並以真實雙向 placement drag 覆蓋拖曳流程；同時驗證右鍵選單與 `Escape`、left click details、mobile long press action rail、DEV-028/029/039 regression、TypeScript 與 build。 |
| `ai-doc/qc/QC-DEV-039-task-filter-core-and-workbench-profiles.md` | Phase 2A Local Automated QC Passed / DB-Unchanged / Production Not Deployed | DEV-039 | 記錄 Phase 2A static 30/30、browser row-root hit-test、shared right-click menu、真實雙向 placement drag、DEV-028/029 regression、TypeScript 與 `build:test` evidence；明確標示未執行 DB/RLS/migration、production deploy 或手機新手勢。 |

PM 治理註記：本 addendum 已完成產品碼與本機自動化 QC，不代表 production release 已完成。若後續實作需要改 sensor、資料模型、DB/RLS/migration、production deploy 或手機新手勢，必須停止並回到人類授權。

### DEV-039 Phase 2 Addendum: 全域任務平台跨看板資料來源與刪除有效可見性

| 文件 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/specs/SPEC-039-task-filter-core-and-workbench-profiles.md` | Phase 2 Cross-Board Source Slice Implemented / Local Automated QC Passed / DB-Unchanged | DEV-039 / DEV-028 / DEV-036 | 依使用者確認的系統架構完成 Phase 2 cross-board source / deletion effective visibility slice：`所有任務排序` 跨所有可見看板顯示任務，不再只依 active board；資料源由 `listWorkbenchTasks()` / `mergeUnplacedTasks()` / `isTaskEffectivelyVisible()` 形成，排除 archived task、archived ancestor descendant、missing-parent orphan，並以 `列表 / 群組` 顯示設定控制 `group/list` 容器；任務台清單採 dense text rows，移除大卡片、獨立拖曳圖示與日期 chip，以縮排/字重呈現 hierarchy depth，`未歸位` / `所有任務排序` 為 sticky section headers，collapsed rail 與 expanded collapse button 改為 chevron pair。 |
| `ai-doc/qa/QA-DEV-039-task-filter-core-and-workbench-profiles.md` | Phase 2 Cross-Board Source Slice QA Passed / Partial-Error UI Follow-up Not Authorized | DEV-039 | 補入並驗證 Phase 2：active board independence、active board switch stability、filter selected board semantics、deleted task removal、archived ancestor removal、group/list 預設不顯示與手動顯示、missing-parent orphan 排除、dense text rows、hierarchy indentation、sticky section headers、compact collapsed rail、整列拖移、unplaced merge identity、source overwrite guard、browser cross-board/deletion proof；visible partial/error summary、RPC/RLS/migration、production smoke 未納入本輪。 |
| `ai-doc/qc/QC-DEV-039-task-filter-core-and-workbench-profiles.md` | Phase 2 Cross-Board Source Slice Local Automated QC Passed / DB-Unchanged / Production Not Deployed | DEV-039 | 記錄 cross-board source static/browser verifier、group/list 顯示設定與 orphan 殘留 hardening、dense text row placement regression、sticky section header scroll proof、compact collapsed rail / expanded chevron collapse proof、parity regression、TypeScript、build:test evidence；明確標示未執行 Supabase RPC/RLS/migration、正式資料修復/刪除與 production deploy。 |

PM 治理註記：本次已依使用者 `執行開發` 授權完成 DEV-039 Phase 2 的前端 / local-test / existing-service adapter slice，不代表已授權 remote migration、RLS/RPC、production deploy、正式資料修復或資料刪除。Visible partial/error summary UI 仍是 follow-up；若需要 Supabase RPC/RLS/migration、正式資料修復或資料刪除，必須停下走 human re-entry 與對應 gate。

## Documentation Map Update - 2026-07-03

### DEV-040: 正式環境同型 BUG 風險硬化與驗證

| 文件 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/specs/SPEC-040-production-environment-risk-hardening.md` | Production Release Deployed / Original BUG Smoke Passed / P0 Local Addendum Implemented / P0 Remote Read-only Preflight + Remote Readiness Static Gate Passed / Extended Matrix Partially Covered | DEV-040 / DEV-011 / DEV-020 / DEV-027 / DEV-037 / DEV-039 | 依正式環境 2 個已發生 BUG 推導同型風險，定義 7 個高風險點：備份匯入 dependencies、RAG timeout、新增看板 temp id race、member stale response、tag stale response、Google Calendar timeout、MindMap localStorage-only 語意；包含 End-State、Architecture Memory Capsule、Phase Roadmap、RD Handoff Contract、Deferred Scope Audit 與 All-Phase Coverage Matrix。原 hotfix slice 已部署 production，原始 2 BUG flow 正式站 smoke 通過；2026-07-06 補 P0 本機 addendum；2026-07-07 production read-only preflight 與 remote-readiness static gate 確認 DB substrate 與本機 Edge/source governance，但 remote Edge 尚未部署 timeout guard。 |
| `ai-doc/qa/QA-DEV-040-production-environment-risk-validation.md` | QA Plan Complete / Local + P0 Addendum QC Executed / P0 Remote Read-only Preflight + Remote Readiness Static Gate Passed / Production Smoke Executed for Original BUG Flows | DEV-040 | 針對 7 個正式環境風險制定 FMEA、P0/P1/P2 測試案例、local / production-like / production smoke evidence 要求，以及 regression gate；已完成原始 2 BUG production authenticated UI smoke、2026-07-06 P0 local addendum QC、2026-07-07 P0 read-only production preflight 與 remote-readiness static gate。 |
| `ai-doc/qc/QC-DEV-040-production-environment-risk-validation.md` | Production Release Deployed / Production Authenticated UI Smoke Passed for Original BUG Flows / P0 Local Addendum QC Passed / P0 Remote Read-only Preflight + Remote Readiness Static Gate Passed / Extended 7-Point Matrix Partially Covered | DEV-040 / DEV-011 / DEV-020 / DEV-027G / DEV-028 / DEV-039 | 記錄 local/source/browser QC、Firebase Hosting deploy、artifact hash、post-deploy smoke、Supabase P5/P6 smoke、OAuth start smoke、正式站 authenticated UI smoke、P0 local addendum、P0 production read-only preflight 與 remote-readiness static gate；原始 2 BUG flow 通過，Edge deploy、production timeout injection、完整 DB count smoke 與 member/tag/Google Calendar/MindMap 等延伸矩陣剩餘項未過度宣稱。 |

PM 治理註記：DEV-040 是正式環境同型 BUG 風險硬化交付點，來源為「本機測沒問題、正式環境才卡住或資料消失」的系統性差異。本輪已完成 local/source/browser automated QC、Firebase Hosting production deploy、原始 2 BUG 正式站 authenticated UI smoke、P0 production read-only preflight 與 remote-readiness static gate；可宣稱原始 2 BUG flow 已通過 production smoke，且 production DB 具備依賴資料 substrate，本機 Edge/source governance 已可進入受控 deploy gate。不得宣稱 RAG timeout 已 live-protected，因 remote Edge Function 尚未部署本地 timeout guard；也不得宣稱 7 點延伸矩陣全部關閉。member/tag stale、Google Calendar REST timeout、MindMap 跨裝置語意與完整備份匯入 DB count 仍需後續專項驗證。

## Documentation Map Update - 2026-07-02

### DEV-039: 任務過濾器核心與全域任務平台兩欄篩選重構

2026-08-04 status-filter refresh addendum：狀態資料立即儲存；只有直接任務或此次 ancestor roll-up 在目前 filter 下的 membership 確實改變時，共用 filter projection 才保留變更前狀態，直到使用者點擊工具列 `更新`。變更前後都命中或都不命中時不顯示更新；membership 回到既有投影時取消 pending。過濾器與更新區以共同外框、零間距及內部分隔線形成複合控制，整組位於復原／重做左側，並以唯一直接變更任務數 badge 溝通。無待更新項目時隱藏更新區，手機使用圖示 + badge。此項是對「任何狀態變更都顯示更新」的 `Intentional replacement`，未修改資料格式、schema 或 production。

| 文件 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/specs/SPEC-039-task-filter-core-and-workbench-profiles.md` | Phase 1/1A Implemented / Local Automated QC Passed / Phase 1B Implemented / Local Automated QC Passed / Phase 1C Implemented / Local Automated QC Passed / Phase 2 Cross-Board Source Slice Implemented / Local Automated QC Passed / Phase 2A Drag Trigger Parity Implemented / Local Automated QC Passed / Phase 2B Production Migration and Deploy Complete / Authenticated Smoke Pending / All-Phase Coverage Complete | DEV-039 / DEV-027D / DEV-028 / DEV-029 / DEV-036 | 定義任務過濾器共用核心、看板任務視圖一致化、顯示設定與過濾條件分離、全域任務平台單一過濾器入口：主畫面一顆 `過濾器` 按鈕，popover 內選看板並調同看板過濾器；Phase 1B 已補回未歸位 / 已歸位看板 placement lanes、雙向拖移與未歸位任務功能等價；Phase 1C 已完成 filter result parity 實作與本機自動化 QC；Phase 2 cross-board source slice 已完成 `listWorkbenchTasks()` / `mergeUnplacedTasks()` / `isTaskEffectivelyVisible()` / scoped `setNodes()`；Phase 2A 已完成未歸位與所有任務排序 row 使用一致 root drag surface，保留左鍵詳情、右鍵選單、手機長按、hierarchy cue 與日期資訊；Phase 2B 已完成未歸位任務的帳號歸屬 migration/service、RLS contract、一次性 local merge、production migration/readback 與 Firebase deploy；authenticated two-device smoke 待補；profile/storage/copy UI 仍取消。 |
| `ai-doc/qa/QA-DEV-039-task-filter-core-and-workbench-profiles.md` | Phase 1/1A QA Passed / Phase 1B QA Passed / Phase 1C QA Passed / Phase 2 Cross-Board Source Slice QA Passed / Phase 2A QA Passed / Local Automated QC Passed / All-Phase Coverage Complete | DEV-039 | 驗證計畫涵蓋共用 predicate、active filter count、五視圖一致性、Workbench 單一過濾器按鈕與 popover 內看板/過濾器、未歸位 / 已歸位看板 placement lanes、雙向拖移、任務卡功能等價、Phase 1C matchedTaskIds 結果一致、context-only ancestor、負責人 option source 對齊、Phase 2 cross-board source truth、deleted task removal、archived ancestor removal、group/list 顯示設定、missing-parent orphan 排除、source overwrite guard、Phase 2A row-root drag hit area、禁止 profile/save/copy UI、mobile viewport gates、phase exit rules 與 deferred verification audit。 |
| `ai-doc/qc/QC-DEV-039-task-filter-core-and-workbench-profiles.md` | Phase 1/1A + Phase 1B + Phase 1C + Phase 2 Cross-Board Source Slice + Phase 2A Drag Trigger Parity Local Automated QC Passed / Phase 2B Production Migration and Deploy Passed / Authenticated Smoke Pending | DEV-039 | 記錄 DEV-039 static/browser/regression/TypeScript/build gates、Phase 2B migration history、RLS table/policy/grant readback、Firebase deploy 與 Level 4 artifact provenance smoke；production OAuth feature smoke 因無安全測試帳號待人工補測。 |

PM 治理註記：DEV-039 採使用者最新一顆按鈕方案。全域任務平台是 BoardView 左側跨看板拖拉工作流，不得改成獨立整頁 route；工作台主畫面只保留 `過濾器` 按鈕，點開 popover 後才選看板並調同看板過濾器，讓使用者看板一個一個設定。Popover 內看板欄只切換正在設定哪個看板的過濾器；`所有任務排序` 目標是跨所有可見看板顯示，依各任務所屬看板套用該看板 filter state；看板 selector 不得與過濾器按鈕並列常駐在主畫面，也不得被當成來源範圍。`未歸位` 與 `已歸位看板` 是 placement lanes，不是過濾器或任務狀態；未歸位任務與已歸位任務功能等價且可雙向拖移，Phase 1B 已通過本機自動化 QC。Phase 1C 已完成實作與本機自動化 QC：同看板同條件下，看板與工作台必須以同一組 `matchedTaskIds` 作為結果真相；看板的祖先欄位 / 卡片可作 context-only container，工作台不得列為符合結果。Phase 2 cross-board source slice 已完成：`所有任務排序` 不再只取 active board，刪除 task / archived ancestor descendant 不得殘留；依 HCS `1C` 決策，`group/list` 容器預設不顯示但可由 `列表 / 群組` 顯示設定切換，missing-parent orphan 永遠不得當成有效任務；依使用者 UI 決策，任務台清單採密集文字列，移除不必要圖示、拖曳把手、大卡片、陰影與日期 chip，只保留文字資訊，並以縮排/字重/灰階提示 hierarchy depth；`未歸位` 與 `所有任務排序` 是 sticky section headers，不得被任務列捲動隱藏；collapsed rail 使用 `ChevronRight`，expanded collapse button 使用 `ChevronLeft`，不得回到 Notebook/clipboard/PanelLeftClose 類圖示卡片。Phase 2A 已完成工作台任務列 row-root drag surface parity 與 shared right-click menu，未改 sensor 或手機手勢。Phase 2B 已完成 account-owned unplaced-task slice、production migration/readback、Firebase deploy 與 Level 4 artifact smoke；authenticated two-device smoke 待補。profile、設定檔、儲存、另存、複製、全域/看板專屬 profile 已取消，不得回流到本 DEV。

## Documentation Map Update - 2026-06-29

### DEV-038: 設定中心作用範圍一致性與高風險防呆

| 文件 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/specs/SPEC-038-settings-scope-consistency-and-risk-guardrails.md` | Production Release Deployed / Local + Production Smoke Passed / DB unchanged | DEV-038 / DEV-036 / DEV-037 | 定義並已實作設定中心共同作用範圍 taxonomy，將目前看板、目前工作區、全域快照、外部連結、此裝置/目前帳號分清楚；特別處理備份全域匯出、目前看板匯入、目前看板回收桶與快速開啟的範圍語意；已發布 production。 |
| `ai-doc/qa/QA-DEV-038-settings-scope-consistency-and-risk-guardrails.md` | Production Release Deployed / Local + Production Smoke Passed / DB unchanged | DEV-038 | 驗證計畫與證據涵蓋 Settings header、section scope summary、匯入前確認、目前看板回收桶清空確認、看板權限 target、快速開啟裝置/帳號範圍、mobile viewport、regression gates 與 production release evidence。 |
| `ai-doc/qc/QC-DEV-038-settings-scope-consistency-and-risk-guardrails.md` | Production Release Deployed / Local + Production QC Passed / DB unchanged | DEV-038 | 記錄 DEV-038 static/browser/regression/TypeScript/build gates 與 production artifact/browser/auth smoke，並標示 DEV-037 source-scope Edge/DB contract 尚未執行。 |

PM 治理註記：DEV-038 是設定中心的橫向 IA 修正，優先保護高風險資料操作。本輪已完成本機 RD + QC 與 Firebase Hosting production release，未修改資料格式、DB schema、RLS 或 migration。DEV-037 繼續處理行事曆訂閱的資料來源契約；DEV-038 不重複其 Edge Function / DB validation 範圍。

### DEV-037: 行事曆訂閱來源範圍清晰化

| 文件 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/specs/SPEC-037-calendar-subscription-source-scope-clarity.md` | Implemented / Local Automated QC Passed / DB Deploy Pending / Production Not Deployed | DEV-037 / DEV-036 | 定義並已本機實作行事曆訂閱來源範圍模型，將 `目前看板`、`工作區全部看板`、`自訂範圍` 與 `來源 / 條件` summary 分清楚；filters 已支援 `scope_type` / `project_ids`，Edge Function 原始碼與 DB validation migration 已限制 Board scope 不外溢。 |
| `ai-doc/qa/QA-DEV-037-calendar-subscription-source-scope-clarity.md` | Implemented / Local Automated QC Passed / Supabase Live QC Pending | DEV-037 | 驗證計畫涵蓋 UI source summary、legacy subscription、Board scope ICS feed、Workspace scope 權限、DB validation、Edge Function、mobile viewport 與 Settings/Workspace regression gates；本輪完成 local automated gates，live Supabase DB/feed smoke 待 deploy gate。 |
| `ai-doc/qc/QC-DEV-037-calendar-subscription-source-scope-clarity.md` | Local Automated QC Passed / DB Deploy Pending / Production Not Deployed | DEV-037 | 記錄 DEV-037 static/browser/ICS/regression/TypeScript/build:test gates；明確標示 migration 未 apply、Edge Function 未 deploy、真 Supabase feed smoke 未執行。 |

PM 治理註記：DEV-037 是 DEV-036 Trello-like Workspace 模型在行事曆訂閱功能上的語意落地。本輪已完成本機 RD/QC 與 migration/function source，未套用遠端資料庫、未部署 Edge Function、未做 production smoke；正式啟用需另走 deployment-release-gate / Supabase gate。

### DEV-036: Trello-like Workspace Governance

| 文件 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/decisions/ADR-036-trello-like-workspace-governance.md` | Accepted | DEV-036 | 記錄採用 Trello-like Workspace 模型的架構決策：Workspace 是可新增的多 Board 治理容器，不限制為「我的工作區 / 共用工作區」兩筆固定資料；Board sharing 不等於 Board moving。 |
| `ai-doc/specs/SPEC-036-trello-like-workspace-governance.md` | Implemented / Local Automated QC Passed / DB unchanged | DEV-036 | 定義 DEV-036 End-State Architecture、Phase Roadmap、Fixed/Deferred Decisions、Phase 1 Workspace Create / Navigation MVP、Sidebar `+` 入口、backend-success-first create、First-run `我的工作區` 與 RD exit gate；Phase 1 已實作並通過本機自動化 QC。 |
| `ai-doc/qa/QA-DEV-036-trello-like-workspace-governance.md` | Local Automated QC Passed | DEV-036 | 驗證 Trello-like Workspace 治理模型，涵蓋多 Workspace 建立、create failure no-ghost、reload persistence、Board 建立/分享/搬移、Sidebar/Home 文案、mobile viewport 與回歸 gate。 |
| `ai-doc/qc/QC-DEV-036-trello-like-workspace-governance.md` | Local Automated QC Passed / DB unchanged | DEV-036 | 記錄 DEV-036 static、browser、DEV-035/030/025/026 regression、TypeScript、build 與 mobile 截圖證據；明確標示本 Phase 未新增 migration、RLS、billing 或 production deployment。 |

PM 治理註記：DEV-036 取代「只做我的工作區 / 共用工作區兩項」的舊方向。新方向是 UI 與資料模型均保留多 Workspace 能力；「我的 / 共用」若保留，只能作為 filter/view，不是固定資料容器。2026-06-29 HCS 引導決策已採 `1A / 2A / 3A`：Sidebar 工作區標題列 `+` 入口、Workspace create backend-success-first、First-run 建立 `我的工作區` 並允許後續多 Workspace。Phase 1 已實作 UI / store / local-test 驗證，不含 DB migration、RLS 或 production。

### DEV-035: 工作區刪除持久化修正

| 文件 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/specs/SPEC-035-workspace-delete-persistence-fix.md` | Implemented / Local Automated QC Passed / Supabase DB Role QC Passed / Production Not Deployed | DEV-035 | 定義工作區刪除後重新整理又出現的根因與修正方案：Supabase owner-only delete RPC、前端後端成功後才移除 UI、失敗 toast、active workspace/board/localStorage cleanup；2026-07-06 補 production Supabase DB role QC。 |
| `ai-doc/qa/QA-DEV-035-workspace-delete-persistence-fix.md` | Local Automated QC Passed / Supabase DB Role QC Passed / Production Not Deployed | DEV-035 | 驗證計畫涵蓋 static contract、local-test browser reload persistence、active workspace cleanup、Supabase owner/admin/member/viewer/outsider DB QC、failure-mode 與 regression gates；DB role matrix 已通過。 |
| `ai-doc/qc/QC-DEV-035-workspace-delete-persistence-fix.md` | Local Automated QC Passed / Supabase DB Role QC Passed / Production Not Deployed | DEV-035 | 記錄 DEV-035 static、browser、TypeScript、build、core regression、DEV-030 context menu regression、mobile 截圖與 production Supabase rollback-only DB role QC；另記錄 migration history drift 未覆寫 function。 |

PM 治理註記：DEV-035 是 P0 data consistency bug 交付點。此任務不重做工作區分組 UI、不新增回收桶；重點是把刪除成功定義改回「後端持久化成功」，並讓失敗可見。2026-07-06 已完成 target production Supabase DB role QC；production front-end release 仍需另行授權。

### SPEC-034: App 快速啟動、PWA 更新與加入主畫面指引 UX

| 文件 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/specs/SPEC-034-fast-start-pwa-install-guidance.md` | Done / Browser QC Passed / Local-first scope / QuickCaptureShell Retired | DEV-034 | 彙整本對話中對 App 開啟等待、出差臨時快記、PWA 自動更新、加入主畫面指引過於複雜的分析與開發方案；目前保留 PWA 安裝助理、設定頁快速開啟入口與本機 pending InboxItem queue；AuthGate 外 QuickCaptureShell 已由 DEV-039 全域任務平台 `未歸位` lane 取代。 |
| `ai-doc/qc/QC-DEV-034-fast-start-pwa-install-guidance.md` | Browser QC Passed | DEV-034 | 記錄 DEV-034 static、browser、TypeScript、lint、build 與截圖證據；明確排除正式雲端 Inbox、跨裝置同步與轉正式任務。 |

PM 治理註記：使用者已要求 `pm-dev 執行開發`，SPEC-034 提升為 `DEV-034 [交付點] App 快速啟動與加入主畫面 UX`。本輪安裝引導已通過 Browser QC；右下角 QuickCaptureShell 浮窗已退役，local-first pending queue 僅作全域任務平台未歸位資料來源。正式雲端 Inbox、跨裝置同步、今日區塊與轉正式任務不在本輪宣告完成，接 SPEC-002 後續交付。

## Documentation Map Update - 2026-06-26

### DEV-028: 四模式一致的 Trello-like 任務操作契約

| 文件 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/specs/SPEC-028-cross-mode-trello-like-task-interactions.md` | Implemented / 2026-07-05 Addendum Supersedes Rename Contract | DEV-028 | 定義清單、心智圖、看板、甘特四模式共用任務操作契約：單擊 = 選取 + 開詳情、保留 `TaskDetailsModal`、右鍵/長按任務選單、保留看板 Level 3+ 正面顯示與卡片資訊密度。2026-07-05 addendum 已取代舊版外層 rename / 直接打字命名契約，任務名稱只能在詳情頁 title edit。 |
| `ai-doc/qa/QA-DEV-028-cross-mode-trello-like-task-interactions.md` | QA Plan Updated / Local Automated QA Passed / Manual Click QC Readiness Gate Added / User-Reported Manual Click QC Passed | DEV-028 | 定義 DEV-028 Zero-Tolerance failures、四模式手動驗證矩陣、自動化 gate、MAN-028 人工親自點擊測試矩陣、ESC 關閉最上層暫時性 UI 與 QC handoff evidence；2026-07-06 已完成外層 rename 移除與詳情頁 title edit 自動化驗證，2026-07-07 已補 manual readiness gate，2026-07-09 使用者回報人工親自點擊 QC 通過。 |

DEV-028 已依 HCS 引導決策 1A / 2C / 3A / 4A / 5A / 6A 實作：快捷鍵採模式優先、右鍵/長按統一任務選單、單擊既有任務先選取再開詳情、保留 `TaskDetailsModal`、選取視覺採最小 highlight / ring。2026-07-05 使用者追加決策已取代 2C 與 explicit rename 相關契約：新增任務命名與既有任務改名都不得使用外層 rename，需進入詳情頁 title edit。2026-07-06 已完成 RD implementation 與本機 automated QC；使用者後續要求補人工親自點擊操作驗證，QA-DEV-028 已新增 MAN-028-001 至 MAN-028-028，2026-07-07 已補 `verify:dev-028-manual-click-qc-readiness` 保護 checklist 與 evidence boundary，2026-07-09 使用者回報人工親自點擊 QC 通過；production deploy 仍需另行授權。

## Documentation Map Update - 2026-06-19

### DEV-027F: Mind map UI polish after relationship-line QC

| Document | Status | DEV | Purpose |
|---|---|---|---|
| `ai-doc/qc/QC-DEV-027F-mindmap-ui-polish.md` | Browser QC Passed | DEV-027F | Records UI failures, fixes, screenshot evidence, and browser gate for viewport-safe relationship-line UI polish. |

### DEV-027E: Xmind-like note relationship line UX parity

2026-06-19 completion map:

| Document | Status | DEV | Purpose |
|---|---|---|---|
| `ai-doc/specs/SPEC-027E-xmind-note-relationship-line-ux-parity.md` | Implemented | DEV-027E | Defines Xmind-like note relationship line parity scope and non-goals. |
| `ai-doc/qa/QA-DEV-027E-xmind-note-relationship-line-ux-parity.md` | Executed | DEV-027E | Defines strict UI verification matrix for inline edit, endpoints, control points, style, shortcut, right-click, and zoom. |
| `ai-doc/qc/QC-DEV-027E-xmind-note-relationship-line-ux-parity.md` | Browser QC Passed | DEV-027E | Records static/browser/type/lint/build/regression evidence. |

| 文件 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/specs/SPEC-027E-xmind-note-relationship-line-ux-parity.md` | Implemented / Browser QC Passed | DEV-027E | 定義並已落地 ProJED 筆記型關聯線與 Xmind Relationship 的 UI/UX parity、資料延伸與 RD exit gate |
| `ai-doc/qa/QA-DEV-027E-xmind-note-relationship-line-ux-parity.md` | Browser QC Passed | DEV-027E | 驗證關聯線本體選取、inline label edit、endpoint/control point 拖曳、樣式控制、快捷鍵與 zoom 穩定性 |

### DEV-027D: Mind map date display and existing filter integration

| 文件 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/specs/SPEC-027D-mindmap-date-display-filter.md` | Shared Kanban Visual Addendum Implemented / Browser QC Passed | DEV-027D | 心智圖日期與既有 filter 契約；2026-09-03 起日期共用 `TaskDateBadge checklist`、標題共用狀態色，保留 `showStartDate` 與 metadata |
| `ai-doc/qa/QA-DEV-027D-mindmap-date-display-filter.md` | Shared Visual Addendum Browser QC Passed | DEV-027D | QA 驗證矩陣涵蓋共用元件、一般／逾期／完成語意、標題狀態色、UI bounds、filter 與 1440／768 viewport |
| `ai-doc/qc/QC-DEV-027D-mindmap-date-display-filter.md` | Shared Visual Addendum Local QC Passed | DEV-027D | static/browser/type/lint/build、DEV-060／062／075 回歸、rendered screenshots、失敗修正與 runtime 邊界 |

### DEV-027B: Xmind-like keyboard, zoom, tidy connector, and drag insertion preview polish

最新文件修訂（2026-06-19）：
- `SPEC-027B`、`QA-DEV-027B`、`QC-DEV-027B` 已改以 selection-first keyboard UX 為準。
- 新增任務後只選取，不立即進入編輯；原本直接打字改名的任務名稱契約已被 DEV-028 2026-07-05 addendum 覆蓋，WBS 任務名稱需改走詳情頁 title edit。
- 自動化驗證需覆蓋方向鍵選取、連續 `Enter` / `Tab` 新增、zoom、tidy connector 與 drag insertion preview。

| 文件 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/specs/SPEC-027B-xmind-interaction-polish.md` | Implemented / Browser QC Passed / DEV-028 Detail-Only Alignment | DEV-027B | 定義心智圖模式下一輪 Xmind-like polish：`Enter` 在目前任務下方新增同階任務、可縮放高解析畫布、shared trunk / bracket 整齊 connector、拖曳中明確 insertion placeholder / connector preview / ghost node；舊直接打字外層改名契約已由 DEV-028 覆寫。 |
| `ai-doc/qa/QA-DEV-027B-xmind-interaction-polish.md` | Browser QC Passed / DEV-028 Detail-Only Alignment | DEV-027B | 定義 DEV-027B 嚴格 UI 驗證計畫，包含 keyboard insertion order、zoom clarity / hit-test、tidy connector topology、drag insertion preview fidelity、desktop/laptop/mobile 截圖、DEV-027A regression gates 與 detail-only 命名覆寫。 |
| `ai-doc/qc/QC-DEV-027B-xmind-interaction-polish.md` | Browser QC Passed / DEV-028 Detail-Only Alignment | DEV-027B | 記錄 DEV-027B 事實驗證：Enter insert-after-selected、zoom controls / endpoint alignment、parent + 5 children tidy bracket、drag insertion preview fidelity、mobile zoom、DEV-027A regression gates；外層改名已由 DEV-028 QC 覆蓋。 |

DEV-027B 是 DEV-027 的支援開發點，承接使用者 2026-06-19 補充截圖與需求；不新增資料模型、不做 Xmind 匯入/匯出、不做 style panel。已落地 `Enter` insert-after-selected、zoom state / controls、parent-group bracket connector renderer 與 drag insertion preview，並補 `verify:dev-027b-xmind-interaction-polish`、`verify:dev-027b-xmind-interaction-polish-browser`。

## Documentation Map Update - 2026-06-18

### DEV-027: Xmind-like 心智圖模式

| 文件 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/specs/SPEC-027-xmind-like-mind-map-mode.md` | Implemented / Browser QC Passed / DEV-028 Detail-Only Alignment | DEV-027 | 定義 ProJED 新增 `心智圖` 模式：active board title 作為中心主題、WBS 任務作為分支、節點只顯示任務名稱、核心 Xmind-like 鍵盤與拖曳操作、直接共用既有 WBS 任務資料；2026-07-06 已加註 DEV-028 detail-only title edit 覆寫外層 rename。 |
| `ai-doc/qa/QA-DEV-027-xmind-like-mind-map-mode.md` | Browser QC Passed / UI Reopen Addendum / DEV-028 Detail-Only Alignment | DEV-027 | 定義並記錄心智圖入口、中心主題、分支顯示、Enter/Tab/Delete、詳情頁 title input 命名、展開/收合、拖曳階層、權限、跨視圖同步與 viewport 驗證；已加註 connector line、drag interaction UI reopen 與 detail-only 命名覆寫。 |
| `ai-doc/qc/QC-DEV-027-xmind-like-mind-map-mode.md` | Browser QC Passed / DEV-028 Detail-Only Alignment | DEV-027 | 記錄 DEV-027 static gates、Playwright browser QC、detail-only title input alignment、drag hierarchy、cycle guard、viewer read-only、desktop/mobile viewport 與 visible error sweep。 |
| `ai-doc/qa/QA-DEV-027A-xmind-connector-line-visual-validation.md` | Browser QC Passed / DEV-028 Detail-Only Alignment | DEV-027A | 針對使用者截圖揭露的 branch connector line 斷裂問題，以及新增的 Xmind-like 拖曳即時預覽動畫與同側拖放需求，定義 Xmind UI 參考、失效判定、acceptance criteria、manual UI matrix、自動化 geometry / drag verifier 要求與 QC handoff gate；視覺互動矩陣已移除外層 F2 rename 暗示。 |
| `ai-doc/qc/QC-DEV-027A-xmind-connector-drag-ui.md` | Browser QC Passed | DEV-027A | 記錄 connector endpoint 幾何驗證、orphan segment 檢查、node overlap 檢查、drag preview movement、same-side root drop、side persistence、desktop/laptop/mobile screenshot 與 final regression gates。 |

DEV-027 的核心決策來自 HCS 引導模式 `1A 2B 3A`：第一版做核心心智圖 MVP；視覺布局與互動高度接近 Xmind 類產品，但避免一比一複製品牌細節；心智圖模式完全共用現有 WBS 任務資料，所有新增、命名、刪除與拖曳階層都直接更新任務。DEV-028 後命名入口統一為 `TaskDetailsModal` title input，外層 `data-mindmap-title-input` 不得回復。已補 `verify:dev-027-xmind-like-mind-map-mode`、`verify:dev-027-xmind-like-mind-map-browser`、`verify:dev-027-xmind-connector-lines-browser` 與 `verify:dev-027-xmind-drag-preview-browser`，並完成 owner drag/cycle/mobile smoke、viewer read-only browser QC、connector geometry QC、drag preview / same-side persistence QC。

### DEV-026: Trello-like 看板分享體驗

| 文件 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/specs/SPEC-026-trello-like-board-share-ui.md` | Implemented / Browser Smoke Passed | DEV-026 | 定義看板右上角 `分享` 入口、Trello-like `分享看板` modal、email invite、複製連結、pending invite、看板成員與設定頁權限矩陣降層；RD 已落地 topbar 入口、modal 與 settings split。 |
| `ai-doc/qa/QA-DEV-026-trello-like-board-share-ui.md` | Static + Browser Smoke Passed / DB Smoke Pending | DEV-026 | 定義並記錄 DEV-026 browser flow、權限不足、pending invite、設定頁保留與 viewport 驗證；desktop 與 390x844 mobile smoke 已通過，service-role DB smoke 未啟用。 |

DEV-026 的核心決策是保留既有 `board_invites` 與 RLS/audit 資料層，把重點放在 Trello 使用者熟悉的主畫面分享入口與單一任務 modal；role permission matrix 留在設定頁。已補 `verify:dev-026-trello-like-board-share-ui`，並修正 mobile topbar 中 filter control 覆蓋分享按鈕的 hit-target 問題。

### DEV-025: 受控跨工作區移動專案

| 文件 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/specs/SPEC-025-controlled-project-workspace-transfer.md` | Implemented / DB Read-only Preflight Passed / Fixture + Execution Readiness Gates Added / Guarded Mutating Executor Added / Mutating QC Pending | DEV-025 | 定義專案/看板跨工作區受控搬移方案，包含效用理論決策、權限條件、preflight preview、Supabase RPC、資料表搬移範圍、audit/RAG 風險控制與驗收條件。RD 已落地 migration、service/store、UI 入口、安全 fixture readiness gate 與 guarded mutating executor。 |
| `ai-doc/qa/QA-DEV-025-controlled-project-workspace-transfer.md` | Static QA Done / DB Read-only Preflight Passed / Fixture + Execution Readiness Gates Added / Guarded Mutating Executor Added / Mutating QC Pending | DEV-025 | 定義 DEV-025 QA 驗證矩陣，包含權限、preflight、成功搬移、交易原子性、RLS、UI/UX 與 QC 事實驗證。靜態 verifier、TypeScript 與 build 已通過；正式 DB read-only preflight 已確認 RPC / grants / constraints 存在，且新增 fixture-readiness gate 與 guarded executor 防止誤搬真實資料；mutating role-data QC 仍待安全 fixture。 |
| `ai-doc/qc/QC-DEV-025-controlled-project-workspace-transfer.md` | DB Read-only Preflight Passed / Fixture Readiness Harness Added / Execution Readiness Static Gate Added / Guarded Mutating Executor Added / Mutating Role-Data QC Pending | DEV-025 | 記錄 production Supabase read-only evidence：RPC exists、anon denied、authenticated/service_role allowed、constraints exist、RPC contains permission / lock / audit / RAG / invite revoke coverage；新增 `verify:dev-025-mutating-qc-fixture-readiness` read-only harness、`verify:dev-025-mutating-qc-readiness` 與 `verify:dev-025-mutating-qc-execution` guarded mutating executor；未執行 production move。 |

DEV-025 的核心決策是採用「受控搬移」，不採用自由拖拉或複製。已新增 `preview_project_workspace_transfer` / `move_project_to_workspace` RPC、前端 preview/confirm flow、local-test fallback、`verify:dev-025-project-workspace-transfer`、read-only `verify:dev-025-mutating-qc-fixture-readiness` 與 guarded mutating executor `verify:dev-025-mutating-qc-execution`。2026-07-07 確認正式 DB 已有 RPC/grants/constraints；下一步是安全 fixture 上先跑 fixture readiness / executor self-check，再做實際搬移 QC。

## Documentation Map Update - 2026-06-15

### DEV-024: AI整理保留手寫內容與章節結構

| 文件 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/specs/SPEC-024-ai-synthesis-preserve-human-draft.md` | Implemented / Static + Deterministic + Local Browser ROT QC Passed / DB unchanged / Production UI Smoke Passed | DEV-024 / DEV-011 / DEV-012 / DEV-020 | 定義並落地 `AI整理` 必須保留使用者手寫內容、自訂章節、task mention 與 project change evidence；已新增 deterministic human-draft merge guard、browser ROT verifier 與 production fixture smoke，不只靠 prompt。 |
| `ai-doc/qa/QA-DEV-024-ai-synthesis-preserve-human-draft.md` | Static + Deterministic + Local Browser ROT QC Passed / DB unchanged / Production UI Smoke Passed | DEV-024 / DEV-021 / DEV-022 | 驗證手寫段落、自訂章節、任務 mention、專案變化匯入、idempotent、fallback placement；本機 deterministic verifier、browser ROT、regression gate 與 production UI smoke 已通過。 |
| `ai-doc/qc/QC-DEV-024-ai-synthesis-preserve-human-draft.md` | Static + Deterministic + Local Browser ROT QC Passed / DB unchanged / Production UI Smoke Passed | DEV-024 / DEV-021 / DEV-022 / DEV-011 / DEV-012 | 記錄 DEV-024 helper、store writeback、tooltip、DEV-024 browser ROT、DEV-024/021/022/011/012 verifier、TypeScript、build 與 `verify:dev-024-production-ui-smoke` evidence；`DEV024_ALLOW_PRODUCTION_FIXTURE=1` 實跑後 `published_record_found=true`、cleanup `tenantDeleted=true`、`userDeleted=true`。 |

DEV-024 將 DEV-021 / DEV-022 的保護範圍，從 project change evidence 延伸到使用者已輸入的 human draft content；本輪已完成本機 deterministic helper、store writeback、deterministic verifier、local browser ROT 與 production UI smoke，且不新增資料庫 schema，也不改 record content persistence 格式。本輪未重新 production deploy，因目前正式 artifact 已含 DEV-024 實作；殘留風險限於模型格式 polish。

### DEV-023: 專案變化匯入整併為紀錄流程第一步

| 文件 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/specs/SPEC-023-record-project-change-import-workflow-step.md` | Implemented / Browser QC Passed | DEV-023 / DEV-020 | 定義將 `先匯入專案變化` 整併為會議與個人紀錄流程第一步，預設收合，點擊 `匯入` 後才展開設定；目前已通過 DEV-020/021/022/023 自動化與 browser QC。 |
| `ai-doc/qa/QA-DEV-023-record-project-change-import-workflow-step.md` | Browser QC Passed | DEV-023 / DEV-020 | 驗證會議與個人流程都有 `匯入` 第一格、獨立大型匯入卡片移除、展開面板、插入/跳過/empty/error 與 viewport。 |
| `ai-doc/qc/QC-DEV-023-record-project-change-import-workflow-step.md` | Browser QC Passed / DB unchanged | DEV-023 / DEV-020 | 記錄 DEV-023 static、DEV-020 browser、DEV-021 preserve、DEV-022 single-record 與 TypeScript 證據；本 DEV 不新增 DB schema 或 persistence 格式。 |
| `ai-doc/reports/PDCA-DEV-020-record-ui-simplification.md` | Superseded risk by DEV-023 | DEV-020 / DEV-023 | DEV-023 supersedes PDCA-DEV-020 中「專案變化匯入仍在流程上方」的殘留 UI 風險。 |

### DEV-022: 專案變化匯入後 AI整理同整成單一會議紀錄

| 文件 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/specs/SPEC-022-project-change-single-record-integration.md` | Implemented | DEV-022 | 定義 project change evidence normalization、single-record merge guard 與 fallback evidence note。 |
| `ai-doc/qa/QA-DEV-022-project-change-single-record-integration.md` | Passed | DEV-022 | 驗證最終內容只有一組 `1/2/3` 主結構、marker 移除、taskLinks preserve 與 idempotent。 |
| `ai-doc/reports/CAPA-20260615-project-change-double-meeting-content.md` | Closed | DEV-022 / DEV-021 | 分析 DEV-021 preserve append 導致兩份會議內容的根因，已由 DEV-022 integrated synthesis guard 關閉。 |

### DEV-021: 專案變化匯入後 AI整理保留機制

| 文件 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/specs/SPEC-021-project-change-ai-preserve.md` | Implemented | DEV-021 | 定義已匯入專案變化為受保護內容，AI整理不得丟失；已落實 deterministic merge guard 與 taskLinks 依 merged content 同步。 |
| `ai-doc/qa/QA-DEV-021-project-change-ai-preserve.md` | Passed | DEV-021 | 定義並通過匯入後 AI整理、存草稿/發布保存、preserve/idempotent、taskLinks 與 prompt-only regression 驗證。 |
| `ai-doc/specs/SPEC-020-record-workflow-redesign-with-project-change-import.md` | Risk closed by DEV-021 | DEV-020 | DEV-020 未涵蓋 AI整理後保留匯入內容的缺口，已由 DEV-021 補齊。 |
| `ai-doc/qa/QA-DEV-020-record-workflow-redesign.md` | Risk closed by DEV-021 | DEV-020 | DEV-020 QA 未涵蓋「匯入 -> AI整理 -> 存草稿/發布」保留驗證，已由 DEV-021 補齊。 |

## PDCA Update - 2026-06-15

| 文件 | 狀態 | 關聯 DEV | 說明 |
|---|---|---|---|
| `ai-doc/reports/PDCA-DEV-020-record-ui-simplification.md` | Done | DEV-020 / DEV-019 / DEV-010 | 紀錄 UI 精簡 PDCA：統一 topbar `紀錄中`、將重複摘要 chip 改為 `sr-only` marker、更新靜態與 browser smoke 驗證。 |

## Documentation Map Update - 2026-06-11

### DEV-018 文件索引

| 文件 | 狀態 | 對應 DEV | 說明 |
|---|---|---|---|
| `ai-doc/specs/SPEC-018-meeting-record-guardrail-workflow-redesign.md` | Implemented | DEV-018 | 會議紀錄側欄四階段防呆工作流、AI整理動作化、直接發布語意與未儲存離開保護。 |
| `ai-doc/qa/QA-DEV-018-meeting-record-guardrail-workflow.md` | QC Covered | DEV-018 | 驗證空白草稿、直接發布、AI整理、AI 失敗、未儲存離開、已儲存離開、任務變更來源與 viewport。 |
| `ai-doc/specs/SPEC-019-record-type-and-meeting-workflow-layering.md` | Implemented | DEV-019 | 補足紀錄類型與會議流程分層，避免 `會議紀錄 / 個人工作紀錄` 被誤解成流程步驟。 |
| `ai-doc/qa/QA-DEV-019-record-type-and-meeting-workflow-layering.md` | Implemented | DEV-019 | 驗證一般紀錄模式、會議模式、個人工作紀錄狀態、離開與收合分離、viewport。 |
| `ai-doc/specs/SPEC-020-record-workflow-redesign-with-project-change-import.md` | Implemented | DEV-020 | 重構紀錄功能為先選類型、匯入專案變化、撰寫、儲存或發布的完整工作流。 |
| `ai-doc/qa/QA-DEV-020-record-workflow-redesign.md` | Passed | DEV-020 | 驗證看板主入口、專案變化匯入、未儲存防呆、功能說明與 viewport。 |

產品方向補充：

- DEV-018 supersedes DEV-010 的舊會議操作列期待；會議防呆入口以 `RecordSidebar` workflow 為主。
- DEV-018 supersedes DEV-011 / DEV-012 的「發布前必須 AI整理」假設；AI整理是建議動作，直接發布只保存目前編輯器內容。
- DEV-018 不變更資料模型與 RAG token，只重設會議紀錄 UX/UI workflow。
- DEV-019 clarifies DEV-018：`會議紀錄 / 個人工作紀錄` 是紀錄類型，`速記 / AI整理 / 校稿 / 發布` 才是會議模式流程。
- DEV-020 supersedes DEV-019 的局部補強：紀錄類型必須在開始撰寫前決定，並把專案變化匯入、功能說明與未儲存保護納入完整紀錄工作流。

更新日期：2026-06-11

## Active PM 文件

| 文件 | 狀態 | 用途 |
|---|---|---|
| `ai-doc/backlog.md` | Active | PM backlog、交付點與後續候選範圍。 |
| `ai-doc/dev_task.md` | Active | DEV 任務主控板，只保留狀態、下一步、阻塞與驗證證據索引。 |
| `ai-doc/documentation_map.md` | Active | 文件索引與目前交付邊界。 |

## Archived PM 文件

| 文件 | 狀態 | 用途 |
|---|---|---|
| `ai-doc/archived/dev_task_2026-06-09_before_restructure.md` | Archived | 2026-06-09 重整前的完整 dev_task 長版內容；保留歷史細節與舊 RD/QA/QC 紀錄。 |

## Active 規格文件

| 文件 | 狀態 | 對應 DEV | 說明 |
|---|---|---|---|
| `ai-doc/specs/SPEC-001-unified-compact-ui-system.md` | Done reference | DEV-001 | 統一 compact UI 系統規格。 |
| `ai-doc/specs/SPEC-002-whole-person-todo-platform.md` | Draft | 未分配 | Whole-person todo / inbox 類功能草案；目前未列入 active 交付點。 |
| `ai-doc/specs/SPEC-003-meeting-work-records-workflow.md` | Implemented / DEV-002 Done Source Spec | DEV-002 | 會議紀錄與個人工作紀錄工作流設計；保留為 DEV-002 主要需求來源與後續 refinements 的 historical source spec，不代表仍有未完成 RD 範圍。 |
| `ai-doc/specs/SPEC-005-meeting-board-primary-workflow.md` | Implemented | DEV-005 | 會議看板主畫面紀錄工作流；承接 DEV-002 / DEV-003 的 UX refinement。 |
| `ai-doc/specs/SPEC-006-gmail-like-record-editor.md` | Implemented | DEV-006 | Gmail-like 會議紀錄輸入器穩定化；承接 DEV-003 / DEV-005 的 editor UX refinement。 |
| `ai-doc/specs/SPEC-007-meeting-board-native-edit-activity-capture.md` | Implemented | DEV-007 | 會議中保留原生看板編輯，並將任務變更納入會議紀錄。 |
| `ai-doc/specs/SPEC-008-task-meeting-detail-lookup.md` | Task Details UI Retired / Utility Retained / NOT RELEASED | DEV-008 | 任務明細歷史資訊 UI 已退場；紀錄資料與片段解析相容能力保留。 |
| `ai-doc/specs/SPEC-009-meeting-task-detail-quick-note.md` | Implemented | DEV-009 | 會議模式下任務詳情內快速補記；承接 DEV-005 / DEV-007 / DEV-008 的 meeting workflow UX refinement。 |
| `ai-doc/specs/SPEC-108-task-detail-meeting-note-persistent-list.md` | Implemented / QA-QC PASS / Local-only / NOT RELEASED | DEV-108 | 任務明細人工會議補記持續列表、canonical metadata／content projection、anchor invariant、封存讀取與 active draft identity。 |
| `ai-doc/specs/SPEC-110-unplaced-task-meeting-record-boundary.md` | Local Candidate Implemented / QA PASS with evidence boundary / L3 Pending / NOT RELEASED | DEV-110 | 修正unplaced／tracking ownership、canonical source-board read、same-board append、stale response、raw error與unresolved task-link silent success。 |
| `ai-doc/specs/SPEC-010-meeting-record-action-feedback.md` | Implemented | DEV-010 | 會議紀錄操作按鈕狀態溝通設計；承接 DEV-005 / DEV-006 / DEV-007 / DEV-009 的 meeting workflow UX refinement。 |
| `ai-doc/specs/SPEC-011-ai-meeting-record-synthesis.md` | Done / Production Release Deployed / Production UI Smoke Passed | DEV-011 | AI 任務導向會議紀錄統整工作流；承接 DEV-007 / DEV-008 / DEV-009 / DEV-010 的 meeting record synthesis refinement；hotfix `目前分支既有 RAG 修正` 已部署，production fixture smoke 與 DB proof 通過。 |
| `ai-doc/specs/SPEC-012-ai-meeting-record-natural-language-quality.md` | Done / Production Release Deployed / Production UI Smoke Passed | DEV-012 | AI 會議紀錄自然語言品質提升；承接 DEV-011 / DEV-008 的 meeting record synthesis quality refinement；hotfix `目前分支既有 RAG 修正` 已部署，production fixture smoke 與 DB proof 通過。 |
| `ai-doc/specs/SPEC-013-task-tree-duplicate-context-menu.md` | Implemented | DEV-013 | 定義右鍵清單任務複製，包含子任務欄位與子樹內部依賴複製。 |
| `ai-doc/specs/SPEC-019-record-type-and-meeting-workflow-layering.md` | Implemented | DEV-019 | 定義紀錄類型層、會議流程層與個人工作紀錄簡單狀態。 |
| `ai-doc/specs/SPEC-020-record-workflow-redesign-with-project-change-import.md` | Implemented | DEV-020 | 定義紀錄功能重構、專案變化匯入、功能說明、dirty guard 與 RD/QA/QC 邊界。 |
| `ai-doc/specs/SPEC-023-record-project-change-import-workflow-step.md` | Implemented / Browser QC Passed | DEV-023 | 定義專案變化匯入整併為會議與個人紀錄流程第一步；父交付點 DEV-020。 |
| `ai-doc/specs/SPEC-024-ai-synthesis-preserve-human-draft.md` | Implemented / Static + Deterministic + Local Browser ROT QC Passed / DB unchanged / Production UI Smoke Passed | DEV-024 | 定義並落地 AI整理保留手寫內容與章節結構；父交付點 DEV-011 / DEV-012 / DEV-020；production fixture smoke `verify:dev-024-production-ui-smoke` passed。 |
| `ai-doc/specs/SPEC-026-trello-like-board-share-ui.md` | Implemented / Browser Smoke Passed | DEV-026 | 定義 Trello-like 看板分享入口、分享 modal 與邀請流程 UI/UX。 |
| `ai-doc/specs/SPEC-027-xmind-like-mind-map-mode.md` | Implemented / Static + Browser Smoke Passed / DEV-028 Detail-Only Alignment | DEV-027 | 定義 Xmind-like 心智圖模式，讓 WBS 任務以心智圖分支呈現並可用鍵盤與拖曳編輯；任務命名已依 DEV-028 統一到 `TaskDetailsModal` title input，外層 `data-mindmap-title-input` 不得回復。 |
| `ai-doc/specs/SPEC-028-cross-mode-trello-like-task-interactions.md` | Implemented / Local Automated QA Passed / Manual Click QC Readiness Gate Added / User-Reported Manual Click QC Passed / Production Not Deployed | DEV-028 | 定義清單、心智圖、看板、甘特四模式一致的 Trello-like 任務操作契約；detail-only title edit 與 manual readiness gate 已完成自動化驗證，2026-07-09 使用者回報 MAN-028 人工親自點擊 QC 通過；production deploy 未執行。 |
| `ai-doc/specs/SPEC-029-mobile-pan-first-touch-interactions.md` | Phase 1 + Phase 1B Implemented / Local Automated QA Passed / Production Not Deployed / Physical Phone Supplemental Not Executed / Canvas CTA Pass-Through Covered | DEV-029 | 定義手機 BoardView / Kanban / TaskWorkbench pan-first 觸控仲裁，手機 task surface、拖曳把手與大型新增 CTA 短滑不誤開詳情且可 pan，無位移 tap 仍開詳情或執行新增；Phase 1B compact action rail、長按拖放、edge auto-scroll 與 cancel/blur/Escape/timeout 防卡死已完成本機 QA，production 與真機 supplemental 未執行。 |
| `ai-doc/specs/SPEC-051-kanban-cross-parent-drag-lock.md` | Implemented / Local Automated QA + Browser UI QC Passed / Production Not Deployed | DEV-051 / DEV-046 / DEV-029 | 定義並落地同父層即時排序、跨父層 750ms lock、empty/collapsed child lane、locked before/after/append、filter canonical order、桌機/手機共用 resolver、commit/undo 與取消安全。 |
| `ai-doc/archived/SPEC-052-kanban-drag-subsystem-refactor.md` | Archived / Historical / Do Not Execute | DEV-052 / DEV-051 / DEV-046 / DEV-029 | 歷史 targeted drag subsystem refactor 提案；依賴已撤回的 DEV-051 baseline，不得直接實作。 |
| `ai-doc/specs/SPEC-068-task-title-center-child-drop.md` | Implemented / AI Browser QA-QC Passed / Reorder Boundary Targeted PASS / Physical Mobile 未充分驗證 / 未 Release | DEV-068 | 定義並落地 L1／L2／L3+ complete-hover-scope geometry、來源原位虛線框、1秒child-intent、candidate／armed零 target 藍框、armed插入線，以及展開任務 standard marker 的完整 scope 邊界；child append 回原位時顯示來源名稱並zero-write。 |
| `ai-doc/specs/SPEC-034-fast-start-pwa-install-guidance.md` | Done / Browser QC Passed / Local-first scope / QuickCaptureShell Retired | DEV-034 | 定義 App 快速啟動、PWA 自動更新、加入主畫面平台分流指引與本機 pending InboxItem queue；QuickCaptureShell 已退役並由 DEV-039 全域任務平台 `未歸位` lane 取代；正式雲端 Inbox、跨裝置同步與轉正式任務接 SPEC-002 後續。 |

## 目前交付邊界

目前 active 產品交付點：

- DEV-002：會議紀錄與個人工作紀錄 MVP。
- DEV-005：會議看板主畫面紀錄工作流。
- DEV-006：Gmail-like 會議紀錄輸入器穩定化。
- DEV-007：會議中原生看板編輯與任務變更紀錄。
- DEV-008：任務會議細節快速查找。
- DEV-009：會議模式任務詳情內快速補記。
- DEV-010：會議紀錄操作按鈕狀態溝通設計。
- DEV-011：AI 任務導向會議紀錄統整工作流。
- DEV-012：AI 會議紀錄自然語言品質提升。
- DEV-013：右鍵清單任務複製，包含子任務與子樹內部依賴。
- DEV-020：紀錄功能重構與專案變化匯入流程。
- DEV-025：受控跨工作區移動專案。
- DEV-026：Trello-like 看板分享體驗。
- DEV-027：Xmind-like 心智圖模式。
- DEV-028：四模式一致的 Trello-like 任務操作契約。
- DEV-068：拖離任務後原位置保留尺寸穩定的虛線框；進入任務完整命中範圍後，前1秒不顯示子任務藍框並保留原standard drop，但展開任務的 `after` 線必須在完整子樹之後，不能出現在 L2 標題正下方；滿1秒只顯示下一子階插入線。若回到原位則顯示來源名稱並zero-write，否則放開才移入exact parent。目前AI Browser QA/QC與本輪 boundary targeted gate已通過，Physical Mobile未充分驗證，未Release。
- DEV-029：手機 Pan-First 觸控手勢仲裁與 compact action rail。
- DEV-034：App 快速啟動與加入主畫面 UX。
- DEV-035：工作區刪除持久化修正。
- DEV-036：Trello-like Workspace Governance。
- DEV-037：行事曆訂閱來源範圍清晰化。
- DEV-038：設定中心作用範圍一致性與高風險防呆。
- DEV-039：任務過濾器核心與全域任務平台兩欄篩選重構。
- DEV-040：正式環境同型 BUG 風險硬化與驗證。
- DEV-041：PWA 更新通知與快取恢復。
- DEV-042：手機左側欄收疊零佔寬與全域任務平台 Off-Canvas。
- DEV-044：上一步復原範圍擴充與低資料庫成本治理。
- DEV-045：行事曆訂閱篩選器建構器與即時預覽。
- DEV-046：全任務表面拖曳一致化與拖曳把手退役。

DEV-002 的產品邊界：

- 建立紀錄資料模型與任務關聯。
- 建立右側可收疊紀錄填寫欄。
- 建立看板式任務選取器。
- 建立紀錄列表與任務詳情頁紀錄時間軸。
- 建立紀錄到 RAG documents 的 indexing 基礎。

不包含：

- 語音逐字稿。
- AI 自動修改任務。
- 複雜審批。
- 完整部門級 BI 報表。

DEV-005 的產品邊界：

- 將會議中的主畫面固定為 active board 的 `board` view。
- 建立會議狀態列與會議導向入口。
- 讓右側紀錄欄成為速記與任務連結輔助。
- 會議模式下點 Kanban card / checklist item 可插入 inline task tag。
- 保留 `RecordsView` 作為會後查閱與整理的紀錄庫。

不包含：

- 完整會議管理。
- AI 決議抽取或自動建立任務。
- 跨 board 會議。
- 多記錄者即時協作。
- 新增 migration 或變更紀錄資料格式。

DEV-006 的產品邊界：

- 以成熟 editor engine 修正會議紀錄內容輸入。
- 保留 `@[title](task:id)` 與 `record_task_links` 資料契約。
- 支援 task chip copy / cut / paste / move。
- 支援 Gmail-like 基本輸入肌肉記憶。

不包含：

- Gmail 富文字工具列。
- 新增 migration 或 editor JSON 後端格式。
- 多人即時協作。

DEV-007 的產品邊界：

- 會議模式不劫持看板卡片或 checklist 的主要點擊行為。
- 會議中看板維持一般編輯、拖曳、context menu 行為。
- 任務狀態、移動與關鍵變更在背景收集為 meeting activity。
- 儲存或發布時將 activity append 到會議紀錄內容。

不包含：

- 新增 meeting event table。
- 多人即時協作 event stream。
- AI 決議抽取。

DEV-008 的歷史產品邊界（2026-09-10 任務明細 UI 已退場）：

- 任務詳情頁不再提供任務知識入口、搜尋或關聯紀錄片段。
- `KnowledgeRecord`、task link、紀錄庫與片段解析 utility 維持；此段只保留歷史交付脈絡。
- 點擊片段可回到原始紀錄。

不包含：

- AI 問答、語意搜尋或自動摘要。
- 新增資料表或修改紀錄資料格式。

DEV-009 的產品邊界：

- 會議模式下任務詳情顯示「本次會議」快速補記。
- 補記內容 append 到目前 meeting draft 的任務討論區塊。
- 自動插入目前任務 inline tag 並同步 task link。
- 保留任務詳情一般任務編輯功能。

不包含：

- 任務詳情內完整會議紀錄編輯器。
- AI 摘要或決議抽取。
- 新增資料模型。

DEV-010 的產品邊界：

- 會議模式狀態列需說明 `存草稿`、`發布`、`離開會議模式` 的差異。
- 按鈕不可操作時需揭露原因與下一步，不可只灰掉。
- `存草稿` 與 `發布` 需使用不同啟用條件。
- `BoardView` 與 `RecordSidebar` 共用同一套 action state 判斷。
- 離開會議模式需避免使用者誤以為已保存或已發布。

不包含：

- 手機版會議紀錄工作流。
- 新增資料模型或 migration。
- AI 摘要、完整會議管理或跨 board 會議。

DEV-011 的產品邊界：

- 會議紀錄發布前先由後端 AI 統整成任務導向草稿。
- AI 只更新 meeting draft content，不建立、修改、移動或刪除任務。
- 原始 meeting activity 僅作為 AI input source，不逐筆進入 published 正文。
- 人類必須校稿後再次發布。
- published 正文保留 `@[title](task:id)`，讓 DEV-008 任務知識查找可用。

不包含：

- 即時 AI 統整。
- 手機版會議紀錄工作流。
- 新增資料模型或 migration。
- 完整會議管理、跨 board 會議或多記錄者即時協作。

DEV-012 的產品邊界：

- 保留 DEV-011 的發布前 AI 統整流程。
- 保留三個大章節；任務段落以階層編號與 task tag 呈現，例如 `2.1 @[列表](task:id)`、`2.1.1 @[卡片](task:id)`、`2.1.1.1 @[子任務](task:id)`。
- 任務段落改成自然語言任務紀要，不使用五欄固定模板。
- 會議紀錄只整理 rawContent 與 meeting activity，不使用專案既有狀態補內容。
- `下一步` 只在會議速記或任務補記中明確出現行動時輸出。
- Edge Function 預設首選模型為 `gemini-3.5-flash`，並保留 env override；未設定 env override 且首選模型 unavailable 時，可受控 fallback 到 `gemini-3.1-flash-lite`，但 response 必須揭露 `warnings` 與實際 `model`。
- Golden samples verifier 檢查自然語言品質與 DEV-008 任務片段抽取相容性。

不包含：

- 新增資料模型或 migration。
- AI 自動修改任務。
- 即時 AI 統整。
- 手機版會議紀錄工作流。

## 建議 QA / QC 文件位置

DEV-002 已完成，未建立獨立 `QA-DEV-002` / `QC-DEV-002` 檔案；不得把下列歷史建議當成缺漏文件。

現有 DEV-002 evidence：

- `ai-doc/specs/SPEC-003-meeting-work-records-workflow.md`
- `ai-doc/reports/PM-DEV-002-meeting-work-records-implementation.md`
- `ai-doc/archived/dev_task_2026-06-09_before_restructure.md`
- `verify:dev-002-records`

## 文件治理備註

- `SPEC-002` 目前為未追蹤新檔，且未綁定 active DEV；保留為草案，不納入 DEV-002 完成率。
- `SPEC-003` 是 DEV-002 的主要需求來源。
- 後續若要把 AI 全域分析做成獨立交付點，需先由使用者確認新增 DEV。

---

## PM Update - 2026-06-04

### Active Spec Addendum

| 文件 | 狀態 | 關聯任務 | 用途 |
|---|---|---|---|
| `ai-doc/specs/SPEC-004-record-content-inline-task-tags.md` | Implemented | DEV-003 / DEV-002 follow-up | 定義紀錄內容內嵌任務標籤 UX，讓看板選取的任務以 Codex-like tag 插入內容游標位置。 |
| `ai-doc/specs/SPEC-005-meeting-board-primary-workflow.md` | Implemented | DEV-005 / DEV-002 follow-up / DEV-003 follow-up | 定義會議中以議題看板為主畫面、右側紀錄欄為輔助速記與任務連結的工作流。 |
| `ai-doc/specs/SPEC-006-gmail-like-record-editor.md` | Implemented | DEV-006 / DEV-003 follow-up / DEV-005 follow-up | 定義 Gmail-like 會議紀錄輸入器與 task chip copy/cut/paste/move 行為。 |
| `ai-doc/specs/SPEC-007-meeting-board-native-edit-activity-capture.md` | Implemented | DEV-007 / DEV-005 follow-up / DEV-006 follow-up | 定義會議中保留原生看板編輯，並把任務變更納入會議紀錄。 |
| `ai-doc/specs/SPEC-008-task-meeting-detail-lookup.md` | Task Details UI Retired / Utility Retained | DEV-008 / DEV-002 follow-up / DEV-007 follow-up | 任務明細入口已退場；片段抽取與紀錄資料相容能力保留。 |
| `ai-doc/specs/SPEC-009-meeting-task-detail-quick-note.md` | Implemented | DEV-009 / DEV-005 follow-up / DEV-008 follow-up | 定義會議模式任務詳情內快速補記與 meeting draft append 行為。 |
| `ai-doc/specs/SPEC-010-meeting-record-action-feedback.md` | Implemented | DEV-010 / DEV-005 follow-up / DEV-009 follow-up | 定義會議紀錄操作按鈕狀態、阻塞原因提示、草稿/發布條件拆分與離開保護。 |
| `ai-doc/specs/SPEC-011-ai-meeting-record-synthesis.md` | Done / Production Release Deployed / Production UI Smoke Passed | DEV-011 / DEV-007 follow-up / DEV-008 follow-up / DEV-009 follow-up | 定義 AI 任務導向會議紀錄統整、發布前校稿流程、後端模型執行與不改任務邊界；hotfix `目前分支既有 RAG 修正` 上線後 production fixture smoke 通過。 |
| `ai-doc/specs/SPEC-012-ai-meeting-record-natural-language-quality.md` | Done / Production Release Deployed / Production UI Smoke Passed | DEV-012 / DEV-011 follow-up / DEV-008 follow-up | 定義 AI 會議紀錄自然語言品質、任務紀要格式、模型預設與 golden samples 驗證；hotfix `目前分支既有 RAG 修正` 上線後 production fixture smoke 通過。 |
| `ai-doc/specs/SPEC-013-task-tree-duplicate-context-menu.md` | Implemented | DEV-013 | 定義右鍵清單任務複製、任務子樹欄位保留、內部依賴 remap 與驗證邊界。 |

### Current Product Direction

- DEV-002 已交付會議/工作紀錄基礎設施與看板式任務選取。
- 下一個 UX refinement 是讓任務關聯成為撰寫流程的一部分。
- 從看板選取的任務要插入 `Content` 編輯器目前游標位置，並顯示為 inline task chip。
- `record_task_links` 仍作為 AI 分析使用的結構化 graph link；內容 tag 是使用者撰寫時的前景介面。
- DEV-005 進一步調整會議中的主視角：開會時應停留在議題看板，紀錄欄只作為輔助速記，不再讓紀錄庫頁成為會議主畫面。
- DEV-007 修正會議看板互動：會議中仍使用一般看板編輯，任務變更由背景 meeting activity 納入紀錄。
- DEV-010 補齊會議狀態列的溝通設計：按鈕不可操作時必須顯示原因與下一步，避免使用者只看到灰色按鈕。
- DEV-012 提升 AI 會議紀錄品質：保留任務導向與 task tag，但輸出改為自然語言任務紀要，且 AI 不補寫人類沒講過或沒做過的事。

### Delivery Reports

| 文件 | 狀態 | 關聯任務 | 用途 |
|---|---|---|---|
| `ai-doc/reports/PM-DEV-003-record-content-inline-task-tags-implementation.md` | Done | DEV-003 | DEV-003 交付範圍、驗證結果與殘留風險。 |
| `ai-doc/reports/PM-DEV-005-meeting-board-primary-workflow-implementation.md` | Done | DEV-005 | DEV-005 交付範圍、驗證結果與殘留風險。 |
| `ai-doc/reports/PM-DEV-006-gmail-like-record-editor-implementation.md` | Done | DEV-006 | DEV-006 editor engine、task chip clipboard、實際輸入測試與殘留風險。 |
| `ai-doc/reports/PM-DEV-007-meeting-activity-capture-implementation.md` | Done | DEV-007 | DEV-007 原生看板編輯保留、meeting activity 收集與驗證結果。 |
| `ai-doc/reports/PM-DEV-008-task-meeting-detail-lookup-implementation.md` | Done | DEV-008 | DEV-008 任務知識查找、片段抽取與驗證結果。 |
| `ai-doc/reports/PM-DEV-009-meeting-task-detail-quick-note-implementation.md` | Done | DEV-009 | DEV-009 任務詳情內會議快速補記、append 行為與驗證結果。 |

### QA Validation Plans

| 文件 | 狀態 | 關聯任務 | 用途 |
|---|---|---|---|
| `ai-doc/qa/QA-DEV-003-record-content-inline-task-tags-ux-validation.md` | Done / Static QC Covered | DEV-003 | 使用者視角 UX 驗證計畫，聚焦看板直接選任務、內容游標 inline tag、右側欄收合、重複 tag 與唯一關聯摘要。 |
| `ai-doc/qa/QA-DEV-006-gmail-like-record-editor.md` | Done / Browser Input QC Passed | DEV-006 | Gmail-like 實際輸入驗證計畫，包含多行、undo/redo、IME、task chip copy/cut/paste/move 與桌機/筆電 viewport。 |
| `ai-doc/qa/QA-DEV-007-meeting-activity-capture.md` | Done / Static QC Covered | DEV-007 | 會議中看板原生編輯與任務變更自動納入紀錄的驗證計畫。 |
| `ai-doc/qa/QA-DEV-008-task-meeting-detail-lookup.md` | Retirement QA Executed / Targeted QC Pending | DEV-008 | 驗證任務明細歷史資訊 UI 完整退場、片段 utility 保留與 DEV-108／viewport 回歸。 |
| `ai-doc/qa/QA-DEV-009-meeting-task-detail-quick-note.md` | Passed by QC | DEV-009 | 會議模式任務詳情內快速補記驗證計畫，包含 meeting draft append、task tag 與資料邊界。 |
| `ai-doc/qa/QA-DEV-108-task-detail-meeting-note-persistent-list.md` | Executed / PASS / Local-only / NOT RELEASED | DEV-108 | 驗證人工 provenance、anchor ambiguity、跨模式持續、edit/archive/delete lifecycle、latest-3 compact UI、failure recovery、a11y 與三 viewport。 |
| `ai-doc/qa/QA-DEV-110-unplaced-task-meeting-record-boundary.md` | QA Executed / PASS with evidence boundary / L3 Pending / NOT RELEASED | DEV-110 | 驗證ownership/capability、network absence、source-board reference、link preflight/readback、visible-error與DEV-108回歸；B05/B06保留deterministic／TEST evidence boundary。 |
| `ai-doc/qa/QA-DEV-010-meeting-record-action-feedback.md` | Implemented | DEV-010 | 會議紀錄操作按鈕狀態溝通 UX 驗證計畫，包含 disabled reason、tooltip/focus、離開保護與桌機/筆電 viewport。 |
| `ai-doc/qa/QA-DEV-011-ai-meeting-record-synthesis.md` | Done / Production Release Deployed / Production UI Smoke Passed | DEV-011 | AI 任務導向會議紀錄統整 UX 驗證計畫，包含實際輸入、AI 失敗保留草稿、校稿發布、桌機/筆電 viewport、readiness gate、guarded executor self-check、hotfix `目前分支既有 RAG 修正` 與 production fixture smoke / DB proof。 |
| `ai-doc/qa/QA-DEV-012-ai-meeting-record-natural-language-quality.md` | Done / Production Release Deployed / Production UI Smoke Passed | DEV-012 | AI 會議紀錄自然語言品質驗證計畫，包含 golden samples、實際輸入、模型不可用、任務知識查找相容性、readiness gate、guarded executor self-check、hotfix `目前分支既有 RAG 修正` 與 production fixture smoke / DB proof。 |
| `ai-doc/qa/QA-DEV-020-record-workflow-redesign.md` | Passed | DEV-020 | 紀錄功能重構驗證計畫，包含看板主入口、專案變化匯入、未儲存防呆、功能說明與 viewport。 |
| `ai-doc/qa/QA-DEV-023-record-project-change-import-workflow-step.md` | Browser QC Passed | DEV-023 | 驗證專案變化匯入作為紀錄流程第一步、預設收合、展開面板、插入/跳過與 DEV-021/022 回歸。 |
| `ai-doc/qa/QA-DEV-024-ai-synthesis-preserve-human-draft.md` | Static + Deterministic + Local Browser ROT QC Passed / DB unchanged / Production UI Smoke Passed | DEV-024 | 驗證 AI整理不得覆蓋使用者手寫內容、章節結構、task mention 與 project change evidence；本機 verifier、local browser ROT 與 production UI smoke 已通過，`DEV024_ALLOW_PRODUCTION_FIXTURE=1` 實跑後 `published_record_found=true`、cleanup `tenantDeleted=true`、`userDeleted=true`。 |
| `ai-doc/qa/QA-DEV-026-trello-like-board-share-ui.md` | Static + Browser Smoke Passed / DB Smoke Pending | DEV-026 | 驗證 Trello-like 分享入口、modal 邀請、複製連結、pending invite、成員 tab、權限不足與 viewport。 |
| `ai-doc/qa/QA-DEV-028-cross-mode-trello-like-task-interactions.md` | QA Plan Updated / Local Automated QA Passed / Manual Click QC Readiness Gate Added / User-Reported Manual Click QC Passed | DEV-028 | 驗證四模式單擊選取並開詳情、任務名稱只在詳情頁 title edit、外層 rename 移除、新增任務命名導向詳情、右鍵/長按任務選單無重新命名、看板 Level 3+ 保留、甘特 drag/click 互斥、viewport、manual readiness gate 與 2026-07-09 使用者回報 MAN-028 人工親自點擊通過。 |
| `ai-doc/qa/QA-DEV-029-mobile-pan-first-touch-interactions.md` | Local Automated Browser QA Passed / Physical Phone Supplemental Not Executed / Phase 1B Hotfix Covered / B10-B12 Added | DEV-029 | 驗證手機 pan-first：任務卡、L2+ 子任務、欄位、工作台 row、手機拖曳把手與大型新增 CTA 短滑不誤開詳情且可 pan，L2+ pan 可推動 `scrollTop` / `scrollLeft`，無位移 tap 可開詳情或執行新增；Phase 1B 覆蓋 compact action rail、長按浮起、拖曳把手長按、touchcancel 退出不卡死、drop target、刪除確認與桌機右鍵不變驗證。 |
| `ai-doc/qa/QA-DEV-051-kanban-cross-parent-drag-lock.md` | QA Plan Updated / Local Automated QA + Browser UI QC Passed / Manual Real Operation Not Executed / Physical Phone Supplemental Not Executed | DEV-051 | 驗證 750ms/200ms/20px 邊界、1A/2A/3A、desktop/mobile、filter、cycle、雙 ancestor rollup、undo、stable selectors 與 DEV-029/039/044/046/048 回歸；新增 R01～R14 人工操作腳本。 |
| `ai-doc/archived/QA-DEV-052-kanban-drag-subsystem-refactor.md` | Archived / Historical / Not Executed | DEV-052 | 歷史驗證設計；因 DEV-052 已封存，不得作為目前 QA ready 或實作 gate。 |
| `ai-doc/qa/QA-DEV-068-task-title-center-child-drop.md` | Executed / Targeted Title-Anchor + Reorder Boundary Browser Passed / Adjacent L1 Placeholder Regression Open / Physical Mobile 未充分驗證 | DEV-068 | 2026-08-25 已驗證最終同層 title anchor 與展開 L2 standard marker 的完整 scope bottom；desktop/mobile targeted 各 2/2，既有 L1 placeholder 相鄰回歸與 iOS/Android 實機待補。 |
| `ai-doc/qa/QA-DEV-040-production-environment-risk-validation.md` | QA Plan Complete / Local + P0 Addendum QC Executed / P0 Remote Read-only Preflight + Remote Readiness Static Gate Passed / Production Smoke Executed for Original BUG Flows / Extended Matrix Partially Covered | DEV-040 | 驗證正式環境同型 BUG 風險：dependencies 匯入、RAG timeout、看板 temp id、member/tag stale response、Google Calendar timeout、MindMap local-only 語意與 production smoke evidence；已完成原始 2 BUG production authenticated UI smoke、2026-07-06 P0 local addendum QC、2026-07-07 read-only preflight 與 remote-readiness static gate，延伸矩陣剩餘項需另行驗證。 |

### QC Fact Reports

| 文件 | 狀態 | 關聯任務 | 用途 |
|---|---|---|---|
| `ai-doc/qc/QC-DEV-009-meeting-task-detail-quick-note-ux.md` | Pass | DEV-009 | DEV-009 UX 驗證事實報告，確認桌機與筆電會議補記工作流通過。 |
| `ai-doc/qc/QC-DEV-011-012-production-ai-smoke.md` | Backend Pass / Production Release Deployed / Production UI Smoke Passed | DEV-011 / DEV-012 | 正式 Hosting 部署與 Edge Function AI smoke 事實報告；後端正式 AI 統整通過，hotfix `目前分支既有 RAG 修正` 已部署，production fixture smoke、DB proof 與 cleanup 均通過。 |
| `ai-doc/qc/QC-DEV-013-task-tree-duplicate-context-menu.md` | Pass | DEV-013 | DEV-013 右鍵任務複製事實驗證報告，確認子樹複製、內部依賴 remap、undo/redo 與 release gate 回歸通過。 |
| `ai-doc/qc/QC-DEV-024-ai-synthesis-preserve-human-draft.md` | Static + Deterministic + Local Browser ROT QC Passed / DB unchanged / Production UI Smoke Passed | DEV-024 | DEV-024 AI整理保留手寫內容事實驗證報告，確認 helper、store writeback、tooltip、DEV-024 browser ROT、DEV-024/021/022/011/012 verifier、TypeScript、build 與 production fixture smoke 通過；`verify:dev-024-production-ui-smoke` passed。 |
| `ai-doc/qc/QC-DEV-029-mobile-pan-first-touch-interactions.md` | Local Automated Browser QC Passed / Physical Phone Supplemental Not Executed / Production Not Deployed / Hotfix Covered / Canvas CTA Pass-Through Covered | DEV-029 | DEV-029 手機 pan-first 觸控仲裁事實驗證，記錄 static 38/38、browser matrix 覆蓋 L2+ scroll displacement、手機拖曳把手短滑 pan、大型新增 CTA short-pan pass-through、把手長按、edge auto-scroll、touchcancel 退出不卡死、DEV-028 regression、TypeScript、build 與真機補充未執行邊界。 |
| `ai-doc/qc/QC-DEV-051-kanban-cross-parent-drag-lock.md` | Local Automated + Browser UI QC Passed / Production Not Deployed | DEV-051 | DEV-051 當時的事實驗證報告記錄 static 28/28、browser 6/6、desktop/mobile 截圖與相鄰回歸；後續 DEV-051 baseline 已擴充為 33/33 與 7-case matrix，見最新 SPEC／QA。 |
| `ai-doc/qc/QC-DEV-053-task-drag-muscle-memory-consistency.md` | Local Static + Browser + QA True Operation Gate Passed / Production Not Deployed | DEV-053 | 記錄 T01-T14 真實滑鼠／觸控操作、桌機核准 baseline、placed row no-drag、10-case DEV-053 browser、指定回歸、viewport 與 console/network evidence；physical phone supplemental 未執行。 |
| `ai-doc/qc/QC-DEV-068-task-title-center-child-drop.md` | AI Browser QA-QC Passed / Physical Mobile 未充分驗證 / 未 Release | DEV-068 | 記錄來源原位虛線框、whole-scope、candidate／armed零 target 藍框、armed child insertion同步、child-origin名稱預覽／zero-write、viewport cleanup、控制項／排序／Workbench衝突根因、失敗回送RD，以及73/73 DEV-068 static、30/30核心、64/64相鄰browser、五viewport、畫面複查與實機缺口。 |
