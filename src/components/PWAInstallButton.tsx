import { useState } from 'react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { CloseIcon, DownloadIcon } from './Icons';

interface PWAInstallButtonProps {
  heightPx?: number;
  radiusPx?: number;
}

export function PWAInstallButton({
  heightPx = 44,
  radiusPx = 12,
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        aria-label="Instalar VozNota como aplicativo"
        title="Instalar app"
        style={{
          height: `${heightPx}px`,
          borderRadius: `${radiusPx}px`,
          backgroundColor: 'var(--vn-accent-soft)',
          color: 'var(--vn-accent)',
        }}
        className="inline-flex min-w-[38px] shrink-0 cursor-pointer items-center justify-center gap-1.5 px-2.5 text-[13px] font-semibold transition-[opacity,background-color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:opacity-85 sm:px-3 whitespace-nowrap"
      >
        <DownloadIcon className="h-4 w-4 shrink-0" />
        <span className="hidden sm:inline">Instalar</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          aria-label="Como instalar o VozNota no iPhone ou iPad"
          title="Instalar no iOS"
          style={{
            height: `${heightPx}px`,
            borderRadius: `${radiusPx}px`,
          }}
          className="inline-flex min-w-[38px] shrink-0 cursor-pointer items-center justify-center gap-1.5 bg-transparent px-2.5 text-[13px] font-medium text-[var(--vn-muted)] transition-[background-color,color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[var(--vn-surface-alt)] hover:text-[var(--vn-text)] sm:px-3 whitespace-nowrap"
        >
          <DownloadIcon className="h-4 w-4 shrink-0" />
          <span className="hidden sm:inline">Instalar</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-[2px]"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ios-install-title"
            onClick={() => setShowIOSGuide(false)}
          >
            <div
              className="vn-animate-modal-in w-full max-w-sm rounded-2xl border border-[var(--vn-border)] bg-[var(--vn-bg)] p-5 shadow-2xl shadow-black/50"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="flex items-center justify-between border-b border-[var(--vn-border-subtle)] pb-3">
                <h2
                  id="ios-install-title"
                  className="text-base font-semibold text-[var(--vn-text)]"
                >
                  Instalar no iPhone / iPad
                </h2>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Fechar instruções de instalação"
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--vn-muted)] hover:bg-[var(--vn-card)] hover:text-[var(--vn-text)]"
                >
                  <CloseIcon className="h-4 w-4" />
                </button>
              </div>
              <p className="mt-4 text-sm leading-relaxed text-[var(--vn-muted)]">
                1. Toque no botão <strong className="text-[var(--vn-text)]">Compartilhar</strong> do Safari.
                <br />
                2. Role para baixo e escolha{' '}
                <strong className="text-[var(--vn-text)]">Adicionar à Tela de Início</strong>.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 min-h-[40px] w-full rounded-xl border border-[var(--vn-border)] bg-[var(--vn-card)] text-sm font-medium text-[var(--vn-text)] transition-colors duration-150 hover:border-[var(--vn-accent)]"
              >
                Entendi
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
