export type ProjectCategory =
  | 'Landing Page'
  | 'Portfolio'
  | 'Dashboard'
  | 'Storefront'
  | 'Editorial';

export type LicenseType = 'Personal Use' | 'Personal & Client';

export type InquiryStatus = 'New' | 'In Review' | 'Quoted' | 'Completed';

export type BudgetRange = 'Under $150' | '$150 - $400' | '$400 - $800' | '$800+';

export type TimelineOption = 'Within 3 days' | '1 - 2 weeks' | 'Flexible';

export interface ProjectItem {
  id: string;
  title: string;
  slug: string;
  summary: string;
  category: ProjectCategory;
  priceCents: number;
  stackLabel: string;
  coverImage: string;
  htmlCode: string;
  cssCode: string;
  jsCode: string;
  ownerId: string;
  authorName: string;
  licenseType: LicenseType;
  createdAtMs: number;
  updatedAtMs: number;
  viewsCount?: number;
  downloadsCount?: number;
  isStarterTemplate?: boolean;
  isSyncedToCloud?: boolean;
  files?: WorkspaceFile[];
  entryPath?: string;
}

export interface PurchaseRecord {
  id: string;
  projectId: string;
  projectTitle: string;
  buyerId: string;
  buyerEmail: string;
  amountCents: number;
  licenseKey: string;
  createdAtMs: number;
}

export interface InquiryRecord {
  id: string;
  senderId: string;
  senderName: string;
  senderEmail: string;
  projectId: string;
  projectTitle: string;
  budgetRange: BudgetRange;
  timeline: TimelineOption;
  details: string;
  customCodeSnippet: string;
  status: InquiryStatus;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface GitHubUserProfile {
  login: string;
  name: string;
  avatarUrl: string;
  profileUrl: string;
}

export interface GitHubStatus {
  configured: boolean;
  connected: boolean;
  callbackUrl: string;
  user: GitHubUserProfile | null;
  tokenType?: 'classic' | 'fine_grained' | 'oauth' | null;
  scopes?: string[];
  ephemeralSession?: boolean;
}

export interface GitHubRepoItem {
  id: number;
  name: string;
  fullName: string;
  description: string;
  isPrivate: boolean;
  htmlUrl: string;
  defaultBranch?: string;
  updatedAt: string;
}

export interface GitHubSyncResult {
  repoUrl: string;
  commitUrl: string;
  commitSha: string;
  shortSha: string;
  branch: string;
  repoFullName: string;
  filesUpdated: string[];
  alreadyUpToDate?: boolean;
  pagesUrl?: string;
  skippedWorkflows?: string[];
}

export interface GitHubBranchItem {
  name: string;
  sha: string;
  shortSha: string;
  protected: boolean;
}

export interface GitHubBranchesResponse {
  repoFullName: string;
  defaultBranch: string;
  branches: GitHubBranchItem[];
}

export interface GitHubPullResult {
  repoFullName: string;
  branch: string;
  commitSha: string;
  shortSha: string;
  commitMessage: string;
  commitDate: string;
  files: WorkspaceFile[];
}

export type GitHubDiffStatus = 'added' | 'modified' | 'remote_only' | 'unchanged';

export interface GitHubDiffEntry {
  path: string;
  status: GitHubDiffStatus;
  isBinary: boolean;
  localContent: string;
  remoteContent: string;
}

export interface GitHubDiffResult {
  repoFullName: string;
  branch: string;
  baseSha: string;
  shortSha: string;
  existsOnRemote: boolean;
  entries: GitHubDiffEntry[];
}

export interface NpmSearchResultItem {
  name: string;
  version: string;
  description: string;
  date: string;
  publisherName: string;
  npmUrl: string;
  homepage: string;
  popularity: number;
}

export interface NpmPackageSizeInfo {
  ok: boolean;
  name: string;
  version: string;
  description: string;
  size: number | null;
  gzip: number | null;
  unpackedSize: number | null;
  downloads?: number | null;
  dependencyCount: number;
  hasJSModule: boolean;
  hasTypes: boolean;
  license: string;
  source: 'bundlephobia' | 'registry';
}

export interface ProjectVersionRecord {
  id: string;
  projectId: string;
  ownerId: string;
  authorName: string;
  label: string;
  versionNumber: number;
  htmlCode: string;
  cssCode: string;
  jsCode: string;
  createdAtMs: number;
}

export interface WorkspaceFile {
  path: string;
  content: string;
  isBinary?: boolean;
  mimeType?: string;
  dataUrl?: string;
}

export type DeployProvider = 'netlify' | 'vercel' | 'cloudflare' | 'firebase' | 'hostinger';

export interface DeployStatusResponse {
  netlify: {
    connected: boolean;
    oauthConfigured: boolean;
    callbackUrl: string;
    user: { name: string; email: string; avatarUrl?: string } | null;
  };
  vercel: {
    connected: boolean;
    user: { username: string; email: string } | null;
  };
  cloudflare: {
    connected: boolean;
    accountId: string | null;
    accountLabel: string | null;
  };
  firebase: {
    connected: boolean;
    email: string | null;
  };
  hostinger: {
    connected: boolean;
    host: string | null;
    username: string | null;
    remoteDir: string | null;
    siteUrl: string | null;
  };
}

export interface NetlifySiteItem {
  id: string;
  name: string;
  url: string;
  adminUrl: string;
}

export interface VercelProjectItem {
  id: string;
  name: string;
  url: string;
}

export interface CloudflareProjectItem {
  name: string;
  subdomain: string;
  url: string;
}

export interface FirebaseSiteItem {
  siteId: string;
  projectId: string;
  defaultUrl: string;
  type?: string;
}

export interface DeployResult {
  provider: DeployProvider;
  liveUrl: string;
  deployUrl: string;
  dashboardUrl: string;
  targetName: string;
  deployedFiles: string[];
}

export type WorkspaceAccessMode = 'approval' | 'restricted' | 'link_editor' | 'link_viewer';
export type WorkspaceMemberRole = 'owner' | 'editor' | 'viewer';
export type WorkspaceJoinRequestStatus = 'pending' | 'accepted' | 'declined';

export interface WorkspaceJoinRequestRecord {
  id: string;
  workspaceId: string;
  userId: string;
  ownerId: string;
  displayName: string;
  codeProvided: string;
  status: WorkspaceJoinRequestStatus;
  assignedRole: 'none' | 'editor' | 'viewer';
  createdAtMs: number;
  updatedAtMs: number;
}

export interface PendingOutgoingCollabRequest {
  workspaceId: string;
  workspaceTitle: string;
  ownerName: string;
  code: string;
  status: WorkspaceJoinRequestStatus;
  assignedRole: 'none' | 'editor' | 'viewer';
}

export interface SharedWorkspaceDoc {
  id: string;
  title: string;
  slug: string;
  ownerId: string;
  ownerName: string;
  folders: string[];
  customDomain: string;
  defaultAccess: WorkspaceAccessMode;
  inviteCode: string;
  lastEditedBy: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface WorkspaceMemberRecord {
  id: string;
  workspaceId: string;
  userId: string;
  displayName: string;
  role: WorkspaceMemberRole;
  joinedAtMs: number;
  updatedAtMs: number;
}

export interface WorkspacePresenceRecord {
  id: string;
  workspaceId: string;
  userId: string;
  displayName: string;
  color: string;
  activeFilePath: string;
  isEditing: boolean;
  lastSeenAtMs: number;
}

export interface WorkspaceCollabRef {
  workspaceId: string;
  title: string;
  role: WorkspaceMemberRole;
  ownerName: string;
  updatedAtMs: number;
}

export type CollabTab = 'share' | 'chat' | 'todos' | 'notebook' | 'changes' | 'join';

export interface WorkspaceChatMessage {
  id: string;
  workspaceId: string;
  senderUid: string;
  senderName: string;
  senderColor: string;
  body: string;
  filePath: string;
  createdAtMs: number;
  updatedAtMs: number;
  isEdited?: boolean;
}

export interface WorkspaceNote {
  id: string;
  workspaceId: string;
  title: string;
  body: string;
  pinned: boolean;
  createdByUid: string;
  createdByName: string;
  updatedByUid: string;
  updatedByName: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface LiveDiffLineInfo {
  lineNumber: number; // 1-indexed line number in current file
  kind: 'added' | 'modified';
  authorUid: string;
  authorName: string;
  color: string;
  previousText?: string;
  updatedAtMs: number;
}

export interface LiveDiffDeletionInfo {
  afterLine: number; // 1-indexed line after which deletion occurred (0 = top of file)
  deletedLines: string[];
  authorUid: string;
  authorName: string;
  color: string;
  updatedAtMs: number;
}

export interface FileLiveDiffState {
  lines: Record<number, LiveDiffLineInfo>;
  deletions: Record<number, LiveDiffDeletionInfo>;
}

export type TodoPriority = 'low' | 'medium' | 'high';

export interface TodoItem {
  id: string;
  title: string;
  completed: boolean;
  priority: TodoPriority;
  projectKey: string;
  projectLabel: string;
  createdByName?: string;
  updatedByName?: string;
  createdAtMs: number;
  updatedAtMs: number;
  source: 'local' | 'personal' | 'workspace';
}

export type CommunityTopic = 'Showcase' | 'Snippet' | 'Question' | 'Feedback';

export interface CommunityPostRecord {
  id: string;
  authorId: string;
  authorName: string;
  authorPhoto: string;
  topic: CommunityTopic;
  title: string;
  body: string;
  projectId: string;
  projectTitle: string;
  codeSnippet: string;
  likesCount: number;
  repliesCount: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface CommunityReplyRecord {
  id: string;
  postId: string;
  authorId: string;
  authorName: string;
  authorPhoto: string;
  body: string;
  createdAtMs: number;
  updatedAtMs: number;
}
