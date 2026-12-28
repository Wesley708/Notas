import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ClipboardIcon,
  ImageIcon,
  MicIcon,
} from './components/Icons';
import { ActiveTabId, ChromeTabBar } from './components/ChromeTabBar';
import { HelpDrawer } from './components/HelpDrawer';
import { ImageLightbox } from './components/ImageLightbox';
import { NoteCard } from './components/NoteCard';
import { QuickCaptureDock } from './components/QuickCaptureDock';
import { SelectionActionBar } from './components/SelectionActionBar';
import { SettingsModal } from './components/SettingsModal';
import { SpeechPlayerBar } from './components/SpeechPlayerBar';
import { UndoDeleteToast } from './components/UndoDeleteToast';
import { useAudioVisualizer } from './hooks/useAudioVisualizer';
import { useSpeechRecognition } from './hooks/useSpeechRecognition';
import { useSpeechSynthesis } from './hooks/useSpeechSynthesis';
import {
  AppearanceSettings,
  DEFAULT_APPEARANCE,
  Note,
  NoteFolder,
  NoteImage,
  SpeechLanguage,
  TabIconId,
  TtsEngine,
  VozNotaStorage,
} from './types/note';
import { getAppearanceCssVars } from './utils/appearance';
import { getPiperVoiceForLanguage } from './utils/piperTts';
import {
  dataUrlOrRemoteToBlob,
  extractClipboardImages,
  processImageFile,
  readClipboardContent,
} from './utils/images';
import {
  formatChecklistForSpeech,
  hasChecklist,
  parseChecklistLine,
} from './utils/checklist';
import { playFeedbackSound } from './utils/sounds';
import {
  findTabMatchByVoiceName,
  VoiceEndCommand,
} from './utils/speechFormat';
import {
  createNoteId,
  extractTags,
  formatNoteCount,
  getStorageSizeLabel,
  loadStorage,
  normalizeText,
  saveStorage,
  sortNotes,
} from './utils/storage';

const LONG_PRESS_THRESHOLD_MS = 320;
const SETTINGS_VOICE_TEST_ID = '__settings_voice_test__';
const READER_SPEED_STEPS = [0.85, 1, 1.25, 1.5, 1.75];

export default function App() {
  const [store, setStore] = useState<VozNotaStorage>(() => loadStorage());
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTabId, setActiveTabId] = useState<ActiveTabId>('principal');
  const [activeTag, setActiveTag] = useState<string | null>(null);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isHelpOpen, setIsHelpOpen] = useState(false);
  const [isEditingVoiceDraft, setIsEditingVoiceDraft] = useState(false);
  const [dictatingNoteId, setDictatingNoteId] = useState<string | null>(null);
  const dictationBaseTextRef = useRef('');
  const [draftText, setDraftText] = useState('');
  const [draftImages, setDraftImages] = useState<NoteImage[]>([]);
  const [lightboxImage, setLightboxImage] = useState<NoteImage | null>(null);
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
  const searchInputRef = useRef<HTMLInputElement>(null);
  const mainScrollRef = useRef<HTMLElement>(null);
  const prevScrollMetaRef = useRef<{
    tabId: ActiveTabId;
    count: number;
    mounted: boolean;
  }>({ tabId: 'principal', count: 0, mounted: false });
  const forceDraftPickerRef = useRef(false);
  const dragDepthRef = useRef(0);
  const draggedNoteIdRef = useRef<string | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [pendingDeleteReason, setPendingDeleteReason] = useState<
    'delete' | 'cut'
  >('delete');
  const pendingDeleteTimerRef = useRef<number | null>(null);
  const pendingDeleteIdRef = useRef<string | null>(null);
  const [deletedTab, setDeletedTab] = useState<{
    name: string;
    previousActiveTabId: ActiveTabId;
    kind: 'principal' | 'folder';
    folder?: NoteFolder;
    folderIndex?: number;
    movedNoteIds: string[];
    previousPrincipalName?: string;
    previousPrincipalColor?: string;
    previousPrincipalIcon?: TabIconId;
    previousPrincipalIndex?: number;
    promotedFolder?: NoteFolder;
    promotedNoteIds?: string[];
  } | null>(null);
  const deletedTabTimerRef = useRef<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const noticeTimerRef = useRef<number | null>(null);
  const [selectedNoteIds, setSelectedNoteIds] = useState<string[]>([]);
  const voiceCommandRestartTimerRef = useRef<number | null>(null);
  const voiceCommandHandlerRef = useRef<
    (command: VoiceEndCommand, text: string, durationSec: number) => void
  >(() => undefined);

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

  // Limpa timer pendente de toast e reinício de voz ao desmontar
  useEffect(() => {
    return () => {
      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current);
      }
      if (deletedTabTimerRef.current !== null) {
        window.clearTimeout(deletedTabTimerRef.current);
      }
      if (voiceCommandRestartTimerRef.current !== null) {
        window.clearTimeout(voiceCommandRestartTimerRef.current);
      }
    };
  }, []);

  const [isPageVisible, setIsPageVisible] = useState<boolean>(() =>
    typeof document === 'undefined'
      ? true
      : document.visibilityState === 'visible',
  );
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine,
  );
  const wakeTriggeredHandlerRef = useRef<() => void>(() => undefined);
  const standbyDeleteHandlerRef = useRef<() => void>(() => undefined);
  const switchTabCommandHandlerRef = useRef<
    (
      targetName: string,
      textBeforeCommand: string,
      durationSec: number,
      fromStandby: boolean,
    ) => void
  >(() => undefined);

  useEffect(() => {
    const handleVisibility = () => {
      setIsPageVisible(document.visibilityState === 'visible');
    };
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const handleVoiceCommandProxy = useCallback(
    (command: VoiceEndCommand, text: string, durationSec: number) => {
      voiceCommandHandlerRef.current(command, text, durationSec);
    },
    [],
  );

  const handleWakeWordTriggeredProxy = useCallback(() => {
    wakeTriggeredHandlerRef.current();
  }, []);

  const handleStandbyDeleteProxy = useCallback(() => {
    standbyDeleteHandlerRef.current();
  }, []);

  const handleSwitchTabCommandProxy = useCallback(
    (
      targetName: string,
      textBeforeCommand: string,
      durationSec: number,
      fromStandby: boolean,
    ) => {
      switchTabCommandHandlerRef.current(
        targetName,
        textBeforeCommand,
        durationSec,
        fromStandby,
      );
    },
    [],
  );

  const speech = useSpeechRecognition({
    language: store.settings.language,
    wakeWordPhrase: store.settings.wakeWordPhrase,
    onNotice: showNotice,
    onVoiceCommand: handleVoiceCommandProxy,
    onWakeWordTriggered: handleWakeWordTriggeredProxy,
    onStandbyDeleteCommand: handleStandbyDeleteProxy,
    onSwitchTabCommand: handleSwitchTabCommandProxy,
  });

  const speechSynth = useSpeechSynthesis({
    language: store.settings.language,
    rate: store.settings.speechRate,
    engine: store.settings.ttsEngine,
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

  const storeRef = useRef<VozNotaStorage>(store);
  storeRef.current = store;
  const activeTabIdRef = useRef<ActiveTabId>(activeTabId);
  activeTabIdRef.current = activeTabId;
  const folders = useMemo(() => store.folders ?? [], [store.folders]);
  const foldersRef = useRef<NoteFolder[]>(folders);
  foldersRef.current = folders;

  const currentCreateFolderId = useMemo(() => {
    if (activeTabId === 'principal') {
      return undefined;
    }
    return folders.some((folder) => folder.id === activeTabId)
      ? activeTabId
      : undefined;
  }, [activeTabId, folders]);

  useEffect(() => {
    if (
      activeTabId !== 'principal' &&
      !folders.some((folder) => folder.id === activeTabId)
    ) {
      setActiveTabId('principal');
    }
  }, [activeTabId, folders]);

  // Limpa seleção ao trocar de guia
  useEffect(() => {
    setSelectedNoteIds([]);
  }, [activeTabId]);

  const tabCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    const validIds = new Set(folders.map((f) => f.id));

    for (const note of activeNotes) {
      if (note.folderId && validIds.has(note.folderId)) {
        counts[note.folderId] = (counts[note.folderId] ?? 0) + 1;
      }
    }
    return counts;
  }, [activeNotes, folders]);

  const principalCount = useMemo(
    () => activeNotes.filter((note) => !note.folderId).length,
    [activeNotes],
  );

  const activeFolderName = useMemo(() => {
    if (activeTabId === 'principal') {
      return store.settings.appearance.principalTabName;
    }
    return (
      folders.find((folder) => folder.id === activeTabId)?.name ??
      store.settings.appearance.principalTabName
    );
  }, [activeTabId, folders, store.settings.appearance.principalTabName]);

  const folderScopedNotes = useMemo(() => {
    if (activeTabId === 'principal') {
      return activeNotes.filter((note) => !note.folderId);
    }
    return activeNotes.filter((note) => note.folderId === activeTabId);
  }, [activeTabId, activeNotes]);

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
    const normalizedQuery = normalizeText(searchQuery.trim());

    const filtered = folderScopedNotes.filter((note) => {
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
  }, [folderScopedNotes, searchQuery, activeTag]);

  // Numeração estável por guia (preservada mesmo durante busca ou filtro por tag)
  const noteNumberMap = useMemo(() => {
    const ordered = sortNotes(folderScopedNotes);
    const map = new Map<string, number>();
    ordered.forEach((note, idx) => {
      map.set(note.id, idx + 1);
    });
    return map;
  }, [folderScopedNotes]);

  // Mantém a rolagem no fim da lista (nota mais nova embaixo) ao abrir,
  // trocar de guia ou adicionar uma nova nota.
  useEffect(() => {
    const el = mainScrollRef.current;
    const prev = prevScrollMetaRef.current;
    const tabChanged = prev.tabId !== activeTabId;
    const addedNote = prev.mounted && !tabChanged && visibleNotes.length > prev.count;

    if (el && (!prev.mounted || tabChanged || addedNote)) {
      const behavior: ScrollBehavior = addedNote ? 'smooth' : 'auto';
      window.requestAnimationFrame(() => {
        if (mainScrollRef.current) {
          mainScrollRef.current.scrollTo({
            top: mainScrollRef.current.scrollHeight,
            behavior,
          });
        }
      });
    }

    prevScrollMetaRef.current = {
      tabId: activeTabId,
      count: visibleNotes.length,
      mounted: true,
    };
  }, [activeTabId, visibleNotes.length]);

  const storageSizeLabel = useMemo(() => getStorageSizeLabel(store), [store]);

  const selectedNoteIdSet = useMemo(
    () => new Set(selectedNoteIds),
    [selectedNoteIds],
  );
  const isSelectionMode = selectedNoteIds.length > 0;

  const selectedVisibleNotes = useMemo(
    () => visibleNotes.filter((note) => selectedNoteIdSet.has(note.id)),
    [selectedNoteIdSet, visibleNotes],
  );

  const handleToggleSelectNote = useCallback((id: string) => {
    setSelectedNoteIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }, []);

  const handleSelectAllVisible = useCallback(() => {
    setSelectedNoteIds(visibleNotes.map((note) => note.id));
  }, [visibleNotes]);

  const handleClearSelection = useCallback(() => {
    setSelectedNoteIds([]);
  }, []);

  const copyCombinedText = useCallback(async (text: string): Promise<boolean> => {
    if (
      typeof navigator !== 'undefined' &&
      navigator.clipboard &&
      typeof navigator.clipboard.writeText === 'function'
    ) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch {
        // Fallback abaixo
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
  }, []);

  const handleCopySelectedNotes = useCallback(async () => {
    const pieces = selectedVisibleNotes
      .map((note) => note.text.trim())
      .filter(Boolean);
    if (pieces.length === 0) {
      showNotice('As notas selecionadas contêm apenas fotos.');
      return;
    }
    const combined =
      pieces.length === 1
        ? pieces[0]
        : pieces
            .map((piece, idx) => {
              const prefix = `${idx + 1}. `;
              const lines = piece.split('\n');
              if (lines.length === 1) {
                return `${prefix}${piece}`;
              }
              const indent = ' '.repeat(prefix.length);
              return `${prefix}${lines[0]}\n${lines
                .slice(1)
                .map((line) => (line ? `${indent}${line}` : ''))
                .join('\n')}`;
            })
            .join('\n\n');
    const ok = await copyCombinedText(combined);
    if (!ok) {
      showNotice('Não foi possível copiar as notas automaticamente.');
      return;
    }
    setSelectedNoteIds([]);
    showNotice(
      pieces.length === 1
        ? 'Nota copiada!'
        : `${pieces.length} notas copiadas como lista!`,
    );
  }, [copyCombinedText, selectedVisibleNotes, showNotice]);

  const handleMergeSelectedNotes = useCallback(() => {
    if (selectedVisibleNotes.length < 2) {
      return;
    }
    const [target, ...rest] = selectedVisibleNotes;
    const removeIds = new Set(rest.map((note) => note.id));
    const mergedText = selectedVisibleNotes
      .map((note) => note.text.trim())
      .filter(Boolean)
      .join('\n\n');
    const mergedImages = selectedVisibleNotes.flatMap(
      (note) => note.images ?? [],
    );
    const anyPinned = selectedVisibleNotes.some((note) => note.pinned);
    const totalDuration = selectedVisibleNotes.reduce(
      (sum, note) => sum + (note.durationSec ?? 0),
      0,
    );

    setStore((prev) => ({
      ...prev,
      notes: prev.notes
        .filter((note) => !removeIds.has(note.id))
        .map((note) => {
          if (note.id !== target.id) {
            return note;
          }
          const updated: Note = {
            ...note,
            text: mergedText,
            pinned: anyPinned,
            durationSec: totalDuration > 0 ? totalDuration : null,
            updatedAt: Date.now(),
          };
          if (mergedImages.length > 0) {
            updated.images = mergedImages;
          } else {
            delete updated.images;
          }
          return updated;
        }),
    }));
    const count = selectedVisibleNotes.length;
    setSelectedNoteIds([]);
    playFeedbackSound('save', store.settings.soundFeedback);
    showNotice(`${count} notas juntadas em uma.`);
  }, [selectedVisibleNotes, showNotice, store.settings.soundFeedback]);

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

  const joinDictatedText = (base: string, spoken: string) => {
    const a = base.trim();
    const b = spoken.trim();
    if (!a) return b;
    if (!b) return a;
    return `${a} ${b}`;
  };

  // Mantém o texto falado salvo em tempo real dentro da nota em ditado
  useEffect(() => {
    if (!dictatingNoteId) {
      return;
    }
    const merged = joinDictatedText(
      dictationBaseTextRef.current,
      speech.finalText,
    );
    setStore((prev) => ({
      ...prev,
      notes: prev.notes.map((note) =>
        note.id === dictatingNoteId && note.text !== merged
          ? { ...note, text: merged, updatedAt: Date.now() }
          : note,
      ),
    }));
  }, [dictatingNoteId, speech.finalText]);

  // Se o navegador encerrar ou pausar a escuta sozinho, finaliza o estado de ditado da nota
  useEffect(() => {
    if (!dictatingNoteId || speech.isRecording) {
      return;
    }
    const targetId = dictatingNoteId;
    const baseText = dictationBaseTextRef.current;
    const finalText = speech.finalText;
    const wasPaused = speech.isPaused;
    setDictatingNoteId(null);
    dictationBaseTextRef.current = '';
    if (finalText.trim()) {
      const merged = joinDictatedText(baseText, finalText);
      setStore((prev) => ({
        ...prev,
        notes: prev.notes.map((note) =>
          note.id === targetId && note.text !== merged
            ? { ...note, text: merged, updatedAt: Date.now() }
            : note,
        ),
      }));
    }
    if (wasPaused) {
      speech.cancel();
    }
  }, [dictatingNoteId, speech]);

  const stopNoteDictation = useCallback(() => {
    if (!dictatingNoteId) {
      return;
    }
    const targetId = dictatingNoteId;
    const baseText = dictationBaseTextRef.current;
    const { text } = speech.stop();
    const merged = joinDictatedText(baseText, text);
    setDictatingNoteId(null);
    dictationBaseTextRef.current = '';
    setStore((prev) => ({
      ...prev,
      notes: prev.notes.map((note) =>
        note.id === targetId
          ? { ...note, text: merged, updatedAt: Date.now() }
          : note,
      ),
    }));
    playFeedbackSound('save', store.settings.soundFeedback);
  }, [dictatingNoteId, speech, store.settings.soundFeedback]);

  const handleToggleDictateNote = useCallback(
    (noteId: string, currentText: string) => {
      if (dictatingNoteId === noteId) {
        stopNoteDictation();
        return;
      }

      if (dictatingNoteId) {
        stopNoteDictation();
      } else if (speech.isRecording || speech.isPaused) {
        speech.cancel();
      }

      speechSynth.stopSpeaking();
      dictationBaseTextRef.current = currentText.trim();
      const started = speech.start();
      if (started) {
        setDictatingNoteId(noteId);
        playFeedbackSound('start', store.settings.soundFeedback);
      } else {
        dictationBaseTextRef.current = '';
      }
    },
    [
      dictatingNoteId,
      speech,
      speechSynth,
      stopNoteDictation,
      store.settings.soundFeedback,
    ],
  );

  const queueRemoveNote = useCallback(
    (id: string, reason: 'delete' | 'cut') => {
      setSelectedNoteIds((prev) =>
        prev.includes(id) ? prev.filter((item) => item !== id) : prev,
      );
      if (dictatingNoteId === id) {
        speech.cancel();
        setDictatingNoteId(null);
        dictationBaseTextRef.current = '';
      }
      if (speechSynth.speakingNoteId === id) {
        speechSynth.stopSpeaking();
      }
      // Se já houver outra remoção pendente, confirma a anterior definitivamente primeiro
      if (pendingDeleteTimerRef.current !== null) {
        window.clearTimeout(pendingDeleteTimerRef.current);
        pendingDeleteTimerRef.current = null;
      }
      if (pendingDeleteIdRef.current && pendingDeleteIdRef.current !== id) {
        commitDeleteNote(pendingDeleteIdRef.current);
      }

      pendingDeleteIdRef.current = id;
      setPendingDeleteReason(reason);
      setPendingDeleteId(id);

      pendingDeleteTimerRef.current = window.setTimeout(() => {
        pendingDeleteTimerRef.current = null;
        pendingDeleteIdRef.current = null;
        setPendingDeleteId(null);
        commitDeleteNote(id);
      }, 5000);
    },
    [commitDeleteNote, dictatingNoteId, speech, speechSynth],
  );

  const handleDeleteNote = useCallback(
    (id: string) => queueRemoveNote(id, 'delete'),
    [queueRemoveNote],
  );

  const handleCutNote = useCallback(
    (id: string) => queueRemoveNote(id, 'cut'),
    [queueRemoveNote],
  );

  const handleUndoDelete = useCallback(() => {
    if (pendingDeleteTimerRef.current !== null) {
      window.clearTimeout(pendingDeleteTimerRef.current);
      pendingDeleteTimerRef.current = null;
    }
    pendingDeleteIdRef.current = null;
    setPendingDeleteId(null);
  }, []);

  const handleCreateTab = useCallback((): NoteFolder => {
    const currentFolders = foldersRef.current;
    const usedNames = new Set(
      currentFolders.map((folder) => normalizeText(folder.name)),
    );
    let num = currentFolders.length + 2;
    while (usedNames.has(normalizeText(`Guia ${num}`))) {
      num += 1;
    }
    const newTab: NoteFolder = {
      id: createNoteId(),
      name: `Guia ${num}`,
      createdAt: Date.now(),
    };
    foldersRef.current = [...currentFolders, newTab];
    setStore((prev) => {
      const existing = prev.folders ?? [];
      if (existing.some((folder) => folder.id === newTab.id)) {
        return prev;
      }
      return {
        ...prev,
        folders: [...existing, newTab],
      };
    });
    setActiveTabId(newTab.id);
    setActiveTag(null);
    setSearchQuery('');
    return newTab;
  }, []);

  const handleRenamePrincipalTab = useCallback(
    (rawName: string) => {
      const trimmed = rawName.trim().slice(0, 40);
      if (!trimmed) {
        return;
      }
      setStore((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          appearance: {
            ...prev.settings.appearance,
            principalTabName: trimmed,
          },
        },
      }));
    },
    [],
  );

  const handleRenameTab = useCallback(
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
    },
    [],
  );

  const handleDeleteTab = useCallback((id: string) => {
    const currentStore = storeRef.current;
    const currentFolders = currentStore.folders ?? [];
    const currentActiveTab = activeTabIdRef.current;

    const scheduleRestoreToast = (snapshot: {
      name: string;
      previousActiveTabId: ActiveTabId;
      kind: 'principal' | 'folder';
      folder?: NoteFolder;
      folderIndex?: number;
      movedNoteIds: string[];
      previousPrincipalName?: string;
      previousPrincipalColor?: string;
      previousPrincipalIcon?: TabIconId;
      previousPrincipalIndex?: number;
      promotedFolder?: NoteFolder;
      promotedNoteIds?: string[];
    }) => {
      if (deletedTabTimerRef.current !== null) {
        window.clearTimeout(deletedTabTimerRef.current);
      }
      setNotice(null);
      setDeletedTab(snapshot);
      deletedTabTimerRef.current = window.setTimeout(() => {
        setDeletedTab(null);
        deletedTabTimerRef.current = null;
      }, 8000);
    };

    if (id === 'principal') {
      const nextTab = currentFolders[0];
      if (!nextTab) {
        return;
      }
      const {
        principalTabName: previousPrincipalName,
        principalTabColor: previousPrincipalColor,
        principalTabIcon: previousPrincipalIcon,
        principalTabIndex: previousPrincipalIndex,
      } = currentStore.settings.appearance;
      const promotedNoteIds = currentStore.notes
        .filter((note) => note.folderId === nextTab.id)
        .map((note) => note.id);

      scheduleRestoreToast({
        name: previousPrincipalName,
        previousActiveTabId: currentActiveTab,
        kind: 'principal',
        movedNoteIds: [],
        previousPrincipalName,
        previousPrincipalColor,
        previousPrincipalIcon,
        previousPrincipalIndex,
        promotedFolder: nextTab,
        promotedNoteIds,
      });

      setStore((prev) => {
        const prevFolders = prev.folders ?? [];
        if (prevFolders.length === 0) {
          return prev;
        }
        const [promoted, ...remainingFolders] = prevFolders;
        const nextAppearance = {
          ...prev.settings.appearance,
          principalTabName: promoted.name,
          principalTabIndex: Math.min(
            remainingFolders.length,
            Math.max(0, prev.settings.appearance.principalTabIndex ?? 0),
          ),
        };
        if (promoted.color) {
          nextAppearance.principalTabColor = promoted.color;
        } else {
          delete nextAppearance.principalTabColor;
        }
        if (promoted.icon) {
          nextAppearance.principalTabIcon = promoted.icon;
        } else {
          delete nextAppearance.principalTabIcon;
        }
        return {
          ...prev,
          folders: remainingFolders,
          settings: {
            ...prev.settings,
            appearance: nextAppearance,
          },
          notes: prev.notes.map((note) => {
            if (note.folderId === promoted.id) {
              const next = { ...note };
              delete next.folderId;
              return next;
            }
            return note;
          }),
        };
      });
      setActiveTabId((current) =>
        current === 'principal' || current === nextTab.id ? 'principal' : current,
      );
      return;
    }

    const folderIndex = currentFolders.findIndex((folder) => folder.id === id);
    const removedFolder =
      folderIndex >= 0 ? currentFolders[folderIndex] : undefined;
    if (!removedFolder) {
      return;
    }
    const movedNoteIds = currentStore.notes
      .filter((note) => note.folderId === id)
      .map((note) => note.id);

    scheduleRestoreToast({
      name: removedFolder.name,
      previousActiveTabId: currentActiveTab,
      kind: 'folder',
      folder: removedFolder,
      folderIndex,
      movedNoteIds,
      previousPrincipalIndex: currentStore.settings.appearance.principalTabIndex,
    });

    setStore((prev) => {
      const nextFolders = (prev.folders ?? []).filter((folder) => folder.id !== id);
      const currentPrincipalIdx = prev.settings.appearance.principalTabIndex ?? 0;
      const nextPrincipalIdx =
        currentPrincipalIdx > folderIndex
          ? Math.max(0, currentPrincipalIdx - 1)
          : Math.min(nextFolders.length, currentPrincipalIdx);
      return {
        ...prev,
        folders: nextFolders,
        settings: {
          ...prev.settings,
          appearance: {
            ...prev.settings.appearance,
            principalTabIndex: nextPrincipalIdx,
          },
        },
        notes: prev.notes.map((note) => {
          if (note.folderId !== id) {
            return note;
          }
          const next = { ...note };
          delete next.folderId;
          return next;
        }),
      };
    });
    setActiveTabId((current) => (current === id ? 'principal' : current));
  }, []);

  const handleRestoreTab = useCallback(() => {
    if (!deletedTab) {
      return;
    }
    if (deletedTabTimerRef.current !== null) {
      window.clearTimeout(deletedTabTimerRef.current);
      deletedTabTimerRef.current = null;
    }

    const snapshot = deletedTab;
    setDeletedTab(null);

    if (snapshot.kind === 'principal' && snapshot.promotedFolder) {
      const promotedFolder = snapshot.promotedFolder;
      const promotedNoteIdSet = new Set(snapshot.promotedNoteIds ?? []);
      setStore((prev) => {
        const currentFolders = prev.folders ?? [];
        const hasPromoted = currentFolders.some(
          (folder) => folder.id === promotedFolder.id,
        );
        const nextFolders = hasPromoted
          ? currentFolders
          : [promotedFolder, ...currentFolders];
        const nextAppearance = {
          ...prev.settings.appearance,
          principalTabName:
            snapshot.previousPrincipalName ??
            prev.settings.appearance.principalTabName,
          principalTabIndex: Math.min(
            nextFolders.length,
            Math.max(
              0,
              snapshot.previousPrincipalIndex ??
                prev.settings.appearance.principalTabIndex ??
                0,
            ),
          ),
        };
        if (snapshot.previousPrincipalColor) {
          nextAppearance.principalTabColor = snapshot.previousPrincipalColor;
        } else {
          delete nextAppearance.principalTabColor;
        }
        if (snapshot.previousPrincipalIcon) {
          nextAppearance.principalTabIcon = snapshot.previousPrincipalIcon;
        } else {
          delete nextAppearance.principalTabIcon;
        }
        return {
          ...prev,
          folders: nextFolders,
          settings: {
            ...prev.settings,
            appearance: nextAppearance,
          },
          notes: prev.notes.map((note) =>
            promotedNoteIdSet.has(note.id)
              ? { ...note, folderId: promotedFolder.id }
              : note,
          ),
        };
      });
      setActiveTabId(snapshot.previousActiveTabId);
      showNotice(`Guia "${snapshot.name}" restaurada.`);
      return;
    }

    if (snapshot.kind === 'folder' && snapshot.folder) {
      const folder = snapshot.folder;
      const insertIndex = snapshot.folderIndex ?? 0;
      const movedNoteIdSet = new Set(snapshot.movedNoteIds);
      setStore((prev) => {
        const currentFolders = prev.folders ?? [];
        const nextFolders = currentFolders.some((item) => item.id === folder.id)
          ? currentFolders
          : [
              ...currentFolders.slice(0, Math.min(insertIndex, currentFolders.length)),
              folder,
              ...currentFolders.slice(Math.min(insertIndex, currentFolders.length)),
            ];
        const restoredPrincipalIdx = Math.min(
          nextFolders.length,
          Math.max(
            0,
            snapshot.previousPrincipalIndex ??
              prev.settings.appearance.principalTabIndex ??
              0,
          ),
        );
        return {
          ...prev,
          folders: nextFolders,
          settings: {
            ...prev.settings,
            appearance: {
              ...prev.settings.appearance,
              principalTabIndex: restoredPrincipalIdx,
            },
          },
          notes: prev.notes.map((note) =>
            movedNoteIdSet.has(note.id)
              ? { ...note, folderId: folder.id }
              : note,
          ),
        };
      });
      setActiveTabId(folder.id);
      showNotice(`Guia "${snapshot.name}" restaurada.`);
    }
  }, [deletedTab, showNotice]);

  const handleReorderTabs = useCallback(
    (
      sourceId: ActiveTabId,
      targetId: ActiveTabId,
      position: 'before' | 'after',
    ) => {
      if (sourceId === targetId) {
        return;
      }
      setStore((prev) => {
        const currentFolders = prev.folders ?? [];
        const folderMap = new Map(
          currentFolders.map((folder) => [folder.id, folder]),
        );
        const rawPrincipalIdx = prev.settings.appearance.principalTabIndex ?? 0;
        const principalIdx = Math.min(
          currentFolders.length,
          Math.max(0, rawPrincipalIdx),
        );
        const orderedIds: ActiveTabId[] = currentFolders.map((f) => f.id);
        orderedIds.splice(principalIdx, 0, 'principal');

        if (!orderedIds.includes(sourceId) || !orderedIds.includes(targetId)) {
          return prev;
        }

        const withoutSource = orderedIds.filter((id) => id !== sourceId);
        const targetIndex = withoutSource.indexOf(targetId);
        if (targetIndex === -1) {
          return prev;
        }
        const insertIndex =
          position === 'before' ? targetIndex : targetIndex + 1;
        const nextOrderedIds = [
          ...withoutSource.slice(0, insertIndex),
          sourceId,
          ...withoutSource.slice(insertIndex),
        ];

        const nextPrincipalIndex = nextOrderedIds.indexOf('principal');
        const nextFolders = nextOrderedIds
          .filter((id) => id !== 'principal')
          .map((id) => folderMap.get(id))
          .filter((folder): folder is NoteFolder => Boolean(folder));

        return {
          ...prev,
          folders: nextFolders,
          settings: {
            ...prev.settings,
            appearance: {
              ...prev.settings.appearance,
              principalTabIndex:
                nextPrincipalIndex >= 0 ? nextPrincipalIndex : 0,
            },
          },
        };
      });
    },
    [],
  );

  const handleUpdateTabAppearance = useCallback(
    (
      tabId: ActiveTabId,
      patch: { color?: string | null; icon?: TabIconId | null },
    ) => {
      if (tabId === 'principal') {
        setStore((prev) => {
          const nextAppearance = { ...prev.settings.appearance };
          if (patch.color !== undefined) {
            if (patch.color) {
              nextAppearance.principalTabColor = patch.color;
            } else {
              delete nextAppearance.principalTabColor;
            }
          }
          if (patch.icon !== undefined) {
            if (patch.icon) {
              nextAppearance.principalTabIcon = patch.icon;
            } else {
              delete nextAppearance.principalTabIcon;
            }
          }
          return {
            ...prev,
            settings: {
              ...prev.settings,
              appearance: nextAppearance,
            },
          };
        });
        return;
      }

      setStore((prev) => ({
        ...prev,
        folders: (prev.folders ?? []).map((folder) => {
          if (folder.id !== tabId) {
            return folder;
          }
          const updated: NoteFolder = { ...folder };
          if (patch.color !== undefined) {
            if (patch.color) {
              updated.color = patch.color;
            } else {
              delete updated.color;
            }
          }
          if (patch.icon !== undefined) {
            if (patch.icon) {
              updated.icon = patch.icon;
            } else {
              delete updated.icon;
            }
          }
          return updated;
        }),
      }));
    },
    [],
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
            : 'Nota movida para a guia.',
        );
      } else {
        showNotice(
          `Nota movida para "${store.settings.appearance.principalTabName}".`,
        );
      }
    },
    [folders, showNotice, store.settings.appearance.principalTabName],
  );

  const handleImportNotes = useCallback(
    (
      incomingNotes: Note[],
      incomingFolders?: NoteFolder[],
      incomingSettings?: VozNotaStorage['settings'],
    ): { addedNotes: number; addedFolders: number; restoredSettings: boolean } => {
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

      const restoredSettings = Boolean(incomingSettings);
      if (newNotes.length > 0 || newFolders.length > 0 || restoredSettings) {
        setStore((prev) => ({
          ...prev,
          ...(incomingSettings ? { settings: incomingSettings } : {}),
          ...(newFolders.length > 0
            ? { folders: [...(prev.folders ?? []), ...newFolders] }
            : {}),
          notes: [...newNotes, ...prev.notes],
        }));
      }

      return {
        addedNotes: newNotes.length,
        addedFolders: newFolders.length,
        restoredSettings,
      };
    },
    [store.folders, store.notes],
  );

  const handleDeleteAllNotes = useCallback(() => {
    speechSynth.stopSpeaking();
    if (pendingDeleteTimerRef.current !== null) {
      window.clearTimeout(pendingDeleteTimerRef.current);
      pendingDeleteTimerRef.current = null;
    }
    pendingDeleteIdRef.current = null;
    setPendingDeleteId(null);
    setSelectedNoteIds([]);
    setActiveTag(null);
    setStore((prev) => ({
      ...prev,
      notes: [],
    }));
    playFeedbackSound('cancel', store.settings.soundFeedback);
  }, [speechSynth, store.settings.soundFeedback]);

  const hasActiveFilters = searchQuery.trim().length > 0 || activeTag !== null;

  const handleClearFilters = () => {
    setSearchQuery('');
    setActiveTag(null);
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

  // Trata comando de voz "trocar para guia <nome>" (na escuta ativa ou durante gravação)
  useEffect(() => {
    switchTabCommandHandlerRef.current = (
      targetName: string,
      textBeforeCommand: string,
      durationSec: number,
      fromStandby: boolean,
    ) => {
      const candidateTabs: Array<{ id: ActiveTabId; name: string }> = [
        {
          id: 'principal',
          name: store.settings.appearance.principalTabName,
        },
        ...folders.map((folder) => ({ id: folder.id, name: folder.name })),
      ];

      const matched = findTabMatchByVoiceName(targetName, candidateTabs);
      if (!matched) {
        playFeedbackSound('cancel', store.settings.soundFeedback);
        showNotice(`Não encontrei a guia "${targetName}".`);
        return;
      }

      if (!fromStandby) {
        const trimmed = textBeforeCommand.trim();
        if (dictatingNoteId) {
          const targetId = dictatingNoteId;
          const baseText = dictationBaseTextRef.current;
          const merged = joinDictatedText(baseText, trimmed);
          setDictatingNoteId(null);
          dictationBaseTextRef.current = '';
          if (merged) {
            setStore((prev) => ({
              ...prev,
              notes: prev.notes.map((note) =>
                note.id === targetId
                  ? { ...note, text: merged, updatedAt: Date.now() }
                  : note,
              ),
            }));
          }
        } else if (trimmed || draftImages.length > 0) {
          const now = Date.now();
          const newNote: Note = {
            id: createNoteId(),
            text: trimmed,
            createdAt: now,
            updatedAt: now,
            pinned: false,
            durationSec: trimmed ? durationSec || 1 : null,
            ...(draftImages.length > 0 ? { images: draftImages } : {}),
            ...(currentCreateFolderId ? { folderId: currentCreateFolderId } : {}),
          };
          setStore((prev) => ({
            ...prev,
            notes: [newNote, ...prev.notes],
          }));
          setIsEditingVoiceDraft(false);
          setDraftText('');
          setDraftImages([]);
        }
      }

      setActiveTabId(matched.id);
      setActiveTag(null);
      playFeedbackSound('start', store.settings.soundFeedback);
      showNotice(`Guia trocada para "${matched.name}".`);
    };
  }, [
    currentCreateFolderId,
    dictatingNoteId,
    draftImages,
    folders,
    showNotice,
    store.settings.appearance.principalTabName,
    store.settings.soundFeedback,
  ]);

  // Trata comandos de voz "salvar nota" / "próxima nota" / "apagar nota" falados ao final da frase
  useEffect(() => {
    voiceCommandHandlerRef.current = (
      command: VoiceEndCommand,
      text: string,
      durationSec: number,
    ) => {
      if (command === 'delete') {
        if (dictatingNoteId) {
          const targetId = dictatingNoteId;
          setDictatingNoteId(null);
          dictationBaseTextRef.current = '';
          handleDeleteNote(targetId);
          playFeedbackSound('cancel', store.settings.soundFeedback);
          return;
        }

        setIsEditingVoiceDraft(false);
        setDraftText('');
        setDraftImages([]);
        playFeedbackSound('cancel', store.settings.soundFeedback);
        showNotice('Nota apagada por comando de voz.');
        return;
      }

      if (dictatingNoteId) {
        const targetId = dictatingNoteId;
        const baseText = dictationBaseTextRef.current;
        const merged = joinDictatedText(baseText, text);
        setDictatingNoteId(null);
        dictationBaseTextRef.current = '';
        if (merged) {
          setStore((prev) => ({
            ...prev,
            notes: prev.notes.map((note) =>
              note.id === targetId
                ? { ...note, text: merged, updatedAt: Date.now() }
                : note,
            ),
          }));
        }
        playFeedbackSound('save', store.settings.soundFeedback);
        showNotice('Ditado salvo por comando de voz.');
        return;
      }

      const attachedImages = draftImages;
      const trimmed = text.trim();
      setIsEditingVoiceDraft(false);
      setDraftText('');
      setDraftImages([]);

      if (trimmed || attachedImages.length > 0) {
        const now = Date.now();
        const newNote: Note = {
          id: createNoteId(),
          text: trimmed,
          createdAt: now,
          updatedAt: now,
          pinned: false,
          durationSec: trimmed ? durationSec || 1 : null,
          ...(attachedImages.length > 0 ? { images: attachedImages } : {}),
          ...(currentCreateFolderId ? { folderId: currentCreateFolderId } : {}),
        };
        setStore((prev) => ({
          ...prev,
          notes: [newNote, ...prev.notes],
        }));
        playFeedbackSound('save', store.settings.soundFeedback);
      }

      if (command === 'next') {
        showNotice(
          trimmed || attachedImages.length > 0
            ? 'Nota salva! Pode ditar a próxima.'
            : 'Pronto para a próxima nota.',
        );
        if (voiceCommandRestartTimerRef.current !== null) {
          window.clearTimeout(voiceCommandRestartTimerRef.current);
        }
        voiceCommandRestartTimerRef.current = window.setTimeout(() => {
          voiceCommandRestartTimerRef.current = null;
          speech.start();
        }, 280);
      } else {
        showNotice(
          trimmed || attachedImages.length > 0
            ? 'Nota salva por comando de voz.'
            : 'Nenhuma fala antes do comando.',
        );
      }
    };
  }, [
    currentCreateFolderId,
    dictatingNoteId,
    draftImages,
    handleDeleteNote,
    showNotice,
    speech,
    store.settings.soundFeedback,
  ]);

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

  useEffect(() => {
    wakeTriggeredHandlerRef.current = () => {
      setIsEditingVoiceDraft(false);
      playFeedbackSound('start', store.settings.soundFeedback);
    };
  }, [store.settings.soundFeedback]);

  useEffect(() => {
    standbyDeleteHandlerRef.current = () => {
      if (!draftText.trim() && draftImages.length === 0) {
        return;
      }
      setDraftText('');
      setDraftImages([]);
      playFeedbackSound('cancel', store.settings.soundFeedback);
      showNotice('Nota apagada por comando de voz.');
    };
  }, [draftImages.length, draftText, showNotice, store.settings.soundFeedback]);

  const {
    isSupported: isSpeechSupported,
    isStandby: isSpeechStandby,
    standbyBlocked: isStandbyBlocked,
    startStandby: startSpeechStandby,
    stopStandby: stopSpeechStandby,
  } = speech;

  // Mantém a escuta pela palavra-chave ativa quando o app está visível e ocioso
  useEffect(() => {
    const shouldStandby =
      store.settings.wakeWordEnabled &&
      isSpeechSupported &&
      !isVoiceSessionActive &&
      !hasPendingVoiceDraft &&
      !isEditingVoiceDraft &&
      !dictatingNoteId &&
      !speechSynth.speakingNoteId &&
      isPageVisible &&
      isOnline &&
      !isStandbyBlocked;

    if (shouldStandby) {
      startSpeechStandby();
    } else if (isSpeechStandby) {
      stopSpeechStandby();
    }
  }, [
    dictatingNoteId,
    hasPendingVoiceDraft,
    isEditingVoiceDraft,
    isOnline,
    isPageVisible,
    isSpeechStandby,
    isSpeechSupported,
    isStandbyBlocked,
    isVoiceSessionActive,
    speechSynth.speakingNoteId,
    startSpeechStandby,
    stopSpeechStandby,
    store.settings.wakeWordEnabled,
  ]);

  // Auto-ajusta a altura da entrada de texto fixa conforme o usuário digita
  useEffect(() => {
    const el = composerInputRef.current;
    if (!el) {
      return;
    }
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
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
      void attachImageFiles(directImages);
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
        await attachImageFiles([blob]);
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

  // Colar fotos ou texto com Ctrl+V em qualquer área do aplicativo (vira nota imediatamente)
  useEffect(() => {
    const handleGlobalPaste = (event: ClipboardEvent) => {
      if (isSettingsOpen || lightboxImage !== null) {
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
        void attachImageFiles(pastedImages);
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
            await attachImageFiles([blob]);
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
    isSettingsOpen,
    lightboxImage,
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
    if (isSettingsOpen || lightboxImage !== null) {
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
    if (!isDraggingImage && !isSettingsOpen && lightboxImage === null) {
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

    if (isSettingsOpen || lightboxImage !== null) {
      return;
    }

    const droppedFiles = Array.from(event.dataTransfer?.files ?? []);
    if (droppedFiles.length > 0) {
      void attachImageFiles(droppedFiles);
    }
  };

  const startVoiceFromGesture = useCallback(() => {
    if (dictatingNoteId) {
      stopNoteDictation();
    }
    if (hasPendingVoiceDraft && !isVoiceSessionActive) {
      showNotice(
        'Salve ou descarte o rascunho de voz pendente antes de gravar novamente.',
      );
      return false;
    }
    speechSynth.stopSpeaking();
    setIsEditingVoiceDraft(false);
    const started = speech.start();
    if (started) {
      playFeedbackSound('start', store.settings.soundFeedback);
    }
    return started;
  }, [
    dictatingNoteId,
    hasPendingVoiceDraft,
    isVoiceSessionActive,
    showNotice,
    speech,
    speechSynth,
    stopNoteDictation,
    store.settings.soundFeedback,
  ]);

  const handleMicPointerDown = (
    event: React.PointerEvent<HTMLButtonElement>,
  ) => {
    // Em telas sensíveis ao toque (Android/iOS), deixa o onClick iniciar o microfone
    // para garantir o gesto válido de permissão do navegador e evitar conflito ao tocar.
    if (event.pointerType === 'touch') {
      return;
    }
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
      const hasMeaningfulContent =
        Boolean(trimmed) &&
        (!hasChecklist(trimmed) || Boolean(formatChecklistForSpeech(trimmed)));
      if (!hasMeaningfulContent && draftImages.length === 0) {
        showNotice('Escreva algo ou adicione uma foto antes de salvar.');
        return;
      }

      const now = Date.now();
      const newNote: Note = {
        id: createNoteId(),
        text: hasMeaningfulContent ? trimmed : '',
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
    if (event.key === 'Enter' && event.shiftKey && !event.nativeEvent.isComposing) {
      const el = event.currentTarget;
      const start = el.selectionStart ?? draftText.length;
      const end = el.selectionEnd ?? draftText.length;
      const lineStart = draftText.lastIndexOf('\n', start - 1) + 1;
      const currentLine = draftText.slice(lineStart, start);
      const parsed = parseChecklistLine(currentLine);
      if (parsed) {
        event.preventDefault();
        if (!parsed.text.trim() && start === end) {
          const nextValue =
            draftText.slice(0, lineStart) + draftText.slice(start);
          setDraftText(nextValue);
          window.requestAnimationFrame(() => {
            el.setSelectionRange(lineStart, lineStart);
          });
        } else {
          const insertion = '\n- [ ] ';
          const nextValue =
            draftText.slice(0, start) + insertion + draftText.slice(end);
          const nextPos = start + insertion.length;
          setDraftText(nextValue);
          window.requestAnimationFrame(() => {
            el.setSelectionRange(nextPos, nextPos);
          });
        }
        return;
      }
    }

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

      // Quando Configurações, Ajuda ou visualizador estão abertos, eles gerenciam Esc/Enter
      if (isSettingsOpen || isHelpOpen || lightboxImage !== null) {
        return;
      }

      // Ctrl + K / Cmd + K: focar busca
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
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
        if (dictatingNoteId) {
          event.preventDefault();
          stopNoteDictation();
          return;
        }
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

      // Esc: sair da edição de rascunho ou cancelar gravação/limpar rascunho
      if (event.key === 'Escape') {
        if (dictatingNoteId) {
          event.preventDefault();
          stopNoteDictation();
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
          return;
        }
        if (selectedNoteIds.length > 0) {
          event.preventDefault();
          setSelectedNoteIds([]);
        }
        return;
      }

      // Backspace durante a gravação ou pausa: apaga a última palavra transcrita
      if (
        event.key === 'Backspace' &&
        !event.altKey &&
        (isVoiceSessionActive || hasPendingVoiceDraft) &&
        !isEditingVoiceDraft &&
        !isEditableElement(event.target)
      ) {
        event.preventDefault();
        speech.deleteLastWord();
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
    dictatingNoteId,
    draftImages.length,
    draftText,
    handleDiscardVoiceNote,
    handleFinishEditVoiceDraft,
    handleSaveTextNote,
    handleSaveVoiceNote,
    handleTogglePause,
    hasPendingVoiceDraft,
    isEditingVoiceDraft,
    isHelpOpen,
    isSettingsOpen,
    isVoiceSessionActive,
    lightboxImage,
    selectedNoteIds.length,
    speech,
    startVoiceFromGesture,
    stopNoteDictation,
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

  const handleToggleWakeWord = () => {
    const nextEnabled = !store.settings.wakeWordEnabled;
    setStore((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        wakeWordEnabled: nextEnabled,
      },
    }));
    if (nextEnabled) {
      speech.clearStandbyBlock();
      if (
        speech.isSupported &&
        !isVoiceSessionActive &&
        !hasPendingVoiceDraft &&
        !isEditingVoiceDraft &&
        !dictatingNoteId &&
        !speechSynth.speakingNoteId &&
        isPageVisible &&
        isOnline
      ) {
        speech.startStandby({ fromUserGesture: true });
      }
      showNotice(
        `Escuta ativada. Diga "${store.settings.wakeWordPhrase}" para começar a gravar.`,
      );
    } else {
      speech.stopStandby();
      showNotice('Escuta por palavra-chave desativada.');
    }
  };

  const handleChangeWakeWordPhrase = (phrase: string) => {
    const cleaned = phrase.trim().replace(/\s+/g, ' ').slice(0, 40);
    setStore((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        wakeWordPhrase: cleaned || 'nova nota',
      },
    }));
  };

  const handleChangeSpeechRate = useCallback((speechRate: number) => {
    const clamped = Math.round(Math.min(2, Math.max(0.5, speechRate)) * 100) / 100;
    setStore((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        speechRate: clamped,
      },
    }));
  }, []);

  const handleCycleSpeechSpeed = useCallback(() => {
    const current = store.settings.speechRate;
    const next =
      READER_SPEED_STEPS.find((step) => step > current + 0.02) ??
      READER_SPEED_STEPS[0];
    handleChangeSpeechRate(next);
  }, [handleChangeSpeechRate, store.settings.speechRate]);

  const handleChangeTtsEngine = useCallback(
    (ttsEngine: TtsEngine) => {
      speechSynth.stopSpeaking();
      setStore((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          ttsEngine,
        },
      }));
      showNotice(
        ttsEngine === 'piper'
          ? 'Leitura: Voz neural offline (Piper).'
          : 'Leitura: Leitor do navegador.',
      );
    },
    [showNotice, speechSynth],
  );

  const handleToggleTtsEngine = useCallback(() => {
    handleChangeTtsEngine(
      store.settings.ttsEngine === 'piper' ? 'browser' : 'piper',
    );
  }, [handleChangeTtsEngine, store.settings.ttsEngine]);

  const handleToggleVoiceTest = useCallback(
    (previewText: string) => {
      if (speechSynth.speakingNoteId === SETTINGS_VOICE_TEST_ID) {
        speechSynth.stopSpeaking();
        return;
      }
      const wasStandby = speech.isStandby;
      if (wasStandby) {
        speech.stopStandby();
      }
      speechSynth.toggleSpeakNote(
        SETTINGS_VOICE_TEST_ID,
        previewText,
        wasStandby ? { wasMicActive: true } : undefined,
      );
    },
    [speech, speechSynth],
  );

  const handleStopVoiceTest = useCallback(() => {
    if (speechSynth.speakingNoteId === SETTINGS_VOICE_TEST_ID) {
      speechSynth.stopSpeaking();
    }
  }, [speechSynth]);

  const activePiperVoice = getPiperVoiceForLanguage(store.settings.language);
  const isCurrentPiperVoiceStored = speechSynth.storedPiperVoices.includes(
    activePiperVoice.voiceId,
  );
  const piperDownloadPercent =
    speechSynth.piperDownloadProgress?.voiceId === activePiperVoice.voiceId
      ? speechSynth.piperDownloadProgress.percent
      : null;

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

      {/* Menu superior unificado: marca + busca + ajustes e guias espaçosas */}
      <ChromeTabBar
        tabs={folders}
        activeTabId={activeTabId}
        principalName={store.settings.appearance.principalTabName}
        principalCount={principalCount}
        tabCounts={tabCounts}
        isDraggingNote={draggedNoteId !== null}
        appearance={store.settings.appearance}
        searchQuery={searchQuery}
        searchInputRef={searchInputRef}
        onSearchChange={setSearchQuery}
        onSelectTab={setActiveTabId}
        onCreateTab={handleCreateTab}
        onRenamePrincipal={handleRenamePrincipalTab}
        onRenameTab={handleRenameTab}
        onDeleteTab={handleDeleteTab}
        onReorderTabs={handleReorderTabs}
        onUpdateTabAppearance={handleUpdateTabAppearance}
        onDropNoteOnTab={handleMoveNoteToFolder}
        isSettingsOpen={isSettingsOpen}
        onOpenSettings={() => {
          setIsHelpOpen(false);
          setIsSettingsOpen((open) => !open);
        }}
        isHelpOpen={isHelpOpen}
        onOpenHelp={() => {
          setIsSettingsOpen(false);
          setIsHelpOpen((open) => !open);
        }}
        ttsEngine={store.settings.ttsEngine}
        isTtsPreparing={
          speechSynth.preparingNoteId !== null ||
          speechSynth.piperDownloadProgress !== null
        }
        onToggleTtsEngine={handleToggleTtsEngine}
        onNotify={showNotice}
      />

      {/* Área de trabalho principal + gaveta lateral de Ajustes empurrando as notas no desktop */}
      <div className="relative flex min-h-0 flex-1 flex-row overflow-hidden">
        <div className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        {/* Área central rolável com as notas + avisos flutuando logo acima da barra fixa inferior */}
        <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
          <main
            ref={mainScrollRef}
            className="vn-scroll flex-1 overflow-y-auto px-4 py-6 sm:px-6"
          >
            <div className="mx-auto flex w-full max-w-[880px] flex-col gap-5 pb-6">
              {availableTags.length > 0 && (
                <div
                  role="group"
                  aria-label="Filtrar por tag"
                  className="vn-no-scrollbar flex items-center gap-4 overflow-x-auto pb-1"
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
                          selected ? { color: 'var(--vn-accent)' } : undefined
                        }
                        className={`shrink-0 text-xs transition-colors duration-150 whitespace-nowrap ${
                          selected
                            ? 'font-semibold underline underline-offset-4'
                            : 'font-medium text-[var(--vn-muted)] hover:text-[var(--vn-text)]'
                        }`}
                      >
                        {tag}
                      </button>
                    );
                  })}
                  {activeTag && (
                    <button
                      type="button"
                      onClick={() => setActiveTag(null)}
                      className="shrink-0 text-xs font-medium text-[var(--vn-muted)] transition-colors duration-150 hover:text-[var(--vn-text)] whitespace-nowrap"
                    >
                      Limpar filtro
                    </button>
                  )}
                </div>
              )}
              {folderScopedNotes.length === 0 ? (
                <div className="flex min-h-[220px] flex-col items-center justify-center rounded-xl border border-dashed border-[var(--vn-border)] px-6 py-10 text-center">
                  <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-[var(--vn-border)] bg-[var(--vn-card)] text-[var(--vn-accent)]">
                    <MicIcon className="h-5 w-5" />
                  </div>
                  <h2 className="mt-4 text-sm font-semibold text-[var(--vn-text)]">
                    {activeTabId === 'principal'
                      ? 'Nenhuma nota por aqui ainda'
                      : 'Esta guia está vazia'}
                  </h2>
                  <p className="mt-1 max-w-sm text-xs leading-relaxed text-[var(--vn-muted)]">
                    Digite na caixa abaixo, cole uma imagem com Ctrl+V ou clique
                    em Gravar para ditar sua primeira nota.
                  </p>
                </div>
              ) : visibleNotes.length === 0 ? (
                <div className="flex min-h-[200px] flex-col items-center justify-center rounded-xl border border-dashed border-[var(--vn-border)] px-6 py-10 text-center">
                  <h2 className="text-sm font-semibold text-[var(--vn-text)]">
                    {searchQuery.trim()
                      ? `Nenhuma nota encontrada para “${searchQuery.trim()}”`
                      : 'Nenhuma nota encontrada'}
                  </h2>
                  <p className="mt-1 max-w-sm text-xs text-[var(--vn-muted)]">
                    Tente mudar a busca ou remover o filtro selecionado.
                  </p>
                  {hasActiveFilters && (
                    <button
                      type="button"
                      onClick={handleClearFilters}
                      className="mt-4 min-h-[36px] rounded-lg border border-[var(--vn-border)] bg-[var(--vn-card)] px-4 text-xs font-medium text-[var(--vn-text)] transition-colors duration-150 hover:border-[var(--vn-accent)] hover:text-[var(--vn-accent)]"
                    >
                      Limpar filtros
                    </button>
                  )}
                </div>
              ) : (
                <div
                  style={{ gap: `${store.settings.appearance.cardGap}px` }}
                  className="flex flex-col"
                >
                  {visibleNotes.map((note) => (
                    <NoteCard
                      key={note.id}
                      note={note}
                      noteNumber={noteNumberMap.get(note.id)}
                      searchQuery={searchQuery}
                      activeTag={activeTag}
                      folders={folders}
                      appearance={store.settings.appearance}
                      isDragged={draggedNoteId === note.id}
                      dropPosition={
                        dropTarget?.id === note.id ? dropTarget.position : null
                      }
                      isSpeaking={speechSynth.speakingNoteId === note.id}
                      isSpeechPaused={
                        speechSynth.speakingNoteId === note.id &&
                        speechSynth.isPaused
                      }
                      isPreparingSpeech={speechSynth.preparingNoteId === note.id}
                      speechDocument={
                        speechSynth.speakingNoteId === note.id
                          ? speechSynth.activeDocument
                          : null
                      }
                      activeWordIndex={
                        speechSynth.speakingNoteId === note.id
                          ? speechSynth.activeWordIndex
                          : null
                      }
                      activeParagraphIndex={speechSynth.activeParagraphIndex}
                      isDictating={dictatingNoteId === note.id}
                      dictationInterimText={
                        dictatingNoteId === note.id ? speech.interimText : ''
                      }
                      isSelectionMode={isSelectionMode}
                      isSelected={selectedNoteIdSet.has(note.id)}
                      onToggleSelect={handleToggleSelectNote}
                      onSaveEdit={handleSaveEditNote}
                      onTogglePin={handleTogglePinNote}
                      onDelete={handleDeleteNote}
                      onCut={handleCutNote}
                      onTagClick={handleTagClick}
                      onPreviewImage={setLightboxImage}
                      onToggleSpeak={(id, text) => {
                        if (speechSynth.speakingNoteId === id) {
                          speechSynth.stopSpeaking();
                          return;
                        }
                        const wasStandby = speech.isStandby;
                        if (wasStandby) {
                          speech.stopStandby();
                        }
                        speechSynth.toggleSpeakNote(
                          id,
                          text,
                          wasStandby ? { wasMicActive: true } : undefined,
                        );
                      }}
                      onSeekToWord={(id, text, wordIndex) => {
                        const wasStandby = speech.isStandby;
                        if (wasStandby) {
                          speech.stopStandby();
                        }
                        speechSynth.seekToWord(id, text, wordIndex);
                      }}
                      onToggleDictate={handleToggleDictateNote}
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
            </div>
          </main>

          {/* Barra flutuante para copiar ou juntar notas selecionadas */}
          <SelectionActionBar
            selectedCount={selectedVisibleNotes.length}
            totalSelectableCount={visibleNotes.length}
            canMerge={selectedVisibleNotes.length >= 2}
            onSelectAll={handleSelectAllVisible}
            onCopySelected={() => void handleCopySelectedNotes()}
            onMergeSelected={handleMergeSelectedNotes}
            onClearSelection={handleClearSelection}
          />

          {/* Toast flutuante de exclusão/recorte reversível de nota (5 segundos) */}
          <UndoDeleteToast
            visible={pendingDeleteId !== null}
            onUndo={handleUndoDelete}
            bottomOffsetClass={selectedVisibleNotes.length > 0 ? 'bottom-20' : 'bottom-4'}
            message={
              pendingDeleteReason === 'cut' ? 'Nota recortada' : 'Nota excluída'
            }
          />

          {/* Toast flutuante para restaurar guia excluída (8 segundos) */}
          <UndoDeleteToast
            visible={pendingDeleteId === null && deletedTab !== null}
            onUndo={handleRestoreTab}
            bottomOffsetClass={selectedVisibleNotes.length > 0 ? 'bottom-20' : 'bottom-4'}
            message={
              deletedTab ? `Guia "${deletedTab.name}" excluída` : 'Guia excluída'
            }
            actionLabel="Restaurar"
          />

          {/* Aviso flutuante temporário */}
          {notice && pendingDeleteId === null && deletedTab === null && (
            <div
              data-print-ignore="true"
              role="status"
              aria-live="polite"
              className={`pointer-events-none absolute right-4 left-4 z-30 flex justify-center sm:right-6 sm:left-6 ${
                selectedVisibleNotes.length > 0 ? 'bottom-20' : 'bottom-4'
              }`}
            >
              <div className="vn-animate-fade-up max-w-md rounded-xl border border-[var(--vn-border)] bg-[var(--vn-card)] px-4 py-2.5 text-center text-xs font-medium text-[var(--vn-text)] shadow-xl shadow-black/40">
                {notice}
              </div>
            </div>
          )}
        </div>

        {/* Barra fixa inferior estilo WhatsApp */}
        <footer
          data-print-ignore="true"
          style={{ backgroundColor: 'var(--vn-bg)' }}
          className="w-full shrink-0"
        >
          <SpeechPlayerBar
            visible={
              speechSynth.speakingNoteId !== null &&
              speechSynth.speakingNoteId !== SETTINGS_VOICE_TEST_ID
            }
            isPreparing={
              speechSynth.preparingNoteId !== null &&
              speechSynth.preparingNoteId !== SETTINGS_VOICE_TEST_ID
            }
            isPaused={speechSynth.isPaused}
            activeParagraphIndex={speechSynth.activeParagraphIndex}
            totalParagraphs={speechSynth.totalParagraphs}
            overallProgress={speechSynth.overallProgress}
            speechRate={store.settings.speechRate}
            activeWordLabel={speechSynth.activeWordLabel}
            onTogglePause={speechSynth.togglePauseSpeaking}
            onPrevParagraph={speechSynth.skipToPrevParagraph}
            onNextParagraph={speechSynth.skipToNextParagraph}
            onCycleSpeed={handleCycleSpeechSpeed}
            onStop={speechSynth.stopSpeaking}
          />
          <QuickCaptureDock
            appearance={store.settings.appearance}
            draftText={draftText}
            draftImages={draftImages}
            isVoiceSessionActive={dictatingNoteId === null && isVoiceSessionActive}
            isRecording={dictatingNoteId === null && speech.isRecording}
            isPaused={dictatingNoteId === null && speech.isPaused}
            isSpeechSupported={speech.isSupported}
            isWakeWordStandby={speech.isStandby}
            wakeWordPhrase={store.settings.wakeWordPhrase}
            isEditingVoiceDraft={dictatingNoteId === null && isEditingVoiceDraft}
            hasPendingVoiceDraft={dictatingNoteId === null && hasPendingVoiceDraft}
            elapsedSec={elapsedSec}
            levels={audioVisualizer.levels}
            finalText={dictatingNoteId === null ? speech.finalText : ''}
            interimText={dictatingNoteId === null ? speech.interimText : ''}
            composerInputRef={composerInputRef}
            onChangeDraftText={handleChangeDraftText}
            onComposerKeyDown={handleComposerKeyDown}
            onComposerPaste={handleComposerPaste}
            onSaveTextNote={() => handleSaveTextNote(draftText)}
            onMicPointerDown={handleMicPointerDown}
            onMicClick={handleMicClick}
            onTogglePause={handleTogglePause}
            onRequestEditVoiceDraft={handleRequestEditVoiceDraft}
            onFinishEditVoiceDraft={handleFinishEditVoiceDraft}
            onDiscardVoiceNote={handleDiscardVoiceNote}
            onSaveVoiceNote={handleSaveVoiceNote}
            onOpenImagePicker={openImagePicker}
            onPasteFromButton={() => void handlePasteFromButton()}
            onRemoveDraftImage={handleRemoveDraftImage}
            onPreviewImage={setLightboxImage}
            onNotify={showNotice}
          />
        </footer>
        </div>

        {/* Painel lateral direito de Ajustes (empurra notas no desktop, desliza sem escurecer no celular) */}
        <SettingsModal
          isOpen={isSettingsOpen}
          settings={store.settings}
          notes={activeNotes}
          folders={folders}
          storageSizeLabel={storageSizeLabel}
          onClose={() => setIsSettingsOpen(false)}
          onChangeLanguage={handleChangeLanguage}
          onToggleSoundFeedback={handleToggleSoundFeedback}
          onChangeSpeechRate={handleChangeSpeechRate}
          onChangeTtsEngine={handleChangeTtsEngine}
          isTestingVoice={speechSynth.speakingNoteId === SETTINGS_VOICE_TEST_ID}
          isPreparingVoiceTest={speechSynth.preparingNoteId === SETTINGS_VOICE_TEST_ID}
          onToggleVoiceTest={handleToggleVoiceTest}
          onStopVoiceTest={handleStopVoiceTest}
          isPiperCacheSupported={speechSynth.isPiperCacheSupported}
          isCurrentPiperVoiceStored={isCurrentPiperVoiceStored}
          piperDownloadPercent={piperDownloadPercent}
          onPreloadPiperVoice={() => {
            void speechSynth.preloadPiperForLanguage();
          }}
          onClearPiperVoice={() => {
            void speechSynth.clearPiperForLanguage();
          }}
          onToggleWakeWord={handleToggleWakeWord}
          onChangeWakeWordPhrase={handleChangeWakeWordPhrase}
          onChangeAppearance={handleChangeAppearance}
          onResetAppearance={handleResetAppearance}
          onImportNotes={handleImportNotes}
          onDeleteAllNotes={handleDeleteAllNotes}
        />

        {/* Painel lateral direito de Ajuda com guia completo das funcionalidades */}
        <HelpDrawer
          isOpen={isHelpOpen}
          wakeWordEnabled={store.settings.wakeWordEnabled}
          wakeWordPhrase={store.settings.wakeWordPhrase}
          onClose={() => setIsHelpOpen(false)}
          onOpenSettings={() => {
            setIsHelpOpen(false);
            setIsSettingsOpen(true);
          }}
        />
      </div>

      {/* Visualizador de foto em tela cheia */}
      <ImageLightbox
        image={lightboxImage}
        onClose={() => setLightboxImage(null)}
      />
    </div>
  );
}
