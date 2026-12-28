import { useCallback, useEffect, useRef, useState } from 'react';
import type { VoiceId } from '@mintplex-labs/piper-tts-web';
import { SpeechLanguage, TtsEngine } from '../types/note';
import {
  getPiperVoiceForLanguage,
  getStoredPiperVoices,
  hasSpeakableCharacters,
  isPiperCacheSupported,
  isPiperSupported,
  PiperProgressHandler,
  preloadPiperVoice,
  removeStoredPiperVoice,
  synthesizePiperChunk,
} from '../utils/piperTts';
import {
  buildPlaybackQueueFromParagraph,
  buildPlaybackQueueFromWord,
  buildSpeechDocument,
  getWordForCharIndex,
  getWordForProgress,
  SpeechChunk,
  SpeechDocument,
} from '../utils/speechChunks';

interface UseSpeechSynthesisOptions {
  language: SpeechLanguage;
  rate?: number;
  engine?: TtsEngine;
  onNotice?: (message: string) => void;
}

export interface PiperDownloadProgress {
  voiceId: VoiceId;
  percent: number;
}

const MAX_BROWSER_CHUNK_LENGTH = 160;
const MAX_PIPER_CHUNK_LENGTH = 200;
const DESKTOP_KEEPALIVE_MS = 10000;
const ESTIMATED_CHARS_PER_SEC = 13.8;
const SILENT_WAV_DATA_URI =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

function isMobileSpeechDevice(): boolean {
  if (typeof navigator === 'undefined') {
    return false;
  }
  const ua = navigator.userAgent || '';
  if (/Android|iPhone|iPad|iPod|Mobile/i.test(ua)) {
    return true;
  }
  return navigator.maxTouchPoints > 1 && /Macintosh/i.test(ua);
}

function pickBestVoice(
  voices: SpeechSynthesisVoice[],
  language: SpeechLanguage,
): SpeechSynthesisVoice | undefined {
  if (voices.length === 0) {
    return undefined;
  }

  const target = language.toLowerCase();
  const baseLang = target.split('-')[0];
  const normalizeLang = (lang: string) => lang.replace(/_/g, '-').toLowerCase();

  const exactMatches = voices.filter(
    (voice) => normalizeLang(voice.lang) === target,
  );
  if (exactMatches.length > 0) {
    return (
      exactMatches.find((voice) => voice.default) ??
      exactMatches.find((voice) => voice.localService) ??
      exactMatches[0]
    );
  }

  const prefixMatches = voices.filter((voice) => {
    const normalized = normalizeLang(voice.lang);
    return normalized.startsWith(`${baseLang}-`) || normalized === baseLang;
  });
  if (prefixMatches.length > 0) {
    return (
      prefixMatches.find((voice) => voice.default) ??
      prefixMatches.find((voice) => voice.localService) ??
      prefixMatches[0]
    );
  }

  return undefined;
}

function computeOverallProgress(
  doc: SpeechDocument,
  activeWordIndex: number | null,
): number {
  if (doc.allWords.length === 0 || activeWordIndex === null) {
    return 0;
  }
  const lastIdx = doc.allWords.length - 1;
  if (lastIdx <= 0) {
    return 1;
  }
  return Math.min(1, Math.max(0, activeWordIndex / lastIdx));
}

export function useSpeechSynthesis({
  language,
  rate = 1,
  engine = 'piper',
  onNotice,
}: UseSpeechSynthesisOptions) {
  const isBrowserSupported =
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof SpeechSynthesisUtterance !== 'undefined';

  const isPiperCapable = isPiperSupported();
  const isSupported = engine === 'piper' ? isPiperCapable : isBrowserSupported;

  const [speakingNoteId, setSpeakingNoteId] = useState<string | null>(null);
  const [preparingNoteId, setPreparingNoteId] = useState<string | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [activeDocument, setActiveDocument] = useState<SpeechDocument | null>(
    null,
  );
  const [activeWordIndex, setActiveWordIndex] = useState<number | null>(null);
  const [activeWordLabel, setActiveWordLabel] = useState('');
  const [activeParagraphIndex, setActiveParagraphIndex] = useState(0);
  const [totalParagraphs, setTotalParagraphs] = useState(0);
  const [overallProgress, setOverallProgress] = useState(0);
  const [piperDownloadProgress, setPiperDownloadProgress] =
    useState<PiperDownloadProgress | null>(null);
  const [storedPiperVoices, setStoredPiperVoices] = useState<VoiceId[]>([]);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>(() =>
    isBrowserSupported ? window.speechSynthesis.getVoices() : [],
  );

  const activeUtteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const activeObjectUrlRef = useRef<string | null>(null);
  const activeAudioDoneRef = useRef<(() => void) | null>(null);
  const pauseGateRef = useRef<(() => void) | null>(null);
  const sessionIdRef = useRef(0);
  const startTimerRef = useRef<number | null>(null);
  const handoffRetryTimerRef = useRef<number | null>(null);
  const keepAliveTimerRef = useRef<number | null>(null);
  const wordTrackTimerRef = useRef<number | null>(null);

  const speakingNoteIdRef = useRef<string | null>(null);
  const activeRawTextRef = useRef<string>('');
  const activeDocRef = useRef<SpeechDocument | null>(null);
  const activeWordIndexRef = useRef<number | null>(null);
  const activeParagraphIndexRef = useRef(0);
  const isPausedRef = useRef(false);
  const rateRef = useRef(Math.min(2, Math.max(0.5, rate)));
  const prevRateRef = useRef(rateRef.current);
  const engineRef = useRef(engine);
  engineRef.current = engine;
  const onNoticeRef = useRef(onNotice);

  const browserRestartAtCurrentRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    onNoticeRef.current = onNotice;
  }, [onNotice]);

  useEffect(() => {
    const clamped = Math.min(2, Math.max(0.5, rate));
    const changed = Math.abs(clamped - prevRateRef.current) > 0.005;
    prevRateRef.current = clamped;
    rateRef.current = clamped;

    if (audioRef.current && engineRef.current === 'piper') {
      audioRef.current.playbackRate = clamped;
    }

    // No leitor do navegador, mudamos a velocidade imediatamente reiniciando da palavra atual
    if (
      changed &&
      engineRef.current === 'browser' &&
      speakingNoteIdRef.current &&
      !isPausedRef.current
    ) {
      browserRestartAtCurrentRef.current?.();
    }
  }, [rate]);

  const refreshStoredPiperVoices = useCallback(async () => {
    const list = await getStoredPiperVoices();
    setStoredPiperVoices(list);
    return list;
  }, []);

  useEffect(() => {
    void refreshStoredPiperVoices();
  }, [refreshStoredPiperVoices]);

  const clearWordTracker = useCallback(() => {
    if (wordTrackTimerRef.current !== null) {
      window.clearInterval(wordTrackTimerRef.current);
      wordTrackTimerRef.current = null;
    }
  }, []);

  const clearTimers = useCallback(() => {
    if (startTimerRef.current !== null) {
      window.clearTimeout(startTimerRef.current);
      startTimerRef.current = null;
    }
    if (handoffRetryTimerRef.current !== null) {
      window.clearTimeout(handoffRetryTimerRef.current);
      handoffRetryTimerRef.current = null;
    }
    if (keepAliveTimerRef.current !== null) {
      window.clearInterval(keepAliveTimerRef.current);
      keepAliveTimerRef.current = null;
    }
    clearWordTracker();
  }, [clearWordTracker]);

  const resetPlaybackState = useCallback(() => {
    speakingNoteIdRef.current = null;
    activeRawTextRef.current = '';
    activeDocRef.current = null;
    activeWordIndexRef.current = null;
    activeParagraphIndexRef.current = 0;
    isPausedRef.current = false;
    setPreparingNoteId(null);
    setSpeakingNoteId(null);
    setIsPaused(false);
    setActiveDocument(null);
    setActiveWordIndex(null);
    setActiveWordLabel('');
    setActiveParagraphIndex(0);
    setTotalParagraphs(0);
    setOverallProgress(0);
  }, []);

  const setActiveWord = useCallback(
    (doc: SpeechDocument, wordIndex: number, paragraphIndex: number) => {
      if (activeWordIndexRef.current !== wordIndex) {
        activeWordIndexRef.current = wordIndex;
        setActiveWordIndex(wordIndex);
        const token = doc.allWords[wordIndex];
        setActiveWordLabel(
          token?.speakable || token?.raw?.trim() || '',
        );
        setOverallProgress(computeOverallProgress(doc, wordIndex));
      }
      if (activeParagraphIndexRef.current !== paragraphIndex) {
        activeParagraphIndexRef.current = paragraphIndex;
        setActiveParagraphIndex(paragraphIndex);
      }
    },
    [],
  );

  const releasePauseGate = useCallback(() => {
    const fn = pauseGateRef.current;
    pauseGateRef.current = null;
    fn?.();
  }, []);

  const cleanupAudioPlayback = useCallback(() => {
    releasePauseGate();
    const audio = audioRef.current;
    if (audio) {
      audio.onended = null;
      audio.onerror = null;
      try {
        audio.pause();
      } catch {
        // Ignora erro ao pausar
      }
      audio.removeAttribute('src');
      try {
        audio.load();
      } catch {
        // Ignora erro ao resetar
      }
    }
    if (activeObjectUrlRef.current) {
      URL.revokeObjectURL(activeObjectUrlRef.current);
      activeObjectUrlRef.current = null;
    }
    const resolvePending = activeAudioDoneRef.current;
    activeAudioDoneRef.current = null;
    resolvePending?.();
  }, [releasePauseGate]);

  const unlockAudioElement = useCallback(() => {
    if (typeof Audio === 'undefined') {
      return null;
    }
    let audio = audioRef.current;
    if (!audio) {
      audio = new Audio();
      audio.preload = 'auto';
      audioRef.current = audio;
    }
    try {
      audio.muted = true;
      audio.src = SILENT_WAV_DATA_URI;
      const playPromise = audio.play();
      if (playPromise && typeof playPromise.then === 'function') {
        void playPromise
          .then(() => {
            if (audio && audio.src === SILENT_WAV_DATA_URI) {
              audio.pause();
              audio.muted = false;
            }
          })
          .catch(() => {
            if (audio) {
              audio.muted = false;
            }
          });
      } else {
        audio.muted = false;
      }
    } catch {
      audio.muted = false;
    }
    return audio;
  }, []);

  useEffect(() => {
    if (!isBrowserSupported) {
      return undefined;
    }

    const syncVoices = () => {
      setVoices(window.speechSynthesis.getVoices());
    };

    syncVoices();
    window.speechSynthesis.addEventListener('voiceschanged', syncVoices);
    return () => {
      window.speechSynthesis.removeEventListener('voiceschanged', syncVoices);
    };
  }, [isBrowserSupported]);

  const stopSpeaking = useCallback(() => {
    sessionIdRef.current += 1;
    clearTimers();
    activeUtteranceRef.current = null;
    cleanupAudioPlayback();
    if (isBrowserSupported) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignora erro caso o motor de fala já esteja parado
      }
    }
    resetPlaybackState();
  }, [cleanupAudioPlayback, clearTimers, isBrowserSupported, resetPlaybackState]);

  const playWavBlobWithTracking = useCallback(
    (
      blob: Blob,
      sessionId: number,
      doc: SpeechDocument,
      chunk: SpeechChunk,
      playbackRateOverride?: number,
    ): Promise<void> => {
      return new Promise((resolve, reject) => {
        if (sessionIdRef.current !== sessionId) {
          resolve();
          return;
        }

        const audio = audioRef.current ?? new Audio();
        audioRef.current = audio;
        audio.onended = null;
        audio.onerror = null;
        clearWordTracker();
        if (activeObjectUrlRef.current) {
          URL.revokeObjectURL(activeObjectUrlRef.current);
          activeObjectUrlRef.current = null;
        }
        const prevDone = activeAudioDoneRef.current;
        activeAudioDoneRef.current = null;
        prevDone?.();

        if (sessionIdRef.current !== sessionId) {
          resolve();
          return;
        }

        const objectUrl = URL.createObjectURL(blob);
        activeObjectUrlRef.current = objectUrl;

        const firstWord = chunk.words[0];
        if (firstWord) {
          setActiveWord(doc, firstWord.index, chunk.paragraphIndex);
        }

        let settled = false;
        const finish = (err?: Error) => {
          if (settled) {
            return;
          }
          settled = true;
          clearWordTracker();
          activeAudioDoneRef.current = null;
          audio.onended = null;
          audio.onerror = null;
          if (activeObjectUrlRef.current === objectUrl) {
            URL.revokeObjectURL(objectUrl);
            activeObjectUrlRef.current = null;
          }
          if (err) {
            reject(err);
          } else {
            resolve();
          }
        };

        activeAudioDoneRef.current = () => finish();

        audio.onended = () => finish();
        audio.onerror = () =>
          finish(new Error('Falha ao reproduzir o áudio gerado.'));

        audio.muted = false;
        audio.volume = 1;
        audio.playbackRate = playbackRateOverride ?? rateRef.current;
        if ('preservesPitch' in audio) {
          audio.preservesPitch = true;
        }
        audio.src = objectUrl;

        // Acompanha audio.currentTime / audio.duration para destacar cada palavra em tempo real
        wordTrackTimerRef.current = window.setInterval(() => {
          if (sessionIdRef.current !== sessionId) {
            clearWordTracker();
            return;
          }
          if (audio.paused || !Number.isFinite(audio.duration) || audio.duration <= 0) {
            return;
          }
          const progress = Math.min(1, Math.max(0, audio.currentTime / audio.duration));
          const token = getWordForProgress(chunk, progress);
          if (token) {
            setActiveWord(doc, token.index, chunk.paragraphIndex);
          }
        }, 45);

        const playPromise = audio.play();
        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch((err: unknown) => {
            if (sessionIdRef.current !== sessionId) {
              finish();
              return;
            }
            const message =
              err instanceof Error && err.name === 'NotAllowedError'
                ? 'O navegador bloqueou a reprodução automática. Toque novamente para ouvir.'
                : 'Não foi possível reproduzir o áudio desta nota.';
            finish(new Error(message));
          });
        }
      });
    },
    [clearWordTracker, setActiveWord],
  );

  const speakWithBrowser = useCallback(
    (
      noteId: string,
      rawText: string,
      options?: {
        wasMicActive?: boolean;
        startWordIndex?: number;
        startParagraphIndex?: number;
        existingDoc?: SpeechDocument;
      },
    ) => {
      if (!isBrowserSupported) {
        onNoticeRef.current?.(
          'A leitura pelo navegador não é suportada neste aparelho.',
        );
        return;
      }

      const doc =
        options?.existingDoc ??
        buildSpeechDocument(rawText, MAX_BROWSER_CHUNK_LENGTH);
      if (doc.chunks.length === 0) {
        onNoticeRef.current?.(
          'Esta nota não possui texto para ler em voz alta.',
        );
        return;
      }

      const queue =
        options?.startParagraphIndex !== undefined
          ? buildPlaybackQueueFromParagraph(doc, options.startParagraphIndex)
          : options?.startWordIndex !== undefined
            ? buildPlaybackQueueFromWord(doc, options.startWordIndex)
            : doc.chunks;

      if (queue.length === 0) {
        onNoticeRef.current?.(
          'Esta nota não possui texto para ler em voz alta.',
        );
        return;
      }

      const sessionId = sessionIdRef.current + 1;
      sessionIdRef.current = sessionId;
      clearTimers();
      cleanupAudioPlayback();
      activeUtteranceRef.current = null;

      let hadActiveSpeech = false;
      try {
        hadActiveSpeech =
          window.speechSynthesis.speaking ||
          window.speechSynthesis.pending ||
          window.speechSynthesis.paused;
        if (hadActiveSpeech) {
          window.speechSynthesis.cancel();
        }
      } catch {
        hadActiveSpeech = false;
      }

      const availableVoices =
        voices.length > 0 ? voices : window.speechSynthesis.getVoices();
      const matchedVoice = pickBestVoice(availableVoices, language);
      const wasMicActive = Boolean(options?.wasMicActive);
      let retriedAfterMicHandoff = false;

      speakingNoteIdRef.current = noteId;
      activeRawTextRef.current = rawText;
      activeDocRef.current = doc;
      isPausedRef.current = false;

      setPreparingNoteId(null);
      setSpeakingNoteId(noteId);
      setIsPaused(false);
      setActiveDocument(doc);
      setTotalParagraphs(doc.totalParagraphs);

      const initialWord = queue[0]?.words[0];
      if (initialWord) {
        setActiveWord(doc, initialWord.index, queue[0].paragraphIndex);
      }

      const finishSession = () => {
        if (sessionIdRef.current !== sessionId) {
          return;
        }
        clearTimers();
        activeUtteranceRef.current = null;
        resetPlaybackState();
      };

      const startKeepAlive = () => {
        if (isMobileSpeechDevice() || keepAliveTimerRef.current !== null) {
          return;
        }
        keepAliveTimerRef.current = window.setInterval(() => {
          if (sessionIdRef.current !== sessionId) {
            clearTimers();
            return;
          }
          try {
            if (
              window.speechSynthesis.speaking &&
              !window.speechSynthesis.paused
            ) {
              window.speechSynthesis.pause();
              window.speechSynthesis.resume();
            }
          } catch {
            // Ignora falha pontual do keep-alive
          }
        }, DESKTOP_KEEPALIVE_MS);
      };

      const speakChunk = (queueIdx: number) => {
        if (sessionIdRef.current !== sessionId || isPausedRef.current) {
          return;
        }
        const chunk = queue[queueIdx];
        if (!chunk || !hasSpeakableCharacters(chunk.text)) {
          if (queueIdx + 1 < queue.length) {
            speakChunk(queueIdx + 1);
          } else {
            finishSession();
          }
          return;
        }

        clearWordTracker();
        const utterance = new SpeechSynthesisUtterance(chunk.text);
        utterance.lang = language;
        utterance.rate = rateRef.current;
        if (matchedVoice) {
          utterance.voice = matchedVoice;
        }

        activeUtteranceRef.current = utterance;

        const firstWord = chunk.words[0];
        if (firstWord) {
          setActiveWord(doc, firstWord.index, chunk.paragraphIndex);
        }

        let chunkStarted = false;
        let sawBoundary = false;
        let startedAtMs = Date.now();
        const estimatedMs = Math.max(
          350,
          (chunk.text.length / (ESTIMATED_CHARS_PER_SEC * Math.max(0.5, rateRef.current))) *
            1000,
        );

        const startFallbackWordTimer = () => {
          clearWordTracker();
          startedAtMs = Date.now();
          wordTrackTimerRef.current = window.setInterval(() => {
            if (
              sessionIdRef.current !== sessionId ||
              activeUtteranceRef.current !== utterance ||
              isPausedRef.current
            ) {
              clearWordTracker();
              return;
            }
            if (sawBoundary) {
              clearWordTracker();
              return;
            }
            const elapsed = Date.now() - startedAtMs;
            const progress = Math.min(0.99, Math.max(0, elapsed / estimatedMs));
            const token = getWordForProgress(chunk, progress);
            if (token) {
              setActiveWord(doc, token.index, chunk.paragraphIndex);
            }
          }, 60);
        };

        utterance.onboundary = (event: SpeechSynthesisEvent) => {
          if (
            sessionIdRef.current !== sessionId ||
            activeUtteranceRef.current !== utterance ||
            isPausedRef.current
          ) {
            return;
          }
          if (event.name && event.name !== 'word') {
            return;
          }
          if (typeof event.charIndex === 'number') {
            sawBoundary = true;
            clearWordTracker();
            const token = getWordForCharIndex(chunk, event.charIndex);
            if (token) {
              setActiveWord(doc, token.index, chunk.paragraphIndex);
            }
          }
        };

        utterance.onstart = () => {
          chunkStarted = true;
          if (handoffRetryTimerRef.current !== null) {
            window.clearTimeout(handoffRetryTimerRef.current);
            handoffRetryTimerRef.current = null;
          }
          startFallbackWordTimer();
        };

        utterance.onend = () => {
          if (
            sessionIdRef.current !== sessionId ||
            activeUtteranceRef.current !== utterance
          ) {
            return;
          }
          clearWordTracker();
          if (isPausedRef.current) {
            return;
          }
          if (queueIdx + 1 >= queue.length) {
            finishSession();
            return;
          }
          speakChunk(queueIdx + 1);
        };

        utterance.onerror = (event) => {
          if (
            sessionIdRef.current !== sessionId ||
            activeUtteranceRef.current !== utterance
          ) {
            return;
          }
          clearWordTracker();
          if (isPausedRef.current) {
            return;
          }
          if (queueIdx === 0 && wasMicActive && !retriedAfterMicHandoff) {
            retriedAfterMicHandoff = true;
            if (handoffRetryTimerRef.current !== null) {
              window.clearTimeout(handoffRetryTimerRef.current);
            }
            handoffRetryTimerRef.current = window.setTimeout(() => {
              handoffRetryTimerRef.current = null;
              speakChunk(0);
            }, 260);
            return;
          }
          finishSession();
          if (event.error !== 'interrupted' && event.error !== 'canceled') {
            onNoticeRef.current?.(
              'Não foi possível reproduzir o áudio desta nota.',
            );
          }
        };

        try {
          if (window.speechSynthesis.paused) {
            window.speechSynthesis.resume();
          }
          window.speechSynthesis.speak(utterance);

          if (queueIdx === 0 && wasMicActive && !retriedAfterMicHandoff) {
            handoffRetryTimerRef.current = window.setTimeout(() => {
              handoffRetryTimerRef.current = null;
              if (
                sessionIdRef.current !== sessionId ||
                activeUtteranceRef.current !== utterance ||
                chunkStarted ||
                window.speechSynthesis.speaking
              ) {
                return;
              }
              retriedAfterMicHandoff = true;
              activeUtteranceRef.current = null;
              try {
                window.speechSynthesis.cancel();
              } catch {
                // Segue mesmo se cancel falhar
              }
              startTimerRef.current = window.setTimeout(() => {
                startTimerRef.current = null;
                speakChunk(0);
              }, 60);
            }, 360);
          }
        } catch {
          finishSession();
          onNoticeRef.current?.(
            'Não foi possível iniciar a leitura em voz alta.',
          );
        }
      };

      startKeepAlive();

      if (hadActiveSpeech) {
        startTimerRef.current = window.setTimeout(() => {
          startTimerRef.current = null;
          speakChunk(0);
        }, 60);
      } else {
        speakChunk(0);
      }
    },
    [
      cleanupAudioPlayback,
      clearTimers,
      clearWordTracker,
      isBrowserSupported,
      language,
      resetPlaybackState,
      setActiveWord,
      voices,
    ],
  );

  const speakWithPiper = useCallback(
    async (
      noteId: string,
      rawText: string,
      options?: {
        startWordIndex?: number;
        startParagraphIndex?: number;
        existingDoc?: SpeechDocument;
      },
    ) => {
      if (!isPiperCapable) {
        onNoticeRef.current?.(
          'A voz neural offline não é suportada neste navegador.',
        );
        return;
      }

      const doc =
        options?.existingDoc ??
        buildSpeechDocument(rawText, MAX_PIPER_CHUNK_LENGTH);
      if (doc.chunks.length === 0) {
        onNoticeRef.current?.(
          'Esta nota não possui texto para ler em voz alta.',
        );
        return;
      }

      const queue =
        options?.startParagraphIndex !== undefined
          ? buildPlaybackQueueFromParagraph(doc, options.startParagraphIndex)
          : options?.startWordIndex !== undefined
            ? buildPlaybackQueueFromWord(doc, options.startWordIndex)
            : doc.chunks;

      if (queue.length === 0) {
        onNoticeRef.current?.(
          'Esta nota não possui texto para ler em voz alta.',
        );
        return;
      }

      // Desbloqueia o elemento de áudio no gesto síncrono do toque (essencial no celular)
      unlockAudioElement();

      const sessionId = sessionIdRef.current + 1;
      sessionIdRef.current = sessionId;
      clearTimers();
      releasePauseGate();
      activeUtteranceRef.current = null;
      if (isBrowserSupported) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // Ignora falha ao cancelar fala anterior
        }
      }

      const voiceInfo = getPiperVoiceForLanguage(language);
      const isAlreadyCached = storedPiperVoices.includes(voiceInfo.voiceId);
      let announcedDownload = false;

      speakingNoteIdRef.current = noteId;
      activeRawTextRef.current = rawText;
      activeDocRef.current = doc;
      isPausedRef.current = false;

      setSpeakingNoteId(noteId);
      setPreparingNoteId(noteId);
      setIsPaused(false);
      setActiveDocument(doc);
      setTotalParagraphs(doc.totalParagraphs);

      const initialWord = queue[0]?.words[0];
      if (initialWord) {
        setActiveWord(doc, initialWord.index, queue[0].paragraphIndex);
      }

      const handleProgress: PiperProgressHandler = ({
        voiceId,
        percent,
      }) => {
        if (sessionIdRef.current !== sessionId) {
          return;
        }
        setPiperDownloadProgress({ voiceId, percent });
        if (!announcedDownload && !isAlreadyCached) {
          announcedDownload = true;
          onNoticeRef.current?.(
            `Baixando voz offline (${voiceInfo.approxSizeLabel}) pela primeira vez...`,
          );
        }
      };

      const waitIfPaused = async () => {
        while (isPausedRef.current && sessionIdRef.current === sessionId) {
          await new Promise<void>((resolve) => {
            pauseGateRef.current = resolve;
          });
        }
      };

      try {
        let nextChunkPromise: Promise<Blob | null> | null =
          synthesizePiperChunk(voiceInfo.voiceId, queue[0].text, handleProgress);

        for (let i = 0; i < queue.length; i += 1) {
          if (sessionIdRef.current !== sessionId) {
            return;
          }

          const wavBlob = await nextChunkPromise;
          if (sessionIdRef.current !== sessionId) {
            return;
          }

          if (i === 0) {
            setPiperDownloadProgress(null);
            setPreparingNoteId(null);
            if (!isAlreadyCached) {
              void refreshStoredPiperVoices();
            }
          }

          if (i + 1 < queue.length) {
            nextChunkPromise = synthesizePiperChunk(
              voiceInfo.voiceId,
              queue[i + 1].text,
              handleProgress,
            );
          } else {
            nextChunkPromise = null;
          }

          if (!wavBlob) {
            continue;
          }

          await waitIfPaused();
          if (sessionIdRef.current !== sessionId) {
            return;
          }

          await playWavBlobWithTracking(wavBlob, sessionId, doc, queue[i]);
        }
      } catch (err) {
        if (sessionIdRef.current !== sessionId) {
          return;
        }
        const message =
          err instanceof Error && err.message
            ? err.message
            : 'Não foi possível gerar a voz offline desta nota.';
        onNoticeRef.current?.(message);
      } finally {
        if (sessionIdRef.current === sessionId) {
          setPiperDownloadProgress((current) =>
            current?.voiceId === voiceInfo.voiceId ? null : current,
          );
          resetPlaybackState();
        }
      }
    },
    [
      clearTimers,
      isBrowserSupported,
      isPiperCapable,
      language,
      playWavBlobWithTracking,
      refreshStoredPiperVoices,
      releasePauseGate,
      resetPlaybackState,
      setActiveWord,
      storedPiperVoices,
      unlockAudioElement,
    ],
  );

  const speakNote = useCallback(
    (
      noteId: string,
      rawText: string,
      options?: {
        wasMicActive?: boolean;
        startWordIndex?: number;
        startParagraphIndex?: number;
        existingDoc?: SpeechDocument;
      },
    ) => {
      if (engine === 'piper') {
        void speakWithPiper(noteId, rawText, options);
        return;
      }
      speakWithBrowser(noteId, rawText, options);
    },
    [engine, speakWithBrowser, speakWithPiper],
  );

  useEffect(() => {
    browserRestartAtCurrentRef.current = () => {
      const noteId = speakingNoteIdRef.current;
      const rawText = activeRawTextRef.current;
      const doc = activeDocRef.current;
      const wordIdx = activeWordIndexRef.current ?? 0;
      if (!noteId || !rawText || !doc) {
        return;
      }
      speakWithBrowser(noteId, rawText, {
        startWordIndex: wordIdx,
        existingDoc: doc,
      });
    };
  }, [speakWithBrowser]);

  const toggleSpeakNote = useCallback(
    (noteId: string, rawText: string, options?: { wasMicActive?: boolean }) => {
      if (speakingNoteId === noteId) {
        stopSpeaking();
        return;
      }
      speakNote(noteId, rawText, options);
    },
    [speakNote, speakingNoteId, stopSpeaking],
  );

  const pauseSpeaking = useCallback(() => {
    if (!speakingNoteIdRef.current || isPausedRef.current) {
      return;
    }
    isPausedRef.current = true;
    setIsPaused(true);

    if (engineRef.current === 'piper') {
      const audio = audioRef.current;
      if (audio) {
        try {
          audio.pause();
        } catch {
          // Ignora erro ao pausar áudio
        }
      }
      return;
    }

    // No leitor do navegador, cancelamos a utterance mantendo a palavra atual congelada
    // para evitar travamentos do speechSynthesis.pause() no Android Chrome.
    clearTimers();
    activeUtteranceRef.current = null;
    if (isBrowserSupported) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignora erro ao cancelar
      }
    }
  }, [clearTimers, isBrowserSupported]);

  const resumeSpeaking = useCallback(() => {
    const noteId = speakingNoteIdRef.current;
    if (!noteId || !isPausedRef.current) {
      return;
    }

    if (engineRef.current === 'piper') {
      isPausedRef.current = false;
      setIsPaused(false);
      releasePauseGate();
      const audio = audioRef.current;
      if (audio && audio.src && activeObjectUrlRef.current) {
        audio.playbackRate = rateRef.current;
        const playPromise = audio.play();
        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch(() => {
            onNoticeRef.current?.(
              'Toque novamente para retomar a reprodução do áudio.',
            );
          });
        }
      }
      return;
    }

    const rawText = activeRawTextRef.current;
    const doc = activeDocRef.current;
    const wordIdx = activeWordIndexRef.current ?? 0;
    speakWithBrowser(noteId, rawText, {
      startWordIndex: wordIdx,
      existingDoc: doc ?? undefined,
    });
  }, [releasePauseGate, speakWithBrowser]);

  const togglePauseSpeaking = useCallback(() => {
    if (!speakingNoteIdRef.current) {
      return;
    }
    if (isPausedRef.current) {
      resumeSpeaking();
    } else {
      pauseSpeaking();
    }
  }, [pauseSpeaking, resumeSpeaking]);

  const seekToWord = useCallback(
    (noteId: string, rawText: string, wordIndex: number) => {
      const sameNote = speakingNoteIdRef.current === noteId;
      const existingDoc =
        sameNote && activeDocRef.current ? activeDocRef.current : undefined;
      const doc =
        existingDoc ??
        buildSpeechDocument(
          rawText,
          engine === 'piper' ? MAX_PIPER_CHUNK_LENGTH : MAX_BROWSER_CHUNK_LENGTH,
        );
      const targetWord = doc.allWords.find(
        (word) => word.index >= wordIndex && word.speakable.length > 0,
      );
      if (!targetWord) {
        return;
      }

      if (isPausedRef.current && sameNote) {
        // Se estiver pausado, apenas move o marca-texto e aguarda retomar dali
        setActiveWord(doc, targetWord.index, targetWord.paragraphIndex);
        if (engineRef.current === 'piper') {
          // Prepara o novo ponto quando o usuário der Play
          sessionIdRef.current += 1;
          clearTimers();
          cleanupAudioPlayback();
          activeRawTextRef.current = rawText;
          activeDocRef.current = doc;
          // Na próxima retomada iniciamos da nova palavra em vez do áudio antigo
        }
        return;
      }

      speakNote(noteId, rawText, {
        startWordIndex: targetWord.index,
        existingDoc: doc,
      });
    },
    [cleanupAudioPlayback, clearTimers, engine, setActiveWord, speakNote],
  );

  // Se o Piper foi pausado + movido via seek/skip (sem objeto de áudio ativo), retoma do wordIndex novo
  const smartResumeSpeaking = useCallback(() => {
    const noteId = speakingNoteIdRef.current;
    if (!noteId || !isPausedRef.current) {
      return;
    }
    if (
      engineRef.current === 'piper' &&
      (!audioRef.current || !audioRef.current.src || !activeObjectUrlRef.current)
    ) {
      const rawText = activeRawTextRef.current;
      const doc = activeDocRef.current;
      const wordIdx = activeWordIndexRef.current ?? 0;
      void speakWithPiper(noteId, rawText, {
        startWordIndex: wordIdx,
        existingDoc: doc ?? undefined,
      });
      return;
    }
    resumeSpeaking();
  }, [resumeSpeaking, speakWithPiper]);

  const smartTogglePauseSpeaking = useCallback(() => {
    if (!speakingNoteIdRef.current) {
      return;
    }
    if (isPausedRef.current) {
      smartResumeSpeaking();
    } else {
      pauseSpeaking();
    }
  }, [pauseSpeaking, smartResumeSpeaking]);

  const skipToParagraph = useCallback(
    (delta: number) => {
      const noteId = speakingNoteIdRef.current;
      const rawText = activeRawTextRef.current;
      const doc = activeDocRef.current;
      if (!noteId || !rawText || !doc || doc.totalParagraphs === 0) {
        return;
      }
      const nextIdx = Math.max(
        0,
        Math.min(doc.totalParagraphs - 1, activeParagraphIndexRef.current + delta),
      );
      const firstWordIdx = doc.paragraphFirstWordIndex[nextIdx] ?? 0;

      if (isPausedRef.current) {
        setActiveWord(doc, firstWordIdx, nextIdx);
        if (engineRef.current === 'piper') {
          sessionIdRef.current += 1;
          clearTimers();
          cleanupAudioPlayback();
        }
        return;
      }

      speakNote(noteId, rawText, {
        startParagraphIndex: nextIdx,
        existingDoc: doc,
      });
    },
    [cleanupAudioPlayback, clearTimers, setActiveWord, speakNote],
  );

  const skipToPrevParagraph = useCallback(() => {
    skipToParagraph(-1);
  }, [skipToParagraph]);

  const skipToNextParagraph = useCallback(() => {
    skipToParagraph(1);
  }, [skipToParagraph]);

  const preloadPiperForLanguage = useCallback(async () => {
    if (!isPiperCapable) {
      onNoticeRef.current?.(
        'A voz neural offline não é suportada neste navegador.',
      );
      return false;
    }
    const voiceInfo = getPiperVoiceForLanguage(language);
    try {
      setPiperDownloadProgress({ voiceId: voiceInfo.voiceId, percent: 0 });
      await preloadPiperVoice(voiceInfo.voiceId, ({ voiceId, percent }) => {
        setPiperDownloadProgress({ voiceId, percent });
      });
      await refreshStoredPiperVoices();
      onNoticeRef.current?.('Voz Piper pronta para usar sem internet.');
      return true;
    } catch (err) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Não foi possível baixar o modelo de voz offline.';
      onNoticeRef.current?.(message);
      return false;
    } finally {
      setPiperDownloadProgress(null);
    }
  }, [isPiperCapable, language, refreshStoredPiperVoices]);

  const clearPiperForLanguage = useCallback(async () => {
    if (!isPiperCacheSupported()) {
      return;
    }
    const voiceInfo = getPiperVoiceForLanguage(language);
    if (engine === 'piper' && speakingNoteId) {
      stopSpeaking();
    }
    await removeStoredPiperVoice(voiceInfo.voiceId);
    await refreshStoredPiperVoices();
    onNoticeRef.current?.('Modelo de voz Piper removido do navegador.');
  }, [
    engine,
    language,
    refreshStoredPiperVoices,
    speakingNoteId,
    stopSpeaking,
  ]);

  useEffect(() => {
    return () => {
      sessionIdRef.current += 1;
      clearTimers();
      activeUtteranceRef.current = null;
      cleanupAudioPlayback();
      if (isBrowserSupported) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // Ignora falha na desmontagem
        }
      }
    };
  }, [cleanupAudioPlayback, clearTimers, isBrowserSupported]);

  return {
    engine,
    isSupported,
    isPiperCacheSupported: isPiperCacheSupported(),
    speakingNoteId,
    preparingNoteId,
    isPaused,
    activeDocument,
    activeWordIndex,
    activeWordLabel,
    activeParagraphIndex,
    totalParagraphs,
    overallProgress,
    piperDownloadProgress,
    storedPiperVoices,
    preloadPiperForLanguage,
    clearPiperForLanguage,
    speakNote,
    stopSpeaking,
    toggleSpeakNote,
    pauseSpeaking,
    resumeSpeaking: smartResumeSpeaking,
    togglePauseSpeaking: smartTogglePauseSpeaking,
    seekToWord,
    skipToPrevParagraph,
    skipToNextParagraph,
  };
}
