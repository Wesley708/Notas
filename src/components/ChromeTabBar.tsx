import { useCallback, useEffect, useRef, useState } from 'react';
import { AppearanceSettings, NoteFolder } from '../types/note';
import {
  CloseIcon,
  PencilIcon,
  PlusIcon,
  SearchIcon,
  SettingsIcon,
} from './Icons';
import { FullscreenButton } from './FullscreenButton';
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
  onNotify?: (message: string) => void;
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
  onNotify,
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
  const [enteringTabIds, setEnteringTabIds] = useState<Record<string, boolean>>(
    {},
  );
  const [closingTabIds, setClosingTabIds] = useState<Record<string, boolean>>(
    {},
  );

  const renameInputRef = useRef<HTMLInputElement>(null);
  const renameHandledRef = useRef(false);
  const knownTabIdsRef = useRef<Set<string> | null>(null);
  const animTimersRef = useRef<number[]>([]);

  useEffect(() => {
    const timers = animTimersRef.current;
    return () => {
      for (const timer of timers) {
        window.clearTimeout(timer);
      }
      animTimersRef.current = [];
    };
  }, []);

  useEffect(() => {
    const currentIds = new Set(tabs.map((tab) => tab.id));
    if (knownTabIdsRef.current === null) {
      knownTabIdsRef.current = currentIds;
      return;
    }

    const newlyAdded = tabs
      .map((tab) => tab.id)
      .filter((id) => !knownTabIdsRef.current?.has(id));
    knownTabIdsRef.current = currentIds;

    if (newlyAdded.length === 0) {
      return;
    }

    setEnteringTabIds((prev) => {
      const next = { ...prev };
      for (const id of newlyAdded) {
        next[id] = true;
      }
      return next;
    });

    const timer = window.setTimeout(() => {
      setEnteringTabIds((prev) => {
        const next = { ...prev };
        for (const id of newlyAdded) {
          delete next[id];
        }
        return next;
      });
    }, 240);
    animTimersRef.current.push(timer);
  }, [tabs]);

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

  const deleteTabWithAnimation = useCallback(
    (tabId: string) => {
      if (closingTabIds[tabId]) {
        return;
      }
      setClosingTabIds((prev) => ({ ...prev, [tabId]: true }));
      const timer = window.setTimeout(() => {
        onDeleteTab(tabId);
        setClosingTabIds((prev) => {
          const next = { ...prev };
          delete next[tabId];
          return next;
        });
      }, 160);
      animTimersRef.current.push(timer);
    },
    [closingTabIds, onDeleteTab],
  );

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
      deleteTabWithAnimation(tab.id);
      return;
    }
    setConfirmCloseTab({ id: tab.id, name: tab.name, count });
  };

  const isPrincipalActive = activeTabId === 'principal';
  const isPrincipalHovered = dragHoverTarget === 'principal';
  const searchHeight = Math.min(40, Math.max(34, appearance.searchHeight));

  return (
    <header
      data-print-ignore="true"
      className="w-full shrink-0 transition-colors duration-150"
    >
      {/* Linha 1 (topo absoluto): barra de guias travada contra rolagem/salto vertical */}
      <div
        style={{ backgroundColor: 'var(--vn-tabbar-bg)' }}
        className="relative w-full"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-0 bottom-0 left-0 z-0 h-px bg-[var(--vn-border-subtle)]"
        />
        <nav
          aria-label="Guias de notas"
          className="vn-no-scrollbar relative z-10 flex h-[44px] w-full items-end gap-1 overflow-x-auto overflow-y-hidden px-2 pt-2 sm:px-3"
        >
          <div role="tablist" className="flex h-full items-end gap-1">
            {/* Guia Principal */}
            {renamingId === 'principal' ? (
              <div
                key="principal-rename"
                style={{ backgroundColor: 'var(--vn-card)' }}
                className="relative z-10 flex h-9 shrink-0 items-center rounded-t-[10px] border border-b-0 border-[var(--vn-border-subtle)] px-3"
              >
                <span
                  aria-hidden="true"
                  style={{ backgroundColor: 'var(--vn-accent)' }}
                  className="vn-tab-accent-in pointer-events-none absolute top-0 right-2 left-2 h-[2px] rounded-full"
                />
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
                  className="w-36 rounded bg-[var(--vn-bg)] px-2 py-0.5 text-[13px] font-semibold text-[var(--vn-text)] focus:outline-none focus:ring-1 focus:ring-[var(--vn-accent)]"
                />
              </div>
            ) : (
              <div
                key="principal-row"
                onDragOver={(event) => handleTabDragOver(event, 'principal')}
                onDragLeave={() => handleTabDragLeave('principal')}
                onDrop={(event) => handleTabDrop(event, undefined)}
                style={
                  isPrincipalActive
                    ? { backgroundColor: 'var(--vn-card)' }
                    : isPrincipalHovered
                      ? { backgroundColor: 'var(--vn-accent-soft)' }
                      : undefined
                }
                className={`group relative flex h-9 shrink-0 items-center gap-1 rounded-t-[10px] border border-b-0 px-3.5 transition-[background-color,color,border-color] duration-150 ease-out whitespace-nowrap ${
                  isPrincipalActive
                    ? 'z-10 border-[var(--vn-border-subtle)] text-[var(--vn-text)]'
                    : isPrincipalHovered
                      ? 'z-10 border-[var(--vn-accent)] text-[var(--vn-text)]'
                      : 'border-transparent text-[var(--vn-muted)] hover:bg-[var(--vn-card)]/55 hover:text-[var(--vn-text)]'
                }`}
              >
                {(isPrincipalActive || isPrincipalHovered) && (
                  <span
                    aria-hidden="true"
                    style={{ backgroundColor: 'var(--vn-accent)' }}
                    className="vn-tab-accent-in pointer-events-none absolute top-0 right-2 left-2 h-[2px] rounded-full"
                  />
                )}
                {!isPrincipalActive && !isPrincipalHovered && (
                  <span
                    aria-hidden="true"
                    style={{ backgroundColor: 'var(--vn-muted)' }}
                    className="pointer-events-none absolute top-0 right-3 left-3 h-[2px] origin-center scale-x-0 rounded-full opacity-0 transition-[transform,opacity] duration-150 ease-out group-hover:scale-x-100 group-hover:opacity-45"
                  />
                )}
                <button
                  type="button"
                  role="tab"
                  aria-selected={isPrincipalActive}
                  onClick={() => onSelectTab('principal')}
                  onDoubleClick={() =>
                    handleStartRename('principal', principalName)
                  }
                  title="Duplo clique para renomear"
                  className="flex cursor-pointer items-center gap-2 py-1 text-[13px] transition-colors duration-150"
                >
                  <span
                    className={
                      isPrincipalActive ? 'font-semibold' : 'font-medium'
                    }
                  >
                    {principalName}
                  </span>
                  <span className="text-[11px] font-normal text-[var(--vn-muted)] tabular-nums">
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
                  className="pointer-events-none flex h-5 w-5 scale-75 items-center justify-center rounded text-[var(--vn-muted)] opacity-0 transition-[opacity,transform,background-color,color] duration-150 ease-out hover:bg-[var(--vn-surface-alt)] hover:text-[var(--vn-text)] group-hover:pointer-events-auto group-hover:scale-100 group-hover:opacity-100 focus:pointer-events-auto focus:scale-100 focus:opacity-100"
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
              const isEntering = Boolean(enteringTabIds[tab.id]);
              const isClosing = Boolean(closingTabIds[tab.id]);
              const tabMotionClass = isClosing
                ? 'vn-tab-exit'
                : isEntering
                  ? 'vn-tab-enter'
                  : '';

              if (renamingId === tab.id) {
                return (
                  <div
                    key={`${tab.id}-rename`}
                    style={{ backgroundColor: 'var(--vn-card)' }}
                    className={`relative z-10 flex h-9 shrink-0 items-center gap-1 rounded-t-[10px] border border-b-0 border-[var(--vn-border-subtle)] px-2.5 ${tabMotionClass}`}
                  >
                    <span
                      aria-hidden="true"
                      style={{ backgroundColor: 'var(--vn-accent)' }}
                      className="vn-tab-accent-in pointer-events-none absolute top-0 right-2 left-2 h-[2px] rounded-full"
                    />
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
                      className="w-36 rounded bg-[var(--vn-bg)] px-2 py-0.5 text-[13px] font-semibold text-[var(--vn-text)] focus:outline-none focus:ring-1 focus:ring-[var(--vn-accent)]"
                    />
                    <button
                      type="button"
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={(event) => handleRequestCloseTab(event, tab, count)}
                      aria-label={`Excluir guia ${tab.name}`}
                      title="Excluir guia"
                      className="flex h-5 w-5 items-center justify-center rounded text-[var(--vn-muted)] transition-colors duration-150 hover:bg-[#3A1E20] hover:text-[#F48A8A]"
                    >
                      <CloseIcon className="h-3 w-3" />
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
                    isSelected
                      ? { backgroundColor: 'var(--vn-card)' }
                      : isHovered
                        ? { backgroundColor: 'var(--vn-accent-soft)' }
                        : undefined
                  }
                  className={`group relative flex h-9 shrink-0 items-center gap-1 rounded-t-[10px] border border-b-0 pl-3.5 pr-2 transition-[background-color,color,border-color] duration-150 ease-out whitespace-nowrap ${tabMotionClass} ${
                    isSelected
                      ? 'z-10 border-[var(--vn-border-subtle)] text-[var(--vn-text)]'
                      : isHovered
                        ? 'z-10 border-[var(--vn-accent)] text-[var(--vn-text)]'
                        : 'border-transparent text-[var(--vn-muted)] hover:bg-[var(--vn-card)]/55 hover:text-[var(--vn-text)]'
                  }`}
                >
                  {(isSelected || isHovered) && (
                    <span
                      aria-hidden="true"
                      style={{ backgroundColor: 'var(--vn-accent)' }}
                      className="vn-tab-accent-in pointer-events-none absolute top-0 right-2 left-2 h-[2px] rounded-full"
                    />
                  )}
                  {!isSelected && !isHovered && (
                    <span
                      aria-hidden="true"
                      style={{ backgroundColor: 'var(--vn-muted)' }}
                      className="pointer-events-none absolute top-0 right-3 left-3 h-[2px] origin-center scale-x-0 rounded-full opacity-0 transition-[transform,opacity] duration-150 ease-out group-hover:scale-x-100 group-hover:opacity-45"
                    />
                  )}
                  <button
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => onSelectTab(tab.id)}
                    onDoubleClick={() => handleStartRename(tab.id, tab.name)}
                    title="Duplo clique para renomear"
                    className="flex cursor-pointer items-center gap-2 py-1 text-[13px] transition-colors duration-150"
                  >
                    <span
                      style={{ maxWidth: `${Math.max(140, appearance.tabMaxWidth)}px` }}
                      className={`truncate ${isSelected ? 'font-semibold' : 'font-medium'}`}
                    >
                      {tab.name}
                    </span>
                    <span className="text-[11px] font-normal text-[var(--vn-muted)] tabular-nums">
                      {count}
                    </span>
                  </button>

                  <div className="flex items-center gap-0.5 pl-0.5">
                    <button
                      type="button"
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={(event) => {
                        event.stopPropagation();
                        handleStartRename(tab.id, tab.name);
                      }}
                      aria-label={`Renomear guia ${tab.name}`}
                      title="Renomear guia"
                      className="pointer-events-none flex h-5 w-5 scale-75 items-center justify-center rounded text-[var(--vn-muted)] opacity-0 transition-[opacity,transform,background-color,color] duration-150 ease-out hover:bg-[var(--vn-surface-alt)] hover:text-[var(--vn-text)] group-hover:pointer-events-auto group-hover:scale-100 group-hover:opacity-100 focus:pointer-events-auto focus:scale-100 focus:opacity-100"
                    >
                      <PencilIcon className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={(event) => handleRequestCloseTab(event, tab, count)}
                      aria-label={`Excluir guia ${tab.name}`}
                      title="Excluir guia"
                      className={`flex h-5 w-5 items-center justify-center rounded text-[var(--vn-muted)] transition-[opacity,transform,background-color,color] duration-150 ease-out hover:bg-[#3A1E20] hover:text-[#F48A8A] ${
                        isSelected
                          ? 'opacity-70 hover:scale-105 hover:opacity-100'
                          : 'pointer-events-none scale-75 opacity-0 group-hover:pointer-events-auto group-hover:scale-100 group-hover:opacity-100 focus:pointer-events-auto focus:scale-100 focus:opacity-100'
                      }`}
                    >
                      <CloseIcon className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Botão "+" estilo navegador logo após a última guia */}
          <button
            type="button"
            onMouseDown={(event) => event.preventDefault()}
            onClick={handleCreateTabClick}
            aria-label="Nova guia de notas"
            title="Nova guia"
            className="mb-1 ml-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[var(--vn-muted)] transition-[transform,background-color,color] duration-150 ease-out hover:scale-110 hover:bg-[var(--vn-card)] hover:text-[var(--vn-accent)] active:scale-95"
          >
            <PlusIcon className="h-4 w-4" />
          </button>
        </nav>
      </div>

      {/* Linha 2: barra de ferramentas / busca conectada à guia ativa */}
      <div
        style={{ backgroundColor: 'var(--vn-card)' }}
        className="relative flex w-full items-center justify-between gap-3 border-b border-[var(--vn-border-subtle)] px-4 py-2 sm:gap-5 sm:px-6"
      >
        <span className="shrink-0 text-[15px] font-semibold tracking-tight text-[var(--vn-text)] whitespace-nowrap">
          VozNota
        </span>

        <div className="relative min-w-0 flex-1 max-w-md">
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
              backgroundColor: 'var(--vn-bg)',
            }}
            className="w-full border border-[var(--vn-border-subtle)] pr-9 pl-9 text-[var(--vn-text)] placeholder:text-[var(--vn-muted)] placeholder:opacity-70 transition-colors duration-150 focus:border-[var(--vn-accent)] focus:outline-none"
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
          <FullscreenButton
            heightPx={searchHeight}
            onUnavailable={onNotify}
          />
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Abrir configurações"
            title="Configurações"
            style={{ height: `${searchHeight}px` }}
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-[var(--vn-border-subtle)] bg-[var(--vn-bg)] px-2.5 text-xs font-medium text-[var(--vn-muted)] transition-colors duration-150 hover:border-[var(--vn-accent)] hover:text-[var(--vn-text)] sm:px-3 whitespace-nowrap shrink-0"
          >
            <SettingsIcon className="h-4 w-4" />
            <span className="hidden sm:inline">Ajustes</span>
          </button>
        </div>
      </div>

      {/* Confirmação discreta quando tenta excluir guia com notas */}
      {confirmCloseTab && (
        <div className="vn-animate-fade-up border-b border-[var(--vn-border-subtle)] bg-[var(--vn-bg)]">
          <div className="flex w-full flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-xs sm:px-6">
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
                  const targetId = confirmCloseTab.id;
                  setConfirmCloseTab(null);
                  deleteTabWithAnimation(targetId);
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
