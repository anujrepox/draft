import React, { useEffect, useState } from 'react';
import { X, Download, Trash2, Code2, LogOut, RefreshCw, GitBranch, ExternalLink } from 'lucide-react';
import { User } from 'firebase/auth';
import { GitHubStatus, InquiryRecord, InquiryStatus, ProjectItem, PurchaseRecord } from '../types';
import { formatPrice } from '../utils/zipDownload';
import { GitHubLogo } from './ProviderLogos';

interface LibraryDrawerProps {
  isOpen: boolean;
  user: User | null;
  isAdmin: boolean;
  githubStatus: GitHubStatus | null;
  purchases: PurchaseRecord[];
  myProjects: ProjectItem[];
  inquiries: InquiryRecord[];
  allProjects: ProjectItem[];
  hasUnseededStarterTemplates: boolean;
  onClose: () => void;
  onSignOut: () => Promise<void>;
  onConnectGitHub: () => Promise<void>;
  onDisconnectGitHub: () => Promise<void>;
  onDownloadProject: (project: ProjectItem, licenseKey?: string) => void;
  onInspectProject: (project: ProjectItem) => void;
  onDeleteProject: (projectId: string) => Promise<void>;
  onUpdateInquiryStatus: (inquiryId: string, status: InquiryStatus) => Promise<void>;
  onSeedStarterTemplates: () => Promise<void>;
}

type DrawerTab = 'licenses' | 'uploads' | 'inquiries';

export const LibraryDrawer: React.FC<LibraryDrawerProps> = ({
  isOpen,
  user,
  isAdmin,
  githubStatus,
  purchases,
  myProjects,
  inquiries,
  allProjects,
  hasUnseededStarterTemplates,
  onClose,
  onSignOut,
  onConnectGitHub,
  onDisconnectGitHub,
  onDownloadProject,
  onInspectProject,
  onDeleteProject,
  onUpdateInquiryStatus,
  onSeedStarterTemplates,
}) => {
  const [activeTab, setActiveTab] = useState<DrawerTab>('licenses');
  const [seeding, setSeeding] = useState(false);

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

  const handleSeed = async () => {
    setSeeding(true);
    try {
      await onSeedStarterTemplates();
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex justify-end bg-zinc-950/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Account Library and Studio Inbox"
    >
      <div className="w-full max-w-xl h-full bg-white dark:bg-zinc-900 border-l border-zinc-200 dark:border-zinc-800 flex flex-col shadow-xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-200 dark:border-zinc-800">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-zinc-950 dark:text-zinc-100 truncate">
              {user.displayName || user.email}
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
              {isAdmin ? 'Studio Owner · ' : ''}
              {user.email}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-lg transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign out</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close library"
              className="p-2 text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* GitHub Connect Strip */}
        <div className="px-6 py-3.5 bg-zinc-50 dark:bg-zinc-950/60 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3">
          {githubStatus?.connected && githubStatus.user ? (
            <>
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src={githubStatus.user.avatarUrl}
                  alt={githubStatus.user.login}
                  referrerPolicy="no-referrer"
                  className="w-7 h-7 rounded-full border border-zinc-200 dark:border-zinc-700 shrink-0"
                />
                <div className="min-w-0">
                  <div className="text-xs font-medium text-zinc-950 dark:text-zinc-100 truncate">
                    GitHub connected · @{githubStatus.user.login}
                  </div>
                  <a
                    href={githubStatus.user.profileUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs text-blue-700 dark:text-blue-400 hover:underline"
                  >
                    <span>View profile</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
              <button
                type="button"
                onClick={onDisconnectGitHub}
                className="px-3 py-1.5 text-xs font-medium text-zinc-600 dark:text-zinc-300 border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
              >
                Disconnect
              </button>
            </>
          ) : (
            <>
              <div className="min-w-0">
                <div className="text-xs font-medium text-zinc-950 dark:text-zinc-100">
                  GitHub Connect
                </div>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                  Import repositories and push modified builds
                </p>
              </div>
              <button
                type="button"
                onClick={onConnectGitHub}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
              >
                <GitHubLogo className="w-3.5 h-3.5" />
                <span>Connect GitHub</span>
              </button>
            </>
          )}
        </div>

        {/* Admin Cloud Sync Bar (only shown if starter templates aren't synced yet) */}
        {isAdmin && hasUnseededStarterTemplates && (
          <div className="px-6 py-3 bg-blue-50 dark:bg-blue-950/40 border-b border-blue-200 dark:border-blue-900 flex items-center justify-between gap-3">
            <p className="text-xs text-blue-900 dark:text-blue-200">
              Starter showcase templates are ready to sync to your Firestore database.
            </p>
            <button
              type="button"
              disabled={seeding}
              onClick={handleSeed}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${seeding ? 'animate-spin' : ''}`} />
              <span>{seeding ? 'Syncing...' : 'Sync to Cloud'}</span>
            </button>
          </div>
        )}

        {/* Tabs */}
        <div className="px-6 pt-3 border-b border-zinc-200 dark:border-zinc-800 flex items-center gap-6">
          <button
            type="button"
            onClick={() => setActiveTab('licenses')}
            className={`pb-3 text-sm font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'licenses'
                ? 'border-blue-700 dark:border-blue-500 text-zinc-950 dark:text-zinc-100'
                : 'border-transparent text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100'
            }`}
          >
            Licenses ({purchases.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('uploads')}
            className={`pb-3 text-sm font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'uploads'
                ? 'border-blue-700 dark:border-blue-500 text-zinc-950 dark:text-zinc-100'
                : 'border-transparent text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100'
            }`}
          >
            Published ({myProjects.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('inquiries')}
            className={`pb-3 text-sm font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'inquiries'
                ? 'border-blue-700 dark:border-blue-500 text-zinc-950 dark:text-zinc-100'
                : 'border-transparent text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100'
            }`}
          >
            {isAdmin ? `Client Requests (${inquiries.length})` : `My Requests (${inquiries.length})`}
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {activeTab === 'licenses' && (
            <>
              {purchases.length === 0 ? (
                <p className="text-sm text-zinc-500 dark:text-zinc-400 py-8 text-center">
                  No licenses acquired yet. Buy or download any project to save it here.
                </p>
              ) : (
                purchases.map((p) => {
                  const matchedProject = allProjects.find((proj) => proj.id === p.projectId);
                  return (
                    <div
                      key={p.id}
                      className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 flex items-center justify-between gap-4"
                    >
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold text-zinc-950 dark:text-zinc-100 truncate">
                          {p.projectTitle}
                        </h3>
                        <p className="font-mono text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 truncate">
                          {p.licenseKey} · {formatPrice(p.amountCents)}
                        </p>
                      </div>
                      {matchedProject && (
                        <button
                          type="button"
                          onClick={() => onDownloadProject(matchedProject, p.licenseKey)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>ZIP</span>
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </>
          )}

          {activeTab === 'uploads' && (
            <>
              {myProjects.length === 0 ? (
                <p className="text-sm text-zinc-500 dark:text-zinc-400 py-8 text-center">
                  You have not published any cloud projects yet. Click Publish to upload your first website.
                </p>
              ) : (
                myProjects.map((proj) => (
                  <div
                    key={proj.id}
                    className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 flex items-center justify-between gap-4"
                  >
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold text-zinc-950 dark:text-zinc-100 truncate">
                        {proj.title}
                      </h3>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                        {proj.category} · {formatPrice(proj.priceCents)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onInspectProject(proj);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-200 border border-zinc-300 dark:border-zinc-700 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                      >
                        <Code2 className="w-3.5 h-3.5" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteProject(proj.id)}
                        aria-label={`Delete ${proj.title}`}
                        className="p-1.5 text-zinc-500 hover:text-red-600 dark:text-zinc-400 dark:hover:text-red-400 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </>
          )}

          {activeTab === 'inquiries' && (
            <>
              {inquiries.length === 0 ? (
                <p className="text-sm text-zinc-500 dark:text-zinc-400 py-8 text-center">
                  No custom modification requests yet.
                </p>
              ) : (
                inquiries.map((inq) => (
                  <div
                    key={inq.id}
                    className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold text-zinc-950 dark:text-zinc-100">
                          {inq.projectTitle}
                        </h3>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                          {inq.senderName} ({inq.senderEmail}) · {inq.budgetRange} · {inq.timeline}
                        </p>
                      </div>

                      {isAdmin ? (
                        <select
                          value={inq.status}
                          onChange={(e) =>
                            onUpdateInquiryStatus(inq.id, e.target.value as InquiryStatus)
                          }
                          aria-label={`Update status for ${inq.projectTitle}`}
                          className="px-2.5 py-1 text-xs font-medium bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-md text-zinc-900 dark:text-zinc-100"
                        >
                          <option value="New">New</option>
                          <option value="In Review">In Review</option>
                          <option value="Quoted">Quoted</option>
                          <option value="Completed">Completed</option>
                        </select>
                      ) : (
                        <span className="text-xs font-medium text-blue-700 dark:text-blue-400 shrink-0">
                          Status: {inq.status}
                        </span>
                      )}
                    </div>

                    <p className="text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed">
                      {inq.details}
                    </p>

                    {inq.customCodeSnippet && (
                      <details className="text-xs">
                        <summary className="cursor-pointer text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200">
                          Attached custom code snippet
                        </summary>
                        <pre className="mt-2 p-3 rounded-lg bg-zinc-900 text-zinc-100 font-mono text-xs overflow-x-auto max-h-40">
                          {inq.customCodeSnippet}
                        </pre>
                      </details>
                    )}
                  </div>
                ))
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
