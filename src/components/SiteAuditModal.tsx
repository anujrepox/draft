import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  FileCode2,
  Folder,
  FolderOpen,
  LayoutList,
  Loader2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import { WorkspaceFile } from '../types';
import {
  AuditCategory,
  AuditSeverity,
  SiteAuditFinding,
  SiteAuditPreScanReport,
  SiteAuditReport,
  runWorkspacePreScanCheck,
  runWorkspaceSiteAudit,
} from '../utils/siteAuditApi';

interface SiteAuditModalProps {
  isOpen: boolean;
  onClose: () => void;
  projectTitle: string;
  files: WorkspaceFile[];
  isBlackSurface?: boolean;
  onJumpToFile: (filePath: string, line?: number) => void;
  onNotify: (message: string) => void;
}

type CategoryFilter = 'all' | AuditCategory;
type AuditPhase = 'idle' | 'prescan' | 'ai';

interface TreeFolderNode {
  kind: 'folder';
  name: string;
  path: string;
  children: TreeNode[];
  issueCount: number;
  highestSeverity: AuditSeverity | null;
}

interface TreeFileNode {
  kind: 'file';
  name: string;
  path: string;
  isBinary: boolean;
  issueCount: number;
  highestSeverity: AuditSeverity | null;
}

type TreeNode = TreeFolderNode | TreeFileNode;

const SEVERITY_RANK: Record<AuditSeverity, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
};

function higherSeverity(a: AuditSeverity | null, b: AuditSeverity | null): AuditSeverity | null {
  if (!a) return b;
  if (!b) return a;
  return SEVERITY_RANK[a] <= SEVERITY_RANK[b] ? a : b;
}

function normalizePath(raw: string): string {
  return raw.replace(/\\/g, '/').replace(/^\/+/, '');
}

function buildAuditTree(
  files: WorkspaceFile[],
  findingsByFile: Map<string, SiteAuditFinding[]>,
): TreeNode[] {
  const pathSet = new Set<string>();
  const binaryMap = new Map<string, boolean>();

  for (const f of files) {
    const p = normalizePath(f.path);
    if (!p) continue;
    pathSet.add(p);
    binaryMap.set(p, Boolean(f.isBinary));
  }
  for (const findingPath of findingsByFile.keys()) {
    const p = normalizePath(findingPath);
    if (p && !pathSet.has(p)) {
      pathSet.add(p);
      binaryMap.set(p, false);
    }
  }

  interface MutableFolder {
    name: string;
    path: string;
    folders: Map<string, MutableFolder>;
    files: TreeFileNode[];
  }

  const root: MutableFolder = {
    name: '',
    path: '',
    folders: new Map(),
    files: [],
  };

  for (const fullPath of Array.from(pathSet).sort((a, b) => a.localeCompare(b))) {
    const parts = fullPath.split('/').filter(Boolean);
    if (parts.length === 0) continue;

    let current = root;
    for (let i = 0; i < parts.length - 1; i += 1) {
      const seg = parts[i];
      const folderPath = current.path ? `${current.path}/${seg}` : seg;
      let next = current.folders.get(seg);
      if (!next) {
        next = { name: seg, path: folderPath, folders: new Map(), files: [] };
        current.folders.set(seg, next);
      }
      current = next;
    }

    const fileName = parts[parts.length - 1];
    const fileFindings = findingsByFile.get(fullPath) || [];
    let maxSev: AuditSeverity | null = null;
    for (const item of fileFindings) {
      maxSev = higherSeverity(maxSev, item.severity);
    }

    current.files.push({
      kind: 'file',
      name: fileName,
      path: fullPath,
      isBinary: Boolean(binaryMap.get(fullPath)),
      issueCount: fileFindings.length,
      highestSeverity: maxSev,
    });
  }

  const finalize = (folder: MutableFolder): TreeNode[] => {
    const folderNodes: TreeFolderNode[] = Array.from(folder.folders.values())
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((sub) => {
        const children = finalize(sub);
        let issueCount = 0;
        let maxSev: AuditSeverity | null = null;
        for (const ch of children) {
          issueCount += ch.issueCount;
          maxSev = higherSeverity(maxSev, ch.highestSeverity);
        }
        return {
          kind: 'folder',
          name: sub.name,
          path: sub.path,
          children,
          issueCount,
          highestSeverity: maxSev,
        };
      });

    const sortedFiles = [...folder.files].sort((a, b) => a.name.localeCompare(b.name));
    return [...folderNodes, ...sortedFiles];
  };

  return finalize(root);
}

function formatSeverityLabel(sev: AuditSeverity): string {
  switch (sev) {
    case 'critical':
      return 'Critical';
    case 'high':
      return 'High';
    case 'medium':
      return 'Medium';
    case 'low':
      return 'Low';
  }
}

function formatCategoryLabel(cat: AuditCategory): string {
  switch (cat) {
    case 'security':
      return 'Security';
    case 'bug':
      return 'Bug';
    case 'error':
      return 'Error';
    case 'hygiene':
      return 'Hygiene';
  }
}

export const SiteAuditModal: React.FC<SiteAuditModalProps> = ({
  isOpen,
  onClose,
  projectTitle,
  files,
  isBlackSurface = false,
  onJumpToFile,
  onNotify,
}) => {
  const [phase, setPhase] = useState<AuditPhase>('idle');
  const [error, setError] = useState<string | null>(null);
  const [preScan, setPreScan] = useState<SiteAuditPreScanReport | null>(null);
  const [report, setReport] = useState<SiteAuditReport | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [onlyIssuesInTree, setOnlyIssuesInTree] = useState(false);
  const [selectedView, setSelectedView] = useState<'overview' | string>('overview');
  const [expandedFolders, setExpandedFolders] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copiedReport, setCopiedReport] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const running = phase !== 'idle';

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setPhase('idle');
    setPreScan(null);
    setReport(null);
    setError(null);
    setCategoryFilter('all');
    setSelectedView('overview');
  }, [projectTitle]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const allFindings = report?.findings ?? preScan?.findings ?? [];
  const activeChecks = report?.checksRun ?? preScan?.checksRun ?? [];
  const activeFilesTested = report?.filesTested ?? preScan?.filesTested ?? files.length;

  const counts = useMemo(() => {
    return {
      all: allFindings.length,
      security: allFindings.filter((f) => f.category === 'security').length,
      bug: allFindings.filter((f) => f.category === 'bug').length,
      error: allFindings.filter((f) => f.category === 'error').length,
      hygiene: allFindings.filter((f) => f.category === 'hygiene').length,
    };
  }, [allFindings]);

  const filteredFindings = useMemo(() => {
    if (categoryFilter === 'all') return allFindings;
    return allFindings.filter((f) => f.category === categoryFilter);
  }, [allFindings, categoryFilter]);

  const findingsByFile = useMemo(() => {
    const map = new Map<string, SiteAuditFinding[]>();
    for (const f of filteredFindings) {
      const key = normalizePath(f.file);
      const list = map.get(key) || [];
      list.push(f);
      map.set(key, list);
    }
    return map;
  }, [filteredFindings]);

  const treeNodes = useMemo(
    () => buildAuditTree(files, findingsByFile),
    [files, findingsByFile],
  );

  // Auto-expand folders on new scan results
  useEffect(() => {
    const nextExpanded: Record<string, boolean> = {};
    for (const f of files) {
      const parts = normalizePath(f.path).split('/').filter(Boolean);
      let acc = '';
      for (let i = 0; i < parts.length - 1; i += 1) {
        acc = acc ? `${acc}/${parts[i]}` : parts[i];
        nextExpanded[acc] = true;
      }
    }
    setExpandedFolders((prev) => ({ ...nextExpanded, ...prev }));
  }, [files, preScan, report]);

  if (!isOpen) return null;

  const textFilesCount = files.filter((f) => !f.isBinary).length;
  const binaryCount = files.length - textFilesCount;
  const hasAnyResults = Boolean(report || preScan);

  const handleRunAudit = async (skipPreScan = false) => {
    if (files.length === 0) {
      setError('Add at least one file to the workspace before running a test.');
      return;
    }
    if (running) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setError(null);

    if (!skipPreScan) {
      setReport(null);
      setPreScan(null);
      setCategoryFilter('all');
      setSelectedView('overview');
      setPhase('prescan');

      try {
        const preResult = await runWorkspacePreScanCheck({
          projectTitle,
          files,
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        setPreScan(preResult);
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return;
        setError(err instanceof Error ? err.message : 'Unable to scan workspace files.');
        setPhase('idle');
        if (abortRef.current === controller) abortRef.current = null;
        return;
      }
    }

    setPhase('ai');

    try {
      const nextReport = await runWorkspaceSiteAudit({
        projectTitle,
        files,
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      setReport(nextReport);
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') return;
      setError(err instanceof Error ? err.message : 'Unable to complete Gemini AI summary.');
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      setPhase('idle');
    }
  };

  const handleCopySnippet = async (finding: SiteAuditFinding) => {
    if (!finding.suggestedSnippet) return;
    try {
      await navigator.clipboard.writeText(finding.suggestedSnippet);
      setCopiedId(finding.id);
      window.setTimeout(() => setCopiedId((prev) => (prev === finding.id ? null : prev)), 1800);
    } catch {
      onNotify('Clipboard access blocked.');
    }
  };

  const handleCopyFullReport = async () => {
    if (!report && !preScan) return;
    const statusLabel = (report?.overallStatus || preScan?.overallStatus || 'warning').toUpperCase();
    const lines: string[] = [
      `# ${projectTitle || 'Untitled Project'} — Site Audit`,
      `Status: ${statusLabel} (${activeFilesTested} files)`,
    ];

    if (report) {
      lines.push('', '## Summary', report.headline, '', report.summary);
      if (report.priorityChecklist.length > 0) {
        lines.push('', '## Priority Fixes');
        report.priorityChecklist.forEach((step, idx) => {
          lines.push(`${idx + 1}. ${step}`);
        });
      }
    }

    if (allFindings.length > 0) {
      lines.push('', `## Findings (${allFindings.length})`);
      for (const f of allFindings) {
        lines.push(
          `- [${f.severity.toUpperCase()} · ${formatCategoryLabel(f.category)}] ${f.file}:${f.line} — ${f.title}`,
          `  ${f.description}`,
          `  Fix: ${f.fixGuidance}`,
        );
      }
    }

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedReport(true);
      onNotify('Audit report copied to clipboard');
      window.setTimeout(() => setCopiedReport(false), 1800);
    } catch {
      onNotify('Clipboard copy blocked.');
    }
  };

  const surfaceClass = isBlackSurface
    ? 'bg-white dark:bg-[#070709] border-zinc-200 dark:border-white/[0.12]'
    : 'bg-white dark:bg-[#0B0C10] border-zinc-200 dark:border-zinc-800';

  const sidebarClass = isBlackSurface
    ? 'bg-zinc-50/70 dark:bg-[#0A0A0D] border-zinc-200/80 dark:border-white/[0.08]'
    : 'bg-zinc-50/70 dark:bg-zinc-950/60 border-zinc-200/80 dark:border-zinc-800';

  const getSeverityTextColor = (sev: AuditSeverity | null) => {
    switch (sev) {
      case 'critical':
        return 'text-red-600 dark:text-red-400';
      case 'high':
        return 'text-amber-600 dark:text-amber-400';
      case 'medium':
        return 'text-blue-600 dark:text-sky-400';
      case 'low':
        return 'text-zinc-500 dark:text-zinc-400';
      default:
        return 'text-zinc-400 dark:text-zinc-600';
    }
  };

  const renderTreeNodes = (nodes: TreeNode[], depth = 0): React.ReactNode => {
    return nodes.map((node) => {
      if (onlyIssuesInTree && node.issueCount === 0) return null;

      if (node.kind === 'folder') {
        const isExpanded = expandedFolders[node.path] !== false;
        return (
          <div key={`dir-${node.path}`}>
            <button
              type="button"
              onClick={() =>
                setExpandedFolders((prev) => ({
                  ...prev,
                  [node.path]: !isExpanded,
                }))
              }
              style={{ paddingLeft: `${12 + depth * 14}px` }}
              className="w-full pr-3 h-7 flex items-center justify-between gap-2 text-xs text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200/50 dark:hover:bg-white/[0.05] transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-1.5 min-w-0">
                {isExpanded ? (
                  <ChevronDown className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                )}
                {isExpanded ? (
                  <FolderOpen className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400 shrink-0" />
                ) : (
                  <Folder className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400 shrink-0" />
                )}
                <span className="truncate font-medium">{node.name}</span>
              </span>
              {node.issueCount > 0 && (
                <span
                  className={`font-mono text-[11px] tabular-nums shrink-0 ${getSeverityTextColor(
                    node.highestSeverity,
                  )}`}
                >
                  {node.issueCount}
                </span>
              )}
            </button>
            {isExpanded && <div>{renderTreeNodes(node.children, depth + 1)}</div>}
          </div>
        );
      }

      const active = selectedView === node.path;
      return (
        <button
          key={`file-${node.path}`}
          type="button"
          onClick={() => setSelectedView(node.path)}
          style={{ paddingLeft: `${26 + depth * 14}px` }}
          className={`w-full pr-3 h-7 flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer ${
            active
              ? 'bg-blue-600/10 dark:bg-sky-500/15 text-zinc-950 dark:text-white font-medium'
              : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/50 dark:hover:bg-white/[0.05] hover:text-zinc-950 dark:hover:text-zinc-200'
          }`}
        >
          <span className="flex items-center gap-1.5 min-w-0">
            <FileCode2 className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
            <span className="truncate">{node.name}</span>
          </span>
          {node.issueCount > 0 ? (
            <span
              className={`font-mono text-[11px] tabular-nums shrink-0 ${getSeverityTextColor(
                node.highestSeverity,
              )}`}
            >
              {node.issueCount}
            </span>
          ) : hasAnyResults ? (
            <Check className="w-3 h-3 text-emerald-600/70 dark:text-emerald-400/70 shrink-0" />
          ) : null}
        </button>
      );
    });
  };

  const selectedFileFindings =
    selectedView !== 'overview' ? findingsByFile.get(selectedView) || [] : [];

  return (
    <div
      className="fixed inset-0 z-[85] flex items-center justify-center bg-black/70 backdrop-blur-xs p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Site Audit"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`w-full max-w-5xl h-[84vh] rounded-xl border shadow-2xl flex flex-col overflow-hidden ${surfaceClass}`}
      >
        {/* Top Bar */}
        <div className="px-4 sm:px-5 h-13 border-b border-zinc-200/80 dark:border-white/[0.08] flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-sky-400 shrink-0" />
            <span className="text-sm font-semibold text-zinc-950 dark:text-white whitespace-nowrap">
              Site Audit
            </span>
            <span className="text-zinc-300 dark:text-zinc-700" aria-hidden="true">
              /
            </span>
            <span className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
              {projectTitle} · {textFilesCount} file{textFilesCount === 1 ? '' : 's'}
              {binaryCount > 0 ? ` · ${binaryCount} assets` : ''}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {hasAnyResults && (
              <button
                type="button"
                onClick={() => void handleCopyFullReport()}
                className="inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.06] rounded-md transition-colors cursor-pointer whitespace-nowrap"
              >
                {copiedReport ? (
                  <Check className="w-3.5 h-3.5 text-emerald-500" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span className="hidden sm:inline">{copiedReport ? 'Copied' : 'Copy Report'}</span>
              </button>
            )}

            <button
              type="button"
              disabled={running || files.length === 0}
              onClick={() => void handleRunAudit(false)}
              className="inline-flex items-center gap-1.5 h-8 px-3.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-45 disabled:pointer-events-none rounded-md transition-colors cursor-pointer whitespace-nowrap"
            >
              {running ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>{phase === 'prescan' ? 'Scanning...' : 'Reviewing...'}</span>
                </>
              ) : hasAnyResults ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Re-run</span>
                </>
              ) : (
                <span>Run Test</span>
              )}
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close site audit"
              className="w-8 h-8 inline-flex items-center justify-center text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.06] rounded-md transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Quiet Inline Status Bar (AI Progress or Notice) */}
        {phase === 'ai' && (
          <div className="px-4 sm:px-5 py-2 border-b border-zinc-200/80 dark:border-white/[0.08] bg-zinc-50 dark:bg-white/[0.02] flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-300 shrink-0">
            <Loader2 className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400 animate-spin shrink-0" />
            <span>File scan complete. Gemini AI is generating summary and code review...</span>
          </div>
        )}

        {error && (
          <div className="px-4 sm:px-5 py-2 border-b border-red-200/80 dark:border-red-900/50 bg-red-50/70 dark:bg-red-950/25 flex items-center justify-between gap-3 text-xs shrink-0">
            <div className="flex items-center gap-2 min-w-0 text-red-700 dark:text-red-300">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{error}</span>
            </div>
            <button
              type="button"
              disabled={running}
              onClick={() => void handleRunAudit(Boolean(preScan))}
              className="text-xs font-medium text-red-700 dark:text-red-300 hover:underline whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              {preScan ? 'Retry AI Summary' : 'Retry'}
            </button>
          </div>
        )}

        {/* Main Split Workspace: File Tree (Left) + Clean Inspector (Right) */}
        <div className="flex-1 min-h-0 flex flex-col md:flex-row">
          {/* Left Tree Sidebar */}
          <aside
            className={`w-full md:w-[270px] lg:w-[290px] max-h-48 md:max-h-none border-b md:border-b-0 md:border-r flex flex-col shrink-0 ${sidebarClass}`}
          >
            <div className="px-3 py-2 border-b border-zinc-200/70 dark:border-white/[0.06] flex items-center justify-between gap-2 shrink-0">
              <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                Files ({files.length})
              </span>
              {hasAnyResults && (
                <button
                  type="button"
                  onClick={() => setOnlyIssuesInTree((v) => !v)}
                  className={`text-[11px] px-1.5 py-0.5 rounded transition-colors cursor-pointer ${
                    onlyIssuesInTree
                      ? 'text-blue-700 dark:text-sky-400 font-medium bg-blue-50 dark:bg-sky-950/40'
                      : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                  }`}
                >
                  {onlyIssuesInTree ? 'Showing issues' : 'Issues only'}
                </button>
              )}
            </div>

            <div className="flex-1 overflow-y-auto py-1.5">
              {/* Overview Row */}
              <button
                type="button"
                onClick={() => setSelectedView('overview')}
                className={`w-full px-3 h-7 flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer ${
                  selectedView === 'overview'
                    ? 'bg-blue-600/10 dark:bg-sky-500/15 text-zinc-950 dark:text-white font-medium'
                    : 'text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200/50 dark:hover:bg-white/[0.05]'
                }`}
              >
                <span className="flex items-center gap-1.5 min-w-0">
                  <LayoutList className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400 shrink-0" />
                  <span className="truncate">Summary &amp; Checks</span>
                </span>
                {hasAnyResults && (
                  <span className="font-mono text-[11px] tabular-nums text-zinc-500 dark:text-zinc-400">
                    {filteredFindings.length}
                  </span>
                )}
              </button>

              <div className="my-1 border-t border-zinc-200/60 dark:border-white/[0.05]" />

              {files.length === 0 ? (
                <div className="px-3 py-4 text-xs text-zinc-500 dark:text-zinc-400">
                  No files in workspace.
                </div>
              ) : (
                <div>{renderTreeNodes(treeNodes)}</div>
              )}
            </div>
          </aside>

          {/* Right Inspector Pane */}
          <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
            {/* Category Filter Toolbar when results exist */}
            {hasAnyResults && (
              <div className="px-5 py-2 border-b border-zinc-200/70 dark:border-white/[0.06] flex flex-wrap items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-4 text-xs">
                  {(
                    [
                      { id: 'all', label: `All ${counts.all}` },
                      { id: 'security', label: `Security ${counts.security}` },
                      { id: 'error', label: `Errors ${counts.error}` },
                      { id: 'bug', label: `Bugs ${counts.bug}` },
                      { id: 'hygiene', label: `Hygiene ${counts.hygiene}` },
                    ] as const
                  ).map((tab) => {
                    const active = categoryFilter === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setCategoryFilter(tab.id)}
                        className={`py-1 text-xs border-b-2 transition-colors whitespace-nowrap cursor-pointer tabular-nums ${
                          active
                            ? 'border-blue-600 dark:border-sky-400 text-zinc-950 dark:text-white font-medium'
                            : 'border-transparent text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                        }`}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>

                {selectedView !== 'overview' && (
                  <button
                    type="button"
                    onClick={() => {
                      onJumpToFile(selectedView, selectedFileFindings[0]?.line || 1);
                      onClose();
                    }}
                    className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-sky-400 hover:underline whitespace-nowrap cursor-pointer"
                  >
                    <span>Open {selectedView.split('/').pop()}</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                )}
              </div>
            )}

            {/* Main Scrollable Content */}
            <div className="flex-1 overflow-y-auto px-5 sm:px-7 py-6">
              {phase === 'prescan' ? (
                <div className="h-full flex flex-col items-center justify-center text-center py-12 space-y-2.5">
                  <Loader2 className="w-5 h-5 text-blue-600 dark:text-sky-400 animate-spin" />
                  <div className="text-sm font-medium text-zinc-900 dark:text-white">
                    Scanning {textFilesCount} workspace files...
                  </div>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    Validating syntax, local links, exposed secrets, and unsafe scripts.
                  </p>
                </div>
              ) : !hasAnyResults ? (
                <div className="max-w-lg py-6 space-y-5">
                  <div className="space-y-2">
                    <h3 className="text-base font-semibold text-zinc-950 dark:text-white">
                      {files.length === 0
                        ? 'Add files to run a site audit'
                        : 'Test all website files & review with Gemini AI'}
                    </h3>
                    <p className="text-xs sm:text-[13px] text-zinc-600 dark:text-zinc-400 leading-relaxed">
                      {files.length === 0
                        ? 'Open or create files in the workspace first, then run the audit.'
                        : 'Select any file in the tree on the left or run a full scan across your workspace for syntax errors, broken asset links, exposed secrets, security risks, and bugs.'}
                    </p>
                  </div>

                  {files.length > 0 && (
                    <div className="border-t border-zinc-200/80 dark:border-white/[0.08] pt-4 space-y-2 text-xs text-zinc-600 dark:text-zinc-400">
                      <div>· Syntax checks across HTML, CSS, JavaScript, TypeScript, and JSON</div>
                      <div>· Broken local image/script/stylesheet asset detection</div>
                      <div>· Exposed `.env` secrets, API tokens, and unsafe DOM/script sinks</div>
                      <div>· Gemini AI plain-language summary and prioritized fix checklist</div>
                    </div>
                  )}

                  {files.length > 0 && (
                    <div>
                      <button
                        type="button"
                        onClick={() => void handleRunAudit(false)}
                        className="inline-flex items-center gap-2 h-9 px-4 text-xs font-medium text-white bg-blue-600 hover:bg-blue-500 rounded-md transition-colors cursor-pointer"
                      >
                        <span>Run Test</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              ) : selectedView === 'overview' ? (
                <div className="max-w-3xl space-y-7">
                  {/* Headline & Summary */}
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                      <span className="font-medium text-zinc-900 dark:text-zinc-200">
                        {report
                          ? `Reviewed by Gemini AI (${report.model})`
                          : 'Automated File Scan'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{activeFilesTested} files tested</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{allFindings.length} findings</span>
                    </div>

                    <h3 className="text-lg font-semibold text-zinc-950 dark:text-white leading-snug">
                      {report
                        ? report.headline
                        : allFindings.length === 0
                          ? `All ${activeFilesTested} files passed syntax, link, and secret checks.`
                          : `Found ${allFindings.length} issue(s) across ${
                              new Set(allFindings.map((f) => normalizePath(f.file))).size
                            } file(s).`}
                    </h3>

                    {report?.summary && (
                      <p className="text-[13px] text-zinc-600 dark:text-zinc-300 leading-relaxed">
                        {report.summary}
                      </p>
                    )}
                  </div>

                  {/* Clean Hairline Checks Table (no truncated mini-cards) */}
                  {activeChecks.length > 0 && (
                    <div className="border-t border-zinc-200/80 dark:border-white/[0.08] pt-5 space-y-3">
                      <h4 className="text-xs font-semibold text-zinc-900 dark:text-zinc-200">
                        Automated Checks
                      </h4>
                      <div className="divide-y divide-zinc-200/70 dark:divide-white/[0.06] border-y border-zinc-200/70 dark:border-white/[0.06]">
                        {activeChecks.map((chk, idx) => (
                          <div
                            key={`${chk.name}-${idx}`}
                            className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <span className="font-medium text-zinc-900 dark:text-zinc-100 w-52 shrink-0">
                                {chk.name}
                              </span>
                              <span className="text-zinc-500 dark:text-zinc-400">
                                {chk.detail}
                              </span>
                            </div>
                            <span className="shrink-0">
                              {chk.status === 'pass' ? (
                                <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  <span>Pass</span>
                                </span>
                              ) : chk.status === 'fail' ? (
                                <span className="inline-flex items-center gap-1 font-medium text-red-700 dark:text-red-400">
                                  <ShieldAlert className="w-3.5 h-3.5" />
                                  <span>Fail</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 font-medium text-amber-700 dark:text-amber-400">
                                  <AlertTriangle className="w-3.5 h-3.5" />
                                  <span>Warn</span>
                                </span>
                              )}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Priority Fixes */}
                  {report && report.priorityChecklist.length > 0 && (
                    <div className="space-y-2.5">
                      <h4 className="text-xs font-semibold text-zinc-900 dark:text-zinc-200">
                        Recommended Fix Order
                      </h4>
                      <ol className="space-y-1.5 text-[13px] text-zinc-600 dark:text-zinc-300 list-decimal list-inside">
                        {report.priorityChecklist.map((step, idx) => (
                          <li key={idx} className="leading-relaxed">
                            {step}
                          </li>
                        ))}
                      </ol>
                    </div>
                  )}

                  {/* Quick Jump List by File */}
                  {filteredFindings.length > 0 && (
                    <div className="space-y-3">
                      <h4 className="text-xs font-semibold text-zinc-900 dark:text-zinc-200">
                        Files with Findings ({findingsByFile.size})
                      </h4>
                      <div className="divide-y divide-zinc-200/70 dark:divide-white/[0.06] border-y border-zinc-200/70 dark:border-white/[0.06]">
                        {Array.from(findingsByFile.entries()).map(([filePath, list]) => (
                          <button
                            key={filePath}
                            type="button"
                            onClick={() => setSelectedView(filePath)}
                            className="w-full py-2.5 flex items-center justify-between gap-4 text-left hover:bg-zinc-50 dark:hover:bg-white/[0.02] transition-colors cursor-pointer"
                          >
                            <span className="font-mono text-xs text-zinc-900 dark:text-zinc-100 truncate">
                              {filePath}
                            </span>
                            <span className="flex items-center gap-3 text-xs shrink-0">
                              <span className="text-zinc-500 dark:text-zinc-400 tabular-nums">
                                {list.length} {list.length === 1 ? 'issue' : 'issues'}
                              </span>
                              <ChevronRight className="w-3.5 h-3.5 text-zinc-400" />
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                /* Selected File Findings View */
                <div className="max-w-3xl space-y-5">
                  <div className="space-y-1">
                    <div className="font-mono text-xs text-zinc-500 dark:text-zinc-400">
                      {selectedView}
                    </div>
                    <h3 className="text-base font-semibold text-zinc-950 dark:text-white">
                      {selectedFileFindings.length === 0
                        ? 'No issues found in this file'
                        : `${selectedFileFindings.length} ${
                            selectedFileFindings.length === 1 ? 'issue' : 'issues'
                          } flagged`}
                    </h3>
                  </div>

                  {selectedFileFindings.length === 0 ? (
                    <div className="py-6 border-t border-zinc-200/70 dark:border-white/[0.06] flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span>
                        No syntax errors, broken references, or security issues detected for this
                        filter.
                      </span>
                    </div>
                  ) : (
                    <div className="divide-y divide-zinc-200/80 dark:divide-white/[0.08] border-t border-zinc-200/80 dark:border-white/[0.08]">
                      {selectedFileFindings.map((finding) => (
                        <div key={finding.id} className="py-5 space-y-2.5">
                          <div className="flex items-start justify-between gap-4">
                            <div className="space-y-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-2 text-xs">
                                <span
                                  className={`font-semibold ${getSeverityTextColor(
                                    finding.severity,
                                  )}`}
                                >
                                  {formatSeverityLabel(finding.severity)}
                                </span>
                                <span className="text-zinc-300 dark:text-zinc-700">·</span>
                                <span className="text-zinc-600 dark:text-zinc-400">
                                  {formatCategoryLabel(finding.category)}
                                </span>
                                <span className="text-zinc-300 dark:text-zinc-700">·</span>
                                <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                                  line {finding.line}
                                </span>
                              </div>
                              <h4 className="text-sm font-semibold text-zinc-950 dark:text-white">
                                {finding.title}
                              </h4>
                            </div>

                            <button
                              type="button"
                              onClick={() => {
                                onJumpToFile(finding.file, finding.line);
                                onClose();
                              }}
                              className="text-xs font-medium text-blue-700 dark:text-sky-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              Go to line {finding.line}
                            </button>
                          </div>

                          <p className="text-xs sm:text-[13px] text-zinc-600 dark:text-zinc-300 leading-relaxed">
                            {finding.description}
                          </p>

                          <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                            <span className="font-medium text-zinc-700 dark:text-zinc-200">
                              Fix:{' '}
                            </span>
                            {finding.fixGuidance}
                          </p>

                          {finding.suggestedSnippet && (
                            <div className="mt-2 rounded-lg border border-zinc-200/90 dark:border-white/[0.08] bg-zinc-950 text-zinc-100 overflow-hidden">
                              <div className="px-3 py-1.5 border-b border-white/[0.08] flex items-center justify-between text-[11px] text-zinc-400">
                                <span>Example</span>
                                <button
                                  type="button"
                                  onClick={() => void handleCopySnippet(finding)}
                                  className="inline-flex items-center gap-1 text-zinc-300 hover:text-white cursor-pointer"
                                >
                                  {copiedId === finding.id ? (
                                    <>
                                      <Check className="w-3 h-3 text-emerald-400" />
                                      <span>Copied</span>
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="w-3 h-3" />
                                      <span>Copy</span>
                                    </>
                                  )}
                                </button>
                              </div>
                              <pre className="p-3 text-[11px] font-mono overflow-x-auto leading-relaxed">
                                <code>{finding.suggestedSnippet}</code>
                              </pre>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
