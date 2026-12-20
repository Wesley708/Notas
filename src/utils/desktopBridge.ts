import { NoteImage } from '../types/note';
import { createNoteId } from './storage';

const LOCAL_BRIDGE_BASE = 'http://127.0.0.1:47821';

interface PythonCapturePayload {
  ok: boolean;
  dataUrl?: string;
  name?: string;
  reason?: 'cancelled' | 'error';
  message?: string;
}

interface PyWebViewWindowApi {
  capture_dual_monitors?: (
    fullScreen?: boolean,
  ) => Promise<PythonCapturePayload>;
}

declare global {
  interface Window {
    pywebview?: {
      api?: PyWebViewWindowApi;
    };
  }
}

export type DualMonitorCaptureOutcome =
  | { status: 'captured'; image: NoteImage }
  | { status: 'cancelled' }
  | { status: 'unavailable' }
  | { status: 'error'; message: string };

export function isNativeDesktopWindow(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.pywebview?.api?.capture_dual_monitors === 'function'
  );
}

async function isLocalAgentReachable(): Promise<boolean> {
  if (typeof fetch !== 'function') {
    return false;
  }
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 450);
  try {
    const res = await fetch(`${LOCAL_BRIDGE_BASE}/api/health`, {
      method: 'GET',
      signal: controller.signal,
    });
    if (!res.ok) {
      return false;
    }
    const data = (await res.json()) as { ok?: boolean; dualMonitorCapture?: boolean };
    return Boolean(data.ok && data.dualMonitorCapture);
  } catch {
    return false;
  } finally {
    window.clearTimeout(timeoutId);
  }
}

function payloadToOutcome(payload: PythonCapturePayload): DualMonitorCaptureOutcome {
  if (payload.ok && payload.dataUrl && payload.dataUrl.startsWith('data:image/')) {
    return {
      status: 'captured',
      image: {
        id: createNoteId(),
        dataUrl: payload.dataUrl,
        name: payload.name || 'print-telas.jpg',
      },
    };
  }
  if (payload.reason === 'cancelled') {
    return { status: 'cancelled' };
  }
  return {
    status: 'error',
    message:
      payload.message || 'Não foi possível concluir a captura multi-tela.',
  };
}

/**
 * Tenta capturar todos os monitores via app desktop Python (pywebview) ou agente local.
 * Retorna `unavailable` silenciosamente quando rodando apenas no navegador comum.
 */
export async function tryCaptureDualMonitors(
  fullScreen = false,
): Promise<DualMonitorCaptureOutcome> {
  const nativeApi = window.pywebview?.api?.capture_dual_monitors;
  if (typeof nativeApi === 'function') {
    try {
      const payload = await nativeApi(fullScreen);
      return payloadToOutcome(payload);
    } catch {
      return {
        status: 'error',
        message: 'Erro ao iniciar captura nativa de múltiplos monitores.',
      };
    }
  }

  const reachable = await isLocalAgentReachable();
  if (!reachable) {
    return { status: 'unavailable' };
  }

  try {
    const res = await fetch(
      `${LOCAL_BRIDGE_BASE}/api/capture?full=${fullScreen ? '1' : '0'}`,
      { method: 'POST' },
    );
    if (!res.ok) {
      return {
        status: 'error',
        message: 'Falha na comunicação com o agente Python de captura.',
      };
    }
    const payload = (await res.json()) as PythonCapturePayload;
    return payloadToOutcome(payload);
  } catch {
    return {
      status: 'error',
      message: 'Não foi possível concluir a captura com o agente Python.',
    };
  }
}
