import { useCallback, useEffect, useRef, useState } from 'react';
import { SpeechLanguage } from '../types/note';
import {
  extractVoiceEndCommand,
  formatSpeechText,
  joinSpeechSegments,
  VoiceEndCommand,
} from '../utils/speechFormat';

// Tipagens locais para compatibilidade com Chrome/Brave/Edge sem depender de lib externa
interface SpeechRecognitionAlternativeLike {
  readonly transcript: string;
  readonly confidence: number;
}

interface SpeechRecognitionResultLike {
  readonly isFinal: boolean;
  readonly length: number;
  readonly [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionResultListLike {
  readonly length: number;
  readonly [index: number]: SpeechRecognitionResultLike;
}

interface SpeechRecognitionEventLike extends Event {
  readonly resultIndex: number;
  readonly results: SpeechRecognitionResultListLike;
}

interface SpeechRecognitionErrorEventLike extends Event {
  readonly error: string;
  readonly message?: string;
}

interface SpeechRecognitionLike extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

interface WindowWithSpeech extends Window {
  SpeechRecognition?: SpeechRecognitionConstructor;
  webkitSpeechRecognition?: SpeechRecognitionConstructor;
}

function isAndroidDevice(): boolean {
  if (typeof navigator === 'undefined') {
    return false;
  }
  return /Android/i.test(navigator.userAgent || '');
}

function getSpeechRecognitionCtor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const win = window as WindowWithSpeech;
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

export interface UseSpeechRecognitionOptions {
  language: SpeechLanguage;
  onNotice: (message: string) => void;
  onVoiceCommand?: (
    command: VoiceEndCommand,
    text: string,
    durationSec: number,
  ) => void;
}

export interface UseSpeechRecognitionReturn {
  isSupported: boolean;
  isRecording: boolean;
  isPaused: boolean;
  committedText: string;
  sessionFinalText: string;
  interimText: string;
  finalText: string;
  startedAt: number | null;
  start: () => boolean;
  pause: () => void;
  resume: () => boolean;
  stop: () => { text: string; durationSec: number };
  cancel: () => void;
  resetBuffers: () => void;
  setDraftText: (text: string) => void;
  deleteLastWord: () => boolean;
}

const RESTART_DELAY_MS = 150;
const ANDROID_RESTART_DELAY_MS = 220;
const RAPID_END_THRESHOLD_MS = 450;
const MAX_CONSECUTIVE_RAPID_ENDS = 4;

export function useSpeechRecognition({
  language,
  onNotice,
  onVoiceCommand,
}: UseSpeechRecognitionOptions): UseSpeechRecognitionReturn {
  const [isSupported] = useState<boolean>(
    () => getSpeechRecognitionCtor() !== null,
  );
  const [isRecording, setIsRecording] = useState(false);
  const [isPaused, setIsPaused] = useState(false);

  // Os 3 buffers separados impedem duplicação de palavras em reinícios do Chrome/Ubuntu
  const [committedText, setCommittedText] = useState('');
  const [sessionFinalText, setSessionFinalText] = useState('');
  const [interimText, setInterimText] = useState('');
  const [startedAt, setStartedAt] = useState<number | null>(null);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const isRecordingRef = useRef(false);
  const isPausedRef = useRef(false);
  const committedRef = useRef('');
  const sessionFinalRef = useRef('');
  const sessionFinalByIndexRef = useRef<Map<number, string>>(new Map());
  const interimRef = useRef('');
  const languageRef = useRef<SpeechLanguage>(language);
  const startedAtRef = useRef<number | null>(null);
  const accumulatedMsRef = useRef(0);
  const activeSegmentStartRef = useRef<number | null>(null);
  const restartTimerRef = useRef<number | null>(null);
  const softRestartTimerRef = useRef<number | null>(null);
  const blockActiveResultsRef = useRef(false);
  const blockRestartRef = useRef(false);
  const lastStartTimeRef = useRef<number>(0);
  const rapidEndCountRef = useRef<number>(0);
  const hasShownNoSpeechRef = useRef(false);
  const onNoticeRef = useRef(onNotice);
  const onVoiceCommandRef = useRef(onVoiceCommand);

  useEffect(() => {
    onNoticeRef.current = onNotice;
  }, [onNotice]);

  useEffect(() => {
    onVoiceCommandRef.current = onVoiceCommand;
  }, [onVoiceCommand]);

  useEffect(() => {
    languageRef.current = language;
    if (recognitionRef.current) {
      recognitionRef.current.lang = language;
    }
  }, [language]);

  const clearRestartTimer = useCallback(() => {
    if (restartTimerRef.current !== null) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
    if (softRestartTimerRef.current !== null) {
      window.clearTimeout(softRestartTimerRef.current);
      softRestartTimerRef.current = null;
    }
  }, []);

  const syncBuffersToState = useCallback(() => {
    setCommittedText(committedRef.current);
    setSessionFinalText(sessionFinalRef.current);
    setInterimText(interimRef.current);
  }, []);

  const resetBuffers = useCallback(() => {
    committedRef.current = '';
    sessionFinalRef.current = '';
    sessionFinalByIndexRef.current.clear();
    interimRef.current = '';
    startedAtRef.current = null;
    accumulatedMsRef.current = 0;
    activeSegmentStartRef.current = null;
    isPausedRef.current = false;
    setIsPaused(false);
    setStartedAt(null);
    syncBuffersToState();
  }, [syncBuffersToState]);

  const setDraftText = useCallback(
    (text: string) => {
      committedRef.current = text;
      sessionFinalRef.current = '';
      sessionFinalByIndexRef.current.clear();
      interimRef.current = '';
      syncBuffersToState();
    },
    [syncBuffersToState],
  );

  const detachRecognition = useCallback((instance: SpeechRecognitionLike | null) => {
    if (!instance) return;
    instance.onresult = null;
    instance.onerror = null;
    instance.onend = null;
  }, []);

  const deleteLastWord = useCallback((): boolean => {
    const full = joinSpeechSegments(
      joinSpeechSegments(committedRef.current, sessionFinalRef.current),
      interimRef.current,
    );
    if (!full) {
      return false;
    }

    const nextText = full.replace(/\s*\S+\s*$/, '').trim();
    const hadVolatileText =
      sessionFinalRef.current.trim().length > 0 ||
      interimRef.current.trim().length > 0 ||
      sessionFinalByIndexRef.current.size > 0;

    committedRef.current = nextText;
    sessionFinalRef.current = '';
    sessionFinalByIndexRef.current.clear();
    interimRef.current = '';
    syncBuffersToState();

    // Reinicia discretamente a instância de reconhecimento quando havia texto recente
    // para que o navegador não reenvie a palavra apagada no próximo evento onresult
    if (
      isRecordingRef.current &&
      !isPausedRef.current &&
      (hadVolatileText || blockActiveResultsRef.current)
    ) {
      blockActiveResultsRef.current = true;
      if (softRestartTimerRef.current !== null) {
        window.clearTimeout(softRestartTimerRef.current);
      }
      softRestartTimerRef.current = window.setTimeout(() => {
        softRestartTimerRef.current = null;
        if (!isRecordingRef.current || isPausedRef.current) {
          blockActiveResultsRef.current = false;
          return;
        }
        const stale = recognitionRef.current;
        recognitionRef.current = null;
        if (stale) {
          detachRecognition(stale);
          try {
            stale.abort();
          } catch {
            // Ignora erro caso já encerrado
          }
        }
        blockActiveResultsRef.current = false;
        startCycleRef.current();
      }, 220);
    }

    return true;
  }, [detachRecognition, syncBuffersToState]);

  const stopInternal = useCallback(
    (shouldAbort: boolean) => {
      clearRestartTimer();
      blockActiveResultsRef.current = false;
      isRecordingRef.current = false;
      blockRestartRef.current = true;
      setIsRecording(false);

      const instance = recognitionRef.current;
      recognitionRef.current = null;
      if (instance) {
        detachRecognition(instance);
        try {
          if (shouldAbort) {
            instance.abort();
          } else {
            instance.stop();
          }
        } catch {
          // Ignora erro caso a instância já tenha sido finalizada pelo navegador
        }
      }
    },
    [clearRestartTimer, detachRecognition],
  );

  const startCycleRef = useRef<() => boolean>(() => false);

  const startCycle = useCallback((): boolean => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      onNoticeRef.current(
        'Reconhecimento de voz não suportado neste navegador. Use Chrome, Brave ou Edge — notas por texto continuam funcionando normalmente.',
      );
      return false;
    }

    clearRestartTimer();

    // Garante que nenhuma instância antiga fique pendurada ouvindo em paralelo
    if (recognitionRef.current) {
      const previous = recognitionRef.current;
      recognitionRef.current = null;
      detachRecognition(previous);
      try {
        previous.abort();
      } catch {
        // Ignora erro ao descartar sessão anterior
      }
    }

    const isAndroid = isAndroidDevice();
    const recognition = new Ctor();
    recognition.lang = languageRef.current;
    // No Chrome Android, continuous=true costuma travar ou duplicar frases.
    // Usar continuous=false com reinício automático mantém o microfone estável.
    recognition.continuous = !isAndroid;
    recognition.interimResults = true;

    recognition.onresult = (event: SpeechRecognitionEventLike) => {
      if (blockActiveResultsRef.current) {
        return;
      }
      hasShownNoSpeechRef.current = false;
      rapidEndCountRef.current = 0;

      let nextInterim = '';
      let finalUpdated = false;

      // Percorre estritamente a partir de event.resultIndex para evitar duplicatas
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        if (!result || result.length === 0) {
          continue;
        }
        const transcript = result[0]?.transcript ?? '';
        if (!transcript) {
          continue;
        }
        if (result.isFinal) {
          sessionFinalByIndexRef.current.set(i, transcript.trim());
          finalUpdated = true;
        } else {
          nextInterim = joinSpeechSegments(nextInterim, transcript);
        }
      }

      if (finalUpdated) {
        const orderedFinal = Array.from(sessionFinalByIndexRef.current.entries())
          .sort(([a], [b]) => a - b)
          .map(([, text]) => text)
          .filter(Boolean)
          .join(' ');
        sessionFinalRef.current = orderedFinal;

        if (onVoiceCommandRef.current) {
          const combinedRaw = joinSpeechSegments(
            committedRef.current,
            orderedFinal,
          );
          const { command, cleanedText } = extractVoiceEndCommand(
            combinedRaw,
            languageRef.current,
          );
          if (command) {
            let totalMs = accumulatedMsRef.current;
            if (activeSegmentStartRef.current !== null) {
              totalMs += Date.now() - activeSegmentStartRef.current;
            }
            const formatted = formatSpeechText(
              cleanedText,
              languageRef.current,
            );
            const durationSec = formatted
              ? Math.max(1, Math.round(totalMs / 1000))
              : 0;
            blockActiveResultsRef.current = true;
            stopInternal(true);
            resetBuffers();
            onVoiceCommandRef.current(command, formatted, durationSec);
            return;
          }
        }
      }

      interimRef.current = nextInterim;
      syncBuffersToState();
    };

    recognition.onerror = (event: SpeechRecognitionErrorEventLike) => {
      const code = event.error;

      if (code === 'no-speech') {
        if (!hasShownNoSpeechRef.current && isRecordingRef.current) {
          hasShownNoSpeechRef.current = true;
          onNoticeRef.current('Nenhuma fala detectada. Continue falando quando quiser.');
        }
        return;
      }

      const haltRecordingState = () => {
        clearRestartTimer();
        blockRestartRef.current = true;
        isRecordingRef.current = false;
        isPausedRef.current = false;
        if (activeSegmentStartRef.current !== null) {
          accumulatedMsRef.current += Date.now() - activeSegmentStartRef.current;
          activeSegmentStartRef.current = null;
        }
        setIsRecording(false);
        setIsPaused(false);
      };

      if (code === 'aborted') {
        // Em cancelamentos intencionais não exibimos erro nem tentamos reiniciar
        if (!isRecordingRef.current) {
          return;
        }
        haltRecordingState();
        return;
      }

      if (code === 'not-allowed' || code === 'service-not-allowed') {
        haltRecordingState();
        onNoticeRef.current(
          'Permissão do microfone negada. Libere no ícone de permissões do navegador ou abra o app em nova aba e tente novamente.',
        );
        return;
      }

      if (code === 'audio-capture') {
        haltRecordingState();
        onNoticeRef.current(
          'Nenhum microfone disponível ou em uso por outro app. Verifique seu dispositivo de áudio.',
        );
        return;
      }

      if (code === 'network') {
        haltRecordingState();
        onNoticeRef.current(
          'Erro de rede na transcrição de voz. Verifique sua conexão ou use nota por texto.',
        );
        return;
      }

      haltRecordingState();
      onNoticeRef.current(
        'Não foi possível continuar o reconhecimento de voz. Tente novamente.',
      );
    };

    recognition.onend = () => {
      // Consolida o trecho final da sessão atual dentro de committedText
      if (sessionFinalRef.current.trim()) {
        committedRef.current = formatSpeechText(
          joinSpeechSegments(committedRef.current, sessionFinalRef.current),
          languageRef.current,
        );
        sessionFinalRef.current = '';
      }
      sessionFinalByIndexRef.current.clear();
      interimRef.current = '';
      syncBuffersToState();

      if (recognitionRef.current === recognition) {
        recognitionRef.current = null;
      }
      detachRecognition(recognition);

      if (!isRecordingRef.current || blockRestartRef.current) {
        return;
      }

      // Proteção contra loop infinito caso o navegador encerre repetidamente rápido demais
      const elapsed = Date.now() - lastStartTimeRef.current;
      if (elapsed < RAPID_END_THRESHOLD_MS) {
        rapidEndCountRef.current += 1;
        if (rapidEndCountRef.current >= MAX_CONSECUTIVE_RAPID_ENDS) {
          isRecordingRef.current = false;
          blockRestartRef.current = true;
          setIsRecording(false);
          onNoticeRef.current(
            'A escuta foi pausada automaticamente após falhas repetidas. Toque no microfone para tentar de novo.',
          );
          return;
        }
      } else {
        rapidEndCountRef.current = 0;
      }

      const restartDelay = isAndroid ? ANDROID_RESTART_DELAY_MS : RESTART_DELAY_MS;
      restartTimerRef.current = window.setTimeout(() => {
        restartTimerRef.current = null;
        if (!isRecordingRef.current || blockRestartRef.current) {
          return;
        }
        startCycleRef.current();
      }, restartDelay);
    };

    try {
      recognitionRef.current = recognition;
      lastStartTimeRef.current = Date.now();
      recognition.start();
      return true;
    } catch {
      recognitionRef.current = null;
      detachRecognition(recognition);
      blockRestartRef.current = true;
      isRecordingRef.current = false;
      setIsRecording(false);
      onNoticeRef.current(
        'Não foi possível iniciar o microfone agora. Tente novamente.',
      );
      return false;
    }
  }, [clearRestartTimer, detachRecognition, resetBuffers, stopInternal, syncBuffersToState]);

  useEffect(() => {
    startCycleRef.current = startCycle;
  }, [startCycle]);

  const start = useCallback((): boolean => {
    if (!isSupported) {
      onNoticeRef.current(
        'Seu navegador não suporta Web Speech API. Use Chrome, Brave ou Edge — notas por texto continuam funcionando normalmente.',
      );
      return false;
    }

    if (isRecordingRef.current) {
      return true;
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      onNoticeRef.current(
        'Sem conexão com a internet. A transcrição de voz exige rede no navegador — use nota por texto offline.',
      );
      return false;
    }

    resetBuffers();
    blockRestartRef.current = false;
    hasShownNoSpeechRef.current = false;
    rapidEndCountRef.current = 0;
    isRecordingRef.current = true;

    const now = Date.now();
    startedAtRef.current = now;
    accumulatedMsRef.current = 0;
    activeSegmentStartRef.current = now;
    isPausedRef.current = false;
    setIsPaused(false);
    setStartedAt(now);
    setIsRecording(true);

    const ok = startCycle();
    if (!ok) {
      isRecordingRef.current = false;
      startedAtRef.current = null;
      activeSegmentStartRef.current = null;
      setStartedAt(null);
      setIsRecording(false);
    }
    return ok;
  }, [isSupported, resetBuffers, startCycle]);

  const pause = useCallback(() => {
    if (!isRecordingRef.current || isPausedRef.current) {
      return;
    }

    // Consolida e formata tudo o que foi falado antes de pausar
    const consolidatedBeforePause = formatSpeechText(
      joinSpeechSegments(
        joinSpeechSegments(committedRef.current, sessionFinalRef.current),
        interimRef.current,
      ),
      languageRef.current,
    );
    committedRef.current = consolidatedBeforePause;
    sessionFinalRef.current = '';
    sessionFinalByIndexRef.current.clear();
    interimRef.current = '';

    if (activeSegmentStartRef.current !== null) {
      accumulatedMsRef.current += Date.now() - activeSegmentStartRef.current;
      activeSegmentStartRef.current = null;
    }

    stopInternal(false);
    isPausedRef.current = true;
    setIsPaused(true);
    syncBuffersToState();
  }, [stopInternal, syncBuffersToState]);

  const resume = useCallback((): boolean => {
    if (!isPausedRef.current) {
      return start();
    }

    if (!isSupported) {
      onNoticeRef.current(
        'Seu navegador não suporta Web Speech API. Use Chrome, Brave ou Edge — notas por texto continuam funcionando normalmente.',
      );
      return false;
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      onNoticeRef.current(
        'Sem conexão com a internet. A transcrição de voz exige rede no navegador.',
      );
      return false;
    }

    blockRestartRef.current = false;
    hasShownNoSpeechRef.current = false;
    rapidEndCountRef.current = 0;
    isPausedRef.current = false;
    isRecordingRef.current = true;
    activeSegmentStartRef.current = Date.now();
    setIsPaused(false);
    setIsRecording(true);

    const ok = startCycle();
    if (!ok) {
      isRecordingRef.current = false;
      activeSegmentStartRef.current = null;
      isPausedRef.current = true;
      setIsRecording(false);
      setIsPaused(true);
    }
    return ok;
  }, [isSupported, start, startCycle]);

  const stop = useCallback((): { text: string; durationSec: number } => {
    let totalMs = accumulatedMsRef.current;
    if (activeSegmentStartRef.current !== null) {
      totalMs += Date.now() - activeSegmentStartRef.current;
    }
    const durationSec = totalMs > 0 ? Math.max(1, Math.round(totalMs / 1000)) : 0;

    // Consolida e formata tudo o que foi capturado antes de encerrar
    const consolidated = formatSpeechText(
      joinSpeechSegments(
        joinSpeechSegments(committedRef.current, sessionFinalRef.current),
        interimRef.current,
      ),
      languageRef.current,
    );

    stopInternal(false);
    resetBuffers();

    return { text: consolidated, durationSec };
  }, [resetBuffers, stopInternal]);

  const cancel = useCallback(() => {
    stopInternal(true);
    resetBuffers();
  }, [resetBuffers, stopInternal]);

  // Garante encerramento limpo ao desmontar o componente
  useEffect(() => {
    return () => {
      stopInternal(true);
    };
  }, [stopInternal]);

  const finalText = formatSpeechText(
    joinSpeechSegments(committedText, sessionFinalText),
    language,
  );
  const formattedInterimText = (() => {
    if (!interimText) {
      return '';
    }
    if (!finalText) {
      return formatSpeechText(interimText, language);
    }
    const combined = formatSpeechText(
      joinSpeechSegments(finalText, interimText),
      language,
    );
    if (combined.startsWith(finalText)) {
      return combined.slice(finalText.length).replace(/^[ \t]+/, '');
    }
    return formatSpeechText(interimText, language);
  })();

  return {
    isSupported,
    isRecording,
    isPaused,
    committedText,
    sessionFinalText,
    interimText: formattedInterimText,
    finalText,
    startedAt,
    start,
    pause,
    resume,
    stop,
    cancel,
    resetBuffers,
    setDraftText,
    deleteLastWord,
  };
}
