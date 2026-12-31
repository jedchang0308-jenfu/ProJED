# ProJet 交付進度

[按功能查規格](documentation_map.md) · [待排與暫緩](#parked) · [舊案缺口](#open-items) · [原始任務與證據](archived/dev_task-20261231.md)

以下按專案已有紀錄區分實作、驗收與發布。日期及版本限定證據適用範圍。需要確認線上行為時核對該環境的版本與讀回，勿由主線或舊授權推定。

## 本期交接

<a id="dev-152-notification-center"></a>

### DEV-152 通知中心

開發完成，已做[隔離驗收 N01–N12](qa/QA-DEV-152-notification-center.md)。未正式發布。主站與 Quick 的更新規則見[本人決定更新時機](specs/SPEC-152-notification-center.md#updates)，邀請整合見[通知中心](specs/SPEC-152-notification-center.md#invitations)。

行事曆教學已提供。精準提醒及本人確認已用隔離資料驗證，缺乏正式舊連結受影響名單，實際對象辨識尚未完成，預設不加數字。無正式資料變更。外部行事曆同步、實機與正式環境未驗。

<a id="acceptance-dev-151"></a>

### DEV-151 看板、快記與 AI

[本站驗收與拒絕案例](specs/SPEC-151-external-acceptance.md#autonomy-p0) · [測試與正式環境等效](specs/SPEC-151-external-acceptance.md#stg-prod-parity) · [前期紀錄](https://github.com/jedchang0308-jenfu/ProJED/blob/f86d394c79e569bd30422c17ba18569d528c7f9b/ai-doc/dev_task.md)

依 Platform DEV-026 分別核對共用登入、外部邀請、撤權、跨日續用及離線換人。[A7 外部撤回與 71 → 72 相容部署](specs/SPEC-151-external-acceptance.md#a7-外部撤回順序與復原)另核對共享庫的發布及回復演練，勿沿用 DEV-144 的 70 → 71 結論。

<a id="dev-144"></a>

### DEV-144 AI 連線與原生工作階段

[交易鎖、資格與 70 → 71 回復](specs/SPEC-144-ai-session.md) · [三站隔離結果與量測](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/dev_task.md#L15-L44)

員工檢視者回收已用合成資料驗證。並行、真人身分與鎖等待改善仍須分列證據。70／71 列相容演練不代表正式回復。原紀錄未正式發布。

<a id="dev-139-invites"></a>

### DEV-139 站內看板邀請

整合驗證中。原生角色、信箱與核准沿用[平台接入](specs/SPEC-139-projed-jenfu-platform-onboarding.md#收到的邀請00650066)，邀請的顯示與回覆依 [DEV-152](specs/SPEC-152-notification-center.md#invitations)。隔離庫 66→68 回復通過。保留[驗收範圍、舊版與交接依賴](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/dev_task.md#L46-L53)，待正式讀回後核對收尾。

## 近期功能與待驗範圍

<a id="dev-150"></a>

- **DEV-150 主站與 Quick 可視範圍**　[本機模擬](qa/QA-DEV-150-mobile-viewport.md)通過，待截圖確認。原紀錄未發布。

<a id="dev-149"></a>

- **DEV-149 看板入口與觸控選單**　[本機實作及模擬](qa/QA-DEV-149-board-touch-actions.md)完成。實機、正式登入與全選單命令未驗。原紀錄已獲發布授權，未據此認定已發布。

<a id="dev-148-projet"></a>

- **DEV-148 全系統更名**　[計畫](specs/SPEC-148-projet-system-rename.md) · [分站交接](specs/DEV-148-handoffs.md)。12 月 17 日記錄開發中，正式契約、IAM、資料與網址切換仍須另行核准。[跨站候選與版本](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/dev_task.md#L65-L69)

<a id="dev-147-task-save-integrity"></a>

- **DEV-147 任務儲存與讀寫效率**　A–D 已實作，[13 組驗收](specs/SPEC-147-task-save-integrity.md#驗收案例)及[隔離測試與首敗](qa/QA-DEV-147-task-save-integrity.md)可查。本次未含正式部署、歷史回填及原使用者驗收。

<a id="dev-146-mobile-list-mindmap"></a>

- **DEV-146 手機清單與心智圖**　[修正後實機結果及限制](qa/QA-DEV-146-mobile-list-mindmap.md#常駐欄與樹狀線修正後實機驗證)與原 A1–A6 分列。另有 [DEV-042 既有回歸差異](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/dev_task.md#L82)。原紀錄未發布。

<a id="dev-145-projet-seamless-rebrand"></a>

- **DEV-145 品牌顯示**　[本機與建置驗證](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/dev_task.md#L110-L115)。安裝識別與原網址邊界見[更名規格](specs/SPEC-145-projet-seamless-rebrand.md)。跨站遷移另見 DEV-148。

<a id="dev-143-projed-remembered-device-session"></a>

- **DEV-143 保持登入**　12 月 14 日紀錄 #103 與 0061 已發布。[舊裝置與續期](specs/SPEC-143-projed-remembered-device-session.md#device-health-20261213) · [管理資格異動範圍](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/dev_task.md#L121)。

<a id="dev-142-production-data-migration"></a>

- **DEV-142 正式資料搬遷**　舊網址與草稿同步已驗，屬 DEV-139 獨立交付點。[移轉基線](specs/SPEC-142-projed-production-data-migration.md)

<a id="dev-141-manual-app-updates"></a>

- **DEV-141 舊安裝與更新保護**　11 月 19 日發布及 A01–A08 只涵蓋原版。[舊版相容及復原](specs/SPEC-041-pwa-update-notification-cache-recovery.md#dev-141-manual-app-updates)仍適用。12 月自動更新方案已由 [DEV-152](specs/SPEC-152-notification-center.md#updates) 取代。

<a id="dev-140-okr-list-consolidation"></a>

- **DEV-140 清單模式**　[桌面整合](specs/SPEC-140-list-mode.md)已實作，A01–A04 本機 22 項操作通過。手機後續依 DEV-146。

<a id="dev-139-jenfu-platform-onboarding"></a>

- **DEV-139 平台接入**　原切換與舊網址引導已結案。[主站與 Quick 驗收](specs/DEV-139-main-quick-session-verification-task.md) · [登入與續期補驗](specs/SPEC-139-projed-jenfu-platform-onboarding.md#login-first-board-1215) · [本機接入](../README.md#dev-021-local-modes) · [整合讀回及撤權交接](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/dev_task.md#L175-L193)。

<a id="open-items"></a>

## 舊案缺口

下列項目保留原狀態和限制。舊測試環境、待發布與待驗項目，接手前須查後續交付及目前適用性。已撤回或延後的工作不自動啟動。

<a id="dev-136-既有會議草稿續接-ai-整理與校稿流程---2026-10-05"></a>

- **DEV-136 會議草稿續編**　已發布，限定草稿驗證通過，[完整驗收](qa/QA-DEV-136-meeting-draft-ai-continuation.md)仍有缺口。
- **DEV-123 會議任務辨識**　Production Backend Deployed / Frontend Feature-Gated。[驗收條件](specs/SPEC-123-meeting-task-resolution-audio-pointer.md) · [控制面及供應商限制](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/dev_task.md#L655-L676)。先核對 ZDR、模型、API 與費用證據，再驗合成資料、清理、品質與真實媒體。正式入口保持隱藏。
- **DEV-039 [交付點] [驗證中]**　[正式環境已交付 / authenticated two-device smoke待補]。完成任務 filter core、跨看板工作台、row-root parity。保留[所有任務排序、QA/QC-DEV-039、migration history/readback 與 setNodes(activeBoardNodes) 回歸條件](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/dev_task.md#L370-L376)。
- **DEV-012 [交付點] [驗證中] [P1] [Contract v2 本機 QA/QC 通過／正式環境待驗證]**　[meeting-synthesis-v2 與 production v2](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/dev_task.md#L329-L333)不得沿用 DEV-011 的舊結論。

| 任務 | 尚需核對 | 原任務、阻塞及驗收 |
|---|---|---|

| DEV-025 | 工作區移轉須有安全 fixture，核對角色、RLS、稽核與一致性 | [原範圍](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/dev_task.md#L347-L352) |
| DEV-028 | 選取生命週期補驗。原人工確認的範圍另列 | [原範圍](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/dev_task.md#L356-L362) |
| DEV-040 | Edge 防護及正式環境注入仍待適用性核對 | [原範圍](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/dev_task.md#L377-L381) |
| DEV-046 | 拖放的真機補驗 | [原範圍](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/dev_task.md#L387-L391) |
| DEV-054 | 手機拖曳的實機驗收及交付範圍 | [原範圍](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/dev_task.md#L409-L409) |
| DEV-066 | 備註富文字的實機驗證 | [原範圍](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/dev_task.md#L422-L429) |
| DEV-068 | 停留移入子任務的手機精度 | [原範圍](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/dev_task.md#L432-L439) |
| DEV-069 | 會議草稿雲端備份的供應商驗證 | [原範圍](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/dev_task.md#L440-L448) |
| DEV-081 | 手機閱讀比例與雙指切換的實機矩陣 | [原範圍](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/dev_task.md#L462-L469) |
| DEV-082 | 多人同步的遠端條件 | [原範圍](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/dev_task.md#L470-L477) |
| DEV-083 | 部署環境隔離。保留 P0／P1 已發布與 PAT 例外差異 | [原範圍](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/dev_task.md#L478-L485) |
| DEV-089 | 交易重新開案，核對 v2 遷移與驗收 | [原範圍](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/dev_task.md#L492-L499) |
| DEV-094 | 會議速記的完整驗收（父任務：DEV-020） | [原範圍](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/dev_task.md#L505-L514) |
| DEV-095 | 跨看板追蹤的授權、資料庫與同步驗證 | [原範圍](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/dev_task.md#L515-L526) |
| DEV-097 | 舊重載協定的分頁安全與恢復。新切版行為依 DEV-152 | [原範圍](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/dev_task.md#L529-L536) |
| DEV-098 | 子任務管理區的剩餘驗收 | [原範圍](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/dev_task.md#L537-L545) |
| DEV-102 | 框選與剪貼簿的驗證範圍 | [原範圍](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/dev_task.md#L568-L568) |
| DEV-109 | 會中變更紀錄的 QA、失敗處理及回歸 | [原範圍](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/dev_task.md#L585-L593) |
| DEV-110 | 未歸位任務的同版預覽與候選 | [原範圍](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/dev_task.md#L594-L603) |
| DEV-118 | 篩選矩陣原 Hosting 已部署，原紀錄未套用 migration | [原範圍](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/dev_task.md#L617-L617) |
| DEV-124 | 階層表格拖放回歸與手機、發布邊界 | [原範圍](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/dev_task.md#L678-L687) |
| DEV-130 | Android 圖示發布後的同機安裝結果 | [原範圍](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/dev_task.md#L694-L702) |
| DEV-131 | 雙網址的 Android 實機結果 | [原範圍](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/dev_task.md#L703-L709) |
| DEV-132 | 換圖提示與通知的實機結果。新入口依 DEV-152 | [原範圍](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/dev_task.md#L710-L716) |

<a id="parked"></a>

## 待排與暫緩

- DEV-004 待重新確認產品範圍。DEV-051 已回復，DEV-052 已封存。見[原提案](backlog.md)。
- DEV-099 舊實作已放棄，重新開發需另行授權。DEV-100 建立重試、DEV-101 排序契約與 DEV-105 會議預約仍待排。[原範圍及條件](archived/dev_task-20261231.md#總任務清單)
- DEV-076 已撤回。DEV-093、DEV-103 由 DEV-104 移除。保留編號。

## 歷史查閱

[全部原始任務](archived/dev_task-20261231.md#總任務清單)含交付點、未完成分母、優先序、首次失敗、責任與恢復條件。原表中僅完成本機驗證的項目不可推定已發布。

- 待核實後續交付的早期項目包含 DEV-042、DEV-047、DEV-055、DEV-059–064、DEV-067、DEV-070–072、DEV-074–075、DEV-077–080、DEV-084–088、DEV-091–092、DEV-096、DEV-111–117、DEV-119–120。各次驗證與舊環境資料以原始任務及 [release](release/) 為準。
- [DEV-089 原遷移 20260826083940_dev_089_scope_safe_task_placement_command.sql](../supabase/migrations/20260826083940_dev_089_scope_safe_task_placement_command.sql)

<details>
<summary>舊連結及驗收索引（保留原識別與驗證器讀取格式）</summary>


<a id="dev-138-dev-133-guard-恢復分支整合與正式驗證後清理---2026-10-06"></a>

[DEV-138 · 原文](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/dev_task.md#L294)

<a id="dev-134pwa-載入失敗恢復與前版資產相容"></a>

[DEV-134 · 原文](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/dev_task.md#L307)

<a id="更新操作優化提案架構定案2026-10-03"></a>

[更新操作優化提案架構定案2026-10-03 · 原文](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/dev_task.md#L308)

<a id="projed-independent-local-1040"></a>

[projed-independent-local-1040 · 原文](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/dev_task.md#L459)

<a id="dev-114任務說明全介面覆蓋與重複名稱懸浮清理"></a>

[DEV-114 · 原文](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/dev_task.md#L607)

<a id="dev-115空白任務建立契約與任務說明污染修正"></a>

[DEV-115 · 原文](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/dev_task.md#L609)

<a id="dev-116全層級目標模式與自適應留白閱讀"></a>

[DEV-116 · 原文](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/dev_task.md#L611)

<a id="dev-118任務篩選器正向包含邏輯與跨介面共用架構"></a>

[DEV-118 · 原文](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/dev_task.md#L616)

<a id="dev-119okr-內容儲存格直接編輯與自動展開收合"></a>

[DEV-119 · 原文](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/dev_task.md#L618)

<a id="dev-120okr-規劃欄極簡高密度介面"></a>

[DEV-120 · 原文](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/dev_task.md#L620)

<a id="dev-122projed-手機零資料載入快速建待辦"></a>

[DEV-122 · 原文](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/dev_task.md#L650)

<a id="dev-133-快速建任務同帳號與自動同步---2026-09-30"></a>

[DEV-133 · 原文](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/dev_task.md#L717)

<a id="dev-137-ai-整理任務路徑補正與失敗診斷---2026-10-06"></a>

[DEV-137 · 原文](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/dev_task.md#L195)

<a id="dev-131-android-獨立快速入口雙網址修復---2026-09-29"></a>

[DEV-131 · 原文](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/dev_task.md#L234)

<a id="dev-123會議任務辨識與滑鼠停留輔助連結"></a>

[DEV-123 · 原文](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/dev_task.md#L2767)

<a id="dev-124okr-共用看板任務拖拉核心"></a>

[DEV-124 · 原文](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/dev_task.md#L2936)

<a id="dev-126okr-表格橫向追視"></a>

[DEV-126 · 原文](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/dev_task.md#L689)

<a id="dev-118-selection-matrix-20261019"></a>

[DEV-118 全選原始案例](specs/SPEC-039-task-filter-core-and-workbench-profiles.md#dev-118-selection-matrix-v6-20261019)

- ✓ DEV-011 [交付點] [完成] [P1] [正式環境已交付] AI 任務導向會議紀錄統整 · [規格](specs/SPEC-011-ai-meeting-record-synthesis.md)
- ✓ DEV-013 [交付點] [完成] [P2] [已交付] 任務子樹複製 · [規格](specs/SPEC-013-task-tree-duplicate-context-menu.md)
- ✓ DEV-021 [開發點] [完成] [P2] [已交付] 專案變化 AI整理保留 · [規格](specs/SPEC-021-project-change-ai-preserve.md)
- ✓ DEV-022 [開發點] [完成] [P2] [已交付] 專案變化單一紀錄整合 · [規格](specs/SPEC-022-project-change-single-record-integration.md)
- ✓ DEV-023 [開發點] [完成] [P2] [已交付] 專案變化匯入流程第一步 · 父任務：DEV-020 · [規格](specs/SPEC-023-record-project-change-import-workflow-step.md) · 證據：`SPEC-023`、`QA/QC-DEV-023`
- ✓ DEV-024 [開發點] [完成] [P1] [正式環境已驗證] AI 整理保留手寫內容 · [規格](specs/SPEC-024-ai-synthesis-preserve-human-draft.md)
- ✓ DEV-027 [交付點] [完成] [P2] [本機已驗證] Xmind-like 心智圖模式 · [規格](specs/SPEC-027-xmind-like-mind-map-mode.md) · DEV-027B 心智圖插入順序（selection-first insert）
- ✓ DEV-035 [交付點] [完成] [P1] [DB role QC 已通過] 工作區刪除持久化 · [規格](specs/SPEC-035-workspace-delete-persistence-fix.md) · QA/QC-DEV-035
- ✓ DEV-036 [交付點] [完成] [P1] [本機已驗證] Trello-like Workspace Governance · [規格](specs/SPEC-036-trello-like-workspace-governance.md) · QA/QC-DEV-036
- ✓ DEV-037 [交付點] [完成] [P1] [正式環境已交付] 行事曆訂閱來源範圍 · [規格](specs/SPEC-037-calendar-subscription-source-scope-clarity.md)
- ✓ DEV-038 [交付點] [完成] [P1] [正式環境已交付] 設定中心範圍一致性與防呆 · [規格](specs/SPEC-038-settings-scope-consistency-and-risk-guardrails.md)
- ✓ DEV-044 [交付點] [完成] [P1] [safe scope 正式環境已交付] 上一步復原範圍擴充 · [規格](specs/SPEC-044-undo-recovery-scope-expansion.md) · QA/QC-DEV-044
- ✓ DEV-045 [交付點] [完成] [P1] [正式環境已交付 / Level 4通過] 行事曆訂閱逐看板篩選器 · [規格](specs/SPEC-045-calendar-subscription-filter-builder-preview.md) · 訂閱 v1相容
- ✓ DEV-053 [交付點] [完成] [P1] [本機 QA True Operation Gate 已通過] 任務拖拉肌肉記憶一致化 · [規格](specs/SPEC-053-task-drag-muscle-memory-consistency.md) · DEV-051、DEV-052 舊鎖定不可恢復
- ✓ DEV-055 [交付點] [完成] [P1] [正式環境歷史已交付 / 2026-08-25 本機邊界修正未 Release] 電腦版任務拖拉落點清晰化與跨階層定位升級 · [規格](specs/SPEC-055-desktop-task-drag-target-clarity.md) · [驗收](qa/QA-DEV-055-desktop-task-drag-target-clarity.md)
- ✓ DEV-058 [開發點] [完成] [P2] [正式環境已交付 / Level 4 通過] 跨裝置拖曳原地文字欄位藍色回饋 · [規格](specs/SPEC-058-desktop-drag-origin-insertion-feedback.md) · [驗收](qa/QA-DEV-058-desktop-drag-origin-insertion-feedback.md)
- ✓ DEV-061 [開發點] [完成] [P2] [堆疊貼紙本機 QC 通過 / 尚未部署] 看板標籤堆疊式尾標貼紙 · `USER-20260804-`

- [DEV-036 決策 ADR-036](decisions/ADR-036-trello-like-workspace-governance.md)
- [DEV-123 provider不得保留可回取內容、retry_meeting_analysis_v1](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/dev_task.md#L2819-L2897) · [purge 對 provider cleanup obligation 已補上 fail-closed／retryable marker](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/dev_task.md#L669)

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

</details>
