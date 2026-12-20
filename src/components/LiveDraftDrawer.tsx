import { useEffect, useRef } from 'react';
import { NoteImage } from '../types/note';
import { CheckIcon, CloseIcon, ImageIcon } from './Icons';

interface LiveDraftDrawerProps {
  mode: 'hidden' | 'voice' | 'text';
  isRecording: boolean;
  isPaused: boolean;
  isSupported: boolean;
  isEditing: boolean;
  showInlineActions: boolean;
  finalText: string;
  interimText: string;
  editDraft: string;
  draftImages: NoteImage[];
  onRequestEdit: () => void;
  onChangeEditDraft: (value: string) => void;
  onFinishEdit: () => void;
  onAddImages: () => void;
  onRemoveImage: (imageId: string) => void;
  onPreviewImage: (image: NoteImage) => void;
  onCancel: () => void;
  onSave: () => void;
}

export function LiveDraftDrawer({
  mode,
  isRecording,
  isPaused,
  isSupported,
  isEditing,
  showInlineActions,
  finalText,
  interimText,
  editDraft,
  draftImages,
  onRequestEdit,
  onChangeEditDraft,
  onFinishEdit,
  onAddImages,
  onRemoveImage,
  onPreviewImage,
  onCancel,
  onSave,
}: LiveDraftDrawerProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Rolagem automática acompanhando o final do texto durante a transcrição ao vivo
  useEffect(() => {
    if (mode === 'voice' && !isEditing && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [mode, isEditing, finalText, interimText]);

  // Foco automático no textarea quando entra em edição (ou abre nota por texto)
  useEffect(() => {
    if ((mode === 'text' || isEditing) && textareaRef.current) {
      const el = textareaRef.current;
      el.focus();
      const end = el.value.length;
      el.setSelectionRange(end, end);
    }
  }, [mode, isEditing]);

  if (mode === 'hidden') {
    return null;
  }

  const isTextMode = mode === 'text';
  const effectiveText =
    isTextMode || isEditing ? editDraft : `${finalText} ${interimText}`.trim();
  const hasImages = draftImages.length > 0;
  const hasContent = Boolean(effectiveText.trim()) || hasImages;
  const hasVoiceText = Boolean(finalText.trim() || interimText.trim());

  const statusLabel = isTextMode
    ? 'Nova nota · cole fotos com Ctrl+V'
    : isEditing
      ? 'Editando rascunho'
      : isRecording
        ? 'Ouvindo · clique no texto para corrigir'
        : isPaused
          ? 'Pausado · clique no texto para corrigir'
          : 'Gravação interrompida';

  const renderThumbnailStrip = () => {
    if (!hasImages) {
      return null;
    }

    return (
      <div className="mb-2.5 flex flex-wrap gap-2">
        {draftImages.map((image) => (
          <div
            key={image.id}
            className="group relative h-20 w-20 overflow-hidden rounded-lg border border-[#2E363E] bg-[#161A1D]"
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
              onClick={() => onRemoveImage(image.id)}
              aria-label="Remover foto do rascunho"
              title="Remover foto"
              className="absolute top-1 right-1 flex h-6 w-6 items-center justify-center rounded-full bg-black/75 text-white transition-colors duration-150 hover:bg-[#E05252]"
            >
              <CloseIcon className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
    );
  };

  return (
    <div
      className="vn-animate-fade-up shrink-0 border-t border-[#272D33] bg-[#14191C] px-4 pt-2.5 pb-2 sm:px-6 lg:px-8"
      aria-live={isRecording ? 'polite' : 'off'}
    >
      {isTextMode || isEditing ? (
        <div className="rounded-xl border border-[#2E363E] bg-[#1E2429] px-3.5 py-2.5 focus-within:border-[#19B57A]">
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <span className="truncate text-xs font-medium text-[#8B96A1]">
              {statusLabel}
            </span>
            {!isTextMode && (
              <button
                type="button"
                onClick={onFinishEdit}
                className="shrink-0 text-xs font-medium text-[#19B57A] transition-colors duration-150 hover:text-[#5EE0AC]"
              >
                Concluir edição
              </button>
            )}
          </div>

          {renderThumbnailStrip()}

          <label htmlFor="voznota-live-draft-input" className="sr-only">
            {isTextMode
              ? 'Escrever nova nota por texto'
              : 'Editar transcrição antes de salvar'}
          </label>
          <textarea
            ref={textareaRef}
            id="voznota-live-draft-input"
            rows={hasImages ? 2 : 3}
            value={editDraft}
            onChange={(event) => onChangeEditDraft(event.target.value)}
            placeholder={
              isTextMode
                ? 'Escreva uma nota ou cole uma foto (Ctrl+V)... Use #tag para organizar.'
                : 'Corrija o texto transcrito antes de salvar...'
            }
            className="vn-scroll w-full resize-none bg-transparent text-[15px] leading-relaxed text-[#ECF1F4] placeholder-[#66717C] focus:outline-none"
          />

          {showInlineActions && (
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[#272D33] pt-2">
              <button
                type="button"
                onClick={onAddImages}
                aria-label="Adicionar foto"
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#2E363E] px-3 text-xs font-medium text-[#A8B2BC] transition-colors duration-150 hover:border-[#3D4752] hover:bg-[#232A30] hover:text-[#ECF1F4] whitespace-nowrap shrink-0"
              >
                <ImageIcon className="h-3.5 w-3.5" />
                Foto
              </button>

              <div className="ml-auto flex items-center gap-2">
                <button
                  type="button"
                  onClick={onCancel}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#2E363E] px-3 text-xs font-medium text-[#8B96A1] transition-colors duration-150 hover:bg-[#232A30] hover:text-[#ECF1F4] whitespace-nowrap shrink-0"
                >
                  <CloseIcon className="h-3.5 w-3.5" />
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={onSave}
                  disabled={!hasContent}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#19B57A] px-3.5 text-xs font-semibold text-[#071A12] transition-colors duration-150 hover:bg-[#1FA875] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0"
                >
                  <CheckIcon className="h-3.5 w-3.5" />
                  Salvar
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-xl border border-[#272D33] bg-[#181E22] px-3.5 py-2.5">
          <div className="mb-1 flex items-center justify-between gap-2">
            <span className="truncate text-xs text-[#8B96A1]">
              {statusLabel}
            </span>
            {!isSupported && (
              <span className="shrink-0 text-xs text-[#E05252]">
                Navegador sem suporte
              </span>
            )}
          </div>

          {renderThumbnailStrip()}

          <div
            ref={scrollRef}
            onClick={onRequestEdit}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                onRequestEdit();
              }
            }}
            role="button"
            tabIndex={0}
            aria-label="Clique para pausar e editar o texto transcrito"
            className="vn-scroll max-h-24 min-h-[26px] cursor-text overflow-y-auto rounded-md text-[15px] leading-relaxed transition-colors duration-150 hover:bg-[#1E2429]/60"
          >
            {hasVoiceText ? (
              <p className="break-words">
                {finalText && (
                  <span className="text-[#ECF1F4]">{finalText}</span>
                )}
                {finalText && interimText && ' '}
                {interimText && (
                  <span className="italic text-[#8B96A1]">{interimText}</span>
                )}
              </p>
            ) : (
              <p className="text-sm italic text-[#66717C]">
                {isPaused
                  ? 'Gravação pausada. Clique aqui para digitar ou retome para falar.'
                  : 'Fale agora para transcrever ao vivo...'}
              </p>
            )}
          </div>

          {showInlineActions && (
            <div className="mt-2.5 flex items-center justify-end gap-2 border-t border-[#272D33] pt-2">
              <button
                type="button"
                onClick={onCancel}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#2E363E] px-3 text-xs font-medium text-[#8B96A1] transition-colors duration-150 hover:bg-[#232A30] hover:text-[#ECF1F4] whitespace-nowrap shrink-0"
              >
                <CloseIcon className="h-3.5 w-3.5" />
                Descartar
              </button>
              <button
                type="button"
                onClick={onSave}
                disabled={!hasVoiceText && !hasImages}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#19B57A] px-3 text-xs font-semibold text-[#071A12] transition-colors duration-150 hover:bg-[#1FA875] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0"
              >
                <CheckIcon className="h-3.5 w-3.5" />
                Salvar
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
