import { useRef, useState } from 'react';
import { blobToScreenFrame, CapturedScreenFrame } from '../utils/screenshot';
import { CloseIcon, ImageIcon, ScreenshotIcon } from './Icons';

interface InlinePrintBarProps {
  isOpen: boolean;
  isBusy: boolean;
  onClose: () => void;
  onCaptureApp: () => void;
  onFrameReady: (frame: CapturedScreenFrame) => void;
  onError: (message: string) => void;
}

export function InlinePrintBar({
  isOpen,
  isBusy,
  onClose,
  onCaptureApp,
  onFrameReady,
  onError,
}: InlinePrintBarProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isLoadingFile, setIsLoadingFile] = useState(false);

  if (!isOpen) {
    return null;
  }

  const handleFileChange = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !file.type.startsWith('image/')) {
      return;
    }

    setIsLoadingFile(true);
    try {
      const frame = await blobToScreenFrame(file);
      onFrameReady(frame);
    } catch {
      onError('Não foi possível abrir essa imagem para recorte.');
    } finally {
      setIsLoadingFile(false);
    }
  };

  const currentUrl =
    typeof window !== 'undefined' ? window.location.href : '#';

  const disabled = isBusy || isLoadingFile;

  return (
    <div
      data-print-ignore="true"
      className="vn-animate-fade-up shrink-0 border-t border-[var(--vn-border-subtle)] bg-[var(--vn-surface-alt)] px-4 py-2.5 sm:px-6 lg:px-8"
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={(event) => void handleFileChange(event)}
        className="hidden"
        aria-hidden="true"
        tabIndex={-1}
      />

      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-[var(--vn-border)] bg-[var(--vn-card)] px-3 py-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <div
            style={{
              backgroundColor: 'var(--vn-accent-soft)',
              color: 'var(--vn-accent)',
            }}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
          >
            <ScreenshotIcon className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[var(--vn-text)]">
              Modo Print ativo
            </p>
            <p className="truncate text-[11px] text-[var(--vn-muted)]">
              Pressione Ctrl+V para recortar um print copiado ou escolha abaixo
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={disabled}
            onClick={onCaptureApp}
            style={{
              backgroundColor: 'var(--vn-accent)',
              color: 'var(--vn-accent-ink)',
            }}
            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-opacity duration-150 hover:opacity-90 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <ScreenshotIcon className="h-3.5 w-3.5" />
            {isBusy ? 'Capturando...' : 'Printar esta tela'}
          </button>

          <button
            type="button"
            disabled={disabled}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[var(--vn-border)] bg-[var(--vn-bg)] px-2.5 text-xs font-medium text-[var(--vn-text)] transition-colors duration-150 hover:border-[var(--vn-accent)] hover:bg-[var(--vn-surface-alt)] disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <ImageIcon className="h-3.5 w-3.5 text-[var(--vn-muted)]" />
            Imagem
          </button>

          <a
            href={currentUrl}
            target="_blank"
            rel="noopener noreferrer"
            title="Abrir em nova aba para capturar outras janelas ou abas"
            className="inline-flex min-h-[34px] items-center rounded-lg border border-[var(--vn-border)] bg-[var(--vn-bg)] px-2.5 text-xs font-medium text-[var(--vn-muted)] transition-colors duration-150 hover:border-[var(--vn-accent)] hover:bg-[var(--vn-surface-alt)] hover:text-[var(--vn-text)] whitespace-nowrap shrink-0"
          >
            Outra tela ↗
          </a>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar modo print"
            title="Fechar (Esc)"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--vn-muted)] transition-colors duration-150 hover:bg-[var(--vn-surface-alt)] hover:text-[var(--vn-text)]"
          >
            <CloseIcon className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
