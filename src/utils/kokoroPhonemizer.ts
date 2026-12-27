// Conversor G2P (texto -> IPA) otimizado para o vocabulário do Kokoro-82M v1.0
// Focado em Português Brasileiro (pt-BR) natural e Espanhol (es-ES).

const KOKORO_ALLOWED_CHARS = new Set(
  Array.from(
    '$;:,.!?—…"()“” \u0303\u02a3\u02a5\u02a6\u02a8\u1d5d\uab67AIOQSTWY\u1d4a' +
      'abcdefhijklmnopqrstuvwxyz' +
      '\u0251\u0250\u0252\u00e6\u03b2\u0254\u0255\u00e7\u0256\u00f0\u02a4\u0259\u025a\u025b\u025c\u025f\u0261\u0265\u0268\u026a\u029d\u026f\u0270\u014b\u0273\u0272\u0274\u00f8\u0278\u03b8\u0153\u0279\u027e\u027b\u0281\u027d\u0282\u0283\u0288\u02a7\u028a\u028b\u028c\u0263\u0264\u03c7\u028e\u0292\u0294\u02c8\u02cc\u02d0\u02b0\u02b2\u2193\u2192\u2197\u2198\u1d7b',
  ),
);

const TILDE = '\u0303';
const STRESS = 'ˈ';
const IPA_G = 'ɡ'; // \u0261 — obrigatório no Kokoro (ASCII 'g' não existe no vocabulário)

const PT_UNITS = [
  'zero',
  'um',
  'dois',
  'três',
  'quatro',
  'cinco',
  'seis',
  'sete',
  'oito',
  'nove',
  'dez',
  'onze',
  'doze',
  'treze',
  'quatorze',
  'quinze',
  'dezesseis',
  'dezessete',
  'dezoito',
  'dezenove',
];

const PT_TENS = [
  '',
  '',
  'vinte',
  'trinta',
  'quarenta',
  'cinquenta',
  'sessenta',
  'setenta',
  'oitenta',
  'noventa',
];

const PT_HUNDREDS = [
  '',
  'cento',
  'duzentos',
  'trezentos',
  'quatrocentos',
  'quinhentos',
  'seiscentos',
  'setecentos',
  'oitocentos',
  'novecentos',
];

function ptNumberBelow1000(n: number): string {
  if (n === 0) return 'zero';
  if (n === 100) return 'cem';
  const parts: string[] = [];
  const h = Math.floor(n / 100);
  const rest = n % 100;
  if (h > 0) parts.push(PT_HUNDREDS[h]);
  if (rest > 0) {
    if (rest < 20) {
      parts.push(PT_UNITS[rest]);
    } else {
      const t = Math.floor(rest / 10);
      const u = rest % 10;
      parts.push(u > 0 ? `${PT_TENS[t]} e ${PT_UNITS[u]}` : PT_TENS[t]);
    }
  }
  return parts.join(' e ');
}

export function numberToPortuguese(n: number): string {
  if (!Number.isFinite(n) || n < 0) return String(n);
  const int = Math.floor(n);
  if (int < 1000) return ptNumberBelow1000(int);
  if (int >= 1_000_000) return String(int).split('').join(' ');

  const thousands = Math.floor(int / 1000);
  const rem = int % 1000;
  const thouPart =
    thousands === 1 ? 'mil' : `${ptNumberBelow1000(thousands)} mil`;
  if (rem === 0) return thouPart;
  const connector = rem < 100 || rem % 100 === 0 ? ' e ' : ' ';
  return `${thouPart}${connector}${ptNumberBelow1000(rem)}`;
}

function normalizePortugueseForTts(raw: string): string {
  let text = raw
    .replace(/[\u{1F300}-\u{1FAFF}]/gu, ' ')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/\*\*|__|~~|`/g, '')
    .replace(/\[(\d+)\]/g, '')
    .replace(/[•·●○▪▫◆◇★☆✓✔☐☑✅❌]/g, ' ')
    .replace(/[‘’]/g, "'")
    .replace(/[«»]/g, '"')
    .replace(/—|–/g, ', ');

  // Moeda brasileira R$ 12,50
  text = text.replace(
    /R\$\s*(\d+)(?:[.,](\d{1,2}))?/gi,
    (_m, wholeStr: string, centsStr?: string) => {
      const whole = Number.parseInt(wholeStr, 10);
      const wholeWords =
        whole === 1 ? 'um real' : `${numberToPortuguese(whole)} reais`;
      if (!centsStr) return wholeWords;
      const cents = Number.parseInt(centsStr.padEnd(2, '0'), 10);
      if (cents === 0) return wholeWords;
      const centsWords =
        cents === 1
          ? 'um centavo'
          : `${numberToPortuguese(cents)} centavos`;
      return `${wholeWords} e ${centsWords}`;
    },
  );

  // Horários HH:MM
  text = text.replace(
    /\b([01]?\d|2[0-3]):([0-5]\d)\b/g,
    (_m, hStr: string, mStr: string) => {
      const h = Number.parseInt(hStr, 10);
      const m = Number.parseInt(mStr, 10);
      const hLabel =
        h === 1
          ? 'uma hora'
          : h === 2
            ? 'duas horas'
            : `${numberToPortuguese(h)} horas`;
      if (m === 0) return hLabel;
      return `${hLabel} e ${numberToPortuguese(m)}`;
    },
  );

  // Porcentagens
  text = text.replace(
    /(\d+)(?:[.,](\d+))?\s*%/g,
    (_m, wholeStr: string, decStr?: string) => {
      const whole = numberToPortuguese(Number.parseInt(wholeStr, 10));
      if (!decStr) return `${whole} por cento`;
      const dec = decStr
        .split('')
        .map((d) => ptNumberBelow1000(Number.parseInt(d, 10)))
        .join(' ');
      return `${whole} vírgula ${dec} por cento`;
    },
  );

  // Abreviações comuns em notas
  text = text
    .replace(/\b(?:vc|vcs)\b/gi, (m) =>
      m.toLowerCase() === 'vcs' ? 'vocês' : 'você',
    )
    .replace(/\bpq\b/gi, 'porque')
    .replace(/\btbm?\b/gi, 'também')
    .replace(/\bobs\.?/gi, 'observação')
    .replace(/\betc\.?/gi, 'etcétera')
    .replace(/\bSr\.\s*/g, 'senhor ')
    .replace(/\bSra\.\s*/g, 'senhora ')
    .replace(/\bDr\.\s*/g, 'doutor ')
    .replace(/\bDra\.\s*/g, 'doutora ')
    .replace(/\bProf\.\s*/gi, 'professor ')
    .replace(/\bnº\s*/gi, 'número ');

  // Números decimais e inteiros (ex: 12,5 ou 2026)
  text = text.replace(/(\d+)[.,](\d+)/g, (_m, a: string, b: string) => {
    const whole = numberToPortuguese(Number.parseInt(a, 10));
    const frac = b
      .split('')
      .map((d) => ptNumberBelow1000(Number.parseInt(d, 10)))
      .join(' ');
    return `${whole} vírgula ${frac}`;
  });
  text = text.replace(/\b\d{1,6}\b/g, (digits) =>
    numberToPortuguese(Number.parseInt(digits, 10)),
  );

  return text.replace(/\s+/g, ' ').trim();
}

// Léxico compacto para clíticos átonos e palavras com vogal aberta/fechada ou 'x' irregular
const PT_LEXICON: Record<string, string> = {
  o: 'ʊ',
  os: 'ʊs',
  a: 'ɐ',
  as: 'ɐs',
  e: 'i',
  é: `${STRESS}ɛ`,
  em: `e${TILDE}j`,
  no: 'nʊ',
  nos: 'nʊs',
  na: 'nɐ',
  nas: 'nɐs',
  de: 'ʤi',
  do: 'dʊ',
  dos: 'dʊs',
  da: 'dɐ',
  das: 'dɐs',
  num: `nu${TILDE}`,
  numa: 'nʊmɐ',
  um: `u${TILDE}`,
  uns: `u${TILDE}s`,
  uma: `ˈumɐ`.replace('ˈ', STRESS),
  umas: `${STRESS}umɐs`,
  que: 'ki',
  quem: `ke${TILDE}j`,
  se: 'si',
  me: 'mi',
  te: 'ʧi',
  lhe: 'ʎi',
  lhes: 'ʎis',
  com: `ko${TILDE}`,
  por: 'pʊʁ',
  pelo: 'pˈelʊ'.replace('ˈ', STRESS),
  pela: 'pˈelɐ'.replace('ˈ', STRESS),
  pro: 'pɾʊ',
  pra: 'pɾɐ',
  para: `p${STRESS}aɾɐ`,
  ou: 'ow',
  mas: 'mas',
  ao: 'aw',
  aos: 'aws',
  à: 'a',
  às: 'as',
  sem: `se${TILDE}j`,
  sob: 'sɔb',
  nem: `ne${TILDE}j`,
  já: `ʒ${STRESS}a`,
  mais: `m${STRESS}ajs`,
  muito: `m${STRESS}u${TILDE}jtʊ`,
  muita: `m${STRESS}u${TILDE}jtɐ`,
  muitos: `m${STRESS}u${TILDE}jtʊs`,
  muitas: `m${STRESS}u${TILDE}jtɐs`,
  não: `n${STRESS}ɐ${TILDE}w`,
  sim: `s${STRESS}i${TILDE}`,
  bem: `b${STRESS}e${TILDE}j`,
  bom: `b${STRESS}o${TILDE}`,
  boa: `b${STRESS}oɐ`,
  boas: `b${STRESS}oɐs`,
  bons: `b${STRESS}o${TILDE}s`,
  também: `tɐ${TILDE}b${STRESS}e${TILDE}j`,
  então: `e${TILDE}t${STRESS}ɐ${TILDE}w`,
  aqui: `ak${STRESS}i`,
  ali: `al${STRESS}i`,
  lá: `l${STRESS}a`,
  agora: `a${IPA_G}${STRESS}ɔɾɐ`,
  hora: `${STRESS}ɔɾɐ`,
  horas: `${STRESS}ɔɾɐs`,
  hoje: `${STRESS}oʒi`,
  ontem: `${STRESS}o${TILDE}te${TILDE}j`,
  amanhã: `amɐɲ${STRESS}ɐ${TILDE}`,
  tudo: `t${STRESS}udʊ`,
  todo: `t${STRESS}odʊ`,
  toda: `t${STRESS}odɐ`,
  todos: `t${STRESS}odʊs`,
  todas: `t${STRESS}odɐs`,
  esse: `${STRESS}esi`,
  essa: `${STRESS}esɐ`,
  esses: `${STRESS}esis`,
  essas: `${STRESS}esɐs`,
  este: `${STRESS}esʧi`,
  esta: `${STRESS}estɐ`,
  isso: `${STRESS}isʊ`,
  isto: `${STRESS}istʊ`,
  ele: `${STRESS}eʎi`,
  eles: `${STRESS}eʎis`,
  ela: `${STRESS}ɛlɐ`,
  elas: `${STRESS}ɛlɐs`,
  você: `vos${STRESS}e`,
  vocês: `vos${STRESS}es`,
  eu: `${STRESS}ew`,
  nós: `n${STRESS}ɔs`,
  meu: `m${STRESS}ew`,
  meus: `m${STRESS}ews`,
  minha: `m${STRESS}iɲɐ`,
  minhas: `m${STRESS}iɲɐs`,
  seu: `s${STRESS}ew`,
  seus: `s${STRESS}ews`,
  sua: `s${STRESS}uɐ`,
  suas: `s${STRESS}uɐs`,
  ter: `t${STRESS}eʁ`,
  tem: `t${STRESS}e${TILDE}j`,
  têm: `t${STRESS}e${TILDE}j`,
  ser: `s${STRESS}eʁ`,
  foi: `f${STRESS}oj`,
  são: `s${STRESS}ɐ${TILDE}w`,
  está: `est${STRESS}a`,
  estão: `est${STRESS}ɐ${TILDE}w`,
  tá: `t${STRESS}a`,
  vai: `v${STRESS}aj`,
  vou: `v${STRESS}ow`,
  vão: `v${STRESS}ɐ${TILDE}w`,
  fazer: `faz${STRESS}eʁ`,
  pode: `p${STRESS}ɔʤi`,
  nota: `n${STRESS}ɔtɐ`,
  notas: `n${STRESS}ɔtɐs`,
  voz: `v${STRESS}ɔs`,
  olá: `ol${STRESS}a`,
  oi: `${STRESS}oj`,
  nova: `n${STRESS}ɔvɐ`,
  novo: `n${STRESS}ovʊ`,
  novas: `n${STRESS}ɔvɐs`,
  novos: `n${STRESS}ovʊs`,
  mel: `m${STRESS}ɛw`,
  sol: `s${STRESS}ɔw`,
  dez: `d${STRESS}ɛs`,
  sete: `s${STRESS}ɛʧi`,
  nove: `n${STRESS}ɔvi`,
  café: `kaf${STRESS}ɛ`,
  ideia: `id${STRESS}ɛjɐ`,
  ideias: `id${STRESS}ɛjɐs`,
  táxi: `t${STRESS}aksi`,
  táxis: `t${STRESS}aksis`,
  fixo: `f${STRESS}iksʊ`,
  fixa: `f${STRESS}iksɐ`,
  anexo: `an${STRESS}ɛksʊ`,
  complexo: `ko${TILDE}pl${STRESS}ɛksʊ`,
  próximo: `pɾ${STRESS}ɔsimʊ`,
  próxima: `pɾ${STRESS}ɔsimɐ`,
  máximo: `m${STRESS}asimʊ`,
  máxima: `m${STRESS}asimɐ`,
  texto: `t${STRESS}estʊ`,
  textos: `t${STRESS}estʊs`,
  sexta: `s${STRESS}estɐ`,
  sexto: `s${STRESS}estʊ`,
  trouxe: `tɾ${STRESS}owsi`,
  auxílio: `aws${STRESS}iljʊ`,
  sexo: `s${STRESS}ɛksʊ`,
  nexo: `n${STRESS}ɛksʊ`,
  reflexo: `ʁefl${STRESS}ɛksʊ`,
  fluxo: `fl${STRESS}uksʊ`,
  tóxico: `t${STRESS}ɔksikʊ`,
  oxigênio: `oksiʒ${STRESS}enju`,
  quatro: `kw${STRESS}atɾʊ`,
  quando: `kw${STRESS}ɐ${TILDE}dʊ`,
  quanto: `kw${STRESS}ɐ${TILDE}tʊ`,
  quanta: `kw${STRESS}ɐ${TILDE}tɐ`,
  qual: `kw${STRESS}aw`,
  quase: `kw${STRESS}azi`,
  quadro: `kw${STRESS}adɾʊ`,
  quarto: `kw${STRESS}aʁtʊ`,
  quarenta: `kwaɾ${STRESS}e${TILDE}tɐ`,
  cinquenta: `si${TILDE}kw${STRESS}e${TILDE}tɐ`,
  tranquilo: `tɾɐ${TILDE}kw${STRESS}ilʊ`,
  frequente: `fɾekw${STRESS}e${TILDE}ʧi`,
  água: `${STRESS}a${IPA_G}wɐ`,
  águas: `${STRESS}a${IPA_G}wɐs`,
  língua: `l${STRESS}i${TILDE}${IPA_G}wɐ`,
  régua: `ʁ${STRESS}ɛ${IPA_G}wɐ`,
  guitarra: `${IPA_G}it${STRESS}aʁɐ`,
  guerra: `${IPA_G}${STRESS}ɛʁɐ`,
};

const PT_ACCENT_REGEX = /[áâãàéêíóôõú]/;
const PT_VOWEL_CHARS = new Set([
  'a',
  'á',
  'â',
  'ã',
  'à',
  'e',
  'é',
  'ê',
  'i',
  'í',
  'o',
  'ó',
  'ô',
  'õ',
  'u',
  'ú',
  'ü',
]);

function isPtVowel(ch: string | undefined): boolean {
  return Boolean(ch && PT_VOWEL_CHARS.has(ch));
}

function isPtFrontVowel(ch: string | undefined): boolean {
  return ch === 'e' || ch === 'é' || ch === 'ê' || ch === 'i' || ch === 'í';
}

function isVoicedConsonantChar(ch: string | undefined): boolean {
  return Boolean(
    ch && ['b', 'd', 'g', 'j', 'l', 'm', 'n', 'r', 'v', 'z'].includes(ch),
  );
}

interface PtVowelSlot {
  start: number;
  end: number; // exclusive
  hasExplicitAccent: boolean;
}

function collectPtVowelSlots(word: string): PtVowelSlot[] {
  const slots: PtVowelSlot[] = [];
  let i = 0;
  while (i < word.length) {
    // Pula 'u' mudo de qu/gu + e/i
    if (
      (word[i] === 'q' || word[i] === 'g') &&
      word[i + 1] === 'u' &&
      isPtFrontVowel(word[i + 2])
    ) {
      i += 2;
      continue;
    }

    if (!isPtVowel(word[i])) {
      i += 1;
      continue;
    }

    const start = i;
    let end = i + 1;
    // Agrupa ditongo / tritongo básico (ex: ai, ei, oi, ui, au, eu, ou, ão, ãe, õe)
    while (end < word.length && isPtVowel(word[end])) {
      const prev = word[end - 1];
      const curr = word[end];
      // Se a vogal atual tem acento explícito (ex: saída -> sa-í-da), quebra hiato
      if (PT_ACCENT_REGEX.test(curr)) {
        break;
      }
      // Hiatos comuns após i/u tônico ou duas vogais abertas
      const isGlide =
        curr === 'i' ||
        curr === 'u' ||
        curr === 'o' && (prev === 'ã' || prev === 'a' || prev === 'e') ||
        curr === 'e' && (prev === 'ã' || prev === 'õ');
      if (!isGlide) {
        break;
      }
      end += 1;
    }

    const slice = word.slice(start, end);
    slots.push({
      start,
      end,
      hasExplicitAccent: PT_ACCENT_REGEX.test(slice),
    });
    i = end;
  }
  return slots;
}

function findStressedSlotIndex(word: string, slots: PtVowelSlot[]): number {
  if (slots.length <= 1) return 0;

  // 1. Acento gráfico explícito (prioriza último acento se houver ã/õ + á/é)
  for (let i = slots.length - 1; i >= 0; i -= 1) {
    if (/[áâéêíóôú]/.test(word.slice(slots[i].start, slots[i].end))) {
      return i;
    }
  }
  for (let i = slots.length - 1; i >= 0; i -= 1) {
    if (slots[i].hasExplicitAccent) {
      return i;
    }
  }

  // 2. Regra de oxítona vs paroxítona no português
  // Terminadas em a(s), e(s), o(s), am, em, ens -> paroxítona
  if (/(?:[aeo]s?|am|ems?|ens)$/.test(word)) {
    return Math.max(0, slots.length - 2);
  }
  // Demais terminações (i, u, r, l, z, x, im, om, um, ão) -> oxítona
  return slots.length - 1;
}

function baseVowelSound(ch: string): { ipa: string; nasal?: boolean } {
  switch (ch) {
    case 'á':
    case 'à':
      return { ipa: 'a' };
    case 'â':
      return { ipa: 'ɐ' };
    case 'ã':
      return { ipa: `ɐ${TILDE}`, nasal: true };
    case 'é':
      return { ipa: 'ɛ' };
    case 'ê':
      return { ipa: 'e' };
    case 'í':
      return { ipa: 'i' };
    case 'ó':
      return { ipa: 'ɔ' };
    case 'ô':
      return { ipa: 'o' };
    case 'õ':
      return { ipa: `o${TILDE}`, nasal: true };
    case 'ú':
    case 'ü':
      return { ipa: 'u' };
    default:
      return { ipa: ch };
  }
}

function phonemizePortugueseWord(rawWord: string): string {
  const word = rawWord.toLowerCase();
  if (!word) return '';

  const lex = PT_LEXICON[word];
  if (lex) return lex;

  const slots = collectPtVowelSlots(word);
  if (slots.length === 0) return '';

  const stressedSlotIdx = findStressedSlotIndex(word, slots);
  const slotByStart = new Map<number, number>();
  slots.forEach((slot, idx) => slotByStart.set(slot.start, idx));

  const out: string[] = [];
  let i = 0;

  while (i < word.length) {
    const ch = word[i];
    const next = word[i + 1];
    const next2 = word[i + 2];
    const prev = i > 0 ? word[i - 1] : undefined;

    // 1. Vogais (núcleo silábico)
    if (slotByStart.has(i)) {
      const slotIdx = slotByStart.get(i)!;
      const slot = slots[slotIdx];
      const isStressed = slotIdx === stressedSlotIdx;
      const isFinalSlot = slotIdx === slots.length - 1;
      const afterSlot = word.slice(slot.end);
      const isWordFinalOpen =
        afterSlot === '' || (afterSlot === 's' && slot.end + 1 === word.length);

      if (isStressed && (slots.length > 1 || word.length > 1)) {
        out.push(STRESS);
      }

      const rawSlice = word.slice(slot.start, slot.end);
      const codaConsonant = word[slot.end];
      const afterCoda = word[slot.end + 1];
      const isNasalCoda =
        (codaConsonant === 'm' || codaConsonant === 'n') &&
        (!afterCoda || !isPtVowel(afterCoda));

      // Casos especiais de ditongos finais em português: -am, -em, -ens, -ão, -ãe, -õe
      if (isFinalSlot && !isStressed && rawSlice === 'a' && afterSlot === 'm') {
        out.push(`ɐ${TILDE}w`);
        i = word.length;
        continue;
      }

      if (
        rawSlice === 'e' &&
        (afterSlot === 'm' || afterSlot === 'ns') &&
        isFinalSlot
      ) {
        out.push(`e${TILDE}j`);
        if (afterSlot === 'ns') out.push('s');
        i = word.length;
        continue;
      }

      if (rawSlice === 'ão') {
        out.push(`ɐ${TILDE}w`);
        i = slot.end;
        continue;
      }
      if (rawSlice === 'ãe') {
        out.push(`ɐ${TILDE}j`);
        i = slot.end;
        continue;
      }
      if (rawSlice === 'õe') {
        out.push(`o${TILDE}j`);
        i = slot.end;
        continue;
      }

      // Redução átona final no PT-BR (-a -> ɐ, -o -> ʊ, -e -> i)
      if (!isStressed && isFinalSlot && isWordFinalOpen && rawSlice.length === 1) {
        if (rawSlice === 'a') {
          out.push('ɐ');
          i = slot.end;
          continue;
        }
        if (rawSlice === 'o') {
          out.push('ʊ');
          i = slot.end;
          continue;
        }
        if (rawSlice === 'e') {
          out.push('i');
          i = slot.end;
          continue;
        }
      }

      // Emissão de vogal + glide se houver ditongo
      for (let vIdx = 0; vIdx < rawSlice.length; vIdx += 1) {
        const vChar = rawSlice[vIdx];
        if (vIdx > 0) {
          if (vChar === 'i' || vChar === 'e') {
            out.push('j');
          } else if (vChar === 'u' || vChar === 'o') {
            out.push('w');
          } else {
            out.push(baseVowelSound(vChar).ipa);
          }
          continue;
        }

        const mapped = baseVowelSound(vChar);
        if (isNasalCoda && !mapped.nasal) {
          const base =
            mapped.ipa === 'a' || mapped.ipa === 'ɐ'
              ? 'ɐ'
              : mapped.ipa === 'ɛ' || mapped.ipa === 'e'
                ? 'e'
                : mapped.ipa === 'ɔ' || mapped.ipa === 'o'
                  ? 'o'
                  : mapped.ipa;
          out.push(`${base}${TILDE}`);
        } else {
          out.push(mapped.ipa);
        }
      }

      i = isNasalCoda ? slot.end + 1 : slot.end;
      continue;
    }

    // 2. Consoantes e dígrafos
    if (ch === 'h') {
      i += 1;
      continue;
    }

    if (ch === 'c' && next === 'h') {
      out.push('ʃ');
      i += 2;
      continue;
    }
    if (ch === 'l' && next === 'h') {
      out.push('ʎ');
      i += 2;
      continue;
    }
    if (ch === 'n' && next === 'h') {
      out.push('ɲ');
      i += 2;
      continue;
    }
    if (ch === 'r' && next === 'r') {
      out.push('ʁ');
      i += 2;
      continue;
    }
    if (ch === 's' && next === 's') {
      out.push('s');
      i += 2;
      continue;
    }
    if ((ch === 's' || ch === 'x') && next === 'c' && isPtFrontVowel(next2)) {
      out.push('s');
      i += 2;
      continue;
    }
    if (ch === 's' && next === 'ç') {
      out.push('s');
      i += 2;
      continue;
    }

    if (ch === 'q' && next === 'u') {
      out.push('k');
      if (isPtFrontVowel(next2)) {
        i += 2;
      } else {
        out.push('w');
        i += 2;
      }
      continue;
    }

    if (ch === 'g' && next === 'u' && isPtFrontVowel(next2)) {
      out.push(IPA_G);
      i += 2;
      continue;
    }

    if (ch === 'g') {
      out.push(isPtFrontVowel(next) ? 'ʒ' : IPA_G);
      i += 1;
      continue;
    }

    if (ch === 'j') {
      out.push('ʒ');
      i += 1;
      continue;
    }

    if (ch === 'ç') {
      out.push('s');
      i += 1;
      continue;
    }

    if (ch === 'c') {
      out.push(isPtFrontVowel(next) ? 's' : 'k');
      i += 1;
      continue;
    }

    // Palatalização brasileira de t/d diante de i ou -e final átono
    if (ch === 't') {
      const isFinalUnstressedE =
        (next === 'e' || (next === 'e' && next2 === 's')) &&
        i + 1 === word.length - (next2 === 's' ? 2 : 1) &&
        stressedSlotIdx < slots.length - 1;
      if (next === 'i' || next === 'í' || isFinalUnstressedE) {
        out.push('ʧ');
      } else {
        out.push('t');
      }
      i += 1;
      continue;
    }

    if (ch === 'd') {
      const isFinalUnstressedE =
        (next === 'e' || (next === 'e' && next2 === 's')) &&
        i + 1 === word.length - (next2 === 's' ? 2 : 1) &&
        stressedSlotIdx < slots.length - 1;
      if (next === 'i' || next === 'í' || isFinalUnstressedE) {
        out.push('ʤ');
      } else {
        out.push('d');
      }
      i += 1;
      continue;
    }

    // Vocalização do L em coda no PT-BR (sol -> sɔw, alto -> awtʊ)
    if (ch === 'l') {
      if (!next || !isPtVowel(next)) {
        out.push('w');
      } else {
        out.push('l');
      }
      i += 1;
      continue;
    }

    // R forte (início, após n/l/s, ou final de sílaba/palavra) vs tepe intervocálico/encontro
    if (ch === 'r') {
      const afterNls = prev === 'n' || prev === 'l' || prev === 's';
      const inCoda = !next || !isPtVowel(next);
      if (i === 0 || afterNls || inCoda) {
        out.push('ʁ');
      } else {
        out.push('ɾ');
      }
      i += 1;
      continue;
    }

    // S intervocálico ou em coda diante de consoante sonora
    if (ch === 's') {
      if (prev && isPtVowel(prev) && next && isPtVowel(next)) {
        out.push('z');
      } else if ((!next || !isPtVowel(next)) && isVoicedConsonantChar(next)) {
        out.push('z');
      } else {
        out.push('s');
      }
      i += 1;
      continue;
    }

    if (ch === 'z') {
      out.push(!next ? 's' : 'z');
      i += 1;
      continue;
    }

    if (ch === 'x') {
      if (i === 0) {
        out.push('ʃ');
      } else if (i === 1 && prev === 'e' && next && isPtVowel(next)) {
        out.push('z');
      } else {
        out.push('ʃ');
      }
      i += 1;
      continue;
    }

    if (ch === 'k' || ch === 'w' || ch === 'y') {
      out.push(ch === 'y' ? 'i' : ch === 'w' ? 'w' : 'k');
      i += 1;
      continue;
    }

    if (
      ch === 'b' ||
      ch === 'd' ||
      ch === 'f' ||
      ch === 'm' ||
      ch === 'n' ||
      ch === 'p' ||
      ch === 'v'
    ) {
      out.push(ch);
      i += 1;
      continue;
    }

    i += 1;
  }

  return out.join('');
}

// Regras diretas de Espanhol (es-ES) para Kokoro IPA
function phonemizeSpanishWord(rawWord: string): string {
  const word = rawWord.toLowerCase();
  if (!word) return '';

  const slots: PtVowelSlot[] = [];
  for (let i = 0; i < word.length; i += 1) {
    if (
      (word[i] === 'q' || word[i] === 'g') &&
      word[i + 1] === 'u' &&
      (word[i + 2] === 'e' ||
        word[i + 2] === 'é' ||
        word[i + 2] === 'i' ||
        word[i + 2] === 'í')
    ) {
      i += 1;
      continue;
    }
    if ('aeiouáéíóúü'.includes(word[i])) {
      slots.push({
        start: i,
        end: i + 1,
        hasExplicitAccent: 'áéíóú'.includes(word[i]),
      });
    }
  }
  if (slots.length === 0) return '';

  let stressedIdx = slots.findIndex((s) => s.hasExplicitAccent);
  if (stressedIdx === -1) {
    if (slots.length === 1) {
      stressedIdx = 0;
    } else if (/[aeiouns]$/.test(word)) {
      stressedIdx = Math.max(0, slots.length - 2);
    } else {
      stressedIdx = slots.length - 1;
    }
  }

  const slotMap = new Map<number, number>();
  slots.forEach((s, idx) => slotMap.set(s.start, idx));

  const out: string[] = [];
  let i = 0;
  while (i < word.length) {
    const ch = word[i];
    const next = word[i + 1];
    const next2 = word[i + 2];

    if (slotMap.has(i)) {
      const idx = slotMap.get(i)!;
      if (idx === stressedIdx && slots.length > 1) {
        out.push(STRESS);
      }
      const mapV: Record<string, string> = {
        á: 'a',
        é: 'e',
        í: 'i',
        ó: 'o',
        ú: 'u',
        ü: 'u',
      };
      out.push(mapV[ch] ?? ch);
      i += 1;
      continue;
    }

    if (ch === 'h') {
      i += 1;
      continue;
    }
    if (ch === 'c' && next === 'h') {
      out.push('ʧ');
      i += 2;
      continue;
    }
    if (ch === 'l' && next === 'l') {
      out.push('ʎ');
      i += 2;
      continue;
    }
    if (ch === 'r' && next === 'r') {
      out.push('r');
      i += 2;
      continue;
    }
    if (ch === 'q' && next === 'u') {
      out.push('k');
      i += next2 === 'e' || next2 === 'é' || next2 === 'i' || next2 === 'í' ? 2 : 1;
      continue;
    }
    if (
      ch === 'g' &&
      next === 'u' &&
      (next2 === 'e' || next2 === 'é' || next2 === 'i' || next2 === 'í')
    ) {
      out.push(IPA_G);
      i += 2;
      continue;
    }
    if (ch === 'ñ') {
      out.push('ɲ');
      i += 1;
      continue;
    }
    if (ch === 'j') {
      out.push('x');
      i += 1;
      continue;
    }
    if (ch === 'g') {
      const front =
        next === 'e' || next === 'é' || next === 'i' || next === 'í';
      out.push(front ? 'x' : IPA_G);
      i += 1;
      continue;
    }
    if (ch === 'c') {
      const front =
        next === 'e' || next === 'é' || next === 'i' || next === 'í';
      out.push(front ? 'θ' : 'k');
      i += 1;
      continue;
    }
    if (ch === 'z') {
      out.push('θ');
      i += 1;
      continue;
    }
    if (ch === 'v') {
      out.push('b');
      i += 1;
      continue;
    }
    if (ch === 'r') {
      out.push(i === 0 ? 'r' : 'ɾ');
      i += 1;
      continue;
    }
    if (ch === 'y') {
      out.push(!next ? 'i' : 'ʝ');
      i += 1;
      continue;
    }
    if (ch === 'x') {
      out.push('ks');
      i += 1;
      continue;
    }
    if ('bdfklmnpst'.includes(ch)) {
      out.push(ch);
      i += 1;
      continue;
    }

    i += 1;
  }

  return out.join('');
}

function sanitizeForKokoroVocab(phonemes: string): string {
  let cleaned = '';
  for (const ch of phonemes) {
    if (KOKORO_ALLOWED_CHARS.has(ch)) {
      cleaned += ch;
    }
  }
  return cleaned.replace(/\s+/g, ' ').trim();
}

export function phonemizeTextForKokoro(
  rawText: string,
  language: 'pt-BR' | 'es-ES',
): string {
  const normalized =
    language === 'pt-BR'
      ? normalizePortugueseForTts(rawText)
      : rawText
          .replace(/[\u{1F300}-\u{1FAFF}]/gu, ' ')
          .replace(/^\s{0,3}#{1,6}\s+/gm, '')
          .replace(/\*\*|__|~~|`/g, '')
          .replace(/\[(\d+)\]/g, '')
          .replace(/[•·●○▪▫◆◇★☆✓✔☐☑✅❌]/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();

  if (!normalized) return '';

  const wordPhonemizer =
    language === 'pt-BR' ? phonemizePortugueseWord : phonemizeSpanishWord;

  // Preserva pontuação e espaços entre palavras
  const tokens = normalized.split(/([A-Za-zÀ-ÿ]+|\s+|[;:,.!?—…"()“”]+)/g);
  const parts: string[] = [];

  for (const token of tokens) {
    if (!token) continue;
    if (/^[A-Za-zÀ-ÿ]+$/.test(token)) {
      parts.push(wordPhonemizer(token));
    } else if (/^\s+$/.test(token)) {
      parts.push(' ');
    } else {
      const mappedPunct = token.replace(/[¡¿]/g, '');
      parts.push(mappedPunct);
    }
  }

  return sanitizeForKokoroVocab(parts.join(''));
}
