import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppearanceSettings,
  NoteFolder,
  SttEngine,
  TabIconId,
  TtsEngine,
} from '../types/note';
import {
  CloseIcon,
  HelpIcon,
  LoaderIcon,
  MicIcon,
  NeuralVoiceIcon,
  OfflineMicIcon,
  PaletteIcon,
  PlusIcon,
  SettingsIcon,
  VolumeIcon,
} from './Icons';
import { FullscreenButton } from './FullscreenButton';
import { PWAInstallButton } from './PWAInstallButton';
import { renderTabIcon, TabCustomizePopover } from './TabCustomizePopover';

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
  onReorderTabs: (
    sourceId: ActiveTabId,
    targetId: ActiveTabId,
    position: 'before' | 'after',
  ) => void;
  onUpdateTabAppearance: (
    tabId: ActiveTabId,
    patch: { color?: string | null; icon?: TabIconId | null },
  ) => void;
  onDropNoteOnTab: (noteId: string, folderId: string | undefined) => void;
  isSettingsOpen?: boolean;
  onOpenSettings: () => void;
  isHelpOpen?: boolean;
  onOpenHelp: () => void;
  sttEngine: SttEngine;
  isVoskLoading?: boolean;
  onToggleSttEngine: () => void;
  ttsEngine: TtsEngine;
  isTtsPreparing?: boolean;
  onToggleTtsEngine: () => void;
  onNotify?: (message: string) => void;
}

interface RenderedTabItem {
  id: ActiveTabId;
  kind: 'principal' | 'folder';
  name: string;
  count: number;
  color?: string;
  icon?: TabIconId;
  folder?: NoteFolder;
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
  onReorderTabs,
  onUpdateTabAppearance,
  onDropNoteOnTab,
  isSettingsOpen = false,
  onOpenSettings,
  isHelpOpen = false,
  onOpenHelp,
  sttEngine,
  isVoskLoading = false,
  onToggleSttEngine,
  ttsEngine,
  isTtsPreparing = false,
  onToggleTtsEngine,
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
  const [draggedTabId, setDraggedTabId] = useState<ActiveTabId | null>(null);
  const [tabDropTarget, setTabDropTarget] = useState<{
    targetId: ActiveTabId;
    position: 'before' | 'after';
  } | null>(null);
  const [customizingTab, setCustomizingTab] = useState<{
    id: ActiveTabId;
    rect: DOMRect;
  } | null>(null);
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
  const draggedTabIdRef = useRef<ActiveTabId | null>(null);
  const tabRowRefs = useRef<Record<string, HTMLDivElement | null>>({});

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

  const orderedTabs = useMemo<RenderedTabItem[]>(() => {
    const list: RenderedTabItem[] = tabs.map((tab) => ({
      id: tab.id,
      kind: 'folder',
      name: tab.name,
      count: tabCounts[tab.id] ?? 0,
      color: tab.color,
      icon: tab.icon,
      folder: tab,
    }));

    const principalItem: RenderedTabItem = {
      id: 'principal',
      kind: 'principal',
      name: principalName,
      count: principalCount,
      color: appearance.principalTabColor,
      icon: appearance.principalTabIcon,
    };

    const insertAt = Math.min(
      list.length,
      Math.max(0, appearance.principalTabIndex ?? 0),
    );
    list.splice(insertAt, 0, principalItem);
    return list;
  }, [
    appearance.principalTabColor,
    appearance.principalTabIcon,
    appearance.principalTabIndex,
    principalCount,
    principalName,
    tabCounts,
    tabs,
  ]);

  // Fecha popover se a guia personalizada não existir mais
  useEffect(() => {
    if (
      customizingTab &&
      !orderedTabs.some((item) => item.id === customizingTab.id)
    ) {
      setCustomizingTab(null);
    }
  }, [customizingTab, orderedTabs]);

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
    setCustomizingTab(null);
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
    setCustomizingTab(null);
    if (renamingId && renamingId !== targetId && !renameHandledRef.current) {
      renameHandledRef.current = true;
      commitRename(renamingId, renameDraft);
    }
    renameHandledRef.current = false;
    setRenamingId(targetId);
    setRenameDraft(currentName);
  };

  const openCustomizeForTab = (
    tabId: ActiveTabId,
    anchorElement?: HTMLElement | null,
  ) => {
    const rowEl = tabRowRefs.current[tabId] ?? anchorElement;
    if (!rowEl) {
      return;
    }
    const rect = rowEl.getBoundingClientRect();
    setCustomizingTab((current) =>
      current?.id === tabId ? null : { id: tabId, rect },
    );
  };

  const isInternalNoteDrag = (event: React.DragEvent<HTMLElement>) =>
    Array.from(event.dataTransfer?.types ?? []).includes(
      'application/x-voznota-note',
    );

  const isInternalTabDrag = (event: React.DragEvent<HTMLElement>) =>
    draggedTabIdRef.current !== null ||
    Array.from(event.dataTransfer?.types ?? []).includes(
      'application/x-voznota-tab',
    );

  const handleTabDragStart = (
    event: React.DragEvent<HTMLElement>,
    tabId: ActiveTabId,
  ) => {
    if (renamingId !== null || customizingTab !== null) {
      event.preventDefault();
      return;
    }
    draggedTabIdRef.current = tabId;
    setDraggedTabId(tabId);
    setTabDropTarget(null);
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('application/x-voznota-tab', tabId);
  };

  const handleTabDragEnd = () => {
    draggedTabIdRef.current = null;
    setDraggedTabId(null);
    setTabDropTarget(null);
  };

  const handleTabDragOver = (
    event: React.DragEvent<HTMLElement>,
    targetId: ActiveTabId,
  ) => {
    if (isInternalTabDrag(event)) {
      event.preventDefault();
      event.stopPropagation();
      if (event.dataTransfer) {
        event.dataTransfer.dropEffect = 'move';
      }
      if (draggedTabIdRef.current === targetId) {
        if (tabDropTarget !== null) {
          setTabDropTarget(null);
        }
        return;
      }
      const rect = event.currentTarget.getBoundingClientRect();
      const position: 'before' | 'after' =
        event.clientX < rect.left + rect.width / 2 ? 'before' : 'after';
      if (
        tabDropTarget?.targetId !== targetId ||
        tabDropTarget.position !== position
      ) {
        setTabDropTarget({ targetId, position });
      }
      return;
    }

    if (!isInternalNoteDrag(event)) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'move';
    }
    if (dragHoverTarget !== targetId) {
      setDragHoverTarget(targetId);
    }
  };

  const handleTabDragLeave = (
    event: React.DragEvent<HTMLElement>,
    targetId: ActiveTabId,
  ) => {
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) {
      return;
    }
    setDragHoverTarget((current) => (current === targetId ? null : current));
    setTabDropTarget((current) =>
      current?.targetId === targetId ? null : current,
    );
  };

  const handleTabDrop = (
    event: React.DragEvent<HTMLElement>,
    targetItem: RenderedTabItem,
  ) => {
    const sourceTabId =
      draggedTabIdRef.current ||
      event.dataTransfer?.getData('application/x-voznota-tab');

    if (sourceTabId) {
      event.preventDefault();
      event.stopPropagation();
      const rect = event.currentTarget.getBoundingClientRect();
      const fallbackPos: 'before' | 'after' =
        event.clientX < rect.left + rect.width / 2 ? 'before' : 'after';
      const pos =
        tabDropTarget?.targetId === targetItem.id
          ? tabDropTarget.position
          : fallbackPos;
      draggedTabIdRef.current = null;
      setDraggedTabId(null);
      setTabDropTarget(null);
      if (sourceTabId !== targetItem.id) {
        onReorderTabs(sourceTabId, targetItem.id, pos);
      }
      return;
    }

    const noteId = event.dataTransfer?.getData('application/x-voznota-note');
    setDragHoverTarget(null);
    if (!noteId) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    onDropNoteOnTab(
      noteId,
      targetItem.kind === 'folder' ? targetItem.id : undefined,
    );
  };

  const deleteTabWithAnimation = useCallback(
    (tabId: string) => {
      if (closingTabIds[tabId]) {
        return;
      }
      setCustomizingTab((current) => (current?.id === tabId ? null : current));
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

  const canClosePrincipal = tabs.length > 0;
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

  const customizingItem = customizingTab
    ? orderedTabs.find((item) => item.id === customizingTab.id) ?? null
    : null;
  const customizingIndex = customizingItem
    ? orderedTabs.findIndex((item) => item.id === customizingItem.id)
    : -1;

  // Mantém compatibilidade com props existentes enquanto a busca está oculta
  void searchQuery;
  void searchInputRef;
  void onSearchChange;

  return (
    <header
      data-print-ignore="true"
      className="w-full shrink-0 transition-[background-color,color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)]"
    >
      {/* Barra única no topo absoluto: guias arrastáveis à esquerda + ações fixas à direita */}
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
            {orderedTabs.map((item, index) => {
              const isPrincipal = item.kind === 'principal';
              const isSelected = activeTabId === item.id;
              const isHovered = dragHoverTarget === item.id;
              const isBeingDragged = draggedTabId === item.id;
              const dropIndicator =
                tabDropTarget?.targetId === item.id
                  ? tabDropTarget.position
                  : null;
              const nextItem = orderedTabs[index + 1];
              const isNextActiveOrHovered =
                Boolean(nextItem) &&
                (activeTabId === nextItem.id ||
                  dragHoverTarget === nextItem.id);
              const showRightDivider =
                showDividers &&
                Boolean(nextItem) &&
                !isSelected &&
                !isHovered &&
                !isNextActiveOrHovered;

              const canClose = !isPrincipal || canClosePrincipal;
              const isEntering = !isPrincipal && Boolean(enteringTabIds[item.id]);
              const isClosing = Boolean(closingTabIds[item.id]);
              const tabMotionClass = isClosing
                ? 'vn-tab-exit'
                : isEntering
                  ? 'vn-tab-enter'
                  : '';

              const customColor = item.color;
              const accentBarColor = customColor ?? 'var(--vn-accent)';
              const tabAccentStyle: React.CSSProperties = {
                backgroundColor: accentBarColor,
                left: `${tabAccentInset}px`,
                right: `${tabAccentInset}px`,
              };

              if (renamingId === item.id) {
                return (
                  <div
                    key={`${item.id}-rename`}
                    style={{
                      ...renameTabStyle,
                      ...(customColor
                        ? {
                            backgroundColor: `color-mix(in srgb, ${customColor} 14%, var(--vn-bg))`,
                          }
                        : undefined),
                    }}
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
                      aria-label={`Renomear guia ${item.name}`}
                      style={{ fontSize: `${tabFontSize}px` }}
                      className="min-w-0 flex-1 rounded-md bg-[var(--vn-card)] px-2 py-0.5 font-semibold text-[var(--vn-text)] focus:outline-none focus:ring-1 focus:ring-[var(--vn-accent)]"
                    />
                    {canClose && (
                      <button
                        type="button"
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={(event) =>
                          isPrincipal
                            ? handleRequestClosePrincipal(event)
                            : item.folder &&
                              handleRequestCloseTab(
                                event,
                                item.folder,
                                item.count,
                              )
                        }
                        aria-label={`Excluir guia ${item.name}`}
                        title="Excluir guia"
                        className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-[var(--vn-muted)] transition-[background-color,color] duration-150 hover:bg-[#3A1E20] hover:text-[#F48A8A]"
                      >
                        <CloseIcon className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                );
              }

              const rowBgStyle: React.CSSProperties | undefined = isSelected
                ? customColor
                  ? {
                      backgroundColor: `color-mix(in srgb, ${customColor} 15%, var(--vn-bg))`,
                    }
                  : { backgroundColor: 'var(--vn-bg)' }
                : isHovered
                  ? { backgroundColor: 'var(--vn-accent-soft)' }
                  : customColor
                    ? {
                        backgroundColor: `color-mix(in srgb, ${customColor} 8%, transparent)`,
                      }
                    : undefined;

              return (
                <div
                  key={item.id}
                  ref={(el) => {
                    tabRowRefs.current[item.id] = el;
                  }}
                  draggable={renamingId === null && customizingTab === null}
                  onDragStart={(event) => handleTabDragStart(event, item.id)}
                  onDragEnd={handleTabDragEnd}
                  onDragOver={(event) => handleTabDragOver(event, item.id)}
                  onDragLeave={(event) => handleTabDragLeave(event, item.id)}
                  onDrop={(event) => handleTabDrop(event, item)}
                  onContextMenu={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    openCustomizeForTab(item.id, event.currentTarget);
                  }}
                  style={{
                    ...tabBaseFlexStyle,
                    ...rowBgStyle,
                  }}
                  className={`group relative flex min-w-[88px] items-center border border-b-0 transition-[background-color,color,border-color,opacity] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] whitespace-nowrap sm:min-w-[96px] ${tabMotionClass} ${
                    isBeingDragged ? 'opacity-45' : ''
                  } ${
                    isSelected
                      ? 'z-20 border-[var(--vn-border-subtle)] text-[var(--vn-text)]'
                      : isHovered
                        ? 'z-20 border-[var(--vn-accent)] text-[var(--vn-text)]'
                        : 'border-transparent text-[var(--vn-muted)] hover:bg-[var(--vn-surface-alt)] hover:text-[var(--vn-text)]'
                  }`}
                >
                  {/* Indicador vertical ao arrastar outra guia sobre esta */}
                  {dropIndicator === 'before' && (
                    <span
                      aria-hidden="true"
                      style={{
                        backgroundColor: 'var(--vn-accent)',
                        boxShadow: '0 0 8px var(--vn-accent)',
                      }}
                      className="pointer-events-none absolute top-1 bottom-1 left-0 z-30 w-[2.5px] rounded-full"
                    />
                  )}
                  {dropIndicator === 'after' && (
                    <span
                      aria-hidden="true"
                      style={{
                        backgroundColor: 'var(--vn-accent)',
                        boxShadow: '0 0 8px var(--vn-accent)',
                      }}
                      className="pointer-events-none absolute top-1 right-0 bottom-1 z-30 w-[2.5px] rounded-full"
                    />
                  )}

                  {/* Barra superior colorida / destaque da guia */}
                  {isSelected || isHovered ? (
                    <span
                      aria-hidden="true"
                      style={tabAccentStyle}
                      className="vn-tab-accent-in pointer-events-none absolute top-0 h-[2.5px] rounded-full"
                    />
                  ) : customColor ? (
                    <span
                      aria-hidden="true"
                      style={tabAccentStyle}
                      className="pointer-events-none absolute top-0 h-[2px] rounded-full opacity-75 transition-opacity duration-150 group-hover:opacity-100"
                    />
                  ) : (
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
                    onClick={() => onSelectTab(item.id)}
                    onDoubleClick={() => handleStartRename(item.id, item.name)}
                    title={`${item.name} (arraste para reordenar · duplo clique para renomear · clique direito para cor/ícone)`}
                    style={{
                      fontSize: `${tabFontSize}px`,
                      paddingLeft: `${tabPaddingX}px`,
                      paddingRight: isSelected
                        ? `${activeTabPaddingRight}px`
                        : `${tabPaddingX}px`,
                    }}
                    className="flex h-full min-w-0 flex-1 cursor-pointer items-center justify-between gap-1.5 transition-colors duration-150"
                  >
                    <span className="flex min-w-0 flex-1 items-center gap-1.5">
                      {item.icon ? (
                        <span
                          style={{
                            color:
                              customColor ??
                              (isSelected ? 'var(--vn-accent)' : 'currentColor'),
                          }}
                          className="shrink-0"
                        >
                          {renderTabIcon(item.icon, 'h-3.5 w-3.5')}
                        </span>
                      ) : customColor ? (
                        <span
                          aria-hidden="true"
                          style={{ backgroundColor: customColor }}
                          className="h-2 w-2 shrink-0 rounded-full"
                        />
                      ) : null}
                      <span
                        className={`min-w-0 flex-1 truncate text-left ${
                          isSelected ? 'font-semibold' : 'font-medium'
                        }`}
                      >
                        {item.name}
                      </span>
                    </span>
                    <span
                      style={{ fontSize: `${Math.max(10, tabFontSize - 1)}px` }}
                      className="shrink-0 font-normal text-[var(--vn-muted)] opacity-65 tabular-nums"
                    >
                      {item.count}
                    </span>
                  </button>

                  {isSelected ? (
                    <div className="mr-1.5 flex shrink-0 items-center gap-0.5">
                      <button
                        type="button"
                        data-tab-customize-trigger="true"
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={(event) => {
                          event.stopPropagation();
                          openCustomizeForTab(item.id, event.currentTarget);
                        }}
                        aria-label={`Cor e ícone da guia ${item.name}`}
                        title="Cor e ícone da guia"
                        className={`flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-[var(--vn-muted)] transition-[opacity,background-color,color] duration-150 hover:bg-[var(--vn-surface-alt)] hover:text-[var(--vn-text)] ${
                          customizingTab?.id === item.id
                            ? 'bg-[var(--vn-surface-alt)] text-[var(--vn-text)] opacity-100'
                            : 'opacity-0 focus-visible:opacity-100 group-hover:opacity-85 hover:opacity-100'
                        }`}
                      >
                        <PaletteIcon className="h-3.5 w-3.5" />
                      </button>

                      {canClose && (
                        <button
                          type="button"
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={(event) =>
                            isPrincipal
                              ? handleRequestClosePrincipal(event)
                              : item.folder &&
                                handleRequestCloseTab(
                                  event,
                                  item.folder,
                                  item.count,
                                )
                          }
                          aria-label={`Excluir guia ${item.name}`}
                          title="Excluir guia"
                          className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-[var(--vn-muted)] opacity-75 transition-[opacity,background-color,color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#3A1E20] hover:text-[#F48A8A] hover:opacity-100"
                        >
                          <CloseIcon className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  ) : (
                    <div
                      style={{
                        background:
                          'linear-gradient(to right, transparent, var(--vn-surface-alt) 32%)',
                      }}
                      className="pointer-events-none absolute top-1 right-1 bottom-1 flex items-center gap-0.5 pl-4 opacity-0 transition-opacity duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:pointer-events-auto group-hover:opacity-100 focus-within:pointer-events-auto focus-within:opacity-100"
                    >
                      <button
                        type="button"
                        data-tab-customize-trigger="true"
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={(event) => {
                          event.stopPropagation();
                          openCustomizeForTab(item.id, event.currentTarget);
                        }}
                        aria-label={`Cor e ícone da guia ${item.name}`}
                        title="Cor e ícone da guia"
                        className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-[var(--vn-muted)] transition-[background-color,color] duration-150 hover:bg-[var(--vn-card)] hover:text-[var(--vn-text)]"
                      >
                        <PaletteIcon className="h-3.5 w-3.5" />
                      </button>
                      {canClose && (
                        <button
                          type="button"
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={(event) =>
                            isPrincipal
                              ? handleRequestClosePrincipal(event)
                              : item.folder &&
                                handleRequestCloseTab(
                                  event,
                                  item.folder,
                                  item.count,
                                )
                          }
                          aria-label={`Excluir guia ${item.name}`}
                          title="Excluir guia"
                          className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-[var(--vn-muted)] transition-[background-color,color] duration-150 hover:bg-[#3A1E20] hover:text-[#F48A8A]"
                        >
                          <CloseIcon className="h-3 w-3" />
                        </button>
                      )}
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
        <div className="relative z-10 flex h-full shrink-0 items-center gap-0.5 pr-1.5 pl-1">
          <PWAInstallButton heightPx={controlHeight} radiusPx={8} />
          <FullscreenButton
            heightPx={controlHeight}
            onUnavailable={onNotify}
          />
          <button
            type="button"
            data-stt-toggle="true"
            aria-pressed={sttEngine === 'vosk'}
            onClick={onToggleSttEngine}
            aria-label={
              sttEngine === 'vosk'
                ? 'Escuta offline (Vosk) ativa. Clique para usar o reconhecimento do navegador.'
                : 'Escuta pelo navegador ativa. Clique para usar o Vosk offline.'
            }
            title={
              sttEngine === 'vosk'
                ? 'Escuta: Vosk offline · clique para alternar'
                : 'Escuta: Navegador (Web Speech) · clique para alternar'
            }
            style={{
              height: `${controlHeight}px`,
              ...(sttEngine === 'vosk'
                ? {
                    backgroundColor: 'var(--vn-accent-soft)',
                    color: 'var(--vn-accent)',
                  }
                : undefined),
            }}
            className={`inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-2 text-[12px] font-medium transition-[background-color,color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              sttEngine === 'vosk'
                ? ''
                : 'bg-transparent text-[var(--vn-muted)] hover:bg-[var(--vn-surface-alt)] hover:text-[var(--vn-text)]'
            }`}
          >
            {isVoskLoading && sttEngine === 'vosk' ? (
              <LoaderIcon className="h-4 w-4 shrink-0 animate-spin" />
            ) : sttEngine === 'vosk' ? (
              <OfflineMicIcon className="h-4 w-4 shrink-0" />
            ) : (
              <MicIcon className="h-4 w-4 shrink-0" />
            )}
            <span className="hidden sm:inline">
              {sttEngine === 'vosk' ? 'Vosk' : 'Web'}
            </span>
          </button>
          <button
            type="button"
            data-tts-toggle="true"
            aria-pressed={ttsEngine === 'piper'}
            onClick={onToggleTtsEngine}
            aria-label={
              ttsEngine === 'piper'
                ? 'Modo de voz neural offline (Piper) ativo. Clique para usar o leitor do navegador.'
                : 'Leitor do navegador ativo. Clique para usar a voz neural offline (Piper).'
            }
            title={
              ttsEngine === 'piper'
                ? 'Leitura: Voz offline (Piper) · clique para alternar'
                : 'Leitura: Leitor do navegador · clique para alternar'
            }
            style={{
              height: `${controlHeight}px`,
              ...(ttsEngine === 'piper'
                ? {
                    backgroundColor: 'var(--vn-accent-soft)',
                    color: 'var(--vn-accent)',
                  }
                : undefined),
            }}
            className={`inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-2 text-[12px] font-medium transition-[background-color,color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              ttsEngine === 'piper'
                ? ''
                : 'bg-transparent text-[var(--vn-muted)] hover:bg-[var(--vn-surface-alt)] hover:text-[var(--vn-text)]'
            }`}
          >
            {isTtsPreparing && ttsEngine === 'piper' ? (
              <LoaderIcon className="h-4 w-4 shrink-0 animate-spin" />
            ) : ttsEngine === 'piper' ? (
              <NeuralVoiceIcon className="h-4 w-4 shrink-0" />
            ) : (
              <VolumeIcon className="h-4 w-4 shrink-0" />
            )}
            <span className="hidden sm:inline">
              {ttsEngine === 'piper' ? 'Piper' : 'Navegador'}
            </span>
          </button>
          <button
            type="button"
            data-help-toggle="true"
            aria-expanded={isHelpOpen}
            onClick={onOpenHelp}
            aria-label={isHelpOpen ? 'Fechar ajuda' : 'Abrir ajuda'}
            title="Ajuda"
            style={{ height: `${controlHeight}px`, width: `${controlHeight}px` }}
            className={`inline-flex shrink-0 cursor-pointer items-center justify-center rounded-lg transition-[background-color,color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              isHelpOpen
                ? 'bg-[var(--vn-surface-alt)] text-[var(--vn-text)]'
                : 'bg-transparent text-[var(--vn-muted)] hover:bg-[var(--vn-surface-alt)] hover:text-[var(--vn-text)]'
            }`}
          >
            <HelpIcon className="h-4 w-4 shrink-0" />
          </button>
          <button
            type="button"
            data-settings-toggle="true"
            aria-expanded={isSettingsOpen}
            onClick={onOpenSettings}
            aria-label={isSettingsOpen ? 'Fechar configurações' : 'Abrir configurações'}
            title="Ajustes"
            style={{ height: `${controlHeight}px`, width: `${controlHeight}px` }}
            className={`inline-flex shrink-0 cursor-pointer items-center justify-center rounded-lg transition-[background-color,color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              isSettingsOpen
                ? 'bg-[var(--vn-surface-alt)] text-[var(--vn-text)]'
                : 'bg-transparent text-[var(--vn-muted)] hover:bg-[var(--vn-surface-alt)] hover:text-[var(--vn-text)]'
            }`}
          >
            <SettingsIcon className="h-4 w-4 shrink-0" />
          </button>
        </div>
      </div>

      {/* Popover de personalização por guia (cor, ícone, posição e renomear) */}
      {customizingTab && customizingItem && (
        <TabCustomizePopover
          tabName={customizingItem.name}
          color={customizingItem.color}
          icon={customizingItem.icon}
          anchorRect={customizingTab.rect}
          appearance={appearance}
          canMoveLeft={customizingIndex > 0}
          canMoveRight={
            customizingIndex >= 0 && customizingIndex < orderedTabs.length - 1
          }
          onChangeColor={(color) =>
            onUpdateTabAppearance(customizingItem.id, {
              color: color ?? null,
            })
          }
          onChangeIcon={(icon) =>
            onUpdateTabAppearance(customizingItem.id, {
              icon: icon ?? null,
            })
          }
          onRename={() =>
            handleStartRename(customizingItem.id, customizingItem.name)
          }
          onMoveLeft={() => {
            if (customizingIndex > 0) {
              const target = orderedTabs[customizingIndex - 1];
              onReorderTabs(customizingItem.id, target.id, 'before');
            }
          }}
          onMoveRight={() => {
            if (
              customizingIndex >= 0 &&
              customizingIndex < orderedTabs.length - 1
            ) {
              const target = orderedTabs[customizingIndex + 1];
              onReorderTabs(customizingItem.id, target.id, 'after');
            }
          }}
          onClose={() => setCustomizingTab(null)}
        />
      )}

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
                  const id = confirmCloseTab.id;
                  setConfirmCloseTab(null);
                  deleteTabWithAnimation(id);
                }}
                className="cursor-pointer rounded-lg bg-[#E05252] px-3 py-1.5 text-[13px] font-semibold text-white transition-opacity duration-150 hover:opacity-90"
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
