import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Each npm command runs one scenario in its own process.
const scenarios = new Map([
  ["061-kanban-tag-collapse", check061KanbanTagCollapse],
  ["073-task-title-edit-defaults", check073TaskTitleEditDefaults],
]);
const scenario = scenarios.get(process.argv[2]);
if (!scenario) throw new Error("Expected one of: " + [...scenarios.keys()].join(", "));

await scenario();

async function check061KanbanTagCollapse() {
  const files = {
    sticker: 'src/components/Tags/KanbanTagSticker.tsx',
    tagChip: 'src/components/Tags/TagChip.tsx',
    kanbanCard: 'src/components/Wbs/KanbanCard.tsx',
    kanbanChecklist: 'src/components/Wbs/KanbanChecklist.tsx',
    boardStore: 'src/store/useBoardStore.ts',
    boardTypes: 'src/types/index.ts',
    filterTypes: 'src/features/taskFilters/types.ts',
    filterDefaults: 'src/features/taskFilters/defaults.ts',
    filterStorage: 'src/features/taskFilters/storage.ts',
    tagUtils: 'src/utils/tags.ts',
    packageJson: 'package.json',
    devTask: 'ai-doc/dev_task.md',
    spec: 'ai-doc/specs/SPEC-028-cross-mode-trello-like-task-interactions.md',
    qa: 'ai-doc/qa/QA-DEV-028-cross-mode-trello-like-task-interactions.md',
  };

  const read = file => readFileSync(resolve(file), 'utf8');
  const results = [];
  const assert = (name, ok, details = undefined) => results.push({ name, ok, details });

  for (const [label, file] of Object.entries(files)) {
    assert(`file exists:${label}`, existsSync(resolve(file)), file);
  }

  const sticker = read(files.sticker);
  const tagChip = read(files.tagChip);
  const kanbanCard = read(files.kanbanCard);
  const kanbanChecklist = read(files.kanbanChecklist);
  const boardStore = read(files.boardStore);
  const boardTypes = read(files.boardTypes);
  const filterTypes = read(files.filterTypes);
  const filterDefaults = read(files.filterDefaults);
  const filterStorage = read(files.filterStorage);
  const tagUtils = read(files.tagUtils);
  const packageJson = read(files.packageJson);
  const devTask = read(files.devTask);
  const spec = read(files.spec);
  const qa = read(files.qa);

  assert(
    'kanban sticker exposes one-line physical stack and overflow count',
    sticker.includes('data-kanban-tag-sticker="true"') &&
      sticker.includes('data-tag-count={tags.length}') &&
      sticker.includes('const visibleLayers = tags.slice(1, 3)') &&
      sticker.includes("clipPath: 'polygon(") &&
      sticker.includes('+{tags.length - 1}') &&
      sticker.includes('h-[15px]') &&
      sticker.includes('max-w-[58px]') &&
      sticker.includes('max-w-[72px]'),
  );

  assert(
    'task-local portal discloses every tag without clipping',
    sticker.includes("import { createPortal } from 'react-dom'") &&
      sticker.includes('aria-haspopup="dialog"') &&
      sticker.includes('aria-expanded={isOpen}') &&
      sticker.includes('data-kanban-tag-popover="true"') &&
      sticker.includes('data-kanban-tag-popover-item="true"') &&
      sticker.includes('title={`標籤：${tagNames}`}') &&
      sticker.includes('window.innerWidth - VIEWPORT_GUTTER * 2') &&
      sticker.includes('document.body'),
  );

  assert(
    'sticker isolates click pointer keyboard and escape from task interactions',
    sticker.includes('data-task-interaction-control="true"') &&
      sticker.includes('event.stopPropagation()') &&
      sticker.includes("event.key === 'Enter' || event.key === ' '") &&
      sticker.includes("event.key !== 'Escape'") &&
      sticker.includes('triggerRef.current?.focus()') &&
      sticker.includes("document.addEventListener('mousedown', handlePointerDown)"),
  );

  assert(
    'L2 and L3 use one inline sticker and ignore the legacy global collapse preference',
    kanbanCard.includes("import { KanbanTagSticker } from '../Tags/KanbanTagSticker'") &&
      kanbanCard.includes('<KanbanTagSticker tags={nodeTags} />') &&
      kanbanChecklist.includes("import { KanbanTagSticker } from '../Tags/KanbanTagSticker'") &&
      kanbanChecklist.includes('<KanbanTagSticker tags={nodeTags} compact />') &&
      kanbanCard.includes('task-title-text relative min-w-0 flex-1 pr-2') &&
      kanbanChecklist.includes('task-title-text relative min-w-0 flex-1 pr-2') &&
      !kanbanCard.includes('showTagNames') &&
      !kanbanChecklist.includes('showTagNames') &&
      !kanbanCard.includes('<TagChip') &&
      !kanbanChecklist.includes('<TagChip'),
  );

  assert(
    'legacy preference remains schema compatible while board-specific dot behavior is removed',
    filterTypes.includes('showTagNames: boolean') &&
      filterDefaults.includes('showTagNames: true') &&
      filterStorage.includes('showTagNames: legacy.showTagNames as boolean | undefined') &&
      filterStorage.includes('showTagNames: next.displaySettings.showTagNames') &&
      boardStore.includes('showTagNames: createDefaultTaskDisplaySettings().showTagNames') &&
      boardStore.includes('showTagNames: prefs.displaySettings.showTagNames') &&
      boardStore.includes("pushBoardTaskFilterUndo(set, '切換標籤名稱顯示', before, after)") &&
      boardTypes.includes('showTagNames: boolean') &&
      boardTypes.includes('toggleTagNames: () => void') &&
      !tagChip.includes('collapsed?: boolean') &&
      !tagChip.includes('onToggleCollapsed?: () => void') &&
      !tagChip.includes('data-kanban-tag-dot="true"') &&
      tagUtils.includes('getNodeTags'),
  );

  assert(
    'DEV-061 sticker replacement verifier and product contract are registered',
    packageJson.includes('verify:dev-061-kanban-tag-collapse') &&
      packageJson.includes('verify:dev-061-kanban-tag-collapse-browser') &&
      devTask.includes('DEV-061') &&
      devTask.includes('看板標籤堆疊式尾標貼紙') &&
      spec.includes('DEV-061 看板標籤堆疊貼紙替代增補') &&
      spec.includes('Intentional replacement') &&
      qa.includes('QA-061-001') &&
      qa.includes('QA-061-008') &&
      qa.includes('堆疊貼紙 QA / QC 增補'),
  );

  const failed = results.filter(result => !result.ok);

  console.log(JSON.stringify({
    ok: failed.length === 0,
    summary: {
      pass: results.length - failed.length,
      fail: failed.length,
    },
    results,
  }, null, 2));

  if (failed.length > 0) process.exit(1);
}

async function check073TaskTitleEditDefaults() {
  const root = resolve('.');
  const read = (file) => readFileSync(resolve(root, file), 'utf8');
  const profiles = read('src/interactions/task/profiles.ts');
  const mindMapView = read('src/components/MindMap/MindMapView.tsx');
  const mindMapNode = read('src/components/MindMap/MindMapNode.tsx');
  const mindMapKeyboard = read('src/components/MindMap/mindMapKeyboard.ts');
  const mindMapGeometry = read('src/components/MindMap/mindMapGeometry.ts');

  assert.ok(profiles.includes("'task.post-create': 'task.open-details-for-naming'"), 'non-mindmap modes must retain the shared details naming action');
  assert.equal((mindMapView.match(/openDetailsForNaming/g) || []).length, 0, 'mindmap post-create paths must not expose a naming exception');
  assert.ok(mindMapView.includes('createTask(plan.parentId, plan.anchorId)') && mindMapView.includes('await createOrderedBoardTask(node, anchorId)'), 'mindmap naming must follow confirmed board task creation');
  assert.ok(mindMapView.includes('setInlineTitleEdit({ nodeId: node.id })'), 'mindmap post-create must request inline title edit');
  assert.ok(mindMapNode.includes('data-mindmap-inline-title-input="true"'), 'mindmap post-create must expose an inline title input');
  assert.ok(mindMapNode.includes('data-mindmap-quick-title-input="true"'), 'mindmap post-create must expose XMind-like quick naming');
  assert.ok(mindMapNode.includes('data-mindmap-quick-title-layout-anchor="true"') && mindMapNode.includes('titleDraft.replace(') && mindMapNode.includes('whitespace-pre') && mindMapNode.includes('absolute inset-0') && mindMapNode.includes('h-full w-full'), 'mindmap quick-title must size the title slot from the current draft and overlay it with the input');
  assert.ok(mindMapNode.includes('data-mindmap-toggle-parent-id={node.id}'), 'mindmap collapse control must identify the parent task outside the node bar');
  assert.ok(mindMapNode.includes('data-mindmap-toggle-hover-target={node.id}') && mindMapNode.includes('data-mindmap-toggle-hover-hitbox'), 'mindmap collapse control must expose a relationship-line hover target');
  assert.ok(mindMapNode.includes('isExpanded ? <Minus') && mindMapNode.includes(': <Plus'), 'mindmap collapse control must use XMind-style minus/plus states');
  assert.ok(mindMapNode.includes('left: \'calc(0px - var(--mindmap-node-gap))\'') && mindMapNode.includes('left: \'100%\''), 'mindmap collapse control must be positioned in the relationship gap');
  assert.ok(mindMapNode.includes('opacity-0') && mindMapNode.includes('group-hover:opacity-100') && mindMapNode.includes('group-focus-within:opacity-100'), 'mindmap collapse control must be hidden by default and revealed by relationship hover or keyboard focus');
  assert.ok(mindMapNode.includes('onTitleEditCommit'), 'mindmap inline title edit must use the host commit adapter');
  assert.ok(mindMapNode.includes('initialTitleText?: string;') && mindMapNode.includes('input.focus({ preventScroll: true });'), 'the active title editor must focus the native input');
  assert.ok(!mindMapNode.includes('onTitleEditDelete') && mindMapNode.includes('setTitleDraft(initialTitleText ?? nodeTitleRef.current)'), 'quick naming must retain first-character replacement without a task delete callback');
  assert.ok(mindMapNode.includes("event.key === 'Enter'") && mindMapNode.includes('commitTitleEdit();'), 'quick naming Enter must commit without creating a task');
  assert.ok(mindMapNode.includes("continueTitleEdit('child')"), 'quick naming Tab must continue with a child');
  assert.ok(mindMapNode.includes('event.nativeEvent.isComposing'), 'quick naming must not consume IME composition Enter');
  assert.ok(mindMapKeyboard.includes('if (state.isEditingText) return null;'), 'the quick naming input must retain native editing keys');
  assert.ok(mindMapView.includes('inlineTitleEdit && !isEditingText && isMindMapDeleteKey(event)'), 'active editing must protect the task even during focus transfer');
  assert.ok(mindMapView.includes('continueInlineTitleEdit'), 'mindmap host must commit the current title before continuing creation');
  assert.ok(mindMapView.includes("intent === 'child'"), 'mindmap host must route quick naming continuation intent');
  assert.ok(mindMapNode.includes("interactionBinding.dispatch('pointer.primary')"), 'mindmap single click must use the shared selection action');
  assert.ok(mindMapNode.includes("'task.select': () => isCoarsePointer ? onSelect(node.id) : onPointerPrimary(node.id)"), 'fine-pointer selection must delegate the mindmap quick-title difference to the host');
  assert.ok(mindMapView.includes('handleNodePointerPrimary'), 'mindmap host must own pointer-primary selection');
  assert.ok(!mindMapView.includes('MINDMAP_POINTER_QUICK_TITLE_DELAY_MS'), 'mindmap single click must not start a timer for title editing');
  assert.ok(mindMapView.includes('initialText: typing.text'), 'typing must start a title edit with the first character');
  assert.ok(mindMapView.includes('initialTitleText={inlineTitleEdit?.nodeId === node.id'), 'the title editor must use the selected task draft');
  assert.ok(mindMapNode.includes("interactionBinding.dispatch('pointer.double')"), 'mindmap double click must remain an explicit details entry');
  assert.ok(mindMapView.includes('onToggleExpanded={toggleNodeExpansion}'), 'mindmap host must retain the shared expansion command');
  assert.ok(mindMapGeometry.includes('const trunkX = (fromX + toX) / 2;'), 'mindmap bracket connector trunk must align with the relationship toggle midpoint');

  for (const file of [
    'src/components/BoardView.tsx',
    'src/components/Wbs/WbsListView.tsx',
    'src/components/GlobalContextMenu.tsx',
    'src/components/SharedTaskSidebar.tsx',
    'src/components/TaskWorkbenchPanel.tsx',
    'src/components/Wbs/taskDrag/taskDragCommit.ts',
  ]) {
    assert.ok(read(file).includes('prepareNewTaskNaming'), `${file} must retain the shared post-create naming entry`);
  }

  console.log(JSON.stringify({
    status: 'PASS',
    postCreate: 'mindmap -> XMind-like quick naming; other modules -> details title edit',
    mindmapPointerPrimary: 'click selects; typing starts quick naming',
    mindmapDoubleClick: 'open task details',
    mindmapKeyboardCreate: 'direct typing; Enter commits without creating; Tab child without exit',
  }, null, 2));
}
