import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Upload,
  Code2,
  Eye,
  Check,
  ChevronDown,
  ChevronUp,
  ImagePlus,
  Trash2,
  Monitor,
  Smartphone,
  RotateCw,
  FolderUp,
} from 'lucide-react';
import { User } from 'firebase/auth';
import { GitHubRepoItem, GitHubStatus, LicenseType, ProjectCategory } from '../types';
import {
  buildPreviewSrcDoc,
  buildPublishableSitePayload,
  extractCodeFromZipFile,
  readBrowserFileList,
} from '../utils/zipDownload';
import { importFromGitHubRepo } from '../utils/githubApi';
import { CodeEditor } from './CodeEditor';
import { GitHubLogo, LanguageFileIcon } from './ProviderLogos';

interface PublishPageProps {
  initialDraft?: {
    title: string;
    htmlCode: string;
    cssCode: string;
    jsCode: string;
  } | null;
  user: User | null;
  darkSurface?: 'default' | 'black';
  githubStatus: GitHubStatus | null;
  githubRepos: GitHubRepoItem[];
  onBackToProjects: () => void;
  onSignIn: () => Promise<void>;
  onConnectGitHub: () => Promise<void>;
  onPublish: (payload: {
    title: string;
    summary: string;
    category: ProjectCategory;
    priceCents: number;
    stackLabel: string;
    licenseType: LicenseType;
    coverImage: string;
    htmlCode: string;
    cssCode: string;
    jsCode: string;
  }) => Promise<void>;
}

const DEFAULT_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>My Website Project</title>
</head>
<body>
  <main class="wrap">
    <h1>Hello from my website project</h1>
    <p>Upload files, import from GitHub, or edit code here.</p>
  </main>
</body>
</html>`;

const DEFAULT_CSS = `body {
  margin: 0;
  font-family: system-ui, sans-serif;
  background: #fafafa;
  color: #18181b;
}
.wrap {
  max-width: 720px;
  margin: 80px auto;
  padding: 0 24px;
}`;

const MAX_COVER_DATA_URL_LEN = 220_000;

async function compressCoverImageFile(file: File): Promise<string> {
  if (!file.type.startsWith('image/') && !/\.(png|jpe?g|webp|gif|avif|bmp|svg)$/i.test(file.name)) {
    throw new Error('Please choose a valid image file (JPG, PNG, WebP, GIF, or AVIF).');
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode the selected image file.'));
      el.src = objectUrl;
    });

    const naturalW = img.naturalWidth || 960;
    const naturalH = img.naturalHeight || 600;
    const maxW = 960;
    const maxH = 600;
    const scale = Math.min(1, maxW / naturalW, maxH / naturalH);
    const width = Math.max(1, Math.round(naturalW * scale));
    const height = Math.max(1, Math.round(naturalH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas image processing is unavailable in this browser.');
    }
    ctx.drawImage(img, 0, 0, width, height);

    const qualities = [0.84, 0.72, 0.58, 0.44];
    for (const mime of ['image/webp', 'image/jpeg'] as const) {
      for (const q of qualities) {
        const dataUrl = canvas.toDataURL(mime, q);
        if (dataUrl.startsWith('data:image/') && dataUrl.length <= MAX_COVER_DATA_URL_LEN) {
          return dataUrl;
        }
      }
    }

    const smallCanvas = document.createElement('canvas');
    smallCanvas.width = Math.max(1, Math.round(width * 0.65));
    smallCanvas.height = Math.max(1, Math.round(height * 0.65));
    const smallCtx = smallCanvas.getContext('2d');
    if (smallCtx) {
      smallCtx.drawImage(img, 0, 0, smallCanvas.width, smallCanvas.height);
      const compact = smallCanvas.toDataURL('image/jpeg', 0.6);
      if (compact.length <= MAX_COVER_DATA_URL_LEN) {
        return compact;
      }
    }

    throw new Error('Image is still too large after compression. Please pick a smaller image.');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

type SourceTab = 'files' | 'github' | 'code' | 'preview';

export const PublishPage: React.FC<PublishPageProps> = ({
  initialDraft = null,
  user,
  darkSurface = 'black',
  githubStatus,
  githubRepos,
  onBackToProjects,
  onSignIn,
  onConnectGitHub,
  onPublish,
}) => {
  const isBlackSurface = darkSurface === 'black';

  const [title, setTitle] = useState(initialDraft?.title || '');
  const [summary, setSummary] = useState('');
  const [category, setCategory] = useState<ProjectCategory>('Landing Page');
  const [priceDollars, setPriceDollars] = useState('0');
  const [stackLabel, setStackLabel] = useState('HTML · CSS · JS');
  const [licenseType, setLicenseType] = useState<LicenseType>('Personal Use');
  const [coverImage, setCoverImage] = useState('');
  const [coverLoading, setCoverLoading] = useState(false);
  const [coverDragActive, setCoverDragActive] = useState(false);
  const [showMoreOptions, setShowMoreOptions] = useState(false);

  const [sourceTab, setSourceTab] = useState<SourceTab>(initialDraft ? 'preview' : 'files');
  const [codeTab, setCodeTab] = useState<'html' | 'css' | 'js'>('html');
  const [htmlCode, setHtmlCode] = useState(initialDraft?.htmlCode || DEFAULT_HTML);
  const [cssCode, setCssCode] = useState(initialDraft?.cssCode ?? DEFAULT_CSS);
  const [jsCode, setJsCode] = useState(initialDraft?.jsCode || '');
  const [filesDragActive, setFilesDragActive] = useState(false);
  const [previewViewport, setPreviewViewport] = useState<'desktop' | 'mobile'>('desktop');
  const [previewKey, setPreviewKey] = useState(0);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [sourceSummary, setSourceSummary] = useState<string>(
    initialDraft ? 'Loaded from Lostatom Workspace' : 'Starter template loaded',
  );
  const [repoInput, setRepoInput] = useState('');
  const [importingRepo, setImportingRepo] = useState(false);

  useEffect(() => {
    if (!initialDraft) return;
    setTitle(initialDraft.title || '');
    setHtmlCode(initialDraft.htmlCode || DEFAULT_HTML);
    setCssCode(initialDraft.cssCode || '');
    setJsCode(initialDraft.jsCode || '');
    setSourceSummary('Loaded from Lostatom Workspace');
    setSourceTab('preview');
  }, [initialDraft]);

  const previewDoc = useMemo(
    () => buildPreviewSrcDoc(htmlCode, cssCode, jsCode),
    [htmlCode, cssCode, jsCode],
  );

  const handleFilesSelected = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setErrorMsg(null);
    const fileArray = Array.from(files);

    const zipFile = fileArray.find((f) => f.name.toLowerCase().endsWith('.zip'));
    if (zipFile) {
      try {
        const extracted = await extractCodeFromZipFile(zipFile);
        setHtmlCode(extracted.htmlCode);
        setCssCode(extracted.cssCode);
        setJsCode(extracted.jsCode);
        if (!title.trim()) {
          setTitle(extracted.projectName);
        }
        setSourceSummary(
          `Extracted ${extracted.detectedFiles.slice(0, 3).join(', ')}${
            extracted.detectedFiles.length > 3
              ? ` (+${extracted.detectedFiles.length - 3} more)`
              : ''
          }`,
        );
        setSourceTab('preview');
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to extract .zip archive.');
      }
      return;
    }

    const hasFolderPaths = fileArray.some((f) => {
      const rel = (f as File & { webkitRelativePath?: string }).webkitRelativePath;
      return Boolean(rel && rel.includes('/'));
    });

    if (hasFolderPaths || fileArray.length > 1) {
      try {
        const parsed = await readBrowserFileList(files);
        if (parsed.files.length > 0) {
          const derived = buildPublishableSitePayload(
            parsed.files,
            parsed.projectName || title || 'Uploaded Site',
          );
          setHtmlCode(derived.htmlCode);
          setCssCode(derived.cssCode);
          setJsCode(derived.jsCode);
          setStackLabel(derived.stackLabel);
          if (!title.trim() && parsed.projectName) {
            setTitle(parsed.projectName);
          }
          setSourceSummary(
            `Uploaded ${parsed.files.length} ${parsed.files.length === 1 ? 'file' : 'files'}`,
          );
          setSourceTab('preview');
          return;
        }
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to read uploaded folder.');
        return;
      }
    }

    const loadedNames: string[] = [];
    for (const file of fileArray) {
      const lower = file.name.toLowerCase();
      const text = await file.text();
      if (lower.endsWith('.html') || lower.endsWith('.htm')) {
        setHtmlCode(text);
        loadedNames.push(file.name);
      } else if (lower.endsWith('.css')) {
        setCssCode(text);
        loadedNames.push(file.name);
      } else if (lower.endsWith('.js') || lower.endsWith('.mjs')) {
        setJsCode(text);
        loadedNames.push(file.name);
      }
    }

    if (loadedNames.length > 0) {
      setSourceSummary(`Uploaded ${loadedNames.join(', ')}`);
      if (!title.trim()) {
        const firstBase = loadedNames[0].replace(/\.(html?|css|js|mjs)$/i, '');
        if (firstBase && firstBase.toLowerCase() !== 'index') {
          setTitle(firstBase.replace(/[-_]+/g, ' '));
        }
      }
      setSourceTab('preview');
    } else {
      setErrorMsg('Please select a .zip bundle, website folder, or .html/.css/.js source files.');
    }
  };

  const handleImportGitHub = async (repoTarget?: string) => {
    const target = (repoTarget ?? repoInput).trim();
    if (!target) {
      setErrorMsg('Enter a GitHub repository (e.g. owner/repo) or select one from your account.');
      return;
    }
    setErrorMsg(null);
    setImportingRepo(true);
    try {
      const result = await importFromGitHubRepo(target);
      setHtmlCode(result.htmlCode);
      setCssCode(result.cssCode);
      setJsCode(result.jsCode);
      if (!title.trim()) {
        setTitle(result.repoName.replace(/[-_]+/g, ' '));
      }
      if (!summary.trim() && result.description) {
        setSummary(result.description.slice(0, 320));
      }
      setSourceSummary(`Imported ${result.detectedFiles.join(', ')} from ${result.repoName}`);
      setSourceTab('preview');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to import GitHub repository.');
    } finally {
      setImportingRepo(false);
    }
  };

  const handleCoverImageSelected = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setCoverLoading(true);
    try {
      const compressed = await compressCoverImageFile(file);
      setCoverImage(compressed);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to process front page image.');
    } finally {
      setCoverLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (title.trim().length < 2 || title.trim().length > 100) {
      setErrorMsg('Project title must be between 2 and 100 characters.');
      return;
    }
    if (summary.trim().length < 10 || summary.trim().length > 320) {
      setErrorMsg('Description must be between 10 and 320 characters.');
      return;
    }
    if (!htmlCode.trim()) {
      setErrorMsg('HTML source code cannot be empty.');
      return;
    }
    const parsedDollars = Number(priceDollars);
    if (Number.isNaN(parsedDollars) || parsedDollars < 0 || parsedDollars > 1000) {
      setErrorMsg('Price must be between $0 (Free) and $1,000.');
      return;
    }

    setSubmitting(true);
    try {
      await onPublish({
        title: title.trim(),
        summary: summary.trim(),
        category,
        priceCents: Math.round(parsedDollars * 100),
        stackLabel: stackLabel.trim() || 'HTML · CSS · JS',
        licenseType,
        coverImage: coverImage.slice(0, 250000),
        htmlCode: htmlCode.slice(0, 200000),
        cssCode: cssCode.slice(0, 100000),
        jsCode: jsCode.slice(0, 100000),
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to publish project.');
    } finally {
      setSubmitting(false);
    }
  };

  const panelSurface = isBlackSurface
    ? 'bg-white dark:bg-[#070709] border-zinc-200 dark:border-white/[0.08]'
    : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800';

  const inputSurface = isBlackSurface
    ? 'bg-zinc-50 dark:bg-black border-zinc-200 dark:border-white/[0.1] text-zinc-950 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500'
    : 'bg-zinc-50 dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800 text-zinc-950 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500';

  const dividerClass = 'border-zinc-200/80 dark:border-white/[0.08]';
  const parsedPrice = Number(priceDollars);
  const isFreePrice = !Number.isNaN(parsedPrice) && parsedPrice === 0;

  return (
    <section id="publish-project" className="max-w-6xl mx-auto px-6 py-10">
      {/* Clean Page Header */}
      <div className={`flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 mb-7 border-b ${dividerClass}`}>
        <div>
          <button
            type="button"
            onClick={onBackToProjects}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 transition-colors mb-3 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Projects</span>
          </button>
          <h1 className="font-robotic text-2xl sm:text-3xl font-extrabold tracking-[0.02em] text-zinc-950 dark:text-zinc-50 text-balance">
            Publish Website
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-zinc-500 dark:text-zinc-400">
            Configure listing details, upload your build or import from GitHub, and publish to the catalog.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onBackToProjects}
            className="px-4 py-2 text-xs font-medium text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-white/[0.1] hover:bg-zinc-100 dark:hover:bg-white/[0.06] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            Cancel
          </button>
          {!user ? (
            <button
              type="button"
              onClick={onSignIn}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              Sign in to Publish
            </button>
          ) : (
            <button
              type="submit"
              form="publish-project-form"
              disabled={submitting}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              {submitting ? 'Publishing...' : 'Publish Project'}
            </button>
          )}
        </div>
      </div>

      <form id="publish-project-form" onSubmit={handleSubmit}>
        {errorMsg && (
          <div
            role="alert"
            className="mb-6 px-4 py-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/80 text-xs text-red-700 dark:text-red-300"
          >
            {errorMsg}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Left Panel: Listing Details (Single Elevation Surface) */}
          <div className={`lg:col-span-5 border rounded-xl p-6 flex flex-col justify-between gap-5 ${panelSurface}`}>
            <div className="space-y-5">
              {/* Front Page Cover Image */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Front Page Image
                  </label>
                  {coverImage && (
                    <button
                      type="button"
                      onClick={() => setCoverImage('')}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-500 hover:text-red-600 dark:hover:text-red-400 cursor-pointer transition-colors"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Remove</span>
                    </button>
                  )}
                </div>

                {coverImage ? (
                  <div className="relative aspect-[16/10] w-full rounded-lg overflow-hidden border border-zinc-200 dark:border-white/[0.1] bg-zinc-100 dark:bg-black">
                    <img
                      src={coverImage}
                      alt="Front page preview"
                      className="w-full h-full object-cover"
                    />
                    <label className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium text-white bg-zinc-950/85 hover:bg-zinc-950 border border-white/15 rounded-md cursor-pointer backdrop-blur-xs transition-colors">
                      <ImagePlus className="w-3.5 h-3.5" />
                      <span>{coverLoading ? 'Updating...' : 'Change Image'}</span>
                      <input
                        type="file"
                        accept="image/*,.png,.jpg,.jpeg,.webp,.gif,.avif"
                        onChange={(e) => {
                          void handleCoverImageSelected(e.target.files);
                          e.target.value = '';
                        }}
                        className="hidden"
                      />
                    </label>
                  </div>
                ) : (
                  <label
                    onDragOver={(e) => {
                      e.preventDefault();
                      setCoverDragActive(true);
                    }}
                    onDragLeave={() => setCoverDragActive(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setCoverDragActive(false);
                      void handleCoverImageSelected(e.dataTransfer.files);
                    }}
                    className={`flex flex-col items-center justify-center text-center aspect-[16/10] px-4 rounded-lg border border-dashed transition-colors cursor-pointer ${
                      coverDragActive
                        ? 'border-blue-600 bg-blue-500/[0.06]'
                        : isBlackSurface
                          ? 'border-zinc-300 dark:border-white/[0.14] bg-zinc-50/70 dark:bg-black/60 hover:border-zinc-400 dark:hover:border-white/[0.25]'
                          : 'border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950/70 hover:border-zinc-400 dark:hover:border-zinc-500'
                    }`}
                  >
                    <ImagePlus className="w-5 h-5 text-zinc-400 dark:text-zinc-500 mb-2" />
                    <span className="text-xs font-medium text-zinc-800 dark:text-zinc-200">
                      {coverLoading ? 'Optimizing cover image...' : 'Drop or upload front page image'}
                    </span>
                    <span className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                      PNG, JPG, WebP · Shown on catalog cards
                    </span>
                    <input
                      type="file"
                      accept="image/*,.png,.jpg,.jpeg,.webp,.gif,.avif"
                      onChange={(e) => {
                        void handleCoverImageSelected(e.target.files);
                        e.target.value = '';
                      }}
                      className="hidden"
                    />
                  </label>
                )}
              </div>

              {/* Project Title */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="publish-title" className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Project Title
                  </label>
                  <span className="text-[11px] font-mono tabular-nums text-zinc-400 dark:text-zinc-500">
                    {title.length}/100
                  </span>
                </div>
                <input
                  id="publish-title"
                  type="text"
                  required
                  maxLength={100}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Minimal Photography Folio"
                  className={`w-full px-3 py-2 text-sm border rounded-lg focus:outline-none focus:border-blue-600 transition-colors ${inputSurface}`}
                />
              </div>

              {/* Description */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="publish-summary" className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Description
                  </label>
                  <span className="text-[11px] font-mono tabular-nums text-zinc-400 dark:text-zinc-500">
                    {summary.length}/320
                  </span>
                </div>
                <textarea
                  id="publish-summary"
                  rows={3}
                  required
                  maxLength={320}
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                  placeholder="Summarize the layout, components, and ideal use case."
                  className={`w-full px-3 py-2 text-sm border rounded-lg focus:outline-none focus:border-blue-600 resize-none transition-colors ${inputSurface}`}
                />
              </div>

              {/* Category & Price */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="publish-category" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                    Category
                  </label>
                  <select
                    id="publish-category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value as ProjectCategory)}
                    className={`w-full px-3 py-2 text-sm border rounded-lg focus:outline-none focus:border-blue-600 transition-colors ${inputSurface}`}
                  >
                    <option value="Landing Page">Landing Page</option>
                    <option value="Portfolio">Portfolio</option>
                    <option value="Dashboard">Dashboard</option>
                    <option value="Storefront">Storefront</option>
                    <option value="Editorial">Editorial</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="publish-price" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                    Price (USD)
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-mono text-zinc-400 pointer-events-none">
                      $
                    </span>
                    <input
                      id="publish-price"
                      type="number"
                      min="0"
                      max="1000"
                      step="1"
                      value={priceDollars}
                      onChange={(e) => setPriceDollars(e.target.value)}
                      className={`w-full pl-6 pr-12 py-2 text-sm font-mono tabular-nums border rounded-lg focus:outline-none focus:border-blue-600 transition-colors ${inputSurface}`}
                    />
                    {isFreePrice && (
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-medium text-zinc-400 dark:text-zinc-500 pointer-events-none">
                        Free
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Collapsible License & Stack */}
            <div className={`pt-4 border-t ${dividerClass}`}>
              <button
                type="button"
                onClick={() => setShowMoreOptions((v) => !v)}
                className="w-full flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200 cursor-pointer transition-colors"
              >
                <span className="truncate">
                  {licenseType} · {stackLabel || 'HTML · CSS · JS'}
                </span>
                {showMoreOptions ? (
                  <ChevronUp className="w-3.5 h-3.5 shrink-0 ml-2" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5 shrink-0 ml-2" />
                )}
              </button>

              {showMoreOptions && (
                <div className="mt-3.5 grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="publish-stack" className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                      Tech Stack
                    </label>
                    <input
                      id="publish-stack"
                      type="text"
                      value={stackLabel}
                      onChange={(e) => setStackLabel(e.target.value)}
                      placeholder="HTML · CSS · JS"
                      className={`w-full px-3 py-1.5 text-xs border rounded-lg focus:outline-none focus:border-blue-600 ${inputSurface}`}
                    />
                  </div>
                  <div>
                    <label htmlFor="publish-license" className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                      License
                    </label>
                    <select
                      id="publish-license"
                      value={licenseType}
                      onChange={(e) => setLicenseType(e.target.value as LicenseType)}
                      className={`w-full px-3 py-1.5 text-xs border rounded-lg focus:outline-none focus:border-blue-600 ${inputSurface}`}
                    >
                      <option value="Personal Use">Personal Use</option>
                      <option value="Personal & Client">Personal &amp; Client</option>
                    </select>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Right Panel: Source & Live Preview (Single Elevation Surface) */}
          <div className={`lg:col-span-7 border rounded-xl overflow-hidden flex flex-col ${panelSurface}`}>
            {/* Tab Bar */}
            <div className={`flex items-center justify-between gap-3 px-4 border-b ${dividerClass}`}>
              <div className="flex items-center gap-5 overflow-x-auto">
                {(
                  [
                    { id: 'files', label: 'Files', icon: Upload },
                    { id: 'github', label: 'GitHub', icon: GitHubLogo },
                    { id: 'code', label: 'Code', icon: Code2 },
                    { id: 'preview', label: 'Preview', icon: Eye },
                  ] as const
                ).map(({ id, label, icon: Icon }) => {
                  const active = sourceTab === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setSourceTab(id)}
                      className={`relative inline-flex items-center gap-1.5 py-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'text-zinc-950 dark:text-white'
                          : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                      <span>{label}</span>
                      {active && (
                        <span
                          aria-hidden="true"
                          className="absolute inset-x-0 bottom-0 h-0.5 bg-zinc-950 dark:bg-white rounded-full"
                        />
                      )}
                    </button>
                  );
                })}
              </div>

              {sourceTab === 'preview' && (
                <div className="flex items-center gap-1 shrink-0 py-1.5">
                  <button
                    type="button"
                    onClick={() => setPreviewViewport('desktop')}
                    aria-label="Desktop preview"
                    title="Desktop width"
                    className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                      previewViewport === 'desktop'
                        ? 'bg-zinc-100 dark:bg-white/[0.1] text-zinc-950 dark:text-white'
                        : 'text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200'
                    }`}
                  >
                    <Monitor className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewViewport('mobile')}
                    aria-label="Mobile preview"
                    title="Mobile width"
                    className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                      previewViewport === 'mobile'
                        ? 'bg-zinc-100 dark:bg-white/[0.1] text-zinc-950 dark:text-white'
                        : 'text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200'
                    }`}
                  >
                    <Smartphone className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewKey((k) => k + 1)}
                    aria-label="Reload preview"
                    title="Reload preview"
                    className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 transition-colors cursor-pointer"
                  >
                    <RotateCw className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>

            {/* Active Tab Content */}
            <div className="flex-1 min-h-[450px] flex flex-col">
              {sourceTab === 'files' && (
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setFilesDragActive(true);
                  }}
                  onDragLeave={() => setFilesDragActive(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setFilesDragActive(false);
                    void handleFilesSelected(e.dataTransfer.files);
                  }}
                  className={`flex-1 p-8 flex flex-col items-center justify-center text-center transition-colors ${
                    filesDragActive ? 'bg-blue-500/[0.05]' : ''
                  }`}
                >
                  <div className="w-11 h-11 rounded-full border border-zinc-200 dark:border-white/[0.1] bg-zinc-50 dark:bg-black flex items-center justify-center mb-4">
                    <Upload className="w-5 h-5 text-zinc-500 dark:text-zinc-400" />
                  </div>
                  <h2 className="text-sm font-medium text-zinc-950 dark:text-zinc-100">
                    Drop source files or a .zip archive here
                  </h2>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1 max-w-sm">
                    Supports standalone HTML, CSS, and JS files, a full website folder, or a zipped build bundle.
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2.5 mt-5">
                    <label className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 rounded-lg cursor-pointer transition-colors">
                      <Upload className="w-3.5 h-3.5" />
                      <span>Select Files or .ZIP</span>
                      <input
                        type="file"
                        multiple
                        accept=".zip,.html,.htm,.css,.js,.mjs,application/zip"
                        onChange={(e) => {
                          void handleFilesSelected(e.target.files);
                          e.target.value = '';
                        }}
                        className="hidden"
                      />
                    </label>
                    <label className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-white/[0.12] hover:bg-zinc-100 dark:hover:bg-white/[0.06] rounded-lg cursor-pointer transition-colors">
                      <FolderUp className="w-3.5 h-3.5" />
                      <span>Upload Folder</span>
                      <input
                        type="file"
                        multiple
                        {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
                        onChange={(e) => {
                          void handleFilesSelected(e.target.files);
                          e.target.value = '';
                        }}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>
              )}

              {sourceTab === 'github' && (
                <div className="flex-1 p-6 sm:p-8 flex flex-col justify-center max-w-lg mx-auto w-full space-y-6">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <h2 className="text-sm font-medium text-zinc-950 dark:text-zinc-100">
                        Import from GitHub
                      </h2>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                        Pull HTML, CSS, and JavaScript directly from any repository.
                      </p>
                    </div>
                    {githubStatus?.connected && githubStatus.user ? (
                      <span className="text-xs font-mono text-zinc-600 dark:text-zinc-300 shrink-0">
                        @{githubStatus.user.login}
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={onConnectGitHub}
                        className="px-3 py-1.5 text-xs font-medium text-zinc-900 dark:text-zinc-100 border border-zinc-200 dark:border-white/[0.12] hover:bg-zinc-100 dark:hover:bg-white/[0.06] rounded-lg cursor-pointer whitespace-nowrap shrink-0 transition-colors"
                      >
                        Connect GitHub
                      </button>
                    )}
                  </div>

                  {githubStatus?.connected && githubRepos.length > 0 && (
                    <div>
                      <label htmlFor="publish-github-repo-select" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                        Your Repositories
                      </label>
                      <select
                        id="publish-github-repo-select"
                        defaultValue=""
                        onChange={(e) => {
                          if (e.target.value) {
                            setRepoInput(e.target.value);
                            void handleImportGitHub(e.target.value);
                          }
                        }}
                        className={`w-full px-3 py-2 text-xs border rounded-lg focus:outline-none focus:border-blue-600 ${inputSurface}`}
                      >
                        <option value="">Choose a repository...</option>
                        {githubRepos.map((repo) => (
                          <option key={repo.id} value={repo.fullName}>
                            {repo.fullName} {repo.isPrivate ? '(Private)' : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div>
                    <label htmlFor="publish-github-repo-input" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                      Repository URL or owner/repo
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        id="publish-github-repo-input"
                        type="text"
                        value={repoInput}
                        onChange={(e) => setRepoInput(e.target.value)}
                        placeholder="owner/repository or https://github.com/..."
                        className={`flex-1 min-w-0 px-3 py-2 text-xs border rounded-lg focus:outline-none focus:border-blue-600 ${inputSurface}`}
                      />
                      <button
                        type="button"
                        disabled={importingRepo}
                        onClick={() => void handleImportGitHub()}
                        className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg cursor-pointer whitespace-nowrap disabled:opacity-50 transition-colors"
                      >
                        {importingRepo ? 'Importing...' : 'Import'}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {sourceTab === 'code' && (
                <div className="h-[450px] flex flex-col">
                  <div className={`flex items-center gap-1 px-3 py-1.5 border-b shrink-0 ${dividerClass} ${isBlackSurface ? 'bg-zinc-50 dark:bg-black' : 'bg-zinc-50 dark:bg-zinc-950'}`}>
                    {(['html', 'css', 'js'] as const).map((tab) => (
                      <button
                        key={tab}
                        type="button"
                        onClick={() => setCodeTab(tab)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-mono rounded-md cursor-pointer transition-colors ${
                          codeTab === tab
                            ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-100 border border-zinc-200 dark:border-white/[0.1] font-medium'
                            : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                        }`}
                      >
                        <LanguageFileIcon language={tab} className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {tab === 'html' ? 'index.html' : tab === 'css' ? 'styles.css' : 'script.js'}
                        </span>
                      </button>
                    ))}
                  </div>
                  <CodeEditor
                    value={codeTab === 'html' ? htmlCode : codeTab === 'css' ? cssCode : jsCode}
                    onChange={(v) => {
                      if (codeTab === 'html') setHtmlCode(v);
                      else if (codeTab === 'css') setCssCode(v);
                      else setJsCode(v);
                      setSourceSummary('Edited source code');
                    }}
                    fileName={
                      codeTab === 'html'
                        ? 'index.html'
                        : codeTab === 'css'
                          ? 'styles.css'
                          : 'script.js'
                    }
                    languageHint={
                      codeTab === 'html' ? 'html' : codeTab === 'css' ? 'css' : 'javascript'
                    }
                    ariaLabel={`Edit ${codeTab} source code`}
                    className="flex-1 min-h-0"
                    minHeightClass="min-h-0"
                  />
                </div>
              )}

              {sourceTab === 'preview' && (
                <div className={`flex-1 min-h-[450px] flex justify-center ${previewViewport === 'mobile' ? 'p-4 bg-zinc-100 dark:bg-black' : 'bg-white'}`}>
                  <iframe
                    key={previewKey}
                    title="Upload preview"
                    srcDoc={previewDoc}
                    sandbox="allow-scripts"
                    className={`border-0 bg-white transition-all ${
                      previewViewport === 'mobile'
                        ? 'w-[390px] max-w-full h-[418px] rounded-lg shadow-sm border border-zinc-200 dark:border-white/[0.1]'
                        : 'w-full min-h-[450px]'
                    }`}
                  />
                </div>
              )}
            </div>

            {/* Clean Footer Bar */}
            <div className={`px-4 py-2.5 border-t flex items-center justify-between gap-3 text-xs text-zinc-500 dark:text-zinc-400 ${dividerClass}`}>
              <span className="inline-flex items-center gap-1.5 truncate">
                <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span className="truncate">{sourceSummary}</span>
              </span>
              <span className="font-mono text-[11px] tabular-nums shrink-0">
                HTML {htmlCode.length} · CSS {cssCode.length} · JS {jsCode.length}
              </span>
            </div>
          </div>
        </div>

        {/* Quiet Account Status Line */}
        <div className="mt-4 flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
          {!user ? (
            <div className="flex items-center gap-2">
              <span>Sign in with Google to publish under your creator profile.</span>
              <button
                type="button"
                onClick={onSignIn}
                className="font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
              >
                Sign in
              </button>
            </div>
          ) : (
            <span>
              Publishing as{' '}
              <strong className="font-medium text-zinc-800 dark:text-zinc-200">
                {user.displayName || user.email}
              </strong>
            </span>
          )}
        </div>
      </form>
    </section>
  );
};
