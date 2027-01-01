import { useEffect, useState, type FormEvent } from 'react';
import { useWorkflowStore } from '../store/workflowStore';
import { getWorkspaceLink } from '../utils/workspaceLink';
import {
  BrandMarkIcon,
  CheckIcon,
  FolderIcon,
  InstallAppIcon,
  KeyIcon,
  LinkIcon,
  PlayApproveIcon,
  PlusIcon,
  RedoIcon,
  ResetIcon,
  SunMoonIcon,
  UndoIcon,
} from './Icons';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface TopBarProps {
  onApprove: () => void;
  onOpenSettings: () => void;
  isSaving: boolean;
}

export function TopBar({ onApprove, onOpenSettings, isSaving }: TopBarProps) {
  const activeView = useWorkflowStore((s) => s.activeView);
  const setActiveView = useWorkflowStore((s) => s.setActiveView);
  const executionMode = useWorkflowStore((s) => s.executionMode);
  const geminiApiKey = useWorkflowStore((s) => s.geminiApiKey);
  const workspaces = useWorkflowStore((s) => s.workspaces);
  const activeWorkspaceId = useWorkflowStore((s) => s.activeWorkspaceId);
  const switchWorkspace = useWorkflowStore((s) => s.switchWorkspace);
  const createWorkspace = useWorkflowStore((s) => s.createWorkspace);
  const libraryCount = useWorkflowStore((s) => s.libraryItems.length);

  const workflowName = useWorkflowStore((s) => s.workflowName);
  const setWorkflowName = useWorkflowStore((s) => s.setWorkflowName);
  const pastLen = useWorkflowStore((s) => s.past.length);
  const futureLen = useWorkflowStore((s) => s.future.length);
  const undo = useWorkflowStore((s) => s.undo);
  const redo = useWorkflowStore((s) => s.redo);
  const theme = useWorkflowStore((s) => s.theme);
  const toggleTheme = useWorkflowStore((s) => s.toggleTheme);
  const sseConnected = useWorkflowStore((s) => s.sseConnected);
  const runStatus = useWorkflowStore((s) => s.runState.status);
  const resetRunState = useWorkflowStore((s) => s.resetRunState);

  const [creatingWs, setCreatingWs] = useState(false);
  const [newWsName, setNewWsName] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const showToast = useWorkflowStore((s) => s.showToast);

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstallPrompt(null);
      showToast('success', 'Content Suite Studio wurde als App installiert.');
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, [showToast]);

  const handleInstallPwa = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      setInstallPrompt(null);
    }
  };

  const handleCopyProjectLink = async () => {
    const link = getWorkspaceLink(activeWorkspaceId);
    try {
      await navigator.clipboard.writeText(link);
      setCopiedLink(true);
      showToast('success', 'Projekt-Link kopiert — einfach im Antigravity-Chat einfügen.');
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      showToast('error', 'Link konnte nicht kopiert werden.');
    }
  };

  const handleCreateWorkspace = async (e: FormEvent) => {
    e.preventDefault();
    if (!newWsName.trim()) {
      setCreatingWs(false);
      return;
    }
    await createWorkspace(newWsName);
    setNewWsName('');
    setCreatingWs(false);
  };

  return (
    <header className="topbar">
      <div className="topbar__brand">
        <span className="topbar__logo" aria-hidden="true">
          <BrandMarkIcon size={18} />
        </span>

        {creatingWs ? (
          <form className="ws-create-inline" onSubmit={(e) => void handleCreateWorkspace(e)}>
            <label htmlFor="new-ws-name" className="sr-only">
              Neuer Projektname
            </label>
            <input
              id="new-ws-name"
              type="text"
              className="ws-create-inline__input"
              value={newWsName}
              onChange={(e) => setNewWsName(e.target.value)}
              placeholder="Projektname…"
              autoFocus
              onBlur={() => {
                if (!newWsName.trim()) setCreatingWs(false);
              }}
            />
            <button type="submit" className="btn btn--primary btn--compact">
              Anlegen
            </button>
          </form>
        ) : (
          <div className="ws-switcher">
            <span className="ws-switcher__icon" aria-hidden="true">
              <FolderIcon size={15} />
            </span>
            <label htmlFor="workspace-select" className="sr-only">
              Aktives Projekt
            </label>
            <select
              id="workspace-select"
              className="ws-switcher__select"
              value={activeWorkspaceId}
              onChange={(e) => void switchWorkspace(e.target.value)}
            >
              {workspaces.length === 0 ? (
                <option value="default-studio">Hauptprojekt</option>
              ) : (
                workspaces.map((ws) => (
                  <option key={ws.id} value={ws.id}>
                    {ws.name}
                  </option>
                ))
              )}
            </select>
            <button
              type="button"
              className="ws-switcher__add"
              onClick={() => void handleCopyProjectLink()}
              title="Projekt-Link für Antigravity kopieren"
              aria-label="Projekt-Link kopieren"
            >
              {copiedLink ? <CheckIcon size={14} /> : <LinkIcon size={14} />}
            </button>
            <button
              type="button"
              className="ws-switcher__add"
              onClick={() => setCreatingWs(true)}
              title="Neues Projekt / Workspace anlegen"
              aria-label="Neues Projekt anlegen"
            >
              <PlusIcon size={14} />
            </button>
          </div>
        )}

        {activeView === 'studio' && (
          <>
            <span className="topbar__sep" aria-hidden="true">
              /
            </span>
            <label htmlFor="workflow-name-input" className="sr-only">
              Workflow-Name
            </label>
            <input
              id="workflow-name-input"
              type="text"
              className="topbar__title-input"
              value={workflowName}
              onChange={(e) => setWorkflowName(e.target.value)}
              placeholder="Workflow benennen…"
              aria-label="Workflow-Name"
            />
          </>
        )}

        {!sseConnected &&
          typeof window !== 'undefined' &&
          (window.location.hostname === 'localhost' ||
            window.location.hostname === '127.0.0.1' ||
            window.location.hostname === '::1') && (
            <span className="bridge-pill is-offline" title="Lokaler Server nicht verbunden">
              <span className="bridge-pill__dot" aria-hidden="true" />
              <span>Offline</span>
            </span>
          )}
      </div>

      <nav className="view-switch" aria-label="Ansicht wechseln">
        <button
          type="button"
          className={`view-switch__btn ${activeView === 'studio' ? 'is-active' : ''}`}
          aria-pressed={activeView === 'studio'}
          onClick={() => setActiveView('studio')}
        >
          Studio
        </button>
        <button
          type="button"
          className={`view-switch__btn ${activeView === 'library' ? 'is-active' : ''}`}
          aria-pressed={activeView === 'library'}
          onClick={() => setActiveView('library')}
        >
          <span>Library</span>
          {libraryCount > 0 && <span className="view-switch__count">{libraryCount}</span>}
        </button>
      </nav>

      <div className="topbar__actions">
        {activeView === 'studio' && runStatus !== 'IDLE' && (
          <button
            type="button"
            className="btn btn--ghost btn--compact"
            onClick={() => void resetRunState()}
            title="Status zurücksetzen"
          >
            <ResetIcon size={15} />
            <span>Zurücksetzen</span>
          </button>
        )}

        {activeView === 'studio' && (
          <div className="topbar__history" role="group" aria-label="Verlauf">
            <button
              type="button"
              className="btn btn--icon"
              onClick={undo}
              disabled={pastLen === 0}
              title="Rückgängig (Strg+Z)"
              aria-label="Rückgängig"
            >
              <UndoIcon size={17} />
            </button>
            <button
              type="button"
              className="btn btn--icon"
              onClick={redo}
              disabled={futureLen === 0}
              title="Wiederherstellen (Strg+Umschalt+Z)"
              aria-label="Wiederherstellen"
            >
              <RedoIcon size={17} />
            </button>
          </div>
        )}

        {installPrompt && (
          <button
            type="button"
            className="btn btn--ghost btn--compact"
            onClick={() => void handleInstallPwa()}
            title="Als eigenständige App installieren (PWA)"
          >
            <InstallAppIcon size={15} />
            <span>App installieren</span>
          </button>
        )}

        <button
          type="button"
          className={`btn btn--icon ${executionMode === 'gemini-api' && geminiApiKey ? 'is-api-active' : ''}`}
          onClick={onOpenSettings}
          title={
            executionMode === 'gemini-api'
              ? 'Modus: Gemini API direkt (klicken zum Ändern)'
              : 'Ausführung & Gemini API Key einstellen'
          }
          aria-label="API-Einstellungen öffnen"
        >
          <KeyIcon size={17} />
        </button>

        <button
          type="button"
          className="btn btn--icon"
          onClick={toggleTheme}
          title={theme === 'dark' ? 'Heller Modus' : 'Dunkler Modus'}
          aria-label="Farbschema wechseln"
        >
          <SunMoonIcon theme={theme} size={17} />
        </button>

        {activeView === 'studio' && (
          <button
            type="button"
            className="btn btn--primary"
            onClick={onApprove}
            disabled={isSaving}
          >
            <PlayApproveIcon size={15} />
            <span>
              {isSaving
                ? 'Startet…'
                : executionMode === 'gemini-api'
                  ? 'Direkt starten'
                  : 'Freigeben'}
            </span>
          </button>
        )}
      </div>
    </header>
  );
}
