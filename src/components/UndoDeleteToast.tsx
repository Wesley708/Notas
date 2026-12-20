interface UndoDeleteToastProps {
  visible: boolean;
  onUndo: () => void;
  bottomOffsetClass: string;
}

export function UndoDeleteToast({
  visible,
  onUndo,
  bottomOffsetClass,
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
      <div className="vn-animate-fade-up pointer-events-auto inline-flex items-center gap-3 rounded-xl border border-[#2E363E] bg-[#1E2429] px-4 py-2.5 shadow-2xl shadow-black/50">
        <span className="text-sm font-medium text-[#ECF1F4] whitespace-nowrap">
          Nota excluída
        </span>
        <button
          type="button"
          onClick={onUndo}
          className="min-h-[34px] rounded-lg bg-[#19B57A] px-3.5 text-xs font-semibold text-[#071A12] transition-colors duration-150 hover:bg-[#1FA875] whitespace-nowrap shrink-0"
        >
          Desfazer
        </button>
      </div>
    </div>
  );
}
