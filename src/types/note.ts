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

export interface AppearanceSettings {
  fontFamily: FontFamilyId;
  fontWeight: FontWeightValue;
  fontSize: number;
  lineHeight: number;
  cardWidthPercent: number;
  cardMinHeight: number;
  cardPaddingY: number;
  timestampSize: number;
  timestampPosition: TimestampPosition;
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
}

export interface VozNotaSettings {
  language: SpeechLanguage;
  soundFeedback: boolean;
  appearance: AppearanceSettings;
}

export interface VozNotaStorage {
  version: 1;
  notes: Note[];
  settings: VozNotaStorageSettingsCompat;
}

type VozNotaStorageSettingsCompat = VozNotaSettings;

export const STORAGE_KEY = 'voznota_v1';

export const DEFAULT_APPEARANCE: AppearanceSettings = {
  fontFamily: 'poppins',
  fontWeight: 400,
  fontSize: 15,
  lineHeight: 1.6,
  cardWidthPercent: 100,
  cardMinHeight: 0,
  cardPaddingY: 14,
  timestampSize: 12,
  timestampPosition: 'top-left',
};

export const DEFAULT_SETTINGS: VozNotaSettings = {
  language: 'pt-BR',
  soundFeedback: true,
  appearance: DEFAULT_APPEARANCE,
};

export const DEFAULT_STORAGE: VozNotaStorage = {
  version: 1,
  notes: [],
  settings: DEFAULT_SETTINGS,
};
