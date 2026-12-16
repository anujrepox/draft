import { NpmPackageSizeInfo, NpmSearchResultItem, WorkspaceFile } from '../types';

export async function searchNpmPackages(
  query: string,
  signal?: AbortSignal,
): Promise<NpmSearchResultItem[]> {
  const clean = query.trim();
  if (!clean) return [];
  const res = await fetch(`/api/npm/search?q=${encodeURIComponent(clean)}`, {
    signal,
    credentials: 'include',
  });
  const data = (await res.json().catch(() => ({}))) as {
    packages?: NpmSearchResultItem[];
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || 'Failed to search npm packages.');
  }
  return Array.isArray(data.packages) ? data.packages : [];
}

export async function fetchNpmPackageSize(
  name: string,
  version?: string,
  signal?: AbortSignal,
): Promise<NpmPackageSizeInfo> {
  const qs = new URLSearchParams({ name: name.trim() });
  if (version && version.trim()) {
    qs.set('version', version.trim());
  }
  const res = await fetch(`/api/npm/size?${qs.toString()}`, {
    signal,
    credentials: 'include',
  });
  const data = (await res.json().catch(() => ({}))) as NpmPackageSizeInfo & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Failed to inspect npm package size.');
  }
  return data;
}

export function formatPackageBytes(bytes: number | null | undefined): string {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) {
    return '—';
  }
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb >= 100 ? 0 : 1)} kB`;
  const mb = kb / 1024;
  return `${mb.toFixed(2)} MB`;
}

export function formatPackageDownloads(count: number | null | undefined): string {
  if (typeof count !== 'number' || !Number.isFinite(count) || count < 0) {
    return '—';
  }
  if (count >= 1_000_000) {
    const m = count / 1_000_000;
    return `${m >= 10 ? m.toFixed(0) : m.toFixed(1)}M+`;
  }
  if (count >= 1_000) {
    const k = count / 1_000;
    return `${k >= 100 ? k.toFixed(0) : k.toFixed(1)}K+`;
  }
  return count.toLocaleString();
}

export interface ParsedPackageJsonInfo {
  exists: boolean;
  valid: boolean;
  path: string;
  name: string;
  dependencies: Record<string, string>;
  devDependencies: Record<string, string>;
}

export function parsePackageJsonDeps(files: WorkspaceFile[]): ParsedPackageJsonInfo {
  const pkgFile = files.find((f) => !f.isBinary && f.path.toLowerCase() === 'package.json');
  if (!pkgFile) {
    return {
      exists: false,
      valid: true,
      path: 'package.json',
      name: '',
      dependencies: {},
      devDependencies: {},
    };
  }
  try {
    const parsed = JSON.parse(pkgFile.content || '{}') as Record<string, unknown>;
    const toRecord = (val: unknown): Record<string, string> => {
      if (!val || typeof val !== 'object' || Array.isArray(val)) return {};
      const out: Record<string, string> = {};
      for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
        if (typeof v === 'string') out[k] = v;
      }
      return out;
    };
    return {
      exists: true,
      valid: true,
      path: pkgFile.path,
      name: typeof parsed.name === 'string' ? parsed.name : '',
      dependencies: toRecord(parsed.dependencies),
      devDependencies: toRecord(parsed.devDependencies),
    };
  } catch {
    return {
      exists: true,
      valid: false,
      path: pkgFile.path,
      name: '',
      dependencies: {},
      devDependencies: {},
    };
  }
}

export function buildUpdatedPackageJsonContent(params: {
  existingContent: string | null;
  projectTitle: string;
  packageName: string;
  versionRange: string;
  section: 'dependencies' | 'devDependencies';
}): string {
  const cleanTitle =
    params.projectTitle
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'lostatom-app';

  let doc: Record<string, unknown> = {
    name: cleanTitle,
    private: true,
    version: '0.1.0',
    type: 'module',
    dependencies: {},
  };

  if (params.existingContent && params.existingContent.trim()) {
    const parsed = JSON.parse(params.existingContent) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('package.json must contain a valid JSON object.');
    }
    doc = { ...parsed };
  }

  const targetSection = params.section;
  const otherSection =
    targetSection === 'dependencies' ? 'devDependencies' : 'dependencies';

  const currentTarget =
    doc[targetSection] &&
    typeof doc[targetSection] === 'object' &&
    !Array.isArray(doc[targetSection])
      ? { ...(doc[targetSection] as Record<string, string>) }
      : {};

  currentTarget[params.packageName] = params.versionRange;

  // Sort alphabetically like npm cli
  const sortedTarget: Record<string, string> = {};
  for (const key of Object.keys(currentTarget).sort((a, b) => a.localeCompare(b))) {
    sortedTarget[key] = currentTarget[key];
  }
  doc[targetSection] = sortedTarget;

  // Remove from the opposite section if moving between dep types
  if (
    doc[otherSection] &&
    typeof doc[otherSection] === 'object' &&
    !Array.isArray(doc[otherSection])
  ) {
    const otherCopy = { ...(doc[otherSection] as Record<string, string>) };
    if (params.packageName in otherCopy) {
      delete otherCopy[params.packageName];
      if (Object.keys(otherCopy).length === 0) {
        delete doc[otherSection];
      } else {
        doc[otherSection] = otherCopy;
      }
    }
  }

  return `${JSON.stringify(doc, null, 2)}\n`;
}

export function buildRemovedPackageJsonContent(
  existingContent: string,
  packageName: string,
): string {
  const parsed = JSON.parse(existingContent) as Record<string, unknown>;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('package.json must contain a valid JSON object.');
  }
  const doc: Record<string, unknown> = { ...parsed };
  for (const sec of ['dependencies', 'devDependencies'] as const) {
    if (doc[sec] && typeof doc[sec] === 'object' && !Array.isArray(doc[sec])) {
      const copy = { ...(doc[sec] as Record<string, string>) };
      if (packageName in copy) {
        delete copy[packageName];
        if (Object.keys(copy).length === 0) {
          delete doc[sec];
        } else {
          doc[sec] = copy;
        }
      }
    }
  }
  return `${JSON.stringify(doc, null, 2)}\n`;
}

export interface NpmBundleDownloadResult {
  ok: true;
  name: string;
  version: string;
  filename: string;
  code: string;
  sizeBytes: number;
  sourceUrl: string;
}

export async function fetchNpmModuleBundle(
  name: string,
  version?: string,
  signal?: AbortSignal,
): Promise<NpmBundleDownloadResult> {
  const qs = new URLSearchParams({ name: name.trim() });
  if (version && version.trim() && version.trim() !== 'latest') {
    qs.set('version', version.trim());
  }
  const res = await fetch(`/api/npm/bundle?${qs.toString()}`, {
    signal,
    credentials: 'include',
  });
  const data = (await res.json().catch(() => ({}))) as Partial<NpmBundleDownloadResult> & {
    error?: string;
  };
  if (!res.ok || !data.code || !data.filename) {
    throw new Error(data.error || 'Failed to download standalone ESM bundle.');
  }
  return {
    ok: true,
    name: data.name || name.trim(),
    version: data.version || version || 'latest',
    filename: data.filename,
    code: data.code,
    sizeBytes: typeof data.sizeBytes === 'number' ? data.sizeBytes : data.code.length,
    sourceUrl: data.sourceUrl || '',
  };
}

export function sanitizeModuleFilename(pkgName: string): string {
  const base =
    pkgName
      .trim()
      .replace(/^@/, '')
      .replace(/\//g, '-')
      .replace(/[^a-zA-Z0-9._-]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'module';
  return base.endsWith('.mjs') ? base : `${base}.mjs`;
}

const SMART_IMPORT_OVERRIDES: Record<string, (target: string) => string> = {
  'react-webcam': (t) => `import Webcam from '${t}';`,
  '@mediapipe/tasks-vision': (t) =>
    `import { FaceLandmarker, FilesetResolver } from '${t}';`,
  'html5-qrcode': (t) => `import { Html5Qrcode } from '${t}';`,
  'lucide-react': (t) => `import { Camera, Search, Check } from '${t}';`,
  'framer-motion': (t) => `import { motion } from '${t}';`,
  clsx: (t) => `import clsx from '${t}';`,
  three: (t) => `import * as THREE from '${t}';`,
  '@react-three/fiber': (t) => `import { Canvas } from '${t}';`,
  '@react-three/drei': (t) => `import { OrbitControls } from '${t}';`,
  gsap: (t) => `import gsap from '${t}';`,
  recharts: (t) =>
    `import { ResponsiveContainer, LineChart, Line } from '${t}';`,
  'chart.js': (t) =>
    `import Chart from '${t === 'chart.js' ? 'chart.js/auto' : t}';`,
  d3: (t) => `import * as d3 from '${t}';`,
  leaflet: (t) => `import L from '${t}';`,
  zod: (t) => `import { z } from '${t}';`,
  zustand: (t) => `import { create } from '${t}';`,
  axios: (t) => `import axios from '${t}';`,
  'canvas-confetti': (t) => `import confetti from '${t}';`,
  jsqr: (t) => `import jsQR from '${t}';`,
  'tesseract.js': (t) => `import { createWorker } from '${t}';`,
  tone: (t) => `import * as Tone from '${t}';`,
  howler: (t) => `import { Howl } from '${t}';`,
  'crypto-js': (t) => `import CryptoJS from '${t}';`,
  nanoid: (t) => `import { nanoid } from '${t}';`,
  uuid: (t) => `import { v4 as uuidv4 } from '${t}';`,
  jose: (t) => `import * as jose from '${t}';`,
  marked: (t) => `import { marked } from '${t}';`,
  dayjs: (t) => `import dayjs from '${t}';`,
  qrcode: (t) => `import QRCode from '${t}';`,
  animejs: (t) => `import anime from '${t}';`,
  shiki: (t) => `import { codeToHtml } from '${t}';`,
  apexcharts: (t) => `import ApexCharts from '${t}';`,
  dexie: (t) => `import Dexie from '${t}';`,
  hono: (t) => `import { Hono } from '${t}';`,
  'js-yaml': (t) => `import yaml from '${t}';`,
  lucide: (t) => `import { createIcons, icons } from '${t}';`,
};

export function buildModuleImportStatement(
  pkgName: string,
  importTarget?: string,
): string {
  const target = importTarget?.trim() || pkgName;
  const factory = SMART_IMPORT_OVERRIDES[pkgName];
  if (factory) {
    return factory(target);
  }
  const safeIdentifier =
    pkgName
      .replace(/^@[^/]+\//, '')
      .replace(/[^a-zA-Z0-9]+(.)/g, (_, chr: string) => chr.toUpperCase())
      .replace(/[^a-zA-Z0-9]/g, '') || 'pkg';
  return `import * as ${safeIdentifier} from '${target}';`;
}

export function buildRelativeModuleSpecifier(
  fromFilePath: string | null | undefined,
  moduleFilePath: string,
): string {
  const cleanTarget = moduleFilePath.replace(/^\/+/, '');
  const cleanFrom = (fromFilePath || '').replace(/^\/+/, '');
  const fromParts = cleanFrom.split('/').slice(0, -1).filter(Boolean);
  const targetParts = cleanTarget.split('/').filter(Boolean);

  let common = 0;
  while (
    common < fromParts.length &&
    common < targetParts.length - 1 &&
    fromParts[common] === targetParts[common]
  ) {
    common++;
  }
  const ups = fromParts.length - common;
  const relParts = targetParts.slice(common);
  const prefix = ups === 0 ? './' : '../'.repeat(ups);
  return `${prefix}${relParts.join('/')}`;
}

export function insertModuleIntoCode(params: {
  filePath: string;
  content: string;
  importStatement: string;
  specifier: string;
}): { nextContent: string; alreadyPresent: boolean } {
  const { filePath, content, importStatement, specifier } = params;
  const escapedSpec = specifier.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const alreadyHasSpec = new RegExp(`['"]${escapedSpec}(?:/[^'"]*)?['"]`).test(
    content,
  );
  if (alreadyHasSpec) {
    return { nextContent: content, alreadyPresent: true };
  }

  const lower = filePath.toLowerCase();
  if (/\.html?$/i.test(lower)) {
    const scriptBlock = `<script type="module">\n  ${importStatement}\n</script>\n`;
    if (/<\/body>/i.test(content)) {
      return {
        nextContent: content.replace(/<\/body>/i, `${scriptBlock}</body>`),
        alreadyPresent: false,
      };
    }
    if (/<\/head>/i.test(content)) {
      return {
        nextContent: content.replace(/<\/head>/i, `${scriptBlock}</head>`),
        alreadyPresent: false,
      };
    }
    const sep = content && !content.endsWith('\n') ? '\n' : '';
    return { nextContent: `${content}${sep}${scriptBlock}`, alreadyPresent: false };
  }

  // JS/TS/JSX/TSX module file: place after directives & top-level imports
  const lines = content.split(/\r?\n/);
  let insertAt = 0;
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (
      i === 0 &&
      (/^['"]use (?:client|server|strict)['"];?$/i.test(trimmed) || trimmed.startsWith('//'))
    ) {
      insertAt = i + 1;
      continue;
    }
    if (/^import\b/.test(trimmed)) {
      // Advance past multiline imports
      let j = i;
      while (j < lines.length && !/['"][^'"]+['"]\s*;?\s*$/.test(lines[j])) {
        j++;
      }
      insertAt = Math.min(lines.length, j + 1);
      i = j;
      continue;
    }
    if (trimmed === '' && i <= insertAt + 1) {
      continue;
    }
    if (i > insertAt) break;
  }

  const nextLines = [...lines];
  nextLines.splice(insertAt, 0, importStatement);
  return {
    nextContent: nextLines.join('\n'),
    alreadyPresent: false,
  };
}

