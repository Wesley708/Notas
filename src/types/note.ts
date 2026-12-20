export type SpeechLanguage = 'pt-BR' | 'en-US' | 'es-ES';

export type NoteFilter = 'all' | 'pinned' | 'today';

export type FontFamilyId =
  | 'poppins'
  | 'inter'
  | 'jakarta'
  | 'outfit'
  | 'space-grotesk'
  | 'dm-sans'
  | 'jetbrains-mono'
  | 'system';

export type FontWeightValue = 300 | 400 | 500 | 600 | 700 | 800;

export type TimestampPosition =
  | 'top-left'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-right'
  | 'hidden';

export type ThemePresetId =
  | 'graphite'
  | 'midnight'
  | 'violet'
  | 'amber'
  | 'rose'
  | 'light'
  | 'custom';

export type CardShadowStyle = 'none' | 'soft' | 'strong';

export interface AppearanceSettings {
  fontFamily: FontFamilyId;
  fontWeight: FontWeightValue;
  fontSize: number;
  lineHeight: number;
  cardWidthPercent: number;
  cardMinHeight: number;
  cardPaddingY: number;
  cardGap: number;
  cardRadius: number;
  cardBorderWidth: number;
  cardShadow: CardShadowStyle;
  timestampSize: number;
  timestampPosition: TimestampPosition;
  themeId: ThemePresetId;
  bgColor: string;
  cardBgColor: string;
  borderColor: string;
  accentColor: string;
  textColor: string;
  mutedTextColor: string;
}

export interface NoteFolder {
  id: string;
  name: string;
  createdAt: number;
}

export interface NoteImage {
  id: string;
  dataUrl: string;
  name?: string;
}

export interface Note {
  id: string;
  text: string;
  createdAt: number;
  updatedAt: number;
  pinned: boolean;
  durationSec: number | null;
  images?: NoteImage[];
  order?: number;
  folderId?: string;
}

export interface VozNotaSettings {
  language: SpeechLanguage;
  soundFeedback: boolean;
  appearance: AppearanceSettings;
}

export interface VozNotaStorage {
  version: 1;
  notes: Note[];
  folders?: NoteFolder[];
  settings: VozNotaSettings;
}

export const STORAGE_KEY = 'voznota_v1';

export const DEFAULT_APPEARANCE: AppearanceSettings = {
  fontFamily: 'poppins',
  fontWeight: 400,
  fontSize: 15,
  lineHeight: 1.6,
  cardWidthPercent: 100,
  cardMinHeight: 0,
  cardPaddingY: 14,
  cardGap: 12,
  cardRadius: 12,
  cardBorderWidth: 1,
  cardShadow: 'none',
  timestampSize: 12,
  timestampPosition: 'top-left',
  themeId: 'graphite',
  bgColor: '#161A1D',
  cardBgColor: '#1E2429',
  borderColor: '#2E363E',
  accentColor: '#19B57A',
  textColor: '#ECF1F4',
  mutedTextColor: '#8B96A1',
};

export const DEFAULT_SETTINGS: VozNotaSettings = {
  language: 'pt-BR',
  soundFeedback: true,
  appearance: DEFAULT_APPEARANCE,
};

export const DEFAULT_STORAGE: VozNotaStorage = {
  version: 1,
  notes: [],
  folders: [],
  settings: DEFAULT_SETTINGS,
};
