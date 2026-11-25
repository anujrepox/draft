import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Upload,
  Code2,
  Eye,
  Check,
  ChevronDown,
  ChevronUp,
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

type SourceTab = 'files' | 'github' | 'code' | 'preview';

export const PublishPage: React.FC<PublishPageProps> = ({
  initialDraft = null,
  user,
  githubStatus,
  githubRepos,
  onBackToProjects,
  onSignIn,
  onConnectGitHub,
  onPublish,
}) => {
  const [title, setTitle] = useState(initialDraft?.title || '');
  const [summary, setSummary] = useState('');
  const [category, setCategory] = useState<ProjectCategory>('Landing Page');
  const [priceDollars, setPriceDollars] = useState('0');
  const [stackLabel, setStackLabel] = useState('HTML · CSS · JS');
  const [licenseType, setLicenseType] = useState<LicenseType>('Personal Use');
  const [showMoreOptions, setShowMoreOptions] = useState(false);

  const [sourceTab, setSourceTab] = useState<SourceTab>(initialDraft ? 'preview' : 'files');
  const [codeTab, setCodeTab] = useState<'html' | 'css' | 'js'>('html');
  const [htmlCode, setHtmlCode] = useState(initialDraft?.htmlCode || DEFAULT_HTML);
  const [cssCode, setCssCode] = useState(initialDraft?.cssCode ?? DEFAULT_CSS);
  const [jsCode, setJsCode] = useState(initialDraft?.jsCode || '');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [sourceSummary, setSourceSummary] = useState<string>(
    initialDraft ? 'Loaded from Draftline Workspace' : 'Starter template loaded',
  );
  const [repoInput, setRepoInput] = useState('');
  const [importingRepo, setImportingRepo] = useState(false);

  useEffect(() => {
    if (!initialDraft) return;
    setTitle(initialDraft.title || '');
    setHtmlCode(initialDraft.htmlCode || DEFAULT_HTML);
    setCssCode(initialDraft.cssCode || '');
    setJsCode(initialDraft.jsCode || '');
    setSourceSummary('Loaded from Draftline Workspace');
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
          `Extracted ${extracted.detectedFiles.slice(0, 4).join(', ')}${
            extracted.detectedFiles.length > 4
              ? ` (+${extracted.detectedFiles.length - 4} more)`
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

  return (
    <section id="publish-project" className="max-w-6xl mx-auto px-6 py-12">
      <button
        type="button"
        onClick={onBackToProjects}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 transition-colors mb-8 cursor-pointer"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        <span>Back to Projects</span>
      </button>

      <div className="mb-8">
        <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-100 text-balance mb-3">
          Publish Website
        </h1>
        <p className="text-base text-zinc-600 dark:text-zinc-400 max-w-2xl">
          Share a template to the Draftline catalog. Upload source files or a ZIP archive, import directly from GitHub, inspect the live build, and publish in one step.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-6 md:p-8"
      >
        {errorMsg && (
          <div className="mb-6 p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
            {errorMsg}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          {/* Left Column: Essential Project Details */}
          <div className="lg:col-span-5 space-y-5">
            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                Project Title
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Minimal Photography Folio"
                className="w-full px-3 py-2 text-sm bg-white dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-700 rounded-lg text-zinc-950 dark:text-zinc-100 focus:outline-none focus:border-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                Description
              </label>
              <textarea
                rows={4}
                required
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                placeholder="Briefly describe the layout, sections, and what makes it easy to customize."
                className="w-full px-3 py-2 text-sm bg-white dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-700 rounded-lg text-zinc-950 dark:text-zinc-100 focus:outline-none focus:border-blue-600 resize-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                  Category
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as ProjectCategory)}
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-700 rounded-lg text-zinc-950 dark:text-zinc-100 focus:outline-none focus:border-blue-600"
                >
                  <option value="Landing Page">Landing Page</option>
                  <option value="Portfolio">Portfolio</option>
                  <option value="Dashboard">Dashboard</option>
                  <option value="Storefront">Storefront</option>
                  <option value="Editorial">Editorial</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                  Price (USD · 0 = Free)
                </label>
                <input
                  type="number"
                  min="0"
                  max="1000"
                  step="1"
                  value={priceDollars}
                  onChange={(e) => setPriceDollars(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-700 rounded-lg text-zinc-950 dark:text-zinc-100 focus:outline-none focus:border-blue-600"
                />
              </div>
            </div>

            {/* Optional secondary settings collapsed cleanly by default */}
            <div className="pt-1">
              <button
                type="button"
                onClick={() => setShowMoreOptions((v) => !v)}
                className="inline-flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200 cursor-pointer"
              >
                {showMoreOptions ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
                <span>
                  License &amp; stack ({licenseType} · {stackLabel || 'HTML · CSS · JS'})
                </span>
              </button>

              {showMoreOptions && (
                <div className="mt-3 grid grid-cols-2 gap-3 pt-3 border-t border-zinc-200 dark:border-zinc-800">
                  <div>
                    <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                      Tech Stack
                    </label>
                    <input
                      type="text"
                      value={stackLabel}
                      onChange={(e) => setStackLabel(e.target.value)}
                      placeholder="HTML · CSS · JS"
                      className="w-full px-3 py-2 text-xs bg-white dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-700 rounded-lg text-zinc-950 dark:text-zinc-100 focus:outline-none focus:border-blue-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                      License
                    </label>
                    <select
                      value={licenseType}
                      onChange={(e) => setLicenseType(e.target.value as LicenseType)}
                      className="w-full px-3 py-2 text-xs bg-white dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-700 rounded-lg text-zinc-950 dark:text-zinc-100 focus:outline-none focus:border-blue-600"
                    >
                      <option value="Personal Use">Personal Use</option>
                      <option value="Personal & Client">Personal &amp; Client</option>
                    </select>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Clean Tabbed Source Selector (Files / GitHub / Code / Preview) */}
          <div className="lg:col-span-7 flex flex-col border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden bg-zinc-50 dark:bg-zinc-950">
            <div className="flex items-center justify-between gap-2 px-3 py-2.5 border-b border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-x-auto">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setSourceTab('files')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    sourceTab === 'files'
                      ? 'bg-zinc-950 dark:bg-zinc-100 text-white dark:text-zinc-950'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100'
                  }`}
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Files</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSourceTab('github')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    sourceTab === 'github'
                      ? 'bg-zinc-950 dark:bg-zinc-100 text-white dark:text-zinc-950'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100'
                  }`}
                >
                  <GitHubLogo className="w-3.5 h-3.5" />
                  <span>GitHub</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSourceTab('code')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    sourceTab === 'code'
                      ? 'bg-zinc-950 dark:bg-zinc-100 text-white dark:text-zinc-950'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100'
                  }`}
                >
                  <Code2 className="w-3.5 h-3.5" />
                  <span>Code</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSourceTab('preview')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    sourceTab === 'preview'
                      ? 'bg-zinc-950 dark:bg-zinc-100 text-white dark:text-zinc-950'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100'
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Preview</span>
                </button>
              </div>
            </div>

            {/* Active Source Tab Body */}
            <div className="flex-1 min-h-[380px] flex flex-col">
              {sourceTab === 'files' && (
                <div className="flex-1 p-6 flex flex-col justify-center">
                  <div className="flex flex-col items-center justify-center py-12 px-6 border border-dashed border-zinc-300 dark:border-zinc-700 rounded-xl bg-white dark:bg-zinc-900 text-center space-y-4">
                    <Upload className="w-6 h-6 text-zinc-400" />
                    <div>
                      <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                        Upload files, a project folder, or a .zip archive
                      </p>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                        Select HTML, CSS, JS files, an entire website folder, or a .zip bundle.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-2.5">
                      <label className="px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-lg cursor-pointer transition-colors">
                        Select Files or .ZIP
                        <input
                          type="file"
                          multiple
                          accept=".zip,.html,.htm,.css,.js,.mjs,application/zip"
                          onChange={(e) => handleFilesSelected(e.target.files)}
                          className="hidden"
                        />
                      </label>
                      <label className="px-3.5 py-2 text-xs font-medium text-zinc-800 dark:text-zinc-200 border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-lg cursor-pointer transition-colors">
                        Upload Folder
                        <input
                          type="file"
                          multiple
                          {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
                          onChange={(e) => handleFilesSelected(e.target.files)}
                          className="hidden"
                        />
                      </label>
                    </div>
                  </div>
                </div>
              )}

              {sourceTab === 'github' && (
                <div className="flex-1 p-6 flex flex-col justify-center space-y-5">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-medium text-zinc-950 dark:text-zinc-100">
                        Import from GitHub
                      </h3>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                        Pull HTML, CSS, and JS files directly from a repository.
                      </p>
                    </div>
                    {githubStatus?.connected && githubStatus.user ? (
                      <span className="text-xs font-medium text-zinc-600 dark:text-zinc-300">
                        @{githubStatus.user.login}
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={onConnectGitHub}
                        className="px-3 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-400 border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
                      >
                        Connect GitHub
                      </button>
                    )}
                  </div>

                  {githubStatus?.connected && githubRepos.length > 0 && (
                    <div>
                      <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                        Your Repositories
                      </label>
                      <select
                        defaultValue=""
                        onChange={(e) => {
                          if (e.target.value) {
                            setRepoInput(e.target.value);
                            handleImportGitHub(e.target.value);
                          }
                        }}
                        className="w-full px-3 py-2 text-xs bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-lg text-zinc-950 dark:text-zinc-100"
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
                    <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                      Repository URL or owner/repo
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={repoInput}
                        onChange={(e) => setRepoInput(e.target.value)}
                        placeholder="owner/repository or https://github.com/..."
                        className="flex-1 min-w-0 px-3 py-2 text-xs bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-lg text-zinc-950 dark:text-zinc-100 focus:outline-none focus:border-blue-600"
                      />
                      <button
                        type="button"
                        disabled={importingRepo}
                        onClick={() => handleImportGitHub()}
                        className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-lg cursor-pointer whitespace-nowrap disabled:opacity-50"
                      >
                        {importingRepo ? 'Importing...' : 'Import'}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {sourceTab === 'code' && (
                <div className="h-[380px] flex flex-col">
                  <div className="flex items-center gap-1 px-3 py-1.5 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 shrink-0">
                    {(['html', 'css', 'js'] as const).map((tab) => (
                      <button
                        key={tab}
                        type="button"
                        onClick={() => setCodeTab(tab)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-mono rounded-md cursor-pointer ${
                          codeTab === tab
                            ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-100 border border-zinc-200 dark:border-zinc-700 font-medium'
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
                <iframe
                  title="Upload preview"
                  srcDoc={previewDoc}
                  sandbox="allow-scripts"
                  className="w-full flex-1 min-h-[380px] border-0 bg-white"
                />
              )}
            </div>

            {/* Clean Status Footer */}
            <div className="px-3.5 py-2 border-t border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
              <span className="inline-flex items-center gap-1.5 truncate">
                <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span className="truncate">{sourceSummary}</span>
              </span>
              <span className="font-mono tabular-nums shrink-0 ml-3">
                HTML {htmlCode.length} · CSS {cssCode.length} · JS {jsCode.length}
              </span>
            </div>
          </div>
        </div>

        {/* Form Footer */}
        <div className="mt-8 pt-5 border-t border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
          {!user ? (
            <div className="flex items-center gap-3 text-xs text-zinc-600 dark:text-zinc-400">
              <span>Sign in with Google to publish under your name.</span>
              <button
                type="button"
                onClick={onSignIn}
                className="font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer whitespace-nowrap"
              >
                Sign in with Google
              </button>
            </div>
          ) : (
            <span className="text-xs text-zinc-500 dark:text-zinc-400">
              Publishing as{' '}
              <strong className="font-medium text-zinc-800 dark:text-zinc-200">
                {user.displayName || user.email}
              </strong>
            </span>
          )}

          <div className="flex items-center gap-3 ml-auto">
            <button
              type="button"
              onClick={onBackToProjects}
              className="px-4 py-2 text-sm font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-lg transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !user}
              className="px-5 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-lg transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              {submitting ? 'Publishing...' : 'Publish Project'}
            </button>
          </div>
        </div>
      </form>
    </section>
  );
};
