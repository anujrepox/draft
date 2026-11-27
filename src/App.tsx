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
  BudgetRange,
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
  TimelineOption,
} from './types';
import {
  downloadProjectZip,
  generateLicenseKey,
  slugify,
} from './utils/zipDownload';
import { parseCollabHashParams } from './utils/workspaceCollab';
import {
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
import { CustomRequestSection } from './components/CustomRequestSection';
import { LibraryDrawer } from './components/LibraryDrawer';
import { WorkspacePage } from './components/WorkspacePage';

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

function StudioApp() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    if (typeof document !== 'undefined') {
      return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
    }
    return 'light';
  });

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
  const [activePage, setActivePage] = useState<'home' | 'projects' | 'workspace' | 'custom-work' | 'publish'>(() => {
    if (typeof window !== 'undefined') {
      const h = window.location.hash;
      if (h.startsWith('#/projects')) return 'projects';
      if (h.startsWith('#/custom-work')) return 'custom-work';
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
    page: 'home' | 'projects' | 'workspace' | 'custom-work' | 'publish',
    sectionId?: string,
  ) => {
    setActivePage(page);
    setWorkbenchProject(null);
    setLibraryOpen(false);
    setProfileMenuOpen(false);
    const targetHash =
      page === 'projects'
        ? '#/projects'
        : page === 'custom-work'
          ? '#/custom-work'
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
        refreshGitHubConnection();
        showToast('GitHub account connected.');
      } else if (event.data?.type === 'NETLIFY_OAUTH_SUCCESS') {
        refreshDeployConnections();
        showToast('Netlify account connected.');
      }
    };

    const handleHashChange = () => {
      const h = window.location.hash;
      if (h.startsWith('#/projects')) {
        setActivePage('projects');
      } else if (h.startsWith('#/custom-work')) {
        setActivePage('custom-work');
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

  // Cloud catalog projects with local metric deltas (exclude legacy demo starter IDs)
  const allProjects = useMemo(() => {
    const legacyStarterIds = new Set([
      'monograph-studio',
      'kanso-storefront',
      'ledger-finance',
      'northstar-saas',
    ]);
    return cloudProjects
      .filter((p) => !legacyStarterIds.has(p.id))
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
    if (isAdmin) return cloudProjects;
    return cloudProjects.filter((p) => p.ownerId === user.uid);
  }, [cloudProjects, user, isAdmin]);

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
    try {
      const data = await fetchGitHubAuthUrl();
      if (!data.url) {
        setGithubSetupCallback(data.callbackUrl || `${window.location.origin}/auth/github/callback`);
        return;
      }
      const popup = window.open(data.url, 'github_oauth_popup', 'width=600,height=700');
      if (!popup) {
        showToast('Please allow popups for this site to connect your GitHub account.');
      }
    } catch {
      showToast('Unable to start GitHub connection.');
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

    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'projects', id), {
        title: payload.title,
        slug: baseSlug,
        summary: payload.summary,
        category: payload.category,
        priceCents: payload.priceCents,
        stackLabel: payload.stackLabel,
        coverImage: '',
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
          buyerEmail: user.email || 'verified-user@draftline.local',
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

  // Submit custom modification request
  const handleSubmitInquiry = async (payload: {
    senderName: string;
    senderEmail: string;
    projectId: string;
    projectTitle: string;
    budgetRange: BudgetRange;
    timeline: TimelineOption;
    details: string;
    customCodeSnippet: string;
  }) => {
    if (!user) throw new Error('Please sign in first.');
    const inquiryId = `inq_${user.uid.slice(0, 20)}_${Date.now().toString(36)}`;
    const path = `inquiries/${inquiryId}`;
    try {
      await setDoc(doc(db, 'inquiries', inquiryId), {
        senderId: user.uid,
        senderName: payload.senderName,
        senderEmail: payload.senderEmail,
        projectId: payload.projectId,
        projectTitle: payload.projectTitle,
        budgetRange: payload.budgetRange,
        timeline: payload.timeline,
        details: payload.details,
        customCodeSnippet: payload.customCodeSnippet,
        status: 'New',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      showToast('Custom modification request sent.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  };

  // Update inquiry status (admin only)
  const handleUpdateInquiryStatus = async (inquiryId: string, status: InquiryStatus) => {
    const path = `inquiries/${inquiryId}`;
    try {
      await updateDoc(doc(db, 'inquiries', inquiryId), {
        status,
        updatedAt: serverTimestamp(),
      });
      showToast(`Request marked as ${status}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#FAFAFA] dark:bg-[#09090B] text-zinc-950 dark:text-zinc-100 transition-colors duration-150">
      {/* Strict 3-Zone Top Bar (hidden only on standalone Open Workspace IDE view) */}
      {activePage !== 'workspace' && (
        <header className="sticky top-0 z-40 bg-[#FAFAFA]/90 dark:bg-[#09090B]/90 backdrop-blur-md border-b border-zinc-200/80 dark:border-zinc-800/80">
          <div className="max-w-6xl mx-auto px-6 h-15 flex items-center justify-between gap-8">
            {/* Zone 1: Clean Brand Lockup */}
            <button
              type="button"
              onClick={() => navigateTo('home')}
              className="inline-flex items-center gap-2 font-display text-lg font-bold tracking-tight text-zinc-950 dark:text-zinc-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <svg
                className="w-4 h-4 text-blue-700 dark:text-blue-500 shrink-0"
                viewBox="0 0 20 20"
                fill="none"
                aria-hidden="true"
              >
                <rect
                  x="2"
                  y="2"
                  width="16"
                  height="16"
                  rx="3"
                  stroke="currentColor"
                  strokeWidth="1.75"
                />
                <path
                  d="M7 2V18M7 9H18"
                  stroke="currentColor"
                  strokeWidth="1.5"
                />
              </svg>
              <span>Draftline</span>
            </button>

            {/* Zone 2: Concise single-line nav links with real active states */}
            <nav className="hidden sm:flex items-center gap-6 md:gap-7 text-[13px] font-medium text-zinc-500 dark:text-zinc-400">
              <button
                type="button"
                onClick={() => navigateTo('projects')}
                className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer py-1 ${
                  activePage === 'projects'
                    ? 'text-zinc-950 dark:text-zinc-50 font-semibold'
                    : 'hover:text-zinc-950 dark:hover:text-zinc-100'
                }`}
              >
                Projects
              </button>
              <button
                type="button"
                onClick={() => navigateTo('workspace')}
                className="hover:text-zinc-950 dark:hover:text-zinc-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer py-1"
              >
                Open Workspace
              </button>
              <button
                type="button"
                onClick={() => navigateTo('custom-work')}
                className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer py-1 ${
                  activePage === 'custom-work'
                    ? 'text-zinc-950 dark:text-zinc-50 font-semibold'
                    : 'hover:text-zinc-950 dark:hover:text-zinc-100'
                }`}
              >
                Custom Work
              </button>
              <button
                type="button"
                onClick={() => openPublishPage(null)}
                className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer py-1 ${
                  activePage === 'publish'
                    ? 'text-zinc-950 dark:text-zinc-50 font-semibold'
                    : 'hover:text-zinc-950 dark:hover:text-zinc-100'
                }`}
              >
                Publish
              </button>
            </nav>

            {/* Zone 3: Theme Switch + Single Primary Action */}
            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={toggleTheme}
                aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
                className="p-2 text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 border border-zinc-200 dark:border-zinc-800 rounded-lg bg-white dark:bg-zinc-900 transition-colors cursor-pointer"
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
                    className="inline-flex items-center gap-2 pl-1.5 pr-2.5 py-1.5 text-xs font-medium text-zinc-900 dark:text-zinc-100 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100/80 dark:hover:bg-zinc-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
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
                            <span>My Library</span>
                          </span>
                          <span className="text-[11px] font-mono tabular-nums text-zinc-400">
                            {combinedPurchases.length + myUploadedProjects.length}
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
                  className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-zinc-900 dark:text-zinc-100 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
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
            className="sm:hidden border-t border-zinc-200/80 dark:border-zinc-800/80 px-4 py-2 flex items-center gap-5 overflow-x-auto text-xs font-medium text-zinc-500 dark:text-zinc-400"
          >
            <button
              type="button"
              onClick={() => navigateTo('projects')}
              className={`whitespace-nowrap shrink-0 cursor-pointer ${
                activePage === 'projects' ? 'text-zinc-950 dark:text-zinc-100 font-semibold' : ''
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
              onClick={() => navigateTo('custom-work')}
              className={`whitespace-nowrap shrink-0 cursor-pointer ${
                activePage === 'custom-work' ? 'text-zinc-950 dark:text-zinc-100 font-semibold' : ''
              }`}
            >
              Custom Work
            </button>
            <button
              type="button"
              onClick={() => openPublishPage(null)}
              className={`whitespace-nowrap shrink-0 cursor-pointer ${
                activePage === 'publish' ? 'text-zinc-950 dark:text-zinc-100 font-semibold' : ''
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

      <main className="flex-1">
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
            onNotify={showToast}
          />
        ) : activePage === 'custom-work' ? (
          <CustomRequestSection
            projects={allProjects}
            user={user}
            selectedProjectForModify={modifyProjectTarget}
            attachedCodeSnippet={attachedCodeSnippet}
            onClearAttachedSnippet={() => setAttachedCodeSnippet('')}
            onBackToProjects={() => navigateTo('home')}
            onSignIn={handleSignIn}
            onSubmitInquiry={handleSubmitInquiry}
          />
        ) : activePage === 'publish' ? (
          <PublishPage
            initialDraft={publishDraft}
            user={user}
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
          /* Editorial Split Hero (Homepage) */
          <section className="max-w-6xl mx-auto px-6 pt-12 pb-16">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
              <div className="lg:col-span-6 flex flex-col justify-center">
                <p className="text-xs font-medium text-blue-700 dark:text-blue-400 mb-3">
                  Browser IDE &amp; Template Catalog
                </p>
                <h1 className="font-display text-4xl sm:text-[46px] font-bold tracking-tight text-zinc-950 dark:text-zinc-50 leading-[1.06] text-balance mb-4">
                  Websites you can inspect, edit live, and deploy.
                </h1>
                <p className="text-[15px] text-zinc-600 dark:text-zinc-400 leading-relaxed max-w-lg mb-7">
                  Preview source templates in real time, customize code or collaborate in the browser workspace, and publish straight to your preferred host.
                </p>

                <div className="flex flex-wrap items-center gap-3 mb-9">
                  <button
                    type="button"
                    onClick={() => navigateTo('workspace')}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Code2 className="w-4 h-4" />
                    <span>Open Workspace</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateTo('projects')}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-zinc-900 dark:text-zinc-100 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <span>Browse Projects</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>

                <dl className="grid grid-cols-3 gap-5 pt-6 border-t border-zinc-200/80 dark:border-zinc-800/80 max-w-lg">
                  <div>
                    <dt className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                      Multi-file Editor
                    </dt>
                    <dd className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                      Folders, ZIP &amp; GitHub
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                      Collaboration
                    </dt>
                    <dd className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                      Live rooms &amp; diffs
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                      One-click Ship
                    </dt>
                    <dd className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                      6 hosting targets
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="lg:col-span-6">
                <div className="rounded-xl overflow-hidden border border-zinc-200/90 dark:border-zinc-800 bg-white dark:bg-zinc-900">
                  <div className="h-9 px-3.5 border-b border-zinc-200/80 dark:border-zinc-800 bg-zinc-50/80 dark:bg-zinc-950 flex items-center justify-between text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
                    <span className="truncate">draftline.studio / architecture-editorial</span>
                    <span className="text-zinc-400 dark:text-zinc-500 shrink-0">Responsive Preview</span>
                  </div>
                  <div className="aspect-[16/10] bg-zinc-100 dark:bg-zinc-950 overflow-hidden">
                    <img
                      src="/src/assets/images/showcase_architecture_editorial_1795321335904.jpg"
                      alt="Architectural website project preview"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                </div>
              </div>
            </div>
          </section>
        )}
      </main>

      {/* Clean Studio Footer (shown outside standalone Workspace view) */}
      {activePage !== 'workspace' && (
        <footer className="border-t border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#09090B]">
          <div className="max-w-6xl mx-auto px-6 py-7 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-zinc-500 dark:text-zinc-400">
            <div className="flex items-center gap-3">
              <span className="font-display font-semibold text-zinc-950 dark:text-zinc-100">
                Draftline
              </span>
              <span aria-hidden="true">·</span>
              <span>© 2026 Personal Use Website Templates &amp; Source Code</span>
            </div>
            <div className="flex items-center gap-6">
              <button
                type="button"
                onClick={() => navigateTo('workspace')}
                className="hover:text-zinc-950 dark:hover:text-zinc-100 cursor-pointer"
              >
                Workspace
              </button>
              <button
                type="button"
                onClick={() => navigateTo('projects')}
                className="hover:text-zinc-950 dark:hover:text-zinc-100 cursor-pointer"
              >
                Catalog
              </button>
              <button
                type="button"
                onClick={() => navigateTo('custom-work')}
                className="hover:text-zinc-950 dark:hover:text-zinc-100 cursor-pointer"
              >
                Custom Requests
              </button>
              <button
                type="button"
                onClick={() => openPublishPage(null)}
                className="hover:text-zinc-950 dark:hover:text-zinc-100 cursor-pointer"
              >
                Publish Project
              </button>
            </div>
          </div>
        </footer>
      )}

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
          navigateTo('custom-work');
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

      {/* Account Library & Studio Inbox Drawer */}
      <LibraryDrawer
        isOpen={libraryOpen}
        user={user}
        isAdmin={isAdmin}
        githubStatus={githubStatus}
        purchases={combinedPurchases}
        myProjects={myUploadedProjects}
        inquiries={inquiries}
        allProjects={allProjects}
        onClose={() => setLibraryOpen(false)}
        onSignOut={handleSignOut}
        onConnectGitHub={handleConnectGitHub}
        onDisconnectGitHub={handleDisconnectGitHub}
        onDownloadProject={(proj, licenseKey) => {
          downloadProjectZip({
            title: proj.title,
            slug: proj.slug,
            authorName: proj.authorName,
            licenseType: proj.licenseType,
            licenseKey,
            htmlCode: proj.htmlCode,
            cssCode: proj.cssCode,
            jsCode: proj.jsCode,
          });
          void recordProjectMetric(proj, 'downloads');
          showToast(`Downloading ${proj.slug}.zip`);
        }}
        onInspectProject={(proj) => {
          void recordProjectMetric(proj, 'views');
          setWorkbenchEditStart(true);
          setWorkbenchProject(proj);
        }}
        onDeleteProject={handleDeleteProject}
        onUpdateInquiryStatus={handleUpdateInquiryStatus}
      />

      {/* GitHub OAuth Setup Guidance Dialog (when Client ID/Secret not yet added) */}
      {githubSetupCallback && (
        <div
          className="fixed inset-0 z-60 flex items-center justify-center bg-zinc-950/60 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-label="GitHub OAuth Setup"
        >
          <div className="w-full max-w-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-6 shadow-xl space-y-4">
            <h3 className="text-base font-semibold text-zinc-950 dark:text-zinc-100">
              Configure GitHub OAuth App
            </h3>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              To enable one-click GitHub sign-in and repository pushing, create a GitHub OAuth App and add <span className="font-mono text-xs">GITHUB_CLIENT_ID</span> and <span className="font-mono text-xs">GITHUB_CLIENT_SECRET</span> in AI Studio Secrets.
            </p>
            <div className="p-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800">
              <div className="text-xs text-zinc-500 dark:text-zinc-400 mb-1">
                Authorization callback URL
              </div>
              <code className="text-xs font-mono text-zinc-950 dark:text-zinc-100 break-all">
                {githubSetupCallback}
              </code>
            </div>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Note: You can still import any public GitHub repository right now inside Publish without configuring OAuth.
            </p>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setGithubSetupCallback(null)}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer"
              >
                Got it
              </button>
            </div>
          </div>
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
