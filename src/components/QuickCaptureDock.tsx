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

  const keyBaseClass =
    'inline-flex h-11 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold whitespace-nowrap transition-[transform,background-color,border-color,color,box-shadow] duration-150 sm:h-12 sm:gap-2 sm:px-5 sm:text-[13px] active:translate-y-[2px]';

  const neutralKeyClass = `${keyBaseClass} border-[var(--vn-border)] bg-[var(--vn-card)] text-[var(--vn-text)] shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_3px_0_rgba(0,0,0,0.38)] hover:bg-[var(--vn-card-hover)] hover:border-[var(--vn-muted)]/60 active:shadow-[inset_0_1px_2px_rgba(0,0,0,0.25),0_1px_0_rgba(0,0,0,0.35)]`;

  const dangerKeyClass = `${keyBaseClass} border-[var(--vn-border)] bg-[var(--vn-card)] text-[var(--vn-text)] shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_3px_0_rgba(0,0,0,0.38)] hover:border-[#E05252]/70 hover:bg-[#3B1E20] hover:text-[#FF9E9E] active:shadow-[inset_0_1px_2px_rgba(0,0,0,0.25),0_1px_0_rgba(0,0,0,0.35)]`;

  if (showVoiceMode) {
    const statusLabel = isEditingVoiceDraft
      ? 'Editando'
      : isRecording
        ? 'Gravando'
        : isPaused
          ? 'Pausado'
          : 'Rascunho';

    return (
      <section
        aria-label="Gravação e transcrição de voz"
        aria-live={isRecording ? 'polite' : 'off'}
        style={{
          background:
            'linear-gradient(180deg, color-mix(in srgb, var(--vn-card) 85%, var(--vn-tabbar-bg)) 0%, var(--vn-tabbar-bg) 100%)',
          boxShadow: isRecording ? 'inset 0 2px 0 #E05252' : undefined,
        }}
        className="vn-animate-fade-up w-full transition-colors duration-150"
      >
        {/* Visor de transcrição ao vivo / edição em largura total */}
        <div className="w-full px-4 pt-3.5 pb-2.5 sm:px-6">
          {renderThumbnailStrip()}

          {isEditingVoiceDraft ? (
            <>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[var(--vn-muted)]">
                  Edite o texto antes de salvar
                </span>
                <button
                  type="button"
                  onClick={onFinishEditVoiceDraft}
                  style={{ color: 'var(--vn-accent)' }}
                  className="text-xs font-semibold transition-opacity duration-150 hover:opacity-80 whitespace-nowrap shrink-0"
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
              className="vn-scroll max-h-28 min-h-[30px] w-full cursor-text overflow-y-auto rounded-md text-sm leading-relaxed transition-colors duration-150 hover:bg-[var(--vn-surface-alt)]"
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
                <p className="text-sm italic text-[var(--vn-muted)] opacity-85">
                  {!isSpeechSupported
                    ? 'Reconhecimento de voz requer Chrome, Brave ou Edge.'
                    : isPaused
                      ? 'Gravação pausada. Clique aqui para digitar ou retome para falar.'
                      : 'Fale agora para transcrever ao vivo... (clique aqui para editar)'}
                </p>
              )}
            </div>
          )}
        </div>

        {/* Visor digital de cronômetro + medidor de ondas em largura total */}
        <div className="flex w-full items-center gap-3.5 border-t border-[var(--vn-border-subtle)] bg-[var(--vn-bg)]/55 px-4 py-2 sm:px-6">
          <div
            className="flex shrink-0 items-center gap-2.5 rounded-lg border border-[var(--vn-border)] bg-[var(--vn-bg)] px-3 py-1.5 shadow-[inset_0_2px_4px_rgba(0,0,0,0.45)]"
            role="timer"
            aria-live="off"
            aria-label={`Tempo gravado ${formatTimer(elapsedSec)}`}
          >
            <span
              aria-hidden="true"
              className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                isRecording
                  ? 'bg-[#F25F5C] shadow-[0_0_8px_#F25F5C] animate-pulse'
                  : 'bg-[var(--vn-muted)] opacity-55'
              }`}
            />
            <span className="text-xs font-semibold text-[var(--vn-muted)] whitespace-nowrap">
              {statusLabel}
            </span>
            <span className="font-mono text-base font-bold tracking-wider text-[var(--vn-text)] tabular-nums">
              {formatTimer(elapsedSec)}
            </span>
          </div>

          {isVoiceSessionActive && (
            <div className="min-w-0 flex-1">
              <AudioWaveform
                levels={levels}
                isPaused={isPaused}
                activeColor="#F25F5C"
              />
            </div>
          )}
        </div>

        {/* Console tátil de transporte do gravador */}
        <div className="flex w-full items-center justify-center gap-2 border-t border-[var(--vn-border-subtle)] px-3 pt-3 pb-3.5 sm:gap-4 sm:px-6">
          <button
            type="button"
            onClick={onDiscardVoiceNote}
            aria-label="Descartar gravação"
            title="Descartar gravação (Esc)"
            className={dangerKeyClass}
          >
            <TrashIcon className="h-[18px] w-[18px]" />
            <span className="hidden sm:inline">Descartar</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenImagePicker(true)}
            aria-label="Anexar foto"
            title="Anexar foto"
            className={neutralKeyClass}
          >
            <ImageIcon className="h-[18px] w-[18px]" />
            <span className="hidden sm:inline">Foto</span>
          </button>

          {isVoiceSessionActive && (
            <button
              type="button"
              onClick={onTogglePause}
              aria-label={isPaused ? 'Retomar gravação' : 'Pausar gravação'}
              title={isPaused ? 'Retomar gravação' : 'Pausar gravação'}
              className="group flex h-14 w-14 shrink-0 cursor-pointer items-center justify-center rounded-full border-2 border-[#E05252]/65 bg-[var(--vn-bg)] p-[5px] shadow-[inset_0_2px_6px_rgba(0,0,0,0.55),0_2px_12px_rgba(224,82,82,0.22)] transition-transform duration-150 hover:border-[#F25F5C] sm:h-16 sm:w-16"
            >
              <span
                className={`flex h-full w-full items-center justify-center rounded-full transition-[transform,box-shadow,background-color] duration-150 group-active:translate-y-[2px] ${
                  isRecording
                    ? 'bg-gradient-to-b from-[#F25F5C] to-[#C82828] text-white shadow-[inset_0_1px_1px_rgba(255,255,255,0.35),0_3px_0_#7F1D1D,0_6px_16px_rgba(224,82,82,0.38)] group-hover:from-[#FA6B68] group-hover:to-[#D42F2F] group-active:shadow-[inset_0_1px_2px_rgba(0,0,0,0.3),0_1px_0_#7F1D1D]'
                    : 'bg-[var(--vn-card)] text-[#F25F5C] shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_3px_0_rgba(0,0,0,0.45)] group-hover:bg-[#E05252]/15 group-active:shadow-[inset_0_1px_2px_rgba(0,0,0,0.35),0_1px_0_rgba(0,0,0,0.4)]'
                }`}
              >
                {isPaused ? (
                  <PlayIcon className="h-6 w-6 translate-x-[1px]" />
                ) : (
                  <PauseIcon className="h-6 w-6" />
                )}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={onSaveVoiceNote}
            disabled={!canSaveVoice}
            aria-label="Salvar nota de voz"
            title="Salvar nota (Ctrl+Enter)"
            style={
              canSaveVoice
                ? {
                    backgroundColor: 'var(--vn-accent)',
                    color: 'var(--vn-accent-ink)',
                    borderColor: 'color-mix(in srgb, var(--vn-accent) 70%, #ffffff)',
                    boxShadow:
                      'inset 0 1px 0 rgba(255,255,255,0.28), 0 3px 0 color-mix(in srgb, var(--vn-accent) 52%, #000000), 0 6px 14px color-mix(in srgb, var(--vn-accent) 28%, transparent)',
                  }
                : undefined
            }
            className={
              canSaveVoice
                ? `${keyBaseClass} hover:brightness-105 active:shadow-[inset_0_1px_2px_rgba(0,0,0,0.25),0_1px_0_rgba(0,0,0,0.35)]`
                : `${keyBaseClass} cursor-not-allowed border-[var(--vn-border)] bg-[var(--vn-card)]/60 text-[var(--vn-muted)] opacity-55 shadow-[inset_0_1px_0_rgba(255,255,255,0.03)]`
            }
          >
            <CheckIcon className="h-[18px] w-[18px] stroke-[2.5]" />
            <span>Salvar</span>
          </button>
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label="Criar nova nota"
      style={{
        background:
          'linear-gradient(180deg, color-mix(in srgb, var(--vn-card) 75%, var(--vn-tabbar-bg)) 0%, var(--vn-tabbar-bg) 100%)',
      }}
      className="w-full"
    >
      <div className="w-full px-4 pt-3.5 pb-2.5 sm:px-6">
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
          className="vn-scroll max-h-40 w-full resize-none bg-transparent leading-relaxed text-[var(--vn-text)] placeholder:text-[var(--vn-muted)] placeholder:opacity-75 focus:outline-none"
        />
      </div>

      {/* Console tátil do gravador: botões encorpados em volta do disparador central */}
      <div className="flex w-full items-center justify-center gap-2 border-t border-[var(--vn-border-subtle)] px-3 pt-3 pb-3.5 sm:gap-4 sm:px-6">
        <button
          type="button"
          onClick={() => onOpenImagePicker(hasTextDraft)}
          aria-label="Adicionar foto do dispositivo"
          title="Adicionar foto"
          className={neutralKeyClass}
        >
          <ImageIcon className="h-[18px] w-[18px]" />
          <span>Foto</span>
        </button>

        <button
          type="button"
          onClick={onPasteFromButton}
          aria-label="Colar texto ou foto da área de transferência"
          title="Colar (Ctrl+V)"
          className={neutralKeyClass}
        >
          <ClipboardIcon className="h-[18px] w-[18px]" />
          <span>Colar</span>
        </button>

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
          className="group flex h-14 w-14 shrink-0 cursor-pointer touch-none select-none items-center justify-center rounded-full border-2 border-[#E05252]/65 bg-[var(--vn-bg)] p-[5px] shadow-[inset_0_2px_6px_rgba(0,0,0,0.55),0_2px_12px_rgba(224,82,82,0.22)] transition-transform duration-150 hover:border-[#F25F5C] sm:h-16 sm:w-16"
        >
          <span className="flex h-full w-full items-center justify-center rounded-full bg-gradient-to-b from-[#F25F5C] to-[#C82828] text-white shadow-[inset_0_1px_1px_rgba(255,255,255,0.35),0_3px_0_#7F1D1D,0_6px_16px_rgba(224,82,82,0.4)] transition-[transform,box-shadow,background-color] duration-150 group-hover:from-[#FA6B68] group-hover:to-[#D42F2F] group-active:translate-y-[2px] group-active:shadow-[inset_0_1px_2px_rgba(0,0,0,0.3),0_1px_0_#7F1D1D]">
            <MicIcon className="h-6 w-6 stroke-[2.1]" />
          </span>
        </button>

        <button
          type="button"
          onClick={onSaveTextNote}
          disabled={!hasTextDraft}
          aria-label="Salvar nota"
          title="Salvar nota (Enter)"
          style={
            hasTextDraft
              ? {
                  backgroundColor: 'var(--vn-accent)',
                  color: 'var(--vn-accent-ink)',
                  borderColor:
                    'color-mix(in srgb, var(--vn-accent) 70%, #ffffff)',
                  boxShadow:
                    'inset 0 1px 0 rgba(255,255,255,0.28), 0 3px 0 color-mix(in srgb, var(--vn-accent) 52%, #000000), 0 6px 14px color-mix(in srgb, var(--vn-accent) 28%, transparent)',
                }
              : undefined
          }
          className={
            hasTextDraft
              ? `${keyBaseClass} hover:brightness-105 active:shadow-[inset_0_1px_2px_rgba(0,0,0,0.25),0_1px_0_rgba(0,0,0,0.35)]`
              : `${keyBaseClass} cursor-not-allowed border-[var(--vn-border)] bg-[var(--vn-card)]/60 text-[var(--vn-muted)] opacity-55 shadow-[inset_0_1px_0_rgba(255,255,255,0.03)]`
          }
        >
          <CheckIcon className="h-[18px] w-[18px] stroke-[2.5]" />
          <span>Salvar</span>
        </button>
      </div>
    </section>
  );
}
