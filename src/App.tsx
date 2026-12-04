import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Sun,
  Moon,
  Search,
  ArrowRight,
  Code2,
  ChevronDown,
  Layers,
  LogOut,
  BookmarkPlus,
  LayoutGrid,
  Home,
  Folder,
  Settings,
  Menu,
  Palette,
  Check,
  X,
  Copy,
  ExternalLink,
  ClipboardPaste,
  TextSelect,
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
import { ProjectCard } from './components/ProjectCard';
import { WorkbenchModal } from './components/WorkbenchModal';
import { PublishPage } from './components/PublishPage';
import { PurchaseModal } from './components/PurchaseModal';
import { CommunitySection } from './components/CommunitySection';
import {
  LibraryDrawer,
  SavedWorkHistoryItem,
  readSavedWorkHistory,
} from './components/LibraryDrawer';
import { WorkspacePage } from './components/WorkspacePage';
import { GitHubLogo } from './components/ProviderLogos';

type PriceFilter = 'all' | 'free' | 'paid';
type SortOption = 'featured' | 'views' | 'downloads' | 'recent';

const CATEGORIES: ('All' | ProjectCategory)[] = [
  'All',
  'Landing Page',
  'Portfolio',
  'Dashboard',
  'Storefront',
  'Editorial',
];

function LostAtomWordmark({
  className = 'text-xl',
  forceDarkText = false,
  forceLightText = false,
}: {
  className?: string;
  forceDarkText?: boolean;
  forceLightText?: boolean;
}) {
  const gradId = React.useId();
  return (
    <span
      aria-label="LostAtom"
      className={`inline-flex items-baseline font-robotic font-extrabold tracking-[0.02em] leading-none select-none ${className}`}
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
      <svg
        className="h-[0.88em] w-auto self-baseline mx-[0.02em] shrink-0 translate-y-[0.03em]"
        viewBox="0 0 24 22"
        fill="none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={gradId} x1="1" y1="1" x2="22" y2="21" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#38BDF8" />
            <stop offset="55%" stopColor="#2563EB" />
            <stop offset="100%" stopColor="#1D4ED8" />
          </linearGradient>
        </defs>
        <path
          d="M0.6 21.2L11.6 0.4H12.8L23.4 21.2H18.4L12.2 8.2L5.6 21.2H0.6Z"
          fill={`url(#${gradId})`}
        />
      </svg>
      <span
        aria-hidden="true"
        className="bg-gradient-to-r from-[#38BDF8] via-[#2563EB] to-[#1D4ED8] bg-clip-text text-transparent"
      >
        tom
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
      return localStorage.getItem('lostatom-dark-surface') === 'black' ? 'black' : 'default';
    } catch {
      return 'default';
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
  const [projectsLoading, setProjectsLoading] = useState(true);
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

  // Filters & Sorting
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'All' | ProjectCategory>('All');
  const [priceFilter, setPriceFilter] = useState<PriceFilter>('all');
  const [sortBy, setSortBy] = useState<SortOption>('featured');

  // Page Routing & Modals / Drawers
  const [activePage, setActivePage] = useState<'home' | 'projects' | 'workspace' | 'community' | 'publish'>(() => {
    if (typeof window !== 'undefined') {
      const h = window.location.hash;
      if (h.startsWith('#/projects')) return 'projects';
      if (h.startsWith('#/community') || h.startsWith('#/custom-work')) return 'community';
      if (h.startsWith('#/workspace')) return 'workspace';
      if (h.startsWith('#/publish')) return 'publish';
    }
    return 'home';
  });
  const [collabRouteParams, setCollabRouteParams] = useState<{
    workspaceId: string | null;
    inviteCode: string | null;
  }>(() => {
    if (typeof window !== 'undefined' && window.location.hash.startsWith('#/workspace')) {
      return parseCollabHashParams(window.location.hash);
    }
    return { workspaceId: null, inviteCode: null };
  });
  const [workbenchProject, setWorkbenchProject] = useState<ProjectItem | null>(null);
  const [workbenchEditStart, setWorkbenchEditStart] = useState(false);
  const [projectVersions, setProjectVersions] = useState<ProjectVersionRecord[]>([]);
  const [versionsLoading, setVersionsLoading] = useState(false);
  const [publishDraft, setPublishDraft] = useState<{
    title: string;
    htmlCode: string;
    cssCode: string;
    jsCode: string;
  } | null>(null);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const profileMenuRef = useRef<HTMLDivElement | null>(null);
  const [workspaceInitialProject, setWorkspaceInitialProject] = useState<ProjectItem | null>(null);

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
    page: 'home' | 'projects' | 'workspace' | 'community' | 'publish',
    sectionId?: string,
  ) => {
    setActivePage(page);
    setWorkbenchProject(null);
    setLibraryOpen(false);
    setProfileMenuOpen(false);
    const targetHash =
      page === 'projects'
        ? '#/projects'
        : page === 'community'
          ? '#/community'
          : page === 'workspace'
            ? '#/workspace'
            : page === 'publish'
              ? '#/publish'
              : '#/';
    if (page !== 'workspace') {
      setCollabRouteParams({ workspaceId: null, inviteCode: null });
    }
    if (window.location.hash !== targetHash && !(page === 'workspace' && window.location.hash.startsWith('#/workspace?'))) {
      window.history.pushState(null, '', targetHash);
    }
    if (sectionId) {
      window.setTimeout(() => {
        document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth' });
      }, 40);
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const openPublishPage = (
    draft: {
      title: string;
      htmlCode: string;
      cssCode: string;
      jsCode: string;
    } | null = null,
  ) => {
    setPublishDraft(draft);
    navigateTo('publish');
  };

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

    const handleHashChange = () => {
      const h = window.location.hash;
      if (h.startsWith('#/projects')) {
        setActivePage('projects');
      } else if (h.startsWith('#/community') || h.startsWith('#/custom-work')) {
        setActivePage('community');
      } else if (h.startsWith('#/workspace')) {
        setActivePage('workspace');
        setCollabRouteParams(parseCollabHashParams(h));
      } else if (h.startsWith('#/publish')) {
        setActivePage('publish');
      } else {
        setActivePage('home');
      }
    };

    window.addEventListener('message', handleMessage);
    window.addEventListener('hashchange', handleHashChange);
    return () => {
      unsub();
      window.removeEventListener('message', handleMessage);
      window.removeEventListener('hashchange', handleHashChange);
    };
  }, []);

  // Public catalog listener
  useEffect(() => {
    const q = query(collection(db, 'projects'), orderBy('createdAt', 'desc'));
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
        setProjectsLoading(false);
      },
      (error) => {
        setProjectsLoading(false);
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
      ? query(collection(db, 'inquiries'), orderBy('createdAt', 'desc'))
      : query(
          collection(db, 'inquiries'),
          where('senderId', '==', user.uid),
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

  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = allProjects.filter((p) => {
      if (categoryFilter !== 'All' && p.category !== categoryFilter) return false;
      if (priceFilter === 'free' && p.priceCents !== 0) return false;
      if (priceFilter === 'paid' && p.priceCents === 0) return false;
      if (
        q &&
        !p.title.toLowerCase().includes(q) &&
        !p.summary.toLowerCase().includes(q) &&
        !p.stackLabel.toLowerCase().includes(q) &&
        !p.category.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
    if (sortBy === 'views') {
      return [...list].sort((a, b) => (b.viewsCount || 0) - (a.viewsCount || 0));
    }
    if (sortBy === 'downloads') {
      return [...list].sort((a, b) => (b.downloadsCount || 0) - (a.downloadsCount || 0));
    }
    if (sortBy === 'recent') {
      return [...list].sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));
    }
    return list;
  }, [allProjects, categoryFilter, priceFilter, searchQuery, sortBy]);

  // Auth handlers
  const handleSignIn = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Sign-in was cancelled.');
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setLibraryOpen(false);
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

  // Download or initiate purchase
  const handleCardDownloadOrBuy = (project: ProjectItem) => {
    const owned = ownedProjectIds.has(project.id);
    if (project.priceCents === 0 || owned) {
      const existingLicense = combinedPurchases.find((p) => p.projectId === project.id);
      downloadProjectZip({
        title: project.title,
        slug: project.slug,
        authorName: project.authorName,
        licenseType: project.licenseType,
        licenseKey: existingLicense?.licenseKey,
        htmlCode: project.htmlCode,
        cssCode: project.cssCode,
        jsCode: project.jsCode,
      });
      void recordProjectMetric(project, 'downloads');
      showToast(`Downloading ${project.slug}.zip`);
    } else {
      setPurchaseTarget({
        project,
        html: project.htmlCode,
        css: project.cssCode,
        js: project.jsCode,
        isModified: false,
      });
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
        if (activePage === 'workspace') return;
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
          ? 'relative h-dvh overflow-hidden flex flex-col'
          : 'min-h-screen flex flex-col'
      } bg-[#F8FAFC] ${
        activePage === 'home' || darkSurface === 'black' ? 'dark:bg-black' : 'dark:bg-[#020307]'
      } text-slate-950 dark:text-slate-100 transition-colors duration-150`}
    >
      {/* Homepage Full-Bleed Theme Background */}
      {activePage === 'home' && (
        <div
          aria-hidden="true"
          className="pointer-events-none select-none absolute inset-0 overflow-hidden z-0"
        >
          <div className="dark:hidden absolute inset-0 bg-[radial-gradient(ellipse_75%_55%_at_85%_100%,rgba(56,189,248,0.14)_0%,rgba(37,99,235,0.05)_45%,transparent_75%)]" />
          <div className="hidden dark:block absolute inset-0 bg-black">
            <img
              src="/assets/aistudio/image_fa8da989.png"
              alt=""
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover object-[70%_85%]"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-black/80 via-black/35 to-transparent" />
            <div className="absolute inset-0 bg-gradient-to-b from-black/45 via-transparent to-black/60" />
          </div>
        </div>
      )}

      {/* Strict 3-Zone Top Bar (hidden only on standalone Open Workspace IDE view) */}
      {activePage !== 'workspace' && (
        <header
          className={`sticky top-0 z-40 shrink-0 bg-[#F8FAFC]/85 ${
            activePage === 'home'
              ? 'dark:bg-black/45'
              : darkSurface === 'black'
                ? 'dark:bg-black/80'
                : 'dark:bg-[#020307]/85'
          } backdrop-blur-xl border-b border-slate-200/80 dark:border-white/[0.08]`}
        >
          <div className="max-w-6xl mx-auto px-6 h-14 flex items-center justify-between gap-6">
            {/* Zone 1: Clean Brand Lockup */}
            <button
              type="button"
              onClick={() => navigateTo('home')}
              className="inline-flex items-center whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LostAtomWordmark className="text-[21px]" />
            </button>

            {/* Zone 2: Concise single-line nav links with real active states */}
            <nav className="hidden sm:flex items-center gap-7 md:gap-9 text-[13px] font-medium text-slate-600 dark:text-slate-300/90">
              <button
                type="button"
                onClick={() => navigateTo('projects')}
                className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer py-1 ${
                  activePage === 'projects'
                    ? 'text-blue-600 dark:text-white font-semibold'
                    : 'hover:text-slate-950 dark:hover:text-white'
                }`}
              >
                Projects
              </button>
              <button
                type="button"
                onClick={() => navigateTo('workspace')}
                className="hover:text-slate-950 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer py-1"
              >
                Open Workspace
              </button>
              <button
                type="button"
                onClick={() => navigateTo('community')}
                className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer py-1 ${
                  activePage === 'community'
                    ? 'text-blue-600 dark:text-white font-semibold'
                    : 'hover:text-slate-950 dark:hover:text-white'
                }`}
              >
                Community
              </button>
              <button
                type="button"
                onClick={() => openPublishPage(null)}
                className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer py-1 ${
                  activePage === 'publish'
                    ? 'text-blue-600 dark:text-white font-semibold'
                    : 'hover:text-slate-950 dark:hover:text-white'
                }`}
              >
                Publish
              </button>
            </nav>

            {/* Zone 3: Theme Switch + Single Account Pill */}
            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={toggleTheme}
                aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
                className="w-9 h-9 inline-flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white border border-slate-200 dark:border-white/15 rounded-full bg-white dark:bg-white/[0.04] hover:bg-slate-100 dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
              >
                {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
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
                    className="inline-flex items-center gap-2 pl-1.5 pr-3 py-1.5 text-xs font-medium text-slate-900 dark:text-slate-100 bg-white dark:bg-white/[0.05] border border-slate-200 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/[0.1] rounded-full transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {user.photoURL ? (
                      <img
                        src={user.photoURL}
                        alt={user.displayName || 'Profile avatar'}
                        referrerPolicy="no-referrer"
                        className="w-5 h-5 rounded-md object-cover border border-zinc-200 dark:border-zinc-700 shrink-0"
                      />
                    ) : (
                      <span className="w-5 h-5 rounded-md bg-zinc-950 dark:bg-zinc-100 text-white dark:text-zinc-950 text-[10px] font-semibold flex items-center justify-center shrink-0">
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
                      className="absolute right-0 mt-2 w-68 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl shadow-xl py-2 z-50"
                    >
                      <div className="px-4 py-2.5 border-b border-zinc-200/80 dark:border-zinc-800 flex items-center gap-3">
                        {user.photoURL ? (
                          <img
                            src={user.photoURL}
                            alt={user.displayName || 'Profile avatar'}
                            referrerPolicy="no-referrer"
                            className="w-9 h-9 rounded-lg object-cover border border-zinc-200 dark:border-zinc-700 shrink-0"
                          />
                        ) : (
                          <span className="w-9 h-9 rounded-lg bg-zinc-950 dark:bg-zinc-100 text-white dark:text-zinc-950 text-sm font-semibold flex items-center justify-center shrink-0">
                            {(user.displayName || user.email || 'U').charAt(0).toUpperCase()}
                          </span>
                        )}
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-zinc-950 dark:text-zinc-100 truncate">
                            {user.displayName || 'Google Account'}
                          </div>
                          {user.email && (
                            <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                              {user.email}
                            </div>
                          )}
                          <div className="text-[11px] text-blue-700 dark:text-blue-400 font-medium mt-0.5 truncate">
                            {isAdmin ? 'Studio Owner' : 'Creator Account'}
                            {githubStatus?.connected && githubStatus.user
                              ? ` · @${githubStatus.user.login}`
                              : ''}
                          </div>
                        </div>
                      </div>

                      <div className="py-1">
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setProfileMenuOpen(false);
                            setLibraryOpen(true);
                          }}
                          className="w-full px-4 py-2 text-left text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <span className="flex items-center gap-2.5">
                            <Layers className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                            <span>My History</span>
                          </span>
                          <span className="text-[11px] font-mono tabular-nums text-zinc-400">
                            {savedWorkCount + myUploadedProjects.length + myContributions.length}
                          </span>
                        </button>

                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => navigateTo('workspace')}
                          className="w-full px-4 py-2 text-left text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-2.5 cursor-pointer"
                        >
                          <Code2 className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                          <span>Open Workspace</span>
                        </button>

                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => openPublishPage(null)}
                          className="w-full px-4 py-2 text-left text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-2.5 cursor-pointer"
                        >
                          <BookmarkPlus className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                          <span>Publish Project</span>
                        </button>
                      </div>

                      <div className="mt-1 pt-1 border-t border-zinc-200/80 dark:border-zinc-800">
                        <button
                          type="button"
                          role="menuitem"
                          onClick={async () => {
                            setProfileMenuOpen(false);
                            await handleSignOut();
                          }}
                          className="w-full px-4 py-2 text-left text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 flex items-center gap-2.5 cursor-pointer"
                        >
                          <LogOut className="w-3.5 h-3.5 shrink-0" />
                          <span>Sign out</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <button
                  type="button"
                  onClick={handleSignIn}
                  className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-900 dark:text-slate-100 bg-white dark:bg-white/[0.05] border border-slate-200 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/[0.1] rounded-full transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                    />
                  </svg>
                  <span>Sign in</span>
                </button>
              )}
            </div>
          </div>

          {/* Mobile Page Navigation */}
          <nav
            aria-label="Mobile page navigation"
            className="sm:hidden border-t border-slate-200/80 dark:border-white/[0.07] px-4 py-2 flex items-center gap-5 overflow-x-auto text-xs font-medium text-slate-500 dark:text-slate-400"
          >
            <button
              type="button"
              onClick={() => navigateTo('projects')}
              className={`whitespace-nowrap shrink-0 cursor-pointer ${
                activePage === 'projects' ? 'text-blue-600 dark:text-white font-semibold' : ''
              }`}
            >
              Projects
            </button>
            <button
              type="button"
              onClick={() => navigateTo('workspace')}
              className="whitespace-nowrap shrink-0 cursor-pointer"
            >
              Open Workspace
            </button>
            <button
              type="button"
              onClick={() => navigateTo('community')}
              className={`whitespace-nowrap shrink-0 cursor-pointer ${
                activePage === 'community' ? 'text-blue-600 dark:text-white font-semibold' : ''
              }`}
            >
              Community
            </button>
            <button
              type="button"
              onClick={() => openPublishPage(null)}
              className={`whitespace-nowrap shrink-0 cursor-pointer ${
                activePage === 'publish' ? 'text-blue-600 dark:text-white font-semibold' : ''
              }`}
            >
              Publish
            </button>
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
          <WorkspacePage
            templates={allProjects}
            initialProject={workspaceInitialProject}
            onConsumeInitialProject={() => setWorkspaceInitialProject(null)}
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
            onSaveToCatalog={(draft) => openPublishPage(draft)}
            onBackToProjects={() => navigateTo('home')}
            onToggleLibrary={handleToggleLibraryDrawer}
            darkSurface={darkSurface}
            onChangeDarkSurface={handleChangeDarkSurface}
            onNotify={showToast}
          />
        ) : activePage === 'community' ? (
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
        ) : activePage === 'publish' ? (
          <PublishPage
            initialDraft={publishDraft}
            user={user}
            darkSurface={darkSurface}
            githubStatus={githubStatus}
            githubRepos={githubRepos}
            onBackToProjects={() => {
              setPublishDraft(null);
              navigateTo('home');
            }}
            onSignIn={handleSignIn}
            onConnectGitHub={handleConnectGitHub}
            onPublish={async (payload) => {
              await handlePublishProject(payload);
              setPublishDraft(null);
              navigateTo('projects');
            }}
          />
        ) : activePage === 'projects' ? (
          <section
            id="catalog"
            className="max-w-6xl mx-auto px-6 py-12"
          >
              <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 mb-6">
                <div>
                  <div className="flex items-baseline gap-2.5">
                    <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
                      Project Catalog
                    </h2>
                    <span className="font-mono text-xs tabular-nums text-zinc-400 dark:text-zinc-500">
                      {filteredProjects.length}
                    </span>
                  </div>
                  <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-1">
                    Inspect any build, open it in Workspace, or download the source bundle.
                  </p>
                </div>

                {/* Search, Price Filter & Sort */}
                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search templates or stack..."
                      aria-label="Search website projects"
                      className="pl-8 pr-3 py-1.5 text-xs bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-lg text-zinc-950 dark:text-zinc-100 focus:outline-none focus:border-blue-600 w-52 sm:w-56"
                    />
                  </div>

                  <div className="flex items-center p-0.5 bg-zinc-200/70 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-lg">
                    {(['all', 'free', 'paid'] as const).map((pf) => (
                      <button
                        key={pf}
                        type="button"
                        onClick={() => setPriceFilter(pf)}
                        className={`px-2.5 py-1 text-xs font-medium rounded-md capitalize transition-colors cursor-pointer whitespace-nowrap ${
                          priceFilter === pf
                            ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-100 shadow-xs'
                            : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100'
                        }`}
                      >
                        {pf}
                      </button>
                    ))}
                  </div>

                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as SortOption)}
                    aria-label="Sort projects"
                    className="px-2.5 py-1.5 text-xs font-medium bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-lg text-zinc-700 dark:text-zinc-200 focus:outline-none focus:border-blue-600 cursor-pointer"
                  >
                    <option value="featured">Sort: Featured</option>
                    <option value="views">Most Viewed</option>
                    <option value="downloads">Most Downloaded</option>
                    <option value="recent">Recently Updated</option>
                  </select>
                </div>
              </div>

              {/* Clean Architectural Category Tab Bar */}
              <div className="flex items-center gap-6 overflow-x-auto border-b border-zinc-200/80 dark:border-zinc-800/80 mb-8">
                {CATEGORIES.map((cat) => {
                  const active = categoryFilter === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategoryFilter(cat)}
                      className={`pb-3 text-xs font-medium border-b-2 -mb-px transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'border-blue-700 dark:border-blue-500 text-zinc-950 dark:text-zinc-50 font-semibold'
                          : 'border-transparent text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-200'
                      }`}
                    >
                      {cat}
                    </button>
                  );
                })}
              </div>

              {projectsLoading && allProjects.length === 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {[1, 2, 3].map((n) => (
                    <div
                      key={n}
                      className="h-80 rounded-xl bg-zinc-200/60 dark:bg-zinc-900 animate-pulse border border-zinc-200 dark:border-zinc-800"
                    />
                  ))}
                </div>
              ) : allProjects.length === 0 ? (
                <div className="py-16 px-6 text-center bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl">
                  <h3 className="text-base font-semibold text-zinc-950 dark:text-zinc-100 mb-1.5">
                    No published projects yet
                  </h3>
                  <p className="text-sm text-zinc-600 dark:text-zinc-400 max-w-md mx-auto mb-5">
                    Start building in the workspace or publish your own website project to the catalog.
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => navigateTo('workspace')}
                      className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-lg transition-colors cursor-pointer"
                    >
                      <Code2 className="w-3.5 h-3.5" />
                      <span>Open Workspace</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openPublishPage(null)}
                      className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-zinc-900 dark:text-zinc-100 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-700 rounded-lg transition-colors cursor-pointer"
                    >
                      <BookmarkPlus className="w-3.5 h-3.5" />
                      <span>Publish Project</span>
                    </button>
                  </div>
                </div>
              ) : filteredProjects.length === 0 ? (
                <div className="py-16 text-center bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl">
                  <p className="text-sm text-zinc-600 dark:text-zinc-400 mb-3">
                    No projects match your current filters.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setCategoryFilter('All');
                      setPriceFilter('all');
                      setSortBy('featured');
                    }}
                    className="px-4 py-2 text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    Reset filters
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {filteredProjects.map((project) => (
                    <ProjectCard
                      key={project.id}
                      project={project}
                      isOwned={ownedProjectIds.has(project.id)}
                      canDelete={Boolean(
                        user &&
                          user.emailVerified &&
                          project.isSyncedToCloud &&
                          (isAdmin || project.ownerId === user.uid),
                      )}
                      onDelete={(proj) => handleDeleteProject(proj.id)}
                      onInspect={(proj, startInEditor) => {
                        void recordProjectMetric(proj, 'views');
                        setWorkbenchEditStart(Boolean(startInEditor));
                        setWorkbenchProject(proj);
                      }}
                      onOpenInWorkspace={handleOpenInWorkspace}
                      onDownloadOrBuy={handleCardDownloadOrBuy}
                    />
                  ))}
                </div>
              )}
            </section>
        ) : (
          /* Glossy Pitch-Black Single-Screen Hero */
          <section className="relative z-10 flex-1 min-h-0 overflow-hidden flex items-center py-6 sm:py-8">
            <div className="relative w-full max-w-6xl mx-auto px-6">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
                {/* Left Column: Clean Typography, Single Focused Value Prop & Refined Actions */}
                <div className="lg:col-span-5 flex flex-col justify-center">
                  <div className="w-full max-w-[396px]">
                    <h1 className="font-robotic text-3xl sm:text-4xl lg:text-[42px] font-extrabold tracking-[0.02em] leading-[1.12] text-slate-950 dark:text-white mb-4">
                      <span className="block">Build. Edit.</span>
                      <span className="block">Deploy.</span>
                    </h1>

                    <p className="text-[15px] sm:text-base text-slate-600 dark:text-zinc-400 leading-[1.6] tracking-[0.005em] mb-7">
                      Clean web templates, live code editing, and instant hosting in one workspace.
                    </p>

                    <div className="flex flex-wrap items-center gap-3 mb-7">
                      <button
                        type="button"
                        onClick={() => navigateTo('workspace')}
                        className="inline-flex items-center justify-center gap-2 h-10 px-5 text-[13px] font-medium text-white bg-blue-600 hover:bg-blue-500 rounded-lg border border-blue-400/25 shadow-xs transition-all duration-150 active:scale-[0.985] whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <span>Open Workspace</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => navigateTo('projects')}
                        className="inline-flex items-center justify-center gap-2 h-10 px-5 text-[13px] font-medium text-slate-900 dark:text-zinc-200 bg-white hover:bg-slate-50 dark:bg-white/[0.06] dark:hover:bg-white/[0.1] border border-slate-300 dark:border-white/[0.14] backdrop-blur-md rounded-lg transition-all duration-150 active:scale-[0.985] whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <LayoutGrid className="w-3.5 h-3.5 text-blue-600 dark:text-zinc-300" />
                        <span>Browse Templates</span>
                      </button>
                    </div>

                    <div className="pt-5 border-t border-slate-200/80 dark:border-white/[0.1] flex flex-wrap items-start justify-between gap-x-5 gap-y-3">
                      <div>
                        <div className="text-xs font-medium tracking-tight text-slate-900 dark:text-zinc-200 whitespace-nowrap">
                          Instant Deploy
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-zinc-500 mt-0.5 whitespace-nowrap">
                          Live in seconds
                        </div>
                      </div>
                      <div>
                        <div className="text-xs font-medium tracking-tight text-slate-900 dark:text-zinc-200 whitespace-nowrap">
                          Clean Code
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-zinc-500 mt-0.5 whitespace-nowrap">
                          Editable source
                        </div>
                      </div>
                      <div>
                        <div className="text-xs font-medium tracking-tight text-slate-900 dark:text-zinc-200 whitespace-nowrap">
                          Global Hosting
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-zinc-500 mt-0.5 whitespace-nowrap">
                          Edge network
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Right Column: Compact Glossy Pitch-Black Dual Showcase */}
                <div className="hidden sm:block lg:col-span-7 relative">
                  <div className="relative mx-auto max-w-[600px] pb-12 lg:pb-14">
                    {/* Back Frame: Glossy Pitch-Black Code Editor */}
                    <div className="relative w-full lg:w-[86%] rounded-xl overflow-hidden border border-slate-300/80 dark:border-white/[0.14] bg-[#050507] dark:bg-black shadow-[0_28px_70px_-18px_rgba(0,0,0,0.9)]">
                      {/* Glossy Diagonal Specular Sheen */}
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 bg-gradient-to-br from-white/[0.06] via-transparent to-transparent"
                      />

                      <div className="relative h-8 px-3.5 border-b border-white/[0.08] bg-[#08080b] flex items-center justify-between">
                        <div className="flex items-center gap-1.5">
                          <span className="w-2.5 h-2.5 rounded-full bg-white/15" />
                          <span className="w-2.5 h-2.5 rounded-full bg-white/15" />
                          <span className="w-2.5 h-2.5 rounded-full bg-white/15" />
                        </div>
                        <span className="text-[11px] font-mono text-zinc-400">index.html</span>
                        <span className="w-8" aria-hidden="true" />
                      </div>

                      <div className="relative flex min-h-[225px] lg:min-h-[245px]">
                        <div
                          aria-hidden="true"
                          className="w-10 shrink-0 border-r border-white/[0.06] bg-[#030305] py-3.5 flex flex-col items-center gap-4 text-zinc-600"
                        >
                          <Home className="w-3.5 h-3.5 text-zinc-300" />
                          <Folder className="w-3.5 h-3.5" />
                          <Search className="w-3.5 h-3.5" />
                          <Settings className="w-3.5 h-3.5" />
                        </div>

                        <div className="flex-1 px-4 py-4 font-mono text-xs leading-6 select-none overflow-hidden">
                          <div className="flex gap-4">
                            <span className="text-zinc-600 w-3 text-right tabular-nums">1</span>
                            <span className="text-zinc-500">&lt;!DOCTYPE html&gt;</span>
                          </div>
                          <div className="flex gap-4">
                            <span className="text-zinc-600 w-3 text-right tabular-nums">2</span>
                            <span>
                              <span className="text-sky-400">&lt;html </span>
                              <span className="text-emerald-400">lang</span>
                              <span className="text-zinc-400">=</span>
                              <span className="text-amber-300">&quot;en&quot;</span>
                              <span className="text-sky-400">&gt;</span>
                            </span>
                          </div>
                          <div className="flex gap-4">
                            <span className="text-zinc-600 w-3 text-right tabular-nums">3</span>
                            <span className="text-sky-400">&lt;head&gt;</span>
                          </div>
                          <div className="flex gap-4">
                            <span className="text-zinc-600 w-3 text-right tabular-nums">4</span>
                            <span className="pl-4">
                              <span className="text-sky-400">&lt;title&gt;</span>
                              <span className="text-zinc-100">LostAtom</span>
                              <span className="text-sky-400">&lt;/title&gt;</span>
                            </span>
                          </div>
                          <div className="flex gap-4">
                            <span className="text-zinc-600 w-3 text-right tabular-nums">5</span>
                            <span className="text-sky-400">&lt;/head&gt;</span>
                          </div>
                          <div className="flex gap-4">
                            <span className="text-zinc-600 w-3 text-right tabular-nums">6</span>
                            <span className="text-sky-400">&lt;body&gt;</span>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Front Frame: Glossy Obsidian Live Preview Window */}
                    <div className="relative mt-[-84px] lg:mt-0 lg:absolute lg:right-0 lg:bottom-0 ml-auto w-[72%] lg:w-[62%] rounded-xl overflow-hidden border border-white/[0.18] bg-black shadow-[0_28px_68px_-12px_rgba(0,0,0,0.98)]">
                      <div className="h-7 px-3 bg-[#08080b] border-b border-white/[0.08] flex items-center justify-between">
                        <div className="flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-white/20" />
                          <span className="w-2 h-2 rounded-full bg-white/20" />
                          <span className="w-2 h-2 rounded-full bg-white/20" />
                        </div>
                        <LostAtomWordmark className="text-[11px]" forceLightText />
                        <button
                          type="button"
                          onClick={() => navigateTo('projects')}
                          aria-label="Explore projects from preview"
                          className="p-0.5 text-zinc-400 hover:text-white transition-colors cursor-pointer"
                        >
                          <Menu className="w-3 h-3" />
                        </button>
                      </div>

                      <div className="relative aspect-[16/9] bg-black overflow-hidden flex flex-col justify-center px-5">
                        <img
                          src="/src/assets/images/hero_alpine_night_1795939642107.jpg"
                          alt="LostAtom dark mountain website preview"
                          referrerPolicy="no-referrer"
                          className="absolute inset-0 w-full h-full object-cover object-center grayscale brightness-[0.72] contrast-[1.22]"
                        />
                        <div
                          className="absolute inset-0 bg-gradient-to-r from-black/95 via-black/70 to-black/25"
                          aria-hidden="true"
                        />
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0 bg-gradient-to-b from-white/[0.07] via-transparent to-transparent"
                        />

                        <div className="relative z-10 flex flex-col items-start text-left">
                          <p className="font-display text-base sm:text-lg font-bold tracking-tight text-white leading-tight">
                            Dream Bigger.
                          </p>
                          <p className="font-display text-base sm:text-lg font-semibold tracking-tight text-zinc-400 leading-tight mb-3">
                            Build Better.
                          </p>
                          <button
                            type="button"
                            onClick={() => navigateTo('workspace')}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-[11px] font-medium text-white bg-white/[0.1] border border-white/[0.2] hover:bg-white/[0.18] transition-colors backdrop-blur-md cursor-pointer"
                          >
                            <span>Get Started</span>
                            <ArrowRight className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>
        )}
      </main>

      {/* Interactive Live Code Workbench */}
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

      {/* Checkout / License Acquisition Modal */}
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
        onOpenPublish={() => openPublishPage(null)}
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
                      href="https://github.com/settings/tokens/new?scopes=repo,read:user&description=Lostatom+Studio"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100 transition-colors"
                    >
                      <span>Create token</span>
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
                    Requires classic scopes <span className="font-mono text-zinc-700 dark:text-zinc-300">repo</span> &amp; <span className="font-mono text-zinc-700 dark:text-zinc-300">read:user</span>, or fine-grained contents access. Saved securely in an encrypted cookie for 30 days so you can push updates anytime.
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
