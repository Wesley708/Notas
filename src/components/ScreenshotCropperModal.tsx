import { useEffect, useRef, useState } from 'react';
import { NoteImage } from '../types/note';
import {
  CapturedScreenFrame,
  CropRect,
  finalizeScreenshot,
} from '../utils/screenshot';
import { CheckIcon, CloseIcon } from './Icons';

interface ScreenshotCropperModalProps {
  frame: CapturedScreenFrame | null;
  onClose: () => void;
  onSave: (image: NoteImage, caption: string) => void;
  onError: (message: string) => void;
}

interface BoxPixels {
  left: number;
  top: number;
  width: number;
  height: number;
}

const MIN_SELECTION_PX = 12;

export function ScreenshotCropperModal({
  frame,
  onClose,
  onSave,
  onError,
}: ScreenshotCropperModalProps) {
  const imageRef = useRef<HTMLImageElement>(null);
  const dragStartRef = useRef<{ x: number; y: number } | null>(null);
  const [selection, setSelection] = useState<BoxPixels | null>(null);
  const [displaySize, setDisplaySize] = useState<{ w: number; h: number }>({
    w: 1,
    h: 1,
  });
  const [caption, setCaption] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    setSelection(null);
    setCaption('');
    setIsSaving(false);
    dragStartRef.current = null;
  }, [frame]);

  useEffect(() => {
    if (!frame) {
      return undefined;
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
  }, [frame, onClose]);

  if (!frame) {
    return null;
  }

  const updateDisplayMetrics = () => {
    const img = imageRef.current;
    if (img) {
      const rect = img.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setDisplaySize({ w: rect.width, h: rect.height });
      }
    }
  };

  const getClampedPoint = (clientX: number, clientY: number) => {
    const img = imageRef.current;
    if (!img) {
      return null;
    }
    const rect = img.getBoundingClientRect();
    const x = Math.max(0, Math.min(rect.width, clientX - rect.left));
    const y = Math.max(0, Math.min(rect.height, clientY - rect.top));
    return { x, y, w: rect.width, h: rect.height };
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || isSaving) {
      return;
    }
    const point = getClampedPoint(event.clientX, event.clientY);
    if (!point) {
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    setDisplaySize({ w: point.w, h: point.h });
    dragStartRef.current = { x: point.x, y: point.y };
    setSelection({ left: point.x, top: point.y, width: 0, height: 0 });
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const start = dragStartRef.current;
    if (!start) {
      return;
    }
    const point = getClampedPoint(event.clientX, event.clientY);
    if (!point) {
      return;
    }
    setDisplaySize({ w: point.w, h: point.h });
    setSelection({
      left: Math.min(start.x, point.x),
      top: Math.min(start.y, point.y),
      width: Math.abs(point.x - start.x),
      height: Math.abs(point.y - start.y),
    });
  };

  const handlePointerUp = () => {
    if (!dragStartRef.current) {
      return;
    }
    dragStartRef.current = null;
    setSelection((current) => {
      if (
        !current ||
        current.width < MIN_SELECTION_PX ||
        current.height < MIN_SELECTION_PX
      ) {
        return null;
      }
      return current;
    });
  };

  const hasValidCrop = Boolean(
    selection &&
      selection.width >= MIN_SELECTION_PX &&
      selection.height >= MIN_SELECTION_PX,
  );

  const computedCrop: CropRect | null =
    hasValidCrop && selection && displaySize.w > 0 && displaySize.h > 0
      ? {
          x: (selection.left / displaySize.w) * frame.width,
          y: (selection.top / displaySize.h) * frame.height,
          width: (selection.width / displaySize.w) * frame.width,
          height: (selection.height / displaySize.h) * frame.height,
        }
      : null;

  const commitSave = async (useCrop: boolean) => {
    if (isSaving) {
      return;
    }
    setIsSaving(true);
    try {
      const image = await finalizeScreenshot(frame, useCrop ? computedCrop : null);
      onSave(image, caption.trim());
    } catch {
      onError('Não foi possível salvar o print. Tente novamente.');
      setIsSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Recortar print da tela"
      className="vn-animate-fade-up fixed inset-0 z-50 flex flex-col bg-[#0A0D10]/95 backdrop-blur-xs"
    >
      {/* Topo */}
      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-[#272D33] bg-[#121619] px-4 py-3 sm:px-6">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-[#ECF1F4]">
            Recortar print
          </h2>
          <p className="truncate text-xs text-[#8B96A1]">
            Arraste sobre a imagem para recortar ou salve a tela inteira
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Cancelar print"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#2E363E] bg-[#1E2429] text-[#A8B2BC] transition-colors duration-150 hover:bg-[#262E36] hover:text-[#ECF1F4]"
        >
          <CloseIcon className="h-4 w-4" />
        </button>
      </header>

      {/* Área interativa de recorte */}
      <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden p-4 sm:p-6">
        <div
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onDoubleClick={() => setSelection(null)}
          className="relative inline-block max-h-full max-w-full cursor-crosshair touch-none select-none overflow-hidden rounded-lg border border-[#2E363E] bg-[#0E1113] shadow-2xl shadow-black/70"
        >
          <img
            ref={imageRef}
            src={frame.dataUrl}
            alt="Captura de tela para recorte"
            draggable={false}
            onLoad={updateDisplayMetrics}
            className="block max-h-[calc(100dvh-190px)] max-w-full select-none object-contain"
          />

          {selection && selection.width > 0 && selection.height > 0 && (
            <div
              style={{
                left: `${selection.left}px`,
                top: `${selection.top}px`,
                width: `${selection.width}px`,
                height: `${selection.height}px`,
                boxShadow: '0 0 0 9999px rgba(8, 10, 12, 0.72)',
              }}
              className="pointer-events-none absolute border-2 border-[#19B57A]"
            >
              {computedCrop && (
                <span className="absolute -bottom-7 left-0 rounded-md bg-[#19B57A] px-2 py-0.5 text-[11px] font-semibold text-[#071A12] tabular-nums whitespace-nowrap shadow-md">
                  {Math.round(computedCrop.width)} × {Math.round(computedCrop.height)}
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Rodapé com legenda opcional e ações */}
      <footer className="flex shrink-0 flex-wrap items-center gap-2.5 border-t border-[#272D33] bg-[#121619] px-4 py-3 sm:px-6">
        <input
          type="text"
          value={caption}
          onChange={(event) => setCaption(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
              event.preventDefault();
              void commitSave(hasValidCrop);
            }
          }}
          placeholder="Legenda opcional para o print..."
          aria-label="Legenda opcional para o print"
          className="min-w-[180px] flex-1 rounded-xl border border-[#2E363E] bg-[#1E2429] px-3.5 py-2 text-sm text-[#ECF1F4] placeholder-[#66717C] focus:border-[#19B57A] focus:outline-none"
        />

        <div className="ml-auto flex flex-wrap items-center gap-2">
          {hasValidCrop && (
            <button
              type="button"
              onClick={() => setSelection(null)}
              disabled={isSaving}
              className="min-h-[40px] rounded-xl border border-[#2E363E] px-3 text-xs font-medium text-[#A8B2BC] transition-colors duration-150 hover:bg-[#262E36] hover:text-[#ECF1F4] whitespace-nowrap shrink-0"
            >
              Limpar seleção
            </button>
          )}

          <button
            type="button"
            onClick={() => void commitSave(false)}
            disabled={isSaving}
            className="min-h-[40px] rounded-xl border border-[#2E363E] bg-[#1E2429] px-3.5 text-xs font-medium text-[#ECF1F4] transition-colors duration-150 hover:border-[#3D4752] hover:bg-[#262E36] disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            Tela inteira
          </button>

          <button
            type="button"
            onClick={() => void commitSave(hasValidCrop)}
            disabled={isSaving || !hasValidCrop}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#19B57A] px-4 text-xs font-semibold text-[#071A12] transition-colors duration-150 hover:bg-[#1FA875] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0"
          >
            <CheckIcon className="h-4 w-4" />
            {isSaving ? 'Salvando...' : 'Salvar recorte'}
          </button>
        </div>
      </footer>
    </div>
  );
}
