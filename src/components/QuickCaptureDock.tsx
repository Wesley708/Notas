import { useEffect, useRef } from 'react';
import { AppearanceSettings, NoteImage } from '../types/note';
import { AudioWaveform } from './AudioWaveform';
import {
  CheckIcon,
  ClipboardIcon,
  CloseIcon,
  ImageIcon,
  MicIcon,
  PauseIcon,
  PlayIcon,
  TrashIcon,
} from './Icons';

interface QuickCaptureDockProps {
  appearance: AppearanceSettings;
  draftText: string;
  draftImages: NoteImage[];
  isVoiceSessionActive: boolean;
  isRecording: boolean;
  isPaused: boolean;
  isSpeechSupported: boolean;
  isEditingVoiceDraft: boolean;
  hasPendingVoiceDraft: boolean;
  elapsedSec: number;
  levels: number[];
  finalText: string;
  interimText: string;
  composerInputRef: React.RefObject<HTMLTextAreaElement | null>;
  onChangeDraftText: (value: string) => void;
  onComposerKeyDown: (event: React.KeyboardEvent<HTMLTextAreaElement>) => void;
  onComposerPaste: (event: React.ClipboardEvent<HTMLTextAreaElement>) => void;
  onSaveTextNote: () => void;
  onMicPointerDown: (event: React.PointerEvent<HTMLButtonElement>) => void;
  onMicClick: () => void;
  onTogglePause: () => void;
  onRequestEditVoiceDraft: () => void;
  onFinishEditVoiceDraft: () => void;
  onDiscardVoiceNote: () => void;
  onSaveVoiceNote: () => void;
  onOpenImagePicker: (forceDraft: boolean) => void;
  onPasteFromButton: () => void;
  onRemoveDraftImage: (imageId: string) => void;
  onPreviewImage: (image: NoteImage) => void;
}

function formatTimer(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}

export function QuickCaptureDock({
  appearance,
  draftText,
  draftImages,
  isVoiceSessionActive,
  isRecording,
  isPaused,
  isSpeechSupported,
  isEditingVoiceDraft,
  hasPendingVoiceDraft,
  elapsedSec,
  levels,
  finalText,
  interimText,
  composerInputRef,
  onChangeDraftText,
  onComposerKeyDown,
  onComposerPaste,
  onSaveTextNote,
  onMicPointerDown,
  onMicClick,
  onTogglePause,
  onRequestEditVoiceDraft,
  onFinishEditVoiceDraft,
  onDiscardVoiceNote,
  onSaveVoiceNote,
  onOpenImagePicker,
  onPasteFromButton,
  onRemoveDraftImage,
  onPreviewImage,
}: QuickCaptureDockProps) {
  const voiceScrollRef = useRef<HTMLDivElement>(null);
  const voiceEditTextareaRef = useRef<HTMLTextAreaElement>(null);

  const showVoiceMode =
    isVoiceSessionActive || hasPendingVoiceDraft || isEditingVoiceDraft;

  useEffect(() => {
    if (showVoiceMode && !isEditingVoiceDraft && voiceScrollRef.current) {
      voiceScrollRef.current.scrollTop = voiceScrollRef.current.scrollHeight;
    }
  }, [showVoiceMode, isEditingVoiceDraft, finalText, interimText]);

  useEffect(() => {
    if (isEditingVoiceDraft && voiceEditTextareaRef.current) {
      const el = voiceEditTextareaRef.current;
      el.focus();
      const end = el.value.length;
      el.setSelectionRange(end, end);
    }
  }, [isEditingVoiceDraft]);

  const hasImages = draftImages.length > 0;
  const hasTextDraft = draftText.trim().length > 0 || hasImages;
  const hasVoiceText = Boolean(finalText.trim() || interimText.trim());
  const canSaveVoice = isEditingVoiceDraft
    ? Boolean(draftText.trim()) || hasImages
    : hasVoiceText || hasImages;

  const renderThumbnailStrip = () => {
    if (!hasImages) {
      return null;
    }

    return (
      <div className="mb-2.5 flex flex-wrap gap-2">
        {draftImages.map((image) => (
          <div
            key={image.id}
            className="group relative h-16 w-16 overflow-hidden rounded-lg border border-[var(--vn-border)] bg-[var(--vn-bg)]"
          >
            <button
              type="button"
              onClick={() => onPreviewImage(image)}
              aria-label="Visualizar foto anexada"
              className="h-full w-full cursor-pointer"
            >
              <img
                src={image.dataUrl}
                alt={image.name || 'Foto anexada ao rascunho'}
                className="h-full w-full object-cover transition-transform duration-150 group-hover:scale-105"
              />
            </button>
            <button
              type="button"
              onClick={() => onRemoveDraftImage(image.id)}
              aria-label="Remover foto do rascunho"
              title="Remover foto"
              className="absolute top-1 right-1 flex h-5 w-5 items-center justify-center rounded-full bg-black/75 text-white transition-colors duration-150 hover:bg-[#E05252]"
            >
              <CloseIcon className="h-3 w-3" />
            </button>
          </div>
        ))}
      </div>
    );
  };

  if (showVoiceMode) {
    const statusLabel = isEditingVoiceDraft
      ? 'Editando transcrição'
      : isRecording
        ? 'Gravando'
        : isPaused
          ? 'Pausado'
          : 'Rascunho de voz';

    return (
      <section
        aria-label="Gravação e transcrição de voz"
        aria-live={isRecording ? 'polite' : 'off'}
        style={{
          borderRadius: `${appearance.composerRadius}px`,
          backgroundColor: 'var(--vn-accent-soft)',
          borderColor: 'var(--vn-accent)',
        }}
        className="vn-animate-fade-up border p-3.5 transition-colors duration-150"
      >
        {/* Barra superior de controle de gravação */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <div
              className="flex shrink-0 items-center gap-2"
              role="timer"
              aria-live="off"
              aria-label={`Tempo gravado ${formatTimer(elapsedSec)}`}
            >
              <span
                aria-hidden="true"
                className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                  isRecording
                    ? 'bg-[#E05252] animate-pulse'
                    : 'bg-[var(--vn-muted)]'
                }`}
              />
              <span className="text-xs font-semibold text-[var(--vn-text)] whitespace-nowrap">
                {statusLabel}
              </span>
              <span className="text-xs font-semibold text-[var(--vn-muted)] tabular-nums">
                {formatTimer(elapsedSec)}
              </span>
            </div>

            {isVoiceSessionActive && (
              <div className="min-w-0 flex-1">
                <AudioWaveform levels={levels} isPaused={isPaused} />
              </div>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {isVoiceSessionActive && (
              <button
                type="button"
                onClick={onTogglePause}
                aria-label={isPaused ? 'Retomar gravação' : 'Pausar gravação'}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--vn-border)] bg-[var(--vn-card)] px-2.5 text-xs font-medium text-[var(--vn-text)] transition-colors duration-150 hover:border-[var(--vn-accent)] whitespace-nowrap shrink-0"
              >
                {isPaused ? (
                  <>
                    <PlayIcon className="h-3.5 w-3.5" />
                    <span>Retomar</span>
                  </>
                ) : (
                  <>
                    <PauseIcon className="h-3.5 w-3.5" />
                    <span>Pausar</span>
                  </>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={onDiscardVoiceNote}
              aria-label="Descartar gravação"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--vn-border)] bg-[var(--vn-card)] px-2.5 text-xs font-medium text-[var(--vn-muted)] transition-colors duration-150 hover:border-[#E05252]/60 hover:bg-[#3A1E20] hover:text-[#F48A8A] whitespace-nowrap shrink-0"
            >
              <TrashIcon className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Descartar</span>
            </button>

            <button
              type="button"
              onClick={onSaveVoiceNote}
              disabled={!canSaveVoice}
              style={{
                backgroundColor: 'var(--vn-accent)',
                color: 'var(--vn-accent-ink)',
              }}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-opacity duration-150 hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0"
            >
              <CheckIcon className="h-3.5 w-3.5" />
              <span>Salvar nota</span>
            </button>
          </div>
        </div>

        {/* Área da transcrição ao vivo / edição */}
        <div className="mt-3 rounded-xl border border-[var(--vn-border)] bg-[var(--vn-card)] px-3.5 py-2.5">
          {renderThumbnailStrip()}

          {isEditingVoiceDraft ? (
            <>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <span className="text-xs text-[var(--vn-muted)]">
                  Edite o texto antes de salvar
                </span>
                <button
                  type="button"
                  onClick={onFinishEditVoiceDraft}
                  style={{ color: 'var(--vn-accent)' }}
                  className="text-xs font-medium transition-opacity duration-150 hover:opacity-80"
                >
                  Concluir edição
                </button>
              </div>
              <textarea
                ref={voiceEditTextareaRef}
                rows={3}
                value={draftText}
                onChange={(event) => onChangeDraftText(event.target.value)}
                onPaste={onComposerPaste}
                placeholder="Corrija o texto transcrito antes de salvar..."
                className="vn-scroll w-full resize-none bg-transparent text-sm leading-relaxed text-[var(--vn-text)] placeholder:text-[var(--vn-muted)] placeholder:opacity-70 focus:outline-none"
              />
            </>
          ) : (
            <div
              ref={voiceScrollRef}
              onClick={onRequestEditVoiceDraft}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  onRequestEditVoiceDraft();
                }
              }}
              role="button"
              tabIndex={0}
              aria-label="Clique para pausar e editar o texto transcrito"
              className="vn-scroll max-h-28 min-h-[28px] cursor-text overflow-y-auto rounded-md text-sm leading-relaxed transition-colors duration-150 hover:bg-[var(--vn-surface-alt)]"
            >
              {hasVoiceText ? (
                <p className="break-words">
                  {finalText && (
                    <span className="text-[var(--vn-text)]">{finalText}</span>
                  )}
                  {finalText && interimText && ' '}
                  {interimText && (
                    <span className="italic text-[var(--vn-muted)]">
                      {interimText}
                    </span>
                  )}
                </p>
              ) : (
                <p className="text-sm italic text-[var(--vn-muted)] opacity-80">
                  {!isSpeechSupported
                    ? 'Reconhecimento de voz requer Chrome, Brave ou Edge.'
                    : isPaused
                      ? 'Gravação pausada. Clique aqui para digitar ou retome para falar.'
                      : 'Fale agora para transcrever ao vivo... (clique aqui se quiser editar)'}
                </p>
              )}
            </div>
          )}

          <div className="mt-2 flex items-center justify-between border-t border-[var(--vn-border-subtle)] pt-2">
            <button
              type="button"
              onClick={() => onOpenImagePicker(true)}
              className="inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-xs font-medium text-[var(--vn-muted)] transition-colors duration-150 hover:bg-[var(--vn-surface-alt)] hover:text-[var(--vn-text)] whitespace-nowrap shrink-0"
            >
              <ImageIcon className="h-3.5 w-3.5" />
              <span>Anexar foto</span>
            </button>

            <span className="text-[11px] text-[var(--vn-muted)] hidden sm:inline">
              Ctrl+Enter para salvar · Esc para descartar
            </span>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label="Criar nova nota"
      style={{
        borderRadius: `${appearance.composerRadius}px`,
        backgroundColor: 'var(--vn-input-bg)',
      }}
      className="border border-[var(--vn-border)] px-3.5 pt-3 pb-2.5 transition-colors duration-150 focus-within:border-[var(--vn-accent)]"
    >
      {renderThumbnailStrip()}

      <label htmlFor="voznota-composer-input" className="sr-only">
        Escrever nova nota ou colar foto
      </label>
      <textarea
        ref={composerInputRef}
        id="voznota-composer-input"
        rows={1}
        value={draftText}
        onChange={(event) => onChangeDraftText(event.target.value)}
        onKeyDown={onComposerKeyDown}
        onPaste={onComposerPaste}
        placeholder="Escreva uma nota rápida, cole foto (Ctrl+V) ou use #tag..."
        style={{
          minHeight: `${Math.max(38, appearance.composerMinHeight - 10)}px`,
          fontSize: `${appearance.composerFontSize}px`,
        }}
        className="vn-scroll max-h-40 w-full resize-none bg-transparent leading-relaxed text-[var(--vn-text)] placeholder:text-[var(--vn-muted)] placeholder:opacity-70 focus:outline-none"
      />

      {/* Barra de ações compacta logo abaixo do campo — tudo à mão */}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--vn-border-subtle)] pt-2">
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onPointerDown={onMicPointerDown}
            onClick={onMicClick}
            aria-label="Iniciar nota por voz (toque para gravar ou segure)"
            title={
              !isSpeechSupported
                ? 'Reconhecimento de voz requer Chrome, Brave ou Edge'
                : 'Gravar voz (Alt+R) — clique ou segure e solte'
            }
            style={{
              backgroundColor: 'var(--vn-accent-soft)',
              color: 'var(--vn-accent)',
            }}
            className="inline-flex h-8 touch-none select-none items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition-opacity duration-150 hover:opacity-90 active:scale-95 whitespace-nowrap shrink-0"
          >
            <MicIcon className="h-3.5 w-3.5" />
            <span>Gravar</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenImagePicker(hasTextDraft)}
            aria-label="Adicionar foto do dispositivo"
            title="Adicionar foto"
            className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-[var(--vn-muted)] transition-colors duration-150 hover:bg-[var(--vn-surface-alt)] hover:text-[var(--vn-text)] whitespace-nowrap shrink-0"
          >
            <ImageIcon className="h-3.5 w-3.5" />
            <span>Foto</span>
          </button>

          <button
            type="button"
            onClick={onPasteFromButton}
            aria-label="Colar texto ou foto da área de transferência"
            title="Colar (Ctrl+V)"
            className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-[var(--vn-muted)] transition-colors duration-150 hover:bg-[var(--vn-surface-alt)] hover:text-[var(--vn-text)] whitespace-nowrap shrink-0"
          >
            <ClipboardIcon className="h-3.5 w-3.5" />
            <span>Colar</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onSaveTextNote}
          disabled={!hasTextDraft}
          aria-label="Salvar nota"
          title="Salvar nota (Enter)"
          style={{
            backgroundColor: 'var(--vn-accent)',
            color: 'var(--vn-accent-ink)',
          }}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold transition-opacity duration-150 hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap shrink-0"
        >
          <CheckIcon className="h-3.5 w-3.5 stroke-[2.25]" />
          <span>Salvar</span>
        </button>
      </div>
    </section>
  );
}
