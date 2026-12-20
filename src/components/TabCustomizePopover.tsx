import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AppearanceSettings, TabIconId } from '../types/note';
import { getAppearanceCssVars } from '../utils/appearance';
import { ColorPickerButton } from './ColorPickerPopover';
import {
  BoltIcon,
  BookmarkIcon,
  BriefcaseIcon,
  CartIcon,
  CheckIcon,
  CloseIcon,
  FolderIcon,
  HeartIcon,
  HomeIcon,
  MusicIcon,
  PencilIcon,
  StarIcon,
} from './Icons';

export const TAB_COLOR_SWATCHES: { color: string; label: string }[] = [
  { color: '#19B57A', label: 'Esmeralda' },
  { color: '#3B82F6', label: 'Azul' },
  { color: '#6366F1', label: 'Índigo' },
  { color: '#A855F7', label: 'Roxo' },
  { color: '#EC4899', label: 'Rosa' },
  { color: '#EF4444', label: 'Vermelho' },
  { color: '#F59E0B', label: 'Âmbar' },
  { color: '#06B6D4', label: 'Ciano' },
];

export const TAB_ICON_OPTIONS: { id: TabIconId; label: string }[] = [
  { id: 'folder', label: 'Pasta' },
  { id: 'star', label: 'Estrela' },
  { id: 'briefcase', label: 'Trabalho' },
  { id: 'home', label: 'Casa' },
  { id: 'cart', label: 'Compras' },
  { id: 'heart', label: 'Favorito' },
  { id: 'bolt', label: 'Rápido' },
  { id: 'bookmark', label: 'Marcador' },
  { id: 'check', label: 'Tarefas' },
  { id: 'music', label: 'Música' },
];

export function renderTabIcon(
  icon: TabIconId | undefined,
  className = 'h-3.5 w-3.5',
) {
  switch (icon) {
    case 'folder':
      return <FolderIcon className={className} />;
    case 'star':
      return <StarIcon className={className} />;
    case 'briefcase':
      return <BriefcaseIcon className={className} />;
    case 'home':
      return <HomeIcon className={className} />;
    case 'cart':
      return <CartIcon className={className} />;
    case 'heart':
      return <HeartIcon className={className} />;
    case 'bolt':
      return <BoltIcon className={className} />;
    case 'bookmark':
      return <BookmarkIcon className={className} />;
    case 'check':
      return <CheckIcon className={className} />;
    case 'music':
      return <MusicIcon className={className} />;
    default:
      return null;
  }
}

interface TabCustomizePopoverProps {
  tabName: string;
  color?: string;
  icon?: TabIconId;
  anchorRect: DOMRect;
  appearance: AppearanceSettings;
  canMoveLeft: boolean;
  canMoveRight: boolean;
  onChangeColor: (color: string | undefined) => void;
  onChangeIcon: (icon: TabIconId | undefined) => void;
  onRename: () => void;
  onMoveLeft: () => void;
  onMoveRight: () => void;
  onClose: () => void;
}

const POPOVER_WIDTH = 280;
const POPOVER_EST_HEIGHT = 276;
const VIEWPORT_MARGIN = 12;

export function TabCustomizePopover({
  tabName,
  color,
  icon,
  anchorRect,
  appearance,
  canMoveLeft,
  canMoveRight,
  onChangeColor,
  onChangeIcon,
  onRename,
  onMoveLeft,
  onMoveRight,
  onClose,
}: TabCustomizePopoverProps) {
  const popoverRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<{ top: number; left: number }>({
    top: anchorRect.bottom + 8,
    left: anchorRect.left,
  });

  useLayoutEffect(() => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const maxW = Math.min(POPOVER_WIDTH, vw - VIEWPORT_MARGIN * 2);
    const measuredH = popoverRef.current?.offsetHeight ?? POPOVER_EST_HEIGHT;

    let left = anchorRect.left;
    if (left + maxW > vw - VIEWPORT_MARGIN) {
      left = vw - VIEWPORT_MARGIN - maxW;
    }
    if (left < VIEWPORT_MARGIN) {
      left = VIEWPORT_MARGIN;
    }

    let top = anchorRect.bottom + 6;
    if (top + measuredH > vh - VIEWPORT_MARGIN) {
      top = Math.max(VIEWPORT_MARGIN, vh - VIEWPORT_MARGIN - measuredH);
    }

    setCoords({ top, left });
  }, [anchorRect]);

  useEffect(() => {
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target) {
        return;
      }
      if (popoverRef.current?.contains(target)) {
        return;
      }
      if (target.closest('[data-color-popover="true"]')) {
        return;
      }
      if (target.closest('[data-tab-customize-trigger="true"]')) {
        return;
      }
      onClose();
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [onClose]);

  const portalRoot =
    (typeof document !== 'undefined' && document.fullscreenElement) ||
    document.body;

  return createPortal(
    <div
      ref={popoverRef}
      role="dialog"
      aria-label={`Personalizar guia ${tabName}`}
      data-tab-popover="true"
      style={{
        ...getAppearanceCssVars(appearance),
        top: `${coords.top}px`,
        left: `${coords.left}px`,
        width: `${Math.min(POPOVER_WIDTH, window.innerWidth - VIEWPORT_MARGIN * 2)}px`,
        backgroundColor: 'var(--vn-card)',
        color: 'var(--vn-text)',
        borderColor: 'var(--vn-border)',
      }}
      className="vn-animate-fade-up fixed z-[90] rounded-2xl border p-3.5 shadow-2xl shadow-black/55"
    >
      {/* Cabeçalho com nome + renomear + fechar */}
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          {icon ? (
            <span
              style={color ? { color } : { color: 'var(--vn-accent)' }}
              className="shrink-0"
            >
              {renderTabIcon(icon, 'h-4 w-4')}
            </span>
          ) : color ? (
            <span
              aria-hidden="true"
              style={{ backgroundColor: color }}
              className="h-2.5 w-2.5 shrink-0 rounded-full"
            />
          ) : null}
          <span className="truncate text-[13px] font-semibold text-[var(--vn-text)]">
            {tabName}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => {
              onClose();
              onRename();
            }}
            aria-label="Renomear guia"
            title="Renomear guia"
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-[var(--vn-muted)] transition-colors duration-150 hover:bg-[var(--vn-surface-alt)] hover:text-[var(--vn-text)]"
          >
            <PencilIcon className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-[var(--vn-muted)] transition-colors duration-150 hover:bg-[var(--vn-surface-alt)] hover:text-[var(--vn-text)]"
          >
            <CloseIcon className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Cor da guia */}
      <div>
        <div className="mb-2 flex items-center justify-between">
          <span className="text-[12px] font-medium text-[var(--vn-muted)]">
            Cor da guia
          </span>
          {color && (
            <button
              type="button"
              onClick={() => onChangeColor(undefined)}
              className="cursor-pointer text-[11px] font-medium text-[var(--vn-muted)] transition-colors duration-150 hover:text-[var(--vn-text)]"
            >
              Limpar cor
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onChangeColor(undefined)}
            aria-label="Sem cor personalizada"
            aria-pressed={!color}
            title="Cor padrão"
            className={`relative flex h-6 w-6 cursor-pointer items-center justify-center rounded-full border text-[10px] font-semibold transition-transform duration-150 hover:scale-105 ${
              !color
                ? 'border-[var(--vn-text)] bg-[var(--vn-surface-alt)] text-[var(--vn-text)]'
                : 'border-[var(--vn-border)] bg-[var(--vn-bg)] text-[var(--vn-muted)]'
            }`}
          >
            —
          </button>

          {TAB_COLOR_SWATCHES.map((swatch) => {
            const active =
              color?.toUpperCase() === swatch.color.toUpperCase();
            return (
              <button
                key={swatch.color}
                type="button"
                onClick={() => onChangeColor(swatch.color)}
                aria-label={`Cor ${swatch.label}`}
                aria-pressed={active}
                title={swatch.label}
                style={{
                  backgroundColor: swatch.color,
                  boxShadow: active
                    ? `0 0 0 2px var(--vn-card), 0 0 0 3.5px ${swatch.color}`
                    : undefined,
                }}
                className="h-6 w-6 cursor-pointer rounded-full transition-transform duration-150 hover:scale-105"
              />
            );
          })}

          <ColorPickerButton
            value={color ?? appearance.accentColor}
            appearance={appearance}
            variant="rainbow"
            sizeClass="h-6 w-6"
            ariaLabel="Escolher cor personalizada para a guia"
            title="Outra cor"
            onChange={(hex) => onChangeColor(hex)}
          />
        </div>
      </div>

      {/* Ícone da guia */}
      <div className="mt-3.5 border-t border-[var(--vn-border-subtle)] pt-3">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-[12px] font-medium text-[var(--vn-muted)]">
            Ícone da guia
          </span>
          {icon && (
            <button
              type="button"
              onClick={() => onChangeIcon(undefined)}
              className="cursor-pointer text-[11px] font-medium text-[var(--vn-muted)] transition-colors duration-150 hover:text-[var(--vn-text)]"
            >
              Sem ícone
            </button>
          )}
        </div>

        <div className="grid grid-cols-6 gap-1.5">
          <button
            type="button"
            onClick={() => onChangeIcon(undefined)}
            aria-label="Sem ícone"
            aria-pressed={!icon}
            title="Sem ícone"
            className={`flex h-8 cursor-pointer items-center justify-center rounded-lg border text-[11px] font-medium transition-colors duration-150 ${
              !icon
                ? 'border-[var(--vn-accent)] bg-[var(--vn-accent-soft)] text-[var(--vn-accent)]'
                : 'border-transparent bg-[var(--vn-bg)] text-[var(--vn-muted)] hover:text-[var(--vn-text)]'
            }`}
          >
            —
          </button>

          {TAB_ICON_OPTIONS.map((opt) => {
            const active = icon === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChangeIcon(opt.id)}
                aria-label={`Ícone ${opt.label}`}
                aria-pressed={active}
                title={opt.label}
                style={
                  active
                    ? {
                        borderColor: color ?? 'var(--vn-accent)',
                        backgroundColor: color
                          ? `color-mix(in srgb, ${color} 18%, var(--vn-bg))`
                          : 'var(--vn-accent-soft)',
                        color: color ?? 'var(--vn-accent)',
                      }
                    : undefined
                }
                className={`flex h-8 cursor-pointer items-center justify-center rounded-lg border transition-colors duration-150 ${
                  active
                    ? ''
                    : 'border-transparent bg-[var(--vn-bg)] text-[var(--vn-muted)] hover:text-[var(--vn-text)]'
                }`}
              >
                {renderTabIcon(opt.id, 'h-4 w-4')}
              </button>
            );
          })}
        </div>
      </div>

      {/* Mover posição (útil no toque e como atalho) */}
      {(canMoveLeft || canMoveRight) && (
        <div className="mt-3 flex items-center gap-1.5 border-t border-[var(--vn-border-subtle)] pt-3">
          <button
            type="button"
            disabled={!canMoveLeft}
            onClick={onMoveLeft}
            className="flex h-8 flex-1 cursor-pointer items-center justify-center rounded-lg bg-[var(--vn-bg)] px-2 text-[12px] font-medium text-[var(--vn-muted)] transition-colors duration-150 hover:text-[var(--vn-text)] disabled:cursor-not-allowed disabled:opacity-35"
          >
            ← Mover
          </button>
          <button
            type="button"
            disabled={!canMoveRight}
            onClick={onMoveRight}
            className="flex h-8 flex-1 cursor-pointer items-center justify-center rounded-lg bg-[var(--vn-bg)] px-2 text-[12px] font-medium text-[var(--vn-muted)] transition-colors duration-150 hover:text-[var(--vn-text)] disabled:cursor-not-allowed disabled:opacity-35"
          >
            Mover →
          </button>
        </div>
      )}
    </div>,
    portalRoot,
  );
}
