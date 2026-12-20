import { useEffect, useRef, useState } from 'react';
import {
  AppearanceSettings,
  FontFamilyId,
  FontWeightValue,
  Note,
  SpeechLanguage,
  TimestampPosition,
  VozNotaSettings,
} from '../types/note';
import {
  FONT_OPTIONS,
  FONT_WEIGHT_OPTIONS,
  getFontFamilyStack,
  TIMESTAMP_POSITION_OPTIONS,
} from '../utils/appearance';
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
  onChangeAppearance: (patch: Partial<AppearanceSettings>) => void;
  onResetAppearance: () => void;
  onImportNotes: (notes: Note[]) => number;
  onDeleteAllNotes: () => void;
}

type SettingsTab = 'appearance' | 'general';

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
  onChangeAppearance,
  onResetAppearance,
  onImportNotes,
  onDeleteAllNotes,
}: SettingsModalProps) {
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [activeTab, setActiveTab] = useState<SettingsTab>('appearance');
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
  const { appearance } = settings;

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

  const renderPreviewTimestamp = () => {
    if (appearance.timestampPosition === 'hidden') {
      return null;
    }
    const alignClass =
      appearance.timestampPosition === 'top-right' ||
      appearance.timestampPosition === 'bottom-right'
        ? 'text-right'
        : 'text-left';

    return (
      <div
        style={{ fontSize: `${appearance.timestampSize}px` }}
        className={`text-[#8B96A1] tabular-nums ${alignClass}`}
      >
        Hoje, 21:57
      </div>
    );
  };

  const isTopTimestamp =
    appearance.timestampPosition === 'top-left' ||
    appearance.timestampPosition === 'top-right';
  const isBottomTimestamp =
    appearance.timestampPosition === 'bottom-left' ||
    appearance.timestampPosition === 'bottom-right';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      onClick={onClose}
    >
      <div
        className="vn-animate-modal-in vn-scroll max-h-[90dvh] w-full max-w-[460px] overflow-y-auto rounded-2xl border border-[#272D33] bg-[#161A1D] p-5 shadow-2xl shadow-black/50 sm:p-6"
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

        {/* Abas Aparência / Geral */}
        <div
          role="tablist"
          aria-label="Seções de configurações"
          className="mt-4 grid grid-cols-2 gap-1.5 rounded-xl border border-[#272D33] bg-[#121619] p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'appearance'}
            onClick={() => setActiveTab('appearance')}
            className={`min-h-[36px] rounded-lg text-xs font-semibold transition-colors duration-150 ${
              activeTab === 'appearance'
                ? 'bg-[#112D24] text-[#5EE0AC]'
                : 'text-[#8B96A1] hover:text-[#ECF1F4]'
            }`}
          >
            Fonte e Aparência
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'general'}
            onClick={() => setActiveTab('general')}
            className={`min-h-[36px] rounded-lg text-xs font-semibold transition-colors duration-150 ${
              activeTab === 'general'
                ? 'bg-[#112D24] text-[#5EE0AC]'
                : 'text-[#8B96A1] hover:text-[#ECF1F4]'
            }`}
          >
            Geral e Backup
          </button>
        </div>

        {activeTab === 'appearance' ? (
          <div className="mt-5 space-y-5">
            {/* Pré-visualização ao vivo do retângulo da nota */}
            <div className="rounded-xl border border-[#272D33] bg-[#0E1113] p-3">
              <div className="mb-2 flex items-center justify-between text-[11px] text-[#66717C]">
                <span>Pré-visualização da nota</span>
                <span className="tabular-nums">
                  {appearance.cardWidthPercent}% largura
                </span>
              </div>
              <div
                style={{
                  fontFamily: getFontFamilyStack(appearance.fontFamily),
                  width: `${appearance.cardWidthPercent}%`,
                  minHeight:
                    appearance.cardMinHeight > 0
                      ? `${Math.min(appearance.cardMinHeight, 140)}px`
                      : undefined,
                  paddingTop: `${appearance.cardPaddingY}px`,
                  paddingBottom: `${appearance.cardPaddingY}px`,
                }}
                className="mx-auto flex flex-col justify-between gap-1.5 rounded-xl border border-[#2E363E] bg-[#1E2429] px-3.5 transition-all duration-150"
              >
                {isTopTimestamp && renderPreviewTimestamp()}
                <p
                  style={{
                    fontSize: `${appearance.fontSize}px`,
                    lineHeight: appearance.lineHeight,
                    fontWeight: appearance.fontWeight,
                  }}
                  className="text-[#ECF1F4]"
                >
                  Exemplo de nota rápida para testar fonte, peso e altura.
                </p>
                {isBottomTimestamp && renderPreviewTimestamp()}
              </div>
            </div>

            {/* Fonte e Peso */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="voznota-font-select"
                  className="mb-1.5 block text-xs font-medium text-[#ECF1F4]"
                >
                  Tipo de fonte
                </label>
                <div className="relative">
                  <select
                    id="voznota-font-select"
                    value={appearance.fontFamily}
                    onChange={(event) =>
                      onChangeAppearance({
                        fontFamily: event.target.value as FontFamilyId,
                      })
                    }
                    className="w-full appearance-none rounded-xl border border-[#2E363E] bg-[#1E2429] px-3 py-2 pr-8 text-xs text-[#ECF1F4] transition-colors duration-150 hover:border-[#3D4752] focus:border-[#19B57A] focus:outline-none"
                  >
                    {FONT_OPTIONS.map((option) => (
                      <option
                        key={option.id}
                        value={option.id}
                        className="bg-[#1E2429] text-[#ECF1F4]"
                      >
                        {option.label}
                      </option>
                    ))}
                  </select>
                  <ChevronDownIcon className="pointer-events-none absolute top-1/2 right-2.5 h-4 w-4 -translate-y-1/2 text-[#8B96A1]" />
                </div>
              </div>

              <div>
                <label
                  htmlFor="voznota-weight-select"
                  className="mb-1.5 block text-xs font-medium text-[#ECF1F4]"
                >
                  Peso da fonte
                </label>
                <div className="relative">
                  <select
                    id="voznota-weight-select"
                    value={appearance.fontWeight}
                    onChange={(event) =>
                      onChangeAppearance({
                        fontWeight: Number(event.target.value) as FontWeightValue,
                      })
                    }
                    className="w-full appearance-none rounded-xl border border-[#2E363E] bg-[#1E2429] px-3 py-2 pr-8 text-xs text-[#ECF1F4] transition-colors duration-150 hover:border-[#3D4752] focus:border-[#19B57A] focus:outline-none"
                  >
                    {FONT_WEIGHT_OPTIONS.map((option) => (
                      <option
                        key={option.value}
                        value={option.value}
                        className="bg-[#1E2429] text-[#ECF1F4]"
                      >
                        {option.label}
                      </option>
                    ))}
                  </select>
                  <ChevronDownIcon className="pointer-events-none absolute top-1/2 right-2.5 h-4 w-4 -translate-y-1/2 text-[#8B96A1]" />
                </div>
              </div>
            </div>

            {/* Tamanho e Altura da fonte */}
            <div className="space-y-3 border-t border-[#272D33] pt-4">
              <div>
                <div className="mb-1 flex items-center justify-between text-xs">
                  <label
                    htmlFor="voznota-fontsize-range"
                    className="font-medium text-[#ECF1F4]"
                  >
                    Tamanho da fonte
                  </label>
                  <span className="text-[#8B96A1] tabular-nums">
                    {appearance.fontSize} px
                  </span>
                </div>
                <input
                  id="voznota-fontsize-range"
                  type="range"
                  min={12}
                  max={24}
                  step={1}
                  value={appearance.fontSize}
                  onChange={(event) =>
                    onChangeAppearance({
                      fontSize: Number(event.target.value),
                    })
                  }
                  className="h-1.5 w-full cursor-pointer accent-[#19B57A]"
                />
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between text-xs">
                  <label
                    htmlFor="voznota-lineheight-range"
                    className="font-medium text-[#ECF1F4]"
                  >
                    Altura da linha da fonte
                  </label>
                  <span className="text-[#8B96A1] tabular-nums">
                    {appearance.lineHeight.toFixed(2).replace('.', ',')}×
                  </span>
                </div>
                <input
                  id="voznota-lineheight-range"
                  type="range"
                  min={1.2}
                  max={2.2}
                  step={0.05}
                  value={appearance.lineHeight}
                  onChange={(event) =>
                    onChangeAppearance({
                      lineHeight: Number(event.target.value),
                    })
                  }
                  className="h-1.5 w-full cursor-pointer accent-[#19B57A]"
                />
              </div>
            </div>

            {/* Largura e Altura dos retângulos (cards) */}
            <div className="space-y-3 border-t border-[#272D33] pt-4">
              <h3 className="text-xs font-semibold tracking-wide text-[#8B96A1] uppercase">
                Retângulos das notas
              </h3>

              <div>
                <div className="mb-1 flex items-center justify-between text-xs">
                  <label
                    htmlFor="voznota-cardwidth-range"
                    className="font-medium text-[#ECF1F4]"
                  >
                    Largura dos retângulos
                  </label>
                  <span className="text-[#8B96A1] tabular-nums">
                    {appearance.cardWidthPercent}%
                  </span>
                </div>
                <input
                  id="voznota-cardwidth-range"
                  type="range"
                  min={45}
                  max={100}
                  step={5}
                  value={appearance.cardWidthPercent}
                  onChange={(event) =>
                    onChangeAppearance({
                      cardWidthPercent: Number(event.target.value),
                    })
                  }
                  className="h-1.5 w-full cursor-pointer accent-[#19B57A]"
                />
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between text-xs">
                  <label
                    htmlFor="voznota-cardheight-range"
                    className="font-medium text-[#ECF1F4]"
                  >
                    Altura mínima dos retângulos
                  </label>
                  <span className="text-[#8B96A1] tabular-nums">
                    {appearance.cardMinHeight === 0
                      ? 'Automática'
                      : `${appearance.cardMinHeight} px`}
                  </span>
                </div>
                <input
                  id="voznota-cardheight-range"
                  type="range"
                  min={0}
                  max={280}
                  step={10}
                  value={appearance.cardMinHeight}
                  onChange={(event) =>
                    onChangeAppearance({
                      cardMinHeight: Number(event.target.value),
                    })
                  }
                  className="h-1.5 w-full cursor-pointer accent-[#19B57A]"
                />
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between text-xs">
                  <label
                    htmlFor="voznota-cardpad-range"
                    className="font-medium text-[#ECF1F4]"
                  >
                    Espaçamento interno vertical
                  </label>
                  <span className="text-[#8B96A1] tabular-nums">
                    {appearance.cardPaddingY} px
                  </span>
                </div>
                <input
                  id="voznota-cardpad-range"
                  type="range"
                  min={6}
                  max={36}
                  step={2}
                  value={appearance.cardPaddingY}
                  onChange={(event) =>
                    onChangeAppearance({
                      cardPaddingY: Number(event.target.value),
                    })
                  }
                  className="h-1.5 w-full cursor-pointer accent-[#19B57A]"
                />
              </div>
            </div>

            {/* Horário ("Hoje, 21:57") */}
            <div className="space-y-3 border-t border-[#272D33] pt-4">
              <h3 className="text-xs font-semibold tracking-wide text-[#8B96A1] uppercase">
                Horário (ex: Hoje, 21:57)
              </h3>

              <div>
                <label
                  htmlFor="voznota-tspos-select"
                  className="mb-1.5 block text-xs font-medium text-[#ECF1F4]"
                >
                  Posicionamento do horário
                </label>
                <div className="relative">
                  <select
                    id="voznota-tspos-select"
                    value={appearance.timestampPosition}
                    onChange={(event) =>
                      onChangeAppearance({
                        timestampPosition: event.target
                          .value as TimestampPosition,
                      })
                    }
                    className="w-full appearance-none rounded-xl border border-[#2E363E] bg-[#1E2429] px-3 py-2 pr-8 text-xs text-[#ECF1F4] transition-colors duration-150 hover:border-[#3D4752] focus:border-[#19B57A] focus:outline-none"
                  >
                    {TIMESTAMP_POSITION_OPTIONS.map((option) => (
                      <option
                        key={option.value}
                        value={option.value}
                        className="bg-[#1E2429] text-[#ECF1F4]"
                      >
                        {option.label}
                      </option>
                    ))}
                  </select>
                  <ChevronDownIcon className="pointer-events-none absolute top-1/2 right-2.5 h-4 w-4 -translate-y-1/2 text-[#8B96A1]" />
                </div>
              </div>

              {appearance.timestampPosition !== 'hidden' && (
                <div>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <label
                      htmlFor="voznota-tssize-range"
                      className="font-medium text-[#ECF1F4]"
                    >
                      Tamanho do horário
                    </label>
                    <span className="text-[#8B96A1] tabular-nums">
                      {appearance.timestampSize} px
                    </span>
                  </div>
                  <input
                    id="voznota-tssize-range"
                    type="range"
                    min={10}
                    max={18}
                    step={1}
                    value={appearance.timestampSize}
                    onChange={(event) =>
                      onChangeAppearance({
                        timestampSize: Number(event.target.value),
                      })
                    }
                    className="h-1.5 w-full cursor-pointer accent-[#19B57A]"
                  />
                </div>
              )}
            </div>

            <div className="border-t border-[#272D33] pt-3">
              <button
                type="button"
                onClick={onResetAppearance}
                className="flex min-h-[38px] w-full items-center justify-center rounded-xl border border-[#2E363E] bg-[#1E2429] px-4 text-xs font-medium text-[#A8B2BC] transition-colors duration-150 hover:border-[#3D4752] hover:bg-[#232A30] hover:text-[#ECF1F4]"
              >
                Restaurar aparência padrão
              </button>
            </div>
          </div>
        ) : (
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
        )}
      </div>
    </div>
  );
}
