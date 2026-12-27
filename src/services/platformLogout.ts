import { bindingOf, deferLogout, installLogoutHold } from './logoutHold'
import { parseSession } from './httpApi/sessionAdapter'

// Only paired portal origins may receive this navigation. GET never ends a session.
function pairedPortal() {
  const origin = window.location.origin
  const portal = import.meta.env?.DEV && ['http://127.0.0.1:1040','http://localhost:1040'].includes(origin) ? 'http://localhost:1000'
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

// The private staging origin pairs only for logout. Keep SSO and agent entry unchanged.
function logoutPortal() {
  return window.location.origin === 'https://projed-stg-1055054506544.asia-east1.run.app'
    ? 'https://jenfu-platform-stg-1055054506544.asia-east1.run.app' : pairedPortal()
}

const offlineNow = () => window.navigator?.onLine === false

export async function requestPlatformLogout(accountId: string, contextId: string) {
  const portal = logoutPortal()
  if (!portal || !contextId || !accountId) {
    window.alert('無法確認目前帳號，請重新整理後再試。')
    return
  }
  if (offlineNow()) return deferLogout(accountId, contextId)
  const confirmation = window.open('about:blank', '_blank')
  if (!confirmation) {
    window.alert('尚未登出。請允許 ProJet 開啟新視窗後，再按一次登出。')
    return
  }
  confirmation.opener = null
  try {
    const url = await confirmationUrl(portal, accountId, contextId)
    if (confirmation.closed) throw new Error('TARGET_UNAVAILABLE')
    confirmation.location.replace(url)
  } catch (error) {
    confirmation.close()
    if (offlineNow() || error instanceof TypeError || (error instanceof Error && error.name === 'TimeoutError')) return deferLogout(accountId, contextId)
    window.alert('尚未登出。無法確認目前帳號，請重新整理後再試。')
  }
}

type SessionBinding = Readonly<{accountId: string; contextId: string}>
export function watchSignedOut(path: string, onSignedOut: (reason: "denied" | "changed") => void, bound?: SessionBinding | (() => SessionBinding | null)) {
  // Quick already owns its agent listener and can change accounts without remounting.
  const stopAgent = typeof bound === 'function' ? () => {} : watchAgentStatus()
  let flight: AbortController | undefined
  let offline = window.navigator?.onLine === false
  let frozen = false
  const cancel = () => {
    flight?.abort()
    flight = undefined
  }
  const verify = async () => {
    if (document.hidden || frozen || offline || flight) return
    const actor = typeof bound === 'function' ? bound() : bound
    if (actor === null) return
    const request = new AbortController()
    flight = request
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(12000)])
    try {
      const result = await fetch(path, {
        cache: 'no-store', credentials: 'same-origin', redirect: 'error', signal,
        headers: { 'x-jenfu-session-probe': 'v1' },
      })
      // A different account in another tab also returns 200. Never adopt it in the old editor.
      const session = actor && result.status === 200 ? parseSession(await result.json()) : undefined
      if (signal.aborted || document.hidden || (typeof bound === 'function' && actor !== bound())) return
      if (result.status === 401 || (session && actor && (session.uid !== actor.accountId ||
          session.authContextId !== actor.contextId))) onSignedOut(result.status === 401 ? "denied" : "changed")
    } catch { /* A network error does not prove logout. */ }
    finally { if (flight === request) flight = undefined }
  }
  const visibility = () => document.hidden ? cancel() : void verify()
  const disconnect = () => { offline = true; cancel() }
  const reconnect = () => { offline = false; void verify() }
  const hide = () => { frozen = true; cancel() }
  const show = () => { frozen = false; void verify() }
  const timer = window.setInterval(verify, 15000)
  window.addEventListener('focus', verify)
  window.addEventListener('pagehide', hide)
  window.addEventListener('pageshow', show)
  window.addEventListener('offline', disconnect)
  window.addEventListener('online', reconnect)
  document.addEventListener('visibilitychange', visibility)
  return () => {
    window.clearInterval(timer)
    stopAgent()
    cancel()
    window.removeEventListener('focus', verify)
    window.removeEventListener('pagehide', hide)
    window.removeEventListener('pageshow', show)
    window.removeEventListener('offline', disconnect)
    window.removeEventListener('online', reconnect)
    document.removeEventListener('visibilitychange', visibility)
  }
}

async function confirmationUrl(portal: string, accountId: string, contextId: string) {
  const response = await fetch('/api/v1/session', {
    credentials: 'same-origin', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(12000),
    headers: { 'x-projed-logout-target': 'v1', 'x-projed-expected-account-id': accountId,
      'x-projed-expected-context-id': contextId },
  })
  if (!response.ok) throw new Error('SESSION_UNAVAILABLE')
  const { target } = await response.json()
  if (typeof target !== 'string' || !/^[a-f0-9]{32}\.[a-f0-9]{64}$/.test(target))
    throw new Error('TARGET_UNAVAILABLE')
  return portal + '/logout/projed#' + target
}

export function installPendingLogout() {
  const portal = logoutPortal()
  if (!portal?.startsWith('https://')) return false
  return installLogoutHold(async binding => {
    const response = await fetch('/api/v1/session', {
      credentials: 'same-origin', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(12000),
      headers: { 'x-jenfu-session-probe': 'v1' },
    })
    if (response.status === 401) return null
    if (!response.ok) throw new Error('SESSION_UNAVAILABLE')
    const current = parseSession(await response.json())
    if (await bindingOf(current.uid, current.authContextId) !== binding) return null
    return confirmationUrl(portal, current.uid, current.authContextId)
  })
}

export function isLinkedPortal() { return logoutPortal()?.startsWith('https://') === true }

export function agentSettingsUrls() {
  const portal = typeof window === 'undefined' ? null : pairedPortal()
  return portal ? {
    manage: portal + '/ai-connections?app=projed',
    pet: portal + '/ai-connections/pet?app=projed',
  } : null
}

// The embedded Platform frame is cross-site. Keep the native cookie on this origin.
export function watchAgentStatus() {
  const portal = pairedPortal()
  if (!portal?.startsWith('https://')) return () => {}
  const appKey = 'projed'
  const expected = portal + '/ai-connections/pet?app=' + appKey
  // Platform owns the polling schedule and fresh nonces after resume.
  // Never cache a healthy result or start a second parent-side poll.
  let flight: {controller:AbortController; reply:(status:string)=>void} | undefined
  let offline = navigator.onLine === false
  let frozen = false
  const blocked = () => document.hidden || offline || frozen
  const cancel = () => {
    const pending=flight
    flight=undefined
    if (!pending) return
    pending.controller.abort()
    // Drain the old nonce so a returning frame can immediately ask again.
    pending.reply('error')
  }
  const visibility = () => { if (document.hidden) cancel() }
  const disconnect = () => { offline = true; cancel() }
  const reconnect = () => { offline = false }
  const hide = () => { frozen = true; cancel() }
  const show = () => { frozen = false }
  async function receive(event: MessageEvent) {
    if (event.origin !== portal || !event.source ||
        event.data?.type !== 'jenfu.agent.request.v1' || event.data.appKey !== appKey ||
        typeof event.data.nonce !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(event.data.nonce)) return
    const frame = Array.from(document.querySelectorAll('iframe')).find(item =>
      item.src === expected && item.contentWindow === event.source)
    if (!frame) return
    const nonce=event.data.nonce
    const reply=(status:string)=>{
      if (frame.isConnected && frame.src === expected && frame.contentWindow === event.source)
        frame.contentWindow?.postMessage({type:'jenfu.agent.status.v1',appKey,nonce,status},portal)
    }
    if (blocked()) { reply('error'); return }
    if (flight) return
    const controller = new AbortController()
    flight = {controller,reply}
    let status = 'error'
    try {
      const response = await fetch('/api/v1/session', { credentials:'same-origin', redirect:'error', cache:'no-store',
        headers:{'x-jenfu-agent-status':'v1'}, signal:AbortSignal.any([controller.signal,AbortSignal.timeout(9000)]) })
      if (response.ok) {
        const data = await response.json()
        if (['ready','recent','empty'].includes(data.status)) status = data.status
      }
    } catch { /* Never infer authorization from a failed request. */ }
    if (flight?.controller !== controller) return
    flight = undefined
    reply(blocked() ? 'error' : status)
  }
  window.addEventListener('message',receive)
  document.addEventListener('visibilitychange', visibility)
  window.addEventListener('offline', disconnect)
  window.addEventListener('online', reconnect)
  window.addEventListener('pagehide', hide)
  window.addEventListener('pageshow', show)
  return () => {
    cancel()
    window.removeEventListener('message',receive)
    document.removeEventListener('visibilitychange', visibility)
    window.removeEventListener('offline', disconnect)
    window.removeEventListener('online', reconnect)
    window.removeEventListener('pagehide', hide)
    window.removeEventListener('pageshow', show)
  }
}
