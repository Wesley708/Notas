import { useCallback, useEffect, useRef, useState } from 'react';
import { SpeechLanguage } from '../types/note';

interface UseSpeechSynthesisOptions {
  language: SpeechLanguage;
  rate?: number;
  onNotice?: (message: string) => void;
}

function prepareReadableText(rawText: string): string {
  return rawText
    .replace(/(^|\s)#([a-zA-Z0-9À-ÿ_-]+)/g, '$1$2')
    .replace(/\s+/g, ' ')
    .trim();
}

function pickBestVoice(
  voices: SpeechSynthesisVoice[],
  language: SpeechLanguage,
): SpeechSynthesisVoice | undefined {
  if (voices.length === 0) {
    return undefined;
  }

  const target = language.toLowerCase();
  const baseLang = target.split('-')[0];

  const exactMatches = voices.filter(
    (voice) => voice.lang.toLowerCase() === target,
  );
  if (exactMatches.length > 0) {
    return (
      exactMatches.find((voice) => voice.localService) ??
      exactMatches.find((voice) => voice.default) ??
      exactMatches[0]
    );
  }

  const prefixMatches = voices.filter((voice) =>
    voice.lang.toLowerCase().startsWith(`${baseLang}-`) ||
    voice.lang.toLowerCase() === baseLang,
  );
  if (prefixMatches.length > 0) {
    return (
      prefixMatches.find((voice) => voice.localService) ??
      prefixMatches.find((voice) => voice.default) ??
      prefixMatches[0]
    );
  }

  return undefined;
}

export function useSpeechSynthesis({
  language,
  rate = 1,
  onNotice,
}: UseSpeechSynthesisOptions) {
  const isSupported =
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof SpeechSynthesisUtterance !== 'undefined';

  const [speakingNoteId, setSpeakingNoteId] = useState<string | null>(null);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>(() =>
    isSupported ? window.speechSynthesis.getVoices() : [],
  );

  const activeUtteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const onNoticeRef = useRef(onNotice);
  useEffect(() => {
    onNoticeRef.current = onNotice;
  }, [onNotice]);

  useEffect(() => {
    if (!isSupported) {
      return undefined;
    }

    const syncVoices = () => {
      setVoices(window.speechSynthesis.getVoices());
    };

    syncVoices();
    window.speechSynthesis.addEventListener('voiceschanged', syncVoices);
    return () => {
      window.speechSynthesis.removeEventListener('voiceschanged', syncVoices);
    };
  }, [isSupported]);

  const stopSpeaking = useCallback(() => {
    activeUtteranceRef.current = null;
    if (isSupported) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignora erro caso o motor de fala já esteja parado
      }
    }
    setSpeakingNoteId(null);
  }, [isSupported]);

  const speakNote = useCallback(
    (noteId: string, rawText: string) => {
      if (!isSupported) {
        onNoticeRef.current?.(
          'A leitura em voz alta não é suportada neste navegador.',
        );
        return;
      }

      const cleanText = prepareReadableText(rawText);
      if (!cleanText) {
        onNoticeRef.current?.(
          'Esta nota não possui texto para ler em voz alta.',
        );
        return;
      }

      activeUtteranceRef.current = null;
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Segue mesmo se cancel() falhar em estado ocioso
      }

      const utterance = new SpeechSynthesisUtterance(cleanText);
      utterance.lang = language;
      utterance.rate = Math.min(2, Math.max(0.5, rate));

      const availableVoices =
        voices.length > 0 ? voices : window.speechSynthesis.getVoices();
      const matchedVoice = pickBestVoice(availableVoices, language);
      if (matchedVoice) {
        utterance.voice = matchedVoice;
      }

      activeUtteranceRef.current = utterance;
      setSpeakingNoteId(noteId);

      utterance.onend = () => {
        if (activeUtteranceRef.current === utterance) {
          activeUtteranceRef.current = null;
          setSpeakingNoteId(null);
        }
      };

      utterance.onerror = (event) => {
        if (activeUtteranceRef.current !== utterance) {
          return;
        }
        activeUtteranceRef.current = null;
        setSpeakingNoteId(null);
        if (event.error !== 'interrupted' && event.error !== 'canceled') {
          onNoticeRef.current?.(
            'Não foi possível reproduzir o áudio desta nota.',
          );
        }
      };

      try {
        // Alguns navegadores pausam a fila após cancel(); resume() destrava antes de falar
        if (window.speechSynthesis.paused) {
          window.speechSynthesis.resume();
        }
        window.speechSynthesis.speak(utterance);
      } catch {
        activeUtteranceRef.current = null;
        setSpeakingNoteId(null);
        onNoticeRef.current?.(
          'Não foi possível iniciar a leitura em voz alta.',
        );
      }
    },
    [isSupported, language, rate, voices],
  );

  const toggleSpeakNote = useCallback(
    (noteId: string, rawText: string) => {
      if (speakingNoteId === noteId) {
        stopSpeaking();
        return;
      }
      speakNote(noteId, rawText);
    },
    [speakNote, speakingNoteId, stopSpeaking],
  );

  useEffect(() => {
    return () => {
      activeUtteranceRef.current = null;
      if (isSupported) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // Ignora falha na desmontagem
        }
      }
    };
  }, [isSupported]);

  return {
    isSupported,
    speakingNoteId,
    speakNote,
    stopSpeaking,
    toggleSpeakNote,
  };
}
