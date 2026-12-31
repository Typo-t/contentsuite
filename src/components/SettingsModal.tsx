import { useEffect, useState } from 'react';
import { useWorkflowStore } from '../store/workflowStore';
import { CloseIcon } from './Icons';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
}

const IMAGE_MODEL_PRESETS = [
  {
    id: 'gemini-2.5-flash-image',
    label: 'Gemini 2.5 Flash Image (Schnell & günstig · ~4 Cent)',
  },
  {
    id: 'gemini-3-pro-image-preview',
    label: 'Gemini 3 Pro Image (Höchste Gesichts- & Detailtreue)',
  },
  {
    id: 'gemini-3.1-flash-image-preview',
    label: 'Gemini 3.1 Flash Image (Preview)',
  },
];

const TEXT_MODEL_PRESETS = [
  {
    id: 'gemini-2.5-flash',
    label: 'Gemini 2.5 Flash (Standard · schnell & günstig)',
  },
  {
    id: 'gemini-2.5-pro',
    label: 'Gemini 2.5 Pro (Stärkste Vision-Analyse & Reviews)',
  },
  {
    id: 'gemini-3-flash-preview',
    label: 'Gemini 3 Flash (Preview)',
  },
];

export function SettingsModal({ open, onClose }: SettingsModalProps) {
  const executionMode = useWorkflowStore((s) => s.executionMode);
  const geminiApiKey = useWorkflowStore((s) => s.geminiApiKey);
  const geminiTextModel = useWorkflowStore((s) => s.geminiTextModel);
  const geminiImageModel = useWorkflowStore((s) => s.geminiImageModel);
  const setExecutionMode = useWorkflowStore((s) => s.setExecutionMode);
  const setGeminiConfig = useWorkflowStore((s) => s.setGeminiConfig);
  const clearGeminiApiKey = useWorkflowStore((s) => s.clearGeminiApiKey);

  const [keyDraft, setKeyDraft] = useState(geminiApiKey);
  const [textModelDraft, setTextModelDraft] = useState(geminiTextModel);
  const [imageModelDraft, setImageModelDraft] = useState(geminiImageModel);
  const [customImageMode, setCustomImageMode] = useState(false);
  const [customTextMode, setCustomTextMode] = useState(false);
  const [liveModels, setLiveModels] = useState<string[]>([]);
  const [loadingModels, setLoadingModels] = useState(false);
  const [modelsNote, setModelsNote] = useState('');

  useEffect(() => {
    if (!open) return;
    setKeyDraft(geminiApiKey);
    setTextModelDraft(geminiTextModel);
    setImageModelDraft(geminiImageModel);
    setCustomImageMode(!IMAGE_MODEL_PRESETS.some((m) => m.id === geminiImageModel));
    setCustomTextMode(!TEXT_MODEL_PRESETS.some((m) => m.id === geminiTextModel));
    setModelsNote('');

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [geminiApiKey, geminiImageModel, geminiTextModel, open, onClose]);

  const handleFetchModels = async () => {
    const key = keyDraft.trim();
    if (!key) {
      setModelsNote('Bitte zuerst einen Gemini API Key eingeben.');
      return;
    }
    setLoadingModels(true);
    setModelsNote('');
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(key)}`
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as {
        models?: Array<{ name?: string; supportedGenerationMethods?: string[] }>;
      };
      const names = (json.models || [])
        .filter((m) => m.supportedGenerationMethods?.includes('generateContent'))
        .map((m) => (m.name || '').replace(/^models\//, ''))
        .filter((n) => n.startsWith('gemini-'));
      setLiveModels(names);
      setModelsNote(`${names.length} verfügbare Modelle für deinen Key geladen.`);
    } catch (err) {
      setModelsNote(
        `Modelle konnten nicht geladen werden (${err instanceof Error ? err.message : 'Fehler'}).`
      );
    } finally {
      setLoadingModels(false);
    }
  };

  const handleSave = () => {
    const cleanedKey = keyDraft.trim();
    setGeminiConfig({
      apiKey: cleanedKey,
      textModel: textModelDraft.trim() || 'gemini-2.5-flash',
      imageModel: imageModelDraft.trim() || 'gemini-2.5-flash-image',
    });
    if (cleanedKey && executionMode === 'antigravity') {
      setExecutionMode('gemini-api');
    }
    onClose();
  };

  const liveImageModels = liveModels.filter((m) => m.includes('image'));
  const liveTextModels = liveModels.filter((m) => !m.includes('image'));

  return (
    <div
      className="modal-backdrop t-modal-backdrop"
      data-state={open ? 'open' : 'closed'}
      onClick={onClose}
      aria-hidden={!open}
    >
      <div
        className="modal-card t-modal"
        data-state={open ? 'open' : 'closed'}
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-modal-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-card__head">
          <h2 id="settings-modal-title" className="modal-card__title">
            Ausführung & API-Key
          </h2>
          <button
            type="button"
            className="btn btn--icon"
            onClick={onClose}
            aria-label="Schließen"
          >
            <CloseIcon size={17} />
          </button>
        </div>

        <div className="field">
          <span className="field__label">Ausführungs-Modus</span>
          <div className="view-switch">
            <button
              type="button"
              className={`view-switch__btn ${executionMode === 'antigravity' ? 'is-active' : ''}`}
              onClick={() => setExecutionMode('antigravity')}
            >
              Antigravity (Kontingent)
            </button>
            <button
              type="button"
              className={`view-switch__btn ${executionMode === 'gemini-api' ? 'is-active' : ''}`}
              onClick={() => setExecutionMode('gemini-api')}
            >
              Gemini API (direkt)
            </button>
          </div>
        </div>

        <div className="field">
          <div className="slider-head">
            <label htmlFor="cfg-gemini-key" className="field__label">
              Gemini API Key (nur im Browser)
            </label>
            <button
              type="button"
              className="btn-link"
              onClick={() => void handleFetchModels()}
              disabled={loadingModels || !keyDraft.trim()}
            >
              {loadingModels ? 'Lädt…' : 'Key-Modelle laden'}
            </button>
          </div>
          <input
            id="cfg-gemini-key"
            type="password"
            className="field__input"
            value={keyDraft}
            onChange={(e) => setKeyDraft(e.target.value)}
            placeholder="AIza…"
            autoComplete="off"
          />
          <span className="field__hint">
            {modelsNote ||
              'Liegt ausschließlich im lokalen Browser-Speicher (localStorage), nie als Datei im Projekt.'}
          </span>
        </div>

        <div className="field">
          <label htmlFor="cfg-gemini-img-select" className="field__label">
            Bild-Modell
          </label>
          <select
            id="cfg-gemini-img-select"
            className="field__select"
            value={customImageMode ? '__custom__' : imageModelDraft}
            onChange={(e) => {
              if (e.target.value === '__custom__') {
                setCustomImageMode(true);
              } else {
                setCustomImageMode(false);
                setImageModelDraft(e.target.value);
              }
            }}
          >
            {IMAGE_MODEL_PRESETS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
            {liveImageModels
              .filter((id) => !IMAGE_MODEL_PRESETS.some((p) => p.id === id))
              .map((id) => (
                <option key={id} value={id}>
                  {id} (aus deinem Key)
                </option>
              ))}
            <option value="__custom__">Eigenes Modell (ID eingeben)…</option>
          </select>
          {customImageMode && (
            <input
              type="text"
              className="field__input"
              value={imageModelDraft}
              onChange={(e) => setImageModelDraft(e.target.value)}
              placeholder="z. B. gemini-3-pro-image-preview"
            />
          )}
        </div>

        <div className="field">
          <label htmlFor="cfg-gemini-txt-select" className="field__label">
            Text- / Vision-Review-Modell
          </label>
          <select
            id="cfg-gemini-txt-select"
            className="field__select"
            value={customTextMode ? '__custom__' : textModelDraft}
            onChange={(e) => {
              if (e.target.value === '__custom__') {
                setCustomTextMode(true);
              } else {
                setCustomTextMode(false);
                setTextModelDraft(e.target.value);
              }
            }}
          >
            {TEXT_MODEL_PRESETS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
            {liveTextModels
              .filter((id) => !TEXT_MODEL_PRESETS.some((p) => p.id === id))
              .slice(0, 12)
              .map((id) => (
                <option key={id} value={id}>
                  {id} (aus deinem Key)
                </option>
              ))}
            <option value="__custom__">Eigenes Modell (ID eingeben)…</option>
          </select>
          {customTextMode && (
            <input
              type="text"
              className="field__input"
              value={textModelDraft}
              onChange={(e) => setTextModelDraft(e.target.value)}
              placeholder="z. B. gemini-2.5-pro"
            />
          )}
        </div>

        <div className="library-detail__footer">
          {geminiApiKey ? (
            <button
              type="button"
              className="btn btn--danger btn--compact"
              onClick={() => {
                clearGeminiApiKey();
                setKeyDraft('');
              }}
            >
              Key entfernen
            </button>
          ) : (
            <span />
          )}

          <button type="button" className="btn btn--primary btn--compact" onClick={handleSave}>
            Speichern
          </button>
        </div>
      </div>
    </div>
  );
}
