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

type ResizeHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

type DragState =
  | { kind: 'draw'; startX: number; startY: number }
  | { kind: 'move'; startX: number; startY: number; origin: BoxPixels }
  | {
      kind: 'resize';
      handle: ResizeHandle;
      startX: number;
      startY: number;
      origin: BoxPixels;
    };

const MIN_SELECTION_PX = 14;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function ScreenshotCropperModal({
  frame,
  onClose,
  onSave,
  onError,
}: ScreenshotCropperModalProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const dragStateRef = useRef<DragState | null>(null);

  const [selection, setSelection] = useState<BoxPixels | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [displaySize, setDisplaySize] = useState<{ w: number; h: number }>({
    w: 1,
    h: 1,
  });
  const [caption, setCaption] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    setSelection(null);
    setIsDragging(false);
    setCaption('');
    setIsSaving(false);
    dragStateRef.current = null;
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
    const x = clamp(clientX - rect.left, 0, rect.width);
    const y = clamp(clientY - rect.top, 0, rect.height);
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
    dragStateRef.current = { kind: 'draw', startX: point.x, startY: point.y };
    setIsDragging(true);
    setSelection({ left: point.x, top: point.y, width: 0, height: 0 });
  };

  const handleMovePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !selection || isSaving) {
      return;
    }
    event.stopPropagation();
    const point = getClampedPoint(event.clientX, event.clientY);
    if (!point) {
      return;
    }
    containerRef.current?.setPointerCapture(event.pointerId);
    setDisplaySize({ w: point.w, h: point.h });
    dragStateRef.current = {
      kind: 'move',
      startX: point.x,
      startY: point.y,
      origin: selection,
    };
    setIsDragging(true);
  };

  const handleResizePointerDown = (
    handle: ResizeHandle,
    event: React.PointerEvent<HTMLButtonElement>,
  ) => {
    if (event.button !== 0 || !selection || isSaving) {
      return;
    }
    event.stopPropagation();
    const point = getClampedPoint(event.clientX, event.clientY);
    if (!point) {
      return;
    }
    containerRef.current?.setPointerCapture(event.pointerId);
    setDisplaySize({ w: point.w, h: point.h });
    dragStateRef.current = {
      kind: 'resize',
      handle,
      startX: point.x,
      startY: point.y,
      origin: selection,
    };
    setIsDragging(true);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag) {
      return;
    }
    const point = getClampedPoint(event.clientX, event.clientY);
    if (!point) {
      return;
    }
    setDisplaySize({ w: point.w, h: point.h });

    if (drag.kind === 'draw') {
      setSelection({
        left: Math.min(drag.startX, point.x),
        top: Math.min(drag.startY, point.y),
        width: Math.abs(point.x - drag.startX),
        height: Math.abs(point.y - drag.startY),
      });
      return;
    }

    if (drag.kind === 'move') {
      const dx = point.x - drag.startX;
      const dy = point.y - drag.startY;
      setSelection({
        ...drag.origin,
        left: clamp(drag.origin.left + dx, 0, Math.max(0, point.w - drag.origin.width)),
        top: clamp(drag.origin.top + dy, 0, Math.max(0, point.h - drag.origin.height)),
      });
      return;
    }

    if (drag.kind === 'resize') {
      const { origin, handle } = drag;
      let left = origin.left;
      let right = origin.left + origin.width;
      let top = origin.top;
      let bottom = origin.top + origin.height;

      if (handle.includes('w')) {
        left = clamp(point.x, 0, right - MIN_SELECTION_PX);
      }
      if (handle.includes('e')) {
        right = clamp(point.x, left + MIN_SELECTION_PX, point.w);
      }
      if (handle.includes('n')) {
        top = clamp(point.y, 0, bottom - MIN_SELECTION_PX);
      }
      if (handle.includes('s')) {
        bottom = clamp(point.y, top + MIN_SELECTION_PX, point.h);
      }

      setSelection({
        left,
        top,
        width: right - left,
        height: bottom - top,
      });
    }
  };

  const handlePointerUp = () => {
    if (!dragStateRef.current) {
      return;
    }
    const kind = dragStateRef.current.kind;
    dragStateRef.current = null;
    setIsDragging(false);

    if (kind === 'draw') {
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
    }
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
      className="vn-animate-fade-up fixed inset-0 z-50 flex flex-col bg-black/90 backdrop-blur-xs"
    >
      {/* Topo */}
      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--vn-border)] bg-[var(--vn-surface-alt)] px-4 py-3 sm:px-6">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-[var(--vn-text)]">
            Selecionar área do print
          </h2>
          <p className="truncate text-xs text-[var(--vn-muted)]">
            Arraste sobre a imagem para recortar e ajuste as bordas, ou salve inteira
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Cancelar print"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--vn-border)] bg-[var(--vn-card)] text-[var(--vn-muted)] transition-colors duration-150 hover:text-[var(--vn-text)]"
        >
          <CloseIcon className="h-4 w-4" />
        </button>
      </header>

      {/* Área interativa de recorte */}
      <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden p-4 sm:p-6">
        <div
          ref={containerRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onDoubleClick={() => setSelection(null)}
          className="relative inline-block max-h-full max-w-full cursor-crosshair touch-none select-none overflow-hidden rounded-xl border border-[var(--vn-border)] bg-[var(--vn-bg)] shadow-2xl shadow-black/70"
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
              onPointerDown={handleMovePointerDown}
              style={{
                left: `${selection.left}px`,
                top: `${selection.top}px`,
                width: `${selection.width}px`,
                height: `${selection.height}px`,
                borderColor: 'var(--vn-accent)',
                boxShadow: '0 0 0 9999px rgba(8, 10, 12, 0.7)',
              }}
              className="absolute cursor-move border-2 ring-1 ring-white/25"
            >
              {computedCrop && (
                <span
                  style={{
                    backgroundColor: 'var(--vn-accent)',
                    color: 'var(--vn-accent-ink)',
                  }}
                  className="pointer-events-none absolute top-2 left-2 rounded-md px-2 py-0.5 text-[11px] font-semibold tabular-nums whitespace-nowrap shadow-md"
                >
                  {Math.round(computedCrop.width)} × {Math.round(computedCrop.height)}
                </span>
              )}

              {hasValidCrop && !isDragging && (
                <>
                  {(
                    [
                      { id: 'nw', pos: '-top-1.5 -left-1.5 cursor-nwse-resize' },
                      { id: 'ne', pos: '-top-1.5 -right-1.5 cursor-nesw-resize' },
                      { id: 'sw', pos: '-bottom-1.5 -left-1.5 cursor-nesw-resize' },
                      { id: 'se', pos: '-bottom-1.5 -right-1.5 cursor-nwse-resize' },
                    ] as const
                  ).map((corner) => (
                    <button
                      key={corner.id}
                      type="button"
                      aria-label={`Ajustar canto ${corner.id}`}
                      onPointerDown={(event) =>
                        handleResizePointerDown(corner.id, event)
                      }
                      style={{ borderColor: 'var(--vn-accent)' }}
                      className={`absolute h-3.5 w-3.5 rounded-full border-2 bg-white shadow-sm ${corner.pos}`}
                    />
                  ))}
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Rodapé com legenda opcional e ações */}
      <footer className="flex shrink-0 flex-wrap items-center gap-2.5 border-t border-[var(--vn-border)] bg-[var(--vn-surface-alt)] px-4 py-3 sm:px-6">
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
          className="min-w-[180px] flex-1 rounded-xl border border-[var(--vn-border)] bg-[var(--vn-card)] px-3.5 py-2 text-sm text-[var(--vn-text)] placeholder:text-[var(--vn-muted)] focus:border-[var(--vn-accent)] focus:outline-none"
        />

        <div className="ml-auto flex flex-wrap items-center gap-2">
          {hasValidCrop && (
            <button
              type="button"
              onClick={() => setSelection(null)}
              disabled={isSaving}
              className="min-h-[40px] rounded-xl border border-[var(--vn-border)] px-3 text-xs font-medium text-[var(--vn-muted)] transition-colors duration-150 hover:bg-[var(--vn-card)] hover:text-[var(--vn-text)] whitespace-nowrap shrink-0"
            >
              Limpar seleção
            </button>
          )}

          <button
            type="button"
            onClick={() => void commitSave(false)}
            disabled={isSaving}
            className="min-h-[40px] rounded-xl border border-[var(--vn-border)] bg-[var(--vn-card)] px-3.5 text-xs font-medium text-[var(--vn-text)] transition-colors duration-150 hover:border-[var(--vn-accent)] disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            Imagem inteira
          </button>

          <button
            type="button"
            onClick={() => void commitSave(hasValidCrop)}
            disabled={isSaving || !hasValidCrop}
            style={{
              backgroundColor: 'var(--vn-accent)',
              color: 'var(--vn-accent-ink)',
            }}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-4 text-xs font-semibold transition-opacity duration-150 hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0"
          >
            <CheckIcon className="h-4 w-4" />
            {isSaving ? 'Salvando...' : 'Salvar recorte'}
          </button>
        </div>
      </footer>
    </div>
  );
}
