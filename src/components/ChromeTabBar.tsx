import { useCallback, useEffect, useRef, useState } from 'react';
import { AppearanceSettings, NoteFolder } from '../types/note';
import {
  CloseIcon,
  PencilIcon,
  PlusIcon,
  SearchIcon,
  SettingsIcon,
} from './Icons';
import { PWAInstallButton } from './PWAInstallButton';

export type ActiveTabId = 'principal' | string;

interface ChromeTabBarProps {
  tabs: NoteFolder[];
  activeTabId: ActiveTabId;
  principalName: string;
  principalCount: number;
  tabCounts: Record<string, number>;
  isDraggingNote: boolean;
  appearance: AppearanceSettings;
  searchQuery: string;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  onSearchChange: (value: string) => void;
  onSelectTab: (tabId: ActiveTabId) => void;
  onCreateTab: () => NoteFolder;
  onRenamePrincipal: (name: string) => void;
  onRenameTab: (id: string, name: string) => void;
  onDeleteTab: (id: string) => void;
  onDropNoteOnTab: (noteId: string, folderId: string | undefined) => void;
  onOpenSettings: () => void;
}

export function ChromeTabBar({
  tabs,
  activeTabId,
  principalName,
  principalCount,
  tabCounts,
  isDraggingNote,
  appearance,
  searchQuery,
  searchInputRef,
  onSearchChange,
  onSelectTab,
  onCreateTab,
  onRenamePrincipal,
  onRenameTab,
  onDeleteTab,
  onDropNoteOnTab,
  onOpenSettings,
}: ChromeTabBarProps) {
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
        input.scrollIntoView({
          behavior: 'smooth',
          block: 'nearest',
          inline: 'nearest',
        });
      }
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [renamingId]);

  useEffect(() => {
    if (!isDraggingNote) {
      setDragHoverTarget(null);
    }
  }, [isDraggingNote]);

  useEffect(() => {
    setConfirmCloseTab(null);
  }, [activeTabId]);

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

  const isPrincipalActive = activeTabId === 'principal';
  const isPrincipalHovered = dragHoverTarget === 'principal';
  const searchHeight = Math.min(42, Math.max(36, appearance.searchHeight));

  return (
    <header
      data-print-ignore="true"
      style={{ backgroundColor: 'var(--vn-tabbar-bg)' }}
      className="shrink-0 border-b border-[var(--vn-border-subtle)] transition-colors duration-150"
    >
      <div className="mx-auto w-full max-w-[880px] px-4 sm:px-6">
        {/* Linha 1: marca limpa, busca espaçosa e configurações */}
        <div className="flex items-center justify-between gap-4 pt-3.5 pb-2.5 sm:gap-8">
          <span className="shrink-0 text-[17px] font-semibold tracking-tight text-[var(--vn-text)] whitespace-nowrap">
            VozNota
          </span>

          <div className="relative min-w-0 flex-1 max-w-sm">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--vn-muted)]" />
            <input
              ref={searchInputRef}
              type="search"
              value={searchQuery}
              onChange={(event) => onSearchChange(event.target.value)}
              placeholder="Buscar notas..."
              aria-label="Buscar notas"
              style={{
                height: `${searchHeight}px`,
                borderRadius: `${Math.max(8, appearance.searchRadius)}px`,
                fontSize: `${appearance.searchFontSize}px`,
                backgroundColor: 'var(--vn-input-bg)',
              }}
              className="w-full border border-[var(--vn-border)] pr-9 pl-9 text-[var(--vn-text)] placeholder:text-[var(--vn-muted)] placeholder:opacity-70 transition-colors duration-150 focus:border-[var(--vn-accent)] focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                aria-label="Limpar busca"
                className="absolute top-1/2 right-1.5 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-[var(--vn-muted)] transition-colors duration-150 hover:bg-[var(--vn-surface-alt)] hover:text-[var(--vn-text)]"
              >
                <CloseIcon className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <PWAInstallButton heightPx={searchHeight} radiusPx={8} />
            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="Abrir configurações"
              title="Configurações"
              style={{ height: `${searchHeight}px` }}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-[var(--vn-border)] bg-[var(--vn-card)] px-2.5 text-xs font-medium text-[var(--vn-muted)] transition-colors duration-150 hover:border-[var(--vn-accent)] hover:text-[var(--vn-text)] sm:px-3 whitespace-nowrap shrink-0"
            >
              <SettingsIcon className="h-4 w-4" />
              <span className="hidden sm:inline">Ajustes</span>
            </button>
          </div>
        </div>

        {/* Linha 2: guias amplas com sublinhado limpo e respiro real */}
        <nav
          aria-label="Guias de notas"
          className="vn-no-scrollbar flex items-center gap-5 overflow-x-auto sm:gap-6"
        >
          <div role="tablist" className="flex items-center gap-5 sm:gap-6">
            {/* Guia Principal */}
            {renamingId === 'principal' ? (
              <div
                key="principal-rename"
                style={{ borderBottomColor: 'var(--vn-accent)' }}
                className="flex h-11 shrink-0 items-center border-b-2"
              >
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
                  className="w-36 rounded-md bg-[var(--vn-card)] px-2 py-1 text-sm font-semibold text-[var(--vn-text)] focus:outline-none focus:ring-1 focus:ring-[var(--vn-accent)]"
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
                    ? { borderBottomColor: 'var(--vn-accent)' }
                    : isPrincipalActive
                      ? { borderBottomColor: 'var(--vn-accent)' }
                      : undefined
                }
                className={`group relative flex h-11 shrink-0 items-center gap-1.5 border-b-2 transition-colors duration-150 whitespace-nowrap ${
                  isPrincipalActive || isPrincipalHovered
                    ? 'text-[var(--vn-text)]'
                    : 'border-transparent text-[var(--vn-muted)] hover:text-[var(--vn-text)]'
                }`}
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={isPrincipalActive}
                  onClick={() => onSelectTab('principal')}
                  onDoubleClick={() =>
                    handleStartRename('principal', principalName)
                  }
                  title="Duplo clique para renomear"
                  className="flex cursor-pointer items-center gap-2 py-2 text-sm transition-colors duration-150"
                >
                  <span
                    className={
                      isPrincipalActive ? 'font-semibold' : 'font-medium'
                    }
                  >
                    {principalName}
                  </span>
                  <span className="text-xs font-normal text-[var(--vn-muted)] tabular-nums">
                    {principalCount}
                  </span>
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
                  className="hidden h-6 w-6 items-center justify-center rounded-md text-[var(--vn-muted)] transition-colors duration-150 hover:bg-[var(--vn-card)] hover:text-[var(--vn-text)] group-hover:flex focus:flex"
                >
                  <PencilIcon className="h-3 w-3" />
                </button>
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
                    style={{ borderBottomColor: 'var(--vn-accent)' }}
                    className="flex h-11 shrink-0 items-center gap-1.5 border-b-2"
                  >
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
                      className="w-36 rounded-md bg-[var(--vn-card)] px-2 py-1 text-sm font-semibold text-[var(--vn-text)] focus:outline-none focus:ring-1 focus:ring-[var(--vn-accent)]"
                    />
                    <button
                      type="button"
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={(event) => handleRequestCloseTab(event, tab, count)}
                      aria-label={`Excluir guia ${tab.name}`}
                      title="Excluir guia"
                      className="flex h-6 w-6 items-center justify-center rounded-md text-[var(--vn-muted)] transition-colors duration-150 hover:bg-[#3A1E20] hover:text-[#F48A8A]"
                    >
                      <CloseIcon className="h-3.5 w-3.5" />
                    </button>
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
                    isSelected || isHovered
                      ? { borderBottomColor: 'var(--vn-accent)' }
                      : undefined
                  }
                  className={`group relative flex h-11 shrink-0 items-center gap-1 border-b-2 transition-colors duration-150 whitespace-nowrap ${
                    isSelected || isHovered
                      ? 'text-[var(--vn-text)]'
                      : 'border-transparent text-[var(--vn-muted)] hover:text-[var(--vn-text)]'
                  }`}
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => onSelectTab(tab.id)}
                    onDoubleClick={() => handleStartRename(tab.id, tab.name)}
                    title="Duplo clique para renomear"
                    className="flex cursor-pointer items-center gap-2 py-2 text-sm transition-colors duration-150"
                  >
                    <span
                      style={{ maxWidth: `${Math.max(140, appearance.tabMaxWidth)}px` }}
                      className={`truncate ${isSelected ? 'font-semibold' : 'font-medium'}`}
                    >
                      {tab.name}
                    </span>
                    <span className="text-xs font-normal text-[var(--vn-muted)] tabular-nums">
                      {count}
                    </span>
                  </button>

                  <div className="hidden items-center gap-0.5 pl-0.5 group-hover:flex focus-within:flex">
                    <button
                      type="button"
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={(event) => {
                        event.stopPropagation();
                        handleStartRename(tab.id, tab.name);
                      }}
                      aria-label={`Renomear guia ${tab.name}`}
                      title="Renomear guia"
                      className="flex h-6 w-6 items-center justify-center rounded-md text-[var(--vn-muted)] transition-colors duration-150 hover:bg-[var(--vn-card)] hover:text-[var(--vn-text)]"
                    >
                      <PencilIcon className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={(event) => handleRequestCloseTab(event, tab, count)}
                      aria-label={`Excluir guia ${tab.name}`}
                      title="Excluir guia"
                      className="flex h-6 w-6 items-center justify-center rounded-md text-[var(--vn-muted)] transition-colors duration-150 hover:bg-[#3A1E20] hover:text-[#F48A8A]"
                    >
                      <CloseIcon className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Ação clara para adicionar nova guia */}
          <button
            type="button"
            onMouseDown={(event) => event.preventDefault()}
            onClick={handleCreateTabClick}
            aria-label="Nova guia de notas"
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-[var(--vn-muted)] transition-colors duration-150 hover:bg-[var(--vn-card)] hover:text-[var(--vn-accent)] active:scale-95 whitespace-nowrap"
          >
            <PlusIcon className="h-3.5 w-3.5" />
            <span>Nova guia</span>
          </button>
        </nav>
      </div>

      {/* Confirmação discreta quando tenta excluir guia com notas */}
      {confirmCloseTab && (
        <div className="vn-animate-fade-up border-t border-[var(--vn-border-subtle)] bg-[var(--vn-bg)]">
          <div className="mx-auto flex w-full max-w-[880px] flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-xs sm:px-6">
            <span className="text-[var(--vn-muted)]">
              A guia{' '}
              <strong className="text-[var(--vn-text)]">
                {confirmCloseTab.name}
              </strong>{' '}
              tem anotações dentro. Ao excluir, elas serão movidas para{' '}
              <strong className="text-[var(--vn-text)]">{principalName}</strong>.
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmCloseTab(null)}
                className="rounded-lg border border-[var(--vn-border)] px-3 py-1.5 text-xs font-medium text-[var(--vn-text)] hover:bg-[var(--vn-card)]"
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
                className="rounded-lg px-3 py-1.5 text-xs font-semibold hover:opacity-90"
              >
                Excluir guia
              </button>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
