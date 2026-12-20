import {
  AppearanceSettings,
  DEFAULT_APPEARANCE,
  FontFamilyId,
  FontWeightValue,
  TimestampPosition,
} from '../types/note';

export interface FontOption {
  id: FontFamilyId;
  label: string;
  stack: string;
}

export const FONT_OPTIONS: FontOption[] = [
  {
    id: 'poppins',
    label: 'Poppins',
    stack:
      "'Poppins', ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif",
  },
  {
    id: 'inter',
    label: 'Inter',
    stack:
      "'Inter', ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif",
  },
  {
    id: 'jakarta',
    label: 'Plus Jakarta Sans',
    stack:
      "'Plus Jakarta Sans', ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif",
  },
  {
    id: 'outfit',
    label: 'Outfit',
    stack:
      "'Outfit', ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif",
  },
  {
    id: 'space-grotesk',
    label: 'Space Grotesk',
    stack:
      "'Space Grotesk', ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif",
  },
  {
    id: 'dm-sans',
    label: 'DM Sans',
    stack:
      "'DM Sans', ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif",
  },
  {
    id: 'jetbrains-mono',
    label: 'JetBrains Mono',
    stack:
      "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
  },
  {
    id: 'system',
    label: 'Padrão do sistema',
    stack:
      "ui-sans-serif, system-ui, -apple-system, 'Ubuntu', 'Segoe UI', 'Cantarell', 'Noto Sans', sans-serif",
  },
];

export const FONT_WEIGHT_OPTIONS: { value: FontWeightValue; label: string }[] = [
  { value: 300, label: '300 · Leve' },
  { value: 400, label: '400 · Normal' },
  { value: 500, label: '500 · Médio' },
  { value: 600, label: '600 · Seminegrito' },
  { value: 700, label: '700 · Negrito' },
  { value: 800, label: '800 · Extranegrito' },
];

export const TIMESTAMP_POSITION_OPTIONS: {
  value: TimestampPosition;
  label: string;
}[] = [
  { value: 'top-left', label: 'Topo · Esquerda' },
  { value: 'top-right', label: 'Topo · Direita' },
  { value: 'bottom-left', label: 'Embaixo · Esquerda' },
  { value: 'bottom-right', label: 'Embaixo · Direita' },
  { value: 'hidden', label: 'Ocultar horário' },
];

const VALID_FONT_IDS = new Set<FontFamilyId>(FONT_OPTIONS.map((opt) => opt.id));
const VALID_WEIGHTS = new Set<FontWeightValue>([300, 400, 500, 600, 700, 800]);
const VALID_TIMESTAMP_POSITIONS = new Set<TimestampPosition>([
  'top-left',
  'top-right',
  'bottom-left',
  'bottom-right',
  'hidden',
]);

export function getFontFamilyStack(fontId: FontFamilyId): string {
  return (
    FONT_OPTIONS.find((item) => item.id === fontId)?.stack ??
    FONT_OPTIONS[0].stack
  );
}

function clampNumber(
  value: unknown,
  min: number,
  max: number,
  fallback: number,
): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, value));
}

export function sanitizeAppearance(raw: unknown): AppearanceSettings {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_APPEARANCE };
  }
  const obj = raw as Record<string, unknown>;

  const fontFamily =
    typeof obj.fontFamily === 'string' &&
    VALID_FONT_IDS.has(obj.fontFamily as FontFamilyId)
      ? (obj.fontFamily as FontFamilyId)
      : DEFAULT_APPEARANCE.fontFamily;

  const fontWeight =
    typeof obj.fontWeight === 'number' &&
    VALID_WEIGHTS.has(obj.fontWeight as FontWeightValue)
      ? (obj.fontWeight as FontWeightValue)
      : DEFAULT_APPEARANCE.fontWeight;

  const timestampPosition =
    typeof obj.timestampPosition === 'string' &&
    VALID_TIMESTAMP_POSITIONS.has(obj.timestampPosition as TimestampPosition)
      ? (obj.timestampPosition as TimestampPosition)
      : DEFAULT_APPEARANCE.timestampPosition;

  return {
    fontFamily,
    fontWeight,
    fontSize: clampNumber(obj.fontSize, 12, 24, DEFAULT_APPEARANCE.fontSize),
    lineHeight: Number(
      clampNumber(obj.lineHeight, 1.2, 2.2, DEFAULT_APPEARANCE.lineHeight).toFixed(
        2,
      ),
    ),
    cardWidthPercent: clampNumber(
      obj.cardWidthPercent,
      45,
      100,
      DEFAULT_APPEARANCE.cardWidthPercent,
    ),
    cardMinHeight: clampNumber(
      obj.cardMinHeight,
      0,
      280,
      DEFAULT_APPEARANCE.cardMinHeight,
    ),
    cardPaddingY: clampNumber(
      obj.cardPaddingY,
      6,
      36,
      DEFAULT_APPEARANCE.cardPaddingY,
    ),
    timestampSize: clampNumber(
      obj.timestampSize,
      10,
      18,
      DEFAULT_APPEARANCE.timestampSize,
    ),
    timestampPosition,
  };
}
