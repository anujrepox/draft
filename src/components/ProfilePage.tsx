import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowUpRight,
  BookMarked,
  Building2,
  Check,
  Code2,
  Copy,
  Download,
  ExternalLink,
  FolderOpen,
  Globe,
  Heart,
  KeyRound,
  Layers,
  Lock,
  LogOut,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Smile,
  SquareCode,
  Star,
  User as UserIcon,
  Users,
  X,
} from 'lucide-react';
import { User } from 'firebase/auth';
import {
  CommunityPostRecord,
  DeployStatusResponse,
  GitHubRepoItem,
  GitHubStatus,
  ProjectItem,
  PurchaseRecord,
  WorkspaceCollabRef,
} from '../types';
import {
  PROFILE_STATUS_EVENT,
  ProfileSection,
  ProfileStatusData,
  readProfileBio,
  readProfileStatus,
  writeProfileBio,
  writeProfileStatus,
} from '../utils/profileStatus';
import {
  CloudSavedWorkspaceProjectMeta,
  loadUserSavedProjectFilesFromCloud,
  subscribeToUserSavedProjects,
} from '../utils/workspaceCloudStorage';
import { subscribeToUserCollabRefs } from '../utils/workspaceCollab';
import { importFromGitHubRepo } from '../utils/githubApi';
import {
  derivePrimaryCodeFromFiles,
  downloadCleanWorkspaceZip,
  downloadProjectZip,
  formatPrice,
  slugify,
} from '../utils/zipDownload';
import { SavedWorkHistoryItem, readSavedWorkHistory } from './LibraryDrawer';
import { GitHubLogo, ProviderLogo } from './ProviderLogos';
import { EmailVerifyCard } from './EmailVerifyCard';

interface ProfilePageProps {
  user: User | null;
  isAdmin: boolean;
  activeSection: ProfileSection;
  onSelectSection: (section: ProfileSection) => void;
  darkSurface?: 'default' | 'black';
  githubStatus: GitHubStatus | null;
  githubRepos: GitHubRepoItem[];
  deployStatus: DeployStatusResponse | null;
  myUploadedProjects: ProjectItem[];
  myContributions: CommunityPostRecord[];
  communityPosts: CommunityPostRecord[];
  likedPostIds: Set<string>;
  purchases: PurchaseRecord[];
  allProjects: ProjectItem[];
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onConnectGitHub: () => Promise<void>;
  onDisconnectGitHub: () => Promise<void>;
  onRefreshGitHubRepos: () => Promise<void>;
  onOpenProject: (project: ProjectItem) => void;
  onOpenInWorkspace: (project: ProjectItem) => void;
  onOpenSavedWork: (entry: SavedWorkHistoryItem) => void;
  onOpenCollabWorkspace: (workspaceId: string) => void;
  onOpenPublish: () => void;
  onOpenCommunity: () => void;
  onOpenCatalog: () => void;
  onToggleLike: (post: CommunityPostRecord) => Promise<void>;
  onNotify: (msg: string) => void;
}

const STATUS_PRESETS: Array<{ emoji: string; text: string }> = [
  { emoji: '💭', text: 'Focusing' },
  { emoji: '🚀', text: 'Shipping templates' },
  { emoji: '🛠️', text: 'Building in Workspace' },
  { emoji: '✨', text: 'Open to collaborate' },
  { emoji: '☕', text: 'Away for coffee' },
];

function formatShortDate(ms: number | string | undefined): string {
  if (!ms) return 'Recent';
  const date = typeof ms === 'number' ? new Date(ms) : new Date(ms);
  if (Number.isNaN(date.getTime())) return 'Recent';
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function deriveHandle(user: User | null, githubStatus: GitHubStatus | null): string {
  if (githubStatus?.connected && githubStatus.user?.login) {
    return githubStatus.user.login;
  }
  if (user?.email) {
    return user.email.split('@')[0];
  }
  if (user?.displayName) {
    return user.displayName.toLowerCase().replace(/[^a-z0-9]+/g, '') || 'creator';
  }
  return 'creator';
}

export const ProfilePage: React.FC<ProfilePageProps> = ({
  user,
  isAdmin,
  activeSection,
  onSelectSection,
  darkSurface = 'default',
  githubStatus,
  githubRepos,
  deployStatus,
  myUploadedProjects,
  myContributions,
  communityPosts,
  likedPostIds,
  purchases,
  allProjects,
  onSignIn,
  onSignOut,
  onConnectGitHub,
  onDisconnectGitHub,
  onRefreshGitHubRepos,
  onOpenProject,
  onOpenInWorkspace,
  onOpenSavedWork,
  onOpenCollabWorkspace,
  onOpenPublish,
  onOpenCommunity,
  onOpenCatalog,
  onToggleLike,
  onNotify,
}) => {
  const [profileStatus, setProfileStatus] = useState<ProfileStatusData>(() =>
    readProfileStatus(user?.uid),
  );
  const [statusModalOpen, setStatusModalOpen] = useState(false);
  const [statusEmojiDraft, setStatusEmojiDraft] = useState('💭');
  const [statusTextDraft, setStatusTextDraft] = useState('');

  const [bio, setBio] = useState(() => readProfileBio(user?.uid));
  const [editingBio, setEditingBio] = useState(false);
  const [bioDraft, setBioDraft] = useState('');

  const [accountSwitchOpen, setAccountSwitchOpen] = useState(false);
  const [repoSearch, setRepoSearch] = useState('');
  const [repoSubTab, setRepoSubTab] = useState<'all' | 'workspaces' | 'github'>('all');
  const [importingRepo, setImportingRepo] = useState<string | null>(null);
  const [loadingCloudId, setLoadingCloudId] = useState<string | null>(null);
  const [refreshingGitHub, setRefreshingGitHub] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [cloudSavedProjects, setCloudSavedProjects] = useState<CloudSavedWorkspaceProjectMeta[]>(
    [],
  );
  const [collabRefs, setCollabRefs] = useState<WorkspaceCollabRef[]>([]);
  const [localWorkHistory, setLocalWorkHistory] = useState<SavedWorkHistoryItem[]>(() =>
    readSavedWorkHistory(),
  );

  useEffect(() => {
    setProfileStatus(readProfileStatus(user?.uid));
    setBio(readProfileBio(user?.uid));
    setLocalWorkHistory(readSavedWorkHistory());
  }, [user?.uid]);

  useEffect(() => {
    const handleStatusSync = (ev: Event) => {
      const custom = ev as CustomEvent<{ uid?: string; status?: ProfileStatusData }>;
      if (!user?.uid || custom.detail?.uid !== user.uid) return;
      if (custom.detail?.status) {
        setProfileStatus(custom.detail.status);
      } else {
        setProfileStatus(readProfileStatus(user.uid));
      }
    };
    window.addEventListener(PROFILE_STATUS_EVENT, handleStatusSync);
    return () => window.removeEventListener(PROFILE_STATUS_EVENT, handleStatusSync);
  }, [user?.uid]);

  useEffect(() => {
    if (!user || !user.emailVerified) {
      setCloudSavedProjects([]);
      setCollabRefs([]);
      return;
    }
    const unsubSaved = subscribeToUserSavedProjects(user.uid, setCloudSavedProjects);
    const unsubCollab = subscribeToUserCollabRefs(user.uid, setCollabRefs);
    return () => {
      unsubSaved();
      unsubCollab();
    };
  }, [user]);

  const handle = useMemo(() => deriveHandle(user, githubStatus), [user, githubStatus]);
  const displayName = user?.displayName || githubStatus?.user?.name || 'LostAtom Creator';
  const avatarUrl = user?.photoURL || githubStatus?.user?.avatarUrl || '';

  const localSavedRepos = useMemo(
    () => localWorkHistory.filter((item) => item.kind === 'saved'),
    [localWorkHistory],
  );
  const localGistWork = useMemo(
    () => localWorkHistory.filter((item) => item.kind === 'snapshot' || item.kind === 'draft'),
    [localWorkHistory],
  );
  const snippetPosts = useMemo(
    () => myContributions.filter((post) => post.codeSnippet.trim().length > 0),
    [myContributions],
  );
  const starredPosts = useMemo(
    () => communityPosts.filter((post) => likedPostIds.has(post.id)),
    [communityPosts, likedPostIds],
  );

  const cloudOnlyWorkspaces = useMemo(() => {
    const localStorageIds = new Set(localSavedRepos.map((l) => l.storageId));
    return cloudSavedProjects.filter((c) => !localStorageIds.has(c.id));
  }, [cloudSavedProjects, localSavedRepos]);

  const totalReposCount =
    localSavedRepos.length +
    cloudOnlyWorkspaces.length +
    (githubStatus?.connected ? githubRepos.length : 0);
  const totalStarsCount = starredPosts.length + purchases.length;
  const totalGistsCount = localGistWork.length + snippetPosts.length;
  const totalOrgsCount = collabRefs.length;

  const connectedDeployCount = useMemo(() => {
    if (!deployStatus) return 0;
    return [
      deployStatus.vercel.connected,
      deployStatus.netlify.connected,
      deployStatus.cloudflare.connected,
      deployStatus.firebase.connected,
      deployStatus.hostinger.connected,
    ].filter(Boolean).length;
  }, [deployStatus]);

  const totalPublishedViews = useMemo(
    () => myUploadedProjects.reduce((sum, p) => sum + (p.viewsCount || 0), 0),
    [myUploadedProjects],
  );
  const totalPublishedDownloads = useMemo(
    () => myUploadedProjects.reduce((sum, p) => sum + (p.downloadsCount || 0), 0),
    [myUploadedProjects],
  );

  const copyValue = async (id: string, text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
      onNotify(`${label} copied.`);
    } catch {
      onNotify('Clipboard copy blocked by browser.');
    }
  };

  const handleOpenCloudSavedWorkspace = async (meta: CloudSavedWorkspaceProjectMeta) => {
    if (!user) return;
    setLoadingCloudId(meta.id);
    try {
      const files = await loadUserSavedProjectFilesFromCloud({
        userId: user.uid,
        projectId: meta.id,
      });
      if (!files.length) {
        onNotify('No files found in that saved workspace.');
        return;
      }
      const primary = derivePrimaryCodeFromFiles(files);
      onOpenInWorkspace({
        id: `cloud-${meta.id}`,
        title: meta.siteTitle || 'Saved Workspace',
        slug: slugify(meta.siteTitle || 'saved-workspace'),
        summary: meta.description || meta.sourceOrigin || 'Cloud workspace',
        category: 'Landing Page',
        priceCents: 0,
        stackLabel: 'HTML · CSS · JS',
        coverImage: '',
        htmlCode: primary.htmlCode,
        cssCode: primary.cssCode,
        jsCode: primary.jsCode,
        ownerId: user.uid,
        authorName: displayName,
        licenseType: 'Personal Use',
        createdAtMs: meta.updatedAtMs,
        updatedAtMs: meta.updatedAtMs,
        isSyncedToCloud: false,
        files,
      });
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to load cloud workspace.');
    } finally {
      setLoadingCloudId(null);
    }
  };

  const handleImportGitHubToWorkspace = async (repo: GitHubRepoItem) => {
    setImportingRepo(repo.fullName);
    try {
      const imported = await importFromGitHubRepo(repo.fullName);
      onOpenInWorkspace({
        id: `gh-${repo.id}`,
        title: imported.repoName || repo.name,
        slug: slugify(repo.name),
        summary: imported.description || repo.description || `Imported from ${repo.fullName}`,
        category: 'Landing Page',
        priceCents: 0,
        stackLabel: 'GitHub Import',
        coverImage: '',
        htmlCode: imported.htmlCode || '',
        cssCode: imported.cssCode || '',
        jsCode: imported.jsCode || '',
        ownerId: user?.uid || 'github',
        authorName: githubStatus?.user?.login || displayName,
        licenseType: 'Personal Use',
        createdAtMs: Date.now(),
        updatedAtMs: Date.now(),
        isSyncedToCloud: false,
        files: imported.files,
      });
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to import repository.');
    } finally {
      setImportingRepo(null);
    }
  };

  const handleRefreshGitHub = async () => {
    setRefreshingGitHub(true);
    try {
      await onRefreshGitHubRepos();
      onNotify('GitHub repositories refreshed.');
    } finally {
      setRefreshingGitHub(false);
    }
  };

  const handleOpenStatusEditor = () => {
    setStatusEmojiDraft(profileStatus.emoji || '💭');
    setStatusTextDraft(profileStatus.text || '');
    setStatusModalOpen((prev) => !prev);
  };

  const handleSaveStatus = (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    writeProfileStatus(user.uid, {
      emoji: statusEmojiDraft,
      text: statusTextDraft,
    });
    setStatusModalOpen(false);
    onNotify(statusTextDraft.trim() ? 'Profile status updated.' : 'Profile status cleared.');
  };

  const handleClearStatus = () => {
    if (!user) return;
    writeProfileStatus(user.uid, { emoji: '', text: '' });
    setStatusTextDraft('');
    setStatusModalOpen(false);
    onNotify('Profile status cleared.');
  };

  const surfaceShell =
    darkSurface === 'black'
      ? 'bg-white dark:bg-[#060709] border-zinc-200/90 dark:border-white/[0.1]'
      : 'bg-white dark:bg-[#0d1117] border-zinc-200/90 dark:border-[#30363d]';

  const surfaceSubtle =
    darkSurface === 'black'
      ? 'bg-zinc-50 dark:bg-black border-zinc-200/80 dark:border-white/[0.08]'
      : 'bg-zinc-50/80 dark:bg-[#010409] border-zinc-200/80 dark:border-[#21262d]';

  const dividerClass =
    darkSurface === 'black'
      ? 'border-zinc-200/80 dark:border-white/[0.08]'
      : 'border-zinc-200/80 dark:border-[#21262d]';

  if (!user) {
    return (
      <section className="max-w-3xl mx-auto px-6 py-16">
        <div className={`border rounded-xl p-8 text-center ${surfaceShell}`}>
          <div className="w-12 h-12 rounded-full bg-zinc-100 dark:bg-white/[0.06] border border-zinc-200 dark:border-white/[0.1] flex items-center justify-center mx-auto mb-4">
            <UserIcon className="w-5 h-5 text-zinc-600 dark:text-zinc-300" />
          </div>
          <h1 className="font-display text-xl sm:text-2xl font-semibold text-zinc-950 dark:text-zinc-50">
            Sign in to view your Profile
          </h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-2 max-w-md mx-auto leading-relaxed">
            Access your saved workspaces, connected GitHub repositories, starred templates, snapshots, and collaborative rooms in one place.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onSignIn}
              className="h-10 px-5 inline-flex items-center gap-2 text-xs font-semibold text-white bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-lg transition-colors cursor-pointer"
            >
              <span>Sign in with Google</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onOpenCatalog}
              className="h-10 px-5 inline-flex items-center gap-2 text-xs font-medium text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-white/[0.12] hover:bg-zinc-100 dark:hover:bg-white/[0.06] rounded-lg transition-colors cursor-pointer"
            >
              <span>Browse Templates</span>
            </button>
          </div>
        </div>
      </section>
    );
  }

  const navItems: Array<{
    id: ProfileSection;
    label: string;
    icon: React.FC<{ className?: string }>;
    count?: number;
  }> = [
    { id: 'profile', label: 'Profile', icon: UserIcon },
    { id: 'repositories', label: 'Repositories', icon: BookMarked, count: totalReposCount },
    { id: 'stars', label: 'Stars', icon: Star, count: totalStarsCount },
    { id: 'gists', label: 'Gists', icon: SquareCode, count: totalGistsCount },
    { id: 'organizations', label: 'Organizations', icon: Building2, count: totalOrgsCount },
    {
      id: 'enterprises',
      label: 'Enterprises',
      icon: Globe,
      count: connectedDeployCount > 0 ? connectedDeployCount : undefined,
    },
    {
      id: 'sponsors',
      label: 'Sponsors',
      icon: Heart,
      count: myUploadedProjects.length > 0 ? myUploadedProjects.length : undefined,
    },
  ];

  const filteredLocalRepos = localSavedRepos.filter((item) => {
    const q = repoSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      item.title.toLowerCase().includes(q) ||
      item.sourceLabel.toLowerCase().includes(q)
    );
  });

  const filteredCloudRepos = cloudOnlyWorkspaces.filter((item) => {
    const q = repoSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      item.siteTitle.toLowerCase().includes(q) ||
      (item.description || '').toLowerCase().includes(q) ||
      item.sourceOrigin.toLowerCase().includes(q)
    );
  });

  const filteredGitHubRepos = githubRepos.filter((repo) => {
    const q = repoSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      repo.name.toLowerCase().includes(q) ||
      repo.fullName.toLowerCase().includes(q) ||
      (repo.description || '').toLowerCase().includes(q)
    );
  });

  return (
    <section className="max-w-6xl mx-auto px-5 sm:px-6 py-8 sm:py-10">
      <div className="flex flex-col lg:flex-row items-start gap-6">
        {/* Left Navigation Sidebar — GitHub Drawer / Rail Style */}
        <aside
          aria-label="Profile navigation"
          className={`w-full lg:w-[272px] shrink-0 border rounded-xl overflow-hidden ${surfaceShell}`}
        >
          {/* Identity Header */}
          <div className="px-4 pt-4 pb-3 flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-3 min-w-0">
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt={displayName}
                  referrerPolicy="no-referrer"
                  className="w-9 h-9 rounded-full object-cover border border-zinc-200 dark:border-white/[0.15] shrink-0"
                />
              ) : (
                <span className="w-9 h-9 rounded-full bg-zinc-950 dark:bg-zinc-100 text-white dark:text-zinc-950 text-sm font-semibold flex items-center justify-center shrink-0">
                  {displayName.charAt(0).toUpperCase()}
                </span>
              )}
              <div className="min-w-0">
                <div className="text-[13.5px] font-semibold text-zinc-950 dark:text-[#f0f6fc] truncate leading-tight">
                  {handle}
                </div>
                <div className="text-[12.5px] text-zinc-500 dark:text-[#8b949e] truncate leading-tight mt-0.5">
                  {displayName}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setAccountSwitchOpen((v) => !v)}
              title="Linked accounts & GitHub connection"
              aria-label="Manage linked accounts"
              aria-expanded={accountSwitchOpen}
              className="w-7 h-7 inline-flex items-center justify-center rounded-md text-zinc-500 dark:text-[#8b949e] hover:text-zinc-950 dark:hover:text-[#f0f6fc] hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors shrink-0 cursor-pointer"
            >
              <ArrowLeftRight className="w-4 h-4" />
            </button>
          </div>

          {/* Account Switch / Linked Accounts Inline Drawer */}
          {accountSwitchOpen && (
            <div className={`mx-3 mb-3 p-3 rounded-lg border text-xs space-y-2.5 ${surfaceSubtle}`}>
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-zinc-700 dark:text-zinc-300">
                  Linked Accounts
                </span>
                <button
                  type="button"
                  onClick={() => setAccountSwitchOpen(false)}
                  aria-label="Close linked accounts"
                  className="text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="flex items-center justify-between gap-2 py-1">
                <div className="min-w-0">
                  <div className="font-medium text-zinc-900 dark:text-zinc-100 truncate">
                    Google Auth
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                    {user.email || 'Signed in'}
                  </div>
                </div>
                <span className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400 shrink-0">
                  Active
                </span>
              </div>
              <div className={`pt-2 border-t flex items-center justify-between gap-2 ${dividerClass}`}>
                <div className="flex items-center gap-2 min-w-0">
                  <GitHubLogo className="w-3.5 h-3.5 text-zinc-700 dark:text-zinc-300 shrink-0" />
                  <div className="min-w-0">
                    <div className="font-medium text-zinc-900 dark:text-zinc-100 truncate">
                      {githubStatus?.connected && githubStatus.user
                        ? `@${githubStatus.user.login}`
                        : 'GitHub'}
                    </div>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                      {githubStatus?.connected ? 'Connected' : 'Not linked'}
                    </div>
                  </div>
                </div>
                {githubStatus?.connected ? (
                  <button
                    type="button"
                    onClick={onDisconnectGitHub}
                    className="px-2 py-1 text-[11px] font-medium text-zinc-600 dark:text-zinc-300 hover:text-red-600 dark:hover:text-red-400 border border-zinc-200 dark:border-white/[0.12] rounded-md cursor-pointer shrink-0"
                  >
                    Disconnect
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onConnectGitHub}
                    className="px-2 py-1 text-[11px] font-medium text-white bg-zinc-950 dark:bg-white dark:text-zinc-950 rounded-md cursor-pointer shrink-0"
                  >
                    Connect
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Set Status Row */}
          <div className="px-2 pb-2">
            <button
              type="button"
              onClick={handleOpenStatusEditor}
              className="w-full px-2.5 py-2 rounded-md text-left text-[13px] text-zinc-700 dark:text-[#e6edf3] hover:bg-zinc-100 dark:hover:bg-white/[0.06] flex items-center gap-2.5 transition-colors cursor-pointer"
            >
              {profileStatus.emoji ? (
                <span className="w-4 text-center text-sm leading-none shrink-0">
                  {profileStatus.emoji}
                </span>
              ) : (
                <Smile className="w-4 h-4 text-zinc-500 dark:text-[#8b949e] shrink-0" />
              )}
              <span className="truncate flex-1">
                {profileStatus.text || 'Set status'}
              </span>
            </button>

            {statusModalOpen && (
              <form
                onSubmit={handleSaveStatus}
                className={`mt-1.5 mx-1 p-2.5 rounded-lg border space-y-2.5 ${surfaceSubtle}`}
              >
                <div className="flex items-center gap-1 flex-wrap">
                  {STATUS_PRESETS.map((preset) => (
                    <button
                      key={preset.text}
                      type="button"
                      onClick={() => {
                        setStatusEmojiDraft(preset.emoji);
                        setStatusTextDraft(preset.text);
                      }}
                      title={preset.text}
                      className={`px-1.5 py-1 text-xs rounded-md border transition-colors cursor-pointer ${
                        statusTextDraft === preset.text
                          ? 'border-blue-500/60 bg-blue-500/10 text-zinc-950 dark:text-white'
                          : 'border-zinc-200 dark:border-white/[0.08] text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/60 dark:hover:bg-white/[0.06]'
                      }`}
                    >
                      {preset.emoji}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={statusEmojiDraft}
                    onChange={(e) => setStatusEmojiDraft(e.target.value.slice(0, 4))}
                    aria-label="Status emoji"
                    className="w-9 h-8 text-center text-sm bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-white/[0.12] rounded-md focus:outline-none focus:border-blue-500"
                  />
                  <input
                    type="text"
                    value={statusTextDraft}
                    onChange={(e) => setStatusTextDraft(e.target.value.slice(0, 60))}
                    placeholder="What's happening?"
                    aria-label="Status text"
                    autoFocus
                    className="flex-1 min-w-0 h-8 px-2.5 text-xs bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-white/[0.12] rounded-md text-zinc-950 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div className="flex items-center justify-between gap-2">
                  {(profileStatus.text || profileStatus.emoji) ? (
                    <button
                      type="button"
                      onClick={handleClearStatus}
                      className="text-[11px] font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200 cursor-pointer"
                    >
                      Clear status
                    </button>
                  ) : (
                    <span />
                  )}
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setStatusModalOpen(false)}
                      className="px-2 py-1 text-[11px] font-medium text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="px-2.5 py-1 text-[11px] font-semibold text-white bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 rounded-md cursor-pointer"
                    >
                      Save
                    </button>
                  </div>
                </div>
              </form>
            )}
          </div>

          <div className={`border-t ${dividerClass}`} />

          {/* Exact Primary Sidebar Nav List */}
          <nav aria-label="Profile sections" className="p-2 space-y-0.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectSection(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`relative w-full px-2.5 py-2 rounded-md text-left text-[13.5px] flex items-center justify-between gap-2.5 transition-colors cursor-pointer whitespace-nowrap ${
                    isActive
                      ? 'bg-zinc-100 dark:bg-white/[0.08] text-zinc-950 dark:text-[#f0f6fc] font-medium'
                      : 'text-zinc-700 dark:text-[#e6edf3] hover:bg-zinc-100/80 dark:hover:bg-white/[0.05] font-normal'
                  }`}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    {isActive && (
                      <span
                        aria-hidden="true"
                        className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r bg-blue-600 dark:bg-blue-400"
                      />
                    )}
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        isActive
                          ? 'text-zinc-950 dark:text-[#f0f6fc]'
                          : 'text-zinc-500 dark:text-[#8b949e]'
                      }`}
                    />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {typeof item.count === 'number' && (
                    <span className="text-[11px] font-mono tabular-nums text-zinc-500 dark:text-[#8b949e] shrink-0">
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className={`border-t ${dividerClass}`} />

          {/* Workspace Shortcut & Sign Out */}
          <div className="p-2 space-y-0.5">
            <button
              type="button"
              onClick={onOpenPublish}
              className="w-full px-2.5 py-2 rounded-md text-left text-[13px] text-zinc-700 dark:text-[#e6edf3] hover:bg-zinc-100/80 dark:hover:bg-white/[0.05] flex items-center gap-3 transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4 text-zinc-500 dark:text-[#8b949e] shrink-0" />
              <span>Publish template</span>
            </button>
            <button
              type="button"
              onClick={onSignOut}
              className="w-full px-2.5 py-2 rounded-md text-left text-[13px] text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/35 flex items-center gap-3 transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4 shrink-0" />
              <span>Sign out</span>
            </button>
          </div>
        </aside>

        {/* Right Main Content Viewport */}
        <div className="flex-1 min-w-0 w-full space-y-6">
          {/* PROFILE OVERVIEW */}
          {activeSection === 'profile' && (
            <>
              <div className={`border rounded-xl p-6 ${surfaceShell}`}>
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-5">
                  <div className="flex items-start gap-4 min-w-0">
                    {avatarUrl ? (
                      <img
                        src={avatarUrl}
                        alt={displayName}
                        referrerPolicy="no-referrer"
                        className="w-16 h-16 rounded-full object-cover border border-zinc-200 dark:border-white/[0.15] shrink-0"
                      />
                    ) : (
                      <span className="w-16 h-16 rounded-full bg-zinc-950 dark:bg-zinc-100 text-white dark:text-zinc-950 text-xl font-semibold flex items-center justify-center shrink-0">
                        {displayName.charAt(0).toUpperCase()}
                      </span>
                    )}

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <h1 className="font-display text-xl sm:text-2xl font-semibold text-zinc-950 dark:text-[#f0f6fc] truncate">
                          {displayName}
                        </h1>
                        <span className="text-[11px] font-mono px-2 py-0.5 rounded-md border border-zinc-200 dark:border-white/[0.12] text-zinc-600 dark:text-zinc-300">
                          {isAdmin ? 'Studio Owner' : 'Creator'}
                        </span>
                      </div>
                      <div className="text-sm font-mono text-zinc-500 dark:text-[#8b949e] mt-0.5">
                        @{handle}
                        {user.email ? ` · ${user.email}` : ''}
                      </div>

                      {(profileStatus.emoji || profileStatus.text) && (
                        <div className="mt-2.5 inline-flex items-center gap-2 px-2.5 py-1 rounded-md border border-zinc-200 dark:border-white/[0.1] text-xs text-zinc-700 dark:text-zinc-200">
                          {profileStatus.emoji && <span>{profileStatus.emoji}</span>}
                          <span>{profileStatus.text}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setBioDraft(bio);
                        setEditingBio((v) => !v);
                      }}
                      className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-white/[0.12] hover:bg-zinc-100 dark:hover:bg-white/[0.06] rounded-lg transition-colors cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>{bio ? 'Edit bio' : 'Add bio'}</span>
                    </button>
                    {githubStatus?.connected && githubStatus.user?.profileUrl ? (
                      <a
                        href={githubStatus.user.profileUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-medium text-white bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-lg transition-colors"
                      >
                        <GitHubLogo className="w-3.5 h-3.5" />
                        <span>GitHub</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    ) : (
                      <button
                        type="button"
                        onClick={onConnectGitHub}
                        className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-medium text-white bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-lg transition-colors cursor-pointer"
                      >
                        <GitHubLogo className="w-3.5 h-3.5" />
                        <span>Connect GitHub</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Editable Bio */}
                {editingBio ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      writeProfileBio(user.uid, bioDraft);
                      setBio(bioDraft.trim());
                      setEditingBio(false);
                      onNotify('Profile bio saved.');
                    }}
                    className="mt-4 pt-4 border-t border-zinc-200/80 dark:border-white/[0.08] space-y-2.5"
                  >
                    <textarea
                      rows={2}
                      value={bioDraft}
                      onChange={(e) => setBioDraft(e.target.value.slice(0, 220))}
                      placeholder="Write a short bio about what you build..."
                      className={`w-full px-3 py-2 text-sm border rounded-lg text-zinc-950 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-blue-500 ${surfaceSubtle}`}
                    />
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingBio(false)}
                        className="h-8 px-3 text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200 cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="h-8 px-3.5 text-xs font-semibold text-white bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 rounded-md cursor-pointer"
                      >
                        Save bio
                      </button>
                    </div>
                  </form>
                ) : bio ? (
                  <p className="mt-4 pt-4 border-t border-zinc-200/80 dark:border-white/[0.08] text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed">
                    {bio}
                  </p>
                ) : null}

                {/* 4-Metric Summary Strip */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-5 pt-5 border-t border-zinc-200/80 dark:border-white/[0.08]">
                  <button
                    type="button"
                    onClick={() => onSelectSection('repositories')}
                    className={`p-3 rounded-lg border text-left hover:border-zinc-400 dark:hover:border-white/[0.22] transition-colors cursor-pointer ${surfaceSubtle}`}
                  >
                    <div className="text-[11px] font-medium text-zinc-500 dark:text-[#8b949e]">
                      Repositories
                    </div>
                    <div className="text-xl font-semibold font-mono tabular-nums text-zinc-950 dark:text-[#f0f6fc] mt-1">
                      {totalReposCount}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectSection('sponsors')}
                    className={`p-3 rounded-lg border text-left hover:border-zinc-400 dark:hover:border-white/[0.22] transition-colors cursor-pointer ${surfaceSubtle}`}
                  >
                    <div className="text-[11px] font-medium text-zinc-500 dark:text-[#8b949e]">
                      Published
                    </div>
                    <div className="text-xl font-semibold font-mono tabular-nums text-zinc-950 dark:text-[#f0f6fc] mt-1">
                      {myUploadedProjects.length}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectSection('stars')}
                    className={`p-3 rounded-lg border text-left hover:border-zinc-400 dark:hover:border-white/[0.22] transition-colors cursor-pointer ${surfaceSubtle}`}
                  >
                    <div className="text-[11px] font-medium text-zinc-500 dark:text-[#8b949e]">
                      Starred &amp; Owned
                    </div>
                    <div className="text-xl font-semibold font-mono tabular-nums text-zinc-950 dark:text-[#f0f6fc] mt-1">
                      {totalStarsCount}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectSection('organizations')}
                    className={`p-3 rounded-lg border text-left hover:border-zinc-400 dark:hover:border-white/[0.22] transition-colors cursor-pointer ${surfaceSubtle}`}
                  >
                    <div className="text-[11px] font-medium text-zinc-500 dark:text-[#8b949e]">
                      Collaborations
                    </div>
                    <div className="text-xl font-semibold font-mono tabular-nums text-zinc-950 dark:text-[#f0f6fc] mt-1">
                      {totalOrgsCount}
                    </div>
                  </button>
                </div>
              </div>

              <EmailVerifyCard
                defaultEmail={user.email}
                surfaceShell={surfaceShell}
                surfaceSubtle={surfaceSubtle}
                onNotify={onNotify}
              />

              {/* Recent Repositories / Workspaces Preview */}
              <div className={`border rounded-xl p-6 ${surfaceShell}`}>
                <div className="flex items-center justify-between gap-3 mb-4">
                  <div>
                    <h2 className="text-sm font-semibold text-zinc-950 dark:text-[#f0f6fc]">
                      Recent Workspaces &amp; Templates
                    </h2>
                    <p className="text-xs text-zinc-500 dark:text-[#8b949e] mt-0.5">
                      Jump back into your saved projects or published builds.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSelectSection('repositories')}
                    className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer shrink-0"
                  >
                    View all
                  </button>
                </div>

                {localSavedRepos.length === 0 &&
                cloudOnlyWorkspaces.length === 0 &&
                myUploadedProjects.length === 0 ? (
                  <div className={`p-6 rounded-lg border text-center ${surfaceSubtle}`}>
                    <p className="text-xs text-zinc-600 dark:text-zinc-400 mb-3">
                      You have no saved workspaces or published templates yet.
                    </p>
                    <button
                      type="button"
                      onClick={onOpenPublish}
                      className="h-8 px-3.5 inline-flex items-center gap-1.5 text-xs font-medium text-white bg-zinc-950 dark:bg-white dark:text-zinc-950 rounded-lg cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Publish your first project</span>
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {localSavedRepos.slice(0, 2).map((entry) => (
                      <div
                        key={entry.id}
                        className={`p-4 rounded-lg border flex flex-col justify-between gap-3 ${surfaceSubtle}`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-semibold text-zinc-950 dark:text-[#f0f6fc] truncate">
                              {entry.title}
                            </span>
                            <span className="text-[11px] font-mono px-1.5 py-0.5 rounded border border-zinc-200 dark:border-white/[0.1] text-zinc-500 dark:text-zinc-400 shrink-0">
                              Local
                            </span>
                          </div>
                          <div className="text-xs text-zinc-500 dark:text-[#8b949e] mt-1">
                            {entry.files.length} files · Updated {formatShortDate(entry.updatedAtMs)}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onOpenSavedWork(entry)}
                            className="h-8 px-3 text-xs font-medium text-white bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-md transition-colors cursor-pointer"
                          >
                            Open Workspace
                          </button>
                        </div>
                      </div>
                    ))}
                    {myUploadedProjects.slice(0, 4 - Math.min(2, localSavedRepos.length)).map((proj) => (
                      <div
                        key={proj.id}
                        className={`p-4 rounded-lg border flex flex-col justify-between gap-3 ${surfaceSubtle}`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-semibold text-zinc-950 dark:text-[#f0f6fc] truncate">
                              {proj.title}
                            </span>
                            <span className="text-[11px] font-mono px-1.5 py-0.5 rounded border border-zinc-200 dark:border-white/[0.1] text-zinc-500 dark:text-zinc-400 shrink-0">
                              {proj.priceCents === 0 ? 'Free' : formatPrice(proj.priceCents)}
                            </span>
                          </div>
                          <p className="text-xs text-zinc-500 dark:text-[#8b949e] mt-1 line-clamp-1">
                            {proj.summary || proj.stackLabel}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onOpenProject(proj)}
                            className="h-8 px-3 text-xs font-medium text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-white/[0.12] hover:bg-zinc-100 dark:hover:bg-white/[0.06] rounded-md transition-colors cursor-pointer"
                          >
                            Inspect
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenInWorkspace(proj)}
                            className="h-8 px-3 text-xs font-medium text-white bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-md transition-colors cursor-pointer"
                          >
                            Workspace
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}

          {/* REPOSITORIES */}
          {activeSection === 'repositories' && (
            <div className={`border rounded-xl p-6 space-y-5 ${surfaceShell}`}>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h1 className="font-display text-lg sm:text-xl font-semibold text-zinc-950 dark:text-[#f0f6fc]">
                    Repositories
                  </h1>
                  <p className="text-xs text-zinc-500 dark:text-[#8b949e] mt-0.5">
                    Your cloud workspaces, local project saves, and connected GitHub repositories.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="search"
                      value={repoSearch}
                      onChange={(e) => setRepoSearch(e.target.value)}
                      placeholder="Find a repository..."
                      aria-label="Filter repositories"
                      className={`h-8 pl-8 pr-3 text-xs border rounded-lg text-zinc-950 dark:text-zinc-100 focus:outline-none focus:border-blue-500 w-48 ${surfaceSubtle}`}
                    />
                  </div>
                  {githubStatus?.connected ? (
                    <button
                      type="button"
                      onClick={handleRefreshGitHub}
                      disabled={refreshingGitHub}
                      className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-white/[0.12] hover:bg-zinc-100 dark:hover:bg-white/[0.06] rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${refreshingGitHub ? 'animate-spin' : ''}`} />
                      <span>Sync</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={onConnectGitHub}
                      className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-white bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-lg transition-colors cursor-pointer"
                    >
                      <GitHubLogo className="w-3.5 h-3.5" />
                      <span>Connect GitHub</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Filter Tabs */}
              <div className={`flex items-center gap-5 border-b ${dividerClass}`}>
                {(
                  [
                    { id: 'all', label: 'All', count: totalReposCount },
                    {
                      id: 'workspaces',
                      label: 'Workspaces',
                      count: localSavedRepos.length + cloudOnlyWorkspaces.length,
                    },
                    {
                      id: 'github',
                      label: 'GitHub',
                      count: githubStatus?.connected ? githubRepos.length : 0,
                    },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setRepoSubTab(t.id)}
                    className={`pb-2.5 text-xs font-medium border-b-2 -mb-px flex items-center gap-2 transition-colors cursor-pointer ${
                      repoSubTab === t.id
                        ? 'border-blue-600 dark:border-blue-400 text-zinc-950 dark:text-[#f0f6fc]'
                        : 'border-transparent text-zinc-500 dark:text-[#8b949e] hover:text-zinc-900 dark:hover:text-zinc-200'
                    }`}
                  >
                    <span>{t.label}</span>
                    <span className="font-mono text-[11px] tabular-nums opacity-75">{t.count}</span>
                  </button>
                ))}
              </div>

              {/* Workspaces List */}
              {repoSubTab !== 'github' &&
                (filteredCloudRepos.length > 0 || filteredLocalRepos.length > 0) && (
                  <div className="space-y-2.5">
                    {filteredCloudRepos.map((meta) => (
                      <div
                        key={`cloud:${meta.id}`}
                        className={`p-4 rounded-lg border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${surfaceSubtle}`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <Layers className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                            <span className="text-sm font-semibold text-zinc-950 dark:text-[#f0f6fc] truncate">
                              {meta.siteTitle}
                            </span>
                            <span className="text-[11px] font-mono px-1.5 py-0.5 rounded border border-zinc-200 dark:border-white/[0.1] text-zinc-500 dark:text-zinc-400 shrink-0">
                              Cloud Sync
                            </span>
                          </div>
                          <div className="text-xs text-zinc-500 dark:text-[#8b949e] mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span>{meta.fileCount} files</span>
                            <span>·</span>
                            <span>{meta.sourceOrigin}</span>
                            <span>·</span>
                            <span>Updated {formatShortDate(meta.updatedAtMs)}</span>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={loadingCloudId === meta.id}
                          onClick={() => handleOpenCloudSavedWorkspace(meta)}
                          className="h-8 px-3.5 text-xs font-medium text-white bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-md transition-colors shrink-0 cursor-pointer disabled:opacity-50"
                        >
                          {loadingCloudId === meta.id ? 'Opening...' : 'Open Workspace'}
                        </button>
                      </div>
                    ))}

                    {filteredLocalRepos.map((entry) => (
                      <div
                        key={entry.id}
                        className={`p-4 rounded-lg border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${surfaceSubtle}`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <FolderOpen className="w-4 h-4 text-zinc-500 dark:text-[#8b949e] shrink-0" />
                            <span className="text-sm font-semibold text-zinc-950 dark:text-[#f0f6fc] truncate">
                              {entry.title}
                            </span>
                            <span className="text-[11px] font-mono px-1.5 py-0.5 rounded border border-zinc-200 dark:border-white/[0.1] text-zinc-500 dark:text-zinc-400 shrink-0">
                              Workspace
                            </span>
                          </div>
                          <div className="text-xs text-zinc-500 dark:text-[#8b949e] mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span>{entry.files.length} files</span>
                            <span>·</span>
                            <span>{entry.sourceLabel}</span>
                            <span>·</span>
                            <span>Updated {formatShortDate(entry.updatedAtMs)}</span>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              const zipName = `${slugify(entry.title)}.zip`;
                              downloadCleanWorkspaceZip({
                                zipFileName: zipName,
                                files: entry.files,
                                folders: entry.folders,
                              });
                              onNotify(`Downloading ${zipName}`);
                            }}
                            className="h-8 px-2.5 inline-flex items-center gap-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-white/[0.12] hover:bg-zinc-100 dark:hover:bg-white/[0.06] rounded-md cursor-pointer"
                            title="Download ZIP"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>ZIP</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenSavedWork(entry)}
                            className="h-8 px-3.5 text-xs font-medium text-white bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-md transition-colors cursor-pointer"
                          >
                            Open
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

              {/* GitHub Repositories List */}
              {repoSubTab !== 'workspaces' && (
                <div className="space-y-2.5">
                  {!githubStatus?.connected ? (
                    repoSubTab === 'github' ||
                    (filteredCloudRepos.length === 0 && filteredLocalRepos.length === 0) ? (
                      <div className={`p-6 rounded-lg border text-center ${surfaceSubtle}`}>
                        <GitHubLogo className="w-6 h-6 text-zinc-600 dark:text-zinc-300 mx-auto mb-2.5" />
                        <h3 className="text-sm font-semibold text-zinc-950 dark:text-zinc-100">
                          Connect your GitHub account
                        </h3>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1 max-w-md mx-auto">
                          Link GitHub to browse your repositories and pull any codebase directly into LostAtom Workspace.
                        </p>
                        <button
                          type="button"
                          onClick={onConnectGitHub}
                          className="mt-4 h-9 px-4 inline-flex items-center gap-2 text-xs font-semibold text-white bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-lg cursor-pointer"
                        >
                          <GitHubLogo className="w-3.5 h-3.5" />
                          <span>Connect GitHub</span>
                        </button>
                      </div>
                    ) : null
                  ) : filteredGitHubRepos.length === 0 ? (
                    <div className={`p-5 rounded-lg border text-center text-xs text-zinc-500 dark:text-zinc-400 ${surfaceSubtle}`}>
                      No matching GitHub repositories found.
                    </div>
                  ) : (
                    filteredGitHubRepos.map((repo) => (
                      <div
                        key={repo.id}
                        className={`p-4 rounded-lg border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${surfaceSubtle}`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <GitHubLogo className="w-3.5 h-3.5 text-zinc-600 dark:text-zinc-300 shrink-0" />
                            <a
                              href={repo.htmlUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-sm font-semibold text-blue-600 dark:text-blue-400 hover:underline truncate"
                            >
                              {repo.fullName}
                            </a>
                            <span className="inline-flex items-center gap-1 text-[11px] font-mono px-1.5 py-0.5 rounded border border-zinc-200 dark:border-white/[0.1] text-zinc-500 dark:text-zinc-400 shrink-0">
                              {repo.isPrivate && <Lock className="w-2.5 h-2.5" />}
                              {repo.isPrivate ? 'Private' : 'Public'}
                            </span>
                          </div>
                          {repo.description && (
                            <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-1 line-clamp-1">
                              {repo.description}
                            </p>
                          )}
                          <div className="text-[11px] text-zinc-500 dark:text-[#8b949e] mt-1">
                            Branch: {repo.defaultBranch || 'main'} · Updated {formatShortDate(repo.updatedAt)}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <a
                            href={repo.htmlUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="h-8 px-2.5 inline-flex items-center gap-1 text-xs font-medium text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-white/[0.12] hover:bg-zinc-100 dark:hover:bg-white/[0.06] rounded-md"
                          >
                            <span>GitHub</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                          <button
                            type="button"
                            disabled={importingRepo === repo.fullName}
                            onClick={() => handleImportGitHubToWorkspace(repo)}
                            className="h-8 px-3 text-xs font-medium text-white bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-md transition-colors cursor-pointer disabled:opacity-50"
                          >
                            {importingRepo === repo.fullName ? 'Importing...' : 'Import to Workspace'}
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {repoSubTab === 'workspaces' &&
                filteredCloudRepos.length === 0 &&
                filteredLocalRepos.length === 0 && (
                  <div className={`p-6 rounded-lg border text-center text-xs text-zinc-500 dark:text-zinc-400 ${surfaceSubtle}`}>
                    No matching saved workspaces yet.
                  </div>
                )}
            </div>
          )}

          {/* STARS */}
          {activeSection === 'stars' && (
            <div className="space-y-6">
              <div className={`border rounded-xl p-6 space-y-4 ${surfaceShell}`}>
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h1 className="font-display text-lg sm:text-xl font-semibold text-zinc-950 dark:text-[#f0f6fc]">
                      Stars
                    </h1>
                    <p className="text-xs text-zinc-500 dark:text-[#8b949e] mt-0.5">
                      Community posts you upvoted and templates you own licenses for.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenCommunity}
                    className="h-8 px-3 text-xs font-medium text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-white/[0.12] hover:bg-zinc-100 dark:hover:bg-white/[0.06] rounded-lg cursor-pointer shrink-0"
                  >
                    Explore Community
                  </button>
                </div>

                {starredPosts.length === 0 ? (
                  <div className={`p-6 rounded-lg border text-center ${surfaceSubtle}`}>
                    <Star className="w-5 h-5 text-zinc-400 mx-auto mb-2" />
                    <p className="text-xs text-zinc-600 dark:text-zinc-400 mb-3">
                      You have not starred any community posts yet.
                    </p>
                    <button
                      type="button"
                      onClick={onOpenCommunity}
                      className="h-8 px-3.5 text-xs font-medium text-white bg-zinc-950 dark:bg-white dark:text-zinc-950 rounded-md cursor-pointer"
                    >
                      Browse Community
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {starredPosts.map((post) => {
                      const linkedProj =
                        post.projectId && post.projectId !== 'none'
                          ? allProjects.find((p) => p.id === post.projectId)
                          : undefined;
                      return (
                        <div
                          key={post.id}
                          className={`p-4 rounded-lg border flex flex-col sm:flex-row sm:items-start justify-between gap-3 ${surfaceSubtle}`}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-semibold text-zinc-950 dark:text-[#f0f6fc] truncate">
                                {post.title}
                              </span>
                              <span className="text-[11px] font-mono px-1.5 py-0.5 rounded border border-zinc-200 dark:border-white/[0.1] text-zinc-500 dark:text-zinc-400 shrink-0">
                                {post.topic}
                              </span>
                            </div>
                            <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-1 line-clamp-2">
                              {post.body}
                            </p>
                            <div className="text-[11px] text-zinc-500 dark:text-[#8b949e] mt-1.5">
                              by {post.authorName} · {post.likesCount} stars · {post.repliesCount} replies
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            {linkedProj && (
                              <button
                                type="button"
                                onClick={() => onOpenProject(linkedProj)}
                                className="h-8 px-3 text-xs font-medium text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-white/[0.12] hover:bg-zinc-100 dark:hover:bg-white/[0.06] rounded-md cursor-pointer"
                              >
                                Inspect Template
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onToggleLike(post)}
                              className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-amber-600 dark:text-amber-400 border border-amber-500/30 bg-amber-500/10 hover:bg-amber-500/20 rounded-md cursor-pointer"
                            >
                              <Star className="w-3.5 h-3.5 fill-current" />
                              <span>Starred</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Owned Licenses */}
              <div className={`border rounded-xl p-6 space-y-4 ${surfaceShell}`}>
                <div>
                  <h2 className="text-sm font-semibold text-zinc-950 dark:text-[#f0f6fc]">
                    Licensed Templates
                  </h2>
                  <p className="text-xs text-zinc-500 dark:text-[#8b949e] mt-0.5">
                    Templates you unlocked or licensed in the catalog.
                  </p>
                </div>

                {purchases.length === 0 ? (
                  <div className={`p-5 rounded-lg border text-center text-xs text-zinc-500 dark:text-zinc-400 ${surfaceSubtle}`}>
                    No template licenses acquired yet.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {purchases.map((pur) => {
                      const matched = allProjects.find((p) => p.id === pur.projectId);
                      return (
                        <div
                          key={pur.id}
                          className={`p-4 rounded-lg border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${surfaceSubtle}`}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <KeyRound className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                              <span className="text-sm font-semibold text-zinc-950 dark:text-[#f0f6fc] truncate">
                                {pur.projectTitle}
                              </span>
                            </div>
                            <div className="text-xs font-mono text-zinc-500 dark:text-[#8b949e] mt-1">
                              Key: {pur.licenseKey} · {formatShortDate(pur.createdAtMs)}
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => copyValue(pur.id, pur.licenseKey, 'License key')}
                              className="h-8 px-2.5 inline-flex items-center gap-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-white/[0.12] hover:bg-zinc-100 dark:hover:bg-white/[0.06] rounded-md cursor-pointer"
                            >
                              {copiedId === pur.id ? (
                                <Check className="w-3.5 h-3.5 text-emerald-500" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                              <span>Copy Key</span>
                            </button>
                            {matched && (
                              <button
                                type="button"
                                onClick={() => {
                                  downloadProjectZip({
                                    title: matched.title,
                                    slug: matched.slug,
                                    authorName: matched.authorName,
                                    licenseType: matched.licenseType,
                                    licenseKey: pur.licenseKey,
                                    htmlCode: matched.htmlCode,
                                    cssCode: matched.cssCode,
                                    jsCode: matched.jsCode,
                                  });
                                  onNotify(`Downloading ${matched.slug}.zip`);
                                }}
                                className="h-8 px-3 text-xs font-medium text-white bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-md cursor-pointer"
                              >
                                Download ZIP
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* GISTS */}
          {activeSection === 'gists' && (
            <div className={`border rounded-xl p-6 space-y-5 ${surfaceShell}`}>
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h1 className="font-display text-lg sm:text-xl font-semibold text-zinc-950 dark:text-[#f0f6fc]">
                    Gists &amp; Snapshots
                  </h1>
                  <p className="text-xs text-zinc-500 dark:text-[#8b949e] mt-0.5">
                    Saved workspace checkpoints, active drafts, and code snippets you shared.
                  </p>
                </div>
              </div>

              {localGistWork.length === 0 && snippetPosts.length === 0 ? (
                <div className={`p-6 rounded-lg border text-center ${surfaceSubtle}`}>
                  <SquareCode className="w-5 h-5 text-zinc-400 mx-auto mb-2" />
                  <p className="text-xs text-zinc-600 dark:text-zinc-400 mb-3">
                    No snapshots or code snippets found yet.
                  </p>
                  <button
                    type="button"
                    onClick={onOpenCommunity}
                    className="h-8 px-3.5 text-xs font-medium text-white bg-zinc-950 dark:bg-white dark:text-zinc-950 rounded-md cursor-pointer"
                  >
                    Share a Snippet
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  {localGistWork.map((entry) => (
                    <div
                      key={entry.id}
                      className={`p-4 rounded-lg border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${surfaceSubtle}`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <Code2 className="w-4 h-4 text-zinc-500 dark:text-[#8b949e] shrink-0" />
                          <span className="text-sm font-semibold text-zinc-950 dark:text-[#f0f6fc] truncate">
                            {entry.title}
                          </span>
                          <span className="text-[11px] font-mono px-1.5 py-0.5 rounded border border-zinc-200 dark:border-white/[0.1] text-zinc-500 dark:text-zinc-400 capitalize shrink-0">
                            {entry.kind}
                          </span>
                        </div>
                        <div className="text-xs text-zinc-500 dark:text-[#8b949e] mt-1">
                          {entry.sourceLabel} · {entry.files.length} files · {formatShortDate(entry.updatedAtMs)}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => onOpenSavedWork(entry)}
                          className="h-8 px-3 text-xs font-medium text-white bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-md cursor-pointer"
                        >
                          Restore in Workspace
                        </button>
                      </div>
                    </div>
                  ))}

                  {snippetPosts.map((post) => (
                    <div key={post.id} className={`p-4 rounded-lg border space-y-2.5 ${surfaceSubtle}`}>
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-zinc-950 dark:text-[#f0f6fc] truncate">
                            {post.title}
                          </div>
                          <div className="text-[11px] text-zinc-500 dark:text-[#8b949e] mt-0.5">
                            Community {post.topic} · {formatShortDate(post.createdAtMs)}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => copyValue(post.id, post.codeSnippet, 'Code snippet')}
                          className="h-7 px-2.5 inline-flex items-center gap-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-white/[0.12] hover:bg-zinc-100 dark:hover:bg-white/[0.06] rounded-md cursor-pointer shrink-0"
                        >
                          {copiedId === post.id ? (
                            <Check className="w-3 h-3 text-emerald-500" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          <span>Copy</span>
                        </button>
                      </div>
                      <pre className="p-3 rounded-md bg-zinc-950 text-zinc-200 text-[11px] font-mono overflow-x-auto max-h-40">
                        <code>{post.codeSnippet}</code>
                      </pre>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ORGANIZATIONS */}
          {activeSection === 'organizations' && (
            <div className={`border rounded-xl p-6 space-y-5 ${surfaceShell}`}>
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h1 className="font-display text-lg sm:text-xl font-semibold text-zinc-950 dark:text-[#f0f6fc]">
                    Organizations &amp; Teams
                  </h1>
                  <p className="text-xs text-zinc-500 dark:text-[#8b949e] mt-0.5">
                    Shared collaborative workspaces you own or joined with teammates.
                  </p>
                </div>
              </div>

              {collabRefs.length === 0 ? (
                <div className={`p-6 rounded-lg border text-center ${surfaceSubtle}`}>
                  <Users className="w-5 h-5 text-zinc-400 mx-auto mb-2" />
                  <p className="text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                    No collaborative workspaces linked to your account yet.
                  </p>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-500 max-w-md mx-auto">
                    Open Workspace and start a Collaborate session to create or join a shared team room.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {collabRefs.map((ref) => (
                    <div
                      key={ref.workspaceId}
                      className={`p-4 rounded-lg border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${surfaceSubtle}`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <Building2 className="w-4 h-4 text-zinc-500 dark:text-[#8b949e] shrink-0" />
                          <span className="text-sm font-semibold text-zinc-950 dark:text-[#f0f6fc] truncate">
                            {ref.title}
                          </span>
                          <span className="text-[11px] font-mono px-1.5 py-0.5 rounded border border-zinc-200 dark:border-white/[0.1] text-zinc-500 dark:text-zinc-400 capitalize shrink-0">
                            {ref.role}
                          </span>
                        </div>
                        <div className="text-xs text-zinc-500 dark:text-[#8b949e] mt-1">
                          Owner: {ref.ownerName} · Updated {formatShortDate(ref.updatedAtMs)}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenCollabWorkspace(ref.workspaceId)}
                        className="h-8 px-3.5 text-xs font-medium text-white bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-md cursor-pointer shrink-0"
                      >
                        Open Team Room
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ENTERPRISES */}
          {activeSection === 'enterprises' && (
            <div className={`border rounded-xl p-6 space-y-5 ${surfaceShell}`}>
              <div>
                <h1 className="font-display text-lg sm:text-xl font-semibold text-zinc-950 dark:text-[#f0f6fc]">
                  Enterprises &amp; Deployments
                </h1>
                <p className="text-xs text-zinc-500 dark:text-[#8b949e] mt-0.5">
                  Connected hosting providers and custom domains linked to your workspaces.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {[
                  {
                    id: 'vercel' as const,
                    name: 'Vercel',
                    connected: Boolean(deployStatus?.vercel.connected),
                    detail: deployStatus?.vercel.user?.username
                      ? `@${deployStatus.vercel.user.username}`
                      : 'Not connected',
                  },
                  {
                    id: 'netlify' as const,
                    name: 'Netlify',
                    connected: Boolean(deployStatus?.netlify.connected),
                    detail: deployStatus?.netlify.user?.name || 'Not connected',
                  },
                  {
                    id: 'cloudflare' as const,
                    name: 'Cloudflare Pages',
                    connected: Boolean(deployStatus?.cloudflare.connected),
                    detail: deployStatus?.cloudflare.accountLabel || 'Not connected',
                  },
                  {
                    id: 'firebase' as const,
                    name: 'Firebase Hosting',
                    connected: Boolean(deployStatus?.firebase.connected),
                    detail: deployStatus?.firebase.email || 'Not connected',
                  },
                  {
                    id: 'hostinger' as const,
                    name: 'Hostinger FTP',
                    connected: Boolean(deployStatus?.hostinger.connected),
                    detail: deployStatus?.hostinger.host || 'Not connected',
                  },
                ].map((provider) => (
                  <div
                    key={provider.id}
                    className={`p-4 rounded-lg border flex items-center justify-between gap-3 ${surfaceSubtle}`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-8 h-8 rounded-md bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-white/[0.1] flex items-center justify-center shrink-0">
                        <ProviderLogo provider={provider.id} className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-zinc-950 dark:text-[#f0f6fc]">
                          {provider.name}
                        </div>
                        <div className="text-xs text-zinc-500 dark:text-[#8b949e] truncate">
                          {provider.detail}
                        </div>
                      </div>
                    </div>
                    <span
                      className={`text-[11px] font-mono px-2 py-0.5 rounded border shrink-0 ${
                        provider.connected
                          ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                          : 'border-zinc-200 dark:border-white/[0.1] text-zinc-500 dark:text-zinc-400'
                      }`}
                    >
                      {provider.connected ? 'Connected' : 'Idle'}
                    </span>
                  </div>
                ))}
              </div>

              {cloudSavedProjects.some((c) => c.customDomain) && (
                <div className="pt-2 space-y-2.5">
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-[#8b949e]">
                    Custom Domains
                  </h2>
                  {cloudSavedProjects
                    .filter((c) => c.customDomain)
                    .map((meta) => (
                      <div
                        key={meta.id}
                        className={`p-3.5 rounded-lg border flex items-center justify-between gap-3 ${surfaceSubtle}`}
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-zinc-950 dark:text-[#f0f6fc] truncate">
                            {meta.customDomain}
                          </div>
                          <div className="text-xs text-zinc-500 dark:text-[#8b949e]">
                            Workspace: {meta.siteTitle}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleOpenCloudSavedWorkspace(meta)}
                          className="h-8 px-3 text-xs font-medium text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-white/[0.12] hover:bg-zinc-100 dark:hover:bg-white/[0.06] rounded-md cursor-pointer shrink-0"
                        >
                          Open
                        </button>
                      </div>
                    ))}
                </div>
              )}
            </div>
          )}

          {/* SPONSORS / CREATOR CATALOG */}
          {activeSection === 'sponsors' && (
            <div className={`border rounded-xl p-6 space-y-5 ${surfaceShell}`}>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h1 className="font-display text-lg sm:text-xl font-semibold text-zinc-950 dark:text-[#f0f6fc]">
                    Sponsors &amp; Creator Releases
                  </h1>
                  <p className="text-xs text-zinc-500 dark:text-[#8b949e] mt-0.5">
                    Track published catalog templates, views, and downloads.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onOpenPublish}
                  className="h-8 px-3.5 inline-flex items-center gap-1.5 text-xs font-semibold text-white bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-lg cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Publish Template</span>
                </button>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className={`p-3.5 rounded-lg border ${surfaceSubtle}`}>
                  <div className="text-[11px] text-zinc-500 dark:text-[#8b949e]">Templates</div>
                  <div className="text-xl font-semibold font-mono tabular-nums text-zinc-950 dark:text-[#f0f6fc] mt-1">
                    {myUploadedProjects.length}
                  </div>
                </div>
                <div className={`p-3.5 rounded-lg border ${surfaceSubtle}`}>
                  <div className="text-[11px] text-zinc-500 dark:text-[#8b949e]">Total Views</div>
                  <div className="text-xl font-semibold font-mono tabular-nums text-zinc-950 dark:text-[#f0f6fc] mt-1">
                    {totalPublishedViews}
                  </div>
                </div>
                <div className={`p-3.5 rounded-lg border ${surfaceSubtle}`}>
                  <div className="text-[11px] text-zinc-500 dark:text-[#8b949e]">Downloads</div>
                  <div className="text-xl font-semibold font-mono tabular-nums text-zinc-950 dark:text-[#f0f6fc] mt-1">
                    {totalPublishedDownloads}
                  </div>
                </div>
              </div>

              {myUploadedProjects.length === 0 ? (
                <div className={`p-6 rounded-lg border text-center ${surfaceSubtle}`}>
                  <Heart className="w-5 h-5 text-zinc-400 mx-auto mb-2" />
                  <p className="text-xs text-zinc-600 dark:text-zinc-400 mb-3">
                    Publish a template to share it with creators and offer commercial or free licenses.
                  </p>
                  <button
                    type="button"
                    onClick={onOpenPublish}
                    className="h-8 px-3.5 text-xs font-medium text-white bg-zinc-950 dark:bg-white dark:text-zinc-950 rounded-md cursor-pointer"
                  >
                    Publish Project
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {myUploadedProjects.map((proj) => (
                    <div
                      key={proj.id}
                      className={`p-4 rounded-lg border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${surfaceSubtle}`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-zinc-950 dark:text-[#f0f6fc] truncate">
                            {proj.title}
                          </span>
                          <span className="text-[11px] font-mono px-1.5 py-0.5 rounded border border-zinc-200 dark:border-white/[0.1] text-zinc-500 dark:text-zinc-400 shrink-0">
                            {proj.priceCents === 0 ? 'Free' : formatPrice(proj.priceCents)}
                          </span>
                        </div>
                        <div className="text-xs text-zinc-500 dark:text-[#8b949e] mt-1 font-mono tabular-nums">
                          {proj.viewsCount || 0} views · {proj.downloadsCount || 0} downloads · {proj.licenseType}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => onOpenProject(proj)}
                          className="h-8 px-3 text-xs font-medium text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-white/[0.12] hover:bg-zinc-100 dark:hover:bg-white/[0.06] rounded-md cursor-pointer"
                        >
                          Inspect
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenInWorkspace(proj)}
                          className="h-8 px-3 text-xs font-medium text-white bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-md cursor-pointer"
                        >
                          Open Workspace
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
