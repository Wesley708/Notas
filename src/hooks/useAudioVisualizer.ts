import { useCallback, useEffect, useRef, useState } from 'react';

const BAR_COUNT = 24;
const IDLE_LEVELS = Array.from({ length: BAR_COUNT }, () => 0.16);

interface AudioContextConstructor {
  new (): AudioContext;
}

function getAudioContextCtor(): AudioContextConstructor | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const win = window as Window & {
    AudioContext?: AudioContextConstructor;
    webkitAudioContext?: AudioContextConstructor;
  };
  return win.AudioContext || win.webkitAudioContext || null;
}

function isMobileAudioDevice(): boolean {
  if (typeof navigator === 'undefined') {
    return false;
  }
  const ua = navigator.userAgent || '';
  if (/Android|iPhone|iPad|iPod|Mobile/i.test(ua)) {
    return true;
  }
  return navigator.maxTouchPoints > 1 && /Macintosh/i.test(ua);
}

export interface UseAudioVisualizerReturn {
  levels: number[];
  isFallback: boolean;
}

export function useAudioVisualizer(active: boolean): UseAudioVisualizerReturn {
  const [levels, setLevels] = useState<number[]>(IDLE_LEVELS);
  const [isFallback, setIsFallback] = useState(false);

  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number | null>(null);
  const activeSessionRef = useRef(0);

  const releaseHardware = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    analyserRef.current = null;

    if (streamRef.current) {
      try {
        streamRef.current.getTracks().forEach((track) => {
          track.stop();
        });
      } catch {
        // Ignora erro caso a track já tenha sido encerrada
      }
      streamRef.current = null;
    }

    if (audioCtxRef.current) {
      const ctx = audioCtxRef.current;
      audioCtxRef.current = null;
      if (ctx.state !== 'closed') {
        void ctx.close().catch(() => {
          // Ignora falha ao fechar AudioContext já encerrado
        });
      }
    }
  }, []);

  useEffect(() => {
    const sessionId = activeSessionRef.current + 1;
    activeSessionRef.current = sessionId;

    if (!active) {
      releaseHardware();
      setIsFallback(false);
      setLevels(IDLE_LEVELS);
      return;
    }

    let cancelled = false;
    let startDelayTimer: number | null = null;

    const startFallbackAnimation = () => {
      setIsFallback(true);
      let lastTick = 0;

      const animateFallback = (time: number) => {
        if (cancelled || activeSessionRef.current !== sessionId) {
          return;
        }
        // Atualização suave (~14 fps) para não pesar na CPU
        if (time - lastTick > 70) {
          lastTick = time;
          const phase = time / 240;
          const next = Array.from({ length: BAR_COUNT }, (_, idx) => {
            const waveA = Math.sin(phase + idx * 0.55) * 0.28;
            const waveB = Math.cos(phase * 0.7 - idx * 0.35) * 0.16;
            return Math.min(0.82, Math.max(0.14, 0.42 + waveA + waveB));
          });
          setLevels(next);
        }
        rafRef.current = window.requestAnimationFrame(animateFallback);
      };

      rafRef.current = window.requestAnimationFrame(animateFallback);
    };

    const startRealAudio = async () => {
      const AudioCtx = getAudioContextCtor();
      if (
        !AudioCtx ||
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function'
      ) {
        startFallbackAnimation();
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
        });

        // Se o usuário parou/cancelou enquanto aguardava permissão, desliga imediatamente o microfone
        if (cancelled || activeSessionRef.current !== sessionId) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }

        const audioCtx = new AudioCtx();
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 64;
        analyser.smoothingTimeConstant = 0.75;

        const source = audioCtx.createMediaStreamSource(stream);
        source.connect(analyser);

        streamRef.current = stream;
        audioCtxRef.current = audioCtx;
        analyserRef.current = analyser;
        setIsFallback(false);

        const dataArray = new Uint8Array(analyser.frequencyBinCount);
        let lastTick = 0;

        const sample = (time: number) => {
          if (
            cancelled ||
            activeSessionRef.current !== sessionId ||
            !analyserRef.current
          ) {
            return;
          }
          if (time - lastTick > 45) {
            lastTick = time;
            analyserRef.current.getByteFrequencyData(dataArray);
            const next = Array.from({ length: BAR_COUNT }, (_, idx) => {
              // Mapeia simetricamente o espectro para ficar com aspecto natural de ondas de voz
              const mirroredIdx =
                idx < BAR_COUNT / 2 ? BAR_COUNT / 2 - 1 - idx : idx - BAR_COUNT / 2;
              const binIdx = Math.min(
                dataArray.length - 1,
                Math.floor((mirroredIdx / (BAR_COUNT / 2)) * (dataArray.length * 0.75)),
              );
              const normalized = (dataArray[binIdx] ?? 0) / 255;
              return Math.min(1, Math.max(0.14, normalized * 1.15 + 0.1));
            });
            setLevels(next);
          }
          rafRef.current = window.requestAnimationFrame(sample);
        };

        rafRef.current = window.requestAnimationFrame(sample);
      } catch {
        // Caso o microfone esteja ocupado ou haja conflito no SO, anima suavemente sem afetar a transcrição
        if (!cancelled && activeSessionRef.current === sessionId) {
          startFallbackAnimation();
        }
      }
    };

    // No Android/iOS, o microfone é exclusivo: abrir getUserMedia em paralelo
    // derruba o SpeechRecognition. Usa a animação suave para manter a voz estável.
    if (isMobileAudioDevice()) {
      startFallbackAnimation();
      return () => {
        cancelled = true;
        releaseHardware();
      };
    }

    // Aguarda a Web Speech API assumir o microfone antes de abrir captura paralela
    // (evita conflito no PipeWire/PulseAudio do Ubuntu e evita chamada extra se falhar permissão)
    startDelayTimer = window.setTimeout(() => {
      startDelayTimer = null;
      if (!cancelled && activeSessionRef.current === sessionId) {
        void startRealAudio();
      }
    }, 250);

    return () => {
      cancelled = true;
      if (startDelayTimer !== null) {
        window.clearTimeout(startDelayTimer);
        startDelayTimer = null;
      }
      releaseHardware();
    };
  }, [active, releaseHardware]);

  useEffect(() => {
    return () => {
      releaseHardware();
    };
  }, [releaseHardware]);

  return { levels, isFallback };
}
