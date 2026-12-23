import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Each npm command runs one scenario in its own process.
const scenarios = new Map([
  ["027c-xmind-note-relationship-lines", check027cXmindNoteRelationshipLines],
  ["027d-mindmap-date-display-filter", check027dMindmapDateDisplayFilter],
  ["027e-xmind-note-relationship-line-ux-parity", check027eXmindNoteRelationshipLineUxParity],
]);
const scenario = scenarios.get(process.argv[2]);
if (!scenario) throw new Error("Expected one of: " + [...scenarios.keys()].join(", "));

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

  assert(
    'Note relationship is a mind-map-only local note model',
    mindMapView.includes('interface MindMapNoteRelationship') &&
      mindMapView.includes('projed.mindmap.noteRelationships') &&
      mindMapView.includes('loadNoteRelationships') &&
      mindMapView.includes('saveNoteRelationships') &&
      !mindMapView.includes('addDependency') &&
      !mindMapView.includes('createDependencyId') &&
      !mindMapView.includes('fromSide') &&
      !mindMapView.includes('toSide'),
  );

  assert(
    'Endpoint loss is handled by pruning invalid note relationships',
    mindMapView.includes('validNodeIds.has(relationship.fromId)') &&
      mindMapView.includes('validNodeIds.has(relationship.toId)') &&
      mindMapView.includes('setNoteRelationships(prev => prev.filter'),
  );

  assert(
    'Xmind-like note-line UI is exposed with strict data hooks',
    mindMapView.includes('data-mindmap-note-relationship-tool') &&
      mindMapView.includes('data-mindmap-note-relationship-overlay') &&
      mindMapView.includes('data-mindmap-note-relationship-path') &&
      mindMapView.includes('data-mindmap-note-relationship-label') &&
      mindMapView.includes('data-mindmap-note-relationship-endpoint') &&
      mindMapView.includes('data-mindmap-note-relationship-line-click-target') &&
      mindMapView.includes('defaultRelationshipStyle') &&
      mindMapView.includes("strokeDasharray: '7 6'") &&
      mindMapView.includes("markerEnd={path.style.arrowEnd ? 'url(#mindmap-note-relationship-arrow)' : undefined}") &&
      mindMapView.includes('paintOrder="stroke"'),
  );

  assert(
    'Relationship creation, editing, selection, cancellation, and deletion are implemented',
    mindMapView.includes('createNoteRelationship') &&
      mindMapView.includes('editRelationshipLabel') &&
      mindMapView.includes('removeSelectedRelationship') &&
      mindMapView.includes("event.key === 'Escape'") &&
      mindMapView.includes("event.key === 'Delete'") &&
      mindMapView.includes("event.key === 'Backspace'") &&
      mindMapView.includes('showPrompt') &&
      mindMapView.includes('請輸入關聯線文字'),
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
    mindMapView.includes("import { useTaskFilterStore } from '../../store/useTaskFilterStore';") &&
      mindMapView.includes('useTaskFilterStore(state => state.filters)') &&
      mindMapView.includes('showStartDate = useBoardStore') &&
      mindMapView.includes('projectTaskFilterResults') &&
      mindMapView.includes('filterProjection.visibleTaskIds'),
  );

  assert(
    'MindMap root and child traversal use canonical projection visible IDs',
    mindMapTree.includes('visibleTaskIds: ReadonlySet<string>') &&
      mindMapTree.includes('visibleTaskIds.has(node.id)') &&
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
      !mindMapView.includes('createDependencyId'),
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
      mindMapView.includes("kind: 'task'") &&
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
