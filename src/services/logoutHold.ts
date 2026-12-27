// A local pause is not permission to sign out. Only Platform can confirm it.
const key = 'projed.pendingGlobalLogout.v1'
let volatile = ''
let locked = false

export function heldLogout() {
  try { return volatile || localStorage.getItem(key) || '' } catch { return volatile }
}

export function logoutPaused() {
  return locked || Boolean(heldLogout())
}

export async function bindingOf(accountId: string, contextId: string) {
  const bytes = new TextEncoder().encode(JSON.stringify([accountId, contextId]))
  const hash = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, '0')).join('')
}

export async function deferLogout(accountId: string, contextId: string) {
  locked = true
  try {
    const binding = await bindingOf(accountId, contextId)
    if (!heldLogout()) {
      try { localStorage.setItem(key, binding) } catch { volatile = binding }
    }
    window.dispatchEvent(new Event(key))
  } catch {
    locked = false
    window.alert('無法保存登出要求，尚未登出，請重新連線後再試。')
  }
}

export function installLogoutHold(resolve: (binding: string) => Promise<string | null>) {
  let busy = false
  let dialog: HTMLDialogElement | undefined
  let presented = ''
  try { presented = sessionStorage.getItem(key) || '' } catch { /* in-memory only */ }
  const check = async (manual = false) => {
    const binding = heldLogout()
    if (!binding) {
      if (dialog) window.location.reload()
      return
    }
    locked = true
    if (busy) return
    if (!dialog) {
      dialog = document.createElement('dialog')
      dialog.className = 'projet-logout-hold'
      dialog.addEventListener('cancel', event => event.preventDefault())
      document.body.append(dialog)
      dialog.showModal()
    }
    const title = document.createElement('h2')
    const status = document.createElement('p')
    const retry = document.createElement('button')
    const cancel = document.createElement('button')
    title.textContent = '全域登出待確認'
    retry.textContent = '前往確認'
    cancel.textContent = '取消待送'
    retry.type = cancel.type = 'button'
    const hint = document.createElement('p')
    hint.textContent = '已暫停此頁同步。尚未完成登出，其他裝置與 AI 可能仍可使用。'
    if (volatile) hint.textContent += ' 無法儲存，請保留此頁。'
    dialog.replaceChildren(title, hint, status, retry, cancel)
    cancel.onclick = () => {
      if (heldLogout() !== binding) return
      if (volatile) volatile = ''
      else {
        try { localStorage.removeItem(key) } catch { status.textContent = '無法解除暫停，請稍後再試。'; return }
      }
      try { sessionStorage.removeItem(key) } catch { /* no persisted navigation */ }
      window.location.reload()
    }
    retry.onclick = () => void check(true)
    if (!navigator.onLine) { status.textContent = '連線後會核對原登入。'; return }
    if (!manual && document.hidden) return
    if (!manual && presented === binding) {
      status.textContent = '已前往確認頁。返回時請重新核對登入狀態。'
      cancel.textContent = '返回並重新核對'
      return
    }
    busy = retry.disabled = cancel.disabled = true
    status.textContent = '正在核對原登入…'
    try {
      const destination = await resolve(binding)
      if (binding !== heldLogout() || document.hidden) return
      if (!destination) {
        status.textContent = '原登入已變更或失效，不會登出其他帳號。'
        cancel.textContent = '返回並重新核對'
        return
      }
      presented = binding
      try { sessionStorage.setItem(key, binding) } catch { /* in-memory only */ }
      status.textContent = '請在管理平台確認登出。'
      window.location.assign(destination)
    } catch {
      status.textContent = '暫時無法核對，請重新連線後再試。'
    } finally {
      busy = retry.disabled = cancel.disabled = false
    }
  }
  const resume = () => void check()
  window.addEventListener(key, resume)
  window.addEventListener('storage', event => { if (event.key === key) resume() })
  window.addEventListener('online', resume)
  window.addEventListener('pageshow', resume)
  document.addEventListener('visibilitychange', resume)
  resume()
  return logoutPaused()
}
