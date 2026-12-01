// @ts-nocheck
import React, { useState, useRef, useEffect } from 'react';
import { Link } from 'lucide-react';
import dayjs from 'dayjs';
import type { Dependency } from '../../types';
import { useWbsStore, type WbsBoardActions } from '../../store/useWbsStore';
import useBoardStore from '../../store/useBoardStore';
import { useBoardPermissions } from '../../hooks/useBoardPermissions';
import { useCoarsePointer } from '../../hooks/useCoarsePointer';
import { useTouchTapGuard } from '../../hooks/useTouchTapGuard';
import { getX, getDateFromX, GANTT_COLOR_MAP, BAR_HEIGHT } from './utils';
import { COMPACT_DIMENSIONS } from '../ui/compactTokens';
import { useTaskInteractionBinding } from '../../interactions/task/useTaskInteractionBinding';
import { isPrimaryPointerActivation } from '../../interactions/pointerActivation';

interface TaskItem {
    id: string;
    type: string; // pseudoType generated in GanttView mapping
    nodeType: string;
    level: number;
    status?: string | null;
    title: string;
    startDate?: string | null;
    endDate?: string | null;
    row: number;
}

interface GanttTaskBarProps {
    item: TaskItem;
    dependencyMarkers: ReturnType<WbsBoardActions['getDependencyMarkers']>;
    incomingDependencies: Dependency[];
    colWidth: number;
    mode: string;
    gridStart: dayjs.Dayjs;
    gridEnd: dayjs.Dayjs;
    activeBoard: any;
    activeWorkspaceId: string;
    setSimulatedDates: (dates: any) => void;
    simulatedDates: any;
    showDependencies: boolean;
    viewport: { scrollLeft: number; width: number };
    scrollAreaRef: React.RefObject<HTMLDivElement | null>;
    taskListRef: React.RefObject<HTMLDivElement | null>;
    onItemClick: (item: TaskItem) => void;
    rowHeight?: number;
}

const GanttTaskBar: React.FC<GanttTaskBarProps> = ({
    item, dependencyMarkers, incomingDependencies, colWidth, mode, gridStart, gridEnd, activeBoard, activeWorkspaceId,
    setSimulatedDates, simulatedDates, showDependencies, viewport, scrollAreaRef, taskListRef, onItemClick, rowHeight = BAR_HEIGHT
}) => {
    const updateNode = useWbsStore(s => s.updateNode);
    const selectedTaskId = useBoardStore(s => s.selectedTaskId);
    const { canEditTask, canMoveTask } = useBoardPermissions();
    const isCoarsePointer = useCoarsePointer();
    const touchTapGuard = useTouchTapGuard();
    const canEditSchedule = canEditTask && canMoveTask && !isCoarsePointer;

    // Refs are created before any hook reads them. Gantt bars are mounted on
    // mode entry, so reading this ref from the interaction binding before its
    // declaration throws a TDZ ReferenceError and tears down the whole view.
    const dragStateRef = useRef<any>(null);
    const rafIdRef = useRef<number | null>(null);

    const interactionBinding = useTaskInteractionBinding({
        taskId: item.id,
        title: item.title,
        surfaceId: 'gantt.task-bar',
        nodeRole: item.nodeType === 'group' || item.nodeType === 'milestone' ? item.nodeType : 'task',
        blockers: dragStateRef.current?.hasDragged ? ['drag-established'] : [],
    });

    // Hover state
    const [isHovered, setIsHovered] = useState(false);

    // Dragging State
    const [dragState, setDragState] = useState<any>(null);
    const [dragDates, setDragDates] = useState<{ start: string; end: string } | null>(null);
    const [dragDeltaX, setDragDeltaX] = useState(0);

    const isMilestone = false;
    let start = item.startDate;
    let end = item.endDate;

    if (simulatedDates && simulatedDates[item.id]) {
        start = simulatedDates[item.id].startDate;
        end = simulatedDates[item.id].endDate;
    }

    const hasNoDates = !start && !end;
    let isInfiniteFallback = false;

    if (hasNoDates) {
        // Find ancestor dates recursively or fallback to full grid
        const state = useWbsStore.getState();
        const parent = state.nodes[state.nodes[item.id]?.parentId || ''];
        
        if (parent && parent.startDate && parent.endDate) {
            start = parent.startDate;
            end = parent.endDate;
        } else {
            start = dayjs(gridStart).format('YYYY-MM-DD');
            end = dayjs(gridEnd).format('YYYY-MM-DD');
            isInfiniteFallback = true;
        }
    } else {
        if (!end) end = dayjs(start!).add(7, 'day').format('YYYY-MM-DD');
        if (!start) start = dayjs(end).subtract(3, 'day').format('YYYY-MM-DD');
    }

    const status = item.status || 'todo';
    const baseStyleClass = GANTT_COLOR_MAP[status]?.[item.type] || GANTT_COLOR_MAP.todo[item.type];
    
    // Position
    const x1 = getX(start, colWidth, mode, gridStart);
    const x2 = getX(dayjs(end).add(1, 'day'), colWidth, mode, gridStart);
    let width = Math.max(x2 - x1, 24);
    const barHeight = Math.min(COMPACT_DIMENSIONS.ganttBarHeight, Math.max(14, rowHeight - 7));

    const isDragging = dragState && dragState.item.id === item.id;
    const isRelated = isHovered;

    // Dependencies Logic
    // D3, M2 修復：統一使用 useWbsStore 的鎖定邏輯與標籤
    const getNodeLockStatus = useWbsStore((s) => s.getNodeLockStatus);
    const lockStatus = getNodeLockStatus(item.id, incomingDependencies);
    const isLeftLocked = lockStatus.startLocked || item.isDurationLocked;
    const isRightLocked = lockStatus.endLocked || item.isDurationLocked;
    const isMoveLocked = lockStatus.moveLocked;

    const handleDragStart = (e: React.MouseEvent, type: string) => {
        if (!isPrimaryPointerActivation(e)) return;
        e.stopPropagation();
        if (!canEditSchedule) return;

        const s = item.startDate || (isMilestone ? item.endDate : dayjs(item.endDate).subtract(3, 'day').format('YYYY-MM-DD'));
        const eDate = item.endDate || dayjs(s).add(3, 'day').format('YYYY-MM-DD');

        const initialDragState = {
            type, // 'move', 'left', 'right'
            item,
            startX: e.clientX,
            startY: e.clientY,
            originalStart: s,
            originalEnd: eDate,
            originalStartX: getX(s, colWidth, mode, gridStart),
            originalEndX: getX(dayjs(eDate).add(1, 'day'), colWidth, mode, gridStart),
            hasDragged: false
        };

        setDragState(initialDragState);
        setDragDates({ start: s!, end: eDate! });
    };

    useEffect(() => {
        if (!dragState) return;

        dragStateRef.current = dragState;

        const calcDragDates = (clientX: number) => {
            const ds = dragStateRef.current;
            const rawDeltaX = clientX - ds.startX;
            let tempStart = ds.originalStart;
            let tempEnd = ds.originalEnd;

            if (ds.type === 'move') {
                tempStart = getDateFromX(ds.originalStartX + rawDeltaX, colWidth, mode, gridStart);
                const rawTempEnd = getDateFromX(ds.originalEndX + rawDeltaX, colWidth, mode, gridStart);
                tempEnd = dayjs(rawTempEnd).subtract(1, 'day').format('YYYY-MM-DD');
            } else if (ds.type === 'left') {
                tempStart = getDateFromX(ds.originalStartX + rawDeltaX, colWidth, mode, gridStart);
                if (dayjs(tempStart).isAfter(dayjs(tempEnd))) {
                    tempStart = dayjs(tempEnd).format('YYYY-MM-DD');
                }
            } else if (ds.type === 'right') {
                const rawTempEnd = getDateFromX(ds.originalEndX + rawDeltaX, colWidth, mode, gridStart);
                tempEnd = dayjs(rawTempEnd).subtract(1, 'day').format('YYYY-MM-DD');
                if (dayjs(tempEnd).isBefore(dayjs(tempStart))) {
                    tempEnd = dayjs(tempStart).format('YYYY-MM-DD');
                }
            }
            return { tempStart, tempEnd };
        };

        const handleMouseMove = (e: MouseEvent) => {
            if (scrollAreaRef.current) {
                const rect = scrollAreaRef.current.getBoundingClientRect();
                const timelineLeft = taskListRef.current?.getBoundingClientRect().right ?? rect.left;
                const threshold = 80;
                const scrollSpeed = 15;
                if (e.clientX < timelineLeft + threshold) {
                    scrollAreaRef.current.scrollLeft -= scrollSpeed;
                } else if (e.clientX > rect.right - threshold) {
                    scrollAreaRef.current.scrollLeft += scrollSpeed;
                }
            }

            const latestClientX = e.clientX;
            const ds = dragStateRef.current;
            if (!ds) return;

            if (Math.abs(latestClientX - ds.startX) > 5) {
                ds.hasDragged = true;
            }

            if (rafIdRef.current !== null) return; 

            rafIdRef.current = requestAnimationFrame(() => {
                rafIdRef.current = null; 

                const currentDs = dragStateRef.current;
                if (!currentDs) return; 

                const { tempStart, tempEnd } = calcDragDates(latestClientX);
                setDragDates({ start: tempStart, end: tempEnd });

                // For now, simulate locally in Gantt only by setSimulatedDates
                const previewObj: any = {
                    [currentDs.item.id]: { startDate: tempStart, endDate: tempEnd }
                };
                setSimulatedDates(previewObj);

                let snappedDeltaX = 0;
                if (currentDs.type === 'move' || currentDs.type === 'left') {
                    snappedDeltaX = getX(tempStart, colWidth, mode, gridStart) - currentDs.originalStartX;
                } else {
                    snappedDeltaX = getX(dayjs(tempEnd).add(1, 'day'), colWidth, mode, gridStart) - currentDs.originalEndX;
                }
                setDragDeltaX(snappedDeltaX);
            });
        };

        const handleMouseUp = (e: MouseEvent) => {
            if (rafIdRef.current !== null) {
                cancelAnimationFrame(rafIdRef.current);
                rafIdRef.current = null;
            }

            const ds = dragStateRef.current;
            if (ds) {
                const { tempStart, tempEnd } = calcDragDates(e.clientX);
                let finalSnappedDeltaX = 0;
                if (ds.type === 'move' || ds.type === 'left') {
                    finalSnappedDeltaX = getX(tempStart, colWidth, mode, gridStart) - ds.originalStartX;
                } else {
                    finalSnappedDeltaX = getX(dayjs(tempEnd).add(1, 'day'), colWidth, mode, gridStart) - ds.originalEndX;
                }

                const deltaX = finalSnappedDeltaX;
                const itm = ds.item;

                let newStart = ds.originalStart;
                let newEnd = ds.originalEnd;

                if (ds.type === 'move') {
                    newStart = getDateFromX(ds.originalStartX + deltaX, colWidth, mode, gridStart);
                    const rawNewEnd = getDateFromX(ds.originalEndX + deltaX, colWidth, mode, gridStart);
                    newEnd = dayjs(rawNewEnd).subtract(1, 'day').format('YYYY-MM-DD');
                } else if (ds.type === 'left') {
                    newStart = getDateFromX(ds.originalStartX + deltaX, colWidth, mode, gridStart);
                    if (dayjs(newStart).isAfter(dayjs(newEnd))) {
                        newStart = dayjs(newEnd).format('YYYY-MM-DD');
                    }
                } else if (ds.type === 'right') {
                    const rawNewEnd = getDateFromX(ds.originalEndX + deltaX, colWidth, mode, gridStart);
                    newEnd = dayjs(rawNewEnd).subtract(1, 'day').format('YYYY-MM-DD');
                    if (dayjs(newEnd).isBefore(dayjs(newStart))) {
                        newEnd = dayjs(newStart).format('YYYY-MM-DD');
                    }
                }

                updateNode(itm.id, { startDate: newStart, endDate: newEnd });
            }

            dragStateRef.current = null;
            setDragState(null);
            setDragDeltaX(0);
            setDragDates(null);
            setSimulatedDates(null);
        };

        window.addEventListener('mousemove', handleMouseMove);
        window.addEventListener('mouseup', handleMouseUp);
        return () => {
            window.removeEventListener('mousemove', handleMouseMove);
            window.removeEventListener('mouseup', handleMouseUp);
            if (rafIdRef.current !== null) {
                cancelAnimationFrame(rafIdRef.current);
                rafIdRef.current = null;
            }
        };
    }, [dragState, colWidth, mode, activeWorkspaceId, activeBoard, setSimulatedDates, updateNode, gridStart, scrollAreaRef, taskListRef]);


    const renderDependencies = () => {
        const startMarkers = dependencyMarkers[`${item.id}_start`] || [];
        const endMarkers = dependencyMarkers[`${item.id}_end`] || [];

        if (startMarkers.length === 0 && endMarkers.length === 0 && !isMilestone) return null;

        const leftDeps = startMarkers.filter(m => !m.isSelf).map(m => ({ ...m, isMarkerSource: m.role === 'active' }));
        const rightDeps = endMarkers.filter(m => !m.isSelf).map(m => ({ ...m, isMarkerSource: m.role === 'active' }));
        const selfWorkDays = startMarkers.filter(m => m.isSelf).map(m => m.offset ?? 0);

        return (
            <>
                {showDependencies && selfWorkDays.length > 0 && (
                    <div
                        className="absolute right-1 top-1/2 -translate-y-1/2 z-30 pointer-events-none"
                        title={`執行天數：${selfWorkDays[0]} 工作天`}
                    >
                        <span className="px-1 py-0.5 bg-black/20 text-white text-[8px] font-bold rounded whitespace-nowrap truncate">
                            {selfWorkDays[0]} 工作天
                        </span>
                    </div>
                )}

                {showDependencies ? (
                    <>
                        {leftDeps.length > 0 && (
                            <div className="absolute left-[-6px] -top-2 flex gap-0.5 z-40">
                                {leftDeps.map((dep: any) => (
                                    <div
                                        key={`dep-l-${dep.id}`}
                                        className={`w-[14px] h-[14px] flex items-center justify-center rounded-full text-[8px] font-bold bg-white transition-all ${dep.isMarkerSource 
                                            ? 'border-2 border-slate-600 text-slate-800' 
                                            : 'border border-slate-200 text-slate-400'}`}
                                        title={dep.isMarkerSource ? `前置任務 (編號: ${dep.label})` : `後置任務 (編號: ${dep.label})`}
                                    >
                                        {dep.label}
                                    </div>
                                ))}
                            </div>
                        )}
                        {rightDeps.length > 0 && (
                            <div className="absolute right-[-6px] -top-2 flex gap-0.5 z-40">
                                {rightDeps.map((dep: any) => (
                                    <div
                                        key={`dep-r-${dep.id}`}
                                        className={`w-[14px] h-[14px] flex items-center justify-center rounded-full text-[8px] font-bold bg-white transition-all ${dep.isMarkerSource 
                                            ? 'border-2 border-slate-600 text-slate-800' 
                                            : 'border border-slate-200 text-slate-400'}`}
                                        title={dep.isMarkerSource ? `前置任務 (編號: ${dep.label})` : `後置任務 (編號: ${dep.label})`}
                                    >
                                        {dep.label}
                                    </div>
                                ))}
                            </div>
                        )}
                    </>
                ) : (
                    (leftDeps.length > 0 || rightDeps.length > 0) && (
                        <div className="absolute left-[-6px] -top-2 z-40 text-amber-400/80" title="此任務具有依賴關係">
                            <Link size={10} />
                        </div>
                    )
                )}
            </>
        );
    };

    const renderSmartLabel = () => {
        if (isMilestone) return null;
        
        const TEXT_ESTIMATE = item.title.length * 12;
        const canFitInside = width > TEXT_ESTIMATE + 20;

        if (canFitInside) {
            const viewStart = viewport.scrollLeft;
            const viewEnd = viewport.scrollLeft + viewport.width;
            const visibleStart = Math.max(x1, viewStart);
            const visibleEnd = Math.min(x1 + width, viewEnd);
            const visibleWidth = visibleEnd - visibleStart;

            const textStyles: any = {};
            if (visibleWidth > TEXT_ESTIMATE) {
                const targetCenter = (visibleStart + visibleEnd) / 2;
                const relativeX = targetCenter - x1;
                textStyles.transform = `translateX(${relativeX}px) translateX(-50%)`;
                textStyles.left = 0;
            } else {
                textStyles.left = '50%';
                textStyles.transform = 'translateX(-50%)';
            }

            return (
                <span
                    className={`task-title-text absolute inline-flex items-center gap-[2px] whitespace-nowrap text-[11px] font-medium pointer-events-none select-none px-2 transition-transform duration-75
                        ${item.type === 'list'
                            ? 'text-white drop-shadow-sm'
                            : item.type === 'card'
                                ? `${GANTT_COLOR_MAP[status]?.card.match(/text-status-\w+/)?.[0] || 'text-status-todo'}`
                                : `${GANTT_COLOR_MAP[status]?.checklist.match(/text-status-\w+/)?.[0] || 'text-status-todo'} opacity-80`}
                    `}
                    style={textStyles}
                >
                    <span>{item.title}</span>
                </span>
            );
        } else {
            const viewCenter = viewport.scrollLeft + viewport.width / 2;
            const barCenter = x1 + width / 2;
            const isBarOnLeft = barCenter < viewCenter;

            return (
                <div
                    className={`task-title-text absolute ${isBarOnLeft ? 'left-full ml-3' : 'right-full mr-3'} inline-flex items-center gap-[2px] text-[12px] font-medium whitespace-nowrap pointer-events-none select-none
                        ${item.type === 'list'
                            ? `${GANTT_COLOR_MAP[status]?.list.match(/bg-status-\w+/)?.[0].replace('bg-', 'text-') || 'text-status-todo'} brightness-75`
                            : item.type === 'card'
                                ? `${GANTT_COLOR_MAP[status]?.card.match(/text-status-\w+/)?.[0] || 'text-status-todo'}`
                                : `${GANTT_COLOR_MAP[status]?.checklist.match(/text-status-\w+/)?.[0] || 'text-status-todo'} opacity-80`}
                    `}
                >
                    <span>{item.title} {isInfiniteFallback && "(尚未設定日期)"}</span>
                </div>
            );
        }
    };

    return (
        <div
            data-task-id={item.id}
            data-task-canonical-id={item.id}
            data-task-placement-hover-surface="true"
            data-gantt-task-bar="true"
            data-task-description-hover-trigger={item.description?.trim() ? 'true' : undefined}
            data-gantt-placement-kind={item.isTrackingReference ? 'tracking-reference' : 'primary'}
            aria-label={item.isTrackingReference ? `追蹤副本：${item.title || '未命名任務'}` : item.title || '未命名任務'}
            {...touchTapGuard.handlers}
            onMouseDown={(e) => {
                // 只允許左鍵觸發拖曳（防止右鍵誤觸跳轉）
                if (!isPrimaryPointerActivation(e)) return;
                if (!canEditSchedule || isMoveLocked) return;
                handleDragStart(e, 'move');
            }}
            onMouseEnter={() => setIsHovered(true)}
            onMouseLeave={() => setIsHovered(false)}
            onContextMenu={(e) => {
                e.preventDefault();
                void interactionBinding.openMenu({ x: e.clientX, y: e.clientY });
            }}
            onMouseUp={(e) => {
                // 只允許左鍵觸發點擊（防止右鍵觸發 setView）
                if (!isPrimaryPointerActivation(e)) return;
                if (touchTapGuard.shouldSuppressTap()) return;
                const latestDragState = dragStateRef.current;
                if (!latestDragState || !latestDragState.hasDragged) {
                    void interactionBinding.dispatch('pointer.primary');
                }
            }}
            data-task-selected={selectedTaskId === item.id ? 'true' : undefined}
            data-touch-tap-guard="true"
            className={`mobile-pan-item absolute flex items-center transition-all ${isDragging ? '' : (isMoveLocked || !canEditSchedule ? '' : 'hover:brightness-110')} ${isMoveLocked || !canEditSchedule ? 'cursor-pointer' : 'cursor-pointer'} group rounded-[6px] shadow-[0_2px_4px_rgba(15,23,42,0.10)] ring-1 ring-white/70 ${baseStyleClass} ${item.isTrackingReference ? 'border-2 border-dashed border-violet-300' : ''} ${isInfiniteFallback ? 'opacity-30 border-2 border-dashed border-slate-400/40' : ''} z-20 ${isRelated ? 'ring-2 ring-primary ring-offset-1' : ''} ${selectedTaskId === item.id ? 'ring-2 ring-primary ring-offset-2' : ''}`}
            style={{
                left: x1,
                width: width,
                height: barHeight,
                top: item.row * rowHeight + (rowHeight - barHeight) / 2,
                transition: isDragging ? 'none' : 'left 200ms, width 200ms, filter 200ms, box-shadow 200ms'
            }}
        >
            {isDragging && dragDates && (
                <>
                    <div className="absolute -top-7 left-0 bg-slate-800 text-white text-[10px] px-1.5 py-0.5 rounded shadow whitespace-nowrap z-50 transform -translate-x-1/2 before:content-[''] before:absolute before:top-full before:left-1/2 before:-translate-x-1/2 before:border-4 before:border-transparent before:border-t-slate-800">
                        {dayjs(dragDates.start).year() !== dayjs().year() ? dayjs(dragDates.start).format('YY/M/D') : dayjs(dragDates.start).format('M/D')}
                    </div>
                    <div className="absolute -top-7 right-0 bg-slate-800 text-white text-[10px] px-1.5 py-0.5 rounded shadow whitespace-nowrap z-50 transform translate-x-1/2 before:content-[''] before:absolute before:top-full before:left-1/2 before:-translate-x-1/2 before:border-4 before:border-transparent before:border-t-slate-800">
                        {dayjs(dragDates.end).year() !== dayjs().year() ? dayjs(dragDates.end).format('YY/M/D') : dayjs(dragDates.end).format('M/D')}
                    </div>
                </>
            )}

            {!isMilestone && !isInfiniteFallback && (
                <>
                    <div
                        className={`absolute left-0 top-0 bottom-0 w-2.5 ${isLeftLocked || !canEditSchedule ? 'cursor-not-allowed bg-[repeating-linear-gradient(-45deg,transparent,transparent_2px,rgba(0,0,0,0.1)_2px,rgba(0,0,0,0.1)_4px)]' : 'cursor-ew-resize hover:bg-white/30'} rounded-l-[6px]`}
                        data-gantt-task-resize-handle="start"
                        onMouseDown={(e) => {
                            if (!isPrimaryPointerActivation(e)) return;
                            e.stopPropagation();
                            if (!canEditSchedule || isLeftLocked) return;
                            handleDragStart(e, 'left');
                        }}
                        title={isLeftLocked ? '此端受依賴推動或工期鎖定，不可手動拉伸' : ''}
                    />
                    <div
                        className={`absolute right-0 top-0 bottom-0 w-2.5 ${isRightLocked || !canEditSchedule ? 'cursor-not-allowed bg-[repeating-linear-gradient(45deg,transparent,transparent_2px,rgba(0,0,0,0.1)_2px,rgba(0,0,0,0.1)_4px)]' : 'cursor-ew-resize hover:bg-white/30'} rounded-r-[6px]`}
                        data-gantt-task-resize-handle="end"
                        onMouseDown={(e) => {
                            if (!isPrimaryPointerActivation(e)) return;
                            e.stopPropagation();
                            if (!canEditSchedule || isRightLocked) return;
                            handleDragStart(e, 'right');
                        }}
                        title={isRightLocked ? '此端受依賴推動或工期鎖定，不可手動拉伸' : ''}
                    />
                </>
            )}

            {renderDependencies()}
            {renderSmartLabel()}
        </div>
    );
};

export default GanttTaskBar;
