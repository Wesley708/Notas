import { useCallback, useEffect, useRef, useState } from 'react';
import { AppearanceSettings, NoteFolder } from '../types/note';
import {
  CloseIcon,
  FolderIcon,
  HashIcon,
  PencilIcon,
  PlusIcon,
  SettingsIcon,
} from './Icons';
import { PWAInstallButton } from './PWAInstallButton';

export type ActiveTabId = 'principal' | string;

interface DesktopSidebarProps {
  tabs: NoteFolder[];
  activeTabId: ActiveTabId;
  principalName: string;
  principalCount: number;
  tabCounts: Record<string, number>;
  availableTags: string[];
  activeTag: string | null;
  isDraggingNote: boolean;
  appearance: AppearanceSettings;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onSelectTab: (tabId: ActiveTabId) => void;
  onCreateTab: () => NoteFolder;
  onRenamePrincipal: (name: string) => void;
  onRenameTab: (id: string, name: string) => void;
  onDeleteTab: (id: string) => void;
  onDropNoteOnTab: (noteId: string, folderId: string | undefined) => void;
  onSelectTag: (tag: string) => void;
  onClearTag: () => void;
  onOpenSettings: () => void;
}

function useIsDesktopViewport(): boolean {
  const [isDesktop, setIsDesktop] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return true;
    }
    return window.matchMedia('(min-width: 768px)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return undefined;
    }
    const mq = window.matchMedia('(min-width: 768px)');
    const handleChange = (event: MediaQueryListEvent) => {
      setIsDesktop(event.matches);
    };
    setIsDesktop(mq.matches);
    mq.addEventListener('change', handleChange);
    return () => mq.removeEventListener('change', handleChange);
  }, []);

  return isDesktop;
}

export function DesktopSidebar({
  tabs,
  activeTabId,
  principalName,
  principalCount,
  tabCounts,
  availableTags,
  activeTag,
  isDraggingNote,
  appearance,
  mobileOpen,
  onCloseMobile,
  onSelectTab,
  onCreateTab,
  onRenamePrincipal,
  onRenameTab,
  onDeleteTab,
  onDropNoteOnTab,
  onSelectTag,
  onClearTag,
  onOpenSettings,
}: DesktopSidebarProps) {
  const isDesktop = useIsDesktopViewport();
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [confirmCloseTab, setConfirmCloseTab] = useState<{
    id: string;
    name: string;
    count: number;
  } | null>(null);
  const [dragHoverTarget, setDragHoverTarget] = useState<ActiveTabId | null>(
    null,
  );

  const renameInputRef = useRef<HTMLInputElement>(null);
  const renameHandledRef = useRef(false);

  useEffect(() => {
    if (!renamingId) {
      return undefined;
    }
    renameHandledRef.current = false;
    const rafId = window.requestAnimationFrame(() => {
      const input = renameInputRef.current;
      if (input) {
        input.focus();
        input.select();
      }
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [renamingId, isDesktop, mobileOpen]);

  useEffect(() => {
    if (!isDraggingNote) {
      setDragHoverTarget(null);
    }
  }, [isDraggingNote]);

  useEffect(() => {
    setConfirmCloseTab(null);
  }, [activeTabId]);

  // Se o usuário fechar o drawer mobile durante uma edição, confirma o nome antes de desmontar
  useEffect(() => {
    if (!isDesktop && !mobileOpen && renamingId) {
      setRenamingId(null);
      setRenameDraft('');
    }
  }, [isDesktop, mobileOpen, renamingId]);

  const commitRename = useCallback(
    (targetId: string, rawDraft: string) => {
      const trimmed = rawDraft.trim();
      if (targetId === 'principal') {
        if (trimmed && trimmed !== principalName) {
          onRenamePrincipal(trimmed);
        }
      } else {
        const targetTab = tabs.find((t) => t.id === targetId);
        if (trimmed && targetTab && trimmed !== targetTab.name) {
          onRenameTab(targetId, trimmed);
        }
      }
    },
    [onRenamePrincipal, onRenameTab, principalName, tabs],
  );

  const handleSubmitRename = useCallback(() => {
    if (!renamingId || renameHandledRef.current) {
      return;
    }
    renameHandledRef.current = true;
    commitRename(renamingId, renameDraft);
    setRenamingId(null);
    setRenameDraft('');
  }, [commitRename, renameDraft, renamingId]);

  const handleCancelRename = useCallback(() => {
    renameHandledRef.current = true;
    setRenamingId(null);
    setRenameDraft('');
  }, []);

  const handleCreateTabClick = () => {
    // Se já estiver renomeando outra guia, salva o nome atual antes de criar a nova
    if (renamingId && !renameHandledRef.current) {
      renameHandledRef.current = true;
      commitRename(renamingId, renameDraft);
    }
    const created = onCreateTab();
    renameHandledRef.current = false;
    setRenamingId(created.id);
    setRenameDraft(created.name);
  };

  const handleStartRename = (targetId: string, currentName: string) => {
    if (renamingId && renamingId !== targetId && !renameHandledRef.current) {
      renameHandledRef.current = true;
      commitRename(renamingId, renameDraft);
    }
    renameHandledRef.current = false;
    setRenamingId(targetId);
    setRenameDraft(currentName);
  };

  const isInternalNoteDrag = (event: React.DragEvent<HTMLElement>) =>
    Array.from(event.dataTransfer?.types ?? []).includes(
      'application/x-voznota-note',
    );

  const handleTabDragOver = (
    event: React.DragEvent<HTMLElement>,
    target: ActiveTabId,
  ) => {
    if (!isInternalNoteDrag(event)) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'move';
    }
    if (dragHoverTarget !== target) {
      setDragHoverTarget(target);
    }
  };

  const handleTabDragLeave = (target: ActiveTabId) => {
    setDragHoverTarget((current) => (current === target ? null : current));
  };

  const handleTabDrop = (
    event: React.DragEvent<HTMLElement>,
    folderId: string | undefined,
  ) => {
    const noteId = event.dataTransfer?.getData('application/x-voznota-note');
    setDragHoverTarget(null);
    if (!noteId) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    onDropNoteOnTab(noteId, folderId);
  };

  const handleRequestCloseTab = (
    event: React.MouseEvent,
    tab: NoteFolder,
    count: number,
  ) => {
    event.stopPropagation();
    if (renamingId === tab.id) {
      renameHandledRef.current = true;
      setRenamingId(null);
      setRenameDraft('');
    }
    if (count === 0) {
      onDeleteTab(tab.id);
      return;
    }
    setConfirmCloseTab({ id: tab.id, name: tab.name, count });
  };

  const renderSidebarContent = () => {
    const isPrincipalActive = activeTabId === 'principal';
    const isPrincipalHovered = dragHoverTarget === 'principal';

    return (
      <div
        style={{ backgroundColor: 'var(--vn-tabbar-bg)' }}
        className="flex h-full w-full flex-col border-r border-[var(--vn-border-subtle)] transition-colors duration-150"
      >
        {/* Cabeçalho do app com configurações e instalar logo à mão */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--vn-border-subtle)] px-4 py-3.5">
          <span className="text-base font-semibold tracking-tight text-[var(--vn-text)] whitespace-nowrap shrink-0">
            VozNota
          </span>

          <div className="flex shrink-0 items-center gap-1.5">
            <PWAInstallButton heightPx={32} radiusPx={8} />
            <button
              type="button"
              onClick={() => {
                onCloseMobile();
                onOpenSettings();
              }}
              aria-label="Abrir configurações"
              title="Configurações"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--vn-border)] bg-[var(--vn-card)] text-[var(--vn-muted)] transition-colors duration-150 hover:border-[var(--vn-accent)] hover:text-[var(--vn-text)]"
            >
              <SettingsIcon className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Fechar barra lateral"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--vn-muted)] hover:bg-[var(--vn-card)] hover:text-[var(--vn-text)] md:hidden"
            >
              <CloseIcon className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Lista rolável de guias/pastas e tags */}
        <div className="vn-scroll flex-1 overflow-y-auto px-3 py-3.5 space-y-5">
          {/* Seção: Guias */}
          <section aria-label="Guias de notas">
            <div className="mb-1.5 flex items-center justify-between px-2">
              <span className="text-xs font-medium text-[var(--vn-muted)]">
                Guias
              </span>
              <button
                type="button"
                onMouseDown={(event) => event.preventDefault()}
                onClick={handleCreateTabClick}
                aria-label="Nova guia de notas"
                title="Nova guia"
                className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs font-medium text-[var(--vn-muted)] transition-colors duration-150 hover:bg-[var(--vn-card)] hover:text-[var(--vn-accent)] whitespace-nowrap shrink-0"
              >
                <PlusIcon className="h-3.5 w-3.5" />
                <span>Nova</span>
              </button>
            </div>

            <div className="space-y-0.5" role="tablist" aria-orientation="vertical">
              {/* Guia Principal */}
              {renamingId === 'principal' ? (
                <div
                  key="principal-rename"
                  style={{
                    borderColor: 'var(--vn-accent)',
                    backgroundColor: 'var(--vn-card)',
                  }}
                  className="flex h-9 items-center gap-2 rounded-lg border px-2.5"
                >
                  <FolderIcon className="h-4 w-4 shrink-0 text-[var(--vn-accent)]" />
                  <input
                    ref={renameInputRef}
                    type="text"
                    maxLength={40}
                    value={renameDraft}
                    onChange={(event) => setRenameDraft(event.target.value)}
                    onBlur={handleSubmitRename}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault();
                        event.stopPropagation();
                        handleSubmitRename();
                      } else if (event.key === 'Escape') {
                        event.preventDefault();
                        event.stopPropagation();
                        handleCancelRename();
                      }
                    }}
                    aria-label={`Renomear guia ${principalName}`}
                    className="min-w-0 flex-1 bg-transparent text-[13px] font-medium text-[var(--vn-text)] focus:outline-none"
                  />
                </div>
              ) : (
                <div
                  key="principal-row"
                  onDragOver={(event) => handleTabDragOver(event, 'principal')}
                  onDragLeave={() => handleTabDragLeave('principal')}
                  onDrop={(event) => handleTabDrop(event, undefined)}
                  style={
                    isPrincipalHovered
                      ? {
                          backgroundColor: 'var(--vn-accent-soft)',
                          color: 'var(--vn-accent)',
                        }
                      : isPrincipalActive
                        ? {
                            backgroundColor: 'var(--vn-card)',
                            color: 'var(--vn-text)',
                          }
                        : undefined
                  }
                  className={`group flex h-9 items-center gap-1 rounded-lg px-2.5 transition-colors duration-150 ${
                    isPrincipalActive
                      ? 'font-semibold'
                      : isPrincipalHovered
                        ? ''
                        : 'text-[var(--vn-muted)] hover:bg-[var(--vn-card)]/60 hover:text-[var(--vn-text)]'
                  }`}
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={isPrincipalActive}
                    onClick={() => {
                      onSelectTab('principal');
                      onCloseMobile();
                    }}
                    onDoubleClick={() =>
                      handleStartRename('principal', principalName)
                    }
                    className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left text-[13px]"
                  >
                    <FolderIcon
                      style={
                        isPrincipalActive ? { color: 'var(--vn-accent)' } : undefined
                      }
                      className="h-4 w-4 shrink-0"
                    />
                    <span className="truncate">{principalName}</span>
                  </button>

                  <button
                    type="button"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={(event) => {
                      event.stopPropagation();
                      handleStartRename('principal', principalName);
                    }}
                    aria-label={`Renomear ${principalName}`}
                    title="Renomear guia"
                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[var(--vn-muted)] opacity-0 transition-opacity duration-150 hover:bg-[var(--vn-surface-alt)] hover:text-[var(--vn-text)] focus:opacity-100 group-hover:opacity-100"
                  >
                    <PencilIcon className="h-3 w-3" />
                  </button>

                  <span className="min-w-[20px] text-right text-xs text-[var(--vn-muted)] tabular-nums">
                    {principalCount}
                  </span>
                </div>
              )}

              {/* Guias criadas pelo usuário */}
              {tabs.map((tab) => {
                const isSelected = activeTabId === tab.id;
                const isHovered = dragHoverTarget === tab.id;
                const count = tabCounts[tab.id] ?? 0;

                if (renamingId === tab.id) {
                  return (
                    <div
                      key={`${tab.id}-rename`}
                      style={{
                        borderColor: 'var(--vn-accent)',
                        backgroundColor: 'var(--vn-card)',
                      }}
                      className="flex h-9 items-center gap-2 rounded-lg border px-2.5"
                    >
                      <FolderIcon className="h-4 w-4 shrink-0 text-[var(--vn-accent)]" />
                      <input
                        ref={renameInputRef}
                        type="text"
                        maxLength={40}
                        value={renameDraft}
                        onChange={(event) => setRenameDraft(event.target.value)}
                        onBlur={handleSubmitRename}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') {
                            event.preventDefault();
                            event.stopPropagation();
                            handleSubmitRename();
                          } else if (event.key === 'Escape') {
                            event.preventDefault();
                            event.stopPropagation();
                            handleCancelRename();
                          }
                        }}
                        aria-label={`Renomear guia ${tab.name}`}
                        className="min-w-0 flex-1 bg-transparent text-[13px] font-medium text-[var(--vn-text)] focus:outline-none"
                      />
                    </div>
                  );
                }

                return (
                  <div
                    key={tab.id}
                    onDragOver={(event) => handleTabDragOver(event, tab.id)}
                    onDragLeave={() => handleTabDragLeave(tab.id)}
                    onDrop={(event) => handleTabDrop(event, tab.id)}
                    style={
                      isHovered
                        ? {
                            backgroundColor: 'var(--vn-accent-soft)',
                            color: 'var(--vn-accent)',
                          }
                        : isSelected
                          ? {
                              backgroundColor: 'var(--vn-card)',
                              color: 'var(--vn-text)',
                            }
                          : undefined
                    }
                    className={`group flex h-9 items-center gap-1 rounded-lg px-2.5 transition-colors duration-150 ${
                      isSelected
                        ? 'font-semibold'
                        : isHovered
                          ? ''
                          : 'text-[var(--vn-muted)] hover:bg-[var(--vn-card)]/60 hover:text-[var(--vn-text)]'
                    }`}
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={isSelected}
                      onClick={() => {
                        onSelectTab(tab.id);
                        onCloseMobile();
                      }}
                      onDoubleClick={() => handleStartRename(tab.id, tab.name)}
                      className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left text-[13px]"
                    >
                      <FolderIcon
                        style={isSelected ? { color: 'var(--vn-accent)' } : undefined}
                        className="h-4 w-4 shrink-0"
                      />
                      <span className="truncate">{tab.name}</span>
                    </button>

                    <div className="flex shrink-0 items-center opacity-0 transition-opacity duration-150 focus-within:opacity-100 group-hover:opacity-100">
                      <button
                        type="button"
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={(event) => {
                          event.stopPropagation();
                          handleStartRename(tab.id, tab.name);
                        }}
                        aria-label={`Renomear guia ${tab.name}`}
                        title="Renomear guia"
                        className="flex h-6 w-6 items-center justify-center rounded-md text-[var(--vn-muted)] hover:bg-[var(--vn-surface-alt)] hover:text-[var(--vn-text)]"
                      >
                        <PencilIcon className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={(event) => handleRequestCloseTab(event, tab, count)}
                        aria-label={`Excluir guia ${tab.name}`}
                        title="Excluir guia"
                        className="flex h-6 w-6 items-center justify-center rounded-md text-[var(--vn-muted)] hover:bg-[#3A1E20] hover:text-[#F48A8A]"
                      >
                        <CloseIcon className="h-3 w-3" />
                      </button>
                    </div>

                    <span className="min-w-[20px] text-right text-xs text-[var(--vn-muted)] tabular-nums">
                      {count}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Confirmação discreta quando tenta excluir guia com notas */}
            {confirmCloseTab && (
              <div className="vn-animate-fade-up mt-2 rounded-lg border border-[var(--vn-border)] bg-[var(--vn-card)] p-2.5 text-xs">
                <p className="leading-relaxed text-[var(--vn-muted)]">
                  Mover notas de{' '}
                  <strong className="text-[var(--vn-text)]">{confirmCloseTab.name}</strong>{' '}
                  para <strong className="text-[var(--vn-text)]">{principalName}</strong>?
                </p>
                <div className="mt-2 flex items-center justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => setConfirmCloseTab(null)}
                    className="rounded-md border border-[var(--vn-border)] px-2 py-1 text-[11px] font-medium text-[var(--vn-text)] hover:bg-[var(--vn-surface-alt)]"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteTab(confirmCloseTab.id);
                      setConfirmCloseTab(null);
                    }}
                    style={{
                      backgroundColor: 'var(--vn-accent)',
                      color: 'var(--vn-accent-ink)',
                    }}
                    className="rounded-md px-2 py-1 text-[11px] font-semibold hover:opacity-90"
                  >
                    Confirmar
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* Seção: Tags da guia atual */}
          {availableTags.length > 0 && (
            <section
              aria-label="Filtrar por tag"
              className="border-t border-[var(--vn-border-subtle)] pt-4"
            >
              <div className="mb-1.5 flex items-center justify-between px-2">
                <span className="text-xs font-medium text-[var(--vn-muted)]">
                  Tags
                </span>
                {activeTag && (
                  <button
                    type="button"
                    onClick={onClearTag}
                    className="text-[11px] font-medium text-[var(--vn-accent)] hover:underline"
                  >
                    Limpar
                  </button>
                )}
              </div>

              <div className="space-y-0.5">
                {availableTags.map((tag) => {
                  const selected = activeTag === tag;
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => {
                        onSelectTag(tag);
                        onCloseMobile();
                      }}
                      aria-pressed={selected}
                      style={
                        selected
                          ? {
                              backgroundColor: 'var(--vn-accent-soft)',
                              color: 'var(--vn-accent)',
                            }
                          : undefined
                      }
                      className={`flex h-8 w-full items-center gap-2 rounded-lg px-2.5 text-left text-[13px] transition-colors duration-150 ${
                        selected
                          ? 'font-semibold'
                          : 'text-[var(--vn-muted)] hover:bg-[var(--vn-card)]/60 hover:text-[var(--vn-text)]'
                      }`}
                    >
                      <HashIcon className="h-3.5 w-3.5 shrink-0 opacity-75" />
                      <span className="truncate">{tag.replace(/^#/, '')}</span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      </div>
    );
  };

  if (isDesktop) {
    return (
      <aside
        data-print-ignore="true"
        aria-label="Navegação lateral"
        className="h-full w-60 shrink-0 lg:w-64"
      >
        {renderSidebarContent()}
      </aside>
    );
  }

  if (!mobileOpen) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex"
      role="dialog"
      aria-modal="true"
      aria-label="Menu de guias e tags"
    >
      <div
        className="fixed inset-0 bg-black/60 backdrop-blur-[1px]"
        onClick={onCloseMobile}
      />
      <aside className="relative z-10 h-full w-72 max-w-[85vw]">
        {renderSidebarContent()}
      </aside>
    </div>
  );
}
