import { useEffect } from 'react';
import { NoteImage } from '../types/note';
import { CloseIcon, DownloadIcon } from './Icons';

interface ImageLightboxProps {
  image: NoteImage | null;
  onClose: () => void;
}

export function ImageLightbox({ image, onClose }: ImageLightboxProps) {
  useEffect(() => {
    if (!image) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [image, onClose]);

  if (!image) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Visualização da foto anexada"
      onClick={onClose}
    >
      <div className="mb-3 flex w-full max-w-4xl items-center justify-end gap-2">
        <a
          href={image.dataUrl}
          download={image.name || 'voznota-foto.jpg'}
          onClick={(event) => event.stopPropagation()}
          aria-label="Baixar foto"
          title="Baixar foto"
          className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#2E363E] bg-[#1E2429]/90 px-3 text-xs font-medium text-[#ECF1F4] transition-colors duration-150 hover:border-[#19B57A] hover:text-[#5EE0AC]"
        >
          <DownloadIcon className="h-4 w-4" />
          Baixar
        </a>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar visualização da foto"
          className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#2E363E] bg-[#1E2429]/90 text-[#ECF1F4] transition-colors duration-150 hover:bg-[#2A333C]"
        >
          <CloseIcon className="h-5 w-5" />
        </button>
      </div>

      <img
        src={image.dataUrl}
        alt={image.name || 'Foto anexada à nota'}
        onClick={(event) => event.stopPropagation()}
        className="vn-animate-modal-in max-h-[82dvh] max-w-full rounded-xl border border-[#2E363E] object-contain shadow-2xl shadow-black/70"
      />
    </div>
  );
}
