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
  const res = await fetch('/api/deploy/netlify/deploy', {
    method: 'POST',
    credentials: 'include',
    headers: JSON_HEADERS,
    body: JSON.stringify(payload),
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
  const res = await fetch('/api/deploy/vercel/deploy', {
    method: 'POST',
    credentials: 'include',
    headers: JSON_HEADERS,
    body: JSON.stringify(payload),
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
  const res = await fetch('/api/deploy/cloudflare/deploy', {
    method: 'POST',
    credentials: 'include',
    headers: JSON_HEADERS,
    body: JSON.stringify(payload),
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
  const res = await fetch('/api/deploy/firebase/deploy', {
    method: 'POST',
    credentials: 'include',
    headers: JSON_HEADERS,
    body: JSON.stringify(payload),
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
  const res = await fetch('/api/deploy/hostinger/deploy', {
    method: 'POST',
    credentials: 'include',
    headers: JSON_HEADERS,
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Hostinger upload failed.');
  }
  return data;
}
