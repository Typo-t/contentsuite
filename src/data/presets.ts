import type { WorkflowPreset } from '../types/workflow';

export const WORKFLOW_PRESETS: WorkflowPreset[] = [
  {
    id: 'analog-editorial-hero',
    title: '35mm Editorial Hero Shot',
    subtitle: 'Dein Foto + kurze Outfit/Szene-Idee → realistischer Low-Angle 35mm-Look',
    badge: '5 Nodes',
    nodes: [
      {
        id: 'shot-ref-person',
        type: 'imageInput',
        position: { x: 30, y: 40 },
        data: {
          kind: 'imageInput',
          label: 'Dein Porträt-Foto',
          config: {
            caption: 'Gesicht & Identität exakt aus diesem Referenzfoto übernehmen',
            imageUrl: '',
            imagePath: '',
            imageName: '',
          },
        },
      },
      {
        id: 'shot-brief',
        type: 'textInput',
        position: { x: 30, y: 310 },
        data: {
          kind: 'textInput',
          label: 'Outfit & Szene (nur hier ändern)',
          config: {
            text: 'Schwarze schlichte Cap, hochgeschlossene schwarz-cremefarbene Puffer-Jacke mit Metall-Reißverschluss, orange-kupfer verspiegelte Sport-/Shield-Sonnenbrille. Ruhiger, selbstbewusster Blick leicht nach oben links an der Kamera vorbei. Minimalistischer hellgrauer, leicht bewölkter Himmel als ruhiger Hintergrund.',
            contentPillar: 'identity',
            audience: 'Personal Brand / Editorial Social Feed',
          },
        },
      },
      {
        id: 'shot-prompt-builder',
        type: 'llmText',
        position: { x: 370, y: 290 },
        data: {
          kind: 'llmText',
          label: '35mm Art-Director Prompt',
          config: {
            instruction:
              'Baue aus der Outfit/Szene-Idee einen präzisen englischen Fotografie-Prompt im Stil eines hochwertigen analogen Streetwear-Editorial-Shots: (1) Slight low-angle hero perspective (camera below chin looking slightly up, tight chest-up bust framing), (2) Directional natural daylight from upper-left with crisp sculptural shadow falloff on the right side & under the cap brim, no artificial fill light, (3) Minimalist uncluttered matte overcast sky/wall backdrop, (4) Unretouched raw realism: visible skin pores, beard stubble, authentic fabric weave & seams, zero plastic smoothing, (5) Authentic 35mm analog film texture: pronounced organic film grain, subtle micro-dust specks and vintage print character, muted monochrome palette with one bold focal color accent.',
            tone: 'editorial',
            outputFormat: 'image-prompt',
          },
        },
      },
      {
        id: 'shot-render',
        type: 'imageGenerate',
        position: { x: 720, y: 150 },
        data: {
          kind: 'imageGenerate',
          label: 'Editorial Hero Shot',
          config: {
            prompt:
              'Exakte Identität, Gesichtsstruktur und Bart/Haare der Person aus dem Referenzbild bewahren. Inszenierung strikt nach dem 35mm Art-Director Prompt: Low-Angle Hero-Perspektive, harter natürlicher Tageslicht-Kontrast, echte Haut- & Stofftextur, sichtbares 35mm-Filmkorn, dezente analoge Staub-Patina, kein glatter KI-Look.',
            aspectRatio: '1:1',
            stylePreset: 'editorial-35mm',
            brandColorHint: 'Mattschwarz, Creme/Off-White, kühles Nebelgrau + 1 markanter Orange/Kupfer-Akzent',
          },
        },
      },
      {
        id: 'shot-output',
        type: 'outputGallery',
        position: { x: 1060, y: 150 },
        data: {
          kind: 'outputGallery',
          label: 'Fertiger Editorial Shot',
          config: {
            exportLabel: '35mm Editorial Hero Shot (1:1)',
          },
        },
      },
    ],
    edges: [
      {
        id: 'es-1',
        source: 'shot-brief',
        sourceHandle: 'out-text',
        target: 'shot-prompt-builder',
        targetHandle: 'in-text',
      },
      {
        id: 'es-2',
        source: 'shot-ref-person',
        sourceHandle: 'out-image',
        target: 'shot-render',
        targetHandle: 'in-ref',
      },
      {
        id: 'es-3',
        source: 'shot-prompt-builder',
        sourceHandle: 'out-text',
        target: 'shot-render',
        targetHandle: 'in-prompt',
      },
      {
        id: 'es-4',
        source: 'shot-render',
        sourceHandle: 'out-image',
        target: 'shot-output',
        targetHandle: 'in-image',
      },
      {
        id: 'es-5',
        source: 'shot-prompt-builder',
        sourceHandle: 'out-text',
        target: 'shot-output',
        targetHandle: 'in-text',
      },
    ],
  },
  {
    id: 'social-post-visual',
    title: 'Social-Media-Post + Visual',
    subtitle: 'Brief → Post nach Content-Pillar + 35mm-Editorial-Bild → Output',
    badge: '4 Nodes',
    nodes: [
      {
        id: 'brief-1',
        type: 'textInput',
        position: { x: 40, y: 150 },
        data: {
          kind: 'textInput',
          label: 'Content-Briefing',
          config: {
            text: 'Warum eine klare Botschaft mehr Anfragen bringt als 10 neue Website-Features. 3 konkrete Schritte für lokale Dienstleister.',
            contentPillar: 'beliefs',
            audience: 'Handwerker & lokale Dienstleister',
          },
        },
      },
      {
        id: 'llm-copy',
        type: 'llmText',
        position: { x: 380, y: 40 },
        data: {
          kind: 'llmText',
          label: 'LinkedIn / IG Post',
          config: {
            instruction:
              'Schreibe einen scannbaren Social-Post (Hook ohne Happy Talk, 3 klare Punkte, 1 natürlicher CTA) nach Beliefs-Pillar.',
            tone: 'duzen-direkt',
            outputFormat: 'social-post',
          },
        },
      },
      {
        id: 'img-gen',
        type: 'imageGenerate',
        position: { x: 380, y: 290 },
        data: {
          kind: 'imageGenerate',
          label: 'Editorial Visual',
          config: {
            prompt:
              'Authentische Werkstatt-Szene: Handwerker skizziert klares Konzept auf Papier am Holz-Arbeitstisch, warmes Seitenlicht, 35mm f/1.8, feines Filmkorn, keine Stock-Optik.',
            aspectRatio: '4:5',
            stylePreset: 'editorial-35mm',
            brandColorHint: 'Warme Neutraltöne mit dezentem Kupfer/Amber-Akzent',
          },
        },
      },
      {
        id: 'out-1',
        type: 'outputGallery',
        position: { x: 740, y: 150 },
        data: {
          kind: 'outputGallery',
          label: 'Fertiges Post-Paket',
          config: {
            exportLabel: 'Social Post + 4:5 Visual',
          },
        },
      },
    ],
    edges: [
      {
        id: 'e-brief-copy',
        source: 'brief-1',
        sourceHandle: 'out-text',
        target: 'llm-copy',
        targetHandle: 'in-text',
      },
      {
        id: 'e-brief-img',
        source: 'brief-1',
        sourceHandle: 'out-text',
        target: 'img-gen',
        targetHandle: 'in-prompt',
      },
      {
        id: 'e-copy-out',
        source: 'llm-copy',
        sourceHandle: 'out-text',
        target: 'out-1',
        targetHandle: 'in-text',
      },
      {
        id: 'e-img-out',
        source: 'img-gen',
        sourceHandle: 'out-image',
        target: 'out-1',
        targetHandle: 'in-image',
      },
    ],
  },
  {
    id: 'research-script-thumb',
    title: 'Recherche → Skript & Thumbnail',
    subtitle: 'Aktuelle Fakten aus dem Web → Kurzvideo-Skript + 16:9 Thumbnail',
    badge: '5 Nodes',
    nodes: [
      {
        id: 'brief-2',
        type: 'textInput',
        position: { x: 30, y: 160 },
        data: {
          kind: 'textInput',
          label: 'Thema',
          config: {
            text: 'Lokale KI-Workflows 2026 ohne teure Cloud-Abos',
            contentPillar: 'education',
            audience: 'Solo-Unternehmer & Creator',
          },
        },
      },
      {
        id: 'web-2',
        type: 'webResearch',
        position: { x: 320, y: 160 },
        data: {
          kind: 'webResearch',
          label: 'Trend-Recherche',
          config: {
            query: 'Local AI workflow tools trends 2026 creators',
            focus: 'trends',
          },
        },
      },
      {
        id: 'llm-script',
        type: 'llmText',
        position: { x: 620, y: 40 },
        data: {
          kind: 'llmText',
          label: '60s Video-Skript',
          config: {
            instruction:
              'Erstelle ein knackiges 60-Sekunden-Skript mit starkem 3-Sekunden-Hook, 3 belegten Fakten und klarem Abschluss.',
            tone: 'duzen-direkt',
            outputFormat: 'script',
          },
        },
      },
      {
        id: 'img-thumb',
        type: 'imageGenerate',
        position: { x: 620, y: 290 },
        data: {
          kind: 'imageGenerate',
          label: '16:9 Thumbnail-Basis',
          config: {
            prompt:
              'Minimalistischer dunkler Studio-Arbeitsplatz mit glühendem warmem Bernstein-Lichtakzent, klare Komposition mit Freiraum links für Titeltext, 35mm Objektiv.',
            aspectRatio: '16:9',
            stylePreset: 'clean-studio',
            brandColorHint: 'Tiefes Anthrazit + Signal-Amber',
          },
        },
      },
      {
        id: 'out-2',
        type: 'outputGallery',
        position: { x: 960, y: 150 },
        data: {
          kind: 'outputGallery',
          label: 'Video-Paket',
          config: {
            exportLabel: 'Skript + Thumbnail',
          },
        },
      },
    ],
    edges: [
      {
        id: 'e2-1',
        source: 'brief-2',
        sourceHandle: 'out-text',
        target: 'web-2',
        targetHandle: 'in-text',
      },
      {
        id: 'e2-2',
        source: 'web-2',
        sourceHandle: 'out-research',
        target: 'llm-script',
        targetHandle: 'in-research',
      },
      {
        id: 'e2-3',
        source: 'brief-2',
        sourceHandle: 'out-text',
        target: 'llm-script',
        targetHandle: 'in-text',
      },
      {
        id: 'e2-4',
        source: 'llm-script',
        sourceHandle: 'out-text',
        target: 'out-2',
        targetHandle: 'in-text',
      },
      {
        id: 'e2-5',
        source: 'img-thumb',
        sourceHandle: 'out-image',
        target: 'out-2',
        targetHandle: 'in-image',
      },
    ],
  },
  {
    id: 'image-remix',
    title: 'Bild-Referenz → Stil-Transfer',
    subtitle: 'Eigenes Foto hochladen + Anweisung → neues Brand-Visual erzeugen',
    badge: '4 Nodes',
    nodes: [
      {
        id: 'img-in-3',
        type: 'imageInput',
        position: { x: 40, y: 60 },
        data: {
          kind: 'imageInput',
          label: 'Ausgangsbild',
          config: {
            caption: 'Produkt- oder Referenzfoto hier hochladen',
          },
        },
      },
      {
        id: 'brief-3',
        type: 'textInput',
        position: { x: 40, y: 310 },
        data: {
          kind: 'textInput',
          label: 'Stil-Anweisung',
          config: {
            text: 'Setze das Motiv in eine ruhige, warme Editorial-Studio-Szene mit weichem Seitenlicht und natürlicher Holz-/Steintextur.',
            contentPillar: 'identity',
          },
        },
      },
      {
        id: 'img-gen-3',
        type: 'imageGenerate',
        position: { x: 400, y: 170 },
        data: {
          kind: 'imageGenerate',
          label: 'Brand-Remix',
          config: {
            prompt: 'Übernehme das Hauptmotiv aus dem Referenzbild und inszeniere es exakt nach der Stil-Anweisung.',
            aspectRatio: '1:1',
            stylePreset: 'minimal-product',
            brandColorHint: 'Warmes Off-White, dunkles Holz, Kupfer-Akzent',
          },
        },
      },
      {
        id: 'out-3',
        type: 'outputGallery',
        position: { x: 760, y: 170 },
        data: {
          kind: 'outputGallery',
          label: 'Finales Visual',
          config: {
            exportLabel: 'Brand Visual 1:1',
          },
        },
      },
    ],
    edges: [
      {
        id: 'e3-1',
        source: 'img-in-3',
        sourceHandle: 'out-image',
        target: 'img-gen-3',
        targetHandle: 'in-ref',
      },
      {
        id: 'e3-2',
        source: 'brief-3',
        sourceHandle: 'out-text',
        target: 'img-gen-3',
        targetHandle: 'in-prompt',
      },
      {
        id: 'e3-3',
        source: 'img-gen-3',
        sourceHandle: 'out-image',
        target: 'out-3',
        targetHandle: 'in-image',
      },
    ],
  },
];
