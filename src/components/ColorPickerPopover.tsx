import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AppearanceSettings } from '../types/note';
import { getAppearanceCssVars } from '../utils/appearance';

interface HsvColor {
  h: number; // 0..360
  s: number; // 0..1
  v: number; // 0..1
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function isValidHex(hex: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(hex);
}

function hexToHsv(hex: string): HsvColor {
  const safe = isValidHex(hex) ? hex : '#19B57A';
  const r = parseInt(safe.slice(1, 3), 16) / 255;
  const g = parseInt(safe.slice(3, 5), 16) / 255;
  const b = parseInt(safe.slice(5, 7), 16) / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;

  let h = 0;
  if (delta !== 0) {
    if (max === r) {
      h = ((g - b) / delta) % 6;
    } else if (max === g) {
      h = (b - r) / delta + 2;
    } else {
      h = (r - g) / delta + 4;
    }
    h = Math.round(h * 60);
    if (h < 0) h += 360;
  }

  const s = max === 0 ? 0 : delta / max;
  const v = max;

  return { h, s, v };
}

function hsvToHex({ h, s, v }: HsvColor): string {
  const c = v * s;
  const hp = ((h % 360) + 360) % 360 / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  let r1 = 0;
  let g1 = 0;
  let b1 = 0;

  if (hp >= 0 && hp < 1) {
    r1 = c; g1 = x; b1 = 0;
  } else if (hp >= 1 && hp < 2) {
    r1 = x; g1 = c; b1 = 0;
  } else if (hp >= 2 && hp < 3) {
    r1 = 0; g1 = c; b1 = x;
  } else if (hp >= 3 && hp < 4) {
    r1 = 0; g1 = x; b1 = c;
  } else if (hp >= 4 && hp < 5) {
    r1 = x; g1 = 0; b1 = c;
  } else {
    r1 = c; g1 = 0; b1 = x;
  }

  const m = v - c;
  const toHex = (n: number) =>
    Math.round(clamp(n, 0, 1) * 255)
      .toString(16)
      .padStart(2, '0');

  return `#${toHex(r1 + m)}${toHex(g1 + m)}${toHex(b1 + m)}`.toUpperCase();
}

interface EyeDropperResult {
  sRGBHex: string;
}

interface EyeDropperInstance {
  open: () => Promise<EyeDropperResult>;
}

type EyeDropperConstructor = new () => EyeDropperInstance;

function getEyeDropperCtor(): EyeDropperConstructor | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const win = window as unknown as { EyeDropper?: EyeDropperConstructor };
  return typeof win.EyeDropper === 'function' ? win.EyeDropper : null;
}

interface ColorPickerButtonProps {
  value: string;
  appearance: AppearanceSettings;
  ariaLabel: string;
  title?: string;
  variant: 'rainbow' | 'swatch';
  sizeClass?: string;
  onChange: (hex: string) => void;
}

const POPOVER_WIDTH = 256;
const POPOVER_EST_HEIGHT = 258;
const VIEWPORT_MARGIN = 12;

export function ColorPickerButton({
  value,
  appearance,
  ariaLabel,
  title,
  variant,
  sizeClass,
  onChange,
}: ColorPickerButtonProps) {
  const [open, setOpen] = useState(false);
  const [hsv, setHsv] = useState<HsvColor>(() => hexToHsv(value));
  const [hexDraft, setHexDraft] = useState(() => value.toUpperCase());
  const [coords, setCoords] = useState<{ left: number; top: number } | null>(
    null,
  );

  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const svAreaRef = useRef<HTMLDivElement>(null);
  const hueBarRef = useRef<HTMLDivElement>(null);
  const lastEmittedHexRef = useRef(value.toUpperCase());

  const supportsEyeDropper = getEyeDropperCtor() !== null;

  useEffect(() => {
    const normalized = value.toUpperCase();
    if (normalized !== lastEmittedHexRef.current) {
      lastEmittedHexRef.current = normalized;
      setHsv(hexToHsv(normalized));
      setHexDraft(normalized);
    }
  }, [value]);

  const emitHex = useCallback(
    (nextHsv: HsvColor) => {
      const hex = hsvToHex(nextHsv);
      lastEmittedHexRef.current = hex;
      setHsv(nextHsv);
      setHexDraft(hex);
      onChange(hex);
    },
    [onChange],
  );

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) {
      return;
    }
    const rect = trigger.getBoundingClientRect();
    const measuredH = popoverRef.current?.offsetHeight || POPOVER_EST_HEIGHT;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const width = Math.min(POPOVER_WIDTH, vw - VIEWPORT_MARGIN * 2);

    // Alinha pela borda direita do botão para nunca cortar na direita da tela
    let left = rect.right - width;
    left = clamp(left, VIEWPORT_MARGIN, vw - width - VIEWPORT_MARGIN);

    const spaceBelow = vh - rect.bottom - VIEWPORT_MARGIN;
    const spaceAbove = rect.top - VIEWPORT_MARGIN;
    let top: number;
    if (spaceBelow >= measuredH || spaceBelow >= spaceAbove) {
      top = rect.bottom + 8;
    } else {
      top = rect.top - measuredH - 8;
    }
    top = clamp(top, VIEWPORT_MARGIN, vh - measuredH - VIEWPORT_MARGIN);

    setCoords({ left, top });
  }, []);

  useLayoutEffect(() => {
    if (!open) {
      setCoords(null);
      return;
    }
    updatePosition();
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) {
      return undefined;
    }

    const handleReposition = () => updatePosition();

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) {
        return;
      }
      if (
        popoverRef.current?.contains(target) ||
        triggerRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);
    document.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown, true);

    return () => {
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
      document.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [open, updatePosition]);

  const updateSvFromPointer = (clientX: number, clientY: number) => {
    const area = svAreaRef.current;
    if (!area) {
      return;
    }
    const rect = area.getBoundingClientRect();
    const s = clamp((clientX - rect.left) / Math.max(1, rect.width), 0, 1);
    const v = clamp(1 - (clientY - rect.top) / Math.max(1, rect.height), 0, 1);
    emitHex({ h: hsv.h, s, v });
  };

  const updateHueFromPointer = (clientX: number) => {
    const bar = hueBarRef.current;
    if (!bar) {
      return;
    }
    const rect = bar.getBoundingClientRect();
    const ratio = clamp((clientX - rect.left) / Math.max(1, rect.width), 0, 1);
    emitHex({ h: ratio * 360, s: hsv.s, v: hsv.v });
  };

  const handleSvPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    updateSvFromPointer(event.clientX, event.clientY);
  };

  const handleSvPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) {
      return;
    }
    updateSvFromPointer(event.clientX, event.clientY);
  };

  const handleHuePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    updateHueFromPointer(event.clientX);
  };

  const handleHuePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) {
      return;
    }
    updateHueFromPointer(event.clientX);
  };

  const handleHexChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const raw = event.target.value.trim().toUpperCase();
    const withHash = raw.startsWith('#') ? raw : `#${raw}`;
    const sanitized = withHash.slice(0, 7);
    setHexDraft(sanitized);
    if (isValidHex(sanitized)) {
      lastEmittedHexRef.current = sanitized;
      setHsv(hexToHsv(sanitized));
      onChange(sanitized);
    }
  };

  const handleHexBlur = () => {
    if (!isValidHex(hexDraft)) {
      setHexDraft(value.toUpperCase());
    }
  };

  const handleEyeDropper = async () => {
    const Ctor = getEyeDropperCtor();
    if (!Ctor) {
      return;
    }
    try {
      const dropper = new Ctor();
      const result = await dropper.open();
      if (result?.sRGBHex && isValidHex(result.sRGBHex)) {
        const hex = result.sRGBHex.toUpperCase();
        lastEmittedHexRef.current = hex;
        setHsv(hexToHsv(hex));
        setHexDraft(hex);
        onChange(hex);
      }
    } catch {
      // Usuário cancelou o conta-gotas
    }
  };

  const pureHueHex = hsvToHex({ h: hsv.h, s: 1, v: 1 });
  const portalTarget =
    typeof document !== 'undefined'
      ? ((document.fullscreenElement as HTMLElement | null) ?? document.body)
      : null;

  const buttonStyle: React.CSSProperties =
    variant === 'rainbow'
      ? {
          background:
            'conic-gradient(#ef4444, #f59e0b, #10b981, #3b82f6, #a855f7, #ec4899, #ef4444)',
          boxShadow: open
            ? '0 0 0 2px var(--vn-bg), 0 0 0 3.5px var(--vn-accent)'
            : 'inset 0 0 0 1px rgba(0,0,0,0.2)',
        }
      : {
          backgroundColor: value,
          boxShadow: open
            ? '0 0 0 2px var(--vn-bg), 0 0 0 3.5px var(--vn-accent)'
            : 'inset 0 0 0 1px rgba(128,128,128,0.4)',
        };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-haspopup="dialog"
        title={title}
        style={buttonStyle}
        className={`relative shrink-0 cursor-pointer transition-transform duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:scale-110 ${
          sizeClass ??
          (variant === 'rainbow'
            ? 'h-6 w-6 rounded-full'
            : 'h-6 w-6 rounded-md')
        }`}
      />

      {open &&
        portalTarget &&
        createPortal(
          <div
            ref={popoverRef}
            data-color-popover="true"
            role="dialog"
            aria-label={ariaLabel}
            style={{
              ...getAppearanceCssVars(appearance),
              position: 'fixed',
              zIndex: 120,
              width: `min(${POPOVER_WIDTH}px, calc(100vw - ${VIEWPORT_MARGIN * 2}px))`,
              left: coords ? `${coords.left}px` : undefined,
              top: coords ? `${coords.top}px` : undefined,
              visibility: coords ? 'visible' : 'hidden',
              backgroundColor: 'var(--vn-card)',
              borderColor: 'var(--vn-border)',
            }}
            className="vn-animate-fade-up select-none rounded-2xl border p-3 shadow-[0_14px_38px_rgba(0,0,0,0.45)]"
          >
            {/* Área 2D de Saturação e Brilho */}
            <div
              ref={svAreaRef}
              onPointerDown={handleSvPointerDown}
              onPointerMove={handleSvPointerMove}
              style={{
                backgroundColor: pureHueHex,
                backgroundImage:
                  'linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, transparent)',
              }}
              className="relative h-[148px] w-full cursor-crosshair touch-none rounded-xl"
            >
              <span
                aria-hidden="true"
                style={{
                  left: `${hsv.s * 100}%`,
                  top: `${(1 - hsv.v) * 100}%`,
                  backgroundColor: value,
                  boxShadow:
                    '0 0 0 2px #FFFFFF, 0 2px 6px rgba(0,0,0,0.55)',
                }}
                className="pointer-events-none absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full"
              />
            </div>

            {/* Controle de matiz (arco-íris) */}
            <div
              ref={hueBarRef}
              onPointerDown={handleHuePointerDown}
              onPointerMove={handleHuePointerMove}
              style={{
                background:
                  'linear-gradient(to right, #ff0000 0%, #ffff00 17%, #00ff00 33%, #00ffff 50%, #0000ff 67%, #ff00ff 83%, #ff0000 100%)',
              }}
              className="relative mt-3 h-3.5 w-full cursor-pointer touch-none rounded-full"
            >
              <span
                aria-hidden="true"
                style={{
                  left: `${(hsv.h / 360) * 100}%`,
                  backgroundColor: pureHueHex,
                  boxShadow:
                    '0 0 0 2px #FFFFFF, 0 1px 4px rgba(0,0,0,0.5)',
                }}
                className="pointer-events-none absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full"
              />
            </div>

            {/* Prévia, código HEX e conta-gotas */}
            <div className="mt-3 flex items-center gap-2">
              <span
                aria-hidden="true"
                style={{
                  backgroundColor: value,
                  boxShadow: 'inset 0 0 0 1px rgba(128,128,128,0.35)',
                }}
                className="h-8 w-8 shrink-0 rounded-lg"
              />
              <input
                type="text"
                value={hexDraft}
                onChange={handleHexChange}
                onBlur={handleHexBlur}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    setOpen(false);
                  }
                }}
                maxLength={7}
                spellCheck={false}
                aria-label="Código hexadecimal da cor"
                className="h-8 min-w-0 flex-1 rounded-lg border border-[var(--vn-border-subtle)] bg-[var(--vn-bg)] px-2.5 text-[13px] font-medium text-[var(--vn-text)] tabular-nums focus:border-[var(--vn-accent)] focus:outline-none"
              />
              {supportsEyeDropper && (
                <button
                  type="button"
                  onClick={() => void handleEyeDropper()}
                  title="Capturar cor da tela"
                  aria-label="Capturar cor da tela"
                  className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-[var(--vn-bg)] text-[var(--vn-muted)] transition-colors duration-150 hover:text-[var(--vn-text)]"
                >
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={1.8}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                    className="h-4 w-4"
                  >
                    <path d="m2 22 1-1h3l9-9" />
                    <path d="M3 21v-3l9-9" />
                    <path d="m15 6 3.4-3.4a2.1 2.1 0 1 1 3 3L18 9l.4.4a2.1 2.1 0 1 1-3 3l-3.8-3.8a2.1 2.1 0 1 1 3-3l.4.4Z" />
                  </svg>
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="h-8 shrink-0 cursor-pointer rounded-lg px-2.5 text-[13px] font-medium text-[var(--vn-muted)] transition-colors duration-150 hover:bg-[var(--vn-bg)] hover:text-[var(--vn-text)]"
              >
                OK
              </button>
            </div>
          </div>,
          portalTarget,
        )}
    </>
  );
}
