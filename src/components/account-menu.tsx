import { useState, type ReactNode } from 'react'
import './account-menu.css'

type AccountProps = {
  name: string
  profile: ReactNode
  settings: () => void
  signOut: () => void
  exitLabel: string
  settingsTitle: string
  children: ReactNode
}

export function AccountMenu({ name, profile, settings, signOut, exitLabel, settingsTitle, children }: AccountProps) {
  const [showProfile, setShowProfile] = useState(false)
  return <>
    <div className="flex items-center gap-2 px-3 py-2" data-app-more-account="true">
      <svg className="jf-walker" viewBox="0 0 28 36" aria-hidden="true"
        fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="16.5" cy="5.2" r="4.1" fill="currentColor" stroke="none" />
        <g strokeWidth="4.3">
          <path className="jf-stride" d="M13 20L10 28 4 32" />
          <path className="jf-stride" d="M13 20L19 26 21 33" />
        </g>
        <path d="M15 13L13 20" strokeWidth="8" />
        <path className="jf-hand" d="M14 12L9 14 4 21" strokeWidth="3.4" />
        <path d="M16 13L20 18 25 16" strokeWidth="3.4" />
      </svg>
      <strong className="min-w-0 truncate" title={name}>{name}</strong>
    </div>
    <button type="button" aria-expanded={showProfile} onClick={() => setShowProfile(!showProfile)}>個人檔案</button>
    {showProfile && <div className="px-3 pb-2 text-slate-600"><p>{name}</p>{profile}</div>}
    <button type="button" data-app-more-settings="true" title={settingsTitle} onClick={settings}>{settingsTitle}</button>
    <hr />
    {children}
    <hr />
    <button type="button" data-app-more-sign-out="true" onClick={signOut}>{exitLabel}</button>
  </>
}
