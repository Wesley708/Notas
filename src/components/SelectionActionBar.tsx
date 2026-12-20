import { CloseIcon, CopyIcon, MergeIcon } from './Icons';

interface SelectionActionBarProps {
  selectedCount: number;
  totalSelectableCount: number;
  canMerge: boolean;
  onSelectAll: () => void;
  onCopySelected: () => void;
  onMergeSelected: () => void;
  onClearSelection: () => void;
}

export function SelectionActionBar({
  selectedCount,
  totalSelectableCount,
  canMerge,
  onSelectAll,
  onCopySelected,
  onMergeSelected,
  onClearSelection,
}: SelectionActionBarProps) {
  if (selectedCount === 0) {
    return null;
  }

  const allSelected =
    totalSelectableCount > 0 && selectedCount >= totalSelectableCount;

  return (
    <div
      data-print-ignore="true"
      role="region"
      aria-label="Ações para notas selecionadas"
      className="vn-animate-fade-up pointer-events-none absolute right-3 bottom-3 left-3 z-30 flex justify-center sm:right-6 sm:left-6"
    >
      <div className="pointer-events-auto flex w-full max-w-[680px] flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--vn-border)] bg-[var(--vn-card)] px-3 py-2 shadow-2xl shadow-black/45">
        <div className="flex min-w-0 items-center gap-1.5">
          <button
            type="button"
            onClick={onClearSelection}
            aria-label="Cancelar seleção"
            title="Limpar seleção (Esc)"
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[var(--vn-muted)] transition-[background-color,color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[var(--vn-surface-alt)] hover:text-[var(--vn-text)]"
          >
            <CloseIcon className="h-4 w-4" />
          </button>

          <span className="truncate text-[13px] font-semibold text-[var(--vn-text)] tabular-nums">
            {selectedCount === 1
              ? '1 selecionada'
              : `${selectedCount} selecionadas`}
          </span>

          {!allSelected && totalSelectableCount > 1 && (
            <button
              type="button"
              onClick={onSelectAll}
              className="ml-1 shrink-0 cursor-pointer rounded-lg px-2 py-1 text-[13px] font-medium text-[var(--vn-muted)] transition-[background-color,color] duration-150 hover:bg-[var(--vn-surface-alt)] hover:text-[var(--vn-text)] whitespace-nowrap"
            >
              Todas
            </button>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {canMerge && (
            <button
              type="button"
              onClick={onMergeSelected}
              className="flex min-h-[36px] cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[var(--vn-surface-alt)] px-3 text-[13px] font-medium text-[var(--vn-text)] transition-[background-color,opacity] duration-150 hover:opacity-90 whitespace-nowrap"
            >
              <MergeIcon className="h-4 w-4" />
              Juntar
            </button>
          )}

          <button
            type="button"
            onClick={onCopySelected}
            style={{
              backgroundColor: 'var(--vn-accent)',
              color: 'var(--vn-accent-ink)',
            }}
            className="flex min-h-[36px] cursor-pointer items-center justify-center gap-1.5 rounded-xl px-3.5 text-[13px] font-semibold transition-opacity duration-150 hover:opacity-90 whitespace-nowrap"
          >
            <CopyIcon className="h-3.5 w-3.5" />
            {selectedCount === 1 ? 'Copiar' : 'Copiar juntas'}
          </button>
        </div>
      </div>
    </div>
  );
}
