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
  Folder,
  FolderOpen,
  FolderPlus,
  Maximize2,
  Minimize2,
  Move,
  Music,
  Network,
  Scan,
  Search,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { WorkspaceFile } from '../types';
import { LanguageFileIcon } from './ProviderLogos';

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
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

const NODE_HEIGHT = 34;
const ROW_STEP = 46;
const COL_GAP = 64;
const CANVAS_PAD_X = 64;
const CANVAS_PAD_Y = 56;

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
  const charW = 7.3;
  const baseChrome =
    type === 'root'
      ? 62
      : type === 'dir'
        ? 78 + (childCount >= 10 ? 14 : 6)
        : 48;
  const raw = Math.ceil(name.length * charW + baseChrome);
  return Math.max(124, Math.min(320, raw));
}

function renderNodeIcon(
  type: 'root' | 'dir' | 'file',
  path: string,
  isCollapsed: boolean,
  file?: WorkspaceFile,
) {
  if (type === 'root') {
    return <Network className="w-3.5 h-3.5 text-zinc-700 dark:text-zinc-200 shrink-0" />;
  }
  if (type === 'dir') {
    return isCollapsed ? (
      <Folder className="w-3.5 h-3.5 text-amber-500/90 dark:text-amber-400/90 shrink-0" />
    ) : (
      <FolderOpen className="w-3.5 h-3.5 text-amber-500/90 dark:text-amber-400/90 shrink-0" />
    );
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

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 24, y: 24 });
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

  const rootTree = useMemo(
    () => buildBranchTree(files, customFolders, projectTitle),
    [files, customFolders, projectTitle],
  );

  const allDirPaths = useMemo(() => collectAllDirPaths(rootTree), [rootTree]);
  const allDirsCollapsed =
    allDirPaths.length > 0 && allDirPaths.every((p) => Boolean(collapsedDirs[p]));

  const unsavedSet = useMemo(() => new Set(unsavedPaths), [unsavedPaths]);

  const layout = useMemo(() => {
    const colWidths: number[] = [];
    const visibleMap = new Map<string, { width: number; span: number; isCollapsed: boolean }>();

    const measure = (node: RawTreeNode): number => {
      const isCollapsed = node.type === 'dir' && Boolean(collapsedDirs[node.path]);
      const w = estimateNodeWidth(node.name, node.type, node.children.length);
      colWidths[node.depth] = Math.max(colWidths[node.depth] || 140, w);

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

    const totalSpan = measure(rootTree);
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
            edges.push({
              id: `${node.id}->${child.id}`,
              fromId: node.id,
              toId: child.id,
              fromPath: node.path,
              toPath: child.path,
              x1: positioned.x + positioned.width,
              y1: positioned.y + positioned.height / 2,
              x2: childPos.x,
              y2: childPos.y + childPos.height / 2,
            });
          }
        }
      }

      return centerY;
    };

    place(rootTree, CANVAS_PAD_Y);

    let maxX = 0;
    let maxY = 0;
    for (const n of nodes) {
      if (n.x + n.width > maxX) maxX = n.x + n.width;
      if (n.y + n.height > maxY) maxY = n.y + n.height;
    }

    return {
      nodes,
      edges,
      width: Math.max(640, maxX + CANVAS_PAD_X),
      height: Math.max(400, totalSpan + CANVAS_PAD_Y * 2, maxY + CANVAS_PAD_Y),
    };
  }, [rootTree, collapsedDirs]);

  const handleFitToScreen = useCallback(() => {
    const el = viewportRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const pad = 44;
    const scaleX = (rect.width - pad) / layout.width;
    const scaleY = (rect.height - pad) / layout.height;
    const nextZoom = Math.max(0.28, Math.min(1.05, Math.min(scaleX, scaleY)));
    const scaledW = layout.width * nextZoom;
    const scaledH = layout.height * nextZoom;

    setZoom(nextZoom);
    setPan({
      x: Math.max(16, (rect.width - scaledW) / 2),
      y: Math.max(16, (rect.height - scaledH) / 2),
    });
  }, [layout.width, layout.height]);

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
      setIsExpanded(false);
      setCreatingEntry(null);
      setCreatingName('');
      return;
    }
    setSelectedPath(activeFilePath);
    const timer = window.setTimeout(() => {
      handleFitToScreen();
    }, 35);
    return () => window.clearTimeout(timer);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const timer = window.setTimeout(() => {
      handleFitToScreen();
    }, 50);
    return () => window.clearTimeout(timer);
  }, [isExpanded, isOpen, handleFitToScreen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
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
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, dragState, creatingEntry, onClose]);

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

  const handleWheelZoom = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const el = viewportRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pointerX = e.clientX - rect.left;
    const pointerY = e.clientY - rect.top;

    const factor = e.deltaY < 0 ? 1.1 : 0.9;
    const nextZoom = Math.max(0.24, Math.min(2.2, zoom * factor));
    const scaleRatio = nextZoom / zoom;

    setPan((prev) => ({
      x: pointerX - (pointerX - prev.x) * scaleRatio,
      y: pointerY - (pointerY - prev.y) * scaleRatio,
    }));
    setZoom(nextZoom);
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.button !== 1) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('[data-tree-node-card="true"]')) return;
    setIsPanning(true);
    panStartRef.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y };
  };

  useEffect(() => {
    if (!isPanning) return;
    const onMove = (e: PointerEvent) => {
      const start = panStartRef.current;
      if (!start) return;
      setPan({
        x: start.panX + (e.clientX - start.x),
        y: start.panY + (e.clientY - start.y),
      });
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
  }, [isPanning]);

  const normalizedQuery = searchQuery.trim().toLowerCase();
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

  return (
    <div
      onClick={(e) => {
        if (!isExpanded && e.target === e.currentTarget) {
          onClose();
        }
      }}
      className={`fixed inset-0 z-[80] flex items-center justify-center bg-black/60 backdrop-blur-[2px] ${
        isExpanded ? 'p-0' : 'p-4 sm:p-6'
      }`}
      role="dialog"
      aria-modal="true"
      aria-label="Project Tree Map"
    >
      <div
        className={`flex flex-col overflow-hidden transition-[width,height,border-radius] duration-150 ${modalShellClass} ${
          isExpanded
            ? 'w-full h-full rounded-none border-0'
            : 'w-[min(1040px,94vw)] h-[min(660px,84vh)] rounded-2xl border shadow-2xl'
        }`}
      >
        {/* Clean Header */}
        <div
          className={`shrink-0 h-12 px-4 border-b flex items-center justify-between gap-3 ${headerClass}`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <Network className="w-4 h-4 text-zinc-500 dark:text-zinc-400 shrink-0" />
              <h2 className="text-xs font-semibold tracking-tight text-zinc-900 dark:text-white whitespace-nowrap">
                Tree Map
              </h2>
              <span className="hidden sm:inline text-xs text-zinc-400 dark:text-zinc-500 tabular-nums whitespace-nowrap">
                {files.length} {files.length === 1 ? 'file' : 'files'} · {allDirPaths.length}{' '}
                {allDirPaths.length === 1 ? 'folder' : 'folders'}
              </span>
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
                placeholder="Search..."
                aria-label="Search tree nodes"
                className={`h-7 w-36 sm:w-44 pl-8 pr-6 rounded-lg border text-xs outline-none transition-colors ${
                  isBlackSurface
                    ? 'bg-zinc-50 dark:bg-black border-zinc-200 dark:border-white/[0.1] focus:border-zinc-400 dark:focus:border-white/30'
                    : 'bg-zinc-50 dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800 focus:border-zinc-400 dark:focus:border-zinc-600'
                }`}
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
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
                  onClick={() => setAutoUpdateLinks((v) => !v)}
                  className={`h-7 px-2.5 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                    autoUpdateLinks
                      ? isBlackSurface
                        ? 'border-zinc-300 dark:border-white/20 bg-zinc-100 dark:bg-white/[0.08] text-zinc-900 dark:text-white'
                        : 'border-zinc-300 dark:border-zinc-700 bg-zinc-100 dark:bg-zinc-800 text-zinc-900 dark:text-white'
                      : isBlackSurface
                        ? 'border-zinc-200 dark:border-white/[0.1] text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                        : 'border-zinc-200 dark:border-zinc-800 text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                  }`}
                  title="Automatically rewrite relative imports and asset paths when files move"
                >
                  <span
                    className={`w-3.5 h-3.5 rounded flex items-center justify-center border ${
                      autoUpdateLinks
                        ? 'bg-zinc-900 dark:bg-white border-zinc-900 dark:border-white text-white dark:text-zinc-900'
                        : 'border-zinc-300 dark:border-zinc-600'
                    }`}
                  >
                    {autoUpdateLinks && <Check className="w-2.5 h-2.5 stroke-[2.5]" />}
                  </span>
                  <span className="hidden md:inline">Update links</span>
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

        {/* Interactive Canvas */}
        <div
          ref={viewportRef}
          onWheel={handleWheelZoom}
          onPointerDown={handleCanvasPointerDown}
          className={`flex-1 relative overflow-hidden select-none ${
            isPanning ? 'cursor-grabbing' : 'cursor-grab'
          } ${isBlackSurface ? 'bg-[#FAFAFA] dark:bg-[#050506]' : 'bg-[#FAFAFA] dark:bg-[#09090B]'}`}
        >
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
              {layout.edges.map((edge) => {
                const dx = Math.max(24, (edge.x2 - edge.x1) * 0.52);
                const d = `M ${edge.x1} ${edge.y1} C ${edge.x1 + dx} ${edge.y1}, ${edge.x2 - dx} ${edge.y2}, ${edge.x2} ${edge.y2}`;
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
                    ? 'stroke-zinc-500 dark:stroke-zinc-400'
                    : 'stroke-zinc-300 dark:stroke-zinc-700/75';

                return (
                  <path
                    key={edge.id}
                    d={d}
                    fill="none"
                    strokeWidth={isSearchHighlighted || isSelectedBranch ? 1.75 : 1.25}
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
              const isMatched = normalizedQuery ? matchedPathSet.has(node.path) : false;
              const isDimmed =
                normalizedQuery &&
                node.type !== 'root' &&
                !isMatched &&
                !(
                  node.type === 'dir' &&
                  Array.from(matchedPathSet).some((m) => m.startsWith(`${node.path}/`))
                );
              const isUnsaved = node.type === 'file' && unsavedSet.has(node.path);

              let cardBorder = isBlackSurface
                ? 'border-zinc-200 dark:border-white/[0.12] bg-white dark:bg-[#0B0B0D]'
                : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900';

              if (node.type === 'root') {
                cardBorder = isBlackSurface
                  ? 'border-zinc-300 dark:border-white/20 bg-zinc-100 dark:bg-white/[0.06]'
                  : 'border-zinc-300 dark:border-zinc-700 bg-zinc-100 dark:bg-zinc-800/90';
              }
              if (isSelected) {
                cardBorder =
                  'border-zinc-900 dark:border-zinc-200 bg-zinc-50 dark:bg-zinc-800/90';
              }
              if (isMatched) {
                cardBorder =
                  'border-blue-500 dark:border-blue-400 bg-blue-50/70 dark:bg-blue-950/50 ring-2 ring-blue-500/20';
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
                    isDraggedSelf ? 'opacity-35 scale-[0.98]' : isDimmed ? 'opacity-35' : 'opacity-100'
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
                          <ChevronRight className="w-3 h-3" />
                        ) : (
                          <ChevronDown className="w-3 h-3" />
                        )}
                      </button>
                    )}

                    {renderNodeIcon(node.type, node.path, node.isCollapsed, node.file)}

                    <span
                      className={`text-xs truncate whitespace-nowrap ${
                        node.type === 'root' || node.type === 'dir'
                          ? 'font-medium text-zinc-900 dark:text-white'
                          : 'font-normal text-zinc-700 dark:text-zinc-200'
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
                        <span className="group-hover:hidden text-[10px] font-mono tabular-nums text-zinc-400 dark:text-zinc-500">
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

          {/* Inline Create File / Folder Prompt Bar */}
          {creatingEntry && !isReadOnly && (
            <form
              onSubmit={handleConfirmCreate}
              onPointerDown={(e) => e.stopPropagation()}
              className={`absolute top-3 left-1/2 -translate-x-1/2 z-20 w-[min(440px,calc(100%-24px))] h-9 px-2.5 rounded-xl border shadow-lg flex items-center gap-2 ${
                isBlackSurface
                  ? 'bg-white dark:bg-[#0B0B0D] border-zinc-200 dark:border-white/[0.14]'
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

          {/* Compact Bottom-Right Canvas Controls */}
          <div
            className={`absolute right-3 bottom-3 inline-flex items-center h-7 rounded-lg border overflow-hidden shadow-sm ${
              isBlackSurface
                ? 'bg-white/95 dark:bg-[#0B0B0D]/95 border-zinc-200 dark:border-white/[0.1]'
                : 'bg-white/95 dark:bg-zinc-900/95 border-zinc-200 dark:border-zinc-800'
            }`}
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
                className="h-full px-2 text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.08] border-r border-zinc-200 dark:border-white/[0.08] cursor-pointer"
              >
                {allDirsCollapsed ? (
                  <ChevronsUpDown className="w-3.5 h-3.5" />
                ) : (
                  <ChevronsDownUp className="w-3.5 h-3.5" />
                )}
              </button>
            )}
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.24, Number((z - 0.14).toFixed(2))))}
              title="Zoom out"
              aria-label="Zoom out"
              className="h-full px-2 text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.08] cursor-pointer"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="px-2 text-[11px] font-mono tabular-nums text-zinc-600 dark:text-zinc-300 border-x border-zinc-200 dark:border-white/[0.08] whitespace-nowrap">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2.2, Number((z + 0.14).toFixed(2))))}
              title="Zoom in"
              aria-label="Zoom in"
              className="h-full px-2 text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.08] cursor-pointer"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleFitToScreen}
              title="Fit tree to view"
              aria-label="Fit tree to view"
              className="h-full px-2 text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.08] border-l border-zinc-200 dark:border-white/[0.08] cursor-pointer"
            >
              <Scan className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
