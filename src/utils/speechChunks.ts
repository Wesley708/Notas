import { parseChecklistLine } from './checklist';
import { cleanLineForSpeech } from './speechText';

export interface SpeechWordToken {
  /** Índice global da palavra (0..N-1) dentro da nota inteira */
  index: number;
  /** Índice da linha original em rawText.split('\n') */
  lineIndex: number;
  /** Índice do parágrafo falável (0..totalParagraphs-1) */
  paragraphIndex: number;
  /** Offset inicial na linha original (inclusive) */
  start: number;
  /** Offset final na linha original (exclusivo) */
  end: number;
  /** Texto original exibido na nota */
  raw: string;
  /** Texto limpo falado (vazio para marcações puras como ###, ---, emojis) */
  speakable: string;
  /** Peso relativo estimado de duração total (inclui pausas de pontuação) */
  weight: number;
  /** Peso puramente falado (sem pausas de vírgula/ponto), usado com a curva acústica do WAV */
  voicedWeight: number;
}

export interface SpeechChunk {
  index: number;
  paragraphIndex: number;
  lineIndex: number;
  /** Texto limpo enviado ao Piper / SpeechSynthesis */
  text: string;
  /** Palavras originais da nota correspondentes a este trecho */
  words: SpeechWordToken[];
  /** Offsets [start, end] de cada palavra dentro de `text` (para utterance.onboundary) */
  spokenRanges: Array<{ start: number; end: number }>;
  /** Progresso acumulado normalizado [0..1] ao final de cada palavra (inclui pausas) */
  cumulativeWeights: number[];
  /** Progresso acumulado normalizado [0..1] apenas da fala ativa (para sincronia com energia WAV) */
  cumulativeVoicedWeights: number[];
}

export interface SpeechDocument {
  rawLines: string[];
  wordsByLine: SpeechWordToken[][];
  allWords: SpeechWordToken[];
  chunks: SpeechChunk[];
  paragraphFirstChunkIndex: number[];
  paragraphFirstWordIndex: number[];
  totalParagraphs: number;
}

function estimateVoicedWeight(spoken: string): number {
  const letters = spoken.replace(/[^0-9A-Za-zÀ-ÿ]/g, '');
  let base = Math.max(1.5, letters.length);
  // Números costumam ter mais sílabas do que a quantidade de dígitos
  if (/^\d+([.,]\d+)?$/.test(letters)) {
    base = Math.max(base, letters.length * 2.1);
  }
  return base;
}

function estimateWordWeight(spoken: string, raw: string): number {
  let base = estimateVoicedWeight(spoken);
  const trailing = raw.trimEnd().replace(/[)"'»”]+$/g, '');
  const lastChar = trailing[trailing.length - 1] ?? '';
  if (lastChar === '.' || lastChar === '!' || lastChar === '?' || lastChar === '…') {
    base += 5.2;
  } else if (lastChar === ';' || lastChar === ':') {
    base += 3.6;
  } else if (lastChar === ',' || lastChar === '—' || lastChar === '–') {
    base += 2.6;
  }
  return base;
}

function cleanSingleWord(rawWord: string): string {
  // Ignora marcadores puros de lista/título/checkbox/separador antes de limpar
  if (/^(?:#{1,6}|[-*_=~•·+]+|\[\s*[xX ]?\s*\])$/.test(rawWord)) {
    return '';
  }

  // Preserva pontuação natural de prosódia (vírgula, ponto, dois-pontos, ponto e vírgula, etc.)
  // que cleanLineForSpeech removeria ao ser chamada em uma única palavra isolada.
  const trailingMatch = rawWord.match(/([,.;:!?…]+)[*_~`"'»”)\]]*$/);
  const trailingPunct = trailingMatch ? trailingMatch[1] : '';
  const hasLeadingDash = /^[—–]+$/.test(rawWord);
  if (hasLeadingDash) {
    return '';
  }

  let cleaned = cleanLineForSpeech(rawWord);
  if (!cleaned) {
    return '';
  }

  // Remove pontuação trailing duplicada ou residual e reaplica a pontuação natural exata
  cleaned = cleaned.replace(/[—–]+/g, '').replace(/[,.;:!?…]+$/g, '').trim();
  if (!/[0-9A-Za-zÀ-ÿ]/.test(cleaned)) {
    return '';
  }

  if (trailingPunct) {
    // Normaliza reticências e evita pontuação repetida exagerada
    const cleanPunct = trailingPunct.replace(/\.{3,}/g, '…').slice(0, 2);
    return `${cleaned}${cleanPunct}`;
  }
  return cleaned;
}

function isSentenceBoundary(word: SpeechWordToken): boolean {
  const text = word.speakable || word.raw;
  return /[.!?…][)"'»”]*$/.test(text.trim());
}

function isClauseBoundary(word: SpeechWordToken): boolean {
  const text = word.speakable || word.raw;
  return /[,;:—–][)"'»”]*$/.test(text.trim());
}

function buildChunkFromTokens(
  chunkIndex: number,
  paragraphIndex: number,
  lineIndex: number,
  tokens: SpeechWordToken[],
): SpeechChunk | null {
  const spokenParts: string[] = [];
  const spokenRanges: Array<{ start: number; end: number }> = [];
  const weights: number[] = [];
  const voicedWeights: number[] = [];
  let cursor = 0;

  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    let piece = token.speakable;
    // Evita deixar vírgula solta no final de um trecho isolado quando é o último token sem continuação
    if (i === tokens.length - 1 && piece.endsWith(',')) {
      piece = piece.slice(0, -1);
    }
    if (spokenParts.length > 0) {
      cursor += 1;
    }
    const start = cursor;
    spokenParts.push(piece);
    cursor += piece.length;
    spokenRanges.push({ start, end: cursor });
    weights.push(token.weight);
    voicedWeights.push(token.voicedWeight);
  }

  const text = spokenParts.join(' ').trim();
  if (!text || !/[0-9A-Za-zÀ-ÿ]/.test(text)) {
    return null;
  }

  const totalWeight = weights.reduce((acc, w) => acc + w, 0) || 1;
  let running = 0;
  const cumulativeWeights = weights.map((w) => {
    running += w;
    return running / totalWeight;
  });

  const totalVoiced = voicedWeights.reduce((acc, w) => acc + w, 0) || 1;
  let runningVoiced = 0;
  const cumulativeVoicedWeights = voicedWeights.map((w) => {
    runningVoiced += w;
    return runningVoiced / totalVoiced;
  });

  return {
    index: chunkIndex,
    paragraphIndex,
    lineIndex,
    text,
    words: tokens,
    spokenRanges,
    cumulativeWeights,
    cumulativeVoicedWeights,
  };
}

/**
 * Quebra uma lista de tokens faláveis de uma linha em trechos com tamanho ideal
 * para Piper / SpeechSynthesis preservando o mapeamento exato de cada palavra.
 */
function splitLineTokensIntoChunks(
  tokens: SpeechWordToken[],
  maxLength: number,
): SpeechWordToken[][] {
  if (tokens.length === 0) {
    return [];
  }
  const groups: SpeechWordToken[][] = [];
  let start = 0;

  while (start < tokens.length) {
    let charLen = 0;
    let end = start;
    let lastSentenceEnd = -1;
    let lastClauseEnd = -1;

    while (end < tokens.length) {
      const pieceLen = tokens[end].speakable.length + (end > start ? 1 : 0);
      if (end > start && charLen + pieceLen > maxLength) {
        break;
      }
      charLen += pieceLen;
      if (isSentenceBoundary(tokens[end])) {
        lastSentenceEnd = end;
      } else if (isClauseBoundary(tokens[end])) {
        lastClauseEnd = end;
      }
      end += 1;
    }

    if (end < tokens.length) {
      const minSentencePreferred = start + Math.max(1, Math.floor((end - start) * 0.35));
      const minClausePreferred = start + Math.max(1, Math.floor((end - start) * 0.5));
      if (lastSentenceEnd >= minSentencePreferred) {
        end = lastSentenceEnd + 1;
      } else if (lastClauseEnd >= minClausePreferred) {
        end = lastClauseEnd + 1;
      }
    }

    groups.push(tokens.slice(start, end));
    start = end;
  }

  return groups;
}

/**
 * Constrói o mapa completo de palavras e parágrafos de uma nota para leitura em
 * voz alta com marca-texto palavra por palavra e salto ao tocar em qualquer ponto.
 */
export function buildSpeechDocument(
  rawText: string,
  maxChunkLength = 190,
): SpeechDocument {
  const normalized = (rawText ?? '').replace(/\r\n/g, '\n');
  const rawLines = normalized.split('\n');
  const wordsByLine: SpeechWordToken[][] = rawLines.map(() => []);
  const allWords: SpeechWordToken[] = [];
  const chunks: SpeechChunk[] = [];
  const paragraphFirstChunkIndex: number[] = [];
  const paragraphFirstWordIndex: number[] = [];

  let nextGlobalWordIndex = 0;
  let paragraphIndex = -1;

  for (let lineIndex = 0; lineIndex < rawLines.length; lineIndex += 1) {
    const line = rawLines[lineIndex];
    if (!line.trim()) {
      continue;
    }

    // Se a linha é um separador horizontal puro (---, ***), não gera parágrafo falável
    if (/^\s*[-*_=~•·]{3,}\s*$/.test(line) || /^\s*(?:`{3,}|~{3,})/.test(line)) {
      continue;
    }

    // Se for item de checklist, ignora apenas o prefixo "- [ ] " / "- [x] "
    const checklistParsed = parseChecklistLine(line);
    const contentStart = checklistParsed
      ? Math.max(0, line.length - checklistParsed.text.length)
      : 0;

    const lineSpeakableTokens: SpeechWordToken[] = [];
    const wordRegex = /\S+/g;
    wordRegex.lastIndex = contentStart;
    let match: RegExpExecArray | null;

    const tempLineTokens: Array<{
      start: number;
      end: number;
      raw: string;
      speakable: string;
    }> = [];

    while ((match = wordRegex.exec(line)) !== null) {
      const raw = match[0];
      const start = match.index;
      const end = start + raw.length;
      const speakable = cleanSingleWord(raw);
      tempLineTokens.push({ start, end, raw, speakable });
    }

    const hasSpeakable = tempLineTokens.some((item) => item.speakable.length > 0);
    if (!hasSpeakable) {
      continue;
    }

    paragraphIndex += 1;
    const pFirstChunk = chunks.length;
    let pFirstWord = -1;

    for (let tIdx = 0; tIdx < tempLineTokens.length; tIdx += 1) {
      const item = tempLineTokens[tIdx];
      let speakable = item.speakable;

      // Se o próximo token for um travessão isolado ("—", "–"), preserva a pausa natural
      const nextRaw = tempLineTokens[tIdx + 1]?.raw;
      if (
        speakable &&
        nextRaw &&
        /^[—–]+$/.test(nextRaw) &&
        !/[,.;:!?…]$/.test(speakable)
      ) {
        speakable = `${speakable},`;
      }

      const token: SpeechWordToken = {
        index: nextGlobalWordIndex,
        lineIndex,
        paragraphIndex,
        start: item.start,
        end: item.end,
        raw: item.raw,
        speakable,
        weight: speakable ? estimateWordWeight(speakable, item.raw) : 0,
        voicedWeight: speakable ? estimateVoicedWeight(speakable) : 0,
      };
      nextGlobalWordIndex += 1;
      wordsByLine[lineIndex].push(token);
      allWords.push(token);
      if (token.speakable) {
        if (pFirstWord === -1) {
          pFirstWord = token.index;
        }
        lineSpeakableTokens.push(token);
      }
    }

    const tokenGroups = splitLineTokensIntoChunks(
      lineSpeakableTokens,
      maxChunkLength,
    );

    for (const group of tokenGroups) {
      const chunk = buildChunkFromTokens(
        chunks.length,
        paragraphIndex,
        lineIndex,
        group,
      );
      if (chunk) {
        chunks.push(chunk);
      }
    }

    if (chunks.length > pFirstChunk) {
      paragraphFirstChunkIndex.push(pFirstChunk);
      paragraphFirstWordIndex.push(pFirstWord === -1 ? 0 : pFirstWord);
    } else {
      paragraphIndex -= 1;
    }
  }

  return {
    rawLines,
    wordsByLine,
    allWords,
    chunks,
    paragraphFirstChunkIndex,
    paragraphFirstWordIndex,
    totalParagraphs: paragraphFirstChunkIndex.length,
  };
}

/**
 * Gera a fila de reprodução a partir de uma palavra específica (para seek ao
 * tocar no texto ou retomar exatamente de onde pausou).
 */
export function buildPlaybackQueueFromWord(
  doc: SpeechDocument,
  startWordIndex: number,
): SpeechChunk[] {
  if (doc.chunks.length === 0) {
    return [];
  }
  if (startWordIndex <= 0) {
    return doc.chunks;
  }

  const queue: SpeechChunk[] = [];
  let started = false;

  for (const chunk of doc.chunks) {
    if (started) {
      queue.push(chunk);
      continue;
    }
    const lastWord = chunk.words[chunk.words.length - 1];
    if (!lastWord || lastWord.index < startWordIndex) {
      continue;
    }
    const firstWord = chunk.words[0];
    if (firstWord && firstWord.index >= startWordIndex) {
      queue.push(chunk);
      started = true;
      continue;
    }
    const tailWords = chunk.words.filter((w) => w.index >= startWordIndex);
    if (tailWords.length > 0) {
      const tailChunk = buildChunkFromTokens(
        chunk.index,
        chunk.paragraphIndex,
        chunk.lineIndex,
        tailWords,
      );
      if (tailChunk) {
        queue.push(tailChunk);
        started = true;
      }
    }
  }

  return queue.length > 0 ? queue : doc.chunks;
}

/**
 * Gera a fila de reprodução a partir de um parágrafo específico.
 */
export function buildPlaybackQueueFromParagraph(
  doc: SpeechDocument,
  paragraphIndex: number,
): SpeechChunk[] {
  const clamped = Math.max(
    0,
    Math.min(doc.totalParagraphs - 1, paragraphIndex),
  );
  const firstChunkIdx = doc.paragraphFirstChunkIndex[clamped] ?? 0;
  return doc.chunks.slice(firstChunkIdx);
}

/**
 * Encontra a palavra ativa em um chunk dado um progresso normalizado [0..1].
 */
export function getWordForProgress(
  chunk: SpeechChunk,
  progress: number,
): SpeechWordToken | null {
  if (chunk.words.length === 0) {
    return null;
  }
  const clamped = Math.min(1, Math.max(0, progress));
  for (let i = 0; i < chunk.cumulativeWeights.length; i += 1) {
    if (clamped <= chunk.cumulativeWeights[i]) {
      return chunk.words[i];
    }
  }
  return chunk.words[chunk.words.length - 1];
}

/**
 * Encontra a palavra ativa comparando a energia vocal acumulada do WAV (`voicedCurve`)
 * contra o peso puramente falado (`cumulativeVoicedWeights`).
 */
export function getWordForVoicedProgress(
  chunk: SpeechChunk,
  voicedProgress: number,
): SpeechWordToken | null {
  if (chunk.words.length === 0) {
    return null;
  }
  const clamped = Math.min(1, Math.max(0, voicedProgress));
  for (let i = 0; i < chunk.cumulativeVoicedWeights.length; i += 1) {
    if (clamped <= chunk.cumulativeVoicedWeights[i]) {
      return chunk.words[i];
    }
  }
  return chunk.words[chunk.words.length - 1];
}

/**
 * Encontra a palavra ativa em um chunk dado `event.charIndex` da Web Speech API.
 */
export function getWordForCharIndex(
  chunk: SpeechChunk,
  charIndex: number,
): SpeechWordToken | null {
  if (chunk.words.length === 0) {
    return null;
  }
  for (let i = 0; i < chunk.spokenRanges.length; i += 1) {
    const range = chunk.spokenRanges[i];
    if (charIndex < range.end + 1) {
      return chunk.words[i];
    }
  }
  return chunk.words[chunk.words.length - 1];
}
