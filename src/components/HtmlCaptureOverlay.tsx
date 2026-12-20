import { useEffect, useRef, useState } from 'react';
import { readClipboardContent } from '../utils/images';
import {
  blobToScreenFrame,
  CapturedScreenFrame,
  CropRect,
} from '../utils/screenshot';
import {
  CheckIcon,
  ClipboardIcon,
  CloseIcon,
  ImageIcon,
  ScreenshotIcon,
} from './Icons';

interface HtmlCaptureOverlayProps {
  isOpen: boolean;
  isBusy: boolean;
  onClose: () => void;
  onCaptureSelection: (cssRect: CropRect | null, caption: string) => void;
  onFrameReady: (frame: CapturedScreenFrame) => void;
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

const MIN_SELECTION_PX = 16;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function normalizeBox(x1: number, y1: number, x2: number, y2: number): BoxPixels {
  return {
    left: Math.min(x1, x2),
    top: Math.min(y1, y2),
    width: Math.abs(x2 - x1),
    height: Math.abs(y2 - y1),
  };
}

export function HtmlCaptureOverlay({
  isOpen,
  isBusy,
  onClose,
  onCaptureSelection,
  onFrameReady,
  onError,
}: HtmlCaptureOverlayProps) {
  const overlayRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const captionInputRef = useRef<HTMLInputElement>(null);
  const dragStateRef = useRef<DragState | null>(null);

  const [selection, setSelection] = useState<BoxPixels | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [caption, setCaption] = useState('');
  const [isLoadingExternal, setIsLoadingExternal] = useState(false);
  const [viewport, setViewport] = useState<{ w: number; h: number }>({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 720,
  });

  useEffect(() => {
    if (!isOpen) {
      setSelection(null);
      setIsDragging(false);
      setCaption('');
      setIsLoadingExternal(false);
      dragStateRef.current = null;
      return;
    }

    const syncViewport = () => {
      setViewport({ w: window.innerWidth, h: window.innerHeight });
    };
    syncViewport();
    window.addEventListener('resize', syncViewport);
    return () => window.removeEventListener('resize', syncViewport);
  }, [isOpen]);

  const hasValidSelection = Boolean(
    selection &&
      selection.width >= MIN_SELECTION_PX &&
      selection.height >= MIN_SELECTION_PX,
  );

  useEffect(() => {
    if (!isOpen) {
      return undefined;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onClose();
        return;
      }

      const target = event.target as HTMLElement | null;
      const inCaptionInput = target === captionInputRef.current;

      if (
        (event.key === 'Backspace' || event.key === 'Delete') &&
        !inCaptionInput &&
        selection
      ) {
        event.preventDefault();
        setSelection(null);
        return;
      }

      if (
        event.key === 'Enter' &&
        !event.shiftKey &&
        !event.isComposing &&
        hasValidSelection &&
        selection &&
        !isBusy
      ) {
        event.preventDefault();
        onCaptureSelection(
          {
            x: selection.left,
            y: selection.top,
            width: selection.width,
            height: selection.height,
          },
          caption.trim(),
        );
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [
    caption,
    hasValidSelection,
    isBusy,
    isOpen,
    onCaptureSelection,
    onClose,
    selection,
  ]);

  if (!isOpen) {
    return null;
  }

  const getViewportPoint = (clientX: number, clientY: number) => {
    const rect = overlayRef.current?.getBoundingClientRect();
    const w = rect?.width || window.innerWidth;
    const h = rect?.height || window.innerHeight;
    const x = clamp(clientX - (rect?.left ?? 0), 0, w);
    const y = clamp(clientY - (rect?.top ?? 0), 0, h);
    return { x, y, w, h };
  };

  const handleBackdropPointerDown = (
    event: React.PointerEvent<HTMLDivElement>,
  ) => {
    if (event.button !== 0 || isBusy || isLoadingExternal) {
      return;
    }
    const point = getViewportPoint(event.clientX, event.clientY);
    setViewport({ w: point.w, h: point.h });
    event.currentTarget.setPointerCapture(event.pointerId);
    dragStateRef.current = { kind: 'draw', startX: point.x, startY: point.y };
    setIsDragging(true);
    setSelection({ left: point.x, top: point.y, width: 0, height: 0 });
  };

  const handleSelectionMovePointerDown = (
    event: React.PointerEvent<HTMLDivElement>,
  ) => {
    if (event.button !== 0 || !selection || isBusy || isLoadingExternal) {
      return;
    }
    event.stopPropagation();
    const point = getViewportPoint(event.clientX, event.clientY);
    setViewport({ w: point.w, h: point.h });
    overlayRef.current?.setPointerCapture(event.pointerId);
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
    if (event.button !== 0 || !selection || isBusy || isLoadingExternal) {
      return;
    }
    event.stopPropagation();
    const point = getViewportPoint(event.clientX, event.clientY);
    setViewport({ w: point.w, h: point.h });
    overlayRef.current?.setPointerCapture(event.pointerId);
    dragStateRef.current = {
      kind: 'resize',
      handle,
      startX: point.x,
      startY: point.y,
      origin: selection,
    };
    setIsDragging(true);
  };

  const handleOverlayPointerMove = (
    event: React.PointerEvent<HTMLDivElement>,
  ) => {
    const drag = dragStateRef.current;
    if (!drag) {
      return;
    }
    const point = getViewportPoint(event.clientX, event.clientY);
    setViewport({ w: point.w, h: point.h });

    if (drag.kind === 'draw') {
      setSelection(normalizeBox(drag.startX, drag.startY, point.x, point.y));
      return;
    }

    if (drag.kind === 'move') {
      const dx = point.x - drag.startX;
      const dy = point.y - drag.startY;
      const nextLeft = clamp(
        drag.origin.left + dx,
        0,
        Math.max(0, point.w - drag.origin.width),
      );
      const nextTop = clamp(
        drag.origin.top + dy,
        0,
        Math.max(0, point.h - drag.origin.height),
      );
      setSelection({
        ...drag.origin,
        left: nextLeft,
        top: nextTop,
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

  const handleOverlayPointerUp = () => {
    if (!dragStateRef.current) {
      return;
    }
    const dragKind = dragStateRef.current.kind;
    dragStateRef.current = null;
    setIsDragging(false);

    if (dragKind === 'draw') {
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

  const handleFileChange = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !file.type.startsWith('image/')) {
      return;
    }

    setIsLoadingExternal(true);
    try {
      const frame = await blobToScreenFrame(file);
      onFrameReady(frame);
    } catch {
      onError('Não foi possível abrir essa imagem para recorte.');
    } finally {
      setIsLoadingExternal(false);
    }
  };

  const handlePasteClipboard = async () => {
    setIsLoadingExternal(true);
    try {
      const result = await readClipboardContent();
      if (result.images.length > 0) {
        const frame = await blobToScreenFrame(result.images[0]);
        onFrameReady(frame);
        return;
      }
      onError(
        'Copie uma imagem (Print Screen ou Win+Shift+S) e pressione Ctrl+V aqui.',
      );
    } catch {
      onError('Pressione Ctrl+V para colar um print copiado para recorte.');
    } finally {
      setIsLoadingExternal(false);
    }
  };

  // Posicionamento inteligente da barra de ações da seleção para nunca sair da tela
  const dockWidth = Math.min(440, Math.max(280, viewport.w - 24));
  let dockTop = 0;
  let dockLeft = 12;

  if (selection && hasValidSelection) {
    const spaceBelow = viewport.h - (selection.top + selection.height);
    const spaceAbove = selection.top;
    if (spaceBelow >= 74) {
      dockTop = selection.top + selection.height + 12;
    } else if (spaceAbove >= 74) {
      dockTop = selection.top - 64;
    } else {
      dockTop = clamp(viewport.h - 72, 12, viewport.h - 60);
    }
    dockLeft = clamp(
      selection.left + selection.width / 2 - dockWidth / 2,
      12,
      Math.max(12, viewport.w - dockWidth - 12),
    );
  }

  const disabled = isBusy || isLoadingExternal;

  return (
    <div
      ref={overlayRef}
      data-print-ignore="true"
      role="dialog"
      aria-modal="true"
      aria-label="Selecionar área da tela para print"
      onPointerDown={handleBackdropPointerDown}
      onPointerMove={handleOverlayPointerMove}
      onPointerUp={handleOverlayPointerUp}
      onPointerCancel={handleOverlayPointerUp}
      className="fixed inset-0 z-50 cursor-crosshair touch-none select-none overflow-hidden"
      style={{
        backgroundColor: selection ? 'transparent' : 'rgba(8, 11, 15, 0.52)',
      }}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={(event) => void handleFileChange(event)}
        className="hidden"
        aria-hidden="true"
        tabIndex={-1}
      />

      {/* Barra flutuante superior em HTML */}
      <div
        onPointerDown={(event) => event.stopPropagation()}
        className={`pointer-events-auto absolute top-3 left-1/2 z-20 flex w-[calc(100%-24px)] max-w-2xl -translate-x-1/2 flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--vn-border)] bg-[var(--vn-card)]/95 px-3 py-2 shadow-2xl shadow-black/50 backdrop-blur-md transition-opacity duration-150 ${
          isDragging ? 'pointer-events-none opacity-25' : 'opacity-100'
        }`}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <div
            style={{
              backgroundColor: 'var(--vn-accent-soft)',
              color: 'var(--vn-accent)',
            }}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl"
          >
            <ScreenshotIcon className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-[var(--vn-text)]">
              {hasValidSelection
                ? 'Ajuste a área ou salve o print'
                : 'Arraste para selecionar o que printar'}
            </p>
            <p className="truncate text-[11px] text-[var(--vn-muted)]">
              {hasValidSelection
                ? 'Puxe as bordas para redimensionar · Enter para salvar'
                : 'Ou capture a tela inteira / cole uma imagem com Ctrl+V'}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={disabled}
            onClick={() => onCaptureSelection(null, '')}
            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-[var(--vn-border)] bg-[var(--vn-bg)] px-2.5 text-xs font-medium text-[var(--vn-text)] transition-colors duration-150 hover:border-[var(--vn-accent)] hover:bg-[var(--vn-surface-alt)] disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {isBusy ? 'Capturando...' : 'Tela inteira'}
          </button>

          <button
            type="button"
            disabled={disabled}
            onClick={() => void handlePasteClipboard()}
            title="Colar print da área de transferência (Ctrl+V)"
            className="hidden min-h-[34px] items-center gap-1.5 rounded-xl border border-[var(--vn-border)] bg-[var(--vn-bg)] px-2.5 text-xs font-medium text-[var(--vn-text)] transition-colors duration-150 hover:border-[var(--vn-accent)] hover:bg-[var(--vn-surface-alt)] disabled:opacity-50 sm:inline-flex whitespace-nowrap shrink-0"
          >
            <ClipboardIcon className="h-3.5 w-3.5 text-[var(--vn-muted)]" />
            Colar
          </button>

          <button
            type="button"
            disabled={disabled}
            onClick={() => fileInputRef.current?.click()}
            title="Abrir imagem do dispositivo para recortar"
            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-[var(--vn-border)] bg-[var(--vn-bg)] px-2.5 text-xs font-medium text-[var(--vn-text)] transition-colors duration-150 hover:border-[var(--vn-accent)] hover:bg-[var(--vn-surface-alt)] disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <ImageIcon className="h-3.5 w-3.5 text-[var(--vn-muted)]" />
            Imagem
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cancelar captura"
            title="Cancelar (Esc)"
            className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-xl border border-[var(--vn-border)] bg-[var(--vn-bg)] text-[var(--vn-muted)] transition-colors duration-150 hover:border-[#E05252]/50 hover:text-[var(--vn-text)]"
          >
            <CloseIcon className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Área selecionada interativa com recorte iluminado ao redor */}
      {selection && selection.width > 0 && selection.height > 0 && (
        <div
          onPointerDown={handleSelectionMovePointerDown}
          onDoubleClick={(event) => {
            event.stopPropagation();
            setSelection(null);
          }}
          style={{
            left: `${selection.left}px`,
            top: `${selection.top}px`,
            width: `${selection.width}px`,
            height: `${selection.height}px`,
            borderColor: 'var(--vn-accent)',
            boxShadow: '0 0 0 9999px rgba(8, 11, 15, 0.62)',
          }}
          className="absolute z-10 cursor-move border-2 ring-1 ring-white/25"
        >
          {/* Grade discreta dos terços para precisão visual */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3 opacity-30"
          >
            <div className="border-r border-b border-white/40" />
            <div className="border-r border-b border-white/40" />
            <div className="border-b border-white/40" />
            <div className="border-r border-b border-white/40" />
            <div className="border-r border-b border-white/40" />
            <div className="border-b border-white/40" />
            <div className="border-r border-white/40" />
            <div className="border-r border-white/40" />
            <div />
          </div>

          {/* Etiqueta com dimensões em pixels */}
          <span
            style={{
              backgroundColor: 'var(--vn-accent)',
              color: 'var(--vn-accent-ink)',
            }}
            className={`pointer-events-none absolute left-0 rounded-md px-2 py-0.5 text-[11px] font-semibold tabular-nums whitespace-nowrap shadow-md ${
              selection.top >= 32 ? '-top-7' : 'top-2 left-2'
            }`}
          >
            {Math.round(selection.width)} × {Math.round(selection.height)} px
          </span>

          {/* 8 alças de redimensionamento quando soltar o mouse */}
          {hasValidSelection && !isDragging && (
            <>
              {(
                [
                  {
                    id: 'nw',
                    pos: '-top-1.5 -left-1.5 cursor-nwse-resize',
                    label: 'Redimensionar canto superior esquerdo',
                  },
                  {
                    id: 'ne',
                    pos: '-top-1.5 -right-1.5 cursor-nesw-resize',
                    label: 'Redimensionar canto superior direito',
                  },
                  {
                    id: 'sw',
                    pos: '-bottom-1.5 -left-1.5 cursor-nesw-resize',
                    label: 'Redimensionar canto inferior esquerdo',
                  },
                  {
                    id: 'se',
                    pos: '-bottom-1.5 -right-1.5 cursor-nwse-resize',
                    label: 'Redimensionar canto inferior direito',
                  },
                ] as const
              ).map((corner) => (
                <button
                  key={corner.id}
                  type="button"
                  aria-label={corner.label}
                  onPointerDown={(event) =>
                    handleResizePointerDown(corner.id, event)
                  }
                  style={{
                    borderColor: 'var(--vn-accent)',
                    backgroundColor: '#FFFFFF',
                  }}
                  className={`absolute h-3.5 w-3.5 rounded-full border-2 shadow-sm transition-transform hover:scale-125 ${corner.pos}`}
                />
              ))}

              {(
                [
                  {
                    id: 'n',
                    pos: '-top-1 left-1/2 -translate-x-1/2 h-2 w-6 cursor-ns-resize',
                    label: 'Redimensionar borda superior',
                  },
                  {
                    id: 's',
                    pos: '-bottom-1 left-1/2 -translate-x-1/2 h-2 w-6 cursor-ns-resize',
                    label: 'Redimensionar borda inferior',
                  },
                  {
                    id: 'w',
                    pos: 'top-1/2 -left-1 -translate-y-1/2 h-6 w-2 cursor-ew-resize',
                    label: 'Redimensionar borda esquerda',
                  },
                  {
                    id: 'e',
                    pos: 'top-1/2 -right-1 -translate-y-1/2 h-6 w-2 cursor-ew-resize',
                    label: 'Redimensionar borda direita',
                  },
                ] as const
              ).map((edge) => (
                <button
                  key={edge.id}
                  type="button"
                  aria-label={edge.label}
                  onPointerDown={(event) =>
                    handleResizePointerDown(edge.id, event)
                  }
                  style={{
                    backgroundColor: 'var(--vn-accent)',
                  }}
                  className={`absolute rounded-full border border-white/80 shadow-sm ${edge.pos}`}
                />
              ))}
            </>
          )}
        </div>
      )}

      {/* Dock flutuante junto da seleção para legendar e salvar */}
      {selection && hasValidSelection && !isDragging && (
        <div
          onPointerDown={(event) => event.stopPropagation()}
          style={{
            left: `${dockLeft}px`,
            top: `${dockTop}px`,
            width: `${dockWidth}px`,
          }}
          className="vn-animate-fade-up absolute z-20 flex flex-wrap items-center gap-1.5 rounded-2xl border border-[var(--vn-border)] bg-[var(--vn-card)]/95 p-1.5 shadow-2xl shadow-black/60 backdrop-blur-md"
        >
          <input
            ref={captionInputRef}
            type="text"
            value={caption}
            onChange={(event) => setCaption(event.target.value)}
            placeholder="Legenda opcional..."
            aria-label="Legenda opcional para o print"
            className="min-w-[120px] flex-1 rounded-xl border border-[var(--vn-border)] bg-[var(--vn-bg)] px-2.5 py-1.5 text-xs text-[var(--vn-text)] placeholder:text-[var(--vn-muted)] focus:border-[var(--vn-accent)] focus:outline-none"
          />

          <button
            type="button"
            disabled={disabled}
            onClick={() => setSelection(null)}
            className="min-h-[32px] rounded-xl border border-[var(--vn-border)] bg-[var(--vn-bg)] px-2.5 text-xs font-medium text-[var(--vn-muted)] transition-colors duration-150 hover:text-[var(--vn-text)] disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            Refazer
          </button>

          <button
            type="button"
            disabled={disabled}
            onClick={() =>
              onCaptureSelection(
                {
                  x: selection.left,
                  y: selection.top,
                  width: selection.width,
                  height: selection.height,
                },
                caption.trim(),
              )
            }
            style={{
              backgroundColor: 'var(--vn-accent)',
              color: 'var(--vn-accent-ink)',
            }}
            className="inline-flex min-h-[32px] items-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition-opacity duration-150 hover:opacity-90 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <CheckIcon className="h-3.5 w-3.5 stroke-[2.25]" />
            {isBusy ? 'Salvando...' : 'Salvar print'}
          </button>
        </div>
      )}
    </div>
  );
}
