import { useEffect, useRef, useState } from 'react';
import {
  ClipboardIcon,
  CloseIcon,
  FolderIcon,
  HelpIcon,
  ImageIcon,
  MicIcon,
  SettingsIcon,
} from './Icons';

interface HelpDrawerProps {
  isOpen: boolean;
  wakeWordEnabled: boolean;
  wakeWordPhrase: string;
  onClose: () => void;
  onOpenSettings: () => void;
}

type HelpCategory = 'all' | 'voice' | 'notes' | 'tabs' | 'shortcuts';

const HELP_CATEGORIES: { id: HelpCategory; label: string }[] = [
  { id: 'all', label: 'Tudo' },
  { id: 'voice', label: 'Voz' },
  { id: 'notes', label: 'Notas e fotos' },
  { id: 'tabs', label: 'Guias' },
  { id: 'shortcuts', label: 'Atalhos' },
];

const KEYBOARD_SHORTCUTS: { keys: string; description: string }[] = [
  { keys: 'Alt + R', description: 'Iniciar, pausar ou retomar a gravação por voz' },
  { keys: 'Ctrl + Enter', description: 'Salvar a nota escrita ou gravada na hora' },
  { keys: 'Shift + Enter', description: 'Quebrar linha ao digitar na barra inferior' },
  { keys: 'Ctrl + K', description: 'Ir direto para a barra de busca' },
  { keys: 'Ctrl + V', description: 'Colar imagem da área de transferência' },
  { keys: 'Backspace', description: 'Apagar a última palavra enquanto estiver gravando' },
  { keys: 'Esc', description: 'Cancelar gravação, limpar rascunho ou fechar painéis' },
];

const VOICE_PUNCTUATION = [
  { spoken: 'novo item', result: '☐' },
  { spoken: 'vírgula', result: ',' },
  { spoken: 'ponto / ponto final', result: '.' },
  { spoken: 'interrogação', result: '?' },
  { spoken: 'exclamação', result: '!' },
  { spoken: 'dois pontos', result: ':' },
  { spoken: 'ponto e vírgula', result: ';' },
  { spoken: 'nova linha', result: '↵' },
  { spoken: 'novo parágrafo', result: '¶' },
];

export function HelpDrawer({
  isOpen,
  wakeWordEnabled,
  wakeWordPhrase,
  onClose,
  onOpenSettings,
}: HelpDrawerProps) {
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const touchStartRef = useRef<{
    x: number;
    y: number;
    time: number;
    lastOffsetX: number;
    locked: 'horizontal' | 'vertical' | null;
  } | null>(null);

  const [category, setCategory] = useState<HelpCategory>('all');
  const [swipeOffsetX, setSwipeOffsetX] = useState(0);
  const [isSwiping, setIsSwiping] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setSwipeOffsetX(0);
      setIsSwiping(false);
      touchStartRef.current = null;
      return;
    }

    const focusTimer = window.setTimeout(() => {
      closeButtonRef.current?.focus({ preventScroll: true });
    }, 60);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };

    const handlePointerDownOutside = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target) {
        return;
      }
      if (panelRef.current?.contains(target)) {
        return;
      }
      if (target.closest('[data-help-toggle="true"]')) {
        return;
      }
      onClose();
    };

    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('pointerdown', handlePointerDownOutside);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('pointerdown', handlePointerDownOutside);
    };
  }, [isOpen, onClose]);

  const handleTouchStart = (event: React.TouchEvent<HTMLElement>) => {
    if (!isOpen || window.innerWidth >= 768) {
      return;
    }
    const touch = event.touches[0];
    if (!touch) {
      return;
    }
    touchStartRef.current = {
      x: touch.clientX,
      y: touch.clientY,
      time: Date.now(),
      lastOffsetX: 0,
      locked: null,
    };
  };

  const handleTouchMove = (event: React.TouchEvent<HTMLElement>) => {
    const start = touchStartRef.current;
    if (!start) {
      return;
    }
    const touch = event.touches[0];
    if (!touch) {
      return;
    }
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;

    if (start.locked === null) {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) {
        return;
      }
      if (dx > 12 && dx > Math.abs(dy) * 1.4) {
        start.locked = 'horizontal';
        setIsSwiping(true);
      } else {
        start.locked = 'vertical';
        return;
      }
    }

    if (start.locked === 'horizontal') {
      const clamped = Math.max(0, dx);
      start.lastOffsetX = clamped;
      setSwipeOffsetX(clamped);
    }
  };

  const handleTouchEnd = () => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start || start.locked !== 'horizontal') {
      setIsSwiping(false);
      setSwipeOffsetX(0);
      return;
    }

    const offset = start.lastOffsetX;
    const elapsed = Math.max(1, Date.now() - start.time);
    const velocity = offset / elapsed;
    const shouldClose = offset > 85 || (velocity > 0.45 && offset > 40);

    setIsSwiping(false);
    setSwipeOffsetX(0);

    if (shouldClose) {
      onClose();
    }
  };

  const showVoice = category === 'all' || category === 'voice';
  const showNotes = category === 'all' || category === 'notes';
  const showTabs = category === 'all' || category === 'tabs';
  const showShortcuts = category === 'all' || category === 'shortcuts';
  const normalizedWakePhrase = wakeWordPhrase.trim() || 'nova nota';

  return (
    <>
      {isOpen && (
        <div
          aria-hidden="true"
          onClick={onClose}
          className="fixed inset-0 z-40 bg-transparent md:hidden"
        />
      )}

      <aside
        ref={panelRef}
        role="complementary"
        aria-labelledby="help-drawer-title"
        aria-hidden={!isOpen}
        inert={!isOpen}
        data-print-ignore="true"
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
        style={
          isSwiping
            ? {
                transform: `translateX(${swipeOffsetX}px)`,
                transition: 'none',
              }
            : undefined
        }
        className={`fixed inset-y-0 right-0 z-50 h-full w-[min(92vw,420px)] overflow-hidden bg-[var(--vn-bg)] transition-[width,transform,opacity,visibility] duration-[240ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none md:static md:z-auto md:h-full md:shrink-0 md:shadow-none ${
          isOpen
            ? 'visible translate-x-0 opacity-100 border-l border-[var(--vn-border-subtle)] shadow-[-8px_0_32px_rgba(0,0,0,0.28)] md:w-[420px]'
            : 'invisible pointer-events-none translate-x-full opacity-0 border-l-0 shadow-none md:w-0 md:translate-x-0 md:opacity-0'
        }`}
      >
        <div className="relative flex h-full w-full flex-col overflow-hidden md:w-[420px]">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-1.5 z-10 h-10 w-1 -translate-y-1/2 rounded-full bg-[var(--vn-border)] opacity-55 md:hidden"
          />

          {/* Cabeçalho */}
          <div className="shrink-0 px-5 pt-4 sm:px-6 md:pt-5">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <HelpIcon className="h-5 w-5 text-[var(--vn-accent)]" />
                <h2
                  id="help-drawer-title"
                  className="text-[20px] font-bold leading-none tracking-[-0.03em] text-[var(--vn-text)]"
                >
                  Ajuda
                </h2>
              </div>
              <button
                ref={closeButtonRef}
                type="button"
                onClick={onClose}
                aria-label="Fechar ajuda"
                className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-[var(--vn-muted)] transition-colors duration-150 hover:bg-[var(--vn-card)] hover:text-[var(--vn-text)]"
              >
                <CloseIcon className="h-4 w-4" />
              </button>
            </div>

            <p className="mt-2 text-[13px] leading-relaxed text-[var(--vn-muted)]">
              Guia rápido com tudo o que você pode fazer no VozNota.
            </p>

            {/* Filtro rápido de tópicos */}
            <div
              role="tablist"
              aria-label="Seções de ajuda"
              className="mt-3 flex flex-wrap gap-1.5 border-b border-[var(--vn-border-subtle)] pb-3"
            >
              {HELP_CATEGORIES.map((item) => {
                const active = category === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setCategory(item.id)}
                    className={`cursor-pointer rounded-lg px-2.5 py-1.5 text-[12px] font-medium transition-colors duration-150 ${
                      active
                        ? 'bg-[var(--vn-surface-alt)] text-[var(--vn-text)]'
                        : 'text-[var(--vn-muted)] hover:bg-[var(--vn-card)] hover:text-[var(--vn-text)]'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Conteúdo rolável */}
          <div className="vn-scrollbar flex-1 space-y-5 overflow-y-auto px-5 py-5 sm:px-6">
            {showVoice && (
              <section className="space-y-3">
                <div className="flex items-center gap-2">
                  <MicIcon className="h-4 w-4 shrink-0 text-[var(--vn-accent)]" />
                  <h3 className="text-[14px] font-semibold text-[var(--vn-text)]">
                    Gravação e comandos de voz
                  </h3>
                </div>

                <div className="space-y-2.5 rounded-xl border border-[var(--vn-border-subtle)] bg-[var(--vn-card)] p-3.5 text-[13px] leading-relaxed text-[var(--vn-muted)]">
                  <p>
                    <strong className="font-semibold text-[var(--vn-text)]">
                      Gravar rápido:
                    </strong>{' '}
                    toque ou segure o botão de microfone na barra inferior (ou pressione{' '}
                    <kbd className="rounded bg-[var(--vn-surface-alt)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--vn-text)]">
                      Alt+R
                    </kbd>
                    ). Você pode pausar, editar o texto antes de salvar ou continuar ditando dentro de qualquer nota já salva pelo ícone de microfone no cartão.
                  </p>

                  <p>
                    <strong className="font-semibold text-[var(--vn-text)]">
                      Palavra-chave mãos-livres:
                    </strong>{' '}
                    {wakeWordEnabled ? (
                      <>
                        diga{' '}
                        <span className="rounded bg-[var(--vn-accent-soft)] px-1.5 py-0.5 font-medium text-[var(--vn-accent)]">
                          “{normalizedWakePhrase}”
                        </span>{' '}
                        com a tela aberta para começar a gravar sem tocar em nada.
                      </>
                    ) : (
                      <>
                        você pode ativar a escuta por palavra-chave em{' '}
                        <strong className="text-[var(--vn-text)]">Ajustes → Voz</strong> (padrão:{' '}
                        <span className="text-[var(--vn-text)]">“{normalizedWakePhrase}”</span>).
                      </>
                    )}
                  </p>

                  <div className="space-y-1.5 pt-0.5">
                    <p className="text-[12px] font-semibold text-[var(--vn-text)]">
                      Comandos para encerrar a nota falando:
                    </p>
                    <div className="grid grid-cols-1 gap-1.5">
                      <div className="flex items-center justify-between gap-2 rounded-lg bg-[var(--vn-bg)] px-2.5 py-1.5 text-[12px]">
                        <span className="font-medium text-[var(--vn-accent)]">
                          “salvar nota”
                        </span>
                        <span className="text-right text-[var(--vn-muted)]">
                          Salva a nota atual
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 rounded-lg bg-[var(--vn-bg)] px-2.5 py-1.5 text-[12px]">
                        <span className="font-medium text-[var(--vn-accent)]">
                          “próxima nota”
                        </span>
                        <span className="text-right text-[var(--vn-muted)]">
                          Salva e já inicia outra
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 rounded-lg bg-[var(--vn-bg)] px-2.5 py-1.5 text-[12px]">
                        <span className="font-medium text-[var(--vn-accent)]">
                          “apagar nota”
                        </span>
                        <span className="text-right text-[var(--vn-muted)]">
                          Descarta ou apaga a nota atual
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1.5 pt-0.5">
                    <p className="text-[12px] font-semibold text-[var(--vn-text)]">
                      Pontuação falada e leitura em voz alta:
                    </p>
                    <div className="grid grid-cols-2 gap-1.5">
                      {VOICE_PUNCTUATION.map((item) => (
                        <div
                          key={item.spoken}
                          className="flex items-center justify-between gap-2 rounded-lg bg-[var(--vn-bg)] px-2 py-1 text-[11px]"
                        >
                          <span className="truncate text-[var(--vn-muted)]">
                            {item.spoken}
                          </span>
                          <span className="shrink-0 font-mono font-semibold text-[var(--vn-text)]">
                            {item.result}
                          </span>
                        </div>
                      ))}
                    </div>
                    <p className="pt-1 text-[12px]">
                      Toque no ícone de som de qualquer nota para ouvi-la em voz alta (com velocidade ajustável em Ajustes).
                    </p>
                  </div>
                </div>
              </section>
            )}

            {showNotes && (
              <section className="space-y-3">
                <div className="flex items-center gap-2">
                  <ImageIcon className="h-4 w-4 shrink-0 text-[var(--vn-accent)]" />
                  <h3 className="text-[14px] font-semibold text-[var(--vn-text)]">
                    Notas, fotos e organização
                  </h3>
                </div>

                <div className="space-y-2.5 rounded-xl border border-[var(--vn-border-subtle)] bg-[var(--vn-card)] p-3.5 text-[13px] leading-relaxed text-[var(--vn-muted)]">
                  <p>
                    <strong className="font-semibold text-[var(--vn-text)]">
                      Escrever e editar:
                    </strong>{' '}
                    digite na barra de baixo e aperte{' '}
                    <kbd className="rounded bg-[var(--vn-surface-alt)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--vn-text)]">
                      Enter
                    </kbd>{' '}
                    para salvar. Para editar uma nota pronta, basta clicar direto no texto dela; tudo salva sozinho.
                  </p>

                  <p>
                    <strong className="font-semibold text-[var(--vn-text)]">
                      Checklist clicável:
                    </strong>{' '}
                    toque no ícone de lista na barra inferior ou no cartão para transformar uma nota em caixinhas de marcar/desmarcar (ou diga{' '}
                    <span className="text-[var(--vn-accent)]">“novo item”</span>{' '}
                    enquanto grava). Toque em qualquer item para editar ou em{' '}
                    <strong className="text-[var(--vn-text)]">+ Adicionar item</strong>.
                  </p>

                  <p>
                    <strong className="font-semibold text-[var(--vn-text)]">
                      Fotos e prints:
                    </strong>{' '}
                    anexe pelo ícone de imagem, arraste fotos para dentro da janela ou cole direto com{' '}
                    <kbd className="rounded bg-[var(--vn-surface-alt)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--vn-text)]">
                      Ctrl+V
                    </kbd>{' '}
                    (ou clique direito na tela). Em cima de cada foto há botões para{' '}
                    <strong className="text-[var(--vn-text)]">Copiar</strong>,{' '}
                    <strong className="text-[var(--vn-text)]">Recortar</strong> ou remover, e um toque na imagem abre em tela cheia com download.
                  </p>

                  <p>
                    <strong className="font-semibold text-[var(--vn-text)]">
                      Organizar e selecionar várias:
                    </strong>{' '}
                    fixe notas importantes no topo, arraste pela alça lateral para reordenar, clique em{' '}
                    <span className="text-[var(--vn-accent)]">#tags</span> para filtrar, ou marque a caixinha de seleção (toque longo no celular) para{' '}
                    <strong className="text-[var(--vn-text)]">Copiar juntas</strong> ou{' '}
                    <strong className="text-[var(--vn-text)]">Juntar</strong> várias notas em uma só. Notas apagadas ou recortadas mostram{' '}
                    <strong className="text-[var(--vn-text)]">Desfazer</strong> por 5 segundos.
                  </p>
                </div>
              </section>
            )}

            {showTabs && (
              <section className="space-y-3">
                <div className="flex items-center gap-2">
                  <FolderIcon className="h-4 w-4 shrink-0 text-[var(--vn-accent)]" />
                  <h3 className="text-[14px] font-semibold text-[var(--vn-text)]">
                    Guias no topo e tela cheia
                  </h3>
                </div>

                <div className="space-y-2.5 rounded-xl border border-[var(--vn-border-subtle)] bg-[var(--vn-card)] p-3.5 text-[13px] leading-relaxed text-[var(--vn-muted)]">
                  <p>
                    <strong className="font-semibold text-[var(--vn-text)]">
                      Guias estilo navegador:
                    </strong>{' '}
                    crie novas guias no botão <strong className="text-[var(--vn-text)]">+</strong> ao lado das guias,{' '}
                    <strong className="text-[var(--vn-text)]">arraste uma guia</strong> no topo para mudar a ordem e dê{' '}
                    <strong className="text-[var(--vn-text)]">dois cliques</strong> no título para renomear. Clique com o botão direito na guia (ou no ícone de paleta ao passar o mouse) para escolher uma{' '}
                    <strong className="text-[var(--vn-text)]">cor e ícone próprios</strong>.
                  </p>

                  <p>
                    <strong className="font-semibold text-[var(--vn-text)]">
                      Mover e restaurar guias:
                    </strong>{' '}
                    arraste uma nota até o nome de outra guia no topo para movê-la. Se apagar alguma guia no{' '}
                    <strong className="text-[var(--vn-text)]">×</strong> sem querer, aparece o botão{' '}
                    <strong className="text-[var(--vn-text)]">Restaurar</strong> por 8 segundos para recuperar a guia com todas as notas dentro.
                  </p>

                  <p>
                    <strong className="font-semibold text-[var(--vn-text)]">
                      Tela cheia e aparência:
                    </strong>{' '}
                    use o botão <strong className="text-[var(--vn-text)]">Tela cheia</strong> ao lado de Ajuda para focar sem distrações. Em{' '}
                    <strong className="text-[var(--vn-text)]">Ajustes → Aparência</strong> você muda cores, fontes, tamanho das guias e altura da barra inferior.
                  </p>
                </div>
              </section>
            )}

            {showShortcuts && (
              <section className="space-y-3">
                <div className="flex items-center gap-2">
                  <ClipboardIcon className="h-4 w-4 shrink-0 text-[var(--vn-accent)]" />
                  <h3 className="text-[14px] font-semibold text-[var(--vn-text)]">
                    Atalhos e backup dos dados
                  </h3>
                </div>

                <div className="space-y-1.5 rounded-xl border border-[var(--vn-border-subtle)] bg-[var(--vn-card)] p-3.5">
                  {KEYBOARD_SHORTCUTS.map((shortcut) => (
                    <div
                      key={shortcut.keys}
                      className="flex items-center justify-between gap-3 rounded-lg bg-[var(--vn-bg)] px-2.5 py-2 text-[12px]"
                    >
                      <span className="text-[var(--vn-muted)]">
                        {shortcut.description}
                      </span>
                      <kbd className="shrink-0 rounded bg-[var(--vn-surface-alt)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--vn-text)]">
                        {shortcut.keys}
                      </kbd>
                    </div>
                  ))}
                  <p className="pt-2 text-[12px] leading-relaxed text-[var(--vn-muted)]">
                    Suas notas ficam salvas localmente no navegador. Em{' '}
                    <strong className="text-[var(--vn-text)]">Ajustes → Dados</strong> você pode exportar ou restaurar um backup em Markdown ou JSON a qualquer momento.
                  </p>
                </div>
              </section>
            )}
          </div>

          {/* Rodapé discreto para ir aos Ajustes */}
          <div className="shrink-0 border-t border-[var(--vn-border-subtle)] px-5 py-3.5 sm:px-6">
            <button
              type="button"
              onClick={onOpenSettings}
              className="flex min-h-[40px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[var(--vn-card)] px-4 text-[13px] font-semibold text-[var(--vn-text)] transition-colors duration-150 hover:bg-[var(--vn-surface-alt)]"
            >
              <SettingsIcon className="h-4 w-4 text-[var(--vn-accent)]" />
              Personalizar em Ajustes
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
