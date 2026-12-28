import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AppearanceSettings,
  DEFAULT_APPEARANCE,
  Note,
  NoteFolder,
  NoteImage,
} from '../types/note';
import { getCardShadowCss, getFontFamilyStack } from '../utils/appearance';
import {
  copyImageToClipboard,
  extractClipboardImages,
  processImageFile,
} from '../utils/images';
import {
  getChecklistProgress,
  hasChecklist,
  insertChecklistItemAfter,
  parseChecklistLine,
  removeChecklistItemAtLine,
  toggleChecklistItemAtLine,
  toggleTextAsChecklist,
  updateChecklistItemTextAtLine,
} from '../utils/checklist';
import {
  extractTags,
  formatDuration,
  formatNoteDate,
  getHighlightSegments,
} from '../utils/storage';
import { SpeechDocument } from '../utils/speechChunks';
import {
  CheckIcon,
  ChecklistIcon,
  ChevronDownIcon,
  CloseIcon,
  CopyIcon,
  GripIcon,
  ImageIcon,
  LoaderIcon,
  MicIcon,
  PinFilledIcon,
  PinOutlineIcon,
  PlusIcon,
  ScissorsIcon,
  StopSquareIcon,
  TrashIcon,
  VolumeIcon,
} from './Icons';

const MAX_COLLAPSED_LINES = 10;

interface NoteCardProps {
  note: Note;
  noteNumber?: number;
  searchQuery: string;
  activeTag: string | null;
  folders?: NoteFolder[];
  appearance?: AppearanceSettings;
  isDragged?: boolean;
  dropPosition?: 'before' | 'after' | null;
  isSpeaking?: boolean;
  isSpeechPaused?: boolean;
  isPreparingSpeech?: boolean;
  speechDocument?: SpeechDocument | null;
  activeWordIndex?: number | null;
  activeParagraphIndex?: number;
  isDictating?: boolean;
  dictationInterimText?: string;
  isSelectionMode?: boolean;
  isSelected?: boolean;
  onToggleSelect?: (id: string) => void;
  onSaveEdit: (id: string, text: string, images?: NoteImage[]) => void;
  onTogglePin: (id: string) => void;
  onDelete: (id: string) => void;
  onCut?: (id: string) => void;
  onTagClick: (tag: string) => void;
  onPreviewImage: (image: NoteImage) => void;
  onToggleSpeak?: (id: string, text: string) => void;
  onSeekToWord?: (id: string, text: string, wordIndex: number) => void;
  onToggleDictate?: (id: string, currentText: string) => void;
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
  noteNumber,
  searchQuery,
  activeTag,
  folders = [],
  appearance = DEFAULT_APPEARANCE,
  isDragged = false,
  dropPosition = null,
  isSpeaking = false,
  isSpeechPaused = false,
  isPreparingSpeech = false,
  speechDocument = null,
  activeWordIndex = null,
  activeParagraphIndex = 0,
  isDictating = false,
  dictationInterimText = '',
  isSelectionMode = false,
  isSelected = false,
  onToggleSelect,
  onSaveEdit,
  onTogglePin,
  onDelete,
  onCut,
  onTagClick,
  onPreviewImage,
  onToggleSpeak,
  onSeekToWord,
  onToggleDictate,
  onCopyError,
  onDragStartNote,
  onDragEndNote,
  onDragOverNote,
  onDragLeaveNote,
  onDropOnNote,
}: NoteCardProps) {
  const [copied, setCopied] = useState(false);
  const [copiedImageId, setCopiedImageId] = useState<string | null>(null);
  const [draftText, setDraftText] = useState(note.text);
  const [isFocused, setIsFocused] = useState(false);
  const [isRawEdit, setIsRawEdit] = useState(false);
  const [editingChecklistLine, setEditingChecklistLine] = useState<
    number | null
  >(null);
  const [checklistItemDraft, setChecklistItemDraft] = useState('');
  const [isExpanded, setIsExpanded] = useState(false);
  const [isLongNote, setIsLongNote] = useState(
    () => note.text.split('\n').length > MAX_COLLAPSED_LINES,
  );
  const copiedTimerRef = useRef<number | null>(null);
  const copiedImageTimerRef = useRef<number | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const pendingTextRef = useRef<string | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressOriginRef = useRef<{ x: number; y: number } | null>(null);
  const ignoreNextClickRef = useRef(false);
  const cardRef = useRef<HTMLElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const checklistInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const activeWordRef = useRef<HTMLElement | null>(null);

  const noteImages = note.images ?? [];
  const hasNoteImages = noteImages.length > 0;
  const noteHasChecklist = hasChecklist(draftText);
  const checklistProgress = noteHasChecklist
    ? getChecklistProgress(draftText)
    : null;
  const tags = extractTags(draftText);
  const currentFolder = note.folderId
    ? folders.find((folder) => folder.id === note.folderId) ?? null
    : null;

  // Mantém o rascunho sincronizado com alterações externas quando não está digitando
  useEffect(() => {
    if (!isFocused && editingChecklistLine === null) {
      setDraftText(note.text);
    }
  }, [editingChecklistLine, isFocused, note.text]);

  useEffect(() => {
    if (editingChecklistLine !== null) {
      const el = checklistInputRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(el.value.length, el.value.length);
      }
    }
  }, [editingChecklistLine]);

  const lineHeightPx = appearance.fontSize * appearance.lineHeight;
  const collapsedMaxHeightPx = Math.ceil(
    lineHeightPx * MAX_COLLAPSED_LINES + 4,
  );
  const showSearchHighlight = searchQuery.trim().length > 0 && !isFocused;
  const showSpeechHighlight =
    isSpeaking &&
    Boolean(speechDocument) &&
    !isFocused &&
    !isDictating &&
    !isRawEdit;
  const shouldCollapse =
    isLongNote &&
    !isExpanded &&
    !isFocused &&
    !isRawEdit &&
    editingChecklistLine === null &&
    !isDictating &&
    !showSearchHighlight &&
    !isSpeaking;

  // Mantém a palavra destacada visível acima do player de leitura sem trepidação
  useEffect(() => {
    if (!showSpeechHighlight || activeWordIndex === null) {
      return;
    }
    const el = activeWordRef.current;
    if (!el) {
      return;
    }
    const rect = el.getBoundingClientRect();
    const viewHeight =
      window.innerHeight || document.documentElement.clientHeight;
    if (rect.top < 84 || rect.bottom > viewHeight - 170) {
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }, [activeWordIndex, showSpeechHighlight]);

  // Ajusta automaticamente a altura do textarea e detecta notas com mais de 10 linhas
  const autoResizeTextarea = useCallback(() => {
    const el = textareaRef.current;
    if (!el) {
      const hardLineCount = draftText.split('\n').length;
      setIsLongNote(hardLineCount > MAX_COLLAPSED_LINES);
      return;
    }
    el.style.height = 'auto';
    const fullHeight = el.scrollHeight;
    const hardLineCount = draftText.split('\n').length;
    const overflows =
      hardLineCount > MAX_COLLAPSED_LINES ||
      fullHeight > collapsedMaxHeightPx + Math.max(6, lineHeightPx * 0.35);

    setIsLongNote(overflows);

    if (overflows && !isExpanded && !isFocused && !isDictating) {
      el.style.height = `${collapsedMaxHeightPx}px`;
    } else {
      el.style.height = `${fullHeight}px`;
    }
  }, [
    collapsedMaxHeightPx,
    draftText,
    isDictating,
    isExpanded,
    isFocused,
    lineHeightPx,
  ]);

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
    isExpanded,
    isFocused,
    isRawEdit,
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
      if (copiedImageTimerRef.current !== null) {
        window.clearTimeout(copiedImageTimerRef.current);
      }
      if (longPressTimerRef.current !== null) {
        window.clearTimeout(longPressTimerRef.current);
      }
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        flushPendingSave();
      }
    };
  }, [flushPendingSave]);

  const clearLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    longPressOriginRef.current = null;
  };

  const handleCardTouchStart = (event: React.TouchEvent<HTMLElement>) => {
    if (!onToggleSelect || isSelectionMode || isFocused || isDictating) {
      return;
    }
    const target = event.target as HTMLElement | null;
    if (target?.closest('button, a, img, [data-speech-word="true"]')) {
      return;
    }
    const touch = event.touches[0];
    if (!touch) {
      return;
    }
    clearLongPress();
    longPressOriginRef.current = { x: touch.clientX, y: touch.clientY };
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTimerRef.current = null;
      longPressOriginRef.current = null;
      ignoreNextClickRef.current = true;
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(14);
      }
      onToggleSelect(note.id);
    }, 420);
  };

  const handleCardTouchMove = (event: React.TouchEvent<HTMLElement>) => {
    const origin = longPressOriginRef.current;
    if (!origin) {
      return;
    }
    const touch = event.touches[0];
    if (!touch) {
      clearLongPress();
      return;
    }
    if (
      Math.abs(touch.clientX - origin.x) > 10 ||
      Math.abs(touch.clientY - origin.y) > 10
    ) {
      clearLongPress();
    }
  };

  const handleCardClick = (event: React.MouseEvent<HTMLElement>) => {
    if (ignoreNextClickRef.current) {
      ignoreNextClickRef.current = false;
      return;
    }
    if (!isSelectionMode || !onToggleSelect) {
      return;
    }
    const target = event.target as HTMLElement | null;
    if (target?.closest('button, a, [data-speech-word="true"]')) {
      return;
    }
    onToggleSelect(note.id);
  };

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
    setIsRawEdit(false);
    flushPendingSave(draftText);
  };

  const commitTextImmediate = (nextText: string) => {
    pendingTextRef.current = null;
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    setDraftText(nextText);
    const trimmed = nextText.trim();
    const currentImages = note.images ?? [];
    if (!trimmed && currentImages.length === 0) {
      onDelete(note.id);
      return;
    }
    onSaveEdit(
      note.id,
      nextText,
      currentImages.length > 0 ? currentImages : undefined,
    );
  };

  const handleToggleChecklistMode = () => {
    flushPendingSave(draftText);
    const current = draftText;
    const converted = toggleTextAsChecklist(current);
    setIsRawEdit(false);
    setEditingChecklistLine(null);
    setDraftText(converted);
    const currentImages = note.images ?? [];
    if (!converted.trim() && currentImages.length === 0) {
      return;
    }
    onSaveEdit(
      note.id,
      converted,
      currentImages.length > 0 ? currentImages : undefined,
    );
    if (!hasChecklist(current) && !current.trim()) {
      setChecklistItemDraft('');
      setEditingChecklistLine(0);
    }
  };

  const handleToggleChecklistLine = (lineIndex: number) => {
    const nextText = toggleChecklistItemAtLine(draftText, lineIndex);
    commitTextImmediate(nextText);
  };

  const handleStartEditChecklistLine = (lineIndex: number, initialText: string) => {
    setChecklistItemDraft(initialText);
    setEditingChecklistLine(lineIndex);
  };

  const handleCommitChecklistLine = (lineIndex: number, addNext = false) => {
    const updated = updateChecklistItemTextAtLine(
      draftText,
      lineIndex,
      checklistItemDraft,
    );
    if (addNext) {
      const inserted = insertChecklistItemAfter(updated, lineIndex, '');
      commitTextImmediate(inserted.text);
      setChecklistItemDraft('');
      setEditingChecklistLine(inserted.newLineIndex);
      return;
    }
    setEditingChecklistLine(null);
    commitTextImmediate(updated);
  };

  const handleAddChecklistItem = () => {
    const inserted = insertChecklistItemAfter(draftText);
    setIsExpanded(true);
    commitTextImmediate(inserted.text);
    setChecklistItemDraft('');
    setEditingChecklistLine(inserted.newLineIndex);
  };

  const handleRemoveChecklistLine = (lineIndex: number) => {
    setEditingChecklistLine(null);
    const nextText = removeChecklistItemAtLine(draftText, lineIndex);
    commitTextImmediate(nextText);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      flushPendingSave(draftText);
      setIsRawEdit(false);
      event.currentTarget.blur();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      flushPendingSave(draftText);
      setIsRawEdit(false);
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

  const handleCut = async () => {
    const textToCut = draftText.trim();
    if (!textToCut) {
      onCopyError?.('Esta nota contém apenas foto.');
      return;
    }

    flushPendingSave(draftText);
    const ok = await copyTextSafely(textToCut);
    if (!ok) {
      onCopyError?.('Não foi possível recortar o texto automaticamente.');
      return;
    }

    if (onCut) {
      onCut(note.id);
    } else {
      onDelete(note.id);
    }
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

  const handleCopyImage = async (
    event: React.MouseEvent,
    image: NoteImage,
  ) => {
    event.stopPropagation();
    const result = await copyImageToClipboard(image.dataUrl);
    if (result === 'unsupported') {
      onCopyError?.('Seu navegador não permite copiar imagens automaticamente.');
      return;
    }
    if (result === 'denied') {
      onCopyError?.('Não foi possível copiar a foto para a área de transferência.');
      return;
    }
    setCopiedImageId(image.id);
    if (copiedImageTimerRef.current !== null) {
      window.clearTimeout(copiedImageTimerRef.current);
    }
    copiedImageTimerRef.current = window.setTimeout(() => {
      setCopiedImageId(null);
      copiedImageTimerRef.current = null;
    }, 1800);
    onCopyError?.('Foto copiada.');
  };

  const handleCutImage = async (
    event: React.MouseEvent,
    image: NoteImage,
  ) => {
    event.stopPropagation();
    const result = await copyImageToClipboard(image.dataUrl);
    if (result === 'unsupported') {
      onCopyError?.('Seu navegador não permite recortar imagens automaticamente.');
      return;
    }
    if (result === 'denied') {
      onCopyError?.('Não foi possível recortar a foto. Ela foi mantida na nota.');
      return;
    }
    handleRemoveImage(image.id);
    onCopyError?.('Foto recortada para a área de transferência.');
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
  const showInlineMeta =
    isTopLeftTimestamp ||
    note.durationSec !== null ||
    hasNoteImages ||
    checklistProgress !== null ||
    currentFolder !== null;

  const metaParts: { key: string; label: string; accent?: boolean }[] = [];
  if (isTopLeftTimestamp) {
    metaParts.push({ key: 'time', label: timestampLabel });
  }
  if (note.durationSec !== null) {
    metaParts.push({
      key: 'voice',
      label: `Voz ${formatDuration(note.durationSec)}`,
    });
  }
  if (checklistProgress !== null) {
    metaParts.push({
      key: 'checklist',
      label: `${checklistProgress.done}/${checklistProgress.total}`,
      accent: checklistProgress.done === checklistProgress.total,
    });
  }
  if (hasNoteImages) {
    metaParts.push({
      key: 'images',
      label:
        noteImages.length === 1 ? '1 foto' : `${noteImages.length} fotos`,
    });
  }
  if (currentFolder) {
    metaParts.push({
      key: 'folder',
      label: currentFolder.name,
      accent: true,
    });
  }

  const textStyle: React.CSSProperties = {
    fontFamily: getFontFamilyStack(appearance.fontFamily),
    fontSize: `${appearance.fontSize}px`,
    lineHeight: appearance.lineHeight,
    fontWeight: appearance.fontWeight,
  };

  const renderSpeechLine = (
    displayText: string,
    lineIndex: number,
    textOffsetStart = 0,
  ) => {
    const lineTokens = (speechDocument?.wordsByLine[lineIndex] ?? []).filter(
      (token) => token.start >= textOffsetStart,
    );
    if (lineTokens.length === 0) {
      return displayText || '\u00A0';
    }

    const nodes: React.ReactNode[] = [];
    let cursor = 0;

    for (const token of lineTokens) {
      const localStart = token.start - textOffsetStart;
      const localEnd = token.end - textOffsetStart;
      if (localStart > cursor) {
        nodes.push(
          <span key={`sp-g-${lineIndex}-${cursor}`}>
            {displayText.slice(cursor, localStart)}
          </span>,
        );
      }

      const rawSlice = displayText.slice(localStart, localEnd);
      if (!token.speakable) {
        nodes.push(
          <span key={`sp-p-${token.index}`}>{rawSlice}</span>,
        );
      } else if (token.index === activeWordIndex) {
        nodes.push(
          <mark
            key={`sp-w-${token.index}`}
            ref={activeWordRef}
            data-speech-word="true"
            onClick={(event) => {
              event.stopPropagation();
              onSeekToWord?.(note.id, draftText, token.index);
            }}
            style={{
              backgroundColor: 'var(--vn-accent)',
              color: 'var(--vn-accent-ink)',
              boxShadow: '0 0 0 1px var(--vn-accent)',
            }}
            className={`cursor-pointer rounded-[4px] px-[1px] -mx-[1px] ${
              isSpeechPaused ? 'opacity-80' : 'opacity-100'
            }`}
          >
            {rawSlice}
          </mark>,
        );
      } else {
        nodes.push(
          <span
            key={`sp-w-${token.index}`}
            data-speech-word="true"
            role="button"
            tabIndex={0}
            title="Tocar para ler daqui"
            onClick={(event) => {
              event.stopPropagation();
              onSeekToWord?.(note.id, draftText, token.index);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                event.stopPropagation();
                onSeekToWord?.(note.id, draftText, token.index);
              }
            }}
            className="cursor-pointer rounded-[3px] transition-colors duration-100 hover:bg-[var(--vn-accent-soft)] hover:text-[var(--vn-text)]"
          >
            {rawSlice}
          </span>,
        );
      }

      cursor = localEnd;
    }

    if (cursor < displayText.length) {
      nodes.push(
        <span key={`sp-end-${lineIndex}-${cursor}`}>
          {displayText.slice(cursor)}
        </span>,
      );
    }

    return nodes;
  };

  const isLineActiveParagraph = (lineIndex: number) => {
    if (!showSpeechHighlight || !speechDocument) {
      return false;
    }
    const lineTokens = speechDocument.wordsByLine[lineIndex];
    return (
      Boolean(lineTokens && lineTokens.length > 0) &&
      lineTokens[0].paragraphIndex === activeParagraphIndex
    );
  };

  return (
    <article
      ref={cardRef}
      onClick={handleCardClick}
      onTouchStart={handleCardTouchStart}
      onTouchMove={handleCardTouchMove}
      onTouchEnd={clearLongPress}
      onTouchCancel={clearLongPress}
      onDragOver={handleCardDragOver}
      onDragLeave={handleCardDragLeave}
      onDrop={handleCardDrop}
      aria-busy={isDictating || undefined}
      data-selected={isSelected ? 'true' : undefined}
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
        borderColor:
          isSelected || isFocused || isDragged || isDictating || isSpeaking
            ? 'var(--vn-accent)'
            : 'var(--vn-border)',
        backgroundColor: isSelected
          ? 'color-mix(in srgb, var(--vn-accent) 9%, var(--vn-card))'
          : 'var(--vn-card)',
        boxShadow: getCardShadowCss(appearance.cardShadow),
      }}
      className={`group/card relative mx-auto flex flex-col justify-between px-4 transition-colors duration-150 ${
        isDragged ? 'opacity-50' : ''
      } ${isSelectionMode ? 'cursor-pointer select-none' : ''}`}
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

      {/* Cabeçalho compacto da nota: seleção + alça + metadados à esquerda, ações agrupadas à direita */}
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          {onToggleSelect && (
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                onToggleSelect(note.id);
              }}
              aria-pressed={isSelected}
              aria-label={
                isSelected ? 'Desmarcar nota' : 'Selecionar nota'
              }
              title={isSelected ? 'Desmarcar nota' : 'Selecionar nota'}
              style={
                isSelected
                  ? {
                      backgroundColor: 'var(--vn-accent)',
                      borderColor: 'var(--vn-accent)',
                      color: 'var(--vn-accent-ink)',
                    }
                  : undefined
              }
              className={`flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-md border transition-[opacity,background-color,border-color,color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                isSelected
                  ? 'opacity-100'
                  : isSelectionMode
                    ? 'border-[var(--vn-muted)] bg-transparent opacity-80 hover:border-[var(--vn-accent)] hover:opacity-100'
                    : 'border-[var(--vn-border)] bg-transparent opacity-45 hover:border-[var(--vn-accent)] hover:opacity-100 sm:opacity-0 sm:focus-visible:opacity-100 sm:group-hover/card:opacity-80'
              }`}
            >
              {isSelected && <CheckIcon className="h-3.5 w-3.5 stroke-[2.5]" />}
            </button>
          )}

          <button
            type="button"
            draggable={!isSelectionMode}
            onDragStart={handleHandleDragStart}
            onDragEnd={handleHandleDragEnd}
            aria-label="Arrastar nota para reordenar ou mover para guia"
            title="Arrastar para reordenar, mover para guia ou copiar texto"
            className={`-ml-1 flex h-7 w-5 shrink-0 cursor-grab items-center justify-center rounded-md text-[var(--vn-muted)] opacity-60 transition-colors duration-150 hover:bg-[var(--vn-surface-alt)] hover:text-[var(--vn-text)] hover:opacity-100 active:cursor-grabbing ${
              isSelectionMode ? 'hidden' : ''
            }`}
          >
            <GripIcon className="h-3.5 w-3.5" />
          </button>

          {typeof noteNumber === 'number' && (
            <span
              aria-label={`Nota número ${noteNumber}`}
              title={`Nota #${noteNumber}`}
              style={{
                backgroundColor: 'var(--vn-accent-soft)',
                color: 'var(--vn-accent)',
                fontSize: `${Math.max(10, Math.min(12, appearance.timestampSize - 1))}px`,
              }}
              className="inline-flex h-5 shrink-0 items-center rounded-md px-1.5 font-semibold leading-none tabular-nums"
            >
              #{noteNumber}
            </span>
          )}

          {note.pinned && (
            <span
              title="Nota fixada"
              aria-label="Nota fixada"
              style={{ color: 'var(--vn-accent)' }}
              className="inline-flex shrink-0 items-center"
            >
              <PinFilledIcon className="h-3.5 w-3.5 rotate-45" />
            </span>
          )}

          {showInlineMeta && (
            <div
              style={{
                fontSize: `${appearance.timestampSize}px`,
                color: 'var(--vn-muted)',
              }}
              className="flex min-w-0 flex-wrap items-center gap-1.5 tabular-nums"
            >
              {metaParts.map((part, idx) => (
                <span key={part.key} className="inline-flex items-center gap-1.5">
                  {idx > 0 && (
                    <span aria-hidden="true" className="opacity-50">
                      ·
                    </span>
                  )}
                  <span
                    style={part.accent ? { color: 'var(--vn-accent)' } : undefined}
                    className={part.accent ? 'font-medium' : undefined}
                  >
                    {part.label}
                  </span>
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Ações agrupadas à direita */}
        <div className="flex shrink-0 items-center gap-0.5 opacity-90 transition-opacity duration-150 sm:opacity-70 sm:focus-within:opacity-100 sm:group-hover/card:opacity-100">
          {isTopRightTimestamp && (
            <span
              style={{
                fontSize: `${appearance.timestampSize}px`,
                color: 'var(--vn-muted)',
              }}
              className="mr-1.5 tabular-nums"
            >
              {timestampLabel}
            </span>
          )}

          <button
            type="button"
            onClick={handleToggleChecklistMode}
            aria-pressed={noteHasChecklist}
            aria-label={
              noteHasChecklist
                ? 'Converter em texto simples'
                : 'Converter em checklist'
            }
            title={
              noteHasChecklist
                ? 'Converter em texto simples'
                : 'Transformar em checklist'
            }
            style={
              noteHasChecklist
                ? {
                    backgroundColor: 'var(--vn-accent-soft)',
                    color: 'var(--vn-accent)',
                  }
                : undefined
            }
            className={`flex h-7 w-7 cursor-pointer items-center justify-center rounded-md transition-colors duration-150 ${
              noteHasChecklist
                ? ''
                : 'text-[var(--vn-muted)] hover:bg-[var(--vn-surface-alt)] hover:text-[var(--vn-text)]'
            }`}
          >
            <ChecklistIcon className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => void handleCut()}
            aria-label="Recortar texto da nota"
            title={draftText.trim() ? 'Recortar' : 'Sem texto para recortar'}
            className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--vn-muted)] transition-colors duration-150 hover:bg-[var(--vn-surface-alt)] hover:text-[var(--vn-text)]"
          >
            <ScissorsIcon className="h-3.5 w-3.5" />
          </button>

          {onToggleDictate && (
            <button
              type="button"
              onClick={() => {
                flushPendingSave(draftText);
                onToggleDictate(note.id, draftText);
              }}
              aria-pressed={isDictating}
              aria-label={
                isDictating
                  ? 'Parar ditado nesta nota'
                  : 'Gravar áudio nesta nota'
              }
              title={isDictating ? 'Parar ditado' : 'Ditar áudio nesta nota'}
              style={
                isDictating
                  ? {
                      backgroundColor: 'var(--vn-accent-soft)',
                      color: 'var(--vn-accent)',
                    }
                  : undefined
              }
              className={`flex h-7 w-7 items-center justify-center rounded-md transition-colors duration-150 ${
                isDictating
                  ? ''
                  : 'text-[var(--vn-muted)] hover:bg-[var(--vn-surface-alt)] hover:text-[var(--vn-text)]'
              }`}
            >
              {isDictating ? (
                <StopSquareIcon className="h-3.5 w-3.5" />
              ) : (
                <MicIcon className="h-3.5 w-3.5" />
              )}
            </button>
          )}

          {onToggleSpeak && (
            <button
              type="button"
              onClick={() => onToggleSpeak(note.id, draftText)}
              aria-pressed={isSpeaking}
              aria-label={
                isPreparingSpeech
                  ? 'Preparando voz offline (clique para cancelar)'
                  : isSpeaking
                    ? 'Parar leitura em voz alta'
                    : 'Ouvir nota em voz alta'
              }
              title={
                isPreparingSpeech
                  ? 'Gerando áudio...'
                  : isSpeaking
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
              className={`flex h-7 w-7 items-center justify-center rounded-md transition-colors duration-150 ${
                isSpeaking
                  ? ''
                  : 'text-[var(--vn-muted)] hover:bg-[var(--vn-surface-alt)] hover:text-[var(--vn-text)]'
              }`}
            >
              {isPreparingSpeech ? (
                <LoaderIcon className="h-3.5 w-3.5 animate-spin" />
              ) : isSpeaking ? (
                <StopSquareIcon className="h-3.5 w-3.5" />
              ) : (
                <VolumeIcon className="h-3.5 w-3.5" />
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            aria-label="Adicionar foto à nota"
            title="Adicionar foto"
            className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--vn-muted)] transition-colors duration-150 hover:bg-[var(--vn-surface-alt)] hover:text-[var(--vn-text)]"
          >
            <ImageIcon className="h-3.5 w-3.5" />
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
              className={`flex h-7 w-7 items-center justify-center rounded-md transition-colors duration-150 ${
                copied
                  ? ''
                  : 'text-[var(--vn-muted)] hover:bg-[var(--vn-surface-alt)] hover:text-[var(--vn-text)]'
              }`}
            >
              {copied ? (
                <CheckIcon className="h-3.5 w-3.5" />
              ) : (
                <CopyIcon className="h-3.5 w-3.5" />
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
            className={`flex h-7 w-7 items-center justify-center rounded-md transition-colors duration-150 ${
              note.pinned
                ? 'hover:bg-[var(--vn-accent-soft)]'
                : 'text-[var(--vn-muted)] hover:bg-[var(--vn-surface-alt)] hover:text-[var(--vn-text)]'
            }`}
          >
            <PinOutlineIcon className="h-3.5 w-3.5 rotate-45" />
          </button>

          <button
            type="button"
            onClick={() => onDelete(note.id)}
            aria-label="Excluir nota"
            title="Excluir"
            className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--vn-muted)] transition-colors duration-150 hover:bg-[#3A1E20] hover:text-[#F48A8A]"
          >
            <TrashIcon className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Corpo da nota alinhado à largura total do card */}
      <div className={`min-w-0 ${isSelectionMode ? 'pointer-events-none' : ''}`}>
        {hasNoteImages && (
          <div
            className={
              noteImages.length === 1
                ? 'mb-2'
                : 'mb-2 grid max-w-2xl grid-cols-2 gap-2 sm:grid-cols-3'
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
                <div className="absolute top-1.5 right-1.5 flex items-center gap-1 opacity-95 transition-opacity duration-150 sm:opacity-0 sm:focus-within:opacity-100 sm:group-hover/img:opacity-100">
                  <button
                    type="button"
                    onClick={(event) => void handleCopyImage(event, image)}
                    aria-label="Copiar foto"
                    title="Copiar foto"
                    className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-black/75 text-white backdrop-blur-xs transition-colors duration-150 hover:bg-[var(--vn-accent)] hover:text-[var(--vn-accent-ink)]"
                  >
                    {copiedImageId === image.id ? (
                      <CheckIcon className="h-3.5 w-3.5" />
                    ) : (
                      <CopyIcon className="h-3.5 w-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={(event) => void handleCutImage(event, image)}
                    aria-label="Recortar foto"
                    title="Recortar foto"
                    className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-black/75 text-white backdrop-blur-xs transition-colors duration-150 hover:bg-[var(--vn-accent)] hover:text-[var(--vn-accent-ink)]"
                  >
                    <ScissorsIcon className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      handleRemoveImage(image.id);
                    }}
                    aria-label="Remover foto da nota"
                    title="Remover foto"
                    className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-black/75 text-white backdrop-blur-xs transition-colors duration-150 hover:bg-[#E05252]"
                  >
                    <CloseIcon className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {isDictating ? (
          <div
            onClick={() => onToggleDictate?.(note.id, note.text)}
            style={{ ...textStyle, color: 'var(--vn-text)' }}
            className="min-h-[24px] cursor-pointer whitespace-pre-wrap break-words py-0.5"
            title="Clique para parar o ditado"
          >
            {note.text && <span>{note.text}</span>}
            {note.text && dictationInterimText && ' '}
            {dictationInterimText && (
              <span className="italic text-[var(--vn-muted)]">
                {dictationInterimText}
              </span>
            )}
            {!note.text && !dictationInterimText && (
              <span className="italic text-[var(--vn-muted)] opacity-75">
                Ouvindo... fale agora
              </span>
            )}
          </div>
        ) : noteHasChecklist && !isRawEdit ? (
          <div className="relative space-y-1">
            {(() => {
              const allLines = draftText.split('\n');
              const renderedLines = shouldCollapse
                ? allLines.slice(0, MAX_COLLAPSED_LINES)
                : allLines;
              const checkboxOffsetTop = Math.max(
                2,
                Math.round((lineHeightPx - 18) / 2),
              );

              return renderedLines.map((line, lineIdx) => {
                const item = parseChecklistLine(line);
                if (!item) {
                  if (!line.trim()) {
                    return <div key={`empty-${lineIdx}`} className="h-2" />;
                  }
                  const activeLine = isLineActiveParagraph(lineIdx);
                  return (
                    <div
                      key={`plain-${lineIdx}`}
                      role={showSpeechHighlight ? undefined : 'button'}
                      tabIndex={showSpeechHighlight ? undefined : 0}
                      onClick={
                        showSpeechHighlight
                          ? undefined
                          : () => {
                              setIsRawEdit(true);
                              setIsFocused(true);
                              window.setTimeout(() => {
                                const el = textareaRef.current;
                                if (el) {
                                  el.focus();
                                  el.setSelectionRange(
                                    el.value.length,
                                    el.value.length,
                                  );
                                }
                              }, 0);
                            }
                      }
                      onKeyDown={
                        showSpeechHighlight
                          ? undefined
                          : (event) => {
                              if (event.key === 'Enter' || event.key === ' ') {
                                event.preventDefault();
                                setIsRawEdit(true);
                                setIsFocused(true);
                                window.setTimeout(
                                  () => textareaRef.current?.focus(),
                                  0,
                                );
                              }
                            }
                      }
                      style={{
                        ...textStyle,
                        color: 'var(--vn-text)',
                        ...(activeLine
                          ? {
                              backgroundColor:
                                'color-mix(in srgb, var(--vn-accent) 10%, transparent)',
                            }
                          : undefined),
                      }}
                      className={`whitespace-pre-wrap break-words py-0.5 ${
                        showSpeechHighlight
                          ? 'rounded-md px-1.5 -mx-1.5 transition-colors duration-150'
                          : 'cursor-text'
                      }`}
                    >
                      {showSpeechHighlight
                        ? renderSpeechLine(line, lineIdx, 0)
                        : showSearchHighlight
                          ? renderHighlightedPiece(
                              line,
                              searchQuery,
                              `hl-${note.id}-${lineIdx}`,
                            )
                          : line}
                    </div>
                  );
                }

                const isEditingLine = editingChecklistLine === lineIdx;
                const activeChecklistLine = isLineActiveParagraph(lineIdx);
                const checklistContentStart = Math.max(
                  0,
                  line.length - item.text.length,
                );
                return (
                  <div
                    key={`chk-${lineIdx}`}
                    style={
                      activeChecklistLine
                        ? {
                            backgroundColor:
                              'color-mix(in srgb, var(--vn-accent) 10%, transparent)',
                          }
                        : undefined
                    }
                    className={`group/item flex items-start gap-2.5 rounded-md py-0.5 pr-1 transition-colors duration-100 ${
                      activeChecklistLine
                        ? 'px-1.5 -mx-1.5'
                        : 'hover:bg-[var(--vn-surface-alt)]/35'
                    }`}
                  >
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={item.checked}
                      aria-label={
                        item.checked
                          ? `Desmarcar ${item.text || 'item'}`
                          : `Marcar ${item.text || 'item'}`
                      }
                      onClick={(event) => {
                        event.stopPropagation();
                        handleToggleChecklistLine(lineIdx);
                      }}
                      style={{
                        marginTop: `${checkboxOffsetTop}px`,
                        ...(item.checked
                          ? {
                              backgroundColor: 'var(--vn-accent)',
                              borderColor: 'var(--vn-accent)',
                              color: 'var(--vn-accent-ink)',
                            }
                          : undefined),
                      }}
                      className={`flex h-[18px] w-[18px] shrink-0 cursor-pointer items-center justify-center rounded-[5px] border transition-[background-color,border-color,transform] duration-150 active:scale-90 ${
                        item.checked
                          ? ''
                          : 'border-[var(--vn-muted)]/60 bg-transparent hover:border-[var(--vn-accent)]'
                      }`}
                    >
                      {item.checked && (
                        <CheckIcon className="h-3 w-3 stroke-[2.75]" />
                      )}
                    </button>

                    {isEditingLine ? (
                      <input
                        ref={checklistInputRef}
                        type="text"
                        value={checklistItemDraft}
                        onChange={(event) =>
                          setChecklistItemDraft(event.target.value)
                        }
                        onBlur={() => handleCommitChecklistLine(lineIdx, false)}
                        onKeyDown={(event) => {
                          if (
                            event.key === 'Enter' &&
                            !event.nativeEvent.isComposing
                          ) {
                            event.preventDefault();
                            event.stopPropagation();
                            handleCommitChecklistLine(lineIdx, true);
                            return;
                          }
                          if (
                            event.key === 'Backspace' &&
                            checklistItemDraft === ''
                          ) {
                            event.preventDefault();
                            event.stopPropagation();
                            handleRemoveChecklistLine(lineIdx);
                            return;
                          }
                          if (event.key === 'Escape') {
                            event.preventDefault();
                            event.stopPropagation();
                            handleCommitChecklistLine(lineIdx, false);
                          }
                        }}
                        placeholder="Escreva o item..."
                        style={{
                          ...textStyle,
                          color: item.checked
                            ? 'var(--vn-muted)'
                            : 'var(--vn-text)',
                        }}
                        className={`min-w-0 flex-1 bg-transparent focus:outline-none ${
                          item.checked ? 'line-through opacity-65' : ''
                        }`}
                      />
                    ) : (
                      <div
                        role={showSpeechHighlight ? undefined : 'button'}
                        tabIndex={showSpeechHighlight ? undefined : 0}
                        onClick={
                          showSpeechHighlight
                            ? undefined
                            : (event) => {
                                event.stopPropagation();
                                handleStartEditChecklistLine(
                                  lineIdx,
                                  item.text,
                                );
                              }
                        }
                        onKeyDown={
                          showSpeechHighlight
                            ? undefined
                            : (event) => {
                                if (event.key === 'Enter' || event.key === ' ') {
                                  event.preventDefault();
                                  handleStartEditChecklistLine(
                                    lineIdx,
                                    item.text,
                                  );
                                }
                              }
                        }
                        style={{
                          ...textStyle,
                          color: item.checked
                            ? 'var(--vn-muted)'
                            : 'var(--vn-text)',
                        }}
                        className={`min-w-0 flex-1 break-words ${
                          showSpeechHighlight ? '' : 'cursor-text'
                        } ${item.checked ? 'line-through opacity-60' : ''}`}
                      >
                        {item.text ? (
                          showSpeechHighlight ? (
                            renderSpeechLine(
                              item.text,
                              lineIdx,
                              checklistContentStart,
                            )
                          ) : showSearchHighlight ? (
                            renderHighlightedPiece(
                              item.text,
                              searchQuery,
                              `hl-${note.id}-${lineIdx}`,
                            )
                          ) : (
                            item.text
                          )
                        ) : (
                          <span className="italic text-[var(--vn-muted)] opacity-60">
                            Item vazio...
                          </span>
                        )}
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation();
                        handleRemoveChecklistLine(lineIdx);
                      }}
                      aria-label="Remover item"
                      title="Remover item"
                      className="mt-0.5 flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-[var(--vn-muted)] opacity-0 transition-opacity duration-150 hover:bg-[#3A1E20] hover:text-[#F48A8A] focus-visible:opacity-100 group-hover/item:opacity-85"
                    >
                      <CloseIcon className="h-3 w-3" />
                    </button>
                  </div>
                );
              });
            })()}

            {!shouldCollapse && !isSelectionMode && (
              <div className="flex items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation();
                    handleAddChecklistItem();
                  }}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-md py-0.5 pr-2 text-[12px] font-medium text-[var(--vn-muted)] transition-colors duration-150 hover:text-[var(--vn-accent)]"
                >
                  <PlusIcon className="h-3.5 w-3.5" />
                  Adicionar item
                </button>
                <button
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation();
                    setIsRawEdit(true);
                    setIsFocused(true);
                    window.setTimeout(() => {
                      const el = textareaRef.current;
                      if (el) {
                        el.focus();
                        el.setSelectionRange(el.value.length, el.value.length);
                      }
                    }, 0);
                  }}
                  className="cursor-pointer rounded-md px-1.5 py-0.5 text-[11px] font-medium text-[var(--vn-muted)] opacity-75 transition-opacity duration-150 hover:text-[var(--vn-text)] hover:opacity-100"
                >
                  Editar texto
                </button>
              </div>
            )}

            {shouldCollapse && (
              <div
                aria-hidden="true"
                style={{
                  background: isSelected
                    ? 'linear-gradient(to bottom, transparent, color-mix(in srgb, var(--vn-accent) 9%, var(--vn-card)))'
                    : 'linear-gradient(to bottom, transparent, var(--vn-card))',
                }}
                className="pointer-events-none absolute right-0 bottom-0 left-0 h-10"
              />
            )}
          </div>
        ) : showSpeechHighlight && speechDocument ? (
          <div
            style={{ ...textStyle, color: 'var(--vn-text)' }}
            className="whitespace-pre-wrap break-words py-0.5"
          >
            {draftText.split('\n').map((line, lineIdx) => {
              const activeLine = isLineActiveParagraph(lineIdx);
              return (
                <div
                  key={`sp-line-${lineIdx}`}
                  style={
                    activeLine
                      ? {
                          backgroundColor:
                            'color-mix(in srgb, var(--vn-accent) 10%, transparent)',
                        }
                      : undefined
                  }
                  className={
                    activeLine
                      ? 'rounded-md px-1.5 -mx-1.5 transition-colors duration-150'
                      : 'transition-colors duration-150'
                  }
                >
                  {renderSpeechLine(line, lineIdx, 0)}
                </div>
              );
            })}
          </div>
        ) : showSearchHighlight ? (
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
            className="cursor-text whitespace-pre-wrap break-words"
          >
            {renderHighlightedPiece(draftText, searchQuery, `hl-${note.id}`)}
          </div>
        ) : (
          <div className="relative">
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
            {shouldCollapse && (
              <div
                aria-hidden="true"
                style={{
                  background: isSelected
                    ? 'linear-gradient(to bottom, transparent, color-mix(in srgb, var(--vn-accent) 9%, var(--vn-card)))'
                    : 'linear-gradient(to bottom, transparent, var(--vn-card))',
                }}
                className="pointer-events-none absolute right-0 bottom-0 left-0 h-12"
              />
            )}
          </div>
        )}

        {isLongNote &&
          !isDictating &&
          !showSearchHighlight &&
          !isFocused &&
          !isSpeaking && (
          <button
            type="button"
            aria-expanded={isExpanded}
            onClick={(event) => {
              event.stopPropagation();
              setIsExpanded((prev) => !prev);
            }}
            style={{ color: 'var(--vn-accent)' }}
            className="pointer-events-auto mt-1.5 inline-flex cursor-pointer items-center gap-1 text-[13px] font-medium transition-opacity duration-150 hover:opacity-80"
          >
            <span>{isExpanded ? 'Mostrar menos' : 'Ver mais'}</span>
            <ChevronDownIcon
              className={`h-4 w-4 transition-transform duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                isExpanded ? 'rotate-180' : ''
              }`}
            />
          </button>
        )}

        {tags.length > 0 && (
          <div className="mt-1.5 flex flex-wrap gap-2">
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
                    color: isActiveTag ? 'var(--vn-accent)' : 'var(--vn-muted)',
                  }}
                  className={`text-xs font-medium transition-colors duration-150 hover:underline ${
                    isActiveTag ? 'underline' : 'hover:text-[var(--vn-accent)]'
                  }`}
                >
                  {tag}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {(isBottomLeftTimestamp || isBottomRightTimestamp) && (
        <div
          style={{
            fontSize: `${appearance.timestampSize}px`,
            color: 'var(--vn-muted)',
          }}
          className={`mt-2 flex items-center tabular-nums ${
            isBottomRightTimestamp ? 'justify-end' : 'justify-start'
          }`}
        >
          <span>{timestampLabel}</span>
        </div>
      )}
    </article>
  );
}
