import { SpeechLanguage } from '../types/note';

// Palavras que costumam anteceder ou seguir o substantivo "ponto" em português
const PT_BEFORE_PONTO_NOUN =
  /\b(?:o|um|no|do|ao|pelo|nesse|neste|esse|este|aquele|meu|seu|nosso|outro|cada|algum|nenhum|bom|mau|primeiro|segundo|terceiro|último|próximo|único|certo|tal)\s+$/i;

const PT_AFTER_PONTO_NOUN =
  /^\s+(?:de|da|do|dos|das|em|no|na|nos|nas|com|para|por|que|forte|fraco|importante|principal|chave|central|positivo|negativo|certo|errado|exato|comum|único|extra|fixo|móvel|cego|turístico|comercial|eletrônico|alto|baixo|zero|final|crucial|essencial|diferente|novo|velho|ótimo|bom|ruim|interessante|crítico|seguinte|anterior|\d)\b/i;

function applySpokenPunctuation(text: string, language: SpeechLanguage): string {
  let out = text;

  if (language === 'pt-BR') {
    out = out
      .replace(/(?:^|\s+)(?:novo|próximo)\s+parágrafo(?=\s|$|[.,!?;:])/gi, '\n\n')
      .replace(
        /(?:^|\s+)(?:nova\s+linha|próxima\s+linha|pular\s+linha|quebra\s+de\s+linha)(?=\s|$|[.,!?;:])/gi,
        '\n',
      )
      .replace(
        /(?:^|\s+)(?:novo|próximo|proximo|adicionar)\s+item(?:\s+da\s+lista)?(?=\s|$|[.,!?;:])/gi,
        '\n- [ ] ',
      )
      .replace(
        /(?:^|\s+)(?:item\s+marcado|tarefa\s+feita|item\s+feito)(?=\s|$|[.,!?;:])/gi,
        '\n- [x] ',
      )
      .replace(/(?:^|\s+)ponto\s+de\s+interrogação(?=\s|$|[.,!?;:])/gi, '?')
      .replace(/(?:^|\s+)ponto\s+de\s+exclamação(?=\s|$|[.,!?;:])/gi, '!')
      .replace(/(?:^|\s+)ponto\s+e\s+vírgula(?=\s|$|[.,!?;:])/gi, ';')
      .replace(/(?:^|\s+)dois\s+pontos(?=\s|$|[.,!?;:])/gi, ':')
      .replace(/(?:^|\s+)(?:reticências|três\s+pontos)(?=\s|$|[.,!?;:])/gi, '...')
      .replace(/(?:^|\s+)ponto\s+final(?=\s|$|[.,!?;:])/gi, '.')
      .replace(/(?:^|\s+)(?:interrogação)(?=\s|$|[.,!?;:])/gi, '?')
      .replace(/(?:^|\s+)(?:exclamação)(?=\s|$|[.,!?;:])/gi, '!')
      .replace(/(?:^|\s+)vírgula(?=\s|$|[.,!?;:])/gi, ',')
      .replace(/(?:^|\s+)(?:abrir|abre)\s+parênteses?(?=\s|$|[.,!?;:])/gi, ' (')
      .replace(/(?:^|\s+)(?:fechar|fecha)\s+parênteses?(?=\s|$|[.,!?;:])/gi, ')')
      .replace(/(?:^|\s+)(?:abrir|abre)\s+aspas(?=\s|$|[.,!?;:])/gi, ' "')
      .replace(/(?:^|\s+)(?:fechar|fecha)\s+aspas(?=\s|$|[.,!?;:])/gi, '"');

    // Trata "ponto" isolado como pontuação apenas quando não parece substantivo
    out = out.replace(
      /(^|\s+)ponto(?=\s|$|[.,!?;:])/gi,
      (match, leadingSpace: string, offset: number, source: string) => {
        const before = source.slice(0, offset + leadingSpace.length);
        const after = source.slice(offset + match.length);
        if (PT_BEFORE_PONTO_NOUN.test(before)) {
          return match;
        }
        if (PT_AFTER_PONTO_NOUN.test(after)) {
          return match;
        }
        return '.';
      },
    );
  } else if (language === 'en-US') {
    out = out
      .replace(/(?:^|\s+)new\s+paragraph(?=\s|$|[.,!?;:])/gi, '\n\n')
      .replace(/(?:^|\s+)new\s+line(?=\s|$|[.,!?;:])/gi, '\n')
      .replace(/(?:^|\s+)(?:new|next|add)\s+(?:item|task)(?=\s|$|[.,!?;:])/gi, '\n- [ ] ')
      .replace(/(?:^|\s+)(?:checked\s+item|done\s+item)(?=\s|$|[.,!?;:])/gi, '\n- [x] ')
      .replace(/(?:^|\s+)question\s+mark(?=\s|$|[.,!?;:])/gi, '?')
      .replace(/(?:^|\s+)exclamation\s+(?:mark|point)(?=\s|$|[.,!?;:])/gi, '!')
      .replace(/(?:^|\s+)semicolon(?=\s|$|[.,!?;:])/gi, ';')
      .replace(/(?:^|\s+)colon(?=\s|$|[.,!?;:])/gi, ':')
      .replace(/(?:^|\s+)ellipsis(?=\s|$|[.,!?;:])/gi, '...')
      .replace(/(?:^|\s+)(?:full\s+stop|period)(?=\s|$|[.,!?;:])/gi, '.')
      .replace(/(?:^|\s+)comma(?=\s|$|[.,!?;:])/gi, ',')
      .replace(/(?:^|\s+)open\s+(?:parenthesis|bracket)(?=\s|$|[.,!?;:])/gi, ' (')
      .replace(/(?:^|\s+)close\s+(?:parenthesis|bracket)(?=\s|$|[.,!?;:])/gi, ')')
      .replace(/(?:^|\s+)open\s+quotes?(?=\s|$|[.,!?;:])/gi, ' "')
      .replace(/(?:^|\s+)close\s+quotes?(?=\s|$|[.,!?;:])/gi, '"');
  } else if (language === 'es-ES') {
    out = out
      .replace(/(?:^|\s+)(?:nuevo\s+párrafo|punto\s+y\s+aparte)(?=\s|$|[.,!?;:])/gi, '\n\n')
      .replace(/(?:^|\s+)(?:nueva\s+línea|salto\s+de\s+línea)(?=\s|$|[.,!?;:])/gi, '\n')
      .replace(
        /(?:^|\s+)(?:nuevo|siguiente|agregar)\s+(?:elemento|punto|ítem|item|tarea)(?=\s|$|[.,!?;:])/gi,
        '\n- [ ] ',
      )
      .replace(/(?:^|\s+)(?:elemento\s+marcado|tarea\s+hecha)(?=\s|$|[.,!?;:])/gi, '\n- [x] ')
      .replace(/(?:^|\s+)(?:signo\s+de\s+)?interrogación(?=\s|$|[.,!?;:])/gi, '?')
      .replace(/(?:^|\s+)(?:signo\s+de\s+)?exclamación(?=\s|$|[.,!?;:])/gi, '!')
      .replace(/(?:^|\s+)punto\s+y\s+coma(?=\s|$|[.,!?;:])/gi, ';')
      .replace(/(?:^|\s+)dos\s+puntos(?=\s|$|[.,!?;:])/gi, ':')
      .replace(/(?:^|\s+)puntos\s+suspensivos(?=\s|$|[.,!?;:])/gi, '...')
      .replace(/(?:^|\s+)punto\s+(?:final|y\s+seguido)(?=\s|$|[.,!?;:])/gi, '.')
      .replace(/(?:^|\s+)coma(?=\s|$|[.,!?;:])/gi, ',')
      .replace(/(?:^|\s+)(?:abrir|abre)\s+paréntesis(?=\s|$|[.,!?;:])/gi, ' (')
      .replace(/(?:^|\s+)(?:cerrar|cierra)\s+paréntesis(?=\s|$|[.,!?;:])/gi, ')');
  }

  return out;
}

const CHECKBOX_UNCHECKED_TOKEN = '\uE000';
const CHECKBOX_CHECKED_TOKEN = '\uE001';

function normalizeSpacingAndPunctuation(text: string): string {
  const protectedText = text
    .replace(/\r\n/g, '\n')
    .replace(/(^|\n)[ \t]*-\s*\[ \][ \t]*/g, `$1${CHECKBOX_UNCHECKED_TOKEN}`)
    .replace(/(^|\n)[ \t]*-\s*\[[xX]\][ \t]*/g, `$1${CHECKBOX_CHECKED_TOKEN}`);

  const normalized = protectedText
    // Padroniza quebras de linha e espaços em branco
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    // Remove espaço antes de sinais de pontuação
    .replace(/[ \t]+([,.;:!?\)\]])/g, '$1')
    // Remove espaço logo depois de abertura de parêntese
    .replace(/([(\[])[ \t]+/g, '$1')
    // Evita pontuação duplicada acidental quando o navegador e o comando coincidem
    .replace(/,\s*,+/g, ',')
    .replace(/;\s*;+/g, ';')
    .replace(/:\s*:+/g, ':')
    .replace(/\.\s*,/g, ',')
    .replace(/,\s*\./g, '.')
    // Garante espaço após pontuação quando seguida por letra (preserva 10:30 e 3,5)
    .replace(/([,;:])(?=\p{L})/gu, '$1 ')
    .replace(/([!?])(?=\p{L}|\p{N})/gu, '$1 ')
    .replace(/(?<!\.)\.(?!\.)(?=\p{L})/gu, '. ')
    .replace(/\.{3}(?=\p{L})/gu, '... ')
    // Remove espaço entre início da linha e pontuação
    .replace(/(^|\n)[ \t]+/g, '$1')
    .trim();

  return normalized
    .replace(new RegExp(`${CHECKBOX_UNCHECKED_TOKEN}[ \\t]*`, 'g'), '- [ ] ')
    .replace(new RegExp(`${CHECKBOX_CHECKED_TOKEN}[ \\t]*`, 'g'), '- [x] ');
}

function capitalizeSentences(text: string): string {
  // Coloca maiúscula no começo do texto, após quebra de linha, após . ! ? ... e em itens de checklist
  return text.replace(
    /(^|[.!?]\s+|\n+|\.\.\.\s+|- \[[ xX]\]\s+)(\p{Ll})/gu,
    (_match, prefix: string, letter: string) =>
      `${prefix}${letter.toLocaleUpperCase()}`,
  );
}

export function formatSpeechText(
  rawText: string,
  language: SpeechLanguage,
): string {
  if (!rawText) {
    return '';
  }
  const withCommands = applySpokenPunctuation(rawText, language);
  const cleaned = normalizeSpacingAndPunctuation(withCommands);
  return capitalizeSentences(cleaned);
}

export function joinSpeechSegments(first: string, second: string): string {
  const a = first.replace(/[ \t]+$/g, '');
  const b = second.replace(/^[ \t]+/g, '');
  if (!a) return b.trim();
  if (!b) return a.trim();
  if (/\n$/.test(a) || /^\n/.test(b)) {
    return `${a}${b}`;
  }
  if (/^[,.;:!?\)\]]/.test(b)) {
    return `${a}${b}`;
  }
  if (/[(\[]$/.test(a)) {
    return `${a}${b}`;
  }
  return `${a} ${b}`;
}

export type VoiceEndCommand = 'save' | 'next' | 'delete';

const VOICE_END_PATTERNS: Record<
  SpeechLanguage,
  { command: VoiceEndCommand; pattern: RegExp }[]
> = {
  'pt-BR': [
    {
      command: 'delete',
      pattern:
        /(?:^|\s+)(?:apagar|apaga|excluir|exclui|descartar|descarta|deletar|deleta|cancelar|cancela)\s+(?:a\s+|esta\s+|essa\s+)?nota[\s.,!?;:]*$/i,
    },
    {
      command: 'next',
      pattern: /(?:^|\s+)(?:próxima|proxima|nova|outra)\s+nota[\s.,!?;:]*$/i,
    },
    {
      command: 'save',
      pattern:
        /(?:^|\s+)(?:salvar|salva|enviar|envia|finalizar|finaliza|concluir|conclui|terminar|termina|fechar|fecha)\s+(?:a\s+|esta\s+|essa\s+)?nota[\s.,!?;:]*$/i,
    },
  ],
  'en-US': [
    {
      command: 'delete',
      pattern:
        /(?:^|\s+)(?:delete|discard|cancel|erase|remove)\s+(?:the\s+|this\s+)?note[\s.,!?;:]*$/i,
    },
    {
      command: 'next',
      pattern: /(?:^|\s+)(?:next|new)\s+note[\s.,!?;:]*$/i,
    },
    {
      command: 'save',
      pattern:
        /(?:^|\s+)(?:save|send|finish|end|done)\s+(?:the\s+|this\s+)?note[\s.,!?;:]*$/i,
    },
  ],
  'es-ES': [
    {
      command: 'delete',
      pattern:
        /(?:^|\s+)(?:borrar|borra|eliminar|elimina|descartar|descarta|cancelar|cancela)\s+(?:la\s+|esta\s+)?nota[\s.,!?;:]*$/i,
    },
    {
      command: 'next',
      pattern: /(?:^|\s+)(?:siguiente|nueva)\s+nota[\s.,!?;:]*$/i,
    },
    {
      command: 'save',
      pattern:
        /(?:^|\s+)(?:guardar|guarda|enviar|envía|envia|finalizar|finaliza|terminar|termina)\s+(?:la\s+|esta\s+)?nota[\s.,!?;:]*$/i,
    },
  ],
};

export function extractVoiceEndCommand(
  rawText: string,
  language: SpeechLanguage,
): { command: VoiceEndCommand | null; cleanedText: string } {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { command: null, cleanedText: '' };
  }

  for (const rule of VOICE_END_PATTERNS[language]) {
    if (rule.pattern.test(trimmed)) {
      const cleanedText = trimmed
        .replace(rule.pattern, '')
        .replace(/[\s,;:]+$/, '')
        .trim();
      return {
        command: rule.command,
        cleanedText,
      };
    }
  }

  return { command: null, cleanedText: trimmed };
}

function stripAccentsLower(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

const SWITCH_TAB_PATTERNS: Record<SpeechLanguage, RegExp> = {
  'pt-BR':
    /(?:^|\s+)(?:trocar|troca|mudar|muda|ir|vai|abrir|abre|passar|passa|voltar|volta)\s+(?:para\s+|pra\s+)?(?:a\s+|o\s+)?(?:guia|aba|pasta)\s+(.+?)[\s.,!?;:]*$/i,
  'en-US':
    /(?:^|\s+)(?:switch|change|go|open|move)\s+(?:to\s+)?(?:the\s+)?(?:tab|folder)\s+(.+?)[\s.,!?;:]*$/i,
  'es-ES':
    /(?:^|\s+)(?:cambiar|cambia|ir|ve|abrir|abre|pasar|pasa|volver|vuelve)\s+(?:a\s+|para\s+)?(?:la\s+)?(?:pestaña|pestana|guía|guia|carpeta)\s+(.+?)[\s.,!?;:]*$/i,
};

export function extractSwitchTabCommand(
  rawText: string,
  language: SpeechLanguage,
): { targetName: string; cleanedText: string } | null {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return null;
  }
  const pattern = SWITCH_TAB_PATTERNS[language] ?? SWITCH_TAB_PATTERNS['pt-BR'];
  const match = pattern.exec(trimmed);
  if (!match || !match[1]) {
    return null;
  }

  const targetName = match[1]
    .replace(/^["'“”‘’]+|["'“”‘’.,!?;:]+$/g, '')
    .trim();
  if (!targetName) {
    return null;
  }

  const cleanedText = trimmed
    .slice(0, match.index)
    .replace(/[\s,;:]+$/, '')
    .trim();

  return { targetName, cleanedText };
}

function normalizeVoiceTabLabel(text: string): string {
  return stripAccentsLower(text)
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function findTabMatchByVoiceName<T extends { id: string; name: string }>(
  rawTargetName: string,
  tabs: T[],
): T | null {
  const target = normalizeVoiceTabLabel(rawTargetName)
    .replace(/^(?:a|o|da|do|de|the|la|el)\s+/, '')
    .trim();
  if (!target || tabs.length === 0) {
    return null;
  }

  const normalizedTabs = tabs.map((tab) => ({
    tab,
    norm: normalizeVoiceTabLabel(tab.name),
  }));

  // 1. Correspondência exata
  const exact = normalizedTabs.find((entry) => entry.norm === target);
  if (exact) {
    return exact.tab;
  }

  // 2. Começa com o nome falado
  const startsWithMatches = normalizedTabs.filter(
    (entry) => entry.norm.startsWith(target) || target.startsWith(entry.norm),
  );
  if (startsWithMatches.length > 0) {
    return startsWithMatches.sort((a, b) => a.norm.length - b.norm.length)[0].tab;
  }

  // 3. Contém o termo falado (ou vice-versa)
  const partialMatches = normalizedTabs.filter(
    (entry) => entry.norm.includes(target) || target.includes(entry.norm),
  );
  if (partialMatches.length > 0) {
    return partialMatches.sort((a, b) => a.norm.length - b.norm.length)[0].tab;
  }

  return null;
}

function escapeRegexLiteral(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function extractWakeWordTrigger(
  rawText: string,
  wakePhrase: string,
): { matched: boolean; afterText: string } {
  const words = stripAccentsLower(wakePhrase)
    .split(/[\s,.;:!?-]+/)
    .map((w) => w.replace(/[^a-z0-9]/g, ''))
    .filter(Boolean);

  if (words.length === 0 || !rawText.trim()) {
    return { matched: false, afterText: '' };
  }

  let normalized = '';
  const mapEnd: number[] = [];

  for (let i = 0; i < rawText.length; ) {
    const codePoint = rawText.codePointAt(i);
    if (codePoint === undefined) {
      break;
    }
    const charLen = codePoint > 0xffff ? 2 : 1;
    const originalChar = rawText.slice(i, i + charLen);
    const normChar = stripAccentsLower(originalChar);
    for (let j = 0; j < normChar.length; j += 1) {
      normalized += normChar[j];
      mapEnd.push(i + charLen);
    }
    i += charLen;
  }

  const patternBody = words.map(escapeRegexLiteral).join('[\\s,.;:!?-]+');
  const wakeRegex = new RegExp(
    `(^|[^a-z0-9])(${patternBody})(?=$|[^a-z0-9])`,
    'i',
  );
  const match = wakeRegex.exec(normalized);
  if (!match) {
    return { matched: false, afterText: '' };
  }

  const endNormIdx = match.index + match[1].length + match[2].length;
  const origEnd =
    endNormIdx > 0 ? (mapEnd[endNormIdx - 1] ?? rawText.length) : 0;
  const afterText = rawText
    .slice(origEnd)
    .replace(/^[\s.,!?;:—–-]+/, '')
    .trim();

  return { matched: true, afterText };
}
