import type { NodeKind, NodeConfig, PortDefinition } from '../types/workflow';

export interface NodeCatalogEntry {
  kind: NodeKind;
  title: string;
  shortDesc: string;
  category: 'input' | 'ai' | 'output';
  categoryLabel: string;
  inputs: PortDefinition[];
  outputs: PortDefinition[];
  defaultConfig: NodeConfig;
}

export const NODE_CATALOG: Record<NodeKind, NodeCatalogEntry> = {
  textInput: {
    kind: 'textInput',
    title: 'Brief / Text-Input',
    shortDesc: 'Thema, Zielgruppe oder Stichpunkte als Startpunkt',
    category: 'input',
    categoryLabel: 'Eingabe',
    inputs: [],
    outputs: [{ id: 'out-text', label: 'Text', type: 'text' }],
    defaultConfig: {
      text: '',
      contentPillar: 'education',
      audience: '',
    },
  },
  imageInput: {
    kind: 'imageInput',
    title: 'Bild-Upload',
    shortDesc: 'Referenzbild oder Produktfoto vom PC laden',
    category: 'input',
    categoryLabel: 'Eingabe',
    inputs: [],
    outputs: [{ id: 'out-image', label: 'Bild', type: 'image' }],
    defaultConfig: {
      imageUrl: '',
      imagePath: '',
      imageName: '',
      caption: '',
    },
  },
  imageBatch: {
    kind: 'imageBatch',
    title: 'Bilder-Batch',
    shortDesc: 'Viele Bilder hochladen und nacheinander abarbeiten',
    category: 'input',
    categoryLabel: 'Eingabe',
    inputs: [],
    outputs: [{ id: 'out-image', label: 'Bilder', type: 'image' }],
    defaultConfig: {
      batchImages: [],
      batchMode: 'sequential',
    },
  },
  faceLock: {
    kind: 'faceLock',
    title: 'Gesichts-Lock',
    shortDesc: 'Liest exakte Abstände & Asymmetrien pro Foto aus (Anti-Beautification)',
    category: 'ai',
    categoryLabel: 'KI-Aktion',
    inputs: [{ id: 'in-image', label: 'Bilder', type: 'image', required: false }],
    outputs: [
      { id: 'out-image', label: 'Bilder', type: 'image' },
      { id: 'out-text', label: 'Gesichts-Spec', type: 'text' },
    ],
    defaultConfig: {
      faceLockMode: 'multi-angle-single-person',
      lockStrength: 'strict-asymmetry',
      antiBeautify: true,
      preserveHairAndBeard: true,
      eyeRegionLock: true,
    },
  },
  realismControl: {
    kind: 'realismControl',
    title: 'Natürlichkeit',
    shortDesc: 'Filmkorn, Bewegungsunschärfe, Licht, Mimik & Haut-Falten steuern',
    category: 'input',
    categoryLabel: 'Eingabe',
    inputs: [],
    outputs: [{ id: 'out-text', label: 'Realismus', type: 'text' }],
    defaultConfig: {
      grainLevel: 65,
      motionBlur: 18,
      skinDetail: 88,
      flashIntensity: 0,
      lightingStyle: 'from-reference',
      expressionStyle: 'candid-unposed',
      lensProfile: 'from-reference',
    },
  },
  webResearch: {
    kind: 'webResearch',
    title: 'Web-Recherche',
    shortDesc: 'Aktuelle Fakten & Trends via Antigravity-Suche',
    category: 'ai',
    categoryLabel: 'KI-Aktion',
    inputs: [{ id: 'in-text', label: 'Thema', type: 'text', required: false }],
    outputs: [{ id: 'out-research', label: 'Fakten', type: 'research' }],
    defaultConfig: {
      query: '',
      focus: 'facts',
    },
  },
  llmText: {
    kind: 'llmText',
    title: 'KI-Text / Prompt',
    shortDesc: 'Posts, Skripte oder Bild-Prompts generieren',
    category: 'ai',
    categoryLabel: 'KI-Aktion',
    inputs: [
      { id: 'in-text', label: 'Kontext', type: 'text', required: false },
      { id: 'in-research', label: 'Fakten', type: 'research', required: false },
      { id: 'in-image', label: 'Bild', type: 'image', required: false },
    ],
    outputs: [{ id: 'out-text', label: 'Text', type: 'text' }],
    defaultConfig: {
      instruction: 'Schreibe einen klaren, direkt scannbaren Beitrag ohne Floskeln.',
      tone: 'duzen-direkt',
      outputFormat: 'social-post',
    },
  },
  imageGenerate: {
    kind: 'imageGenerate',
    title: 'KI-Bildgenerator',
    shortDesc: 'Bilder erzeugen & bearbeiten (Nano Banana)',
    category: 'ai',
    categoryLabel: 'KI-Aktion',
    inputs: [
      { id: 'in-prompt', label: 'Prompt', type: 'text', required: false },
      { id: 'in-ref', label: 'Referenz', type: 'image', required: false },
    ],
    outputs: [{ id: 'out-image', label: 'Bild', type: 'image' }],
    defaultConfig: {
      prompt: '',
      aspectRatio: '4:5',
      imageSize: '2K',
      stylePreset: 'editorial-35mm',
      brandColorHint: 'Warme Neutraltöne mit dezentem Kupfer/Amber-Akzent',
    },
  },
  styleReview: {
    kind: 'styleReview',
    title: 'KI-Review',
    shortDesc: 'Prüft Ergebnisse visuell, optimiert den Haupt-Prompt und dreht Runden',
    category: 'ai',
    categoryLabel: 'KI-Aktion',
    inputs: [
      { id: 'in-image', label: 'Ergebnis', type: 'image', required: false },
      { id: 'in-ref', label: 'Referenz', type: 'image', required: false },
      { id: 'in-prompt', label: 'Prompt', type: 'text', required: false },
    ],
    outputs: [{ id: 'out-text', label: 'Optimiert', type: 'text' }],
    defaultConfig: {
      reviewCriteria:
        'Prüfe Licht, 35mm-Filmkorn, Hauttextur, Gesichtstreue und Kontrast gegen das Referenzbild. Formuliere präzise Style-Optimierungen und injiziere sie in den Haupt-Prompt.',
      injectTargetNodeId: '',
      reviewRounds: 1,
    },
  },
  videoReview: {
    kind: 'videoReview',
    title: 'Video-Review',
    shortDesc: 'Einschaltbares Pacing- & Kontinuitäts-Review mit Optimierungs-Zyklen',
    category: 'ai',
    categoryLabel: 'KI-Aktion',
    inputs: [
      { id: 'in-frames', label: 'Frames', type: 'image', required: false },
      { id: 'in-ref', label: 'Identität', type: 'image', required: false },
      { id: 'in-prompt', label: 'Regie-Prompt', type: 'text', required: false },
    ],
    outputs: [{ id: 'out-text', label: 'Video-Review', type: 'text' }],
    defaultConfig: {
      reviewEnabled: true,
      reviewRounds: 1,
      maxDurationSec: 10,
      injectTargetNodeId: '',
      reviewCriteria:
        'Prüfe 10s Action-Pacing, Identitätstreue über alle Frames, Übergang Studio → Wasser, Bewegungsdynamik und Lichtkontinuität. Injiziere Optimierungen in den Ziel-Baustein.',
    },
  },
  aiSelector: {
    kind: 'aiSelector',
    title: 'KI-Selektor',
    shortDesc: 'Wählt nach dem KI-Review die besten Shots aus und reicht sie weiter',
    category: 'ai',
    categoryLabel: 'KI-Aktion',
    inputs: [
      { id: 'in-gallery', label: 'Output-Shots', type: 'image', required: false },
      { id: 'in-ref', label: 'Referenz', type: 'image', required: false },
      { id: 'in-review', label: 'KI-Review', type: 'text', required: false },
    ],
    outputs: [
      { id: 'out-image', label: 'Beste Shots', type: 'image' },
      { id: 'out-text', label: 'Auswahl-Notiz', type: 'text' },
    ],
    defaultConfig: {
      selectTopK: 1,
      selectionCriteria:
        'Wähle die realistischsten, hochwertigsten Shots mit bester Gesichtstreue, Lichtstimmung und 35mm-Textur im Vergleich zur Referenz.',
    },
  },
  frameSequence: {
    kind: 'frameSequence',
    title: 'Start → End Frame',
    shortDesc: 'Keyframe-Sequenz mit Charakter-Konsistenz-Check & MP4-Video-Export',
    category: 'ai',
    categoryLabel: 'KI-Aktion',
    inputs: [
      { id: 'in-identity', label: 'Identität', type: 'image', required: false },
      { id: 'in-start', label: 'Start-Frame', type: 'image', required: false },
      { id: 'in-end', label: 'End-Frame', type: 'image', required: false },
      { id: 'in-prompt', label: 'Übergang', type: 'text', required: false },
    ],
    outputs: [{ id: 'out-image', label: 'Frames / MP4', type: 'image' }],
    defaultConfig: {
      transitionPrompt:
        'Sanfte Kamerafahrt vom Start-Frame zum End-Frame: konsistentes Licht, gleiche Kleidung und Identität, kinoreifer 35mm-Look.',
      frameCount: 4,
      aspectRatio: '16:9',
      characterCheckEnabled: true,
      maxConsistencyRetries: 2,
      videoEngine: 'ffmpeg-cut',
    },
  },
  outputGallery: {
    kind: 'outputGallery',
    title: 'Output / Galerie',
    shortDesc: 'Sammelt finale Texte & Bilder zum Kopieren/Export',
    category: 'output',
    categoryLabel: 'Ergebnis',
    inputs: [
      { id: 'in-text', label: 'Text', type: 'text', required: false },
      { id: 'in-image', label: 'Bild', type: 'image', required: false },
      { id: 'in-any', label: 'Beliebig', type: 'any', required: false },
    ],
    outputs: [{ id: 'out-image', label: 'Bilder', type: 'image' }],
    defaultConfig: {
      exportLabel: 'Finale Deliverables',
    },
  },
  figmaPush: {
    kind: 'figmaPush',
    title: 'Figma Push',
    shortDesc: 'Lädt generierte Bilder/Texte direkt in dein Figma-Projekt',
    category: 'output',
    categoryLabel: 'Export',
    inputs: [
      { id: 'in-image', label: 'Bild', type: 'image', required: false },
      { id: 'in-text', label: 'Text', type: 'text', required: false },
    ],
    outputs: [],
    defaultConfig: {
      figmaUrl: '',
      figmaFileKey: '',
      figmaNodeId: '',
      figmaMode: 'new-frame',
      figmaScaleMode: 'FILL',
      figmaFrameName: '',
    },
  },
  groupBox: {
    kind: 'groupBox',
    title: 'Gruppe / Notiz',
    shortDesc: 'Visueller Rahmen zum Gruppieren und Beschriften auf dem Canvas',
    category: 'input',
    categoryLabel: 'Organisation',
    inputs: [],
    outputs: [],
    defaultConfig: {
      annotation: '',
      groupTint: 'neutral',
    },
  },
};

export const NODE_ORDER: NodeKind[] = [
  'textInput',
  'imageInput',
  'imageBatch',
  'faceLock',
  'realismControl',
  'webResearch',
  'llmText',
  'imageGenerate',
  'styleReview',
  'videoReview',
  'aiSelector',
  'frameSequence',
  'outputGallery',
  'figmaPush',
  'groupBox',
];

export const PORT_TYPE_LABEL: Record<string, string> = {
  text: 'TXT',
  image: 'IMG',
  research: 'WEB',
  any: 'ANY',
};
