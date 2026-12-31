import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  FileDiff,
  Link2,
  Lock,
  LogIn,
  LogOut,
  RefreshCw,
  Send,
  Trash2,
  UserMinus,
  UserPlus,
  X,
} from 'lucide-react';
import { User } from 'firebase/auth';
import {
  CollabTab,
  FileLiveDiffState,
  PendingOutgoingCollabRequest,
  SharedWorkspaceDoc,
  TodoItem,
  TodoPriority,
  WorkspaceAccessMode,
  WorkspaceChatMessage,
  WorkspaceCollabRef,
  WorkspaceJoinRequestRecord,
  WorkspaceMemberRecord,
  WorkspaceMemberRole,
  WorkspaceNote,
  WorkspacePresenceRecord,
} from '../types';
import { summarizeFileLiveDiff } from '../utils/lineDiff';
import {
  buildCollabShareUrl,
  formatCollabCodeDisplay,
  normalizeCollabCodeInput,
  pickCollaboratorColor,
} from '../utils/workspaceCollab';
import { CollabChatView } from './CollabChatPanel';
import { CollabTodoView } from './CollabTodoView';
import { CollabNotebookView } from './CollabNotebookView';
import { ChatSolidIcon } from './ProviderLogos';

interface CollaborateModalProps {
  open: boolean;
  initialTab?: CollabTab;
  onClose: () => void;
  user: User | null;
  onSignIn?: () => Promise<void>;
  siteTitle: string;
  fileCount: number;
  collabWorkspace: SharedWorkspaceDoc | null;
  collabRole: WorkspaceMemberRole | null;
  members: WorkspaceMemberRecord[];
  presence: WorkspacePresenceRecord[];
  collabRefs: WorkspaceCollabRef[];
  joinRequests: WorkspaceJoinRequestRecord[];
  pendingOutgoingRequest: PendingOutgoingCollabRequest | null;
  liveDiffsByPath: Record<string, FileLiveDiffState>;
  chatMessages: WorkspaceChatMessage[];
  unreadChatCount?: number;
  activeFilePath?: string | null;
  todos: TodoItem[];
  activeTodoCount?: number;
  notes: WorkspaceNote[];
  isReadOnly?: boolean;
  onSendChatMessage: (body: string, filePath?: string | null) => Promise<void>;
  onEditChatMessage: (messageId: string, body: string) => Promise<void>;
  onDeleteChatMessage: (messageId: string) => Promise<void>;
  onAddTodo: (title: string, priority: TodoPriority) => Promise<void> | void;
  onToggleTodo: (todo: TodoItem) => Promise<void> | void;
  onUpdateTodo: (
    todoId: string,
    patch: { title?: string; priority?: TodoPriority },
  ) => Promise<void> | void;
  onDeleteTodo: (todoId: string) => Promise<void> | void;
  onClearCompletedTodos: (completedIds: string[]) => Promise<void> | void;
  onCreateNote: (title: string, body?: string) => Promise<string | void>;
  onUpdateNote: (
    noteId: string,
    patch: { title?: string; body?: string; pinned?: boolean },
  ) => Promise<void>;
  onDeleteNote: (noteId: string) => Promise<void>;
  onOpenDockedChat?: (tab?: 'chat' | 'todos' | 'notebook') => void;
  onJumpToFile?: (filePath: string) => void;
  prefillJoinInput?: string;
  onStartLiveCollab: (defaultAccess: WorkspaceAccessMode) => Promise<void>;
  onSubmitCodeRequest: (codeInput: string) => Promise<void>;
  onCancelOutgoingRequest: () => Promise<void>;
  onApproveJoinRequest: (
    req: WorkspaceJoinRequestRecord,
    role: 'editor' | 'viewer',
  ) => Promise<void>;
  onDeclineJoinRequest: (req: WorkspaceJoinRequestRecord) => Promise<void>;
  onJoinRoom: (workspaceId: string, inviteCode: string | null) => Promise<void>;
  onUpdateAccess: (defaultAccess: WorkspaceAccessMode) => Promise<void>;
  onRegenerateCode: () => Promise<void>;
  onChangeMemberRole: (memberUid: string, role: 'editor' | 'viewer') => Promise<void>;
  onRemoveMember: (memberUid: string) => Promise<void>;
  onLeaveRoom: () => Promise<void>;
  onDetachToLocal: () => void;
  onDeleteCloudRoom: () => Promise<void>;
  onJumpToFileDiff?: (filePath: string, firstLine: number) => void;
  onClearAllDiffs?: () => void;
  onNotify: (message: string) => void;
}

const PRESENCE_STALE_MS = 65_000;

function formatRoleLabel(role: WorkspaceMemberRole | null): string {
  if (role === 'owner') return 'Admin';
  if (role === 'editor') return 'Write';
  if (role === 'viewer') return 'Read';
  return 'Member';
}

function formatCodeTypingInput(raw: string): string {
  // Preserve links/room:code pastes verbatim
  if (raw.includes('http') || raw.includes('collab=') || raw.includes(':')) {
    return raw;
  }
  const stripped = raw.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 8);
  if (stripped.length > 3 && stripped.length <= 6) {
    return `${stripped.slice(0, 3)}-${stripped.slice(3)}`;
  }
  if (stripped.length > 6) {
    return `${stripped.slice(0, 4)}-${stripped.slice(4)}`;
  }
  return stripped;
}

function formatCollabModalError(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  if (!raw) return fallback;
  if (raw.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(raw) as { error?: string; operationType?: string; path?: string };
      if (parsed?.error) {
        if (parsed.error.toLowerCase().includes('insufficient permissions')) {
          return 'Permission denied while accessing collaboration data. Please make sure you are signed in with a verified Google account.';
        }
        return parsed.error;
      }
    } catch {
      // Fall back to raw message
    }
  }
  return raw;
}

export const CollaborateModal: React.FC<CollaborateModalProps> = ({
  open,
  initialTab = 'share',
  onClose,
  user,
  onSignIn,
  siteTitle,
  fileCount,
  collabWorkspace,
  collabRole,
  members,
  presence,
  collabRefs,
  joinRequests,
  pendingOutgoingRequest,
  liveDiffsByPath,
  chatMessages,
  unreadChatCount = 0,
  activeFilePath = null,
  todos,
  activeTodoCount = 0,
  notes,
  isReadOnly = false,
  onSendChatMessage,
  onEditChatMessage,
  onDeleteChatMessage,
  onAddTodo,
  onToggleTodo,
  onUpdateTodo,
  onDeleteTodo,
  onClearCompletedTodos,
  onCreateNote,
  onUpdateNote,
  onDeleteNote,
  onOpenDockedChat,
  onJumpToFile,
  prefillJoinInput = '',
  onStartLiveCollab,
  onSubmitCodeRequest,
  onCancelOutgoingRequest,
  onApproveJoinRequest,
  onDeclineJoinRequest,
  onJoinRoom,
  onUpdateAccess,
  onRegenerateCode,
  onChangeMemberRole,
  onRemoveMember,
  onLeaveRoom,
  onDetachToLocal,
  onDeleteCloudRoom,
  onJumpToFileDiff,
  onClearAllDiffs,
  onNotify,
}) => {
  const [tab, setTab] = useState<CollabTab>(initialTab);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<'link' | 'code' | null>(null);

  const [joinInput, setJoinInput] = useState(prefillJoinInput);
  const [confirmDeleteRoom, setConfirmDeleteRoom] = useState(false);
  const [requestRoleChoices, setRequestRoleChoices] = useState<Record<string, 'editor' | 'viewer'>>(
    {},
  );
  const codeInputRef = useRef<HTMLInputElement | null>(null);

  React.useEffect(() => {
    if (open) {
      setTab(initialTab);
      setError(null);
      setConfirmDeleteRoom(false);
      if (prefillJoinInput) setJoinInput(prefillJoinInput);
    }
  }, [open, initialTab, prefillJoinInput]);

  React.useEffect(() => {
    if (open && tab === 'join') {
      window.setTimeout(() => codeInputRef.current?.focus(), 40);
    }
  }, [open, tab]);

  const presenceByUser = useMemo(() => {
    const map = new Map<string, WorkspacePresenceRecord>();
    const now = Date.now();
    for (const p of presence) {
      if (now - p.lastSeenAtMs <= PRESENCE_STALE_MS) {
        map.set(p.userId, p);
      }
    }
    return map;
  }, [presence]);

  const pendingJoinRequests = useMemo(
    () => joinRequests.filter((r) => r.status === 'pending'),
    [joinRequests],
  );

  const changedFilesList = useMemo(() => {
    const items: Array<{
      path: string;
      firstLine: number;
      addedCount: number;
      modifiedCount: number;
      deletedLineCount: number;
      authorsLabel: string;
      primaryColor: string;
      latestAtMs: number;
    }> = [];

    for (const [path, state] of Object.entries(liveDiffsByPath)) {
      const summary = summarizeFileLiveDiff(state);
      if (summary.totalLinesHighlighted === 0 && summary.deletedLineCount === 0) continue;
      const lineKeys = Object.keys(state.lines).map(Number);
      const delKeys = Object.keys(state.deletions).map((k) => (Number(k) === 0 ? 1 : Number(k)));
      const allLines = [...lineKeys, ...delKeys];
      const firstLine = allLines.length > 0 ? Math.min(...allLines) : 1;
      items.push({
        path,
        firstLine,
        addedCount: summary.addedCount,
        modifiedCount: summary.modifiedCount,
        deletedLineCount: summary.deletedLineCount,
        authorsLabel: summary.authors.map((a) => a.name).join(', '),
        primaryColor: summary.authors[0]?.color || '#2563eb',
        latestAtMs: summary.authors[0]?.updatedAtMs || 0,
      });
    }

    return items.sort((a, b) => b.latestAtMs - a.latestAtMs);
  }, [liveDiffsByPath]);

  if (!open) return null;

  const isOwner = Boolean(
    user && collabWorkspace && (collabWorkspace.ownerId === user.uid || collabRole === 'owner'),
  );
  const shareUrl = collabWorkspace
    ? buildCollabShareUrl(collabWorkspace.id, collabWorkspace.inviteCode)
    : '';
  const rawCode = collabWorkspace?.inviteCode || '';
  const formattedCode = formatCollabCodeDisplay(rawCode);
  const isCodeInputReady =
    Boolean(normalizeCollabCodeInput(joinInput)) ||
    joinInput.includes('collab=') ||
    joinInput.includes(':');

  const copyText = async (text: string, key: 'link' | 'code', toast: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      onNotify(toast);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
    } catch {
      onNotify('Copy failed — please select and copy manually.');
    }
  };

  const handleGenerateCode = async () => {
    setError(null);
    setBusy(true);
    try {
      await onStartLiveCollab('approval');
    } catch (err) {
      setError(formatCollabModalError(err, 'Unable to generate collaboration code.'));
    } finally {
      setBusy(false);
    }
  };

  const handleSendCodeRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!joinInput.trim()) {
      setError('Enter the collaboration code shared by the project admin.');
      return;
    }
    setBusy(true);
    try {
      await onSubmitCodeRequest(joinInput.trim());
    } catch (err) {
      setError(formatCollabModalError(err, 'Unable to send collaboration request.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-zinc-950/65 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Collaboration"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-ui-pop w-full max-w-xl bg-white dark:bg-[#111216] border border-zinc-200/90 dark:border-zinc-800/90 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[86vh]"
      >
        {/* Clean Header */}
        <div className="px-5 pt-4 pb-3 flex items-center justify-between gap-3">
          <h2 className="font-display text-base font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
            Collaboration
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close collaboration modal"
            className="-mr-1.5 p-1.5 text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.06] rounded-lg transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-5 border-b border-zinc-200/80 dark:border-white/[0.08] flex items-center gap-5 overflow-x-auto">
          <button
            type="button"
            onClick={() => {
              setError(null);
              setTab('share');
            }}
            className={`pb-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5 ${
              tab === 'share'
                ? 'border-zinc-950 dark:border-white text-zinc-950 dark:text-white'
                : 'border-transparent text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
            }`}
          >
            <span>{collabWorkspace ? `Team (${members.length})` : 'Share Code'}</span>
            {isOwner && pendingJoinRequests.length > 0 && (
              <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                · {pendingJoinRequests.length}
              </span>
            )}
          </button>

          {collabWorkspace && (
            <button
              type="button"
              onClick={() => {
                setError(null);
                setTab('chat');
              }}
              className={`pb-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5 ${
                tab === 'chat'
                  ? 'border-zinc-950 dark:border-white text-zinc-950 dark:text-white'
                  : 'border-transparent text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              <span>Team Chat</span>
              {unreadChatCount > 0 ? (
                <span className="font-mono text-[11px] text-blue-600 dark:text-blue-400 tabular-nums">
                  · {unreadChatCount}
                </span>
              ) : chatMessages.length > 0 ? (
                <span className="font-mono text-[11px] text-zinc-400 dark:text-zinc-500 tabular-nums">
                  ({chatMessages.length})
                </span>
              ) : null}
            </button>
          )}

          {collabWorkspace && (
            <button
              type="button"
              onClick={() => {
                setError(null);
                setTab('todos');
              }}
              className={`pb-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5 ${
                tab === 'todos'
                  ? 'border-zinc-950 dark:border-white text-zinc-950 dark:text-white'
                  : 'border-transparent text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              <span>To-Do</span>
              {activeTodoCount > 0 && (
                <span className="font-mono text-[11px] text-zinc-400 dark:text-zinc-500 tabular-nums">
                  ({activeTodoCount})
                </span>
              )}
            </button>
          )}

          {collabWorkspace && (
            <button
              type="button"
              onClick={() => {
                setError(null);
                setTab('notebook');
              }}
              className={`pb-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5 ${
                tab === 'notebook'
                  ? 'border-zinc-950 dark:border-white text-zinc-950 dark:text-white'
                  : 'border-transparent text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              <span>Notebook</span>
              {notes.length > 0 && (
                <span className="font-mono text-[11px] text-zinc-400 dark:text-zinc-500 tabular-nums">
                  ({notes.length})
                </span>
              )}
            </button>
          )}

          {collabWorkspace && (
            <button
              type="button"
              onClick={() => {
                setError(null);
                setTab('changes');
              }}
              className={`pb-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'changes'
                  ? 'border-zinc-950 dark:border-white text-zinc-950 dark:text-white'
                  : 'border-transparent text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              Changes ({changedFilesList.length})
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setError(null);
              setTab('join');
            }}
            className={`pb-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5 ${
              tab === 'join'
                ? 'border-zinc-950 dark:border-white text-zinc-950 dark:text-white'
                : 'border-transparent text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
            }`}
          >
            <span>Enter Code</span>
            {pendingOutgoingRequest?.status === 'pending' && (
              <span className="text-[11px] text-zinc-400 dark:text-zinc-500">· Pending</span>
            )}
          </button>
        </div>

        {/* Body */}
        <div
          className={`flex-1 min-h-0 ${
            (tab === 'chat' || tab === 'todos' || tab === 'notebook') && collabWorkspace
              ? 'flex flex-col h-[460px] max-h-[68vh]'
              : 'overflow-y-auto'
          }`}
        >
          {error && (
            <div
              role="alert"
              className="mx-5 mt-4 px-3 py-2 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300"
            >
              {error}
            </div>
          )}

          {!user ? (
            <div className="p-5 flex flex-col gap-4">
              <div className="space-y-1">
                <div className="text-sm font-medium text-zinc-950 dark:text-zinc-100">
                  Sign in to collaborate
                </div>
                <p className="text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                  Sign in with Google to generate invite codes, approve teammates, and sync edits in real time.
                </p>
              </div>
              {onSignIn && (
                <div className="flex justify-end pt-1">
                  <button
                    type="button"
                    onClick={onSignIn}
                    className="h-9 inline-flex items-center justify-center gap-2 px-4 text-xs font-semibold text-white bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    <span>Sign In</span>
                  </button>
                </div>
              )}
            </div>
          ) : tab === 'share' ? (
            collabWorkspace ? (
              <div className="divide-y divide-zinc-200/80 dark:divide-white/[0.08]">
                {/* Active Session & Invite Code */}
                <div className="p-5 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                      <span className="text-xs font-medium text-zinc-950 dark:text-zinc-100 truncate">
                        {collabWorkspace.title}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      {onOpenDockedChat && (
                        <button
                          type="button"
                          onClick={() => {
                            onOpenDockedChat('chat');
                            onClose();
                          }}
                          className="inline-flex items-center gap-1.5 text-[11px] font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer whitespace-nowrap"
                        >
                          <ChatSolidIcon className="w-3 h-3" />
                          <span>Open Side Panel</span>
                        </button>
                      )}
                      <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        {formatRoleLabel(collabRole)}
                      </span>
                    </div>
                  </div>

                  {collabWorkspace.defaultAccess !== 'restricted' ? (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                          Invite code
                        </span>
                        <div className="flex items-center gap-3 text-[11px]">
                          <button
                            type="button"
                            onClick={() =>
                              copyText(shareUrl, 'link', 'Invite link copied to clipboard.')
                            }
                            className="inline-flex items-center gap-1 text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white cursor-pointer whitespace-nowrap transition-colors"
                          >
                            {copiedKey === 'link' ? (
                              <Check className="w-3 h-3 text-emerald-500" />
                            ) : (
                              <Link2 className="w-3 h-3" />
                            )}
                            <span>{copiedKey === 'link' ? 'Copied Link' : 'Copy Link'}</span>
                          </button>
                          {isOwner && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={async () => {
                                setBusy(true);
                                setError(null);
                                try {
                                  await onRegenerateCode();
                                } catch (err) {
                                  setError(
                                    err instanceof Error
                                      ? err.message
                                      : 'Unable to generate a new code.',
                                  );
                                } finally {
                                  setBusy(false);
                                }
                              }}
                              title="Generate a fresh code (replaces old code)"
                              className="inline-flex items-center gap-1 text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white cursor-pointer whitespace-nowrap transition-colors"
                            >
                              <RefreshCw className="w-3 h-3" />
                              <span>Reset</span>
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            copyText(formattedCode, 'code', `Copied code ${formattedCode}`)
                          }
                          title="Click to copy collaboration code"
                          className="flex-1 h-10 px-3.5 bg-zinc-50 dark:bg-[#0A0B0E] border border-zinc-200 dark:border-white/[0.1] hover:border-zinc-400 dark:hover:border-white/[0.2] rounded-lg flex items-center justify-between cursor-pointer transition-colors"
                        >
                          <span className="font-mono text-sm font-semibold tracking-[0.2em] text-zinc-950 dark:text-zinc-100 tabular-nums">
                            {formattedCode}
                          </span>
                          <span className="text-[11px] text-zinc-400 dark:text-zinc-500">
                            {copiedKey === 'code' ? 'Copied' : 'Click to copy'}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            copyText(formattedCode, 'code', `Copied code ${formattedCode}`)
                          }
                          aria-label="Copy invite code"
                          className="h-10 inline-flex items-center justify-center gap-1.5 px-3.5 text-xs font-semibold text-white bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 rounded-lg cursor-pointer shrink-0 whitespace-nowrap transition-colors"
                        >
                          {copiedKey === 'code' ? (
                            <Check className="w-3.5 h-3.5" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span>{copiedKey === 'code' ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                      <Lock className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        Paused — new requests are blocked while existing members keep access.
                      </span>
                    </div>
                  )}

                  {isOwner && (
                    <div className="flex items-center justify-between gap-3 pt-1">
                      <label
                        htmlFor="collab-access-mode"
                        className="text-xs text-zinc-500 dark:text-zinc-400 shrink-0"
                      >
                        Access
                      </label>
                      <select
                        id="collab-access-mode"
                        value={collabWorkspace.defaultAccess}
                        disabled={busy}
                        onChange={async (e) => {
                          const nextAccess = e.target.value as WorkspaceAccessMode;
                          setBusy(true);
                          setError(null);
                          try {
                            await onUpdateAccess(nextAccess);
                          } catch (err) {
                            setError(
                              err instanceof Error ? err.message : 'Unable to update access mode.',
                            );
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="h-8 px-2.5 text-xs bg-zinc-50 dark:bg-[#0A0B0E] border border-zinc-200 dark:border-white/[0.09] rounded-lg text-zinc-800 dark:text-zinc-200 cursor-pointer focus:outline-none focus:border-zinc-900 dark:focus:border-white/[0.25]"
                      >
                        <option value="approval">Require admin approval</option>
                        <option value="link_editor">Auto-join with Write access</option>
                        <option value="link_viewer">Auto-join with Read access</option>
                        <option value="restricted">Paused (Block new requests)</option>
                      </select>
                    </div>
                  )}
                </div>

                {/* Pending Join Requests (only shown when non-empty) */}
                {isOwner && pendingJoinRequests.length > 0 && (
                  <div className="py-3">
                    <div className="px-5 pb-2 flex items-center justify-between text-xs font-medium text-zinc-500 dark:text-zinc-400">
                      <span>Pending requests</span>
                      <span className="font-mono tabular-nums">{pendingJoinRequests.length}</span>
                    </div>
                    <div className="divide-y divide-zinc-100 dark:divide-white/[0.05]">
                      {pendingJoinRequests.map((req) => {
                        const chosenRole = requestRoleChoices[req.userId] || 'editor';
                        const initial = (req.displayName || 'C').charAt(0).toUpperCase();
                        return (
                          <div
                            key={req.userId}
                            className="px-5 py-2.5 flex items-center justify-between gap-2.5"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div
                                style={{ backgroundColor: pickCollaboratorColor(req.userId) }}
                                className="w-6 h-6 rounded-full text-white text-[11px] font-semibold flex items-center justify-center shrink-0"
                              >
                                {initial}
                              </div>
                              <div className="min-w-0">
                                <div className="text-xs font-medium text-zinc-950 dark:text-zinc-100 truncate">
                                  {req.displayName}
                                </div>
                                <div className="text-[11px] font-mono text-zinc-400 dark:text-zinc-500 truncate">
                                  {formatCollabCodeDisplay(req.codeProvided)}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <select
                                value={chosenRole}
                                disabled={busy}
                                onChange={(e) =>
                                  setRequestRoleChoices((prev) => ({
                                    ...prev,
                                    [req.userId]: e.target.value as 'editor' | 'viewer',
                                  }))
                                }
                                aria-label={`Role for ${req.displayName}`}
                                className="h-7 px-2 text-[11px] bg-zinc-50 dark:bg-[#0A0B0E] border border-zinc-200 dark:border-white/[0.09] rounded-md text-zinc-700 dark:text-zinc-200 cursor-pointer"
                              >
                                <option value="editor">Write</option>
                                <option value="viewer">Read</option>
                              </select>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={async () => {
                                  setBusy(true);
                                  setError(null);
                                  try {
                                    await onApproveJoinRequest(req, chosenRole);
                                  } catch (err) {
                                    setError(
                                      err instanceof Error
                                        ? err.message
                                        : 'Unable to accept request.',
                                    );
                                  } finally {
                                    setBusy(false);
                                  }
                                }}
                                className="h-7 px-2.5 text-[11px] font-medium text-white bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 rounded-md cursor-pointer whitespace-nowrap transition-colors"
                              >
                                Accept
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={async () => {
                                  setBusy(true);
                                  setError(null);
                                  try {
                                    await onDeclineJoinRequest(req);
                                  } catch (err) {
                                    setError(
                                      err instanceof Error
                                        ? err.message
                                        : 'Unable to decline request.',
                                    );
                                  } finally {
                                    setBusy(false);
                                  }
                                }}
                                className="h-7 px-2 text-[11px] text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white rounded-md cursor-pointer transition-colors"
                              >
                                Decline
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Collaborators List */}
                <div className="py-3">
                  <div className="px-5 pb-2 flex items-center justify-between text-xs font-medium text-zinc-500 dark:text-zinc-400">
                    <span>Collaborators</span>
                    <span className="font-mono tabular-nums text-[11px]">
                      {presenceByUser.size} online · {members.length} total
                    </span>
                  </div>
                  <div className="divide-y divide-zinc-100 dark:divide-white/[0.05]">
                    {members.map((member) => {
                      const live = presenceByUser.get(member.userId);
                      const isSelf = member.userId === user.uid;
                      const avatarColor = live?.color || pickCollaboratorColor(member.userId);
                      const initial = (member.displayName || 'C').charAt(0).toUpperCase();
                      return (
                        <div
                          key={member.userId}
                          className="px-5 py-2.5 flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="relative shrink-0">
                              <div
                                style={{ backgroundColor: avatarColor }}
                                className="w-6 h-6 rounded-full text-white text-[11px] font-semibold flex items-center justify-center"
                              >
                                {initial}
                              </div>
                              {live && (
                                <span
                                  title="Online now"
                                  className="absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-[#111216]"
                                />
                              )}
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs font-medium text-zinc-950 dark:text-zinc-100 truncate">
                                {member.displayName}
                                {isSelf ? ' (You)' : ''}
                              </div>
                              <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                                {live
                                  ? live.activeFilePath
                                    ? `${live.isEditing ? 'Editing' : 'Viewing'} ${live.activeFilePath}`
                                    : 'Online'
                                  : 'Offline'}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {isOwner && member.userId !== user.uid && member.role !== 'owner' ? (
                              <>
                                <select
                                  value={member.role}
                                  disabled={busy}
                                  onChange={async (e) => {
                                    const nextRole = e.target.value as 'editor' | 'viewer';
                                    setBusy(true);
                                    try {
                                      await onChangeMemberRole(member.userId, nextRole);
                                    } catch (err) {
                                      setError(
                                        err instanceof Error ? err.message : 'Unable to update role.',
                                      );
                                    } finally {
                                      setBusy(false);
                                    }
                                  }}
                                  aria-label={`Role for ${member.displayName}`}
                                  className="h-7 px-2 text-[11px] bg-zinc-50 dark:bg-[#0A0B0E] border border-zinc-200 dark:border-white/[0.09] rounded-md text-zinc-700 dark:text-zinc-200 cursor-pointer"
                                >
                                  <option value="editor">Write</option>
                                  <option value="viewer">Read</option>
                                </select>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={async () => {
                                    setBusy(true);
                                    try {
                                      await onRemoveMember(member.userId);
                                    } catch (err) {
                                      setError(
                                        err instanceof Error ? err.message : 'Unable to remove member.',
                                      );
                                    } finally {
                                      setBusy(false);
                                    }
                                  }}
                                  title={`Remove ${member.displayName}`}
                                  aria-label={`Remove ${member.displayName}`}
                                  className="p-1 text-zinc-400 hover:text-red-500 rounded-md cursor-pointer transition-colors"
                                >
                                  <UserMinus className="w-3.5 h-3.5" />
                                </button>
                              </>
                            ) : (
                              <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                                {formatRoleLabel(member.role)}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Room Footer Actions */}
                <div className="px-5 py-3 flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onDetachToLocal();
                      onClose();
                    }}
                    className="h-8 px-2.5 -ml-2.5 text-xs font-medium text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.06] rounded-lg cursor-pointer whitespace-nowrap transition-colors"
                  >
                    Save Local Copy
                  </button>

                  {isOwner ? (
                    confirmDeleteRoom ? (
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-zinc-500 dark:text-zinc-400">
                          End session?
                        </span>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            setBusy(true);
                            try {
                              await onDeleteCloudRoom();
                              onClose();
                            } catch (err) {
                              setError(
                                err instanceof Error ? err.message : 'Unable to end session.',
                              );
                            } finally {
                              setBusy(false);
                            }
                          }}
                          className="h-7 px-2.5 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-md cursor-pointer whitespace-nowrap"
                        >
                          Confirm
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteRoom(false)}
                          className="h-7 px-2 text-xs text-zinc-500 hover:text-zinc-950 dark:hover:text-white cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteRoom(true)}
                        className="h-8 inline-flex items-center gap-1.5 px-2.5 text-xs font-medium text-zinc-500 dark:text-zinc-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-lg cursor-pointer whitespace-nowrap transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>End Session</span>
                      </button>
                    )
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          await onLeaveRoom();
                          onClose();
                        } catch (err) {
                          setError(
                            err instanceof Error ? err.message : 'Unable to leave workspace.',
                          );
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="h-8 inline-flex items-center gap-1.5 px-2.5 text-xs font-medium text-zinc-500 dark:text-zinc-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-lg cursor-pointer whitespace-nowrap transition-colors"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Leave Session</span>
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div>
                <div className="p-5 space-y-2">
                  <div className="text-sm font-medium text-zinc-950 dark:text-zinc-100">
                    Share &ldquo;{siteTitle}&rdquo;
                  </div>
                  <p className="text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                    {fileCount > 0
                      ? `Create a live room syncing ${fileCount} ${fileCount === 1 ? 'file' : 'files'} in real time. You approve teammates before they join.`
                      : 'Create a live room and share an invite code so teammates can build alongside you.'}
                  </p>
                </div>

                <div className="px-5 py-3 border-t border-zinc-200/80 dark:border-white/[0.08] flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="h-8 px-3.5 text-xs font-medium text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.06] rounded-lg transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleGenerateCode}
                    className="h-8 inline-flex items-center justify-center gap-1.5 px-4 text-xs font-semibold text-white bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 disabled:opacity-45 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>{busy ? 'Creating Code...' : 'Generate Code'}</span>
                  </button>
                </div>
              </div>
            )
          ) : tab === 'chat' && collabWorkspace ? (
            <CollabChatView
              messages={chatMessages}
              currentUserId={user?.uid || null}
              isRoomOwner={isOwner}
              members={members}
              presence={presence}
              activeFilePath={activeFilePath}
              workspaceTitle={collabWorkspace.title}
              onSendMessage={onSendChatMessage}
              onEditMessage={onEditChatMessage}
              onDeleteMessage={onDeleteChatMessage}
              onOpenFile={(filePath) => {
                onJumpToFile?.(filePath);
                onClose();
              }}
            />
          ) : tab === 'todos' && collabWorkspace ? (
            <CollabTodoView
              todos={todos}
              isReadOnly={isReadOnly}
              onAddTodo={onAddTodo}
              onToggleTodo={onToggleTodo}
              onUpdateTodo={onUpdateTodo}
              onDeleteTodo={onDeleteTodo}
              onClearCompleted={onClearCompletedTodos}
            />
          ) : tab === 'notebook' && collabWorkspace ? (
            <CollabNotebookView
              notes={notes}
              isReadOnly={isReadOnly}
              onCreateNote={onCreateNote}
              onUpdateNote={onUpdateNote}
              onDeleteNote={onDeleteNote}
              onNotify={onNotify}
            />
          ) : tab === 'changes' && collabWorkspace ? (
            <div>
              <div className="px-5 py-3 border-b border-zinc-200/80 dark:border-white/[0.06] flex items-center justify-between gap-2">
                <span className="text-xs text-zinc-500 dark:text-zinc-400">
                  Teammate edits from this session
                </span>
                {changedFilesList.length > 0 && onClearAllDiffs && (
                  <button
                    type="button"
                    onClick={onClearAllDiffs}
                    className="text-xs font-medium text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white cursor-pointer whitespace-nowrap transition-colors"
                  >
                    Mark all reviewed
                  </button>
                )}
              </div>

              {changedFilesList.length === 0 ? (
                <div className="px-5 py-10 text-center space-y-1.5">
                  <FileDiff className="w-5 h-5 text-zinc-400 dark:text-zinc-500 mx-auto" />
                  <div className="text-xs font-medium text-zinc-800 dark:text-zinc-200">
                    No unreviewed changes
                  </div>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    Edits made by teammates appear here.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-zinc-100 dark:divide-white/[0.05]">
                  {changedFilesList.map((item) => (
                    <button
                      key={item.path}
                      type="button"
                      onClick={() => {
                        onJumpToFileDiff?.(item.path, item.firstLine);
                        onClose();
                      }}
                      className="w-full px-5 py-2.5 text-left hover:bg-zinc-50 dark:hover:bg-white/[0.03] flex items-center justify-between gap-3 cursor-pointer transition-colors"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            style={{ backgroundColor: item.primaryColor }}
                            className="w-1.5 h-1.5 rounded-full shrink-0"
                          />
                          <span className="text-xs font-mono font-medium text-zinc-900 dark:text-zinc-100 truncate">
                            {item.path}
                          </span>
                        </div>
                        <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate pl-3.5">
                          {item.authorsLabel} · line {item.firstLine}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums shrink-0">
                        {item.addedCount > 0 && (
                          <span className="text-emerald-600 dark:text-emerald-400">
                            +{item.addedCount}
                          </span>
                        )}
                        {item.modifiedCount > 0 && (
                          <span className="text-amber-600 dark:text-amber-400">
                            ~{item.modifiedCount}
                          </span>
                        )}
                        {item.deletedLineCount > 0 && (
                          <span className="text-red-600 dark:text-red-400">
                            -{item.deletedLineCount}
                          </span>
                        )}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="divide-y divide-zinc-200/80 dark:divide-white/[0.08]">
              {pendingOutgoingRequest && pendingOutgoingRequest.status === 'pending' && (
                <div className="px-5 py-3.5 bg-zinc-50/70 dark:bg-[#0A0B0E]/60 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-zinc-950 dark:text-zinc-100 truncate">
                      Waiting for {pendingOutgoingRequest.ownerName}
                    </span>
                    <span className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400 shrink-0 tabular-nums">
                      {formatCollabCodeDisplay(pendingOutgoingRequest.code)}
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    Request sent for {pendingOutgoingRequest.workspaceTitle}. Opens automatically once accepted.
                  </p>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        await onCancelOutgoingRequest();
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white cursor-pointer transition-colors"
                  >
                    Cancel request
                  </button>
                </div>
              )}

              {pendingOutgoingRequest && pendingOutgoingRequest.status === 'declined' && (
                <div className="px-5 py-3 bg-red-50/70 dark:bg-red-950/25 flex items-center justify-between gap-2 text-xs text-red-700 dark:text-red-300">
                  <span>
                    Request for &ldquo;{pendingOutgoingRequest.workspaceTitle}&rdquo; was declined.
                  </span>
                  <button
                    type="button"
                    onClick={() => onCancelOutgoingRequest()}
                    className="text-[11px] underline cursor-pointer shrink-0"
                  >
                    Dismiss
                  </button>
                </div>
              )}

              <form onSubmit={handleSendCodeRequest}>
                <div className="p-5 space-y-2">
                  <label
                    htmlFor="collab-join-code-input"
                    className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    Invite code
                  </label>
                  <input
                    id="collab-join-code-input"
                    ref={codeInputRef}
                    type="text"
                    value={joinInput}
                    onChange={(e) => setJoinInput(formatCodeTypingInput(e.target.value))}
                    placeholder="K7M-9P2"
                    className="w-full h-11 px-4 text-center text-base font-mono font-semibold tracking-[0.22em] bg-zinc-50 dark:bg-[#0A0B0E] border border-zinc-200 dark:border-white/[0.1] rounded-lg text-zinc-950 dark:text-zinc-100 placeholder:text-zinc-300 dark:placeholder:text-zinc-700 focus:outline-none focus:border-zinc-950 dark:focus:border-white/30"
                  />
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    Enter the 6-character code or invite link shared by the project owner.
                  </p>
                </div>

                <div className="px-5 py-3 border-t border-zinc-200/80 dark:border-white/[0.08] flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="h-8 px-3.5 text-xs font-medium text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.06] rounded-lg transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={busy || !isCodeInputReady}
                    className="h-8 inline-flex items-center justify-center gap-1.5 px-4 text-xs font-semibold text-white bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 disabled:opacity-35 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{busy ? 'Sending...' : 'Send Request'}</span>
                  </button>
                </div>
              </form>

              {collabRefs.length > 0 && (
                <div className="py-3">
                  <div className="px-5 pb-2 text-xs font-medium text-zinc-500 dark:text-zinc-400">
                    Recent rooms ({collabRefs.length})
                  </div>
                  <div className="divide-y divide-zinc-100 dark:divide-white/[0.05] max-h-44 overflow-y-auto">
                    {collabRefs.map((ref) => {
                      const isCurrent = collabWorkspace?.id === ref.workspaceId;
                      return (
                        <button
                          key={ref.workspaceId}
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            setBusy(true);
                            setError(null);
                            try {
                              await onJoinRoom(ref.workspaceId, null);
                              onClose();
                            } catch (err) {
                              setError(
                                err instanceof Error ? err.message : 'Unable to open shared project.',
                              );
                            } finally {
                              setBusy(false);
                            }
                          }}
                          className="w-full px-5 py-2.5 text-left hover:bg-zinc-50 dark:hover:bg-white/[0.03] flex items-center justify-between gap-2 transition-colors cursor-pointer"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-medium text-zinc-900 dark:text-zinc-100 truncate">
                              {ref.title}
                            </div>
                            <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                              {ref.ownerName} · {formatRoleLabel(ref.role)}
                            </div>
                          </div>
                          <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 shrink-0">
                            {isCurrent ? 'Active' : 'Open'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
