import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  Grid3x3,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
} from 'lucide-react';
import { WorkspaceFile } from '../types';

interface GlbViewportCardProps {
  file: WorkspaceFile;
}

interface ModelStats {
  meshes: number;
  triangles: number;
  animations: number;
  width: number;
  height: number;
  depth: number;
}

function buildViewerSrcDoc(): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body, #stage { width: 100%; height: 100%; overflow: hidden; background: #0d0e11; font-family: system-ui, -apple-system, sans-serif; color: #e4e4e7; }
    #stage canvas { display: block; width: 100%; height: 100%; outline: none; cursor: grab; }
    #stage canvas:active { cursor: grabbing; }
    #status {
      position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center;
      gap: 6px; pointer-events: none; background: radial-gradient(circle at 50% 42%, rgba(39, 39, 42, 0.35), rgba(13, 14, 17, 0.94));
      transition: opacity 200ms ease; font-size: 12px; color: #a1a1aa; text-align: center; padding: 20px;
    }
    #status.hidden { opacity: 0; }
    #status strong { color: #f4f4f5; font-weight: 500; font-size: 13px; letter-spacing: -0.01em; }
  </style>
  <script type="importmap">
    {
      "imports": {
        "three": "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js",
        "three/addons/": "https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/"
      }
    }
  </script>
</head>
<body>
  <div id="stage"></div>
  <div id="status"><strong>Preparing viewport</strong><span>Loading WebGL renderer...</span></div>
  <script type="module">
    import * as THREE from 'three';
    import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
    import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
    import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
    import { STLLoader } from 'three/addons/loaders/STLLoader.js';
    import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

    const stage = document.getElementById('stage');
    const statusEl = document.getElementById('status');

    function setStatus(title, subtitle, visible = true) {
      statusEl.innerHTML = '<strong>' + title + '</strong><span>' + subtitle + '</span>';
      statusEl.classList.toggle('hidden', !visible);
    }

    const isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas');
        const gl = probe.getContext('webgl2') || probe.getContext('webgl');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param) || '');
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
        alpha: false,
      });
    } catch (err) {
      setStatus('WebGL Unavailable', 'Enable hardware acceleration to inspect 3D geometry.', true);
      throw err;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(stage.clientWidth || 640, stage.clientHeight || 360);
    stage.appendChild(renderer.domElement);

    renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      setStatus('WebGL Context Paused', 'Graphics driver reset the 3D viewport.', true);
    });
    renderer.domElement.addEventListener('webglcontextrestored', () => {
      setStatus('', '', false);
      requestRender();
    });

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0d0e11');
    scene.fog = new THREE.FogExp2('#0d0e11', 0.048);

    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(38, (stage.clientWidth || 640) / (stage.clientHeight || 360), 0.05, 500);
    camera.position.set(3.4, 2.2, 4.4);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.autoRotate = true;
    controls.autoRotateSpeed = 1.25;
    controls.minDistance = 0.2;
    controls.maxDistance = 120;

    // Notify parent when user interacts so subtle hint can fade out
    const notifyInteract = () => {
      window.parent.postMessage({ type: 'user-interacted' }, '*');
    };
    renderer.domElement.addEventListener('pointerdown', notifyInteract, { once: true });
    renderer.domElement.addEventListener('wheel', notifyInteract, { once: true, passive: true });

    // Neutral 3-Point Studio Lighting Rig
    const hemiLight = new THREE.HemisphereLight('#f4f4f5', '#18181b', 0.88);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight('#fffaf0', 1.75);
    keyLight.position.set(5, 8, 6);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#d4d4d8', 0.72);
    rimLight.position.set(-5, 3.5, -5);
    scene.add(rimLight);

    // Subtle matte ground shadow receiver + neutral hairline studio grid
    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(24, 24),
      new THREE.ShadowMaterial({ opacity: 0.36 }),
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = -0.003;
    shadowPlane.receiveShadow = !isSoftwareGl;
    scene.add(shadowPlane);

    const studioGrid = new THREE.GridHelper(18, 24, '#2a2c33', '#191b20');
    studioGrid.position.y = -0.002;
    scene.add(studioGrid);

    const modelGroup = new THREE.Group();
    scene.add(modelGroup);

    let mixer = null;
    let clipActions = [];
    let isWireframe = false;
    let animationsPlaying = true;
    let baseRadius = 2.4;

    const clock = new THREE.Clock();
    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;

    function afterDraw(cb) {
      const gl = renderer.getContext();
      if (!gl || typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function needsContinuousLoop() {
      return !isSoftwareGl && (controls.autoRotate || (mixer && animationsPlaying));
    }

    function requestRender() {
      if (needsContinuousLoop()) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        renderDirty = false;
        const dt = Math.min(clock.getDelta(), 0.05);
        if (mixer && animationsPlaying) mixer.update(dt);
        controls.update();
        renderer.render(scene, camera);
        const done = () => {
          renderBusy = false;
          if (renderDirty) requestRender();
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    }

    function tick() {
      const dt = Math.min(clock.getDelta(), 0.05);
      if (mixer && animationsPlaying) mixer.update(dt);
      controls.update();
      renderer.render(scene, camera);
      if (needsContinuousLoop()) {
        frameId = requestAnimationFrame(tick);
      } else {
        frameId = 0;
      }
    }

    function updateLoopMode() {
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      frameId = 0;
      clock.getDelta();
      if (needsContinuousLoop()) {
        tick();
      } else {
        requestRender();
      }
    }

    controls.addEventListener('change', () => requestRender());
    window.addEventListener('resize', () => {
      const w = stage.clientWidth || 640;
      const h = stage.clientHeight || 360;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    });

    function clearModel() {
      if (mixer) {
        mixer.stopAllAction();
        mixer = null;
      }
      clipActions = [];
      modelGroup.traverse((child) => {
        if (child.isMesh) {
          child.geometry?.dispose?.();
          const mats = Array.isArray(child.material) ? child.material : [child.material];
          mats.forEach((m) => m?.dispose?.());
        }
      });
      while (modelGroup.children.length > 0) {
        modelGroup.remove(modelGroup.children[0]);
      }
    }

    function fitCameraToModel() {
      const box = new THREE.Box3().setFromObject(modelGroup);
      if (box.isEmpty()) return { width: 0, height: 0, depth: 0 };
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);

      // Recenter horizontally and place flush on studio grid y = 0
      modelGroup.position.x -= center.x;
      modelGroup.position.z -= center.z;
      modelGroup.position.y -= box.min.y;

      const maxDim = Math.max(size.x, size.y, size.z, 0.01);
      const scaleFactor = 2.6 / maxDim;
      modelGroup.scale.multiplyScalar(scaleFactor);
      modelGroup.position.multiplyScalar(scaleFactor);

      const scaledBox = new THREE.Box3().setFromObject(modelGroup);
      const scaledCenter = new THREE.Vector3();
      scaledBox.getCenter(scaledCenter);
      const sphere = new THREE.Sphere();
      scaledBox.getBoundingSphere(sphere);
      baseRadius = Math.max(sphere.radius, 1.0);

      controls.target.copy(scaledCenter);
      camera.position.set(
        scaledCenter.x + baseRadius * 1.9,
        scaledCenter.y + baseRadius * 1.05,
        scaledCenter.z + baseRadius * 2.1,
      );
      controls.update();
      return {
        width: Number(size.x.toFixed(2)),
        height: Number(size.y.toFixed(2)),
        depth: Number(size.z.toFixed(2)),
      };
    }

    function applyWireframeState() {
      modelGroup.traverse((child) => {
        if (child.isMesh && child.material) {
          const mats = Array.isArray(child.material) ? child.material : [child.material];
          mats.forEach((m) => {
            if ('wireframe' in m) {
              m.wireframe = isWireframe;
              m.needsUpdate = true;
            }
          });
        }
      });
    }

    function computeGeometryStats(root, animCount) {
      let meshes = 0;
      let triangles = 0;
      root.traverse((child) => {
        if (child.isMesh && child.geometry) {
          meshes++;
          const geom = child.geometry;
          if (geom.index) {
            triangles += Math.floor(geom.index.count / 3);
          } else if (geom.attributes?.position) {
            triangles += Math.floor(geom.attributes.position.count / 3);
          }
          child.castShadow = !isSoftwareGl;
          child.receiveShadow = !isSoftwareGl;
        }
      });
      return { meshes, triangles, animations: animCount };
    }

    function finishModelMount(object3d, animations = []) {
      modelGroup.add(object3d);
      const dims = fitCameraToModel();
      applyWireframeState();
      const stats = computeGeometryStats(modelGroup, animations.length);
      if (animations.length > 0) {
        mixer = new THREE.AnimationMixer(object3d);
        clipActions = animations.map((clip) => {
          const act = mixer.clipAction(clip);
          if (animationsPlaying) act.play();
          return act;
        });
      }
      setStatus('', '', false);
      window.parent.postMessage({ type: 'model-stats', stats: { ...stats, ...dims } }, '*');
      updateLoopMode();
      requestRender();
    }

    window.addEventListener('message', async (ev) => {
      const msg = ev.data;
      if (!msg || typeof msg !== 'object') return;

      if (msg.type === 'load-model') {
        clearModel();
        modelGroup.position.set(0, 0, 0);
        modelGroup.scale.set(1, 1, 1);
        setStatus('Loading 3D Asset', msg.fileName || 'Parsing geometry...', true);

        const ext = String(msg.ext || 'glb').toLowerCase();
        try {
          if (ext === 'obj') {
            const loader = new OBJLoader();
            const text = typeof msg.text === 'string'
              ? msg.text
              : new TextDecoder().decode(new Uint8Array(msg.buffer));
            const obj = loader.parse(text);
            obj.traverse((c) => {
              if (c.isMesh && !c.material) {
                c.material = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.45, metalness: 0.25 });
              }
            });
            finishModelMount(obj, []);
          } else if (ext === 'stl') {
            const loader = new STLLoader();
            const geom = loader.parse(msg.buffer);
            geom.computeVertexNormals();
            const mesh = new THREE.Mesh(
              geom,
              new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.35, metalness: 0.65 }),
            );
            finishModelMount(mesh, []);
          } else {
            const loader = new GLTFLoader();
            const payload = ext === 'gltf' && typeof msg.text === 'string' ? msg.text : msg.buffer;
            loader.parse(
              payload,
              '',
              (gltf) => finishModelMount(gltf.scene || new THREE.Group(), gltf.animations || []),
              (err) => {
                setStatus('Unable to Parse Model', err?.message || 'Unsupported GLTF/GLB buffer.', true);
              },
            );
          }
        } catch (err) {
          setStatus('Unable to Parse Model', err?.message || 'Error reading 3D geometry.', true);
        }
      } else if (msg.type === 'set-auto-rotate') {
        controls.autoRotate = Boolean(msg.enabled) && !isSoftwareGl;
        updateLoopMode();
      } else if (msg.type === 'set-wireframe') {
        isWireframe = Boolean(msg.enabled);
        applyWireframeState();
        requestRender();
      } else if (msg.type === 'set-animations') {
        animationsPlaying = Boolean(msg.enabled);
        clipActions.forEach((act) => {
          act.paused = !animationsPlaying;
          if (animationsPlaying && !act.isRunning()) act.play();
        });
        updateLoopMode();
      } else if (msg.type === 'set-grid') {
        studioGrid.visible = Boolean(msg.enabled);
        requestRender();
      } else if (msg.type === 'reset-camera') {
        modelGroup.position.set(0, 0, 0);
        modelGroup.scale.set(1, 1, 1);
        fitCameraToModel();
        requestRender();
      }
    });

    window.parent.postMessage({ type: 'viewer-ready' }, '*');
  </script>
</body>
</html>`;
}

function decodeDataUrlToArrayBuffer(dataUrl: string): ArrayBuffer | null {
  try {
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx === -1) return null;
    const header = dataUrl.slice(0, commaIdx);
    const body = dataUrl.slice(commaIdx + 1);
    if (header.includes(';base64')) {
      const binaryStr = window.atob(body);
      const bytes = new Uint8Array(binaryStr.length);
      for (let i = 0; i < binaryStr.length; i++) {
        bytes[i] = binaryStr.charCodeAt(i);
      }
      return bytes.buffer;
    }
    const decoded = decodeURIComponent(body);
    return new TextEncoder().encode(decoded).buffer;
  } catch {
    return null;
  }
}

export const GlbViewportCard: React.FC<GlbViewportCardProps> = ({ file }) => {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [viewerReady, setViewerReady] = useState(false);
  const [stats, setStats] = useState<ModelStats | null>(null);
  const [autoRotate, setAutoRotate] = useState(true);
  const [wireframe, setWireframe] = useState(false);
  const [showGrid, setShowGrid] = useState(true);
  const [playAnimations, setPlayAnimations] = useState(true);
  const [hasInteracted, setHasInteracted] = useState(false);

  const ext = useMemo(() => {
    const m = file.path.toLowerCase().match(/\.([a-z0-9]+)$/);
    return m ? m[1] : 'glb';
  }, [file.path]);

  const srcDoc = useMemo(() => buildViewerSrcDoc(), []);

  useEffect(() => {
    const onMessage = (ev: MessageEvent) => {
      if (iframeRef.current?.contentWindow !== ev.source) return;
      const data = ev.data as { type?: string; stats?: ModelStats } | null;
      if (!data) return;
      if (data.type === 'viewer-ready') {
        setViewerReady(true);
      } else if (data.type === 'model-stats' && data.stats) {
        setStats(data.stats);
      } else if (data.type === 'user-interacted') {
        setHasInteracted(true);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  useEffect(() => {
    if (!viewerReady) return;
    const win = iframeRef.current?.contentWindow;
    if (!win) return;

    setStats(null);
    if (ext === 'gltf' && file.content && !file.dataUrl) {
      win.postMessage(
        { type: 'load-model', ext, fileName: file.path.split('/').pop(), text: file.content },
        '*',
      );
      return;
    }
    if (ext === 'obj' && file.content && !file.dataUrl) {
      win.postMessage(
        { type: 'load-model', ext, fileName: file.path.split('/').pop(), text: file.content },
        '*',
      );
      return;
    }
    if (file.dataUrl) {
      const buf = decodeDataUrlToArrayBuffer(file.dataUrl);
      if (buf) {
        if (ext === 'gltf') {
          const text = new TextDecoder().decode(new Uint8Array(buf));
          win.postMessage(
            { type: 'load-model', ext, fileName: file.path.split('/').pop(), text },
            '*',
          );
        } else {
          win.postMessage(
            { type: 'load-model', ext, fileName: file.path.split('/').pop(), buffer: buf },
            '*',
            [buf],
          );
        }
      }
    }
  }, [viewerReady, file.path, file.dataUrl, file.content, ext]);

  const sendControl = (msg: Record<string, unknown>) => {
    iframeRef.current?.contentWindow?.postMessage(msg, '*');
  };

  if (!file.dataUrl && !file.content) {
    return (
      <div className="p-10 flex flex-col items-center gap-2.5 text-center bg-zinc-50 dark:bg-[#0d0e11]">
        <div className="w-10 h-10 rounded-lg border border-zinc-200 dark:border-white/[0.1] bg-white dark:bg-white/[0.04] flex items-center justify-center text-zinc-500 dark:text-zinc-400">
          <Box className="w-4 h-4" />
        </div>
        <div className="text-[13px] font-medium text-zinc-900 dark:text-zinc-100">
          3D Model Payload Missing
        </div>
        <div className="text-xs text-zinc-500 dark:text-zinc-400 max-w-xs">
          Re-upload this 3D file to restore its geometry in the viewport.
        </div>
      </div>
    );
  }

  return (
    <div className="w-full text-left">
      <div className="relative h-[340px] sm:h-[400px] w-full bg-[#0d0e11]">
        <iframe
          ref={iframeRef}
          title={`3D Inspector — ${file.path}`}
          srcDoc={srcDoc}
          sandbox="allow-scripts"
          className="w-full h-full border-0 block"
        />

        {/* Quiet top-left format readout (unboxed) */}
        <div className="pointer-events-none absolute top-3.5 left-4 flex items-center gap-2 text-[11px] font-mono text-zinc-400/85">
          <span className="text-zinc-200/90 font-medium">{ext.toUpperCase()}</span>
          {stats && (
            <>
              <span className="text-zinc-600" aria-hidden="true">·</span>
              <span className="tabular-nums">
                {stats.meshes} {stats.meshes === 1 ? 'mesh' : 'meshes'}
              </span>
              <span className="text-zinc-600" aria-hidden="true">·</span>
              <span className="tabular-nums">
                {stats.triangles >= 1000
                  ? `${(stats.triangles / 1000).toFixed(1)}k tris`
                  : `${stats.triangles} tris`}
              </span>
              {stats.animations > 0 && (
                <>
                  <span className="text-zinc-600" aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    {stats.animations} {stats.animations === 1 ? 'anim' : 'anims'}
                  </span>
                </>
              )}
            </>
          )}
        </div>

        {/* Subtle interaction hint that fades away after user drags/zooms */}
        <div
          className={`pointer-events-none hidden sm:block absolute top-3.5 right-4 text-[11px] text-zinc-400/70 transition-opacity duration-200 ${
            hasInteracted ? 'opacity-0' : 'opacity-100'
          }`}
        >
          Drag to orbit · Scroll to zoom
        </div>
      </div>

      {/* Dedicated slim monochrome control strip below viewport — never obscures the 3D model */}
      <div className="px-3.5 py-2 border-t border-zinc-200 dark:border-white/[0.08] bg-zinc-50/80 dark:bg-[#09090b] flex items-center justify-between gap-2 overflow-x-auto">
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => {
              const next = !autoRotate;
              setAutoRotate(next);
              sendControl({ type: 'set-auto-rotate', enabled: next });
            }}
            aria-pressed={autoRotate}
            className={`h-7 px-2.5 rounded-md text-[11.5px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              autoRotate
                ? 'bg-zinc-900 text-white dark:bg-white/[0.12] dark:text-white'
                : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-200/60 dark:hover:bg-white/[0.05]'
            }`}
            title="Toggle auto-orbit"
          >
            <RotateCw className="w-3 h-3" strokeWidth={1.75} />
            <span>Orbit</span>
          </button>

          {stats && stats.animations > 0 && (
            <button
              type="button"
              onClick={() => {
                const next = !playAnimations;
                setPlayAnimations(next);
                sendControl({ type: 'set-animations', enabled: next });
              }}
              aria-pressed={playAnimations}
              className={`h-7 px-2.5 rounded-md text-[11.5px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                playAnimations
                  ? 'bg-zinc-900 text-white dark:bg-white/[0.12] dark:text-white'
                  : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-200/60 dark:hover:bg-white/[0.05]'
              }`}
              title="Play or pause animations"
            >
              {playAnimations ? (
                <Pause className="w-3 h-3" strokeWidth={1.75} />
              ) : (
                <Play className="w-3 h-3" strokeWidth={1.75} />
              )}
              <span>{playAnimations ? 'Pause' : 'Play'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              const next = !wireframe;
              setWireframe(next);
              sendControl({ type: 'set-wireframe', enabled: next });
            }}
            aria-pressed={wireframe}
            className={`h-7 px-2.5 rounded-md text-[11.5px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              wireframe
                ? 'bg-zinc-900 text-white dark:bg-white/[0.12] dark:text-white'
                : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-200/60 dark:hover:bg-white/[0.05]'
            }`}
            title="Toggle wireframe"
          >
            <Box className="w-3 h-3" strokeWidth={1.75} />
            <span>Wireframe</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const next = !showGrid;
              setShowGrid(next);
              sendControl({ type: 'set-grid', enabled: next });
            }}
            aria-pressed={showGrid}
            className={`h-7 px-2.5 rounded-md text-[11.5px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              showGrid
                ? 'bg-zinc-900 text-white dark:bg-white/[0.12] dark:text-white'
                : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-200/60 dark:hover:bg-white/[0.05]'
            }`}
            title="Toggle floor grid"
          >
            <Grid3x3 className="w-3 h-3" strokeWidth={1.75} />
            <span>Grid</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => sendControl({ type: 'reset-camera' })}
          className="h-7 px-2.5 rounded-md text-[11.5px] font-medium text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-200/60 dark:hover:bg-white/[0.05] inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          title="Reset camera framing"
        >
          <RotateCcw className="w-3 h-3" strokeWidth={1.75} />
          <span>Reset view</span>
        </button>
      </div>
    </div>
  );
};
