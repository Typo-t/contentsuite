import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import { startGeminiWorkflowRun, type RunnerWorkflowPayload } from './gemini-runner';

const MIME_TYPES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.mp4': 'video/mp4',
};

interface StoredWorkspace {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  workflowName: string;
  nodes: unknown[];
  edges: unknown[];
}

interface StoredLibraryItem {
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

function readBody(req: IncomingMessage, maxBytes = 25 * 1024 * 1024): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf-8')));
    req.on('error', reject);
  });
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

function sanitizeFilename(raw: string): string {
  const ext = path.extname(raw).toLowerCase().replace(/[^a-z0-9.]/g, '') || '.png';
  const base =
    path
      .basename(raw, path.extname(raw))
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'asset';
  return `${Date.now()}-${base}${ext}`;
}

function slugifyId(name: string): string {
  const base =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 32) || 'projekt';
  return `${base}-${Date.now().toString(36)}`;
}

function readJsonSafe<T>(filePath: string, fallback: T): T {
  if (!fs.existsSync(filePath)) return fallback;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf-8')) as T;
  } catch {
    return fallback;
  }
}

export function antigravityBridgePlugin(): Plugin {
  return {
    name: 'antigravity-file-bridge',
    configureServer(server) {
      const rootDir = server.config.root;
      const workflowsDir = path.join(rootDir, 'workflows');
      const runsDir = path.join(rootDir, 'runs');
      const uploadsDir = path.join(rootDir, 'uploads');
      const workspacesDir = path.join(rootDir, 'workspaces');
      const libraryDir = path.join(rootDir, 'library');

      for (const dir of [workflowsDir, runsDir, uploadsDir, workspacesDir, libraryDir]) {
        fs.mkdirSync(dir, { recursive: true });
      }

      const activeWorkflowFile = path.join(workflowsDir, 'active.json');
      const latestRunFile = path.join(runsDir, 'latest.json');
      const workspacesFile = path.join(workspacesDir, 'index.json');
      const libraryFile = path.join(libraryDir, 'index.json');

      const loadWorkspaces = (): { activeWorkspaceId: string; items: StoredWorkspace[] } => {
        const stored = readJsonSafe<{ activeWorkspaceId?: string; items?: StoredWorkspace[] }>(
          workspacesFile,
          {}
        );
        if (stored.items && stored.items.length > 0) {
          const activeId =
            stored.activeWorkspaceId && stored.items.some((w) => w.id === stored.activeWorkspaceId)
              ? stored.activeWorkspaceId
              : stored.items[0].id;
          return { activeWorkspaceId: activeId, items: stored.items };
        }
        const now = new Date().toISOString();
        const existingActive = readJsonSafe<{
          workflowName?: string;
          nodes?: unknown[];
          edges?: unknown[];
        } | null>(activeWorkflowFile, null);
        const defaultWs: StoredWorkspace = {
          id: 'default-studio',
          name: 'Hauptprojekt',
          createdAt: now,
          updatedAt: now,
          workflowName: existingActive?.workflowName || '35mm Editorial Hero Shot',
          nodes: existingActive?.nodes || [],
          edges: existingActive?.edges || [],
        };
        const initial = { activeWorkspaceId: defaultWs.id, items: [defaultWs] };
        fs.writeFileSync(workspacesFile, JSON.stringify(initial, null, 2), 'utf-8');
        return initial;
      };

      const saveWorkspaces = (data: { activeWorkspaceId: string; items: StoredWorkspace[] }) => {
        fs.writeFileSync(workspacesFile, JSON.stringify(data, null, 2), 'utf-8');
      };

      const loadLibrary = (): StoredLibraryItem[] => {
        return readJsonSafe<StoredLibraryItem[]>(libraryFile, []);
      };

      const saveLibrary = (items: StoredLibraryItem[]) => {
        fs.writeFileSync(libraryFile, JSON.stringify(items, null, 2), 'utf-8');
      };

      /**
       * Automatically archives completed run outputs into library/index.json
       * so every Antigravity execution is searchable by name, date, tags & workspace.
       */
      const syncLatestRunToLibrary = (): boolean => {
        const run = readJsonSafe<{
          runId?: string | null;
          status?: string;
          updatedAt?: string;
          nodes?: Record<
            string,
            {
              status?: string;
              textOutput?: string;
              imageUrl?: string;
              imagePath?: string;
              imageUrls?: string[];
              videoUrl?: string;
              summary?: string;
            }
          >;
        } | null>(latestRunFile, null);

        if (!run?.runId || !run.nodes) return false;

        const activeWf = readJsonSafe<{
          workspaceId?: string;
          workspaceName?: string;
          workflowName?: string;
          nodes?: Array<{ id: string; kind: string; label: string }>;
        } | null>(activeWorkflowFile, null);

        const wsStore = loadWorkspaces();
        const activeWs =
          wsStore.items.find((w) => w.id === activeWf?.workspaceId) ||
          wsStore.items.find((w) => w.id === wsStore.activeWorkspaceId) ||
          wsStore.items[0];

        const library = loadLibrary();
        let changed = false;

        const nodeMetaById = new Map(
          (activeWf?.nodes || []).map((n) => [n.id, { kind: n.kind, label: n.label }])
        );

        // Prefer outputGallery nodes; fall back to imageGenerate/llmText if no outputGallery produced results
        const entries = Object.entries(run.nodes).filter(([, res]) => {
          return (
            res.status === 'SUCCESS' &&
            (res.videoUrl || res.imageUrl || (res.imageUrls && res.imageUrls.length > 0) || res.textOutput)
          );
        });

        const hasOutputNode = entries.some(
          ([nodeId]) => nodeMetaById.get(nodeId)?.kind === 'outputGallery'
        );

        for (const [nodeId, res] of entries) {
          const meta = nodeMetaById.get(nodeId);
          // Skip raw inputs so library stays clean with generated results
          if (
            meta?.kind === 'textInput' ||
            meta?.kind === 'imageInput' ||
            meta?.kind === 'imageBatch'
          ) {
            continue;
          }
          // If an outputGallery collected the bundle, avoid duplicating intermediate imageGenerate cards
          if (hasOutputNode && meta?.kind !== 'outputGallery') continue;

          // Archive video entry if present
          if (res.videoUrl) {
            const vidItemId = `${run.runId}__${nodeId}__video`;
            if (!library.some((item) => item.id === vidItemId)) {
              library.unshift({
                id: vidItemId,
                runId: run.runId!,
                nodeId,
                title: `${meta?.label || activeWf?.workflowName || 'Kurzfilm'} (MP4)`,
                kind: 'video',
                workspaceId: activeWs.id,
                workspaceName: activeWs.name,
                workflowName: activeWf?.workflowName || activeWs.workflowName || 'Workflow',
                createdAt: run.updatedAt || new Date().toISOString(),
                tags: ['video', 'mp4'],
                imageUrl: res.imageUrl || res.imageUrls?.[0],
                videoUrl: res.videoUrl,
                textOutput: res.textOutput,
              });
              changed = true;
            }
          }

          // Multi-image batch or multi-round outputs
          if (res.imageUrls && res.imageUrls.length > 1) {
            res.imageUrls.forEach((imgUrl, idx) => {
              const batchItemId = `${run.runId}__${nodeId}__${idx + 1}`;
              if (library.some((item) => item.id === batchItemId)) return;
              const newItem: StoredLibraryItem = {
                id: batchItemId,
                runId: run.runId!,
                nodeId,
                title: `${meta?.label || activeWf?.workflowName || 'Ergebnis'} #${idx + 1}`,
                kind: res.textOutput ? 'bundle' : 'image',
                workspaceId: activeWs.id,
                workspaceName: activeWs.name,
                workflowName: activeWf?.workflowName || activeWs.workflowName || 'Workflow',
                createdAt: run.updatedAt || new Date().toISOString(),
                tags: ['bild', 'batch'],
                imageUrl: imgUrl,
                textOutput: res.textOutput,
              };
              library.unshift(newItem);
              changed = true;
            });
            continue;
          }

          const itemId = `${run.runId}__${nodeId}`;
          if (library.some((item) => item.id === itemId)) continue;

          const resolvedImageUrl = res.imageUrl || res.imageUrls?.[0];
          const kind: StoredLibraryItem['kind'] =
            resolvedImageUrl && res.textOutput ? 'bundle' : resolvedImageUrl ? 'image' : 'text';

          const defaultTags: string[] = [];
          if (resolvedImageUrl) defaultTags.push('bild');
          if (res.textOutput) defaultTags.push('text');

          const newItem: StoredLibraryItem = {
            id: itemId,
            runId: run.runId,
            nodeId,
            title: meta?.label || activeWf?.workflowName || 'Generiertes Ergebnis',
            kind,
            workspaceId: activeWs.id,
            workspaceName: activeWs.name,
            workflowName: activeWf?.workflowName || activeWs.workflowName || 'Workflow',
            createdAt: run.updatedAt || new Date().toISOString(),
            tags: defaultTags,
            imageUrl: resolvedImageUrl,
            imagePath: res.imagePath,
            textOutput: res.textOutput,
          };

          library.unshift(newItem);
          changed = true;
        }

        if (changed) {
          saveLibrary(library);
        }
        return changed;
      };

      // Ensure any existing finished run is already archived on server start
      syncLatestRunToLibrary();

      const sseClients = new Set<ServerResponse>();
      let watchTimer: ReturnType<typeof setTimeout> | null = null;

      const broadcastEvent = (eventName: string, payloadObj: unknown) => {
        const data = JSON.stringify(payloadObj);
        for (const client of sseClients) {
          client.write(`event: ${eventName}\ndata: ${data}\n\n`);
        }
      };

      const broadcastRunUpdate = () => {
        const archivedNew = syncLatestRunToLibrary();
        if (fs.existsSync(latestRunFile)) {
          try {
            const parsed = JSON.parse(fs.readFileSync(latestRunFile, 'utf-8'));
            broadcastEvent('run-updated', { run: parsed });
          } catch {
            return;
          }
        }
        if (archivedNew) {
          broadcastEvent('library-updated', { items: loadLibrary() });
        }
      };

      const watcher = fs.watch(runsDir, { persistent: false }, (_eventType, filename) => {
        if (filename && !filename.endsWith('.json')) return;
        if (watchTimer) clearTimeout(watchTimer);
        watchTimer = setTimeout(broadcastRunUpdate, 140);
      });

      const heartbeat = setInterval(() => {
        for (const client of sseClients) {
          client.write(': ping\n\n');
        }
      }, 25000);

      server.httpServer?.on('close', () => {
        watcher.close();
        clearInterval(heartbeat);
        for (const client of sseClients) {
          client.end();
        }
        sseClients.clear();
      });

      server.middlewares.use(async (req, res, next) => {
        const urlObj = new URL(req.url || '/', 'http://localhost');
        const pathname = decodeURIComponent(urlObj.pathname);

        // 1. SSE live updates
        if (req.method === 'GET' && pathname === '/api/events') {
          res.statusCode = 200;
          res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
          res.setHeader('Cache-Control', 'no-cache, no-transform');
          res.setHeader('Connection', 'keep-alive');
          res.flushHeaders?.();
          sseClients.add(res);
          res.write('event: connected\ndata: {"ok":true}\n\n');
          req.on('close', () => {
            sseClients.delete(res);
          });
          return;
        }

        // 2. Workspaces API
        if (req.method === 'GET' && pathname === '/api/workspaces') {
          sendJson(res, 200, loadWorkspaces());
          return;
        }

        if (req.method === 'POST' && pathname === '/api/workspaces') {
          try {
            const body = JSON.parse(await readBody(req)) as {
              name?: string;
              workflowName?: string;
              nodes?: unknown[];
              edges?: unknown[];
            };
            const name = body.name?.trim() || 'Neues Projekt';
            const store = loadWorkspaces();
            const now = new Date().toISOString();
            const ws: StoredWorkspace = {
              id: slugifyId(name),
              name,
              createdAt: now,
              updatedAt: now,
              workflowName: body.workflowName || name,
              nodes: body.nodes || [],
              edges: body.edges || [],
            };
            store.items.push(ws);
            store.activeWorkspaceId = ws.id;
            saveWorkspaces(store);
            sendJson(res, 200, { ok: true, workspace: ws, ...store });
          } catch (err) {
            sendJson(res, 400, { error: String(err) });
          }
          return;
        }

        if (pathname.startsWith('/api/workspaces/')) {
          const wsId = pathname.replace('/api/workspaces/', '');
          const store = loadWorkspaces();
          const idx = store.items.findIndex((w) => w.id === wsId);

          if (req.method === 'PATCH') {
            if (idx === -1) {
              sendJson(res, 404, { error: 'Projekt nicht gefunden.' });
              return;
            }
            try {
              const body = JSON.parse(await readBody(req)) as {
                name?: string;
                workflowName?: string;
                nodes?: unknown[];
                edges?: unknown[];
                setActive?: boolean;
              };
              const current = store.items[idx];
              store.items[idx] = {
                ...current,
                name: body.name !== undefined ? body.name.trim() || current.name : current.name,
                workflowName:
                  body.workflowName !== undefined ? body.workflowName : current.workflowName,
                nodes: body.nodes !== undefined ? body.nodes : current.nodes,
                edges: body.edges !== undefined ? body.edges : current.edges,
                updatedAt: new Date().toISOString(),
              };
              if (body.setActive) {
                store.activeWorkspaceId = wsId;
              }
              // Keep workspaceName synced in library items if renamed
              if (body.name && body.name.trim() !== current.name) {
                const lib = loadLibrary();
                let libChanged = false;
                for (const item of lib) {
                  if (item.workspaceId === wsId) {
                    item.workspaceName = store.items[idx].name;
                    libChanged = true;
                  }
                }
                if (libChanged) {
                  saveLibrary(lib);
                  broadcastEvent('library-updated', { items: lib });
                }
              }
              saveWorkspaces(store);
              sendJson(res, 200, { ok: true, workspace: store.items[idx], ...store });
            } catch (err) {
              sendJson(res, 400, { error: String(err) });
            }
            return;
          }

          if (req.method === 'DELETE') {
            if (idx === -1) {
              sendJson(res, 404, { error: 'Projekt nicht gefunden.' });
              return;
            }
            if (store.items.length <= 1) {
              sendJson(res, 400, { error: 'Das letzte Projekt kann nicht gelöscht werden.' });
              return;
            }
            store.items.splice(idx, 1);
            if (store.activeWorkspaceId === wsId) {
              store.activeWorkspaceId = store.items[0].id;
            }
            saveWorkspaces(store);
            sendJson(res, 200, { ok: true, ...store });
            return;
          }
        }

        // 3. Library API
        if (req.method === 'GET' && pathname === '/api/library') {
          syncLatestRunToLibrary();
          sendJson(res, 200, { items: loadLibrary() });
          return;
        }

        if (pathname.startsWith('/api/library/')) {
          const itemId = pathname.replace('/api/library/', '');
          const lib = loadLibrary();
          const idx = lib.findIndex((i) => i.id === itemId);

          if (req.method === 'PATCH') {
            if (idx === -1) {
              sendJson(res, 404, { error: 'Eintrag nicht gefunden.' });
              return;
            }
            try {
              const body = JSON.parse(await readBody(req)) as {
                title?: string;
                tags?: string[];
                workspaceId?: string;
              };
              const current = lib[idx];
              let nextWsId = current.workspaceId;
              let nextWsName = current.workspaceName;
              if (body.workspaceId) {
                const ws = loadWorkspaces().items.find((w) => w.id === body.workspaceId);
                if (ws) {
                  nextWsId = ws.id;
                  nextWsName = ws.name;
                }
              }
              lib[idx] = {
                ...current,
                title: body.title !== undefined ? body.title.trim() || current.title : current.title,
                tags:
                  body.tags !== undefined
                    ? Array.from(
                        new Set(
                          body.tags
                            .map((t) => t.trim().toLowerCase())
                            .filter(Boolean)
                        )
                      )
                    : current.tags,
                workspaceId: nextWsId,
                workspaceName: nextWsName,
              };
              saveLibrary(lib);
              broadcastEvent('library-updated', { items: lib });
              sendJson(res, 200, { ok: true, item: lib[idx], items: lib });
            } catch (err) {
              sendJson(res, 400, { error: String(err) });
            }
            return;
          }

          if (req.method === 'DELETE') {
            if (idx === -1) {
              sendJson(res, 404, { error: 'Eintrag nicht gefunden.' });
              return;
            }
            lib.splice(idx, 1);
            saveLibrary(lib);
            broadcastEvent('library-updated', { items: lib });
            sendJson(res, 200, { ok: true, items: lib });
            return;
          }
        }

        // 4. Active Workflow API
        if (req.method === 'GET' && pathname === '/api/workflow') {
          if (!fs.existsSync(activeWorkflowFile)) {
            sendJson(res, 200, { workflow: null });
            return;
          }
          try {
            const parsed = JSON.parse(fs.readFileSync(activeWorkflowFile, 'utf-8'));
            sendJson(res, 200, { workflow: parsed });
          } catch (err) {
            sendJson(res, 500, { error: String(err) });
          }
          return;
        }

        if (req.method === 'POST' && pathname === '/api/workflow') {
          try {
            const body = await readBody(req);
            const parsed = JSON.parse(body) as {
              workspaceId?: string;
              workflowName?: string;
              nodes?: unknown[];
              edges?: unknown[];
            };
            const savedAt = new Date().toISOString();
            const wsStore = loadWorkspaces();
            const targetWs =
              wsStore.items.find((w) => w.id === parsed.workspaceId) ||
              wsStore.items.find((w) => w.id === wsStore.activeWorkspaceId) ||
              wsStore.items[0];

            const toWrite = {
              ...parsed,
              workspaceId: targetWs.id,
              workspaceName: targetWs.name,
              savedAt,
            };
            fs.writeFileSync(activeWorkflowFile, JSON.stringify(toWrite, null, 2), 'utf-8');

            // Also persist into workspace record
            const wsIdx = wsStore.items.findIndex((w) => w.id === targetWs.id);
            if (wsIdx !== -1) {
              wsStore.items[wsIdx] = {
                ...wsStore.items[wsIdx],
                workflowName: parsed.workflowName || wsStore.items[wsIdx].workflowName,
                nodes: parsed.nodes || [],
                edges: parsed.edges || [],
                updatedAt: savedAt,
              };
              saveWorkspaces(wsStore);
            }

            sendJson(res, 200, { ok: true, savedAt, path: 'workflows/active.json' });
          } catch (err) {
            sendJson(res, 400, { error: err instanceof Error ? err.message : 'Invalid JSON' });
          }
          return;
        }

        // 5. Latest Run State API
        if (req.method === 'GET' && pathname === '/api/runs/latest') {
          if (!fs.existsSync(latestRunFile)) {
            sendJson(res, 200, { run: null });
            return;
          }
          try {
            const parsed = JSON.parse(fs.readFileSync(latestRunFile, 'utf-8'));
            sendJson(res, 200, { run: parsed });
          } catch (err) {
            sendJson(res, 500, { error: String(err) });
          }
          return;
        }

        if (req.method === 'POST' && pathname === '/api/runs/reset') {
          const emptyRun = {
            runId: null,
            status: 'IDLE',
            updatedAt: new Date().toISOString(),
            nodes: {},
          };
          fs.writeFileSync(latestRunFile, JSON.stringify(emptyRun, null, 2), 'utf-8');
          broadcastRunUpdate();
          sendJson(res, 200, { ok: true, run: emptyRun });
          return;
        }

        // 5b. Direct Gemini API Execution (API Key arrives only via local header, never written to disk)
        if (req.method === 'POST' && pathname === '/api/run/gemini') {
          const apiKey = String(req.headers['x-gemini-api-key'] || '').trim();
          if (!apiKey) {
            sendJson(res, 400, { error: 'Kein Gemini API Key übermittelt.' });
            return;
          }
          try {
            const body = JSON.parse(await readBody(req)) as {
              workflow: RunnerWorkflowPayload;
              textModel?: string;
              imageModel?: string;
            };
            const runId = startGeminiWorkflowRun({
              rootDir,
              runsDir,
              latestRunFile,
              apiKey,
              workflow: body.workflow,
              textModel: body.textModel || 'gemini-2.5-flash',
              imageModel: body.imageModel || 'gemini-2.5-flash-image',
              onUpdate: broadcastRunUpdate,
            });
            sendJson(res, 202, { ok: true, runId });
          } catch (err) {
            sendJson(res, 400, { error: err instanceof Error ? err.message : 'Start fehlgeschlagen' });
          }
          return;
        }

        // 6. Upload local reference image
        if (req.method === 'POST' && pathname === '/api/upload') {
          try {
            const body = await readBody(req);
            const { filename, dataUrl } = JSON.parse(body) as {
              filename?: string;
              dataUrl?: string;
            };
            if (!dataUrl || !dataUrl.startsWith('data:')) {
              sendJson(res, 400, { error: 'Ungültiges Bildformat (Data-URL erwartet).' });
              return;
            }
            const commaIdx = dataUrl.indexOf(',');
            const base64Part = dataUrl.slice(commaIdx + 1);
            const safeName = sanitizeFilename(filename || 'upload.png');
            const destPath = path.join(uploadsDir, safeName);
            fs.writeFileSync(destPath, Buffer.from(base64Part, 'base64'));
            sendJson(res, 200, {
              ok: true,
              filename: safeName,
              url: `/uploads/${safeName}`,
              relativePath: `uploads/${safeName}`,
            });
          } catch (err) {
            sendJson(res, 400, { error: err instanceof Error ? err.message : 'Upload fehlgeschlagen' });
          }
          return;
        }

        // 7. Static file serving for /uploads/* and /runs/*
        if (req.method === 'GET' && (pathname.startsWith('/uploads/') || pathname.startsWith('/runs/'))) {
          const baseDir = pathname.startsWith('/uploads/') ? uploadsDir : runsDir;
          const relPart = pathname.replace(/^\/(uploads|runs)\//, '');
          const resolved = path.resolve(baseDir, relPart);
          if (!resolved.startsWith(baseDir) || !fs.existsSync(resolved) || fs.statSync(resolved).isDirectory()) {
            res.statusCode = 404;
            res.end('Not Found');
            return;
          }
          const ext = path.extname(resolved).toLowerCase();
          res.statusCode = 200;
          res.setHeader('Content-Type', MIME_TYPES[ext] || 'application/octet-stream');
          res.setHeader('Cache-Control', 'no-cache');
          fs.createReadStream(resolved).pipe(res);
          return;
        }

        next();
      });
    },
  };
}
