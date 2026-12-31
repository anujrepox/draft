import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  Check,
  FileCode2,
  Pencil,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import {
  TodoItem,
  TodoPriority,
  WorkspaceChatMessage,
  WorkspaceMemberRecord,
  WorkspaceMemberRole,
  WorkspaceNote,
  WorkspacePresenceRecord,
} from '../types';
import { pickCollaboratorColor } from '../utils/workspaceCollab';
import { ChatSolidIcon } from './ProviderLogos';
import { CollabTodoView } from './CollabTodoView';
import { CollabNotebookView } from './CollabNotebookView';

const PRESENCE_STALE_MS = 65_000;
const GROUP_WINDOW_MS = 180_000;

function formatMessageTime(ms: number): string {
  try {
    return new Date(ms).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

function renderMessageText(text: string): React.ReactNode {
  // Split inline `code` segments cleanly without raw HTML injection
  const segments = text.split(/(`[^`\n]{1,180}`)/g);
  return segments.map((part, idx) => {
    if (part.startsWith('`') && part.endsWith('`') && part.length >= 2) {
      return (
        <code
          key={idx}
          className="px-1 py-0.5 mx-0.5 rounded bg-zinc-200/75 dark:bg-white/[0.1] font-mono text-[11.5px] text-zinc-900 dark:text-zinc-100"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export interface CollabChatViewProps {
  messages: WorkspaceChatMessage[];
  currentUserId: string | null;
  isRoomOwner: boolean;
  members: WorkspaceMemberRecord[];
  presence: WorkspacePresenceRecord[];
  activeFilePath: string | null;
  workspaceTitle: string;
  isBlackSurface?: boolean;
  onSendMessage: (body: string, filePath?: string | null) => Promise<void>;
  onEditMessage: (messageId: string, body: string) => Promise<void>;
  onDeleteMessage: (messageId: string) => Promise<void>;
  onOpenFile?: (filePath: string) => void;
  compactHeader?: boolean;
}

export const CollabChatView: React.FC<CollabChatViewProps> = ({
  messages,
  currentUserId,
  isRoomOwner,
  members,
  presence,
  activeFilePath,
  workspaceTitle,
  isBlackSurface = false,
  onSendMessage,
  onEditMessage,
  onDeleteMessage,
  onOpenFile,
  compactHeader = false,
}) => {
  const [draft, setDraft] = useState('');
  const [attachActiveFile, setAttachActiveFile] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingBody, setEditingBody] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [isAtBottom, setIsAtBottom] = useState(true);
  const [hasUnreadBelow, setHasUnreadBelow] = useState(false);

  const listRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const prevMessageCountRef = useRef(messages.length);

  const onlineCollaborators = useMemo(() => {
    const now = Date.now();
    const active = presence.filter((p) => now - p.lastSeenAtMs <= PRESENCE_STALE_MS);
    if (active.length > 0) return active;
    return members.map((m) => ({
      id: m.id,
      workspaceId: m.workspaceId,
      userId: m.userId,
      displayName: m.displayName,
      color: pickCollaboratorColor(m.userId),
      activeFilePath: '',
      isEditing: false,
      lastSeenAtMs: m.updatedAtMs,
    }));
  }, [presence, members]);

  const roleByUid = useMemo(() => {
    const map = new Map<string, WorkspaceMemberRole>();
    for (const m of members) {
      map.set(m.userId, m.role);
    }
    return map;
  }, [members]);

  const scrollToBottom = (behavior: ScrollBehavior = 'smooth') => {
    const el = listRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior });
    setIsAtBottom(true);
    setHasUnreadBelow(false);
  };

  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, []);

  useEffect(() => {
    const prevCount = prevMessageCountRef.current;
    prevMessageCountRef.current = messages.length;
    if (messages.length > prevCount) {
      const latest = messages[messages.length - 1];
      const sentBySelf = Boolean(currentUserId && latest?.senderUid === currentUserId);
      if (isAtBottom || sentBySelf) {
        requestAnimationFrame(() => scrollToBottom(prevCount === 0 ? 'auto' : 'smooth'));
      } else {
        setHasUnreadBelow(true);
      }
    }
  }, [messages, isAtBottom, currentUserId]);

  const handleScroll = () => {
    const el = listRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const atBottom = distanceFromBottom < 48;
    setIsAtBottom(atBottom);
    if (atBottom) {
      setHasUnreadBelow(false);
    }
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const clean = draft.trim();
    if (!clean || sending || !currentUserId) return;
    setSending(true);
    setError(null);
    const attachedPath = attachActiveFile && activeFilePath ? activeFilePath : '';
    try {
      await onSendMessage(clean, attachedPath);
      setDraft('');
      setAttachActiveFile(false);
      if (textareaRef.current) {
        textareaRef.current.style.height = 'auto';
      }
      requestAnimationFrame(() => scrollToBottom('smooth'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send message.');
    } finally {
      setSending(false);
    }
  };

  const handleCommitEdit = async (msg: WorkspaceChatMessage) => {
    const clean = editingBody.trim();
    if (!clean || clean === msg.body) {
      setEditingId(null);
      return;
    }
    setSavingEdit(true);
    setError(null);
    try {
      await onEditMessage(msg.id, clean);
      setEditingId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update message.');
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      {/* Quiet Team Presence Strip */}
      <div
        className={`px-4 py-2 border-b flex items-center justify-between gap-2 shrink-0 ${
          isBlackSurface
            ? 'border-zinc-200/80 dark:border-white/[0.08] bg-zinc-50/70 dark:bg-[#08080b]'
            : 'border-zinc-200/80 dark:border-zinc-800/80 bg-zinc-50/70 dark:bg-zinc-900/40'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <div className="flex items-center -space-x-1.5 shrink-0">
            {onlineCollaborators.slice(0, 5).map((person) => (
              <span
                key={person.userId}
                title={
                  person.activeFilePath
                    ? `${person.displayName} · ${person.activeFilePath}`
                    : person.displayName
                }
                style={{ backgroundColor: person.color }}
                className="w-5 h-5 rounded-full text-white text-[10px] font-semibold flex items-center justify-center ring-2 ring-white dark:ring-[#111216]"
              >
                {person.displayName.charAt(0).toUpperCase()}
              </span>
            ))}
          </div>
          <span className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
            {compactHeader ? (
              <>
                {members.length} in room
                {onlineCollaborators.length > 0 ? ` · ${onlineCollaborators.length} active` : ''}
              </>
            ) : (
              <>
                {onlineCollaborators.length} active · {members.length} in room
              </>
            )}
          </span>
        </div>
        <span className="font-mono text-[11px] tabular-nums text-zinc-400 dark:text-zinc-500 shrink-0">
          {messages.length} {messages.length === 1 ? 'msg' : 'msgs'}
        </span>
      </div>

      {/* Scrollable Messages Feed */}
      <div className="relative flex-1 min-h-0">
        <div
          ref={listRef}
          onScroll={handleScroll}
          className="h-full overflow-y-auto px-4 py-3.5 space-y-2.5"
        >
          {messages.length === 0 ? (
            <div className="h-full min-h-[200px] flex flex-col items-center justify-center text-center px-4">
              <div className="w-9 h-9 rounded-lg bg-zinc-100 dark:bg-white/[0.06] flex items-center justify-center mb-2.5">
                <ChatSolidIcon className="w-4 h-4 text-zinc-500 dark:text-zinc-400" />
              </div>
              <p className="text-xs font-medium text-zinc-900 dark:text-zinc-100">
                Team chat for {workspaceTitle}
              </p>
              <p className="text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400 mt-1 max-w-[230px]">
                Discuss changes, share `code` snippets, or reference files in real time.
              </p>
            </div>
          ) : (
            messages.map((msg, idx) => {
              const prev = idx > 0 ? messages[idx - 1] : null;
              const isSelf = Boolean(currentUserId && msg.senderUid === currentUserId);
              const canDelete = isSelf || isRoomOwner;
              const isGrouped = Boolean(
                prev &&
                  prev.senderUid === msg.senderUid &&
                  msg.createdAtMs - prev.createdAtMs < GROUP_WINDOW_MS,
              );
              const role = roleByUid.get(msg.senderUid);
              const isEditing = editingId === msg.id;

              return (
                <div
                  key={msg.id}
                  className={`group flex flex-col ${
                    isSelf ? 'items-end' : 'items-start'
                  } ${isGrouped ? '-mt-1' : 'pt-1'}`}
                >
                  {!isGrouped && (
                    <div
                      className={`flex items-center gap-1.5 mb-1 px-0.5 ${
                        isSelf ? 'flex-row-reverse' : 'flex-row'
                      }`}
                    >
                      {!isSelf && (
                        <span
                          style={{ backgroundColor: msg.senderColor }}
                          className="w-4 h-4 rounded-full text-white text-[9px] font-semibold flex items-center justify-center shrink-0"
                        >
                          {msg.senderName.charAt(0).toUpperCase()}
                        </span>
                      )}
                      <span className="text-[11px] font-medium text-zinc-700 dark:text-zinc-300 truncate max-w-[150px]">
                        {isSelf ? 'You' : msg.senderName}
                      </span>
                      {role === 'owner' && !isSelf && (
                        <span className="text-[10px] text-zinc-400 dark:text-zinc-500">
                          Admin
                        </span>
                      )}
                      <span className="font-mono text-[10px] tabular-nums text-zinc-400 dark:text-zinc-500">
                        {formatMessageTime(msg.createdAtMs)}
                      </span>
                    </div>
                  )}

                  <div
                    className={`relative max-w-[88%] flex items-start gap-1 ${
                      isSelf ? 'flex-row-reverse' : 'flex-row'
                    }`}
                  >
                    {isEditing ? (
                      <div className="w-full min-w-[210px] space-y-1.5 bg-zinc-50 dark:bg-[#0A0B0E] border border-zinc-300 dark:border-white/[0.18] rounded-xl p-2">
                        <textarea
                          value={editingBody}
                          onChange={(e) => setEditingBody(e.target.value)}
                          maxLength={1500}
                          rows={2}
                          autoFocus
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && !e.shiftKey) {
                              e.preventDefault();
                              void handleCommitEdit(msg);
                            } else if (e.key === 'Escape') {
                              e.preventDefault();
                              setEditingId(null);
                            }
                          }}
                          className="w-full bg-transparent text-xs text-zinc-900 dark:text-zinc-100 resize-none focus:outline-none leading-relaxed"
                        />
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="h-6 px-2 text-[11px] text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 rounded cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={savingEdit || !editingBody.trim()}
                            onClick={() => void handleCommitEdit(msg)}
                            className="h-6 inline-flex items-center gap-1 px-2 text-[11px] font-medium text-white bg-zinc-950 dark:bg-white dark:text-zinc-950 rounded cursor-pointer disabled:opacity-45"
                          >
                            <Check className="w-3 h-3" />
                            <span>Save</span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div
                        className={`rounded-xl px-3 py-2 text-xs leading-relaxed break-words whitespace-pre-wrap ${
                          isSelf
                            ? 'bg-zinc-900 text-zinc-50 dark:bg-zinc-100 dark:text-zinc-950'
                            : isBlackSurface
                              ? 'bg-zinc-100 text-zinc-900 dark:bg-white/[0.06] dark:text-zinc-100 border border-zinc-200/70 dark:border-white/[0.08]'
                              : 'bg-zinc-100 text-zinc-900 dark:bg-zinc-800/90 dark:text-zinc-100 border border-zinc-200/70 dark:border-zinc-700/70'
                        }`}
                      >
                        {msg.filePath && (
                          <button
                            type="button"
                            onClick={() => onOpenFile?.(msg.filePath)}
                            title={`Open ${msg.filePath}`}
                            className={`mb-1.5 inline-flex items-center gap-1 text-[10.5px] font-mono transition-opacity hover:opacity-100 cursor-pointer ${
                              isSelf
                                ? 'text-zinc-300 dark:text-zinc-600 hover:text-white dark:hover:text-zinc-950'
                                : 'text-blue-700 dark:text-blue-400 hover:underline'
                            }`}
                          >
                            <FileCode2 className="w-3 h-3 shrink-0" />
                            <span className="truncate max-w-[190px]">{msg.filePath}</span>
                          </button>
                        )}
                        <div>
                          {renderMessageText(msg.body)}
                          {msg.isEdited && (
                            <span
                              className={`ml-1.5 text-[10px] ${
                                isSelf
                                  ? 'text-zinc-400 dark:text-zinc-500'
                                  : 'text-zinc-400 dark:text-zinc-500'
                              }`}
                            >
                              (edited)
                            </span>
                          )}
                        </div>
                      </div>
                    )}

                    {!isEditing && (isSelf || canDelete) && (
                      <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity pt-1 shrink-0">
                        {isSelf && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(msg.id);
                              setEditingBody(msg.body);
                            }}
                            title="Edit message"
                            aria-label="Edit message"
                            className="p-1 text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 rounded cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => void onDeleteMessage(msg.id)}
                            title="Delete message"
                            aria-label="Delete message"
                            className="p-1 text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 rounded cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {hasUnreadBelow && (
          <button
            type="button"
            onClick={() => scrollToBottom('smooth')}
            className="absolute bottom-3 left-1/2 -translate-x-1/2 h-7 px-3 inline-flex items-center gap-1.5 text-[11px] font-medium text-white bg-zinc-950 dark:bg-white dark:text-zinc-950 rounded-full shadow-lg cursor-pointer whitespace-nowrap"
          >
            <ArrowDown className="w-3 h-3" />
            <span>New messages</span>
          </button>
        )}
      </div>

      {/* Error alert if send/edit/delete fails */}
      {error && (
        <div
          role="alert"
          className="mx-3 mb-2 px-2.5 py-1.5 rounded-md bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-[11px] text-red-700 dark:text-red-300 flex items-center justify-between gap-2"
        >
          <span className="truncate">{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            aria-label="Dismiss error"
            className="shrink-0 hover:opacity-80 cursor-pointer"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      )}

      {/* Message Composer */}
      <form
        onSubmit={handleSubmit}
        className={`p-3 border-t shrink-0 space-y-2 ${
          isBlackSurface
            ? 'border-zinc-200/80 dark:border-white/[0.08] bg-[#FAFAFA] dark:bg-[#050506]'
            : 'border-zinc-200/80 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950'
        }`}
      >
        {activeFilePath && (
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setAttachActiveFile((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2 py-1 text-[11px] font-mono rounded-md border transition-colors cursor-pointer max-w-full ${
                attachActiveFile
                  ? 'bg-blue-50 dark:bg-blue-950/50 border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300'
                  : 'bg-white dark:bg-white/[0.04] border-zinc-200 dark:border-white/[0.08] text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
              title={
                attachActiveFile
                  ? `Will link ${activeFilePath} on this message`
                  : `Attach ${activeFilePath} reference`
              }
            >
              <FileCode2 className="w-3 h-3 shrink-0" />
              <span className="truncate">
                {attachActiveFile ? `Linked: ${activeFilePath}` : `Link ${activeFilePath}`}
              </span>
            </button>
            <span className="text-[10px] text-zinc-400 dark:text-zinc-500 whitespace-nowrap shrink-0">
              Enter to send
            </span>
          </div>
        )}

        <div className="flex items-end gap-2">
          <textarea
            ref={textareaRef}
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              const el = e.currentTarget;
              el.style.height = 'auto';
              el.style.height = `${Math.min(el.scrollHeight, 108)}px`;
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void handleSubmit();
              }
            }}
            rows={1}
            maxLength={1500}
            disabled={sending || !currentUserId}
            placeholder="Message your team..."
            aria-label="Team chat message"
            className={`flex-1 min-w-0 min-h-[36px] max-h-[108px] px-3 py-2 text-xs rounded-lg border resize-none leading-relaxed focus:outline-none transition-colors ${
              isBlackSurface
                ? 'bg-white dark:bg-[#0B0C10] border-zinc-200 dark:border-white/[0.1] text-zinc-950 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-600 focus:border-zinc-900 dark:focus:border-white/30'
                : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-950 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:border-blue-600'
            }`}
          />
          <button
            type="submit"
            disabled={sending || !draft.trim() || !currentUserId}
            aria-label="Send message"
            title="Send message (Enter)"
            className="h-9 w-9 inline-flex items-center justify-center rounded-lg text-white bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
          </button>
        </div>
      </form>
    </div>
  );
};

export type CollabDrawerTab = 'chat' | 'todos' | 'notebook';

interface CollabChatPanelProps extends CollabChatViewProps {
  isOpen: boolean;
  onClose: () => void;
  activeTab?: CollabDrawerTab;
  onChangeTab?: (tab: CollabDrawerTab) => void;
  todos?: TodoItem[];
  activeTodoCount?: number;
  notes?: WorkspaceNote[];
  isReadOnly?: boolean;
  unreadChatCount?: number;
  onAddTodo?: (title: string, priority: TodoPriority) => Promise<void> | void;
  onToggleTodo?: (todo: TodoItem) => Promise<void> | void;
  onUpdateTodo?: (
    todoId: string,
    patch: { title?: string; priority?: TodoPriority },
  ) => Promise<void> | void;
  onDeleteTodo?: (todoId: string) => Promise<void> | void;
  onClearCompletedTodos?: (completedIds: string[]) => Promise<void> | void;
  onCreateNote?: (title: string, body?: string) => Promise<string | void>;
  onUpdateNote?: (
    noteId: string,
    patch: { title?: string; body?: string; pinned?: boolean },
  ) => Promise<void>;
  onDeleteNote?: (noteId: string) => Promise<void>;
  onNotify?: (message: string) => void;
}

export const CollabChatPanel: React.FC<CollabChatPanelProps> = ({
  isOpen,
  onClose,
  isBlackSurface = false,
  workspaceTitle,
  activeTab = 'chat',
  onChangeTab,
  todos = [],
  activeTodoCount = 0,
  notes = [],
  isReadOnly = false,
  unreadChatCount = 0,
  onAddTodo,
  onToggleTodo,
  onUpdateTodo,
  onDeleteTodo,
  onClearCompletedTodos,
  onCreateNote,
  onUpdateNote,
  onDeleteNote,
  onNotify,
  ...viewProps
}) => {
  if (!isOpen) return null;

  const hasMultiTabs = Boolean(onChangeTab && onAddTodo && onCreateNote);

  return (
    <aside
      aria-label="Collaboration Panel"
      className={`fixed inset-y-0 right-0 z-40 w-[340px] max-w-[92vw] lg:static lg:z-auto lg:w-[340px] xl:w-[360px] shrink-0 border-l flex flex-col overflow-hidden shadow-2xl lg:shadow-none ${
        isBlackSurface
          ? 'bg-white dark:bg-[#050506] border-zinc-200/80 dark:border-white/[0.08]'
          : 'bg-white dark:bg-[#09090D] border-zinc-200/80 dark:border-zinc-800'
      }`}
    >
      <div
        className={`h-10 px-3.5 border-b flex items-center justify-between gap-2 shrink-0 ${
          isBlackSurface
            ? 'border-zinc-200/80 dark:border-white/[0.08] bg-[#FAFAFA] dark:bg-[#050506]'
            : 'border-zinc-200/80 dark:border-zinc-800 bg-zinc-50/80 dark:bg-zinc-950'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <ChatSolidIcon className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
          <span className="text-xs font-semibold text-zinc-950 dark:text-zinc-100 truncate">
            {activeTab === 'todos'
              ? 'Team To-Do'
              : activeTab === 'notebook'
                ? 'Notebook'
                : 'Team Chat'}
          </span>
          <span className="text-[11px] text-zinc-400 dark:text-zinc-500 truncate">
            · {workspaceTitle}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          title="Close collaboration panel"
          aria-label="Close collaboration panel"
          className="p-1 text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200/60 dark:hover:bg-white/[0.08] rounded-md transition-colors cursor-pointer shrink-0"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {hasMultiTabs && onChangeTab && (
        <div
          className={`px-3.5 border-b flex items-center gap-4 shrink-0 ${
            isBlackSurface
              ? 'border-zinc-200/80 dark:border-white/[0.08] bg-[#FAFAFA] dark:bg-[#050506]'
              : 'border-zinc-200/80 dark:border-zinc-800 bg-zinc-50/60 dark:bg-zinc-950'
          }`}
        >
          {(
            [
              { id: 'chat', label: 'Chat', badge: unreadChatCount > 0 ? unreadChatCount : 0 },
              { id: 'todos', label: 'To-Do', badge: activeTodoCount > 0 ? activeTodoCount : 0 },
              { id: 'notebook', label: 'Notebook', badge: notes.length > 0 ? notes.length : 0 },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onChangeTab(item.id)}
              className={`py-2 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1 ${
                activeTab === item.id
                  ? 'border-zinc-950 dark:border-white text-zinc-950 dark:text-white'
                  : 'border-transparent text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              <span>{item.label}</span>
              {item.badge > 0 && (
                <span
                  className={`font-mono text-[10.5px] tabular-nums ${
                    item.id === 'chat' && unreadChatCount > 0
                      ? 'text-blue-600 dark:text-blue-400'
                      : 'text-zinc-400 dark:text-zinc-500'
                  }`}
                >
                  ({item.badge})
                </span>
              )}
            </button>
          ))}
        </div>
      )}

      {activeTab === 'todos' && onAddTodo && onToggleTodo && onUpdateTodo && onDeleteTodo && onClearCompletedTodos ? (
        <CollabTodoView
          todos={todos}
          isReadOnly={isReadOnly}
          isBlackSurface={isBlackSurface}
          onAddTodo={onAddTodo}
          onToggleTodo={onToggleTodo}
          onUpdateTodo={onUpdateTodo}
          onDeleteTodo={onDeleteTodo}
          onClearCompleted={onClearCompletedTodos}
        />
      ) : activeTab === 'notebook' && onCreateNote && onUpdateNote && onDeleteNote ? (
        <CollabNotebookView
          notes={notes}
          isReadOnly={isReadOnly}
          isBlackSurface={isBlackSurface}
          onCreateNote={onCreateNote}
          onUpdateNote={onUpdateNote}
          onDeleteNote={onDeleteNote}
          onNotify={onNotify}
        />
      ) : (
        <CollabChatView
          {...viewProps}
          workspaceTitle={workspaceTitle}
          isBlackSurface={isBlackSurface}
          compactHeader
        />
      )}
    </aside>
  );
};
