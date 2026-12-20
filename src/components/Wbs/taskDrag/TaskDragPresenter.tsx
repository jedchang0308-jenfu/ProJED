import React from 'react';
import { KanbanInsertionMarker } from '../KanbanInsertionMarker';
import type { TaskDragSessionState } from './taskDragTypes';
import { MOBILE_PREVIEW_FINGER_CLEARANCE_PX } from './taskDragTargetAdapter';
import { taskDragSourceKindToSurfaceKind } from './taskDropIntent';
import { TaskOriginTitleField } from './TaskOriginTitleField';
import { TaskChildDropPreview } from './TaskChildDropPreview';
import {
  resolvePointerUpperRightOverlayPosition,
  TASK_DRAG_OVERLAY_SCALE,
  TASK_DRAG_OVERLAY_POINTER_GAP_PX,
} from './taskDragOverlayPosition';

const MOBILE_PREVIEW_WIDTH_PX = 240;
const MOBILE_PREVIEW_HEIGHT_PX = 40;
const MOBILE_PREVIEW_SAFE_TOP_PX = 48;
const MOBILE_PREVIEW_SAFE_BOTTOM_PX = 8;
const MOBILE_CHILD_PREVIEW_FINGER_CLEARANCE_PX = 16;
interface TaskDragPresenterProps {
  state: TaskDragSessionState | null;
  overlayBaseZIndex?: number;
}

export const TaskDragPresenter: React.FC<TaskDragPresenterProps> = ({
  state,
  overlayBaseZIndex = 80,
}) => {
  if (!state) return null;
  if (!state.hasMoved) return <span hidden data-touch-menu-held="true" />;

  const viewportWidth = typeof window === 'undefined' ? 390 : window.innerWidth;
  const viewportHeight = typeof window === 'undefined' ? 844 : window.innerHeight;
  const previewWidth = Math.min(MOBILE_PREVIEW_WIDTH_PX, Math.max(0, viewportWidth - 16));
  const previewVisualWidth = previewWidth * TASK_DRAG_OVERLAY_SCALE;
  const previewVisualHeight = MOBILE_PREVIEW_HEIGHT_PX * TASK_DRAG_OVERLAY_SCALE;
  const previewHorizontalPosition = resolvePointerUpperRightOverlayPosition({
    pointer: { x: state.pointerX, y: state.pointerY },
    overlay: { width: previewVisualWidth, height: previewVisualHeight },
    viewport: { left: 0, top: 0, width: viewportWidth, height: viewportHeight },
  });
  const previewMaxTop = Math.max(
    MOBILE_PREVIEW_SAFE_TOP_PX,
    viewportHeight - previewVisualHeight - MOBILE_PREVIEW_SAFE_BOTTOM_PX,
  );
  const previewFingerClearance = state.childIntentPhase === 'none'
    ? MOBILE_PREVIEW_FINGER_CLEARANCE_PX
    : MOBILE_CHILD_PREVIEW_FINGER_CLEARANCE_PX;
  const fingerPreviewTop = state.pointerY
    - previewFingerClearance
    - previewVisualHeight;
  const previewTop = Math.min(
    previewMaxTop,
    Math.max(MOBILE_PREVIEW_SAFE_TOP_PX, fingerPreviewTop),
  );
  const sourceSurfaceKind = taskDragSourceKindToSurfaceKind(state.source.kind);

  return (
    <>
      {state.phase === 'dragging' ? (
        <div
          className="pointer-events-none fixed flex h-10 w-[240px] max-w-[calc(100vw-1rem)] items-center rounded-md border border-primary/25 bg-white px-3 text-sm font-semibold text-slate-800 shadow-xl ring-2 ring-primary/15"
          style={{
            left: previewHorizontalPosition.left,
            top: previewTop,
            transform: `scale(${TASK_DRAG_OVERLAY_SCALE})`,
            transformOrigin: 'top left',
            zIndex: overlayBaseZIndex,
          }}
          data-mobile-drag-preview="true"
          data-task-id={state.nodeId}
          data-task-drag-session-id={state.sessionId}
          data-mobile-preview-anchor="finger"
          data-mobile-preview-placement="upper-right"
          data-mobile-preview-edge-placement={previewHorizontalPosition.placement}
          data-mobile-preview-pointer-gap={TASK_DRAG_OVERLAY_POINTER_GAP_PX}
          data-mobile-preview-finger-clearance={previewFingerClearance}
          data-mobile-preview-scale={TASK_DRAG_OVERLAY_SCALE}
        >
          <div className="truncate">{state.title || '未命名任務'}</div>
        </div>
      ) : null}

      {state.phase === 'dragging'
      && state.childIntentPhase !== 'none'
      && state.childTargetId
      && state.childTargetTitle
      && state.childPreviewRect ? (
        <TaskChildDropPreview
          phase={state.childIntentPhase}
          sourceTitle={state.title || '未命名任務'}
          targetNodeId={state.childTargetId}
          targetTitle={state.childTargetTitle}
          previewRect={state.childPreviewRect}
          inputMode="touch"
          isOrigin={state.childDropIsOrigin}
          originFieldRect={state.sourceOriginFieldRect}
          sourceSurfaceKind={sourceSurfaceKind || 'checklist-row'}
        />
      ) : null}

      {state.phase === 'dragging'
      && state.childIntentPhase !== 'armed'
      && state.originFieldRect
      && sourceSurfaceKind ? (
        <div
          className="pointer-events-none fixed"
          style={{
            left: state.originFieldRect.left,
            top: state.originFieldRect.top,
            width: state.originFieldRect.width,
            height: state.originFieldRect.height,
            zIndex: overlayBaseZIndex + 10,
          }}
          data-mobile-drop-origin="true"
          data-mobile-drop-noop="true"
          data-mobile-drop-target={state.nodeId}
          data-mobile-drop-surface-kind={sourceSurfaceKind}
          data-mobile-drop-feedback-layer="fixed-overlay"
        >
          <TaskOriginTitleField
            title={state.title || '未命名任務'}
            surfaceKind={sourceSurfaceKind}
            data-mobile-origin-field="true"
          />
        </div>
      ) : state.phase === 'dragging'
        && state.childIntentPhase !== 'armed'
        && state.dropIndicatorRect ? (
        <div
          className={`pointer-events-none fixed ${
            state.dropIndicatorAxis === 'vertical' ? '' : '-translate-y-1/2'
          }`}
          style={{
            left: state.dropIndicatorRect.left,
            top: state.dropIndicatorRect.top,
            width: state.dropIndicatorRect.width,
            height: state.dropIndicatorAxis === 'vertical'
              ? state.dropIndicatorRect.height
              : undefined,
            zIndex: overlayBaseZIndex + 10,
          }}
          data-mobile-drop-indicator="true"
          data-mobile-drop-axis={state.dropIndicatorAxis || 'horizontal'}
          data-mobile-drop-target={state.hoverTargetId || undefined}
          data-mobile-drop-target-kind={state.targetKind}
          data-mobile-drop-position={state.dropPosition || undefined}
          data-mobile-drop-surface-kind={state.targetSurfaceKind || undefined}
        >
          <KanbanInsertionMarker
            axis={state.dropIndicatorAxis || 'horizontal'}
            compact
            className="py-0"
          />
        </div>
      ) : null}

    </>
  );
};
