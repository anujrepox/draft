import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import {
  Upload,
  FolderArchive,
  FolderUp,
  FolderPlus,
  FolderTree,
  FilePlus,
  Plus,
  Rocket,
  Download,
  Monitor,
  Tablet,
  Smartphone,
  Check,
  ExternalLink,
  RefreshCw,
  X,
  Globe,
  BookmarkPlus,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ArrowLeft,
  Layers,
  Eye,
  Code2,
  Columns2,
  Maximize2,
  Minimize2,
  Terminal,
  Search,
  Pencil,
  Trash2,
  History,
  Lock,
  FileDiff,
  AlertTriangle,
  Cloud,
  LogOut,
  Send,
  PanelLeft,
  PanelLeftClose,
  Copy,
  ArrowLeftRight,
  Play,
  Loader2,
  Server,
  Undo2,
  Redo2,
  Palette,
  ClipboardPaste,
  TextSelect,
  ImagePlus,
  Box,
  MoreHorizontal,
  Minus,
  UserPlus,
  Users,
  MessageSquare,
  ShieldCheck,
  Package,
  ListChecks,
  Save,
  GitBranch,
  SquareTerminal,
  User as UserIcon,
} from 'lucide-react';
import { User } from 'firebase/auth';
import {
  CollabTab,
  DeployProvider,
  DeployResult,
  DeployStatusResponse,
  FileLiveDiffState,
  GitHubRepoItem,
  GitHubStatus,
  GitHubSyncResult,
  LicenseType,
  PendingOutgoingCollabRequest,
  ProjectCategory,
  ProjectItem,
  SharedWorkspaceDoc,
  WorkspaceAccessMode,
  WorkspaceChatMessage,
  WorkspaceCollabRef,
  WorkspaceFile,
  WorkspaceJoinRequestRecord,
  WorkspaceMemberRecord,
  WorkspaceMemberRole,
  WorkspaceNote,
  WorkspacePresenceRecord,
  TodoItem,
  TodoPriority,
} from '../types';
import {
  buildBundledErrorPreviewHtml,
  buildBundledPreviewHtml,
  buildHotCssPatch,
  buildLocalNodeServerFiles,
  buildPreviewFromFiles,
  buildPublishableSitePayload,
  derivePrimaryCodeFromFiles,
  downloadCleanWorkspaceZip,
  downloadFolderAsZip,
  downloadHostingerZip,
  downloadLocalNodeServerZip,
  downloadProjectZip,
  downloadSingleFile,
  downloadSingleFileAsZip,
  extractWorkspaceZipFile,
  needsPreviewBundle,
  normalizeWorkspacePath,
  PreviewBundleSuccessPayload,
  readBrowserFileList,
  resolveBundledCssForPreview,
  resolveHtmlTargetFromFiles,
  slugify,
} from '../utils/zipDownload';
import { bundleWorkspaceUniversal, warmUpBrowserEsbuild } from '../utils/clientPreviewBundler';
import { formatLanguageLabel, languageFromFilePath } from '../utils/syntaxHighlight';
import { resolveWorkspaceFilePath } from '../utils/errorLocation';
import {
  GitHubApiError,
  GitHubPushPrefs,
  importFromGitHubRepo,
  loadGitHubPushPrefs,
  recordGitHubPushTarget,
  syncProjectToGitHub,
} from '../utils/githubApi';
import {
  detectExecutableLanguage,
  getRealPreviewStatusApi,
  LocalServerUnavailableError,
  registerVisionRuntimeHooks,
  resetTerminalWorkspaceSession,
  runTerminalCommandSession,
  sendInteractiveRunEof,
  sendInteractiveRunInput,
  serveWorkspaceLocally,
  shouldAutoStartLocalServerForFiles,
  startInteractiveRunSession,
  startRealPreviewBuildApi,
  stopInteractiveRunSession,
  stopRealPreviewApi,
  workspaceHasPackageJson,
  type RealPreviewBuildStatus,
  type RealPreviewMode,
  type TerminalSyncPayload,
} from '../utils/localRunApi';
import {
  getActiveVisionController,
  isVisionPythonScript,
  preloadVisionRuntime,
  type VisionFramePayload,
  type VisionSourceMode,
} from '../utils/visionPythonRuntime';
import {
  mergeRemoteDiffHighlights,
  remapDiffHighlightsOnLocalEdit,
  summarizeFileLiveDiff,
} from '../utils/lineDiff';
import {
  approveWorkspaceJoinRequest,
  batchSyncNewFilesToCloud,
  cancelOwnJoinRequest,
  clearWorkspacePresence,
  createSharedWorkspace,
  createWorkspaceNote,
  declineWorkspaceJoinRequest,
  deleteSharedWorkspaceFromCloud,
  deleteWorkspaceChatMessage,
  deleteWorkspaceFilesInCloud,
  deleteWorkspaceNote,
  editWorkspaceChatMessage,
  formatCollabCodeDisplay,
  joinSharedWorkspace,
  leaveSharedWorkspace,
  pickCollaboratorColor,
  regenerateWorkspaceCollabCode,
  removeMemberFromCloud,
  renameWorkspaceFileInCloud,
  sendWorkspaceChatMessage,
  submitCodeJoinRequest,
  subscribeToOwnJoinRequest,
  subscribeToSharedWorkspace,
  subscribeToUserCollabRefs,
  subscribeToWorkspaceJoinRequests,
  subscribeToWorkspaceMessages,
  subscribeToWorkspaceNotes,
  syncWorkspaceFileToCloud,
  syncWorkspaceMetadataToCloud,
  updateMemberRoleInCloud,
  updateWorkspaceNote,
  updateWorkspacePresence,
} from '../utils/workspaceCollab';
import {
  CloudSavedWorkspaceProjectMeta,
  deleteUserSavedProjectFromCloud,
  loadUserSavedProjectFilesFromCloud,
  saveUserWorkspaceProjectToCloud,
  subscribeToUserSavedProjects,
} from '../utils/workspaceCloudStorage';
import { useKeyboardShortcuts } from '../hooks/useKeyboardShortcuts';
import {
  clearCompletedPersonalTodos,
  clearCompletedWorkspaceTodos,
  createPersonalTodo,
  createWorkspaceTodo,
  deletePersonalTodo,
  deleteWorkspaceTodo,
  generateTodoId,
  readLocalTodos,
  subscribeToPersonalTodos,
  subscribeToWorkspaceTodos,
  updatePersonalTodo,
  updateWorkspaceTodo,
  writeLocalTodos,
} from '../utils/todoStorage';
import {
  clearWorkspaceDraftIdb,
  loadWorkspaceDraftIdb,
  saveWorkspaceDraftIdb,
} from '../utils/indexedDbStorage';
import {
  downloadAndroidCapacitorZip,
  downloadPwaBundleZip,
} from '../utils/gameExport';
import { rewriteWorkspaceLinksAfterMove } from '../utils/treeRefactor';
import {
  buildModuleImportStatement,
  buildRelativeModuleSpecifier,
  insertModuleIntoCode,
} from '../utils/npmApi';
import { CodeEditor, CODE_COLOR_TEMPLATES, CodeColorTemplateId } from './CodeEditor';
import { FindReplaceBar, ProjectSearchFileResult } from './FindReplaceBar';
import { TerminalDockMode, TerminalPanel, TerminalQuickCommand } from './TerminalPanel';
import { MobileDeviceFrame } from './MobileDeviceFrame';
import { VisionFrameModal } from './VisionFrameModal';

const BulkStructureModal = React.lazy(() =>
  import('./BulkStructureModal').then((m) => ({ default: m.BulkStructureModal })),
);
const CodeSwapModal = React.lazy(() =>
  import('./CodeSwapModal').then((m) => ({ default: m.CodeSwapModal })),
);
const GlbViewportCard = React.lazy(() =>
  import('./GlbViewportCard').then((m) => ({ default: m.GlbViewportCard })),
);
const WorkspaceTreeMapModal = React.lazy(() =>
  import('./WorkspaceTreeMapModal').then((m) => ({ default: m.WorkspaceTreeMapModal })),
);
const CollaborateModal = React.lazy(() =>
  import('./CollaborateModal').then((m) => ({ default: m.CollaborateModal })),
);
const CollabChatPanel = React.lazy(() =>
  import('./CollabChatPanel').then((m) => ({ default: m.CollabChatPanel })),
);
const DeployModal = React.lazy(() =>
  import('./DeployModal').then((m) => ({ default: m.DeployModal })),
);
const ShortcutsModal = React.lazy(() =>
  import('./ShortcutsModal').then((m) => ({ default: m.ShortcutsModal })),
);
const TodoListPanel = React.lazy(() =>
  import('./TodoListPanel').then((m) => ({ default: m.TodoListPanel })),
);
const SiteAuditModal = React.lazy(() =>
  import('./SiteAuditModal').then((m) => ({ default: m.SiteAuditModal })),
);
const GitHubWorkflowModal = React.lazy(() =>
  import('./GitHubWorkflowModal').then((m) => ({ default: m.GitHubWorkflowModal })),
);
const NpmPackageModal = React.lazy(() =>
  import('./NpmPackageModal').then((m) => ({ default: m.NpmPackageModal })),
);
const StudioCommandTerminal = React.lazy(() =>
  import('./StudioCommandTerminal').then((m) => ({ default: m.StudioCommandTerminal })),
);
import type { StudioCommandTerminalActions } from './StudioCommandTerminal';
import type { GitHubWorkflowTab } from './GitHubWorkflowModal';
import type { NpmCatalogCategoryId } from '../utils/npmCatalog';
import {
  buildRemovedPackageJsonContent,
  buildUpdatedPackageJsonContent,
  fetchNpmPackageSize,
  parsePackageJsonDeps,
} from '../utils/npmApi';
import {
  FolderSolidIcon,
  GitBranchSolidIcon,
  GitHubLogo,
  LanguageFileIcon,
  PackageSolidIcon,
  ProviderLogo,
  SaveSolidIcon,
  TreeMapSolidIcon,
  UsersSolidIcon,
} from './ProviderLogos';
import {
  FindReplaceOptions,
  TextMatch,
  findMatchesInText,
  replaceAllMatchesInText,
  replaceSingleMatchInText,
} from '../utils/findReplace';

interface WorkspacePageProps {
  templates: ProjectItem[];
  initialProject?: ProjectItem | null;
  onConsumeInitialProject?: () => void;
  initialFeature?: 'split' | 'treemap' | 'terminal' | 'collab' | null;
  onConsumeInitialFeature?: () => void;
  collabWorkspaceId?: string | null;
  collabInviteCode?: string | null;
  onUpdateCollabRoute?: (workspaceId: string | null, inviteCode?: string | null) => void;
  user?: User | null;
  onSignIn?: () => Promise<void>;
  onSignOut?: () => Promise<void>;
  githubStatus: GitHubStatus | null;
  githubRepos: GitHubRepoItem[];
  deployStatus: DeployStatusResponse | null;
  onConnectGitHub: () => Promise<void>;
  onRefreshGitHubRepos: () => Promise<void>;
  onRefreshDeployStatus: () => Promise<void>;
  onPublishToSite?: (payload: {
    title: string;
    summary: string;
    category: ProjectCategory;
    priceCents: number;
    stackLabel: string;
    licenseType: LicenseType;
    coverImage?: string;
    htmlCode: string;
    cssCode: string;
    jsCode: string;
  }) => Promise<void>;
  onSaveToCatalog: (draft: {
    title: string;
    htmlCode: string;
    cssCode: string;
    jsCode: string;
  }) => void;
  onBackToProjects?: () => void;
  onToggleLibrary?: () => void;
  onOpenProfile?: () => void;
  darkSurface?: 'default' | 'black';
  onChangeDarkSurface?: (surface: 'default' | 'black') => void;
  onNotify: (message: string) => void;
}

type ViewMode = 'preview' | 'code' | 'split';
type ViewportSize = 'desktop' | 'tablet' | 'mobile';

const HOST_PROVIDERS: Array<{ id: DeployProvider; name: string }> = [
  { id: 'netlify', name: 'Netlify' },
  { id: 'vercel', name: 'Vercel' },
  { id: 'cloudflare', name: 'Cloudflare Pages' },
  { id: 'firebase', name: 'Firebase Hosting' },
  { id: 'hostinger', name: 'Hostinger' },
];

async function compressWorkspaceCoverFile(file: File): Promise<string> {
  if (!file.type.startsWith('image/') && !/\.(png|jpe?g|webp|gif|avif|bmp|svg)$/i.test(file.name)) {
    throw new Error('Please choose a valid image file (JPG, PNG, WebP, GIF, or AVIF).');
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode the selected image file.'));
      el.src = objectUrl;
    });
    const naturalW = img.naturalWidth || 960;
    const naturalH = img.naturalHeight || 600;
    const scale = Math.min(1, 960 / naturalW, 600 / naturalH);
    const width = Math.max(1, Math.round(naturalW * scale));
    const height = Math.max(1, Math.round(naturalH * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas image processing is unavailable.');
    ctx.drawImage(img, 0, 0, width, height);

    for (const mime of ['image/webp', 'image/jpeg'] as const) {
      for (const q of [0.84, 0.72, 0.58, 0.44]) {
        const dataUrl = canvas.toDataURL(mime, q);
        if (dataUrl.startsWith('data:image/') && dataUrl.length <= 220_000) {
          return dataUrl;
        }
      }
    }
    const smallCanvas = document.createElement('canvas');
    smallCanvas.width = Math.max(1, Math.round(width * 0.65));
    smallCanvas.height = Math.max(1, Math.round(height * 0.65));
    const smallCtx = smallCanvas.getContext('2d');
    if (smallCtx) {
      smallCtx.drawImage(img, 0, 0, smallCanvas.width, smallCanvas.height);
      const compact = smallCanvas.toDataURL('image/jpeg', 0.6);
      if (compact.length <= 220_000) return compact;
    }
    throw new Error('Image is still too large after compression. Please pick a smaller image.');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

interface FileTreeNode {
  name: string;
  path: string;
  type: 'dir' | 'file';
  file?: WorkspaceFile;
  children: FileTreeNode[];
}

function buildFileTree(files: WorkspaceFile[], folders: string[] = []): FileTreeNode[] {
  const root: FileTreeNode[] = [];

  const ensureDir = (list: FileTreeNode[], name: string, fullPath: string): FileTreeNode => {
    let existing = list.find((n) => n.type === 'dir' && n.name === name);
    if (!existing) {
      existing = { name, path: fullPath, type: 'dir', children: [] };
      list.push(existing);
    }
    return existing;
  };

  for (const folderPath of folders) {
    const parts = folderPath.split('/').filter(Boolean);
    if (parts.length === 0) continue;
    let currentList = root;
    let accumPath = '';
    for (const part of parts) {
      accumPath = accumPath ? `${accumPath}/${part}` : part;
      const dirNode = ensureDir(currentList, part, accumPath);
      currentList = dirNode.children;
    }
  }

  for (const file of files) {
    const parts = file.path.split('/').filter(Boolean);
    if (parts.length === 0) continue;
    let currentList = root;
    let accumPath = '';
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      accumPath = accumPath ? `${accumPath}/${part}` : part;
      const isLeaf = i === parts.length - 1;
      if (isLeaf) {
        currentList.push({
          name: part,
          path: file.path,
          type: 'file',
          file,
          children: [],
        });
      } else {
        const dirNode = ensureDir(currentList, part, accumPath);
        currentList = dirNode.children;
      }
    }
  }

  const sortTree = (nodes: FileTreeNode[]): FileTreeNode[] => {
    nodes.sort((a, b) => {
      if (a.type !== b.type) return a.type === 'dir' ? -1 : 1;
      return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
    });
    for (const node of nodes) {
      if (node.type === 'dir') sortTree(node.children);
    }
    return nodes;
  };

  return sortTree(root);
}

const ASSET_MEDIA_EXT_REGEX =
  /\.(png|jpe?g|webp|gif|svg|ico|avif|bmp|apng|tiff?|heic|heif|mp3|wav|ogg|m4a|aac|flac|opus|weba|mp4|webm|mov|m4v|ogv|avi|mkv|glb|gltf|obj|mtl|stl|fbx|dae|usdz|bin|hdr|exr|ktx2)$/i;

const ASSET_IMAGE_EXT_REGEX =
  /\.(png|jpe?g|webp|gif|svg|ico|avif|bmp|apng|tiff?|heic|heif)$/i;

const ASSET_VIDEO_EXT_REGEX = /\.(mp4|webm|mov|m4v|ogv|avi|mkv)$/i;
const ASSET_AUDIO_EXT_REGEX = /\.(mp3|wav|ogg|m4a|aac|flac|opus|weba)$/i;
const ASSET_3D_EXT_REGEX = /\.(glb|gltf|obj|mtl|stl|fbx|dae|usdz|bin|hdr|exr|ktx2)$/i;

function isProjectAssetFile(file: WorkspaceFile): boolean {
  const mime = (file.mimeType || '').toLowerCase();
  return Boolean(
    ASSET_MEDIA_EXT_REGEX.test(file.path) ||
      mime.startsWith('image/') ||
      mime.startsWith('audio/') ||
      mime.startsWith('video/') ||
      mime.startsWith('model/'),
  );
}

function countTreeFiles(nodes: FileTreeNode[]): number {
  let count = 0;
  for (const n of nodes) {
    if (n.type === 'file') {
      count += 1;
    } else {
      count += countTreeFiles(n.children);
    }
  }
  return count;
}

function collectTreeDirPaths(nodes: FileTreeNode[]): string[] {
  const dirs: string[] = [];
  for (const n of nodes) {
    if (n.type === 'dir') {
      dirs.push(n.path);
      dirs.push(...collectTreeDirPaths(n.children));
    }
  }
  return dirs;
}

interface PreviewConsoleEntry {
  id: number;
  level: 'log' | 'info' | 'warn' | 'error' | 'input';
  message: string;
  time: string;
}

interface WorkspaceSnapshot {
  id: string;
  label: string;
  siteTitle: string;
  createdAtMs: number;
  files: WorkspaceFile[];
}

interface SavedWorkspaceProject {
  id: string;
  siteTitle: string;
  description?: string;
  files: WorkspaceFile[];
  folders: string[];
  sourceOrigin: string;
  customDomain: string;
  activeFilePath: string | null;
  updatedAtMs: number;
}

const WORKSPACE_DRAFT_KEY = 'draftline_workspace_draft_v1';
const WORKSPACE_SNAPSHOTS_KEY = 'draftline_workspace_snapshots_v1';
const WORKSPACE_PROJECTS_KEY = 'draftline_workspace_projects_v1';

function compactFilesForStorage(files: WorkspaceFile[], maxTotalChars = 2_400_000): WorkspaceFile[] {
  let working = files.map((f) =>
    f.isBinary && f.dataUrl && f.dataUrl.length > 1_800_000
      ? { ...f, dataUrl: undefined }
      : { ...f },
  );

  let serializedLen = JSON.stringify(working).length;
  if (serializedLen <= maxTotalChars) return working;

  const binaryIndices = working
    .map((f, idx) => ({ idx, len: f.isBinary && f.dataUrl ? f.dataUrl.length : 0 }))
    .filter((item) => item.len > 0)
    .sort((a, b) => b.len - a.len);

  for (const item of binaryIndices) {
    if (serializedLen <= maxTotalChars) break;
    working[item.idx] = { ...working[item.idx], dataUrl: undefined };
    serializedLen -= item.len;
  }

  return working;
}

function pickInitialEntryPath(files: WorkspaceFile[]): string | null {
  if (files.length === 0) return null;
  const entryHtml =
    files.find((f) => f.path.toLowerCase() === 'index.html') ||
    files.find((f) => f.path.toLowerCase().endsWith('/index.html')) ||
    files.find((f) => /\.html?$/i.test(f.path)) ||
    files.find((f) => !f.isBinary);
  return entryHtml?.path || files[0].path;
}

function readInitialWorkspaceDraft(): {
  activeProjectId: string | null;
  siteTitle: string;
  description: string;
  files: WorkspaceFile[];
  folders: string[];
  sourceOrigin: string;
  activeFilePath: string | null;
  customDomain: string;
} | null {
  try {
    const raw = window.localStorage.getItem(WORKSPACE_DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      activeProjectId?: string | null;
      siteTitle?: string;
      description?: string;
      files?: WorkspaceFile[];
      folders?: string[];
      sourceOrigin?: string;
      activeFilePath?: string | null;
      customDomain?: string;
    };
    const hasSavedFiles = Array.isArray(parsed.files) && parsed.files.length > 0;
    const hasSavedFolders = Array.isArray(parsed.folders) && parsed.folders.length > 0;
    if (!hasSavedFiles && !hasSavedFolders) return null;
    return {
      activeProjectId: typeof parsed.activeProjectId === 'string' ? parsed.activeProjectId : null,
      siteTitle: typeof parsed.siteTitle === 'string' && parsed.siteTitle ? parsed.siteTitle : 'Untitled Site',
      description: typeof parsed.description === 'string' ? parsed.description : '',
      files: Array.isArray(parsed.files) ? parsed.files : [],
      folders: Array.isArray(parsed.folders)
        ? parsed.folders.filter((f): f is string => typeof f === 'string' && f.trim().length > 0)
        : [],
      sourceOrigin: typeof parsed.sourceOrigin === 'string' ? parsed.sourceOrigin : 'Saved draft',
      activeFilePath: typeof parsed.activeFilePath === 'string' ? parsed.activeFilePath : null,
      customDomain: typeof parsed.customDomain === 'string' ? parsed.customDomain : '',
    };
  } catch {
    return null;
  }
}

function readInitialSavedProjects(): SavedWorkspaceProject[] {
  try {
    const raw = window.localStorage.getItem(WORKSPACE_PROJECTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SavedWorkspaceProject[];
    return Array.isArray(parsed) ? parsed.slice(0, 20) : [];
  } catch {
    return [];
  }
}

function readInitialSnapshots(): WorkspaceSnapshot[] {
  try {
    const raw = window.localStorage.getItem(WORKSPACE_SNAPSHOTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as WorkspaceSnapshot[];
    return Array.isArray(parsed) ? parsed.slice(0, 8) : [];
  } catch {
    return [];
  }
}

function fastStrHash(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${input.length}:${(h1 >>> 0).toString(36)}:${(h2 >>> 0).toString(36)}`;
}

function computePreviewBundleSig(
  files: WorkspaceFile[],
  entryPath: string | null,
): string {
  const parts: string[] = [entryPath || ''];
  const sorted = [...files].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  for (const f of sorted) {
    if (f.isBinary) {
      parts.push(`B:${f.path}:${f.dataUrl ? f.dataUrl.length : 0}`);
    } else {
      parts.push(`T:${f.path}:${fastStrHash(f.content)}`);
    }
  }
  return fastStrHash(parts.join('\n'));
}

function computeNonCssPreviewSig(
  files: WorkspaceFile[],
  entryPath: string | null,
  hash = '',
): string {
  const parts: string[] = [entryPath || '', hash || ''];
  const sorted = [...files].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  for (const f of sorted) {
    if (f.isBinary) {
      parts.push(`B:${f.path}:${f.dataUrl ? f.dataUrl.length : 0}`);
    } else if (/\.css$/i.test(f.path)) {
      parts.push(`CSS_PATH:${f.path}`);
    } else {
      parts.push(`T:${f.path}:${fastStrHash(f.content)}`);
    }
  }
  return fastStrHash(parts.join('\n'));
}

export const WorkspacePage: React.FC<WorkspacePageProps> = ({
  templates,
  initialProject,
  onConsumeInitialProject,
  initialFeature = null,
  onConsumeInitialFeature,
  collabWorkspaceId = null,
  collabInviteCode = null,
  onUpdateCollabRoute,
  user = null,
  onSignIn,
  onSignOut,
  githubStatus,
  githubRepos,
  deployStatus,
  onConnectGitHub,
  onRefreshGitHubRepos,
  onRefreshDeployStatus,
  onPublishToSite,
  onSaveToCatalog,
  onBackToProjects,
  onToggleLibrary,
  onOpenProfile,
  darkSurface,
  onChangeDarkSurface,
  onNotify,
}) => {
  const initialDraft = useMemo(() => readInitialWorkspaceDraft(), []);
  const bootHydrationEligibleRef = useRef(!initialProject && !collabWorkspaceId && !initialFeature);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(
    () => initialDraft?.activeProjectId || null,
  );
  const [savedProjects, setSavedProjects] = useState<SavedWorkspaceProject[]>(
    () => readInitialSavedProjects(),
  );
  const [cloudSavedProjects, setCloudSavedProjects] = useState<CloudSavedWorkspaceProjectMeta[]>([]);
  const [loadingCloudProjectId, setLoadingCloudProjectId] = useState<string | null>(null);
  const [projectMenuOpen, setProjectMenuOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [confirmDeleteActive, setConfirmDeleteActive] = useState(false);
  const [pendingDeleteTarget, setPendingDeleteTarget] = useState<{
    kind: 'file' | 'folder';
    path: string;
    affectedCount?: number;
  } | null>(null);

  // Real-Time Multi-User Collaboration State
  const [activeCollabId, setActiveCollabId] = useState<string | null>(null);
  const [collabWorkspace, setCollabWorkspace] = useState<SharedWorkspaceDoc | null>(null);
  const [collabMembers, setCollabMembers] = useState<WorkspaceMemberRecord[]>([]);
  const [collabPresence, setCollabPresence] = useState<WorkspacePresenceRecord[]>([]);
  const [collabRefs, setCollabRefs] = useState<WorkspaceCollabRef[]>([]);
  const [collabJoinRequests, setCollabJoinRequests] = useState<WorkspaceJoinRequestRecord[]>([]);
  const [pendingOutgoingRequest, setPendingOutgoingRequest] =
    useState<PendingOutgoingCollabRequest | null>(null);
  const [collabModalOpen, setCollabModalOpen] = useState(false);
  const [collabModalTab, setCollabModalTab] = useState<CollabTab>('share');
  const [collabMessages, setCollabMessages] = useState<WorkspaceChatMessage[]>([]);
  const [collabNotes, setCollabNotes] = useState<WorkspaceNote[]>([]);
  const [collabChatOpen, setCollabChatOpen] = useState(false);
  const [collabDrawerTab, setCollabDrawerTab] = useState<'chat' | 'todos' | 'notebook'>('chat');
  const [collabChatReadAtMs, setCollabChatReadAtMs] = useState<number>(() => Date.now());
  const [joiningCollab, setJoiningCollab] = useState(false);
  const [collabErrorBanner, setCollabErrorBanner] = useState<string | null>(null);
  const [liveDiffsByPath, setLiveDiffsByPath] = useState<Record<string, FileLiveDiffState>>({});
  const [focusLineRequest, setFocusLineRequest] = useState<{
    path: string;
    line: number;
    column?: number;
    tone?: 'diff' | 'error';
    nonce: number;
  } | null>(null);
  const [findReplaceOpen, setFindReplaceOpen] = useState(false);
  const [findReplaceShowReplace, setFindReplaceShowReplace] = useState(false);
  const [findReplaceScope, setFindReplaceScope] = useState<'file' | 'project'>('file');
  const [findQuery, setFindQuery] = useState('');
  const [replaceQuery, setReplaceQuery] = useState('');
  const [findOptions, setFindOptions] = useState<FindReplaceOptions>({
    caseSensitive: false,
    wholeWord: false,
    useRegex: false,
  });
  const [activeMatchIndex, setActiveMatchIndex] = useState(0);
  const [focusSearchRequest, setFocusSearchRequest] = useState<{
    path: string;
    line: number;
    start: number;
    end: number;
    focusTextarea?: boolean;
    nonce: number;
  } | null>(null);
  const cloudFilePathsRef = useRef<Set<string>>(new Set());
  const pendingSyncPathsRef = useRef<Set<string>>(new Set());
  const lastCloudContentRef = useRef<Record<string, string>>({});
  const hasInitializedCloudBaselineRef = useRef(false);
  const lastLocalTypedAtRef = useRef<Record<string, number>>({});
  const fileSyncTimersRef = useRef<Record<string, number>>({});
  const editingIdleTimerRef = useRef<number | null>(null);
  const isEditingLocalRef = useRef(false);
  const lastPresenceSentRef = useRef<{
    workspaceId: string;
    activeFilePath: string | null;
    isEditing: boolean;
    sentAtMs: number;
  } | null>(null);
  const lastBundleResultRef = useRef<{
    sig: string;
    nonCssSig: string;
    payload: PreviewBundleSuccessPayload;
  } | null>(null);
  const lastRenderedPlainSigRef = useRef<{
    nonCssSig: string;
    docEmpty: boolean;
  } | null>(null);
  const hotCssDirtyRef = useRef(false);
  const warmedEsbuildRef = useRef(false);
  const autoJoinedRouteRef = useRef<string | null>(null);
  const seenPendingReqIdsRef = useRef<Set<string>>(new Set());

  const [siteTitle, setSiteTitle] = useState(() => initialDraft?.siteTitle || 'Untitled Site');
  const [renamingProjectTitle, setRenamingProjectTitle] = useState(false);
  const [projectRenameDraft, setProjectRenameDraft] = useState('');
  const [siteDescription, setSiteDescription] = useState(() => initialDraft?.description || '');
  const [files, setFiles] = useState<WorkspaceFile[]>(() => initialDraft?.files || []);
  const [openTabs, setOpenTabs] = useState<string[]>(() => {
    if (!initialDraft?.files?.length) return [];
    const textPaths = initialDraft.files.filter((f) => !f.isBinary).slice(0, 4).map((f) => f.path);
    if (initialDraft.activeFilePath && !textPaths.includes(initialDraft.activeFilePath)) {
      textPaths.unshift(initialDraft.activeFilePath);
    }
    return textPaths;
  });
  const [activeFilePath, setActiveFilePath] = useState<string | null>(
    () => initialDraft?.activeFilePath || (initialDraft?.files ? pickInitialEntryPath(initialDraft.files) : null),
  );
  const [customFolders, setCustomFolders] = useState<string[]>(() => initialDraft?.folders || []);
  const [collapsedDirs, setCollapsedDirs] = useState<Record<string, boolean>>({});
  const [sourceOrigin, setSourceOrigin] = useState(() => initialDraft?.sourceOrigin || '');
  const [customDomain, setCustomDomain] = useState(() => initialDraft?.customDomain || '');

  const [creatingFile, setCreatingFile] = useState(false);
  const newFileInputRef = useRef<HTMLInputElement | null>(null);
  const [newFilename, setNewFilename] = useState('');
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [bulkStructureOpen, setBulkStructureOpen] = useState(false);
  const [bulkStructureBaseDir, setBulkStructureBaseDir] = useState('');
  const [treeMapOpen, setTreeMapOpen] = useState(false);
  const [addFilesTargetDir, setAddFilesTargetDir] = useState<string>('');
  const [explorerFilter, setExplorerFilter] = useState('');
  const [explorerScope, setExplorerScope] = useState<'all' | 'assets'>('all');
  const [renamingPath, setRenamingPath] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [renamingFolderPath, setRenamingFolderPath] = useState<string | null>(null);
  const [folderRenameValue, setFolderRenameValue] = useState('');
  const [renamingTabPath, setRenamingTabPath] = useState<string | null>(null);
  const [tabRenameValue, setTabRenameValue] = useState('');
  const [draggedTreeItem, setDraggedTreeItem] = useState<{
    type: 'file' | 'dir';
    path: string;
  } | null>(null);
  const [dropTargetDir, setDropTargetDir] = useState<string | null>(null);
  const [unsavedPaths, setUnsavedPaths] = useState<string[]>([]);
  const [sessionTouchedPaths, setSessionTouchedPaths] = useState<string[]>([]);

  const [explorerFilterOpen, setExplorerFilterOpen] = useState(false);
  const explorerFilterInputRef = useRef<HTMLInputElement | null>(null);
  const [explorerActionsMenuOpen, setExplorerActionsMenuOpen] = useState(false);
  const explorerActionsMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!explorerActionsMenuOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (
        explorerActionsMenuRef.current &&
        !explorerActionsMenuRef.current.contains(e.target as Node)
      ) {
        setExplorerActionsMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExplorerActionsMenuOpen(false);
    };
    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [explorerActionsMenuOpen]);

  const [snapshots, setSnapshots] = useState<WorkspaceSnapshot[]>(() => readInitialSnapshots());
  const [snapshotsOpen, setSnapshotsOpen] = useState(false);
  const [snapshotLabel, setSnapshotLabel] = useState('');

  const [viewMode, setViewMode] = useState<ViewMode>('preview');
  const viewModeRef = useRef<ViewMode>(viewMode);
  viewModeRef.current = viewMode;
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [sidebarWidth, setSidebarWidth] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem('lostatom-sidebar-width'));
      if (Number.isFinite(saved) && saved >= 176 && saved <= 360) return saved;
    } catch {
      // ignore storage errors
    }
    return 220;
  });
  const handleStartSidebarResize = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = sidebarWidth;
    let latestWidth = startWidth;
    const onMove = (moveEvent: PointerEvent) => {
      latestWidth = Math.max(176, Math.min(360, startWidth + (moveEvent.clientX - startX)));
      setSidebarWidth(latestWidth);
    };
    const onUp = () => {
      try {
        localStorage.setItem('lostatom-sidebar-width', String(latestWidth));
      } catch {
        // ignore storage errors
      }
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };
  const [sidebarActionsOpen, setSidebarActionsOpen] = useState<boolean>(() => {
    try {
      return localStorage.getItem('lostatom-sidebar-actions') !== 'hidden';
    } catch {
      return true;
    }
  });
  const toggleSidebarActions = () => {
    setSidebarActionsOpen((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('lostatom-sidebar-actions', next ? 'shown' : 'hidden');
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };
  const [viewport, setViewport] = useState<ViewportSize>('desktop');
  const PREVIEW_ZOOM_STEPS = [25, 50, 67, 75, 90, 100, 110, 125, 150, 175, 200] as const;
  const [previewZoom, setPreviewZoom] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem('lostatom-preview-zoom'));
      if (Number.isFinite(saved) && saved >= 25 && saved <= 200) {
        return Math.round(saved);
      }
    } catch {
      // ignore storage errors
    }
    return 100;
  });
  const updatePreviewZoom = (nextZoom: number) => {
    const clamped = Math.min(200, Math.max(25, Math.round(nextZoom)));
    setPreviewZoom(clamped);
    try {
      localStorage.setItem('lostatom-preview-zoom', String(clamped));
    } catch {
      // ignore storage errors
    }
  };
  const stepPreviewZoom = (direction: -1 | 1) => {
    if (direction < 0) {
      const lower = [...PREVIEW_ZOOM_STEPS].reverse().find((step) => step < previewZoom);
      updatePreviewZoom(lower ?? PREVIEW_ZOOM_STEPS[0]);
    } else {
      const higher = PREVIEW_ZOOM_STEPS.find((step) => step > previewZoom);
      updatePreviewZoom(higher ?? PREVIEW_ZOOM_STEPS[PREVIEW_ZOOM_STEPS.length - 1]);
    }
  };
  const [previewFullscreen, setPreviewFullscreen] = useState(false);
  const [previewNonce, setPreviewNonce] = useState(0);
  const [accentColor, setAccentColor] = useState('#1d4ed8');
  const [previewEntryPath, setPreviewEntryPath] = useState<string | null>(null);
  const [previewHash, setPreviewHash] = useState('');
  const [previewHistory, setPreviewHistory] = useState<string[]>([]);
  const [isBundlingPreview, setIsBundlingPreview] = useState(false);
  const [previewBundleErrors, setPreviewBundleErrors] = useState<
    Array<{ file: string; line: number; column: number; text: string }>
  >([]);
  const [consoleOpen, setConsoleOpen] = useState(false);
  const [consoleLogs, setConsoleLogs] = useState<PreviewConsoleEntry[]>([]);
  const [debouncedDoc, setDebouncedDoc] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [localServerEnabled, setLocalServerEnabled] = useState<boolean>(() =>
    Boolean(initialDraft?.files?.length && shouldAutoStartLocalServerForFiles(initialDraft.files)),
  );
  const localServerTokenRef = useRef<string | null>(null);
  const localServerSignaturesRef = useRef<Map<string, string>>(new Map());
  const lastLocalServeFilesSigRef = useRef<string>('');
  const lastLocalServeProjectIdRef = useRef<string | null>(activeProjectId);
  const [localServerUrl, setLocalServerUrl] = useState<string | null>(null);
  const [isServingLocal, setIsServingLocal] = useState(false);
  const [localServerRetryNonce, setLocalServerRetryNonce] = useState(0);
  const [localServerSlow, setLocalServerSlow] = useState(false);
  const [realBuildEnabled, setRealBuildEnabled] = useState(false);
  const [realBuildMode, setRealBuildMode] = useState<RealPreviewMode>('auto');
  const [realBuildStatus, setRealBuildStatus] = useState<RealPreviewBuildStatus | null>(null);
  const [realBuildUrl, setRealBuildUrl] = useState<string | null>(null);
  const [realBuildRetryNonce, setRealBuildRetryNonce] = useState(0);
  const realBuildTokenRef = useRef<string | null>(null);
  const realBuildLogEndRef = useRef<HTMLDivElement | null>(null);
  const hasPackageJson = useMemo(() => workspaceHasPackageJson(files), [files]);
  const [isRunningNodeFile, setIsRunningNodeFile] = useState(false);
  const [activeRunSessionId, setActiveRunSessionId] = useState<string | null>(null);
  const [liveStdinInput, setLiveStdinInput] = useState('');
  const [liveStdinSentEof, setLiveStdinSentEof] = useState(false);
  const [runStdin, setRunStdin] = useState('');
  const [showStdinInput, setShowStdinInput] = useState(false);
  const [terminalDock, setTerminalDock] = useState<TerminalDockMode>(() => {
    try {
      const saved = localStorage.getItem('lostatom-terminal-dock');
      if (saved === 'bottom' || saved === 'right' || saved === 'popup') {
        return saved;
      }
    } catch {
      // ignore storage errors
    }
    return 'bottom';
  });
  const selectTerminalDock = (next: TerminalDockMode) => {
    setTerminalDock(next);
    try {
      localStorage.setItem('lostatom-terminal-dock', next);
    } catch {
      // ignore storage errors
    }
  };
  const runAbortRef = useRef<AbortController | null>(null);
  const activeRunSessionIdRef = useRef<string | null>(null);
  const terminalWorkspaceIdRef = useRef<string | null>(null);
  const [terminalCwd, setTerminalCwd] = useState('~');
  const [terminalHistory, setTerminalHistory] = useState<string[]>([]);
  const latestFilesRef = useRef(files);
  latestFilesRef.current = files;
  const latestCustomFoldersRef = useRef(customFolders);
  latestCustomFoldersRef.current = customFolders;
  const openStreamLineRef = useRef<{ id: number; level: 'log' | 'error' | 'warn' } | null>(null);
  const liveStdinInputRef = useRef<HTMLInputElement | null>(null);
  const consoleScrollRef = useRef<HTMLDivElement | null>(null);
  const manualLocalServerChoiceRef = useRef<boolean | null>(null);

  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [newProjectModalOpen, setNewProjectModalOpen] = useState(
    () => !initialDraft && !initialProject && !collabWorkspaceId && !initialFeature,
  );
  const [newProjectTitleInput, setNewProjectTitleInput] = useState('');
  const [newProjectDescInput, setNewProjectDescInput] = useState('');
  const [newProjectMode, setNewProjectMode] = useState<'fresh' | 'upload' | 'collab'>('fresh');
  const [newProjectFreshKind, setNewProjectFreshKind] = useState<'starter' | 'blank'>('starter');
  const [visionModalOpen, setVisionModalOpen] = useState(false);
  const [visionFrame, setVisionFrame] = useState<VisionFramePayload | null>(null);
  const [visionSourceMode, setVisionSourceMode] = useState<VisionSourceMode>('webcam');
  const [visionSourceWarning, setVisionSourceWarning] = useState<string | null>(null);
  const [visionDetectorStatus, setVisionDetectorStatus] = useState<string | null>(null);
  const [newProjectCollabCode, setNewProjectCollabCode] = useState('');
  const [newProjectCollabError, setNewProjectCollabError] = useState<string | null>(null);
  const [joiningFromNewProject, setJoiningFromNewProject] = useState(false);
  const [pendingSwitchAction, setPendingSwitchAction] = useState<
    | { kind: 'new_project'; defaultMode: 'fresh' | 'upload' | 'collab' }
    | { kind: 'close_project' }
    | { kind: 'open_saved'; project: SavedWorkspaceProject }
    | { kind: 'open_import_github' }
    | { kind: 'back_to_projects' }
    | null
  >(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const addFilesInputRef = useRef<HTMLInputElement | null>(null);
  const addFolderInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const zipInputRef = useRef<HTMLInputElement | null>(null);
  const newProjFilesInputRef = useRef<HTMLInputElement | null>(null);
  const newProjFolderInputRef = useRef<HTMLInputElement | null>(null);
  const newProjZipInputRef = useRef<HTMLInputElement | null>(null);
  const projectMenuRef = useRef<HTMLDivElement | null>(null);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);
  const accountMenuRef = useRef<HTMLDivElement | null>(null);
  const previewIframeRef = useRef<HTMLIFrameElement | null>(null);
  const previewStageRef = useRef<HTMLDivElement | null>(null);
  const consoleIdRef = useRef(1);
  const fileHistoryRef = useRef<
    Record<string, { past: string[]; future: string[]; lastEditAt: number }>
  >({});
  const [, setHistoryVersion] = useState(0);

  // Import GitHub dialog
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importRepoTarget, setImportRepoTarget] = useState('');
  const [importingRepo, setImportingRepo] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);

  // GitHub Setup & Pages Sync modal + persistent target preferences
  const [githubPrefs, setGithubPrefs] = useState<GitHubPushPrefs>(() => loadGitHubPushPrefs());
  const [githubSetupOpen, setGithubSetupOpen] = useState(false);
  const [githubWorkflowTab, setGithubWorkflowTab] = useState<GitHubWorkflowTab>('push');
  const [npmModalOpen, setNpmModalOpen] = useState(false);
  const [npmInitialCategory, setNpmInitialCategory] = useState<NpmCatalogCategoryId>('all');
  const [npmInitialQuery, setNpmInitialQuery] = useState('');
  const [commandTerminalOpen, setCommandTerminalOpen] = useState(false);
  const [syncMode, setSyncMode] = useState<'new' | 'existing'>(() =>
    loadGitHubPushPrefs().lastRepoFullName ? 'existing' : 'new',
  );
  const [selectedRepo, setSelectedRepo] = useState(() => loadGitHubPushPrefs().lastRepoFullName);
  const [customRepoInputMode, setCustomRepoInputMode] = useState(false);
  const [newRepoName, setNewRepoName] = useState('untitled-site');
  const [syncPrivate, setSyncPrivate] = useState(false);
  const [syncBranch, setSyncBranch] = useState(() => loadGitHubPushPrefs().lastBranch || 'main');
  const [syncFolder, setSyncFolder] = useState(() => loadGitHubPushPrefs().lastFolder || '');
  const [commitMessage, setCommitMessage] = useState('');
  const [commitDescription, setCommitDescription] = useState('');
  const [showCommitDescription, setShowCommitDescription] = useState(false);
  const [lastPushedCommitMessage, setLastPushedCommitMessage] = useState<string | null>(null);
  const [enableGitHubPages, setEnableGitHubPages] = useState(
    () => loadGitHubPushPrefs().enableGitHubPages,
  );
  const [syncingGitHub, setSyncingGitHub] = useState(false);
  const [quickPushingGitHub, setQuickPushingGitHub] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncWorkflowBlocked, setSyncWorkflowBlocked] = useState(false);
  const [syncResult, setSyncResult] = useState<GitHubSyncResult | null>(null);

  // Multi-Host Deploy modal + session deployment ledger
  const [deployOpen, setDeployOpen] = useState(false);
  const [deployProvider, setDeployProvider] = useState<DeployProvider>('netlify');
  const [deployments, setDeployments] = useState<
    Partial<Record<DeployProvider, DeployResult>>
  >({});
  const [todoPanelOpen, setTodoPanelOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [codeSwapOpen, setCodeSwapOpen] = useState(false);
  const [auditModalOpen, setAuditModalOpen] = useState(false);
  const [codeSwapPrefillFind, setCodeSwapPrefillFind] = useState('');
  const [codeContextMenu, setCodeContextMenu] = useState<{
    x: number;
    y: number;
    mode: 'code' | 'workspace';
    selectionStart: number;
    selectionEnd: number;
    selectedText: string;
    editorTextarea: HTMLTextAreaElement | null;
  } | null>(null);
  const [personaliseSubmenuOpen, setPersonaliseSubmenuOpen] = useState(false);
  const [codeColorSubmenuOpen, setCodeColorSubmenuOpen] = useState(false);
  const [submenuPinned, setSubmenuPinned] = useState<'colors' | 'personalise' | null>(null);
  const submenuTimerRef = useRef<number | null>(null);
  const clearSubmenuTimer = () => {
    if (submenuTimerRef.current !== null) {
      window.clearTimeout(submenuTimerRef.current);
      submenuTimerRef.current = null;
    }
  };
  const enterSubmenuRow = (which: 'colors' | 'personalise') => {
    clearSubmenuTimer();
    if (submenuPinned && submenuPinned !== which) return;
    const otherOpen =
      which === 'colors' ? personaliseSubmenuOpen : codeColorSubmenuOpen;
    if (otherOpen) {
      submenuTimerRef.current = window.setTimeout(() => {
        setCodeColorSubmenuOpen(which === 'colors');
        setPersonaliseSubmenuOpen(which === 'personalise');
      }, 180);
      return;
    }
    setCodeColorSubmenuOpen(which === 'colors');
    setPersonaliseSubmenuOpen(which === 'personalise');
  };
  const leaveSubmenuRow = (which: 'colors' | 'personalise') => {
    if (submenuPinned === which) return;
    clearSubmenuTimer();
    submenuTimerRef.current = window.setTimeout(() => {
      if (which === 'colors') setCodeColorSubmenuOpen(false);
      else setPersonaliseSubmenuOpen(false);
    }, 240);
  };
  const togglePinSubmenu = (which: 'colors' | 'personalise') => {
    clearSubmenuTimer();
    if (submenuPinned === which) {
      setSubmenuPinned(null);
      setCodeColorSubmenuOpen(false);
      setPersonaliseSubmenuOpen(false);
      return;
    }
    setSubmenuPinned(which);
    setCodeColorSubmenuOpen(which === 'colors');
    setPersonaliseSubmenuOpen(which === 'personalise');
  };
  const [codeColorTemplate, setCodeColorTemplate] = useState<CodeColorTemplateId>(() => {
    try {
      const saved = localStorage.getItem('lostatom-code-color-template');
      if (saved && CODE_COLOR_TEMPLATES.some((t) => t.id === saved)) {
        return saved as CodeColorTemplateId;
      }
    } catch {
      // ignore storage errors
    }
    return 'default';
  });
  const selectCodeColorTemplate = (next: CodeColorTemplateId) => {
    setCodeColorTemplate(next);
    try {
      localStorage.setItem('lostatom-code-color-template', next);
    } catch {
      // ignore storage errors
    }
    const matched = CODE_COLOR_TEMPLATES.find((t) => t.id === next);
    onNotify(`Code colors: ${matched?.label ?? next}`);
  };
  const [localDarkSurface, setLocalDarkSurface] = useState<'default' | 'black'>(() => {
    try {
      return localStorage.getItem('lostatom-dark-surface') === 'black' ? 'black' : 'default';
    } catch {
      return 'default';
    }
  });
  const activeDarkSurface = darkSurface ?? localDarkSurface;
  const isBlackSurface = activeDarkSurface === 'black';
  const toolbarBoxClass = isBlackSurface
    ? 'bg-white dark:bg-[#0a0a0d] border-zinc-200/90 dark:border-white/[0.1] text-zinc-700 dark:text-zinc-200 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-50 dark:hover:bg-white/[0.06] hover:border-zinc-300 dark:hover:border-white/[0.18]'
    : 'bg-white dark:bg-zinc-900 border-zinc-200/90 dark:border-zinc-800 text-zinc-700 dark:text-zinc-200 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-50 dark:hover:bg-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700';
  const toolbarActiveBoxClass = isBlackSurface
    ? 'bg-zinc-100 dark:bg-white/[0.12] border-zinc-300 dark:border-white/[0.22] text-zinc-950 dark:text-white'
    : 'bg-zinc-100 dark:bg-zinc-800 border-zinc-300 dark:border-zinc-700 text-zinc-950 dark:text-white';
  const selectDarkSurface = (next: 'default' | 'black') => {
    setLocalDarkSurface(next);
    if (onChangeDarkSurface) {
      onChangeDarkSurface(next);
      return;
    }
    document.documentElement.classList.add('dark');
    document.documentElement.dataset.darkSurface = next;
    try {
      localStorage.setItem('draftline-theme', 'dark');
      localStorage.setItem('lostatom-dark-surface', next);
    } catch {
      // ignore storage errors
    }
    onNotify(next === 'black' ? 'Background set to Dark Black' : 'Background set to Default');
  };
  const codeContextMenuRef = useRef<HTMLDivElement | null>(null);
  const editorPaneRef = useRef<HTMLDivElement | null>(null);
  const [workspaceTodos, setWorkspaceTodos] = useState<TodoItem[]>(() => readLocalTodos());

  // Direct Publish Modal (publish straight to Draftline site OR choose external host)
  const [publishModalOpen, setPublishModalOpen] = useState(false);
  const [publishTab, setPublishTab] = useState<'site' | 'hosting'>('site');
  const [pubTitle, setPubTitle] = useState('');
  const [pubSummary, setPubSummary] = useState('');
  const [pubCategory, setPubCategory] = useState<ProjectCategory>('Landing Page');
  const [pubPriceDollars, setPubPriceDollars] = useState('0');
  const [pubStackLabel, setPubStackLabel] = useState('HTML · CSS · JS');
  const [pubLicense, setPubLicense] = useState<LicenseType>('Personal Use');
  const [pubCoverImage, setPubCoverImage] = useState('');
  const [pubCoverLoading, setPubCoverLoading] = useState(false);
  const [pubCoverDragActive, setPubCoverDragActive] = useState(false);
  const [publishingToSite, setPublishingToSite] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);
  const [publishSuccessTitle, setPublishSuccessTitle] = useState<string | null>(null);

  const hasFiles = files.length > 0;
  const hasTreeEntries = files.length > 0 || customFolders.length > 0;
  const myCollabRole: WorkspaceMemberRole | null = useMemo(() => {
    if (!activeCollabId || !user) return null;
    if (collabWorkspace?.ownerId === user.uid) return 'owner';
    return collabMembers.find((m) => m.userId === user.uid)?.role || null;
  }, [activeCollabId, user, collabWorkspace, collabMembers]);
  const isCollabOwner = Boolean(
    activeCollabId && user && (collabWorkspace?.ownerId === user.uid || myCollabRole === 'owner'),
  );
  const pendingJoinRequestsCount = useMemo(
    () => (isCollabOwner ? collabJoinRequests.filter((r) => r.status === 'pending').length : 0),
    [isCollabOwner, collabJoinRequests],
  );
  const isCollabReadOnly = Boolean(activeCollabId && myCollabRole === 'viewer');
  const otherOnlinePresence = useMemo(() => {
    const now = Date.now();
    return collabPresence.filter(
      (p) => p.userId !== user?.uid && now - p.lastSeenAtMs <= 65_000,
    );
  }, [collabPresence, user?.uid]);
  const isViewingCollabChat =
    (collabChatOpen && collabDrawerTab === 'chat') ||
    (collabModalOpen && collabModalTab === 'chat');
  const unreadChatCount = useMemo(() => {
    if (!activeCollabId || isViewingCollabChat) return 0;
    return collabMessages.filter(
      (m) => m.senderUid !== user?.uid && m.createdAtMs > collabChatReadAtMs,
    ).length;
  }, [activeCollabId, isViewingCollabChat, collabMessages, user?.uid, collabChatReadAtMs]);
  const liveDiffTotals = useMemo(() => {
    let filesChanged = 0;
    let added = 0;
    let modified = 0;
    let deleted = 0;
    for (const state of Object.values(liveDiffsByPath)) {
      const sum = summarizeFileLiveDiff(state);
      if (sum.totalLinesHighlighted > 0 || sum.deletedLineCount > 0) {
        filesChanged++;
        added += sum.addedCount;
        modified += sum.modifiedCount;
        deleted += sum.deletedLineCount;
      }
    }
    return { filesChanged, added, modified, deleted };
  }, [liveDiffsByPath]);
  const derivedCode = useMemo(() => derivePrimaryCodeFromFiles(files), [files]);
  const assetFilesCount = useMemo(
    () => files.filter((f) => isProjectAssetFile(f)).length,
    [files],
  );
  const effectiveExplorerScope = assetFilesCount > 0 ? explorerScope : 'all';
  const visibleFiles = useMemo(() => {
    const q = explorerFilter.trim().toLowerCase();
    return files.filter((f) => {
      if (effectiveExplorerScope === 'assets' && !isProjectAssetFile(f)) return false;
      if (q && !f.path.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [files, explorerFilter, effectiveExplorerScope]);
  const visibleFolders = useMemo(() => {
    if (effectiveExplorerScope === 'assets') return [];
    const q = explorerFilter.trim().toLowerCase();
    if (!q) return customFolders;
    return customFolders.filter((folder) => folder.toLowerCase().includes(q));
  }, [customFolders, explorerFilter, effectiveExplorerScope]);
  const fileTree = useMemo(
    () => buildFileTree(visibleFiles, visibleFolders),
    [visibleFiles, visibleFolders],
  );
  const allTreeDirPaths = useMemo(() => collectTreeDirPaths(fileTree), [fileTree]);
  const areAllDirsCollapsed = useMemo(
    () =>
      allTreeDirPaths.length > 0 &&
      allTreeDirPaths.every((dirPath) => Boolean(collapsedDirs[dirPath])),
    [allTreeDirPaths, collapsedDirs],
  );
  const htmlPages = useMemo(
    () =>
      files
        .filter((f) => !f.isBinary && /\.html?$/i.test(f.path))
        .sort((a, b) => a.path.localeCompare(b.path)),
    [files],
  );
  const previewEntries = useMemo(() => {
    const hasIndexHtml = htmlPages.some(
      (f) => f.path.toLowerCase() === 'index.html' || f.path.toLowerCase().endsWith('/index.html'),
    );
    const rankPath = (p: string) => {
      const lower = p.toLowerCase();
      if (/(?:^|\/)(?:src\/)?main\.(tsx|jsx|ts|js|vue)$/i.test(lower)) return 0;
      if (/(?:^|\/)(?:src\/)?index\.(tsx|jsx|ts|js|vue)$/i.test(lower)) return 1;
      if (/(?:^|\/)app\/page\.(tsx|jsx|ts|js)$/i.test(lower)) return 2;
      if (/(?:^|\/)pages\/index\.(tsx|jsx|ts|js)$/i.test(lower)) return 3;
      if (/(?:^|\/)(?:src\/)?app\.(tsx|jsx|ts|js|vue)$/i.test(lower)) return 4;
      if (/\.(tsx|jsx|vue)$/i.test(lower)) return 5;
      if (/(?:^|\/)readme\.(md|mdx|markdown)$/i.test(lower)) return 6;
      if (/\.(md|mdx|markdown)$/i.test(lower)) return 7;
      if (/\.svg$/i.test(lower)) return 8;
      return 9;
    };
    const appEntryCandidates = files
      .filter(
        (f) =>
          !f.isBinary &&
          /(?:^|\/)(?:src\/)?(?:main|index|app)\.(tsx|jsx|vue)$|(?:^|\/)(?:src\/)?app\/page\.(tsx|jsx|ts|js)$|(?:^|\/)(?:src\/)?pages\/index\.(tsx|jsx|ts|js)$/i.test(
            f.path,
          ),
      )
      .sort((a, b) => rankPath(a.path) - rankPath(b.path) || a.path.localeCompare(b.path));

    if (htmlPages.length > 0) {
      if (!hasIndexHtml && appEntryCandidates.length > 0) {
        const seen = new Set(htmlPages.map((h) => h.path));
        return [...htmlPages, ...appEntryCandidates.filter((a) => !seen.has(a.path))];
      }
      return htmlPages;
    }

    const candidates = files.filter(
      (f) =>
        !f.isBinary &&
        !/(^|\/)(vite|tailwind|postcss|vitest|playwright|next|eslint|drizzle)\.config\./i.test(f.path) &&
        !/\.d\.ts$/i.test(f.path) &&
        /\.(tsx|jsx|vue|md|mdx|markdown|svg)$/i.test(f.path),
    );
    if (candidates.length > 0) {
      return [...candidates].sort(
        (a, b) => rankPath(a.path) - rankPath(b.path) || a.path.localeCompare(b.path),
      );
    }
    return files
      .filter((f) => !f.isBinary && /\.(ts|mts|cts|m?js)$/i.test(f.path) && !/\.d\.ts$/i.test(f.path))
      .sort((a, b) => rankPath(a.path) - rankPath(b.path) || a.path.localeCompare(b.path));
  }, [files, htmlPages]);
  const activePreviewPath = useMemo(() => {
    if (previewEntryPath && previewEntries.some((f) => f.path === previewEntryPath)) {
      return previewEntryPath;
    }
    return (
      previewEntries.find((f) => f.path.toLowerCase() === 'index.html')?.path ||
      previewEntries.find((f) => f.path.toLowerCase().endsWith('/index.html'))?.path ||
      previewEntries[0]?.path ||
      null
    );
  }, [previewEntryPath, previewEntries]);
  const mergedSavedProjects = useMemo(() => {
    const localMap = new Map(savedProjects.map((p) => [p.id, p]));
    const combined: Array<
      SavedWorkspaceProject & { fileCount: number; isCloudSaved: boolean }
    > = [];
    const seen = new Set<string>();

    for (const cloud of cloudSavedProjects) {
      seen.add(cloud.id);
      const localMatch = localMap.get(cloud.id);
      combined.push({
        id: cloud.id,
        siteTitle: cloud.siteTitle,
        description: cloud.description,
        files: localMatch?.files || [],
        folders: cloud.folders,
        sourceOrigin: cloud.sourceOrigin,
        customDomain: cloud.customDomain,
        activeFilePath: cloud.activeFilePath,
        updatedAtMs: cloud.updatedAtMs,
        fileCount: cloud.fileCount,
        isCloudSaved: true,
      });
    }

    for (const local of savedProjects) {
      if (seen.has(local.id)) continue;
      combined.push({
        ...local,
        fileCount: local.files.length,
        isCloudSaved: false,
      });
    }

    return combined.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  }, [cloudSavedProjects, savedProjects]);

  // Subscribe to personal workspace projects saved in Firebase Firestore for signed-in user
  useEffect(() => {
    if (!user) {
      setCloudSavedProjects([]);
      return;
    }
    return subscribeToUserSavedProjects(user.uid, (list) => {
      setCloudSavedProjects(list);
    });
  }, [user]);

  const activeFile = useMemo(
    () => files.find((f) => f.path === activeFilePath) || null,
    [files, activeFilePath],
  );

  useEffect(() => {
    clearSubmenuTimer();
    setCodeContextMenu(null);
    setPersonaliseSubmenuOpen(false);
    setCodeColorSubmenuOpen(false);
    setSubmenuPinned(null);
  }, [activeFilePath, viewMode]);

  useEffect(() => {
    if (!codeContextMenu) {
      clearSubmenuTimer();
      setPersonaliseSubmenuOpen(false);
      setCodeColorSubmenuOpen(false);
      setSubmenuPinned(null);
      return;
    }
    return () => {
      clearSubmenuTimer();
    };
  }, [codeContextMenu]);

  useEffect(() => {
    if (!codeContextMenu) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (codeContextMenuRef.current && !codeContextMenuRef.current.contains(e.target as Node)) {
        setCodeContextMenu(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setCodeContextMenu(null);
      }
    };
    const handleDismiss = () => setCodeContextMenu(null);
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleDismiss);
    window.addEventListener('scroll', handleDismiss, true);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleDismiss);
      window.removeEventListener('scroll', handleDismiss, true);
    };
  }, [codeContextMenu]);

  // Subscribe to user's shared workspace refs when signed in
  useEffect(() => {
    if (!user) {
      setCollabRefs([]);
      return;
    }
    return subscribeToUserCollabRefs(user.uid, setCollabRefs);
  }, [user]);

  // Subscribe to shared collaboration room todos, personal Firebase todos, or local browser todos
  useEffect(() => {
    if (activeCollabId && user && user.emailVerified) {
      return subscribeToWorkspaceTodos(activeCollabId, (items) => {
        setWorkspaceTodos(items);
      });
    }
    if (user && user.emailVerified) {
      return subscribeToPersonalTodos(user.uid, (items) => {
        setWorkspaceTodos(items);
      });
    }
    setWorkspaceTodos(readLocalTodos());
    const onLocalSync = () => setWorkspaceTodos(readLocalTodos());
    window.addEventListener('draftline-local-todos-updated', onLocalSync);
    return () => {
      window.removeEventListener('draftline-local-todos-updated', onLocalSync);
    };
  }, [activeCollabId, user]);

  const workspaceTodoProjectKey = activeProjectId || (siteTitle.trim() ? `site:${slugify(siteTitle)}` : 'general');
  const workspaceTodoProjectLabel = siteTitle.trim() || 'Workspace';

  const activeWorkspaceTodoCount = useMemo(
    () => workspaceTodos.filter((t) => !t.completed).length,
    [workspaceTodos],
  );

  const handleWorkspaceAddTodo = async (title: string, priority: TodoPriority) => {
    try {
      if (activeCollabId && user && user.emailVerified) {
        if (isCollabReadOnly) {
          onNotify('Viewer role cannot add tasks in this room.');
          return;
        }
        await createWorkspaceTodo({
          workspaceId: activeCollabId,
          user,
          title,
          priority,
        });
        return;
      }
      if (user && user.emailVerified) {
        await createPersonalTodo({
          user,
          title,
          priority,
          projectKey: workspaceTodoProjectKey,
          projectLabel: workspaceTodoProjectLabel,
        });
        return;
      }
      const now = Date.now();
      const next: TodoItem[] = [
        {
          id: generateTodoId(),
          title,
          completed: false,
          priority,
          projectKey: workspaceTodoProjectKey,
          projectLabel: workspaceTodoProjectLabel,
          createdAtMs: now,
          updatedAtMs: now,
          source: 'local',
        },
        ...readLocalTodos(),
      ];
      writeLocalTodos(next);
      setWorkspaceTodos(next);
    } catch {
      onNotify('Could not add task. Please try again.');
    }
  };

  const handleWorkspaceToggleTodo = async (todo: TodoItem) => {
    const nextCompleted = !todo.completed;
    if (activeCollabId && user && user.emailVerified) {
      if (isCollabReadOnly) {
        onNotify('Viewer role cannot update tasks in this room.');
        return;
      }
      setWorkspaceTodos((prev) =>
        prev.map((t) =>
          t.id === todo.id ? { ...t, completed: nextCompleted, updatedAtMs: Date.now() } : t,
        ),
      );
      try {
        await updateWorkspaceTodo({
          workspaceId: activeCollabId,
          user,
          todoId: todo.id,
          patch: { completed: nextCompleted },
        });
      } catch {
        setWorkspaceTodos((prev) =>
          prev.map((t) => (t.id === todo.id ? { ...t, completed: todo.completed } : t)),
        );
        onNotify('Could not update task. Please try again.');
      }
      return;
    }
    if (user && user.emailVerified) {
      setWorkspaceTodos((prev) =>
        prev.map((t) =>
          t.id === todo.id ? { ...t, completed: nextCompleted, updatedAtMs: Date.now() } : t,
        ),
      );
      try {
        await updatePersonalTodo({
          user,
          todoId: todo.id,
          patch: { completed: nextCompleted },
        });
      } catch {
        setWorkspaceTodos((prev) =>
          prev.map((t) => (t.id === todo.id ? { ...t, completed: todo.completed } : t)),
        );
        onNotify('Could not update task. Please try again.');
      }
      return;
    }
    const now = Date.now();
    const next = readLocalTodos().map((t) =>
      t.id === todo.id ? { ...t, completed: nextCompleted, updatedAtMs: now } : t,
    );
    writeLocalTodos(next);
    setWorkspaceTodos(next);
  };

  const handleWorkspaceUpdateTodo = async (
    todoId: string,
    patch: { title?: string; priority?: TodoPriority },
  ) => {
    try {
      if (activeCollabId && user && user.emailVerified) {
        if (isCollabReadOnly) return;
        await updateWorkspaceTodo({
          workspaceId: activeCollabId,
          user,
          todoId,
          patch,
        });
        return;
      }
      if (user && user.emailVerified) {
        await updatePersonalTodo({ user, todoId, patch });
        return;
      }
      const now = Date.now();
      const next = readLocalTodos().map((t) =>
        t.id === todoId
          ? {
              ...t,
              ...(patch.title !== undefined ? { title: patch.title } : {}),
              ...(patch.priority !== undefined ? { priority: patch.priority } : {}),
              updatedAtMs: now,
            }
          : t,
      );
      writeLocalTodos(next);
      setWorkspaceTodos(next);
    } catch {
      onNotify('Could not save task changes.');
    }
  };

  const handleWorkspaceDeleteTodo = async (todoId: string) => {
    try {
      if (activeCollabId && user && user.emailVerified) {
        if (isCollabReadOnly) return;
        await deleteWorkspaceTodo({ workspaceId: activeCollabId, todoId });
        return;
      }
      if (user && user.emailVerified) {
        await deletePersonalTodo({ user, todoId });
        return;
      }
      const next = readLocalTodos().filter((t) => t.id !== todoId);
      writeLocalTodos(next);
      setWorkspaceTodos(next);
    } catch {
      onNotify('Could not delete task.');
    }
  };

  const handleWorkspaceClearCompletedTodos = async (completedIds: string[]) => {
    if (completedIds.length === 0) return;
    try {
      if (activeCollabId && user && user.emailVerified) {
        if (isCollabReadOnly) return;
        await clearCompletedWorkspaceTodos({ workspaceId: activeCollabId, todoIds: completedIds });
        return;
      }
      if (user && user.emailVerified) {
        await clearCompletedPersonalTodos({ user, todoIds: completedIds });
        return;
      }
      const removeSet = new Set(completedIds);
      const next = readLocalTodos().filter((t) => !removeSet.has(t.id));
      writeLocalTodos(next);
      setWorkspaceTodos(next);
    } catch {
      onNotify('Could not clear completed tasks.');
    }
  };

  const handleJoinCollabRoom = async (targetWsId: string, code: string | null) => {
    if (!user) {
      onNotify('Sign in with Google to join a shared workspace.');
      return;
    }
    setJoiningCollab(true);
    setCollabErrorBanner(null);
    try {
      const joined = await joinSharedWorkspace({
        user,
        workspaceId: targetWsId,
        inviteCode: code,
      });
      cloudFilePathsRef.current = new Set();
      lastCloudContentRef.current = {};
      hasInitializedCloudBaselineRef.current = false;
      setLiveDiffsByPath({});
      fileHistoryRef.current = {};
      setHistoryVersion((v) => v + 1);
      setFocusLineRequest(null);
      setFiles([]);
      setCustomFolders([]);
      setOpenTabs([]);
      setActiveFilePath(null);
      setUnsavedPaths([]);
      setActiveProjectId(null);
      setActiveCollabId(joined.workspaceId);
      onUpdateCollabRoute?.(joined.workspaceId, code || null);
      onNotify(`Joined "${joined.title}" (${joined.role})`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to join shared workspace.';
      setCollabErrorBanner(msg);
      throw err;
    } finally {
      setJoiningCollab(false);
    }
  };

  // Subscribe to incoming code-verified join requests when admin owns the active room
  useEffect(() => {
    if (!activeCollabId || !user || !isCollabOwner) {
      setCollabJoinRequests([]);
      seenPendingReqIdsRef.current = new Set();
      return;
    }
    return subscribeToWorkspaceJoinRequests({
      workspaceId: activeCollabId,
      ownerId: user.uid,
      onUpdate: (reqs) => {
        const nextPending = reqs.filter((r) => r.status === 'pending');
        for (const req of nextPending) {
          if (!seenPendingReqIdsRef.current.has(req.userId)) {
            onNotify(`${req.displayName} entered your code & sent a join request.`);
          }
        }
        seenPendingReqIdsRef.current = new Set(nextPending.map((r) => r.userId));
        setCollabJoinRequests(reqs);
      },
    });
  }, [activeCollabId, user, isCollabOwner]);

  // Subscribe to own pending join request so accepted collaborator auto-opens the workspace immediately
  useEffect(() => {
    if (!pendingOutgoingRequest || !user) return;
    const { workspaceId, workspaceTitle, code } = pendingOutgoingRequest;
    return subscribeToOwnJoinRequest({
      workspaceId,
      userId: user.uid,
      onUpdate: (req) => {
        if (!req) return;
        if (req.status === 'accepted') {
          setPendingOutgoingRequest(null);
          setCollabModalOpen(false);
          handleJoinCollabRoom(workspaceId, req.codeProvided || code)
            .then(() => {
              onNotify(`Accepted! Starting collaboration on "${workspaceTitle}".`);
            })
            .catch(() => {});
        } else if (req.status === 'declined') {
          setPendingOutgoingRequest((prev) =>
            prev && prev.workspaceId === workspaceId ? { ...prev, status: 'declined' } : prev,
          );
          onNotify(`Request to join "${workspaceTitle}" was declined by the admin.`);
        }
      },
    });
  }, [pendingOutgoingRequest?.workspaceId, user]);

  // Auto-join shared workspace when URL contains #/workspace?collab=...
  useEffect(() => {
    if (!collabWorkspaceId) return;
    if (!user) return;
    const routeKey = `${collabWorkspaceId}:${collabInviteCode || ''}:${user.uid}`;
    if (activeCollabId === collabWorkspaceId || autoJoinedRouteRef.current === routeKey) {
      return;
    }
    autoJoinedRouteRef.current = routeKey;
    handleJoinCollabRoom(collabWorkspaceId, collabInviteCode || null).catch(async () => {
      if (!collabInviteCode) return;
      try {
        const res = await submitCodeJoinRequest({ user, rawCodeInput: collabInviteCode });
        if (res.kind === 'already_member') {
          await handleJoinCollabRoom(res.workspaceId, res.code);
        } else {
          setPendingOutgoingRequest({
            workspaceId: res.workspaceId,
            workspaceTitle: res.workspaceTitle,
            ownerName: res.ownerName,
            code: res.code,
            status: 'pending',
            assignedRole: 'none',
          });
          setCollabModalTab('join');
          setCollabModalOpen(true);
        }
      } catch {
        // Invalid or expired code
      }
    });
  }, [collabWorkspaceId, collabInviteCode, user, activeCollabId]);

  // Real-time subscription to active shared workspace
  useEffect(() => {
    if (!activeCollabId || !user) {
      setCollabWorkspace(null);
      setCollabMembers([]);
      setCollabPresence([]);
      cloudFilePathsRef.current = new Set();
      lastCloudContentRef.current = {};
      hasInitializedCloudBaselineRef.current = false;
      setLiveDiffsByPath({});
      return;
    }

    const unsub = subscribeToSharedWorkspace({
      workspaceId: activeCollabId,
      userId: user.uid,
      onWorkspaceDoc: (wsDoc) => {
        if (!wsDoc) return;
        setCollabWorkspace((prev) => {
          if (
            prev &&
            prev.id === wsDoc.id &&
            prev.title === wsDoc.title &&
            prev.defaultAccess === wsDoc.defaultAccess &&
            prev.inviteCode === wsDoc.inviteCode &&
            prev.customDomain === wsDoc.customDomain &&
            prev.lastEditedBy === wsDoc.lastEditedBy &&
            prev.folders.length === wsDoc.folders.length &&
            prev.folders.every((f, idx) => f === wsDoc.folders[idx])
          ) {
            return prev;
          }
          return wsDoc;
        });
        setSiteTitle((prev) => (prev === wsDoc.title ? prev : wsDoc.title));
        setCustomFolders((prev) =>
          prev.length === wsDoc.folders.length &&
          prev.every((f, idx) => f === wsDoc.folders[idx])
            ? prev
            : wsDoc.folders,
        );
        const nextDomain = wsDoc.customDomain || '';
        setCustomDomain((prev) => (prev === nextDomain ? prev : nextDomain));
        if (wsDoc.inviteCode) {
          onUpdateCollabRoute?.(wsDoc.id, wsDoc.inviteCode);
        }
      },
      onMembers: (members) => {
        setCollabMembers(members);
      },
      onFiles: (remoteEvents) => {
        const remotePaths = new Set(remoteEvents.map((ev) => ev.file.path));
        cloudFilePathsRef.current = remotePaths;
        const now = Date.now();

        if (!hasInitializedCloudBaselineRef.current) {
          const initialBaseline: Record<string, string> = {};
          for (const ev of remoteEvents) {
            if (!ev.file.isBinary) {
              initialBaseline[ev.file.path] = ev.file.content;
            }
          }
          lastCloudContentRef.current = initialBaseline;
          hasInitializedCloudBaselineRef.current = true;
        } else {
          const remoteChangedFiles: Array<{
            path: string;
            prevCloudText: string;
            nextCloudText: string;
            authorUid: string;
            authorName: string;
            color: string;
            updatedAtMs: number;
          }> = [];
          const removedPaths: string[] = [];

          for (const existingPath of Object.keys(lastCloudContentRef.current)) {
            if (!remotePaths.has(existingPath)) {
              delete lastCloudContentRef.current[existingPath];
              removedPaths.push(existingPath);
            }
          }

          for (const ev of remoteEvents) {
            if (ev.file.isBinary) continue;
            const filePath = ev.file.path;
            if (pendingSyncPathsRef.current.has(filePath)) continue;
            const lastTyped = lastLocalTypedAtRef.current[filePath] || 0;
            const cooldownMs = ev.updatedByUid === user.uid ? 700 : 550;
            if (now - lastTyped < cooldownMs) continue;

            const prevCloudText = lastCloudContentRef.current[filePath] ?? '';
            const nextCloudText = ev.file.content;
            if (prevCloudText !== nextCloudText) {
              lastCloudContentRef.current[filePath] = nextCloudText;
              if (ev.updatedByUid && ev.updatedByUid !== user.uid) {
                remoteChangedFiles.push({
                  path: filePath,
                  prevCloudText,
                  nextCloudText,
                  authorUid: ev.updatedByUid,
                  authorName: ev.updatedByName || 'Collaborator',
                  color: pickCollaboratorColor(ev.updatedByUid),
                  updatedAtMs: ev.updatedAtMs || now,
                });
              }
            }
          }

          if (remoteChangedFiles.length > 0 || removedPaths.length > 0) {
            setLiveDiffsByPath((prevDiffs) => {
              const nextDiffs: Record<string, FileLiveDiffState> = { ...prevDiffs };
              for (const rm of removedPaths) {
                delete nextDiffs[rm];
              }
              for (const change of remoteChangedFiles) {
                const updated = mergeRemoteDiffHighlights({
                  prevState: nextDiffs[change.path],
                  oldText: change.prevCloudText,
                  newText: change.nextCloudText,
                  author: {
                    uid: change.authorUid,
                    name: change.authorName,
                    color: change.color,
                    updatedAtMs: change.updatedAtMs,
                  },
                });
                const summary = summarizeFileLiveDiff(updated);
                if (summary.totalLinesHighlighted > 0 || summary.deletedLineCount > 0) {
                  nextDiffs[change.path] = updated;
                } else {
                  delete nextDiffs[change.path];
                }
              }
              return nextDiffs;
            });
          }
        }

        setFiles((prevFiles) => {
          const prevMap = new Map(prevFiles.map((f) => [f.path, f]));
          const merged: WorkspaceFile[] = [];

          for (const ev of remoteEvents) {
            const localExisting = prevMap.get(ev.file.path);
            const lastTyped = lastLocalTypedAtRef.current[ev.file.path] || 0;
            const cooldownMs = ev.updatedByUid === user.uid ? 700 : 550;
            const hasPendingLocalSync =
              pendingSyncPathsRef.current.has(ev.file.path) ||
              Boolean(fileSyncTimersRef.current[ev.file.path]);
            if (localExisting && (hasPendingLocalSync || now - lastTyped < cooldownMs)) {
              merged.push(localExisting);
            } else if (
              localExisting &&
              localExisting.content === ev.file.content &&
              Boolean(localExisting.isBinary) === Boolean(ev.file.isBinary) &&
              localExisting.mimeType === ev.file.mimeType &&
              localExisting.dataUrl === ev.file.dataUrl
            ) {
              merged.push(localExisting);
            } else {
              merged.push(ev.file);
            }
          }

          // Keep any brand-new local file created within the last 1.5s while first write is in flight
          for (const lf of prevFiles) {
            if (!remotePaths.has(lf.path)) {
              const lastTyped = lastLocalTypedAtRef.current[lf.path] || 0;
              if (now - lastTyped < 1500) {
                merged.push(lf);
              }
            }
          }

          if (
            merged.length === prevFiles.length &&
            merged.every((f, idx) => f === prevFiles[idx])
          ) {
            return prevFiles;
          }
          return merged;
        });

        // Open initial file/tab when entering an active room with empty local view
        setActiveFilePath((prevActive) => {
          if (prevActive && remotePaths.has(prevActive)) return prevActive;
          const nextPick = pickInitialEntryPath(remoteEvents.map((e) => e.file));
          return nextPick || null;
        });
        setOpenTabs((prevTabs) => {
          const validTabs = prevTabs.filter((p) => remotePaths.has(p));
          if (validTabs.length > 0) {
            return validTabs.length === prevTabs.length ? prevTabs : validTabs;
          }
          return remoteEvents
            .map((e) => e.file)
            .filter((f) => !f.isBinary)
            .slice(0, 4)
            .map((f) => f.path);
        });
      },
      onPresence: (list) => {
        setCollabPresence(list);
      },
      onAccessRevoked: (reason) => {
        setActiveCollabId(null);
        setCollabWorkspace(null);
        setCollabMembers([]);
        setCollabPresence([]);
        setCollabMessages([]);
        setCollabNotes([]);
        setCollabChatOpen(false);
        pendingSyncPathsRef.current.clear();
        lastCloudContentRef.current = {};
        hasInitializedCloudBaselineRef.current = false;
        setLiveDiffsByPath({});
        onUpdateCollabRoute?.(null);
        onNotify(reason);
      },
    });

    return () => {
      unsub();
    };
  }, [activeCollabId, user]);

  // Real-time subscription to team chat messages inside active collaborative workspace
  useEffect(() => {
    if (!activeCollabId || !user) {
      setCollabMessages([]);
      setCollabChatOpen(false);
      return;
    }
    setCollabChatReadAtMs(Date.now());
    return subscribeToWorkspaceMessages({
      workspaceId: activeCollabId,
      onUpdate: (nextMessages) => {
        setCollabMessages(nextMessages);
      },
    });
  }, [activeCollabId, user]);

  // Real-time subscription to shared notebook pages inside active collaborative workspace
  useEffect(() => {
    if (!activeCollabId || !user || !user.emailVerified) {
      setCollabNotes([]);
      return;
    }
    return subscribeToWorkspaceNotes({
      workspaceId: activeCollabId,
      onUpdate: (nextNotes) => {
        setCollabNotes(nextNotes);
      },
    });
  }, [activeCollabId, user]);

  const handleCollabCreateNote = async (title: string, body = ''): Promise<string | void> => {
    if (!activeCollabId || !user || !user.emailVerified) return;
    if (isCollabReadOnly) {
      onNotify('Viewer role cannot create notes in this room.');
      return;
    }
    return createWorkspaceNote({
      workspaceId: activeCollabId,
      user,
      title,
      body,
    });
  };

  const handleCollabUpdateNote = async (
    noteId: string,
    patch: { title?: string; body?: string; pinned?: boolean },
  ): Promise<void> => {
    if (!activeCollabId || !user || !user.emailVerified) return;
    if (isCollabReadOnly) {
      onNotify('Viewer role cannot edit notes in this room.');
      return;
    }
    await updateWorkspaceNote({
      workspaceId: activeCollabId,
      user,
      noteId,
      patch,
    });
  };

  const handleCollabDeleteNote = async (noteId: string): Promise<void> => {
    if (!activeCollabId || !user || !user.emailVerified) return;
    if (isCollabReadOnly) {
      onNotify('Viewer role cannot delete notes in this room.');
      return;
    }
    await deleteWorkspaceNote({
      workspaceId: activeCollabId,
      noteId,
    });
  };

  useEffect(() => {
    if (!isViewingCollabChat) return;
    const latestMs =
      collabMessages.length > 0 ? collabMessages[collabMessages.length - 1].createdAtMs : 0;
    setCollabChatReadAtMs((prev) => Math.max(prev, latestMs, Date.now()));
  }, [isViewingCollabChat, collabMessages]);

  // Collaborator live presence heartbeat + cleanup
  useEffect(() => {
    if (!activeCollabId || !user) {
      lastPresenceSentRef.current = null;
      return;
    }
    const sendPresence = (force = false) => {
      const now = Date.now();
      const prev = lastPresenceSentRef.current;
      if (
        !force &&
        prev &&
        prev.workspaceId === activeCollabId &&
        prev.activeFilePath === activeFilePath &&
        prev.isEditing === isEditingLocalRef.current &&
        now - prev.sentAtMs < 20_000
      ) {
        return;
      }
      lastPresenceSentRef.current = {
        workspaceId: activeCollabId,
        activeFilePath,
        isEditing: isEditingLocalRef.current,
        sentAtMs: now,
      };
      updateWorkspacePresence({
        workspaceId: activeCollabId,
        user,
        activeFilePath,
        isEditing: isEditingLocalRef.current,
      });
    };
    sendPresence(false);
    const interval = window.setInterval(() => sendPresence(true), 25000);
    return () => {
      window.clearInterval(interval);
      if (editingIdleTimerRef.current) {
        window.clearTimeout(editingIdleTimerRef.current);
        editingIdleTimerRef.current = null;
      }
      for (const key of Object.keys(fileSyncTimersRef.current)) {
        window.clearTimeout(fileSyncTimersRef.current[key]);
        delete fileSyncTimersRef.current[key];
      }
      pendingSyncPathsRef.current.clear();
      isEditingLocalRef.current = false;
      lastPresenceSentRef.current = null;
      clearWorkspacePresence(activeCollabId, user.uid);
    };
  }, [activeCollabId, user, activeFilePath]);

  const handleStartLiveCollab = async (defaultAccess: WorkspaceAccessMode) => {
    if (!user) {
      throw new Error('Sign in with Google first to create a collaborative workspace.');
    }
    const result = await createSharedWorkspace({
      user,
      title: siteTitle,
      folders: customFolders,
      files,
      customDomain,
      defaultAccess,
    });
    cloudFilePathsRef.current = new Set(files.map((f) => f.path));
    const initialBaseline: Record<string, string> = {};
    for (const f of files) {
      if (!f.isBinary) initialBaseline[f.path] = f.content;
    }
    lastCloudContentRef.current = initialBaseline;
    hasInitializedCloudBaselineRef.current = true;
    setLiveDiffsByPath({});
    setFocusLineRequest(null);
    setCollabWorkspace(result.workspaceDoc);
    setCollabMembers([result.ownerMember]);
    setActiveCollabId(result.workspaceId);
    onUpdateCollabRoute?.(result.workspaceId, result.inviteCode);
    const displayCode = formatCollabCodeDisplay(result.inviteCode);
    try {
      await navigator.clipboard.writeText(displayCode);
      onNotify(
        result.skippedBinaryCount > 0
          ? `Collaboration code ${displayCode} copied (${result.skippedBinaryCount} large binary skipped)`
          : `Collaboration code ${displayCode} generated & copied.`,
      );
    } catch {
      onNotify(`Collaboration code generated: ${displayCode}`);
    }
  };

  const handleDetachFromCollab = () => {
    if (activeCollabId && user) {
      clearWorkspacePresence(activeCollabId, user.uid);
    }
    setActiveCollabId(null);
    setCollabWorkspace(null);
    setCollabMembers([]);
    setCollabPresence([]);
    setCollabMessages([]);
    setCollabNotes([]);
    setCollabChatOpen(false);
    lastCloudContentRef.current = {};
    hasInitializedCloudBaselineRef.current = false;
    setLiveDiffsByPath({});
    setFocusLineRequest(null);
    autoJoinedRouteRef.current = null;
    onUpdateCollabRoute?.(null);
    onNotify('Switched to a local workspace copy.');
  };

  const appendConsoleLog = (level: PreviewConsoleEntry['level'], message: string) => {
    openStreamLineRef.current = null;
    const time = new Date().toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    const nextEntry: PreviewConsoleEntry = {
      id: consoleIdRef.current++,
      level,
      message,
      time,
    };
    setConsoleLogs((prev) => [...prev.slice(-199), nextEntry]);
  };

  const appendStreamChunk = (level: 'log' | 'error' | 'warn', rawChunk: string) => {
    if (!rawChunk) return;
    const normalized = rawChunk.replace(/\r\n/g, '\n');
    const parts = normalized.split('\n');
    const time = new Date().toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });

    setConsoleLogs((prev) => {
      const next = [...prev];
      let openLine = openStreamLineRef.current;

      for (let i = 0; i < parts.length; i++) {
        const segment = parts[i];
        if (i === 0 && openLine && openLine.level === level) {
          const targetIdx = next.findIndex((item) => item.id === openLine?.id);
          if (targetIdx !== -1) {
            if (segment.length > 0) {
              next[targetIdx] = {
                ...next[targetIdx],
                message: next[targetIdx].message + segment,
              };
            }
            if (parts.length > 1) {
              openLine = null;
            }
            continue;
          }
          openLine = null;
        }

        const isLast = i === parts.length - 1;
        if (isLast && segment === '') {
          openLine = null;
          continue;
        }

        const id = consoleIdRef.current++;
        next.push({
          id,
          level,
          message: segment,
          time,
        });

        openLine = isLast ? { id, level } : null;
      }

      openStreamLineRef.current = openLine;
      return next.slice(-200);
    });
  };

  useEffect(() => {
    if (warmedEsbuildRef.current || localServerEnabled) return;
    if (hasFiles && needsPreviewBundle(files)) {
      warmedEsbuildRef.current = true;
      warmUpBrowserEsbuild();
      return;
    }
    const timer = window.setTimeout(() => {
      if (warmedEsbuildRef.current || localServerEnabled) return;
      warmedEsbuildRef.current = true;
      warmUpBrowserEsbuild();
    }, 600);
    return () => window.clearTimeout(timer);
  }, [hasFiles, files, localServerEnabled]);

  useEffect(() => {
    if (!hotCssDirtyRef.current || !hasFiles || viewMode === 'code') return;
    if (localServerEnabled) return;
    hotCssDirtyRef.current = false;
    const currentFiles = latestFilesRef.current;
    if (!needsPreviewBundle(currentFiles)) {
      const nextHtml = buildPreviewFromFiles(currentFiles, activePreviewPath, previewHash);
      lastRenderedPlainSigRef.current = {
        nonCssSig: computeNonCssPreviewSig(currentFiles, activePreviewPath, previewHash),
        docEmpty: !nextHtml,
      };
      setDebouncedDoc((prev) => (prev === nextHtml ? prev : nextHtml));
      return;
    }
    const cached = lastBundleResultRef.current;
    if (cached) {
      const nextHtml = buildBundledPreviewHtml(currentFiles, cached.payload, previewHash);
      setDebouncedDoc((prev) => (prev === nextHtml ? prev : nextHtml));
    }
  }, [
    viewMode,
    viewport,
    previewNonce,
    hasFiles,
    activePreviewPath,
    previewHash,
    localServerEnabled,
    localServerUrl,
  ]);

  useEffect(() => {
    if (!hasFiles) {
      lastBundleResultRef.current = null;
      lastRenderedPlainSigRef.current = null;
      hotCssDirtyRef.current = false;
      setDebouncedDoc((prev) => (prev === '' ? prev : ''));
      setIsBundlingPreview(false);
      setPreviewBundleErrors([]);
      return;
    }

    if (localServerEnabled) {
      hotCssDirtyRef.current = false;
      setIsBundlingPreview(false);
      setPreviewBundleErrors([]);
      return;
    }
    const useServerBundler = needsPreviewBundle(files);
    const nonCssSig = computeNonCssPreviewSig(files, activePreviewPath, previewHash);

    if (!useServerBundler) {
      lastBundleResultRef.current = null;
      setIsBundlingPreview(false);
      setPreviewBundleErrors([]);
      const prevPlain = lastRenderedPlainSigRef.current;
      const cssUsesTailwind = files.some(
        (f) =>
          !f.isBinary &&
          /\.css$/i.test(f.path) &&
          /@import\s+['"]tailwindcss|@tailwind\s+|@theme\b/i.test(f.content),
      );
      const hasInlineStyleImport = files.some(
        (f) =>
          !f.isBinary &&
          /\.html?$/i.test(f.path) &&
          /<style\b[^>]*>[\s\S]*?@import\b/i.test(f.content),
      );
      const canHotPatchCss = Boolean(
        prevPlain &&
          prevPlain.nonCssSig === nonCssSig &&
          !prevPlain.docEmpty &&
          !cssUsesTailwind &&
          !hasInlineStyleImport &&
          viewModeRef.current !== 'code' &&
          previewIframeRef.current?.contentWindow,
      );
      const timer = window.setTimeout(() => {
        if (canHotPatchCss) {
          const iframeWin = previewIframeRef.current?.contentWindow;
          if (iframeWin) {
            const patchFiles = buildHotCssPatch(files);
            if (patchFiles.length > 0) {
              iframeWin.postMessage({ type: 'draftline-hot-css', files: patchFiles }, '*');
              hotCssDirtyRef.current = true;
              return;
            }
          }
        }
        const nextHtml = buildPreviewFromFiles(files, activePreviewPath, previewHash);
        lastRenderedPlainSigRef.current = { nonCssSig, docEmpty: !nextHtml };
        hotCssDirtyRef.current = false;
        setDebouncedDoc((prev) => (prev === nextHtml ? prev : nextHtml));
      }, 16);
      return () => window.clearTimeout(timer);
    }

    lastRenderedPlainSigRef.current = null;
    const bundleSig = computePreviewBundleSig(files, activePreviewPath);
    const cachedBundle = lastBundleResultRef.current;
    if (cachedBundle && cachedBundle.sig === bundleSig && !hotCssDirtyRef.current) {
      setIsBundlingPreview(false);
      const nextHtml = buildBundledPreviewHtml(files, cachedBundle.payload, previewHash);
      setDebouncedDoc((prev) => (prev === nextHtml ? prev : nextHtml));
      return;
    }

    const abortController = new AbortController();
    setIsBundlingPreview(true);
    const timer = window.setTimeout(async () => {
      const renderBundleResult = (
        result:
          | PreviewBundleSuccessPayload
          | {
              ok?: false;
              error?: string;
              errors?: Array<{ file: string; line: number; column: number; text: string }>;
            },
        httpStatus?: number,
      ) => {
        if (result.ok) {
          const prevBundle = lastBundleResultRef.current;
          const iframeWin = previewIframeRef.current?.contentWindow;
          const canHotPatchBundledCss = Boolean(
            prevBundle &&
              prevBundle.payload.jsCode === result.jsCode &&
              prevBundle.nonCssSig === nonCssSig &&
              !prevBundle.payload.usesTailwind &&
              !result.usesTailwind &&
              viewModeRef.current !== 'code' &&
              iframeWin,
          );
          lastBundleResultRef.current = { sig: bundleSig, nonCssSig, payload: result };
          setPreviewBundleErrors([]);
          if (result.warnings.length > 0) {
            result.warnings.slice(0, 3).forEach((w) => appendConsoleLog('warn', w));
          }
          if (canHotPatchBundledCss && iframeWin) {
            const resolvedCss = resolveBundledCssForPreview(
              files,
              result.cssCode,
              result.bundledFromHtml || 'index.html',
            );
            iframeWin.postMessage({ type: 'draftline-hot-css', bundledCss: resolvedCss }, '*');
            hotCssDirtyRef.current = true;
            return;
          }
          hotCssDirtyRef.current = false;
          const nextHtml = buildBundledPreviewHtml(files, result, previewHash);
          setDebouncedDoc((prev) => (prev === nextHtml ? prev : nextHtml));
          return;
        }
        const errs =
          'errors' in result && result.errors?.length
            ? result.errors
            : [
                {
                  file: 'bundler',
                  line: 1,
                  column: 1,
                  text:
                    ('error' in result && result.error) ||
                    `Unable to compile TSX/JS preview${httpStatus ? ` (HTTP ${httpStatus})` : ''}.`,
                },
              ];
        errs.forEach((er) => appendConsoleLog('error', `${er.file}:${er.line}:${er.column} — ${er.text}`));
        setPreviewBundleErrors(errs);
        hotCssDirtyRef.current = false;
        setDebouncedDoc(buildBundledErrorPreviewHtml(errs));
      };

      try {
        const result = await bundleWorkspaceUniversal(
          files,
          activePreviewPath,
          abortController.signal,
        );
        if (abortController.signal.aborted) return;
        renderBundleResult(result);
      } catch (err) {
        if (abortController.signal.aborted) return;
        const msg =
          err instanceof Error ? err.message : 'Preview bundling request failed.';
        const fallbackErr = [{ file: 'bundler', line: 1, column: 1, text: msg }];
        appendConsoleLog('error', msg);
        setPreviewBundleErrors(fallbackErr);
        hotCssDirtyRef.current = false;
        setDebouncedDoc(buildBundledErrorPreviewHtml(fallbackErr));
      } finally {
        if (!abortController.signal.aborted) {
          setIsBundlingPreview(false);
        }
      }
    }, 45);

    return () => {
      abortController.abort();
      window.clearTimeout(timer);
    };
  }, [hasFiles, files, activePreviewPath, previewHash, localServerEnabled, localServerUrl]);

  const localServeTargetSig = useMemo(
    () =>
      hasFiles
        ? computePreviewBundleSig(files, needsPreviewBundle(files) ? activePreviewPath : null)
        : '',
    [hasFiles, files, activePreviewPath],
  );

  useEffect(() => {
    const projectChanged = lastLocalServeProjectIdRef.current !== activeProjectId;
    if (projectChanged) {
      lastLocalServeProjectIdRef.current = activeProjectId;
      manualLocalServerChoiceRef.current = null;
      localServerTokenRef.current = null;
      localServerSignaturesRef.current.clear();
      lastLocalServeFilesSigRef.current = '';
      setLocalServerUrl(null);
      setLocalServerSlow(false);
      setDebouncedDoc('');
      setPreviewNonce(0);
      if (terminalWorkspaceIdRef.current) {
        void resetTerminalWorkspaceSession(terminalWorkspaceIdRef.current);
        terminalWorkspaceIdRef.current = null;
      }
      setTerminalCwd('~');
    }

    if (!localServerEnabled || !hasFiles) {
      if (!hasFiles) {
        localServerTokenRef.current = null;
        localServerSignaturesRef.current.clear();
        lastLocalServeFilesSigRef.current = '';
        setLocalServerUrl(null);
      }
      setLocalServerSlow(false);
      setIsServingLocal(false);
      return;
    }

    const currentFiles = latestFilesRef.current;
    const filesOnlySig = localServeTargetSig;
    const activeToken = projectChanged ? null : localServerTokenRef.current;
    const isHtmlEntry = Boolean(activePreviewPath && /\.html?$/i.test(activePreviewPath));
    if (activeToken && lastLocalServeFilesSigRef.current === filesOnlySig) {
      if (isHtmlEntry) {
        const nextUrl =
          activePreviewPath && activePreviewPath.toLowerCase() !== 'index.html'
            ? `/local-preview/${activeToken}/${activePreviewPath.toLowerCase()}`
            : `/local-preview/${activeToken}/`;
        setLocalServerUrl(nextUrl);
        setLocalServerSlow(false);
        setIsServingLocal(false);
        return;
      }
      if (!needsPreviewBundle(currentFiles) && localServerUrl) {
        setLocalServerSlow(false);
        setIsServingLocal(false);
        return;
      }
    }

    const abortController = new AbortController();
    setIsServingLocal(true);
    const hadActiveToken = Boolean(activeToken);
    let readyApplied = false;

    const applyServerReady = (res: {
      token: string;
      previewUrl: string;
      buildError?: string;
    }) => {
      if (abortController.signal.aborted || readyApplied) return;
      readyApplied = true;
      localServerTokenRef.current = res.token;
      lastLocalServeFilesSigRef.current = filesOnlySig;
      setLocalServerUrl(res.previewUrl);
      setLocalServerSlow(false);
      setIsServingLocal(false);
      if (res.buildError) {
        appendConsoleLog('error', res.buildError);
      }
      if (hadActiveToken) {
        setPreviewNonce((n) => n + 1);
      }
    };

    const runServe = async () => {
      try {
        const res = await serveWorkspaceLocally({
          files: latestFilesRef.current,
          entryPath: activePreviewPath,
          token: activeToken,
          signal: abortController.signal,
          knownSignatures: localServerSignaturesRef.current,
          onServerReady: applyServerReady,
          onAssetsSynced: () => {
            if (!abortController.signal.aborted) {
              setPreviewNonce((n) => n + 1);
            }
          },
        });
        if (abortController.signal.aborted) return;
        applyServerReady(res);
      } catch (err) {
        if (
          abortController.signal.aborted ||
          (err instanceof DOMException && err.name === 'AbortError')
        ) {
          return;
        }
        if (err instanceof LocalServerUnavailableError) {
          const wasManual = manualLocalServerChoiceRef.current === true;
          manualLocalServerChoiceRef.current = false;
          localServerTokenRef.current = null;
          localServerSignaturesRef.current.clear();
          lastLocalServeFilesSigRef.current = '';
          setLocalServerEnabled(false);
          setLocalServerUrl(null);
          setLocalServerSlow(false);
          if (wasManual) {
            onNotify('Local Node.js file server is unavailable on static hosting; using built-in live preview.');
          }
          return;
        }
        const msg = err instanceof Error ? err.message : 'Local Node.js file server error.';
        appendConsoleLog('error', msg);
        onNotify(msg);
        if (!localServerTokenRef.current || !localServerUrl) {
          manualLocalServerChoiceRef.current = false;
          localServerTokenRef.current = null;
          localServerSignaturesRef.current.clear();
          lastLocalServeFilesSigRef.current = '';
          setLocalServerEnabled(false);
          setLocalServerUrl(null);
          setLocalServerSlow(false);
        }
      } finally {
        if (!abortController.signal.aborted) {
          setIsServingLocal(false);
        }
      }
    };

    if (!hadActiveToken) {
      void runServe();
      return () => {
        abortController.abort();
      };
    }

    const timer = window.setTimeout(() => {
      void runServe();
    }, 45);

    return () => {
      abortController.abort();
      window.clearTimeout(timer);
    };
  }, [
    localServerEnabled,
    hasFiles,
    localServeTargetSig,
    activePreviewPath,
    activeProjectId,
    localServerRetryNonce,
  ]);

  useEffect(() => {
    if (!localServerEnabled || !hasFiles || localServerUrl) {
      setLocalServerSlow(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setLocalServerSlow(true);
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [localServerEnabled, hasFiles, localServerUrl]);

  const prevRealBuildProjectIdRef = useRef<string | null>(activeProjectId);
  useEffect(() => {
    if (prevRealBuildProjectIdRef.current !== activeProjectId) {
      prevRealBuildProjectIdRef.current = activeProjectId;
      if (realBuildTokenRef.current) {
        void stopRealPreviewApi(realBuildTokenRef.current);
        realBuildTokenRef.current = null;
      }
      setRealBuildEnabled(false);
      setRealBuildStatus(null);
      setRealBuildUrl(null);
    }
  }, [activeProjectId]);

  useEffect(() => {
    if (!realBuildEnabled || !hasFiles || !hasPackageJson) {
      return;
    }
    const abortController = new AbortController();
    let pollTimer: number | null = null;
    let stopped = false;

    const runRealBuild = async () => {
      try {
        const res = await startRealPreviewBuildApi({
          files: latestFilesRef.current,
          token: realBuildTokenRef.current,
          mode: realBuildMode,
          signal: abortController.signal,
        });
        if (stopped || abortController.signal.aborted) return;
        realBuildTokenRef.current = res.token;
        setRealBuildStatus(res.status);
        setRealBuildUrl(res.previewUrl);
        if (res.status.phase === 'ready') {
          setPreviewNonce((n) => n + 1);
          return;
        }
        if (res.status.phase === 'error') {
          return;
        }
        const poll = async () => {
          if (stopped || abortController.signal.aborted) return;
          try {
            const next = await getRealPreviewStatusApi(res.token, abortController.signal);
            if (stopped || abortController.signal.aborted) return;
            setRealBuildStatus(next.status);
            setRealBuildUrl(next.previewUrl);
            if (next.status.phase === 'ready') {
              setPreviewNonce((n) => n + 1);
              return;
            }
            if (next.status.phase === 'error') {
              return;
            }
            pollTimer = window.setTimeout(() => void poll(), 700);
          } catch {
            if (!stopped && !abortController.signal.aborted) {
              pollTimer = window.setTimeout(() => void poll(), 1200);
            }
          }
        };
        pollTimer = window.setTimeout(() => void poll(), 600);
      } catch (err) {
        if (stopped || abortController.signal.aborted) return;
        const msg = err instanceof Error ? err.message : 'Unable to start Full Build.';
        setRealBuildStatus({
          token: realBuildTokenRef.current || '',
          phase: 'error',
          strategy: realBuildMode === 'dev' ? 'dev' : 'build',
          framework: 'Project',
          message: 'Full Build failed',
          logs: [msg],
          error: msg,
          startedAt: Date.now(),
          updatedAt: Date.now(),
        });
      }
    };

    void runRealBuild();
    return () => {
      stopped = true;
      abortController.abort();
      if (pollTimer !== null) window.clearTimeout(pollTimer);
    };
  }, [realBuildEnabled, realBuildMode, realBuildRetryNonce, hasFiles, hasPackageJson, activeProjectId]);

  useEffect(() => {
    if (realBuildLogEndRef.current) {
      realBuildLogEndRef.current.scrollIntoView({ behavior: 'auto', block: 'end' });
    }
  }, [realBuildStatus?.logs?.length]);

  useEffect(() => {
    return () => {
      if (realBuildTokenRef.current) {
        void stopRealPreviewApi(realBuildTokenRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (manualLocalServerChoiceRef.current !== null) return;
    const autoStartNeeded = hasFiles && shouldAutoStartLocalServerForFiles(files);
    if (autoStartNeeded && !localServerEnabled) {
      setLocalServerEnabled(true);
    } else if (!autoStartNeeded && localServerEnabled) {
      setLocalServerEnabled(false);
    }
  }, [hasFiles, files, localServerEnabled, activeProjectId]);

  const handleToggleLocalServer = async () => {
    if (!hasFiles) {
      onNotify('Add or upload files before starting the local Node.js server.');
      return;
    }
    if (localServerEnabled) {
      manualLocalServerChoiceRef.current = false;
      setLocalServerEnabled(false);
      onNotify('Switched back to built-in live preview.');
      return;
    }
    manualLocalServerChoiceRef.current = true;
    setLocalServerEnabled(true);
    appendConsoleLog('info', 'Starting local Node.js HTTP file server...');
  };

  useEffect(() => {
    if (!consoleOpen) return;
    if (consoleScrollRef.current) {
      consoleScrollRef.current.scrollTop = consoleScrollRef.current.scrollHeight;
    }
  }, [consoleLogs, consoleOpen, terminalDock]);

  useEffect(() => {
    if (!activeRunSessionId || !consoleOpen) return;
    const timer = window.setTimeout(() => {
      liveStdinInputRef.current?.focus();
    }, 40);
    return () => window.clearTimeout(timer);
  }, [activeRunSessionId, consoleOpen, viewMode, terminalDock]);

  useEffect(() => {
    registerVisionRuntimeHooks({
      onFrame: (payload) => {
        setVisionFrame(payload);
        setVisionModalOpen(true);
      },
      onDestroyWindow: (windowName) => {
        if (!windowName) {
          setVisionModalOpen(false);
        }
      },
      onSourceChange: (mode, warning) => {
        setVisionSourceMode(mode);
        setVisionSourceWarning(warning ?? null);
      },
      onDetectorStatus: (status) => {
        setVisionDetectorStatus(status);
      },
    });
    return () => {
      registerVisionRuntimeHooks(null);
      if (activeRunSessionIdRef.current) {
        void stopInteractiveRunSession(activeRunSessionIdRef.current);
      }
      runAbortRef.current?.abort();
    };
  }, []);

  // Pre-warm Python / OpenCV WASM in the background as soon as a user opens or edits a .py file
  useEffect(() => {
    if (!activeFile || activeFile.isBinary || !/\.pyw?$/i.test(activeFile.path)) return;
    const isVision = isVisionPythonScript(files, activeFile.path);
    const usesDetector = isVision && /\bcv2\.(detect_objects|draw_detections)\b/.test(activeFile.content);
    const timer = window.setTimeout(
      () => {
        preloadVisionRuntime(isVision, usesDetector);
      },
      isVision ? 80 : 400,
    );
    return () => window.clearTimeout(timer);
  }, [activeFile?.path, activeFile?.content, files]);

  const handleStopRunningCode = () => {
    const sid = activeRunSessionIdRef.current;
    if (sid) {
      void stopInteractiveRunSession(sid);
    }
    if (runAbortRef.current) {
      runAbortRef.current.abort();
      runAbortRef.current = null;
    }
    activeRunSessionIdRef.current = null;
    setActiveRunSessionId(null);
    setLiveStdinSentEof(false);
    setIsRunningNodeFile(false);
    appendConsoleLog('warn', 'Execution stopped.');
  };

  const handleSendLiveInput = async () => {
    const sid = activeRunSessionIdRef.current;
    if (!sid || liveStdinSentEof) return;
    const rawLine = liveStdinInput;
    setLiveStdinInput('');
    appendConsoleLog('input', rawLine ? `> ${rawLine}` : '> (newline)');
    try {
      await sendInteractiveRunInput(sid, `${rawLine}\n`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to send input to process.';
      appendConsoleLog('error', msg);
    }
    window.setTimeout(() => {
      liveStdinInputRef.current?.focus();
    }, 0);
  };

  const handleSendLiveEof = async () => {
    const sid = activeRunSessionIdRef.current;
    if (!sid || liveStdinSentEof) return;
    setLiveStdinSentEof(true);
    appendConsoleLog('info', '^D (EOF sent to stdin)');
    try {
      await sendInteractiveRunEof(sid);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to send EOF.';
      appendConsoleLog('error', msg);
    }
  };

  const handleRunActiveNodeFile = async (entryPath: string) => {
    if (isRunningNodeFile) return;
    const langInfo = detectExecutableLanguage(entryPath);
    if (!langInfo) {
      onNotify('Select a .js, .ts, .py, .c, .cpp, or .java file to run.');
      return;
    }

    runAbortRef.current?.abort();
    const controller = new AbortController();
    runAbortRef.current = controller;

    activeRunSessionIdRef.current = null;
    openStreamLineRef.current = null;
    setActiveRunSessionId(null);
    setLiveStdinInput('');
    setLiveStdinSentEof(false);
    setIsRunningNodeFile(true);
    setConsoleOpen(true);
    if (isVisionPythonScript(files, entryPath)) {
      setVisionFrame(null);
      setVisionSourceWarning(null);
      setVisionDetectorStatus(null);
      setVisionModalOpen(true);
    }

    const javaMainClass =
      entryPath.split('/').pop()?.replace(/\.java$/i, '') || 'Main';
    const cmdBanner =
      langInfo.language === 'c'
        ? `$ gcc ${entryPath} -o app -lm && ./app`
        : langInfo.language === 'cpp'
          ? `$ g++ -std=c++17 ${entryPath} -o app && ./app`
          : langInfo.language === 'java'
            ? `$ javac ${entryPath} && java ${javaMainClass}`
            : langInfo.language === 'python'
              ? `$ python3 ${entryPath}`
              : langInfo.language === 'typescript'
                ? `$ tsx ${entryPath}`
                : `$ node ${entryPath}`;

    appendConsoleLog('info', cmdBanner);
    try {
      await startInteractiveRunSession({
        files,
        entryPath,
        initialStdin: runStdin,
        signal: controller.signal,
        onEvent: (event) => {
          if (controller.signal.aborted) return;
          if (event.type === 'session') {
            activeRunSessionIdRef.current = event.sessionId;
            setActiveRunSessionId(event.sessionId);
            return;
          }
          if (event.type === 'stdout') {
            appendStreamChunk('log', event.text);
            return;
          }
          if (event.type === 'stderr') {
            appendStreamChunk('error', event.text);
            return;
          }
          if (event.type === 'warn') {
            appendStreamChunk('warn', event.text.endsWith('\n') ? event.text : `${event.text}\n`);
            return;
          }
          if (event.type === 'error') {
            appendConsoleLog('error', event.text);
            return;
          }
          if (event.type === 'exit') {
            activeRunSessionIdRef.current = null;
            setActiveRunSessionId(null);
            setLiveStdinSentEof(false);
            if (event.timedOut) {
              appendConsoleLog(
                'warn',
                `${event.compileFailed ? 'Compilation' : 'Program'} timed out after ${event.durationMs}ms.`,
              );
            } else if (event.compileFailed) {
              appendConsoleLog(
                'error',
                `Compilation failed (exit code ${event.exitCode ?? 1}, ${event.durationMs}ms)`,
              );
            } else {
              const timingDetail =
                typeof event.compileMs === 'number'
                  ? `compiled in ${event.compileMs}ms · total ${event.durationMs}ms`
                  : `${event.durationMs}ms`;
              appendConsoleLog(
                event.ok ? 'info' : 'error',
                `Exited with code ${event.exitCode ?? 0} (${timingDetail})`,
              );
            }
          }
        },
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      const msg = err instanceof Error ? err.message : 'Unable to execute file.';
      appendConsoleLog('error', msg);
      onNotify(msg);
    } finally {
      if (runAbortRef.current === controller) {
        runAbortRef.current = null;
        activeRunSessionIdRef.current = null;
        setActiveRunSessionId(null);
        setLiveStdinSentEof(false);
        setIsRunningNodeFile(false);
      }
    }
  };

  const terminalQuickCommands = useMemo<TerminalQuickCommand[]>(() => {
    const items: TerminalQuickCommand[] = [];
    const seen = new Set<string>();
    const pushCmd = (label: string, command: string) => {
      if (items.length >= 5 || seen.has(command)) return;
      seen.add(command);
      items.push({ label, command });
    };

    const pkgFile = files.find((f) => !f.isBinary && f.path.toLowerCase() === 'package.json');
    if (pkgFile) {
      pushCmd('npm install', 'npm install');
      try {
        const parsed = JSON.parse(pkgFile.content) as { scripts?: Record<string, unknown> };
        const scripts = parsed?.scripts;
        if (scripts && typeof scripts === 'object') {
          const priority = ['dev', 'build', 'start', 'test', 'lint', 'typecheck'];
          const names = Object.keys(scripts).sort((a, b) => {
            const ia = priority.indexOf(a);
            const ib = priority.indexOf(b);
            if (ia !== -1 || ib !== -1) {
              return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
            }
            return a.localeCompare(b);
          });
          for (const name of names.slice(0, 3)) {
            pushCmd(`npm run ${name}`, `npm run ${name}`);
          }
        }
      } catch {
        // ignore invalid package.json
      }
    }

    const hasTypeScript = files.some(
      (f) =>
        !f.isBinary &&
        (/\.tsx?$/i.test(f.path) || f.path.toLowerCase() === 'tsconfig.json'),
    );
    if (hasTypeScript) {
      pushCmd('tsc --noEmit', 'tsc --noEmit');
    }

    if (activeFile) {
      const lang = detectExecutableLanguage(activeFile.path);
      if (lang) {
        const baseName = activeFile.path.split('/').pop() || activeFile.path;
        pushCmd(`${lang.command} ${baseName}`, `${lang.command} ${activeFile.path}`);
      }
    }

    return items;
  }, [files, activeFile]);

  const terminalAutocompletePaths = useMemo<string[]>(() => {
    const folderPaths = customFolders.map((d) => `${d.replace(/\/+$/, '')}/`);
    const filePaths = files.map((f) => f.path);
    return Array.from(new Set([...folderPaths, ...filePaths])).sort();
  }, [files, customFolders]);

  const applyTerminalSyncChanges = (sync: TerminalSyncPayload) => {
    if (isCollabReadOnly) return;

    const currentFiles = latestFilesRef.current;
    const currentFolders = latestCustomFoldersRef.current;
    const deletedSet = new Set(sync.deletedPaths);
    const updatedMap = new Map(sync.updatedFiles.map((u) => [u.path, u.content]));

    const hasFileUpdates = sync.updatedFiles.length > 0 || sync.deletedPaths.length > 0;
    const normalizedSyncFolders = Array.from(new Set(sync.folders)).sort();
    const foldersChanged =
      normalizedSyncFolders.length !== currentFolders.length ||
      normalizedSyncFolders.some((f, idx) => f !== currentFolders[idx]);

    if (!hasFileUpdates && !foldersChanged) return;

    if (hasFileUpdates) {
      const updatedFilesList: WorkspaceFile[] = [];
      const untouchedExisting = currentFiles.filter(
        (f) => !deletedSet.has(f.path) && !updatedMap.has(f.path),
      );
      const updatedExisting = currentFiles
        .filter((f) => !deletedSet.has(f.path) && updatedMap.has(f.path))
        .map((f) => {
          const updated: WorkspaceFile = {
            path: f.path,
            content: updatedMap.get(f.path)!,
            isBinary: false,
          };
          updatedFilesList.push(updated);
          return updated;
        });
      const existingPathSet = new Set(currentFiles.map((f) => f.path));
      const newlyAdded: WorkspaceFile[] = sync.updatedFiles
        .filter((u) => !existingPathSet.has(u.path))
        .map((u) => {
          const created: WorkspaceFile = {
            path: u.path,
            content: u.content,
            isBinary: false,
          };
          updatedFilesList.push(created);
          return created;
        });

      const nextFiles = [...untouchedExisting, ...updatedExisting, ...newlyAdded];
      const changedPaths = [
        ...sync.updatedFiles.map((u) => u.path),
      ];
      for (const p of changedPaths) {
        lastLocalTypedAtRef.current[p] = Date.now();
      }
      setFiles(nextFiles);

      if (sync.deletedPaths.length > 0) {
        setOpenTabs((prev) => prev.filter((p) => !deletedSet.has(p)));
        setUnsavedPaths((prev) => prev.filter((p) => !deletedSet.has(p)));
        setSessionTouchedPaths((prev) => prev.filter((p) => !deletedSet.has(p)));
        if (activeFilePath && deletedSet.has(activeFilePath)) {
          const fallback = nextFiles.find((f) => !f.isBinary) || nextFiles[0] || null;
          setActiveFilePath(fallback?.path || null);
        }
      }
      if (changedPaths.length > 0) {
        setUnsavedPaths((prev) => Array.from(new Set([...prev, ...changedPaths])));
        setSessionTouchedPaths((prev) => Array.from(new Set([...prev, ...changedPaths])));
      }

      if (activeCollabId && user) {
        for (const f of updatedFilesList) {
          syncWorkspaceFileToCloud({
            workspaceId: activeCollabId,
            user,
            file: f,
            existsInCloud: cloudFilePathsRef.current.has(f.path),
          })
            .then((ok) => {
              if (ok) cloudFilePathsRef.current.add(f.path);
            })
            .catch(() => {});
        }
        if (sync.deletedPaths.length > 0) {
          deleteWorkspaceFilesInCloud({
            workspaceId: activeCollabId,
            paths: sync.deletedPaths,
          }).catch(() => {});
        }
      }
    }

    if (foldersChanged) {
      setCustomFolders(normalizedSyncFolders);
      if (activeCollabId && user) {
        syncWorkspaceMetadataToCloud({
          workspaceId: activeCollabId,
          user,
          isOwner: isCollabOwner,
          folders: normalizedSyncFolders,
        }).catch(() => {});
      }
    }
  };

  const handleRunTerminalCommand = async (rawCommand: string) => {
    const cmd = rawCommand.trim();
    if (!cmd || isRunningNodeFile) return;

    setTerminalHistory((prev) =>
      prev[prev.length - 1] === cmd ? prev : [...prev.slice(-99), cmd],
    );
    setConsoleOpen(true);

    if (cmd === 'clear') {
      setConsoleLogs([]);
      return;
    }

    runAbortRef.current?.abort();
    const controller = new AbortController();
    runAbortRef.current = controller;

    activeRunSessionIdRef.current = null;
    openStreamLineRef.current = null;
    setActiveRunSessionId(null);
    setLiveStdinInput('');
    setLiveStdinSentEof(false);
    setIsRunningNodeFile(true);

    const pyRunMatch = cmd.match(/^(?:python3|python)\s+([^\s;|&>]+)\s*$/);
    if (pyRunMatch) {
      const targetArg = pyRunMatch[1].replace(/^['"]|['"]$/g, '');
      const cwdRel = terminalCwd.replace(/^~\/?/, '').replace(/^\/+|\/+$/g, '');
      const joined = targetArg.startsWith('~/')
        ? targetArg.slice(2)
        : targetArg.startsWith('/')
          ? targetArg.slice(1)
          : cwdRel
            ? `${cwdRel}/${targetArg}`
            : targetArg;
      const normalizedTarget = joined.replace(/^\.\//, '');
      if (isVisionPythonScript(files, normalizedTarget)) {
        setVisionFrame(null);
        setVisionSourceWarning(null);
        setVisionDetectorStatus(null);
        setVisionModalOpen(true);
      }
    }

    appendConsoleLog('input', `${terminalCwd} $ ${cmd}`);

    try {
      await runTerminalCommandSession({
        workspaceId: terminalWorkspaceIdRef.current,
        files,
        folders: customFolders,
        command: cmd,
        cwd: terminalCwd,
        signal: controller.signal,
        onEvent: (event) => {
          if (controller.signal.aborted) return;
          if (event.type === 'session') {
            activeRunSessionIdRef.current = event.sessionId;
            setActiveRunSessionId(event.sessionId);
            terminalWorkspaceIdRef.current = event.workspaceId;
            setTerminalCwd(event.cwd);
            return;
          }
          if (event.type === 'cwd') {
            setTerminalCwd(event.cwd);
            return;
          }
          if (event.type === 'clear') {
            setConsoleLogs([]);
            return;
          }
          if (event.type === 'sync') {
            applyTerminalSyncChanges(event);
            return;
          }
          if (event.type === 'stdout') {
            appendStreamChunk('log', event.text);
            return;
          }
          if (event.type === 'stderr') {
            appendStreamChunk('error', event.text);
            return;
          }
          if (event.type === 'warn') {
            appendStreamChunk('warn', event.text.endsWith('\n') ? event.text : `${event.text}\n`);
            return;
          }
          if (event.type === 'error') {
            appendConsoleLog('error', event.text);
            return;
          }
          if (event.type === 'exit') {
            activeRunSessionIdRef.current = null;
            setActiveRunSessionId(null);
            setLiveStdinSentEof(false);
            if (!event.ok && event.exitCode !== 0) {
              appendConsoleLog(
                'error',
                `Command exited with code ${event.exitCode ?? 1} (${event.durationMs}ms)`,
              );
            }
          }
        },
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      const msg = err instanceof Error ? err.message : 'Unable to execute command.';
      appendConsoleLog('error', msg);
    } finally {
      if (runAbortRef.current === controller) {
        runAbortRef.current = null;
        activeRunSessionIdRef.current = null;
        setActiveRunSessionId(null);
        setLiveStdinSentEof(false);
        setIsRunningNodeFile(false);
      }
    }
  };

  const handleAddLocalServerToWorkspace = () => {
    if (isCollabReadOnly) {
      onNotify('Read-only collaboration rooms cannot add files.');
      return;
    }
    const starter = buildLocalNodeServerFiles(workspaceProject.title);
    const additions: WorkspaceFile[] = [];
    if (!files.some((f) => f.path.toLowerCase() === 'server.js')) {
      additions.push({ path: 'server.js', content: starter.serverJs, isBinary: false });
    }
    if (!files.some((f) => f.path.toLowerCase() === 'package.json')) {
      additions.push({ path: 'package.json', content: starter.packageJson, isBinary: false });
    }
    if (additions.length === 0) {
      onNotify('server.js and package.json already exist in your workspace.');
      const existing = files.find((f) => f.path.toLowerCase() === 'server.js');
      if (existing) handleOpenFile(existing.path);
      return;
    }
    const addedPaths = additions.map((a) => a.path);
    for (const p of addedPaths) {
      lastLocalTypedAtRef.current[p] = Date.now();
    }
    setFiles((prev) => [...prev, ...additions]);
    setOpenTabs((prev) => Array.from(new Set([...prev, ...addedPaths])));
    setActiveFilePath(additions[0].path);
    setUnsavedPaths((prev) => Array.from(new Set([...prev, ...addedPaths])));
    setSessionTouchedPaths((prev) => Array.from(new Set([...prev, ...addedPaths])));
    if (!sourceOrigin) setSourceOrigin('Custom');
    if (viewMode === 'preview') setViewMode('code');
    if (activeCollabId && user) {
      for (const file of additions) {
        syncWorkspaceFileToCloud({
          workspaceId: activeCollabId,
          user,
          file,
          existsInCloud: cloudFilePathsRef.current.has(file.path),
        })
          .then((ok) => {
            if (ok) cloudFilePathsRef.current.add(file.path);
          })
          .catch(() => {});
      }
    }
    onNotify(`Added ${addedPaths.join(' & ')} — click Run or Export to use locally.`);
  };

  const workspaceFilePaths = useMemo(() => files.map((f) => f.path), [files]);

  const handleJumpToCodeLocation = (
    rawFilePath: string,
    line: number,
    column?: number,
    tone: 'diff' | 'error' = 'error',
  ) => {
    const resolvedPath =
      resolveWorkspaceFilePath(rawFilePath, workspaceFilePaths) ||
      files.find((f) => f.path === rawFilePath)?.path;
    if (!resolvedPath) {
      onNotify(`Could not find "${rawFilePath}" in your workspace files.`);
      return;
    }
    const targetLine = Math.max(1, Math.floor(line || 1));
    const targetCol = column && column > 0 ? Math.floor(column) : undefined;
    handleOpenFile(resolvedPath);
    if (previewFullscreen) {
      setPreviewFullscreen(false);
    }
    setViewMode((prev) => {
      if (prev !== 'preview') return prev;
      return typeof window !== 'undefined' && window.innerWidth >= 768 ? 'split' : 'code';
    });
    setFocusLineRequest({
      path: resolvedPath,
      line: targetLine,
      column: targetCol,
      tone,
      nonce: Date.now() + Math.floor(Math.random() * 1000),
    });
  };

  useEffect(() => {
    const handlePreviewMessage = (e: MessageEvent) => {
      if (previewIframeRef.current && e.source !== previewIframeRef.current.contentWindow) {
        return;
      }
      const data = e.data;
      if (!data || typeof data !== 'object') return;

      if (data.type === 'draftline-preview-jump-to-error') {
        const file = typeof data.file === 'string' ? data.file : '';
        const line = typeof data.line === 'number' ? data.line : 1;
        const column = typeof data.column === 'number' ? data.column : undefined;
        if (file) {
          handleJumpToCodeLocation(file, line, column, 'error');
        }
      } else if (data.type === 'draftline-preview-retry') {
        lastBundleResultRef.current = null;
        hotCssDirtyRef.current = true;
        setPreviewBundleErrors([]);
        setPreviewNonce((n) => n + 1);
      } else if (data.type === 'draftline-preview-console') {
        const level =
          data.level === 'warn' || data.level === 'error' || data.level === 'info'
            ? data.level
            : 'log';
        const message = typeof data.message === 'string' ? data.message : '';
        if (message) {
          appendConsoleLog(level, message);
          if (
            !localServerEnabled &&
            /(?:auth\/unauthorized-domain|auth\/popup-blocked)/i.test(message)
          ) {
            manualLocalServerChoiceRef.current = true;
            setLocalServerEnabled(true);
            onNotify(
              `Switched to Local Server for real login. Ensure "${window.location.host}" is added to Firebase Authorized domains.`,
            );
          }
        }
      } else if (data.type === 'draftline-preview-navigate') {
        const href = typeof data.href === 'string' ? data.href : '';
        const basePath =
          typeof data.basePath === 'string'
            ? data.basePath
            : activePreviewPath || 'index.html';
        const { file: targetFile, hash } = resolveHtmlTargetFromFiles(files, basePath, href);
        if (targetFile) {
          if (targetFile.path !== activePreviewPath) {
            setPreviewHistory((prev) =>
              activePreviewPath ? [...prev, activePreviewPath] : prev,
            );
            setPreviewEntryPath(targetFile.path);
          }
          setPreviewHash(hash || '');
        } else {
          onNotify(`Page "${href}" is not included in your uploaded workspace files.`);
        }
      } else if (data.type === 'draftline-preview-external') {
        const href = typeof data.href === 'string' ? data.href : '';
        if (href) {
          onNotify(`External link (${href}) kept paused inside sandboxed preview.`);
        }
      }
    };

    window.addEventListener('message', handlePreviewMessage);
    return () => window.removeEventListener('message', handlePreviewMessage);
  }, [files, workspaceFilePaths, activePreviewPath, onNotify, previewFullscreen, localServerEnabled]);

  // Hydrate full binary payloads (including >2MB .glb/audio) from IndexedDB on initial mount
  useEffect(() => {
    if (!bootHydrationEligibleRef.current) return;
    let cancelled = false;
    void loadWorkspaceDraftIdb().then((idbDraft) => {
      if (cancelled || !idbDraft || !bootHydrationEligibleRef.current) return;
      const idbFiles = Array.isArray(idbDraft.files) ? idbDraft.files : [];
      const idbFolders = Array.isArray(idbDraft.folders) ? idbDraft.folders : [];
      if (idbFiles.length === 0 && idbFolders.length === 0) return;

      setFiles((prev) => {
        if (prev.length === 0) return idbFiles;
        const idbMap = new Map(idbFiles.map((f) => [f.path, f]));
        let changed = idbFiles.length !== prev.length;
        const merged = prev.map((f) => {
          const matched = idbMap.get(f.path);
          if (f.isBinary && !f.dataUrl && matched?.dataUrl) {
            changed = true;
            return { ...f, dataUrl: matched.dataUrl };
          }
          return f;
        });
        return changed ? idbFiles : merged;
      });

      if (idbFolders.length > 0) {
        setCustomFolders((prev) => (prev.length > 0 ? prev : idbFolders));
      }
      if (idbDraft.siteTitle && siteTitle === 'Untitled Site') {
        setSiteTitle(idbDraft.siteTitle);
      }
      if (idbDraft.description && !siteDescription) {
        setSiteDescription(idbDraft.description);
      }
      if (idbDraft.activeFilePath) {
        setActiveFilePath((prev) => prev || idbDraft.activeFilePath);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Persist workspace draft cleanly to localStorage + full binary payloads to IndexedDB
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (files.length === 0 && customFolders.length === 0) {
        void clearWorkspaceDraftIdb();
        try {
          window.localStorage.removeItem(WORKSPACE_DRAFT_KEY);
        } catch {
          // ignore
        }
        return;
      }

      void saveWorkspaceDraftIdb({
        activeProjectId,
        siteTitle,
        description: siteDescription,
        files,
        folders: customFolders,
        sourceOrigin,
        activeFilePath,
        customDomain,
        updatedAtMs: Date.now(),
      });

      const buildPayload = (compacted: WorkspaceFile[]) =>
        JSON.stringify({
          activeProjectId,
          siteTitle,
          description: siteDescription,
          files: compacted,
          folders: customFolders,
          sourceOrigin,
          activeFilePath,
          customDomain,
        });

      try {
        window.localStorage.setItem(
          WORKSPACE_DRAFT_KEY,
          buildPayload(compactFilesForStorage(files, 2_400_000)),
        );
      } catch {
        try {
          const textOnlyDraftFiles = files.map((f) =>
            f.isBinary ? { ...f, dataUrl: undefined } : f,
          );
          window.localStorage.setItem(WORKSPACE_DRAFT_KEY, buildPayload(textOnlyDraftFiles));
        } catch {
          try {
            window.localStorage.removeItem(WORKSPACE_DRAFT_KEY);
          } catch {
            // ignore
          }
        }
      }
    }, 350);
    return () => window.clearTimeout(timer);
  }, [activeProjectId, siteTitle, siteDescription, files, customFolders, sourceOrigin, activeFilePath, customDomain]);

  // Global workspace keyboard shortcuts (Cmd/Ctrl+S save, Cmd/Ctrl+Enter deploy, Cmd/Ctrl+B library, Cmd/Ctrl+P quick-open)
  useKeyboardShortcuts({
    enabled: true,
    onSave: () => {
      handleSaveProject();
      return true;
    },
    onNewFile: () => {
      if (
        deployOpen ||
        publishModalOpen ||
        newProjectModalOpen ||
        pendingSwitchAction ||
        collabModalOpen ||
        importModalOpen ||
        githubSetupOpen ||
        snapshotsOpen ||
        bulkStructureOpen ||
        treeMapOpen
      ) {
        return false;
      }
      if (isCollabReadOnly) {
        onNotify('View-only access: ask the owner for Editor permissions to create files.');
        return true;
      }
      if (shortcutsOpen) {
        setShortcutsOpen(false);
      }
      setSidebarOpen(true);
      setCreatingFolder(false);
      setCreatingFile(true);
      setNewFilename('');
      window.setTimeout(() => {
        newFileInputRef.current?.focus();
      }, 25);
      return true;
    },
    onDeploy: () => {
      if (
        deployOpen ||
        publishModalOpen ||
        newProjectModalOpen ||
        pendingSwitchAction ||
        collabModalOpen ||
        importModalOpen ||
        githubSetupOpen ||
        snapshotsOpen ||
        shortcutsOpen
      ) {
        return false;
      }
      openDeployFor(deployProvider);
      return true;
    },
    onToggleLibrary: () => {
      if (!onToggleLibrary) return false;
      onToggleLibrary();
      return true;
    },
    onFind: () => {
      if (!hasFiles) return false;
      openFindReplace({ showReplace: false, scope: 'file' });
      return true;
    },
    onReplace: () => {
      if (!hasFiles) return false;
      openFindReplace({ showReplace: true, scope: 'file' });
      return true;
    },
    onFindInFiles: () => {
      if (!hasFiles) return false;
      openFindReplace({ showReplace: false, scope: 'project' });
      return true;
    },
    onCodeSwap: () => {
      if (!hasFiles) return false;
      setCodeSwapPrefillFind('');
      setCodeSwapOpen(true);
      return true;
    },
    onToggleCommandTerminal: () => {
      setCommandTerminalOpen((v) => !v);
      return true;
    },
    onUndo: () => {
      if (
        deployOpen ||
        publishModalOpen ||
        newProjectModalOpen ||
        pendingSwitchAction ||
        collabModalOpen ||
        importModalOpen ||
        githubSetupOpen ||
        snapshotsOpen ||
        shortcutsOpen ||
        codeSwapOpen ||
        bulkStructureOpen ||
        treeMapOpen
      ) {
        return false;
      }
      return handleUndoActiveFile();
    },
    onRedo: () => {
      if (
        deployOpen ||
        publishModalOpen ||
        newProjectModalOpen ||
        pendingSwitchAction ||
        collabModalOpen ||
        importModalOpen ||
        githubSetupOpen ||
        snapshotsOpen ||
        shortcutsOpen ||
        codeSwapOpen ||
        bulkStructureOpen ||
        treeMapOpen
      ) {
        return false;
      }
      return handleRedoActiveFile();
    },
    onToggleShortcuts: () => {
      setShortcutsOpen((v) => !v);
      return true;
    },
    onEscape: () => {
      if (commandTerminalOpen) {
        setCommandTerminalOpen(false);
        return true;
      }
      if (treeMapOpen) {
        setTreeMapOpen(false);
        return true;
      }
      if (codeSwapOpen) {
        setCodeSwapOpen(false);
        return true;
      }
      if (shortcutsOpen) {
        setShortcutsOpen(false);
        return true;
      }
      if (findReplaceOpen) {
        setFindReplaceOpen(false);
        return true;
      }
      return false;
    },
  });

  useEffect(() => {
    if (githubRepos.length > 0 && !selectedRepo) {
      setSelectedRepo(githubRepos[0].fullName);
      setSyncBranch(githubRepos[0].defaultBranch || 'main');
    }
  }, [githubRepos, selectedRepo]);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (exportMenuRef.current && !exportMenuRef.current.contains(target)) {
        setExportMenuOpen(false);
      }
      if (projectMenuRef.current && !projectMenuRef.current.contains(target)) {
        setProjectMenuOpen(false);
        setConfirmDeleteActive(false);
      }
      if (accountMenuRef.current && !accountMenuRef.current.contains(target)) {
        setAccountMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  useEffect(() => {
    if (!previewFullscreen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPreviewFullscreen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [previewFullscreen]);

  useEffect(() => {
    if (!pendingSwitchAction) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPendingSwitchAction(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pendingSwitchAction]);

  useEffect(() => {
    if (!newProjectModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !joiningFromNewProject) {
        setNewProjectModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [newProjectModalOpen, joiningFromNewProject]);

  const workspaceProject: ProjectItem = useMemo(
    () => ({
      id: `workspace-${slugify(siteTitle)}`,
      title: siteTitle.trim() || 'Workspace Site',
      slug: slugify(siteTitle),
      summary: 'Uploaded in Lostatom Workspace',
      category: 'Landing Page',
      priceCents: 0,
      stackLabel: 'HTML · CSS · JS',
      coverImage: '',
      htmlCode: derivedCode.htmlCode,
      cssCode: derivedCode.cssCode,
      jsCode: derivedCode.jsCode,
      ownerId: 'workspace',
      authorName: 'Workspace User',
      licenseType: 'Personal Use',
      createdAtMs: Date.now(),
      updatedAtMs: Date.now(),
    }),
    [siteTitle, derivedCode],
  );

  const loadWorkspaceFiles = (
    nextFiles: WorkspaceFile[],
    projectName: string,
    originLabel: string,
    mergeExisting = false,
  ) => {
    if (isCollabReadOnly) {
      onNotify('View-only access: ask the owner for Editor permissions to modify files.');
      return;
    }
    bootHydrationEligibleRef.current = false;
    let finalFiles = nextFiles;
    if (mergeExisting && files.length > 0) {
      const map = new Map<string, WorkspaceFile>();
      for (const f of files) map.set(f.path, f);
      for (const f of nextFiles) map.set(f.path, f);
      finalFiles = Array.from(map.values());
    }

    const nowTs = Date.now();
    for (const f of nextFiles) {
      lastLocalTypedAtRef.current[f.path] = nowTs;
      if (!f.isBinary) {
        lastCloudContentRef.current[f.path] = f.content;
      }
    }
    setFiles(finalFiles);
    if (!mergeExisting) {
      fileHistoryRef.current = {};
      setHistoryVersion((v) => v + 1);
      setActiveProjectId(null);
      setCustomFolders([]);
      setUnsavedPaths([]);
      setSessionTouchedPaths([]);
    } else {
      const addedPaths = nextFiles.map((f) => f.path);
      setSessionTouchedPaths((prev) => Array.from(new Set([...prev, ...addedPaths])));
    }
    setCollapsedDirs({});
    setCreatingFile(false);
    setCreatingFolder(false);
    const firstPath = pickInitialEntryPath(mergeExisting ? nextFiles : finalFiles);
    if (!mergeExisting) {
      const initialHtml =
        finalFiles.find((f) => !f.isBinary && f.path.toLowerCase() === 'index.html')?.path ||
        finalFiles.find((f) => !f.isBinary && f.path.toLowerCase().endsWith('/index.html'))
          ?.path ||
        finalFiles.find((f) => !f.isBinary && /\.html?$/i.test(f.path))?.path ||
        null;
      setPreviewEntryPath(initialHtml);
      setPreviewHash('');
      setPreviewHistory([]);
    }
    if (firstPath) {
      setActiveFilePath(firstPath);
      setOpenTabs((prev) => {
        if (mergeExisting) {
          return prev.includes(firstPath) ? prev : [...prev, firstPath];
        }
        const initialTabs = finalFiles
          .filter((f) => !f.isBinary)
          .slice(0, 4)
          .map((f) => f.path);
        if (!initialTabs.includes(firstPath)) initialTabs.unshift(firstPath);
        return initialTabs;
      });
    }

    if (!mergeExisting || siteTitle === 'Untitled Site') {
      setSiteTitle(projectName);
      setNewRepoName(slugify(projectName));
    }
    setSourceOrigin(originLabel);

    if (activeCollabId && user && !isCollabReadOnly) {
      batchSyncNewFilesToCloud({
        workspaceId: activeCollabId,
        user,
        files: nextFiles,
        existingCloudPaths: cloudFilePathsRef.current,
      }).catch(() => {});
      if (!mergeExisting) {
        const nextSet = new Set(nextFiles.map((f) => f.path));
        const removed = Array.from(cloudFilePathsRef.current).filter((p) => !nextSet.has(p));
        if (removed.length > 0) {
          deleteWorkspaceFilesInCloud({ workspaceId: activeCollabId, paths: removed }).catch(() => {});
        }
      }
      syncWorkspaceMetadataToCloud({
        workspaceId: activeCollabId,
        user,
        isOwner: isCollabOwner,
        title: !mergeExisting && isCollabOwner ? projectName : undefined,
        folders: !mergeExisting ? [] : undefined,
      }).catch(() => {});
    }
  };

  useEffect(() => {
    if (!initialProject) return;
    bootHydrationEligibleRef.current = false;
    const tplFiles: WorkspaceFile[] =
      initialProject.files && initialProject.files.length > 0
        ? initialProject.files
        : [
            { path: 'index.html', content: initialProject.htmlCode },
            ...(initialProject.cssCode.trim()
              ? [{ path: 'styles.css', content: initialProject.cssCode }]
              : []),
            ...(initialProject.jsCode.trim()
              ? [{ path: 'script.js', content: initialProject.jsCode }]
              : []),
          ];
    loadWorkspaceFiles(
      tplFiles,
      initialProject.title,
      initialProject.isSyncedToCloud ? 'Catalog' : 'Saved Work',
      false,
    );
    setViewMode('split');
    setNewProjectModalOpen(false);
    onConsumeInitialProject?.();
  }, [initialProject]);

  useEffect(() => {
    if (!initialFeature) return;
    bootHydrationEligibleRef.current = false;
    setNewProjectModalOpen(false);
    if (latestFilesRef.current.length === 0) {
      handleNewProject(true, 'Starter Workspace');
    }
    if (initialFeature === 'split') {
      setViewMode('split');
    } else if (initialFeature === 'treemap') {
      setTreeMapOpen(true);
    } else if (initialFeature === 'terminal') {
      setCommandTerminalOpen(true);
    } else if (initialFeature === 'collab') {
      setCollabModalOpen(true);
    }
    onConsumeInitialFeature?.();
  }, [initialFeature]);

  const processUploadedFiles = async (
    fileList: FileList | File[],
    mergeIntoExisting = false,
    targetDirPrefix = '',
    titleOverride?: string,
    descriptionOverride?: string,
  ): Promise<boolean> => {
    const rawFiles = Array.from(fileList);
    if (rawFiles.length === 0) return false;

    const cleanOverrideTitle = titleOverride?.trim() || '';
    const cleanOverrideDesc = descriptionOverride?.trim() || '';

    const zipFile = rawFiles.find((f) => f.name.toLowerCase().endsWith('.zip'));
    if (zipFile) {
      try {
        const extracted = await extractWorkspaceZipFile(zipFile);
        const resolvedTitle = cleanOverrideTitle || extracted.projectName;
        loadWorkspaceFiles(
          extracted.files,
          resolvedTitle,
          `ZIP · ${extracted.files.length} files`,
          mergeIntoExisting,
        );
        if (!mergeIntoExisting) {
          setSiteDescription(cleanOverrideDesc);
        }
        const skipNote =
          extracted.skippedFiles && extracted.skippedFiles.length > 0
            ? ` (${extracted.skippedFiles.length} skipped — ${
                extracted.skippedFiles.some((s) => s.reason === 'too_large')
                  ? 'max 150 MB per binary asset'
                  : 'unsupported format'
              })`
            : '';
        onNotify(
          mergeIntoExisting
            ? `Added ${extracted.files.length} files from ${zipFile.name} to current project${skipNote}`
            : `Opened "${resolvedTitle}" (${extracted.files.length} files from ${zipFile.name})${skipNote}`,
        );
        return true;
      } catch (err) {
        onNotify(err instanceof Error ? err.message : 'Unable to unpack ZIP file.');
        return false;
      }
    }

    try {
      const result = await readBrowserFileList(rawFiles);
      const isFolder = rawFiles.some((f) =>
        Boolean((f as File & { webkitRelativePath?: string }).webkitRelativePath),
      );
      const cleanPrefix = normalizeWorkspacePath(targetDirPrefix);
      const prefixedFiles = cleanPrefix
        ? result.files.map((f) => ({
            ...f,
            path: isFolder
              ? `${cleanPrefix}/${f.path}`
              : `${cleanPrefix}/${f.path.split('/').pop() || f.path}`,
          }))
        : result.files;

      const resolvedTitle = cleanOverrideTitle || result.projectName;
      loadWorkspaceFiles(
        prefixedFiles,
        resolvedTitle,
        isFolder
          ? `Folder · ${prefixedFiles.length} files`
          : `${prefixedFiles.length} ${prefixedFiles.length === 1 ? 'file' : 'files'}`,
        mergeIntoExisting,
      );
      if (!mergeIntoExisting) {
        setSiteDescription(cleanOverrideDesc);
      }
      const skipNote =
        result.skippedFiles && result.skippedFiles.length > 0
          ? ` (${result.skippedFiles.length} skipped — ${
              result.skippedFiles.some((s) => s.reason === 'too_large')
                ? 'max 150 MB per binary asset'
                : 'unsupported format'
            })`
          : '';
      if (mergeIntoExisting) {
        onNotify(
          cleanPrefix
            ? `Added ${prefixedFiles.length} ${prefixedFiles.length === 1 ? 'file' : 'files'} to ${cleanPrefix}/${skipNote}`
            : `Added ${prefixedFiles.length} ${prefixedFiles.length === 1 ? 'file' : 'files'} to current project.${skipNote}`,
        );
      } else {
        onNotify(
          `Opened "${resolvedTitle}" (${prefixedFiles.length} ${prefixedFiles.length === 1 ? 'file' : 'files'})${skipNote}`,
        );
      }
      return true;
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to read uploaded files.');
      return false;
    }
  };

  const handleDrop = async (e: React.DragEvent<HTMLElement>) => {
    e.preventDefault();
    setIsDragging(false);

    const items = e.dataTransfer.items;
    if (items && items.length > 0) {
      const entries = Array.from(items)
        .map((item) => item.webkitGetAsEntry?.() ?? null)
        .filter((ent): ent is FileSystemEntry => ent !== null);

      const hasDir = entries.some((ent) => ent.isDirectory);
      if (hasDir) {
        const collected: File[] = [];
        const walk = async (entry: FileSystemEntry): Promise<void> => {
          if (entry.isFile) {
            const fileEntry = entry as FileSystemFileEntry;
            const file = await new Promise<File>((resolve, reject) =>
              fileEntry.file(resolve, reject),
            );
            const rel = entry.fullPath.replace(/^\/+/, '');
            Object.defineProperty(file, 'webkitRelativePath', { value: rel });
            collected.push(file);
          } else if (entry.isDirectory) {
            const dirName = entry.name.toLowerCase();
            if (
              dirName === 'node_modules' ||
              dirName === '.git' ||
              dirName === 'dist' ||
              dirName === '.next' ||
              dirName === '.cache' ||
              dirName === 'coverage' ||
              dirName === '.turbo' ||
              dirName === '__pycache__'
            ) {
              return;
            }
            const dirEntry = entry as FileSystemDirectoryEntry;
            const reader = dirEntry.createReader();
            let batch: FileSystemEntry[] = [];
            do {
              batch = await new Promise<FileSystemEntry[]>((resolve, reject) =>
                reader.readEntries(resolve, reject),
              );
              for (const child of batch) {
                await walk(child);
              }
            } while (batch.length > 0);
          }
        };
        for (const entry of entries) {
          await walk(entry);
        }
        if (collected.length > 0) {
          await processUploadedFiles(collected, false);
          return;
        }
      }
    }

    if (e.dataTransfer.files?.length) {
      processUploadedFiles(e.dataTransfer.files, false);
    }
  };

  const clearActiveWorkspaceState = () => {
    setActiveProjectId(null);
    setSiteTitle('Untitled Site');
    setSiteDescription('');
    setFiles([]);
    setCustomFolders([]);
    setOpenTabs([]);
    setActiveFilePath(null);
    setPreviewEntryPath(null);
    setPreviewHash('');
    setPreviewHistory([]);
    setPreviewFullscreen(false);
    setConsoleLogs([]);
    if (terminalWorkspaceIdRef.current) {
      void resetTerminalWorkspaceSession(terminalWorkspaceIdRef.current);
      terminalWorkspaceIdRef.current = null;
    }
    setTerminalCwd('~');
    setCollapsedDirs({});
    setCreatingFile(false);
    setCreatingFolder(false);
    setRenamingPath(null);
    setNewFilename('');
    setNewFolderName('');
    setNewRepoName('untitled-site');
    setSourceOrigin('');
    setCustomDomain('');
    setDeployments({});
    setSyncResult(null);
    setConfirmDeleteActive(false);
    setUnsavedPaths([]);
    setSessionTouchedPaths([]);
    setLiveDiffsByPath({});
    fileHistoryRef.current = {};
    setHistoryVersion((v) => v + 1);
    setFocusLineRequest(null);
    lastCloudContentRef.current = {};
    hasInitializedCloudBaselineRef.current = false;
    if (editingIdleTimerRef.current) {
      window.clearTimeout(editingIdleTimerRef.current);
      editingIdleTimerRef.current = null;
    }
    for (const key of Object.keys(fileSyncTimersRef.current)) {
      window.clearTimeout(fileSyncTimersRef.current[key]);
      delete fileSyncTimersRef.current[key];
    }
    try {
      window.localStorage.removeItem(WORKSPACE_DRAFT_KEY);
    } catch {
      // ignore
    }
  };

  const persistSavedProjects = (nextList: SavedWorkspaceProject[]): boolean => {
    setSavedProjects(nextList);
    try {
      window.localStorage.setItem(WORKSPACE_PROJECTS_KEY, JSON.stringify(nextList));
      return true;
    } catch {
      onNotify('Browser storage limit reached — project kept in memory. Sign in or delete old projects to save reliably.');
      return false;
    }
  };

  const handleSaveProject = (): boolean => {
    if (!hasTreeEntries && (!siteTitle.trim() || siteTitle.trim() === 'Untitled Site')) {
      onNotify('Add at least one file, folder, or project name before saving.');
      return false;
    }
    const cleanTitle = siteTitle.trim() || 'Untitled Site';

    if (activeCollabId && user) {
      if (!isCollabReadOnly) {
        const pendingSyncs: Promise<unknown>[] = [];
        for (const fPath of Object.keys(fileSyncTimersRef.current)) {
          window.clearTimeout(fileSyncTimersRef.current[fPath]);
          delete fileSyncTimersRef.current[fPath];
          const target = files.find((f) => f.path === fPath);
          if (target) {
            pendingSyncs.push(
              syncWorkspaceFileToCloud({
                workspaceId: activeCollabId,
                user,
                file: target,
                existsInCloud: cloudFilePathsRef.current.has(target.path),
              }),
            );
          }
        }
        pendingSyncs.push(
          syncWorkspaceMetadataToCloud({
            workspaceId: activeCollabId,
            user,
            isOwner: isCollabOwner,
            title: isCollabOwner ? cleanTitle : undefined,
            folders: customFolders,
            customDomain: isCollabOwner ? customDomain : undefined,
          }),
        );
        Promise.all(pendingSyncs)
          .then(() => {
            setUnsavedPaths([]);
            onNotify(`Synced shared workspace "${cleanTitle}"`);
          })
          .catch((err) => {
            const msg = err instanceof Error ? err.message : 'Cloud sync failed.';
            onNotify(`Could not sync "${cleanTitle}" yet (${msg}). Press Save to retry.`);
          });
      } else {
        setUnsavedPaths([]);
      }
      setProjectMenuOpen(false);
      return true;
    }

    const targetId =
      activeProjectId || `proj_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const compactFiles = compactFilesForStorage(files, 1_800_000);
    const snapshotOrigin = sourceOrigin || 'Saved project';
    const record: SavedWorkspaceProject = {
      id: targetId,
      siteTitle: cleanTitle,
      description: siteDescription.trim() || undefined,
      files: compactFiles,
      folders: [...customFolders],
      sourceOrigin: snapshotOrigin,
      customDomain,
      activeFilePath,
      updatedAtMs: Date.now(),
    };
    const nextList = [record, ...savedProjects.filter((p) => p.id !== targetId)].slice(0, 20);
    const persistedLocally = persistSavedProjects(nextList);
    setActiveProjectId(targetId);
    if (persistedLocally || user) {
      setUnsavedPaths([]);
    }
    setProjectMenuOpen(false);

    if (user) {
      const snapshotFiles = [...files];
      const snapshotFolders = [...customFolders];
      const snapshotDesc = siteDescription.trim();
      const snapshotDomain = customDomain;
      const snapshotActiveFile = activeFilePath;
      saveUserWorkspaceProjectToCloud({
        user,
        projectId: targetId,
        siteTitle: cleanTitle,
        description: snapshotDesc,
        folders: snapshotFolders,
        files: snapshotFiles,
        sourceOrigin: snapshotOrigin,
        customDomain: snapshotDomain,
        activeFilePath: snapshotActiveFile,
      })
        .then(({ skippedBinaryCount }) => {
          onNotify(
            skippedBinaryCount > 0
              ? `Saved "${cleanTitle}" to Firebase (${skippedBinaryCount} large binary skipped)`
              : `Saved "${cleanTitle}" to Firebase.`,
          );
        })
        .catch(() => {
          onNotify(`Saved "${cleanTitle}" locally (Firebase sync unavailable).`);
        });
      return true;
    }

    const activeLangInfo =
      activeFilePath && !files.find((f) => f.path === activeFilePath)?.isBinary
        ? languageFromFilePath(activeFilePath)
        : null;
    if (activeLangInfo?.hasKnownExtension && activeFilePath) {
      const baseName = activeFilePath.split('/').pop() || activeFilePath;
      onNotify(
        `Saved "${cleanTitle}" · ${baseName} (${formatLanguageLabel(activeLangInfo.language)})`,
      );
    } else {
      onNotify(`Saved "${cleanTitle}" locally — sign in with Google to save to Firebase.`);
    }
    return true;
  };

  const launchNewProjectModal = (defaultMode: 'fresh' | 'upload' | 'collab' = 'fresh') => {
    setProjectMenuOpen(false);
    setNewProjectTitleInput('');
    setNewProjectDescInput('');
    setNewProjectMode(defaultMode);
    setNewProjectFreshKind('starter');
    setNewProjectCollabCode('');
    setNewProjectCollabError(null);
    setNewProjectModalOpen(true);
  };

  const executeWorkspaceSwitchAction = (
    action: NonNullable<typeof pendingSwitchAction>,
  ) => {
    switch (action.kind) {
      case 'new_project':
        launchNewProjectModal(action.defaultMode);
        break;
      case 'close_project':
        if (activeCollabId) handleDetachFromCollab();
        handleCloseProject();
        break;
      case 'open_saved':
        if (activeCollabId) handleDetachFromCollab();
        handleOpenSavedProject(action.project);
        break;
      case 'open_import_github':
        setProjectMenuOpen(false);
        setImportError(null);
        setImportModalOpen(true);
        break;
      case 'back_to_projects':
        onBackToProjects?.();
        break;
    }
  };

  const openNewProjectModal = (defaultMode: 'fresh' | 'upload' | 'collab' = 'fresh') => {
    setProjectMenuOpen(false);
    const hasOpenWorkspace =
      unsavedPaths.length > 0 ||
      hasTreeEntries ||
      Boolean(activeProjectId) ||
      Boolean(activeCollabId) ||
      (siteTitle.trim() !== '' && siteTitle.trim() !== 'Untitled Site');
    if (hasOpenWorkspace) {
      setPendingSwitchAction({ kind: 'new_project', defaultMode });
      return;
    }
    launchNewProjectModal(defaultMode);
  };

  const guardUnsavedAction = (action: NonNullable<typeof pendingSwitchAction>) => {
    setProjectMenuOpen(false);
    if (unsavedPaths.length > 0) {
      setPendingSwitchAction(action);
      return;
    }
    executeWorkspaceSwitchAction(action);
  };

  const handleNewProject = (
    withStarter = false,
    customTitle?: string,
    customDescription?: string,
  ) => {
    if (activeCollabId) {
      handleDetachFromCollab();
    }
    clearActiveWorkspaceState();
    setProjectMenuOpen(false);
    const resolvedTitle = customTitle?.trim() || 'New Project';
    const resolvedDescription = customDescription?.trim() || '';
    if (resolvedDescription) {
      setSiteDescription(resolvedDescription);
    }
    if (withStarter) {
      const escapedTitle = resolvedTitle.replace(/[<>&"]/g, '');
      const escapedDesc = (
        resolvedDescription || 'Start editing index.html, styles.css, or add folders and files.'
      ).replace(/[<>&"]/g, '');
      const starterFiles: WorkspaceFile[] = [
        {
          path: 'index.html',
          content: `<!doctype html>\n<html lang="en">\n<head>\n  <meta charset="utf-8" />\n  <meta name="viewport" content="width=device-width, initial-scale=1" />\n  <title>${escapedTitle}</title>\n  <link rel="stylesheet" href="styles.css" />\n</head>\n<body>\n  <main class="page">\n    <h1>${escapedTitle}</h1>\n    <p>${escapedDesc}</p>\n  </main>\n  <script src="script.js"></script>\n</body>\n</html>\n`,
        },
        {
          path: 'styles.css',
          content: `body {\n  margin: 0;\n  font-family: system-ui, sans-serif;\n  background: #fafafa;\n  color: #18181b;\n}\n.page {\n  max-width: 720px;\n  margin: 80px auto;\n  padding: 0 24px;\n}\n`,
        },
        {
          path: 'script.js',
          content: `console.log('Project ready');\n`,
        },
      ];
      setSiteTitle(resolvedTitle);
      setNewRepoName(slugify(resolvedTitle));
      setFiles(starterFiles);
      setOpenTabs(['index.html', 'styles.css', 'script.js']);
      setActiveFilePath('index.html');
      setPreviewEntryPath('index.html');
      setSourceOrigin('New Project');
      setViewMode('split');
    } else {
      setSiteTitle(customTitle?.trim() || 'Untitled Site');
      setNewRepoName(slugify(customTitle?.trim() || 'untitled-site'));
      setSourceOrigin('New Project');
      setCreatingFile(true);
      setNewFilename('index.html');
    }
    onNotify(`Created project "${resolvedTitle}".`);
  };

  const handleJoinCollabFromNewProjectModal = async () => {
    setNewProjectCollabError(null);
    if (!user) {
      setNewProjectCollabError('Sign in with Google first to join a collaboration project.');
      return;
    }
    const trimmed = newProjectCollabCode.trim();
    if (!trimmed) {
      setNewProjectCollabError('Enter the collaboration code shared by the project admin.');
      return;
    }
    setJoiningFromNewProject(true);
    try {
      const res = await submitCodeJoinRequest({ user, rawCodeInput: trimmed });
      if (res.kind === 'already_member') {
        await handleJoinCollabRoom(res.workspaceId, res.code);
        setPendingOutgoingRequest(null);
        setNewProjectModalOpen(false);
      } else {
        setPendingOutgoingRequest({
          workspaceId: res.workspaceId,
          workspaceTitle: res.workspaceTitle,
          ownerName: res.ownerName,
          code: res.code,
          status: 'pending',
          assignedRole: 'none',
        });
        setNewProjectModalOpen(false);
        setCollabModalTab('join');
        setCollabModalOpen(true);
        onNotify(`Invite request sent to ${res.ownerName}. Waiting for approval.`);
      }
    } catch (err) {
      setNewProjectCollabError(
        err instanceof Error ? err.message : 'Unable to send collaboration request.',
      );
    } finally {
      setJoiningFromNewProject(false);
    }
  };

  const handleCreateFreshFromModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (newProjectMode === 'collab') {
      handleJoinCollabFromNewProjectModal();
      return;
    }
    if (newProjectMode !== 'fresh') return;
    handleNewProject(
      newProjectFreshKind === 'starter',
      newProjectTitleInput,
      newProjectDescInput,
    );
    setNewProjectModalOpen(false);
  };

  const handleUploadFromNewProjectModal = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    if (activeCollabId) {
      handleDetachFromCollab();
    }
    const ok = await processUploadedFiles(
      fileList,
      false,
      '',
      newProjectTitleInput,
      newProjectDescInput,
    );
    if (ok) {
      setNewProjectModalOpen(false);
    }
  };

  const handleCloseProject = () => {
    const prevTitle = siteTitle.trim();
    clearActiveWorkspaceState();
    setProjectMenuOpen(false);
    onNotify(prevTitle && prevTitle !== 'Untitled Site' ? `Closed "${prevTitle}".` : 'Closed project.');
  };

  const handleOpenSavedProject = async (proj: SavedWorkspaceProject) => {
    let resolvedFiles = proj.files;
    if (resolvedFiles.length === 0 && user) {
      setLoadingCloudProjectId(proj.id);
      try {
        resolvedFiles = await loadUserSavedProjectFilesFromCloud({
          userId: user.uid,
          projectId: proj.id,
        });
      } catch {
        onNotify(`Unable to load files for "${proj.siteTitle}" from Firebase.`);
        setLoadingCloudProjectId(null);
        return;
      } finally {
        setLoadingCloudProjectId(null);
      }
    }

    loadWorkspaceFiles(resolvedFiles, proj.siteTitle, proj.sourceOrigin || 'Saved project', false);
    setSiteDescription(proj.description || '');
    setCustomFolders(proj.folders || []);
    setCustomDomain(proj.customDomain || '');
    if (proj.activeFilePath && resolvedFiles.some((f) => f.path === proj.activeFilePath)) {
      setActiveFilePath(proj.activeFilePath);
    }
    setActiveProjectId(proj.id);
    setProjectMenuOpen(false);
    setConfirmDeleteActive(false);
    onNotify(`Opened "${proj.siteTitle}"`);
  };

  const handleDeleteProject = (targetId?: string) => {
    const idToDelete = targetId ?? activeProjectId;
    if (idToDelete) {
      const nextList = savedProjects.filter((p) => p.id !== idToDelete);
      persistSavedProjects(nextList);
      if (user) {
        deleteUserSavedProjectFromCloud({
          userId: user.uid,
          projectId: idToDelete,
        }).catch(() => {});
      }
    }
    if (!targetId || targetId === activeProjectId) {
      clearActiveWorkspaceState();
      setProjectMenuOpen(false);
    }
    setConfirmDeleteActive(false);
    onNotify('Project deleted.');
  };

  const handleResetWorkspace = () => {
    if (isCollabReadOnly) {
      onNotify('View-only access: ask the owner for Editor permissions to clear files.');
      return;
    }
    if (activeCollabId) {
      handleDetachFromCollab();
    }
    clearActiveWorkspaceState();
    onNotify('Workspace cleared.');
  };

  const handleOpenFile = (filePath: string) => {
    setActiveFilePath(filePath);
    setOpenTabs((prev) => (prev.includes(filePath) ? prev : [...prev, filePath]));
    if (/\.html?$/i.test(filePath)) {
      setPreviewEntryPath(filePath);
      setPreviewHash('');
    }
    if (viewMode === 'preview') setViewMode('code');
  };

  const executeDeleteFile = (targetPath: string) => {
    if (isCollabReadOnly) {
      onNotify('View-only access: ask the owner for Editor permissions to delete files.');
      return;
    }
    const nextFiles = files.filter((f) => f.path !== targetPath);
    setFiles(nextFiles);
    setOpenTabs((prev) => prev.filter((p) => p !== targetPath));
    setUnsavedPaths((prev) => prev.filter((p) => p !== targetPath));
    setSessionTouchedPaths((prev) => prev.filter((p) => p !== targetPath));
    if (activeFilePath === targetPath) {
      const remaining = nextFiles.filter((f) => !f.isBinary);
      setActiveFilePath(remaining[0]?.path || nextFiles[0]?.path || null);
    }
    if (previewEntryPath === targetPath) {
      setPreviewEntryPath(pickInitialEntryPath(nextFiles));
    }
    delete lastCloudContentRef.current[targetPath];
    setLiveDiffsByPath((prev) => {
      if (!(targetPath in prev)) return prev;
      const next = { ...prev };
      delete next[targetPath];
      return next;
    });
    if (activeCollabId && user) {
      deleteWorkspaceFilesInCloud({ workspaceId: activeCollabId, paths: [targetPath] }).catch(() => {});
    }
    onNotify(`Deleted ${targetPath}`);
  };

  const handleDeleteFile = (targetPath: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (isCollabReadOnly) {
      onNotify('View-only access: ask the owner for Editor permissions to delete files.');
      return;
    }
    setPendingDeleteTarget({
      kind: 'file',
      path: targetPath,
    });
  };

  const handleStartRename = (targetPath: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (isCollabReadOnly) {
      onNotify('View-only access: ask the owner for Editor permissions to rename files.');
      return;
    }
    setRenamingPath(targetPath);
    setRenameValue(targetPath);
  };

  const moveSingleFilePath = (oldPath: string, cleanNext: string): boolean => {
    if (isCollabReadOnly) return false;
    if (!cleanNext || cleanNext === oldPath) return false;
    if (files.some((f) => f.path.toLowerCase() === cleanNext.toLowerCase() && f.path !== oldPath)) {
      onNotify(`A file named "${cleanNext}" already exists.`);
      return false;
    }
    const oldFile = files.find((f) => f.path === oldPath);
    if (!oldFile) return false;
    lastLocalTypedAtRef.current[cleanNext] = Date.now();
    setFiles((prev) => prev.map((f) => (f.path === oldPath ? { ...f, path: cleanNext } : f)));
    setOpenTabs((prev) => prev.map((p) => (p === oldPath ? cleanNext : p)));
    setUnsavedPaths((prev) => Array.from(new Set([...prev.filter((p) => p !== oldPath), cleanNext])));
    setSessionTouchedPaths((prev) =>
      Array.from(new Set([...prev.filter((p) => p !== oldPath), cleanNext])),
    );
    if (activeFilePath === oldPath) setActiveFilePath(cleanNext);
    if (previewEntryPath === oldPath) setPreviewEntryPath(cleanNext);
    if (oldPath in lastCloudContentRef.current) {
      lastCloudContentRef.current[cleanNext] = lastCloudContentRef.current[oldPath];
      delete lastCloudContentRef.current[oldPath];
    }
    if (oldPath in fileHistoryRef.current) {
      fileHistoryRef.current[cleanNext] = fileHistoryRef.current[oldPath];
      delete fileHistoryRef.current[oldPath];
    }
    setLiveDiffsByPath((prev) => {
      if (!(oldPath in prev)) return prev;
      const next = { ...prev, [cleanNext]: prev[oldPath] };
      delete next[oldPath];
      return next;
    });
    const parentParts = cleanNext.split('/').slice(0, -1);
    if (parentParts.length > 0) {
      setCollapsedDirs((prev) => {
        const next = { ...prev };
        let accum = '';
        for (const part of parentParts) {
          accum = accum ? `${accum}/${part}` : part;
          next[accum] = false;
        }
        return next;
      });
    }
    if (activeCollabId && user) {
      renameWorkspaceFileInCloud({
        workspaceId: activeCollabId,
        user,
        oldPath,
        newFile: { ...oldFile, path: cleanNext },
      }).catch(() => {});
    }
    return true;
  };

  const handleConfirmRename = (e: React.FormEvent) => {
    e.preventDefault();
    if (!renamingPath) return;
    if (isCollabReadOnly) {
      setRenamingPath(null);
      return;
    }
    const cleanNext = normalizeWorkspacePath(renameValue.trim());
    if (!cleanNext || cleanNext === renamingPath) {
      setRenamingPath(null);
      return;
    }
    const moved = moveSingleFilePath(renamingPath, cleanNext);
    if (!moved) return;
    setRenamingPath(null);
    const nextLang = languageFromFilePath(cleanNext);
    onNotify(
      nextLang.hasKnownExtension
        ? `Saved as ${cleanNext} (${formatLanguageLabel(nextLang.language)})`
        : `Renamed to ${cleanNext}`,
    );
  };

  const handleConfirmTabRename = (e: React.FormEvent) => {
    e.preventDefault();
    if (!renamingTabPath) return;
    if (isCollabReadOnly) {
      setRenamingTabPath(null);
      return;
    }
    const rawTrimmed = tabRenameValue.trim();
    if (!rawTrimmed) {
      setRenamingTabPath(null);
      return;
    }
    const dirPrefix = renamingTabPath.includes('/')
      ? renamingTabPath.slice(0, renamingTabPath.lastIndexOf('/') + 1)
      : '';
    const candidate = rawTrimmed.includes('/') ? rawTrimmed : `${dirPrefix}${rawTrimmed}`;
    const cleanNext = normalizeWorkspacePath(candidate);
    if (!cleanNext || cleanNext === renamingTabPath) {
      setRenamingTabPath(null);
      return;
    }
    if (files.some((f) => f.path.toLowerCase() === cleanNext.toLowerCase())) {
      onNotify(`A file named "${cleanNext}" already exists.`);
      return;
    }
    const oldFile = files.find((f) => f.path === renamingTabPath);
    lastLocalTypedAtRef.current[cleanNext] = Date.now();
    setFiles((prev) => prev.map((f) => (f.path === renamingTabPath ? { ...f, path: cleanNext } : f)));
    setOpenTabs((prev) => prev.map((p) => (p === renamingTabPath ? cleanNext : p)));
    setUnsavedPaths((prev) =>
      Array.from(new Set([...prev.filter((p) => p !== renamingTabPath), cleanNext])),
    );
    setSessionTouchedPaths((prev) =>
      Array.from(new Set([...prev.filter((p) => p !== renamingTabPath), cleanNext])),
    );
    if (activeFilePath === renamingTabPath) setActiveFilePath(cleanNext);
    if (previewEntryPath === renamingTabPath) setPreviewEntryPath(cleanNext);
    if (renamingTabPath in lastCloudContentRef.current) {
      lastCloudContentRef.current[cleanNext] = lastCloudContentRef.current[renamingTabPath];
      delete lastCloudContentRef.current[renamingTabPath];
    }
    setLiveDiffsByPath((prev) => {
      if (!(renamingTabPath in prev)) return prev;
      const next = { ...prev, [cleanNext]: prev[renamingTabPath] };
      delete next[renamingTabPath];
      return next;
    });
    if (activeCollabId && user && oldFile) {
      renameWorkspaceFileInCloud({
        workspaceId: activeCollabId,
        user,
        oldPath: renamingTabPath,
        newFile: { ...oldFile, path: cleanNext },
      }).catch(() => {});
    }
    setRenamingTabPath(null);
    const nextLang = languageFromFilePath(cleanNext);
    onNotify(
      nextLang.hasKnownExtension
        ? `Saved ${cleanNext} (${formatLanguageLabel(nextLang.language)})`
        : `Renamed to ${cleanNext}`,
    );
  };

  const handleSaveSnapshot = (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasFiles) return;
    const label =
      snapshotLabel.trim() || `Checkpoint ${snapshots.length + 1} (${files.length} files)`;
    const nextSnap: WorkspaceSnapshot = {
      id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      label,
      siteTitle,
      createdAtMs: Date.now(),
      files: compactFilesForStorage(files, 1_200_000),
    };
    const nextList = [nextSnap, ...snapshots].slice(0, 8);
    setSnapshots(nextList);
    setSnapshotLabel('');
    try {
      window.localStorage.setItem(WORKSPACE_SNAPSHOTS_KEY, JSON.stringify(nextList));
    } catch {
      onNotify('Saved snapshot in memory (storage quota limit reached for older images).');
    }
    onNotify(`Saved checkpoint "${label}"`);
  };

  const handleRestoreSnapshot = (snap: WorkspaceSnapshot) => {
    loadWorkspaceFiles(snap.files, snap.siteTitle, `Checkpoint · ${snap.label}`, false);
    setSnapshotsOpen(false);
    onNotify(`Restored checkpoint "${snap.label}"`);
  };

  const handleDeleteSnapshot = (snapId: string) => {
    const nextList = snapshots.filter((s) => s.id !== snapId);
    setSnapshots(nextList);
    try {
      window.localStorage.setItem(WORKSPACE_SNAPSHOTS_KEY, JSON.stringify(nextList));
    } catch {
      // ignore
    }
  };

  const handleCloseTab = (filePath: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setOpenTabs((prev) => {
      const next = prev.filter((p) => p !== filePath);
      if (activeFilePath === filePath) {
        setActiveFilePath(next[next.length - 1] || null);
      }
      return next;
    });
  };

  const handleCreateNewFile = (e: React.FormEvent) => {
    e.preventDefault();
    if (isCollabReadOnly) {
      onNotify('View-only access: ask the owner for Editor permissions to create files.');
      return;
    }
    const cleanPath = normalizeWorkspacePath(newFilename.trim());
    if (!cleanPath) return;

    const existing = files.find((f) => f.path.toLowerCase() === cleanPath.toLowerCase());
    if (existing) {
      handleOpenFile(existing.path);
      setCreatingFile(false);
      setNewFilename('');
      return;
    }

    // Auto-expand parent folders when creating a nested file
    const parts = cleanPath.split('/').slice(0, -1);
    if (parts.length > 0) {
      setCollapsedDirs((prev) => {
        const next = { ...prev };
        let accum = '';
        for (const part of parts) {
          accum = accum ? `${accum}/${part}` : part;
          next[accum] = false;
        }
        return next;
      });
    }

    const nextFile: WorkspaceFile = { path: cleanPath, content: '', isBinary: false };
    lastLocalTypedAtRef.current[cleanPath] = Date.now();
    setFiles((prev) => [...prev, nextFile]);
    setOpenTabs((prev) => [...prev, cleanPath]);
    setActiveFilePath(cleanPath);
    setUnsavedPaths((prev) => Array.from(new Set([...prev, cleanPath])));
    setSessionTouchedPaths((prev) => Array.from(new Set([...prev, cleanPath])));
    setCreatingFile(false);
    setNewFilename('');
    if (!sourceOrigin) setSourceOrigin('Custom');
    if (viewMode === 'preview') setViewMode('code');
    if (activeCollabId && user) {
      syncWorkspaceFileToCloud({
        workspaceId: activeCollabId,
        user,
        file: nextFile,
        existsInCloud: cloudFilePathsRef.current.has(cleanPath),
      })
        .then((ok) => {
          if (ok) cloudFilePathsRef.current.add(cleanPath);
        })
        .catch(() => {});
    }
    const createdLang = languageFromFilePath(cleanPath);
    if (createdLang.hasKnownExtension) {
      onNotify(`Created ${cleanPath} (${formatLanguageLabel(createdLang.language)})`);
    }
  };

  const handleCreateNewFolder = (e: React.FormEvent) => {
    e.preventDefault();
    if (isCollabReadOnly) {
      onNotify('View-only access: ask the owner for Editor permissions to create folders.');
      return;
    }
    const cleanFolder = normalizeWorkspacePath(newFolderName.trim());
    if (!cleanFolder) return;

    const nextFolders = customFolders.some((f) => f.toLowerCase() === cleanFolder.toLowerCase())
      ? customFolders
      : [...customFolders, cleanFolder];
    setCustomFolders(nextFolders);

    const parts = cleanFolder.split('/').filter(Boolean);
    setCollapsedDirs((prev) => {
      const next = { ...prev };
      let accum = '';
      for (const part of parts) {
        accum = accum ? `${accum}/${part}` : part;
        next[accum] = false;
      }
      return next;
    });

    setCreatingFolder(false);
    setNewFolderName('');
    if (!sourceOrigin) setSourceOrigin('Custom');
    if (activeCollabId && user) {
      syncWorkspaceMetadataToCloud({
        workspaceId: activeCollabId,
        user,
        isOwner: isCollabOwner,
        folders: nextFolders,
      }).catch(() => {});
    }
    onNotify(`Created folder ${cleanFolder}/`);
  };

  const handleBulkCreateStructure = (payload: { folders: string[]; files: string[] }) => {
    if (isCollabReadOnly) {
      onNotify('View-only access: ask the owner for Editor permissions to create files.');
      return;
    }

    const existingFileSet = new Set(files.map((f) => f.path.toLowerCase()));
    const existingFolderSet = new Set(customFolders.map((d) => d.toLowerCase()));

    const foldersToAdd: string[] = [];
    for (const rawDir of payload.folders) {
      const cleanDir = normalizeWorkspacePath(rawDir);
      if (!cleanDir) continue;
      const key = cleanDir.toLowerCase();
      if (!existingFolderSet.has(key) && !existingFileSet.has(key)) {
        existingFolderSet.add(key);
        foldersToAdd.push(cleanDir);
      }
    }

    const filesToAdd: WorkspaceFile[] = [];
    for (const rawFile of payload.files) {
      const cleanPath = normalizeWorkspacePath(rawFile);
      if (!cleanPath) continue;
      const key = cleanPath.toLowerCase();
      if (!existingFileSet.has(key)) {
        existingFileSet.add(key);
        filesToAdd.push({ path: cleanPath, content: '', isBinary: false });
        lastLocalTypedAtRef.current[cleanPath] = Date.now();
      }
    }

    if (foldersToAdd.length === 0 && filesToAdd.length === 0) {
      onNotify('All listed folders and files already exist in this workspace.');
      return;
    }

    const nextFolders = [...customFolders, ...foldersToAdd];
    const nextFiles = [...files, ...filesToAdd];

    if (foldersToAdd.length > 0) {
      setCustomFolders(nextFolders);
    }

    setCollapsedDirs((prev) => {
      const next = { ...prev };
      for (const dir of foldersToAdd) {
        const parts = dir.split('/').filter(Boolean);
        let accum = '';
        for (const part of parts) {
          accum = accum ? `${accum}/${part}` : part;
          next[accum] = false;
        }
      }
      for (const f of filesToAdd) {
        const parts = f.path.split('/').slice(0, -1);
        let accum = '';
        for (const part of parts) {
          accum = accum ? `${accum}/${part}` : part;
          next[accum] = false;
        }
      }
      return next;
    });

    if (filesToAdd.length > 0) {
      const newPaths = filesToAdd.map((f) => f.path);
      const preferredEntry =
        filesToAdd.find((f) => f.path.toLowerCase() === 'index.html')?.path ||
        filesToAdd[0].path;

      setFiles(nextFiles);
      setOpenTabs((prev) => Array.from(new Set([...prev, preferredEntry])));
      setActiveFilePath(preferredEntry);
      setUnsavedPaths((prev) => Array.from(new Set([...prev, ...newPaths])));
      setSessionTouchedPaths((prev) => Array.from(new Set([...prev, ...newPaths])));
      if (viewMode === 'preview') setViewMode('code');
    }

    if (!sourceOrigin) setSourceOrigin('Custom');

    if (activeCollabId && user) {
      if (filesToAdd.length > 0) {
        batchSyncNewFilesToCloud({
          workspaceId: activeCollabId,
          user,
          files: filesToAdd,
          existingCloudPaths: cloudFilePathsRef.current,
        })
          .then(() => {
            for (const f of filesToAdd) cloudFilePathsRef.current.add(f.path);
          })
          .catch(() => {});
      }
      if (foldersToAdd.length > 0) {
        syncWorkspaceMetadataToCloud({
          workspaceId: activeCollabId,
          user,
          isOwner: isCollabOwner,
          folders: nextFolders,
        }).catch(() => {});
      }
    }

    const summary: string[] = [];
    if (foldersToAdd.length > 0) {
      summary.push(`${foldersToAdd.length} ${foldersToAdd.length === 1 ? 'folder' : 'folders'}`);
    }
    if (filesToAdd.length > 0) {
      summary.push(`${filesToAdd.length} ${filesToAdd.length === 1 ? 'file' : 'files'}`);
    }
    onNotify(`Created ${summary.join(' and ')}.`);
  };

  const executeDeleteFolder = (folderPath: string) => {
    if (isCollabReadOnly) {
      onNotify('View-only access: ask the owner for Editor permissions to delete folders.');
      return;
    }
    const prefix = `${folderPath.toLowerCase()}/`;
    const removedPaths = new Set(
      files.filter((f) => f.path.toLowerCase().startsWith(prefix)).map((f) => f.path),
    );
    const nextFiles = files.filter((f) => !removedPaths.has(f.path));
    const nextFolders = customFolders.filter((d) => {
      const low = d.toLowerCase();
      return low !== folderPath.toLowerCase() && !low.startsWith(prefix);
    });
    setFiles(nextFiles);
    setCustomFolders(nextFolders);
    if (removedPaths.size > 0) {
      setOpenTabs((prev) => prev.filter((p) => !removedPaths.has(p)));
      setUnsavedPaths((prev) => prev.filter((p) => !removedPaths.has(p)));
      setSessionTouchedPaths((prev) => prev.filter((p) => !removedPaths.has(p)));
      removedPaths.forEach((p) => {
        delete lastCloudContentRef.current[p];
      });
      setLiveDiffsByPath((prev) => {
        const next = { ...prev };
        let changed = false;
        removedPaths.forEach((p) => {
          if (p in next) {
            delete next[p];
            changed = true;
          }
        });
        return changed ? next : prev;
      });
      if (activeFilePath && removedPaths.has(activeFilePath)) {
        const remaining = nextFiles.filter((f) => !f.isBinary);
        setActiveFilePath(remaining[0]?.path || nextFiles[0]?.path || null);
      }
      if (previewEntryPath && removedPaths.has(previewEntryPath)) {
        setPreviewEntryPath(pickInitialEntryPath(nextFiles));
      }
    }
    if (activeCollabId && user) {
      if (removedPaths.size > 0) {
        deleteWorkspaceFilesInCloud({
          workspaceId: activeCollabId,
          paths: Array.from(removedPaths),
        }).catch(() => {});
      }
      syncWorkspaceMetadataToCloud({
        workspaceId: activeCollabId,
        user,
        isOwner: isCollabOwner,
        folders: nextFolders,
      }).catch(() => {});
    }
    onNotify(`Removed folder ${folderPath}/`);
  };

  const handleDeleteFolder = (folderPath: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (isCollabReadOnly) {
      onNotify('View-only access: ask the owner for Editor permissions to delete folders.');
      return;
    }
    const prefix = `${folderPath.toLowerCase()}/`;
    const affectedCount = files.filter((f) => f.path.toLowerCase().startsWith(prefix)).length;
    setPendingDeleteTarget({
      kind: 'folder',
      path: folderPath,
      affectedCount,
    });
  };

  const handleStartRenameFolder = (folderPath: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (isCollabReadOnly) {
      onNotify('View-only access: ask the owner for Editor permissions to rename folders.');
      return;
    }
    setRenamingPath(null);
    setRenamingFolderPath(folderPath);
    setFolderRenameValue(folderPath);
  };

  const moveFolderPath = (oldFolderPath: string, cleanNextFolder: string): boolean => {
    if (isCollabReadOnly) return false;
    if (!cleanNextFolder || cleanNextFolder === oldFolderPath) return false;
    const oldLow = oldFolderPath.toLowerCase();
    const nextLow = cleanNextFolder.toLowerCase();
    if (nextLow.startsWith(`${oldLow}/`)) {
      onNotify('Cannot move a folder inside itself.');
      return false;
    }

    const oldPrefix = `${oldFolderPath}/`;
    const oldPrefixLow = oldPrefix.toLowerCase();
    const remappedFiles: Array<{ oldPath: string; newPath: string; file: WorkspaceFile }> = [];
    const existingOutside = new Set(
      files
        .filter((f) => !f.path.toLowerCase().startsWith(oldPrefixLow))
        .map((f) => f.path.toLowerCase()),
    );

    for (const f of files) {
      if (f.path.toLowerCase().startsWith(oldPrefixLow)) {
        const suffix = f.path.slice(oldPrefix.length);
        const newPath = `${cleanNextFolder}/${suffix}`;
        if (existingOutside.has(newPath.toLowerCase())) {
          onNotify(`Cannot move folder: "${newPath}" already exists.`);
          return false;
        }
        remappedFiles.push({ oldPath: f.path, newPath, file: f });
      }
    }

    const remapPath = (p: string): string => {
      if (p.toLowerCase().startsWith(oldPrefixLow)) {
        return `${cleanNextFolder}/${p.slice(oldPrefix.length)}`;
      }
      return p;
    };

    const nowTs = Date.now();
    for (const item of remappedFiles) {
      lastLocalTypedAtRef.current[item.newPath] = nowTs;
      if (item.oldPath in lastCloudContentRef.current) {
        lastCloudContentRef.current[item.newPath] = lastCloudContentRef.current[item.oldPath];
        delete lastCloudContentRef.current[item.oldPath];
      }
    }

    setFiles((prev) =>
      prev.map((f) =>
        f.path.toLowerCase().startsWith(oldPrefixLow) ? { ...f, path: remapPath(f.path) } : f,
      ),
    );
    setOpenTabs((prev) => prev.map(remapPath));
    setUnsavedPaths((prev) => Array.from(new Set(prev.map(remapPath))));
    setSessionTouchedPaths((prev) => Array.from(new Set(prev.map(remapPath))));
    if (activeFilePath) setActiveFilePath(remapPath(activeFilePath));
    if (previewEntryPath) setPreviewEntryPath(remapPath(previewEntryPath));

    setLiveDiffsByPath((prev) => {
      let changed = false;
      const next: Record<string, FileLiveDiffState> = {};
      for (const [k, v] of Object.entries(prev)) {
        const mapped = remapPath(k);
        if (mapped !== k) changed = true;
        next[mapped] = v;
      }
      return changed ? next : prev;
    });

    const nextCustomFoldersSet = new Set<string>();
    for (const d of customFolders) {
      const low = d.toLowerCase();
      if (low === oldLow) {
        nextCustomFoldersSet.add(cleanNextFolder);
      } else if (low.startsWith(oldPrefixLow)) {
        nextCustomFoldersSet.add(`${cleanNextFolder}/${d.slice(oldPrefix.length)}`);
      } else {
        nextCustomFoldersSet.add(d);
      }
    }
    if (remappedFiles.length === 0) {
      nextCustomFoldersSet.add(cleanNextFolder);
    }
    const nextFolders = Array.from(nextCustomFoldersSet);
    setCustomFolders(nextFolders);

    setCollapsedDirs((prev) => {
      const next = { ...prev };
      for (const [k, v] of Object.entries(prev)) {
        if (k.toLowerCase() === oldLow) {
          delete next[k];
          next[cleanNextFolder] = v;
        } else if (k.toLowerCase().startsWith(oldPrefixLow)) {
          delete next[k];
          next[`${cleanNextFolder}/${k.slice(oldPrefix.length)}`] = v;
        }
      }
      const parts = cleanNextFolder.split('/').slice(0, -1);
      let accum = '';
      for (const part of parts) {
        accum = accum ? `${accum}/${part}` : part;
        next[accum] = false;
      }
      return next;
    });

    if (activeCollabId && user) {
      for (const item of remappedFiles) {
        renameWorkspaceFileInCloud({
          workspaceId: activeCollabId,
          user,
          oldPath: item.oldPath,
          newFile: { ...item.file, path: item.newPath },
        }).catch(() => {});
      }
      syncWorkspaceMetadataToCloud({
        workspaceId: activeCollabId,
        user,
        isOwner: isCollabOwner,
        folders: nextFolders,
      }).catch(() => {});
    }
    return true;
  };

  const handleConfirmRenameFolder = (e: React.FormEvent) => {
    e.preventDefault();
    if (!renamingFolderPath) return;
    if (isCollabReadOnly) {
      setRenamingFolderPath(null);
      return;
    }
    const cleanNext = normalizeWorkspacePath(folderRenameValue.trim());
    if (!cleanNext || cleanNext === renamingFolderPath) {
      setRenamingFolderPath(null);
      return;
    }
    const moved = moveFolderPath(renamingFolderPath, cleanNext);
    if (!moved) return;
    setRenamingFolderPath(null);
    onNotify(`Renamed folder to ${cleanNext}/`);
  };

  const handleDropIntoDirectory = (targetDir: string) => {
    const dragged = draggedTreeItem;
    setDropTargetDir(null);
    setDraggedTreeItem(null);
    if (!dragged || isCollabReadOnly) return;

    const baseName = dragged.path.split('/').pop() || dragged.path;
    const nextPath = targetDir ? `${targetDir}/${baseName}` : baseName;
    if (nextPath.toLowerCase() === dragged.path.toLowerCase()) return;

    if (dragged.type === 'file') {
      if (moveSingleFilePath(dragged.path, nextPath)) {
        onNotify(`Moved ${baseName} to ${targetDir ? `${targetDir}/` : 'root'}`);
      }
      return;
    }

    if (
      targetDir.toLowerCase() === dragged.path.toLowerCase() ||
      targetDir.toLowerCase().startsWith(`${dragged.path.toLowerCase()}/`)
    ) {
      onNotify('Cannot move a folder inside itself.');
      return;
    }

    if (moveFolderPath(dragged.path, nextPath)) {
      onNotify(`Moved ${baseName}/ to ${targetDir ? `${targetDir}/` : 'root'}`);
    }
  };

  const applyTreePathBatchMove = (params: {
    fileMappings: Map<string, string>;
    folderMappings: Array<{ oldPrefix: string; newPrefix: string }>;
    autoUpdateLinks: boolean;
    notifyMessage: string;
  }): boolean => {
    const { fileMappings, folderMappings, autoUpdateLinks, notifyMessage } = params;
    if (isCollabReadOnly) return false;

    const remapExactOrPrefix = (p: string): string => {
      if (fileMappings.has(p)) return fileMappings.get(p)!;
      for (const { oldPrefix, newPrefix } of folderMappings) {
        const oldWithSlash = `${oldPrefix}/`.toLowerCase();
        if (p.toLowerCase() === oldPrefix.toLowerCase()) return newPrefix;
        if (p.toLowerCase().startsWith(oldWithSlash)) {
          const suffix = p.slice(oldPrefix.length + 1);
          return newPrefix ? `${newPrefix}/${suffix}` : suffix;
        }
      }
      return p;
    };

    const nowTs = Date.now();
    const touchedTargetPaths: string[] = [];

    for (const [oldPath, newPath] of fileMappings.entries()) {
      if (oldPath === newPath) continue;
      touchedTargetPaths.push(newPath);
      lastLocalTypedAtRef.current[newPath] = nowTs;
      if (oldPath in lastCloudContentRef.current) {
        lastCloudContentRef.current[newPath] = lastCloudContentRef.current[oldPath];
        delete lastCloudContentRef.current[oldPath];
      }
      if (oldPath in fileHistoryRef.current) {
        fileHistoryRef.current[newPath] = fileHistoryRef.current[oldPath];
        delete fileHistoryRef.current[oldPath];
      }
    }

    const oldFilesSnapshot = files;
    let updatedFiles = oldFilesSnapshot.map((f) => {
      const nextPath = fileMappings.get(f.path);
      return nextPath && nextPath !== f.path ? { ...f, path: nextPath } : f;
    });

    let rewrittenReferrerPaths: string[] = [];
    if (autoUpdateLinks && fileMappings.size > 0) {
      const rewritten = rewriteWorkspaceLinksAfterMove({
        oldFiles: oldFilesSnapshot,
        nextFiles: updatedFiles,
        oldToNewPath: fileMappings,
      });
      updatedFiles = rewritten.files;
      rewrittenReferrerPaths = rewritten.updatedPaths;
      for (const p of rewrittenReferrerPaths) {
        lastLocalTypedAtRef.current[p] = nowTs;
      }
    }

    const touchedSet = new Set([...touchedTargetPaths, ...rewrittenReferrerPaths]);

    setFiles(updatedFiles);
    setOpenTabs((prev) => Array.from(new Set(prev.map(remapExactOrPrefix))));
    setUnsavedPaths((prev) =>
      Array.from(new Set([...prev.map(remapExactOrPrefix), ...Array.from(touchedSet)])),
    );
    setSessionTouchedPaths((prev) =>
      Array.from(new Set([...prev.map(remapExactOrPrefix), ...Array.from(touchedSet)])),
    );

    if (activeFilePath) setActiveFilePath(remapExactOrPrefix(activeFilePath));
    if (previewEntryPath) setPreviewEntryPath(remapExactOrPrefix(previewEntryPath));

    setLiveDiffsByPath((prev) => {
      let changed = false;
      const next: Record<string, FileLiveDiffState> = {};
      for (const [k, v] of Object.entries(prev)) {
        const mapped = remapExactOrPrefix(k);
        if (mapped !== k) changed = true;
        next[mapped] = v;
      }
      return changed ? next : prev;
    });

    const nextFoldersSet = new Set<string>();
    for (const dir of customFolders) {
      const mapped = remapExactOrPrefix(dir);
      if (mapped) nextFoldersSet.add(mapped);
    }
    for (const { newPrefix } of folderMappings) {
      if (newPrefix) nextFoldersSet.add(newPrefix);
    }
    const nextFolders = Array.from(nextFoldersSet);
    setCustomFolders(nextFolders);

    setCollapsedDirs((prev) => {
      const next = { ...prev };
      for (const [k, v] of Object.entries(prev)) {
        const mapped = remapExactOrPrefix(k);
        if (mapped !== k) {
          delete next[k];
          next[mapped] = v;
        }
      }
      for (const newPath of touchedTargetPaths) {
        const parts = newPath.split('/').slice(0, -1);
        let accum = '';
        for (const part of parts) {
          accum = accum ? `${accum}/${part}` : part;
          next[accum] = false;
        }
      }
      return next;
    });

    if (activeCollabId && user) {
      const allNewPathsSet = new Set(fileMappings.values());
      const removedCloudPaths = Array.from(fileMappings.keys()).filter(
        (oldP) => !allNewPathsSet.has(oldP),
      );
      if (removedCloudPaths.length > 0) {
        deleteWorkspaceFilesInCloud({
          workspaceId: activeCollabId,
          paths: removedCloudPaths,
        }).catch(() => {});
      }
      for (const [, newPath] of fileMappings.entries()) {
        const nextFileObj = updatedFiles.find((f) => f.path === newPath);
        if (nextFileObj) {
          syncWorkspaceFileToCloud({
            workspaceId: activeCollabId,
            user,
            file: nextFileObj,
            existsInCloud: cloudFilePathsRef.current.has(newPath),
          })
            .then((ok) => {
              if (ok) cloudFilePathsRef.current.add(newPath);
            })
            .catch(() => {});
        }
      }
      for (const p of rewrittenReferrerPaths) {
        const fileObj = updatedFiles.find((f) => f.path === p);
        if (fileObj && !allNewPathsSet.has(p)) {
          syncWorkspaceFileToCloud({
            workspaceId: activeCollabId,
            user,
            file: fileObj,
            existsInCloud: cloudFilePathsRef.current.has(p),
          })
            .then((ok) => {
              if (ok) cloudFilePathsRef.current.add(p);
            })
            .catch(() => {});
        }
      }
      syncWorkspaceMetadataToCloud({
        workspaceId: activeCollabId,
        user,
        isOwner: isCollabOwner,
        folders: nextFolders,
      }).catch(() => {});
    }

    const linkSuffix =
      rewrittenReferrerPaths.length > 0
        ? ` (updated ${rewrittenReferrerPaths.length} linked ${rewrittenReferrerPaths.length === 1 ? 'file' : 'files'})`
        : '';
    onNotify(`${notifyMessage}${linkSuffix}`);
    return true;
  };

  const handleTreeMapMoveNode = (
    source: { type: 'file' | 'dir'; path: string },
    targetDir: string,
    autoUpdateLinks: boolean,
  ): boolean => {
    if (isCollabReadOnly) return false;
    const baseName = source.path.split('/').pop() || source.path;
    const nextPath = targetDir ? `${targetDir}/${baseName}` : baseName;
    if (nextPath.toLowerCase() === source.path.toLowerCase()) return false;

    if (source.type === 'file') {
      if (files.some((f) => f.path.toLowerCase() === nextPath.toLowerCase() && f.path !== source.path)) {
        onNotify(`A file named "${nextPath}" already exists.`);
        return false;
      }
      const fileMappings = new Map<string, string>([[source.path, nextPath]]);
      return applyTreePathBatchMove({
        fileMappings,
        folderMappings: [],
        autoUpdateLinks,
        notifyMessage: `Moved ${baseName} to ${targetDir ? `${targetDir}/` : 'root'}`,
      });
    }

    const oldLow = source.path.toLowerCase();
    const targetLow = targetDir.toLowerCase();
    if (targetLow === oldLow || targetLow.startsWith(`${oldLow}/`)) {
      onNotify('Cannot move a folder inside itself.');
      return false;
    }

    const oldPrefix = `${source.path}/`;
    const oldPrefixLow = oldPrefix.toLowerCase();
    const outsideLow = new Set(
      files
        .filter((f) => !f.path.toLowerCase().startsWith(oldPrefixLow))
        .map((f) => f.path.toLowerCase()),
    );
    const fileMappings = new Map<string, string>();
    for (const f of files) {
      if (f.path.toLowerCase().startsWith(oldPrefixLow)) {
        const suffix = f.path.slice(oldPrefix.length);
        const mapped = `${nextPath}/${suffix}`;
        if (outsideLow.has(mapped.toLowerCase())) {
          onNotify(`Cannot move folder: "${mapped}" already exists.`);
          return false;
        }
        fileMappings.set(f.path, mapped);
      }
    }

    return applyTreePathBatchMove({
      fileMappings,
      folderMappings: [{ oldPrefix: source.path, newPrefix: nextPath }],
      autoUpdateLinks,
      notifyMessage: `Moved ${baseName}/ to ${targetDir ? `${targetDir}/` : 'root'}`,
    });
  };

  const handleTreeMapSwapNodes = (
    source: { type: 'file' | 'dir'; path: string },
    target: { type: 'file' | 'dir'; path: string },
    autoUpdateLinks: boolean,
  ): boolean => {
    if (isCollabReadOnly) return false;
    if (source.type !== target.type) return false;
    if (source.path.toLowerCase() === target.path.toLowerCase()) return false;

    const getParent = (p: string) => {
      const idx = p.lastIndexOf('/');
      return idx === -1 ? '' : p.slice(0, idx);
    };

    const nameA = source.path.split('/').pop() || source.path;
    const nameB = target.path.split('/').pop() || target.path;
    const parentA = getParent(source.path);
    const parentB = getParent(target.path);

    if (source.type === 'file') {
      let nextA: string;
      let nextB: string;
      if (parentA.toLowerCase() === parentB.toLowerCase()) {
        // Same folder: swap exact filenames/paths
        nextA = target.path;
        nextB = source.path;
      } else {
        // Different branches: interchange folders while keeping file names
        nextA = parentB ? `${parentB}/${nameA}` : nameA;
        nextB = parentA ? `${parentA}/${nameB}` : nameB;
      }

      const movingSetLow = new Set([source.path.toLowerCase(), target.path.toLowerCase()]);
      const collisionA = files.some(
        (f) => f.path.toLowerCase() === nextA.toLowerCase() && !movingSetLow.has(f.path.toLowerCase()),
      );
      const collisionB = files.some(
        (f) => f.path.toLowerCase() === nextB.toLowerCase() && !movingSetLow.has(f.path.toLowerCase()),
      );
      if (collisionA || collisionB || nextA.toLowerCase() === nextB.toLowerCase()) {
        onNotify('Cannot interchange: a file with that name already exists at the destination.');
        return false;
      }

      const fileMappings = new Map<string, string>([
        [source.path, nextA],
        [target.path, nextB],
      ]);
      return applyTreePathBatchMove({
        fileMappings,
        folderMappings: [],
        autoUpdateLinks,
        notifyMessage:
          parentA.toLowerCase() === parentB.toLowerCase()
            ? `Swapped ${nameA} <-> ${nameB}`
            : `Interchanged ${nameA} and ${nameB} between branches`,
      });
    }

    // Folder <-> Folder swap
    const lowA = source.path.toLowerCase();
    const lowB = target.path.toLowerCase();
    if (lowA.startsWith(`${lowB}/`) || lowB.startsWith(`${lowA}/`)) {
      onNotify('Cannot interchange a parent folder with its descendant.');
      return false;
    }

    let nextFolderA: string;
    let nextFolderB: string;
    if (parentA.toLowerCase() === parentB.toLowerCase()) {
      nextFolderA = target.path;
      nextFolderB = source.path;
    } else {
      nextFolderA = parentB ? `${parentB}/${nameA}` : nameA;
      nextFolderB = parentA ? `${parentA}/${nameB}` : nameB;
    }

    if (nextFolderA.toLowerCase() === nextFolderB.toLowerCase()) {
      onNotify('Cannot interchange: target folders resolve to the same path.');
      return false;
    }

    const prefixALow = `${source.path}/`.toLowerCase();
    const prefixBLow = `${target.path}/`.toLowerCase();
    const outsideLow = new Set(
      files
        .filter(
          (f) =>
            !f.path.toLowerCase().startsWith(prefixALow) &&
            !f.path.toLowerCase().startsWith(prefixBLow),
        )
        .map((f) => f.path.toLowerCase()),
    );

    const fileMappings = new Map<string, string>();
    const targetsSeenLow = new Set<string>();

    for (const f of files) {
      const fLow = f.path.toLowerCase();
      let mapped: string | null = null;
      if (fLow.startsWith(prefixALow)) {
        mapped = `${nextFolderA}/${f.path.slice(source.path.length + 1)}`;
      } else if (fLow.startsWith(prefixBLow)) {
        mapped = `${nextFolderB}/${f.path.slice(target.path.length + 1)}`;
      }
      if (mapped) {
        const mappedLow = mapped.toLowerCase();
        if (outsideLow.has(mappedLow) || targetsSeenLow.has(mappedLow)) {
          onNotify(`Cannot interchange folders: "${mapped}" would collide with an existing file.`);
          return false;
        }
        targetsSeenLow.add(mappedLow);
        fileMappings.set(f.path, mapped);
      }
    }

    return applyTreePathBatchMove({
      fileMappings,
      folderMappings: [
        { oldPrefix: source.path, newPrefix: nextFolderA },
        { oldPrefix: target.path, newPrefix: nextFolderB },
      ],
      autoUpdateLinks,
      notifyMessage: `Interchanged folders ${nameA}/ <-> ${nameB}/`,
    });
  };

  const handleTreeMapCreateFile = (rawPath: string): string | null => {
    if (isCollabReadOnly) {
      onNotify('View-only access: ask the owner for Editor permissions to create files.');
      return null;
    }
    const cleanPath = normalizeWorkspacePath(rawPath.trim());
    if (!cleanPath) return null;
    const existing = files.find((f) => f.path.toLowerCase() === cleanPath.toLowerCase());
    if (existing) {
      onNotify(`A file named "${existing.path}" already exists.`);
      return existing.path;
    }

    const parts = cleanPath.split('/').slice(0, -1);
    if (parts.length > 0) {
      setCollapsedDirs((prev) => {
        const next = { ...prev };
        let accum = '';
        for (const part of parts) {
          accum = accum ? `${accum}/${part}` : part;
          next[accum] = false;
        }
        return next;
      });
    }

    const nextFile: WorkspaceFile = { path: cleanPath, content: '', isBinary: false };
    lastLocalTypedAtRef.current[cleanPath] = Date.now();
    setFiles((prev) => [...prev, nextFile]);
    setOpenTabs((prev) => (prev.includes(cleanPath) ? prev : [...prev, cleanPath]));
    setActiveFilePath(cleanPath);
    setUnsavedPaths((prev) => Array.from(new Set([...prev, cleanPath])));
    setSessionTouchedPaths((prev) => Array.from(new Set([...prev, cleanPath])));
    if (!sourceOrigin) setSourceOrigin('Custom');
    if (activeCollabId && user) {
      syncWorkspaceFileToCloud({
        workspaceId: activeCollabId,
        user,
        file: nextFile,
        existsInCloud: cloudFilePathsRef.current.has(cleanPath),
      })
        .then((ok) => {
          if (ok) cloudFilePathsRef.current.add(cleanPath);
        })
        .catch(() => {});
    }
    onNotify(`Created ${cleanPath}`);
    return cleanPath;
  };

  const handleTreeMapCreateFolder = (rawFolderPath: string): string | null => {
    if (isCollabReadOnly) {
      onNotify('View-only access: ask the owner for Editor permissions to create folders.');
      return null;
    }
    const cleanFolder = normalizeWorkspacePath(rawFolderPath.trim());
    if (!cleanFolder) return null;

    const alreadyExists = customFolders.some(
      (f) => f.toLowerCase() === cleanFolder.toLowerCase(),
    );
    const nextFolders = alreadyExists ? customFolders : [...customFolders, cleanFolder];
    if (!alreadyExists) {
      setCustomFolders(nextFolders);
    }

    const parts = cleanFolder.split('/').filter(Boolean);
    setCollapsedDirs((prev) => {
      const next = { ...prev };
      let accum = '';
      for (const part of parts) {
        accum = accum ? `${accum}/${part}` : part;
        next[accum] = false;
      }
      return next;
    });

    if (!sourceOrigin) setSourceOrigin('Custom');
    if (!alreadyExists && activeCollabId && user) {
      syncWorkspaceMetadataToCloud({
        workspaceId: activeCollabId,
        user,
        isOwner: isCollabOwner,
        folders: nextFolders,
      }).catch(() => {});
    }
    onNotify(`Created folder ${cleanFolder}/`);
    return cleanFolder;
  };

  const handleToggleAllFolders = () => {
    if (allTreeDirPaths.length === 0) return;
    const shouldExpand = areAllDirsCollapsed;
    setCollapsedDirs((prev) => {
      const next = { ...prev };
      for (const dirPath of allTreeDirPaths) {
        next[dirPath] = !shouldExpand;
      }
      return next;
    });
  };

  const handleUpdateFileContentByPath = (
    targetPath: string,
    nextContent: string,
    historyMode: 'coalesce' | 'push' | 'skip' = 'coalesce',
  ) => {
    if (isCollabReadOnly) return;
    const existingFile = files.find((f) => f.path === targetPath);
    if (!existingFile || existingFile.isBinary) return;
    const prevLocalText = existingFile.content ?? '';
    if (prevLocalText === nextContent) return;

    if (historyMode !== 'skip') {
      const now = Date.now();
      const hist =
        fileHistoryRef.current[targetPath] ??
        (fileHistoryRef.current[targetPath] = { past: [], future: [], lastEditAt: 0 });
      const isLargeJump = Math.abs(nextContent.length - prevLocalText.length) > 12;
      const shouldPush =
        historyMode === 'push' ||
        hist.past.length === 0 ||
        now - hist.lastEditAt > 650 ||
        isLargeJump;
      if (shouldPush) {
        hist.past.push(prevLocalText);
        if (hist.past.length > 100) {
          hist.past.shift();
        }
      }
      hist.future = [];
      hist.lastEditAt = now;
      setHistoryVersion((v) => v + 1);
    }

    lastLocalTypedAtRef.current[targetPath] = Date.now();
    lastCloudContentRef.current[targetPath] = nextContent;
    setLiveDiffsByPath((prev) => {
      const existing = prev[targetPath];
      if (!existing) return prev;
      const remapped = remapDiffHighlightsOnLocalEdit({
        prevState: existing,
        prevLocalText,
        nextLocalText: nextContent,
      });
      const next = { ...prev };
      if (remapped) {
        next[targetPath] = remapped;
      } else {
        delete next[targetPath];
      }
      return next;
    });
    setFiles((prev) =>
      prev.map((f) => (f.path === targetPath ? { ...f, content: nextContent } : f)),
    );
    setUnsavedPaths((prev) => (prev.includes(targetPath) ? prev : [...prev, targetPath]));
    setSessionTouchedPaths((prev) =>
      prev.includes(targetPath) ? prev : [...prev, targetPath],
    );

    if (activeCollabId && user) {
      if (!isEditingLocalRef.current) {
        isEditingLocalRef.current = true;
        lastPresenceSentRef.current = {
          workspaceId: activeCollabId,
          activeFilePath: targetPath,
          isEditing: true,
          sentAtMs: Date.now(),
        };
        updateWorkspacePresence({
          workspaceId: activeCollabId,
          user,
          activeFilePath: targetPath,
          isEditing: true,
        });
      }
      if (editingIdleTimerRef.current) {
        window.clearTimeout(editingIdleTimerRef.current);
      }
      editingIdleTimerRef.current = window.setTimeout(() => {
        isEditingLocalRef.current = false;
        if (activeCollabId && user) {
          lastPresenceSentRef.current = {
            workspaceId: activeCollabId,
            activeFilePath: targetPath,
            isEditing: false,
            sentAtMs: Date.now(),
          };
          updateWorkspacePresence({
            workspaceId: activeCollabId,
            user,
            activeFilePath: targetPath,
            isEditing: false,
          });
        }
      }, 2500);

      if (fileSyncTimersRef.current[targetPath]) {
        window.clearTimeout(fileSyncTimersRef.current[targetPath]);
      }
      const filePayload: WorkspaceFile = {
        path: targetPath,
        content: nextContent,
        isBinary: false,
        mimeType: existingFile.mimeType,
        dataUrl: existingFile.dataUrl,
      };
      fileSyncTimersRef.current[targetPath] = window.setTimeout(() => {
        delete fileSyncTimersRef.current[targetPath];
        pendingSyncPathsRef.current.add(targetPath);
        syncWorkspaceFileToCloud({
          workspaceId: activeCollabId,
          user,
          file: filePayload,
          existsInCloud: cloudFilePathsRef.current.has(targetPath),
        })
          .then((ok) => {
            if (ok) {
              cloudFilePathsRef.current.add(targetPath);
              setUnsavedPaths((prev) => prev.filter((p) => p !== targetPath));
            }
          })
          .catch(() => {})
          .finally(() => {
            pendingSyncPathsRef.current.delete(targetPath);
          });
      }, 220);
    }
  };

  const handleUpdateActiveFileContent = (nextContent: string) => {
    if (!activeFilePath) return;
    handleUpdateFileContentByPath(activeFilePath, nextContent, 'coalesce');
  };

  const activeFileHistory = activeFilePath ? fileHistoryRef.current[activeFilePath] : undefined;
  const canUndoActiveFile = Boolean(
    !isCollabReadOnly &&
      activeFile &&
      !activeFile.isBinary &&
      activeFileHistory &&
      activeFileHistory.past.length > 0,
  );
  const canRedoActiveFile = Boolean(
    !isCollabReadOnly &&
      activeFile &&
      !activeFile.isBinary &&
      activeFileHistory &&
      activeFileHistory.future.length > 0,
  );

  const handleUndoActiveFile = (): boolean => {
    if (isCollabReadOnly || !activeFile || activeFile.isBinary) return false;
    const hist = fileHistoryRef.current[activeFile.path];
    if (!hist || hist.past.length === 0) return false;
    const prevSnapshot = hist.past.pop()!;
    hist.future.push(activeFile.content ?? '');
    if (hist.future.length > 100) {
      hist.future.shift();
    }
    hist.lastEditAt = 0;
    handleUpdateFileContentByPath(activeFile.path, prevSnapshot, 'skip');
    setHistoryVersion((v) => v + 1);
    return true;
  };

  const handleRedoActiveFile = (): boolean => {
    if (isCollabReadOnly || !activeFile || activeFile.isBinary) return false;
    const hist = fileHistoryRef.current[activeFile.path];
    if (!hist || hist.future.length === 0) return false;
    const nextSnapshot = hist.future.pop()!;
    hist.past.push(activeFile.content ?? '');
    if (hist.past.length > 100) {
      hist.past.shift();
    }
    hist.lastEditAt = 0;
    handleUpdateFileContentByPath(activeFile.path, nextSnapshot, 'skip');
    setHistoryVersion((v) => v + 1);
    return true;
  };

  const openFindReplace = (opts?: { showReplace?: boolean; scope?: 'file' | 'project' }) => {
    if (viewMode === 'preview') {
      setViewMode(window.innerWidth >= 768 ? 'split' : 'code');
    }
    if (opts?.showReplace !== undefined) {
      setFindReplaceShowReplace(opts.showReplace);
    }
    if (opts?.scope) {
      setFindReplaceScope(opts.scope);
    }
    setFindReplaceOpen(true);
  };

  const activeFileSearch = useMemo(() => {
    if (!findReplaceOpen || !activeFile || activeFile.isBinary || !findQuery) {
      return { matches: [] as TextMatch[], error: null as string | null };
    }
    return findMatchesInText(activeFile.content, findQuery, findOptions);
  }, [findReplaceOpen, activeFile, findQuery, findOptions]);

  const clampedActiveMatchIndex =
    activeFileSearch.matches.length === 0
      ? -1
      : Math.min(activeMatchIndex, activeFileSearch.matches.length - 1);

  useEffect(() => {
    setActiveMatchIndex(0);
  }, [findQuery, findOptions, activeFilePath]);

  const projectSearch = useMemo(() => {
    if (!findReplaceOpen || findReplaceScope !== 'project' || !findQuery) {
      return {
        results: [] as ProjectSearchFileResult[],
        totalMatches: 0,
        error: null as string | null,
      };
    }
    const results: ProjectSearchFileResult[] = [];
    let totalMatches = 0;
    let firstError: string | null = null;
    for (const file of files) {
      if (file.isBinary) continue;
      const res = findMatchesInText(file.content, findQuery, findOptions);
      if (res.error) {
        firstError = res.error;
        break;
      }
      if (res.matches.length > 0) {
        results.push({ path: file.path, matches: res.matches });
        totalMatches += res.matches.length;
      }
    }
    return { results, totalMatches, error: firstError };
  }, [findReplaceOpen, findReplaceScope, findQuery, findOptions, files]);

  const jumpToActiveFileMatch = (idx: number, focusTextarea = false) => {
    if (!activeFile || activeFileSearch.matches.length === 0) return;
    const normalizedIdx =
      ((idx % activeFileSearch.matches.length) + activeFileSearch.matches.length) %
      activeFileSearch.matches.length;
    const match = activeFileSearch.matches[normalizedIdx];
    setActiveMatchIndex(normalizedIdx);
    setFocusSearchRequest({
      path: activeFile.path,
      line: match.line,
      start: match.start,
      end: match.end,
      focusTextarea,
      nonce: Date.now(),
    });
  };

  const handleNextMatch = () => {
    jumpToActiveFileMatch(clampedActiveMatchIndex + 1, false);
  };

  const handlePrevMatch = () => {
    jumpToActiveFileMatch(clampedActiveMatchIndex - 1, false);
  };

  const handleReplaceCurrent = () => {
    if (
      isCollabReadOnly ||
      !activeFile ||
      activeFile.isBinary ||
      clampedActiveMatchIndex < 0
    ) {
      return;
    }
    const match = activeFileSearch.matches[clampedActiveMatchIndex];
    if (!match) return;
    const nextContent = replaceSingleMatchInText(
      activeFile.content,
      match,
      findQuery,
      replaceQuery,
      findOptions,
    );
    handleUpdateFileContentByPath(activeFile.path, nextContent, 'push');
    const remaining = Math.max(0, activeFileSearch.matches.length - 1);
    if (remaining > 0) {
      const nextIdx = clampedActiveMatchIndex >= remaining ? 0 : clampedActiveMatchIndex;
      setActiveMatchIndex(nextIdx);
    }
  };

  const handleReplaceAllInFile = () => {
    if (isCollabReadOnly || !activeFile || activeFile.isBinary || !findQuery) return;
    const res = replaceAllMatchesInText(activeFile.content, findQuery, replaceQuery, findOptions);
    if (res.error || res.count === 0) return;
    handleUpdateFileContentByPath(activeFile.path, res.nextText, 'push');
    setActiveMatchIndex(0);
    onNotify(
      `Replaced ${res.count} ${res.count === 1 ? 'occurrence' : 'occurrences'} in ${activeFile.path.split('/').pop()}.`,
    );
  };

  const handleReplaceInProjectFile = (targetPath: string) => {
    if (isCollabReadOnly || !findQuery) return;
    const file = files.find((f) => f.path === targetPath && !f.isBinary);
    if (!file) return;
    const res = replaceAllMatchesInText(file.content, findQuery, replaceQuery, findOptions);
    if (res.error || res.count === 0) return;
    handleUpdateFileContentByPath(file.path, res.nextText, 'push');
    onNotify(
      `Replaced ${res.count} ${res.count === 1 ? 'occurrence' : 'occurrences'} in ${file.path}.`,
    );
  };

  const handleReplaceAllInProject = () => {
    if (isCollabReadOnly || !findQuery) return;
    let totalCount = 0;
    let filesModified = 0;
    for (const file of files) {
      if (file.isBinary) continue;
      const res = replaceAllMatchesInText(file.content, findQuery, replaceQuery, findOptions);
      if (res.error) {
        onNotify(`Invalid regex: ${res.error}`);
        return;
      }
      if (res.count > 0) {
        totalCount += res.count;
        filesModified += 1;
        handleUpdateFileContentByPath(file.path, res.nextText, 'push');
      }
    }
    if (totalCount > 0) {
      onNotify(
        `Replaced ${totalCount} ${totalCount === 1 ? 'match' : 'matches'} across ${filesModified} ${
          filesModified === 1 ? 'file' : 'files'
        }.`,
      );
    }
  };

  const handleSelectProjectMatch = (filePath: string, match: TextMatch) => {
    handleOpenFile(filePath);
    if (viewMode === 'preview') {
      setViewMode(window.innerWidth >= 768 ? 'split' : 'code');
    }
    setActiveMatchIndex(match.index);
    window.setTimeout(() => {
      setFocusSearchRequest({
        path: filePath,
        line: match.line,
        start: match.start,
        end: match.end,
        focusTextarea: false,
        nonce: Date.now(),
      });
    }, 30);
  };

  const applyAccent = (hex: string) => {
    if (isCollabReadOnly) return;
    setAccentColor(hex);
    const targetCssFile =
      (activeFile && !activeFile.isBinary && /\.css$/i.test(activeFile.path)
        ? activeFile
        : files.find((f) => !f.isBinary && /\.css$/i.test(f.path))) || null;

    if (!targetCssFile) {
      const newCssPath = 'styles.css';
      const cssBody = `:root {\n  --accent: ${hex};\n}\n`;
      const createdCss: WorkspaceFile = { path: newCssPath, content: cssBody };
      lastLocalTypedAtRef.current[newCssPath] = Date.now();
      lastCloudContentRef.current[newCssPath] = cssBody;
      setFiles((prev) => [...prev, createdCss]);
      setOpenTabs((prev) => (prev.includes(newCssPath) ? prev : [...prev, newCssPath]));
      if (activeCollabId && user) {
        pendingSyncPathsRef.current.add(newCssPath);
        syncWorkspaceFileToCloud({
          workspaceId: activeCollabId,
          user,
          file: createdCss,
          existsInCloud: cloudFilePathsRef.current.has(newCssPath),
        })
          .catch(() => {})
          .finally(() => pendingSyncPathsRef.current.delete(newCssPath));
      }
      return;
    }

    const current = targetCssFile.content;
    let updated = current;
    if (!current.trim()) {
      updated = `:root {\n  --accent: ${hex};\n}\n`;
    } else if (/--accent:\s*#[0-9a-fA-F]{3,8}/.test(current)) {
      updated = current.replace(/(--accent:\s*)#[0-9a-fA-F]{3,8}/g, `$1${hex}`);
    } else if (/#1d4ed8/i.test(current)) {
      updated = current.replace(/#1d4ed8/gi, hex);
    } else {
      updated = `${current}\n/* Workspace Accent */\n:root { --accent: ${hex}; }`;
    }

    lastLocalTypedAtRef.current[targetCssFile.path] = Date.now();
    lastCloudContentRef.current[targetCssFile.path] = updated;
    setFiles((prev) =>
      prev.map((f) => (f.path === targetCssFile.path ? { ...f, content: updated } : f)),
    );
    if (activeCollabId && user) {
      pendingSyncPathsRef.current.add(targetCssFile.path);
      syncWorkspaceFileToCloud({
        workspaceId: activeCollabId,
        user,
        file: { ...targetCssFile, content: updated },
        existsInCloud: cloudFilePathsRef.current.has(targetCssFile.path),
      })
        .catch(() => {})
        .finally(() => pendingSyncPathsRef.current.delete(targetCssFile.path));
    }
  };

  const handleImportGitHub = async (repoTarget?: string) => {
    const target = (repoTarget ?? importRepoTarget).trim();
    if (!target) {
      setImportError('Enter owner/repo or pick a repository.');
      return;
    }
    setImportError(null);
    setImportingRepo(true);
    try {
      const res = await importFromGitHubRepo(target);
      const cleanTitle = res.repoName.replace(/[-_]+/g, ' ');
      const importedFiles: WorkspaceFile[] =
        res.files && res.files.length > 0
          ? res.files.map((f) => ({
              path: f.path,
              content: f.isBinary ? '' : f.content,
              isBinary: Boolean(f.isBinary),
              ...(f.mimeType ? { mimeType: f.mimeType } : {}),
              ...(f.dataUrl ? { dataUrl: f.dataUrl } : {}),
            }))
          : [
              { path: 'index.html', content: res.htmlCode },
              ...(res.cssCode.trim() ? [{ path: 'styles.css', content: res.cssCode }] : []),
              ...(res.jsCode.trim() ? [{ path: 'script.js', content: res.jsCode }] : []),
            ];

      loadWorkspaceFiles(importedFiles, cleanTitle, `GitHub · ${res.repoName}`, false);
      setImportModalOpen(false);
      onNotify(`Imported ${importedFiles.length} files from ${target}`);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Unable to import repository.');
    } finally {
      setImportingRepo(false);
    }
  };

  const openGitHubSetup = (
    preferredMode?: 'new' | 'existing',
    initialTab: GitHubWorkflowTab = 'push',
  ) => {
    if (!hasFiles && initialTab !== 'pull') {
      onNotify('Upload files, a folder, or add code before setting up GitHub.');
      return;
    }
    const prefs = loadGitHubPushPrefs();
    setGithubPrefs(prefs);
    setSyncError(null);
    setSyncResult(null);
    setGithubWorkflowTab(initialTab);
    setNewRepoName(slugify(siteTitle));

    const resolvedRepo =
      syncResult?.repoFullName ||
      selectedRepo.trim() ||
      prefs.lastRepoFullName ||
      githubRepos[0]?.fullName ||
      '';

    if (resolvedRepo) {
      setSelectedRepo(resolvedRepo);
      const matched = githubRepos.find((r) => r.fullName === resolvedRepo);
      if (syncResult?.branch) {
        setSyncBranch(syncResult.branch);
      } else if (prefs.lastRepoFullName === resolvedRepo && prefs.lastBranch) {
        setSyncBranch(prefs.lastBranch);
      } else if (matched?.defaultBranch) {
        setSyncBranch(matched.defaultBranch);
      }
      setCustomRepoInputMode(
        githubRepos.length > 0 && !githubRepos.some((r) => r.fullName === resolvedRepo),
      );
    }

    if (preferredMode) {
      setSyncMode(preferredMode);
    } else if (resolvedRepo || githubRepos.length > 0) {
      setSyncMode('existing');
    } else {
      setSyncMode('new');
    }

    setGithubSetupOpen(true);
  };

  useEffect(() => {
    if (githubSetupOpen && githubRepos.length > 0 && !selectedRepo) {
      setSelectedRepo(githubRepos[0].fullName);
      setSyncBranch(githubRepos[0].defaultBranch || 'main');
    }
  }, [githubSetupOpen, githubRepos, selectedRepo]);

  const buildGitHubPayloadFiles = () =>
    files
      .map((f) => {
        if (!f.isBinary) {
          return { path: f.path, content: f.content, encoding: 'utf-8' as const };
        }
        const commaIdx = f.dataUrl?.indexOf(',') ?? -1;
        if (f.dataUrl && commaIdx !== -1 && f.dataUrl.slice(0, commaIdx).includes(';base64')) {
          return {
            path: f.path,
            content: f.dataUrl.slice(commaIdx + 1),
            encoding: 'base64' as const,
          };
        }
        return null;
      })
      .filter(
        (f): f is { path: string; content: string; encoding: 'utf-8' | 'base64' } => f !== null,
      );

  const quickTargetRepo =
    syncResult?.repoFullName || selectedRepo.trim() || githubPrefs.lastRepoFullName;
  const quickTargetBranch = syncResult?.branch || syncBranch.trim() || githubPrefs.lastBranch || 'main';

  const handleQuickPushGitHub = async () => {
    if (!hasFiles) {
      onNotify('Upload files, a folder, or add code before pushing to GitHub.');
      return;
    }
    if (!githubStatus?.connected || !quickTargetRepo) {
      openGitHubSetup();
      return;
    }
    if (quickPushingGitHub || syncingGitHub) return;

    setQuickPushingGitHub(true);
    setSyncError(null);
    setSyncWorkflowBlocked(false);
    const summaryLine = commitMessage.trim() || `Update ${siteTitle.trim() || 'site'} from Lostatom`;
    const descBody = commitDescription.trim();
    const fullCommitMsg = descBody ? `${summaryLine}\n\n${descBody}` : summaryLine;
    try {
      const res = await syncProjectToGitHub({
        mode: 'existing',
        repoFullName: quickTargetRepo,
        branch: quickTargetBranch,
        targetDir: syncFolder.trim() || undefined,
        commitMessage: fullCommitMsg,
        enableGitHubPages,
        title: siteTitle.trim() || 'Workspace Site',
        htmlCode: derivedCode.htmlCode,
        cssCode: derivedCode.cssCode,
        jsCode: derivedCode.jsCode,
        files: buildGitHubPayloadFiles(),
      });
      setSyncResult(res);
      setLastPushedCommitMessage(summaryLine);
      setCommitMessage('');
      setCommitDescription('');
      setShowCommitDescription(false);
      const updatedPrefs = recordGitHubPushTarget({
        repoFullName: res.repoFullName,
        branch: res.branch,
        targetDir: syncFolder.trim(),
        enableGitHubPages,
      });
      setGithubPrefs(updatedPrefs);
      setSyncMode('existing');
      setSelectedRepo(res.repoFullName);
      setSyncBranch(res.branch);
      if (res.alreadyUpToDate) {
        onNotify(`${res.repoFullName} is already up to date (${res.shortSha})`);
      } else if (res.pagesUrl) {
        onNotify(`Pushed ${res.filesUpdated.length} updated file(s) to ${res.repoFullName}`);
      } else {
        onNotify(`Pushed ${res.filesUpdated.length} file(s) to ${res.repoFullName} (${res.shortSha})`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Quick push failed.';
      setSyncError(msg);
      setSyncWorkflowBlocked(err instanceof GitHubApiError && Boolean(err.workflowBlocked));
      setSyncMode('existing');
      setSelectedRepo(quickTargetRepo);
      setSyncBranch(quickTargetBranch);
      setSyncResult(null);
      setGithubSetupOpen(true);
    } finally {
      setQuickPushingGitHub(false);
    }
  };

  const handleSyncGitHub = async (
    e?: React.FormEvent,
    options?: { skipWorkflows?: boolean },
  ) => {
    e?.preventDefault();
    setSyncError(null);
    setSyncWorkflowBlocked(false);
    setSyncResult(null);
    setSyncingGitHub(true);
    const defaultSubject =
      syncMode === 'new'
        ? `Initial commit: ${siteTitle.trim() || 'Workspace Site'}`
        : `Push ${siteTitle.trim() || 'site'} from Lostatom`;
    const summaryLine = commitMessage.trim() || defaultSubject;
    const descBody = commitDescription.trim();
    const fullCommitMsg = descBody ? `${summaryLine}\n\n${descBody}` : summaryLine;
    try {
      const targetRepo =
        syncMode === 'existing'
          ? selectedRepo.trim() || githubRepos[0]?.fullName || ''
          : undefined;
      const res = await syncProjectToGitHub({
        mode: syncMode,
        repoFullName: targetRepo,
        newRepoName: syncMode === 'new' ? newRepoName.trim() : undefined,
        isPrivate: syncPrivate,
        branch: syncBranch.trim() || 'main',
        targetDir: syncFolder.trim() || undefined,
        commitMessage: fullCommitMsg,
        enableGitHubPages,
        skipWorkflows: options?.skipWorkflows,
        title: siteTitle.trim() || 'Workspace Site',
        htmlCode: derivedCode.htmlCode,
        cssCode: derivedCode.cssCode,
        jsCode: derivedCode.jsCode,
        files: buildGitHubPayloadFiles(),
      });
      setSyncResult(res);
      setLastPushedCommitMessage(summaryLine);
      setCommitMessage('');
      setCommitDescription('');
      setShowCommitDescription(false);
      const updatedPrefs = recordGitHubPushTarget({
        repoFullName: res.repoFullName,
        branch: res.branch,
        targetDir: syncFolder.trim(),
        enableGitHubPages,
      });
      setGithubPrefs(updatedPrefs);
      setSyncMode('existing');
      setSelectedRepo(res.repoFullName);
      setSyncBranch(res.branch);
      setCustomRepoInputMode(false);
      const skippedNote =
        res.skippedWorkflows && res.skippedWorkflows.length > 0
          ? ` (skipped ${res.skippedWorkflows.length} workflow file(s))`
          : '';
      onNotify(
        res.alreadyUpToDate
          ? `${res.repoFullName} is already up to date (${res.shortSha})`
          : res.pagesUrl
            ? `Pushed to ${res.repoFullName} and enabled GitHub Pages${skippedNote}`
            : `Pushed to ${res.repoFullName} (${res.shortSha})${skippedNote}`,
      );
      if (syncMode === 'new') {
        onRefreshGitHubRepos().catch(() => undefined);
      }
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'GitHub setup failed.');
      setSyncWorkflowBlocked(err instanceof GitHubApiError && Boolean(err.workflowBlocked));
    } finally {
      setSyncingGitHub(false);
    }
  };

  const handleApplyPulledGitHubFiles = (params: {
    repoFullName: string;
    branch: string;
    shortSha: string;
    nextFiles: WorkspaceFile[];
    createCheckpoint: boolean;
  }) => {
    if (isCollabReadOnly) {
      onNotify('View-only access: ask the owner for Editor permissions to pull files.');
      return;
    }

    if (params.createCheckpoint && files.length > 0) {
      const snapLabel = `Before pull (${params.repoFullName}:${params.branch})`;
      const nextSnap: WorkspaceSnapshot = {
        id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        label: snapLabel,
        siteTitle,
        createdAtMs: Date.now(),
        files: compactFilesForStorage(files, 1_200_000),
      };
      const nextList = [nextSnap, ...snapshots].slice(0, 8);
      setSnapshots(nextList);
      try {
        window.localStorage.setItem(WORKSPACE_SNAPSHOTS_KEY, JSON.stringify(nextList));
      } catch {
        // ignore storage quota limit
      }
    }

    const oldByPath = new Map(files.map((f) => [f.path, f]));
    const newByPath = new Map(params.nextFiles.map((f) => [f.path, f]));
    const changedPaths: string[] = [];
    const changedOrNewFiles: WorkspaceFile[] = [];

    const nowTs = Date.now();
    for (const nf of params.nextFiles) {
      lastLocalTypedAtRef.current[nf.path] = nowTs;
      if (!nf.isBinary) {
        lastCloudContentRef.current[nf.path] = nf.content;
      }
      const prev = oldByPath.get(nf.path);
      const isDiff =
        !prev ||
        (prev.isBinary ? prev.dataUrl !== nf.dataUrl : nf.isBinary || prev.content !== nf.content);
      if (isDiff) {
        changedPaths.push(nf.path);
        changedOrNewFiles.push(nf);
      }
    }

    const removedPaths = files
      .filter((f) => !newByPath.has(f.path))
      .map((f) => f.path);

    setFiles(params.nextFiles);
    const nextPathSet = new Set(params.nextFiles.map((f) => f.path));
    const filteredTabs = openTabs.filter((p) => nextPathSet.has(p));
    const defaultEntry =
      (activeFilePath && nextPathSet.has(activeFilePath) && activeFilePath) ||
      params.nextFiles.find((f) => /index\.html?$/i.test(f.path))?.path ||
      params.nextFiles[0]?.path ||
      null;
    setOpenTabs(
      filteredTabs.length > 0
        ? filteredTabs
        : defaultEntry
          ? [defaultEntry]
          : [],
    );
    setActiveFilePath(defaultEntry);
    if (changedPaths.length > 0) {
      setUnsavedPaths((prev) => Array.from(new Set([...prev, ...changedPaths])));
      setSessionTouchedPaths((prev) => Array.from(new Set([...prev, ...changedPaths])));
    }
    if (!sourceOrigin) setSourceOrigin(`GitHub · ${params.repoFullName}`);

    const updatedPrefs = recordGitHubPushTarget({
      repoFullName: params.repoFullName,
      branch: params.branch,
      targetDir: syncFolder.trim(),
      enableGitHubPages,
    });
    setGithubPrefs(updatedPrefs);
    setSelectedRepo(params.repoFullName);
    setSyncBranch(params.branch);

    if (activeCollabId && user) {
      if (changedOrNewFiles.length > 0) {
        batchSyncNewFilesToCloud({
          workspaceId: activeCollabId,
          user,
          files: changedOrNewFiles,
          existingCloudPaths: cloudFilePathsRef.current,
        })
          .then(() => {
            for (const f of changedOrNewFiles) cloudFilePathsRef.current.add(f.path);
          })
          .catch(() => {});
      }
      if (removedPaths.length > 0) {
        deleteWorkspaceFilesInCloud({
          workspaceId: activeCollabId,
          paths: removedPaths,
        }).catch(() => {});
        for (const p of removedPaths) cloudFilePathsRef.current.delete(p);
      }
    }

    onNotify(
      `Pulled ${params.repoFullName}:${params.branch}${
        params.shortSha ? ` (${params.shortSha})` : ''
      } — ${changedPaths.length} updated${
        removedPaths.length > 0 ? `, ${removedPaths.length} removed` : ''
      }`,
    );
  };

  const upsertWorkspaceTextFile = (
    targetPath: string,
    nextContent: string,
    options?: { openFileTab?: boolean },
  ) => {
    const cleanPath = normalizeWorkspacePath(targetPath);
    if (!cleanPath || isCollabReadOnly) return;
    const existing = files.find(
      (f) => !f.isBinary && f.path.toLowerCase() === cleanPath.toLowerCase(),
    );
    if (existing) {
      handleUpdateFileContentByPath(existing.path, nextContent, 'push');
      if (options?.openFileTab) {
        setOpenTabs((prev) => (prev.includes(existing.path) ? prev : [...prev, existing.path]));
        setActiveFilePath(existing.path);
      }
      return;
    }

    const nextFile: WorkspaceFile = {
      path: cleanPath,
      content: nextContent,
      isBinary: false,
    };
    lastLocalTypedAtRef.current[cleanPath] = Date.now();
    lastCloudContentRef.current[cleanPath] = nextContent;
    setFiles((prev) => [...prev, nextFile]);
    if (options?.openFileTab) {
      setOpenTabs((prev) => (prev.includes(cleanPath) ? prev : [...prev, cleanPath]));
      setActiveFilePath(cleanPath);
    }
    setUnsavedPaths((prev) => (prev.includes(cleanPath) ? prev : [...prev, cleanPath]));
    setSessionTouchedPaths((prev) => (prev.includes(cleanPath) ? prev : [...prev, cleanPath]));
    if (!sourceOrigin) setSourceOrigin('Custom');
    if (activeCollabId && user) {
      syncWorkspaceFileToCloud({
        workspaceId: activeCollabId,
        user,
        file: nextFile,
        existsInCloud: cloudFilePathsRef.current.has(cleanPath),
      })
        .then((ok) => {
          if (ok) cloudFilePathsRef.current.add(cleanPath);
        })
        .catch(() => {});
    }
  };

  const handleWritePackageJson = (
    nextContent: string,
    summaryMessage: string,
    options?: { openFileTab?: boolean },
  ) => {
    if (isCollabReadOnly) {
      onNotify('View-only access: ask the owner for Editor permissions to edit package.json.');
      return;
    }
    upsertWorkspaceTextFile('package.json', nextContent, {
      openFileTab: options?.openFileTab ?? false,
    });
    onNotify(summaryMessage);
  };

  const resolveModuleInsertTargetPath = (): string | null => {
    if (
      activeFilePath &&
      /\.(?:tsx?|jsx?|mts|cts|m?js|vue|html?)$/i.test(activeFilePath) &&
      !files.find((f) => f.path === activeFilePath)?.isBinary
    ) {
      return activeFilePath;
    }
    if (
      activePreviewPath &&
      /\.(?:tsx?|jsx?|mts|cts|m?js|vue|html?)$/i.test(activePreviewPath)
    ) {
      return activePreviewPath;
    }
    const candidate = files.find(
      (f) =>
        !f.isBinary &&
        !f.path.toLowerCase().startsWith('libs/') &&
        /\.(?:tsx?|jsx?|mts|cts|m?js|vue|html?)$/i.test(f.path),
    );
    return candidate?.path ?? null;
  };

  const buildQuickModuleStarterHtml = (params: {
    pkgName: string;
    importStatement: string;
    subtitle: string;
  }): string => {
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${params.pkgName} Preview</title>
  <style>
    body {
      margin: 0;
      min-height: 100vh;
      display: grid;
      place-items: center;
      font-family: system-ui, -apple-system, sans-serif;
      background: #09090b;
      color: #f4f4f5;
      padding: 24px;
    }
    .card {
      width: min(560px, 100%);
      border: 1px solid rgba(255,255,255,0.12);
      border-radius: 12px;
      padding: 20px;
      background: #111114;
    }
    code {
      display: block;
      margin-top: 12px;
      padding: 12px;
      border-radius: 8px;
      background: #18181b;
      color: #34d399;
      font-family: ui-monospace, monospace;
      font-size: 13px;
      overflow-x: auto;
    }
    .status {
      margin-top: 12px;
      font-size: 13px;
      color: #a1a1aa;
    }
  </style>
</head>
<body>
  <div class="card">
    <h1 style="margin:0;font-size:18px;">${params.pkgName} Ready</h1>
    <p style="margin:6px 0 0;font-size:13px;color:#a1a1aa;">${params.subtitle}</p>
    <code>${params.importStatement.replace(/</g, '&lt;')}</code>
    <div id="module-status" class="status">Loading module...</div>
  </div>
  <script type="module">
    ${params.importStatement}
    const statusEl = document.getElementById('module-status');
    if (statusEl) {
      statusEl.textContent = '${params.pkgName} loaded and ready in browser preview.';
      statusEl.style.color = '#34d399';
    }
  </script>
</body>
</html>
`;
  };

  const ensurePreviewVisibleForModule = () => {
    if (viewMode === 'code') {
      setViewMode(window.innerWidth >= 768 ? 'split' : 'preview');
    }
  };

  const handleInsertModuleIntoWorkspace = (params: {
    pkgName: string;
    versionRange: string;
    nextPackageJson: string | null;
  }) => {
    if (isCollabReadOnly) {
      onNotify('View-only access: ask the owner for Editor permissions.');
      return;
    }
    if (params.nextPackageJson) {
      upsertWorkspaceTextFile('package.json', params.nextPackageJson, { openFileTab: false });
    }
    const importStmt = buildModuleImportStatement(params.pkgName);
    const targetPath = resolveModuleInsertTargetPath();
    if (!targetPath) {
      const starterHtml = buildQuickModuleStarterHtml({
        pkgName: params.pkgName,
        importStatement: importStmt,
        subtitle: `Added ${params.pkgName}@${params.versionRange} and wired browser preview.`,
      });
      upsertWorkspaceTextFile('index.html', starterHtml, { openFileTab: true });
      setPreviewEntryPath('index.html');
      ensurePreviewVisibleForModule();
      onNotify(`Created index.html with ${params.pkgName} — previewing live`);
      return;
    }

    const targetFile = files.find((f) => f.path === targetPath);
    if (targetFile && !targetFile.isBinary) {
      const { nextContent, alreadyPresent } = insertModuleIntoCode({
        filePath: targetFile.path,
        content: targetFile.content,
        importStatement: importStmt,
        specifier: params.pkgName,
      });
      if (!alreadyPresent) {
        handleUpdateFileContentByPath(targetFile.path, nextContent, 'push');
      }
      setOpenTabs((prev) => (prev.includes(targetFile.path) ? prev : [...prev, targetFile.path]));
      setActiveFilePath(targetFile.path);
      ensurePreviewVisibleForModule();
      onNotify(
        alreadyPresent
          ? `${params.pkgName} (${params.versionRange}) synced — previewing ${targetFile.path}`
          : `Added ${params.pkgName} into ${targetFile.path} — previewing live`,
      );
    }
  };

  const handleSaveLocalModuleFile = (params: {
    pkgName: string;
    version: string;
    filename: string;
    code: string;
    andPreview?: boolean;
  }) => {
    if (isCollabReadOnly) {
      onNotify('View-only access: ask the owner for Editor permissions.');
      return;
    }
    const modulePath = `libs/${params.filename}`;
    upsertWorkspaceTextFile(modulePath, params.code, { openFileTab: false });
    const targetPath = resolveModuleInsertTargetPath();
    if (!targetPath) {
      const relSpec = `./${modulePath}`;
      const importStmt = buildModuleImportStatement(params.pkgName, relSpec);
      const starterHtml = buildQuickModuleStarterHtml({
        pkgName: params.pkgName,
        importStatement: importStmt,
        subtitle: `Downloaded offline module to ${modulePath} (${params.version}).`,
      });
      upsertWorkspaceTextFile('index.html', starterHtml, { openFileTab: true });
      setPreviewEntryPath('index.html');
      if (params.andPreview) ensurePreviewVisibleForModule();
      onNotify(`Downloaded ${modulePath} and created index.html preview`);
      return;
    }

    const targetFile = files.find((f) => f.path === targetPath);
    if (targetFile && !targetFile.isBinary) {
      const relSpec = buildRelativeModuleSpecifier(targetFile.path, modulePath);
      const importStmt = buildModuleImportStatement(params.pkgName, relSpec);
      const { nextContent, alreadyPresent } = insertModuleIntoCode({
        filePath: targetFile.path,
        content: targetFile.content,
        importStatement: importStmt,
        specifier: relSpec,
      });
      if (!alreadyPresent) {
        handleUpdateFileContentByPath(targetFile.path, nextContent, 'push');
      }
      setOpenTabs((prev) => (prev.includes(targetFile.path) ? prev : [...prev, targetFile.path]));
      setActiveFilePath(targetFile.path);
    }
    if (params.andPreview) ensurePreviewVisibleForModule();
    onNotify(`Saved ${modulePath} and wired import into ${targetPath}`);
  };

  const openDeployFor = (target: DeployProvider) => {
    if (!hasFiles) {
      onNotify('Upload files, a folder, or add code before deploying.');
      return;
    }
    setDeployProvider(target);
    setDeployOpen(true);
  };

  const isHostConnected = (id: DeployProvider): boolean => {
    if (!deployStatus) return false;
    if (id === 'netlify') return deployStatus.netlify.connected;
    if (id === 'vercel') return deployStatus.vercel?.connected;
    if (id === 'cloudflare') return deployStatus.cloudflare.connected;
    if (id === 'firebase') return deployStatus.firebase.connected;
    return Boolean(deployStatus.hostinger?.connected);
  };

  const openPublishModal = (tab: 'site' | 'hosting' = 'site') => {
    if (!hasFiles) {
      onNotify('Create or upload at least one file before publishing.');
      return;
    }
    const cleanTitle = siteTitle.trim() || 'Workspace Site';
    const prepared = buildPublishableSitePayload(files, cleanTitle);
    setPubTitle(cleanTitle);
    setPubSummary((prev) => {
      if (prev.trim().length >= 10) return prev;
      if (siteDescription.trim().length >= 10) return siteDescription.trim().slice(0, 320);
      if (siteDescription.trim().length > 0) {
        return `${siteDescription.trim()} — ${cleanTitle}`.slice(0, 320);
      }
      return `${cleanTitle} — built in Lostatom Workspace with ${files.length} ${
        files.length === 1 ? 'file' : 'files'
      }.`.slice(0, 320);
    });
    setPubStackLabel(prepared.stackLabel);
    setPublishError(null);
    setPublishSuccessTitle(null);
    setPublishTab(tab);
    setPublishModalOpen(true);
  };

  const handlePublishCoverSelected = async (list: FileList | null) => {
    const file = list?.[0];
    if (!file) return;
    setPublishError(null);
    setPubCoverLoading(true);
    try {
      const compressed = await compressWorkspaceCoverFile(file);
      setPubCoverImage(compressed);
    } catch (err) {
      setPublishError(err instanceof Error ? err.message : 'Unable to process front page image.');
    } finally {
      setPubCoverLoading(false);
    }
  };

  const handleDirectPublishSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasFiles) {
      setPublishError('Create or upload at least one file before publishing.');
      return;
    }
    if (!user) {
      setPublishError('Sign in with Google first to publish to the site.');
      return;
    }
    const cleanTitle = pubTitle.trim();
    const cleanSummary = pubSummary.trim();
    if (cleanTitle.length < 2 || cleanTitle.length > 100) {
      setPublishError('Project title must be between 2 and 100 characters.');
      return;
    }
    if (cleanSummary.length < 10 || cleanSummary.length > 320) {
      setPublishError('Short description must be between 10 and 320 characters.');
      return;
    }
    const numericPrice = Number(pubPriceDollars);
    if (Number.isNaN(numericPrice) || numericPrice < 0 || numericPrice > 1000) {
      setPublishError('Price must be between $0 (Free) and $1,000.');
      return;
    }
    const prepared = buildPublishableSitePayload(files, cleanTitle);
    if (!onPublishToSite) {
      setPublishModalOpen(false);
      onSaveToCatalog({
        title: cleanTitle,
        htmlCode: prepared.htmlCode,
        cssCode: prepared.cssCode,
        jsCode: prepared.jsCode,
      });
      return;
    }

    setPublishError(null);
    setPublishingToSite(true);
    try {
      await onPublishToSite({
        title: cleanTitle,
        summary: cleanSummary,
        category: pubCategory,
        priceCents: Math.round(numericPrice * 100),
        stackLabel: (pubStackLabel.trim() || prepared.stackLabel).slice(0, 40),
        licenseType: pubLicense,
        coverImage: pubCoverImage,
        htmlCode: prepared.htmlCode,
        cssCode: prepared.cssCode,
        jsCode: prepared.jsCode,
      });
      setSiteTitle(cleanTitle);
      setUnsavedPaths([]);
      setPublishSuccessTitle(cleanTitle);
    } catch (err) {
      setPublishError(err instanceof Error ? err.message : 'Unable to publish project.');
    } finally {
      setPublishingToSite(false);
    }
  };

  const viewportWidthClass =
    viewport === 'desktop'
      ? 'w-full'
      : viewport === 'tablet'
        ? 'w-[768px] max-w-full'
        : 'w-[375px] max-w-full';

  const renderTreeNodes = (nodes: FileTreeNode[], depth = 0): React.ReactNode =>
    nodes.map((node) => {
      if (node.type === 'dir') {
        const isCollapsed =
          Boolean(collapsedDirs[node.path]) &&
          !explorerFilter.trim() &&
          effectiveExplorerScope === 'all';
        const isDropHover = dropTargetDir === node.path;
        const folderFileCount = countTreeFiles(node.children);

        if (renamingFolderPath === node.path) {
          return (
            <form
              key={`rename-dir-${node.path}`}
              onSubmit={handleConfirmRenameFolder}
              className="pl-1.5 pr-1 py-0.5 flex items-center gap-1"
            >
              <FolderSolidIcon open className="w-4 h-4 shrink-0" />
              <input
                type="text"
                autoFocus
                value={folderRenameValue}
                onChange={(e) => setFolderRenameValue(e.target.value)}
                onBlur={() => setRenamingFolderPath(null)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setRenamingFolderPath(null);
                }}
                aria-label="Rename folder"
                className="flex-1 min-w-0 px-1.5 py-0.5 text-xs font-mono bg-white dark:bg-zinc-900 border border-blue-600 rounded text-zinc-900 dark:text-zinc-100 focus:outline-none"
              />
            </form>
          );
        }

        return (
          <div key={`dir-${node.path}`}>
            <div
              draggable={!isCollabReadOnly}
              onDragStart={(e) => {
                if (isCollabReadOnly) return;
                e.stopPropagation();
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', node.path);
                setDraggedTreeItem({ type: 'dir', path: node.path });
              }}
              onDragEnd={() => {
                setDraggedTreeItem(null);
                setDropTargetDir(null);
              }}
              onDragOver={(e) => {
                if (!draggedTreeItem || draggedTreeItem.path === node.path) return;
                e.preventDefault();
                e.stopPropagation();
                if (dropTargetDir !== node.path) setDropTargetDir(node.path);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node) && dropTargetDir === node.path) {
                  setDropTargetDir(null);
                }
              }}
              onDrop={(e) => {
                if (!draggedTreeItem) return;
                e.preventDefault();
                e.stopPropagation();
                handleDropIntoDirectory(node.path);
              }}
              className={`group/dir flex items-center justify-between rounded-md pr-1 transition-colors ${
                isDropHover
                  ? 'bg-blue-50 dark:bg-blue-950/60 ring-1 ring-blue-500'
                  : 'hover:bg-zinc-200/50 dark:hover:bg-zinc-900'
              }`}
            >
              <button
                type="button"
                title={node.path}
                onClick={() =>
                  setCollapsedDirs((prev) => ({ ...prev, [node.path]: !prev[node.path] }))
                }
                className="flex-1 min-w-0 pl-1.5 py-1 text-left text-xs flex items-center gap-1.5 text-zinc-700 dark:text-zinc-300 cursor-pointer"
              >
                {isCollapsed ? (
                  <ChevronRight className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                )}
                <FolderSolidIcon open={!isCollapsed} className="w-4 h-4 shrink-0" />
                <span className="truncate font-medium">{node.name}</span>
                {isCollapsed && folderFileCount > 0 && (
                  <span className="text-[10px] font-mono tabular-nums text-zinc-400 dark:text-zinc-500 shrink-0">
                    {folderFileCount}
                  </span>
                )}
              </button>
              <div className="flex sm:hidden sm:group-hover/dir:flex sm:group-focus-within/dir:flex items-center gap-0.5 shrink-0">
                {!isCollabReadOnly && (
                  <>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setCollapsedDirs((prev) => ({ ...prev, [node.path]: false }));
                        setCreatingFolder(false);
                        setCreatingFile(true);
                        setNewFilename(`${node.path}/`);
                      }}
                      title={`New file inside ${node.path}`}
                      aria-label={`New file inside ${node.name}`}
                      className="p-0.5 rounded text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-300/60 dark:hover:bg-zinc-800 cursor-pointer shrink-0"
                    >
                      <FilePlus className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setCollapsedDirs((prev) => ({ ...prev, [node.path]: false }));
                        setCreatingFile(false);
                        setCreatingFolder(true);
                        setNewFolderName(`${node.path}/`);
                      }}
                      title={`New subfolder inside ${node.path}`}
                      aria-label={`New subfolder inside ${node.name}`}
                      className="p-0.5 rounded text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-300/60 dark:hover:bg-zinc-800 cursor-pointer shrink-0"
                    >
                      <FolderPlus className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setCollapsedDirs((prev) => ({ ...prev, [node.path]: false }));
                        setAddFilesTargetDir(node.path);
                        addFilesInputRef.current?.click();
                      }}
                      title={`Add files into ${node.path}`}
                      aria-label={`Add files into ${node.name}`}
                      className="p-0.5 rounded text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-300/60 dark:hover:bg-zinc-800 cursor-pointer shrink-0"
                    >
                      <Upload className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => handleStartRenameFolder(node.path, e)}
                      title={`Rename folder ${node.name}`}
                      aria-label={`Rename folder ${node.name}`}
                      className="p-0.5 rounded text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-300/60 dark:hover:bg-zinc-800 cursor-pointer shrink-0"
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={async (e) => {
                    e.stopPropagation();
                    const count = await downloadFolderAsZip({
                      folderPath: node.path,
                      files,
                      folders: customFolders,
                    });
                    onNotify(`Exported ${node.name}.zip (${count} ${count === 1 ? 'file' : 'files'})`);
                  }}
                  title={`Export folder ${node.name} as .zip`}
                  aria-label={`Export folder ${node.name} as zip`}
                  className="p-0.5 rounded text-zinc-400 hover:text-blue-700 dark:hover:text-blue-400 hover:bg-zinc-300/60 dark:hover:bg-zinc-800 cursor-pointer shrink-0"
                >
                  <FolderArchive className="w-3 h-3" />
                </button>
                {!isCollabReadOnly && (
                  <button
                    type="button"
                    onClick={(e) => handleDeleteFolder(node.path, e)}
                    title={`Delete folder ${node.name}`}
                    aria-label={`Delete folder ${node.name}`}
                    className="p-0.5 rounded text-zinc-400 hover:text-red-600 hover:bg-red-100 dark:hover:bg-red-950/60 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>
            {!isCollapsed && (
              <div
                style={{ marginLeft: `${depth < 5 ? 10 : 4}px` }}
                className="border-l border-zinc-200/70 dark:border-zinc-800/70 pl-0.5"
              >
                {renderTreeNodes(node.children, depth + 1)}
              </div>
            )}
          </div>
        );
      }

      const isActive = activeFilePath === node.path && viewMode !== 'preview';
      const isUnsaved = unsavedPaths.includes(node.path);
      const isImageThumbnail = Boolean(
        node.file?.isBinary &&
          node.file.dataUrl &&
          (node.file.mimeType?.startsWith('image/') ||
            ASSET_IMAGE_EXT_REGEX.test(node.name)),
      );
      if (renamingPath === node.path) {
        return (
          <form
            key={`rename-${node.path}`}
            onSubmit={handleConfirmRename}
            className={`${depth > 0 ? 'pl-2.5' : 'pl-2'} pr-1 py-0.5 flex items-center gap-1`}
          >
            <input
              type="text"
              autoFocus
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              onBlur={() => setRenamingPath(null)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setRenamingPath(null);
              }}
              aria-label="Rename file"
              className="flex-1 min-w-0 px-1.5 py-0.5 text-xs font-mono bg-white dark:bg-zinc-900 border border-blue-600 rounded text-zinc-900 dark:text-zinc-100 focus:outline-none"
            />
          </form>
        );
      }

      return (
        <div
          key={`file-${node.path}`}
          title={node.path}
          draggable={!isCollabReadOnly}
          onDragStart={(e) => {
            if (isCollabReadOnly) return;
            e.stopPropagation();
            e.dataTransfer.effectAllowed = 'move';
            e.dataTransfer.setData('text/plain', node.path);
            setDraggedTreeItem({ type: 'file', path: node.path });
          }}
          onDragEnd={() => {
            setDraggedTreeItem(null);
            setDropTargetDir(null);
          }}
          onClick={() => handleOpenFile(node.path)}
          onDoubleClick={(e) => {
            if (!isCollabReadOnly) {
              handleStartRename(node.path, e);
            }
          }}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              handleOpenFile(node.path);
            }
          }}
          className={`group w-full ${depth > 0 ? 'pl-2.5' : 'pl-2'} pr-1.5 py-1.5 text-left text-xs font-mono rounded-md flex items-center justify-between gap-1.5 transition-colors cursor-pointer ${
            isActive
              ? 'bg-zinc-200/75 dark:bg-zinc-800/90 text-zinc-950 dark:text-zinc-50 font-medium'
              : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/40 dark:hover:bg-zinc-900 hover:text-zinc-900 dark:hover:text-zinc-200'
          }`}
        >
          <span className="flex items-center gap-2 min-w-0">
            {isImageThumbnail && node.file?.dataUrl ? (
              <img
                src={node.file.dataUrl}
                alt=""
                className="w-4 h-4 rounded-xs object-cover border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 shrink-0"
              />
            ) : (
              <LanguageFileIcon language={node.name} className="w-4 h-4 shrink-0" />
            )}
            <span className="truncate">{node.name}</span>
            {isUnsaved && (
              <span
                title="Unsaved changes"
                aria-label="Unsaved changes"
                className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0"
              />
            )}
            {otherOnlinePresence
              .filter((p) => p.activeFilePath === node.path)
              .slice(0, 2)
              .map((p) => (
                <span
                  key={`tree-presence-${p.userId}`}
                  title={`${p.displayName} is ${p.isEditing ? 'editing' : 'viewing'} ${node.name}`}
                  style={{ backgroundColor: p.color }}
                  className="w-2 h-2 rounded-full shrink-0 ring-1 ring-white dark:ring-zinc-950"
                />
              ))}
          </span>
          <span className="flex items-center gap-1 shrink-0">
            {(() => {
              const fileDiff = summarizeFileLiveDiff(liveDiffsByPath[node.path]);
              if (fileDiff.totalLinesHighlighted === 0 && fileDiff.deletedLineCount === 0) {
                return null;
              }
              const primaryColor = fileDiff.authors[0]?.color || '#2563eb';
              const authorList = fileDiff.authors.map((a) => a.name).join(', ');
              return (
                <span
                  title={`Live changes by ${authorList || 'collaborator'}: +${fileDiff.addedCount} ~${fileDiff.modifiedCount} -${fileDiff.deletedLineCount}`}
                  className="inline-flex items-center gap-1 font-mono text-[10px] tabular-nums shrink-0 group-hover:hidden"
                >
                  <span
                    className="w-1.5 h-1.5 rounded-xs shrink-0"
                    style={{ backgroundColor: primaryColor }}
                  />
                  {fileDiff.addedCount > 0 && (
                    <span className="text-emerald-600 dark:text-emerald-400">
                      +{fileDiff.addedCount}
                    </span>
                  )}
                  {fileDiff.modifiedCount > 0 && (
                    <span className="text-amber-600 dark:text-amber-400">
                      ~{fileDiff.modifiedCount}
                    </span>
                  )}
                  {fileDiff.deletedLineCount > 0 && (
                    <span className="text-rose-600 dark:text-rose-400">
                      -{fileDiff.deletedLineCount}
                    </span>
                  )}
                </span>
              );
            })()}
            <span className="flex sm:hidden sm:group-hover:flex sm:group-focus-within:flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={async (e) => {
                  e.stopPropagation();
                  if (!node.file) return;
                  await downloadSingleFileAsZip(node.file);
                  onNotify(`Exported ${node.name}.zip`);
                }}
                aria-label={`Export ${node.name} as zip`}
                title="Export file as .zip"
                className="p-0.5 rounded hover:bg-zinc-300/70 dark:hover:bg-zinc-700 text-zinc-500 hover:text-blue-700 dark:hover:text-blue-400 transition-colors cursor-pointer"
              >
                <FolderArchive className="w-3 h-3" />
              </button>
              {!isCollabReadOnly && (
                <>
                  <button
                    type="button"
                    onClick={(e) => handleStartRename(node.path, e)}
                    aria-label={`Rename ${node.name}`}
                    title="Rename file"
                    className="p-0.5 rounded hover:bg-zinc-300/70 dark:hover:bg-zinc-700 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors cursor-pointer"
                  >
                    <Pencil className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => handleDeleteFile(node.path, e)}
                    aria-label={`Delete ${node.name}`}
                    title="Delete file"
                    className="p-0.5 rounded hover:bg-red-100 dark:hover:bg-red-950/60 text-zinc-500 hover:text-red-600 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </>
              )}
            </span>
          </span>
        </div>
      );
    });

  return (
    <section
      onContextMenu={(e) => {
        const target = e.target as HTMLElement | null;
        if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
        e.preventDefault();
        const menuW = 208;
        const menuH = 228;
        const x = Math.max(8, Math.min(e.clientX, window.innerWidth - menuW - 8));
        const y = Math.max(8, Math.min(e.clientY, window.innerHeight - menuH - 8));
        const selectedText = window.getSelection()?.toString() || '';
        setPersonaliseSubmenuOpen(false);
        setCodeContextMenu({
          x,
          y,
          mode: 'workspace',
          selectionStart: 0,
          selectionEnd: 0,
          selectedText,
          editorTextarea: null,
        });
      }}
      onDragOver={(e) => {
        if (draggedTreeItem || !Array.from(e.dataTransfer.types).includes('Files')) return;
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
          setIsDragging(false);
        }
      }}
      onDrop={(e) => {
        if (draggedTreeItem) {
          setDraggedTreeItem(null);
          setDropTargetDir(null);
          return;
        }
        handleDrop(e);
      }}
      className={`relative w-full flex flex-col min-h-screen lg:h-dvh lg:overflow-hidden ${
        isBlackSurface ? 'bg-white dark:bg-black' : 'bg-white dark:bg-zinc-950'
      }`}
    >
      {/* Drag Overlay */}
      {isDragging && (
        <div className="fixed inset-0 z-50 bg-zinc-950/70 backdrop-blur-xs flex items-center justify-center p-6 pointer-events-none">
          <div className="max-w-md w-full p-8 bg-white dark:bg-zinc-900 border-2 border-dashed border-blue-600 rounded-xl text-center space-y-2 shadow-xl">
            <Upload className="w-7 h-7 text-blue-600 mx-auto" />
            <h3 className="text-sm font-semibold text-zinc-950 dark:text-zinc-100">
              Drop files or .zip archive
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Loads your original files and folder layout directly into Workspace.
            </p>
          </div>
        </div>
      )}

      {/* Hidden File & Folder Inputs */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        onChange={(e) => {
          if (e.target.files) processUploadedFiles(e.target.files, true);
          e.target.value = '';
        }}
        className="hidden"
      />
      <input
        ref={addFilesInputRef}
        type="file"
        multiple
        onChange={(e) => {
          if (e.target.files) processUploadedFiles(e.target.files, true, addFilesTargetDir);
          setAddFilesTargetDir('');
          e.target.value = '';
        }}
        className="hidden"
      />
      <input
        ref={addFolderInputRef}
        type="file"
        multiple
        {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
        onChange={(e) => {
          if (e.target.files) processUploadedFiles(e.target.files, true, addFilesTargetDir);
          setAddFilesTargetDir('');
          e.target.value = '';
        }}
        className="hidden"
      />
      <input
        ref={folderInputRef}
        type="file"
        multiple
        {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
        onChange={(e) => {
          if (e.target.files) processUploadedFiles(e.target.files, false);
          e.target.value = '';
        }}
        className="hidden"
      />
      <input
        ref={zipInputRef}
        type="file"
        accept=".zip,application/zip"
        onChange={(e) => {
          if (e.target.files) processUploadedFiles(e.target.files, false);
          e.target.value = '';
        }}
        className="hidden"
      />
      <input
        ref={newProjFilesInputRef}
        type="file"
        multiple
        onChange={(e) => {
          handleUploadFromNewProjectModal(e.target.files);
          e.target.value = '';
        }}
        className="hidden"
      />
      <input
        ref={newProjFolderInputRef}
        type="file"
        multiple
        {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
        onChange={(e) => {
          handleUploadFromNewProjectModal(e.target.files);
          e.target.value = '';
        }}
        className="hidden"
      />
      <input
        ref={newProjZipInputRef}
        type="file"
        accept=".zip,application/zip"
        onChange={(e) => {
          handleUploadFromNewProjectModal(e.target.files);
          e.target.value = '';
        }}
        className="hidden"
      />

      {/* Studio Top Bar */}
      <div
        className={`relative z-40 h-12 px-2.5 sm:px-4 border-b backdrop-blur-xs flex items-center justify-between gap-2 shrink-0 ${
          isBlackSurface
            ? 'border-zinc-200/80 dark:border-white/[0.08] bg-white/95 dark:bg-black/95'
            : 'border-zinc-200/80 dark:border-zinc-800/80 bg-white/95 dark:bg-[#09090B]/95'
        }`}
      >
        <div className="flex items-center gap-1 sm:gap-1.5 min-w-0 shrink">
          {onBackToProjects && (
            <button
              type="button"
              onClick={() => guardUnsavedAction({ kind: 'back_to_projects' })}
              title="Back to Home"
              aria-label="Back to Home"
              className={`inline-flex items-center justify-center gap-1.5 h-8 w-8 min-[1640px]:w-auto min-[1640px]:px-2.5 text-xs font-medium border rounded-lg transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98] ${toolbarBoxClass}`}
            >
              <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden min-[1640px]:inline">Home</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setSidebarOpen((v) => !v)}
            title={sidebarOpen ? 'Hide file explorer' : 'Show file explorer'}
            aria-label={sidebarOpen ? 'Hide file explorer' : 'Show file explorer'}
            className={`hidden lg:inline-flex items-center justify-center w-8 h-8 border rounded-lg transition-all duration-150 shrink-0 cursor-pointer active:scale-[0.98] ${toolbarBoxClass}`}
          >
            {sidebarOpen ? (
              <PanelLeftClose className="w-3.5 h-3.5" />
            ) : (
              <PanelLeft className="w-3.5 h-3.5" />
            )}
          </button>

          {/* Unified Project Title & Actions Menu */}
          <div ref={projectMenuRef} className="relative min-w-0 shrink">
            <div className="flex items-center gap-1.5 min-w-0 overflow-hidden">
              {renamingProjectTitle ? (
                <input
                  type="text"
                  autoFocus
                  value={projectRenameDraft}
                  onFocus={(e) => e.currentTarget.select()}
                  onChange={(e) => setProjectRenameDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      const trimmed = projectRenameDraft.trim() || 'Untitled Site';
                      setSiteTitle(trimmed);
                      setRenamingProjectTitle(false);
                      if (activeCollabId && user && isCollabOwner) {
                        syncWorkspaceMetadataToCloud({
                          workspaceId: activeCollabId,
                          user,
                          isOwner: true,
                          title: trimmed,
                        }).catch(() => {});
                      }
                    } else if (e.key === 'Escape') {
                      e.preventDefault();
                      setRenamingProjectTitle(false);
                    }
                  }}
                  onBlur={() => {
                    const trimmed = projectRenameDraft.trim() || 'Untitled Site';
                    setSiteTitle(trimmed);
                    setRenamingProjectTitle(false);
                    if (activeCollabId && user && isCollabOwner) {
                      syncWorkspaceMetadataToCloud({
                        workspaceId: activeCollabId,
                        user,
                        isOwner: true,
                        title: trimmed,
                      }).catch(() => {});
                    }
                  }}
                  placeholder="Untitled Site"
                  aria-label="Rename project"
                  style={{
                    width: `${Math.max(10, Math.min(24, (projectRenameDraft || 'Untitled Site').length + 2))}ch`,
                  }}
                  className="px-2.5 h-8 min-w-[80px] max-w-[180px] xl:max-w-[220px] shrink text-sm font-semibold tracking-tight bg-zinc-100 dark:bg-white/[0.07] border border-zinc-300 dark:border-white/25 rounded-lg text-zinc-950 dark:text-zinc-100 focus:outline-none"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setConfirmDeleteActive(false);
                    setProjectMenuOpen((v) => !v);
                  }}
                  onDoubleClick={() => {
                    if (activeCollabId && !isCollabOwner) return;
                    setProjectMenuOpen(false);
                    setProjectRenameDraft(siteTitle);
                    setRenamingProjectTitle(true);
                  }}
                  title="Project menu (double-click to rename)"
                  aria-label="Project options"
                  className={`inline-flex items-center gap-1 sm:gap-1.5 h-8 px-2 sm:px-2.5 border rounded-lg text-xs font-semibold tracking-tight transition-all duration-150 min-w-0 shrink cursor-pointer whitespace-nowrap select-none ${
                    projectMenuOpen ? toolbarActiveBoxClass : toolbarBoxClass
                  }`}
                >
                  <span className="max-w-[68px] sm:max-w-[112px] lg:max-w-[136px] xl:max-w-[176px] 2xl:max-w-[200px] truncate">
                    {siteTitle || 'Untitled Site'}
                  </span>
                  <ChevronDown className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                </button>
              )}

              {activeCollabId && (
                <button
                  type="button"
                  onClick={() => {
                    setCollabModalTab('share');
                    setCollabModalOpen(true);
                  }}
                  title={isCollabReadOnly ? 'View-only shared room' : 'Live shared workspace'}
                  className="hidden xl:inline-flex items-center gap-1.5 h-6 px-2 text-[11px] font-medium text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 rounded-md cursor-pointer shrink-0 whitespace-nowrap"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  <span>{isCollabReadOnly ? 'View only' : 'Live'}</span>
                </button>
              )}
            </div>

            {projectMenuOpen && (
              <div className="animate-ui-pop absolute left-0 top-full mt-1.5 w-64 max-w-[calc(100vw-1.5rem)] max-h-[calc(100vh-4rem)] overflow-y-auto bg-white dark:bg-[#111216] border border-zinc-200/90 dark:border-zinc-800/90 rounded-xl shadow-2xl p-1.5 z-50">
                <button
                  type="button"
                  onClick={() => openNewProjectModal('fresh')}
                  className="w-full px-2.5 py-1.5 rounded-lg text-left text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] flex items-center gap-2.5 cursor-pointer transition-colors"
                >
                  <Plus className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                  <span>New Project</span>
                </button>
                <button
                  type="button"
                  onClick={handleSaveProject}
                  className="w-full px-2.5 py-1.5 rounded-lg text-left text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] flex items-center justify-between gap-2 cursor-pointer transition-colors"
                >
                  <span className="flex items-center gap-2.5">
                    <Save className="w-3.5 h-3.5 text-zinc-400 shrink-0" strokeWidth={1.75} />
                    <span>{activeCollabId ? 'Sync Room' : 'Save Project'}</span>
                  </span>
                  <span className="text-[10px] font-mono text-zinc-400 dark:text-zinc-500">⌘S</span>
                </button>
                <button
                  type="button"
                  disabled={Boolean(activeCollabId && !isCollabOwner)}
                  onClick={() => {
                    setProjectMenuOpen(false);
                    setProjectRenameDraft(siteTitle);
                    setRenamingProjectTitle(true);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg text-left text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] flex items-center gap-2.5 cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Pencil className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                  <span>Rename Project</span>
                </button>
                <button
                  type="button"
                  disabled={!hasTreeEntries && siteTitle.trim() === 'Untitled Site' && !activeProjectId}
                  onClick={() => guardUnsavedAction({ kind: 'close_project' })}
                  className="w-full px-2.5 py-1.5 rounded-lg text-left text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] flex items-center gap-2.5 cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <X className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                  <span>Close Project</span>
                </button>

                <div className="my-1.5 border-t border-zinc-200/70 dark:border-zinc-800/80" />

                <button
                  type="button"
                  onClick={() => {
                    const hasLocalProject =
                      hasTreeEntries || Boolean(activeProjectId) || sourceOrigin === 'New Project';
                    setProjectMenuOpen(false);
                    setCollabModalTab(activeCollabId || hasLocalProject ? 'share' : 'join');
                    setCollabModalOpen(true);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg text-left text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] flex items-center justify-between gap-2 cursor-pointer transition-colors"
                >
                  <span className="flex items-center gap-2.5">
                    {activeCollabId ? (
                      <Users className="w-3.5 h-3.5 text-zinc-400 shrink-0" strokeWidth={1.75} />
                    ) : (
                      <UserPlus className="w-3.5 h-3.5 text-zinc-400 shrink-0" strokeWidth={1.75} />
                    )}
                    <span>{activeCollabId ? 'Collaborators' : 'Collaboration'}</span>
                  </span>
                  {collabRefs.length > 0 && (
                    <span className="text-[10px] font-mono text-zinc-400 dark:text-zinc-500">
                      {collabRefs.length}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setProjectMenuOpen(false);
                    setSnapshotsOpen(true);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg text-left text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] flex items-center justify-between gap-2 cursor-pointer transition-colors"
                >
                  <span className="flex items-center gap-2.5">
                    <History className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                    <span>Checkpoints</span>
                  </span>
                  {snapshots.length > 0 && (
                    <span className="text-[10px] font-mono text-zinc-400 dark:text-zinc-500">
                      {snapshots.length}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => guardUnsavedAction({ kind: 'open_import_github' })}
                  className="w-full px-2.5 py-1.5 rounded-lg text-left text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] flex items-center gap-2.5 cursor-pointer transition-colors"
                >
                  <GitHubLogo className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                  <span>Import from GitHub</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setProjectMenuOpen(false);
                    openGitHubSetup();
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg text-left text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] flex items-center justify-between gap-2 cursor-pointer transition-colors"
                >
                  <span className="flex items-center gap-2.5">
                    <GitHubLogo className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                    <span>Push to GitHub</span>
                  </span>
                  {syncResult && (
                    <span className="text-[10px] font-mono text-zinc-400 dark:text-zinc-500">
                      {syncResult.shortSha}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setProjectMenuOpen(false);
                    openGitHubSetup('existing', 'pull');
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg text-left text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] flex items-center gap-2.5 cursor-pointer transition-colors"
                >
                  <GitBranch className="w-3.5 h-3.5 text-zinc-400 shrink-0" strokeWidth={1.75} />
                  <span>Branches, Pull &amp; Diff...</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setProjectMenuOpen(false);
                    setNpmInitialCategory('all');
                    setNpmInitialQuery('');
                    setNpmModalOpen(true);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg text-left text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] flex items-center gap-2.5 cursor-pointer transition-colors"
                >
                  <Package className="w-3.5 h-3.5 text-zinc-400 shrink-0" strokeWidth={1.75} />
                  <span>NPM Packages...</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setProjectMenuOpen(false);
                    setCommandTerminalOpen(true);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg text-left text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] flex items-center justify-between gap-2 cursor-pointer transition-colors"
                >
                  <span className="flex items-center gap-2.5">
                    <SquareTerminal className="w-3.5 h-3.5 text-zinc-400 shrink-0" strokeWidth={1.75} />
                    <span>Command Terminal...</span>
                  </span>
                  <span className="text-[10px] font-mono text-zinc-400 dark:text-zinc-500">
                    ⌘K
                  </span>
                </button>

                {collabRefs.length > 0 && (
                  <>
                    <div className="my-1.5 border-t border-zinc-200/70 dark:border-zinc-800/80" />
                    <div className="px-2.5 py-1 text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
                      Shared Rooms
                    </div>
                    <div className="max-h-32 overflow-y-auto space-y-0.5">
                      {collabRefs.map((ref) => {
                        const isActiveRoom = ref.workspaceId === activeCollabId;
                        return (
                          <button
                            key={ref.workspaceId}
                            type="button"
                            onClick={() => {
                              setProjectMenuOpen(false);
                              handleJoinCollabRoom(ref.workspaceId, null).catch(() => {});
                            }}
                            title={`${ref.title} · ${ref.role} (${ref.ownerName})`}
                            className={`w-full px-2.5 py-1.5 rounded-lg text-left text-xs hover:bg-zinc-100 dark:hover:bg-white/[0.06] flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                              isActiveRoom
                                ? 'bg-zinc-100 dark:bg-white/[0.08] text-zinc-950 dark:text-white font-medium'
                                : 'text-zinc-700 dark:text-zinc-300'
                            }`}
                          >
                            <span className="truncate">{ref.title || 'Untitled Site'}</span>
                            <span className="text-[10px] text-zinc-400 dark:text-zinc-500 shrink-0">
                              {isActiveRoom ? 'Live' : ref.role}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </>
                )}

                {mergedSavedProjects.length > 0 && (
                  <>
                    <div className="my-1.5 border-t border-zinc-200/70 dark:border-zinc-800/80" />
                    <div className="px-2.5 py-1 text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
                      Saved Projects
                    </div>
                    <div className="max-h-40 overflow-y-auto space-y-0.5">
                      {mergedSavedProjects.map((proj) => {
                        const isActiveProj = proj.id === activeProjectId && !activeCollabId;
                        const isLoadingThis = loadingCloudProjectId === proj.id;
                        return (
                          <div
                            key={proj.id}
                            className={`group px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-2 text-xs hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors ${
                              isActiveProj
                                ? 'bg-zinc-100 dark:bg-white/[0.08] text-zinc-950 dark:text-white font-medium'
                                : 'text-zinc-700 dark:text-zinc-300'
                            }`}
                          >
                            <button
                              type="button"
                              disabled={isLoadingThis}
                              onClick={() =>
                                guardUnsavedAction({ kind: 'open_saved', project: proj })
                              }
                              className="flex-1 min-w-0 flex items-center justify-between gap-2 text-left cursor-pointer disabled:opacity-60"
                            >
                              <span className="truncate">{proj.siteTitle || 'Untitled Site'}</span>
                              <span className="text-[10px] font-mono text-zinc-400 dark:text-zinc-500 shrink-0">
                                {isLoadingThis
                                  ? 'Loading...'
                                  : isActiveProj
                                    ? 'Active'
                                    : `${proj.fileCount}`}
                              </span>
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeleteProject(proj.id);
                              }}
                              title={`Delete ${proj.siteTitle}`}
                              aria-label={`Delete ${proj.siteTitle}`}
                              className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 p-1 text-zinc-400 hover:text-zinc-900 dark:hover:text-white rounded hover:bg-zinc-200/70 dark:hover:bg-white/10 cursor-pointer shrink-0 transition-opacity"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}

                <div className="my-1.5 border-t border-zinc-200/70 dark:border-zinc-800/80" />
                {!confirmDeleteActive ? (
                  <button
                    type="button"
                    disabled={!hasTreeEntries && !activeProjectId && siteTitle.trim() === 'Untitled Site'}
                    onClick={() => setConfirmDeleteActive(true)}
                    className="w-full px-2.5 py-1.5 rounded-lg text-left text-xs font-medium text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.06] flex items-center gap-2.5 cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <Trash2 className="w-3.5 h-3.5 shrink-0" />
                    <span>Delete Project</span>
                  </button>
                ) : (
                  <div className="px-2.5 py-1.5 rounded-lg bg-zinc-100 dark:bg-white/[0.06] flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-zinc-800 dark:text-zinc-200 truncate">
                      Delete project?
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteActive(false)}
                        className="px-2 py-0.5 text-[11px] text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white rounded cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteProject()}
                        className="px-2 py-0.5 text-[11px] font-medium text-white bg-zinc-900 hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 rounded cursor-pointer"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Centered View Mode Switcher */}
        <div className="flex items-center h-8 p-0.5 bg-zinc-100/90 dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 rounded-lg shrink-0">
          <button
            type="button"
            onClick={() => setViewMode('preview')}
            title="Preview"
            className={`inline-flex items-center gap-1.5 h-7 px-2 sm:px-3 text-xs font-medium rounded-[6px] transition-all duration-150 whitespace-nowrap cursor-pointer ${
              viewMode === 'preview'
                ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-50 shadow-2xs'
                : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100'
            }`}
          >
            <Eye className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">Preview</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('code')}
            title="Code"
            className={`inline-flex items-center gap-1.5 h-7 px-2 sm:px-3 text-xs font-medium rounded-[6px] transition-all duration-150 whitespace-nowrap cursor-pointer ${
              viewMode === 'code'
                ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-50 shadow-2xs'
                : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100'
            }`}
          >
            <Code2 className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">Code</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('split')}
            title="Split view"
            className={`hidden lg:inline-flex items-center gap-1.5 h-7 px-2.5 xl:px-3 text-xs font-medium rounded-[6px] transition-all duration-150 whitespace-nowrap cursor-pointer ${
              viewMode === 'split'
                ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-50 shadow-2xs'
                : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100'
            }`}
          >
            <Columns2 className="w-3.5 h-3.5 shrink-0" />
            <span>Split</span>
          </button>
        </div>

        {/* Right Primary Actions */}
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          {otherOnlinePresence.length > 0 && (
            <div className="hidden min-[1640px]:flex items-center -space-x-1.5 mr-0.5">
              {otherOnlinePresence.slice(0, 2).map((p) => (
                <button
                  key={`top-presence-${p.userId}`}
                  type="button"
                  onClick={() => {
                    setCollabModalTab('share');
                    setCollabModalOpen(true);
                  }}
                  title={`${p.displayName} (${p.activeFilePath || 'online'})`}
                  style={{ backgroundColor: p.color }}
                  className="w-6 h-6 rounded-full text-white text-[10px] font-semibold flex items-center justify-center ring-2 ring-white dark:ring-zinc-950 cursor-pointer"
                >
                  {p.displayName.charAt(0).toUpperCase()}
                </button>
              ))}
            </div>
          )}

          {activeCollabId && liveDiffTotals.filesChanged > 0 && (
            <button
              type="button"
              onClick={() => {
                setCollabModalTab('changes');
                setCollabModalOpen(true);
              }}
              title="Review live changes made by collaborators"
              className="inline-flex items-center justify-center gap-1.5 h-8 px-2 2xl:px-2.5 text-xs font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-950/70 border border-emerald-200/80 dark:border-emerald-900/70 rounded-lg transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98]"
            >
              <FileDiff className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden 2xl:inline">Changes</span>
              <span className="font-mono text-[11px] font-semibold tabular-nums">
                {liveDiffTotals.filesChanged}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setCollabModalTab('share');
              setCollabModalOpen(true);
            }}
            title={
              activeCollabId
                ? 'Collaboration Code, Requests & Team Access'
                : 'Live Collaboration Room'
            }
            className={`group ${
              activeCollabId || pendingJoinRequestsCount > 0 || pendingOutgoingRequest?.status === 'pending'
                ? 'inline-flex'
                : 'hidden sm:inline-flex'
            } items-center justify-center gap-1.5 h-8 px-2 xl:px-2.5 text-xs font-medium border rounded-lg transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98] ${
              pendingJoinRequestsCount > 0
                ? 'text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/60 border-amber-200 dark:border-amber-800 hover:bg-amber-100 dark:hover:bg-amber-900/60'
                : activeCollabId
                  ? 'text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/50 border-blue-200/80 dark:border-blue-800/70 hover:bg-blue-100 dark:hover:bg-blue-900/60'
                  : toolbarBoxClass
            }`}
          >
            {activeCollabId ? (
              <Users className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
            ) : (
              <UserPlus className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
            )}
            <span
              className={
                activeCollabId || pendingJoinRequestsCount > 0 || pendingOutgoingRequest?.status === 'pending'
                  ? 'hidden md:inline'
                  : 'hidden xl:inline'
              }
            >
              {activeCollabId
                ? pendingJoinRequestsCount > 0
                  ? `${pendingJoinRequestsCount} ${pendingJoinRequestsCount === 1 ? 'Request' : 'Requests'}`
                  : collabWorkspace?.inviteCode
                    ? formatCollabCodeDisplay(collabWorkspace.inviteCode)
                    : `Collab${collabMembers.length > 0 ? ` · ${collabMembers.length}` : ''}`
                : pendingOutgoingRequest?.status === 'pending'
                  ? 'Waiting...'
                  : 'Collab'}
            </span>
          </button>

          {activeCollabId && (
            <button
              type="button"
              onClick={() => setCollabChatOpen((v) => !v)}
              title="Toggle Team Chat"
              aria-label="Toggle Team Chat"
              aria-pressed={collabChatOpen}
              className={`group inline-flex items-center justify-center gap-1.5 h-8 px-2 2xl:px-2.5 text-xs font-medium border rounded-lg transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98] ${
                collabChatOpen
                  ? toolbarActiveBoxClass
                  : unreadChatCount > 0
                    ? 'text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/50 border-blue-200/80 dark:border-blue-800/70 hover:bg-blue-100 dark:hover:bg-blue-900/60'
                    : toolbarBoxClass
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
              <span className="hidden 2xl:inline">Chat</span>
              {unreadChatCount > 0 && (
                <span className="font-mono text-[11px] font-semibold tabular-nums">
                  {unreadChatCount}
                </span>
              )}
            </button>
          )}

          {/* Workspace Utilities */}
          <div className="hidden lg:inline-flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setAuditModalOpen(true)}
              title="Run security, bug, and code audit across workspace files"
              aria-label="Security and code audit"
              className={`hidden xl:inline-flex items-center justify-center gap-1.5 h-8 px-2 min-[1640px]:px-2.5 text-xs font-medium border rounded-lg transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98] ${
                auditModalOpen ? toolbarActiveBoxClass : toolbarBoxClass
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
              <span className="hidden min-[1640px]:inline">Audit</span>
            </button>

            <button
              type="button"
              disabled={!hasFiles}
              onClick={() => {
                setCodeSwapPrefillFind('');
                setCodeSwapOpen(true);
              }}
              title="Quick Code Swap — replace code blocks across files (Ctrl/Cmd + Shift + H)"
              aria-label="Quick Code Swap"
              className={`hidden xl:inline-flex items-center justify-center gap-1.5 h-8 px-2 min-[1640px]:px-2.5 text-xs font-medium border rounded-lg disabled:opacity-35 disabled:pointer-events-none transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98] ${
                codeSwapOpen ? toolbarActiveBoxClass : toolbarBoxClass
              }`}
            >
              <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
              <span className="hidden min-[1640px]:inline">Swap</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setNpmInitialCategory('all');
                setNpmInitialQuery('');
                setNpmModalOpen(true);
              }}
              title="Search npm packages, check bundle size, and install into package.json"
              aria-label="NPM Packages"
              className={`inline-flex items-center justify-center gap-1.5 h-8 px-2 min-[1640px]:px-2.5 text-xs font-medium border rounded-lg transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98] ${
                npmModalOpen ? toolbarActiveBoxClass : toolbarBoxClass
              }`}
            >
              <Package className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
              <span className="hidden min-[1640px]:inline">Packages</span>
            </button>

            <button
              type="button"
              onClick={() => setTodoPanelOpen(true)}
              title={activeCollabId ? 'Shared Room Tasks' : 'Open Tasks'}
              aria-label="Tasks"
              className={`inline-flex items-center justify-center gap-1.5 h-8 px-2 min-[1640px]:px-2.5 text-xs font-medium border rounded-lg transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98] ${
                todoPanelOpen ? toolbarActiveBoxClass : toolbarBoxClass
              }`}
            >
              <ListChecks className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
              <span className="hidden min-[1640px]:inline">Tasks</span>
              {activeWorkspaceTodoCount > 0 && (
                <span className="font-mono text-[11px] font-semibold tabular-nums text-zinc-500 dark:text-zinc-400">
                  {activeWorkspaceTodoCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setCommandTerminalOpen(true)}
              title="Command Terminal — access every workspace feature by command (Ctrl/Cmd + K)"
              aria-label="Command Terminal"
              aria-pressed={commandTerminalOpen}
              className={`inline-flex items-center justify-center gap-1.5 h-8 px-2 min-[1640px]:px-2.5 text-xs font-medium border rounded-lg transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98] ${
                commandTerminalOpen ? toolbarActiveBoxClass : toolbarBoxClass
              }`}
            >
              <SquareTerminal className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
              <span className="hidden min-[1640px]:inline">Command</span>
            </button>

            <button
              type="button"
              onClick={handleSaveProject}
              title={activeCollabId ? 'Sync workspace (Ctrl/Cmd + S)' : 'Save project (Ctrl/Cmd + S)'}
              aria-label={activeCollabId ? 'Sync workspace' : 'Save project'}
              className={`relative inline-flex items-center justify-center gap-1.5 h-8 px-2 xl:px-2.5 text-xs font-medium border rounded-lg transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98] ${toolbarBoxClass}`}
            >
              <Save className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
              <span className="hidden xl:inline">{activeCollabId ? 'Sync' : 'Save'}</span>
              {unsavedPaths.length > 0 && (
                <span className="w-1.5 h-1.5 rounded-full bg-amber-500" aria-hidden="true" />
              )}
            </button>
          </div>

          {githubStatus?.connected && quickTargetRepo ? (
            <div
              className={`hidden md:inline-flex items-center shrink-0 rounded-lg border overflow-hidden ${
                isBlackSurface
                  ? 'bg-white dark:bg-[#0a0a0d] border-zinc-200/90 dark:border-white/[0.1]'
                  : 'bg-white dark:bg-zinc-900 border-zinc-200/90 dark:border-zinc-800'
              }`}
            >
              <button
                type="button"
                disabled={!hasFiles || quickPushingGitHub || syncingGitHub}
                onClick={handleQuickPushGitHub}
                title={`Quick push changes to ${quickTargetRepo} (${quickTargetBranch})`}
                className="inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-white/[0.06] disabled:opacity-45 disabled:pointer-events-none transition-colors whitespace-nowrap cursor-pointer"
              >
                {quickPushingGitHub || syncingGitHub ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin text-zinc-700 dark:text-zinc-200 shrink-0" />
                ) : (
                  <GitHubLogo className="w-3.5 h-3.5 text-zinc-700 dark:text-zinc-200 shrink-0" />
                )}
                <span className="hidden 2xl:inline max-w-[96px] truncate">
                  {quickPushingGitHub || syncingGitHub
                    ? 'Pushing...'
                    : `Push · ${quickTargetRepo.split('/').pop()}`}
                </span>
              </button>
              <button
                type="button"
                disabled={!hasFiles}
                onClick={() => openGitHubSetup()}
                title="Write commit message, switch repo, or change branch"
                aria-label="Open GitHub deployment options and custom commit message"
                className={`inline-flex items-center justify-center w-6 h-8 border-l text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 hover:bg-zinc-50 dark:hover:bg-white/[0.06] disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer ${
                  isBlackSurface
                    ? 'border-zinc-200/90 dark:border-white/[0.1]'
                    : 'border-zinc-200/90 dark:border-zinc-800'
                }`}
              >
                <ChevronDown className="w-3 h-3" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={!hasFiles}
              onClick={() => openGitHubSetup()}
              title="Push workspace files to a new or existing GitHub repository"
              className={`hidden md:inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-medium text-zinc-700 dark:text-zinc-200 border disabled:opacity-40 disabled:pointer-events-none rounded-lg transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98] ${
                isBlackSurface
                  ? 'bg-white dark:bg-[#0a0a0d] border-zinc-200/90 dark:border-white/[0.1] hover:bg-zinc-50 dark:hover:bg-white/[0.06]'
                  : 'bg-white dark:bg-zinc-900 border-zinc-200/90 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-800'
              }`}
            >
              <GitHubLogo className="w-3.5 h-3.5 text-zinc-700 dark:text-zinc-200 shrink-0" />
              <span className="hidden 2xl:inline">
                {syncResult ? `Pushed (${syncResult.shortSha})` : 'GitHub'}
              </span>
            </button>
          )}

          {/* Export Menu */}
          <div ref={exportMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setExportMenuOpen((v) => !v)}
              aria-expanded={exportMenuOpen}
              aria-haspopup="menu"
              title="Export project"
              className={`inline-flex items-center gap-1 sm:gap-1.5 h-8 px-2 xl:px-3 text-xs font-medium text-zinc-700 dark:text-zinc-200 border rounded-lg transition-all duration-150 whitespace-nowrap cursor-pointer active:scale-[0.98] ${
                exportMenuOpen
                  ? isBlackSurface
                    ? 'bg-zinc-100 dark:bg-white/[0.08] border-zinc-300 dark:border-white/[0.16]'
                    : 'bg-zinc-100 dark:bg-zinc-800 border-zinc-300 dark:border-zinc-700'
                  : isBlackSurface
                    ? 'bg-white dark:bg-[#0a0a0d] border-zinc-200/90 dark:border-white/[0.1] hover:bg-zinc-50 dark:hover:bg-white/[0.06]'
                    : 'bg-white dark:bg-zinc-900 border-zinc-200/90 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-800'
              }`}
            >
              <Download className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400 shrink-0" />
              <span className="hidden xl:inline">Export</span>
              <ChevronDown
                className={`hidden sm:inline w-3 h-3 text-zinc-400 shrink-0 transition-transform duration-150 ${
                  exportMenuOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {exportMenuOpen && (
              <div
                role="menu"
                aria-label="Export options"
                className={`animate-ui-pop absolute right-0 top-full mt-1.5 w-[308px] max-w-[calc(100vw-1rem)] max-h-[calc(100vh-4.5rem)] overflow-y-auto border rounded-xl shadow-2xl shadow-black/10 dark:shadow-black/60 p-1.5 z-50 ${
                  isBlackSurface
                    ? 'bg-white dark:bg-[#0c0c0f] border-zinc-200 dark:border-white/[0.1]'
                    : 'bg-white dark:bg-zinc-900 border-zinc-200/90 dark:border-zinc-800'
                }`}
              >
                <div className="px-2.5 pt-1.5 pb-1 text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
                  Project
                </div>
                <button
                  type="button"
                  role="menuitem"
                  onClick={async () => {
                    setExportMenuOpen(false);
                    if (!hasTreeEntries) {
                      onNotify('Create or upload a file or folder before exporting.');
                      return;
                    }
                    await downloadCleanWorkspaceZip({
                      zipFileName: `${workspaceProject.slug}-files`,
                      files,
                      folders: customFolders,
                    });
                    onNotify(
                      `Exported ${workspaceProject.slug}-files.zip (${files.length} ${files.length === 1 ? 'file' : 'files'})`,
                    );
                  }}
                  className="group w-full px-2 py-1.5 text-left hover:bg-zinc-100/90 dark:hover:bg-white/[0.06] rounded-lg flex items-center gap-2.5 transition-colors duration-100 cursor-pointer"
                >
                  <span className="w-7 h-7 rounded-md shrink-0 flex items-center justify-center bg-zinc-100 dark:bg-white/[0.045] text-zinc-500 dark:text-zinc-400 group-hover:bg-zinc-200/70 dark:group-hover:bg-white/[0.09] group-hover:text-zinc-900 dark:group-hover:text-zinc-100 transition-colors">
                    <FolderArchive className="w-3.5 h-3.5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-[12.5px] font-medium leading-tight text-zinc-900 dark:text-zinc-100 truncate">
                      All files &amp; folders
                    </div>
                    <div className="text-[11px] leading-tight text-zinc-500 dark:text-zinc-400 mt-0.5 truncate">
                      Clean project archive
                    </div>
                  </div>
                  <span className="text-[10.5px] font-mono font-medium text-zinc-400 dark:text-zinc-500 group-hover:text-zinc-600 dark:group-hover:text-zinc-300 shrink-0 tabular-nums">
                    ZIP
                  </span>
                </button>
                {sessionTouchedPaths.length > 0 && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={async () => {
                      setExportMenuOpen(false);
                      const touchedFiles = files.filter((f) => sessionTouchedPaths.includes(f.path));
                      if (touchedFiles.length === 0 && customFolders.length === 0) {
                        onNotify('No edited or created files to export yet.');
                        return;
                      }
                      await downloadCleanWorkspaceZip({
                        zipFileName: `${workspaceProject.slug}-edited`,
                        files: touchedFiles,
                        folders: customFolders,
                      });
                      onNotify(
                        `Exported ${workspaceProject.slug}-edited.zip (${touchedFiles.length} ${touchedFiles.length === 1 ? 'file' : 'files'})`,
                      );
                    }}
                    className="group w-full px-2 py-1.5 text-left hover:bg-zinc-100/90 dark:hover:bg-white/[0.06] rounded-lg flex items-center gap-2.5 transition-colors duration-100 cursor-pointer"
                  >
                    <span className="w-7 h-7 rounded-md shrink-0 flex items-center justify-center bg-zinc-100 dark:bg-white/[0.045] text-zinc-500 dark:text-zinc-400 group-hover:bg-zinc-200/70 dark:group-hover:bg-white/[0.09] group-hover:text-zinc-900 dark:group-hover:text-zinc-100 transition-colors">
                      <FilePlus className="w-3.5 h-3.5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-[12.5px] font-medium leading-tight text-zinc-900 dark:text-zinc-100 truncate">
                        Edited files
                      </div>
                      <div className="text-[11px] leading-tight text-zinc-500 dark:text-zinc-400 mt-0.5 truncate tabular-nums">
                        {sessionTouchedPaths.length} modified{' '}
                        {sessionTouchedPaths.length === 1 ? 'file' : 'files'}
                      </div>
                    </div>
                    <span className="text-[10.5px] font-mono font-medium text-zinc-400 dark:text-zinc-500 group-hover:text-zinc-600 dark:group-hover:text-zinc-300 shrink-0 tabular-nums">
                      ZIP
                    </span>
                  </button>
                )}
                {activeFile && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={async () => {
                      setExportMenuOpen(false);
                      await downloadSingleFileAsZip(activeFile);
                      const base = activeFile.path.split('/').pop() || activeFile.path;
                      onNotify(`Exported ${base}.zip`);
                    }}
                    className="group w-full px-2 py-1.5 text-left hover:bg-zinc-100/90 dark:hover:bg-white/[0.06] rounded-lg flex items-center gap-2.5 transition-colors duration-100 cursor-pointer"
                  >
                    <span className="w-7 h-7 rounded-md shrink-0 flex items-center justify-center bg-zinc-100 dark:bg-white/[0.045] text-zinc-500 dark:text-zinc-400 group-hover:bg-zinc-200/70 dark:group-hover:bg-white/[0.09] group-hover:text-zinc-900 dark:group-hover:text-zinc-100 transition-colors">
                      <Download className="w-3.5 h-3.5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-[12.5px] font-medium leading-tight text-zinc-900 dark:text-zinc-100 truncate">
                        Active file
                      </div>
                      <div className="text-[11px] leading-tight text-zinc-500 dark:text-zinc-400 mt-0.5 truncate font-mono">
                        {activeFile.path.split('/').pop()}
                      </div>
                    </div>
                    <span className="text-[10.5px] font-mono font-medium text-zinc-400 dark:text-zinc-500 group-hover:text-zinc-600 dark:group-hover:text-zinc-300 shrink-0 tabular-nums">
                      ZIP
                    </span>
                  </button>
                )}

                <div className="my-1.5 mx-1 border-t border-zinc-200/80 dark:border-white/[0.07]" />
                <div className="px-2.5 pt-0.5 pb-1 text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
                  Hosting
                </div>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setExportMenuOpen(false);
                    if (!hasFiles) {
                      onNotify('Upload files or create code before exporting.');
                      return;
                    }
                    downloadProjectZip({
                      title: workspaceProject.title,
                      slug: workspaceProject.slug,
                      authorName: 'Workspace',
                      licenseType: 'Personal Use',
                      htmlCode: derivedCode.htmlCode,
                      cssCode: derivedCode.cssCode,
                      jsCode: derivedCode.jsCode,
                      files,
                      folders: customFolders,
                      isModified: sessionTouchedPaths.length > 0,
                      includeHostingConfigs: true,
                      customDomain,
                    });
                    onNotify(
                      `Downloaded ${workspaceProject.slug}.zip with all files & host configs.`,
                    );
                  }}
                  className="group w-full px-2 py-1.5 text-left hover:bg-zinc-100/90 dark:hover:bg-white/[0.06] rounded-lg flex items-center gap-2.5 transition-colors duration-100 cursor-pointer"
                >
                  <span className="w-7 h-7 rounded-md shrink-0 flex items-center justify-center bg-zinc-100 dark:bg-white/[0.045] text-zinc-500 dark:text-zinc-400 group-hover:bg-zinc-200/70 dark:group-hover:bg-white/[0.09] group-hover:text-zinc-900 dark:group-hover:text-zinc-100 transition-colors">
                    <Package className="w-3.5 h-3.5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-[12.5px] font-medium leading-tight text-zinc-900 dark:text-zinc-100 truncate">
                      Full hosting bundle
                    </div>
                    <div className="text-[11px] leading-tight text-zinc-500 dark:text-zinc-400 mt-0.5 truncate">
                      Includes 5 host configs
                    </div>
                  </div>
                  <span className="text-[10.5px] font-mono font-medium text-zinc-400 dark:text-zinc-500 group-hover:text-zinc-600 dark:group-hover:text-zinc-300 shrink-0 tabular-nums">
                    ZIP
                  </span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setExportMenuOpen(false);
                    if (!hasFiles) {
                      onNotify('Upload files or create code before exporting.');
                      return;
                    }
                    downloadHostingerZip({
                      slug: workspaceProject.slug,
                      htmlCode: derivedCode.htmlCode,
                      cssCode: derivedCode.cssCode,
                      jsCode: derivedCode.jsCode,
                      files,
                      folders: customFolders,
                      customDomain,
                    });
                    onNotify(`Downloaded ${workspaceProject.slug}-hostinger-public_html.zip`);
                  }}
                  className="group w-full px-2 py-1.5 text-left hover:bg-zinc-100/90 dark:hover:bg-white/[0.06] rounded-lg flex items-center gap-2.5 transition-colors duration-100 cursor-pointer"
                >
                  <span className="w-7 h-7 rounded-md shrink-0 flex items-center justify-center bg-zinc-100 dark:bg-white/[0.045] text-zinc-500 dark:text-zinc-400 group-hover:bg-zinc-200/70 dark:group-hover:bg-white/[0.09] group-hover:text-zinc-900 dark:group-hover:text-zinc-100 transition-colors">
                    <Cloud className="w-3.5 h-3.5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-[12.5px] font-medium leading-tight text-zinc-900 dark:text-zinc-100 truncate">
                      Hostinger package
                    </div>
                    <div className="text-[11px] leading-tight text-zinc-500 dark:text-zinc-400 mt-0.5 truncate">
                      Ready for public_html
                    </div>
                  </div>
                  <span className="text-[10.5px] font-mono font-medium text-zinc-400 dark:text-zinc-500 group-hover:text-zinc-600 dark:group-hover:text-zinc-300 shrink-0 tabular-nums">
                    ZIP
                  </span>
                </button>

                <div className="my-1.5 mx-1 border-t border-zinc-200/80 dark:border-white/[0.07]" />
                <div className="px-2.5 pt-0.5 pb-1 text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
                  Mobile &amp; Server
                </div>
                <button
                  type="button"
                  role="menuitem"
                  onClick={async () => {
                    setExportMenuOpen(false);
                    if (!hasFiles) {
                      onNotify('Upload files or create code before exporting.');
                      return;
                    }
                    await downloadAndroidCapacitorZip({
                      title: workspaceProject.title,
                      slug: workspaceProject.slug,
                      files,
                    });
                    onNotify(
                      `Downloaded ${workspaceProject.slug}-android-capacitor.zip (includes APK GitHub Action)`,
                    );
                  }}
                  className="group w-full px-2 py-1.5 text-left hover:bg-zinc-100/90 dark:hover:bg-white/[0.06] rounded-lg flex items-center gap-2.5 transition-colors duration-100 cursor-pointer"
                >
                  <span className="w-7 h-7 rounded-md shrink-0 flex items-center justify-center bg-zinc-100 dark:bg-white/[0.045] text-zinc-500 dark:text-zinc-400 group-hover:bg-zinc-200/70 dark:group-hover:bg-white/[0.09] group-hover:text-zinc-900 dark:group-hover:text-zinc-100 transition-colors">
                    <Smartphone className="w-3.5 h-3.5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-[12.5px] font-medium leading-tight text-zinc-900 dark:text-zinc-100 truncate">
                      Android Capacitor
                    </div>
                    <div className="text-[11px] leading-tight text-zinc-500 dark:text-zinc-400 mt-0.5 truncate">
                      APK project &amp; GitHub workflow
                    </div>
                  </div>
                  <span className="text-[10.5px] font-mono font-medium text-zinc-400 dark:text-zinc-500 group-hover:text-zinc-600 dark:group-hover:text-zinc-300 shrink-0 tabular-nums">
                    ZIP
                  </span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={async () => {
                    setExportMenuOpen(false);
                    if (!hasFiles) {
                      onNotify('Upload files or create code before exporting.');
                      return;
                    }
                    await downloadPwaBundleZip({
                      title: workspaceProject.title,
                      slug: workspaceProject.slug,
                      files,
                    });
                    onNotify(`Downloaded ${workspaceProject.slug}-pwa-mobile.zip`);
                  }}
                  className="group w-full px-2 py-1.5 text-left hover:bg-zinc-100/90 dark:hover:bg-white/[0.06] rounded-lg flex items-center gap-2.5 transition-colors duration-100 cursor-pointer"
                >
                  <span className="w-7 h-7 rounded-md shrink-0 flex items-center justify-center bg-zinc-100 dark:bg-white/[0.045] text-zinc-500 dark:text-zinc-400 group-hover:bg-zinc-200/70 dark:group-hover:bg-white/[0.09] group-hover:text-zinc-900 dark:group-hover:text-zinc-100 transition-colors">
                    <Globe className="w-3.5 h-3.5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-[12.5px] font-medium leading-tight text-zinc-900 dark:text-zinc-100 truncate">
                      Mobile PWA
                    </div>
                    <div className="text-[11px] leading-tight text-zinc-500 dark:text-zinc-400 mt-0.5 truncate">
                      Service worker &amp; web manifest
                    </div>
                  </div>
                  <span className="text-[10.5px] font-mono font-medium text-zinc-400 dark:text-zinc-500 group-hover:text-zinc-600 dark:group-hover:text-zinc-300 shrink-0 tabular-nums">
                    ZIP
                  </span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={async () => {
                    setExportMenuOpen(false);
                    if (!hasFiles) {
                      onNotify('Upload files or create code before exporting.');
                      return;
                    }
                    await downloadLocalNodeServerZip({
                      title: workspaceProject.title,
                      slug: workspaceProject.slug,
                      files,
                      folders: customFolders,
                    });
                    onNotify(
                      `Downloaded ${workspaceProject.slug}-local-node-server.zip (run "node server.js")`,
                    );
                  }}
                  className="group w-full px-2 py-1.5 text-left hover:bg-zinc-100/90 dark:hover:bg-white/[0.06] rounded-lg flex items-center gap-2.5 transition-colors duration-100 cursor-pointer"
                >
                  <span className="w-7 h-7 rounded-md shrink-0 flex items-center justify-center bg-zinc-100 dark:bg-white/[0.045] text-zinc-500 dark:text-zinc-400 group-hover:bg-zinc-200/70 dark:group-hover:bg-white/[0.09] group-hover:text-zinc-900 dark:group-hover:text-zinc-100 transition-colors">
                    <Server className="w-3.5 h-3.5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-[12.5px] font-medium leading-tight text-zinc-900 dark:text-zinc-100 truncate">
                      Local Node.js server
                    </div>
                    <div className="text-[11px] leading-tight text-zinc-500 dark:text-zinc-400 mt-0.5 truncate">
                      Includes server.js starter
                    </div>
                  </div>
                  <span className="text-[10.5px] font-mono font-medium text-zinc-400 dark:text-zinc-500 group-hover:text-zinc-600 dark:group-hover:text-zinc-300 shrink-0 tabular-nums">
                    ZIP
                  </span>
                </button>
                {!isCollabReadOnly && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setExportMenuOpen(false);
                      handleAddLocalServerToWorkspace();
                    }}
                    className="group w-full px-2 py-1.5 text-left hover:bg-zinc-100/90 dark:hover:bg-white/[0.06] rounded-lg flex items-center gap-2.5 transition-colors duration-100 cursor-pointer"
                  >
                    <span className="w-7 h-7 rounded-md shrink-0 flex items-center justify-center bg-zinc-100 dark:bg-white/[0.045] text-zinc-500 dark:text-zinc-400 group-hover:bg-zinc-200/70 dark:group-hover:bg-white/[0.09] group-hover:text-zinc-900 dark:group-hover:text-zinc-100 transition-colors">
                      <Terminal className="w-3.5 h-3.5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-[12.5px] font-medium leading-tight text-zinc-900 dark:text-zinc-100 truncate">
                        Add server.js
                      </div>
                      <div className="text-[11px] leading-tight text-zinc-500 dark:text-zinc-400 mt-0.5 truncate">
                        Insert HTTP server into project
                      </div>
                    </div>
                    <span className="text-[10.5px] font-mono font-medium text-zinc-400 dark:text-zinc-500 group-hover:text-zinc-600 dark:group-hover:text-zinc-300 shrink-0 tabular-nums">
                      JS
                    </span>
                  </button>
                )}

                <div className="my-1.5 mx-1 border-t border-zinc-200/80 dark:border-white/[0.07]" />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setExportMenuOpen(false);
                    openPublishModal('site');
                  }}
                  className="group w-full px-2 py-1.5 text-left hover:bg-zinc-100/90 dark:hover:bg-white/[0.06] rounded-lg flex items-center gap-2.5 transition-colors duration-100 cursor-pointer"
                >
                  <span className="w-7 h-7 rounded-md shrink-0 flex items-center justify-center bg-blue-500/10 text-blue-600 dark:text-blue-400 group-hover:bg-blue-500/15 transition-colors">
                    <BookmarkPlus className="w-3.5 h-3.5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-[12.5px] font-medium leading-tight text-zinc-900 dark:text-zinc-100 truncate">
                      Publish to Lostatom
                    </div>
                    <div className="text-[11px] leading-tight text-zinc-500 dark:text-zinc-400 mt-0.5 truncate">
                      Upload straight to site catalog
                    </div>
                  </div>
                  <ChevronRight className="w-3.5 h-3.5 text-zinc-400 dark:text-zinc-500 group-hover:text-zinc-600 dark:group-hover:text-zinc-300 shrink-0 transition-transform duration-100 group-hover:translate-x-0.5" />
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => openPublishModal('site')}
            title="Publish to site or deploy live (Cmd/Ctrl + Enter to Deploy)"
            className="inline-flex items-center gap-1.5 h-8 px-2.5 sm:px-3.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-lg shadow-2xs transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98]"
          >
            <span>Publish</span>
          </button>

          {user ? (
            <div ref={accountMenuRef} className="relative ml-0.5">
              <button
                type="button"
                onClick={() => setAccountMenuOpen((v) => !v)}
                title={`Signed in as ${user.email || user.displayName || 'Google User'}`}
                className="inline-flex items-center gap-1.5 h-8 pl-1.5 pr-2 text-xs font-medium text-zinc-700 dark:text-zinc-200 bg-zinc-50 dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 border border-zinc-200/80 dark:border-zinc-800 rounded-lg transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98]"
              >
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName || 'Profile avatar'}
                    referrerPolicy="no-referrer"
                    className="w-5 h-5 rounded-md object-cover border border-zinc-200 dark:border-zinc-700 shrink-0"
                  />
                ) : (
                  <span className="w-5 h-5 rounded-md bg-zinc-900 dark:bg-white text-white dark:text-zinc-950 text-[10px] font-semibold flex items-center justify-center shrink-0">
                    {(user.displayName || user.email || 'U').charAt(0).toUpperCase()}
                  </span>
                )}
                <span className="hidden 2xl:inline max-w-[96px] truncate">
                  {user.displayName?.split(' ')[0] || user.email?.split('@')[0] || 'Account'}
                </span>
                <ChevronDown className="w-3 h-3 text-zinc-400" />
              </button>

              {accountMenuOpen && (
                <div className="animate-ui-pop absolute right-0 top-full mt-1.5 w-[256px] max-w-[calc(100vw-1rem)] max-h-[calc(100vh-4rem)] overflow-y-auto bg-white/95 dark:bg-[#0C0C0F]/95 backdrop-blur-xl border border-zinc-200/90 dark:border-white/[0.1] rounded-xl shadow-[0_20px_50px_-12px_rgba(0,0,0,0.55)] p-1.5 z-50">
                  <div className="px-2.5 py-2 space-y-0.5">
                    <div className="text-[13px] font-semibold tracking-[-0.01em] text-zinc-950 dark:text-white truncate leading-tight">
                      {user.displayName || 'Account'}
                    </div>
                    {user.email && (
                      <div className="text-[11.5px] text-zinc-500 dark:text-zinc-400 truncate leading-tight">
                        {user.email}
                      </div>
                    )}
                    <div className="pt-1 flex items-center gap-1.5 text-[11px] text-zinc-400 dark:text-zinc-500 font-medium">
                      <Cloud className="w-3 h-3 shrink-0" strokeWidth={1.75} />
                      <span>Cloud sync active</span>
                    </div>
                  </div>

                  <div className="my-1 border-t border-zinc-200/80 dark:border-white/[0.08]" />

                  <div className="space-y-0.5">
                    {onOpenProfile && (
                      <button
                        type="button"
                        onClick={() => {
                          setAccountMenuOpen(false);
                          onOpenProfile();
                        }}
                        className="group w-full px-2.5 py-2 rounded-lg text-left text-[12.5px] font-medium text-zinc-700 dark:text-zinc-200 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100/90 dark:hover:bg-white/[0.07] flex items-center gap-2.5 transition-colors cursor-pointer"
                      >
                        <UserIcon
                          className="w-3.5 h-3.5 text-zinc-400 dark:text-zinc-500 group-hover:text-zinc-900 dark:group-hover:text-zinc-200 transition-colors shrink-0"
                          strokeWidth={1.75}
                        />
                        <span>Profile</span>
                      </button>
                    )}
                    {onToggleLibrary && (
                      <button
                        type="button"
                        onClick={() => {
                          setAccountMenuOpen(false);
                          onToggleLibrary();
                        }}
                        className="group w-full px-2.5 py-2 rounded-lg text-left text-[12.5px] font-medium text-zinc-700 dark:text-zinc-200 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100/90 dark:hover:bg-white/[0.07] flex items-center gap-2.5 transition-colors cursor-pointer"
                      >
                        <Layers
                          className="w-3.5 h-3.5 text-zinc-400 dark:text-zinc-500 group-hover:text-zinc-900 dark:group-hover:text-zinc-200 transition-colors shrink-0"
                          strokeWidth={1.75}
                        />
                        <span>My Library</span>
                      </button>
                    )}
                  </div>

                  {onSignOut && (
                    <>
                      <div className="my-1 border-t border-zinc-200/80 dark:border-white/[0.08]" />
                      <button
                        type="button"
                        onClick={async () => {
                          setAccountMenuOpen(false);
                          await onSignOut();
                        }}
                        className="group w-full px-2.5 py-2 rounded-lg text-left text-[12.5px] font-medium text-zinc-600 dark:text-zinc-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50/80 dark:hover:bg-red-500/[0.1] flex items-center gap-2.5 transition-colors cursor-pointer"
                      >
                        <LogOut className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                        <span>Sign out</span>
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          ) : (
            onSignIn && (
              <button
                type="button"
                onClick={onSignIn}
                title="Sign in with Google to save your work to Firebase"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-zinc-800 dark:text-zinc-100 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ml-1"
              >
                <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                  />
                </svg>
                <span>Google Sign In</span>
              </button>
            )
          )}
        </div>
      </div>

      {/* Collaboration Status Banners (Invite Sign-In / Joining / Read-Only) */}
      {collabWorkspaceId && !user && (
        <div className="px-4 py-2 bg-blue-50 dark:bg-blue-950/50 border-b border-blue-200/80 dark:border-blue-900 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 text-xs text-blue-900 dark:text-blue-200">
            <UsersSolidIcon className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
            <span>You&rsquo;ve been invited to collaborate live on this workspace. Sign in with Google to join.</span>
          </div>
          {onSignIn && (
            <button
              type="button"
              onClick={onSignIn}
              className="px-3 py-1 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded cursor-pointer shrink-0"
            >
              Sign In &amp; Join
            </button>
          )}
        </div>
      )}
      {joiningCollab && (
        <div className="px-4 py-1.5 bg-zinc-50 dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 text-xs text-zinc-600 dark:text-zinc-300 shrink-0">
          Connecting to shared workspace room...
        </div>
      )}
      {collabErrorBanner && (
        <div className="px-4 py-2 bg-red-50 dark:bg-red-950/40 border-b border-red-200 dark:border-red-900 flex items-center justify-between gap-2 text-xs text-red-700 dark:text-red-300 shrink-0">
          <span>{collabErrorBanner}</span>
          <button
            type="button"
            onClick={() => setCollabErrorBanner(null)}
            className="text-red-500 hover:text-red-800 dark:hover:text-red-200 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
      {isCollabReadOnly && (
        <div className="px-4 py-1.5 bg-amber-50/80 dark:bg-amber-950/30 border-b border-amber-200/80 dark:border-amber-900/60 flex items-center gap-2 text-xs text-amber-800 dark:text-amber-300 shrink-0">
          <Lock className="w-3.5 h-3.5 shrink-0" />
          <span>View-only access — edits are locked unless the workspace owner grants Editor permissions.</span>
        </div>
      )}

      {/* Main Studio Body: Explorer | Editor | Preview */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-y-auto lg:overflow-hidden">
        {/* Left Explorer Sidebar */}
        {sidebarOpen && (
        <aside
          style={{ '--sidebar-w': `${sidebarWidth}px` } as React.CSSProperties}
          className={`relative w-full lg:w-[var(--sidebar-w)] shrink-0 border-b lg:border-b-0 lg:border-r flex flex-col min-h-0 ${
            isBlackSurface
              ? 'bg-[#FAFAFA] dark:bg-[#050506] border-zinc-200/80 dark:border-white/[0.08]'
              : 'bg-[#FAFAFA] dark:bg-[#09090B] border-zinc-200/80 dark:border-zinc-800/80'
          }`}
        >
          <div className="flex-1 min-h-0 flex flex-col">
            <div
              onDragOver={(e) => {
                if (!draggedTreeItem || !draggedTreeItem.path.includes('/')) return;
                e.preventDefault();
                e.stopPropagation();
                if (dropTargetDir !== '__root__') setDropTargetDir('__root__');
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node) && dropTargetDir === '__root__') {
                  setDropTargetDir(null);
                }
              }}
              onDrop={(e) => {
                if (!draggedTreeItem) return;
                e.preventDefault();
                e.stopPropagation();
                handleDropIntoDirectory('');
              }}
              className={`h-10 px-3 border-b flex items-center justify-between gap-2 shrink-0 transition-colors ${
                dropTargetDir === '__root__'
                  ? 'bg-zinc-100 dark:bg-white/[0.08] border-zinc-300 dark:border-white/[0.2] ring-1 ring-inset ring-zinc-400/50 dark:ring-white/25'
                  : isBlackSurface
                    ? 'border-zinc-200/70 dark:border-white/[0.08]'
                    : 'border-zinc-200/70 dark:border-zinc-800/70'
              }`}
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-zinc-500 dark:text-zinc-400">
                  Files
                </span>
                {hasFiles && (
                  <span className="text-[11px] font-mono tabular-nums text-zinc-400 dark:text-zinc-500">
                    {files.length}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-0.5 shrink-0">
                {!isCollabReadOnly && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setCreatingFolder(false);
                        setCreatingFile((v) => !v);
                        setNewFilename('');
                      }}
                      title="New file (Ctrl/Cmd + N)"
                      aria-label="New file"
                      className={`w-6 h-6 inline-flex items-center justify-center rounded-md cursor-pointer transition-colors ${
                        creatingFile
                          ? 'text-zinc-950 dark:text-white bg-zinc-200/80 dark:bg-white/[0.12]'
                          : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200/60 dark:hover:bg-white/[0.08]'
                      }`}
                    >
                      <FilePlus className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCreatingFile(false);
                        setCreatingFolder((v) => !v);
                        setNewFolderName('');
                      }}
                      title="New folder"
                      aria-label="New folder"
                      className={`w-6 h-6 inline-flex items-center justify-center rounded-md cursor-pointer transition-colors ${
                        creatingFolder
                          ? 'text-zinc-950 dark:text-white bg-zinc-200/80 dark:bg-white/[0.12]'
                          : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200/60 dark:hover:bg-white/[0.08]'
                      }`}
                    >
                      <FolderPlus className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}
                {hasFiles && (
                  <button
                    type="button"
                    onClick={() => {
                      if (explorerFilterOpen && !explorerFilter) {
                        setExplorerFilterOpen(false);
                      } else {
                        setExplorerFilterOpen(true);
                        window.setTimeout(() => {
                          explorerFilterInputRef.current?.focus();
                        }, 20);
                      }
                    }}
                    title="Filter files"
                    aria-label="Filter files"
                    className={`w-6 h-6 inline-flex items-center justify-center rounded-md cursor-pointer transition-colors ${
                      explorerFilterOpen || explorerFilter.length > 0
                        ? 'text-zinc-950 dark:text-white bg-zinc-200/80 dark:bg-white/[0.12]'
                        : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200/60 dark:hover:bg-white/[0.08]'
                    }`}
                  >
                    <Search className="w-3.5 h-3.5" />
                  </button>
                )}
                {hasTreeEntries && (
                  <button
                    type="button"
                    onClick={() => setTreeMapOpen(true)}
                    title="Tree map view"
                    aria-label="Open tree map"
                    className={`w-6 h-6 inline-flex items-center justify-center rounded-md cursor-pointer transition-colors ${
                      treeMapOpen
                        ? 'text-zinc-950 dark:text-white bg-zinc-200/80 dark:bg-white/[0.12]'
                        : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200/60 dark:hover:bg-white/[0.08]'
                    }`}
                  >
                    <TreeMapSolidIcon className="w-3.5 h-3.5" />
                  </button>
                )}
                {!isCollabReadOnly && (
                  <div ref={explorerActionsMenuRef} className="relative">
                    <button
                      type="button"
                      onClick={() => setExplorerActionsMenuOpen((v) => !v)}
                      title="More file actions"
                      aria-label="More file actions"
                      aria-expanded={explorerActionsMenuOpen}
                      className={`w-6 h-6 inline-flex items-center justify-center rounded-md cursor-pointer transition-colors ${
                        explorerActionsMenuOpen
                          ? 'text-zinc-950 dark:text-white bg-zinc-200/80 dark:bg-white/[0.12]'
                          : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200/60 dark:hover:bg-white/[0.08]'
                      }`}
                    >
                      <MoreHorizontal className="w-3.5 h-3.5" />
                    </button>
                    {explorerActionsMenuOpen && (
                      <div
                        role="menu"
                        className={`absolute right-0 top-full mt-1.5 w-48 rounded-xl border p-1 shadow-[0_12px_32px_-8px_rgba(0,0,0,0.45)] z-50 animate-ui-pop ${
                          isBlackSurface
                            ? 'bg-white dark:bg-[#0D0D10] border-zinc-200 dark:border-white/[0.12]'
                            : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800'
                        }`}
                      >
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setExplorerActionsMenuOpen(false);
                            setAddFilesTargetDir('');
                            addFilesInputRef.current?.click();
                          }}
                          className="w-full h-8 px-2.5 rounded-lg text-left text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.08] flex items-center gap-2 transition-colors cursor-pointer"
                        >
                          <Upload className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                          <span>Upload Files...</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setExplorerActionsMenuOpen(false);
                            folderInputRef.current?.click();
                          }}
                          className="w-full h-8 px-2.5 rounded-lg text-left text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.08] flex items-center gap-2 transition-colors cursor-pointer"
                        >
                          <FolderUp className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                          <span>Upload Folder...</span>
                        </button>
                        <div className="my-1 border-t border-zinc-200/70 dark:border-white/[0.08]" />
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setExplorerActionsMenuOpen(false);
                            setBulkStructureBaseDir('');
                            setBulkStructureOpen(true);
                          }}
                          className="w-full h-8 px-2.5 rounded-lg text-left text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.08] flex items-center gap-2 transition-colors cursor-pointer"
                        >
                          <FolderTree className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                          <span>Paste Structure...</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setExplorerActionsMenuOpen(false);
                            setNpmModalOpen(true);
                          }}
                          className="w-full h-8 px-2.5 rounded-lg text-left text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.08] flex items-center gap-2 transition-colors cursor-pointer"
                        >
                          <PackageSolidIcon className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                          <span>NPM Packages...</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setExplorerActionsMenuOpen(false);
                            openGitHubSetup('existing', 'pull');
                          }}
                          className="w-full h-8 px-2.5 rounded-lg text-left text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.08] flex items-center gap-2 transition-colors cursor-pointer"
                        >
                          <GitBranchSolidIcon className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                          <span>Git Pull &amp; Diff...</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="flex-1 min-h-0 flex flex-col px-2 pt-2.5 pb-2">
            {creatingFile && (
              <form onSubmit={handleCreateNewFile} className="pb-2.5 flex items-center gap-1.5 shrink-0 animate-ui-pop">
                <input
                  ref={newFileInputRef}
                  type="text"
                  autoFocus
                  value={newFilename}
                  onChange={(e) => setNewFilename(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') setCreatingFile(false);
                  }}
                  placeholder="index.html or src/app.js"
                  className="flex-1 min-w-0 h-8 px-2.5 text-xs font-mono bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-lg text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                />
                <button
                  type="submit"
                  className="h-8 px-3 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer shrink-0"
                >
                  Add
                </button>
              </form>
            )}

            {creatingFolder && (
              <form onSubmit={handleCreateNewFolder} className="pb-2.5 flex items-center gap-1.5 shrink-0 animate-ui-pop">
                <input
                  type="text"
                  autoFocus
                  value={newFolderName}
                  onChange={(e) => setNewFolderName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') setCreatingFolder(false);
                  }}
                  placeholder="components or src/ui"
                  className="flex-1 min-w-0 h-8 px-2.5 text-xs font-mono bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-lg text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                />
                <button
                  type="submit"
                  className="h-8 px-3 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer shrink-0"
                >
                  Create
                </button>
              </form>
            )}

            {hasTreeEntries ? (
              <div className="flex-1 min-h-0 flex flex-col gap-1.5">
                {assetFilesCount > 0 && (
                  <div className="shrink-0">
                    <div className="grid grid-cols-2 p-0.5 bg-zinc-200/70 dark:bg-zinc-900 rounded-lg border border-zinc-200/70 dark:border-zinc-800/80">
                      <button
                        type="button"
                        onClick={() => setExplorerScope('all')}
                        className={`py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                          effectiveExplorerScope === 'all'
                            ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-50 shadow-2xs'
                            : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                        }`}
                      >
                        All ({files.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setExplorerScope('assets')}
                        className={`py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                          effectiveExplorerScope === 'assets'
                            ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-50 shadow-2xs'
                            : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                        }`}
                      >
                        Assets ({assetFilesCount})
                      </button>
                    </div>
                  </div>
                )}
                {(explorerFilterOpen || files.length > 4 || explorerFilter.length > 0) && (
                  <div className="relative shrink-0">
                    <Search className="w-3 h-3 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      ref={explorerFilterInputRef}
                      type="text"
                      value={explorerFilter}
                      onChange={(e) => setExplorerFilter(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                          setExplorerFilter('');
                          setExplorerFilterOpen(false);
                        }
                      }}
                      placeholder={
                        effectiveExplorerScope === 'assets' ? 'Filter assets...' : 'Filter files...'
                      }
                      aria-label="Filter workspace files"
                      className="w-full h-7.5 pl-7 pr-6 text-xs font-mono bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-lg text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                    />
                    {explorerFilter && (
                      <button
                        type="button"
                        onClick={() => setExplorerFilter('')}
                        aria-label="Clear file filter"
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                )}
                <div
                  onDragOver={(e) => {
                    if (!draggedTreeItem || !draggedTreeItem.path.includes('/')) return;
                    if (e.target !== e.currentTarget) return;
                    e.preventDefault();
                    if (dropTargetDir !== '__root__') setDropTargetDir('__root__');
                  }}
                  onDrop={(e) => {
                    if (!draggedTreeItem || e.target !== e.currentTarget) return;
                    e.preventDefault();
                    handleDropIntoDirectory('');
                  }}
                  className="flex-1 min-h-0 overflow-y-auto space-y-0.5 pr-0.5"
                >
                  {fileTree.length > 0 ? (
                    renderTreeNodes(fileTree)
                  ) : (
                    <div className="px-2 py-2 text-[11px] text-zinc-400">
                      {effectiveExplorerScope === 'assets'
                        ? 'No matching project assets.'
                        : 'No matching files.'}
                    </div>
                  )}
                </div>
              </div>
            ) : !creatingFile && !creatingFolder ? (
              <div className="px-1 pt-2 pb-3 space-y-3">
                <div className="px-2 space-y-0.5">
                  <p className="text-xs font-medium text-zinc-900 dark:text-zinc-100">
                    No files yet
                  </p>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-relaxed">
                    Drop files here or create one below.
                  </p>
                </div>
                <div className="space-y-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setCreatingFolder(false);
                      setCreatingFile(true);
                      setNewFilename('index.html');
                    }}
                    className="group w-full flex items-center gap-2.5 h-8 px-2 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.06] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <FilePlus className="w-3.5 h-3.5 text-zinc-400 dark:text-zinc-500 group-hover:text-zinc-700 dark:group-hover:text-zinc-200 transition-colors shrink-0" />
                    <span>New File</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCreatingFile(false);
                      setCreatingFolder(true);
                      setNewFolderName('');
                    }}
                    className="group w-full flex items-center gap-2.5 h-8 px-2 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.06] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <FolderPlus className="w-3.5 h-3.5 text-zinc-400 dark:text-zinc-500 group-hover:text-zinc-700 dark:group-hover:text-zinc-200 transition-colors shrink-0" />
                    <span>New Folder</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setBulkStructureBaseDir('');
                      setBulkStructureOpen(true);
                    }}
                    className="group w-full flex items-center gap-2.5 h-8 px-2 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.06] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <FolderTree className="w-3.5 h-3.5 text-zinc-400 dark:text-zinc-500 group-hover:text-zinc-700 dark:group-hover:text-zinc-200 transition-colors shrink-0" />
                    <span>Bulk Create</span>
                  </button>
                </div>
              </div>
            ) : null}
            </div>
          </div>

          {/* Collapsible Sidebar Footer */}
          <div
            className={`border-t shrink-0 ${
              isBlackSurface
                ? 'border-zinc-200/80 dark:border-white/[0.08] bg-[#FAFAFA] dark:bg-[#050506]'
                : 'border-zinc-200/80 dark:border-zinc-800/80 bg-[#FAFAFA] dark:bg-[#09090B]'
            }`}
          >
            <button
              type="button"
              onClick={toggleSidebarActions}
              aria-expanded={sidebarActionsOpen}
              title={sidebarActionsOpen ? 'Hide quick actions' : 'Show quick actions'}
              className="w-full h-8 px-3 flex items-center justify-between text-[11px] font-medium text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-200/40 dark:hover:bg-white/[0.04] transition-colors cursor-pointer"
            >
              <span>Quick Actions</span>
              <span className="inline-flex items-center gap-1 text-[10px] text-zinc-400 dark:text-zinc-500">
                <span>{sidebarActionsOpen ? 'Hide' : 'Show'}</span>
                {sidebarActionsOpen ? (
                  <ChevronDown className="w-3.5 h-3.5" />
                ) : (
                  <ChevronUp className="w-3.5 h-3.5" />
                )}
              </span>
            </button>

            {sidebarActionsOpen && (
              <div className="px-2.5 pb-2.5 pt-1 space-y-1.5">
                {hasTreeEntries && !isCollabReadOnly && (
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setAddFilesTargetDir('');
                        addFilesInputRef.current?.click();
                      }}
                      className="flex items-center justify-center gap-1 h-7.5 px-1.5 text-[11px] font-medium text-zinc-700 dark:text-zinc-200 bg-white dark:bg-zinc-900 border border-zinc-200/90 dark:border-zinc-800 hover:bg-zinc-100/70 dark:hover:bg-zinc-800 rounded-lg cursor-pointer transition-all duration-150 whitespace-nowrap active:scale-[0.98]"
                      title="Add files into the open project"
                    >
                      <FilePlus className="w-3 h-3 text-blue-600 dark:text-blue-400 shrink-0" />
                      <span>Add Files</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAddFilesTargetDir('');
                        addFolderInputRef.current?.click();
                      }}
                      className="flex items-center justify-center gap-1 h-7.5 px-1.5 text-[11px] font-medium text-zinc-700 dark:text-zinc-200 bg-white dark:bg-zinc-900 border border-zinc-200/90 dark:border-zinc-800 hover:bg-zinc-100/70 dark:hover:bg-zinc-800 rounded-lg cursor-pointer transition-all duration-150 whitespace-nowrap active:scale-[0.98]"
                      title="Add a folder into the open project"
                    >
                      <FolderPlus className="w-3 h-3 text-blue-600 dark:text-blue-400 shrink-0" />
                      <span>Add Folder</span>
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => openNewProjectModal('fresh')}
                  className="w-full flex items-center justify-center gap-1.5 h-8 px-2.5 text-xs font-medium text-white bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200 rounded-lg cursor-pointer transition-all duration-150 whitespace-nowrap shadow-2xs active:scale-[0.985]"
                  title="Create a fresh project or upload a folder, files, or .zip archive"
                >
                  <Plus className="w-3.5 h-3.5 shrink-0" />
                  <span>New Project</span>
                </button>

                <button
                  type="button"
                  onClick={() => guardUnsavedAction({ kind: 'open_import_github' })}
                  className="w-full flex items-center justify-center gap-1.5 h-7.5 px-2.5 text-[11px] font-medium text-zinc-700 dark:text-zinc-200 bg-white dark:bg-zinc-900 border border-zinc-200/90 dark:border-zinc-800 hover:bg-zinc-100/70 dark:hover:bg-zinc-800 rounded-lg cursor-pointer transition-all duration-150 whitespace-nowrap active:scale-[0.985]"
                >
                  <GitHubLogo className="w-3.5 h-3.5 text-zinc-600 dark:text-zinc-300 shrink-0" />
                  <span>Import from GitHub</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setNpmInitialCategory('all');
                    setNpmInitialQuery('');
                    setNpmModalOpen(true);
                  }}
                  title="Browse libraries, download offline modules, or insert straight into preview"
                  className="w-full flex items-center justify-center gap-1.5 h-7.5 px-2.5 text-[11px] font-medium text-zinc-700 dark:text-zinc-200 bg-white dark:bg-zinc-900 border border-zinc-200/90 dark:border-zinc-800 hover:bg-zinc-100/70 dark:hover:bg-zinc-800 rounded-lg cursor-pointer transition-all duration-150 whitespace-nowrap active:scale-[0.985]"
                >
                  <Package className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>Add Module / Library</span>
                </button>
              </div>
            )}
          </div>
          <div
            onPointerDown={handleStartSidebarResize}
            title="Drag to resize file explorer"
            className="hidden lg:block absolute top-0 bottom-0 -right-0.5 w-1.5 cursor-col-resize hover:bg-blue-500/35 active:bg-blue-500/50 transition-colors z-10"
          />
        </aside>
        )}

        {/* Center Pane: Code Editor (shown in Code or Split view) */}
        {(viewMode === 'code' || viewMode === 'split') && (
          <div
            ref={editorPaneRef}
            onContextMenu={(e) => {
              e.preventDefault();
              e.stopPropagation();
              const isCodeMode = Boolean(activeFile);
              const ta =
                (e.target as HTMLElement | null)?.closest('textarea') ||
                editorPaneRef.current?.querySelector('textarea') ||
                null;
              const selStart = ta ? ta.selectionStart ?? 0 : 0;
              const selEnd = ta ? ta.selectionEnd ?? 0 : 0;
              const selectedText =
                ta && selEnd > selStart
                  ? ta.value.slice(selStart, selEnd)
                  : window.getSelection()?.toString() || '';
              const menuW = 208;
              const menuH = isCodeMode ? 372 : 268;
              const x = Math.max(8, Math.min(e.clientX, window.innerWidth - menuW - 8));
              const y = Math.max(8, Math.min(e.clientY, window.innerHeight - menuH - 8));
              clearSubmenuTimer();
              setPersonaliseSubmenuOpen(false);
              setCodeColorSubmenuOpen(false);
              setSubmenuPinned(null);
              setCodeContextMenu({
                x,
                y,
                mode: isCodeMode ? 'code' : 'workspace',
                selectionStart: selStart,
                selectionEnd: selEnd,
                selectedText,
                editorTextarea: ta,
              });
            }}
            className={`flex-1 min-w-0 ${
              viewMode === 'split'
                ? `lg:w-[48%] border-b lg:border-b-0 lg:border-r ${
                    isBlackSurface ? 'border-zinc-200 dark:border-white/[0.08]' : 'border-zinc-200 dark:border-zinc-800'
                  }`
                : 'w-full'
            } min-h-[420px] lg:min-h-0 flex flex-col overflow-hidden ${
              isBlackSurface ? 'bg-white dark:bg-black' : 'bg-white dark:bg-zinc-900'
            }`}
          >
            {activeFile ? (
              <>
                <div
                  className={`h-10 border-b flex items-stretch justify-between gap-2 min-w-0 shrink-0 ${
                    isBlackSurface
                      ? 'border-zinc-200/80 dark:border-white/[0.08] bg-[#FAFAFA] dark:bg-[#050506]'
                      : 'border-zinc-200/80 dark:border-zinc-800/80 bg-[#FAFAFA] dark:bg-[#09090B]'
                  }`}
                >
                  <div className="flex items-stretch flex-1 min-w-0 overflow-x-auto">
                    {openTabs.map((tabPath) => {
                      const base = tabPath.split('/').pop() || tabPath;
                      const isTabActive = activeFilePath === tabPath;
                      if (renamingTabPath === tabPath) {
                        return (
                          <form
                            key={`tab-rename-${tabPath}`}
                            onSubmit={handleConfirmTabRename}
                            className="inline-flex items-center gap-1.5 px-3 border-r border-zinc-200/70 dark:border-zinc-800/70 bg-white dark:bg-zinc-900 shrink-0"
                          >
                            <LanguageFileIcon language={tabRenameValue || base} className="w-3.5 h-3.5 shrink-0" />
                            <input
                              type="text"
                              autoFocus
                              value={tabRenameValue}
                              onChange={(e) => setTabRenameValue(e.target.value)}
                              onBlur={() => setRenamingTabPath(null)}
                              onKeyDown={(e) => {
                                if (e.key === 'Escape') setRenamingTabPath(null);
                              }}
                              aria-label="Rename active file"
                              className="w-28 px-1.5 py-0.5 text-xs font-mono bg-zinc-50 dark:bg-zinc-950 border border-blue-600 rounded text-zinc-950 dark:text-zinc-100 focus:outline-none"
                            />
                            <button
                              type="submit"
                              onMouseDown={(e) => e.preventDefault()}
                              className="px-2 py-0.5 text-[11px] font-medium text-white bg-blue-600 hover:bg-blue-700 rounded cursor-pointer"
                            >
                              OK
                            </button>
                          </form>
                        );
                      }
                      return (
                        <div
                          key={tabPath}
                          onClick={() => setActiveFilePath(tabPath)}
                          onDoubleClick={(e) => {
                            e.stopPropagation();
                            if (isCollabReadOnly) return;
                            setRenamingTabPath(tabPath);
                            setTabRenameValue(base);
                          }}
                          role="tab"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setActiveFilePath(tabPath);
                            }
                          }}
                          title={isCollabReadOnly ? tabPath : `${tabPath} (double-click to rename)`}
                          className={`group inline-flex items-center gap-2 px-3.5 text-xs font-mono border-r border-zinc-200/60 dark:border-zinc-800/70 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                            isTabActive
                              ? `${
                                  isBlackSurface ? 'bg-white dark:bg-black' : 'bg-white dark:bg-zinc-900'
                                } text-zinc-950 dark:text-zinc-50 font-medium shadow-[inset_0_2px_0_0_#2563eb]`
                              : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200 hover:bg-zinc-100/70 dark:hover:bg-zinc-900/50'
                          }`}
                        >
                          <LanguageFileIcon language={base} className="w-3.5 h-3.5 shrink-0" />
                          <span>{base}</span>
                          {(() => {
                            const tabDiff = summarizeFileLiveDiff(liveDiffsByPath[tabPath]);
                            if (
                              tabDiff.totalLinesHighlighted === 0 &&
                              tabDiff.deletedLineCount === 0
                            ) {
                              return null;
                            }
                            const primaryColor = tabDiff.authors[0]?.color || '#2563eb';
                            return (
                              <span
                                title={`Collaborator live diff: +${tabDiff.addedCount} ~${tabDiff.modifiedCount} -${tabDiff.deletedLineCount}`}
                                className="inline-flex items-center gap-1 text-[10px] tabular-nums shrink-0"
                              >
                                <span
                                  className="w-1.5 h-1.5 rounded-xs shrink-0"
                                  style={{ backgroundColor: primaryColor }}
                                />
                                {tabDiff.addedCount > 0 && (
                                  <span className="text-emerald-600 dark:text-emerald-400">
                                    +{tabDiff.addedCount}
                                  </span>
                                )}
                                {tabDiff.modifiedCount > 0 && (
                                  <span className="text-amber-600 dark:text-amber-400">
                                    ~{tabDiff.modifiedCount}
                                  </span>
                                )}
                              </span>
                            );
                          })()}
                          {unsavedPaths.includes(tabPath) && (
                            <span
                              title="Unsaved changes"
                              aria-label="Unsaved changes"
                              className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0"
                            />
                          )}
                          {isTabActive && !isCollabReadOnly && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setRenamingTabPath(tabPath);
                                setTabRenameValue(base);
                              }}
                              title="Rename file"
                              aria-label={`Rename ${base}`}
                              className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 transition-opacity cursor-pointer"
                            >
                              <Pencil className="w-2.5 h-2.5" />
                            </button>
                          )}
                          {openTabs.length > 1 && (
                            <button
                              type="button"
                              onClick={(e) => handleCloseTab(tabPath, e)}
                              aria-label={`Close ${base}`}
                              className="p-0.5 rounded hover:bg-zinc-200/70 dark:hover:bg-zinc-800 text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex items-center gap-1.5 px-2.5 shrink-0">
                    {otherOnlinePresence
                      .filter((p) => p.activeFilePath === activeFile.path)
                      .slice(0, 2)
                      .map((p) => (
                        <span
                          key={`tab-presence-${p.userId}`}
                          className="hidden md:inline-flex items-center gap-1.5 px-2 py-0.5 text-[11px] text-zinc-600 dark:text-zinc-300 bg-zinc-100 dark:bg-zinc-900 rounded"
                        >
                          <span
                            style={{ backgroundColor: p.color }}
                            className="w-1.5 h-1.5 rounded-full shrink-0"
                          />
                          <span>
                            {p.displayName} {p.isEditing ? 'editing' : 'viewing'}
                          </span>
                        </span>
                      ))}
                    {activeFile &&
                      !activeFile.isBinary &&
                      (() => {
                        const runnable = detectExecutableLanguage(activeFile.path);
                        if (!runnable) return null;
                        const fileNameOnly = activeFile.path.split('/').pop() || activeFile.path;
                        return isRunningNodeFile ? (
                          <button
                            type="button"
                            onClick={handleStopRunningCode}
                            title="Cancel running execution"
                            className="inline-flex items-center gap-1.5 h-6 px-2.5 text-[11px] font-medium text-zinc-900 dark:text-zinc-100 bg-zinc-100 dark:bg-zinc-900 hover:bg-zinc-200 dark:hover:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                          >
                            <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                            <span>Stop</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void handleRunActiveNodeFile(activeFile.path)}
                            title={`Run ${fileNameOnly} (${runnable.label})`}
                            className="inline-flex items-center gap-1.5 h-6 px-2.5 text-[11px] font-medium text-white bg-zinc-950 hover:bg-zinc-800 dark:text-zinc-950 dark:bg-white dark:hover:bg-zinc-200 rounded-md shadow-2xs transition-colors whitespace-nowrap cursor-pointer"
                          >
                            <Play className="w-2.5 h-2.5 fill-current shrink-0" />
                            <span>Run</span>
                          </button>
                        );
                      })()}
                    {viewMode === 'code' && (
                      <button
                        type="button"
                        onClick={() => setConsoleOpen((v) => !v)}
                        title={consoleOpen ? 'Hide Terminal' : 'Show Terminal'}
                        aria-label="Toggle terminal"
                        aria-pressed={consoleOpen}
                        className={`inline-flex items-center gap-1.5 h-6 px-2 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                          consoleOpen
                            ? 'bg-zinc-950 text-white dark:bg-white dark:text-zinc-950'
                            : 'text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200/60 dark:hover:bg-zinc-800'
                        }`}
                      >
                        <Terminal className="w-3 h-3 shrink-0" />
                        <span className="hidden sm:inline">Terminal</span>
                      </button>
                    )}
                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        disabled={!canUndoActiveFile}
                        onClick={() => void handleUndoActiveFile()}
                        title="Undo change (Ctrl/Cmd + Z)"
                        aria-label="Undo change"
                        className="p-1.5 text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 hover:bg-zinc-200/60 dark:hover:bg-zinc-800 rounded transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed disabled:hover:bg-transparent"
                      >
                        <Undo2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={!canRedoActiveFile}
                        onClick={() => void handleRedoActiveFile()}
                        title="Redo change (Ctrl/Cmd + Shift + Z)"
                        aria-label="Redo change"
                        className="p-1.5 text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 hover:bg-zinc-200/60 dark:hover:bg-zinc-800 rounded transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed disabled:hover:bg-transparent"
                      >
                        <Redo2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>

                <FindReplaceBar
                  isOpen={findReplaceOpen}
                  showReplace={findReplaceShowReplace}
                  onToggleReplace={() => setFindReplaceShowReplace((v) => !v)}
                  scope={findReplaceScope}
                  onScopeChange={setFindReplaceScope}
                  findQuery={findQuery}
                  onFindQueryChange={setFindQuery}
                  replaceQuery={replaceQuery}
                  onReplaceQueryChange={setReplaceQuery}
                  options={findOptions}
                  onToggleOption={(key) =>
                    setFindOptions((prev) => ({ ...prev, [key]: !prev[key] }))
                  }
                  regexError={
                    findReplaceScope === 'file' ? activeFileSearch.error : projectSearch.error
                  }
                  activeFileMatches={activeFileSearch.matches}
                  activeMatchIndex={clampedActiveMatchIndex}
                  onPrevMatch={handlePrevMatch}
                  onNextMatch={handleNextMatch}
                  onReplaceCurrent={handleReplaceCurrent}
                  onReplaceAllInFile={handleReplaceAllInFile}
                  projectResults={projectSearch.results}
                  totalProjectMatches={projectSearch.totalMatches}
                  onSelectProjectMatch={handleSelectProjectMatch}
                  onReplaceInProjectFile={handleReplaceInProjectFile}
                  onReplaceAllInProject={handleReplaceAllInProject}
                  isReadOnly={isCollabReadOnly}
                  hasActiveTextFile={Boolean(activeFile && !activeFile.isBinary)}
                  onOpenCodeSwap={(pasted) => {
                    setFindReplaceOpen(false);
                    setCodeSwapPrefillFind(pasted || '');
                    setCodeSwapOpen(true);
                  }}
                  onClose={() => setFindReplaceOpen(false)}
                />

                {activeFile.isBinary ? (
                  (() => {
                    const mime = (activeFile.mimeType || '').toLowerCase();
                    const isVideoAsset =
                      mime.startsWith('video/') || ASSET_VIDEO_EXT_REGEX.test(activeFile.path);
                    const isAudioAsset =
                      mime.startsWith('audio/') || ASSET_AUDIO_EXT_REGEX.test(activeFile.path);
                    const is3DAsset =
                      mime.startsWith('model/') || ASSET_3D_EXT_REGEX.test(activeFile.path);
                    const isImageAsset =
                      !isVideoAsset &&
                      !isAudioAsset &&
                      !is3DAsset &&
                      (mime.startsWith('image/') || ASSET_IMAGE_EXT_REGEX.test(activeFile.path));
                    const altLabel =
                      activeFile.path.split('/').pop()?.replace(/\.[^.]+$/, '') || 'asset';
                    const binaryByteSize = (() => {
                      if (!activeFile.dataUrl) return 0;
                      const comma = activeFile.dataUrl.indexOf(',');
                      if (comma === -1) return 0;
                      const b64 = activeFile.dataUrl.slice(comma + 1);
                      const padding = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
                      return Math.max(0, Math.floor((b64.length * 3) / 4) - padding);
                    })();
                    const formattedSize =
                      binaryByteSize >= 1_048_576
                        ? `${(binaryByteSize / 1_048_576).toFixed(2)} MB`
                        : binaryByteSize >= 1024
                          ? `${(binaryByteSize / 1024).toFixed(1)} KB`
                          : binaryByteSize > 0
                            ? `${binaryByteSize} B`
                            : 'Payload missing';

                    const isWeb3DInspectable =
                      is3DAsset && /\.(glb|gltf|obj|stl)$/i.test(activeFile.path);

                    return (
                      <div
                        className={`flex-1 flex items-center justify-center p-6 overflow-y-auto ${
                          isBlackSurface ? 'bg-zinc-50 dark:bg-black' : 'bg-zinc-50 dark:bg-zinc-950'
                        }`}
                      >
                        <div
                          className={
                            isWeb3DInspectable
                              ? 'max-w-4xl w-full bg-white dark:bg-[#09090b] border border-zinc-200 dark:border-white/[0.1] rounded-xl overflow-hidden text-left'
                              : 'max-w-md w-full bg-white dark:bg-[#08080a] border border-zinc-200 dark:border-white/[0.1] rounded-xl p-5 sm:p-6 text-center space-y-4'
                          }
                        >
                          {activeFile.dataUrl && isImageAsset ? (
                            <div className="p-4 rounded-lg border border-zinc-200/80 dark:border-white/[0.08] bg-[linear-gradient(45deg,#f4f4f5_25%,transparent_25%,transparent_75%,#f4f4f5_75%,#f4f4f5),linear-gradient(45deg,#f4f4f5_25%,transparent_25%,transparent_75%,#f4f4f5_75%,#f4f4f5)] dark:bg-[linear-gradient(45deg,#18181b_25%,transparent_25%,transparent_75%,#18181b_75%,#18181b),linear-gradient(45deg,#18181b_25%,transparent_25%,transparent_75%,#18181b_75%,#18181b)] bg-[length:16px_16px] bg-[position:0_0,8px_8px]">
                              <img
                                src={activeFile.dataUrl}
                                alt={activeFile.path}
                                className="max-h-64 mx-auto rounded object-contain"
                              />
                            </div>
                          ) : activeFile.dataUrl && isVideoAsset ? (
                            <video
                              src={activeFile.dataUrl}
                              controls
                              className="w-full max-h-64 rounded-lg bg-black border border-zinc-200/80 dark:border-white/[0.08]"
                            />
                          ) : activeFile.dataUrl && isAudioAsset ? (
                            <div className="p-4 rounded-lg border border-zinc-200/80 dark:border-white/[0.08] bg-zinc-50 dark:bg-black">
                              <audio src={activeFile.dataUrl} controls className="w-full" />
                            </div>
                          ) : isWeb3DInspectable ? (
                            <Suspense fallback={null}>
                              <GlbViewportCard file={activeFile} />
                            </Suspense>
                          ) : is3DAsset ? (
                            <div className="p-5 rounded-lg border border-zinc-200/80 dark:border-white/[0.08] bg-zinc-50 dark:bg-black/60 flex flex-col items-center gap-2">
                              <div className="w-10 h-10 rounded-lg border border-zinc-200 dark:border-white/[0.1] bg-white dark:bg-white/[0.04] flex items-center justify-center text-zinc-500 dark:text-zinc-400">
                                <Box className="w-4 h-4" />
                              </div>
                              <div className="text-xs font-medium text-zinc-900 dark:text-zinc-100">
                                3D Model Binary Asset
                              </div>
                              <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                                {activeFile.dataUrl
                                  ? 'Binary payload loaded and served automatically by Local HTTP Server & Preview.'
                                  : 'Binary bytes missing. Re-upload this file to serve it.'}
                              </div>
                            </div>
                          ) : null}
                          <div
                            className={
                              isWeb3DInspectable
                                ? 'px-5 py-3.5 border-t border-zinc-200 dark:border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-3'
                                : 'space-y-4'
                            }
                          >
                            <div className={isWeb3DInspectable ? 'min-w-0 space-y-0.5' : 'space-y-1'}>
                              <div className="text-[13px] font-mono font-medium text-zinc-950 dark:text-zinc-100 truncate">
                                {activeFile.path}
                              </div>
                              <div className="text-[11.5px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                                {isWeb3DInspectable
                                  ? `${activeFile.mimeType || 'application/octet-stream'} · ${formattedSize}`
                                  : `${activeFile.mimeType || 'application/octet-stream'} · ${formattedSize} · Saved in IndexedDB & bundled on export`}
                              </div>
                            </div>
                            <div
                              className={
                                isWeb3DInspectable
                                  ? 'flex items-center gap-2 shrink-0 flex-wrap'
                                  : 'flex flex-wrap items-center justify-center gap-2 pt-1'
                              }
                            >
                              <button
                                type="button"
                                onClick={async () => {
                                  await navigator.clipboard.writeText(activeFile.path);
                                  onNotify(`Copied path: ${activeFile.path}`);
                                }}
                                className="h-8 inline-flex items-center gap-1.5 px-3 text-xs font-medium text-zinc-700 dark:text-zinc-200 bg-white dark:bg-white/[0.04] hover:bg-zinc-100 dark:hover:bg-white/[0.08] border border-zinc-200 dark:border-white/[0.1] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                              >
                                <Copy className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400" strokeWidth={1.75} />
                                <span>Copy Path</span>
                              </button>
                              {activeFile.dataUrl && (
                                <a
                                  href={activeFile.dataUrl}
                                  download={activeFile.path.split('/').pop() || 'asset'}
                                  className="h-8 inline-flex items-center gap-1.5 px-3 text-xs font-medium text-zinc-700 dark:text-zinc-200 bg-white dark:bg-white/[0.04] hover:bg-zinc-100 dark:hover:bg-white/[0.08] border border-zinc-200 dark:border-white/[0.1] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                                >
                                  <Download className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400" strokeWidth={1.75} />
                                  <span>Download</span>
                                </a>
                              )}
                              {activeFile.dataUrl && is3DAsset && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const snippet = `new GLTFLoader().load('./${activeFile.path}', (gltf) => {\n  scene.add(gltf.scene);\n});`;
                                    await navigator.clipboard.writeText(snippet);
                                    onNotify('Copied GLTFLoader snippet');
                                  }}
                                  className="h-8 inline-flex items-center gap-1.5 px-3.5 text-xs font-medium text-white bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                                >
                                  <Code2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                                  <span>Copy GLTFLoader</span>
                                </button>
                              )}
                            {activeFile.dataUrl && (isImageAsset || isVideoAsset || isAudioAsset) && (
                              <button
                                type="button"
                                onClick={async () => {
                                  const tag = isVideoAsset
                                    ? `<video src="${activeFile.path}" controls></video>`
                                    : isAudioAsset
                                      ? `<audio src="${activeFile.path}" controls></audio>`
                                      : `<img src="${activeFile.path}" alt="${altLabel}" />`;
                                  await navigator.clipboard.writeText(tag);
                                  onNotify(
                                    isVideoAsset
                                      ? 'Copied <video> tag'
                                      : isAudioAsset
                                        ? 'Copied <audio> tag'
                                        : 'Copied <img> tag',
                                  );
                                }}
                                  className="h-8 inline-flex items-center gap-1.5 px-3.5 text-xs font-medium text-white bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                                >
                                  <Code2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                                  <span>
                                    {isVideoAsset
                                      ? 'Copy <video>'
                                      : isAudioAsset
                                        ? 'Copy <audio>'
                                        : 'Copy <img>'}
                                  </span>
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })()
                ) : (
                  <CodeEditor
                    value={activeFile.content}
                    onChange={handleUpdateActiveFileContent}
                    fileName={activeFile.path}
                    languageHint={languageFromFilePath(activeFile.path).language}
                    placeholder={`Edit ${activeFile.path}...`}
                    ariaLabel={`Edit ${activeFile.path}`}
                    readOnly={isCollabReadOnly}
                    liveDiff={liveDiffsByPath[activeFile.path]}
                    onClearLiveDiff={() => {
                      const pathToClear = activeFile.path;
                      setLiveDiffsByPath((prev) => {
                        if (!(pathToClear in prev)) return prev;
                        const next = { ...prev };
                        delete next[pathToClear];
                        return next;
                      });
                    }}
                    focusLineRequest={
                      focusLineRequest && focusLineRequest.path === activeFile.path
                        ? {
                            line: focusLineRequest.line,
                            column: focusLineRequest.column,
                            tone: focusLineRequest.tone,
                            nonce: focusLineRequest.nonce,
                          }
                        : null
                    }
                    searchMatches={
                      findReplaceOpen ? activeFileSearch.matches : undefined
                    }
                    activeSearchMatchIndex={
                      findReplaceOpen ? clampedActiveMatchIndex : -1
                    }
                    focusSearchRequest={
                      focusSearchRequest && focusSearchRequest.path === activeFile.path
                        ? {
                            line: focusSearchRequest.line,
                            start: focusSearchRequest.start,
                            end: focusSearchRequest.end,
                            focusTextarea: focusSearchRequest.focusTextarea,
                            nonce: focusSearchRequest.nonce,
                          }
                        : null
                    }
                    onUndo={handleUndoActiveFile}
                    onRedo={handleRedoActiveFile}
                    pitchBlack={isBlackSurface}
                    colorTemplate={codeColorTemplate}
                    className="flex-1 min-h-0"
                    minHeightClass="min-h-0"
                  />
                )}
              </>
            ) : (
              <div
                className={`flex-1 flex items-center justify-center p-6 ${
                  isBlackSurface ? 'bg-zinc-50/50 dark:bg-black' : 'bg-zinc-50/50 dark:bg-zinc-950/50'
                }`}
              >
                <div className="max-w-sm w-full text-center space-y-4">
                  <div className="w-10 h-10 rounded-lg bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 flex items-center justify-center mx-auto">
                    <Code2 className="w-5 h-5 text-zinc-600 dark:text-zinc-300" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-sm font-semibold text-zinc-950 dark:text-zinc-100">
                      No file selected
                    </h3>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      Upload your project folder, files, or a .ZIP archive, or create a new file to start editing.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => folderInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md cursor-pointer"
                    >
                      <FolderUp className="w-3.5 h-3.5" />
                      <span>Upload Folder</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAddFilesTargetDir('');
                        addFilesInputRef.current?.click();
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-800 dark:text-zinc-200 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800 rounded-md cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Add Files</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCreatingFolder(false);
                        setCreatingFile(true);
                        setNewFilename('index.html');
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-800 dark:text-zinc-200 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800 rounded-md cursor-pointer"
                    >
                      <FilePlus className="w-3.5 h-3.5" />
                      <span>New File</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCreatingFile(false);
                        setCreatingFolder(true);
                        setNewFolderName('');
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-800 dark:text-zinc-200 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800 rounded-md cursor-pointer"
                    >
                      <FolderPlus className="w-3.5 h-3.5" />
                      <span>New Folder</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
            {consoleOpen &&
              terminalDock === 'bottom' &&
              viewMode === 'code' &&
              !previewFullscreen && (
                <TerminalPanel
                  mode="bottom"
                  onChangeMode={selectTerminalDock}
                  onClose={() => setConsoleOpen(false)}
                  logs={consoleLogs}
                  onClear={() => setConsoleLogs([])}
                  onNotify={onNotify}
                  isBlackSurface={isBlackSurface}
                  isRunning={isRunningNodeFile}
                  activeRunSessionId={activeRunSessionId}
                  cwd={terminalCwd}
                  commandHistory={terminalHistory}
                  autocompletePaths={terminalAutocompletePaths}
                  quickCommands={terminalQuickCommands}
                  onRunCommand={(cmd) => void handleRunTerminalCommand(cmd)}
                  showStdinInput={showStdinInput}
                  onToggleStdinInput={() => setShowStdinInput((v) => !v)}
                  runStdin={runStdin}
                  onChangeRunStdin={setRunStdin}
                  liveStdinInput={liveStdinInput}
                  onChangeLiveStdinInput={setLiveStdinInput}
                  liveStdinSentEof={liveStdinSentEof}
                  onSendLiveInput={() => void handleSendLiveInput()}
                  onSendLiveEof={() => void handleSendLiveEof()}
                  onStopRunning={handleStopRunningCode}
                  scrollContainerRef={consoleScrollRef}
                  liveInputRef={liveStdinInputRef}
                  workspaceFilePaths={workspaceFilePaths}
                  onJumpToLocation={(file, line, column) =>
                    handleJumpToCodeLocation(file, line, column, 'error')
                  }
                />
              )}
          </div>
        )}

        {/* Right Pane: Framed Browser Preview (shown in Preview, Split, or Fullscreen) */}
        {(viewMode === 'preview' || viewMode === 'split' || previewFullscreen) && (
          <div
            className={
              previewFullscreen
                ? `fixed inset-0 z-50 flex flex-col ${
                    isBlackSurface ? 'bg-[#F4F4F5] dark:bg-black' : 'bg-[#F4F4F5] dark:bg-[#0B0B0F]'
                  }`
                : `flex-1 min-w-0 ${
                    viewMode === 'split' ? 'lg:w-[52%]' : 'w-full'
                  } min-h-[420px] lg:min-h-0 flex flex-col overflow-hidden ${
                    isBlackSurface ? 'bg-[#F4F4F5] dark:bg-black' : 'bg-[#F4F4F5] dark:bg-[#0B0B0F]'
                  }`
            }
          >
            <div
              className={`h-10 px-3.5 border-b flex items-center justify-between gap-3 min-w-0 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden shrink-0 ${
                isBlackSurface
                  ? 'border-zinc-200/80 dark:border-white/[0.08] bg-[#FAFAFA] dark:bg-[#050506]'
                  : 'border-zinc-200/80 dark:border-zinc-800/80 bg-[#FAFAFA] dark:bg-[#09090B]'
              }`}
            >
              <div className="flex items-center gap-2 flex-1 min-w-[96px] overflow-hidden">
                {previewHistory.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const prevPage = previewHistory[previewHistory.length - 1];
                      setPreviewHistory((prev) => prev.slice(0, -1));
                      setPreviewEntryPath(prevPage);
                      setPreviewHash('');
                    }}
                    title="Back to previous page"
                    aria-label="Back to previous page"
                    className="p-1.5 rounded-md hover:bg-zinc-200/60 dark:hover:bg-zinc-800 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200 cursor-pointer shrink-0 transition-colors"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                )}
                {previewEntries.length > 1 && !Object.values(deployments)[0]?.liveUrl ? (
                  <div
                    className={`flex items-center gap-1.5 h-7 px-2 rounded-lg border text-[11px] font-mono min-w-0 max-w-[260px] w-full overflow-hidden ${
                      isBlackSurface
                        ? 'bg-white dark:bg-[#0D0D10] border-zinc-200 dark:border-white/[0.1] text-zinc-600 dark:text-zinc-300'
                        : 'bg-white dark:bg-zinc-900 border-zinc-200/80 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300'
                    }`}
                  >
                    <Globe className="w-3 h-3 text-zinc-400 shrink-0" />
                    <select
                      value={activePreviewPath || ''}
                      onChange={(e) => {
                        const nextPath = e.target.value;
                        if (nextPath && nextPath !== activePreviewPath) {
                          setPreviewHistory((prev) =>
                            activePreviewPath ? [...prev, activePreviewPath] : prev,
                          );
                          setPreviewEntryPath(nextPath);
                          setPreviewHash('');
                        }
                      }}
                      aria-label="Switch preview page"
                      className="flex-1 min-w-0 w-full bg-transparent text-[11px] font-mono text-zinc-700 dark:text-zinc-200 outline-none cursor-pointer truncate pr-1"
                    >
                      {previewEntries.map((page) => (
                        <option
                          key={page.path}
                          value={page.path}
                          className="bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100"
                        >
                          /{page.path}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div
                    title={
                      Object.values(deployments)[0]?.liveUrl ||
                      `/${activePreviewPath || 'index.html'}`
                    }
                    className={`flex items-center gap-1.5 h-7 px-2.5 rounded-lg border text-[11px] font-mono min-w-0 max-w-[280px] overflow-hidden ${
                      isBlackSurface
                        ? 'bg-white dark:bg-[#0D0D10] border-zinc-200 dark:border-white/[0.1] text-zinc-600 dark:text-zinc-300'
                        : 'bg-white dark:bg-zinc-900 border-zinc-200/80 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300'
                    }`}
                  >
                    <Globe className="w-3 h-3 text-zinc-400 shrink-0" />
                    <span className="min-w-0 truncate">
                      {Object.values(deployments)[0]?.liveUrl ||
                        `/${activePreviewPath || 'index.html'}`}
                    </span>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {isBundlingPreview && (
                  <span className="text-[11px] font-mono text-blue-600 dark:text-blue-400 whitespace-nowrap shrink-0">
                    Bundling...
                  </span>
                )}
                {!isBundlingPreview && previewBundleErrors.length > 0 && (() => {
                  const firstErr = previewBundleErrors[0];
                  const canJump = Boolean(firstErr.file && firstErr.file !== 'bundler');
                  return (
                    <button
                      type="button"
                      onClick={() => {
                        if (canJump) {
                          handleJumpToCodeLocation(firstErr.file, firstErr.line, firstErr.column, 'error');
                        } else {
                          lastBundleResultRef.current = null;
                          setPreviewBundleErrors([]);
                          setPreviewNonce((n) => n + 1);
                        }
                      }}
                      title={
                        canJump
                          ? `Jump to ${firstErr.file}:${firstErr.line}:${firstErr.column}`
                          : 'Retry preview build'
                      }
                      className="inline-flex items-center gap-1 h-6 px-2 rounded-md border border-red-300 dark:border-red-500/40 bg-red-50 dark:bg-red-500/15 text-[11px] font-mono font-medium text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-500/25 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <span>
                        {previewBundleErrors.length === 1
                          ? canJump
                            ? `${firstErr.file.split('/').pop()}:${firstErr.line}`
                            : 'Retry build'
                          : `${previewBundleErrors.length} errors`}
                      </span>
                    </button>
                  );
                })()}
                <div
                  className={`inline-flex items-center h-7 p-0.5 rounded-lg border shrink-0 ${
                    isBlackSurface
                      ? 'bg-zinc-100/90 dark:bg-white/[0.04] border-zinc-200 dark:border-white/[0.1]'
                      : 'bg-zinc-100/90 dark:bg-zinc-900 border-zinc-200/70 dark:border-zinc-800'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setViewport('desktop')}
                    title="Desktop (100%)"
                    aria-label="Desktop preview"
                    className={`h-full px-1.5 rounded-md cursor-pointer transition-colors inline-flex items-center justify-center ${
                      viewport === 'desktop'
                        ? isBlackSurface
                          ? 'bg-white dark:bg-white/[0.12] text-zinc-950 dark:text-white shadow-2xs'
                          : 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-100 shadow-2xs'
                        : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
                    }`}
                  >
                    <Monitor className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewport('tablet')}
                    title="Tablet (768px)"
                    aria-label="Tablet preview"
                    className={`h-full px-1.5 rounded-md cursor-pointer transition-colors inline-flex items-center justify-center ${
                      viewport === 'tablet'
                        ? isBlackSurface
                          ? 'bg-white dark:bg-white/[0.12] text-zinc-950 dark:text-white shadow-2xs'
                          : 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-100 shadow-2xs'
                        : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
                    }`}
                  >
                    <Tablet className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewport('mobile')}
                    title="Mobile (375px)"
                    aria-label="Mobile preview"
                    className={`h-full px-1.5 rounded-md cursor-pointer transition-colors inline-flex items-center justify-center ${
                      viewport === 'mobile'
                        ? isBlackSurface
                          ? 'bg-white dark:bg-white/[0.12] text-zinc-950 dark:text-white shadow-2xs'
                          : 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-100 shadow-2xs'
                        : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
                    }`}
                  >
                    <Smartphone className="w-3.5 h-3.5" />
                  </button>
                  {viewport !== 'desktop' && (
                    <span
                      className={`hidden sm:inline-flex items-center h-4 ml-1 pl-2 pr-1.5 border-l text-[10px] font-mono tabular-nums whitespace-nowrap ${
                        isBlackSurface
                          ? 'border-zinc-200 dark:border-white/[0.1] text-zinc-500 dark:text-zinc-400'
                          : 'border-zinc-200 dark:border-zinc-800 text-zinc-500 dark:text-zinc-400'
                      }`}
                    >
                      {viewport === 'tablet' ? '768px' : '375px'}
                    </span>
                  )}
                </div>

                <div
                  className={`inline-flex items-center h-7 p-0.5 rounded-lg border shrink-0 ${
                    isBlackSurface
                      ? 'bg-zinc-100/90 dark:bg-white/[0.04] border-zinc-200 dark:border-white/[0.1]'
                      : 'bg-zinc-100/90 dark:bg-zinc-900 border-zinc-200/70 dark:border-zinc-800'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => stepPreviewZoom(-1)}
                    disabled={previewZoom <= PREVIEW_ZOOM_STEPS[0]}
                    title="Zoom out preview"
                    aria-label="Zoom out preview"
                    className="h-full px-1.5 rounded-md cursor-pointer transition-colors inline-flex items-center justify-center text-zinc-500 hover:text-zinc-950 hover:bg-white/80 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/[0.1] disabled:opacity-35 disabled:cursor-not-allowed disabled:hover:bg-transparent"
                  >
                    <Minus className="w-3 h-3" />
                  </button>
                  <select
                    value={previewZoom}
                    onChange={(e) => updatePreviewZoom(Number(e.target.value))}
                    onDoubleClick={() => updatePreviewZoom(100)}
                    title={previewZoom === 100 ? 'Preview zoom (100%)' : 'Preview zoom (double-click to reset to 100%)'}
                    aria-label="Preview zoom percentage"
                    className={`h-full px-1 rounded-md bg-transparent text-[10.5px] font-mono tabular-nums text-center cursor-pointer outline-none appearance-none whitespace-nowrap transition-colors ${
                      previewZoom !== 100
                        ? 'text-zinc-950 dark:text-white font-semibold'
                        : 'text-zinc-600 dark:text-zinc-300'
                    }`}
                  >
                    {PREVIEW_ZOOM_STEPS.map((step) => (
                      <option
                        key={step}
                        value={step}
                        className="bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100"
                      >
                        {step}%
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => stepPreviewZoom(1)}
                    disabled={previewZoom >= PREVIEW_ZOOM_STEPS[PREVIEW_ZOOM_STEPS.length - 1]}
                    title="Zoom in preview"
                    aria-label="Zoom in preview"
                    className="h-full px-1.5 rounded-md cursor-pointer transition-colors inline-flex items-center justify-center text-zinc-500 hover:text-zinc-950 hover:bg-white/80 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/[0.1] disabled:opacity-35 disabled:cursor-not-allowed disabled:hover:bg-transparent"
                  >
                    <Plus className="w-3 h-3" />
                  </button>
                </div>

                {hasFiles && (
                  <label
                    title="Theme accent color"
                    className="inline-flex items-center gap-1.5 h-7 px-2 text-[11px] font-medium text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 hover:bg-zinc-200/60 dark:hover:bg-zinc-800 rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <span className="hidden sm:inline">Accent</span>
                    <input
                      type="color"
                      value={accentColor}
                      onChange={(e) => applyAccent(e.target.value)}
                      aria-label="Theme accent color"
                      className="w-3.5 h-3.5 rounded border border-zinc-300 dark:border-zinc-700 bg-transparent cursor-pointer p-0 shrink-0"
                    />
                  </label>
                )}

                {hasFiles && (
                  <div
                    className={`inline-flex items-center h-7 rounded-lg border transition-colors shrink-0 overflow-hidden ${
                      localServerEnabled
                        ? 'bg-zinc-100/90 dark:bg-zinc-900 border-zinc-300/80 dark:border-white/[0.14]'
                        : 'border-transparent hover:bg-zinc-200/60 dark:hover:bg-zinc-800/80'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => void handleToggleLocalServer()}
                      aria-pressed={localServerEnabled}
                      title="Serve workspace files over HTTP via the local Node.js server"
                      className={`inline-flex items-center gap-1.5 h-full px-2.5 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        localServerEnabled
                          ? 'text-zinc-900 dark:text-zinc-100 hover:bg-zinc-200/50 dark:hover:bg-white/[0.06]'
                          : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100'
                      }`}
                    >
                      <Server
                        className={`w-3.5 h-3.5 shrink-0 ${
                          localServerEnabled
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-zinc-500 dark:text-zinc-400'
                        }`}
                      />
                      <span className="hidden md:inline">
                        {!localServerUrl && isServingLocal ? 'Starting...' : 'Local Server'}
                      </span>
                    </button>

                    {localServerEnabled && localServerUrl && !realBuildEnabled && (
                      <a
                        href={localServerUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Open local Node.js server URL in a new tab"
                        aria-label="Open local server preview in new tab"
                        className="inline-flex items-center justify-center w-7 h-full border-l border-zinc-200/80 dark:border-white/[0.1] text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200/60 dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
                      >
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                )}

                {hasFiles && hasPackageJson && (
                  <button
                    type="button"
                    onClick={() => {
                      if (realBuildEnabled) {
                        setRealBuildEnabled(false);
                        setRealBuildStatus(null);
                        setRealBuildUrl(null);
                      } else {
                        setLocalServerEnabled(true);
                        manualLocalServerChoiceRef.current = true;
                        setRealBuildMode('auto');
                        setRealBuildEnabled(true);
                        setRealBuildRetryNonce((n) => n + 1);
                      }
                    }}
                    title="Run real npm install and the project's actual Vite/Next/Astro/Svelte build or dev server"
                    className={`inline-flex items-center gap-1.5 h-7 px-2.5 text-[11px] font-medium rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
                      realBuildEnabled
                        ? realBuildStatus?.phase === 'error'
                          ? 'bg-red-50 dark:bg-red-950/40 border-red-300 dark:border-red-800/70 text-red-700 dark:text-red-300'
                          : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-800/70 text-emerald-800 dark:text-emerald-300'
                        : 'bg-zinc-100/90 dark:bg-zinc-900/90 border-zinc-200/80 dark:border-white/[0.1] text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100'
                    }`}
                  >
                    <Package className="w-3.5 h-3.5 shrink-0" />
                    <span className="hidden md:inline">
                      {realBuildEnabled && realBuildStatus && realBuildStatus.phase !== 'ready' && realBuildStatus.phase !== 'error'
                        ? realBuildStatus.phase === 'installing'
                          ? 'Installing...'
                          : realBuildStatus.phase === 'building'
                            ? 'Building...'
                            : 'Starting...'
                        : 'Full Build'}
                    </span>
                  </button>
                )}

                {hasFiles && (
                  <button
                    type="button"
                    onClick={() => setPreviewNonce((n) => n + 1)}
                    aria-label="Reload preview"
                    title="Reload preview"
                    className="inline-flex items-center justify-center w-7 h-7 rounded-md text-zinc-500 dark:text-zinc-400 hover:bg-zinc-200/60 dark:hover:bg-zinc-800 hover:text-zinc-950 dark:hover:text-zinc-100 transition-colors cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                )}

                {hasFiles && (
                  <button
                    type="button"
                    onClick={() => setConsoleOpen((v) => !v)}
                    aria-label="Toggle preview console"
                    title="Output & Preview console"
                    className={`inline-flex items-center gap-1.5 h-7 px-2.5 text-[11px] font-medium rounded-md transition-all duration-150 cursor-pointer whitespace-nowrap ${
                      consoleOpen
                        ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950'
                        : consoleLogs.some((l) => l.level === 'error')
                          ? 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-950/60'
                          : 'text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/60 dark:hover:bg-zinc-800 hover:text-zinc-950 dark:hover:text-zinc-100'
                    }`}
                  >
                    <Terminal className="w-3.5 h-3.5" />
                    <span className="hidden md:inline">Terminal</span>
                    {consoleLogs.some((l) => l.level === 'error') && (
                      <span className="px-1 rounded bg-red-600 text-white text-[10px] font-mono leading-tight">
                        {consoleLogs.filter((l) => l.level === 'error').length}
                      </span>
                    )}
                  </button>
                )}

                {hasFiles && (
                  <button
                    type="button"
                    onClick={() => setPreviewFullscreen((v) => !v)}
                    aria-label={previewFullscreen ? 'Exit fullscreen preview' : 'Fullscreen preview'}
                    title={previewFullscreen ? 'Exit fullscreen (Esc)' : 'Preview in full screen'}
                    className={`inline-flex items-center gap-1.5 h-7 px-2.5 text-[11px] font-medium rounded-md transition-all duration-150 cursor-pointer whitespace-nowrap ${
                      previewFullscreen
                        ? 'bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200'
                        : 'text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/60 dark:hover:bg-zinc-800 hover:text-zinc-950 dark:hover:text-zinc-100'
                    }`}
                  >
                    {previewFullscreen ? (
                      <>
                        <Minimize2 className="w-3.5 h-3.5" />
                        <span>Exit Fullscreen</span>
                      </>
                    ) : (
                      <>
                        <Maximize2 className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Fullscreen</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>

            <div
              ref={previewStageRef}
              className={`flex-1 min-h-0 flex items-start overflow-auto ${
                !hasFiles || viewport === 'mobile' ? 'bg-studio-grid' : ''
              } ${
                previewFullscreen && viewport === 'desktop'
                  ? 'p-0'
                  : viewport === 'mobile'
                    ? 'p-3 sm:p-5'
                    : 'p-4 sm:p-6'
              }`}
            >
              {hasFiles ? (() => {
                const showUpgradeBanner =
                  !realBuildEnabled &&
                  localServerEnabled &&
                  hasPackageJson &&
                  consoleLogs.some((l) => l.level === 'error');

                const previewIframeElement = realBuildEnabled ? (
                  realBuildStatus?.phase === 'ready' && realBuildUrl ? (
                    <iframe
                      key={`real:${realBuildStatus.token}:${realBuildStatus.durationMs || 0}`}
                      ref={previewIframeRef}
                      title="Full Build real runtime preview"
                      src={previewNonce > 0 ? `${realBuildUrl}?v=${previewNonce}` : realBuildUrl}
                      allow="camera; microphone; display-capture; fullscreen; clipboard-read; clipboard-write; geolocation; accelerometer; gyroscope; magnetometer; autoplay"
                      sandbox="allow-scripts allow-same-origin allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox"
                      className="block w-full h-full border-0 bg-white"
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col bg-zinc-950 text-zinc-200 p-5 overflow-hidden">
                      <div className="flex items-center justify-between gap-3 pb-3 border-b border-white/10">
                        <div className="flex items-center gap-2.5 min-w-0">
                          {realBuildStatus?.phase === 'error' ? (
                            <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
                          ) : (
                            <Loader2 className="w-4 h-4 text-emerald-400 animate-spin shrink-0" />
                          )}
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-white truncate">
                              {realBuildStatus?.framework || 'Project'} — Full Build ({realBuildStatus?.strategy === 'dev' ? 'Dev Server' : 'Production Build'})
                            </div>
                            <div className="text-[11px] text-zinc-400 truncate">
                              {realBuildStatus?.error || realBuildStatus?.message || 'Preparing real npm workspace...'}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {realBuildStatus?.phase === 'error' && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setRealBuildMode(realBuildStatus.strategy === 'dev' ? 'build' : 'dev');
                                  setRealBuildRetryNonce((n) => n + 1);
                                }}
                                className="px-2.5 py-1 text-[11px] font-medium rounded-md bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                              >
                                Try {realBuildStatus.strategy === 'dev' ? 'Static Build' : 'Dev Server'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setRealBuildRetryNonce((n) => n + 1)}
                                className="px-2.5 py-1 text-[11px] font-medium rounded-md bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
                              >
                                Retry
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setRealBuildEnabled(false);
                              setRealBuildStatus(null);
                              setRealBuildUrl(null);
                            }}
                            className="px-2.5 py-1 text-[11px] font-medium rounded-md bg-white/5 hover:bg-white/15 text-zinc-300 cursor-pointer"
                          >
                            Use Instant
                          </button>
                        </div>
                      </div>
                      <div className="flex-1 min-h-0 mt-3 overflow-y-auto font-mono text-[11px] leading-relaxed text-zinc-300 space-y-0.5 pr-1">
                        {(realBuildStatus?.logs || ['Starting real npm install & build...']).map((line, idx) => (
                          <div key={idx} className="whitespace-pre-wrap break-words">
                            {line}
                          </div>
                        ))}
                        <div ref={realBuildLogEndRef} />
                      </div>
                    </div>
                  )
                ) : localServerEnabled ? (
                  localServerUrl ? (
                    showUpgradeBanner ? (
                      <div className="w-full h-full flex flex-col">
                        <div className="flex items-center justify-between gap-3 px-3 py-1.5 bg-zinc-900 text-zinc-200 border-b border-white/10 text-[11px] shrink-0">
                          <span className="truncate">
                            Runtime/build error in Instant preview. Switch to real npm build for full framework support.
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setRealBuildMode('auto');
                              setRealBuildEnabled(true);
                              setRealBuildRetryNonce((n) => n + 1);
                            }}
                            className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-medium shrink-0 cursor-pointer"
                          >
                            Run Full Build
                          </button>
                        </div>
                        <iframe
                          key={`local:${localServerTokenRef.current || 'pending'}`}
                          ref={previewIframeRef}
                          title="Local Node.js server preview"
                          src={previewNonce > 0 ? `${localServerUrl}?v=${previewNonce}` : localServerUrl}
                          allow="camera; microphone; display-capture; fullscreen; clipboard-read; clipboard-write; geolocation; accelerometer; gyroscope; magnetometer; autoplay"
                          sandbox="allow-scripts allow-same-origin allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox"
                          className="block w-full flex-1 min-h-0 border-0 bg-white"
                        />
                      </div>
                    ) : (
                      <iframe
                        key={`local:${localServerTokenRef.current || 'pending'}`}
                        ref={previewIframeRef}
                        title="Local Node.js server preview"
                        src={previewNonce > 0 ? `${localServerUrl}?v=${previewNonce}` : localServerUrl}
                        allow="camera; microphone; display-capture; fullscreen; clipboard-read; clipboard-write; geolocation; accelerometer; gyroscope; magnetometer; autoplay"
                        sandbox="allow-scripts allow-same-origin allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox"
                        className="block w-full h-full border-0 bg-white"
                      />
                    )
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center gap-3 bg-white dark:bg-zinc-950 text-zinc-500 text-xs font-medium px-4 text-center">
                      <span className="inline-flex items-center gap-2">
                        <RefreshCw className="w-3.5 h-3.5 animate-spin text-zinc-400" />
                        <span>Starting local server...</span>
                      </span>
                      {localServerSlow && (
                        <div className="inline-flex items-center gap-3 text-[11px] font-normal">
                          <button
                            type="button"
                            onClick={() => {
                              localServerTokenRef.current = null;
                              localServerSignaturesRef.current.clear();
                              lastLocalServeFilesSigRef.current = '';
                              setLocalServerSlow(false);
                              setLocalServerRetryNonce((n) => n + 1);
                            }}
                            className="text-zinc-700 hover:text-zinc-950 dark:text-zinc-300 dark:hover:text-white underline underline-offset-2 cursor-pointer"
                          >
                            Retry
                          </button>
                          <span className="text-zinc-300 dark:text-zinc-600" aria-hidden="true">
                            ·
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              manualLocalServerChoiceRef.current = false;
                              localServerTokenRef.current = null;
                              localServerSignaturesRef.current.clear();
                              lastLocalServeFilesSigRef.current = '';
                              setLocalServerEnabled(false);
                              setLocalServerUrl(null);
                              setLocalServerSlow(false);
                            }}
                            className="text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 underline underline-offset-2 cursor-pointer"
                          >
                            Use built-in preview
                          </button>
                        </div>
                      )}
                    </div>
                  )
                ) : (
                  <iframe
                    key={previewNonce}
                    ref={previewIframeRef}
                    title="Workspace live preview"
                    srcDoc={debouncedDoc}
                    allow="camera; microphone; display-capture; fullscreen; clipboard-read; clipboard-write; geolocation; accelerometer; gyroscope; magnetometer; autoplay"
                    sandbox="allow-scripts allow-same-origin allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox"
                    className="block w-full h-full border-0 bg-white"
                  />
                );

                if (viewport === 'mobile') {
                  return (
                    <MobileDeviceFrame zoom={previewZoom} stageRef={previewStageRef}>
                      {previewIframeElement}
                    </MobileDeviceFrame>
                  );
                }

                const previewScale = previewZoom / 100;
                const isZoomed = previewZoom !== 100;
                const baseViewportPx = viewport === 'tablet' ? 768 : null;
                const outerStyle: React.CSSProperties | undefined = isZoomed
                  ? baseViewportPx !== null
                    ? {
                        width: `${Math.round(baseViewportPx * previewScale)}px`,
                        height: previewScale > 1 ? `${(previewScale * 100).toFixed(2)}%` : '100%',
                      }
                    : {
                        width: previewScale > 1 ? `${(previewScale * 100).toFixed(2)}%` : '100%',
                        height: previewScale > 1 ? `${(previewScale * 100).toFixed(2)}%` : '100%',
                      }
                  : undefined;
                const innerStyle: React.CSSProperties | undefined = isZoomed
                  ? {
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      width:
                        baseViewportPx !== null
                          ? `${baseViewportPx}px`
                          : `${(100 / previewScale).toFixed(4)}%`,
                      height: `${(100 / previewScale).toFixed(4)}%`,
                      transform: `scale(${previewScale})`,
                      transformOrigin: 'top left',
                    }
                  : undefined;

                return (
                  <div
                    style={outerStyle}
                    className={`relative ${
                      isZoomed ? 'mx-auto shrink-0' : `${viewportWidthClass} mx-auto h-full`
                    } bg-white dark:bg-zinc-950 overflow-hidden transition-all duration-150 ${
                      previewFullscreen && viewport === 'desktop'
                        ? 'rounded-none border-0 shadow-none'
                        : 'rounded-xl border border-zinc-200/90 dark:border-zinc-800 shadow-xs'
                    }`}
                  >
                    <div
                      style={innerStyle}
                      className={isZoomed ? 'origin-top-left' : 'w-full h-full'}
                    >
                      {previewIframeElement}
                    </div>
                  </div>
                );
              })() : (
                <div className="w-full h-full flex items-center justify-center">
                  <div
                    className={`max-w-md w-full rounded-2xl border shadow-[0_4px_20px_rgba(0,0,0,0.03)] p-8 text-center space-y-6 ${
                      isBlackSurface
                        ? 'bg-white dark:bg-[#070709] border-zinc-200/90 dark:border-white/[0.1]'
                        : 'bg-white dark:bg-zinc-900 border-zinc-200/90 dark:border-zinc-800'
                    }`}
                  >
                    <div className="w-11 h-11 rounded-xl bg-zinc-50 dark:bg-zinc-800/80 border border-zinc-200/80 dark:border-zinc-700/80 flex items-center justify-center mx-auto">
                      <Upload className="w-5 h-5 text-zinc-700 dark:text-zinc-300" />
                    </div>
                    <div className="space-y-2">
                      <h2 className="font-display text-lg font-semibold tracking-tight text-zinc-950 dark:text-zinc-100">
                        Create or upload your project
                      </h2>
                      <p className="text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                        Create files and folders, upload a folder or .zip archive, edit with live preview, and publish or export anytime.
                      </p>
                    </div>
                    <div className="space-y-2.5">
                      <button
                        type="button"
                        onClick={() => folderInputRef.current?.click()}
                        className="w-full h-9 inline-flex items-center justify-center gap-2 px-4 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-lg shadow-2xs transition-all duration-150 whitespace-nowrap cursor-pointer active:scale-[0.985]"
                      >
                        <FolderUp className="w-3.5 h-3.5" />
                        <span>Upload Folder</span>
                      </button>
                      <div className="grid grid-cols-3 gap-2">
                        <button
                          type="button"
                          onClick={() => zipInputRef.current?.click()}
                          className="h-8.5 inline-flex items-center justify-center gap-1.5 px-2.5 text-xs font-medium text-zinc-700 dark:text-zinc-200 bg-white dark:bg-zinc-950 border border-zinc-200/90 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-800 rounded-lg transition-all duration-150 whitespace-nowrap cursor-pointer active:scale-[0.98]"
                        >
                          <FolderArchive className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                          <span>.ZIP</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="h-8.5 inline-flex items-center justify-center gap-1.5 px-2.5 text-xs font-medium text-zinc-700 dark:text-zinc-200 bg-white dark:bg-zinc-950 border border-zinc-200/90 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-800 rounded-lg transition-all duration-150 whitespace-nowrap cursor-pointer active:scale-[0.98]"
                        >
                          <Upload className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                          <span>Files</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setCreatingFolder(false);
                            setCreatingFile(true);
                            setNewFilename('index.html');
                          }}
                          className="h-8.5 inline-flex items-center justify-center gap-1.5 px-2.5 text-xs font-medium text-zinc-700 dark:text-zinc-200 bg-white dark:bg-zinc-950 border border-zinc-200/90 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-800 rounded-lg transition-all duration-150 whitespace-nowrap cursor-pointer active:scale-[0.98]"
                        >
                          <FilePlus className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                          <span>New File</span>
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setBulkStructureBaseDir('');
                          setBulkStructureOpen(true);
                        }}
                        className="w-full h-8 inline-flex items-center justify-center gap-1.5 px-3 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-zinc-100 hover:bg-zinc-100/80 dark:hover:bg-zinc-800/70 rounded-lg transition-colors cursor-pointer"
                      >
                        <FolderTree className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                        <span>Or paste a folder &amp; file structure</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {consoleOpen && terminalDock === 'bottom' && hasFiles && (
              <TerminalPanel
                mode="bottom"
                onChangeMode={selectTerminalDock}
                onClose={() => setConsoleOpen(false)}
                logs={consoleLogs}
                onClear={() => setConsoleLogs([])}
                onNotify={onNotify}
                isBlackSurface={isBlackSurface}
                isRunning={isRunningNodeFile}
                activeRunSessionId={activeRunSessionId}
                cwd={terminalCwd}
                commandHistory={terminalHistory}
                autocompletePaths={terminalAutocompletePaths}
                quickCommands={terminalQuickCommands}
                onRunCommand={(cmd) => void handleRunTerminalCommand(cmd)}
                showStdinInput={showStdinInput}
                onToggleStdinInput={() => setShowStdinInput((v) => !v)}
                runStdin={runStdin}
                onChangeRunStdin={setRunStdin}
                liveStdinInput={liveStdinInput}
                onChangeLiveStdinInput={setLiveStdinInput}
                liveStdinSentEof={liveStdinSentEof}
                onSendLiveInput={() => void handleSendLiveInput()}
                onSendLiveEof={() => void handleSendLiveEof()}
                onStopRunning={handleStopRunningCode}
                scrollContainerRef={consoleScrollRef}
                liveInputRef={liveStdinInputRef}
                workspaceFilePaths={workspaceFilePaths}
                onJumpToLocation={(file, line, column) =>
                  handleJumpToCodeLocation(file, line, column, 'error')
                }
              />
            )}
          </div>
        )}

        {/* Right Side Docked Terminal */}
        {consoleOpen && terminalDock === 'right' && !previewFullscreen && (
          <TerminalPanel
            mode="right"
            onChangeMode={selectTerminalDock}
            onClose={() => setConsoleOpen(false)}
            logs={consoleLogs}
            onClear={() => setConsoleLogs([])}
            onNotify={onNotify}
            isBlackSurface={isBlackSurface}
            isRunning={isRunningNodeFile}
            activeRunSessionId={activeRunSessionId}
            cwd={terminalCwd}
            commandHistory={terminalHistory}
            autocompletePaths={terminalAutocompletePaths}
            quickCommands={terminalQuickCommands}
            onRunCommand={(cmd) => void handleRunTerminalCommand(cmd)}
            showStdinInput={showStdinInput}
            onToggleStdinInput={() => setShowStdinInput((v) => !v)}
            runStdin={runStdin}
            onChangeRunStdin={setRunStdin}
            liveStdinInput={liveStdinInput}
            onChangeLiveStdinInput={setLiveStdinInput}
            liveStdinSentEof={liveStdinSentEof}
            onSendLiveInput={() => void handleSendLiveInput()}
            onSendLiveEof={() => void handleSendLiveEof()}
            onStopRunning={handleStopRunningCode}
            scrollContainerRef={consoleScrollRef}
            liveInputRef={liveStdinInputRef}
            workspaceFilePaths={workspaceFilePaths}
            onJumpToLocation={(file, line, column) =>
              handleJumpToCodeLocation(file, line, column, 'error')
            }
          />
        )}

        {/* Right Side Docked Team Chat */}
        {activeCollabId && collabWorkspace && !previewFullscreen && collabChatOpen && (
          <Suspense fallback={null}>
            <CollabChatPanel
              isOpen={collabChatOpen}
              onClose={() => setCollabChatOpen(false)}
              activeTab={collabDrawerTab}
              onChangeTab={setCollabDrawerTab}
              messages={collabMessages}
              unreadChatCount={unreadChatCount}
              todos={workspaceTodos}
              activeTodoCount={activeWorkspaceTodoCount}
              notes={collabNotes}
              isReadOnly={isCollabReadOnly}
              currentUserId={user?.uid || null}
              isRoomOwner={isCollabOwner}
              members={collabMembers}
              presence={collabPresence}
              activeFilePath={activeFilePath}
              workspaceTitle={collabWorkspace.title}
              isBlackSurface={isBlackSurface}
              onSendMessage={async (body, filePath) => {
                if (!activeCollabId || !user) return;
                await sendWorkspaceChatMessage({
                  workspaceId: activeCollabId,
                  user,
                  body,
                  filePath,
                });
              }}
              onEditMessage={async (messageId, body) => {
                if (!activeCollabId) return;
                await editWorkspaceChatMessage({
                  workspaceId: activeCollabId,
                  messageId,
                  body,
                });
              }}
              onDeleteMessage={async (messageId) => {
                if (!activeCollabId) return;
                await deleteWorkspaceChatMessage({
                  workspaceId: activeCollabId,
                  messageId,
                });
              }}
              onAddTodo={handleWorkspaceAddTodo}
              onToggleTodo={handleWorkspaceToggleTodo}
              onUpdateTodo={handleWorkspaceUpdateTodo}
              onDeleteTodo={handleWorkspaceDeleteTodo}
              onClearCompletedTodos={handleWorkspaceClearCompletedTodos}
              onCreateNote={handleCollabCreateNote}
              onUpdateNote={handleCollabUpdateNote}
              onDeleteNote={handleCollabDeleteNote}
              onNotify={onNotify}
              onOpenFile={(filePath) => {
                handleOpenFile(filePath);
                setViewMode((prev) => (prev === 'preview' ? 'code' : prev));
              }}
            />
          </Suspense>
        )}
      </div>

      {/* Floating Popup Terminal */}
      {consoleOpen && (terminalDock === 'popup' || (previewFullscreen && terminalDock === 'right')) && (
        <TerminalPanel
          mode="popup"
          onChangeMode={selectTerminalDock}
          onClose={() => setConsoleOpen(false)}
          logs={consoleLogs}
          onClear={() => setConsoleLogs([])}
          onNotify={onNotify}
          isBlackSurface={isBlackSurface}
          isRunning={isRunningNodeFile}
          activeRunSessionId={activeRunSessionId}
          cwd={terminalCwd}
          commandHistory={terminalHistory}
          autocompletePaths={terminalAutocompletePaths}
          quickCommands={terminalQuickCommands}
          onRunCommand={(cmd) => void handleRunTerminalCommand(cmd)}
          showStdinInput={showStdinInput}
          onToggleStdinInput={() => setShowStdinInput((v) => !v)}
          runStdin={runStdin}
          onChangeRunStdin={setRunStdin}
          liveStdinInput={liveStdinInput}
          onChangeLiveStdinInput={setLiveStdinInput}
          liveStdinSentEof={liveStdinSentEof}
          onSendLiveInput={() => void handleSendLiveInput()}
          onSendLiveEof={() => void handleSendLiveEof()}
          onStopRunning={handleStopRunningCode}
          scrollContainerRef={consoleScrollRef}
          liveInputRef={liveStdinInputRef}
          workspaceFilePaths={workspaceFilePaths}
          onJumpToLocation={(file, line, column) =>
            handleJumpToCodeLocation(file, line, column, 'error')
          }
        />
      )}

      {/* Live OpenCV / AI Vision Output Frame Window */}
      <VisionFrameModal
        open={visionModalOpen}
        isRunning={isRunningNodeFile}
        frame={visionFrame}
        sourceMode={visionSourceMode}
        sourceWarning={visionSourceWarning}
        detectorStatus={visionDetectorStatus}
        isBlackSurface={isBlackSurface}
        onChangeSource={(mode, customUrl) => {
          setVisionSourceMode(mode);
          setVisionSourceWarning(null);
          void getActiveVisionController()?.setSourceMode(mode, customUrl);
        }}
        onSendKey={(keyCode) => {
          getActiveVisionController()?.sendKey(keyCode);
        }}
        onStop={() => {
          handleStopRunningCode();
        }}
        onClose={() => {
          handleStopRunningCode();
          setVisionModalOpen(false);
        }}
      />

      {/* Save Before Switching Prompt */}
      {pendingSwitchAction && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-zinc-950/60 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Save project changes"
        >
          <div className="w-full max-w-[380px] bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl shadow-2xl p-5 animate-ui-pop">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-zinc-950 dark:text-zinc-100 truncate">
                  {unsavedPaths.length > 0
                    ? `Save changes to "${siteTitle}"?`
                    : `Save "${siteTitle}" before leaving?`}
                </h3>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                  {unsavedPaths.length > 0
                    ? `${unsavedPaths.length} unsaved ${unsavedPaths.length === 1 ? 'file' : 'files'}`
                    : `${files.length} ${files.length === 1 ? 'file' : 'files'} open`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPendingSwitchAction(null)}
                aria-label="Close"
                className="-mr-1 -mt-1 p-1 text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 rounded-md hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer shrink-0 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingSwitchAction(null)}
                className="px-3 py-1.5 text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-lg transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const nextAction = pendingSwitchAction;
                  setPendingSwitchAction(null);
                  executeWorkspaceSwitchAction(nextAction);
                }}
                className="px-3 py-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-zinc-700/80 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                {unsavedPaths.length > 0 ? "Don't Save" : 'Skip'}
              </button>
              <button
                type="button"
                onClick={() => {
                  const nextAction = pendingSwitchAction;
                  const saved = handleSaveProject();
                  if (!saved && unsavedPaths.length > 0) return;
                  setPendingSwitchAction(null);
                  executeWorkspaceSwitchAction(nextAction);
                }}
                className="px-3.5 py-1.5 text-xs font-medium text-white bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                {activeCollabId ? 'Sync & Continue' : 'Save & Continue'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* New Project Modal */}
      {newProjectModalOpen && (
        <div
          className="fixed inset-0 z-60 flex items-center justify-center bg-zinc-950/65 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-label="New Project"
        >
          <div className="w-full max-w-[440px] bg-white dark:bg-[#111216] border border-zinc-200/90 dark:border-zinc-800/90 rounded-2xl shadow-2xl p-6 animate-ui-pop">
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-display text-base font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
                New Project
              </h3>
              <button
                type="button"
                onClick={() => setNewProjectModalOpen(false)}
                aria-label="Close"
                className="-mr-1.5 p-1.5 text-zinc-400 hover:text-zinc-950 dark:hover:text-white rounded-lg hover:bg-zinc-100 dark:hover:bg-white/[0.06] cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateFreshFromModal} className="mt-4 space-y-4">
              {/* Compact 3-mode Segmented Switch */}
              <div className="grid grid-cols-3 gap-1 p-1 bg-zinc-100 dark:bg-[#0A0B0E] border border-zinc-200/80 dark:border-white/[0.07] rounded-xl">
                <button
                  type="button"
                  onClick={() => {
                    setNewProjectCollabError(null);
                    setNewProjectMode('fresh');
                  }}
                  className={`flex items-center justify-center gap-1.5 py-1.5 px-2 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                    newProjectMode === 'fresh'
                      ? 'bg-white dark:bg-white/[0.09] text-zinc-950 dark:text-white shadow-xs'
                      : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                  }`}
                >
                  <FilePlus className="w-3.5 h-3.5 shrink-0" />
                  <span>Create</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setNewProjectCollabError(null);
                    setNewProjectMode('upload');
                  }}
                  className={`flex items-center justify-center gap-1.5 py-1.5 px-2 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                    newProjectMode === 'upload'
                      ? 'bg-white dark:bg-white/[0.09] text-zinc-950 dark:text-white shadow-xs'
                      : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                  }`}
                >
                  <Upload className="w-3.5 h-3.5 shrink-0" />
                  <span>Upload</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setNewProjectCollabError(null);
                    setNewProjectMode('collab');
                  }}
                  className={`flex items-center justify-center gap-1.5 py-1.5 px-2 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                    newProjectMode === 'collab'
                      ? 'bg-white dark:bg-white/[0.09] text-zinc-950 dark:text-white shadow-xs'
                      : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                  }`}
                >
                  <UsersSolidIcon className="w-3.5 h-3.5 shrink-0" />
                  <span>Join Room</span>
                </button>
              </div>

              {newProjectMode !== 'collab' && (
                <div className="space-y-2.5">
                  <div>
                    <label
                      htmlFor="new-project-name"
                      className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5"
                    >
                      Name
                    </label>
                    <input
                      id="new-project-name"
                      type="text"
                      autoFocus
                      value={newProjectTitleInput}
                      onChange={(e) => setNewProjectTitleInput(e.target.value)}
                      placeholder={newProjectMode === 'upload' ? 'Optional (auto from upload)' : 'Portfolio Site'}
                      className="w-full px-3 py-2 text-sm bg-zinc-50 dark:bg-[#0A0B0E] border border-zinc-200 dark:border-white/[0.1] rounded-xl text-zinc-950 dark:text-white placeholder:text-zinc-400 dark:placeholder:text-zinc-600 focus:outline-none focus:border-zinc-400 dark:focus:border-white/30 transition-colors"
                    />
                  </div>

                  <input
                    id="new-project-description"
                    type="text"
                    value={newProjectDescInput}
                    onChange={(e) => setNewProjectDescInput(e.target.value)}
                    aria-label="Project description (optional)"
                    placeholder="Description (optional)"
                    className="w-full px-3 py-1.5 text-xs bg-zinc-50 dark:bg-[#0A0B0E] border border-zinc-200 dark:border-white/[0.08] rounded-xl text-zinc-900 dark:text-zinc-200 placeholder:text-zinc-400 dark:placeholder:text-zinc-600 focus:outline-none focus:border-zinc-400 dark:focus:border-white/30 transition-colors"
                  />
                </div>
              )}

              {newProjectMode === 'fresh' ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setNewProjectFreshKind('starter')}
                      className={`p-3 text-left rounded-xl border transition-colors cursor-pointer ${
                        newProjectFreshKind === 'starter'
                          ? 'border-zinc-900 dark:border-white/35 bg-zinc-50 dark:bg-white/[0.06]'
                          : 'border-zinc-200 dark:border-white/[0.08] hover:border-zinc-300 dark:hover:border-white/[0.16]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-zinc-950 dark:text-white">
                          Starter
                        </span>
                        <span
                          className={`w-1.5 h-1.5 rounded-full transition-colors ${
                            newProjectFreshKind === 'starter'
                              ? 'bg-zinc-900 dark:bg-white'
                              : 'bg-transparent'
                          }`}
                        />
                      </div>
                      <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                        HTML, CSS &amp; JS
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setNewProjectFreshKind('blank')}
                      className={`p-3 text-left rounded-xl border transition-colors cursor-pointer ${
                        newProjectFreshKind === 'blank'
                          ? 'border-zinc-900 dark:border-white/35 bg-zinc-50 dark:bg-white/[0.06]'
                          : 'border-zinc-200 dark:border-white/[0.08] hover:border-zinc-300 dark:hover:border-white/[0.16]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-zinc-950 dark:text-white">
                          Blank
                        </span>
                        <span
                          className={`w-1.5 h-1.5 rounded-full transition-colors ${
                            newProjectFreshKind === 'blank'
                              ? 'bg-zinc-900 dark:bg-white'
                              : 'bg-transparent'
                          }`}
                        />
                      </div>
                      <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                        Empty workspace
                      </div>
                    </button>
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setNewProjectModalOpen(false)}
                      className="px-3.5 py-2 text-xs font-medium text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.06] rounded-xl transition-colors cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="px-4 py-2 text-xs font-semibold text-white bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Create Project
                    </button>
                  </div>
                </div>
              ) : newProjectMode === 'upload' ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-3 gap-2.5">
                    <button
                      type="button"
                      onClick={() => newProjFolderInputRef.current?.click()}
                      className="flex flex-col items-center justify-center gap-1.5 py-3.5 px-2 rounded-xl border border-zinc-200 dark:border-white/[0.08] hover:border-zinc-400 dark:hover:border-white/25 hover:bg-zinc-50 dark:hover:bg-white/[0.05] transition-colors cursor-pointer"
                    >
                      <FolderUp className="w-4 h-4 text-zinc-600 dark:text-zinc-300" />
                      <span className="text-xs font-medium text-zinc-900 dark:text-zinc-100 whitespace-nowrap">
                        Folder
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => newProjFilesInputRef.current?.click()}
                      className="flex flex-col items-center justify-center gap-1.5 py-3.5 px-2 rounded-xl border border-zinc-200 dark:border-white/[0.08] hover:border-zinc-400 dark:hover:border-white/25 hover:bg-zinc-50 dark:hover:bg-white/[0.05] transition-colors cursor-pointer"
                    >
                      <Upload className="w-4 h-4 text-zinc-600 dark:text-zinc-300" />
                      <span className="text-xs font-medium text-zinc-900 dark:text-zinc-100 whitespace-nowrap">
                        Files
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => newProjZipInputRef.current?.click()}
                      className="flex flex-col items-center justify-center gap-1.5 py-3.5 px-2 rounded-xl border border-zinc-200 dark:border-white/[0.08] hover:border-zinc-400 dark:hover:border-white/25 hover:bg-zinc-50 dark:hover:bg-white/[0.05] transition-colors cursor-pointer"
                    >
                      <FolderArchive className="w-4 h-4 text-zinc-600 dark:text-zinc-300" />
                      <span className="text-xs font-medium text-zinc-900 dark:text-zinc-100 whitespace-nowrap">
                        .ZIP
                      </span>
                    </button>
                  </div>
                  <div className="flex items-center justify-end pt-1">
                    <button
                      type="button"
                      onClick={() => setNewProjectModalOpen(false)}
                      className="px-3.5 py-2 text-xs font-medium text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.06] rounded-xl transition-colors cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  {newProjectCollabError && (
                    <div
                      role="alert"
                      className="px-3 py-2 rounded-xl border border-zinc-200 dark:border-white/[0.1] bg-zinc-50 dark:bg-white/[0.04] text-xs text-zinc-700 dark:text-zinc-200"
                    >
                      {newProjectCollabError}
                    </div>
                  )}

                  {!user ? (
                    <div className="p-4 rounded-xl border border-zinc-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-[#0A0B0E] space-y-3">
                      <div className="text-xs font-medium text-zinc-900 dark:text-zinc-100">
                        Sign in to join a live room
                      </div>
                      {onSignIn && (
                        <button
                          type="button"
                          onClick={onSignIn}
                          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-zinc-800 dark:text-zinc-100 bg-white dark:bg-white/[0.06] border border-zinc-200 dark:border-white/[0.12] hover:bg-zinc-100 dark:hover:bg-white/[0.1] rounded-xl cursor-pointer transition-colors"
                        >
                          <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                            <path
                              fill="#4285F4"
                              d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                            />
                            <path
                              fill="#34A853"
                              d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                            />
                            <path
                              fill="#FBBC05"
                              d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                            />
                            <path
                              fill="#EA4335"
                              d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                            />
                          </svg>
                          <span>Sign in with Google</span>
                        </button>
                      )}
                    </div>
                  ) : (
                    <>
                      <div className="space-y-1.5">
                        <label
                          htmlFor="new-project-collab-code"
                          className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400"
                        >
                          Invite code
                        </label>
                        <input
                          id="new-project-collab-code"
                          type="text"
                          autoFocus
                          value={newProjectCollabCode}
                          onChange={(e) => {
                            const raw = e.target.value;
                            if (raw.includes('http') || raw.includes('collab=') || raw.includes(':')) {
                              setNewProjectCollabCode(raw);
                            } else {
                              const stripped = raw.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 8);
                              if (stripped.length > 3 && stripped.length <= 6) {
                                setNewProjectCollabCode(`${stripped.slice(0, 3)}-${stripped.slice(3)}`);
                              } else if (stripped.length > 6) {
                                setNewProjectCollabCode(`${stripped.slice(0, 4)}-${stripped.slice(4)}`);
                              } else {
                                setNewProjectCollabCode(stripped);
                              }
                            }
                          }}
                          placeholder="K7M-9P2"
                          className="w-full px-4 py-2.5 text-center text-base font-mono font-semibold tracking-[0.22em] bg-zinc-50 dark:bg-[#0A0B0E] border border-zinc-200 dark:border-white/[0.1] rounded-xl text-zinc-950 dark:text-white placeholder:text-zinc-300 dark:placeholder:text-zinc-700 focus:outline-none focus:border-zinc-400 dark:focus:border-white/30 transition-colors"
                        />
                      </div>

                      {collabRefs.length > 0 && (
                        <div className="space-y-1.5">
                          <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                            Recent rooms
                          </div>
                          <div className="max-h-28 overflow-y-auto space-y-1">
                            {collabRefs.map((ref) => (
                              <button
                                key={ref.workspaceId}
                                type="button"
                                disabled={joiningFromNewProject}
                                onClick={async () => {
                                  setJoiningFromNewProject(true);
                                  try {
                                    await handleJoinCollabRoom(ref.workspaceId, null);
                                    setNewProjectModalOpen(false);
                                  } catch (err) {
                                    setNewProjectCollabError(
                                      err instanceof Error ? err.message : 'Unable to open shared room.',
                                    );
                                  } finally {
                                    setJoiningFromNewProject(false);
                                  }
                                }}
                                className="w-full px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-[#0A0B0E] hover:border-zinc-400 dark:hover:border-white/25 text-left flex items-center justify-between gap-2 text-xs cursor-pointer transition-colors"
                              >
                                <span className="font-medium text-zinc-900 dark:text-zinc-100 truncate">
                                  {ref.title}
                                </span>
                                <span className="text-[10px] text-zinc-500 dark:text-zinc-400 shrink-0">
                                  Open
                                </span>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </>
                  )}

                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setNewProjectModalOpen(false)}
                      className="px-3.5 py-2 text-xs font-medium text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.06] rounded-xl transition-colors cursor-pointer"
                    >
                      Cancel
                    </button>
                    {user && (
                      <button
                        type="submit"
                        disabled={joiningFromNewProject || !newProjectCollabCode.trim()}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 disabled:opacity-40 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>{joiningFromNewProject ? 'Joining...' : 'Join Room'}</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </form>
          </div>
        </div>
      )}

      {/* Import GitHub Repo Modal */}
      {importModalOpen && (
        <div
          className="fixed inset-0 z-60 flex items-center justify-center bg-zinc-950/60 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Import GitHub repository"
        >
          <div className="w-full max-w-md bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <GitHubLogo className="w-4 h-4 text-zinc-950 dark:text-zinc-100" />
                <h3 className="text-base font-semibold text-zinc-950 dark:text-zinc-100">
                  Import Repository into Workspace
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setImportModalOpen(false)}
                aria-label="Close import modal"
                className="p-1.5 text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {importError && (
              <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
                {importError}
              </div>
            )}

            {githubStatus?.connected && githubRepos.length > 0 && (
              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                  Your GitHub Repositories
                </label>
                <select
                  defaultValue=""
                  onChange={(e) => {
                    if (e.target.value) {
                      setImportRepoTarget(e.target.value);
                      handleImportGitHub(e.target.value);
                    }
                  }}
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-700 rounded-lg text-zinc-950 dark:text-zinc-100"
                >
                  <option value="">Choose a repository...</option>
                  {githubRepos.map((repo) => (
                    <option key={repo.id} value={repo.fullName}>
                      {repo.fullName} {repo.isPrivate ? '(Private)' : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                GitHub URL or owner/repo
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={importRepoTarget}
                  onChange={(e) => setImportRepoTarget(e.target.value)}
                  placeholder="owner/repository or https://github.com/..."
                  className="flex-1 min-w-0 px-3 py-2 text-xs font-mono bg-white dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-700 rounded-lg text-zinc-950 dark:text-zinc-100 focus:outline-none focus:border-blue-600"
                />
                <button
                  type="button"
                  disabled={importingRepo}
                  onClick={() => handleImportGitHub()}
                  className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-lg cursor-pointer disabled:opacity-50"
                >
                  {importingRepo ? 'Importing...' : 'Import'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* GitHub Workflow Modal (Push, Branches, Pull & Pre-Push Diff Viewer) */}
      {githubSetupOpen && (
        <Suspense fallback={null}>
          <GitHubWorkflowModal
            isOpen={githubSetupOpen}
            onClose={() => setGithubSetupOpen(false)}
            initialTab={githubWorkflowTab}
            isBlackSurface={isBlackSurface}
            isCollabReadOnly={isCollabReadOnly}
            githubStatus={githubStatus}
            githubRepos={githubRepos}
            githubPrefs={githubPrefs}
            siteTitle={siteTitle}
            files={files}
            payloadFiles={buildGitHubPayloadFiles()}
            syncMode={syncMode}
            setSyncMode={setSyncMode}
            selectedRepo={selectedRepo}
            setSelectedRepo={setSelectedRepo}
            newRepoName={newRepoName}
            setNewRepoName={setNewRepoName}
            syncPrivate={syncPrivate}
            setSyncPrivate={setSyncPrivate}
            syncBranch={syncBranch}
            setSyncBranch={setSyncBranch}
            syncFolder={syncFolder}
            setSyncFolder={setSyncFolder}
            customRepoInputMode={customRepoInputMode}
            setCustomRepoInputMode={setCustomRepoInputMode}
            commitMessage={commitMessage}
            setCommitMessage={setCommitMessage}
            commitDescription={commitDescription}
            setCommitDescription={setCommitDescription}
            showCommitDescription={showCommitDescription}
            setShowCommitDescription={setShowCommitDescription}
            enableGitHubPages={enableGitHubPages}
            setEnableGitHubPages={setEnableGitHubPages}
            syncingGitHub={syncingGitHub}
            syncError={syncError}
            setSyncError={setSyncError}
            syncWorkflowBlocked={syncWorkflowBlocked}
            syncResult={syncResult}
            setSyncResult={setSyncResult}
            lastPushedCommitMessage={lastPushedCommitMessage || ''}
            onConnectGitHub={onConnectGitHub}
            onRefreshGitHubRepos={onRefreshGitHubRepos}
            onSubmitPush={handleSyncGitHub}
            onPushWithoutWorkflows={() => void handleSyncGitHub(undefined, { skipWorkflows: true })}
            onApplyPulledFiles={handleApplyPulledGitHubFiles}
            onNotify={onNotify}
          />
        </Suspense>
      )}

      {/* NPM Package Search & Bundle Inspector Modal */}
      {npmModalOpen && (
        <Suspense fallback={null}>
          <NpmPackageModal
            isOpen={npmModalOpen}
            onClose={() => setNpmModalOpen(false)}
            files={files}
            activeFilePath={resolveModuleInsertTargetPath()}
            siteTitle={siteTitle}
            isBlackSurface={isBlackSurface}
            isReadOnly={isCollabReadOnly}
            initialCategory={npmInitialCategory}
            initialQuery={npmInitialQuery}
            onWritePackageJson={handleWritePackageJson}
            onInsertIntoCode={handleInsertModuleIntoWorkspace}
            onSaveLocalModule={handleSaveLocalModuleFile}
            onOpenPackageJsonFile={() => {
              const pkg = files.find((f) => f.path.toLowerCase() === 'package.json');
              if (pkg) handleOpenFile(pkg.path);
            }}
          />
        </Suspense>
      )}


      {/* Checkpoints / Snapshots Modal */}
      {snapshotsOpen && (
        <div
          className="fixed inset-0 z-60 flex items-center justify-center bg-zinc-950/60 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Workspace checkpoints"
        >
          <div className="w-full max-w-md bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-zinc-600 dark:text-zinc-300" />
                <h3 className="text-sm font-semibold text-zinc-950 dark:text-zinc-100">
                  Workspace Checkpoints
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSnapshotsOpen(false)}
                aria-label="Close checkpoints modal"
                className="p-1.5 text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveSnapshot} className="flex items-center gap-2">
              <input
                type="text"
                value={snapshotLabel}
                onChange={(e) => setSnapshotLabel(e.target.value)}
                placeholder="Checkpoint label (e.g. Before refactor)"
                disabled={!hasFiles}
                className="flex-1 px-3 py-2 text-xs bg-white dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-700 rounded-lg text-zinc-950 dark:text-zinc-100 focus:outline-none focus:border-blue-600 disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={!hasFiles}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-lg cursor-pointer disabled:opacity-50 shrink-0"
              >
                <SaveSolidIcon className="w-3.5 h-3.5" />
                <span>Save</span>
              </button>
            </form>

            <div className="max-h-64 overflow-y-auto divide-y divide-zinc-200 dark:divide-zinc-800 border border-zinc-200 dark:border-zinc-800 rounded-lg">
              {snapshots.length === 0 ? (
                <div className="p-4 text-center text-xs text-zinc-500 dark:text-zinc-400">
                  No checkpoints saved yet. Save a restore point before editing files.
                </div>
              ) : (
                snapshots.map((snap) => (
                  <div
                    key={snap.id}
                    className="p-3 flex items-center justify-between gap-3 bg-white dark:bg-zinc-900"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-zinc-900 dark:text-zinc-100 truncate">
                        {snap.label}
                      </div>
                      <div className="text-[11px] font-mono text-zinc-400 truncate">
                        {snap.siteTitle} · {snap.files.length} files ·{' '}
                        {new Date(snap.createdAtMs).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleRestoreSnapshot(snap)}
                        className="px-2.5 py-1 text-[11px] font-medium text-blue-700 dark:text-blue-400 border border-blue-200 dark:border-blue-800 hover:bg-blue-50 dark:hover:bg-blue-950/50 rounded cursor-pointer"
                      >
                        Restore
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteSnapshot(snap.id)}
                        aria-label={`Delete ${snap.label}`}
                        className="p-1 text-zinc-400 hover:text-red-600 rounded cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Unified Publish Modal: Direct to Lostatom Site OR Live Hosting & GitHub */}
      {publishModalOpen && (
        <div
          className="fixed inset-0 z-60 flex items-center justify-center bg-black/65 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Publish workspace project"
        >
          <div className="w-full max-w-[540px] max-h-[88vh] flex flex-col bg-white dark:bg-[#09090b] border border-slate-200 dark:border-zinc-800 rounded-xl shadow-2xl overflow-hidden">
            {/* Fixed Header */}
            <div className="px-6 pt-5 pb-4 border-b border-slate-200 dark:border-zinc-800/80 shrink-0">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h3 className="text-[15px] font-semibold tracking-tight text-slate-950 dark:text-zinc-50">
                    Publish Project
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                    Publish to the Lostatom catalog or deploy to external hosting.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPublishModalOpen(false)}
                  aria-label="Close publish modal"
                  className="p-1.5 -mr-1.5 -mt-1 text-slate-400 hover:text-slate-900 dark:text-zinc-500 dark:hover:text-zinc-100 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-900 transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Clean Underline Tabs */}
              <div className="flex items-center gap-6 mt-4 -mb-4">
                <button
                  type="button"
                  onClick={() => setPublishTab('site')}
                  className={`pb-3 text-xs font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                    publishTab === 'site'
                      ? 'border-blue-600 dark:border-blue-500 text-slate-950 dark:text-zinc-50 font-semibold'
                      : 'border-transparent text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-200'
                  }`}
                >
                  Publish to Catalog
                </button>
                <button
                  type="button"
                  onClick={() => setPublishTab('hosting')}
                  className={`pb-3 text-xs font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                    publishTab === 'hosting'
                      ? 'border-blue-600 dark:border-blue-500 text-slate-950 dark:text-zinc-50 font-semibold'
                      : 'border-transparent text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-200'
                  }`}
                >
                  Live Hosting &amp; GitHub
                </button>
              </div>
            </div>

            {publishTab === 'site' ? (
              publishSuccessTitle ? (
                <div className="p-6 space-y-5 overflow-y-auto">
                  <div className="p-4 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/70 space-y-1.5">
                    <div className="flex items-center gap-2 text-sm font-semibold text-emerald-800 dark:text-emerald-300">
                      <Check className="w-4 h-4 shrink-0" />
                      <span>Published &ldquo;{publishSuccessTitle}&rdquo;</span>
                    </div>
                    <p className="text-xs text-emerald-700/90 dark:text-emerald-400">
                      Your project is live in the Lostatom catalog and ready to preview or download.
                    </p>
                  </div>
                  <div className="flex items-center gap-2.5">
                    {onBackToProjects && (
                      <button
                        type="button"
                        onClick={() => {
                          setPublishModalOpen(false);
                          onBackToProjects();
                        }}
                        className="flex-1 px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 dark:hover:bg-blue-500 rounded-lg transition-colors cursor-pointer"
                      >
                        View in Catalog
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setPublishModalOpen(false)}
                      className="flex-1 px-4 py-2 text-xs font-medium text-slate-700 dark:text-zinc-200 border border-slate-200 dark:border-zinc-800 hover:bg-slate-100 dark:hover:bg-zinc-900 rounded-lg transition-colors cursor-pointer"
                    >
                      Keep Editing
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleDirectPublishSubmit} className="flex flex-col min-h-0 flex-1">
                  {/* Scrollable Form Body */}
                  <div className="px-6 py-5 space-y-4 overflow-y-auto">
                    {publishError && (
                      <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/70 text-xs text-red-700 dark:text-red-300">
                        {publishError}
                      </div>
                    )}

                    {!user && (
                      <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 flex items-center justify-between gap-3">
                        <p className="text-xs text-slate-600 dark:text-zinc-400">
                          Sign in with Google to publish your project. Your workspace files stay open.
                        </p>
                        {onSignIn && (
                          <button
                            type="button"
                            onClick={onSignIn}
                            className="px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            Sign In
                          </button>
                        )}
                      </div>
                    )}

                    {/* Project Title */}
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1.5">
                        Project Title
                      </label>
                      <input
                        type="text"
                        required
                        minLength={2}
                        maxLength={100}
                        value={pubTitle}
                        onChange={(e) => setPubTitle(e.target.value)}
                        placeholder="e.g. Studio Portfolio"
                        className="w-full px-3 py-2 text-xs sm:text-[13px] bg-white dark:bg-[#050507] border border-slate-200 dark:border-zinc-800 rounded-lg text-slate-950 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-600 focus:outline-none focus:border-blue-600 dark:focus:border-blue-500 transition-colors"
                      />
                    </div>

                    {/* Short Description */}
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="text-xs font-medium text-slate-700 dark:text-zinc-300">
                          Description
                        </label>
                        <span className="text-[11px] font-mono tabular-nums text-slate-400 dark:text-zinc-500">
                          {pubSummary.trim().length}/320
                        </span>
                      </div>
                      <textarea
                        rows={2}
                        required
                        minLength={10}
                        maxLength={320}
                        value={pubSummary}
                        onChange={(e) => setPubSummary(e.target.value)}
                        placeholder="Summarize what this website includes and who it is built for..."
                        className="w-full px-3 py-2 text-xs bg-white dark:bg-[#050507] border border-slate-200 dark:border-zinc-800 rounded-lg text-slate-950 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-600 focus:outline-none focus:border-blue-600 dark:focus:border-blue-500 transition-colors resize-none leading-relaxed"
                      />
                    </div>

                    {/* Compact Front Page Image Dropzone */}
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="text-xs font-medium text-slate-700 dark:text-zinc-300">
                          Cover Image
                        </label>
                        <span className="text-[11px] text-slate-400 dark:text-zinc-500">
                          Optional · Shown on project card
                        </span>
                      </div>
                      {pubCoverImage ? (
                        <div className="flex items-center gap-3 p-2 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50/70 dark:bg-[#050507]">
                          <img
                            src={pubCoverImage}
                            alt="Selected project cover"
                            className="w-20 h-12 rounded-md object-cover border border-slate-200 dark:border-zinc-800 shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-medium text-slate-900 dark:text-zinc-100 truncate">
                              Front page cover ready
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-zinc-500">
                              Displayed in catalog listings
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <label className="px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-zinc-300 border border-slate-200 dark:border-zinc-800 hover:bg-white dark:hover:bg-zinc-900 rounded-md cursor-pointer transition-colors">
                              Replace
                              <input
                                type="file"
                                accept="image/*"
                                onChange={(e) => {
                                  void handlePublishCoverSelected(e.target.files);
                                  e.target.value = '';
                                }}
                                className="hidden"
                              />
                            </label>
                            <button
                              type="button"
                              onClick={() => setPubCoverImage('')}
                              aria-label="Remove cover image"
                              className="p-1.5 text-slate-400 hover:text-red-600 dark:text-zinc-500 dark:hover:text-red-400 rounded-md hover:bg-white dark:hover:bg-zinc-900 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ) : (
                        <label
                          onDragOver={(e) => {
                            e.preventDefault();
                            setPubCoverDragActive(true);
                          }}
                          onDragLeave={() => setPubCoverDragActive(false)}
                          onDrop={(e) => {
                            e.preventDefault();
                            setPubCoverDragActive(false);
                            void handlePublishCoverSelected(e.dataTransfer.files);
                          }}
                          className={`flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg border border-dashed transition-colors cursor-pointer ${
                            pubCoverDragActive
                              ? 'border-blue-600 bg-blue-50/40 dark:bg-blue-950/20'
                              : 'border-slate-300 dark:border-zinc-800 bg-slate-50/50 dark:bg-[#050507] hover:border-slate-400 dark:hover:border-zinc-700'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-8 h-8 rounded-md bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 flex items-center justify-center shrink-0">
                              <ImagePlus className="w-4 h-4 text-slate-400 dark:text-zinc-500" />
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs font-medium text-slate-700 dark:text-zinc-300">
                                {pubCoverLoading ? 'Optimizing image...' : 'Upload cover screenshot'}
                              </div>
                              <div className="text-[11px] text-slate-400 dark:text-zinc-500 truncate">
                                PNG, JPG, or WebP · Drag &amp; drop or browse
                              </div>
                            </div>
                          </div>
                          <span className="text-[11px] font-medium text-blue-600 dark:text-blue-400 shrink-0">
                            Browse
                          </span>
                          <input
                            type="file"
                            accept="image/*"
                            onChange={(e) => {
                              void handlePublishCoverSelected(e.target.files);
                              e.target.value = '';
                            }}
                            className="hidden"
                          />
                        </label>
                      )}
                    </div>

                    {/* Category & Price */}
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1.5">
                          Category
                        </label>
                        <div className="relative">
                          <select
                            value={pubCategory}
                            onChange={(e) => setPubCategory(e.target.value as ProjectCategory)}
                            className="w-full appearance-none pl-3 pr-8 py-2 text-xs bg-white dark:bg-[#050507] border border-slate-200 dark:border-zinc-800 rounded-lg text-slate-950 dark:text-zinc-100 focus:outline-none focus:border-blue-600 dark:focus:border-blue-500 cursor-pointer"
                          >
                            <option value="Landing Page">Landing Page</option>
                            <option value="Portfolio">Portfolio</option>
                            <option value="Dashboard">Dashboard</option>
                            <option value="Storefront">Storefront</option>
                            <option value="Editorial">Editorial</option>
                          </select>
                          <ChevronDown className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-500 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1.5">
                          Price
                        </label>
                        <div className="relative flex items-center">
                          <span className="absolute left-3 text-xs font-mono text-slate-400 dark:text-zinc-500 pointer-events-none">
                            $
                          </span>
                          <input
                            type="number"
                            min="0"
                            max="1000"
                            step="1"
                            value={pubPriceDollars}
                            onChange={(e) => setPubPriceDollars(e.target.value)}
                            className="w-full pl-6 pr-12 py-2 text-xs font-mono tabular-nums bg-white dark:bg-[#050507] border border-slate-200 dark:border-zinc-800 rounded-lg text-slate-950 dark:text-zinc-100 focus:outline-none focus:border-blue-600 dark:focus:border-blue-500 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                          />
                          <span className="absolute right-3 text-[11px] font-mono text-slate-400 dark:text-zinc-500 pointer-events-none">
                            {Number(pubPriceDollars) === 0 ? 'Free' : 'USD'}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Stack Label & License */}
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1.5">
                          Stack
                        </label>
                        <input
                          type="text"
                          maxLength={40}
                          value={pubStackLabel}
                          onChange={(e) => setPubStackLabel(e.target.value)}
                          placeholder="HTML · CSS · JS"
                          className="w-full px-3 py-2 text-xs bg-white dark:bg-[#050507] border border-slate-200 dark:border-zinc-800 rounded-lg text-slate-950 dark:text-zinc-100 focus:outline-none focus:border-blue-600 dark:focus:border-blue-500"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1.5">
                          License
                        </label>
                        <div className="relative">
                          <select
                            value={pubLicense}
                            onChange={(e) => setPubLicense(e.target.value as LicenseType)}
                            className="w-full appearance-none pl-3 pr-8 py-2 text-xs bg-white dark:bg-[#050507] border border-slate-200 dark:border-zinc-800 rounded-lg text-slate-950 dark:text-zinc-100 focus:outline-none focus:border-blue-600 dark:focus:border-blue-500 cursor-pointer"
                          >
                            <option value="Personal Use">Personal Use</option>
                            <option value="Personal & Client">Personal &amp; Client</option>
                          </select>
                          <ChevronDown className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-500 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Sticky Action Footer */}
                  <div className="px-6 py-3.5 border-t border-slate-200 dark:border-zinc-800/80 bg-slate-50/80 dark:bg-zinc-950/90 flex items-center justify-between gap-3 shrink-0">
                    <div className="flex items-center gap-2.5 text-[11px] text-slate-500 dark:text-zinc-400">
                      <span className="font-mono tabular-nums">
                        {files.length} {files.length === 1 ? 'file' : 'files'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <button
                        type="button"
                        onClick={async () => {
                          await downloadCleanWorkspaceZip({
                            zipFileName: `${slugify(pubTitle || workspaceProject.title)}-files`,
                            files,
                            folders: customFolders,
                          });
                          onNotify('Downloaded clean project .zip');
                        }}
                        className="inline-flex items-center gap-1 font-medium text-slate-700 dark:text-zinc-300 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer"
                      >
                        <Download className="w-3 h-3" />
                        <span>Export .zip</span>
                      </button>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setPublishModalOpen(false)}
                        className="px-3.5 py-2 text-xs font-medium text-slate-600 dark:text-zinc-300 hover:text-slate-950 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-zinc-900 rounded-lg transition-colors cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={publishingToSite || !user}
                        className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 dark:hover:bg-blue-500 rounded-lg transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                      >
                        <Rocket className="w-3.5 h-3.5" />
                        <span>{publishingToSite ? 'Publishing...' : 'Publish Project'}</span>
                      </button>
                    </div>
                  </div>
                </form>
              )
            ) : (
              <div className="p-6 space-y-2 overflow-y-auto">
                <button
                  type="button"
                  onClick={() => {
                    setPublishModalOpen(false);
                    openGitHubSetup();
                  }}
                  className="w-full px-3.5 py-2.5 text-left rounded-lg border border-slate-200 dark:border-zinc-800 hover:bg-slate-50 dark:hover:bg-zinc-900 flex items-center justify-between gap-3 transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-8 h-8 rounded-md bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 flex items-center justify-center shrink-0">
                      <GitHubLogo className="w-4 h-4 text-slate-900 dark:text-zinc-100" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 dark:text-zinc-100">
                        GitHub Pages &amp; Repo
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-zinc-400 truncate">
                        {syncResult
                          ? syncResult.pagesUrl || syncResult.repoFullName
                          : githubStatus?.connected && githubStatus.user
                            ? `Connected as @${githubStatus.user.login}`
                            : 'Push files & enable GitHub Pages'}
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-400 dark:text-zinc-500 shrink-0" />
                </button>

                {HOST_PROVIDERS.map((host) => {
                  const connected = isHostConnected(host.id);
                  const deployed = deployments[host.id];
                  return (
                    <button
                      key={host.id}
                      type="button"
                      onClick={() => {
                        setPublishModalOpen(false);
                        openDeployFor(host.id);
                      }}
                      className="w-full px-3.5 py-2.5 text-left rounded-lg border border-slate-200 dark:border-zinc-800 hover:bg-slate-50 dark:hover:bg-zinc-900 flex items-center justify-between gap-3 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="w-8 h-8 rounded-md bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 flex items-center justify-center shrink-0">
                          <ProviderLogo
                            provider={host.id}
                            className="w-4 h-4 text-slate-950 dark:text-zinc-100"
                          />
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900 dark:text-zinc-100">
                            {host.name}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-zinc-400 truncate">
                            {deployed
                              ? deployed.liveUrl
                              : connected
                                ? 'Connected & ready to deploy'
                                : 'Connect & deploy live'}
                          </div>
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-400 dark:text-zinc-500 shrink-0" />
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Collaboration Modal */}
      {collabModalOpen && (
        <Suspense fallback={null}>
          <CollaborateModal
            open={collabModalOpen}
            initialTab={collabModalTab}
            onClose={() => setCollabModalOpen(false)}
            user={user}
            onSignIn={onSignIn}
            siteTitle={siteTitle}
            fileCount={files.length}
            collabWorkspace={collabWorkspace}
            collabRole={myCollabRole}
            members={collabMembers}
            presence={collabPresence}
            collabRefs={collabRefs}
            joinRequests={collabJoinRequests}
            pendingOutgoingRequest={pendingOutgoingRequest}
            liveDiffsByPath={liveDiffsByPath}
            chatMessages={collabMessages}
            unreadChatCount={unreadChatCount}
            activeFilePath={activeFilePath}
            todos={workspaceTodos}
            activeTodoCount={activeWorkspaceTodoCount}
            notes={collabNotes}
            isReadOnly={isCollabReadOnly}
            onSendChatMessage={async (body, filePath) => {
              if (!activeCollabId || !user) return;
              await sendWorkspaceChatMessage({
                workspaceId: activeCollabId,
                user,
                body,
                filePath,
              });
            }}
            onEditChatMessage={async (messageId, body) => {
              if (!activeCollabId) return;
              await editWorkspaceChatMessage({
                workspaceId: activeCollabId,
                messageId,
                body,
              });
            }}
            onDeleteChatMessage={async (messageId) => {
              if (!activeCollabId) return;
              await deleteWorkspaceChatMessage({
                workspaceId: activeCollabId,
                messageId,
              });
            }}
            onAddTodo={handleWorkspaceAddTodo}
            onToggleTodo={handleWorkspaceToggleTodo}
            onUpdateTodo={handleWorkspaceUpdateTodo}
            onDeleteTodo={handleWorkspaceDeleteTodo}
            onClearCompletedTodos={handleWorkspaceClearCompletedTodos}
            onCreateNote={handleCollabCreateNote}
            onUpdateNote={handleCollabUpdateNote}
            onDeleteNote={handleCollabDeleteNote}
            onOpenDockedChat={(tab = 'chat') => {
              setCollabDrawerTab(tab);
              setCollabChatOpen(true);
            }}
            onJumpToFile={(filePath) => {
              handleOpenFile(filePath);
              setViewMode((prev) => (prev === 'preview' ? 'code' : prev));
            }}
            onStartLiveCollab={handleStartLiveCollab}
            onSubmitCodeRequest={async (codeInput) => {
              if (!user) throw new Error('Sign in with Google first.');
              const res = await submitCodeJoinRequest({ user, rawCodeInput: codeInput });
              if (res.kind === 'already_member') {
                await handleJoinCollabRoom(res.workspaceId, res.code);
                setPendingOutgoingRequest(null);
                setCollabModalOpen(false);
              } else {
                setPendingOutgoingRequest({
                  workspaceId: res.workspaceId,
                  workspaceTitle: res.workspaceTitle,
                  ownerName: res.ownerName,
                  code: res.code,
                  status: 'pending',
                  assignedRole: 'none',
                });
                onNotify(`Invite request sent to ${res.ownerName}. Waiting for approval.`);
              }
            }}
            onCancelOutgoingRequest={async () => {
              if (!pendingOutgoingRequest || !user) return;
              const wsId = pendingOutgoingRequest.workspaceId;
              setPendingOutgoingRequest(null);
              await cancelOwnJoinRequest({ workspaceId: wsId, userId: user.uid }).catch(() => {});
              onNotify('Cancelled collaboration request.');
            }}
            onApproveJoinRequest={async (req, role) => {
              if (!activeCollabId || !collabWorkspace) return;
              await approveWorkspaceJoinRequest({
                workspaceId: activeCollabId,
                requesterUid: req.userId,
                requesterDisplayName: req.displayName,
                role,
                inviteCode: collabWorkspace.inviteCode,
              });
              onNotify(`Accepted ${req.displayName} (${role === 'editor' ? 'Write' : 'Read'}).`);
            }}
            onDeclineJoinRequest={async (req) => {
              if (!activeCollabId) return;
              await declineWorkspaceJoinRequest({
                workspaceId: activeCollabId,
                requesterUid: req.userId,
              });
              onNotify(`Declined request from ${req.displayName}.`);
            }}
            onJoinRoom={handleJoinCollabRoom}
            onUpdateAccess={async (nextAccess) => {
              if (!activeCollabId || !user) return;
              await syncWorkspaceMetadataToCloud({
                workspaceId: activeCollabId,
                user,
                isOwner: true,
                defaultAccess: nextAccess,
              });
              onNotify('Updated collaboration mode.');
            }}
            onRegenerateCode={async () => {
              if (!activeCollabId || !user || !collabWorkspace) return;
              const nextCode = await regenerateWorkspaceCollabCode({
                workspaceId: activeCollabId,
                user,
                oldCode: collabWorkspace.inviteCode,
                workspaceTitle: collabWorkspace.title,
              });
              onUpdateCollabRoute?.(activeCollabId, nextCode);
              setCollabWorkspace((prev) => (prev ? { ...prev, inviteCode: nextCode } : prev));
              const displayNextCode = formatCollabCodeDisplay(nextCode);
              try {
                await navigator.clipboard.writeText(displayNextCode);
                onNotify(`New collaboration code ${displayNextCode} generated & copied.`);
              } catch {
                onNotify(`Generated new collaboration code: ${displayNextCode}`);
              }
            }}
            onChangeMemberRole={async (memberUid, role) => {
              if (!activeCollabId) return;
              await updateMemberRoleInCloud({ workspaceId: activeCollabId, memberUid, role });
              onNotify(`Updated collaborator role to ${role === 'editor' ? 'Write' : 'Read'}.`);
            }}
            onRemoveMember={async (memberUid) => {
              if (!activeCollabId) return;
              await removeMemberFromCloud({ workspaceId: activeCollabId, memberUid });
              onNotify('Removed collaborator from workspace.');
            }}
            onLeaveRoom={async () => {
              if (!activeCollabId || !user) return;
              const leavingId = activeCollabId;
              setActiveCollabId(null);
              setCollabWorkspace(null);
              setCollabMembers([]);
              setCollabPresence([]);
              setCollabJoinRequests([]);
              setCollabMessages([]);
              setCollabNotes([]);
              setCollabChatOpen(false);
              setLiveDiffsByPath({});
              lastCloudContentRef.current = {};
              hasInitializedCloudBaselineRef.current = false;
              onUpdateCollabRoute?.(null);
              await leaveSharedWorkspace({ workspaceId: leavingId, user });
              clearActiveWorkspaceState();
              onNotify('Left shared workspace.');
            }}
            onDetachToLocal={handleDetachFromCollab}
            onDeleteCloudRoom={async () => {
              if (!activeCollabId || !user) return;
              const deletingId = activeCollabId;
              const oldCode = collabWorkspace?.inviteCode;
              setActiveCollabId(null);
              setCollabWorkspace(null);
              setCollabMembers([]);
              setCollabPresence([]);
              setCollabJoinRequests([]);
              setCollabMessages([]);
              setCollabNotes([]);
              setCollabChatOpen(false);
              setLiveDiffsByPath({});
              lastCloudContentRef.current = {};
              hasInitializedCloudBaselineRef.current = false;
              onUpdateCollabRoute?.(null);
              await deleteSharedWorkspaceFromCloud({
                workspaceId: deletingId,
                user,
                inviteCode: oldCode,
              });
              clearActiveWorkspaceState();
              onNotify('Ended cloud collaboration room.');
            }}
            onJumpToFileDiff={(filePath, firstLine) => {
              handleOpenFile(filePath);
              setViewMode((prev) => (prev === 'preview' ? 'code' : prev));
              setFocusLineRequest({
                path: filePath,
                line: Math.max(1, firstLine),
                nonce: Date.now(),
              });
            }}
            onClearAllDiffs={() => {
              setLiveDiffsByPath({});
              onNotify('Marked all collaborator changes as reviewed.');
            }}
            onNotify={onNotify}
          />
        </Suspense>
      )}

      {/* Multi-Host Deploy Modal */}
      {deployOpen && (
        <Suspense fallback={null}>
          <DeployModal
            isOpen={deployOpen}
            initialProvider={deployProvider}
            project={workspaceProject}
            htmlCode={derivedCode.htmlCode}
            cssCode={derivedCode.cssCode}
            jsCode={derivedCode.jsCode}
            files={files}
            customDomain={customDomain}
            deployStatus={deployStatus}
            onRefreshStatus={onRefreshDeployStatus}
            onDeployed={(res) => {
              setDeployments((prev) => ({ ...prev, [res.provider]: res }));
              onNotify(`Deployed live to ${res.liveUrl}`);
            }}
            onClose={() => setDeployOpen(false)}
          />
        </Suspense>
      )}

      {/* To-Do List Popup Modal */}
      {todoPanelOpen && (
        <Suspense fallback={null}>
          <TodoListPanel
            isOpen={todoPanelOpen}
            onClose={() => setTodoPanelOpen(false)}
            todos={workspaceTodos}
            isSharedRoom={Boolean(activeCollabId)}
            sharedRoomTitle={collabWorkspace?.title || siteTitle}
            isReadOnly={isCollabReadOnly}
            isSignedIn={Boolean(user)}
            onSignIn={onSignIn}
            currentProjectKey={workspaceTodoProjectKey}
            currentProjectLabel={workspaceTodoProjectLabel}
            onAddTodo={handleWorkspaceAddTodo}
            onToggleTodo={handleWorkspaceToggleTodo}
            onUpdateTodo={handleWorkspaceUpdateTodo}
            onDeleteTodo={handleWorkspaceDeleteTodo}
            onClearCompleted={handleWorkspaceClearCompletedTodos}
          />
        </Suspense>
      )}

      {/* Quick Multi-Line Code Swap Modal */}
      {codeSwapOpen && (
        <Suspense fallback={null}>
          <CodeSwapModal
            isOpen={codeSwapOpen}
            onClose={() => setCodeSwapOpen(false)}
            files={files}
            activeFilePath={activeFilePath}
            initialFindCode={codeSwapPrefillFind}
            isReadOnly={isCollabReadOnly}
            onApplyFileUpdates={(updates) => {
              for (const u of updates) {
                handleUpdateFileContentByPath(u.path, u.nextContent, 'push');
              }
              const primary = updates[0];
              if (primary) {
                handleOpenFile(primary.path);
                if (viewMode === 'preview') {
                  setViewMode(window.innerWidth >= 768 ? 'split' : 'code');
                }
                if (primary.focusLine) {
                  setFocusLineRequest({
                    path: primary.path,
                    line: primary.focusLine,
                    nonce: Date.now(),
                  });
                }
              }
            }}
            onJumpToMatch={(filePath, line, start, end) => {
              handleOpenFile(filePath);
              if (viewMode === 'preview') {
                setViewMode(window.innerWidth >= 768 ? 'split' : 'code');
              }
              window.setTimeout(() => {
                setFocusSearchRequest({
                  path: filePath,
                  line,
                  start,
                  end,
                  focusTextarea: false,
                  nonce: Date.now(),
                });
              }, 30);
            }}
            onNotify={onNotify}
          />
        </Suspense>
      )}

      {/* Bulk Create Folders & Files Modal */}
      {bulkStructureOpen && (
        <Suspense fallback={null}>
          <BulkStructureModal
            isOpen={bulkStructureOpen}
            onClose={() => setBulkStructureOpen(false)}
            existingFiles={files}
            existingFolders={customFolders}
            initialBaseFolder={bulkStructureBaseDir}
            isReadOnly={isCollabReadOnly}
            onCreateStructure={handleBulkCreateStructure}
            onNotify={onNotify}
          />
        </Suspense>
      )}

      {/* Full-Screen Interactive Branch Tree Map Modal */}
      {treeMapOpen && (
        <Suspense fallback={null}>
          <WorkspaceTreeMapModal
            isOpen={treeMapOpen}
            onClose={() => setTreeMapOpen(false)}
            projectTitle={siteTitle}
            files={files}
            customFolders={customFolders}
            activeFilePath={activeFilePath}
            unsavedPaths={unsavedPaths}
            isReadOnly={isCollabReadOnly}
            isBlackSurface={isBlackSurface}
            onOpenFile={(path) => {
              handleOpenFile(path);
            }}
            onCreateFile={handleTreeMapCreateFile}
            onCreateFolder={handleTreeMapCreateFolder}
            onMoveNode={handleTreeMapMoveNode}
            onSwapNodes={handleTreeMapSwapNodes}
          />
        </Suspense>
      )}

      {/* Keyboard Shortcuts List Modal */}
      {shortcutsOpen && (
        <Suspense fallback={null}>
          <ShortcutsModal
            isOpen={shortcutsOpen}
            onClose={() => setShortcutsOpen(false)}
          />
        </Suspense>
      )}

      {/* Full-Site Bug, Error & Security Audit with Gemini AI Summary */}
      {auditModalOpen && (
        <Suspense fallback={null}>
          <SiteAuditModal
            isOpen={auditModalOpen}
            onClose={() => setAuditModalOpen(false)}
            projectTitle={siteTitle}
            files={files}
            isBlackSurface={isBlackSurface}
            onJumpToFile={(filePath, line) => {
              handleOpenFile(filePath);
              if (viewMode === 'preview') {
                setViewMode(window.innerWidth >= 768 ? 'split' : 'code');
              }
              if (line && line > 0) {
                window.setTimeout(() => {
                  setFocusLineRequest({
                    path: filePath,
                    line,
                    nonce: Date.now(),
                  });
                }, 30);
              }
            }}
            onNotify={onNotify}
          />
        </Suspense>
      )}

      {/* Dedicated Workspace Command Terminal */}
      {commandTerminalOpen && (
        <Suspense fallback={null}>
          <StudioCommandTerminal
            isOpen={commandTerminalOpen}
            onClose={() => setCommandTerminalOpen(false)}
            siteTitle={siteTitle}
            files={files}
            customFolders={customFolders}
            isBlackSurface={isBlackSurface}
            actions={
              {
                openCollab: (tab) => {
                  setCollabModalTab(tab);
                  setCollabModalOpen(true);
                  const label =
                    tab === 'join'
                      ? 'Join Collaboration Room'
                      : tab === 'changes'
                        ? 'Live Collaboration Changes'
                        : tab === 'chat'
                          ? 'Team Chat'
                          : tab === 'todos'
                            ? 'Team To-Do List'
                            : tab === 'notebook'
                              ? 'Shared Notebook'
                              : 'Collaboration Room';
                  return { ok: true, message: `Opened ${label}`, closeTerminal: true };
                },
                toggleChat: () => {
                  if (activeCollabId) {
                    setCollabChatOpen((v) => !v);
                    return {
                      ok: true,
                      message: collabChatOpen ? 'Closed Team Chat' : 'Opened Team Chat',
                      closeTerminal: true,
                    };
                  }
                  setCollabModalTab('share');
                  setCollabModalOpen(true);
                  return {
                    ok: true,
                    message: 'Opened Collaboration Room — start or join a room to use Team Chat',
                    closeTerminal: true,
                  };
                },
                createFile: (rawPath) => {
                  if (isCollabReadOnly) {
                    return { ok: false, message: 'View-only access: ask the owner for Editor permissions.' };
                  }
                  if (!rawPath || !rawPath.trim()) {
                    setSidebarOpen(true);
                    setCreatingFolder(false);
                    setCreatingFile(true);
                    setNewFilename('');
                    window.setTimeout(() => {
                      newFileInputRef.current?.focus();
                    }, 30);
                    return {
                      ok: true,
                      message: 'Opened New File input in explorer sidebar',
                      closeTerminal: true,
                    };
                  }
                  const created = handleTreeMapCreateFile(rawPath);
                  if (!created) {
                    return { ok: false, message: `Could not create file "${rawPath}"` };
                  }
                  if (viewMode === 'preview') {
                    setViewMode(window.innerWidth >= 768 ? 'split' : 'code');
                  }
                  return {
                    ok: true,
                    message: `Created and opened ${created}`,
                  };
                },
                touchFiles: (rawPaths) => {
                  if (isCollabReadOnly) {
                    return { ok: false, message: 'View-only access: ask the owner for Editor permissions.' };
                  }
                  const seen = new Set<string>();
                  const created: string[] = [];
                  const existingPaths: string[] = [];
                  const newFileObjects: WorkspaceFile[] = [];

                  for (const raw of rawPaths) {
                    const cleanPath = normalizeWorkspacePath(raw.trim());
                    if (!cleanPath) continue;
                    const lower = cleanPath.toLowerCase();
                    if (seen.has(lower)) continue;
                    seen.add(lower);

                    const existing = files.find((f) => f.path.toLowerCase() === lower);
                    if (existing) {
                      existingPaths.push(existing.path);
                      continue;
                    }
                    created.push(cleanPath);
                    newFileObjects.push({ path: cleanPath, content: '', isBinary: false });
                  }

                  if (created.length === 0 && existingPaths.length === 0) {
                    return { ok: false, message: 'Provide valid file path(s), e.g. touch index.html app.js' };
                  }

                  if (newFileObjects.length > 0) {
                    const dirUpdates: Record<string, boolean> = {};
                    for (const fileObj of newFileObjects) {
                      lastLocalTypedAtRef.current[fileObj.path] = Date.now();
                      const parts = fileObj.path.split('/').slice(0, -1);
                      let accum = '';
                      for (const part of parts) {
                        accum = accum ? `${accum}/${part}` : part;
                        dirUpdates[accum] = false;
                      }
                    }
                    if (Object.keys(dirUpdates).length > 0) {
                      setCollapsedDirs((prev) => ({ ...prev, ...dirUpdates }));
                    }

                    setFiles((prev) => [...prev, ...newFileObjects]);
                    setOpenTabs((prev) => {
                      const next = [...prev];
                      for (const p of created) {
                        if (!next.includes(p)) next.push(p);
                      }
                      return next;
                    });
                    setActiveFilePath(created[created.length - 1]);
                    setUnsavedPaths((prev) => Array.from(new Set([...prev, ...created])));
                    setSessionTouchedPaths((prev) => Array.from(new Set([...prev, ...created])));
                    if (!sourceOrigin) setSourceOrigin('Custom');
                    if (viewMode === 'preview') {
                      setViewMode(window.innerWidth >= 768 ? 'split' : 'code');
                    }

                    if (activeCollabId && user) {
                      for (const fileObj of newFileObjects) {
                        syncWorkspaceFileToCloud({
                          workspaceId: activeCollabId,
                          user,
                          file: fileObj,
                          existsInCloud: cloudFilePathsRef.current.has(fileObj.path),
                        })
                          .then((ok) => {
                            if (ok) cloudFilePathsRef.current.add(fileObj.path);
                          })
                          .catch(() => {});
                      }
                    }

                    onNotify(
                      created.length === 1 ? `Created ${created[0]}` : `Created ${created.length} files`,
                    );
                  }

                  const detailLines = [
                    ...created.map((p) => ({ text: `+ ${p}`, filePath: p })),
                    ...existingPaths.map((p) => ({ text: `= ${p} (already exists)`, filePath: p })),
                  ];

                  return {
                    ok: true,
                    message:
                      created.length > 0
                        ? created.length === 1
                          ? `Created ${created[0]}`
                          : `Created ${created.length} files`
                        : `Already exists (${existingPaths.length} ${existingPaths.length === 1 ? 'file' : 'files'})`,
                    detailLines,
                  };
                },
                writeFile: (rawPath, content, mode = 'overwrite') => {
                  if (isCollabReadOnly) {
                    return { ok: false, message: 'View-only access: ask the owner for Editor permissions.' };
                  }
                  const cleanPath = normalizeWorkspacePath(rawPath.trim());
                  if (!cleanPath) {
                    return { ok: false, message: 'Specify a valid file path.' };
                  }
                  const existing = files.find((f) => f.path.toLowerCase() === cleanPath.toLowerCase());
                  if (existing?.isBinary) {
                    return { ok: false, message: `Cannot write text to binary file ${existing.path}` };
                  }
                  const targetPath = existing ? existing.path : cleanPath;
                  const nextContent =
                    mode === 'append' && existing
                      ? existing.content
                        ? `${existing.content.replace(/\n$/, '')}\n${content}`
                        : content
                      : content;

                  const parts = targetPath.split('/').slice(0, -1);
                  if (parts.length > 0) {
                    setCollapsedDirs((prev) => {
                      const next = { ...prev };
                      let accum = '';
                      for (const part of parts) {
                        accum = accum ? `${accum}/${part}` : part;
                        next[accum] = false;
                      }
                      return next;
                    });
                  }

                  upsertWorkspaceTextFile(targetPath, nextContent, { openFileTab: true });
                  if (viewMode === 'preview') {
                    setViewMode(window.innerWidth >= 768 ? 'split' : 'code');
                  }
                  onNotify(`${existing ? 'Updated' : 'Created'} ${targetPath}`);
                  return {
                    ok: true,
                    message: `${existing ? (mode === 'append' ? 'Appended to' : 'Updated') : 'Created'} ${targetPath} (${nextContent.length} chars)`,
                    detailLines: [{ text: targetPath, filePath: targetPath }],
                  };
                },
                copyFile: (srcQuery, rawDest) => {
                  if (isCollabReadOnly) {
                    return { ok: false, message: 'View-only access: ask the owner for Editor permissions.' };
                  }
                  const q = srcQuery.trim().toLowerCase();
                  const src =
                    files.find((f) => f.path.toLowerCase() === q) ||
                    files.find((f) => f.path.toLowerCase().split('/').pop() === q);
                  if (!src) {
                    return { ok: false, message: `cp: cannot stat '${srcQuery}': No such file` };
                  }
                  const cleanDest = normalizeWorkspacePath(rawDest.trim());
                  if (!cleanDest) {
                    return { ok: false, message: 'Specify a valid destination path.' };
                  }
                  if (src.path.toLowerCase() === cleanDest.toLowerCase()) {
                    return { ok: false, message: `cp: '${src.path}' and '${cleanDest}' are the same file` };
                  }

                  const copiedFile: WorkspaceFile = {
                    path: cleanDest,
                    content: src.content,
                    isBinary: src.isBinary,
                  };
                  lastLocalTypedAtRef.current[cleanDest] = Date.now();
                  const parts = cleanDest.split('/').slice(0, -1);
                  if (parts.length > 0) {
                    setCollapsedDirs((prev) => {
                      const next = { ...prev };
                      let accum = '';
                      for (const part of parts) {
                        accum = accum ? `${accum}/${part}` : part;
                        next[accum] = false;
                      }
                      return next;
                    });
                  }

                  setFiles((prev) => {
                    const idx = prev.findIndex((f) => f.path.toLowerCase() === cleanDest.toLowerCase());
                    if (idx >= 0) {
                      const next = [...prev];
                      next[idx] = copiedFile;
                      return next;
                    }
                    return [...prev, copiedFile];
                  });

                  if (!src.isBinary) {
                    setOpenTabs((prev) => (prev.includes(cleanDest) ? prev : [...prev, cleanDest]));
                    setActiveFilePath(cleanDest);
                  }
                  setUnsavedPaths((prev) => Array.from(new Set([...prev, cleanDest])));
                  setSessionTouchedPaths((prev) => Array.from(new Set([...prev, cleanDest])));
                  if (!sourceOrigin) setSourceOrigin('Custom');
                  if (activeCollabId && user) {
                    syncWorkspaceFileToCloud({
                      workspaceId: activeCollabId,
                      user,
                      file: copiedFile,
                      existsInCloud: cloudFilePathsRef.current.has(cleanDest),
                    })
                      .then((ok) => {
                        if (ok) cloudFilePathsRef.current.add(cleanDest);
                      })
                      .catch(() => {});
                  }
                  onNotify(`Copied ${src.path} to ${cleanDest}`);
                  return {
                    ok: true,
                    message: `Copied ${src.path} -> ${cleanDest}`,
                    detailLines: [{ text: `+ ${cleanDest}`, filePath: cleanDest }],
                  };
                },
                createFolder: (rawPath) => {
                  if (isCollabReadOnly) {
                    return { ok: false, message: 'View-only access: ask the owner for Editor permissions.' };
                  }
                  if (!rawPath || !rawPath.trim()) {
                    setSidebarOpen(true);
                    setCreatingFile(false);
                    setCreatingFolder(true);
                    setNewFolderName('');
                    return {
                      ok: true,
                      message: 'Opened New Folder input in explorer sidebar',
                      closeTerminal: true,
                    };
                  }
                  const created = handleTreeMapCreateFolder(rawPath);
                  if (!created) {
                    return { ok: false, message: `Could not create folder "${rawPath}"` };
                  }
                  return { ok: true, message: `Created folder ${created}/` };
                },
                openFile: (query) => {
                  const q = query.trim().toLowerCase();
                  if (!q) return { ok: false, message: 'Specify a file path to open.' };
                  const exact = files.find((f) => f.path.toLowerCase() === q);
                  const suffix =
                    exact ||
                    files.find(
                      (f) =>
                        f.path.toLowerCase().endsWith(`/${q}`) ||
                        f.path.toLowerCase().split('/').pop() === q,
                    );
                  const partial = suffix ? [suffix] : files.filter((f) => f.path.toLowerCase().includes(q));
                  if (partial.length === 0) {
                    return { ok: false, message: `No file found matching "${query}"` };
                  }
                  if (partial.length === 1) {
                    handleOpenFile(partial[0].path);
                    return {
                      ok: true,
                      message: `Opened ${partial[0].path}`,
                      closeTerminal: true,
                    };
                  }
                  return {
                    ok: true,
                    message: `Multiple files matched "${query}" — click one to open:`,
                    detailLines: partial.slice(0, 12).map((f) => ({ text: f.path, filePath: f.path })),
                  };
                },
                deleteFile: (query) => {
                  if (isCollabReadOnly) {
                    return { ok: false, message: 'View-only access: ask the owner for Editor permissions.' };
                  }
                  const q = query.trim().toLowerCase();
                  const exact = files.find((f) => f.path.toLowerCase() === q);
                  const byName = exact
                    ? [exact]
                    : files.filter((f) => f.path.toLowerCase().split('/').pop() === q);
                  const matches = byName.length > 0 ? byName : files.filter((f) => f.path.toLowerCase().includes(q));
                  if (matches.length === 0) {
                    return { ok: false, message: `No file found matching "${query}"` };
                  }
                  if (matches.length > 1) {
                    return {
                      ok: false,
                      message: `Multiple files match "${query}" — pass the full path:`,
                      detailLines: matches.slice(0, 8).map((f) => ({ text: `  ${f.path}` })),
                    };
                  }
                  executeDeleteFile(matches[0].path);
                  return { ok: true, message: `Deleted ${matches[0].path}` };
                },
                renameFile: (oldQuery, nextPath) => {
                  if (isCollabReadOnly) {
                    return { ok: false, message: 'View-only access: ask the owner for Editor permissions.' };
                  }
                  const q = oldQuery.trim().toLowerCase();
                  const match =
                    files.find((f) => f.path.toLowerCase() === q) ||
                    files.find((f) => f.path.toLowerCase().split('/').pop() === q);
                  if (!match) {
                    return { ok: false, message: `File "${oldQuery}" not found.` };
                  }
                  const cleanNext = normalizeWorkspacePath(nextPath.trim());
                  if (!cleanNext) {
                    return { ok: false, message: 'Target path cannot be empty.' };
                  }
                  const ok = moveSingleFilePath(match.path, cleanNext);
                  return ok
                    ? { ok: true, message: `Renamed ${match.path} -> ${cleanNext}` }
                    : { ok: false, message: `Could not rename ${match.path} to ${cleanNext}` };
                },
                listFiles: () => {
                  if (files.length === 0 && customFolders.length === 0) {
                    return {
                      ok: true,
                      message: 'Workspace is empty — use "file add index.html" to create your first file.',
                    };
                  }
                  const sortedFiles = [...files].sort((a, b) => a.path.localeCompare(b.path));
                  const detailLines: Array<{ text: string; filePath?: string }> = [
                    ...customFolders.map((d) => ({ text: `${d}/` })),
                    ...sortedFiles.map((f) => ({
                      text: `${f.path} (${f.isBinary ? 'binary' : `${f.content.length} chars`})`,
                      filePath: f.path,
                    })),
                  ];
                  return {
                    ok: true,
                    message: `${files.length} ${files.length === 1 ? 'file' : 'files'}${
                      customFolders.length > 0 ? `, ${customFolders.length} folders` : ''
                    } — click any file below to open`,
                    detailLines,
                  };
                },
                openTreeMap: () => {
                  if (!hasTreeEntries) {
                    return { ok: false, message: 'Add or upload files before opening Tree Map.' };
                  }
                  setTreeMapOpen(true);
                  return { ok: true, message: 'Opened Visual Tree Map', closeTerminal: true };
                },
                openBulkStructure: () => {
                  if (isCollabReadOnly) {
                    return { ok: false, message: 'View-only access: ask the owner for Editor permissions.' };
                  }
                  setBulkStructureBaseDir('');
                  setBulkStructureOpen(true);
                  return { ok: true, message: 'Opened Paste Structure modal', closeTerminal: true };
                },
                triggerUploadFiles: () => {
                  if (isCollabReadOnly) {
                    return { ok: false, message: 'View-only access: ask the owner for Editor permissions.' };
                  }
                  setAddFilesTargetDir('');
                  addFilesInputRef.current?.click();
                  return { ok: true, message: 'Opened file upload picker', closeTerminal: true };
                },
                triggerUploadFolder: () => {
                  if (isCollabReadOnly) {
                    return { ok: false, message: 'View-only access: ask the owner for Editor permissions.' };
                  }
                  folderInputRef.current?.click();
                  return { ok: true, message: 'Opened folder upload picker', closeTerminal: true };
                },
                exportZip: async () => {
                  if (!hasTreeEntries) {
                    return { ok: false, message: 'Create or upload a file or folder before exporting.' };
                  }
                  await downloadCleanWorkspaceZip({
                    zipFileName: `${workspaceProject.slug}-files`,
                    files,
                    folders: customFolders,
                  });
                  return {
                    ok: true,
                    message: `Downloaded ${workspaceProject.slug}-files.zip (${files.length} files)`,
                  };
                },
                openNpm: (category, query) => {
                  setNpmInitialCategory(category ?? 'all');
                  setNpmInitialQuery(query ?? '');
                  setNpmModalOpen(true);
                  return {
                    ok: true,
                    message:
                      category === 'camera'
                        ? 'Opened Camera & Vision libraries'
                        : query
                          ? `Opened NPM Packages searching "${query}"`
                          : 'Opened Libraries & NPM Packages',
                    closeTerminal: true,
                  };
                },
                installNpmPackage: async (spec) => {
                  if (isCollabReadOnly) {
                    return { ok: false, message: 'View-only access: ask the owner for Editor permissions.' };
                  }
                  const trimmedSpec = spec.trim();
                  if (!trimmedSpec) {
                    return { ok: false, message: 'Specify a package name, e.g. install react-webcam' };
                  }
                  let pkgName = trimmedSpec;
                  let pinnedVersion: string | undefined;
                  const lastAt = trimmedSpec.lastIndexOf('@');
                  if (lastAt > 0) {
                    pkgName = trimmedSpec.slice(0, lastAt);
                    pinnedVersion = trimmedSpec.slice(lastAt + 1);
                  }
                  try {
                    const info = await fetchNpmPackageSize(pkgName, pinnedVersion);
                    const pkgState = parsePackageJsonDeps(files);
                    const existingFile = files.find(
                      (f) => !f.isBinary && f.path.toLowerCase() === 'package.json',
                    );
                    const versionRange = pinnedVersion ? pinnedVersion : `^${info.version}`;
                    const nextContent = buildUpdatedPackageJsonContent({
                      existingContent: existingFile?.content ?? null,
                      projectTitle: siteTitle,
                      packageName: info.name,
                      versionRange,
                      section: 'dependencies',
                    });
                    handleWritePackageJson(
                      nextContent,
                      `Added ${info.name}@${versionRange} to package.json`,
                    );
                    if (!pkgState.valid) {
                      return { ok: false, message: 'Existing package.json has invalid JSON.' };
                    }
                    return {
                      ok: true,
                      message: `Added ${info.name} (${versionRange}) to package.json`,
                    };
                  } catch (err) {
                    return {
                      ok: false,
                      message:
                        err instanceof Error
                          ? err.message
                          : `Could not resolve npm package "${pkgName}"`,
                    };
                  }
                },
                removeNpmPackage: (name) => {
                  if (isCollabReadOnly) {
                    return { ok: false, message: 'View-only access: ask the owner for Editor permissions.' };
                  }
                  const existingFile = files.find(
                    (f) => !f.isBinary && f.path.toLowerCase() === 'package.json',
                  );
                  if (!existingFile) {
                    return { ok: false, message: 'No package.json found in workspace.' };
                  }
                  try {
                    const nextContent = buildRemovedPackageJsonContent(existingFile.content, name.trim());
                    handleWritePackageJson(nextContent, `Removed ${name.trim()} from package.json`);
                    return { ok: true, message: `Removed ${name.trim()} from package.json` };
                  } catch (err) {
                    return {
                      ok: false,
                      message: err instanceof Error ? err.message : 'Unable to update package.json.',
                    };
                  }
                },
                openAudit: () => {
                  setAuditModalOpen(true);
                  return { ok: true, message: 'Opened Security & Code Audit', closeTerminal: true };
                },
                openCodeSwap: () => {
                  if (!hasFiles) return { ok: false, message: 'Add workspace files before using Code Swap.' };
                  setCodeSwapPrefillFind('');
                  setCodeSwapOpen(true);
                  return { ok: true, message: 'Opened Quick Code Swap', closeTerminal: true };
                },
                openFindReplace: (inFiles, query) => {
                  if (!hasFiles) return { ok: false, message: 'Add workspace files before searching.' };
                  if (query) setFindQuery(query);
                  openFindReplace({ showReplace: false, scope: inFiles ? 'project' : 'file' });
                  return {
                    ok: true,
                    message: inFiles ? 'Opened Find Across All Files' : 'Opened Find in File',
                    closeTerminal: true,
                  };
                },
                openTasks: () => {
                  setTodoPanelOpen(true);
                  return { ok: true, message: 'Opened Workspace Tasks', closeTerminal: true };
                },
                addTask: async (title) => {
                  const clean = title.trim();
                  if (!clean) return { ok: false, message: 'Provide a task title.' };
                  await handleWorkspaceAddTodo(clean, 'medium');
                  return { ok: true, message: `Added task: "${clean}"` };
                },
                saveProject: () => {
                  const ok = handleSaveProject();
                  return ok
                    ? { ok: true, message: activeCollabId ? 'Workspace synced cleanly' : 'Project saved cleanly' }
                    : { ok: false, message: 'Unable to save right now.' };
                },
                openCheckpoints: () => {
                  setSnapshotsOpen(true);
                  return { ok: true, message: 'Opened Workspace Checkpoints', closeTerminal: true };
                },
                createCheckpoint: (label) => {
                  if (!hasFiles) return { ok: false, message: 'Add files before saving a checkpoint.' };
                  const cleanLabel =
                    label?.trim() || `Checkpoint ${snapshots.length + 1} (${files.length} files)`;
                  const nextSnap: WorkspaceSnapshot = {
                    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
                    label: cleanLabel,
                    siteTitle,
                    createdAtMs: Date.now(),
                    files: compactFilesForStorage(files, 1_200_000),
                  };
                  const nextList = [nextSnap, ...snapshots].slice(0, 8);
                  setSnapshots(nextList);
                  try {
                    window.localStorage.setItem(WORKSPACE_SNAPSHOTS_KEY, JSON.stringify(nextList));
                  } catch {
                    // ignore storage quota limit
                  }
                  onNotify(`Saved checkpoint "${cleanLabel}"`);
                  return { ok: true, message: `Saved checkpoint "${cleanLabel}"` };
                },
                openShortcuts: () => {
                  setShortcutsOpen(true);
                  return { ok: true, message: 'Opened Keyboard Shortcuts', closeTerminal: true };
                },
                openLibrary: () => {
                  if (!onToggleLibrary) {
                    return { ok: false, message: 'Library drawer is unavailable in this view.' };
                  }
                  onToggleLibrary();
                  return { ok: true, message: 'Opened My Library drawer', closeTerminal: true };
                },
                openNewProject: () => {
                  setNewProjectModalOpen(true);
                  return { ok: true, message: 'Opened New Project modal', closeTerminal: true };
                },
                openGitHubTab: (tab) => {
                  if (!hasFiles && tab !== 'pull') {
                    return {
                      ok: false,
                      message: 'Add files or pull from a repo before opening GitHub Push/Diff.',
                    };
                  }
                  openGitHubSetup('existing', tab);
                  return {
                    ok: true,
                    message: `Opened GitHub (${tab})`,
                    closeTerminal: true,
                  };
                },
                openGitHubImport: () => {
                  guardUnsavedAction({ kind: 'open_import_github' });
                  return { ok: true, message: 'Opened Import from GitHub', closeTerminal: true };
                },
                openDeploy: (provider) => {
                  if (!hasFiles) {
                    return { ok: false, message: 'Add or upload files before deploying.' };
                  }
                  openDeployFor(provider ?? deployProvider);
                  return {
                    ok: true,
                    message: `Opened Deploy modal (${provider ?? deployProvider})`,
                    closeTerminal: true,
                  };
                },
                openPublishSite: () => {
                  if (!hasFiles) {
                    return { ok: false, message: 'Create or upload at least one file before publishing.' };
                  }
                  openPublishModal('site');
                  return { ok: true, message: 'Opened Publish Site modal', closeTerminal: true };
                },
                setViewMode: (mode) => {
                  setViewMode(mode);
                  return {
                    ok: true,
                    message: `Switched workspace view to ${mode}`,
                    closeTerminal: true,
                  };
                },
                setViewport: (size) => {
                  setViewport(size);
                  if (viewMode === 'code') setViewMode('split');
                  return {
                    ok: true,
                    message: `Preview viewport set to ${size}`,
                    closeTerminal: true,
                  };
                },
                adjustZoom: (mode) => {
                  if (mode === 'in') {
                    stepPreviewZoom(1);
                    return { ok: true, message: 'Zoomed preview in' };
                  }
                  if (mode === 'out') {
                    stepPreviewZoom(-1);
                    return { ok: true, message: 'Zoomed preview out' };
                  }
                  if (mode === 'reset') {
                    updatePreviewZoom(100);
                    return { ok: true, message: 'Reset preview zoom to 100%' };
                  }
                  updatePreviewZoom(mode);
                  return { ok: true, message: `Preview zoom set to ${mode}%` };
                },
                reloadPreview: () => {
                  setPreviewNonce((n) => n + 1);
                  return { ok: true, message: 'Reloaded Live Preview' };
                },
                toggleFullscreen: () => {
                  if (!hasFiles) return { ok: false, message: 'Add files before entering fullscreen preview.' };
                  setPreviewFullscreen((v) => !v);
                  return {
                    ok: true,
                    message: previewFullscreen ? 'Exited fullscreen preview' : 'Entered fullscreen preview',
                    closeTerminal: true,
                  };
                },
                openRuntimeConsole: () => {
                  setConsoleOpen(true);
                  return {
                    ok: true,
                    message: 'Opened Runtime & Preview Console',
                    closeTerminal: true,
                  };
                },
                toggleLocalServer: async () => {
                  if (!hasFiles) return { ok: false, message: 'Add files before starting Local Server.' };
                  await handleToggleLocalServer();
                  return {
                    ok: true,
                    message: localServerEnabled ? 'Stopped Local Server' : 'Started Local Server',
                  };
                },
                toggleSidebar: () => {
                  setSidebarOpen((v) => !v);
                  return {
                    ok: true,
                    message: sidebarOpen ? 'Collapsed explorer sidebar' : 'Expanded explorer sidebar',
                  };
                },
                setDarkSurface: (surface) => {
                  selectDarkSurface(surface);
                  return {
                    ok: true,
                    message: `Dark surface set to ${surface === 'black' ? 'Black' : 'Slate'}`,
                  };
                },
                setAccentColor: (hex) => {
                  applyAccent(hex);
                  return { ok: true, message: `Applied workspace accent color ${hex}` };
                },
              } satisfies StudioCommandTerminalActions
            }
          />
        </Suspense>
      )}

      {/* Delete File / Folder Confirmation Modal */}
      {pendingDeleteTarget && (
        <div
          className="fixed inset-0 z-70 flex items-center justify-center bg-black/60 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-delete-title"
          onClick={() => setPendingDeleteTarget(null)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation();
              setPendingDeleteTarget(null);
            }
          }}
        >
          <div
            className="w-full max-w-sm bg-white dark:bg-[#09090b] border border-slate-200 dark:border-zinc-800 rounded-xl shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 space-y-3">
              <h3
                id="confirm-delete-title"
                className="text-sm font-semibold tracking-tight text-slate-950 dark:text-zinc-50"
              >
                {pendingDeleteTarget.kind === 'folder' ? 'Delete folder' : 'Delete file'}
              </h3>

              <div
                title={`${pendingDeleteTarget.path}${pendingDeleteTarget.kind === 'folder' ? '/' : ''}`}
                className="px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 text-[11px] font-mono text-slate-700 dark:text-zinc-300 truncate"
              >
                {pendingDeleteTarget.path}
                {pendingDeleteTarget.kind === 'folder' ? '/' : ''}
              </div>

              <p className="text-xs text-slate-500 dark:text-zinc-400 leading-relaxed">
                {pendingDeleteTarget.kind === 'folder' &&
                typeof pendingDeleteTarget.affectedCount === 'number' &&
                pendingDeleteTarget.affectedCount > 0
                  ? `This will remove this folder and ${pendingDeleteTarget.affectedCount} ${
                      pendingDeleteTarget.affectedCount === 1 ? 'file' : 'files'
                    } inside it from the workspace.`
                  : pendingDeleteTarget.kind === 'folder'
                    ? 'This will remove this folder from the workspace.'
                    : 'This will remove this file from the workspace.'}
              </p>
            </div>

            <div className="px-5 py-3 border-t border-slate-200 dark:border-zinc-800/80 bg-slate-50/80 dark:bg-zinc-950/90 flex items-center justify-end gap-2">
              <button
                type="button"
                autoFocus
                onClick={() => setPendingDeleteTarget(null)}
                className="px-3.5 py-1.5 text-xs font-medium text-slate-600 dark:text-zinc-300 hover:text-slate-950 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-zinc-900 rounded-lg transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-500 cursor-pointer whitespace-nowrap"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = pendingDeleteTarget;
                  setPendingDeleteTarget(null);
                  if (target.kind === 'folder') {
                    executeDeleteFolder(target.path);
                  } else {
                    executeDeleteFile(target.path);
                  }
                }}
                className="px-3.5 py-1.5 text-xs font-medium text-white dark:text-zinc-950 bg-slate-900 hover:bg-slate-800 dark:bg-zinc-100 dark:hover:bg-white rounded-lg transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-400 cursor-pointer whitespace-nowrap"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Right-Click Context Menu */}
      {codeContextMenu && (
        <div
          ref={codeContextMenuRef}
          role="menu"
          aria-label={codeContextMenu.mode === 'code' ? 'Code editor actions' : 'Workspace actions'}
          style={{ left: `${codeContextMenu.x}px`, top: `${codeContextMenu.y}px` }}
          className={`fixed z-[95] w-52 border rounded-xl shadow-xl py-1.5 animate-ui-pop ${
            isBlackSurface
              ? 'bg-white dark:bg-[#070709] border-zinc-200 dark:border-white/[0.1]'
              : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800'
          }`}
        >
          {codeContextMenu.mode === 'code' && activeFile ? (
            <>
              <button
                type="button"
                role="menuitem"
                onClick={async () => {
                  const textToCopy =
                    codeContextMenu.selectedText ||
                    (!activeFile.isBinary ? activeFile.content : activeFile.path);
                  const hadSelection = Boolean(codeContextMenu.selectedText);
                  setCodeContextMenu(null);
                  try {
                    await navigator.clipboard.writeText(textToCopy);
                    onNotify(hadSelection ? 'Copied selection' : 'Copied file code');
                  } catch {
                    onNotify('Clipboard copy blocked — press Ctrl/Cmd + C');
                  }
                }}
                className="w-full px-3.5 py-2 text-left text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] flex items-center justify-between gap-2 cursor-pointer"
              >
                <span className="flex items-center gap-2.5">
                  <Copy className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400 shrink-0" />
                  <span>Copy</span>
                </span>
                <span className="text-[10px] font-mono text-zinc-400 dark:text-zinc-500">⌘C</span>
              </button>

              <button
                type="button"
                role="menuitem"
                disabled={activeFile.isBinary || isCollabReadOnly}
                onClick={async () => {
                  const ta =
                    codeContextMenu.editorTextarea ??
                    editorPaneRef.current?.querySelector('textarea') ??
                    null;
                  const start = codeContextMenu.selectionStart;
                  const end = codeContextMenu.selectionEnd;
                  setCodeContextMenu(null);
                  if (activeFile.isBinary || isCollabReadOnly) return;
                  try {
                    const clipText = await navigator.clipboard.readText();
                    if (typeof clipText !== 'string') return;
                    const current = activeFile.content;
                    const safeStart = Math.max(0, Math.min(start, current.length));
                    const safeEnd = Math.max(safeStart, Math.min(end, current.length));
                    const nextValue =
                      current.slice(0, safeStart) + clipText + current.slice(safeEnd);
                    handleUpdateActiveFileContent(nextValue);
                    window.requestAnimationFrame(() => {
                      if (ta && ta.isConnected) {
                        ta.focus();
                        const caret = safeStart + clipText.length;
                        ta.setSelectionRange(caret, caret);
                      }
                    });
                  } catch {
                    onNotify('Clipboard paste blocked — press Ctrl/Cmd + V');
                  }
                }}
                className="w-full px-3.5 py-2 text-left text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] disabled:opacity-40 disabled:pointer-events-none flex items-center justify-between gap-2 cursor-pointer"
              >
                <span className="flex items-center gap-2.5">
                  <ClipboardPaste className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400 shrink-0" />
                  <span>Paste</span>
                </span>
                <span className="text-[10px] font-mono text-zinc-400 dark:text-zinc-500">⌘V</span>
              </button>

              <button
                type="button"
                role="menuitem"
                disabled={activeFile.isBinary}
                onClick={() => {
                  const ta =
                    codeContextMenu.editorTextarea ??
                    editorPaneRef.current?.querySelector('textarea') ??
                    null;
                  setCodeContextMenu(null);
                  if (ta && !activeFile.isBinary) {
                    ta.focus();
                    ta.setSelectionRange(0, ta.value.length);
                  }
                }}
                className="w-full px-3.5 py-2 text-left text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] disabled:opacity-40 disabled:pointer-events-none flex items-center justify-between gap-2 cursor-pointer"
              >
                <span className="flex items-center gap-2.5">
                  <TextSelect className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400 shrink-0" />
                  <span>Select All</span>
                </span>
                <span className="text-[10px] font-mono text-zinc-400 dark:text-zinc-500">⌘A</span>
              </button>

              <div className="my-1 border-t border-zinc-200/80 dark:border-white/[0.08]" />

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setCodeContextMenu(null);
                  if (findReplaceOpen) {
                    setFindReplaceOpen(false);
                  } else {
                    openFindReplace({ showReplace: true, scope: 'file' });
                  }
                }}
                className="w-full px-3.5 py-2 text-left text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] flex items-center gap-2.5 cursor-pointer"
              >
                <Search className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400 shrink-0" />
                <span>Find</span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setCodeContextMenu(null);
                  setCodeSwapPrefillFind('');
                  setCodeSwapOpen(true);
                }}
                className="w-full px-3.5 py-2 text-left text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] flex items-center gap-2.5 cursor-pointer"
              >
                <ArrowLeftRight className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400 shrink-0" />
                <span>Swap</span>
              </button>

              <div className="my-1 border-t border-zinc-200/80 dark:border-white/[0.08]" />

              <button
                type="button"
                role="menuitem"
                onClick={async () => {
                  const target = activeFile;
                  setCodeContextMenu(null);
                  await downloadSingleFile(target);
                  const base = target.path.split('/').pop() || target.path;
                  onNotify(`Downloaded ${base}`);
                }}
                className="w-full px-3.5 py-2 text-left text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] flex items-center gap-2.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400 shrink-0" />
                <span>Download</span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={async () => {
                  const target = activeFile;
                  setCodeContextMenu(null);
                  await downloadSingleFileAsZip(target);
                  const base = target.path.split('/').pop() || target.path;
                  onNotify(`Exported ${base}.zip`);
                }}
                className="w-full px-3.5 py-2 text-left text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] flex items-center gap-2.5 cursor-pointer"
              >
                <FolderArchive className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400 shrink-0" />
                <span>.zip</span>
              </button>

              <div className="my-1 border-t border-zinc-200/80 dark:border-white/[0.08]" />

              <div
                className="relative"
                onMouseEnter={() => enterSubmenuRow('colors')}
                onMouseLeave={() => leaveSubmenuRow('colors')}
              >
                <button
                  type="button"
                  role="menuitem"
                  aria-haspopup="menu"
                  aria-expanded={codeColorSubmenuOpen}
                  onClick={() => togglePinSubmenu('colors')}
                  className="w-full px-3.5 py-2 text-left text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] flex items-center justify-between gap-2 cursor-pointer"
                >
                  <span className="flex items-center gap-2.5">
                    <Code2 className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400 shrink-0" />
                    <span>Code Colors</span>
                  </span>
                  <ChevronRight className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                </button>

                {codeColorSubmenuOpen && (
                  <div
                    onMouseEnter={clearSubmenuTimer}
                    className={`absolute z-[96] ${
                      typeof window !== 'undefined' && codeContextMenu.y + 420 > window.innerHeight
                        ? 'bottom-0'
                        : 'top-0'
                    } ${
                      typeof window !== 'undefined' && codeContextMenu.x + 208 + 220 > window.innerWidth
                        ? 'right-full pr-1.5'
                        : 'left-full pl-1.5'
                    }`}
                  >
                    <div
                      role="menu"
                      aria-label="Code color templates"
                      className={`w-52 border rounded-xl shadow-xl py-1.5 ${
                        isBlackSurface
                          ? 'bg-white dark:bg-[#070709] border-zinc-200 dark:border-white/[0.1]'
                          : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800'
                      }`}
                    >
                      {CODE_COLOR_TEMPLATES.map((tpl) => {
                        const selected = codeColorTemplate === tpl.id;
                        return (
                          <button
                            key={tpl.id}
                            type="button"
                            role="menuitemradio"
                            aria-checked={selected}
                            onClick={() => {
                              setCodeContextMenu(null);
                              selectCodeColorTemplate(tpl.id);
                            }}
                            className="w-full px-3.5 py-2 text-left text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] flex items-center justify-between gap-2 cursor-pointer"
                          >
                            <span className="flex items-center gap-2.5 min-w-0">
                              <span className="inline-flex items-center -space-x-1 shrink-0">
                                {tpl.swatches.map((hex, idx) => (
                                  <span
                                    key={`${tpl.id}-swatch-${idx}`}
                                    style={{ backgroundColor: hex }}
                                    className="w-2.5 h-2.5 rounded-full ring-1 ring-black/15 dark:ring-white/25"
                                  />
                                ))}
                              </span>
                              <span className="truncate">{tpl.label}</span>
                            </span>
                            {selected && (
                              <Check className="w-3.5 h-3.5 text-zinc-900 dark:text-white shrink-0" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              <div
                className="relative"
                onMouseEnter={() => enterSubmenuRow('personalise')}
                onMouseLeave={() => leaveSubmenuRow('personalise')}
              >
                <button
                  type="button"
                  role="menuitem"
                  aria-haspopup="menu"
                  aria-expanded={personaliseSubmenuOpen}
                  onClick={() => togglePinSubmenu('personalise')}
                  className="w-full px-3.5 py-2 text-left text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] flex items-center justify-between gap-2 cursor-pointer"
                >
                  <span className="flex items-center gap-2.5">
                    <Palette className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400 shrink-0" />
                    <span>Personalise</span>
                  </span>
                  <ChevronRight className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                </button>

                {personaliseSubmenuOpen && (
                  <div
                    onMouseEnter={clearSubmenuTimer}
                    className={`absolute top-0 z-[96] ${
                      typeof window !== 'undefined' && codeContextMenu.x + 208 + 184 > window.innerWidth
                        ? 'right-full pr-1.5'
                        : 'left-full pl-1.5'
                    }`}
                  >
                    <div
                      role="menu"
                      aria-label="Background options"
                      className={`w-44 border rounded-xl shadow-xl py-1.5 ${
                        isBlackSurface
                          ? 'bg-white dark:bg-[#070709] border-zinc-200 dark:border-white/[0.1]'
                          : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800'
                      }`}
                    >
                      <button
                        type="button"
                        role="menuitemradio"
                        aria-checked={activeDarkSurface === 'default'}
                        onClick={() => {
                          setCodeContextMenu(null);
                          selectDarkSurface('default');
                        }}
                        className="w-full px-3.5 py-2 text-left text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <span className="flex items-center gap-2.5">
                          <span className="w-3 h-3 rounded-full bg-[#18181b] border border-zinc-400/50 dark:border-white/25 shrink-0" />
                          <span>Default</span>
                        </span>
                        {activeDarkSurface === 'default' && (
                          <Check className="w-3.5 h-3.5 text-zinc-900 dark:text-white shrink-0" />
                        )}
                      </button>
                      <button
                        type="button"
                        role="menuitemradio"
                        aria-checked={activeDarkSurface === 'black'}
                        onClick={() => {
                          setCodeContextMenu(null);
                          selectDarkSurface('black');
                        }}
                        className="w-full px-3.5 py-2 text-left text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <span className="flex items-center gap-2.5">
                          <span className="w-3 h-3 rounded-full bg-black border border-zinc-400/50 dark:border-white/30 shrink-0" />
                          <span>Dark Black</span>
                        </span>
                        {activeDarkSurface === 'black' && (
                          <Check className="w-3.5 h-3.5 text-zinc-900 dark:text-white shrink-0" />
                        )}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </>
          ) : (
            <>
              <button
                type="button"
                role="menuitem"
                disabled={!codeContextMenu.selectedText}
                onClick={async () => {
                  const textToCopy = codeContextMenu.selectedText;
                  setCodeContextMenu(null);
                  if (!textToCopy) return;
                  try {
                    await navigator.clipboard.writeText(textToCopy);
                    onNotify('Copied to clipboard');
                  } catch {
                    onNotify('Clipboard copy blocked — press Ctrl/Cmd + C');
                  }
                }}
                className="w-full px-3.5 py-2 text-left text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] disabled:opacity-40 disabled:pointer-events-none flex items-center justify-between gap-2 cursor-pointer"
              >
                <span className="flex items-center gap-2.5">
                  <Copy className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400 shrink-0" />
                  <span>Copy</span>
                </span>
                <span className="text-[10px] font-mono text-zinc-400 dark:text-zinc-500">⌘C</span>
              </button>

              <button
                type="button"
                role="menuitem"
                disabled={!activeFile || activeFile.isBinary || isCollabReadOnly}
                onClick={async () => {
                  const targetFile = activeFile;
                  setCodeContextMenu(null);
                  if (!targetFile || targetFile.isBinary || isCollabReadOnly) return;
                  try {
                    const clipText = await navigator.clipboard.readText();
                    if (typeof clipText !== 'string' || !clipText) return;
                    const ta = editorPaneRef.current?.querySelector('textarea') ?? null;
                    const current = targetFile.content;
                    const start = ta ? ta.selectionStart ?? current.length : current.length;
                    const end = ta ? ta.selectionEnd ?? start : start;
                    const nextValue = current.slice(0, start) + clipText + current.slice(end);
                    handleUpdateActiveFileContent(nextValue);
                    onNotify('Pasted into active file');
                  } catch {
                    onNotify('Clipboard paste blocked — press Ctrl/Cmd + V');
                  }
                }}
                className="w-full px-3.5 py-2 text-left text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] disabled:opacity-40 disabled:pointer-events-none flex items-center justify-between gap-2 cursor-pointer"
              >
                <span className="flex items-center gap-2.5">
                  <ClipboardPaste className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400 shrink-0" />
                  <span>Paste</span>
                </span>
                <span className="text-[10px] font-mono text-zinc-400 dark:text-zinc-500">⌘V</span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setCodeContextMenu(null);
                  const ta = editorPaneRef.current?.querySelector('textarea') ?? null;
                  if (ta && activeFile && !activeFile.isBinary) {
                    ta.focus();
                    ta.setSelectionRange(0, ta.value.length);
                    return;
                  }
                  const selection = window.getSelection();
                  if (selection) {
                    const range = document.createRange();
                    range.selectNodeContents(document.body);
                    selection.removeAllRanges();
                    selection.addRange(range);
                  }
                }}
                className="w-full px-3.5 py-2 text-left text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] flex items-center justify-between gap-2 cursor-pointer"
              >
                <span className="flex items-center gap-2.5">
                  <TextSelect className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400 shrink-0" />
                  <span>Select All</span>
                </span>
                <span className="text-[10px] font-mono text-zinc-400 dark:text-zinc-500">⌘A</span>
              </button>

              <div className="my-1 border-t border-zinc-200/80 dark:border-white/[0.08]" />

              <div
                className="relative"
                onMouseEnter={() => enterSubmenuRow('colors')}
                onMouseLeave={() => leaveSubmenuRow('colors')}
              >
                <button
                  type="button"
                  role="menuitem"
                  aria-haspopup="menu"
                  aria-expanded={codeColorSubmenuOpen}
                  onClick={() => togglePinSubmenu('colors')}
                  className="w-full px-3.5 py-2 text-left text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] flex items-center justify-between gap-2 cursor-pointer"
                >
                  <span className="flex items-center gap-2.5">
                    <Code2 className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400 shrink-0" />
                    <span>Code Colors</span>
                  </span>
                  <ChevronRight className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                </button>

                {codeColorSubmenuOpen && (
                  <div
                    onMouseEnter={clearSubmenuTimer}
                    className={`absolute z-[96] ${
                      typeof window !== 'undefined' && codeContextMenu.y + 340 > window.innerHeight
                        ? 'bottom-0'
                        : 'top-0'
                    } ${
                      typeof window !== 'undefined' && codeContextMenu.x + 208 + 220 > window.innerWidth
                        ? 'right-full pr-1.5'
                        : 'left-full pl-1.5'
                    }`}
                  >
                    <div
                      role="menu"
                      aria-label="Code color templates"
                      className={`w-52 border rounded-xl shadow-xl py-1.5 ${
                        isBlackSurface
                          ? 'bg-white dark:bg-[#070709] border-zinc-200 dark:border-white/[0.1]'
                          : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800'
                      }`}
                    >
                      {CODE_COLOR_TEMPLATES.map((tpl) => {
                        const selected = codeColorTemplate === tpl.id;
                        return (
                          <button
                            key={tpl.id}
                            type="button"
                            role="menuitemradio"
                            aria-checked={selected}
                            onClick={() => {
                              setCodeContextMenu(null);
                              selectCodeColorTemplate(tpl.id);
                            }}
                            className="w-full px-3.5 py-2 text-left text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] flex items-center justify-between gap-2 cursor-pointer"
                          >
                            <span className="flex items-center gap-2.5 min-w-0">
                              <span className="inline-flex items-center -space-x-1 shrink-0">
                                {tpl.swatches.map((hex, idx) => (
                                  <span
                                    key={`${tpl.id}-ws-swatch-${idx}`}
                                    style={{ backgroundColor: hex }}
                                    className="w-2.5 h-2.5 rounded-full ring-1 ring-black/15 dark:ring-white/25"
                                  />
                                ))}
                              </span>
                              <span className="truncate">{tpl.label}</span>
                            </span>
                            {selected && (
                              <Check className="w-3.5 h-3.5 text-zinc-900 dark:text-white shrink-0" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              <div className="px-3.5 py-1.5 flex items-center gap-2 text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
                <Palette className="w-3 h-3 shrink-0" />
                <span>Personalise</span>
              </div>
              <button
                type="button"
                role="menuitemradio"
                aria-checked={activeDarkSurface === 'default'}
                onClick={() => {
                  setCodeContextMenu(null);
                  selectDarkSurface('default');
                }}
                className="w-full px-3.5 py-2 text-left text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] flex items-center justify-between gap-2 cursor-pointer"
              >
                <span className="flex items-center gap-2.5">
                  <span className="w-3 h-3 rounded-full bg-[#18181b] border border-zinc-400/50 dark:border-white/25 shrink-0" />
                  <span>Default</span>
                </span>
                {activeDarkSurface === 'default' && (
                  <Check className="w-3.5 h-3.5 text-zinc-900 dark:text-white shrink-0" />
                )}
              </button>
              <button
                type="button"
                role="menuitemradio"
                aria-checked={activeDarkSurface === 'black'}
                onClick={() => {
                  setCodeContextMenu(null);
                  selectDarkSurface('black');
                }}
                className="w-full px-3.5 py-2 text-left text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] flex items-center justify-between gap-2 cursor-pointer"
              >
                <span className="flex items-center gap-2.5">
                  <span className="w-3 h-3 rounded-full bg-black border border-zinc-400/50 dark:border-white/30 shrink-0" />
                  <span>Dark Black</span>
                </span>
                {activeDarkSurface === 'black' && (
                  <Check className="w-3.5 h-3.5 text-zinc-900 dark:text-white shrink-0" />
                )}
              </button>
            </>
          )}
        </div>
      )}
    </section>
  );
};
