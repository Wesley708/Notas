import { useEffect, useRef, useState } from 'react';
import { Note, SpeechLanguage, VozNotaSettings } from '../types/note';
import {
  exportNotesAsJson,
  exportNotesAsMarkdown,
  parseImportedNotesJson,
} from '../utils/exportBackup';
import { formatNoteCount } from '../utils/storage';
import { ChevronDownIcon, CloseIcon, TrashIcon } from './Icons';

interface SettingsModalProps {
  isOpen: boolean;
  settings: VozNotaSettings;
  notes: Note[];
  storageSizeLabel: string;
  onClose: () => void;
  onChangeLanguage: (language: SpeechLanguage) => void;
  onToggleSoundFeedback: () => void;
  onImportNotes: (notes: Note[]) => number;
  onDeleteAllNotes: () => void;
}

const LANGUAGE_OPTIONS: { value: SpeechLanguage; label: string }[] = [
  { value: 'pt-BR', label: 'Português (Brasil)' },
  { value: 'en-US', label: 'English (US)' },
  { value: 'es-ES', label: 'Español (ES)' },
];

export function SettingsModal({
  isOpen,
  settings,
  notes,
  storageSizeLabel,
  onClose,
  onChangeLanguage,
  onToggleSoundFeedback,
  onImportNotes,
  onDeleteAllNotes,
}: SettingsModalProps) {
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [confirmingDeleteAll, setConfirmingDeleteAll] = useState(false);
  const [feedback, setFeedback] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setConfirmingDeleteAll(false);
      setFeedback(null);
      return;
    }

    closeButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        if (confirmingDeleteAll) {
          setConfirmingDeleteAll(false);
        } else {
          onClose();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [confirmingDeleteAll, isOpen, onClose]);

  if (!isOpen) {
    return null;
  }

  const noteCount = notes.length;

  const handleExportJson = () => {
    exportNotesAsJson(notes);
    setFeedback({
      tone: 'success',
      text: `Backup JSON baixado (${formatNoteCount(noteCount)}).`,
    });
  };

  const handleExportMarkdown = () => {
    exportNotesAsMarkdown(notes);
    setFeedback({
      tone: 'success',
      text: `Arquivo Markdown baixado (${formatNoteCount(noteCount)}).`,
    });
  };

  const handleTriggerImport = () => {
    setFeedback(null);
    fileInputRef.current?.click();
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    // Reseta o input para permitir importar o mesmo arquivo novamente se necessário
    event.target.value = '';
    if (!file) {
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const raw = typeof reader.result === 'string' ? reader.result : '';
      const result = parseImportedNotesJson(raw);

      if (!result.ok) {
        setFeedback({
          tone: 'error',
          text: result.error ?? 'Não foi possível importar este arquivo.',
        });
        return;
      }

      const addedCount = onImportNotes(result.notes);
      if (addedCount === 0) {
        setFeedback({
          tone: 'success',
          text: 'Nenhuma nota nova para restaurar (IDs já existentes).',
        });
      } else {
        setFeedback({
          tone: 'success',
          text:
            addedCount === 1
              ? '1 nota restaurada com sucesso.'
              : `${addedCount} notas restauradas com sucesso.`,
        });
      }
    };
    reader.onerror = () => {
      setFeedback({
        tone: 'error',
        text: 'Erro ao ler o arquivo selecionado.',
      });
    };
    reader.readAsText(file, 'utf-8');
  };

  const handleConfirmDeleteAll = () => {
    onDeleteAllNotes();
    setConfirmingDeleteAll(false);
    setFeedback({
      tone: 'success',
      text: 'Todas as notas foram apagadas.',
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      onClick={onClose}
    >
      <div
        className="vn-animate-modal-in vn-scroll max-h-[90dvh] w-full max-w-[400px] overflow-y-auto rounded-2xl border border-[#272D33] bg-[#161A1D] p-6 shadow-2xl shadow-black/50"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#272D33] pb-4">
          <h2
            id="settings-modal-title"
            className="text-lg font-semibold tracking-tight text-[#ECF1F4]"
          >
            Configurações
          </h2>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Fechar configurações"
            className="flex h-10 w-10 items-center justify-center rounded-lg text-[#8B96A1] transition-colors duration-150 hover:bg-[#1E2429] hover:text-[#ECF1F4]"
          >
            <CloseIcon className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 space-y-5">
          {/* 1. Idioma da transcrição */}
          <div>
            <label
              htmlFor="voznota-language-select"
              className="mb-2 block text-sm font-medium text-[#ECF1F4]"
            >
              Idioma
            </label>
            <div className="relative">
              <select
                id="voznota-language-select"
                value={settings.language}
                onChange={(event) =>
                  onChangeLanguage(event.target.value as SpeechLanguage)
                }
                className="w-full appearance-none rounded-xl border border-[#2E363E] bg-[#1E2429] px-3.5 py-2.5 pr-10 text-sm text-[#ECF1F4] transition-colors duration-150 hover:border-[#3D4752] focus:border-[#19B57A] focus:outline-none"
              >
                {LANGUAGE_OPTIONS.map((option) => (
                  <option
                    key={option.value}
                    value={option.value}
                    className="bg-[#1E2429] text-[#ECF1F4]"
                  >
                    {option.label}
                  </option>
                ))}
              </select>
              <ChevronDownIcon className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-[#8B96A1]" />
            </div>
          </div>

          {/* 2. Sons de feedback */}
          <div className="flex items-center justify-between gap-4">
            <span
              id="sound-feedback-label"
              className="text-sm font-medium text-[#ECF1F4]"
            >
              Sons de feedback
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={settings.soundFeedback}
              aria-labelledby="sound-feedback-label"
              onClick={onToggleSoundFeedback}
              className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border transition-colors duration-150 ${
                settings.soundFeedback
                  ? 'border-[#19B57A] bg-[#19B57A]'
                  : 'border-[#2E363E] bg-[#1E2429]'
              }`}
            >
              <span
                className={`inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-150 ${
                  settings.soundFeedback ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          {/* 3. Backup e exportação */}
          <div className="border-t border-[#272D33] pt-4">
            <h3 className="mb-3 text-sm font-medium text-[#ECF1F4]">
              Backup e exportação
            </h3>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={handleExportJson}
                className="flex min-h-[42px] w-full items-center justify-center rounded-xl border border-[#2E363E] bg-[#1E2429] px-4 text-sm font-medium text-[#ECF1F4] transition-colors duration-150 hover:border-[#3D4752] hover:bg-[#232A30]"
              >
                Exportar (.json)
              </button>
              <button
                type="button"
                onClick={handleTriggerImport}
                className="flex min-h-[42px] w-full items-center justify-center rounded-xl border border-[#2E363E] bg-[#1E2429] px-4 text-sm font-medium text-[#ECF1F4] transition-colors duration-150 hover:border-[#3D4752] hover:bg-[#232A30]"
              >
                Importar (.json)
              </button>
              <button
                type="button"
                onClick={handleExportMarkdown}
                className="flex min-h-[42px] w-full items-center justify-center rounded-xl border border-[#2E363E] bg-[#1E2429] px-4 text-sm font-medium text-[#ECF1F4] transition-colors duration-150 hover:border-[#3D4752] hover:bg-[#232A30]"
              >
                Exportar (.md)
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleFileChange}
                className="hidden"
                aria-hidden="true"
                tabIndex={-1}
              />
            </div>

            {feedback && (
              <p
                role="status"
                aria-live="polite"
                className={`mt-3 rounded-lg border px-3 py-2 text-xs font-medium ${
                  feedback.tone === 'error'
                    ? 'border-[#E05252]/40 bg-[#3A1E20]/70 text-[#F4A3A3]'
                    : 'border-[#19B57A]/40 bg-[#112D24]/80 text-[#7CE5BA]'
                }`}
              >
                {feedback.text}
              </p>
            )}
          </div>

          {/* 4. Resumo de armazenamento */}
          <p className="text-xs text-[#8B96A1] tabular-nums">
            Armazenamento: {formatNoteCount(noteCount)} • {storageSizeLabel}
          </p>

          {/* 5. Apagar todas as notas (confirmação em dois passos) */}
          <div className="pt-1">
            {!confirmingDeleteAll ? (
              <button
                type="button"
                disabled={noteCount === 0}
                onClick={() => {
                  setFeedback(null);
                  setConfirmingDeleteAll(true);
                }}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[#E05252]/55 bg-transparent px-4 text-sm font-medium text-[#E05252] transition-colors duration-150 hover:border-[#E05252] hover:bg-[#E05252]/10 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <TrashIcon className="h-4 w-4" />
                Apagar todas as notas
              </button>
            ) : (
              <div className="vn-animate-fade-up rounded-xl border border-[#E05252]/50 bg-[#2A1719] p-3.5">
                <p className="text-xs leading-relaxed text-[#F5D2D2]">
                  Tem certeza? Isso apagará{' '}
                  <strong>{formatNoteCount(noteCount)}</strong> permanentemente
                  deste navegador.
                </p>
                <div className="mt-3 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmingDeleteAll(false)}
                    className="min-h-[36px] rounded-lg border border-[#3D4752] bg-[#1E2429] px-3 text-xs font-medium text-[#ECF1F4] transition-colors duration-150 hover:bg-[#262E36]"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmDeleteAll}
                    className="min-h-[36px] rounded-lg bg-[#E05252] px-3.5 text-xs font-semibold text-white transition-colors duration-150 hover:bg-[#CC4444]"
                  >
                    Confirmar exclusão
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
