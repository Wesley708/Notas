import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckIcon,
  ClipboardIcon,
  CloseIcon,
  ImageIcon,
  MicIcon,
  ScreenshotIcon,
  SearchIcon,
  SettingsIcon,
} from './components/Icons';
import { ActiveFolderFilter, FolderBar } from './components/FolderBar';
import { ImageLightbox } from './components/ImageLightbox';
import { InlinePrintBar } from './components/InlinePrintBar';
import { LiveDraftDrawer } from './components/LiveDraftDrawer';
import { NoteCard } from './components/NoteCard';
import { PWAInstallButton } from './components/PWAInstallButton';
import { RecordingBar } from './components/RecordingBar';
import { ScreenshotCropperModal } from './components/ScreenshotCropperModal';
import { SettingsModal } from './components/SettingsModal';
import { UndoDeleteToast } from './components/UndoDeleteToast';
import { useAudioVisualizer } from './hooks/useAudioVisualizer';
import { useSpeechRecognition } from './hooks/useSpeechRecognition';
import {
  AppearanceSettings,
  DEFAULT_APPEARANCE,
  Note,
  NoteFilter,
  NoteFolder,
  NoteImage,
  SpeechLanguage,
  VozNotaStorage,
} from './types/note';
import { getAppearanceCssVars } from './utils/appearance';
import {
  dataUrlOrRemoteToBlob,
  extractClipboardImages,
  processImageFile,
  readClipboardContent,
} from './utils/images';
import {
  blobToScreenFrame,
  captureAppViewport,
  CapturedScreenFrame,
  captureScreenFrame,
} from './utils/screenshot';
import { playFeedbackSound } from './utils/sounds';
import {
  createNoteId,
  extractTags,
  formatNoteCount,
  getStorageSizeLabel,
  isSameDay,
  loadStorage,
  normalizeText,
  saveStorage,
  sortNotes,
} from './utils/storage';

const FILTER_OPTIONS: { id: NoteFilter; label: string }[] = [
  { id: 'all', label: 'Todas' },
  { id: 'pinned', label: 'Fixadas' },
  { id: 'today', label: 'Hoje' },
];

const LONG_PRESS_THRESHOLD_MS = 320;

export default function App() {
  const [store, setStore] = useState<VozNotaStorage>(() => loadStorage());
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<NoteFilter>('all');
  const [activeFolder, setActiveFolder] = useState<ActiveFolderFilter>('all');
  const [activeTag, setActiveTag] = useState<string | null>(null);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isEditingVoiceDraft, setIsEditingVoiceDraft] = useState(false);
  const [draftText, setDraftText] = useState('');
  const [draftImages, setDraftImages] = useState<NoteImage[]>([]);
  const [lightboxImage, setLightboxImage] = useState<NoteImage | null>(null);
  const [printCapture, setPrintCapture] = useState<CapturedScreenFrame | null>(
    null,
  );
  const [isPrintBarOpen, setIsPrintBarOpen] = useState(false);
  const [isCapturingScreen, setIsCapturingScreen] = useState(false);
  const [isDraggingImage, setIsDraggingImage] = useState(false);
  const [draggedNoteId, setDraggedNoteId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{
    id: string;
    position: 'before' | 'after';
  } | null>(null);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(
    null,
  );
  const appRootRef = useRef<HTMLDivElement>(null);
  const imageFileInputRef = useRef<HTMLInputElement>(null);
  const composerInputRef = useRef<HTMLTextAreaElement>(null);
  const forceDraftPickerRef = useRef(false);
  const dragDepthRef = useRef(0);
  const draggedNoteIdRef = useRef<string | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const pendingDeleteTimerRef = useRef<number | null>(null);
  const pendingDeleteIdRef = useRef<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const noticeTimerRef = useRef<number | null>(null);

  const showNotice = useCallback((message: string) => {
    setNotice(message);
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
    }
    noticeTimerRef.current = window.setTimeout(() => {
      setNotice(null);
      noticeTimerRef.current = null;
    }, 4000);
  }, []);

  // Persiste alterações no localStorage sob a chave voznota_v1
  useEffect(() => {
    const saved = saveStorage(store);
    if (!saved) {
      showNotice(
        'Armazenamento local cheio. Exporte um backup ou remova algumas fotos.',
      );
    }
  }, [showNotice, store]);

  // Limpa timer pendente de toast ao desmontar
  useEffect(() => {
    return () => {
      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current);
      }
    };
  }, []);

  const speech = useSpeechRecognition({
    language: store.settings.language,
    onNotice: showNotice,
  });

  const isVoiceSessionActive = speech.isRecording || speech.isPaused;
  const audioVisualizer = useAudioVisualizer(speech.isRecording);

  // Cronômetro preciso (congela ao pausar e zera ao encerrar)
  const [elapsedSec, setElapsedSec] = useState(0);
  const timerAccumulatedMsRef = useRef(0);
  const timerSegmentStartRef = useRef<number | null>(null);

  useEffect(() => {
    if (!isVoiceSessionActive) {
      timerAccumulatedMsRef.current = 0;
      timerSegmentStartRef.current = null;
      setElapsedSec(0);
      return;
    }

    if (speech.isPaused) {
      if (timerSegmentStartRef.current !== null) {
        timerAccumulatedMsRef.current += Date.now() - timerSegmentStartRef.current;
        timerSegmentStartRef.current = null;
      }
      setElapsedSec(Math.floor(timerAccumulatedMsRef.current / 1000));
      return;
    }

    // Gravando ativamente
    timerSegmentStartRef.current = Date.now();
    const intervalId = window.setInterval(() => {
      if (timerSegmentStartRef.current === null) return;
      const totalMs =
        timerAccumulatedMsRef.current +
        (Date.now() - timerSegmentStartRef.current);
      setElapsedSec(Math.floor(totalMs / 1000));
    }, 250);

    return () => {
      window.clearInterval(intervalId);
      if (timerSegmentStartRef.current !== null) {
        timerAccumulatedMsRef.current += Date.now() - timerSegmentStartRef.current;
        timerSegmentStartRef.current = null;
      }
    };
  }, [isVoiceSessionActive, speech.isPaused]);

  // Controle de toque rápido vs pressionamento longo (pointerdown / window pointerup)
  const pressStartRef = useRef<number | null>(null);
  const handledByPointerRef = useRef(false);
  const cleanupPointerListenersRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      cleanupPointerListenersRef.current?.();
      cleanupPointerListenersRef.current = null;
      if (pendingDeleteTimerRef.current !== null) {
        window.clearTimeout(pendingDeleteTimerRef.current);
      }
    };
  }, []);

  // Remove da exibição imediatamente enquanto aguarda os 5 segundos para exclusão definitiva
  const activeNotes = useMemo(
    () =>
      pendingDeleteId
        ? store.notes.filter((note) => note.id !== pendingDeleteId)
        : store.notes,
    [pendingDeleteId, store.notes],
  );

  const folders = useMemo(() => store.folders ?? [], [store.folders]);

  const currentCreateFolderId = useMemo(() => {
    if (activeFolder === 'all' || activeFolder === 'unassigned') {
      return undefined;
    }
    return folders.some((folder) => folder.id === activeFolder)
      ? activeFolder
      : undefined;
  }, [activeFolder, folders]);

  useEffect(() => {
    if (
      activeFolder !== 'all' &&
      activeFolder !== 'unassigned' &&
      !folders.some((folder) => folder.id === activeFolder)
    ) {
      setActiveFolder('all');
    }
  }, [activeFolder, folders]);

  const { folderCounts, unassignedCount } = useMemo(() => {
    const counts: Record<string, number> = {};
    let unassigned = 0;
    const validIds = new Set(folders.map((f) => f.id));

    for (const note of activeNotes) {
      if (note.folderId && validIds.has(note.folderId)) {
        counts[note.folderId] = (counts[note.folderId] ?? 0) + 1;
      } else {
        unassigned += 1;
      }
    }
    return { folderCounts: counts, unassignedCount: unassigned };
  }, [activeNotes, folders]);

  const folderScopedNotes = useMemo(() => {
    if (activeFolder === 'all') {
      return activeNotes;
    }
    if (activeFolder === 'unassigned') {
      return activeNotes.filter((note) => !note.folderId);
    }
    return activeNotes.filter((note) => note.folderId === activeFolder);
  }, [activeFolder, activeNotes]);

  const availableTags = useMemo(() => {
    const seen = new Set<string>();
    const tags: string[] = [];
    for (const note of folderScopedNotes) {
      for (const tag of extractTags(note.text)) {
        if (!seen.has(tag)) {
          seen.add(tag);
          tags.push(tag);
        }
      }
    }
    return tags;
  }, [folderScopedNotes]);

  useEffect(() => {
    if (activeTag && !availableTags.includes(activeTag)) {
      setActiveTag(null);
    }
  }, [activeTag, availableTags]);

  const handleTagClick = useCallback((tag: string) => {
    setActiveTag((current) => (current === tag ? null : tag));
  }, []);

  const visibleNotes = useMemo(() => {
    const now = Date.now();
    const normalizedQuery = normalizeText(searchQuery.trim());

    const filtered = folderScopedNotes.filter((note) => {
      if (activeFilter === 'pinned' && !note.pinned) {
        return false;
      }
      if (activeFilter === 'today' && !isSameDay(note.createdAt, now)) {
        return false;
      }
      if (activeTag) {
        const noteTags = extractTags(note.text);
        if (!noteTags.includes(activeTag)) {
          return false;
        }
      }
      if (normalizedQuery) {
        return normalizeText(note.text).includes(normalizedQuery);
      }
      return true;
    });

    return sortNotes(filtered);
  }, [folderScopedNotes, searchQuery, activeFilter, activeTag]);

  const storageSizeLabel = useMemo(() => getStorageSizeLabel(store), [store]);

  const commitDeleteNote = useCallback((id: string) => {
    setStore((prev) => ({
      ...prev,
      notes: prev.notes.filter((note) => note.id !== id),
    }));
  }, []);

  const handleTogglePinNote = useCallback((id: string) => {
    setStore((prev) => ({
      ...prev,
      notes: prev.notes.map((note) =>
        note.id === id
          ? { ...note, pinned: !note.pinned, updatedAt: Date.now() }
          : note,
      ),
    }));
  }, []);

  const handleSaveEditNote = useCallback(
    (id: string, nextText: string, nextImages?: NoteImage[]) => {
      setStore((prev) => ({
        ...prev,
        notes: prev.notes.map((note) => {
          if (note.id !== id) {
            return note;
          }
          const updated: Note = {
            ...note,
            text: nextText,
            updatedAt: Date.now(),
          };
          if (nextImages && nextImages.length > 0) {
            updated.images = nextImages;
          } else {
            delete updated.images;
          }
          return updated;
        }),
      }));
    },
    [],
  );

  const handleDeleteNote = useCallback(
    (id: string) => {
      // Se já houver outra exclusão pendente, confirma a anterior definitivamente primeiro
      if (pendingDeleteTimerRef.current !== null) {
        window.clearTimeout(pendingDeleteTimerRef.current);
        pendingDeleteTimerRef.current = null;
      }
      if (pendingDeleteIdRef.current && pendingDeleteIdRef.current !== id) {
        commitDeleteNote(pendingDeleteIdRef.current);
      }

      pendingDeleteIdRef.current = id;
      setPendingDeleteId(id);

      pendingDeleteTimerRef.current = window.setTimeout(() => {
        pendingDeleteTimerRef.current = null;
        pendingDeleteIdRef.current = null;
        setPendingDeleteId(null);
        commitDeleteNote(id);
      }, 5000);
    },
    [commitDeleteNote],
  );

  const handleUndoDelete = useCallback(() => {
    if (pendingDeleteTimerRef.current !== null) {
      window.clearTimeout(pendingDeleteTimerRef.current);
      pendingDeleteTimerRef.current = null;
    }
    pendingDeleteIdRef.current = null;
    setPendingDeleteId(null);
  }, []);

  const handleCreateFolder = useCallback(
    (rawName: string) => {
      const trimmed = rawName.trim().slice(0, 40);
      if (!trimmed) {
        return;
      }
      const existing = folders.find(
        (folder) => normalizeText(folder.name) === normalizeText(trimmed),
      );
      if (existing) {
        setActiveFolder(existing.id);
        showNotice(`Pasta "${existing.name}" já existe.`);
        return;
      }
      const newFolder: NoteFolder = {
        id: createNoteId(),
        name: trimmed,
        createdAt: Date.now(),
      };
      setStore((prev) => ({
        ...prev,
        folders: [...(prev.folders ?? []), newFolder],
      }));
      setActiveFolder(newFolder.id);
      showNotice(`Pasta "${newFolder.name}" criada!`);
    },
    [folders, showNotice],
  );

  const handleRenameFolder = useCallback(
    (id: string, rawName: string) => {
      const trimmed = rawName.trim().slice(0, 40);
      if (!trimmed) {
        return;
      }
      setStore((prev) => ({
        ...prev,
        folders: (prev.folders ?? []).map((folder) =>
          folder.id === id ? { ...folder, name: trimmed } : folder,
        ),
      }));
      showNotice(`Pasta renomeada para "${trimmed}".`);
    },
    [showNotice],
  );

  const handleDeleteFolder = useCallback(
    (id: string) => {
      setStore((prev) => ({
        ...prev,
        folders: (prev.folders ?? []).filter((folder) => folder.id !== id),
        notes: prev.notes.map((note) => {
          if (note.folderId !== id) {
            return note;
          }
          const next = { ...note };
          delete next.folderId;
          return next;
        }),
      }));
      setActiveFolder((current) => (current === id ? 'all' : current));
      showNotice('Pasta removida. Suas notas continuam em "Todas".');
    },
    [showNotice],
  );

  const handleMoveNoteToFolder = useCallback(
    (noteId: string, folderId: string | undefined) => {
      setStore((prev) => ({
        ...prev,
        notes: prev.notes.map((note) => {
          if (note.id !== noteId) {
            return note;
          }
          const next: Note = {
            ...note,
            updatedAt: Date.now(),
          };
          if (folderId) {
            next.folderId = folderId;
          } else {
            delete next.folderId;
          }
          return next;
        }),
      }));

      if (folderId) {
        const folderName = folders.find((f) => f.id === folderId)?.name;
        showNotice(
          folderName
            ? `Nota movida para "${folderName}".`
            : 'Nota movida para a pasta.',
        );
      } else {
        showNotice('Nota removida da pasta.');
      }
    },
    [folders, showNotice],
  );

  const handleImportNotes = useCallback(
    (incomingNotes: Note[], incomingFolders?: NoteFolder[]): number => {
      const existingIds = new Set(store.notes.map((note) => note.id));
      const newNotes: Note[] = [];

      for (const note of incomingNotes) {
        if (!existingIds.has(note.id)) {
          existingIds.add(note.id);
          newNotes.push(note);
        }
      }

      const existingFolderIds = new Set(
        (store.folders ?? []).map((folder) => folder.id),
      );
      const newFolders: NoteFolder[] = [];
      for (const folder of incomingFolders ?? []) {
        if (!existingFolderIds.has(folder.id)) {
          existingFolderIds.add(folder.id);
          newFolders.push(folder);
        }
      }

      if (newNotes.length > 0 || newFolders.length > 0) {
        setStore((prev) => ({
          ...prev,
          ...(newFolders.length > 0
            ? { folders: [...(prev.folders ?? []), ...newFolders] }
            : {}),
          notes: [...newNotes, ...prev.notes],
        }));
      }

      return newNotes.length;
    },
    [store.folders, store.notes],
  );

  const handleDeleteAllNotes = useCallback(() => {
    if (pendingDeleteTimerRef.current !== null) {
      window.clearTimeout(pendingDeleteTimerRef.current);
      pendingDeleteTimerRef.current = null;
    }
    pendingDeleteIdRef.current = null;
    setPendingDeleteId(null);
    setActiveTag(null);
    setStore((prev) => ({
      ...prev,
      notes: [],
    }));
    playFeedbackSound('cancel', store.settings.soundFeedback);
  }, [store.settings.soundFeedback]);

  const hasActiveFilters =
    searchQuery.trim().length > 0 ||
    activeFilter !== 'all' ||
    activeTag !== null ||
    activeFolder !== 'all';

  const handleClearFilters = () => {
    setSearchQuery('');
    setActiveFilter('all');
    setActiveTag(null);
    setActiveFolder('all');
  };

  const handleSaveVoiceNote = useCallback(() => {
    const edited = isEditingVoiceDraft ? draftText.trim() : '';
    const { text, durationSec } = speech.stop();
    const finalContent = isEditingVoiceDraft ? edited : text.trim();
    const attachedImages = draftImages;

    setIsEditingVoiceDraft(false);
    setDraftText('');
    setDraftImages([]);

    if (!finalContent && attachedImages.length === 0) {
      showNotice('Nenhuma fala foi reconhecida para salvar.');
      return;
    }

    const now = Date.now();
    const newNote: Note = {
      id: createNoteId(),
      text: finalContent,
      createdAt: now,
      updatedAt: now,
      pinned: false,
      durationSec: finalContent ? durationSec || 1 : null,
      ...(attachedImages.length > 0 ? { images: attachedImages } : {}),
      ...(currentCreateFolderId ? { folderId: currentCreateFolderId } : {}),
    };

    setStore((prev) => ({
      ...prev,
      notes: [newNote, ...prev.notes],
    }));
    playFeedbackSound('save', store.settings.soundFeedback);
    showNotice('Nota de voz salva localmente.');
  }, [
    currentCreateFolderId,
    draftImages,
    draftText,
    isEditingVoiceDraft,
    showNotice,
    speech,
    store.settings.soundFeedback,
  ]);

  const handleSaveVoiceNoteRef = useRef(handleSaveVoiceNote);
  useEffect(() => {
    handleSaveVoiceNoteRef.current = handleSaveVoiceNote;
  }, [handleSaveVoiceNote]);

  const handleDiscardVoiceNote = useCallback(() => {
    speech.cancel();
    setIsEditingVoiceDraft(false);
    setDraftText('');
    setDraftImages([]);
    playFeedbackSound('cancel', store.settings.soundFeedback);
    showNotice('Gravação descartada.');
  }, [showNotice, speech, store.settings.soundFeedback]);

  const handleTogglePause = useCallback(() => {
    if (speech.isPaused) {
      if (isEditingVoiceDraft) {
        speech.setDraftText(draftText.trim());
        setIsEditingVoiceDraft(false);
      }
      speech.resume();
    } else {
      speech.pause();
    }
  }, [draftText, isEditingVoiceDraft, speech]);

  const handleRequestEditVoiceDraft = useCallback(() => {
    const currentText = [speech.finalText, speech.interimText]
      .filter((part) => Boolean(part.trim()))
      .join(' ')
      .trim();

    if (speech.isRecording) {
      speech.pause();
    }
    setDraftText(currentText);
    setIsEditingVoiceDraft(true);
  }, [speech]);

  const handleChangeDraftText = useCallback(
    (value: string) => {
      setDraftText(value);
      if (isEditingVoiceDraft) {
        speech.setDraftText(value);
      }
    },
    [isEditingVoiceDraft, speech],
  );

  const handleFinishEditVoiceDraft = useCallback(() => {
    speech.setDraftText(draftText.trim());
    setIsEditingVoiceDraft(false);
  }, [draftText, speech]);

  const hasPendingVoiceDraft = Boolean(
    speech.finalText.trim() || speech.interimText.trim(),
  );
  const showVoiceStrip =
    isVoiceSessionActive || hasPendingVoiceDraft || isEditingVoiceDraft;

  const drawerMode: 'hidden' | 'voice' | 'text' = showVoiceStrip
    ? 'voice'
    : 'hidden';

  // Auto-ajusta a altura da entrada de texto fixa conforme o usuário digita
  useEffect(() => {
    const el = composerInputRef.current;
    if (!el) {
      return;
    }
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
  }, [draftText, showVoiceStrip]);

  const attachImageFiles = useCallback(
    async (blobs: Blob[], options?: { forceDraft?: boolean }) => {
      const validBlobs = blobs.filter((blob) => blob.type.startsWith('image/'));
      if (validBlobs.length === 0) {
        showNotice('Selecione ou cole arquivos de imagem válidos.');
        return;
      }

      const processed: NoteImage[] = [];
      for (const blob of validBlobs) {
        try {
          const name = blob instanceof File ? blob.name : undefined;
          const image = await processImageFile(blob, name);
          processed.push(image);
        } catch (err) {
          const message =
            err instanceof Error
              ? err.message
              : 'Não foi possível processar uma das fotos.';
          showNotice(message);
        }
      }

      if (processed.length === 0) {
        return;
      }

      const hasActiveDraft =
        isVoiceSessionActive ||
        hasPendingVoiceDraft ||
        isEditingVoiceDraft ||
        draftText.trim().length > 0 ||
        draftImages.length > 0;

      // Quando não há texto/rascunho ativo, ao colar/soltar uma foto ela vira uma nota imediatamente
      if (!options?.forceDraft && !hasActiveDraft) {
        const now = Date.now();
        const newNote: Note = {
          id: createNoteId(),
          text: '',
          createdAt: now,
          updatedAt: now,
          pinned: false,
          durationSec: null,
          images: processed,
          ...(currentCreateFolderId ? { folderId: currentCreateFolderId } : {}),
        };
        setStore((prev) => ({
          ...prev,
          notes: [newNote, ...prev.notes],
        }));
        playFeedbackSound('save', store.settings.soundFeedback);
        showNotice(
          processed.length === 1
            ? 'Foto salva como nota!'
            : `${processed.length} fotos salvas como nota!`,
        );
        return;
      }

      setDraftImages((prev) => [...prev, ...processed]);
      showNotice(
        processed.length === 1
          ? 'Foto anexada ao rascunho.'
          : `${processed.length} fotos anexadas ao rascunho.`,
      );
    },
    [
      currentCreateFolderId,
      draftImages.length,
      draftText,
      hasPendingVoiceDraft,
      isEditingVoiceDraft,
      isVoiceSessionActive,
      showNotice,
      store.settings.soundFeedback,
    ],
  );

  const openImagePicker = useCallback((forceDraft = false) => {
    forceDraftPickerRef.current = forceDraft;
    imageFileInputRef.current?.click();
  }, []);

  const savePastedTextAsNote = useCallback(
    (rawText: string) => {
      const trimmed = rawText.trim();
      if (!trimmed) {
        return;
      }
      const now = Date.now();
      const newNote: Note = {
        id: createNoteId(),
        text: trimmed,
        createdAt: now,
        updatedAt: now,
        pinned: false,
        durationSec: null,
        ...(currentCreateFolderId ? { folderId: currentCreateFolderId } : {}),
      };
      setStore((prev) => ({
        ...prev,
        notes: [newNote, ...prev.notes],
      }));
      playFeedbackSound('save', store.settings.soundFeedback);
      showNotice('Texto colado como nota!');
    },
    [currentCreateFolderId, showNotice, store.settings.soundFeedback],
  );

  const handlePasteFromButton = useCallback(async () => {
    setContextMenu(null);
    const result = await readClipboardContent();
    if (result.images.length > 0) {
      await attachImageFiles(result.images);
      return;
    }
    if (result.text) {
      savePastedTextAsNote(result.text);
      return;
    }
    if (result.reason === 'empty' && result.error) {
      showNotice(result.error);
      return;
    }
    // Quando o navegador/iframe bloqueia leitura direta, foca a entrada de texto
    // para o usuário usar Ctrl+V em qualquer lugar ou botão direito -> Colar nela
    composerInputRef.current?.focus();
    showNotice('Pressione Ctrl+V em qualquer lugar ou cole no campo abaixo.');
  }, [attachImageFiles, savePastedTextAsNote, showNotice]);

  const handleComposerPaste = (event: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const data = event.clipboardData;
    const directImages = extractClipboardImages(data);
    if (directImages.length > 0) {
      event.preventDefault();
      event.stopPropagation();
      if (isPrintBarOpen) {
        void openBlobInPrintCropper(directImages[0]);
      } else {
        void attachImageFiles(directImages);
      }
      return;
    }

    const html = data?.getData('text/html') ?? '';
    const plain = (data?.getData('text/plain') ?? '').trim();
    let fallbackSrc = '';
    if (html) {
      try {
        const doc = new DOMParser().parseFromString(html, 'text/html');
        const src = doc.querySelector('img')?.getAttribute('src')?.trim() ?? '';
        if (
          src.startsWith('data:image/') ||
          src.startsWith('https://') ||
          src.startsWith('http://')
        ) {
          fallbackSrc = src;
        }
      } catch {
        // Ignora HTML inválido
      }
    } else if (plain.startsWith('data:image/')) {
      fallbackSrc = plain;
    }

    if (!fallbackSrc) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    void (async () => {
      const blob = await dataUrlOrRemoteToBlob(fallbackSrc);
      if (blob) {
        if (isPrintBarOpen) {
          await openBlobInPrintCropper(blob);
        } else {
          await attachImageFiles([blob]);
        }
      } else {
        showNotice(
          'Esse site bloqueou a cópia direta. Salve a imagem e use o botão Foto.',
        );
      }
    })();
  };

  const handleRemoveDraftImage = useCallback((imageId: string) => {
    setDraftImages((prev) => prev.filter((item) => item.id !== imageId));
  }, []);

  const handleImageFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files ? Array.from(event.target.files) : [];
    const forceDraft = forceDraftPickerRef.current;
    forceDraftPickerRef.current = false;
    event.target.value = '';
    if (files.length > 0) {
      void attachImageFiles(files, { forceDraft });
    }
  };

  const openBlobInPrintCropper = useCallback(
    async (blob: Blob) => {
      try {
        const frame = await blobToScreenFrame(blob);
        setIsPrintBarOpen(false);
        setPrintCapture(frame);
      } catch {
        showNotice('Não foi possível abrir essa imagem para recorte.');
      }
    },
    [showNotice],
  );

  const handleCaptureAppScreen = useCallback(async () => {
    if (isCapturingScreen || !appRootRef.current) {
      return;
    }
    setIsCapturingScreen(true);
    try {
      const frame = await captureAppViewport(appRootRef.current);
      setIsPrintBarOpen(false);
      setPrintCapture(frame);
    } catch {
      showNotice('Não foi possível capturar a tela do aplicativo.');
    } finally {
      setIsCapturingScreen(false);
    }
  }, [isCapturingScreen, showNotice]);

  const handleStartScreenshot = useCallback(async () => {
    setContextMenu(null);
    if (isCapturingScreen || printCapture !== null) {
      return;
    }

    if (isPrintBarOpen) {
      setIsPrintBarOpen(false);
      return;
    }

    setIsCapturingScreen(true);
    try {
      const result = await captureScreenFrame();
      if (result.ok) {
        setPrintCapture(result.frame);
        return;
      }
      if (result.reason === 'blocked' || result.reason === 'unsupported') {
        setIsPrintBarOpen(true);
        return;
      }
      if (result.reason !== 'cancelled' && result.message) {
        showNotice(result.message);
      }
    } finally {
      setIsCapturingScreen(false);
    }
  }, [isCapturingScreen, isPrintBarOpen, printCapture, showNotice]);

  const handleSaveScreenshot = useCallback(
    (image: NoteImage, caption: string) => {
      const now = Date.now();
      const newNote: Note = {
        id: createNoteId(),
        text: caption,
        createdAt: now,
        updatedAt: now,
        pinned: false,
        durationSec: null,
        images: [image],
        ...(currentCreateFolderId ? { folderId: currentCreateFolderId } : {}),
      };

      setStore((prev) => ({
        ...prev,
        notes: [newNote, ...prev.notes],
      }));
      setPrintCapture(null);
      playFeedbackSound('save', store.settings.soundFeedback);
      showNotice('Print salvo como nota!');
    },
    [currentCreateFolderId, showNotice, store.settings.soundFeedback],
  );

  // Colar fotos ou texto com Ctrl+V em qualquer área do aplicativo (vira nota imediatamente)
  useEffect(() => {
    const handleGlobalPaste = (event: ClipboardEvent) => {
      if (isSettingsOpen || lightboxImage !== null || printCapture !== null) {
        return;
      }

      const target = event.target as HTMLElement | null;
      const isEditableTarget = Boolean(
        target?.closest('input, textarea, [contenteditable="true"]'),
      );

      const pastedImages = extractClipboardImages(event.clipboardData);
      if (pastedImages.length > 0) {
        if (isEditableTarget) {
          return;
        }
        event.preventDefault();
        if (isPrintBarOpen) {
          void openBlobInPrintCropper(pastedImages[0]);
        } else {
          void attachImageFiles(pastedImages);
        }
        return;
      }

      // Captura síncrona caso o navegador tenha colado apenas HTML/dataURL de uma imagem web
      const html = event.clipboardData?.getData('text/html') ?? '';
      const plain = (event.clipboardData?.getData('text/plain') ?? '').trim();

      let fallbackSrc = '';
      if (html) {
        try {
          const doc = new DOMParser().parseFromString(html, 'text/html');
          const src = doc.querySelector('img')?.getAttribute('src')?.trim() ?? '';
          if (
            src.startsWith('data:image/') ||
            src.startsWith('https://') ||
            src.startsWith('http://')
          ) {
            fallbackSrc = src;
          }
        } catch {
          // Ignora HTML inválido
        }
      } else if (plain.startsWith('data:image/')) {
        fallbackSrc = plain;
      }

      if (fallbackSrc) {
        if (isEditableTarget) {
          return;
        }
        event.preventDefault();
        void (async () => {
          const blob = await dataUrlOrRemoteToBlob(fallbackSrc);
          if (blob) {
            if (isPrintBarOpen) {
              await openBlobInPrintCropper(blob);
            } else {
              await attachImageFiles([blob]);
            }
          } else {
            showNotice(
              'Esse site bloqueou a cópia direta. Salve a imagem e use o botão Foto.',
            );
          }
        })();
        return;
      }

      // Se não estiver dentro de um campo de texto, colar texto em qualquer lugar cria uma nota
      if (!isEditableTarget && plain) {
        event.preventDefault();
        savePastedTextAsNote(plain);
      }
    };

    window.addEventListener('paste', handleGlobalPaste);
    return () => window.removeEventListener('paste', handleGlobalPaste);
  }, [
    attachImageFiles,
    isPrintBarOpen,
    isSettingsOpen,
    lightboxImage,
    openBlobInPrintCropper,
    printCapture,
    savePastedTextAsNote,
    showNotice,
  ]);

  // Fecha menu de contexto ao clicar fora, rolar ou redimensionar
  useEffect(() => {
    if (!contextMenu) {
      return undefined;
    }
    const closeMenu = () => setContextMenu(null);
    window.addEventListener('click', closeMenu);
    window.addEventListener('scroll', closeMenu, true);
    window.addEventListener('resize', closeMenu);
    window.addEventListener('blur', closeMenu);
    return () => {
      window.removeEventListener('click', closeMenu);
      window.removeEventListener('scroll', closeMenu, true);
      window.removeEventListener('resize', closeMenu);
      window.removeEventListener('blur', closeMenu);
    };
  }, [contextMenu]);

  const handleRootContextMenu = (event: React.MouseEvent<HTMLDivElement>) => {
    if (isSettingsOpen || lightboxImage !== null || printCapture !== null) {
      return;
    }
    const target = event.target as HTMLElement | null;
    if (
      target?.closest(
        'input, textarea, button, a, img, [contenteditable="true"]',
      )
    ) {
      return;
    }

    event.preventDefault();
    const menuWidth = 212;
    const menuHeight = 148;
    const x = Math.min(event.clientX, Math.max(8, window.innerWidth - menuWidth - 8));
    const y = Math.min(event.clientY, Math.max(8, window.innerHeight - menuHeight - 8));
    setContextMenu({ x, y });
  };

  const hasDraggedFiles = (event: React.DragEvent<HTMLDivElement>) => {
    if (draggedNoteIdRef.current !== null) {
      return false;
    }
    const types = Array.from(event.dataTransfer?.types ?? []);
    if (types.includes('application/x-voznota-note')) {
      return false;
    }
    return types.includes('Files');
  };

  const handleDragStartNote = useCallback((id: string) => {
    draggedNoteIdRef.current = id;
    setDraggedNoteId(id);
    setIsDraggingImage(false);
    dragDepthRef.current = 0;
  }, []);

  const handleDragEndNote = useCallback(() => {
    draggedNoteIdRef.current = null;
    setDraggedNoteId(null);
    setDropTarget(null);
  }, []);

  const handleDragOverNote = useCallback(
    (targetId: string, position: 'before' | 'after') => {
      if (draggedNoteIdRef.current === targetId) {
        setDropTarget(null);
        return;
      }
      setDropTarget((current) =>
        current && current.id === targetId && current.position === position
          ? current
          : { id: targetId, position },
      );
    },
    [],
  );

  const handleDragLeaveNote = useCallback((targetId: string) => {
    setDropTarget((current) =>
      current && current.id === targetId ? null : current,
    );
  }, []);

  const handleReorderNote = useCallback(
    (targetId: string, position: 'before' | 'after') => {
      const sourceId = draggedNoteIdRef.current;
      draggedNoteIdRef.current = null;
      setDraggedNoteId(null);
      setDropTarget(null);

      if (!sourceId || sourceId === targetId) {
        return;
      }

      setStore((prev) => {
        const sorted = sortNotes(prev.notes);
        const sourceNote = sorted.find((note) => note.id === sourceId);
        const targetNote = sorted.find((note) => note.id === targetId);
        if (!sourceNote || !targetNote) {
          return prev;
        }

        const targetPinned = targetNote.pinned;
        const otherGroup = sorted.filter(
          (note) => note.pinned !== targetPinned && note.id !== sourceId,
        );
        const targetGroup = sorted.filter(
          (note) => note.pinned === targetPinned && note.id !== sourceId,
        );

        const targetIndex = targetGroup.findIndex(
          (note) => note.id === targetId,
        );
        if (targetIndex === -1) {
          return prev;
        }

        const movedNote: Note = {
          ...sourceNote,
          pinned: targetPinned,
          updatedAt: Date.now(),
        };

        const insertIndex =
          position === 'before' ? targetIndex : targetIndex + 1;
        const nextTargetGroup = [
          ...targetGroup.slice(0, insertIndex),
          movedNote,
          ...targetGroup.slice(insertIndex),
        ].map((note, idx) => ({
          ...note,
          order: idx,
        }));

        return {
          ...prev,
          notes: [...otherGroup, ...nextTargetGroup],
        };
      });
    },
    [],
  );

  const handleDragEnter = (event: React.DragEvent<HTMLDivElement>) => {
    if (!hasDraggedFiles(event)) {
      return;
    }
    event.preventDefault();
    dragDepthRef.current += 1;
    if (
      !isDraggingImage &&
      !isSettingsOpen &&
      lightboxImage === null &&
      printCapture === null
    ) {
      setIsDraggingImage(true);
    }
  };

  const handleDragOver = (event: React.DragEvent<HTMLDivElement>) => {
    if (!hasDraggedFiles(event)) {
      return;
    }
    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'copy';
    }
  };

  const handleDragLeave = (event: React.DragEvent<HTMLDivElement>) => {
    if (!hasDraggedFiles(event)) {
      return;
    }
    event.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDraggingImage(false);
    }
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    if (!hasDraggedFiles(event)) {
      return;
    }
    event.preventDefault();
    dragDepthRef.current = 0;
    setIsDraggingImage(false);

    if (isSettingsOpen || lightboxImage !== null || printCapture !== null) {
      return;
    }

    const droppedFiles = Array.from(event.dataTransfer?.files ?? []);
    if (droppedFiles.length > 0) {
      void attachImageFiles(droppedFiles);
    }
  };

  const startVoiceFromGesture = useCallback(() => {
    if (hasPendingVoiceDraft && !isVoiceSessionActive) {
      showNotice(
        'Salve ou descarte o rascunho de voz pendente antes de gravar novamente.',
      );
      return false;
    }
    setIsEditingVoiceDraft(false);
    const started = speech.start();
    if (started) {
      playFeedbackSound('start', store.settings.soundFeedback);
    }
    return started;
  }, [
    hasPendingVoiceDraft,
    isVoiceSessionActive,
    showNotice,
    speech,
    store.settings.soundFeedback,
  ]);

  const handleMicPointerDown = (
    event: React.PointerEvent<HTMLButtonElement>,
  ) => {
    if (event.pointerType === 'mouse' && event.button !== 0) {
      return;
    }
    if (isVoiceSessionActive) {
      return;
    }

    handledByPointerRef.current = true;
    const started = startVoiceFromGesture();
    if (!started) {
      pressStartRef.current = null;
      window.setTimeout(() => {
        handledByPointerRef.current = false;
      }, 0);
      return;
    }

    pressStartRef.current = Date.now();
    cleanupPointerListenersRef.current?.();

    const finishGesture = (shouldSaveOnLongPress: boolean) => {
      cleanupPointerListenersRef.current?.();
      cleanupPointerListenersRef.current = null;
      window.setTimeout(() => {
        handledByPointerRef.current = false;
      }, 0);

      const pressedAt = pressStartRef.current;
      pressStartRef.current = null;

      if (
        shouldSaveOnLongPress &&
        pressedAt !== null &&
        Date.now() - pressedAt >= LONG_PRESS_THRESHOLD_MS
      ) {
        handleSaveVoiceNoteRef.current();
      }
    };

    const handleGlobalPointerUp = () => finishGesture(true);
    const handleGlobalPointerCancel = () => finishGesture(false);

    window.addEventListener('pointerup', handleGlobalPointerUp);
    window.addEventListener('pointercancel', handleGlobalPointerCancel);

    cleanupPointerListenersRef.current = () => {
      window.removeEventListener('pointerup', handleGlobalPointerUp);
      window.removeEventListener('pointercancel', handleGlobalPointerCancel);
    };
  };

  const handleMicClick = () => {
    // Evita disparo duplicado após pointerdown
    if (handledByPointerRef.current) {
      handledByPointerRef.current = false;
      return;
    }
    if (isVoiceSessionActive) {
      handleSaveVoiceNote();
      return;
    }
    startVoiceFromGesture();
  };

  const handleSaveTextNote = useCallback(
    (text: string) => {
      const trimmed = text.trim();
      if (!trimmed && draftImages.length === 0) {
        showNotice('Escreva algo ou adicione uma foto antes de salvar.');
        return;
      }

      const now = Date.now();
      const newNote: Note = {
        id: createNoteId(),
        text: trimmed,
        createdAt: now,
        updatedAt: now,
        pinned: false,
        durationSec: null,
        ...(draftImages.length > 0 ? { images: draftImages } : {}),
        ...(currentCreateFolderId ? { folderId: currentCreateFolderId } : {}),
      };

      setStore((prev) => ({
        ...prev,
        notes: [newNote, ...prev.notes],
      }));
      setDraftText('');
      setDraftImages([]);
      playFeedbackSound('save', store.settings.soundFeedback);
      showNotice('Nota salva localmente.');
    },
    [currentCreateFolderId, draftImages, showNotice, store.settings.soundFeedback],
  );

  const handleComposerKeyDown = (
    event: React.KeyboardEvent<HTMLTextAreaElement>,
  ) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      if (draftText.trim() || draftImages.length > 0) {
        handleSaveTextNote(draftText);
      }
    }
  };

  // Atalhos de teclado para desktop (Alt+R, Esc, Ctrl/Cmd+Enter)
  useEffect(() => {
    const isEditableElement = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) {
        return false;
      }
      const tag = target.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable;
    };

    const handleGlobalKeyDown = (event: KeyboardEvent) => {
      // Quando menu de contexto está aberto, Esc fecha o menu primeiro
      if (contextMenu && event.key === 'Escape') {
        event.preventDefault();
        setContextMenu(null);
        return;
      }

      // Quando Configurações, visualizador de foto ou recorte de print estão abertos, eles gerenciam Esc
      if (isSettingsOpen || lightboxImage !== null || printCapture !== null) {
        return;
      }

      // Alt + R: iniciar ou pausar/retomar gravação
      if (
        event.altKey &&
        !event.ctrlKey &&
        !event.metaKey &&
        event.key.toLowerCase() === 'r'
      ) {
        event.preventDefault();
        if (isVoiceSessionActive) {
          handleTogglePause();
        } else {
          startVoiceFromGesture();
        }
        return;
      }

      // Ctrl + Enter / Cmd + Enter: salvar nota atual imediatamente
      if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
        if (isVoiceSessionActive || hasPendingVoiceDraft || isEditingVoiceDraft) {
          event.preventDefault();
          handleSaveVoiceNote();
          return;
        }
        if (draftText.trim() || draftImages.length > 0) {
          event.preventDefault();
          handleSaveTextNote(draftText);
        }
        return;
      }

      // Esc: sair do modo print, edição de rascunho ou cancelar gravação/limpar rascunho
      if (event.key === 'Escape') {
        if (isPrintBarOpen) {
          event.preventDefault();
          setIsPrintBarOpen(false);
          return;
        }
        if (isEditingVoiceDraft) {
          event.preventDefault();
          handleFinishEditVoiceDraft();
          return;
        }
        if (isVoiceSessionActive || hasPendingVoiceDraft) {
          event.preventDefault();
          handleDiscardVoiceNote();
          return;
        }
        if (draftText || draftImages.length > 0) {
          event.preventDefault();
          setDraftText('');
          setDraftImages([]);
        }
        return;
      }

      // Guard preparado para ignorar atalhos futuros de letra simples em campos de texto
      if (isEditableElement(event.target)) {
        return;
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [
    contextMenu,
    draftImages.length,
    draftText,
    handleDiscardVoiceNote,
    handleFinishEditVoiceDraft,
    handleSaveTextNote,
    handleSaveVoiceNote,
    handleTogglePause,
    hasPendingVoiceDraft,
    isEditingVoiceDraft,
    isPrintBarOpen,
    isSettingsOpen,
    isVoiceSessionActive,
    lightboxImage,
    printCapture,
    startVoiceFromGesture,
  ]);

  const handleChangeLanguage = (language: SpeechLanguage) => {
    setStore((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        language,
      },
    }));
  };

  const handleToggleSoundFeedback = () => {
    setStore((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        soundFeedback: !prev.settings.soundFeedback,
      },
    }));
  };

  const handleChangeAppearance = useCallback(
    (patch: Partial<AppearanceSettings>) => {
      setStore((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          appearance: {
            ...prev.settings.appearance,
            ...patch,
          },
        },
      }));
    },
    [],
  );

  const handleResetAppearance = useCallback(() => {
    setStore((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        appearance: { ...DEFAULT_APPEARANCE },
      },
    }));
  }, []);

  return (
    <div
      ref={appRootRef}
      style={getAppearanceCssVars(store.settings.appearance)}
      className="relative flex h-dvh w-full flex-col overflow-hidden bg-[var(--vn-bg)] text-[var(--vn-text)] transition-colors duration-150"
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      onContextMenu={handleRootContextMenu}
    >
      <input
        ref={imageFileInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={handleImageFileChange}
        className="hidden"
        aria-hidden="true"
        tabIndex={-1}
      />

      {contextMenu && (
        <div
          role="menu"
          aria-label="Ações rápidas de foto"
          onClick={(event) => event.stopPropagation()}
          style={{ left: `${contextMenu.x}px`, top: `${contextMenu.y}px` }}
          className="fixed z-50 w-52 overflow-hidden rounded-xl border border-[var(--vn-border)] bg-[var(--vn-card)] p-1.5 shadow-2xl shadow-black/60"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => void handlePasteFromButton()}
            className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-[var(--vn-text)] transition-colors duration-150 hover:bg-[var(--vn-accent-soft)] hover:text-[var(--vn-accent)]"
          >
            <span className="inline-flex items-center gap-2">
              <ClipboardIcon className="h-3.5 w-3.5" />
              Colar
            </span>
            <span className="text-[11px] text-[var(--vn-muted)]">Ctrl+V</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => void handleStartScreenshot()}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-[var(--vn-muted)] transition-colors duration-150 hover:bg-[var(--vn-surface-alt)] hover:text-[var(--vn-text)]"
          >
            <ScreenshotIcon className="h-3.5 w-3.5" />
            Tirar print da tela
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setContextMenu(null);
              openImagePicker(false);
            }}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-[var(--vn-muted)] transition-colors duration-150 hover:bg-[var(--vn-surface-alt)] hover:text-[var(--vn-text)]"
          >
            <ImageIcon className="h-3.5 w-3.5" />
            Adicionar foto...
          </button>
        </div>
      )}

      {isDraggingImage && (
        <div
          aria-live="polite"
          className="pointer-events-none absolute inset-3 z-40 flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[var(--vn-accent)] bg-[var(--vn-bg)]/90 backdrop-blur-xs"
        >
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[var(--vn-accent-soft)] text-[var(--vn-accent)]">
            <ImageIcon className="h-8 w-8" />
          </div>
          <p className="mt-4 text-base font-semibold text-[var(--vn-text)]">
            Solte a foto para salvar como nota
          </p>
          <p className="mt-1 text-xs text-[var(--vn-muted)]">
            A imagem será compactada automaticamente para salvar localmente
          </p>
        </div>
      )}
        <h1 className="sr-only">VozNota</h1>

        {/* Barra de busca, configurações, filtros e faixa de #tags */}
        <section
          aria-label="Busca e filtros de notas"
          className="shrink-0 space-y-3 border-b border-[var(--vn-border-subtle)] px-4 py-3.5 sm:px-6 lg:px-8"
        >
          <div className="flex items-center gap-2">
            <div className="relative min-w-0 flex-1">
              <SearchIcon className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--vn-muted)]" />
              <input
                type="search"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="Buscar notas..."
                aria-label="Buscar notas"
                className="h-11 w-full rounded-xl border border-[var(--vn-border)] bg-[var(--vn-card)] pr-10 pl-10 text-sm text-[var(--vn-text)] placeholder:text-[var(--vn-muted)] placeholder:opacity-70 transition-colors duration-150 focus:border-[var(--vn-accent)] focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Limpar busca"
                  className="absolute top-1/2 right-1.5 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-[var(--vn-muted)] transition-colors duration-150 hover:bg-[var(--vn-surface-alt)] hover:text-[var(--vn-text)]"
                >
                  <CloseIcon className="h-4 w-4" />
                </button>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <PWAInstallButton />
              <button
                type="button"
                onClick={() => setIsSettingsOpen(true)}
                aria-label="Abrir configurações"
                title="Configurações"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--vn-border)] bg-[var(--vn-card)] text-[var(--vn-muted)] transition-colors duration-150 hover:border-[var(--vn-accent)] hover:text-[var(--vn-text)]"
              >
                <SettingsIcon className="h-5 w-5" />
              </button>
            </div>
          </div>

          <FolderBar
            folders={folders}
            activeFolder={activeFolder}
            totalNoteCount={activeNotes.length}
            unassignedCount={unassignedCount}
            folderCounts={folderCounts}
            isDraggingNote={draggedNoteId !== null}
            onSelectFolder={setActiveFolder}
            onCreateFolder={handleCreateFolder}
            onRenameFolder={handleRenameFolder}
            onDeleteFolder={handleDeleteFolder}
            onDropNoteOnFolder={handleMoveNoteToFolder}
          />

          <div
            role="tablist"
            aria-label="Filtrar notas"
            className="flex flex-wrap items-center gap-2"
          >
            {FILTER_OPTIONS.map((option) => {
              const isActive = activeFilter === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setActiveFilter(option.id)}
                  style={
                    isActive
                      ? {
                          borderColor: 'var(--vn-accent)',
                          backgroundColor: 'var(--vn-accent-soft)',
                          color: 'var(--vn-accent)',
                        }
                      : undefined
                  }
                  className={`min-h-[38px] rounded-full border px-4 text-xs font-medium transition-colors duration-150 whitespace-nowrap shrink-0 ${
                    isActive
                      ? ''
                      : 'border-[var(--vn-border)] bg-[var(--vn-card)] text-[var(--vn-muted)] hover:text-[var(--vn-text)]'
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>

          {/* Fileira horizontal rolável de #tags (apenas quando houver tags) + contador discreto */}
          <div className="flex min-h-[24px] items-center justify-between gap-3">
            {availableTags.length > 0 ? (
              <div
                className="vn-no-scrollbar flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto"
                aria-label="Filtrar por tag"
              >
                {availableTags.map((tag) => {
                  const selected = activeTag === tag;
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => handleTagClick(tag)}
                      aria-pressed={selected}
                      style={
                        selected
                          ? {
                              borderColor: 'var(--vn-accent)',
                              backgroundColor: 'var(--vn-accent-soft)',
                              color: 'var(--vn-accent)',
                            }
                          : undefined
                      }
                      className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors duration-150 whitespace-nowrap shrink-0 ${
                        selected
                          ? ''
                          : 'border-[var(--vn-border)] bg-[var(--vn-card)] text-[var(--vn-muted)] hover:text-[var(--vn-text)]'
                      }`}
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="flex-1" />
            )}

            <span className="shrink-0 text-xs text-[var(--vn-muted)] tabular-nums whitespace-nowrap">
              {formatNoteCount(visibleNotes.length)}
            </span>
          </div>
        </section>

        {/* Área principal rolável */}
        <main className="vn-scroll flex-1 overflow-y-auto px-4 py-4 sm:px-6 lg:px-8">
          {activeNotes.length === 0 ? (
            <div className="flex h-full min-h-[240px] flex-col items-center justify-center px-4 text-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-[var(--vn-border)] bg-[var(--vn-card)] text-[var(--vn-accent)]">
                <MicIcon className="h-7 w-7" />
              </div>
              <h2 className="mt-5 text-base font-semibold text-[var(--vn-text)]">
                Sua lista está vazia
              </h2>
              <p className="mt-1.5 max-w-[320px] text-sm leading-relaxed text-[var(--vn-muted)]">
                Escreva no campo abaixo, cole fotos com Ctrl+V ou toque no
                microfone para gravar por voz.
              </p>
            </div>
          ) : visibleNotes.length === 0 ? (
            <div className="flex h-full min-h-[220px] flex-col items-center justify-center px-4 text-center">
              <h2 className="text-base font-semibold text-[var(--vn-text)]">
                {searchQuery.trim()
                  ? `Nenhuma nota encontrada para “${searchQuery.trim()}”`
                  : currentCreateFolderId
                    ? 'Esta pasta ainda está vazia'
                    : 'Nenhuma nota encontrada'}
              </h2>
              <p className="mt-1.5 max-w-[320px] text-sm text-[var(--vn-muted)]">
                {currentCreateFolderId && !searchQuery.trim() && activeFilter === 'all' && !activeTag
                  ? 'Crie uma nova nota abaixo ou arraste notas existentes para esta pasta.'
                  : 'Tente mudar a busca ou remover o filtro selecionado.'}
              </p>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={handleClearFilters}
                  className="mt-4 min-h-[40px] rounded-xl border border-[var(--vn-border)] bg-[var(--vn-card)] px-4 text-xs font-medium text-[var(--vn-text)] transition-colors duration-150 hover:border-[var(--vn-accent)] hover:text-[var(--vn-accent)]"
                >
                  Limpar filtros
                </button>
              )}
            </div>
          ) : (
            <div
              style={{ gap: `${store.settings.appearance.cardGap}px` }}
              className="flex flex-col pb-2"
            >
              {visibleNotes.map((note) => (
                <NoteCard
                  key={note.id}
                  note={note}
                  searchQuery={searchQuery}
                  activeTag={activeTag}
                  folders={folders}
                  appearance={store.settings.appearance}
                  isDragged={draggedNoteId === note.id}
                  dropPosition={
                    dropTarget?.id === note.id ? dropTarget.position : null
                  }
                  onSaveEdit={handleSaveEditNote}
                  onTogglePin={handleTogglePinNote}
                  onDelete={handleDeleteNote}
                  onTagClick={handleTagClick}
                  onPreviewImage={setLightboxImage}
                  onMoveToFolder={handleMoveNoteToFolder}
                  onCopyError={showNotice}
                  onDragStartNote={handleDragStartNote}
                  onDragEndNote={handleDragEndNote}
                  onDragOverNote={handleDragOverNote}
                  onDragLeaveNote={handleDragLeaveNote}
                  onDropOnNote={handleReorderNote}
                />
              ))}
            </div>
          )}
        </main>

        {/* Toast flutuante de exclusão reversível (5 segundos) */}
        <UndoDeleteToast
          visible={pendingDeleteId !== null}
          onUndo={handleUndoDelete}
          bottomOffsetClass={
            drawerMode !== 'hidden' || draftImages.length > 0 || isPrintBarOpen
              ? 'bottom-64'
              : 'bottom-28'
          }
        />

        {/* Aviso flutuante temporário */}
        {notice && pendingDeleteId === null && (
          <div
            data-print-ignore="true"
            role="status"
            aria-live="polite"
            className={`pointer-events-none absolute right-4 left-4 z-30 flex justify-center sm:right-6 sm:left-6 ${
              drawerMode !== 'hidden' || draftImages.length > 0 || isPrintBarOpen
                ? 'bottom-64'
                : 'bottom-28'
            }`}
          >
            <div className="vn-animate-fade-up max-w-md rounded-xl border border-[var(--vn-border)] bg-[var(--vn-card)] px-4 py-2.5 text-center text-xs font-medium text-[var(--vn-text)] shadow-xl shadow-black/40">
              {notice}
            </div>
          </div>
        )}

        {/* Gaveta de transcrição ao vivo durante gravação/edição de voz */}
        <LiveDraftDrawer
          mode={drawerMode}
          isRecording={speech.isRecording}
          isPaused={speech.isPaused}
          isSupported={speech.isSupported}
          isEditing={isEditingVoiceDraft}
          showInlineActions={!isVoiceSessionActive && hasPendingVoiceDraft}
          finalText={speech.finalText}
          interimText={speech.interimText}
          editDraft={draftText}
          draftImages={draftImages}
          onRequestEdit={handleRequestEditVoiceDraft}
          onChangeEditDraft={handleChangeDraftText}
          onFinishEdit={handleFinishEditVoiceDraft}
          onAddImages={() => openImagePicker(true)}
          onRemoveImage={handleRemoveDraftImage}
          onPreviewImage={setLightboxImage}
          onCancel={handleDiscardVoiceNote}
          onSave={handleSaveVoiceNote}
        />

        {/* Miniaturas das fotos anexadas ao campo de texto fixo */}
        {!showVoiceStrip && draftImages.length > 0 && (
          <div className="vn-animate-fade-up flex shrink-0 flex-wrap gap-2 border-t border-[var(--vn-border-subtle)] bg-[var(--vn-surface-alt)] px-4 pt-2.5 pb-1 sm:px-6 lg:px-8">
            {draftImages.map((image) => (
              <div
                key={image.id}
                className="group relative h-16 w-16 overflow-hidden rounded-lg border border-[var(--vn-border)] bg-[var(--vn-card)]"
              >
                <button
                  type="button"
                  onClick={() => setLightboxImage(image)}
                  aria-label="Visualizar foto anexada"
                  className="h-full w-full cursor-pointer"
                >
                  <img
                    src={image.dataUrl}
                    alt={image.name || 'Foto anexada ao rascunho'}
                    className="h-full w-full object-cover transition-transform duration-150 group-hover:scale-105"
                  />
                </button>
                <button
                  type="button"
                  onClick={() => handleRemoveDraftImage(image.id)}
                  aria-label="Remover foto do rascunho"
                  title="Remover foto"
                  className="absolute top-1 right-1 flex h-5 w-5 items-center justify-center rounded-full bg-black/75 text-white transition-colors duration-150 hover:bg-[#E05252]"
                >
                  <CloseIcon className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Barra inline do Modo Print dentro do aplicativo (sem popup/alerta) */}
        <InlinePrintBar
          isOpen={!isVoiceSessionActive && isPrintBarOpen}
          isBusy={isCapturingScreen}
          onClose={() => setIsPrintBarOpen(false)}
          onCaptureApp={() => void handleCaptureAppScreen()}
          onFrameReady={(frame) => {
            setIsPrintBarOpen(false);
            setPrintCapture(frame);
          }}
          onError={showNotice}
        />

        {/* Barra inferior fixa: transforma no painel WhatsApp durante a gravação */}
        {isVoiceSessionActive ? (
          <RecordingBar
            elapsedSec={elapsedSec}
            isPaused={speech.isPaused}
            levels={audioVisualizer.levels}
            onCancel={handleDiscardVoiceNote}
            onTogglePause={handleTogglePause}
            onSave={handleSaveVoiceNote}
          />
        ) : (
          <footer
            data-print-ignore="true"
            className="relative z-10 flex shrink-0 items-end gap-2.5 border-t border-[var(--vn-border-subtle)] bg-[var(--vn-bg)] px-3 py-2.5 transition-colors duration-150 sm:px-6 lg:px-8"
          >
            <div className="flex min-w-0 flex-1 items-end gap-1 rounded-2xl border border-[var(--vn-border)] bg-[var(--vn-card)] px-2 py-1.5 transition-colors duration-150 focus-within:border-[var(--vn-accent)]">
              <button
                type="button"
                onClick={() => openImagePicker(draftText.trim().length > 0 || draftImages.length > 0)}
                aria-label="Adicionar foto do dispositivo"
                title="Adicionar foto"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[var(--vn-muted)] transition-colors duration-150 hover:bg-[var(--vn-surface-alt)] hover:text-[var(--vn-accent)]"
              >
                <ImageIcon className="h-5 w-5" />
              </button>

              <button
                type="button"
                onClick={() => void handlePasteFromButton()}
                aria-label="Colar texto ou foto da área de transferência"
                title="Colar texto ou foto (Ctrl+V)"
                className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[var(--vn-muted)] transition-colors duration-150 hover:bg-[var(--vn-surface-alt)] hover:text-[var(--vn-accent)] sm:flex"
              >
                <ClipboardIcon className="h-[18px] w-[18px]" />
              </button>

              <button
                type="button"
                onClick={() => void handleStartScreenshot()}
                disabled={isCapturingScreen}
                aria-pressed={isPrintBarOpen}
                aria-label="Capturar print da tela"
                title="Tirar print da tela e recortar"
                style={
                  isPrintBarOpen
                    ? {
                        backgroundColor: 'var(--vn-accent-soft)',
                        color: 'var(--vn-accent)',
                      }
                    : undefined
                }
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-colors duration-150 disabled:opacity-50 ${
                  isPrintBarOpen
                    ? ''
                    : 'text-[var(--vn-muted)] hover:bg-[var(--vn-surface-alt)] hover:text-[var(--vn-accent)]'
                }`}
              >
                <ScreenshotIcon className="h-[18px] w-[18px]" />
              </button>

              <label htmlFor="voznota-composer-input" className="sr-only">
                Escrever nova nota ou colar foto
              </label>
              <textarea
                ref={composerInputRef}
                id="voznota-composer-input"
                rows={1}
                value={draftText}
                onChange={(event) => setDraftText(event.target.value)}
                onKeyDown={handleComposerKeyDown}
                onPaste={handleComposerPaste}
                placeholder="Escreva uma nota ou cole uma foto (Ctrl+V)..."
                className="vn-scroll max-h-32 min-h-[36px] flex-1 resize-none bg-transparent px-1.5 py-1.5 text-[15px] leading-snug text-[var(--vn-text)] placeholder:text-[var(--vn-muted)] placeholder:opacity-70 focus:outline-none"
              />
            </div>

            {draftText.trim().length > 0 || draftImages.length > 0 ? (
              <button
                type="button"
                onClick={() => handleSaveTextNote(draftText)}
                aria-label="Salvar nota"
                title="Salvar nota (Enter)"
                style={{
                  backgroundColor: 'var(--vn-accent)',
                  color: 'var(--vn-accent-ink)',
                }}
                className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-full shadow-lg transition-all duration-150 hover:opacity-90 active:scale-95"
              >
                <CheckIcon className="h-6 w-6 stroke-[2.25]" />
              </button>
            ) : (
              <button
                type="button"
                onPointerDown={handleMicPointerDown}
                onClick={handleMicClick}
                aria-label="Iniciar nota por voz (toque para gravar ou segure)"
                title={
                  !speech.isSupported
                    ? 'Reconhecimento de voz requer Chrome, Brave ou Edge'
                    : 'Toque para gravar ou segure e solte para salvar'
                }
                style={{
                  backgroundColor: 'var(--vn-accent)',
                  color: 'var(--vn-accent-ink)',
                }}
                className="relative flex h-12 w-12 shrink-0 touch-none select-none items-center justify-center rounded-full shadow-lg transition-all duration-150 hover:opacity-90 active:scale-95"
              >
                <MicIcon className="h-5 w-5 stroke-[2]" />
              </button>
            )}
          </footer>
        )}

        {/* Dicas discretas de atalho apenas no desktop */}
        <div
          aria-hidden="true"
          className="hidden shrink-0 items-center justify-center bg-[var(--vn-surface-alt)] px-4 py-1.5 text-[11px] text-[var(--vn-muted)] sm:flex"
        >
          <span>Enter salvar</span>
          <span className="mx-2 opacity-40">•</span>
          <span>Shift+Enter nova linha</span>
          <span className="mx-2 opacity-40">•</span>
          <span>Ctrl+V colar</span>
          <span className="mx-2 opacity-40">•</span>
          <span>Alt+R gravar</span>
        </div>

      {/* Modal de Configurações sobreposto */}
      <SettingsModal
        isOpen={isSettingsOpen}
        settings={store.settings}
        notes={activeNotes}
        folders={folders}
        storageSizeLabel={storageSizeLabel}
        onClose={() => setIsSettingsOpen(false)}
        onChangeLanguage={handleChangeLanguage}
        onToggleSoundFeedback={handleToggleSoundFeedback}
        onChangeAppearance={handleChangeAppearance}
        onResetAppearance={handleResetAppearance}
        onImportNotes={handleImportNotes}
        onDeleteAllNotes={handleDeleteAllNotes}
      />

      {/* Visualizador de foto em tela cheia */}
      <ImageLightbox
        image={lightboxImage}
        onClose={() => setLightboxImage(null)}
      />

      {/* Recorte e legenda do print capturado */}
      <ScreenshotCropperModal
        frame={printCapture}
        onClose={() => setPrintCapture(null)}
        onSave={handleSaveScreenshot}
        onError={showNotice}
      />
    </div>
  );
}
