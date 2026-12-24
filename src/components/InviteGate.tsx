import { useEffect, useRef, useState, type ReactNode } from 'react';
import useAuthStore from '../store/useAuthStore';
import useBoardStore from '../store/useBoardStore';
import { httpApiClient, httpCollaborationService, httpDomainReadService, httpSessionService } from '../services/httpApi/backend';
import { HttpApiError } from '../services/httpApi/httpApiClient';
import { BOARD_INVITE_TOKEN_PARAM } from '../utils/boardInviteToken';

type Target = { workspaceId: string; boardId: string };
type Result = { message?:string; sender?:string; title?:string; status: 'pending' | 'expired' | 'revoked' } | ({ status: 'accepted' } & Target);
type Action = 'accept' | 'check' | 'refresh' | 'switch' | 'approved';
type Notice = { message: string; action?: Action };

function failure(error: unknown): Notice {
  if (error instanceof HttpApiError && error.status === 401) {
    return { message: '登入已失效，請重新登入以繼續加入看板。', action: 'refresh' };
  }
  const code = error instanceof HttpApiError ? error.code : '';
  switch (code) {
    case 'EXTERNAL_APPROVAL_PENDING':
      return { message: '您的外部協作申請正在等待 OrgMaster 管理員核准。核准後，請點選下方按鈕加入看板。', action: 'approved' };
    case 'RESOURCE_NOT_FOUND':
      return { message: '目前帳號找不到這份邀請。請確認登入信箱與邀請連結是否正確。', action: 'switch' };
    case 'ACCESS_DENIED':
      return { message: '請使用受邀信箱登入。若為外部協作者，請確認邀請人已建立外部邀請。', action: 'switch' };
    case 'DB_BUSY':
      return { message: '登入或邀請仍在處理中，請稍候再確認。', action: 'check' };
    default:
      return { message: '無法確認邀請結果。請先重新查詢狀態。', action: 'check' };
  }
}

export default function InviteGate({ children }: { children: ReactNode }) {
  const user = useAuthStore(s => s.user);
  const [opened, setOpened] = useState(false);
  const params = new URLSearchParams(window.location.search);
  const token = params.get(BOARD_INVITE_TOKEN_PARAM);
  const workspaceId = params.get('invitedWorkspace');
  const boardId = params.get('invitedBoard');
  if (opened || !user || (!params.has(BOARD_INVITE_TOKEN_PARAM) && !(workspaceId && boardId))) return children;
  return <Invitation onOpen={() => setOpened(true)} key={user.uid} uid={user.uid} email={user.email} token={token}
    target={workspaceId && boardId ? { workspaceId, boardId } : null} />;
}

function Invitation({ uid, email, token, target, onOpen }: {
  onOpen: () => void;
  uid: string; email?: string | null; token: string | null; target: Target | null;
}) {
  const [letter,setLetter] = useState<Result|null>(null);
  const [notice, setNotice] = useState<Notice>({ message: '正在確認邀請…' });
  const [busy, setBusy] = useState(true);
  const running = useRef(false);
  const resumed = useRef(false);
  const accepted = useRef(token === null ? target : null);
  const current = () => useAuthStore.getState().user?.uid === uid;

  async function login(select: boolean) {
    const destination = new URL(window.location.href);
    destination.searchParams.delete('inviteLogin');
    const path = destination.pathname + destination.search;
    const user = useAuthStore.getState().user;
    const remember = !select && user && 'rememberedDevice' in user && user.rememberedDevice === true;
    const url = await httpSessionService.startLogin('main', path, AbortSignal.timeout(30000), !!remember, select);
    if (current()) window.location.assign(url);
  }

  async function openBoard(destination: Target, fresh: boolean) {
    // Discard the bearer link before starting a new session. IDs only select an authorized board.
    accepted.current = destination;
    const query = new URLSearchParams({ invitedWorkspace: destination.workspaceId, invitedBoard: destination.boardId });
    window.history.replaceState(null, '', '/?' + query);
    if (!fresh) {
      const workspaces = await httpDomainReadService.listWorkspaces(AbortSignal.timeout(30000)).catch(error => {
        if (error instanceof HttpApiError && [401, 403].includes(error.status)) throw error;
        return null;
      });
      if (!workspaces) {
        setNotice({ message: '暫時無法讀取看板，請確認網路後重試。', action: 'check' });
        return;
      }
      if (!current()) return;
      if (workspaces.some(w => w.id === destination.workspaceId && w.boards.some(b => b.id === destination.boardId))) {
        const store = useBoardStore.getState();
        store.setActiveWorkspace(destination.workspaceId);
        store.setActiveBoard(destination.boardId);
        store.setView('board');
        window.history.replaceState(null, '', '/');
        onOpen();
        return;
      }
    }
    if (fresh) {
      setNotice({ message: '已接受邀請，正在更新看板權限…' });
      await login(false);
    } else {
      setNotice({ message: '目前帳號尚未取得此看板的存取權。請重新登入，或請邀請人確認權限。', action: 'refresh' });
    }
  }

  async function run(action: Action) {
    if (running.current || !current()) return;
    running.current = true;
    setLetter(null);
    setBusy(true);
    try {
      if (action === 'switch' || action === 'refresh') {
        setNotice({ message: '正在前往登入頁面…' });
        return await login(action === 'switch');
      }
      if (action === 'approved') setNotice({ message: '正在確認核准結果…' });
      if (action === 'check') setNotice({ message: '正在重新確認…' });
      if (accepted.current && (token === null || action === 'check')) return await openBoard(accepted.current, false);
      if (!token || token.length < 16 || token.length > 512) {
        setNotice({ message: '邀請連結不完整，請向邀請人索取完整連結。' });
        return;
      }
      const { data } = await httpApiClient.request<{ data: Result }>('/api/v1/invites:letter', {
        method: 'POST', body: { token }, signal: AbortSignal.timeout(30000),
      });
      if (!current()) return;
      setLetter(data.status==='pending'?data:null);
      if (data.status === 'expired' || data.status === 'revoked') {
        setNotice({ message: data.status === 'expired' ? '邀請已過期，請邀請人重新邀請。' : '邀請已撤回，請聯絡邀請人。' });
      } else if (data.status === 'accepted') {
        setNotice({ message: '已接受此邀請，正在確認看板權限…' });
        await openBoard(data, false);
      } else if (data.status === 'pending' && (action === 'accept' || action === 'approved')) {
        const invite = await httpCollaborationService.acceptInvite({ token, userId: uid, email: email ?? null }, AbortSignal.timeout(45000));
        if (current()) await openBoard(invite, true);
      } else if (data.status === 'pending') {
        setNotice({ message: '邀請尚未接受。', action: 'accept' });
      } else throw new Error('Invalid invitation status');
    } catch (error) {
      if (!current()) return;
      setLetter(null);
      if (action === 'switch' || action === 'refresh' || !new URLSearchParams(location.search).has(BOARD_INVITE_TOKEN_PARAM)) {
        setNotice({ message: '未完成登入或權限更新，請稍候再試。', action: action === 'switch' ? 'switch' : 'refresh' });
      } else setNotice(failure(error));
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  useEffect(() => {
    // Schedule once even under StrictMode effect replay.
    const retryLogin = new URLSearchParams(location.search).get('inviteLogin') === 'retry';
    const timer = window.setTimeout(() => {
      if (retryLogin) {
        setNotice({ message: '登入已取消或逾時，請重新登入。', action: 'refresh' });
        setBusy(false);
      } else void run('check');
    }, 0);
    const back = (event: PageTransitionEvent) => {
      if (event.persisted) setNotice({ message: '登入未完成，請重新登入。', action: 'refresh' });
    };
    window.addEventListener('pageshow', back);
    return () => { clearTimeout(timer); window.removeEventListener('pageshow', back); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const action = notice.action;
  useEffect(() => {
    if (busy || action !== 'check' || resumed.current) return;
    // One read-only recovery per invitation. Never replay acceptance or login.
    const resume = () => {
      if (resumed.current || running.current || !current()) return;
      resumed.current = true;
      void run('check');
    };
    window.addEventListener('online', resume);
    return () => window.removeEventListener('online', resume);
  });

  return <main className="viewport-page flex items-center justify-center bg-slate-900 text-white">
    <section className="w-[calc(100%-2rem)] max-w-md rounded-2xl bg-slate-800 p-6">
      <h1 className="text-xl font-bold">看板邀請</h1>
      <p className="my-3 break-all text-sm text-teal-300">{email}</p>
      {letter?.status==='pending' && <div className="mb-4 max-h-[40dvh] overflow-y-auto break-words">
        <p>{letter.sender || 'ProJet 使用者'} 邀請您加入{letter.title || '看板'}。</p>
        {letter.message && <p className="mt-3 whitespace-pre-wrap rounded-md bg-slate-700 p-3" dir="auto">{letter.message}</p>}
      </div>}
      <p role="status" className="mb-4">{notice.message}</p>
      {!busy && <>
        {action && <button type="button" className="w-full rounded-lg bg-teal-700 p-3" onClick={() => void run(action)}>
          {{ check: accepted.current ? '重試開啟看板' : '重新查詢狀態', approved: '核准後重試加入', accept: '接受邀請', refresh: '重新登入', switch: '切換帳號' }[action]}
        </button>}
        {action && action !== 'switch' && <button className="w-full p-3" onClick={() => void run('switch')}>切換帳號</button>}
        <a className="block p-3 text-center underline" href="/">回到 ProJet</a>
      </>}
    </section>
  </main>;
}
