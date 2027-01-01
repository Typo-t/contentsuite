import { memo } from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import { NODE_CATALOG } from '../data/nodeDefinitions';
import { useWorkflowStore } from '../store/workflowStore';
import type { NodeExecutionStatus, StudioNode } from '../types/workflow';
import { CheckIcon, NodeKindIcon } from './Icons';

const STATUS_LABELS: Record<NodeExecutionStatus, string> = {
  IDLE: '',
  QUEUED: 'Wartend',
  RUNNING: 'Läuft…',
  SUCCESS: 'Fertig',
  ERROR: 'Fehler',
};

function getNodePreviewText(nodeData: StudioNode['data']): string {
  const { kind, config } = nodeData;
  switch (kind) {
    case 'textInput':
      return config.text?.trim() || 'Text eingeben…';
    case 'imageInput':
      return config.imageName || 'Bild auswählen…';
    case 'imageBatch': {
      const count = config.batchImages?.length ?? 0;
      if (count === 0) return 'Mehrere Bilder hochladen…';
      return `${count} ${count === 1 ? 'Bild' : 'Bilder'} (${config.batchMode === 'parallel' ? 'parallel' : 'nacheinander'})`;
    }
    case 'faceLock': {
      const mode =
        config.faceLockMode === 'per-photo-batch' ? 'Batch (1:1)' : 'Multi-Angle Fusion';
      return `${mode} · ${config.lockStrength === 'balanced' ? 'Ausgewogen' : 'Strikt Asymmetrie'}`;
    }
    case 'realismControl': {
      const grain = config.grainLevel ?? 65;
      const blur = config.motionBlur ?? 18;
      const skin = config.skinDetail ?? 88;
      const flash = config.flashIntensity ?? 0;
      return flash > 0
        ? `Korn ${grain}% · Blur ${blur}% · Haut ${skin}% · Blitz ${flash}%`
        : `Korn ${grain}% · Blur ${blur}% · Haut/Falten ${skin}%`;
    }
    case 'webResearch':
      return config.query?.trim() || 'Nutzt verbundenen Text';
    case 'llmText':
      return config.instruction?.trim() || 'Anweisung festlegen…';
    case 'imageGenerate':
      return config.prompt?.trim() || 'Prompt oder Verbindung nutzen';
    case 'styleReview': {
      const rounds = config.reviewRounds ?? 1;
      const roundLabel = rounds === 0 ? 'Nur Prompt-Injektion' : `${rounds} Auto-${rounds === 1 ? 'Runde' : 'Runden'}`;
      return config.injectTargetNodeId
        ? `${roundLabel} · injiziert in Ziel-Prompt`
        : `${roundLabel} · Ziel-Prompt im Inspector wählen`;
    }
    case 'videoReview': {
      if (config.reviewEnabled === false) return 'Ausgeschaltet (wird übersprungen)';
      const rounds = config.reviewRounds ?? 1;
      const sec = config.maxDurationSec ?? 10;
      return `Aktiv · ≤${sec}s · ${rounds} ${rounds === 1 ? 'Zyklus' : 'Zyklen'}`;
    }
    case 'aiSelector': {
      const k = config.selectTopK ?? 1;
      return `Wählt Top ${k} ${k === 1 ? 'Shot' : 'Shots'} nach KI-Review aus`;
    }
    case 'frameSequence': {
      const count = config.frameCount ?? 4;
      const vid = config.videoEngine === 'veo-api' ? 'Veo MP4' : config.videoEngine === 'none' ? 'nur Frames' : 'FFmpeg MP4';
      return `${count} Frames · ${vid}${config.characterCheckEnabled !== false ? ' · Konsistenz-Check' : ''}`;
    }
    case 'groupBox':
      return config.annotation || 'Gruppe';
    case 'outputGallery':
      return config.exportLabel || 'Sammelt Ergebnisse';
    case 'figmaPush':
      if (config.figmaFileKey) {
        return config.figmaMode === 'fill-target' && config.figmaNodeId
          ? `Figma · Ziel-Node ${config.figmaNodeId}`
          : `Figma · Datei ${config.figmaFileKey.slice(0, 8)}…`;
      }
      return 'Figma-Link einfügen…';
  }
}

export const CustomNode = memo(function CustomNode({ id, data, selected }: NodeProps<StudioNode>) {
  const spec = NODE_CATALOG[data.kind];
  const nodeRun = useWorkflowStore((s) => s.runState.nodes[id]);
  const status: NodeExecutionStatus = nodeRun?.status ?? 'IDLE';

  const batchImages = data.kind === 'imageBatch' ? data.config.batchImages || [] : [];
  const multiOutputUrls = nodeRun?.imageUrls && nodeRun.imageUrls.length > 1 ? nodeRun.imageUrls : null;
  const previewImage = !multiOutputUrls ? nodeRun?.imageUrl || data.config.imageUrl : undefined;
  const outputText = nodeRun?.textOutput || nodeRun?.summary;

  return (
    <div
      className={`studio-node ${selected ? 'is-selected' : ''}`}
      data-status={status.toLowerCase()}
    >
      <div className="studio-node__header">
        <span className="studio-node__icon">
          <NodeKindIcon kind={data.kind} size={15} />
        </span>
        <strong className="studio-node__title">{data.label}</strong>
        {status !== 'IDLE' && (
          <span className={`status-pill status-pill--${status.toLowerCase()}`}>
            {status === 'SUCCESS' && <CheckIcon size={12} className="t-success-check" />}
            <span>{nodeRun?.progressLabel && status === 'RUNNING' ? nodeRun.progressLabel : STATUS_LABELS[status]}</span>
          </span>
        )}
      </div>

      <div className="studio-node__body">
        {status === 'RUNNING' ? (
          <div className="studio-node__skeleton" aria-label="Wird ausgeführt">
            {nodeRun?.progressLabel && (
              <p className="studio-node__preview">{nodeRun.progressLabel}</p>
            )}
            <div className="skeleton skeleton-line" />
            <div className="skeleton skeleton-line skeleton-line--short" />
          </div>
        ) : (
          <>
            {batchImages.length > 0 && (
              <div className="batch-strip">
                {batchImages.slice(0, 4).map((img) => (
                  <img key={img.id} src={img.url} alt={img.name} loading="lazy" />
                ))}
                {batchImages.length > 4 && (
                  <span className="batch-strip__more">+{batchImages.length - 4}</span>
                )}
              </div>
            )}

            {nodeRun?.videoUrl && (
              <div className="studio-node__media">
                <video
                  src={nodeRun.videoUrl}
                  controls
                  muted
                  playsInline
                  preload="metadata"
                  style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                />
              </div>
            )}

            {!nodeRun?.videoUrl && multiOutputUrls && (
              <div className="batch-strip">
                {multiOutputUrls.slice(0, 4).map((url, idx) => (
                  <img key={url} src={url} alt={`Ergebnis ${idx + 1}`} loading="lazy" />
                ))}
                {multiOutputUrls.length > 4 && (
                  <span className="batch-strip__more">+{multiOutputUrls.length - 4}</span>
                )}
              </div>
            )}

            {!nodeRun?.videoUrl && previewImage && (
              <div className="studio-node__media">
                <img
                  src={previewImage}
                  alt={`Vorschau für ${data.label}`}
                  loading="lazy"
                />
              </div>
            )}

            {(!previewImage || outputText) && (
              <p className="studio-node__preview">
                {outputText ? outputText : getNodePreviewText(data)}
              </p>
            )}

            {status === 'ERROR' && nodeRun?.error && (
              <div className="studio-node__error" role="alert">
                {nodeRun.error}
              </div>
            )}
          </>
        )}
      </div>

      {(spec.inputs.length > 0 || spec.outputs.length > 0) && (
        <div className="studio-node__ports">
          <div className="studio-node__port-col studio-node__port-col--in">
            {spec.inputs.map((port) => (
              <div key={port.id} className="studio-port studio-port--in">
                <Handle
                  type="target"
                  position={Position.Left}
                  id={port.id}
                  className={`studio-handle studio-handle--${port.type}`}
                />
                <span className="port-label">{port.label}</span>
              </div>
            ))}
          </div>

          <div className="studio-node__port-col studio-node__port-col--out">
            {spec.outputs.map((port) => (
              <div key={port.id} className="studio-port studio-port--out">
                <span className="port-label">{port.label}</span>
                <Handle
                  type="source"
                  position={Position.Right}
                  id={port.id}
                  className={`studio-handle studio-handle--${port.type}`}
                />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
});
