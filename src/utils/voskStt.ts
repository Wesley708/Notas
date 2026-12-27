import type { Model } from 'vosk-browser';
import { SpeechLanguage } from '../types/note';

export interface VoskModelConfig {
  language: SpeechLanguage;
  modelId: string;
  label: string;
  modelUrl: string;
  approxSizeLabel: string;
}

export const VOSK_MODEL_BY_LANGUAGE: Record<SpeechLanguage, VoskModelConfig> = {
  'pt-BR': {
    language: 'pt-BR',
    modelId: 'vosk-model-small-pt-0.3',
    label: 'Vosk · Português (Brasil)',
    modelUrl:
      'https://ccoreilly.github.io/vosk-browser/models/vosk-model-small-pt-0.3.tar.gz',
    approxSizeLabel: '~31 MB',
  },
  'en-US': {
    language: 'en-US',
    modelId: 'vosk-model-small-en-us-0.15',
    label: 'Vosk · English (US)',
    modelUrl:
      'https://ccoreilly.github.io/vosk-browser/models/vosk-model-small-en-us-0.15.tar.gz',
    approxSizeLabel: '~40 MB',
  },
  'es-ES': {
    language: 'es-ES',
    modelId: 'vosk-model-small-es-0.3',
    label: 'Vosk · Español (ES)',
    modelUrl:
      'https://ccoreilly.github.io/vosk-browser/models/vosk-model-small-es-0.3.tar.gz',
    approxSizeLabel: '~33 MB',
  },
};

export function getVoskModelForLanguage(
  language: SpeechLanguage,
): VoskModelConfig {
  return VOSK_MODEL_BY_LANGUAGE[language] ?? VOSK_MODEL_BY_LANGUAGE['pt-BR'];
}

export function isVoskSupported(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return false;
  }
  const hasWasm = typeof WebAssembly !== 'undefined';
  const hasWorker = typeof Worker !== 'undefined';
  const hasMedia =
    typeof navigator.mediaDevices?.getUserMedia === 'function';
  const hasAudioContext =
    typeof window.AudioContext === 'function' ||
    typeof (window as unknown as { webkitAudioContext?: unknown })
      .webkitAudioContext === 'function';
  return hasWasm && hasWorker && hasMedia && hasAudioContext;
}

export function isVoskCacheSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.indexedDB !== 'undefined'
  );
}

const VOSK_IDB_NAME = '/vosk';
const VOSK_IDB_STORE = 'FILE_DATA';
const VOSK_STORAGE_PATH = '/vosk';

function getModelStoragePrefix(modelUrl: string): string {
  return `${VOSK_STORAGE_PATH}/${modelUrl.replace(/[\W]/g, '_')}`;
}

function openExistingVoskDb(
  mode: IDBTransactionMode,
): Promise<IDBDatabase | null> {
  if (!isVoskCacheSupported()) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    let settled = false;
    const finish = (db: IDBDatabase | null) => {
      if (!settled) {
        settled = true;
        resolve(db);
      }
    };
    try {
      const request = window.indexedDB.open(VOSK_IDB_NAME);
      // Não criamos o banco manualmente para evitar interferir no schema IDBFS do Emscripten
      request.onupgradeneeded = () => {
        try {
          request.transaction?.abort();
        } catch {
          // Ignora falha ao abortar criação vazia
        }
        finish(null);
      };
      request.onsuccess = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(VOSK_IDB_STORE)) {
          db.close();
          finish(null);
          return;
        }
        try {
          // Testa abertura de transação apenas para garantir consistência
          void mode;
          finish(db);
        } catch {
          db.close();
          finish(null);
        }
      };
      request.onerror = () => finish(null);
      request.onblocked = () => finish(null);
    } catch {
      finish(null);
    }
  });
}

export async function isVoskModelStored(modelUrl: string): Promise<boolean> {
  const db = await openExistingVoskDb('readonly');
  if (!db) {
    return false;
  }
  const okKey = `${getModelStoragePrefix(modelUrl)}/extracted.ok`;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(VOSK_IDB_STORE, 'readonly');
      const store = tx.objectStore(VOSK_IDB_STORE);
      const req = store.getKey(okKey);
      req.onsuccess = () => resolve(req.result !== undefined);
      req.onerror = () => resolve(false);
      tx.oncomplete = () => db.close();
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
    } catch {
      db.close();
      resolve(false);
    }
  });
}

export async function getStoredVoskModelIds(): Promise<string[]> {
  const configs = Object.values(VOSK_MODEL_BY_LANGUAGE);
  const stored: string[] = [];
  const db = await openExistingVoskDb('readonly');
  if (!db) {
    return stored;
  }
  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(VOSK_IDB_STORE, 'readonly');
      const store = tx.objectStore(VOSK_IDB_STORE);
      let pending = configs.length;
      if (pending === 0) {
        resolve();
        return;
      }
      for (const config of configs) {
        const okKey = `${getModelStoragePrefix(config.modelUrl)}/extracted.ok`;
        const req = store.getKey(okKey);
        req.onsuccess = () => {
          if (req.result !== undefined) {
            stored.push(config.modelId);
          }
          pending -= 1;
          if (pending === 0) {
            resolve();
          }
        };
        req.onerror = () => {
          pending -= 1;
          if (pending === 0) {
            resolve();
          }
        };
      }
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignora falha de leitura de cache
  } finally {
    db.close();
  }
  return stored;
}

export async function removeStoredVoskModel(modelUrl: string): Promise<void> {
  const configMatch = Object.values(VOSK_MODEL_BY_LANGUAGE).find(
    (item) => item.modelUrl === modelUrl,
  );
  if (configMatch && activeModelLanguage === configMatch.language) {
    terminateActiveModel();
  }
  const db = await openExistingVoskDb('readwrite');
  if (!db) {
    return;
  }
  const prefix = `${getModelStoragePrefix(modelUrl)}/`;
  const exactPrefix = getModelStoragePrefix(modelUrl);
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(VOSK_IDB_STORE, 'readwrite');
      const store = tx.objectStore(VOSK_IDB_STORE);
      const req = store.openKeyCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) {
          return;
        }
        const key = String(cursor.key);
        if (key === exactPrefix || key.startsWith(prefix)) {
          store.delete(cursor.key);
        }
        cursor.continue();
      };
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
      tx.onabort = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

type VoskModule = typeof import('vosk-browser');

let voskModulePromise: Promise<VoskModule> | null = null;
let activeModel: Model | null = null;
let activeModelLanguage: SpeechLanguage | null = null;
let loadingPromise: Promise<Model> | null = null;
let loadingLanguage: SpeechLanguage | null = null;

function terminateActiveModel(): void {
  if (activeModel) {
    try {
      activeModel.terminate();
    } catch {
      // Ignora erro ao encerrar worker anterior
    }
  }
  activeModel = null;
  activeModelLanguage = null;
}

async function loadVoskModule(): Promise<VoskModule> {
  if (!voskModulePromise) {
    voskModulePromise = import('vosk-browser').catch((error) => {
      voskModulePromise = null;
      throw error;
    });
  }
  return voskModulePromise;
}

export async function ensureVoskModel(
  language: SpeechLanguage,
): Promise<Model> {
  if (!isVoskSupported()) {
    throw new Error(
      'Reconhecimento offline (Vosk) não é suportado neste navegador.',
    );
  }

  if (activeModel && activeModelLanguage === language && activeModel.ready) {
    return activeModel;
  }

  if (loadingPromise && loadingLanguage === language) {
    return loadingPromise;
  }

  const config = getVoskModelForLanguage(language);
  const alreadyStored = await isVoskModelStored(config.modelUrl);
  if (
    !alreadyStored &&
    typeof navigator !== 'undefined' &&
    !navigator.onLine
  ) {
    throw new Error(
      `Sem internet para baixar o modelo offline do Vosk (${config.approxSizeLabel}). Conecte-se uma vez ou alterne para o modo Navegador.`,
    );
  }

  // Libera o modelo de outro idioma antes de carregar o novo para poupar memória RAM
  if (activeModel && activeModelLanguage !== language) {
    terminateActiveModel();
  }

  const task = (async () => {
    const vosk = await loadVoskModule();
    // Passamos sempre a URL estável para que o IDBFS do vosk-browser reutilize o cache offline
    const model = await vosk.createModel(config.modelUrl, -1);
    activeModel = model;
    activeModelLanguage = language;
    return model;
  })()
    .catch((error) => {
      if (activeModelLanguage === language) {
        terminateActiveModel();
      }
      throw error;
    })
    .finally(() => {
      if (loadingLanguage === language) {
        loadingPromise = null;
        loadingLanguage = null;
      }
    });

  loadingLanguage = language;
  loadingPromise = task;
  return task;
}

export async function preloadVoskModel(
  language: SpeechLanguage,
): Promise<VoskModelConfig> {
  const config = getVoskModelForLanguage(language);
  await ensureVoskModel(language);
  return config;
}

export async function clearVoskModel(language: SpeechLanguage): Promise<void> {
  const config = getVoskModelForLanguage(language);
  await removeStoredVoskModel(config.modelUrl);
}

const WORKLET_PROCESSOR_CODE = `
class VoskChunkProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this._bufferSize = 4096;
    this._buffer = new Float32Array(this._bufferSize);
    this._offset = 0;
  }
  process(inputs) {
    const input = inputs[0];
    if (!input || !input[0]) return true;
    const channel = input[0];
    let i = 0;
    while (i < channel.length) {
      const remaining = this._bufferSize - this._offset;
      const toCopy = Math.min(remaining, channel.length - i);
      this._buffer.set(channel.subarray(i, i + toCopy), this._offset);
      this._offset += toCopy;
      i += toCopy;
      if (this._offset >= this._bufferSize) {
        const chunk = this._buffer.slice();
        this.port.postMessage(chunk, [chunk.buffer]);
        this._offset = 0;
      }
    }
    return true;
  }
}
registerProcessor('vosk-chunk-processor', VoskChunkProcessor);
`;

export interface VoskStreamCallbacks {
  language: SpeechLanguage;
  onReady?: () => void;
  onResult: (text: string) => void;
  onPartialResult: (partial: string) => void;
  onError: (error: Error, code: string) => void;
}

export interface VoskStreamHandle {
  stop: () => Promise<void>;
  cancel: () => void;
}

function mapMediaError(error: unknown): { code: string; message: string } {
  const name =
    error && typeof error === 'object' && 'name' in error
      ? String((error as { name?: unknown }).name)
      : '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return {
      code: 'not-allowed',
      message:
        'Permissão do microfone negada. Libere no ícone de permissões do navegador e tente novamente.',
    };
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return {
      code: 'audio-capture',
      message:
        'Nenhum microfone disponível ou em uso por outro app. Verifique seu dispositivo de áudio.',
    };
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return {
      code: 'audio-capture',
      message: 'O microfone está sendo usado por outro aplicativo.',
    };
  }
  return {
    code: 'generic',
    message:
      error instanceof Error && error.message
        ? error.message
        : 'Não foi possível iniciar o microfone offline (Vosk).',
  };
}

export function startVoskStream(
  callbacks: VoskStreamCallbacks,
): VoskStreamHandle {
  let disposed = false;
  let audioCtx: AudioContext | null = null;
  let mediaStream: MediaStream | null = null;
  let sourceNode: MediaStreamAudioSourceNode | null = null;
  let processorNode: AudioWorkletNode | ScriptProcessorNode | null = null;
  let muteGainNode: GainNode | null = null;
  let workletUrl: string | null = null;
  let recognizer: InstanceType<Model['KaldiRecognizer']> | null = null;
  let flushResolver: (() => void) | null = null;
  let flushTimer: number | null = null;

  const cleanupResources = () => {
    if (flushTimer !== null) {
      window.clearTimeout(flushTimer);
      flushTimer = null;
    }
    if (processorNode) {
      if ('port' in processorNode) {
        processorNode.port.onmessage = null;
      } else {
        processorNode.onaudioprocess = null;
      }
      try {
        processorNode.disconnect();
      } catch {
        // Ignora erro ao desconectar nó
      }
      processorNode = null;
    }
    if (sourceNode) {
      try {
        sourceNode.disconnect();
      } catch {
        // Ignora erro ao desconectar fonte
      }
      sourceNode = null;
    }
    if (muteGainNode) {
      try {
        muteGainNode.disconnect();
      } catch {
        // Ignora erro ao desconectar ganho
      }
      muteGainNode = null;
    }
    if (mediaStream) {
      for (const track of mediaStream.getTracks()) {
        try {
          track.stop();
        } catch {
          // Ignora erro ao encerrar track
        }
      }
      mediaStream = null;
    }
    if (audioCtx) {
      const ctx = audioCtx;
      audioCtx = null;
      if (ctx.state !== 'closed') {
        void ctx.close().catch(() => {});
      }
    }
    if (workletUrl) {
      URL.revokeObjectURL(workletUrl);
      workletUrl = null;
    }
    if (recognizer) {
      const rec = recognizer;
      recognizer = null;
      try {
        rec.remove();
      } catch {
        // Ignora erro ao remover recognizer
      }
    }
    if (flushResolver) {
      const resolve = flushResolver;
      flushResolver = null;
      resolve();
    }
  };

  void (async () => {
    try {
      const model = await ensureVoskModel(callbacks.language);
      if (disposed) {
        return;
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
        video: false,
      });
      if (disposed) {
        for (const track of stream.getTracks()) {
          track.stop();
        }
        return;
      }
      mediaStream = stream;

      const AudioCtxCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtxCtor) {
        throw new Error('AudioContext não suportado neste navegador.');
      }

      const ctx = new AudioCtxCtor();
      audioCtx = ctx;
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      if (disposed) {
        cleanupResources();
        return;
      }

      const sampleRate = ctx.sampleRate || 16000;
      const rec = new model.KaldiRecognizer(sampleRate);
      rec.setWords(false);
      recognizer = rec;

      rec.on('result', (message) => {
        if (disposed && !flushResolver) {
          return;
        }
        if (message.event === 'result') {
          const text = (message.result?.text ?? '').trim();
          if (text) {
            callbacks.onResult(text);
          }
          if (flushResolver) {
            const resolve = flushResolver;
            flushResolver = null;
            if (flushTimer !== null) {
              window.clearTimeout(flushTimer);
              flushTimer = null;
            }
            resolve();
          }
        }
      });

      rec.on('partialresult', (message) => {
        if (disposed) {
          return;
        }
        if (message.event === 'partialresult') {
          const partial = (message.result?.partial ?? '').trim();
          callbacks.onPartialResult(partial);
        }
      });

      rec.on('error', (message) => {
        if (disposed) {
          return;
        }
        if (message.event === 'error') {
          const msg = message.error || 'Erro no motor offline Vosk.';
          disposed = true;
          cleanupResources();
          callbacks.onError(new Error(msg), 'generic');
        }
      });

      const source = ctx.createMediaStreamSource(stream);
      sourceNode = source;
      const muteGain = ctx.createGain();
      muteGain.gain.value = 0;
      muteGainNode = muteGain;

      const sendChunk = (samples: Float32Array) => {
        if (disposed || !recognizer || !audioCtx) {
          return;
        }
        try {
          recognizer.acceptWaveformFloat(samples, audioCtx.sampleRate);
        } catch {
          // Ignora chunk isolado caso o worker esteja encerrando
        }
      };

      if (ctx.audioWorklet && typeof AudioWorkletNode !== 'undefined') {
        const blob = new Blob([WORKLET_PROCESSOR_CODE], {
          type: 'application/javascript',
        });
        const blobUrl = URL.createObjectURL(blob);
        workletUrl = blobUrl;
        await ctx.audioWorklet.addModule(blobUrl);
        if (disposed) {
          cleanupResources();
          return;
        }
        const workletNode = new AudioWorkletNode(ctx, 'vosk-chunk-processor');
        workletNode.port.onmessage = (event: MessageEvent<Float32Array>) => {
          if (event.data instanceof Float32Array) {
            sendChunk(event.data);
          }
        };
        processorNode = workletNode;
        source.connect(workletNode);
        workletNode.connect(muteGain);
        muteGain.connect(ctx.destination);
      } else {
        const scriptNode = ctx.createScriptProcessor(4096, 1, 1);
        scriptNode.onaudioprocess = (event: AudioProcessingEvent) => {
          const input = event.inputBuffer.getChannelData(0);
          sendChunk(new Float32Array(input));
        };
        processorNode = scriptNode;
        source.connect(scriptNode);
        scriptNode.connect(muteGain);
        muteGain.connect(ctx.destination);
      }

      if (!disposed) {
        callbacks.onReady?.();
      }
    } catch (error) {
      if (disposed) {
        return;
      }
      disposed = true;
      cleanupResources();
      const mapped = mapMediaError(error);
      callbacks.onError(new Error(mapped.message), mapped.code);
    }
  })();

  return {
    stop: async () => {
      if (disposed) {
        return;
      }
      if (recognizer) {
        // Desliga o microfone imediatamente mas aguarda o flush do último trecho falado
        if (mediaStream) {
          for (const track of mediaStream.getTracks()) {
            try {
              track.stop();
            } catch {
              // Ignora erro ao encerrar track
            }
          }
          mediaStream = null;
        }
        disposed = true;
        await new Promise<void>((resolve) => {
          flushResolver = resolve;
          flushTimer = window.setTimeout(() => {
            flushTimer = null;
            if (flushResolver) {
              const fn = flushResolver;
              flushResolver = null;
              fn();
            }
          }, 320);
          try {
            recognizer?.retrieveFinalResult();
          } catch {
            if (flushTimer !== null) {
              window.clearTimeout(flushTimer);
              flushTimer = null;
            }
            flushResolver = null;
            resolve();
          }
        });
      } else {
        disposed = true;
      }
      cleanupResources();
    },
    cancel: () => {
      if (disposed) {
        return;
      }
      disposed = true;
      cleanupResources();
    },
  };
}
