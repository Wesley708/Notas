import {
  DEFAULT_APPEARANCE,
  DEFAULT_SETTINGS,
  DEFAULT_STORAGE,
  KokoroPtVoice,
  Note,
  NoteFolder,
  NoteImage,
  SpeechLanguage,
  STORAGE_KEY,
  TtsEngine,
  VozNotaSettings,
  VozNotaStorage,
} from '../types/note';
import {
  sanitizeAppearance,
  sanitizeOptionalTabColor,
  sanitizeOptionalTabIcon,
} from './appearance';

const VALID_LANGUAGES = new Set<SpeechLanguage>(['pt-BR', 'en-US', 'es-ES']);
const VALID_TTS_ENGINES = new Set<TtsEngine>(['browser', 'piper', 'kokoro']);
const VALID_KOKORO_PT_VOICES = new Set<KokoroPtVoice>(['pf_dora', 'pm_alex']);

function sanitizeImages(raw: unknown): NoteImage[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) {
    return undefined;
  }
  const valid: NoteImage[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    if (
      typeof obj.id === 'string' &&
      typeof obj.dataUrl === 'string' &&
      obj.dataUrl.startsWith('data:image/')
    ) {
      valid.push({
        id: obj.id,
        dataUrl: obj.dataUrl,
        ...(typeof obj.name === 'string' ? { name: obj.name } : {}),
      });
    }
  }
  return valid.length > 0 ? valid : undefined;
}

function isValidNote(value: unknown): value is Note {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.id === 'string' &&
    typeof candidate.text === 'string' &&
    typeof candidate.createdAt === 'number' &&
    typeof candidate.updatedAt === 'number' &&
    typeof candidate.pinned === 'boolean' &&
    (candidate.durationSec === null ||
      candidate.durationSec === undefined ||
      typeof candidate.durationSec === 'number')
  );
}

function sanitizeSettings(raw: unknown): VozNotaSettings {
  if (!raw || typeof raw !== 'object') {
    return {
      ...DEFAULT_SETTINGS,
      appearance: { ...DEFAULT_APPEARANCE },
    };
  }
  const candidate = raw as Record<string, unknown>;
  const language: SpeechLanguage =
    typeof candidate.language === 'string' &&
    VALID_LANGUAGES.has(candidate.language as SpeechLanguage)
      ? (candidate.language as SpeechLanguage)
      : DEFAULT_SETTINGS.language;

  const soundFeedback =
    typeof candidate.soundFeedback === 'boolean'
      ? candidate.soundFeedback
      : DEFAULT_SETTINGS.soundFeedback;

  const rawRate = candidate.speechRate;
  const speechRate =
    typeof rawRate === 'number' && Number.isFinite(rawRate)
      ? Math.round(Math.min(2, Math.max(0.5, rawRate)) * 100) / 100
      : DEFAULT_SETTINGS.speechRate;

  const wakeWordEnabled =
    typeof candidate.wakeWordEnabled === 'boolean'
      ? candidate.wakeWordEnabled
      : DEFAULT_SETTINGS.wakeWordEnabled;

  const rawPhrase =
    typeof candidate.wakeWordPhrase === 'string'
      ? candidate.wakeWordPhrase.trim().replace(/\s+/g, ' ').slice(0, 40)
      : '';
  const wakeWordPhrase = rawPhrase || DEFAULT_SETTINGS.wakeWordPhrase;

  const ttsEngine: TtsEngine =
    typeof candidate.ttsEngine === 'string' &&
    VALID_TTS_ENGINES.has(candidate.ttsEngine as TtsEngine)
      ? (candidate.ttsEngine as TtsEngine)
      : DEFAULT_SETTINGS.ttsEngine;

  const kokoroVoice: KokoroPtVoice =
    typeof candidate.kokoroVoice === 'string' &&
    VALID_KOKORO_PT_VOICES.has(candidate.kokoroVoice as KokoroPtVoice)
      ? (candidate.kokoroVoice as KokoroPtVoice)
      : DEFAULT_SETTINGS.kokoroVoice;

  return {
    language,
    soundFeedback,
    speechRate,
    ttsEngine,
    kokoroVoice,
    wakeWordEnabled,
    wakeWordPhrase,
    appearance: sanitizeAppearance(candidate.appearance),
  };
}

function sanitizeFolders(raw: unknown): NoteFolder[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const seen = new Set<string>();
  const folders: NoteFolder[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const id = typeof obj.id === 'string' ? obj.id.trim() : '';
    const name = typeof obj.name === 'string' ? obj.name.trim() : '';
    if (!id || !name || seen.has(id)) continue;
    seen.add(id);
    const color = sanitizeOptionalTabColor(obj.color);
    const icon = sanitizeOptionalTabIcon(obj.icon);
    folders.push({
      id,
      name: name.slice(0, 40),
      createdAt:
        typeof obj.createdAt === 'number' && Number.isFinite(obj.createdAt)
          ? obj.createdAt
          : Date.now(),
      ...(color ? { color } : {}),
      ...(icon ? { icon } : {}),
    });
  }
  return folders;
}

function normalizeLoadedNote(note: Note, validFolderIds?: Set<string>): Note {
  const images = sanitizeImages(note.images);
  const hasOrder =
    typeof note.order === 'number' && Number.isFinite(note.order);
  const rawFolderId =
    typeof note.folderId === 'string' ? note.folderId.trim() : '';
  const hasValidFolder =
    Boolean(rawFolderId) &&
    (!validFolderIds || validFolderIds.has(rawFolderId));

  const next: Note = {
    ...note,
    durationSec: typeof note.durationSec === 'number' ? note.durationSec : null,
  };
  if (images) {
    next.images = images;
  } else {
    delete next.images;
  }
  if (hasOrder) {
    next.order = note.order;
  } else {
    delete next.order;
  }
  if (hasValidFolder) {
    next.folderId = rawFolderId;
  } else {
    delete next.folderId;
  }
  return next;
}

export function loadStorage(): VozNotaStorage {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {
        version: 1,
        notes: [],
        folders: [],
        settings: {
          ...DEFAULT_SETTINGS,
          appearance: { ...DEFAULT_APPEARANCE },
        },
      };
    }

    const parsed: unknown = JSON.parse(raw);

    // Compatibilidade caso o valor salvo seja apenas um array de notas
    if (Array.isArray(parsed)) {
      return {
        version: 1,
        notes: parsed.filter(isValidNote).map((n) => normalizeLoadedNote(n)),
        folders: [],
        settings: {
          ...DEFAULT_SETTINGS,
          appearance: { ...DEFAULT_APPEARANCE },
        },
      };
    }

    if (!parsed || typeof parsed !== 'object') {
      return {
        ...DEFAULT_STORAGE,
        folders: [],
        settings: {
          ...DEFAULT_SETTINGS,
          appearance: { ...DEFAULT_APPEARANCE },
        },
      };
    }

    const record = parsed as Record<string, unknown>;
    const folders = sanitizeFolders(record.folders);
    const folderIdSet = new Set(folders.map((f) => f.id));
    const notes = Array.isArray(record.notes)
      ? record.notes
          .filter(isValidNote)
          .map((n) => normalizeLoadedNote(n, folderIdSet))
      : [];

    return {
      version: 1,
      notes,
      folders,
      settings: sanitizeSettings(record.settings),
    };
  } catch {
    return {
      version: 1,
      notes: [],
      folders: [],
      settings: {
        ...DEFAULT_SETTINGS,
        appearance: { ...DEFAULT_APPEARANCE },
      },
    };
  }
}

export function saveStorage(data: VozNotaStorage): boolean {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

export function getStorageSizeLabel(data: VozNotaStorage): string {
  try {
    const serialized =
      window.localStorage.getItem(STORAGE_KEY) ?? JSON.stringify(data);
    const bytes = new Blob([serialized]).size;
    if (bytes < 1024) {
      return `${bytes} B`;
    }
    const kb = bytes / 1024;
    return `${kb.toFixed(1).replace('.', ',')} KB`;
  } catch {
    return '0 B';
  }
}

export function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export function extractTags(text: string): string[] {
  const matches = text.match(/#[a-zA-Z0-9À-ÿ_-]+/g);
  if (!matches) {
    return [];
  }
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const raw of matches) {
    const lower = raw.toLowerCase();
    if (!seen.has(lower)) {
      seen.add(lower);
      tags.push(lower);
    }
  }
  return tags;
}

export function isSameDay(timestampA: number, timestampB: number): boolean {
  const a = new Date(timestampA);
  const b = new Date(timestampB);
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export function formatNoteDate(timestamp: number): string {
  const date = new Date(timestamp);
  const now = new Date();
  const timeStr = date.toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
  });

  if (isSameDay(timestamp, now.getTime())) {
    return `Hoje, ${timeStr}`;
  }

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (isSameDay(timestamp, yesterday.getTime())) {
    return `Ontem, ${timeStr}`;
  }

  const dateStr = date.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  return `${dateStr}, ${timeStr}`;
}

export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function createNoteId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `vn_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

export function sortNotes(notes: Note[]): Note[] {
  return [...notes].sort((a, b) => {
    if (a.pinned !== b.pinned) {
      return a.pinned ? -1 : 1;
    }
    const aHasOrder = typeof a.order === 'number' && Number.isFinite(a.order);
    const bHasOrder = typeof b.order === 'number' && Number.isFinite(b.order);
    if (aHasOrder && bHasOrder) {
      if ((a.order as number) !== (b.order as number)) {
        return (a.order as number) - (b.order as number);
      }
    } else if (aHasOrder !== bHasOrder) {
      // Notas recém-criadas (sem ordem manual) ficam no final (mais novas embaixo)
      return aHasOrder ? -1 : 1;
    }
    return a.createdAt - b.createdAt;
  });
}

export function formatNoteCount(count: number): string {
  return count === 1 ? '1 nota' : `${count} notas`;
}

export interface TextSegment {
  text: string;
  isMatch: boolean;
}

/**
 * Divide o texto original em trechos planos e trechos correspondentes à busca
 * ignorando maiúsculas/minúsculas e acentos, preservando os caracteres originais
 * (100% seguro contra XSS pois não gera HTML cru).
 */
export function getHighlightSegments(
  text: string,
  rawQuery: string,
): TextSegment[] {
  const normalizedQuery = normalizeText(rawQuery.trim());
  if (!normalizedQuery) {
    return [{ text, isMatch: false }];
  }

  let normalized = '';
  const mapStart: number[] = [];
  const mapEnd: number[] = [];

  for (let i = 0; i < text.length; ) {
    const codePoint = text.codePointAt(i);
    if (codePoint === undefined) {
      break;
    }
    const charLen = codePoint > 0xffff ? 2 : 1;
    const originalChar = text.slice(i, i + charLen);
    const normChar = normalizeText(originalChar);

    for (let j = 0; j < normChar.length; j += 1) {
      normalized += normChar[j];
      mapStart.push(i);
      mapEnd.push(i + charLen);
    }
    i += charLen;
  }

  const ranges: Array<[number, number]> = [];
  let cursor = 0;
  const qLen = normalizedQuery.length;

  while (cursor <= normalized.length - qLen) {
    const foundIndex = normalized.indexOf(normalizedQuery, cursor);
    if (foundIndex === -1) {
      break;
    }
    const origStart = mapStart[foundIndex];
    const origEnd = mapEnd[foundIndex + qLen - 1];
    if (origStart !== undefined && origEnd !== undefined) {
      const prev = ranges[ranges.length - 1];
      if (prev && origStart <= prev[1]) {
        prev[1] = Math.max(prev[1], origEnd);
      } else {
        ranges.push([origStart, origEnd]);
      }
    }
    cursor = foundIndex + qLen;
  }

  if (ranges.length === 0) {
    return [{ text, isMatch: false }];
  }

  const segments: TextSegment[] = [];
  let lastIndex = 0;

  for (const [start, end] of ranges) {
    if (start > lastIndex) {
      segments.push({ text: text.slice(lastIndex, start), isMatch: false });
    }
    segments.push({ text: text.slice(start, end), isMatch: true });
    lastIndex = end;
  }

  if (lastIndex < text.length) {
    segments.push({ text: text.slice(lastIndex), isMatch: false });
  }

  return segments;
}
