import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AppearanceSettings,
  DEFAULT_APPEARANCE,
  Note,
  NoteFolder,
  NoteImage,
} from '../types/note';
import { getCardShadowCss, getFontFamilyStack } from '../utils/appearance';
import { extractClipboardImages, processImageFile } from '../utils/images';
import {
  extractTags,
  formatDuration,
  formatNoteDate,
  getHighlightSegments,
} from '../utils/storage';
import {
  CheckIcon,
  CloseIcon,
  CopyIcon,
  FolderIcon,
  GripIcon,
  ImageIcon,
  MicIcon,
  PinFilledIcon,
  PinOutlineIcon,
  StopSquareIcon,
  TrashIcon,
  VolumeIcon,
} from './Icons';

interface NoteCardProps {
  note: Note;
  searchQuery: string;
  activeTag: string | null;
  folders?: NoteFolder[];
  principalName?: string;
  appearance?: AppearanceSettings;
  isDragged?: boolean;
  dropPosition?: 'before' | 'after' | null;
  isSpeaking?: boolean;
  onSaveEdit: (id: string, text: string, images?: NoteImage[]) => void;
  onTogglePin: (id: string) => void;
  onDelete: (id: string) => void;
  onTagClick: (tag: string) => void;
  onPreviewImage: (image: NoteImage) => void;
  onMoveToFolder?: (noteId: string, folderId: string | undefined) => void;
  onToggleSpeak?: (id: string, text: string) => void;
  onCopyError?: (message: string) => void;
  onDragStartNote?: (id: string) => void;
  onDragEndNote?: () => void;
  onDragOverNote?: (id: string, position: 'before' | 'after') => void;
  onDragLeaveNote?: (id: string) => void;
  onDropOnNote?: (targetId: string, position: 'before' | 'after') => void;
}

function renderHighlightedPiece(
  text: string,
  query: string,
  keyPrefix: string,
) {
  const segments = getHighlightSegments(text, query);
  return segments.map((segment, idx) =>
    segment.isMatch ? (
      <mark
        key={`${keyPrefix}-m-${idx}`}
        style={{
          backgroundColor: 'var(--vn-accent-soft)',
          color: 'var(--vn-text)',
        }}
        className="rounded-sm px-0.5 font-medium"
      >
        {segment.text}
      </mark>
    ) : (
      <span key={`${keyPrefix}-t-${idx}`}>{segment.text}</span>
    ),
  );
}

async function copyTextSafely(text: string): Promise<boolean> {
  if (
    typeof navigator !== 'undefined' &&
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === 'function'
  ) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Cai para fallback abaixo caso o navegador bloqueie clipboard API
    }
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', 'true');
    textarea.className = 'fixed -top-[9999px] left-0 opacity-0 pointer-events-none';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function NoteCard({
  note,
  searchQuery,
  activeTag,
  folders = [],
  principalName = 'Principal',
  appearance = DEFAULT_APPEARANCE,
  isDragged = false,
  dropPosition = null,
  isSpeaking = false,
  onSaveEdit,
  onTogglePin,
  onDelete,
  onTagClick,
  onPreviewImage,
  onMoveToFolder,
  onToggleSpeak,
  onCopyError,
  onDragStartNote,
  onDragEndNote,
  onDragOverNote,
  onDragLeaveNote,
  onDropOnNote,
}: NoteCardProps) {
  const [copied, setCopied] = useState(false);
  const [draftText, setDraftText] = useState(note.text);
  const [isFocused, setIsFocused] = useState(false);
  const [isFolderMenuOpen, setIsFolderMenuOpen] = useState(false);
  const copiedTimerRef = useRef<number | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const pendingTextRef = useRef<string | null>(null);
  const cardRef = useRef<HTMLElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderMenuRef = useRef<HTMLDivElement>(null);

  const noteImages = note.images ?? [];
  const hasNoteImages = noteImages.length > 0;
  const tags = extractTags(draftText);
  const currentFolder = note.folderId
    ? folders.find((folder) => folder.id === note.folderId) ?? null
    : null;

  useEffect(() => {
    if (!isFolderMenuOpen) {
      return undefined;
    }
    const handlePointerDown = (event: MouseEvent) => {
      if (
        folderMenuRef.current &&
        !folderMenuRef.current.contains(event.target as Node)
      ) {
        setIsFolderMenuOpen(false);
      }
    };
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsFolderMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleEsc);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [isFolderMenuOpen]);

  // Mantém o rascunho sincronizado com alterações externas quando não está digitando
  useEffect(() => {
    if (!isFocused) {
      setDraftText(note.text);
    }
  }, [isFocused, note.text]);

  // Ajusta automaticamente a altura do textarea para todo o conteúdo ficar visível
  const autoResizeTextarea = useCallback(() => {
    const el = textareaRef.current;
    if (!el) {
      return;
    }
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, []);

  useEffect(() => {
    autoResizeTextarea();
  }, [
    appearance.cardWidthPercent,
    appearance.fontFamily,
    appearance.fontSize,
    appearance.fontWeight,
    appearance.lineHeight,
    autoResizeTextarea,
    draftText,
    isFocused,
    searchQuery,
  ]);

  // Recalcula altura quando a largura da janela muda
  useEffect(() => {
    window.addEventListener('resize', autoResizeTextarea);
    return () => window.removeEventListener('resize', autoResizeTextarea);
  }, [autoResizeTextarea]);

  const flushPendingSave = useCallback(
    (forceValue?: string) => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }

      const raw = forceValue ?? pendingTextRef.current;
      pendingTextRef.current = null;
      if (raw === null) {
        return;
      }

      const trimmed = raw.trim();
      const currentImages = note.images ?? [];

      // Evita deixar uma nota sem foto completamente em branco por acidente
      if (!trimmed && currentImages.length === 0) {
        setDraftText(note.text);
        return;
      }

      if (trimmed !== note.text) {
        onSaveEdit(
          note.id,
          trimmed,
          currentImages.length > 0 ? currentImages : undefined,
        );
      }
    },
    [note.id, note.images, note.text, onSaveEdit],
  );

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        flushPendingSave();
      }
    };
  }, [flushPendingSave]);

  const handleTextChange = (event: React.ChangeEvent<HTMLTextAreaElement>) => {
    const nextValue = event.target.value;
    setDraftText(nextValue);
    pendingTextRef.current = nextValue;

    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      const pending = pendingTextRef.current;
      if (pending === null) {
        return;
      }
      const trimmed = pending.trim();
      const currentImages = note.images ?? [];
      if (!trimmed && currentImages.length === 0) {
        return;
      }
      if (trimmed !== note.text) {
        pendingTextRef.current = null;
        onSaveEdit(
          note.id,
          trimmed,
          currentImages.length > 0 ? currentImages : undefined,
        );
      }
    }, 350);
  };

  const handleBlur = () => {
    setIsFocused(false);
    flushPendingSave(draftText);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      flushPendingSave(draftText);
      event.currentTarget.blur();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      flushPendingSave(draftText);
      event.currentTarget.blur();
    }
  };

  const handleCopy = async () => {
    const textToCopy = draftText.trim();
    if (!textToCopy) {
      onCopyError?.('Esta nota contém apenas foto.');
      return;
    }

    const ok = await copyTextSafely(textToCopy);
    if (!ok) {
      onCopyError?.('Não foi possível copiar o texto automaticamente.');
      return;
    }
    setCopied(true);
    if (copiedTimerRef.current !== null) {
      window.clearTimeout(copiedTimerRef.current);
    }
    copiedTimerRef.current = window.setTimeout(() => {
      setCopied(false);
      copiedTimerRef.current = null;
    }, 2000);
  };

  const handleAttachImages = async (files: File[]) => {
    const validImages = files.filter((file) => file.type.startsWith('image/'));
    if (validImages.length === 0) {
      return;
    }

    const processed: NoteImage[] = [];
    for (const file of validImages) {
      try {
        const image = await processImageFile(file, file.name);
        processed.push(image);
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'Não foi possível adicionar uma das fotos.';
        onCopyError?.(message);
      }
    }

    if (processed.length > 0) {
      const nextImages = [...(note.images ?? []), ...processed];
      onSaveEdit(note.id, draftText.trim(), nextImages);
    }
  };

  const handleRemoveImage = (imageId: string) => {
    const nextImages = noteImages.filter((item) => item.id !== imageId);
    const trimmed = draftText.trim();
    if (!trimmed && nextImages.length === 0) {
      onDelete(note.id);
      return;
    }
    onSaveEdit(
      note.id,
      trimmed,
      nextImages.length > 0 ? nextImages : undefined,
    );
  };

  const handlePaste = (event: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const pastedImages = extractClipboardImages(event.clipboardData);
    if (pastedImages.length > 0) {
      event.preventDefault();
      event.stopPropagation();
      void handleAttachImages(pastedImages);
    }
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files ? Array.from(event.target.files) : [];
    event.target.value = '';
    if (files.length > 0) {
      void handleAttachImages(files);
    }
  };

  const showSearchHighlight = searchQuery.trim().length > 0 && !isFocused;

  const isInternalNoteDrag = (event: React.DragEvent<HTMLElement>) =>
    Array.from(event.dataTransfer?.types ?? []).includes(
      'application/x-voznota-note',
    );

  const computeDropPosition = (
    event: React.DragEvent<HTMLElement>,
  ): 'before' | 'after' => {
    const rect = event.currentTarget.getBoundingClientRect();
    return event.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
  };

  const handleHandleDragStart = (
    event: React.DragEvent<HTMLButtonElement>,
  ) => {
    flushPendingSave(draftText);
    const textToCopy = draftText.trim() || note.images?.[0]?.name || '';
    event.dataTransfer.effectAllowed = 'copyMove';
    event.dataTransfer.setData('application/x-voznota-note', note.id);
    if (textToCopy) {
      event.dataTransfer.setData('text/plain', textToCopy);
    }
    if (cardRef.current) {
      event.dataTransfer.setDragImage(cardRef.current, 28, 28);
    }
    onDragStartNote?.(note.id);
  };

  const handleHandleDragEnd = () => {
    onDragEndNote?.();
  };

  const handleCardDragOver = (event: React.DragEvent<HTMLElement>) => {
    if (!isInternalNoteDrag(event)) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'move';
    }
    onDragOverNote?.(note.id, computeDropPosition(event));
  };

  const handleCardDragLeave = (event: React.DragEvent<HTMLElement>) => {
    if (!isInternalNoteDrag(event)) {
      return;
    }
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) {
      return;
    }
    onDragLeaveNote?.(note.id);
  };

  const handleCardDrop = (event: React.DragEvent<HTMLElement>) => {
    const hasType =
      isInternalNoteDrag(event) ||
      Boolean(event.dataTransfer?.getData('application/x-voznota-note'));
    if (!hasType) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    onDropOnNote?.(note.id, computeDropPosition(event));
  };

  const timestampLabel = formatNoteDate(note.createdAt);
  const isTopLeftTimestamp = appearance.timestampPosition === 'top-left';
  const isTopRightTimestamp = appearance.timestampPosition === 'top-right';
  const isBottomLeftTimestamp = appearance.timestampPosition === 'bottom-left';
  const isBottomRightTimestamp = appearance.timestampPosition === 'bottom-right';
  const showTopBadges =
    note.durationSec !== null || hasNoteImages || currentFolder !== null;
  const showTopMetadataRow = isTopLeftTimestamp || showTopBadges;

  const textStyle: React.CSSProperties = {
    fontFamily: getFontFamilyStack(appearance.fontFamily),
    fontSize: `${appearance.fontSize}px`,
    lineHeight: appearance.lineHeight,
    fontWeight: appearance.fontWeight,
  };

  return (
    <article
      ref={cardRef}
      onDragOver={handleCardDragOver}
      onDragLeave={handleCardDragLeave}
      onDrop={handleCardDrop}
      style={{
        width: `${appearance.cardWidthPercent}%`,
        minHeight:
          appearance.cardMinHeight > 0
            ? `${appearance.cardMinHeight}px`
            : undefined,
        paddingTop: `${appearance.cardPaddingY}px`,
        paddingBottom: `${appearance.cardPaddingY}px`,
        borderRadius: `${appearance.cardRadius}px`,
        borderWidth: `${appearance.cardBorderWidth}px`,
        borderStyle: isDragged ? 'dashed' : 'solid',
        borderColor: isFocused || isDragged ? 'var(--vn-accent)' : 'var(--vn-border)',
        backgroundColor: 'var(--vn-card)',
        boxShadow: getCardShadowCss(appearance.cardShadow),
      }}
      className={`group/card relative mx-auto flex flex-col justify-between px-3 transition-colors duration-150 sm:px-4 ${
        isDragged ? 'opacity-50' : ''
      }`}
    >
      {dropPosition === 'before' && (
        <div
          aria-hidden="true"
          style={{
            backgroundColor: 'var(--vn-accent)',
            boxShadow: '0 0 8px var(--vn-accent)',
          }}
          className="pointer-events-none absolute -top-2 right-2 left-2 z-20 h-0.5 rounded-full"
        />
      )}
      {dropPosition === 'after' && (
        <div
          aria-hidden="true"
          style={{
            backgroundColor: 'var(--vn-accent)',
            boxShadow: '0 0 8px var(--vn-accent)',
          }}
          className="pointer-events-none absolute right-2 -bottom-2 left-2 z-20 h-0.5 rounded-full"
        />
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={handleFileChange}
        className="hidden"
        aria-hidden="true"
        tabIndex={-1}
      />

      {/* Alfinete fixo no canto superior direito apenas quando fixada */}
      {note.pinned && (
        <span
          title="Nota fixada"
          aria-label="Nota fixada"
          style={{ color: 'var(--vn-accent)' }}
          className="pointer-events-none absolute top-2.5 right-2.5"
        >
          <PinFilledIcon className="h-3.5 w-3.5 rotate-45" />
        </span>
      )}

      {isTopRightTimestamp && (
        <div
          style={{
            fontSize: `${appearance.timestampSize}px`,
            color: 'var(--vn-muted)',
          }}
          className={`mb-1 flex items-center justify-end tabular-nums ${
            note.pinned ? 'pr-6' : ''
          }`}
        >
          <span>{timestampLabel}</span>
        </div>
      )}

      <div className="flex items-start justify-between gap-2 sm:gap-3">
        {/* Alça para arrastar: reordena dentro do app ou copia o texto ao arrastar para fora */}
        <button
          type="button"
          draggable
          onDragStart={handleHandleDragStart}
          onDragEnd={handleHandleDragEnd}
          aria-label="Arrastar nota para reordenar ou copiar"
          title="Arrastar para mover ou copiar texto"
          className="-ml-1 flex h-8 w-6 shrink-0 cursor-grab items-center justify-center rounded-md text-[var(--vn-muted)] opacity-75 transition-colors duration-150 hover:bg-[var(--vn-surface-alt)] hover:text-[var(--vn-text)] hover:opacity-100 active:cursor-grabbing"
        >
          <GripIcon className="h-4 w-4" />
        </button>

        {/* Conteúdo da nota sempre editável */}
        <div className="min-w-0 flex-1">
          {showTopMetadataRow && (
            <div
              style={{
                fontSize: `${appearance.timestampSize}px`,
                color: 'var(--vn-muted)',
              }}
              className="flex flex-wrap items-center gap-2 tabular-nums"
            >
              {isTopLeftTimestamp && <span>{timestampLabel}</span>}
              {note.durationSec !== null && (
                <>
                  {isTopLeftTimestamp && <span aria-hidden="true">·</span>}
                  <span className="inline-flex items-center gap-1 rounded-md bg-[var(--vn-surface-alt)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--vn-muted)]">
                    <MicIcon className="h-3 w-3" />
                    {formatDuration(note.durationSec)}
                  </span>
                </>
              )}
              {hasNoteImages && (
                <>
                  {(isTopLeftTimestamp || note.durationSec !== null) && (
                    <span aria-hidden="true">·</span>
                  )}
                  <span className="inline-flex items-center gap-1 rounded-md bg-[var(--vn-surface-alt)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--vn-muted)]">
                    <ImageIcon className="h-3 w-3" />
                    {noteImages.length === 1
                      ? '1 foto'
                      : `${noteImages.length} fotos`}
                  </span>
                </>
              )}
              {currentFolder && (
                <>
                  {(isTopLeftTimestamp ||
                    note.durationSec !== null ||
                    hasNoteImages) && <span aria-hidden="true">·</span>}
                  <span
                    style={{
                      backgroundColor: 'var(--vn-accent-soft)',
                      color: 'var(--vn-accent)',
                    }}
                    className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium"
                  >
                    <FolderIcon className="h-3 w-3" />
                    {currentFolder.name}
                  </span>
                </>
              )}
            </div>
          )}

          {hasNoteImages && (
            <div
              className={
                noteImages.length === 1
                  ? 'mt-2.5'
                  : 'mt-2.5 grid max-w-2xl grid-cols-2 gap-2 sm:grid-cols-3'
              }
            >
              {noteImages.map((image) => (
                <div
                  key={image.id}
                  className={`group/img relative overflow-hidden rounded-lg border border-[var(--vn-border)] bg-[var(--vn-bg)] transition-colors duration-150 hover:border-[var(--vn-accent)] ${
                    noteImages.length === 1 ? 'max-w-md' : 'w-full'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onPreviewImage(image)}
                    aria-label={`Abrir foto ${image.name || 'anexada'} em tela cheia`}
                    className="block w-full cursor-pointer"
                  >
                    <img
                      src={image.dataUrl}
                      alt={image.name || 'Foto anexada à nota'}
                      className={`w-full object-cover transition-transform duration-150 group-hover/img:scale-[1.02] ${
                        noteImages.length === 1 ? 'max-h-72' : 'h-28 sm:h-32'
                      }`}
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemoveImage(image.id)}
                    aria-label="Remover foto da nota"
                    title="Remover foto"
                    className="absolute top-1.5 right-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-black/75 text-white opacity-0 transition-opacity duration-150 hover:bg-[#E05252] focus:opacity-100 group-hover/img:opacity-100"
                  >
                    <CloseIcon className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {showSearchHighlight ? (
            <div
              role="button"
              tabIndex={0}
              onClick={() => {
                setIsFocused(true);
                window.setTimeout(() => {
                  const el = textareaRef.current;
                  if (el) {
                    el.focus();
                    el.setSelectionRange(el.value.length, el.value.length);
                  }
                }, 0);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  setIsFocused(true);
                  window.setTimeout(() => textareaRef.current?.focus(), 0);
                }
              }}
              style={{ ...textStyle, color: 'var(--vn-text)' }}
              className="mt-2 cursor-text whitespace-pre-wrap break-words"
            >
              {renderHighlightedPiece(draftText, searchQuery, `hl-${note.id}`)}
            </div>
          ) : (
            <div className={hasNoteImages || showTopMetadataRow ? 'mt-1.5' : ''}>
              <label htmlFor={`note-input-${note.id}`} className="sr-only">
                Texto da nota (editável automaticamente)
              </label>
              <textarea
                ref={textareaRef}
                id={`note-input-${note.id}`}
                rows={1}
                value={draftText}
                onChange={handleTextChange}
                onFocus={() => setIsFocused(true)}
                onBlur={handleBlur}
                onPaste={handlePaste}
                onKeyDown={handleKeyDown}
                style={{ ...textStyle, color: 'var(--vn-text)' }}
                placeholder={
                  hasNoteImages ? 'Adicionar legenda...' : 'Escreva sua nota...'
                }
                className="w-full resize-none overflow-hidden rounded-md bg-transparent px-0 py-0.5 placeholder:text-[var(--vn-muted)] placeholder:opacity-65 focus:outline-none"
              />
            </div>
          )}

          {tags.length > 0 && (
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {tags.map((tag) => {
                const isActiveTag = activeTag === tag;
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => onTagClick(tag)}
                    aria-label={`Filtrar pela tag ${tag}`}
                    aria-pressed={isActiveTag}
                    style={{
                      backgroundColor: isActiveTag
                        ? 'var(--vn-accent-soft)'
                        : 'var(--vn-surface-alt)',
                      color: 'var(--vn-accent)',
                    }}
                    className="rounded-md px-1.5 py-0.5 text-xs font-medium transition-opacity duration-150 hover:opacity-90"
                  >
                    {tag}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Ações alinhadas à direita */}
        <div
          className={`flex shrink-0 items-center gap-0.5 self-start ${
            note.pinned && !isTopRightTimestamp ? 'pt-3' : ''
          }`}
        >
          {folders.length > 0 && onMoveToFolder && (
            <div ref={folderMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setIsFolderMenuOpen((open) => !open)}
                aria-expanded={isFolderMenuOpen}
                aria-label={
                  currentFolder
                    ? `Guia: ${currentFolder.name}. Clique para mover`
                    : 'Mover nota para outra guia'
                }
                title={
                  currentFolder
                    ? `Guia: ${currentFolder.name}`
                    : 'Mover para outra guia'
                }
                style={currentFolder ? { color: 'var(--vn-accent)' } : undefined}
                className={`flex h-9 w-9 items-center justify-center rounded-lg transition-colors duration-150 ${
                  currentFolder
                    ? 'hover:bg-[var(--vn-accent-soft)]'
                    : 'text-[var(--vn-muted)] hover:bg-[var(--vn-surface-alt)] hover:text-[var(--vn-text)]'
                }`}
              >
                <FolderIcon className="h-4 w-4" />
              </button>

              {isFolderMenuOpen && (
                <div
                  role="menu"
                  aria-label="Mover nota para guia"
                  className="vn-animate-fade-up absolute top-full right-0 z-30 mt-1 w-44 overflow-hidden rounded-xl border border-[var(--vn-border)] bg-[var(--vn-bg)] p-1 shadow-2xl shadow-black/50"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onMoveToFolder(note.id, undefined);
                      setIsFolderMenuOpen(false);
                    }}
                    style={
                      !note.folderId
                        ? {
                            backgroundColor: 'var(--vn-accent-soft)',
                            color: 'var(--vn-accent)',
                          }
                        : undefined
                    }
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium transition-colors duration-150 ${
                      !note.folderId
                        ? ''
                        : 'text-[var(--vn-text)] hover:bg-[var(--vn-card)]'
                    }`}
                  >
                    <span className="truncate">{principalName}</span>
                    {!note.folderId && (
                      <CheckIcon className="h-3.5 w-3.5 shrink-0" />
                    )}
                  </button>

                  {folders.map((folder) => {
                    const isCurrent = note.folderId === folder.id;
                    return (
                      <button
                        key={folder.id}
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          onMoveToFolder(note.id, folder.id);
                          setIsFolderMenuOpen(false);
                        }}
                        style={
                          isCurrent
                            ? {
                                backgroundColor: 'var(--vn-accent-soft)',
                                color: 'var(--vn-accent)',
                              }
                            : undefined
                        }
                        className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium transition-colors duration-150 ${
                          isCurrent
                            ? ''
                            : 'text-[var(--vn-text)] hover:bg-[var(--vn-card)]'
                        }`}
                      >
                        <span className="inline-flex min-w-0 items-center gap-1.5">
                          <FolderIcon className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate">{folder.name}</span>
                        </span>
                        {isCurrent && <CheckIcon className="h-3.5 w-3.5 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {onToggleSpeak && (
            <button
              type="button"
              onClick={() => onToggleSpeak(note.id, draftText)}
              aria-pressed={isSpeaking}
              aria-label={
                isSpeaking
                  ? 'Parar leitura em voz alta'
                  : 'Ouvir nota em voz alta'
              }
              title={
                isSpeaking
                  ? 'Parar leitura'
                  : draftText.trim()
                    ? 'Ouvir nota em voz alta'
                    : 'Sem texto para ler'
              }
              style={
                isSpeaking
                  ? {
                      backgroundColor: 'var(--vn-accent-soft)',
                      color: 'var(--vn-accent)',
                    }
                  : undefined
              }
              className={`flex h-9 w-9 items-center justify-center rounded-lg transition-colors duration-150 ${
                isSpeaking
                  ? ''
                  : 'text-[var(--vn-muted)] hover:bg-[var(--vn-surface-alt)] hover:text-[var(--vn-text)]'
              }`}
            >
              {isSpeaking ? (
                <StopSquareIcon className="h-3.5 w-3.5" />
              ) : (
                <VolumeIcon className="h-4 w-4" />
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            aria-label="Adicionar foto à nota"
            title="Adicionar foto"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--vn-muted)] transition-colors duration-150 hover:bg-[var(--vn-surface-alt)] hover:text-[var(--vn-text)]"
          >
            <ImageIcon className="h-4 w-4" />
          </button>

          <div className="relative">
            {copied && (
              <span
                role="status"
                aria-live="polite"
                style={{
                  backgroundColor: 'var(--vn-accent)',
                  color: 'var(--vn-accent-ink)',
                }}
                className="vn-animate-fade-up pointer-events-none absolute bottom-full left-1/2 z-20 mb-1.5 -translate-x-1/2 rounded-md px-2 py-0.5 text-[11px] font-semibold shadow-lg shadow-black/40 whitespace-nowrap"
              >
                Copiado!
              </span>
            )}
            <button
              type="button"
              onClick={() => void handleCopy()}
              aria-label="Copiar texto da nota"
              title={draftText.trim() ? 'Copiar' : 'Sem texto para copiar'}
              style={
                copied
                  ? {
                      backgroundColor: 'var(--vn-accent-soft)',
                      color: 'var(--vn-accent)',
                    }
                  : undefined
              }
              className={`flex h-9 w-9 items-center justify-center rounded-lg transition-colors duration-150 ${
                copied
                  ? ''
                  : 'text-[var(--vn-muted)] hover:bg-[var(--vn-surface-alt)] hover:text-[var(--vn-text)]'
              }`}
            >
              {copied ? (
                <CheckIcon className="h-4 w-4" />
              ) : (
                <CopyIcon className="h-4 w-4" />
              )}
            </button>
          </div>

          <button
            type="button"
            onClick={() => onTogglePin(note.id)}
            aria-pressed={note.pinned}
            aria-label={note.pinned ? 'Desafixar nota' : 'Fixar nota no topo'}
            title={note.pinned ? 'Desafixar' : 'Fixar'}
            style={note.pinned ? { color: 'var(--vn-accent)' } : undefined}
            className={`flex h-9 w-9 items-center justify-center rounded-lg transition-colors duration-150 ${
              note.pinned
                ? 'hover:bg-[var(--vn-accent-soft)]'
                : 'text-[var(--vn-muted)] hover:bg-[var(--vn-surface-alt)] hover:text-[var(--vn-text)]'
            }`}
          >
            <PinOutlineIcon className="h-4 w-4 rotate-45" />
          </button>

          <button
            type="button"
            onClick={() => onDelete(note.id)}
            aria-label="Excluir nota"
            title="Excluir"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--vn-muted)] transition-colors duration-150 hover:bg-[#3A1E20] hover:text-[#F48A8A]"
          >
            <TrashIcon className="h-4 w-4" />
          </button>
        </div>
      </div>

      {(isBottomLeftTimestamp || isBottomRightTimestamp) && (
        <div
          style={{
            fontSize: `${appearance.timestampSize}px`,
            color: 'var(--vn-muted)',
          }}
          className={`mt-2 flex items-center tabular-nums ${
            isBottomRightTimestamp ? 'justify-end' : 'justify-start pl-7'
          }`}
        >
          <span>{timestampLabel}</span>
        </div>
      )}
    </article>
  );
}
