// Only paired portal origins may receive this navigation. GET never ends a session.
function pairedPortal() {
  const origin = window.location.origin
  const portal = import.meta.env.DEV && ['http://127.0.0.1:1040','http://localhost:1040'].includes(origin) ? 'http://localhost:1000'
    : ["https://projed-prod-9536592944.asia-east1.run.app","https://projed-prod-56gnizku7q-de.a.run.app"].includes(origin) ? 'https://jenfu-platform-prod-9536592944.asia-east1.run.app' : null
  return portal
}

// A portal launch may start the native SSO exchange, never supply identity.
// Failures, bookmarks and account selection retain the native interactive path.
export function fromPlatformLaunch() {
  const portal = pairedPortal()
  if (!portal || !document.referrer) return false
  const params = new URLSearchParams(window.location.search)
  if (['reason','auth_error','error','code','state','claim','capture'].some(k => params.has(k))) return false
  try {
    if (new URL(document.referrer).origin !== portal) return false
    const key = 'jenfu.sso.lastAttempt'
    const now = Date.now()
    if (now - Number(sessionStorage.getItem(key)) < 30000) return false
    sessionStorage.setItem(key,String(now))
    return true
  } catch { return false }
}

export function requestPlatformLogout() {
  const portal = pairedPortal()
  if (!portal) return false
  window.location.assign(portal + '/?action=logout')
  return true
}

export function watchSignedOut(path: string) {
  let pending = false
  const controller = new AbortController()
  const verify = async () => {
    if (document.hidden || pending) return
    pending = true
    try {
      const result = await fetch(path, { cache: 'no-store', credentials: 'same-origin', signal: controller.signal })
      if (result.status === 401 && !controller.signal.aborted) window.location.replace('https://jenfu-platform-prod-9536592944.asia-east1.run.app/login')
    } catch { /* A network error does not prove logout. */ }
    finally { pending = false }
  }
  const timer = window.setInterval(verify, 15000)
  window.addEventListener('focus', verify)
  window.addEventListener('pageshow', verify)
  document.addEventListener('visibilitychange', verify)
  return () => {
    window.clearInterval(timer)
    controller.abort()
    window.removeEventListener('focus', verify)
    window.removeEventListener('pageshow', verify)
    document.removeEventListener('visibilitychange', verify)
  }
}

export function isLinkedPortal() { return pairedPortal()?.startsWith('https://') === true }

export function agentSettingsUrls() {
  const portal = typeof window === 'undefined' ? null : pairedPortal()
  return portal ? {
    manage: portal + '/ai-connections?app=projed',
    pet: portal + '/ai-connections/pet?app=projed',
  } : null
}
