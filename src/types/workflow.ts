import type { Edge, Node } from '@xyflow/react';

export type NodeKind =
  | 'textInput'
  | 'imageInput'
  | 'imageBatch'
  | 'faceLock'
  | 'realismControl'
  | 'webResearch'
  | 'llmText'
  | 'imageGenerate'
  | 'styleReview'
  | 'videoReview'
  | 'aiSelector'
  | 'frameSequence'
  | 'outputGallery'
  | 'figmaPush'
  | 'groupBox';

export interface BatchImageItem {
  id: string;
  url: string;
  path: string;
  name: string;
}

export type PortType = 'text' | 'image' | 'research' | 'any';

export interface PortDefinition {
  id: string;
  label: string;
  type: PortType;
  required?: boolean;
}

export type NodeExecutionStatus = 'IDLE' | 'QUEUED' | 'RUNNING' | 'SUCCESS' | 'ERROR';

export interface NodeConfig {
  // Text Input / Brief
  text?: string;
  contentPillar?: 'storytelling' | 'education' | 'beliefs' | 'identity' | 'custom';
  audience?: string;

  // Image Input
  imageUrl?: string;
  imagePath?: string;
  imageName?: string;
  caption?: string;

  // Image Batch (Massen-Import)
  batchImages?: BatchImageItem[];
  batchMode?: 'sequential' | 'parallel';

  // Style Review & Video Review
  reviewCriteria?: string;
  injectTargetNodeId?: string;
  reviewRounds?: number;
  reviewEnabled?: boolean;
  maxDurationSec?: number;

  // AI Selector (Best Shot Picker)
  selectTopK?: number;
  selectionCriteria?: string;

  // Nano Banana Start -> End Frame Sequence
  transitionPrompt?: string;
  frameCount?: number;
  characterCheckEnabled?: boolean;
  maxConsistencyRetries?: number;
  videoEngine?: 'none' | 'ffmpeg-cut' | 'veo-api';

  // Group / Annotation Frame
  annotation?: string;
  groupTint?: 'neutral' | 'amber' | 'blue' | 'green';

  // Face Lock (Biometrie & Asymmetrie)
  faceLockMode?: 'multi-angle-single-person' | 'per-photo-batch';
  lockStrength?: 'strict-asymmetry' | 'balanced';
  antiBeautify?: boolean;
  preserveHairAndBeard?: boolean;
  eyeRegionLock?: boolean;

  // Realism / Natürlichkeit Control
  grainLevel?: number;
  motionBlur?: number;
  skinDetail?: number;
  flashIntensity?: number;
  lightingStyle?:
    | 'from-reference'
    | 'diffused-natural'
    | 'window-side'
    | 'hard-sun'
    | 'direct-flash'
    | 'ambient-mixed';
  expressionStyle?: 'candid-unposed' | 'relaxed-micro' | 'focused-raw' | 'subtle-smile';
  lensProfile?: 'from-reference' | '35mm-f2' | '50mm-f18' | '85mm-f18' | '28mm-raw';

  // Web Research
  query?: string;
  focus?: 'trends' | 'facts' | 'competitors' | 'general';

  // LLM Text / Prompt
  instruction?: string;
  tone?: 'duzen-direkt' | 'siezen-serioes' | 'editorial' | 'knapp-scannable';
  outputFormat?: 'social-post' | 'script' | 'image-prompt' | 'markdown' | 'json';

  // Image Generator (Nano Banana)
  prompt?: string;
  aspectRatio?: '4:5' | '1:1' | '16:9' | '9:16' | '3:2';
  imageSize?: '1K' | '2K';
  stylePreset?: 'editorial-35mm' | 'clean-studio' | 'minimal-product' | 'custom';
  brandColorHint?: string;

  // Output Gallery
  exportLabel?: string;

  // Figma Push
  figmaUrl?: string;
  figmaFileKey?: string;
  figmaNodeId?: string;
  figmaMode?: 'new-frame' | 'fill-target';
  figmaScaleMode?: 'FILL' | 'FIT';
  figmaFrameName?: string;
}

export interface StudioNodeData extends Record<string, unknown> {
  kind: NodeKind;
  label: string;
  config: NodeConfig;
}

export type StudioNode = Node<StudioNodeData, NodeKind>;

export interface NodeRunResult {
  status: NodeExecutionStatus;
  updatedAt?: string;
  textOutput?: string;
  imageUrl?: string;
  imagePath?: string;
  imageUrls?: string[];
  videoUrl?: string;
  progressLabel?: string;
  injectedPrompt?: string;
  summary?: string;
  error?: string;
}

export interface RunState {
  runId: string | null;
  status: 'IDLE' | 'QUEUED' | 'RUNNING' | 'SUCCESS' | 'ERROR';
  startedAt?: string;
  updatedAt?: string;
  promptInjections?: Record<string, string>;
  nodes: Record<string, NodeRunResult>;
}

export interface ActiveWorkflowPayload {
  schemaVersion: '1.0.0';
  workspaceId?: string;
  workspaceName?: string;
  workflowName: string;
  readyForAntigravity: boolean;
  savedAt?: string;
  executionWaves: string[][];
  nodes: Array<{
    id: string;
    kind: NodeKind;
    label: string;
    position: { x: number; y: number };
    style?: { width?: number; height?: number };
    config: NodeConfig;
  }>;
  edges: Array<{
    id: string;
    source: string;
    target: string;
    sourceHandle?: string | null;
    targetHandle?: string | null;
  }>;
}

export interface WorkspaceRecord {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  workflowName: string;
  nodes: Array<{
    id: string;
    kind: NodeKind;
    label: string;
    position: { x: number; y: number };
    style?: { width?: number; height?: number };
    config: NodeConfig;
  }>;
  edges: Array<{
    id: string;
    source: string;
    target: string;
    sourceHandle?: string | null;
    targetHandle?: string | null;
  }>;
}

export interface LibraryItem {
  id: string;
  runId: string;
  nodeId: string;
  title: string;
  kind: 'image' | 'text' | 'bundle' | 'video';
  workspaceId: string;
  workspaceName: string;
  workflowName: string;
  createdAt: string;
  tags: string[];
  imageUrl?: string;
  imagePath?: string;
  videoUrl?: string;
  textOutput?: string;
}

export type ActiveView = 'studio' | 'library';

export interface WorkflowPreset {
  id: string;
  title: string;
  subtitle: string;
  badge: string;
  nodes: StudioNode[];
  edges: Edge[];
}
