import { NoteImage } from '../types/note';
import { createNoteId } from './storage';

export interface CapturedScreenFrame {
  dataUrl: string;
  width: number;
  height: number;
}

export interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

const MAX_SAVED_DIMENSION = 1440;
const SAVED_JPEG_QUALITY = 0.88;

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
 * Converte uma imagem (colada ou selecionada) em frame pronto para o recortador.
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
      // Ignora folhas de estilo externas sem acesso CORS
    }
  }
  return chunks.join('\n');
}

/**
 * Captura a interface HTML atual do aplicativo em um frame PNG fiel ao tema e layout atuais.
 */
export async function captureAppViewport(
  rootElement: HTMLElement,
): Promise<{ frame: CapturedScreenFrame; cssWidth: number; cssHeight: number }> {
  const rect = rootElement.getBoundingClientRect();
  const width = Math.max(1, Math.round(rect.width));
  const height = Math.max(1, Math.round(rect.height));
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  const rootComputed = window.getComputedStyle(rootElement);
  const bgColor = rootComputed.backgroundColor || '#161A1D';
  const textColor = rootComputed.color || '#ECF1F4';

  const clone = rootElement.cloneNode(true) as HTMLElement;
  clone.style.width = `${width}px`;
  clone.style.height = `${height}px`;
  clone.style.minHeight = `${height}px`;
  clone.style.maxHeight = `${height}px`;
  clone.style.margin = '0';

  // Remove overlays auxiliares marcados para não aparecerem no print
  for (const ignored of Array.from(
    clone.querySelectorAll('[data-print-ignore="true"]'),
  )) {
    ignored.remove();
  }

  // Sincroniza texto e altura exata de textareas no clone
  const sourceTextareas = Array.from(rootElement.querySelectorAll('textarea'));
  const cloneTextareas = Array.from(clone.querySelectorAll('textarea'));
  sourceTextareas.forEach((src, index) => {
    const target = cloneTextareas[index];
    if (target) {
      target.textContent = src.value;
      const box = src.getBoundingClientRect();
      if (box.height > 0) {
        target.style.height = `${box.height}px`;
      }
    }
  });

  // Sincroniza valores digitados em inputs no clone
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
      target.style.overflow = 'hidden';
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
    `<div xmlns="http://www.w3.org/1999/xhtml" style="width:${width}px;height:${height}px;background:${bgColor};color:${textColor};overflow:hidden;">`,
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
  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  return {
    frame: {
      dataUrl: canvas.toDataURL('image/png'),
      width: canvas.width,
      height: canvas.height,
    },
    cssWidth: width,
    cssHeight: height,
  };
}

/**
 * Recorta (ou usa a tela inteira) e compacta o print em JPEG leve para salvar localmente.
 */
export async function finalizeScreenshot(
  frame: CapturedScreenFrame,
  crop: CropRect | null,
  fallbackBg = '#1E2429',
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

  ctx.fillStyle = fallbackBg;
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
