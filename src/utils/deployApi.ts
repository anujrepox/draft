import {
  CloudflareProjectItem,
  DeployProvider,
  DeployResult,
  DeployStatusResponse,
  FirebaseSiteItem,
  NetlifySiteItem,
  VercelProjectItem,
  WorkspaceFile,
} from '../types';

const JSON_HEADERS = {
  'Content-Type': 'application/json',
  'X-Requested-With': 'Draftline',
};

const INLINE_DEPLOY_DATAURL_THRESHOLD = 6_000_000;
const DEPLOY_CHUNK_BYTES = 4 * 1024 * 1024;

async function deployDataUrlToBlob(dataUrl: string): Promise<Blob> {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx !== -1 && dataUrl.slice(0, commaIdx).includes(';base64')) {
    const res = await fetch(dataUrl);
    return res.blob();
  }
  return new Blob([dataUrl], { type: 'application/octet-stream' });
}

async function prepareChunkedDeployPayload(files?: WorkspaceFile[]): Promise<{
  files?: Array<WorkspaceFile & { stagedBinary?: boolean }>;
  stagedAssetToken?: string;
}> {
  if (!files || files.length === 0) return { files };

  const largeBinaries = files.filter(
    (f) => f.isBinary && f.dataUrl && f.dataUrl.length > INLINE_DEPLOY_DATAURL_THRESHOLD,
  );
  if (largeBinaries.length === 0) {
    return { files };
  }

  const stageRes = await fetch('/api/deploy/stage-init', {
    method: 'POST',
    credentials: 'include',
    headers: JSON_HEADERS,
    body: JSON.stringify({ count: largeBinaries.length }),
  });
  const stageJson = (await stageRes.json().catch(() => ({}))) as {
    stagingToken?: string;
    error?: string;
  };
  if (!stageRes.ok || !stageJson.stagingToken) {
    throw new Error(stageJson.error || 'Unable to initialize chunked asset upload for deployment.');
  }

  const token = stageJson.stagingToken;
  const stagedSet = new Set<string>();

  for (const file of largeBinaries) {
    if (!file.dataUrl) continue;
    const blob = await deployDataUrlToBlob(file.dataUrl);
    const totalChunks = Math.max(1, Math.ceil(blob.size / DEPLOY_CHUNK_BYTES));
    for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex++) {
      const start = chunkIndex * DEPLOY_CHUNK_BYTES;
      const end = Math.min(blob.size, start + DEPLOY_CHUNK_BYTES);
      const sliceBuf = await blob.slice(start, end).arrayBuffer();
      const qs = new URLSearchParams({
        token,
        path: file.path,
        chunkIndex: String(chunkIndex),
        totalChunks: String(totalChunks),
      });
      const chunkRes = await fetch(`/api/deploy/upload-chunk?${qs.toString()}`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/octet-stream',
          'X-Requested-With': 'Draftline',
        },
        body: sliceBuf,
      });
      if (!chunkRes.ok) {
        const chunkErr = (await chunkRes.json().catch(() => ({}))) as { error?: string };
        throw new Error(chunkErr.error || `Failed uploading large asset "${file.path}" for deploy.`);
      }
    }
    stagedSet.add(file.path);
  }

  return {
    stagedAssetToken: token,
    files: files.map((f) =>
      stagedSet.has(f.path)
        ? {
            path: f.path,
            content: '',
            isBinary: true,
            mimeType: f.mimeType,
            stagedBinary: true,
          }
        : f,
    ),
  };
}

export async function fetchDeployStatus(): Promise<DeployStatusResponse> {
  const res = await fetch('/api/deploy/status', { credentials: 'include' });
  if (!res.ok) {
    throw new Error('Unable to load hosting connection status.');
  }
  return res.json();
}

export async function disconnectDeployProvider(provider: DeployProvider): Promise<void> {
  const res = await fetch(`/api/deploy/${provider}/disconnect`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'X-Requested-With': 'Draftline' },
  });
  if (!res.ok) {
    throw new Error(`Unable to disconnect ${provider}.`);
  }
}

export async function fetchNetlifyAuthUrl(): Promise<{
  url?: string;
  callbackUrl?: string;
  error?: string;
}> {
  const res = await fetch('/api/deploy/netlify/auth-url', { credentials: 'include' });
  const data = await res.json();
  if (!res.ok) {
    return { error: data.error, callbackUrl: data.callbackUrl };
  }
  return { url: data.url };
}

export async function connectNetlifyToken(accessToken: string): Promise<void> {
  const res = await fetch('/api/deploy/netlify/token', {
    method: 'POST',
    credentials: 'include',
    headers: JSON_HEADERS,
    body: JSON.stringify({ accessToken }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Unable to verify Netlify Personal Access Token.');
  }
}

export async function fetchNetlifySites(): Promise<NetlifySiteItem[]> {
  const res = await fetch('/api/deploy/netlify/sites', { credentials: 'include' });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Unable to load Netlify sites.');
  }
  return data.sites || [];
}

export async function deployToNetlify(payload: {
  mode: 'existing' | 'new';
  siteId?: string;
  siteName?: string;
  title: string;
  htmlCode: string;
  cssCode: string;
  jsCode: string;
  files?: WorkspaceFile[];
  customDomain?: string;
}): Promise<DeployResult> {
  const prepared = await prepareChunkedDeployPayload(payload.files);
  const res = await fetch('/api/deploy/netlify/deploy', {
    method: 'POST',
    credentials: 'include',
    headers: JSON_HEADERS,
    body: JSON.stringify({
      ...payload,
      files: prepared.files,
      stagedAssetToken: prepared.stagedAssetToken,
    }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Netlify deployment failed.');
  }
  return data;
}

export async function connectVercelToken(accessToken: string): Promise<void> {
  const res = await fetch('/api/deploy/vercel/token', {
    method: 'POST',
    credentials: 'include',
    headers: JSON_HEADERS,
    body: JSON.stringify({ accessToken }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Unable to verify Vercel Access Token.');
  }
}

export async function fetchVercelProjects(): Promise<VercelProjectItem[]> {
  const res = await fetch('/api/deploy/vercel/projects', { credentials: 'include' });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Unable to load Vercel projects.');
  }
  return data.projects || [];
}

export async function deployToVercel(payload: {
  projectName: string;
  title: string;
  htmlCode: string;
  cssCode: string;
  jsCode: string;
  files?: WorkspaceFile[];
  customDomain?: string;
}): Promise<DeployResult> {
  const prepared = await prepareChunkedDeployPayload(payload.files);
  const res = await fetch('/api/deploy/vercel/deploy', {
    method: 'POST',
    credentials: 'include',
    headers: JSON_HEADERS,
    body: JSON.stringify({
      ...payload,
      files: prepared.files,
      stagedAssetToken: prepared.stagedAssetToken,
    }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Vercel deployment failed.');
  }
  return data;
}

export async function connectCloudflare(accountId: string, apiToken: string): Promise<void> {
  const res = await fetch('/api/deploy/cloudflare/connect', {
    method: 'POST',
    credentials: 'include',
    headers: JSON_HEADERS,
    body: JSON.stringify({ accountId, apiToken }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Unable to verify Cloudflare credentials.');
  }
}

export async function fetchCloudflareProjects(): Promise<CloudflareProjectItem[]> {
  const res = await fetch('/api/deploy/cloudflare/projects', { credentials: 'include' });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Unable to load Cloudflare Pages projects.');
  }
  return data.projects || [];
}

export async function deployToCloudflare(payload: {
  projectName: string;
  title: string;
  htmlCode: string;
  cssCode: string;
  jsCode: string;
  files?: WorkspaceFile[];
  customDomain?: string;
}): Promise<DeployResult> {
  const prepared = await prepareChunkedDeployPayload(payload.files);
  const res = await fetch('/api/deploy/cloudflare/deploy', {
    method: 'POST',
    credentials: 'include',
    headers: JSON_HEADERS,
    body: JSON.stringify({
      ...payload,
      files: prepared.files,
      stagedAssetToken: prepared.stagedAssetToken,
    }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Cloudflare Pages deployment failed.');
  }
  return data;
}

export async function connectFirebaseHosting(accessToken: string, email?: string): Promise<void> {
  const res = await fetch('/api/deploy/firebase/connect', {
    method: 'POST',
    credentials: 'include',
    headers: JSON_HEADERS,
    body: JSON.stringify({ accessToken, email }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Unable to verify Firebase Hosting token.');
  }
}

export async function fetchFirebaseSites(): Promise<FirebaseSiteItem[]> {
  const res = await fetch('/api/deploy/firebase/sites', { credentials: 'include' });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Unable to list Firebase Hosting sites.');
  }
  return data.sites || [];
}

export async function deployToFirebase(payload: {
  siteId: string;
  title: string;
  htmlCode: string;
  cssCode: string;
  jsCode: string;
  files?: WorkspaceFile[];
  customDomain?: string;
}): Promise<DeployResult> {
  const prepared = await prepareChunkedDeployPayload(payload.files);
  const res = await fetch('/api/deploy/firebase/deploy', {
    method: 'POST',
    credentials: 'include',
    headers: JSON_HEADERS,
    body: JSON.stringify({
      ...payload,
      files: prepared.files,
      stagedAssetToken: prepared.stagedAssetToken,
    }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Firebase Hosting deployment failed.');
  }
  return data;
}

export async function connectHostinger(payload: {
  host: string;
  port: number;
  username: string;
  password: string;
  remoteDir: string;
  siteUrl?: string;
}): Promise<void> {
  const res = await fetch('/api/deploy/hostinger/connect', {
    method: 'POST',
    credentials: 'include',
    headers: JSON_HEADERS,
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Unable to connect to Hostinger FTP server.');
  }
}

export async function deployToHostinger(payload: {
  remoteDir?: string;
  siteUrl?: string;
  title: string;
  htmlCode: string;
  cssCode: string;
  jsCode: string;
  files?: WorkspaceFile[];
  customDomain?: string;
}): Promise<DeployResult> {
  const prepared = await prepareChunkedDeployPayload(payload.files);
  const res = await fetch('/api/deploy/hostinger/deploy', {
    method: 'POST',
    credentials: 'include',
    headers: JSON_HEADERS,
    body: JSON.stringify({
      ...payload,
      files: prepared.files,
      stagedAssetToken: prepared.stagedAssetToken,
    }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Hostinger upload failed.');
  }
  return data;
}
