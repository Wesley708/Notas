interface UndoDeleteToastProps {
  visible: boolean;
  onUndo: () => void;
  bottomOffsetClass: string;
  message?: string;
  actionLabel?: string;
}

export function UndoDeleteToast({
  visible,
  onUndo,
  bottomOffsetClass,
  message = 'Nota excluída',
  actionLabel = 'Desfazer',
}: UndoDeleteToastProps) {
  if (!visible) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className={`pointer-events-none absolute right-4 left-4 z-40 flex justify-center sm:right-6 sm:left-6 ${bottomOffsetClass}`}
    >
      <div className="vn-animate-fade-up pointer-events-auto inline-flex max-w-full items-center gap-3 rounded-xl border border-[var(--vn-border)] bg-[var(--vn-card)] px-4 py-2.5 shadow-2xl shadow-black/40">
        <span className="max-w-[240px] truncate text-sm font-medium text-[var(--vn-text)] sm:max-w-[340px]">
          {message}
        </span>
        <button
          type="button"
          onClick={onUndo}
          style={{
            backgroundColor: 'var(--vn-accent)',
            color: 'var(--vn-accent-ink)',
          }}
          className="min-h-[34px] shrink-0 cursor-pointer rounded-lg px-3.5 text-xs font-semibold transition-opacity duration-150 hover:opacity-90 whitespace-nowrap"
        >
          {actionLabel}
        </button>
      </div>
    </div>
  );
}
