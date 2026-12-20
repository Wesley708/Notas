interface AudioWaveformProps {
  levels: number[];
  isPaused: boolean;
  activeColor?: string;
}

export function AudioWaveform({
  levels,
  isPaused,
  activeColor = 'var(--vn-accent, #19B57A)',
}: AudioWaveformProps) {
  return (
    <div
      aria-hidden="true"
      className="flex h-10 flex-1 items-center justify-center gap-[3.5px] overflow-hidden px-1"
    >
      {levels.map((level, index) => (
        <span
          key={index}
          className={`h-9 w-[4px] shrink-0 origin-center rounded-full transition-transform duration-100 ${
            isPaused ? 'opacity-30' : ''
          }`}
          style={{
            backgroundColor: isPaused ? 'var(--vn-muted, #8B96A1)' : activeColor,
            transform: `scaleY(${isPaused ? 0.14 : Math.max(0.16, level)})`,
          }}
        />
      ))}
    </div>
  );
}
