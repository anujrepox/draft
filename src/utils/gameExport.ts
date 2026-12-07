import JSZip from 'jszip';
import { WorkspaceFile } from '../types';
import { sanitizeVirtualPath } from './virtualPreviewBundler';
import { slugify } from './zipDownload';

export type AndroidScreenOrientation = 'sensorLandscape' | 'portrait' | 'unspecified';

function decodeDataUrlToBytes(dataUrl: string): Uint8Array | null {
  try {
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx === -1) return null;
    const header = dataUrl.slice(0, commaIdx);
    const body = dataUrl.slice(commaIdx + 1);
    if (header.includes(';base64')) {
      const bin = window.atob(body);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) {
        bytes[i] = bin.charCodeAt(i);
      }
      return bytes;
    }
    return new TextEncoder().encode(decodeURIComponent(body));
  } catch {
    return null;
  }
}

async function generateAppIconPng(size: number, title: string, accentHex = '#2563eb'): Promise<Uint8Array | null> {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const grad = ctx.createLinearGradient(0, 0, size, size);
    grad.addColorStop(0, '#090d16');
    grad.addColorStop(1, '#111827');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    ctx.strokeStyle = accentHex;
    ctx.lineWidth = Math.max(4, Math.round(size * 0.04));
    ctx.beginPath();
    ctx.roundRect(size * 0.1, size * 0.1, size * 0.8, size * 0.8, size * 0.18);
    ctx.stroke();

    const initial = (title.trim().charAt(0) || 'G').toUpperCase();
    ctx.fillStyle = '#f8fafc';
    ctx.font = `700 ${Math.round(size * 0.44)}px system-ui, -apple-system, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(initial, size / 2, size * 0.52);

    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) return null;
    return new Uint8Array(await blob.arrayBuffer());
  } catch {
    return null;
  }
}

function triggerZipDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function injectPwaTagsIntoHtml(html: string, title: string): string {
  let out = html;
  const hasViewport = /<meta[^>]+name=["']viewport["']/i.test(out);
  const hasManifest = /<link[^>]+rel=["']manifest["']/i.test(out);
  const headAdditions: string[] = [];

  if (!hasViewport) {
    headAdditions.push(
      '<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />',
    );
  }
  if (!hasManifest) {
    headAdditions.push('<link rel="manifest" href="./manifest.webmanifest" />');
    headAdditions.push('<meta name="theme-color" content="#090d16" />');
    headAdditions.push('<meta name="apple-mobile-web-app-capable" content="yes" />');
    headAdditions.push(`<meta name="apple-mobile-web-app-title" content="${title.replace(/"/g, '&quot;')}" />`);
  }

  if (headAdditions.length > 0 && /<\/head>/i.test(out)) {
    out = out.replace(/<\/head>/i, `  ${headAdditions.join('\n  ')}\n</head>`);
  }

  if (!/serviceWorker\.register/i.test(out)) {
    const swScript = `\n  <script>if('serviceWorker'in navigator){window.addEventListener('load',function(){navigator.serviceWorker.register('./sw.js').catch(function(){});});}</script>\n`;
    if (/<\/body>/i.test(out)) {
      out = out.replace(/<\/body>/i, `${swScript}</body>`);
    } else {
      out += swScript;
    }
  }
  return out;
}

export async function downloadPwaBundleZip(params: {
  title: string;
  slug?: string;
  files: WorkspaceFile[];
  orientation?: 'landscape' | 'portrait' | 'any';
  accentHex?: string;
}): Promise<void> {
  const zip = new JSZip();
  const cleanTitle = params.title.trim() || 'Lostatom App';
  const cleanSlug = slugify(params.slug || cleanTitle);
  const orientation = params.orientation || 'any';

  const cachedPaths = ['./', './index.html'];

  for (const file of params.files) {
    const cleanPath = sanitizeVirtualPath(file.path);
    if (!cleanPath) continue;
    cachedPaths.push(`./${cleanPath}`);
    if (file.isBinary && file.dataUrl) {
      const bytes = decodeDataUrlToBytes(file.dataUrl);
      if (bytes) zip.file(cleanPath, bytes);
    } else if (!file.isBinary) {
      const content =
        cleanPath.toLowerCase() === 'index.html'
          ? injectPwaTagsIntoHtml(file.content, cleanTitle)
          : file.content;
      zip.file(cleanPath, content);
    }
  }

  const icon192 = await generateAppIconPng(192, cleanTitle, params.accentHex);
  const icon512 = await generateAppIconPng(512, cleanTitle, params.accentHex);
  const iconsList: Array<{ src: string; sizes: string; type: string }> = [];

  if (icon192) {
    zip.file('icons/icon-192.png', icon192);
    cachedPaths.push('./icons/icon-192.png');
    iconsList.push({ src: './icons/icon-192.png', sizes: '192x192', type: 'image/png' });
  }
  if (icon512) {
    zip.file('icons/icon-512.png', icon512);
    cachedPaths.push('./icons/icon-512.png');
    iconsList.push({ src: './icons/icon-512.png', sizes: '512x512', type: 'image/png' });
  }

  const manifestJson = {
    name: cleanTitle,
    short_name: cleanTitle.slice(0, 14),
    start_url: './index.html',
    scope: './',
    display: 'standalone',
    orientation,
    background_color: '#090d16',
    theme_color: '#090d16',
    icons: iconsList,
  };
  zip.file('manifest.webmanifest', JSON.stringify(manifestJson, null, 2));

  const swCode = `const CACHE_NAME = '${cleanSlug}-v1';
const ASSETS = ${JSON.stringify(Array.from(new Set(cachedPaths)), null, 2)};

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))),
    ).then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    caches.match(event.request).then((cached) => cached || fetch(event.request)),
  );
});
`;
  zip.file('sw.js', swCode);

  const blob = await zip.generateAsync({ type: 'blob' });
  triggerZipDownload(blob, `${cleanSlug}-pwa-mobile.zip`);
}

function sanitizePackageId(rawId: string, fallbackSlug: string): string {
  const cleaned = rawId
    .toLowerCase()
    .replace(/[^a-z0-9.]/g, '')
    .split('.')
    .filter(Boolean)
    .map((seg) => (/^[0-9]/.test(seg) ? `a${seg}` : seg));
  if (cleaned.length >= 2) return cleaned.slice(0, 4).join('.');
  const safeSlug = fallbackSlug.replace(/[^a-z0-9]/g, '') || 'app';
  return `com.lostatom.${/^[0-9]/.test(safeSlug) ? `g${safeSlug}` : safeSlug}`;
}

export async function downloadAndroidCapacitorZip(params: {
  title: string;
  appId?: string;
  slug?: string;
  orientation?: AndroidScreenOrientation;
  files: WorkspaceFile[];
  accentHex?: string;
}): Promise<void> {
  const zip = new JSZip();
  const cleanTitle = params.title.trim() || 'Lostatom Game';
  const cleanSlug = slugify(params.slug || cleanTitle);
  const appId = sanitizePackageId(params.appId || `com.lostatom.${cleanSlug.replace(/-/g, '')}`, cleanSlug);
  const orientation: AndroidScreenOrientation = params.orientation || 'sensorLandscape';
  const pkgPath = appId.replace(/\./g, '/');

  // 1. Copy complete project assets (including .glb, shaders, textures, audio) into www/
  for (const file of params.files) {
    const cleanPath = sanitizeVirtualPath(file.path);
    if (!cleanPath) continue;
    if (file.isBinary && file.dataUrl) {
      const bytes = decodeDataUrlToBytes(file.dataUrl);
      if (bytes) zip.file(`www/${cleanPath}`, bytes);
    } else if (!file.isBinary) {
      zip.file(`www/${cleanPath}`, file.content);
    }
  }

  // 2. Capacitor root config & dependencies
  zip.file(
    'package.json',
    JSON.stringify(
      {
        name: cleanSlug,
        version: '1.0.0',
        private: true,
        scripts: {
          'cap:init': 'npx cap add android || true',
          'cap:sync': 'npx cap sync android',
          'apk:debug': 'cd android && ./gradlew assembleDebug',
        },
        dependencies: {
          '@capacitor/android': '^6.1.0',
          '@capacitor/core': '^6.1.0',
        },
        devDependencies: {
          '@capacitor/cli': '^6.1.0',
        },
      },
      null,
      2,
    ),
  );

  zip.file(
    'capacitor.config.json',
    JSON.stringify(
      {
        appId,
        appName: cleanTitle,
        webDir: 'www',
        server: {
          androidScheme: 'https',
        },
        android: {
          allowMixedContent: false,
          backgroundColor: '#090d16',
        },
      },
      null,
      2,
    ),
  );

  // 3. Android Native Bridge & Hardware-Accelerated WebGL Manifest
  zip.file(
    'android/app/src/main/AndroidManifest.xml',
    `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
  <uses-permission android:name="android.permission.INTERNET" />
  <application
    android:allowBackup="true"
    android:hardwareAccelerated="true"
    android:icon="@mipmap/ic_launcher"
    android:label="@string/app_name"
    android:roundIcon="@mipmap/ic_launcher_round"
    android:supportsRtl="true"
    android:theme="@style/AppTheme">
    <activity
      android:name=".MainActivity"
      android:configChanges="orientation|keyboardHidden|keyboard|screenSize|locale|smallestScreenSize|screenLayout|uiMode"
      android:exported="true"
      android:label="@string/title_activity_main"
      android:launchMode="singleTask"
      android:screenOrientation="${orientation}">
      <intent-filter>
        <action android:name="android.intent.action.MAIN" />
        <category android:name="android.intent.category.LAUNCHER" />
      </intent-filter>
    </activity>
  </application>
</manifest>
`,
  );

  zip.file(
    `android/app/src/main/java/${pkgPath}/MainActivity.java`,
    `package ${appId};

import android.os.Bundle;
import android.view.View;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
  @Override
  protected void onCreate(Bundle savedInstanceState) {
    super.onCreate(savedInstanceState);
  }

  @Override
  public void onWindowFocusChanged(boolean hasFocus) {
    super.onWindowFocusChanged(hasFocus);
    if (hasFocus) {
      getWindow().getDecorView().setSystemUiVisibility(
        View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
          | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
          | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
          | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
          | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
          | View.SYSTEM_UI_FLAG_FULLSCREEN
      );
    }
  }
}
`,
  );

  zip.file(
    'android/app/src/main/res/values/strings.xml',
    `<?xml version="1.0" encoding="utf-8"?>
<resources>
  <string name="app_name">${cleanTitle.replace(/[<>&]/g, '')}</string>
  <string name="title_activity_main">${cleanTitle.replace(/[<>&]/g, '')}</string>
  <string name="package_name">${appId}</string>
  <string name="custom_url_scheme">${appId}</string>
</resources>
`,
  );

  const icon512 = await generateAppIconPng(512, cleanTitle, params.accentHex);
  if (icon512) {
    zip.file('resources/icon.png', icon512);
    zip.file('www/icon-512.png', icon512);
  }

  // 4. GitHub Actions Cloud APK Build Workflow (compiles .apk automatically on push)
  zip.file(
    '.github/workflows/build-android-apk.yml',
    `name: Build Android APK

on:
  push:
    branches: [ main, master ]
  workflow_dispatch:

jobs:
  build-apk:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: '20'

      - name: Setup Java 17
        uses: actions/setup-java@v4
        with:
          distribution: 'temurin'
          java-version: '17'

      - name: Install Capacitor & Generate Android Project
        run: |
          npm install
          rm -rf android_tmp
          mv android android_tmp
          npx cap add android
          cp -r android_tmp/app/src/main/* android/app/src/main/
          rm -rf android_tmp
          npx cap sync android

      - name: Build Debug APK
        run: |
          cd android
          chmod +x gradlew
          ./gradlew assembleDebug

      - name: Upload APK Artifact
        uses: actions/upload-artifact@v4
        with:
          name: ${cleanSlug}-debug-apk
          path: android/app/build/outputs/apk/debug/app-debug.apk
`,
  );

  zip.file(
    'README-ANDROID.md',
    `# ${cleanTitle} — Android & Web Capacitor Project

Package ID: \`${appId}\`  
Orientation: \`${orientation}\`  
Web Assets Directory: \`www/\`

## Option A: Build APK Automatically on GitHub (No Android Studio Needed)
1. Push this folder to a GitHub repository.
2. Open the **Actions** tab on GitHub and run **Build Android APK**.
3. Download the compiled \`${cleanSlug}-debug-apk\` (\`app-debug.apk\`) directly from the workflow artifacts.

## Option B: Open Locally in Android Studio
\`\`\`bash
npm install
npx cap add android
npx cap sync android
npx cap open android
\`\`\`
Then click **Build > Build Bundle(s) / APK(s) > Build APK(s)** inside Android Studio.
`,
  );

  const blob = await zip.generateAsync({ type: 'blob' });
  triggerZipDownload(blob, `${cleanSlug}-android-capacitor.zip`);
}
