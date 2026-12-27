export type SpeechLanguage = 'pt-BR' | 'en-US' | 'es-ES';

export type TtsEngine = 'browser' | 'piper' | 'kokoro';

export type KokoroPtVoice = 'pf_dora' | 'pm_alex';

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

export type TabIconId =
  | 'folder'
  | 'star'
  | 'briefcase'
  | 'home'
  | 'cart'
  | 'heart'
  | 'bolt'
  | 'bookmark'
  | 'check'
  | 'music';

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
  tabBarBgColor: string;
  inputBgColor: string;
  borderColor: string;
  accentColor: string;
  textColor: string;
  mutedTextColor: string;
  principalTabName: string;
  principalTabColor?: string;
  principalTabIcon?: TabIconId;
  principalTabIndex?: number;
  tabHeight: number;
  tabPaddingX: number;
  tabFontSize: number;
  tabRadius: number;
  tabGap: number;
  tabMaxWidth: number;
  searchHeight: number;
  searchWidthPercent: number;
  searchRadius: number;
  searchFontSize: number;
  topSectionPaddingY: number;
  composerMinHeight: number;
  composerWidthPercent: number;
  composerRadius: number;
  composerFontSize: number;
  micButtonSize: number;
  bottomBarPaddingY: number;
  showShortcutHints: boolean;
}

export interface NoteFolder {
  id: string;
  name: string;
  createdAt: number;
  color?: string;
  icon?: TabIconId;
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
  speechRate: number;
  ttsEngine: TtsEngine;
  kokoroVoice: KokoroPtVoice;
  wakeWordEnabled: boolean;
  wakeWordPhrase: string;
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
  tabBarBgColor: '#121619',
  inputBgColor: '#1E2429',
  borderColor: '#2E363E',
  accentColor: '#19B57A',
  textColor: '#ECF1F4',
  mutedTextColor: '#8B96A1',
  principalTabName: 'Principal',
  principalTabIndex: 0,
  tabHeight: 38,
  tabPaddingX: 14,
  tabFontSize: 13,
  tabRadius: 10,
  tabGap: 0,
  tabMaxWidth: 180,
  searchHeight: 44,
  searchWidthPercent: 100,
  searchRadius: 12,
  searchFontSize: 14,
  topSectionPaddingY: 14,
  composerMinHeight: 48,
  composerWidthPercent: 100,
  composerRadius: 24,
  composerFontSize: 15,
  micButtonSize: 48,
  bottomBarPaddingY: 8,
  showShortcutHints: false,
};

export const DEFAULT_SETTINGS: VozNotaSettings = {
  language: 'pt-BR',
  soundFeedback: true,
  speechRate: 1,
  ttsEngine: 'piper',
  kokoroVoice: 'pf_dora',
  wakeWordEnabled: true,
  wakeWordPhrase: 'nova nota',
  appearance: DEFAULT_APPEARANCE,
};

export const DEFAULT_STORAGE: VozNotaStorage = {
  version: 1,
  notes: [],
  folders: [],
  settings: DEFAULT_SETTINGS,
};
