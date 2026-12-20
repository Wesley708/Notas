import { useEffect, useRef, useState } from 'react';
import { AppearanceSettings, NoteFolder } from '../types/note';
import { CloseIcon, PlusIcon } from './Icons';

export type ActiveTabId = 'principal' | string;

interface ChromeTabBarProps {
  tabs: NoteFolder[];
  activeTabId: ActiveTabId;
  principalName: string;
  tabCounts: Record<string, number>;
  isDraggingNote: boolean;
  appearance: AppearanceSettings;
  onSelectTab: (tabId: ActiveTabId) => void;
  onCreateTab: () => void;
  onRenamePrincipal: (name: string) => void;
  onRenameTab: (id: string, name: string) => void;
  onDeleteTab: (id: string) => void;
  onDropNoteOnTab: (noteId: string, folderId: string | undefined) => void;
}

export function ChromeTabBar({
  tabs,
  activeTabId,
  principalName,
  tabCounts,
  isDraggingNote,
  appearance,
  onSelectTab,
  onCreateTab,
  onRenamePrincipal,
  onRenameTab,
  onDeleteTab,
  onDropNoteOnTab,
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
  const pendingEditNewTabRef = useRef(false);
  const prevTabIdsRef = useRef<string[]>(tabs.map((t) => t.id));

  useEffect(() => {
    if (renamingId) {
      renameInputRef.current?.focus();
      renameInputRef.current?.select();
    }
  }, [renamingId]);

  useEffect(() => {
    const prevIds = prevTabIdsRef.current;
    if (pendingEditNewTabRef.current && tabs.length > prevIds.length) {
      const created = tabs.find((t) => !prevIds.includes(t.id));
      pendingEditNewTabRef.current = false;
      if (created) {
        setRenamingId(created.id);
        setRenameDraft(created.name);
      }
    }
    prevTabIdsRef.current = tabs.map((t) => t.id);
  }, [tabs]);

  useEffect(() => {
    if (!isDraggingNote) {
      setDragHoverTarget(null);
    }
  }, [isDraggingNote]);

  useEffect(() => {
    setConfirmCloseTab(null);
  }, [activeTabId]);

  const handleSubmitRename = () => {
    if (!renamingId) {
      return;
    }
    const trimmed = renameDraft.trim();
    if (renamingId === 'principal') {
      if (trimmed && trimmed !== principalName) {
        onRenamePrincipal(trimmed);
      }
    } else {
      const targetTab = tabs.find((t) => t.id === renamingId);
      if (trimmed && targetTab && trimmed !== targetTab.name) {
        onRenameTab(renamingId, trimmed);
      }
    }
    setRenamingId(null);
    setRenameDraft('');
  };

  const handleCancelRename = () => {
    setRenamingId(null);
    setRenameDraft('');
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
  const plusSize = Math.min(34, Math.max(24, appearance.tabHeight - 6));

  return (
    <div
      data-print-ignore="true"
      style={{ backgroundColor: 'var(--vn-tabbar-bg)' }}
      className="shrink-0 border-b border-[var(--vn-border-subtle)] px-2 pt-2 transition-colors duration-150 sm:px-4 lg:px-6"
    >
      <div
        role="tablist"
        aria-label="Guias de notas"
        style={{ gap: `${appearance.tabGap}px` }}
        className="vn-no-scrollbar flex items-end overflow-x-auto"
      >
        {/* Guia principal fixa (editável ao clicar) */}
        {renamingId === 'principal' ? (
          <div
            style={{
              height: `${appearance.tabHeight}px`,
              paddingLeft: `${appearance.tabPaddingX}px`,
              paddingRight: `${appearance.tabPaddingX}px`,
              borderTopLeftRadius: `${appearance.tabRadius}px`,
              borderTopRightRadius: `${appearance.tabRadius}px`,
              backgroundColor: 'var(--vn-bg)',
              borderColor: 'var(--vn-accent)',
            }}
            className="relative z-10 -mb-px flex shrink-0 items-center border border-b-[var(--vn-bg)]"
          >
            <span
              aria-hidden="true"
              style={{ backgroundColor: 'var(--vn-accent)' }}
              className="absolute top-0 right-3 left-3 h-[2px] rounded-b-full"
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
                  handleSubmitRename();
                } else if (event.key === 'Escape') {
                  event.preventDefault();
                  handleCancelRename();
                }
              }}
              aria-label={`Renomear guia ${principalName}`}
              style={{
                fontSize: `${appearance.tabFontSize}px`,
                maxWidth: `${appearance.tabMaxWidth}px`,
              }}
              className="w-28 bg-transparent font-semibold text-[var(--vn-text)] focus:outline-none"
            />
          </div>
        ) : (
          <button
            type="button"
            role="tab"
            aria-selected={isPrincipalActive}
            onClick={() => {
              onSelectTab('principal');
              setRenamingId('principal');
              setRenameDraft(principalName);
            }}
            onDragOver={(event) => handleTabDragOver(event, 'principal')}
            onDragLeave={() => handleTabDragLeave('principal')}
            onDrop={(event) => handleTabDrop(event, undefined)}
            title="Clique para selecionar e editar o nome da guia"
            style={{
              height: `${appearance.tabHeight}px`,
              paddingLeft: `${appearance.tabPaddingX}px`,
              paddingRight: `${appearance.tabPaddingX}px`,
              fontSize: `${appearance.tabFontSize}px`,
              borderTopLeftRadius: `${appearance.tabRadius}px`,
              borderTopRightRadius: `${appearance.tabRadius}px`,
              ...(isPrincipalActive
                ? {
                    backgroundColor: 'var(--vn-bg)',
                    borderColor: 'var(--vn-border-subtle)',
                    color: 'var(--vn-text)',
                  }
                : isPrincipalHovered
                  ? {
                      backgroundColor: 'var(--vn-accent-soft)',
                      borderColor: 'var(--vn-accent)',
                      color: 'var(--vn-accent)',
                    }
                  : undefined),
            }}
            className={`group relative -mb-px flex shrink-0 cursor-pointer items-center border font-medium transition-colors duration-150 whitespace-nowrap ${
              isPrincipalActive
                ? 'z-10 border-b-[var(--vn-bg)] pb-px font-semibold'
                : isPrincipalHovered
                  ? 'z-10 border-b-transparent'
                  : 'border-transparent text-[var(--vn-muted)] hover:bg-[var(--vn-card)]/65 hover:text-[var(--vn-text)]'
            }`}
          >
            {isPrincipalActive && (
              <span
                aria-hidden="true"
                style={{ backgroundColor: 'var(--vn-accent)' }}
                className="absolute top-0 right-3 left-3 h-[2px] rounded-b-full"
              />
            )}
            <span
              style={{ maxWidth: `${appearance.tabMaxWidth}px` }}
              className="truncate"
            >
              {principalName}
            </span>
          </button>
        )}

        {/* Guias criadas pelo usuário estilo Chrome (editáveis ao clicar) */}
        {tabs.map((tab) => {
          const isSelected = activeTabId === tab.id;
          const isHovered = dragHoverTarget === tab.id;
          const count = tabCounts[tab.id] ?? 0;

          if (renamingId === tab.id) {
            return (
              <div
                key={tab.id}
                style={{
                  height: `${appearance.tabHeight}px`,
                  paddingLeft: `${appearance.tabPaddingX}px`,
                  paddingRight: `${Math.max(6, appearance.tabPaddingX - 6)}px`,
                  borderTopLeftRadius: `${appearance.tabRadius}px`,
                  borderTopRightRadius: `${appearance.tabRadius}px`,
                  backgroundColor: 'var(--vn-bg)',
                  borderColor: 'var(--vn-accent)',
                }}
                className="relative z-10 -mb-px flex shrink-0 items-center gap-1.5 border border-b-[var(--vn-bg)]"
              >
                <span
                  aria-hidden="true"
                  style={{ backgroundColor: 'var(--vn-accent)' }}
                  className="absolute top-0 right-3 left-3 h-[2px] rounded-b-full"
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
                      handleSubmitRename();
                    } else if (event.key === 'Escape') {
                      event.preventDefault();
                      handleCancelRename();
                    }
                  }}
                  aria-label={`Renomear guia ${tab.name}`}
                  style={{
                    fontSize: `${appearance.tabFontSize}px`,
                    maxWidth: `${appearance.tabMaxWidth}px`,
                  }}
                  className="w-28 bg-transparent font-semibold text-[var(--vn-text)] focus:outline-none"
                />
                <button
                  type="button"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={(event) => handleRequestCloseTab(event, tab, count)}
                  aria-label={`Fechar guia ${tab.name}`}
                  title="Fechar guia"
                  className="flex h-5 w-5 items-center justify-center rounded-full text-[var(--vn-muted)] hover:bg-[var(--vn-border)] hover:text-[var(--vn-text)]"
                >
                  <CloseIcon className="h-3 w-3" />
                </button>
              </div>
            );
          }

          return (
            <div
              key={tab.id}
              role="tab"
              tabIndex={0}
              aria-selected={isSelected}
              onClick={() => {
                onSelectTab(tab.id);
                setRenamingId(tab.id);
                setRenameDraft(tab.name);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  onSelectTab(tab.id);
                  setRenamingId(tab.id);
                  setRenameDraft(tab.name);
                }
              }}
              onDragOver={(event) => handleTabDragOver(event, tab.id)}
              onDragLeave={() => handleTabDragLeave(tab.id)}
              onDrop={(event) => handleTabDrop(event, tab.id)}
              title="Clique para selecionar e editar o nome da guia"
              style={{
                height: `${appearance.tabHeight}px`,
                paddingLeft: `${appearance.tabPaddingX}px`,
                paddingRight: `${Math.max(6, appearance.tabPaddingX - 6)}px`,
                fontSize: `${appearance.tabFontSize}px`,
                borderTopLeftRadius: `${appearance.tabRadius}px`,
                borderTopRightRadius: `${appearance.tabRadius}px`,
                ...(isSelected
                  ? {
                      backgroundColor: 'var(--vn-bg)',
                      borderColor: 'var(--vn-border-subtle)',
                      color: 'var(--vn-text)',
                    }
                  : isHovered
                    ? {
                        backgroundColor: 'var(--vn-accent-soft)',
                        borderColor: 'var(--vn-accent)',
                        color: 'var(--vn-accent)',
                      }
                    : undefined),
              }}
              className={`group relative -mb-px flex shrink-0 cursor-pointer select-none items-center gap-1.5 border font-medium transition-colors duration-150 whitespace-nowrap ${
                isSelected
                  ? 'z-10 border-b-[var(--vn-bg)] pb-px font-semibold'
                  : isHovered
                    ? 'z-10 border-b-transparent'
                    : 'border-transparent text-[var(--vn-muted)] hover:bg-[var(--vn-card)]/65 hover:text-[var(--vn-text)]'
              }`}
            >
              {isSelected && (
                <span
                  aria-hidden="true"
                  style={{ backgroundColor: 'var(--vn-accent)' }}
                  className="absolute top-0 right-3 left-3 h-[2px] rounded-b-full"
                />
              )}

              <span
                style={{ maxWidth: `${appearance.tabMaxWidth}px` }}
                className="truncate"
              >
                {tab.name}
              </span>

              <button
                type="button"
                onClick={(event) => handleRequestCloseTab(event, tab, count)}
                aria-label={`Fechar guia ${tab.name}`}
                title="Fechar guia"
                className={`flex h-5 w-5 items-center justify-center rounded-full text-[var(--vn-muted)] transition-all hover:bg-[var(--vn-border)] hover:text-[var(--vn-text)] ${
                  isSelected
                    ? 'opacity-85 hover:opacity-100'
                    : 'opacity-40 group-hover:opacity-100'
                }`}
              >
                <CloseIcon className="h-3 w-3" />
              </button>
            </div>
          );
        })}

        {/* Botão "+" estilo Nova Guia do Chrome */}
        <button
          type="button"
          onClick={() => {
            pendingEditNewTabRef.current = true;
            onCreateTab();
          }}
          aria-label="Nova guia de notas"
          title="Nova guia"
          style={{ width: `${plusSize}px`, height: `${plusSize}px` }}
          className="mb-1 ml-0.5 flex shrink-0 items-center justify-center rounded-full text-[var(--vn-muted)] transition-colors duration-150 hover:bg-[var(--vn-card)] hover:text-[var(--vn-text)] active:scale-95"
        >
          <PlusIcon className="h-4 w-4" />
        </button>
      </div>

      {/* Confirmação discreta apenas quando tentar fechar guia com notas dentro */}
      {confirmCloseTab && (
        <div className="vn-animate-fade-up flex flex-wrap items-center justify-between gap-2 border-t border-[var(--vn-border-subtle)] bg-[var(--vn-bg)] px-2 py-2 text-xs">
          <span className="text-[var(--vn-muted)]">
            A guia <strong className="text-[var(--vn-text)]">{confirmCloseTab.name}</strong>{' '}
            tem anotações dentro. Ao fechar, elas serão movidas para{' '}
            <strong className="text-[var(--vn-text)]">{principalName}</strong>.
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setConfirmCloseTab(null)}
              className="rounded-lg border border-[var(--vn-border)] px-2.5 py-1 text-[11px] font-medium text-[var(--vn-text)] hover:bg-[var(--vn-card)]"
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
              className="rounded-lg px-2.5 py-1 text-[11px] font-semibold hover:opacity-90"
            >
              Fechar guia
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
