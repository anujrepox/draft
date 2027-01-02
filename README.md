<div align="center">

<img src="./public/assets/aistudio/logo_transparent_6108e36d.png" alt="LostAtom Logo" width="112" />

# LostAtom

**Browser Code Editor, Dual-Engine Live Preview, In-Browser Linux & Multi-Cloud Deploy Studio**

Build, preview, collaborate, audit, and ship multi-file web projects directly from your browser—with instant bundling, real `npm` full builds, an x86 Linux terminal, GitHub workflows, and one-click deployment.

<p align="center">
  <img src="https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black" alt="React 19" />
  <img src="https://img.shields.io/badge/TypeScript-7-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Vite-8-646CFF?style=flat-square&logo=vite&logoColor=white" alt="Vite 8" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white" alt="Tailwind CSS 4" />
  <img src="https://img.shields.io/badge/Express-4-000000?style=flat-square&logo=express&logoColor=white" alt="Express 4" />
  <img src="https://img.shields.io/badge/Firebase-13-FFCA28?style=flat-square&logo=firebase&logoColor=black" alt="Firebase" />
  <img src="https://img.shields.io/badge/esbuild-0.25-FFCF00?style=flat-square&logo=esbuild&logoColor=black" alt="esbuild" />
  <img src="https://img.shields.io/badge/Linux-v86_%2B_xterm.js-FCC624?style=flat-square&logo=linux&logoColor=black" alt="In-Browser Linux" />
</p>

<p align="center">
  <a href="#-features">Features</a> •
  <a href="#-dual-engine-preview">Preview Engines</a> •
  <a href="#%EF%B8%8F-architecture">Architecture</a> •
  <a href="#-getting-started">Getting Started</a> •
  <a href="#-environment-variables">Environment</a> •
  <a href="#-api-overview">API</a> •
  <a href="#-deployment">Deployment</a>
</p>

</div>

---

## ✨ Features

| Category | What's Included |
| --- | --- |
| **Multi-File Browser IDE** | Syntax-highlighted code editor, smart auto-indent, find & replace, inline line diffs, bulk file/folder structure generator, code swap modal, keyboard shortcuts, and visual workspace tree map. |
| **Dual-Engine Live Preview** | Switch seamlessly between ultra-fast **Instant Preview** and full-fidelity **Full Build** (`npm install`, real bundler plugins, and SSR dev server proxy). |
| **Responsive Device Lab** | Desktop, Tablet (`768px`), and Mobile device frame previews with zoom (`25%`–`200%`), fullscreen mode, console capture, and live error snippets with exact line/column carets. |
| **In-Browser Linux** | Real x86 Linux running client-side via **v86** and **xterm.js** with terminal & VGA profiles, state snapshots, pause/resume, and built-in quick commands. |
| **Real-Time Collaboration** | Collaborate with shared notebooks, live chat, synchronized to-do lists, and cloud-persisted workspace state (IndexedDB + Firestore). |
| **GitHub Workflows** | Connect via GitHub OAuth or Personal Access Token to import repositories, inspect diffs, switch/create branches, pull changes, push commits, and sync projects. |
| **One-Click Multi-Cloud Deploy** | Deploy straight from the workspace to **Netlify**, **Cloudflare Pages**, **Firebase Hosting**, **Vercel**, or **Hostinger** (FTP). |
| **npm Package Explorer** | Search packages, inspect bundle sizes, and install/bundle dependencies without leaving the editor. |
| **3D & Rich Asset Support** | Built-in `.glb` 3D model viewport viewer, binary asset handling, ZIP import/export, and Pyodide/Python runtime utilities. |
| **Site Audit & Security** | Automated pre-scan and full workspace audit checks to flag common security and quality issues before shipping. |
| **Community & Template Studio** | Browse, preview, customize, download, purchase (with license key generation), and share website builds and snippets. |

---

## ⚡ Dual-Engine Preview

LostAtom supports virtually any web project by combining two complementary preview engines behind `/local-preview/:token`:

| Mode | Best For | How It Works |
| --- | --- | --- |
| **Instant Preview** | Plain HTML/CSS/JS, React, Vue, Tailwind, rapid prototyping | Bundles files in memory using `esbuild` / `esbuild-wasm` and serves them instantly over a local preview endpoint with injected console & error-location bridges. |
| **Full Build Mode** | Complex Vite, Astro, Next.js, custom plugins (`virtual:*`), SSR Node servers | Runs a sandboxed `npm install` with a shared offline cache, executes real production static builds or spawns a loopback-only dev server proxied safely under `/local-preview/:token/*`. |

When Instant Preview encounters a runtime or bundler error on a project with `package.json`, a one-click banner lets you switch directly into **Full Build Mode**.

---

## 🏗️ Architecture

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

---

## 🧰 Tech Stack

- **Frontend**: React 19, TypeScript, Vite 8, Tailwind CSS 4, Motion, Lucide Icons
- **Editor & Terminal**: Custom Code Editor with syntax highlighting & find/replace, `@xterm/xterm` + `@xterm/addon-fit`
- **Virtualization & Bundling**: `esbuild`, `esbuild-wasm`, `v86` (in-browser x86 Linux), `jszip`
- **Backend**: Node.js, Express 4, `tsx`, `dotenv`, `nodemailer`, `basic-ftp`
- **Data & Auth**: Firebase Authentication (Google Sign-In + optional email OTP) & Cloud Firestore
- **AI Capabilities**: `@google/genai` (server-side API integration)
- **Linting & Tooling**: TypeScript (`tsc --noEmit`), ESLint 10, `@firebase/eslint-plugin-security-rules`

---

## 🚀 Getting Started

### Prerequisites

- **Node.js** `>= 20` (tested on Node `22.x`)
- **npm** `>= 10`

### 1. Clone the repository

```bash
git clone https://github.com/<your-username>/<your-repo>.git
cd <your-repo>
```

### 2. Install dependencies

```bash
npm install
```

### 3. Configure environment variables

```bash
cp .env.example .env
```

Fill in the optional values you need in `.env` (see [Environment Variables](#-environment-variables) below).

### 4. Start the development server

```bash
npm run dev
```

Open `http://localhost:3000` in your browser.

### Available Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Starts the Express + Vite development server on port `3000` (`tsx server.ts`). |
| `npm run build` | Builds the production frontend bundle into `dist/`. |
| `npm start` | Starts the production Node.js server (`node server.ts`). |
| `npm run preview` | Serves the Vite production build locally. |
| `npm run lint` | Runs TypeScript type-checking (`tsc --noEmit`). |
| `npm run clean` | Removes build artifacts (`dist` and `server.js`). |

---

## 🔐 Environment Variables

Copy `.env.example` to `.env` and configure only the integrations you use. **Never commit `.env` or real secrets.**

| Variable | Required | Purpose |
| --- | --- | --- |
| `GEMINI_API_KEY` | Optional | Enables server-side Gemini AI API features. |
| `APP_URL` | Optional | Public base URL used for self-referential links and OAuth callback URIs. |
| `SESSION_SECRET` | Optional | Stable secret for signing saved session cookies across server restarts. |
| `GITHUB_CLIENT_ID` | Optional | GitHub OAuth App Client ID for one-click sign-in. |
| `GITHUB_CLIENT_SECRET` | Optional | GitHub OAuth App Client Secret. |
| `NETLIFY_CLIENT_ID` | Optional | Netlify OAuth App Client ID (Personal Access Token also works without it). |
| `NETLIFY_CLIENT_SECRET` | Optional | Netlify OAuth App Client Secret. |
| `GMAIL_USER` | Optional | Gmail address for sending 6-digit email OTP verification codes via SMTP. |
| `GMAIL_APP_PASSWORD` | Optional | 16-character Google App Password (requires 2-Step Verification). |

---

## 🔌 API Overview

The Express server exposes modular endpoints grouped by capability:

| Area | Endpoints |
| --- | --- |
| **Instant & Full Preview** | `POST /api/preview/bundle`, `POST /api/local-run/serve`, `GET/ALL /local-preview/:token/*`, `POST /api/local-run/real-build/start`, `GET /api/local-run/real-build/status/:token`, `POST /api/local-run/real-build/stop` |
| **Execution & Terminal** | `POST /api/local-run/execute`, `POST /api/local-run/session/start`, `POST /api/local-run/session/:id/input`, `POST /api/local-run/session/:id/stop`, `POST /api/local-run/terminal/exec`, `POST /api/local-run/terminal/reset` |
| **Workspace Audit** | `POST /api/workspace/audit/prescan`, `POST /api/workspace/audit` |
| **GitHub Integration** | `GET /api/github/status`, `GET /api/github/auth-url`, `POST /api/github/complete`, `POST /api/github/token`, `POST /api/github/disconnect`, `GET /api/github/repos`, `POST /api/github/import`, `POST /api/github/push`, `POST /api/github/sync`, `GET /api/github/branches`, `POST /api/github/branch`, `POST /api/github/pull`, `POST /api/github/diff` |
| **npm Utilities** | `GET /api/npm/search`, `GET /api/npm/size`, `GET /api/npm/bundle` |
| **Multi-Cloud Deploy** | `POST /api/deploy/stage-init`, `GET /api/deploy/status`, `POST /api/deploy/:provider/disconnect`, plus connect/list/deploy endpoints for **Netlify**, **Cloudflare**, **Firebase**, **Vercel**, and **Hostinger** |
| **In-Browser Linux** | `GET /api/linux/image/:imageId` |

---

## 📂 Project Structure

```text
.
├── index.html                  # App entry HTML, metadata, SEO & theme bootstrap
├── package.json                # Dependencies & scripts
├── server.ts                   # Main Express server & API routes
├── serverPreviewBundler.ts     # Fast in-memory esbuild bundler
├── serverRealPreview.ts        # Sandboxed npm install, static build & dev proxy
├── serverTerminal.ts           # Sandboxed shell helpers & path sanitization
├── serverAudit.ts              # Workspace security & quality audit engine
├── serverOtp.ts                # Email OTP verification helper
├── firestore.rules             # Firestore security rules
├── firebase-blueprint.json     # Firestore data schema blueprint
├── wrangler.jsonc              # Cloudflare Pages configuration
├── functions/                  # Edge/serverless functions (api, auth)
├── public/
│   └── assets/aistudio/        # Static assets & transparent logo
└── src/
    ├── App.tsx                 # Top-level routing, auth & studio shell
    ├── firebase.ts             # Firebase client initialization
    ├── index.css               # Tailwind CSS v4 styles & custom themes
    ├── types.ts                # Shared TypeScript interfaces
    ├── components/             # 34 UI modules (WorkspacePage, CodeEditor, LinuxPage, Modals...)
    ├── data/                   # Static catalog & seed data
    ├── hooks/                  # Custom React hooks
    └── utils/                  # Bundlers, GitHub/deploy/npm APIs, IndexedDB, diffing, Pyodide
```

---

## ☁️ Deployment

### Full-Stack (Node.js)

Build the frontend and start the Express server:

```bash
npm run build
npm start
```

Set your production environment variables on your host (Cloud Run, Railway, Render, VPS, etc.) and ensure `APP_URL` matches your deployed domain for OAuth callbacks.

### Cloudflare Pages (Static / Edge)

A `wrangler.jsonc` is included pointing to `./dist` alongside edge function handlers in `functions/`:

```bash
npm run build
npx wrangler pages deploy dist
```

---

## 🛡️ Security Notes

- **Sandboxed Full Builds**: `serverRealPreview.ts` runs `npm install` with `--ignore-scripts`, strict environment allowlisting (no host secrets passed to user projects), `shell: false`, symlink rejection, workspace path confinement, LRU eviction, and loopback-only (`127.0.0.1`) dev server proxying.
- **Session & OAuth Safety**: Credentials and tokens stay server-side via environment variables and signed cookies—never hardcode keys in client files.
- **Firestore Rules**: Database access is governed by `firestore.rules`. Review and deploy rules whenever schema changes are made.

---

## 🤝 Contributing

Contributions, bug reports, and feature ideas are welcome!

1. Fork the repository
2. Create a feature branch (`git checkout -b feat/amazing-feature`)
3. Commit your changes (`git commit -m "Add amazing feature"`)
4. Push to the branch (`git push origin feat/amazing-feature`)
5. Open a Pull Request

---

## 📄 License

Distributed under your chosen repository license. Add a `LICENSE` file if you plan to make this repository public.

<div align="center">
  <br />
  <sub>Built with <strong>LostAtom</strong></sub>
</div>
