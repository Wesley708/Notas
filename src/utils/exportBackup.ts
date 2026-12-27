import {
  DEFAULT_SETTINGS,
  Note,
  NoteFolder,
  NoteImage,
  SpeechLanguage,
  SttEngine,
  TtsEngine,
  VozNotaSettings,
} from '../types/note';
import {
  sanitizeAppearance,
  sanitizeOptionalTabColor,
  sanitizeOptionalTabIcon,
} from './appearance';
import { createNoteId, formatDuration, sortNotes } from './storage';

const MD_BACKUP_START = '<!-- VOZNOTA_BACKUP_START';
const MD_BACKUP_END = 'VOZNOTA_BACKUP_END -->';

function getTodayFileStamp(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
}

function sanitizeImportedSettings(raw: unknown): VozNotaSettings | undefined {
  if (!raw || typeof raw !== 'object') {
    return undefined;
  }
  const obj = raw as Record<string, unknown>;
  const validLanguages: SpeechLanguage[] = ['pt-BR', 'en-US', 'es-ES'];
  const language: SpeechLanguage =
    typeof obj.language === 'string' &&
    validLanguages.includes(obj.language as SpeechLanguage)
      ? (obj.language as SpeechLanguage)
      : DEFAULT_SETTINGS.language;
  const soundFeedback =
    typeof obj.soundFeedback === 'boolean'
      ? obj.soundFeedback
      : DEFAULT_SETTINGS.soundFeedback;
  const speechRate =
    typeof obj.speechRate === 'number' && Number.isFinite(obj.speechRate)
      ? Math.min(2, Math.max(0.5, obj.speechRate))
      : DEFAULT_SETTINGS.speechRate;
  const wakeWordEnabled =
    typeof obj.wakeWordEnabled === 'boolean'
      ? obj.wakeWordEnabled
      : DEFAULT_SETTINGS.wakeWordEnabled;
  const rawWakePhrase =
    typeof obj.wakeWordPhrase === 'string'
      ? obj.wakeWordPhrase.trim().replace(/\s+/g, ' ').slice(0, 40)
      : '';
  const wakeWordPhrase = rawWakePhrase || DEFAULT_SETTINGS.wakeWordPhrase;
  const ttsEngine: TtsEngine =
    obj.ttsEngine === 'browser' || obj.ttsEngine === 'piper'
      ? obj.ttsEngine
      : DEFAULT_SETTINGS.ttsEngine;
  const sttEngine: SttEngine =
    obj.sttEngine === 'browser' || obj.sttEngine === 'vosk'
      ? obj.sttEngine
      : DEFAULT_SETTINGS.sttEngine;
  const appearance = sanitizeAppearance(obj.appearance);

  return {
    language,
    soundFeedback,
    speechRate,
    ttsEngine,
    sttEngine,
    wakeWordEnabled,
    wakeWordPhrase,
    appearance,
  };
}

export function exportNotesAsJson(
  notes: Note[],
  folders: NoteFolder[] = [],
  settings?: VozNotaSettings,
): void {
  const payload = {
    app: 'VozNota',
    version: 2,
    exportedAt: new Date().toISOString(),
    ...(settings ? { settings } : {}),
    folders,
    notes: sortNotes(notes),
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  triggerDownload(blob, `voznota-backup-${getTodayFileStamp()}.json`);
}

export function buildMarkdownBackup(
  notes: Note[],
  folders: NoteFolder[] = [],
  settings?: VozNotaSettings,
): string {
  const folderMap = new Map(folders.map((folder) => [folder.id, folder.name]));
  const sorted = [...notes].sort((a, b) => b.createdAt - a.createdAt);
  const lines: string[] = ['# VozNota — Notas e configurações exportadas', ''];

  if (settings) {
    const languageLabel: Record<SpeechLanguage, string> = {
      'pt-BR': 'Português (Brasil)',
      'en-US': 'English (US)',
      'es-ES': 'Español (ES)',
    };
    const engineLabel: Record<TtsEngine, string> = {
      piper: 'Voz neural offline (Piper)',
      browser: 'Leitor do navegador',
    };
    const sttLabel: Record<SttEngine, string> = {
      vosk: 'Vosk offline (WebAssembly)',
      browser: 'Navegador (Web Speech API)',
    };
    lines.push('## Configurações', '');
    lines.push(`- Idioma: ${languageLabel[settings.language] ?? settings.language}`);
    lines.push(`- Sons de feedback: ${settings.soundFeedback ? 'Ativado' : 'Desativado'}`);
    lines.push(`- Velocidade da leitura: ${settings.speechRate}×`);
    lines.push(
      `- Modo de leitura: ${engineLabel[settings.ttsEngine] ?? engineLabel.piper}`,
    );
    lines.push(
      `- Modo de escuta: ${sttLabel[settings.sttEngine] ?? sttLabel.vosk}`,
    );
    lines.push(
      `- Palavra-chave de voz: ${settings.wakeWordEnabled ? `Ativada ("${settings.wakeWordPhrase}")` : 'Desativada'}`,
    );
    lines.push(`- Guia inicial: ${settings.appearance.principalTabName}`);
    lines.push(`- Tema: ${settings.appearance.themeId}`);
    lines.push(`- Cor destaque: ${settings.appearance.accentColor}`);
    lines.push(`- Fonte: ${settings.appearance.fontFamily} (${settings.appearance.fontSize}px)`);
    lines.push('');
  }

  if (sorted.length === 0) {
    lines.push('_Nenhuma nota registrada._');
  } else {
    const groups = new Map<string, Note[]>();

    for (const note of sorted) {
      const dateKey = new Date(note.createdAt).toLocaleDateString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      });
      const existing = groups.get(dateKey);
      if (existing) {
        existing.push(note);
      } else {
        groups.set(dateKey, [note]);
      }
    }

    for (const [dateLabel, groupNotes] of groups.entries()) {
      lines.push(`## ${dateLabel}`, '');

      for (const note of groupNotes) {
        const timeStr = new Date(note.createdAt).toLocaleTimeString('pt-BR', {
          hour: '2-digit',
          minute: '2-digit',
        });
        const metaParts = [timeStr];
        if (note.folderId && folderMap.has(note.folderId)) {
          metaParts.push(`Pasta: ${folderMap.get(note.folderId)}`);
        }
        if (note.durationSec !== null) {
          metaParts.push(`voz ${formatDuration(note.durationSec)}`);
        }
        if (note.pinned) {
          metaParts.push('Fixada');
        }
        const photoCount = note.images?.length ?? 0;
        if (photoCount > 0) {
          metaParts.push(photoCount === 1 ? '1 foto' : `${photoCount} fotos`);
        }
        lines.push(`- **${metaParts.join(' · ')}**`);
        if (note.text.trim()) {
          const bodyLines = note.text.split('\n');
          for (const bodyLine of bodyLines) {
            lines.push(`  ${bodyLine}`);
          }
        }
        lines.push('');
      }
    }
  }

  // Bloco completo em comentário HTML (invisível na leitura) para importação fiel
  const payload = {
    app: 'VozNota',
    version: 2,
    exportedAt: new Date().toISOString(),
    ...(settings ? { settings } : {}),
    folders,
    notes: sortNotes(notes),
  };
  const safeJson = JSON.stringify(payload).replace(/-->/g, '--\\u003e');
  lines.push('', MD_BACKUP_START, safeJson, MD_BACKUP_END);

  return lines.join('\n');
}

export function exportNotesAsMarkdown(
  notes: Note[],
  folders: NoteFolder[] = [],
  settings?: VozNotaSettings,
): void {
  const markdown = buildMarkdownBackup(notes, folders, settings);
  const blob = new Blob([markdown], {
    type: 'text/markdown;charset=utf-8',
  });
  triggerDownload(blob, `voznota-backup-${getTodayFileStamp()}.md`);
}

export interface ImportValidationResult {
  ok: boolean;
  notes: Note[];
  folders?: NoteFolder[];
  settings?: VozNotaSettings;
  error?: string;
}

function normalizeImportedNote(raw: unknown): Note | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  if (typeof obj.id !== 'string' || !obj.id.trim()) {
    return null;
  }

  const rawText = typeof obj.text === 'string' ? obj.text.trim() : '';
  const images: NoteImage[] = [];
  if (Array.isArray(obj.images)) {
    for (const img of obj.images) {
      if (!img || typeof img !== 'object') continue;
      const imgObj = img as Record<string, unknown>;
      if (
        typeof imgObj.id === 'string' &&
        typeof imgObj.dataUrl === 'string' &&
        imgObj.dataUrl.startsWith('data:image/')
      ) {
        images.push({
          id: imgObj.id,
          dataUrl: imgObj.dataUrl,
          ...(typeof imgObj.name === 'string' ? { name: imgObj.name } : {}),
        });
      }
    }
  }

  if (!rawText && images.length === 0) {
    return null;
  }

  const createdAt =
    typeof obj.createdAt === 'number' && Number.isFinite(obj.createdAt)
      ? obj.createdAt
      : Date.now();
  const updatedAt =
    typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt)
      ? obj.updatedAt
      : createdAt;
  const pinned = typeof obj.pinned === 'boolean' ? obj.pinned : false;
  const durationSec =
    typeof obj.durationSec === 'number' && Number.isFinite(obj.durationSec)
      ? Math.max(0, Math.round(obj.durationSec))
      : null;
  const order =
    typeof obj.order === 'number' && Number.isFinite(obj.order)
      ? obj.order
      : undefined;
  const folderId =
    typeof obj.folderId === 'string' && obj.folderId.trim()
      ? obj.folderId.trim()
      : undefined;

  return {
    id: obj.id.trim(),
    text: rawText,
    createdAt,
    updatedAt,
    pinned,
    durationSec,
    ...(images.length > 0 ? { images } : {}),
    ...(order !== undefined ? { order } : {}),
    ...(folderId !== undefined ? { folderId } : {}),
  };
}

export function parseImportedNotesJson(rawJson: string): ImportValidationResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return {
      ok: false,
      notes: [],
      error: 'Conteúdo JSON inválido. Verifique o arquivo ou texto colado.',
    };
  }

  const candidateList: unknown = Array.isArray(parsed)
    ? parsed
    : parsed &&
        typeof parsed === 'object' &&
        Array.isArray((parsed as Record<string, unknown>).notes)
      ? (parsed as Record<string, unknown>).notes
      : null;

  if (!Array.isArray(candidateList)) {
    return {
      ok: false,
      notes: [],
      error: 'Formato não reconhecido. Use um backup exportado pelo VozNota.',
    };
  }

  const folders: NoteFolder[] = [];
  if (
    parsed &&
    typeof parsed === 'object' &&
    Array.isArray((parsed as Record<string, unknown>).folders)
  ) {
    for (const item of (parsed as Record<string, unknown>).folders as unknown[]) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const id = typeof obj.id === 'string' ? obj.id.trim() : '';
      const name = typeof obj.name === 'string' ? obj.name.trim() : '';
      if (!id || !name) continue;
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
  }

  const settings =
    parsed && typeof parsed === 'object'
      ? sanitizeImportedSettings((parsed as Record<string, unknown>).settings)
      : undefined;

  const validNotes: Note[] = [];
  for (const item of candidateList) {
    const note = normalizeImportedNote(item);
    if (note) {
      validNotes.push(note);
    }
  }

  if (candidateList.length > 0 && validNotes.length === 0 && !settings) {
    return {
      ok: false,
      notes: [],
      error: 'Nenhuma nota válida foi encontrada neste backup.',
    };
  }

  return {
    ok: true,
    notes: validNotes,
    ...(folders.length > 0 ? { folders } : {}),
    ...(settings ? { settings } : {}),
  };
}

function parsePlainVozNotaMarkdown(rawMd: string): ImportValidationResult {
  const lines = rawMd.replace(/\r\n/g, '\n').split('\n');
  const notes: Note[] = [];
  const foldersByName = new Map<string, NoteFolder>();

  let currentDate: { day: number; month: number; year: number } | null = null;
  let inSettingsSection = false;
  let currentMeta: {
    time?: string;
    folderName?: string;
    pinned?: boolean;
    durationSec?: number | null;
  } | null = null;
  let currentBody: string[] = [];

  const flushNote = () => {
    if (!currentMeta) return;
    const text = currentBody.join('\n').trim();
    if (!text) {
      currentMeta = null;
      currentBody = [];
      return;
    }

    let createdAt = Date.now();
    if (currentDate) {
      const [hh, mm] = (currentMeta.time ?? '12:00')
        .split(':')
        .map((n) => Number.parseInt(n, 10));
      const d = new Date(
        currentDate.year,
        currentDate.month - 1,
        currentDate.day,
        Number.isFinite(hh) ? hh : 12,
        Number.isFinite(mm) ? mm : 0,
      );
      if (!Number.isNaN(d.getTime())) {
        createdAt = d.getTime();
      }
    }

    let folderId: string | undefined;
    if (currentMeta.folderName) {
      const key = currentMeta.folderName.toLowerCase();
      let folder = foldersByName.get(key);
      if (!folder) {
        folder = {
          id: createNoteId(),
          name: currentMeta.folderName.slice(0, 40),
          createdAt,
        };
        foldersByName.set(key, folder);
      }
      folderId = folder.id;
    }

    notes.push({
      id: createNoteId(),
      text,
      createdAt,
      updatedAt: createdAt,
      pinned: Boolean(currentMeta.pinned),
      durationSec: currentMeta.durationSec ?? null,
      ...(folderId ? { folderId } : {}),
    });

    currentMeta = null;
    currentBody = [];
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('## ')) {
      flushNote();
      const heading = trimmed.slice(3).trim();
      if (/^configura/i.test(heading)) {
        inSettingsSection = true;
        currentDate = null;
        continue;
      }
      inSettingsSection = false;
      const dateMatch = heading.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
      if (dateMatch) {
        currentDate = {
          day: Number.parseInt(dateMatch[1], 10),
          month: Number.parseInt(dateMatch[2], 10),
          year: Number.parseInt(dateMatch[3], 10),
        };
      }
      continue;
    }

    if (inSettingsSection) {
      continue;
    }

    const metaMatch = line.match(/^-\s+\*\*(.+?)\*\*\s*$/);
    if (metaMatch) {
      flushNote();
      const parts = metaMatch[1].split('·').map((part) => part.trim());
      const meta: {
        time?: string;
        folderName?: string;
        pinned?: boolean;
        durationSec?: number | null;
      } = { durationSec: null };

      for (const part of parts) {
        if (/^\d{2}:\d{2}$/.test(part)) {
          meta.time = part;
        } else if (/^Pasta:\s*/i.test(part)) {
          meta.folderName = part.replace(/^Pasta:\s*/i, '').trim();
        } else if (/^Fixada$/i.test(part)) {
          meta.pinned = true;
        } else if (/^voz\s+\d+:\d{2}$/i.test(part)) {
          const matchDur = part.match(/(\d+):(\d{2})/);
          if (matchDur) {
            meta.durationSec =
              Number.parseInt(matchDur[1], 10) * 60 +
              Number.parseInt(matchDur[2], 10);
          }
        }
      }
      currentMeta = meta;
      continue;
    }

    if (currentMeta) {
      currentBody.push(line.startsWith('  ') ? line.slice(2) : line);
    }
  }

  flushNote();

  if (notes.length === 0) {
    return {
      ok: false,
      notes: [],
      error:
        'Não encontramos notas nem configurações válidas nesse Markdown. Use um backup .md exportado pelo VozNota.',
    };
  }

  const folders = Array.from(foldersByName.values());
  return {
    ok: true,
    notes,
    ...(folders.length > 0 ? { folders } : {}),
  };
}

export function parseImportedBackup(rawContent: string): ImportValidationResult {
  const trimmed = rawContent.trim();
  if (!trimmed) {
    return {
      ok: false,
      notes: [],
      error: 'Cole o conteúdo do backup .md ou .json antes de importar.',
    };
  }

  const startIdx = trimmed.indexOf(MD_BACKUP_START);
  if (startIdx !== -1) {
    const endIdx = trimmed.indexOf(MD_BACKUP_END, startIdx + MD_BACKUP_START.length);
    if (endIdx !== -1) {
      const jsonBlock = trimmed
        .slice(startIdx + MD_BACKUP_START.length, endIdx)
        .trim();
      return parseImportedNotesJson(jsonBlock);
    }
  }

  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    return parseImportedNotesJson(trimmed);
  }

  return parsePlainVozNotaMarkdown(trimmed);
}
