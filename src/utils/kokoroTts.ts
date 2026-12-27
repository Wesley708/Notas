import type { KokoroTTS as KokoroTTSClass } from 'kokoro-js';
import { KokoroPtVoice, SpeechLanguage } from '../types/note';
import { phonemizeTextForKokoro } from './kokoroPhonemizer';
import {
  hasSpeakableCharacters,
  normalizePiperChunkText,
} from './piperTts';

export const KOKORO_MODEL_ID = 'onnx-community/Kokoro-82M-v1.0-ONNX';
const KOKORO_CACHE_NAME = 'transformers-cache';
const KOKORO_VOICES_CACHE_NAME = 'kokoro-voices';
const PREDICT_TIMEOUT_MS = 60000;

export interface KokoroVoiceInfo {
  voiceId: string;
  label: string;
  approxSizeLabel: string;
}

export type KokoroProgressHandler = (progress: {
  voiceId: string;
  percent: number;
}) => void;

type KokoroModule = typeof import('kokoro-js');

let kokoroModulePromise: Promise<KokoroModule> | null = null;
let ttsInstancePromise: Promise<KokoroTTSClass> | null = null;
let activeProgressHandler: KokoroProgressHandler | null = null;
let activeProgressVoiceId = 'pf_dora';
let inferenceQueue: Promise<unknown> = Promise.resolve();

export function getKokoroVoiceForLanguage(
  language: SpeechLanguage,
  ptVoice: KokoroPtVoice = 'pf_dora',
): KokoroVoiceInfo {
  if (language === 'en-US') {
    return {
      voiceId: 'af_heart',
      label: 'Heart (af_heart) · English (US)',
      approxSizeLabel: '~92 MB',
    };
  }
  if (language === 'es-ES') {
    return {
      voiceId: 'ef_dora',
      label: 'Dora (ef_dora) · Español (ES)',
      approxSizeLabel: '~92 MB',
    };
  }
  if (ptVoice === 'pm_alex') {
    return {
      voiceId: 'pm_alex',
      label: 'Alex (pm_alex) · Português (BR)',
      approxSizeLabel: '~92 MB',
    };
  }
  return {
    voiceId: 'pf_dora',
    label: 'Dora (pf_dora) · Português (BR)',
    approxSizeLabel: '~92 MB',
  };
}

export function isKokoroSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof WebAssembly !== 'undefined' &&
    typeof Audio !== 'undefined'
  );
}

export function isKokoroCacheSupported(): boolean {
  return typeof caches !== 'undefined';
}

async function loadKokoroModule(): Promise<KokoroModule> {
  if (!kokoroModulePromise) {
    kokoroModulePromise = import('kokoro-js');
  }
  return kokoroModulePromise;
}

export async function isKokoroModelStored(): Promise<boolean> {
  if (!isKokoroCacheSupported()) {
    return false;
  }
  try {
    const cache = await caches.open(KOKORO_CACHE_NAME);
    const keys = await cache.keys();
    return keys.some(
      (req) =>
        req.url.includes('Kokoro-82M-v1.0-ONNX') && req.url.endsWith('.onnx'),
    );
  } catch {
    return false;
  }
}

export async function removeStoredKokoroModel(): Promise<void> {
  if (isKokoroCacheSupported()) {
    try {
      const cache = await caches.open(KOKORO_CACHE_NAME);
      const keys = await cache.keys();
      await Promise.all(
        keys
          .filter((req) => req.url.includes('Kokoro-82M-v1.0-ONNX'))
          .map((req) => cache.delete(req)),
      );
    } catch {
      // Ignora falha ao limpar cache de modelo
    }
    try {
      await caches.delete(KOKORO_VOICES_CACHE_NAME);
    } catch {
      // Ignora falha ao limpar cache de vozes
    }
  }
  ttsInstancePromise = null;
}

interface RawTransformersProgress {
  status?: string;
  file?: string;
  progress?: number;
  loaded?: number;
  total?: number;
}

function handleTransformersProgress(event: RawTransformersProgress): void {
  if (!activeProgressHandler || event.status !== 'progress') {
    return;
  }
  if (event.file && !event.file.endsWith('.onnx')) {
    return;
  }
  let percent = 0;
  if (typeof event.progress === 'number' && Number.isFinite(event.progress)) {
    percent = Math.round(event.progress);
  } else if (
    typeof event.loaded === 'number' &&
    typeof event.total === 'number' &&
    event.total > 0
  ) {
    percent = Math.round((event.loaded / event.total) * 100);
  }
  activeProgressHandler({
    voiceId: activeProgressVoiceId,
    percent: Math.min(100, Math.max(0, percent)),
  });
}

export async function ensureKokoroInstance(
  voiceId: string,
  onProgress?: KokoroProgressHandler,
): Promise<KokoroTTSClass> {
  if (!isKokoroSupported()) {
    throw new Error('Este navegador não suporta o Kokoro TTS.');
  }

  activeProgressVoiceId = voiceId;
  activeProgressHandler = onProgress ?? null;

  if (ttsInstancePromise) {
    return ttsInstancePromise;
  }

  const cached = await isKokoroModelStored();
  if (
    !cached &&
    typeof navigator !== 'undefined' &&
    navigator.onLine === false
  ) {
    throw new Error(
      'Sem internet para baixar o Kokoro pela primeira vez. Conecte-se uma vez ou alterne para Piper ou Navegador.',
    );
  }

  const currentPromise = (async () => {
    const mod = await loadKokoroModule();
    return mod.KokoroTTS.from_pretrained(KOKORO_MODEL_ID, {
      dtype: 'q8',
      device: 'wasm',
      progress_callback: (info) =>
        handleTransformersProgress(info as RawTransformersProgress),
    });
  })().catch((error: unknown) => {
    if (ttsInstancePromise === currentPromise) {
      ttsInstancePromise = null;
    }
    throw error;
  });

  ttsInstancePromise = currentPromise;
  return currentPromise;
}

export async function preloadKokoroModel(
  language: SpeechLanguage,
  ptVoice: KokoroPtVoice,
  onProgress?: KokoroProgressHandler,
): Promise<void> {
  const voiceInfo = getKokoroVoiceForLanguage(language, ptVoice);
  const tts = await ensureKokoroInstance(voiceInfo.voiceId, onProgress);
  // Faz pré-carregamento leve do vetor da voz escolhida no Cache Storage
  const warmupPhonemes =
    language === 'en-US'
      ? 'Hello.'
      : phonemizeTextForKokoro('Olá.', language === 'es-ES' ? 'es-ES' : 'pt-BR');
  if (warmupPhonemes) {
    const { input_ids } = tts.tokenizer(warmupPhonemes, { truncation: true });
    await tts.generate_from_ids(input_ids, {
      voice: voiceInfo.voiceId as never,
      speed: 1,
    });
  }
}

export async function synthesizeKokoroChunk(
  language: SpeechLanguage,
  ptVoice: KokoroPtVoice,
  rawChunkText: string,
  speed = 1,
  onProgress?: KokoroProgressHandler,
): Promise<Blob | null> {
  const normalized = normalizePiperChunkText(rawChunkText);
  if (!normalized || !hasSpeakableCharacters(normalized)) {
    return null;
  }

  const voiceInfo = getKokoroVoiceForLanguage(language, ptVoice);
  const clampedSpeed = Math.min(1.75, Math.max(0.75, speed));

  const runTask = async (): Promise<Blob | null> => {
    const tts = await ensureKokoroInstance(voiceInfo.voiceId, onProgress);
    let timerId: number | null = null;

    const synthPromise = (async () => {
      if (language === 'en-US') {
        const audio = await tts.generate(normalized, {
          voice: voiceInfo.voiceId as never,
          speed: clampedSpeed,
        });
        return audio.toBlob();
      }

      const phonemes = phonemizeTextForKokoro(normalized, language);
      if (!phonemes) {
        return null;
      }
      const { input_ids } = tts.tokenizer(phonemes, { truncation: true });
      const audio = await tts.generate_from_ids(input_ids, {
        voice: voiceInfo.voiceId as never,
        speed: clampedSpeed,
      });
      return audio.toBlob();
    })();

    try {
      return await Promise.race([
        synthPromise,
        new Promise<never>((_, reject) => {
          timerId = window.setTimeout(() => {
            reject(
              new Error(
                'O Kokoro demorou demais neste aparelho. Tente o modo Piper ou Navegador.',
              ),
            );
          }, PREDICT_TIMEOUT_MS);
        }),
      ]);
    } finally {
      if (timerId !== null) {
        window.clearTimeout(timerId);
      }
    }
  };

  const next = inferenceQueue.then(runTask, runTask);
  inferenceQueue = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}
