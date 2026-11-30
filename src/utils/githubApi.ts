import { GitHubRepoItem, GitHubStatus, GitHubSyncResult } from '../types';

export async function fetchGitHubStatus(): Promise<GitHubStatus> {
  const res = await fetch('/api/github/status', { credentials: 'include' });
  if (!res.ok) {
    throw new Error('Unable to check GitHub connection status.');
  }
  return res.json();
}

export async function fetchGitHubAuthUrl(): Promise<{ url?: string; error?: string; callbackUrl?: string }> {
  const res = await fetch('/api/github/auth-url', { credentials: 'include' });
  const data = await res.json();
  if (!res.ok) {
    return { error: data.error || 'GitHub OAuth is not configured.', callbackUrl: data.callbackUrl };
  }
  return { url: data.url, callbackUrl: data.callbackUrl };
}

export async function completeGitHubOAuth(handoff: string): Promise<void> {
  const res = await fetch('/api/github/complete', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'Draftline',
    },
    body: JSON.stringify({ handoff }),
  });
  if (!res.ok) {
    throw new Error('Unable to complete GitHub session.');
  }
}

export async function connectGitHubWithToken(accessToken: string): Promise<{
  connected: boolean;
  user: GitHubStatus['user'];
}> {
  const res = await fetch('/api/github/token', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'Draftline',
    },
    body: JSON.stringify({ accessToken }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Unable to connect GitHub with that token.');
  }
  return data;
}

export async function disconnectGitHub(): Promise<void> {
  const res = await fetch('/api/github/disconnect', {
    method: 'POST',
    credentials: 'include',
    headers: { 'X-Requested-With': 'Draftline' },
  });
  if (!res.ok) {
    throw new Error('Unable to disconnect GitHub.');
  }
}

export async function fetchGitHubRepos(): Promise<GitHubRepoItem[]> {
  const res = await fetch('/api/github/repos', { credentials: 'include' });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Unable to load GitHub repositories.');
  }
  return data.repos || [];
}

export async function importFromGitHubRepo(repo: string): Promise<{
  repoName: string;
  description: string;
  htmlCode: string;
  cssCode: string;
  jsCode: string;
  detectedFiles: string[];
  files?: Array<{ path: string; content: string }>;
}> {
  const res = await fetch('/api/github/import', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'Draftline',
    },
    body: JSON.stringify({ repo }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Unable to import repository.');
  }
  return data;
}

export async function pushProjectToGitHub(payload: {
  repoName: string;
  isPrivate: boolean;
  title: string;
  htmlCode: string;
  cssCode: string;
  jsCode: string;
}): Promise<{ repoUrl: string }> {
  const res = await fetch('/api/github/push', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'Draftline',
    },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Unable to push project to GitHub.');
  }
  return data;
}

export async function syncProjectToGitHub(payload: {
  mode: 'existing' | 'new';
  repoFullName?: string;
  newRepoName?: string;
  isPrivate?: boolean;
  branch?: string;
  targetDir?: string;
  commitMessage?: string;
  includeHostingConfigs?: boolean;
  enableGitHubPages?: boolean;
  title: string;
  htmlCode: string;
  cssCode: string;
  jsCode: string;
  files?: Array<{ path: string; content: string }>;
}): Promise<GitHubSyncResult> {
  const res = await fetch('/api/github/sync', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'Draftline',
    },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Unable to sync modifications to GitHub.');
  }
  return data;
}

