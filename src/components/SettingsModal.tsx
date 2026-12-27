import { useEffect, useRef, useState } from 'react';
import {
  AppearanceSettings,
  CardShadowStyle,
  FontFamilyId,
  FontWeightValue,
  KokoroPtVoice,
  Note,
  NoteFolder,
  SpeechLanguage,
  TimestampPosition,
  TtsEngine,
  VozNotaSettings,
} from '../types/note';
import {
  CARD_SHADOW_OPTIONS,
  FONT_OPTIONS,
  FONT_WEIGHT_OPTIONS,
  TIMESTAMP_POSITION_OPTIONS,
} from '../utils/appearance';
import {
  buildMarkdownBackup,
  exportNotesAsJson,
  exportNotesAsMarkdown,
  parseImportedBackup,
} from '../utils/exportBackup';
import { getKokoroVoiceForLanguage } from '../utils/kokoroTts';
import { getPiperVoiceForLanguage } from '../utils/piperTts';
import { formatNoteCount } from '../utils/storage';
import {
  ChevronDownIcon,
  CloseIcon,
  CopyIcon,
  DownloadIcon,
  KokoroVoiceIcon,
  LoaderIcon,
  NeuralVoiceIcon,
  StopSquareIcon,
  TrashIcon,
  VolumeIcon,
} from './Icons';
import { ColorPickerButton } from './ColorPickerPopover';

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
  onChangeTtsEngine: (engine: TtsEngine) => void;
  onChangeKokoroVoice: (voice: KokoroPtVoice) => void;
  isTestingVoice: boolean;
  isPreparingVoiceTest: boolean;
  onToggleVoiceTest: (previewText: string) => void;
  onStopVoiceTest: () => void;
  isPiperCacheSupported: boolean;
  isCurrentPiperVoiceStored: boolean;
  piperDownloadPercent: number | null;
  onPreloadPiperVoice: () => void;
  onClearPiperVoice: () => void;
  isKokoroCacheSupported: boolean;
  isKokoroModelStored: boolean;
  kokoroDownloadPercent: number | null;
  onPreloadKokoroModel: () => void;
  onClearKokoroModel: () => void;
  onToggleWakeWord: () => void;
  onChangeWakeWordPhrase: (phrase: string) => void;
  onChangeAppearance: (patch: Partial<AppearanceSettings>) => void;
  onResetAppearance: () => void;
  onImportNotes: (
    notes: Note[],
    folders?: NoteFolder[],
    settings?: VozNotaSettings,
  ) => { addedNotes: number; addedFolders: number; restoredSettings: boolean };
  onDeleteAllNotes: () => void;
}

type SettingsTab = 'appearance' | 'voice' | 'data';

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
  { id: 'appearance', label: 'Aparência' },
  { id: 'voice', label: 'Voz' },
  { id: 'data', label: 'Dados' },
];

const ACCENT_SWATCHES = [
  { color: '#19B57A', label: 'Esmeralda' },
  { color: '#3B82F6', label: 'Azul' },
  { color: '#A855F7', label: 'Roxo' },
  { color: '#F59E0B', label: 'Âmbar' },
  { color: '#EC4899', label: 'Rosa' },
  { color: '#EF4444', label: 'Coral' },
];

const COLOR_PICKERS: { key: ColorSettingKey; label: string }[] = [
  { key: 'bgColor', label: 'Fundo principal' },
  { key: 'cardBgColor', label: 'Fundo das notas' },
  { key: 'tabBarBgColor', label: 'Barra de guias' },
  { key: 'inputBgColor', label: 'Barra de digitação' },
  { key: 'borderColor', label: 'Bordas' },
  { key: 'accentColor', label: 'Cor de destaque' },
  { key: 'textColor', label: 'Texto principal' },
  { key: 'mutedTextColor', label: 'Horário e detalhes' },
];

const DENSITY_OPTIONS: {
  id: string;
  label: string;
  cardPaddingY: number;
  cardGap: number;
  lineHeight: number;
}[] = [
  { id: 'compact', label: 'Compacto', cardPaddingY: 8, cardGap: 6, lineHeight: 1.35 },
  { id: 'normal', label: 'Padrão', cardPaddingY: 14, cardGap: 10, lineHeight: 1.5 },
  { id: 'cozy', label: 'Espaçoso', cardPaddingY: 20, cardGap: 16, lineHeight: 1.7 },
];

const SHAPE_OPTIONS: {
  id: string;
  label: string;
  cardRadius: number;
}[] = [
  { id: 'sharp', label: 'Reto', cardRadius: 4 },
  { id: 'soft', label: 'Suave', cardRadius: 12 },
  { id: 'round', label: 'Redondo', cardRadius: 20 },
];

const WIDTH_OPTIONS: { id: string; label: string; value: number }[] = [
  { id: 'narrow', label: 'Estreita', value: 65 },
  { id: 'medium', label: 'Média', value: 85 },
  { id: 'full', label: 'Completa', value: 100 },
];

const SPEED_PRESETS: { value: number; label: string }[] = [
  { value: 0.85, label: '0,85×' },
  { value: 1, label: '1×' },
  { value: 1.25, label: '1,25×' },
  { value: 1.5, label: '1,5×' },
];

const SPEECH_PREVIEW_TEXT: Record<SpeechLanguage, string> = {
  'pt-BR': 'Olá! Esta é uma prévia da leitura em voz alta das suas notas.',
  'en-US': 'Hello! This is a quick preview of reading your notes aloud.',
  'es-ES': 'Hola. Esta es una vista previa de la lectura en voz alta de tus notas.',
};

const VOICE_COMMANDS: Record<
  SpeechLanguage,
  { spoken: string; result: string }[]
> = {
  'pt-BR': [
    { spoken: 'novo item', result: '☐' },
    { spoken: 'vírgula', result: ',' },
    { spoken: 'ponto / ponto final', result: '.' },
    { spoken: 'interrogação', result: '?' },
    { spoken: 'exclamação', result: '!' },
    { spoken: 'dois pontos', result: ':' },
    { spoken: 'ponto e vírgula', result: ';' },
    { spoken: 'nova linha', result: '↵' },
    { spoken: 'novo parágrafo', result: '¶' },
  ],
  'en-US': [
    { spoken: 'new item', result: '☐' },
    { spoken: 'comma', result: ',' },
    { spoken: 'period', result: '.' },
    { spoken: 'question mark', result: '?' },
    { spoken: 'exclamation mark', result: '!' },
    { spoken: 'colon', result: ':' },
    { spoken: 'semicolon', result: ';' },
    { spoken: 'new line', result: '↵' },
    { spoken: 'new paragraph', result: '¶' },
  ],
  'es-ES': [
    { spoken: 'nuevo elemento', result: '☐' },
    { spoken: 'coma', result: ',' },
    { spoken: 'punto final', result: '.' },
    { spoken: 'interrogación', result: '?' },
    { spoken: 'exclamación', result: '!' },
    { spoken: 'dos puntos', result: ':' },
    { spoken: 'punto y coma', result: ';' },
    { spoken: 'nueva línea', result: '↵' },
    { spoken: 'nuevo párrafo', result: '¶' },
  ],
};

const VOICE_END_COMMANDS: Record<
  SpeechLanguage,
  { spoken: string; action: string }[]
> = {
  'pt-BR': [
    { spoken: 'salvar nota', action: 'Salva e para' },
    { spoken: 'próxima nota', action: 'Salva e continua' },
    { spoken: 'apagar nota', action: 'Apaga a nota atual' },
  ],
  'en-US': [
    { spoken: 'save note', action: 'Saves & stops' },
    { spoken: 'next note', action: 'Saves & continues' },
    { spoken: 'delete note', action: 'Deletes current note' },
  ],
  'es-ES': [
    { spoken: 'guardar nota', action: 'Guarda y para' },
    { spoken: 'siguiente nota', action: 'Guarda y sigue' },
    { spoken: 'borrar nota', action: 'Borra la nota actual' },
  ],
};

interface RangeFieldProps {
  id: string;
  label: string;
  valueLabel: string;
  value: number;
  min: number;
  max: number;
  step: number;
  stepButtons?: boolean;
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
  stepButtons = false,
  onChange,
}: RangeFieldProps) {
  const safeSpan = Math.max(0.0001, max - min);
  const pct = Math.min(100, Math.max(0, ((value - min) / safeSpan) * 100));

  const clampStep = (next: number) => {
    const rounded = Math.round(next / step) * step;
    const clamped = Math.min(max, Math.max(min, rounded));
    onChange(Number(clamped.toFixed(4)));
  };

  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between gap-2 text-[13px]">
        <label htmlFor={id} className="font-medium text-[var(--vn-text)]">
          {label}
        </label>
        <span className="shrink-0 font-medium text-[var(--vn-muted)] tabular-nums">
          {valueLabel}
        </span>
      </div>
      <div className="flex items-center gap-2.5">
        {stepButtons && (
          <button
            type="button"
            disabled={value <= min}
            onClick={() => clampStep(value - step)}
            aria-label={`Diminuir ${label.toLowerCase()}`}
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-[var(--vn-card)] text-[16px] leading-none font-medium text-[var(--vn-text)] transition-[background-color,opacity,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[var(--vn-surface-alt)] active:scale-95 disabled:cursor-not-allowed disabled:opacity-35"
          >
            −
          </button>
        )}
        <input
          id={id}
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(event) => onChange(Number(event.target.value))}
          style={
            {
              '--vn-range-pct': `${pct}%`,
            } as React.CSSProperties
          }
          className="vn-range flex-1"
        />
        {stepButtons && (
          <button
            type="button"
            disabled={value >= max}
            onClick={() => clampStep(value + step)}
            aria-label={`Aumentar ${label.toLowerCase()}`}
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-[var(--vn-card)] text-[16px] leading-none font-medium text-[var(--vn-text)] transition-[background-color,opacity,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[var(--vn-surface-alt)] active:scale-95 disabled:cursor-not-allowed disabled:opacity-35"
          >
            +
          </button>
        )}
      </div>
    </div>
  );
}

interface SegmentedRowProps {
  label: string;
  options: { id: string; label: string; active: boolean; onSelect: () => void }[];
}

function SegmentedRow({ label, options }: SegmentedRowProps) {
  return (
    <div>
      <span className="mb-2 block text-[13px] font-medium text-[var(--vn-text)]">
        {label}
      </span>
      <div
        role="group"
        aria-label={label}
        className="grid grid-cols-3 gap-1 rounded-xl bg-[var(--vn-tabbar-bg)] p-1"
      >
        {options.map((option) => (
          <button
            key={option.id}
            type="button"
            aria-pressed={option.active}
            onClick={option.onSelect}
            style={
              option.active
                ? {
                    backgroundColor: 'var(--vn-card)',
                    color: 'var(--vn-text)',
                  }
                : undefined
            }
            className={`min-h-[34px] cursor-pointer rounded-lg px-2 text-[13px] transition-[background-color,color,box-shadow] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              option.active
                ? 'font-semibold shadow-[0_1px_2px_rgba(0,0,0,0.22)]'
                : 'font-medium text-[var(--vn-muted)] hover:text-[var(--vn-text)]'
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>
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
  onChangeTtsEngine,
  onChangeKokoroVoice,
  isTestingVoice,
  isPreparingVoiceTest,
  onToggleVoiceTest,
  onStopVoiceTest,
  isPiperCacheSupported,
  isCurrentPiperVoiceStored,
  piperDownloadPercent,
  onPreloadPiperVoice,
  onClearPiperVoice,
  isKokoroCacheSupported,
  isKokoroModelStored,
  kokoroDownloadPercent,
  onPreloadKokoroModel,
  onClearKokoroModel,
  onToggleWakeWord,
  onChangeWakeWordPhrase,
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
  const [activeTab, setActiveTab] = useState<SettingsTab>('appearance');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [confirmingDeleteAll, setConfirmingDeleteAll] = useState(false);
  const [pasteImportOpen, setPasteImportOpen] = useState(false);
  const [pasteImportText, setPasteImportText] = useState('');
  const [wakePhraseDraft, setWakePhraseDraft] = useState(
    settings.wakeWordPhrase,
  );
  const [resetNotice, setResetNotice] = useState(false);
  const resetTimerRef = useRef<number | null>(null);
  const [feedback, setFeedback] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);

  const onStopVoiceTestRef = useRef(onStopVoiceTest);
  useEffect(() => {
    onStopVoiceTestRef.current = onStopVoiceTest;
  }, [onStopVoiceTest]);

  useEffect(() => {
    return () => {
      if (resetTimerRef.current !== null) {
        window.clearTimeout(resetTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    setWakePhraseDraft(settings.wakeWordPhrase);
  }, [settings.wakeWordPhrase]);

  useEffect(() => {
    if (!isOpen) {
      setConfirmingDeleteAll(false);
      setPasteImportOpen(false);
      setPasteImportText('');
      setFeedback(null);
      setResetNotice(false);
      onStopVoiceTestRef.current();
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
      if (target.closest('[data-color-popover="true"]')) {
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
  const folderCount = folders.length + 1;
  const { appearance } = settings;

  const handleColorChange = (key: ColorSettingKey, value: string) => {
    onChangeAppearance({
      themeId: 'custom',
      [key]: value.toUpperCase(),
    });
  };

  const handleResetVisual = () => {
    onResetAppearance();
    setResetNotice(true);
    if (resetTimerRef.current !== null) {
      window.clearTimeout(resetTimerRef.current);
    }
    resetTimerRef.current = window.setTimeout(() => {
      setResetNotice(false);
      resetTimerRef.current = null;
    }, 2600);
  };

  const handleToggleVoiceTest = () => {
    onToggleVoiceTest(SPEECH_PREVIEW_TEXT[settings.language]);
  };

  const handleSwitchTab = (tab: SettingsTab) => {
    if (tab !== activeTab) {
      onStopVoiceTest();
      setActiveTab(tab);
    }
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

  // Detecta opção ativa dos controles rápidos de aparência
  const activeDensityId =
    appearance.cardPaddingY <= 10
      ? 'compact'
      : appearance.cardPaddingY >= 18
        ? 'cozy'
        : 'normal';

  const activeShapeId =
    appearance.cardRadius <= 6
      ? 'sharp'
      : appearance.cardRadius >= 18
        ? 'round'
        : 'soft';

  const activeWidthId =
    appearance.cardWidthPercent <= 70
      ? 'narrow'
      : appearance.cardWidthPercent >= 95
        ? 'full'
        : 'medium';

  const activeTimestampGroup =
    appearance.timestampPosition === 'hidden'
      ? 'hidden'
      : appearance.timestampPosition === 'top-left' ||
          appearance.timestampPosition === 'top-right'
        ? 'top'
        : 'bottom';

  const commands = VOICE_COMMANDS[settings.language];
  const currentPiperVoice = getPiperVoiceForLanguage(settings.language);
  const currentKokoroVoice = getKokoroVoiceForLanguage(
    settings.language,
    settings.kokoroVoice,
  );
  const canSynthesize =
    settings.ttsEngine === 'piper' || settings.ttsEngine === 'kokoro'
      ? typeof window !== 'undefined' &&
        typeof WebAssembly !== 'undefined' &&
        typeof Audio !== 'undefined'
      : typeof window !== 'undefined' && 'speechSynthesis' in window;

  return (
    <>
      {/* Faixa transparente no celular para fechar tocando fora sem escurecer as notas */}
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
        <div className="relative flex h-full w-full flex-col overflow-hidden md:w-[420px]">
          {/* Indicação discreta de arrastar para a direita no celular */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-1.5 z-10 h-10 w-1 -translate-y-1/2 rounded-full bg-[var(--vn-border)] opacity-55 md:hidden"
          />

          {/* Cabeçalho fixo + 3 abas diretas */}
          <div className="shrink-0 px-5 pt-4 sm:px-6 md:pt-5">
            <div className="flex items-center justify-between gap-4">
              <h2
                id="settings-modal-title"
                className="text-[20px] font-bold leading-none tracking-[-0.03em] text-[var(--vn-text)]"
              >
                Ajustes
              </h2>
              <button
                ref={closeButtonRef}
                type="button"
                onClick={onClose}
                aria-label="Fechar ajustes"
                className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-[var(--vn-muted)] transition-[background-color,color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[var(--vn-card)] hover:text-[var(--vn-text)]"
              >
                <CloseIcon className="h-5 w-5" />
              </button>
            </div>

            <div
              role="tablist"
              aria-label="Seções de ajustes"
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
                    onClick={() => handleSwitchTab(tab.id)}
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

          {/* Conteúdo rolável sem prévia duplicada */}
          <div className="vn-scroll flex-1 overflow-y-auto px-5 py-5 sm:px-6">
            {activeTab === 'appearance' && (
              <div key="appearance" className="vn-animate-fade-up space-y-6">
                {/* Destaque rápido em 1 toque */}
                <section>
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 flex-col">
                      <span className="text-[13px] font-medium text-[var(--vn-text)]">
                        Cor de destaque
                      </span>
                      <span className="mt-0.5 text-[12px] text-[var(--vn-muted)] tabular-nums">
                        {appearance.accentColor.toUpperCase()}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      {ACCENT_SWATCHES.map((swatch) => {
                        const selected =
                          appearance.accentColor.toUpperCase() === swatch.color;
                        return (
                          <button
                            key={swatch.color}
                            type="button"
                            onClick={() =>
                              handleColorChange('accentColor', swatch.color)
                            }
                            aria-label={`Destaque ${swatch.label}`}
                            aria-pressed={selected}
                            title={swatch.label}
                            style={{
                              backgroundColor: swatch.color,
                              boxShadow: selected
                                ? `0 0 0 2px var(--vn-bg), 0 0 0 3.5px ${swatch.color}`
                                : 'inset 0 0 0 1px rgba(0,0,0,0.2)',
                            }}
                            className="h-6 w-6 cursor-pointer rounded-full transition-transform duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:scale-110"
                          />
                        );
                      })}
                      <ColorPickerButton
                        variant="rainbow"
                        value={appearance.accentColor}
                        appearance={appearance}
                        ariaLabel="Cor de destaque personalizada"
                        title="Escolher outra cor"
                        onChange={(hex) =>
                          handleColorChange('accentColor', hex)
                        }
                      />
                    </div>
                  </div>
                </section>

                {/* Texto */}
                <section className="space-y-4 border-t border-[var(--vn-border-subtle)] pt-5">
                  <div>
                    <label
                      htmlFor="voznota-font-select"
                      className="mb-1.5 block text-[13px] font-medium text-[var(--vn-text)]"
                    >
                      Fonte das notas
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

                  <RangeField
                    id="voznota-fontsize-range"
                    label="Tamanho do texto"
                    valueLabel={`${appearance.fontSize} px`}
                    value={appearance.fontSize}
                    min={12}
                    max={24}
                    step={1}
                    stepButtons
                    onChange={(value) => onChangeAppearance({ fontSize: value })}
                  />
                </section>

                {/* Estilo rápido das notas */}
                <section className="space-y-4 border-t border-[var(--vn-border-subtle)] pt-5">
                  <SegmentedRow
                    label="Espaçamento"
                    options={DENSITY_OPTIONS.map((option) => ({
                      id: option.id,
                      label: option.label,
                      active: activeDensityId === option.id,
                      onSelect: () =>
                        onChangeAppearance({
                          cardPaddingY: option.cardPaddingY,
                          cardGap: option.cardGap,
                          lineHeight: option.lineHeight,
                        }),
                    }))}
                  />

                  <SegmentedRow
                    label="Cantos das notas"
                    options={SHAPE_OPTIONS.map((option) => ({
                      id: option.id,
                      label: option.label,
                      active: activeShapeId === option.id,
                      onSelect: () =>
                        onChangeAppearance({
                          cardRadius: option.cardRadius,
                        }),
                    }))}
                  />

                  <SegmentedRow
                    label="Largura da leitura"
                    options={WIDTH_OPTIONS.map((option) => ({
                      id: option.id,
                      label: option.label,
                      active: activeWidthId === option.id,
                      onSelect: () =>
                        onChangeAppearance({ cardWidthPercent: option.value }),
                    }))}
                  />

                  <SegmentedRow
                    label="Horário na nota"
                    options={[
                      {
                        id: 'top',
                        label: 'Topo',
                        active: activeTimestampGroup === 'top',
                        onSelect: () =>
                          onChangeAppearance({
                            timestampPosition:
                              appearance.timestampPosition === 'top-left'
                                ? 'top-left'
                                : 'top-right',
                          }),
                      },
                      {
                        id: 'bottom',
                        label: 'Base',
                        active: activeTimestampGroup === 'bottom',
                        onSelect: () =>
                          onChangeAppearance({
                            timestampPosition: 'bottom-right',
                          }),
                      },
                      {
                        id: 'hidden',
                        label: 'Oculto',
                        active: activeTimestampGroup === 'hidden',
                        onSelect: () =>
                          onChangeAppearance({ timestampPosition: 'hidden' }),
                      },
                    ]}
                  />
                </section>

                {/* Aparência das guias no topo */}
                <section className="space-y-4 border-t border-[var(--vn-border-subtle)] pt-5">
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="text-[13px] font-semibold text-[var(--vn-text)]">
                      Guias do topo
                    </h3>
                    <div className="flex items-center gap-2 rounded-lg px-2 py-1 text-[12px] text-[var(--vn-muted)]">
                      <span>Fundo</span>
                      <ColorPickerButton
                        variant="swatch"
                        sizeClass="h-5 w-5 rounded-md"
                        value={appearance.tabBarBgColor}
                        appearance={appearance}
                        ariaLabel="Cor de fundo da barra de guias"
                        title="Cor de fundo da barra de guias"
                        onChange={(hex) =>
                          handleColorChange('tabBarBgColor', hex)
                        }
                      />
                    </div>
                  </div>

                  <RangeField
                    id="voznota-tabheight-range"
                    label="Altura das guias"
                    valueLabel={`${appearance.tabHeight} px`}
                    value={appearance.tabHeight}
                    min={26}
                    max={56}
                    step={1}
                    onChange={(value) =>
                      onChangeAppearance({ tabHeight: value })
                    }
                  />

                  <RangeField
                    id="voznota-tabwidth-range"
                    label="Largura das guias"
                    valueLabel={`${appearance.tabMaxWidth} px`}
                    value={appearance.tabMaxWidth}
                    min={80}
                    max={260}
                    step={4}
                    onChange={(value) =>
                      onChangeAppearance({ tabMaxWidth: value })
                    }
                  />

                  <RangeField
                    id="voznota-tabfont-range"
                    label="Tamanho do texto"
                    valueLabel={`${appearance.tabFontSize} px`}
                    value={appearance.tabFontSize}
                    min={10}
                    max={18}
                    step={1}
                    onChange={(value) =>
                      onChangeAppearance({ tabFontSize: value })
                    }
                  />

                  <RangeField
                    id="voznota-tabradius-range"
                    label="Arredondamento"
                    valueLabel={`${appearance.tabRadius} px`}
                    value={appearance.tabRadius}
                    min={0}
                    max={20}
                    step={1}
                    onChange={(value) =>
                      onChangeAppearance({ tabRadius: value })
                    }
                  />

                  <RangeField
                    id="voznota-tabpadding-range"
                    label="Espaço lateral interno"
                    valueLabel={`${appearance.tabPaddingX} px`}
                    value={appearance.tabPaddingX}
                    min={8}
                    max={32}
                    step={1}
                    onChange={(value) =>
                      onChangeAppearance({ tabPaddingX: value })
                    }
                  />

                  <RangeField
                    id="voznota-tabgap-range"
                    label="Espaço entre guias"
                    valueLabel={
                      appearance.tabGap === 0
                        ? 'Unidas'
                        : `${appearance.tabGap} px`
                    }
                    value={appearance.tabGap}
                    min={0}
                    max={16}
                    step={1}
                    onChange={(value) => onChangeAppearance({ tabGap: value })}
                  />
                </section>

                {/* Aparência da barra inferior de criação de notas */}
                <section className="space-y-4 border-t border-[var(--vn-border-subtle)] pt-5">
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="text-[13px] font-semibold text-[var(--vn-text)]">
                      Barra inferior
                    </h3>
                    <div className="flex items-center gap-2 rounded-lg px-2 py-1 text-[12px] text-[var(--vn-muted)]">
                      <span>Cor da caixa</span>
                      <ColorPickerButton
                        variant="swatch"
                        sizeClass="h-5 w-5 rounded-md"
                        value={appearance.inputBgColor}
                        appearance={appearance}
                        ariaLabel="Cor da caixa de digitação"
                        title="Cor da caixa de digitação"
                        onChange={(hex) =>
                          handleColorChange('inputBgColor', hex)
                        }
                      />
                    </div>
                  </div>

                  <RangeField
                    id="voznota-composerheight-range"
                    label="Altura da caixa"
                    valueLabel={`${appearance.composerMinHeight} px`}
                    value={appearance.composerMinHeight}
                    min={36}
                    max={96}
                    step={2}
                    onChange={(value) =>
                      onChangeAppearance({ composerMinHeight: value })
                    }
                  />

                  <RangeField
                    id="voznota-composerwidth-range"
                    label="Largura da barra"
                    valueLabel={`${appearance.composerWidthPercent}%`}
                    value={appearance.composerWidthPercent}
                    min={50}
                    max={100}
                    step={5}
                    onChange={(value) =>
                      onChangeAppearance({ composerWidthPercent: value })
                    }
                  />

                  <RangeField
                    id="voznota-composerradius-range"
                    label="Arredondamento"
                    valueLabel={`${appearance.composerRadius} px`}
                    value={appearance.composerRadius}
                    min={4}
                    max={32}
                    step={1}
                    onChange={(value) =>
                      onChangeAppearance({ composerRadius: value })
                    }
                  />

                  <RangeField
                    id="voznota-composerfont-range"
                    label="Tamanho do texto"
                    valueLabel={`${appearance.composerFontSize} px`}
                    value={appearance.composerFontSize}
                    min={12}
                    max={22}
                    step={1}
                    onChange={(value) =>
                      onChangeAppearance({ composerFontSize: value })
                    }
                  />

                  <RangeField
                    id="voznota-micbutton-range"
                    label="Botão de voz e enviar"
                    valueLabel={`${appearance.micButtonSize} px`}
                    value={appearance.micButtonSize}
                    min={36}
                    max={68}
                    step={2}
                    onChange={(value) =>
                      onChangeAppearance({ micButtonSize: value })
                    }
                  />

                  <RangeField
                    id="voznota-bottompad-range"
                    label="Margem vertical"
                    valueLabel={`${appearance.bottomBarPaddingY} px`}
                    value={appearance.bottomBarPaddingY}
                    min={4}
                    max={24}
                    step={1}
                    onChange={(value) =>
                      onChangeAppearance({ bottomBarPaddingY: value })
                    }
                  />
                </section>

                {/* Ajustes avançados recolhíveis */}
                <section className="border-t border-[var(--vn-border-subtle)] pt-4">
                  <button
                    type="button"
                    aria-expanded={showAdvanced}
                    onClick={() => setShowAdvanced((prev) => !prev)}
                    className="flex w-full cursor-pointer items-center justify-between py-1 text-[13px] font-medium text-[var(--vn-muted)] transition-colors duration-150 hover:text-[var(--vn-text)]"
                  >
                    <span>Ajustes avançados</span>
                    <ChevronDownIcon
                      className={`h-4 w-4 transition-transform duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                        showAdvanced ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {showAdvanced && (
                    <div className="vn-animate-fade-up mt-4 space-y-5">
                      <div>
                        <h4 className="mb-2.5 text-[13px] font-semibold text-[var(--vn-text)]">
                          Cores individuais
                        </h4>
                        <div className="grid grid-cols-2 gap-1">
                          {COLOR_PICKERS.map((item) => (
                            <div
                              key={item.key}
                              className="flex items-center gap-2.5 rounded-xl px-2 py-1.5 transition-colors duration-150 hover:bg-[var(--vn-card)]"
                            >
                              <ColorPickerButton
                                variant="swatch"
                                value={appearance[item.key]}
                                appearance={appearance}
                                ariaLabel={item.label}
                                title={item.label}
                                onChange={(hex) =>
                                  handleColorChange(item.key, hex)
                                }
                              />
                              <span className="min-w-0 truncate text-[13px] text-[var(--vn-text)]">
                                {item.label}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-3">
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
                              className="w-full cursor-pointer appearance-none rounded-xl border border-transparent bg-[var(--vn-card)] px-3 py-2 pr-8 text-[13px] text-[var(--vn-text)] focus:border-[var(--vn-accent)] focus:outline-none"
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
                                  cardShadow: event.target
                                    .value as CardShadowStyle,
                                })
                              }
                              className="w-full cursor-pointer appearance-none rounded-xl border border-transparent bg-[var(--vn-card)] px-3 py-2 pr-8 text-[13px] text-[var(--vn-text)] focus:border-[var(--vn-accent)] focus:outline-none"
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

                      <RangeField
                        id="voznota-lineheight-range"
                        label="Altura da linha"
                        valueLabel={`${appearance.lineHeight.toFixed(2).replace('.', ',')}×`}
                        value={appearance.lineHeight}
                        min={1.2}
                        max={2.2}
                        step={0.05}
                        onChange={(value) =>
                          onChangeAppearance({ lineHeight: value })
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
                        onChange={(value) =>
                          onChangeAppearance({ cardBorderWidth: value })
                        }
                      />

                      <RangeField
                        id="voznota-cardheight-range"
                        label="Altura mínima do cartão"
                        valueLabel={
                          appearance.cardMinHeight === 0
                            ? 'Automática'
                            : `${appearance.cardMinHeight} px`
                        }
                        value={appearance.cardMinHeight}
                        min={0}
                        max={280}
                        step={10}
                        onChange={(value) =>
                          onChangeAppearance({ cardMinHeight: value })
                        }
                      />

                      <div>
                        <label
                          htmlFor="voznota-tspos-select"
                          className="mb-1.5 block text-[13px] font-medium text-[var(--vn-text)]"
                        >
                          Alinhamento do horário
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
                            className="w-full cursor-pointer appearance-none rounded-xl border border-transparent bg-[var(--vn-card)] px-3 py-2 pr-8 text-[13px] text-[var(--vn-text)] focus:border-[var(--vn-accent)] focus:outline-none"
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
                        <RangeField
                          id="voznota-tssize-range"
                          label="Tamanho do horário"
                          valueLabel={`${appearance.timestampSize} px`}
                          value={appearance.timestampSize}
                          min={10}
                          max={18}
                          step={1}
                          onChange={(value) =>
                            onChangeAppearance({ timestampSize: value })
                          }
                        />
                      )}
                    </div>
                  )}
                </section>

                <div className="space-y-2 border-t border-[var(--vn-border-subtle)] pt-4">
                  <button
                    type="button"
                    onClick={handleResetVisual}
                    className="flex min-h-[40px] w-full cursor-pointer items-center justify-center rounded-xl bg-transparent px-4 text-[13px] font-medium text-[var(--vn-muted)] transition-[background-color,color] duration-150 hover:bg-[var(--vn-card)] hover:text-[var(--vn-text)]"
                  >
                    Restaurar visual padrão
                  </button>
                  {resetNotice && (
                    <p
                      role="status"
                      aria-live="polite"
                      style={{ color: 'var(--vn-accent)' }}
                      className="vn-animate-fade-up text-center text-[13px] font-medium"
                    >
                      Visual padrão restaurado.
                    </p>
                  )}
                </div>
              </div>
            )}

            {activeTab === 'voice' && (
              <div key="voice" className="vn-animate-fade-up space-y-6">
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
                      onChange={(event) => {
                        onStopVoiceTest();
                        onChangeLanguage(event.target.value as SpeechLanguage);
                      }}
                      className="w-full cursor-pointer appearance-none rounded-xl border border-transparent bg-[var(--vn-card)] px-3.5 py-2.5 pr-10 text-[13px] text-[var(--vn-text)] transition-[border-color,background-color] duration-150 hover:border-[var(--vn-border)] focus:border-[var(--vn-accent)] focus:outline-none"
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

                <div className="flex items-center justify-between gap-4 border-t border-[var(--vn-border-subtle)] pt-5">
                  <div>
                    <span
                      id="sound-feedback-label"
                      className="block text-[13px] font-medium text-[var(--vn-text)]"
                    >
                      Sons ao gravar
                    </span>
                    <span className="mt-0.5 block text-[13px] text-[var(--vn-muted)]">
                      Aviso sonoro ao iniciar e salvar
                    </span>
                  </div>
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

                <section className="space-y-3 border-t border-[var(--vn-border-subtle)] pt-5">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <span
                        id="wake-word-label"
                        className="block text-[13px] font-medium text-[var(--vn-text)]"
                      >
                        Iniciar por palavra-chave
                      </span>
                      <span className="mt-0.5 block text-[13px] text-[var(--vn-muted)]">
                        Começa a gravar ao dizer a frase com o app aberto
                      </span>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={settings.wakeWordEnabled}
                      aria-labelledby="wake-word-label"
                      onClick={onToggleWakeWord}
                      style={
                        settings.wakeWordEnabled
                          ? { backgroundColor: 'var(--vn-accent)' }
                          : undefined
                      }
                      className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                        settings.wakeWordEnabled ? '' : 'bg-[var(--vn-card)]'
                      }`}
                    >
                      <span
                        className={`inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                          settings.wakeWordEnabled
                            ? 'translate-x-6'
                            : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>

                  {settings.wakeWordEnabled && (
                    <div className="vn-animate-fade-up pt-1">
                      <label
                        htmlFor="voznota-wakeword-input"
                        className="mb-1.5 block text-[13px] font-medium text-[var(--vn-text)]"
                      >
                        Palavra-chave para gravar
                      </label>
                      <input
                        id="voznota-wakeword-input"
                        type="text"
                        maxLength={40}
                        value={wakePhraseDraft}
                        onChange={(event) => {
                          const next = event.target.value;
                          setWakePhraseDraft(next);
                          if (next.trim()) {
                            onChangeWakeWordPhrase(next);
                          }
                        }}
                        onBlur={() => {
                          const trimmed = wakePhraseDraft
                            .trim()
                            .replace(/\s+/g, ' ');
                          const finalPhrase = trimmed || 'nova nota';
                          setWakePhraseDraft(finalPhrase);
                          onChangeWakeWordPhrase(finalPhrase);
                        }}
                        placeholder="nova nota"
                        className="w-full rounded-xl border border-transparent bg-[var(--vn-card)] px-3.5 py-2.5 text-[13px] text-[var(--vn-text)] transition-[border-color,background-color] duration-150 hover:border-[var(--vn-border)] focus:border-[var(--vn-accent)] focus:outline-none"
                      />
                      <p className="mt-1.5 text-[12px] text-[var(--vn-muted)]">
                        Ex.: diga “{settings.wakeWordPhrase}” para começar e “salvar nota” ao terminar.
                      </p>
                    </div>
                  )}
                </section>

                <section className="space-y-3 border-t border-[var(--vn-border-subtle)] pt-5">
                  <div>
                    <span className="mb-2 block text-[13px] font-medium text-[var(--vn-text)]">
                      Modo de leitura em voz alta
                    </span>
                    <div
                      role="group"
                      aria-label="Modo de leitura em voz alta"
                      className="grid grid-cols-3 gap-1 rounded-xl bg-[var(--vn-tabbar-bg)] p-1"
                    >
                      <button
                        type="button"
                        aria-pressed={settings.ttsEngine === 'piper'}
                        onClick={() => {
                          if (settings.ttsEngine !== 'piper') {
                            onStopVoiceTest();
                            onChangeTtsEngine('piper');
                          }
                        }}
                        style={
                          settings.ttsEngine === 'piper'
                            ? {
                                backgroundColor: 'var(--vn-card)',
                                color: 'var(--vn-text)',
                              }
                            : undefined
                        }
                        className={`flex min-h-[36px] cursor-pointer items-center justify-center gap-1.5 rounded-lg px-2 text-[13px] transition-[background-color,color,box-shadow] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                          settings.ttsEngine === 'piper'
                            ? 'font-semibold shadow-[0_1px_2px_rgba(0,0,0,0.22)]'
                            : 'font-medium text-[var(--vn-muted)] hover:text-[var(--vn-text)]'
                        }`}
                      >
                        <NeuralVoiceIcon className="h-3.5 w-3.5 shrink-0" />
                        Piper
                      </button>
                      <button
                        type="button"
                        aria-pressed={settings.ttsEngine === 'kokoro'}
                        onClick={() => {
                          if (settings.ttsEngine !== 'kokoro') {
                            onStopVoiceTest();
                            onChangeTtsEngine('kokoro');
                          }
                        }}
                        style={
                          settings.ttsEngine === 'kokoro'
                            ? {
                                backgroundColor: 'var(--vn-card)',
                                color: 'var(--vn-text)',
                              }
                            : undefined
                        }
                        className={`flex min-h-[36px] cursor-pointer items-center justify-center gap-1.5 rounded-lg px-2 text-[13px] transition-[background-color,color,box-shadow] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                          settings.ttsEngine === 'kokoro'
                            ? 'font-semibold shadow-[0_1px_2px_rgba(0,0,0,0.22)]'
                            : 'font-medium text-[var(--vn-muted)] hover:text-[var(--vn-text)]'
                        }`}
                      >
                        <KokoroVoiceIcon className="h-3.5 w-3.5 shrink-0" />
                        Kokoro
                      </button>
                      <button
                        type="button"
                        aria-pressed={settings.ttsEngine === 'browser'}
                        onClick={() => {
                          if (settings.ttsEngine !== 'browser') {
                            onStopVoiceTest();
                            onChangeTtsEngine('browser');
                          }
                        }}
                        style={
                          settings.ttsEngine === 'browser'
                            ? {
                                backgroundColor: 'var(--vn-card)',
                                color: 'var(--vn-text)',
                              }
                            : undefined
                        }
                        className={`flex min-h-[36px] cursor-pointer items-center justify-center gap-1.5 rounded-lg px-2 text-[13px] transition-[background-color,color,box-shadow] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                          settings.ttsEngine === 'browser'
                            ? 'font-semibold shadow-[0_1px_2px_rgba(0,0,0,0.22)]'
                            : 'font-medium text-[var(--vn-muted)] hover:text-[var(--vn-text)]'
                        }`}
                      >
                        <VolumeIcon className="h-3.5 w-3.5 shrink-0" />
                        Navegador
                      </button>
                    </div>
                  </div>

                  {settings.ttsEngine === 'piper' && (
                    <div className="vn-animate-fade-up rounded-xl bg-[var(--vn-card)] p-3.5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <span className="block text-[13px] font-medium text-[var(--vn-text)]">
                            {currentPiperVoice.label}
                          </span>
                          <span className="mt-0.5 block text-[12px] text-[var(--vn-muted)]">
                            {piperDownloadPercent !== null
                              ? `Baixando modelo offline... ${piperDownloadPercent}%`
                              : isCurrentPiperVoiceStored
                                ? 'Modelo salvo no aparelho · funciona sem internet'
                                : `Baixa no 1º uso (${currentPiperVoice.approxSizeLabel}) e fica salvo offline`}
                          </span>
                        </div>
                        {isPiperCacheSupported && piperDownloadPercent === null && (
                          isCurrentPiperVoiceStored ? (
                            <button
                              type="button"
                              onClick={onClearPiperVoice}
                              className="shrink-0 cursor-pointer rounded-lg px-2.5 py-1.5 text-[12px] font-medium text-[var(--vn-muted)] transition-colors duration-150 hover:bg-[#3A1E20] hover:text-[#F48A8A]"
                            >
                              Remover
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={onPreloadPiperVoice}
                              style={{
                                backgroundColor: 'var(--vn-accent-soft)',
                                color: 'var(--vn-accent)',
                              }}
                              className="shrink-0 cursor-pointer rounded-lg px-2.5 py-1.5 text-[12px] font-semibold transition-opacity duration-150 hover:opacity-85"
                            >
                              Baixar voz
                            </button>
                          )
                        )}
                      </div>
                      {piperDownloadPercent !== null && (
                        <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--vn-tabbar-bg)]">
                          <div
                            style={{
                              width: `${piperDownloadPercent}%`,
                              backgroundColor: 'var(--vn-accent)',
                            }}
                            className="h-full rounded-full transition-[width] duration-150"
                          />
                        </div>
                      )}
                    </div>
                  )}

                  {settings.ttsEngine === 'kokoro' && (
                    <div className="vn-animate-fade-up space-y-3 rounded-xl bg-[var(--vn-card)] p-3.5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <span className="block text-[13px] font-medium text-[var(--vn-text)]">
                            {currentKokoroVoice.label}
                          </span>
                          <span className="mt-0.5 block text-[12px] text-[var(--vn-muted)]">
                            {kokoroDownloadPercent !== null
                              ? `Baixando Kokoro TTS... ${kokoroDownloadPercent}%`
                              : isKokoroModelStored
                                ? `Modelo salvo (${currentKokoroVoice.approxSizeLabel}) · melhor em PC ou celular forte`
                                : `Voz expressiva (${currentKokoroVoice.approxSizeLabel} no 1º uso) · melhor em PC ou celular forte`}
                          </span>
                        </div>
                        {isKokoroCacheSupported && kokoroDownloadPercent === null && (
                          isKokoroModelStored ? (
                            <button
                              type="button"
                              onClick={onClearKokoroModel}
                              className="shrink-0 cursor-pointer rounded-lg px-2.5 py-1.5 text-[12px] font-medium text-[var(--vn-muted)] transition-colors duration-150 hover:bg-[#3A1E20] hover:text-[#F48A8A]"
                            >
                              Remover
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={onPreloadKokoroModel}
                              style={{
                                backgroundColor: 'var(--vn-accent-soft)',
                                color: 'var(--vn-accent)',
                              }}
                              className="shrink-0 cursor-pointer rounded-lg px-2.5 py-1.5 text-[12px] font-semibold transition-opacity duration-150 hover:opacity-85"
                            >
                              Baixar voz
                            </button>
                          )
                        )}
                      </div>

                      {settings.language === 'pt-BR' && (
                        <div>
                          <span className="mb-1.5 block text-[12px] font-medium text-[var(--vn-muted)]">
                            Voz em português
                          </span>
                          <div
                            role="group"
                            aria-label="Voz do Kokoro em português"
                            className="grid grid-cols-2 gap-1 rounded-xl bg-[var(--vn-tabbar-bg)] p-1"
                          >
                            <button
                              type="button"
                              aria-pressed={settings.kokoroVoice === 'pf_dora'}
                              onClick={() => {
                                if (settings.kokoroVoice !== 'pf_dora') {
                                  onStopVoiceTest();
                                  onChangeKokoroVoice('pf_dora');
                                }
                              }}
                              style={
                                settings.kokoroVoice === 'pf_dora'
                                  ? {
                                      backgroundColor: 'var(--vn-card)',
                                      color: 'var(--vn-text)',
                                    }
                                  : undefined
                              }
                              className={`min-h-[32px] cursor-pointer rounded-lg px-2 text-[12px] transition-[background-color,color,box-shadow] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                                settings.kokoroVoice === 'pf_dora'
                                  ? 'font-semibold shadow-[0_1px_2px_rgba(0,0,0,0.22)]'
                                  : 'font-medium text-[var(--vn-muted)] hover:text-[var(--vn-text)]'
                              }`}
                            >
                              Dora (pf_dora)
                            </button>
                            <button
                              type="button"
                              aria-pressed={settings.kokoroVoice === 'pm_alex'}
                              onClick={() => {
                                if (settings.kokoroVoice !== 'pm_alex') {
                                  onStopVoiceTest();
                                  onChangeKokoroVoice('pm_alex');
                                }
                              }}
                              style={
                                settings.kokoroVoice === 'pm_alex'
                                  ? {
                                      backgroundColor: 'var(--vn-card)',
                                      color: 'var(--vn-text)',
                                    }
                                  : undefined
                              }
                              className={`min-h-[32px] cursor-pointer rounded-lg px-2 text-[12px] transition-[background-color,color,box-shadow] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                                settings.kokoroVoice === 'pm_alex'
                                  ? 'font-semibold shadow-[0_1px_2px_rgba(0,0,0,0.22)]'
                                  : 'font-medium text-[var(--vn-muted)] hover:text-[var(--vn-text)]'
                              }`}
                            >
                              Alex (pm_alex)
                            </button>
                          </div>
                        </div>
                      )}

                      {kokoroDownloadPercent !== null && (
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--vn-tabbar-bg)]">
                          <div
                            style={{
                              width: `${kokoroDownloadPercent}%`,
                              backgroundColor: 'var(--vn-accent)',
                            }}
                            className="h-full rounded-full transition-[width] duration-150"
                          />
                        </div>
                      )}
                    </div>
                  )}
                </section>

                <section className="space-y-3 border-t border-[var(--vn-border-subtle)] pt-5">
                  <RangeField
                    id="voznota-speechrate-range"
                    label="Velocidade da leitura em voz alta"
                    valueLabel={`${settings.speechRate.toFixed(2).replace(/\.?0+$/, '').replace('.', ',')}×`}
                    value={settings.speechRate}
                    min={0.75}
                    max={1.75}
                    step={0.05}
                    onChange={(value) => {
                      if (isTestingVoice) {
                        onStopVoiceTest();
                      }
                      onChangeSpeechRate(value);
                    }}
                  />
                  <div
                    role="group"
                    aria-label="Atalhos de velocidade"
                    className="grid grid-cols-4 gap-1 rounded-xl bg-[var(--vn-tabbar-bg)] p-1"
                  >
                    {SPEED_PRESETS.map((preset) => {
                      const active =
                        Math.abs(settings.speechRate - preset.value) < 0.01;
                      return (
                        <button
                          key={preset.value}
                          type="button"
                          aria-pressed={active}
                          onClick={() => {
                            if (isTestingVoice) {
                              onStopVoiceTest();
                            }
                            onChangeSpeechRate(preset.value);
                          }}
                          style={
                            active
                              ? {
                                  backgroundColor: 'var(--vn-card)',
                                  color: 'var(--vn-text)',
                                }
                              : undefined
                          }
                          className={`min-h-[34px] cursor-pointer rounded-lg px-1.5 text-[13px] tabular-nums transition-[background-color,color,box-shadow] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                            active
                              ? 'font-semibold shadow-[0_1px_2px_rgba(0,0,0,0.22)]'
                              : 'font-medium text-[var(--vn-muted)] hover:text-[var(--vn-text)]'
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>

                  {canSynthesize && (
                    <button
                      type="button"
                      onClick={handleToggleVoiceTest}
                      style={
                        isTestingVoice
                          ? {
                              backgroundColor: 'var(--vn-accent-soft)',
                              color: 'var(--vn-accent)',
                            }
                          : undefined
                      }
                      className={`flex min-h-[40px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl px-4 text-[13px] font-medium transition-[background-color,color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                        isTestingVoice
                          ? ''
                          : 'bg-[var(--vn-card)] text-[var(--vn-text)] hover:bg-[var(--vn-surface-alt)]'
                      }`}
                    >
                      {isPreparingVoiceTest ? (
                        <>
                          <LoaderIcon className="h-3.5 w-3.5 animate-spin" />
                          Gerando voz... (toque para cancelar)
                        </>
                      ) : isTestingVoice ? (
                        <>
                          <StopSquareIcon className="h-3.5 w-3.5" />
                          Parar teste
                        </>
                      ) : (
                        <>
                          <VolumeIcon className="h-4 w-4" />
                          Ouvir teste
                        </>
                      )}
                    </button>
                  )}
                </section>

                <section className="border-t border-[var(--vn-border-subtle)] pt-5">
                  <h3 className="text-[13px] font-semibold text-[var(--vn-text)]">
                    Comandos de pontuação por voz
                  </h3>
                  <p className="mt-1 text-[13px] text-[var(--vn-muted)]">
                    Maiúsculas no início e após pontos são automáticas. Diga durante o ditado:
                  </p>
                  <div className="mt-3 divide-y divide-[var(--vn-border-subtle)]">
                    {commands.map((cmd) => (
                      <div
                        key={cmd.spoken}
                        className="flex items-center justify-between py-2 text-[13px]"
                      >
                        <span className="text-[var(--vn-text)]">
                          “{cmd.spoken}”
                        </span>
                        <span className="font-semibold text-[var(--vn-accent)] tabular-nums">
                          {cmd.result}
                        </span>
                      </div>
                    ))}
                  </div>
                </section>

                <section className="border-t border-[var(--vn-border-subtle)] pt-5">
                  <h3 className="text-[13px] font-semibold text-[var(--vn-text)]">
                    Comandos para finalizar sem tocar
                  </h3>
                  <p className="mt-1 text-[13px] text-[var(--vn-muted)]">
                    Diga no fim da frase para salvar ou apagar automaticamente (o comando é removido do texto):
                  </p>
                  <div className="mt-3 divide-y divide-[var(--vn-border-subtle)]">
                    {VOICE_END_COMMANDS[settings.language].map((cmd) => (
                      <div
                        key={cmd.spoken}
                        className="flex items-center justify-between py-2 text-[13px]"
                      >
                        <span className="text-[var(--vn-text)]">
                          “{cmd.spoken}”
                        </span>
                        <span className="font-medium text-[var(--vn-accent)]">
                          {cmd.action}
                        </span>
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            )}

            {activeTab === 'data' && (
              <div key="data" className="vn-animate-fade-up space-y-6">
                {/* Resumo limpo e tipográfico */}
                <section
                  aria-label="Resumo do armazenamento local"
                  className="grid grid-cols-3 divide-x divide-[var(--vn-border-subtle)] border-b border-[var(--vn-border-subtle)] pb-5 text-center"
                >
                  <div className="px-2">
                    <span className="block text-[20px] font-bold leading-tight text-[var(--vn-text)] tabular-nums">
                      {noteCount}
                    </span>
                    <span className="mt-0.5 block text-[13px] text-[var(--vn-muted)]">
                      {noteCount === 1 ? 'nota' : 'notas'}
                    </span>
                  </div>
                  <div className="px-2">
                    <span className="block text-[20px] font-bold leading-tight text-[var(--vn-text)] tabular-nums">
                      {folderCount}
                    </span>
                    <span className="mt-0.5 block text-[13px] text-[var(--vn-muted)]">
                      {folderCount === 1 ? 'guia' : 'guias'}
                    </span>
                  </div>
                  <div className="px-2">
                    <span className="block text-[20px] font-bold leading-tight text-[var(--vn-text)] tabular-nums">
                      {storageSizeLabel}
                    </span>
                    <span className="mt-0.5 block text-[13px] text-[var(--vn-muted)]">
                      no navegador
                    </span>
                  </div>
                </section>

                <section>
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
                    className="w-full rounded-xl border border-transparent bg-[var(--vn-card)] px-3.5 py-2.5 text-[13px] text-[var(--vn-text)] transition-[border-color,background-color] duration-150 hover:border-[var(--vn-border)] focus:border-[var(--vn-accent)] focus:outline-none"
                  />
                  <p className="mt-1.5 text-[13px] text-[var(--vn-muted)]">
                    Dica: clique duas vezes em qualquer guia no topo para renomear.
                  </p>
                </section>

                <section className="space-y-3 border-t border-[var(--vn-border-subtle)] pt-5">
                  <h3 className="text-[13px] font-semibold text-[var(--vn-text)]">
                    Backup e restauração
                  </h3>

                  <div className="flex flex-col gap-2">
                    <button
                      type="button"
                      onClick={handleExportMarkdown}
                      style={{
                        backgroundColor: 'var(--vn-accent)',
                        color: 'var(--vn-accent-ink)',
                      }}
                      className="flex min-h-[42px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl px-4 text-[13px] font-semibold transition-opacity duration-150 hover:opacity-90"
                    >
                      <DownloadIcon className="h-4 w-4" />
                      Exportar backup (.md)
                    </button>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => void handleCopyMarkdown()}
                        className="flex min-h-[40px] cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[var(--vn-card)] px-3 text-[13px] font-medium text-[var(--vn-text)] transition-colors duration-150 hover:bg-[var(--vn-surface-alt)]"
                      >
                        <CopyIcon className="h-3.5 w-3.5" />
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

                <section className="space-y-3 border-t border-[var(--vn-border-subtle)] pt-5">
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
