import React from 'react';
import { BoardHandoff } from './BoardHandoff';
import {
  Check,
  Clock,
  Copy,
  Link2,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useBoardPermissions } from '../hooks/useBoardPermissions';
import { useMemberStore } from '../store/useMemberStore';
import useBoardStore from '../store/useBoardStore';
import useAuthStore from '../store/useAuthStore';
import { filterReadIdentity } from '../features/taskFilters/optionSource';
import { toast } from '../store/useToastStore';
import { boardInviteService, dataBackend } from '../services/dataBackend';
import {
  type BoardInvite,
  type BoardMember,
  type BoardRolePermissionMatrix,
  type CollaborationRole,
  type PermissionCapability,
  type WorkspaceMember,
  normalizeBoardRolePermissionMatrix,
} from '../types';
import { isPrimaryPointerActivation } from '../interactions/pointerActivation';
import { BOARD_PERMISSION_ROWS as PERMISSION_ROWS } from './boardPermissionRows';
import {
  buildBoardInviteUrl,
  generateBoardInviteToken,
  hashBoardInviteToken,
  isLocalBoardInviteUrl,
} from '../utils/boardInviteToken';

type ShareTab = 'members' | 'requests';
type BoardMembersPanelMode = 'embedded';

type BoardMembersPanelProps = {
  mode?: BoardMembersPanelMode;
};

type BoardShareDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

const ROLE_LABELS: Record<CollaborationRole, string> = {
  owner: '擁有者',
  admin: '系統管理員',
  project_manager: '專案負責人',
  member: '成員',
  viewer: '檢視者',
};

const ROLE_OPTIONS: CollaborationRole[] = ['owner', 'admin', 'project_manager', 'member', 'viewer'];
const INVITE_ROLE_OPTIONS: CollaborationRole[] = ['admin', 'project_manager', 'member', 'viewer'];
const DEFAULT_INVITE_ROLE: CollaborationRole = 'member';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const getMemberLabel = (member: Pick<BoardMember | WorkspaceMember, 'userId' | 'profile'>) =>
  member.profile?.displayName || member.profile?.email || member.userId;

const getMemberEmail = (member: Pick<BoardMember | WorkspaceMember, 'userId' | 'profile'>) =>
  member.profile?.email || member.userId;

const getMemberInitial = (member: Pick<BoardMember | WorkspaceMember, 'userId' | 'profile'>) =>
  getMemberLabel(member).trim().slice(0, 1).toUpperCase() || '?';

const hasBoardCapability = (
  rolePermissions: BoardRolePermissionMatrix,
  role: CollaborationRole,
  capability: PermissionCapability
) => rolePermissions[role].includes(capability);

const formatDate = (value?: number) => {
  if (!value) return '-';
  return new Intl.DateTimeFormat('zh-TW', {
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value));
};

const canConfigureRolePermissionsFromAccess = (
  currentBoardAccess: ReturnType<typeof useMemberStore.getState>['currentBoardAccess']
) =>
  currentBoardAccess?.canConfigureRolePermissions ?? (currentBoardAccess?.workspaceRole === 'owner'
  || currentBoardAccess?.workspaceRole === 'admin'
  || currentBoardAccess?.boardRole === 'owner'
  || currentBoardAccess?.boardRole === 'admin');

const useBoardMemberPanelState = () => {
  const activeWorkspaceId = useBoardStore(state => state.activeWorkspaceId);
  const activeBoardId = useBoardStore(state => state.activeBoardId);
  const boardMembers = useMemberStore(state => state.boardMembers);
  const boardRolePermissions = useMemberStore(state => state.boardRolePermissions);
  const currentBoardAccess = useMemberStore(state => state.currentBoardAccess);
  const loading = useMemberStore(state => state.loading);
  const loadMembers = useMemberStore(state => state.loadMembers);
  const inviteBoardMember = useMemberStore(state => state.inviteBoardMember);
  const removeBoardMember = useMemberStore(state => state.removeBoardMember);
  const updateBoardRolePermissions = useMemberStore(state => state.updateBoardRolePermissions);
  const { canManageBoardMembers } = useBoardPermissions();

  return {
    activeWorkspaceId,
    activeBoardId,
    boardMembers,
    boardRolePermissions,
    currentBoardAccess,
    loading,
    loadMembers,
    inviteBoardMember,
    removeBoardMember,
    updateBoardRolePermissions,
    canManageBoardMembers,
    canConfigureRolePermissions: canConfigureRolePermissionsFromAccess(currentBoardAccess),
  };
};

export const BoardShareDialog: React.FC<BoardShareDialogProps> = (props) => {
  const identity = useAuthStore(state => filterReadIdentity(state.user));
  const workspaceId = useBoardStore(state => state.activeWorkspaceId);
  const boardId = useBoardStore(state => state.activeBoardId);
  return <ScopedBoardShareDialog key={JSON.stringify([identity, workspaceId, boardId])} {...props} />;
};

const ScopedBoardShareDialog: React.FC<BoardShareDialogProps> = ({ open, onOpenChange }) => {
  const {
    activeWorkspaceId,
    activeBoardId,
    boardMembers,
    loading,
    loadMembers,
    inviteBoardMember,
    removeBoardMember,
    canManageBoardMembers,
  } = useBoardMemberPanelState();
  const currentAccess = useMemberStore(state => state.currentBoardAccess);
  const canInviteExternal = currentAccess?.canInviteExternal ??
    (currentAccess?.workspaceRole === 'owner' || currentAccess?.boardRole === 'owner');
  const colleagues = useMemberStore(state=>state.workspaceMembers)
  const optionsId = React.useId()
  const [message,setMessage] = React.useState('');
  const [externalInvite, setExternalInvite] = React.useState(false);
  const activeBoard = useBoardStore(state => {
    const workspace = state.workspaces.find(item => item.id === state.activeWorkspaceId);
    return workspace?.boards.find(board => board.id === state.activeBoardId);
  });
  const [activeTab, setActiveTab] = React.useState<ShareTab>('members');
  const [inviteEmail, setInviteEmail] = React.useState('');
  const [inviteRole, setInviteRole] = React.useState<CollaborationRole>(DEFAULT_INVITE_ROLE);
  const [pendingInvites, setPendingInvites] = React.useState<BoardInvite[]>([]);
  const [withdrawals, setWithdrawals] = React.useState<BoardInvite[]>([]);
  const [pendingInvitesLoading, setPendingInvitesLoading] = React.useState(false);
  const [pendingInvitesError, setPendingInvitesError] = React.useState(false);
  const [inviteLoading, setInviteLoading] = React.useState(false);
  const [recentInviteLinks, setRecentInviteLinks] = React.useState<Record<string, { url: string; version: number | undefined }>>({});
  const [inviteReadAt, setInviteReadAt] = React.useState(0);
  const [notificationPending, setNotificationPending] = React.useState(false);
  const [latestInviteId, setLatestInviteId] = React.useState<string | null>(null);
  const inputRef = React.useRef<HTMLInputElement | null>(null);
  const scopeMounted = React.useRef(true);
  const pendingRead = React.useRef(0);
  React.useEffect(() => {
    scopeMounted.current = true;
    return () => { scopeMounted.current = false; pendingRead.current += 1; };
  }, []);

  const latestInvite = latestInviteId
    ? pendingInvites.find(invite => invite.id === latestInviteId) ?? null
    : null;
  const latestInviteLink = latestInviteId ? recentInviteLinks[latestInviteId]?.url : undefined;
  const inviteDisabledReason = !canManageBoardMembers
    ? '你沒有管理看板成員的權限。'
    : '';

  const loadPendingInvites = React.useCallback(async () => {
    const revision = ++pendingRead.current;
    if (!activeWorkspaceId || !activeBoardId) {
      setPendingInvites([]);
      return;
    }
    setPendingInvitesLoading(true);
    setPendingInvitesError(false);
    try {
      const invites = await boardInviteService.listPending(activeWorkspaceId, activeBoardId);
      if (!scopeMounted.current || revision !== pendingRead.current) return;
      setInviteReadAt(Date.now());
      setWithdrawals(invites.filter(row => row.withdrawalPending));
      setPendingInvites(invites.filter(row => !row.withdrawalPending));
      setRecentInviteLinks(current => Object.fromEntries(invites.flatMap(row => {
        const saved = current[row.id];
        return saved && saved.version === row.linkVersion ? [[row.id, saved]] : [];
      })));
    } catch (error) {
      if (!scopeMounted.current || revision !== pendingRead.current) return;
      console.warn('[BoardShareDialog] failed to load pending invites:', error);
      setPendingInvitesError(true);
    } finally {
      if (scopeMounted.current && revision === pendingRead.current) setPendingInvitesLoading(false);
    }
  }, [activeBoardId, activeWorkspaceId]);

  React.useEffect(() => {
    if (!open || !activeWorkspaceId || !activeBoardId) return;
    void loadMembers(activeWorkspaceId, activeBoardId);
    void loadPendingInvites();
    window.setTimeout(() => inputRef.current?.focus(), 0);
  }, [activeBoardId, activeWorkspaceId, loadMembers, loadPendingInvites, open]);

  React.useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || inviteLoading) return;
      setMessage('');
      setInviteEmail('');
      setExternalInvite(false);
      onOpenChange(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [inviteLoading, onOpenChange, open]);

  const closeDialog = () => {
    if (inviteLoading) return;
    setMessage('');
    setInviteEmail('');
    setExternalInvite(false);
    onOpenChange(false);
  };

  const handleInvite = async (existing?: BoardInvite) => {
    const email = existing?.email ?? inviteEmail.trim().toLowerCase();
    if (!activeWorkspaceId || !activeBoardId || !canManageBoardMembers || inviteLoading) return;
    if (!EMAIL_RE.test(email)) {
      toast.error('請輸入有效的電子郵件地址。');
      return;
    }

    try {
      const previous = existing ?? (dataBackend === 'http'
        ? pendingInvites.find(row => row.email.trim().toLowerCase() === email) : undefined);
      if (previous) {
        setActiveTab('requests');
        if (previous.expiresAt <= Date.now()) return void toast.error('邀請已過期，請撤回後重新建立。');
        if (previous.linkVersion === undefined || (!existing && (previous.defaultRole !== inviteRole
            || !!previous.external !== externalInvite))) {
          return void toast.error('此信箱已有待處理邀請。變更角色或邀請類別前，請先撤回原邀請。');
        }
        if (previous.external && !canInviteExternal) return void toast.error('請由看板擁有者重新產生外部邀請。');
        if (!window.confirm(`確定為 ${email}（${ROLE_LABELS[previous.defaultRole]}）重新產生連結？舊連結將立即失效，原信件內容、期限與審核狀態不變。`)) return;
      }
      setInviteLoading(true);
      const token = generateBoardInviteToken();
      const createdInvite = await boardInviteService.create(activeWorkspaceId, activeBoardId, {
        email,
        ...(!previous && dataBackend === 'http' && message.trim() ? {message:message.trim()} : {}),
        tokenHash: await hashBoardInviteToken(token),
        defaultRole: previous?.defaultRole ?? inviteRole,
        ...(dataBackend === 'http' && (previous ? previous.external : externalInvite) ? { external: true } : {}),
        ...(previous ? { rotate: { id: previous.id, version: previous.linkVersion! } } : {}),
        expiresAt: previous?.expiresAt ?? Date.now() + 7 * 24 * 60 * 60 * 1000,
      });
      if (!scopeMounted.current) return;
      const inviteUrl = buildBoardInviteUrl(token);
      setRecentInviteLinks(current => ({ ...current, [createdInvite.id]: { url: inviteUrl, version: createdInvite.linkVersion } }));
      setLatestInviteId(createdInvite.id);
      // The create response is authoritative even if the list refresh is slow or fails.
      setPendingInvites(rows => [createdInvite, ...rows.filter(row => row.id !== createdInvite.id)]);
      if (!previous) setMessage('');
      setInviteEmail('');
      setActiveTab('requests');
      setNotificationPending(!!createdInvite.externalNotificationPending);
      void loadPendingInvites();
    } catch (error) {
      if (!scopeMounted.current) return;
      const message = error instanceof Error ? error.message : '';
      if (dataBackend === 'http') {
        setActiveTab('requests');
        await loadPendingInvites();
        toast.error(message.includes('DOMAIN_DATA_INVALID')
          ? '邀請資料有衝突或已變更，請確認待處理邀請及有效期限。'
          : '未能確認邀請結果，請先查看待處理邀請。');
      } else toast.error(message || '無法建立看板邀請。');
    } finally {
      if (scopeMounted.current) setInviteLoading(false);
    }
  };

  const handleCopyInviteLink = async (invite: BoardInvite) => {
    const link = recentInviteLinks[invite.id]?.url;
    if (!link) {
      toast.warning('此邀請的安全連結只會在建立當次顯示。請撤回後重新分享。');
      return;
    }

    try {
      await navigator.clipboard.writeText(link);
      toast.success(isLocalBoardInviteUrl(link)
        ? '已複製本機測試邀請連結。'
        : '已複製邀請連結。');
    } catch {
      window.prompt('請手動複製這個連結，傳給受邀者。', link);
    }
  };

  const handleRevokeInvite = async (invite: BoardInvite) => {
    if (!activeWorkspaceId || !activeBoardId || !canManageBoardMembers || inviteLoading) return;

    try {
      setInviteLoading(true);
      const receipt = await boardInviteService.revoke(activeWorkspaceId, activeBoardId, invite.id);
      if (!scopeMounted.current) return;
      setRecentInviteLinks(current => {
        const next = { ...current };
        delete next[invite.id];
        return next;
      });
      if (latestInviteId === invite.id) setLatestInviteId(null);
      if (invite.withdrawalPending) {
        if (receipt?.externalNotificationPending) toast.warning('尚未確認資格撤回，請稍後再試。');
        else toast.success('已撤回這筆看板資格。');
        await loadPendingInvites();
        return;
      }
      if (receipt?.externalNotificationPending) {
        toast.warning('連結已失效，OrgMaster 尚未收到撤回通知。可再次按撤回重送。');
        return;
      }
      toast.success('已刪除邀請連結。');
      await loadPendingInvites();
    } catch {
      if (scopeMounted.current) toast.error(invite.withdrawalPending ? '無法撤回這筆資格。' : '無法刪除邀請連結。');
    } finally {
      if (scopeMounted.current) setInviteLoading(false);
    }
  };

  const handleRoleChange = async (member: BoardMember, role: CollaborationRole) => {
    if (!activeWorkspaceId || !activeBoardId || !canManageBoardMembers || member.role === 'owner') return;

    try {
      await inviteBoardMember(activeWorkspaceId, activeBoardId, member.userId, role);
      toast.success('已更新看板角色。');
    } catch {
      toast.error('無法更新看板角色。');
    }
  };

  const handleRemove = async (member: BoardMember) => {
    if (!activeWorkspaceId || !activeBoardId || !canManageBoardMembers || member.role === 'owner') return;

    try {
      const pending = await removeBoardMember(activeWorkspaceId, activeBoardId, member.userId);
      if (!scopeMounted.current) return;
      if (pending) {
        toast.warning('已移除看板成員，外部資格撤回尚未確認。');
        await loadPendingInvites();
        return;
      }
      toast.success('已移除看板成員。');
    } catch {
      toast.error('無法移除看板成員。');
    }
  };

  if (!open || !activeBoardId) return null;

  return (
    <div
      className="viewport-layer fixed inset-0 z-[10040] flex items-start justify-center bg-slate-950/45 px-3 py-8 sm:items-center sm:py-4"
      role="presentation"
      data-board-share-backdrop="true"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && isPrimaryPointerActivation(event)) closeDialog();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="board-share-title"
        className="flex max-h-[calc(100vh-4rem)] w-full max-w-[660px] flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-2xl"
        data-board-share-dialog
        data-board-share-loading={inviteLoading ? 'true' : undefined}
      >
        <header className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
          <div className="min-w-0">
            <h2 id="board-share-title" className="text-xl font-semibold text-slate-900">
              分享看板
            </h2>
            <p className="mt-1 truncate text-sm text-slate-500">
              {activeBoard?.title || '目前看板'}
            </p>
          </div>
          <button
            type="button"
            onClick={closeDialog}
            disabled={inviteLoading}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-800"
            aria-label="關閉分享看板"
          >
            <X size={18} />
          </button>
        </header>

        <div className="overflow-y-auto px-5 py-4">
          {dataBackend === 'http' && canInviteExternal && (
            <label className="mb-3 flex items-center gap-2 text-sm">
              <input type="checkbox" checked={externalInvite} disabled={inviteLoading}
                onChange={event => setExternalInvite(event.target.checked)} />
              邀請外部協作者（需 OrgMaster 管理員核准）
            </label>
          )}
          {dataBackend === 'http' && <label className="mb-3 block text-sm text-slate-700">
            <span className="flex justify-between"><span>邀請內容（選填）</span><span className="text-xs text-slate-500">{message.length} / 500</span></span>
            <textarea className="mt-1 w-full resize-y rounded-md border border-slate-300 px-3 py-2" rows={2}
              aria-label="邀請內容" maxLength={500} placeholder="告訴對方為什麼邀請他加入…"
              disabled={!canManageBoardMembers || inviteLoading} value={message} onChange={e=>setMessage(e.target.value)}/>
          </label>}
          <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_132px_auto]">
            <input
              ref={inputRef}
              type="email" list={optionsId}
              value={inviteEmail}
              disabled={!canManageBoardMembers || inviteLoading}
              onChange={(event) => setInviteEmail(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  void handleInvite();
                }
              }}
              className="h-11 min-w-0 rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-800 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-100 disabled:text-slate-400"
              placeholder="輸入姓名或完整電子信箱"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              aria-label="電子郵件地址或名稱"
              data-board-share-invite-email="true"
            />
            <datalist id={optionsId}>
              {colleagues.filter(m=>m.workspaceId===activeWorkspaceId && m.status==='active' && m.profile?.email && !boardMembers.some(b=>b.userId===m.userId)).map(m=>
                <option key={m.userId} value={m.profile!.email!}>{m.profile?.displayName}</option>)}
            </datalist>
            <select
              value={inviteRole}
              disabled={!canManageBoardMembers || inviteLoading}
              onChange={(event) => setInviteRole(event.target.value as CollaborationRole)}
              className="h-11 rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 disabled:bg-slate-100 disabled:text-slate-400"
              aria-label="邀請角色"
            >
              {INVITE_ROLE_OPTIONS.map(role => (
                <option key={role} value={role}>{ROLE_LABELS[role]}</option>
              ))}
            </select>
            <button
              type="button"
              disabled={!canManageBoardMembers || inviteLoading || !inviteEmail.trim()}
              onClick={() => void handleInvite()}
              className="inline-flex h-11 items-center justify-center rounded-md bg-blue-600 px-4 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300"
              data-board-share-submit
            >
              {inviteLoading ? '處理中…' : '送出邀請'}
            </button>
          </div>

          {inviteDisabledReason ? (
            <div className="mt-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
              {inviteDisabledReason}
            </div>
          ) : null}

          {latestInvite && <div className="mt-4 flex flex-col gap-3 rounded-md border border-slate-200 bg-slate-50 px-3 py-3 sm:flex-row sm:items-center">
            <div className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-md bg-white text-slate-500 sm:inline-flex">
              <Link2 size={18} />
            </div>
            <div className="min-w-0 flex-1">
              <div role="status" className="text-sm font-semibold text-slate-800">
                邀請已建立
              </div>
              <div className="text-xs text-slate-600">{latestInvite.email} 可從通知中心或邀請連結回覆。</div>
              {latestInvite && notificationPending && (
                <p role="alert" className="mt-1 text-xs leading-5 text-amber-800">
                  邀請已建立。審核通知尚未送達，受邀者接受邀請時會再次送出。
                </p>
              )}
              {latestInviteLink && isLocalBoardInviteUrl(latestInviteLink) && (
                <p className="text-xs text-amber-800">本機測試連結僅限同一測試環境開啟。</p>
              )}
            </div>
            <div className="flex shrink-0 flex-wrap gap-2">
              {latestInvite && latestInviteLink && canManageBoardMembers && typeof navigator.share === 'function' && (
                <button type="button" disabled={inviteLoading}
                  className="h-11 rounded-md bg-teal-700 px-3 text-sm font-semibold text-white"
                  onClick={async () => {
                    try {
                      await navigator.share({ title: 'ProJet 看板邀請', url: latestInviteLink });
                    } catch (error) {
                      if (error instanceof Error && error.name === 'AbortError') return;
                      toast.warning('無法開啟分享選單，請改用複製連結。');
                    }
                  }}>分享連結</button>
              )}
              <button
                type="button"
                disabled={!latestInvite || !latestInviteLink || !canManageBoardMembers || inviteLoading}
                onClick={() => latestInvite && handleCopyInviteLink(latestInvite)}
                className="inline-flex h-11 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Copy size={15} />
                複製連結
              </button>
              {latestInvite && pendingInvitesError && <button
                type="button"
                disabled={!canManageBoardMembers || inviteLoading}
                onClick={() => latestInvite && handleRevokeInvite(latestInvite)}
                className="inline-flex h-11 items-center rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-600 hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-45"
              >
                撤回
              </button>}
            </div>
          </div>}

          {canManageBoardMembers && !pendingInvitesError && withdrawals.map(invite => (
            <div key={invite.id} className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded bg-amber-50 p-3 text-sm" role="status">
              <span className="break-all">已移除 {invite.email}，外部資格待撤回（{new Date(invite.acceptedAt!).toLocaleString()} 加入）</span>
              <button type="button" disabled={inviteLoading || pendingInvitesLoading} className="font-semibold text-amber-900 underline"
                onClick={() => handleRevokeInvite(invite)}>重試撤回資格</button>
            </div>
          ))}
          {dataBackend==='http' && currentAccess?.boardRole==='owner' && canManageBoardMembers && activeWorkspaceId && activeBoardId &&
            <BoardHandoff workspaceId={activeWorkspaceId} boardId={activeBoardId} members={boardMembers}/>}
          <div className="mt-5 border-b border-slate-200">
            <div className="flex gap-4">
              <button
                type="button"
                onClick={() => setActiveTab('members')}
                className={`border-b-2 px-0 pb-2 text-sm font-semibold ${
                  activeTab === 'members'
                    ? 'border-blue-600 text-blue-700'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                看板成員 <span className="ml-1 rounded bg-slate-100 px-1.5 py-0.5 text-xs">{boardMembers.length}</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('requests')}
                className={`border-b-2 px-0 pb-2 text-sm font-semibold ${
                  activeTab === 'requests'
                    ? 'border-blue-600 text-blue-700'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                待處理邀請 <span className="ml-1 rounded bg-slate-100 px-1.5 py-0.5 text-xs">{pendingInvitesLoading || pendingInvitesError ? '—' : pendingInvites.length}</span>
              </button>
            </div>
          </div>

          <div className="mt-3">
            {activeTab === 'members' ? (
              <MemberRows
                members={boardMembers}
                loading={loading}
                canManage={canManageBoardMembers}
                onRoleChange={handleRoleChange}
                onRemove={handleRemove}
              />
            ) : pendingInvitesLoading ? (
              <p role="status" className="text-sm text-slate-500"><span className="projet-wait">正在讀取邀請清單…</span></p>
            ) : pendingInvitesError ? (
              <div role="status" className="flex items-center gap-3 text-sm text-amber-700">
                <span>無法讀取邀請清單，請重試。</span>
                <button type="button" disabled={inviteLoading} onClick={() => void loadPendingInvites()}
                  className="rounded border border-slate-300 px-3 py-1 text-slate-700">重試</button>
              </div>
            ) : (
              <PendingInviteRows
                invites={pendingInvites}
                readAt={inviteReadAt}
                inviteLoading={inviteLoading}
                canManage={canManageBoardMembers}
                recentInviteLinks={recentInviteLinks}
                onRotate={handleInvite}
                onCopy={handleCopyInviteLink}
                onRevoke={handleRevokeInvite}
              />
            )}
          </div>
        </div>
      </section>
    </div>
  );
};

const MemberRows: React.FC<{
  members: BoardMember[];
  loading: boolean;
  canManage: boolean;
  onRoleChange: (member: BoardMember, role: CollaborationRole) => void;
  onRemove: (member: BoardMember) => void;
}> = ({ members, loading, canManage, onRoleChange, onRemove }) => {
  if (members.length === 0) {
    return (
      <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-4 text-sm text-slate-500">
        目前沒有看板成員。
      </div>
    );
  }

  return (
    <div className="space-y-2" data-board-share-members>
      {members.map(member => {
        const isOwner = member.role === 'owner';
        const disabled = !canManage || loading || isOwner;
        return (
          <div key={member.userId} className="flex items-center gap-3 rounded-md border border-slate-200 bg-white px-3 py-2">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-100 text-sm font-bold text-blue-700">
              {getMemberInitial(member)}
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-semibold text-slate-800">{getMemberLabel(member)}</div>
              <div className="truncate text-xs text-slate-500">{getMemberEmail(member)}</div>
            </div>
            <select
              value={member.role}
              disabled={disabled}
              onChange={(event) => onRoleChange(member, event.target.value as CollaborationRole)}
              className="h-9 max-w-[132px] rounded-md border border-slate-300 bg-white px-2 text-xs font-semibold text-slate-700 disabled:bg-slate-100 disabled:text-slate-400"
              aria-label={`${getMemberLabel(member)} 的看板角色`}
              title={!canManage ? '你沒有管理看板成員的權限。' : isOwner ? '擁有者角色不可在此變更。' : undefined}
            >
              {(isOwner ? ROLE_OPTIONS : INVITE_ROLE_OPTIONS).map(role => (
                <option key={role} value={role}>{ROLE_LABELS[role]}</option>
              ))}
            </select>
            <button
              type="button"
              disabled={disabled}
              onClick={() => onRemove(member)}
              className="inline-flex h-9 w-9 items-center justify-center rounded-md text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-35"
              aria-label={`移除 ${getMemberLabel(member)}`}
              title={!canManage ? '你沒有管理看板成員的權限。' : isOwner ? '擁有者不可移除。' : '移除成員'}
            >
              <Trash2 size={15} />
            </button>
          </div>
        );
      })}
    </div>
  );
};

const PendingInviteRows: React.FC<{
  invites: BoardInvite[];
  readAt: number;
  inviteLoading: boolean;
  canManage: boolean;
  recentInviteLinks: Record<string, { url: string; version: number | undefined }>;
  onRotate: (invite: BoardInvite) => void;
  onCopy: (invite: BoardInvite) => void;
  onRevoke: (invite: BoardInvite) => void;
}> = ({ invites, readAt, inviteLoading, canManage, recentInviteLinks, onRotate, onCopy, onRevoke }) => {
  if (invites.length === 0) {
    return (
      <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-4 text-sm text-slate-500" data-board-share-requests>
        目前沒有待處理的邀請。
      </div>
    );
  }

  return (
    <div className="space-y-2" data-board-share-requests>
      {invites.map(invite => {
        const hasLink = Boolean(recentInviteLinks[invite.id]);
        return (
          <div key={invite.id} className="flex items-center gap-3 rounded-md border border-slate-200 bg-white px-3 py-2">
            <div className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-500">
              <Clock size={16} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-semibold text-slate-800">{invite.email}</div>
              <div className="truncate text-xs text-slate-500">
                {ROLE_LABELS[invite.defaultRole]} · 建立於 {formatDate(invite.createdAt)}
              </div>
              {!hasLink ? (
                <div className="mt-0.5 text-xs text-slate-400">
                  {invite.expiresAt <= readAt ? '已過期，請撤回後重新建立。'
                    : invite.linkVersion === undefined ? '需要連結時請撤回後重新分享。' :
                    <button type="button" disabled={!canManage || inviteLoading}
                      className="font-semibold text-indigo-700 disabled:opacity-40"
                      onClick={() => onRotate(invite)}>重新產生連結</button>}
                </div>
              ) : null}
            </div>
            <button
              type="button"
              disabled={!canManage || !hasLink || inviteLoading}
              onClick={() => onCopy(invite)}
              className="inline-flex h-9 w-9 items-center justify-center rounded-md text-slate-500 hover:bg-blue-50 hover:text-blue-700 disabled:cursor-not-allowed disabled:opacity-35"
              aria-label={`複製 ${invite.email} 的邀請連結`}
              title={hasLink ? '複製邀請連結' : '安全連結只在建立當次顯示'}
            >
              <Copy size={15} />
            </button>
            <button
              type="button"
              disabled={!canManage || inviteLoading}
              onClick={() => onRevoke(invite)}
              className="inline-flex h-9 items-center justify-center rounded-md px-2 text-xs font-semibold text-slate-500 hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-35"
            >
              撤回
            </button>
          </div>
        );
      })}
    </div>
  );
};

export const BoardMembersPanel: React.FC<BoardMembersPanelProps> = () => {
  const {
    activeWorkspaceId,
    activeBoardId,
    boardMembers,
    boardRolePermissions,
    currentBoardAccess,
    loading,
    loadMembers,
    inviteBoardMember,
    removeBoardMember,
    updateBoardRolePermissions,
    canManageBoardMembers,
    canConfigureRolePermissions,
  } = useBoardMemberPanelState();
  const activeWorkspace = useBoardStore(state =>
    state.workspaces.find(workspace => workspace.id === state.activeWorkspaceId)
  );
  const activeBoard = useBoardStore(state => {
    const workspace = state.workspaces.find(item => item.id === state.activeWorkspaceId);
    return workspace?.boards.find(board => board.id === state.activeBoardId);
  });
  const [permissionSavingKey, setPermissionSavingKey] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!activeWorkspaceId || !activeBoardId) return;
    void loadMembers(activeWorkspaceId, activeBoardId);
  }, [activeBoardId, activeWorkspaceId, loadMembers]);

  const handleRoleChange = async (member: BoardMember, role: CollaborationRole) => {
    if (!activeWorkspaceId || !activeBoardId || !canManageBoardMembers || member.role === 'owner') return;

    try {
      await inviteBoardMember(activeWorkspaceId, activeBoardId, member.userId, role);
      toast.success('已更新看板角色。');
    } catch {
      toast.error('無法更新看板角色。');
    }
  };

  const handleRemove = async (member: BoardMember) => {
    if (!activeWorkspaceId || !activeBoardId || !canManageBoardMembers || member.role === 'owner') return;

    try {
      const pending = await removeBoardMember(activeWorkspaceId, activeBoardId, member.userId);
      if (pending) return void toast.warning('已移除成員，請到分享面板確認外部資格撤回。');
      toast.success('已移除看板成員。');
    } catch {
      toast.error('無法移除看板成員。');
    }
  };

  const handlePermissionToggle = async (role: CollaborationRole, capability: PermissionCapability) => {
    if (
      !activeWorkspaceId
      || !activeBoardId
      || !canConfigureRolePermissions
      || role === 'owner'
      || permissionSavingKey
    ) return;

    const currentCapabilities = new Set(boardRolePermissions[role]);
    if (currentCapabilities.has(capability)) {
      currentCapabilities.delete(capability);
    } else {
      currentCapabilities.add(capability);
    }

    const nextPermissions = normalizeBoardRolePermissionMatrix({
      ...boardRolePermissions,
      [role]: Array.from(currentCapabilities),
    });

    try {
      setPermissionSavingKey(`${role}:${capability}`);
      await updateBoardRolePermissions(activeWorkspaceId, activeBoardId, nextPermissions);
      toast.success('已更新角色權限。');
    } catch {
      toast.error('無法更新角色權限。');
    } finally {
      setPermissionSavingKey(null);
    }
  };

  if (!activeBoardId) return null;

  return (
    <section className="overflow-hidden border border-slate-200 bg-white" data-board-permission-settings>
      <header className="border-b border-slate-200 px-4 py-3">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-800">
          <ShieldCheck size={16} className="text-primary" />
          看板權限
        </div>
        <div className="mt-2 flex flex-wrap gap-2 text-xs">
          <span className="inline-flex items-center rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-bold text-emerald-700">
            設定範圍：目前看板
          </span>
          <span className="inline-flex min-w-0 items-center rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-semibold text-slate-600">
            目標：{activeWorkspace?.title || '未選擇工作區'} / {activeBoard?.title || '未選擇看板'}
          </span>
        </div>
        <p className="mt-1 text-sm text-slate-500">
          分享邀請已移到看板右上角。此處保留進階成員角色與權限矩陣。
        </p>
        {!canManageBoardMembers ? (
          <div className="mt-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
            你目前沒有管理看板成員的權限，只能查看設定。
          </div>
        ) : null}
      </header>

      <div className="grid gap-5 p-4 xl:grid-cols-[minmax(0,1fr)_minmax(460px,1.2fr)]">
        <div>
          <div className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-700">
            <Users size={16} />
            看板成員
          </div>
          <MemberRows
            members={boardMembers}
            loading={loading}
            canManage={canManageBoardMembers}
            onRoleChange={handleRoleChange}
            onRemove={handleRemove}
          />
          {dataBackend==='http' && currentBoardAccess?.boardRole==='owner' && canManageBoardMembers && activeWorkspaceId &&
            <BoardHandoff key={JSON.stringify([activeWorkspaceId,activeBoardId,currentBoardAccess])}
              workspaceId={activeWorkspaceId} boardId={activeBoardId} members={boardMembers}/>}
        </div>

        <div>
          <div className="mb-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-700">
              <ShieldCheck size={16} />
              角色權限矩陣
            </div>
            {canConfigureRolePermissions ? (
              <span className="text-xs font-semibold text-blue-600">可編輯</span>
            ) : (
              <span className="text-xs font-semibold text-slate-400">
                {currentBoardAccess ? '僅可檢視' : '讀取中'}
              </span>
            )}
          </div>

          <div className="overflow-x-auto rounded-md border border-slate-200">
            <div className="min-w-[620px]">
              <div className="grid grid-cols-[1.4fr_repeat(5,minmax(80px,1fr))] bg-slate-50 text-xs font-bold text-slate-500">
                <div className="px-3 py-2">權限</div>
                {ROLE_OPTIONS.map(role => (
                  <div key={role} className="px-2 py-2 text-center">{ROLE_LABELS[role]}</div>
                ))}
              </div>

              {PERMISSION_ROWS.map(row => (
                <div
                  key={row.capability}
                  className="grid grid-cols-[1.4fr_repeat(5,minmax(80px,1fr))] border-t border-slate-200 text-xs"
                >
                  <div className="px-3 py-2 font-medium text-slate-700">{row.label}</div>
                  {ROLE_OPTIONS.map(role => (
                    <div key={role} className="flex items-center justify-center px-2 py-2">
                      {role === 'owner' || !canConfigureRolePermissions ? (
                        hasBoardCapability(boardRolePermissions, role, row.capability) ? (
                          <Check size={15} className="text-emerald-500" />
                        ) : (
                          <span className="h-1.5 w-1.5 rounded-full bg-slate-200" />
                        )
                      ) : (
                        <button
                          type="button"
                          aria-pressed={hasBoardCapability(boardRolePermissions, role, row.capability)}
                          aria-label={`${ROLE_LABELS[role]} ${row.label}`}
                          disabled={loading || Boolean(permissionSavingKey)}
                          onClick={() => handlePermissionToggle(role, row.capability)}
                          className={`inline-flex h-7 w-7 items-center justify-center rounded border transition disabled:cursor-not-allowed disabled:opacity-50 ${
                            hasBoardCapability(boardRolePermissions, role, row.capability)
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-600 hover:bg-emerald-100'
                              : 'border-slate-200 bg-white text-slate-300 hover:border-blue-200 hover:bg-blue-50 hover:text-blue-600'
                          }`}
                        >
                          {hasBoardCapability(boardRolePermissions, role, row.capability) ? (
                            <Check size={15} />
                          ) : (
                            <span className="h-1.5 w-1.5 rounded-full bg-current" />
                          )}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
