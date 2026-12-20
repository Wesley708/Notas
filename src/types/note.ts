export type SpeechLanguage = 'pt-BR' | 'en-US' | 'es-ES';

export type NoteFilter = 'all' | 'pinned' | 'today';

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
}

export interface VozNotaStorage {
  version: 1;
  notes: Note[];
  settings: VozNotaSettings;
}

export const STORAGE_KEY = 'voznota_v1';

export const DEFAULT_SETTINGS: VozNotaSettings = {
  language: 'pt-BR',
  soundFeedback: true,
};

export const DEFAULT_STORAGE: VozNotaStorage = {
  version: 1,
  notes: [],
  settings: DEFAULT_SETTINGS,
};
