import React, { useEffect, useState } from 'react';
import {
  X,
  Download,
  Trash2,
  Code2,
  LogOut,
  ExternalLink,
  FolderOpen,
  MessageSquare,
  Heart,
} from 'lucide-react';
import { User } from 'firebase/auth';
import {
  CommunityPostRecord,
  GitHubStatus,
  ProjectItem,
  WorkspaceFile,
} from '../types';
import {
  downloadCleanWorkspaceZip,
  formatPrice,
  slugify,
} from '../utils/zipDownload';
import { GitHubLogo } from './ProviderLogos';

export interface SavedWorkHistoryItem {
  id: string;
  storageId: string;
  kind: 'saved' | 'snapshot' | 'draft';
  title: string;
  sourceLabel: string;
  files: WorkspaceFile[];
  folders: string[];
  updatedAtMs: number;
}

const WORKSPACE_DRAFT_KEY = 'draftline_workspace_draft_v1';
const WORKSPACE_SNAPSHOTS_KEY = 'draftline_workspace_snapshots_v1';
const WORKSPACE_PROJECTS_KEY = 'draftline_workspace_projects_v1';

export function readSavedWorkHistory(): SavedWorkHistoryItem[] {
  if (typeof window === 'undefined') return [];
  const items: SavedWorkHistoryItem[] = [];

  try {
    const rawProjects = window.localStorage.getItem(WORKSPACE_PROJECTS_KEY);
    if (rawProjects) {
      const parsed = JSON.parse(rawProjects) as Array<{
        id?: string;
        siteTitle?: string;
        sourceOrigin?: string;
        files?: WorkspaceFile[];
        folders?: string[];
        updatedAtMs?: number;
      }>;
      if (Array.isArray(parsed)) {
        for (const p of parsed) {
          if (!p?.id || !Array.isArray(p.files) || p.files.length === 0) continue;
          items.push({
            id: `saved:${p.id}`,
            storageId: p.id,
            kind: 'saved',
            title: p.siteTitle?.trim() || 'Untitled Workspace',
            sourceLabel: p.sourceOrigin?.trim() || 'Saved project',
            files: p.files,
            folders: Array.isArray(p.folders) ? p.folders : [],
            updatedAtMs: typeof p.updatedAtMs === 'number' ? p.updatedAtMs : 0,
          });
        }
      }
    }
  } catch {
    // ignore malformed local storage
  }

  try {
    const rawSnapshots = window.localStorage.getItem(WORKSPACE_SNAPSHOTS_KEY);
    if (rawSnapshots) {
      const parsed = JSON.parse(rawSnapshots) as Array<{
        id?: string;
        label?: string;
        siteTitle?: string;
        files?: WorkspaceFile[];
        folders?: string[];
        createdAtMs?: number;
      }>;
      if (Array.isArray(parsed)) {
        for (const s of parsed) {
          if (!s?.id || !Array.isArray(s.files) || s.files.length === 0) continue;
          items.push({
            id: `snap:${s.id}`,
            storageId: s.id,
            kind: 'snapshot',
            title: s.siteTitle?.trim() || 'Untitled Snapshot',
            sourceLabel: s.label?.trim() || 'Snapshot',
            files: s.files,
            folders: Array.isArray(s.folders) ? s.folders : [],
            updatedAtMs: typeof s.createdAtMs === 'number' ? s.createdAtMs : 0,
          });
        }
      }
    }
  } catch {
    // ignore malformed local storage
  }

  try {
    const rawDraft = window.localStorage.getItem(WORKSPACE_DRAFT_KEY);
    if (rawDraft) {
      const draft = JSON.parse(rawDraft) as {
        activeProjectId?: string | null;
        siteTitle?: string;
        files?: WorkspaceFile[];
        folders?: string[];
        sourceOrigin?: string;
      };
      if (Array.isArray(draft?.files) && draft.files.length > 0) {
        const draftTitle = draft.siteTitle?.trim() || 'Current Draft';
        const alreadySaved = Boolean(
          draft.activeProjectId &&
            items.some((i) => i.kind === 'saved' && i.storageId === draft.activeProjectId),
        );
        if (!alreadySaved) {
          items.push({
            id: 'draft:current',
            storageId: 'current',
            kind: 'draft',
            title: draftTitle,
            sourceLabel: 'Active workspace draft',
            files: draft.files,
            folders: Array.isArray(draft.folders) ? draft.folders : [],
            updatedAtMs: Date.now(),
          });
        }
      }
    }
  } catch {
    // ignore malformed local storage
  }

  return items.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
}

export function deleteSavedWorkHistoryItem(entry: SavedWorkHistoryItem): SavedWorkHistoryItem[] {
  if (typeof window === 'undefined') return [];
  try {
    if (entry.kind === 'saved') {
      const raw = window.localStorage.getItem(WORKSPACE_PROJECTS_KEY);
      const parsed = raw ? (JSON.parse(raw) as Array<{ id?: string }>) : [];
      const next = Array.isArray(parsed)
        ? parsed.filter((p) => p?.id !== entry.storageId)
        : [];
      window.localStorage.setItem(WORKSPACE_PROJECTS_KEY, JSON.stringify(next));
    } else if (entry.kind === 'snapshot') {
      const raw = window.localStorage.getItem(WORKSPACE_SNAPSHOTS_KEY);
      const parsed = raw ? (JSON.parse(raw) as Array<{ id?: string }>) : [];
      const next = Array.isArray(parsed)
        ? parsed.filter((s) => s?.id !== entry.storageId)
        : [];
      window.localStorage.setItem(WORKSPACE_SNAPSHOTS_KEY, JSON.stringify(next));
    } else if (entry.kind === 'draft') {
      window.localStorage.removeItem(WORKSPACE_DRAFT_KEY);
    }
  } catch {
    // ignore storage errors
  }
  return readSavedWorkHistory();
}

function formatHistoryDate(ms: number): string {
  if (!ms || ms <= 0) return 'Saved locally';
  try {
    return new Date(ms).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return 'Saved locally';
  }
}

interface LibraryDrawerProps {
  isOpen: boolean;
  user: User | null;
  isAdmin: boolean;
  darkSurface?: 'default' | 'black';
  githubStatus: GitHubStatus | null;
  myProjects: ProjectItem[];
  myContributions: CommunityPostRecord[];
  onClose: () => void;
  onSignOut: () => Promise<void>;
  onConnectGitHub: () => Promise<void>;
  onDisconnectGitHub: () => Promise<void>;
  onOpenSavedWork: (entry: SavedWorkHistoryItem) => void;
  onOpenProjectInWorkspace: (project: ProjectItem) => void;
  onInspectProject: (project: ProjectItem) => void;
  onDeleteProject: (projectId: string) => Promise<void>;
  onOpenContribution: (post: CommunityPostRecord) => void;
  onDeleteContribution: (postId: string) => Promise<void>;
  onOpenWorkspace: () => void;
  onOpenCommunity: () => void;
  onOpenPublish: () => void;
  onNotify: (message: string) => void;
}

type DrawerTab = 'saved' | 'projects' | 'contributions';

export const LibraryDrawer: React.FC<LibraryDrawerProps> = ({
  isOpen,
  user,
  isAdmin,
  darkSurface = 'black',
  githubStatus,
  myProjects,
  myContributions,
  onClose,
  onSignOut,
  onConnectGitHub,
  onDisconnectGitHub,
  onOpenSavedWork,
  onOpenProjectInWorkspace,
  onInspectProject,
  onDeleteProject,
  onOpenContribution,
  onDeleteContribution,
  onOpenWorkspace,
  onOpenCommunity,
  onOpenPublish,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<DrawerTab>('saved');
  const [savedWork, setSavedWork] = useState<SavedWorkHistoryItem[]>([]);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyDeleteId, setBusyDeleteId] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setConfirmDeleteId(null);
      return;
    }
    setSavedWork(readSavedWorkHistory());
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isOpen, onClose]);

  if (!isOpen || !user) return null;

  const drawerSurfaceClass =
    darkSurface === 'black' ? 'dark:bg-[#070709]' : 'dark:bg-[#0b0d13]';

  return (
    <div
      className="fixed inset-0 z-[70] flex justify-end bg-black/60 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Account History and Projects"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-[520px] h-full bg-white ${drawerSurfaceClass} border-l border-slate-200 dark:border-zinc-800 flex flex-col shadow-2xl`}
      >
        {/* Account Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-zinc-800/80 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            {user.photoURL ? (
              <img
                src={user.photoURL}
                alt={user.displayName || 'Account avatar'}
                referrerPolicy="no-referrer"
                className="w-9 h-9 rounded-lg object-cover border border-slate-200 dark:border-zinc-800 shrink-0"
              />
            ) : (
              <span className="w-9 h-9 rounded-lg bg-slate-900 dark:bg-zinc-100 text-white dark:text-zinc-950 text-xs font-semibold flex items-center justify-center shrink-0">
                {(user.displayName || user.email || 'U').charAt(0).toUpperCase()}
              </span>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <h2 className="text-sm font-semibold tracking-tight text-slate-950 dark:text-zinc-50 truncate">
                  {user.displayName || user.email}
                </h2>
                {isAdmin && (
                  <span className="text-[11px] font-medium text-blue-600 dark:text-blue-400 shrink-0">
                    Owner
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 dark:text-zinc-400 truncate">
                {user.email}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-zinc-300 hover:text-slate-950 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-zinc-900 rounded-lg transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign out</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close history drawer"
              className="p-1.5 text-slate-400 hover:text-slate-950 dark:text-zinc-500 dark:hover:text-zinc-100 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-900 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* GitHub Connection Row */}
        <div className="px-6 py-3 bg-slate-50/70 dark:bg-zinc-950/80 border-b border-slate-200 dark:border-zinc-800/80 flex items-center justify-between gap-3">
          {githubStatus?.connected && githubStatus.user ? (
            <>
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src={githubStatus.user.avatarUrl}
                  alt={githubStatus.user.login}
                  referrerPolicy="no-referrer"
                  className="w-6 h-6 rounded-md border border-slate-200 dark:border-zinc-800 shrink-0"
                />
                <div className="min-w-0 flex items-center gap-2 text-xs">
                  <span className="font-medium text-slate-900 dark:text-zinc-100 truncate">
                    @{githubStatus.user.login}
                  </span>
                  <a
                    href={githubStatus.user.profileUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-slate-500 dark:text-zinc-400 hover:text-blue-600 dark:hover:text-blue-400"
                  >
                    <span>GitHub</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
              <button
                type="button"
                onClick={onDisconnectGitHub}
                className="px-2.5 py-1 text-[11px] font-medium text-slate-600 dark:text-zinc-300 border border-slate-200 dark:border-zinc-800 hover:bg-white dark:hover:bg-zinc-900 rounded-md cursor-pointer whitespace-nowrap shrink-0 transition-colors"
              >
                Disconnect
              </button>
            </>
          ) : (
            <>
              <div className="flex items-center gap-2 min-w-0">
                <GitHubLogo className="w-3.5 h-3.5 text-slate-700 dark:text-zinc-300 shrink-0" />
                <span className="text-xs text-slate-600 dark:text-zinc-400 truncate">
                  Connect GitHub to import or push repositories
                </span>
              </div>
              <button
                type="button"
                onClick={onConnectGitHub}
                className="px-2.5 py-1 text-[11px] font-medium text-slate-900 dark:text-zinc-100 bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 hover:bg-slate-100 dark:hover:bg-zinc-800 rounded-md cursor-pointer whitespace-nowrap shrink-0 transition-colors"
              >
                Connect
              </button>
            </>
          )}
        </div>

        {/* History Tabs: Saved Work · Projects · Contributions */}
        <div className="px-6 pt-3 border-b border-slate-200 dark:border-zinc-800/80 flex items-center gap-6">
          {(
            [
              { id: 'saved', label: 'Saved Work', count: savedWork.length },
              { id: 'projects', label: 'Projects', count: myProjects.length },
              { id: 'contributions', label: 'Contributions', count: myContributions.length },
            ] as const
          ).map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id);
                  setConfirmDeleteId(null);
                }}
                className={`pb-3 text-xs font-medium border-b-2 -mb-px transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5 ${
                  active
                    ? 'border-blue-600 dark:border-blue-500 text-slate-950 dark:text-zinc-50 font-semibold'
                    : 'border-transparent text-slate-500 dark:text-zinc-400 hover:text-slate-950 dark:hover:text-zinc-200'
                }`}
              >
                <span>{tab.label}</span>
                <span className="font-mono text-[11px] tabular-nums text-slate-400 dark:text-zinc-500">
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* History Feed */}
        <div className="flex-1 overflow-y-auto p-6 space-y-3">
          {activeTab === 'saved' && (
            <>
              {savedWork.length === 0 ? (
                <div className="py-12 px-4 text-center space-y-3">
                  <p className="text-xs text-slate-500 dark:text-zinc-400">
                    No saved workspace history yet. Drafts, saved projects, and snapshots appear here automatically.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenWorkspace();
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-900 dark:text-zinc-100 border border-slate-200 dark:border-zinc-800 hover:bg-slate-100 dark:hover:bg-zinc-900 rounded-lg transition-colors cursor-pointer"
                  >
                    <Code2 className="w-3.5 h-3.5" />
                    <span>Open Workspace</span>
                  </button>
                </div>
              ) : (
                savedWork.map((entry) => {
                  const confirming = confirmDeleteId === entry.id;
                  return (
                    <div
                      key={entry.id}
                      className="p-3.5 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50/50 dark:bg-zinc-950/60 hover:border-slate-300 dark:hover:border-zinc-700 transition-colors flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <h3 className="text-[13px] font-semibold text-slate-950 dark:text-zinc-100 truncate">
                          {entry.title}
                        </h3>
                        <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5 truncate font-mono tabular-nums">
                          {entry.sourceLabel} · {entry.files.length}{' '}
                          {entry.files.length === 1 ? 'file' : 'files'} ·{' '}
                          {formatHistoryDate(entry.updatedAtMs)}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {confirming ? (
                          <>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1 text-[11px] font-medium text-slate-600 dark:text-zinc-300 hover:bg-slate-200/70 dark:hover:bg-zinc-900 rounded-md cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setSavedWork(deleteSavedWorkHistoryItem(entry));
                                setConfirmDeleteId(null);
                                onNotify(`Removed "${entry.title}" from saved history`);
                              }}
                              className="px-2.5 py-1 text-[11px] font-medium text-white dark:text-zinc-950 bg-slate-900 dark:bg-zinc-100 hover:bg-slate-800 dark:hover:bg-white rounded-md cursor-pointer"
                            >
                              Remove
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                onOpenSavedWork(entry);
                              }}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium text-slate-800 dark:text-zinc-200 bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 hover:bg-slate-100 dark:hover:bg-zinc-800 rounded-md transition-colors cursor-pointer"
                            >
                              <FolderOpen className="w-3 h-3" />
                              <span>Open</span>
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await downloadCleanWorkspaceZip({
                                  zipFileName: `${slugify(entry.title)}-files`,
                                  files: entry.files,
                                  folders: entry.folders,
                                });
                                onNotify(`Downloaded ${slugify(entry.title)}.zip`);
                              }}
                              aria-label={`Download ${entry.title}`}
                              className="p-1.5 text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100 rounded-md hover:bg-white dark:hover:bg-zinc-900 transition-colors cursor-pointer"
                            >
                              <Download className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(entry.id)}
                              aria-label={`Remove ${entry.title}`}
                              className="p-1.5 text-slate-400 hover:text-slate-900 dark:text-zinc-500 dark:hover:text-zinc-200 rounded-md hover:bg-white dark:hover:bg-zinc-900 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </>
          )}

          {activeTab === 'projects' && (
            <>
              {myProjects.length === 0 ? (
                <div className="py-12 px-4 text-center space-y-3">
                  <p className="text-xs text-slate-500 dark:text-zinc-400">
                    No published projects yet. Projects you publish to the catalog appear here.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenPublish();
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-900 dark:text-zinc-100 border border-slate-200 dark:border-zinc-800 hover:bg-slate-100 dark:hover:bg-zinc-900 rounded-lg transition-colors cursor-pointer"
                  >
                    <span>Publish Project</span>
                  </button>
                </div>
              ) : (
                myProjects.map((proj) => {
                  const confirmKey = `proj:${proj.id}`;
                  const confirming = confirmDeleteId === confirmKey;
                  const deleting = busyDeleteId === confirmKey;
                  return (
                    <div
                      key={proj.id}
                      className="p-3.5 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50/50 dark:bg-zinc-950/60 hover:border-slate-300 dark:hover:border-zinc-700 transition-colors flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <h3 className="text-[13px] font-semibold text-slate-950 dark:text-zinc-100 truncate">
                          {proj.title}
                        </h3>
                        <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5 truncate">
                          {proj.category} · {formatPrice(proj.priceCents)} ·{' '}
                          {formatHistoryDate(proj.updatedAtMs || proj.createdAtMs)}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {confirming ? (
                          <>
                            <button
                              type="button"
                              disabled={deleting}
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1 text-[11px] font-medium text-slate-600 dark:text-zinc-300 hover:bg-slate-200/70 dark:hover:bg-zinc-900 rounded-md cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              disabled={deleting}
                              onClick={async () => {
                                setBusyDeleteId(confirmKey);
                                try {
                                  await onDeleteProject(proj.id);
                                  setConfirmDeleteId(null);
                                } finally {
                                  setBusyDeleteId(null);
                                }
                              }}
                              className="px-2.5 py-1 text-[11px] font-medium text-white dark:text-zinc-950 bg-slate-900 dark:bg-zinc-100 hover:bg-slate-800 dark:hover:bg-white rounded-md cursor-pointer disabled:opacity-50"
                            >
                              {deleting ? '...' : 'Delete'}
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                onOpenProjectInWorkspace(proj);
                              }}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium text-slate-800 dark:text-zinc-200 bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 hover:bg-slate-100 dark:hover:bg-zinc-800 rounded-md transition-colors cursor-pointer"
                            >
                              <Code2 className="w-3 h-3" />
                              <span>Workspace</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                onInspectProject(proj);
                              }}
                              className="px-2.5 py-1.5 text-[11px] font-medium text-slate-600 dark:text-zinc-300 hover:text-slate-950 dark:hover:text-white rounded-md hover:bg-white dark:hover:bg-zinc-900 transition-colors cursor-pointer"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(confirmKey)}
                              aria-label={`Delete ${proj.title}`}
                              className="p-1.5 text-slate-400 hover:text-slate-900 dark:text-zinc-500 dark:hover:text-zinc-200 rounded-md hover:bg-white dark:hover:bg-zinc-900 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </>
          )}

          {activeTab === 'contributions' && (
            <>
              {myContributions.length === 0 ? (
                <div className="py-12 px-4 text-center space-y-3">
                  <p className="text-xs text-slate-500 dark:text-zinc-400">
                    No community contributions yet. Posts and code snippets you share appear here.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenCommunity();
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-900 dark:text-zinc-100 border border-slate-200 dark:border-zinc-800 hover:bg-slate-100 dark:hover:bg-zinc-900 rounded-lg transition-colors cursor-pointer"
                  >
                    <span>Visit Community</span>
                  </button>
                </div>
              ) : (
                myContributions.map((post) => {
                  const confirmKey = `post:${post.id}`;
                  const confirming = confirmDeleteId === confirmKey;
                  const deleting = busyDeleteId === confirmKey;
                  return (
                    <div
                      key={post.id}
                      className="p-3.5 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50/50 dark:bg-zinc-950/60 hover:border-slate-300 dark:hover:border-zinc-700 transition-colors space-y-2"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <h3 className="text-[13px] font-semibold text-slate-950 dark:text-zinc-100 truncate">
                            {post.title}
                          </h3>
                          <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5 truncate">
                            {post.topic}
                            {post.projectTitle ? ` · ${post.projectTitle}` : ''} ·{' '}
                            {formatHistoryDate(post.createdAtMs)}
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {confirming ? (
                            <>
                              <button
                                type="button"
                                disabled={deleting}
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2 py-1 text-[11px] font-medium text-slate-600 dark:text-zinc-300 hover:bg-slate-200/70 dark:hover:bg-zinc-900 rounded-md cursor-pointer"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                disabled={deleting}
                                onClick={async () => {
                                  setBusyDeleteId(confirmKey);
                                  try {
                                    await onDeleteContribution(post.id);
                                    setConfirmDeleteId(null);
                                  } finally {
                                    setBusyDeleteId(null);
                                  }
                                }}
                                className="px-2.5 py-1 text-[11px] font-medium text-white dark:text-zinc-950 bg-slate-900 dark:bg-zinc-100 hover:bg-slate-800 dark:hover:bg-white rounded-md cursor-pointer disabled:opacity-50"
                              >
                                {deleting ? '...' : 'Delete'}
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  onClose();
                                  onOpenContribution(post);
                                }}
                                className="px-2.5 py-1 text-[11px] font-medium text-slate-800 dark:text-zinc-200 bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 hover:bg-slate-100 dark:hover:bg-zinc-800 rounded-md transition-colors cursor-pointer"
                              >
                                View
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(confirmKey)}
                                aria-label={`Delete post ${post.title}`}
                                className="p-1.5 text-slate-400 hover:text-slate-900 dark:text-zinc-500 dark:hover:text-zinc-200 rounded-md hover:bg-white dark:hover:bg-zinc-900 transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>

                      {post.body && (
                        <p className="text-xs text-slate-600 dark:text-zinc-400 line-clamp-2 leading-relaxed">
                          {post.body}
                        </p>
                      )}

                      <div className="flex items-center gap-4 text-[11px] font-mono tabular-nums text-slate-400 dark:text-zinc-500">
                        <span className="inline-flex items-center gap-1">
                          <Heart className="w-3 h-3" />
                          <span>{post.likesCount || 0}</span>
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <MessageSquare className="w-3 h-3" />
                          <span>{post.repliesCount || 0}</span>
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
