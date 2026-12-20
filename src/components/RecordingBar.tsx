import { AudioWaveform } from './AudioWaveform';
import { CheckIcon, PauseIcon, PlayIcon, TrashIcon } from './Icons';

interface RecordingBarProps {
  elapsedSec: number;
  isPaused: boolean;
  levels: number[];
  onCancel: () => void;
  onTogglePause: () => void;
  onSave: () => void;
}

function formatTimer(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}

export function RecordingBar({
  elapsedSec,
  isPaused,
  levels,
  onCancel,
  onTogglePause,
  onSave,
}: RecordingBarProps) {
  return (
    <footer
      aria-label="Controles de gravação de voz"
      className="vn-animate-fade-up relative z-10 flex shrink-0 items-center gap-2.5 border-t border-[#1C4738] bg-[#112D24] px-3 py-3 sm:gap-3 sm:px-6 lg:px-8"
    >
      {/* Lixeira: descarta rascunho e cancela */}
      <button
        type="button"
        onClick={onCancel}
        aria-label="Cancelar gravação e descartar rascunho"
        title="Descartar gravação"
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#2B5848] bg-[#16382D] text-[#A8B8B2] transition-colors duration-150 hover:border-[#E05252]/60 hover:bg-[#3A1E20] hover:text-[#F48A8A]"
      >
        <TrashIcon className="h-5 w-5" />
      </button>

      {/* Indicador pulsante + cronômetro MM:SS */}
      <div
        className="flex shrink-0 items-center gap-2 pl-0.5 sm:pl-1"
        role="timer"
        aria-live="off"
        aria-label={`Tempo gravado ${formatTimer(elapsedSec)}`}
      >
        <span
          aria-hidden="true"
          className={`h-2.5 w-2.5 shrink-0 rounded-full ${
            isPaused ? 'bg-[#8B96A1]' : 'bg-[#E05252] animate-pulse'
          }`}
        />
        <span className="min-w-[46px] text-sm font-semibold tracking-wide text-[#ECF1F4] tabular-nums">
          {formatTimer(elapsedSec)}
        </span>
      </div>

      {/* Ondas de áudio verticais verde-esmeralda */}
      <AudioWaveform levels={levels} isPaused={isPaused} />

      {/* Pausar / Retomar */}
      <button
        type="button"
        onClick={onTogglePause}
        aria-label={isPaused ? 'Retomar gravação' : 'Pausar gravação'}
        title={isPaused ? 'Retomar gravação' : 'Pausar gravação'}
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#2B5848] bg-[#16382D] text-[#ECF1F4] transition-colors duration-150 hover:border-[#19B57A] hover:bg-[#1C4738]"
      >
        {isPaused ? (
          <PlayIcon className="ml-0.5 h-4 w-4" />
        ) : (
          <PauseIcon className="h-4 w-4" />
        )}
      </button>

      {/* Concluir / Salvar */}
      <button
        type="button"
        onClick={onSave}
        aria-label="Concluir e salvar nota de voz"
        title="Salvar nota de voz"
        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#19B57A] text-[#071A12] shadow-lg shadow-[#19B57A]/20 transition-all duration-150 hover:bg-[#1FA875] active:scale-95"
      >
        <CheckIcon className="h-6 w-6 stroke-[2.25]" />
      </button>
    </footer>
  );
}
