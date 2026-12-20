import { useEffect, useState } from 'react';
import { MaximizeIcon } from './Icons';

interface FullscreenButtonProps {
  heightPx: number;
}

interface WebkitDocument extends Document {
  webkitFullscreenElement?: Element | null;
  webkitFullscreenEnabled?: boolean;
}

interface WebkitElement extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void> | void;
}

function getIsFullscreen(): boolean {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return false;
  }
  const doc = document as WebkitDocument;
  if (doc.fullscreenElement || doc.webkitFullscreenElement) {
    return true;
  }
  if (window.matchMedia?.('(display-mode: fullscreen)').matches) {
    return true;
  }
  return false;
}

function getCanRequestFullscreen(): boolean {
  if (typeof document === 'undefined') {
    return false;
  }
  const doc = document as WebkitDocument;
  const el = document.documentElement as WebkitElement;
  if (
    doc.fullscreenEnabled === false &&
    doc.webkitFullscreenEnabled === false
  ) {
    return false;
  }
  if (doc.fullscreenEnabled === false && doc.webkitFullscreenEnabled === undefined) {
    return false;
  }
  return Boolean(el.requestFullscreen || el.webkitRequestFullscreen);
}

export function FullscreenButton({ heightPx }: FullscreenButtonProps) {
  const [isFullscreen, setIsFullscreen] = useState<boolean>(getIsFullscreen);
  const [canRequest, setCanRequest] = useState<boolean>(getCanRequestFullscreen);

  useEffect(() => {
    setIsFullscreen(getIsFullscreen());
    setCanRequest(getCanRequestFullscreen());

    const handleChange = () => {
      setIsFullscreen(getIsFullscreen());
    };

    document.addEventListener('fullscreenchange', handleChange);
    document.addEventListener('webkitfullscreenchange', handleChange);

    const mediaQuery = window.matchMedia?.('(display-mode: fullscreen)');
    mediaQuery?.addEventListener?.('change', handleChange);

    return () => {
      document.removeEventListener('fullscreenchange', handleChange);
      document.removeEventListener('webkitfullscreenchange', handleChange);
      mediaQuery?.removeEventListener?.('change', handleChange);
    };
  }, []);

  if (isFullscreen || !canRequest) {
    return null;
  }

  const handleEnterFullscreen = () => {
    const el = document.documentElement as WebkitElement;
    try {
      if (el.requestFullscreen) {
        void el.requestFullscreen().catch(() => {
          // Ignora bloqueios de permissão de tela cheia no navegador/iframe.
        });
      } else if (el.webkitRequestFullscreen) {
        void Promise.resolve(el.webkitRequestFullscreen()).catch(() => {});
      }
    } catch {
      // Ignora erro síncrono se o navegador negar a entrada em tela cheia.
    }
  };

  return (
    <button
      type="button"
      onClick={handleEnterFullscreen}
      aria-label="Entrar em tela cheia"
      title="Tela cheia"
      style={{ height: `${heightPx}px` }}
      className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-[var(--vn-border-subtle)] bg-[var(--vn-bg)] px-2.5 text-xs font-medium text-[var(--vn-muted)] transition-colors duration-150 hover:border-[var(--vn-accent)] hover:text-[var(--vn-text)] sm:px-3 whitespace-nowrap shrink-0"
    >
      <MaximizeIcon className="h-4 w-4" />
      <span className="hidden sm:inline">Tela cheia</span>
    </button>
  );
}
