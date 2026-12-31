import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  ArrowRight,
  Code2,
  ChevronDown,
  Layers,
  LogIn,
  LogOut,
  Palette,
  Check,
  X,
  Copy,
  ExternalLink,
  ClipboardPaste,
  TextSelect,
  Terminal,
  Home,
  Users,
  Info,
  FolderGit2,
  MonitorPlay,
} from 'lucide-react';
import {
  User,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  ADMIN_EMAIL,
  OperationType,
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  testFirestoreConnection,
} from './firebase';
import {
  CommunityPostRecord,
  CommunityTopic,
  DeployStatusResponse,
  GitHubRepoItem,
  GitHubStatus,
  InquiryRecord,
  InquiryStatus,
  LicenseType,
  ProjectCategory,
  ProjectItem,
  ProjectVersionRecord,
  PurchaseRecord,
} from './types';
import {
  derivePrimaryCodeFromFiles,
  downloadProjectZip,
  generateLicenseKey,
  slugify,
} from './utils/zipDownload';
import { parseCollabHashParams } from './utils/workspaceCollab';
import {
  completeGitHubOAuth,
  connectGitHubWithToken,
  disconnectGitHub,
  fetchGitHubAuthUrl,
  fetchGitHubRepos,
  fetchGitHubStatus,
} from './utils/githubApi';
import { fetchDeployStatus } from './utils/deployApi';
import { ErrorBoundary } from './components/ErrorBoundary';
import {
  LibraryDrawer,
  SavedWorkHistoryItem,
  readSavedWorkHistory,
} from './components/LibraryDrawer';
import { GitHubLogo, ThemeContrastIcon } from './components/ProviderLogos';
import { HomeSections } from './components/HomeSections';
import { CosmicAtomHeroBackdrop } from './components/CosmicAtomHeroBackdrop';
import { AuthModal, EmailAuthSession } from './components/AuthModal';

const WorkbenchModal = React.lazy(() =>
  import('./components/WorkbenchModal').then((m) => ({ default: m.WorkbenchModal })),
);
const LinuxPage = React.lazy(() =>
  import('./components/LinuxPage').then((m) => ({ default: m.LinuxPage })),
);
const PurchaseModal = React.lazy(() =>
  import('./components/PurchaseModal').then((m) => ({ default: m.PurchaseModal })),
);
const CommunitySection = React.lazy(() =>
  import('./components/CommunitySection').then((m) => ({ default: m.CommunitySection })),
);
const WorkspacePage = React.lazy(() =>
  import('./components/WorkspacePage').then((m) => ({ default: m.WorkspacePage })),
);

function LinuxTuxIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M12 2.5c-2.2 0-3.4 1.5-3.4 3.8 0 1.4.4 2.4-.2 3.3-1.1 1.6-2.8 4.1-2.8 6.8 0 1.8.8 3.2 2.1 3.7" />
      <path d="M12 2.5c2.2 0 3.4 1.5 3.4 3.8 0 1.4-.4 2.4.2 3.3 1.1 1.6 2.8 4.1 2.8 6.8 0 1.8-.8 3.2-2.1 3.7" />
      <path d="M9 19.6c-1.4.4-2.8.8-3 1.5-.1.4.4.9 1.6.9h2.2c.7 0 1.3-.4 1.5-1" />
      <path d="M15 19.6c1.4.4 2.8.8 3 1.5.1.4-.4.9-1.6.9h-2.2c-.7 0-1.3-.4-1.5-1" />
      <ellipse cx="12" cy="14.6" rx="3.4" ry="4.1" />
      <path d="M10.4 7.7L12 8.9l1.6-1.2" />
      <circle cx="10.7" cy="5.8" r="0.5" fill="currentColor" stroke="none" />
      <circle cx="13.3" cy="5.8" r="0.5" fill="currentColor" stroke="none" />
    </svg>
  );
}

function LostAtomLogoMark({ className = 'w-7 h-7' }: { className?: string }) {
  return (
    <img
      src="/assets/aistudio/logo_transparent_6108e36d.png"
      alt=""
      aria-hidden="true"
      draggable={false}
      className={`shrink-0 object-contain invert dark:invert-0 select-none pointer-events-none ${className}`}
    />
  );
}

function LostAtomWordmark({
  className = 'text-xl',
  forceDarkText = false,
  forceLightText = false,
}: {
  className?: string;
  forceDarkText?: boolean;
  forceLightText?: boolean;
}) {
  return (
    <span
      aria-label="Lost Atom"
      className={`inline-flex items-baseline gap-[0.34em] font-robotic font-semibold tracking-[0.03em] leading-none select-none ${className}`}
    >
      <span
        aria-hidden="true"
        className={
          forceLightText
            ? 'text-white'
            : forceDarkText
              ? 'text-slate-950'
              : 'text-slate-950 dark:text-white'
        }
      >
        Lost
      </span>
      <span
        aria-hidden="true"
        className="bg-gradient-to-r from-[#1D4ED8] via-[#2563EB] to-[#3B82F6] dark:from-[#3B82F6] dark:via-[#60A5FA] dark:to-[#38BDF8] bg-clip-text text-transparent"
      >
        Atom
      </span>
    </span>
  );
}

function StudioApp() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    if (typeof document !== 'undefined') {
      return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
    }
    return 'light';
  });
  const [darkSurface, setDarkSurface] = useState<'default' | 'black'>(() => {
    try {
      return localStorage.getItem('lostatom-dark-surface') === 'default' ? 'default' : 'black';
    } catch {
      return 'black';
    }
  });
  const [appContextMenu, setAppContextMenu] = useState<{
    x: number;
    y: number;
    selectedText: string;
    targetEditable: HTMLInputElement | HTMLTextAreaElement | null;
  } | null>(null);
  const appContextMenuRef = useRef<HTMLDivElement | null>(null);

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [cloudProjects, setCloudProjects] = useState<ProjectItem[]>([]);
  const [purchases, setPurchases] = useState<PurchaseRecord[]>([]);
  const [localPurchases, setLocalPurchases] = useState<PurchaseRecord[]>(() => {
    try {
      const raw = localStorage.getItem('draftline-local-licenses');
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const [inquiries, setInquiries] = useState<InquiryRecord[]>([]);
  const [communityPosts, setCommunityPosts] = useState<CommunityPostRecord[]>([]);
  const [communityLoading, setCommunityLoading] = useState(true);
  const [likedPostIds, setLikedPostIds] = useState<Set<string>>(() => new Set());
  const [localProjectMetrics, setLocalProjectMetrics] = useState<
    Record<string, { views: number; downloads: number }>
  >(() => {
    try {
      const raw = localStorage.getItem('draftline-project-metrics-v1');
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });

  const PAGE_SEO: Record<
    'home' | 'workspace' | 'community' | 'linux' | 'about',
    { path: string; title: string; description: string }
  > = {
    home: {
      path: '/',
      title: 'LostAtom — Browser Code Editor, Live Preview & Linux',
      description:
        'Build, preview, and collaborate on multi-file web projects with LostAtom. Edit code live, map files visually, and run Linux in your browser.',
    },
    workspace: {
      path: '/workspace',
      title: 'Open Workspace — LostAtom Live Code Editor & Preview',
      description:
        'Edit HTML, CSS, JavaScript, TypeScript, and React projects side by side with live split preview, 3D model viewer, visual tree map, and GitHub sync.',
    },
    linux: {
      path: '/linux',
      title: 'Online Linux (WSL) — LostAtom Browser Terminal',
      description:
        'Boot an isolated Linux environment directly in your browser with a full bash shell, shared /mnt file bridge, and VM snapshots.',
    },
    community: {
      path: '/community',
      title: 'Community — LostAtom Developer Builds & Q&A',
      description:
        'Share web projects, post code snippets, ask questions, and collaborate with developers in the LostAtom community.',
    },
    about: {
      path: '/about',
      title: 'About — LostAtom Platform & Architecture',
      description:
        'Discover how LostAtom brings multi-file code editing, live previewing, visual file linking, and browser Linux together in one place.',
    },
  };

  const resolvePageFromLocation = (): 'home' | 'workspace' | 'community' | 'linux' | 'about' => {
    if (typeof window === 'undefined') return 'home';
    const h = window.location.hash;
    if (h.startsWith('#/community') || h.startsWith('#/custom-work')) return 'community';
    if (h.startsWith('#/workspace')) return 'workspace';
    if (h.startsWith('#/linux')) return 'linux';
    if (h.startsWith('#/about')) return 'about';
    const p = window.location.pathname.replace(/\/+$/, '') || '/';
    if (p === '/community' || p === '/custom-work') return 'community';
    if (p === '/workspace') return 'workspace';
    if (p === '/linux') return 'linux';
    if (p === '/about') return 'about';
    return 'home';
  };

  // Page Routing & Modals / Drawers
  const [activePage, setActivePage] = useState<'home' | 'workspace' | 'community' | 'linux' | 'about'>(
    resolvePageFromLocation,
  );
  const [collabRouteParams, setCollabRouteParams] = useState<{
    workspaceId: string | null;
    inviteCode: string | null;
  }>(() => {
    if (typeof window !== 'undefined' && window.location.hash.startsWith('#/workspace')) {
      return parseCollabHashParams(window.location.hash);
    }
    if (typeof window !== 'undefined' && window.location.pathname.startsWith('/workspace')) {
      const qs = new URLSearchParams(window.location.search);
      const ws = qs.get('collab');
      if (ws) return { workspaceId: ws, inviteCode: qs.get('code') || null };
    }
    return { workspaceId: null, inviteCode: null };
  });
  const [workbenchProject, setWorkbenchProject] = useState<ProjectItem | null>(null);
  const [workbenchEditStart, setWorkbenchEditStart] = useState(false);
  const [projectVersions, setProjectVersions] = useState<ProjectVersionRecord[]>([]);
  const [versionsLoading, setVersionsLoading] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const profileMenuRef = useRef<HTMLDivElement | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [emailAuthSession, setEmailAuthSession] = useState<EmailAuthSession | null>(null);
  const [workspaceInitialProject, setWorkspaceInitialProject] = useState<ProjectItem | null>(null);
  const [workspaceInitialFeature, setWorkspaceInitialFeature] = useState<
    'split' | 'treemap' | 'terminal' | 'collab' | null
  >(null);

  useEffect(() => {
    if (!profileMenuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(e.target as Node)) {
        setProfileMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setProfileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [profileMenuOpen]);

  const handleToggleLibraryDrawer = () => {
    if (!user) {
      showToast('Sign in with Google to open your Library drawer.');
      return;
    }
    setProfileMenuOpen(false);
    setLibraryOpen((prev) => !prev);
  };

  const navigateTo = (
    page: 'home' | 'workspace' | 'community' | 'linux' | 'about',
    sectionId?: string,
  ) => {
    setActivePage(page);
    setWorkbenchProject(null);
    setLibraryOpen(false);
    setProfileMenuOpen(false);
    const targetPath = PAGE_SEO[page].path;
    if (page !== 'workspace') {
      setCollabRouteParams({ workspaceId: null, inviteCode: null });
    }
    const keepCollabQuery =
      page === 'workspace' &&
      (window.location.hash.startsWith('#/workspace?') || window.location.search.includes('collab='));
    if (!keepCollabQuery && (window.location.pathname !== targetPath || window.location.hash)) {
      window.history.pushState(null, '', targetPath);
    }
    if (sectionId) {
      window.setTimeout(() => {
        document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth' });
      }, 40);
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  useEffect(() => {
    const meta = PAGE_SEO[activePage];
    document.title = meta.title;
    const setMetaTag = (selector: string, attr: 'name' | 'property', key: string, content: string) => {
      let el = document.querySelector(selector);
      if (!el) {
        el = document.createElement('meta');
        el.setAttribute(attr, key);
        document.head.appendChild(el);
      }
      el.setAttribute('content', content);
    };
    const canonicalUrl = `${window.location.origin}${meta.path}`;
    setMetaTag('meta[name="description"]', 'name', 'description', meta.description);
    setMetaTag('meta[property="og:title"]', 'property', 'og:title', meta.title);
    setMetaTag('meta[property="og:description"]', 'property', 'og:description', meta.description);
    setMetaTag('meta[property="og:url"]', 'property', 'og:url', canonicalUrl);
    setMetaTag('meta[name="twitter:title"]', 'name', 'twitter:title', meta.title);
    setMetaTag('meta[name="twitter:description"]', 'name', 'twitter:description', meta.description);
    let canonical = document.querySelector('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.setAttribute('rel', 'canonical');
      document.head.appendChild(canonical);
    }
    canonical.setAttribute('href', canonicalUrl);
  }, [activePage]);

  const recordProjectMetric = async (
    project: ProjectItem,
    metric: 'views' | 'downloads',
  ) => {
    if (project.isSyncedToCloud && user && user.emailVerified) {
      const path = `projects/${project.id}`;
      try {
        await updateDoc(
          doc(db, 'projects', project.id),
          metric === 'views'
            ? { viewsCount: increment(1) }
            : { downloadsCount: increment(1) },
        );
        return;
      } catch (err) {
        if (err instanceof Error && err.message.toLowerCase().includes('permission')) {
          handleFirestoreError(err, OperationType.UPDATE, path);
        }
      }
    }

    setLocalProjectMetrics((prev) => {
      const existing = prev[project.id] || { views: 0, downloads: 0 };
      const next = {
        ...prev,
        [project.id]: {
          views: existing.views + (metric === 'views' ? 1 : 0),
          downloads: existing.downloads + (metric === 'downloads' ? 1 : 0),
        },
      };
      try {
        localStorage.setItem('draftline-project-metrics-v1', JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  };

  const handleOpenInWorkspace = (project: ProjectItem) => {
    void recordProjectMetric(project, 'views');
    setWorkspaceInitialProject(project);
    setWorkbenchProject(null);
    navigateTo('workspace');
  };

  // Purchase state (supports buying modified code from Workbench!)
  const [purchaseTarget, setPurchaseTarget] = useState<{
    project: ProjectItem;
    html: string;
    css: string;
    js: string;
    isModified: boolean;
  } | null>(null);

  // Custom modification pre-fill
  const [modifyProjectTarget, setModifyProjectTarget] = useState<ProjectItem | null>(null);
  const [attachedCodeSnippet, setAttachedCodeSnippet] = useState('');

  // GitHub & Hosting Connect state
  const [githubStatus, setGithubStatus] = useState<GitHubStatus | null>(null);
  const [githubRepos, setGithubRepos] = useState<GitHubRepoItem[]>([]);
  const [githubSetupCallback, setGithubSetupCallback] = useState<string | null>(null);
  const [githubTokenInput, setGithubTokenInput] = useState('');
  const [githubTokenSubmitting, setGithubTokenSubmitting] = useState(false);
  const [githubTokenError, setGithubTokenError] = useState<string | null>(null);
  const [githubCopiedCallback, setGithubCopiedCallback] = useState(false);
  const [githubShowOAuthInfo, setGithubShowOAuthInfo] = useState(false);
  const [deployStatus, setDeployStatus] = useState<DeployStatusResponse | null>(null);

  // Status banner notification
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 4000);
  };

  const refreshDeployConnections = async () => {
    try {
      const status = await fetchDeployStatus();
      setDeployStatus(status);
    } catch {
      // ignore initial status fetch failure if offline
    }
  };

  const refreshGitHubConnection = async () => {
    try {
      const status = await fetchGitHubStatus();
      setGithubStatus(status);
      if (status.connected) {
        const repos = await fetchGitHubRepos().catch(() => []);
        setGithubRepos(repos);
      } else {
        setGithubRepos([]);
      }
    } catch {
      // ignore initial status fetch failure if offline
    }
  };

  // Toggle theme cleanly
  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    if (next === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    try {
      localStorage.setItem('draftline-theme', next);
    } catch {
      // ignore storage errors
    }
  };

  const handleChangeDarkSurface = (next: 'default' | 'black') => {
    setDarkSurface(next);
    setTheme('dark');
    document.documentElement.classList.add('dark');
    document.documentElement.dataset.darkSurface = next;
    try {
      localStorage.setItem('draftline-theme', 'dark');
      localStorage.setItem('lostatom-dark-surface', next);
    } catch {
      // ignore storage errors
    }
    showToast(next === 'black' ? 'Background set to Dark Black' : 'Background set to Default');
  };

  useEffect(() => {
    if (!appContextMenu) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (appContextMenuRef.current && !appContextMenuRef.current.contains(e.target as Node)) {
        setAppContextMenu(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAppContextMenu(null);
      }
    };
    const handleDismiss = () => setAppContextMenu(null);
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleDismiss);
    window.addEventListener('scroll', handleDismiss, true);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleDismiss);
      window.removeEventListener('scroll', handleDismiss, true);
    };
  }, [appContextMenu]);

  // Boot connection check, auth listener & OAuth status/postMessage listener
  useEffect(() => {
    testFirestoreConnection();
    refreshGitHubConnection();
    refreshDeployConnections();
    fetch('/api/otp/status', { credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { verified?: boolean; email?: string | null; verifiedAt?: number | null } | null) => {
        if (data?.verified && data.email) {
          setEmailAuthSession({
            email: data.email,
            verifiedAt: data.verifiedAt || Date.now(),
          });
        }
      })
      .catch(() => {
        // leave unauthenticated
      });

    const unsub = onAuthStateChanged(auth, (current) => {
      setUser(current);
      setAuthReady(true);
    });

    const handleMessage = (event: MessageEvent) => {
      const origin = event.origin;
      if (!origin.endsWith('.run.app') && !origin.includes('localhost')) {
        return;
      }
      if (event.data?.type === 'GITHUB_OAUTH_SUCCESS') {
        const handoff = typeof event.data?.handoff === 'string' ? event.data.handoff : '';
        const finalize = async () => {
          if (handoff) {
            await completeGitHubOAuth(handoff).catch(() => undefined);
          }
          await refreshGitHubConnection();
          setGithubSetupCallback(null);
          showToast('GitHub account connected.');
        };
        void finalize();
      } else if (event.data?.type === 'NETLIFY_OAUTH_SUCCESS') {
        refreshDeployConnections();
        showToast('Netlify account connected.');
      }
    };

    const handleRouteChange = () => {
      const next = resolvePageFromLocation();
      setActivePage(next);
      if (next === 'workspace' && window.location.hash.startsWith('#/workspace')) {
        setCollabRouteParams(parseCollabHashParams(window.location.hash));
      } else if (next === 'workspace' && window.location.search.includes('collab=')) {
        const qs = new URLSearchParams(window.location.search);
        setCollabRouteParams({ workspaceId: qs.get('collab'), inviteCode: qs.get('code') || null });
      }
    };

    window.addEventListener('message', handleMessage);
    window.addEventListener('hashchange', handleRouteChange);
    window.addEventListener('popstate', handleRouteChange);
    return () => {
      unsub();
      window.removeEventListener('message', handleMessage);
      window.removeEventListener('hashchange', handleRouteChange);
      window.removeEventListener('popstate', handleRouteChange);
    };
  }, []);

  // Public catalog listener
  useEffect(() => {
    const q = query(collection(db, 'projects'), orderBy('createdAt', 'desc'), limit(100));
    const unsub = onSnapshot(
      q,
      (snapshot) => {
        const items: ProjectItem[] = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            title: data.title || 'Untitled Project',
            slug: data.slug || d.id,
            summary: data.summary || '',
            category: (data.category as ProjectCategory) || 'Landing Page',
            priceCents: typeof data.priceCents === 'number' ? data.priceCents : 0,
            stackLabel: data.stackLabel || 'HTML · CSS · JS',
            coverImage: data.coverImage || '',
            htmlCode: data.htmlCode || '',
            cssCode: data.cssCode || '',
            jsCode: data.jsCode || '',
            ownerId: data.ownerId || '',
            authorName: data.authorName || 'Creator',
            licenseType: (data.licenseType as LicenseType) || 'Personal Use',
            createdAtMs: data.createdAt?.toMillis?.() || Date.now(),
            updatedAtMs: data.updatedAt?.toMillis?.() || Date.now(),
            viewsCount: typeof data.viewsCount === 'number' ? data.viewsCount : 0,
            downloadsCount: typeof data.downloadsCount === 'number' ? data.downloadsCount : 0,
            isSyncedToCloud: true,
          };
        });
        setCloudProjects(items);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'projects');
      },
    );
    return () => unsub();
  }, []);

  const isAdmin = Boolean(
    user && user.email === ADMIN_EMAIL && user.emailVerified,
  );

  // Private purchases & inquiries listeners (only when auth is ready & user is signed in)
  useEffect(() => {
    if (!authReady || !user) {
      setPurchases([]);
      setInquiries([]);
      return;
    }

    const purchasesQuery = query(
      collection(db, 'purchases'),
      where('buyerId', '==', user.uid),
      limit(100),
    );
    const unsubPurchases = onSnapshot(
      purchasesQuery,
      (snapshot) => {
        const list: PurchaseRecord[] = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            projectId: data.projectId,
            projectTitle: data.projectTitle,
            buyerId: data.buyerId,
            buyerEmail: data.buyerEmail,
            amountCents: data.amountCents,
            licenseKey: data.licenseKey,
            createdAtMs: data.createdAt?.toMillis?.() || Date.now(),
          };
        });
        setPurchases(list.sort((a, b) => b.createdAtMs - a.createdAtMs));
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'purchases');
      },
    );

    const inquiriesQuery = isAdmin
      ? query(collection(db, 'inquiries'), orderBy('createdAt', 'desc'), limit(100))
      : query(
          collection(db, 'inquiries'),
          where('senderId', '==', user.uid),
          limit(100),
        );

    const unsubInquiries = onSnapshot(
      inquiriesQuery,
      (snapshot) => {
        const list: InquiryRecord[] = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            senderId: data.senderId,
            senderName: data.senderName,
            senderEmail: data.senderEmail,
            projectId: data.projectId,
            projectTitle: data.projectTitle,
            budgetRange: data.budgetRange,
            timeline: data.timeline,
            details: data.details,
            customCodeSnippet: data.customCodeSnippet || '',
            status: data.status || 'New',
            createdAtMs: data.createdAt?.toMillis?.() || Date.now(),
            updatedAtMs: data.updatedAt?.toMillis?.() || Date.now(),
          };
        });
        setInquiries(list.sort((a, b) => b.createdAtMs - a.createdAtMs));
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'inquiries');
      },
    );

    return () => {
      unsubPurchases();
      unsubInquiries();
    };
  }, [authReady, user, isAdmin]);

  // Public Community posts listener + per-user liked posts listener
  useEffect(() => {
    const postsQuery = query(
      collection(db, 'communityPosts'),
      orderBy('createdAt', 'desc'),
      limit(60),
    );
    const unsub = onSnapshot(
      postsQuery,
      (snapshot) => {
        const items: CommunityPostRecord[] = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            authorId: data.authorId || '',
            authorName: data.authorName || 'Creator',
            authorPhoto: data.authorPhoto || '',
            topic: (data.topic as CommunityTopic) || 'Showcase',
            title: data.title || '',
            body: data.body || '',
            projectId: data.projectId || 'none',
            projectTitle: data.projectTitle || '',
            codeSnippet: data.codeSnippet || '',
            likesCount: typeof data.likesCount === 'number' ? data.likesCount : 0,
            repliesCount: typeof data.repliesCount === 'number' ? data.repliesCount : 0,
            createdAtMs: data.createdAt?.toMillis?.() || Date.now(),
            updatedAtMs: data.updatedAt?.toMillis?.() || Date.now(),
          };
        });
        setCommunityPosts(items);
        setCommunityLoading(false);
      },
      (error) => {
        setCommunityLoading(false);
        handleFirestoreError(error, OperationType.LIST, 'communityPosts');
      },
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!authReady || !user || !user.emailVerified) {
      setLikedPostIds(new Set());
      return;
    }
    const likesQuery = query(
      collection(db, 'users', user.uid, 'communityLikes'),
      where('userId', '==', user.uid),
      limit(200),
    );
    const unsub = onSnapshot(
      likesQuery,
      (snapshot) => {
        const next = new Set<string>();
        for (const d of snapshot.docs) {
          next.add(d.id);
        }
        setLikedPostIds(next);
      },
      (error) => {
        handleFirestoreError(
          error,
          OperationType.LIST,
          `users/${user.uid}/communityLikes`,
        );
      },
    );
    return () => unsub();
  }, [authReady, user]);

  // Project version history listener (when editing an owned/admin cloud project in Workbench)
  const activeWorkbenchId = workbenchProject?.id || null;
  const activeWorkbenchCloud = Boolean(workbenchProject?.isSyncedToCloud);
  const activeWorkbenchOwner = workbenchProject?.ownerId || '';

  useEffect(() => {
    if (
      !authReady ||
      !user ||
      !activeWorkbenchId ||
      !activeWorkbenchCloud ||
      (!isAdmin && activeWorkbenchOwner !== user.uid)
    ) {
      setProjectVersions([]);
      setVersionsLoading(false);
      return;
    }

    setVersionsLoading(true);
    const versionsCol = collection(db, 'projects', activeWorkbenchId, 'versions');
    const versionsQuery = isAdmin
      ? query(versionsCol, orderBy('versionNumber', 'desc'), limit(50))
      : query(versionsCol, where('ownerId', '==', user.uid), limit(50));

    const unsub = onSnapshot(
      versionsQuery,
      (snapshot) => {
        const items: ProjectVersionRecord[] = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            projectId: data.projectId || activeWorkbenchId,
            ownerId: data.ownerId || '',
            authorName: data.authorName || 'Creator',
            label: data.label || 'Saved snapshot',
            versionNumber: typeof data.versionNumber === 'number' ? data.versionNumber : 1,
            htmlCode: data.htmlCode || '',
            cssCode: data.cssCode || '',
            jsCode: data.jsCode || '',
            createdAtMs: data.createdAt?.toMillis?.() || Date.now(),
          };
        });
        items.sort((a, b) => b.versionNumber - a.versionNumber || b.createdAtMs - a.createdAtMs);
        setProjectVersions(items);
        setVersionsLoading(false);
      },
      (error) => {
        setVersionsLoading(false);
        handleFirestoreError(error, OperationType.LIST, `projects/${activeWorkbenchId}/versions`);
      },
    );

    return () => unsub();
  }, [authReady, user, isAdmin, activeWorkbenchId, activeWorkbenchCloud, activeWorkbenchOwner]);

  const cleanedLegacyUploadsRef = useRef<Set<string>>(new Set());

  const isLegacyRemovedUpload = (project: ProjectItem) => {
    const preCoverCutoffMs = Date.UTC(2026, 11, 1, 15, 0, 0);
    if (project.coverImage || project.createdAtMs >= preCoverCutoffMs) return false;
    const normalizedSlug = project.slug.trim().toLowerCase();
    const normalizedTitle = project.title.trim().toLowerCase();
    return (
      normalizedSlug === 'dinedge' ||
      normalizedSlug === 'arambagh-high-school' ||
      normalizedTitle === 'dinedge' ||
      normalizedTitle === 'arambagh high school'
    );
  };

  useEffect(() => {
    if (!authReady || !user || !user.emailVerified || cloudProjects.length === 0) return;
    for (const proj of cloudProjects) {
      if (!isLegacyRemovedUpload(proj)) continue;
      if (!isAdmin && proj.ownerId !== user.uid) continue;
      if (cleanedLegacyUploadsRef.current.has(proj.id)) continue;
      cleanedLegacyUploadsRef.current.add(proj.id);
      void deleteDoc(doc(db, 'projects', proj.id)).catch(() => undefined);
    }
  }, [authReady, user, isAdmin, cloudProjects]);

  // Cloud catalog projects with local metric deltas (exclude legacy demo starter IDs & removed pre-cover uploads)
  const allProjects = useMemo(() => {
    const legacyStarterIds = new Set([
      'monograph-studio',
      'kanso-storefront',
      'ledger-finance',
      'northstar-saas',
    ]);
    return cloudProjects
      .filter((p) => !legacyStarterIds.has(p.id) && !isLegacyRemovedUpload(p))
      .map((project) => {
        const delta = localProjectMetrics[project.id];
        const baseViews = typeof project.viewsCount === 'number' ? project.viewsCount : 0;
        const baseDownloads =
          typeof project.downloadsCount === 'number' ? project.downloadsCount : 0;
        if (!delta) {
          return {
            ...project,
            viewsCount: baseViews,
            downloadsCount: baseDownloads,
          };
        }
        return {
          ...project,
          viewsCount: baseViews + delta.views,
          downloadsCount: baseDownloads + delta.downloads,
        };
      });
  }, [cloudProjects, localProjectMetrics]);

  const combinedPurchases = useMemo(() => {
    const map = new Map<string, PurchaseRecord>();
    for (const lp of localPurchases) map.set(lp.projectId, lp);
    for (const cp of purchases) map.set(cp.projectId, cp);
    return Array.from(map.values()).sort((a, b) => b.createdAtMs - a.createdAtMs);
  }, [purchases, localPurchases]);

  const ownedProjectIds = useMemo(
    () => new Set(combinedPurchases.map((p) => p.projectId)),
    [combinedPurchases],
  );

  const myUploadedProjects = useMemo(() => {
    if (!user) return [];
    const visible = cloudProjects.filter((p) => !isLegacyRemovedUpload(p));
    if (isAdmin) return visible;
    return visible.filter((p) => p.ownerId === user.uid);
  }, [cloudProjects, user, isAdmin]);

  const myContributions = useMemo(() => {
    if (!user) return [];
    return communityPosts.filter((p) => p.authorId === user.uid);
  }, [communityPosts, user]);

  const savedWorkCount = useMemo(
    () => (profileMenuOpen || libraryOpen ? readSavedWorkHistory().length : 0),
    [profileMenuOpen, libraryOpen],
  );

  // Auth handlers
  const handleSignIn = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Sign-in was cancelled.');
    }
  };

  const handleSignOut = async () => {
    await signOut(auth).catch(() => undefined);
    if (emailAuthSession) {
      await fetch('/api/otp/clear', {
        method: 'POST',
        credentials: 'include',
        headers: { 'X-Requested-With': 'LostAtom' },
      }).catch(() => undefined);
      setEmailAuthSession(null);
    }
    setLibraryOpen(false);
    showToast('Signed out.');
  };

  const handleSignOutEmailOnly = async () => {
    await fetch('/api/otp/clear', {
      method: 'POST',
      credentials: 'include',
      headers: { 'X-Requested-With': 'LostAtom' },
    }).catch(() => undefined);
    setEmailAuthSession(null);
    setProfileMenuOpen(false);
    showToast('Signed out.');
  };

  const handleConnectGitHub = async () => {
    setGithubTokenError(null);
    setGithubCopiedCallback(false);
    try {
      const data = await fetchGitHubAuthUrl();
      const cbUrl = data.callbackUrl || githubStatus?.callbackUrl || `${window.location.origin}/auth/github/callback`;
      if (!data.url) {
        setGithubShowOAuthInfo(false);
        setGithubSetupCallback(cbUrl);
        return;
      }
      const popup = window.open(data.url, 'github_oauth_popup', 'width=600,height=700');
      if (!popup) {
        showToast('Popup blocked — connect using a Personal Access Token instead.');
        setGithubShowOAuthInfo(false);
        setGithubSetupCallback(cbUrl);
        return;
      }
      // Fallback poll in case browser strips window.opener across redirects
      const startedAt = Date.now();
      const timer = window.setInterval(() => {
        if (popup.closed || Date.now() - startedAt > 5 * 60 * 1000) {
          window.clearInterval(timer);
          void refreshGitHubConnection();
        }
      }, 650);
    } catch {
      setGithubShowOAuthInfo(false);
      setGithubSetupCallback(githubStatus?.callbackUrl || `${window.location.origin}/auth/github/callback`);
    }
  };

  const handleConnectGitHubToken = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = githubTokenInput.trim();
    if (!token) {
      setGithubTokenError('Paste a GitHub Personal Access Token first.');
      return;
    }
    setGithubTokenSubmitting(true);
    setGithubTokenError(null);
    try {
      const res = await connectGitHubWithToken(token);
      setGithubTokenInput('');
      setGithubSetupCallback(null);
      await refreshGitHubConnection();
      showToast(res.user?.login ? `GitHub connected (@${res.user.login}).` : 'GitHub account connected.');
    } catch (err) {
      setGithubTokenError(err instanceof Error ? err.message : 'Unable to connect GitHub.');
    } finally {
      setGithubTokenSubmitting(false);
    }
  };

  const handleDisconnectGitHub = async () => {
    try {
      await disconnectGitHub();
      setGithubStatus((prev) => (prev ? { ...prev, connected: false, user: null } : null));
      setGithubRepos([]);
      showToast('GitHub disconnected.');
    } catch {
      showToast('Unable to disconnect GitHub.');
    }
  };


  // Publish new project (creates project + initial v1 snapshot in versions subcollection)
  const handlePublishProject = async (payload: {
    title: string;
    summary: string;
    category: ProjectCategory;
    priceCents: number;
    stackLabel: string;
    licenseType: LicenseType;
    coverImage?: string;
    htmlCode: string;
    cssCode: string;
    jsCode: string;
  }) => {
    if (!user) throw new Error('Sign in first to publish.');
    const baseSlug = slugify(payload.title);
    const id = `${baseSlug.slice(0, 60)}-${Date.now().toString(36)}`;
    const path = `projects/${id}`;
    const authorName = (user.displayName || user.email?.split('@')[0] || 'Creator').slice(0, 80);
    const versionId = `v1-${Date.now().toString(36)}`;
    const safeCoverImage =
      typeof payload.coverImage === 'string' &&
      (payload.coverImage.startsWith('data:image/') || payload.coverImage.startsWith('https://'))
        ? payload.coverImage.slice(0, 250000)
        : '';

    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'projects', id), {
        title: payload.title,
        slug: baseSlug,
        summary: payload.summary,
        category: payload.category,
        priceCents: payload.priceCents,
        stackLabel: payload.stackLabel,
        coverImage: safeCoverImage,
        htmlCode: payload.htmlCode,
        cssCode: payload.cssCode,
        jsCode: payload.jsCode,
        ownerId: user.uid,
        authorName,
        licenseType: payload.licenseType,
        viewsCount: 0,
        downloadsCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'projects', id, 'versions', versionId), {
        projectId: id,
        ownerId: user.uid,
        authorName,
        label: 'Initial publish',
        versionNumber: 1,
        htmlCode: payload.htmlCode.slice(0, 200000),
        cssCode: payload.cssCode.slice(0, 100000),
        jsCode: payload.jsCode.slice(0, 100000),
        createdAt: serverTimestamp(),
      });
      await batch.commit();
      showToast(`Published "${payload.title}" to catalog.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  };

  // Save edits to an owned cloud project & record immutable snapshot in versions subcollection
  const handleSaveCloudProject = async (
    project: ProjectItem,
    html: string,
    css: string,
    js: string,
    note?: string,
  ) => {
    if (!user) return;
    if (!project.isSyncedToCloud && !isAdmin) return;
    const path = `projects/${project.id}`;
    const safeHtml = html.slice(0, 200000);
    const safeCss = css.slice(0, 100000);
    const safeJs = js.slice(0, 100000);
    const authorName = (user.displayName || user.email?.split('@')[0] || 'Creator').slice(0, 80);
    const targetOwnerId = project.isSyncedToCloud ? project.ownerId : user.uid;

    try {
      const batch = writeBatch(db);
      if (!project.isSyncedToCloud) {
        batch.set(doc(db, 'projects', project.id), {
          title: project.title.slice(0, 100),
          slug: project.slug.slice(0, 100),
          summary: project.summary.slice(0, 320),
          category: project.category,
          priceCents: project.priceCents,
          stackLabel: project.stackLabel.slice(0, 60),
          coverImage: project.coverImage.slice(0, 300),
          htmlCode: safeHtml,
          cssCode: safeCss,
          jsCode: safeJs,
          ownerId: targetOwnerId,
          authorName: project.authorName.slice(0, 80) || authorName,
          licenseType: project.licenseType,
          viewsCount: 0,
          downloadsCount: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.update(doc(db, 'projects', project.id), {
          htmlCode: safeHtml,
          cssCode: safeCss,
          jsCode: safeJs,
          updatedAt: serverTimestamp(),
        });
      }

      const maxVersion = projectVersions.reduce(
        (max, v) => Math.max(max, v.versionNumber),
        0,
      );
      let nextVersionNumber = maxVersion + 1;
      const stamp = Date.now().toString(36);

      // Capture pre-edit baseline as v1 if no snapshots exist yet
      const hasChangesFromSaved =
        safeHtml !== project.htmlCode ||
        safeCss !== project.cssCode ||
        safeJs !== project.jsCode;

      if (projectVersions.length === 0 && hasChangesFromSaved && project.htmlCode.trim()) {
        batch.set(doc(db, 'projects', project.id, 'versions', `v1-${stamp}-base`), {
          projectId: project.id,
          ownerId: targetOwnerId,
          authorName: project.authorName.slice(0, 80) || authorName,
          label: 'Initial baseline',
          versionNumber: 1,
          htmlCode: project.htmlCode.slice(0, 200000),
          cssCode: project.cssCode.slice(0, 100000),
          jsCode: project.jsCode.slice(0, 100000),
          createdAt: serverTimestamp(),
        });
        nextVersionNumber = 2;
      }

      const cleanLabel = (note || '').trim().slice(0, 120) || 'Saved Workbench edit';
      batch.set(
        doc(db, 'projects', project.id, 'versions', `v${nextVersionNumber}-${stamp}`),
        {
          projectId: project.id,
          ownerId: targetOwnerId,
          authorName,
          label: cleanLabel,
          versionNumber: nextVersionNumber,
          htmlCode: safeHtml,
          cssCode: safeCss,
          jsCode: safeJs,
          createdAt: serverTimestamp(),
        },
      );

      await batch.commit();

      setWorkbenchProject((prev) =>
        prev && prev.id === project.id
          ? {
              ...prev,
              ownerId: targetOwnerId,
              isSyncedToCloud: true,
              htmlCode: safeHtml,
              cssCode: safeCss,
              jsCode: safeJs,
            }
          : prev,
      );
      showToast(`Saved v${nextVersionNumber} snapshot to catalog.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  // Roll back a project to a stored version snapshot and log the restore in versions
  const handleRollbackVersion = async (
    project: ProjectItem,
    version: ProjectVersionRecord,
  ) => {
    if (!user || !project.isSyncedToCloud) return;
    const path = `projects/${project.id}`;
    const safeHtml = version.htmlCode.slice(0, 200000);
    const safeCss = version.cssCode.slice(0, 100000);
    const safeJs = version.jsCode.slice(0, 100000);
    const authorName = (user.displayName || user.email?.split('@')[0] || 'Creator').slice(0, 80);
    const maxVersion = projectVersions.reduce(
      (max, v) => Math.max(max, v.versionNumber),
      0,
    );
    const nextVersionNumber = maxVersion + 1;
    const restoreVersionId = `v${nextVersionNumber}-${Date.now().toString(36)}`;

    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'projects', project.id), {
        htmlCode: safeHtml,
        cssCode: safeCss,
        jsCode: safeJs,
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'projects', project.id, 'versions', restoreVersionId), {
        projectId: project.id,
        ownerId: project.ownerId,
        authorName,
        label: `Restored v${version.versionNumber}`.slice(0, 120),
        versionNumber: nextVersionNumber,
        htmlCode: safeHtml,
        cssCode: safeCss,
        jsCode: safeJs,
        createdAt: serverTimestamp(),
      });
      await batch.commit();

      setWorkbenchProject((prev) =>
        prev && prev.id === project.id
          ? { ...prev, htmlCode: safeHtml, cssCode: safeCss, jsCode: safeJs }
          : prev,
      );
      showToast(`Rolled back to v${version.versionNumber}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  // Delete cloud project
  const handleDeleteProject = async (projectId: string) => {
    const path = `projects/${projectId}`;
    try {
      await deleteDoc(doc(db, 'projects', projectId));
      showToast('Project removed from catalog.');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  // Confirm license purchase
  const handleConfirmPurchase = async (project: ProjectItem): Promise<string> => {
    if (!user) throw new Error('Please sign in first.');
    const licenseKey = generateLicenseKey(project.slug);

    if (project.isSyncedToCloud) {
      const purchaseId = `${user.uid.slice(0, 24)}_${project.id.slice(0, 48)}_${Date.now().toString(36)}`;
      const path = `purchases/${purchaseId}`;
      try {
        await setDoc(doc(db, 'purchases', purchaseId), {
          projectId: project.id,
          projectTitle: project.title,
          buyerId: user.uid,
          buyerEmail: user.email || 'verified-user@lostatom.local',
          amountCents: project.priceCents,
          licenseKey,
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    } else {
      const record: PurchaseRecord = {
        id: `local-${Date.now()}`,
        projectId: project.id,
        projectTitle: project.title,
        buyerId: user.uid,
        buyerEmail: user.email || '',
        amountCents: project.priceCents,
        licenseKey,
        createdAtMs: Date.now(),
      };
      const updated = [record, ...localPurchases];
      setLocalPurchases(updated);
      try {
        localStorage.setItem('draftline-local-licenses', JSON.stringify(updated));
      } catch {
        // ignore storage quota errors
      }
    }

    return licenseKey;
  };

  // Community post, like, and reply handlers
  const handleCreateCommunityPost = async (payload: {
    topic: CommunityTopic;
    title: string;
    body: string;
    projectId: string;
    projectTitle: string;
    codeSnippet: string;
  }) => {
    if (!user) throw new Error('Please sign in first.');
    if (!user.emailVerified) throw new Error('A verified Google account is required to post.');
    const postId = `post_${user.uid.slice(0, 16)}_${Date.now().toString(36)}`;
    const path = `communityPosts/${postId}`;
    const authorName = (user.displayName || user.email?.split('@')[0] || 'Creator').slice(0, 80);
    const authorPhoto = (user.photoURL || '').slice(0, 500);
    try {
      await setDoc(doc(db, 'communityPosts', postId), {
        authorId: user.uid,
        authorName,
        authorPhoto,
        topic: payload.topic,
        title: payload.title.slice(0, 120),
        body: payload.body.slice(0, 3000),
        projectId: payload.projectId || 'none',
        projectTitle: payload.projectTitle.slice(0, 100),
        codeSnippet: payload.codeSnippet.slice(0, 20000),
        likesCount: 0,
        repliesCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      showToast('Posted to Community.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  };

  const handleToggleCommunityLike = async (post: CommunityPostRecord) => {
    if (!user) return;
    if (!user.emailVerified) {
      showToast('Verify your email to upvote posts.');
      return;
    }
    const alreadyLiked = likedPostIds.has(post.id);
    const likeRef = doc(db, 'users', user.uid, 'communityLikes', post.id);
    const postRef = doc(db, 'communityPosts', post.id);
    try {
      const batch = writeBatch(db);
      if (alreadyLiked) {
        batch.delete(likeRef);
        batch.update(postRef, { likesCount: increment(-1) });
      } else {
        batch.set(likeRef, {
          postId: post.id,
          userId: user.uid,
          createdAt: serverTimestamp(),
        });
        batch.update(postRef, { likesCount: increment(1) });
      }
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `communityPosts/${post.id}`);
    }
  };

  const handleDeleteCommunityPost = async (postId: string) => {
    if (!user) return;
    const path = `communityPosts/${postId}`;
    try {
      await deleteDoc(doc(db, 'communityPosts', postId));
      showToast('Post deleted.');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  const handleCreateCommunityReply = async (postId: string, body: string) => {
    if (!user) return;
    if (!user.emailVerified) {
      showToast('Verify your email to post replies.');
      return;
    }
    const replyId = `rep_${user.uid.slice(0, 16)}_${Date.now().toString(36)}`;
    const authorName = (user.displayName || user.email?.split('@')[0] || 'Creator').slice(0, 80);
    const authorPhoto = (user.photoURL || '').slice(0, 500);
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'communityPosts', postId, 'replies', replyId), {
        postId,
        authorId: user.uid,
        authorName,
        authorPhoto,
        body: body.slice(0, 1500),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'communityPosts', postId), {
        repliesCount: increment(1),
      });
      await batch.commit();
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.CREATE,
        `communityPosts/${postId}/replies/${replyId}`,
      );
    }
  };

  const handleDeleteCommunityReply = async (postId: string, replyId: string) => {
    if (!user) return;
    try {
      const batch = writeBatch(db);
      batch.delete(doc(db, 'communityPosts', postId, 'replies', replyId));
      batch.update(doc(db, 'communityPosts', postId), {
        repliesCount: increment(-1),
      });
      await batch.commit();
      showToast('Reply deleted.');
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.DELETE,
        `communityPosts/${postId}/replies/${replyId}`,
      );
    }
  };

  const handleOpenSavedWork = (entry: SavedWorkHistoryItem) => {
    const primary = derivePrimaryCodeFromFiles(entry.files);
    const virtualProject: ProjectItem = {
      id: `saved-${entry.storageId}`,
      title: entry.title,
      slug: slugify(entry.title),
      summary: entry.sourceLabel,
      category: 'Landing Page',
      priceCents: 0,
      stackLabel: 'HTML · CSS · JS',
      coverImage: '',
      htmlCode: primary.htmlCode,
      cssCode: primary.cssCode,
      jsCode: primary.jsCode,
      ownerId: user?.uid || 'local',
      authorName: user?.displayName || 'Workspace',
      licenseType: 'Personal Use',
      createdAtMs: entry.updatedAtMs,
      updatedAtMs: entry.updatedAtMs,
      isSyncedToCloud: false,
      files: entry.files,
    };
    setWorkspaceInitialProject(virtualProject);
    setWorkbenchProject(null);
    navigateTo('workspace');
  };

  return (
    <div
      onContextMenu={(e) => {
        if (activePage === 'workspace' || activePage === 'linux') return;
        const target = e.target as HTMLElement | null;
        if (target?.closest('select, [contenteditable="true"], a')) return;
        const editable = target?.closest('input, textarea') as
          | HTMLInputElement
          | HTMLTextAreaElement
          | null;
        if (
          editable &&
          editable instanceof HTMLInputElement &&
          ['button', 'submit', 'checkbox', 'radio', 'file', 'color', 'range'].includes(
            editable.type,
          )
        ) {
          return;
        }
        e.preventDefault();
        const selectedText = editable
          ? editable.value.slice(editable.selectionStart ?? 0, editable.selectionEnd ?? 0)
          : window.getSelection()?.toString() || '';
        const menuW = 208;
        const menuH = 228;
        const x = Math.max(8, Math.min(e.clientX, window.innerWidth - menuW - 8));
        const y = Math.max(8, Math.min(e.clientY, window.innerHeight - menuH - 8));
        setAppContextMenu({ x, y, selectedText, targetEditable: editable });
      }}
      className={`${
        activePage === 'home'
          ? 'relative min-h-screen md:h-[100dvh] md:overflow-hidden flex flex-col'
          : 'min-h-screen flex flex-col'
      } bg-[#F8FAFC] ${
        activePage === 'home' || darkSurface === 'black' ? 'dark:bg-black' : 'dark:bg-[#020307]'
      } text-slate-950 dark:text-slate-100 transition-colors duration-150`}
    >
      {/* Homepage Top-Viewport Full-Bleed Cosmic Atom Background */}
      {activePage === 'home' && (
        <div
          aria-hidden="true"
          className="pointer-events-none select-none absolute top-0 inset-x-0 h-[100dvh] overflow-hidden z-0"
        >
          <CosmicAtomHeroBackdrop darkSurface={darkSurface} />
        </div>
      )}

      {/* Strict 3-Zone Boxed Top Bar (hidden on standalone Workspace and Linux views) */}
      {activePage !== 'workspace' && activePage !== 'linux' && (
        <header
          className={`sticky top-0 z-40 shrink-0 bg-[#F8FAFC]/90 ${
            darkSurface === 'black' || activePage === 'home'
              ? 'dark:bg-black/95'
              : 'dark:bg-[#050507]/95'
          } backdrop-blur-md border-b border-zinc-200/80 dark:border-white/[0.08]`}
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-[68px] flex items-center justify-between gap-3 lg:gap-5">
            {/* Zone 1: Boxed Brand Logo Mark + Vertical Divider + Lost Atom */}
            <div className="flex items-center shrink-0 min-w-0">
              <button
                type="button"
                onClick={() => navigateTo('home')}
                className="group h-10 px-3.5 inline-flex items-center gap-3 whitespace-nowrap shrink-0 cursor-pointer rounded-xl border border-zinc-200 dark:border-white/[0.16] bg-white/95 dark:bg-[#050507] hover:border-zinc-300 dark:hover:border-white/[0.34] transition-all duration-150 focus:outline-none"
              >
                <LostAtomLogoMark className="w-[24px] h-[24px] transition-transform duration-200 group-hover:scale-[1.04]" />
                <span
                  aria-hidden="true"
                  className="h-4 w-px bg-zinc-300 dark:bg-white/[0.16]"
                />
                <LostAtomWordmark className="text-[15px]" />
              </button>
            </div>

            {/* Zone 2: Boxed Icon + Label Navigation Tabs */}
            <nav
              aria-label="Primary navigation"
              className="hidden md:flex items-center justify-center gap-2 shrink-0"
            >
              {(
                [
                  {
                    id: 'home',
                    label: 'Home',
                    icon: <Home className="w-4 h-4 shrink-0" strokeWidth={1.8} />,
                    onClick: () => navigateTo('home'),
                  },
                  {
                    id: 'linux',
                    label: 'Linux',
                    icon: <LinuxTuxIcon className="w-4 h-4 shrink-0" />,
                    onClick: () => navigateTo('linux'),
                  },
                  {
                    id: 'workspace',
                    label: 'Open Workspace',
                    icon: <Code2 className="w-4 h-4 shrink-0" strokeWidth={1.8} />,
                    onClick: () => navigateTo('workspace'),
                  },
                  {
                    id: 'community',
                    label: 'Community',
                    icon: <Users className="w-4 h-4 shrink-0" strokeWidth={1.8} />,
                    onClick: () => navigateTo('community'),
                  },
                  {
                    id: 'about',
                    label: 'About',
                    icon: <Info className="w-4 h-4 shrink-0" strokeWidth={1.8} />,
                    onClick: () => navigateTo('about'),
                  },
                ] as const
              ).map((tab) => {
                const isHighlighted = activePage === tab.id;
                return (
                  <a
                    key={tab.id}
                    href={PAGE_SEO[tab.id].path}
                    onClick={(e) => {
                      if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                        e.preventDefault();
                        tab.onClick();
                      }
                    }}
                    className={`h-10 px-3.5 rounded-xl border text-[13px] font-medium inline-flex items-center justify-center gap-2 transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                      isHighlighted
                        ? 'bg-zinc-950 text-white border-zinc-950 dark:bg-[#141417] dark:text-white dark:border-white/[0.52] shadow-[0_0_0_1px_rgba(255,255,255,0.06)_inset]'
                        : 'bg-white/95 dark:bg-[#050507] border-zinc-200 dark:border-white/[0.14] text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-[#0d0d10] hover:border-zinc-300 dark:hover:border-white/[0.3]'
                    }`}
                  >
                    {tab.icon}
                    <span>{tab.label}</span>
                  </a>
                );
              })}
            </nav>

            {/* Zone 3: Boxed Search + Theme Toggle + Login Action */}
            <div className="flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  navigateTo('community');
                  window.setTimeout(() => {
                    document.getElementById('community-search-input')?.focus();
                  }, 80);
                }}
                title="Search community posts"
                aria-label="Search community posts"
                className="w-10 h-10 inline-flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white rounded-xl border border-zinc-200 dark:border-white/[0.14] bg-white/95 dark:bg-[#050507] hover:bg-zinc-100 dark:hover:bg-[#0d0d10] hover:border-zinc-300 dark:hover:border-white/[0.3] transition-colors cursor-pointer"
              >
                <Search className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={toggleTheme}
                title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
                aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
                className="w-10 h-10 inline-flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white rounded-xl border border-zinc-200 dark:border-white/[0.14] bg-white/95 dark:bg-[#050507] hover:bg-zinc-100 dark:hover:bg-[#0d0d10] hover:border-zinc-300 dark:hover:border-white/[0.3] transition-colors cursor-pointer"
              >
                <ThemeContrastIcon
                  className={`w-4 h-4 transition-transform duration-200 ${
                    theme === 'dark' ? 'rotate-180' : 'rotate-0'
                  }`}
                />
              </button>

              {user ? (
                <div ref={profileMenuRef} className="relative">
                  <button
                    type="button"
                    onClick={() => setProfileMenuOpen((v) => !v)}
                    aria-expanded={profileMenuOpen}
                    aria-haspopup="menu"
                    title={`${user.displayName || user.email || 'Account'} · ${
                      isAdmin ? 'Studio Owner' : 'Creator Profile'
                    }`}
                    className="h-10 inline-flex items-center gap-2 pl-2 pr-3.5 text-[13px] font-medium text-zinc-900 dark:text-white bg-white/95 dark:bg-[#050507] hover:bg-zinc-100 dark:hover:bg-[#0d0d10] border border-zinc-200 dark:border-white/[0.16] hover:border-zinc-300 dark:hover:border-white/[0.34] rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {user.photoURL ? (
                      <img
                        src={user.photoURL}
                        alt={user.displayName || 'Profile avatar'}
                        referrerPolicy="no-referrer"
                        className="w-5 h-5 rounded-full object-cover border border-zinc-200 dark:border-white/20 shrink-0"
                      />
                    ) : (
                      <span className="w-5 h-5 rounded-full bg-zinc-950 dark:bg-zinc-100 text-white dark:text-zinc-950 text-[10px] font-semibold flex items-center justify-center shrink-0">
                        {(user.displayName || user.email || 'U').charAt(0).toUpperCase()}
                      </span>
                    )}
                    <span className="hidden sm:inline max-w-[112px] truncate">
                      {user.displayName?.split(' ')[0] || user.email?.split('@')[0] || 'Profile'}
                    </span>
                    <ChevronDown className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                  </button>

                  {profileMenuOpen && (
                    <div
                      role="menu"
                      className="animate-ui-pop absolute right-0 mt-2 w-[264px] bg-white/95 dark:bg-[#0C0C0F]/95 backdrop-blur-xl border border-zinc-200/90 dark:border-white/[0.1] rounded-xl shadow-[0_20px_50px_-12px_rgba(0,0,0,0.55)] p-1.5 z-50"
                    >
                      <div className="px-2.5 py-2.5 flex items-center gap-3">
                        {user.photoURL ? (
                          <img
                            src={user.photoURL}
                            alt={user.displayName || 'Profile avatar'}
                            referrerPolicy="no-referrer"
                            className="w-8 h-8 rounded-full object-cover ring-1 ring-black/10 dark:ring-white/[0.14] shrink-0"
                          />
                        ) : (
                          <span className="w-8 h-8 rounded-full bg-zinc-950 dark:bg-zinc-100 text-white dark:text-zinc-950 text-xs font-semibold flex items-center justify-center shrink-0">
                            {(user.displayName || user.email || 'U').charAt(0).toUpperCase()}
                          </span>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[13px] font-semibold tracking-[-0.01em] text-zinc-950 dark:text-white truncate leading-tight">
                              {user.displayName || 'Account'}
                            </span>
                            <span className="text-[10.5px] font-medium text-zinc-400 dark:text-zinc-500 shrink-0">
                              {isAdmin ? 'Owner' : 'Creator'}
                            </span>
                          </div>
                          {user.email && (
                            <div className="text-[11.5px] text-zinc-500 dark:text-zinc-400 truncate mt-0.5 leading-tight">
                              {user.email}
                            </div>
                          )}
                          {githubStatus?.connected && githubStatus.user && (
                            <div className="text-[11px] font-mono text-zinc-400 dark:text-zinc-500 truncate mt-1">
                              GitHub · @{githubStatus.user.login}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="my-1 border-t border-zinc-200/80 dark:border-white/[0.08]" />

                      <div className="space-y-0.5">
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setProfileMenuOpen(false);
                            setLibraryOpen(true);
                          }}
                          className="group w-full px-2.5 py-2 rounded-lg text-left text-[12.5px] font-medium text-zinc-700 dark:text-zinc-200 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100/90 dark:hover:bg-white/[0.07] flex items-center justify-between gap-2 transition-colors cursor-pointer"
                        >
                          <span className="flex items-center gap-2.5">
                            <Layers
                              className="w-3.5 h-3.5 text-zinc-400 dark:text-zinc-500 group-hover:text-zinc-900 dark:group-hover:text-zinc-200 transition-colors shrink-0"
                              strokeWidth={1.75}
                            />
                            <span>My History</span>
                          </span>
                          <span className="text-[11px] font-mono tabular-nums text-zinc-400 dark:text-zinc-500">
                            {savedWorkCount + myUploadedProjects.length + myContributions.length}
                          </span>
                        </button>

                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => navigateTo('workspace')}
                          className="group w-full px-2.5 py-2 rounded-lg text-left text-[12.5px] font-medium text-zinc-700 dark:text-zinc-200 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100/90 dark:hover:bg-white/[0.07] flex items-center gap-2.5 transition-colors cursor-pointer"
                        >
                          <Code2
                            className="w-3.5 h-3.5 text-zinc-400 dark:text-zinc-500 group-hover:text-zinc-900 dark:group-hover:text-zinc-200 transition-colors shrink-0"
                            strokeWidth={1.75}
                          />
                          <span>Open Workspace</span>
                        </button>

                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => navigateTo('linux')}
                          className="group w-full px-2.5 py-2 rounded-lg text-left text-[12.5px] font-medium text-zinc-700 dark:text-zinc-200 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100/90 dark:hover:bg-white/[0.07] flex items-center gap-2.5 transition-colors cursor-pointer"
                        >
                          <Terminal
                            className="w-3.5 h-3.5 text-zinc-400 dark:text-zinc-500 group-hover:text-zinc-900 dark:group-hover:text-zinc-200 transition-colors shrink-0"
                            strokeWidth={1.75}
                          />
                          <span>Online Linux</span>
                        </button>
                      </div>

                      <div className="my-1 border-t border-zinc-200/80 dark:border-white/[0.08]" />

                      <button
                        type="button"
                        role="menuitem"
                        onClick={async () => {
                          setProfileMenuOpen(false);
                          await handleSignOut();
                        }}
                        className="group w-full px-2.5 py-2 rounded-lg text-left text-[12.5px] font-medium text-zinc-600 dark:text-zinc-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50/80 dark:hover:bg-red-500/[0.1] flex items-center gap-2.5 transition-colors cursor-pointer"
                      >
                        <LogOut className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                        <span>Sign out</span>
                      </button>
                    </div>
                  )}
                </div>
              ) : emailAuthSession ? (
                <div ref={profileMenuRef} className="relative">
                  <button
                    type="button"
                    onClick={() => setProfileMenuOpen((v) => !v)}
                    aria-expanded={profileMenuOpen}
                    aria-haspopup="menu"
                    title={`${emailAuthSession.email} · Verified via Email OTP`}
                    className="h-10 inline-flex items-center gap-2 pl-2 pr-3.5 text-[13px] font-medium text-zinc-900 dark:text-white bg-white/95 dark:bg-[#050507] hover:bg-zinc-100 dark:hover:bg-[#0d0d10] border border-zinc-200 dark:border-white/[0.16] hover:border-zinc-300 dark:hover:border-white/[0.34] rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span className="w-5 h-5 rounded-full bg-zinc-950 dark:bg-zinc-100 text-white dark:text-zinc-950 text-[10px] font-semibold flex items-center justify-center shrink-0">
                      {emailAuthSession.email.charAt(0).toUpperCase()}
                    </span>
                    <span className="hidden sm:inline max-w-[120px] truncate">
                      {emailAuthSession.email.split('@')[0]}
                    </span>
                    <ChevronDown className="w-3 h-3 text-zinc-400 shrink-0" />
                  </button>

                  {profileMenuOpen && (
                    <div
                      role="menu"
                      className="animate-ui-pop absolute right-0 mt-2 w-[264px] bg-white/95 dark:bg-[#0C0C0F]/95 backdrop-blur-xl border border-zinc-200/90 dark:border-white/[0.1] rounded-xl shadow-[0_20px_50px_-12px_rgba(0,0,0,0.55)] p-1.5 z-50"
                    >
                      <div className="px-2.5 py-2.5 flex items-center gap-3">
                        <span className="w-8 h-8 rounded-full bg-zinc-950 dark:bg-zinc-100 text-white dark:text-zinc-950 text-xs font-semibold flex items-center justify-center shrink-0">
                          {emailAuthSession.email.charAt(0).toUpperCase()}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[13px] font-semibold tracking-[-0.01em] text-zinc-950 dark:text-white truncate leading-tight">
                              {emailAuthSession.email.split('@')[0]}
                            </span>
                            <span className="text-[10.5px] font-medium text-emerald-600 dark:text-emerald-400 shrink-0">
                              Verified
                            </span>
                          </div>
                          <div className="text-[11.5px] text-zinc-500 dark:text-zinc-400 truncate mt-0.5 leading-tight">
                            {emailAuthSession.email}
                          </div>
                        </div>
                      </div>

                      <div className="my-1 border-t border-zinc-200/80 dark:border-white/[0.08]" />

                      <div className="space-y-0.5">
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setProfileMenuOpen(false);
                            void handleSignIn();
                          }}
                          className="group w-full px-2.5 py-2 rounded-lg text-left text-[12.5px] font-medium text-zinc-700 dark:text-zinc-200 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100/90 dark:hover:bg-white/[0.07] flex items-center gap-2.5 transition-colors cursor-pointer"
                        >
                          <ArrowRight
                            className="w-3.5 h-3.5 text-zinc-400 dark:text-zinc-500 group-hover:text-zinc-900 dark:group-hover:text-zinc-200 transition-colors shrink-0"
                            strokeWidth={1.75}
                          />
                          <span>Connect Google for sync</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => navigateTo('workspace')}
                          className="group w-full px-2.5 py-2 rounded-lg text-left text-[12.5px] font-medium text-zinc-700 dark:text-zinc-200 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100/90 dark:hover:bg-white/[0.07] flex items-center gap-2.5 transition-colors cursor-pointer"
                        >
                          <Code2
                            className="w-3.5 h-3.5 text-zinc-400 dark:text-zinc-500 group-hover:text-zinc-900 dark:group-hover:text-zinc-200 transition-colors shrink-0"
                            strokeWidth={1.75}
                          />
                          <span>Open Workspace</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => navigateTo('linux')}
                          className="group w-full px-2.5 py-2 rounded-lg text-left text-[12.5px] font-medium text-zinc-700 dark:text-zinc-200 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100/90 dark:hover:bg-white/[0.07] flex items-center gap-2.5 transition-colors cursor-pointer"
                        >
                          <Terminal
                            className="w-3.5 h-3.5 text-zinc-400 dark:text-zinc-500 group-hover:text-zinc-900 dark:group-hover:text-zinc-200 transition-colors shrink-0"
                            strokeWidth={1.75}
                          />
                          <span>Online Linux</span>
                        </button>
                      </div>

                      <div className="my-1 border-t border-zinc-200/80 dark:border-white/[0.08]" />

                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => void handleSignOutEmailOnly()}
                        className="group w-full px-2.5 py-2 rounded-lg text-left text-[12.5px] font-medium text-zinc-600 dark:text-zinc-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50/80 dark:hover:bg-red-500/[0.1] flex items-center gap-2.5 transition-colors cursor-pointer"
                      >
                        <LogOut className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                        <span>Sign out</span>
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setAuthModalOpen(true)}
                  className="h-10 inline-flex items-center gap-2 px-4 text-[13px] font-medium text-zinc-900 dark:text-white bg-white/95 dark:bg-[#050507] hover:bg-zinc-100 dark:hover:bg-[#0d0d10] border border-zinc-200 dark:border-white/[0.18] hover:border-zinc-300 dark:hover:border-white/[0.38] rounded-xl transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <LogIn className="w-4 h-4 text-zinc-600 dark:text-zinc-200 shrink-0" strokeWidth={1.8} />
                  <span>Login</span>
                </button>
              )}
            </div>
          </div>

          {/* Mobile Boxed Icon Navigation */}
          <nav
            aria-label="Mobile page navigation"
            className="md:hidden border-t border-zinc-200/75 dark:border-white/[0.08] px-4 flex items-center gap-2 overflow-x-auto h-12"
          >
            {(
              [
                {
                  id: 'home',
                  label: 'Home',
                  icon: <Home className="w-3.5 h-3.5 shrink-0" strokeWidth={1.8} />,
                  onClick: () => navigateTo('home'),
                },
                {
                  id: 'linux',
                  label: 'Linux',
                  icon: <LinuxTuxIcon className="w-3.5 h-3.5 shrink-0" />,
                  onClick: () => navigateTo('linux'),
                },
                {
                  id: 'workspace',
                  label: 'Open Workspace',
                  icon: <Code2 className="w-3.5 h-3.5 shrink-0" strokeWidth={1.8} />,
                  onClick: () => navigateTo('workspace'),
                },
                {
                  id: 'community',
                  label: 'Community',
                  icon: <Users className="w-3.5 h-3.5 shrink-0" strokeWidth={1.8} />,
                  onClick: () => navigateTo('community'),
                },
                {
                  id: 'about',
                  label: 'About',
                  icon: <Info className="w-3.5 h-3.5 shrink-0" strokeWidth={1.8} />,
                  onClick: () => navigateTo('about'),
                },
              ] as const
            ).map((tab) => {
              const isHighlighted = activePage === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={tab.onClick}
                  className={`h-8 px-3 rounded-lg border text-[12px] font-medium whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-1.5 transition-colors ${
                    isHighlighted
                      ? 'bg-zinc-950 text-white border-zinc-950 dark:bg-[#141417] dark:text-white dark:border-white/[0.5]'
                      : 'bg-white/95 dark:bg-[#050507] border-zinc-200 dark:border-white/[0.14] text-zinc-700 dark:text-zinc-300'
                  }`}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </nav>
        </header>
      )}

      {/* Subtle Toast Banner */}
      {toastMessage && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-[80] px-4 py-3 text-xs font-medium bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 rounded-lg shadow-lg"
        >
          {toastMessage}
        </div>
      )}

      <main className={activePage === 'home' ? 'flex-1 min-h-0 flex flex-col' : 'flex-1'}>
        {activePage === 'workspace' ? (
          <Suspense fallback={null}>
            <WorkspacePage
              templates={allProjects}
              initialProject={workspaceInitialProject}
              onConsumeInitialProject={() => setWorkspaceInitialProject(null)}
              initialFeature={workspaceInitialFeature}
              onConsumeInitialFeature={() => setWorkspaceInitialFeature(null)}
              collabWorkspaceId={collabRouteParams.workspaceId}
              collabInviteCode={collabRouteParams.inviteCode}
              onUpdateCollabRoute={(wsId, inviteCode) => {
                if (!wsId) {
                  setCollabRouteParams({ workspaceId: null, inviteCode: null });
                  if (window.location.hash !== '#/workspace') {
                    window.history.replaceState(null, '', '#/workspace');
                  }
                } else {
                  const nextHash = inviteCode
                    ? `#/workspace?collab=${encodeURIComponent(wsId)}&code=${encodeURIComponent(inviteCode)}`
                    : `#/workspace?collab=${encodeURIComponent(wsId)}`;
                  setCollabRouteParams({ workspaceId: wsId, inviteCode: inviteCode || null });
                  if (window.location.hash !== nextHash) {
                    window.history.replaceState(null, '', nextHash);
                  }
                }
              }}
              user={user}
              onSignIn={handleSignIn}
              onSignOut={handleSignOut}
              githubStatus={githubStatus}
              githubRepos={githubRepos}
              deployStatus={deployStatus}
              onConnectGitHub={handleConnectGitHub}
              onRefreshGitHubRepos={refreshGitHubConnection}
              onRefreshDeployStatus={refreshDeployConnections}
              onPublishToSite={handlePublishProject}
              onSaveToCatalog={() => navigateTo('workspace')}
              onBackToProjects={() => navigateTo('home')}
              onToggleLibrary={handleToggleLibraryDrawer}
              darkSurface={darkSurface}
              onChangeDarkSurface={handleChangeDarkSurface}
              onNotify={showToast}
            />
          </Suspense>
        ) : activePage === 'community' ? (
          <Suspense fallback={null}>
            <CommunitySection
              posts={communityPosts}
              postsLoading={communityLoading}
              likedPostIds={likedPostIds}
              projects={allProjects}
              user={user}
              isAdmin={isAdmin}
              darkSurface={darkSurface}
              selectedProjectForModify={modifyProjectTarget}
              attachedCodeSnippet={attachedCodeSnippet}
              onClearAttachedSnippet={() => setAttachedCodeSnippet('')}
              onBackToHome={() => navigateTo('home')}
              onOpenProject={(proj) => {
                void recordProjectMetric(proj, 'views');
                setWorkbenchEditStart(false);
                setWorkbenchProject(proj);
              }}
              onSignIn={handleSignIn}
              onCreatePost={handleCreateCommunityPost}
              onToggleLike={handleToggleCommunityLike}
              onDeletePost={handleDeleteCommunityPost}
              onCreateReply={handleCreateCommunityReply}
              onDeleteReply={handleDeleteCommunityReply}
              onNotify={showToast}
            />
          </Suspense>
        ) : activePage === 'linux' ? (
          <Suspense fallback={null}>
            <LinuxPage
              darkSurface={darkSurface}
              onBackToHome={() => navigateTo('home')}
              onNotify={showToast}
            />
          </Suspense>
        ) : activePage === 'about' ? (
          <HomeSections
            darkSurface={darkSurface}
            wordmark={
              <span className="inline-flex items-center gap-2.5">
                <LostAtomLogoMark className="w-[24px] h-[24px]" />
                <LostAtomWordmark className="text-[15px]" />
              </span>
            }
            onNavigate={(page) => navigateTo(page)}
          />
        ) : (
          /* Pitch-Black Boxed Single-Viewport Homepage */
          <section className="relative z-10 flex-1 min-h-0 overflow-hidden flex flex-col justify-between pt-6 pb-5 sm:pt-8 sm:pb-7 lg:pt-10 lg:pb-8">
            <div className="my-auto w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
              <div className="max-w-[600px] rounded-2xl border border-zinc-200 dark:border-white/[0.14] bg-white/85 dark:bg-[#050507]/85 backdrop-blur-md p-6 sm:p-8 shadow-[0_20px_60px_-20px_rgba(0,0,0,0.65)]">
                <div className="inline-flex items-center h-7 px-3 rounded-lg border border-zinc-200 dark:border-white/[0.14] bg-zinc-50 dark:bg-black font-mono text-[11px] tracking-[0.16em] text-zinc-600 dark:text-zinc-300 mb-5">
                  Build &nbsp;·&nbsp; Collaborate &nbsp;·&nbsp; Grow
                </div>

                <h1 className="font-robotic text-[clamp(2.5rem,5vw,4.35rem)] font-bold tracking-[0.02em] leading-[1.04] text-balance">
                  <span className="text-slate-950 dark:text-white">Lost</span>{' '}
                  <span className="bg-gradient-to-r from-[#2563EB] via-[#1D63ED] to-[#3B82F6] bg-clip-text text-transparent">
                    Atom
                  </span>
                </h1>

                <p className="text-[15px] sm:text-[16.5px] text-zinc-600 dark:text-zinc-400 leading-[1.65] mt-4 mb-6 max-w-[460px]">
                  A clean developer platform to edit live web code, collaborate in real time, and ship together.
                </p>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => navigateTo('workspace')}
                    className="inline-flex items-center justify-center gap-2 h-11 px-5 text-[13px] font-semibold text-white bg-zinc-950 hover:bg-zinc-800 border border-zinc-950 dark:text-white dark:bg-[#141417] dark:hover:bg-[#1e1e23] dark:border-white/[0.45] rounded-xl transition-all duration-150 active:scale-[0.985] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Code2 className="w-4 h-4" strokeWidth={1.8} />
                    <span>Open Workspace</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateTo('community')}
                    className="inline-flex items-center justify-center gap-2 h-11 px-5 text-[13px] font-medium text-zinc-800 hover:text-zinc-950 dark:text-zinc-200 dark:hover:text-white bg-zinc-50 hover:bg-zinc-100 dark:bg-black dark:hover:bg-[#0d0d10] border border-zinc-200 dark:border-white/[0.16] hover:border-zinc-300 dark:hover:border-white/[0.34] rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Users className="w-4 h-4" strokeWidth={1.8} />
                    <span>Community</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateTo('linux')}
                    className="inline-flex items-center justify-center gap-2 h-11 px-5 text-[13px] font-medium text-zinc-800 hover:text-zinc-950 dark:text-zinc-200 dark:hover:text-white bg-zinc-50 hover:bg-zinc-100 dark:bg-black dark:hover:bg-[#0d0d10] border border-zinc-200 dark:border-white/[0.16] hover:border-zinc-300 dark:hover:border-white/[0.34] rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <LinuxTuxIcon className="w-4 h-4" />
                    <span>Linux</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Bottom 4 Boxed Workspace Feature Cards */}
            <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {(
                  [
                    {
                      title: 'Live Split Preview',
                      description: 'Instant React, Vite & multi-file web preview',
                      icon: <MonitorPlay className="w-4 h-4 shrink-0" strokeWidth={1.75} />,
                      onClick: () => {
                        setWorkspaceInitialFeature('split');
                        navigateTo('workspace');
                      },
                    },
                    {
                      title: 'Visual Tree Map',
                      description: 'Interactive folder graph & auto-link sync',
                      icon: <FolderGit2 className="w-4 h-4 shrink-0" strokeWidth={1.75} />,
                      onClick: () => {
                        setWorkspaceInitialFeature('treemap');
                        navigateTo('workspace');
                      },
                    },
                    {
                      title: 'Online Linux (WSL)',
                      description: 'Standalone Linux kernel & bash shell in browser',
                      icon: <LinuxTuxIcon className="w-4 h-4 shrink-0" />,
                      onClick: () => navigateTo('linux'),
                    },
                    {
                      title: 'Live Collaboration',
                      description: 'Shared rooms, invite codes & GitHub ship',
                      icon: <Users className="w-4 h-4 shrink-0" strokeWidth={1.75} />,
                      onClick: () => {
                        setWorkspaceInitialFeature('collab');
                        navigateTo('workspace');
                      },
                    },
                  ] as const
                ).map((box) => (
                  <button
                    key={box.title}
                    type="button"
                    onClick={box.onClick}
                    className="group text-left rounded-xl border border-zinc-200 dark:border-white/[0.14] bg-white/90 dark:bg-[#050507]/90 hover:bg-zinc-50 dark:hover:bg-[#0e0e12] hover:border-zinc-400 dark:hover:border-white/[0.38] hover:-translate-y-0.5 backdrop-blur-md p-4 transition-all duration-150 cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-2 text-[13.5px] font-semibold text-zinc-950 dark:text-white min-w-0">
                        <span className="w-7 h-7 rounded-lg border border-zinc-200 dark:border-white/[0.14] bg-zinc-50 dark:bg-black inline-flex items-center justify-center text-zinc-700 dark:text-zinc-200 shrink-0">
                          {box.icon}
                        </span>
                        <span className="truncate">{box.title}</span>
                      </span>
                      <ArrowRight className="w-3.5 h-3.5 text-zinc-400 dark:text-zinc-500 group-hover:text-zinc-950 dark:group-hover:text-white group-hover:translate-x-0.5 transition-all shrink-0" />
                    </div>
                    <p className="text-[12px] text-zinc-600 dark:text-zinc-400 mt-2.5 line-clamp-1">
                      {box.description}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          </section>
        )}
      </main>

      {/* Interactive Live Code Workbench */}
      {workbenchProject && (
        <Suspense fallback={null}>
          <WorkbenchModal
            project={workbenchProject}
            initialEditMode={workbenchEditStart}
            isOwned={workbenchProject ? ownedProjectIds.has(workbenchProject.id) : false}
            canEditCloudProject={Boolean(
              workbenchProject &&
                user &&
                ((workbenchProject.isSyncedToCloud &&
                  (isAdmin || workbenchProject.ownerId === user.uid)) ||
                  (!workbenchProject.isSyncedToCloud && isAdmin)),
            )}
            versions={projectVersions}
            versionsLoading={versionsLoading}
            githubStatus={githubStatus}
            githubRepos={githubRepos}
            onConnectGitHub={handleConnectGitHub}
            onRefreshGitHubRepos={refreshGitHubConnection}
            onGitHubSynced={(res) => showToast(`Synced to ${res.repoFullName} (${res.shortSha})`)}
            onClose={() => setWorkbenchProject(null)}
            onDownloadZip={(proj, html, css, js, isModified) => {
              const existingLicense = combinedPurchases.find((p) => p.projectId === proj.id);
              downloadProjectZip({
                title: proj.title,
                slug: proj.slug,
                authorName: proj.authorName,
                licenseType: proj.licenseType,
                licenseKey: existingLicense?.licenseKey,
                htmlCode: html,
                cssCode: css,
                jsCode: js,
                isModified,
              });
              void recordProjectMetric(proj, 'downloads');
              showToast(`Downloading ${proj.slug}${isModified ? '-modified' : ''}.zip`);
            }}
            onRequestBuy={(proj, html, css, js, isModified) => {
              setPurchaseTarget({ project: proj, html, css, js, isModified });
            }}
            onRequestCustomModify={(proj, modifiedSnippet) => {
              setModifyProjectTarget(proj);
              setAttachedCodeSnippet(modifiedSnippet);
              setWorkbenchProject(null);
              navigateTo('community');
            }}
            onSaveCloudProject={handleSaveCloudProject}
            onRollbackVersion={handleRollbackVersion}
            onOpenInWorkspace={handleOpenInWorkspace}
            onToggleLibrary={handleToggleLibraryDrawer}
            deployStatus={deployStatus}
            onRefreshDeployStatus={refreshDeployConnections}
            onDeployed={(res) => showToast(`Deployed to ${res.liveUrl}`)}
          />
        </Suspense>
      )}

      {/* Checkout / License Acquisition Modal */}
      {purchaseTarget?.project && (
        <Suspense fallback={null}>
          <PurchaseModal
            project={purchaseTarget?.project || null}
            user={user}
            isModified={Boolean(purchaseTarget?.isModified)}
            onClose={() => setPurchaseTarget(null)}
            onSignIn={handleSignIn}
            onConfirmPurchase={handleConfirmPurchase}
            onDownloadNow={(licenseKey) => {
              if (!purchaseTarget) return;
              downloadProjectZip({
                title: purchaseTarget.project.title,
                slug: purchaseTarget.project.slug,
                authorName: purchaseTarget.project.authorName,
                licenseType: purchaseTarget.project.licenseType,
                licenseKey,
                htmlCode: purchaseTarget.html,
                cssCode: purchaseTarget.css,
                jsCode: purchaseTarget.js,
                isModified: purchaseTarget.isModified,
              });
              showToast(`Downloaded ${purchaseTarget.project.slug}.zip`);
              void recordProjectMetric(purchaseTarget.project, 'downloads');
            }}
          />
        </Suspense>
      )}

      {/* Account History Drawer: Saved Work, Projects & Contributions */}
      <LibraryDrawer
        isOpen={libraryOpen}
        user={user}
        isAdmin={isAdmin}
        darkSurface={darkSurface}
        githubStatus={githubStatus}
        myProjects={myUploadedProjects}
        myContributions={myContributions}
        onClose={() => setLibraryOpen(false)}
        onSignOut={handleSignOut}
        onConnectGitHub={handleConnectGitHub}
        onDisconnectGitHub={handleDisconnectGitHub}
        onOpenSavedWork={handleOpenSavedWork}
        onOpenProjectInWorkspace={handleOpenInWorkspace}
        onInspectProject={(proj) => {
          void recordProjectMetric(proj, 'views');
          setWorkbenchEditStart(true);
          setWorkbenchProject(proj);
        }}
        onDeleteProject={handleDeleteProject}
        onOpenContribution={() => navigateTo('community')}
        onDeleteContribution={handleDeleteCommunityPost}
        onOpenWorkspace={() => navigateTo('workspace')}
        onOpenCommunity={() => navigateTo('community')}
        onOpenPublish={() => navigateTo('workspace')}
        onNotify={showToast}
      />

      {/* GitHub Connect Dialog (supports immediate Personal Access Token + OAuth App setup) */}
      {githubSetupCallback && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-black/70 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Connect GitHub"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setGithubSetupCallback(null);
          }}
        >
          <div
            className={`w-full max-w-md border rounded-2xl shadow-2xl overflow-hidden ${
              darkSurface === 'black'
                ? 'bg-white dark:bg-[#08080a] border-zinc-200 dark:border-white/[0.1]'
                : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800'
            }`}
          >
            <div className="px-5 py-4 border-b border-zinc-200 dark:border-white/[0.08] flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-8 h-8 rounded-lg border border-zinc-200 dark:border-white/[0.1] bg-zinc-50 dark:bg-white/[0.03] flex items-center justify-center shrink-0">
                  <GitHubLogo className="w-4 h-4 text-zinc-950 dark:text-zinc-100" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-zinc-950 dark:text-zinc-100">
                    Connect GitHub
                  </h3>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 truncate">
                    Authorize repository imports and direct pushes.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setGithubSetupCallback(null)}
                aria-label="Close Connect GitHub dialog"
                className="p-1.5 text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 rounded-lg hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <form onSubmit={handleConnectGitHubToken} className="space-y-4">
                {githubTokenError && (
                  <div className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/70 text-xs text-red-700 dark:text-red-300">
                    {githubTokenError}
                  </div>
                )}

                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label
                      htmlFor="github-pat-input"
                      className="text-xs font-medium text-zinc-700 dark:text-zinc-300"
                    >
                      Personal Access Token
                    </label>
                    <a
                      href="https://github.com/settings/tokens/new?scopes=repo,read:user,workflow&description=Lostatom+Studio"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100 transition-colors"
                    >
                      <span>Create classic token</span>
                      <ExternalLink className="w-2.5 h-2.5" />
                    </a>
                  </div>
                  <input
                    id="github-pat-input"
                    type="password"
                    required
                    autoFocus
                    value={githubTokenInput}
                    onChange={(e) => setGithubTokenInput(e.target.value)}
                    placeholder="ghp_... or github_pat_..."
                    className={`w-full h-10 px-3 text-sm font-mono border rounded-lg text-zinc-950 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-600 focus:outline-none transition-colors ${
                      darkSurface === 'black'
                        ? 'bg-zinc-50 dark:bg-black border-zinc-300 dark:border-white/[0.12] focus:border-zinc-900 dark:focus:border-white/40'
                        : 'bg-white dark:bg-zinc-950 border-zinc-300 dark:border-zinc-700 focus:border-zinc-900 dark:focus:border-zinc-400'
                    }`}
                  />
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-2 leading-relaxed">
                    Recommended: click <span className="text-zinc-700 dark:text-zinc-300 font-medium">Create classic token</span> above (pre-checks <span className="font-mono text-zinc-700 dark:text-zinc-300">repo</span>, <span className="font-mono text-zinc-700 dark:text-zinc-300">read:user</span>, &amp; <span className="font-mono text-zinc-700 dark:text-zinc-300">workflow</span>). If using a fine-grained token (<span className="font-mono text-zinc-700 dark:text-zinc-300">github_pat_...</span>), change <span className="font-mono text-zinc-700 dark:text-zinc-300">Contents</span> to <span className="font-mono text-zinc-700 dark:text-zinc-300">Read and write</span> (not Read-only) and select your repo. Saved securely for 90 days so one-click Push works without re-pasting.
                  </p>
                </div>

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setGithubSetupCallback(null)}
                    className="h-9 px-3.5 text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-white/[0.06] rounded-lg transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={githubTokenSubmitting}
                    className="h-9 px-4 text-xs font-medium text-white bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {githubTokenSubmitting ? 'Connecting...' : 'Connect GitHub'}
                  </button>
                </div>
              </form>

              <div className="pt-3.5 border-t border-zinc-200 dark:border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => setGithubShowOAuthInfo((v) => !v)}
                  className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-200 transition-colors cursor-pointer"
                >
                  {githubShowOAuthInfo ? 'Hide one-click OAuth setup' : 'Use one-click OAuth sign-in instead'}
                </button>

                {githubShowOAuthInfo && (
                  <div className="mt-2.5 space-y-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                    <p>
                      Add <span className="font-mono text-zinc-700 dark:text-zinc-300">GITHUB_CLIENT_ID</span> and <span className="font-mono text-zinc-700 dark:text-zinc-300">GITHUB_CLIENT_SECRET</span> from <span className="font-mono">github.com/settings/developers</span>.
                    </p>
                    <div
                      className={`p-2.5 rounded-lg border flex items-center justify-between gap-2 ${
                        darkSurface === 'black'
                          ? 'bg-zinc-50 dark:bg-black border-zinc-200 dark:border-white/[0.1]'
                          : 'bg-zinc-50 dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800'
                      }`}
                    >
                      <code className="font-mono text-[11px] text-zinc-900 dark:text-zinc-200 break-all">
                        {githubSetupCallback}
                      </code>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(githubSetupCallback).then(() => {
                            setGithubCopiedCallback(true);
                            window.setTimeout(() => setGithubCopiedCallback(false), 2000);
                          });
                        }}
                        className="p-1.5 text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100 rounded hover:bg-zinc-200/70 dark:hover:bg-white/[0.08] shrink-0 cursor-pointer"
                        title="Copy callback URL"
                      >
                        {githubCopiedCallback ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {appContextMenu && activePage !== 'workspace' && (
        <div
          ref={appContextMenuRef}
          role="menu"
          aria-label="Context actions"
          style={{ left: `${appContextMenu.x}px`, top: `${appContextMenu.y}px` }}
          className={`fixed z-[95] w-52 border rounded-xl shadow-xl py-1.5 animate-ui-pop ${
            darkSurface === 'black'
              ? 'bg-white dark:bg-[#070709] border-zinc-200 dark:border-white/[0.1]'
              : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800'
          }`}
        >
          <button
            type="button"
            role="menuitem"
            disabled={!appContextMenu.selectedText}
            onClick={async () => {
              const textToCopy = appContextMenu.selectedText;
              setAppContextMenu(null);
              if (!textToCopy) return;
              try {
                await navigator.clipboard.writeText(textToCopy);
                showToast('Copied to clipboard');
              } catch {
                showToast('Clipboard copy blocked — press Ctrl/Cmd + C');
              }
            }}
            className="w-full px-3.5 py-2 text-left text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] disabled:opacity-40 disabled:pointer-events-none flex items-center justify-between gap-2 cursor-pointer"
          >
            <span className="flex items-center gap-2.5">
              <Copy className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400 shrink-0" />
              <span>Copy</span>
            </span>
            <span className="text-[10px] font-mono text-zinc-400 dark:text-zinc-500">⌘C</span>
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={!appContextMenu.targetEditable || appContextMenu.targetEditable.readOnly || appContextMenu.targetEditable.disabled}
            onClick={async () => {
              const el = appContextMenu.targetEditable;
              setAppContextMenu(null);
              if (!el || el.readOnly || el.disabled) return;
              try {
                const clipText = await navigator.clipboard.readText();
                if (typeof clipText !== 'string') return;
                const start = el.selectionStart ?? el.value.length;
                const end = el.selectionEnd ?? start;
                const nextVal = el.value.slice(0, start) + clipText + el.value.slice(end);
                const proto =
                  el instanceof HTMLTextAreaElement
                    ? HTMLTextAreaElement.prototype
                    : HTMLInputElement.prototype;
                const nativeSetter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
                el.focus();
                if (nativeSetter) {
                  nativeSetter.call(el, nextVal);
                } else {
                  el.setRangeText(clipText, start, end, 'end');
                }
                try {
                  const caret = start + clipText.length;
                  el.setSelectionRange(caret, caret);
                } catch {
                  // Input types such as email/number may disallow setSelectionRange
                }
                el.dispatchEvent(new Event('input', { bubbles: true }));
              } catch {
                showToast('Clipboard paste blocked — press Ctrl/Cmd + V');
              }
            }}
            className="w-full px-3.5 py-2 text-left text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] disabled:opacity-40 disabled:pointer-events-none flex items-center justify-between gap-2 cursor-pointer"
          >
            <span className="flex items-center gap-2.5">
              <ClipboardPaste className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400 shrink-0" />
              <span>Paste</span>
            </span>
            <span className="text-[10px] font-mono text-zinc-400 dark:text-zinc-500">⌘V</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              const el = appContextMenu.targetEditable;
              setAppContextMenu(null);
              if (el) {
                el.focus();
                el.select();
                return;
              }
              const selection = window.getSelection();
              if (selection) {
                const range = document.createRange();
                range.selectNodeContents(document.body);
                selection.removeAllRanges();
                selection.addRange(range);
              }
            }}
            className="w-full px-3.5 py-2 text-left text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] flex items-center justify-between gap-2 cursor-pointer"
          >
            <span className="flex items-center gap-2.5">
              <TextSelect className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400 shrink-0" />
              <span>Select All</span>
            </span>
            <span className="text-[10px] font-mono text-zinc-400 dark:text-zinc-500">⌘A</span>
          </button>

          <div className="my-1 border-t border-zinc-200/80 dark:border-white/[0.08]" />

          <div className="px-3.5 py-1.5 flex items-center gap-2 text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
            <Palette className="w-3 h-3 shrink-0" />
            <span>Personalise</span>
          </div>
          <button
            type="button"
            role="menuitemradio"
            aria-checked={darkSurface === 'default'}
            onClick={() => {
              setAppContextMenu(null);
              handleChangeDarkSurface('default');
            }}
            className="w-full px-3.5 py-2 text-left text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] flex items-center justify-between gap-2 cursor-pointer"
          >
            <span className="flex items-center gap-2.5">
              <span className="w-3 h-3 rounded-full bg-[#18181b] border border-zinc-400/50 dark:border-white/25 shrink-0" />
              <span>Default</span>
            </span>
            {darkSurface === 'default' && <Check className="w-3.5 h-3.5 text-zinc-900 dark:text-white shrink-0" />}
          </button>
          <button
            type="button"
            role="menuitemradio"
            aria-checked={darkSurface === 'black'}
            onClick={() => {
              setAppContextMenu(null);
              handleChangeDarkSurface('black');
            }}
            className="w-full px-3.5 py-2 text-left text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] flex items-center justify-between gap-2 cursor-pointer"
          >
            <span className="flex items-center gap-2.5">
              <span className="w-3 h-3 rounded-full bg-black border border-zinc-400/50 dark:border-white/30 shrink-0" />
              <span>Dark Black</span>
            </span>
            {darkSurface === 'black' && <Check className="w-3.5 h-3.5 text-zinc-900 dark:text-white shrink-0" />}
          </button>
        </div>
      )}

      <AuthModal
        open={authModalOpen}
        darkSurface={darkSurface}
        defaultEmail={user?.email || emailAuthSession?.email || null}
        currentEmailSession={emailAuthSession}
        onClose={() => setAuthModalOpen(false)}
        onEmailAuthenticated={(session) => {
          setEmailAuthSession(session);
          showToast(`Signed in as ${session.email}.`);
        }}
        onGoogleSignIn={async () => {
          await signInWithPopup(auth, googleProvider);
        }}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <StudioApp />
    </ErrorBoundary>
  );
}
