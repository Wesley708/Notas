import type { Progress, TtsSession, VoiceId } from '@mintplex-labs/piper-tts-web';
import { SpeechLanguage } from '../types/note';

export interface PiperVoiceInfo {
  voiceId: VoiceId;
  label: string;
  approxSizeLabel: string;
}

export const PIPER_VOICE_BY_LANGUAGE: Record<SpeechLanguage, PiperVoiceInfo> = {
  'pt-BR': {
    voiceId: 'pt_BR-faber-medium',
    label: 'Faber · Português (BR)',
    approxSizeLabel: '~60 MB',
  },
  'en-US': {
    voiceId: 'en_US-hfc_female-medium',
    label: 'HFC Female · English (US)',
    approxSizeLabel: '~60 MB',
  },
  'es-ES': {
    voiceId: 'es_ES-davefx-medium',
    label: 'Davefx · Español (ES)',
    approxSizeLabel: '~60 MB',
  },
};

export type PiperProgressHandler = (progress: {
  voiceId: VoiceId;
  percent: number;
  loaded: number;
  total: number;
}) => void;

type PiperModule = typeof import('@mintplex-labs/piper-tts-web');

let piperModulePromise: Promise<PiperModule> | null = null;
let loadedVoiceId: VoiceId | null = null;
let activeSessionPromise: Promise<TtsSession> | null = null;
let activeProgressHandler: PiperProgressHandler | null = null;
let inferenceQueue: Promise<unknown> = Promise.resolve();

export function getPiperVoiceForLanguage(
  language: SpeechLanguage,
): PiperVoiceInfo {
  return PIPER_VOICE_BY_LANGUAGE[language] ?? PIPER_VOICE_BY_LANGUAGE['pt-BR'];
}

export function isPiperSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof WebAssembly !== 'undefined' &&
    typeof Audio !== 'undefined'
  );
}

export function isPiperCacheSupported(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    Boolean(navigator.storage) &&
    typeof navigator.storage.getDirectory === 'function'
  );
}

async function loadPiperModule(): Promise<PiperModule> {
  if (!piperModulePromise) {
    piperModulePromise = import('@mintplex-labs/piper-tts-web');
  }
  return piperModulePromise;
}

export async function getStoredPiperVoices(): Promise<VoiceId[]> {
  if (!isPiperCacheSupported()) {
    return [];
  }
  try {
    const mod = await loadPiperModule();
    return await mod.stored();
  } catch {
    return [];
  }
}

export async function isPiperVoiceStored(voiceId: VoiceId): Promise<boolean> {
  const stored = await getStoredPiperVoices();
  return stored.includes(voiceId);
}

export async function removeStoredPiperVoice(voiceId: VoiceId): Promise<void> {
  if (!isPiperCacheSupported()) {
    return;
  }
  const mod = await loadPiperModule();
  await mod.remove(voiceId);
  if (loadedVoiceId === voiceId) {
    mod.TtsSession._instance = null;
    loadedVoiceId = null;
    activeSessionPromise = null;
  }
}

function handleRawProgress(voiceId: VoiceId, event: Progress): void {
  if (!activeProgressHandler) {
    return;
  }
  if (!event.url || event.url.startsWith('tts://')) {
    return;
  }
  if (!event.total || event.total <= 0) {
    return;
  }
  const percent = Math.min(
    100,
    Math.max(0, Math.round((event.loaded / event.total) * 100)),
  );
  activeProgressHandler({
    voiceId,
    percent,
    loaded: event.loaded,
    total: event.total,
  });
}

export async function ensurePiperSession(
  voiceId: VoiceId,
  onProgress?: PiperProgressHandler,
): Promise<TtsSession> {
  if (!isPiperSupported()) {
    throw new Error('Este navegador não suporta a voz neural offline.');
  }

  activeProgressHandler = onProgress ?? null;

  if (activeSessionPromise && loadedVoiceId === voiceId) {
    return activeSessionPromise;
  }

  const cached = await isPiperVoiceStored(voiceId);
  if (!cached && typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error(
      'Sem internet para baixar o modelo de voz pela primeira vez. Conecte-se uma vez ou alterne para o leitor do navegador.',
    );
  }

  const mod = await loadPiperModule();

  // TtsSession._instance não recarrega o modelo se voiceId mudar; limpamos antes.
  if (loadedVoiceId !== voiceId) {
    mod.TtsSession._instance = null;
  }

  loadedVoiceId = voiceId;
  const currentPromise = mod.TtsSession.create({
    voiceId,
    progress: (event) => handleRawProgress(voiceId, event),
  }).catch((error: unknown) => {
    mod.TtsSession._instance = null;
    if (activeSessionPromise === currentPromise) {
      loadedVoiceId = null;
      activeSessionPromise = null;
    }
    throw error;
  });

  activeSessionPromise = currentPromise;
  return currentPromise;
}

export async function preloadPiperVoice(
  voiceId: VoiceId,
  onProgress?: PiperProgressHandler,
): Promise<void> {
  await ensurePiperSession(voiceId, onProgress);
}

export function normalizePiperChunkText(text: string): string {
  const cleaned = text
    .replace(/[\u{1F300}-\u{1FAFF}]/gu, ' ')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/\*\*|__|~~|`/g, '')
    .replace(/\[(\d+)\]/g, '')
    .replace(/[•·●○▪▫◆◇★☆✓✔☐☑✅❌]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned;
}

export function hasSpeakableCharacters(text: string): boolean {
  return /[0-9A-Za-zÀ-ÿ]/.test(text);
}

const PREDICT_TIMEOUT_MS = 45000;

export async function synthesizePiperChunk(
  voiceId: VoiceId,
  rawChunkText: string,
  onProgress?: PiperProgressHandler,
): Promise<Blob | null> {
  const normalized = normalizePiperChunkText(rawChunkText);
  if (!normalized || !hasSpeakableCharacters(normalized)) {
    return null;
  }

  const runTask = async (): Promise<Blob> => {
    const session = await ensurePiperSession(voiceId, onProgress);
    let timerId: number | null = null;
    try {
      return await Promise.race([
        session.predict(normalized),
        new Promise<never>((_, reject) => {
          timerId = window.setTimeout(() => {
            reject(
              new Error('A geração de áudio demorou demais. Tente novamente.'),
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
