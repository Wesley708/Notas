import { NoteImage } from '../types/note';
import { createNoteId } from './storage';

const MAX_DIMENSION = 1280;
const JPEG_QUALITY = 0.78;
const MAX_FALLBACK_BYTES = 1.5 * 1024 * 1024;

function readFileAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Falha ao ler imagem.'));
      }
    };
    reader.onerror = () => reject(new Error('Erro ao ler imagem.'));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Formato de imagem não suportado.'));
    img.src = src;
  });
}

/**
 * Redimensiona e compacta imagens localmente (JPEG) para caber com folga no localStorage.
 */
export async function processImageFile(file: Blob, name?: string): Promise<NoteImage> {
  const rawDataUrl = await readFileAsDataUrl(file);

  try {
    const img = await loadImageElement(rawDataUrl);
    let { width, height } = img;

    if (width > MAX_DIMENSION || height > MAX_DIMENSION) {
      const ratio = Math.min(MAX_DIMENSION / width, MAX_DIMENSION / height);
      width = Math.max(1, Math.round(width * ratio));
      height = Math.max(1, Math.round(height * ratio));
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');

    if (ctx) {
      // Fundo grafite neutro para transparências convertidas em JPEG
      ctx.fillStyle = '#1E2429';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      const compressed = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
      return {
        id: createNoteId(),
        dataUrl: compressed,
        name: name || 'foto.jpg',
      };
    }
  } catch {
    // Cai para dataUrl original caso canvas não consiga processar
  }

  if (file.size > MAX_FALLBACK_BYTES) {
    throw new Error('Imagem muito grande para salvar localmente.');
  }

  return {
    id: createNoteId(),
    dataUrl: rawDataUrl,
    name: name || 'foto',
  };
}

export function extractClipboardImages(data: DataTransfer | null): File[] {
  if (!data) {
    return [];
  }

  const imageFiles: File[] = [];

  if (data.items && data.items.length > 0) {
    for (let i = 0; i < data.items.length; i += 1) {
      const item = data.items[i];
      if (item && item.kind === 'file' && item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) {
          imageFiles.push(file);
        }
      }
    }
  }

  if (imageFiles.length === 0 && data.files && data.files.length > 0) {
    for (let i = 0; i < data.files.length; i += 1) {
      const file = data.files[i];
      if (file && file.type.startsWith('image/')) {
        imageFiles.push(file);
      }
    }
  }

  return imageFiles;
}

function extractImageSrcFromHtml(html: string): string | null {
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');
    const img = doc.querySelector('img');
    const src = img?.getAttribute('src')?.trim() ?? '';
    if (
      src.startsWith('data:image/') ||
      src.startsWith('https://') ||
      src.startsWith('http://')
    ) {
      return src;
    }
  } catch {
    // Ignora HTML inválido
  }
  return null;
}

export async function dataUrlOrRemoteToBlob(src: string): Promise<Blob | null> {
  try {
    const response = await fetch(src);
    if (!response.ok) {
      return null;
    }
    const blob = await response.blob();
    if (!blob.type.startsWith('image/')) {
      return null;
    }
    return blob;
  } catch {
    return null;
  }
}

export async function extractFallbackImageFromDataTransfer(
  data: DataTransfer | null,
): Promise<Blob | null> {
  if (!data) {
    return null;
  }

  const html = data.getData('text/html');
  if (html) {
    const src = extractImageSrcFromHtml(html);
    if (src) {
      const blob = await dataUrlOrRemoteToBlob(src);
      if (blob) {
        return blob;
      }
    }
  }

  const plain = data.getData('text/plain').trim();
  if (plain.startsWith('data:image/')) {
    return dataUrlOrRemoteToBlob(plain);
  }

  return null;
}

export async function readClipboardContent(): Promise<{
  images: Blob[];
  text: string;
  reason?: 'empty' | 'denied' | 'unsupported';
  error?: string;
}> {
  if (typeof navigator === 'undefined' || !navigator.clipboard) {
    return {
      images: [],
      text: '',
      reason: 'unsupported',
    };
  }

  let readDeniedOrFailed = false;

  if (typeof navigator.clipboard.read === 'function') {
    try {
      const items = await navigator.clipboard.read();
      const images: Blob[] = [];
      let text = '';

      for (const item of items) {
        const imageType = item.types.find((type) => type.startsWith('image/'));
        if (imageType) {
          const blob = await item.getType(imageType);
          images.push(blob);
          continue;
        }

        if (item.types.includes('text/html')) {
          const htmlBlob = await item.getType('text/html');
          const htmlText = await htmlBlob.text();
          const src = extractImageSrcFromHtml(htmlText);
          if (src) {
            const blob = await dataUrlOrRemoteToBlob(src);
            if (blob) {
              images.push(blob);
              continue;
            }
          }
        }

        if (!text && item.types.includes('text/plain')) {
          const textBlob = await item.getType('text/plain');
          const value = (await textBlob.text()).trim();
          if (value) {
            text = value;
          }
        }
      }

      if (images.length > 0) {
        return { images, text: '' };
      }

      if (text) {
        return { images: [], text };
      }

      return {
        images: [],
        text: '',
        reason: 'empty',
        error: 'Nada encontrado na área de transferência. Copie um texto ou imagem.',
      };
    } catch {
      readDeniedOrFailed = true;
    }
  }

  if (typeof navigator.clipboard.readText === 'function') {
    try {
      const value = (await navigator.clipboard.readText()).trim();
      if (value) {
        return { images: [], text: value };
      }
      return {
        images: [],
        text: '',
        reason: 'empty',
        error: 'Nada encontrado na área de transferência. Copie um texto ou imagem.',
      };
    } catch {
      readDeniedOrFailed = true;
    }
  }

  return {
    images: [],
    text: '',
    reason: readDeniedOrFailed ? 'denied' : 'unsupported',
  };
}

async function dataUrlToPngBlob(dataUrl: string): Promise<Blob | null> {
  try {
    const img = await loadImageElement(dataUrl);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, img.naturalWidth || img.width);
    canvas.height = Math.max(1, img.naturalHeight || img.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return null;
    }
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((blob) => resolve(blob), 'image/png');
    });
  } catch {
    return null;
  }
}

export async function copyImageToClipboard(
  dataUrl: string,
): Promise<'ok' | 'unsupported' | 'denied'> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.clipboard ||
    typeof navigator.clipboard.write !== 'function' ||
    typeof ClipboardItem === 'undefined'
  ) {
    return 'unsupported';
  }

  const pngBlob = await dataUrlToPngBlob(dataUrl);
  if (!pngBlob) {
    return 'denied';
  }

  try {
    await navigator.clipboard.write([
      new ClipboardItem({ 'image/png': pngBlob }),
    ]);
    return 'ok';
  } catch {
    return 'denied';
  }
}
