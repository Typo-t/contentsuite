import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

interface WorkflowNode {
  id: string;
  kind: string;
  label: string;
  config: Record<string, unknown>;
}

interface WorkflowEdge {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string | null;
  targetHandle?: string | null;
}

export interface RunnerWorkflowPayload {
  workflowName: string;
  workspaceId?: string;
  workspaceName?: string;
  executionWaves: string[][];
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
}

interface NodeRunEntry {
  status: 'IDLE' | 'QUEUED' | 'RUNNING' | 'SUCCESS' | 'ERROR';
  updatedAt: string;
  textOutput?: string;
  imageUrl?: string;
  imagePath?: string;
  imageUrls?: string[];
  perImageSpecs?: string[];
  multiAngleGroup?: boolean;
  videoUrl?: string;
  progressLabel?: string;
  injectedPrompt?: string;
  summary?: string;
  error?: string;
}

interface RunFileState {
  runId: string;
  status: 'RUNNING' | 'SUCCESS' | 'ERROR';
  startedAt: string;
  updatedAt: string;
  promptInjections?: Record<string, string>;
  nodes: Record<string, NodeRunEntry>;
}

interface InlinePart {
  inline_data: {
    mime_type: string;
    data: string;
  };
}

type GeminiPart = { text: string } | InlinePart;

function getMimeFromExt(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.webp') return 'image/webp';
  return 'image/png';
}

function readLocalImagePart(rootDir: string, urlOrRelPath: string): InlinePart | null {
  const normalizedRoot = path.resolve(rootDir);
  const cleaned = urlOrRelPath.replace(/^\/+/, '');
  const resolved = path.resolve(normalizedRoot, cleaned);
  if (!resolved.startsWith(normalizedRoot) || !fs.existsSync(resolved)) return null;
  const buf = fs.readFileSync(resolved);
  return {
    inline_data: {
      mime_type: getMimeFromExt(resolved),
      data: buf.toString('base64'),
    },
  };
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

function saveGeneratedImage(
  runsDir: string,
  runId: string,
  filenameBase: string,
  img: { mimeType: string; base64: string }
): { url: string; relPath: string } {
  const ext = img.mimeType.includes('jpeg') ? '.jpg' : img.mimeType.includes('webp') ? '.webp' : '.png';
  const runFolder = path.join(runsDir, runId);
  fs.mkdirSync(runFolder, { recursive: true });
  const fileName = `${filenameBase}${ext}`;
  const fullPath = path.join(runFolder, fileName);
  fs.writeFileSync(fullPath, Buffer.from(img.base64, 'base64'));
  return {
    url: `/runs/${runId}/${fileName}`,
    relPath: `runs/${runId}/${fileName}`,
  };
}

async function stitchFramesToMp4(opts: {
  rootDir: string;
  runsDir: string;
  runId: string;
  nodeId: string;
  frameUrls: string[];
  aspectRatio: string;
}): Promise<string> {
  const runFolder = path.join(opts.runsDir, opts.runId);
  fs.mkdirSync(runFolder, { recursive: true });
  const outName = `${opts.nodeId}-film.mp4`;
  const outPath = path.join(runFolder, outName);

  const [w, h] =
    opts.aspectRatio === '9:16'
      ? [720, 1280]
      : opts.aspectRatio === '1:1'
        ? [1080, 1080]
        : opts.aspectRatio === '4:5'
          ? [864, 1080]
          : [1280, 720];

  const fps = 24;
  // Target <= 9.6s total duration across all frames
  const secPerFrame = Math.min(2.4, Math.max(1.8, Number((9.2 / opts.frameUrls.length).toFixed(2))));
  const framesPerClip = Math.round(secPerFrame * fps);

  const inputArgs: string[] = [];
  const filterParts: string[] = [];
  const concatInputs: string[] = [];

  opts.frameUrls.forEach((url, idx) => {
    const abs = path.resolve(opts.rootDir, url.replace(/^\/+/, ''));
    inputArgs.push('-loop', '1', '-t', String(secPerFrame), '-i', abs);
    // Subtle dynamic zoom-in (Ken Burns action motion) + crisp aspect fit
    filterParts.push(
      `[${idx}:v]scale=${w * 2}:${h * 2}:force_original_aspect_ratio=increase,crop=${w * 2}:${h * 2},zoompan=z='min(zoom+0.0022,1.14)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${framesPerClip}:s=${w}x${h}:fps=${fps},setsar=1,format=yuv420p[v${idx}]`
    );
    concatInputs.push(`[v${idx}]`);
  });

  const filterComplex = `${filterParts.join(';')};${concatInputs.join('')}concat=n=${opts.frameUrls.length}:v=1:a=0[outv]`;

  await execFileAsync('ffmpeg', [
    '-y',
    ...inputArgs,
    '-filter_complex',
    filterComplex,
    '-map',
    '[outv]',
    '-c:v',
    'libx264',
    '-preset',
    'fast',
    '-crf',
    '21',
    '-movflags',
    '+faststart',
    outPath,
  ]);

  return `/runs/${opts.runId}/${outName}`;
}

async function generateVeoVideo(opts: {
  rootDir: string;
  runsDir: string;
  runId: string;
  nodeId: string;
  apiKey: string;
  prompt: string;
  startImageUrl?: string;
  aspectRatio: string;
}): Promise<string> {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/veo-3.1-fast-generate-preview:predictLongRunning?key=${encodeURIComponent(
    opts.apiKey
  )}`;

  const instance: Record<string, unknown> = { prompt: opts.prompt };
  if (opts.startImageUrl) {
    const part = readLocalImagePart(opts.rootDir, opts.startImageUrl);
    if (part) {
      instance.image = {
        bytesBase64Encoded: part.inline_data.data,
        mimeType: part.inline_data.mime_type,
      };
    }
  }

  const startRes = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      instances: [instance],
      parameters: {
        aspectRatio: opts.aspectRatio === '9:16' ? '9:16' : '16:9',
        durationSeconds: 8,
      },
    }),
  });

  if (!startRes.ok) {
    const errText = await startRes.text().catch(() => '');
    throw new Error(`Veo API HTTP ${startRes.status}: ${errText.slice(0, 160)}`);
  }

  const op = (await startRes.json()) as { name?: string };
  if (!op.name) throw new Error('Veo hat keine Operation-ID zurückgegeben.');

  const pollUrl = `https://generativelanguage.googleapis.com/v1beta/${op.name}?key=${encodeURIComponent(
    opts.apiKey
  )}`;

  for (let attempt = 0; attempt < 45; attempt++) {
    await new Promise((r) => setTimeout(r, 4000));
    const pollRes = await fetch(pollUrl);
    if (!pollRes.ok) continue;
    const pollJson = (await pollRes.json()) as {
      done?: boolean;
      error?: { message?: string };
      response?: {
        generateVideoResponse?: {
          generatedSamples?: Array<{ video?: { uri?: string } }>;
        };
      };
    };
    if (pollJson.error?.message) throw new Error(`Veo Fehler: ${pollJson.error.message}`);
    if (pollJson.done) {
      const videoUri = pollJson.response?.generateVideoResponse?.generatedSamples?.[0]?.video?.uri;
      if (!videoUri) throw new Error('Veo hat keine Video-URI geliefert.');
      const dlUrl = videoUri.includes('key=')
        ? videoUri
        : `${videoUri}${videoUri.includes('?') ? '&' : '?'}key=${encodeURIComponent(opts.apiKey)}`;
      const vidRes = await fetch(dlUrl);
      if (!vidRes.ok) throw new Error(`Video-Download fehlgeschlagen (HTTP ${vidRes.status})`);
      const buf = Buffer.from(await vidRes.arrayBuffer());
      const runFolder = path.join(opts.runsDir, opts.runId);
      fs.mkdirSync(runFolder, { recursive: true });
      const outName = `${opts.nodeId}-veo.mp4`;
      fs.writeFileSync(path.join(runFolder, outName), buf);
      return `/runs/${opts.runId}/${outName}`;
    }
  }

  throw new Error('Veo Zeitüberschreitung nach 3 Minuten.');
}

async function checkCharacterConsistency(opts: {
  rootDir: string;
  apiKey: string;
  textModel: string;
  identityUrl: string;
  candidateUrl: string;
}): Promise<{ score: number; fixHint: string }> {
  const idPart = readLocalImagePart(opts.rootDir, opts.identityUrl);
  const candPart = readLocalImagePart(opts.rootDir, opts.candidateUrl);
  if (!idPart || !candPart) return { score: 9, fixHint: '' };

  const res = await callGeminiGenerateContent({
    apiKey: opts.apiKey,
    model: opts.textModel,
    parts: [
      {
        text: 'Compare Image 1 (Identity Reference) and Image 2 (Generated Action Frame). Rate character consistency from 1 to 10 focusing on: exact facial structure, beard color/shape, cap, orange-copper mirrored sunglasses, and black-and-cream puffer jacket. Reply ONLY as JSON without markdown: {"score": 8, "fixHint": "concrete English fix instruction if score < 8, else empty string"}',
      },
      idPart,
      candPart,
    ],
  });

  try {
    const cleaned = res.text.replace(/^```json\s*|\s*```$/g, '').trim();
    const parsed = JSON.parse(cleaned) as { score?: number; fixHint?: string };
    return {
      score: typeof parsed.score === 'number' ? parsed.score : 8,
      fixHint: parsed.fixHint || '',
    };
  } catch {
    return { score: 8, fixHint: '' };
  }
}

export function startGeminiWorkflowRun(opts: {
  rootDir: string;
  runsDir: string;
  latestRunFile: string;
  apiKey: string;
  workflow: RunnerWorkflowPayload;
  textModel: string;
  imageModel: string;
  onUpdate: () => void;
}): string {
  const runId = `run-${new Date().toISOString().replace(/[-:T.Z]/g, '').slice(0, 14)}`;
  const startedAt = new Date().toISOString();

  const nodeMap = new Map(opts.workflow.nodes.map((n) => [n.id, n]));
  const incomingEdges = new Map<string, WorkflowEdge[]>();
  for (const e of opts.workflow.edges) {
    const list = incomingEdges.get(e.target) || [];
    list.push(e);
    incomingEdges.set(e.target, list);
  }

  const state: RunFileState = {
    runId,
    status: 'RUNNING',
    startedAt,
    updatedAt: startedAt,
    nodes: {},
  };

  for (const n of opts.workflow.nodes) {
    if (n.kind === 'groupBox') continue;
    state.nodes[n.id] = { status: 'QUEUED', updatedAt: startedAt };
  }

  const flush = () => {
    state.updatedAt = new Date().toISOString();
    fs.writeFileSync(opts.latestRunFile, JSON.stringify(state, null, 2), 'utf-8');
    opts.onUpdate();
  };

  flush();

  const getUpstreamTexts = (nodeId: string, handleFilter?: string): string[] => {
    const edges = (incomingEdges.get(nodeId) || []).filter(
      (e) => !handleFilter || e.targetHandle === handleFilter
    );
    const out: string[] = [];
    for (const e of edges) {
      const res = state.nodes[e.source];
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
      const res = state.nodes[e.source];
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

    // Prefer faceLock over raw imageBatch if both are connected (prevents 2x duplicate renders!)
    const hasFaceLock = edges.some((e) => nodeMap.get(e.source)?.kind === 'faceLock');

    for (const e of edges) {
      const srcNode = nodeMap.get(e.source);
      const srcRes = state.nodes[e.source];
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

        const now = new Date().toISOString();
        state.nodes[nodeId] = {
          status: 'RUNNING',
          updatedAt: now,
          summary: 'Wird über Gemini API ausgeführt…',
        };
        flush();

        try {
          const cfg = node.config || {};

          if (node.kind === 'textInput') {
            const text = String(cfg.text || '').trim();
            state.nodes[nodeId] = {
              status: 'SUCCESS',
              updatedAt: new Date().toISOString(),
              textOutput: text,
              summary: 'Text-Input aktiv',
            };
          } else if (node.kind === 'imageInput') {
            const url = String(cfg.imageUrl || '');
            const relPath = String(cfg.imagePath || '');
            state.nodes[nodeId] = {
              status: 'SUCCESS',
              updatedAt: new Date().toISOString(),
              imageUrl: url,
              imagePath: relPath,
              summary: String(cfg.imageName || 'Bild geladen'),
            };
          } else if (node.kind === 'imageBatch') {
            const batch = Array.isArray(cfg.batchImages)
              ? (cfg.batchImages as Array<{ url: string }>).map((b) => b.url)
              : [];
            state.nodes[nodeId] = {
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
              state.nodes[nodeId].progressLabel = `Multi-Angle (${Math.min(6, inputImgs.length)} Winkel)`;
              flush();
              const parts: GeminiPart[] = [{ text: forensicPrompt }];
              for (const u of inputImgs.slice(0, 6)) {
                const p = readLocalImagePart(opts.rootDir, u);
                if (p) parts.push(p);
              }
              const res = await callGeminiGenerateContent({
                apiKey: opts.apiKey,
                model: opts.textModel,
                parts,
              });
              const unifiedSpec = res.text.trim();
              state.nodes[nodeId] = {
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
                state.nodes[nodeId].progressLabel = `Gesicht ${i + 1}/${inputImgs.length}`;
                flush();
                const imgPart = readLocalImagePart(opts.rootDir, inputImgs[i]);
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

              state.nodes[nodeId] = {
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
              'diffused-natural': 'diffused overcast natural daylight with soft organic wrap and no artificial studio fill',
              'window-side': 'soft directional 45-degree natural window side-lighting with authentic shadow falloff',
              'hard-sun': 'crisp directional natural sunlight with bold sculptural shadows and high editorial contrast',
              'direct-flash': 'raw direct on-camera flash snapshot creating authentic crisp shadow falloff directly behind the subject and natural subtle skin shine',
              'ambient-mixed': 'authentic unpolished real-world ambient lighting without studio fill light',
            };
            const exprMap: Record<string, string> = {
              'candid-unposed': 'candid, unposed, caught-in-the-moment natural expression (no staged stock smile)',
              'relaxed-micro': 'relaxed authentic face with subtle natural micro-expressions and asymmetry',
              'focused-raw': 'calm, focused, raw editorial expression with natural eye tension',
              'subtle-smile': 'subtle genuine smile with authentic crow’s feet and natural laugh lines',
            };
            const lensMap: Record<string, string> = {
              '35mm-f2': 'shot on 35mm f/2 analog prime lens with organic depth of field',
              '50mm-f18': 'shot on 50mm f/1.8 natural perspective lens with shallow depth of field',
              '85mm-f18': 'shot on 85mm f/1.8 portrait lens with razor focus on the near eye and creamy bokeh',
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

            state.nodes[nodeId] = {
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
            state.nodes[nodeId] = {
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
              const part = readLocalImagePart(opts.rootDir, imgUrl);
              if (part) parts.push(part);
            }

            const res = await callGeminiGenerateContent({
              apiKey: opts.apiKey,
              model: opts.textModel,
              parts,
            });
            state.nodes[nodeId] = {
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
              // Multi-Angle Identity Fusion: send ALL angles of the SAME person in ONE call!
              state.nodes[nodeId].progressLabel = `Multi-Angle Fusion (${batchImages.length} Winkel)`;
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
                const p = readLocalImagePart(opts.rootDir, angleUrl);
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
              const saved = saveGeneratedImage(opts.runsDir, runId, `${nodeId}-fusion`, res.images[0]);
              generatedUrls.push(saved.url);
            } else {
              const iterations = batchImages.length > 0 ? batchImages : [null];

              for (let i = 0; i < iterations.length; i++) {
                if (iterations.length > 1) {
                  state.nodes[nodeId].progressLabel = `Bild ${i + 1}/${iterations.length}`;
                  state.nodes[nodeId].imageUrls = [...generatedUrls];
                  flush();
                }

                const parts: GeminiPart[] = [];
                const currentBatchImg = iterations[i];
                const currentFaceSpec = batchSpecs[i] || '';
                if (currentBatchImg) {
                  const p = readLocalImagePart(opts.rootDir, currentBatchImg);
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
                    const p = readLocalImagePart(opts.rootDir, staticRefs[rIdx]);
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

                const saved = saveGeneratedImage(
                  opts.runsDir,
                  runId,
                  `${nodeId}-${i + 1}`,
                  res.images[0]
                );
                generatedUrls.push(saved.url);
              }
            }

            state.nodes[nodeId] = {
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
            const checkEnabled = cfg.characterCheckEnabled !== false;
            const maxRetries = Math.max(0, Math.min(2, Number(cfg.maxConsistencyRetries ?? 1)));
            const videoEngine = String(cfg.videoEngine || 'ffmpeg-cut');

            const identityRefUrl = identityImgs[0] || startImgs[0] || null;
            const generatedUrls: string[] = [];
            const consistencyNotes: string[] = [];
            let prevFrameUrl: string | null = startImgs[0] || null;

            for (let f = 1; f <= frameCount; f++) {
              let fixHint = '';
              let finalFrameUrl = '';
              let finalScore = 10;

              for (let attempt = 0; attempt <= maxRetries; attempt++) {
                state.nodes[nodeId].progressLabel =
                  attempt === 0
                    ? `Frame ${f}/${frameCount}`
                    : `Frame ${f}/${frameCount} · Fix ${attempt}/${maxRetries}`;
                state.nodes[nodeId].imageUrls = [...generatedUrls];
                flush();

                const parts: GeminiPart[] = [
                  {
                    text: [
                      `Generate Keyframe ${f} of ${frameCount} in a cohesive <=10s cinematic 35mm action sequence.`,
                      `CRITICAL IDENTITY LOCK: The main person MUST be the EXACT same individual shown in Reference Image 1 (preserve exact face structure, auburn beard, matte black baseball cap, fiery orange-copper mirrored wraparound shield sunglasses, and black-and-cream colorblock puffer jacket). Never change the person or outfit.`,
                      `Sequence brief:\n${transitionPrompt}`,
                      fixHint ? `MANDATORY CONSISTENCY CORRECTION FROM PREVIOUS ATTEMPT: ${fixHint}` : '',
                    ]
                      .filter(Boolean)
                      .join('\n\n'),
                  },
                ];

                if (identityRefUrl) {
                  const p = readLocalImagePart(opts.rootDir, identityRefUrl);
                  if (p) parts.push(p);
                }
                if (startImgs[0] && startImgs[0] !== identityRefUrl) {
                  const p = readLocalImagePart(opts.rootDir, startImgs[0]);
                  if (p) parts.push(p);
                }
                if (prevFrameUrl && prevFrameUrl !== startImgs[0] && prevFrameUrl !== identityRefUrl) {
                  const p = readLocalImagePart(opts.rootDir, prevFrameUrl);
                  if (p) parts.push(p);
                }
                if (f === frameCount && endImgs[0]) {
                  const p = readLocalImagePart(opts.rootDir, endImgs[0]);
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
                const saved = saveGeneratedImage(
                  opts.runsDir,
                  runId,
                  `${nodeId}-frame-${f}${attempt > 0 ? `-fix${attempt}` : ''}`,
                  res.images[0]
                );
                finalFrameUrl = saved.url;

                if (checkEnabled && identityRefUrl && attempt < maxRetries) {
                  state.nodes[nodeId].progressLabel = `Frame ${f}/${frameCount} · Konsistenz-Check`;
                  flush();
                  const check = await checkCharacterConsistency({
                    rootDir: opts.rootDir,
                    apiKey: opts.apiKey,
                    textModel: opts.textModel,
                    identityUrl: identityRefUrl,
                    candidateUrl: finalFrameUrl,
                  });
                  finalScore = check.score;
                  if (check.score >= 8) {
                    break;
                  }
                  fixHint = check.fixHint || 'Match exact face, auburn beard, black cap, orange-copper shield sunglasses, and black-cream puffer jacket from Reference Image 1.';
                } else {
                  break;
                }
              }

              generatedUrls.push(finalFrameUrl);
              consistencyNotes.push(`Frame ${f}: Konsistenz ${finalScore}/10`);
              prevFrameUrl = finalFrameUrl;
            }

            let videoUrl: string | undefined;
            let videoNote = '';

            if (videoEngine === 'veo-api') {
              state.nodes[nodeId].progressLabel = 'Veo 3.1 rendert MP4…';
              state.nodes[nodeId].imageUrls = [...generatedUrls];
              flush();
              try {
                videoUrl = await generateVeoVideo({
                  rootDir: opts.rootDir,
                  runsDir: opts.runsDir,
                  runId,
                  nodeId,
                  apiKey: opts.apiKey,
                  prompt: transitionPrompt,
                  startImageUrl: generatedUrls[0] || startImgs[0],
                  aspectRatio,
                });
                videoNote = ' · Veo 3.1 MP4 fertig';
              } catch (veoErr) {
                // Graceful fallback to local FFmpeg stitch so user always gets a playable MP4
                videoUrl = await stitchFramesToMp4({
                  rootDir: opts.rootDir,
                  runsDir: opts.runsDir,
                  runId,
                  nodeId,
                  frameUrls: generatedUrls,
                  aspectRatio,
                });
                videoNote = ` · FFmpeg-Fallback MP4 (${veoErr instanceof Error ? veoErr.message : 'Veo nicht verfügbar'})`;
              }
            } else if (videoEngine === 'ffmpeg-cut') {
              state.nodes[nodeId].progressLabel = 'FFmpeg klebt MP4…';
              state.nodes[nodeId].imageUrls = [...generatedUrls];
              flush();
              videoUrl = await stitchFramesToMp4({
                rootDir: opts.rootDir,
                runsDir: opts.runsDir,
                runId,
                nodeId,
                frameUrls: generatedUrls,
                aspectRatio,
              });
              videoNote = ' · MP4-Video geklebt';
            }

            state.nodes[nodeId] = {
              status: 'SUCCESS',
              updatedAt: new Date().toISOString(),
              imageUrl: generatedUrls[0],
              imageUrls: generatedUrls,
              videoUrl,
              textOutput: `${consistencyNotes.join(' · ')}${videoNote}`,
              summary: `${generatedUrls.length} Frames${videoUrl ? ' + MP4' : ''} fertig`,
            };
          } else if (node.kind === 'styleReview' || node.kind === 'videoReview') {
            if (node.kind === 'videoReview' && cfg.reviewEnabled === false) {
              state.nodes[nodeId] = {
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
                const p = readLocalImagePart(opts.rootDir, u);
                if (p) parts.push(p);
              }
              if (refImgs[0]) {
                const p = readLocalImagePart(opts.rootDir, refImgs[0]);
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
                // Keep plain text critique
              }

              if (targetId && improvedPrompt) {
                state.promptInjections = {
                  ...(state.promptInjections || {}),
                  [targetId]: improvedPrompt,
                };
              }

              // Optional auto-refinement rounds
              const rounds = Math.max(0, Math.min(3, Number(cfg.reviewRounds) || 0));
              let refinedUrl: string | undefined;
              if (rounds > 0 && improvedPrompt && resultImgs[0]) {
                for (let r = 1; r <= rounds; r++) {
                  state.nodes[nodeId].progressLabel = `Zyklus ${r}/${rounds}`;
                  flush();
                  const rParts: GeminiPart[] = [{ text: improvedPrompt }];
                  const srcP = readLocalImagePart(opts.rootDir, resultImgs[0] || refImgs[0]);
                  if (srcP) rParts.push(srcP);
                  const rImg = await callGeminiGenerateContent({
                    apiKey: opts.apiKey,
                    model: opts.imageModel,
                    parts: rParts,
                    expectImage: true,
                    aspectRatio: node.kind === 'videoReview' ? '16:9' : '1:1',
                  });
                  if (rImg.images[0]) {
                    const saved = saveGeneratedImage(
                      opts.runsDir,
                      runId,
                      `${nodeId}-round-${r}`,
                      rImg.images[0]
                    );
                    refinedUrl = saved.url;
                  }
                }
              }

              state.nodes[nodeId] = {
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
              const p = readLocalImagePart(opts.rootDir, u);
              if (p) parts.push(p);
            }
            if (refImgs[0]) {
              const p = readLocalImagePart(opts.rootDir, refImgs[0]);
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
            state.nodes[nodeId] = {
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
            const upstreamVideo = (incomingEdges.get(nodeId) || [])
              .map((e) => state.nodes[e.source]?.videoUrl)
              .find((v): v is string => Boolean(v));
            state.nodes[nodeId] = {
              status: 'SUCCESS',
              updatedAt: new Date().toISOString(),
              imageUrl: imgs[0],
              imageUrls: imgs.length > 0 ? imgs : undefined,
              videoUrl: upstreamVideo,
              textOutput: texts.join('\n\n---\n\n') || undefined,
              summary: upstreamVideo
                ? `MP4-Video + ${imgs.length} Frames bereit`
                : imgs.length > 0
                  ? `${imgs.length} ${imgs.length === 1 ? 'Bild' : 'Bilder'} bereit`
                  : 'Ergebnis gesammelt',
            };
          } else if (node.kind === 'figmaPush') {
            state.nodes[nodeId] = {
              status: 'SUCCESS',
              updatedAt: new Date().toISOString(),
              textOutput:
                'Figma Push nutzt den Antigravity Figma-MCP. Wechsle für den Figma-Upload kurz in den Antigravity-Modus und gib dein OK im Chat.',
              summary: 'Hinweis: Figma Push via Antigravity-Modus',
            };
          }
        } catch (err) {
          hadError = true;
          state.nodes[nodeId] = {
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

    state.status = hadError ? 'ERROR' : 'SUCCESS';
    flush();
  })();

  return runId;
}
