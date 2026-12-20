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
  buildMarkdownBackup,
  exportNotesAsJson,
  exportNotesAsMarkdown,
  parseImportedBackup,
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
  onImportNotes: (
    notes: Note[],
    folders?: NoteFolder[],
    settings?: VozNotaSettings,
  ) => { addedNotes: number; addedFolders: number; restoredSettings: boolean };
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
  const [pasteImportOpen, setPasteImportOpen] = useState(false);
  const [pasteImportText, setPasteImportText] = useState('');
  const [feedback, setFeedback] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setConfirmingDeleteAll(false);
      setPasteImportOpen(false);
      setPasteImportText('');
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

  const applyImportedContent = (raw: string) => {
    const result = parseImportedBackup(raw);

    if (!result.ok) {
      setFeedback({
        tone: 'error',
        text: result.error ?? 'Não foi possível importar este conteúdo.',
      });
      return false;
    }

    const { addedNotes, addedFolders, restoredSettings } = onImportNotes(
      result.notes,
      result.folders,
      result.settings,
    );

    const parts: string[] = [];
    if (addedNotes > 0) {
      parts.push(
        addedNotes === 1 ? '1 nota' : `${addedNotes} notas`,
      );
    }
    if (addedFolders > 0) {
      parts.push(
        addedFolders === 1 ? '1 guia' : `${addedFolders} guias`,
      );
    }
    if (restoredSettings) {
      parts.push('configurações');
    }

    if (parts.length === 0) {
      setFeedback({
        tone: 'success',
        text: 'Nenhuma novidade para restaurar (tudo já estava importado).',
      });
    } else {
      setFeedback({
        tone: 'success',
        text: `Restaurado: ${parts.join(', ')}.`,
      });
    }
    return true;
  };

  const handleExportJson = () => {
    exportNotesAsJson(notes, folders, settings);
    setFeedback({
      tone: 'success',
      text: `Backup JSON completo baixado (${formatNoteCount(noteCount)} + configurações).`,
    });
  };

  const handleExportMarkdown = () => {
    exportNotesAsMarkdown(notes, folders, settings);
    setFeedback({
      tone: 'success',
      text: `Arquivo .md completo baixado (${formatNoteCount(noteCount)} + configurações).`,
    });
  };

  const handleCopyMarkdown = async () => {
    const md = buildMarkdownBackup(notes, folders, settings);
    try {
      await navigator.clipboard.writeText(md);
      setFeedback({
        tone: 'success',
        text: 'Backup .md copiado! Cole em outro navegador para importar tudo.',
      });
    } catch {
      setFeedback({
        tone: 'error',
        text: 'Não foi possível copiar automaticamente. Use Exportar (.md).',
      });
    }
  };

  const handleImportPasted = () => {
    if (applyImportedContent(pasteImportText)) {
      setPasteImportText('');
      setPasteImportOpen(false);
    }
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
      applyImportedContent(raw);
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
    { key: 'bgColor', label: 'Fundo principal' },
    { key: 'cardBgColor', label: 'Fundo das notas' },
    { key: 'tabBarBgColor', label: 'Barra de guias' },
    { key: 'inputBgColor', label: 'Busca e nova nota' },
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
            Painel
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
            {/* Pré-visualização do painel desktop */}
            <div
              style={{
                backgroundColor: appearance.bgColor,
                borderColor: appearance.borderColor,
                fontFamily: getFontFamilyStack(appearance.fontFamily),
              }}
              className="flex flex-col overflow-hidden rounded-xl border transition-colors duration-150"
            >
              {/* Barra de guias superior */}
              <div
                style={{
                  backgroundColor: appearance.tabBarBgColor,
                  borderColor: appearance.borderColor,
                }}
                className="flex items-end gap-1.5 border-b px-2.5 pt-2"
              >
                <span
                  style={{ color: appearance.textColor }}
                  className="mb-1.5 mr-2 text-[11px] font-semibold"
                >
                  VozNota
                </span>
                <div
                  style={{
                    backgroundColor: appearance.bgColor,
                    borderColor: appearance.borderColor,
                    color: appearance.textColor,
                  }}
                  className="relative -mb-px truncate rounded-t-md border border-b-0 px-2.5 py-1 text-[11px] font-semibold"
                >
                  <span
                    aria-hidden="true"
                    style={{ backgroundColor: appearance.accentColor }}
                    className="absolute top-0 right-1.5 left-1.5 h-[2px] rounded-b-full"
                  />
                  {appearance.principalTabName}
                </div>
                <div
                  style={{ color: appearance.mutedTextColor }}
                  className="truncate rounded-t-md px-2 py-1 text-[11px]"
                >
                  Guia 2
                </div>
              </div>

              {/* Área principal */}
              <div className="flex-1 p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span
                    style={{ color: appearance.textColor }}
                    className="truncate text-xs font-semibold"
                  >
                    {appearance.principalTabName}
                  </span>
                  <div
                    style={{
                      height: `${Math.min(appearance.searchHeight, 34)}px`,
                      borderRadius: `${appearance.searchRadius}px`,
                      fontSize: `${Math.min(appearance.searchFontSize, 13)}px`,
                      backgroundColor: appearance.inputBgColor,
                      borderColor: appearance.borderColor,
                      color: appearance.mutedTextColor,
                    }}
                    className="flex w-28 items-center border px-2 text-[11px]"
                  >
                    Buscar...
                  </div>
                </div>

                <div
                  style={{
                    minHeight: `${Math.min(appearance.composerMinHeight, 56)}px`,
                    borderRadius: `${appearance.composerRadius}px`,
                    fontSize: `${Math.min(appearance.composerFontSize, 14)}px`,
                    backgroundColor: appearance.inputBgColor,
                    borderColor: appearance.borderColor,
                    color: appearance.mutedTextColor,
                  }}
                  className="flex flex-col justify-between border p-2"
                >
                  <span className="text-[11px]">Escreva uma nota rápida...</span>
                  <div className="mt-1.5 flex items-center justify-between">
                    <span
                      style={{ color: appearance.accentColor }}
                      className="text-[10px] font-semibold"
                    >
                      Gravar · Foto
                    </span>
                    <span
                      style={{
                        backgroundColor: appearance.accentColor,
                        color: appearance.bgColor,
                      }}
                      className="rounded px-1.5 py-0.5 text-[10px] font-semibold"
                    >
                      Salvar
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* 1. Nome da guia principal */}
            <div className="space-y-3 border-t border-[var(--vn-border-subtle)] pt-4">
              <h3 className="text-xs font-semibold tracking-wide text-[var(--vn-muted)] uppercase">
                Barra superior · Guias
              </h3>
              <div>
                <label
                  htmlFor="voznota-principalname-input"
                  className="mb-1.5 block text-xs font-medium text-[var(--vn-text)]"
                >
                  Nome da guia inicial
                </label>
                <input
                  id="voznota-principalname-input"
                  type="text"
                  maxLength={40}
                  value={appearance.principalTabName}
                  onChange={(event) =>
                    onChangeAppearance({
                      principalTabName: event.target.value || 'Principal',
                    })
                  }
                  className="w-full rounded-xl border border-[var(--vn-border)] bg-[var(--vn-card)] px-3 py-2 text-xs text-[var(--vn-text)] transition-colors duration-150 focus:border-[var(--vn-accent)] focus:outline-none"
                />
              </div>
            </div>

            {/* 2. Barra de Busca */}
            <div className="space-y-3 border-t border-[var(--vn-border-subtle)] pt-4">
              <h3 className="text-xs font-semibold tracking-wide text-[var(--vn-muted)] uppercase">
                Busca
              </h3>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <label
                      htmlFor="voznota-searchheight-range"
                      className="font-medium text-[var(--vn-text)]"
                    >
                      Altura da busca
                    </label>
                    <span className="text-[var(--vn-muted)] tabular-nums">
                      {Math.min(44, Math.max(34, appearance.searchHeight))} px
                    </span>
                  </div>
                  <input
                    id="voznota-searchheight-range"
                    type="range"
                    min={34}
                    max={44}
                    step={2}
                    value={Math.min(44, Math.max(34, appearance.searchHeight))}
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
                    min={4}
                    max={20}
                    step={2}
                    value={Math.min(20, Math.max(4, appearance.searchRadius))}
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
                  max={18}
                  step={1}
                  value={Math.min(18, appearance.searchFontSize)}
                  onChange={(event) =>
                    onChangeAppearance({
                      searchFontSize: Number(event.target.value),
                    })
                  }
                  style={{ accentColor: appearance.accentColor }}
                  className="h-1.5 w-full cursor-pointer"
                />
              </div>
            </div>

            {/* 3. Caixa de nova nota */}
            <div className="space-y-3 border-t border-[var(--vn-border-subtle)] pt-4">
              <h3 className="text-xs font-semibold tracking-wide text-[var(--vn-muted)] uppercase">
                Caixa de nova nota
              </h3>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <label
                      htmlFor="voznota-composerheight-range"
                      className="font-medium text-[var(--vn-text)]"
                    >
                      Altura mínima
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
                      htmlFor="voznota-composerradius-range"
                      className="font-medium text-[var(--vn-text)]"
                    >
                      Cantos da caixa
                    </label>
                    <span className="text-[var(--vn-muted)] tabular-nums">
                      {appearance.composerRadius} px
                    </span>
                  </div>
                  <input
                    id="voznota-composerradius-range"
                    type="range"
                    min={6}
                    max={24}
                    step={2}
                    value={Math.min(24, Math.max(6, appearance.composerRadius))}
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

              <div>
                <div className="mb-1 flex items-center justify-between text-xs">
                  <label
                    htmlFor="voznota-composerfont-range"
                    className="font-medium text-[var(--vn-text)]"
                  >
                    Tamanho do texto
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
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleExportMarkdown}
                    className="flex min-h-[42px] items-center justify-center rounded-xl border border-[var(--vn-border)] bg-[var(--vn-card)] px-3 text-sm font-medium text-[var(--vn-text)] transition-colors duration-150 hover:border-[var(--vn-accent)] hover:bg-[var(--vn-surface-alt)]"
                  >
                    Exportar (.md)
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopyMarkdown()}
                    className="flex min-h-[42px] items-center justify-center rounded-xl border border-[var(--vn-border)] bg-[var(--vn-card)] px-3 text-sm font-medium text-[var(--vn-text)] transition-colors duration-150 hover:border-[var(--vn-accent)] hover:bg-[var(--vn-surface-alt)]"
                  >
                    Copiar (.md)
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setFeedback(null);
                    setPasteImportOpen((open) => !open);
                  }}
                  style={
                    pasteImportOpen
                      ? {
                          borderColor: 'var(--vn-accent)',
                          backgroundColor: 'var(--vn-accent-soft)',
                          color: 'var(--vn-accent)',
                        }
                      : undefined
                  }
                  className="flex min-h-[42px] w-full items-center justify-center rounded-xl border border-[var(--vn-border)] bg-[var(--vn-card)] px-4 text-sm font-medium text-[var(--vn-text)] transition-colors duration-150 hover:border-[var(--vn-accent)] hover:bg-[var(--vn-surface-alt)]"
                >
                  Colar .md para importar
                </button>

                {pasteImportOpen && (
                  <div className="vn-animate-fade-up space-y-2 rounded-xl border border-[var(--vn-border)] bg-[var(--vn-bg)] p-3">
                    <textarea
                      rows={5}
                      value={pasteImportText}
                      onChange={(event) => setPasteImportText(event.target.value)}
                      placeholder="Cole aqui o conteúdo do backup .md (ou .json)..."
                      aria-label="Colar conteúdo Markdown para importar"
                      className="vn-scroll w-full resize-y rounded-lg border border-[var(--vn-border)] bg-[var(--vn-input-bg)] p-2.5 text-xs leading-relaxed text-[var(--vn-text)] placeholder:text-[var(--vn-muted)] placeholder:opacity-70 focus:border-[var(--vn-accent)] focus:outline-none"
                    />
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setPasteImportText('');
                          setPasteImportOpen(false);
                        }}
                        className="min-h-[34px] rounded-lg border border-[var(--vn-border)] px-3 text-xs font-medium text-[var(--vn-muted)] hover:text-[var(--vn-text)]"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        onClick={handleImportPasted}
                        disabled={!pasteImportText.trim()}
                        style={{
                          backgroundColor: 'var(--vn-accent)',
                          color: 'var(--vn-accent-ink)',
                        }}
                        className="min-h-[34px] rounded-lg px-3.5 text-xs font-semibold transition-opacity duration-150 hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        Importar tudo
                      </button>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleTriggerImport}
                    className="flex min-h-[42px] items-center justify-center rounded-xl border border-[var(--vn-border)] bg-[var(--vn-card)] px-3 text-xs font-medium text-[var(--vn-text)] transition-colors duration-150 hover:border-[var(--vn-accent)] hover:bg-[var(--vn-surface-alt)]"
                  >
                    Importar arquivo
                  </button>
                  <button
                    type="button"
                    onClick={handleExportJson}
                    className="flex min-h-[42px] items-center justify-center rounded-xl border border-[var(--vn-border)] bg-[var(--vn-card)] px-3 text-xs font-medium text-[var(--vn-text)] transition-colors duration-150 hover:border-[var(--vn-accent)] hover:bg-[var(--vn-surface-alt)]"
                  >
                    Exportar (.json)
                  </button>
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".md,.markdown,.json,text/markdown,application/json"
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
