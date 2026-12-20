import { useEffect, useRef, useState } from 'react';
import { AppearanceSettings, NoteImage } from '../types/note';
import { copyImageToClipboard } from '../utils/images';
import { hasChecklist, toggleTextAsChecklist } from '../utils/checklist';
import { AudioWaveform } from './AudioWaveform';
import {
  CheckIcon,
  ChecklistIcon,
  ClipboardIcon,
  CloseIcon,
  CopyIcon,
  ImageIcon,
  MicIcon,
  PauseIcon,
  PlayIcon,
  ScissorsIcon,
  SendIcon,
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
  isWakeWordStandby?: boolean;
  wakeWordPhrase?: string;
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
  onNotify?: (message: string) => void;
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
  isWakeWordStandby = false,
  wakeWordPhrase = 'nova nota',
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
  onNotify,
}: QuickCaptureDockProps) {
  const voiceScrollRef = useRef<HTMLDivElement>(null);
  const voiceEditTextareaRef = useRef<HTMLTextAreaElement>(null);
  const copiedImageTimerRef = useRef<number | null>(null);
  const [copiedImageId, setCopiedImageId] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (copiedImageTimerRef.current !== null) {
        window.clearTimeout(copiedImageTimerRef.current);
      }
    };
  }, []);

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

  // Ajusta automaticamente a altura da caixa de texto ao digitar várias linhas
  useEffect(() => {
    const el = composerInputRef.current;
    if (!el || showVoiceMode) {
      return;
    }
    el.style.height = 'auto';
    const nextHeight = Math.min(144, Math.max(24, el.scrollHeight));
    el.style.height = `${nextHeight}px`;
  }, [composerInputRef, draftText, showVoiceMode]);

  const hasImages = draftImages.length > 0;
  const hasDraftChecklist = hasChecklist(draftText);
  const hasTextDraft = draftText.trim().length > 0 || hasImages;
  const hasVoiceText = Boolean(finalText.trim() || interimText.trim());
  const canSaveVoice = isEditingVoiceDraft
    ? Boolean(draftText.trim()) || hasImages
    : hasVoiceText || hasImages;

  const handleToggleDraftChecklist = () => {
    const next = toggleTextAsChecklist(draftText);
    onChangeDraftText(next);
    window.setTimeout(() => {
      const el = composerInputRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(next.length, next.length);
      }
    }, 0);
  };

  const handleCopyDraftImage = async (
    event: React.MouseEvent,
    image: NoteImage,
  ) => {
    event.stopPropagation();
    const result = await copyImageToClipboard(image.dataUrl);
    if (result === 'unsupported') {
      onNotify?.('Seu navegador não permite copiar imagens automaticamente.');
      return;
    }
    if (result === 'denied') {
      onNotify?.('Não foi possível copiar a foto para a área de transferência.');
      return;
    }
    setCopiedImageId(image.id);
    if (copiedImageTimerRef.current !== null) {
      window.clearTimeout(copiedImageTimerRef.current);
    }
    copiedImageTimerRef.current = window.setTimeout(() => {
      setCopiedImageId(null);
      copiedImageTimerRef.current = null;
    }, 1800);
    onNotify?.('Foto copiada.');
  };

  const handleCutDraftImage = async (
    event: React.MouseEvent,
    image: NoteImage,
  ) => {
    event.stopPropagation();
    const result = await copyImageToClipboard(image.dataUrl);
    if (result === 'unsupported') {
      onNotify?.('Seu navegador não permite recortar imagens automaticamente.');
      return;
    }
    if (result === 'denied') {
      onNotify?.('Não foi possível recortar a foto. Ela foi mantida no rascunho.');
      return;
    }
    onRemoveDraftImage(image.id);
    onNotify?.('Foto recortada para a área de transferência.');
  };

  const renderThumbnailStrip = () => {
    if (!hasImages) {
      return null;
    }

    return (
      <div className="flex flex-wrap gap-2 px-3 pt-2.5 pb-1 sm:px-4">
        {draftImages.map((image) => (
          <div
            key={image.id}
            className="group relative h-[72px] w-[96px] overflow-hidden rounded-xl border border-[var(--vn-border-subtle)] bg-[var(--vn-card)]"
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
            <div className="absolute top-1 right-1 flex items-center gap-0.5">
              <button
                type="button"
                onClick={(event) => void handleCopyDraftImage(event, image)}
                aria-label="Copiar foto"
                title="Copiar foto"
                className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full bg-black/75 text-white transition-colors duration-150 hover:bg-[var(--vn-accent)] hover:text-[var(--vn-accent-ink)]"
              >
                {copiedImageId === image.id ? (
                  <CheckIcon className="h-3 w-3" />
                ) : (
                  <CopyIcon className="h-3 w-3" />
                )}
              </button>
              <button
                type="button"
                onClick={(event) => void handleCutDraftImage(event, image)}
                aria-label="Recortar foto"
                title="Recortar foto"
                className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full bg-black/75 text-white transition-colors duration-150 hover:bg-[var(--vn-accent)] hover:text-[var(--vn-accent-ink)]"
              >
                <ScissorsIcon className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  onRemoveDraftImage(image.id);
                }}
                aria-label="Remover foto do rascunho"
                title="Remover foto"
                className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full bg-black/75 text-white transition-colors duration-150 hover:bg-[#E05252]"
              >
                <CloseIcon className="h-3 w-3" />
              </button>
            </div>
          </div>
        ))}
      </div>
    );
  };

  const inlineIconBtnClass =
    'flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-[var(--vn-muted)] transition-[background-color,color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[var(--vn-surface-alt)] hover:text-[var(--vn-text)]';

  const dockWidthStyle: React.CSSProperties = {
    maxWidth: `${appearance.composerWidthPercent}%`,
    marginInline: 'auto',
  };
  const dockPaddingStyle: React.CSSProperties = {
    ...dockWidthStyle,
    paddingTop: `${appearance.bottomBarPaddingY}px`,
    paddingBottom: `max(${appearance.bottomBarPaddingY}px, env(safe-area-inset-bottom))`,
  };
  const composerPillStyle: React.CSSProperties = {
    backgroundColor: 'var(--vn-input-bg)',
    borderRadius: `${appearance.composerRadius}px`,
    minHeight: `${appearance.composerMinHeight}px`,
  };
  const actionButtonSize = appearance.micButtonSize;
  const actionButtonStyle: React.CSSProperties = {
    width: `${actionButtonSize}px`,
    height: `${actionButtonSize}px`,
  };
  const actionIconPx = Math.round(
    Math.min(28, Math.max(16, actionButtonSize * 0.44)),
  );
  const voicePreviewRadius = Math.min(24, Math.max(6, appearance.composerRadius));

  if (showVoiceMode) {
    return (
      <section
        aria-label="Gravação e transcrição de voz"
        aria-live={isRecording ? 'polite' : 'off'}
        className="vn-animate-fade-up w-full border-t border-[var(--vn-border-subtle)] bg-[var(--vn-bg)]"
      >
        {/* Prévia da transcrição ao vivo ou edição */}
        <div
          style={dockWidthStyle}
          className="w-full px-3 pt-2.5 pb-1 sm:px-4"
        >
          {hasImages && (
            <div className="mb-2">
              {renderThumbnailStrip()}
            </div>
          )}

          {isEditingVoiceDraft ? (
            <div
              style={{
                backgroundColor: 'var(--vn-input-bg)',
                borderRadius: `${voicePreviewRadius}px`,
              }}
              className="px-3.5 py-2.5"
            >
              <div className="mb-1 flex items-center justify-between gap-2">
                <span className="text-[13px] font-medium text-[var(--vn-muted)]">
                  Edite antes de enviar
                </span>
                <button
                  type="button"
                  onClick={onFinishEditVoiceDraft}
                  style={{ color: 'var(--vn-accent)' }}
                  className="shrink-0 cursor-pointer text-[13px] font-semibold transition-opacity duration-150 hover:opacity-80 whitespace-nowrap"
                >
                  Concluir
                </button>
              </div>
              <textarea
                ref={voiceEditTextareaRef}
                rows={3}
                value={draftText}
                onChange={(event) => onChangeDraftText(event.target.value)}
                onPaste={onComposerPaste}
                placeholder="Corrija o texto transcrito..."
                style={{ fontSize: `${appearance.composerFontSize}px` }}
                className="vn-scroll w-full resize-none bg-transparent leading-relaxed text-[var(--vn-text)] placeholder:text-[var(--vn-muted)] placeholder:opacity-70 focus:outline-none"
              />
            </div>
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
              aria-label="Toque para pausar e editar o texto transcrito"
              style={{
                backgroundColor: 'var(--vn-input-bg)',
                borderRadius: `${voicePreviewRadius}px`,
              }}
              className="vn-scroll max-h-28 min-h-[34px] w-full cursor-text overflow-y-auto px-3.5 py-2 text-[14px] leading-relaxed transition-opacity duration-150 hover:opacity-95"
            >
              {hasVoiceText ? (
                <p className="whitespace-pre-wrap break-words">
                  {finalText && (
                    <span className="text-[var(--vn-text)]">{finalText}</span>
                  )}
                  {finalText &&
                    interimText &&
                    !/[\s(\n]$/.test(finalText) &&
                    !/^[,.;:!?\)\n]/.test(interimText) &&
                    ' '}
                  {interimText && (
                    <span className="italic text-[var(--vn-muted)]">
                      {interimText}
                    </span>
                  )}
                </p>
              ) : (
                <p className="text-[14px] text-[var(--vn-muted)] opacity-85">
                  {!isSpeechSupported
                    ? 'Reconhecimento de voz requer Chrome, Brave ou Edge.'
                    : isPaused
                      ? 'Gravação pausada. Toque aqui para editar ou retome.'
                      : 'Ouvindo... toque aqui para editar o texto.'}
                </p>
              )}
            </div>
          )}
        </div>

        {/* Linha de gravação estilo WhatsApp */}
        <div
          style={dockPaddingStyle}
          className="flex w-full items-center gap-2 px-2.5 sm:gap-2.5 sm:px-4"
        >
          <button
            type="button"
            onClick={onDiscardVoiceNote}
            aria-label="Descartar gravação"
            title="Descartar (Esc)"
            className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-[var(--vn-muted)] transition-[background-color,color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#E05252]/15 hover:text-[#E05252]"
          >
            <TrashIcon className="h-5 w-5" />
          </button>

          <div
            style={composerPillStyle}
            className="flex min-w-0 flex-1 items-center gap-2.5 pl-3.5 pr-2"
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
            <span className="shrink-0 text-[15px] font-medium text-[var(--vn-text)] tabular-nums">
              {formatTimer(elapsedSec)}
            </span>

            <div className="min-w-0 flex-1 px-1">
              {isVoiceSessionActive && (
                <AudioWaveform
                  levels={levels}
                  isPaused={isPaused}
                  activeColor="#F25F5C"
                />
              )}
            </div>

            <button
              type="button"
              onClick={() => onOpenImagePicker(true)}
              aria-label="Anexar foto"
              title="Anexar foto"
              className={inlineIconBtnClass}
            >
              <ImageIcon className="h-5 w-5" />
            </button>
          </div>

          {isVoiceSessionActive && (
            <button
              type="button"
              onClick={onTogglePause}
              aria-label={isPaused ? 'Retomar gravação' : 'Pausar gravação'}
              title={isPaused ? 'Retomar' : 'Pausar'}
              className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[var(--vn-card)] text-[#F25F5C] transition-[background-color,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#E05252]/15 active:scale-95"
            >
              {isPaused ? (
                <PlayIcon className="h-5 w-5 translate-x-[1px]" />
              ) : (
                <PauseIcon className="h-5 w-5" />
              )}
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
                    ...actionButtonStyle,
                    backgroundColor: 'var(--vn-accent)',
                    color: 'var(--vn-accent-ink)',
                  }
                : {
                    ...actionButtonStyle,
                    backgroundColor: 'var(--vn-input-bg)',
                  }
            }
            className={`flex shrink-0 items-center justify-center rounded-full transition-[transform,opacity,background-color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              canSaveVoice
                ? 'cursor-pointer shadow-[0_2px_8px_rgba(0,0,0,0.28)] hover:brightness-105 active:scale-95'
                : 'cursor-not-allowed text-[var(--vn-muted)] opacity-50'
            }`}
          >
            <SendIcon
              style={{ width: `${actionIconPx}px`, height: `${actionIconPx}px` }}
              className="translate-x-[1px]"
            />
          </button>
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label="Criar nova nota"
      className="w-full bg-[var(--vn-bg)]"
    >
      <div style={dockWidthStyle} className="w-full">
        {renderThumbnailStrip()}
      </div>

      {/* Barra estilo WhatsApp: pílula de texto à esquerda + botão redondo de destaque à direita */}
      <div
        style={dockPaddingStyle}
        className="flex w-full items-end gap-2 px-2.5 sm:gap-2.5 sm:px-4"
      >
        <div
          style={composerPillStyle}
          className="flex min-w-0 flex-1 items-end gap-1 py-1.5 pl-4 pr-1.5 shadow-[0_1px_2px_rgba(0,0,0,0.22)] transition-[box-shadow,background-color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] focus-within:ring-1 focus-within:ring-[var(--vn-border)]"
        >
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
            placeholder={
              isWakeWordStandby
                ? `Diga "${wakeWordPhrase}" ou escreva...`
                : 'Nota ou mensagem...'
            }
            style={{
              fontSize: `${appearance.composerFontSize}px`,
            }}
            className="vn-scroll my-auto max-h-36 min-h-[24px] w-full resize-none bg-transparent py-1 leading-[1.35] text-[var(--vn-text)] placeholder:text-[var(--vn-muted)] placeholder:opacity-75 focus:outline-none"
          />

          <div className="flex shrink-0 items-center gap-0.5 self-end">
            <button
              type="button"
              onClick={handleToggleDraftChecklist}
              aria-pressed={hasDraftChecklist}
              aria-label={
                hasDraftChecklist
                  ? 'Converter em texto simples'
                  : 'Criar checklist'
              }
              title={
                hasDraftChecklist
                  ? 'Converter em texto simples'
                  : 'Criar checklist (Shift+Enter adiciona item)'
              }
              style={
                hasDraftChecklist
                  ? {
                      backgroundColor: 'var(--vn-accent-soft)',
                      color: 'var(--vn-accent)',
                    }
                  : undefined
              }
              className={`flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full transition-[background-color,color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                hasDraftChecklist
                  ? ''
                  : 'text-[var(--vn-muted)] hover:bg-[var(--vn-surface-alt)] hover:text-[var(--vn-text)]'
              }`}
            >
              <ChecklistIcon className="h-[19px] w-[19px]" />
            </button>
            <button
              type="button"
              onClick={onPasteFromButton}
              aria-label="Colar texto ou foto"
              title="Colar (Ctrl+V)"
              className={inlineIconBtnClass}
            >
              <ClipboardIcon className="h-[19px] w-[19px]" />
            </button>
            <button
              type="button"
              onClick={() => onOpenImagePicker(hasTextDraft)}
              aria-label="Adicionar foto"
              title="Adicionar foto"
              className={inlineIconBtnClass}
            >
              <ImageIcon className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Botão circular de ação estilo WhatsApp: microfone vazio -> enviar com texto/foto */}
        {hasTextDraft ? (
          <button
            type="button"
            onClick={onSaveTextNote}
            aria-label="Salvar nota"
            title="Salvar nota (Enter)"
            style={{
              ...actionButtonStyle,
              backgroundColor: 'var(--vn-accent)',
              color: 'var(--vn-accent-ink)',
            }}
            className="flex shrink-0 cursor-pointer items-center justify-center rounded-full shadow-[0_2px_8px_rgba(0,0,0,0.28)] transition-[transform,filter] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:brightness-105 active:scale-95"
          >
            <SendIcon
              style={{ width: `${actionIconPx}px`, height: `${actionIconPx}px` }}
              className="translate-x-[1px]"
            />
          </button>
        ) : (
          <button
            type="button"
            onPointerDown={onMicPointerDown}
            onClick={onMicClick}
            aria-label="Gravar nota por voz"
            title={
              !isSpeechSupported
                ? 'Reconhecimento de voz requer Chrome, Brave ou Edge'
                : isWakeWordStandby
                  ? `Gravar voz (toque ou diga "${wakeWordPhrase}")`
                  : 'Gravar voz (toque ou segure)'
            }
            style={{
              ...actionButtonStyle,
              backgroundColor: 'var(--vn-accent)',
              color: 'var(--vn-accent-ink)',
            }}
            className={`flex shrink-0 cursor-pointer touch-none select-none items-center justify-center rounded-full shadow-[0_2px_8px_rgba(0,0,0,0.28)] transition-[transform,filter,box-shadow] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:brightness-105 active:scale-95 ${
              isWakeWordStandby
                ? 'ring-3 ring-[var(--vn-accent)]/30'
                : ''
            }`}
          >
            <MicIcon
              style={{
                width: `${Math.min(28, actionIconPx + 2)}px`,
                height: `${Math.min(28, actionIconPx + 2)}px`,
              }}
              className="stroke-[2]"
            />
          </button>
        )}
      </div>
    </section>
  );
}
