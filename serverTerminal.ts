import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn, type ChildProcess } from 'child_process';

export interface WorkspaceSyncFileInput {
  path: string;
  content: string;
  isBinary?: boolean;
  dataUrl?: string;
}

export interface TerminalWorkspaceState {
  id: string;
  rootDir: string;
  cwd: string;
  lastSyncedFiles: Set<string>;
  lastSyncedFolders: Set<string>;
  updatedAt: number;
}

export interface TerminalSyncPayload {
  updatedFiles: Array<{ path: string; content: string; isBinary: false }>;
  deletedPaths: string[];
  folders: string[];
}

export interface TerminalActiveSession {
  id: string;
  tempDir: string;
  child: ChildProcess | null;
  closed: boolean;
  stdinClosed: boolean;
  idleTimer: ReturnType<typeof setTimeout> | null;
  maxTimer: ReturnType<typeof setTimeout> | null;
  killTimer: ReturnType<typeof setTimeout> | null;
  resetIdleTimer: () => void;
  stopProcess: (reason?: string) => void;
  cleanup: () => void;
}

const MAX_TERM_WORKSPACES = 16;
const TERM_WORKSPACE_TTL_MS = 2 * 60 * 60 * 1000;
const SKIP_SYNC_DIRS = new Set([
  'node_modules',
  '.git',
  '.npm',
  '.cache',
  '__pycache__',
  '.tmp',
  '.vite',
]);

const ALLOWED_BINARIES = new Set([
  'node',
  'npm',
  'npx',
  'bun',
  'bunx',
  'tsx',
  'tsc',
  'vite',
  'esbuild',
  'eslint',
  'prettier',
  'tailwindcss',
  'sass',
  'postcss',
  'vitest',
  'jest',
  'rolldown',
  'python3',
  'python',
  'pip',
  'pip3',
  'git',
  'gcc',
  'g++',
  'javac',
  'java',
  'grep',
  'find',
  'wc',
  'sort',
  'uniq',
  'which',
  'uname',
]);

const BUILTIN_COMMANDS = new Set([
  'help',
  'clear',
  'pwd',
  'cd',
  'ls',
  'll',
  'dir',
  'cat',
  'head',
  'tail',
  'echo',
  'mkdir',
  'touch',
  'rm',
  'mv',
  'cp',
  'env',
  'which',
]);

const terminalWorkspaces = new Map<string, TerminalWorkspaceState>();

function pruneTerminalWorkspaces(): void {
  const now = Date.now();
  for (const [id, ws] of terminalWorkspaces.entries()) {
    if (now - ws.updatedAt > TERM_WORKSPACE_TTL_MS || !fs.existsSync(ws.rootDir)) {
      terminalWorkspaces.delete(id);
      try {
        fs.rmSync(ws.rootDir, { recursive: true, force: true });
      } catch {
        // ignore cleanup error
      }
    }
  }
  while (terminalWorkspaces.size > MAX_TERM_WORKSPACES) {
    const oldestKey = terminalWorkspaces.keys().next().value;
    if (!oldestKey) break;
    const oldWs = terminalWorkspaces.get(oldestKey);
    terminalWorkspaces.delete(oldestKey);
    if (oldWs) {
      try {
        fs.rmSync(oldWs.rootDir, { recursive: true, force: true });
      } catch {
        // ignore cleanup error
      }
    }
  }
}

export function sanitizeWorkspaceRelPath(raw: string): string | null {
  const cleaned = raw.replace(/\\/g, '/').replace(/^\/+/, '').trim();
  if (!cleaned || cleaned.includes('\0')) return null;
  const parts = cleaned.split('/').filter(Boolean);
  if (parts.length === 0) return null;
  for (const part of parts) {
    if (part === '.' || part === '..') return null;
  }
  const joined = parts.join('/');
  if (joined.length > 260) return null;
  return joined;
}

export function resolveInsideSandbox(
  rootDir: string,
  baseDir: string,
  userTarget: string,
): string | null {
  if (!userTarget || userTarget.includes('\0')) return null;
  const trimmed = userTarget.trim();
  let candidate: string;
  if (trimmed === '~' || trimmed === '/') {
    candidate = rootDir;
  } else if (trimmed.startsWith('~/')) {
    candidate = path.resolve(rootDir, trimmed.slice(2));
  } else if (trimmed.startsWith('/')) {
    candidate = path.resolve(rootDir, trimmed.slice(1));
  } else {
    candidate = path.resolve(baseDir, trimmed);
  }
  if (candidate !== rootDir && !candidate.startsWith(rootDir + path.sep)) {
    return null;
  }
  return candidate;
}

export function formatVirtualCwd(rootDir: string, cwd: string): string {
  if (cwd === rootDir) return '~';
  const rel = path.relative(rootDir, cwd).replace(/\\/g, '/');
  return rel ? `~/${rel}` : '~';
}

export function getOrCreateTerminalWorkspace(requestedId?: string): TerminalWorkspaceState {
  pruneTerminalWorkspaces();
  const cleanId =
    typeof requestedId === 'string' && /^[a-f0-9]{16,64}$/i.test(requestedId.trim())
      ? requestedId.trim()
      : '';
  if (cleanId) {
    const existing = terminalWorkspaces.get(cleanId);
    if (existing && fs.existsSync(existing.rootDir)) {
      existing.updatedAt = Date.now();
      return existing;
    }
  }

  const id = cleanId || crypto.randomBytes(16).toString('hex');
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'draftline-term-'));
  fs.mkdirSync(path.join(rootDir, '.tmp'), { recursive: true });
  const ws: TerminalWorkspaceState = {
    id,
    rootDir,
    cwd: rootDir,
    lastSyncedFiles: new Set<string>(),
    lastSyncedFolders: new Set<string>(),
    updatedAt: Date.now(),
  };
  terminalWorkspaces.set(id, ws);
  return ws;
}

export function resetTerminalWorkspace(requestedId?: string): boolean {
  const cleanId = typeof requestedId === 'string' ? requestedId.trim() : '';
  if (!cleanId) return false;
  const ws = terminalWorkspaces.get(cleanId);
  if (!ws) return false;
  terminalWorkspaces.delete(cleanId);
  try {
    fs.rmSync(ws.rootDir, { recursive: true, force: true });
  } catch {
    // ignore
  }
  return true;
}

export function syncIncomingFilesToWorkspace(
  ws: TerminalWorkspaceState,
  files: WorkspaceSyncFileInput[],
  folders: string[] = [],
): void {
  const nextCleanPaths = new Set<string>();
  const nextCleanFolders = new Set<string>();

  for (const rawFolder of folders.slice(0, 200)) {
    if (typeof rawFolder !== 'string') continue;
    const rel = sanitizeWorkspaceRelPath(rawFolder);
    if (!rel) continue;
    const topDir = rel.split('/')[0];
    if (SKIP_SYNC_DIRS.has(topDir)) continue;
    const resolved = path.resolve(ws.rootDir, rel);
    if (!resolved.startsWith(ws.rootDir + path.sep)) continue;
    nextCleanFolders.add(rel);
    fs.mkdirSync(resolved, { recursive: true });
  }

  for (const item of files.slice(0, 400)) {
    if (!item || typeof item.path !== 'string') continue;
    const rel = sanitizeWorkspaceRelPath(item.path);
    if (!rel) continue;
    const topDir = rel.split('/')[0];
    if (SKIP_SYNC_DIRS.has(topDir)) continue;

    const resolved = path.resolve(ws.rootDir, rel);
    if (!resolved.startsWith(ws.rootDir + path.sep)) continue;

    nextCleanPaths.add(rel);
    fs.mkdirSync(path.dirname(resolved), { recursive: true });

    if (item.isBinary) {
      if (typeof item.dataUrl === 'string' && item.dataUrl.includes(';base64,')) {
        const idx = item.dataUrl.indexOf(';base64,');
        const b64 = item.dataUrl.slice(idx + 8);
        try {
          const buf = Buffer.from(b64, 'base64');
          if (!fs.existsSync(resolved) || fs.statSync(resolved).size !== buf.length) {
            fs.writeFileSync(resolved, buf);
          }
        } catch {
          // ignore malformed dataUrl
        }
      }
      continue;
    }

    const content = typeof item.content === 'string' ? item.content.slice(0, 1_500_000) : '';
    const existingContent =
      fs.existsSync(resolved) && fs.statSync(resolved).isFile()
        ? fs.readFileSync(resolved, 'utf8')
        : null;
    if (existingContent !== content) {
      fs.writeFileSync(resolved, content, 'utf8');
    }
  }

  for (const prevPath of ws.lastSyncedFiles) {
    if (!nextCleanPaths.has(prevPath)) {
      const resolved = path.resolve(ws.rootDir, prevPath);
      if (resolved.startsWith(ws.rootDir + path.sep) && fs.existsSync(resolved)) {
        try {
          fs.rmSync(resolved, { force: true });
        } catch {
          // ignore
        }
      }
    }
  }

  for (const prevFolder of Array.from(ws.lastSyncedFolders).sort((a, b) => b.length - a.length)) {
    if (!nextCleanFolders.has(prevFolder)) {
      const resolved = path.resolve(ws.rootDir, prevFolder);
      if (resolved.startsWith(ws.rootDir + path.sep) && fs.existsSync(resolved)) {
        try {
          if (fs.readdirSync(resolved).length === 0) {
            fs.rmdirSync(resolved);
          }
        } catch {
          // ignore non-empty folder
        }
      }
    }
  }

  ws.lastSyncedFiles = nextCleanPaths;
  ws.lastSyncedFolders = new Set(listWorkspaceFolders(ws.rootDir));
  if (!fs.existsSync(ws.cwd)) {
    ws.cwd = ws.rootDir;
  }
}

export function collectWorkspaceSyncChanges(
  ws: TerminalWorkspaceState,
  beforeSnapshot: Map<string, string>,
  afterFolders: string[],
): TerminalSyncPayload {
  const afterSnapshot = snapshotTextFiles(ws.rootDir);
  const updatedFiles: Array<{ path: string; content: string; isBinary: false }> = [];
  const deletedPaths: string[] = [];

  for (const [relPath, content] of afterSnapshot.entries()) {
    const prev = beforeSnapshot.get(relPath);
    if (prev === undefined || prev !== content) {
      updatedFiles.push({ path: relPath, content, isBinary: false });
    }
  }

  for (const relPath of beforeSnapshot.keys()) {
    if (!afterSnapshot.has(relPath)) {
      deletedPaths.push(relPath);
    }
  }

  ws.lastSyncedFiles = new Set(afterSnapshot.keys());
  ws.lastSyncedFolders = new Set(afterFolders);
  return { updatedFiles, deletedPaths, folders: afterFolders };
}

export function snapshotTextFiles(rootDir: string): Map<string, string> {
  const out = new Map<string, string>();
  const walk = (dir: string, relBase: string) => {
    if (out.size >= 400) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (out.size >= 400) break;
      if (SKIP_SYNC_DIRS.has(entry.name)) continue;
      const rel = relBase ? `${relBase}/${entry.name}` : entry.name;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full, rel);
      } else if (entry.isFile()) {
        try {
          const stat = fs.statSync(full);
          if (stat.size > 1_000_000) continue;
          const buf = fs.readFileSync(full);
          // Skip likely binary files
          if (buf.subarray(0, 1024).includes(0)) continue;
          out.set(rel, buf.toString('utf8'));
        } catch {
          // ignore unreadable
        }
      }
    }
  };
  walk(rootDir, '');
  return out;
}

export function listWorkspaceFolders(rootDir: string): string[] {
  const folders: string[] = [];
  const walk = (dir: string, relBase: string) => {
    if (folders.length >= 200) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      if (SKIP_SYNC_DIRS.has(entry.name)) continue;
      const rel = relBase ? `${relBase}/${entry.name}` : entry.name;
      folders.push(rel);
      walk(path.join(dir, entry.name), rel);
    }
  };
  walk(rootDir, '');
  return folders;
}

export interface ParsedCommandStep {
  args: string[];
  redirectOut?: { path: string; append: boolean };
  connectorAfter?: '&&' | '||' | ';';
}

export function parseCommandLine(input: string): { steps: ParsedCommandStep[]; error?: string } {
  const tokens: Array<{ type: 'word' | 'op'; value: string }> = [];
  let i = 0;
  const len = input.length;

  while (i < len) {
    while (i < len && /\s/.test(input[i])) i++;
    if (i >= len) break;

    if (input.startsWith('&&', i) || input.startsWith('||', i) || input.startsWith('>>', i)) {
      tokens.push({ type: 'op', value: input.slice(i, i + 2) });
      i += 2;
      continue;
    }
    if (input[i] === ';' || input[i] === '>') {
      tokens.push({ type: 'op', value: input[i] });
      i += 1;
      continue;
    }
    if (input[i] === '|' || input[i] === '`' || input.startsWith('$(', i)) {
      return {
        steps: [],
        error: 'Shell pipes and subshells are not supported; chain commands with && or ; instead.',
      };
    }

    let word = '';
    while (i < len) {
      const ch = input[i];
      if (/\s/.test(ch)) break;
      if (
        input.startsWith('&&', i) ||
        input.startsWith('||', i) ||
        input.startsWith('>>', i) ||
        ch === ';' ||
        ch === '>'
      ) {
        break;
      }
      if (ch === '|' || ch === '`' || input.startsWith('$(', i)) {
        return {
          steps: [],
          error: 'Shell pipes and subshells are not supported; chain commands with && or ; instead.',
        };
      }
      if (ch === "'") {
        i++;
        while (i < len && input[i] !== "'") {
          word += input[i++];
        }
        if (i >= len) return { steps: [], error: 'Unterminated single quote.' };
        i++;
        continue;
      }
      if (ch === '"') {
        i++;
        while (i < len && input[i] !== '"') {
          if (input[i] === '\\' && i + 1 < len) {
            i++;
          }
          word += input[i++];
        }
        if (i >= len) return { steps: [], error: 'Unterminated double quote.' };
        i++;
        continue;
      }
      if (ch === '\\' && i + 1 < len) {
        i++;
        word += input[i++];
        continue;
      }
      word += ch;
      i++;
    }
    if (word.length > 0) {
      tokens.push({ type: 'word', value: word });
    }
  }

  const steps: ParsedCommandStep[] = [];
  let currentArgs: string[] = [];
  let redirectOut: { path: string; append: boolean } | undefined;

  for (let t = 0; t < tokens.length; t++) {
    const tok = tokens[t];
    if (tok.type === 'word') {
      currentArgs.push(tok.value);
      continue;
    }
    if (tok.value === '>' || tok.value === '>>') {
      const nextTok = tokens[t + 1];
      if (!nextTok || nextTok.type !== 'word') {
        return { steps: [], error: `Expected filename after "${tok.value}".` };
      }
      redirectOut = { path: nextTok.value, append: tok.value === '>>' };
      t++;
      continue;
    }
    if (tok.value === '&&' || tok.value === '||' || tok.value === ';') {
      if (currentArgs.length === 0) {
        return { steps: [], error: `Unexpected "${tok.value}".` };
      }
      steps.push({ args: currentArgs, redirectOut, connectorAfter: tok.value });
      currentArgs = [];
      redirectOut = undefined;
    }
  }

  if (currentArgs.length > 0) {
    steps.push({ args: currentArgs, redirectOut });
  }

  return { steps };
}

function resolveExecutableBinary(
  cmd: string,
  ws: TerminalWorkspaceState,
  hostRootDir: string,
): string | null {
  if (!ALLOWED_BINARIES.has(cmd)) return null;

  const localBin = path.join(ws.rootDir, 'node_modules', '.bin', cmd);
  if (fs.existsSync(localBin)) return localBin;

  const hostBin = path.join(hostRootDir, 'node_modules', '.bin', cmd);
  if (fs.existsSync(hostBin)) return hostBin;

  if (cmd === 'node') return process.execPath;
  if (cmd === 'tsx') {
    const tsxMjs = path.join(hostRootDir, 'node_modules', 'tsx', 'dist', 'cli.mjs');
    if (fs.existsSync(tsxMjs)) return tsxMjs;
  }

  const pathDirs = (process.env.PATH || '/usr/local/bin:/usr/bin:/bin').split(path.delimiter);
  for (const dir of pathDirs) {
    if (!dir) continue;
    const candidate = path.join(dir, cmd);
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

export async function executeTerminalCommandStep(params: {
  step: ParsedCommandStep;
  ws: TerminalWorkspaceState;
  hostRootDir: string;
  session: TerminalActiveSession;
  writeEvent: (payload: Record<string, unknown>) => void;
  totalOutputBytesRef: { count: number };
  maxOutputBytes: number;
}): Promise<{ exitCode: number; clearScreen?: boolean }> {
  const { step, ws, hostRootDir, session, writeEvent, totalOutputBytesRef, maxOutputBytes } = params;
  const [rawCmd, ...args] = step.args;
  const cmd = path.basename(rawCmd);

  const cleanPathsText = (raw: string): string => {
    if (!raw) return '';
    const fPrefix = `${ws.rootDir.replace(/\\/g, '/')}/`;
    const nPrefix = `${ws.rootDir}${path.sep}`;
    return raw.split(nPrefix).join('').split(fPrefix).join('').split(ws.rootDir).join('~');
  };

  let capturedRedirectChunks: Buffer[] | null = null;
  if (step.redirectOut) {
    capturedRedirectChunks = [];
  }

  const emitText = (stream: 'stdout' | 'stderr', raw: string) => {
    const cleaned = cleanPathsText(raw);
    if (!cleaned) return;
    if (stream === 'stdout' && capturedRedirectChunks) {
      capturedRedirectChunks.push(Buffer.from(cleaned, 'utf8'));
      return;
    }
    if (totalOutputBytesRef.count >= maxOutputBytes) return;
    const remaining = maxOutputBytes - totalOutputBytesRef.count;
    const buf = Buffer.from(cleaned, 'utf8');
    const slice = buf.length > remaining ? buf.subarray(0, remaining) : buf;
    totalOutputBytesRef.count += slice.length;
    writeEvent({ type: stream, text: slice.toString('utf8') });
    if (totalOutputBytesRef.count >= maxOutputBytes) {
      session.stopProcess('Output truncated after 256 KB limit.');
    }
  };

  const finalizeRedirect = () => {
    if (!step.redirectOut || !capturedRedirectChunks) return true;
    const target = resolveInsideSandbox(ws.rootDir, ws.cwd, step.redirectOut.path);
    if (!target) {
      emitText('stderr', `Permission denied: "${step.redirectOut.path}" is outside workspace.\n`);
      return false;
    }
    fs.mkdirSync(path.dirname(target), { recursive: true });
    const content = Buffer.concat(capturedRedirectChunks).toString('utf8');
    if (step.redirectOut.append) {
      fs.appendFileSync(target, content, 'utf8');
    } else {
      fs.writeFileSync(target, content, 'utf8');
    }
    return true;
  };

  // Built-in fast commands inside isolated workspace
  if (BUILTIN_COMMANDS.has(cmd)) {
    if (cmd === 'clear') {
      return { exitCode: 0, clearScreen: true };
    }

    if (cmd === 'help') {
      emitText(
        'stdout',
        [
          'Web Development Terminal Commands:',
          '  Files:      ls [-la], cd <dir>, pwd, cat <file>, head/tail <file>, mkdir, touch, rm [-rf], mv, cp, echo',
          '  Node/Pkg:   node <file>, npm init -y, npm install <pkg>, npm run <script>, npx <tool>, bun, tsx',
          '  Web Build:  vite, esbuild, tsc --noEmit, eslint, prettier, tailwindcss',
          '  Languages:  python3, pip3, gcc, g++, javac, java, git',
          '  Shortcuts:  Up/Down history, Tab autocomplete, Ctrl+L clear, Ctrl+C stop',
          '',
        ].join('\n'),
      );
      return { exitCode: finalizeRedirect() ? 0 : 1 };
    }

    if (cmd === 'pwd') {
      emitText('stdout', `${formatVirtualCwd(ws.rootDir, ws.cwd)}\n`);
      return { exitCode: finalizeRedirect() ? 0 : 1 };
    }

    if (cmd === 'cd') {
      const targetArg = args[0] || '~';
      const resolved = resolveInsideSandbox(ws.rootDir, ws.cwd, targetArg);
      if (!resolved) {
        emitText('stderr', `cd: "${targetArg}" is outside workspace.\n`);
        return { exitCode: 1 };
      }
      if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) {
        emitText('stderr', `cd: no such directory: ${targetArg}\n`);
        return { exitCode: 1 };
      }
      ws.cwd = resolved;
      return { exitCode: 0 };
    }

    if (cmd === 'echo') {
      emitText('stdout', `${args.join(' ')}\n`);
      return { exitCode: finalizeRedirect() ? 0 : 1 };
    }

    if (cmd === 'ls' || cmd === 'll' || cmd === 'dir') {
      const showHidden = cmd === 'll' || args.some((a) => a.startsWith('-') && (a.includes('a') || a.includes('l')));
      const showLong = cmd === 'll' || args.some((a) => a.startsWith('-') && a.includes('l'));
      const pathArg = args.find((a) => !a.startsWith('-')) || '.';
      const resolved = resolveInsideSandbox(ws.rootDir, ws.cwd, pathArg);
      if (!resolved) {
        emitText('stderr', `ls: "${pathArg}" is outside workspace.\n`);
        return { exitCode: 1 };
      }
      if (!fs.existsSync(resolved)) {
        emitText('stderr', `ls: cannot access '${pathArg}': No such file or directory\n`);
        return { exitCode: 1 };
      }
      const stat = fs.statSync(resolved);
      if (!stat.isDirectory()) {
        emitText('stdout', `${path.basename(resolved)}\n`);
        return { exitCode: finalizeRedirect() ? 0 : 1 };
      }
      const entries = fs.readdirSync(resolved, { withFileTypes: true }).filter((e) => {
        if (!showHidden && (e.name.startsWith('.') || e.name === 'node_modules')) return false;
        return e.name !== '.tmp';
      });
      entries.sort((a, b) => {
        if (a.isDirectory() !== b.isDirectory()) return a.isDirectory() ? -1 : 1;
        return a.name.localeCompare(b.name);
      });
      if (showLong) {
        const lines = entries.map((e) => {
          const full = path.join(resolved, e.name);
          const s = fs.statSync(full);
          const kind = e.isDirectory() ? 'dir ' : 'file';
          const sizeStr = e.isDirectory() ? '-' : `${s.size}B`;
          return `${kind}  ${sizeStr.padStart(8)}  ${e.name}${e.isDirectory() ? '/' : ''}`;
        });
        emitText('stdout', lines.length ? `${lines.join('\n')}\n` : '(empty)\n');
      } else {
        const names = entries.map((e) => `${e.name}${e.isDirectory() ? '/' : ''}`);
        emitText('stdout', names.length ? `${names.join('  ')}\n` : '');
      }
      return { exitCode: finalizeRedirect() ? 0 : 1 };
    }

    if (cmd === 'cat' || cmd === 'head' || cmd === 'tail') {
      const targetArgs = args.filter((a) => !a.startsWith('-'));
      if (targetArgs.length === 0) {
        emitText('stderr', `${cmd}: missing file operand\n`);
        return { exitCode: 1 };
      }
      const filesToRead = cmd === 'cat' ? targetArgs : [targetArgs[0]];
      for (const targetArg of filesToRead) {
        const resolved = resolveInsideSandbox(ws.rootDir, ws.cwd, targetArg);
        if (!resolved || !fs.existsSync(resolved) || fs.statSync(resolved).isDirectory()) {
          emitText('stderr', `${cmd}: ${targetArg}: No such file\n`);
          return { exitCode: 1 };
        }
        const content = fs.readFileSync(resolved, 'utf8');
        if (cmd === 'cat') {
          emitText('stdout', content.endsWith('\n') ? content : `${content}\n`);
        } else {
          const lines = content.split(/\r?\n/);
          const nArg = args.find((a) => /^-\d+$/.test(a));
          const count = nArg ? Math.max(1, Math.min(200, Number(nArg.slice(1)))) : 15;
          const sliced = cmd === 'head' ? lines.slice(0, count) : lines.slice(-count);
          emitText('stdout', `${sliced.join('\n')}\n`);
        }
      }
      return { exitCode: finalizeRedirect() ? 0 : 1 };
    }

    if (cmd === 'mkdir') {
      const targets = args.filter((a) => !a.startsWith('-'));
      if (targets.length === 0) {
        emitText('stderr', 'mkdir: missing operand\n');
        return { exitCode: 1 };
      }
      for (const t of targets) {
        const resolved = resolveInsideSandbox(ws.rootDir, ws.cwd, t);
        if (!resolved || resolved === ws.rootDir) {
          emitText('stderr', `mkdir: invalid path "${t}"\n`);
          return { exitCode: 1 };
        }
        fs.mkdirSync(resolved, { recursive: true });
      }
      return { exitCode: 0 };
    }

    if (cmd === 'touch') {
      const targets = args.filter((a) => !a.startsWith('-'));
      if (targets.length === 0) {
        emitText('stderr', 'touch: missing file operand\n');
        return { exitCode: 1 };
      }
      for (const t of targets) {
        const resolved = resolveInsideSandbox(ws.rootDir, ws.cwd, t);
        if (!resolved || resolved === ws.rootDir) {
          emitText('stderr', `touch: invalid path "${t}"\n`);
          return { exitCode: 1 };
        }
        fs.mkdirSync(path.dirname(resolved), { recursive: true });
        if (!fs.existsSync(resolved)) {
          fs.writeFileSync(resolved, '', 'utf8');
        } else {
          const now = new Date();
          fs.utimesSync(resolved, now, now);
        }
      }
      return { exitCode: 0 };
    }

    if (cmd === 'rm') {
      const recursive = args.some((a) => a.startsWith('-') && (a.includes('r') || a.includes('R')));
      const force = args.some((a) => a.startsWith('-') && a.includes('f'));
      const targets = args.filter((a) => !a.startsWith('-'));
      if (targets.length === 0) {
        emitText('stderr', 'rm: missing operand\n');
        return { exitCode: 1 };
      }
      for (const t of targets) {
        const resolved = resolveInsideSandbox(ws.rootDir, ws.cwd, t);
        if (!resolved || resolved === ws.rootDir) {
          emitText('stderr', `rm: cannot remove "${t}"\n`);
          return { exitCode: 1 };
        }
        if (!fs.existsSync(resolved)) {
          if (force) continue;
          emitText('stderr', `rm: cannot remove '${t}': No such file or directory\n`);
          return { exitCode: 1 };
        }
        if (fs.statSync(resolved).isDirectory() && !recursive) {
          emitText('stderr', `rm: cannot remove '${t}': Is a directory (use -r)\n`);
          return { exitCode: 1 };
        }
        fs.rmSync(resolved, { recursive: true, force: true });
      }
      return { exitCode: 0 };
    }

    if (cmd === 'mv' || cmd === 'cp') {
      const positional = args.filter((a) => !a.startsWith('-'));
      if (positional.length < 2) {
        emitText('stderr', `${cmd}: missing destination file operand\n`);
        return { exitCode: 1 };
      }
      const src = resolveInsideSandbox(ws.rootDir, ws.cwd, positional[0]);
      const destRaw = resolveInsideSandbox(ws.rootDir, ws.cwd, positional[1]);
      if (!src || !destRaw || src === ws.rootDir) {
        emitText('stderr', `${cmd}: invalid path\n`);
        return { exitCode: 1 };
      }
      if (!fs.existsSync(src)) {
        emitText('stderr', `${cmd}: cannot stat '${positional[0]}': No such file or directory\n`);
        return { exitCode: 1 };
      }
      const dest =
        fs.existsSync(destRaw) && fs.statSync(destRaw).isDirectory()
          ? path.join(destRaw, path.basename(src))
          : destRaw;
      if (!dest.startsWith(ws.rootDir + path.sep)) {
        emitText('stderr', `${cmd}: destination outside workspace\n`);
        return { exitCode: 1 };
      }
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      if (cmd === 'mv') {
        fs.renameSync(src, dest);
      } else {
        fs.cpSync(src, dest, { recursive: true });
      }
      return { exitCode: 0 };
    }

    if (cmd === 'env') {
      emitText(
        'stdout',
        [
          `PWD=${formatVirtualCwd(ws.rootDir, ws.cwd)}`,
          'NODE_ENV=development',
          'WORKSPACE=sandbox',
          '',
        ].join('\n'),
      );
      return { exitCode: finalizeRedirect() ? 0 : 1 };
    }

    if (cmd === 'which') {
      const target = args[0];
      if (!target) {
        emitText('stderr', 'which: missing command name\n');
        return { exitCode: 1 };
      }
      if (BUILTIN_COMMANDS.has(target)) {
        emitText('stdout', `${target}: shell built-in command\n`);
        return { exitCode: finalizeRedirect() ? 0 : 1 };
      }
      const bin = resolveExecutableBinary(target, ws, hostRootDir);
      if (!bin) {
        emitText('stderr', `${target} not found\n`);
        return { exitCode: 1 };
      }
      emitText('stdout', `/usr/local/bin/${target}\n`);
      return { exitCode: finalizeRedirect() ? 0 : 1 };
    }
  }

  // External developer toolchain command (shell: false)
  const binaryPath = resolveExecutableBinary(cmd, ws, hostRootDir);
  if (!binaryPath) {
    emitText(
      'stderr',
      `${cmd}: command not recognized or unavailable. Run "help" to list supported web-dev commands.\n`,
    );
    return { exitCode: 127 };
  }

  const spawnCmd =
    binaryPath.endsWith('.mjs') || binaryPath.endsWith('.js') ? process.execPath : binaryPath;
  const spawnArgs =
    binaryPath.endsWith('.mjs') || binaryPath.endsWith('.js')
      ? [binaryPath, ...args]
      : args;

  const localBinDir = path.join(ws.rootDir, 'node_modules', '.bin');
  const hostBinDir = path.join(hostRootDir, 'node_modules', '.bin');
  const nodeBinDir = path.dirname(process.execPath);
  const basePath = process.env.PATH || '/usr/local/bin:/usr/bin:/bin';
  const childPath = [localBinDir, hostBinDir, nodeBinDir, basePath].join(path.delimiter);
  const npmCacheDir = path.join(os.tmpdir(), 'draftline-npm-cache');
  const tmpInside = path.join(ws.rootDir, '.tmp');
  fs.mkdirSync(npmCacheDir, { recursive: true });
  fs.mkdirSync(tmpInside, { recursive: true });

  return await new Promise<{ exitCode: number }>((resolve) => {
    let settled = false;
    let child: ChildProcess;

    try {
      child = spawn(spawnCmd, spawnArgs, {
        cwd: ws.cwd,
        shell: false,
        stdio: ['pipe', 'pipe', 'pipe'],
        env: {
          PATH: childPath,
          HOME: ws.rootDir,
          TMPDIR: tmpInside,
          NODE_ENV: 'development',
          LC_ALL: 'C.UTF-8',
          FORCE_COLOR: '0',
          NO_COLOR: '1',
          npm_config_cache: npmCacheDir,
          npm_config_update_notifier: 'false',
          npm_config_fund: 'false',
          npm_config_audit: 'false',
          PYTHONUNBUFFERED: '1',
          PYTHONDONTWRITEBYTECODE: '1',
        },
      });
    } catch (err) {
      emitText('stderr', `${err instanceof Error ? err.message : 'Unable to start process.'}\n`);
      resolve({ exitCode: 1 });
      return;
    }

    session.child = child;
    session.stdinClosed = false;
    session.resetIdleTimer();

    child.stdin?.on('error', () => {
      // ignore EPIPE on early exit
    });

    child.stdout?.on('data', (chunk: Buffer) => {
      session.resetIdleTimer();
      emitText('stdout', chunk.toString('utf8'));
    });

    child.stderr?.on('data', (chunk: Buffer) => {
      session.resetIdleTimer();
      emitText('stderr', chunk.toString('utf8'));
    });

    const done = (code: number) => {
      if (settled) return;
      settled = true;
      session.child = null;
      const redirOk = finalizeRedirect();
      resolve({ exitCode: redirOk ? code : 1 });
    };

    child.on('error', (err: NodeJS.ErrnoException) => {
      emitText('stderr', `${err.message}\n`);
      done(1);
    });

    child.on('close', (code) => {
      done(typeof code === 'number' ? code : 1);
    });
  });
}
