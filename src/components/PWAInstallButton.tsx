import { useState } from 'react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { CloseIcon, DownloadIcon } from './Icons';

export function PWAInstallButton() {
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
        className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-xl border border-[#19B57A]/50 bg-[#112D24] px-3 text-xs font-semibold text-[#5EE0AC] transition-colors duration-150 hover:border-[#19B57A] hover:bg-[#163D30] whitespace-nowrap"
      >
        <DownloadIcon className="h-4 w-4" />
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
          className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-xl border border-[#2E363E] bg-[#1E2429] px-3 text-xs font-medium text-[#A8B2BC] transition-colors duration-150 hover:border-[#3D4752] hover:text-[#ECF1F4] whitespace-nowrap"
        >
          <DownloadIcon className="h-4 w-4" />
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
              className="vn-animate-modal-in w-full max-w-sm rounded-2xl border border-[#272D33] bg-[#161A1D] p-5 shadow-2xl shadow-black/50"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="flex items-center justify-between border-b border-[#272D33] pb-3">
                <h2
                  id="ios-install-title"
                  className="text-base font-semibold text-[#ECF1F4]"
                >
                  Instalar no iPhone / iPad
                </h2>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Fechar instruções de instalação"
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-[#8B96A1] hover:bg-[#1E2429] hover:text-[#ECF1F4]"
                >
                  <CloseIcon className="h-4 w-4" />
                </button>
              </div>
              <p className="mt-4 text-sm leading-relaxed text-[#A8B2BC]">
                1. Toque no botão <strong className="text-[#ECF1F4]">Compartilhar</strong> do Safari.
                <br />
                2. Role para baixo e escolha{' '}
                <strong className="text-[#ECF1F4]">Adicionar à Tela de Início</strong>.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 min-h-[40px] w-full rounded-xl border border-[#2E363E] bg-[#1E2429] text-sm font-medium text-[#ECF1F4] transition-colors duration-150 hover:bg-[#262E36]"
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
