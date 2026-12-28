import {
  CloseIcon,
  LoaderIcon,
  PauseIcon,
  PlayIcon,
  SkipBackIcon,
  SkipForwardIcon,
} from './Icons';

interface SpeechPlayerBarProps {
  visible: boolean;
  isPreparing: boolean;
  isPaused: boolean;
  activeParagraphIndex: number;
  totalParagraphs: number;
  overallProgress: number;
  speechRate: number;
  activeWordLabel?: string;
  onTogglePause: () => void;
  onPrevParagraph: () => void;
  onNextParagraph: () => void;
  onCycleSpeed: () => void;
  onStop: () => void;
}

function formatRateLabel(rate: number): string {
  return `${rate.toFixed(2).replace(/\.?0+$/, '').replace('.', ',')}×`;
}

export function SpeechPlayerBar({
  visible,
  isPreparing,
  isPaused,
  activeParagraphIndex,
  totalParagraphs,
  overallProgress,
  speechRate,
  activeWordLabel = '',
  onTogglePause,
  onPrevParagraph,
  onNextParagraph,
  onCycleSpeed,
  onStop,
}: SpeechPlayerBarProps) {
  if (!visible) {
    return null;
  }

  const safeTotal = Math.max(1, totalParagraphs);
  const currentNum = Math.min(safeTotal, Math.max(1, activeParagraphIndex + 1));
  const pct = Math.min(100, Math.max(0, overallProgress * 100));
  const canGoPrev = currentNum > 1;
  const canGoNext = currentNum < safeTotal;

  return (
    <div
      data-print-ignore="true"
      role="region"
      aria-label="Controles da leitura em voz alta"
      className="vn-animate-fade-up mx-auto w-full max-w-[880px] px-3 pt-2 sm:px-6"
    >
      <div className="relative overflow-hidden rounded-2xl border border-[var(--vn-border)] bg-[var(--vn-card)] shadow-lg shadow-black/25">
        {/* Barra fina de progresso no topo do player */}
        <div
          aria-hidden="true"
          className="h-[3px] w-full bg-[var(--vn-tabbar-bg)]"
        >
          <div
            style={{
              width: `${pct}%`,
              backgroundColor: 'var(--vn-accent)',
            }}
            className="h-full transition-[width] duration-150 ease-linear"
          />
        </div>

        <div className="flex items-center justify-between gap-2 px-3 py-2 sm:px-4">
          {/* Status / Parágrafo atual */}
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <span
              style={{
                backgroundColor: 'var(--vn-accent-soft)',
                color: 'var(--vn-accent)',
              }}
              className="shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold tabular-nums"
            >
              {currentNum}/{safeTotal}
            </span>
            <span className="min-w-0 truncate text-[12px] text-[var(--vn-muted)]">
              {isPreparing
                ? 'Preparando áudio...'
                : isPaused
                  ? 'Pausado · toque em uma palavra'
                  : activeWordLabel
                    ? `Lendo: “${activeWordLabel}”`
                    : 'Lendo em voz alta...'}
            </span>
          </div>

          {/* Controles principais: parágrafo anterior · play/pause · próximo parágrafo */}
          <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
            <button
              type="button"
              disabled={!canGoPrev}
              onClick={onPrevParagraph}
              aria-label="Parágrafo anterior"
              title="Parágrafo anterior"
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-[var(--vn-text)] transition-colors duration-150 hover:bg-[var(--vn-surface-alt)] disabled:cursor-not-allowed disabled:opacity-35"
            >
              <SkipBackIcon className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={onTogglePause}
              aria-label={isPaused ? 'Continuar leitura' : 'Pausar leitura'}
              title={isPaused ? 'Continuar leitura' : 'Pausar leitura'}
              style={{
                backgroundColor: 'var(--vn-accent)',
                color: 'var(--vn-accent-ink)',
              }}
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full shadow-sm transition-transform duration-150 hover:opacity-90 active:scale-95"
            >
              {isPreparing ? (
                <LoaderIcon className="h-4 w-4 animate-spin" />
              ) : isPaused ? (
                <PlayIcon className="h-4 w-4 translate-x-[1px]" />
              ) : (
                <PauseIcon className="h-4 w-4" />
              )}
            </button>

            <button
              type="button"
              disabled={!canGoNext}
              onClick={onNextParagraph}
              aria-label="Próximo parágrafo"
              title="Próximo parágrafo"
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-[var(--vn-text)] transition-colors duration-150 hover:bg-[var(--vn-surface-alt)] disabled:cursor-not-allowed disabled:opacity-35"
            >
              <SkipForwardIcon className="h-4 w-4" />
            </button>
          </div>

          {/* Velocidade + Fechar */}
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={onCycleSpeed}
              aria-label={`Velocidade da leitura: ${formatRateLabel(speechRate)}. Clique para mudar.`}
              title="Alterar velocidade da leitura"
              className="flex h-8 min-w-[44px] cursor-pointer items-center justify-center rounded-lg px-1.5 text-[12px] font-semibold text-[var(--vn-muted)] tabular-nums transition-colors duration-150 hover:bg-[var(--vn-surface-alt)] hover:text-[var(--vn-text)]"
            >
              {formatRateLabel(speechRate)}
            </button>

            <button
              type="button"
              onClick={onStop}
              aria-label="Parar e fechar player de leitura"
              title="Parar leitura"
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-[var(--vn-muted)] transition-colors duration-150 hover:bg-[#3A1E20] hover:text-[#F48A8A]"
            >
              <CloseIcon className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
