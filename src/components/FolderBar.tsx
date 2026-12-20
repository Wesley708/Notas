import { useEffect, useRef, useState } from 'react';
import { NoteFolder } from '../types/note';
import {
  CheckIcon,
  CloseIcon,
  FolderIcon,
  FolderPlusIcon,
  PencilIcon,
  TrashIcon,
} from './Icons';

export type ActiveFolderFilter = 'all' | 'unassigned' | string;

interface FolderBarProps {
  folders: NoteFolder[];
  activeFolder: ActiveFolderFilter;
  totalNoteCount: number;
  unassignedCount: number;
  folderCounts: Record<string, number>;
  isDraggingNote: boolean;
  onSelectFolder: (folder: ActiveFolderFilter) => void;
  onCreateFolder: (name: string) => void;
  onRenameFolder: (id: string, name: string) => void;
  onDeleteFolder: (id: string) => void;
  onDropNoteOnFolder: (noteId: string, folderId: string | undefined) => void;
}

export function FolderBar({
  folders,
  activeFolder,
  totalNoteCount,
  unassignedCount,
  folderCounts,
  isDraggingNote,
  onSelectFolder,
  onCreateFolder,
  onRenameFolder,
  onDeleteFolder,
  onDropNoteOnFolder,
}: FolderBarProps) {
  const [isCreating, setIsCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [dragHoverTarget, setDragHoverTarget] =
    useState<ActiveFolderFilter | null>(null);

  const createInputRef = useRef<HTMLInputElement>(null);
  const renameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isCreating) {
      createInputRef.current?.focus();
    }
  }, [isCreating]);

  useEffect(() => {
    if (renamingId) {
      renameInputRef.current?.focus();
      renameInputRef.current?.select();
    }
  }, [renamingId]);

  useEffect(() => {
    if (!isDraggingNote) {
      setDragHoverTarget(null);
    }
  }, [isDraggingNote]);

  // Cancela confirmação de exclusão ao trocar de pasta
  useEffect(() => {
    setConfirmDeleteId(null);
  }, [activeFolder]);

  const handleSubmitCreate = () => {
    const trimmed = newName.trim();
    if (!trimmed) {
      setIsCreating(false);
      setNewName('');
      return;
    }
    onCreateFolder(trimmed);
    setNewName('');
    setIsCreating(false);
  };

  const handleSubmitRename = () => {
    if (!renamingId) {
      return;
    }
    const trimmed = renameDraft.trim();
    if (trimmed) {
      onRenameFolder(renamingId, trimmed);
    }
    setRenamingId(null);
    setRenameDraft('');
  };

  const isInternalNoteDrag = (event: React.DragEvent<HTMLElement>) =>
    Array.from(event.dataTransfer?.types ?? []).includes(
      'application/x-voznota-note',
    );

  const handleFolderDragOver = (
    event: React.DragEvent<HTMLElement>,
    target: ActiveFolderFilter,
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

  const handleFolderDragLeave = (target: ActiveFolderFilter) => {
    setDragHoverTarget((current) => (current === target ? null : current));
  };

  const handleFolderDrop = (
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
    onDropNoteOnFolder(noteId, folderId);
  };

  const selectedFolderObj =
    activeFolder !== 'all' && activeFolder !== 'unassigned'
      ? folders.find((f) => f.id === activeFolder) ?? null
      : null;

  return (
    <div className="space-y-2">
      <div
        role="tablist"
        aria-label="Pastas de notas"
        className="vn-no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5"
      >
        {/* Todas as notas */}
        <button
          type="button"
          role="tab"
          aria-selected={activeFolder === 'all'}
          onClick={() => onSelectFolder('all')}
          style={
            activeFolder === 'all'
              ? {
                  borderColor: 'var(--vn-accent)',
                  backgroundColor: 'var(--vn-accent-soft)',
                  color: 'var(--vn-accent)',
                }
              : undefined
          }
          className={`inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors duration-150 whitespace-nowrap ${
            activeFolder === 'all'
              ? ''
              : 'border-[var(--vn-border)] bg-[var(--vn-card)] text-[var(--vn-muted)] hover:text-[var(--vn-text)]'
          }`}
        >
          <span>Todas</span>
          <span className="text-[11px] opacity-75 tabular-nums">
            {totalNoteCount}
          </span>
        </button>

        {/* Pastas personalizadas */}
        {folders.map((folder) => {
          const isSelected = activeFolder === folder.id;
          const isDropHovered = dragHoverTarget === folder.id;
          const count = folderCounts[folder.id] ?? 0;

          if (renamingId === folder.id) {
            return (
              <div
                key={folder.id}
                className="inline-flex h-[34px] shrink-0 items-center gap-1 rounded-lg border border-[var(--vn-accent)] bg-[var(--vn-card)] px-2"
              >
                <input
                  ref={renameInputRef}
                  type="text"
                  maxLength={40}
                  value={renameDraft}
                  onChange={(event) => setRenameDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault();
                      handleSubmitRename();
                    } else if (event.key === 'Escape') {
                      event.preventDefault();
                      setRenamingId(null);
                      setRenameDraft('');
                    }
                  }}
                  aria-label="Novo nome da pasta"
                  className="w-28 bg-transparent text-xs text-[var(--vn-text)] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleSubmitRename}
                  aria-label="Salvar nome da pasta"
                  style={{ color: 'var(--vn-accent)' }}
                  className="flex h-6 w-6 items-center justify-center rounded hover:bg-[var(--vn-surface-alt)]"
                >
                  <CheckIcon className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRenamingId(null);
                    setRenameDraft('');
                  }}
                  aria-label="Cancelar edição"
                  className="flex h-6 w-6 items-center justify-center rounded text-[var(--vn-muted)] hover:bg-[var(--vn-surface-alt)] hover:text-[var(--vn-text)]"
                >
                  <CloseIcon className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          }

          return (
            <button
              key={folder.id}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => onSelectFolder(folder.id)}
              onDragOver={(event) => handleFolderDragOver(event, folder.id)}
              onDragLeave={() => handleFolderDragLeave(folder.id)}
              onDrop={(event) => handleFolderDrop(event, folder.id)}
              style={
                isSelected || isDropHovered
                  ? {
                      borderColor: 'var(--vn-accent)',
                      backgroundColor: 'var(--vn-accent-soft)',
                      color: 'var(--vn-accent)',
                    }
                  : undefined
              }
              className={`inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-all duration-150 whitespace-nowrap ${
                isDropHovered ? 'scale-[1.03]' : ''
              } ${
                isSelected || isDropHovered
                  ? ''
                  : 'border-[var(--vn-border)] bg-[var(--vn-card)] text-[var(--vn-muted)] hover:text-[var(--vn-text)]'
              }`}
            >
              <FolderIcon className="h-3.5 w-3.5 shrink-0" />
              <span className="max-w-[140px] truncate">{folder.name}</span>
              <span className="text-[11px] opacity-75 tabular-nums">
                {count}
              </span>
            </button>
          );
        })}

        {/* Sem pasta (exibida quando já existem pastas e notas soltas ou ao arrastar nota) */}
        {folders.length > 0 && (unassignedCount > 0 || isDraggingNote) && (
          <button
            type="button"
            role="tab"
            aria-selected={activeFolder === 'unassigned'}
            onClick={() => onSelectFolder('unassigned')}
            onDragOver={(event) => handleFolderDragOver(event, 'unassigned')}
            onDragLeave={() => handleFolderDragLeave('unassigned')}
            onDrop={(event) => handleFolderDrop(event, undefined)}
            style={
              activeFolder === 'unassigned' || dragHoverTarget === 'unassigned'
                ? {
                    borderColor: 'var(--vn-accent)',
                    backgroundColor: 'var(--vn-accent-soft)',
                    color: 'var(--vn-accent)',
                  }
                : undefined
            }
            className={`inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors duration-150 whitespace-nowrap ${
              activeFolder === 'unassigned' || dragHoverTarget === 'unassigned'
                ? ''
                : 'border-[var(--vn-border)] bg-[var(--vn-card)] text-[var(--vn-muted)] hover:text-[var(--vn-text)]'
            }`}
          >
            <span>Sem pasta</span>
            <span className="text-[11px] opacity-75 tabular-nums">
              {unassignedCount}
            </span>
          </button>
        )}

        {/* Criar nova pasta inline */}
        {isCreating ? (
          <div className="inline-flex h-[34px] shrink-0 items-center gap-1 rounded-lg border border-[var(--vn-accent)] bg-[var(--vn-card)] px-2">
            <FolderPlusIcon className="h-3.5 w-3.5 shrink-0 text-[var(--vn-accent)]" />
            <input
              ref={createInputRef}
              type="text"
              maxLength={40}
              value={newName}
              onChange={(event) => setNewName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  handleSubmitCreate();
                } else if (event.key === 'Escape') {
                  event.preventDefault();
                  setIsCreating(false);
                  setNewName('');
                }
              }}
              placeholder="Nome da pasta..."
              aria-label="Nome da nova pasta"
              className="w-28 bg-transparent text-xs text-[var(--vn-text)] placeholder:text-[var(--vn-muted)] placeholder:opacity-70 focus:outline-none sm:w-32"
            />
            <button
              type="button"
              onClick={handleSubmitCreate}
              aria-label="Criar pasta"
              style={{ color: 'var(--vn-accent)' }}
              className="flex h-6 w-6 items-center justify-center rounded hover:bg-[var(--vn-surface-alt)]"
            >
              <CheckIcon className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setIsCreating(false);
                setNewName('');
              }}
              aria-label="Cancelar nova pasta"
              className="flex h-6 w-6 items-center justify-center rounded text-[var(--vn-muted)] hover:bg-[var(--vn-surface-alt)] hover:text-[var(--vn-text)]"
            >
              <CloseIcon className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setIsCreating(true)}
            aria-label="Criar nova pasta"
            className="inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-lg border border-dashed border-[var(--vn-border)] px-2.5 text-xs font-medium text-[var(--vn-muted)] transition-colors duration-150 hover:border-[var(--vn-accent)] hover:text-[var(--vn-accent)] whitespace-nowrap"
          >
            <FolderPlusIcon className="h-3.5 w-3.5" />
            <span>Nova pasta</span>
          </button>
        )}
      </div>

      {/* Ações rápidas da pasta selecionada (renomear / excluir) ou dica ao arrastar */}
      {selectedFolderObj && renamingId !== selectedFolderObj.id && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--vn-muted)]">
          <span className="truncate">
            Novas notas criadas aqui entram em{' '}
            <strong className="font-medium text-[var(--vn-text)]">
              {selectedFolderObj.name}
            </strong>
          </span>

          {confirmDeleteId === selectedFolderObj.id ? (
            <div className="flex items-center gap-1.5">
              <span className="text-[#F4A3A3]">Excluir pasta? (notas ficam salvas)</span>
              <button
                type="button"
                onClick={() => {
                  onDeleteFolder(selectedFolderObj.id);
                  setConfirmDeleteId(null);
                }}
                className="rounded bg-[#E05252] px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-[#CC4444]"
              >
                Excluir
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteId(null)}
                className="rounded border border-[var(--vn-border)] px-2 py-0.5 text-[11px] text-[var(--vn-text)] hover:bg-[var(--vn-card)]"
              >
                Cancelar
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setRenamingId(selectedFolderObj.id);
                  setRenameDraft(selectedFolderObj.name);
                }}
                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 transition-colors hover:bg-[var(--vn-card)] hover:text-[var(--vn-text)]"
              >
                <PencilIcon className="h-3 w-3" />
                Renomear
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteId(selectedFolderObj.id)}
                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 transition-colors hover:bg-[#3A1E20] hover:text-[#F48A8A]"
              >
                <TrashIcon className="h-3 w-3" />
                Excluir pasta
              </button>
            </div>
          )}
        </div>
      )}

      {isDraggingNote && folders.length > 0 && (
        <p
          style={{ color: 'var(--vn-accent)' }}
          className="text-[11px] font-medium"
        >
          Solte a nota sobre uma pasta acima para movê-la
        </p>
      )}
    </div>
  );
}
