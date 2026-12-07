import { WorkspaceFile } from '../types';

export type AuditSeverity = 'critical' | 'high' | 'medium' | 'low';
export type AuditCategory = 'security' | 'bug' | 'error' | 'hygiene';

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

export interface SiteAuditPreScanReport {
  projectTitle: string;
  testedAtMs: number;
  filesTested: number;
  binaryAssetsCount: number;
  overallStatus: 'pass' | 'warning' | 'critical';
  checksRun: SiteAuditCheckItem[];
  findings: SiteAuditFinding[];
}

export interface SiteAuditReport {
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

async function postAuditEndpoint<T>(
  endpoint: string,
  params: {
    projectTitle: string;
    files: WorkspaceFile[];
    signal?: AbortSignal;
  },
): Promise<T> {
  const compactFiles = params.files.map((f) => ({
    path: f.path,
    content: f.isBinary ? '' : f.content,
    isBinary: Boolean(f.isBinary),
    mimeType: f.mimeType,
  }));

  const response = await fetch(endpoint, {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'Draftline',
    },
    body: JSON.stringify({
      projectTitle: params.projectTitle,
      files: compactFiles,
    }),
    signal: params.signal,
  });

  const rawText = await response.text();
  let payload: (T & { error?: string }) | { error?: string } | null = null;
  if (rawText) {
    try {
      payload = JSON.parse(rawText) as (T & { error?: string }) | { error?: string };
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const message =
      payload && 'error' in payload && typeof payload.error === 'string' && payload.error.trim()
        ? payload.error
        : `Website audit failed (HTTP ${response.status}).`;
    throw new Error(message);
  }

  if (!payload) {
    if (response.url.includes('__cookie_check') || /^\s*</.test(rawText)) {
      throw new Error('Preview session check interrupted the audit request. Reload the page and try again.');
    }
    throw new Error('Server returned an unexpected audit response. Please retry.');
  }

  return payload as T;
}

export async function runWorkspacePreScanCheck(params: {
  projectTitle: string;
  files: WorkspaceFile[];
  signal?: AbortSignal;
}): Promise<SiteAuditPreScanReport> {
  return postAuditEndpoint<SiteAuditPreScanReport>('/api/workspace/audit/prescan', params);
}

export async function runWorkspaceSiteAudit(params: {
  projectTitle: string;
  files: WorkspaceFile[];
  signal?: AbortSignal;
}): Promise<SiteAuditReport> {
  return postAuditEndpoint<SiteAuditReport>('/api/workspace/audit', params);
}
