import type { Connection, Edge } from '@xyflow/react';
import { NODE_CATALOG } from '../data/nodeDefinitions';
import type { PortType, StudioNode } from '../types/workflow';

export interface ValidationIssue {
  nodeId?: string;
  message: string;
}

export function getPortType(
  node: StudioNode | undefined,
  handleId: string | null | undefined,
  direction: 'source' | 'target'
): PortType | null {
  if (!node) return null;
  const spec = NODE_CATALOG[node.data.kind];
  const list = direction === 'source' ? spec.outputs : spec.inputs;
  const found = handleId ? list.find((p) => p.id === handleId) : list[0];
  return found ? found.type : null;
}

export function arePortsCompatible(sourceType: PortType | null, targetType: PortType | null): boolean {
  if (!sourceType || !targetType) return false;
  if (sourceType === 'any' || targetType === 'any') return true;
  if (sourceType === targetType) return true;
  // Research output can also feed directly into a text input port
  if (sourceType === 'research' && targetType === 'text') return true;
  return false;
}

export function wouldCreateCycle(
  nodes: StudioNode[],
  edges: Edge[],
  candidate: { source: string; target: string }
): boolean {
  if (candidate.source === candidate.target) return true;

  const adj = new Map<string, string[]>();
  for (const n of nodes) adj.set(n.id, []);
  for (const e of edges) {
    adj.get(e.source)?.push(e.target);
  }
  adj.get(candidate.source)?.push(candidate.target);

  // Check if candidate.target can reach candidate.source
  const visited = new Set<string>();
  const stack = [candidate.target];
  while (stack.length > 0) {
    const curr = stack.pop()!;
    if (curr === candidate.source) return true;
    if (visited.has(curr)) continue;
    visited.add(curr);
    for (const next of adj.get(curr) || []) {
      stack.push(next);
    }
  }
  return false;
}

export function validateConnection(
  connection: Connection,
  nodes: StudioNode[],
  edges: Edge[]
): { valid: boolean; reason?: string } {
  if (!connection.source || !connection.target) {
    return { valid: false, reason: 'Start- oder Ziel-Node fehlt.' };
  }
  if (connection.source === connection.target) {
    return { valid: false, reason: 'Ein Node kann nicht mit sich selbst verbunden werden.' };
  }

  const sourceNode = nodes.find((n) => n.id === connection.source);
  const targetNode = nodes.find((n) => n.id === connection.target);
  const sourceType = getPortType(sourceNode, connection.sourceHandle, 'source');
  const targetType = getPortType(targetNode, connection.targetHandle, 'target');

  if (!arePortsCompatible(sourceType, targetType)) {
    return {
      valid: false,
      reason: `Inkompatible Ports: ${sourceType ?? '?'} kann nicht an ${targetType ?? '?'} angeschlossen werden.`,
    };
  }

  if (wouldCreateCycle(nodes, edges, { source: connection.source, target: connection.target })) {
    return { valid: false, reason: 'Verbindung würde eine Endlosschleife (Zyklus) erzeugen.' };
  }

  return { valid: true };
}

/**
 * Computes parallelizable topological execution waves (Kahn's algorithm).
 * Returns null if the graph contains a cycle.
 */
export function computeExecutionWaves(nodes: StudioNode[], edges: Edge[]): string[][] | null {
  // Exclude visual annotation/group frames from execution waves
  const execNodes = nodes.filter((n) => n.data.kind !== 'groupBox');
  const inDegree = new Map<string, number>();
  const adj = new Map<string, string[]>();

  for (const n of execNodes) {
    inDegree.set(n.id, 0);
    adj.set(n.id, []);
  }

  for (const e of edges) {
    if (!inDegree.has(e.source) || !inDegree.has(e.target)) continue;
    adj.get(e.source)!.push(e.target);
    inDegree.set(e.target, (inDegree.get(e.target) ?? 0) + 1);
  }

  const waves: string[][] = [];
  let currentWave = execNodes.filter((n) => (inDegree.get(n.id) ?? 0) === 0).map((n) => n.id);
  let processed = 0;

  while (currentWave.length > 0) {
    waves.push(currentWave);
    processed += currentWave.length;
    const nextWave: string[] = [];

    for (const id of currentWave) {
      for (const neighbor of adj.get(id) || []) {
        const deg = (inDegree.get(neighbor) ?? 1) - 1;
        inDegree.set(neighbor, deg);
        if (deg === 0) {
          nextWave.push(neighbor);
        }
      }
    }
    currentWave = nextWave;
  }

  if (processed !== execNodes.length) return null;
  return waves;
}

export function validateWorkflow(nodes: StudioNode[], edges: Edge[]): {
  ok: boolean;
  issues: ValidationIssue[];
  waves: string[][];
} {
  const issues: ValidationIssue[] = [];

  const execNodes = nodes.filter((n) => n.data.kind !== 'groupBox');
  if (execNodes.length === 0) {
    issues.push({ message: 'Der Workflow ist leer. Füge zuerst mindestens einen Baustein hinzu.' });
    return { ok: false, issues, waves: [] };
  }

  const waves = computeExecutionWaves(nodes, edges);
  if (!waves) {
    issues.push({ message: 'Der Graph enthält eine Schleife (Zyklus). Bitte entferne die Rückverbindung.' });
    return { ok: false, issues, waves: [] };
  }

  // Helpful content checks (Postel: only block genuinely empty inputs without upstream)
  const incomingByTarget = new Map<string, Edge[]>();
  for (const e of edges) {
    const list = incomingByTarget.get(e.target) || [];
    list.push(e);
    incomingByTarget.set(e.target, list);
  }

  for (const node of nodes) {
    const incoming = incomingByTarget.get(node.id) || [];
    if (node.data.kind === 'textInput' && !node.data.config.text?.trim()) {
      issues.push({
        nodeId: node.id,
        message: `„${node.data.label}“ hat noch keinen Text. Öffne den Node im Inspector und gib ein Thema ein.`,
      });
    }
    if (node.data.kind === 'imageInput' && !node.data.config.imagePath) {
      issues.push({
        nodeId: node.id,
        message: `„${node.data.label}“ hat noch kein hochgeladenes Bild.`,
      });
    }
    if (
      node.data.kind === 'imageBatch' &&
      (!node.data.config.batchImages || node.data.config.batchImages.length === 0)
    ) {
      issues.push({
        nodeId: node.id,
        message: `„${node.data.label}“ enthält noch keine Bilder. Lade mindestens ein Bild hoch.`,
      });
    }
    if (node.data.kind === 'styleReview' && incoming.length === 0) {
      issues.push({
        nodeId: node.id,
        message: `„${node.data.label}“ muss mit mindestens einem Ergebnis-Bild verbunden sein.`,
      });
    }
    if (node.data.kind === 'aiSelector' && incoming.length === 0) {
      issues.push({
        nodeId: node.id,
        message: `„${node.data.label}“ muss mit Output-Shots oder einem Referenzbild verbunden sein.`,
      });
    }
    if (
      node.data.kind === 'frameSequence' &&
      incoming.length === 0 &&
      !node.data.config.transitionPrompt?.trim()
    ) {
      issues.push({
        nodeId: node.id,
        message: `„${node.data.label}“ braucht mindestens einen Start-Frame oder eine Übergangs-Beschreibung.`,
      });
    }
    if (node.data.kind === 'webResearch' && !node.data.config.query?.trim() && incoming.length === 0) {
      issues.push({
        nodeId: node.id,
        message: `„${node.data.label}“ braucht eine Suchanfrage oder einen verbundenen Text-Input.`,
      });
    }
    if (node.data.kind === 'imageGenerate' && !node.data.config.prompt?.trim() && incoming.length === 0) {
      issues.push({
        nodeId: node.id,
        message: `„${node.data.label}“ braucht einen Bild-Prompt oder einen verbundenen Prompt-Input.`,
      });
    }
    if (node.data.kind === 'figmaPush') {
      const parsed = parseFigmaUrl(node.data.config.figmaUrl || '');
      if (!parsed.fileKey && !node.data.config.figmaFileKey) {
        issues.push({
          nodeId: node.id,
          message: `„${node.data.label}“ braucht einen gültigen Figma-Link (z. B. figma.com/design/…).`,
        });
      }
      if (incoming.length === 0) {
        issues.push({
          nodeId: node.id,
          message: `„${node.data.label}“ muss mit mindestens einem Bild- oder Text-Node verbunden sein.`,
        });
      }
    }
  }

  return { ok: issues.length === 0, issues, waves };
}

export function parseFigmaUrl(rawUrl: string): {
  fileKey: string;
  nodeId: string;
  fileType: 'design' | 'board' | 'slides' | 'file' | null;
} {
  const trimmed = rawUrl.trim();
  if (!trimmed) return { fileKey: '', nodeId: '', fileType: null };
  try {
    const url = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
    if (!url.hostname.includes('figma.com')) {
      return { fileKey: '', nodeId: '', fileType: null };
    }
    const match = url.pathname.match(/\/(design|board|slides|file)\/([0-9a-zA-Z]{10,128})/);
    const fileType = (match?.[1] as 'design' | 'board' | 'slides' | 'file' | undefined) ?? null;
    const fileKey = match?.[2] ?? '';
    const rawNode = url.searchParams.get('node-id') || '';
    const nodeId = rawNode ? rawNode.replace(/-/g, ':') : '';
    return { fileKey, nodeId, fileType };
  } catch {
    return { fileKey: '', nodeId: '', fileType: null };
  }
}
