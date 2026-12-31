import {
  BaseEdge,
  EdgeLabelRenderer,
  getBezierPath,
  type EdgeProps,
} from '@xyflow/react';
import { useWorkflowStore } from '../store/workflowStore';

export function DeletableEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  selected,
  style,
  markerEnd,
}: EdgeProps) {
  const deleteEdge = useWorkflowStore((s) => s.deleteEdge);

  const [edgePath, labelX, labelY] = getBezierPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
  });

  return (
    <>
      <BaseEdge
        id={id}
        path={edgePath}
        markerEnd={markerEnd}
        style={style}
        interactionWidth={24}
      />
      {selected && (
        <EdgeLabelRenderer>
          <button
            type="button"
            className="edge-delete-btn nodrag nopan"
            style={{
              transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)`,
            }}
            onClick={(e) => {
              e.stopPropagation();
              deleteEdge(id);
            }}
            title="Verbindung trennen (oder Doppelklick / Entf)"
            aria-label="Verbindung entfernen"
          >
            ×
          </button>
        </EdgeLabelRenderer>
      )}
    </>
  );
}
