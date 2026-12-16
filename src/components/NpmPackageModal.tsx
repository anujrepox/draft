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
  Play,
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

const ReactAtomIcon: React.FC<{ className?: string }> = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <circle cx="12" cy="12" r="2.05" fill="#38BDF8" />
    <ellipse cx="12" cy="12" rx="10" ry="4.2" stroke="#38BDF8" strokeWidth="1.35" />
    <ellipse
      cx="12"
      cy="12"
      rx="10"
      ry="4.2"
      stroke="#38BDF8"
      strokeWidth="1.35"
      transform="rotate(60 12 12)"
    />
    <ellipse
      cx="12"
      cy="12"
      rx="10"
      ry="4.2"
      stroke="#38BDF8"
      strokeWidth="1.35"
      transform="rotate(120 12 12)"
    />
  </svg>
);

const MediaPipePrismIcon: React.FC<{ className?: string }> = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M12 3.5L20.5 18.5H3.5L12 3.5Z"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinejoin="round"
    />
    <path
      d="M12 8.75L16.25 16.25H7.75L12 8.75Z"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinejoin="round"
    />
  </svg>
);

const Html5ShieldIcon: React.FC<{ className?: string }> = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path d="M4.5 3.5H19.5L18.1 18.6L12 20.5L5.9 18.6L4.5 3.5Z" fill="#E44D26" />
    <path d="M12 4.8V19.2L17 17.7L18.1 4.8H12Z" fill="#F16529" />
    <path
      d="M8 8.2H16M8.3 11.4H15.6L15.2 15.2L12 16.1L8.8 15.2L8.6 13.5"
      stroke="#FFFFFF"
      strokeWidth="1.65"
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
  const iconCls = size === 'lg' ? 'w-6.5 h-6.5' : 'w-4 h-4';
  const vectorCls = size === 'lg' ? 'w-7 h-7' : 'w-[18px] h-[18px]';

  if (lower === 'lucide' || lower === 'lucide-react' || lower.includes('heroicons') || lower === 'react-icons') {
    return <Sparkles className={`${iconCls} text-amber-400`} strokeWidth={1.75} />;
  }
  if (lower === 'framer-motion' || lower === 'motion' || lower === 'gsap' || lower === 'animejs') {
    return <Activity className={`${iconCls} text-violet-400`} strokeWidth={1.85} />;
  }
  if (lower === 'zustand' || lower.includes('redux') || lower === 'jotai' || lower === 'clsx') {
    return <Layers className={`${iconCls} text-zinc-900 dark:text-white`} strokeWidth={1.75} />;
  }
  if (lower.includes('react')) {
    return <ReactAtomIcon className={vectorCls} />;
  }
  if (lower === '@mediapipe/tasks-vision') {
    return <MediaPipePrismIcon className={`${vectorCls} text-zinc-900 dark:text-white`} />;
  }
  if (lower.startsWith('html5-') || lower === 'html2canvas') {
    return <Html5ShieldIcon className={vectorCls} />;
  }
  if (lower.includes('hands') || lower.includes('hand-pose')) {
    return <Hand className={`${iconCls} text-zinc-900 dark:text-white`} strokeWidth={1.75} />;
  }
  if (lower.includes('pose')) {
    return (
      <PersonStanding className={`${iconCls} text-zinc-900 dark:text-white`} strokeWidth={1.85} />
    );
  }
  if (lower.includes('qr') || lower.includes('zxing') || lower.includes('quagga')) {
    return <QrCode className={`${iconCls} text-zinc-900 dark:text-white`} strokeWidth={1.75} />;
  }
  if (
    lower.includes('webcam') ||
    lower.includes('camera') ||
    lower.includes('cropper') ||
    lower.includes('image-compression') ||
    lower.includes('selfie') ||
    lower.includes('face-api')
  ) {
    return <Camera className={`${iconCls} text-zinc-900 dark:text-white`} strokeWidth={1.75} />;
  }
  if (
    lower.includes('face_mesh') ||
    lower === 'three' ||
    lower.includes('three') ||
    lower.includes('babylon') ||
    lower === 'ogl' ||
    lower.includes('particles')
  ) {
    return <Box className={`${iconCls} text-zinc-900 dark:text-white`} strokeWidth={1.75} />;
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
    return <ShieldCheck className={`${iconCls} text-zinc-900 dark:text-white`} strokeWidth={1.75} />;
  }
  if (lower === 'nanoid' || lower === 'uuid' || lower === 'zod' || lower === 'valibot' || lower === 'yup') {
    return <KeyRound className={`${iconCls} text-zinc-900 dark:text-white`} strokeWidth={1.75} />;
  }
  if (
    lower.includes('chart') ||
    lower === 'd3' ||
    lower === 'recharts' ||
    lower === 'echarts' ||
    lower.includes('plotly')
  ) {
    return <BarChart3 className={`${iconCls} text-zinc-900 dark:text-white`} strokeWidth={1.75} />;
  }
  if (lower.includes('leaflet') || lower.includes('map') || lower === 'cobe' || lower.includes('topojson')) {
    return <Globe className={`${iconCls} text-zinc-900 dark:text-white`} strokeWidth={1.75} />;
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
    return <Music className={`${iconCls} text-zinc-900 dark:text-white`} strokeWidth={1.75} />;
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
    return <Cpu className={`${iconCls} text-zinc-900 dark:text-white`} strokeWidth={1.75} />;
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
    return <Server className={`${iconCls} text-zinc-900 dark:text-white`} strokeWidth={1.75} />;
  }
  if (lower === 'canvas-confetti') {
    return <Sparkles className={`${iconCls} text-zinc-900 dark:text-white`} strokeWidth={1.75} />;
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
    return <FileCode2 className={`${iconCls} text-zinc-900 dark:text-white`} strokeWidth={1.75} />;
  }

  switch (category) {
    case 'camera':
      return <Camera className={`${iconCls} text-zinc-900 dark:text-white`} strokeWidth={1.75} />;
    case 'three':
      return <Box className={`${iconCls} text-zinc-900 dark:text-white`} strokeWidth={1.75} />;
    case 'charts':
      return <Activity className={`${iconCls} text-zinc-900 dark:text-white`} strokeWidth={1.75} />;
    case 'media':
      return <Music className={`${iconCls} text-zinc-900 dark:text-white`} strokeWidth={1.75} />;
    case 'ui':
      return <Layers className={`${iconCls} text-zinc-900 dark:text-white`} strokeWidth={1.75} />;
    case 'backend':
      return <Server className={`${iconCls} text-zinc-900 dark:text-white`} strokeWidth={1.75} />;
    default:
      return <Package className={`${iconCls} text-zinc-900 dark:text-white`} strokeWidth={1.75} />;
  }
};

export const NpmPackageModal: React.FC<NpmPackageModalProps> = ({
  isOpen,
  onClose,
  files,
  activeFilePath,
  siteTitle,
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

  const searchInputRef = useRef<HTMLInputElement | null>(null);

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

  return (
    <div
      className="fixed inset-0 z-60 flex items-center justify-center bg-black/75 backdrop-blur-xs p-3 sm:p-5"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Module Library"
    >
      <div
        className="animate-ui-pop w-full max-w-[880px] h-[80vh] max-h-[580px] flex flex-col rounded-2xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#050507] text-zinc-950 dark:text-white shadow-[0_28px_80px_-16px_rgba(0,0,0,0.85)] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Bar: Clean Module Library Brand + Pill Search + Workspace Menu & Close */}
        <header className="px-5 pt-3 pb-2.5 flex items-center justify-between gap-4 shrink-0">
          <button
            type="button"
            onClick={() => {
              setQuery('');
              selectCategory('all');
            }}
            title="Reset to all modules"
            className="inline-flex items-center gap-2 text-zinc-950 dark:text-white hover:opacity-80 transition-opacity cursor-pointer shrink-0"
          >
            <span className="w-6 h-6 rounded-md border border-zinc-200 dark:border-white/[0.12] bg-zinc-100 dark:bg-white/[0.06] flex items-center justify-center shrink-0">
              <Package className="w-3.5 h-3.5 text-zinc-900 dark:text-white" strokeWidth={1.8} />
            </span>
            <span className="text-[14px] font-semibold tracking-[-0.02em] whitespace-nowrap">
              Module Library
            </span>
          </button>

          <div className="flex-1 max-w-md mx-auto">
            <div className="relative flex items-center h-8.5 rounded-full bg-zinc-100 dark:bg-[#161618] border border-zinc-200/80 dark:border-white/[0.07] px-3.5 focus-within:border-zinc-400 dark:focus-within:border-white/25 transition-colors">
              <Search
                className="w-3.5 h-3.5 text-zinc-400 dark:text-zinc-500 shrink-0 pointer-events-none"
                strokeWidth={1.75}
              />
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search modules & libraries..."
                aria-label="Search modules and libraries"
                className="flex-1 min-w-0 bg-transparent pl-2.5 pr-2 text-[12.5px] text-zinc-950 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none"
              />
              {searching && (
                <Loader2 className="w-3.5 h-3.5 text-zinc-400 animate-spin shrink-0 mr-1" />
              )}
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Clear search"
                  className="text-zinc-400 hover:text-zinc-900 dark:hover:text-white p-0.5 rounded-full cursor-pointer transition-colors"
                >
                  <X className="w-3 h-3" strokeWidth={1.75} />
                </button>
              )}
            </div>
          </div>

          <div className="relative flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setRegistryMenuOpen((prev) => !prev)}
              className="h-8 px-3 rounded-full border border-zinc-200 dark:border-white/[0.14] bg-transparent hover:bg-zinc-100 dark:hover:bg-white/[0.06] text-[12px] font-medium text-zinc-900 dark:text-zinc-100 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
            >
              <span>Workspace</span>
              <ChevronDown className="w-3 h-3 text-zinc-400" strokeWidth={1.75} />
            </button>

            {registryMenuOpen && (
              <div className="absolute right-9 top-9.5 z-30 w-44 rounded-xl border border-zinc-200 dark:border-white/[0.12] bg-white dark:bg-[#121215] p-1 shadow-xl">
                <button
                  type="button"
                  onClick={() => {
                    setRegistryMenuOpen(false);
                    selectCategory('all');
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg text-left text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] cursor-pointer transition-colors"
                >
                  All Modules
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRegistryMenuOpen(false);
                    selectCategory('installed');
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg text-left text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] flex items-center justify-between cursor-pointer transition-colors"
                >
                  <span>Installed</span>
                  <span className="font-mono tabular-nums text-zinc-400">{totalDepsCount}</span>
                </button>
                {pkgInfo.exists && (
                  <button
                    type="button"
                    onClick={() => {
                      setRegistryMenuOpen(false);
                      onClose();
                      onOpenPackageJsonFile();
                    }}
                    className="w-full px-2.5 py-1.5 rounded-lg text-left text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] cursor-pointer transition-colors"
                  >
                    Open package.json
                  </button>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Close library"
              className="w-7.5 h-7.5 rounded-full flex items-center justify-center text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" strokeWidth={1.75} />
            </button>
          </div>
        </header>

        {/* Compact Category Tabs */}
        <div
          role="tablist"
          aria-label="Library categories"
          className="px-5 border-b border-zinc-200 dark:border-white/[0.08] flex items-center gap-3.5 overflow-x-auto no-scrollbar shrink-0"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeCategory === 'all'}
            onClick={() => selectCategory('all')}
            className={`py-2 text-[11.5px] whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
              activeCategory === 'all'
                ? 'border-zinc-950 dark:border-white text-zinc-950 dark:text-white font-semibold'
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
            className={`py-2 text-[11.5px] whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
              activeCategory === 'installed'
                ? 'border-zinc-950 dark:border-white text-zinc-950 dark:text-white font-semibold'
                : 'border-transparent text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
            }`}
          >
            <span>Installed</span>
            <span className="tabular-nums text-[11px] text-zinc-400 dark:text-zinc-500">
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
                className={`py-2 text-[11.5px] whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
                  active
                    ? 'border-zinc-950 dark:border-white text-zinc-950 dark:text-white font-semibold'
                    : 'border-transparent text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>

        {/* Main 2-Column Split */}
        <div className="flex-1 min-h-0 flex flex-col md:flex-row">
          {/* Left Pane: Dense Scannable Package List */}
          <div className="flex-1 min-w-0 overflow-y-auto px-4 py-3">
            <div className="flex items-baseline justify-between px-2 mb-2">
              <h3 className="text-[15px] font-semibold tracking-[-0.02em] text-zinc-950 dark:text-white">
                Modules
              </h3>
              <span className="text-[11.5px] tabular-nums text-zinc-500 dark:text-zinc-400">
                {resultsCount} {resultsCount === 1 ? 'result' : 'results'}
              </span>
            </div>

            {activeCategory === 'installed' ? (
              installedList.length === 0 ? (
                <div className="py-10 text-center space-y-2">
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    {query.trim()
                      ? `No installed dependencies matching "${query.trim()}".`
                      : 'No dependencies added to package.json yet.'}
                  </p>
                  {!query.trim() && (
                    <button
                      type="button"
                      onClick={() => selectCategory('all')}
                      className="text-xs font-medium text-zinc-900 dark:text-zinc-100 underline underline-offset-4 hover:opacity-80 cursor-pointer"
                    >
                      Browse all packages
                    </button>
                  )}
                </div>
              ) : (
                <div>
                  {installedList.map((dep, idx) => {
                    const isSel = selectedName === dep.name;
                    const nextSelected = installedList[idx + 1]?.name === selectedName;
                    return (
                      <div key={`${dep.section}-${dep.name}`}>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedName(dep.name);
                            setSelectedVersion(undefined);
                            setBundleStatus(null);
                          }}
                          className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 text-left rounded-lg transition-colors cursor-pointer ${
                            isSel
                              ? 'bg-zinc-100 dark:bg-[#17171a]'
                              : 'hover:bg-zinc-50 dark:hover:bg-white/[0.03]'
                          }`}
                        >
                          <div
                            className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                              isSel
                                ? 'bg-zinc-200/80 dark:bg-[#232327]'
                                : 'bg-zinc-100 dark:bg-[#111114]'
                            }`}
                          >
                            <PackageIconGlyph name={dep.name} category={dep.category} />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="text-[13px] font-semibold tracking-[-0.01em] text-zinc-950 dark:text-white truncate leading-tight">
                                {dep.name}
                              </span>
                              <span className="font-mono text-[10.5px] tabular-nums text-zinc-400 dark:text-zinc-500 shrink-0">
                                {dep.range}
                              </span>
                            </div>
                            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate mt-0.5 leading-tight">
                              {dep.description}
                            </p>
                          </div>
                          <ChevronRight
                            className="w-3.5 h-3.5 text-zinc-400 dark:text-zinc-500 shrink-0"
                            strokeWidth={1.75}
                          />
                        </button>
                        {!isSel && !nextSelected && idx < installedList.length - 1 && (
                          <div className="mx-2.5 border-b border-zinc-200/60 dark:border-white/[0.06]" />
                        )}
                      </div>
                    );
                  })}
                </div>
              )
            ) : searchError && displayRows.length === 0 ? (
              <div className="py-8 text-xs text-red-600 dark:text-red-400">{searchError}</div>
            ) : displayRows.length === 0 && searching ? (
              <div className="py-10 flex items-center justify-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Searching npm registry...</span>
              </div>
            ) : displayRows.length === 0 ? (
              <div className="py-10 text-center text-xs text-zinc-500 dark:text-zinc-400">
                No packages matched "{query.trim()}".
              </div>
            ) : (
              <div>
                {displayRows.map((pkg, idx) => {
                  const isSel = selectedName === pkg.name;
                  const nextSelected = displayRows[idx + 1]?.name === selectedName;
                  const installed = installedVersionFor(pkg.name);
                  const localSaved = localModulePathSet.has(
                    `libs/${sanitizeModuleFilename(pkg.name)}`.toLowerCase(),
                  );
                  return (
                    <div key={pkg.name}>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedName(pkg.name);
                          setSelectedVersion(pkg.version);
                          setBundleStatus(null);
                        }}
                        className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 text-left rounded-lg transition-colors cursor-pointer ${
                          isSel
                            ? 'bg-zinc-100 dark:bg-[#17171a]'
                            : 'hover:bg-zinc-50 dark:hover:bg-white/[0.03]'
                        }`}
                      >
                        <div
                          className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                            isSel
                              ? 'bg-zinc-200/80 dark:bg-[#232327]'
                              : 'bg-zinc-100 dark:bg-[#111114]'
                          }`}
                        >
                          <PackageIconGlyph name={pkg.name} category={pkg.category} />
                        </div>

                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="text-[13px] font-semibold tracking-[-0.01em] text-zinc-950 dark:text-white truncate leading-tight">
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
                            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 truncate leading-tight">
                              {pkg.description}
                            </p>
                          )}
                        </div>

                        <ChevronRight
                          className="w-3.5 h-3.5 text-zinc-400 dark:text-zinc-500 shrink-0"
                          strokeWidth={1.75}
                        />
                      </button>

                      {!isSel && !nextSelected && idx < displayRows.length - 1 && (
                        <div className="mx-2.5 border-b border-zinc-200/60 dark:border-white/[0.06]" />
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right Pane: Compact Single-Package Inspector */}
          <div className="w-full md:w-[330px] lg:w-[350px] shrink-0 overflow-y-auto p-4 sm:p-5 border-t md:border-t-0 md:border-l border-zinc-200 dark:border-white/[0.08]">
            {!selectedName ? (
              <div className="py-10 text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                Select any package on the left to inspect version, downloads, or add and preview it
                directly in your workspace.
              </div>
            ) : sizeLoading ? (
              <div className="py-10 flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Loading {selectedName}...</span>
              </div>
            ) : sizeError && !sizeInfo ? (
              <div className="py-5 text-xs text-red-600 dark:text-red-400">{sizeError}</div>
            ) : (
              (() => {
                const pkgTitle = sizeInfo?.name || selectedName;
                const pkgSummary =
                  activeCurated?.description ||
                  sizeInfo?.description ||
                  'npm JavaScript library package.';
                const aboutCopy =
                  sizeInfo?.description &&
                  sizeInfo.description !== pkgSummary
                    ? sizeInfo.description
                    : pkgSummary;

                return (
                  <>
                    {/* Header: 48x48 Icon + Title + External Link */}
                    <div className="flex items-start gap-3">
                      <div className="w-12 h-12 rounded-xl bg-zinc-100 dark:bg-[#161618] flex items-center justify-center shrink-0">
                        <PackageIconGlyph
                          name={pkgTitle}
                          category={activeCurated?.category}
                          size="lg"
                        />
                      </div>

                      <div className="flex-1 min-w-0 pt-0.5">
                        <div className="flex items-start justify-between gap-2">
                          <h2 className="text-[17px] font-semibold tracking-[-0.02em] text-zinc-950 dark:text-white leading-tight truncate">
                            {pkgTitle}
                          </h2>
                          <a
                            href={`https://www.npmjs.com/package/${encodeURIComponent(pkgTitle)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="View on npm"
                            aria-label={`View ${pkgTitle} on npm`}
                            className="p-0.5 text-zinc-400 hover:text-zinc-950 dark:hover:text-white rounded-md transition-colors shrink-0"
                          >
                            <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.75} />
                          </a>
                        </div>
                        <p className="text-[12px] text-zinc-500 dark:text-zinc-400 mt-1 leading-snug line-clamp-2">
                          {pkgSummary}
                        </p>
                      </div>
                    </div>

                    {/* 3-Column Unboxed Stats Row: Version | Downloads | License */}
                    <div className="grid grid-cols-3 gap-3 py-4">
                      <div>
                        <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                          Version
                        </div>
                        <div className="text-[14px] font-semibold tabular-nums text-zinc-950 dark:text-white mt-0.5 truncate">
                          {sizeInfo?.version || selectedVersion || 'latest'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                          Downloads
                        </div>
                        <div className="text-[14px] font-semibold tabular-nums text-zinc-950 dark:text-white mt-0.5 truncate">
                          {formatPackageDownloads(sizeInfo?.downloads)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                          License
                        </div>
                        <div className="text-[14px] font-semibold text-zinc-950 dark:text-white mt-0.5 truncate">
                          {sizeInfo?.license || 'MIT'}
                        </div>
                      </div>
                    </div>

                    {/* Primary CTA + Two Equal Outlined Buttons */}
                    <div className="space-y-2.5">
                      <button
                        type="button"
                        disabled={isReadOnly}
                        onClick={handleAddAndPreview}
                        title={
                          activeFilePath
                            ? `Add ${pkgTitle} and preview in ${activeFilePath.split('/').pop()}`
                            : `Add ${pkgTitle} and preview live`
                        }
                        className="w-full h-9.5 px-3.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 dark:bg-[#f4f4f5] dark:hover:bg-white text-white dark:text-zinc-950 text-[12.5px] font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-45 whitespace-nowrap"
                      >
                        <Play className="w-3.5 h-3.5" strokeWidth={1.75} />
                        <span>Add to Project</span>
                      </button>

                      <div className="grid grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          disabled={isReadOnly || downloadingMode !== null}
                          onClick={() => void handleDownloadOrSaveModule('save')}
                          title={`Save standalone bundle to libs/${sanitizeModuleFilename(pkgTitle)} and preview`}
                          className="h-8.5 px-2.5 rounded-lg border border-zinc-200 dark:border-white/[0.14] hover:bg-zinc-100 dark:hover:bg-white/[0.06] text-[12px] font-medium text-zinc-800 dark:text-zinc-100 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-45 whitespace-nowrap"
                        >
                          {downloadingMode === 'save' ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                          ) : (
                            <FolderDown className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                          )}
                          <span>{isSavedLocally ? 'Update .mjs' : 'Save Offline'}</span>
                        </button>

                        <button
                          type="button"
                          disabled={downloadingMode !== null}
                          onClick={() => void handleDownloadOrSaveModule('disk')}
                          title={`Download ${sanitizeModuleFilename(pkgTitle)} directly`}
                          className="h-8.5 px-2.5 rounded-lg border border-zinc-200 dark:border-white/[0.14] hover:bg-zinc-100 dark:hover:bg-white/[0.06] text-[12px] font-medium text-zinc-800 dark:text-zinc-100 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-45 whitespace-nowrap"
                        >
                          {downloadingMode === 'disk' ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                          ) : (
                            <Download className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                          )}
                          <span>Download .mjs</span>
                        </button>
                      </div>

                      {bundleStatus && (
                        <p className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400">
                          {bundleStatus}
                        </p>
                      )}
                      {sizeError && (
                        <p className="text-[11px] text-red-600 dark:text-red-400">
                          {sizeError}
                        </p>
                      )}
                    </div>

                    {/* About Section */}
                    <div className="pt-4">
                      <h3 className="text-[14px] font-semibold tracking-[-0.015em] text-zinc-950 dark:text-white">
                        About
                      </h3>
                      <p className="text-[12px] leading-relaxed text-zinc-500 dark:text-zinc-400 mt-1.5">
                        {aboutCopy}
                      </p>

                      {/* Quiet Unboxed Inline Actions & Bundle Size */}
                      <div className="mt-3.5 pt-3 border-t border-zinc-200/70 dark:border-white/[0.08] flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-[11.5px] text-zinc-500 dark:text-zinc-400">
                        <button
                          type="button"
                          onClick={() => void copyInstallSnippet()}
                          className="inline-flex items-center gap-1 hover:text-zinc-950 dark:hover:text-white cursor-pointer transition-colors"
                        >
                          {copiedSnippet ? (
                            <>
                              <Check className="w-3 h-3 text-emerald-500" strokeWidth={2} />
                              <span className="text-emerald-600 dark:text-emerald-400">
                                Copied import
                              </span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" strokeWidth={1.75} />
                              <span>Copy import</span>
                            </>
                          )}
                        </button>

                        <span aria-hidden="true">·</span>

                        {activeInstalled ? (
                          <button
                            type="button"
                            disabled={isReadOnly}
                            onClick={() => handleRemove(pkgTitle)}
                            className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 hover:text-red-500 cursor-pointer transition-colors disabled:opacity-45"
                            title="Remove from package.json"
                          >
                            <Trash2 className="w-3 h-3" strokeWidth={1.75} />
                            <span>Remove ({activeInstalled.range})</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={isReadOnly}
                            onClick={() => handleInstallSelected('dependencies')}
                            className="hover:text-zinc-950 dark:hover:text-white cursor-pointer transition-colors disabled:opacity-45"
                          >
                            + package.json only
                          </button>
                        )}

                        {typeof sizeInfo?.size === 'number' && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums text-[11px]">
                              {formatPackageBytes(sizeInfo.size)} min
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </>
                );
              })()
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
