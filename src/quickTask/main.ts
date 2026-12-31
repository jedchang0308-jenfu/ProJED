import { watchAgentStatus, agentSettingsUrls } from '../services/platformLogout'
import { rememberedDeviceEnabled } from '../services/sessionPolicy';
import { fromPlatformLaunch } from '../services/platformLogout'
import { installPendingLogout, isLinkedPortal, requestPlatformLogout } from '../services/platformLogout'
import './quick-task.css';
import '../wait.css';
import '../viewport';
import {
  commitQuickCapture,
  bindQuickCaptureClaim,
  countAllPendingQuickCaptures,
  getQuickCapture,
  getQuickAuthContext,
  listQuickCaptures,
  putClaimIntent,
  removeExpiredQuickCaptures,
  retryQuickCapture,
  updateQuickCapture,
} from '../features/quickTaskCapture/outbox';
import { createQuickCaptureId, normalizeQuickTitle, isQuickTitleValid, isQuickCaptureWritePaused, type QuickCaptureRecord } from '../features/quickTaskCapture/model';
import { startVoiceCapture, type VoiceSession } from '../features/quickTaskCapture/voice';
import { flushQuickTaskOutbox } from '../features/quickTaskCapture/sync';
import { installQuickReloadSafety } from '../features/quickTaskCapture/reloadSafety';
import { installQuickInstallGuide } from '../features/quickTaskCapture/install';
import { getWorkbenchUrl } from '../features/quickTaskCapture/origins';
import { installAppIconRefresh } from '../services/appIconService';
import { installServiceStatus, watchWrites, writesPaused } from '../services/httpApi/serviceAvailability';
import { isHttpBackend } from '../services/backendMode';
import { installQuickDraftEditor } from '../features/quickTaskCapture/editor';
import { captureOriginSwitchLocator } from '../features/originSwitch/locator';
import { setupPwaInstallPromptListener } from '../services/pwaInstallService';

try { captureOriginSwitchLocator('quick', window.location, window.history, sessionStorage); } catch { /* Locator is never authority. */ }
setupPwaInstallPromptListener();
if (isHttpBackend) installServiceStatus();
installAppIconRefresh('quick-task');

const titleInput = document.querySelector<HTMLInputElement>('#quick-task-title');
const form = document.querySelector<HTMLFormElement>('#quick-task-form');
const backButton = document.querySelector<HTMLButtonElement>('#quick-task-back');
const mainAppLink = document.querySelector<HTMLAnchorElement>('#quick-task-main-app');
const authStatus = document.querySelector<HTMLElement>('#quick-task-auth-status');
const voiceButton = document.querySelector<HTMLButtonElement>('#quick-task-voice');
const submitButton = document.querySelector<HTMLButtonElement>('#quick-task-submit');
const message = document.querySelector<HTMLElement>('#quick-task-message');
const success = document.querySelector<HTMLElement>('#quick-task-success');
const recovery = document.querySelector<HTMLElement>('#quick-task-recovery');
const recoveryDetails = document.querySelector<HTMLDetailsElement>('#quick-task-recovery-details');
const recoverySummary = recoveryDetails?.querySelector<HTMLElement>('[data-recover-summary]');
const recoveryMessage = document.querySelector<HTMLElement>('#quick-task-recovery-message');
const recoveryList = document.querySelector<HTMLOListElement>('#quick-task-recovery-list');
const recoveryContent = document.querySelector<HTMLElement>('#quick-task-recovery-content');

if (!titleInput || !form || !mainAppLink || !authStatus || !voiceButton || !submitButton || !message || !success
  || !recovery || !recoveryDetails || !recoverySummary || !recoveryMessage || !recoveryList || !recoveryContent) {
  throw new Error('QUICK_TASK_BOOTSTRAP_FAILED');
}
mainAppLink.href = getWorkbenchUrl(window.location.origin);

if (backButton) {
  const syncBackButton = () => {
    const canGoBack = window.history.length > 1;
    backButton.disabled = !canGoBack;
    backButton.title = canGoBack ? '返回上一頁' : '沒有可返回的上一頁';
  };
  syncBackButton();
  window.addEventListener('pageshow', syncBackButton);
  backButton.addEventListener('click', () => {
    if (!backButton.disabled) window.history.back();
  });
}

let voiceSession: VoiceSession | null = null;
type QuickAuthApi = typeof import('../features/quickTaskCapture/auth');
let authApiPromise: Promise<QuickAuthApi> | null = null;
let authSnapshot: import('../services/supabase/quickTaskCaptureService').QuickAuthSnapshot | null = null;
let currentRecord: QuickCaptureRecord | null = null;
let pendingLocalCommit: { record: QuickCaptureRecord; context?: { revision: number; projectRef: string; accountId: string } } | null = null;
let isComposing = false;
let localCommitInFlight = false;
let claimInFlight = false;
let recoveryCaptureId: string | null = null;
let recoveryRenderRevision = 0;
let recoveryInteractionRevision = 0;
let syncInFlight = false;
let syncRequested = false;
let cleanupInFlight: Promise<number> | null = null;
let cleanupTimer = 0;
let retryTimer: number | null = null;
let authRetryCount = 0;
let pageActive = true;
let pendingClaim: { captureId: string; nonceHash: string; accountId: string; email: string | null; authEpoch: number; contextRevision: number } | null = null;
let originGuideCleanup: (() => void) | undefined;
let originGuideSession: string | null = null;
let originGuideRevision = 0;
form.addEventListener('input', () => { originGuideRevision++; });
form.addEventListener('submit', () => { originGuideRevision++; });

const getAuthApi = () => {
  authApiPromise ??= isHttpBackend
    ? import('../features/quickTaskCapture/authHttp') as Promise<QuickAuthApi>
    : import('../features/quickTaskCapture/auth');
  return authApiPromise;
};

const setMessage = (text: string) => {
  const target = !recovery.hidden && recoveryDetails.open ? recoveryMessage : message;
  target.textContent = text;
  target.hidden = text.length === 0;
  if (target === recoveryMessage) {
    message.textContent = '';
    message.hidden = true;
  }
};
const draftStatus = document.querySelector<HTMLElement>('#quick-task-draft-status')!;
const draftRetry = document.querySelector<HTMLButtonElement>('#quick-task-draft-retry')!;
// Quick can still commit locally. Only the current, unsubmitted entry needs
// guidance after maintenance; never send or resubmit anything from this observer.
let heldDraftSession: string | null = null;
let draftLabel = '';
function renderQuickDraftStatus() {
  const session = isHttpBackend && authSnapshot
    ? JSON.stringify([authSnapshot.accountId, authSnapshot.authEpoch]) : null;
  if (!session || !titleInput?.value.trim()) heldDraftSession = null;
  else if (writesPaused()) heldDraftSession = session;
  else if (session !== heldDraftSession) heldDraftSession = null;
  const ready = !writesPaused() && heldDraftSession &&
    (draftStatus.dataset.state === 'local' || draftStatus.dataset.state === 'restored');
  draftStatus.textContent = ready ? '草稿已存本機，現在可以建立待辦。' : draftLabel;
}
if (isHttpBackend) watchWrites(renderQuickDraftStatus);
const draftEditor = installQuickDraftEditor(titleInput, state => {
  const labels = {
    saving: '草稿保存中…', local: '草稿已存本機，尚未建立', restored: '已恢復本機草稿，尚未建立',
    conflict: '草稿版本衝突；輸入仍保留，請另存本機副本',
    failed: '草稿尚未存妥，請保留此頁並重試', empty: '',
  };
  draftLabel = labels[state];
  draftStatus.dataset.state = state;
  renderQuickDraftStatus();
  draftStatus.hidden = state === 'empty';
  draftRetry.hidden = state !== 'failed' && state !== 'conflict';
  draftRetry.textContent = state === 'conflict' ? '另存本機副本' : '重試本機保存';
});
draftRetry.addEventListener('click', () => { void draftEditor.retry(); });
let rememberDeviceOnLogin: boolean = rememberedDeviceEnabled;
const createRememberDeviceChoice = () => {
  const label = document.createElement('label');
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.dataset.rememberDevice = 'true';
  input.checked = rememberDeviceOnLogin;
  input.addEventListener('change', () => {
    rememberDeviceOnLogin = input.checked;
    document.querySelectorAll<HTMLInputElement>('[data-remember-device]').forEach(choice => {
      choice.checked = rememberDeviceOnLogin;
    });
  });
  label.append(input, '在此裝置保持登入（共用裝置請勿勾選）');
  return label;
};
const setAuthStatus = (text: string, showLogin: boolean, showLogout = false) => {
  authStatus.replaceChildren();
  authStatus.removeAttribute('data-state');
  if (!text) {
    authStatus.hidden = true;
    recovery.hidden = recoveryDetails.hidden;
    return;
  }
  authStatus.hidden = false;
  recovery.hidden = false;
  if (text === '此快速 App 尚未登入') authStatus.dataset.state = 'unauthenticated';
  const label = document.createElement('span');
  label.className = 'quick-task-auth-copy';
  const statusLabel = document.createElement('span');
  statusLabel.textContent = text;
  label.append(statusLabel);
  if (text === '此快速 App 尚未登入') {
    const explanation = document.createElement('span');
    explanation.className = 'quick-task-auth-explanation';
    explanation.textContent = '此時建立的任務會先記錄在本機，登入 ProJet 帳號後才會同步至雲端。';
    label.append(explanation);
  }
  authStatus.append(label);
  if (showLogin) {
    if (isHttpBackend && rememberedDeviceEnabled) authStatus.append(createRememberDeviceChoice());
    const loginButton = document.createElement('button');
    loginButton.type = 'button';
    loginButton.textContent = '登入';
    loginButton.setAttribute('aria-label', '登入快速建任務');
    const startLogin = (accountSelection: boolean) => {
      const callback = new URL(window.location.href);
      callback.searchParams.delete('capture');
      callback.searchParams.delete('claim');
      callback.hash = '';
      void getAuthApi().then(auth => auth.startQuickGoogleSignIn(callback.toString(), rememberDeviceOnLogin, accountSelection))
        .catch(() => setAuthStatus('目前無法登入，任務仍可先記在本機。', true));
    };
    loginButton.addEventListener('click', () => startLogin(false));
    authStatus.append(loginButton);
    if (isHttpBackend) {
      const chooseAccount = document.createElement('button');
      chooseAccount.type = 'button';
      chooseAccount.textContent = '使用其他帳號登入';
      chooseAccount.addEventListener('click', () => startLogin(true));
      authStatus.append(chooseAccount);
    }
  }
  if (showLogout) {
    const links = agentSettingsUrls();
    if (links) {
      const container = document.createElement('span');
      Object.assign(container.style, { display: 'inline-flex', position: 'relative', flex: '0 0 40px', height: '40px' });
      const pet = document.createElement('iframe');
      pet.title = 'AI 代理人狀態';
      pet.tabIndex = -1;
      pet.setAttribute('aria-hidden', 'true');
      pet.width = pet.height = '40';
      pet.style.border = '0';
      pet.style.pointerEvents = 'none';
      pet.referrerPolicy = 'origin';
      pet.src = links.pet;
      const settings = document.createElement('a');
      settings.href = links.manage;
      settings.target = '_blank';
      settings.rel = 'noopener noreferrer';
      settings.setAttribute('aria-label', '我的 AI 代理人');
      settings.title = '我的 AI 代理人（另開分頁）';
      Object.assign(settings.style, { position: 'absolute', inset: '0', borderRadius: '8px' });
      container.append(pet, settings);
      authStatus.append(container);
    }
    const logoutButton = document.createElement('button');
    logoutButton.type = 'button';
    logoutButton.textContent = '登出';
    logoutButton.setAttribute('aria-label', '登出');
    const linked = isHttpBackend && isLinkedPortal();
    const actor = authSnapshot;
    if (linked) {
      logoutButton.textContent = '登出所有裝置…';
      logoutButton.removeAttribute('aria-label');
    }
    logoutButton.addEventListener('click', () => {
      if (linked) {
        if (!actor && !navigator.onLine) {
          void getAuthApi().then(async auth => {
            const context = await auth.getQuickBindingContext();
            if (!context?.sessionId?.startsWith('http:') || !auth.isQuickBindingContextCurrent(context)) {
              setMessage('無法確認原登入，請連線後再試。');
              return;
            }
            await requestPlatformLogout(context.accountId, context.sessionId.slice(5));
          }).catch(() => setMessage('無法確認原登入，請連線後再試。'));
          return;
        }
        if (!actor || authSnapshot?.accountId !== actor.accountId ||
            authSnapshot.accessToken !== actor.accessToken || !actor.accessToken.startsWith('http:')) {
          setMessage('無法確認目前帳號，請重新整理後再試。');
          return;
        }
        void requestPlatformLogout(actor.accountId, actor.accessToken.slice(5));
        return;
      }
      draftEditor.hide();
      clearRetryTimer();
      authSnapshot = null;
      originGuideCleanup?.(); originGuideCleanup = undefined; originGuideSession = null; originGuideRevision++;
      pendingClaim = null;
      currentRecord = null;
      success.hidden = true;
      setAuthStatus('已停止同步，正在登出…', false);
      void getAuthApi().then(auth => auth.signOutQuickSession())
        .then(() => { if (!authSnapshot) setAuthStatus('此快速 App 尚未登入', true); })
        .catch(error => {
          if (authSnapshot) return;
          setAuthStatus('已停止同步，登出尚未完成', false, true);
          setMessage(error instanceof Error && error.message === 'LOGOUT_BARRIER_FAILED'
            ? '無法保存登出狀態，請重試。' : '已停止同步，登出尚未完成，請重試。');
        });
    });
    authStatus.append(logoutButton);
  }
};
// Cold start and renewal share one foreground-only retry budget and timer.
const scheduleAuthRetry = (expected: typeof authSnapshot) => {
  if (retryTimer !== null || !pageActive || !navigator.onLine || authRetryCount >= 7) return;
  const delay = 5_000 * 2 ** authRetryCount++;
  retryTimer = window.setTimeout(() => {
    retryTimer = null;
    if (!pageActive || document.visibilityState !== 'visible' || !navigator.onLine) return;
    if (expected) {
      if (authSnapshot?.authEpoch === expected.authEpoch) void verifyAndFlush(authSnapshot);
    } else if (!authSnapshot) void refreshAuthAndSync();
  }, delay);
};
const showMissingQuickSession = (state: ReturnType<QuickAuthApi['getQuickSessionLoadState']>) => {
  if (isHttpBackend && state === 'unreachable') scheduleAuthRetry(null);
  if (state === 'unauthenticated') {
    clearRetryTimer();
    setAuthStatus('此快速 App 尚未登入', true);
    return;
  }
  setAuthStatus(navigator.onLine ? '登入狀態待確認；服務恢復後自動同步' : '目前離線；待辦仍保留在本機',
    false, isHttpBackend && isLinkedPortal() && !navigator.onLine && state === 'unreachable');
};
const listRecoverableQuickCaptures = async () => {
  const context = await (await getAuthApi()).getQuickBindingContext().catch(() => null);
  return listQuickCaptures(authSnapshot?.accountId ?? context?.accountId ?? null, true);
};
const removeExpiredCaptures = () => {
  if (cleanupInFlight) return cleanupInFlight;
  cleanupInFlight = removeExpiredQuickCaptures().finally(() => { cleanupInFlight = null; });
  return cleanupInFlight;
};
const clearRetryTimer = () => {
  if (retryTimer !== null) window.clearTimeout(retryTimer);
  retryTimer = null;
};
const updateDisplayedSession = (snapshot: typeof authSnapshot) => {
  if (authSnapshot?.accountId !== snapshot?.accountId || authSnapshot?.authEpoch !== snapshot?.authEpoch) {
    if (authSnapshot?.accountId && authSnapshot.accountId !== snapshot?.accountId) draftEditor.hide();
    pendingClaim = null;
    recoveryCaptureId = null;
    recoveryRenderRevision += 1;
    hideRecovery();
  }
  if (currentRecord?.accountId && currentRecord.accountId !== snapshot?.accountId) {
    currentRecord = null;
    success.hidden = true;
    titleInput.value = '';
    setMessage('登入帳號已變更；原待辦仍保留在本機，請從待處理入口恢復。');
  }
  authSnapshot = snapshot;
  renderQuickDraftStatus();
  const guideSession = snapshot ? `${snapshot.accountId}:${snapshot.accessToken}` : null;
  if (isHttpBackend && guideSession !== originGuideSession) {
    originGuideCleanup?.(); originGuideCleanup = undefined;
    originGuideSession = guideSession;
    originGuideRevision++;
    if (snapshot) {
      const accountId = snapshot.accountId;
      const current = () => pageActive && originGuideSession === guideSession && authSnapshot?.accountId === accountId;
      void import('../features/originSwitch/runtime').then(module => module.installOriginSwitchEntry({
        entry: 'quick', accountId, accountLabel: '目前登入的帳號', current,
        activity: () => ({ current: current(), online: navigator.onLine,
          editing: isComposing || Boolean(titleInput.value) || localCommitInFlight || claimInFlight || syncInFlight,
          revision: String(originGuideRevision) }),
      })).then(dispose => { if (current()) originGuideCleanup = dispose; else dispose(); }).catch(() => undefined);
    }
  }
  void draftEditor.refresh().catch(() => undefined);
};
const verifyAndFlush = async (expected: NonNullable<typeof authSnapshot>) => {
  if (!pageActive) return;
  if (syncInFlight || localCommitInFlight) {
    syncRequested = true;
    return;
  }
  syncRequested = false;
  clearRetryTimer();
  syncInFlight = true;
  authStatus?.classList.add('projet-wait');
  window.dispatchEvent(new Event('projed:quick-reload-state'));
  try {
    const auth = await getAuthApi();
    const verification = await auth.verifyQuickSessionState(expected);
    if (authSnapshot?.accountId !== expected.accountId || authSnapshot.authEpoch !== expected.authEpoch) return;
    if (verification.status !== 'verified') {
      if (verification.status === 'unauthenticated') updateDisplayedSession(null);
      if (verification.status === 'stale' && authRetryCount < 1) {
        // A cookie can change in another tab. Fence the old editor before the
        // Session read selects the new account; never retain its private title.
        authRetryCount += 1;
        draftEditor.hide();
        currentRecord = null;
        success.hidden = true;
        hideRecovery();
        authSnapshot = null;
        setAuthStatus('正在確認登入狀態…', false);
        await refreshAuthAndSync();
        return;
      }
      const label = verification.status === 'unauthenticated' ? '此快速 App 尚未登入' : !navigator.onLine
        ? '目前離線；已保留原帳號本機綁定，網路恢復後自動同步'
        : verification.status === 'unreachable' ? '登入狀態待確認；服務恢復後自動同步'
          : '登入狀態已變更，請重新確認';
      setAuthStatus(label, verification.status === 'unauthenticated', isHttpBackend && isLinkedPortal() && verification.status === 'unreachable');
      if (verification.status === 'unreachable') scheduleAuthRetry(expected);
      return;
    }
    const verified = verification.snapshot;
    await draftEditor.refresh(verified.accountId).catch(() => undefined);
    authRetryCount = 0;
    setAuthStatus(`此快速 App 已登入：${verified.email ?? 'ProJet 帳號'}`, false, true);
    const authFailed = await flushQuickTaskOutbox(verified, auth, (captureId, state) => {
      if (authSnapshot?.accountId === verified.accountId && authSnapshot.authEpoch === verified.authEpoch
        && state === 'synced' && currentRecord?.captureId === captureId) {
        currentRecord = { ...currentRecord, state: 'synced' };
        renderSuccess(currentRecord, true);
      }
    });
    if (authFailed) {
      setAuthStatus('登入已失效，請重新登入原帳號', true);
      return;
    }
    const retryableRecords = await listQuickCaptures(verified.accountId).catch(() => []);
    const nextAttemptAt = retryableRecords
      .filter(record => record.state === 'failed_retryable' && record.nextAttemptAt !== null)
      .reduce<number | null>((earliest, record) => earliest === null || record.nextAttemptAt! < earliest
        ? record.nextAttemptAt
        : earliest, null);
    if (nextAttemptAt !== null && navigator.onLine) {
      const scheduledAuth = { accountId: verified.accountId, authEpoch: verified.authEpoch };
      retryTimer = window.setTimeout(() => {
        retryTimer = null;
        if (document.visibilityState !== 'visible' || !navigator.onLine
          || authSnapshot?.accountId !== scheduledAuth.accountId
          || authSnapshot.authEpoch !== scheduledAuth.authEpoch) return;
        void verifyAndFlush(authSnapshot);
      }, Math.max(0, nextAttemptAt - Date.now()));
    }
  } catch {
    if (authSnapshot?.accountId === expected.accountId && authSnapshot.authEpoch === expected.authEpoch) {
      setAuthStatus(navigator.onLine ? '登入狀態待確認' : '離線；原帳號本機綁定仍保留', navigator.onLine);
    }
  } finally {
    syncInFlight = false;
    authStatus?.classList.remove('projet-wait');
    window.dispatchEvent(new Event('projed:quick-reload-state'));
    await renderRecovery();
    const latestSnapshot = authSnapshot;
    const authChanged = latestSnapshot !== null
      && (latestSnapshot.accountId !== expected.accountId || latestSnapshot.authEpoch !== expected.authEpoch);
    const shouldRunAgain = syncRequested || authChanged;
    syncRequested = false;
    if (!localCommitInFlight && latestSnapshot && shouldRunAgain) {
      void verifyAndFlush(latestSnapshot);
    }
  }
};
const refreshAuthAndSync = async () => {
  const auth = await getAuthApi();
  const snapshot = await auth.loadQuickSession().catch(() => null);
  const current = auth.getQuickAuthSnapshot();
  if (snapshot ? current?.accountId !== snapshot.accountId || current.accessToken !== snapshot.accessToken
    || current.authEpoch !== snapshot.authEpoch : current !== null) return;
  updateDisplayedSession(snapshot);
  if (!snapshot) {
    showMissingQuickSession(auth.getQuickSessionLoadState());
    await renderRecovery();
    return;
  }
  void verifyAndFlush(snapshot);
};
const enableControls = () => {
  voiceButton.disabled = false;
  submitButton.disabled = false;
  titleInput.focus();
  setMessage('');
};

const registerSharedRootWorker = () => {
  if (!import.meta.env.PROD || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  void navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {
    // A missing worker must not block local capture; the page remains usable.
  });
};

const installReloadSafety = async () => {
  try {
    await installQuickReloadSafety(() => ({
      draft: titleInput.value.length > 0,
      composing: isComposing,
      voice: Boolean(voiceSession),
      localCommit: localCommitInFlight || syncInFlight || Boolean(pendingLocalCommit),
      claim: claimInFlight || Boolean(pendingClaim),
    }));
    return true;
  } catch {
    return false;
  }
};

const installQuickPwaLifecycle = (reloadSafetyReady: Promise<boolean>) => {
  type QuickPwaApi = typeof import('../services/pwaUpdateService');
  let apiPromise: Promise<QuickPwaApi> | null = null;
  let serviceSetup = false;
  let disposed = false;
  let removePrompt: (() => void) | null = null;
  const getPwaApi = (): Promise<QuickPwaApi> => {
    if (disposed || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
      return Promise.reject(new Error('CHECK_UNAVAILABLE'));
    }
    if (apiPromise) return apiPromise;
    apiPromise = (async () => {
      if (!await reloadSafetyReady || disposed) throw new Error('CHECK_UNAVAILABLE');
      const pwaUpdate = await import('../services/pwaUpdateService');
      if (disposed) throw new Error('CHECK_UNAVAILABLE');
      if (!serviceSetup) {
        pwaUpdate.setupPwaLifecycle();
        serviceSetup = true;
      }
      const { mountQuickTaskPwaUpdatePrompt } = await import('../features/quickTaskCapture/pwaUpdatePrompt');
      if (disposed) throw new Error('CHECK_UNAVAILABLE');
      removePrompt ??= mountQuickTaskPwaUpdatePrompt({
        read: pwaUpdate.getPwaUpdateState,
        subscribe: pwaUpdate.subscribePwaUpdateState,
        retry: pwaUpdate.retryPwaUpdate,
        recover: pwaUpdate.clearPwaApplicationCacheAndReload,
      });
      return pwaUpdate;
    })().catch(error => { apiPromise = null; throw error; });
    return apiPromise;
  };
  const onPageHide = (event: PageTransitionEvent) => {
    if (event.persisted) return;
    disposed = true;
    removePrompt?.();
    removeQuickInstallGuide();
    window.removeEventListener('pagehide', onPageHide);
  };
  window.addEventListener('pagehide', onPageHide);
  if (import.meta.env.PROD) void getPwaApi().catch(registerSharedRootWorker);
  return getPwaApi;
};

const needsRecovery = (record: QuickCaptureRecord) => record.state !== 'synced'
  && (record.accountId === null || record.state === 'failed_auth' || record.state === 'failed_permanent');

const setRecoverySummary = (label: string, count?: number) => {
  recoverySummary.textContent = label;
  recoverySummary.hidden = !label;
  if (count !== undefined && count > 0) {
    recoverySummary.dataset.count = String(count);
    recoverySummary.setAttribute('aria-label', `${label} ${count} 筆`);
  } else {
    delete recoverySummary.dataset.count;
    recoverySummary.removeAttribute('aria-label');
  }
};

const renderRecoveryList = (records: QuickCaptureRecord[]) => {
  const listedRecords = records.filter(record => record.accountId === null
    && record.captureId !== currentRecord?.captureId
    && record.captureId !== pendingClaim?.captureId);
  const items = document.createDocumentFragment();
  for (const record of listedRecords) {
    const item = document.createElement('li');
    item.textContent = record.title;
    items.append(item);
  }
  recoveryList.replaceChildren(items);
  recoveryList.hidden = listedRecords.length === 0;
};

const hideRecovery = () => {
  recoveryRenderRevision += 1;
  recoveryInteractionRevision += 1;
  pendingClaim = null;
  recoveryCaptureId = null;
  recovery.hidden = authStatus.hidden;
  recoveryDetails.hidden = true;
  recoveryDetails.open = false;
  recovery.dataset.compact = 'true';
  recoveryMessage.textContent = '';
  recoveryMessage.hidden = true;
  recoveryList.replaceChildren();
  recoveryList.hidden = true;
  recoveryContent.hidden = true;
  recoveryContent.replaceChildren();
};

recoveryDetails.addEventListener('toggle', () => {
  if (recovery.hidden) return;
  if (recoveryDetails.open) {
    if (!recoveryContent.hidden) return;
    const interactionRevision = ++recoveryInteractionRevision;
    if (message.textContent && !recoveryMessage.textContent) {
      recoveryMessage.textContent = message.textContent;
      recoveryMessage.hidden = false;
    }
    message.textContent = '';
    message.hidden = true;
    void showNextRecovery(interactionRevision);
    return;
  }
  recoveryRenderRevision += 1;
  recoveryInteractionRevision += 1;
  pendingClaim = null;
  recoveryCaptureId = null;
  recoveryContent.hidden = true;
  recoveryContent.replaceChildren();
  if (recovery.dataset.compact === 'false') void renderRecovery();
});

const renderRecovery = async () => {
  const wasHidden = recovery.hidden || recoveryDetails.hidden;
  const revision = ++recoveryRenderRevision;
  if (titleInput.value.trim()) {
    hideRecovery();
    return;
  }
  const displayedRecord = currentRecord;
  if (displayedRecord) {
    const latestRecord = await getQuickCapture(displayedRecord.captureId).catch(() => displayedRecord);
    if (revision !== recoveryRenderRevision || titleInput.value.trim()) return;
    if (currentRecord?.captureId === displayedRecord.captureId) {
      currentRecord = latestRecord ?? null;
      if (latestRecord) renderSuccess(latestRecord, latestRecord.state === 'synced');
      else success.hidden = true;
    }
  }
  const records = (await listRecoverableQuickCaptures().catch(() => [])).filter(record => record.state !== 'synced');
  if (revision !== recoveryRenderRevision || titleInput.value.trim()) return;
  if (pendingClaim) {
    const claim = pendingClaim;
    const record = await getQuickCapture(claim.captureId).catch(() => null);
    if (revision !== recoveryRenderRevision || titleInput.value.trim()) return;
    if (!record || record.accountId !== null || authSnapshot?.accountId !== claim.accountId
      || authSnapshot.authEpoch !== claim.authEpoch) {
      pendingClaim = null;
    } else {
      renderRecoveryList(records);
      recovery.hidden = false;
      recoveryDetails.hidden = false;
      recovery.dataset.compact = 'false';
      if (!currentRecord && recoverySummary.hidden) setRecoverySummary('本機待同步任務');
      recoveryContent.hidden = false;
      recoveryContent.innerHTML = `<strong>同步到 ${escapeHtml(claim.email ?? '目前 ProJet 帳號')}</strong><span>${escapeHtml(record.title)}</span><div class="quick-task-actions"><button type="button" data-confirm-claim="true">確認同步</button><button type="button" data-cancel-claim="true">稍後處理</button></div>`;
      recoveryDetails.open = true;
      recoveryContent.querySelector<HTMLButtonElement>('[data-confirm-claim]')?.addEventListener('click', event => {
        const button = event.currentTarget as HTMLButtonElement;
        button.disabled = true;
        void confirmPendingClaim().catch(() => setMessage('確認未完成，待辦仍保留在本機。'))
          .finally(() => { button.disabled = false; });
      });
      recoveryContent.querySelector<HTMLButtonElement>('[data-cancel-claim]')?.addEventListener('click', () => {
        pendingClaim = null;
        recoveryDetails.open = false;
      });
      return;
    }
  }
  const actionable = records.filter(needsRecovery);
  const pendingCount = await countAllPendingQuickCaptures().catch(() => records.length);
  if (revision !== recoveryRenderRevision || titleInput.value.trim()) return;
  renderRecoveryList(records);
  const currentPending = currentRecord && currentRecord.state !== 'synced' ? 1 : 0;
  let otherAccountPending = Math.max(0, pendingCount - records.length);
  if (currentPending && !records.some(record => record.captureId === currentRecord?.captureId)) {
    otherAccountPending = Math.max(0, otherAccountPending - 1);
  }
  const currentNeedsRecovery = Boolean(currentRecord && needsRecovery(currentRecord));
  const actionableOthers = actionable.filter(record => record.captureId !== currentRecord?.captureId);
  const count = actionableOthers.length + otherAccountPending;
  const unboundCount = actionableOthers.filter(record => record.accountId === null).length;
  const label = unboundCount === count ? '本機待同步任務'
    : otherAccountPending === count ? '原帳號待辦'
      : unboundCount === 0 && otherAccountPending === 0 ? '同步異常' : '需處理';
  const currentActionHint = currentRecord && currentNeedsRecovery
    ? currentRecord.accountId === null ? '需確認同步帳號'
      : currentRecord.state === 'failed_auth' ? '需重新登入'
        : isQuickCaptureWritePaused(currentRecord) ? '寫入暫停，恢復後重試' : '需處理同步異常'
    : '';
  const selected = actionable.find(record => record.captureId === recoveryCaptureId);
  if (currentRecord) {
    const summaryLabel = [currentActionHint, count > 0 ? `另有${label}` : ''].filter(Boolean).join('；');
    setRecoverySummary(summaryLabel, count);
  }
  else setRecoverySummary(count > 0 ? label : '', count);
  if (selected?.accountId) {
    recovery.hidden = false;
    recoveryDetails.hidden = false;
    renderRecoveryFailure(selected);
    return;
  }
  recoveryCaptureId = null;
  if (!currentRecord && count === 0) {
    const recoveryStatus = recoveryMessage.textContent ?? '';
    hideRecovery();
    if (recoveryStatus) setMessage(recoveryStatus);
    return;
  }
  const needsDetailAction = currentNeedsRecovery || actionableOthers.length > 0 || otherAccountPending > 0;
  if (message.textContent && !recoveryMessage.textContent) {
    recoveryMessage.textContent = message.textContent;
    recoveryMessage.hidden = false;
    message.textContent = '';
    message.hidden = true;
  }
  recovery.hidden = false;
  recoveryDetails.hidden = false;
  recovery.dataset.compact = 'true';
  if (needsDetailAction) {
    recoveryContent.hidden = true;
    recoveryContent.replaceChildren();
  } else {
    recoveryContent.hidden = false;
    recoveryContent.textContent = currentRecord?.state === 'synced'
      ? '此任務已同步至 ProJet 主程式。'
      : currentRecord
        ? '此任務已保存在本機，等待登入狀態有效且網路可用後同步。'
        : '目前沒有需要人工處理的任務。';
  }
  if (wasHidden) recoveryDetails.open = true;
};

const confirmPendingClaim = async () => {
  if (!pendingClaim) return;
  const claim = pendingClaim;
  const auth = await getAuthApi();
  const snapshot = await auth.loadQuickSession().catch(() => null);
  const verified = snapshot ? await auth.verifyQuickSession(snapshot).catch(() => null) : null;
  if (!snapshot || !verified || verified.accountId !== claim.accountId
    || verified.authEpoch !== claim.authEpoch || verified.contextRevision !== claim.contextRevision) {
    pendingClaim = null;
    setMessage('登入狀態已變更，請重新確認同步帳號。');
    await renderRecovery();
    return;
  }
  if (pendingClaim !== claim) return;
  const bound = await bindQuickCaptureClaim(claim.captureId, claim.accountId, claim.nonceHash,
    { revision: claim.contextRevision, projectRef: verified.contextProjectRef });
  if (!bound) {
    setMessage('這筆待辦已被其他流程處理，請重新整理待處理清單。');
    pendingClaim = null;
    await renderRecovery();
    return;
  }
  pendingClaim = null;
  const latest = auth.getQuickAuthSnapshot();
  if (latest?.accountId !== claim.accountId || latest.authEpoch !== claim.authEpoch) {
    await renderRecovery();
    return;
  }
  authSnapshot = snapshot;
  setAuthStatus(`此快速 App 已登入：${verified.email ?? 'ProJet 帳號'}`, false, true);
  setMessage('已連結原帳號，正在同步。');
  await verifyAndFlush(verified);
  const completed = await getQuickCapture(claim.captureId).catch(() => null);
  if (completed && currentRecord?.captureId === completed.captureId) {
    currentRecord = completed;
    renderSuccess(completed, completed.state === 'synced');
  }
  if (authSnapshot?.accountId === claim.accountId && authSnapshot.authEpoch === claim.authEpoch) {
    setMessage(completed?.state === 'synced' ? '已建立' : '待辦仍保留在本機，等待同步。');
  }
  await renderRecovery();
};

const showNextRecovery = async (interactionRevision: number) => {
  const renderRevision = recoveryRenderRevision;
  const isCurrentInteraction = () => !recovery.hidden && recoveryDetails.open
    && recoveryInteractionRevision === interactionRevision && recoveryRenderRevision === renderRevision;
  if (titleInput.value.trim()) return;
  let records: QuickCaptureRecord[];
  try {
    records = await listRecoverableQuickCaptures();
  } catch {
    if (isCurrentInteraction()) setMessage('目前無法讀取本機待同步任務，資料仍保留在本機。');
    return;
  }
  if (!isCurrentInteraction()) return;
  const record = (currentRecord ? records.find(item => item.captureId === currentRecord?.captureId && needsRecovery(item)) : null)
    ?? records.find(needsRecovery);
  if (!record) {
    const pending = records.find(item => item.state !== 'synced');
    const allPending = await countAllPendingQuickCaptures().catch(() => null);
    if (!isCurrentInteraction()) return;
    if (allPending === null) {
      setMessage('目前無法讀取本機待同步任務，資料仍保留在本機。');
      return;
    }
    const scopedPending = records.filter(item => item.state !== 'synced').length;
    const currentPendingOutsideScope = currentRecord && currentRecord.state !== 'synced'
      && !records.some(item => item.captureId === currentRecord?.captureId) ? 1 : 0;
    const otherAccountPending = Math.max(0, allPending - scopedPending - currentPendingOutsideScope);
    if (otherAccountPending > 0) {
      setMessage(authSnapshot ? '請先登出，再登入建立這些待辦的原帳號。' : '請登入建立這些待辦的原帳號。');
      authStatus.querySelector<HTMLButtonElement>('button')?.focus();
    } else if (pending) {
      setMessage('任務已保留在本機；已綁定原帳號的任務會在網路可用時自動同步。');
    } else if (allPending === 0) {
      setMessage(currentRecord?.state === 'synced' ? '最近一筆任務已同步至 ProJet 主程式。' : '');
    } else {
      setMessage('任務已保留在本機；已綁定原帳號的任務會在網路可用時自動同步。');
    }
    return;
  }
  if (record.accountId === null) {
    await beginClaim(record.captureId, interactionRevision).catch(() => {
      if (isCurrentInteraction()) setMessage('目前無法確認同步帳號，待辦仍保留在本機。');
    });
    return;
  }
  recoveryCaptureId = record.captureId;
  await renderRecovery();
};

const renderRecoveryFailure = (record: QuickCaptureRecord) => {
  const writePaused = isQuickCaptureWritePaused(record);
  const needsWorkspace = Boolean(record.lastErrorCode?.includes('WORKSPACE')) || record.lastErrorCode === '23503';
  const needsErrorVerification = record.receiptPending || record.lastErrorCode === 'P0001';
  const canRetry = writePaused || record.lastErrorCode === 'AUTO_RETRY_EXHAUSTED' || needsWorkspace || needsErrorVerification;
  const explanation = record.receiptPending && record.state !== 'failed_auth'
    ? '建立結果待確認，請以原帳號查詢。追蹤碼 ' + record.captureId.slice(-12)
    : record.state === 'failed_auth' ? '請重新登入原帳號後同步。'
    : writePaused ? '來源服務已暫停寫入；待辦仍保留在本機。服務恢復後，請以原帳號重試。'
      : needsWorkspace ? '請先到主程式完成帳號與工作台設定，再回來重試。'
      : needsErrorVerification ? '請以原帳號重新確認同步結果；原任務仍保留在本機。'
      : canRetry ? '同步多次失敗，待辦仍保留在本機。' : '同步結果需要查證，待辦仍保留在本機。';
  recovery.hidden = false;
  recovery.dataset.compact = 'false';
  recoveryContent.hidden = false;
  recoveryContent.innerHTML = `<strong>${writePaused ? '寫入暫停' : '同步未完成'}</strong><span>${escapeHtml(record.title)}</span><span>${explanation}</span><div class="quick-task-actions">${record.state === 'failed_auth' ? '<button type="button" data-recovery-login="true">重新登入</button>' : ''}${needsWorkspace ? '<button type="button" data-workbench="true">前往工作台</button>' : ''}${canRetry ? `<button type="button" data-retry="true">${writePaused ? '恢復後重試' : needsErrorVerification ? '重新確認' : '重試'}</button>` : ''}<button type="button" data-back="true">返回</button></div>`;
  recoveryDetails.open = true;
  if (record.state === 'failed_auth' && isHttpBackend && rememberedDeviceEnabled) recoveryContent.append(createRememberDeviceChoice());
  recoveryContent.querySelector<HTMLButtonElement>('[data-recovery-login]')?.addEventListener('click', () => {
    void getAuthApi().then(auth => auth.startQuickGoogleSignIn(new URL('/quick-task/', window.location.origin).toString(), rememberDeviceOnLogin, true))
      .catch(() => setMessage('目前無法登入，待辦仍保留在本機。'));
  });
  recoveryContent.querySelector<HTMLButtonElement>('[data-workbench]')?.addEventListener('click', () => {
    window.location.assign(getWorkbenchUrl(window.location.origin));
  });
  recoveryContent.querySelector<HTMLButtonElement>('[data-retry]')?.addEventListener('click', event => {
    const button = event.currentTarget as HTMLButtonElement;
    button.disabled = true;
    void (async () => {
      const auth = await getAuthApi();
      const snapshot = await auth.loadQuickSession();
      const verified = snapshot ? await auth.verifyQuickSession(snapshot) : null;
      if (!verified || verified.accountId !== record.accountId) {
        setMessage('請先登入原帳號，再重試這筆待辦。');
        return;
      }
      const retried = await retryQuickCapture(record.captureId, verified.accountId);
      if (retried) await verifyAndFlush(verified);
      await renderRecovery();
    })().catch(() => setMessage('重試未完成，待辦仍保留在本機。')).finally(() => { button.disabled = false; });
  });
  recoveryContent.querySelector<HTMLButtonElement>('[data-back]')?.addEventListener('click', () => {
    recoveryCaptureId = null;
    recoveryDetails.open = false;
  });
};

const escapeHtml = (value: string) => value.replace(/[&<>"']/gu, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char] ?? char));

const renderSuccess = (record: QuickCaptureRecord, synced: boolean) => {
  success.hidden = false;
  success.innerHTML = `<strong>${synced ? '已建立' : isQuickCaptureWritePaused(record) ? '寫入暫停，已保留' : '已記下，待同步'}</strong><span>${escapeHtml(record.title)}</span>`;
};

const digest = async (value: string) => {
  const bytes = new TextEncoder().encode(value);
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
};

const beginClaim = async (captureId: string, interactionRevision: number) => {
  if (claimInFlight) return;
  const isCurrentInteraction = () => !recovery.hidden && recoveryDetails.open
    && recoveryInteractionRevision === interactionRevision;
  claimInFlight = true;
  try {
    const auth = await getAuthApi();
    if (!isCurrentInteraction()) return;
    const snapshot = await auth.loadQuickSession();
    if (!isCurrentInteraction()) return;
    const verified = snapshot ? await auth.verifyQuickSession(snapshot) : null;
    if (!isCurrentInteraction()) return;
    if (!verified) {
      setMessage(snapshot ? '目前無法確認登入狀態，請連線後再試。' : '');
      if (!snapshot) authStatus.querySelector<HTMLButtonElement>('button')?.focus();
      return;
    }
    const nonceBytes = crypto.getRandomValues(new Uint8Array(16));
    const nonce = Array.from(nonceBytes, byte => byte.toString(16).padStart(2, '0')).join('');
    const nonceHash = await digest(nonce);
    if (!isCurrentInteraction()) return;
    await putClaimIntent(captureId, nonceHash, Date.now() + 15 * 60_000);
    if (!isCurrentInteraction()) return;
    const latest = auth.getQuickAuthSnapshot();
    if (!isCurrentInteraction() || latest?.accountId !== verified.accountId || latest.authEpoch !== verified.authEpoch) return;
    authSnapshot = verified;
    pendingClaim = { captureId, nonceHash, accountId: verified.accountId, email: verified.email,
      authEpoch: verified.authEpoch, contextRevision: verified.contextRevision };
    setMessage('');
    await renderRecovery();
  } finally {
    claimInFlight = false;
    if (!recovery.hidden && recoveryDetails.open && recoveryContent.hidden
      && recoveryInteractionRevision !== interactionRevision) {
      void showNextRecovery(recoveryInteractionRevision);
    }
  }
};

const finishClaimFromUrl = async () => {
  const params = new URLSearchParams(window.location.search);
  const captureId = params.get('capture');
  const nonce = params.get('claim');
  if (!captureId || !nonce) return;
  claimInFlight = true;
  try {
    const auth = await getAuthApi();
    const snapshot = await auth.loadQuickSession().catch(() => null);
    if (!snapshot) { setMessage('登入尚未完成，請稍後再試。'); return; }
    const verified = await auth.verifyQuickSession(snapshot).catch(() => null);
    if (!verified) { setMessage('登入帳號無法驗證，原名稱仍保留在本機。'); return; }
    const hash = await digest(nonce);
    const record = await getQuickCapture(captureId);
    if (!record || !record.claimIntent || record.claimIntent.nonceHash !== hash || record.claimIntent.expiresAt < Date.now()) {
      setMessage('這筆登入恢復已失效，請從待處理入口明確恢復。');
      return;
    }
    const nextUrl = new URL(window.location.href);
    nextUrl.searchParams.delete('capture');
    nextUrl.searchParams.delete('claim');
    nextUrl.hash = '';
    history.replaceState(history.state, '', `${nextUrl.pathname}${nextUrl.search}${nextUrl.hash}`);
    authSnapshot = snapshot;
    pendingClaim = { captureId, nonceHash: hash, accountId: verified.accountId, email: verified.email,
      authEpoch: verified.authEpoch, contextRevision: verified.contextRevision };
    setAuthStatus(`已登入：${verified.email ?? 'ProJet 帳號'}，待確認同步`, false, true);
    setMessage('請在下方確認後，才會把這筆本機待辦連結到此帳號。');
    await renderRecovery();
  } catch {
    setMessage('登入恢復暫時失敗，原名稱仍保留在本機。');
  } finally {
    claimInFlight = false;
  }
};

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (voiceSession || isComposing || submitButton.disabled) return;
  const title = normalizeQuickTitle(titleInput.value);
  if (!isQuickTitleValid(title)) { setMessage('請輸入 1～500 個字元的任務名稱。'); titleInput.focus(); return; }
  submitButton.disabled = true;
  voiceButton.disabled = true;
  submitButton.setAttribute('aria-busy', 'true');
  localCommitInFlight = true;
  titleInput.readOnly = true;
  try {
    const draft = await draftEditor.flush();
    const offlineContext = await getQuickAuthContext().catch(() => null);
    const localAccountId = draft ? draft.accountId : offlineContext?.bindingAllowed ? offlineContext.accountId : null;
    if (localAccountId && (!offlineContext?.bindingAllowed || offlineContext.accountId !== localAccountId)) {
      throw new Error('PENDING_CAPTURE_ACCOUNT_CHANGED');
    }
    const pendingRecord = pendingLocalCommit?.record.title === title ? pendingLocalCommit.record : null;
    if (pendingRecord?.accountId && pendingRecord.accountId !== localAccountId) throw new Error('PENDING_CAPTURE_ACCOUNT_CHANGED');
    if (pendingRecord?.accountId && offlineContext?.accountId === pendingRecord.accountId) {
      pendingLocalCommit!.context = { revision: offlineContext.revision, projectRef: offlineContext.projectRef, accountId: offlineContext.accountId };
    }
    const record: QuickCaptureRecord = pendingRecord ?? {
      schemaVersion: 1,
      captureId: draft?.captureId ?? currentRecord?.captureId ?? createQuickCaptureId(),
      accountId: localAccountId,
      title,
      workspaceHint: null,
      clientCreatedAt: Date.now(),
      updatedAt: Date.now(),
      state: localAccountId ? 'pending' : 'awaiting_auth',
      attemptCount: 0,
      nextAttemptAt: null,
      lastErrorCode: null,
      leaseId: null,
      leaseExpiresAt: null,
      claimIntent: null,
    };
    if (!pendingLocalCommit || pendingLocalCommit.record !== record) {
      pendingLocalCommit = { record, context: localAccountId && offlineContext
        ? { revision: offlineContext.revision, projectRef: offlineContext.projectRef, accountId: localAccountId } : undefined };
    }
    const committed = currentRecord && !draft
      ? await updateQuickCapture(currentRecord.captureId, { state: record.state, lastErrorCode: null, nextAttemptAt: null, leaseId: null, leaseExpiresAt: null })
      : await commitQuickCapture(record, pendingLocalCommit.context, () => true, draft?.localDraft?.revision);
    if (!committed) throw new Error('IDB_UPDATE_FAILED');
    currentRecord = committed;
    pendingLocalCommit = null;
    draftEditor.submitted(committed.captureId);
    titleInput.value = '';
    setMessage('');
    renderSuccess(committed, false);
  } catch (error) {
    setMessage(error instanceof Error && error.message === 'IDB_READBACK_FAILED'
      ? '無法確認是否已記下，請重試；會確認同一筆任務，不會重複建立。'
      : error instanceof Error && error.message === 'PENDING_CAPTURE_ACCOUNT_CHANGED'
        ? '這筆待辦先前的保存尚未確認；請恢復原登入帳號後再重試，任務名稱會保留。'
        : '目前無法記下，請稍後重試。');
  } finally {
    submitButton.removeAttribute('aria-busy');
    localCommitInFlight = false;
    titleInput.readOnly = false;
    submitButton.disabled = false;
    voiceButton.disabled = false;
    if (authSnapshot) void verifyAndFlush(authSnapshot);
    await renderRecovery();
  }
});

voiceButton.addEventListener('click', () => {
  if (voiceSession) { voiceSession.stop(); return; }
  voiceSession = startVoiceCapture(titleInput, {
    onState: state => {
      voiceButton.dataset.listening = state === 'listening' ? 'true' : 'false';
      voiceButton.querySelector('span:last-child')!.textContent = state === 'listening' ? '停止' : '語音';
      if (state === 'fallback') {
        voiceSession = null;
        setMessage('請點名稱欄，再點鍵盤麥克風。');
      }
      if (state === 'listening') setMessage('正在聆聽，說完後可繼續編輯。');
      if (state === 'idle') { voiceSession = null; setMessage('語音已加入名稱，可繼續編輯。'); }
    },
    onValue: (value, caret) => { titleInput.value = value; titleInput.setSelectionRange(caret, caret); draftEditor.checkpoint(); },
  });
});

titleInput.addEventListener('compositionstart', () => { isComposing = true; });
titleInput.addEventListener('compositionend', () => { isComposing = false; });

titleInput.addEventListener('input', () => {
  if (!titleInput.value.trim()) void renderRecovery();
  else {
    recoveryRenderRevision += 1;
    hideRecovery();
  }
});
titleInput.addEventListener('input', () => {
  if (currentRecord && titleInput.value !== currentRecord.title) {
    currentRecord = null;
    success.hidden = true;
  }
});

const held = isHttpBackend && installPendingLogout();
if (!held) enableControls();
const reloadSafetyReady = installReloadSafety();
const getPwaApi = installQuickPwaLifecycle(reloadSafetyReady);
const removeQuickInstallGuide = installQuickInstallGuide(document.querySelector<HTMLElement>('.quick-task-shell')!, { getPwaApi });
if (!held) void (async () => {
  const auth = await getAuthApi();
  await auth.completeQuickOAuthCallback().catch(() => {
    setMessage('登入驗證未完成；待辦仍保留在本機，請重新登入。');
  });
  authSnapshot = await auth.loadQuickSession().catch(() => null);
  if (isHttpBackend) updateDisplayedSession(authSnapshot);
  if (authSnapshot) setAuthStatus('正在確認登入狀態…', false);
  else if (isHttpBackend && auth.getQuickSessionLoadState() === 'unauthenticated' && fromPlatformLaunch()) {
    await auth.startQuickGoogleSignIn(new URL('/quick-task/', window.location.origin).toString(),false,false)
      .catch(() => showMissingQuickSession(auth.getQuickSessionLoadState()));
  } else showMissingQuickSession(auth.getQuickSessionLoadState());
  await draftEditor.refresh().catch(() => undefined);
  void removeExpiredCaptures().catch(() => undefined);
  await finishClaimFromUrl();
  await renderRecovery();
  const onAuthChange = (snapshot: typeof authSnapshot) => {
    updateDisplayedSession(snapshot);
    if (snapshot) {
      setAuthStatus('正在確認登入狀態…', false);
      void verifyAndFlush(snapshot);
    } else {
      clearRetryTimer();
      showMissingQuickSession(auth.getQuickSessionLoadState());
      voiceSession?.abort();
      voiceSession = null;
      void renderRecovery();
    }
  };
  let subscription = await auth.subscribeQuickAuth(onAuthChange);
  let resuming = false;
  const resumePage = async () => {
    if (pageActive || resuming) return;
    resuming = true;
    try {
      subscription = await auth.subscribeQuickAuth(onAuthChange);
      pageActive = true;
      cleanupTimer = window.setInterval(() => { void removeExpiredCaptures().catch(() => undefined); }, 24 * 60 * 60 * 1000);
      authRetryCount = 0;
      await refreshAuthAndSync();
    } finally { resuming = false; }
  };
  const retryAndCleanup = () => {
    if (pageActive && document.visibilityState === 'visible') {
      authRetryCount = 0;
      void removeExpiredCaptures().catch(() => undefined);
      if (authSnapshot) void verifyAndFlush(authSnapshot);
      else void refreshAuthAndSync();
    }
  };
  const onOnline = () => { if (pageActive && document.visibilityState === 'visible') { authRetryCount = 0; void refreshAuthAndSync(); } };
  const onOffline = () => clearRetryTimer();
  window.addEventListener('online', onOnline);
  window.addEventListener('offline', onOffline);
  const onPageShow = () => { if (!pageActive) void resumePage(); else retryAndCleanup(); };
  const stopAgentStatus = watchAgentStatus();
  window.addEventListener('pagehide', event => { if (!event.persisted) stopAgentStatus(); });
  window.addEventListener('pageshow', onPageShow);
  document.addEventListener('visibilitychange', retryAndCleanup);
  cleanupTimer = window.setInterval(() => { void removeExpiredCaptures().catch(() => undefined); }, 24 * 60 * 60 * 1000);
  window.addEventListener('pagehide', event => {
    pageActive = false;
    subscription.unsubscribe();
    auth.bumpQuickAuthEpoch();
    window.clearInterval(cleanupTimer);
    clearRetryTimer();
    if (event.persisted) return;
    window.removeEventListener('online', onOnline);
    window.removeEventListener('offline', onOffline);
    window.removeEventListener('pageshow', onPageShow);
    document.removeEventListener('visibilitychange', retryAndCleanup);
  });
  if (authSnapshot) void verifyAndFlush(authSnapshot);
})().catch(() => {
  claimInFlight = false;
  setMessage('快速輸入已就緒；登入同步稍後可再試。');
});
if (!held) void renderRecovery();
