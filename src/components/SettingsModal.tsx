import { useEffect, useRef, useState } from 'react';
import {
  AppearanceSettings,
  CardShadowStyle,
  FontFamilyId,
  FontWeightValue,
  Note,
  NoteFolder,
  SpeechLanguage,
  TimestampPosition,
  VozNotaSettings,
} from '../types/note';
import {
  CARD_SHADOW_OPTIONS,
  FONT_OPTIONS,
  FONT_WEIGHT_OPTIONS,
  getCardShadowCss,
  getFontFamilyStack,
  THEME_PRESETS,
  ThemePreset,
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
  folders: NoteFolder[];
  storageSizeLabel: string;
  onClose: () => void;
  onChangeLanguage: (language: SpeechLanguage) => void;
  onToggleSoundFeedback: () => void;
  onChangeSpeechRate: (rate: number) => void;
  onChangeAppearance: (patch: Partial<AppearanceSettings>) => void;
  onResetAppearance: () => void;
  onImportNotes: (notes: Note[], folders?: NoteFolder[]) => number;
  onDeleteAllNotes: () => void;
}

type SettingsTab = 'colors' | 'font' | 'layout' | 'general';

const LANGUAGE_OPTIONS: { value: SpeechLanguage; label: string }[] = [
  { value: 'pt-BR', label: 'Português (Brasil)' },
  { value: 'en-US', label: 'English (US)' },
  { value: 'es-ES', label: 'Español (ES)' },
];

export function SettingsModal({
  isOpen,
  settings,
  notes,
  folders,
  storageSizeLabel,
  onClose,
  onChangeLanguage,
  onToggleSoundFeedback,
  onChangeSpeechRate,
  onChangeAppearance,
  onResetAppearance,
  onImportNotes,
  onDeleteAllNotes,
}: SettingsModalProps) {
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [activeTab, setActiveTab] = useState<SettingsTab>('colors');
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

  const handleApplyPreset = (preset: ThemePreset) => {
    onChangeAppearance({
      themeId: preset.id,
      bgColor: preset.bgColor,
      cardBgColor: preset.cardBgColor,
      tabBarBgColor: preset.tabBarBgColor,
      inputBgColor: preset.inputBgColor,
      borderColor: preset.borderColor,
      accentColor: preset.accentColor,
      textColor: preset.textColor,
      mutedTextColor: preset.mutedTextColor,
    });
  };

  const handleColorChange = (
    key:
      | 'bgColor'
      | 'cardBgColor'
      | 'tabBarBgColor'
      | 'inputBgColor'
      | 'borderColor'
      | 'accentColor'
      | 'textColor'
      | 'mutedTextColor',
    value: string,
  ) => {
    onChangeAppearance({
      themeId: 'custom',
      [key]: value.toUpperCase(),
    });
  };

  const handleExportJson = () => {
    exportNotesAsJson(notes, folders);
    setFeedback({
      tone: 'success',
      text: `Backup JSON baixado (${formatNoteCount(noteCount)}).`,
    });
  };

  const handleExportMarkdown = () => {
    exportNotesAsMarkdown(notes, folders);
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

      const addedCount = onImportNotes(result.notes, result.folders);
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
        style={{
          fontSize: `${appearance.timestampSize}px`,
          color: appearance.mutedTextColor,
        }}
        className={`tabular-nums ${alignClass}`}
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

  const renderLivePreview = () => (
    <div
      style={{
        backgroundColor: appearance.bgColor,
        borderColor: appearance.borderColor,
      }}
      className="rounded-xl border p-3 transition-colors duration-150"
    >
      <div
        style={{ color: appearance.mutedTextColor }}
        className="mb-2 flex items-center justify-between text-[11px]"
      >
        <span>Pré-visualização ao vivo</span>
        <span className="tabular-nums">
          {appearance.cardWidthPercent}% · {appearance.cardRadius}px
        </span>
      </div>
      <div
        style={{
          fontFamily: getFontFamilyStack(appearance.fontFamily),
          width: `${appearance.cardWidthPercent}%`,
          minHeight:
            appearance.cardMinHeight > 0
              ? `${Math.min(appearance.cardMinHeight, 130)}px`
              : undefined,
          paddingTop: `${appearance.cardPaddingY}px`,
          paddingBottom: `${appearance.cardPaddingY}px`,
          backgroundColor: appearance.cardBgColor,
          borderColor: appearance.borderColor,
          borderWidth: `${appearance.cardBorderWidth}px`,
          borderStyle: 'solid',
          borderRadius: `${appearance.cardRadius}px`,
          boxShadow: getCardShadowCss(appearance.cardShadow),
        }}
        className="mx-auto flex flex-col justify-between gap-1.5 px-3.5 transition-all duration-150"
      >
        {isTopTimestamp && renderPreviewTimestamp()}
        <p
          style={{
            fontSize: `${appearance.fontSize}px`,
            lineHeight: appearance.lineHeight,
            fontWeight: appearance.fontWeight,
            color: appearance.textColor,
          }}
        >
          Exemplo de nota rápida com{' '}
          <span
            style={{
              color: appearance.accentColor,
            }}
            className="font-medium"
          >
            #visual
          </span>{' '}
          personalizado.
        </p>
        {isBottomTimestamp && renderPreviewTimestamp()}
      </div>
    </div>
  );

  const colorPickers: {
    key:
      | 'bgColor'
      | 'cardBgColor'
      | 'tabBarBgColor'
      | 'inputBgColor'
      | 'borderColor'
      | 'accentColor'
      | 'textColor'
      | 'mutedTextColor';
    label: string;
  }[] = [
    { key: 'bgColor', label: 'Fundo do app' },
    { key: 'cardBgColor', label: 'Fundo dos cards' },
    { key: 'tabBarBgColor', label: 'Barra das guias' },
    { key: 'inputBgColor', label: 'Busca e rodapé' },
    { key: 'borderColor', label: 'Bordas' },
    { key: 'accentColor', label: 'Cor destaque' },
    { key: 'textColor', label: 'Texto principal' },
    { key: 'mutedTextColor', label: 'Horário e detalhes' },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      onClick={onClose}
    >
      <div
        className="vn-animate-modal-in vn-scroll max-h-[90dvh] w-full max-w-[470px] overflow-y-auto rounded-2xl border border-[var(--vn-border)] bg-[var(--vn-bg)] p-5 shadow-2xl shadow-black/50 sm:p-6"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[var(--vn-border-subtle)] pb-4">
          <h2
            id="settings-modal-title"
            className="text-lg font-semibold tracking-tight text-[var(--vn-text)]"
          >
            Configurações
          </h2>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Fechar configurações"
            className="flex h-10 w-10 items-center justify-center rounded-lg text-[var(--vn-muted)] transition-colors duration-150 hover:bg-[var(--vn-card)] hover:text-[var(--vn-text)]"
          >
            <CloseIcon className="h-5 w-5" />
          </button>
        </div>

        {/* 4 Abas: Cores | Fonte | Topo e Baixo | Geral */}
        <div
          role="tablist"
          aria-label="Seções de configurações"
          className="mt-4 grid grid-cols-4 gap-1 rounded-xl border border-[var(--vn-border)] bg-[var(--vn-surface-alt)] p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'colors'}
            onClick={() => setActiveTab('colors')}
            style={
              activeTab === 'colors'
                ? {
                    backgroundColor: 'var(--vn-accent-soft)',
                    color: 'var(--vn-accent)',
                  }
                : undefined
            }
            className={`min-h-[36px] rounded-lg px-1.5 text-xs font-semibold transition-colors duration-150 ${
              activeTab === 'colors'
                ? ''
                : 'text-[var(--vn-muted)] hover:text-[var(--vn-text)]'
            }`}
          >
            Cores
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'font'}
            onClick={() => setActiveTab('font')}
            style={
              activeTab === 'font'
                ? {
                    backgroundColor: 'var(--vn-accent-soft)',
                    color: 'var(--vn-accent)',
                  }
                : undefined
            }
            className={`min-h-[36px] rounded-lg px-1.5 text-xs font-semibold transition-colors duration-150 ${
              activeTab === 'font'
                ? ''
                : 'text-[var(--vn-muted)] hover:text-[var(--vn-text)]'
            }`}
          >
            Fonte
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'layout'}
            onClick={() => setActiveTab('layout')}
            style={
              activeTab === 'layout'
                ? {
                    backgroundColor: 'var(--vn-accent-soft)',
                    color: 'var(--vn-accent)',
                  }
                : undefined
            }
            className={`min-h-[36px] rounded-lg px-1.5 text-xs font-semibold transition-colors duration-150 ${
              activeTab === 'layout'
                ? ''
                : 'text-[var(--vn-muted)] hover:text-[var(--vn-text)]'
            }`}
          >
            Topo e Baixo
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'general'}
            onClick={() => setActiveTab('general')}
            style={
              activeTab === 'general'
                ? {
                    backgroundColor: 'var(--vn-accent-soft)',
                    color: 'var(--vn-accent)',
                  }
                : undefined
            }
            className={`min-h-[36px] rounded-lg px-1.5 text-xs font-semibold transition-colors duration-150 ${
              activeTab === 'general'
                ? ''
                : 'text-[var(--vn-muted)] hover:text-[var(--vn-text)]'
            }`}
          >
            Geral
          </button>
        </div>

        {activeTab === 'colors' && (
          <div className="mt-5 space-y-5">
            {renderLivePreview()}

            {/* Temas prontos */}
            <div>
              <h3 className="mb-2 text-xs font-semibold tracking-wide text-[var(--vn-muted)] uppercase">
                Temas prontos
              </h3>
              <div className="grid grid-cols-2 gap-2">
                {THEME_PRESETS.map((preset) => {
                  const isActive = appearance.themeId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleApplyPreset(preset)}
                      aria-pressed={isActive}
                      style={
                        isActive
                          ? {
                              borderColor: 'var(--vn-accent)',
                              backgroundColor: 'var(--vn-accent-soft)',
                              color: 'var(--vn-text)',
                            }
                          : undefined
                      }
                      className={`flex items-center gap-2.5 rounded-xl border px-3 py-2 text-left text-xs font-medium transition-colors duration-150 ${
                        isActive
                          ? ''
                          : 'border-[var(--vn-border)] bg-[var(--vn-card)] text-[var(--vn-muted)] hover:border-[var(--vn-accent)] hover:text-[var(--vn-text)]'
                      }`}
                    >
                      <span className="flex shrink-0 -space-x-1">
                        <span
                          style={{ backgroundColor: preset.bgColor }}
                          className="h-4 w-4 rounded-full border border-black/25 ring-1 ring-white/25"
                        />
                        <span
                          style={{ backgroundColor: preset.cardBgColor }}
                          className="h-4 w-4 rounded-full border border-black/25 ring-1 ring-white/25"
                        />
                        <span
                          style={{ backgroundColor: preset.accentColor }}
                          className="h-4 w-4 rounded-full border border-black/25 ring-1 ring-white/25"
                        />
                      </span>
                      <span className="truncate">{preset.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Cores personalizadas */}
            <div className="border-t border-[var(--vn-border-subtle)] pt-4">
              <h3 className="mb-2.5 text-xs font-semibold tracking-wide text-[var(--vn-muted)] uppercase">
                Cores personalizadas
              </h3>
              <div className="grid grid-cols-2 gap-2.5">
                {colorPickers.map((item) => (
                  <label
                    key={item.key}
                    className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-[var(--vn-border)] bg-[var(--vn-card)] px-3 py-2 transition-colors duration-150 hover:border-[var(--vn-accent)]"
                  >
                    <div className="min-w-0">
                      <span className="block truncate text-xs font-medium text-[var(--vn-text)]">
                        {item.label}
                      </span>
                      <span className="block text-[11px] text-[var(--vn-muted)] tabular-nums">
                        {appearance[item.key]}
                      </span>
                    </div>
                    <input
                      type="color"
                      value={appearance[item.key]}
                      onChange={(event) =>
                        handleColorChange(item.key, event.target.value)
                      }
                      aria-label={item.label}
                      className="h-7 w-8 shrink-0 cursor-pointer rounded-md border border-[var(--vn-border)] bg-transparent p-0"
                    />
                  </label>
                ))}
              </div>
            </div>

            {/* Visual e dimensões dos retângulos */}
            <div className="space-y-3 border-t border-[var(--vn-border-subtle)] pt-4">
              <h3 className="text-xs font-semibold tracking-wide text-[var(--vn-muted)] uppercase">
                Visual dos retângulos
              </h3>

              <div>
                <div className="mb-1 flex items-center justify-between text-xs">
                  <label
                    htmlFor="voznota-cardwidth-range"
                    className="font-medium text-[var(--vn-text)]"
                  >
                    Largura dos retângulos
                  </label>
                  <span className="text-[var(--vn-muted)] tabular-nums">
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
                  style={{ accentColor: appearance.accentColor }}
                  className="h-1.5 w-full cursor-pointer"
                />
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between text-xs">
                  <label
                    htmlFor="voznota-cardheight-range"
                    className="font-medium text-[var(--vn-text)]"
                  >
                    Altura mínima dos retângulos
                  </label>
                  <span className="text-[var(--vn-muted)] tabular-nums">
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
                  style={{ accentColor: appearance.accentColor }}
                  className="h-1.5 w-full cursor-pointer"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <label
                      htmlFor="voznota-cardpad-range"
                      className="font-medium text-[var(--vn-text)]"
                    >
                      Respiro interno
                    </label>
                    <span className="text-[var(--vn-muted)] tabular-nums">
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
                    style={{ accentColor: appearance.accentColor }}
                    className="h-1.5 w-full cursor-pointer"
                  />
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <label
                      htmlFor="voznota-cardgap-range"
                      className="font-medium text-[var(--vn-text)]"
                    >
                      Distância entre notas
                    </label>
                    <span className="text-[var(--vn-muted)] tabular-nums">
                      {appearance.cardGap} px
                    </span>
                  </div>
                  <input
                    id="voznota-cardgap-range"
                    type="range"
                    min={4}
                    max={28}
                    step={2}
                    value={appearance.cardGap}
                    onChange={(event) =>
                      onChangeAppearance({
                        cardGap: Number(event.target.value),
                      })
                    }
                    style={{ accentColor: appearance.accentColor }}
                    className="h-1.5 w-full cursor-pointer"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <label
                      htmlFor="voznota-cardradius-range"
                      className="font-medium text-[var(--vn-text)]"
                    >
                      Cantos arredondados
                    </label>
                    <span className="text-[var(--vn-muted)] tabular-nums">
                      {appearance.cardRadius} px
                    </span>
                  </div>
                  <input
                    id="voznota-cardradius-range"
                    type="range"
                    min={0}
                    max={24}
                    step={2}
                    value={appearance.cardRadius}
                    onChange={(event) =>
                      onChangeAppearance({
                        cardRadius: Number(event.target.value),
                      })
                    }
                    style={{ accentColor: appearance.accentColor }}
                    className="h-1.5 w-full cursor-pointer"
                  />
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <label
                      htmlFor="voznota-cardborder-range"
                      className="font-medium text-[var(--vn-text)]"
                    >
                      Espessura da borda
                    </label>
                    <span className="text-[var(--vn-muted)] tabular-nums">
                      {appearance.cardBorderWidth === 0
                        ? 'Sem borda'
                        : `${appearance.cardBorderWidth} px`}
                    </span>
                  </div>
                  <input
                    id="voznota-cardborder-range"
                    type="range"
                    min={0}
                    max={3}
                    step={1}
                    value={appearance.cardBorderWidth}
                    onChange={(event) =>
                      onChangeAppearance({
                        cardBorderWidth: Number(event.target.value),
                      })
                    }
                    style={{ accentColor: appearance.accentColor }}
                    className="h-1.5 w-full cursor-pointer"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="voznota-shadow-select"
                  className="mb-1.5 block text-xs font-medium text-[var(--vn-text)]"
                >
                  Sombra dos retângulos
                </label>
                <div className="relative">
                  <select
                    id="voznota-shadow-select"
                    value={appearance.cardShadow}
                    onChange={(event) =>
                      onChangeAppearance({
                        cardShadow: event.target.value as CardShadowStyle,
                      })
                    }
                    className="w-full appearance-none rounded-xl border border-[var(--vn-border)] bg-[var(--vn-card)] px-3 py-2 pr-8 text-xs text-[var(--vn-text)] transition-colors duration-150 hover:border-[var(--vn-accent)] focus:border-[var(--vn-accent)] focus:outline-none"
                  >
                    {CARD_SHADOW_OPTIONS.map((option) => (
                      <option
                        key={option.value}
                        value={option.value}
                        style={{
                          backgroundColor: appearance.cardBgColor,
                          color: appearance.textColor,
                        }}
                      >
                        {option.label}
                      </option>
                    ))}
                  </select>
                  <ChevronDownIcon className="pointer-events-none absolute top-1/2 right-2.5 h-4 w-4 -translate-y-1/2 text-[var(--vn-muted)]" />
                </div>
              </div>
            </div>

            <div className="border-t border-[var(--vn-border-subtle)] pt-3">
              <button
                type="button"
                onClick={onResetAppearance}
                className="flex min-h-[38px] w-full items-center justify-center rounded-xl border border-[var(--vn-border)] bg-[var(--vn-card)] px-4 text-xs font-medium text-[var(--vn-muted)] transition-colors duration-150 hover:border-[var(--vn-accent)] hover:text-[var(--vn-text)]"
              >
                Restaurar cores e visual padrão
              </button>
            </div>
          </div>
        )}

        {activeTab === 'font' && (
          <div className="mt-5 space-y-5">
            {renderLivePreview()}

            {/* Fonte e Peso */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="voznota-font-select"
                  className="mb-1.5 block text-xs font-medium text-[var(--vn-text)]"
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
                    className="w-full appearance-none rounded-xl border border-[var(--vn-border)] bg-[var(--vn-card)] px-3 py-2 pr-8 text-xs text-[var(--vn-text)] transition-colors duration-150 hover:border-[var(--vn-accent)] focus:border-[var(--vn-accent)] focus:outline-none"
                  >
                    {FONT_OPTIONS.map((option) => (
                      <option
                        key={option.id}
                        value={option.id}
                        style={{
                          backgroundColor: appearance.cardBgColor,
                          color: appearance.textColor,
                        }}
                      >
                        {option.label}
                      </option>
                    ))}
                  </select>
                  <ChevronDownIcon className="pointer-events-none absolute top-1/2 right-2.5 h-4 w-4 -translate-y-1/2 text-[var(--vn-muted)]" />
                </div>
              </div>

              <div>
                <label
                  htmlFor="voznota-weight-select"
                  className="mb-1.5 block text-xs font-medium text-[var(--vn-text)]"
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
                    className="w-full appearance-none rounded-xl border border-[var(--vn-border)] bg-[var(--vn-card)] px-3 py-2 pr-8 text-xs text-[var(--vn-text)] transition-colors duration-150 hover:border-[var(--vn-accent)] focus:border-[var(--vn-accent)] focus:outline-none"
                  >
                    {FONT_WEIGHT_OPTIONS.map((option) => (
                      <option
                        key={option.value}
                        value={option.value}
                        style={{
                          backgroundColor: appearance.cardBgColor,
                          color: appearance.textColor,
                        }}
                      >
                        {option.label}
                      </option>
                    ))}
                  </select>
                  <ChevronDownIcon className="pointer-events-none absolute top-1/2 right-2.5 h-4 w-4 -translate-y-1/2 text-[var(--vn-muted)]" />
                </div>
              </div>
            </div>

            {/* Tamanho e Altura da fonte */}
            <div className="space-y-3 border-t border-[var(--vn-border-subtle)] pt-4">
              <div>
                <div className="mb-1 flex items-center justify-between text-xs">
                  <label
                    htmlFor="voznota-fontsize-range"
                    className="font-medium text-[var(--vn-text)]"
                  >
                    Tamanho da fonte
                  </label>
                  <span className="text-[var(--vn-muted)] tabular-nums">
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
                  style={{ accentColor: appearance.accentColor }}
                  className="h-1.5 w-full cursor-pointer"
                />
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between text-xs">
                  <label
                    htmlFor="voznota-lineheight-range"
                    className="font-medium text-[var(--vn-text)]"
                  >
                    Altura da linha da fonte
                  </label>
                  <span className="text-[var(--vn-muted)] tabular-nums">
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
                  style={{ accentColor: appearance.accentColor }}
                  className="h-1.5 w-full cursor-pointer"
                />
              </div>
            </div>

            {/* Horário ("Hoje, 21:57") */}
            <div className="space-y-3 border-t border-[var(--vn-border-subtle)] pt-4">
              <h3 className="text-xs font-semibold tracking-wide text-[var(--vn-muted)] uppercase">
                Horário (ex: Hoje, 21:57)
              </h3>

              <div>
                <label
                  htmlFor="voznota-tspos-select"
                  className="mb-1.5 block text-xs font-medium text-[var(--vn-text)]"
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
                    className="w-full appearance-none rounded-xl border border-[var(--vn-border)] bg-[var(--vn-card)] px-3 py-2 pr-8 text-xs text-[var(--vn-text)] transition-colors duration-150 hover:border-[var(--vn-accent)] focus:border-[var(--vn-accent)] focus:outline-none"
                  >
                    {TIMESTAMP_POSITION_OPTIONS.map((option) => (
                      <option
                        key={option.value}
                        value={option.value}
                        style={{
                          backgroundColor: appearance.cardBgColor,
                          color: appearance.textColor,
                        }}
                      >
                        {option.label}
                      </option>
                    ))}
                  </select>
                  <ChevronDownIcon className="pointer-events-none absolute top-1/2 right-2.5 h-4 w-4 -translate-y-1/2 text-[var(--vn-muted)]" />
                </div>
              </div>

              {appearance.timestampPosition !== 'hidden' && (
                <div>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <label
                      htmlFor="voznota-tssize-range"
                      className="font-medium text-[var(--vn-text)]"
                    >
                      Tamanho do horário
                    </label>
                    <span className="text-[var(--vn-muted)] tabular-nums">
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
                    style={{ accentColor: appearance.accentColor }}
                    className="h-1.5 w-full cursor-pointer"
                  />
                </div>
              )}
            </div>

            <div className="border-t border-[var(--vn-border-subtle)] pt-3">
              <button
                type="button"
                onClick={onResetAppearance}
                className="flex min-h-[38px] w-full items-center justify-center rounded-xl border border-[var(--vn-border)] bg-[var(--vn-card)] px-4 text-xs font-medium text-[var(--vn-muted)] transition-colors duration-150 hover:border-[var(--vn-accent)] hover:text-[var(--vn-text)]"
              >
                Restaurar aparência padrão
              </button>
            </div>
          </div>
        )}

        {activeTab === 'layout' && (
          <div className="mt-5 space-y-5">
            {/* Pré-visualização de topo e rodapé */}
            <div
              style={{
                backgroundColor: appearance.bgColor,
                borderColor: appearance.borderColor,
                fontFamily: getFontFamilyStack(appearance.fontFamily),
              }}
              className="overflow-hidden rounded-xl border transition-colors duration-150"
            >
              {/* Topo: guias */}
              <div
                style={{
                  backgroundColor: appearance.tabBarBgColor,
                  borderColor: appearance.borderColor,
                  gap: `${appearance.tabGap}px`,
                }}
                className="flex items-end border-b px-2.5 pt-2"
              >
                <div
                  style={{
                    height: `${Math.min(appearance.tabHeight, 44)}px`,
                    paddingLeft: `${appearance.tabPaddingX}px`,
                    paddingRight: `${appearance.tabPaddingX}px`,
                    fontSize: `${appearance.tabFontSize}px`,
                    borderTopLeftRadius: `${appearance.tabRadius}px`,
                    borderTopRightRadius: `${appearance.tabRadius}px`,
                    backgroundColor: appearance.bgColor,
                    borderColor: appearance.borderColor,
                    color: appearance.textColor,
                  }}
                  className="relative -mb-px flex items-center border border-b-transparent font-semibold"
                >
                  <span
                    style={{ backgroundColor: appearance.accentColor }}
                    className="absolute top-0 right-2 left-2 h-[2px] rounded-b-full"
                  />
                  <span className="truncate">{appearance.principalTabName}</span>
                </div>
                <div
                  style={{
                    height: `${Math.min(appearance.tabHeight, 44)}px`,
                    paddingLeft: `${appearance.tabPaddingX}px`,
                    paddingRight: `${appearance.tabPaddingX}px`,
                    fontSize: `${appearance.tabFontSize}px`,
                    borderTopLeftRadius: `${appearance.tabRadius}px`,
                    borderTopRightRadius: `${appearance.tabRadius}px`,
                    color: appearance.mutedTextColor,
                  }}
                  className="flex items-center"
                >
                  Guia 2
                </div>
              </div>

              {/* Busca */}
              <div
                style={{
                  paddingTop: `${Math.min(appearance.topSectionPaddingY, 16)}px`,
                  paddingBottom: `${Math.min(appearance.topSectionPaddingY, 16)}px`,
                }}
                className="px-3"
              >
                <div
                  style={{
                    width: `${appearance.searchWidthPercent}%`,
                    height: `${Math.min(appearance.searchHeight, 48)}px`,
                    borderRadius: `${appearance.searchRadius}px`,
                    fontSize: `${appearance.searchFontSize}px`,
                    backgroundColor: appearance.inputBgColor,
                    borderColor: appearance.borderColor,
                    color: appearance.mutedTextColor,
                  }}
                  className="mx-auto flex items-center border px-3"
                >
                  Buscar notas...
                </div>
              </div>

              {/* Rodapé */}
              <div
                style={{
                  paddingTop: `${Math.min(appearance.bottomBarPaddingY, 16)}px`,
                  paddingBottom: `${Math.min(appearance.bottomBarPaddingY, 16)}px`,
                  borderColor: appearance.borderColor,
                }}
                className="border-t px-3"
              >
                <div
                  style={{ width: `${appearance.composerWidthPercent}%` }}
                  className="mx-auto flex items-center gap-2"
                >
                  <div
                    style={{
                      minHeight: `${Math.min(appearance.composerMinHeight, 60)}px`,
                      borderRadius: `${appearance.composerRadius}px`,
                      fontSize: `${appearance.composerFontSize}px`,
                      backgroundColor: appearance.inputBgColor,
                      borderColor: appearance.borderColor,
                      color: appearance.mutedTextColor,
                    }}
                    className="flex flex-1 items-center border px-3"
                  >
                    Escreva uma nota...
                  </div>
                  <div
                    style={{
                      width: `${Math.min(appearance.micButtonSize, 52)}px`,
                      height: `${Math.min(appearance.micButtonSize, 52)}px`,
                      backgroundColor: appearance.accentColor,
                    }}
                    className="shrink-0 rounded-full"
                  />
                </div>
              </div>
            </div>

            {/* 1. Marcador da Guia (Parte de cima) */}
            <div className="space-y-3 border-t border-[var(--vn-border-subtle)] pt-4">
              <h3 className="text-xs font-semibold tracking-wide text-[var(--vn-muted)] uppercase">
                Parte de cima · Marcador da Guia
              </h3>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <label
                      htmlFor="voznota-tabheight-range"
                      className="font-medium text-[var(--vn-text)]"
                    >
                      Altura da guia
                    </label>
                    <span className="text-[var(--vn-muted)] tabular-nums">
                      {appearance.tabHeight} px
                    </span>
                  </div>
                  <input
                    id="voznota-tabheight-range"
                    type="range"
                    min={26}
                    max={56}
                    step={2}
                    value={appearance.tabHeight}
                    onChange={(event) =>
                      onChangeAppearance({
                        tabHeight: Number(event.target.value),
                      })
                    }
                    style={{ accentColor: appearance.accentColor }}
                    className="h-1.5 w-full cursor-pointer"
                  />
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <label
                      htmlFor="voznota-tabpad-range"
                      className="font-medium text-[var(--vn-text)]"
                    >
                      Largura da guia
                    </label>
                    <span className="text-[var(--vn-muted)] tabular-nums">
                      {appearance.tabPaddingX} px
                    </span>
                  </div>
                  <input
                    id="voznota-tabpad-range"
                    type="range"
                    min={8}
                    max={32}
                    step={2}
                    value={appearance.tabPaddingX}
                    onChange={(event) =>
                      onChangeAppearance({
                        tabPaddingX: Number(event.target.value),
                      })
                    }
                    style={{ accentColor: appearance.accentColor }}
                    className="h-1.5 w-full cursor-pointer"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <label
                      htmlFor="voznota-tabfont-range"
                      className="font-medium text-[var(--vn-text)]"
                    >
                      Texto da guia
                    </label>
                    <span className="text-[var(--vn-muted)] tabular-nums">
                      {appearance.tabFontSize} px
                    </span>
                  </div>
                  <input
                    id="voznota-tabfont-range"
                    type="range"
                    min={10}
                    max={18}
                    step={1}
                    value={appearance.tabFontSize}
                    onChange={(event) =>
                      onChangeAppearance({
                        tabFontSize: Number(event.target.value),
                      })
                    }
                    style={{ accentColor: appearance.accentColor }}
                    className="h-1.5 w-full cursor-pointer"
                  />
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <label
                      htmlFor="voznota-tabradius-range"
                      className="font-medium text-[var(--vn-text)]"
                    >
                      Cantos da guia
                    </label>
                    <span className="text-[var(--vn-muted)] tabular-nums">
                      {appearance.tabRadius} px
                    </span>
                  </div>
                  <input
                    id="voznota-tabradius-range"
                    type="range"
                    min={0}
                    max={20}
                    step={2}
                    value={appearance.tabRadius}
                    onChange={(event) =>
                      onChangeAppearance({
                        tabRadius: Number(event.target.value),
                      })
                    }
                    style={{ accentColor: appearance.accentColor }}
                    className="h-1.5 w-full cursor-pointer"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <label
                      htmlFor="voznota-tabmaxw-range"
                      className="font-medium text-[var(--vn-text)]"
                    >
                      Tamanho máx. do nome
                    </label>
                    <span className="text-[var(--vn-muted)] tabular-nums">
                      {appearance.tabMaxWidth} px
                    </span>
                  </div>
                  <input
                    id="voznota-tabmaxw-range"
                    type="range"
                    min={80}
                    max={260}
                    step={10}
                    value={appearance.tabMaxWidth}
                    onChange={(event) =>
                      onChangeAppearance({
                        tabMaxWidth: Number(event.target.value),
                      })
                    }
                    style={{ accentColor: appearance.accentColor }}
                    className="h-1.5 w-full cursor-pointer"
                  />
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <label
                      htmlFor="voznota-tabgap-range"
                      className="font-medium text-[var(--vn-text)]"
                    >
                      Espaço entre guias
                    </label>
                    <span className="text-[var(--vn-muted)] tabular-nums">
                      {appearance.tabGap} px
                    </span>
                  </div>
                  <input
                    id="voznota-tabgap-range"
                    type="range"
                    min={0}
                    max={16}
                    step={2}
                    value={appearance.tabGap}
                    onChange={(event) =>
                      onChangeAppearance({
                        tabGap: Number(event.target.value),
                      })
                    }
                    style={{ accentColor: appearance.accentColor }}
                    className="h-1.5 w-full cursor-pointer"
                  />
                </div>
              </div>
            </div>

            {/* 2. Barra de Busca (Parte de cima) */}
            <div className="space-y-3 border-t border-[var(--vn-border-subtle)] pt-4">
              <h3 className="text-xs font-semibold tracking-wide text-[var(--vn-muted)] uppercase">
                Parte de cima · Barra de Busca
              </h3>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <label
                      htmlFor="voznota-searchheight-range"
                      className="font-medium text-[var(--vn-text)]"
                    >
                      Altura da busca e botões
                    </label>
                    <span className="text-[var(--vn-muted)] tabular-nums">
                      {appearance.searchHeight} px
                    </span>
                  </div>
                  <input
                    id="voznota-searchheight-range"
                    type="range"
                    min={34}
                    max={60}
                    step={2}
                    value={appearance.searchHeight}
                    onChange={(event) =>
                      onChangeAppearance({
                        searchHeight: Number(event.target.value),
                      })
                    }
                    style={{ accentColor: appearance.accentColor }}
                    className="h-1.5 w-full cursor-pointer"
                  />
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <label
                      htmlFor="voznota-searchwidth-range"
                      className="font-medium text-[var(--vn-text)]"
                    >
                      Largura da barra
                    </label>
                    <span className="text-[var(--vn-muted)] tabular-nums">
                      {appearance.searchWidthPercent}%
                    </span>
                  </div>
                  <input
                    id="voznota-searchwidth-range"
                    type="range"
                    min={50}
                    max={100}
                    step={5}
                    value={appearance.searchWidthPercent}
                    onChange={(event) =>
                      onChangeAppearance({
                        searchWidthPercent: Number(event.target.value),
                      })
                    }
                    style={{ accentColor: appearance.accentColor }}
                    className="h-1.5 w-full cursor-pointer"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <label
                      htmlFor="voznota-searchfont-range"
                      className="font-medium text-[var(--vn-text)]"
                    >
                      Texto da busca
                    </label>
                    <span className="text-[var(--vn-muted)] tabular-nums">
                      {appearance.searchFontSize} px
                    </span>
                  </div>
                  <input
                    id="voznota-searchfont-range"
                    type="range"
                    min={12}
                    max={20}
                    step={1}
                    value={appearance.searchFontSize}
                    onChange={(event) =>
                      onChangeAppearance({
                        searchFontSize: Number(event.target.value),
                      })
                    }
                    style={{ accentColor: appearance.accentColor }}
                    className="h-1.5 w-full cursor-pointer"
                  />
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <label
                      htmlFor="voznota-searchradius-range"
                      className="font-medium text-[var(--vn-text)]"
                    >
                      Cantos da busca
                    </label>
                    <span className="text-[var(--vn-muted)] tabular-nums">
                      {appearance.searchRadius} px
                    </span>
                  </div>
                  <input
                    id="voznota-searchradius-range"
                    type="range"
                    min={0}
                    max={24}
                    step={2}
                    value={appearance.searchRadius}
                    onChange={(event) =>
                      onChangeAppearance({
                        searchRadius: Number(event.target.value),
                      })
                    }
                    style={{ accentColor: appearance.accentColor }}
                    className="h-1.5 w-full cursor-pointer"
                  />
                </div>
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between text-xs">
                  <label
                    htmlFor="voznota-toppad-range"
                    className="font-medium text-[var(--vn-text)]"
                  >
                    Respiro da faixa superior
                  </label>
                  <span className="text-[var(--vn-muted)] tabular-nums">
                    {appearance.topSectionPaddingY} px
                  </span>
                </div>
                <input
                  id="voznota-toppad-range"
                  type="range"
                  min={4}
                  max={28}
                  step={2}
                  value={appearance.topSectionPaddingY}
                  onChange={(event) =>
                    onChangeAppearance({
                      topSectionPaddingY: Number(event.target.value),
                    })
                  }
                  style={{ accentColor: appearance.accentColor }}
                  className="h-1.5 w-full cursor-pointer"
                />
              </div>
            </div>

            {/* 3. Parte de baixo (Barra de digitação e microfone) */}
            <div className="space-y-3 border-t border-[var(--vn-border-subtle)] pt-4">
              <h3 className="text-xs font-semibold tracking-wide text-[var(--vn-muted)] uppercase">
                Parte de baixo · Digitação e Microfone
              </h3>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <label
                      htmlFor="voznota-composerheight-range"
                      className="font-medium text-[var(--vn-text)]"
                    >
                      Altura da caixa inferior
                    </label>
                    <span className="text-[var(--vn-muted)] tabular-nums">
                      {appearance.composerMinHeight} px
                    </span>
                  </div>
                  <input
                    id="voznota-composerheight-range"
                    type="range"
                    min={36}
                    max={96}
                    step={4}
                    value={appearance.composerMinHeight}
                    onChange={(event) =>
                      onChangeAppearance({
                        composerMinHeight: Number(event.target.value),
                      })
                    }
                    style={{ accentColor: appearance.accentColor }}
                    className="h-1.5 w-full cursor-pointer"
                  />
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <label
                      htmlFor="voznota-composerwidth-range"
                      className="font-medium text-[var(--vn-text)]"
                    >
                      Largura da barra inferior
                    </label>
                    <span className="text-[var(--vn-muted)] tabular-nums">
                      {appearance.composerWidthPercent}%
                    </span>
                  </div>
                  <input
                    id="voznota-composerwidth-range"
                    type="range"
                    min={50}
                    max={100}
                    step={5}
                    value={appearance.composerWidthPercent}
                    onChange={(event) =>
                      onChangeAppearance({
                        composerWidthPercent: Number(event.target.value),
                      })
                    }
                    style={{ accentColor: appearance.accentColor }}
                    className="h-1.5 w-full cursor-pointer"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <label
                      htmlFor="voznota-composerfont-range"
                      className="font-medium text-[var(--vn-text)]"
                    >
                      Texto ao digitar
                    </label>
                    <span className="text-[var(--vn-muted)] tabular-nums">
                      {appearance.composerFontSize} px
                    </span>
                  </div>
                  <input
                    id="voznota-composerfont-range"
                    type="range"
                    min={12}
                    max={22}
                    step={1}
                    value={appearance.composerFontSize}
                    onChange={(event) =>
                      onChangeAppearance({
                        composerFontSize: Number(event.target.value),
                      })
                    }
                    style={{ accentColor: appearance.accentColor }}
                    className="h-1.5 w-full cursor-pointer"
                  />
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <label
                      htmlFor="voznota-composerradius-range"
                      className="font-medium text-[var(--vn-text)]"
                    >
                      Cantos da caixa inferior
                    </label>
                    <span className="text-[var(--vn-muted)] tabular-nums">
                      {appearance.composerRadius} px
                    </span>
                  </div>
                  <input
                    id="voznota-composerradius-range"
                    type="range"
                    min={4}
                    max={32}
                    step={2}
                    value={appearance.composerRadius}
                    onChange={(event) =>
                      onChangeAppearance({
                        composerRadius: Number(event.target.value),
                      })
                    }
                    style={{ accentColor: appearance.accentColor }}
                    className="h-1.5 w-full cursor-pointer"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <label
                      htmlFor="voznota-micbtn-range"
                      className="font-medium text-[var(--vn-text)]"
                    >
                      Botão microfone / salvar
                    </label>
                    <span className="text-[var(--vn-muted)] tabular-nums">
                      {appearance.micButtonSize} px
                    </span>
                  </div>
                  <input
                    id="voznota-micbtn-range"
                    type="range"
                    min={36}
                    max={68}
                    step={2}
                    value={appearance.micButtonSize}
                    onChange={(event) =>
                      onChangeAppearance({
                        micButtonSize: Number(event.target.value),
                      })
                    }
                    style={{ accentColor: appearance.accentColor }}
                    className="h-1.5 w-full cursor-pointer"
                  />
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <label
                      htmlFor="voznota-bottompad-range"
                      className="font-medium text-[var(--vn-text)]"
                    >
                      Respiro inferior
                    </label>
                    <span className="text-[var(--vn-muted)] tabular-nums">
                      {appearance.bottomBarPaddingY} px
                    </span>
                  </div>
                  <input
                    id="voznota-bottompad-range"
                    type="range"
                    min={4}
                    max={24}
                    step={2}
                    value={appearance.bottomBarPaddingY}
                    onChange={(event) =>
                      onChangeAppearance({
                        bottomBarPaddingY: Number(event.target.value),
                      })
                    }
                    style={{ accentColor: appearance.accentColor }}
                    className="h-1.5 w-full cursor-pointer"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-4 pt-1">
                <span
                  id="shortcut-hints-label"
                  className="text-xs font-medium text-[var(--vn-text)]"
                >
                  Mostrar dicas de atalho embaixo
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={appearance.showShortcutHints}
                  aria-labelledby="shortcut-hints-label"
                  onClick={() =>
                    onChangeAppearance({
                      showShortcutHints: !appearance.showShortcutHints,
                    })
                  }
                  style={
                    appearance.showShortcutHints
                      ? {
                          borderColor: 'var(--vn-accent)',
                          backgroundColor: 'var(--vn-accent)',
                        }
                      : undefined
                  }
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors duration-150 ${
                    appearance.showShortcutHints
                      ? ''
                      : 'border-[var(--vn-border)] bg-[var(--vn-card)]'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-150 ${
                      appearance.showShortcutHints
                        ? 'translate-x-5.5'
                        : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
            </div>

            <div className="border-t border-[var(--vn-border-subtle)] pt-3">
              <button
                type="button"
                onClick={onResetAppearance}
                className="flex min-h-[38px] w-full items-center justify-center rounded-xl border border-[var(--vn-border)] bg-[var(--vn-card)] px-4 text-xs font-medium text-[var(--vn-muted)] transition-colors duration-150 hover:border-[var(--vn-accent)] hover:text-[var(--vn-text)]"
              >
                Restaurar aparência padrão
              </button>
            </div>
          </div>
        )}

        {activeTab === 'general' && (
          <div className="mt-5 space-y-5">
            {/* 1. Idioma da transcrição */}
            <div>
              <label
                htmlFor="voznota-language-select"
                className="mb-2 block text-sm font-medium text-[var(--vn-text)]"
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
                  className="w-full appearance-none rounded-xl border border-[var(--vn-border)] bg-[var(--vn-card)] px-3.5 py-2.5 pr-10 text-sm text-[var(--vn-text)] transition-colors duration-150 hover:border-[var(--vn-accent)] focus:border-[var(--vn-accent)] focus:outline-none"
                >
                  {LANGUAGE_OPTIONS.map((option) => (
                    <option
                      key={option.value}
                      value={option.value}
                      style={{
                        backgroundColor: appearance.cardBgColor,
                        color: appearance.textColor,
                      }}
                    >
                      {option.label}
                    </option>
                  ))}
                </select>
                <ChevronDownIcon className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-[var(--vn-muted)]" />
              </div>
            </div>

            {/* 2. Sons de feedback */}
            <div className="flex items-center justify-between gap-4">
              <span
                id="sound-feedback-label"
                className="text-sm font-medium text-[var(--vn-text)]"
              >
                Sons de feedback
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={settings.soundFeedback}
                aria-labelledby="sound-feedback-label"
                onClick={onToggleSoundFeedback}
                style={
                  settings.soundFeedback
                    ? {
                        borderColor: 'var(--vn-accent)',
                        backgroundColor: 'var(--vn-accent)',
                      }
                    : undefined
                }
                className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border transition-colors duration-150 ${
                  settings.soundFeedback
                    ? ''
                    : 'border-[var(--vn-border)] bg-[var(--vn-card)]'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-150 ${
                    settings.soundFeedback ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            {/* 2b. Velocidade da leitura em voz alta */}
            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label
                  htmlFor="voznota-speechrate-range"
                  className="text-sm font-medium text-[var(--vn-text)]"
                >
                  Velocidade da leitura em voz alta
                </label>
                <span className="text-xs font-medium text-[var(--vn-muted)] tabular-nums">
                  {settings.speechRate.toFixed(2).replace(/\.?0+$/, '')}×
                </span>
              </div>
              <input
                id="voznota-speechrate-range"
                type="range"
                min={0.75}
                max={1.75}
                step={0.05}
                value={settings.speechRate}
                onChange={(event) =>
                  onChangeSpeechRate(Number(event.target.value))
                }
                style={{ accentColor: appearance.accentColor }}
                className="h-1.5 w-full cursor-pointer"
              />
              <div className="mt-1 flex justify-between text-[11px] text-[var(--vn-muted)]">
                <span>Mais devagar</span>
                <span>Normal (1×)</span>
                <span>Mais rápido</span>
              </div>
            </div>

            {/* 3. Backup e exportação */}
            <div className="border-t border-[var(--vn-border-subtle)] pt-4">
              <h3 className="mb-3 text-sm font-medium text-[var(--vn-text)]">
                Backup e exportação
              </h3>
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={handleExportJson}
                  className="flex min-h-[42px] w-full items-center justify-center rounded-xl border border-[var(--vn-border)] bg-[var(--vn-card)] px-4 text-sm font-medium text-[var(--vn-text)] transition-colors duration-150 hover:border-[var(--vn-accent)] hover:bg-[var(--vn-surface-alt)]"
                >
                  Exportar (.json)
                </button>
                <button
                  type="button"
                  onClick={handleTriggerImport}
                  className="flex min-h-[42px] w-full items-center justify-center rounded-xl border border-[var(--vn-border)] bg-[var(--vn-card)] px-4 text-sm font-medium text-[var(--vn-text)] transition-colors duration-150 hover:border-[var(--vn-accent)] hover:bg-[var(--vn-surface-alt)]"
                >
                  Importar (.json)
                </button>
                <button
                  type="button"
                  onClick={handleExportMarkdown}
                  className="flex min-h-[42px] w-full items-center justify-center rounded-xl border border-[var(--vn-border)] bg-[var(--vn-card)] px-4 text-sm font-medium text-[var(--vn-text)] transition-colors duration-150 hover:border-[var(--vn-accent)] hover:bg-[var(--vn-surface-alt)]"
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
                  style={
                    feedback.tone === 'success'
                      ? {
                          borderColor: 'var(--vn-accent)',
                          backgroundColor: 'var(--vn-accent-soft)',
                          color: 'var(--vn-accent)',
                        }
                      : undefined
                  }
                  className={`mt-3 rounded-lg border px-3 py-2 text-xs font-medium ${
                    feedback.tone === 'error'
                      ? 'border-[#E05252]/40 bg-[#3A1E20]/80 text-[#F4A3A3]'
                      : ''
                  }`}
                >
                  {feedback.text}
                </p>
              )}
            </div>

            {/* 4. Resumo de armazenamento */}
            <p className="text-xs text-[var(--vn-muted)] tabular-nums">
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
