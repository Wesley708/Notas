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

type ColorSettingKey =
  | 'bgColor'
  | 'cardBgColor'
  | 'tabBarBgColor'
  | 'inputBgColor'
  | 'borderColor'
  | 'accentColor'
  | 'textColor'
  | 'mutedTextColor';

const LANGUAGE_OPTIONS: { value: SpeechLanguage; label: string }[] = [
  { value: 'pt-BR', label: 'Português (Brasil)' },
  { value: 'en-US', label: 'English (US)' },
  { value: 'es-ES', label: 'Español (ES)' },
];

const SETTINGS_TABS: { id: SettingsTab; label: string }[] = [
  { id: 'colors', label: 'Cores' },
  { id: 'font', label: 'Fonte' },
  { id: 'layout', label: 'Painel' },
  { id: 'general', label: 'Geral' },
];

const COLOR_PICKERS: { key: ColorSettingKey; label: string }[] = [
  { key: 'bgColor', label: 'Fundo principal' },
  { key: 'cardBgColor', label: 'Fundo das notas' },
  { key: 'tabBarBgColor', label: 'Barra de guias' },
  { key: 'inputBgColor', label: 'Busca e nova nota' },
  { key: 'borderColor', label: 'Bordas' },
  { key: 'accentColor', label: 'Cor de destaque' },
  { key: 'textColor', label: 'Texto principal' },
  { key: 'mutedTextColor', label: 'Horário e detalhes' },
];

interface RangeFieldProps {
  id: string;
  label: string;
  valueLabel: string;
  value: number;
  min: number;
  max: number;
  step: number;
  accentColor: string;
  onChange: (value: number) => void;
}

function RangeField({
  id,
  label,
  valueLabel,
  value,
  min,
  max,
  step,
  accentColor,
  onChange,
}: RangeFieldProps) {
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-2 text-[13px]">
        <label htmlFor={id} className="font-medium text-[var(--vn-text)]">
          {label}
        </label>
        <span className="shrink-0 text-[var(--vn-muted)] tabular-nums">
          {valueLabel}
        </span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        style={{ accentColor }}
        className="h-1.5 w-full cursor-pointer accent-[var(--vn-accent)]"
      />
    </div>
  );
}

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
  const panelRef = useRef<HTMLElement>(null);
  const touchStartRef = useRef<{
    x: number;
    y: number;
    time: number;
    lastOffsetX: number;
    locked: 'horizontal' | 'vertical' | null;
  } | null>(null);
  const [swipeOffsetX, setSwipeOffsetX] = useState(0);
  const [isSwiping, setIsSwiping] = useState(false);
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
      setSwipeOffsetX(0);
      setIsSwiping(false);
      touchStartRef.current = null;
      return;
    }

    const focusTimer = window.setTimeout(() => {
      closeButtonRef.current?.focus({ preventScroll: true });
    }, 60);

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

    const handlePointerDownOutside = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target) {
        return;
      }
      if (panelRef.current?.contains(target)) {
        return;
      }
      if (target.closest('[data-settings-toggle="true"]')) {
        return;
      }
      onClose();
    };

    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('pointerdown', handlePointerDownOutside);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('pointerdown', handlePointerDownOutside);
    };
  }, [confirmingDeleteAll, isOpen, onClose]);

  const handleTouchStart = (event: React.TouchEvent<HTMLElement>) => {
    if (!isOpen || window.innerWidth >= 768) {
      return;
    }
    const target = event.target as HTMLElement | null;
    if (
      target?.closest(
        'input[type="range"], input[type="color"], select, textarea',
      )
    ) {
      touchStartRef.current = null;
      return;
    }
    const touch = event.touches[0];
    if (!touch) {
      return;
    }
    touchStartRef.current = {
      x: touch.clientX,
      y: touch.clientY,
      time: Date.now(),
      lastOffsetX: 0,
      locked: null,
    };
  };

  const handleTouchMove = (event: React.TouchEvent<HTMLElement>) => {
    const start = touchStartRef.current;
    if (!start) {
      return;
    }
    const touch = event.touches[0];
    if (!touch) {
      return;
    }
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;

    if (start.locked === null) {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) {
        return;
      }
      if (dx > 12 && dx > Math.abs(dy) * 1.4) {
        start.locked = 'horizontal';
        setIsSwiping(true);
      } else {
        start.locked = 'vertical';
        return;
      }
    }

    if (start.locked === 'horizontal') {
      const clamped = Math.max(0, dx);
      start.lastOffsetX = clamped;
      setSwipeOffsetX(clamped);
    }
  };

  const handleTouchEnd = () => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start || start.locked !== 'horizontal') {
      setIsSwiping(false);
      setSwipeOffsetX(0);
      return;
    }

    const offset = start.lastOffsetX;
    const elapsed = Math.max(1, Date.now() - start.time);
    const velocity = offset / elapsed;
    const shouldClose = offset > 85 || (velocity > 0.45 && offset > 40);

    setIsSwiping(false);
    setSwipeOffsetX(0);

    if (shouldClose) {
      onClose();
    }
  };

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

  const handleColorChange = (key: ColorSettingKey, value: string) => {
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
      parts.push(addedNotes === 1 ? '1 nota' : `${addedNotes} notas`);
    }
    if (addedFolders > 0) {
      parts.push(addedFolders === 1 ? '1 guia' : `${addedFolders} guias`);
    }
    if (restoredSettings) {
      parts.push('configurações');
    }

    if (parts.length === 0) {
      setFeedback({
        tone: 'success',
        text: 'Nenhuma novidade para restaurar. Tudo já estava importado.',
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
      text: `Backup JSON baixado (${formatNoteCount(noteCount)} e configurações).`,
    });
  };

  const handleExportMarkdown = () => {
    exportNotesAsMarkdown(notes, folders, settings);
    setFeedback({
      tone: 'success',
      text: `Arquivo .md baixado (${formatNoteCount(noteCount)} e configurações).`,
    });
  };

  const handleCopyMarkdown = async () => {
    const md = buildMarkdownBackup(notes, folders, settings);
    try {
      await navigator.clipboard.writeText(md);
      setFeedback({
        tone: 'success',
        text: 'Backup .md copiado. Cole em outro navegador para importar tudo.',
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
      style={{ backgroundColor: 'var(--vn-tabbar-bg)' }}
      className="rounded-xl p-3.5 transition-colors duration-150"
    >
      <div
        style={{ color: appearance.mutedTextColor }}
        className="mb-2.5 flex items-center justify-between text-[13px]"
      >
        <span>Prévia ao vivo</span>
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
        className="mx-auto flex flex-col justify-between gap-1.5 px-3.5 transition-[width,padding,background-color,border-color,border-radius,box-shadow] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)]"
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
            style={{ color: appearance.accentColor }}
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

  const renderResetButton = (label: string) => (
    <div className="border-t border-[var(--vn-border-subtle)] pt-4">
      <button
        type="button"
        onClick={onResetAppearance}
        className="flex min-h-[40px] w-full cursor-pointer items-center justify-center rounded-xl bg-transparent px-4 text-[13px] font-medium text-[var(--vn-muted)] transition-[background-color,color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[var(--vn-card)] hover:text-[var(--vn-text)]"
      >
        {label}
      </button>
    </div>
  );

  return (
    <>
      {/* Faixa transparente apenas no celular para fechar ao tocar fora sem escurecer as notas */}
      {isOpen && (
        <div
          aria-hidden="true"
          onClick={onClose}
          className="fixed inset-0 z-40 bg-transparent md:hidden"
        />
      )}

      <aside
        ref={panelRef}
        role="complementary"
        aria-labelledby="settings-modal-title"
        aria-hidden={!isOpen}
        inert={!isOpen}
        data-print-ignore="true"
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
        style={
          isSwiping
            ? {
                transform: `translateX(${swipeOffsetX}px)`,
                transition: 'none',
              }
            : undefined
        }
        className={`fixed inset-y-0 right-0 z-50 h-full w-[min(92vw,420px)] overflow-hidden bg-[var(--vn-bg)] transition-[width,transform,opacity,visibility] duration-[240ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none md:static md:z-auto md:h-full md:shrink-0 md:shadow-none ${
          isOpen
            ? 'visible translate-x-0 opacity-100 border-l border-[var(--vn-border-subtle)] shadow-[-8px_0_32px_rgba(0,0,0,0.28)] md:w-[420px]'
            : 'invisible pointer-events-none translate-x-full opacity-0 border-l-0 shadow-none md:w-0 md:translate-x-0 md:opacity-0'
        }`}
      >
        <div className="flex h-full w-full flex-col overflow-hidden md:w-[420px]">
          {/* Cabeçalho fixo com indicador sutil de arraste no celular e abas sublinhadas */}
          <div className="shrink-0 px-5 pt-4 sm:px-6 md:pt-5">
            <div className="flex items-center justify-between gap-4">
              <h2
                id="settings-modal-title"
                className="text-[20px] font-bold leading-none tracking-[-0.03em] text-[var(--vn-text)]"
              >
                Configurações
              </h2>
            <button
              ref={closeButtonRef}
              type="button"
              onClick={onClose}
              aria-label="Fechar configurações"
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-[var(--vn-muted)] transition-[background-color,color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[var(--vn-card)] hover:text-[var(--vn-text)]"
            >
              <CloseIcon className="h-5 w-5" />
            </button>
          </div>

          <div
            role="tablist"
            aria-label="Seções de configurações"
            className="mt-4 flex items-center gap-1 border-b border-[var(--vn-border-subtle)]"
          >
            {SETTINGS_TABS.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setActiveTab(tab.id)}
                  className={`relative flex-1 cursor-pointer px-2 pb-2.5 pt-1 text-[13px] transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    isActive
                      ? 'font-semibold text-[var(--vn-text)]'
                      : 'font-medium text-[var(--vn-muted)] hover:text-[var(--vn-text)]'
                  }`}
                >
                  {tab.label}
                  {isActive && (
                    <span
                      aria-hidden="true"
                      style={{ backgroundColor: 'var(--vn-accent)' }}
                      className="vn-tab-accent-in absolute right-1 bottom-0 left-1 h-[2px] rounded-full"
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Corpo rolável separado dos cantos externos */}
        <div className="vn-scroll flex-1 overflow-y-auto px-5 py-5 sm:px-6">
          {activeTab === 'colors' && (
            <div className="space-y-6">
              {renderLivePreview()}

              {/* Temas prontos */}
              <section>
                <h3 className="mb-3 text-[13px] font-semibold text-[var(--vn-text)]">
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
                                backgroundColor: 'var(--vn-accent-soft)',
                                boxShadow: `inset 0 0 0 1.5px ${appearance.accentColor}`,
                                color: 'var(--vn-text)',
                              }
                            : undefined
                        }
                        className={`flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-[13px] font-medium transition-[background-color,color,box-shadow] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                          isActive
                            ? ''
                            : 'bg-[var(--vn-card)] text-[var(--vn-muted)] hover:bg-[var(--vn-surface-alt)] hover:text-[var(--vn-text)]'
                        }`}
                      >
                        <span className="flex shrink-0 -space-x-1.5">
                          <span
                            style={{
                              backgroundColor: preset.bgColor,
                              boxShadow: 'inset 0 0 0 1px rgba(128,128,128,0.35)',
                            }}
                            className="h-4 w-4 rounded-full"
                          />
                          <span
                            style={{
                              backgroundColor: preset.cardBgColor,
                              boxShadow: 'inset 0 0 0 1px rgba(128,128,128,0.35)',
                            }}
                            className="h-4 w-4 rounded-full"
                          />
                          <span
                            style={{
                              backgroundColor: preset.accentColor,
                              boxShadow: 'inset 0 0 0 1px rgba(0,0,0,0.2)',
                            }}
                            className="h-4 w-4 rounded-full"
                          />
                        </span>
                        <span className="truncate">{preset.label}</span>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Cores personalizadas sem caixas aninhadas e com amostras limpas */}
              <section className="border-t border-[var(--vn-border-subtle)] pt-5">
                <h3 className="mb-3 text-[13px] font-semibold text-[var(--vn-text)]">
                  Cores personalizadas
                </h3>
                <div className="grid grid-cols-1 gap-1 sm:grid-cols-2 sm:gap-x-3 sm:gap-y-1.5">
                  {COLOR_PICKERS.map((item) => (
                    <label
                      key={item.key}
                      className="flex cursor-pointer items-center justify-between gap-3 rounded-xl px-2.5 py-2 transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[var(--vn-card)]"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span
                          style={{
                            backgroundColor: appearance[item.key],
                            boxShadow:
                              'inset 0 0 0 1px rgba(128, 128, 128, 0.35)',
                          }}
                          className="relative h-7 w-7 shrink-0 overflow-hidden rounded-lg"
                        >
                          <input
                            type="color"
                            value={appearance[item.key]}
                            onChange={(event) =>
                              handleColorChange(item.key, event.target.value)
                            }
                            aria-label={item.label}
                            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                          />
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate text-[13px] font-medium text-[var(--vn-text)]">
                            {item.label}
                          </span>
                          <span className="block text-[13px] text-[var(--vn-muted)] opacity-75 tabular-nums">
                            {appearance[item.key]}
                          </span>
                        </span>
                      </div>
                    </label>
                  ))}
                </div>
              </section>

              {/* Visual e dimensões dos retângulos */}
              <section className="space-y-4 border-t border-[var(--vn-border-subtle)] pt-5">
                <h3 className="text-[13px] font-semibold text-[var(--vn-text)]">
                  Visual dos cartões
                </h3>

                <RangeField
                  id="voznota-cardwidth-range"
                  label="Largura"
                  valueLabel={`${appearance.cardWidthPercent}%`}
                  value={appearance.cardWidthPercent}
                  min={45}
                  max={100}
                  step={5}
                  accentColor={appearance.accentColor}
                  onChange={(value) =>
                    onChangeAppearance({ cardWidthPercent: value })
                  }
                />

                <RangeField
                  id="voznota-cardheight-range"
                  label="Altura mínima"
                  valueLabel={
                    appearance.cardMinHeight === 0
                      ? 'Automática'
                      : `${appearance.cardMinHeight} px`
                  }
                  value={appearance.cardMinHeight}
                  min={0}
                  max={280}
                  step={10}
                  accentColor={appearance.accentColor}
                  onChange={(value) =>
                    onChangeAppearance({ cardMinHeight: value })
                  }
                />

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <RangeField
                    id="voznota-cardpad-range"
                    label="Respiro interno"
                    valueLabel={`${appearance.cardPaddingY} px`}
                    value={appearance.cardPaddingY}
                    min={6}
                    max={36}
                    step={2}
                    accentColor={appearance.accentColor}
                    onChange={(value) =>
                      onChangeAppearance({ cardPaddingY: value })
                    }
                  />

                  <RangeField
                    id="voznota-cardgap-range"
                    label="Espaço entre notas"
                    valueLabel={`${appearance.cardGap} px`}
                    value={appearance.cardGap}
                    min={4}
                    max={28}
                    step={2}
                    accentColor={appearance.accentColor}
                    onChange={(value) => onChangeAppearance({ cardGap: value })}
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <RangeField
                    id="voznota-cardradius-range"
                    label="Cantos arredondados"
                    valueLabel={`${appearance.cardRadius} px`}
                    value={appearance.cardRadius}
                    min={0}
                    max={24}
                    step={2}
                    accentColor={appearance.accentColor}
                    onChange={(value) =>
                      onChangeAppearance({ cardRadius: value })
                    }
                  />

                  <RangeField
                    id="voznota-cardborder-range"
                    label="Espessura da borda"
                    valueLabel={
                      appearance.cardBorderWidth === 0
                        ? 'Sem borda'
                        : `${appearance.cardBorderWidth} px`
                    }
                    value={appearance.cardBorderWidth}
                    min={0}
                    max={3}
                    step={1}
                    accentColor={appearance.accentColor}
                    onChange={(value) =>
                      onChangeAppearance({ cardBorderWidth: value })
                    }
                  />
                </div>

                <div>
                  <label
                    htmlFor="voznota-shadow-select"
                    className="mb-1.5 block text-[13px] font-medium text-[var(--vn-text)]"
                  >
                    Sombra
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
                      className="w-full cursor-pointer appearance-none rounded-xl border border-transparent bg-[var(--vn-card)] px-3.5 py-2.5 pr-9 text-[13px] text-[var(--vn-text)] transition-[border-color,background-color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-[var(--vn-border)] focus:border-[var(--vn-accent)] focus:outline-none"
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
                    <ChevronDownIcon className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-[var(--vn-muted)]" />
                  </div>
                </div>
              </section>

              {renderResetButton('Restaurar cores e visual padrão')}
            </div>
          )}

          {activeTab === 'font' && (
            <div className="space-y-6">
              {renderLivePreview()}

              <section className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="voznota-font-select"
                    className="mb-1.5 block text-[13px] font-medium text-[var(--vn-text)]"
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
                      className="w-full cursor-pointer appearance-none rounded-xl border border-transparent bg-[var(--vn-card)] px-3.5 py-2.5 pr-9 text-[13px] text-[var(--vn-text)] transition-[border-color,background-color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-[var(--vn-border)] focus:border-[var(--vn-accent)] focus:outline-none"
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
                    <ChevronDownIcon className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-[var(--vn-muted)]" />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="voznota-weight-select"
                    className="mb-1.5 block text-[13px] font-medium text-[var(--vn-text)]"
                  >
                    Peso da fonte
                  </label>
                  <div className="relative">
                    <select
                      id="voznota-weight-select"
                      value={appearance.fontWeight}
                      onChange={(event) =>
                        onChangeAppearance({
                          fontWeight: Number(
                            event.target.value,
                          ) as FontWeightValue,
                        })
                      }
                      className="w-full cursor-pointer appearance-none rounded-xl border border-transparent bg-[var(--vn-card)] px-3.5 py-2.5 pr-9 text-[13px] text-[var(--vn-text)] transition-[border-color,background-color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-[var(--vn-border)] focus:border-[var(--vn-accent)] focus:outline-none"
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
                    <ChevronDownIcon className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-[var(--vn-muted)]" />
                  </div>
                </div>
              </section>

              <section className="space-y-4 border-t border-[var(--vn-border-subtle)] pt-5">
                <RangeField
                  id="voznota-fontsize-range"
                  label="Tamanho do texto"
                  valueLabel={`${appearance.fontSize} px`}
                  value={appearance.fontSize}
                  min={12}
                  max={24}
                  step={1}
                  accentColor={appearance.accentColor}
                  onChange={(value) => onChangeAppearance({ fontSize: value })}
                />

                <RangeField
                  id="voznota-lineheight-range"
                  label="Altura da linha"
                  valueLabel={`${appearance.lineHeight.toFixed(2).replace('.', ',')}×`}
                  value={appearance.lineHeight}
                  min={1.2}
                  max={2.2}
                  step={0.05}
                  accentColor={appearance.accentColor}
                  onChange={(value) =>
                    onChangeAppearance({ lineHeight: value })
                  }
                />
              </section>

              <section className="space-y-4 border-t border-[var(--vn-border-subtle)] pt-5">
                <h3 className="text-[13px] font-semibold text-[var(--vn-text)]">
                  Horário da nota
                </h3>

                <div>
                  <label
                    htmlFor="voznota-tspos-select"
                    className="mb-1.5 block text-[13px] font-medium text-[var(--vn-text)]"
                  >
                    Posição do horário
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
                      className="w-full cursor-pointer appearance-none rounded-xl border border-transparent bg-[var(--vn-card)] px-3.5 py-2.5 pr-9 text-[13px] text-[var(--vn-text)] transition-[border-color,background-color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-[var(--vn-border)] focus:border-[var(--vn-accent)] focus:outline-none"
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
                    <ChevronDownIcon className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-[var(--vn-muted)]" />
                  </div>
                </div>

                {appearance.timestampPosition !== 'hidden' && (
                  <RangeField
                    id="voznota-tssize-range"
                    label="Tamanho do horário"
                    valueLabel={`${appearance.timestampSize} px`}
                    value={appearance.timestampSize}
                    min={10}
                    max={18}
                    step={1}
                    accentColor={appearance.accentColor}
                    onChange={(value) =>
                      onChangeAppearance({ timestampSize: value })
                    }
                  />
                )}
              </section>

              {renderResetButton('Restaurar aparência padrão')}
            </div>
          )}

          {activeTab === 'layout' && (
            <div className="space-y-6">
              {/* Prévia do painel sem moldura dupla */}
              <div
                style={{
                  backgroundColor: appearance.bgColor,
                  fontFamily: getFontFamilyStack(appearance.fontFamily),
                }}
                className="overflow-hidden rounded-xl transition-colors duration-150"
              >
                <div
                  style={{
                    backgroundColor: appearance.tabBarBgColor,
                    borderColor: appearance.borderColor,
                  }}
                  className="flex items-end gap-1 border-b px-3 pt-2"
                >
                  <div
                    style={{
                      backgroundColor: appearance.cardBgColor,
                      color: appearance.textColor,
                    }}
                    className="relative -mb-px truncate rounded-t-lg px-3 py-1.5 text-[13px] font-semibold"
                  >
                    <span
                      aria-hidden="true"
                      style={{ backgroundColor: appearance.accentColor }}
                      className="absolute top-0 right-2 left-2 h-[2px] rounded-full"
                    />
                    {appearance.principalTabName}
                  </div>
                  <div
                    style={{ color: appearance.mutedTextColor }}
                    className="truncate px-3 py-1.5 text-[13px]"
                  >
                    Guia 2
                  </div>
                </div>

                <div
                  style={{ backgroundColor: appearance.cardBgColor }}
                  className="flex items-center justify-between gap-3 px-3 py-2"
                >
                  <span
                    style={{ color: appearance.textColor }}
                    className="text-[14px] font-bold tracking-[-0.03em]"
                  >
                    VozNota
                  </span>
                  <div
                    style={{
                      height: `${Math.min(appearance.searchHeight, 36)}px`,
                      borderRadius: `${Math.max(8, appearance.searchRadius)}px`,
                      fontSize: `${Math.min(Math.max(13, appearance.searchFontSize), 15)}px`,
                      backgroundColor: appearance.bgColor,
                      color: appearance.mutedTextColor,
                    }}
                    className="flex w-36 items-center px-3"
                  >
                    Buscar notas...
                  </div>
                </div>

                <div className="p-3">
                  <div
                    style={{
                      minHeight: `${Math.min(appearance.composerMinHeight, 62)}px`,
                      borderRadius: `${appearance.composerRadius}px`,
                      fontSize: `${Math.min(Math.max(13, appearance.composerFontSize), 15)}px`,
                      backgroundColor: appearance.cardBgColor,
                      color: appearance.mutedTextColor,
                    }}
                    className="flex flex-col justify-between p-3"
                  >
                    <span>Escreva uma nota rápida...</span>
                    <div className="mt-2 flex items-center justify-between">
                      <span
                        style={{ color: appearance.accentColor }}
                        className="text-[13px] font-medium"
                      >
                        Gravar · Foto
                      </span>
                      <span
                        style={{
                          backgroundColor: appearance.accentColor,
                          color: appearance.bgColor,
                        }}
                        className="rounded-md px-2 py-0.5 text-[13px] font-semibold"
                      >
                        Salvar
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              <section className="space-y-3 border-t border-[var(--vn-border-subtle)] pt-5">
                <h3 className="text-[13px] font-semibold text-[var(--vn-text)]">
                  Barra superior e guias
                </h3>
                <div>
                  <label
                    htmlFor="voznota-principalname-input"
                    className="mb-1.5 block text-[13px] font-medium text-[var(--vn-text)]"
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
                    className="w-full rounded-xl border border-transparent bg-[var(--vn-card)] px-3.5 py-2.5 text-[13px] text-[var(--vn-text)] transition-[border-color,background-color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-[var(--vn-border)] focus:border-[var(--vn-accent)] focus:outline-none"
                  />
                </div>
              </section>

              <section className="space-y-4 border-t border-[var(--vn-border-subtle)] pt-5">
                <h3 className="text-[13px] font-semibold text-[var(--vn-text)]">
                  Busca
                </h3>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <RangeField
                    id="voznota-searchheight-range"
                    label="Altura"
                    valueLabel={`${Math.min(44, Math.max(34, appearance.searchHeight))} px`}
                    value={Math.min(44, Math.max(34, appearance.searchHeight))}
                    min={34}
                    max={44}
                    step={2}
                    accentColor={appearance.accentColor}
                    onChange={(value) =>
                      onChangeAppearance({ searchHeight: value })
                    }
                  />

                  <RangeField
                    id="voznota-searchradius-range"
                    label="Cantos"
                    valueLabel={`${appearance.searchRadius} px`}
                    value={Math.min(20, Math.max(4, appearance.searchRadius))}
                    min={4}
                    max={20}
                    step={2}
                    accentColor={appearance.accentColor}
                    onChange={(value) =>
                      onChangeAppearance({ searchRadius: value })
                    }
                  />
                </div>

                <RangeField
                  id="voznota-searchfont-range"
                  label="Tamanho do texto"
                  valueLabel={`${appearance.searchFontSize} px`}
                  value={Math.min(18, appearance.searchFontSize)}
                  min={12}
                  max={18}
                  step={1}
                  accentColor={appearance.accentColor}
                  onChange={(value) =>
                    onChangeAppearance({ searchFontSize: value })
                  }
                />
              </section>

              <section className="space-y-4 border-t border-[var(--vn-border-subtle)] pt-5">
                <h3 className="text-[13px] font-semibold text-[var(--vn-text)]">
                  Caixa de nova nota
                </h3>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <RangeField
                    id="voznota-composerheight-range"
                    label="Altura mínima"
                    valueLabel={`${appearance.composerMinHeight} px`}
                    value={appearance.composerMinHeight}
                    min={36}
                    max={96}
                    step={4}
                    accentColor={appearance.accentColor}
                    onChange={(value) =>
                      onChangeAppearance({ composerMinHeight: value })
                    }
                  />

                  <RangeField
                    id="voznota-composerradius-range"
                    label="Cantos"
                    valueLabel={`${appearance.composerRadius} px`}
                    value={Math.min(24, Math.max(6, appearance.composerRadius))}
                    min={6}
                    max={24}
                    step={2}
                    accentColor={appearance.accentColor}
                    onChange={(value) =>
                      onChangeAppearance({ composerRadius: value })
                    }
                  />
                </div>

                <RangeField
                  id="voznota-composerfont-range"
                  label="Tamanho do texto"
                  valueLabel={`${appearance.composerFontSize} px`}
                  value={appearance.composerFontSize}
                  min={12}
                  max={22}
                  step={1}
                  accentColor={appearance.accentColor}
                  onChange={(value) =>
                    onChangeAppearance({ composerFontSize: value })
                  }
                />
              </section>

              {renderResetButton('Restaurar aparência padrão')}
            </div>
          )}

          {activeTab === 'general' && (
            <div className="space-y-6">
              {/* Idioma */}
              <section>
                <label
                  htmlFor="voznota-language-select"
                  className="mb-1.5 block text-[13px] font-medium text-[var(--vn-text)]"
                >
                  Idioma da transcrição
                </label>
                <div className="relative">
                  <select
                    id="voznota-language-select"
                    value={settings.language}
                    onChange={(event) =>
                      onChangeLanguage(event.target.value as SpeechLanguage)
                    }
                    className="w-full cursor-pointer appearance-none rounded-xl border border-transparent bg-[var(--vn-card)] px-3.5 py-2.5 pr-10 text-[13px] text-[var(--vn-text)] transition-[border-color,background-color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-[var(--vn-border)] focus:border-[var(--vn-accent)] focus:outline-none"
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
              </section>

              {/* Sons de feedback */}
              <div className="flex items-center justify-between gap-4 border-t border-[var(--vn-border-subtle)] pt-5">
                <span
                  id="sound-feedback-label"
                  className="text-[13px] font-medium text-[var(--vn-text)]"
                >
                  Sons de retorno
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.soundFeedback}
                  aria-labelledby="sound-feedback-label"
                  onClick={onToggleSoundFeedback}
                  style={
                    settings.soundFeedback
                      ? { backgroundColor: 'var(--vn-accent)' }
                      : undefined
                  }
                  className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    settings.soundFeedback ? '' : 'bg-[var(--vn-card)]'
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                      settings.soundFeedback ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              {/* Velocidade da leitura */}
              <section>
                <RangeField
                  id="voznota-speechrate-range"
                  label="Velocidade da leitura em voz alta"
                  valueLabel={`${settings.speechRate.toFixed(2).replace(/\.?0+$/, '')}×`}
                  value={settings.speechRate}
                  min={0.75}
                  max={1.75}
                  step={0.05}
                  accentColor={appearance.accentColor}
                  onChange={onChangeSpeechRate}
                />
                <div className="mt-1.5 flex justify-between text-[13px] text-[var(--vn-muted)] opacity-75">
                  <span>Devagar</span>
                  <span>Normal (1×)</span>
                  <span>Rápido</span>
                </div>
              </section>

              {/* Backup e exportação */}
              <section className="space-y-3 border-t border-[var(--vn-border-subtle)] pt-5">
                <h3 className="text-[13px] font-semibold text-[var(--vn-text)]">
                  Backup e exportação
                </h3>

                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={handleExportMarkdown}
                    style={{
                      backgroundColor: 'var(--vn-accent)',
                      color: 'var(--vn-accent-ink)',
                    }}
                    className="flex min-h-[42px] w-full cursor-pointer items-center justify-center rounded-xl px-4 text-[13px] font-semibold transition-opacity duration-150 hover:opacity-90"
                  >
                    Exportar backup (.md)
                  </button>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopyMarkdown()}
                      className="flex min-h-[40px] cursor-pointer items-center justify-center rounded-xl bg-[var(--vn-card)] px-3 text-[13px] font-medium text-[var(--vn-text)] transition-colors duration-150 hover:bg-[var(--vn-surface-alt)]"
                    >
                      Copiar (.md)
                    </button>
                    <button
                      type="button"
                      onClick={handleExportJson}
                      className="flex min-h-[40px] cursor-pointer items-center justify-center rounded-xl bg-[var(--vn-card)] px-3 text-[13px] font-medium text-[var(--vn-text)] transition-colors duration-150 hover:bg-[var(--vn-surface-alt)]"
                    >
                      Exportar (.json)
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={handleTriggerImport}
                      className="flex min-h-[40px] cursor-pointer items-center justify-center rounded-xl bg-transparent px-3 text-[13px] font-medium text-[var(--vn-muted)] transition-[background-color,color] duration-150 hover:bg-[var(--vn-card)] hover:text-[var(--vn-text)]"
                    >
                      Importar arquivo
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setFeedback(null);
                        setPasteImportOpen((open) => !open);
                      }}
                      style={
                        pasteImportOpen
                          ? {
                              backgroundColor: 'var(--vn-accent-soft)',
                              color: 'var(--vn-accent)',
                            }
                          : undefined
                      }
                      className={`flex min-h-[40px] cursor-pointer items-center justify-center rounded-xl px-3 text-[13px] font-medium transition-[background-color,color] duration-150 ${
                        pasteImportOpen
                          ? ''
                          : 'bg-transparent text-[var(--vn-muted)] hover:bg-[var(--vn-card)] hover:text-[var(--vn-text)]'
                      }`}
                    >
                      Colar .md
                    </button>
                  </div>

                  {pasteImportOpen && (
                    <div className="vn-animate-fade-up space-y-2.5 rounded-xl bg-[var(--vn-tabbar-bg)] p-3">
                      <textarea
                        rows={5}
                        value={pasteImportText}
                        onChange={(event) =>
                          setPasteImportText(event.target.value)
                        }
                        placeholder="Cole aqui o conteúdo do backup .md (ou .json)..."
                        aria-label="Colar conteúdo Markdown para importar"
                        className="vn-scroll w-full resize-y rounded-lg border border-transparent bg-[var(--vn-card)] p-3 text-[13px] leading-relaxed text-[var(--vn-text)] placeholder:text-[var(--vn-muted)] placeholder:opacity-70 focus:border-[var(--vn-accent)] focus:outline-none"
                      />
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setPasteImportText('');
                            setPasteImportOpen(false);
                          }}
                          className="min-h-[36px] cursor-pointer rounded-lg px-3 text-[13px] font-medium text-[var(--vn-muted)] transition-colors duration-150 hover:bg-[var(--vn-card)] hover:text-[var(--vn-text)]"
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
                          className="min-h-[36px] cursor-pointer rounded-lg px-3.5 text-[13px] font-semibold transition-opacity duration-150 hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          Importar tudo
                        </button>
                      </div>
                    </div>
                  )}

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
                            backgroundColor: 'var(--vn-accent-soft)',
                            color: 'var(--vn-accent)',
                          }
                        : undefined
                    }
                    className={`rounded-xl px-3.5 py-2.5 text-[13px] font-medium ${
                      feedback.tone === 'error'
                        ? 'bg-[#E05252]/15 text-[#E05252]'
                        : ''
                    }`}
                  >
                    {feedback.text}
                  </p>
                )}
              </section>

              {/* Armazenamento e exclusão total */}
              <section className="space-y-3 border-t border-[var(--vn-border-subtle)] pt-5">
                <p className="text-[13px] text-[var(--vn-muted)] tabular-nums">
                  Armazenamento: {formatNoteCount(noteCount)} ({storageSizeLabel})
                </p>

                {!confirmingDeleteAll ? (
                  <button
                    type="button"
                    disabled={noteCount === 0}
                    onClick={() => {
                      setFeedback(null);
                      setConfirmingDeleteAll(true);
                    }}
                    className="flex min-h-[42px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#E05252]/10 px-4 text-[13px] font-medium text-[#E05252] transition-[background-color,opacity] duration-150 hover:bg-[#E05252]/20 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <TrashIcon className="h-4 w-4" />
                    Apagar todas as notas
                  </button>
                ) : (
                  <div className="vn-animate-fade-up rounded-xl bg-[#E05252]/12 p-4">
                    <p className="text-[13px] leading-relaxed text-[var(--vn-text)]">
                      Tem certeza? Isso apagará{' '}
                      <strong className="font-semibold">
                        {formatNoteCount(noteCount)}
                      </strong>{' '}
                      permanentemente deste navegador.
                    </p>
                    <div className="mt-3 flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmingDeleteAll(false)}
                        className="min-h-[36px] cursor-pointer rounded-lg px-3 text-[13px] font-medium text-[var(--vn-text)] transition-colors duration-150 hover:bg-[var(--vn-card)]"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        onClick={handleConfirmDeleteAll}
                        className="min-h-[36px] cursor-pointer rounded-lg bg-[#E05252] px-3.5 text-[13px] font-semibold text-white transition-colors duration-150 hover:bg-[#CC4444]"
                      >
                        Confirmar exclusão
                      </button>
                    </div>
                  </div>
                )}
              </section>
            </div>
          )}
        </div>
        </div>
      </aside>
    </>
  );
}
