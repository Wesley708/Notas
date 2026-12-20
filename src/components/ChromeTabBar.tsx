import { useCallback, useEffect, useRef, useState } from 'react';
import { AppearanceSettings, NoteFolder } from '../types/note';
import {
  CloseIcon,
  PlusIcon,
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
  isSettingsOpen?: boolean;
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
  isSettingsOpen = false,
  onOpenSettings,
  onNotify,
}: ChromeTabBarProps) {
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [confirmCloseTab, setConfirmCloseTab] = useState<{
    id: string;
    name: string;
    count: number;
    targetName: string;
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

  const handleRequestClosePrincipal = (event: React.MouseEvent) => {
    event.stopPropagation();
    const nextTab = tabs[0];
    if (!nextTab) {
      return;
    }
    if (renamingId === 'principal') {
      renameHandledRef.current = true;
      setRenamingId(null);
      setRenameDraft('');
    }
    if (principalCount === 0) {
      deleteTabWithAnimation('principal');
      return;
    }
    setConfirmCloseTab({
      id: 'principal',
      name: principalName,
      count: principalCount,
      targetName: nextTab.name,
    });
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
      deleteTabWithAnimation(tab.id);
      return;
    }
    setConfirmCloseTab({
      id: tab.id,
      name: tab.name,
      count,
      targetName: principalName,
    });
  };

  const isPrincipalActive = activeTabId === 'principal';
  const isPrincipalHovered = dragHoverTarget === 'principal';
  const canClosePrincipal = tabs.length > 0;
  const isPrincipalClosing = Boolean(closingTabIds.principal);
  const tabHeight = appearance.tabHeight;
  const tabBarHeight = tabHeight + 8;
  const tabFontSize = appearance.tabFontSize;
  const tabPaddingX = appearance.tabPaddingX;
  const tabRadius = appearance.tabRadius;
  const tabGap = appearance.tabGap;
  const tabMaxWidth = appearance.tabMaxWidth;
  const activeTabPaddingRight = Math.max(4, Math.round(tabPaddingX * 0.35));
  const tabAccentInset = Math.max(6, Math.min(18, tabRadius));
  const showDividers = tabGap <= 2;
  const controlHeight = Math.min(34, Math.max(26, tabHeight - 6));
  const firstTab = tabs[0];
  const isFirstTabActiveOrHovered =
    Boolean(firstTab) &&
    (activeTabId === firstTab.id || dragHoverTarget === firstTab.id);

  const tabBaseFlexStyle: React.CSSProperties = {
    height: `${tabHeight}px`,
    flex: `0 1 ${tabMaxWidth}px`,
    borderTopLeftRadius: `${tabRadius}px`,
    borderTopRightRadius: `${tabRadius}px`,
  };
  const renameTabStyle: React.CSSProperties = {
    backgroundColor: 'var(--vn-bg)',
    height: `${tabHeight}px`,
    width: `${Math.max(150, tabMaxWidth)}px`,
    borderTopLeftRadius: `${tabRadius}px`,
    borderTopRightRadius: `${tabRadius}px`,
  };
  const tabAccentStyle: React.CSSProperties = {
    backgroundColor: 'var(--vn-accent)',
    left: `${tabAccentInset}px`,
    right: `${tabAccentInset}px`,
  };

  // Mantém compatibilidade com props existentes enquanto a busca está oculta
  void searchQuery;
  void searchInputRef;
  void onSearchChange;

  return (
    <header
      data-print-ignore="true"
      className="w-full shrink-0 transition-[background-color,color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)]"
    >
      {/* Barra única no topo absoluto: guias à esquerda + ações fixas à direita */}
      <div
        style={{
          backgroundColor: 'var(--vn-tabbar-bg)',
          height: `${tabBarHeight}px`,
        }}
        className="relative flex w-full items-end transition-[height,background-color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)]"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-0 bottom-0 left-0 z-0 h-px bg-[var(--vn-border-subtle)]"
        />

        {/* Área rolável de guias */}
        <nav
          aria-label="Guias de notas"
          style={{ gap: `${tabGap}px` }}
          className="vn-no-scrollbar relative z-10 flex h-full min-w-0 flex-1 items-end overflow-x-auto overflow-y-hidden scroll-pr-10 pl-2 pt-2 sm:pl-3"
        >
          <div role="tablist" className="contents">
            {/* Guia Principal */}
            {renamingId === 'principal' ? (
              <div
                key="principal-rename"
                style={renameTabStyle}
                className="relative z-20 flex shrink-0 items-center gap-1 border border-b-0 border-[var(--vn-border-subtle)] px-2"
              >
                <span
                  aria-hidden="true"
                  style={tabAccentStyle}
                  className="vn-tab-accent-in pointer-events-none absolute top-0 h-[2px] rounded-full"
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
                  style={{ fontSize: `${tabFontSize}px` }}
                  className="min-w-0 flex-1 rounded-md bg-[var(--vn-card)] px-2 py-0.5 font-semibold text-[var(--vn-text)] focus:outline-none focus:ring-1 focus:ring-[var(--vn-accent)]"
                />
                {canClosePrincipal && (
                  <button
                    type="button"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={handleRequestClosePrincipal}
                    aria-label={`Excluir guia ${principalName}`}
                    title="Excluir guia"
                    className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-[var(--vn-muted)] transition-[background-color,color] duration-150 hover:bg-[#3A1E20] hover:text-[#F48A8A]"
                  >
                    <CloseIcon className="h-3 w-3" />
                  </button>
                )}
              </div>
            ) : (
              <div
                key="principal-row"
                onDragOver={(event) => handleTabDragOver(event, 'principal')}
                onDragLeave={() => handleTabDragLeave('principal')}
                onDrop={(event) => handleTabDrop(event, undefined)}
                style={{
                  ...tabBaseFlexStyle,
                  ...(isPrincipalActive
                    ? { backgroundColor: 'var(--vn-bg)' }
                    : isPrincipalHovered
                      ? { backgroundColor: 'var(--vn-accent-soft)' }
                      : undefined),
                }}
                className={`group relative flex min-w-[88px] items-center border border-b-0 transition-[background-color,color,border-color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] whitespace-nowrap sm:min-w-[96px] ${
                  isPrincipalClosing ? 'vn-tab-exit' : ''
                } ${
                  isPrincipalActive
                    ? 'z-20 border-[var(--vn-border-subtle)] text-[var(--vn-text)]'
                    : isPrincipalHovered
                      ? 'z-20 border-[var(--vn-accent)] text-[var(--vn-text)]'
                      : 'border-transparent text-[var(--vn-muted)] hover:bg-[var(--vn-surface-alt)] hover:text-[var(--vn-text)]'
                }`}
              >
                {(isPrincipalActive || isPrincipalHovered) && (
                  <span
                    aria-hidden="true"
                    style={tabAccentStyle}
                    className="vn-tab-accent-in pointer-events-none absolute top-0 h-[2px] rounded-full"
                  />
                )}
                {!isPrincipalActive && !isPrincipalHovered && (
                  <span
                    aria-hidden="true"
                    style={{
                      backgroundColor: 'var(--vn-muted)',
                      left: `${tabAccentInset}px`,
                      right: `${tabAccentInset}px`,
                    }}
                    className="pointer-events-none absolute top-0 h-[2px] origin-center scale-x-0 rounded-full opacity-0 transition-[transform,opacity] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-x-100 group-hover:opacity-40"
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
                  title={`${principalName} (duplo clique para renomear)`}
                  style={{
                    fontSize: `${tabFontSize}px`,
                    paddingLeft: `${tabPaddingX}px`,
                    paddingRight:
                      isPrincipalActive && canClosePrincipal
                        ? `${activeTabPaddingRight}px`
                        : `${tabPaddingX}px`,
                  }}
                  className="flex h-full min-w-0 flex-1 cursor-pointer items-center justify-between gap-1.5 transition-colors duration-150"
                >
                  <span
                    className={`min-w-0 flex-1 truncate text-left ${
                      isPrincipalActive ? 'font-semibold' : 'font-medium'
                    }`}
                  >
                    {principalName}
                  </span>
                  <span
                    style={{ fontSize: `${Math.max(10, tabFontSize - 1)}px` }}
                    className="shrink-0 font-normal text-[var(--vn-muted)] opacity-65 tabular-nums"
                  >
                    {principalCount}
                  </span>
                </button>

                {canClosePrincipal && isPrincipalActive && (
                  <button
                    type="button"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={handleRequestClosePrincipal}
                    aria-label={`Excluir guia ${principalName}`}
                    title="Excluir guia"
                    className="mr-1.5 flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-[var(--vn-muted)] opacity-75 transition-[opacity,background-color,color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#3A1E20] hover:text-[#F48A8A] hover:opacity-100"
                  >
                    <CloseIcon className="h-3 w-3" />
                  </button>
                )}

                {canClosePrincipal && !isPrincipalActive && (
                  <div
                    style={{
                      background:
                        'linear-gradient(to right, transparent, var(--vn-surface-alt) 38%)',
                    }}
                    className="pointer-events-none absolute top-1 right-1 bottom-1 flex items-center pl-4 opacity-0 transition-opacity duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:pointer-events-auto group-hover:opacity-100 focus-within:pointer-events-auto focus-within:opacity-100"
                  >
                    <button
                      type="button"
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={handleRequestClosePrincipal}
                      aria-label={`Excluir guia ${principalName}`}
                      title="Excluir guia"
                      className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-[var(--vn-muted)] transition-[background-color,color] duration-150 hover:bg-[#3A1E20] hover:text-[#F48A8A]"
                    >
                      <CloseIcon className="h-3 w-3" />
                    </button>
                  </div>
                )}

                {showDividers &&
                  firstTab &&
                  !isPrincipalActive &&
                  !isPrincipalHovered &&
                  !isFirstTabActiveOrHovered && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute top-2.5 right-0 bottom-2.5 w-px bg-[var(--vn-border)] opacity-65 transition-opacity duration-150 group-hover:opacity-0"
                    />
                  )}
              </div>
            )}

            {/* Guias criadas pelo usuário */}
            {tabs.map((tab, index) => {
              const isSelected = activeTabId === tab.id;
              const isHovered = dragHoverTarget === tab.id;
              const nextTab = tabs[index + 1];
              const isNextActiveOrHovered =
                Boolean(nextTab) &&
                (activeTabId === nextTab.id || dragHoverTarget === nextTab.id);
              const showRightDivider =
                showDividers &&
                Boolean(nextTab) &&
                !isSelected &&
                !isHovered &&
                !isNextActiveOrHovered;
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
                    style={renameTabStyle}
                    className={`relative z-20 flex shrink-0 items-center gap-1 border border-b-0 border-[var(--vn-border-subtle)] px-2 ${tabMotionClass}`}
                  >
                    <span
                      aria-hidden="true"
                      style={tabAccentStyle}
                      className="vn-tab-accent-in pointer-events-none absolute top-0 h-[2px] rounded-full"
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
                      style={{ fontSize: `${tabFontSize}px` }}
                      className="min-w-0 flex-1 rounded-md bg-[var(--vn-card)] px-2 py-0.5 font-semibold text-[var(--vn-text)] focus:outline-none focus:ring-1 focus:ring-[var(--vn-accent)]"
                    />
                    <button
                      type="button"
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={(event) => handleRequestCloseTab(event, tab, count)}
                      aria-label={`Excluir guia ${tab.name}`}
                      title="Excluir guia"
                      className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-[var(--vn-muted)] transition-[background-color,color] duration-150 hover:bg-[#3A1E20] hover:text-[#F48A8A]"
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
                  style={{
                    ...tabBaseFlexStyle,
                    ...(isSelected
                      ? { backgroundColor: 'var(--vn-bg)' }
                      : isHovered
                        ? { backgroundColor: 'var(--vn-accent-soft)' }
                        : undefined),
                  }}
                  className={`group relative flex min-w-[88px] items-center border border-b-0 transition-[background-color,color,border-color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] whitespace-nowrap sm:min-w-[96px] ${tabMotionClass} ${
                    isSelected
                      ? 'z-20 border-[var(--vn-border-subtle)] text-[var(--vn-text)]'
                      : isHovered
                        ? 'z-20 border-[var(--vn-accent)] text-[var(--vn-text)]'
                        : 'border-transparent text-[var(--vn-muted)] hover:bg-[var(--vn-surface-alt)] hover:text-[var(--vn-text)]'
                  }`}
                >
                  {(isSelected || isHovered) && (
                    <span
                      aria-hidden="true"
                      style={tabAccentStyle}
                      className="vn-tab-accent-in pointer-events-none absolute top-0 h-[2px] rounded-full"
                    />
                  )}
                  {!isSelected && !isHovered && (
                    <span
                      aria-hidden="true"
                      style={{
                        backgroundColor: 'var(--vn-muted)',
                        left: `${tabAccentInset}px`,
                        right: `${tabAccentInset}px`,
                      }}
                      className="pointer-events-none absolute top-0 h-[2px] origin-center scale-x-0 rounded-full opacity-0 transition-[transform,opacity] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-x-100 group-hover:opacity-40"
                    />
                  )}

                  <button
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => onSelectTab(tab.id)}
                    onDoubleClick={() => handleStartRename(tab.id, tab.name)}
                    title={`${tab.name} (duplo clique para renomear)`}
                    style={{
                      fontSize: `${tabFontSize}px`,
                      paddingLeft: `${tabPaddingX}px`,
                      paddingRight: isSelected
                        ? `${activeTabPaddingRight}px`
                        : `${tabPaddingX}px`,
                    }}
                    className="flex h-full min-w-0 flex-1 cursor-pointer items-center justify-between gap-1.5 transition-colors duration-150"
                  >
                    <span
                      className={`min-w-0 flex-1 truncate text-left ${
                        isSelected ? 'font-semibold' : 'font-medium'
                      }`}
                    >
                      {tab.name}
                    </span>
                    <span
                      style={{ fontSize: `${Math.max(10, tabFontSize - 1)}px` }}
                      className="shrink-0 font-normal text-[var(--vn-muted)] opacity-65 tabular-nums"
                    >
                      {count}
                    </span>
                  </button>

                  {isSelected && (
                    <button
                      type="button"
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={(event) => handleRequestCloseTab(event, tab, count)}
                      aria-label={`Excluir guia ${tab.name}`}
                      title="Excluir guia"
                      className="mr-1.5 flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-[var(--vn-muted)] opacity-75 transition-[opacity,background-color,color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#3A1E20] hover:text-[#F48A8A] hover:opacity-100"
                    >
                      <CloseIcon className="h-3 w-3" />
                    </button>
                  )}

                  {!isSelected && (
                    <div
                      style={{
                        background:
                          'linear-gradient(to right, transparent, var(--vn-surface-alt) 38%)',
                      }}
                      className="pointer-events-none absolute top-1 right-1 bottom-1 flex items-center pl-4 opacity-0 transition-opacity duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:pointer-events-auto group-hover:opacity-100 focus-within:pointer-events-auto focus-within:opacity-100"
                    >
                      <button
                        type="button"
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={(event) => handleRequestCloseTab(event, tab, count)}
                        aria-label={`Excluir guia ${tab.name}`}
                        title="Excluir guia"
                        className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-[var(--vn-muted)] transition-[background-color,color] duration-150 hover:bg-[#3A1E20] hover:text-[#F48A8A]"
                      >
                        <CloseIcon className="h-3 w-3" />
                      </button>
                    </div>
                  )}

                  {showRightDivider && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute top-2.5 right-0 bottom-2.5 w-px bg-[var(--vn-border)] opacity-65 transition-opacity duration-150 group-hover:opacity-0"
                    />
                  )}
                </div>
              );
            })}
          </div>

          <div
            style={{
              backgroundColor: 'var(--vn-tabbar-bg)',
              height: `${Math.max(25, tabHeight - 1)}px`,
            }}
            className="sticky right-0 z-30 mb-px flex shrink-0 items-center pl-1 pr-1"
          >
            <button
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onClick={handleCreateTabClick}
              aria-label="Nova guia de notas"
              title="Nova guia"
              className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full text-[var(--vn-muted)] transition-[transform,background-color,color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[var(--vn-surface-alt)] hover:text-[var(--vn-accent)] active:scale-95"
            >
              <PlusIcon className="h-4 w-4" />
            </button>
          </div>
        </nav>

        {/* Ações fixas à direita, alinhadas na mesma linha das guias */}
        <div className="relative z-10 flex h-full shrink-0 items-center gap-0.5 pr-2 pl-1 sm:gap-1 sm:pr-3">
          <PWAInstallButton heightPx={controlHeight} radiusPx={8} />
          <FullscreenButton
            heightPx={controlHeight}
            onUnavailable={onNotify}
          />
          <button
            type="button"
            data-settings-toggle="true"
            aria-expanded={isSettingsOpen}
            onClick={onOpenSettings}
            aria-label={isSettingsOpen ? 'Fechar configurações' : 'Abrir configurações'}
            title="Configurações"
            style={{ height: `${controlHeight}px` }}
            className={`inline-flex min-w-[34px] shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-2 text-[13px] font-medium transition-[background-color,color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] sm:px-2.5 whitespace-nowrap ${
              isSettingsOpen
                ? 'bg-[var(--vn-surface-alt)] text-[var(--vn-text)]'
                : 'bg-transparent text-[var(--vn-muted)] hover:bg-[var(--vn-surface-alt)] hover:text-[var(--vn-text)]'
            }`}
          >
            <SettingsIcon className="h-4 w-4 shrink-0" />
            <span className="hidden sm:inline">Ajustes</span>
          </button>
        </div>
      </div>

      {/* Confirmação discreta quando tenta excluir guia com notas */}
      {confirmCloseTab && (
        <div className="vn-animate-fade-up border-b border-[var(--vn-border-subtle)] bg-[var(--vn-bg)]">
          <div className="flex w-full flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-[13px] sm:px-6">
            <span className="text-[var(--vn-muted)]">
              A guia{' '}
              <strong className="font-semibold text-[var(--vn-text)]">
                {confirmCloseTab.name}
              </strong>{' '}
              tem anotações dentro. Ao excluir, elas serão movidas para{' '}
              <strong className="font-semibold text-[var(--vn-text)]">
                {confirmCloseTab.targetName}
              </strong>
              .
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmCloseTab(null)}
                className="cursor-pointer rounded-lg px-3 py-1.5 text-[13px] font-medium text-[var(--vn-text)] transition-colors duration-150 hover:bg-[var(--vn-card)]"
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
                className="cursor-pointer rounded-lg px-3.5 py-1.5 text-[13px] font-semibold transition-opacity duration-150 hover:opacity-90"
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
