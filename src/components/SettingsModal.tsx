import { useEffect, useState } from 'react';
import { useWorkflowStore } from '../store/workflowStore';
import { CloseIcon } from './Icons';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
}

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

  useEffect(() => {
    if (!open) return;
    setKeyDraft(geminiApiKey);
    setTextModelDraft(geminiTextModel);
    setImageModelDraft(geminiImageModel);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [geminiApiKey, geminiImageModel, geminiTextModel, open, onClose]);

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
          <label htmlFor="cfg-gemini-key" className="field__label">
            Gemini API Key (nur im Browser gespeichert)
          </label>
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
            Liegt ausschließlich im lokalen Browser-Speicher (localStorage), nie als Datei im Projekt.
          </span>
        </div>

        <div className="field-row">
          <div className="field">
            <label htmlFor="cfg-gemini-img-model" className="field__label">
              Bild-Modell
            </label>
            <input
              id="cfg-gemini-img-model"
              type="text"
              className="field__input"
              value={imageModelDraft}
              onChange={(e) => setImageModelDraft(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="cfg-gemini-txt-model" className="field__label">
              Text- / Review-Modell
            </label>
            <input
              id="cfg-gemini-txt-model"
              type="text"
              className="field__input"
              value={textModelDraft}
              onChange={(e) => setTextModelDraft(e.target.value)}
            />
          </div>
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
