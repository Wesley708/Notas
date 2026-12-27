import { useCallback, useEffect, useRef, useState } from 'react';
import { SpeechLanguage } from '../types/note';

interface UseSpeechSynthesisOptions {
  language: SpeechLanguage;
  rate?: number;
  onNotice?: (message: string) => void;
}

const MAX_CHUNK_LENGTH = 160;
const DESKTOP_KEEPALIVE_MS = 10000;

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

    // Prioriza pausa natural em pontuação forte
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

    // Depois prioriza vírgula, ponto e vírgula, dois pontos ou travessão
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

    // Por fim, quebra no último espaço disponível para não cortar palavras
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
  maxLength = MAX_CHUNK_LENGTH,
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
  onNotice,
}: UseSpeechSynthesisOptions) {
  const isSupported =
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof SpeechSynthesisUtterance !== 'undefined';

  const [speakingNoteId, setSpeakingNoteId] = useState<string | null>(null);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>(() =>
    isSupported ? window.speechSynthesis.getVoices() : [],
  );

  const activeUtteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const sessionIdRef = useRef(0);
  const startTimerRef = useRef<number | null>(null);
  const handoffRetryTimerRef = useRef<number | null>(null);
  const keepAliveTimerRef = useRef<number | null>(null);
  const onNoticeRef = useRef(onNotice);
  useEffect(() => {
    onNoticeRef.current = onNotice;
  }, [onNotice]);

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

  useEffect(() => {
    if (!isSupported) {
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
  }, [isSupported]);

  const stopSpeaking = useCallback(() => {
    sessionIdRef.current += 1;
    clearTimers();
    activeUtteranceRef.current = null;
    if (isSupported) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignora erro caso o motor de fala já esteja parado
      }
    }
    setSpeakingNoteId(null);
  }, [clearTimers, isSupported]);

  const speakNote = useCallback(
    (noteId: string, rawText: string, options?: { wasMicActive?: boolean }) => {
      if (!isSupported) {
        onNoticeRef.current?.(
          'A leitura em voz alta não é suportada neste navegador.',
        );
        return;
      }

      const chunks = splitTextIntoSpeechChunks(rawText);
      if (chunks.length === 0) {
        onNoticeRef.current?.(
          'Esta nota não possui texto para ler em voz alta.',
        );
        return;
      }

      const sessionId = sessionIdRef.current + 1;
      sessionIdRef.current = sessionId;
      clearTimers();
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
      const clampedRate = Math.min(2, Math.max(0.5, rate));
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
          if (
            index === 0 &&
            wasMicActive &&
            !retriedAfterMicHandoff
          ) {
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

          // Se o microfone em espera estava fechando no celular e o áudio não
          // iniciou em 360ms, tenta uma vez mais após o foco de áudio liberar.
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
        // Evita que um cancel() assíncrono no Chrome/Android cancele a nova fala
        startTimerRef.current = window.setTimeout(() => {
          startTimerRef.current = null;
          speakChunk(0);
        }, 60);
      } else {
        speakChunk(0);
      }
    },
    [clearTimers, isSupported, language, rate, voices],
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

  useEffect(() => {
    return () => {
      sessionIdRef.current += 1;
      clearTimers();
      activeUtteranceRef.current = null;
      if (isSupported) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // Ignora falha na desmontagem
        }
      }
    };
  }, [clearTimers, isSupported]);

  return {
    isSupported,
    speakingNoteId,
    speakNote,
    stopSpeaking,
    toggleSpeakNote,
  };
}
