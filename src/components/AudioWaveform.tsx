interface AudioWaveformProps {
  levels: number[];
  isPaused: boolean;
}

export function AudioWaveform({ levels, isPaused }: AudioWaveformProps) {
  return (
    <div
      aria-hidden="true"
      className="flex h-9 flex-1 items-center justify-center gap-[3px] overflow-hidden px-1"
    >
      {levels.map((level, index) => (
        <span
          key={index}
          className={`h-8 w-[3px] shrink-0 origin-center rounded-full transition-transform duration-100 ${
            isPaused
              ? 'bg-[#19B57A]/35'
              : 'bg-[#19B57A]'
          }`}
          style={{
            transform: `scaleY(${isPaused ? 0.16 : level})`,
          }}
        />
      ))}
    </div>
  );
}
