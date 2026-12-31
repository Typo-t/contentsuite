import { useState, type DragEvent } from 'react';
import { NODE_ORDER } from '../data/nodeDefinitions';
import { WORKFLOW_PRESETS } from '../data/presets';
import { useWorkflowStore } from '../store/workflowStore';
import type { NodeKind } from '../types/workflow';
import { ChevronIcon, NodeKindIcon } from './Icons';

const SHORT_NODE_LABEL: Record<NodeKind, string> = {
  textInput: 'Text / Brief',
  imageInput: 'Bild-Upload',
  imageBatch: 'Bilder-Batch',
  faceLock: 'Gesichts-Lock',
  realismControl: 'Natürlichkeit',
  webResearch: 'Web-Recherche',
  llmText: 'KI-Text',
  imageGenerate: 'KI-Bild',
  styleReview: 'KI-Review',
  videoReview: 'Video-Review',
  aiSelector: 'KI-Selektor',
  frameSequence: 'Start → End Frame',
  outputGallery: 'Ergebnis',
  figmaPush: 'Figma Push',
  groupBox: 'Gruppe / Notiz',
};

export function NodePalette() {
  const workflowName = useWorkflowStore((s) => s.workflowName);
  const addNode = useWorkflowStore((s) => s.addNode);
  const loadPreset = useWorkflowStore((s) => s.loadPreset);
  const clearCanvas = useWorkflowStore((s) => s.clearCanvas);

  // Collapsed by default so Bausteine are immediately accessible
  const [presetsOpen, setPresetsOpen] = useState(false);

  const handleDragStart = (event: DragEvent<HTMLButtonElement>, kind: NodeKind) => {
    event.dataTransfer.setData('application/x-studio-node', kind);
    event.dataTransfer.effectAllowed = 'move';
  };

  return (
    <aside className="palette" aria-label="Vorlagen und Bausteine">
      <div className="palette__scroll">
        <div className="palette__section">
          <div className="palette__section-head">
            <button
              type="button"
              className="palette__collapse-btn"
              onClick={() => setPresetsOpen((o) => !o)}
              aria-expanded={presetsOpen}
            >
              <ChevronIcon open={presetsOpen} size={14} />
              <span className="palette__heading">Vorlagen ({WORKFLOW_PRESETS.length})</span>
            </button>
            <button type="button" className="btn-link" onClick={clearCanvas}>
              Neu
            </button>
          </div>

          {presetsOpen && (
            <div className="preset-list">
              {WORKFLOW_PRESETS.map((preset) => {
                const isActive = workflowName === preset.title;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    className={`preset-row ${isActive ? 'is-active' : ''}`}
                    onClick={() => loadPreset(preset.id)}
                  >
                    <span className="preset-row__title">{preset.title}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="palette__section">
          <h2 className="palette__heading">Bausteine</h2>
          <div className="palette__list">
            {NODE_ORDER.map((kind) => (
              <button
                key={kind}
                type="button"
                className="palette-item"
                draggable
                onDragStart={(e) => handleDragStart(e, kind)}
                onClick={() => addNode(kind)}
              >
                <span className="palette-item__icon">
                  <NodeKindIcon kind={kind} size={16} />
                </span>
                <span className="palette-item__title">{SHORT_NODE_LABEL[kind]}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </aside>
  );
}
