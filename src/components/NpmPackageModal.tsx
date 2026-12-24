import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BarChart3,
  Box,
  Camera,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Cpu,
  Download,
  ExternalLink,
  FileCode2,
  FolderDown,
  Globe,
  Hand,
  KeyRound,
  Layers,
  Loader2,
  Music,
  Package,
  PersonStanding,
  Plus,
  QrCode,
  Search,
  Server,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { NpmPackageSizeInfo, NpmSearchResultItem, WorkspaceFile } from '../types';
import {
  buildModuleImportStatement,
  buildRemovedPackageJsonContent,
  buildUpdatedPackageJsonContent,
  fetchNpmModuleBundle,
  fetchNpmPackageSize,
  formatPackageBytes,
  formatPackageDownloads,
  parsePackageJsonDeps,
  sanitizeModuleFilename,
  searchNpmPackages,
} from '../utils/npmApi';
import {
  filterCuratedCatalog,
  NPM_CATALOG_CATEGORIES,
  NPM_CURATED_CATALOG,
  NpmCatalogCategoryId,
} from '../utils/npmCatalog';

interface NpmPackageModalProps {
  isOpen: boolean;
  onClose: () => void;
  files: WorkspaceFile[];
  activeFilePath?: string | null;
  siteTitle: string;
  isBlackSurface: boolean;
  isReadOnly: boolean;
  initialCategory?: NpmCatalogCategoryId;
  initialQuery?: string;
  onWritePackageJson: (
    nextContent: string,
    summaryMessage: string,
    options?: { openFileTab?: boolean },
  ) => void;
  onInsertIntoCode?: (params: {
    pkgName: string;
    versionRange: string;
    nextPackageJson: string | null;
  }) => void;
  onSaveLocalModule?: (params: {
    pkgName: string;
    version: string;
    filename: string;
    code: string;
    andPreview?: boolean;
  }) => void;
  onOpenPackageJsonFile: () => void;
}

type CategoryFilterId = NpmCatalogCategoryId | 'installed';

interface UnifiedPackageRow {
  name: string;
  version?: string;
  description: string;
  category: NpmCatalogCategoryId | 'registry';
}

const ReactAtomIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <circle cx="12" cy="12" r="2" fill="currentColor" />
    <ellipse cx="12" cy="12" rx="9.5" ry="4" stroke="currentColor" strokeWidth="1.4" />
    <ellipse
      cx="12"
      cy="12"
      rx="9.5"
      ry="4"
      stroke="currentColor"
      strokeWidth="1.4"
      transform="rotate(60 12 12)"
    />
    <ellipse
      cx="12"
      cy="12"
      rx="9.5"
      ry="4"
      stroke="currentColor"
      strokeWidth="1.4"
      transform="rotate(120 12 12)"
    />
  </svg>
);

const MediaPipePrismIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M12 3.5L20.5 18.5H3.5L12 3.5Z"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinejoin="round"
    />
    <path
      d="M12 8.75L16.25 16.25H7.75L12 8.75Z"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinejoin="round"
    />
  </svg>
);

const Html5ShieldIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M4.75 3.75H19.25L17.9 18.3L12 20.25L6.1 18.3L4.75 3.75Z"
      stroke="currentColor"
      strokeWidth="1.55"
      strokeLinejoin="round"
    />
    <path
      d="M8.4 8.25H15.6M8.7 11.4H15.3L14.9 14.9L12 15.8L9.1 14.9L8.9 13.4"
      stroke="currentColor"
      strokeWidth="1.45"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const PackageIconGlyph: React.FC<{
  name: string;
  category?: NpmCatalogCategoryId | 'registry';
  size?: 'sm' | 'lg';
}> = ({ name, category, size = 'sm' }) => {
  const lower = name.toLowerCase();
  const iconCls = size === 'lg' ? 'w-5 h-5' : 'w-4 h-4';
  const vectorCls = size === 'lg' ? 'w-5.5 h-5.5' : 'w-[17px] h-[17px]';

  if (
    lower === 'lucide' ||
    lower === 'lucide-react' ||
    lower.includes('heroicons') ||
    lower === 'react-icons'
  ) {
    return <Sparkles className={iconCls} strokeWidth={1.65} />;
  }
  if (lower === 'framer-motion' || lower === 'motion' || lower === 'gsap' || lower === 'animejs') {
    return <Activity className={iconCls} strokeWidth={1.7} />;
  }
  if (lower === 'zustand' || lower.includes('redux') || lower === 'jotai' || lower === 'clsx') {
    return <Layers className={iconCls} strokeWidth={1.65} />;
  }
  if (lower.includes('react')) {
    return <ReactAtomIcon className={vectorCls} />;
  }
  if (lower === '@mediapipe/tasks-vision') {
    return <MediaPipePrismIcon className={vectorCls} />;
  }
  if (lower.startsWith('html5-') || lower === 'html2canvas') {
    return <Html5ShieldIcon className={vectorCls} />;
  }
  if (lower.includes('hands') || lower.includes('hand-pose')) {
    return <Hand className={iconCls} strokeWidth={1.65} />;
  }
  if (lower.includes('pose')) {
    return <PersonStanding className={iconCls} strokeWidth={1.7} />;
  }
  if (lower.includes('qr') || lower.includes('zxing') || lower.includes('quagga')) {
    return <QrCode className={iconCls} strokeWidth={1.65} />;
  }
  if (
    lower.includes('webcam') ||
    lower.includes('camera') ||
    lower.includes('cropper') ||
    lower.includes('image-compression') ||
    lower.includes('selfie') ||
    lower.includes('face-api')
  ) {
    return <Camera className={iconCls} strokeWidth={1.65} />;
  }
  if (
    lower.includes('face_mesh') ||
    lower === 'three' ||
    lower.includes('three') ||
    lower.includes('babylon') ||
    lower === 'ogl' ||
    lower.includes('particles')
  ) {
    return <Box className={iconCls} strokeWidth={1.65} />;
  }
  if (
    lower.includes('crypto') ||
    lower === 'jose' ||
    lower.includes('jwt') ||
    lower.includes('bcrypt') ||
    lower === 'helmet' ||
    lower === 'dompurify' ||
    lower.includes('clerk') ||
    lower.includes('auth0')
  ) {
    return <ShieldCheck className={iconCls} strokeWidth={1.65} />;
  }
  if (lower === 'nanoid' || lower === 'uuid' || lower === 'zod' || lower === 'valibot' || lower === 'yup') {
    return <KeyRound className={iconCls} strokeWidth={1.65} />;
  }
  if (
    lower.includes('chart') ||
    lower === 'd3' ||
    lower === 'recharts' ||
    lower === 'echarts' ||
    lower.includes('plotly')
  ) {
    return <BarChart3 className={iconCls} strokeWidth={1.65} />;
  }
  if (lower.includes('leaflet') || lower.includes('map') || lower === 'cobe' || lower.includes('topojson')) {
    return <Globe className={iconCls} strokeWidth={1.65} />;
  }
  if (
    lower === 'tone' ||
    lower === 'howler' ||
    lower.includes('wave') ||
    lower === 'hls.js' ||
    lower === 'plyr' ||
    lower === 'video.js' ||
    lower === 'dashjs' ||
    lower === 'meyda' ||
    lower === 'lamejs'
  ) {
    return <Music className={iconCls} strokeWidth={1.65} />;
  }
  if (
    lower === '@google/genai' ||
    lower === 'ai' ||
    lower === 'openai' ||
    lower.includes('anthropic') ||
    lower.includes('tfjs') ||
    lower.includes('tensorflow') ||
    lower.includes('tesseract')
  ) {
    return <Cpu className={iconCls} strokeWidth={1.65} />;
  }
  if (
    lower === 'express' ||
    lower === 'hono' ||
    lower === 'fastify' ||
    lower === 'ws' ||
    lower === 'pg' ||
    lower === 'ioredis' ||
    lower === 'mongoose' ||
    lower.includes('prisma') ||
    lower.includes('socket') ||
    lower.includes('sqlite') ||
    lower.includes('drizzle')
  ) {
    return <Server className={iconCls} strokeWidth={1.65} />;
  }
  if (lower === 'canvas-confetti') {
    return <Sparkles className={iconCls} strokeWidth={1.65} />;
  }
  if (
    lower.includes('markdown') ||
    lower === 'marked' ||
    lower === 'mermaid' ||
    lower === 'shiki' ||
    lower === 'codemirror' ||
    lower === 'quill' ||
    lower.includes('yaml')
  ) {
    return <FileCode2 className={iconCls} strokeWidth={1.65} />;
  }

  switch (category) {
    case 'camera':
      return <Camera className={iconCls} strokeWidth={1.65} />;
    case 'three':
      return <Box className={iconCls} strokeWidth={1.65} />;
    case 'charts':
      return <Activity className={iconCls} strokeWidth={1.65} />;
    case 'media':
      return <Music className={iconCls} strokeWidth={1.65} />;
    case 'ui':
      return <Layers className={iconCls} strokeWidth={1.65} />;
    case 'backend':
      return <Server className={iconCls} strokeWidth={1.65} />;
    default:
      return <Package className={iconCls} strokeWidth={1.65} />;
  }
};

export const NpmPackageModal: React.FC<NpmPackageModalProps> = ({
  isOpen,
  onClose,
  files,
  activeFilePath,
  siteTitle,
  isBlackSurface,
  isReadOnly,
  initialCategory,
  initialQuery,
  onWritePackageJson,
  onInsertIntoCode,
  onSaveLocalModule,
  onOpenPackageJsonFile,
}) => {
  const [query, setQuery] = useState(initialQuery ?? '');
  const [activeCategory, setActiveCategory] = useState<CategoryFilterId>(
    initialCategory ?? 'all',
  );
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [registryResults, setRegistryResults] = useState<NpmSearchResultItem[]>([]);

  const [selectedName, setSelectedName] = useState<string | null>('react-webcam');
  const [selectedVersion, setSelectedVersion] = useState<string | undefined>(undefined);
  const [sizeLoading, setSizeLoading] = useState(false);
  const [sizeError, setSizeError] = useState<string | null>(null);
  const [sizeInfo, setSizeInfo] = useState<NpmPackageSizeInfo | null>(null);
  const [copiedSnippet, setCopiedSnippet] = useState(false);
  const [downloadingMode, setDownloadingMode] = useState<'save' | 'disk' | null>(null);
  const [bundleStatus, setBundleStatus] = useState<string | null>(null);
  const [registryMenuOpen, setRegistryMenuOpen] = useState(false);
  const [tabsScrollState, setTabsScrollState] = useState<{ left: boolean; right: boolean }>({
    left: false,
    right: false,
  });

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const registryMenuRef = useRef<HTMLDivElement | null>(null);
  const tabsScrollRef = useRef<HTMLDivElement | null>(null);

  const pkgInfo = useMemo(() => parsePackageJsonDeps(files), [files]);
  const totalDepsCount =
    Object.keys(pkgInfo.dependencies).length + Object.keys(pkgInfo.devDependencies).length;

  const localModulePathSet = useMemo(() => {
    const set = new Set<string>();
    for (const f of files) {
      if (!f.isBinary && f.path.toLowerCase().startsWith('libs/')) {
        set.add(f.path.toLowerCase());
      }
    }
    return set;
  }, [files]);

  const installedList = useMemo(() => {
    const q = query.trim().toLowerCase();
    const out: Array<{
      name: string;
      range: string;
      section: 'dependencies' | 'devDependencies';
      description: string;
      category: NpmCatalogCategoryId | 'registry';
    }> = [];
    for (const [name, range] of Object.entries(pkgInfo.dependencies)) {
      if (q && !name.toLowerCase().includes(q)) continue;
      const curated = NPM_CURATED_CATALOG.find((c) => c.name === name);
      out.push({
        name,
        range,
        section: 'dependencies',
        description: curated?.description || 'Workspace production dependency',
        category: curated?.category || 'registry',
      });
    }
    for (const [name, range] of Object.entries(pkgInfo.devDependencies)) {
      if (q && !name.toLowerCase().includes(q)) continue;
      const curated = NPM_CURATED_CATALOG.find((c) => c.name === name);
      out.push({
        name,
        range,
        section: 'devDependencies',
        description: curated?.description || 'Workspace development dependency',
        category: curated?.category || 'registry',
      });
    }
    return out;
  }, [pkgInfo, query]);

  const curatedMatches = useMemo(() => {
    if (activeCategory === 'installed') return [];
    return filterCuratedCatalog(query, activeCategory);
  }, [query, activeCategory]);

  const displayRows: UnifiedPackageRow[] = useMemo(() => {
    if (activeCategory === 'installed') return [];
    const cleanQuery = query.trim();
    const seen = new Set<string>();
    const combined: UnifiedPackageRow[] = [];

    for (const item of curatedMatches) {
      seen.add(item.name);
      const regMatch = registryResults.find((r) => r.name === item.name);
      combined.push({
        name: item.name,
        version: regMatch?.version,
        description: item.description,
        category: item.category,
      });
    }

    if (cleanQuery) {
      for (const reg of registryResults) {
        if (seen.has(reg.name)) continue;
        seen.add(reg.name);
        combined.push({
          name: reg.name,
          version: reg.version,
          description: reg.description,
          category: 'registry',
        });
      }
    }

    return combined;
  }, [curatedMatches, registryResults, query, activeCategory]);

  useEffect(() => {
    if (!isOpen) return;
    if (initialCategory) {
      setActiveCategory(initialCategory);
    }
    if (typeof initialQuery === 'string') {
      setQuery(initialQuery);
    }
    setRegistryMenuOpen(false);
    const t = window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 30);
    return () => window.clearTimeout(t);
  }, [isOpen, initialCategory, initialQuery]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (registryMenuOpen) {
          setRegistryMenuOpen(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, registryMenuOpen, onClose]);

  useEffect(() => {
    if (!registryMenuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (registryMenuRef.current && !registryMenuRef.current.contains(e.target as Node)) {
        setRegistryMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [registryMenuOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const el = tabsScrollRef.current;
    if (!el) return;
    const updateFade = () => {
      setTabsScrollState({
        left: el.scrollLeft > 4,
        right: el.scrollLeft + el.clientWidth < el.scrollWidth - 4,
      });
    };
    updateFade();
    el.addEventListener('scroll', updateFade, { passive: true });
    window.addEventListener('resize', updateFade);
    return () => {
      el.removeEventListener('scroll', updateFade);
      window.removeEventListener('resize', updateFade);
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || activeCategory === 'installed') return;
    const clean = query.trim();
    if (!clean) {
      setRegistryResults([]);
      setSearchError(null);
      setSearching(false);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setSearching(true);
      setSearchError(null);
      try {
        const list = await searchNpmPackages(clean, controller.signal);
        setRegistryResults(list);
      } catch (err) {
        if ((err as Error)?.name !== 'AbortError') {
          setSearchError(err instanceof Error ? err.message : 'Unable to search npm registry.');
        }
      } finally {
        setSearching(false);
      }
    }, 220);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [query, isOpen, activeCategory]);

  useEffect(() => {
    if (!isOpen || !selectedName) {
      setSizeInfo(null);
      setSizeError(null);
      return;
    }
    const controller = new AbortController();
    setSizeLoading(true);
    setSizeError(null);
    fetchNpmPackageSize(selectedName, selectedVersion, controller.signal)
      .then((info) => {
        setSizeInfo(info);
      })
      .catch((err) => {
        if ((err as Error)?.name !== 'AbortError') {
          setSizeError(err instanceof Error ? err.message : 'Could not inspect package metadata.');
          setSizeInfo(null);
        }
      })
      .finally(() => {
        setSizeLoading(false);
      });

    return () => controller.abort();
  }, [isOpen, selectedName, selectedVersion]);

  if (!isOpen) return null;

  const existingPkgFile = files.find(
    (f) => !f.isBinary && f.path.toLowerCase() === 'package.json',
  );

  const selectCategory = (catId: CategoryFilterId) => {
    setActiveCategory(catId);
    setBundleStatus(null);
    if (catId === 'installed') {
      if (installedList.length > 0) {
        setSelectedName(installedList[0].name);
        setSelectedVersion(undefined);
      }
      return;
    }
    if (!query.trim()) {
      const catMatches = filterCuratedCatalog('', catId);
      if (catMatches.length > 0 && !catMatches.some((item) => item.name === selectedName)) {
        setSelectedName(catMatches[0].name);
        setSelectedVersion(undefined);
      }
    }
  };

  const installPackage = (
    pkgName: string,
    versionHint: string | undefined,
    section: 'dependencies' | 'devDependencies',
    openFileTab = false,
  ) => {
    if (isReadOnly) return;
    if (pkgInfo.exists && !pkgInfo.valid) {
      setSizeError('Current package.json contains invalid JSON. Fix syntax before installing.');
      return;
    }
    const ver = versionHint && versionHint !== 'latest' ? versionHint : 'latest';
    const versionRange = ver === 'latest' ? 'latest' : `^${ver}`;
    try {
      const nextContent = buildUpdatedPackageJsonContent({
        existingContent: existingPkgFile ? existingPkgFile.content : null,
        projectTitle: siteTitle,
        packageName: pkgName,
        versionRange,
        section,
      });
      onWritePackageJson(nextContent, `Added ${pkgName}@${versionRange} to ${section}`, {
        openFileTab,
      });
    } catch (err) {
      setSizeError(err instanceof Error ? err.message : 'Unable to update package.json.');
    }
  };

  const handleInstallSelected = (section: 'dependencies' | 'devDependencies') => {
    if (!selectedName) return;
    const ver =
      sizeInfo?.name === selectedName && sizeInfo.version && sizeInfo.version !== 'latest'
        ? sizeInfo.version
        : selectedVersion;
    installPackage(selectedName, ver, section, false);
  };

  const handleAddAndPreview = () => {
    if (!selectedName || isReadOnly) return;
    if (pkgInfo.exists && !pkgInfo.valid) {
      setSizeError('Current package.json contains invalid JSON. Fix syntax before installing.');
      return;
    }
    const ver =
      sizeInfo?.name === selectedName && sizeInfo.version && sizeInfo.version !== 'latest'
        ? sizeInfo.version
        : selectedVersion;
    const cleanVer = ver && ver !== 'latest' ? ver : 'latest';
    const versionRange = cleanVer === 'latest' ? 'latest' : `^${cleanVer}`;

    let nextPkgJson: string | null = null;
    try {
      nextPkgJson = buildUpdatedPackageJsonContent({
        existingContent: existingPkgFile ? existingPkgFile.content : null,
        projectTitle: siteTitle,
        packageName: selectedName,
        versionRange,
        section: 'dependencies',
      });
    } catch (err) {
      setSizeError(err instanceof Error ? err.message : 'Unable to update package.json.');
      return;
    }

    if (onInsertIntoCode) {
      onInsertIntoCode({
        pkgName: selectedName,
        versionRange,
        nextPackageJson: nextPkgJson,
      });
      onClose();
    } else if (nextPkgJson) {
      onWritePackageJson(nextPkgJson, `Added ${selectedName}@${versionRange} to dependencies`, {
        openFileTab: false,
      });
    }
  };

  const handleDownloadOrSaveModule = async (mode: 'save' | 'disk') => {
    if (!selectedName || downloadingMode) return;
    if (mode === 'save' && isReadOnly) return;
    setSizeError(null);
    setBundleStatus(null);
    setDownloadingMode(mode);
    const ver =
      sizeInfo?.name === selectedName && sizeInfo.version && sizeInfo.version !== 'latest'
        ? sizeInfo.version
        : selectedVersion;
    try {
      const bundle = await fetchNpmModuleBundle(selectedName, ver);
      if (mode === 'disk') {
        const blob = new Blob([bundle.code], { type: 'text/javascript;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = bundle.filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        setBundleStatus(
          `Downloaded ${bundle.filename} (${formatPackageBytes(bundle.sizeBytes)})`,
        );
      } else if (onSaveLocalModule) {
        onSaveLocalModule({
          pkgName: bundle.name,
          version: bundle.version,
          filename: bundle.filename,
          code: bundle.code,
          andPreview: true,
        });
        onClose();
      }
    } catch (err) {
      setSizeError(
        err instanceof Error ? err.message : 'Failed to download standalone ESM bundle.',
      );
    } finally {
      setDownloadingMode(null);
    }
  };

  const handleRemove = (pkgName: string) => {
    if (isReadOnly || !existingPkgFile || !pkgInfo.valid) return;
    try {
      const nextContent = buildRemovedPackageJsonContent(existingPkgFile.content, pkgName);
      onWritePackageJson(nextContent, `Removed ${pkgName} from package.json`, {
        openFileTab: false,
      });
    } catch (err) {
      setSizeError(err instanceof Error ? err.message : 'Unable to update package.json.');
    }
  };

  const installedVersionFor = (
    pkgName: string,
  ): { section: 'dependencies' | 'devDependencies'; range: string } | null => {
    if (pkgName in pkgInfo.dependencies) {
      return { section: 'dependencies', range: pkgInfo.dependencies[pkgName] };
    }
    if (pkgName in pkgInfo.devDependencies) {
      return { section: 'devDependencies', range: pkgInfo.devDependencies[pkgName] };
    }
    return null;
  };

  const copyInstallSnippet = async () => {
    if (!selectedName) return;
    try {
      await navigator.clipboard.writeText(buildModuleImportStatement(selectedName));
      setCopiedSnippet(true);
      window.setTimeout(() => setCopiedSnippet(false), 1500);
    } catch {
      // ignore clipboard errors
    }
  };

  const activeInstalled = selectedName ? installedVersionFor(selectedName) : null;
  const activeCurated = selectedName
    ? NPM_CURATED_CATALOG.find((c) => c.name === selectedName)
    : undefined;
  const activeSavedLocalPath = selectedName
    ? `libs/${sanitizeModuleFilename(selectedName)}`
    : null;
  const isSavedLocally = activeSavedLocalPath
    ? localModulePathSet.has(activeSavedLocalPath.toLowerCase())
    : false;
  const resultsCount = activeCategory === 'installed' ? installedList.length : displayRows.length;
  const activeCategoryLabel =
    activeCategory === 'all'
      ? 'All modules'
      : activeCategory === 'installed'
        ? 'Installed'
        : NPM_CATALOG_CATEGORIES.find((c) => c.id === activeCategory)?.label || 'Modules';
  const surfaceBgClass = isBlackSurface ? 'bg-white dark:bg-[#09090b]' : 'bg-white dark:bg-zinc-950';
  const panelBorderClass = isBlackSurface
    ? 'border-zinc-200 dark:border-white/[0.08]'
    : 'border-zinc-200 dark:border-zinc-800/90';
  const subtleDividerClass = isBlackSurface
    ? 'border-zinc-200/70 dark:border-white/[0.06]'
    : 'border-zinc-200/70 dark:border-zinc-800/70';

  return (
    <div
      className="fixed inset-0 z-60 flex items-center justify-center bg-black/70 backdrop-blur-xs p-3 sm:p-5"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Module Library"
    >
      <div
        className={`animate-ui-pop w-full max-w-[960px] h-[82vh] max-h-[630px] flex flex-col rounded-2xl border ${panelBorderClass} ${surfaceBgClass} text-zinc-950 dark:text-zinc-100 shadow-[0_28px_80px_-16px_rgba(0,0,0,0.75)] overflow-hidden`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Bar */}
        <header
          className={`px-5 h-14 flex items-center justify-between gap-4 shrink-0 border-b ${subtleDividerClass}`}
        >
          <button
            type="button"
            onClick={() => {
              setQuery('');
              selectCategory('all');
            }}
            title="Reset to all modules"
            className="inline-flex items-center gap-2.5 text-zinc-950 dark:text-white hover:opacity-80 transition-opacity cursor-pointer shrink-0"
          >
            <span className="w-7 h-7 rounded-lg bg-zinc-100 dark:bg-white/[0.06] flex items-center justify-center shrink-0">
              <Package className="w-3.5 h-3.5 text-zinc-700 dark:text-zinc-200" strokeWidth={1.75} />
            </span>
            <span className="text-[13.5px] font-semibold tracking-[-0.015em] whitespace-nowrap">
              Module Library
            </span>
          </button>

          <div className="flex-1 max-w-md mx-auto">
            <div className="relative flex items-center h-9 rounded-lg bg-zinc-100/90 dark:bg-white/[0.045] border border-zinc-200/80 dark:border-white/[0.08] px-3 focus-within:border-zinc-400 dark:focus-within:border-white/25 focus-within:bg-white dark:focus-within:bg-white/[0.06] transition-colors">
              <Search
                className="w-3.5 h-3.5 text-zinc-400 dark:text-zinc-500 shrink-0 pointer-events-none"
                strokeWidth={1.75}
              />
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search modules & packages..."
                aria-label="Search modules and packages"
                className="flex-1 min-w-0 bg-transparent pl-2.5 pr-1.5 text-[12.5px] text-zinc-950 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none"
              />
              {searching && (
                <Loader2 className="w-3.5 h-3.5 text-zinc-400 animate-spin shrink-0 mr-1" />
              )}
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Clear search"
                  className="text-zinc-400 hover:text-zinc-900 dark:hover:text-white p-0.5 rounded-md cursor-pointer transition-colors"
                >
                  <X className="w-3 h-3" strokeWidth={1.75} />
                </button>
              )}
            </div>
          </div>

          <div ref={registryMenuRef} className="relative flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setRegistryMenuOpen((prev) => !prev)}
              aria-expanded={registryMenuOpen}
              aria-haspopup="menu"
              className={`h-8.5 px-3 rounded-lg border text-[12px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                registryMenuOpen
                  ? 'bg-zinc-100 dark:bg-white/[0.09] border-zinc-300 dark:border-white/[0.18] text-zinc-950 dark:text-white'
                  : 'border-zinc-200/90 dark:border-white/[0.1] bg-transparent hover:bg-zinc-100/90 dark:hover:bg-white/[0.06] text-zinc-700 dark:text-zinc-200'
              }`}
            >
              <span>Workspace</span>
              <ChevronDown
                className={`w-3 h-3 text-zinc-400 transition-transform duration-150 ${
                  registryMenuOpen ? 'rotate-180' : ''
                }`}
                strokeWidth={1.75}
              />
            </button>

            {registryMenuOpen && (
              <div
                role="menu"
                className={`animate-ui-pop absolute right-9 top-10 z-30 w-48 rounded-xl border p-1.5 shadow-2xl shadow-black/15 dark:shadow-black/60 ${
                  isBlackSurface
                    ? 'border-zinc-200 dark:border-white/[0.1] bg-white dark:bg-[#111114]'
                    : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900'
                }`}
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setRegistryMenuOpen(false);
                    selectCategory('all');
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg text-left text-[12px] font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] cursor-pointer transition-colors"
                >
                  All modules
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setRegistryMenuOpen(false);
                    selectCategory('installed');
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg text-left text-[12px] font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] flex items-center justify-between cursor-pointer transition-colors"
                >
                  <span>Installed</span>
                  <span className="font-mono tabular-nums text-[11px] text-zinc-400">
                    {totalDepsCount}
                  </span>
                </button>
                {pkgInfo.exists && (
                  <>
                    <div className="my-1 mx-1 border-t border-zinc-200/70 dark:border-white/[0.07]" />
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setRegistryMenuOpen(false);
                        onClose();
                        onOpenPackageJsonFile();
                      }}
                      className="w-full px-2.5 py-1.5 rounded-lg text-left text-[12px] font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] cursor-pointer transition-colors"
                    >
                      Open package.json
                    </button>
                  </>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={onClose}
              title="Close (Esc)"
              aria-label="Close library"
              className="w-8 h-8 rounded-lg flex items-center justify-center text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" strokeWidth={1.75} />
            </button>
          </div>
        </header>

        {/* Category Tabs with Smooth Scroll Fade */}
        <div className={`relative shrink-0 border-b ${subtleDividerClass}`}>
          {tabsScrollState.left && (
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute inset-y-0 left-0 w-10 z-10 bg-gradient-to-r ${
                isBlackSurface
                  ? 'from-white dark:from-[#09090b]'
                  : 'from-white dark:from-zinc-950'
              } to-transparent`}
            />
          )}
          <div
            ref={tabsScrollRef}
            role="tablist"
            aria-label="Library categories"
            className="px-5 flex items-center gap-4 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeCategory === 'all'}
              onClick={() => selectCategory('all')}
              className={`py-2.5 text-[12px] whitespace-nowrap shrink-0 border-b-[1.5px] -mb-px transition-colors cursor-pointer ${
                activeCategory === 'all'
                  ? 'border-zinc-950 dark:border-white text-zinc-950 dark:text-white font-medium'
                  : 'border-transparent text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              All
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeCategory === 'installed'}
              onClick={() => selectCategory('installed')}
              className={`py-2.5 text-[12px] whitespace-nowrap shrink-0 border-b-[1.5px] -mb-px transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                activeCategory === 'installed'
                  ? 'border-zinc-950 dark:border-white text-zinc-950 dark:text-white font-medium'
                  : 'border-transparent text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              <span>Installed</span>
              <span className="font-mono tabular-nums text-[10.5px] text-zinc-400 dark:text-zinc-500">
                {totalDepsCount}
              </span>
            </button>

            {NPM_CATALOG_CATEGORIES.filter((c) => c.id !== 'all').map((cat) => {
              const active = activeCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => selectCategory(cat.id)}
                  className={`py-2.5 text-[12px] whitespace-nowrap shrink-0 border-b-[1.5px] -mb-px transition-colors cursor-pointer ${
                    active
                      ? 'border-zinc-950 dark:border-white text-zinc-950 dark:text-white font-medium'
                      : 'border-transparent text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>
          {tabsScrollState.right && (
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute inset-y-0 right-0 w-12 z-10 bg-gradient-to-l ${
                isBlackSurface
                  ? 'from-white dark:from-[#09090b]'
                  : 'from-white dark:from-zinc-950'
              } to-transparent`}
            />
          )}
        </div>

        {/* Main 2-Column Split */}
        <div className="flex-1 min-h-0 flex flex-col md:flex-row">
          {/* Left Pane: Scannable Module List */}
          <div className="flex-1 min-w-0 overflow-y-auto px-3 py-2.5">
            <div className="flex items-center justify-between px-2.5 pb-2">
              <span className="text-[11.5px] font-medium text-zinc-500 dark:text-zinc-400">
                {query.trim() ? `Search results for "${query.trim()}"` : activeCategoryLabel}
              </span>
              <span className="text-[11px] font-mono tabular-nums text-zinc-400 dark:text-zinc-500 shrink-0 ml-2">
                {resultsCount} {resultsCount === 1 ? 'result' : 'results'}
              </span>
            </div>

            {activeCategory === 'installed' ? (
              installedList.length === 0 ? (
                <div className="py-14 px-4 text-center space-y-2.5">
                  <p className="text-[12.5px] text-zinc-500 dark:text-zinc-400">
                    {query.trim()
                      ? `No installed dependencies matching "${query.trim()}".`
                      : 'No dependencies added to package.json yet.'}
                  </p>
                  {!query.trim() && (
                    <button
                      type="button"
                      onClick={() => selectCategory('all')}
                      className="text-[12px] font-medium text-zinc-900 dark:text-zinc-100 underline underline-offset-4 hover:opacity-80 cursor-pointer"
                    >
                      Browse all modules
                    </button>
                  )}
                </div>
              ) : (
                <div className="space-y-0.5">
                  {installedList.map((dep) => {
                    const isSel = selectedName === dep.name;
                    return (
                      <button
                        key={`${dep.section}-${dep.name}`}
                        type="button"
                        onClick={() => {
                          setSelectedName(dep.name);
                          setSelectedVersion(undefined);
                          setBundleStatus(null);
                        }}
                        className={`group w-full flex items-center gap-3 px-2.5 py-2 text-left rounded-lg transition-colors duration-100 cursor-pointer ${
                          isSel
                            ? 'bg-zinc-100 dark:bg-white/[0.07]'
                            : 'hover:bg-zinc-100/60 dark:hover:bg-white/[0.035]'
                        }`}
                      >
                        <div
                          className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                            isSel
                              ? 'bg-zinc-200/80 dark:bg-white/[0.11] text-zinc-950 dark:text-white'
                              : 'bg-zinc-100/90 dark:bg-white/[0.045] text-zinc-500 dark:text-zinc-400 group-hover:text-zinc-900 dark:group-hover:text-zinc-200'
                          }`}
                        >
                          <PackageIconGlyph name={dep.name} category={dep.category} />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`text-[13px] tracking-[-0.01em] truncate leading-tight ${
                                isSel
                                  ? 'font-semibold text-zinc-950 dark:text-white'
                                  : 'font-medium text-zinc-800 dark:text-zinc-100'
                              }`}
                            >
                              {dep.name}
                            </span>
                            <span className="font-mono text-[10.5px] tabular-nums text-zinc-400 dark:text-zinc-500 shrink-0">
                              {dep.range}
                            </span>
                          </div>
                          <p className="text-[11.5px] text-zinc-500 dark:text-zinc-400 truncate mt-0.5 leading-tight">
                            {dep.description}
                          </p>
                        </div>
                        <ChevronRight
                          className={`w-3.5 h-3.5 text-zinc-400 dark:text-zinc-500 shrink-0 transition-opacity ${
                            isSel ? 'opacity-100' : 'opacity-0 group-hover:opacity-70'
                          }`}
                          strokeWidth={1.75}
                        />
                      </button>
                    );
                  })}
                </div>
              )
            ) : searchError && displayRows.length === 0 ? (
              <div className="py-10 px-4 text-center text-[12px] text-red-600 dark:text-red-400">
                {searchError}
              </div>
            ) : displayRows.length === 0 && searching ? (
              <div className="py-14 flex items-center justify-center gap-2 text-[12px] text-zinc-500 dark:text-zinc-400">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Searching npm registry...</span>
              </div>
            ) : displayRows.length === 0 ? (
              <div className="py-14 px-4 text-center text-[12px] text-zinc-500 dark:text-zinc-400">
                No modules matched "{query.trim()}".
              </div>
            ) : (
              <div className="space-y-0.5">
                {displayRows.map((pkg) => {
                  const isSel = selectedName === pkg.name;
                  const installed = installedVersionFor(pkg.name);
                  const localSaved = localModulePathSet.has(
                    `libs/${sanitizeModuleFilename(pkg.name)}`.toLowerCase(),
                  );
                  return (
                    <button
                      key={pkg.name}
                      type="button"
                      onClick={() => {
                        setSelectedName(pkg.name);
                        setSelectedVersion(pkg.version);
                        setBundleStatus(null);
                      }}
                      className={`group w-full flex items-center gap-3 px-2.5 py-2 text-left rounded-lg transition-colors duration-100 cursor-pointer ${
                        isSel
                          ? 'bg-zinc-100 dark:bg-white/[0.07]'
                          : 'hover:bg-zinc-100/60 dark:hover:bg-white/[0.035]'
                      }`}
                    >
                      <div
                        className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                          isSel
                            ? 'bg-zinc-200/80 dark:bg-white/[0.11] text-zinc-950 dark:text-white'
                            : 'bg-zinc-100/90 dark:bg-white/[0.045] text-zinc-500 dark:text-zinc-400 group-hover:text-zinc-900 dark:group-hover:text-zinc-200'
                        }`}
                      >
                        <PackageIconGlyph name={pkg.name} category={pkg.category} />
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span
                            className={`text-[13px] tracking-[-0.01em] truncate leading-tight ${
                              isSel
                                ? 'font-semibold text-zinc-950 dark:text-white'
                                : 'font-medium text-zinc-800 dark:text-zinc-100'
                            }`}
                          >
                            {pkg.name}
                          </span>
                          {(installed || localSaved) && (
                            <Check
                              className="w-3 h-3 text-emerald-500 shrink-0"
                              strokeWidth={2.25}
                            />
                          )}
                        </div>
                        {pkg.description && (
                          <p className="text-[11.5px] text-zinc-500 dark:text-zinc-400 mt-0.5 truncate leading-tight">
                            {pkg.description}
                          </p>
                        )}
                      </div>

                      {pkg.version ? (
                        <span className="font-mono tabular-nums text-[10.5px] text-zinc-400 dark:text-zinc-500 shrink-0 group-hover:hidden">
                          {pkg.version}
                        </span>
                      ) : null}
                      <ChevronRight
                        className={`w-3.5 h-3.5 text-zinc-400 dark:text-zinc-500 shrink-0 transition-opacity ${
                          isSel
                            ? 'opacity-100'
                            : pkg.version
                              ? 'hidden group-hover:block opacity-70'
                              : 'opacity-0 group-hover:opacity-70'
                        }`}
                        strokeWidth={1.75}
                      />
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right Pane: Package Inspector */}
          <div
            className={`w-full md:w-[356px] lg:w-[376px] shrink-0 overflow-y-auto p-5 border-t md:border-t-0 md:border-l ${subtleDividerClass} flex flex-col`}
          >
            {!selectedName ? (
              <div className="my-auto py-12 text-center text-[12px] text-zinc-500 dark:text-zinc-400 leading-relaxed max-w-[240px] mx-auto">
                Select a module from the list to inspect details, copy its import, or add it to your
                project.
              </div>
            ) : sizeLoading ? (
              <div className="animate-pulse space-y-5">
                <div className="flex items-start gap-3">
                  <div className="w-11 h-11 rounded-xl bg-zinc-200/70 dark:bg-white/[0.06] shrink-0" />
                  <div className="flex-1 space-y-2 pt-0.5">
                    <div className="h-4 w-36 rounded bg-zinc-200/70 dark:bg-white/[0.06]" />
                    <div className="h-3 w-full rounded bg-zinc-200/50 dark:bg-white/[0.04]" />
                  </div>
                </div>
                <div className={`grid grid-cols-3 gap-3 py-3.5 border-y ${subtleDividerClass}`}>
                  <div className="space-y-1.5">
                    <div className="h-2.5 w-12 rounded bg-zinc-200/50 dark:bg-white/[0.04]" />
                    <div className="h-4 w-14 rounded bg-zinc-200/70 dark:bg-white/[0.06]" />
                  </div>
                  <div className="space-y-1.5">
                    <div className="h-2.5 w-14 rounded bg-zinc-200/50 dark:bg-white/[0.04]" />
                    <div className="h-4 w-14 rounded bg-zinc-200/70 dark:bg-white/[0.06]" />
                  </div>
                  <div className="space-y-1.5">
                    <div className="h-2.5 w-11 rounded bg-zinc-200/50 dark:bg-white/[0.04]" />
                    <div className="h-4 w-10 rounded bg-zinc-200/70 dark:bg-white/[0.06]" />
                  </div>
                </div>
                <div className="space-y-2.5">
                  <div className="h-9.5 w-full rounded-lg bg-zinc-200/70 dark:bg-white/[0.06]" />
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="h-8.5 rounded-lg bg-zinc-200/50 dark:bg-white/[0.04]" />
                    <div className="h-8.5 rounded-lg bg-zinc-200/50 dark:bg-white/[0.04]" />
                  </div>
                </div>
                <div className="h-9 w-full rounded-lg bg-zinc-200/50 dark:bg-white/[0.04]" />
              </div>
            ) : sizeError && !sizeInfo ? (
              <div className="py-6 text-[12px] text-red-600 dark:text-red-400">{sizeError}</div>
            ) : (
              (() => {
                const pkgTitle = sizeInfo?.name || selectedName;
                const pkgSummary =
                  activeCurated?.description ||
                  sizeInfo?.description ||
                  'npm JavaScript library package.';
                const normalizedSummary = pkgSummary.toLowerCase().replace(/[^a-z0-9]/g, '');
                const normalizedRegistryDesc = (sizeInfo?.description || '')
                  .toLowerCase()
                  .replace(/[^a-z0-9]/g, '');
                const showDistinctAbout =
                  Boolean(sizeInfo?.description) &&
                  normalizedRegistryDesc.length > 0 &&
                  normalizedRegistryDesc !== normalizedSummary &&
                  !normalizedSummary.includes(normalizedRegistryDesc);
                const importStatement = buildModuleImportStatement(pkgTitle);

                return (
                  <div className="flex flex-col flex-1 min-h-0">
                    {/* Header: Icon + Title + External Link */}
                    <div className="flex items-start gap-3">
                      <div className="w-11 h-11 rounded-xl bg-zinc-100 dark:bg-white/[0.06] text-zinc-900 dark:text-zinc-100 flex items-center justify-center shrink-0">
                        <PackageIconGlyph
                          name={pkgTitle}
                          category={activeCurated?.category}
                          size="lg"
                        />
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <h2 className="text-[16px] font-semibold tracking-[-0.02em] text-zinc-950 dark:text-white leading-tight truncate">
                            {pkgTitle}
                          </h2>
                          <a
                            href={`https://www.npmjs.com/package/${encodeURIComponent(pkgTitle)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="View on npm"
                            aria-label={`View ${pkgTitle} on npm`}
                            className="w-7 h-7 flex items-center justify-center text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.06] rounded-lg transition-colors shrink-0"
                          >
                            <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.75} />
                          </a>
                        </div>
                        <p className="text-[12px] text-zinc-500 dark:text-zinc-400 mt-1 leading-snug line-clamp-2">
                          {pkgSummary}
                        </p>
                      </div>
                    </div>

                    {/* Metadata Strip */}
                    <div className={`grid grid-cols-3 gap-3 py-3.5 my-4 border-y ${subtleDividerClass}`}>
                      <div className="min-w-0">
                        <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Version</div>
                        <div className="text-[13px] font-mono font-semibold tabular-nums text-zinc-950 dark:text-white mt-0.5 truncate">
                          {sizeInfo?.version || selectedVersion || 'latest'}
                        </div>
                      </div>
                      <div className="min-w-0">
                        <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                          Downloads
                        </div>
                        <div className="text-[13px] font-mono font-semibold tabular-nums text-zinc-950 dark:text-white mt-0.5 truncate">
                          {formatPackageDownloads(sizeInfo?.downloads)}
                        </div>
                      </div>
                      <div className="min-w-0">
                        <div className="text-[11px] text-zinc-500 dark:text-zinc-400">License</div>
                        <div className="text-[13px] font-semibold text-zinc-950 dark:text-white mt-0.5 truncate">
                          {sizeInfo?.license || 'MIT'}
                        </div>
                      </div>
                    </div>

                    {/* Primary & Secondary Actions */}
                    <div className="space-y-2">
                      <button
                        type="button"
                        disabled={isReadOnly}
                        onClick={handleAddAndPreview}
                        title={
                          activeFilePath
                            ? `Add ${pkgTitle} and preview in ${activeFilePath.split('/').pop()}`
                            : `Add ${pkgTitle} and preview live`
                        }
                        className="w-full h-9.5 px-3.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-white text-white dark:text-zinc-950 text-[12.5px] font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-45 whitespace-nowrap active:scale-[0.99]"
                      >
                        <Plus className="w-3.5 h-3.5" strokeWidth={2.1} />
                        <span>Add to Project</span>
                      </button>

                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          disabled={isReadOnly || downloadingMode !== null}
                          onClick={() => void handleDownloadOrSaveModule('save')}
                          title={`Save standalone bundle to libs/${sanitizeModuleFilename(pkgTitle)} and preview`}
                          className="h-8.5 px-2.5 rounded-lg border border-zinc-200 dark:border-white/[0.11] hover:bg-zinc-100 dark:hover:bg-white/[0.06] text-[12px] font-medium text-zinc-800 dark:text-zinc-200 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-45 whitespace-nowrap"
                        >
                          {downloadingMode === 'save' ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                          ) : (
                            <FolderDown className="w-3.5 h-3.5 shrink-0" strokeWidth={1.7} />
                          )}
                          <span>{isSavedLocally ? 'Update .mjs' : 'Save offline'}</span>
                        </button>

                        <button
                          type="button"
                          disabled={downloadingMode !== null}
                          onClick={() => void handleDownloadOrSaveModule('disk')}
                          title={`Download ${sanitizeModuleFilename(pkgTitle)} directly`}
                          className="h-8.5 px-2.5 rounded-lg border border-zinc-200 dark:border-white/[0.11] hover:bg-zinc-100 dark:hover:bg-white/[0.06] text-[12px] font-medium text-zinc-800 dark:text-zinc-200 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-45 whitespace-nowrap"
                        >
                          {downloadingMode === 'disk' ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                          ) : (
                            <Download className="w-3.5 h-3.5 shrink-0" strokeWidth={1.7} />
                          )}
                          <span>Download .mjs</span>
                        </button>
                      </div>

                      {bundleStatus && (
                        <p className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400 pt-0.5">
                          {bundleStatus}
                        </p>
                      )}
                      {sizeError && (
                        <p className="text-[11px] text-red-600 dark:text-red-400 pt-0.5">
                          {sizeError}
                        </p>
                      )}
                    </div>

                    {/* Import Snippet */}
                    <div className="mt-4">
                      <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                        Import
                      </div>
                      <div
                        className={`flex items-center gap-2 pl-3 pr-1.5 h-9 rounded-lg border ${
                          isBlackSurface
                            ? 'bg-zinc-100/80 dark:bg-white/[0.035] border-zinc-200/80 dark:border-white/[0.07]'
                            : 'bg-zinc-100/80 dark:bg-zinc-900 border-zinc-200/80 dark:border-zinc-800'
                        }`}
                      >
                        <code className="flex-1 min-w-0 font-mono text-[11.5px] text-zinc-800 dark:text-zinc-200 truncate">
                          {importStatement}
                        </code>
                        <button
                          type="button"
                          onClick={() => void copyInstallSnippet()}
                          title="Copy import statement"
                          aria-label="Copy import statement"
                          className="w-6.5 h-6.5 rounded-md flex items-center justify-center text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/[0.08] transition-colors shrink-0 cursor-pointer"
                        >
                          {copiedSnippet ? (
                            <Check className="w-3.5 h-3.5 text-emerald-500" strokeWidth={2} />
                          ) : (
                            <Copy className="w-3.5 h-3.5" strokeWidth={1.75} />
                          )}
                        </button>
                      </div>
                    </div>

                    {showDistinctAbout && (
                      <div className="mt-4">
                        <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mb-1">
                          About
                        </div>
                        <p className="text-[12px] leading-relaxed text-zinc-500 dark:text-zinc-400">
                          {sizeInfo?.description}
                        </p>
                      </div>
                    )}

                    {/* Quiet Footer Actions */}
                    <div
                      className={`mt-auto pt-3.5 border-t ${subtleDividerClass} flex items-center justify-between gap-2 text-[11.5px] text-zinc-500 dark:text-zinc-400`}
                    >
                      {activeInstalled ? (
                        <button
                          type="button"
                          disabled={isReadOnly}
                          onClick={() => handleRemove(pkgTitle)}
                          className="inline-flex items-center gap-1.5 text-zinc-600 dark:text-zinc-300 hover:text-red-600 dark:hover:text-red-400 cursor-pointer transition-colors disabled:opacity-45"
                          title="Remove from package.json"
                        >
                          <Trash2 className="w-3 h-3" strokeWidth={1.75} />
                          <span className="tabular-nums">Remove ({activeInstalled.range})</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={isReadOnly}
                          onClick={() => handleInstallSelected('dependencies')}
                          className="inline-flex items-center gap-1 hover:text-zinc-950 dark:hover:text-white cursor-pointer transition-colors disabled:opacity-45"
                        >
                          <span>Add to package.json only</span>
                        </button>
                      )}

                      {typeof sizeInfo?.size === 'number' && (
                        <span className="font-mono tabular-nums text-[11px] text-zinc-400 dark:text-zinc-500 shrink-0">
                          {formatPackageBytes(sizeInfo.size)} min
                        </span>
                      )}
                    </div>
                  </div>
                );
              })()
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
