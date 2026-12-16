import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { DeployProvider, WorkspaceFile } from '../types';
import { NpmCatalogCategoryId } from '../utils/npmCatalog';

export type StudioCommandCategory =
  | 'Collaboration'
  | 'Files & Explorer'
  | 'Packages & Tools'
  | 'Git & Hosting'
  | 'View & Preview';

export interface StudioCommandDefinition {
  id: string;
  command: string;
  usage: string;
  description: string;
  category: StudioCommandCategory;
  aliases: string[];
  closesOnRun?: boolean;
}

export interface StudioCommandExecutionResult {
  ok: boolean;
  message: string;
  detailLines?: Array<{ text: string; filePath?: string }>;
  closeTerminal?: boolean;
}

export interface StudioCommandTerminalActions {
  openCollab: (tab: 'share' | 'join' | 'changes' | 'chat') => StudioCommandExecutionResult;
  toggleChat: () => StudioCommandExecutionResult;
  createFile: (path?: string) => StudioCommandExecutionResult;
  touchFiles: (paths: string[]) => StudioCommandExecutionResult;
  writeFile: (
    path: string,
    content: string,
    mode?: 'overwrite' | 'append',
  ) => StudioCommandExecutionResult;
  copyFile: (srcPath: string, destPath: string) => StudioCommandExecutionResult;
  createFolder: (path?: string) => StudioCommandExecutionResult;
  openFile: (query: string) => StudioCommandExecutionResult;
  deleteFile: (query: string) => StudioCommandExecutionResult;
  renameFile: (oldQuery: string, newPath: string) => StudioCommandExecutionResult;
  listFiles: () => StudioCommandExecutionResult;
  openTreeMap: () => StudioCommandExecutionResult;
  openBulkStructure: () => StudioCommandExecutionResult;
  triggerUploadFiles: () => StudioCommandExecutionResult;
  triggerUploadFolder: () => StudioCommandExecutionResult;
  exportZip: () => Promise<StudioCommandExecutionResult>;
  openNpm: (category?: NpmCatalogCategoryId, query?: string) => StudioCommandExecutionResult;
  installNpmPackage: (spec: string) => Promise<StudioCommandExecutionResult>;
  removeNpmPackage: (name: string) => StudioCommandExecutionResult;
  openAudit: () => StudioCommandExecutionResult;
  openCodeSwap: () => StudioCommandExecutionResult;
  openFindReplace: (inFiles: boolean, query?: string) => StudioCommandExecutionResult;
  openTasks: () => StudioCommandExecutionResult;
  addTask: (title: string) => Promise<StudioCommandExecutionResult>;
  saveProject: () => StudioCommandExecutionResult;
  openCheckpoints: () => StudioCommandExecutionResult;
  createCheckpoint: (label?: string) => StudioCommandExecutionResult;
  openShortcuts: () => StudioCommandExecutionResult;
  openLibrary: () => StudioCommandExecutionResult;
  openNewProject: () => StudioCommandExecutionResult;
  openGitHubTab: (tab: 'push' | 'pull' | 'diff') => StudioCommandExecutionResult;
  openGitHubImport: () => StudioCommandExecutionResult;
  openDeploy: (provider?: DeployProvider) => StudioCommandExecutionResult;
  openPublishSite: () => StudioCommandExecutionResult;
  setViewMode: (mode: 'preview' | 'code' | 'split') => StudioCommandExecutionResult;
  setViewport: (size: 'desktop' | 'tablet' | 'mobile') => StudioCommandExecutionResult;
  adjustZoom: (mode: 'in' | 'out' | 'reset' | number) => StudioCommandExecutionResult;
  reloadPreview: () => StudioCommandExecutionResult;
  toggleFullscreen: () => StudioCommandExecutionResult;
  openRuntimeConsole: () => StudioCommandExecutionResult;
  toggleLocalServer: () => Promise<StudioCommandExecutionResult>;
  toggleSidebar: () => StudioCommandExecutionResult;
  setDarkSurface: (surface: 'black' | 'default') => StudioCommandExecutionResult;
  setAccentColor: (hex: string) => StudioCommandExecutionResult;
}

interface StudioCommandTerminalProps {
  isOpen: boolean;
  onClose: () => void;
  siteTitle: string;
  files: WorkspaceFile[];
  customFolders: string[];
  isBlackSurface: boolean;
  actions: StudioCommandTerminalActions;
}

interface TerminalEntry {
  id: string;
  prompt?: string;
  command: string;
  ok: boolean;
  message: string;
  detailLines?: Array<{ text: string; filePath?: string }>;
}

const STUDIO_COMMAND_CATALOG: StudioCommandDefinition[] = [
  {
    id: 'collab',
    command: 'collab',
    usage: 'collab',
    description: 'Open Collaboration Room & invite link',
    category: 'Collaboration',
    aliases: ['collaboration', 'share', 'invite', 'team', 'room', 'live'],
    closesOnRun: true,
  },
  {
    id: 'join',
    command: 'join',
    usage: 'join',
    description: 'Join a shared room with a code',
    category: 'Collaboration',
    aliases: ['join room', 'enter code'],
    closesOnRun: true,
  },
  {
    id: 'chat',
    command: 'chat',
    usage: 'chat',
    description: 'Toggle live Team Chat drawer',
    category: 'Collaboration',
    aliases: ['team chat', 'messages'],
    closesOnRun: true,
  },
  {
    id: 'changes',
    command: 'changes',
    usage: 'changes',
    description: 'Review live collaborator file diffs',
    category: 'Collaboration',
    aliases: ['live changes', 'collab diff'],
    closesOnRun: true,
  },
  {
    id: 'touch',
    command: 'touch',
    usage: 'touch <file...>',
    description: 'Create one or more files (e.g. touch index.html style.css)',
    category: 'Files & Explorer',
    aliases: ['file add', 'add file', 'new file', 'create file', 'mkfile'],
  },
  {
    id: 'mkdir',
    command: 'mkdir',
    usage: 'mkdir [-p] <dir...>',
    description: 'Create one or more directories (e.g. mkdir -p src/utils)',
    category: 'Files & Explorer',
    aliases: ['folder add', 'add folder', 'new folder', 'create folder'],
  },
  {
    id: 'cd',
    command: 'cd',
    usage: 'cd [dir|..|~]',
    description: 'Change current working directory in shell',
    category: 'Files & Explorer',
    aliases: ['chdir'],
  },
  {
    id: 'pwd',
    command: 'pwd',
    usage: 'pwd',
    description: 'Print current working directory path',
    category: 'Files & Explorer',
    aliases: [],
  },
  {
    id: 'ls',
    command: 'ls',
    usage: 'ls [dir]',
    description: 'List files and folders in current or target directory',
    category: 'Files & Explorer',
    aliases: ['files', 'list', 'dir', 'll', 'la'],
  },
  {
    id: 'tree',
    command: 'tree',
    usage: 'tree [dir]',
    description: 'Print folder and file tree structure',
    category: 'Files & Explorer',
    aliases: [],
  },
  {
    id: 'cat',
    command: 'cat',
    usage: 'cat <file>',
    description: 'Print file contents in terminal',
    category: 'Files & Explorer',
    aliases: ['head', 'less', 'type'],
  },
  {
    id: 'echo',
    command: 'echo',
    usage: 'echo "text" > <file>',
    description: 'Write or append (>>) text directly to a file',
    category: 'Files & Explorer',
    aliases: ['write'],
  },
  {
    id: 'open',
    command: 'open',
    usage: 'open <filename>',
    description: 'Open a file in the code editor',
    category: 'Files & Explorer',
    aliases: ['edit', 'view', 'goto', 'nano', 'vi', 'vim', 'code'],
    closesOnRun: true,
  },
  {
    id: 'cp',
    command: 'cp',
    usage: 'cp <src> <dest>',
    description: 'Copy a file to a new path',
    category: 'Files & Explorer',
    aliases: ['copy'],
  },
  {
    id: 'rm',
    command: 'rm',
    usage: 'rm [-f] <file...>',
    description: 'Delete one or more files from the workspace',
    category: 'Files & Explorer',
    aliases: ['delete', 'remove', 'file delete', 'unlink'],
  },
  {
    id: 'rename',
    command: 'mv',
    usage: 'mv <old> <new>',
    description: 'Move or rename a workspace file',
    category: 'Files & Explorer',
    aliases: ['rename', 'move'],
  },
  {
    id: 'treemap',
    command: 'treemap',
    usage: 'treemap',
    description: 'Open visual project Tree Map',
    category: 'Files & Explorer',
    aliases: ['tree', 'map'],
    closesOnRun: true,
  },
  {
    id: 'structure',
    command: 'structure',
    usage: 'structure',
    description: 'Paste multi-file folder tree structure',
    category: 'Files & Explorer',
    aliases: ['bulk', 'paste structure'],
    closesOnRun: true,
  },
  {
    id: 'upload',
    command: 'upload',
    usage: 'upload [folder]',
    description: 'Upload files or folder from your computer',
    category: 'Files & Explorer',
    aliases: ['upload files', 'upload folder', 'import files'],
    closesOnRun: true,
  },
  {
    id: 'export',
    command: 'export',
    usage: 'export',
    description: 'Download workspace archive (.zip)',
    category: 'Files & Explorer',
    aliases: ['download', 'zip'],
  },
  {
    id: 'packages',
    command: 'packages',
    usage: 'packages [query]',
    description: 'Open Libraries & NPM Packages browser',
    category: 'Packages & Tools',
    aliases: ['npm', 'library', 'libraries', 'libs', 'deps'],
    closesOnRun: true,
  },
  {
    id: 'camera',
    command: 'camera',
    usage: 'camera',
    description: 'Browse Camera & Vision web libraries',
    category: 'Packages & Tools',
    aliases: ['webcam', 'vision', 'qr', 'mediapipe'],
    closesOnRun: true,
  },
  {
    id: 'install',
    command: 'install',
    usage: 'install <package>',
    description: 'Add an npm package directly to package.json',
    category: 'Packages & Tools',
    aliases: ['npm install', 'add pkg', 'pkg add'],
  },
  {
    id: 'uninstall',
    command: 'uninstall',
    usage: 'uninstall <package>',
    description: 'Remove an npm package from package.json',
    category: 'Packages & Tools',
    aliases: ['remove pkg', 'npm remove'],
  },
  {
    id: 'audit',
    command: 'audit',
    usage: 'audit',
    description: 'Run security, bug, and code audit',
    category: 'Packages & Tools',
    aliases: ['security', 'bugs', 'scan'],
    closesOnRun: true,
  },
  {
    id: 'swap',
    command: 'swap',
    usage: 'swap',
    description: 'Open Quick Code Swap across files',
    category: 'Packages & Tools',
    aliases: ['code swap', 'replace'],
    closesOnRun: true,
  },
  {
    id: 'find',
    command: 'find',
    usage: 'find [text]',
    description: 'Search text across workspace files',
    category: 'Packages & Tools',
    aliases: ['search', 'grep'],
    closesOnRun: true,
  },
  {
    id: 'tasks',
    command: 'tasks',
    usage: 'tasks',
    description: 'Open workspace Tasks checklist',
    category: 'Packages & Tools',
    aliases: ['todo', 'todos', 'checklist'],
    closesOnRun: true,
  },
  {
    id: 'task-add',
    command: 'task add',
    usage: 'task add <title>',
    description: 'Add a task item directly to the checklist',
    category: 'Packages & Tools',
    aliases: ['todo add', 'add task', 'add todo'],
  },
  {
    id: 'save',
    command: 'save',
    usage: 'save',
    description: 'Save project or sync cloud room',
    category: 'Packages & Tools',
    aliases: ['sync'],
  },
  {
    id: 'checkpoints',
    command: 'checkpoints',
    usage: 'checkpoints',
    description: 'Open Workspace Checkpoints history',
    category: 'Packages & Tools',
    aliases: ['snapshots', 'history', 'restore'],
    closesOnRun: true,
  },
  {
    id: 'checkpoint',
    command: 'checkpoint',
    usage: 'checkpoint [label]',
    description: 'Save a quick named checkpoint now',
    category: 'Packages & Tools',
    aliases: ['snapshot'],
  },
  {
    id: 'shortcuts',
    command: 'shortcuts',
    usage: 'shortcuts',
    description: 'View all keyboard shortcuts',
    category: 'Packages & Tools',
    aliases: ['keys', 'hotkeys'],
    closesOnRun: true,
  },
  {
    id: 'push',
    command: 'push',
    usage: 'push',
    description: 'Open GitHub Push workflow',
    category: 'Git & Hosting',
    aliases: ['git', 'github', 'commit'],
    closesOnRun: true,
  },
  {
    id: 'pull',
    command: 'pull',
    usage: 'pull',
    description: 'Pull remote GitHub commits cleanly',
    category: 'Git & Hosting',
    aliases: ['git pull', 'fetch'],
    closesOnRun: true,
  },
  {
    id: 'branch',
    command: 'branch',
    usage: 'branch',
    description: 'Switch or create GitHub branches',
    category: 'Git & Hosting',
    aliases: ['branches', 'git branch'],
    closesOnRun: true,
  },
  {
    id: 'diff',
    command: 'diff',
    usage: 'diff',
    description: 'Open Pre-Push side-by-side diff viewer',
    category: 'Git & Hosting',
    aliases: ['git diff', 'pre-push'],
    closesOnRun: true,
  },
  {
    id: 'import',
    command: 'import',
    usage: 'import',
    description: 'Import an existing repository from GitHub',
    category: 'Git & Hosting',
    aliases: ['import github', 'clone'],
    closesOnRun: true,
  },
  {
    id: 'deploy',
    command: 'deploy',
    usage: 'deploy [netlify|vercel|cloudflare|firebase]',
    description: 'Deploy project to hosting provider',
    category: 'Git & Hosting',
    aliases: ['hosting', 'netlify', 'vercel', 'cloudflare', 'firebase', 'hostinger'],
    closesOnRun: true,
  },
  {
    id: 'publish',
    command: 'publish',
    usage: 'publish',
    description: 'Publish project to the community gallery',
    category: 'Git & Hosting',
    aliases: ['publish site'],
    closesOnRun: true,
  },
  {
    id: 'preview',
    command: 'preview',
    usage: 'preview',
    description: 'Switch workspace to Live Preview view',
    category: 'View & Preview',
    aliases: [],
    closesOnRun: true,
  },
  {
    id: 'code',
    command: 'code',
    usage: 'code',
    description: 'Switch workspace to Code Editor view',
    category: 'View & Preview',
    aliases: ['editor'],
    closesOnRun: true,
  },
  {
    id: 'split',
    command: 'split',
    usage: 'split',
    description: 'Switch workspace to Split Code + Preview view',
    category: 'View & Preview',
    aliases: [],
    closesOnRun: true,
  },
  {
    id: 'zoom',
    command: 'zoom',
    usage: 'zoom <in|out|reset|25..200>',
    description: 'Adjust Live Preview zoom percentage',
    category: 'View & Preview',
    aliases: ['zoom in', 'zoom out', 'zoom reset'],
  },
  {
    id: 'viewport',
    command: 'viewport',
    usage: 'viewport <desktop|tablet|mobile>',
    description: 'Switch Live Preview viewport dimensions',
    category: 'View & Preview',
    aliases: ['mobile', 'tablet', 'desktop'],
    closesOnRun: true,
  },
  {
    id: 'reload',
    command: 'reload',
    usage: 'reload',
    description: 'Reload Live Preview frame',
    category: 'View & Preview',
    aliases: ['refresh'],
  },
  {
    id: 'fullscreen',
    command: 'fullscreen',
    usage: 'fullscreen',
    description: 'Toggle Live Preview fullscreen mode',
    category: 'View & Preview',
    aliases: ['expand'],
    closesOnRun: true,
  },
  {
    id: 'console',
    command: 'console',
    usage: 'console',
    description: 'Open Runtime & Output Console panel',
    category: 'View & Preview',
    aliases: ['runtime', 'terminal', 'output'],
    closesOnRun: true,
  },
  {
    id: 'server',
    command: 'server',
    usage: 'server',
    description: 'Toggle Local Node.js preview server',
    category: 'View & Preview',
    aliases: ['local server'],
  },
  {
    id: 'sidebar',
    command: 'sidebar',
    usage: 'sidebar',
    description: 'Show or hide the Files Explorer panel',
    category: 'View & Preview',
    aliases: ['explorer'],
  },
  {
    id: 'surface',
    command: 'surface',
    usage: 'surface <black|slate>',
    description: 'Switch workspace dark surface contrast',
    category: 'View & Preview',
    aliases: ['black', 'slate'],
  },
  {
    id: 'projects',
    command: 'projects',
    usage: 'projects',
    description: 'Open saved projects library drawer',
    category: 'View & Preview',
    aliases: ['library', 'home'],
    closesOnRun: true,
  },
  {
    id: 'new-project',
    command: 'new project',
    usage: 'new project',
    description: 'Start a fresh project in workspace',
    category: 'View & Preview',
    aliases: ['create project'],
    closesOnRun: true,
  },
  {
    id: 'help',
    command: 'help',
    usage: 'help',
    description: 'Print all available commands',
    category: 'View & Preview',
    aliases: ['commands', '?'],
  },
  {
    id: 'clear',
    command: 'clear',
    usage: 'clear',
    description: 'Clear terminal history output',
    category: 'View & Preview',
    aliases: ['cls'],
  },
];

const CATEGORIES_ORDER: StudioCommandCategory[] = [
  'Collaboration',
  'Files & Explorer',
  'Packages & Tools',
  'Git & Hosting',
  'View & Preview',
];

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[n];
}

function normalizeText(input: string): string {
  return input.trim().toLowerCase().replace(/\s+/g, ' ');
}

function scoreCommandMatch(rawInput: string, def: StudioCommandDefinition): number {
  const q = normalizeText(rawInput);
  if (!q) return 0;

  const head = q.split(' ')[0];
  const twoWord = q.split(' ').slice(0, 2).join(' ');
  const terms = [def.command, ...def.aliases];

  let best = 0;

  for (const term of terms) {
    if (q === term || twoWord === term || head === term) {
      return 100;
    }
    if (term.startsWith(q) || term.startsWith(twoWord) || term.startsWith(head)) {
      best = Math.max(best, 84);
      continue;
    }
    if (term.includes(q) || q.includes(term)) {
      best = Math.max(best, 70);
      continue;
    }
    if (def.description.toLowerCase().includes(q)) {
      best = Math.max(best, 52);
    }

    const token = q.length >= 4 && !q.includes(' ') ? q : head;
    if (token.length >= 3 && term.length >= 3) {
      const dist = levenshtein(token, term);
      const maxAllowed = token.length >= 7 ? 3 : token.length >= 5 ? 2 : 1;
      if (dist <= maxAllowed) {
        best = Math.max(best, 88 - dist * 10);
      } else {
        const prefixSlice = term.slice(0, Math.min(term.length, token.length));
        const prefixDist = levenshtein(token, prefixSlice);
        if (prefixDist <= 2 && token.length >= 4) {
          best = Math.max(best, 72 - prefixDist * 8);
        }
      }
    }
  }

  return best;
}

function splitShellArgs(input: string): string[] {
  const args: string[] = [];
  let current = '';
  let quote: '"' | "'" | null = null;
  let escaping = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (escaping) {
      current += ch;
      escaping = false;
      continue;
    }
    if (ch === '\\' && quote !== "'") {
      escaping = true;
      continue;
    }
    if (quote) {
      if (ch === quote) {
        quote = null;
      } else {
        current += ch;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (/\s/.test(ch)) {
      if (current.length > 0) {
        args.push(current);
        current = '';
      }
      continue;
    }
    current += ch;
  }
  if (current.length > 0) {
    args.push(current);
  }
  return args;
}

function expandBraces(token: string): string[] {
  const match = token.match(/\{([^{}]+)\}/);
  if (!match || match.index === undefined) return [token];
  const prefix = token.slice(0, match.index);
  const suffix = token.slice(match.index + match[0].length);
  const parts = match[1]
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return [token];
  const out: string[] = [];
  for (const part of parts) {
    for (const expanded of expandBraces(`${prefix}${part}${suffix}`)) {
      out.push(expanded);
    }
  }
  return out;
}

function expandPathArgs(tokens: string[]): string[] {
  const out: string[] = [];
  for (const tok of tokens) {
    if (!tok || tok.startsWith('-')) continue;
    for (const expanded of expandBraces(tok)) {
      const clean = expanded.trim();
      if (clean) out.push(clean);
    }
  }
  return out;
}

function resolveShellPath(rawTarget: string, currentCwd: string): string {
  const trimmed = rawTarget.trim().replace(/\\/g, '/');
  if (!trimmed || trimmed === '~' || trimmed === '/') return '';

  const isRootRelative =
    trimmed.startsWith('~/') || trimmed.startsWith('/');
  const cleanedRaw = trimmed
    .replace(/^~\//, '')
    .replace(/^\/+/, '');

  const baseSegments = isRootRelative
    ? []
    : currentCwd.split('/').filter(Boolean);

  for (const seg of cleanedRaw.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') {
      baseSegments.pop();
    } else {
      baseSegments.push(seg);
    }
  }

  return baseSegments.join('/');
}

export const StudioCommandTerminal: React.FC<StudioCommandTerminalProps> = ({
  isOpen,
  onClose,
  siteTitle,
  files,
  customFolders,
  isBlackSurface,
  actions,
}) => {
  const [input, setInput] = useState('');
  const [cwd, setCwd] = useState('');
  const [entries, setEntries] = useState<TerminalEntry[]>([]);
  const [history, setHistory] = useState<string[]>([]);
  const [historyCursor, setHistoryCursor] = useState<number>(-1);
  const [activeSuggestionIdx, setActiveSuggestionIdx] = useState<number>(0);
  const [running, setRunning] = useState(false);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const projectSlug = useMemo(() => {
    const base = siteTitle
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    return base || 'workspace';
  }, [siteTitle]);

  const suggestions = useMemo(() => {
    const clean = normalizeText(input);
    if (!clean) return [];
    const scored = STUDIO_COMMAND_CATALOG.map((def) => ({
      def,
      score: scoreCommandMatch(clean, def),
    }))
      .filter((item) => item.score >= 52)
      .sort((a, b) => b.score - a.score || a.def.command.length - b.def.command.length);
    return scored.slice(0, 5).map((s) => s.def);
  }, [input]);

  // Inline fish/zsh-style ghost suffix when input is a prefix of the top command
  const inlineGhostCompletion = useMemo(() => {
    if (!input || input.endsWith(' ')) return '';
    const lower = input.toLowerCase();
    const top = suggestions[activeSuggestionIdx] || suggestions[0];
    if (!top) return '';
    if (top.command.startsWith(lower) && top.command.length > lower.length) {
      return top.command.slice(lower.length);
    }
    return '';
  }, [input, suggestions, activeSuggestionIdx]);

  useEffect(() => {
    setActiveSuggestionIdx(0);
  }, [input]);

  useEffect(() => {
    if (!isOpen) return;
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 20);
    return () => window.clearTimeout(timer);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const el = scrollRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [entries, suggestions.length, isOpen]);

  const knownDirectories = useMemo(() => {
    const dirs = new Set<string>();
    for (const folder of customFolders) {
      const clean = folder.replace(/^\/+|\/+$/g, '');
      if (!clean) continue;
      const parts = clean.split('/').filter(Boolean);
      let acc = '';
      for (const p of parts) {
        acc = acc ? `${acc}/${p}` : p;
        dirs.add(acc);
      }
    }
    for (const f of files) {
      const parts = f.path.split('/').filter(Boolean);
      let acc = '';
      for (let i = 0; i < parts.length - 1; i++) {
        acc = acc ? `${acc}/${parts[i]}` : parts[i];
        dirs.add(acc);
      }
    }
    return dirs;
  }, [files, customFolders]);

  const currentPromptLabel = cwd ? `~/${projectSlug}/${cwd} $` : `~/${projectSlug} $`;

  const appendEntry = (command: string, result: StudioCommandExecutionResult) => {
    setEntries((prev) => [
      ...prev,
      {
        id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        prompt: currentPromptLabel,
        command,
        ok: result.ok,
        message: result.message,
        detailLines: result.detailLines,
      },
    ]);
  };

  const executeRawCommand = async (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed || running) return;

    setHistory((prev) => (prev[prev.length - 1] === trimmed ? prev : [...prev, trimmed]));
    setHistoryCursor(-1);
    setInput('');

    const clean = normalizeText(trimmed);

    if (clean === 'clear' || clean === 'cls') {
      setEntries([]);
      return;
    }

    if (clean === 'exit' || clean === 'quit' || clean === 'q') {
      onClose();
      return;
    }

    if (clean === 'help' || clean === '?' || clean === 'commands') {
      const detailLines = CATEGORIES_ORDER.flatMap((cat, idx) => {
        const items = STUDIO_COMMAND_CATALOG.filter((c) => c.category === cat);
        const block = [
          { text: `${cat}:` },
          ...items.map((item) => ({
            text: `  ${item.usage.padEnd(26, ' ')} ${item.description}`,
          })),
        ];
        return idx < CATEGORIES_ORDER.length - 1 ? [...block, { text: '' }] : block;
      });
      appendEntry(trimmed, {
        ok: true,
        message: `${STUDIO_COMMAND_CATALOG.length} commands available (type any feature or natural phrase)`,
        detailLines,
      });
      return;
    }

    const tokens = splitShellArgs(trimmed);
    const first = tokens[0]?.toLowerCase() || '';
    const second = tokens[1]?.toLowerCase() || '';
    const twoWord = `${first} ${second}`.trim();
    const restAfterFirst = trimmed.slice(tokens[0].length).trim();
    const restAfterSecond =
      tokens.length >= 2 ? trimmed.slice(trimmed.indexOf(tokens[1]) + tokens[1].length).trim() : '';

    const runResult = (res: StudioCommandExecutionResult) => {
      appendEntry(trimmed, res);
      if (res.closeTerminal) {
        onClose();
      }
    };

    // Shell redirection: echo "hello" > index.html or echo "line" >> notes.txt
    if (first === 'echo' || first === 'printf') {
      const redirectMatch = trimmed.match(/^(?:echo|printf)\s+([\s\S]*?)\s*(>>?)\s+([^\s]+)\s*$/i);
      if (redirectMatch) {
        let rawText = redirectMatch[1].trim();
        if (
          (rawText.startsWith('"') && rawText.endsWith('"')) ||
          (rawText.startsWith("'") && rawText.endsWith("'"))
        ) {
          rawText = rawText.slice(1, -1);
        }
        rawText = rawText.replace(/\\n/g, '\n').replace(/\\t/g, '\t');
        const mode: 'overwrite' | 'append' = redirectMatch[2] === '>>' ? 'append' : 'overwrite';
        const targetPath = resolveShellPath(redirectMatch[3], cwd);
        if (!targetPath) {
          runResult({ ok: false, message: 'Specify a valid destination file path.' });
          return;
        }
        runResult(actions.writeFile(targetPath, rawText, mode));
        return;
      }
      let printable = restAfterFirst;
      if (
        (printable.startsWith('"') && printable.endsWith('"')) ||
        (printable.startsWith("'") && printable.endsWith("'"))
      ) {
        printable = printable.slice(1, -1);
      }
      runResult({ ok: true, message: printable || '' });
      return;
    }

    if (first === 'write' && tokens.length >= 2) {
      const targetPath = resolveShellPath(tokens[1], cwd);
      const bodyStart = trimmed.indexOf(tokens[1]) + tokens[1].length;
      let content = trimmed.slice(bodyStart).trim();
      if (
        (content.startsWith('"') && content.endsWith('"')) ||
        (content.startsWith("'") && content.endsWith("'"))
      ) {
        content = content.slice(1, -1);
      }
      content = content.replace(/\\n/g, '\n').replace(/\\t/g, '\t');
      runResult(actions.writeFile(targetPath, content, 'overwrite'));
      return;
    }

    // pwd
    if (clean === 'pwd') {
      runResult({
        ok: true,
        message: cwd ? `/${projectSlug}/${cwd}` : `/${projectSlug}`,
      });
      return;
    }

    // cd [dir]
    if (first === 'cd') {
      const targetArg = tokens[1] || '~';
      if (targetArg === '~' || targetArg === '/') {
        setCwd('');
        runResult({ ok: true, message: `~/${projectSlug}` });
        return;
      }
      const nextDir = resolveShellPath(targetArg, cwd);
      if (!nextDir) {
        setCwd('');
        runResult({ ok: true, message: `~/${projectSlug}` });
        return;
      }
      const matchedDir = Array.from(knownDirectories).find(
        (d) => d.toLowerCase() === nextDir.toLowerCase(),
      );
      if (!matchedDir) {
        runResult({ ok: false, message: `cd: no such directory: ${targetArg}` });
        return;
      }
      setCwd(matchedDir);
      runResult({ ok: true, message: `~/${projectSlug}/${matchedDir}` });
      return;
    }

    // touch <file...> or file add <file...>
    if (
      first === 'touch' ||
      first === 'mkfile' ||
      twoWord === 'file add' ||
      twoWord === 'add file' ||
      twoWord === 'new file' ||
      twoWord === 'create file' ||
      (levenshtein(first, 'file') <= 1 && second === 'add')
    ) {
      const rawArgs =
        first === 'touch' || first === 'mkfile' ? tokens.slice(1) : tokens.slice(2);
      const expandedArgs = expandPathArgs(rawArgs);
      if (expandedArgs.length === 0) {
        if (first === 'touch' || first === 'mkfile') {
          runResult({
            ok: false,
            message: 'usage: touch <file1> [file2 ...] (e.g. touch index.html src/app.js)',
          });
          return;
        }
        runResult(actions.createFile(undefined));
        return;
      }
      const resolvedPaths = expandedArgs
        .map((arg) => resolveShellPath(arg, cwd))
        .filter(Boolean);
      runResult(actions.touchFiles(resolvedPaths));
      return;
    }

    // mkdir [-p] <dir...> or folder add <dir...>
    if (
      first === 'mkdir' ||
      twoWord === 'folder add' ||
      twoWord === 'add folder' ||
      twoWord === 'new folder' ||
      twoWord === 'create folder'
    ) {
      const rawArgs = first === 'mkdir' ? tokens.slice(1) : tokens.slice(2);
      const expandedArgs = expandPathArgs(rawArgs);
      if (expandedArgs.length === 0) {
        if (first === 'mkdir') {
          runResult({ ok: false, message: 'usage: mkdir [-p] <dir1> [dir2 ...]' });
          return;
        }
        runResult(actions.createFolder(undefined));
        return;
      }
      const createdDirs: string[] = [];
      for (const arg of expandedArgs) {
        const target = resolveShellPath(arg, cwd);
        if (!target) continue;
        const res = actions.createFolder(target);
        if (!res.ok) {
          runResult(res);
          return;
        }
        createdDirs.push(`${target}/`);
      }
      runResult({
        ok: true,
        message:
          createdDirs.length === 1
            ? `Created directory ${createdDirs[0]}`
            : `Created ${createdDirs.length} directories`,
        detailLines: createdDirs.length > 1 ? createdDirs.map((d) => ({ text: `+ ${d}` })) : undefined,
      });
      return;
    }

    // cat / head <file>
    if (first === 'cat' || first === 'head' || first === 'less' || first === 'type') {
      const targetArg = tokens.slice(1).find((t) => !t.startsWith('-'));
      if (!targetArg) {
        runResult({ ok: false, message: `usage: ${first} <file>` });
        return;
      }
      const resolved = resolveShellPath(targetArg, cwd);
      const q = targetArg.toLowerCase();
      const match =
        files.find((f) => f.path.toLowerCase() === resolved.toLowerCase()) ||
        files.find((f) => f.path.toLowerCase() === q) ||
        files.find((f) => f.path.toLowerCase().split('/').pop() === q);

      if (!match) {
        runResult({ ok: false, message: `${first}: ${targetArg}: No such file` });
        return;
      }
      if (match.isBinary) {
        runResult({ ok: false, message: `${match.path}: binary file (click open ${match.path} to view)` });
        return;
      }
      const allLines = match.content.split(/\r?\n/);
      const maxLines = first === 'head' ? 20 : 120;
      const sliced = allLines.slice(0, maxLines);
      const detailLines = [
        ...sliced.map((line, idx) => ({
          text: `${String(idx + 1).padStart(3, ' ')} | ${line}`,
        })),
        ...(allLines.length > maxLines
          ? [{ text: `... (${allLines.length - maxLines} more lines — type "open ${match.path}")` }]
          : []),
      ];
      runResult({
        ok: true,
        message: `${match.path} (${allLines.length} lines · ${match.content.length} chars)`,
        detailLines,
      });
      return;
    }

    // cp <src> <dest>
    if (first === 'cp' || first === 'copy') {
      const pathArgs = expandPathArgs(tokens.slice(1));
      if (pathArgs.length < 2) {
        runResult({ ok: false, message: 'usage: cp <source> <destination>' });
        return;
      }
      const srcResolved = resolveShellPath(pathArgs[0], cwd);
      const destResolved = resolveShellPath(pathArgs[1], cwd);
      runResult(actions.copyFile(srcResolved || pathArgs[0], destResolved));
      return;
    }

    if (
      twoWord === 'file open' ||
      first === 'open' ||
      first === 'edit' ||
      first === 'goto' ||
      first === 'nano' ||
      first === 'vi' ||
      first === 'vim'
    ) {
      const targetPath = twoWord === 'file open' ? restAfterSecond : restAfterFirst;
      if (!targetPath) {
        runResult(actions.listFiles());
      } else {
        const resolved = resolveShellPath(targetPath, cwd);
        const exactInCwd = files.find((f) => f.path.toLowerCase() === resolved.toLowerCase());
        runResult(actions.openFile(exactInCwd ? exactInCwd.path : targetPath));
      }
      return;
    }

    if (
      twoWord === 'file delete' ||
      first === 'rm' ||
      first === 'delete' ||
      first === 'unlink' ||
      (first === 'remove' && second !== 'pkg' && second !== 'package')
    ) {
      const rawArgs = twoWord === 'file delete' ? tokens.slice(2) : tokens.slice(1);
      const pathArgs = expandPathArgs(rawArgs);
      if (pathArgs.length === 0) {
        runResult({ ok: false, message: 'usage: rm [-f] <file1> [file2 ...]' });
        return;
      }
      if (pathArgs.length === 1) {
        const resolved = resolveShellPath(pathArgs[0], cwd);
        const exactInCwd = files.find((f) => f.path.toLowerCase() === resolved.toLowerCase());
        runResult(actions.deleteFile(exactInCwd ? exactInCwd.path : pathArgs[0]));
        return;
      }
      const deleted: string[] = [];
      for (const arg of pathArgs) {
        const resolved = resolveShellPath(arg, cwd);
        const exactInCwd = files.find((f) => f.path.toLowerCase() === resolved.toLowerCase());
        const res = actions.deleteFile(exactInCwd ? exactInCwd.path : arg);
        if (!res.ok) {
          runResult(res);
          return;
        }
        deleted.push(res.message);
      }
      runResult({
        ok: true,
        message: `Removed ${deleted.length} files`,
        detailLines: deleted.map((d) => ({ text: d })),
      });
      return;
    }

    if (first === 'rename' || first === 'mv' || first === 'move') {
      const pathArgs = expandPathArgs(tokens.slice(1));
      if (pathArgs.length < 2) {
        runResult({ ok: false, message: 'usage: mv <old-path> <new-path>' });
        return;
      }
      const oldResolved = resolveShellPath(pathArgs[0], cwd);
      const exactOld = files.find((f) => f.path.toLowerCase() === oldResolved.toLowerCase());
      const nextResolved = resolveShellPath(pathArgs[1], cwd);
      runResult(actions.renameFile(exactOld ? exactOld.path : pathArgs[0], nextResolved || pathArgs[1]));
      return;
    }

    // tree [dir]
    if (first === 'tree') {
      const targetArg = tokens.slice(1).find((t) => !t.startsWith('-'));
      const baseDir = targetArg ? resolveShellPath(targetArg, cwd) : cwd;
      const prefix = baseDir ? `${baseDir}/` : '';
      const scopedFiles = files
        .filter((f) => !prefix || f.path.toLowerCase().startsWith(prefix.toLowerCase()))
        .sort((a, b) => a.path.localeCompare(b.path));
      const scopedDirs = Array.from(knownDirectories)
        .filter((d) => !prefix || d.toLowerCase().startsWith(prefix.toLowerCase()))
        .sort((a, b) => a.localeCompare(b));

      if (scopedFiles.length === 0 && scopedDirs.length === 0) {
        runResult({ ok: false, message: baseDir ? `tree: ${baseDir}: directory empty or missing` : 'Workspace has no files yet.' });
        return;
      }
      const detailLines = [
        ...scopedDirs.slice(0, 40).map((d) => ({ text: `${d}/` })),
        ...scopedFiles.slice(0, 80).map((f) => ({
          text: `${f.path} (${f.isBinary ? 'bin' : `${f.content.length} B`})`,
          filePath: f.path,
        })),
      ];
      runResult({
        ok: true,
        message: `${scopedDirs.length} directories, ${scopedFiles.length} files`,
        detailLines,
      });
      return;
    }

    // ls [-la] [dir]
    if (
      first === 'ls' ||
      first === 'll' ||
      first === 'la' ||
      clean === 'files' ||
      clean === 'list' ||
      clean === 'dir'
    ) {
      const targetArg =
        first === 'ls' || first === 'll' || first === 'la'
          ? tokens.slice(1).find((t) => !t.startsWith('-'))
          : undefined;
      if (!targetArg && !cwd) {
        runResult(actions.listFiles());
        return;
      }
      const scopeDir = targetArg ? resolveShellPath(targetArg, cwd) : cwd;
      const prefix = scopeDir ? `${scopeDir}/` : '';
      const childDirs = new Set<string>();
      const childFiles: WorkspaceFile[] = [];

      for (const d of knownDirectories) {
        if (prefix && !d.toLowerCase().startsWith(prefix.toLowerCase())) continue;
        const rel = prefix ? d.slice(prefix.length) : d;
        const top = rel.split('/')[0];
        if (top) childDirs.add(top);
      }
      for (const f of files) {
        if (prefix && !f.path.toLowerCase().startsWith(prefix.toLowerCase())) continue;
        const rel = prefix ? f.path.slice(prefix.length) : f.path;
        if (!rel.includes('/')) {
          childFiles.push(f);
        } else {
          childDirs.add(rel.split('/')[0]);
        }
      }
      if (childDirs.size === 0 && childFiles.length === 0) {
        runResult({ ok: false, message: `ls: cannot access '${targetArg || scopeDir}': No such directory or empty` });
        return;
      }
      const detailLines: Array<{ text: string; filePath?: string }> = [
        ...Array.from(childDirs)
          .sort((a, b) => a.localeCompare(b))
          .map((d) => ({ text: `${d}/` })),
        ...childFiles
          .sort((a, b) => a.path.localeCompare(b.path))
          .map((f) => ({
            text: `${prefix ? f.path.slice(prefix.length) : f.path} (${f.isBinary ? 'binary' : `${f.content.length} chars`})`,
            filePath: f.path,
          })),
      ];
      runResult({
        ok: true,
        message: `${scopeDir ? `~/${projectSlug}/${scopeDir}` : `~/${projectSlug}`} — ${childDirs.size} dirs, ${childFiles.length} files`,
        detailLines,
      });
      return;
    }

    if (
      twoWord === 'npm install' ||
      twoWord === 'npm add' ||
      twoWord === 'add pkg' ||
      twoWord === 'pkg add' ||
      first === 'install' ||
      first === 'i'
    ) {
      const pkgSpec =
        twoWord === 'npm install' ||
        twoWord === 'npm add' ||
        twoWord === 'add pkg' ||
        twoWord === 'pkg add'
          ? restAfterSecond
          : restAfterFirst;
      if (!pkgSpec) {
        runResult(actions.openNpm());
        return;
      }
      setRunning(true);
      try {
        const res = await actions.installNpmPackage(pkgSpec);
        runResult(res);
      } finally {
        setRunning(false);
      }
      return;
    }

    if (
      twoWord === 'npm remove' ||
      twoWord === 'npm uninstall' ||
      twoWord === 'remove pkg' ||
      first === 'uninstall'
    ) {
      const pkgName = first === 'uninstall' ? restAfterFirst : restAfterSecond;
      if (!pkgName) {
        runResult({ ok: false, message: 'usage: uninstall <package>' });
      } else {
        runResult(actions.removeNpmPackage(pkgName));
      }
      return;
    }

    if (
      twoWord === 'task add' ||
      twoWord === 'todo add' ||
      twoWord === 'add task' ||
      twoWord === 'add todo'
    ) {
      if (!restAfterSecond) {
        runResult(actions.openTasks());
        return;
      }
      setRunning(true);
      try {
        const res = await actions.addTask(restAfterSecond);
        runResult(res);
      } finally {
        setRunning(false);
      }
      return;
    }

    if (first === 'zoom' || first === 'zoomin' || first === 'zoomout') {
      const arg =
        first === 'zoomin' ? 'in' : first === 'zoomout' ? 'out' : second || 'reset';
      if (arg === 'in' || arg === '+') {
        runResult(actions.adjustZoom('in'));
        return;
      }
      if (arg === 'out' || arg === '-') {
        runResult(actions.adjustZoom('out'));
        return;
      }
      if (arg === 'reset' || arg === '100' || arg === '100%') {
        runResult(actions.adjustZoom('reset'));
        return;
      }
      const parsedPct = parseInt(arg.replace('%', ''), 10);
      if (Number.isFinite(parsedPct)) {
        runResult(actions.adjustZoom(parsedPct));
      } else {
        runResult({ ok: false, message: 'usage: zoom in | out | reset | <25..200>' });
      }
      return;
    }

    if (first === 'viewport' || first === 'desktop' || first === 'tablet' || first === 'mobile') {
      const target = first === 'viewport' ? second : first;
      if (target === 'desktop' || target === 'tablet' || target === 'mobile') {
        runResult(actions.setViewport(target));
      } else {
        runResult({ ok: false, message: 'usage: viewport desktop | tablet | mobile' });
      }
      return;
    }

    if (first === 'accent') {
      if (/^#?[0-9a-f]{6}$/i.test(second)) {
        const hex = second.startsWith('#') ? second : `#${second}`;
        runResult(actions.setAccentColor(hex));
      } else {
        runResult({ ok: false, message: 'usage: accent #2563eb' });
      }
      return;
    }

    if (first === 'surface' || first === 'black' || first === 'slate') {
      const mode = first === 'surface' ? second : first;
      if (mode === 'black' || mode === 'oled') {
        runResult(actions.setDarkSurface('black'));
      } else if (mode === 'slate' || mode === 'default') {
        runResult(actions.setDarkSurface('default'));
      } else {
        runResult({ ok: false, message: 'usage: surface black | slate' });
      }
      return;
    }

    if (first === 'find' || first === 'search' || first === 'grep') {
      const inFiles = clean.startsWith('find in') || first === 'grep';
      runResult(actions.openFindReplace(inFiles, restAfterFirst || undefined));
      return;
    }

    if (first === 'checkpoint' || first === 'snapshot') {
      if (restAfterFirst) {
        runResult(actions.createCheckpoint(restAfterFirst));
      } else {
        runResult(actions.openCheckpoints());
      }
      return;
    }

    if (
      first === 'packages' ||
      first === 'npm' ||
      first === 'libs' ||
      first === 'libraries' ||
      first === 'library'
    ) {
      if (first === 'library' && !restAfterFirst) {
        runResult(actions.openLibrary());
      } else {
        runResult(actions.openNpm(undefined, restAfterFirst || undefined));
      }
      return;
    }

    if (
      first === 'deploy' ||
      first === 'hosting' ||
      first === 'netlify' ||
      first === 'vercel' ||
      first === 'cloudflare' ||
      first === 'firebase' ||
      first === 'hostinger'
    ) {
      const candidate = first === 'deploy' || first === 'hosting' ? second : first;
      const validProvider: DeployProvider | undefined =
        candidate === 'netlify' ||
        candidate === 'vercel' ||
        candidate === 'cloudflare' ||
        candidate === 'firebase' ||
        candidate === 'hostinger'
          ? candidate
          : undefined;
      runResult(actions.openDeploy(validProvider));
      return;
    }

    if (first === 'upload') {
      if (second === 'folder' || second === 'dir') {
        runResult(actions.triggerUploadFolder());
      } else {
        runResult(actions.triggerUploadFiles());
      }
      return;
    }

    const ranked = STUDIO_COMMAND_CATALOG.map((def) => ({
      def,
      score: scoreCommandMatch(clean, def),
    }))
      .filter((r) => r.score >= 62)
      .sort((a, b) => b.score - a.score);

    const bestMatch = ranked[0]?.def;
    if (!bestMatch) {
      appendEntry(trimmed, {
        ok: false,
        message: `zsh: command not found: ${trimmed}. Type "help" to list commands.`,
      });
      return;
    }

    switch (bestMatch.id) {
      case 'collab':
        runResult(actions.openCollab('share'));
        return;
      case 'join':
        runResult(actions.openCollab('join'));
        return;
      case 'chat':
        runResult(actions.toggleChat());
        return;
      case 'changes':
        runResult(actions.openCollab('changes'));
        return;
      case 'touch':
        runResult(
          restAfterFirst
            ? actions.touchFiles(expandPathArgs(splitShellArgs(restAfterFirst)))
            : actions.createFile(undefined),
        );
        return;
      case 'mkdir':
        runResult(actions.createFolder(restAfterFirst || undefined));
        return;
      case 'cd':
      case 'pwd':
        runResult({ ok: true, message: cwd ? `~/${projectSlug}/${cwd}` : `~/${projectSlug}` });
        return;
      case 'cat':
        runResult({ ok: false, message: 'usage: cat <file>' });
        return;
      case 'echo':
        runResult({ ok: false, message: 'usage: echo "text" > <file>' });
        return;
      case 'cp':
        runResult({ ok: false, message: 'usage: cp <source> <destination>' });
        return;
      case 'tree':
      case 'ls':
        runResult(actions.listFiles());
        return;
      case 'open':
        runResult(restAfterFirst ? actions.openFile(restAfterFirst) : actions.listFiles());
        return;
      case 'treemap':
        runResult(actions.openTreeMap());
        return;
      case 'structure':
        runResult(actions.openBulkStructure());
        return;
      case 'upload':
        runResult(actions.triggerUploadFiles());
        return;
      case 'export': {
        setRunning(true);
        try {
          runResult(await actions.exportZip());
        } finally {
          setRunning(false);
        }
        return;
      }
      case 'packages':
        runResult(actions.openNpm());
        return;
      case 'camera':
        runResult(actions.openNpm('camera'));
        return;
      case 'audit':
        runResult(actions.openAudit());
        return;
      case 'swap':
        runResult(actions.openCodeSwap());
        return;
      case 'find':
        runResult(actions.openFindReplace(true));
        return;
      case 'tasks':
        runResult(actions.openTasks());
        return;
      case 'save':
        runResult(actions.saveProject());
        return;
      case 'checkpoints':
        runResult(actions.openCheckpoints());
        return;
      case 'shortcuts':
        runResult(actions.openShortcuts());
        return;
      case 'push':
        runResult(actions.openGitHubTab('push'));
        return;
      case 'pull':
        runResult(actions.openGitHubTab('pull'));
        return;
      case 'branch':
        runResult(actions.openGitHubTab('push'));
        return;
      case 'diff':
        runResult(actions.openGitHubTab('diff'));
        return;
      case 'import':
        runResult(actions.openGitHubImport());
        return;
      case 'deploy':
        runResult(actions.openDeploy());
        return;
      case 'publish':
        runResult(actions.openPublishSite());
        return;
      case 'preview':
        runResult(actions.setViewMode('preview'));
        return;
      case 'code':
        runResult(actions.setViewMode('code'));
        return;
      case 'split':
        runResult(actions.setViewMode('split'));
        return;
      case 'reload':
        runResult(actions.reloadPreview());
        return;
      case 'fullscreen':
        runResult(actions.toggleFullscreen());
        return;
      case 'console':
        runResult(actions.openRuntimeConsole());
        return;
      case 'server': {
        setRunning(true);
        try {
          runResult(await actions.toggleLocalServer());
        } finally {
          setRunning(false);
        }
        return;
      }
      case 'sidebar':
        runResult(actions.toggleSidebar());
        return;
      case 'projects':
        runResult(actions.openLibrary());
        return;
      case 'new-project':
        runResult(actions.openNewProject());
        return;
      default:
        appendEntry(trimmed, {
          ok: false,
          message: `zsh: command not found: ${trimmed}. Type "help" to list commands.`,
        });
    }
  };

  const applySuggestion = (def: StudioCommandDefinition, runImmediately: boolean) => {
    const needsArg =
      def.usage.includes('<') &&
      def.id !== 'zoom' &&
      def.id !== 'viewport' &&
      def.id !== 'surface';

    if (needsArg || !runImmediately) {
      setInput(`${def.command} `);
      inputRef.current?.focus();
      return;
    }
    void executeRawCommand(def.command);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onClose();
      return;
    }

    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'l') {
      e.preventDefault();
      setEntries([]);
      return;
    }

    if (e.key === 'Tab' && suggestions.length > 0) {
      e.preventDefault();
      const target = suggestions[activeSuggestionIdx] || suggestions[0];
      if (target) {
        const needsSpace = target.usage.includes('<') || target.usage.includes('[');
        setInput(needsSpace ? `${target.command} ` : target.command);
      }
      return;
    }

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (suggestions.length > 0 && !input.includes(' ') && historyCursor === -1 && input.length > 0) {
        setActiveSuggestionIdx((prev) => (prev > 0 ? prev - 1 : suggestions.length - 1));
        return;
      }
      if (history.length > 0) {
        const nextCursor =
          historyCursor === -1 ? history.length - 1 : Math.max(0, historyCursor - 1);
        setHistoryCursor(nextCursor);
        setInput(history[nextCursor] || '');
      }
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (suggestions.length > 0 && !input.includes(' ') && historyCursor === -1 && input.length > 0) {
        setActiveSuggestionIdx((prev) => (prev < suggestions.length - 1 ? prev + 1 : 0));
        return;
      }
      if (history.length > 0 && historyCursor !== -1) {
        const nextCursor = historyCursor + 1;
        if (nextCursor >= history.length) {
          setHistoryCursor(-1);
          setInput('');
        } else {
          setHistoryCursor(nextCursor);
          setInput(history[nextCursor] || '');
        }
      }
      return;
    }

    if (e.key === 'Enter') {
      e.preventDefault();
      if (input.trim()) {
        void executeRawCommand(input);
      }
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[76] flex items-center justify-center bg-black/65 backdrop-blur-[2px] p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Terminal"
    >
      <div
        onClick={(e) => {
          e.stopPropagation();
          inputRef.current?.focus();
        }}
        className={`w-full max-w-[780px] h-[480px] max-h-[82vh] rounded-xl border shadow-[0_24px_70px_-16px_rgba(0,0,0,0.85)] flex flex-col overflow-hidden animate-ui-pop font-mono ${
          isBlackSurface
            ? 'bg-[#fafafa] dark:bg-[#000000] border-zinc-200 dark:border-white/[0.12]'
            : 'bg-[#fafafa] dark:bg-[#0a0a0c] border-zinc-200 dark:border-white/[0.12]'
        }`}
      >
        {/* Minimal Real Terminal Title Bar */}
        <div
          className={`h-9 px-3.5 border-b flex items-center justify-between gap-3 shrink-0 select-none ${
            isBlackSurface
              ? 'border-zinc-200/80 dark:border-white/[0.08] bg-zinc-100/80 dark:bg-[#050507]'
              : 'border-zinc-200/80 dark:border-white/[0.08] bg-zinc-100/80 dark:bg-[#111114]'
          }`}
        >
          <span className="text-[11.5px] text-zinc-600 dark:text-zinc-400 truncate">
            lostatom
          </span>

          <div className="flex items-center gap-1 shrink-0">
            {entries.length > 0 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setEntries([]);
                  inputRef.current?.focus();
                }}
                title="Clear (Ctrl/Cmd + L)"
                className="h-6 px-2 text-[11px] text-zinc-500 hover:text-zinc-950 dark:text-zinc-500 dark:hover:text-zinc-200 transition-colors cursor-pointer"
              >
                clear
              </button>
            )}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                void executeRawCommand('help');
              }}
              className="h-6 px-2 text-[11px] text-zinc-500 hover:text-zinc-950 dark:text-zinc-500 dark:hover:text-zinc-200 transition-colors cursor-pointer"
            >
              help
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onClose();
              }}
              aria-label="Close Terminal"
              className="w-6 h-6 inline-flex items-center justify-center text-zinc-400 hover:text-zinc-950 dark:hover:text-white rounded transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" strokeWidth={1.75} />
            </button>
          </div>
        </div>

        {/* Real Terminal Scrollback Buffer */}
        <div
          ref={scrollRef}
          className="flex-1 overflow-y-auto px-4 py-3.5 text-[12.5px] leading-[1.6] cursor-text"
        >
          {/* Minimal 1-line login banner like a real shell */}
          <div className="text-zinc-500 dark:text-zinc-500 mb-3 select-none">
            <div>
              lostatom shell · {files.length} {files.length === 1 ? 'file' : 'files'} · try{' '}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setInput('touch ');
                  inputRef.current?.focus();
                }}
                className="text-zinc-700 dark:text-zinc-300 underline decoration-zinc-400/50 dark:decoration-zinc-600 underline-offset-2 hover:text-zinc-950 dark:hover:text-white cursor-pointer"
              >
                touch
              </button>
              , mkdir, cd, ls, cat, or type{' '}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  void executeRawCommand('help');
                }}
                className="text-zinc-700 dark:text-zinc-300 underline decoration-zinc-400/50 dark:decoration-zinc-600 underline-offset-2 hover:text-zinc-950 dark:hover:text-white cursor-pointer"
              >
                help
              </button>
            </div>
          </div>

          {/* Command Transcript */}
          {entries.map((entry) => (
            <div key={entry.id} className="mb-2.5">
              <div className="flex items-baseline gap-2">
                <span className="text-emerald-600 dark:text-emerald-400 select-none shrink-0">
                  {entry.prompt || currentPromptLabel}
                </span>
                <span className="text-zinc-950 dark:text-zinc-100 break-all">{entry.command}</span>
              </div>

              <div
                className={`mt-0.5 ${
                  entry.ok
                    ? 'text-zinc-600 dark:text-zinc-400'
                    : 'text-red-600 dark:text-red-400'
                }`}
              >
                {entry.message}
              </div>

              {entry.detailLines && entry.detailLines.length > 0 && (
                <div className="mt-1 space-y-0.5 text-[12px]">
                  {entry.detailLines.map((line, idx) =>
                    line.filePath ? (
                      <div key={`${entry.id}-line-${idx}`}>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            const res = actions.openFile(line.filePath!);
                            appendEntry(`open ${line.filePath}`, res);
                            if (res.closeTerminal) onClose();
                          }}
                          className="text-left text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white hover:underline underline-offset-2 cursor-pointer"
                        >
                          {line.text}
                        </button>
                      </div>
                    ) : (
                      <div
                        key={`${entry.id}-line-${idx}`}
                        className="text-zinc-500 dark:text-zinc-400 whitespace-pre overflow-x-auto min-h-[1em]"
                      >
                        {line.text}
                      </div>
                    ),
                  )}
                </div>
              )}
            </div>
          ))}

          {/* Active Prompt Inline Right Inside the Terminal Buffer */}
          <div className="flex items-baseline gap-2">
            <span className="text-emerald-600 dark:text-emerald-400 select-none shrink-0">
              {cwd ? `~/${projectSlug}/${cwd} $` : `~/${projectSlug} $`}
            </span>
            <div className="relative flex-1 min-w-0">
              {inlineGhostCompletion && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 flex items-baseline whitespace-pre overflow-hidden text-[12.5px]"
                >
                  <span className="invisible">{input}</span>
                  <span className="text-zinc-400 dark:text-zinc-600">{inlineGhostCompletion}</span>
                </div>
              )}
              <input
                ref={inputRef}
                type="text"
                value={input}
                disabled={running}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                aria-label="Terminal prompt"
                spellCheck={false}
                autoComplete="off"
                autoCapitalize="off"
                className="relative w-full bg-transparent text-[12.5px] text-zinc-950 dark:text-zinc-100 caret-emerald-600 dark:caret-emerald-400 focus:outline-none disabled:opacity-50"
              />
            </div>
          </div>

          {/* Quiet Inline Completions Underneath Prompt Only While Typing */}
          {suggestions.length > 0 && (
            <div className="mt-2 pt-1.5 border-t border-zinc-200/70 dark:border-white/[0.06] space-y-0.5 text-[11.5px]">
              {suggestions.map((item, idx) => {
                const isSelected = idx === activeSuggestionIdx;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onMouseEnter={() => setActiveSuggestionIdx(idx)}
                    onClick={(e) => {
                      e.stopPropagation();
                      applySuggestion(item, true);
                    }}
                    className={`w-full px-1.5 py-0.5 rounded flex items-baseline justify-between gap-4 text-left cursor-pointer ${
                      isSelected
                        ? 'bg-zinc-200/80 dark:bg-white/[0.08] text-zinc-950 dark:text-white'
                        : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                    }`}
                  >
                    <span className="whitespace-nowrap">{item.usage}</span>
                    <span className="text-zinc-400 dark:text-zinc-500 truncate">
                      {item.description}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
