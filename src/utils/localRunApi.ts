import { WorkspaceFile } from '../types';

export interface LocalServeResponse {
  token: string;
  previewUrl: string;
  fileCount: number;
  entryHtmlPath: string;
}

export interface LocalExecuteResponse {
  ok: boolean;
  exitCode: number | null;
  timedOut: boolean;
  stdout: string;
  stderr: string;
  durationMs: number;
  entryPath: string;
}

export async function serveWorkspaceLocally(params: {
  files: WorkspaceFile[];
  entryPath?: string | null;
  token?: string | null;
}): Promise<LocalServeResponse> {
  const res = await fetch('/api/local-run/serve', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'Draftline',
    },
    body: JSON.stringify({
      token: params.token || undefined,
      entryPath: params.entryPath || undefined,
      files: params.files.map((f) => ({
        path: f.path,
        content: f.isBinary ? '' : f.content,
        isBinary: Boolean(f.isBinary),
        dataUrl: f.dataUrl,
      })),
    }),
  });

  const data = (await res.json().catch(() => ({}))) as Partial<LocalServeResponse> & {
    error?: string;
  };
  if (!res.ok || !data.token || !data.previewUrl) {
    throw new Error(data.error || 'Failed to start local Node.js file server.');
  }
  return data as LocalServeResponse;
}

export async function executeWorkspaceNodeFile(params: {
  files: WorkspaceFile[];
  entryPath: string;
}): Promise<LocalExecuteResponse> {
  const res = await fetch('/api/local-run/execute', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'Draftline',
    },
    body: JSON.stringify({
      entryPath: params.entryPath,
      files: params.files
        .filter((f) => !f.isBinary)
        .map((f) => ({
          path: f.path,
          content: f.content,
          isBinary: false,
        })),
    }),
  });

  const data = (await res.json().catch(() => ({}))) as Partial<LocalExecuteResponse> & {
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || 'Failed to execute file on Node.js server.');
  }
  return data as LocalExecuteResponse;
}
