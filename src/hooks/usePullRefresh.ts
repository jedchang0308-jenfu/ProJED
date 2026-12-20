import { useCallback, useEffect, useRef, useState } from 'react';
import { canRefreshAppData } from '../services/pwaReloadSafety';
import { getPwaUpdateState } from '../services/pwaUpdateService';
import { toast } from '../store/useToastStore';

const threshold = 80;
const excluded = 'button, a, input, textarea, select, [contenteditable], [role="button"], [role="dialog"], [data-task-drag-surface], [draggable="true"], [role="separator"], [data-task-workbench-lane-resize-handle]';
const occupied = () => document.body.matches('[data-task-drag-touch-active], [data-kanban-pinch-active]');

function atTop(target: Element, main: HTMLElement) {
  if (!main.contains(target)) return false;
  for (let el: Element | null = target; el; el = el.parentElement) {
    if (el.scrollTop > 0) return false;
    if (el === main) return true;
  }
  return false;
}

export function usePullRefresh(read: () => Promise<boolean>, surface: string | null) {
  const mainRef = useRef<HTMLElement>(null);
  const busy = useRef(false);
  const [refreshing, setRefreshing] = useState(false);
  const [pull, setPull] = useState(0);
  const refresh = useCallback(async () => {
    if (busy.current) return;
    if (!navigator.onLine) return toast.warning('目前離線，連線後再重新整理。');
    if (getPwaUpdateState().localUpdateBusy || !canRefreshAppData()) {
      return toast.warning('請先完成編輯或等待儲存完成，再重新整理。');
    }
    busy.current = true;
    setRefreshing(true);
    try {
      if (await read()) toast.success('已重新整理', { duration: 1400 });
      else toast.warning('部分資料未能更新，請稍後再試。');
    } catch {
      toast.error('重新整理失敗，請稍後再試。');
    } finally {
      busy.current = false;
      setRefreshing(false);
    }
  }, [read]);

  useEffect(() => {
    const main = mainRef.current;
    if (!main || !surface) return;
    let start: Touch | undefined;
    let distance = 0;
    const reset = () => {
      start = undefined;
      distance = 0;
      setPull(0);
    };
    const begin = (event: TouchEvent) => {
      reset();
      const target = event.target;
      if (busy.current || occupied() || event.touches.length !== 1 || !(target instanceof Element)
        || target.closest(excluded) || !atTop(target, main)) return;
      start = event.touches[0];
    };
    const move = (event: TouchEvent) => {
      if (!start) return;
      const point = event.touches[0];
      if (occupied() || event.touches.length !== 1 || point.identifier !== start.identifier
        || !(start.target instanceof Element) || !atTop(start.target, main)) return reset();
      const dy = point.clientY - start.clientY;
      const dx = Math.abs(point.clientX - start.clientX);
      if (!distance && Math.max(dx, Math.abs(dy)) < 7) return;
      if (dy <= dx * 1.5) return reset();
      if (event.cancelable) event.preventDefault();
      distance = dy;
      setPull(Math.min(1, dy / threshold));
    };
    const end = (event: TouchEvent) => {
      const ready = distance >= threshold && !occupied() && !event.touches.length
        && start?.target instanceof Element && atTop(start.target, main);
      reset();
      if (ready) void refresh();
    };
    main.addEventListener('touchstart', begin, { passive: true, capture: true });
    main.addEventListener('touchmove', move, { passive: false, capture: true });
    main.addEventListener('touchend', end, true);
    main.addEventListener('touchcancel', reset, true);
    return () => {
      reset();
      main.removeEventListener('touchstart', begin, true);
      main.removeEventListener('touchmove', move, true);
      main.removeEventListener('touchend', end, true);
      main.removeEventListener('touchcancel', reset, true);
    };
  }, [surface, refresh]);

  return { mainRef, refresh, refreshing, pull };
}
