import { useCallback, useEffect, useRef, useState, type DragEvent } from 'react';
import {
  Background,
  BackgroundVariant,
  Controls,
  ReactFlow,
  ReactFlowProvider,
  SelectionMode,
  useReactFlow,
  type EdgeTypes,
  type NodeTypes,
} from '@xyflow/react';
import { CustomNode } from './components/CustomNode';
import { DeletableEdge } from './components/DeletableEdge';
import { GroupNode } from './components/GroupNode';
import { CopyIcon, GroupFrameIcon } from './components/Icons';
import { InspectorPanel } from './components/InspectorPanel';
import { LibraryView } from './components/LibraryView';
import { NodePalette } from './components/NodePalette';
import { PasswordGate } from './components/PasswordGate';
import { ReadyModal } from './components/ReadyModal';
import { SettingsModal } from './components/SettingsModal';
import { TopBar } from './components/TopBar';
import { WORKFLOW_PRESETS } from './data/presets';
import { useWorkflowStore } from './store/workflowStore';
import type { ActiveWorkflowPayload, LibraryItem, NodeKind, RunState } from './types/workflow';

const nodeTypes: NodeTypes = {
  textInput: CustomNode,
  imageInput: CustomNode,
  imageBatch: CustomNode,
  faceLock: CustomNode,
  realismControl: CustomNode,
  webResearch: CustomNode,
  llmText: CustomNode,
  imageGenerate: CustomNode,
  styleReview: CustomNode,
  videoReview: CustomNode,
  aiSelector: CustomNode,
  frameSequence: CustomNode,
  outputGallery: CustomNode,
  figmaPush: CustomNode,
  groupBox: GroupNode,
};

const edgeTypes: EdgeTypes = {
  deletable: DeletableEdge,
};

const defaultEdgeOptions = {
  type: 'deletable',
};

function StudioCanvas() {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const { screenToFlowPosition } = useReactFlow();

  const activeView = useWorkflowStore((s) => s.activeView);
  const nodes = useWorkflowStore((s) => s.nodes);
  const edges = useWorkflowStore((s) => s.edges);
  const workflowName = useWorkflowStore((s) => s.workflowName);
  const onNodesChange = useWorkflowStore((s) => s.onNodesChange);
  const onEdgesChange = useWorkflowStore((s) => s.onEdgesChange);
  const onConnect = useWorkflowStore((s) => s.onConnect);
  const deleteEdge = useWorkflowStore((s) => s.deleteEdge);
  const selectNode = useWorkflowStore((s) => s.selectNode);
  const addNode = useWorkflowStore((s) => s.addNode);
  const loadPreset = useWorkflowStore((s) => s.loadPreset);
  const undo = useWorkflowStore((s) => s.undo);
  const redo = useWorkflowStore((s) => s.redo);
  const copySelected = useWorkflowStore((s) => s.copySelected);
  const pasteClipboard = useWorkflowStore((s) => s.pasteClipboard);
  const groupSelectedNodes = useWorkflowStore((s) => s.groupSelectedNodes);
  const setRunState = useWorkflowStore((s) => s.setRunState);
  const setSseConnected = useWorkflowStore((s) => s.setSseConnected);
  const hydrateFromBridge = useWorkflowStore((s) => s.hydrateFromBridge);
  const fetchWorkspaces = useWorkflowStore((s) => s.fetchWorkspaces);
  const fetchLibrary = useWorkflowStore((s) => s.fetchLibrary);
  const setLibraryItems = useWorkflowStore((s) => s.setLibraryItems);
  const saveAndApprove = useWorkflowStore((s) => s.saveAndApprove);
  const runWithGeminiApi = useWorkflowStore((s) => s.runWithGeminiApi);
  const executionMode = useWorkflowStore((s) => s.executionMode);
  const geminiApiKey = useWorkflowStore((s) => s.geminiApiKey);
  const toast = useWorkflowStore((s) => s.toast);
  const clearToast = useWorkflowStore((s) => s.clearToast);

  const [isSaving, setIsSaving] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [approvedStats, setApprovedStats] = useState({ nodeCount: 0, waveCount: 0 });

  // Hydrate workflow, workspaces, library & SSE live updates
  useEffect(() => {
    let active = true;

    void fetchWorkspaces();
    void fetchLibrary();

    fetch('/api/workflow')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { workflow?: ActiveWorkflowPayload | null } | null) => {
        if (active && data?.workflow && data.workflow.nodes?.length > 0) {
          hydrateFromBridge(data.workflow);
        }
      })
      .catch(() => {});

    fetch('/api/runs/latest')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { run?: RunState | null } | null) => {
        if (active && data?.run) {
          setRunState(data.run);
        }
      })
      .catch(() => {});

    const es = new EventSource('/api/events');
    es.addEventListener('connected', () => {
      if (active) setSseConnected(true);
    });
    es.addEventListener('run-updated', (ev) => {
      if (!active) return;
      try {
        const parsed = JSON.parse((ev as MessageEvent).data) as { run?: RunState | null };
        if (parsed.run) {
          setRunState(parsed.run);
        }
      } catch {
        // Ignore partial event
      }
    });
    es.addEventListener('library-updated', (ev) => {
      if (!active) return;
      try {
        const parsed = JSON.parse((ev as MessageEvent).data) as { items?: LibraryItem[] };
        if (parsed.items) {
          setLibraryItems(parsed.items);
        }
      } catch {
        // Ignore partial event
      }
    });
    es.onerror = () => {
      if (active) setSseConnected(false);
    };

    return () => {
      active = false;
      es.close();
    };
  }, [fetchLibrary, fetchWorkspaces, hydrateFromBridge, setLibraryItems, setRunState, setSseConnected]);

  // Global keyboard shortcuts (Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z, Esc)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditingField =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (e.key === 'Escape' && !modalOpen) {
        selectNode(null);
        return;
      }

      if (isEditingField || activeView !== 'studio') return;

      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      if (mod && key === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          redo();
        } else {
          undo();
        }
      } else if (mod && key === 'y') {
        e.preventDefault();
        redo();
      } else if (mod && key === 'c') {
        e.preventDefault();
        copySelected();
      } else if (mod && key === 'v') {
        e.preventDefault();
        pasteClipboard();
      } else if (mod && key === 'g') {
        e.preventDefault();
        groupSelectedNodes();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeView, copySelected, groupSelectedNodes, modalOpen, pasteClipboard, redo, selectNode, undo]);

  const onDragOver = useCallback((event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
  }, []);

  const onDrop = useCallback(
    (event: DragEvent<HTMLDivElement>) => {
      event.preventDefault();
      const kind = event.dataTransfer.getData('application/x-studio-node') as NodeKind;
      if (!kind) return;
      const position = screenToFlowPosition({
        x: event.clientX,
        y: event.clientY,
      });
      addNode(kind, position);
    },
    [addNode, screenToFlowPosition]
  );

  const handleApprove = async () => {
    if (executionMode === 'gemini-api') {
      if (!geminiApiKey.trim()) {
        setSettingsOpen(true);
        return;
      }
      setIsSaving(true);
      await runWithGeminiApi();
      setIsSaving(false);
      return;
    }

    setIsSaving(true);
    const result = await saveAndApprove();
    setIsSaving(false);
    if (result.ok) {
      setApprovedStats({
        nodeCount: nodes.length,
        waveCount: result.waves.length,
      });
      setModalOpen(true);
    }
  };

  return (
    <div className="studio-shell">
      <TopBar
        onApprove={() => void handleApprove()}
        onOpenSettings={() => setSettingsOpen(true)}
        isSaving={isSaving}
      />

      {activeView === 'library' ? (
        <LibraryView />
      ) : (
        <div className="studio-workspace">
          <NodePalette />

          <main
            ref={wrapperRef}
            className="studio-canvas"
            onDragOver={onDragOver}
            onDrop={onDrop}
            aria-label="Workflow-Canvas"
          >
            <ReactFlow
              nodes={nodes}
              edges={edges}
              nodeTypes={nodeTypes}
              edgeTypes={edgeTypes}
              defaultEdgeOptions={defaultEdgeOptions}
              onNodesChange={onNodesChange}
              onEdgesChange={onEdgesChange}
              onConnect={onConnect}
              onEdgeDoubleClick={(_e, edge) => deleteEdge(edge.id)}
              onNodeClick={(_e, node) => selectNode(node.id)}
              onPaneClick={() => selectNode(null)}
              fitView
              fitViewOptions={{ padding: 0.24 }}
              selectionOnDrag
              selectionMode={SelectionMode.Partial}
              panOnDrag={[1, 2]}
              panOnScroll
              deleteKeyCode={['Backspace', 'Delete']}
              proOptions={{ hideAttribution: true }}
            >
              <Background variant={BackgroundVariant.Dots} gap={24} size={1} color="var(--canvas-dot)" />
              <Controls showInteractive={false} />
            </ReactFlow>

            {nodes.filter((n) => n.selected && n.data.kind !== 'groupBox').length >= 1 && (
              <div className="selection-bar t-badge" role="toolbar" aria-label="Auswahl-Aktionen">
                <span className="selection-bar__count">
                  {nodes.filter((n) => n.selected && n.data.kind !== 'groupBox').length} ausgewählt
                </span>
                <button
                  type="button"
                  className="btn btn--ghost btn--compact"
                  onClick={() => groupSelectedNodes()}
                  title="Ausgewählte Bausteine gruppieren (Strg+G)"
                >
                  <GroupFrameIcon size={14} />
                  <span>Gruppieren</span>
                </button>
                <button
                  type="button"
                  className="btn btn--ghost btn--compact"
                  onClick={() => copySelected()}
                  title="Kopieren (Strg+C)"
                >
                  <CopyIcon size={14} />
                  <span>Kopieren</span>
                </button>
              </div>
            )}

            {nodes.length === 0 && (
              <div className="empty-state" role="region" aria-label="Leerer Workflow">
                <div className="empty-state__card">
                  <h1 className="empty-state__title">Starte deinen KI-Workflow</h1>
                  <p className="empty-state__desc">
                    Wähle eine Vorlage oder ziehe links einen Baustein auf den Canvas.
                  </p>
                  <div className="empty-state__grid">
                    {WORKFLOW_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        className="preset-card"
                        onClick={() => loadPreset(preset.id)}
                      >
                        <div className="preset-card__top">
                          <span className="preset-card__title">{preset.title}</span>
                          <span className="meta-chip">{preset.badge}</span>
                        </div>
                        <span className="preset-card__sub">{preset.subtitle}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </main>

          <InspectorPanel />
        </div>
      )}

      <ReadyModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        workflowName={workflowName}
        nodeCount={approvedStats.nodeCount}
        waveCount={approvedStats.waveCount}
      />

      <SettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />

      {toast && (
        <div
          className={`toast toast--${toast.kind} t-badge`}
          role="status"
          aria-live="polite"
          onClick={clearToast}
        >
          <span>{toast.text}</span>
        </div>
      )}
    </div>
  );
}

export function App() {
  return (
    <PasswordGate>
      <ReactFlowProvider>
        <StudioCanvas />
      </ReactFlowProvider>
    </PasswordGate>
  );
}

export default App;
