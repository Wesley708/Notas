import { useEffect, useState } from 'react';
import { MaximizeIcon, MinimizeIcon } from './Icons';

interface FullscreenButtonProps {
  heightPx: number;
  onUnavailable?: (message: string) => void;
}

interface WebkitDocument extends Document {
  webkitFullscreenElement?: Element | null;
  webkitFullscreenEnabled?: boolean;
  webkitExitFullscreen?: () => Promise<void> | void;
}

interface WebkitElement extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void> | void;
}

function isDomFullscreen(): boolean {
  if (typeof document === 'undefined') {
    return false;
  }
  const doc = document as WebkitDocument;
  return Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
}

function isStandaloneFullscreen(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  return Boolean(window.matchMedia?.('(display-mode: fullscreen)').matches);
}

function isIOSPhone(): boolean {
  if (typeof navigator === 'undefined') {
    return false;
  }
  return /iPhone|iPod/i.test(navigator.userAgent);
}

function getCanRequestFullscreen(): boolean {
  if (typeof document === 'undefined') {
    return false;
  }
  // iPhone (Safari/Chrome no iOS) não suporta Fullscreen API no documento.
  if (isIOSPhone()) {
    return false;
  }
  const doc = document as WebkitDocument;
  const el = document.documentElement as WebkitElement;
  if (doc.fullscreenEnabled === false && doc.webkitFullscreenEnabled !== true) {
    return false;
  }
  return Boolean(el.requestFullscreen || el.webkitRequestFullscreen);
}

export function FullscreenButton({
  heightPx,
  onUnavailable,
}: FullscreenButtonProps) {
  const [domFullscreen, setDomFullscreen] = useState<boolean>(isDomFullscreen);
  const [standaloneFs, setStandaloneFs] = useState<boolean>(isStandaloneFullscreen);
  const [canRequest, setCanRequest] = useState<boolean>(getCanRequestFullscreen);

  useEffect(() => {
    setDomFullscreen(isDomFullscreen());
    setStandaloneFs(isStandaloneFullscreen());
    setCanRequest(getCanRequestFullscreen());

    const handleChange = () => {
      setDomFullscreen(isDomFullscreen());
      setStandaloneFs(isStandaloneFullscreen());
    };

    document.addEventListener('fullscreenchange', handleChange);
    document.addEventListener('webkitfullscreenchange', handleChange);

    const fsQuery = window.matchMedia?.('(display-mode: fullscreen)');
    fsQuery?.addEventListener?.('change', handleChange);

    return () => {
      document.removeEventListener('fullscreenchange', handleChange);
      document.removeEventListener('webkitfullscreenchange', handleChange);
      fsQuery?.removeEventListener?.('change', handleChange);
    };
  }, []);

  if ((!canRequest && !domFullscreen) || (standaloneFs && !domFullscreen)) {
    return null;
  }

  const handleToggleFullscreen = () => {
    const doc = document as WebkitDocument;

    if (domFullscreen) {
      const notifyExitFailed = () => {
        onUnavailable?.(
          'Não foi possível sair da tela cheia agora. Pressione Esc no teclado.',
        );
      };

      if (doc.exitFullscreen) {
        try {
          const promise = doc.exitFullscreen();
          if (promise && typeof promise.catch === 'function') {
            promise.catch(notifyExitFailed);
          }
        } catch {
          notifyExitFailed();
        }
        return;
      }

      if (doc.webkitExitFullscreen) {
        try {
          const result = doc.webkitExitFullscreen();
          if (result && typeof result.catch === 'function') {
            result.catch(notifyExitFailed);
          }
        } catch {
          notifyExitFailed();
        }
      }
      return;
    }

    const el = document.documentElement as WebkitElement;
    const notifyBlocked = () => {
      onUnavailable?.(
        'O navegador bloqueou a tela cheia aqui. Abra o VozNota direto em uma aba do Chrome no celular.',
      );
    };

    if (el.requestFullscreen) {
      let promise: Promise<void> | undefined;
      try {
        // Mantém a chamada síncrona no gesto do usuário (obrigatório no Chrome Android).
        promise = el.requestFullscreen({ navigationUI: 'hide' });
      } catch {
        try {
          promise = el.requestFullscreen();
        } catch {
          notifyBlocked();
          return;
        }
      }
      if (promise && typeof promise.catch === 'function') {
        promise.catch(notifyBlocked);
      }
      return;
    }

    if (el.webkitRequestFullscreen) {
      try {
        const result = el.webkitRequestFullscreen();
        if (result && typeof result.catch === 'function') {
          result.catch(notifyBlocked);
        }
      } catch {
        notifyBlocked();
      }
    }
  };

  return (
    <button
      type="button"
      onClick={handleToggleFullscreen}
      aria-pressed={domFullscreen}
      aria-label={domFullscreen ? 'Voltar ao normal' : 'Entrar em tela cheia'}
      title={domFullscreen ? 'Voltar ao normal' : 'Tela cheia'}
      style={{ height: `${heightPx}px` }}
      className="inline-flex min-w-[38px] shrink-0 cursor-pointer touch-manipulation items-center justify-center gap-1.5 rounded-lg bg-transparent px-2.5 text-[13px] font-medium text-[var(--vn-muted)] transition-[background-color,color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[var(--vn-surface-alt)] hover:text-[var(--vn-text)] sm:px-3 whitespace-nowrap"
    >
      {domFullscreen ? (
        <MinimizeIcon className="h-4 w-4 shrink-0" />
      ) : (
        <MaximizeIcon className="h-4 w-4 shrink-0" />
      )}
      <span className="hidden sm:inline">
        {domFullscreen ? 'Voltar ao normal' : 'Tela cheia'}
      </span>
    </button>
  );
}
