// Limpeza compartilhada de texto para leitura em voz alta (Piper e Navegador).
// Remove marcações Markdown, entidades HTML, referências numéricas, emojis e símbolos
// decorativos sem alterar pontuação natural, números, valores em R$, horários ou porcentagens.

const HTML_ENTITY_MAP: Record<string, string> = {
  gt: '>',
  lt: '<',
  amp: '&',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  hellip: '…',
};

function decodeHtmlEntities(text: string): string {
  return text.replace(
    /&(#[0-9]+|#x[0-9a-fA-F]+|[a-zA-Z]+);/g,
    (match, entity: string) => {
      if (entity.startsWith('#x') || entity.startsWith('#X')) {
        const code = Number.parseInt(entity.slice(2), 16);
        return Number.isFinite(code) && code > 0 && code <= 0x10ffff
          ? String.fromCodePoint(code)
          : match;
      }
      if (entity.startsWith('#')) {
        const code = Number.parseInt(entity.slice(1), 10);
        return Number.isFinite(code) && code > 0 && code <= 0x10ffff
          ? String.fromCodePoint(code)
          : match;
      }
      const lower = entity.toLowerCase();
      return lower in HTML_ENTITY_MAP ? HTML_ENTITY_MAP[lower] : match;
    },
  );
}

export function cleanLineForSpeech(rawLine: string): string {
  let text = decodeHtmlEntities(rawLine);

  // Ignora linhas que são apenas separadores horizontais (---, ***, ___, ===)
  if (/^\s*[-*_=~•·]{3,}\s*$/.test(text)) {
    return '';
  }

  // Ignora cercas de bloco de código (``` ou ~~~)
  if (/^\s*(?:`{3,}|~{3,})/.test(text)) {
    return '';
  }

  // Remove blocos de código/crase inline mantendo o texto interno
  text = text.replace(/`+([^`]+)`+/g, '$1');

  // Remove imagens ![alt](url) mantendo alt se existir, e links [texto](url) mantendo texto
  text = text
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\((?:https?:\/\/|mailto:|\/|#)[^)]*\)/gi, '$1');

  // Remove URLs soltas para evitar soletrar http/www
  text = text.replace(/\bhttps?:\/\/\S+|\bwww\.\S+/gi, ' ');

  // Remove escapes Markdown como 1\., \*, \_, \#, \-, etc.
  text = text.replace(/\\([\\`*_{}[\]()#+\-.!>~|])/g, '$1');

  // Remove citações de bloco no início da linha (> ou >>)
  text = text.replace(/^\s*(?:>\s*)+/, '');

  // Remove marcadores de título Markdown no início ou meio da linha (### Título)
  text = text.replace(/(?:^|\s)#{1,6}(?=\s|$)/g, ' ');

  // Remove hashtags mantendo a palavra (#ideia -> ideia) e qualquer # residual
  text = text.replace(/#([a-zA-Z0-9À-ÿ_-]+)/g, '$1').replace(/#+/g, '');

  // Remove marcadores de lista no início da linha (*, -, +, •, ◦, ▪)
  text = text.replace(/^\s*(?:[-*+•◦▪▫●○◆◇])\s+/, '');

  // Remove marcadores de checkbox no início da linha
  text = text.replace(/^\s*\[\s*[xX ]?\s*\]\s*/, '');

  // Remove referências/citações numéricas tipo [1], [1][5], [1, 2], [1-3]
  text = text.replace(/\[\s*\d+(?:\s*[,;\-–]\s*\d+)*\s*\]/g, '');

  // Remove separadores horizontais que tenham ficado colados no meio da linha
  text = text.replace(/(?:^|\s)(?:[-_=~]{3,}|\*{2,})(?=\s|$)/g, ' ');

  // Remove emojis, pictogramas, setas decorativas, seletores de variação e ZWJ
  text = text
    .replace(/\p{Extended_Pictographic}/gu, ' ')
    .replace(/[\uFE0E\uFE0F\u200D\u20E3]/g, '')
    .replace(/[•·●○▪▫◆◇★☆✓✔☐☑✅❌▸▹►▻◄◅→←↑↓↔⇒⇐]/g, ' ');

  // Remove símbolos de formatação residuais (*, _, ~, ^, |, `, \, <, >, =, {, }, [, ])
  text = text
    .replace(/[*_~^|`\\<>{}[\]]+/g, '')
    .replace(/={2,}/g, ' ')
    .replace(/(^|\s)=+(?=\s|$)/g, ' ');

  // Normaliza aspas tipográficas e barras entre palavras (ex: café/água -> café ou água)
  text = text
    .replace(/[‘’]/g, "'")
    .replace(/[“”«»]/g, '"')
    .replace(/\be\/ou\b/gi, 'e ou')
    .replace(/([A-Za-zÀ-ÿ])\/([A-Za-zÀ-ÿ])/g, '$1 ou $2');

  // Converte travessões/meia-risca em pausa de vírgula limpa (evita "—,")
  text = text
    .replace(/\s*[—–]+\s*,/g, ', ')
    .replace(/,\s*[—–]+\s*/g, ', ')
    .replace(/\s+[—–]+\s+/g, ', ')
    .replace(/[—–]+/g, ', ');

  // Remove espaço antes de pontuação e colapsa pontuação duplicada acidental
  text = text
    .replace(/[ \t]+/g, ' ')
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/,\s*,+/g, ',')
    .replace(/:\s*,/g, ':')
    .replace(/;\s*,/g, ';')
    .replace(/\.\s*,/g, '.')
    .replace(/,\s*\./g, '.')
    .replace(/\s*,\s*$/g, '')
    .replace(/^\s*[,;:]+\s*/g, '')
    .trim();

  // Remove aspas vazias residuais que sobraram após limpar formatação
  text = text.replace(/""/g, '').trim();

  return text;
}

export function cleanTextForSpeech(rawText: string): string {
  if (!rawText) {
    return '';
  }
  return rawText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map(cleanLineForSpeech)
    .filter(Boolean)
    .join('\n')
    .trim();
}
