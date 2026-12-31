import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ExternalLink,
  GitBranch,
  GitPullRequest,
  Globe,
  Plus,
  RefreshCw,
  X,
} from 'lucide-react';
import {
  GitHubBranchItem,
  GitHubDiffEntry,
  GitHubDiffResult,
  GitHubPullResult,
  GitHubRepoItem,
  GitHubStatus,
  GitHubSyncResult,
  WorkspaceFile,
} from '../types';
import {
  createGitHubBranch,
  fetchGitHubBranches,
  fetchGitHubPrePushDiff,
  GitHubPushPrefs,
  pullFromGitHubRepo,
} from '../utils/githubApi';
import { computeSideBySideDiff } from '../utils/lineDiff';
import { GitBranchSolidIcon, GitHubLogo } from './ProviderLogos';

export type GitHubWorkflowTab = 'push' | 'diff' | 'pull';

interface GitHubWorkflowModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: GitHubWorkflowTab;
  isBlackSurface: boolean;
  isCollabReadOnly: boolean;
  githubStatus: GitHubStatus | null;
  githubRepos: GitHubRepoItem[];
  githubPrefs: GitHubPushPrefs;
  siteTitle: string;
  files: WorkspaceFile[];
  payloadFiles: Array<{ path: string; content: string; encoding: 'utf-8' | 'base64' }>;
  syncMode: 'existing' | 'new';
  setSyncMode: (mode: 'existing' | 'new') => void;
  selectedRepo: string;
  setSelectedRepo: (repo: string) => void;
  newRepoName: string;
  setNewRepoName: (name: string) => void;
  syncPrivate: boolean;
  setSyncPrivate: React.Dispatch<React.SetStateAction<boolean>>;
  syncBranch: string;
  setSyncBranch: (branch: string) => void;
  syncFolder: string;
  setSyncFolder: (folder: string) => void;
  customRepoInputMode: boolean;
  setCustomRepoInputMode: React.Dispatch<React.SetStateAction<boolean>>;
  commitMessage: string;
  setCommitMessage: (msg: string) => void;
  commitDescription: string;
  setCommitDescription: (desc: string) => void;
  showCommitDescription: boolean;
  setShowCommitDescription: React.Dispatch<React.SetStateAction<boolean>>;
  enableGitHubPages: boolean;
  setEnableGitHubPages: React.Dispatch<React.SetStateAction<boolean>>;
  syncingGitHub: boolean;
  syncError: string | null;
  setSyncError: (err: string | null) => void;
  syncWorkflowBlocked?: boolean;
  syncResult: GitHubSyncResult | null;
  setSyncResult: (res: GitHubSyncResult | null) => void;
  lastPushedCommitMessage: string;
  onConnectGitHub: () => void;
  onRefreshGitHubRepos: () => Promise<void>;
  onSubmitPush: (e: React.FormEvent) => void;
  onPushWithoutWorkflows?: () => void;
  onApplyPulledFiles: (params: {
    repoFullName: string;
    branch: string;
    shortSha: string;
    nextFiles: WorkspaceFile[];
    createCheckpoint: boolean;
  }) => void;
  onNotify: (msg: string) => void;
}

export const GitHubWorkflowModal: React.FC<GitHubWorkflowModalProps> = ({
  isOpen,
  onClose,
  initialTab = 'push',
  isBlackSurface,
  isCollabReadOnly,
  githubStatus,
  githubRepos,
  githubPrefs,
  siteTitle,
  files,
  payloadFiles,
  syncMode,
  setSyncMode,
  selectedRepo,
  setSelectedRepo,
  newRepoName,
  setNewRepoName,
  syncPrivate,
  setSyncPrivate,
  syncBranch,
  setSyncBranch,
  syncFolder,
  setSyncFolder,
  customRepoInputMode,
  setCustomRepoInputMode,
  commitMessage,
  setCommitMessage,
  commitDescription,
  setCommitDescription,
  showCommitDescription,
  setShowCommitDescription,
  enableGitHubPages,
  setEnableGitHubPages,
  syncingGitHub,
  syncError,
  setSyncError,
  syncWorkflowBlocked,
  syncResult,
  setSyncResult,
  lastPushedCommitMessage,
  onConnectGitHub,
  onRefreshGitHubRepos,
  onSubmitPush,
  onPushWithoutWorkflows,
  onApplyPulledFiles,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<GitHubWorkflowTab>(initialTab);
  const [refreshingRepos, setRefreshingRepos] = useState(false);

  // Branch list + new branch creation state
  const [branches, setBranches] = useState<GitHubBranchItem[]>([]);
  const [branchesRepo, setBranchesRepo] = useState('');
  const [loadingBranches, setLoadingBranches] = useState(false);
  const [branchError, setBranchError] = useState<string | null>(null);
  const [creatingBranchOpen, setCreatingBranchOpen] = useState(false);
  const [newBranchName, setNewBranchName] = useState('');
  const [creatingBranch, setCreatingBranch] = useState(false);

  // Pre-push diff viewer state
  const [diffLoading, setDiffLoading] = useState(false);
  const [diffError, setDiffError] = useState<string | null>(null);
  const [diffResult, setDiffResult] = useState<GitHubDiffResult | null>(null);
  const [selectedDiffPath, setSelectedDiffPath] = useState<string | null>(null);
  const [showUnchangedDiff, setShowUnchangedDiff] = useState(false);

  // Pull state
  const [pullingRemote, setPullingRemote] = useState(false);
  const [pullError, setPullError] = useState<string | null>(null);
  const [pullPreview, setPullPreview] = useState<GitHubPullResult | null>(null);
  const [conflictChoices, setConflictChoices] = useState<Record<string, 'remote' | 'local'>>({});
  const [removeRemoteDeleted, setRemoveRemoteDeleted] = useState(false);
  const [createPullCheckpoint, setCreatePullCheckpoint] = useState(true);
  const [selectedPullPreviewPath, setSelectedPullPreviewPath] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  const effectiveRepo = useMemo(() => {
    if (syncMode === 'new' && newRepoName.trim() && githubStatus?.user?.login) {
      return `${githubStatus.user.login}/${newRepoName.trim()}`;
    }
    return selectedRepo.trim() || githubRepos[0]?.fullName || '';
  }, [syncMode, newRepoName, githubStatus?.user?.login, selectedRepo, githubRepos]);

  const loadBranchesForRepo = useCallback(
    async (repoName: string, force = false) => {
      const clean = repoName.trim();
      if (!clean || !clean.includes('/') || syncMode === 'new') {
        setBranches([]);
        setBranchesRepo('');
        return;
      }
      if (!force && branchesRepo === clean && branches.length > 0) return;
      setLoadingBranches(true);
      setBranchError(null);
      try {
        const res = await fetchGitHubBranches(clean);
        setBranches(res.branches);
        setBranchesRepo(res.repoFullName);
      } catch (err) {
        setBranches([]);
        setBranchError(err instanceof Error ? err.message : 'Unable to load branches.');
      } finally {
        setLoadingBranches(false);
      }
    },
    [branchesRepo, branches.length, syncMode],
  );

  useEffect(() => {
    if (!isOpen || !githubStatus?.connected || syncMode !== 'existing') return;
    if (selectedRepo && selectedRepo.includes('/')) {
      loadBranchesForRepo(selectedRepo).catch(() => {});
    }
  }, [isOpen, githubStatus?.connected, syncMode, selectedRepo, loadBranchesForRepo]);

  const handleLoadPrePushDiff = useCallback(async () => {
    if (syncMode === 'new') {
      const targetName = githubStatus?.user?.login
        ? `${githubStatus.user.login}/${newRepoName.trim() || 'new-repository'}`
        : newRepoName.trim() || 'new-repository';
      const entries: GitHubDiffEntry[] = payloadFiles.map((f) => ({
        path: f.path,
        status: 'added',
        isBinary: f.encoding === 'base64',
        localContent: f.encoding === 'utf-8' ? f.content : '',
        remoteContent: '',
      }));
      setDiffError(null);
      setDiffResult({
        repoFullName: targetName,
        branch: syncBranch.trim() || 'main',
        baseSha: '',
        shortSha: 'new',
        existsOnRemote: false,
        entries,
      });
      setSelectedDiffPath(entries[0]?.path || null);
      return;
    }

    const repo = selectedRepo.trim() || githubRepos[0]?.fullName || '';
    if (!repo || !repo.includes('/')) {
      setDiffError('Select a target repository first to compare changes.');
      return;
    }

    setDiffLoading(true);
    setDiffError(null);
    try {
      const res = await fetchGitHubPrePushDiff({
        repoFullName: repo,
        branch: syncBranch.trim() || undefined,
        targetDir: syncFolder.trim() || undefined,
        files: payloadFiles,
      });
      setDiffResult(res);
      const firstChanged =
        res.entries.find((e) => e.status === 'modified' || e.status === 'added') ||
        res.entries[0] ||
        null;
      setSelectedDiffPath(firstChanged?.path || null);
    } catch (err) {
      setDiffError(err instanceof Error ? err.message : 'Unable to compute pre-push diff.');
    } finally {
      setDiffLoading(false);
    }
  }, [
    syncMode,
    newRepoName,
    githubStatus?.user?.login,
    payloadFiles,
    syncBranch,
    selectedRepo,
    githubRepos,
    syncFolder,
  ]);

  useEffect(() => {
    if (isOpen && activeTab === 'diff' && githubStatus?.connected && !syncResult) {
      handleLoadPrePushDiff().catch(() => {});
    }
  }, [isOpen, activeTab, githubStatus?.connected, syncResult, handleLoadPrePushDiff]);

  const handleCreateBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    const repo = selectedRepo.trim();
    const nextBranch = newBranchName.trim();
    if (!repo || !nextBranch || creatingBranch) return;
    setCreatingBranch(true);
    setBranchError(null);
    try {
      const created = await createGitHubBranch({
        repoFullName: repo,
        branchName: nextBranch,
        fromBranch: syncBranch.trim() || undefined,
      });
      setSyncBranch(created.branch);
      setNewBranchName('');
      setCreatingBranchOpen(false);
      onNotify(`Created branch "${created.branch}" from ${created.fromBranch}`);
      await loadBranchesForRepo(repo, true);
    } catch (err) {
      setBranchError(err instanceof Error ? err.message : 'Could not create branch.');
    } finally {
      setCreatingBranch(false);
    }
  };

  const handleFetchRemoteForPull = async () => {
    const repo = selectedRepo.trim() || githubRepos[0]?.fullName || '';
    if (!repo || !repo.includes('/')) {
      setPullError('Select a repository (owner/repo) first.');
      return;
    }
    setPullingRemote(true);
    setPullError(null);
    setPullPreview(null);
    try {
      const pulled = await pullFromGitHubRepo({
        repoFullName: repo,
        branch: syncBranch.trim() || undefined,
        targetDir: syncFolder.trim() || undefined,
      });
      setPullPreview(pulled);
      const localMap = new Map<string, WorkspaceFile>(files.map((f) => [f.path, f]));
      const defaults: Record<string, 'remote' | 'local'> = {};
      let firstInteresting: string | null = null;
      for (const rf of pulled.files) {
        const lf = localMap.get(rf.path);
        if (!lf) {
          if (!firstInteresting) firstInteresting = rf.path;
        } else {
          const same = lf.isBinary
            ? lf.dataUrl === rf.dataUrl
            : !rf.isBinary && lf.content === rf.content;
          if (!same) {
            defaults[rf.path] = 'remote';
            if (!firstInteresting) firstInteresting = rf.path;
          }
        }
      }
      setConflictChoices(defaults);
      setSelectedPullPreviewPath(firstInteresting || pulled.files[0]?.path || null);
    } catch (err) {
      setPullError(err instanceof Error ? err.message : 'Failed to fetch commits from GitHub.');
    } finally {
      setPullingRemote(false);
    }
  };

  // Pre-compute pull comparison details cleanly
  const pullAnalysis = useMemo(() => {
    if (!pullPreview) return null;
    const localMap = new Map(files.map((f) => [f.path, f]));
    const remoteMap = new Map(pullPreview.files.map((f) => [f.path, f]));
    const added: WorkspaceFile[] = [];
    const conflicts: Array<{ remote: WorkspaceFile; local: WorkspaceFile }> = [];
    const unchangedCountRef = { count: 0 };

    for (const rf of pullPreview.files) {
      const lf = localMap.get(rf.path);
      if (!lf) {
        added.push(rf);
      } else {
        const same = lf.isBinary
          ? lf.dataUrl === rf.dataUrl
          : !rf.isBinary && lf.content === rf.content;
        if (same) {
          unchangedCountRef.count += 1;
        } else {
          conflicts.push({ remote: rf, local: lf });
        }
      }
    }

    const localOnly = files.filter((lf) => !remoteMap.has(lf.path));
    return {
      added,
      conflicts,
      unchangedCount: unchangedCountRef.count,
      localOnly,
    };
  }, [pullPreview, files]);

  const handleConfirmPullMerge = () => {
    if (!pullPreview || !pullAnalysis || isCollabReadOnly) return;
    const remoteMap = new Map(pullPreview.files.map((f) => [f.path, f]));
    const nextByPath = new Map<string, WorkspaceFile>();

    if (!removeRemoteDeleted) {
      for (const lf of files) {
        nextByPath.set(lf.path, lf);
      }
    }

    for (const rf of pullPreview.files) {
      const lf = files.find((f) => f.path === rf.path);
      if (!lf) {
        nextByPath.set(rf.path, rf);
        continue;
      }
      const same = lf.isBinary
        ? lf.dataUrl === rf.dataUrl
        : !rf.isBinary && lf.content === rf.content;
      if (same) {
        nextByPath.set(lf.path, lf);
      } else {
        const choice = conflictChoices[rf.path] || 'remote';
        nextByPath.set(rf.path, choice === 'local' ? lf : rf);
      }
    }

    // Also include remoteOnly check if removeRemoteDeleted === false -> keep all localOnly
    const mergedFiles = Array.from(nextByPath.values()).sort((a, b) =>
      a.path.localeCompare(b.path),
    );
    // Count changed items to confirm
    const remoteAcceptedCount =
      pullAnalysis.added.length +
      pullAnalysis.conflicts.filter((c) => (conflictChoices[c.remote.path] || 'remote') === 'remote')
        .length;

    if (remoteAcceptedCount === 0 && !removeRemoteDeleted) {
      onNotify('All workspace files already match or were kept local.');
      setPullPreview(null);
      return;
    }

    onApplyPulledFiles({
      repoFullName: pullPreview.repoFullName,
      branch: pullPreview.branch,
      shortSha: pullPreview.shortSha,
      nextFiles: mergedFiles,
      createCheckpoint: createPullCheckpoint,
    });
    setPullPreview(null);
  };

  // Pre-push diff counts & active diff calculation
  const diffStats = useMemo(() => {
    if (!diffResult) return { added: 0, modified: 0, remoteOnly: 0, unchanged: 0 };
    let added = 0;
    let modified = 0;
    let remoteOnly = 0;
    let unchanged = 0;
    for (const entry of diffResult.entries) {
      if (entry.status === 'added') added++;
      else if (entry.status === 'modified') modified++;
      else if (entry.status === 'remote_only') remoteOnly++;
      else unchanged++;
    }
    return { added, modified, remoteOnly, unchanged };
  }, [diffResult]);

  const visibleDiffEntries = useMemo(() => {
    if (!diffResult) return [];
    if (showUnchangedDiff) return diffResult.entries;
    return diffResult.entries.filter((e) => e.status !== 'unchanged');
  }, [diffResult, showUnchangedDiff]);

  const selectedDiffEntry = useMemo(
    () =>
      diffResult?.entries.find((e) => e.path === selectedDiffPath) ||
      visibleDiffEntries[0] ||
      null,
    [diffResult, selectedDiffPath, visibleDiffEntries],
  );

  const selectedSideBySideDiff = useMemo(() => {
    if (!selectedDiffEntry || selectedDiffEntry.isBinary) return null;
    if (selectedDiffEntry.status === 'unchanged') return null;
    return computeSideBySideDiff(selectedDiffEntry.remoteContent, selectedDiffEntry.localContent);
  }, [selectedDiffEntry]);

  const selectedPullConflict = useMemo(() => {
    if (!pullAnalysis || !selectedPullPreviewPath) return null;
    return (
      pullAnalysis.conflicts.find((c) => c.remote.path === selectedPullPreviewPath) || null
    );
  }, [pullAnalysis, selectedPullPreviewPath]);

  const selectedPullAddedFile = useMemo(() => {
    if (!pullAnalysis || !selectedPullPreviewPath) return null;
    return pullAnalysis.added.find((f) => f.path === selectedPullPreviewPath) || null;
  }, [pullAnalysis, selectedPullPreviewPath]);

  const selectedPullDiff = useMemo(() => {
    if (!selectedPullConflict) return null;
    if (selectedPullConflict.local.isBinary || selectedPullConflict.remote.isBinary) return null;
    return computeSideBySideDiff(
      selectedPullConflict.local.content,
      selectedPullConflict.remote.content,
    );
  }, [selectedPullConflict]);

  if (!isOpen) return null;

  const isWideView = activeTab === 'diff' || (activeTab === 'pull' && Boolean(pullPreview));
  const inputSurfaceClass = isBlackSurface
    ? 'bg-zinc-50 dark:bg-[#111115] border-zinc-200 dark:border-white/[0.1] focus:border-zinc-900 dark:focus:border-white/35'
    : 'bg-zinc-50 dark:bg-zinc-950 border-zinc-200 dark:border-zinc-700 focus:border-zinc-900 dark:focus:border-zinc-400';

  const statusBadgeText = (status: GitHubDiffEntry['status']) => {
    if (status === 'added') return { label: 'A', cls: 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10' };
    if (status === 'modified') return { label: 'M', cls: 'text-amber-600 dark:text-amber-400 bg-amber-500/10' };
    if (status === 'remote_only') return { label: 'R', cls: 'text-sky-600 dark:text-sky-400 bg-sky-500/10' };
    return { label: '=', cls: 'text-zinc-400 dark:text-zinc-500 bg-zinc-500/10' };
  };

  return (
    <div
      className="fixed inset-0 z-60 flex items-center justify-center bg-black/65 backdrop-blur-xs p-3 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="GitHub Sync, Branches & Diff"
    >
      <div
        className={`animate-ui-pop w-full ${
          isWideView ? 'max-w-5xl h-[86vh]' : 'max-w-[520px] max-h-[92vh]'
        } flex flex-col border rounded-xl shadow-2xl overflow-hidden transition-[max-width] duration-150 ${
          isBlackSurface
            ? 'bg-white dark:bg-[#0B0B0E] border-zinc-200 dark:border-white/[0.1]'
            : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="px-5 py-3.5 border-b border-zinc-200/80 dark:border-white/[0.08] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <GitHubLogo className="w-5 h-5 text-zinc-950 dark:text-white shrink-0" />
            <div className="min-w-0">
              <h3 className="text-[13.5px] font-semibold text-zinc-950 dark:text-white tracking-tight flex items-center gap-2">
                <span>GitHub Sync &amp; Branches</span>
                {effectiveRepo && githubStatus?.connected && !syncResult && (
                  <span className="hidden sm:inline font-mono text-[11px] font-normal text-zinc-500 dark:text-zinc-400 truncate max-w-[220px]">
                    {effectiveRepo}:{syncBranch || 'main'}
                  </span>
                )}
              </h3>
              {githubStatus?.connected && githubStatus.user ? (
                <>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 flex items-center gap-1.5 truncate">
                    <span className="truncate font-mono text-zinc-700 dark:text-zinc-300">
                      @{githubStatus.user.login}
                    </span>
                    {githubStatus.tokenType && (
                      <span
                        className={`px-1.5 py-0 rounded border text-[10px] font-medium shrink-0 ${
                          githubStatus.tokenType === 'fine_grained'
                            ? 'border-amber-500/30 text-amber-700 dark:text-amber-300 bg-amber-500/10'
                            : 'border-zinc-200 dark:border-white/[0.12] text-zinc-600 dark:text-zinc-300 bg-zinc-100/80 dark:bg-white/[0.04]'
                        }`}
                      >
                        {githubStatus.tokenType === 'fine_grained'
                          ? 'Fine-grained'
                          : githubStatus.tokenType === 'oauth'
                            ? 'OAuth'
                            : 'Classic'}
                      </span>
                    )}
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
                  {githubStatus.ephemeralSession && (
                    <p className="text-[10.5px] text-amber-700/90 dark:text-amber-400/90 mt-0.5 truncate">
                      Session resets on server restart — set SESSION_SECRET in Secrets to keep it saved.
                    </p>
                  )}
                </>
              ) : (
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 truncate">
                  Switch branches, pull remote commits, inspect diffs, and push updates
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close GitHub modal"
            className="w-7 h-7 flex items-center justify-center text-zinc-400 hover:text-zinc-950 dark:hover:text-white rounded-lg hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Tabs (when connected and not on post-push success receipt) */}
        {githubStatus?.connected && !syncResult && (
          <div className="px-5 py-2.5 border-b border-zinc-200/70 dark:border-white/[0.06] bg-zinc-50/60 dark:bg-white/[0.02] flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div
              role="tablist"
              aria-label="GitHub workflow sections"
              className="inline-flex items-center p-0.5 rounded-lg bg-zinc-200/70 dark:bg-white/[0.05] border border-zinc-200/70 dark:border-white/[0.07]"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'push'}
                onClick={() => setActiveTab('push')}
                className={`h-7 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer inline-flex items-center gap-1.5 ${
                  activeTab === 'push'
                    ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-2xs'
                    : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-200'
                }`}
              >
                <GitHubLogo className="w-3.5 h-3.5" />
                <span>Push</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'diff'}
                onClick={() => setActiveTab('diff')}
                className={`h-7 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer inline-flex items-center gap-1.5 ${
                  activeTab === 'diff'
                    ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-2xs'
                    : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-200'
                }`}
              >
                <span>Pre-Push Diff</span>
                {diffResult && diffStats.added + diffStats.modified > 0 && (
                  <span className="font-mono text-[10px] tabular-nums text-zinc-500 dark:text-zinc-400">
                    {diffStats.added + diffStats.modified}
                  </span>
                )}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'pull'}
                onClick={() => setActiveTab('pull')}
                className={`h-7 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer inline-flex items-center gap-1.5 ${
                  activeTab === 'pull'
                    ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-2xs'
                    : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-200'
                }`}
              >
                <GitPullRequest className="w-3.5 h-3.5" />
                <span>Pull &amp; Branches</span>
              </button>
            </div>

            {activeTab === 'diff' && (
              <div className="flex items-center gap-2 text-[11px]">
                {diffResult && (
                  <div className="flex items-center gap-2 font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                    <span className="text-emerald-600 dark:text-emerald-400">
                      +{diffStats.added} new
                    </span>
                    <span className="text-amber-600 dark:text-amber-400">
                      ~{diffStats.modified} modified
                    </span>
                    {diffStats.remoteOnly > 0 && (
                      <span className="text-sky-600 dark:text-sky-400">
                        {diffStats.remoteOnly} remote-only
                      </span>
                    )}
                  </div>
                )}
                <button
                  type="button"
                  disabled={diffLoading}
                  onClick={() => handleLoadPrePushDiff().catch(() => {})}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-zinc-200 dark:border-white/[0.1] text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white cursor-pointer transition-colors disabled:opacity-50"
                >
                  <RefreshCw className={`w-3 h-3 ${diffLoading ? 'animate-spin' : ''}`} />
                  <span>Recheck</span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* Body Content */}
        {!githubStatus?.connected ? (
          <div className="p-5 space-y-4">
            <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
              Connect your GitHub account to switch branches, pull commits, inspect file diffs, and push changes with optional GitHub Pages hosting.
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
                    ? `All workspace files already match ${syncResult.repoFullName}.`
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
                    : `${syncResult.filesUpdated.length} ${
                        syncResult.filesUpdated.length === 1 ? 'file' : 'files'
                      } synced`}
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
                      <Globe className="w-3 h-3 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      <span className="truncate">
                        {syncResult.pagesUrl.replace(/^https?:\/\//, '')}
                      </span>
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
                  setActiveTab('push');
                }}
                className="h-9 px-3 text-xs font-medium text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-white/[0.12] hover:bg-zinc-100 dark:hover:bg-white/[0.06] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Push Another
              </button>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={onClose}
                  className="h-9 px-3 text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-white/[0.06] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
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
        ) : activeTab === 'diff' ? (
          /* ===================== PRE-PUSH SIDE-BY-SIDE DIFF VIEWER ===================== */
          <div className="flex-1 min-h-0 flex flex-col">
            {diffError && (
              <div className="m-4 p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/70 text-xs text-red-700 dark:text-red-300">
                {diffError}
              </div>
            )}
            {diffLoading && !diffResult ? (
              <div className="flex-1 flex flex-col items-center justify-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                <RefreshCw className="w-4 h-4 animate-spin" />
                <span>Comparing local workspace against remote {syncBranch || 'main'}...</span>
              </div>
            ) : diffResult ? (
              <div className="flex-1 min-h-0 flex flex-col md:flex-row">
                {/* Left Sidebar: Changed Files */}
                <div className="w-full md:w-64 border-b md:border-b-0 md:border-r border-zinc-200/80 dark:border-white/[0.08] flex flex-col shrink-0 max-h-48 md:max-h-none">
                  <div className="px-3 py-2 border-b border-zinc-200/70 dark:border-white/[0.06] flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-medium text-zinc-700 dark:text-zinc-300">
                      Changed Files ({visibleDiffEntries.length})
                    </span>
                    {diffStats.unchanged > 0 && (
                      <button
                        type="button"
                        onClick={() => setShowUnchangedDiff((v) => !v)}
                        className="text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white cursor-pointer"
                      >
                        {showUnchangedDiff ? 'Hide clean' : `+${diffStats.unchanged} clean`}
                      </button>
                    )}
                  </div>
                  <div className="flex-1 overflow-y-auto p-1.5 space-y-0.5">
                    {visibleDiffEntries.length === 0 ? (
                      <div className="px-2.5 py-6 text-center text-xs text-zinc-500 dark:text-zinc-400">
                        Workspace matches <span className="font-mono">{diffResult.branch}</span> cleanly.
                      </div>
                    ) : (
                      visibleDiffEntries.map((entry) => {
                        const isSel = selectedDiffEntry?.path === entry.path;
                        const badge = statusBadgeText(entry.status);
                        return (
                          <button
                            key={entry.path}
                            type="button"
                            onClick={() => setSelectedDiffPath(entry.path)}
                            className={`w-full px-2.5 py-1.5 rounded-lg text-left text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                              isSel
                                ? 'bg-zinc-200/75 dark:bg-white/[0.1] text-zinc-950 dark:text-white font-medium'
                                : 'text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/[0.05]'
                            }`}
                          >
                            <span className="font-mono text-[11px] truncate">{entry.path}</span>
                            <span
                              className={`shrink-0 px-1.5 py-0.5 rounded font-mono text-[10px] font-semibold ${badge.cls}`}
                            >
                              {badge.label}
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* Right Pane: Side-by-Side Diff */}
                <div className="flex-1 min-w-0 min-h-0 flex flex-col">
                  {selectedDiffEntry ? (
                    <>
                      <div className="px-4 py-2 border-b border-zinc-200/70 dark:border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-mono font-medium text-zinc-900 dark:text-zinc-100 truncate">
                            {selectedDiffEntry.path}
                          </span>
                          <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                            {selectedDiffEntry.status === 'added'
                              ? 'New local file'
                              : selectedDiffEntry.status === 'modified'
                                ? 'Modified locally'
                                : selectedDiffEntry.status === 'remote_only'
                                  ? 'Remote-only (untouched on push)'
                                  : 'Unchanged'}
                          </span>
                        </div>
                        {selectedSideBySideDiff && (
                          <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums">
                            <span className="text-emerald-600 dark:text-emerald-400">
                              +{selectedSideBySideDiff.addedCount}
                            </span>
                            <span className="text-red-600 dark:text-red-400">
                              -{selectedSideBySideDiff.removedCount}
                            </span>
                          </div>
                        )}
                      </div>

                      {selectedDiffEntry.isBinary ? (
                        <div className="flex-1 flex items-center justify-center p-6 text-xs text-zinc-500 dark:text-zinc-400">
                          Binary asset ({selectedDiffEntry.status.replace('_', ' ')}). Diff preview is unavailable for binary files.
                        </div>
                      ) : selectedDiffEntry.status === 'unchanged' ? (
                        <div className="flex-1 flex items-center justify-center p-6 text-xs text-zinc-500 dark:text-zinc-400">
                          This file is byte-identical to {diffResult.repoFullName}:{diffResult.branch}.
                        </div>
                      ) : selectedSideBySideDiff ? (
                        <div className="flex-1 min-h-0 flex flex-col">
                          <div className="grid grid-cols-2 border-b border-zinc-200/70 dark:border-white/[0.06] text-[10.5px] font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400 bg-zinc-50/70 dark:bg-white/[0.02] shrink-0">
                            <div className="px-3 py-1.5 border-r border-zinc-200/70 dark:border-white/[0.06] truncate">
                              Remote ({diffResult.branch}
                              {diffResult.shortSha ? ` · ${diffResult.shortSha}` : ''})
                            </div>
                            <div className="px-3 py-1.5 truncate">Workspace (Local)</div>
                          </div>
                          <div className="flex-1 min-h-0 overflow-auto font-mono text-[11.5px] leading-[1.55]">
                            <div className="min-w-[680px]">
                              {selectedSideBySideDiff.rows.slice(0, 1200).map((row, idx) => {
                                const leftCellCls =
                                  row.leftKind === 'removed'
                                    ? 'bg-red-500/[0.11] text-red-900 dark:text-red-200'
                                    : row.leftKind === 'modified'
                                      ? 'bg-amber-500/[0.1] text-amber-950 dark:text-amber-200'
                                      : row.leftKind === 'empty'
                                        ? 'bg-zinc-100/60 dark:bg-white/[0.015]'
                                        : 'text-zinc-700 dark:text-zinc-300';
                                const rightCellCls =
                                  row.rightKind === 'added'
                                    ? 'bg-emerald-500/[0.11] text-emerald-950 dark:text-emerald-200'
                                    : row.rightKind === 'modified'
                                      ? 'bg-amber-500/[0.1] text-amber-950 dark:text-amber-200'
                                      : row.rightKind === 'empty'
                                        ? 'bg-zinc-100/60 dark:bg-white/[0.015]'
                                        : 'text-zinc-700 dark:text-zinc-300';
                                return (
                                  <div
                                    key={idx}
                                    className="grid grid-cols-2 border-b border-zinc-100/70 dark:border-white/[0.03]"
                                  >
                                    <div
                                      className={`flex items-start border-r border-zinc-200/70 dark:border-white/[0.06] ${leftCellCls}`}
                                    >
                                      <span className="w-10 shrink-0 px-2 py-0.5 text-right text-[10.5px] tabular-nums text-zinc-400 dark:text-zinc-500 select-none">
                                        {row.leftLine ?? ''}
                                      </span>
                                      <pre className="flex-1 px-2 py-0.5 whitespace-pre-wrap break-all">
                                        {row.leftText}
                                      </pre>
                                    </div>
                                    <div className={`flex items-start ${rightCellCls}`}>
                                      <span className="w-10 shrink-0 px-2 py-0.5 text-right text-[10.5px] tabular-nums text-zinc-400 dark:text-zinc-500 select-none">
                                        {row.rightLine ?? ''}
                                      </span>
                                      <pre className="flex-1 px-2 py-0.5 whitespace-pre-wrap break-all">
                                        {row.rightText}
                                      </pre>
                                    </div>
                                  </div>
                                );
                              })}
                              {selectedSideBySideDiff.rows.length > 1200 && (
                                <div className="p-3 text-center text-[11px] text-zinc-500 dark:text-zinc-400">
                                  Showing first 1,200 lines of diff.
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      ) : null}
                    </>
                  ) : (
                    <div className="flex-1 flex items-center justify-center p-6 text-xs text-zinc-500 dark:text-zinc-400">
                      Select a file on the left to inspect its side-by-side diff.
                    </div>
                  )}
                </div>
              </div>
            ) : null}

            {/* Diff Footer */}
            <div className="px-5 py-3 border-t border-zinc-200/80 dark:border-white/[0.08] flex items-center justify-between gap-3 shrink-0">
              <button
                type="button"
                onClick={() => setActiveTab('push')}
                className="h-8 px-3 text-xs font-medium text-zinc-600 dark:text-zinc-300 border border-zinc-200 dark:border-white/[0.12] hover:bg-zinc-100 dark:hover:bg-white/[0.06] rounded-lg transition-colors cursor-pointer"
              >
                Back to Push Options
              </button>
              <button
                type="button"
                disabled={syncingGitHub || diffLoading}
                onClick={() => setActiveTab('push')}
                className="h-8 px-4 text-xs font-medium text-white bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
              >
                Continue to Commit &amp; Push
              </button>
            </div>
          </div>
        ) : activeTab === 'pull' ? (
          /* ===================== BRANCH SWITCHER & PULL REMOTE ===================== */
          <div className="flex-1 min-h-0 flex flex-col">
            <div className="px-5 py-4 space-y-4 overflow-y-auto flex-1 min-h-0">
              {pullError && (
                <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/70 text-xs text-red-700 dark:text-red-300">
                  {pullError}
                </div>
              )}

              {/* Repo & Branch Control Bar */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                <div className="sm:col-span-5">
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                    Repository
                  </label>
                  {githubRepos.length > 0 && !customRepoInputMode ? (
                    <div className="relative">
                      <select
                        value={selectedRepo}
                        onChange={(e) => {
                          setSelectedRepo(e.target.value);
                          setPullPreview(null);
                          const matched = githubRepos.find((r) => r.fullName === e.target.value);
                          if (matched?.defaultBranch) setSyncBranch(matched.defaultBranch);
                        }}
                        className={`w-full h-9 pl-3 pr-8 text-xs font-mono appearance-none border rounded-lg text-zinc-950 dark:text-zinc-100 focus:outline-none cursor-pointer ${inputSurfaceClass}`}
                      >
                        {githubRepos.map((r) => (
                          <option key={r.id} value={r.fullName}>
                            {r.fullName}
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="w-3.5 h-3.5 text-zinc-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    </div>
                  ) : (
                    <input
                      type="text"
                      value={selectedRepo}
                      onChange={(e) => setSelectedRepo(e.target.value)}
                      placeholder="owner/repository"
                      className={`w-full h-9 px-3 text-xs font-mono border rounded-lg text-zinc-950 dark:text-zinc-100 focus:outline-none ${inputSurfaceClass}`}
                    />
                  )}
                </div>

                <div className="sm:col-span-4">
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                      Remote Branch
                    </label>
                    <button
                      type="button"
                      onClick={() => setCreatingBranchOpen((v) => !v)}
                      className="text-[11px] font-medium text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white cursor-pointer"
                    >
                      {creatingBranchOpen ? 'Cancel' : '+ New branch'}
                    </button>
                  </div>
                  {branches.length > 0 ? (
                    <div className="relative">
                      <GitBranch className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <select
                        value={syncBranch}
                        onChange={(e) => {
                          setSyncBranch(e.target.value);
                          setPullPreview(null);
                        }}
                        className={`w-full h-9 pl-8 pr-8 text-xs font-mono appearance-none border rounded-lg text-zinc-950 dark:text-zinc-100 focus:outline-none cursor-pointer ${inputSurfaceClass}`}
                      >
                        {!branches.some((b) => b.name === syncBranch) && syncBranch && (
                          <option value={syncBranch}>{syncBranch}</option>
                        )}
                        {branches.map((b) => (
                          <option key={b.name} value={b.name}>
                            {b.name} ({b.shortSha || 'head'})
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="w-3.5 h-3.5 text-zinc-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    </div>
                  ) : (
                    <input
                      type="text"
                      value={syncBranch}
                      onChange={(e) => setSyncBranch(e.target.value)}
                      placeholder="main"
                      className={`w-full h-9 px-3 text-xs font-mono border rounded-lg text-zinc-950 dark:text-zinc-100 focus:outline-none ${inputSurfaceClass}`}
                    />
                  )}
                </div>

                <div className="sm:col-span-3 flex items-center gap-2">
                  <button
                    type="button"
                    disabled={pullingRemote || !selectedRepo.includes('/')}
                    onClick={handleFetchRemoteForPull}
                    className="w-full h-9 px-3 text-xs font-medium text-white bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-lg transition-colors cursor-pointer disabled:opacity-50 inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${pullingRemote ? 'animate-spin' : ''}`} />
                    <span>{pullingRemote ? 'Fetching...' : 'Fetch Commits'}</span>
                  </button>
                </div>
              </div>

              {creatingBranchOpen && (
                <form
                  onSubmit={handleCreateBranch}
                  className="p-3 rounded-lg border border-zinc-200 dark:border-white/[0.1] bg-zinc-50/70 dark:bg-white/[0.03] flex flex-wrap items-center gap-2"
                >
                  <GitBranchSolidIcon className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                  <input
                    type="text"
                    required
                    value={newBranchName}
                    onChange={(e) => setNewBranchName(e.target.value)}
                    placeholder={`feature/update (from ${syncBranch || 'main'})`}
                    className={`flex-1 min-w-[180px] h-8 px-2.5 text-xs font-mono border rounded-md text-zinc-950 dark:text-zinc-100 focus:outline-none ${inputSurfaceClass}`}
                  />
                  <button
                    type="submit"
                    disabled={creatingBranch || !newBranchName.trim()}
                    className="h-8 px-3 text-xs font-medium text-white bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-md cursor-pointer disabled:opacity-50"
                  >
                    {creatingBranch ? 'Creating...' : 'Create Branch'}
                  </button>
                </form>
              )}

              {branchError && (
                <p className="text-[11px] text-amber-600 dark:text-amber-400">{branchError}</p>
              )}

              {/* Pull Preview & Conflict Merge UI */}
              {pullPreview && pullAnalysis ? (
                <div className="border border-zinc-200/80 dark:border-white/[0.08] rounded-xl overflow-hidden flex flex-col min-h-[300px]">
                  <div className="px-4 py-2.5 bg-zinc-50/80 dark:bg-white/[0.03] border-b border-zinc-200/80 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <span className="font-mono font-medium text-zinc-900 dark:text-zinc-100">
                        {pullPreview.repoFullName}:{pullPreview.branch}
                      </span>
                      {pullPreview.shortSha && (
                        <span className="ml-2 font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                          @{pullPreview.shortSha}
                          {pullPreview.commitMessage ? ` — ${pullPreview.commitMessage}` : ''}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-3 font-mono text-[11px] tabular-nums">
                      <span className="text-emerald-600 dark:text-emerald-400">
                        +{pullAnalysis.added.length} new
                      </span>
                      <span className="text-amber-600 dark:text-amber-400">
                        {pullAnalysis.conflicts.length} modified
                      </span>
                      <span className="text-zinc-500 dark:text-zinc-400">
                        {pullAnalysis.unchangedCount} identical
                      </span>
                    </div>
                  </div>

                  {pullAnalysis.added.length === 0 &&
                  pullAnalysis.conflicts.length === 0 &&
                  pullAnalysis.localOnly.length === 0 ? (
                    <div className="p-8 text-center text-xs text-zinc-500 dark:text-zinc-400">
                      Your workspace already matches every file on {pullPreview.branch}.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-12 min-h-[260px]">
                      {/* Left change list */}
                      <div className="md:col-span-5 border-b md:border-b-0 md:border-r border-zinc-200/80 dark:border-white/[0.08] p-2 space-y-1 max-h-80 overflow-y-auto">
                        {pullAnalysis.conflicts.length > 0 && (
                          <div className="px-2 py-1 flex items-center justify-between text-[10.5px] font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                            <span>Modified Files ({pullAnalysis.conflicts.length})</span>
                            <div className="flex items-center gap-2 normal-case font-normal">
                              <button
                                type="button"
                                onClick={() => {
                                  const next: Record<string, 'remote' | 'local'> = {};
                                  pullAnalysis.conflicts.forEach((c) => {
                                    next[c.remote.path] = 'remote';
                                  });
                                  setConflictChoices(next);
                                }}
                                className="hover:text-zinc-950 dark:hover:text-white cursor-pointer"
                              >
                                All Remote
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  const next: Record<string, 'remote' | 'local'> = {};
                                  pullAnalysis.conflicts.forEach((c) => {
                                    next[c.remote.path] = 'local';
                                  });
                                  setConflictChoices(next);
                                }}
                                className="hover:text-zinc-950 dark:hover:text-white cursor-pointer"
                              >
                                Keep Local
                              </button>
                            </div>
                          </div>
                        )}
                        {pullAnalysis.conflicts.map(({ remote }) => {
                          const choice = conflictChoices[remote.path] || 'remote';
                          const active = selectedPullPreviewPath === remote.path;
                          return (
                            <div
                              key={remote.path}
                              onClick={() => setSelectedPullPreviewPath(remote.path)}
                              className={`px-2 py-1.5 rounded-lg flex items-center justify-between gap-2 text-xs cursor-pointer ${
                                active
                                  ? 'bg-zinc-200/75 dark:bg-white/[0.1] text-zinc-950 dark:text-white'
                                  : 'hover:bg-zinc-100 dark:hover:bg-white/[0.05] text-zinc-700 dark:text-zinc-300'
                              }`}
                            >
                              <span className="font-mono text-[11px] truncate">{remote.path}</span>
                              <div
                                className="inline-flex items-center rounded border border-zinc-200 dark:border-white/[0.12] overflow-hidden shrink-0 text-[10px]"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button
                                  type="button"
                                  onClick={() =>
                                    setConflictChoices((p) => ({ ...p, [remote.path]: 'remote' }))
                                  }
                                  className={`px-1.5 py-0.5 cursor-pointer ${
                                    choice === 'remote'
                                      ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-950 font-medium'
                                      : 'text-zinc-500 dark:text-zinc-400'
                                  }`}
                                >
                                  Remote
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setConflictChoices((p) => ({ ...p, [remote.path]: 'local' }))
                                  }
                                  className={`px-1.5 py-0.5 cursor-pointer ${
                                    choice === 'local'
                                      ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-950 font-medium'
                                      : 'text-zinc-500 dark:text-zinc-400'
                                  }`}
                                >
                                  Local
                                </button>
                              </div>
                            </div>
                          );
                        })}

                        {pullAnalysis.added.length > 0 && (
                          <div className="px-2 pt-2 pb-1 text-[10.5px] font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                            New from Remote ({pullAnalysis.added.length})
                          </div>
                        )}
                        {pullAnalysis.added.map((rf) => {
                          const active = selectedPullPreviewPath === rf.path;
                          return (
                            <button
                              key={rf.path}
                              type="button"
                              onClick={() => setSelectedPullPreviewPath(rf.path)}
                              className={`w-full px-2 py-1.5 rounded-lg flex items-center justify-between gap-2 text-xs text-left cursor-pointer ${
                                active
                                  ? 'bg-zinc-200/75 dark:bg-white/[0.1] text-zinc-950 dark:text-white'
                                  : 'hover:bg-zinc-100 dark:hover:bg-white/[0.05] text-zinc-700 dark:text-zinc-300'
                              }`}
                            >
                              <span className="font-mono text-[11px] truncate">{rf.path}</span>
                              <span className="px-1.5 py-0.5 rounded font-mono text-[10px] text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 shrink-0">
                                +NEW
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      {/* Right side-by-side preview of conflict or added file */}
                      <div className="md:col-span-7 flex flex-col min-h-[240px] max-h-80 overflow-hidden">
                        {selectedPullConflict && selectedPullDiff ? (
                          <div className="flex-1 min-h-0 flex flex-col">
                            <div className="grid grid-cols-2 border-b border-zinc-200/70 dark:border-white/[0.06] text-[10.5px] font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400 bg-zinc-50/70 dark:bg-white/[0.02]">
                              <div className="px-2.5 py-1 border-r border-zinc-200/70 dark:border-white/[0.06]">
                                Current Local
                              </div>
                              <div className="px-2.5 py-1">
                                Incoming ({pullPreview.branch})
                              </div>
                            </div>
                            <div className="flex-1 overflow-auto font-mono text-[11px] leading-[1.5]">
                              {selectedPullDiff.rows.slice(0, 600).map((row, idx) => (
                                <div
                                  key={idx}
                                  className="grid grid-cols-2 border-b border-zinc-100/70 dark:border-white/[0.03]"
                                >
                                  <div
                                    className={`flex border-r border-zinc-200/70 dark:border-white/[0.06] ${
                                      row.leftKind === 'removed'
                                        ? 'bg-red-500/10'
                                        : row.leftKind === 'modified'
                                          ? 'bg-amber-500/10'
                                          : ''
                                    }`}
                                  >
                                    <span className="w-8 shrink-0 px-1.5 text-right text-zinc-400 select-none">
                                      {row.leftLine ?? ''}
                                    </span>
                                    <pre className="flex-1 px-1.5 whitespace-pre-wrap break-all">
                                      {row.leftText}
                                    </pre>
                                  </div>
                                  <div
                                    className={`flex ${
                                      row.rightKind === 'added'
                                        ? 'bg-emerald-500/10'
                                        : row.rightKind === 'modified'
                                          ? 'bg-amber-500/10'
                                          : ''
                                    }`}
                                  >
                                    <span className="w-8 shrink-0 px-1.5 text-right text-zinc-400 select-none">
                                      {row.rightLine ?? ''}
                                    </span>
                                    <pre className="flex-1 px-1.5 whitespace-pre-wrap break-all">
                                      {row.rightText}
                                    </pre>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        ) : selectedPullAddedFile ? (
                          <div className="flex-1 overflow-auto p-3 font-mono text-[11px] text-zinc-700 dark:text-zinc-300">
                            {selectedPullAddedFile.isBinary ? (
                              <span className="text-zinc-500">
                                Binary asset ({selectedPullAddedFile.path}) will be added.
                              </span>
                            ) : (
                              <pre className="whitespace-pre-wrap break-words">
                                {selectedPullAddedFile.content.slice(0, 8000)}
                              </pre>
                            )}
                          </div>
                        ) : (
                          <div className="flex-1 flex items-center justify-center p-4 text-xs text-zinc-500 dark:text-zinc-400">
                            Select any file on the left to inspect incoming changes.
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  <div className="px-4 py-2.5 border-t border-zinc-200/80 dark:border-white/[0.08] bg-zinc-50/60 dark:bg-white/[0.02] flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="flex flex-wrap items-center gap-4">
                      <label className="inline-flex items-center gap-2 cursor-pointer text-zinc-700 dark:text-zinc-300">
                        <input
                          type="checkbox"
                          checked={createPullCheckpoint}
                          onChange={(e) => setCreatePullCheckpoint(e.target.checked)}
                          className="rounded border-zinc-300 dark:border-zinc-700"
                        />
                        <span>Save checkpoint before pulling</span>
                      </label>
                      {pullAnalysis.localOnly.length > 0 && (
                        <label className="inline-flex items-center gap-2 cursor-pointer text-zinc-600 dark:text-zinc-400">
                          <input
                            type="checkbox"
                            checked={removeRemoteDeleted}
                            onChange={(e) => setRemoveRemoteDeleted(e.target.checked)}
                            className="rounded border-zinc-300 dark:border-zinc-700"
                          />
                          <span>
                            Remove {pullAnalysis.localOnly.length} local-only file(s)
                          </span>
                        </label>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-zinc-200 dark:border-white/[0.12] p-6 text-center space-y-2">
                  <p className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Switch branches or pull remote commits cleanly
                  </p>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 max-w-md mx-auto leading-relaxed">
                    Choose a branch above and click <strong>Fetch Commits</strong> to preview incoming files and resolve conflicts side-by-side before merging into your workspace.
                  </p>
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-zinc-200/80 dark:border-white/[0.08] flex items-center justify-between gap-2 shrink-0">
              <button
                type="button"
                onClick={onClose}
                className="h-9 px-3.5 text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.06] rounded-lg transition-colors cursor-pointer"
              >
                Close
              </button>
              {pullPreview && (
                <button
                  type="button"
                  disabled={isCollabReadOnly}
                  onClick={handleConfirmPullMerge}
                  className="h-9 px-4 text-xs font-medium text-white bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-lg transition-colors cursor-pointer disabled:opacity-45"
                >
                  {isCollabReadOnly ? 'View-Only Access' : `Pull into Workspace (${pullPreview.branch})`}
                </button>
              )}
            </div>
          </div>
        ) : (
          /* ===================== PUSH CONFIGURATION FORM ===================== */
          <form onSubmit={onSubmitPush} className="flex flex-col min-h-0 flex-1">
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
                <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/70 text-xs text-red-700 dark:text-red-300 space-y-2.5">
                  <p className="leading-relaxed break-words">{syncError}</p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="submit"
                      disabled={syncingGitHub}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded-md border border-red-300 dark:border-red-800/80 bg-white/80 dark:bg-red-950/60 text-red-700 dark:text-red-200 hover:bg-red-100/70 dark:hover:bg-red-900/40 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3 h-3 ${syncingGitHub ? 'animate-spin' : ''}`} />
                      <span>Retry Push</span>
                    </button>
                    {syncWorkflowBlocked && onPushWithoutWorkflows && (
                      <button
                        type="button"
                        disabled={syncingGitHub}
                        onClick={onPushWithoutWorkflows}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded-md bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 hover:opacity-90 transition-opacity cursor-pointer disabled:opacity-50"
                      >
                        <span>Push without .github/workflows/</span>
                      </button>
                    )}
                    {/connect|401|account|token|permission|denied/i.test(syncError) && (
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
                </div>
              )}

              {/* Destination Repo */}
              <div className="space-y-3">
                {syncMode === 'new' ? (
                  <div className="space-y-3">
                    <div>
                      <label
                        htmlFor="ws-github-new-repo"
                        className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5"
                      >
                        Repository Name
                      </label>
                      <input
                        id="ws-github-new-repo"
                        type="text"
                        required
                        value={newRepoName}
                        onChange={(e) => setNewRepoName(e.target.value)}
                        placeholder="my-workspace-site"
                        className={`w-full h-9 px-3 text-xs font-mono border rounded-lg text-zinc-950 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-600 focus:outline-none transition-colors ${inputSurfaceClass}`}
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
                ) : (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="ws-github-repo-target"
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
                        <button
                          type="button"
                          disabled={refreshingRepos}
                          onClick={async () => {
                            setRefreshingRepos(true);
                            await onRefreshGitHubRepos().finally(() => setRefreshingRepos(false));
                          }}
                          className="inline-flex items-center gap-1 font-medium text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white cursor-pointer transition-colors disabled:opacity-50"
                        >
                          <RefreshCw
                            className={`w-3 h-3 ${refreshingRepos ? 'animate-spin' : ''}`}
                          />
                          <span>Refresh</span>
                        </button>
                      </div>
                    </div>

                    {githubRepos.length > 0 && !customRepoInputMode ? (
                      <div className="relative">
                        <select
                          id="ws-github-repo-target"
                          value={selectedRepo}
                          onChange={(e) => {
                            setSelectedRepo(e.target.value);
                            const matched = githubRepos.find((r) => r.fullName === e.target.value);
                            if (matched?.defaultBranch) setSyncBranch(matched.defaultBranch);
                          }}
                          className={`w-full h-9 pl-3 pr-8 text-xs font-mono appearance-none border rounded-lg text-zinc-950 dark:text-zinc-100 focus:outline-none transition-colors cursor-pointer ${inputSurfaceClass}`}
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
                        id="ws-github-repo-target"
                        type="text"
                        required
                        value={selectedRepo}
                        onChange={(e) => setSelectedRepo(e.target.value)}
                        placeholder="owner/repository"
                        className={`w-full h-9 px-3 text-xs font-mono border rounded-lg text-zinc-950 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-600 focus:outline-none transition-colors ${inputSurfaceClass}`}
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
                )}

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label
                        htmlFor="ws-github-branch"
                        className="text-xs font-medium text-zinc-700 dark:text-zinc-300"
                      >
                        Branch
                      </label>
                      {syncMode === 'existing' && selectedRepo.includes('/') && (
                        <button
                          type="button"
                          onClick={() => setActiveTab('pull')}
                          className="text-[10.5px] font-medium text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white cursor-pointer inline-flex items-center gap-0.5"
                        >
                          <Plus className="w-2.5 h-2.5" />
                          <span>Manage</span>
                        </button>
                      )}
                    </div>
                    {syncMode === 'existing' && branches.length > 0 ? (
                      <div className="relative">
                        <GitBranch className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <select
                          id="ws-github-branch"
                          value={syncBranch}
                          onChange={(e) => setSyncBranch(e.target.value)}
                          className={`w-full h-9 pl-8 pr-7 text-xs font-mono appearance-none border rounded-lg text-zinc-950 dark:text-zinc-100 focus:outline-none cursor-pointer ${inputSurfaceClass}`}
                        >
                          {!branches.some((b) => b.name === syncBranch) && syncBranch && (
                            <option value={syncBranch}>{syncBranch}</option>
                          )}
                          {branches.map((b) => (
                            <option key={b.name} value={b.name}>
                              {b.name}
                            </option>
                          ))}
                        </select>
                        <ChevronDown className="w-3.5 h-3.5 text-zinc-400 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                      </div>
                    ) : (
                      <div className="relative">
                        <GitBranch className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          id="ws-github-branch"
                          type="text"
                          value={syncBranch}
                          onChange={(e) => setSyncBranch(e.target.value)}
                          placeholder={loadingBranches ? 'Loading branches...' : 'main'}
                          className={`w-full h-9 pl-8 pr-3 text-xs font-mono border rounded-lg text-zinc-950 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-600 focus:outline-none transition-colors ${inputSurfaceClass}`}
                        />
                      </div>
                    )}
                  </div>
                  <div>
                    <label
                      htmlFor="ws-github-folder"
                      className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5"
                    >
                      Subfolder <span className="text-zinc-400 font-normal">(optional)</span>
                    </label>
                    <input
                      id="ws-github-folder"
                      type="text"
                      value={syncFolder}
                      onChange={(e) => setSyncFolder(e.target.value)}
                      placeholder="Root (/)"
                      className={`w-full h-9 px-3 text-xs border rounded-lg text-zinc-950 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none transition-colors ${inputSurfaceClass}`}
                    />
                  </div>
                </div>
              </div>

              {/* Commit Details & Pages */}
              <div className="pt-3.5 border-t border-zinc-200/80 dark:border-white/[0.08] space-y-3">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label
                      htmlFor="ws-github-commit-message"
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
                      id="ws-github-commit-message"
                      type="text"
                      value={commitMessage}
                      onChange={(e) => setCommitMessage(e.target.value)}
                      maxLength={140}
                      placeholder={
                        syncMode === 'new'
                          ? `Default: Initial commit: ${siteTitle.trim() || 'Workspace Site'}`
                          : `Default: Push ${siteTitle.trim() || 'site'} from Lostatom`
                      }
                      className={`w-full h-9 pl-3 pr-8 text-xs border rounded-lg text-zinc-950 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none transition-colors ${inputSurfaceClass}`}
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
                      className={`mt-2 w-full px-3 py-2 text-xs border rounded-lg text-zinc-950 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none transition-colors resize-none ${inputSurfaceClass}`}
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
            <div className="px-5 py-3.5 border-t border-zinc-200/80 dark:border-white/[0.08] flex items-center justify-between gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setActiveTab('diff')}
                className="h-9 px-3 text-xs font-medium text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-white/[0.12] hover:bg-zinc-100 dark:hover:bg-white/[0.06] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                Review Diff
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="h-9 px-3.5 text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.06] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={syncingGitHub}
                  className="h-9 inline-flex items-center justify-center gap-2 px-4 text-xs font-medium text-white bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
                >
                  {syncingGitHub ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <GitHubLogo className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {syncingGitHub
                      ? 'Pushing...'
                      : syncMode === 'new'
                        ? 'Create Repo & Push'
                        : 'Push to GitHub'}
                  </span>
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
