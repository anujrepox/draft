import path from 'path';
import { transform as esbuildTransform } from 'esbuild';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

export interface AuditWorkspaceFileInput {
  path: string;
  content: string;
  isBinary?: boolean;
  mimeType?: string;
}

export type AuditSeverity = 'critical' | 'high' | 'medium' | 'low';
export type AuditCategory = 'security' | 'bug' | 'error' | 'hygiene';

export interface PreScanFinding {
  category: AuditCategory;
  severity: AuditSeverity;
  file: string;
  line: number;
  title: string;
  detail: string;
}

export interface SiteAuditFinding {
  id: string;
  category: AuditCategory;
  severity: AuditSeverity;
  file: string;
  line: number;
  title: string;
  description: string;
  fixGuidance: string;
  suggestedSnippet?: string;
}

export interface SiteAuditCheckItem {
  name: string;
  status: 'pass' | 'warn' | 'fail';
  detail: string;
}

export interface SiteAuditResult {
  projectTitle: string;
  model: string;
  testedAtMs: number;
  filesTested: number;
  binaryAssetsCount: number;
  overallStatus: 'pass' | 'warning' | 'critical';
  headline: string;
  summary: string;
  checksRun: SiteAuditCheckItem[];
  findings: SiteAuditFinding[];
  priorityChecklist: string[];
}

export interface SiteAuditPreScanResult {
  projectTitle: string;
  testedAtMs: number;
  filesTested: number;
  binaryAssetsCount: number;
  overallStatus: 'pass' | 'warning' | 'critical';
  checksRun: SiteAuditCheckItem[];
  findings: SiteAuditFinding[];
}

export class AuditHttpError extends Error {
  statusCode: number;
  constructor(statusCode: number, message: string) {
    super(message);
    this.statusCode = statusCode;
  }
}

const CODE_AND_WEB_PRIORITY_EXTS = new Set([
  '.html',
  '.htm',
  '.js',
  '.jsx',
  '.ts',
  '.tsx',
  '.mjs',
  '.cjs',
  '.css',
  '.scss',
  '.json',
  '.py',
  '.php',
  '.sql',
  '.env',
  '.yaml',
  '.yml',
  '.toml',
  '.htaccess',
]);

function normalizeWorkspacePath(raw: string): string {
  return raw
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .split('/')
    .filter((seg) => seg && seg !== '.' && seg !== '..')
    .join('/');
}

function getLineNumberForIndex(content: string, index: number): number {
  if (index <= 0) return 1;
  let line = 1;
  const max = Math.min(index, content.length);
  for (let i = 0; i < max; i += 1) {
    if (content.charCodeAt(i) === 10) line += 1;
  }
  return line;
}

function resolveRelativeAssetPath(htmlFilePath: string, refUrl: string): string | null {
  const clean = refUrl.split('#')[0].split('?')[0].trim();
  if (
    !clean ||
    clean.startsWith('http://') ||
    clean.startsWith('https://') ||
    clean.startsWith('//') ||
    clean.startsWith('data:') ||
    clean.startsWith('blob:') ||
    clean.startsWith('mailto:') ||
    clean.startsWith('tel:') ||
    clean.startsWith('javascript:')
  ) {
    return null;
  }
  if (clean.startsWith('/')) {
    return normalizeWorkspacePath(clean);
  }
  const baseDir = path.posix.dirname(htmlFilePath);
  const joined = baseDir === '.' ? clean : path.posix.join(baseDir, clean);
  return normalizeWorkspacePath(joined);
}

async function runDeterministicPreChecks(
  textFiles: AuditWorkspaceFileInput[],
  allKnownPaths: Set<string>,
): Promise<{
  preFindings: PreScanFinding[];
  syntaxErrorCount: number;
  brokenLinkCount: number;
  secretHitsCount: number;
  securitySinkCount: number;
}> {
  const preFindings: PreScanFinding[] = [];
  let syntaxErrorCount = 0;
  let brokenLinkCount = 0;
  let secretHitsCount = 0;
  let securitySinkCount = 0;

  const secretRules: Array<{
    regex: RegExp;
    severity: AuditSeverity;
    title: string;
    detail: string;
  }> = [
    {
      regex: /AIza[0-9A-Za-z\-_]{25,}/g,
      severity: 'high',
      title: 'Hardcoded Google API key detected',
      detail: 'API key string matching AIza... appears directly in workspace files.',
    },
    {
      regex: /\b(ghp_[0-9A-Za-z]{20,}|github_pat_[0-9A-Za-z_]{20,})\b/g,
      severity: 'critical',
      title: 'Exposed GitHub personal access token',
      detail: 'A GitHub token literal is stored inside project source files.',
    },
    {
      regex: /\bsk-(?:live|test|proj)?-?[0-9A-Za-z\-_]{20,}\b/g,
      severity: 'critical',
      title: 'Exposed secret API token',
      detail: 'A secret key pattern (sk-...) is hardcoded directly in project files.',
    },
    {
      regex: /\bAKIA[0-9A-Z]{16}\b/g,
      severity: 'critical',
      title: 'Hardcoded AWS access key ID',
      detail: 'AWS access key identifier found in project source.',
    },
    {
      regex: /(?:mongodb\+srv|postgres(?:ql)?|mysql):\/\/[^/\s:@]+:[^/\s@]+@/gi,
      severity: 'critical',
      title: 'Database connection string with embedded password',
      detail: 'Connection URI includes inline username/password credentials.',
    },
  ];

  const sinkRules: Array<{
    regex: RegExp;
    severity: AuditSeverity;
    title: string;
    detail: string;
  }> = [
    {
      regex: /\beval\s*\(/g,
      severity: 'high',
      title: 'Use of eval() code execution',
      detail: 'eval() executes arbitrary strings as JavaScript and introduces XSS/code-injection risk.',
    },
    {
      regex: /\bnew\s+Function\s*\(/g,
      severity: 'high',
      title: 'Dynamic code evaluation via new Function()',
      detail: 'Constructing functions from strings poses injection risk if user input reaches arguments.',
    },
    {
      regex: /\.innerHTML\s*=|\.outerHTML\s*=|document\.write\s*\(/g,
      severity: 'medium',
      title: 'Direct HTML DOM injection sink',
      detail: 'Assigning raw HTML via innerHTML/outerHTML/document.write can cause XSS if untrusted strings are passed.',
    },
    {
      regex: /dangerouslySetInnerHTML\s*=/g,
      severity: 'medium',
      title: 'Raw React HTML injection via dangerouslySetInnerHTML',
      detail: 'Ensure content rendered with dangerouslySetInnerHTML is sanitized or strictly trusted.',
    },
    {
      regex: /href\s*=\s*["']\s*javascript:/gi,
      severity: 'high',
      title: 'javascript: URL scheme in href attribute',
      detail: 'javascript: URLs execute inline script on navigation and should be replaced with button handlers.',
    },
  ];

  for (const file of textFiles) {
    const ext = path.posix.extname(file.path).toLowerCase();
    const baseName = path.posix.basename(file.path).toLowerCase();
    const content = file.content || '';

    // 1. JSON validation
    if (ext === '.json') {
      try {
        JSON.parse(content);
      } catch (err) {
        syntaxErrorCount += 1;
        preFindings.push({
          category: 'error',
          severity: 'high',
          file: file.path,
          line: 1,
          title: 'Invalid JSON syntax',
          detail: err instanceof Error ? err.message : 'Unable to parse JSON document.',
        });
      }
    }

    // 2. JS / JSX / TS / TSX real syntax check using esbuild
    if (['.js', '.jsx', '.mjs', '.cjs', '.ts', '.tsx'].includes(ext)) {
      const loader =
        ext === '.tsx'
          ? 'tsx'
          : ext === '.ts'
            ? 'ts'
            : ext === '.jsx'
              ? 'jsx'
              : 'js';
      try {
        await esbuildTransform(content, {
          loader,
          sourcefile: file.path,
          logLevel: 'silent',
        });
      } catch (err: unknown) {
        syntaxErrorCount += 1;
        const e = err as {
          errors?: Array<{ text?: string; location?: { line?: number } }>;
          message?: string;
        };
        const firstErr = e?.errors?.[0];
        const errLine = firstErr?.location?.line || 1;
        const errText = firstErr?.text || e?.message || 'JavaScript/TypeScript syntax error';
        preFindings.push({
          category: 'error',
          severity: 'critical',
          file: file.path,
          line: errLine,
          title: 'JavaScript/TypeScript syntax error',
          detail: errText,
        });
      }
    }

    // 3. CSS balanced braces check
    if (ext === '.css') {
      let depth = 0;
      let mismatchLine = 0;
      const lines = content.split('\n');
      for (let idx = 0; idx < lines.length; idx += 1) {
        for (const ch of lines[idx]) {
          if (ch === '{') depth += 1;
          else if (ch === '}') {
            depth -= 1;
            if (depth < 0 && mismatchLine === 0) {
              mismatchLine = idx + 1;
              depth = 0;
            }
          }
        }
      }
      if (mismatchLine > 0 || depth !== 0) {
        syntaxErrorCount += 1;
        preFindings.push({
          category: 'error',
          severity: 'medium',
          file: file.path,
          line: mismatchLine || Math.max(1, lines.length),
          title: 'Unbalanced CSS braces',
          detail:
            mismatchLine > 0
              ? 'Found an extra closing "}" brace that can break downstream CSS rules.'
              : `Missing ${depth} closing "}" brace(s) in stylesheet.`,
        });
      }
    }

    // 4. HTML structural, asset-reference & link checks
    if (ext === '.html' || ext === '.htm') {
      const openScripts = (content.match(/<script\b/gi) || []).length;
      const closeScripts = (content.match(/<\/script>/gi) || []).length;
      if (openScripts !== closeScripts) {
        syntaxErrorCount += 1;
        preFindings.push({
          category: 'error',
          severity: 'critical',
          file: file.path,
          line: 1,
          title: 'Mismatched <script> tags',
          detail: `Found ${openScripts} opening <script> tag(s) and ${closeScripts} closing </script> tag(s).`,
        });
      }

      const openStyles = (content.match(/<style\b/gi) || []).length;
      const closeStyles = (content.match(/<\/style>/gi) || []).length;
      if (openStyles !== closeStyles) {
        syntaxErrorCount += 1;
        preFindings.push({
          category: 'error',
          severity: 'high',
          file: file.path,
          line: 1,
          title: 'Mismatched <style> tags',
          detail: `Found ${openStyles} opening <style> tag(s) and ${closeStyles} closing </style> tag(s).`,
        });
      }

      // Check local asset references inside HTML
      const refRegex = /<(?:script|img|source)\b[^>]*?\bsrc\s*=\s*["']([^"']+)["']|<link\b[^>]*?\bhref\s*=\s*["']([^"']+)["']/gi;
      let match: RegExpExecArray | null;
      while ((match = refRegex.exec(content)) !== null) {
        const rawRef = match[1] || match[2] || '';
        const resolved = resolveRelativeAssetPath(file.path, rawRef);
        if (resolved && !allKnownPaths.has(resolved)) {
          // Allow nested folder mismatch check by suffix if file is nested under Frontend/ etc.
          const rootSegment = file.path.includes('/') ? `${file.path.split('/')[0]}/${resolved}` : null;
          if (!rootSegment || !allKnownPaths.has(rootSegment)) {
            brokenLinkCount += 1;
            preFindings.push({
              category: 'bug',
              severity: 'medium',
              file: file.path,
              line: getLineNumberForIndex(content, match.index),
              title: `Missing local asset reference: ${rawRef}`,
              detail: `Referenced file "${rawRef}" (resolved to "${resolved}") was not found in the workspace.`,
            });
          }
        }
      }

      // target="_blank" without rel="noopener"
      const blankRegex = /<a\b([^>]*\btarget\s*=\s*["']_blank["'][^>]*)>/gi;
      let blankMatch: RegExpExecArray | null;
      while ((blankMatch = blankRegex.exec(content)) !== null) {
        const attrs = blankMatch[1] || '';
        if (!/\brel\s*=\s*["'][^"']*(?:noopener|noreferrer)[^"']*["']/i.test(attrs)) {
          securitySinkCount += 1;
          preFindings.push({
            category: 'security',
            severity: 'low',
            file: file.path,
            line: getLineNumberForIndex(content, blankMatch.index),
            title: 'External link with target="_blank" missing rel="noopener"',
            detail: 'Add rel="noopener noreferrer" to prevent tabnabbing via window.opener.',
          });
        }
      }
    }

    // 5. .env exposure inside public static web bundle
    if (baseName === '.env' || baseName.startsWith('.env.')) {
      const hasRealValues = content
        .split('\n')
        .some((l) => {
          const trimmed = l.trim();
          if (!trimmed || trimmed.startsWith('#')) return false;
          const eq = trimmed.indexOf('=');
          if (eq <= 0) return false;
          const val = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
          return Boolean(val) && !/^MY_|^YOUR_|^REPLACE_|^example/i.test(val);
        });
      if (hasRealValues) {
        secretHitsCount += 1;
        preFindings.push({
          category: 'security',
          severity: 'critical',
          file: file.path,
          line: 1,
          title: 'Environment file (.env) present in web workspace',
          detail:
            'If this workspace is deployed to static hosting or shared publicly, .env secrets can be exposed. Exclude .env files from public web bundles and keep secrets server-side.',
        });
      }
    }

    // 6. Secret pattern check across files
    for (const rule of secretRules) {
      rule.regex.lastIndex = 0;
      const m = rule.regex.exec(content);
      if (m) {
        secretHitsCount += 1;
        preFindings.push({
          category: 'security',
          severity: rule.severity,
          file: file.path,
          line: getLineNumberForIndex(content, m.index),
          title: rule.title,
          detail: rule.detail,
        });
      }
    }

    // 7. Code security sink patterns
    if (['.html', '.htm', '.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs'].includes(ext)) {
      for (const rule of sinkRules) {
        rule.regex.lastIndex = 0;
        const m = rule.regex.exec(content);
        if (m) {
          securitySinkCount += 1;
          preFindings.push({
            category: 'security',
            severity: rule.severity,
            file: file.path,
            line: getLineNumberForIndex(content, m.index),
            title: rule.title,
            detail: rule.detail,
          });
        }
      }
    }
  }

  return {
    preFindings: preFindings.slice(0, 40),
    syntaxErrorCount,
    brokenLinkCount,
    secretHitsCount,
    securitySinkCount,
  };
}

function buildNumberedCodeSnippetForPrompt(
  textFiles: AuditWorkspaceFileInput[],
  binaryFiles: AuditWorkspaceFileInput[],
): { bundleText: string; includedCount: number; omittedCount: number } {
  // Sort so HTML, JS/TS, backend/Python/C++, CSS, .env, JSON come first
  const sorted = [...textFiles].sort((a, b) => {
    const extA = path.posix.extname(a.path).toLowerCase();
    const extB = path.posix.extname(b.path).toLowerCase();
    const priA = CODE_AND_WEB_PRIORITY_EXTS.has(extA) || path.posix.basename(a.path).startsWith('.env') ? 0 : 1;
    const priB = CODE_AND_WEB_PRIORITY_EXTS.has(extB) || path.posix.basename(b.path).startsWith('.env') ? 0 : 1;
    if (priA !== priB) return priA - priB;
    return a.path.localeCompare(b.path);
  });

  const MAX_TOTAL_CHARS = 95000;
  const MAX_FILE_CHARS = 18000;
  let totalChars = 0;
  let includedCount = 0;
  let omittedCount = 0;
  const sections: string[] = [];

  if (binaryFiles.length > 0) {
    sections.push(
      `Binary / Media Assets (${binaryFiles.length}):\n` +
        binaryFiles.map((f) => `- ${f.path} (${f.mimeType || 'binary'})`).join('\n'),
    );
  }

  for (const file of sorted) {
    const raw = file.content || '';
    const lines = raw.split('\n');
    const numberedLines: string[] = [];
    let fileChars = 0;
    let truncated = false;

    for (let i = 0; i < lines.length; i += 1) {
      const formatted = `${i + 1}: ${lines[i]}`;
      if (fileChars + formatted.length > MAX_FILE_CHARS) {
        truncated = true;
        break;
      }
      numberedLines.push(formatted);
      fileChars += formatted.length + 1;
    }

    const block =
      `=== FILE: ${file.path} (${lines.length} lines) ===\n` +
      numberedLines.join('\n') +
      (truncated ? `\n... [truncated after ${numberedLines.length} lines]` : '');

    if (totalChars + block.length > MAX_TOTAL_CHARS && includedCount > 0) {
      omittedCount += 1;
      continue;
    }

    sections.push(block);
    totalChars += block.length;
    includedCount += 1;
  }

  return {
    bundleText: sections.join('\n\n'),
    includedCount,
    omittedCount,
  };
}

function sanitizeAuditFiles(rawInputFiles: AuditWorkspaceFileInput[]): AuditWorkspaceFileInput[] {
  const sanitizedFiles: AuditWorkspaceFileInput[] = [];
  const seen = new Set<string>();
  for (const rawFile of rawInputFiles) {
    if (!rawFile || typeof rawFile.path !== 'string') continue;
    const cleanPath = normalizeWorkspacePath(rawFile.path);
    if (!cleanPath || seen.has(cleanPath)) continue;
    seen.add(cleanPath);
    sanitizedFiles.push({
      path: cleanPath,
      content: typeof rawFile.content === 'string' ? rawFile.content.slice(0, 350000) : '',
      isBinary: Boolean(rawFile.isBinary),
      mimeType: typeof rawFile.mimeType === 'string' ? rawFile.mimeType : undefined,
    });
    if (sanitizedFiles.length >= 120) break;
  }

  if (sanitizedFiles.length === 0) {
    throw new AuditHttpError(400, 'Add at least one file to the workspace before running an audit.');
  }

  return sanitizedFiles;
}

export async function runWorkspacePreScan(params: {
  projectTitle: string;
  files: AuditWorkspaceFileInput[];
}): Promise<SiteAuditPreScanResult> {
  const sanitizedFiles = sanitizeAuditFiles(params.files);
  const textFiles = sanitizedFiles.filter((f) => !f.isBinary);
  const binaryFiles = sanitizedFiles.filter((f) => f.isBinary);
  const allKnownPaths = new Set(sanitizedFiles.map((f) => f.path));

  const preScan = await runDeterministicPreChecks(textFiles, allKnownPaths);

  const findings: SiteAuditFinding[] = preScan.preFindings.map((pf, idx) => ({
    id: `pre-${idx + 1}`,
    category: pf.category,
    severity: pf.severity,
    file: pf.file,
    line: pf.line,
    title: pf.title,
    description: pf.detail,
    fixGuidance:
      pf.category === 'security'
        ? 'Review this security pattern and move secrets or unsafe markup handling to a safe pattern before publishing.'
        : 'Inspect the flagged file and line in the workspace editor and resolve before publishing.',
  }));

  const hasCritical = findings.some((f) => f.severity === 'critical');
  const hasHigh = findings.some((f) => f.severity === 'high');
  const overallStatus: 'pass' | 'warning' | 'critical' = hasCritical
    ? 'critical'
    : hasHigh || findings.length > 0
      ? 'warning'
      : 'pass';

  const checksRun: SiteAuditCheckItem[] = [
    {
      name: 'Syntax & Build Parse',
      status: preScan.syntaxErrorCount > 0 ? 'fail' : 'pass',
      detail:
        preScan.syntaxErrorCount > 0
          ? `${preScan.syntaxErrorCount} syntax or parse error(s) detected.`
          : 'JSON, JS/TS, CSS braces, and HTML tags parsed cleanly.',
    },
    {
      name: 'Links & Workspace Assets',
      status: preScan.brokenLinkCount > 0 ? 'warn' : 'pass',
      detail:
        preScan.brokenLinkCount > 0
          ? `${preScan.brokenLinkCount} missing local asset reference(s).`
          : 'All local HTML asset references resolved.',
    },
    {
      name: 'Secrets & Key Exposure',
      status: preScan.secretHitsCount > 0 ? 'fail' : 'pass',
      detail:
        preScan.secretHitsCount > 0
          ? `${preScan.secretHitsCount} potential credential or .env exposure(s).`
          : 'No hardcoded API tokens or credentials spotted.',
    },
    {
      name: 'DOM & Script Sinks',
      status: preScan.securitySinkCount > 0 ? 'warn' : 'pass',
      detail:
        preScan.securitySinkCount > 0
          ? `${preScan.securitySinkCount} potentially unsafe DOM/script sink(s) detected.`
          : 'No unsafe eval, innerHTML, or javascript: links detected.',
    },
  ];

  return {
    projectTitle: params.projectTitle || 'Untitled Project',
    testedAtMs: Date.now(),
    filesTested: sanitizedFiles.length,
    binaryAssetsCount: binaryFiles.length,
    overallStatus,
    checksRun,
    findings,
  };
}

function isRetryableGeminiError(err: unknown): boolean {
  const e = err as { status?: number; code?: number; message?: string };
  const status = e?.status || e?.code;
  const msg = e?.message || '';
  return (
    status === 503 ||
    status === 502 ||
    status === 504 ||
    /UNAVAILABLE|high demand|overloaded|timed out|ECONNRESET|ETIMEDOUT/i.test(msg)
  );
}

export async function runWorkspaceAiAudit(params: {
  projectTitle: string;
  files: AuditWorkspaceFileInput[];
}): Promise<SiteAuditResult> {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new AuditHttpError(
      503,
      'Gemini AI is not configured yet. Add GEMINI_API_KEY in Settings > Secrets and try again.',
    );
  }

  const sanitizedFiles = sanitizeAuditFiles(params.files);

  const textFiles = sanitizedFiles.filter((f) => !f.isBinary);
  const binaryFiles = sanitizedFiles.filter((f) => f.isBinary);
  const allKnownPaths = new Set(sanitizedFiles.map((f) => f.path));

  const preScan = await runDeterministicPreChecks(textFiles, allKnownPaths);
  const { bundleText, includedCount, omittedCount } = buildNumberedCodeSnippetForPrompt(
    textFiles,
    binaryFiles,
  );

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      timeout: 18000,
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const candidateModels = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'] as const;
  let usedModel: string = candidateModels[0];

  const preScanSummaryText =
    preScan.preFindings.length > 0
      ? preScan.preFindings
          .map(
            (f, idx) =>
              `${idx + 1}. [${f.severity.toUpperCase()} / ${f.category}] ${f.file}:${f.line} — ${f.title}: ${f.detail}`,
          )
          .join('\n')
      : 'No automated syntax, broken-asset, or regex secret issues flagged in pre-scan.';

  const prompt = [
    `You are auditing a multi-file web project named "${params.projectTitle || 'Untitled Project'}".`,
    `Total workspace files: ${sanitizedFiles.length} (${textFiles.length} code/text files, ${binaryFiles.length} binary assets; ${includedCount} code files inspected inline${omittedCount > 0 ? `, ${omittedCount} large/extra files omitted for size` : ''}).`,
    '',
    'Automated Pre-Scan Results (verified before this prompt):',
    preScanSummaryText,
    '',
    'Full Project Files (with 1-based line numbers):',
    bundleText,
    '',
    'Instructions:',
    '1. Carefully inspect every file for real Bugs (broken logic, DOM null-dereference, broken CSS/HTML layout or event wiring, missing error handling, mismatched selectors, broken links), Errors (syntax issues, undefined symbols, invalid JSON, broken imports), Security Risks (XSS sinks like innerHTML/document.write/eval, exposed API keys or .env secrets, SQL/command injection, open redirects, unsafe target="_blank", missing input validation/auth checks on server code), and Hygiene/Accessibility issues.',
    '2. Verify and include any genuine findings from the Automated Pre-Scan above alongside deeper code/logic/security issues you find across the files.',
    '3. Cite exact workspace file paths and exact 1-based line numbers (use 1 if file-wide). Never invent files or features not present in the source above.',
    '4. Write a crisp, plain-language executive summary explaining what the website is, what parts look solid, and what issues matter most to fix first.',
    '5. Provide short, clear, actionable fixGuidance and an optional concise suggestedSnippet where helpful.',
  ].join('\n');

  try {
    let response: Awaited<ReturnType<typeof ai.models.generateContent>> | null = null;
    let lastErr: unknown = null;

    for (const candidate of candidateModels) {
      try {
        usedModel = candidate;
        response = await ai.models.generateContent({
          model: candidate,
          contents: prompt,
          config: {
            abortSignal: AbortSignal.timeout(18000),
            systemInstruction:
              'You are a principal web application engineer and application security reviewer. Perform an accurate, evidence-based audit across all provided website files. Never hallucinate files, line numbers, or vulnerabilities that do not exist in the provided code. Keep summaries direct, practical, and free of hype.',
            thinkingConfig: {
              thinkingLevel: ThinkingLevel.LOW,
            },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                overallStatus: {
                  type: Type.STRING,
                  description: 'Must be one of: "pass", "warning", "critical".',
                },
                headline: {
                  type: Type.STRING,
                  description: 'Single-sentence verdict summarizing overall site code health and security.',
                },
                summary: {
                  type: Type.STRING,
                  description: 'Clear 2-4 sentence plain-language summary of what the site builds, what works well, and top bugs or security risks.',
                },
                checksRun: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      name: { type: Type.STRING },
                      status: {
                        type: Type.STRING,
                        description: 'Must be one of: "pass", "warn", "fail".',
                      },
                      detail: { type: Type.STRING },
                    },
                    required: ['name', 'status', 'detail'],
                  },
                },
                findings: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      category: {
                        type: Type.STRING,
                        description: 'Must be one of: "security", "bug", "error", "hygiene".',
                      },
                      severity: {
                        type: Type.STRING,
                        description: 'Must be one of: "critical", "high", "medium", "low".',
                      },
                      file: { type: Type.STRING },
                      line: { type: Type.INTEGER },
                      title: { type: Type.STRING },
                      description: { type: Type.STRING },
                      fixGuidance: { type: Type.STRING },
                      suggestedSnippet: { type: Type.STRING },
                    },
                    required: ['category', 'severity', 'file', 'line', 'title', 'description', 'fixGuidance'],
                  },
                },
                priorityChecklist: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                  description: 'Up to 4 highest-impact next fixes in plain language.',
                },
              },
              required: ['overallStatus', 'headline', 'summary', 'checksRun', 'findings', 'priorityChecklist'],
            },
          },
        });
        break;
      } catch (modelErr: unknown) {
        lastErr = modelErr;
        const e = modelErr as { status?: number; code?: number; message?: string; name?: string };
        const st = e?.status || e?.code;
        const shouldFallback =
          st === 429 ||
          st === 503 ||
          isRetryableGeminiError(modelErr) ||
          /RESOURCE_EXHAUSTED|quota|TimeoutError|AbortError/i.test(`${e?.name || ''} ${e?.message || ''}`);
        if (shouldFallback && candidate !== candidateModels[candidateModels.length - 1]) {
          continue;
        }
        throw modelErr;
      }
    }

    if (!response) {
      throw lastErr || new AuditHttpError(503, 'Gemini AI did not return a response.');
    }

    const rawText = (response.text ?? '').trim();
    if (!rawText) {
      throw new AuditHttpError(502, 'Gemini AI returned an empty response. Please try again.');
    }

    let parsed: {
      overallStatus?: string;
      headline?: string;
      summary?: string;
      checksRun?: Array<{ name?: string; status?: string; detail?: string }>;
      findings?: Array<{
        category?: string;
        severity?: string;
        file?: string;
        line?: number;
        title?: string;
        description?: string;
        fixGuidance?: string;
        suggestedSnippet?: string;
      }>;
      priorityChecklist?: string[];
    };

    try {
      parsed = JSON.parse(rawText);
    } catch {
      throw new AuditHttpError(502, 'Gemini AI returned malformed audit JSON. Please re-run the test.');
    }

    const validFindings: SiteAuditFinding[] = [];
    const seenKey = new Set<string>();

    const normalizeCategory = (raw?: string): AuditCategory => {
      if (raw === 'security' || raw === 'bug' || raw === 'error' || raw === 'hygiene') return raw;
      return 'bug';
    };
    const normalizeSeverity = (raw?: string): AuditSeverity => {
      if (raw === 'critical' || raw === 'high' || raw === 'medium' || raw === 'low') return raw;
      return 'medium';
    };

    for (let idx = 0; idx < (parsed.findings || []).length; idx += 1) {
      const f = parsed.findings![idx];
      if (!f || !f.title) continue;
      const file = normalizeWorkspacePath(f.file || sanitizedFiles[0].path) || sanitizedFiles[0].path;
      const line = typeof f.line === 'number' && Number.isFinite(f.line) && f.line > 0 ? Math.floor(f.line) : 1;
      const key = `${file}:${line}:${f.title.trim().toLowerCase()}`;
      if (seenKey.has(key)) continue;
      seenKey.add(key);

      validFindings.push({
        id: `ai-${idx + 1}`,
        category: normalizeCategory(f.category),
        severity: normalizeSeverity(f.severity),
        file,
        line,
        title: f.title.trim(),
        description: (f.description || '').trim(),
        fixGuidance: (f.fixGuidance || '').trim(),
        suggestedSnippet: typeof f.suggestedSnippet === 'string' && f.suggestedSnippet.trim()
          ? f.suggestedSnippet.trim()
          : undefined,
      });
    }

    // Ensure every deterministic syntax/secret pre-scan finding is never lost
    for (let idx = 0; idx < preScan.preFindings.length; idx += 1) {
      const pf = preScan.preFindings[idx];
      const existingSameSpot = validFindings.some(
        (vf) => vf.file === pf.file && Math.abs(vf.line - pf.line) <= 2 && vf.category === pf.category,
      );
      if (!existingSameSpot) {
        validFindings.unshift({
          id: `pre-${idx + 1}`,
          category: pf.category,
          severity: pf.severity,
          file: pf.file,
          line: pf.line,
          title: pf.title,
          description: pf.detail,
          fixGuidance: 'Inspect the flagged file and line in the workspace editor and resolve before publishing.',
        });
      }
    }

    const severityRank: Record<AuditSeverity, number> = {
      critical: 0,
      high: 1,
      medium: 2,
      low: 3,
    };
    validFindings.sort((a, b) => severityRank[a.severity] - severityRank[b.severity]);

    const hasCritical = validFindings.some((f) => f.severity === 'critical' || f.severity === 'high');
    const overallStatus: 'pass' | 'warning' | 'critical' =
      parsed.overallStatus === 'critical' || hasCritical
        ? validFindings.some((f) => f.severity === 'critical')
          ? 'critical'
          : 'warning'
        : validFindings.length > 0 || parsed.overallStatus === 'warning'
          ? 'warning'
          : 'pass';

    const defaultChecks: SiteAuditCheckItem[] = [
      {
        name: 'Syntax & Build Parse',
        status: preScan.syntaxErrorCount > 0 ? 'fail' : 'pass',
        detail:
          preScan.syntaxErrorCount > 0
            ? `${preScan.syntaxErrorCount} syntax or parse error(s) detected.`
            : 'All JSON, JS/TS, CSS, and HTML tags parsed cleanly.',
      },
      {
        name: 'Links & Workspace Assets',
        status: preScan.brokenLinkCount > 0 ? 'warn' : 'pass',
        detail:
          preScan.brokenLinkCount > 0
            ? `${preScan.brokenLinkCount} missing local asset reference(s).`
            : 'All local HTML asset references resolved.',
      },
      {
        name: 'Secrets & Key Exposure',
        status: preScan.secretHitsCount > 0 ? 'fail' : 'pass',
        detail:
          preScan.secretHitsCount > 0
            ? `${preScan.secretHitsCount} potential credential or .env exposure(s).`
            : 'No hardcoded API tokens or credentials spotted.',
      },
      {
        name: 'Gemini Deep Code & Security Review',
        status: hasCritical ? 'fail' : validFindings.length > 0 ? 'warn' : 'pass',
        detail: `Reviewed ${includedCount} source file(s) with Gemini AI.`,
      },
    ];

    const modelChecks = (parsed.checksRun || [])
      .filter((c) => c && c.name && c.detail)
      .slice(0, 6)
      .map((c) => ({
        name: c.name!.trim(),
        status: (c.status === 'fail' || c.status === 'warn' || c.status === 'pass'
          ? c.status
          : 'pass') as 'pass' | 'warn' | 'fail',
        detail: c.detail!.trim(),
      }));

    return {
      projectTitle: params.projectTitle || 'Untitled Project',
      model: usedModel,
      testedAtMs: Date.now(),
      filesTested: sanitizedFiles.length,
      binaryAssetsCount: binaryFiles.length,
      overallStatus,
      headline:
        (parsed.headline || '').trim() ||
        (validFindings.length === 0
          ? 'No bugs, errors, or security issues detected.'
          : `Found ${validFindings.length} item(s) to review across ${sanitizedFiles.length} workspace files.`),
      summary: (parsed.summary || '').trim(),
      checksRun: modelChecks.length >= 2 ? modelChecks : defaultChecks,
      findings: validFindings,
      priorityChecklist: (parsed.priorityChecklist || [])
        .filter((s) => typeof s === 'string' && s.trim())
        .map((s) => s.trim())
        .slice(0, 5),
    };
  } catch (err: unknown) {
    if (err instanceof AuditHttpError) throw err;

    const e = err as { status?: number; code?: number; message?: string; name?: string };
    const status = e?.status || e?.code;
    let msg = e?.message || 'Gemini AI audit request failed.';

    try {
      const parsedErr = JSON.parse(msg) as { error?: { code?: number; message?: string; status?: string } };
      if (parsedErr?.error?.message) {
        msg = parsedErr.error.message;
      }
    } catch {
      // message is plain text
    }

    if (status === 403 || /PERMISSION_DENIED/i.test(msg)) {
      throw new AuditHttpError(
        403,
        'Gemini API permission denied. Check your GEMINI_API_KEY in Settings > Secrets.',
      );
    }
    if (status === 400 || /API_KEY_INVALID/i.test(msg)) {
      throw new AuditHttpError(
        400,
        'Gemini API key appears invalid. Update GEMINI_API_KEY in Settings > Secrets.',
      );
    }
    if (status === 429 || /RESOURCE_EXHAUSTED|quota/i.test(msg)) {
      throw new AuditHttpError(
        429,
        'Gemini AI free-tier quota limit reached. Try again later or update GEMINI_API_KEY in Settings > Secrets.',
      );
    }
    if (status === 503 || /UNAVAILABLE|high demand/i.test(msg)) {
      throw new AuditHttpError(
        503,
        'Gemini AI is temporarily busy due to high demand. Please retry in a few seconds.',
      );
    }
    if (/TimeoutError|AbortError|timed out/i.test(`${e?.name || ''} ${msg}`)) {
      throw new AuditHttpError(
        504,
        'Gemini AI took too long to respond. Please retry in a few seconds.',
      );
    }
    if (status === 404 || /NOT_FOUND/i.test(msg)) {
      throw new AuditHttpError(
        404,
        'Configured Gemini model could not be reached. Please try again.',
      );
    }

    throw new AuditHttpError(502, `Gemini AI audit failed: ${msg}`);
  }
}
