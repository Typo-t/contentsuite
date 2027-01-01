import type { WorkflowPreset } from '../types/workflow';

export const WORKFLOW_PRESETS: WorkflowPreset[] = [
  {
    id: 'modelshoots-bulk-ref',
    title: 'Modelshoots: Bulk → Referenz-Look',
    subtitle: 'Multi-Angle Gesichts-Lock + Natürlichkeit + Auto Referenz-Analyse → 2K Studio-Shots',
    badge: '9 Nodes',
    nodes: [
      {
        id: 'groupBox-101',
        type: 'groupBox',
        position: { x: -15, y: -122 },
        zIndex: -1,
        style: { width: 1620, height: 760 },
        data: {
          kind: 'groupBox',
          label: 'Bulk → Referenz-Look (Universal)',
          config: {
            annotation:
              'Beliebige Hauptbilder in Bulk legen → alle werden im exakten Look des Referenz-Shots gerendert',
            groupTint: 'amber',
          },
        },
      },
      {
        id: 'imageBatch-101',
        type: 'imageBatch',
        position: { x: 20, y: 40 },
        data: {
          kind: 'imageBatch',
          label: 'Bulk: Hauptbilder',
          config: {
            batchImages: [],
            batchMode: 'sequential',
          },
        },
      },
      {
        id: 'imageInput-101',
        type: 'imageInput',
        position: { x: 20, y: 320 },
        data: {
          kind: 'imageInput',
          label: 'Referenz Shot (Ziel-Look)',
          config: {
            imageUrl: '',
            imagePath: '',
            imageName: '',
            caption:
              'Dieses Bild bestimmt Look, Licht, Pose, Outfit, Kamera & Filmkorn für alle Bulk-Bilder',
          },
        },
      },
      {
        id: 'faceLock-105',
        type: 'faceLock',
        position: { x: 411, y: -80 },
        data: {
          kind: 'faceLock',
          label: 'Gesichts-Lock (Abstände & Asymmetrie)',
          config: {
            faceLockMode: 'multi-angle-single-person',
            lockStrength: 'strict-asymmetry',
            antiBeautify: true,
            preserveHairAndBeard: true,
            eyeRegionLock: true,
          },
        },
      },
      {
        id: 'realismControl-104',
        type: 'realismControl',
        position: { x: 414, y: 196 },
        data: {
          kind: 'realismControl',
          label: 'Natürlichkeit & Kamera',
          config: {
            grainLevel: 65,
            motionBlur: 18,
            skinDetail: 90,
            lightingStyle: 'from-reference',
            expressionStyle: 'candid-unposed',
            lensProfile: 'from-reference',
          },
        },
      },
      {
        id: 'shot-brief',
        type: 'textInput',
        position: { x: 350, y: 430 },
        data: {
          kind: 'textInput',
          label: 'Zusatz-Wunsch (optional)',
          config: {
            text: 'Übernimm exakt den Look, das Licht, die Kameraperspektive, das Outfit, den Hintergrund und die analoge 35mm-Textur aus dem Referenz Shot — aber mit der exakten Person aus dem jeweiligen Bulk-Bild.',
            contentPillar: 'identity',
            audience: 'Modelshoots / Editorial',
          },
        },
      },
      {
        id: 'shot-prompt-builder',
        type: 'llmText',
        position: { x: 670, y: 370 },
        data: {
          kind: 'llmText',
          label: 'Auto Referenz-Analyse',
          config: {
            instruction:
              'Analysiere das AKTUELL verbundene Referenz-Bild (IMAGE) frisch als Art-Director und gib NUR einen präzisen englischen Fotografie-Prompt aus (keine Einleitung, kein Markdown, keine Midjourney-Flags). Ignoriere Identität, Gesicht, Augenform, Augenlider, Augenbrauen & Geschlecht der Person im Referenzbild KOMPLETT (keine Wörter wie almond/piercing eyes; Person & Augenpartie kommen ausschließlich aus dem Bulk-Foto!) und beschreibe EXAKT aus dem neuen Referenzbild: (1) Kamerawinkel, Brennweite & Framing, (2) Lichtrichtung, Farbtemperatur & Schattenkontrast, (3) exaktes Outfit, Kleidung, Requisiten & Pose/Blickrichtung, (4) exakter Hintergrund & Umgebung, (5) analoge Filmtextur.',
            tone: 'editorial',
            outputFormat: 'image-prompt',
          },
        },
      },
      {
        id: 'shot-render',
        type: 'imageGenerate',
        position: { x: 894, y: -17 },
        data: {
          kind: 'imageGenerate',
          label: 'Bulk → Referenz-Look',
          config: {
            prompt:
              'STRICT IDENTITY + STYLE TRANSFER: Preserve 100% of the facial identity, bone structure, skin tone, hair/beard, and natural features of the person in IMAGE 1 (Bulk Subject). Place that exact person into the EXACT visual world, camera angle, lighting, shadow contrast, outfit, background, and raw 35mm analog film texture of IMAGE 2 (Target Style Reference). Unretouched photographic realism, visible skin pores, zero plastic AI smoothing.',
            aspectRatio: '1:1',
            imageSize: '2K',
            stylePreset: 'clean-studio',
            brandColorHint: 'Exakt aus dem Referenz Shot übernehmen',
          },
        },
      },
      {
        id: 'styleReview-102',
        type: 'styleReview',
        position: { x: 1080, y: 370 },
        data: {
          kind: 'styleReview',
          label: 'KI-Review (Style & Identität)',
          config: {
            reviewCriteria:
              'Prüfe NUR ob Outfit, Pose, Licht, Hintergrund und 35mm-Look zum Referenz-Shot passen — die Person/das Gesicht MUSS aber vom Bulk-Foto stammen (NICHT vom Schauspieler im Referenzbild!).',
            injectTargetNodeId: '',
            reviewRounds: 1,
          },
        },
      },
      {
        id: 'outputGallery-103',
        type: 'outputGallery',
        position: { x: 1300, y: 40 },
        data: {
          kind: 'outputGallery',
          label: 'Fertige Bulk-Shots',
          config: {
            exportLabel: 'Modelshoots Bulk-Ergebnisse',
          },
        },
      },
    ],
    edges: [
      {
        id: 'e-ref-to-analyzer',
        source: 'imageInput-101',
        sourceHandle: 'out-image',
        target: 'shot-prompt-builder',
        targetHandle: 'in-image',
      },
      {
        id: 'e-brief-to-analyzer',
        source: 'shot-brief',
        sourceHandle: 'out-text',
        target: 'shot-prompt-builder',
        targetHandle: 'in-text',
      },
      {
        id: 'e-bulk-to-facelock',
        source: 'imageBatch-101',
        sourceHandle: 'out-image',
        target: 'faceLock-105',
        targetHandle: 'in-image',
      },
      {
        id: 'e-facelock-to-render',
        source: 'faceLock-105',
        sourceHandle: 'out-image',
        target: 'shot-render',
        targetHandle: 'in-ref',
      },
      {
        id: 'e-facelock-text-to-render',
        source: 'faceLock-105',
        sourceHandle: 'out-text',
        target: 'shot-render',
        targetHandle: 'in-prompt',
      },
      {
        id: 'e-realism-to-render',
        source: 'realismControl-104',
        sourceHandle: 'out-text',
        target: 'shot-render',
        targetHandle: 'in-prompt',
      },
      {
        id: 'e-prompt-to-render',
        source: 'shot-prompt-builder',
        sourceHandle: 'out-text',
        target: 'shot-render',
        targetHandle: 'in-prompt',
      },
      {
        id: 'e-render-to-review',
        source: 'shot-render',
        sourceHandle: 'out-image',
        target: 'styleReview-102',
        targetHandle: 'in-image',
      },
      {
        id: 'e-ref-to-review',
        source: 'imageInput-101',
        sourceHandle: 'out-image',
        target: 'styleReview-102',
        targetHandle: 'in-ref',
      },
      {
        id: 'e-prompt-to-review',
        source: 'shot-prompt-builder',
        sourceHandle: 'out-text',
        target: 'styleReview-102',
        targetHandle: 'in-prompt',
      },
      {
        id: 'e-render-to-output',
        source: 'shot-render',
        sourceHandle: 'out-image',
        target: 'outputGallery-103',
        targetHandle: 'in-image',
      },
      {
        id: 'e-review-to-output',
        source: 'styleReview-102',
        sourceHandle: 'out-text',
        target: 'outputGallery-103',
        targetHandle: 'in-text',
      },
    ],
  },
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
