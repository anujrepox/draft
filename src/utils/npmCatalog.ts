export type NpmCatalogCategoryId =
  | 'all'
  | 'camera'
  | 'ui'
  | 'three'
  | 'charts'
  | 'data'
  | 'ai'
  | 'media'
  | 'realtime'
  | 'backend';

export interface NpmCatalogCategory {
  id: NpmCatalogCategoryId;
  label: string;
}

export interface NpmCatalogEntry {
  name: string;
  description: string;
  category: Exclude<NpmCatalogCategoryId, 'all'>;
  keywords?: string[];
  featured?: boolean;
}

export const NPM_CATALOG_CATEGORIES: NpmCatalogCategory[] = [
  { id: 'all', label: 'All Libraries' },
  { id: 'camera', label: 'Camera & Vision' },
  { id: 'ui', label: 'UI & Icons' },
  { id: 'three', label: '3D & Canvas' },
  { id: 'charts', label: 'Charts & Maps' },
  { id: 'data', label: 'Data & Forms' },
  { id: 'ai', label: 'AI & Docs' },
  { id: 'media', label: 'Audio & Video' },
  { id: 'realtime', label: 'Realtime & Auth' },
  { id: 'backend', label: 'Backend & Node' },
];

export const NPM_CURATED_CATALOG: NpmCatalogEntry[] = [
  // Camera, Webcam, Computer Vision, QR & WebRTC
  {
    name: 'react-webcam',
    description: 'React webcam capture using getUserMedia.',
    category: 'camera',
    keywords: ['camera', 'webcam', 'video', 'capture', 'web', 'snapshot'],
    featured: true,
  },
  {
    name: '@mediapipe/tasks-vision',
    description: 'On-device webcam face, hand, and pose AI.',
    category: 'camera',
    keywords: ['camera', 'webcam', 'ai', 'vision', 'hand', 'face', 'pose', 'model'],
    featured: true,
  },
  {
    name: '@mediapipe/hands',
    description: '21-point 3D hand tracking from live video.',
    category: 'camera',
    keywords: ['camera', 'webcam', 'hand', 'tracking', 'gesture', 'web'],
  },
  {
    name: '@mediapipe/face_mesh',
    description: '468-point facial landmarks from camera feeds.',
    category: 'camera',
    keywords: ['camera', 'webcam', 'face', 'ar', 'filter', 'mesh'],
  },
  {
    name: '@mediapipe/pose',
    description: 'Full-body pose and skeleton tracking in browser.',
    category: 'camera',
    keywords: ['camera', 'webcam', 'pose', 'fitness', 'skeleton'],
  },
  {
    name: '@mediapipe/camera_utils',
    description: 'Webcam frame loop helper for MediaPipe.',
    category: 'camera',
    keywords: ['camera', 'webcam', 'stream', 'frame'],
  },
  {
    name: 'html5-qrcode',
    description: 'HTML5 QR code and barcode camera scanner.',
    category: 'camera',
    keywords: ['camera', 'webcam', 'qr', 'barcode', 'scanner', 'web'],
    featured: true,
  },
  {
    name: 'jsqr',
    description: 'Pure JavaScript QR decoder for camera frames.',
    category: 'camera',
    keywords: ['camera', 'qr', 'canvas', 'decode'],
  },
  {
    name: '@zxing/library',
    description: 'Multi-format barcode and QR scanner.',
    category: 'camera',
    keywords: ['camera', 'barcode', 'qr', 'scanner'],
  },
  {
    name: '@tensorflow/tfjs',
    description: 'WebGL/WebGPU ML inference in the browser.',
    category: 'camera',
    keywords: ['camera', 'ai', 'ml', 'model', 'vision', 'webgl'],
  },
  {
    name: '@tensorflow-models/hand-pose-detection',
    description: 'Pre-trained browser hand pose detection.',
    category: 'camera',
    keywords: ['camera', 'model', 'hand', 'pose', 'webcam'],
  },
  {
    name: '@tensorflow-models/face-landmarks-detection',
    description: 'Facial expression and landmark detection.',
    category: 'camera',
    keywords: ['camera', 'model', 'face', 'landmarks', 'webcam'],
  },
  {
    name: '@tensorflow-models/coco-ssd',
    description: 'Real-time webcam object detection.',
    category: 'camera',
    keywords: ['camera', 'model', 'object', 'detection', 'webcam'],
  },
  {
    name: 'tesseract.js',
    description: 'Browser OCR for camera photos and scans.',
    category: 'camera',
    keywords: ['camera', 'ocr', 'text', 'image', 'scan'],
  },
  {
    name: 'recordrtc',
    description: 'WebRTC webcam, audio, and screen recorder.',
    category: 'camera',
    keywords: ['camera', 'webcam', 'record', 'video', 'screen', 'webrtc'],
  },
  {
    name: 'webcamjs',
    description: 'Lightweight HTML5 webcam snapshot library.',
    category: 'camera',
    keywords: ['camera', 'webcam', 'photo', 'snapshot'],
  },
  {
    name: 'cropperjs',
    description: 'Interactive image and photo cropper.',
    category: 'camera',
    keywords: ['camera', 'image', 'crop', 'photo'],
  },
  {
    name: 'browser-image-compression',
    description: 'Client-side photo compression before upload.',
    category: 'camera',
    keywords: ['camera', 'image', 'compress', 'photo'],
  },
  {
    name: 'quagga2',
    description: 'Real-time barcode reader for camera streams.',
    category: 'camera',
    keywords: ['camera', 'barcode', 'scanner'],
  },
  {
    name: 'qrcode',
    description: 'Generate QR codes to canvas, SVG, or data URL.',
    category: 'camera',
    keywords: ['qr', 'barcode', 'canvas', 'svg'],
  },
  {
    name: 'qrcode.react',
    description: 'Declarative QR code React component.',
    category: 'camera',
    keywords: ['qr', 'react', 'svg', 'canvas'],
  },
  {
    name: 'face-api.js',
    description: 'Browser face detection, landmarks, and recognition.',
    category: 'camera',
    keywords: ['camera', 'face', 'ai', 'webcam', 'detection'],
  },
  {
    name: '@mediapipe/selfie_segmentation',
    description: 'Real-time webcam background blur and segmentation.',
    category: 'camera',
    keywords: ['camera', 'webcam', 'background', 'blur', 'segmentation'],
  },

  // UI, Icons & Motion
  {
    name: 'lucide-react',
    description: 'Crisp outline icon library for React.',
    category: 'ui',
    keywords: ['icons', 'svg', 'ui', 'react'],
    featured: true,
  },
  {
    name: 'framer-motion',
    description: 'Spring physics and layout animations for React.',
    category: 'ui',
    keywords: ['animation', 'motion', 'spring', 'ui'],
    featured: true,
  },
  {
    name: 'motion',
    description: 'Lightweight animation engine for React and JS.',
    category: 'ui',
    keywords: ['animation', 'motion', 'waapi'],
  },
  {
    name: 'clsx',
    description: 'Conditional className string builder.',
    category: 'ui',
    keywords: ['css', 'classnames', 'tailwind'],
    featured: true,
  },
  {
    name: 'tailwind-merge',
    description: 'Merge Tailwind CSS classes without conflicts.',
    category: 'ui',
    keywords: ['tailwind', 'css', 'class'],
  },
  {
    name: 'class-variance-authority',
    description: 'Type-safe UI component variant builder.',
    category: 'ui',
    keywords: ['variants', 'design-system', 'tailwind'],
  },
  {
    name: '@radix-ui/react-dialog',
    description: 'Accessible unstyled modal primitives.',
    category: 'ui',
    keywords: ['modal', 'dialog', 'a11y', 'radix'],
  },
  {
    name: '@radix-ui/react-dropdown-menu',
    description: 'Accessible dropdown menu primitive.',
    category: 'ui',
    keywords: ['menu', 'dropdown', 'radix'],
  },
  {
    name: '@headlessui/react',
    description: 'Unstyled accessible UI for Tailwind CSS.',
    category: 'ui',
    keywords: ['ui', 'tailwind', 'accessible'],
  },
  {
    name: 'sonner',
    description: 'Minimal toast notifications for React.',
    category: 'ui',
    keywords: ['toast', 'notifications', 'alert'],
  },
  {
    name: 'cmdk',
    description: 'Composable Cmd+K command palette.',
    category: 'ui',
    keywords: ['command', 'palette', 'search', 'menu'],
  },
  {
    name: 'vaul',
    description: 'Smooth swipeable drawer for React.',
    category: 'ui',
    keywords: ['drawer', 'sheet', 'mobile'],
  },
  {
    name: '@tanstack/react-table',
    description: 'Headless data grid with sorting and filters.',
    category: 'ui',
    keywords: ['table', 'grid', 'data'],
  },
  {
    name: 'embla-carousel-react',
    description: 'Fluid touch carousel with zero dependencies.',
    category: 'ui',
    keywords: ['carousel', 'slider', 'gallery'],
  },
  {
    name: 'react-router-dom',
    description: 'Declarative client-side routing for React.',
    category: 'ui',
    keywords: ['router', 'navigation', 'spa'],
  },
  {
    name: 'canvas-confetti',
    description: 'Performant particle confetti bursts.',
    category: 'ui',
    keywords: ['confetti', 'canvas', 'effects'],
  },
  {
    name: '@formkit/auto-animate',
    description: 'Zero-config layout transitions for lists.',
    category: 'ui',
    keywords: ['animation', 'transitions', 'list'],
  },
  {
    name: 'lucide',
    description: 'Lightweight SVG icons for vanilla JS and HTML.',
    category: 'ui',
    keywords: ['icons', 'svg', 'html', 'vanilla'],
  },
  {
    name: '@heroicons/react',
    description: 'Hand-crafted SVG icons by Tailwind Labs.',
    category: 'ui',
    keywords: ['icons', 'svg', 'tailwind', 'react'],
  },
  {
    name: 'react-icons',
    description: 'Popular icon packs bundled for React apps.',
    category: 'ui',
    keywords: ['icons', 'svg', 'fa', 'material', 'react'],
  },
  {
    name: 'react-hot-toast',
    description: 'Lightweight customizable toast notifications.',
    category: 'ui',
    keywords: ['toast', 'notifications', 'alert', 'react'],
  },
  {
    name: 'sweetalert2',
    description: 'Accessible custom modal alerts and prompts.',
    category: 'ui',
    keywords: ['modal', 'alert', 'dialog', 'popup'],
  },
  {
    name: '@dnd-kit/core',
    description: 'Modern accessible drag-and-drop toolkit.',
    category: 'ui',
    keywords: ['dnd', 'drag', 'drop', 'sortable', 'react'],
  },
  {
    name: 'react-dropzone',
    description: 'HTML5 drag-and-drop file upload hook.',
    category: 'ui',
    keywords: ['upload', 'file', 'dropzone', 'react'],
  },
  {
    name: 'react-select',
    description: 'Searchable multi-select dropdown for React.',
    category: 'ui',
    keywords: ['select', 'dropdown', 'combobox', 'react'],
  },
  {
    name: 'swiper',
    description: 'Touch-enabled modern slider and carousel.',
    category: 'ui',
    keywords: ['slider', 'carousel', 'touch', 'gallery'],
  },
  {
    name: '@radix-ui/react-tabs',
    description: 'Accessible keyboard-navigated tab primitives.',
    category: 'ui',
    keywords: ['tabs', 'a11y', 'radix', 'react'],
  },
  {
    name: '@radix-ui/react-tooltip',
    description: 'Composable floating tooltip primitive.',
    category: 'ui',
    keywords: ['tooltip', 'popover', 'radix', 'react'],
  },

  // 3D, WebGL, Physics & Creative Canvas
  {
    name: 'three',
    description: '3D WebGL engine for scenes, models, and shaders.',
    category: 'three',
    keywords: ['3d', 'webgl', 'model', 'glb', 'gltf', 'camera', 'scene'],
    featured: true,
  },
  {
    name: '@types/three',
    description: 'TypeScript definitions for Three.js.',
    category: 'three',
    keywords: ['3d', 'typescript', 'three'],
  },
  {
    name: '@react-three/fiber',
    description: 'Declarative React renderer for Three.js.',
    category: 'three',
    keywords: ['3d', 'react', 'three', 'r3f'],
  },
  {
    name: '@react-three/drei',
    description: 'Camera controls, loaders, and R3F helpers.',
    category: 'three',
    keywords: ['3d', 'orbitcontrols', 'gltf', 'camera'],
  },
  {
    name: '@babylonjs/core',
    description: 'Full WebGL/WebGPU 3D rendering engine.',
    category: 'three',
    keywords: ['3d', 'engine', 'webgl', 'game'],
  },
  {
    name: 'pixi.js',
    description: 'Fast 2D WebGL sprite and canvas renderer.',
    category: 'three',
    keywords: ['2d', 'canvas', 'webgl', 'game'],
  },
  {
    name: 'konva',
    description: 'HTML5 2D Canvas framework for editors.',
    category: 'three',
    keywords: ['canvas', '2d', 'drawing', 'editor'],
  },
  {
    name: 'react-konva',
    description: 'React bindings for Konva 2D canvas layers.',
    category: 'three',
    keywords: ['canvas', 'react', 'konva', 'whiteboard'],
  },
  {
    name: 'fabric',
    description: 'Interactive HTML5 canvas object model.',
    category: 'three',
    keywords: ['canvas', 'editor', 'drawing', 'svg'],
  },
  {
    name: 'p5',
    description: 'Creative coding for generative art and webcam.',
    category: 'three',
    keywords: ['creative', 'canvas', 'art', 'webcam'],
  },
  {
    name: 'matter-js',
    description: '2D rigid-body physics for HTML5 games.',
    category: 'three',
    keywords: ['physics', '2d', 'game', 'simulation'],
  },
  {
    name: 'cannon-es',
    description: 'Lightweight 3D physics for Three.js.',
    category: 'three',
    keywords: ['physics', '3d', 'three'],
  },
  {
    name: 'gsap',
    description: 'Timeline and scroll animation engine.',
    category: 'three',
    keywords: ['animation', 'scroll', 'timeline'],
  },
  {
    name: 'lenis',
    description: 'Smooth inertia scrolling for web pages.',
    category: 'three',
    keywords: ['scroll', 'smooth', 'ux'],
  },
  {
    name: 'lottie-web',
    description: 'Native Lottie JSON vector animations.',
    category: 'three',
    keywords: ['lottie', 'animation', 'svg', 'json'],
  },
  {
    name: 'ogl',
    description: 'Minimal dependency-free WebGL library.',
    category: 'three',
    keywords: ['webgl', 'shader', 'lightweight'],
  },
  {
    name: 'roughjs',
    description: 'Hand-drawn sketchy graphics on Canvas/SVG.',
    category: 'three',
    keywords: ['sketch', 'canvas', 'svg', 'diagram'],
  },
  {
    name: 'three-stdlib',
    description: 'TypeScript loaders and postprocessing for Three.js.',
    category: 'three',
    keywords: ['3d', 'three', 'gltf', 'controls'],
  },
  {
    name: 'animejs',
    description: 'Lightweight JS engine for CSS, SVG, and DOM motion.',
    category: 'three',
    keywords: ['animation', 'svg', 'timeline', 'motion'],
  },
  {
    name: 'tsparticles',
    description: 'Customizable particle, snow, and confetti canvas.',
    category: 'three',
    keywords: ['particles', 'canvas', 'effects', 'background'],
  },
  {
    name: 'cytoscape',
    description: 'Interactive graph theory and node network canvas.',
    category: 'three',
    keywords: ['graph', 'network', 'nodes', 'diagram'],
  },
  {
    name: 'leva',
    description: 'Minimal GUI control panel for 3D and creative scenes.',
    category: 'three',
    keywords: ['gui', 'controls', '3d', 'sliders'],
  },

  // Charts, Data Viz & Maps
  {
    name: 'recharts',
    description: 'Composable SVG charts for React.',
    category: 'charts',
    keywords: ['chart', 'graph', 'analytics', 'dashboard'],
    featured: true,
  },
  {
    name: 'chart.js',
    description: 'Responsive HTML5 Canvas charts.',
    category: 'charts',
    keywords: ['chart', 'canvas', 'graph'],
  },
  {
    name: 'react-chartjs-2',
    description: 'React wrapper components for Chart.js.',
    category: 'charts',
    keywords: ['chart', 'react', 'graph'],
  },
  {
    name: 'd3',
    description: 'Data visualization scales, shapes, and layouts.',
    category: 'charts',
    keywords: ['d3', 'viz', 'svg', 'graph'],
  },
  {
    name: 'echarts',
    description: 'High-volume interactive dashboard charts.',
    category: 'charts',
    keywords: ['charts', 'dashboard', 'heatmap', '3d'],
  },
  {
    name: 'lightweight-charts',
    description: 'High-FPS financial candlestick charts.',
    category: 'charts',
    keywords: ['finance', 'stocks', 'trading', 'chart'],
  },
  {
    name: 'leaflet',
    description: 'Lightweight interactive street maps.',
    category: 'charts',
    keywords: ['map', 'geo', 'gis', 'gps'],
  },
  {
    name: 'react-leaflet',
    description: 'React components for Leaflet maps.',
    category: 'charts',
    keywords: ['map', 'react', 'location'],
  },
  {
    name: 'maplibre-gl',
    description: 'WebGL vector maps with 3D terrain.',
    category: 'charts',
    keywords: ['map', 'webgl', '3d', 'vector'],
  },
  {
    name: 'cobe',
    description: '5 kB WebGL interactive 3D globe.',
    category: 'charts',
    keywords: ['globe', '3d', 'webgl', 'map'],
  },
  {
    name: 'apexcharts',
    description: 'Interactive SVG charts, gauges, and sparklines.',
    category: 'charts',
    keywords: ['chart', 'dashboard', 'svg', 'analytics'],
  },
  {
    name: 'plotly.js',
    description: 'Scientific 2D/3D charts, heatmaps, and plots.',
    category: 'charts',
    keywords: ['chart', 'science', '3d', 'plot'],
  },
  {
    name: 'mapbox-gl',
    description: 'Hardware-accelerated vector maps and custom layers.',
    category: 'charts',
    keywords: ['map', 'geo', 'webgl', 'vector'],
  },
  {
    name: 'topojson-client',
    description: 'Convert compact TopoJSON shapes to GeoJSON.',
    category: 'charts',
    keywords: ['map', 'geo', 'geojson', 'd3'],
  },

  // Data, Validation, State & Utilities
  {
    name: 'zod',
    description: 'TypeScript-first schema validation.',
    category: 'data',
    keywords: ['validation', 'schema', 'model', 'typescript'],
    featured: true,
  },
  {
    name: 'valibot',
    description: 'Modular sub-1 kB schema validation.',
    category: 'data',
    keywords: ['validation', 'schema', 'model'],
  },
  {
    name: 'react-hook-form',
    description: 'Performant forms with minimal re-renders.',
    category: 'data',
    keywords: ['form', 'input', 'validation'],
  },
  {
    name: '@hookform/resolvers',
    description: 'Zod and Valibot resolvers for react-hook-form.',
    category: 'data',
    keywords: ['form', 'zod', 'validation'],
  },
  {
    name: 'zustand',
    description: 'Minimal hooks-based state store for React.',
    category: 'data',
    keywords: ['state', 'store', 'model', 'react'],
    featured: true,
  },
  {
    name: 'jotai',
    description: 'Atomic state management for React.',
    category: 'data',
    keywords: ['state', 'atoms', 'react'],
  },
  {
    name: '@tanstack/react-query',
    description: 'Async server state caching and mutations.',
    category: 'data',
    keywords: ['fetch', 'api', 'cache', 'query'],
  },
  {
    name: 'swr',
    description: 'React hooks for fast remote data fetching.',
    category: 'data',
    keywords: ['fetch', 'cache', 'react'],
  },
  {
    name: 'immer',
    description: 'Immutable state updates with mutable syntax.',
    category: 'data',
    keywords: ['immutable', 'state'],
  },
  {
    name: 'axios',
    description: 'Promise-based HTTP client for browser & Node.',
    category: 'data',
    keywords: ['http', 'api', 'fetch'],
  },
  {
    name: 'date-fns',
    description: 'Modular JavaScript date & time utilities.',
    category: 'data',
    keywords: ['date', 'time', 'format'],
  },
  {
    name: 'dayjs',
    description: 'Minimal 2 kB date parser and formatter.',
    category: 'data',
    keywords: ['date', 'time'],
  },
  {
    name: 'nanoid',
    description: 'Tiny URL-friendly unique ID generator.',
    category: 'data',
    keywords: ['id', 'unique'],
  },
  {
    name: 'uuid',
    description: 'RFC4122 UUIDs (v4, v7, v5) for browser & Node.',
    category: 'data',
    keywords: ['uuid', 'id', 'unique', 'random'],
  },
  {
    name: 'crypto-js',
    description: 'SHA-256, MD5, HMAC, and AES encryption in JS.',
    category: 'data',
    keywords: ['crypto', 'hash', 'sha256', 'md5', 'hmac', 'aes', 'createhash'],
    featured: true,
  },
  {
    name: 'jose',
    description: 'Zero-dependency Web Crypto JWT, JWS, and JWE toolkit.',
    category: 'data',
    keywords: ['jwt', 'crypto', 'jws', 'auth', 'hash', 'webcrypto'],
  },
  {
    name: 'idb',
    description: 'Promise-based IndexedDB offline wrapper.',
    category: 'data',
    keywords: ['storage', 'database', 'indexeddb', 'offline'],
  },
  {
    name: 'lodash-es',
    description: 'Tree-shakeable ES module utilities.',
    category: 'data',
    keywords: ['utility', 'debounce', 'array'],
  },
  {
    name: 'yup',
    description: 'Object schema builder for value parsing & validation.',
    category: 'data',
    keywords: ['validation', 'schema', 'form'],
  },
  {
    name: 'formik',
    description: 'Form state and validation library for React.',
    category: 'data',
    keywords: ['form', 'react', 'validation'],
  },
  {
    name: '@reduxjs/toolkit',
    description: 'Standard Redux state management with slices.',
    category: 'data',
    keywords: ['state', 'redux', 'store', 'react'],
  },
  {
    name: 'luxon',
    description: 'Immutable timezone-aware date and time library.',
    category: 'data',
    keywords: ['date', 'time', 'timezone'],
  },
  {
    name: 'ramda',
    description: 'Practical functional programming utilities in JS.',
    category: 'data',
    keywords: ['functional', 'utility', 'immutable'],
  },
  {
    name: 'validator',
    description: 'String validators and sanitizers for browser & Node.',
    category: 'data',
    keywords: ['validation', 'email', 'url', 'sanitize'],
  },
  {
    name: 'dexie',
    description: 'Minimalistic IndexedDB wrapper with live queries.',
    category: 'data',
    keywords: ['indexeddb', 'offline', 'database', 'storage'],
  },
  {
    name: 'localforage',
    description: 'Offline storage backed by IndexedDB or WebSQL.',
    category: 'data',
    keywords: ['storage', 'offline', 'cache'],
  },
  {
    name: 'js-cookie',
    description: 'Simple lightweight JavaScript cookie API.',
    category: 'data',
    keywords: ['cookie', 'browser', 'storage'],
  },
  {
    name: 'qs',
    description: 'Query string parser and serializer with nesting.',
    category: 'data',
    keywords: ['url', 'query', 'parse'],
  },

  // AI, Markdown, Code & Documents
  {
    name: '@google/genai',
    description: 'Google Gemini SDK for text, vision, and audio.',
    category: 'ai',
    keywords: ['ai', 'gemini', 'llm', 'model', 'vision'],
    featured: true,
  },
  {
    name: 'ai',
    description: 'Vercel AI SDK for streaming LLM responses.',
    category: 'ai',
    keywords: ['ai', 'llm', 'stream', 'chat', 'model'],
  },
  {
    name: 'openai',
    description: 'TypeScript SDK for chat and embeddings APIs.',
    category: 'ai',
    keywords: ['ai', 'llm', 'model', 'gpt'],
  },
  {
    name: 'marked',
    description: 'Fast Markdown parser and compiler.',
    category: 'ai',
    keywords: ['markdown', 'docs', 'parser'],
  },
  {
    name: 'react-markdown',
    description: 'Safe React Markdown renderer.',
    category: 'ai',
    keywords: ['markdown', 'react', 'docs'],
  },
  {
    name: 'dompurify',
    description: 'Fast XSS sanitizer for HTML and SVG.',
    category: 'ai',
    keywords: ['security', 'sanitize', 'html'],
  },
  {
    name: 'highlight.js',
    description: 'Syntax highlighting for 190+ languages.',
    category: 'ai',
    keywords: ['code', 'syntax', 'highlight'],
  },
  {
    name: 'prismjs',
    description: 'Lightweight extensible syntax highlighter.',
    category: 'ai',
    keywords: ['code', 'syntax'],
  },
  {
    name: 'mermaid',
    description: 'Flowcharts and sequence diagrams from text.',
    category: 'ai',
    keywords: ['diagram', 'flowchart', 'markdown'],
  },
  {
    name: 'katex',
    description: 'Fast LaTeX math rendering for the web.',
    category: 'ai',
    keywords: ['math', 'latex', 'equation'],
  },
  {
    name: 'jspdf',
    description: 'Client-side PDF generation in JavaScript.',
    category: 'ai',
    keywords: ['pdf', 'export', 'document'],
  },
  {
    name: 'pdf-lib',
    description: 'Create and edit PDFs in browser or Node.',
    category: 'ai',
    keywords: ['pdf', 'document'],
  },
  {
    name: 'html2canvas',
    description: 'Capture DOM screenshots onto HTML5 Canvas.',
    category: 'ai',
    keywords: ['screenshot', 'canvas', 'export'],
  },
  {
    name: 'xlsx',
    description: 'Spreadsheet parser and writer for Excel & CSV.',
    category: 'ai',
    keywords: ['excel', 'csv', 'spreadsheet'],
  },
  {
    name: 'papaparse',
    description: 'Fast in-browser CSV parser and writer.',
    category: 'ai',
    keywords: ['csv', 'data', 'parse'],
  },
  {
    name: 'jszip',
    description: 'Create and extract .zip archives in JS.',
    category: 'ai',
    keywords: ['zip', 'archive', 'download'],
  },
  {
    name: '@anthropic-ai/sdk',
    description: 'Official TypeScript SDK for Claude APIs.',
    category: 'ai',
    keywords: ['ai', 'llm', 'claude', 'stream'],
  },
  {
    name: 'shiki',
    description: 'TextMate grammar code syntax highlighter.',
    category: 'ai',
    keywords: ['code', 'syntax', 'highlight', 'themes'],
  },
  {
    name: 'codemirror',
    description: 'Extensible in-browser code editor component.',
    category: 'ai',
    keywords: ['editor', 'code', 'ide'],
  },
  {
    name: 'quill',
    description: 'Modern rich-text WYSIWYG editor for the web.',
    category: 'ai',
    keywords: ['editor', 'rich-text', 'wysiwyg'],
  },
  {
    name: 'pdfjs-dist',
    description: 'Mozilla PDF.js renderer for browser canvases.',
    category: 'ai',
    keywords: ['pdf', 'viewer', 'render', 'canvas'],
  },
  {
    name: 'docx',
    description: 'Generate Word .docx files in JS and browser.',
    category: 'ai',
    keywords: ['word', 'docx', 'document', 'export'],
  },
  {
    name: 'mammoth',
    description: 'Convert .docx documents to clean HTML.',
    category: 'ai',
    keywords: ['docx', 'word', 'html', 'parse'],
  },
  {
    name: 'js-yaml',
    description: 'Fast YAML 1.2 parser and serializer.',
    category: 'ai',
    keywords: ['yaml', 'config', 'parse'],
  },

  // Audio, Synth & Video
  {
    name: 'howler',
    description: 'Cross-browser Web Audio API sound player.',
    category: 'media',
    keywords: ['audio', 'sound', 'music', 'game'],
  },
  {
    name: 'tone',
    description: 'Web Audio synthesizers and interactive music.',
    category: 'media',
    keywords: ['audio', 'synth', 'music', 'midi'],
  },
  {
    name: 'wavesurfer.js',
    description: 'Interactive audio waveform visualizer.',
    category: 'media',
    keywords: ['audio', 'waveform', 'player'],
  },
  {
    name: 'hls.js',
    description: 'Adaptive HLS video streaming player.',
    category: 'media',
    keywords: ['video', 'stream', 'hls'],
  },
  {
    name: 'plyr',
    description: 'Clean HTML5, YouTube & Vimeo media player.',
    category: 'media',
    keywords: ['video', 'audio', 'player'],
  },
  {
    name: 'video.js',
    description: 'Extensible HTML5 & streaming video player.',
    category: 'media',
    keywords: ['video', 'player', 'hls', 'dash'],
  },
  {
    name: 'dashjs',
    description: 'MPEG-DASH adaptive video streaming client.',
    category: 'media',
    keywords: ['video', 'stream', 'dash'],
  },
  {
    name: 'meyda',
    description: 'Real-time Web Audio feature extraction & FFT.',
    category: 'media',
    keywords: ['audio', 'fft', 'spectrum', 'analysis'],
  },
  {
    name: 'lamejs',
    description: 'Pure JavaScript MP3 audio encoder.',
    category: 'media',
    keywords: ['audio', 'mp3', 'encode'],
  },

  // Realtime, WebRTC, Collab & Auth
  {
    name: 'socket.io-client',
    description: 'Realtime bidirectional WebSocket client.',
    category: 'realtime',
    keywords: ['websocket', 'realtime', 'chat', 'multiplayer'],
  },
  {
    name: 'yjs',
    description: 'Shared CRDTs for multiplayer collaboration.',
    category: 'realtime',
    keywords: ['crdt', 'collab', 'multiplayer', 'sync'],
  },
  {
    name: 'peerjs',
    description: 'Peer-to-peer WebRTC camera and data.',
    category: 'realtime',
    keywords: ['webrtc', 'camera', 'video', 'call', 'p2p'],
    featured: true,
  },
  {
    name: 'simple-peer',
    description: 'Minimal WebRTC video and data wrapper.',
    category: 'realtime',
    keywords: ['webrtc', 'video', 'camera', 'p2p'],
  },
  {
    name: 'firebase',
    description: 'Firestore database, Auth, and Storage SDK.',
    category: 'realtime',
    keywords: ['auth', 'database', 'firestore'],
  },
  {
    name: '@supabase/supabase-js',
    description: 'Postgres, Auth, Realtime, and Storage client.',
    category: 'realtime',
    keywords: ['postgres', 'auth', 'database'],
  },
  {
    name: '@stripe/stripe-js',
    description: 'Stripe.js client for checkout and payments.',
    category: 'realtime',
    keywords: ['payments', 'billing', 'checkout'],
  },
  {
    name: 'jwt-decode',
    description: 'Decode JWT payloads in browser & Node.',
    category: 'realtime',
    keywords: ['auth', 'jwt', 'token'],
  },
  {
    name: '@clerk/clerk-react',
    description: 'Drop-in React sign-in, user, and org UI.',
    category: 'realtime',
    keywords: ['auth', 'login', 'user', 'react'],
  },
  {
    name: '@auth0/auth0-react',
    description: 'Auth0 OAuth and session hooks for React.',
    category: 'realtime',
    keywords: ['auth', 'oauth', 'login', 'react'],
  },
  {
    name: 'pusher-js',
    description: 'Managed WebSocket channels for live updates.',
    category: 'realtime',
    keywords: ['websocket', 'realtime', 'pubsub'],
  },
  {
    name: 'ably',
    description: 'Realtime pub/sub messaging and presence SDK.',
    category: 'realtime',
    keywords: ['websocket', 'realtime', 'presence'],
  },
  {
    name: '@trpc/client',
    description: 'End-to-end typesafe API client for TypeScript.',
    category: 'realtime',
    keywords: ['api', 'rpc', 'typescript'],
  },
  {
    name: 'graphql-request',
    description: 'Minimal GraphQL client for JS and TypeScript.',
    category: 'realtime',
    keywords: ['graphql', 'api', 'fetch'],
  },

  // Backend, APIs & Node.js
  {
    name: 'express',
    description: 'Fast Node.js web server and REST framework.',
    category: 'backend',
    keywords: ['server', 'api', 'node', 'http'],
    featured: true,
  },
  {
    name: 'cors',
    description: 'Cross-Origin Resource Sharing middleware.',
    category: 'backend',
    keywords: ['server', 'middleware', 'http'],
  },
  {
    name: 'dotenv',
    description: 'Load .env variables into process.env.',
    category: 'backend',
    keywords: ['env', 'config', 'node'],
  },
  {
    name: 'ws',
    description: 'Lightweight WebSocket server for Node.js.',
    category: 'backend',
    keywords: ['websocket', 'realtime', 'node'],
  },
  {
    name: 'multer',
    description: 'Express multipart file upload middleware.',
    category: 'backend',
    keywords: ['upload', 'files', 'express'],
  },
  {
    name: 'helmet',
    description: 'HTTP security headers for Express.',
    category: 'backend',
    keywords: ['security', 'express', 'headers'],
  },
  {
    name: 'bcryptjs',
    description: 'Zero-dependency password hashing.',
    category: 'backend',
    keywords: ['auth', 'password', 'security'],
  },
  {
    name: 'jsonwebtoken',
    description: 'Sign and verify JWT tokens in Node.js.',
    category: 'backend',
    keywords: ['auth', 'jwt', 'node'],
  },
  {
    name: 'better-sqlite3',
    description: 'Fast synchronous SQLite3 driver for Node.',
    category: 'backend',
    keywords: ['sql', 'sqlite', 'database'],
  },
  {
    name: 'drizzle-orm',
    description: 'Type-safe SQL ORM for Postgres & SQLite.',
    category: 'backend',
    keywords: ['sql', 'orm', 'database', 'postgres'],
  },
  {
    name: 'cheerio',
    description: 'Fast server-side HTML parsing and queries.',
    category: 'backend',
    keywords: ['html', 'scrape', 'parse'],
  },
  {
    name: 'nodemailer',
    description: 'Send transactional emails from Node.js.',
    category: 'backend',
    keywords: ['email', 'smtp', 'node'],
  },
  {
    name: 'stripe',
    description: 'Official Node.js SDK for Stripe billing.',
    category: 'backend',
    keywords: ['payments', 'billing', 'node'],
  },
  {
    name: 'hono',
    description: 'Ultrafast Web Standards router for edge & Node.',
    category: 'backend',
    keywords: ['server', 'api', 'edge', 'router'],
  },
  {
    name: 'fastify',
    description: 'Low-overhead schema-validated Node.js server.',
    category: 'backend',
    keywords: ['server', 'api', 'node', 'http'],
  },
  {
    name: '@prisma/client',
    description: 'Auto-generated type-safe database client.',
    category: 'backend',
    keywords: ['sql', 'orm', 'database', 'postgres'],
  },
  {
    name: 'mongoose',
    description: 'MongoDB object modeling and schemas for Node.',
    category: 'backend',
    keywords: ['mongodb', 'nosql', 'database', 'node'],
  },
  {
    name: 'pg',
    description: 'Non-blocking PostgreSQL client for Node.js.',
    category: 'backend',
    keywords: ['postgres', 'sql', 'database', 'node'],
  },
  {
    name: 'ioredis',
    description: 'Full-featured Redis client for Node.js.',
    category: 'backend',
    keywords: ['redis', 'cache', 'pubsub', 'node'],
  },
  {
    name: 'sharp',
    description: 'High-speed Node.js image resizing & conversion.',
    category: 'backend',
    keywords: ['image', 'resize', 'webp', 'node'],
  },
  {
    name: 'compression',
    description: 'Gzip/Brotli response compression for Express.',
    category: 'backend',
    keywords: ['express', 'gzip', 'middleware'],
  },
  {
    name: 'morgan',
    description: 'HTTP request logger middleware for Node.js.',
    category: 'backend',
    keywords: ['logging', 'express', 'middleware'],
  },
  {
    name: 'vitest',
    description: 'Blazing-fast Vite-native unit test runner.',
    category: 'backend',
    keywords: ['test', 'unit', 'vite'],
  },
];

export function filterCuratedCatalog(
  query: string,
  category: NpmCatalogCategoryId,
): NpmCatalogEntry[] {
  const q = query.trim().toLowerCase();
  const base =
    category === 'all'
      ? NPM_CURATED_CATALOG
      : NPM_CURATED_CATALOG.filter((entry) => entry.category === category);

  if (!q) {
    if (category === 'all') {
      return [...base].sort((a, b) => Number(Boolean(b.featured)) - Number(Boolean(a.featured)));
    }
    return base;
  }

  const terms = q.split(/\s+/).filter(Boolean);
  const scored: Array<{ entry: NpmCatalogEntry; score: number }> = [];

  for (const entry of base) {
    const nameLower = entry.name.toLowerCase();
    const descLower = entry.description.toLowerCase();
    const kwLower = (entry.keywords || []).join(' ').toLowerCase();
    const haystack = `${nameLower} ${descLower} ${kwLower}`;

    if (!terms.every((term) => haystack.includes(term))) {
      continue;
    }

    let score = 0;
    if (nameLower === q) score += 100;
    else if (nameLower.startsWith(q)) score += 60;
    else if (nameLower.includes(q)) score += 35;
    if ((entry.keywords || []).some((kw) => kw === q)) score += 25;
    if (entry.featured) score += 10;
    scored.push({ entry, score });
  }

  return scored.sort((a, b) => b.score - a.score).map((item) => item.entry);
}
