import React, { useEffect, useState } from 'react';
import {
  X,
  Check,
  ExternalLink,
  RefreshCw,
  Rocket,
  Copy,
  Globe,
  Download,
} from 'lucide-react';
import { GoogleAuthProvider, signInWithPopup } from 'firebase/auth';
import { auth } from '../firebase';
import {
  CloudflareProjectItem,
  DeployProvider,
  DeployResult,
  DeployStatusResponse,
  FirebaseSiteItem,
  NetlifySiteItem,
  ProjectItem,
  VercelProjectItem,
  WorkspaceFile,
} from '../types';
import {
  connectCloudflare,
  connectFirebaseHosting,
  connectHostinger,
  connectNetlifyToken,
  connectVercelToken,
  deployToCloudflare,
  deployToFirebase,
  deployToHostinger,
  deployToNetlify,
  deployToVercel,
  disconnectDeployProvider,
  fetchCloudflareProjects,
  fetchFirebaseSites,
  fetchNetlifyAuthUrl,
  fetchNetlifySites,
  fetchVercelProjects,
} from '../utils/deployApi';
import { downloadHostingerZip, slugify } from '../utils/zipDownload';
import { prebundleWorkspaceFilesForStaticDeploy } from '../utils/clientPreviewBundler';
import { ProviderLogo } from './ProviderLogos';

interface DeployModalProps {
  isOpen: boolean;
  initialProvider?: DeployProvider;
  project: ProjectItem | null;
  htmlCode: string;
  cssCode: string;
  jsCode: string;
  files?: WorkspaceFile[];
  customDomain?: string;
  deployStatus: DeployStatusResponse | null;
  onRefreshStatus: () => Promise<void>;
  onDeployed?: (result: DeployResult) => void;
  onClose: () => void;
}

export const DeployModal: React.FC<DeployModalProps> = ({
  isOpen,
  initialProvider = 'netlify',
  project,
  htmlCode,
  cssCode,
  jsCode,
  files,
  customDomain,
  deployStatus,
  onRefreshStatus,
  onDeployed,
  onClose,
}) => {
  const [provider, setProvider] = useState<DeployProvider>(initialProvider);
  const [error, setError] = useState<string | null>(null);
  const [deploying, setDeploying] = useState(false);
  const [deployStage, setDeployStage] = useState<string | null>(null);
  const [lastDeployFailed, setLastDeployFailed] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [result, setResult] = useState<DeployResult | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);

  // Netlify state
  const [nfTokenInput, setNfTokenInput] = useState('');
  const [nfShowTokenForm, setNfShowTokenForm] = useState(false);
  const [nfSites, setNfSites] = useState<NetlifySiteItem[]>([]);
  const [nfLoadingSites, setNfLoadingSites] = useState(false);
  const [nfMode, setNfMode] = useState<'new' | 'existing'>('new');
  const [nfSelectedSiteId, setNfSelectedSiteId] = useState('');
  const [nfNewSiteName, setNfNewSiteName] = useState('');

  // Vercel state
  const [vcTokenInput, setVcTokenInput] = useState('');
  const [vcProjects, setVcProjects] = useState<VercelProjectItem[]>([]);
  const [vcLoadingProjects, setVcLoadingProjects] = useState(false);
  const [vcProjectName, setVcProjectName] = useState('');

  // Cloudflare state
  const [cfAccountId, setCfAccountId] = useState('');
  const [cfApiToken, setCfApiToken] = useState('');
  const [cfProjects, setCfProjects] = useState<CloudflareProjectItem[]>([]);
  const [cfLoadingProjects, setCfLoadingProjects] = useState(false);
  const [cfProjectName, setCfProjectName] = useState('');

  // Firebase Hosting state
  const [fbTokenInput, setFbTokenInput] = useState('');
  const [fbShowManualToken, setFbShowManualToken] = useState(false);
  const [fbSites, setFbSites] = useState<FirebaseSiteItem[]>([]);
  const [fbLoadingSites, setFbLoadingSites] = useState(false);
  const [fbSiteId, setFbSiteId] = useState('');

  // Hostinger FTP/FTPS state
  const [hgHost, setHgHost] = useState('');
  const [hgPort, setHgPort] = useState('21');
  const [hgUsername, setHgUsername] = useState('');
  const [hgPassword, setHgPassword] = useState('');
  const [hgRemoteDir, setHgRemoteDir] = useState('public_html');
  const [hgSiteUrl, setHgSiteUrl] = useState('');

  useEffect(() => {
    if (!isOpen || !project) return;
    setProvider(initialProvider);
    setError(null);
    setLastDeployFailed(false);
    setResult(null);
    setCopiedUrl(false);
    const defaultSlug =
      slugify(project.slug || project.title).slice(0, 40) || 'lostatom-site';
    setCfProjectName(defaultSlug);
    setVcProjectName(defaultSlug);
    setNfNewSiteName(`${defaultSlug}-${Math.floor(100 + Math.random() * 900)}`);
    if (deployStatus?.hostinger.remoteDir) setHgRemoteDir(deployStatus.hostinger.remoteDir);
    if (deployStatus?.hostinger.siteUrl) setHgSiteUrl(deployStatus.hostinger.siteUrl);
  }, [isOpen, project, initialProvider]);

  const loadNetlifySites = async () => {
    setNfLoadingSites(true);
    try {
      const list = await fetchNetlifySites();
      setNfSites(list);
      if (list.length > 0 && !nfSelectedSiteId) {
        setNfSelectedSiteId(list[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Netlify sites.');
    } finally {
      setNfLoadingSites(false);
    }
  };

  const loadVercelProjects = async () => {
    setVcLoadingProjects(true);
    try {
      const list = await fetchVercelProjects();
      setVcProjects(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Vercel projects.');
    } finally {
      setVcLoadingProjects(false);
    }
  };

  const loadCloudflareProjects = async () => {
    setCfLoadingProjects(true);
    try {
      const list = await fetchCloudflareProjects();
      setCfProjects(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Cloudflare Pages projects.');
    } finally {
      setCfLoadingProjects(false);
    }
  };

  const loadFirebaseSites = async () => {
    setFbLoadingSites(true);
    try {
      const list = await fetchFirebaseSites();
      setFbSites(list);
      if (list.length > 0 && !fbSiteId) {
        setFbSiteId(list[0].siteId);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Firebase Hosting sites.');
    } finally {
      setFbLoadingSites(false);
    }
  };

  useEffect(() => {
    if (!isOpen || !deployStatus) return;
    if (provider === 'netlify' && deployStatus.netlify.connected) {
      loadNetlifySites();
    } else if (provider === 'vercel' && deployStatus.vercel.connected) {
      loadVercelProjects();
    } else if (provider === 'cloudflare' && deployStatus.cloudflare.connected) {
      loadCloudflareProjects();
    } else if (provider === 'firebase' && deployStatus.firebase.connected) {
      loadFirebaseSites();
    }
  }, [
    isOpen,
    provider,
    deployStatus?.netlify.connected,
    deployStatus?.vercel.connected,
    deployStatus?.cloudflare.connected,
    deployStatus?.firebase.connected,
  ]);

  if (!isOpen || !project) return null;

  const handleDisconnect = async (target: DeployProvider) => {
    setError(null);
    try {
      await disconnectDeployProvider(target);
      await onRefreshStatus();
      if (target === 'netlify') setNfSites([]);
      if (target === 'vercel') setVcProjects([]);
      if (target === 'cloudflare') setCfProjects([]);
      if (target === 'firebase') setFbSites([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to disconnect.');
    }
  };

  const handleNetlifyOAuth = async () => {
    setError(null);
    try {
      const data = await fetchNetlifyAuthUrl();
      if (!data.url) {
        setNfShowTokenForm(true);
        setError(data.error || 'Connect with a Netlify Personal Access Token below.');
        return;
      }
      const popup = window.open(data.url, 'netlify_oauth_popup', 'width=600,height=700');
      if (!popup) {
        setError('Please allow popups for this site to sign in with Netlify.');
      }
    } catch {
      setError('Unable to start Netlify sign-in.');
    }
  };

  const handleConnectNetlifyToken = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setConnecting(true);
    try {
      await connectNetlifyToken(nfTokenInput.trim());
      setNfTokenInput('');
      setNfShowTokenForm(false);
      await onRefreshStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to connect Netlify.');
    } finally {
      setConnecting(false);
    }
  };

  const handleConnectVercel = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setConnecting(true);
    try {
      await connectVercelToken(vcTokenInput.trim());
      setVcTokenInput('');
      await onRefreshStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to connect Vercel.');
    } finally {
      setConnecting(false);
    }
  };

  const handleConnectCloudflare = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setConnecting(true);
    try {
      await connectCloudflare(cfAccountId.trim(), cfApiToken.trim());
      setCfApiToken('');
      await onRefreshStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to connect Cloudflare Pages.');
    } finally {
      setConnecting(false);
    }
  };

  const handleConnectFirebaseGoogle = async () => {
    setError(null);
    setConnecting(true);
    try {
      const hostingProvider = new GoogleAuthProvider();
      hostingProvider.addScope('https://www.googleapis.com/auth/firebase.hosting');
      hostingProvider.addScope('https://www.googleapis.com/auth/firebase.readonly');
      hostingProvider.setCustomParameters({ prompt: 'consent select_account' });

      const credResult = await signInWithPopup(auth, hostingProvider);
      const oauthCred = GoogleAuthProvider.credentialFromResult(credResult);
      const accessToken = oauthCred?.accessToken;
      if (!accessToken) {
        throw new Error('Google sign-in did not return a Hosting access token. Try pasting a token below.');
      }
      await connectFirebaseHosting(accessToken, credResult.user.email || undefined);
      await onRefreshStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Firebase Hosting authorization was cancelled.');
    } finally {
      setConnecting(false);
    }
  };

  const handleConnectFirebaseManualToken = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setConnecting(true);
    try {
      await connectFirebaseHosting(fbTokenInput.trim());
      setFbTokenInput('');
      setFbShowManualToken(false);
      await onRefreshStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to connect Firebase Hosting token.');
    } finally {
      setConnecting(false);
    }
  };

  const handleConnectHostinger = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setConnecting(true);
    try {
      await connectHostinger({
        host: hgHost.trim(),
        port: Number(hgPort) || 21,
        username: hgUsername.trim(),
        password: hgPassword,
        remoteDir: hgRemoteDir.trim() || 'public_html',
        siteUrl: hgSiteUrl.trim() || undefined,
      });
      setHgPassword('');
      await onRefreshStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to connect to Hostinger FTP server.');
    } finally {
      setConnecting(false);
    }
  };

  const runDeploy = async () => {
    const providerLabel =
      provider === 'netlify'
        ? 'Netlify'
        : provider === 'vercel'
          ? 'Vercel'
          : provider === 'cloudflare'
            ? 'Cloudflare Pages'
            : provider === 'firebase'
              ? 'Firebase Hosting'
              : 'Hostinger';

    if (provider === 'netlify' && nfMode === 'existing' && !nfSelectedSiteId) {
      setError('Select an existing Netlify site or switch to "Create New Site".');
      return;
    }
    if (provider === 'vercel' && !vcProjectName.trim()) {
      setError('Enter a Vercel project name before deploying.');
      return;
    }
    if (provider === 'cloudflare' && !cfProjectName.trim()) {
      setError('Enter a Cloudflare Pages project name before deploying.');
      return;
    }
    if (provider === 'firebase' && !fbSiteId.trim()) {
      setError('Enter or select a Firebase Hosting Site ID before deploying.');
      return;
    }

    setError(null);
    setLastDeployFailed(false);
    setDeploying(true);
    setDeployStage(`Preparing files for ${providerLabel}...`);
    try {
      const executeProviderDeploy = async (deployFiles?: WorkspaceFile[]): Promise<DeployResult> => {
        const sharedDomain = customDomain?.trim() || undefined;
        if (provider === 'netlify') {
          return deployToNetlify({
            mode: nfMode,
            siteId: nfMode === 'existing' ? nfSelectedSiteId : undefined,
            siteName: nfMode === 'new' ? nfNewSiteName.trim() : undefined,
            title: project.title,
            htmlCode,
            cssCode,
            jsCode,
            files: deployFiles,
            customDomain: sharedDomain,
          });
        }
        if (provider === 'vercel') {
          return deployToVercel({
            projectName: vcProjectName.trim().toLowerCase(),
            title: project.title,
            htmlCode,
            cssCode,
            jsCode,
            files: deployFiles,
            customDomain: sharedDomain,
          });
        }
        if (provider === 'cloudflare') {
          return deployToCloudflare({
            projectName: cfProjectName.trim().toLowerCase(),
            title: project.title,
            htmlCode,
            cssCode,
            jsCode,
            files: deployFiles,
            customDomain: sharedDomain,
          });
        }
        if (provider === 'firebase') {
          return deployToFirebase({
            siteId: fbSiteId.trim().toLowerCase(),
            title: project.title,
            htmlCode,
            cssCode,
            jsCode,
            files: deployFiles,
            customDomain: sharedDomain,
          });
        }
        return deployToHostinger({
          remoteDir: hgRemoteDir.trim() || undefined,
          siteUrl: hgSiteUrl.trim() || undefined,
          title: project.title,
          htmlCode,
          cssCode,
          jsCode,
          files: deployFiles,
          customDomain: sharedDomain,
        });
      };

      const sharedFiles = files && files.length > 0 ? files : undefined;
      let deployed: DeployResult;
      try {
        setDeployStage(`Uploading build to ${providerLabel}...`);
        deployed = await executeProviderDeploy(sharedFiles);
      } catch (firstErr) {
        if (
          sharedFiles &&
          firstErr instanceof Error &&
          firstErr.message.includes('CLIENT_BUNDLE_REQUIRED')
        ) {
          setDeployStage('Bundling TypeScript/React app...');
          const bundledFiles = await prebundleWorkspaceFilesForStaticDeploy(sharedFiles, htmlCode);
          setDeployStage(`Uploading bundled app to ${providerLabel}...`);
          deployed = await executeProviderDeploy(bundledFiles);
        } else {
          throw firstErr;
        }
      }
      setDeployStage('Finalizing live URL...');
      setResult(deployed);
      setLastDeployFailed(false);
      onDeployed?.(deployed);
      await onRefreshStatus().catch(() => undefined);
    } catch (err) {
      setLastDeployFailed(true);
      setError(err instanceof Error ? err.message : 'Deployment failed. Please retry.');
    } finally {
      setDeploying(false);
      setDeployStage(null);
    }
  };

  const handleDeploy = async (e: React.FormEvent) => {
    e.preventDefault();
    await runDeploy();
  };

  const handleCopyUrl = (url: string) => {
    navigator.clipboard?.writeText(url).then(() => {
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2000);
    });
  };

  const netlifyConnected = Boolean(deployStatus?.netlify.connected);
  const vercelConnected = Boolean(deployStatus?.vercel?.connected);
  const cloudflareConnected = Boolean(deployStatus?.cloudflare.connected);
  const firebaseConnected = Boolean(deployStatus?.firebase.connected);
  const hostingerConnected = Boolean(deployStatus?.hostinger?.connected);

  const isBlackSurface =
    typeof document !== 'undefined' && document.documentElement.dataset.darkSurface === 'black';

  return (
    <div
      className="fixed inset-0 z-60 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Deploy website build"
    >
      <div
        className={`w-full max-w-2xl max-h-[92vh] flex flex-col border rounded-2xl shadow-2xl overflow-hidden ${
          isBlackSurface
            ? 'bg-white dark:bg-[#08080a] border-zinc-200 dark:border-white/[0.1]'
            : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800'
        }`}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-200 dark:border-white/[0.08] shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-lg border border-zinc-200 dark:border-white/[0.1] bg-zinc-50 dark:bg-white/[0.03] flex items-center justify-center shrink-0">
              <Rocket className="w-4 h-4 text-zinc-950 dark:text-zinc-100" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-zinc-950 dark:text-zinc-100">
                Deploy Live Build
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 truncate">
                Publish <span className="font-medium text-zinc-900 dark:text-zinc-200">{project.title}</span> to a hosting provider.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close deploy dialog"
            className="p-1.5 text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 rounded-lg hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 5-Host Provider Switcher */}
        <div className="px-5 flex items-center gap-5 overflow-x-auto border-b border-zinc-200 dark:border-white/[0.08] shrink-0">
          {(
            [
              { id: 'netlify', label: 'Netlify', connected: netlifyConnected },
              { id: 'vercel', label: 'Vercel', connected: vercelConnected },
              { id: 'cloudflare', label: 'Cloudflare', connected: cloudflareConnected },
              { id: 'firebase', label: 'Firebase', connected: firebaseConnected },
              { id: 'hostinger', label: 'Hostinger', connected: hostingerConnected },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setProvider(tab.id);
                setError(null);
                setLastDeployFailed(false);
                setResult(null);
              }}
              className={`py-2.5 text-xs font-medium border-b-2 -mb-px transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                provider === tab.id
                  ? 'border-zinc-950 dark:border-white text-zinc-950 dark:text-white'
                  : 'border-transparent text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              <ProviderLogo
                provider={tab.id}
                className="w-3.5 h-3.5 shrink-0"
              />
              <span>{tab.label}</span>
              {tab.connected && (
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" aria-label="Connected" />
              )}
            </button>
          ))}
        </div>

        <div className="p-5 space-y-4 overflow-y-auto">
          {error && (
            <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 space-y-2">
              <p className="leading-relaxed break-words">{error}</p>
              {lastDeployFailed && (
                <button
                  type="button"
                  disabled={deploying}
                  onClick={() => void runDeploy()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded-md border border-red-300 dark:border-red-800/80 bg-white/80 dark:bg-red-950/60 text-red-700 dark:text-red-200 hover:bg-red-100/70 dark:hover:bg-red-900/40 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3 h-3 ${deploying ? 'animate-spin' : ''}`} />
                  <span>Retry Deploy</span>
                </button>
              )}
            </div>
          )}
          {deploying && deployStage && (
            <div className="px-3 py-2 rounded-lg bg-zinc-50 dark:bg-white/[0.04] border border-zinc-200 dark:border-white/[0.08] flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300">
              <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0 text-zinc-500" />
              <span>{deployStage}</span>
            </div>
          )}

          {result ? (
            <div className="space-y-5">
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-full bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-center shrink-0 mt-0.5">
                  <Check className="w-4 h-4 text-emerald-500" />
                </div>
                <div className="min-w-0">
                  <h4 className="text-sm font-semibold text-zinc-950 dark:text-zinc-100">
                    Deployment live
                  </h4>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                    Published cleanly to {result.targetName}.
                  </p>
                </div>
              </div>

              <div
                className={`flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg border ${
                  isBlackSurface
                    ? 'bg-zinc-50 dark:bg-black border-zinc-200 dark:border-white/[0.12]'
                    : 'bg-zinc-50 dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Globe className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  <a
                    href={result.liveUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs font-mono text-zinc-950 dark:text-zinc-100 hover:underline truncate"
                  >
                    {result.liveUrl}
                  </a>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopyUrl(result.liveUrl)}
                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/[0.08] rounded transition-colors cursor-pointer shrink-0"
                >
                  {copiedUrl ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedUrl ? 'Copied' : 'Copy'}</span>
                </button>
              </div>

              <dl className="divide-y divide-zinc-200 dark:divide-white/[0.08] border-y border-zinc-200 dark:border-white/[0.08] text-xs">
                <div className="py-2.5 flex items-center justify-between gap-4">
                  <dt className="text-zinc-500 dark:text-zinc-400">Provider</dt>
                  <dd className="font-medium capitalize text-zinc-950 dark:text-zinc-100">
                    {result.provider}
                  </dd>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-4">
                  <dt className="text-zinc-500 dark:text-zinc-400">Target</dt>
                  <dd className="font-mono text-zinc-950 dark:text-zinc-100 truncate">
                    {result.targetName}
                  </dd>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-4">
                  <dt className="text-zinc-500 dark:text-zinc-400">Files</dt>
                  <dd className="font-mono tabular-nums text-zinc-950 dark:text-zinc-100">
                    {result.deployedFiles.length}{' '}
                    {result.deployedFiles.length === 1 ? 'file' : 'files'} uploaded
                  </dd>
                </div>
              </dl>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setResult(null)}
                  className="h-9 px-3.5 text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-white/[0.06] rounded-lg transition-colors cursor-pointer"
                >
                  Redeploy
                </button>
                <a
                  href={result.dashboardUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="h-9 inline-flex items-center justify-center px-3.5 text-xs font-medium text-zinc-800 dark:text-zinc-200 border border-zinc-200 dark:border-white/[0.12] hover:bg-zinc-100 dark:hover:bg-white/[0.06] rounded-lg transition-colors"
                >
                  Dashboard
                </a>
                <a
                  href={result.liveUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="h-9 inline-flex items-center justify-center gap-1.5 px-4 text-xs font-medium text-white bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-lg transition-colors"
                >
                  <span>Visit Live Site</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          ) : provider === 'netlify' ? (
            /* ================= NETLIFY TAB ================= */
            !netlifyConnected ? (
              <div className="space-y-4">
                <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                  Connect Netlify to deploy your build via content-digest uploads (Netlify Sites + automatic <code className="font-mono">_headers</code>).
                </p>

                {deployStatus?.netlify.oauthConfigured && !nfShowTokenForm && (
                  <div className="space-y-2.5">
                    <button
                      type="button"
                      onClick={handleNetlifyOAuth}
                      className="w-full px-4 py-2.5 text-sm font-medium text-white bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-lg transition-colors cursor-pointer"
                    >
                      Connect with Netlify OAuth
                    </button>
                    <button
                      type="button"
                      onClick={() => setNfShowTokenForm(true)}
                      className="w-full text-xs text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200 cursor-pointer"
                    >
                      Or connect with a Personal Access Token
                    </button>
                  </div>
                )}

                {(!deployStatus?.netlify.oauthConfigured || nfShowTokenForm) && (
                  <form onSubmit={handleConnectNetlifyToken} className="space-y-3">
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                          Netlify Personal Access Token
                        </label>
                        <a
                          href="https://app.netlify.com/user/applications#personal-access-tokens"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[11px] font-medium text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100 inline-flex items-center gap-1 transition-colors"
                        >
                          <span>Create token</span>
                          <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                      </div>
                      <input
                        type="password"
                        required
                        value={nfTokenInput}
                        onChange={(e) => setNfTokenInput(e.target.value)}
                        placeholder="nfp_..."
                        className="w-full px-3 py-2 text-sm font-mono bg-zinc-50 dark:bg-black border border-zinc-300 dark:border-white/[0.12] rounded-lg text-zinc-950 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-white/40 transition-colors"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={connecting}
                      className="w-full px-4 py-2.5 text-sm font-medium text-white bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {connecting ? 'Verifying token...' : 'Connect Netlify'}
                    </button>
                  </form>
                )}
              </div>
            ) : (
              <form onSubmit={handleDeploy} className="space-y-4">
                <div className="flex items-center justify-between text-xs pb-3 border-b border-zinc-200 dark:border-white/[0.08]">
                  <span className="text-zinc-600 dark:text-zinc-400">
                    Connected as{' '}
                    <span className="font-medium text-zinc-950 dark:text-zinc-100">
                      {deployStatus?.netlify.user?.name || deployStatus?.netlify.user?.email}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => handleDisconnect('netlify')}
                    className="text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100 cursor-pointer"
                  >
                    Disconnect
                  </button>
                </div>

                <div className="flex items-center p-1 bg-zinc-100 dark:bg-zinc-800 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setNfMode('new')}
                    className={`flex-1 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                      nfMode === 'new'
                        ? 'bg-white dark:bg-zinc-900 text-zinc-950 dark:text-zinc-100 shadow-xs'
                        : 'text-zinc-600 dark:text-zinc-400'
                    }`}
                  >
                    Create New Site
                  </button>
                  <button
                    type="button"
                    onClick={() => setNfMode('existing')}
                    className={`flex-1 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                      nfMode === 'existing'
                        ? 'bg-white dark:bg-zinc-900 text-zinc-950 dark:text-zinc-100 shadow-xs'
                        : 'text-zinc-600 dark:text-zinc-400'
                    }`}
                  >
                    Existing Site ({nfSites.length})
                  </button>
                </div>

                {nfMode === 'new' ? (
                  <div>
                    <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                      Site Subdomain (optional)
                    </label>
                    <div className="flex items-center">
                      <input
                        type="text"
                        value={nfNewSiteName}
                        onChange={(e) => setNfNewSiteName(e.target.value)}
                        placeholder="my-site-name"
                        className="flex-1 px-3 py-2 text-sm font-mono bg-zinc-50 dark:bg-black border border-zinc-300 dark:border-white/[0.12] rounded-l-lg text-zinc-950 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-white/40 transition-colors"
                      />
                      <span className="px-3 py-2 text-xs font-mono bg-zinc-100 dark:bg-zinc-800 border border-l-0 border-zinc-300 dark:border-zinc-700 rounded-r-lg text-zinc-500 dark:text-zinc-400">
                        .netlify.app
                      </span>
                    </div>
                  </div>
                ) : (
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                        Target Netlify Site
                      </label>
                      <button
                        type="button"
                        onClick={loadNetlifySites}
                        disabled={nfLoadingSites}
                        className="inline-flex items-center gap-1 text-[11px] text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200 cursor-pointer"
                      >
                        <RefreshCw className={`w-3 h-3 ${nfLoadingSites ? 'animate-spin' : ''}`} />
                        <span>Refresh</span>
                      </button>
                    </div>
                    {nfSites.length > 0 ? (
                      <select
                        value={nfSelectedSiteId}
                        onChange={(e) => setNfSelectedSiteId(e.target.value)}
                        className="w-full px-3 py-2 text-sm bg-zinc-50 dark:bg-black border border-zinc-300 dark:border-white/[0.12] rounded-lg text-zinc-950 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-white/40 transition-colors"
                      >
                        {nfSites.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name} ({s.url.replace(/^https?:\/\//, '')})
                          </option>
                        ))}
                      </select>
                    ) : (
                      <p className="text-xs text-zinc-500 dark:text-zinc-400 py-2">
                        {nfLoadingSites ? 'Loading Netlify sites...' : 'No existing sites found. Switch to "Create New Site".'}
                      </p>
                    )}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={deploying || (nfMode === 'existing' && !nfSelectedSiteId)}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Rocket className="w-4 h-4" />
                  <span>{deploying ? 'Deploying to Netlify...' : 'Deploy to Netlify'}</span>
                </button>
              </form>
            )
          ) : provider === 'vercel' ? (
            /* ================= VERCEL TAB ================= */
            !vercelConnected ? (
              <form onSubmit={handleConnectVercel} className="space-y-4">
                <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                  Connect your Vercel account using a Personal Access Token to publish directly to production (<code className="font-mono">*.vercel.app</code>) with <code className="font-mono">vercel.json</code>.
                </p>
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                      Vercel Access Token
                    </label>
                    <a
                      href="https://vercel.com/account/tokens"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] font-medium text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100 inline-flex items-center gap-1 transition-colors"
                    >
                      <span>Create Vercel token</span>
                      <ExternalLink className="w-2.5 h-2.5" />
                    </a>
                  </div>
                  <input
                    type="password"
                    required
                    value={vcTokenInput}
                    onChange={(e) => setVcTokenInput(e.target.value)}
                    placeholder="Vercel token..."
                    className="w-full px-3 py-2 text-sm font-mono bg-zinc-50 dark:bg-black border border-zinc-300 dark:border-white/[0.12] rounded-lg text-zinc-950 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-white/40 transition-colors"
                  />
                </div>
                <button
                  type="submit"
                  disabled={connecting}
                  className="w-full px-4 py-2.5 text-sm font-medium text-white bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                >
                  {connecting ? 'Verifying Vercel token...' : 'Connect Vercel'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleDeploy} className="space-y-4">
                <div className="flex items-center justify-between text-xs pb-3 border-b border-zinc-200 dark:border-white/[0.08]">
                  <span className="text-zinc-600 dark:text-zinc-400">
                    Connected as{' '}
                    <span className="font-medium text-zinc-950 dark:text-zinc-100">
                      {deployStatus?.vercel?.user?.username || deployStatus?.vercel?.user?.email}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => handleDisconnect('vercel')}
                    className="text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100 cursor-pointer"
                  >
                    Disconnect
                  </button>
                </div>

                {vcProjects.length > 0 && (
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                        Quick-fill from existing Vercel projects
                      </label>
                      <button
                        type="button"
                        onClick={loadVercelProjects}
                        disabled={vcLoadingProjects}
                        className="inline-flex items-center gap-1 text-[11px] text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200 cursor-pointer"
                      >
                        <RefreshCw className={`w-3 h-3 ${vcLoadingProjects ? 'animate-spin' : ''}`} />
                        <span>Refresh</span>
                      </button>
                    </div>
                    <select
                      value={vcProjects.some((p) => p.name === vcProjectName) ? vcProjectName : ''}
                      onChange={(e) => {
                        if (e.target.value) setVcProjectName(e.target.value);
                      }}
                      className="w-full px-3 py-2 text-xs bg-zinc-50 dark:bg-black border border-zinc-300 dark:border-white/[0.12] rounded-lg text-zinc-950 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-white/40 transition-colors"
                    >
                      <option value="">-- Enter new or select existing Vercel project --</option>
                      {vcProjects.map((p) => (
                        <option key={p.id} value={p.name}>
                          {p.name} ({p.url.replace(/^https?:\/\//, '')})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                    Vercel Project Name
                  </label>
                  <div className="flex items-center">
                    <input
                      type="text"
                      required
                      value={vcProjectName}
                      onChange={(e) => setVcProjectName(e.target.value)}
                      placeholder="my-vercel-site"
                      className="flex-1 px-3 py-2 text-sm font-mono bg-zinc-50 dark:bg-black border border-zinc-300 dark:border-white/[0.12] rounded-l-lg text-zinc-950 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-white/40 transition-colors"
                    />
                    <span className="px-3 py-2 text-xs font-mono bg-zinc-100 dark:bg-zinc-800 border border-l-0 border-zinc-300 dark:border-zinc-700 rounded-r-lg text-zinc-500 dark:text-zinc-400">
                      .vercel.app
                    </span>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={deploying}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Rocket className="w-4 h-4" />
                  <span>{deploying ? 'Deploying to Vercel...' : 'Deploy to Vercel'}</span>
                </button>
              </form>
            )
          ) : provider === 'cloudflare' ? (
            /* ================= CLOUDFLARE PAGES TAB ================= */
            !cloudflareConnected ? (
              <form onSubmit={handleConnectCloudflare} className="space-y-3.5">
                <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                  Enter your Cloudflare Account ID and a scoped API Token (<span className="font-medium text-zinc-800 dark:text-zinc-200">Account → Cloudflare Pages → Edit</span>) to publish directly to <code className="font-mono">*.pages.dev</code>.
                </p>

                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                    Cloudflare Account ID (32-char hex)
                  </label>
                  <input
                    type="text"
                    required
                    value={cfAccountId}
                    onChange={(e) => setCfAccountId(e.target.value)}
                    placeholder="e.g. 023e105f4ecef8ad9ca31a8372d0c353"
                    className="w-full px-3 py-2 text-sm font-mono bg-zinc-50 dark:bg-black border border-zinc-300 dark:border-white/[0.12] rounded-lg text-zinc-950 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-white/40 transition-colors"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                      Cloudflare API Token
                    </label>
                    <a
                      href="https://dash.cloudflare.com/profile/api-tokens"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] font-medium text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100 inline-flex items-center gap-1 transition-colors"
                    >
                      <span>Create API token</span>
                      <ExternalLink className="w-2.5 h-2.5" />
                    </a>
                  </div>
                  <input
                    type="password"
                    required
                    value={cfApiToken}
                    onChange={(e) => setCfApiToken(e.target.value)}
                    placeholder="Cloudflare Pages Edit Token"
                    className="w-full px-3 py-2 text-sm font-mono bg-zinc-50 dark:bg-black border border-zinc-300 dark:border-white/[0.12] rounded-lg text-zinc-950 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-white/40 transition-colors"
                  />
                </div>

                <button
                  type="submit"
                  disabled={connecting}
                  className="w-full px-4 py-2.5 text-sm font-medium text-white bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                >
                  {connecting ? 'Verifying Cloudflare credentials...' : 'Connect Cloudflare Pages'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleDeploy} className="space-y-4">
                <div className="flex items-center justify-between text-xs pb-3 border-b border-zinc-200 dark:border-white/[0.08]">
                  <span className="text-zinc-600 dark:text-zinc-400">
                    Connected:{' '}
                    <span className="font-medium text-zinc-950 dark:text-zinc-100">
                      {deployStatus?.cloudflare.accountLabel || deployStatus?.cloudflare.accountId}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => handleDisconnect('cloudflare')}
                    className="text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100 cursor-pointer"
                  >
                    Disconnect
                  </button>
                </div>

                {cfProjects.length > 0 && (
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                        Quick-fill from existing projects
                      </label>
                      <button
                        type="button"
                        onClick={loadCloudflareProjects}
                        disabled={cfLoadingProjects}
                        className="inline-flex items-center gap-1 text-[11px] text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200 cursor-pointer"
                      >
                        <RefreshCw className={`w-3 h-3 ${cfLoadingProjects ? 'animate-spin' : ''}`} />
                        <span>Refresh</span>
                      </button>
                    </div>
                    <select
                      value={cfProjects.some((p) => p.name === cfProjectName) ? cfProjectName : ''}
                      onChange={(e) => {
                        if (e.target.value) setCfProjectName(e.target.value);
                      }}
                      className="w-full px-3 py-2 text-xs bg-zinc-50 dark:bg-black border border-zinc-300 dark:border-white/[0.12] rounded-lg text-zinc-950 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-white/40 transition-colors"
                    >
                      <option value="">-- Enter new or pick existing project --</option>
                      {cfProjects.map((p) => (
                        <option key={p.name} value={p.name}>
                          {p.name} ({p.subdomain})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                    Cloudflare Pages Project Name
                  </label>
                  <div className="flex items-center">
                    <input
                      type="text"
                      required
                      value={cfProjectName}
                      onChange={(e) => setCfProjectName(e.target.value)}
                      placeholder="my-website-build"
                      className="flex-1 px-3 py-2 text-sm font-mono bg-zinc-50 dark:bg-black border border-zinc-300 dark:border-white/[0.12] rounded-l-lg text-zinc-950 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-white/40 transition-colors"
                    />
                    <span className="px-3 py-2 text-xs font-mono bg-zinc-100 dark:bg-zinc-800 border border-l-0 border-zinc-300 dark:border-zinc-700 rounded-r-lg text-zinc-500 dark:text-zinc-400">
                      .pages.dev
                    </span>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={deploying}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Rocket className="w-4 h-4" />
                  <span>{deploying ? 'Uploading to Cloudflare Pages...' : 'Deploy to Cloudflare Pages'}</span>
                </button>
              </form>
            )
          ) : provider === 'firebase' ? (
            /* ================= FIREBASE HOSTING TAB ================= */
            !firebaseConnected ? (
              <div className="space-y-4">
                <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                  Authorize Google Firebase Hosting to push static builds directly to any Firebase Hosting site on your Google account (<code className="font-mono">*.web.app</code>).
                </p>

                <button
                  type="button"
                  disabled={connecting}
                  onClick={handleConnectFirebaseGoogle}
                  className="w-full px-4 py-2.5 text-sm font-medium text-white bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                >
                  {connecting ? 'Authorizing...' : 'Connect Firebase Hosting with Google'}
                </button>

                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => setFbShowManualToken((v) => !v)}
                    className="text-xs text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200 cursor-pointer"
                  >
                    {fbShowManualToken ? 'Hide manual OAuth token' : 'Or paste a Google OAuth Hosting token manually'}
                  </button>

                  {fbShowManualToken && (
                    <form onSubmit={handleConnectFirebaseManualToken} className="mt-3 space-y-2.5">
                      <input
                        type="password"
                        required
                        value={fbTokenInput}
                        onChange={(e) => setFbTokenInput(e.target.value)}
                        placeholder="ya29...."
                        className="w-full px-3 py-2 text-xs font-mono bg-zinc-50 dark:bg-black border border-zinc-300 dark:border-white/[0.12] rounded-lg text-zinc-950 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-white/40 transition-colors"
                      />
                      <button
                        type="submit"
                        disabled={connecting}
                        className="w-full px-3 py-2 text-xs font-medium text-zinc-900 dark:text-zinc-100 bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 rounded-lg cursor-pointer"
                      >
                        Connect Token
                      </button>
                    </form>
                  )}
                </div>
              </div>
            ) : (
              <form onSubmit={handleDeploy} className="space-y-4">
                <div className="flex items-center justify-between text-xs pb-3 border-b border-zinc-200 dark:border-white/[0.08]">
                  <span className="text-zinc-600 dark:text-zinc-400">
                    Connected:{' '}
                    <span className="font-medium text-zinc-950 dark:text-zinc-100">
                      {deployStatus?.firebase.email || 'Google Account'}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => handleDisconnect('firebase')}
                    className="text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100 cursor-pointer"
                  >
                    Disconnect
                  </button>
                </div>

                {fbSites.length > 0 && (
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                        Your Firebase Hosting Sites
                      </label>
                      <button
                        type="button"
                        onClick={loadFirebaseSites}
                        disabled={fbLoadingSites}
                        className="inline-flex items-center gap-1 text-[11px] text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200 cursor-pointer"
                      >
                        <RefreshCw className={`w-3 h-3 ${fbLoadingSites ? 'animate-spin' : ''}`} />
                        <span>Refresh</span>
                      </button>
                    </div>
                    <select
                      value={fbSites.some((s) => s.siteId === fbSiteId) ? fbSiteId : ''}
                      onChange={(e) => {
                        if (e.target.value) setFbSiteId(e.target.value);
                      }}
                      className="w-full px-3 py-2 text-xs bg-zinc-50 dark:bg-black border border-zinc-300 dark:border-white/[0.12] rounded-lg text-zinc-950 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-white/40 transition-colors"
                    >
                      <option value="">-- Select a Hosting site or type below --</option>
                      {fbSites.map((s) => (
                        <option key={`${s.projectId}-${s.siteId}`} value={s.siteId}>
                          {s.siteId}.web.app (Project: {s.projectId})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                    Firebase Hosting Site ID
                  </label>
                  <div className="flex items-center">
                    <input
                      type="text"
                      required
                      value={fbSiteId}
                      onChange={(e) => setFbSiteId(e.target.value)}
                      placeholder="your-firebase-site-id"
                      className="flex-1 px-3 py-2 text-sm font-mono bg-zinc-50 dark:bg-black border border-zinc-300 dark:border-white/[0.12] rounded-l-lg text-zinc-950 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-white/40 transition-colors"
                    />
                    <span className="px-3 py-2 text-xs font-mono bg-zinc-100 dark:bg-zinc-800 border border-l-0 border-zinc-300 dark:border-zinc-700 rounded-r-lg text-zinc-500 dark:text-zinc-400">
                      .web.app
                    </span>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={deploying}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Rocket className="w-4 h-4" />
                  <span>{deploying ? 'Releasing to Firebase Hosting...' : 'Deploy to Firebase Hosting'}</span>
                </button>
              </form>
            )
          ) : (
            /* ================= HOSTINGER TAB ================= */
            <div className="space-y-4">
              {!hostingerConnected ? (
                <form onSubmit={handleConnectHostinger} className="space-y-3">
                  <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                    Upload directly into your Hostinger <code className="font-mono">public_html</code> directory via FTPS/FTP (find credentials in Hostinger hPanel → Files → FTP Accounts).
                  </p>

                  <div className="grid grid-cols-3 gap-3">
                    <div className="col-span-2">
                      <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                        FTP Hostname or IP
                      </label>
                      <input
                        type="text"
                        required
                        value={hgHost}
                        onChange={(e) => setHgHost(e.target.value)}
                        placeholder="ftp.yourdomain.com"
                        className="w-full px-3 py-2 text-xs font-mono bg-zinc-50 dark:bg-black border border-zinc-300 dark:border-white/[0.12] rounded-lg text-zinc-950 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-white/40 transition-colors"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                        Port
                      </label>
                      <select
                        value={hgPort}
                        onChange={(e) => setHgPort(e.target.value)}
                        className="w-full px-3 py-2 text-xs font-mono bg-zinc-50 dark:bg-black border border-zinc-300 dark:border-white/[0.12] rounded-lg text-zinc-950 dark:text-zinc-100"
                      >
                        <option value="21">21 (FTPS)</option>
                        <option value="990">990 (TLS)</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                        FTP Username
                      </label>
                      <input
                        type="text"
                        required
                        value={hgUsername}
                        onChange={(e) => setHgUsername(e.target.value)}
                        placeholder="u123456789"
                        className="w-full px-3 py-2 text-xs font-mono bg-zinc-50 dark:bg-black border border-zinc-300 dark:border-white/[0.12] rounded-lg text-zinc-950 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-white/40 transition-colors"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                        FTP Password
                      </label>
                      <input
                        type="password"
                        required
                        value={hgPassword}
                        onChange={(e) => setHgPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full px-3 py-2 text-xs bg-zinc-50 dark:bg-black border border-zinc-300 dark:border-white/[0.12] rounded-lg text-zinc-950 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-white/40 transition-colors"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                        Target Directory
                      </label>
                      <input
                        type="text"
                        value={hgRemoteDir}
                        onChange={(e) => setHgRemoteDir(e.target.value)}
                        placeholder="public_html"
                        className="w-full px-3 py-2 text-xs font-mono bg-zinc-50 dark:bg-black border border-zinc-300 dark:border-white/[0.12] rounded-lg text-zinc-950 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-white/40 transition-colors"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                        Live Domain URL (optional)
                      </label>
                      <input
                        type="text"
                        value={hgSiteUrl}
                        onChange={(e) => setHgSiteUrl(e.target.value)}
                        placeholder="https://yourdomain.com"
                        className="w-full px-3 py-2 text-xs font-mono bg-zinc-50 dark:bg-black border border-zinc-300 dark:border-white/[0.12] rounded-lg text-zinc-950 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-white/40 transition-colors"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={connecting}
                    className="w-full px-4 py-2.5 text-sm font-medium text-white bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {connecting ? 'Testing FTP connection...' : 'Connect Hostinger FTP'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleDeploy} className="space-y-4">
                  <div className="flex items-center justify-between text-xs pb-3 border-b border-zinc-200 dark:border-white/[0.08]">
                    <span className="text-zinc-600 dark:text-zinc-400">
                      Connected:{' '}
                      <span className="font-medium font-mono text-zinc-950 dark:text-zinc-100">
                        {deployStatus?.hostinger?.username}@{deployStatus?.hostinger?.host}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDisconnect('hostinger')}
                      className="text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100 cursor-pointer"
                    >
                      Disconnect
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                        Remote Folder
                      </label>
                      <input
                        type="text"
                        value={hgRemoteDir}
                        onChange={(e) => setHgRemoteDir(e.target.value)}
                        placeholder="public_html"
                        className="w-full px-3 py-2 text-xs font-mono bg-zinc-50 dark:bg-black border border-zinc-300 dark:border-white/[0.12] rounded-lg text-zinc-950 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-white/40 transition-colors"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                        Domain URL
                      </label>
                      <input
                        type="text"
                        value={hgSiteUrl}
                        onChange={(e) => setHgSiteUrl(e.target.value)}
                        placeholder="https://yourdomain.com"
                        className="w-full px-3 py-2 text-xs font-mono bg-zinc-50 dark:bg-black border border-zinc-300 dark:border-white/[0.12] rounded-lg text-zinc-950 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-white/40 transition-colors"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={deploying}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <Rocket className="w-4 h-4" />
                    <span>{deploying ? 'Uploading to Hostinger...' : 'Upload & Publish to Hostinger'}</span>
                  </button>
                </form>
              )}

              <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3">
                <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Prefer Hostinger File Manager upload? Download a <code className="font-mono">.htaccess</code> + <code className="font-mono">public_html</code> ZIP.
                </span>
                <button
                  type="button"
                  onClick={() =>
                    downloadHostingerZip({
                      slug: slugify(project.slug || project.title),
                      htmlCode,
                      cssCode,
                      jsCode,
                      files: files && files.length > 0 ? files : undefined,
                      customDomain: customDomain?.trim() || undefined,
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-800 dark:text-zinc-200 border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Hostinger ZIP</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
