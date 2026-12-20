import React from 'react';
import { CircleHelp } from 'lucide-react';

const questionGroups = [
  {
    title: '目的(O)',
    questions: [
      '要解決什麼問題？為什麼值得現在做？',
      '做好對誰有什麼價值？如何支持更大的目標？',
    ],
  },
  {
    title: '目標(G/KR)',
    questions: [
      '希望達到什麼結果？怎樣判定成功？',
    ],
  },
];

export default function TaskPurposeGuidance() {
  const id = React.useId();
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const panelRef = React.useRef<HTMLDivElement>(null);
  const pinnedRef = React.useRef(false);
  const closeTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const [isOpen, setIsOpen] = React.useState(false);
  const [isPinned, setIsPinned] = React.useState(false);

  const clearCloseTimer = React.useCallback(() => {
    if (closeTimer.current !== null) clearTimeout(closeTimer.current);
    closeTimer.current = null;
  }, []);

  const positionPanel = React.useCallback(() => {
    const trigger = triggerRef.current;
    const panel = panelRef.current;
    const header = trigger?.closest<HTMLElement>('[data-task-detail-note-header]');
    if (!trigger || !panel || !header || !panel.matches(':popover-open')) return;

    const anchor = trigger.getBoundingClientRect();
    const gutter = 8;
    const gap = 6;
    const bounds = panel.getBoundingClientRect();
    const left = Math.min(anchor.right + gap, window.innerWidth - bounds.width - gutter);
    const above = anchor.top - bounds.height - gap;

    // When there is no room above, reserve space before the editor so it remains usable.
    const padding = Number.parseFloat(window.getComputedStyle(header).paddingBottom);
    const headerBottom = header.getBoundingClientRect().bottom - padding;
    const fitsAbove = above >= gutter;
    header.style.setProperty('--purpose-guidance-space', fitsAbove ? '0px' : `${bounds.height + gap}px`);
    panel.style.left = `${Math.max(gutter, left)}px`;
    panel.style.top = `${fitsAbove ? above : headerBottom + gap}px`;
  }, []);

  const open = () => {
    clearCloseTimer();
    panelRef.current?.showPopover();
    positionPanel();
  };

  const close = React.useCallback(() => {
    clearCloseTimer();
    pinnedRef.current = false;
    setIsPinned(false);
    panelRef.current?.hidePopover();
  }, [clearCloseTimer]);

  const scheduleClose = () => {
    clearCloseTimer();
    if (!pinnedRef.current) closeTimer.current = setTimeout(close, 180);
  };

  React.useEffect(() => clearCloseTimer, [clearCloseTimer]);
  React.useEffect(() => {
    if (!isOpen) return;
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.isComposing) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      close();
    };
    window.addEventListener('keydown', onEscape, true);
    window.addEventListener('resize', positionPanel);
    window.addEventListener('scroll', positionPanel, true);
    return () => {
      window.removeEventListener('keydown', onEscape, true);
      window.removeEventListener('resize', positionPanel);
      window.removeEventListener('scroll', positionPanel, true);
    };
  }, [close, isOpen, positionPanel]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label="目的/目標引導問題"
        aria-expanded={isOpen}
        aria-pressed={isPinned}
        aria-controls={id}
        aria-describedby={isOpen ? id : undefined}
        data-task-purpose-guidance-trigger="true"
        className="inline-flex size-7 shrink-0 items-center justify-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary [@media(pointer:coarse)]:size-11"
        onPointerEnter={event => { if (event.pointerType === 'mouse') open(); }}
        onPointerLeave={scheduleClose}
        onFocus={open}
        onBlur={event => {
          if (!pinnedRef.current && !panelRef.current?.contains(event.relatedTarget)) close();
        }}
        onClick={() => {
          if (pinnedRef.current) close();
          else { pinnedRef.current = true; setIsPinned(true); open(); }
        }}
      >
        <CircleHelp size={15} aria-hidden="true" />
      </button>
      <div
        ref={panelRef}
        id={id}
        popover="auto"
        role="tooltip"
        data-task-purpose-guidance="true"
        className="viewport-float fixed m-0 w-[480px] max-w-[calc(100vw-16px)] overflow-visible whitespace-normal rounded-md border border-slate-200 bg-white p-3 text-left text-sm font-normal leading-5 text-slate-700 shadow-lg"
        onToggle={event => {
          const opened = event.newState === 'open';
          setIsOpen(opened);
          if (!opened) {
            pinnedRef.current = false;
            setIsPinned(false);
          }
        }}
        onPointerEnter={clearCloseTimer}
        onPointerLeave={scheduleClose}
      >
        <p className="mb-2 text-xs leading-5 text-slate-600">應用OKR及OGSM的概念，下面為引導思考的參考題</p>
        <div className="grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          {questionGroups.map(({ title, questions }) => (
            <div key={title}>
              <p className="mb-1 font-semibold text-slate-800">{title}</p>
              <ul className="list-disc space-y-1 pl-5">
                {questions.map(question => <li key={question}>{question}</li>)}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
