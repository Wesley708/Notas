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
  getWordForVoicedProgress,
  SpeechChunk,
  SpeechDocument,
} from '../utils/speechChunks';
import {
  PreparedPiperAudio,
  preparePiperWav,
  sampleVoicedProgress,
} from '../utils/wavAudio';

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

const MAX_BROWSER_CHUNK_LENGTH_DESKTOP = 320;
const MAX_BROWSER_CHUNK_LENGTH_MOBILE = 260;
const MAX_PIPER_CHUNK_LENGTH_DESKTOP = 340;
const MAX_PIPER_CHUNK_LENGTH_MOBILE = 260;
const PIPER_PREFETCH_AHEAD = 2;
const PARAGRAPH_BREATH_MS = 150;
const DESKTOP_KEEPALIVE_MS = 10000;
const ESTIMATED_CHARS_PER_SEC = 15.0;
/** Pequeno avanço perceptual (~38ms) para compensar latência do buffer de saída de áudio/Bluetooth */
const PERCEPTUAL_LEAD_SEC = 0.038;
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

function getMaxChunkLength(engine: TtsEngine): number {
  const mobile = isMobileSpeechDevice();
  if (engine === 'piper') {
    return mobile ? MAX_PIPER_CHUNK_LENGTH_MOBILE : MAX_PIPER_CHUNK_LENGTH_DESKTOP;
  }
  return mobile ? MAX_BROWSER_CHUNK_LENGTH_MOBILE : MAX_BROWSER_CHUNK_LENGTH_DESKTOP;
}

function scoreBrowserVoice(voice: SpeechSynthesisVoice): number {
  const name = voice.name.toLowerCase();
  let score = 0;
  // Prioriza vozes neurais/naturais de alta expressividade sobre vozes locais robóticas
  if (/natural|neural|online|premium|enhanced|wavenet|studio/.test(name)) {
    score += 100;
  }
  if (/google/.test(name)) {
    score += 65;
  }
  if (/luciana|fernanda|francisca|antonio|thalita|maria|raquel|joana|yara/.test(name)) {
    score += 40;
  }
  if (/microsoft/.test(name)) {
    score += 20;
  }
  if (/espeak|mbrola|compact/.test(name)) {
    score -= 50;
  }
  if (voice.default) {
    score += 10;
  }
  if (!voice.localService) {
    score += 8;
  }
  return score;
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

  const pickHighest = (list: SpeechSynthesisVoice[]) =>
    list
      .slice()
      .sort((a, b) => scoreBrowserVoice(b) - scoreBrowserVoice(a))[0];

  const exactMatches = voices.filter(
    (voice) => normalizeLang(voice.lang) === target,
  );
  if (exactMatches.length > 0) {
    return pickHighest(exactMatches);
  }

  const prefixMatches = voices.filter((voice) => {
    const normalized = normalizeLang(voice.lang);
    return normalized.startsWith(`${baseLang}-`) || normalized === baseLang;
  });
  if (prefixMatches.length > 0) {
    return pickHighest(prefixMatches);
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
  const audioPoolRef = useRef<[HTMLAudioElement | null, HTMLAudioElement | null]>([
    null,
    null,
  ]);
  const audioSlotUrlsRef = useRef<[string | null, string | null]>([null, null]);
  const preloadedSlotRef = useRef<{
    slot: 0 | 1;
    blob: Blob;
    objectUrl: string;
  } | null>(null);
  const activeSlotRef = useRef<0 | 1>(0);
  const activeObjectUrlRef = useRef<string | null>(null);
  const activeAudioDoneRef = useRef<(() => void) | null>(null);
  const pauseGateRef = useRef<(() => void) | null>(null);
  const sessionIdRef = useRef(0);
  const startTimerRef = useRef<number | null>(null);
  const handoffRetryTimerRef = useRef<number | null>(null);
  const breathTimerRef = useRef<number | null>(null);
  const keepAliveTimerRef = useRef<number | null>(null);
  const wordTrackRafRef = useRef<number | null>(null);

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
    if (wordTrackRafRef.current !== null) {
      window.cancelAnimationFrame(wordTrackRafRef.current);
      wordTrackRafRef.current = null;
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
    if (breathTimerRef.current !== null) {
      window.clearTimeout(breathTimerRef.current);
      breathTimerRef.current = null;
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

  const ensureAudioPool = useCallback((): [HTMLAudioElement, HTMLAudioElement] | null => {
    if (typeof Audio === 'undefined') {
      return null;
    }
    for (const slot of [0, 1] as const) {
      if (!audioPoolRef.current[slot]) {
        const el = new Audio();
        el.preload = 'auto';
        if ('preservesPitch' in el) {
          el.preservesPitch = true;
        }
        audioPoolRef.current[slot] = el;
      }
    }
    return [audioPoolRef.current[0]!, audioPoolRef.current[1]!];
  }, []);

  const resetAudioSlot = useCallback((slot: 0 | 1) => {
    const el = audioPoolRef.current[slot];
    if (el) {
      el.onended = null;
      el.onerror = null;
      try {
        el.pause();
      } catch {
        // Ignora erro ao pausar
      }
      el.removeAttribute('src');
      try {
        el.load();
      } catch {
        // Ignora erro ao resetar
      }
    }
    const url = audioSlotUrlsRef.current[slot];
    if (url) {
      URL.revokeObjectURL(url);
      audioSlotUrlsRef.current[slot] = null;
    }
    if (preloadedSlotRef.current?.slot === slot) {
      preloadedSlotRef.current = null;
    }
  }, []);

  const preloadNextAudioBlob = useCallback(
    (blob: Blob) => {
      const pool = ensureAudioPool();
      if (!pool) {
        return;
      }
      const nextSlot: 0 | 1 = activeSlotRef.current === 0 ? 1 : 0;
      if (preloadedSlotRef.current?.blob === blob && preloadedSlotRef.current.slot === nextSlot) {
        return;
      }
      resetAudioSlot(nextSlot);
      const nextAudio = pool[nextSlot];
      const objectUrl = URL.createObjectURL(blob);
      audioSlotUrlsRef.current[nextSlot] = objectUrl;
      preloadedSlotRef.current = { slot: nextSlot, blob, objectUrl };
      nextAudio.muted = false;
      nextAudio.volume = 1;
      nextAudio.playbackRate = rateRef.current;
      if ('preservesPitch' in nextAudio) {
        nextAudio.preservesPitch = true;
      }
      nextAudio.src = objectUrl;
      try {
        nextAudio.load();
      } catch {
        // Ignora erro de pré-carregamento
      }
    },
    [ensureAudioPool, resetAudioSlot],
  );

  const cleanupAudioPlayback = useCallback(() => {
    releasePauseGate();
    resetAudioSlot(0);
    resetAudioSlot(1);
    preloadedSlotRef.current = null;
    activeObjectUrlRef.current = null;
    const resolvePending = activeAudioDoneRef.current;
    activeAudioDoneRef.current = null;
    resolvePending?.();
  }, [releasePauseGate, resetAudioSlot]);

  const unlockAudioElement = useCallback(() => {
    const pool = ensureAudioPool();
    if (!pool) {
      return null;
    }
    // Desbloqueia os dois elementos ping-pong no gesto síncrono do usuário (essencial no celular)
    for (const audio of pool) {
      try {
        audio.muted = true;
        audio.src = SILENT_WAV_DATA_URI;
        const playPromise = audio.play();
        if (playPromise && typeof playPromise.then === 'function') {
          void playPromise
            .then(() => {
              if (audio.src === SILENT_WAV_DATA_URI) {
                audio.pause();
                audio.muted = false;
              }
            })
            .catch(() => {
              audio.muted = false;
            });
        } else {
          audio.muted = false;
        }
      } catch {
        audio.muted = false;
      }
    }
    audioRef.current = pool[activeSlotRef.current];
    return audioRef.current;
  }, [ensureAudioPool]);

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

  const playPreparedWavWithTracking = useCallback(
    (
      prepared: PreparedPiperAudio,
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

        const pool = ensureAudioPool();
        if (!pool) {
          resolve();
          return;
        }

        const prevDone = activeAudioDoneRef.current;
        activeAudioDoneRef.current = null;
        prevDone?.();
        clearWordTracker();

        if (sessionIdRef.current !== sessionId) {
          resolve();
          return;
        }

        // Usa o slot pré-carregado se já estiver pronto (troca instantânea sem gap!)
        const preloaded = preloadedSlotRef.current;
        let slot: 0 | 1;
        let objectUrl: string;
        const reusingPreloaded = Boolean(preloaded && preloaded.blob === prepared.blob);

        if (reusingPreloaded && preloaded) {
          slot = preloaded.slot;
          objectUrl = preloaded.objectUrl;
          preloadedSlotRef.current = null;
        } else {
          slot = activeSlotRef.current === 0 ? 1 : 0;
          resetAudioSlot(slot);
          objectUrl = URL.createObjectURL(prepared.blob);
          audioSlotUrlsRef.current[slot] = objectUrl;
        }

        const prevSlot: 0 | 1 = slot === 0 ? 1 : 0;
        const audio = pool[slot];
        activeSlotRef.current = slot;
        audioRef.current = audio;
        activeObjectUrlRef.current = objectUrl;

        // Limpa o slot anterior sem interromper o novo
        const prevEl = pool[prevSlot];
        prevEl.onended = null;
        prevEl.onerror = null;
        try {
          prevEl.pause();
        } catch {
          // Ignora erro
        }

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
            activeObjectUrlRef.current = null;
          }
          if (audioSlotUrlsRef.current[slot] === objectUrl) {
            URL.revokeObjectURL(objectUrl);
            audioSlotUrlsRef.current[slot] = null;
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
        const currentRate = playbackRateOverride ?? rateRef.current;
        audio.playbackRate = currentRate;
        if ('preservesPitch' in audio) {
          audio.preservesPitch = true;
        }
        if (!reusingPreloaded) {
          audio.src = objectUrl;
        }

        // Sincronia quadro a quadro (~60fps) usando energia acústica real do WAV + avanço perceptual
        const trackFrame = () => {
          if (sessionIdRef.current !== sessionId || settled) {
            return;
          }
          const duration =
            prepared.durationSec > 0
              ? prepared.durationSec
              : Number.isFinite(audio.duration)
                ? audio.duration
                : 0;
          if (!audio.paused && duration > 0) {
            const leadAdjustedTime =
              audio.currentTime + PERCEPTUAL_LEAD_SEC * audio.playbackRate;
            if (prepared.voicedCurve) {
              const voicedProgress = sampleVoicedProgress(
                prepared,
                leadAdjustedTime,
                duration,
              );
              const token = getWordForVoicedProgress(chunk, voicedProgress);
              if (token) {
                setActiveWord(doc, token.index, chunk.paragraphIndex);
              }
            } else {
              const progress = Math.min(1, Math.max(0, leadAdjustedTime / duration));
              const token = getWordForProgress(chunk, progress);
              if (token) {
                setActiveWord(doc, token.index, chunk.paragraphIndex);
              }
            }
          }
          wordTrackRafRef.current = window.requestAnimationFrame(trackFrame);
        };

        wordTrackRafRef.current = window.requestAnimationFrame(trackFrame);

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
    [clearWordTracker, ensureAudioPool, resetAudioSlot, setActiveWord],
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
        buildSpeechDocument(rawText, getMaxChunkLength('browser'));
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
        let startedAtMs = performance.now();
        const estimatedMs = Math.max(
          320,
          (chunk.text.length /
            (ESTIMATED_CHARS_PER_SEC * Math.max(0.5, rateRef.current))) *
            1000,
        );

        const startFallbackWordTimer = () => {
          clearWordTracker();
          startedAtMs = performance.now();
          const tick = () => {
            if (
              sessionIdRef.current !== sessionId ||
              activeUtteranceRef.current !== utterance ||
              isPausedRef.current ||
              sawBoundary
            ) {
              return;
            }
            const elapsedMs =
              performance.now() - startedAtMs + PERCEPTUAL_LEAD_SEC * 1000;
            const progress = Math.min(0.99, Math.max(0, elapsedMs / estimatedMs));
            const token = getWordForProgress(chunk, progress);
            if (token) {
              setActiveWord(doc, token.index, chunk.paragraphIndex);
            }
            wordTrackRafRef.current = window.requestAnimationFrame(tick);
          };
          wordTrackRafRef.current = window.requestAnimationFrame(tick);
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
        buildSpeechDocument(rawText, getMaxChunkLength('piper'));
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

      const waitParagraphBreath = async (ms: number) => {
        if (ms <= 0 || sessionIdRef.current !== sessionId) {
          return;
        }
        await new Promise<void>((resolve) => {
          breathTimerRef.current = window.setTimeout(() => {
            breathTimerRef.current = null;
            resolve();
          }, ms);
        });
      };

      try {
        const preparedPromises = new Map<number, Promise<PreparedPiperAudio | null>>();

        const enqueueChunk = (idx: number) => {
          if (idx >= queue.length || preparedPromises.has(idx)) {
            return;
          }
          const task = synthesizePiperChunk(
            voiceInfo.voiceId,
            queue[idx].text,
            handleProgress,
          ).then((blob) => (blob ? preparePiperWav(blob) : null));
          preparedPromises.set(idx, task);
        };

        // Enfileira o primeiro lote de trechos à frente para leitura contínua sem travadas
        for (let ahead = 0; ahead <= PIPER_PREFETCH_AHEAD; ahead += 1) {
          enqueueChunk(ahead);
        }

        for (let i = 0; i < queue.length; i += 1) {
          if (sessionIdRef.current !== sessionId) {
            return;
          }

          const currentPromise = preparedPromises.get(i);
          const prepared = currentPromise ? await currentPromise : null;
          preparedPromises.delete(i);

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

          // Mantém sempre N trechos adiante já sintetizados e sem silêncio morto
          for (let ahead = 1; ahead <= PIPER_PREFETCH_AHEAD; ahead += 1) {
            enqueueChunk(i + ahead);
          }

          if (!prepared) {
            continue;
          }

          await waitIfPaused();
          if (sessionIdRef.current !== sessionId) {
            return;
          }

          let isPlayingCurrent = true;
          const playPromise = playPreparedWavWithTracking(
            prepared,
            sessionId,
            doc,
            queue[i],
          );

          // Agora que activeSlotRef já aponta para o trecho atual, pré-carrega o próximo no slot livre
          const nextTask = preparedPromises.get(i + 1);
          if (nextTask) {
            void nextTask
              .then((nextPrepared) => {
                if (
                  isPlayingCurrent &&
                  nextPrepared &&
                  sessionIdRef.current === sessionId &&
                  !isPausedRef.current
                ) {
                  preloadNextAudioBlob(nextPrepared.blob);
                }
              })
              .catch(() => {
                // Erro será tratado quando a vez desse trecho chegar
              });
          }

          try {
            await playPromise;
          } finally {
            isPlayingCurrent = false;
          }

          if (sessionIdRef.current !== sessionId) {
            return;
          }

          // Pausa breve e natural apenas quando muda de parágrafo
          const nextChunk = queue[i + 1];
          if (nextChunk && nextChunk.paragraphIndex !== queue[i].paragraphIndex) {
            await waitParagraphBreath(PARAGRAPH_BREATH_MS);
          }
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
      playPreparedWavWithTracking,
      preloadNextAudioBlob,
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
        existingDoc ?? buildSpeechDocument(rawText, getMaxChunkLength(engine));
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
