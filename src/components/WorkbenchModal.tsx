import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  Monitor,
  Tablet,
  Smartphone,
  RotateCcw,
  Download,
  Lock,
  MessageSquare,
  Save,
  Eye,
  Code2,
  GitBranch,
  ExternalLink,
  RefreshCw,
  Check,
  History,
  Rocket,
  ChevronLeft,
  ChevronDown,
} from 'lucide-react';
import {
  DeployResult,
  DeployStatusResponse,
  GitHubRepoItem,
  GitHubStatus,
  GitHubSyncResult,
  ProjectItem,
  ProjectVersionRecord,
} from '../types';
import {
  buildHotCssPatch,
  buildPreviewFromFiles,
  buildWorkbenchPreviewFiles,
  formatPrice,
  needsPreviewBundle,
  resolveHtmlTargetFromFiles,
} from '../utils/zipDownload';
import { buildUniversalPreviewDocument, warmUpBrowserEsbuild } from '../utils/clientPreviewBundler';
import {
  GitHubPushPrefs,
  loadGitHubPushPrefs,
  recordGitHubPushTarget,
  syncProjectToGitHub,
} from '../utils/githubApi';
import { useKeyboardShortcuts } from '../hooks/useKeyboardShortcuts';
import { CodeEditor } from './CodeEditor';
import { DeployModal } from './DeployModal';
import { GitHubLogo, LanguageFileIcon } from './ProviderLogos';

interface WorkbenchModalProps {
  project: ProjectItem | null;
  initialEditMode?: boolean;
  isOwned: boolean;
  canEditCloudProject: boolean;
  versions: ProjectVersionRecord[];
  versionsLoading?: boolean;
  githubStatus: GitHubStatus | null;
  githubRepos: GitHubRepoItem[];
  onConnectGitHub: () => Promise<void>;
  onRefreshGitHubRepos?: () => Promise<void>;
  onGitHubSynced?: (result: GitHubSyncResult) => void;
  onClose: () => void;
  onDownloadZip: (project: ProjectItem, html: string, css: string, js: string, isModified: boolean) => void;
  onRequestBuy: (project: ProjectItem, html: string, css: string, js: string, isModified: boolean) => void;
  onRequestCustomModify: (project: ProjectItem, modifiedSnippet: string) => void;
  onSaveCloudProject: (
    project: ProjectItem,
    html: string,
    css: string,
    js: string,
    note?: string,
  ) => Promise<void>;
  onRollbackVersion: (project: ProjectItem, version: ProjectVersionRecord) => Promise<void>;
  onOpenInWorkspace?: (project: ProjectItem) => void;
  onToggleLibrary?: () => void;
  deployStatus: DeployStatusResponse | null;
  onRefreshDeployStatus: () => Promise<void>;
  onDeployed?: (result: DeployResult) => void;
}

type ViewportSize = 'desktop' | 'tablet' | 'mobile';
type CodeTab = 'html' | 'css' | 'js';

function formatVersionTime(ms: number): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(ms));
  } catch {
    return '';
  }
}

export const WorkbenchModal: React.FC<WorkbenchModalProps> = ({
  project,
  initialEditMode = false,
  isOwned,
  canEditCloudProject,
  versions,
  versionsLoading = false,
  githubStatus,
  githubRepos,
  onConnectGitHub,
  onRefreshGitHubRepos,
  onGitHubSynced,
  onClose,
  onDownloadZip,
  onRequestBuy,
  onRequestCustomModify,
  onSaveCloudProject,
  onRollbackVersion,
  onOpenInWorkspace,
  onToggleLibrary,
  deployStatus,
  onRefreshDeployStatus,
  onDeployed,
}) => {
  const [editMode, setEditMode] = useState(initialEditMode);
  const [viewport, setViewport] = useState<ViewportSize>('desktop');
  const [activeTab, setActiveTab] = useState<CodeTab>('html');

  const [html, setHtml] = useState('');
  const [css, setCss] = useState('');
  const [js, setJs] = useState('');
  const [debouncedDoc, setDebouncedDoc] = useState('');
  const [isBundlingPreview, setIsBundlingPreview] = useState(false);
  const [accentOverride, setAccentOverride] = useState('#1d4ed8');
  const [saving, setSaving] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [snapshotNote, setSnapshotNote] = useState('');
  const [rollingBackId, setRollingBackId] = useState<string | null>(null);

  const [githubPrefs, setGithubPrefs] = useState<GitHubPushPrefs>(() => loadGitHubPushPrefs());
  const [syncOpen, setSyncOpen] = useState(false);
  const [syncMode, setSyncMode] = useState<'existing' | 'new'>(() =>
    loadGitHubPushPrefs().lastRepoFullName ? 'existing' : 'new',
  );
  const [selectedRepo, setSelectedRepo] = useState(() => loadGitHubPushPrefs().lastRepoFullName);
  const [customRepoInputMode, setCustomRepoInputMode] = useState(false);
  const [newRepoName, setNewRepoName] = useState('');
  const [syncPrivate, setSyncPrivate] = useState(false);
  const [syncBranch, setSyncBranch] = useState(() => loadGitHubPushPrefs().lastBranch || 'main');
  const [syncFolder, setSyncFolder] = useState(() => loadGitHubPushPrefs().lastFolder || '');
  const [commitMessage, setCommitMessage] = useState('');
  const [commitDescription, setCommitDescription] = useState('');
  const [showCommitDescription, setShowCommitDescription] = useState(false);
  const [lastPushedCommitMessage, setLastPushedCommitMessage] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [quickPushing, setQuickPushing] = useState(false);
  const [refreshingRepos, setRefreshingRepos] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncResult, setSyncResult] = useState<GitHubSyncResult | null>(null);
  const [lastSynced, setLastSynced] = useState<GitHubSyncResult | null>(null);
  const previewIframeRef = useRef<HTMLIFrameElement | null>(null);
  const lastPlainNonCssKeyRef = useRef<string>('');
  const warmedEsbuildRef = useRef(false);
  const [previewEntryPath, setPreviewEntryPath] = useState<string | null>(null);
  const [previewHash, setPreviewHash] = useState('');
  const [previewHistory, setPreviewHistory] = useState<string[]>([]);
  const [enableGitHubPages, setEnableGitHubPages] = useState(false);
  const [deployOpen, setDeployOpen] = useState(false);

  useEffect(() => {
    if (!project) return;
    setHtml(project.htmlCode);
    setCss(project.cssCode);
    setJs(project.jsCode);
    setEditMode(initialEditMode);
    setActiveTab('html');
    setViewport('desktop');
    setSaveFeedback(null);
    setHistoryOpen(false);
    setSnapshotNote('');
    setRollingBackId(null);
    setSyncOpen(false);
    setDeployOpen(false);
    setNewRepoName(project.slug);
    const prefs = loadGitHubPushPrefs();
    setGithubPrefs(prefs);
    setSyncFolder(prefs.lastFolder || '');
    setCommitMessage('');
    setCommitDescription('');
    setShowCommitDescription(false);
    setLastPushedCommitMessage(null);
    setSyncError(null);
    setSyncResult(null);
    setLastSynced(null);
    const htmlTextFiles = (project.files || [])
      .filter((f) => !f.isBinary && /\.html?$/i.test(f.path))
      .sort((a, b) => a.path.split('/').length - b.path.split('/').length);
    const codeEntryFiles = (project.files || []).filter(
      (f) => !f.isBinary && /\.(tsx|jsx|ts|vue)$/i.test(f.path),
    );
    const defaultEntry =
      project.entryPath ||
      htmlTextFiles.find((f) => f.path.toLowerCase() === 'index.html')?.path ||
      htmlTextFiles.find((f) => f.path.toLowerCase().endsWith('/index.html'))?.path ||
      htmlTextFiles[0]?.path ||
      codeEntryFiles.find((f) => /(?:^|\/)(?:src\/)?(?:main|index|app)\.(tsx|jsx|ts|vue)$/i.test(f.path))?.path ||
      codeEntryFiles[0]?.path ||
      'index.html';
    setPreviewEntryPath(defaultEntry);
    setPreviewHash('');
    setPreviewHistory([]);
  }, [project, initialEditMode]);

  useEffect(() => {
    if (githubRepos.length > 0 && !selectedRepo) {
      setSelectedRepo(githubRepos[0].fullName);
      setSyncBranch(githubRepos[0].defaultBranch || 'main');
    }
  }, [githubRepos, selectedRepo]);

  const workbenchVirtualFiles = useMemo(() => {
    if (!project) return [];
    return buildWorkbenchPreviewFiles({
      project,
      html,
      css,
      js,
      entryPath: previewEntryPath,
    });
  }, [project, html, css, js, previewEntryPath]);

  useEffect(() => {
    if (!project || warmedEsbuildRef.current) return;
    if (needsPreviewBundle(workbenchVirtualFiles)) {
      warmedEsbuildRef.current = true;
      warmUpBrowserEsbuild();
      return;
    }
    const timer = window.setTimeout(() => {
      if (warmedEsbuildRef.current) return;
      warmedEsbuildRef.current = true;
      warmUpBrowserEsbuild();
    }, 600);
    return () => window.clearTimeout(timer);
  }, [project, workbenchVirtualFiles]);

  useEffect(() => {
    if (!project) {
      lastPlainNonCssKeyRef.current = '';
      return;
    }
    if (!needsPreviewBundle(workbenchVirtualFiles)) {
      setIsBundlingPreview(false);
      const nonCssKey = `${project.id}::${previewEntryPath || project.entryPath || ''}::${previewHash}::${html.length}:${html}::${js.length}:${js}`;
      const cssUsesTailwind = /@import\s+['"]tailwindcss|@tailwind\s+|@theme\b/i.test(css);
      const canHotPatchCss = Boolean(
        lastPlainNonCssKeyRef.current &&
          lastPlainNonCssKeyRef.current === nonCssKey &&
          !cssUsesTailwind &&
          previewIframeRef.current?.contentWindow,
      );
      const timer = window.setTimeout(() => {
        if (canHotPatchCss) {
          const iframeWin = previewIframeRef.current?.contentWindow;
          if (iframeWin) {
            const patchFiles = buildHotCssPatch(workbenchVirtualFiles);
            if (patchFiles.length > 0) {
              iframeWin.postMessage({ type: 'draftline-hot-css', files: patchFiles }, '*');
              return;
            }
          }
        }
        const nextHtml = buildPreviewFromFiles(
          workbenchVirtualFiles,
          previewEntryPath || project.entryPath,
          previewHash,
        );
        lastPlainNonCssKeyRef.current = nextHtml ? nonCssKey : '';
        setDebouncedDoc(nextHtml);
      }, canHotPatchCss ? 16 : 40);
      return () => window.clearTimeout(timer);
    }

    lastPlainNonCssKeyRef.current = '';
    const abortController = new AbortController();
    setIsBundlingPreview(true);
    const timer = window.setTimeout(async () => {
      try {
        const res = await buildUniversalPreviewDocument(workbenchVirtualFiles, {
          entryPath: previewEntryPath || project.entryPath,
          initialHash: previewHash,
          signal: abortController.signal,
        });
        if (!abortController.signal.aborted) {
          setDebouncedDoc(res.html);
        }
      } catch {
        if (!abortController.signal.aborted) {
          setDebouncedDoc(
            buildPreviewFromFiles(
              workbenchVirtualFiles,
              previewEntryPath || project.entryPath,
              previewHash,
            ),
          );
        }
      } finally {
        if (!abortController.signal.aborted) {
          setIsBundlingPreview(false);
        }
      }
    }, 60);
    return () => {
      abortController.abort();
      window.clearTimeout(timer);
    };
  }, [workbenchVirtualFiles, project, previewEntryPath, previewHash, html, css, js]);

  useEffect(() => {
    if (!project) return;
    const handleMessage = (e: MessageEvent) => {
      if (previewIframeRef.current && e.source !== previewIframeRef.current.contentWindow) {
        return;
      }
      const data = e.data;
      if (!data || typeof data !== 'object') return;
      if (data.type === 'draftline-preview-navigate') {
        const href = typeof data.href === 'string' ? data.href : '';
        const basePath =
          typeof data.basePath === 'string' ? data.basePath : previewEntryPath || 'index.html';
        const { file: targetFile, hash } = resolveHtmlTargetFromFiles(
          workbenchVirtualFiles,
          basePath,
          href,
        );
        if (targetFile) {
          if (targetFile.path !== previewEntryPath) {
            setPreviewHistory((prev) => (previewEntryPath ? [...prev, previewEntryPath] : prev));
            setPreviewEntryPath(targetFile.path);
          }
          setPreviewHash(hash || '');
        } else {
          setSaveFeedback(`Page "${href}" is not included in this project's files.`);
        }
      } else if (data.type === 'draftline-preview-external') {
        const href = typeof data.href === 'string' ? data.href : '';
        if (href) {
          setSaveFeedback(`External link (${href}) kept paused inside sandboxed preview.`);
        }
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [project, workbenchVirtualFiles, previewEntryPath]);

  const isModified = useMemo(() => {
    if (!project) return false;
    return html !== project.htmlCode || css !== project.cssCode || js !== project.jsCode;
  }, [project, html, css, js]);

  const isFree = project ? project.priceCents === 0 : false;
  const canDownload = isFree || isOwned;

  useKeyboardShortcuts({
    enabled: Boolean(project),
    onSave: () => {
      if (!project) return false;
      if (canEditCloudProject) {
        if (!saving) {
          void handleSaveCloud();
        }
        return true;
      }
      if (canDownload) {
        setSaveFeedback('Use Download ZIP or open in Workspace to keep local copies.');
      } else {
        setSaveFeedback('Purchase this project or sign in as owner to save snapshots.');
      }
      return true;
    },
    onDeploy: () => {
      if (!project || deployOpen || syncOpen) return false;
      if (!canDownload) {
        setSaveFeedback('Purchase this project before deploying live.');
        return true;
      }
      setDeployOpen(true);
      return true;
    },
    onToggleLibrary: () => {
      if (!onToggleLibrary) return false;
      onToggleLibrary();
      return true;
    },
    onEscape: () => {
      if (deployOpen) {
        setDeployOpen(false);
        return true;
      }
      if (syncOpen) {
        setSyncOpen(false);
        return true;
      }
      if (historyOpen) {
        setHistoryOpen(false);
        return true;
      }
      onClose();
      return true;
    },
  });

  if (!project) return null;

  const handleReset = () => {
    setHtml(project.htmlCode);
    setCss(project.cssCode);
    setJs(project.jsCode);
    setSaveFeedback(null);
  };

  const applyAccentColor = (hex: string) => {
    setAccentOverride(hex);
    if (/--accent:\s*#[0-9a-fA-F]{3,8}/.test(css)) {
      setCss(css.replace(/(--accent:\s*)#[0-9a-fA-F]{3,8}/g, `$1${hex}`));
    } else if (/#1d4ed8/i.test(css)) {
      setCss(css.replace(/#1d4ed8/gi, hex));
    } else {
      setCss(`${css}\n/* Custom Accent Override */\na, button.add-btn, .cta-sm, .btn-primary { background-color: ${hex}; }`);
    }
  };

  const handleSaveCloud = async (customNote?: string) => {
    setSaving(true);
    setSaveFeedback(null);
    try {
      await onSaveCloudProject(project, html, css, js, customNote ?? snapshotNote);
      setSnapshotNote('');
      setSaveFeedback('Saved snapshot and updated catalog.');
    } catch (err) {
      setSaveFeedback(err instanceof Error ? err.message : 'Unable to save changes.');
    } finally {
      setSaving(false);
    }
  };

  const handleLoadVersionPreview = (ver: ProjectVersionRecord) => {
    setHtml(ver.htmlCode);
    setCss(ver.cssCode);
    setJs(ver.jsCode);
    setEditMode(true);
    setSaveFeedback(`Loaded v${ver.versionNumber} into editor (not saved yet).`);
  };

  const handleRollback = async (ver: ProjectVersionRecord) => {
    setRollingBackId(ver.id);
    setSaveFeedback(null);
    try {
      await onRollbackVersion(project, ver);
      setHtml(ver.htmlCode);
      setCss(ver.cssCode);
      setJs(ver.jsCode);
      setSaveFeedback(`Rolled back to v${ver.versionNumber} and recorded a restore snapshot.`);
    } catch (err) {
      setSaveFeedback(err instanceof Error ? err.message : 'Unable to roll back version.');
    } finally {
      setRollingBackId(null);
    }
  };

  const handleDownloadOrPurchase = () => {
    if (canDownload) {
      onDownloadZip(project, html, css, js, isModified);
    } else {
      onRequestBuy(project, html, css, js, isModified);
    }
  };

  const handleRequestModify = () => {
    const snippet = isModified
      ? `<!-- Custom HTML -->\n${html.slice(0, 6000)}\n\n/* Custom CSS */\n${css.slice(0, 4000)}`
      : '';
    onRequestCustomModify(project, snippet);
  };

  const openSyncModal = () => {
    const prefs = loadGitHubPushPrefs();
    setGithubPrefs(prefs);
    setSyncError(null);
    setSyncResult(null);

    const resolvedRepo =
      lastSynced?.repoFullName ||
      selectedRepo.trim() ||
      prefs.lastRepoFullName ||
      githubRepos[0]?.fullName ||
      '';

    if (resolvedRepo) {
      setSyncMode('existing');
      setSelectedRepo(resolvedRepo);
      const matched = githubRepos.find((r) => r.fullName === resolvedRepo);
      if (lastSynced?.branch) {
        setSyncBranch(lastSynced.branch);
      } else if (prefs.lastRepoFullName === resolvedRepo && prefs.lastBranch) {
        setSyncBranch(prefs.lastBranch);
      } else if (matched?.defaultBranch) {
        setSyncBranch(matched.defaultBranch);
      }
      setCustomRepoInputMode(
        githubRepos.length > 0 && !githubRepos.some((r) => r.fullName === resolvedRepo),
      );
    } else if (githubRepos.length > 0) {
      setSyncMode('existing');
      setSelectedRepo(githubRepos[0].fullName);
      setSyncBranch(githubRepos[0].defaultBranch || 'main');
      setCustomRepoInputMode(false);
    } else {
      setSyncMode('new');
      setSyncBranch('main');
      setCustomRepoInputMode(false);
    }

    setSyncOpen(true);
  };

  const quickTargetRepo =
    lastSynced?.repoFullName || selectedRepo.trim() || githubPrefs.lastRepoFullName;
  const quickTargetBranch = lastSynced?.branch || syncBranch.trim() || githubPrefs.lastBranch || 'main';

  const handleQuickPushGitHub = async () => {
    if (!githubStatus?.connected || !quickTargetRepo) {
      openSyncModal();
      return;
    }
    if (quickPushing || syncing) return;
    setQuickPushing(true);
    setSyncError(null);
    const defaultSubject = isModified
      ? `Push modified ${project.title} from Lostatom`
      : `Push ${project.title} from Lostatom`;
    const summaryLine = commitMessage.trim() || defaultSubject;
    const descBody = commitDescription.trim();
    const fullCommitMsg = descBody ? `${summaryLine}\n\n${descBody}` : summaryLine;
    try {
      const res = await syncProjectToGitHub({
        mode: 'existing',
        repoFullName: quickTargetRepo,
        branch: quickTargetBranch,
        targetDir: syncFolder.trim() || undefined,
        commitMessage: fullCommitMsg,
        enableGitHubPages,
        title: project.title,
        htmlCode: html,
        cssCode: css,
        jsCode: js,
      });
      setSyncResult(res);
      setLastSynced(res);
      setLastPushedCommitMessage(summaryLine);
      setCommitMessage('');
      setCommitDescription('');
      setShowCommitDescription(false);
      const updated = recordGitHubPushTarget({
        repoFullName: res.repoFullName,
        branch: res.branch,
        targetDir: syncFolder.trim(),
        enableGitHubPages,
      });
      setGithubPrefs(updated);
      setSyncMode('existing');
      setSelectedRepo(res.repoFullName);
      setSyncBranch(res.branch);
      onGitHubSynced?.(res);
      setSaveFeedback(
        res.alreadyUpToDate
          ? `${res.repoFullName} is already up to date (${res.shortSha})`
          : `Pushed ${res.filesUpdated.length} file(s) to ${res.repoFullName} (${res.shortSha})`,
      );
      window.setTimeout(() => setSaveFeedback(null), 3500);
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Unable to sync modifications to GitHub.');
      setSyncMode('existing');
      setSelectedRepo(quickTargetRepo);
      setSyncBranch(quickTargetBranch);
      setSyncResult(null);
      setSyncOpen(true);
    } finally {
      setQuickPushing(false);
    }
  };

  const handleRefreshRepos = async () => {
    if (!onRefreshGitHubRepos) return;
    setRefreshingRepos(true);
    try {
      await onRefreshGitHubRepos();
    } finally {
      setRefreshingRepos(false);
    }
  };

  const handleSyncGitHub = async (e: React.FormEvent) => {
    e.preventDefault();
    setSyncError(null);
    setSyncResult(null);
    setSyncing(true);
    const defaultSubject =
      syncMode === 'new'
        ? `Initial commit: ${project.title}`
        : isModified
          ? `Push modified ${project.title} from Lostatom`
          : `Push ${project.title} from Lostatom`;
    const summaryLine = commitMessage.trim() || defaultSubject;
    const descBody = commitDescription.trim();
    const fullCommitMsg = descBody ? `${summaryLine}\n\n${descBody}` : summaryLine;
    try {
      const targetRepo =
        syncMode === 'existing'
          ? selectedRepo.trim() || githubRepos[0]?.fullName || ''
          : undefined;
      const res = await syncProjectToGitHub({
        mode: syncMode,
        repoFullName: targetRepo,
        newRepoName: syncMode === 'new' ? newRepoName.trim() : undefined,
        isPrivate: syncPrivate,
        branch: syncBranch.trim() || undefined,
        targetDir: syncFolder.trim() || undefined,
        commitMessage: fullCommitMsg,
        enableGitHubPages,
        title: project.title,
        htmlCode: html,
        cssCode: css,
        jsCode: js,
      });
      setSyncResult(res);
      setLastSynced(res);
      setLastPushedCommitMessage(summaryLine);
      setCommitMessage('');
      setCommitDescription('');
      setShowCommitDescription(false);
      const updated = recordGitHubPushTarget({
        repoFullName: res.repoFullName,
        branch: res.branch,
        targetDir: syncFolder.trim(),
        enableGitHubPages,
      });
      setGithubPrefs(updated);
      setSyncMode('existing');
      setSelectedRepo(res.repoFullName);
      setSyncBranch(res.branch);
      setCustomRepoInputMode(false);
      onGitHubSynced?.(res);
      if (syncMode === 'new' && onRefreshGitHubRepos) {
        onRefreshGitHubRepos().catch(() => undefined);
      }
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Unable to sync modifications to GitHub.');
    } finally {
      setSyncing(false);
    }
  };

  const viewportWidthClass =
    viewport === 'desktop' ? 'w-full' : viewport === 'tablet' ? 'w-[768px] max-w-full' : 'w-[375px] max-w-full';

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-zinc-50 dark:bg-zinc-950"
      role="dialog"
      aria-modal="true"
      aria-label={`${project.title} Live Workbench`}
    >
      {/* Workbench Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5 bg-white dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800">
        <div className="flex items-center gap-4 min-w-0">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-zinc-950 dark:text-zinc-100 truncate">
              {project.title}
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
              {project.category} · {project.licenseType} · {formatPrice(project.priceCents)}
              {isModified ? ' · Modified locally' : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Preview vs Code Mode */}
          <div className="flex items-center p-1 bg-zinc-100 dark:bg-zinc-800 rounded-lg">
            <button
              type="button"
              onClick={() => setEditMode(false)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                !editMode
                  ? 'bg-white dark:bg-zinc-900 text-zinc-950 dark:text-zinc-100 shadow-sm'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Preview Only</span>
            </button>
            <button
              type="button"
              onClick={() => setEditMode(true)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                editMode
                  ? 'bg-white dark:bg-zinc-900 text-zinc-950 dark:text-zinc-100 shadow-sm'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100'
              }`}
            >
              <Code2 className="w-3.5 h-3.5" />
              <span>Edit Code</span>
            </button>
          </div>

          {/* Viewport Switcher */}
          <div className="hidden sm:flex items-center p-1 bg-zinc-100 dark:bg-zinc-800 rounded-lg">
            <button
              type="button"
              onClick={() => setViewport('desktop')}
              aria-label="Desktop viewport"
              className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                viewport === 'desktop'
                  ? 'bg-white dark:bg-zinc-900 text-zinc-950 dark:text-zinc-100 shadow-sm'
                  : 'text-zinc-500 hover:text-zinc-950 dark:hover:text-zinc-100'
              }`}
            >
              <Monitor className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setViewport('tablet')}
              aria-label="Tablet viewport"
              className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                viewport === 'tablet'
                  ? 'bg-white dark:bg-zinc-900 text-zinc-950 dark:text-zinc-100 shadow-sm'
                  : 'text-zinc-500 hover:text-zinc-950 dark:hover:text-zinc-100'
              }`}
            >
              <Tablet className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setViewport('mobile')}
              aria-label="Mobile viewport"
              className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                viewport === 'mobile'
                  ? 'bg-white dark:bg-zinc-900 text-zinc-950 dark:text-zinc-100 shadow-sm'
                  : 'text-zinc-500 hover:text-zinc-950 dark:hover:text-zinc-100'
              }`}
            >
              <Smartphone className="w-4 h-4" />
            </button>
          </div>

          {isModified && (
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          )}

          {canEditCloudProject && isModified && (
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSaveCloud()}
              title="Save snapshot (Cmd/Ctrl + S)"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-950 dark:text-zinc-100 bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving...' : 'Save Snapshot'}</span>
            </button>
          )}

          {canEditCloudProject && (
            <button
              type="button"
              onClick={() => setHistoryOpen((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                historyOpen
                  ? 'bg-zinc-950 dark:bg-zinc-100 text-white dark:text-zinc-950 border-zinc-950 dark:border-zinc-100'
                  : 'text-zinc-700 dark:text-zinc-200 border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              <span>
                History{versions.length > 0 ? ` (${versions.length})` : ''}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={handleRequestModify}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>Share to Community</span>
          </button>

          {canDownload &&
            (githubStatus?.connected && quickTargetRepo ? (
              <div className="inline-flex items-center shrink-0 rounded-lg border border-zinc-200 dark:border-zinc-700 overflow-hidden">
                <button
                  type="button"
                  disabled={quickPushing || syncing}
                  onClick={handleQuickPushGitHub}
                  title={`Quick push code to ${quickTargetRepo} (${quickTargetBranch})`}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
                >
                  {quickPushing || syncing ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : lastSynced ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <GitHubLogo className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {quickPushing || syncing
                      ? 'Pushing...'
                      : `Quick Push · ${quickTargetRepo.split('/').pop()}`}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={openSyncModal}
                  title="Write commit message, switch repo, or change branch"
                  aria-label="Open GitHub deployment options and custom commit message"
                  className="inline-flex items-center justify-center px-1.5 py-1.5 border-l border-zinc-200 dark:border-zinc-700 text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                >
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={openSyncModal}
                title="Push code to an existing or new GitHub repository"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-lg transition-all duration-150 active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer"
              >
                {lastSynced ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <GitHubLogo className="w-3.5 h-3.5" />
                )}
                <span>{lastSynced ? `Pushed (${lastSynced.shortSha})` : 'Push to GitHub'}</span>
              </button>
            ))}

          {canDownload && onOpenInWorkspace && (
            <button
              type="button"
              onClick={() =>
                onOpenInWorkspace({
                  ...project,
                  htmlCode: html,
                  cssCode: css,
                  jsCode: js,
                })
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Code2 className="w-3.5 h-3.5" />
              <span>Workspace</span>
            </button>
          )}

          {canDownload && (
            <button
              type="button"
              onClick={() => setDeployOpen(true)}
              title="Deploy live (Cmd/Ctrl + Enter)"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-900 dark:text-zinc-100 bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 border border-zinc-200 dark:border-zinc-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Rocket className="w-3.5 h-3.5" />
              <span>Deploy Live</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleDownloadOrPurchase}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {canDownload ? (
              <>
                <Download className="w-3.5 h-3.5" />
                <span>{isModified ? 'Download Modified ZIP' : 'Download ZIP'}</span>
              </>
            ) : (
              <>
                <Lock className="w-3.5 h-3.5" />
                <span>Buy {formatPrice(project.priceCents)}</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close workbench"
            className="p-2 text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {syncOpen && (
        <div
          className="fixed inset-0 z-60 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4"
          onClick={() => setSyncOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Push to GitHub"
        >
          <div
            className="animate-ui-pop w-full max-w-[490px] max-h-[92vh] flex flex-col bg-white dark:bg-[#0B0B0E] border border-zinc-200 dark:border-white/[0.1] rounded-xl shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="px-5 py-3.5 border-b border-zinc-200/80 dark:border-white/[0.08] flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <GitHubLogo className="w-5 h-5 text-zinc-950 dark:text-white shrink-0" />
                <div className="min-w-0">
                  <h3 className="text-[13.5px] font-semibold text-zinc-950 dark:text-white tracking-tight truncate">
                    Push to GitHub
                  </h3>
                  {githubStatus?.connected && githubStatus.user ? (
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 flex items-center gap-1.5 truncate">
                      <span className="truncate font-mono text-zinc-700 dark:text-zinc-300">
                        @{githubStatus.user.login}
                      </span>
                      <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-600">
                        ·
                      </span>
                      <button
                        type="button"
                        onClick={onConnectGitHub}
                        className="font-medium text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white shrink-0 cursor-pointer transition-colors"
                      >
                        Switch account
                      </button>
                    </div>
                  ) : (
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 truncate">
                      Commit Workbench code directly to a repository
                    </p>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSyncOpen(false)}
                className="w-7 h-7 flex items-center justify-center text-zinc-400 hover:text-zinc-950 dark:hover:text-white rounded-lg hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors cursor-pointer shrink-0"
                aria-label="Close Push to GitHub modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {!githubStatus?.connected ? (
              <div className="p-5 space-y-4">
                <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                  Connect your GitHub account to push your code to an existing repository or initialize a new one directly from Lostatom.
                </p>
                <button
                  type="button"
                  onClick={onConnectGitHub}
                  className="w-full h-9 inline-flex items-center justify-center gap-2 px-4 text-xs font-medium text-white bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-lg transition-colors cursor-pointer"
                >
                  <GitHubLogo className="w-4 h-4" />
                  <span>Connect GitHub Account</span>
                </button>
              </div>
            ) : syncResult ? (
              <div className="p-5 space-y-4 overflow-y-auto">
                <div className="flex items-start gap-3">
                  <div className="w-8 h-8 rounded-full bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-center shrink-0 mt-0.5">
                    <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  </div>
                  <div className="min-w-0">
                    <h4 className="text-sm font-semibold text-zinc-950 dark:text-zinc-100">
                      {syncResult.alreadyUpToDate ? 'Already up to date' : 'Pushed to GitHub'}
                    </h4>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 truncate">
                      {syncResult.alreadyUpToDate
                        ? `Code already matches ${syncResult.repoFullName}.`
                        : `Committed changes to ${syncResult.repoFullName}.`}
                    </p>
                  </div>
                </div>

                <dl className="divide-y divide-zinc-200 dark:divide-white/[0.08] border-y border-zinc-200 dark:border-white/[0.08] text-xs">
                  <div className="py-2.5 flex items-center justify-between gap-4">
                    <dt className="text-zinc-500 dark:text-zinc-400">Repository</dt>
                    <dd className="font-mono text-zinc-950 dark:text-zinc-100 truncate">
                      {syncResult.repoFullName}
                    </dd>
                  </div>
                  <div className="py-2.5 flex items-center justify-between gap-4">
                    <dt className="text-zinc-500 dark:text-zinc-400">Branch</dt>
                    <dd className="font-mono text-zinc-950 dark:text-zinc-100">{syncResult.branch}</dd>
                  </div>
                  <div className="py-2.5 flex items-center justify-between gap-4">
                    <dt className="text-zinc-500 dark:text-zinc-400">Commit</dt>
                    <dd className="font-mono tabular-nums text-zinc-950 dark:text-zinc-100">
                      {syncResult.shortSha}
                    </dd>
                  </div>
                  {!syncResult.alreadyUpToDate && lastPushedCommitMessage && (
                    <div className="py-2.5 flex items-center justify-between gap-4">
                      <dt className="text-zinc-500 dark:text-zinc-400 shrink-0">Message</dt>
                      <dd
                        title={lastPushedCommitMessage}
                        className="text-zinc-900 dark:text-zinc-100 truncate text-right"
                      >
                        {lastPushedCommitMessage}
                      </dd>
                    </div>
                  )}
                  <div className="py-2.5 flex items-center justify-between gap-4">
                    <dt className="text-zinc-500 dark:text-zinc-400">Files</dt>
                    <dd className="font-mono tabular-nums text-zinc-950 dark:text-zinc-100">
                      {syncResult.alreadyUpToDate
                        ? 'No changes'
                        : `${syncResult.filesUpdated.length} ${syncResult.filesUpdated.length === 1 ? 'file' : 'files'} synced`}
                    </dd>
                  </div>
                  {syncResult.pagesUrl && (
                    <div className="py-2.5 flex items-center justify-between gap-4">
                      <dt className="text-zinc-500 dark:text-zinc-400 shrink-0">GitHub Pages</dt>
                      <dd className="min-w-0">
                        <a
                          href={syncResult.pagesUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 font-mono text-zinc-900 dark:text-zinc-100 hover:underline truncate max-w-full"
                        >
                          <span className="truncate">{syncResult.pagesUrl.replace(/^https?:\/\//, '')}</span>
                          <ExternalLink className="w-3 h-3 shrink-0 text-zinc-400" />
                        </a>
                      </dd>
                    </div>
                  )}
                </dl>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setSyncResult(null);
                      setSyncError(null);
                      setSyncMode('existing');
                    }}
                    className="h-9 px-3 text-xs font-medium text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-white/[0.12] hover:bg-zinc-100 dark:hover:bg-white/[0.06] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Push Another
                  </button>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setSyncOpen(false)}
                      className="h-9 px-3 text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 rounded-lg hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap cursor-pointer"
                    >
                      Done
                    </button>
                    <a
                      href={syncResult.repoUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="h-9 inline-flex items-center justify-center px-3 text-xs font-medium text-zinc-800 dark:text-zinc-200 border border-zinc-200 dark:border-white/[0.12] hover:bg-zinc-100 dark:hover:bg-white/[0.06] rounded-lg transition-colors whitespace-nowrap"
                    >
                      Open Repo
                    </a>
                    <a
                      href={syncResult.commitUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="h-9 inline-flex items-center justify-center gap-1.5 px-3.5 text-xs font-medium text-white bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-lg transition-colors whitespace-nowrap"
                    >
                      <span>View Commit</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSyncGitHub} className="flex flex-col min-h-0 flex-1">
                <div className="px-5 pt-3.5 shrink-0">
                  <div
                    role="tablist"
                    aria-label="Repository target mode"
                    className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-zinc-100 dark:bg-white/[0.04] border border-zinc-200/70 dark:border-white/[0.07]"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={syncMode === 'existing'}
                      onClick={() => setSyncMode('existing')}
                      className={`h-7 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        syncMode === 'existing'
                          ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-xs'
                          : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                      }`}
                    >
                      Existing Repository
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={syncMode === 'new'}
                      onClick={() => setSyncMode('new')}
                      className={`h-7 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        syncMode === 'new'
                          ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-xs'
                          : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                      }`}
                    >
                      New Repository
                    </button>
                  </div>
                </div>

                <div className="px-5 py-4 space-y-4 overflow-y-auto flex-1">
                  {syncError && (
                    <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/70 text-xs text-red-700 dark:text-red-300 space-y-2">
                      <p className="leading-relaxed">{syncError}</p>
                      {/connect|401|account|token|permission/i.test(syncError) && (
                        <button
                          type="button"
                          onClick={onConnectGitHub}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded-md bg-red-600 text-white hover:bg-red-700 transition-colors cursor-pointer"
                        >
                          <GitHubLogo className="w-3 h-3" />
                          <span>Reconnect GitHub</span>
                        </button>
                      )}
                    </div>
                  )}

                  {/* Section 1: Destination */}
                  <div className="space-y-3">
                    {syncMode === 'existing' ? (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <label
                            htmlFor="wb-github-repo-target"
                            className="text-xs font-medium text-zinc-700 dark:text-zinc-300"
                          >
                            Target Repository
                          </label>
                          <div className="flex items-center gap-3 text-[11px]">
                            {githubRepos.length > 0 && (
                              <button
                                type="button"
                                onClick={() => setCustomRepoInputMode((v) => !v)}
                                className="font-medium text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white cursor-pointer transition-colors"
                              >
                                {customRepoInputMode ? 'Pick from list' : 'Enter owner/repo'}
                              </button>
                            )}
                            {onRefreshGitHubRepos && (
                              <button
                                type="button"
                                onClick={handleRefreshRepos}
                                disabled={refreshingRepos}
                                className="inline-flex items-center gap-1 font-medium text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white cursor-pointer transition-colors disabled:opacity-50"
                              >
                                <RefreshCw className={`w-3 h-3 ${refreshingRepos ? 'animate-spin' : ''}`} />
                                <span>Refresh</span>
                              </button>
                            )}
                          </div>
                        </div>

                        {githubRepos.length > 0 && !customRepoInputMode ? (
                          <div className="relative">
                            <select
                              id="wb-github-repo-target"
                              value={selectedRepo}
                              onChange={(e) => {
                                const next = e.target.value;
                                setSelectedRepo(next);
                                const matched = githubRepos.find((r) => r.fullName === next);
                                if (matched?.defaultBranch) {
                                  setSyncBranch(matched.defaultBranch);
                                }
                              }}
                              className="w-full h-9 pl-3 pr-8 text-xs font-mono appearance-none bg-zinc-50 dark:bg-[#111115] border border-zinc-200 dark:border-white/[0.1] rounded-lg text-zinc-950 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-white/35 transition-colors cursor-pointer"
                            >
                              {githubRepos.map((repo) => (
                                <option key={repo.id} value={repo.fullName}>
                                  {repo.fullName} {repo.isPrivate ? '(Private)' : '(Public)'}
                                </option>
                              ))}
                            </select>
                            <ChevronDown className="w-3.5 h-3.5 text-zinc-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          </div>
                        ) : (
                          <input
                            id="wb-github-repo-target"
                            type="text"
                            required
                            value={selectedRepo}
                            onChange={(e) => setSelectedRepo(e.target.value)}
                            placeholder="owner/repository"
                            className="w-full h-9 px-3 text-xs font-mono bg-zinc-50 dark:bg-[#111115] border border-zinc-200 dark:border-white/[0.1] rounded-lg text-zinc-950 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-600 focus:outline-none focus:border-zinc-900 dark:focus:border-white/35 transition-colors"
                          />
                        )}

                        {githubPrefs.recentRepos.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                            <span className="text-[11px] text-zinc-400 dark:text-zinc-500 mr-0.5">
                              Recent
                            </span>
                            {githubPrefs.recentRepos.slice(0, 4).map((entry) => {
                              const active = selectedRepo === entry.fullName;
                              return (
                                <button
                                  key={entry.fullName}
                                  type="button"
                                  onClick={() => {
                                    setSelectedRepo(entry.fullName);
                                    setSyncBranch(entry.branch || 'main');
                                    setSyncFolder(entry.targetDir || '');
                                    setCustomRepoInputMode(
                                      githubRepos.length > 0 &&
                                        !githubRepos.some((r) => r.fullName === entry.fullName),
                                    );
                                  }}
                                  className={`px-2 py-0.5 rounded-md text-[11px] font-mono border transition-colors cursor-pointer ${
                                    active
                                      ? 'bg-zinc-200/80 dark:bg-white/[0.12] border-zinc-400 dark:border-white/30 text-zinc-950 dark:text-white'
                                      : 'bg-transparent text-zinc-500 dark:text-zinc-400 border-zinc-200 dark:border-white/[0.08] hover:text-zinc-900 dark:hover:text-zinc-200 hover:border-zinc-300 dark:hover:border-white/20'
                                  }`}
                                >
                                  {entry.fullName.split('/').pop()}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <div>
                          <label
                            htmlFor="wb-github-new-repo"
                            className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5"
                          >
                            Repository Name
                          </label>
                          <input
                            id="wb-github-new-repo"
                            type="text"
                            required
                            value={newRepoName}
                            onChange={(e) => setNewRepoName(e.target.value)}
                            placeholder="my-website-build"
                            className="w-full h-9 px-3 text-xs font-mono bg-zinc-50 dark:bg-[#111115] border border-zinc-200 dark:border-white/[0.1] rounded-lg text-zinc-950 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-600 focus:outline-none focus:border-zinc-900 dark:focus:border-white/35 transition-colors"
                          />
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={syncPrivate}
                          onClick={() => setSyncPrivate((v) => !v)}
                          className="w-full flex items-center justify-between gap-3 py-1 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer select-none"
                        >
                          <span>Create as private repository</span>
                          <span
                            className={`relative inline-flex h-4 w-7 shrink-0 rounded-full transition-colors ${
                              syncPrivate ? 'bg-zinc-900 dark:bg-white' : 'bg-zinc-300 dark:bg-white/[0.16]'
                            }`}
                          >
                            <span
                              className={`inline-block h-3 w-3 rounded-full transition-transform mt-0.5 ${
                                syncPrivate
                                  ? 'translate-x-3.5 bg-white dark:bg-zinc-950'
                                  : 'translate-x-0.5 bg-white dark:bg-zinc-300'
                              }`}
                            />
                          </span>
                        </button>
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label
                          htmlFor="wb-github-branch"
                          className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5"
                        >
                          Branch
                        </label>
                        <div className="relative">
                          <GitBranch className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            id="wb-github-branch"
                            type="text"
                            value={syncBranch}
                            onChange={(e) => setSyncBranch(e.target.value)}
                            placeholder="main"
                            className="w-full h-9 pl-8 pr-3 text-xs font-mono bg-zinc-50 dark:bg-[#111115] border border-zinc-200 dark:border-white/[0.1] rounded-lg text-zinc-950 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-white/35 transition-colors"
                          />
                        </div>
                      </div>
                      <div>
                        <label
                          htmlFor="wb-github-folder"
                          className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5"
                        >
                          Subfolder <span className="text-zinc-400 font-normal">(optional)</span>
                        </label>
                        <input
                          id="wb-github-folder"
                          type="text"
                          value={syncFolder}
                          onChange={(e) => setSyncFolder(e.target.value)}
                          placeholder="Root (/)"
                          className="w-full h-9 px-3 text-xs bg-zinc-50 dark:bg-[#111115] border border-zinc-200 dark:border-white/[0.1] rounded-lg text-zinc-950 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-zinc-900 dark:focus:border-white/35 transition-colors"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Section 2: Commit Details & Hosting */}
                  <div className="pt-3.5 border-t border-zinc-200/80 dark:border-white/[0.08] space-y-3">
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <label
                          htmlFor="wb-github-commit-message"
                          className="text-xs font-medium text-zinc-700 dark:text-zinc-300"
                        >
                          Commit Message
                        </label>
                        <div className="flex items-center gap-3 text-[11px]">
                          <span
                            className={`font-mono tabular-nums ${
                              commitMessage.length > 72
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-zinc-400 dark:text-zinc-500'
                            }`}
                          >
                            {commitMessage.length}/72
                          </span>
                          <button
                            type="button"
                            onClick={() => setShowCommitDescription((v) => !v)}
                            className="font-medium text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white cursor-pointer transition-colors"
                          >
                            {showCommitDescription ? 'Hide description' : 'Add description'}
                          </button>
                        </div>
                      </div>
                      <div className="relative">
                        <input
                          id="wb-github-commit-message"
                          type="text"
                          value={commitMessage}
                          onChange={(e) => setCommitMessage(e.target.value)}
                          maxLength={140}
                          placeholder={
                            syncMode === 'new'
                              ? `Default: Initial commit: ${project.title}`
                              : isModified
                                ? `Default: Push modified ${project.title} from Lostatom`
                                : `Default: Push ${project.title} from Lostatom`
                          }
                          className="w-full h-9 pl-3 pr-8 text-xs bg-zinc-50 dark:bg-[#111115] border border-zinc-200 dark:border-white/[0.1] rounded-lg text-zinc-950 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-zinc-900 dark:focus:border-white/35 transition-colors"
                        />
                        {commitMessage && (
                          <button
                            type="button"
                            onClick={() => setCommitMessage('')}
                            aria-label="Clear commit message"
                            className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 rounded transition-colors cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      {showCommitDescription && (
                        <textarea
                          rows={2}
                          value={commitDescription}
                          onChange={(e) => setCommitDescription(e.target.value)}
                          maxLength={1000}
                          placeholder="Optional extended description explaining what changed and why..."
                          aria-label="Extended commit description"
                          className="mt-2 w-full px-3 py-2 text-xs bg-zinc-50 dark:bg-[#111115] border border-zinc-200 dark:border-white/[0.1] rounded-lg text-zinc-950 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-zinc-900 dark:focus:border-white/35 transition-colors resize-none"
                        />
                      )}
                    </div>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={enableGitHubPages}
                      onClick={() => setEnableGitHubPages((v) => !v)}
                      className="w-full flex items-center justify-between gap-3 py-1 text-xs cursor-pointer select-none"
                    >
                      <span className="flex items-center gap-2 text-zinc-700 dark:text-zinc-200 font-medium">
                        <span>Enable GitHub Pages</span>
                        <span className="font-normal text-[11px] text-zinc-400 dark:text-zinc-500">
                          · Deploy from branch
                        </span>
                      </span>
                      <span
                        className={`relative inline-flex h-4 w-7 shrink-0 rounded-full transition-colors ${
                          enableGitHubPages ? 'bg-zinc-900 dark:bg-white' : 'bg-zinc-300 dark:bg-white/[0.16]'
                        }`}
                      >
                        <span
                          className={`inline-block h-3 w-3 rounded-full transition-transform mt-0.5 ${
                            enableGitHubPages
                              ? 'translate-x-3.5 bg-white dark:bg-zinc-950'
                              : 'translate-x-0.5 bg-white dark:bg-zinc-300'
                          }`}
                        />
                      </span>
                    </button>
                  </div>
                </div>

                {/* Footer */}
                <div className="px-5 py-3.5 border-t border-zinc-200/80 dark:border-white/[0.08] flex items-center justify-end gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setSyncOpen(false)}
                    className="h-9 px-3.5 text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.06] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={syncing}
                    className="h-9 inline-flex items-center justify-center gap-2 px-4 text-xs font-medium text-white bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
                  >
                    {syncing ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <GitHubLogo className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {syncing
                        ? 'Pushing...'
                        : syncMode === 'new'
                          ? 'Create Repo & Push'
                          : 'Push to GitHub'}
                    </span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {saveFeedback && (
        <div className="px-5 py-2 text-xs bg-blue-50 dark:bg-blue-950/50 text-blue-800 dark:text-blue-200 border-b border-blue-200 dark:border-blue-900">
          {saveFeedback}
        </div>
      )}

      {/* Main Split Workspace */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
        {editMode && (
          <div className="w-full lg:w-[46%] h-[46vh] lg:h-full flex flex-col bg-white dark:bg-zinc-900 border-b lg:border-b-0 lg:border-r border-zinc-200 dark:border-zinc-800">
            {/* Code File Tabs & Accent Tweaker */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60">
              <div className="flex items-center gap-1">
                {(['html', 'css', 'js'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setActiveTab(tab)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-mono rounded-md transition-colors cursor-pointer ${
                      activeTab === tab
                        ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-100 border border-zinc-200 dark:border-zinc-700 font-medium'
                        : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100'
                    }`}
                  >
                    <LanguageFileIcon language={tab} className="w-3.5 h-3.5 shrink-0" />
                    <span>{tab === 'html' ? 'index.html' : tab === 'css' ? 'styles.css' : 'script.js'}</span>
                  </button>
                ))}
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-400 cursor-pointer">
                <span>Accent color</span>
                <input
                  type="color"
                  value={accentOverride}
                  onChange={(e) => applyAccentColor(e.target.value)}
                  className="w-6 h-6 rounded border border-zinc-300 dark:border-zinc-700 bg-transparent cursor-pointer"
                  aria-label="Customize template accent color"
                />
              </label>
            </div>

            <CodeEditor
              value={activeTab === 'html' ? html : activeTab === 'css' ? css : js}
              onChange={(val) => {
                if (activeTab === 'html') setHtml(val);
                else if (activeTab === 'css') setCss(val);
                else setJs(val);
              }}
              fileName={
                activeTab === 'html'
                  ? 'index.html'
                  : activeTab === 'css'
                    ? 'styles.css'
                    : 'script.js'
              }
              languageHint={
                activeTab === 'html' ? 'html' : activeTab === 'css' ? 'css' : 'javascript'
              }
              ariaLabel={`Edit ${activeTab} source code`}
              className="flex-1 min-h-0"
              minHeightClass="min-h-0"
            />
          </div>
        )}

        {/* Live Sandboxed Preview Pane */}
        <div className="flex-1 h-full overflow-auto bg-zinc-200/70 dark:bg-zinc-950 p-4 md:p-6 flex justify-center">
          <div
            className={`${viewportWidthClass} h-full min-h-[420px] bg-white rounded-lg border border-zinc-300 dark:border-zinc-800 overflow-hidden shadow-sm transition-all duration-200 flex flex-col`}
          >
            {(previewHistory.length > 0 || isBundlingPreview) && (
              <div className="h-8 px-3 bg-zinc-50 dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between text-[11px] font-mono text-zinc-600 dark:text-zinc-300 shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  {previewHistory.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const prevPage = previewHistory[previewHistory.length - 1];
                        setPreviewHistory((prev) => prev.slice(0, -1));
                        setPreviewEntryPath(prevPage);
                        setPreviewHash('');
                      }}
                      className="inline-flex items-center gap-1 hover:text-zinc-950 dark:hover:text-zinc-100 cursor-pointer"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      <span>Back</span>
                    </button>
                  )}
                  <span className="truncate max-w-[260px]">/{previewEntryPath || 'index.html'}</span>
                </div>
                {isBundlingPreview && (
                  <span className="text-[11px] text-blue-600 dark:text-blue-400">Bundling...</span>
                )}
              </div>
            )}
            <iframe
              ref={previewIframeRef}
              title={`${project.title} live preview`}
              srcDoc={debouncedDoc}
              sandbox="allow-scripts allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox"
              className="w-full flex-1 border-0 bg-white"
            />
          </div>
        </div>

        {/* Version History Side Panel */}
        {canEditCloudProject && historyOpen && (
          <aside
            aria-label="Project version history"
            className="w-full lg:w-80 h-[42vh] lg:h-full shrink-0 flex flex-col bg-white dark:bg-zinc-900 border-t lg:border-t-0 lg:border-l border-zinc-200 dark:border-zinc-800"
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-zinc-200 dark:border-zinc-800">
              <div>
                <h3 className="text-xs font-semibold text-zinc-950 dark:text-zinc-100">
                  Version History
                </h3>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Saved snapshots in Firestore
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryOpen(false)}
                aria-label="Close version history"
                className="p-1 text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100 rounded-md hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {isModified && (
              <div className="p-3.5 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 space-y-2">
                <input
                  type="text"
                  value={snapshotNote}
                  onChange={(e) => setSnapshotNote(e.target.value)}
                  placeholder="Optional version note..."
                  maxLength={120}
                  className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-md text-zinc-950 dark:text-zinc-100 focus:outline-none focus:border-blue-600"
                />
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleSaveCloud(snapshotNote)}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-md transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{saving ? 'Saving Snapshot...' : 'Save New Snapshot'}</span>
                </button>
              </div>
            )}

            <div className="flex-1 overflow-y-auto divide-y divide-zinc-200 dark:divide-zinc-800">
              {versionsLoading ? (
                <div className="p-4 text-xs text-zinc-500 dark:text-zinc-400">
                  Loading snapshots...
                </div>
              ) : versions.length === 0 ? (
                <div className="p-5 text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                  No snapshots recorded yet. Edit the project and save a snapshot to track revisions and roll back anytime.
                </div>
              ) : (
                versions.map((ver, index) => {
                  const isCurrentLive =
                    ver.htmlCode === project.htmlCode &&
                    ver.cssCode === project.cssCode &&
                    ver.jsCode === project.jsCode;

                  return (
                    <div key={ver.id} className="p-4 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-zinc-950 dark:text-zinc-100 truncate">
                            v{ver.versionNumber} · {ver.label}
                          </div>
                          <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                            {ver.authorName} · {formatVersionTime(ver.createdAtMs)}
                          </div>
                        </div>
                        {index === 0 && isCurrentLive && (
                          <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400 shrink-0">
                            Live
                          </span>
                        )}
                      </div>

                      <div className="text-[11px] font-mono tabular-nums text-zinc-400 dark:text-zinc-500">
                        HTML {ver.htmlCode.length} · CSS {ver.cssCode.length} · JS {ver.jsCode.length}
                      </div>

                      <div className="flex items-center gap-2 pt-0.5">
                        <button
                          type="button"
                          onClick={() => handleLoadVersionPreview(ver)}
                          className="px-2.5 py-1 text-[11px] font-medium text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-md transition-colors cursor-pointer"
                        >
                          Preview
                        </button>
                        {!isCurrentLive && (
                          <button
                            type="button"
                            disabled={rollingBackId === ver.id}
                            onClick={() => handleRollback(ver)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-blue-700 dark:text-blue-400 border border-blue-200 dark:border-blue-900 hover:bg-blue-50 dark:hover:bg-blue-950/50 rounded-md transition-colors cursor-pointer disabled:opacity-50"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>
                              {rollingBackId === ver.id ? 'Restoring...' : 'Roll Back'}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </aside>
        )}
      </div>

      <DeployModal
        isOpen={deployOpen}
        project={project}
        htmlCode={html}
        cssCode={css}
        jsCode={js}
        deployStatus={deployStatus}
        onRefreshStatus={onRefreshDeployStatus}
        onDeployed={onDeployed}
        onClose={() => setDeployOpen(false)}
      />
    </div>
  );
};

