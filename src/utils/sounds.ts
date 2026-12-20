export type FeedbackSoundType = 'start' | 'save' | 'cancel';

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

/**
 * Gera bipes curtos e discretos estilo WhatsApp usando apenas osciladores
 * da Web Audio API (sem nenhum arquivo MP3 externo).
 */
export function playFeedbackSound(
  type: FeedbackSoundType,
  enabled: boolean,
): void {
  if (!enabled) {
    return;
  }

  const AudioCtx = getAudioContextCtor();
  if (!AudioCtx) {
    return;
  }

  try {
    const ctx = new AudioCtx();
    const startTone = () => {
      const now = ctx.currentTime;
      const oscillator = ctx.createOscillator();
      const gainNode = ctx.createGain();

      oscillator.type = 'sine';
      oscillator.connect(gainNode);
      gainNode.connect(ctx.destination);

      if (type === 'start') {
        oscillator.frequency.setValueAtTime(520, now);
        oscillator.frequency.exponentialRampToValueAtTime(760, now + 0.085);
        gainNode.gain.setValueAtTime(0.001, now);
        gainNode.gain.linearRampToValueAtTime(0.07, now + 0.015);
        gainNode.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
        oscillator.start(now);
        oscillator.stop(now + 0.12);
      } else if (type === 'save') {
        oscillator.frequency.setValueAtTime(640, now);
        oscillator.frequency.setValueAtTime(860, now + 0.065);
        gainNode.gain.setValueAtTime(0.001, now);
        gainNode.gain.linearRampToValueAtTime(0.065, now + 0.012);
        gainNode.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
        oscillator.start(now);
        oscillator.stop(now + 0.16);
      } else {
        oscillator.frequency.setValueAtTime(420, now);
        oscillator.frequency.exponentialRampToValueAtTime(280, now + 0.095);
        gainNode.gain.setValueAtTime(0.001, now);
        gainNode.gain.linearRampToValueAtTime(0.055, now + 0.012);
        gainNode.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
        oscillator.start(now);
        oscillator.stop(now + 0.12);
      }

      oscillator.onended = () => {
        if (ctx.state !== 'closed') {
          void ctx.close().catch(() => {
            // Ignora falha caso já tenha sido encerrado
          });
        }
      };
    };

    if (ctx.state === 'suspended') {
      void ctx
        .resume()
        .then(startTone)
        .catch(() => {
          void ctx.close().catch(() => {});
        });
    } else {
      startTone();
    }
  } catch {
    // Falhas de áudio não devem interromper o fluxo de notas
  }
}
