import { useState, type ChangeEvent } from 'react';
import { useWorkflowStore } from '../store/workflowStore';
import { parseFigmaUrl } from '../utils/dag';
import { CheckIcon, CloseIcon, CopyIcon, NodeKindIcon, TrashIcon } from './Icons';

export function InspectorPanel() {
  const selectedNodeId = useWorkflowStore((s) => s.selectedNodeId);
  const nodes = useWorkflowStore((s) => s.nodes);
  const selectNode = useWorkflowStore((s) => s.selectNode);
  const updateNodeLabel = useWorkflowStore((s) => s.updateNodeLabel);
  const updateNodeConfig = useWorkflowStore((s) => s.updateNodeConfig);
  const applyPromptInjection = useWorkflowStore((s) => s.applyPromptInjection);
  const deleteNode = useWorkflowStore((s) => s.deleteNode);
  const showToast = useWorkflowStore((s) => s.showToast);
  const nodeRun = useWorkflowStore((s) =>
    selectedNodeId ? s.runState.nodes[selectedNodeId] : undefined
  );

  const [isUploading, setIsUploading] = useState(false);
  const [copied, setCopied] = useState(false);

  const node = selectedNodeId ? nodes.find((n) => n.id === selectedNodeId) : null;
  const isOpen = Boolean(node);

  const isLocalHost =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1' ||
      window.location.hostname === '::1');

  const handleFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !node) return;

    setIsUploading(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('Datei konnte nicht gelesen werden.'));
        reader.readAsDataURL(file);
      });

      if (!isLocalHost) {
        updateNodeConfig(node.id, {
          imageUrl: dataUrl,
          imagePath: file.name,
          imageName: file.name,
        });
      } else {
        try {
          const res = await fetch('/api/upload', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ filename: file.name, dataUrl }),
          });
          if (!res.ok) throw new Error('local-fallback');
          const json = (await res.json()) as {
            url: string;
            relativePath: string;
            filename: string;
          };
          updateNodeConfig(node.id, {
            imageUrl: json.url,
            imagePath: json.relativePath,
            imageName: file.name,
          });
        } catch {
          updateNodeConfig(node.id, {
            imageUrl: dataUrl,
            imagePath: file.name,
            imageName: file.name,
          });
        }
      }
      showToast('success', `Bild „${file.name}“ geladen.`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Bild-Upload fehlgeschlagen.');
    } finally {
      setIsUploading(false);
      e.target.value = '';
    }
  };

  const handleBatchUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0 || !node) return;

    setIsUploading(true);
    try {
      const uploaded: Array<{ id: string; url: string; path: string; name: string }> = [];
      for (const file of files) {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(new Error(`„${file.name}“ konnte nicht gelesen werden.`));
          reader.readAsDataURL(file);
        });
        if (!isLocalHost) {
          uploaded.push({
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            url: dataUrl,
            path: file.name,
            name: file.name,
          });
        } else {
          try {
            const res = await fetch('/api/upload', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ filename: file.name, dataUrl }),
            });
            if (!res.ok) throw new Error('local-fallback');
            const json = (await res.json()) as { url: string; relativePath: string };
            uploaded.push({
              id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              url: json.url,
              path: json.relativePath,
              name: file.name,
            });
          } catch {
            uploaded.push({
              id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              url: dataUrl,
              path: file.name,
              name: file.name,
            });
          }
        }
      }

      const existing = node.data.config.batchImages || [];
      updateNodeConfig(node.id, { batchImages: [...existing, ...uploaded] });
      showToast('success', `${uploaded.length} ${uploaded.length === 1 ? 'Bild' : 'Bilder'} zum Batch hinzugefügt.`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Batch-Upload fehlgeschlagen.');
    } finally {
      setIsUploading(false);
      e.target.value = '';
    }
  };

  const handleCopyOutput = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      showToast('error', 'Kopieren in die Zwischenablage nicht möglich.');
    }
  };

  if (!node) {
    return (
      <aside className="inspector t-panel" data-state="closed" aria-hidden="true" />
    );
  }

  const { config } = node.data;

  return (
    <aside
      className="inspector t-panel"
      data-state={isOpen ? 'open' : 'closed'}
      aria-label={`Eigenschaften für ${node.data.label}`}
    >
      <div className="inspector__header">
        <div className="inspector__head-info">
          <span className="studio-node__icon">
            <NodeKindIcon kind={node.data.kind} size={16} />
          </span>
          <h2 className="inspector__title">{node.data.label}</h2>
        </div>
        <button
          type="button"
          className="btn btn--icon"
          onClick={() => selectNode(null)}
          aria-label="Schließen"
        >
          <CloseIcon size={17} />
        </button>
      </div>

      <div className="inspector__body">
        <div className="field">
          <label htmlFor="node-label" className="field__label">
            Anzeigename
          </label>
          <input
            id="node-label"
            type="text"
            className="field__input"
            value={node.data.label}
            onChange={(e) => updateNodeLabel(node.id, e.target.value)}
          />
        </div>

        {/* TEXT INPUT */}
        {node.data.kind === 'textInput' && (
          <>
            <div className="field">
              <label htmlFor="cfg-text" className="field__label">
                Thema / Briefing
              </label>
              <textarea
                id="cfg-text"
                className="field__textarea"
                rows={5}
                value={config.text || ''}
                onChange={(e) => updateNodeConfig(node.id, { text: e.target.value })}
                placeholder="Beschreibe Thema, Kernbotschaft oder Stichpunkte…"
              />
            </div>

            <div className="field">
              <label htmlFor="cfg-pillar" className="field__label">
                Content-Art (Pillar)
              </label>
              <select
                id="cfg-pillar"
                className="field__select"
                value={config.contentPillar || 'education'}
                onChange={(e) =>
                  updateNodeConfig(node.id, {
                    contentPillar: e.target.value as typeof config.contentPillar,
                  })
                }
              >
                <option value="education">Education (Sofort umsetzbare Steps)</option>
                <option value="storytelling">Storytelling / Personality</option>
                <option value="beliefs">Beliefs (Perspektivwechsel)</option>
                <option value="identity">Identity (Werte & Haltung)</option>
                <option value="custom">Frei / Allgemein</option>
              </select>
            </div>

            <div className="field">
              <label htmlFor="cfg-audience" className="field__label">
                Zielgruppe (optional)
              </label>
              <input
                id="cfg-audience"
                type="text"
                className="field__input"
                value={config.audience || ''}
                onChange={(e) => updateNodeConfig(node.id, { audience: e.target.value })}
                placeholder="z. B. Handwerker, Berater, Solo-Selbstständige"
              />
            </div>
          </>
        )}

        {/* IMAGE INPUT */}
        {node.data.kind === 'imageInput' && (
          <>
            <div className="field">
              <label htmlFor="cfg-upload" className="field__label">
                Referenzbild vom PC wählen
              </label>
              <label className="upload-dropzone" htmlFor="cfg-upload">
                <input
                  id="cfg-upload"
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => void handleFileUpload(e)}
                  disabled={isUploading}
                  className="sr-only"
                />
                <span>
                  {isUploading
                    ? 'Wird lokal gespeichert…'
                    : config.imageName
                      ? `Aktiv: ${config.imageName} (klicken zum Ersetzen)`
                      : 'PNG, JPG oder WebP auswählen'}
                </span>
              </label>
            </div>

            {config.imageUrl && (
              <div className="inspector__preview-img">
                <img src={config.imageUrl} alt={config.imageName || 'Referenzbild'} />
              </div>
            )}

            <div className="field">
              <label htmlFor="cfg-caption" className="field__label">
                Hinweis zum Bild (optional)
              </label>
              <input
                id="cfg-caption"
                type="text"
                className="field__input"
                value={config.caption || ''}
                onChange={(e) => updateNodeConfig(node.id, { caption: e.target.value })}
                placeholder="z. B. Produkt im Vordergrund behalten"
              />
            </div>
          </>
        )}

        {/* IMAGE BATCH (MASSEN-IMPORT) */}
        {node.data.kind === 'imageBatch' && (
          <>
            <div className="field">
              <label htmlFor="cfg-batch-upload" className="field__label">
                Mehrere Bilder auf einmal wählen
              </label>
              <label className="upload-dropzone" htmlFor="cfg-batch-upload">
                <input
                  id="cfg-batch-upload"
                  type="file"
                  multiple
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => void handleBatchUpload(e)}
                  disabled={isUploading}
                  className="sr-only"
                />
                <span>
                  {isUploading
                    ? 'Bilder werden gespeichert…'
                    : 'Mehrere PNG, JPG oder WebP auswählen'}
                </span>
              </label>
            </div>

            <div className="field">
              <label htmlFor="cfg-batch-mode" className="field__label">
                Reihenfolge
              </label>
              <select
                id="cfg-batch-mode"
                className="field__select"
                value={config.batchMode || 'sequential'}
                onChange={(e) =>
                  updateNodeConfig(node.id, {
                    batchMode: e.target.value as 'sequential' | 'parallel',
                  })
                }
              >
                <option value="sequential">Nacheinander abarbeiten (1 → N)</option>
                <option value="parallel">Parallel (schneller, höheres Kontingent)</option>
              </select>
            </div>

            {(config.batchImages?.length ?? 0) > 0 && (
              <div className="field">
                <div className="inspector__result-head">
                  <span className="field__label">
                    Warteschlange ({config.batchImages!.length})
                  </span>
                  <button
                    type="button"
                    className="btn-link"
                    onClick={() => updateNodeConfig(node.id, { batchImages: [] })}
                  >
                    Alle entfernen
                  </button>
                </div>
                <div className="batch-list">
                  {config.batchImages!.map((img, idx) => (
                    <div key={img.id} className="batch-row">
                      <span className="batch-row__num">{idx + 1}</span>
                      <img src={img.url} alt={img.name} className="batch-row__thumb" />
                      <span className="batch-row__name">{img.name}</span>
                      <button
                        type="button"
                        className="tag-pill__remove"
                        onClick={() =>
                          updateNodeConfig(node.id, {
                            batchImages: (config.batchImages || []).filter((b) => b.id !== img.id),
                          })
                        }
                        aria-label={`${img.name} entfernen`}
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}

        {/* STYLE REVIEW & PROMPT INJECTION */}
        {node.data.kind === 'styleReview' && (
          <>
            <div className="field">
              <label htmlFor="cfg-inject-target" className="field__label">
                Ziel-Prompt für Injektion
              </label>
              <select
                id="cfg-inject-target"
                className="field__select"
                value={config.injectTargetNodeId || ''}
                onChange={(e) =>
                  updateNodeConfig(node.id, { injectTargetNodeId: e.target.value })
                }
              >
                <option value="">Automatisch (verbundener Prompt)</option>
                {nodes
                  .filter(
                    (n) =>
                      n.id !== node.id &&
                      (n.data.kind === 'textInput' ||
                        n.data.kind === 'llmText' ||
                        n.data.kind === 'imageGenerate')
                  )
                  .map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.data.label}
                    </option>
                  ))}
              </select>
              <span className="field__hint">
                Style-Optimierungen werden direkt in diesen Baustein injiziert.
              </span>
            </div>

            <div className="field">
              <label htmlFor="cfg-review-rounds" className="field__label">
                Automatische Optimierungs-Runden
              </label>
              <select
                id="cfg-review-rounds"
                className="field__select"
                value={String(config.reviewRounds ?? 1)}
                onChange={(e) =>
                  updateNodeConfig(node.id, { reviewRounds: Number(e.target.value) })
                }
              >
                <option value="0">0 — Nur Prompt verbessern (kein Neurendern)</option>
                <option value="1">1 Runde — Verbessern & 1× neu rendern</option>
                <option value="2">2 Runden — 2× schrittweise verfeinern</option>
                <option value="3">3 Runden — 3× bis zum Feinschliff</option>
              </select>
            </div>

            <div className="field">
              <label htmlFor="cfg-review-criteria" className="field__label">
                Review-Fokus / Kriterien
              </label>
              <textarea
                id="cfg-review-criteria"
                className="field__textarea"
                rows={4}
                value={config.reviewCriteria || ''}
                onChange={(e) => updateNodeConfig(node.id, { reviewCriteria: e.target.value })}
                placeholder="Worauf soll beim visuellen Vergleich geachtet werden?"
              />
            </div>

            {nodeRun?.injectedPrompt && config.injectTargetNodeId && (
              <button
                type="button"
                className="btn btn--ghost btn--compact"
                onClick={() =>
                  applyPromptInjection(config.injectTargetNodeId!, nodeRun.injectedPrompt!)
                }
              >
                Optimierten Prompt erneut übernehmen
              </button>
            )}
          </>
        )}

        {/* VIDEO REVIEW (TOGGLEABLE + CYCLES) */}
        {node.data.kind === 'videoReview' && (
          <>
            <div className="field">
              <label className="toggle-row" htmlFor="cfg-vrev-enabled">
                <input
                  id="cfg-vrev-enabled"
                  type="checkbox"
                  checked={config.reviewEnabled !== false}
                  onChange={(e) =>
                    updateNodeConfig(node.id, { reviewEnabled: e.target.checked })
                  }
                />
                <span>Video-Review aktivieren</span>
              </label>
              <span className="field__hint">
                Wenn ausgeschaltet, wird dieser Baustein bei der Ausführung übersprungen.
              </span>
            </div>

            <div className="field-row">
              <div className="field">
                <label htmlFor="cfg-vrev-rounds" className="field__label">
                  Optimierungs-Zyklen
                </label>
                <select
                  id="cfg-vrev-rounds"
                  className="field__select"
                  value={String(config.reviewRounds ?? 1)}
                  onChange={(e) =>
                    updateNodeConfig(node.id, { reviewRounds: Number(e.target.value) })
                  }
                >
                  <option value="0">0 — Nur Prompt optimieren</option>
                  <option value="1">1 Zyklus</option>
                  <option value="2">2 Zyklen</option>
                  <option value="3">3 Zyklen</option>
                </select>
              </div>

              <div className="field">
                <label htmlFor="cfg-vrev-sec" className="field__label">
                  Max. Länge (Sek.)
                </label>
                <input
                  id="cfg-vrev-sec"
                  type="number"
                  min={3}
                  max={60}
                  className="field__input"
                  value={config.maxDurationSec ?? 10}
                  onChange={(e) =>
                    updateNodeConfig(node.id, {
                      maxDurationSec: Math.max(3, Math.min(60, Number(e.target.value) || 10)),
                    })
                  }
                />
              </div>
            </div>

            <div className="field">
              <label htmlFor="cfg-vrev-target" className="field__label">
                Ziel-Baustein für Prompt-Injektion
              </label>
              <select
                id="cfg-vrev-target"
                className="field__select"
                value={config.injectTargetNodeId || ''}
                onChange={(e) =>
                  updateNodeConfig(node.id, { injectTargetNodeId: e.target.value })
                }
              >
                <option value="">Automatisch (verbundener Prompt)</option>
                {nodes
                  .filter(
                    (n) =>
                      n.id !== node.id &&
                      (n.data.kind === 'frameSequence' ||
                        n.data.kind === 'textInput' ||
                        n.data.kind === 'llmText' ||
                        n.data.kind === 'imageGenerate')
                  )
                  .map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.data.label}
                    </option>
                  ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="cfg-vrev-criteria" className="field__label">
                Video- & Action-Kriterien
              </label>
              <textarea
                id="cfg-vrev-criteria"
                className="field__textarea"
                rows={4}
                value={config.reviewCriteria || ''}
                onChange={(e) => updateNodeConfig(node.id, { reviewCriteria: e.target.value })}
              />
            </div>
          </>
        )}

        {/* AI SELECTOR (BEST SHOT PICKER) */}
        {node.data.kind === 'aiSelector' && (
          <>
            <div className="field">
              <label htmlFor="cfg-select-topk" className="field__label">
                Anzahl bester Shots weitergeben
              </label>
              <select
                id="cfg-select-topk"
                className="field__select"
                value={String(config.selectTopK ?? 1)}
                onChange={(e) =>
                  updateNodeConfig(node.id, { selectTopK: Number(e.target.value) })
                }
              >
                <option value="1">Top 1 (bester Einzel-Shot)</option>
                <option value="2">Top 2 Shots</option>
                <option value="3">Top 3 Shots</option>
              </select>
            </div>

            <div className="field">
              <label htmlFor="cfg-select-criteria" className="field__label">
                Auswahl-Kriterien
              </label>
              <textarea
                id="cfg-select-criteria"
                className="field__textarea"
                rows={4}
                value={config.selectionCriteria || ''}
                onChange={(e) =>
                  updateNodeConfig(node.id, { selectionCriteria: e.target.value })
                }
                placeholder="Woran soll der KI-Selektor die besten Shots erkennen?"
              />
            </div>
          </>
        )}

        {/* NANO BANANA START -> END FRAME SEQUENCE */}
        {node.data.kind === 'frameSequence' && (
          <>
            <div className="field">
              <label htmlFor="cfg-transition-prompt" className="field__label">
                Bewegung / Übergang (Start → End Frame)
              </label>
              <textarea
                id="cfg-transition-prompt"
                className="field__textarea"
                rows={4}
                value={config.transitionPrompt || ''}
                onChange={(e) =>
                  updateNodeConfig(node.id, { transitionPrompt: e.target.value })
                }
                placeholder="z. B. Langsamer Zoom von Brust-Porträt auf Close-Up, Kopf dreht sich leicht…"
              />
            </div>

            <div className="field-row">
              <div className="field">
                <label htmlFor="cfg-frame-count" className="field__label">
                  Keyframes
                </label>
                <select
                  id="cfg-frame-count"
                  className="field__select"
                  value={String(config.frameCount ?? 2)}
                  onChange={(e) =>
                    updateNodeConfig(node.id, { frameCount: Number(e.target.value) })
                  }
                >
                  <option value="2">2 (Start + End)</option>
                  <option value="3">3 (Start + Mid + End)</option>
                  <option value="4">4 (Storyboard-Sequenz)</option>
                </select>
              </div>

              <div className="field">
                <label htmlFor="cfg-frame-aspect" className="field__label">
                  Format
                </label>
                <select
                  id="cfg-frame-aspect"
                  className="field__select"
                  value={config.aspectRatio || '16:9'}
                  onChange={(e) =>
                    updateNodeConfig(node.id, {
                      aspectRatio: e.target.value as typeof config.aspectRatio,
                    })
                  }
                >
                  <option value="16:9">16:9 (Video / Kino)</option>
                  <option value="9:16">9:16 (Reels / Shorts)</option>
                  <option value="1:1">1:1 (Square)</option>
                  <option value="4:5">4:5 (Feed Portrait)</option>
                </select>
              </div>
            </div>
            <div className="field">
              <label htmlFor="cfg-video-engine" className="field__label">
                Video-Ausgabe (MP4)
              </label>
              <select
                id="cfg-video-engine"
                className="field__select"
                value={config.videoEngine || 'ffmpeg-cut'}
                onChange={(e) =>
                  updateNodeConfig(node.id, {
                    videoEngine: e.target.value as 'none' | 'ffmpeg-cut' | 'veo-api',
                  })
                }
              >
                <option value="ffmpeg-cut">FFmpeg Action-Schnitt (MP4, 0 € lokal)</option>
                <option value="veo-api">Google Veo 3.1 KI-Video (MP4 via API + FFmpeg-Fallback)</option>
                <option value="none">Nur Einzel-Keyframes (kein MP4)</option>
              </select>
            </div>

            <div className="field">
              <label className="toggle-row" htmlFor="cfg-char-check">
                <input
                  id="cfg-char-check"
                  type="checkbox"
                  checked={config.characterCheckEnabled !== false}
                  onChange={(e) =>
                    updateNodeConfig(node.id, { characterCheckEnabled: e.target.checked })
                  }
                />
                <span>Charakter-Konsistenz-Check pro Frame</span>
              </label>
              <span className="field__hint">
                Prüft jeden Frame gegen den „Identität“-Port und rendert bei Abweichung (&lt; 8/10) automatisch neu.
              </span>
            </div>

            {config.characterCheckEnabled !== false && (
              <div className="field">
                <label htmlFor="cfg-char-retries" className="field__label">
                  Max. Korrektur-Versuche pro Frame
                </label>
                <select
                  id="cfg-char-retries"
                  className="field__select"
                  value={String(config.maxConsistencyRetries ?? 2)}
                  onChange={(e) =>
                    updateNodeConfig(node.id, { maxConsistencyRetries: Number(e.target.value) })
                  }
                >
                  <option value="1">1 Korrektur-Versuch</option>
                  <option value="2">2 Korrektur-Versuche (strenger)</option>
                </select>
              </div>
            )}
          </>
        )}

        {/* GROUP / ANNOTATION FRAME */}
        {node.data.kind === 'groupBox' && (
          <>
            <div className="field">
              <label htmlFor="cfg-group-note" className="field__label">
                Annotation / Notiz
              </label>
              <textarea
                id="cfg-group-note"
                className="field__textarea"
                rows={3}
                value={config.annotation || ''}
                onChange={(e) => updateNodeConfig(node.id, { annotation: e.target.value })}
                placeholder="Kurze Beschriftung für diesen Workflow-Bereich…"
              />
            </div>

            <div className="field">
              <label htmlFor="cfg-group-tint" className="field__label">
                Rahmen-Farbe
              </label>
              <select
                id="cfg-group-tint"
                className="field__select"
                value={config.groupTint || 'neutral'}
                onChange={(e) =>
                  updateNodeConfig(node.id, {
                    groupTint: e.target.value as 'neutral' | 'amber' | 'blue' | 'green',
                  })
                }
              >
                <option value="neutral">Neutral</option>
                <option value="amber">Amber / Akzent</option>
                <option value="blue">Blau</option>
                <option value="green">Grün</option>
              </select>
            </div>
          </>
        )}

        {/* FACE LOCK (BIOMETRIE & ASYMMETRIE) */}
        {node.data.kind === 'faceLock' && (
          <>
            <div className="field">
              <label htmlFor="cfg-facelock-mode" className="field__label">
                Bulk-Modus
              </label>
              <select
                id="cfg-facelock-mode"
                className="field__select"
                value={config.faceLockMode || 'multi-angle-single-person'}
                onChange={(e) =>
                  updateNodeConfig(node.id, {
                    faceLockMode: e.target.value as
                      | 'multi-angle-single-person'
                      | 'per-photo-batch',
                  })
                }
              >
                <option value="multi-angle-single-person">
                  Multi-Angle Fusion (alle Fotos = 1 Person · beste Treue)
                </option>
                <option value="per-photo-batch">
                  Einzel-Batch (jedes Foto = eigener Shot)
                </option>
              </select>
            </div>

            <div className="field">
              <label htmlFor="cfg-lock-strength" className="field__label">
                Gesichts-Treue
              </label>
              <select
                id="cfg-lock-strength"
                className="field__select"
                value={config.lockStrength || 'strict-asymmetry'}
                onChange={(e) =>
                  updateNodeConfig(node.id, {
                    lockStrength: e.target.value as 'strict-asymmetry' | 'balanced',
                  })
                }
              >
                <option value="strict-asymmetry">
                  Strikt (exakte Abstände & Links/Rechts-Asymmetrien)
                </option>
                <option value="balanced">Ausgewogen (natürliche Ähnlichkeit)</option>
              </select>
            </div>

            <div className="field">
              <label className="toggle-row" htmlFor="cfg-anti-beautify">
                <input
                  id="cfg-anti-beautify"
                  type="checkbox"
                  checked={config.antiBeautify !== false}
                  onChange={(e) =>
                    updateNodeConfig(node.id, { antiBeautify: e.target.checked })
                  }
                />
                <span>Anti-Beautification (kein Glätten/Symmetrisieren)</span>
              </label>
              <span className="field__hint">
                Verhindert, dass die KI das Gesicht zu einem generischen, symmetrischen Model-Gesicht verändert.
              </span>
            </div>

            <div className="field">
              <label className="toggle-row" htmlFor="cfg-preserve-hair">
                <input
                  id="cfg-preserve-hair"
                  type="checkbox"
                  checked={config.preserveHairAndBeard !== false}
                  onChange={(e) =>
                    updateNodeConfig(node.id, { preserveHairAndBeard: e.target.checked })
                  }
                />
                <span>Haaransatz, Frisur &amp; Bart exakt beibehalten</span>
              </label>
            </div>

            <div className="field">
              <label className="toggle-row" htmlFor="cfg-eye-region-lock">
                <input
                  id="cfg-eye-region-lock"
                  type="checkbox"
                  checked={config.eyeRegionLock !== false}
                  onChange={(e) =>
                    updateNodeConfig(node.id, { eyeRegionLock: e.target.checked })
                  }
                />
                <span>Augenpartie-Lock (Canthal Tilt, Lider, Brauen &amp; Unterlid)</span>
              </label>
              <span className="field__hint">
                Verhindert „Model-Augen“: fixiert exakte Lid-Neigung, Schlupflid/Falte, Brauen-Abstand,
                Unterlid-Schatten &amp; Links/Rechts-Asymmetrie.
              </span>
            </div>
          </>
        )}

        {/* REALISM / NATÜRLICHKEIT CONTROL */}
        {node.data.kind === 'realismControl' && (
          <>
            <div className="field">
              <div className="slider-head">
                <label htmlFor="cfg-grain" className="field__label">
                  Filmkorn / Grain
                </label>
                <span className="slider-val">{config.grainLevel ?? 65}%</span>
              </div>
              <input
                id="cfg-grain"
                type="range"
                min={0}
                max={100}
                step={5}
                className="slider-input"
                value={config.grainLevel ?? 65}
                onChange={(e) => updateNodeConfig(node.id, { grainLevel: Number(e.target.value) })}
              />
            </div>

            <div className="field">
              <div className="slider-head">
                <label htmlFor="cfg-motion-blur" className="field__label">
                  Bewegungsunschärfe (Motion Blur)
                </label>
                <span className="slider-val">{config.motionBlur ?? 18}%</span>
              </div>
              <input
                id="cfg-motion-blur"
                type="range"
                min={0}
                max={100}
                step={5}
                className="slider-input"
                value={config.motionBlur ?? 18}
                onChange={(e) => updateNodeConfig(node.id, { motionBlur: Number(e.target.value) })}
              />
            </div>

            <div className="field">
              <div className="slider-head">
                <label htmlFor="cfg-skin-detail" className="field__label">
                  Haut, Poren & Mimikfalten
                </label>
                <span className="slider-val">{config.skinDetail ?? 88}%</span>
              </div>
              <input
                id="cfg-skin-detail"
                type="range"
                min={0}
                max={100}
                step={5}
                className="slider-input"
                value={config.skinDetail ?? 88}
                onChange={(e) => updateNodeConfig(node.id, { skinDetail: Number(e.target.value) })}
              />
            </div>

            <div className="field">
              <div className="slider-head">
                <label htmlFor="cfg-flash-intensity" className="field__label">
                  Flashlight / Harte Lichtreflexionen
                </label>
                <span className="slider-val">{config.flashIntensity ?? 0}%</span>
              </div>
              <input
                id="cfg-flash-intensity"
                type="range"
                min={0}
                max={100}
                step={5}
                className="slider-input"
                value={config.flashIntensity ?? 0}
                onChange={(e) =>
                  updateNodeConfig(node.id, { flashIntensity: Number(e.target.value) })
                }
              />
              <span className="field__hint">
                0% = Aus · 30–60% = Dezenter Aufhellblitz &amp; Hautglanz · 70–100% = Harter
                35mm-Direktblitz mit starken Specular-Reflexionen &amp; Schlagschatten.
              </span>
            </div>

            <div className="field">
              <label htmlFor="cfg-lighting-style" className="field__label">
                Lichtverhältnisse
              </label>
              <select
                id="cfg-lighting-style"
                className="field__select"
                value={config.lightingStyle || 'from-reference'}
                onChange={(e) =>
                  updateNodeConfig(node.id, {
                    lightingStyle: e.target.value as typeof config.lightingStyle,
                  })
                }
              >
                <option value="from-reference">Aus Referenz-Shot übernehmen (kein Konflikt)</option>
                <option value="diffused-natural">Diffuses natürliches Tageslicht (bewölkt)</option>
                <option value="window-side">Weiches 45°-Fensterlicht mit Schattenabfall</option>
                <option value="hard-sun">Hartes direktes Tageslicht (Editorial-Kontrast)</option>
                <option value="direct-flash">Direct On-Camera Flash (roher Snapshot)</option>
                <option value="ambient-mixed">Echtes Raum-/Umgebungslicht ohne Studio-Fill</option>
              </select>
            </div>

            <div className="field">
              <label htmlFor="cfg-expression-style" className="field__label">
                Realistische Mimik
              </label>
              <select
                id="cfg-expression-style"
                className="field__select"
                value={config.expressionStyle || 'candid-unposed'}
                onChange={(e) =>
                  updateNodeConfig(node.id, {
                    expressionStyle: e.target.value as typeof config.expressionStyle,
                  })
                }
              >
                <option value="candid-unposed">Unbeobachtet / Candid (nicht posiert)</option>
                <option value="relaxed-micro">Entspannt mit feiner Mikromimik</option>
                <option value="focused-raw">Fokussiert & authentisch</option>
                <option value="subtle-smile">Dezentes echtes Lächeln mit Lachfalten</option>
              </select>
            </div>

            <div className="field">
              <label htmlFor="cfg-lens-profile" className="field__label">
                Kamera & Objektiv
              </label>
              <select
                id="cfg-lens-profile"
                className="field__select"
                value={config.lensProfile || 'from-reference'}
                onChange={(e) =>
                  updateNodeConfig(node.id, {
                    lensProfile: e.target.value as typeof config.lensProfile,
                  })
                }
              >
                <option value="from-reference">Aus Referenz-Shot übernehmen (kein Konflikt)</option>
                <option value="35mm-f2">35mm f/2 (Reportage / Street)</option>
                <option value="50mm-f18">50mm f/1.8 (Natürlich)</option>
                <option value="85mm-f18">85mm f/1.8 (Porträt-Bokeh)</option>
                <option value="28mm-raw">28mm (Roher Snapshot)</option>
              </select>
            </div>
          </>
        )}

        {/* WEB RESEARCH */}
        {node.data.kind === 'webResearch' && (
          <>
            <div className="field">
              <label htmlFor="cfg-query" className="field__label">
                Suchanfrage (optional, wenn Text-Port verbunden)
              </label>
              <input
                id="cfg-query"
                type="text"
                className="field__input"
                value={config.query || ''}
                onChange={(e) => updateNodeConfig(node.id, { query: e.target.value })}
                placeholder="z. B. Webdesign Trends Handwerk 2026"
              />
            </div>

            <div className="field">
              <label htmlFor="cfg-focus" className="field__label">
                Recherche-Fokus
              </label>
              <select
                id="cfg-focus"
                className="field__select"
                value={config.focus || 'facts'}
                onChange={(e) =>
                  updateNodeConfig(node.id, {
                    focus: e.target.value as typeof config.focus,
                  })
                }
              >
                <option value="facts">Zahlen, Fakten & Quellen</option>
                <option value="trends">Aktuelle Trends & Neuheiten</option>
                <option value="competitors">Wettbewerbs-Überblick</option>
                <option value="general">Allgemeine Übersicht</option>
              </select>
            </div>
          </>
        )}

        {/* LLM TEXT */}
        {node.data.kind === 'llmText' && (
          <>
            <div className="field">
              <label htmlFor="cfg-instruction" className="field__label">
                Aufgabe / Prompt-Anweisung
              </label>
              <textarea
                id="cfg-instruction"
                className="field__textarea"
                rows={5}
                value={config.instruction || ''}
                onChange={(e) => updateNodeConfig(node.id, { instruction: e.target.value })}
                placeholder="Was soll Antigravity aus den verbundenen Inputs erstellen?"
              />
            </div>

            <div className="field">
              <label htmlFor="cfg-format" className="field__label">
                Ausgabe-Format
              </label>
              <select
                id="cfg-format"
                className="field__select"
                value={config.outputFormat || 'social-post'}
                onChange={(e) =>
                  updateNodeConfig(node.id, {
                    outputFormat: e.target.value as typeof config.outputFormat,
                  })
                }
              >
                <option value="social-post">Social-Media-Post (Hook + Value + CTA)</option>
                <option value="script">Kurzvideo-Skript (60s)</option>
                <option value="image-prompt">3-Layer Bild-Prompt (ai_prompts.md)</option>
                <option value="markdown">Strukturiertes Markdown</option>
                <option value="json">Strukturiertes JSON</option>
              </select>
            </div>

            <div className="field">
              <label htmlFor="cfg-tone" className="field__label">
                Tonalität
              </label>
              <select
                id="cfg-tone"
                className="field__select"
                value={config.tone || 'duzen-direkt'}
                onChange={(e) =>
                  updateNodeConfig(node.id, {
                    tone: e.target.value as typeof config.tone,
                  })
                }
              >
                <option value="duzen-direkt">Duzen — direkt & menschlich</option>
                <option value="siezen-serioes">Siezen — seriös & klar</option>
                <option value="editorial">Editorial — ruhig & hochwertig</option>
                <option value="knapp-scannable">Ultraknapp — maximal scannbar</option>
              </select>
            </div>
          </>
        )}

        {/* IMAGE GENERATE */}
        {node.data.kind === 'imageGenerate' && (
          <>
            <div className="field">
              <label htmlFor="cfg-prompt" className="field__label">
                Bild-Motiv / Prompt
              </label>
              <textarea
                id="cfg-prompt"
                className="field__textarea"
                rows={5}
                value={config.prompt || ''}
                onChange={(e) => updateNodeConfig(node.id, { prompt: e.target.value })}
                placeholder="Motiv, Handlung, Lichtstimmung… (ergänzt verbundene Text-/Bild-Ports)"
              />
            </div>

            <div className="field-row">
              <div className="field">
                <label htmlFor="cfg-aspect" className="field__label">
                  Seitenverhältnis
                </label>
                <select
                  id="cfg-aspect"
                  className="field__select"
                  value={config.aspectRatio || '4:5'}
                  onChange={(e) =>
                    updateNodeConfig(node.id, {
                      aspectRatio: e.target.value as typeof config.aspectRatio,
                    })
                  }
                >
                  <option value="4:5">4:5 (Feed Portrait)</option>
                  <option value="1:1">1:1 (Square)</option>
                  <option value="16:9">16:9 (Widescreen / YT)</option>
                  <option value="9:16">9:16 (Reels / Story)</option>
                  <option value="3:2">3:2 (Editorial Card)</option>
                </select>
              </div>

              <div className="field">
                <label htmlFor="cfg-img-size" className="field__label">
                  Auflösung
                </label>
                <select
                  id="cfg-img-size"
                  className="field__select"
                  value={config.imageSize || '2K'}
                  onChange={(e) =>
                    updateNodeConfig(node.id, {
                      imageSize: e.target.value as '1K' | '2K',
                    })
                  }
                >
                  <option value="2K">2K (4× mehr Gesichts-Pixel · Pro)</option>
                  <option value="1K">1K (Standard · schnell)</option>
                </select>
              </div>
            </div>

            <div className="field">
              <label htmlFor="cfg-style" className="field__label">
                Bild-Stil
              </label>
                <select
                  id="cfg-style"
                  className="field__select"
                  value={config.stylePreset || 'editorial-35mm'}
                  onChange={(e) =>
                    updateNodeConfig(node.id, {
                      stylePreset: e.target.value as typeof config.stylePreset,
                    })
                  }
                >
                  <option value="editorial-35mm">35mm Editorial (Anti-AI-Slop)</option>
                  <option value="clean-studio">Clean Studio</option>
                  <option value="minimal-product">Minimal Produktfoto</option>
                  <option value="custom">Nur eigener Prompt</option>
                </select>
              </div>

            <div className="field">
              <label htmlFor="cfg-brand-color" className="field__label">
                Brand-Farbharmonie
              </label>
              <input
                id="cfg-brand-color"
                type="text"
                className="field__input"
                value={config.brandColorHint || ''}
                onChange={(e) => updateNodeConfig(node.id, { brandColorHint: e.target.value })}
                placeholder="z. B. Warme Neutraltöne + Kupfer-Akzent"
              />
            </div>
          </>
        )}

        {/* OUTPUT GALLERY */}
        {node.data.kind === 'outputGallery' && (
          <div className="field">
            <label htmlFor="cfg-export-label" className="field__label">
              Bezeichnung für dieses Ergebnis-Paket
            </label>
            <input
              id="cfg-export-label"
              type="text"
              className="field__input"
              value={config.exportLabel || ''}
              onChange={(e) => updateNodeConfig(node.id, { exportLabel: e.target.value })}
            />
          </div>
        )}

        {/* FIGMA PUSH */}
        {node.data.kind === 'figmaPush' && (
          <>
            <div className="field">
              <label htmlFor="cfg-figma-url" className="field__label">
                Figma-Link (Design, Slides oder FigJam)
              </label>
              <input
                id="cfg-figma-url"
                type="url"
                className="field__input"
                value={config.figmaUrl || ''}
                onChange={(e) => {
                  const val = e.target.value;
                  const parsed = parseFigmaUrl(val);
                  updateNodeConfig(node.id, {
                    figmaUrl: val,
                    figmaFileKey: parsed.fileKey,
                    figmaNodeId: parsed.nodeId,
                    figmaMode: parsed.nodeId ? 'fill-target' : 'new-frame',
                  });
                }}
                placeholder="https://www.figma.com/design/..."
              />
              {config.figmaUrl?.trim() && (
                <span className="field__hint">
                  {config.figmaFileKey
                    ? config.figmaNodeId
                      ? `Erkannt: Datei ${config.figmaFileKey.slice(0, 10)}… · Ziel-Node ${config.figmaNodeId}`
                      : `Erkannt: Datei ${config.figmaFileKey.slice(0, 10)}… (neuer Frame auf Seite)`
                    : 'Bitte einen gültigen figma.com/design/… Link einfügen.'}
                </span>
              )}
            </div>

            <div className="field-row">
              <div className="field">
                <label htmlFor="cfg-figma-mode" className="field__label">
                  Platzierung
                </label>
                <select
                  id="cfg-figma-mode"
                  className="field__select"
                  value={config.figmaMode || 'new-frame'}
                  onChange={(e) =>
                    updateNodeConfig(node.id, {
                      figmaMode: e.target.value as 'new-frame' | 'fill-target',
                    })
                  }
                >
                  <option value="new-frame">Neuer Frame</option>
                  <option value="fill-target">Ziel-Node füllen</option>
                </select>
              </div>

              <div className="field">
                <label htmlFor="cfg-figma-scale" className="field__label">
                  Bild-Skalierung
                </label>
                <select
                  id="cfg-figma-scale"
                  className="field__select"
                  value={config.figmaScaleMode || 'FILL'}
                  onChange={(e) =>
                    updateNodeConfig(node.id, {
                      figmaScaleMode: e.target.value as 'FILL' | 'FIT',
                    })
                  }
                >
                  <option value="FILL">Ausfüllen (FILL)</option>
                  <option value="FIT">Einpassen (FIT)</option>
                </select>
              </div>
            </div>

            <div className="field">
              <label htmlFor="cfg-figma-name" className="field__label">
                Frame-Name in Figma (optional)
              </label>
              <input
                id="cfg-figma-name"
                type="text"
                className="field__input"
                value={config.figmaFrameName || ''}
                onChange={(e) => updateNodeConfig(node.id, { figmaFrameName: e.target.value })}
                placeholder="z. B. Hero Shot 01"
              />
            </div>

            {config.figmaUrl && config.figmaFileKey && (
              <a
                href={config.figmaUrl}
                target="_blank"
                rel="noreferrer"
                className="btn btn--ghost btn--compact inspector__dl-link"
              >
                In Figma öffnen
              </a>
            )}
          </>
        )}

        {/* LIVE RESULT SECTION */}
        {(nodeRun?.textOutput ||
          nodeRun?.videoUrl ||
          nodeRun?.imageUrl ||
          (nodeRun?.imageUrls && nodeRun.imageUrls.length > 0) ||
          nodeRun?.error) && (
          <div className="inspector__result">
            <div className="inspector__result-head">
              <h3>Letztes Ergebnis</h3>
              {nodeRun.textOutput && (
                <button
                  type="button"
                  className="btn btn--ghost btn--compact"
                  onClick={() => void handleCopyOutput(nodeRun.textOutput!)}
                >
                  {copied ? <CheckIcon size={14} /> : <CopyIcon size={14} />}
                  <span>{copied ? 'Kopiert' : 'Kopieren'}</span>
                </button>
              )}
            </div>

            {nodeRun.error && (
              <div className="studio-node__error" role="alert">
                {nodeRun.error}
              </div>
            )}

            {nodeRun.videoUrl && (
              <div className="inspector__preview-img">
                <video
                  src={nodeRun.videoUrl}
                  controls
                  playsInline
                  style={{ width: '100%', borderRadius: 'var(--radius-md)', display: 'block' }}
                />
                <a
                  href={nodeRun.videoUrl}
                  download
                  className="btn btn--primary btn--compact inspector__dl-link"
                >
                  MP4 herunterladen
                </a>
              </div>
            )}

            {nodeRun.imageUrls && nodeRun.imageUrls.length > 1 ? (
              <div className="result-gallery">
                {nodeRun.imageUrls.map((url, idx) => (
                  <div key={url} className="result-gallery__item">
                    <img src={url} alt={`Ergebnis ${idx + 1}`} loading="lazy" />
                    <a href={url} download className="btn-link">
                      #{idx + 1} laden
                    </a>
                  </div>
                ))}
              </div>
            ) : (
              nodeRun.imageUrl && (
                <div className="inspector__preview-img">
                  <img src={nodeRun.imageUrl} alt={`Generiertes Bild für ${node.data.label}`} />
                  <a
                    href={nodeRun.imageUrl}
                    download
                    className="btn btn--ghost btn--compact inspector__dl-link"
                  >
                    Bild herunterladen
                  </a>
                </div>
              )
            )}

            {nodeRun.textOutput && (
              <pre className="inspector__output-text">{nodeRun.textOutput}</pre>
            )}
          </div>
        )}
      </div>

      <div className="inspector__footer">
        <button
          type="button"
          className="btn btn--danger btn--compact"
          onClick={() => deleteNode(node.id)}
        >
          <TrashIcon size={14} />
          <span>Entfernen</span>
        </button>
      </div>
    </aside>
  );
}
