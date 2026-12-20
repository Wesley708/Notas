import { NoteImage } from '../types/note';
import { createNoteId } from './storage';

export interface CapturedScreenFrame {
  dataUrl: string;
  width: number;
  height: number;
}

export type ScreenCaptureResult =
  | { ok: true; frame: CapturedScreenFrame }
  | { ok: false; reason: 'cancelled' | 'blocked' | 'unsupported' | 'error'; message?: string };

export interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

const MAX_SAVED_DIMENSION = 1280;
const SAVED_JPEG_QUALITY = 0.82;

function waitForRenderedFrame(video: HTMLVideoElement): Promise<void> {
  return new Promise((resolve) => {
    const finish = () => {
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => resolve());
      });
    };

    if (video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) {
      finish();
      return;
    }

    const onLoaded = () => {
      video.removeEventListener('loadeddata', onLoaded);
      finish();
    };
    video.addEventListener('loadeddata', onLoaded);
    window.setTimeout(() => {
      video.removeEventListener('loadeddata', onLoaded);
      resolve();
    }, 600);
  });
}

function stopStream(stream: MediaStream | null) {
  if (!stream) {
    return;
  }
  for (const track of stream.getTracks()) {
    try {
      track.stop();
    } catch {
      // Ignora erro ao encerrar track
    }
  }
}

function isDisplayCaptureDisallowedByPolicy(): boolean {
  if (typeof document === 'undefined') {
    return false;
  }
  const docWithPolicy = document as Document & {
    permissionsPolicy?: { allowsFeature?: (feature: string) => boolean };
    featurePolicy?: { allowsFeature?: (feature: string) => boolean };
  };
  const policy = docWithPolicy.permissionsPolicy ?? docWithPolicy.featurePolicy;
  if (policy && typeof policy.allowsFeature === 'function') {
    try {
      return !policy.allowsFeature('display-capture');
    } catch {
      return false;
    }
  }
  return false;
}

/**
 * Captura um frame único da aba, janela ou tela usando getDisplayMedia e encerra o stream imediatamente.
 */
export async function captureScreenFrame(): Promise<ScreenCaptureResult> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.mediaDevices ||
    typeof navigator.mediaDevices.getDisplayMedia !== 'function'
  ) {
    return {
      ok: false,
      reason: 'unsupported',
    };
  }

  if (isDisplayCaptureDisallowedByPolicy()) {
    return {
      ok: false,
      reason: 'blocked',
    };
  }

  let stream: MediaStream | null = null;

  try {
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 15, max: 30 } },
        audio: false,
      });
    } catch (innerError) {
      const name = innerError instanceof DOMException ? innerError.name : '';
      if (name === 'OverconstrainedError' || name === 'TypeError') {
        stream = await navigator.mediaDevices.getDisplayMedia({
          video: true,
          audio: false,
        });
      } else {
        throw innerError;
      }
    }

    const video = document.createElement('video');
    video.srcObject = stream;
    video.muted = true;
    video.playsInline = true;

    try {
      await video.play();
    } catch {
      // Alguns navegadores ainda entregam metadata sem precisar de play explícito
    }

    await waitForRenderedFrame(video);

    const width = video.videoWidth;
    const height = video.videoHeight;

    if (!width || !height) {
      return {
        ok: false,
        reason: 'error',
        message: 'Não foi possível capturar a imagem da tela. Tente novamente.',
      };
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return {
        ok: false,
        reason: 'error',
        message: 'Navegador sem suporte a canvas para processar o print.',
      };
    }

    ctx.drawImage(video, 0, 0, width, height);
    const dataUrl = canvas.toDataURL('image/png');

    return {
      ok: true,
      frame: { dataUrl, width, height },
    };
  } catch (err) {
    const errorName = err instanceof DOMException ? err.name : '';
    const errorMsg = err instanceof Error ? err.message.toLowerCase() : '';

    if (errorName === 'NotAllowedError') {
      const inIframe = (() => {
        try {
          return window.self !== window.top;
        } catch {
          return true;
        }
      })();
      if (
        errorMsg.includes('permissions policy') ||
        errorMsg.includes('disallowed') ||
        errorMsg.includes('document') ||
        errorMsg.includes('feature') ||
        (inIframe && !errorMsg.includes('permission denied by user'))
      ) {
        return {
          ok: false,
          reason: 'blocked',
          message:
            'Captura bloqueada neste preview. Abra em nova aba ou cole um print para recortar.',
        };
      }
      return {
        ok: false,
        reason: 'cancelled',
      };
    }

    if (errorName === 'AbortError') {
      return { ok: false, reason: 'cancelled' };
    }

    if (errorName === 'SecurityError') {
      return {
        ok: false,
        reason: 'blocked',
        message:
          'Captura bloqueada neste preview. Abra o app em nova aba ou use Print Screen + Ctrl+V.',
      };
    }

    return {
      ok: false,
      reason: 'error',
      message: 'Não foi possível iniciar o print. Use Print Screen + Ctrl+V.',
    };
  } finally {
    stopStream(stream);
  }
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Falha ao carregar imagem capturada.'));
    img.src = src;
  });
}

function readBlobAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Falha ao ler a imagem.'));
      }
    };
    reader.onerror = () => reject(new Error('Falha ao ler a imagem.'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Converte uma imagem (colada ou selecionada) em frame pronto para o recortador de print.
 */
export async function blobToScreenFrame(blob: Blob): Promise<CapturedScreenFrame> {
  const dataUrl = await readBlobAsDataUrl(blob);
  const img = await loadImage(dataUrl);
  const width = img.naturalWidth || img.width;
  const height = img.naturalHeight || img.height;
  if (!width || !height) {
    throw new Error('Imagem inválida ou vazia.');
  }
  return { dataUrl, width, height };
}

function collectSameOriginCss(): string {
  const chunks: string[] = [];
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      const rules = sheet.cssRules;
      if (!rules) {
        continue;
      }
      for (const rule of Array.from(rules)) {
        chunks.push(rule.cssText);
      }
    } catch {
      // Ignora folhas de estilo sem acesso CORS
    }
  }
  return chunks.join('\n');
}

/**
 * Captura a interface atual do aplicativo em um frame PNG para recorte dentro do próprio app.
 */
export async function captureAppViewport(
  rootElement: HTMLElement,
): Promise<CapturedScreenFrame> {
  const rect = rootElement.getBoundingClientRect();
  const width = Math.max(1, Math.round(rect.width));
  const height = Math.max(1, Math.round(rect.height));
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  const clone = rootElement.cloneNode(true) as HTMLElement;

  // Remove barras auxiliares marcadas para não aparecerem no print
  for (const ignored of Array.from(
    clone.querySelectorAll('[data-print-ignore="true"]'),
  )) {
    ignored.remove();
  }

  // Sincroniza textos digitados em textareas e inputs no clone
  const sourceTextareas = Array.from(rootElement.querySelectorAll('textarea'));
  const cloneTextareas = Array.from(clone.querySelectorAll('textarea'));
  sourceTextareas.forEach((src, index) => {
    const target = cloneTextareas[index];
    if (target) {
      target.textContent = src.value;
    }
  });

  const sourceInputs = Array.from(rootElement.querySelectorAll('input'));
  const cloneInputs = Array.from(clone.querySelectorAll('input'));
  sourceInputs.forEach((src, index) => {
    const target = cloneInputs[index];
    if (target) {
      target.setAttribute('value', src.value);
    }
  });

  // Preserva posição atual de rolagem das listas
  const sourceScrolls = Array.from(rootElement.querySelectorAll('.vn-scroll'));
  const cloneScrolls = Array.from(clone.querySelectorAll('.vn-scroll'));
  sourceScrolls.forEach((src, index) => {
    const target = cloneScrolls[index] as HTMLElement | undefined;
    if (target && src.scrollTop > 0) {
      const inner = target.firstElementChild as HTMLElement | null;
      if (inner) {
        inner.style.transform = `translateY(-${src.scrollTop}px)`;
      }
    }
  });

  const cssText = collectSameOriginCss();
  const serializedClone = new XMLSerializer().serializeToString(clone);

  const svgMarkup = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">`,
    `<foreignObject width="100%" height="100%">`,
    `<div xmlns="http://www.w3.org/1999/xhtml" style="width:${width}px;height:${height}px;background:#161A1D;overflow:hidden;">`,
    `<style>${cssText}</style>`,
    serializedClone,
    `</div>`,
    `</foreignObject>`,
    `</svg>`,
  ].join('');

  const svgUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgMarkup)}`;
  const img = await loadImage(svgUrl);

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Não foi possível inicializar o canvas de captura.');
  }

  ctx.scale(dpr, dpr);
  ctx.fillStyle = '#161A1D';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  return {
    dataUrl: canvas.toDataURL('image/png'),
    width: canvas.width,
    height: canvas.height,
  };
}

/**
 * Recorta (ou usa a tela inteira) e compacta o print para JPEG leve caber no localStorage.
 */
export async function finalizeScreenshot(
  frame: CapturedScreenFrame,
  crop: CropRect | null,
): Promise<NoteImage> {
  const img = await loadImage(frame.dataUrl);

  const sx = crop ? Math.max(0, Math.round(crop.x)) : 0;
  const sy = crop ? Math.max(0, Math.round(crop.y)) : 0;
  const sw = crop
    ? Math.max(1, Math.min(frame.width - sx, Math.round(crop.width)))
    : frame.width;
  const sh = crop
    ? Math.max(1, Math.min(frame.height - sy, Math.round(crop.height)))
    : frame.height;

  let outWidth = sw;
  let outHeight = sh;

  if (outWidth > MAX_SAVED_DIMENSION || outHeight > MAX_SAVED_DIMENSION) {
    const ratio = Math.min(
      MAX_SAVED_DIMENSION / outWidth,
      MAX_SAVED_DIMENSION / outHeight,
    );
    outWidth = Math.max(1, Math.round(outWidth * ratio));
    outHeight = Math.max(1, Math.round(outHeight * ratio));
  }

  const canvas = document.createElement('canvas');
  canvas.width = outWidth;
  canvas.height = outHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Falha ao gerar imagem recortada.');
  }

  ctx.fillStyle = '#1E2429';
  ctx.fillRect(0, 0, outWidth, outHeight);
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, outWidth, outHeight);

  const timeTag = new Date()
    .toTimeString()
    .slice(0, 8)
    .replace(/:/g, '-');

  return {
    id: createNoteId(),
    dataUrl: canvas.toDataURL('image/jpeg', SAVED_JPEG_QUALITY),
    name: `print-${timeTag}.jpg`,
  };
}
