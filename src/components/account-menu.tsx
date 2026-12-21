'use client'

import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import './account-menu.css'

type AccountProps = {
  name: string
  profile: ReactNode
  settings: ReactNode | (() => void)
  signOut: (global?: boolean) => void
  logoutOptions?: boolean
  busy?: boolean
  exitLabel?: string
  sidebar?: boolean
  settingsTitle: string
  compact?: boolean
}

const paths = [
  'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21a8 7 0 0 1 16 0',
  'M9 3l.5-1h5l.6 2.5 2 .9 2.4-.9 2.4 4.2-1.9 1.8v3l1.9 1.8-2.4 4.2-2.4-.9-2 .9-.6 2.5h-5l-.6-2.5-2-.9-2.4.9-2.4-4.2L4 13.5v-3L2.1 8.7l2.4-4.2 2-.9Z M15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0',
  'M10 3H5Q3 3 3 5v14q0 2 2 2h5M10 12h12m-5-5 5 5-5 5',
]

function icon(index: number) {
  return <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={paths[index]} /></svg>
}

export function AccountMenu({ name, profile, settings, signOut, logoutOptions, busy, exitLabel = '登出', sidebar, compact, settingsTitle }: AccountProps) {
  const trigger = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const [view, setView] = useState<'帳號' | '個人檔案' | '設定' | '登出' | null>(null)

  function close() {
    setView(null)
    trigger.current?.focus({ preventScroll: true })
  }

  useLayoutEffect(() => {
    const box = panel.current
    const anchor = trigger.current
    if (!view || !box || !anchor) return
    function place() {
      if (!anchor || !box) return
      const r = anchor.getBoundingClientRect()
      const x = sidebar ? r.left : r.right - box.offsetWidth
      const y = sidebar ? r.top - 6 - box.offsetHeight : r.bottom + 6
      box.style.left = Math.max(8, Math.min(x, innerWidth - box.offsetWidth - 8)) + 'px'
      box.style.top = Math.max(8, Math.min(y, innerHeight - box.offsetHeight - 8)) + 'px'
    }
    place()
    box.querySelector('button')?.focus({ preventScroll: true })
    function outside(e: Event) {
      if (e.target instanceof Node && !box?.contains(e.target) && !anchor?.contains(e.target)) setView(null)
    }
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        close()
      }
    }
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('focusin', outside)
    document.addEventListener('keydown', escape, true)
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('focusin', outside)
      document.removeEventListener('keydown', escape, true)
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [view, sidebar])

  const avatar = <span className="jf-avatar" aria-hidden="true">{Array.from(name)[0]}</span>
  return <>
    <button type="button" data-app-more-account="true" ref={trigger} className="jf-account" title={name}
      aria-label={name + '，帳號選單'} aria-expanded={!!view} aria-haspopup="dialog"
      onClick={() => setView(view ? null : '帳號')}>
      <svg className="jf-walker" viewBox="0 0 28 36" aria-hidden="true"
        fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
        <g className="jf-lead">
          <path d="M-13 24 Q-5 29 4 21" strokeWidth="1.6" />
          <circle r="1.9" fill="#19cda6" stroke="none" />
        </g>
        <circle cx="16.5" cy="5.2" r="4.1" fill="currentColor" stroke="none" />
        <g strokeWidth="4.3">
          <path className="jf-stride" d="M13 20L10 28 4 32" />
          <path className="jf-stride" d="M13 20L19 26 21 33" />
        </g>
        <path d="M15 13L13 20" strokeWidth="8" />
        <path className="jf-hand" d="M14 12L9 14 4 21" strokeWidth="3.4" />
        <path d="M16 13L20 18 25 16" strokeWidth="3.4" />
      </svg>
      {!compact && <span className="jf-name">{name}</span>}
    </button>
    {view && createPortal(
      <div className="jf-pop" ref={panel} role="dialog" aria-label={view} onClick={e => {
        if (e.target instanceof Element && e.target.closest('a, [data-close-account]')) close()
      }}>
        <div className="jf-person">{avatar}<div>{name}<small>鉦富機械</small></div></div>
        <hr />
        {view === '帳號' ? <>
          <button type="button" onClick={() => setView('個人檔案')}>{icon(0)}個人檔案</button>
          <button type="button" data-app-more-settings="true" title={settingsTitle} aria-current={settingsTitle === '回到看板' ? 'page' : undefined} onClick={() => {
            if (typeof settings === 'function') { close(); settings() }
            else setView('設定')
          }}>{icon(1)}設定</button>
          <hr />
          <button type="button" data-app-more-sign-out="true" disabled={busy} onClick={() => { if (logoutOptions) setView('登出'); else { close(); signOut() } }}>{icon(2)}{busy ? '處理中…' : exitLabel}</button>
        </> : <>
          <button type="button" onClick={() => setView('帳號')}>← {view}</button>
          {view === '登出' ? <>
            <button type="button" disabled={busy} onClick={() => { close(); signOut(false) }}>登出此裝置的 ProJet</button>
            <button type="button" disabled={busy} onClick={() => { close(); signOut(true) }}>登出所有裝置…</button>
          </> : view === '個人檔案' ? profile : typeof settings !== 'function' && settings}
        </>}
      </div>, document.body)}
  </>
}
