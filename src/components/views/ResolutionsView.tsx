"use client";

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";
import {
  ArrowUpRight,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Gift,
  GitBranch,
  Hand,
  Lightbulb,
  Link2,
  List,
  Loader2,
  Map as MapIcon,
  Maximize2,
  Minus,
  MousePointer2,
  Palette,
  Plus,
  Redo2,
  RefreshCw,
  Sparkles,
  Target,
  Trash2,
  Undo2,
  Unlink,
  Wallet,
  X,
} from "lucide-react";
import { useTony } from "@/context/TonyContext";
import { useTheme } from "@/context/ThemeContext";
import type {
  ResolutionBoard,
  ResolutionEdge,
  ResolutionNode,
  SavingsGoal,
  TaskItem,
} from "@/types/domain";
import {
  combineResolutionNotes,
  DEFAULT_MAIN_HEX,
  DEFAULT_SUB_HEX,
  getReadableAccentText,
  hexToRgba,
  isValidHex,
  resolveNodeHex,
  splitResolutionNotes,
} from "@/lib/resolutions/helpers";
import {
  exactNodeRect,
  findNearestFreeSpot,
  hasCollision,
  normalizeNodeRect,
} from "@/lib/resolutions/layout";

// Limite mínimo seguro para que nenhum botão dentro do balão salte para fora
const MIN_NODE_W = 196;
const MIN_NODE_H = 132;

const SIZE_PRESETS = {
  P: { width: 204, height: 136 },
  M: { width: 280, height: 164 },
  G: { width: 380, height: 220 },
} as const;

// --- Persistência do histórico de cores usadas nos mapas (hydration-safe) ---
const COLOR_HISTORY_KEY = "tonyboy_resolution_color_history";
const colorHistoryListeners = new Set<() => void>();
let cachedRawHistory: string | null = null;
let cachedParsedHistory: string[] = [];
const EMPTY_HISTORY: string[] = [];

function subscribeColorHistory(cb: () => void) {
  colorHistoryListeners.add(cb);
  return () => {
    colorHistoryListeners.delete(cb);
  };
}

function getColorHistorySnapshot(): string[] {
  if (typeof window === "undefined") return EMPTY_HISTORY;
  const raw = window.localStorage.getItem(COLOR_HISTORY_KEY);
  if (raw === cachedRawHistory) return cachedParsedHistory;
  cachedRawHistory = raw;
  try {
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    cachedParsedHistory = Array.isArray(parsed)
      ? parsed.filter((c): c is string => typeof c === "string" && isValidHex(c))
      : [];
  } catch {
    cachedParsedHistory = [];
  }
  return cachedParsedHistory;
}

function getServerColorHistory(): string[] {
  return EMPTY_HISTORY;
}

function recordColorInHistory(hex: string) {
  if (typeof window === "undefined") return;
  const normalized = resolveNodeHex(hex);
  const current = getColorHistorySnapshot();
  const next = [normalized, ...current.filter((c) => c !== normalized)].slice(
    0,
    24
  );
  const serialized = JSON.stringify(next);
  window.localStorage.setItem(COLOR_HISTORY_KEY, serialized);
  cachedRawHistory = serialized;
  cachedParsedHistory = next;
  colorHistoryListeners.forEach((cb) => cb());
}

/**
 * Calcula o tamanho de fonte proporcional às dimensões reais do balão,
 * sem limite máximo artificial (cresce livremente conforme o card aumenta).
 */
function computeBubbleTypography(
  width: number,
  height: number,
  title: string,
  hasProgress: boolean
) {
  const pad = Math.max(
    10,
    Math.min(28, Math.round(Math.min(width, height) * 0.065))
  );
  const topBarH = 26;
  const bottomBarH = hasProgress ? 34 : 26;
  const availW = Math.max(100, width - pad * 2 - 8);
  const availH = Math.max(32, height - topBarH - bottomBarH - pad * 2 - 8);

  const charCount = Math.max(6, title.trim().length);
  const words = title.trim().split(/\s+/).filter(Boolean);
  const longestWord = Math.max(4, ...words.map((w) => w.length));

  const areaBased = Math.sqrt((availW * availH) / (charCount * 1.45));
  const maxByHeight = availH * 0.68;
  const maxByWord = availW / (longestWord * 0.62);

  const titleFontSize = Math.max(
    9,
    Math.round(Math.min(areaBased, maxByHeight, maxByWord) * 10) / 10
  );
  const notesFontSize = Math.max(
    9,
    Math.round(Math.min(titleFontSize * 0.48, availH * 0.16) * 10) / 10
  );
  const showNotes = availH >= 86 && width >= 225;

  return { pad, titleFontSize, notesFontSize, showNotes };
}

type DragState =
  | {
      mode: "pan";
      startX: number;
      startY: number;
      origPanX: number;
      origPanY: number;
    }
  | {
      mode: "marquee";
      startScreenX: number;
      startScreenY: number;
      baseSelection: string[];
    }
  | {
      mode: "move";
      startX: number;
      startY: number;
      items: Array<{ id: string; origX: number; origY: number }>;
      moved: boolean;
      clickedNodeId: string;
      wasMultiSelected: boolean;
    }
  | {
      mode: "resize";
      startX: number;
      startY: number;
      items: Array<{ id: string; origW: number; origH: number }>;
    };

function getAncestors(
  targetId: string,
  edges: ResolutionEdge[]
): Set<string> {
  const visited = new Set<string>();
  const stack = [targetId];
  while (stack.length > 0) {
    const curr = stack.pop()!;
    for (const e of edges) {
      if (e.targetNodeId === curr && !visited.has(e.sourceNodeId)) {
        visited.add(e.sourceNodeId);
        stack.push(e.sourceNodeId);
      }
    }
  }
  return visited;
}

function formatBRLCompact(v: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    maximumFractionDigits: v % 1 === 0 ? 0 : 2,
  }).format(v);
}

interface RoutePreviewStep {
  key: string;
  selected: boolean;
  title: string;
  notes: string;
  category: string;
}

interface HistoryEntry {
  label: string;
  before: Array<{ id: string; patch: Partial<ResolutionNode> }>;
  after: Array<{ id: string; patch: Partial<ResolutionNode> }>;
}

export function ResolutionsView() {
  const {
    data,
    patchData,
    toggleResolutionNodeOptimistic,
    deleteWithUndo,
    setActiveTab,
  } = useTony();
  const { theme } = useTheme();
  const isDark = theme === "dark";

  const boards = useMemo(
    () => data?.resolutionBoards ?? [],
    [data?.resolutionBoards]
  );
  const allNodes = useMemo(
    () => data?.resolutionNodes ?? [],
    [data?.resolutionNodes]
  );
  const allEdges = useMemo(
    () => data?.resolutionEdges ?? [],
    [data?.resolutionEdges]
  );
  const savingsGoals = useMemo(
    () => data?.savingsGoals ?? [],
    [data?.savingsGoals]
  );
  const savingsGoalsById = useMemo(() => {
    const map = new Map<string, SavingsGoal>();
    for (const g of savingsGoals) map.set(g.id, g);
    return map;
  }, [savingsGoals]);
  const taskTitlesLower = useMemo(
    () =>
      new Set(
        (data?.tasks ?? []).map((t) => t.title.trim().toLowerCase())
      ),
    [data?.tasks]
  );

  const savedColorHistory = useSyncExternalStore(
    subscribeColorHistory,
    getColorHistorySnapshot,
    getServerColorHistory
  );

  // Histórico combinado: cores salvas localmente + todas as cores usadas em qualquer mapa
  const mapColorHistory = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const hex of savedColorHistory) {
      const norm = resolveNodeHex(hex);
      if (!seen.has(norm)) {
        seen.add(norm);
        list.push(norm);
      }
    }
    for (const node of allNodes) {
      const norm = resolveNodeHex(node.color);
      if (!seen.has(norm)) {
        seen.add(norm);
        list.push(norm);
      }
    }
    return list;
  }, [savedColorHistory, allNodes]);

  const [selectedBoardId, setSelectedBoardId] = useState<string | null>(null);
  const activeBoard =
    boards.find((b) => b.id === selectedBoardId) ?? boards[0] ?? null;

  const [viewMode, setViewMode] = useState<"canvas" | "list">("canvas");
  const [toolMode, setToolMode] = useState<"pan" | "select">("pan");
  const [pan, setPan] = useState({ x: 40, y: 40 });
  const [zoom, setZoom] = useState(1);

  // Caixa de seleção estilo Windows (coordenadas relativas ao canvas)
  const [marquee, setMarquee] = useState<{
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  } | null>(null);

  // Local smooth overrides while dragging/resizing/picking color
  const [liveOverrides, setLiveOverrides] = useState<
    Record<
      string,
      {
        x?: number;
        y?: number;
        width?: number;
        height?: number;
        color?: string;
      }
    >
  >({});

  const canvasRef = useRef<HTMLDivElement | null>(null);
  const panRef = useRef(pan);
  const zoomRef = useRef(zoom);
  const allNodesRef = useRef(allNodes);
  const historyPastRef = useRef<HistoryEntry[]>([]);
  const historyFutureRef = useRef<HistoryEntry[]>([]);
  const [historyCounts, setHistoryCounts] = useState({ past: 0, future: 0 });
  const [routePreview, setRoutePreview] = useState<{
    parentNode: ResolutionNode;
    layout: "chain" | "star";
    steps: RoutePreviewStep[];
    submitting: boolean;
  } | null>(null);
  const altUsedForZoomRef = useRef(false);
  const pinchRef = useRef<{
    startDist: number;
    startZoom: number;
    worldX: number;
    worldY: number;
  } | null>(null);
  const pinchingActiveRef = useRef(false);
  const [isDraggingNode, setIsDraggingNode] = useState(false);
  const [confirmDeleteBoard, setConfirmDeleteBoard] =
    useState<ResolutionBoard | null>(null);
  const [returningNodeIds, setReturningNodeIds] = useState<string[]>([]);
  const [collidingNodeIds, setCollidingNodeIds] = useState<string[]>([]);
  const [collisionNotice, setCollisionNotice] = useState<string | null>(null);
  const returnTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const collisionNoticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null
  );
  const dragRef = useRef<DragState | null>(null);
  const colorSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bulkUndoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    allNodesRef.current = allNodes;
  }, [allNodes]);

  useEffect(() => {
    panRef.current = pan;
  }, [pan]);

  useEffect(() => {
    zoomRef.current = zoom;
  }, [zoom]);

  // Zoom do mapa exclusivamente com Alt + Scroll (listener nativo non-passive para nunca dar zoom no navegador)
  useEffect(() => {
    const el = canvasRef.current;
    if (!el || viewMode !== "canvas") return;

    const onWheel = (e: WheelEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      altUsedForZoomRef.current = true;

      const oldZoom = zoomRef.current;
      const oldPan = panRef.current;
      const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
      const nextZoom = Math.min(
        3.0,
        Math.max(0.2, Number((oldZoom * factor).toFixed(2)))
      );
      if (nextZoom === oldZoom) return;

      const rect = el.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const worldX = (mx - oldPan.x) / oldZoom;
      const worldY = (my - oldPan.y) / oldZoom;
      const nextPan = {
        x: Math.round(mx - worldX * nextZoom),
        y: Math.round(my - worldY * nextZoom),
      };

      zoomRef.current = nextZoom;
      panRef.current = nextPan;
      setZoom(nextZoom);
      setPan(nextPan);
    };

    // Evita que soltar a tecla Alt no Windows leve o foco para a barra de menu do navegador
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === "Alt" && altUsedForZoomRef.current) {
        e.preventDefault();
        altUsedForZoomRef.current = false;
      }
    };

    // Pinça com 2 dedos no celular/tablet (zoom ancorado no ponto médio + pan suave)
    const startPinch = (touches: TouchList) => {
      const t1 = touches[0];
      const t2 = touches[1];
      const dist = Math.hypot(
        t2.clientX - t1.clientX,
        t2.clientY - t1.clientY
      );
      if (dist < 4) return;
      const rect = el.getBoundingClientRect();
      const midX = (t1.clientX + t2.clientX) / 2 - rect.left;
      const midY = (t1.clientY + t2.clientY) / 2 - rect.top;
      const curZoom = zoomRef.current;
      const curPan = panRef.current;

      // Cancela qualquer arrasto/seleção de 1 dedo que tenha começado antes do 2º dedo encostar
      if (dragRef.current) {
        dragRef.current = null;
        setIsDraggingNode(false);
        setMarquee(null);
        setLiveOverrides({});
      }

      pinchingActiveRef.current = true;
      pinchRef.current = {
        startDist: dist,
        startZoom: curZoom,
        worldX: (midX - curPan.x) / curZoom,
        worldY: (midY - curPan.y) / curZoom,
      };
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length >= 2) {
        e.preventDefault();
        startPinch(e.touches);
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length >= 2) {
        e.preventDefault();
        if (!pinchRef.current) {
          startPinch(e.touches);
          return;
        }
        const t1 = e.touches[0];
        const t2 = e.touches[1];
        const dist = Math.hypot(
          t2.clientX - t1.clientX,
          t2.clientY - t1.clientY
        );
        if (dist < 4) return;

        const { startDist, startZoom, worldX, worldY } = pinchRef.current;
        const nextZoom = Math.min(
          3.0,
          Math.max(0.2, Number((startZoom * (dist / startDist)).toFixed(3)))
        );

        const rect = el.getBoundingClientRect();
        const midX = (t1.clientX + t2.clientX) / 2 - rect.left;
        const midY = (t1.clientY + t2.clientY) / 2 - rect.top;
        const nextPan = {
          x: Math.round(midX - worldX * nextZoom),
          y: Math.round(midY - worldY * nextZoom),
        };

        zoomRef.current = nextZoom;
        panRef.current = nextPan;
        setZoom(nextZoom);
        setPan(nextPan);
      }
    };

    const onTouchEndOrCancel = (e: TouchEvent) => {
      if (e.touches.length < 2) {
        pinchRef.current = null;
      }
      if (e.touches.length === 0) {
        pinchingActiveRef.current = false;
      }
    };

    // Evita zoom de página no Safari iOS durante pinça sobre o mapa
    const onGesture = (e: Event) => {
      e.preventDefault();
    };

    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("touchstart", onTouchStart, { passive: false });
    el.addEventListener("touchmove", onTouchMove, { passive: false });
    el.addEventListener("touchend", onTouchEndOrCancel);
    el.addEventListener("touchcancel", onTouchEndOrCancel);
    el.addEventListener("gesturestart", onGesture, { passive: false });
    el.addEventListener("gesturechange", onGesture, { passive: false });
    window.addEventListener("keyup", onKeyUp);
    return () => {
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("touchstart", onTouchStart);
      el.removeEventListener("touchmove", onTouchMove);
      el.removeEventListener("touchend", onTouchEndOrCancel);
      el.removeEventListener("touchcancel", onTouchEndOrCancel);
      el.removeEventListener("gesturestart", onGesture);
      el.removeEventListener("gesturechange", onGesture);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [viewMode, activeBoard?.id]);

  const [selectedNodeIds, setSelectedNodeIds] = useState<string[]>([]);
  const [connectingFromId, setConnectingFromId] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkUndo, setBulkUndo] = useState<{
    nodes: ResolutionNode[];
    edges: ResolutionEdge[];
  } | null>(null);

  // Board creation & collapsible top bar
  const [creatingBoard, setCreatingBoard] = useState(false);
  const [newBoardTitle, setNewBoardTitle] = useState("");
  const [toolbarCollapsed, setToolbarCollapsed] = useState(false);

  // Quick node creation bar
  const [creatingNodeKind, setCreatingNodeKind] = useState<
    "main" | "sub" | null
  >(null);
  const [newNodeTitle, setNewNodeTitle] = useState("");
  const [newNodeCategory, setNewNodeCategory] = useState("Pessoal");
  const [newNodeColor, setNewNodeColor] = useState(DEFAULT_MAIN_HEX);

  // AI route & sub-goal tips feedback
  const [generatingForId, setGeneratingForId] = useState<string | null>(null);
  const [generatingTipForId, setGeneratingTipForId] = useState<string | null>(
    null
  );
  const [expandedListTips, setExpandedListTips] = useState<
    Record<string, boolean>
  >({});
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const boardNodes = useMemo(() => {
    if (!activeBoard) return [];
    return allNodes
      .filter((n) => n.boardId === activeBoard.id)
      .map((n) => {
        const ov = liveOverrides[n.id];
        const rawW = ov?.width ?? n.width;
        const rawH = ov?.height ?? n.height;
        return {
          ...n,
          x: ov?.x ?? n.x,
          y: ov?.y ?? n.y,
          width: Math.max(MIN_NODE_W, rawW),
          height: Math.max(MIN_NODE_H, rawH),
          color: ov?.color ?? n.color,
        };
      });
  }, [allNodes, activeBoard, liveOverrides]);

  const boardEdges = useMemo(() => {
    if (!activeBoard) return [];
    return allEdges.filter((e) => e.boardId === activeBoard.id);
  }, [allEdges, activeBoard]);

  const selectedSet = useMemo(
    () => new Set(selectedNodeIds),
    [selectedNodeIds]
  );

  const selectedNodes = useMemo(
    () => boardNodes.filter((n) => selectedSet.has(n.id)),
    [boardNodes, selectedSet]
  );

  // O painel lateral abre quando exatamente 1 card está selecionado
  const selectedNode =
    selectedNodes.length === 1 ? selectedNodes[0] : null;

  // Progress stats per node & board summary
  const boardStats = useMemo(() => {
    const total = boardNodes.length;
    const completed = boardNodes.filter((n) => n.completed).length;
    const pct = total > 0 ? Math.round((completed / total) * 100) : 0;

    const nodeById = new Map(boardNodes.map((n) => [n.id, n]));
    const nextStepIds = new Set<string>();
    for (const node of boardNodes) {
      if (node.completed || node.kind !== "sub") continue;
      const incoming = boardEdges.filter((e) => e.targetNodeId === node.id);
      const allPrereqsDone = incoming.every(
        (e) => nodeById.get(e.sourceNodeId)?.completed
      );
      if (allPrereqsDone) nextStepIds.add(node.id);
    }

    const progressByMain = new Map<
      string,
      { done: number; total: number; pct: number }
    >();
    for (const node of boardNodes) {
      if (node.kind !== "main") continue;
      const anc = getAncestors(node.id, boardEdges);
      if (anc.size === 0) continue;
      let done = 0;
      for (const id of anc) {
        if (nodeById.get(id)?.completed) done++;
      }
      progressByMain.set(node.id, {
        done,
        total: anc.size,
        pct: Math.round((done / anc.size) * 100),
      });
    }

    return { total, completed, pct, nextStepIds, progressByMain };
  }, [boardNodes, boardEdges]);

  const notify = useCallback((msg: string) => {
    setFeedbackMsg(msg);
    setTimeout(() => {
      setFeedbackMsg((curr) => (curr === msg ? null : curr));
    }, 3000);
  }, []);

  const toggleNodeSelection = useCallback((nodeId: string) => {
    setSelectedNodeIds((prev) =>
      prev.includes(nodeId)
        ? prev.filter((id) => id !== nodeId)
        : [...prev, nodeId]
    );
  }, []);

  // --- Handlers: Boards ---
  const handleCreateBoard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBoardTitle.trim()) return;
    setErrorMsg(null);
    const res = await fetch("/api/resolutions/boards", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: newBoardTitle.trim() }),
    });
    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      setErrorMsg(j.error || "Não foi possível criar o quadro agora.");
      return;
    }
    const created = (await res.json()) as ResolutionBoard;
    setNewBoardTitle("");
    setCreatingBoard(false);
    setSelectedBoardId(created.id);
    patchData((prev) => ({
      ...prev,
      resolutionBoards: [...prev.resolutionBoards, created],
    }));
  };

  const handleDeleteBoard = async (boardId: string) => {
    const prevBoards = boards;
    const prevNodes = allNodes;
    const prevEdges = allEdges;
    setSelectedBoardId(null);
    setSelectedNodeIds([]);
    patchData((prev) => ({
      ...prev,
      resolutionBoards: prev.resolutionBoards.filter((b) => b.id !== boardId),
      resolutionNodes: prev.resolutionNodes.filter((n) => n.boardId !== boardId),
      resolutionEdges: prev.resolutionEdges.filter((e) => e.boardId !== boardId),
    }));
    const res = await fetch(`/api/resolutions/boards/${boardId}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      patchData((prev) => ({
        ...prev,
        resolutionBoards: prevBoards,
        resolutionNodes: prevNodes,
        resolutionEdges: prevEdges,
      }));
    }
  };

  // --- Handlers: Nodes ---
  const handleCreateNode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBoard || !newNodeTitle.trim() || !creatingNodeKind) return;
    setErrorMsg(null);

    const normalizedHex = resolveNodeHex(newNodeColor);
    recordColorInHistory(normalizedHex);

    const initSize =
      creatingNodeKind === "main" ? SIZE_PRESETS.M : { width: 252, height: 156 };
    const prefX = Math.max(48, Math.round((140 - pan.x) / zoom));
    const prefY = Math.max(48, Math.round((120 - pan.y) / zoom));
    const occupied = boardNodes.map((n) => normalizeNodeRect(n));
    const { x, y } = findNearestFreeSpot(
      prefX,
      prefY,
      initSize.width,
      initSize.height,
      occupied
    );

    const res = await fetch("/api/resolutions/nodes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        boardId: activeBoard.id,
        title: newNodeTitle.trim(),
        kind: creatingNodeKind,
        category: newNodeCategory.trim() || "Pessoal",
        color: normalizedHex,
        x,
        y,
        width: initSize.width,
        height: initSize.height,
      }),
    });
    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      setErrorMsg(j.error || "Não foi possível criar a meta agora.");
      return;
    }
    const created = (await res.json()) as ResolutionNode;
    setNewNodeTitle("");
    setCreatingNodeKind(null);
    setSelectedNodeIds([created.id]);
    patchData((prev) => ({
      ...prev,
      resolutionNodes: [...prev.resolutionNodes, created],
    }));
  };

  const pushHistory = useCallback((entry: HistoryEntry) => {
    if (entry.before.length === 0 || entry.after.length === 0) return;
    historyPastRef.current = [...historyPastRef.current.slice(-29), entry];
    historyFutureRef.current = [];
    setHistoryCounts({
      past: historyPastRef.current.length,
      future: 0,
    });
  }, []);

  const patchNodesBatch = useCallback(
    async (
      updates: Array<{ id: string; patch: Partial<ResolutionNode> }>,
      options?: { skipHistory?: boolean; historyLabel?: string }
    ) => {
      if (updates.length === 0) return;

      const beforeSnapshot: Array<{ id: string; patch: Partial<ResolutionNode> }> =
        [];
      for (const u of updates) {
        const prevNode = allNodesRef.current.find((n) => n.id === u.id);
        if (!prevNode) continue;
        const prevPatch: Partial<ResolutionNode> = {};
        for (const key of Object.keys(u.patch) as Array<keyof ResolutionNode>) {
          (prevPatch as Record<string, unknown>)[key] = prevNode[key];
        }
        beforeSnapshot.push({ id: u.id, patch: prevPatch });
      }

      if (!options?.skipHistory && beforeSnapshot.length > 0) {
        pushHistory({
          label: options?.historyLabel ?? "Alteração no mapa",
          before: beforeSnapshot,
          after: updates,
        });
      }

      const patchMap = new Map(updates.map((u) => [u.id, u.patch]));
      patchData((prev) => ({
        ...prev,
        resolutionNodes: prev.resolutionNodes.map((n) => {
          const p = patchMap.get(n.id);
          return p ? { ...n, ...p } : n;
        }),
      }));

      try {
        const responses = await Promise.all(
          updates.map(({ id, patch }) =>
            fetch(`/api/resolutions/nodes/${id}`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(patch),
            })
          )
        );
        if (responses.some((r) => !r.ok)) {
          throw new Error("Patch failed");
        }
      } catch {
        const rollbackMap = new Map(beforeSnapshot.map((b) => [b.id, b.patch]));
        patchData((prev) => ({
          ...prev,
          resolutionNodes: prev.resolutionNodes.map((n) => {
            const p = rollbackMap.get(n.id);
            return p ? { ...n, ...p } : n;
          }),
        }));
      }
    },
    [patchData, pushHistory]
  );

  const patchNode = useCallback(
    async (
      id: string,
      patch: Partial<ResolutionNode>,
      options?: { skipHistory?: boolean; historyLabel?: string }
    ) => {
      await patchNodesBatch([{ id, patch }], options);
    },
    [patchNodesBatch]
  );

  const handleUndoHistory = useCallback(async () => {
    const entry = historyPastRef.current.pop();
    if (!entry) return;
    historyFutureRef.current.push(entry);
    setHistoryCounts({
      past: historyPastRef.current.length,
      future: historyFutureRef.current.length,
    });
    await patchNodesBatch(entry.before, { skipHistory: true });
    notify(`Desfeito: ${entry.label}`);
  }, [patchNodesBatch, notify]);

  const handleRedoHistory = useCallback(async () => {
    const entry = historyFutureRef.current.pop();
    if (!entry) return;
    historyPastRef.current.push(entry);
    setHistoryCounts({
      past: historyPastRef.current.length,
      future: historyFutureRef.current.length,
    });
    await patchNodesBatch(entry.after, { skipHistory: true });
    notify(`Refeito: ${entry.label}`);
  }, [patchNodesBatch, notify]);

  // Atualiza cor em tempo real em 1 ou vários balões com debounce suave
  const handlePickColorForNodes = useCallback(
    (nodeIds: string[], hexValue: string, immediate = false) => {
      if (nodeIds.length === 0) return;
      const normalized = resolveNodeHex(hexValue);

      setLiveOverrides((prev) => {
        const next = { ...prev };
        for (const id of nodeIds) {
          next[id] = { ...next[id], color: normalized };
        }
        return next;
      });

      if (colorSaveTimerRef.current) {
        clearTimeout(colorSaveTimerRef.current);
      }

      const commit = () => {
        recordColorInHistory(normalized);
        void patchNodesBatch(
          nodeIds.map((id) => ({ id, patch: { color: normalized } }))
        ).then(() => {
          setLiveOverrides((prev) => {
            const next = { ...prev };
            for (const id of nodeIds) {
              const curr = next[id];
              if (!curr) continue;
              const entry = { ...curr };
              delete entry.color;
              if (Object.keys(entry).length === 0) {
                delete next[id];
              } else {
                next[id] = entry;
              }
            }
            return next;
          });
        });
      };

      if (immediate) {
        commit();
      } else {
        colorSaveTimerRef.current = setTimeout(commit, 220);
      }
    },
    [patchNodesBatch]
  );

  // --- Bulk Actions ---
  const handleBulkSizePreset = useCallback(
    async (preset: "P" | "M" | "G") => {
      if (selectedNodes.length === 0) return;
      const dims = SIZE_PRESETS[preset];
      setBulkBusy(true);
      try {
        await patchNodesBatch(
          selectedNodes.map((n) => ({ id: n.id, patch: dims }))
        );
        notify(
          `${selectedNodes.length} balões ajustados para tamanho ${preset}.`
        );
      } finally {
        setBulkBusy(false);
      }
    },
    [selectedNodes, patchNodesBatch, notify]
  );

  const handleBulkToggleComplete = useCallback(async () => {
    if (selectedNodes.length === 0) return;
    const allCompleted = selectedNodes.every((n) => n.completed);
    const nextState = !allCompleted;
    setBulkBusy(true);
    try {
      await patchNodesBatch(
        selectedNodes.map((n) => ({
          id: n.id,
          patch: { completed: nextState },
        }))
      );
      notify(
        nextState
          ? `${selectedNodes.length} metas concluídas!`
          : `${selectedNodes.length} metas reabertas.`
      );
    } finally {
      setBulkBusy(false);
    }
  }, [selectedNodes, patchNodesBatch, notify]);

  const handleBulkDelete = useCallback(async () => {
    if (selectedNodes.length === 0) return;

    // Para 1 card, usa o toast global de Desfazer de 10s
    if (selectedNodes.length === 1) {
      const target = selectedNodes[0];
      setSelectedNodeIds([]);
      void deleteWithUndo({ type: "resolution_node", item: target });
      return;
    }

    // Para vários cards, apaga em lote e oferece Desfazer por 10s (restaurando cards e setas)
    const nodesSnapshot = [...selectedNodes];
    const deletedIdSet = new Set(nodesSnapshot.map((n) => n.id));
    const edgesSnapshot = boardEdges.filter(
      (e) =>
        deletedIdSet.has(e.sourceNodeId) || deletedIdSet.has(e.targetNodeId)
    );

    setSelectedNodeIds([]);
    setBulkBusy(true);
    patchData((prev) => ({
      ...prev,
      resolutionNodes: prev.resolutionNodes.filter(
        (n) => !deletedIdSet.has(n.id)
      ),
      resolutionEdges: prev.resolutionEdges.filter(
        (e) =>
          !deletedIdSet.has(e.sourceNodeId) && !deletedIdSet.has(e.targetNodeId)
      ),
    }));
    try {
      await Promise.all(
        nodesSnapshot.map((n) =>
          fetch(`/api/resolutions/nodes/${n.id}`, { method: "DELETE" })
        )
      );

      if (bulkUndoTimerRef.current) {
        clearTimeout(bulkUndoTimerRef.current);
      }
      setBulkUndo({ nodes: nodesSnapshot, edges: edgesSnapshot });
      bulkUndoTimerRef.current = setTimeout(() => {
        setBulkUndo(null);
      }, 10000);
    } finally {
      setBulkBusy(false);
    }
  }, [selectedNodes, boardEdges, deleteWithUndo, patchData]);

  const handleUndoBulkDelete = useCallback(async () => {
    if (!bulkUndo) return;
    const snapshot = bulkUndo;
    if (bulkUndoTimerRef.current) {
      clearTimeout(bulkUndoTimerRef.current);
    }
    setBulkUndo(null);
    setBulkBusy(true);
    try {
      const idMap = new Map<string, string>();
      const recreatedNodes: ResolutionNode[] = [];
      for (const n of snapshot.nodes) {
        const res = await fetch("/api/resolutions/nodes", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            boardId: n.boardId,
            title: n.title,
            notes: n.notes,
            kind: n.kind,
            category: n.category,
            color: n.color,
            x: n.x,
            y: n.y,
            width: n.width,
            height: n.height,
            completed: n.completed,
          }),
        });
        if (res.ok) {
          const recreated = (await res.json()) as ResolutionNode;
          idMap.set(n.id, recreated.id);
          recreatedNodes.push(recreated);
        }
      }

      // Reconecta setas originais entre os nós restaurados e os que permaneceram no quadro
      const recreatedEdges: ResolutionEdge[] = [];
      await Promise.all(
        snapshot.edges.map(async (e) => {
          const srcId = idMap.get(e.sourceNodeId) ?? e.sourceNodeId;
          const tgtId = idMap.get(e.targetNodeId) ?? e.targetNodeId;
          const res = await fetch("/api/resolutions/edges", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              boardId: e.boardId,
              sourceNodeId: srcId,
              targetNodeId: tgtId,
            }),
          });
          if (res.ok) {
            const edge = (await res.json()) as ResolutionEdge;
            recreatedEdges.push(edge);
          }
        })
      );

      patchData((prev) => ({
        ...prev,
        resolutionNodes: [...prev.resolutionNodes, ...recreatedNodes],
        resolutionEdges: [...prev.resolutionEdges, ...recreatedEdges],
      }));
      setSelectedNodeIds(Array.from(idMap.values()));
      notify(`${snapshot.nodes.length} balões restaurados!`);
    } finally {
      setBulkBusy(false);
    }
  }, [bulkUndo, patchData, notify]);

  // Atalhos de teclado (Ctrl+Z, Ctrl+Y, Delete, Escape, H = Mão, V = Seleção)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) {
          void handleRedoHistory();
        } else {
          void handleUndoHistory();
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        void handleRedoHistory();
        return;
      }

      if (e.key === "Escape") {
        setRoutePreview(null);
        setSelectedNodeIds([]);
        setConnectingFromId(null);
        setMarquee(null);
      } else if (
        (e.key === "Delete" || e.key === "Backspace") &&
        viewMode === "canvas" &&
        selectedNodes.length > 0
      ) {
        e.preventDefault();
        void handleBulkDelete();
      } else if (e.key === "v" || e.key === "V") {
        setToolMode("select");
      } else if (e.key === "h" || e.key === "H") {
        setToolMode("pan");
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    viewMode,
    selectedNodes.length,
    handleBulkDelete,
    handleUndoHistory,
    handleRedoHistory,
  ]);

  // --- Handlers: Edges ---
  const handleConnectTo = async (targetId: string) => {
    if (!activeBoard || !connectingFromId || connectingFromId === targetId) {
      setConnectingFromId(null);
      return;
    }
    const res = await fetch("/api/resolutions/edges", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        boardId: activeBoard.id,
        sourceNodeId: connectingFromId,
        targetNodeId: targetId,
      }),
    });
    setConnectingFromId(null);
    if (res.ok) {
      const createdEdge = (await res.json()) as ResolutionEdge;
      patchData((prev) => ({
        ...prev,
        resolutionEdges: [...prev.resolutionEdges, createdEdge],
      }));
      notify("Seta conectada na rota!");
    }
  };

  const handleDeleteEdge = async (edgeId: string) => {
    const prevEdges = allEdges;
    patchData((prev) => ({
      ...prev,
      resolutionEdges: prev.resolutionEdges.filter((e) => e.id !== edgeId),
    }));
    const res = await fetch(`/api/resolutions/edges/${edgeId}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      patchData((prev) => ({ ...prev, resolutionEdges: prevEdges }));
    }
  };

  // --- AI Route Generator (com prévia editável antes de desenhar no mapa) ---
  const handleGenerateRoute = async (
    node: ResolutionNode,
    layout: "chain" | "star"
  ) => {
    if (!activeBoard) return;
    setGeneratingForId(node.id);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/resolutions/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          boardId: activeBoard.id,
          parentNodeId: node.id,
          layout,
          previewOnly: true,
        }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error || "Erro ao gerar rota com o Ciro");
      }
      const json = (await res.json()) as {
        steps?: Array<{ title: string; notes: string; category: string }>;
      };
      const steps: RoutePreviewStep[] = (json.steps ?? []).map((s, idx) => ({
        key: `${Date.now()}-${idx}`,
        selected: true,
        title: s.title,
        notes: s.notes,
        category: s.category || node.category,
      }));
      setRoutePreview({
        parentNode: node,
        layout,
        steps,
        submitting: false,
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Erro ao gerar sub-metas"
      );
    } finally {
      setGeneratingForId(null);
    }
  };

  const handleConfirmRoutePreview = async () => {
    if (!activeBoard || !routePreview) return;
    const approved = routePreview.steps
      .filter((s) => s.selected && s.title.trim())
      .map((s) => ({
        title: s.title.trim(),
        notes: s.notes.trim(),
        category: s.category.trim() || routePreview.parentNode.category,
      }));
    if (approved.length === 0) return;

    setRoutePreview((prev) => (prev ? { ...prev, submitting: true } : null));
    setErrorMsg(null);
    try {
      const res = await fetch("/api/resolutions/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          boardId: activeBoard.id,
          parentNodeId: routePreview.parentNode.id,
          layout: routePreview.layout,
          steps: approved,
        }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error || "Erro ao desenhar rota no mapa");
      }
      const created = (await res.json().catch(() => ({}))) as {
        nodes?: ResolutionNode[];
        edges?: ResolutionEdge[];
      };
      const parentForFrame = routePreview.parentNode;
      setRoutePreview(null);
      setSelectedNodeIds([]);
      if (created.nodes?.length || created.edges?.length) {
        patchData((prev) => ({
          ...prev,
          resolutionNodes: [...prev.resolutionNodes, ...(created.nodes ?? [])],
          resolutionEdges: [...prev.resolutionEdges, ...(created.edges ?? [])],
        }));
      }
      notify(`${approved.length} passos desenhados no mapa pelo Ciro!`);

      const canvasEl = canvasRef.current;
      const cluster = [parentForFrame, ...(created.nodes ?? [])];
      if (canvasEl && cluster.length > 1) {
        const rect = canvasEl.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          const minX = Math.min(...cluster.map((n) => n.x));
          const minY = Math.min(...cluster.map((n) => n.y));
          const maxX = Math.max(...cluster.map((n) => n.x + n.width));
          const maxY = Math.max(...cluster.map((n) => n.y + n.height));
          const boxW = Math.max(1, maxX - minX);
          const boxH = Math.max(1, maxY - minY);
          const pad = 36;
          const fitZoom = Math.min(
            0.95,
            Math.max(
              0.35,
              Math.min(
                (rect.width - pad * 2) / boxW,
                (rect.height - pad * 2) / boxH
              )
            )
          );
          const cx = (minX + maxX) / 2;
          const cy = (minY + maxY) / 2;
          setZoom(Number(fitZoom.toFixed(2)));
          setPan({
            x: Math.round(rect.width / 2 - cx * fitZoom),
            y: Math.round(rect.height / 2 - cy * fitZoom),
          });
        }
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Erro ao criar passos da rota"
      );
      setRoutePreview((prev) => (prev ? { ...prev, submitting: false } : null));
    }
  };

  // --- AI Tips Generator (somente sub-metas) ---
  const handleGenerateSubTips = async (node: ResolutionNode) => {
    if (node.kind !== "sub") return;
    setGeneratingTipForId(node.id);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/resolutions/tip", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nodeId: node.id }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error || "Erro ao gerar dicas da IA");
      }
      const tipJson = (await res.json().catch(() => ({}))) as {
        node?: ResolutionNode | null;
      };
      if (tipJson.node) {
        const updatedNode = tipJson.node;
        patchData((prev) => ({
          ...prev,
          resolutionNodes: prev.resolutionNodes.map((n) =>
            n.id === updatedNode.id ? updatedNode : n
          ),
        }));
      }
      setExpandedListTips((prev) => ({ ...prev, [node.id]: true }));
      notify("Dicas da IA geradas para esta sub-meta!");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Erro ao gerar dicas");
    } finally {
      setGeneratingTipForId(null);
    }
  };

  // --- Bridge to Tasks / Savings Goals ---
  const handleConvertToTask = async (node: ResolutionNode) => {
    const { userNotes } = splitResolutionNotes(node.notes);
    const res = await fetch("/api/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: node.title,
        description:
          userNotes || `Originado de Resoluções (${activeBoard?.title ?? ""})`,
        priority: node.kind === "main" ? "high" : "medium",
      }),
    });
    if (res.ok) {
      const createdTask = (await res.json()) as TaskItem;
      patchData((prev) => ({
        ...prev,
        tasks: [createdTask, ...prev.tasks],
      }));
    }
    notify(`"${node.title}" enviada para a Agenda!`);
  };

  const handleConvertToGoal = async (node: ResolutionNode) => {
    const res = await fetch("/api/goals", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: node.title,
        scope: "personal",
        targetAmount: 1000,
      }),
    });
    if (res.ok) {
      const createdGoal = (await res.json()) as SavingsGoal;
      if (createdGoal?.id) {
        patchData((prev) => ({
          ...prev,
          savingsGoals: [...prev.savingsGoals, createdGoal],
        }));
        const parsed = splitResolutionNotes(node.notes);
        const combined = combineResolutionNotes(
          parsed.userNotes,
          parsed.aiTips,
          createdGoal.id
        );
        await patchNode(
          node.id,
          { notes: combined },
          { historyLabel: "Vínculo financeiro" }
        );
        notify(`"${node.title}" criada e vinculada a Finanças!`);
        return;
      }
    }
    notify(`"${node.title}" criada em Metas Financeiras!`);
  };

  // --- Pointer Events (Pan / Marquee Select / Group Drag / Group Resize) ---
  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pinchingActiveRef.current || pinchRef.current) return;
    if (e.target !== e.currentTarget) return;
    e.preventDefault();
    if (typeof window !== "undefined") {
      window.getSelection()?.removeAllRanges();
    }
    setConnectingFromId(null);
    e.currentTarget.setPointerCapture(e.pointerId);

    const useMarquee = toolMode === "select" || e.shiftKey;
    if (useMarquee && canvasRef.current) {
      const rect = canvasRef.current.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const additive = toolMode === "select" && e.shiftKey;
      const baseSelection = additive ? [...selectedNodeIds] : [];
      if (!additive) setSelectedNodeIds([]);
      setMarquee({ x1: sx, y1: sy, x2: sx, y2: sy });
      dragRef.current = {
        mode: "marquee",
        startScreenX: sx,
        startScreenY: sy,
        baseSelection,
      };
      return;
    }

    setSelectedNodeIds([]);
    dragRef.current = {
      mode: "pan",
      startX: e.clientX,
      startY: e.clientY,
      origPanX: pan.x,
      origPanY: pan.y,
    };
  };

  const handleNodePointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    node: ResolutionNode
  ) => {
    if (pinchingActiveRef.current || pinchRef.current) return;
    e.stopPropagation();
    e.preventDefault();
    if (typeof window !== "undefined") {
      window.getSelection()?.removeAllRanges();
    }
    if (connectingFromId) {
      void handleConnectTo(node.id);
      return;
    }

    // Shift / Ctrl / Cmd + clique alterna a seleção daquele balão
    if (e.shiftKey || e.ctrlKey || e.metaKey) {
      toggleNodeSelection(node.id);
      return;
    }

    // Se o balão já faz parte da seleção múltipla, arrasta todos juntos
    const wasMultiSelected =
      selectedSet.has(node.id) && selectedNodes.length > 1;
    const dragGroup = wasMultiSelected ? selectedNodes : [node];

    if (returnTimerRef.current) {
      clearTimeout(returnTimerRef.current);
      returnTimerRef.current = null;
    }
    if (returningNodeIds.length > 0) {
      setReturningNodeIds([]);
    }

    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      mode: "move",
      startX: e.clientX,
      startY: e.clientY,
      items: dragGroup.map((n) => ({
        id: n.id,
        origX: n.x,
        origY: n.y,
      })),
      moved: false,
      clickedNodeId: node.id,
      wasMultiSelected,
    };
  };

  const handleResizePointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    node: ResolutionNode
  ) => {
    if (pinchingActiveRef.current || pinchRef.current) return;
    e.stopPropagation();
    e.preventDefault();

    // Se o balão está numa seleção múltipla, redimensiona todos mantendo a diferença relativa
    const resizeGroup =
      selectedSet.has(node.id) && selectedNodes.length > 1
        ? selectedNodes
        : [node];

    if (returnTimerRef.current) {
      clearTimeout(returnTimerRef.current);
      returnTimerRef.current = null;
    }
    if (returningNodeIds.length > 0) {
      setReturningNodeIds([]);
    }

    setIsDraggingNode(true);
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      mode: "resize",
      startX: e.clientX,
      startY: e.clientY,
      items: resizeGroup.map((n) => ({
        id: n.id,
        origW: n.width,
        origH: n.height,
      })),
    };
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (pinchingActiveRef.current || pinchRef.current) return;
    const drag = dragRef.current;
    if (!drag) return;

    if (drag.mode === "pan") {
      setPan({
        x: drag.origPanX + (e.clientX - drag.startX),
        y: drag.origPanY + (e.clientY - drag.startY),
      });
    } else if (drag.mode === "marquee" && canvasRef.current) {
      const rect = canvasRef.current.getBoundingClientRect();
      const curX = e.clientX - rect.left;
      const curY = e.clientY - rect.top;
      setMarquee({
        x1: drag.startScreenX,
        y1: drag.startScreenY,
        x2: curX,
        y2: curY,
      });

      const left = (Math.min(drag.startScreenX, curX) - pan.x) / zoom;
      const top = (Math.min(drag.startScreenY, curY) - pan.y) / zoom;
      const right = (Math.max(drag.startScreenX, curX) - pan.x) / zoom;
      const bottom = (Math.max(drag.startScreenY, curY) - pan.y) / zoom;

      const hitIds = new Set<string>(drag.baseSelection);
      for (const n of boardNodes) {
        if (
          n.x < right &&
          n.x + n.width > left &&
          n.y < bottom &&
          n.y + n.height > top
        ) {
          hitIds.add(n.id);
        }
      }
      setSelectedNodeIds(Array.from(hitIds));
    } else if (drag.mode === "move") {
      const screenDist = Math.hypot(
        e.clientX - drag.startX,
        e.clientY - drag.startY
      );
      if (!drag.moved) {
        if (screenDist <= 5) return;
        drag.moved = true;
        setIsDraggingNode(true);
        if (!drag.wasMultiSelected) {
          setSelectedNodeIds([]);
        }
      }

      const dx = (e.clientX - drag.startX) / zoom;
      const dy = (e.clientY - drag.startY) / zoom;

      const movingIds = new Set(drag.items.map((item) => item.id));
      const stationaryRects = boardNodes
        .filter((n) => !movingIds.has(n.id))
        .map((n) => exactNodeRect(n));
      const nextPositions: Array<{ id: string; x: number; y: number }> = [];
      const nextColliding: string[] = [];

      for (const item of drag.items) {
        const nx = Math.round(item.origX + dx);
        const ny = Math.round(item.origY + dy);
        nextPositions.push({ id: item.id, x: nx, y: ny });
        const origNode = boardNodes.find((n) => n.id === item.id);
        if (
          origNode &&
          hasCollision(
            { x: nx, y: ny, width: origNode.width, height: origNode.height },
            stationaryRects,
            8
          )
        ) {
          nextColliding.push(item.id);
        }
      }

      setLiveOverrides((prev) => {
        const next = { ...prev };
        for (const pos of nextPositions) {
          next[pos.id] = {
            ...next[pos.id],
            x: pos.x,
            y: pos.y,
          };
        }
        return next;
      });
      setCollidingNodeIds(nextColliding);
    } else if (drag.mode === "resize") {
      const dw = (e.clientX - drag.startX) / zoom;
      const dh = (e.clientY - drag.startY) / zoom;
      setLiveOverrides((prev) => {
        const next = { ...prev };
        for (const item of drag.items) {
          next[item.id] = {
            ...next[item.id],
            width: Math.max(MIN_NODE_W, Math.round(item.origW + dw)),
            height: Math.max(MIN_NODE_H, Math.round(item.origH + dh)),
          };
        }
        return next;
      });
    }
  };

  const handlePointerUp = (e?: React.PointerEvent) => {
    const isCancelled = e?.type === "pointercancel";
    const drag = dragRef.current;
    dragRef.current = null;
    setIsDraggingNode(false);
    if (!drag) return;

    if (drag.mode === "marquee") {
      setMarquee(null);
      return;
    }

    if (drag.mode === "move" && drag.moved) {
      setCollidingNodeIds([]);
      const movingIds = new Set(drag.items.map((item) => item.id));
      const stationaryRects = boardNodes
        .filter((n) => !movingIds.has(n.id))
        .map((n) => exactNodeRect(n));

      // Verifica colisão real com qualquer balão parado (sem clamp artificial para >= 48)
      let hasAnyOverlap = false;
      for (const item of drag.items) {
        const ov = liveOverrides[item.id];
        const origNode = boardNodes.find((n) => n.id === item.id);
        if (ov && ov.x !== undefined && ov.y !== undefined && origNode) {
          const candidate = {
            x: ov.x,
            y: ov.y,
            width: origNode.width,
            height: origNode.height,
          };
          if (hasCollision(candidate, stationaryRects, 8)) {
            hasAnyOverlap = true;
            break;
          }
        }
      }

      if (hasAnyOverlap) {
        const bouncedIds = drag.items.map((i) => i.id);
        setReturningNodeIds(bouncedIds);
        setLiveOverrides((prev) => {
          const next = { ...prev };
          for (const item of drag.items) {
            next[item.id] = {
              ...next[item.id],
              x: item.origX,
              y: item.origY,
            };
          }
          return next;
        });

        setCollisionNotice(
          "Os balões não podem ficar um em cima do outro."
        );
        if (collisionNoticeTimerRef.current) {
          clearTimeout(collisionNoticeTimerRef.current);
        }
        collisionNoticeTimerRef.current = setTimeout(() => {
          setCollisionNotice(null);
        }, 2800);

        if (returnTimerRef.current) clearTimeout(returnTimerRef.current);
        returnTimerRef.current = setTimeout(() => {
          setReturningNodeIds([]);
          setLiveOverrides((prev) => {
            const next = { ...prev };
            for (const id of bouncedIds) delete next[id];
            return next;
          });
        }, 360);
        return;
      }

      const updates: Array<{ id: string; patch: Partial<ResolutionNode> }> = [];
      for (const item of drag.items) {
        const ov = liveOverrides[item.id];
        if (ov && ov.x !== undefined && ov.y !== undefined) {
          updates.push({ id: item.id, patch: { x: ov.x, y: ov.y } });
        }
      }
      if (updates.length > 0) {
        void patchNodesBatch(updates).then(() => {
          setLiveOverrides((prev) => {
            const next = { ...prev };
            for (const u of updates) delete next[u.id];
            return next;
          });
        });
      }
    } else if (drag.mode === "move") {
      setCollidingNodeIds([]);
      if (!isCancelled) {
        setSelectedNodeIds([drag.clickedNodeId]);
      }
    } else if (drag.mode === "resize") {
      const updates: Array<{ id: string; patch: Partial<ResolutionNode> }> = [];
      for (const item of drag.items) {
        const ov = liveOverrides[item.id];
        if (ov && ov.width !== undefined && ov.height !== undefined) {
          updates.push({
            id: item.id,
            patch: {
              width: Math.max(MIN_NODE_W, ov.width),
              height: Math.max(MIN_NODE_H, ov.height),
            },
          });
        }
      }
      if (updates.length > 0) {
        void patchNodesBatch(updates).then(() => {
          setLiveOverrides((prev) => {
            const next = { ...prev };
            for (const u of updates) delete next[u.id];
            return next;
          });
        });
      }
    }
  };

  const centerCanvas = () => {
    if (boardNodes.length === 0) {
      setPan({ x: 40, y: 40 });
      setZoom(1);
      return;
    }
    const minX = Math.min(...boardNodes.map((n) => n.x));
    const minY = Math.min(...boardNodes.map((n) => n.y));
    setZoom(0.95);
    setPan({
      x: Math.round(60 - minX * 0.95),
      y: Math.round(60 - minY * 0.95),
    });
  };

  const selectedNotesParsed = selectedNode
    ? splitResolutionNotes(selectedNode.notes)
    : { userNotes: "", aiTips: "", linkedGoalId: null };

  const bulkColorSample =
    selectedNodes.length > 0
      ? resolveNodeHex(selectedNodes[0].color)
      : DEFAULT_MAIN_HEX;

  const allSelectedCompleted =
    selectedNodes.length > 0 && selectedNodes.every((n) => n.completed);

  const arrowPendingColor = isDark ? "#7D7469" : "#7A7064";
  const arrowDoneColor = isDark ? "#ADE3C1" : "#1D6B3F";
  const edgeCircleBg = isDark ? "#221F1B" : "#FBF8F2";
  const edgeCircleText = isDark ? "#F2ECE2" : "#1F1B16";

  return (
    <div className="flex h-full flex-col overflow-hidden bg-[var(--bg-canvas)] text-[var(--ink-primary)]">
      {/* Top Toolbar (recolhível com animação suave para máxima área do mapa) */}
      <div className="ciro-reveal ciro-reveal-1 select-none overflow-hidden border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 sm:px-6">
        {/* Barra recolhida */}
        <div
          aria-hidden={!toolbarCollapsed}
          className={`grid transition-[grid-template-rows,opacity,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
            toolbarCollapsed
              ? "translate-y-0 grid-rows-[1fr] opacity-100"
              : "pointer-events-none -translate-y-1 grid-rows-[0fr] opacity-0"
          }`}
        >
          <div className="min-h-0 overflow-hidden">
            <div className="flex h-11 items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2 text-xs">
                <span className="truncate font-editorial text-base font-medium text-[var(--ink-primary)]">
                  {activeBoard ? activeBoard.title : "Resoluções"}
                </span>
                {activeBoard && (
                  <span className="shrink-0 rounded-lg bg-[var(--bg-canvas)] px-2 py-0.5 text-[11px] font-medium tabular-nums text-[var(--ink-secondary)]">
                    {boardStats.completed}/{boardStats.total} ({boardStats.pct}%)
                  </span>
                )}
              </div>
              <button
                type="button"
                tabIndex={toolbarCollapsed ? 0 : -1}
                onClick={() => setToolbarCollapsed(false)}
                aria-expanded={false}
                aria-label="Expandir barra de resoluções"
                title="Expandir barra"
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-xs font-medium text-[var(--ink-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
              >
                <span>Opções</span>
                <ChevronDown aria-hidden={true} className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Barra expandida */}
        <div
          aria-hidden={toolbarCollapsed}
          className={`grid transition-[grid-template-rows,opacity,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
            toolbarCollapsed
              ? "pointer-events-none -translate-y-2 grid-rows-[0fr] opacity-0"
              : "translate-y-0 grid-rows-[1fr] opacity-100"
          }`}
        >
          <div className="min-h-0 overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2.5 py-3">
              <div className="flex w-full items-start justify-between gap-2 sm:w-auto sm:flex-wrap sm:items-center">
                <div className="flex flex-wrap items-center gap-2">
                  <div>
                    <h1 className="font-editorial text-xl font-medium text-[var(--ink-primary)] sm:text-2xl">
                      Resoluções
                    </h1>
                    <p className="text-xs text-[var(--ink-secondary)]">
                      {activeBoard
                        ? `${boardStats.completed}/${boardStats.total} passos concluídos (${boardStats.pct}%)`
                        : "Crie um quadro livre para mapear suas metas"}
                    </p>
                  </div>

                  {/* Board Pills */}
                  <div className="flex flex-wrap items-center gap-1.5 sm:ml-2">
                    {boards.map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        tabIndex={toolbarCollapsed ? -1 : 0}
                        onClick={() => {
                          setSelectedBoardId(b.id);
                          setSelectedNodeIds([]);
                          setConnectingFromId(null);
                        }}
                        className={`min-h-[34px] rounded-xl px-3 py-1 text-xs font-semibold transition ${
                          activeBoard?.id === b.id
                            ? "border border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                            : "border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
                        }`}
                      >
                        {b.title}
                      </button>
                    ))}

                    {creatingBoard ? (
                      <form
                        onSubmit={handleCreateBoard}
                        className="flex items-center gap-1"
                      >
                        <input
                          type="text"
                          autoFocus
                          aria-label="Nome do novo quadro"
                          placeholder="Ex.: 2027"
                          value={newBoardTitle}
                          onChange={(e) => setNewBoardTitle(e.target.value)}
                          className="w-36 select-text rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-1 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
                        />
                        <button
                          type="submit"
                          className="rounded-lg bg-[var(--accent)] px-2.5 py-1 text-xs font-semibold text-[var(--accent-ink)]"
                        >
                          Criar
                        </button>
                        <button
                          type="button"
                          onClick={() => setCreatingBoard(false)}
                          aria-label="Cancelar novo quadro"
                          className="p-1 text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                        >
                          <X aria-hidden={true} className="h-3.5 w-3.5" />
                        </button>
                      </form>
                    ) : (
                      <button
                        type="button"
                        tabIndex={toolbarCollapsed ? -1 : 0}
                        onClick={() => setCreatingBoard(true)}
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-dashed border-[var(--border-strong)] px-2.5 py-1 text-xs font-medium text-[var(--ink-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
                      >
                        <Plus aria-hidden={true} className="h-3.5 w-3.5" />
                        <span>Quadro</span>
                      </button>
                    )}

                    {activeBoard && !creatingBoard && (
                      <button
                        type="button"
                        tabIndex={toolbarCollapsed ? -1 : 0}
                        onClick={() => setConfirmDeleteBoard(activeBoard)}
                        aria-label={`Excluir quadro ${activeBoard.title}`}
                        title={`Excluir quadro "${activeBoard.title}"`}
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-[var(--clay-border)] bg-[var(--clay-bg)]/70 px-2.5 py-1 text-xs font-medium text-[var(--clay-ink)] transition hover:bg-[var(--clay-bg)]"
                      >
                        <Trash2 aria-hidden={true} className="h-3.5 w-3.5" />
                        <span>Excluir quadro</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Botão de recolher visível no topo direito no mobile */}
                <button
                  type="button"
                  tabIndex={toolbarCollapsed ? -1 : 0}
                  onClick={() => setToolbarCollapsed(true)}
                  aria-expanded={true}
                  aria-label="Recolher barra de resoluções"
                  title="Recolher barra"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)] sm:hidden"
                >
                  <ChevronUp aria-hidden={true} className="h-4 w-4" />
                </button>
              </div>

              {/* Right Controls */}
              <div className="flex flex-wrap items-center gap-2">
                {activeBoard && (
                  <>
                    <button
                      type="button"
                      tabIndex={toolbarCollapsed ? -1 : 0}
                      onClick={() => {
                        setCreatingNodeKind("main");
                        setNewNodeColor(DEFAULT_MAIN_HEX);
                      }}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3.5 py-1.5 text-xs font-semibold text-[var(--accent-ink)] transition hover:bg-[var(--accent-hover)]"
                    >
                      <Target aria-hidden={true} className="h-3.5 w-3.5" />
                      <span>+ Meta Principal</span>
                    </button>
                    <button
                      type="button"
                      tabIndex={toolbarCollapsed ? -1 : 0}
                      onClick={() => {
                        setCreatingNodeKind("sub");
                        setNewNodeColor(DEFAULT_SUB_HEX);
                      }}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-1.5 text-xs font-semibold text-[var(--ink-primary)] transition hover:border-[var(--accent)] hover:text-[var(--accent)]"
                    >
                      <Plus aria-hidden={true} className="h-3.5 w-3.5" />
                      <span>Sub-meta</span>
                    </button>
                  </>
                )}

                {/* Canvas vs List Toggle */}
                <div className="inline-flex rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5 text-xs">
                  <button
                    type="button"
                    tabIndex={toolbarCollapsed ? -1 : 0}
                    onClick={() => setViewMode("canvas")}
                    className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-2.5 py-1 font-semibold transition ${
                      viewMode === "canvas"
                        ? "bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-sm"
                        : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                    }`}
                  >
                    <MapIcon aria-hidden={true} className="h-3.5 w-3.5" />
                    <span>Mapa</span>
                  </button>
                  <button
                    type="button"
                    tabIndex={toolbarCollapsed ? -1 : 0}
                    onClick={() => setViewMode("list")}
                    className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-2.5 py-1 font-semibold transition ${
                      viewMode === "list"
                        ? "bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-sm"
                        : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                    }`}
                  >
                    <List aria-hidden={true} className="h-3.5 w-3.5" />
                    <span>Lista</span>
                  </button>
                </div>

                {/* Botão de recolher no desktop */}
                <button
                  type="button"
                  tabIndex={toolbarCollapsed ? -1 : 0}
                  onClick={() => setToolbarCollapsed(true)}
                  aria-expanded={true}
                  aria-label="Recolher barra de resoluções"
                  title="Recolher barra"
                  className="hidden h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)] sm:inline-flex"
                >
                  <ChevronUp aria-hidden={true} className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Banners */}
      {errorMsg && (
        <div
          role="alert"
          className="border-b border-[var(--clay-border)] bg-[var(--clay-bg)] px-4 py-2 text-xs font-medium text-[var(--clay-ink)]"
        >
          {errorMsg}
        </div>
      )}
      {feedbackMsg && (
        <div
          role="status"
          className="border-b border-[var(--sage-border)] bg-[var(--sage-bg)] px-4 py-2 text-xs font-medium text-[var(--sage-ink)]"
        >
          {feedbackMsg}
        </div>
      )}
      {bulkUndo && (
        <div className="flex items-center justify-between border-b border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-2 text-xs text-[var(--ink-primary)]">
          <span className="font-medium">
            {bulkUndo.nodes.length} balões excluídos.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleUndoBulkDelete()}
              className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
            >
              <Undo2 aria-hidden={true} className="h-3 w-3" />
              <span>Desfazer</span>
            </button>
            <button
              type="button"
              onClick={() => setBulkUndo(null)}
              aria-label="Fechar aviso"
              className="p-1 text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
            >
              <X aria-hidden={true} className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
      {connectingFromId && (
        <div className="flex items-center justify-between border-b border-[var(--mist-border)] bg-[var(--mist-bg)] px-4 py-2 text-xs font-medium text-[var(--mist-ink)]">
          <span>
            Modo conexão ativo: clique no card de destino onde a seta deve
            apontar.
          </span>
          <button
            type="button"
            onClick={() => setConnectingFromId(null)}
            className="rounded-lg bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--ink-primary)]"
          >
            Cancelar
          </button>
        </div>
      )}
      {creatingNodeKind && activeBoard && (
        <form
          onSubmit={handleCreateNode}
          className="flex flex-wrap items-center gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2.5"
        >
          <span className="text-xs font-semibold text-[var(--accent)]">
            {creatingNodeKind === "main"
              ? "Nova Meta Principal:"
              : "Nova Sub-meta:"}
          </span>
          <input
            type="text"
            autoFocus
            required
            placeholder={
              creatingNodeKind === "main"
                ? "Ex.: Comprar carro"
                : "Ex.: Pesquisar modelos"
            }
            value={newNodeTitle}
            onChange={(e) => setNewNodeTitle(e.target.value)}
            className="min-w-[200px] flex-1 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
          />
          <input
            type="text"
            placeholder="Categoria"
            value={newNodeCategory}
            onChange={(e) => setNewNodeCategory(e.target.value)}
            className="w-28 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--ink-primary)]"
          />

          {/* Seletor livre de cor + histórico rápido */}
          <div className="flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2 py-1">
            <label
              title="Escolher qualquer cor"
              className="flex cursor-pointer items-center gap-1.5 text-[11px] text-[var(--ink-primary)]"
            >
              <input
                type="color"
                value={resolveNodeHex(newNodeColor)}
                onChange={(e) => setNewNodeColor(e.target.value)}
                className="h-5 w-5 cursor-pointer rounded border-0 bg-transparent p-0"
              />
              <span className="font-mono text-[10px] uppercase text-[var(--ink-secondary)]">
                {resolveNodeHex(newNodeColor)}
              </span>
            </label>
            {mapColorHistory.length > 0 && (
              <div className="ml-1 flex items-center gap-1 border-l border-[var(--border-subtle)] pl-1.5">
                {mapColorHistory.slice(0, 6).map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    aria-label={`Usar cor ${hex}`}
                    onClick={() => setNewNodeColor(hex)}
                    style={{ backgroundColor: hex }}
                    className={`h-4 w-4 rounded-full border transition ${
                      resolveNodeHex(newNodeColor) === hex
                        ? "scale-110 border-[var(--ink-primary)]"
                        : "border-black/20 opacity-80 hover:opacity-100"
                    }`}
                  />
                ))}
              </div>
            )}
          </div>

          <button
            type="submit"
            className="rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
          >
            Adicionar ao Mapa
          </button>
          <button
            type="button"
            onClick={() => setCreatingNodeKind(null)}
            aria-label="Fechar criação de meta"
            className="p-1 text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
          >
            <X aria-hidden={true} className="h-4 w-4" />
          </button>
        </form>
      )}

      {/* Empty State when no boards exist yet */}
      {!activeBoard ? (
        <div className="ciro-reveal ciro-reveal-2 flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--mist-bg)] text-[var(--mist-ink)]">
            <GitBranch aria-hidden={true} className="h-7 w-7" />
          </div>
          <div className="max-w-md space-y-1.5">
            <h2 className="font-editorial text-2xl font-medium text-[var(--ink-primary)]">
              Crie seu primeiro Mapa de Resoluções
            </h2>
            <p className="text-xs leading-relaxed text-[var(--ink-secondary)]">
              Trace metas grandes e conecte sub-metas passo a passo em um quadro
              livre, manualmente ou deixando a IA montar a rota para você.
            </p>
          </div>
          <form
            onSubmit={handleCreateBoard}
            className="flex flex-wrap items-center justify-center gap-2"
          >
            <input
              type="text"
              required
              aria-label="Nome do quadro"
              placeholder="Ex.: 2027"
              value={newBoardTitle}
              onChange={(e) => setNewBoardTitle(e.target.value)}
              className="min-h-[44px] w-44 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
            />
            <button
              type="submit"
              className="min-h-[44px] rounded-xl bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
            >
              Criar Quadro
            </button>
          </form>
          <p className="text-[11px] leading-snug text-[var(--ink-muted)]">
            Ex.: 2027, Carreira, Saúde ou Viagens.
          </p>
        </div>
      ) : viewMode === "canvas" ? (
        /* INTERACTIVE FREEFORM CANVAS (acompanha o tema ativo!) */
        <div className="ciro-reveal ciro-reveal-2 relative flex flex-1 overflow-hidden">
          <div
            ref={canvasRef}
            onPointerDown={handleCanvasPointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onDragStart={(e) => e.preventDefault()}
            className={`relative flex-1 select-none touch-none overflow-hidden bg-[var(--bg-canvas)] ${
              toolMode === "select"
                ? "cursor-crosshair"
                : "cursor-grab active:cursor-grabbing"
            }`}
            style={{
              backgroundImage:
                "radial-gradient(var(--dot-grid) 1.15px, transparent 1.15px)",
              backgroundSize: `${24 * zoom}px ${24 * zoom}px`,
              backgroundPosition: `${pan.x}px ${pan.y}px`,
            }}
          >
            {/* Aviso flutuante rápido quando tentar soltar um balão sobre outro */}
            {collisionNotice && (
              <div
                role="status"
                aria-live="polite"
                className="animate-msg-in pointer-events-none absolute left-1/2 top-3 z-30 -translate-x-1/2 rounded-full border border-[var(--clay-border)] bg-[var(--bg-surface)]/95 px-4 py-1.5 text-xs font-semibold text-[var(--clay-ink)] shadow-[var(--shadow-popover)] backdrop-blur-sm"
              >
                {collisionNotice}
              </div>
            )}

            {/* Transformed World Layer */}
            <div
              className="pointer-events-none absolute left-0 top-0 origin-top-left"
              style={{
                transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
              }}
            >
              {/* SVG Edges / Arrows Layer */}
              <svg
                width="4000"
                height="3000"
                className="pointer-events-none absolute left-0 top-0 overflow-visible"
              >
                <defs>
                  <marker
                    id="arrow-pending"
                    viewBox="0 0 10 10"
                    refX="9"
                    refY="5"
                    markerWidth="6"
                    markerHeight="6"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 1 L 10 5 L 0 9 z" fill={arrowPendingColor} />
                  </marker>
                  <marker
                    id="arrow-done"
                    viewBox="0 0 10 10"
                    refX="9"
                    refY="5"
                    markerWidth="6"
                    markerHeight="6"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 1 L 10 5 L 0 9 z" fill={arrowDoneColor} />
                  </marker>
                </defs>

                {boardEdges.map((edge) => {
                  const src = boardNodes.find((n) => n.id === edge.sourceNodeId);
                  const tgt = boardNodes.find((n) => n.id === edge.targetNodeId);
                  if (!src || !tgt) return null;

                  const sx = src.x + src.width / 2;
                  const sy = src.y + src.height / 2;
                  const tx = tgt.x + tgt.width / 2;
                  const ty = tgt.y + tgt.height / 2;

                  const dx = tx - sx;
                  const dy = ty - sy;
                  const startX =
                    Math.abs(dx) > Math.abs(dy)
                      ? dx > 0
                        ? src.x + src.width
                        : src.x
                      : sx;
                  const startY =
                    Math.abs(dx) > Math.abs(dy)
                      ? sy
                      : dy > 0
                        ? src.y + src.height
                        : src.y;
                  const endX =
                    Math.abs(dx) > Math.abs(dy)
                      ? dx > 0
                        ? tgt.x
                        : tgt.x + tgt.width
                      : tx;
                  const endY =
                    Math.abs(dx) > Math.abs(dy)
                      ? ty
                      : dy > 0
                        ? tgt.y
                        : tgt.y + tgt.height;

                  const curveOffset = Math.max(
                    40,
                    Math.abs(endX - startX) * 0.4
                  );
                  const c1x =
                    startX + (endX >= startX ? curveOffset : -curveOffset);
                  const c2x =
                    endX - (endX >= startX ? curveOffset : -curveOffset);
                  const dPath = `M ${startX} ${startY} C ${c1x} ${startY}, ${c2x} ${endY}, ${endX} ${endY}`;
                  const midX = (startX + endX) / 2;
                  const midY = (startY + endY) / 2;
                  const lit = src.completed;

                  return (
                    <g key={edge.id} className="pointer-events-auto">
                      <path
                        d={dPath}
                        fill="none"
                        stroke={lit ? arrowDoneColor : arrowPendingColor}
                        strokeWidth={lit ? 3 : 2}
                        strokeDasharray={lit ? undefined : "6 4"}
                        markerEnd={
                          lit ? "url(#arrow-done)" : "url(#arrow-pending)"
                        }
                      />
                      <circle
                        cx={midX}
                        cy={midY}
                        r={10}
                        fill={edgeCircleBg}
                        stroke={lit ? arrowDoneColor : arrowPendingColor}
                        strokeWidth={1.5}
                        className="cursor-pointer opacity-80 hover:opacity-100"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          void handleDeleteEdge(edge.id);
                        }}
                      >
                        <title>Clique para desconectar esta seta</title>
                      </circle>
                      <text
                        x={midX}
                        y={midY + 3.5}
                        textAnchor="middle"
                        fontSize="10"
                        fill={edgeCircleText}
                        className="pointer-events-none select-none"
                      >
                        ×
                      </text>
                    </g>
                  );
                })}
              </svg>

              {/* Draggable & Resizable Bubbles (adaptam cor e contraste ao tema ativo) */}
              {boardNodes.map((node) => {
                const hex = resolveNodeHex(node.color);
                const accentText = getReadableAccentText(hex, isDark);
                const isSelected = selectedSet.has(node.id);
                const isNextStep = boardStats.nextStepIds.has(node.id);
                const mainProg = boardStats.progressByMain.get(node.id);
                const isConnectTarget =
                  Boolean(connectingFromId) && connectingFromId !== node.id;
                const { userNotes, aiTips, linkedGoalId } =
                  splitResolutionNotes(node.notes);
                const linkedGoal = linkedGoalId
                  ? savingsGoalsById.get(linkedGoalId) ?? null
                  : null;
                const linkedGoalPct = linkedGoal
                  ? Math.min(
                      100,
                      Math.round(
                        (linkedGoal.currentAmount /
                          Math.max(1, linkedGoal.targetAmount)) *
                          100
                      )
                    )
                  : 0;
                const typo = computeBubbleTypography(
                  node.width,
                  node.height,
                  node.title,
                  Boolean(mainProg || linkedGoal)
                );
                const showCircleStrongly =
                  isSelected ||
                  selectedNodes.length >= 1 ||
                  toolMode === "select";

                const bubbleBackground = isDark
                  ? node.completed
                    ? "linear-gradient(155deg, rgba(29,52,39,0.92), rgba(23,21,19,0.94))"
                    : `linear-gradient(155deg, ${hexToRgba(hex, 0.28)}, rgba(28,25,22,0.92))`
                  : node.completed
                    ? "linear-gradient(155deg, #CBE7D5, #F2F9F4)"
                    : `linear-gradient(155deg, ${hexToRgba(hex, 0.28)}, #FBF8F2 78%)`;

                const bubbleBorder = node.completed
                  ? isDark
                    ? "#ADE3C1"
                    : "#1D6B3F"
                  : hexToRgba(hex, isSelected ? 0.95 : isDark ? 0.65 : 0.72);

                const selectionRing = isSelected
                  ? selectedNodes.length > 1
                    ? "#1B4970"
                    : isDark
                      ? "rgba(242,236,226,0.9)"
                      : "#1F1B16"
                  : null;

                const isReturning = returningNodeIds.includes(node.id);
                const isColliding = collidingNodeIds.includes(node.id);

                return (
                  <div
                    key={node.id}
                    onPointerDown={(e) => handleNodePointerDown(e, node)}
                    style={{
                      left: node.x,
                      top: node.y,
                      width: node.width,
                      height: node.height,
                      padding: `${typo.pad}px`,
                      borderColor: isColliding ? "var(--clay-ink)" : bubbleBorder,
                      background: bubbleBackground,
                      transition: isReturning
                        ? "left 340ms cubic-bezier(0.22, 1, 0.36, 1), top 340ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 200ms ease"
                        : undefined,
                      boxShadow: isColliding
                        ? "0 0 0 2px var(--clay-ink), 0 14px 28px -10px rgba(180,60,40,0.35)"
                        : selectionRing
                          ? `0 0 0 2px ${selectionRing}, 0 16px 32px -12px ${hexToRgba(hex, isDark ? 0.45 : 0.28)}`
                          : isDark
                            ? "0 12px 26px -12px rgba(0,0,0,0.65)"
                            : "0 10px 24px -12px rgba(31,27,22,0.18)",
                    }}
                    className={`group pointer-events-auto absolute flex select-none flex-col justify-between overflow-hidden rounded-2xl border-2 transition-shadow ${
                      isConnectTarget
                        ? "cursor-pointer ring-2 ring-[var(--accent)]"
                        : ""
                    } ${isColliding ? "opacity-90" : ""}`}
                  >
                    {/* Top Bar */}
                    <div className="flex min-w-0 shrink-0 items-center justify-between gap-1.5">
                      <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden">
                        {/* Círculo de seleção múltipla */}
                        <button
                          type="button"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={() => toggleNodeSelection(node.id)}
                          aria-label={
                            isSelected
                              ? `Remover ${node.title} da seleção`
                              : `Selecionar ${node.title}`
                          }
                          className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition ${
                            isSelected
                              ? "border-[var(--mist-ink)] bg-[var(--mist-ink)] text-[var(--bg-surface)] opacity-100"
                              : showCircleStrongly
                                ? "border-[var(--border-strong)] bg-[var(--bg-surface)] text-transparent opacity-90 hover:border-[var(--mist-ink)]"
                                : "border-[var(--border-strong)] bg-[var(--bg-surface)] text-transparent opacity-0 hover:border-[var(--mist-ink)] group-hover:opacity-95"
                          }`}
                        >
                          <Check
                            aria-hidden={true}
                            className="h-2.5 w-2.5 stroke-[3]"
                          />
                        </button>

                        <span
                          style={{
                            backgroundColor: hexToRgba(
                              hex,
                              isDark ? 0.24 : 0.22
                            ),
                            color: accentText,
                          }}
                          className="truncate rounded-md px-1.5 py-0.5 text-[10px] font-semibold"
                        >
                          {node.kind === "main"
                            ? "Meta Principal"
                            : node.category}
                        </span>
                        {isNextStep &&
                          (node.width >= 265 ? (
                            <span className="shrink-0 rounded-md bg-[var(--mist-bg)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--mist-ink)]">
                              Próximo
                            </span>
                          ) : (
                            <span
                              title="Próximo passo sugerido"
                              className="h-2 w-2 shrink-0 rounded-full bg-[var(--mist-ink)]"
                            />
                          ))}
                      </div>

                      <button
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={() =>
                          void toggleResolutionNodeOptimistic(
                            node.id,
                            !node.completed
                          )
                        }
                        aria-label={
                          node.completed
                            ? `Reabrir ${node.title}`
                            : `Concluir ${node.title}`
                        }
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border transition ${
                          node.completed
                            ? "border-[var(--sage-ink)] bg-[var(--sage-ink)] text-[var(--bg-surface)]"
                            : "border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:border-[var(--sage-ink)] hover:text-[var(--sage-ink)]"
                        }`}
                      >
                        <Check aria-hidden={true} className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    {/* Center Content: Texto adaptativo + centralizado */}
                    <div className="flex min-h-0 flex-1 flex-col items-center justify-center overflow-hidden px-1 py-1 text-center">
                      <div
                        style={{
                          fontSize: `${typo.titleFontSize}px`,
                          lineHeight: 1.15,
                        }}
                        className={`w-full break-words font-bold ${
                          node.completed
                            ? "text-[var(--sage-ink)] line-through"
                            : "text-[var(--ink-primary)]"
                        }`}
                      >
                        {node.title}
                      </div>
                      {typo.showNotes && userNotes && (
                        <p
                          style={{
                            fontSize: `${typo.notesFontSize}px`,
                            lineHeight: 1.3,
                          }}
                          className="mt-1.5 line-clamp-2 w-full text-[var(--ink-secondary)]"
                        >
                          {userNotes}
                        </p>
                      )}
                    </div>

                    {/* Bottom Bar */}
                    <div className="flex min-w-0 shrink-0 items-center justify-between gap-1.5 pr-5">
                      {linkedGoal ? (
                        <div className="min-w-0 flex-1">
                          <div className="mb-0.5 flex items-center justify-between gap-1 text-[10px] font-medium text-[var(--ink-secondary)]">
                            <span className="flex min-w-0 items-center gap-1 truncate">
                              <Wallet
                                aria-hidden={true}
                                className="h-2.5 w-2.5 shrink-0 text-[var(--sage-ink)]"
                              />
                              <span className="truncate tabular-nums">
                                {formatBRLCompact(linkedGoal.currentAmount)} /{" "}
                                {formatBRLCompact(linkedGoal.targetAmount)}
                              </span>
                            </span>
                            <span
                              style={{
                                color:
                                  linkedGoalPct >= 100
                                    ? arrowDoneColor
                                    : accentText,
                              }}
                              className="shrink-0 font-semibold tabular-nums"
                            >
                              {linkedGoalPct}%
                            </span>
                          </div>
                          <div className="h-1.5 overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                            <div
                              className="h-full rounded-full transition-all"
                              style={{
                                width: `${linkedGoalPct}%`,
                                backgroundColor:
                                  linkedGoalPct >= 100
                                    ? arrowDoneColor
                                    : "#1D6B3F",
                              }}
                            />
                          </div>
                        </div>
                      ) : mainProg ? (
                        <div className="min-w-0 flex-1">
                          <div className="mb-0.5 flex justify-between gap-1 text-[10px] font-medium text-[var(--ink-secondary)]">
                            <span className="truncate">
                              {mainProg.done}/{mainProg.total} passos
                            </span>
                            <span
                              style={{
                                color:
                                  mainProg.pct === 100
                                    ? arrowDoneColor
                                    : accentText,
                              }}
                              className="shrink-0 font-semibold tabular-nums"
                            >
                              {mainProg.pct}%
                            </span>
                          </div>
                          <div className="h-1.5 overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                            <div
                              className="h-full rounded-full transition-all"
                              style={{
                                width: `${mainProg.pct}%`,
                                backgroundColor:
                                  mainProg.pct === 100 ? arrowDoneColor : hex,
                              }}
                            />
                          </div>
                        </div>
                      ) : (
                        <span className="min-w-0 flex-1 truncate text-[10px] font-medium text-[var(--ink-secondary)]">
                          {node.completed
                            ? "Concluído"
                            : aiTips
                              ? "Dicas IA salvas"
                              : "Clique para editar"}
                        </span>
                      )}

                      <div className="flex shrink-0 items-center gap-1">
                        {node.kind === "sub" && (
                          <button
                            type="button"
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={() => {
                              setSelectedNodeIds([node.id]);
                              if (!aiTips && generatingTipForId !== node.id) {
                                void handleGenerateSubTips(node);
                              }
                            }}
                            aria-label={
                              aiTips
                                ? `Ver dicas da IA para ${node.title}`
                                : `Gerar dicas da IA para ${node.title}`
                            }
                            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md border transition ${
                              aiTips
                                ? "border-[var(--honey-border)] bg-[var(--honey-bg)] text-[var(--honey-ink)]"
                                : "border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:border-[var(--honey-ink)] hover:text-[var(--honey-ink)]"
                            }`}
                          >
                            {generatingTipForId === node.id ? (
                              <Loader2
                                aria-hidden={true}
                                className="h-3 w-3 animate-spin"
                              />
                            ) : (
                              <Lightbulb
                                aria-hidden={true}
                                className="h-3 w-3"
                              />
                            )}
                          </button>
                        )}
                        <button
                          type="button"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={() => setConnectingFromId(node.id)}
                          aria-label={`Conectar seta a partir de ${node.title}`}
                          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:border-[var(--mist-ink)] hover:text-[var(--mist-ink)]"
                        >
                          <Link2 aria-hidden={true} className="h-3 w-3" />
                        </button>
                      </div>
                    </div>

                    {/* Corner Resize Handle */}
                    <div
                      onPointerDown={(e) => handleResizePointerDown(e, node)}
                      title={
                        isSelected && selectedNodes.length > 1
                          ? `Arraste para redimensionar os ${selectedNodes.length} balões selecionados`
                          : "Arraste para alterar o tamanho da meta"
                      }
                      className="absolute bottom-1 right-1 h-4 w-4 cursor-nwse-resize rounded-br-xl border-b-2 border-r-2 border-[var(--border-strong)] hover:border-[var(--accent)]"
                    />
                  </div>
                );
              })}
            </div>

            {/* Marquee Selection Rectangle */}
            {marquee && (
              <div
                className="pointer-events-none absolute z-20 rounded-md border border-[var(--mist-ink)] bg-[var(--mist-bg)]/45"
                style={{
                  left: Math.min(marquee.x1, marquee.x2),
                  top: Math.min(marquee.y1, marquee.y2),
                  width: Math.abs(marquee.x2 - marquee.x1),
                  height: Math.abs(marquee.y2 - marquee.y1),
                }}
              />
            )}

            {/* Bottom-left Mode Switcher */}
            <div
              onPointerDown={(e) => e.stopPropagation()}
              className="absolute bottom-4 left-4 z-10 flex items-center gap-1 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-1 text-xs shadow-[var(--shadow-elevated)]"
            >
              <button
                type="button"
                onClick={() => setToolMode("pan")}
                title="Mover mapa (H): segure Shift + arraste para abrir a caixa de seleção"
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition ${
                  toolMode === "pan"
                    ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                    : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                }`}
              >
                <Hand aria-hidden={true} className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Mover</span>
              </button>
              <button
                type="button"
                onClick={() => setToolMode("select")}
                title="Caixa de seleção (V): arraste para selecionar vários balões"
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition ${
                  toolMode === "select"
                    ? "bg-[var(--mist-bg)] text-[var(--mist-ink)]"
                    : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                }`}
              >
                <MousePointer2 aria-hidden={true} className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Selecionar</span>
              </button>
              <span
                aria-hidden="true"
                className="mx-0.5 h-4 w-px bg-[var(--border-subtle)]"
              />
              <button
                type="button"
                disabled={historyCounts.past === 0}
                onClick={() => void handleUndoHistory()}
                title="Desfazer (Ctrl + Z)"
                aria-label="Desfazer última alteração no mapa"
                className="rounded-lg p-1.5 text-[var(--ink-secondary)] transition hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)] disabled:opacity-35"
              >
                <Undo2 aria-hidden={true} className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={historyCounts.future === 0}
                onClick={() => void handleRedoHistory()}
                title="Refazer (Ctrl + Y)"
                aria-label="Refazer alteração no mapa"
                className="rounded-lg p-1.5 text-[var(--ink-secondary)] transition hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)] disabled:opacity-35"
              >
                <Redo2 aria-hidden={true} className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Floating Multi-Selection Action Bar */}
            {selectedNodes.length >= 2 && (
              <div
                onPointerDown={(e) => e.stopPropagation()}
                className="animate-msg-in absolute bottom-16 left-1/2 z-20 flex max-w-[calc(100%-2rem)] -translate-x-1/2 flex-wrap items-center justify-center gap-2 rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs shadow-[var(--shadow-popover)] sm:bottom-4"
              >
                <span className="rounded-lg bg-[var(--mist-bg)] px-2.5 py-1 text-[11px] font-semibold text-[var(--mist-ink)]">
                  {selectedNodes.length} selecionados
                </span>

                <div className="flex items-center gap-1.5 border-l border-[var(--border-subtle)] pl-2">
                  <label
                    title="Mudar cor de todos selecionados"
                    className="flex h-6 w-6 cursor-pointer items-center justify-center overflow-hidden rounded-full border border-[var(--border-strong)]"
                    style={{ backgroundColor: bulkColorSample }}
                  >
                    <input
                      type="color"
                      value={bulkColorSample}
                      onChange={(e) =>
                        handlePickColorForNodes(selectedNodeIds, e.target.value)
                      }
                      className="h-8 w-8 cursor-pointer opacity-0"
                    />
                  </label>
                  {mapColorHistory.slice(0, 4).map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      aria-label={`Pintar selecionados com ${hex}`}
                      onClick={() =>
                        handlePickColorForNodes(selectedNodeIds, hex, true)
                      }
                      style={{ backgroundColor: hex }}
                      className="h-4 w-4 rounded-full border border-black/25 transition hover:scale-110"
                    />
                  ))}
                </div>

                <div className="inline-flex items-center gap-0.5 border-l border-[var(--border-subtle)] pl-2">
                  {(["P", "M", "G"] as const).map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      disabled={bulkBusy}
                      title={`Igualar selecionados para tamanho ${sz}`}
                      onClick={() => void handleBulkSizePreset(sz)}
                      className="rounded-md px-2 py-1 text-[11px] font-semibold text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)] disabled:opacity-50"
                    >
                      {sz}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  disabled={bulkBusy}
                  onClick={() => void handleBulkToggleComplete()}
                  className="inline-flex items-center gap-1 rounded-lg bg-[var(--sage-bg)] px-2.5 py-1 text-[11px] font-semibold text-[var(--sage-ink)] hover:opacity-90 disabled:opacity-50"
                >
                  <Check aria-hidden={true} className="h-3.5 w-3.5" />
                  <span>{allSelectedCompleted ? "Reabrir" : "Concluir"}</span>
                </button>

                <button
                  type="button"
                  disabled={bulkBusy}
                  onClick={() => void handleBulkDelete()}
                  title="Excluir todos selecionados (Delete)"
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--clay-border)] bg-[var(--clay-bg)] px-2.5 py-1 text-[11px] font-semibold text-[var(--clay-ink)] hover:opacity-90 disabled:opacity-50"
                >
                  <Trash2 aria-hidden={true} className="h-3.5 w-3.5" />
                  <span>Excluir</span>
                </button>

                <button
                  type="button"
                  onClick={() => setSelectedNodeIds([])}
                  aria-label="Limpar seleção"
                  className="rounded-lg p-1 text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
                >
                  <X aria-hidden={true} className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {/* Bottom-right Zoom & Center Controls */}
            <div
              onPointerDown={(e) => e.stopPropagation()}
              title="Alt + Scroll do mouse para dar zoom no mapa"
              className="absolute bottom-4 right-4 z-10 flex items-center gap-1 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-1 text-xs shadow-[var(--shadow-elevated)]"
            >
              <span className="hidden px-2 text-[11px] font-medium text-[var(--ink-muted)] sm:inline">
                Alt + Scroll
              </span>
              <span
                aria-hidden="true"
                className="hidden h-4 w-px bg-[var(--border-subtle)] sm:inline-block"
              />
              <button
                type="button"
                onClick={() =>
                  setZoom((z) => Math.max(0.2, Number((z - 0.1).toFixed(2))))
                }
                aria-label="Diminuir zoom"
                className="rounded-lg p-1.5 text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
              >
                <Minus aria-hidden={true} className="h-3.5 w-3.5" />
              </button>
              <span className="w-11 text-center text-[11px] font-semibold tabular-nums text-[var(--ink-primary)]">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() =>
                  setZoom((z) => Math.min(3.0, Number((z + 0.1).toFixed(2))))
                }
                aria-label="Aumentar zoom"
                className="rounded-lg p-1.5 text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
              >
                <Plus aria-hidden={true} className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={centerCanvas}
                aria-label="Centralizar mapa"
                className="rounded-lg p-1.5 text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--accent)]"
              >
                <Maximize2 aria-hidden={true} className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Right Inspector Drawer for Single Selected Node */}
          {selectedNode && !isDraggingNode && (
            <aside className="flex w-80 shrink-0 flex-col gap-3.5 overflow-y-auto border-l border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
              <div className="flex items-center justify-between">
                <span className="font-editorial text-base font-medium text-[var(--ink-primary)]">
                  Detalhes do Card
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedNodeIds([])}
                  aria-label="Fechar detalhes do card"
                  className="rounded-lg p-1 text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
                >
                  <X aria-hidden={true} className="h-4 w-4" />
                </button>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--ink-secondary)]">
                  Título
                </label>
                <input
                  type="text"
                  key={`title-${selectedNode.id}`}
                  defaultValue={selectedNode.title}
                  onBlur={(e) => {
                    const v = e.target.value.trim();
                    if (v && v !== selectedNode.title) {
                      void patchNode(selectedNode.id, { title: v });
                    }
                  }}
                  className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)]"
                />
              </div>

              {(() => {
                const linkedReward = (data?.rewards?.items ?? []).find(
                  (r) => !r.archived && r.linkedResolutionNodeId === selectedNode.id
                );
                if (!linkedReward) return null;
                return (
                  <button
                    type="button"
                    onClick={() => setActiveTab("rewards")}
                    className="flex w-full items-center justify-between gap-2 rounded-xl border border-[var(--honey-border)] bg-[var(--honey-bg)] px-3 py-2 text-left text-xs text-[var(--honey-ink)] transition hover:brightness-95"
                  >
                    <span className="flex min-w-0 items-center gap-1.5 font-semibold">
                      <Gift aria-hidden={true} className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">
                        Recompensa: {linkedReward.title}
                      </span>
                    </span>
                    <span className="shrink-0 text-[11px] font-bold">
                      {selectedNode.completed ? "Liberada" : "Ver"}
                    </span>
                  </button>
                );
              })()}

              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--ink-secondary)]">
                  Anotações / Plano
                </label>
                <textarea
                  rows={3}
                  key={`notes-${selectedNode.id}-${selectedNotesParsed.userNotes.length}`}
                  defaultValue={selectedNotesParsed.userNotes}
                  placeholder="Escreva detalhes, valores, links ou ideias..."
                  onBlur={(e) => {
                    if (e.target.value !== selectedNotesParsed.userNotes) {
                      const combined = combineResolutionNotes(
                        e.target.value,
                        selectedNotesParsed.aiTips,
                        selectedNotesParsed.linkedGoalId
                      );
                      void patchNode(
                        selectedNode.id,
                        { notes: combined },
                        { historyLabel: "Anotações" }
                      );
                    }
                  }}
                  className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] p-2.5 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
                />
              </div>

              {/* Dicas da IA (EXCLUSIVO para Sub-metas) */}
              {selectedNode.kind === "sub" && (
                <div className="space-y-2 rounded-xl border border-[var(--honey-border)] bg-[var(--honey-bg)] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--honey-ink)]">
                      <Lightbulb aria-hidden={true} className="h-3.5 w-3.5" />
                      <span>Dicas da IA para resolver</span>
                    </div>
                    {selectedNotesParsed.aiTips && (
                      <button
                        type="button"
                        disabled={generatingTipForId === selectedNode.id}
                        onClick={() => void handleGenerateSubTips(selectedNode)}
                        aria-label="Gerar novas dicas"
                        className="rounded-md p-1 text-[var(--honey-ink)] hover:bg-black/5 disabled:opacity-50"
                      >
                        <RefreshCw
                          aria-hidden={true}
                          className={`h-3.5 w-3.5 ${
                            generatingTipForId === selectedNode.id
                              ? "animate-spin"
                              : ""
                          }`}
                        />
                      </button>
                    )}
                  </div>

                  {selectedNotesParsed.aiTips ? (
                    <div className="space-y-1.5 rounded-lg bg-[var(--bg-surface)] p-2.5 text-xs leading-relaxed text-[var(--ink-primary)]">
                      {selectedNotesParsed.aiTips
                        .split("\n")
                        .map((line) => line.trim())
                        .filter(Boolean)
                        .map((line, i) => (
                          <p key={i}>{line}</p>
                        ))}
                    </div>
                  ) : (
                    <p className="text-xs text-[var(--honey-ink)]">
                      Receba passos práticos de como destravar e cumprir esta
                      sub-meta.
                    </p>
                  )}

                  {!selectedNotesParsed.aiTips && (
                    <button
                      type="button"
                      disabled={generatingTipForId === selectedNode.id}
                      onClick={() => void handleGenerateSubTips(selectedNode)}
                      className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-[var(--honey-ink)] px-2.5 py-2 text-xs font-semibold text-[var(--bg-surface)] hover:opacity-90 disabled:opacity-50"
                    >
                      {generatingTipForId === selectedNode.id ? (
                        <>
                          <Loader2
                            aria-hidden={true}
                            className="h-3.5 w-3.5 animate-spin"
                          />
                          <span>Pensando em dicas...</span>
                        </>
                      ) : (
                        <>
                          <Lightbulb
                            aria-hidden={true}
                            className="h-3.5 w-3.5"
                          />
                          <span>Gerar dicas com IA</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--ink-secondary)]">
                    Tipo
                  </label>
                  <select
                    value={selectedNode.kind}
                    onChange={(e) =>
                      void patchNode(selectedNode.id, {
                        kind: e.target.value as "main" | "sub",
                      })
                    }
                    className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-2 text-xs text-[var(--ink-primary)]"
                  >
                    <option value="main">Meta Principal</option>
                    <option value="sub">Sub-meta</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--ink-secondary)]">
                    Categoria
                  </label>
                  <input
                    type="text"
                    key={`cat-${selectedNode.id}`}
                    defaultValue={selectedNode.category}
                    onBlur={(e) => {
                      const v = e.target.value.trim() || "Pessoal";
                      if (v !== selectedNode.category) {
                        void patchNode(selectedNode.id, { category: v });
                      }
                    }}
                    className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-2 text-xs text-[var(--ink-primary)]"
                  />
                </div>
              </div>

              {/* Seletor de Cor Livre + Histórico */}
              <div className="space-y-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-primary)]">
                    <Palette
                      aria-hidden={true}
                      className="h-3.5 w-3.5 text-[var(--ink-secondary)]"
                    />
                    <span>Cor do Balão</span>
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] uppercase text-[var(--ink-secondary)]">
                      {resolveNodeHex(selectedNode.color)}
                    </span>
                    <label
                      title="Abrir seletor de cor livre"
                      className="flex h-6 w-8 cursor-pointer items-center justify-center overflow-hidden rounded-md border border-[var(--border-strong)]"
                      style={{
                        backgroundColor: resolveNodeHex(selectedNode.color),
                      }}
                    >
                      <input
                        type="color"
                        value={resolveNodeHex(selectedNode.color)}
                        onChange={(e) =>
                          handlePickColorForNodes(
                            [selectedNode.id],
                            e.target.value
                          )
                        }
                        className="h-8 w-10 cursor-pointer opacity-0"
                      />
                    </label>
                  </div>
                </div>

                {mapColorHistory.length > 0 && (
                  <div className="pt-1">
                    <span className="mb-1.5 block text-[11px] font-medium text-[var(--ink-secondary)]">
                      Cores usadas nos mapas
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {mapColorHistory.map((hex) => {
                        const active =
                          resolveNodeHex(selectedNode.color) === hex;
                        return (
                          <button
                            key={hex}
                            type="button"
                            aria-label={`Aplicar cor ${hex}`}
                            onClick={() =>
                              handlePickColorForNodes(
                                [selectedNode.id],
                                hex,
                                true
                              )
                            }
                            style={{ backgroundColor: hex }}
                            className={`h-5 w-5 rounded-full transition ${
                              active
                                ? "ring-2 ring-[var(--ink-primary)] ring-offset-2 ring-offset-[var(--bg-canvas)]"
                                : "border border-black/25 opacity-85 hover:scale-110 hover:opacity-100"
                            }`}
                          />
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Atalhos de Tamanho P / M / G */}
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[var(--ink-secondary)]">
                  Tamanho ({Math.round(selectedNode.width)}×
                  {Math.round(selectedNode.height)})
                </span>
                <div className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5 text-xs">
                  {(["P", "M", "G"] as const).map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() =>
                        void patchNode(selectedNode.id, SIZE_PRESETS[sz])
                      }
                      className="rounded px-2.5 py-0.5 font-semibold text-[var(--ink-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--ink-primary)]"
                    >
                      {sz}
                    </button>
                  ))}
                </div>
              </div>

              {/* Botões de IA para gerar sub-metas */}
              <div className="space-y-2 rounded-xl border border-[var(--sage-border)] bg-[var(--sage-bg)] p-3">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--sage-ink)]">
                  <Sparkles aria-hidden={true} className="h-3.5 w-3.5" />
                  <span>Traçar rota com IA</span>
                </div>
                <p className="text-xs text-[var(--sage-ink)]">
                  Quebra essa meta em passos cadenciados e já conecta as setas
                  no mapa.
                </p>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    disabled={generatingForId === selectedNode.id}
                    onClick={() =>
                      void handleGenerateRoute(selectedNode, "chain")
                    }
                    className="flex items-center justify-center gap-1 rounded-lg bg-[var(--sage-ink)] px-2 py-1.5 text-xs font-semibold text-[var(--bg-surface)] hover:opacity-90 disabled:opacity-50"
                  >
                    {generatingForId === selectedNode.id ? (
                      <Loader2
                        aria-hidden={true}
                        className="h-3.5 w-3.5 animate-spin"
                      />
                    ) : (
                      <span>Em Sequência</span>
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={generatingForId === selectedNode.id}
                    onClick={() =>
                      void handleGenerateRoute(selectedNode, "star")
                    }
                    className="rounded-lg border border-[var(--sage-ink)] bg-[var(--bg-surface)] px-2 py-1.5 text-xs font-semibold text-[var(--sage-ink)] hover:opacity-90 disabled:opacity-50"
                  >
                    Em Estrela
                  </button>
                </div>
              </div>

              {/* Vínculo ao vivo com Meta Financeira */}
              <div className="space-y-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-primary)]">
                    <Wallet
                      aria-hidden={true}
                      className="h-3.5 w-3.5 text-[var(--sage-ink)]"
                    />
                    <span>Meta Financeira vinculada</span>
                  </span>
                  {selectedNotesParsed.linkedGoalId && (
                    <button
                      type="button"
                      onClick={() => setActiveTab("finances")}
                      className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-[var(--accent)] hover:underline"
                    >
                      <span>Finanças</span>
                      <ArrowUpRight aria-hidden={true} className="h-3 w-3" />
                    </button>
                  )}
                </div>

                <select
                  aria-label="Selecionar meta financeira vinculada"
                  value={selectedNotesParsed.linkedGoalId ?? ""}
                  onChange={(e) => {
                    const nextGoalId = e.target.value || null;
                    const combined = combineResolutionNotes(
                      selectedNotesParsed.userNotes,
                      selectedNotesParsed.aiTips,
                      nextGoalId
                    );
                    void patchNode(
                      selectedNode.id,
                      { notes: combined },
                      { historyLabel: "Vínculo financeiro" }
                    );
                  }}
                  className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-2 text-xs text-[var(--ink-primary)]"
                >
                  <option value="">Nenhuma meta vinculada</option>
                  {savingsGoals.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name} ({formatBRLCompact(g.currentAmount)} /{" "}
                      {formatBRLCompact(g.targetAmount)})
                    </option>
                  ))}
                </select>

                {selectedNotesParsed.linkedGoalId &&
                  savingsGoalsById.get(selectedNotesParsed.linkedGoalId) &&
                  (() => {
                    const g = savingsGoalsById.get(
                      selectedNotesParsed.linkedGoalId!
                    )!;
                    const pct = Math.min(
                      100,
                      Math.round(
                        (g.currentAmount / Math.max(1, g.targetAmount)) * 100
                      )
                    );
                    return (
                      <div className="space-y-1 pt-0.5">
                        <div className="flex justify-between text-[11px] font-medium text-[var(--ink-secondary)] tabular-nums">
                          <span>
                            {formatBRLCompact(g.currentAmount)} de{" "}
                            {formatBRLCompact(g.targetAmount)}
                          </span>
                          <span className="font-semibold text-[var(--sage-ink)]">
                            {pct}%
                          </span>
                        </div>
                        <div className="h-1.5 overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                          <div
                            className="h-full rounded-full bg-[var(--sage-ink)] transition-all"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })()}
              </div>

              {/* Ações de Conexão e Ponte */}
              <div className="space-y-1.5">
                <button
                  type="button"
                  onClick={() => setConnectingFromId(selectedNode.id)}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] py-2 text-xs font-semibold text-[var(--ink-primary)] hover:border-[var(--mist-ink)] hover:text-[var(--mist-ink)]"
                >
                  <Link2 aria-hidden={true} className="h-3.5 w-3.5" />
                  <span>Conectar seta a outra meta</span>
                </button>
                <div className="grid grid-cols-2 gap-1.5">
                  {taskTitlesLower.has(selectedNode.title.trim().toLowerCase()) ? (
                    <button
                      type="button"
                      onClick={() => setActiveTab("tasks")}
                      className="flex items-center justify-center gap-1 rounded-xl border border-[var(--mist-border)] bg-[var(--mist-bg)] py-2 text-xs font-semibold text-[var(--mist-ink)] hover:opacity-90"
                    >
                      <CheckSquare aria-hidden={true} className="h-3.5 w-3.5" />
                      <span>Ver na Agenda</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleConvertToTask(selectedNode)}
                      className="flex items-center justify-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] py-2 text-xs font-medium text-[var(--ink-primary)] hover:border-[var(--border-strong)]"
                    >
                      <CheckSquare
                        aria-hidden={true}
                        className="h-3.5 w-3.5 text-[var(--mist-ink)]"
                      />
                      <span>Virar Tarefa</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleConvertToGoal(selectedNode)}
                    className="flex items-center justify-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] py-2 text-xs font-medium text-[var(--ink-primary)] hover:border-[var(--border-strong)]"
                  >
                    <Wallet
                      aria-hidden={true}
                      className="h-3.5 w-3.5 text-[var(--sage-ink)]"
                    />
                    <span>Criar Meta Fin.</span>
                  </button>
                </div>
              </div>

              {/* Concluir + Excluir */}
              <div className="mt-auto flex items-center gap-2 border-t border-[var(--border-subtle)] pt-3">
                <button
                  type="button"
                  onClick={() =>
                    void toggleResolutionNodeOptimistic(
                      selectedNode.id,
                      !selectedNode.completed
                    )
                  }
                  className={`flex-1 rounded-xl py-2.5 text-xs font-semibold ${
                    selectedNode.completed
                      ? "bg-[var(--bg-subtle)] text-[var(--ink-primary)] hover:opacity-90"
                      : "bg-[var(--sage-ink)] text-[var(--bg-surface)] hover:opacity-90"
                  }`}
                >
                  {selectedNode.completed ? "Reabrir Meta" : "Concluir Meta"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const target = selectedNode;
                    setSelectedNodeIds([]);
                    void deleteWithUndo({
                      type: "resolution_node",
                      item: target,
                    });
                  }}
                  aria-label="Excluir resolução"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--clay-border)] bg-[var(--clay-bg)] px-3 py-2.5 text-xs font-semibold text-[var(--clay-ink)] hover:opacity-90"
                >
                  <Trash2 aria-hidden={true} className="h-4 w-4" />
                  <span>Excluir</span>
                </button>
              </div>
            </aside>
          )}
        </div>
      ) : (
        /* LIST MODE */
        <div className="ciro-reveal ciro-reveal-2 flex-1 overflow-y-auto p-4 sm:p-6">
          <div className="mx-auto max-w-3xl space-y-5">
            {boardNodes.length === 0 ? (
              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 text-center text-xs text-[var(--ink-secondary)]">
                Nenhuma meta neste quadro ainda. Clique em &ldquo;+ Meta
                Principal&rdquo; no topo.
              </div>
            ) : (
              <>
                {boardNodes
                  .filter((n) => n.kind === "main")
                  .map((main) => {
                    const ancIds = getAncestors(main.id, boardEdges);
                    const subs = boardNodes.filter((n) => ancIds.has(n.id));
                    const prog = boardStats.progressByMain.get(main.id);
                    const mainHex = resolveNodeHex(main.color);
                    const { userNotes: mainNotes } = splitResolutionNotes(
                      main.notes
                    );

                    return (
                      <div
                        key={main.id}
                        style={{ borderColor: hexToRgba(mainHex, 0.5) }}
                        className="rounded-2xl border-2 bg-[var(--bg-surface)] p-4"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-start gap-3">
                            <button
                              type="button"
                              onClick={() =>
                                void toggleResolutionNodeOptimistic(
                                  main.id,
                                  !main.completed
                                )
                              }
                              aria-label={
                                main.completed
                                  ? `Reabrir ${main.title}`
                                  : `Concluir ${main.title}`
                              }
                              className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border ${
                                main.completed
                                  ? "border-[var(--sage-ink)] bg-[var(--sage-ink)] text-[var(--bg-surface)]"
                                  : "border-[var(--border-strong)] text-transparent hover:border-[var(--sage-ink)]"
                              }`}
                            >
                              <Check aria-hidden={true} className="h-4 w-4" />
                            </button>
                            <div>
                              <div className="flex items-center gap-2">
                                <span
                                  style={{ backgroundColor: mainHex }}
                                  className="h-2.5 w-2.5 rounded-full"
                                />
                                <div
                                  className={`text-sm font-semibold ${
                                    main.completed
                                      ? "text-[var(--sage-ink)] line-through"
                                      : "text-[var(--ink-primary)]"
                                  }`}
                                >
                                  {main.title}
                                </div>
                              </div>
                              {mainNotes && (
                                <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">
                                  {mainNotes}
                                </p>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={generatingForId === main.id}
                              onClick={() =>
                                void handleGenerateRoute(main, "chain")
                              }
                              className="inline-flex items-center gap-1 rounded-lg bg-[var(--sage-bg)] px-2.5 py-1 text-xs font-semibold text-[var(--sage-ink)] hover:opacity-90"
                            >
                              <Sparkles aria-hidden={true} className="h-3 w-3" />
                              <span>Rota IA</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void deleteWithUndo({
                                  type: "resolution_node",
                                  item: main,
                                })
                              }
                              aria-label={`Excluir ${main.title}`}
                              className="rounded-lg p-1.5 text-[var(--ink-secondary)] hover:text-[var(--clay-ink)]"
                            >
                              <Trash2 aria-hidden={true} className="h-4 w-4" />
                            </button>
                          </div>
                        </div>

                        {prog && (
                          <div className="mt-3">
                            <div className="mb-1 flex justify-between text-xs text-[var(--ink-secondary)]">
                              <span>
                                {prog.done} de {prog.total} passos concluídos
                              </span>
                              <span className="font-semibold tabular-nums text-[var(--sage-ink)]">
                                {prog.pct}%
                              </span>
                            </div>
                            <div className="h-2 overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                              <div
                                className="h-full rounded-full"
                                style={{
                                  width: `${prog.pct}%`,
                                  backgroundColor:
                                    prog.pct === 100
                                      ? arrowDoneColor
                                      : mainHex,
                                }}
                              />
                            </div>
                          </div>
                        )}

                        {subs.length > 0 && (
                          <div className="mt-3 space-y-2 border-t border-[var(--border-subtle)] pt-3">
                            {subs.map((sub) => {
                              const { aiTips: subTips } = splitResolutionNotes(
                                sub.notes
                              );
                              const subHex = resolveNodeHex(sub.color);
                              const tipsOpen =
                                Boolean(expandedListTips[sub.id]) &&
                                Boolean(subTips);

                              return (
                                <div
                                  key={sub.id}
                                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2.5"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void toggleResolutionNodeOptimistic(
                                          sub.id,
                                          !sub.completed
                                        )
                                      }
                                      className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                                    >
                                      <span
                                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border ${
                                          sub.completed
                                            ? "border-[var(--sage-ink)] bg-[var(--sage-ink)] text-[var(--bg-surface)]"
                                            : "border-[var(--border-strong)] bg-[var(--bg-surface)] text-transparent"
                                        }`}
                                      >
                                        <Check
                                          aria-hidden={true}
                                          className="h-3.5 w-3.5"
                                        />
                                      </span>
                                      <span
                                        style={{ backgroundColor: subHex }}
                                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                                      />
                                      <span
                                        className={`truncate text-xs font-medium ${
                                          sub.completed
                                            ? "text-[var(--ink-muted)] line-through"
                                            : "text-[var(--ink-primary)]"
                                        }`}
                                      >
                                        {sub.title}
                                      </span>
                                    </button>
                                    <div className="flex shrink-0 items-center gap-2">
                                      <button
                                        type="button"
                                        disabled={generatingTipForId === sub.id}
                                        onClick={() => {
                                          if (subTips) {
                                            setExpandedListTips((prev) => ({
                                              ...prev,
                                              [sub.id]: !prev[sub.id],
                                            }));
                                          } else {
                                            void handleGenerateSubTips(sub);
                                          }
                                        }}
                                        className="inline-flex items-center gap-1 rounded-md border border-[var(--honey-border)] bg-[var(--honey-bg)] px-2 py-1 text-[11px] font-semibold text-[var(--honey-ink)] hover:opacity-90 disabled:opacity-50"
                                      >
                                        {generatingTipForId === sub.id ? (
                                          <Loader2
                                            aria-hidden={true}
                                            className="h-3 w-3 animate-spin"
                                          />
                                        ) : (
                                          <Lightbulb
                                            aria-hidden={true}
                                            className="h-3 w-3"
                                          />
                                        )}
                                        <span>
                                          {subTips
                                            ? tipsOpen
                                              ? "Ocultar dicas"
                                              : "Ver dicas"
                                            : "Dicas IA"}
                                        </span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          void handleConvertToTask(sub)
                                        }
                                        className="text-[11px] font-semibold text-[var(--mist-ink)] hover:underline"
                                      >
                                        + Tarefa
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          void deleteWithUndo({
                                            type: "resolution_node",
                                            item: sub,
                                          })
                                        }
                                        aria-label={`Excluir sub-meta ${sub.title}`}
                                        className="rounded-lg p-1 text-[var(--ink-secondary)] hover:text-[var(--clay-ink)]"
                                      >
                                        <Trash2
                                          aria-hidden={true}
                                          className="h-3.5 w-3.5"
                                        />
                                      </button>
                                    </div>
                                  </div>

                                  {tipsOpen && (
                                    <div className="mt-2 space-y-1 rounded-lg border border-[var(--honey-border)] bg-[var(--honey-bg)] p-2.5 text-xs leading-relaxed text-[var(--honey-ink)]">
                                      {subTips
                                        .split("\n")
                                        .map((l) => l.trim())
                                        .filter(Boolean)
                                        .map((line, idx) => (
                                          <p key={idx}>{line}</p>
                                        ))}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}

                {/* Sub-metas soltas */}
                {(() => {
                  const mainIds = new Set(
                    boardNodes.filter((n) => n.kind === "main").map((n) => n.id)
                  );
                  const linkedToAnyMain = new Set<string>();
                  for (const mid of mainIds) {
                    for (const id of getAncestors(mid, boardEdges)) {
                      linkedToAnyMain.add(id);
                    }
                  }
                  const orphanSubs = boardNodes.filter(
                    (n) => n.kind === "sub" && !linkedToAnyMain.has(n.id)
                  );
                  if (orphanSubs.length === 0) return null;
                  return (
                    <div className="space-y-2">
                      <h3 className="text-xs font-semibold text-[var(--ink-secondary)]">
                        Sub-metas avulsas
                      </h3>
                      {orphanSubs.map((s) => (
                        <div
                          key={s.id}
                          className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-xs text-[var(--ink-primary)]"
                        >
                          <span className="truncate font-medium">{s.title}</span>
                          <div className="flex shrink-0 items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setViewMode("canvas")}
                              className="inline-flex items-center gap-1 font-semibold text-[var(--accent)] hover:underline"
                            >
                              <Unlink aria-hidden={true} className="h-3.5 w-3.5" />
                              <span>Conectar no mapa</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void deleteWithUndo({
                                  type: "resolution_node",
                                  item: s,
                                })
                              }
                              aria-label={`Excluir sub-meta ${s.title}`}
                              className="rounded-lg p-1 text-[var(--ink-secondary)] hover:text-[var(--clay-ink)]"
                            >
                              <Trash2 aria-hidden={true} className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  );
                })()}
              </>
            )}

            {/* Footer */}
            <div className="flex items-center justify-between pt-2 text-xs text-[var(--ink-secondary)]">
              <button
                type="button"
                onClick={() => setActiveTab("chat")}
                className="font-semibold text-[var(--accent)] hover:underline"
              >
                Criar resoluções na Conversa
              </button>
              {activeBoard && (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteBoard(activeBoard)}
                  className="inline-flex items-center gap-1 font-semibold text-[var(--clay-ink)] hover:underline"
                >
                  <Trash2 aria-hidden={true} className="h-3.5 w-3.5" />
                  <span>Excluir quadro &ldquo;{activeBoard.title}&rdquo;</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal de Prévia Editável da Rota do Ciro */}
      {routePreview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--scrim)] p-4 backdrop-blur-[2px]"
          onClick={() => !routePreview.submitting && setRoutePreview(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="route-preview-title"
            onClick={(e) => e.stopPropagation()}
            className="animate-msg-in flex max-h-[88dvh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-[var(--shadow-popover)]"
          >
            <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-6 py-4">
              <div>
                <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--sage-ink)]">
                  <Sparkles aria-hidden={true} className="h-3.5 w-3.5" />
                  <span>Prévia da rota sugerida pelo Ciro</span>
                </div>
                <h2
                  id="route-preview-title"
                  className="mt-0.5 font-editorial text-xl font-medium text-[var(--ink-primary)]"
                >
                  {routePreview.parentNode.title}
                </h2>
                <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">
                  Marque, edite ou remova os passos antes de desenhar os balões no mapa.
                </p>
              </div>
              <button
                type="button"
                disabled={routePreview.submitting}
                onClick={() => setRoutePreview(null)}
                aria-label="Fechar prévia da rota"
                className="flex h-9 w-9 items-center justify-center rounded-xl text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
              >
                <X aria-hidden={true} className="h-4 w-4" />
              </button>
            </div>

            <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-6 py-2.5 text-xs">
              <div className="flex items-center gap-1.5">
                <span className="font-medium text-[var(--ink-secondary)]">
                  Formato:
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setRoutePreview((prev) =>
                      prev ? { ...prev, layout: "chain" } : null
                    )
                  }
                  className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                    routePreview.layout === "chain"
                      ? "bg-[var(--sage-bg)] text-[var(--sage-ink)]"
                      : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  Em Sequência
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setRoutePreview((prev) =>
                      prev ? { ...prev, layout: "star" } : null
                    )
                  }
                  className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                    routePreview.layout === "star"
                      ? "bg-[var(--sage-bg)] text-[var(--sage-ink)]"
                      : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  Em Estrela
                </button>
              </div>

              <button
                type="button"
                disabled={
                  routePreview.submitting ||
                  generatingForId === routePreview.parentNode.id
                }
                onClick={() =>
                  void handleGenerateRoute(
                    routePreview.parentNode,
                    routePreview.layout
                  )
                }
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 font-semibold text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)] disabled:opacity-50"
              >
                <RefreshCw
                  aria-hidden={true}
                  className={`h-3 w-3 ${
                    generatingForId === routePreview.parentNode.id
                      ? "animate-spin"
                      : ""
                  }`}
                />
                <span>Gerar outra sugestão</span>
              </button>
            </div>

            <div className="flex-1 space-y-2.5 overflow-y-auto px-6 py-4">
              {routePreview.steps.map((step, idx) => (
                <div
                  key={step.key}
                  className={`flex items-start gap-3 rounded-2xl border p-3 transition ${
                    step.selected
                      ? "border-[var(--border-strong)] bg-[var(--bg-canvas)]"
                      : "border-[var(--border-subtle)] bg-[var(--bg-canvas)]/50 opacity-60"
                  }`}
                >
                  <button
                    type="button"
                    aria-label={
                      step.selected
                        ? `Desmarcar passo ${idx + 1}`
                        : `Marcar passo ${idx + 1}`
                    }
                    onClick={() =>
                      setRoutePreview((prev) =>
                        prev
                          ? {
                              ...prev,
                              steps: prev.steps.map((s) =>
                                s.key === step.key
                                  ? { ...s, selected: !s.selected }
                                  : s
                              ),
                            }
                          : null
                      )
                    }
                    className={`mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition ${
                      step.selected
                        ? "border-[var(--sage-ink)] bg-[var(--sage-ink)] text-[var(--bg-surface)]"
                        : "border-[var(--border-strong)] bg-[var(--bg-surface)] text-transparent"
                    }`}
                  >
                    <Check aria-hidden={true} className="h-3.5 w-3.5" />
                  </button>

                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-end gap-2">
                      <div className="flex min-w-[180px] flex-1 flex-col gap-0.5">
                        <label
                          htmlFor={`route-step-title-${step.key}`}
                          className="px-0.5 text-[10px] font-medium text-[var(--ink-muted)]"
                        >
                          Título do passo
                        </label>
                        <input
                          id={`route-step-title-${step.key}`}
                          type="text"
                          value={step.title}
                          onChange={(e) =>
                            setRoutePreview((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    steps: prev.steps.map((s) =>
                                      s.key === step.key
                                        ? { ...s, title: e.target.value }
                                        : s
                                    ),
                                  }
                                : null
                            )
                          }
                          placeholder="Título do passo"
                          className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-semibold text-[var(--ink-primary)]"
                        />
                      </div>
                      <div className="flex w-28 flex-col gap-0.5">
                        <label
                          htmlFor={`route-step-cat-${step.key}`}
                          className="px-0.5 text-[10px] font-medium text-[var(--ink-muted)]"
                        >
                          Categoria
                        </label>
                        <input
                          id={`route-step-cat-${step.key}`}
                          type="text"
                          value={step.category}
                          onChange={(e) =>
                            setRoutePreview((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    steps: prev.steps.map((s) =>
                                      s.key === step.key
                                        ? { ...s, category: e.target.value }
                                        : s
                                    ),
                                  }
                                : null
                            )
                          }
                          placeholder="Categoria"
                          className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1.5 text-[11px] font-medium text-[var(--ink-secondary)]"
                        />
                      </div>
                    </div>
                    <div className="flex flex-col gap-0.5">
                      <label
                        htmlFor={`route-step-notes-${step.key}`}
                        className="px-0.5 text-[10px] font-medium text-[var(--ink-muted)]"
                      >
                        Anotação (opcional)
                      </label>
                      <input
                        id={`route-step-notes-${step.key}`}
                        type="text"
                        value={step.notes}
                        onChange={(e) =>
                          setRoutePreview((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  steps: prev.steps.map((s) =>
                                    s.key === step.key
                                      ? { ...s, notes: e.target.value }
                                      : s
                                  ),
                                }
                              : null
                          )
                        }
                        placeholder="Anotação curta (opcional)"
                        className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] text-[var(--ink-secondary)]"
                      />
                    </div>
                  </div>
                </div>
              ))}

              {routePreview.steps.length < 8 && (
                <button
                  type="button"
                  onClick={() =>
                    setRoutePreview((prev) =>
                      prev
                        ? {
                            ...prev,
                            steps: [
                              ...prev.steps,
                              {
                                key: `${Date.now()}-custom`,
                                selected: true,
                                title: "",
                                notes: "",
                                category: prev.parentNode.category,
                              },
                            ],
                          }
                        : null
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl border border-dashed border-[var(--border-strong)] px-3 py-2 text-xs font-semibold text-[var(--ink-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
                >
                  <Plus aria-hidden={true} className="h-3.5 w-3.5" />
                  <span>Adicionar passo manual</span>
                </button>
              )}
            </div>

            <div className="flex items-center justify-between gap-3 border-t border-[var(--border-subtle)] px-6 py-4">
              <span className="text-xs text-[var(--ink-secondary)]">
                {
                  routePreview.steps.filter((s) => s.selected && s.title.trim())
                    .length
                }{" "}
                passos selecionados
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={routePreview.submitting}
                  onClick={() => setRoutePreview(null)}
                  className="min-h-[40px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 text-xs font-semibold text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={
                    routePreview.submitting ||
                    routePreview.steps.filter(
                      (s) => s.selected && s.title.trim()
                    ).length === 0
                  }
                  onClick={() => void handleConfirmRoutePreview()}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 text-xs font-semibold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
                >
                  {routePreview.submitting ? (
                    <Loader2
                      aria-hidden={true}
                      className="h-3.5 w-3.5 animate-spin"
                    />
                  ) : (
                    <Sparkles aria-hidden={true} className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {routePreview.submitting
                      ? "Desenhando..."
                      : `Desenhar no mapa (${
                          routePreview.steps.filter(
                            (s) => s.selected && s.title.trim()
                          ).length
                        })`}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Modal de confirmação para excluir quadro inteiro (via portal fora de .ciro-reveal) */}
      {confirmDeleteBoard &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Confirmar exclusão do quadro ${confirmDeleteBoard.title}`}
            onClick={() => setConfirmDeleteBoard(null)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--scrim)] p-4 backdrop-blur-[2px]"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="animate-msg-in w-full max-w-md rounded-3xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-popover)] sm:p-6"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="font-editorial text-lg font-medium text-[var(--ink-primary)]">
                    Excluir quadro &ldquo;{confirmDeleteBoard.title}&rdquo;?
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--ink-secondary)]">
                    Todas as metas e conexões dentro deste quadro serão removidas
                    permanentemente.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteBoard(null)}
                  aria-label="Fechar confirmação"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
                >
                  <X aria-hidden={true} className="h-4 w-4" />
                </button>
              </div>
              <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDeleteBoard(null)}
                  className="min-h-[42px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-4 text-xs font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const targetId = confirmDeleteBoard.id;
                    const targetTitle = confirmDeleteBoard.title;
                    setConfirmDeleteBoard(null);
                    void handleDeleteBoard(targetId);
                    notify(`Quadro "${targetTitle}" excluído.`);
                  }}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[var(--clay-ink)] px-4 text-xs font-semibold text-[var(--bg-surface)] transition hover:opacity-90"
                >
                  <Trash2 aria-hidden={true} className="h-3.5 w-3.5" />
                  <span>Excluir quadro</span>
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
