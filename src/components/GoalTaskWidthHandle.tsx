import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { hydrateAccountLayoutPreferences, persistAccountLayoutPreferences } from '../services/accountPreferencesService';

const mobileQuery = '(pointer: coarse), (max-width: 640px)';
const minimum = 112;
type WidthKey = 'goalTaskWidthMobile' | 'goalTaskWidthDesktop';
type Widths = Partial<Record<WidthKey, number>>;

export function GoalTaskWidthHandle({ accountId }: { accountId: string | null }) {
  const handle = useRef<HTMLSpanElement>(null);
  const drag = useRef<{ id: number; x: number; width: number; key: WidthKey } | null>(null);
  const [mobile, setMobile] = useState(() => window.matchMedia(mobileQuery).matches);
  const key: WidthKey = mobile ? 'goalTaskWidthMobile' : 'goalTaskWidthDesktop';
  const [saved, setSaved] = useState<Widths>({});
  const [preview, setPreview] = useState<number>();
  const [maximum, setMaximum] = useState(640);
  const [actual, setActual] = useState(252);
  const clamp = (n: number) => Math.max(minimum, Math.min(maximum, Math.round(n)));
  const preferred = preview ?? saved[key];

  useEffect(() => {
    let active = true;
    void hydrateAccountLayoutPreferences(accountId).then(prefs => {
      if (active) setSaved(local => ({
        goalTaskWidthDesktop: prefs.goalTaskWidthDesktop,
        goalTaskWidthMobile: prefs.goalTaskWidthMobile,
        ...local,
      }));
    });
    return () => { active = false; };
  }, [accountId]);

  useLayoutEffect(() => {
    const divider = handle.current!;
    const header = divider.closest('th')!;
    const table = header.closest('table')!;
    const viewport = header.closest<HTMLElement>('[data-goal-view]')!;
    const media = window.matchMedia(mobileQuery);
    const measure = () => {
      // The sticky header stays in view while the rows scroll underneath.
      divider.style.height = Math.min(table.offsetHeight, viewport.clientHeight) + 'px';
      setMaximum(Math.max(minimum, Math.min(640, viewport.clientWidth - 136)));
      setActual(Math.round(header.getBoundingClientRect().width));
    };
    const change = () => {
      drag.current = null;
      setPreview(undefined);
      setMobile(media.matches);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(viewport);
    observer.observe(header);
    observer.observe(table);
    media.addEventListener('change', change);
    return () => {
      observer.disconnect();
      media.removeEventListener('change', change);
    };
  }, []);

  // Set the table variable only. The sticky cells and the purpose column
  // follow the same width without re-rendering each task on pointer moves.
  useLayoutEffect(() => {
    const table = handle.current!.closest('table')!;
    if (preferred !== undefined) table.style.setProperty('--goal-task-width', Math.min(maximum, preferred) + 'px');
    return () => { table.style.removeProperty('--goal-task-width'); };
  }, [preferred, maximum]);

  function commit(width: number) {
    const value = clamp(width);
    setSaved(previous => ({ ...previous, [key]: value }));
    persistAccountLayoutPreferences(accountId, { [key]: value });
  }

  return (
    <span ref={handle} role="separator" aria-orientation="vertical" tabIndex={0}
      aria-label="調整任務名稱欄寬"
      aria-valuemin={minimum} aria-valuemax={maximum} aria-valuenow={actual}
      className="goal-task-width-handle"
      data-resizing={preview !== undefined || undefined}
      onPointerDown={event => {
        if (!event.isPrimary || event.button !== 0 || drag.current) return;
        event.preventDefault();
        event.stopPropagation();
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { id: event.pointerId, x: event.clientX, width: actual, key };
      }}
      onPointerMove={event => {
        const start = drag.current;
        if (start?.id === event.pointerId) setPreview(clamp(start.width + event.clientX - start.x));
      }}
      onPointerUp={event => {
        const start = drag.current;
        if (start?.id !== event.pointerId) return;
        drag.current = null;
        setPreview(undefined);
        if (start.key === key && Math.abs(event.clientX - start.x) >= 2) commit(start.width + event.clientX - start.x);
      }}
      onLostPointerCapture={() => { drag.current = null; setPreview(undefined); }}
      onKeyDown={event => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault();
        event.stopPropagation();
        commit(actual + (event.key === 'ArrowLeft' ? -8 : 8));
      }}
    />
  );
}
