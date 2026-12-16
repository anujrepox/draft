import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Box,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  FilePlus,
  Film,
  FolderPlus,
  Maximize2,
  Minimize2,
  Minus,
  Move,
  Music,
  Plus,
  Scan,
  Search,
  X,
} from 'lucide-react';
import { WorkspaceFile } from '../types';
import { FolderSolidIcon, LanguageFileIcon, TreeMapSolidIcon } from './ProviderLogos';

export interface TreeMapDragItem {
  type: 'file' | 'dir';
  path: string;
  name: string;
}

export interface TreeMapDropTarget {
  type: 'root' | 'dir' | 'file';
  path: string;
  name: string;
}

interface WorkspaceTreeMapModalProps {
  isOpen: boolean;
  onClose: () => void;
  projectTitle: string;
  files: WorkspaceFile[];
  customFolders: string[];
  activeFilePath: string | null;
  unsavedPaths: string[];
  isReadOnly: boolean;
  isBlackSurface?: boolean;
  onOpenFile: (path: string) => void;
  onCreateFile: (rawPath: string) => string | null;
  onCreateFolder: (rawFolderPath: string) => string | null;
  onMoveNode: (
    source: { type: 'file' | 'dir'; path: string },
    targetDir: string,
    autoUpdateLinks: boolean,
  ) => boolean;
  onSwapNodes: (
    source: { type: 'file' | 'dir'; path: string },
    target: { type: 'file' | 'dir'; path: string },
    autoUpdateLinks: boolean,
  ) => boolean;
}

interface RawTreeNode {
  id: string;
  name: string;
  path: string;
  type: 'root' | 'dir' | 'file';
  depth: number;
  parentPath: string;
  file?: WorkspaceFile;
  children: RawTreeNode[];
  totalDescendants: number;
}

interface PositionedTreeNode {
  id: string;
  name: string;
  path: string;
  type: 'root' | 'dir' | 'file';
  depth: number;
  parentPath: string;
  file?: WorkspaceFile;
  x: number;
  y: number;
  width: number;
  height: number;
  hasChildren: boolean;
  childCount: number;
  totalDescendants: number;
  isCollapsed: boolean;
}

interface TreeEdge {
  id: string;
  fromId: string;
  toId: string;
  fromPath: string;
  toPath: string;
  d: string;
}

const NODE_HEIGHT = 36;
const ROW_STEP = 44;
const COL_GAP = 56;
const CANVAS_PAD_X = 48;
const CANVAS_PAD_Y = 40;

const IMG_EXT = /\.(png|jpe?g|webp|gif|svg|ico|avif|bmp)$/i;
const VIDEO_EXT = /\.(mp4|webm|mov|m4v|ogv)$/i;
const AUDIO_EXT = /\.(mp3|wav|ogg|m4a|aac|flac|opus)$/i;
const MODEL_EXT = /\.(glb|gltf|obj|stl|fbx|dae|usdz|bin)$/i;

function getParentDir(path: string): string {
  const idx = path.lastIndexOf('/');
  return idx === -1 ? '' : path.slice(0, idx);
}

function estimateNodeWidth(
  name: string,
  type: 'root' | 'dir' | 'file',
  childCount: number,
): number {
  const charW = 7.5;
  const baseChrome =
    type === 'root'
      ? 68
      : type === 'dir'
        ? 84 + (childCount >= 10 ? 14 : 6)
        : 54;
  const raw = Math.ceil(name.length * charW + baseChrome);
  return Math.max(132, Math.min(360, raw));
}

function renderNodeIcon(
  type: 'root' | 'dir' | 'file',
  path: string,
  isCollapsed: boolean,
  file?: WorkspaceFile,
) {
  if (type === 'root') {
    return <TreeMapSolidIcon className="w-3.5 h-3.5 text-zinc-700 dark:text-zinc-200 shrink-0" />;
  }
  if (type === 'dir') {
    return <FolderSolidIcon open={!isCollapsed} className="w-4 h-4 shrink-0" />;
  }
  if (
    file?.isBinary &&
    file.dataUrl &&
    (file.mimeType?.startsWith('image/') || IMG_EXT.test(path))
  ) {
    return (
      <img
        src={file.dataUrl}
        alt=""
        className="w-4 h-4 rounded-xs object-cover border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 shrink-0"
      />
    );
  }
  if (MODEL_EXT.test(path)) {
    return <Box className="w-4 h-4 text-indigo-500 dark:text-indigo-400 shrink-0" />;
  }
  if (AUDIO_EXT.test(path)) {
    return <Music className="w-4 h-4 text-sky-500 dark:text-sky-400 shrink-0" />;
  }
  if (VIDEO_EXT.test(path)) {
    return <Film className="w-4 h-4 text-violet-500 dark:text-violet-400 shrink-0" />;
  }
  return <LanguageFileIcon language={path} className="w-4 h-4 shrink-0" />;
}

function buildBranchTree(
  files: WorkspaceFile[],
  customFolders: string[],
  projectTitle: string,
): RawTreeNode {
  const root: RawTreeNode = {
    id: '__root__',
    name: projectTitle.trim() || 'Workspace Root',
    path: '',
    type: 'root',
    depth: 0,
    parentPath: '',
    children: [],
    totalDescendants: 0,
  };

  const ensureDir = (
    list: RawTreeNode[],
    name: string,
    fullPath: string,
    depth: number,
    parentPath: string,
  ): RawTreeNode => {
    let existing = list.find((n) => n.type === 'dir' && n.name === name);
    if (!existing) {
      existing = {
        id: `dir:${fullPath}`,
        name,
        path: fullPath,
        type: 'dir',
        depth,
        parentPath,
        children: [],
        totalDescendants: 0,
      };
      list.push(existing);
    }
    return existing;
  };

  for (const folderPath of customFolders) {
    const parts = folderPath.split('/').filter(Boolean);
    if (parts.length === 0) continue;
    let currentList = root.children;
    let accum = '';
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      const parentPath = accum;
      accum = accum ? `${accum}/${part}` : part;
      const dirNode = ensureDir(currentList, part, accum, i + 1, parentPath);
      currentList = dirNode.children;
    }
  }

  for (const file of files) {
    const parts = file.path.split('/').filter(Boolean);
    if (parts.length === 0) continue;
    let currentList = root.children;
    let accum = '';
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      const parentPath = accum;
      accum = accum ? `${accum}/${part}` : part;
      const isLeaf = i === parts.length - 1;
      if (isLeaf) {
        currentList.push({
          id: `file:${file.path}`,
          name: part,
          path: file.path,
          type: 'file',
          depth: i + 1,
          parentPath,
          file,
          children: [],
          totalDescendants: 0,
        });
      } else {
        const dirNode = ensureDir(currentList, part, accum, i + 1, parentPath);
        currentList = dirNode.children;
      }
    }
  }

  const sortAndCount = (node: RawTreeNode): number => {
    node.children.sort((a, b) => {
      if (a.type !== b.type) return a.type === 'dir' ? -1 : 1;
      return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
    });
    let count = 0;
    for (const child of node.children) {
      count += 1 + sortAndCount(child);
    }
    node.totalDescendants = count;
    return count;
  };

  sortAndCount(root);
  return root;
}

function filterRawTree(node: RawTreeNode, query: string): RawTreeNode {
  if (!query) return node;
  const selfMatches =
    node.type !== 'root' &&
    (node.name.toLowerCase().includes(query) || node.path.toLowerCase().includes(query));

  if (node.type === 'file') {
    return node;
  }

  const filteredChildren: RawTreeNode[] = [];
  for (const child of node.children) {
    if (child.type === 'file') {
      if (
        selfMatches ||
        child.name.toLowerCase().includes(query) ||
        child.path.toLowerCase().includes(query)
      ) {
        filteredChildren.push(child);
      }
    } else {
      const childSelfMatches =
        child.name.toLowerCase().includes(query) || child.path.toLowerCase().includes(query);
      if (childSelfMatches || selfMatches) {
        filteredChildren.push(child);
      } else {
        const sub = filterRawTree(child, query);
        if (sub.children.length > 0) {
          filteredChildren.push(sub);
        }
      }
    }
  }

  let total = 0;
  for (const c of filteredChildren) {
    total += 1 + c.totalDescendants;
  }

  return {
    ...node,
    children: filteredChildren,
    totalDescendants: total,
  };
}

function collectAllDirPaths(node: RawTreeNode, acc: string[] = []): string[] {
  for (const child of node.children) {
    if (child.type === 'dir') {
      acc.push(child.path);
      collectAllDirPaths(child, acc);
    }
  }
  return acc;
}

export const WorkspaceTreeMapModal: React.FC<WorkspaceTreeMapModalProps> = ({
  isOpen,
  onClose,
  projectTitle,
  files,
  customFolders,
  activeFilePath,
  unsavedPaths,
  isReadOnly,
  isBlackSurface = false,
  onOpenFile,
  onCreateFile,
  onCreateFolder,
  onMoveNode,
  onSwapNodes,
}) => {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const createInputRef = useRef<HTMLInputElement | null>(null);

  const [isExpanded, setIsExpanded] = useState(false);
  const [viewMode, setViewMode] = useState<'branch' | 'horizontal'>('branch');
  const [interactionMode, setInteractionMode] = useState<'move' | 'swap'>('move');
  const [autoUpdateLinks, setAutoUpdateLinks] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [collapsedDirs, setCollapsedDirs] = useState<Record<string, boolean>>({});
  const [selectedPath, setSelectedPath] = useState<string | null>(activeFilePath);
  const [creatingEntry, setCreatingEntry] = useState<{
    kind: 'file' | 'folder';
    parentDir: string;
  } | null>(null);
  const [creatingName, setCreatingName] = useState('');

  const [camera, setCamera] = useState<{ zoom: number; x: number; y: number }>({
    zoom: 1,
    x: 24,
    y: 20,
  });
  const zoom = camera.zoom;
  const pan = { x: camera.x, y: camera.y };
  const cameraRef = useRef(camera);
  const targetCameraRef = useRef(camera);
  const rafIdRef = useRef<number | null>(null);
  const lastFrameTimeRef = useRef<number>(0);

  const [viewportSize, setViewportSize] = useState({ width: 1000, height: 640 });
  const [isPanning, setIsPanning] = useState(false);
  const panStartRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);

  const [dragState, setDragState] = useState<{
    item: TreeMapDragItem;
    startX: number;
    startY: number;
    clientX: number;
    clientY: number;
    active: boolean;
  } | null>(null);
  const [hoverTarget, setHoverTarget] = useState<TreeMapDropTarget | null>(null);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const rootTree = useMemo(
    () => buildBranchTree(files, customFolders, projectTitle),
    [files, customFolders, projectTitle],
  );

  const displayTree = useMemo(
    () => (normalizedQuery ? filterRawTree(rootTree, normalizedQuery) : rootTree),
    [rootTree, normalizedQuery],
  );

  const allDirPaths = useMemo(() => collectAllDirPaths(rootTree), [rootTree]);
  const allDirsCollapsed =
    allDirPaths.length > 0 && allDirPaths.every((p) => Boolean(collapsedDirs[p]));

  const unsavedSet = useMemo(() => new Set(unsavedPaths), [unsavedPaths]);

  const layout = useMemo(() => {
    if (viewMode === 'horizontal') {
      const H_COL_GAP = 18;
      const H_LEVEL_GAP = 52;

      type HMeta = {
        ownW: number;
        isCollapsed: boolean;
        visibleChildren: RawTreeNode[];
        childrenTotalW: number;
        subW: number;
        subH: number;
      };

      const hMeta = new Map<string, HMeta>();

      const measureHorizontal = (node: RawTreeNode): HMeta => {
        const isCollapsed =
          !normalizedQuery && node.type === 'dir' && Boolean(collapsedDirs[node.path]);
        const ownW = estimateNodeWidth(node.name, node.type, node.children.length);
        const visibleChildren = isCollapsed ? [] : node.children;

        let subW = ownW;
        let subH = NODE_HEIGHT;
        let childrenTotalW = 0;

        if (visibleChildren.length > 0) {
          const childMetas = visibleChildren.map((c) => measureHorizontal(c));
          childrenTotalW =
            childMetas.reduce((sum, cm) => sum + cm.subW, 0) +
            H_COL_GAP * (childMetas.length - 1);
          const maxChildH = Math.max(...childMetas.map((cm) => cm.subH));
          subW = Math.max(ownW, childrenTotalW);
          subH = NODE_HEIGHT + H_LEVEL_GAP + maxChildH;
        }

        const meta: HMeta = {
          ownW,
          isCollapsed,
          visibleChildren,
          childrenTotalW,
          subW,
          subH,
        };
        hMeta.set(node.id, meta);
        return meta;
      };

      const rootMeta = measureHorizontal(displayTree);
      const nodes: PositionedTreeNode[] = [];
      const edges: TreeEdge[] = [];

      const placeHorizontal = (
        node: RawTreeNode,
        leftX: number,
        topY: number,
      ): PositionedTreeNode => {
        const meta = hMeta.get(node.id)!;
        const nodeX = leftX + (meta.subW - meta.ownW) / 2;
        const nodeY = topY;

        const positioned: PositionedTreeNode = {
          id: node.id,
          name: node.name,
          path: node.path,
          type: node.type,
          depth: node.depth,
          parentPath: node.parentPath,
          file: node.file,
          x: nodeX,
          y: nodeY,
          width: meta.ownW,
          height: NODE_HEIGHT,
          hasChildren: node.children.length > 0,
          childCount: node.children.length,
          totalDescendants: node.totalDescendants,
          isCollapsed: meta.isCollapsed,
        };
        nodes.push(positioned);

        if (meta.visibleChildren.length > 0) {
          const px = positioned.x + positioned.width / 2;
          const py = positioned.y + positioned.height;
          const childTopY = topY + NODE_HEIGHT + H_LEVEL_GAP;
          let cursorX = leftX + (meta.subW - meta.childrenTotalW) / 2;

          for (const child of meta.visibleChildren) {
            const childMeta = hMeta.get(child.id)!;
            const childPos = placeHorizontal(child, cursorX, childTopY);
            const cx = childPos.x + childPos.width / 2;
            const cy = childPos.y - 1;
            const midY = py + (cy - py) * 0.5;
            const d =
              Math.abs(cx - px) < 0.5
                ? `M ${px} ${py} L ${cx} ${cy}`
                : `M ${px} ${py} L ${px} ${midY} L ${cx} ${midY} L ${cx} ${cy}`;

            edges.push({
              id: `${node.id}->${child.id}`,
              fromId: node.id,
              toId: child.id,
              fromPath: node.path,
              toPath: child.path,
              d,
            });
            cursorX += childMeta.subW + H_COL_GAP;
          }
        }

        return positioned;
      };

      placeHorizontal(displayTree, CANVAS_PAD_X, CANVAS_PAD_Y);

      let maxX = 0;
      let maxY = 0;
      for (const n of nodes) {
        if (n.x + n.width > maxX) maxX = n.x + n.width;
        if (n.y + n.height > maxY) maxY = n.y + n.height;
      }

      return {
        nodes,
        edges,
        width: Math.max(220, rootMeta.subW + CANVAS_PAD_X * 2, maxX + CANVAS_PAD_X),
        height: Math.max(120, rootMeta.subH + CANVAS_PAD_Y * 2, maxY + CANVAS_PAD_Y),
      };
    }

    const colWidths: number[] = [];
    const visibleMap = new Map<string, { width: number; span: number; isCollapsed: boolean }>();

    const measure = (node: RawTreeNode): number => {
      // Auto-expand directories while searching so every match is immediately visible
      const isCollapsed =
        !normalizedQuery && node.type === 'dir' && Boolean(collapsedDirs[node.path]);
      const w = estimateNodeWidth(node.name, node.type, node.children.length);
      colWidths[node.depth] = Math.max(colWidths[node.depth] || 148, w);

      const visibleChildren = isCollapsed ? [] : node.children;
      let span = 0;
      if (visibleChildren.length === 0) {
        span = ROW_STEP;
      } else {
        for (const child of visibleChildren) {
          span += measure(child);
        }
      }
      visibleMap.set(node.id, { width: w, span, isCollapsed });
      return span;
    };

    const totalSpan = measure(displayTree);
    const colX: number[] = [];
    let runningX = CANVAS_PAD_X;
    for (let d = 0; d < colWidths.length; d++) {
      colX[d] = runningX;
      runningX += (colWidths[d] || 170) + COL_GAP;
    }

    const nodes: PositionedTreeNode[] = [];
    const placedById = new Map<string, PositionedTreeNode>();
    const edges: TreeEdge[] = [];

    const place = (node: RawTreeNode, topY: number): number => {
      const info = visibleMap.get(node.id)!;
      const visibleChildren = info.isCollapsed ? [] : node.children;
      let centerY = topY + info.span / 2;

      if (visibleChildren.length > 0) {
        let cursorY = topY;
        const childCenters: number[] = [];
        for (const child of visibleChildren) {
          const childInfo = visibleMap.get(child.id)!;
          const cy = place(child, cursorY);
          childCenters.push(cy);
          cursorY += childInfo.span;
        }
        centerY = (childCenters[0] + childCenters[childCenters.length - 1]) / 2;
      }

      const x = colX[node.depth] ?? CANVAS_PAD_X;
      const y = centerY - NODE_HEIGHT / 2;

      const positioned: PositionedTreeNode = {
        id: node.id,
        name: node.name,
        path: node.path,
        type: node.type,
        depth: node.depth,
        parentPath: node.parentPath,
        file: node.file,
        x,
        y,
        width: info.width,
        height: NODE_HEIGHT,
        hasChildren: node.children.length > 0,
        childCount: node.children.length,
        totalDescendants: node.totalDescendants,
        isCollapsed: info.isCollapsed,
      };
      nodes.push(positioned);
      placedById.set(node.id, positioned);

      if (visibleChildren.length > 0) {
        for (const child of visibleChildren) {
          const childPos = placedById.get(child.id);
          if (childPos) {
            const x1 = positioned.x + positioned.width;
            const y1 = positioned.y + positioned.height / 2;
            const x2 = childPos.x;
            const y2 = childPos.y + childPos.height / 2;
            const dx = Math.max(24, (x2 - x1) * 0.52);
            edges.push({
              id: `${node.id}->${child.id}`,
              fromId: node.id,
              toId: child.id,
              fromPath: node.path,
              toPath: child.path,
              d: `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`,
            });
          }
        }
      }

      return centerY;
    };

    place(displayTree, CANVAS_PAD_Y);

    let maxX = 0;
    let maxY = 0;
    for (const n of nodes) {
      if (n.x + n.width > maxX) maxX = n.x + n.width;
      if (n.y + n.height > maxY) maxY = n.y + n.height;
    }

    return {
      nodes,
      edges,
      width: Math.max(220, maxX + CANVAS_PAD_X),
      height: Math.max(120, totalSpan + CANVAS_PAD_Y * 2, maxY + CANVAS_PAD_Y),
    };
  }, [displayTree, collapsedDirs, normalizedQuery, viewMode]);

  const clampPan = useCallback(
    (px: number, py: number, z: number, vw: number, vh: number) => {
      const scaledW = layout.width * z;
      const scaledH = layout.height * z;
      const minX = scaledW <= vw ? (vw - scaledW) / 2 : vw - scaledW - 48;
      const maxX = scaledW <= vw ? (vw - scaledW) / 2 : 48;
      const minY = scaledH <= vh ? Math.max(10, (vh - 24 - scaledH) / 2) : vh - scaledH - 64;
      const maxY = scaledH <= vh ? Math.max(10, (vh - 24 - scaledH) / 2) : 28;
      return {
        x: Math.max(minX, Math.min(maxX, px)),
        y: Math.max(minY, Math.min(maxY, py)),
      };
    },
    [layout.width, layout.height],
  );

  const stopCameraAnimation = useCallback(() => {
    if (rafIdRef.current !== null) {
      window.cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
  }, []);

  const setCameraDirect = useCallback(
    (nextZoom: number, nextX: number, nextY: number) => {
      stopCameraAnimation();
      const next = { zoom: nextZoom, x: nextX, y: nextY };
      cameraRef.current = next;
      targetCameraRef.current = next;
      setCamera(next);
    },
    [stopCameraAnimation],
  );

  const animateCameraTo = useCallback(
    (nextZoom: number, nextX: number, nextY: number) => {
      targetCameraRef.current = { zoom: nextZoom, x: nextX, y: nextY };
      if (rafIdRef.current !== null) return;
      lastFrameTimeRef.current = performance.now();

      const step = (now: number) => {
        const dt = Math.min(0.05, Math.max(0.004, (now - lastFrameTimeRef.current) / 1000));
        lastFrameTimeRef.current = now;

        const curr = cameraRef.current;
        const target = targetCameraRef.current;
        const dz = target.zoom - curr.zoom;
        const dx = target.x - curr.x;
        const dy = target.y - curr.y;

        if (Math.abs(dz) < 0.0005 && Math.abs(dx) < 0.25 && Math.abs(dy) < 0.25) {
          cameraRef.current = target;
          setCamera(target);
          rafIdRef.current = null;
          return;
        }

        const alpha = 1 - Math.exp(-dt * 18);
        const next = {
          zoom: curr.zoom + dz * alpha,
          x: curr.x + dx * alpha,
          y: curr.y + dy * alpha,
        };
        cameraRef.current = next;
        setCamera(next);
        rafIdRef.current = window.requestAnimationFrame(step);
      };

      rafIdRef.current = window.requestAnimationFrame(step);
    },
    [],
  );

  // Fill popup viewport cleanly while keeping nodes sharp and well framed
  const handleFitToScreen = useCallback(
    (animate = true) => {
      const el = viewportRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const padX = 36;
      const padY = 56;
      const scaleX = Math.max(0.18, (rect.width - padX) / layout.width);
      const scaleY = Math.max(0.18, (rect.height - padY) / layout.height);
      const nextZoom = Math.max(0.2, Math.min(1.65, Math.min(scaleX, scaleY)));
      const scaledW = layout.width * nextZoom;
      const scaledH = layout.height * nextZoom;
      const nextX = (rect.width - scaledW) / 2;
      const nextY = Math.max(12, (rect.height - 24 - scaledH) / 2);

      if (animate) {
        animateCameraTo(nextZoom, nextX, nextY);
      } else {
        setCameraDirect(nextZoom, nextX, nextY);
      }
    },
    [layout.width, layout.height, animateCameraTo, setCameraDirect],
  );

  // Reset to crisp 100% scale centered on the selected/active node
  const handleReadableView = useCallback(
    (focusPath?: string | null) => {
      const el = viewportRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const nextZoom = 1;
      const scaledW = layout.width * nextZoom;
      const scaledH = layout.height * nextZoom;

      let nextX = scaledW <= rect.width ? (rect.width - scaledW) / 2 : 24;
      let nextY = scaledH <= rect.height ? Math.max(12, (rect.height - 24 - scaledH) / 2) : 20;

      const focusTarget = focusPath
        ? layout.nodes.find((n) => n.path === focusPath)
        : undefined;

      if (scaledW > rect.width) {
        const anchorNode =
          viewMode === 'horizontal' ? focusTarget || layout.nodes[0] : focusTarget;
        if (anchorNode) {
          const desiredX =
            rect.width * 0.5 - (anchorNode.x + anchorNode.width / 2) * nextZoom;
          nextX = Math.min(24, Math.max(rect.width - scaledW - 24, desiredX));
        }
      }

      if (scaledH > rect.height && focusTarget) {
        const desiredY =
          rect.height * 0.45 - (focusTarget.y + focusTarget.height / 2) * nextZoom;
        nextY = Math.min(20, Math.max(rect.height - scaledH - 28, desiredY));
      }

      animateCameraTo(nextZoom, nextX, nextY);
    },
    [layout.width, layout.height, layout.nodes, viewMode, animateCameraTo],
  );

  const zoomAroundPoint = useCallback(
    (
      pointerX: number,
      pointerY: number,
      factor: number,
      vw: number,
      vh: number,
    ) => {
      const base = targetCameraRef.current;
      const nextZoom = Math.max(0.2, Math.min(2.5, base.zoom * factor));
      const scaleRatio = nextZoom / base.zoom;
      const rawX = pointerX - (pointerX - base.x) * scaleRatio;
      const rawY = pointerY - (pointerY - base.y) * scaleRatio;
      const clamped = clampPan(rawX, rawY, nextZoom, vw, vh);
      animateCameraTo(nextZoom, clamped.x, clamped.y);
    },
    [clampPan, animateCameraTo],
  );

  const handleStepZoom = useCallback(
    (direction: 'in' | 'out') => {
      const el = viewportRef.current;
      const rect = el?.getBoundingClientRect();
      const vw = rect && rect.width > 0 ? rect.width : viewportSize.width;
      const vh = rect && rect.height > 0 ? rect.height : viewportSize.height;
      const factor = direction === 'in' ? 1.24 : 1 / 1.24;
      zoomAroundPoint(vw / 2, vh / 2, factor, vw, vh);
    },
    [viewportSize.width, viewportSize.height, zoomAroundPoint],
  );

  const matchedPathSet = useMemo(() => {
    const set = new Set<string>();
    if (!normalizedQuery) return set;
    for (const node of layout.nodes) {
      if (node.type === 'root') continue;
      if (
        node.name.toLowerCase().includes(normalizedQuery) ||
        node.path.toLowerCase().includes(normalizedQuery)
      ) {
        set.add(node.path);
      }
    }
    return set;
  }, [layout.nodes, normalizedQuery]);

  const openCreatePrompt = useCallback(
    (kind: 'file' | 'folder', explicitParentDir?: string) => {
      if (isReadOnly) return;
      let parentDir = explicitParentDir;
      if (parentDir === undefined) {
        if (selectedPath && allDirPaths.includes(selectedPath)) {
          parentDir = selectedPath;
        } else if (selectedPath) {
          parentDir = getParentDir(selectedPath);
        } else {
          parentDir = '';
        }
      }
      setCreatingEntry({ kind, parentDir });
      setCreatingName('');
      window.setTimeout(() => {
        createInputRef.current?.focus();
      }, 20);
    },
    [isReadOnly, selectedPath, allDirPaths],
  );

  const handleConfirmCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!creatingEntry || isReadOnly) return;
    const rawTrimmed = creatingName.trim().replace(/^\/+/, '');
    if (!rawTrimmed) return;
    const fullPath = creatingEntry.parentDir
      ? `${creatingEntry.parentDir}/${rawTrimmed}`
      : rawTrimmed;

    const created =
      creatingEntry.kind === 'file'
        ? onCreateFile(fullPath)
        : onCreateFolder(fullPath);

    if (!created) return;

    const dirParts = (creatingEntry.kind === 'folder' ? created : getParentDir(created))
      .split('/')
      .filter(Boolean);
    if (dirParts.length > 0) {
      setCollapsedDirs((prev) => {
        const next = { ...prev };
        let accum = '';
        for (const part of dirParts) {
          accum = accum ? `${accum}/${part}` : part;
          next[accum] = false;
        }
        return next;
      });
    }
    setSelectedPath(created);
    setCreatingEntry(null);
    setCreatingName('');
  };

  useEffect(() => {
    if (!isOpen) {
      stopCameraAnimation();
      setIsExpanded(false);
      setCreatingEntry(null);
      setCreatingName('');
      return;
    }
    setSelectedPath(activeFilePath);
    const timer = window.setTimeout(() => {
      handleFitToScreen(false);
    }, 25);
    return () => {
      window.clearTimeout(timer);
      stopCameraAnimation();
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const timer = window.setTimeout(() => {
      handleFitToScreen(true);
    }, 30);
    return () => window.clearTimeout(timer);
  }, [viewMode]);

  useEffect(() => {
    if (!isOpen) return;
    const timer = window.setTimeout(() => {
      handleFitToScreen(true);
    }, 175);
    return () => window.clearTimeout(timer);
  }, [isExpanded]);

  useEffect(() => {
    if (!isOpen) return;
    const el = viewportRef.current;
    if (!el) return;
    const updateSize = () => {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        setViewportSize({ width: r.width, height: r.height });
      }
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [isOpen, viewMode, isExpanded]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const activeTag = (document.activeElement as HTMLElement | null)?.tagName;
      const isTyping = activeTag === 'INPUT' || activeTag === 'TEXTAREA';

      if (e.key === 'Escape') {
        if (creatingEntry) {
          setCreatingEntry(null);
          setCreatingName('');
          return;
        }
        if (dragState?.active) {
          setDragState(null);
          setHoverTarget(null);
          return;
        }
        onClose();
        return;
      }

      if (isTyping) return;
      if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        handleStepZoom('in');
      } else if (e.key === '-' || e.key === '_') {
        e.preventDefault();
        handleStepZoom('out');
      } else if (e.key === '0') {
        e.preventDefault();
        handleFitToScreen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, dragState, creatingEntry, onClose, handleStepZoom, handleFitToScreen]);

  const isValidDrop = useCallback(
    (
      item: TreeMapDragItem,
      target: TreeMapDropTarget,
      mode: 'move' | 'swap',
    ): { valid: boolean; label: string } => {
      if (isReadOnly) {
        return { valid: false, label: 'Read-only mode' };
      }
      if (mode === 'move') {
        if (target.type === 'file') {
          const targetParent = getParentDir(target.path);
          const itemParent = getParentDir(item.path);
          if (targetParent.toLowerCase() === itemParent.toLowerCase()) {
            return { valid: false, label: `Already in ${targetParent || 'root'}` };
          }
          if (item.type === 'dir') {
            const lowItem = item.path.toLowerCase();
            if (
              targetParent.toLowerCase() === lowItem ||
              targetParent.toLowerCase().startsWith(`${lowItem}/`)
            ) {
              return { valid: false, label: 'Cannot move folder inside itself' };
            }
          }
          const dest = targetParent ? `${targetParent}/${item.name}` : item.name;
          return { valid: true, label: `Move to ${dest}` };
        }
        const targetDir = target.type === 'root' ? '' : target.path;
        const nextPath = targetDir ? `${targetDir}/${item.name}` : item.name;
        if (nextPath.toLowerCase() === item.path.toLowerCase()) {
          return { valid: false, label: `Already in ${targetDir || 'root'}` };
        }
        if (item.type === 'dir') {
          const lowItem = item.path.toLowerCase();
          const lowTarget = targetDir.toLowerCase();
          if (lowTarget === lowItem || lowTarget.startsWith(`${lowItem}/`)) {
            return { valid: false, label: 'Cannot move folder inside itself' };
          }
        }
        return {
          valid: true,
          label: `Move to ${targetDir ? `${targetDir}/` : 'root'}`,
        };
      }

      if (target.type === 'root') {
        return { valid: false, label: 'Drop on a file or folder' };
      }
      if (target.path.toLowerCase() === item.path.toLowerCase()) {
        return { valid: false, label: 'Pick another node to swap' };
      }
      if (item.type !== target.type) {
        return {
          valid: false,
          label: item.type === 'file' ? 'Drop on another file' : 'Drop on another folder',
        };
      }
      if (item.type === 'dir') {
        const lowA = item.path.toLowerCase();
        const lowB = target.path.toLowerCase();
        if (lowA.startsWith(`${lowB}/`) || lowB.startsWith(`${lowA}/`)) {
          return { valid: false, label: 'Cannot swap parent with child folder' };
        }
      }
      return {
        valid: true,
        label: `Swap ${item.name} <-> ${target.name}`,
      };
    },
    [isReadOnly],
  );

  useEffect(() => {
    if (!dragState) return;

    const findTargetAtPoint = (clientX: number, clientY: number): TreeMapDropTarget | null => {
      const elements = document.elementsFromPoint(clientX, clientY);
      for (const el of elements) {
        if (!(el instanceof HTMLElement)) continue;
        const nodeType = el.dataset.treeNodeType as 'root' | 'dir' | 'file' | undefined;
        const nodePath = el.dataset.treeNodePath;
        const nodeName = el.dataset.treeNodeName;
        if (nodeType && typeof nodePath === 'string' && typeof nodeName === 'string') {
          return { type: nodeType, path: nodePath, name: nodeName };
        }
      }
      return null;
    };

    const handlePointerMove = (e: PointerEvent) => {
      const dx = e.clientX - dragState.startX;
      const dy = e.clientY - dragState.startY;
      const crossed = dragState.active || Math.hypot(dx, dy) > 6;

      setDragState((prev) =>
        prev
          ? {
              ...prev,
              clientX: e.clientX,
              clientY: e.clientY,
              active: crossed,
            }
          : null,
      );

      if (crossed) {
        setHoverTarget(findTargetAtPoint(e.clientX, e.clientY));
      }
    };

    const handlePointerUp = (e: PointerEvent) => {
      if (dragState.active && !isReadOnly) {
        const target = findTargetAtPoint(e.clientX, e.clientY);
        if (target) {
          const check = isValidDrop(dragState.item, target, interactionMode);
          if (check.valid) {
            if (interactionMode === 'move') {
              const destDir =
                target.type === 'root'
                  ? ''
                  : target.type === 'dir'
                    ? target.path
                    : getParentDir(target.path);
              onMoveNode(
                { type: dragState.item.type, path: dragState.item.path },
                destDir,
                autoUpdateLinks,
              );
            } else if (target.type !== 'root') {
              onSwapNodes(
                { type: dragState.item.type, path: dragState.item.path },
                { type: target.type, path: target.path },
                autoUpdateLinks,
              );
            }
          }
        }
      }
      setDragState(null);
      setHoverTarget(null);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, [
    dragState,
    interactionMode,
    autoUpdateLinks,
    isReadOnly,
    isValidDrop,
    onMoveNode,
    onSwapNodes,
  ]);

  // Smooth cursor-anchored mouse wheel & pinch zoom; Shift/swipe pans
  const handleCanvasWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const el = viewportRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const modeScale = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 120 : 1;
    const dx = e.deltaX * modeScale;
    const dy = e.deltaY * modeScale;

    if (e.shiftKey || (!e.ctrlKey && !e.metaKey && Math.abs(dx) > Math.abs(dy) * 1.25)) {
      const base = targetCameraRef.current;
      const panDx = e.shiftKey && Math.abs(dy) > Math.abs(dx) ? dy : dx;
      const panDy = e.shiftKey ? 0 : dy;
      const clamped = clampPan(base.x - panDx, base.y - panDy, base.zoom, rect.width, rect.height);
      animateCameraTo(base.zoom, clamped.x, clamped.y);
      return;
    }

    const clampedDy = Math.max(-140, Math.min(140, dy));
    if (Math.abs(clampedDy) < 0.01) return;
    const sensitivity = e.ctrlKey || e.metaKey ? 0.0085 : 0.0026;
    const factor = Math.exp(-clampedDy * sensitivity);
    const pointerX = e.clientX - rect.left;
    const pointerY = e.clientY - rect.top;
    zoomAroundPoint(pointerX, pointerY, factor, rect.width, rect.height);
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.button !== 1) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('[data-tree-node-card="true"]')) return;
    stopCameraAnimation();
    setIsPanning(true);
    const curr = cameraRef.current;
    panStartRef.current = { x: e.clientX, y: e.clientY, panX: curr.x, panY: curr.y };
  };

  useEffect(() => {
    if (!isPanning) return;
    const onMove = (e: PointerEvent) => {
      const start = panStartRef.current;
      if (!start) return;
      const currZoom = cameraRef.current.zoom;
      const clamped = clampPan(
        start.panX + (e.clientX - start.x),
        start.panY + (e.clientY - start.y),
        currZoom,
        viewportSize.width,
        viewportSize.height,
      );
      setCameraDirect(currZoom, clamped.x, clamped.y);
    };
    const onUp = () => {
      setIsPanning(false);
      panStartRef.current = null;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [isPanning, viewportSize, clampPan, setCameraDirect]);

  const activeDropEvaluation = useMemo(() => {
    if (!dragState?.active || !hoverTarget) return null;
    return isValidDrop(dragState.item, hoverTarget, interactionMode);
  }, [dragState, hoverTarget, interactionMode, isValidDrop]);

  if (!isOpen) return null;

  const modalShellClass = isBlackSurface
    ? 'bg-white dark:bg-[#050506] text-zinc-900 dark:text-zinc-100 border-zinc-200 dark:border-white/[0.12]'
    : 'bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border-zinc-200 dark:border-zinc-800';
  const headerClass = isBlackSurface
    ? 'border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#08080A]'
    : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900';

  const scaledWidth = layout.width * zoom;
  const scaledHeight = layout.height * zoom;
  const hasVerticalOverflow = scaledHeight > viewportSize.height + 12;
  const hasHorizontalOverflow = scaledWidth > viewportSize.width + 12;
  const scrollRangeY = Math.max(1, scaledHeight - viewportSize.height + 76);
  const currentScrollOffset = Math.max(0, Math.min(scrollRangeY, 20 - pan.y));
  const thumbRatio = Math.min(1, Math.max(0.12, viewportSize.height / scaledHeight));
  const thumbTopRatio = (currentScrollOffset / scrollRangeY) * (1 - thumbRatio);
  const scrollRangeX = Math.max(1, scaledWidth - viewportSize.width + 72);
  const currentScrollOffsetX = Math.max(0, Math.min(scrollRangeX, 24 - pan.x));
  const thumbRatioX = Math.min(1, Math.max(0.12, viewportSize.width / scaledWidth));
  const thumbLeftRatio = (currentScrollOffsetX / scrollRangeX) * (1 - thumbRatioX);

  return (
    <div
      onClick={(e) => {
        if (!isExpanded && e.target === e.currentTarget) {
          onClose();
        }
      }}
      className={`fixed inset-0 z-[80] flex items-center justify-center bg-black/60 backdrop-blur-[2px] ${
        isExpanded ? 'p-0' : 'p-3 sm:p-5'
      }`}
      role="dialog"
      aria-modal="true"
      aria-label="Project Tree Map"
    >
      <div
        className={`flex flex-col overflow-hidden transition-[width,height,border-radius] duration-150 ${modalShellClass} ${
          isExpanded
            ? 'w-full h-full rounded-none border-0'
            : 'w-[min(1380px,96vw)] h-[min(860px,92vh)] rounded-2xl border shadow-2xl'
        }`}
      >
        {/* Clean Header */}
        <div
          className={`shrink-0 h-12 px-4 border-b flex items-center justify-between gap-3 ${headerClass}`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex items-center gap-2 min-w-0 shrink-0">
              <TreeMapSolidIcon className="w-4 h-4 text-zinc-700 dark:text-zinc-200 shrink-0" />
              <h2 className="text-[13px] font-semibold tracking-tight text-zinc-950 dark:text-zinc-50 whitespace-nowrap">
                Tree Map
              </h2>
              <span
                className="hidden sm:inline-block h-3.5 w-px bg-zinc-200 dark:bg-white/[0.1] mx-0.5 shrink-0"
                aria-hidden="true"
              />
              <span className="hidden sm:inline text-[11px] font-medium text-zinc-500 dark:text-zinc-400 tabular-nums whitespace-nowrap">
                {files.length} {files.length === 1 ? 'file' : 'files'}
                {allDirPaths.length > 0 &&
                  ` · ${allDirPaths.length} ${allDirPaths.length === 1 ? 'folder' : 'folders'}`}
              </span>
            </div>

            <span
              className="hidden md:inline-block h-4 w-px bg-zinc-200 dark:bg-white/[0.08] mx-0.5 shrink-0"
              aria-hidden="true"
            />

            {/* View Switcher: Branch, Horizontal */}
            <div
              className={`inline-flex items-center h-7 p-0.5 rounded-lg border shrink-0 ${
                isBlackSurface
                  ? 'bg-zinc-100 dark:bg-white/[0.04] border-zinc-200 dark:border-white/[0.1]'
                  : 'bg-zinc-100 dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800'
              }`}
              role="group"
              aria-label="Tree layout view"
            >
              <button
                type="button"
                onClick={() => setViewMode('branch')}
                className={`h-full px-2.5 rounded-md text-[11px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                  viewMode === 'branch'
                    ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-xs'
                    : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                }`}
                title="Left-to-right branch diagram"
              >
                <TreeMapSolidIcon className="w-3 h-3 -rotate-90 shrink-0" />
                <span>Branch</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('horizontal')}
                className={`h-full px-2.5 rounded-md text-[11px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                  viewMode === 'horizontal'
                    ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-xs'
                    : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                }`}
                title="Horizontal top-down tree diagram (spreads folders side by side)"
              >
                <TreeMapSolidIcon className="w-3 h-3 shrink-0" />
                <span>Horizontal</span>
              </button>
            </div>

            {!isReadOnly && (
              <div
                className={`inline-flex items-center h-7 p-0.5 rounded-lg border shrink-0 ${
                  isBlackSurface
                    ? 'bg-zinc-100 dark:bg-white/[0.04] border-zinc-200 dark:border-white/[0.1]'
                    : 'bg-zinc-100 dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800'
                }`}
                role="group"
                aria-label="Drag interaction mode"
              >
                <button
                  type="button"
                  onClick={() => setInteractionMode('move')}
                  className={`h-full px-2.5 rounded-md text-[11px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                    interactionMode === 'move'
                      ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-xs'
                      : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                  }`}
                  title="Drag onto a folder or root to move"
                >
                  <Move className="w-3 h-3" />
                  <span>Move</span>
                </button>
                <button
                  type="button"
                  onClick={() => setInteractionMode('swap')}
                  className={`h-full px-2.5 rounded-md text-[11px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                    interactionMode === 'swap'
                      ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-xs'
                      : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                  }`}
                  title="Drag node onto another node to swap"
                >
                  <ArrowLeftRight className="w-3 h-3" />
                  <span>Swap</span>
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter files..."
                aria-label="Filter tree nodes"
                className={`h-7 w-32 sm:w-44 pl-8 pr-6 rounded-lg border text-xs outline-none transition-colors ${
                  isBlackSurface
                    ? 'bg-zinc-50 dark:bg-black border-zinc-200 dark:border-white/[0.1] focus:border-zinc-400 dark:focus:border-white/30'
                    : 'bg-zinc-50 dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800 focus:border-zinc-400 dark:focus:border-zinc-600'
                }`}
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear filter"
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 p-0.5 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            {!isReadOnly && (
              <>
                <div
                  className={`inline-flex items-center h-7 rounded-lg border overflow-hidden ${
                    isBlackSurface
                      ? 'border-zinc-200 dark:border-white/[0.1] bg-zinc-50 dark:bg-black'
                      : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => openCreatePrompt('file')}
                    title="Add new file"
                    aria-label="Add new file"
                    className={`h-full px-2 inline-flex items-center gap-1 text-[11px] font-medium cursor-pointer transition-colors ${
                      creatingEntry?.kind === 'file'
                        ? 'bg-zinc-200 dark:bg-white/[0.12] text-zinc-900 dark:text-white'
                        : 'text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.06]'
                    }`}
                  >
                    <FilePlus className="w-3.5 h-3.5" />
                    <span className="hidden lg:inline">File</span>
                  </button>
                  <span className="w-px h-4 bg-zinc-200 dark:bg-white/[0.08]" />
                  <button
                    type="button"
                    onClick={() => openCreatePrompt('folder')}
                    title="Add new folder"
                    aria-label="Add new folder"
                    className={`h-full px-2 inline-flex items-center gap-1 text-[11px] font-medium cursor-pointer transition-colors ${
                      creatingEntry?.kind === 'folder'
                        ? 'bg-zinc-200 dark:bg-white/[0.12] text-zinc-900 dark:text-white'
                        : 'text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.06]'
                    }`}
                  >
                    <FolderPlus className="w-3.5 h-3.5" />
                    <span className="hidden lg:inline">Folder</span>
                  </button>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={autoUpdateLinks}
                  onClick={() => setAutoUpdateLinks((v) => !v)}
                  className={`h-7 px-2.5 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                    autoUpdateLinks
                      ? isBlackSurface
                        ? 'border-zinc-300 dark:border-white/20 bg-zinc-100 dark:bg-white/[0.1] text-zinc-950 dark:text-white'
                        : 'border-zinc-300 dark:border-zinc-700 bg-zinc-100 dark:bg-zinc-800 text-zinc-950 dark:text-white'
                      : isBlackSurface
                        ? 'border-zinc-200 dark:border-white/[0.1] text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                        : 'border-zinc-200 dark:border-zinc-800 text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                  }`}
                  title="Automatically rewrite relative imports and asset paths when files move"
                >
                  <Check
                    className={`w-3 h-3 shrink-0 transition-opacity ${
                      autoUpdateLinks
                        ? 'text-zinc-900 dark:text-white opacity-100'
                        : 'text-zinc-400 opacity-35'
                    }`}
                  />
                  <span className="hidden xl:inline">Update links</span>
                </button>
              </>
            )}

            <div className="h-4 w-px bg-zinc-200 dark:bg-white/[0.1]" />

            <button
              type="button"
              onClick={() => setIsExpanded((v) => !v)}
              title={isExpanded ? 'Restore popup size' : 'Expand to full screen'}
              aria-label={isExpanded ? 'Restore popup size' : 'Expand to full screen'}
              className="w-7 h-7 rounded-lg inline-flex items-center justify-center text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.08] cursor-pointer transition-colors"
            >
              {isExpanded ? (
                <Minimize2 className="w-3.5 h-3.5" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" />
              )}
            </button>

            <button
              type="button"
              onClick={onClose}
              title="Close (Esc)"
              aria-label="Close Tree Map"
              className="w-7 h-7 rounded-lg inline-flex items-center justify-center text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.08] cursor-pointer transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 relative overflow-hidden flex flex-col">
          {/* Inline Create File / Folder Prompt Bar */}
          {creatingEntry && !isReadOnly && (
            <form
              onSubmit={handleConfirmCreate}
              onPointerDown={(e) => e.stopPropagation()}
              className={`absolute top-3 left-1/2 -translate-x-1/2 z-20 w-[min(440px,calc(100%-24px))] h-9 px-2.5 rounded-xl border shadow-lg flex items-center gap-2 ${
                isBlackSurface
                  ? 'bg-white dark:bg-[#111115] border-zinc-200 dark:border-white/[0.14]'
                  : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-700'
              }`}
            >
              {creatingEntry.kind === 'file' ? (
                <FilePlus className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400 shrink-0" />
              ) : (
                <FolderPlus className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400 shrink-0" />
              )}
              {creatingEntry.parentDir && (
                <button
                  type="button"
                  onClick={() =>
                    setCreatingEntry((prev) => (prev ? { ...prev, parentDir: '' } : null))
                  }
                  title="Creating inside this folder (click to switch to root)"
                  className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-white/[0.08] text-[11px] font-mono text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-white/[0.14] inline-flex items-center gap-1 max-w-[140px] truncate cursor-pointer shrink-0"
                >
                  <span className="truncate">{creatingEntry.parentDir}/</span>
                  <X className="w-2.5 h-2.5 shrink-0 opacity-70" />
                </button>
              )}
              <input
                ref={createInputRef}
                type="text"
                autoFocus
                value={creatingName}
                onChange={(e) => setCreatingName(e.target.value)}
                placeholder={
                  creatingEntry.kind === 'file' ? 'filename.js or path/file.js' : 'folder name'
                }
                className="flex-1 min-w-0 bg-transparent text-xs text-zinc-900 dark:text-white placeholder:text-zinc-400 outline-none"
              />
              <button
                type="submit"
                disabled={!creatingName.trim()}
                className="h-6 px-2.5 rounded-md bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-[11px] font-medium hover:opacity-90 disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
              >
                Add
              </button>
              <button
                type="button"
                onClick={() => {
                  setCreatingEntry(null);
                  setCreatingName('');
                }}
                aria-label="Cancel"
                className="p-1 rounded-md text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200 cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </form>
          )}

          {/* Interactive Connected Branch / Horizontal Tree Canvas */}
          <div
            ref={viewportRef}
              onWheel={handleCanvasWheel}
              onPointerDown={handleCanvasPointerDown}
              className={`flex-1 relative overflow-hidden select-none ${
                isPanning ? 'cursor-grabbing' : 'cursor-grab'
              } ${isBlackSurface ? 'bg-[#FAFAFA] dark:bg-[#050506]' : 'bg-[#FAFAFA] dark:bg-[#09090B]'}`}
            >
              {normalizedQuery && displayTree.children.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center gap-2 text-center px-6">
                  <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
                    No files match &ldquo;{searchQuery.trim()}&rdquo;
                  </p>
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    Clear filter
                  </button>
                </div>
              ) : (
                <div
                  style={{
                    width: layout.width,
                    height: layout.height,
                    transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                    transformOrigin: '0 0',
                  }}
                  className="relative will-change-transform"
                >
                  {/* SVG Branch Connectors */}
                  <svg
                    width={layout.width}
                    height={layout.height}
                    className="absolute inset-0 pointer-events-none overflow-visible"
                  >
                    {viewMode === 'horizontal' && (
                      <defs>
                        <marker
                          id="tree-arrow-muted"
                          viewBox="0 0 8 8"
                          markerWidth="9"
                          markerHeight="9"
                          markerUnits="userSpaceOnUse"
                          refX="6.5"
                          refY="4"
                          orient="auto"
                        >
                          <path
                            d="M 1.5 1.5 L 6.5 4 L 1.5 6.5 Z"
                            className="fill-zinc-400 dark:fill-zinc-500"
                          />
                        </marker>
                        <marker
                          id="tree-arrow-selected"
                          viewBox="0 0 8 8"
                          markerWidth="9"
                          markerHeight="9"
                          markerUnits="userSpaceOnUse"
                          refX="6.5"
                          refY="4"
                          orient="auto"
                        >
                          <path
                            d="M 1.5 1.5 L 6.5 4 L 1.5 6.5 Z"
                            className="fill-zinc-600 dark:fill-zinc-300"
                          />
                        </marker>
                        <marker
                          id="tree-arrow-search"
                          viewBox="0 0 8 8"
                          markerWidth="9"
                          markerHeight="9"
                          markerUnits="userSpaceOnUse"
                          refX="6.5"
                          refY="4"
                          orient="auto"
                        >
                          <path
                            d="M 1.5 1.5 L 6.5 4 L 1.5 6.5 Z"
                            className="fill-blue-500 dark:fill-blue-400"
                          />
                        </marker>
                      </defs>
                    )}
                    {layout.edges.map((edge) => {
                      const isSelectedBranch =
                        selectedPath &&
                        (edge.toPath === selectedPath ||
                          selectedPath.startsWith(`${edge.toPath}/`) ||
                          selectedPath.startsWith(`${edge.fromPath}/`));
                      const isSearchHighlighted =
                        normalizedQuery &&
                        (matchedPathSet.has(edge.toPath) ||
                          Array.from(matchedPathSet).some((m) => m.startsWith(`${edge.toPath}/`)));

                      const strokeClass = isSearchHighlighted
                        ? 'stroke-blue-500 dark:stroke-blue-400'
                        : isSelectedBranch
                          ? 'stroke-zinc-600 dark:stroke-zinc-300'
                          : 'stroke-zinc-300 dark:stroke-zinc-600/80';

                      const markerEnd =
                        viewMode === 'horizontal'
                          ? isSearchHighlighted
                            ? 'url(#tree-arrow-search)'
                            : isSelectedBranch
                              ? 'url(#tree-arrow-selected)'
                              : 'url(#tree-arrow-muted)'
                          : undefined;

                      return (
                        <path
                          key={edge.id}
                          d={edge.d}
                          fill="none"
                          strokeWidth={isSearchHighlighted || isSelectedBranch ? 1.85 : 1.4}
                          markerEnd={markerEnd}
                          className={`${strokeClass} transition-colors`}
                        />
                      );
                    })}
                  </svg>

                  {/* Tree Node Cards */}
                  {layout.nodes.map((node) => {
                    const isDraggedSelf =
                      dragState?.active &&
                      dragState.item.type === node.type &&
                      dragState.item.path === node.path;
                    const isDropHover =
                      dragState?.active &&
                      hoverTarget &&
                      hoverTarget.type === node.type &&
                      hoverTarget.path === node.path;
                    const dropOk = isDropHover ? activeDropEvaluation?.valid : false;

                    const isSelected = node.type !== 'root' && selectedPath === node.path;
                    const isActiveFile = node.type === 'file' && activeFilePath === node.path;
                    const isMatched = normalizedQuery ? matchedPathSet.has(node.path) : false;
                    const isUnsaved = node.type === 'file' && unsavedSet.has(node.path);

                    let cardBorder = isBlackSurface
                      ? 'border-zinc-200 dark:border-white/[0.15] bg-white dark:bg-[#111115]'
                      : 'border-zinc-200 dark:border-zinc-700/80 bg-white dark:bg-zinc-900';

                    if (node.type === 'root') {
                      cardBorder = isBlackSurface
                        ? 'border-zinc-300 dark:border-white/25 bg-zinc-100 dark:bg-white/[0.08]'
                        : 'border-zinc-300 dark:border-zinc-600 bg-zinc-100 dark:bg-zinc-800';
                    }
                    if (isActiveFile && !isSelected) {
                      cardBorder =
                        'border-blue-500/50 dark:border-blue-400/50 bg-blue-50/60 dark:bg-blue-950/35';
                    }
                    if (isSelected) {
                      cardBorder =
                        'border-zinc-900 dark:border-zinc-200 bg-zinc-50 dark:bg-zinc-800';
                    }
                    if (isMatched) {
                      cardBorder =
                        'border-blue-500 dark:border-blue-400 bg-blue-50/75 dark:bg-blue-950/50 ring-2 ring-blue-500/20';
                    }
                    if (isDropHover) {
                      cardBorder = dropOk
                        ? 'border-emerald-500 dark:border-emerald-400 bg-emerald-50/90 dark:bg-emerald-950/55 ring-2 ring-emerald-500/30'
                        : 'border-rose-500 dark:border-rose-400 bg-rose-50/80 dark:bg-rose-950/45 ring-2 ring-rose-500/25';
                    }

                    return (
                      <div
                        key={node.id}
                        data-tree-node-card="true"
                        data-tree-node-type={node.type}
                        data-tree-node-path={node.path}
                        data-tree-node-name={node.name}
                        style={{
                          left: node.x,
                          top: node.y,
                          width: node.width,
                          height: node.height,
                        }}
                        onPointerDown={(e) => {
                          if (e.button !== 0) return;
                          if ((e.target as HTMLElement)?.closest('[data-node-action="true"]')) return;
                          e.stopPropagation();
                          if (node.type === 'root') return;
                          setSelectedPath(node.path);
                          if (isReadOnly) return;
                          setDragState({
                            item: {
                              type: node.type,
                              path: node.path,
                              name: node.name,
                            },
                            startX: e.clientX,
                            startY: e.clientY,
                            clientX: e.clientX,
                            clientY: e.clientY,
                            active: false,
                          });
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (node.type !== 'root') {
                            setSelectedPath(node.path);
                          }
                        }}
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          if (node.type === 'file') {
                            onOpenFile(node.path);
                            onClose();
                          } else if (node.type === 'dir') {
                            setCollapsedDirs((prev) => ({
                              ...prev,
                              [node.path]: !prev[node.path],
                            }));
                          }
                        }}
                        title={node.path || node.name}
                        className={`group absolute rounded-lg border px-2.5 flex items-center justify-between gap-2 shadow-xs transition-[opacity,border-color,background-color] ${cardBorder} ${
                          isDraggedSelf ? 'opacity-35 scale-[0.98]' : 'opacity-100'
                        } ${
                          node.type === 'root'
                            ? 'cursor-default'
                            : isReadOnly
                              ? 'cursor-pointer'
                              : 'cursor-grab active:cursor-grabbing'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {node.type === 'dir' && (
                            <button
                              type="button"
                              data-node-action="true"
                              onClick={(e) => {
                                e.stopPropagation();
                                setCollapsedDirs((prev) => ({
                                  ...prev,
                                  [node.path]: !prev[node.path],
                                }));
                              }}
                              title={node.isCollapsed ? 'Expand branch' : 'Collapse branch'}
                              aria-label={node.isCollapsed ? 'Expand branch' : 'Collapse branch'}
                              className="p-0.5 -ml-1 rounded hover:bg-zinc-200/70 dark:hover:bg-white/10 text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-100 cursor-pointer shrink-0"
                            >
                              {node.isCollapsed ? (
                                <ChevronRight className="w-3.5 h-3.5" />
                              ) : (
                                <ChevronDown className="w-3.5 h-3.5" />
                              )}
                            </button>
                          )}

                          {renderNodeIcon(node.type, node.path, node.isCollapsed, node.file)}

                          <span
                            className={`text-[12.5px] truncate whitespace-nowrap ${
                              node.type === 'root' || node.type === 'dir'
                                ? 'font-medium text-zinc-900 dark:text-white'
                                : 'font-normal text-zinc-800 dark:text-zinc-100'
                            }`}
                          >
                            {node.name}
                          </span>
                        </div>

                        {(node.type === 'dir' || node.type === 'root' || isUnsaved) && (
                          <div className="flex items-center gap-1 shrink-0">
                            {!isReadOnly && (node.type === 'dir' || node.type === 'root') && (
                              <span className="hidden group-hover:inline-flex items-center gap-0.5">
                                <button
                                  type="button"
                                  data-node-action="true"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openCreatePrompt('file', node.type === 'root' ? '' : node.path);
                                  }}
                                  title={`New file in ${node.type === 'root' ? 'root' : `${node.path}/`}`}
                                  aria-label={`New file in ${node.name}`}
                                  className="p-0.5 rounded text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/10 cursor-pointer"
                                >
                                  <FilePlus className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  data-node-action="true"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openCreatePrompt('folder', node.type === 'root' ? '' : node.path);
                                  }}
                                  title={`New folder in ${node.type === 'root' ? 'root' : `${node.path}/`}`}
                                  aria-label={`New folder in ${node.name}`}
                                  className="p-0.5 rounded text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/10 cursor-pointer"
                                >
                                  <FolderPlus className="w-3 h-3" />
                                </button>
                              </span>
                            )}
                            {node.type === 'dir' && (
                              <span className="group-hover:hidden text-[11px] font-mono tabular-nums text-zinc-400 dark:text-zinc-500">
                                {node.childCount}
                              </span>
                            )}
                            {isUnsaved && (
                              <span
                                className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0"
                                title="Unsaved changes"
                              />
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Subtle Vertical Scroll Indicator when tree extends vertically */}
              {hasVerticalOverflow && (
                <div
                  aria-hidden="true"
                  className="absolute right-1.5 top-3 bottom-12 w-1.5 rounded-full bg-zinc-200/50 dark:bg-white/[0.06] pointer-events-none"
                >
                  <div
                    style={{
                      height: `${thumbRatio * 100}%`,
                      top: `${thumbTopRatio * 100}%`,
                    }}
                    className="absolute left-0 right-0 rounded-full bg-zinc-400/70 dark:bg-zinc-500/70 transition-[top] duration-75"
                  />
                </div>
              )}

              {/* Subtle Horizontal Scroll Indicator when tree extends horizontally */}
              {hasHorizontalOverflow && (
                <div
                  aria-hidden="true"
                  className="absolute left-48 right-44 bottom-1.5 h-1.5 rounded-full bg-zinc-200/50 dark:bg-white/[0.06] pointer-events-none"
                >
                  <div
                    style={{
                      width: `${thumbRatioX * 100}%`,
                      left: `${thumbLeftRatio * 100}%`,
                    }}
                    className="absolute top-0 bottom-0 rounded-full bg-zinc-400/70 dark:bg-zinc-500/70 transition-[left] duration-75"
                  />
                </div>
              )}

              {/* Bottom-Left Canvas Caption & Bottom-Right Floating HUD */}
              <div className="absolute left-3.5 bottom-3 flex items-center gap-2 text-[11px] text-zinc-400 dark:text-zinc-500 pointer-events-none select-none">
                <span>Scroll to zoom</span>
                <span aria-hidden="true">·</span>
                <span>Drag canvas to pan</span>
                <span aria-hidden="true">·</span>
                <span>Double-click file to open</span>
              </div>

              <div
                onPointerDown={(e) => e.stopPropagation()}
                className="absolute right-3 bottom-3 flex items-center gap-1.5"
              >
                {allDirPaths.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      if (allDirsCollapsed) {
                        setCollapsedDirs({});
                      } else {
                        const next: Record<string, boolean> = {};
                        for (const dir of allDirPaths) next[dir] = true;
                        setCollapsedDirs(next);
                      }
                    }}
                    title={allDirsCollapsed ? 'Expand all folders' : 'Collapse all folders'}
                    aria-label={allDirsCollapsed ? 'Expand all folders' : 'Collapse all folders'}
                    className={`w-8 h-8 rounded-lg border backdrop-blur-md shadow-sm inline-flex items-center justify-center transition-colors cursor-pointer ${
                      isBlackSurface
                        ? 'bg-white/90 dark:bg-[#0C0C0F]/90 border-zinc-200 dark:border-white/[0.1] text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white hover:bg-zinc-100/90 dark:hover:bg-[#141418]'
                        : 'bg-white/90 dark:bg-zinc-900/90 border-zinc-200 dark:border-zinc-800 text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white hover:bg-zinc-100/90 dark:hover:bg-zinc-800'
                    }`}
                  >
                    {allDirsCollapsed ? (
                      <ChevronsUpDown className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronsDownUp className="w-3.5 h-3.5" />
                    )}
                  </button>
                )}

                <div
                  className={`inline-flex items-center h-8 p-1 gap-0.5 rounded-lg border backdrop-blur-md shadow-sm ${
                    isBlackSurface
                      ? 'bg-white/90 dark:bg-[#0C0C0F]/90 border-zinc-200 dark:border-white/[0.1]'
                      : 'bg-white/90 dark:bg-zinc-900/90 border-zinc-200 dark:border-zinc-800'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleStepZoom('out')}
                    title="Zoom out (-)"
                    aria-label="Zoom out"
                    className="w-6 h-6 rounded-md inline-flex items-center justify-center text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleReadableView(selectedPath || activeFilePath)}
                    title="Reset to 100% scale"
                    className="h-6 px-2 rounded-md text-[11px] font-medium font-mono tabular-nums text-zinc-700 dark:text-zinc-200 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.08] transition-colors whitespace-nowrap cursor-pointer"
                  >
                    {Math.round(zoom * 100)}%
                  </button>
                  <button
                    type="button"
                    onClick={() => handleStepZoom('in')}
                    title="Zoom in (+)"
                    aria-label="Zoom in"
                    className="w-6 h-6 rounded-md inline-flex items-center justify-center text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                  <span className="w-px h-3.5 mx-0.5 bg-zinc-200 dark:bg-white/[0.1]" />
                  <button
                    type="button"
                    onClick={() => handleFitToScreen(true)}
                    title="Fit tree to popup (0)"
                    aria-label="Fit tree to popup"
                    className="w-6 h-6 rounded-md inline-flex items-center justify-center text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
                  >
                    <Scan className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>

          {/* Floating Drag Ghost */}
          {dragState?.active && (
            <div
              style={{
                left: dragState.clientX + 12,
                top: dragState.clientY + 12,
              }}
              className={`fixed z-[95] pointer-events-none px-2.5 py-1.5 rounded-lg border shadow-xl flex items-center gap-2 text-xs font-medium whitespace-nowrap ${
                activeDropEvaluation?.valid
                  ? 'bg-emerald-950/95 border-emerald-500/60 text-emerald-100'
                  : hoverTarget && activeDropEvaluation && !activeDropEvaluation.valid
                    ? 'bg-rose-950/95 border-rose-500/60 text-rose-100'
                    : 'bg-zinc-900/95 border-zinc-700 text-white'
              }`}
            >
              {interactionMode === 'swap' ? (
                <ArrowLeftRight className="w-3.5 h-3.5 text-zinc-300 shrink-0" />
              ) : (
                <Move className="w-3.5 h-3.5 text-zinc-300 shrink-0" />
              )}
              <span>{dragState.item.name}</span>
              {activeDropEvaluation && (
                <span className="text-[11px] opacity-80 border-l border-white/20 pl-2">
                  {activeDropEvaluation.label}
                </span>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
