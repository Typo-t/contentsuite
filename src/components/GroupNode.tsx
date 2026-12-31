import { memo } from 'react';
import { NodeResizer, type NodeProps } from '@xyflow/react';
import type { StudioNode } from '../types/workflow';

export const GroupNode = memo(function GroupNode({ data, selected }: NodeProps<StudioNode>) {
  const tint = data.config.groupTint || 'neutral';
  const annotation = data.config.annotation?.trim();

  return (
    <div className={`group-frame group-frame--${tint} ${selected ? 'is-selected' : ''}`}>
      <NodeResizer
        isVisible={Boolean(selected)}
        minWidth={220}
        minHeight={140}
        lineClassName="group-frame__resizer-line"
        handleClassName="group-frame__resizer-handle"
      />
      <div className="group-frame__header">
        <span className="group-frame__title">{data.label || 'Gruppe'}</span>
        {annotation && <span className="group-frame__note">{annotation}</span>}
      </div>
    </div>
  );
});
