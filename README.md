<div align="center">

<img src="./public/assets/aistudio/logo_transparent_6108e36d.png" alt="LostAtom Logo" width="128" />

# LostAtom

### Browser Code Editor, Dual-Engine Live Preview, In-Browser Linux & Multi-Cloud Deploy Studio

Build, preview, debug, collaborate, audit, and deploy multi-file web projects—plus boot x86 Linux, run Python computer-vision scripts, inspect 3D `.glb` models, sync with GitHub, and publish to five hosting providers—all from your browser.

<p align="center">
  <img src="https://img.shields.io/badge/React-19.0-61DAFB?style=flat-square&logo=react&logoColor=black" alt="React 19" />
  <img src="https://img.shields.io/badge/TypeScript-7.0-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript 7" />
  <img src="https://img.shields.io/badge/Vite-8.3-646CFF?style=flat-square&logo=vite&logoColor=white" alt="Vite 8" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-4.3-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white" alt="Tailwind CSS 4" />
  <img src="https://img.shields.io/badge/Express-4.21-000000?style=flat-square&logo=express&logoColor=white" alt="Express 4" />
  <img src="https://img.shields.io/badge/Firebase-13.4-FFCA28?style=flat-square&logo=firebase&logoColor=black" alt="Firebase 13" />
  <img src="https://img.shields.io/badge/esbuild-0.25-FFCF00?style=flat-square&logo=esbuild&logoColor=black" alt="esbuild" />
  <img src="https://img.shields.io/badge/v86_Linux-xterm.js-FCC624?style=flat-square&logo=linux&logoColor=black" alt="v86 Linux" />
  <img src="https://img.shields.io/badge/Gemini_API-Supported-4285F4?style=flat-square&logo=google&logoColor=white" alt="Gemini API" />
</p>

<p align="center">
  <a href="#-what-is-lostatom">Overview</a> ·
  <a href="#-feature-deep-dive">Features</a> ·
  <a href="#-dual-engine-preview-system">Preview Engines</a> ·
  <a href="#%EF%B8%8F-architecture">Architecture</a> ·
  <a href="#-getting-started">Getting Started</a> ·
  <a href="#-full-api-reference">API Reference</a> ·
  <a href="#-deployment-guides">Deployment</a> ·
  <a href="#%EF%B8%8F-security-architecture">Security</a>
</p>

</div>

---

## 📑 Table of Contents

- [What is LostAtom?](#-what-is-lostatom)
- [Feature Deep-Dive](#-feature-deep-dive)
  - [1. Multi-File Browser IDE & Code Editor](#1-multi-file-browser-ide--code-editor)
  - [2. Dual-Engine Live Preview System](#2-dual-engine-live-preview-system)
  - [3. Integrated Workspace Terminal & Code Runner](#3-integrated-workspace-terminal--code-runner)
  - [4. In-Browser x86 Linux](#4-in-browser-x86-linux)
  - [5. Real-Time Collaboration Rooms](#5-real-time-collaboration-rooms)
  - [6. GitHub Sync & Branch Workflows](#6-github-sync--branch-workflows)
  - [7. One-Click Multi-Cloud Deployment](#7-one-click-multi-cloud-deployment)
  - [8. npm Package Explorer & Bundle Inspector](#8-npm-package-explorer--bundle-inspector)
  - [9. Site Audit & Pre-Scan Engine](#9-site-audit--pre-scan-engine)
  - [10. 3D Assets, Media & Python Vision Runtime](#10-3d-assets-media--python-vision-runtime)
  - [11. Template Marketplace, Workbench & Community](#11-template-marketplace-workbench--community)
- [Architecture](#-architecture)
- [Firestore Data Model](#-firestore-data-model)
- [Keyboard Shortcuts](#-keyboard-shortcuts)
- [Tech Stack](#-tech-stack)
- [Getting Started](#-getting-started)
- [Environment Variables](#-environment-variables)
- [Full API Reference](#-full-api-reference)
- [Project Structure](#-project-structure)
- [Deployment Guides](#-deployment-guides)
- [Security Architecture](#-security-architecture)
- [FAQ](#-faq)
- [Contributing](#-contributing)
- [License](#-license)

---

## 🌟 What is LostAtom?

**LostAtom** is a full-stack browser development studio designed so you can go from idea to deployed website without installing an IDE locally. Whether you are prototyping a landing page, debugging a multi-file React/Vite app, testing a shell script in Linux, collaborating with teammates in real time, or shipping a site to Cloudflare Pages or Vercel, everything lives in one cohesive workspace.

### Core Workflow

```text
Create / Upload / Import from GitHub
              │
              ▼
Edit in Multi-File IDE  ──►  Preview (Instant or Full Build)  ──►  Debug in Terminal
              │                                                          │
              ▼                                                          ▼
Collaborate (Chat / Notes / To-Do)  ──►  Run Site Audit  ──►  Deploy to 5 Providers / Push to GitHub
```

### Who It's Built For

- **Frontend & Full-Stack Developers** who want instant multi-file prototyping and real `npm` build verification in the browser.
- **Template Creators & Studios** publishing live-previewable web templates with customizable source code, license keys, and custom modification inquiries.
- **Teams & Students** collaborating live in invite-code rooms with role-based permissions (`owner`, `editor`, `viewer`).
- **Hackathon Builders & Tinkerers** needing quick access to Linux, Python/OpenCV vision previews, 3D `.glb` inspection, and one-click cloud deploys.

---

## 🚀 Feature Deep-Dive

### 1. Multi-File Browser IDE & Code Editor

The centerpiece workspace (`src/components/WorkspacePage.tsx` & `src/components/CodeEditor.tsx`) gives you a fast, focused IDE experience right in the browser:

- **Rich Code Editor**
  - Custom syntax highlighting with **5 color themes**:
    - `Studio Classic`
    - `Dracula Glow`
    - `Arctic Frost`
    - `Warm Amber`
    - `Monochrome Ink`
  - Smart auto-indentation (`src/utils/autoIndent.ts`) and code suggestions (`src/utils/codeSuggestions.ts`).
  - Single-file **Find & Replace** and workspace-wide **Find in Files** (`src/components/FindReplaceBar.tsx`, `src/utils/findReplace.ts`).
  - **Code Swap Modal** (`src/components/CodeSwapModal.tsx`) for bulk transformations across files.
  - Inline **line diffing** (`src/utils/lineDiff.ts`) to inspect changes cleanly.
- **File & Folder Management**
  - Create, rename, move, duplicate, filter, and delete files and nested folders.
  - Drag-and-drop uploads for individual files, full **folders**, or **`.zip` archives** (`jszip`).
  - **Bulk Structure Modal** (`src/components/BulkStructureModal.tsx` + `src/utils/structureParser.ts`) — paste an ASCII file tree and scaffold the entire folder/file structure in one click.
  - **Visual Workspace Tree Map** (`src/components/WorkspaceTreeMapModal.tsx`) to explore project structure graphically.
  - Safe tree refactoring helpers (`src/utils/treeRefactor.ts`).
- **Theme & Surface Modes**
  - Light mode, Dark mode, and true **Black Surface** (`#000000`) OLED dark mode persisted automatically.
- **Offline + Cloud Persistence**
  - Automatic local persistence via **IndexedDB** (`src/utils/indexedDbStorage.ts`) so work survives refreshes.
  - Personal cloud-synced projects saved to **Cloud Firestore** (`src/utils/workspaceCloudStorage.ts`) for signed-in users.
  - **Library Drawer** (`src/components/LibraryDrawer.tsx`) with saved work history.
  - One-click **ZIP Export** (`src/utils/zipDownload.ts`) and standalone game export helpers (`src/utils/gameExport.ts`).

---

### 2. Dual-Engine Live Preview System

Not all web projects are built the same way. Simple HTML/React apps benefit from sub-second reloads, while complex apps need real `node_modules`, bundler plugins, or SSR servers. LostAtom solves both by pairing two preview engines behind a unified `/local-preview/:token` endpoint:

| Capability | Instant Preview (`esbuild`) | Full Build Mode (Real Runtime) |
| --- | --- | --- |
| **Speed** | Near-instant in-memory bundling | First run installs deps; cached rebuilds are fast |
| **Best For** | HTML/CSS/JS, React, TSX, Tailwind, quick prototypes | Vite, Astro, Next.js, custom plugins (`virtual:*`), Node SSR |
| **Bundler** | `esbuild` (`serverPreviewBundler.ts`) & `esbuild-wasm` fallback | Real project `npm install` + `vite`/`astro`/`npm run build` or dev server |
| **Node Plugins & SSR** | Limited (browser/ESM shims) | ✅ Full support via loopback reverse proxy |
| **Caching** | SHA-256 content-addressed cache (48 entries) + in-flight dedup | Shared offline npm cache + up to 4 LRU workspaces |
| **Error Diagnostics** | Runtime bridge captures stack traces with source snippet & column caret (`^`) | Live streaming build/dev logs with Retry / Switch Strategy controls |

#### How Both Modes Work Together

1. **Instant Preview** runs automatically for rapid iteration. It bundles TypeScript/JSX/CSS, detects Tailwind dark-mode strategy, renders Markdown/SVG files cleanly, and injects a lightweight console & error-reporting bridge.
2. Errors (including query-versioned URLs like `?v=2:line:col`) are matched back to your source code with an inline snippet and exact `^` column caret right in the integrated Terminal.
3. If Instant Preview hits a runtime or bundling error on a project containing `package.json`, a one-click **`Run Full Build`** banner appears inside the preview bar.
4. **Full Build Mode** (`serverRealPreview.ts`) writes your workspace to an isolated temp directory, runs `npm install --no-audit --no-fund --prefer-offline --ignore-scripts --legacy-peer-deps`, and either:
   - **Production Build Strategy**: Builds static assets (automatically setting `--base=/local-preview/<token>/` for Vite/Astro) and serves them directly with history & fetch rewriting.
   - **Dev Server Strategy**: Launches the framework dev server bound strictly to `127.0.0.1` and reverse-proxies HTTP requests (including API routes like `POST /api/...`) through `/local-preview/:token/*`.

#### Responsive Device Lab

- Toggle between **Desktop (`100%`)**, **Tablet (`768px`)**, and **Mobile** (`src/components/MobileDeviceFrame.tsx`) viewports.
- Fine-grained **zoom controls**: `25%`, `50%`, `67%`, `75%`, `90%`, `100%`, `110%`, `125%`, `150%`, `175%`, and `200%` (double-click to reset to `100%`).
- **Fullscreen Preview** toggle and edge-to-edge iframe sizing with dark-mode outer frame styling (no white seam under dark apps).
- Open preview in a **new tab** directly via its `/local-preview/:token` URL.
- Real-time **console & error log panel** (`src/components/TerminalPanel.tsx`) wired to the preview iframe.

---

### 3. Integrated Workspace Terminal & Code Runner

LostAtom includes both a **Command Palette / Studio Terminal** (`src/components/StudioCommandTerminal.tsx`) and a **server-backed sandboxed terminal** (`serverTerminal.ts`) synced with your workspace files:

- **Built-in shell utilities**: `help`, `clear`, `pwd`, `cd`, `ls`, `ll`, `dir`, `cat`, `head`, `tail`, `echo`, `mkdir`, `touch`, `rm`, `mv`, `cp`, `env`, `which`.
- **Allowlisted developer toolchains** (no arbitrary shell injection):
  - **JavaScript / TypeScript**: `node`, `npm`, `npx`, `bun`, `bunx`, `tsx`, `tsc`, `vite`, `esbuild`, `eslint`, `prettier`, `tailwindcss`, `sass`, `postcss`, `vitest`, `jest`, `rolldown`.
  - **Python**: `python3`, `python`, `pip`, `pip3`.
  - **Systems / JVM**: `gcc`, `g++`, `javac`, `java`.
  - **Inspection**: `git`, `grep`, `find`, `wc`, `sort`, `uniq`, `which`, `uname`.
- **Interactive Sessions**: Start long-running interactive processes, stream stdin (`POST /api/local-run/session/:id/input`), and stop them cleanly (`POST /api/local-run/session/:id/stop`), with automatic idle and max-lifetime timers.
- **Automatic Sync**: Up to 16 concurrent terminal workspaces with a 2-hour TTL, skipping heavy cache directories (`node_modules`, `.git`, `.cache`, `__pycache__`, `.vite`).

---

### 4. In-Browser x86 Linux

Visit the **Online Linux** page (`src/components/LinuxPage.tsx`) to boot a genuine x86 Linux environment right inside your browser tab—powered by **`v86`** WebAssembly emulation and **`@xterm/xterm`** (`@xterm/addon-fit`):

- **Two Distro Profiles**:
  - `wsl-shell`: Fast serial terminal bash shell.
  - `linux-vga`: Full graphical VGA console profile.
- **Emulator Controls**: Play, Pause, Restart, Clear, Help drawer, Snapshot **Save / Restore**, and fullscreen-friendly layout.
- **Built-in Quick Commands**: One-click snippets for `uname -a`, `cat /etc/os-release`, `free -m`, `df -h`, `ps`, `top -n 1`, `/proc/cpuinfo`, `dmesg`, Lua evaluation (`lua -e "print(2^16)"`), and creating/running a sample shell script (`hello.sh`).
- Served cleanly via `GET /api/linux/image/:imageId`.

---

### 5. Real-Time Collaboration Rooms

Turn any workspace into a live multi-user coding room (`src/components/CollaborateModal.tsx`, `src/utils/workspaceCollab.ts`) backed by Cloud Firestore listeners:

- **Access Control Modes**:
  - `approval` *(default)* — Users enter a short uppercase collaboration code (6–16 chars) and wait in a pending queue until the room admin approves or declines them.
  - `restricted` — Invite-only access for approved members.
  - `link_editor` — Anyone with the link joins as an `editor`.
  - `link_viewer` — Anyone with the link joins as a `viewer`.
- **Role-Based Permissions**: `owner`, `editor`, and `viewer`.
- **Live Presence**: See who is online, their assigned cursor accent color, which file they have focused, and whether they are actively editing.
- **Synced Collaboration Tools**:
  - **Team Chat** (`src/components/CollabChatPanel.tsx`) — Real-time messages with optional clickable file-path references.
  - **Shared Notebook** (`src/components/CollabNotebookView.tsx`) — Create, edit, and pin shared documentation/notes right inside the room.
  - **Shared & Personal To-Do Lists** (`src/components/CollabTodoView.tsx`, `src/components/TodoListPanel.tsx`, `src/utils/todoStorage.ts`) — Track tasks with `low` / `medium` / `high` priority and completion states.

---

### 6. GitHub Sync & Branch Workflows

Manage repositories without leaving LostAtom (`src/components/GitHubWorkflowModal.tsx`, `src/utils/githubApi.ts`):

- **Flexible Auth**: Connect via **GitHub OAuth** popup flow (`GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET`) or a **Personal Access Token**.
- **Repository Operations**:
  - Browse and list your repositories (`GET /api/github/repos`).
  - **Import** an entire repository directly into the browser workspace (`POST /api/github/import`).
  - **List & Switch/Create Branches** (`GET /api/github/branches`, `POST /api/github/branch`).
  - **Diff Viewer** comparing local workspace changes against remote (`POST /api/github/diff`).
  - **Pull** upstream updates (`POST /api/github/pull`).
  - **Push** commits back to GitHub (`POST /api/github/push`).
  - **Two-Way Sync** helper (`POST /api/github/sync`).

---

### 7. One-Click Multi-Cloud Deployment

Ship directly from your workspace via the **Deploy Modal** (`src/components/DeployModal.tsx`, `src/utils/deployApi.ts`) to **five** hosting providers:

| Provider | Auth Method | Capabilities |
| --- | --- | --- |
| **Netlify** | OAuth popup or Personal Access Token | List sites, deploy staged builds |
| **Cloudflare Pages** | API token / account credentials | List projects, deploy builds |
| **Firebase Hosting** | Token / project config | List hosting sites, deploy static assets |
| **Vercel** | Personal Access Token | List projects, deploy builds |
| **Hostinger** | FTP credentials (`basic-ftp`) | Connect and upload project files directly |

Staged deployments initialize via `POST /api/deploy/stage-init`, check connection state via `GET /api/deploy/status`, and disconnect cleanly via `POST /api/deploy/:provider/disconnect`.

---

### 8. npm Package Explorer & Bundle Inspector

Install and inspect dependencies without leaving the editor (`src/components/NpmPackageModal.tsx`, `src/utils/npmApi.ts`, `src/utils/npmCatalog.ts`):

- **Live Search**: Query the npm registry via `GET /api/npm/search`.
- **Bundle Size Estimation**: Check package footprint via `GET /api/npm/size`.
- **On-Demand Bundling**: Inspect or bundle packages via `GET /api/npm/bundle`.
- Curated starter catalog for fast discovery of popular frontend libraries.

---

### 9. Site Audit & Pre-Scan Engine

Run automated quality and security checks before deploying (`src/components/SiteAuditModal.tsx`, `src/utils/siteAuditApi.ts`, `serverAudit.ts`):

- **Instant Pre-Scan** (`POST /api/workspace/audit/prescan`): Fast deterministic static analysis across workspace files (using `esbuild` syntax parsing and targeted pattern checks) categorized into:
  - Categories: `security`, `bug`, `error`, `hygiene`
  - Severities: `critical`, `high`, `medium`, `low`
- **Full Audit** (`POST /api/workspace/audit`): When `GEMINI_API_KEY` is configured on the server, enriches findings using `@google/genai` with structured JSON output, producing an overall status (`pass` / `warning` / `critical`), headline, summary, per-check pass/warn/fail breakdown, fix guidance, suggested snippets, and a prioritized action checklist.

---

### 10. 3D Assets, Media & Python Vision Runtime

- **3D `.glb` Viewport Card** (`src/components/GlbViewportCard.tsx`): Preview binary `.glb` 3D models directly inside the workspace alongside your source code.
- **Python & OpenCV Vision Runtime** (`src/components/VisionFrameModal.tsx`, `src/utils/visionPythonRuntime.ts`, `src/utils/pyodideLoader.ts`):
  - Automatically detects computer-vision Python scripts in your workspace.
  - Loads **Pyodide** client-side to execute Python scripts in the browser.
  - Displays live processed canvas frames from webcam, uploaded photos, or sample sources, complete with detector status badges, key event forwarding, snapshot download, and clean stop/cleanup controls.

---

### 11. Template Marketplace, Workbench & Community

LostAtom also includes a complete creator showcase and community platform (`src/App.tsx`, `src/components/HomeSections.tsx`, `src/components/ProjectCard.tsx`, `src/components/WorkbenchModal.tsx`, `src/components/PurchaseModal.tsx`, `src/components/CommunitySection.tsx`, `src/components/ProfilePage.tsx`):

- **Template Catalog**: Browse projects across 5 categories (`Landing Page`, `Portfolio`, `Dashboard`, `Storefront`, `Editorial`) with live view/download counters and stack labels.
- **Live Workbench & Version History**: Test, tweak, and save immutable version snapshots (`ProjectVersion`) with sequential version numbers and rollback support.
- **Licensing & Inquiries**: Acquire personal-use or personal & client licenses with generated license keys (`Purchase`), or submit custom modification inquiries (`Inquiry`) with budget range, timeline, details, and optional code snippet.
- **Community Hub**: Post under `Showcase`, `Snippet`, `Question`, or `Feedback`, attach optional code snippets or linked projects, reply to threads, and upvote posts atomically.
- **Authentication**: Google Sign-In via Firebase Auth, plus optional free **6-digit Email OTP verification** via Gmail SMTP (`serverOtp.ts`, `src/components/EmailVerifyCard.tsx`, `src/components/AuthModal.tsx`).
- **Profile & Saved Work**: View profile status (`src/utils/profileStatus.ts`), saved cloud projects, collaboration rooms, and personal task lists.

---

## 🏗️ Architecture

### Overview Flowchart

```mermaid
flowchart LR
  subgraph Client["Browser Client (React 19 + Vite 8)"]
    IDE["Workspace IDE\nEditor · Tree Map · Diff · Terminal"]
    Preview["Responsive Preview Frame\nDesktop · Tablet · Mobile · Zoom"]
    Linux["In-Browser Linux\nv86 + xterm.js"]
    Collab["Collab & Community\nChat · Notebook · To-Do · Templates"]
  end

  subgraph Server["Node.js + Express Backend (server.ts)"]
    Instant["Instant Bundler\nserverPreviewBundler.ts (esbuild)"]
    FullBuild["Full Build Sandbox\nserverRealPreview.ts (npm / dev proxy)"]
    Shell["Workspace Terminal\nserverTerminal.ts"]
    Audit["Site Audit & OTP\nserverAudit.ts · serverOtp.ts"]
    Integrations["OAuth & Deploy APIs\nGitHub · npm · Netlify · Cloudflare · Vercel · Firebase · Hostinger"]
  end

  subgraph Services["External Services"]
    Firebase["Firebase\nAuth & Firestore"]
    GitHub["GitHub API"]
    Clouds["Hosting Providers"]
  end

  IDE --> Instant
  IDE --> FullBuild
  IDE --> Shell
  IDE --> Audit
  IDE --> Integrations
  Instant --> Preview
  FullBuild --> Preview
  Collab <--> Firebase
  Integrations <--> GitHub
  Integrations <--> Clouds
```

### Detailed System Architecture

```mermaid
flowchart TB
  subgraph Browser["Browser Client (React 19 + Vite 8 + Tailwind CSS 4)"]
    direction TB
    Home["Showcase · Community · Profile\nApp.tsx · HomeSections · CommunitySection"]
    IDE["Workspace IDE\nWorkspacePage · CodeEditor · TreeMap · Diff · FindReplace"]
    Preview["Responsive Preview Frame\nDesktop · Tablet · Mobile · Zoom 25%-200%"]
    Linux["In-Browser Linux\nv86 WASM + xterm.js"]
    Vision["Python Vision & 3D\nPyodide · VisionFrameModal · GlbViewportCard"]
    CollabUI["Collab Panels\nChat · Notebook · To-Do · Join Requests"]
    IDB["IndexedDB Local Cache"]
  end

  subgraph Server["Node.js + Express Backend (server.ts)"]
    direction TB
    Instant["Instant Bundler\nserverPreviewBundler.ts (esbuild)"]
    RealBuild["Full Build Sandbox\nserverRealPreview.ts (npm / static / dev proxy)"]
    Terminal["Sandboxed Terminal\nserverTerminal.ts"]
    Audit["Site Audit Engine\nserverAudit.ts (Static + Gemini)"]
    OTP["Email OTP Service\nserverOtp.ts (Nodemailer)"]
    OAuth["OAuth & Deploy Gateway\nGitHub · Netlify · Cloudflare · Vercel · Firebase · Hostinger"]
    Npm["npm Proxy\nSearch · Size · Bundle"]
    LinuxImg["Linux Image Route\n/api/linux/image/:imageId"]
  end

  subgraph External["Cloud & External Services"]
    FBAuth["Firebase Auth"]
    FS["Cloud Firestore"]
    GH["GitHub REST & OAuth API"]
    Gemini["Gemini API (Optional)"]
    Hosts["Hosting Providers"]
    Registry["npm Registry"]
  end

  IDE <--> IDB
  IDE --> Instant
  IDE --> RealBuild
  IDE --> Terminal
  IDE --> Audit
  IDE --> OAuth
  IDE --> Npm
  Instant --> Preview
  RealBuild --> Preview
  Linux --> LinuxImg
  Home <--> FBAuth
  Home <--> FS
  CollabUI <--> FS
  OTP --> FBAuth
  Audit -. optional .-> Gemini
  OAuth <--> GH
  OAuth <--> Hosts
  Npm <--> Registry
```

### Dual-Engine Preview Request Flow

```mermaid
sequenceDiagram
  participant U as User / IDE
  participant S as Express Server
  participant I as Instant Bundler (esbuild)
  participant R as Full Build Sandbox
  participant F as Preview iframe

  U->>S: POST /api/local-run/serve (workspace files)
  S->>I: Bundle in memory (SHA-256 cached)
  I-->>S: HTML + JS/CSS + bridge script
  S-->>U: { token, url: "/local-preview/:token/" }
  F->>S: GET /local-preview/:token/
  S-->>F: Rendered site + console/error snippet bridge

  alt Instant hits runtime/plugin error on package.json project
    U->>S: POST /api/local-run/real-build/start (mode: auto/build/dev)
    S->>R: Write isolated workspace & run sandboxed npm install
    loop Polling
      U->>S: GET /api/local-run/real-build/status/:token
      S-->>U: { phase, logs, framework, strategy }
    end
    R-->>S: Static output dir OR 127.0.0.1 dev server port
    F->>S: GET/POST /local-preview/:token/*
    S-->>F: Real built asset or proxied SSR response
  end
```

---

## 🗄️ Firestore Data Model

All collections are defined in `firebase-blueprint.json` and strictly validated in `firestore.rules` (default deny on all unmatched paths):

| Collection Path | Entity | Purpose |
| --- | --- | --- |
| `/projects/{projectId}` | `Project` | Public website templates & source bundles with category, license, views, and downloads. |
| `/projects/{projectId}/versions/{versionId}` | `ProjectVersion` | Immutable Workbench snapshots enabling history inspection and rollback. |
| `/purchases/{purchaseId}` | `Purchase` | Private buyer license acquisition records and generated license keys. |
| `/inquiries/{inquiryId}` | `Inquiry` | Custom modification requests visible to the sender and studio admin. |
| `/workspaces/{workspaceId}` | `Workspace` | Collaborative IDE room metadata, folders, access mode, and invite code. |
| `/workspaces/{workspaceId}/members/{memberId}` | `WorkspaceMember` | Role-based collaborator membership (`owner`, `editor`, `viewer`). |
| `/workspaces/{workspaceId}/files/{fileId}` | `WorkspaceFile` | Real-time synchronized source files and binary asset data URLs. |
| `/workspaces/{workspaceId}/presence/{presenceId}` | `WorkspacePresence` | Active user heartbeat, color badge, focused file, and editing status. |
| `/workspaces/{workspaceId}/messages/{messageId}` | `WorkspaceMessage` | Real-time team chat messages with optional file path references. |
| `/workspaces/{workspaceId}/requests/{requestId}` | `WorkspaceJoinRequest` | Code-verified join requests awaiting admin approval (`pending`, `accepted`, `declined`). |
| `/workspaces/{workspaceId}/todos/{todoId}` | `WorkspaceTodo` | Shared task list items inside a collaboration room. |
| `/workspaces/{workspaceId}/notes/{noteId}` | `WorkspaceNote` | Shared collaborative notebook pages (supports pinning). |
| `/collabCodes/{codeId}` | `CollabCode` | Short uppercase lookup directory mapping room codes to workspace IDs. |
| `/users/{userId}/collabRefs/{workspaceId}` | `WorkspaceCollabRef` | Per-user index of owned and joined collaborative workspaces. |
| `/users/{userId}/savedProjects/{projectId}` | `SavedWorkspaceProject` | Personal cloud-saved workspace project metadata. |
| `/users/{userId}/savedProjects/{projectId}/files/{fileId}` | `SavedWorkspaceFile` | Files inside a user's personal cloud-saved project. |
| `/users/{userId}/todos/{todoId}` | `PersonalTodo` | Personal synced task items scoped to a project or `general`. |
| `/users/{userId}/communityLikes/{postId}` | `CommunityLike` | Per-user upvote records for atomic like tracking. |
| `/communityPosts/{postId}` | `CommunityPost` | Public showcase, snippet, question, and feedback threads. |
| `/communityPosts/{postId}/replies/{replyId}` | `CommunityReply` | Replies posted under community discussion threads. |

---

## ⌨️ Keyboard Shortcuts

Registered via `src/hooks/useKeyboardShortcuts.ts` (use `Cmd` on macOS or `Ctrl` on Windows/Linux):

| Shortcut | Action |
| --- | --- |
| `Cmd/Ctrl + S` | Save current file / project |
| `Cmd/Ctrl + N` | Create a new file |
| `Cmd/Ctrl + Enter` | Open Deploy / run primary deploy action |
| `Cmd/Ctrl + B` | Toggle Library drawer |
| `Cmd/Ctrl + F` | Find in current file |
| `Cmd/Ctrl + H` | Find & Replace in current file |
| `Cmd/Ctrl + Shift + F` | Find across all workspace files |
| `Cmd/Ctrl + Shift + H` | Open Code Swap modal |
| `Cmd/Ctrl + K` or `Cmd/Ctrl + Shift + P` | Toggle Studio Command Terminal / Palette |
| `Cmd/Ctrl + Z` | Undo *(outside text inputs)* |
| `Cmd/Ctrl + Shift + Z` or `Cmd/Ctrl + Y` | Redo *(outside text inputs)* |
| `Cmd/Ctrl + /` or `?` | Toggle Keyboard Shortcuts help modal |
| `Escape` | Close active modal / panel |

---

## 🧰 Tech Stack

| Layer | Technologies |
| --- | --- |
| **UI Framework** | React `19.0.1`, React DOM `19.0.1`, TypeScript `7.0.2` |
| **Build & Styling** | Vite `8.3.0`, `@vitejs/plugin-react` `6.1.1`, Tailwind CSS `4.3.3`, `@tailwindcss/vite` `4.3.3`, Autoprefixer |
| **Motion & Icons** | `motion` `12.23.24`, `lucide-react` `0.546.0` |
| **Terminal & Emulation** | `@xterm/xterm` `6.0.0`, `@xterm/addon-fit` `0.11.0`, `v86` `0.5.494` |
| **Bundling & Archives** | `esbuild` `0.25.0`, `esbuild-wasm` `0.28.2`, `jszip` `3.10.2` |
| **Backend & Networking** | Express `4.21.2`, `tsx` `4.21.0`, `dotenv` `17.2.3`, `nodemailer` `10.6.8`, `basic-ftp` `6.2.6` |
| **Security & Hashing** | `@noble/hashes` `2.4.0`, Node `crypto` |
| **Database & Auth** | Firebase `13.4.0` (Authentication & Cloud Firestore) |
| **AI Integration** | `@google/genai` `2.4.0` (server-side Site Audit & optional AI capabilities) |
| **Linting & Rules** | ESLint `10.15.0`, `@firebase/eslint-plugin-security-rules` `0.0.2` |

---

## 🚀 Getting Started

### Prerequisites

- **Node.js** `>= 20.x` *(tested with Node `v22.24.0`)*
- **npm** `>= 10.x`
- *(Optional)* A Firebase project with Auth & Firestore enabled if you want cloud saves, real-time collaboration, and community threads.
- *(Optional)* GitHub / Netlify OAuth apps or personal access tokens for Git/deploy integrations.

### Step-by-Step Setup

1. **Clone the repository**

   ```bash
   git clone https://github.com/<your-username>/<your-repo>.git
   cd <your-repo>
   ```

2. **Install dependencies**

   ```bash
   npm install
   ```

3. **Create your environment file**

   ```bash
   cp .env.example .env
   ```

   Configure whichever optional keys you need (see [Environment Variables](#-environment-variables)).

4. **Start the development server**

   ```bash
   npm run dev
   ```

   This runs `tsx server.ts`, mounting Vite middleware inside Express on **`http://localhost:3000`**.

5. **Verify TypeScript types**

   ```bash
   npm run lint
   ```

6. **Build for production**

   ```bash
   npm run build
   npm start
   ```

### Available npm Scripts

| Script | Command | Purpose |
| --- | --- | --- |
| `npm run dev` | `tsx server.ts` | Start full-stack Express + Vite dev server on port `3000`. |
| `npm run build` | `vite build` | Compile optimized production frontend into `./dist`. |
| `npm start` | `node server.ts` | Launch the production Node.js server. |
| `npm run preview` | `vite preview` | Preview the static production bundle locally. |
| `npm run lint` | `tsc --noEmit` | Type-check the entire project without emitting files. |
| `npm run clean` | `rm -rf dist server.js` | Remove generated build outputs. |

---

## 🔐 Environment Variables

All environment variables are documented in `.env.example`. **Never commit `.env` or real credentials to GitHub.**

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `GEMINI_API_KEY` | Optional | — | Server-side key for `@google/genai` (powers AI-assisted Site Audit). |
| `APP_URL` | Optional | — | Public base URL of your deployed app (used for OAuth callbacks & self-links). |
| `SESSION_SECRET` | Optional | Ephemeral | Stable signing secret so encrypted session cookies persist across server restarts. |
| `GITHUB_CLIENT_ID` | Optional | — | GitHub OAuth App Client ID (create at *GitHub Developer Settings*). |
| `GITHUB_CLIENT_SECRET` | Optional | — | GitHub OAuth App Client Secret. |
| `NETLIFY_CLIENT_ID` | Optional | — | Netlify OAuth App Client ID *(Personal Access Token works without this)*. |
| `NETLIFY_CLIENT_SECRET` | Optional | — | Netlify OAuth App Client Secret. |
| `GMAIL_USER` | Optional | — | Gmail address for sending 6-digit email OTP verification codes (~500/day free). |
| `GMAIL_APP_PASSWORD` | Optional | — | 16-character Google App Password (requires 2-Step Verification). |

---

## 🔌 Full API Reference

### Instant & Full Build Preview

| Method | Endpoint | Description |
| --- | --- | --- |
| `POST` | `/api/preview/bundle` | Bundle workspace files in memory with `esbuild` and return output or structured errors. |
| `POST` | `/api/local-run/serve` | Register/update a workspace preview session and return `/local-preview/:token/`. |
| `GET` | `/local-preview/:token` | Serve the preview entry HTML with console/error bridge injected. |
| `ALL` | `/local-preview/:token/*` | Serve static assets or reverse-proxy HTTP requests to the active Full Build dev server. |
| `POST` | `/api/local-run/real-build/start` | Start a sandboxed `npm install` + static build or dev server (`auto` / `build` / `dev`). |
| `GET` | `/api/local-run/real-build/status/:token` | Poll build phase, streaming logs, detected framework, and readiness state. |
| `POST` | `/api/local-run/real-build/stop` | Terminate and clean up an active Full Build workspace/dev server. |

### Execution & Sandboxed Terminal

| Method | Endpoint | Description |
| --- | --- | --- |
| `POST` | `/api/local-run/execute` | Execute a one-shot allowlisted command or script. |
| `POST` | `/api/local-run/session/start` | Start a long-running interactive session with stdin/stdout streaming. |
| `POST` | `/api/local-run/session/:id/input` | Send stdin input to an active session. |
| `POST` | `/api/local-run/session/:id/stop` | Stop an active interactive session cleanly. |
| `POST` | `/api/local-run/terminal/exec` | Run a command inside a persistent synced workspace terminal. |
| `POST` | `/api/local-run/terminal/reset` | Reset a workspace terminal directory and state. |

### Workspace Audit

| Method | Endpoint | Description |
| --- | --- | --- |
| `POST` | `/api/workspace/audit/prescan` | Fast static pre-scan for syntax, security, bug, and hygiene issues. |
| `POST` | `/api/workspace/audit` | Comprehensive audit with structured findings, checks, and fix guidance. |

### Email OTP Verification (`serverOtp.ts`)

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/otp/status` | Check if email OTP service is configured and whether current session is verified. |
| `POST` | `/api/otp/send` | Send a rate-limited 6-digit OTP code via Gmail SMTP (10-min TTL, 60s resend cooldown). |
| `POST` | `/api/otp/verify` | Verify OTP code (max 5 attempts) and issue a 30-day signed verification cookie. |
| `POST` | `/api/otp/clear` | Clear email verification session cookie. |

### GitHub Integration

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/github/status` | Check active GitHub connection and user info. |
| `GET` | `/api/github/auth-url` | Generate OAuth authorization URL. |
| `POST` | `/api/github/complete` | Complete OAuth callback and store signed session token. |
| `POST` | `/api/github/token` | Connect using a GitHub Personal Access Token. |
| `POST` | `/api/github/disconnect` | Disconnect GitHub and clear session. |
| `GET` | `/api/github/repos` | List accessible GitHub repositories. |
| `POST` | `/api/github/import` | Import a repository into workspace files. |
| `POST` | `/api/github/push` | Push local workspace changes as a commit. |
| `POST` | `/api/github/sync` | Synchronize workspace with remote repository. |
| `GET` | `/api/github/branches` | List repository branches. |
| `POST` | `/api/github/branch` | Create or switch branches. |
| `POST` | `/api/github/pull` | Pull latest changes from remote branch. |
| `POST` | `/api/github/diff` | Compare local workspace files against remote branch. |

### npm Registry Utilities

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/npm/search` | Search npm packages. |
| `GET` | `/api/npm/size` | Estimate package bundle size. |
| `GET` | `/api/npm/bundle` | Bundle/fetch an npm package for inspection or preview use. |

### Multi-Cloud Deployment

| Method | Endpoint | Description |
| --- | --- | --- |
| `POST` | `/api/deploy/stage-init` | Stage workspace files for deployment. |
| `GET` | `/api/deploy/status` | Check connection status across all deploy providers. |
| `POST` | `/api/deploy/:provider/disconnect` | Disconnect a provider session. |
| `GET/POST` | `/api/deploy/netlify/*` | `auth-url`, `token`, `sites`, `deploy` |
| `GET/POST` | `/api/deploy/cloudflare/*` | `connect`, `projects`, `deploy` |
| `GET/POST` | `/api/deploy/firebase/*` | `connect`, `sites`, `deploy` |
| `GET/POST` | `/api/deploy/vercel/*` | `token`, `projects`, `deploy` |
| `POST` | `/api/deploy/hostinger/*` | `connect`, `deploy` |

### In-Browser Linux

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/linux/image/:imageId` | Stream/serve Linux VM disk image assets for `v86`. |

---

## 📂 Project Structure

```text
.
├── .env.example                     # Safe environment variable template
├── index.html                       # Entry HTML, SEO tags, OpenGraph, JSON-LD & theme bootstrap
├── package.json                     # Dependencies & npm scripts
├── tsconfig.json                    # TypeScript configuration
├── vite.config.ts                   # Vite 8 build configuration
├── eslint.config.mjs                # ESLint 10 configuration
├── wrangler.jsonc                   # Cloudflare Pages config (dist output)
├── firebase-blueprint.json          # Complete Firestore schema blueprint
├── firestore.rules                  # Strict deny-by-default Firestore security rules
├── server.ts                        # Express server, API routes, preview proxy & Vite dev mount
├── serverPreviewBundler.ts          # Cached in-memory esbuild bundler for Instant Preview
├── serverRealPreview.ts             # Sandboxed npm install, static build & loopback dev proxy
├── serverTerminal.ts                # Allowlisted terminal execution & path sanitization
├── serverAudit.ts                   # Deterministic pre-scan + Gemini AI Site Audit engine
├── serverOtp.ts                     # Rate-limited Gmail SMTP 6-digit OTP verification
├── functions/                       # Cloudflare Pages Edge Functions
│   ├── _edge.ts                     # Shared edge handler implementation
│   ├── api/[[path]].ts              # Catch-all /api/* edge route
│   └── auth/[[path]].ts             # Catch-all /auth/* edge route
├── public/
│   └── assets/aistudio/             # Static assets including transparent LostAtom logo
└── src/
    ├── App.tsx                      # App shell, navigation, auth, showcase & lazy pages
    ├── main.tsx                     # React entry point
    ├── firebase.ts                  # Firebase client initialization & helpers
    ├── index.css                    # Tailwind CSS v4 styles, animations & surface themes
    ├── types.ts                     # Shared TypeScript interfaces
    ├── data/
    │   └── starterProjects.ts       # Starter workspace data
    ├── hooks/
    │   └── useKeyboardShortcuts.ts  # Unified global shortcut listener
    ├── components/                  # 34 modular React UI components
    │   ├── WorkspacePage.tsx        # Core multi-file IDE & dual-engine preview host
    │   ├── CodeEditor.tsx           # Syntax-highlighted editor with 5 color themes
    │   ├── FindReplaceBar.tsx       # Find & replace bar
    │   ├── CodeSwapModal.tsx        # Bulk code transformation modal
    │   ├── BulkStructureModal.tsx   # Paste-a-tree file/folder scaffolder
    │   ├── WorkspaceTreeMapModal.tsx# Visual file tree explorer
    │   ├── MobileDeviceFrame.tsx    # Responsive mobile preview frame
    │   ├── TerminalPanel.tsx        # Integrated console & error output drawer
    │   ├── StudioCommandTerminal.tsx# Quick command palette / terminal
    │   ├── LinuxPage.tsx            # v86 + xterm.js in-browser Linux VM
    │   ├── GlbViewportCard.tsx      # 3D .glb model preview card
    │   ├── VisionFrameModal.tsx     # Live Python/OpenCV camera vision frame viewer
    │   ├── CollaborateModal.tsx     # Room sharing, invite codes & join approval UI
    │   ├── CollabChatPanel.tsx      # Live workspace team chat
    │   ├── CollabNotebookView.tsx   # Shared workspace notebook
    │   ├── CollabTodoView.tsx       # Shared workspace to-do list
    │   ├── TodoListPanel.tsx        # Personal task tracker panel
    │   ├── GitHubWorkflowModal.tsx  # Import, diff, branch, pull, push & sync UI
    │   ├── DeployModal.tsx          # 5-provider cloud deployment wizard
    │   ├── NpmPackageModal.tsx      # npm search, size & bundle inspector
    │   ├── SiteAuditModal.tsx       # Static & AI-assisted site audit report
    │   ├── AuthModal.tsx            # Sign-in modal
    │   ├── EmailVerifyCard.tsx      # 6-digit OTP verification card
    │   ├── ProfilePage.tsx          # User profile & saved items
    │   ├── LibraryDrawer.tsx        # Saved work history drawer
    │   ├── HomeSections.tsx         # Landing page showcase sections
    │   ├── CosmicAtomHeroBackdrop.tsx# Animated hero visual
    │   ├── ProjectCard.tsx          # Template catalog card
    │   ├── WorkbenchModal.tsx       # Template live editor & version rollback modal
    │   ├── PurchaseModal.tsx        # License acquisition & inquiry modal
    │   ├── CommunitySection.tsx     # Community showcase, snippets, Q&A & replies
    │   ├── ShortcutsModal.tsx       # Keyboard shortcuts reference dialog
    │   ├── ProviderLogos.tsx        # Provider & file-type SVG icons
    │   └── ErrorBoundary.tsx        # Runtime error boundary fallback
    └── utils/                       # 25 focused utility modules
        ├── virtualPreviewBundler.ts # Shared virtual FS esbuild bundler
        ├── clientPreviewBundler.ts  # Browser-side bundling helpers
        ├── localRunApi.ts           # Instant & Full Build client API
        ├── errorLocation.ts         # Exact stack trace line/column resolution
        ├── syntaxHighlight.ts       # Multi-language tokenizer
        ├── autoIndent.ts            # Smart editor indentation
        ├── findReplace.ts           # Search & replace engine
        ├── lineDiff.ts              # Inline diff computation
        ├── structureParser.ts       # ASCII tree → folder/file parser
        ├── treeRefactor.ts          # Safe folder/file rename & move helpers
        ├── codeSuggestions.ts       # Editor snippet & property suggestions
        ├── githubApi.ts             # GitHub workflow API client
        ├── deployApi.ts             # Multi-cloud deploy API client
        ├── npmApi.ts & npmCatalog.ts# npm registry client & popular catalog
        ├── siteAuditApi.ts          # Site audit API client
        ├── workspaceCollab.ts       # Collab hash parsing & sync helpers
        ├── workspaceCloudStorage.ts # Firestore workspace persistence
        ├── indexedDbStorage.ts      # Offline IndexedDB project storage
        ├── todoStorage.ts           # To-do persistence helpers
        ├── zipDownload.ts           # ZIP packager & license key generator
        ├── gameExport.ts            # Game export utilities
        ├── pyodideLoader.ts         # Lazy Pyodide WebAssembly loader
        ├── visionPythonRuntime.ts   # Browser Python computer-vision session manager
        └── profileStatus.ts         # Profile status helpers
```

---

## ☁️ Deployment Guides

### Option A: Full-Stack Node.js Host *(Recommended for Full Features)*

Best for Cloud Run, Railway, Render, Fly.io, or any VPS because it enables **Full Build Mode**, the **sandboxed terminal**, **GitHub/Deploy OAuth APIs**, **Site Audit**, and **Email OTP**.

```bash
npm ci
npm run build
npm start
```

- Ensure Node.js `>= 20` is available.
- Set `PORT=3000` (or your host's port) and configure `APP_URL` to match the public HTTPS origin so OAuth redirect URIs match.
- Set a strong random `SESSION_SECRET` so encrypted session cookies survive restarts.

### Option B: Cloudflare Pages *(Static Frontend + Edge Functions)*

A `wrangler.jsonc` and catch-all edge handlers in `functions/` are included out of the box:

```bash
npm run build
npx wrangler pages deploy dist
```

Configure environment secrets in the Cloudflare Pages dashboard as needed.

### Deploying Firestore Security Rules

Whenever you modify `firestore.rules`, deploy them to your Firebase project:

```bash
firebase deploy --only firestore:rules
```

---

## 🛡️ Security Architecture

Security is enforced across every layer of LostAtom:

- **Sandboxed Full Builds (`serverRealPreview.ts`)**
  - Runs `npm install` with `--ignore-scripts` to block arbitrary post-install code execution.
  - Strict environment variable allowlist — host secrets (`GEMINI_API_KEY`, OAuth secrets, SMTP passwords) are **never** exposed to user projects.
  - Uses `spawn` with `shell: false` (no shell command interpolation).
  - Enforces path confinement via `sanitizeWorkspaceRelPath`, `path.sep` boundary checks, and symlink rejection.
  - Caps resources with LRU eviction (max 4 workspaces, max 2 concurrent dev servers, 20-minute idle TTL) and timeouts (180s install, 120s build).
  - Binds dev servers strictly to `127.0.0.1` and proxies only via `/local-preview/:token/*`.
- **Safe Workspace Terminal (`serverTerminal.ts`)**
  - Explicit binary allowlist (`ALLOWED_BINARIES`) and built-in command allowlist (`BUILTIN_COMMANDS`).
  - Automatic workspace cleanup after TTL expiration.
- **Session & OTP Hardening (`serverOtp.ts`)**
  - Encrypted, signed cookies for OAuth and email verification sessions.
  - OTP codes are hashed (never stored in plaintext), expire in 10 minutes, allow max 5 attempts, enforce a 60-second resend cooldown, and are rate-limited per email (5/hour) and per IP (15/hour).
- **Firestore Deny-by-Default RBAC (`firestore.rules`)**
  - Unmatched paths are explicitly denied (`allow read, write: if false`).
  - Strict schema validation (required fields, allowed keys, lengths, regexes, enums, timestamps).
  - Ownership and role verification on all private, collaborative, and admin collections.

---

## ❓ FAQ

<details>
<summary><strong>Why are there two preview modes (Instant vs Full Build)?</strong></summary>

Instant Preview compiles files in memory with `esbuild` in milliseconds—ideal while actively typing HTML, CSS, Tailwind, or React code. Full Build runs real `npm install`, framework build plugins (like Vite `virtual:*` modules or Astro), and Node SSR dev servers so virtually any real-world repository can be previewed accurately.

</details>

<details>
<summary><strong>Can I use LostAtom without configuring Firebase or OAuth keys?</strong></summary>

Yes! Local workspace editing, IndexedDB saving, ZIP import/export, Instant Preview, Full Build Mode, and In-Browser Linux work without optional OAuth or SMTP credentials. Firebase is only needed for cloud sync, accounts, collaboration rooms, and community threads; GitHub/Deploy keys are only needed when connecting those providers (and Personal Access Tokens work without OAuth apps for GitHub, Netlify, and Vercel).

</details>

<details>
<summary><strong>Does In-Browser Linux run on my server?</strong></summary>

No—the x86 Linux VM runs client-side in the user's browser via `v86` WebAssembly and `xterm.js`. The server only serves the VM disk image asset via `/api/linux/image/:imageId`.

</details>

<details>
<summary><strong>How do I make sure I don't leak secrets when pushing to GitHub?</strong></summary>

Always keep real credentials inside `.env` (which is ignored by `.gitignore`) or your hosting provider's Secrets Manager. Only `.env.example` with empty/placeholder values should be committed.

</details>

---

## 🤝 Contributing

Contributions, bug reports, and feature requests are welcome!

1. Fork this repository.
2. Create a feature branch:
   ```bash
   git checkout -b feat/your-feature
   ```
3. Make your changes and run type-checking + build:
   ```bash
   npm run lint && npm run build
   ```
4. Commit your changes:
   ```bash
   git commit -m "feat: describe your change"
   ```
5. Push your branch and open a Pull Request.

---

## 📄 License

Add your preferred license file (`LICENSE`, e.g., MIT) at the repository root before distributing publicly.

---

<div align="center">

<img src="./public/assets/aistudio/logo_transparent_6108e36d.png" alt="LostAtom" width="44" />

**LostAtom** — *Code, preview, collaborate, and deploy from one browser tab.*

</div>
