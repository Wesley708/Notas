import { useCallback, useEffect, useRef, useState } from 'react';
import type { VoiceId } from '@mintplex-labs/piper-tts-web';
import { KokoroPtVoice, SpeechLanguage, TtsEngine } from '../types/note';
import {
  getKokoroVoiceForLanguage,
  isKokoroCacheSupported,
  isKokoroModelStored,
  isKokoroSupported,
  preloadKokoroModel,
  removeStoredKokoroModel,
  synthesizeKokoroChunk,
} from '../utils/kokoroTts';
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

interface UseSpeechSynthesisOptions {
  language: SpeechLanguage;
  rate?: number;
  engine?: TtsEngine;
  kokoroVoice?: KokoroPtVoice;
  onNotice?: (message: string) => void;
}

export interface PiperDownloadProgress {
  voiceId: VoiceId;
  percent: number;
}

const MAX_BROWSER_CHUNK_LENGTH = 160;
const MAX_PIPER_CHUNK_LENGTH = 200;
const MAX_KOKORO_CHUNK_LENGTH = 180;
const DESKTOP_KEEPALIVE_MS = 10000;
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

function cleanReadableLine(line: string): string {
  return line
    .replace(/^\s{0,3}#{1,6}\s+/, '')
    .replace(/\*\*|__|~~|`/g, '')
    .replace(/\[(\d+)\]/g, '')
    .replace(/(^|\s)#([a-zA-Z0-9À-ÿ_-]+)/g, '$1$2')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

function splitIntoSentences(line: string): string[] {
  const parts: string[] = [];
  let start = 0;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (
      (ch === '.' || ch === '!' || ch === '?' || ch === '…') &&
      i + 1 < line.length &&
      /\s/.test(line[i + 1])
    ) {
      const sentence = line.slice(start, i + 1).trim();
      if (sentence) {
        parts.push(sentence);
      }
      while (i + 1 < line.length && /\s/.test(line[i + 1])) {
        i += 1;
      }
      start = i + 1;
    }
  }
  const tail = line.slice(start).trim();
  if (tail) {
    parts.push(tail);
  }
  return parts.length > 0 ? parts : [line];
}

function splitLongPiece(text: string, maxLength: number): string[] {
  const trimmed = text.trim();
  if (!trimmed) {
    return [];
  }
  if (trimmed.length <= maxLength) {
    return [trimmed];
  }

  const result: string[] = [];
  let remaining = trimmed;

  while (remaining.length > maxLength) {
    const slice = remaining.slice(0, maxLength + 1);
    let splitIdx = -1;

    for (
      let i = Math.min(maxLength, slice.length - 1);
      i >= Math.floor(maxLength * 0.4);
      i -= 1
    ) {
      const ch = slice[i];
      if (
        (ch === '.' || ch === '!' || ch === '?' || ch === '…') &&
        (i + 1 >= slice.length || /\s/.test(slice[i + 1]))
      ) {
        splitIdx = i + 1;
        break;
      }
    }

    if (splitIdx === -1) {
      for (
        let i = Math.min(maxLength, slice.length - 1);
        i >= Math.floor(maxLength * 0.4);
        i -= 1
      ) {
        const ch = slice[i];
        if (
          (ch === ',' || ch === ';' || ch === ':' || ch === '—' || ch === '–') &&
          (i + 1 >= slice.length || /\s/.test(slice[i + 1]))
        ) {
          splitIdx = i + 1;
          break;
        }
      }
    }

    if (splitIdx === -1) {
      const lastSpace = slice.lastIndexOf(' ', maxLength);
      splitIdx = lastSpace > 0 ? lastSpace : maxLength;
    }

    const chunk = remaining.slice(0, splitIdx).trim();
    if (chunk) {
      result.push(chunk);
    }
    remaining = remaining.slice(splitIdx).trim();
  }

  if (remaining) {
    result.push(remaining);
  }
  return result;
}

function splitTextIntoSpeechChunks(
  rawText: string,
  maxLength = MAX_BROWSER_CHUNK_LENGTH,
): string[] {
  const lines = rawText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map(cleanReadableLine)
    .filter(Boolean);

  if (lines.length === 0) {
    return [];
  }

  const chunks: string[] = [];

  for (const line of lines) {
    const sentences = splitIntoSentences(line);
    let current = '';

    for (const sentence of sentences) {
      if (sentence.length > maxLength) {
        if (current) {
          chunks.push(current);
          current = '';
        }
        chunks.push(...splitLongPiece(sentence, maxLength));
        continue;
      }

      if (!current) {
        current = sentence;
      } else if (current.length + 1 + sentence.length <= maxLength) {
        current = `${current} ${sentence}`;
      } else {
        chunks.push(current);
        current = sentence;
      }
    }

    if (current) {
      chunks.push(current);
    }
  }

  return chunks;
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

export function useSpeechSynthesis({
  language,
  rate = 1,
  engine = 'piper',
  kokoroVoice = 'pf_dora',
  onNotice,
}: UseSpeechSynthesisOptions) {
  const isBrowserSupported =
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof SpeechSynthesisUtterance !== 'undefined';

  const isPiperCapable = isPiperSupported();
  const isKokoroCapable = isKokoroSupported();
  const isSupported =
    engine === 'piper'
      ? isPiperCapable
      : engine === 'kokoro'
        ? isKokoroCapable
        : isBrowserSupported;

  const [speakingNoteId, setSpeakingNoteId] = useState<string | null>(null);
  const [preparingNoteId, setPreparingNoteId] = useState<string | null>(null);
  const [piperDownloadProgress, setPiperDownloadProgress] =
    useState<PiperDownloadProgress | null>(null);
  const [storedPiperVoices, setStoredPiperVoices] = useState<VoiceId[]>([]);
  const [kokoroDownloadPercent, setKokoroDownloadPercent] = useState<
    number | null
  >(null);
  const [isKokoroStored, setIsKokoroStored] = useState(false);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>(() =>
    isBrowserSupported ? window.speechSynthesis.getVoices() : [],
  );

  const activeUtteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const activeObjectUrlRef = useRef<string | null>(null);
  const activeAudioDoneRef = useRef<(() => void) | null>(null);
  const sessionIdRef = useRef(0);
  const startTimerRef = useRef<number | null>(null);
  const handoffRetryTimerRef = useRef<number | null>(null);
  const keepAliveTimerRef = useRef<number | null>(null);
  const rateRef = useRef(Math.min(2, Math.max(0.5, rate)));
  const engineRef = useRef(engine);
  engineRef.current = engine;
  const onNoticeRef = useRef(onNotice);

  useEffect(() => {
    onNoticeRef.current = onNotice;
  }, [onNotice]);

  useEffect(() => {
    const clamped = Math.min(2, Math.max(0.5, rate));
    rateRef.current = clamped;
    if (audioRef.current && engineRef.current === 'piper') {
      audioRef.current.playbackRate = clamped;
    }
  }, [rate]);

  const refreshStoredPiperVoices = useCallback(async () => {
    const list = await getStoredPiperVoices();
    setStoredPiperVoices(list);
    return list;
  }, []);

  const refreshKokoroStored = useCallback(async () => {
    const stored = await isKokoroModelStored();
    setIsKokoroStored(stored);
    return stored;
  }, []);

  useEffect(() => {
    void refreshStoredPiperVoices();
    void refreshKokoroStored();
  }, [refreshKokoroStored, refreshStoredPiperVoices]);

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
  }, []);

  const cleanupAudioPlayback = useCallback(() => {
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
  }, []);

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
    setPreparingNoteId(null);
    setSpeakingNoteId(null);
  }, [cleanupAudioPlayback, clearTimers, isBrowserSupported]);

  const playWavBlob = useCallback(
    (
      blob: Blob,
      sessionId: number,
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

        let settled = false;
        const finish = (err?: Error) => {
          if (settled) {
            return;
          }
          settled = true;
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
    [],
  );

  const speakWithBrowser = useCallback(
    (noteId: string, rawText: string, options?: { wasMicActive?: boolean }) => {
      if (!isBrowserSupported) {
        onNoticeRef.current?.(
          'A leitura pelo navegador não é suportada neste aparelho.',
        );
        return;
      }

      const chunks = splitTextIntoSpeechChunks(rawText, MAX_BROWSER_CHUNK_LENGTH);
      if (chunks.length === 0) {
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
      setPreparingNoteId(null);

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
      const clampedRate = rateRef.current;
      const wasMicActive = Boolean(options?.wasMicActive);
      let retriedAfterMicHandoff = false;

      setSpeakingNoteId(noteId);

      const finishSession = () => {
        if (sessionIdRef.current !== sessionId) {
          return;
        }
        clearTimers();
        activeUtteranceRef.current = null;
        setSpeakingNoteId(null);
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

      const speakChunk = (index: number) => {
        if (sessionIdRef.current !== sessionId) {
          return;
        }
        const chunkText = chunks[index];
        if (!chunkText) {
          finishSession();
          return;
        }

        const utterance = new SpeechSynthesisUtterance(chunkText);
        utterance.lang = language;
        utterance.rate = clampedRate;
        if (matchedVoice) {
          utterance.voice = matchedVoice;
        }

        activeUtteranceRef.current = utterance;

        let chunkStarted = false;
        utterance.onstart = () => {
          chunkStarted = true;
          if (handoffRetryTimerRef.current !== null) {
            window.clearTimeout(handoffRetryTimerRef.current);
            handoffRetryTimerRef.current = null;
          }
        };

        utterance.onend = () => {
          if (
            sessionIdRef.current !== sessionId ||
            activeUtteranceRef.current !== utterance
          ) {
            return;
          }
          if (index + 1 >= chunks.length) {
            finishSession();
            return;
          }
          speakChunk(index + 1);
        };

        utterance.onerror = (event) => {
          if (
            sessionIdRef.current !== sessionId ||
            activeUtteranceRef.current !== utterance
          ) {
            return;
          }
          if (index === 0 && wasMicActive && !retriedAfterMicHandoff) {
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

          if (index === 0 && wasMicActive && !retriedAfterMicHandoff) {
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
    [cleanupAudioPlayback, clearTimers, isBrowserSupported, language, voices],
  );

  const speakWithPiper = useCallback(
    async (noteId: string, rawText: string) => {
      if (!isPiperCapable) {
        onNoticeRef.current?.(
          'A voz neural offline não é suportada neste navegador.',
        );
        return;
      }

      const chunks = splitTextIntoSpeechChunks(
        rawText,
        MAX_PIPER_CHUNK_LENGTH,
      ).filter(hasSpeakableCharacters);

      if (chunks.length === 0) {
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
      let lastNotifiedPct = -1;

      setSpeakingNoteId(noteId);
      setPreparingNoteId(noteId);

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
        if (percent - lastNotifiedPct >= 25 && percent < 100) {
          lastNotifiedPct = percent;
        }
      };

      try {
        let nextChunkPromise: Promise<Blob | null> | null =
          synthesizePiperChunk(voiceInfo.voiceId, chunks[0], handleProgress);

        for (let i = 0; i < chunks.length; i += 1) {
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

          if (i + 1 < chunks.length) {
            nextChunkPromise = synthesizePiperChunk(
              voiceInfo.voiceId,
              chunks[i + 1],
              handleProgress,
            );
          } else {
            nextChunkPromise = null;
          }

          if (!wavBlob) {
            continue;
          }

          await playWavBlob(wavBlob, sessionId);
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
          setPreparingNoteId(null);
          setSpeakingNoteId(null);
          setPiperDownloadProgress((current) =>
            current?.voiceId === voiceInfo.voiceId ? null : current,
          );
        }
      }
    },
    [
      clearTimers,
      isBrowserSupported,
      isPiperCapable,
      language,
      playWavBlob,
      refreshStoredPiperVoices,
      storedPiperVoices,
      unlockAudioElement,
    ],
  );

  const speakWithKokoro = useCallback(
    async (noteId: string, rawText: string) => {
      if (!isKokoroCapable) {
        onNoticeRef.current?.(
          'O Kokoro TTS não é suportado neste navegador.',
        );
        return;
      }

      const chunks = splitTextIntoSpeechChunks(
        rawText,
        MAX_KOKORO_CHUNK_LENGTH,
      ).filter(hasSpeakableCharacters);

      if (chunks.length === 0) {
        onNoticeRef.current?.(
          'Esta nota não possui texto para ler em voz alta.',
        );
        return;
      }

      unlockAudioElement();

      const sessionId = sessionIdRef.current + 1;
      sessionIdRef.current = sessionId;
      clearTimers();
      activeUtteranceRef.current = null;
      if (isBrowserSupported) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // Ignora falha ao cancelar fala anterior
        }
      }

      const voiceInfo = getKokoroVoiceForLanguage(language, kokoroVoice);
      const isAlreadyCached = isKokoroStored;
      let announcedDownload = false;
      const targetSpeed = rateRef.current;

      setSpeakingNoteId(noteId);
      setPreparingNoteId(noteId);

      const handleProgress = ({ percent }: { percent: number }) => {
        if (sessionIdRef.current !== sessionId) {
          return;
        }
        setKokoroDownloadPercent(percent);
        if (!announcedDownload && !isAlreadyCached) {
          announcedDownload = true;
          onNoticeRef.current?.(
            `Baixando Kokoro TTS (${voiceInfo.approxSizeLabel}) pela primeira vez...`,
          );
        }
      };

      try {
        let nextChunkPromise: Promise<Blob | null> | null =
          synthesizeKokoroChunk(
            language,
            kokoroVoice,
            chunks[0],
            targetSpeed,
            handleProgress,
          );

        for (let i = 0; i < chunks.length; i += 1) {
          if (sessionIdRef.current !== sessionId) {
            return;
          }

          const wavBlob = await nextChunkPromise;
          if (sessionIdRef.current !== sessionId) {
            return;
          }

          if (i === 0) {
            setKokoroDownloadPercent(null);
            setPreparingNoteId(null);
            if (!isAlreadyCached) {
              void refreshKokoroStored();
            }
          }

          if (i + 1 < chunks.length) {
            nextChunkPromise = synthesizeKokoroChunk(
              language,
              kokoroVoice,
              chunks[i + 1],
              targetSpeed,
              handleProgress,
            );
          } else {
            nextChunkPromise = null;
          }

          if (!wavBlob) {
            continue;
          }

          await playWavBlob(wavBlob, sessionId, 1);
        }
      } catch (err) {
        if (sessionIdRef.current !== sessionId) {
          return;
        }
        const message =
          err instanceof Error && err.message
            ? err.message
            : 'Não foi possível gerar a voz do Kokoro para esta nota.';
        onNoticeRef.current?.(message);
      } finally {
        if (sessionIdRef.current === sessionId) {
          setPreparingNoteId(null);
          setSpeakingNoteId(null);
          setKokoroDownloadPercent(null);
        }
      }
    },
    [
      clearTimers,
      isBrowserSupported,
      isKokoroCapable,
      isKokoroStored,
      kokoroVoice,
      language,
      playWavBlob,
      refreshKokoroStored,
      unlockAudioElement,
    ],
  );

  const speakNote = useCallback(
    (noteId: string, rawText: string, options?: { wasMicActive?: boolean }) => {
      if (engine === 'piper') {
        void speakWithPiper(noteId, rawText);
        return;
      }
      if (engine === 'kokoro') {
        void speakWithKokoro(noteId, rawText);
        return;
      }
      speakWithBrowser(noteId, rawText, options);
    },
    [engine, speakWithBrowser, speakWithKokoro, speakWithPiper],
  );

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

  const preloadKokoroForLanguage = useCallback(async () => {
    if (!isKokoroCapable) {
      onNoticeRef.current?.(
        'O Kokoro TTS não é suportado neste navegador.',
      );
      return false;
    }
    try {
      setKokoroDownloadPercent(0);
      await preloadKokoroModel(language, kokoroVoice, ({ percent }) => {
        setKokoroDownloadPercent(percent);
      });
      await refreshKokoroStored();
      onNoticeRef.current?.('Kokoro TTS pronto para usar.');
      return true;
    } catch (err) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Não foi possível baixar o modelo Kokoro.';
      onNoticeRef.current?.(message);
      return false;
    } finally {
      setKokoroDownloadPercent(null);
    }
  }, [isKokoroCapable, kokoroVoice, language, refreshKokoroStored]);

  const clearKokoroCache = useCallback(async () => {
    if (!isKokoroCacheSupported()) {
      return;
    }
    if (engine === 'kokoro' && speakingNoteId) {
      stopSpeaking();
    }
    await removeStoredKokoroModel();
    await refreshKokoroStored();
    onNoticeRef.current?.('Modelo Kokoro removido do navegador.');
  }, [engine, refreshKokoroStored, speakingNoteId, stopSpeaking]);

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
    isKokoroCacheSupported: isKokoroCacheSupported(),
    speakingNoteId,
    preparingNoteId,
    piperDownloadProgress,
    storedPiperVoices,
    kokoroDownloadPercent,
    isKokoroStored,
    preloadPiperForLanguage,
    clearPiperForLanguage,
    preloadKokoroForLanguage,
    clearKokoroCache,
    speakNote,
    stopSpeaking,
    toggleSpeakNote,
  };
}
