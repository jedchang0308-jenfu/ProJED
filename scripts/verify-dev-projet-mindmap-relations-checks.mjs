import fs from 'node:fs';
import path from 'node:path';

// Each npm command runs one scenario in its own process.
const scenarios = new Map([
  ["077-mindmap-relationship-redline-cleanup", check077MindmapRelationshipRedlineCleanup],
  ["078-mindmap-toolbar-cleanup", check078MindmapToolbarCleanup],
  ["079-mindmap-context-menu-create-relationship", check079MindmapContextMenuCreateRelationship],
  ["085-mindmap-relationship-direction-joysticks", check085MindmapRelationshipDirectionJoysticks],
]);
const scenario = scenarios.get(process.argv[2]);
if (!scenario) throw new Error("Expected one of: " + [...scenarios.keys()].join(", "));

const root = process.cwd();
await scenario();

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
