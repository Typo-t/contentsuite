import { create } from 'zustand';
import {
  addEdge,
  applyEdgeChanges,
  applyNodeChanges,
  type Connection,
  type Edge,
  type EdgeChange,
  type NodeChange,
} from '@xyflow/react';
import { NODE_CATALOG } from '../data/nodeDefinitions';
import { WORKFLOW_PRESETS } from '../data/presets';
import type {
  ActiveView,
  ActiveWorkflowPayload,
  LibraryItem,
  NodeConfig,
  NodeKind,
  RunState,
  StudioNode,
  WorkspaceRecord,
} from '../types/workflow';
import { validateConnection, validateWorkflow, type ValidationIssue } from '../utils/dag';
import { readWorkspaceIdFromUrl, syncWorkspaceUrl } from '../utils/workspaceLink';
import { startBrowserGeminiWorkflowRun } from '../lib/browserGeminiRunner';

interface HistorySnapshot {
  nodes: StudioNode[];
  edges: Edge[];
}

export interface ToastMessage {
  id: number;
  kind: 'info' | 'success' | 'error';
  text: string;
}

export type ExecutionMode = 'antigravity' | 'gemini-api';

interface WorkflowStore {
  activeView: ActiveView;
  executionMode: ExecutionMode;
  geminiApiKey: string;
  geminiTextModel: string;
  geminiImageModel: string;
  workspaces: WorkspaceRecord[];
  activeWorkspaceId: string;
  libraryItems: LibraryItem[];

  workflowName: string;
  nodes: StudioNode[];
  edges: Edge[];
  selectedNodeId: string | null;
  past: HistorySnapshot[];
  future: HistorySnapshot[];
  runState: RunState;
  sseConnected: boolean;
  lastSavedAt: string | null;
  theme: 'dark' | 'light';
  toast: ToastMessage | null;
  validationIssues: ValidationIssue[];
  clipboard: { nodes: StudioNode[]; edges: Edge[] } | null;

  setActiveView: (view: ActiveView) => void;
  setWorkflowName: (name: string) => void;
  selectNode: (id: string | null) => void;
  onNodesChange: (changes: NodeChange<StudioNode>[]) => void;
  onEdgesChange: (changes: EdgeChange[]) => void;
  onConnect: (connection: Connection) => void;
  addNode: (kind: NodeKind, position?: { x: number; y: number }) => void;
  updateNodeLabel: (id: string, label: string) => void;
  updateNodeConfig: (id: string, partial: Partial<NodeConfig>) => void;
  deleteNode: (id: string) => void;
  deleteEdge: (id: string) => void;
  copySelected: () => void;
  pasteClipboard: () => void;
  groupSelectedNodes: (title?: string) => void;
  loadPreset: (presetId: string) => void;
  clearCanvas: () => void;
  undo: () => void;
  redo: () => void;
  toggleTheme: () => void;
  setRunState: (run: RunState) => void;
  applyPromptInjection: (targetNodeId: string, promptText: string) => void;
  setSseConnected: (connected: boolean) => void;
  showToast: (kind: ToastMessage['kind'], text: string) => void;
  clearToast: () => void;
  hydrateFromBridge: (payload: ActiveWorkflowPayload) => void;
  saveAndApprove: () => Promise<{
    ok: boolean;
    issues: ValidationIssue[];
    waves: string[][];
    savedAt?: string;
  }>;
  runWithGeminiApi: () => Promise<{ ok: boolean }>;
  setExecutionMode: (mode: ExecutionMode) => void;
  setGeminiConfig: (cfg: { apiKey: string; textModel: string; imageModel: string }) => void;
  clearGeminiApiKey: () => void;
  resetRunState: () => Promise<void>;

  // Workspaces
  fetchWorkspaces: () => Promise<void>;
  switchWorkspace: (id: string) => Promise<void>;
  createWorkspace: (name: string) => Promise<void>;
  renameWorkspace: (id: string, name: string) => Promise<void>;
  deleteWorkspace: (id: string) => Promise<void>;

  // Library
  fetchLibrary: () => Promise<void>;
  setLibraryItems: (items: LibraryItem[]) => void;
  updateLibraryItem: (
    id: string,
    patch: { title?: string; tags?: string[]; workspaceId?: string }
  ) => Promise<void>;
  deleteLibraryItem: (id: string) => Promise<void>;
}

const MAX_HISTORY_STEPS = 50;

const INITIAL_RUN_STATE: RunState = {
  runId: null,
  status: 'IDLE',
  nodes: {},
};

const defaultPreset = WORKFLOW_PRESETS[0];

function cloneGraph(nodes: StudioNode[], edges: Edge[]): HistorySnapshot {
  return {
    nodes: nodes.map((n) => ({
      ...n,
      position: { ...n.position },
      data: { ...n.data, config: { ...n.data.config } },
    })),
    edges: edges.map((e) => ({ ...e })),
  };
}

function serializeNodes(nodes: StudioNode[]) {
  return nodes.map((n) => ({
    id: n.id,
    kind: n.data.kind,
    label: n.data.label,
    position: { x: Math.round(n.position.x), y: Math.round(n.position.y) },
    ...(n.style?.width || n.style?.height
      ? {
          style: {
            width: typeof n.style.width === 'number' ? Math.round(n.style.width) : undefined,
            height: typeof n.style.height === 'number' ? Math.round(n.style.height) : undefined,
          },
        }
      : {}),
    config: n.data.config,
  }));
}

function serializeEdges(edges: Edge[]) {
  return edges.map((e) => ({
    id: e.id,
    source: e.source,
    target: e.target,
    sourceHandle: e.sourceHandle ?? null,
    targetHandle: e.targetHandle ?? null,
  }));
}

function hydrateNodes(raw: WorkspaceRecord['nodes']): StudioNode[] {
  return (raw || []).map((n) => ({
    id: n.id,
    type: n.kind,
    position: n.position || { x: 100, y: 100 },
    ...(n.kind === 'groupBox' ? { zIndex: -1 } : {}),
    ...(n.style ? { style: n.style } : n.kind === 'groupBox' ? { style: { width: 420, height: 280 } } : {}),
    data: {
      kind: n.kind,
      label: n.label,
      config: n.config || {},
    },
  }));
}

function hydrateEdges(raw: WorkspaceRecord['edges']): Edge[] {
  return (raw || []).map((e) => ({
    id: e.id,
    source: e.source,
    target: e.target,
    sourceHandle: e.sourceHandle ?? undefined,
    targetHandle: e.targetHandle ?? undefined,
  }));
}

let nodeCounter = 100;

const LS_MODE_KEY = 'studio_execution_mode';
const LS_API_KEY = 'studio_gemini_api_key';
const LS_TEXT_MODEL = 'studio_gemini_text_model';
const LS_IMAGE_MODEL = 'studio_gemini_image_model';

function isLocalDevHost(): boolean {
  if (typeof window === 'undefined') return false;
  const h = window.location.hostname;
  return h === 'localhost' || h === '127.0.0.1' || h === '::1';
}

function readLS(key: string, fallback: string): string {
  try {
    return window.localStorage.getItem(key) || fallback;
  } catch {
    return fallback;
  }
}

function writeLS(key: string, val: string): void {
  try {
    if (val) window.localStorage.setItem(key, val);
    else window.localStorage.removeItem(key);
  } catch {
    // Ignore private browsing restriction
  }
}

export const useWorkflowStore = create<WorkflowStore>((set, get) => {
  const pushHistory = () => {
    const { nodes, edges, past } = get();
    const nextPast = [...past, cloneGraph(nodes, edges)];
    if (nextPast.length > MAX_HISTORY_STEPS) nextPast.shift();
    set({ past: nextPast, future: [] });
  };

  const persistCurrentWorkspace = async () => {
    const { activeWorkspaceId, workflowName, nodes, edges } = get();
    if (!activeWorkspaceId) return;
    try {
      await fetch(`/api/workspaces/${encodeURIComponent(activeWorkspaceId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          workflowName,
          nodes: serializeNodes(nodes),
          edges: serializeEdges(edges),
        }),
      });
    } catch {
      // Ignore offline
    }
  };

  return {
    activeView: 'studio',
    executionMode: isLocalDevHost()
      ? (readLS(LS_MODE_KEY, 'antigravity') as ExecutionMode) || 'antigravity'
      : 'gemini-api',
    geminiApiKey: readLS(LS_API_KEY, ''),
    geminiTextModel: readLS(LS_TEXT_MODEL, 'gemini-2.5-flash'),
    geminiImageModel: readLS(LS_IMAGE_MODEL, 'gemini-2.5-flash-image'),
    workspaces: [],
    activeWorkspaceId: 'default-studio',
    libraryItems: [],

    workflowName: defaultPreset.title,
    nodes: cloneGraph(defaultPreset.nodes, defaultPreset.edges).nodes,
    edges: cloneGraph(defaultPreset.nodes, defaultPreset.edges).edges,
    selectedNodeId: null,
    past: [],
    future: [],
    runState: INITIAL_RUN_STATE,
    sseConnected: false,
    lastSavedAt: null,
    theme: 'dark',
    toast: null,
    validationIssues: [],
    clipboard: null,

    setActiveView: (view) => set({ activeView: view }),

    setWorkflowName: (name) => set({ workflowName: name }),

    selectNode: (id) => set({ selectedNodeId: id }),

    onNodesChange: (changes) => {
      const hasDragEnd = changes.some((c) => c.type === 'position' && c.dragging === false);
      const hasRemove = changes.some((c) => c.type === 'remove');
      if (hasDragEnd || hasRemove) {
        pushHistory();
      }
      const nextNodes = applyNodeChanges<StudioNode>(changes, get().nodes);
      const selected = get().selectedNodeId;
      const stillExists = selected ? nextNodes.some((n) => n.id === selected) : false;
      set({
        nodes: nextNodes,
        selectedNodeId: stillExists ? selected : null,
      });
    },

    onEdgesChange: (changes) => {
      if (changes.some((c) => c.type === 'remove')) {
        pushHistory();
      }
      set({ edges: applyEdgeChanges(changes, get().edges) });
    },

    onConnect: (connection) => {
      const { nodes, edges, showToast } = get();
      const check = validateConnection(connection, nodes, edges);
      if (!check.valid) {
        showToast('error', check.reason || 'Verbindung nicht möglich.');
        return;
      }
      pushHistory();
      set({ edges: addEdge({ ...connection, animated: false }, edges) });
    },

    addNode: (kind, position) => {
      const spec = NODE_CATALOG[kind];
      const { nodes, showToast } = get();
      pushHistory();
      nodeCounter += 1;
      const id = `${kind}-${nodeCounter}`;
      const offset = (nodes.length % 5) * 32;
      const nextNode: StudioNode = {
        id,
        type: kind,
        position: position ?? { x: 160 + offset, y: 120 + offset },
        ...(kind === 'groupBox' ? { zIndex: -1, style: { width: 420, height: 280 } } : {}),
        data: {
          kind,
          label: spec.title,
          config: { ...spec.defaultConfig },
        },
      };
      set({
        nodes: kind === 'groupBox' ? [nextNode, ...nodes] : [...nodes, nextNode],
        selectedNodeId: id,
      });
      showToast('info', `Baustein „${spec.title}“ hinzugefügt.`);
    },

    updateNodeLabel: (id, label) => {
      set({
        nodes: get().nodes.map((n) =>
          n.id === id ? { ...n, data: { ...n.data, label } } : n
        ),
      });
    },

    updateNodeConfig: (id, partial) => {
      set({
        nodes: get().nodes.map((n) =>
          n.id === id
            ? { ...n, data: { ...n.data, config: { ...n.data.config, ...partial } } }
            : n
        ),
      });
    },

    deleteNode: (id) => {
      const { nodes, edges, selectedNodeId, showToast } = get();
      const target = nodes.find((n) => n.id === id);
      if (!target) return;
      pushHistory();
      set({
        nodes: nodes.filter((n) => n.id !== id),
        edges: edges.filter((e) => e.source !== id && e.target !== id),
        selectedNodeId: selectedNodeId === id ? null : selectedNodeId,
      });
      showToast('info', `„${target.data.label}“ entfernt (Strg+Z zum Rückgängigmachen).`);
    },

    deleteEdge: (id) => {
      const { edges, showToast } = get();
      if (!edges.some((e) => e.id === id)) return;
      pushHistory();
      set({ edges: edges.filter((e) => e.id !== id) });
      showToast('info', 'Verbindung getrennt (Strg+Z zum Rückgängigmachen).');
    },

    copySelected: () => {
      const { nodes, edges, selectedNodeId, showToast } = get();
      const selectedNodes = nodes.filter(
        (n) => n.selected || (selectedNodeId !== null && n.id === selectedNodeId)
      );
      if (selectedNodes.length === 0) return;

      const selectedIds = new Set(selectedNodes.map((n) => n.id));
      const internalEdges = edges.filter(
        (e) => selectedIds.has(e.source) && selectedIds.has(e.target)
      );
      const cloned = cloneGraph(selectedNodes, internalEdges);
      set({ clipboard: cloned });
      showToast(
        'info',
        `${selectedNodes.length} ${selectedNodes.length === 1 ? 'Baustein' : 'Bausteine'} kopiert.`
      );
    },

    pasteClipboard: () => {
      const { clipboard, nodes, edges, showToast } = get();
      if (!clipboard || clipboard.nodes.length === 0) return;
      pushHistory();

      const idMap = new Map<string, string>();
      const pastedNodes: StudioNode[] = clipboard.nodes.map((n) => {
        nodeCounter += 1;
        const newId = `${n.data.kind}-${nodeCounter}`;
        idMap.set(n.id, newId);
        return {
          ...n,
          id: newId,
          position: { x: n.position.x + 48, y: n.position.y + 48 },
          selected: true,
          data: { ...n.data, config: { ...n.data.config } },
        };
      });

      const pastedEdges: Edge[] = clipboard.edges.map((e, idx) => ({
        ...e,
        id: `e-copy-${Date.now()}-${idx}`,
        source: idMap.get(e.source) || e.source,
        target: idMap.get(e.target) || e.target,
      }));

      const deselectedExisting = nodes.map((n) => ({ ...n, selected: false }));
      const nextNodes = [
        ...pastedNodes.filter((n) => n.data.kind === 'groupBox'),
        ...deselectedExisting,
        ...pastedNodes.filter((n) => n.data.kind !== 'groupBox'),
      ];

      // Shift clipboard slightly so repeated Strg+V cascades cleanly
      set({
        nodes: nextNodes,
        edges: [...edges, ...pastedEdges],
        selectedNodeId: pastedNodes.length === 1 ? pastedNodes[0].id : null,
        clipboard: {
          nodes: pastedNodes.map((n) => ({ ...n, selected: false })),
          edges: pastedEdges,
        },
      });
      showToast(
        'info',
        `${pastedNodes.length} ${pastedNodes.length === 1 ? 'Baustein' : 'Bausteine'} eingefügt.`
      );
    },

    groupSelectedNodes: (title) => {
      const { nodes, showToast } = get();
      const selected = nodes.filter((n) => n.selected && n.data.kind !== 'groupBox');
      if (selected.length < 1) {
        showToast('info', 'Wähle zuerst mindestens einen Baustein aus.');
        return;
      }

      pushHistory();

      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;

      for (const n of selected) {
        const w = n.measured?.width ?? 256;
        const h = n.measured?.height ?? 180;
        minX = Math.min(minX, n.position.x);
        minY = Math.min(minY, n.position.y);
        maxX = Math.max(maxX, n.position.x + w);
        maxY = Math.max(maxY, n.position.y + h);
      }

      const padX = 36;
      const padTop = 64;
      const padBottom = 32;

      nodeCounter += 1;
      const groupId = `groupBox-${nodeCounter}`;
      const groupNode: StudioNode = {
        id: groupId,
        type: 'groupBox',
        position: { x: Math.round(minX - padX), y: Math.round(minY - padTop) },
        zIndex: -1,
        style: {
          width: Math.max(300, Math.round(maxX - minX + padX * 2)),
          height: Math.max(200, Math.round(maxY - minY + padTop + padBottom)),
        },
        selected: true,
        data: {
          kind: 'groupBox',
          label: title?.trim() || 'Gruppe',
          config: {
            annotation: '',
            groupTint: 'neutral',
          },
        },
      };

      const nextNodes = [
        groupNode,
        ...nodes.map((n) => ({ ...n, selected: false })),
      ];

      set({
        nodes: nextNodes,
        selectedNodeId: groupId,
      });
      showToast('success', `${selected.length} Bausteine gruppiert — Beschriftung rechts im Inspector.`);
    },

    loadPreset: (presetId) => {
      const preset = WORKFLOW_PRESETS.find((p) => p.id === presetId);
      if (!preset) return;
      pushHistory();
      const cloned = cloneGraph(preset.nodes, preset.edges);
      set({
        workflowName: preset.title,
        nodes: cloned.nodes,
        edges: cloned.edges,
        selectedNodeId: null,
        validationIssues: [],
      });
      get().showToast('info', `Vorlage „${preset.title}“ geladen.`);
    },

    clearCanvas: () => {
      pushHistory();
      set({
        workflowName: 'Neuer Workflow',
        nodes: [],
        edges: [],
        selectedNodeId: null,
        validationIssues: [],
      });
      get().showToast('info', 'Canvas geleert.');
    },

    undo: () => {
      const { past, nodes, edges, future } = get();
      if (past.length === 0) return;
      const previous = past[past.length - 1];
      set({
        past: past.slice(0, -1),
        nodes: previous.nodes,
        edges: previous.edges,
        future: [cloneGraph(nodes, edges), ...future],
        selectedNodeId: null,
      });
    },

    redo: () => {
      const { future, nodes, edges, past } = get();
      if (future.length === 0) return;
      const next = future[0];
      set({
        past: [...past, cloneGraph(nodes, edges)],
        nodes: next.nodes,
        edges: next.edges,
        future: future.slice(1),
        selectedNodeId: null,
      });
    },

    toggleTheme: () => {
      const next = get().theme === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      set({ theme: next });
    },

    setRunState: (run) => {
      const prevRunId = get().runState.runId;
      set({ runState: run });

      // Auto-apply prompt injections from KI-Review nodes into target prompt nodes
      if (run.promptInjections && Object.keys(run.promptInjections).length > 0) {
        const appliedCount = Object.entries(run.promptInjections).reduce(
          (count, [targetNodeId, injectedText]) => {
            if (!injectedText?.trim()) return count;
            const target = get().nodes.find((n) => n.id === targetNodeId);
            if (!target) return count;
            // Never auto-overwrite a Vision Analyzer llmText node (it must stay dynamic for new reference images!)
            const isVisionAnalyzer =
              target.data.kind === 'llmText' &&
              get().edges.some((e) => e.target === targetNodeId && e.targetHandle === 'in-image');
            if (isVisionAnalyzer) return count;
            const fieldKey =
              target.data.kind === 'textInput'
                ? 'text'
                : target.data.kind === 'llmText'
                  ? 'instruction'
                  : target.data.kind === 'imageGenerate'
                    ? 'prompt'
                    : target.data.kind === 'frameSequence'
                      ? 'transitionPrompt'
                      : null;
            if (!fieldKey) return count;
            if (target.data.config[fieldKey] === injectedText) return count;
            get().updateNodeConfig(targetNodeId, { [fieldKey]: injectedText });
            return count + 1;
          },
          0
        );
        if (appliedCount > 0 && run.runId !== prevRunId) {
          get().showToast('success', 'KI-Review hat den Haupt-Prompt automatisch optimiert.');
        }
      }
    },

    applyPromptInjection: (targetNodeId, promptText) => {
      const target = get().nodes.find((n) => n.id === targetNodeId);
      if (!target || !promptText.trim()) return;
      const fieldKey =
        target.data.kind === 'textInput'
          ? 'text'
          : target.data.kind === 'llmText'
            ? 'instruction'
            : target.data.kind === 'imageGenerate'
              ? 'prompt'
              : target.data.kind === 'frameSequence'
                ? 'transitionPrompt'
                : null;
      if (!fieldKey) return;
      get().updateNodeConfig(targetNodeId, { [fieldKey]: promptText });
      get().showToast('success', `Optimierter Prompt in „${target.data.label}“ übernommen.`);
    },

    setSseConnected: (connected) => set({ sseConnected: connected }),

    showToast: (kind, text) => {
      const id = Date.now();
      set({ toast: { id, kind, text } });
      window.setTimeout(() => {
        if (get().toast?.id === id) {
          set({ toast: null });
        }
      }, 3800);
    },

    clearToast: () => set({ toast: null }),

    hydrateFromBridge: (payload) => {
      if (!payload || !Array.isArray(payload.nodes)) return;
      set({
        workflowName: payload.workflowName || 'Gespeicherter Workflow',
        nodes: hydrateNodes(payload.nodes),
        edges: hydrateEdges(payload.edges),
        lastSavedAt: payload.savedAt ?? null,
      });
    },

    saveAndApprove: async () => {
      const { nodes, edges, workflowName, activeWorkspaceId, workspaces, showToast } = get();
      const validation = validateWorkflow(nodes, edges);
      if (!validation.ok) {
        set({ validationIssues: validation.issues });
        showToast('error', validation.issues[0].message);
        return { ok: false, issues: validation.issues, waves: [] };
      }

      set({ validationIssues: [] });
      const activeWs = workspaces.find((w) => w.id === activeWorkspaceId);

      const payload: ActiveWorkflowPayload = {
        schemaVersion: '1.0.0',
        workspaceId: activeWorkspaceId,
        workspaceName: activeWs?.name || 'Hauptprojekt',
        workflowName: workflowName.trim() || 'Unbenannter Workflow',
        readyForAntigravity: true,
        executionWaves: validation.waves,
        nodes: serializeNodes(nodes),
        edges: serializeEdges(edges),
      };

      if (!isLocalDevHost()) {
        const res = await get().runWithGeminiApi();
        return { ok: res.ok, issues: [], waves: validation.waves };
      }

      try {
        const res = await fetch('/api/workflow', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (!res.ok) {
          throw new Error(`Speichern fehlgeschlagen (HTTP ${res.status})`);
        }
        const json = (await res.json()) as { savedAt: string };
        set({ lastSavedAt: json.savedAt });
        void get().fetchWorkspaces();
        showToast('success', 'Workflow gespeichert & bereit für dein OK.');
        return { ok: true, issues: [], waves: validation.waves, savedAt: json.savedAt };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Lokale Bridge nicht erreichbar.';
        showToast('error', msg);
        return { ok: false, issues: [{ message: msg }], waves: [] };
      }
    },

    setExecutionMode: (mode) => {
      writeLS(LS_MODE_KEY, mode);
      set({ executionMode: mode });
    },

    setGeminiConfig: ({ apiKey, textModel, imageModel }) => {
      writeLS(LS_API_KEY, apiKey);
      writeLS(LS_TEXT_MODEL, textModel);
      writeLS(LS_IMAGE_MODEL, imageModel);
      set({
        geminiApiKey: apiKey,
        geminiTextModel: textModel,
        geminiImageModel: imageModel,
      });
      get().showToast('success', 'API-Einstellungen lokal im Browser gespeichert.');
    },

    clearGeminiApiKey: () => {
      writeLS(LS_API_KEY, '');
      writeLS(LS_MODE_KEY, 'antigravity');
      set({ geminiApiKey: '', executionMode: 'antigravity' });
      get().showToast('info', 'Gemini API Key aus dem Browser entfernt.');
    },

    runWithGeminiApi: async () => {
      const {
        nodes,
        edges,
        workflowName,
        activeWorkspaceId,
        workspaces,
        geminiApiKey,
        geminiTextModel,
        geminiImageModel,
        showToast,
      } = get();

      if (!geminiApiKey.trim()) {
        showToast('error', 'Bitte zuerst deinen Gemini API Key in den Einstellungen hinterlegen.');
        return { ok: false };
      }

      const validation = validateWorkflow(nodes, edges);
      if (!validation.ok) {
        set({ validationIssues: validation.issues });
        showToast('error', validation.issues[0].message);
        return { ok: false };
      }

      const activeWs = workspaces.find((w) => w.id === activeWorkspaceId);
      const payload: ActiveWorkflowPayload = {
        schemaVersion: '1.0.0',
        workspaceId: activeWorkspaceId,
        workspaceName: activeWs?.name || 'Hauptprojekt',
        workflowName: workflowName.trim() || 'Workflow',
        readyForAntigravity: false,
        executionWaves: validation.waves,
        nodes: serializeNodes(nodes),
        edges: serializeEdges(edges),
      };

      const runInBrowser = () => {
        showToast('success', 'Browser-Direktlauf gestartet — Live-Status läuft.');
        startBrowserGeminiWorkflowRun({
          apiKey: geminiApiKey.trim(),
          workflow: payload,
          textModel: geminiTextModel,
          imageModel: geminiImageModel,
          onStateChange: (nextState) => {
            get().setRunState(nextState);
          },
          onComplete: (finalState) => {
            const newItems: LibraryItem[] = [];
            for (const [nId, nRes] of Object.entries(finalState.nodes)) {
              if (nRes.status !== 'SUCCESS') continue;
              const nodeMeta = payload.nodes.find((n) => n.id === nId);
              if (!nodeMeta) continue;
              if (nodeMeta.kind === 'imageGenerate' || nodeMeta.kind === 'outputGallery') {
                const imgs = nRes.imageUrls?.length
                  ? nRes.imageUrls
                  : nRes.imageUrl
                    ? [nRes.imageUrl]
                    : [];
                imgs.forEach((imgUrl, idx) => {
                  newItems.push({
                    id: `${finalState.runId}-${nId}-${idx}`,
                    runId: finalState.runId || 'browser-run',
                    nodeId: nId,
                    title:
                      imgs.length > 1 ? `${nodeMeta.label} #${idx + 1}` : nodeMeta.label,
                    kind: 'image',
                    workspaceId: payload.workspaceId || activeWorkspaceId,
                    workspaceName: payload.workspaceName || 'Studio',
                    workflowName: payload.workflowName,
                    createdAt: new Date().toISOString(),
                    tags: ['browser-run'],
                    imageUrl: imgUrl,
                    textOutput: nRes.textOutput,
                  });
                });
              }
            }
            if (newItems.length > 0) {
              set((s) => ({
                libraryItems: [...newItems, ...s.libraryItems].slice(0, 80),
              }));
            }
            if (finalState.status === 'SUCCESS') {
              get().showToast('success', 'Workflow erfolgreich im Browser abgeschlossen.');
            } else {
              const firstErr = Object.values(finalState.nodes).find((n) => n.error)?.error;
              get().showToast('error', firstErr || 'Workflow mit Fehler beendet.');
            }
          },
        });
        return { ok: true };
      };

      if (!isLocalDevHost()) {
        return runInBrowser();
      }

      try {
        await fetch('/api/workflow', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });

        const res = await fetch('/api/run/gemini', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-gemini-api-key': geminiApiKey.trim(),
          },
          body: JSON.stringify({
            workflow: payload,
            textModel: geminiTextModel,
            imageModel: geminiImageModel,
          }),
        });

        if (res.status === 404 || res.status === 405) {
          return runInBrowser();
        }

        if (!res.ok) {
          const err = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(err.error || `Start fehlgeschlagen (HTTP ${res.status})`);
        }
        showToast('success', 'Direkter Gemini-API-Lauf gestartet — Live-Status läuft.');
        return { ok: true };
      } catch (err) {
        if (err instanceof TypeError) {
          return runInBrowser();
        }
        showToast('error', err instanceof Error ? err.message : 'Direkt-Lauf fehlgeschlagen.');
        return { ok: false };
      }
    },

    resetRunState: async () => {
      try {
        const res = await fetch('/api/runs/reset', { method: 'POST' });
        if (res.ok) {
          set({ runState: INITIAL_RUN_STATE });
          get().showToast('info', 'Status zurückgesetzt.');
        }
      } catch {
        set({ runState: INITIAL_RUN_STATE });
      }
    },

    // Workspaces
    fetchWorkspaces: async () => {
      try {
        const res = await fetch('/api/workspaces');
        if (!res.ok) return;
        const data = (await res.json()) as {
          activeWorkspaceId: string;
          items: WorkspaceRecord[];
        };
        const items = data.items || [];
        const urlWsId = readWorkspaceIdFromUrl();
        const urlTarget = urlWsId ? items.find((w) => w.id === urlWsId) : undefined;

        if (urlTarget && urlTarget.id !== data.activeWorkspaceId) {
          set({
            workspaces: items,
            activeWorkspaceId: urlTarget.id,
            workflowName: urlTarget.workflowName || urlTarget.name,
            nodes: urlTarget.nodes.length > 0 ? hydrateNodes(urlTarget.nodes) : [],
            edges: urlTarget.edges.length > 0 ? hydrateEdges(urlTarget.edges) : [],
          });
          syncWorkspaceUrl(urlTarget.id);
          return;
        }

        const activeId = data.activeWorkspaceId || items[0]?.id || 'default-studio';
        set({
          workspaces: items,
          activeWorkspaceId: activeId,
        });
        syncWorkspaceUrl(activeId);
      } catch {
        // Offline fallback
      }
    },

    switchWorkspace: async (id) => {
      const { activeWorkspaceId, workspaces } = get();
      if (id === activeWorkspaceId) return;
      await persistCurrentWorkspace();

      try {
        const res = await fetch(`/api/workspaces/${encodeURIComponent(id)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ setActive: true }),
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          workspace: WorkspaceRecord;
          items: WorkspaceRecord[];
          activeWorkspaceId: string;
        };
        const target = data.workspace || workspaces.find((w) => w.id === id);
        set({
          workspaces: data.items,
          activeWorkspaceId: data.activeWorkspaceId,
          workflowName: target?.workflowName || target?.name || 'Neuer Workflow',
          nodes: target && target.nodes.length > 0 ? hydrateNodes(target.nodes) : [],
          edges: target && target.edges.length > 0 ? hydrateEdges(target.edges) : [],
          selectedNodeId: null,
          past: [],
          future: [],
        });
        syncWorkspaceUrl(data.activeWorkspaceId);
        get().showToast('info', `Projekt „${target?.name || id}“ geöffnet.`);
      } catch {
        get().showToast('error', 'Projektwechsel fehlgeschlagen.');
      }
    },

    createWorkspace: async (name) => {
      await persistCurrentWorkspace();
      const trimmed = name.trim();
      if (!trimmed) return;
      try {
        const res = await fetch('/api/workspaces', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: trimmed,
            workflowName: trimmed,
            nodes: [],
            edges: [],
          }),
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          workspace: WorkspaceRecord;
          items: WorkspaceRecord[];
          activeWorkspaceId: string;
        };
        set({
          workspaces: data.items,
          activeWorkspaceId: data.activeWorkspaceId,
          workflowName: data.workspace.workflowName,
          nodes: [],
          edges: [],
          selectedNodeId: null,
          past: [],
          future: [],
          activeView: 'studio',
        });
        syncWorkspaceUrl(data.activeWorkspaceId);
        get().showToast('success', `Projekt „${data.workspace.name}“ erstellt.`);
      } catch {
        get().showToast('error', 'Projekt konnte nicht erstellt werden.');
      }
    },

    renameWorkspace: async (id, name) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      try {
        const res = await fetch(`/api/workspaces/${encodeURIComponent(id)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: trimmed }),
        });
        if (!res.ok) return;
        const data = (await res.json()) as { items: WorkspaceRecord[] };
        set({ workspaces: data.items });
        get().showToast('info', `Projekt umbenannt in „${trimmed}“.`);
      } catch {
        get().showToast('error', 'Umbenennen fehlgeschlagen.');
      }
    },

    deleteWorkspace: async (id) => {
      try {
        const res = await fetch(`/api/workspaces/${encodeURIComponent(id)}`, {
          method: 'DELETE',
        });
        if (!res.ok) {
          const err = (await res.json()) as { error?: string };
          get().showToast('error', err.error || 'Projekt konnte nicht gelöscht werden.');
          return;
        }
        const data = (await res.json()) as {
          items: WorkspaceRecord[];
          activeWorkspaceId: string;
        };
        const nextWs = data.items.find((w) => w.id === data.activeWorkspaceId) || data.items[0];
        set({
          workspaces: data.items,
          activeWorkspaceId: data.activeWorkspaceId,
          workflowName: nextWs?.workflowName || 'Workflow',
          nodes: nextWs ? hydrateNodes(nextWs.nodes) : [],
          edges: nextWs ? hydrateEdges(nextWs.edges) : [],
          selectedNodeId: null,
        });
        get().showToast('info', 'Projekt gelöscht.');
      } catch {
        get().showToast('error', 'Löschen fehlgeschlagen.');
      }
    },

    // Library
    fetchLibrary: async () => {
      try {
        const res = await fetch('/api/library');
        if (!res.ok) return;
        const data = (await res.json()) as { items: LibraryItem[] };
        set({ libraryItems: data.items || [] });
      } catch {
        // Offline fallback
      }
    },

    setLibraryItems: (items) => set({ libraryItems: items }),

    updateLibraryItem: async (id, patch) => {
      try {
        const res = await fetch(`/api/library/${encodeURIComponent(id)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(patch),
        });
        if (!res.ok) return;
        const data = (await res.json()) as { items: LibraryItem[] };
        set({ libraryItems: data.items });
      } catch {
        get().showToast('error', 'Änderung konnte nicht gespeichert werden.');
      }
    },

    deleteLibraryItem: async (id) => {
      try {
        const res = await fetch(`/api/library/${encodeURIComponent(id)}`, {
          method: 'DELETE',
        });
        if (!res.ok) return;
        const data = (await res.json()) as { items: LibraryItem[] };
        set({ libraryItems: data.items });
        get().showToast('info', 'Aus Library entfernt.');
      } catch {
        get().showToast('error', 'Entfernen fehlgeschlagen.');
      }
    },
  };
});
