import fs from 'node:fs';
import path from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const scenarios = new Map([
  ["027c-xmind-note-relationship-lines", check027cXmindNoteRelationshipLines],
  ["027d-mindmap-date-display-filter", check027dMindmapDateDisplayFilter],
  ["027e-xmind-note-relationship-line-ux-parity", check027eXmindNoteRelationshipLineUxParity],
  ["077-mindmap-relationship-redline-cleanup", check077MindmapRelationshipRedlineCleanup],
  ["078-mindmap-toolbar-cleanup", check078MindmapToolbarCleanup],
  ["079-mindmap-context-menu-create-relationship", check079MindmapContextMenuCreateRelationship],
  ["085-mindmap-relationship-direction-joysticks", check085MindmapRelationshipDirectionJoysticks],
]);
const scenario = scenarios.get(process.argv[2]);
if (!scenario) throw new Error("Expected one of: " + [...scenarios.keys()].join(", "));

const root = process.cwd();
await scenario();

async function check027cXmindNoteRelationshipLines() {
  const files = {
    mindMapView: 'src/components/MindMap/MindMapView.tsx',
    mindMapNode: 'src/components/MindMap/MindMapNode.tsx',
    browserVerifier: 'scripts/verify-dev-027c-xmind-note-relationship-lines-browser.pw.js',
    packageJson: 'package.json',
  };

  const read = file => readFileSync(resolve(file), 'utf8');
  const results = [];
  const assert = (name, ok, details = undefined) => results.push({ name, ok, details });

  for (const [label, file] of Object.entries(files)) {
    assert(`file exists:${label}`, existsSync(resolve(file)), file);
  }

  const mindMapView = read(files.mindMapView);
  const mindMapNode = read(files.mindMapNode);
  const browserVerifier = read(files.browserVerifier);
  const pkg = read(files.packageJson);

  const relationships = [mindMapView, ...[
    'mindMapGeometry.ts', 'mindMapRelationshipStorage.ts', 'MindMapRelationshipOverlay.tsx',
    'MindMapRelationshipInteractionLayer.tsx', 'MindMapToolbar.tsx', 'mindMapKeyboard.ts',
  ].map(name => read('src/components/MindMap/' + name))].join('\n');
  assert(
    'Note relationship is a mind-map-only local note model',
    relationships.includes('interface MindMapNoteRelationship') &&
      relationships.includes('projed.mindmap.noteRelationships') &&
      relationships.includes('loadNoteRelationships') &&
      relationships.includes('saveNoteRelationships') &&
      !relationships.includes('addDependency') &&
      !read('src/components/MindMap/mindMapRelationshipStorage.ts').includes('createDependencyId') &&
      !relationships.includes('fromSide') &&
      !relationships.includes('toSide'),
  );

  assert(
    'Endpoint loss is handled by pruning invalid note relationships',
    relationships.includes('validNodeIds.has(relationship.fromId)') &&
      relationships.includes('validNodeIds.has(relationship.toId)') &&
      relationships.includes('setNoteRelationships(prev => sanitizeNoteRelationshipsForBoard(boardId, prev, validNodeIds)'),
  );

  assert(
    'Xmind-like note-line UI is exposed with strict data hooks',
    relationships.includes('data-mindmap-note-relationship-tool') &&
      relationships.includes('data-mindmap-note-relationship-overlay') &&
      relationships.includes('data-mindmap-note-relationship-path') &&
      relationships.includes('data-mindmap-note-relationship-label') &&
      relationships.includes('data-mindmap-note-relationship-endpoint') &&
      relationships.includes('data-mindmap-note-relationship-line-click-target') &&
      relationships.includes('defaultRelationshipStyle') &&
      relationships.includes("strokeDasharray: '7 6'") &&
      relationships.includes("markerEnd={path.style.arrowEnd ? 'url(#mindmap-note-relationship-arrow)' : undefined}") &&
      relationships.includes('paintOrder="stroke"'),
  );

  assert(
    'Relationship creation, editing, selection, cancellation, and deletion are implemented',
    relationships.includes('createNoteRelationship') &&
      relationships.includes('openRelationshipLabelEdit') &&
      relationships.includes('removeSelectedRelationship') &&
      relationships.includes("event.key === 'Escape'") &&
      relationships.includes("event.key === 'Delete'") &&
      relationships.includes("event.key === 'Backspace'") &&
      relationships.includes('commitRelationshipLabelEdit') &&
      relationships.includes('data-mindmap-note-relationship-label-input'),
  );

  assert(
    'Node focus does not double-trigger relation creation mode',
    mindMapNode.includes('isRelationshipModeActive') &&
      mindMapNode.includes('if (!isRelationshipModeActive) onSelect(node.id);') &&
      mindMapView.includes('isRelationshipModeActive={relationshipToolActive}'),
  );

  assert(
    'Package exposes DEV-027C verifiers',
    pkg.includes('"verify:dev-027c-xmind-note-relationship-lines"') &&
      pkg.includes('"verify:dev-027c-xmind-note-relationship-lines-browser"'),
  );

  assert(
    'Browser verifier covers create, label, edit, delete, and endpoint pruning',
    browserVerifier.includes('note relationship should render a dashed Xmind-like path') &&
      browserVerifier.includes('note relationship label should render the typed text') &&
      browserVerifier.includes('double-clicking note relationship should edit label') &&
      browserVerifier.includes('Delete should remove the selected note relationship') &&
      browserVerifier.includes('archiving an endpoint should prune incomplete note relationships'),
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

  if (failed.length > 0) {
    process.exit(1);
  }
}

async function check027dMindmapDateDisplayFilter() {
  const files = {
    mindMapView: 'src/components/MindMap/MindMapView.tsx',
    mindMapTree: 'src/components/MindMap/mindMapTree.ts',
    mindMapNode: 'src/components/MindMap/MindMapNode.tsx',
    browserVerifier: 'scripts/verify-dev-027d-mindmap-date-display-filter-browser.pw.js',
    packageJson: 'package.json',
  };

  const read = file => readFileSync(resolve(file), 'utf8');
  const results = [];
  const assert = (name, ok, details = undefined) => results.push({ name, ok, details });

  for (const [label, file] of Object.entries(files)) {
    assert(`file exists:${label}`, existsSync(resolve(file)), file);
  }

  const mindMapView = read(files.mindMapView);
  const mindMapTree = read(files.mindMapTree);
  const mindMapNode = read(files.mindMapNode);
  const browserVerifier = read(files.browserVerifier);
  const pkg = read(files.packageJson);

  assert(
    'MindMapView reads the shared board task filter state',
    mindMapView.includes("import { selectTaskFilterResultError, useTaskFilterStore } from '../../store/useTaskFilterStore';") &&
      mindMapView.includes('useTaskFilterStore(state => state.filters)') &&
      mindMapView.includes('showStartDate = useBoardStore') &&
      mindMapView.includes('projectTaskFilterResults') &&
      mindMapView.includes('filterProjection.visibleTaskIds'),
  );

  assert(
    'MindMap root and child traversal use canonical projection visible IDs',
    mindMapTree.includes('visible: ReadonlySet<string>') &&
      mindMapTree.includes('!visible.has(node.id) || seen.has(node.id)') &&
      !mindMapTree.includes('matchesTaskFilters'),
  );

  assert(
    'MindMapNode reuses shared Kanban date and status presentation',
    mindMapNode.includes("import { TaskDateBadge } from '../Wbs/TaskDateBadge';") &&
      mindMapNode.includes("import { taskStatusTitleClass } from '../ui/taskStatusStyles';") &&
      mindMapNode.includes('showStartDate: boolean') &&
      mindMapNode.includes('const hasVisibleDates = (showStartDate && node.startDate) || node.endDate;') &&
      mindMapNode.includes('taskStatusTitleClass[node.status]') &&
      mindMapNode.includes('<TaskDateBadge') &&
      mindMapNode.includes('surface="checklist"') &&
      mindMapNode.includes('startLocked={dateLockStatus.startLocked}') &&
      mindMapNode.includes('endLocked={dateLockStatus.endLocked}') &&
      !mindMapNode.includes('border-amber-200 bg-amber-50') &&
      mindMapNode.includes('data-mindmap-node-dates') &&
      mindMapNode.includes('data-start-date={showStartDate ? node.startDate ||') &&
      mindMapNode.includes('data-end-date={node.endDate ||'),
  );

  assert(
    'MindMapView passes start-date visibility into every recursive node',
    mindMapView.includes('showStartDate={showStartDate}') &&
      mindMapView.includes('dateLockStatus={getNodeLockStatus(node.canonicalTaskId || node.id, dependencies)}') &&
      mindMapView.includes('const showStartDate = useBoardStore') &&
      mindMapView.includes('renderChild={renderNode}'),
  );

  assert(
    'Package exposes DEV-027D verifiers',
    pkg.includes('"verify:dev-027d-mindmap-date-display-filter"') &&
      pkg.includes('"verify:dev-027d-mindmap-date-display-filter-browser"'),
  );

  assert(
    'Browser verifier covers shared date/status visuals, start date toggle, and task filters',
    browserVerifier.includes('date badge should expose start and end date metadata') &&
      browserVerifier.includes('Mind Map should render the shared Kanban date badge') &&
      browserVerifier.includes('task titles should reuse shared status colors') &&
      browserVerifier.includes('showStartDate=false should hide the start date') &&
      browserVerifier.includes('dueWithinDays=7 should keep near due node visible') &&
      browserVerifier.includes('status filter should hide todo and keep completed') &&
      browserVerifier.includes('assignee filter should hide nodes assigned to other people') &&
      browserVerifier.includes('date badge should stay inside the branch node bounds') &&
      browserVerifier.includes('shared date badge should remain contained without page overflow at 768px'),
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

  if (failed.length > 0) {
    process.exit(1);
  }
}

async function check027eXmindNoteRelationshipLineUxParity() {
  const files = {
    mindMapView: 'src/components/MindMap/MindMapView.tsx',
    mindMapNode: 'src/components/MindMap/MindMapNode.tsx',
    mindMapGeometry: 'src/components/MindMap/mindMapGeometry.ts',
    relationshipOverlay: 'src/components/MindMap/MindMapRelationshipOverlay.tsx',
    relationshipInteraction: 'src/components/MindMap/MindMapRelationshipInteractionLayer.tsx',
    relationshipStyleLayer: 'src/components/MindMap/MindMapRelationshipStyleLayer.tsx',
    relationshipStyleDrawer: 'src/components/MindMap/MindMapRelationshipStyleDrawer.tsx',
    mindMapToolbar: 'src/components/MindMap/MindMapToolbar.tsx',
    browserVerifier: 'scripts/verify-dev-027e-xmind-note-relationship-line-ux-parity-browser.pw.js',
    spec: 'ai-doc/specs/SPEC-027E-xmind-note-relationship-line-ux-parity.md',
    qa: 'ai-doc/qa/QA-DEV-027E-xmind-note-relationship-line-ux-parity.md',
    packageJson: 'package.json',
  };

  const read = file => readFileSync(resolve(file), 'utf8');
  const results = [];
  const assert = (name, ok, details = undefined) => results.push({ name, ok, details });

  for (const [label, file] of Object.entries(files)) {
    assert(`file exists:${label}`, existsSync(resolve(file)), file);
  }

  const mindMapView = read(files.mindMapView);
  const mindMapNode = read(files.mindMapNode);
  const mindMapGeometry = read(files.mindMapGeometry);
  const relationshipOverlay = read(files.relationshipOverlay);
  const relationshipInteraction = read(files.relationshipInteraction);
  const relationshipStyleLayer = read(files.relationshipStyleLayer);
  const relationshipStyleDrawer = read(files.relationshipStyleDrawer);
  const mindMapToolbar = read(files.mindMapToolbar);
  const relationshipUi = [
    mindMapView,
    relationshipOverlay,
    relationshipInteraction,
    relationshipStyleLayer,
    relationshipStyleDrawer,
    mindMapToolbar,
  ].join('\n');
  const browserVerifier = read(files.browserVerifier);
  const spec = read(files.spec);
  const qa = read(files.qa);
  const pkg = read(files.packageJson);
  const inlineFunction = mindMapView.slice(
    mindMapView.indexOf('const createNoteRelationshipInline'),
    mindMapView.indexOf('const handleNodeSelect'),
  );

  assert(
    'Relationship data model supports note-only style and geometry without dependency semantics',
    mindMapGeometry.includes('export interface MindMapRelationshipStyle') &&
      mindMapGeometry.includes('export interface MindMapRelationshipGeometry') &&
      mindMapGeometry.includes('fromAnchor?: MindMapRelationshipAnchor') &&
      mindMapGeometry.includes('toAnchor?: MindMapRelationshipAnchor') &&
      mindMapGeometry.includes('controlPoints?: MindMapRelationshipPoint[]') &&
      !mindMapView.includes('addDependency') &&
      !read('src/components/MindMap/mindMapRelationshipStorage.ts').includes('createDependencyId'),
  );

  assert(
    'Creation main flow uses inline label editing instead of a modal prompt',
    mindMapView.includes('createNoteRelationshipInline') &&
      inlineFunction.includes('openRelationshipLabelEdit(relationship.id, relationship.label)') &&
      !inlineFunction.includes('showPrompt') &&
      relationshipInteraction.includes('data-mindmap-note-relationship-label-input'),
  );

  assert(
    'Line body, label, keyboard deletion, Escape, and Space edit are selectable object interactions',
      relationshipOverlay.includes('data-mindmap-note-relationship-hitbox') &&
      relationshipInteraction.includes('data-mindmap-note-relationship-click-target') &&
      relationshipInteraction.includes('hoveredRelationshipId') &&
      relationshipInteraction.includes('hoverRelationship(path.id)') &&
      relationshipInteraction.includes("data-hovered={hoveredRelationshipId === path.id ? 'true' : 'false'}") &&
      relationshipInteraction.includes('getRelationshipCurveHitSegments') &&
      relationshipInteraction.includes('data-mindmap-note-relationship-curve-click-target') &&
      relationshipUi.includes('startRelationshipLabelEdit') &&
      mindMapView.includes('handleRelationshipHotkey') &&
      mindMapView.includes('isMindMapRelationshipLabelEditKey(event)') &&
      mindMapView.includes('isMindMapDeleteKey(event)') &&
      relationshipInteraction.includes("event.key === 'Escape'"),
  );

  assert(
    'Creation preview follows cursor with an Xmind-like dashed arrow before endpoint selection',
    mindMapGeometry.includes('export interface MindMapRelationshipDraftPreview') &&
      mindMapGeometry.includes('export const makeRelationshipDraftPreview') &&
      mindMapView.includes('updateRelationshipDraftPreview') &&
      relationshipOverlay.includes('data-mindmap-note-relationship-draft-preview') &&
      relationshipOverlay.includes('data-mindmap-note-relationship-draft-preview-path') &&
      relationshipOverlay.includes('markerEnd="url(#mindmap-note-relationship-draft-arrow)"') &&
      relationshipOverlay.includes('strokeDasharray="6 5"'),
  );

  assert(
    'Relationship label is rendered directly on the line instead of offset beside it',
    mindMapGeometry.includes('const labelX = (c1X + c2X) / 2;') &&
      relationshipOverlay.includes('textAnchor="middle"'),
  );

  assert(
    'Selected relationships keep endpoints and restore XMind-like direction controls without the extra center guide',
      mindMapView.includes('startRelationshipPointerDrag') &&
      mindMapView.includes("handle: RelationshipPointerDragState['handle']") &&
      mindMapView.includes('const handle = relationshipPointerDrag.handle;') &&
      relationshipInteraction.includes('data-mindmap-note-relationship-endpoint="from"') &&
      relationshipInteraction.includes('data-mindmap-note-relationship-endpoint="to"') &&
      relationshipInteraction.includes('rounded-full border-2 border-sky-500') &&
      relationshipOverlay.includes('data-mindmap-note-relationship-direction-arm="from"') &&
      relationshipOverlay.includes('data-mindmap-note-relationship-direction-arm="to"') &&
      relationshipInteraction.includes('data-mindmap-note-relationship-direction-joystick="from"') &&
      relationshipInteraction.includes('data-mindmap-note-relationship-direction-joystick="to"') &&
      !relationshipOverlay.includes('data-mindmap-note-relationship-control-guide') &&
      !relationshipOverlay.includes('data-mindmap-note-relationship-control-arm=') &&
      !relationshipOverlay.includes('data-mindmap-note-relationship-svg-control-point=') &&
      !relationshipInteraction.includes('data-mindmap-note-relationship-control-point=') &&
      !relationshipInteraction.includes('data-mindmap-note-relationship-screen-control-arm=') &&
      !relationshipInteraction.includes('data-mindmap-note-relationship-screen-control-point='),
  );

  assert(
    'Legacy or stale screen-space relationship control points are ignored before rendering',
    mindMapGeometry.includes('isReasonableRelationshipControlPoint') &&
      mindMapGeometry.includes('canUseStoredControls') &&
      mindMapGeometry.includes('endpointDistance * 1.4 + 120') &&
      browserVerifier.includes('legacy screen-space relationship control points should be ignored instead of exploding the line') &&
      browserVerifier.includes('legacy screen-space relationship control points should stay stable near 43% zoom') &&
      browserVerifier.includes('stale control point regression should run near the user-reported 43% zoom level'),
  );

  assert(
    'Relationship style panel exposes color, width, dash, arrows, label size, and reset',
    relationshipStyleLayer.includes('relationshipColorOptions') &&
      relationshipStyleLayer.includes('relationshipWidthOptions') &&
      relationshipStyleLayer.includes('relationshipDashOptions') &&
      relationshipStyleDrawer.includes('data-mindmap-note-relationship-style-panel') &&
      relationshipStyleDrawer.includes('data-mindmap-note-relationship-style-drawer="true"') &&
      relationshipStyleDrawer.includes('right-0 top-[88px]') &&
      relationshipStyleDrawer.includes('data-mindmap-note-relationship-style-color') &&
      relationshipStyleDrawer.includes('data-mindmap-note-relationship-style-width') &&
      relationshipStyleDrawer.includes('data-mindmap-note-relationship-style-dash') &&
      relationshipStyleDrawer.includes('data-mindmap-note-relationship-style-arrow') &&
      relationshipStyleDrawer.includes('data-mindmap-note-relationship-style-label-size') &&
      relationshipStyleDrawer.includes('data-mindmap-note-relationship-style-reset'),
  );

  assert(
    'Toolbar and shortcut start relationship creation while right-click preserves the shared task menu',
    mindMapView.includes("action.type === 'toggle-relationship-tool'") &&
      mindMapView.includes('toggleRelationshipTool()') &&
      mindMapToolbar.includes('onToggleRelationshipTool') &&
      mindMapNode.includes('onContextMenu') &&
      mindMapView.includes('onOpenContextMenu={handleNodeContextMenu}') &&
      mindMapToolbar.includes('data-source-node-id={relationshipDraftFromId}'),
  );

  assert(
    'DEV-027E documentation and QA plan describe strict Xmind-like parity gates',
    spec.includes('inline edit') &&
      spec.includes('endpoint') &&
      spec.includes('control point') &&
      spec.includes('樣式') &&
      qa.includes('QA-027E-001') &&
      qa.includes('QA-027E-020'),
  );

  assert(
    'Package exposes DEV-027E static and browser verification commands',
    pkg.includes('"verify:dev-027e-xmind-note-relationship-line-ux-parity"') &&
      pkg.includes('"verify:dev-027e-xmind-note-relationship-line-ux-parity-browser"'),
  );

  assert(
    'Browser verifier covers inline edit, selection, style, endpoint, redline cleanup, reconnect, shortcut, right-click, and zoom',
    browserVerifier.includes('inline relationship editor should open without a prompt') &&
      browserVerifier.includes('draft relationship preview should follow the cursor in the map-local zoom layer before selecting endpoint') &&
      browserVerifier.includes('data-mindmap-note-relationship-draft-coordinate-space') &&
      browserVerifier.includes('hovering the line body should highlight the relationship') &&
      browserVerifier.includes('clicking the line body should select the relationship') &&
      browserVerifier.includes('relationship style panel should be visible') &&
      browserVerifier.includes('relationship style controls should render as a right drawer instead of a floating popover') &&
      browserVerifier.includes('selected relationship should omit the extra center guide and legacy duplicate controls') &&
      browserVerifier.includes('selected relationship should restore two XMind-like direction controls') &&
      browserVerifier.includes('editing a relationship label should retain the two direction joysticks') &&
      browserVerifier.includes('dragging endpoint to another task should reconnect the note relationship') &&
      browserVerifier.includes('Ctrl+Shift+R should start note relationship mode') &&
      browserVerifier.includes('right-clicking a task should open the task menu and should not start note relationship mode') &&
      browserVerifier.includes('legacy screen-space relationship control points should stay stable near 43% zoom') &&
      browserVerifier.includes('relationship geometry should remain finite after zoom') &&
      browserVerifier.includes('zooming should not recompute or rewrite relationship path geometry or local interaction coordinates'),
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

  if (failed.length > 0) {
    process.exit(1);
  }
}

async function check077MindmapRelationshipRedlineCleanup() {
  const read = (relativePath) => fs.readFileSync(path.join(root, relativePath), 'utf8');

  const overlay = read('src/components/MindMap/MindMapRelationshipOverlay.tsx');
  const interaction = read('src/components/MindMap/MindMapRelationshipInteractionLayer.tsx');
  const view = read('src/components/MindMap/MindMapView.tsx');

  const results = [
    {
      id: 'REL-077-001',
      label: 'relationship overlay keeps the selected endpoint circles',
      ok: overlay.includes('data-mindmap-note-relationship-svg-endpoint="from"') &&
        overlay.includes('data-mindmap-note-relationship-svg-endpoint="to"'),
    },
    {
      id: 'REL-077-002',
      label: 'relationship overlay removes only the extra center guide and restores the two direction arms',
      ok: !overlay.includes('data-mindmap-note-relationship-control-guide') &&
        !overlay.includes('data-mindmap-note-relationship-control-arm=') &&
        !overlay.includes('data-mindmap-note-relationship-svg-control-point=') &&
        overlay.includes('data-mindmap-note-relationship-direction-arm="from"') &&
        overlay.includes('data-mindmap-note-relationship-direction-arm="to"'),
    },
    {
      id: 'REL-077-003',
      label: 'relationship interaction layer keeps endpoint drag affordances',
      ok: interaction.includes('data-mindmap-note-relationship-endpoint="from"') &&
        interaction.includes('data-mindmap-note-relationship-endpoint="to"'),
    },
    {
      id: 'REL-077-004',
      label: 'relationship interaction layer restores two direction joysticks without legacy duplicate controls',
      ok: !interaction.includes('data-mindmap-note-relationship-control-point') &&
        !interaction.includes('data-mindmap-note-relationship-screen-control-point') &&
        !interaction.includes('data-mindmap-note-relationship-screen-control-arm') &&
        !interaction.includes('data-mindmap-note-relationship-control-arm-overlay') &&
        interaction.includes('data-mindmap-note-relationship-direction-joystick="from"') &&
        interaction.includes('data-mindmap-note-relationship-direction-joystick="to"'),
    },
    {
      id: 'REL-077-005',
      label: 'relationship path and label interaction remain available',
      ok: interaction.includes('data-mindmap-note-relationship-click-target') &&
        interaction.includes('data-mindmap-note-relationship-line-click-target') &&
        interaction.includes('data-mindmap-note-relationship-curve-click-target') &&
        interaction.includes('data-mindmap-note-relationship-label-input'),
    },
    {
      id: 'REL-077-006',
      label: 'view no longer passes the removed control-arm visual adapter',
      ok: !view.includes('getLocalLineSegmentStyle={getLocalLineSegmentStyle}') &&
        !view.includes('getLocalLineSegmentStyle,\n'),
    },
  ];

  const failed = results.filter(result => !result.ok);
  console.log(JSON.stringify({
    ok: failed.length === 0,
    summary: { pass: results.length - failed.length, fail: failed.length },
    results,
  }, null, 2));

  if (failed.length > 0) process.exit(1);
}

async function check078MindmapToolbarCleanup() {
  const read = relativePath => fs.readFileSync(path.join(root, relativePath), 'utf8');

  const toolbar = read('src/components/MindMap/MindMapToolbar.tsx');
  const view = read('src/components/MindMap/MindMapView.tsx');
  const keyboard = read('src/components/MindMap/mindMapKeyboard.ts');
  const emptyState = read('src/components/MindMap/MindMapEmptyState.tsx');
  const toolbarInvocationStart = view.indexOf('<MindMapToolbar');
  const toolbarInvocationEnd = view.indexOf('/>', toolbarInvocationStart);
  const toolbarInvocation = view.slice(toolbarInvocationStart, toolbarInvocationEnd >= 0 ? toolbarInvocationEnd : undefined);

  const results = [
    {
      id: 'MINDMAP-078-001',
      label: 'mind map toolbar removes the create-task button and helper hint',
      ok: !toolbar.includes('data-mindmap-create-root') &&
        !toolbar.includes('新增任務') &&
        !toolbar.includes('Enter 新增同階，Tab 新增子任務，Delete 刪除'),
    },
    {
      id: 'MINDMAP-078-002',
      label: 'toolbar keeps relationship and zoom controls',
      ok: toolbar.includes('data-mindmap-note-relationship-tool') &&
        toolbar.includes('data-mindmap-zoom-controls') &&
        toolbar.includes('data-mindmap-zoom-out') &&
        toolbar.includes('data-mindmap-zoom-in') &&
        toolbar.includes('data-mindmap-zoom-reset') &&
        toolbar.includes('data-mindmap-zoom-fit'),
    },
    {
      id: 'MINDMAP-078-003',
      label: 'view no longer passes removed toolbar create-task props',
      ok: !toolbarInvocation.includes('onCreateRoot=') &&
        !toolbar.includes('canCreateTask') &&
        toolbarInvocation.includes('onZoomFit={fitToContent}'),
    },
    {
      id: 'MINDMAP-078-004',
      label: 'keyboard create and delete actions remain implemented',
      ok: keyboard.includes("event.key === 'Enter'") &&
        keyboard.includes("event.key === 'Tab'") &&
        keyboard.includes("event.key === 'Delete'") &&
        view.includes("action.type === 'create-sibling'") &&
        view.includes("action.type === 'create-child'") &&
        view.includes("action.type === 'archive-selected-node'"),
    },
    {
      id: 'MINDMAP-078-005',
      label: 'empty mind map keeps the first-task creation fallback',
      ok: emptyState.includes('data-mindmap-empty') &&
        emptyState.includes('新增第一個任務') &&
        emptyState.includes('onClick={onCreateRoot}'),
    },
  ];

  const failed = results.filter(result => !result.ok);
  console.log(JSON.stringify({
    ok: failed.length === 0,
    summary: { pass: results.length - failed.length, fail: failed.length },
    results,
  }, null, 2));

  if (failed.length > 0) process.exit(1);
}

async function check079MindmapContextMenuCreateRelationship() {
  const read = relativePath => fs.readFileSync(path.join(root, relativePath), 'utf8');

  const types = read('src/interactions/task/types.ts');
  const catalog = read('src/interactions/task/taskActionCatalog.ts');
  const profiles = read('src/interactions/task/profiles.ts');
  const menu = read('src/interactions/task/TaskActionMenu.tsx');
  const interactions = read('src/utils/taskInteractions.ts');
  const contextMenu = read('src/components/GlobalContextMenu.tsx');
  const mindMap = read('src/components/MindMap/MindMapView.tsx');

  const results = [
    {
      id: 'MINDMAP-079-001',
      label: 'task action contract includes 建立關聯線',
      ok: types.includes("'task.create-relationship'") &&
        catalog.includes("id: 'task.create-relationship'") &&
        catalog.includes("label: '建立關聯線'") &&
        catalog.includes("capability: 'edit'") &&
        catalog.includes("kind: 'transient'") &&
        catalog.includes("section: 'create'"),
    },
    {
      id: 'MINDMAP-079-002',
      label: 'only mindmap task menus expose the relationship action',
      ok: (profiles.includes("include: ['task.open-details', 'task.create-relationship']") ||
        profiles.includes("include: ['task.open-details', 'task.create-relationship', 'task.copy', 'task.cut', 'task.paste-after']")) &&
        profiles.includes("exclude: ['task.create-relationship']") &&
        profiles.includes("'task.dependency-start', 'task.dependency-end', 'task.create-relationship'"),
    },
    {
      id: 'MINDMAP-079-003',
      label: 'task action menu renders stable selector, label, icon and guidance title',
      ok: menu.includes("'task.create-relationship': <Link2") &&
        menu.includes("'task.create-relationship': '建立關聯線'") &&
        menu.includes("'task.create-relationship': '以目前任務為起點選擇目標'") &&
        menu.includes('data-task-action-id={actionId}'),
    },
    {
      id: 'MINDMAP-079-004',
      label: 'context menu dispatches a mindmap relationship-start event and preserves selection',
      ok: interactions.includes("START_MINDMAP_RELATIONSHIP_EVENT = 'start-mindmap-relationship'") &&
        interactions.includes('requestMindMapRelationshipStart') &&
        contextMenu.includes("case 'task.create-relationship'") &&
        contextMenu.includes('requestMindMapRelationshipStart(contextMenuState.nodeId)') &&
        contextMenu.includes('closeContextMenu({ preserveTaskSelection: true })'),
    },
    {
      id: 'MINDMAP-079-005',
      label: 'mindmap receives the event and enters existing endpoint-selection flow',
      ok: mindMap.includes('START_MINDMAP_RELATIONSHIP_EVENT') &&
        mindMap.includes('document.addEventListener(START_MINDMAP_RELATIONSHIP_EVENT') &&
        mindMap.includes('beginRelationshipDraftSelectionWithCleanup(taskId)') &&
        mindMap.includes('setRelationshipToolActive(true)'),
    },
    {
      id: 'MINDMAP-079-006',
      label: 'edit capability guard remains enforced',
      ok: contextMenu.includes('if (contextMenuState?.kind !== \'task\' || !canEditTask) return;') &&
        catalog.includes("capability: 'edit'") &&
        mindMap.includes('if (!canEditTask || !taskId || !nodes[taskId]) return;'),
    },
  ];

  const failed = results.filter(result => !result.ok);
  console.log(JSON.stringify({
    ok: failed.length === 0,
    summary: { pass: results.length - failed.length, fail: failed.length },
    results,
  }, null, 2));

  if (failed.length > 0) process.exit(1);
}

async function check085MindmapRelationshipDirectionJoysticks() {
  const read = relativePath => fs.readFileSync(path.join(root, relativePath), 'utf8');

  const overlay = read('src/components/MindMap/MindMapRelationshipOverlay.tsx');
  const interaction = read('src/components/MindMap/MindMapRelationshipInteractionLayer.tsx');
  const geometry = read('src/components/MindMap/mindMapGeometry.ts');
  const commands = read('src/components/MindMap/mindMapRelationshipCommands.ts');
  const view = read('src/components/MindMap/MindMapView.tsx');
  const overlayPaths = read('src/components/MindMap/mindMapOverlayPaths.ts');
  const spec = read('ai-doc/specs/SPEC-085-mindmap-relationship-direction-joysticks.md');
  const qa = read('ai-doc/qa/QA-DEV-085-mindmap-relationship-direction-joysticks.md');

  const results = [
    {
      id: 'REL-085-001',
      label: 'selected relationship renders exactly the two directional control arms without a center guide contract',
      ok: overlay.includes('data-mindmap-note-relationship-direction-arm="from"') &&
        overlay.includes('data-mindmap-note-relationship-direction-arm="to"') &&
        !overlay.includes('data-mindmap-note-relationship-control-guide'),
    },
    {
      id: 'REL-085-002',
      label: 'interaction layer exposes two accessible direction joystick handles',
      ok: interaction.includes('data-mindmap-note-relationship-direction-joystick="from"') &&
        interaction.includes('data-mindmap-note-relationship-direction-joystick="to"') &&
        interaction.includes('aria-label="調整關聯線起點方向"') &&
        interaction.includes('aria-label="調整關聯線終點方向"'),
    },
    {
      id: 'REL-085-003',
      label: 'joystick hit targets stay screen-sized and dispatch the existing two control handles',
      ok: interaction.includes("hitHeight(28)") &&
        interaction.includes("startRelationshipPointerDrag(event, path.id, 'control-1')") &&
        interaction.includes("startRelationshipPointerDrag(event, path.id, 'control-2')") &&
        interaction.includes("data-mindmap-note-relationship-coordinate-space=\"map-local\""),
    },
    {
      id: 'REL-085-004',
      label: 'pure command accepts a complete fallback pair so first drag preserves the opposite control point',
      ok: commands.includes('fallbackControlPoints?: readonly [MindMapRelationshipPoint, MindMapRelationshipPoint]') &&
        commands.includes('options?.fallbackControlPoints') &&
        commands.includes("handle === 'control-1' ? point : current[0]") &&
        commands.includes("handle === 'control-2' ? point : current[1]"),
    },
    {
      id: 'REL-085-005',
      label: 'view snapshots both rendered control points at pointer-down and passes them into the pure update command',
      ok: view.includes('fallbackControlPoints: readonly [MindMapRelationshipPoint, MindMapRelationshipPoint]') &&
        view.includes('const relationshipPath = relationshipPaths.find(path => path.id === relationshipId);') &&
        view.includes('fallbackControlPoints: [') &&
        view.includes('fallbackControlPoints: relationshipPointerDrag.fallbackControlPoints'),
    },
    {
      id: 'REL-085-006',
      label: 'primary pointer guard and drag rollback snapshot remain enforced',
      ok: view.includes('if (!isPrimaryPointerActivation(event)) return;') &&
        view.includes('initialRelationship: cloneMindMapRelationship(initialRelationship)') &&
        view.includes('const initialRelationship = relationshipPointerDrag.initialRelationship;'),
    },
    {
      id: 'REL-085-007',
      label: 'authoritative spec and QA cover XMind parity, zoom, persistence, noise, visible errors and pointer isolation',
      ok: spec.includes('https://xmind.com/user-guide/relationship-new') &&
        spec.includes('AC-085-010') &&
        spec.includes('Compatible correction') &&
        spec.includes('多畫的一條線') &&
        qa.includes('FMEA') &&
        qa.includes('Visible Error Hard Gate') &&
        qa.includes('middle／right') &&
        qa.includes('reload'),
    },
    {
      id: 'REL-085-008',
      label: 'relationship body exposes a 44px screen-stable curved hit window without changing the visible stroke',
      ok: interaction.includes('const RELATIONSHIP_LINE_HIT_WINDOW_PX = 44;') &&
        interaction.includes('hitHeight(RELATIONSHIP_LINE_HIT_WINDOW_PX)') &&
        interaction.includes('data-mindmap-note-relationship-hit-window-screen-px={RELATIONSHIP_LINE_HIT_WINDOW_PX}') &&
        interaction.includes('data-mindmap-note-relationship-hit-window-alignment="centerline"') &&
        interaction.includes('data-mindmap-note-relationship-curve-click-target') &&
        interaction.includes('const centerSegment = curveSegments[Math.floor(curveSegments.length / 2)]') &&
        !interaction.includes('z-[44] -translate-x-1/2 -translate-y-1/2') &&
        !interaction.includes('z-[42] -translate-x-1/2 -translate-y-1/2') &&
        !interaction.includes('selectRelationshipFromEvent') &&
        geometry.includes('const midpointT = (sampleTs[index] + sampleTs[index + 1]) / 2;') &&
        geometry.includes('const midpoint = getCubicPoint(p0, p1, p2, p3, midpointT);') &&
        geometry.includes('const tangent = getCubicTangent(p0, p1, p2, p3, midpointT);') &&
        spec.includes('44 CSS px') &&
        spec.includes('中心線必須與可見關聯線重合') &&
        qa.includes('QA-085-B09') &&
        qa.includes('18px'),
    },
    {
      id: 'REL-085-009',
      label: 'both relationship endpoints independently use their node branch outer edge while preserving vertical anchors',
      ok: geometry.includes("const fromX = fromDirection === 'right' ? fromRect.right : fromRect.left;") &&
        geometry.includes("const toX = toDirection === 'right' ? toRect.right : toRect.left;") &&
        geometry.includes("fromDirection === 'right' ? fromX + curveOffset : fromX - curveOffset") &&
        geometry.includes("toDirection === 'right' ? toX + curveOffset : toX - curveOffset") &&
        geometry.includes('fromRect.top + fromRect.height * clampRatio(fromAnchor.yRatio)') &&
        geometry.includes('toRect.top + toRect.height * clampRatio(toAnchor.yRatio)') &&
        overlayPaths.includes('getNodeSide(relationship.fromId)') &&
        overlayPaths.includes('getNodeSide(relationship.toId)') &&
        view.includes('getNodeSide(fromId)') &&
        spec.includes('AC-085-012') &&
        qa.includes('QA-085-B10'),
    },
  ];

  const failed = results.filter(result => !result.ok);
  console.log(JSON.stringify({
    ok: failed.length === 0,
    summary: { pass: results.length - failed.length, fail: failed.length },
    results,
  }, null, 2));

  if (failed.length > 0) process.exit(1);
}
