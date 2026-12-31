# ProJet 功能與架構

[依 DEV 接手](dev_task.md) · [本機操作](../README.md#dev-021-local-modes) · [驗收紀錄](qa/) · [歷史查詢](#history)

依使用者操作找規格。各節首列為常用入口，規則以連結所指章節為準。正式環境另查對應版本與讀回結果。

## 通知與協作

- [通知中心與四級提醒](specs/SPEC-152-notification-center.md#levels)
- [手動更新與計數](specs/SPEC-152-notification-center.md#updates) · [舊版相容及快取復原](specs/SPEC-041-pwa-update-notification-cache-recovery.md#dev-141-manual-app-updates)
- [看板邀請、接受與婉拒](specs/SPEC-152-notification-center.md#invitations)
- [維護與未儲存內容](specs/SPEC-152-notification-center.md#maintenance) · [公告與舊訂閱轉換](specs/SPEC-152-notification-center.md#calendar)
- [外部協作、外部邀請與撤權](specs/SPEC-151-external-acceptance.md#autonomy-p0) · [看板分享與成員角色](specs/SPEC-026-trello-like-board-share-ui.md) · [即時同步](specs/SPEC-082-board-realtime-collaboration.md)
- [行事曆訂閱、篩選與預覽](specs/SPEC-045-calendar-subscription-filter-builder-preview.md#ux-contract)
- [DEV-037 行事曆訂閱來源範圍](specs/SPEC-037-calendar-subscription-source-scope-clarity.md)

## 任務與工作台

- [任務儲存與清空欄位](specs/SPEC-147-task-save-integrity.md#使用者應看到的結果) · [新增空白任務](specs/SPEC-115-blank-task-creation-contract.md)
- [任務篩選與全選](specs/SPEC-039-task-filter-core-and-workbench-profiles.md#dev-118-selection-matrix-v6-20261019)
- [跨看板工作台、篩選保存與所有任務排序](specs/SPEC-039-task-filter-core-and-workbench-profiles.md#workbench-filter-persistence)
- [建立與改名](specs/SPEC-073-task-title-edit-defaults.md) · [明細與子任務](specs/SPEC-098-task-detail-subtask-management.md) · [欄位配置](specs/SPEC-112-task-details-metadata-alignment.md) · [多人主責](specs/SPEC-048-task-multi-person-assignment.md)
- [任務目的](specs/SPEC-125-task-purpose-consolidation.md) · [說明](specs/SPEC-114-task-description-global-surfaces.md) · [懸浮卡](specs/SPEC-111-task-description-hover-card.md) · [富文字備註](specs/SPEC-066-task-note-semantic-rich-text.md) · [高度與寬度](specs/SPEC-113-task-note-autosize-board-width.md)
- [狀態與逾期](specs/SPEC-062-simplified-task-status-and-derived-overdue.md) · [封存與刪除](specs/SPEC-088-task-lifecycle-complete-archive-delete.md) · [復原](specs/SPEC-044-undo-recovery-scope-expansion.md)
- [子樹預覽](specs/SPEC-065-task-subtree-hover-preview.md) · [複製](specs/SPEC-013-task-tree-duplicate-context-menu.md) · [追蹤與參照](specs/SPEC-095-task-tracking-reference-projections.md) · [收藏移除範圍](specs/SPEC-104-task-collection-feature-removal.md)
- [任務移動與交易 DEV-089](specs/SPEC-089-authoritative-task-placement-transaction.md) · [暫存子樹](specs/SPEC-086-task-workbench-subtree-staging.md) · [跨模式互動](specs/SPEC-028-cross-mode-trello-like-task-interactions.md) · [手勢優先順序](specs/SPEC-070-cross-mode-interaction-policy-kernel.md)
- [拖放原則](specs/SPEC-046-universal-task-surface-drag.md) · [跨模式一致性](specs/SPEC-053-task-drag-muscle-memory-consistency.md) · [桌面落點](specs/SPEC-055-desktop-task-drag-target-clarity.md) · [原地提示](specs/SPEC-058-desktop-drag-origin-insertion-feedback.md)
- [移入子任務](specs/SPEC-068-task-title-center-child-drop.md) · [升級為列表](specs/SPEC-067-kanban-l1-drag-promotion.md) · [滑鼠按鍵](specs/SPEC-084-primary-pointer-button-isolation.md)

## 看板、清單與心智圖

- [建立看板與觸控選單](specs/SPEC-149-board-touch-actions.md) · [手機側欄](specs/SPEC-042-mobile-left-sidebar-offcanvas-collapse.md) · [閱讀比例](specs/SPEC-081-mobile-kanban-dual-scale-pinch.md)
- [清單整合與舊偏好](specs/SPEC-140-list-mode.md) · [OKR 階層與定位](specs/SPEC-121-goal-hierarchy-comparison-grid.md) · [共用拖放](specs/SPEC-124-shared-desktop-task-drag-host.md)
- [目標欄位](specs/SPEC-120-goal-planning-minimal-density.md) · [儲存格編輯](specs/SPEC-119-goal-cell-direct-edit-and-content-fit.md) · [自適應留白](specs/SPEC-116-goal-mode-adaptive-sparse-reading.md)
- [手機清單與心智圖](specs/SPEC-146-mobile-list-mindmap.md#清單如何閱讀)
- [心智圖 DEV-027](specs/SPEC-027-xmind-like-mind-map-mode.md) · [DEV-027B 插入與選取](specs/SPEC-027B-xmind-interaction-polish.md) · [日期](specs/SPEC-027D-mindmap-date-display-filter.md) · [註記](specs/SPEC-027E-xmind-note-relationship-line-ux-parity.md)
- [座標](specs/SPEC-074-mindmap-single-scene-coordinate-system.md) · [鍵盤](specs/SPEC-075-mindmap-keyboard-navigation-performance.md) · [框選與剪貼簿](specs/SPEC-102-mindmap-marquee-multiselect-clipboard.md) · [工具列](specs/SPEC-078-mindmap-toolbar-cleanup.md)
- [關係線方向](specs/SPEC-085-mindmap-relationship-direction-joysticks.md) · [右鍵建立關係](specs/SPEC-079-mindmap-context-menu-create-relationship.md)

## 會議與工作紀錄

- [會議草稿復原](specs/SPEC-069-meeting-draft-recovery-cost-control.md#startup-restore-behavior-amendment2026-09-08) · [草稿生命週期](specs/SPEC-106-meeting-safe-draft-lifecycle.md) · [跨視角續接](specs/SPEC-117-cross-mode-meeting-session-continuity.md)
- [會議任務辨識、錄音與線索](specs/SPEC-123-meeting-task-resolution-audio-pointer.md#1-current-phase-outcome) · [任務補記](specs/SPEC-108-task-detail-meeting-note-persistent-list.md)
- [會議紀錄與工作紀錄](specs/SPEC-003-meeting-work-records-workflow.md) · [紀錄類型與草稿續編](specs/SPEC-019-record-type-and-meeting-workflow-layering.md) · [看板流程](specs/SPEC-005-meeting-board-primary-workflow.md) · [防呆](specs/SPEC-018-meeting-record-guardrail-workflow-redesign.md) · [操作回饋](specs/SPEC-010-meeting-record-action-feedback.md)
- [編輯器](specs/SPEC-006-gmail-like-record-editor.md) · [內文標註](specs/SPEC-004-record-content-inline-task-tags.md) · [會議明細](specs/SPEC-008-task-meeting-detail-lookup.md) · [快速紀錄](specs/SPEC-009-meeting-task-detail-quick-note.md)
- [會中即時變化](specs/SPEC-109-meeting-live-task-change-capture.md) · [未歸位邊界](specs/SPEC-110-unplaced-task-meeting-record-boundary.md) · [看板事件](specs/SPEC-007-meeting-board-native-edit-activity-capture.md)
- [AI整理](specs/SPEC-011-ai-meeting-record-synthesis.md) · [品質與語意](specs/SPEC-012-ai-meeting-record-natural-language-quality.md) · [DEV-024 手寫保留](specs/SPEC-024-ai-synthesis-preserve-human-draft.md)
- [專案變化匯入](specs/SPEC-020-record-workflow-redesign-with-project-change-import.md) · [DEV-021 保留來源](specs/SPEC-021-project-change-ai-preserve.md) · [DEV-022 單筆整合](specs/SPEC-022-project-change-single-record-integration.md) · [DEV-023 匯入步驟](specs/SPEC-023-record-project-change-import-workflow-step.md)

## 快記與行動裝置

- [主站與 Quick 可視範圍](specs/SPEC-150-mobile-viewport.md#版面契約)
- [快記入口](specs/SPEC-122-mobile-zero-data-quick-task.md) · [帳號、認領與同步](specs/SPEC-133-quick-task-shared-identity-sync.md) · [安裝](specs/SPEC-034-fast-start-pwa-install-guidance.md)
- [觸控與捲動](specs/SPEC-029-mobile-pan-first-touch-interactions.md) · [手機拖放](specs/SPEC-054-mobile-task-drag-precision.md) · [分頁重載隔離](decisions/ADR-047-pwa-per-client-reload-isolation.md)

## 帳號、工作區與平台

- [保持登入、效期與舊裝置](specs/SPEC-143-projed-remembered-device-session.md#device-health-20261213)
- [首次開啟看板與裝置續期](specs/SPEC-139-projed-jenfu-platform-onboarding.md#login-first-board-1215) · [回呼與 503](specs/SPEC-139-projed-jenfu-platform-onboarding.md#login-callback-503)
- [AI 連線、權限與交易鎖](specs/SPEC-144-ai-session.md) · [主站與快記共用身分](specs/DEV-139-main-quick-session-verification-task.md)
- [工作區治理](specs/SPEC-036-trello-like-workspace-governance.md) · [刪除持久化](specs/SPEC-035-workspace-delete-persistence-fix.md) · [DEV-025 專案移轉](specs/SPEC-025-controlled-project-workspace-transfer.md) · [備份與匯入](specs/SPEC-047-board-backup-package-transactional-import.md)
- [DEV-038: 設定中心作用範圍一致性與高風險防呆](specs/SPEC-038-settings-scope-consistency-and-risk-guardrails.md)
- [共用介面](specs/SPEC-001-unified-compact-ui-system.md) · [對話框鍵盤](specs/SPEC-072-global-dialog-keyboard-navigation.md) · [品牌色](specs/SPEC-064-brand-blue-unification.md)
- [更名與相容](specs/SPEC-148-projet-system-rename.md) · [舊網址與安裝身分](specs/SPEC-145-projet-seamless-rebrand.md) · [跨站交接](specs/DEV-148-handoffs.md)

## 架構與操作

- [服務與資料邊界](decisions/ADR-054-projed-cloud-run-cloud-sql-boundary.md) · [平台接入](specs/SPEC-139-projed-jenfu-platform-onboarding.md) · [連線配額](specs/SPEC-139-projed-jenfu-platform-onboarding.md#seven-site-connections)
- [資料搬遷](specs/SPEC-142-projed-production-data-migration.md) · [發布環境與產物](specs/SPEC-083-production-release-environment-integrity.md) · [DEV-040 正式環境風險](specs/SPEC-040-production-environment-risk-hardening.md)
- [本機啟動](../README.md#dev-021-local-modes) · [開發檢查](../README.md#docker-free-daily-workflow) · [授權與驗收](specs/SPEC-151-external-acceptance.md)
- [決策](decisions/) · [設計](design/) · [QA](qa/) · [QC](qc/) · [發布](release/) · [報告](reports/)

<a id="history"></a>

## 沿革與驗證查詢

[原文件地圖](archived/documentation_map-20261231.md) · [原任務與驗收](archived/dev_task-20261231.md) · [保留的提案](backlog.md)

舊案範圍查詢：[待辦提案](specs/SPEC-002-whole-person-todo-platform.md) · [跨父層拖放](specs/SPEC-051-kanban-cross-parent-drag-lock.md) · [左鍵平移](specs/SPEC-076-mindmap-left-mouse-canvas-pan.md) · [關係線舊方案](specs/SPEC-077-mindmap-relationship-redline-cleanup.md) · [會議預約提案](specs/SPEC-105-meeting-task-reservation-number.md)。是否採用見[任務](dev_task.md#parked)。

<details>
<summary>舊驗證器引用的原始案例與收據名稱（僅供追溯）</summary>

下列名稱對應原紀錄的受測版本，不代表今日進度或操作授權。

- [DEV-012 meeting-synthesis-v2，Contract v2 source updated / not deployed，Browser QC 5/5 passed，production effectiveness pending](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/documentation_map.md#L1740-L1750)
- DEV-023 [QA](qa/QA-DEV-023-record-project-change-import-workflow-step.md) · [QC](qc/QC-DEV-023-record-project-change-import-workflow-step.md) · [supersedes PDCA-DEV-020，專案變化匯入仍在流程上方](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/documentation_map.md#L2262)
- [DEV-024 Production UI Smoke Passed，verify:dev-024-production-ui-smoke，當時的測試條件及清除結果（`DEV024_ALLOW_PRODUCTION_FIXTURE=1`、`published_record_found=true`、`tenantDeleted=true`、`userDeleted=true`）](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/documentation_map.md#L2251)
- DEV-025 [QA](qa/QA-DEV-025-controlled-project-workspace-transfer.md) · [Execution Readiness Static Gate Added，guarded mutating executor，mutating role-data QC，安全 fixture](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/documentation_map.md#L2237-L2241)
- [DEV-028 Manual Click QC Readiness Gate Added，User-Reported Manual Click QC Passed，MAN-028-001，若需稽核級證據仍應補逐項截圖/錄影](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/documentation_map.md#L1969)
- DEV-035 [QA](qa/QA-DEV-035-workspace-delete-persistence-fix.md) · [QC](qc/QC-DEV-035-workspace-delete-persistence-fix.md) · [DEV-036 Local Automated QC Passed / DB unchanged](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/documentation_map.md#L2128)
- [DEV-039 Phase 1C，All-Phase Coverage Complete](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/documentation_map.md#L2095) · [DEV-045 Historical v2 Evidence Preserved](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/documentation_map.md#L1923) · [上線驗證](qa/QA-DEV-045-pre-production-release-validation.md)
- [verify:remaining-external-gates，DEV-037 + DEV-045 Production Delivered，Production Released / Level 4 Passed / Cleanup Complete](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/documentation_map.md#L1904-L1907) · [Mutating QC Pending，staging / disposable fixture，DEV-044 durable/destructive recovery 仍需另行 gate](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/documentation_map.md#L1966-L1973)
- [DEV-055 桌面落點驗收](qa/QA-DEV-055-desktop-task-drag-target-clarity.md) · [DEV-089 20260826083940_dev_089_scope_safe_task_placement_command.sql](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/documentation_map.md#L1206)
- [DEV-121 10.4px](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/documentation_map.md#L452) · [R39 Implemented](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/documentation_map.md#L222)
- [QA-DEV-123 Local Preflight PASS，Provider Qualification Pending](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/documentation_map.md#L419) · [verify:dev-123-control-api-local](https://github.com/jedchang0308-jenfu/ProJED/blob/70a76f682ae102108f2252e55caafb6aed04125c/ai-doc/documentation_map.md#L430)

</details>
