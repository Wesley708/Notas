import { Note, NoteFolder, NoteImage } from '../types/note';
import { formatDuration, sortNotes } from './storage';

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

export function exportNotesAsJson(
  notes: Note[],
  folders: NoteFolder[] = [],
): void {
  const payload = {
    app: 'VozNota',
    version: 1,
    exportedAt: new Date().toISOString(),
    folders,
    notes: sortNotes(notes),
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  triggerDownload(blob, `voznota-backup-${getTodayFileStamp()}.json`);
}

export function exportNotesAsMarkdown(
  notes: Note[],
  folders: NoteFolder[] = [],
): void {
  const folderMap = new Map(folders.map((folder) => [folder.id, folder.name]));
  const sorted = [...notes].sort((a, b) => b.createdAt - a.createdAt);
  const lines: string[] = ['# VozNota — Notas exportadas', ''];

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

  const blob = new Blob([lines.join('\n')], {
    type: 'text/markdown;charset=utf-8',
  });
  triggerDownload(blob, `voznota-notas-${getTodayFileStamp()}.md`);
}

export interface ImportValidationResult {
  ok: boolean;
  notes: Note[];
  folders?: NoteFolder[];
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
      error: 'Arquivo JSON inválido. Verifique o arquivo selecionado.',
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
      folders.push({
        id,
        name: name.slice(0, 40),
        createdAt:
          typeof obj.createdAt === 'number' && Number.isFinite(obj.createdAt)
            ? obj.createdAt
            : Date.now(),
      });
    }
  }

  const validNotes: Note[] = [];
  for (const item of candidateList) {
    const note = normalizeImportedNote(item);
    if (note) {
      validNotes.push(note);
    }
  }

  if (candidateList.length > 0 && validNotes.length === 0) {
    return {
      ok: false,
      notes: [],
      error: 'Nenhuma nota válida foi encontrada neste arquivo.',
    };
  }

  return {
    ok: true,
    notes: validNotes,
    ...(folders.length > 0 ? { folders } : {}),
  };
}
