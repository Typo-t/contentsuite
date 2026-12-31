import { useMemo, useState, type FormEvent } from 'react';
import { useWorkflowStore } from '../store/workflowStore';
import type { LibraryItem } from '../types/workflow';
import { getWorkspaceLink } from '../utils/workspaceLink';
import {
  CheckIcon,
  CloseIcon,
  CopyIcon,
  FolderIcon,
  PlusIcon,
  SearchIcon,
  TagIcon,
  TrashIcon,
} from './Icons';

type SortOption = 'newest' | 'oldest' | 'name-asc';
type DateRangeOption = 'all' | 'today' | '7days' | '30days';

function formatGermanDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat('de-DE', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function LibraryView() {
  const libraryItems = useWorkflowStore((s) => s.libraryItems);
  const workspaces = useWorkflowStore((s) => s.workspaces);
  const activeWorkspaceId = useWorkflowStore((s) => s.activeWorkspaceId);
  const switchWorkspace = useWorkflowStore((s) => s.switchWorkspace);
  const createWorkspace = useWorkflowStore((s) => s.createWorkspace);
  const renameWorkspace = useWorkflowStore((s) => s.renameWorkspace);
  const deleteWorkspace = useWorkflowStore((s) => s.deleteWorkspace);
  const setActiveView = useWorkflowStore((s) => s.setActiveView);
  const updateLibraryItem = useWorkflowStore((s) => s.updateLibraryItem);
  const deleteLibraryItem = useWorkflowStore((s) => s.deleteLibraryItem);
  const showToast = useWorkflowStore((s) => s.showToast);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedWorkspaceFilter, setSelectedWorkspaceFilter] = useState<string>('all');
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [dateRange, setDateRange] = useState<DateRangeOption>('all');
  const [sortBy, setSortBy] = useState<SortOption>('newest');

  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [tagInput, setTagInput] = useState('');
  const [copied, setCopied] = useState(false);

  const [newProjectName, setNewProjectName] = useState('');
  const [editingWsId, setEditingWsId] = useState<string | null>(null);
  const [editingWsName, setEditingWsName] = useState('');

  const selectedItem: LibraryItem | null = useMemo(
    () => (selectedItemId ? libraryItems.find((i) => i.id === selectedItemId) ?? null : null),
    [libraryItems, selectedItemId]
  );

  const allTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of libraryItems) {
      for (const tag of item.tags) {
        counts.set(tag, (counts.get(tag) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [libraryItems]);

  const itemCountByWorkspace = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of libraryItems) {
      map.set(item.workspaceId, (map.get(item.workspaceId) ?? 0) + 1);
    }
    return map;
  }, [libraryItems]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const now = Date.now();

    return libraryItems
      .filter((item) => {
        if (selectedWorkspaceFilter !== 'all' && item.workspaceId !== selectedWorkspaceFilter) {
          return false;
        }
        if (selectedTag && !item.tags.includes(selectedTag)) {
          return false;
        }
        if (dateRange !== 'all') {
          const ts = new Date(item.createdAt).getTime();
          const diffDays = (now - ts) / (1000 * 60 * 60 * 24);
          if (dateRange === 'today' && diffDays > 1) return false;
          if (dateRange === '7days' && diffDays > 7) return false;
          if (dateRange === '30days' && diffDays > 30) return false;
        }
        if (q) {
          const dateStr = formatGermanDate(item.createdAt).toLowerCase();
          const haystack = [
            item.title,
            item.workflowName,
            item.workspaceName,
            item.textOutput || '',
            dateStr,
            ...item.tags,
          ]
            .join(' ')
            .toLowerCase();
          if (!haystack.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'name-asc') return a.title.localeCompare(b.title, 'de');
        const diff = new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
        return sortBy === 'newest' ? diff : -diff;
      });
  }, [dateRange, libraryItems, searchQuery, selectedTag, selectedWorkspaceFilter, sortBy]);

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    selectedWorkspaceFilter !== 'all' ||
    selectedTag !== null ||
    dateRange !== 'all';

  const resetFilters = () => {
    setSearchQuery('');
    setSelectedWorkspaceFilter('all');
    setSelectedTag(null);
    setDateRange('all');
  };

  const handleAddTag = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedItem || !tagInput.trim()) return;
    const cleanTag = tagInput.trim().toLowerCase();
    if (!selectedItem.tags.includes(cleanTag)) {
      await updateLibraryItem(selectedItem.id, {
        tags: [...selectedItem.tags, cleanTag],
      });
    }
    setTagInput('');
  };

  const handleRemoveTag = async (item: LibraryItem, tag: string) => {
    await updateLibraryItem(item.id, {
      tags: item.tags.filter((t) => t !== tag),
    });
  };

  const handleCreateProject = async (e: FormEvent) => {
    e.preventDefault();
    if (!newProjectName.trim()) return;
    await createWorkspace(newProjectName);
    setNewProjectName('');
  };

  const handleSaveRename = async (wsId: string) => {
    if (editingWsName.trim()) {
      await renameWorkspace(wsId, editingWsName);
    }
    setEditingWsId(null);
  };

  const handleCopyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      showToast('error', 'Kopieren nicht möglich.');
    }
  };

  return (
    <div className="library-shell">
      {/* Left Sidebar: Projects / Workspaces */}
      <aside className="library-sidebar" aria-label="Projekte">
        <div className="library-sidebar__section">
          <h2 className="palette__heading">Projekte</h2>
          <div className="project-list">
            <button
              type="button"
              className={`project-row ${selectedWorkspaceFilter === 'all' ? 'is-active' : ''}`}
              onClick={() => setSelectedWorkspaceFilter('all')}
            >
              <span className="project-row__left">
                <FolderIcon size={15} />
                <span>Alle Projekte</span>
              </span>
              <span className="project-row__count">{libraryItems.length}</span>
            </button>

            {workspaces.map((ws) => {
              const count = itemCountByWorkspace.get(ws.id) ?? 0;
              const isFiltered = selectedWorkspaceFilter === ws.id;
              const isEditing = editingWsId === ws.id;

              return (
                <div key={ws.id} className={`project-item ${isFiltered ? 'is-active' : ''}`}>
                  {isEditing ? (
                    <form
                      className="project-item__edit"
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleSaveRename(ws.id);
                      }}
                    >
                      <input
                        type="text"
                        className="field__input project-item__input"
                        value={editingWsName}
                        onChange={(e) => setEditingWsName(e.target.value)}
                        autoFocus
                        onBlur={() => void handleSaveRename(ws.id)}
                      />
                    </form>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="project-row"
                        onClick={() => setSelectedWorkspaceFilter(ws.id)}
                        onDoubleClick={() => {
                          setEditingWsId(ws.id);
                          setEditingWsName(ws.name);
                        }}
                        title="Klicken zum Filtern · Doppelklick zum Umbenennen"
                      >
                        <span className="project-row__left">
                          <FolderIcon size={15} />
                          <span className="project-row__name">{ws.name}</span>
                        </span>
                        <span className="project-row__count">{count}</span>
                      </button>

                      <div className="project-item__actions">
                        <button
                          type="button"
                          className="btn-link"
                          onClick={async () => {
                            if (ws.id !== activeWorkspaceId) {
                              await switchWorkspace(ws.id);
                            }
                            setActiveView('studio');
                          }}
                        >
                          Öffnen
                        </button>
                        <button
                          type="button"
                          className="btn-link"
                          onClick={async () => {
                            try {
                              await navigator.clipboard.writeText(getWorkspaceLink(ws.id));
                              showToast('success', `Link für „${ws.name}“ kopiert.`);
                            } catch {
                              showToast('error', 'Link konnte nicht kopiert werden.');
                            }
                          }}
                        >
                          Link kopieren
                        </button>
                        {workspaces.length > 1 && (
                          <button
                            type="button"
                            className="btn-link btn-link--muted"
                            onClick={() => void deleteWorkspace(ws.id)}
                          >
                            Löschen
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>

          <form className="project-create" onSubmit={(e) => void handleCreateProject(e)}>
            <label htmlFor="library-new-project" className="sr-only">
              Neues Projekt erstellen
            </label>
            <input
              id="library-new-project"
              type="text"
              className="field__input project-create__input"
              value={newProjectName}
              onChange={(e) => setNewProjectName(e.target.value)}
              placeholder="Neues Projekt…"
            />
            <button
              type="submit"
              className="btn btn--ghost btn--compact"
              disabled={!newProjectName.trim()}
              aria-label="Projekt anlegen"
            >
              <PlusIcon size={15} />
            </button>
          </form>
        </div>

        {allTags.length > 0 && (
          <div className="library-sidebar__section">
            <div className="palette__section-head">
              <h2 className="palette__heading">Tags</h2>
              {selectedTag && (
                <button
                  type="button"
                  className="btn-link"
                  onClick={() => setSelectedTag(null)}
                >
                  Alle
                </button>
              )}
            </div>
            <div className="tag-cloud">
              {allTags.map(([tag, count]) => (
                <button
                  key={tag}
                  type="button"
                  className={`tag-chip ${selectedTag === tag ? 'is-active' : ''}`}
                  onClick={() => setSelectedTag(selectedTag === tag ? null : tag)}
                >
                  <span>#{tag}</span>
                  <span className="tag-chip__count">{count}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </aside>

      {/* Main Library Content */}
      <main className="library-main" aria-label="Ergebnis-Bibliothek">
        <div className="library-toolbar">
          <div className="search-field">
            <span className="search-field__icon" aria-hidden="true">
              <SearchIcon size={16} />
            </span>
            <label htmlFor="library-search" className="sr-only">
              Suche nach Name, Datum oder Tag
            </label>
            <input
              id="library-search"
              type="search"
              className="search-field__input"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Suche nach Name, Datum (z. B. 31.12.), Text oder Tag…"
            />
          </div>

          <div className="library-toolbar__filters">
            <label htmlFor="date-filter" className="sr-only">
              Zeitraum
            </label>
            <select
              id="date-filter"
              className="field__select library-select"
              value={dateRange}
              onChange={(e) => setDateRange(e.target.value as DateRangeOption)}
            >
              <option value="all">Alle Daten</option>
              <option value="today">Heute</option>
              <option value="7days">Letzte 7 Tage</option>
              <option value="30days">Letzte 30 Tage</option>
            </select>

            <label htmlFor="sort-filter" className="sr-only">
              Sortierung
            </label>
            <select
              id="sort-filter"
              className="field__select library-select"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
            >
              <option value="newest">Neueste zuerst</option>
              <option value="oldest">Älteste zuerst</option>
              <option value="name-asc">Name A–Z</option>
            </select>
          </div>
        </div>

        {/* Empty / No Results / Grid */}
        {libraryItems.length === 0 ? (
          <div className="library-empty">
            <h1 className="library-empty__title">Noch keine Ergebnisse gespeichert</h1>
            <p className="library-empty__desc">
              Sobald du im Studio einen Workflow freigibst und ausführen lässt, erscheinen alle
              Bilder und Texte automatisch hier.
            </p>
            <button
              type="button"
              className="btn btn--primary"
              onClick={() => setActiveView('studio')}
            >
              Zum Studio
            </button>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="library-empty">
            <h1 className="library-empty__title">Keine Treffer</h1>
            <p className="library-empty__desc">
              Für deine aktuelle Suche oder Filterkombination gibt es keine Ergebnisse.
            </p>
            {hasActiveFilters && (
              <button type="button" className="btn btn--ghost" onClick={resetFilters}>
                Filter zurücksetzen
              </button>
            )}
          </div>
        ) : (
          <div className="library-grid">
            {filteredItems.map((item) => (
              <article
                key={item.id}
                className="library-card"
                onClick={() => setSelectedItemId(item.id)}
              >
                {item.videoUrl ? (
                  <div className="library-card__media">
                    <video
                      src={item.videoUrl}
                      muted
                      playsInline
                      preload="metadata"
                      style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                    />
                  </div>
                ) : item.imageUrl ? (
                  <div className="library-card__media">
                    <img src={item.imageUrl} alt={item.title} loading="lazy" />
                  </div>
                ) : (
                  <div className="library-card__text-thumb">
                    <p>{item.textOutput || 'Kein Textinhalt'}</p>
                  </div>
                )}

                <div className="library-card__body">
                  <h3 className="library-card__title">{item.title}</h3>
                  <div className="library-card__meta">
                    <span>{item.workspaceName}</span>
                    <span>·</span>
                    <time dateTime={item.createdAt}>{formatGermanDate(item.createdAt)}</time>
                  </div>

                  {item.tags.length > 0 && (
                    <div className="library-card__tags">
                      {item.tags.slice(0, 4).map((tag) => (
                        <span key={tag} className="tag-pill">
                          #{tag}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </main>

      {/* Item Detail Modal */}
      {selectedItem && (
        <div
          className="modal-backdrop t-modal-backdrop"
          data-state="open"
          onClick={() => setSelectedItemId(null)}
        >
          <div
            className="modal-card modal-card--wide t-modal"
            data-state="open"
            role="dialog"
            aria-modal="true"
            aria-labelledby="library-detail-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-card__head">
              <div className="library-detail__title-wrap">
                <label htmlFor="detail-title-input" className="sr-only">
                  Name bearbeiten
                </label>
                <input
                  id="detail-title-input"
                  type="text"
                  className="topbar__title-input library-detail__title-input"
                  value={selectedItem.title}
                  onChange={(e) =>
                    void updateLibraryItem(selectedItem.id, { title: e.target.value })
                  }
                />
                <span className="library-detail__date">
                  Erstellt am {formatGermanDate(selectedItem.createdAt)} · {selectedItem.workflowName}
                </span>
              </div>
              <button
                type="button"
                className="btn btn--icon"
                onClick={() => setSelectedItemId(null)}
                aria-label="Schließen"
              >
                <CloseIcon size={17} />
              </button>
            </div>

            <div className="library-detail__content">
              {selectedItem.videoUrl ? (
                <div className="library-detail__image">
                  <video
                    src={selectedItem.videoUrl}
                    controls
                    playsInline
                    style={{ width: '100%', display: 'block' }}
                  />
                </div>
              ) : (
                selectedItem.imageUrl && (
                  <div className="library-detail__image">
                    <img src={selectedItem.imageUrl} alt={selectedItem.title} />
                  </div>
                )
              )}

              <div className="library-detail__meta-col">
                <div className="field">
                  <label htmlFor="detail-ws-select" className="field__label">
                    Projekt / Workspace
                  </label>
                  <select
                    id="detail-ws-select"
                    className="field__select"
                    value={selectedItem.workspaceId}
                    onChange={(e) =>
                      void updateLibraryItem(selectedItem.id, { workspaceId: e.target.value })
                    }
                  >
                    {workspaces.map((ws) => (
                      <option key={ws.id} value={ws.id}>
                        {ws.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field">
                  <label htmlFor="detail-tag-input" className="field__label">
                    Tags
                  </label>
                  <div className="tag-editor">
                    {selectedItem.tags.map((tag) => (
                      <span key={tag} className="tag-pill tag-pill--removable">
                        <TagIcon size={11} />
                        <span>{tag}</span>
                        <button
                          type="button"
                          className="tag-pill__remove"
                          onClick={() => void handleRemoveTag(selectedItem, tag)}
                          aria-label={`Tag ${tag} entfernen`}
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                  <form className="tag-add-form" onSubmit={(e) => void handleAddTag(e)}>
                    <input
                      id="detail-tag-input"
                      type="text"
                      className="field__input"
                      value={tagInput}
                      onChange={(e) => setTagInput(e.target.value)}
                      placeholder="Tag hinzufügen + Enter…"
                    />
                    <button
                      type="submit"
                      className="btn btn--ghost btn--compact"
                      disabled={!tagInput.trim()}
                    >
                      Hinzufügen
                    </button>
                  </form>
                </div>

                {selectedItem.textOutput && (
                  <div className="field">
                    <div className="inspector__result-head">
                      <span className="field__label">Text-Ergebnis</span>
                      <button
                        type="button"
                        className="btn btn--ghost btn--compact"
                        onClick={() => void handleCopyText(selectedItem.textOutput!)}
                      >
                        {copied ? <CheckIcon size={14} /> : <CopyIcon size={14} />}
                        <span>{copied ? 'Kopiert' : 'Kopieren'}</span>
                      </button>
                    </div>
                    <pre className="inspector__output-text">{selectedItem.textOutput}</pre>
                  </div>
                )}
              </div>
            </div>

            <div className="library-detail__footer">
              <button
                type="button"
                className="btn btn--danger btn--compact"
                onClick={async () => {
                  await deleteLibraryItem(selectedItem.id);
                  setSelectedItemId(null);
                }}
              >
                <TrashIcon size={14} />
                <span>Löschen</span>
              </button>

              {selectedItem.videoUrl ? (
                <a
                  href={selectedItem.videoUrl}
                  download
                  className="btn btn--primary btn--compact library-detail__dl"
                >
                  MP4 herunterladen
                </a>
              ) : (
                selectedItem.imageUrl && (
                  <a
                    href={selectedItem.imageUrl}
                    download
                    className="btn btn--primary btn--compact library-detail__dl"
                  >
                    Bild herunterladen
                  </a>
                )
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
