import type { CSSProperties } from 'react';
import {
  AppearanceSettings,
  CardShadowStyle,
  DEFAULT_APPEARANCE,
  FontFamilyId,
  FontWeightValue,
  TabIconId,
  ThemePresetId,
  TimestampPosition,
} from '../types/note';

export interface FontOption {
  id: FontFamilyId;
  label: string;
  stack: string;
}

export interface ThemePreset {
  id: Exclude<ThemePresetId, 'custom'>;
  label: string;
  bgColor: string;
  cardBgColor: string;
  tabBarBgColor: string;
  inputBgColor: string;
  borderColor: string;
  accentColor: string;
  textColor: string;
  mutedTextColor: string;
}

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: 'graphite',
    label: 'Grafite Esmeralda',
    bgColor: '#161A1D',
    cardBgColor: '#1E2429',
    tabBarBgColor: '#121619',
    inputBgColor: '#1E2429',
    borderColor: '#2E363E',
    accentColor: '#19B57A',
    textColor: '#ECF1F4',
    mutedTextColor: '#8B96A1',
  },
  {
    id: 'midnight',
    label: 'Meia-Noite Azul',
    bgColor: '#0D1117',
    cardBgColor: '#161B22',
    tabBarBgColor: '#090D12',
    inputBgColor: '#161B22',
    borderColor: '#2B3440',
    accentColor: '#3B82F6',
    textColor: '#F0F6FC',
    mutedTextColor: '#8B949E',
  },
  {
    id: 'violet',
    label: 'Roxo Neon',
    bgColor: '#110E1A',
    cardBgColor: '#1A1526',
    tabBarBgColor: '#0C0913',
    inputBgColor: '#1A1526',
    borderColor: '#312847',
    accentColor: '#A855F7',
    textColor: '#F3EFFB',
    mutedTextColor: '#9E93B8',
  },
  {
    id: 'amber',
    label: 'Âmbar Quente',
    bgColor: '#141210',
    cardBgColor: '#1E1B18',
    tabBarBgColor: '#0F0D0B',
    inputBgColor: '#1E1B18',
    borderColor: '#363029',
    accentColor: '#F59E0B',
    textColor: '#F5F2EB',
    mutedTextColor: '#A69D8F',
  },
  {
    id: 'rose',
    label: 'Rosa Cobre',
    bgColor: '#161114',
    cardBgColor: '#21191D',
    tabBarBgColor: '#110C0F',
    inputBgColor: '#21191D',
    borderColor: '#3A2B32',
    accentColor: '#EC4899',
    textColor: '#F7EFF3',
    mutedTextColor: '#AE97A3',
  },
  {
    id: 'light',
    label: 'Claro Papel',
    bgColor: '#F2F4F7',
    cardBgColor: '#FFFFFF',
    tabBarBgColor: '#E5E9F0',
    inputBgColor: '#FFFFFF',
    borderColor: '#D5DCE4',
    accentColor: '#10B981',
    textColor: '#111827',
    mutedTextColor: '#5B6472',
  },
];

export const CARD_SHADOW_OPTIONS: { value: CardShadowStyle; label: string }[] = [
  { value: 'none', label: 'Plana (sem sombra)' },
  { value: 'soft', label: 'Suave' },
  { value: 'strong', label: 'Destacada' },
];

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
const VALID_THEME_IDS = new Set<ThemePresetId>([
  'graphite',
  'midnight',
  'violet',
  'amber',
  'rose',
  'light',
  'custom',
]);
const VALID_SHADOWS = new Set<CardShadowStyle>(['none', 'soft', 'strong']);
export const VALID_TAB_ICON_IDS = new Set<TabIconId>([
  'folder',
  'star',
  'briefcase',
  'home',
  'cart',
  'heart',
  'bolt',
  'bookmark',
  'check',
  'music',
]);

export function sanitizeOptionalTabColor(value: unknown): string | undefined {
  return isValidHexColor(value) ? value.toUpperCase() : undefined;
}

export function sanitizeOptionalTabIcon(value: unknown): TabIconId | undefined {
  return typeof value === 'string' && VALID_TAB_ICON_IDS.has(value as TabIconId)
    ? (value as TabIconId)
    : undefined;
}

export function getFontFamilyStack(fontId: FontFamilyId): string {
  return (
    FONT_OPTIONS.find((item) => item.id === fontId)?.stack ??
    FONT_OPTIONS[0].stack
  );
}

export function getCardShadowCss(shadow: CardShadowStyle): string | undefined {
  if (shadow === 'soft') {
    return '0 4px 14px -2px rgba(0, 0, 0, 0.28)';
  }
  if (shadow === 'strong') {
    return '0 10px 26px -4px rgba(0, 0, 0, 0.5)';
  }
  return undefined;
}

function isValidHexColor(value: unknown): value is string {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value);
}

function sanitizeHexColor(value: unknown, fallback: string): string {
  return isValidHexColor(value) ? value.toUpperCase() : fallback;
}

export function getContrastInk(hex: string): string {
  if (!isValidHexColor(hex)) {
    return '#071A12';
  }
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return luminance > 0.52 ? '#071A12' : '#FFFFFF';
}

export function getAppearanceCssVars(
  appearance: AppearanceSettings,
): CSSProperties {
  return {
    fontFamily: getFontFamilyStack(appearance.fontFamily),
    '--vn-bg': appearance.bgColor,
    '--vn-surface-alt': `color-mix(in srgb, ${appearance.bgColor} 92%, ${appearance.textColor})`,
    '--vn-tabbar-bg': appearance.tabBarBgColor,
    '--vn-input-bg': appearance.inputBgColor,
    '--vn-card': appearance.cardBgColor,
    '--vn-card-hover': `color-mix(in srgb, ${appearance.cardBgColor} 92%, ${appearance.textColor})`,
    '--vn-border': appearance.borderColor,
    '--vn-border-subtle': `color-mix(in srgb, ${appearance.borderColor} 70%, ${appearance.bgColor})`,
    '--vn-accent': appearance.accentColor,
    '--vn-accent-soft': `color-mix(in srgb, ${appearance.accentColor} 16%, ${appearance.bgColor})`,
    '--vn-accent-ink': getContrastInk(appearance.accentColor),
    '--vn-text': appearance.textColor,
    '--vn-muted': appearance.mutedTextColor,
  } as CSSProperties;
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

  const themeId =
    typeof obj.themeId === 'string' &&
    VALID_THEME_IDS.has(obj.themeId as ThemePresetId)
      ? (obj.themeId as ThemePresetId)
      : DEFAULT_APPEARANCE.themeId;

  const cardShadow =
    typeof obj.cardShadow === 'string' &&
    VALID_SHADOWS.has(obj.cardShadow as CardShadowStyle)
      ? (obj.cardShadow as CardShadowStyle)
      : DEFAULT_APPEARANCE.cardShadow;

  const principalTabName =
    typeof obj.principalTabName === 'string' && obj.principalTabName.trim()
      ? obj.principalTabName.trim().slice(0, 40)
      : DEFAULT_APPEARANCE.principalTabName;

  const bgColor = sanitizeHexColor(obj.bgColor, DEFAULT_APPEARANCE.bgColor);
  const cardBgColor = sanitizeHexColor(
    obj.cardBgColor,
    DEFAULT_APPEARANCE.cardBgColor,
  );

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
    cardGap: clampNumber(obj.cardGap, 4, 28, DEFAULT_APPEARANCE.cardGap),
    cardRadius: clampNumber(
      obj.cardRadius,
      0,
      24,
      DEFAULT_APPEARANCE.cardRadius,
    ),
    cardBorderWidth: clampNumber(
      obj.cardBorderWidth,
      0,
      3,
      DEFAULT_APPEARANCE.cardBorderWidth,
    ),
    cardShadow,
    timestampSize: clampNumber(
      obj.timestampSize,
      10,
      18,
      DEFAULT_APPEARANCE.timestampSize,
    ),
    timestampPosition,
    themeId,
    bgColor,
    cardBgColor,
    tabBarBgColor: sanitizeHexColor(
      obj.tabBarBgColor,
      DEFAULT_APPEARANCE.tabBarBgColor,
    ),
    inputBgColor: sanitizeHexColor(
      obj.inputBgColor,
      cardBgColor || DEFAULT_APPEARANCE.inputBgColor,
    ),
    borderColor: sanitizeHexColor(
      obj.borderColor,
      DEFAULT_APPEARANCE.borderColor,
    ),
    accentColor: sanitizeHexColor(
      obj.accentColor,
      DEFAULT_APPEARANCE.accentColor,
    ),
    textColor: sanitizeHexColor(obj.textColor, DEFAULT_APPEARANCE.textColor),
    mutedTextColor: sanitizeHexColor(
      obj.mutedTextColor,
      DEFAULT_APPEARANCE.mutedTextColor,
    ),
    principalTabName,
    ...(sanitizeOptionalTabColor(obj.principalTabColor)
      ? { principalTabColor: sanitizeOptionalTabColor(obj.principalTabColor) }
      : {}),
    ...(sanitizeOptionalTabIcon(obj.principalTabIcon)
      ? { principalTabIcon: sanitizeOptionalTabIcon(obj.principalTabIcon) }
      : {}),
    principalTabIndex: Math.max(
      0,
      Math.round(clampNumber(obj.principalTabIndex, 0, 500, 0)),
    ),
    tabHeight: clampNumber(
      obj.tabHeight,
      26,
      56,
      DEFAULT_APPEARANCE.tabHeight,
    ),
    tabPaddingX: clampNumber(
      obj.tabPaddingX,
      8,
      32,
      DEFAULT_APPEARANCE.tabPaddingX,
    ),
    tabFontSize: clampNumber(
      obj.tabFontSize,
      10,
      18,
      DEFAULT_APPEARANCE.tabFontSize,
    ),
    tabRadius: clampNumber(obj.tabRadius, 0, 20, DEFAULT_APPEARANCE.tabRadius),
    tabGap: clampNumber(obj.tabGap, 0, 16, DEFAULT_APPEARANCE.tabGap),
    tabMaxWidth: clampNumber(
      obj.tabMaxWidth,
      80,
      260,
      DEFAULT_APPEARANCE.tabMaxWidth,
    ),
    searchHeight: clampNumber(
      obj.searchHeight,
      34,
      60,
      DEFAULT_APPEARANCE.searchHeight,
    ),
    searchWidthPercent: clampNumber(
      obj.searchWidthPercent,
      50,
      100,
      DEFAULT_APPEARANCE.searchWidthPercent,
    ),
    searchRadius: clampNumber(
      obj.searchRadius,
      0,
      24,
      DEFAULT_APPEARANCE.searchRadius,
    ),
    searchFontSize: clampNumber(
      obj.searchFontSize,
      12,
      20,
      DEFAULT_APPEARANCE.searchFontSize,
    ),
    topSectionPaddingY: clampNumber(
      obj.topSectionPaddingY,
      4,
      28,
      DEFAULT_APPEARANCE.topSectionPaddingY,
    ),
    composerMinHeight: clampNumber(
      obj.composerMinHeight,
      36,
      96,
      DEFAULT_APPEARANCE.composerMinHeight,
    ),
    composerWidthPercent: clampNumber(
      obj.composerWidthPercent,
      50,
      100,
      DEFAULT_APPEARANCE.composerWidthPercent,
    ),
    composerRadius: clampNumber(
      obj.composerRadius,
      4,
      32,
      DEFAULT_APPEARANCE.composerRadius,
    ),
    composerFontSize: clampNumber(
      obj.composerFontSize,
      12,
      22,
      DEFAULT_APPEARANCE.composerFontSize,
    ),
    micButtonSize: clampNumber(
      obj.micButtonSize,
      36,
      68,
      DEFAULT_APPEARANCE.micButtonSize,
    ),
    bottomBarPaddingY: clampNumber(
      obj.bottomBarPaddingY,
      4,
      24,
      DEFAULT_APPEARANCE.bottomBarPaddingY,
    ),
    showShortcutHints:
      typeof obj.showShortcutHints === 'boolean'
        ? obj.showShortcutHints
        : DEFAULT_APPEARANCE.showShortcutHints,
  };
}
