import type { ActiveWorkflowPayload, NodeRunResult, RunState } from '../types/workflow';

interface InlinePart {
  inline_data: {
    mime_type: string;
    data: string;
  };
}

type GeminiPart = { text: string } | InlinePart;

interface InternalNodeRun extends NodeRunResult {
  perImageSpecs?: string[];
  multiAngleGroup?: boolean;
}

function sanitizeAntiSlopPrompt(prompt: string): string {
  return prompt
    .replace(
      /\b(hyper-?realistic|flawless|stunning|gorgeous|masterpiece|perfect skin|symmetrical face|almond eyes|piercing eyes|doe eyes|hunter eyes|cat eyes|8K|4K UHD|UHD)\b/gi,
      ''
    )
    .replace(/--(?:ar|v|style|q|s|chaos)\s+[^\s]+/gi, '')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

async function urlToInlinePart(url: string): Promise<InlinePart | null> {
  if (!url) return null;
  if (url.startsWith('data:')) {
    const match = /^data:([^;]+);base64,(.+)$/s.exec(url);
    if (!match) return null;
    return {
      inline_data: {
        mime_type: match[1] || 'image/jpeg',
        data: match[2],
      },
    };
  }
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Bild konnte nicht gelesen werden.'));
      reader.readAsDataURL(blob);
    });
    const match = /^data:([^;]+);base64,(.+)$/s.exec(dataUrl);
    if (!match) return null;
    return {
      inline_data: {
        mime_type: match[1] || blob.type || 'image/jpeg',
        data: match[2],
      },
    };
  } catch {
    return null;
  }
}

async function callGeminiGenerateContent(params: {
  apiKey: string;
  model: string;
  parts: GeminiPart[];
  expectImage?: boolean;
  aspectRatio?: string;
  imageSize?: '1K' | '2K';
  useGoogleSearch?: boolean;
}): Promise<{ text: string; images: Array<{ mimeType: string; base64: string }> }> {
  const trimmedKey = params.apiKey.trim();

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    params.model
  )}:generateContent?key=${encodeURIComponent(trimmedKey)}`;

  const generationConfig: Record<string, unknown> = {};
  if (params.expectImage) {
    generationConfig.responseModalities = ['TEXT', 'IMAGE'];
    const imgCfg: Record<string, string> = {};
    if (params.aspectRatio) imgCfg.aspectRatio = params.aspectRatio;
    if (params.imageSize === '2K' && !params.model.includes('2.5-flash')) {
      imgCfg.imageSize = '2K';
    }
    if (Object.keys(imgCfg).length > 0) {
      generationConfig.imageConfig = imgCfg;
    }
  }

  const body: Record<string, unknown> = {
    contents: [{ role: 'user', parts: params.parts }],
    ...(Object.keys(generationConfig).length > 0 ? { generationConfig } : {}),
    ...(params.useGoogleSearch ? { tools: [{ google_search: {} }] } : {}),
  };

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    let msg = `Gemini API Fehler (HTTP ${res.status})`;
    try {
      const parsed = JSON.parse(errText) as { error?: { message?: string } };
      if (parsed.error?.message) msg = `${msg}: ${parsed.error.message}`;
    } catch {
      if (errText) msg = `${msg}: ${errText.slice(0, 180)}`;
    }
    throw new Error(msg);
  }

  const json = (await res.json()) as {
    candidates?: Array<{
      content?: {
        parts?: Array<{
          text?: string;
          inlineData?: { mimeType?: string; data?: string };
          inline_data?: { mime_type?: string; data?: string };
        }>;
      };
    }>;
  };

  const outParts = json.candidates?.[0]?.content?.parts || [];
  const texts: string[] = [];
  const images: Array<{ mimeType: string; base64: string }> = [];

  for (const p of outParts) {
    if (p.text) texts.push(p.text);
    const inline = p.inlineData || p.inline_data;
    if (inline && 'data' in inline && inline.data) {
      const mimeType =
        ('mimeType' in inline ? inline.mimeType : undefined) ||
        ('mime_type' in inline ? inline.mime_type : undefined) ||
        'image/png';
      images.push({ mimeType, base64: inline.data });
    }
  }

  return { text: texts.join('\n').trim(), images };
}

function toDataUrl(img: { mimeType: string; base64: string }): string {
  return `data:${img.mimeType};base64,${img.base64}`;
}

export function startBrowserGeminiWorkflowRun(opts: {
  apiKey: string;
  workflow: ActiveWorkflowPayload;
  textModel: string;
  imageModel: string;
  onStateChange: (nextState: RunState) => void;
  onComplete?: (finalState: RunState) => void;
}): string {
  const runId = `run-${new Date().toISOString().replace(/[-:T.Z]/g, '').slice(0, 14)}`;
  const startedAt = new Date().toISOString();

  const nodeMap = new Map(opts.workflow.nodes.map((n) => [n.id, n]));
  const incomingEdges = new Map<string, ActiveWorkflowPayload['edges']>();
  for (const e of opts.workflow.edges) {
    const list = incomingEdges.get(e.target) || [];
    list.push(e);
    incomingEdges.set(e.target, list);
  }

  const internalNodes: Record<string, InternalNodeRun> = {};
  for (const n of opts.workflow.nodes) {
    if (n.kind === 'groupBox') continue;
    internalNodes[n.id] = { status: 'QUEUED', updatedAt: startedAt };
  }

  let runStatus: RunState['status'] = 'RUNNING';
  let promptInjections: Record<string, string> | undefined;

  const snapshot = (): RunState => {
    const cleanNodes: Record<string, NodeRunResult> = {};
    for (const [id, entry] of Object.entries(internalNodes)) {
      const { perImageSpecs: _specs, multiAngleGroup: _ma, ...rest } = entry;
      cleanNodes[id] = { ...rest };
    }
    return {
      runId,
      status: runStatus,
      startedAt,
      updatedAt: new Date().toISOString(),
      promptInjections: promptInjections ? { ...promptInjections } : undefined,
      nodes: cleanNodes,
    };
  };

  const flush = () => {
    opts.onStateChange(snapshot());
  };

  flush();

  const getUpstreamTexts = (nodeId: string, handleFilter?: string): string[] => {
    const edges = (incomingEdges.get(nodeId) || []).filter(
      (e) => !handleFilter || e.targetHandle === handleFilter
    );
    const out: string[] = [];
    for (const e of edges) {
      const res = internalNodes[e.source];
      if (res?.textOutput) out.push(res.textOutput);
    }
    return out;
  };

  const getUpstreamImages = (nodeId: string, handleFilter?: string): string[] => {
    const edges = (incomingEdges.get(nodeId) || []).filter(
      (e) => !handleFilter || e.targetHandle === handleFilter
    );
    const out: string[] = [];
    for (const e of edges) {
      const res = internalNodes[e.source];
      if (res?.imageUrls && res.imageUrls.length > 0) {
        out.push(...res.imageUrls);
      } else if (res?.imageUrl) {
        out.push(res.imageUrl);
      }
    }
    return Array.from(new Set(out));
  };

  const getUpstreamBatchSources = (
    nodeId: string
  ): {
    batchImages: string[];
    batchSpecs: string[];
    multiAngleGroup: boolean;
    staticRefs: string[];
  } => {
    const edges = incomingEdges.get(nodeId) || [];
    const batchImages: string[] = [];
    const batchSpecs: string[] = [];
    const staticRefs: string[] = [];
    let multiAngleGroup = false;

    const hasFaceLock = edges.some((e) => nodeMap.get(e.source)?.kind === 'faceLock');

    for (const e of edges) {
      const srcNode = nodeMap.get(e.source);
      const srcRes = internalNodes[e.source];
      if (!srcNode || !srcRes) continue;
      if (srcNode.kind === 'imageBatch' && hasFaceLock) continue;

      if (
        (srcNode.kind === 'imageBatch' || srcNode.kind === 'faceLock') &&
        srcRes.imageUrls &&
        srcRes.imageUrls.length > 0
      ) {
        if (srcRes.multiAngleGroup) multiAngleGroup = true;
        srcRes.imageUrls.forEach((u, idx) => {
          if (!batchImages.includes(u)) {
            batchImages.push(u);
            batchSpecs.push(srcRes.perImageSpecs?.[idx] || srcRes.perImageSpecs?.[0] || '');
          }
        });
      } else if (srcRes.imageUrls && srcRes.imageUrls.length > 0) {
        staticRefs.push(...srcRes.imageUrls);
      } else if (srcRes.imageUrl) {
        staticRefs.push(srcRes.imageUrl);
      }
    }
    return { batchImages, batchSpecs, multiAngleGroup, staticRefs };
  };

  void (async () => {
    let hadError = false;

    for (const wave of opts.workflow.executionWaves) {
      for (const nodeId of wave) {
        const node = nodeMap.get(nodeId);
        if (!node || node.kind === 'groupBox') continue;

        internalNodes[nodeId] = {
          status: 'RUNNING',
          updatedAt: new Date().toISOString(),
          summary: 'Läuft direkt im Browser über Gemini API…',
        };
        flush();

        try {
          const cfg = (node.config || {}) as Record<string, unknown>;

          if (node.kind === 'textInput') {
            internalNodes[nodeId] = {
              status: 'SUCCESS',
              updatedAt: new Date().toISOString(),
              textOutput: String(cfg.text || '').trim(),
              summary: 'Text-Input aktiv',
            };
          } else if (node.kind === 'imageInput') {
            internalNodes[nodeId] = {
              status: 'SUCCESS',
              updatedAt: new Date().toISOString(),
              imageUrl: String(cfg.imageUrl || ''),
              imagePath: String(cfg.imagePath || ''),
              summary: String(cfg.imageName || 'Bild geladen'),
            };
          } else if (node.kind === 'imageBatch') {
            const batch = Array.isArray(cfg.batchImages)
              ? (cfg.batchImages as Array<{ url: string }>).map((b) => b.url)
              : [];
            internalNodes[nodeId] = {
              status: 'SUCCESS',
              updatedAt: new Date().toISOString(),
              imageUrls: batch,
              imageUrl: batch[0],
              summary: `${batch.length} Bilder bereit`,
            };
          } else if (node.kind === 'faceLock') {
            const inputImgs = getUpstreamImages(nodeId);
            if (inputImgs.length === 0) {
              throw new Error('Gesichts-Lock braucht mindestens ein verbundenes Bild oder Bilder-Batch.');
            }
            const strict = cfg.lockStrength !== 'balanced';
            const antiBeautify = cfg.antiBeautify !== false;
            const preserveHair = cfg.preserveHairAndBeard !== false;
            const eyeRegionLock = cfg.eyeRegionLock !== false;
            const isMultiAngle = cfg.faceLockMode !== 'per-photo-batch' && inputImgs.length > 1;

            const forensicPrompt = [
              isMultiAngle
                ? 'All attached photos show the EXACT SAME PERSON from multiple angles. Synthesize ONE unified, clinical forensic 3D facial geometry description across all angles so an image generator preserves their EXACT identity.'
                : 'Perform a concise, clinical forensic facial geometry description of the person in this photo so an image generator preserves their EXACT identity.',
              'Measure & describe ONLY objective physical structure (crisp bullet points in English):',
              eyeRegionLock
                ? [
                    '- PERIORBITAL / EYE-REGION LOCK (HIGHEST PRIORITY):',
                    '  * Canthal tilt (exact inner-to-outer corner angle: negative/downturned, neutral/horizontal, or slightly positive) and exact eye aperture height (narrow/squinted vs medium vs wide) — NEVER enlarge or tilt upward.',
                    '  * Upper eyelid crease & hooding (exact visible lid exposure in mm, hooded/deep-set/monolid/prominent, plus exact left-vs-right eyelid asymmetry).',
                    '  * Eyebrow-to-eye distance (low-set/close vs medium vs high), brow shape (straight/flat vs arched), thickness, density, and inner-brow spacing over the nasal bridge.',
                    '  * Lower eyelid contour, tear trough, subtle under-eye shadows/creases/aegyo-sal, exact intercanthal eye spacing (relative to one eye width), iris color, and sclera visibility.',
                  ].join('\n')
                : '- Exact eye spacing (narrow/average/wide interpupillary distance), eye shape, brow thickness/arch, and any subtle left-vs-right eyelid or brow asymmetry.',
              '- Exact nose bridge width, nose length, tip shape, nostril shape, piercings/marks, and philtrum distance (nose-to-upper-lip ratio).',
              '- Exact mouth width, lip fullness ratio (upper vs lower), chin projection, jawline width/angle, and natural facial asymmetry.',
              '- Exact skin undertone, age estimate, and visible natural marks/freckles/redness/texture.',
              preserveHair
                ? '- Exact hairline, hair texture/color, and exact facial hair state (if clean-shaven state CLEAN-SHAVEN; if bearded describe exact color/density/pattern).'
                : '',
              antiBeautify
                ? 'End with one mandatory rule: DO NOT beautify, idealize, enlarge the eyes, lift the eyebrows, erase under-eye creases/hooded lids, slim, or symmetrize this face; preserve every natural proportion and asymmetry verbatim.'
                : '',
              strict ? 'Be uncompromisingly specific about proportions and natural asymmetries.' : '',
            ]
              .filter(Boolean)
              .join('\n');

            if (isMultiAngle) {
              internalNodes[nodeId].progressLabel = `Multi-Angle (${Math.min(6, inputImgs.length)} Winkel)`;
              flush();
              const parts: GeminiPart[] = [{ text: forensicPrompt }];
              for (const u of inputImgs.slice(0, 6)) {
                const p = await urlToInlinePart(u);
                if (p) parts.push(p);
              }
              const res = await callGeminiGenerateContent({
                apiKey: opts.apiKey,
                model: opts.textModel,
                parts,
              });
              const unifiedSpec = res.text.trim();
              internalNodes[nodeId] = {
                status: 'SUCCESS',
                updatedAt: new Date().toISOString(),
                imageUrl: inputImgs[0],
                imageUrls: inputImgs.slice(0, 6),
                perImageSpecs: [unifiedSpec],
                multiAngleGroup: true,
                textOutput: unifiedSpec,
                summary: `Multi-Angle Fusion (${Math.min(6, inputImgs.length)} Winkel → 1 Person)`,
              };
            } else {
              const specs: string[] = [];
              for (let i = 0; i < inputImgs.length; i++) {
                internalNodes[nodeId].progressLabel = `Gesicht ${i + 1}/${inputImgs.length}`;
                flush();
                const imgPart = await urlToInlinePart(inputImgs[i]);
                if (!imgPart) {
                  specs.push('');
                  continue;
                }
                const res = await callGeminiGenerateContent({
                  apiKey: opts.apiKey,
                  model: opts.textModel,
                  parts: [{ text: forensicPrompt }, imgPart],
                });
                specs.push(res.text.trim());
              }
              internalNodes[nodeId] = {
                status: 'SUCCESS',
                updatedAt: new Date().toISOString(),
                imageUrl: inputImgs[0],
                imageUrls: inputImgs,
                perImageSpecs: specs,
                multiAngleGroup: false,
                textOutput: specs.map((s, idx) => `--- Bild ${idx + 1} ---\n${s}`).join('\n\n'),
                summary: `${inputImgs.length} ${inputImgs.length === 1 ? 'Gesicht' : 'Gesichter'} biometrisch gelockt`,
              };
            }
          } else if (node.kind === 'realismControl') {
            const grain = Number(cfg.grainLevel ?? 65);
            const blur = Number(cfg.motionBlur ?? 18);
            const skin = Number(cfg.skinDetail ?? 88);
            const flash = Number(cfg.flashIntensity ?? 0);
            const lightingKey = String(cfg.lightingStyle || 'from-reference');
            const lensKey = String(cfg.lensProfile || 'from-reference');

            const lightingMap: Record<string, string> = {
              'diffused-natural':
                'diffused overcast natural daylight with soft organic wrap and no artificial studio fill',
              'window-side':
                'soft directional 45-degree natural window side-lighting with authentic shadow falloff',
              'hard-sun':
                'crisp directional natural sunlight with bold sculptural shadows and high editorial contrast',
              'direct-flash':
                'raw direct on-camera flash snapshot creating authentic crisp shadow falloff directly behind the subject and natural subtle skin shine',
              'ambient-mixed': 'authentic unpolished real-world ambient lighting without studio fill light',
            };
            const exprMap: Record<string, string> = {
              'candid-unposed':
                'candid, unposed, caught-in-the-moment natural expression (no staged stock smile)',
              'relaxed-micro':
                'relaxed authentic face with subtle natural micro-expressions and asymmetry',
              'focused-raw': 'calm, focused, raw editorial expression with natural eye tension',
              'subtle-smile': 'subtle genuine smile with authentic crow’s feet and natural laugh lines',
            };
            const lensMap: Record<string, string> = {
              '35mm-f2': 'shot on 35mm f/2 analog prime lens with organic depth of field',
              '50mm-f18': 'shot on 50mm f/1.8 natural perspective lens with shallow depth of field',
              '85mm-f18':
                'shot on 85mm f/1.8 portrait lens with razor focus on the near eye and creamy bokeh',
              '28mm-raw': 'shot on 28mm wide-angle handheld analog snapshot camera',
            };

            const grainDesc =
              grain >= 75
                ? `heavy organic 35mm pushed film grain (${grain}%) with subtle analog print dust patina`
                : grain >= 35
                  ? `authentic medium 35mm Kodak Portra 400 film grain (${grain}%) clustered naturally in midtones`
                  : grain > 0
                    ? `subtle fine photographic film grain (${grain}%)`
                    : 'clean crisp sensor rendering with minimal grain';

            const blurDesc =
              blur >= 60
                ? `pronounced kinetic handheld motion blur (${blur}%) conveying real movement`
                : blur >= 20
                  ? `subtle natural handheld camera micro-motion blur (${blur}%) so it never looks frozen or synthetic`
                  : 'sharp shutter speed with zero motion blur';

            const skinDesc =
              skin >= 70
                ? `unretouched raw realism (${skin}%): visible skin pores, fine expression wrinkles, natural laugh lines, micro-blemishes, stray flyaway hairs, tactile fabric folds and creases, strictly zero airbrushing or AI plastic smoothing`
                : skin >= 35
                  ? `natural authentic skin microtexture (${skin}%) with realistic pores, fine wrinkles, and tactile garment folds, no plastic skin`
                  : 'clean natural editorial skin texture without artificial gloss';

            const flashDesc =
              flash >= 70
                ? `harsh direct on-camera 35mm xenon flash (${flash}%): intense crisp specular light reflections and raw glossy sheen across forehead, nose bridge, cheekbones, lips, eyewear and fabric highlights, tight hard-edged cast shadow directly behind the subject, authentic inverse-square flash falloff into a darker background (Contax T2 / raw editorial paparazzi flash aesthetic)`
                : flash >= 35
                  ? `pronounced direct on-camera fill flash (${flash}%): crisp bright specular skin reflections on nose bridge and cheekbones, sharp pinpoint catchlights in both eyes, distinct compact flash shadow edge behind the subject`
                  : flash > 0
                    ? `subtle on-camera fill flash (${flash}%): gentle specular light reflections on skin highlights and crisp eye catchlights without overpowering ambient light`
                    : '';

            const directiveLines = [
              'PHOTOGRAPHIC REALISM & NATURALNESS DIRECTIVES (MANDATORY):',
              lensKey !== 'from-reference' && lensMap[lensKey] ? `- Camera & Lens: ${lensMap[lensKey]}` : '',
              lightingKey !== 'from-reference' && lightingMap[lightingKey]
                ? `- Lighting: ${lightingMap[lightingKey]}`
                : '',
              flashDesc ? `- Flashlight & Specular Reflections: ${flashDesc}` : '',
              `- Expression: ${exprMap[String(cfg.expressionStyle || 'candid-unposed')] || exprMap['candid-unposed']}`,
              `- Skin, Wrinkles & Fabric Details: ${skinDesc}`,
              `- Film Grain: ${grainDesc}`,
              `- Motion Blur: ${blurDesc}`,
            ].filter(Boolean);

            internalNodes[nodeId] = {
              status: 'SUCCESS',
              updatedAt: new Date().toISOString(),
              textOutput: directiveLines.join('\n'),
              summary:
                flash > 0
                  ? `Korn ${grain}% · Blur ${blur}% · Details ${skin}% · Blitz ${flash}%`
                  : `Korn ${grain}% · Blur ${blur}% · Details ${skin}%`,
            };
          } else if (node.kind === 'webResearch') {
            const query = String(cfg.query || '').trim() || getUpstreamTexts(nodeId).join(' ');
            const focus = String(cfg.focus || 'facts');
            const res = await callGeminiGenerateContent({
              apiKey: opts.apiKey,
              model: opts.textModel,
              useGoogleSearch: true,
              parts: [
                {
                  text: `Führe eine kompakte, faktenbasierte Recherche (Fokus: ${focus}) auf Deutsch zu diesem Thema durch:\n\n${query}`,
                },
              ],
            });
            internalNodes[nodeId] = {
              status: 'SUCCESS',
              updatedAt: new Date().toISOString(),
              textOutput: res.text || 'Keine Recherche-Daten gefunden.',
              summary: 'Web-Recherche abgeschlossen',
            };
          } else if (node.kind === 'llmText') {
            const upstreamTexts = getUpstreamTexts(nodeId);
            const upstreamImgs = getUpstreamImages(nodeId);
            const instruction = String(cfg.instruction || 'Verarbeite den Input präzise.');
            const tone = String(cfg.tone || 'duzen-direkt');
            const format = String(cfg.outputFormat || 'markdown');

            const parts: GeminiPart[] = [
              {
                text: `Aufgabe: ${instruction}\nTonalität: ${tone}\nAusgabeformat: ${format}\n\nKontext:\n${upstreamTexts.join('\n\n---\n\n')}`,
              },
            ];
            for (const imgUrl of upstreamImgs.slice(0, 4)) {
              const part = await urlToInlinePart(imgUrl);
              if (part) parts.push(part);
            }

            const res = await callGeminiGenerateContent({
              apiKey: opts.apiKey,
              model: opts.textModel,
              parts,
            });
            internalNodes[nodeId] = {
              status: 'SUCCESS',
              updatedAt: new Date().toISOString(),
              textOutput: res.text,
              summary: 'Text generiert',
            };
          } else if (node.kind === 'imageGenerate') {
            const upstreamTexts = getUpstreamTexts(nodeId);
            const { batchImages, batchSpecs, multiAngleGroup, staticRefs } =
              getUpstreamBatchSources(nodeId);
            const basePrompt = sanitizeAntiSlopPrompt(
              [
                String(cfg.prompt || '').trim(),
                ...upstreamTexts,
                cfg.brandColorHint ? `Color palette: ${String(cfg.brandColorHint)}` : '',
              ]
                .filter(Boolean)
                .join('\n\n')
            );
            const aspectRatio = String(cfg.aspectRatio || '1:1');
            const imageSize = cfg.imageSize === '2K' ? '2K' : '1K';
            const generatedUrls: string[] = [];

            if (multiAngleGroup && batchImages.length > 1) {
              internalNodes[nodeId].progressLabel = `Multi-Angle Fusion (${batchImages.length} Winkel)`;
              flush();

              const parts: GeminiPart[] = [
                {
                  text: [
                    `MULTI-ANGLE IDENTITY FUSION: All ${batchImages.length} attached photos show the EXACT SAME PERSON from different angles.`,
                    'MANDATORY IDENTITY & PERIORBITAL EYE-REGION LOCK: Synthesize a true-to-life portrait of THIS EXACT PERSON. Preserve the EXACT eye region verbatim (canthal tilt, upper eyelid crease/hooding, eyebrow-to-eye distance and shape, lower-lid contour/tear-trough shadows, intercanthal eye spacing, iris color, and left/right eye asymmetry). NEVER enlarge the eyes, lift the eyebrows, smooth under-eye creases, or replace with generic model eyes. Also preserve exact nose-to-lip ratio, jawline, marks/piercings, skin tone, hair, and age.',
                    batchSpecs[0] ? `UNIFIED FORENSIC FACIAL GEOMETRY LOCK:\n${batchSpecs[0]}` : '',
                    'Place this exact person into the outfit, pose, camera angle, lighting, background, and analog film texture described below:',
                    basePrompt,
                  ]
                    .filter(Boolean)
                    .join('\n\n'),
                },
              ];

              for (const angleUrl of batchImages.slice(0, 6)) {
                const p = await urlToInlinePart(angleUrl);
                if (p) parts.push(p);
              }

              const res = await callGeminiGenerateContent({
                apiKey: opts.apiKey,
                model: opts.imageModel,
                parts,
                expectImage: true,
                aspectRatio,
                imageSize,
              });

              if (res.images.length === 0) {
                throw new Error(res.text || 'Gemini hat kein Bild zurückgegeben.');
              }
              generatedUrls.push(toDataUrl(res.images[0]));
            } else {
              const iterations = batchImages.length > 0 ? batchImages : [null];
              for (let i = 0; i < iterations.length; i++) {
                if (iterations.length > 1) {
                  internalNodes[nodeId].progressLabel = `Bild ${i + 1}/${iterations.length}`;
                  internalNodes[nodeId].imageUrls = [...generatedUrls];
                  flush();
                }

                const parts: GeminiPart[] = [];
                const currentBatchImg = iterations[i];
                const currentFaceSpec = batchSpecs[i] || '';
                if (currentBatchImg) {
                  const p = await urlToInlinePart(currentBatchImg);
                  if (p) {
                    parts.push({
                      text: [
                        'EDIT / RE-PHOTOGRAPH THIS EXACT PERSON FROM THE ATTACHED PHOTO.',
                        'MANDATORY IDENTITY & PERIORBITAL EYE-REGION LOCK: Preserve the EXACT eye region verbatim (canthal tilt, upper eyelid crease/hooding, eyebrow-to-eye distance and shape, lower-lid contour/tear-trough shadows, intercanthal eye spacing, iris color, and left/right eye asymmetry). NEVER enlarge the eyes, lift the eyebrows, or replace with generic model eyes. Keep nose-to-lip distance, jawline, skin tone, facial hair (if clean-shaven keep clean-shaven; if bearded keep exact beard), hair, age, and gender 100% faithful. DO NOT beautify, idealize, or symmetrize the face.',
                        currentFaceSpec
                          ? `FORENSIC FACIAL GEOMETRY LOCK FOR THIS EXACT PHOTO:\n${currentFaceSpec}`
                          : '',
                        'Transform ONLY the outfit, camera angle, pose, lighting, background, and film texture to match the art direction below:',
                        basePrompt,
                      ]
                        .filter(Boolean)
                        .join('\n\n'),
                    });
                    parts.push(p);
                  }
                } else {
                  parts.push({ text: basePrompt });
                  for (let rIdx = 0; rIdx < Math.min(3, staticRefs.length); rIdx++) {
                    const p = await urlToInlinePart(staticRefs[rIdx]);
                    if (p) parts.push(p);
                  }
                }

                const res = await callGeminiGenerateContent({
                  apiKey: opts.apiKey,
                  model: opts.imageModel,
                  parts,
                  expectImage: true,
                  aspectRatio,
                  imageSize,
                });

                if (res.images.length === 0) {
                  throw new Error(res.text || 'Gemini hat kein Bild zurückgegeben.');
                }
                generatedUrls.push(toDataUrl(res.images[0]));
              }
            }

            internalNodes[nodeId] = {
              status: 'SUCCESS',
              updatedAt: new Date().toISOString(),
              imageUrl: generatedUrls[0],
              imageUrls: generatedUrls,
              summary: multiAngleGroup
                ? `Multi-Angle Fusion (${imageSize}) fertig`
                : generatedUrls.length > 1
                  ? `${generatedUrls.length} Bilder (${imageSize}) generiert`
                  : `Bild (${imageSize}) generiert`,
            };
          } else if (node.kind === 'frameSequence') {
            const identityImgs = getUpstreamImages(nodeId, 'in-identity');
            const startImgs = getUpstreamImages(nodeId, 'in-start');
            const endImgs = getUpstreamImages(nodeId, 'in-end');
            const upstreamTexts = getUpstreamTexts(nodeId, 'in-prompt');
            const transitionPrompt = [
              String(cfg.transitionPrompt || '').trim(),
              ...upstreamTexts,
            ]
              .filter(Boolean)
              .join('\n\n');
            const frameCount = Math.max(2, Math.min(4, Number(cfg.frameCount) || 4));
            const aspectRatio = String(cfg.aspectRatio || '16:9');
            const identityRefUrl = identityImgs[0] || startImgs[0] || null;
            const generatedUrls: string[] = [];
            let prevFrameUrl: string | null = startImgs[0] || null;

            for (let f = 1; f <= frameCount; f++) {
              internalNodes[nodeId].progressLabel = `Frame ${f}/${frameCount}`;
              internalNodes[nodeId].imageUrls = [...generatedUrls];
              flush();

              const parts: GeminiPart[] = [
                {
                  text: [
                    `Generate Keyframe ${f} of ${frameCount} in a cohesive cinematic 35mm sequence.`,
                    'CRITICAL IDENTITY LOCK: Keep the exact same person from Reference Image 1.',
                    `Sequence brief:\n${transitionPrompt}`,
                  ].join('\n\n'),
                },
              ];

              if (identityRefUrl) {
                const p = await urlToInlinePart(identityRefUrl);
                if (p) parts.push(p);
              }
              if (prevFrameUrl && prevFrameUrl !== identityRefUrl) {
                const p = await urlToInlinePart(prevFrameUrl);
                if (p) parts.push(p);
              }
              if (f === frameCount && endImgs[0]) {
                const p = await urlToInlinePart(endImgs[0]);
                if (p) parts.push(p);
              }

              const res = await callGeminiGenerateContent({
                apiKey: opts.apiKey,
                model: opts.imageModel,
                parts,
                expectImage: true,
                aspectRatio,
              });
              if (res.images.length === 0) {
                throw new Error(`Keyframe ${f} konnte nicht generiert werden.`);
              }
              const dataUrl = toDataUrl(res.images[0]);
              generatedUrls.push(dataUrl);
              prevFrameUrl = dataUrl;
            }

            internalNodes[nodeId] = {
              status: 'SUCCESS',
              updatedAt: new Date().toISOString(),
              imageUrl: generatedUrls[0],
              imageUrls: generatedUrls,
              textOutput: `${generatedUrls.length} Keyframes direkt im Browser erstellt (MP4-FFmpeg-Schnitt ist nur im lokalen Modus verfügbar).`,
              summary: `${generatedUrls.length} Frames fertig`,
            };
          } else if (node.kind === 'styleReview' || node.kind === 'videoReview') {
            if (node.kind === 'videoReview' && cfg.reviewEnabled === false) {
              internalNodes[nodeId] = {
                status: 'SUCCESS',
                updatedAt: new Date().toISOString(),
                textOutput: 'Video-Review ist ausgeschaltet (übersprungen).',
                summary: 'Übersprungen (ausgeschaltet)',
              };
            } else {
              const resultImgs = getUpstreamImages(
                nodeId,
                node.kind === 'videoReview' ? 'in-frames' : 'in-image'
              );
              const refImgs = getUpstreamImages(nodeId, 'in-ref');
              const promptTexts = getUpstreamTexts(nodeId, 'in-prompt');
              const criteria = String(cfg.reviewCriteria || 'Prüfe Qualität & Stil.');
              const targetId = String(cfg.injectTargetNodeId || '');

              const parts: GeminiPart[] = [
                {
                  text: `Du bist ein strenger Art-Director. Bewerte die generierten Bilder gegen das Referenzbild anhand dieser Kriterien:\n${criteria}\n\nAktueller Haupt-Prompt:\n${promptTexts.join('\n')}\n\nAntworte EXAKT als JSON (ohne Markdown-Codeblock):\n{"critique": "Kurze deutsche Stichpunkte zur Optimierung", "improvedPrompt": "Der komplett verbesserte Haupt-Prompt"}`,
                },
              ];
              for (const u of resultImgs.slice(0, 4)) {
                const p = await urlToInlinePart(u);
                if (p) parts.push(p);
              }
              if (refImgs[0]) {
                const p = await urlToInlinePart(refImgs[0]);
                if (p) parts.push(p);
              }

              const reviewRes = await callGeminiGenerateContent({
                apiKey: opts.apiKey,
                model: opts.textModel,
                parts,
              });

              let critique = reviewRes.text;
              let improvedPrompt = '';
              try {
                const cleaned = reviewRes.text.replace(/^```json\s*|\s*```$/g, '').trim();
                const parsed = JSON.parse(cleaned) as {
                  critique?: string;
                  improvedPrompt?: string;
                };
                if (parsed.critique) critique = parsed.critique;
                if (parsed.improvedPrompt) improvedPrompt = parsed.improvedPrompt;
              } catch {
                // Plain text fallback
              }

              if (targetId && improvedPrompt) {
                promptInjections = {
                  ...(promptInjections || {}),
                  [targetId]: improvedPrompt,
                };
              }

              const rounds = Math.max(0, Math.min(3, Number(cfg.reviewRounds) || 0));
              let refinedUrl: string | undefined;
              if (rounds > 0 && improvedPrompt && resultImgs[0]) {
                for (let r = 1; r <= rounds; r++) {
                  internalNodes[nodeId].progressLabel = `Zyklus ${r}/${rounds}`;
                  flush();
                  const rParts: GeminiPart[] = [{ text: sanitizeAntiSlopPrompt(improvedPrompt) }];
                  const srcP = await urlToInlinePart(resultImgs[0] || refImgs[0]);
                  if (srcP) rParts.push(srcP);
                  const rImg = await callGeminiGenerateContent({
                    apiKey: opts.apiKey,
                    model: opts.imageModel,
                    parts: rParts,
                    expectImage: true,
                    aspectRatio: node.kind === 'videoReview' ? '16:9' : '1:1',
                  });
                  if (rImg.images[0]) {
                    refinedUrl = toDataUrl(rImg.images[0]);
                  }
                }
              }

              internalNodes[nodeId] = {
                status: 'SUCCESS',
                updatedAt: new Date().toISOString(),
                textOutput: critique,
                injectedPrompt: improvedPrompt || undefined,
                imageUrl: refinedUrl,
                summary:
                  rounds > 0
                    ? `Review + ${rounds} ${rounds === 1 ? 'Zyklus' : 'Zyklen'} fertig`
                    : 'Review & Prompt-Injektion fertig',
              };
            }
          } else if (node.kind === 'aiSelector') {
            const galleryImgs = getUpstreamImages(nodeId, 'in-gallery');
            const refImgs = getUpstreamImages(nodeId, 'in-ref');
            const reviewTexts = getUpstreamTexts(nodeId, 'in-review');
            const topK = Math.max(1, Math.min(3, Number(cfg.selectTopK) || 1));

            if (galleryImgs.length === 0) {
              throw new Error('Keine Bilder am Eingang „Output-Shots“ vorhanden.');
            }

            const parts: GeminiPart[] = [
              {
                text: `Wähle die besten ${topK} Bilder (0-basierte Indizes aus 0..${
                  galleryImgs.length - 1
                }) basierend auf: ${String(cfg.selectionCriteria || 'Beste Qualität')}\nReview-Kontext: ${reviewTexts.join('\n')}\nAntworte EXAKT als JSON: {"selectedIndices":[0],"reasoning":"Kurze deutsche Begründung"}`,
              },
            ];
            for (const u of galleryImgs.slice(0, 6)) {
              const p = await urlToInlinePart(u);
              if (p) parts.push(p);
            }
            if (refImgs[0]) {
              const p = await urlToInlinePart(refImgs[0]);
              if (p) parts.push(p);
            }

            const selRes = await callGeminiGenerateContent({
              apiKey: opts.apiKey,
              model: opts.textModel,
              parts,
            });

            let indices = [0];
            let reasoning = selRes.text;
            try {
              const cleaned = selRes.text.replace(/^```json\s*|\s*```$/g, '').trim();
              const parsed = JSON.parse(cleaned) as {
                selectedIndices?: number[];
                reasoning?: string;
              };
              if (Array.isArray(parsed.selectedIndices) && parsed.selectedIndices.length > 0) {
                indices = parsed.selectedIndices
                  .filter((idx) => idx >= 0 && idx < galleryImgs.length)
                  .slice(0, topK);
              }
              if (parsed.reasoning) reasoning = parsed.reasoning;
            } catch {
              indices = [0];
            }

            const picked = indices.map((idx) => galleryImgs[idx]).filter(Boolean);
            internalNodes[nodeId] = {
              status: 'SUCCESS',
              updatedAt: new Date().toISOString(),
              imageUrl: picked[0],
              imageUrls: picked,
              textOutput: reasoning,
              summary: `Top ${picked.length} ausgewählt`,
            };
          } else if (node.kind === 'outputGallery') {
            const imgs = getUpstreamImages(nodeId);
            const texts = getUpstreamTexts(nodeId);
            internalNodes[nodeId] = {
              status: 'SUCCESS',
              updatedAt: new Date().toISOString(),
              imageUrl: imgs[0],
              imageUrls: imgs.length > 0 ? imgs : undefined,
              textOutput: texts.join('\n\n---\n\n') || undefined,
              summary:
                imgs.length > 0
                  ? `${imgs.length} ${imgs.length === 1 ? 'Bild' : 'Bilder'} bereit`
                  : 'Ergebnis gesammelt',
            };
          } else if (node.kind === 'figmaPush') {
            internalNodes[nodeId] = {
              status: 'SUCCESS',
              updatedAt: new Date().toISOString(),
              textOutput:
                'Figma Push nutzt den lokalen Antigravity Figma-MCP und steht nur im lokalen Modus zur Verfügung.',
              summary: 'Hinweis: Nur lokal über Antigravity',
            };
          }
        } catch (err) {
          hadError = true;
          internalNodes[nodeId] = {
            status: 'ERROR',
            updatedAt: new Date().toISOString(),
            error: err instanceof Error ? err.message : String(err),
          };
          flush();
          break;
        }

        flush();
      }
      if (hadError) break;
    }

    runStatus = hadError ? 'ERROR' : 'SUCCESS';
    const finalState = snapshot();
    opts.onStateChange(finalState);
    opts.onComplete?.(finalState);
  })();

  return runId;
}
