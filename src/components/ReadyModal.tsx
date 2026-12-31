import { useEffect, useState } from 'react';
import { CheckIcon, CloseIcon, CopyIcon } from './Icons';

interface ReadyModalProps {
  open: boolean;
  onClose: () => void;
  workflowName: string;
  nodeCount: number;
  waveCount: number;
}

const OK_COMMAND = 'OK, führ workflows/active.json aus';

export function ReadyModal({
  open,
  onClose,
  workflowName,
  nodeCount,
  waveCount,
}: ReadyModalProps) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(OK_COMMAND);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback: user can select text manually
    }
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
        aria-labelledby="ready-modal-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-card__head">
          <h2 id="ready-modal-title" className="modal-card__title">
            Bereit zum Ausführen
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

        <p className="modal-card__lead">
          {workflowName} ({nodeCount} Bausteine, {waveCount}{' '}
          {waveCount === 1 ? 'Schritt' : 'Schritte'}) ist gespeichert. Sende mir dein OK im Chat:
        </p>

        <div className="command-box">
          <div className="command-box__row">
            <code className="command-box__code">{OK_COMMAND}</code>
            <button
              type="button"
              className="btn btn--primary btn--compact"
              onClick={() => void handleCopy()}
            >
              {copied ? <CheckIcon size={14} /> : <CopyIcon size={14} />}
              <span>{copied ? 'Kopiert' : 'Kopieren'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
