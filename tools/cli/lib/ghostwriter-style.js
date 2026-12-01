'use strict';

// Deterministic style measures for Ghostwriter. Nothing here calls a model or the network.
// The measures describe a text; they never estimate its origin, its authorship or its quality.
// Every measure abstains with status "insufficient-data" below its minimum length.

const crypto = require('node:crypto');
const { TextDecoder } = require('node:util');
const fs = require('node:fs');
const path = require('node:path');

const TOOL_VERSION = '1.0.0';
const SCHEMA_VERSION = 1;
const MAX_BYTES = 2 * 1024 * 1024;
const MATTR_WINDOW = 50;
const MTLD_THRESHOLD = 0.72;
const NGRAM_SIZES = [3, 4, 5];
const MINIMUMS = Object.freeze({
  sentences: 8,
  paragraphs: 4,
  lexicalWords: 100,
  punctuationWords: 100,
  openerSentences: 6,
  ngramWords: 150,
  functionWordWords: 100,
  guardWords: 30,
  baselineSamples: 3,
  baselineWords: 1500,
  distanceWords: 300,
});
const GUARD_DEFAULTS = Object.freeze({
  maxEditRatio: 0.5,
  minLengthRatio: 0.5,
  maxLengthRatio: 1.3,
  minPreservedShare: null,
});
const Z_LIMIT = 2;
const DELTA_WORDS = 100;
const DELTA_BAND_FACTOR = 1.2;
// Product of the two token counts above which the edit distance is not computed.
const MAX_EDIT_CELLS = 25_000_000;
const FUNCTION_WORDS_FILE = path.resolve(
  __dirname,
  '../../../src/bmad-plus/packs/pack-ghostwriter/catalog/function-words.json'
);

const PUNCTUATION_CLASSES = [
  'comma',
  'semicolon',
  'colon',
  'period',
  'question',
  'exclamation',
  'ellipsis',
  'dash',
  'parenthesis',
  'quote',
];

const BASELINE_METRICS = [
  'sentenceLength.mean',
  'sentenceLength.cv',
  'paragraphLength.cv',
  'mattr.value',
  'mtld.value',
  ...PUNCTUATION_CLASSES.map((name) => 'punctuation.per1000.' + name),
  'punctuation.entropy',
  'openers.repeatedShare',
  'ngrams.per1000',
  'functionWords.rate',
];

// Abbreviations whose final period does not end a sentence. Lowercase, without the period.
const ABBREVIATIONS = {
  en: ['mr', 'mrs', 'ms', 'dr', 'prof', 'sr', 'jr', 'st', 'vs', 'e.g', 'i.e', 'fig', 'cf'],
  fr: [
    'm',
    'mm',
    'mme',
    'mmes',
    'mlle',
    'dr',
    'pr',
    'me',
    'st',
    'ste',
    'p',
    'pp',
    'cf',
    'av',
    'fig',
    'chap',
    'vol',
    'env',
  ],
  es: ['sr', 'sra', 'srta', 'dr', 'dra', 'ud', 'uds', 'av', 'p', 'pág', 'cf', 'vol', 'núm', 'fig'],
  'pt-BR': [
    'sr',
    'sra',
    'srta',
    'dr',
    'dra',
    'prof',
    'profa',
    'av',
    'p',
    'pág',
    'cf',
    'vol',
    'fig',
  ],
};

// French elided forms are split from the following word: "l'homme" counts as "l'" + "homme".
const FRENCH_ELISION = /^(l|d|j|qu|n|s|c|m|t|jusqu|lorsqu|puisqu|quoiqu|presqu)'(?=\p{L})/u;
const FRENCH_ELIDABLE = /^(?:l|d|j|qu|n|s|c|m|t|jusqu|lorsqu|puisqu|quoiqu|presqu)$/u;

// Address forms. Single tokens, or two-token sequences written "a b".
const ADDRESS_FORMS = {
  fr: {
    informal: ['tu', 'te', "t'", 'toi', 'ta', 'tes', 'tien', 'tienne'],
    formal: ['vous', 'votre', 'vos', 'vôtre'],
  },
  es: {
    informal: ['tú', 'ti', 'contigo', 'vosotros', 'vosotras', 'vuestro', 'vuestra', 'os'],
    formal: ['usted', 'ustedes'],
  },
  'pt-BR': {
    informal: ['tu', 'ti', 'contigo', 'teu', 'tua', 'teus', 'tuas'],
    neutral: ['você', 'vocês'],
    formal: ['o senhor', 'a senhora', 'os senhores', 'as senhoras'],
  },
};

// Approximates default word boundaries: apostrophes and periods join letters, commas and periods join digits.
const FALLBACK_WORD =
  /\p{N}+(?:[.,]\p{N}+)+|[\p{L}\p{M}\p{N}\p{Pc}]+(?:['’.][\p{L}\p{M}\p{N}\p{Pc}]+)*/gu;

class StyleInputError extends Error {}

function round(value, digits = 4) {
  if (value === null || value === undefined || !Number.isFinite(value)) return null;
  const factor = 10 ** digits;
  const rounded = Math.round(value * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function compare(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

function normalizeLanguage(value) {
  const lower = String(value || '')
    .trim()
    .toLowerCase()
    .replace(/_/g, '-');
  if (lower === 'en' || lower.startsWith('en-')) return 'en';
  if (lower === 'fr' || lower.startsWith('fr-')) return 'fr';
  if (lower === 'es' || lower.startsWith('es-')) return 'es';
  if (lower === 'pt' || lower === 'pt-br') return 'pt-BR';
  throw new StyleInputError(
    'Unsupported language "' + String(value) + '". Use en, fr, es or pt-BR.'
  );
}

let functionWordCache = null;
function loadFunctionWords() {
  if (!functionWordCache) {
    const data = JSON.parse(fs.readFileSync(FUNCTION_WORDS_FILE, 'utf8'));
    const sets = {};
    for (const [language, words] of Object.entries(data.languages)) sets[language] = new Set(words);
    functionWordCache = { listVersion: data.listVersion, sets };
  }
  return functionWordCache;
}

function decode(input) {
  let text;
  if (typeof input === 'string') {
    if (Buffer.byteLength(input, 'utf8') > MAX_BYTES) return { error: 'Input exceeds 2 MiB.' };
    text = input;
  } else if (input instanceof Uint8Array) {
    if (input.length > MAX_BYTES) return { error: 'Input exceeds 2 MiB.' };
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(input);
    } catch {
      return { error: 'Input is not valid UTF-8.' };
    }
  } else {
    throw new TypeError('Style input must be a string or a Buffer.');
  }
  if (typeof text.isWellFormed === 'function' && !text.isWellFormed())
    return { error: 'Input contains unpaired surrogates.' };
  return { text: text.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n') };
}

// ---------------------------------------------------------------------------
// Prose extraction: keep the writer's prose, set aside code, links, tables and quotations.

function maskInlineCode(line) {
  const runs = Array.from(line.matchAll(/`+/g), (m) => ({ start: m.index, len: m[0].length }));
  if (!runs.length) return line;
  const byLength = new Map();
  runs.forEach((run, i) => {
    if (!byLength.has(run.len)) byLength.set(run.len, []);
    byLength.get(run.len).push(i);
  });
  const cursor = new Map();
  let out = '';
  let plain = 0;
  let i = 0;
  while (i < runs.length) {
    const run = runs[i];
    const list = byLength.get(run.len);
    let k = cursor.get(run.len) || 0;
    while (k < list.length && list[k] <= i) k++;
    cursor.set(run.len, k);
    if (k >= list.length) {
      i++;
      continue;
    }
    const close = runs[list[k]];
    out += line.slice(plain, run.start) + ' ';
    plain = close.start + close.len;
    i = list[k] + 1;
  }
  return out + line.slice(plain);
}

const INLINE_MASKS = [
  [/!\[[^[\]\n]{0,500}\]\([^()\n]{0,2048}\)/g, ' '],
  [/\[([^[\]\n]{0,500})\]\([^()\n]{0,2048}\)/g, '$1'],
  [/\[([^[\]\n]{0,500})\]\[[^[\]\n]{0,200}\]/g, '$1'],
  [/<[A-Za-z][A-Za-z0-9+.-]{1,31}:[^\s<>]{0,2048}>/g, ' '],
  [/<\/?[A-Za-z][A-Za-z0-9-]{0,40}(?:\s[^<>\n]{0,500})?\/?>/g, ' '],
  [/(?<![\p{L}\p{N}])(?:https?|ftp):\/\/[^\s<>"'»”)\]]{1,2048}/giu, ' '],
  [/(?<![\p{L}\p{N}.])www\.[^\s<>"'»”)\]]{1,2048}/giu, ' '],
  [
    /(?<![\p{L}\p{N}._%+-])[\p{L}\p{N}._%+-]{1,64}@[\p{L}\p{N}-]{1,63}(?:\.[\p{L}\p{N}-]{1,63}){1,8}/gu,
    ' ',
  ],
  [/\{\{?[^{}\n]{0,200}\}?\}/g, ' '],
  [/%(?:\d+\$)?[sdif](?![\p{L}])/gu, ' '],
];

function maskInline(text) {
  let out = maskInlineCode(text);
  for (const [pattern, replacement] of INLINE_MASKS) out = out.replace(pattern, replacement);
  return out;
}

const FENCE = /^ {0,3}(`{3,}|~{3,})/;
const HEADING = /^ {0,3}#{1,6}(?:[ \t]+|$)/;
const LIST_ITEM = /^ {0,3}(?:[-*+]|\d{1,9}[.)])[ \t]+(?=\S)/;
const SETEXT = /^ {0,3}(?:=+|-+)[ \t]*$/;
const THEMATIC = /^ {0,3}(?:(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})$/;
const TABLE = /^ {0,3}\|/;
const QUOTE = /^ {0,3}>/;
const HTML_LINE = /^ {0,3}<\/?[A-Za-z][^>]{0,500}>[ \t]*$/;

function extractBlocks(text, format) {
  const lines = text.split('\n');
  const blocks = [];
  const structure = {
    headings: 0,
    listItems: 0,
    paragraphs: 0,
    tableRows: 0,
    quotedLines: 0,
    codeBlocks: 0,
  };
  let current = null;
  let fence = '';
  const close = () => {
    if (current) {
      current.text = maskInline(current.lines.join(' '));
      delete current.lines;
      blocks.push(current);
    }
    current = null;
  };
  let start = 0;
  if (format === 'markdown' && /^(?:---|\+\+\+)[ \t]*$/.test(lines[0] || '')) {
    const marker = lines[0].trim();
    for (let i = 1; i < lines.length; i++) {
      const line = lines[i].trim();
      if (line === marker || (marker === '---' && line === '...')) {
        start = i + 1;
        break;
      }
    }
  }
  for (let i = start; i < lines.length; i++) {
    const line = lines[i];
    if (format !== 'markdown') {
      if (!line.trim()) close();
      else if (current) current.lines.push(line);
      else current = { kind: 'paragraph', lines: [line] };
      continue;
    }
    if (fence) {
      const m = line.match(FENCE);
      if (
        m &&
        m[1][0] === fence[0] &&
        m[1].length >= fence.length &&
        !line.slice(m[0].length).trim()
      )
        fence = '';
      continue;
    }
    const fenceOpen = line.match(FENCE);
    if (fenceOpen) {
      close();
      fence = fenceOpen[1];
      structure.codeBlocks++;
      continue;
    }
    if (!line.trim()) {
      close();
      continue;
    }
    if (/^(?: {4}|\t)/.test(line) && !current) {
      // Indented code: only when it does not continue a paragraph or a list item.
      if (!blocks.length || blocks[blocks.length - 1].kind !== 'list-item') {
        structure.codeBlocks++;
        while (i + 1 < lines.length && /^(?: {4}|\t)/.test(lines[i + 1])) i++;
        continue;
      }
    }
    if (
      current &&
      current.kind === 'paragraph' &&
      current.lines.length === 1 &&
      SETEXT.test(line)
    ) {
      current = null;
      structure.headings++;
      continue;
    }
    if (THEMATIC.test(line)) {
      close();
      continue;
    }
    if (HEADING.test(line)) {
      close();
      structure.headings++;
      continue;
    }
    if (TABLE.test(line)) {
      close();
      structure.tableRows++;
      continue;
    }
    if (QUOTE.test(line)) {
      close();
      structure.quotedLines++;
      continue;
    }
    if (HTML_LINE.test(line)) {
      close();
      continue;
    }
    const item = line.match(LIST_ITEM);
    if (item) {
      close();
      structure.listItems++;
      current = { kind: 'list-item', lines: [line.slice(item[0].length)] };
      continue;
    }
    if (current) current.lines.push(line.trim());
    else current = { kind: 'paragraph', lines: [line.trim()] };
  }
  close();
  structure.paragraphs = blocks.filter((block) => block.kind === 'paragraph').length;
  return { blocks, structure };
}

// ---------------------------------------------------------------------------
// Tokens and sentences.

const PIECE = 256;
// A cut after a character is safe when the character can neither belong to a word nor join
// two word parts, and the next character does not attach to it (combining mark, format control).
const NEVER_CUT = /[\p{L}\p{M}\p{N}\p{Pc}\p{Cf}]/u;
const JOINER = /['’.,:;·]/u;
const ATTACHES = /[\p{M}\p{Cf}]/u;
const ALNUM = /[\p{L}\p{N}]/u;

function safeCut(text, i) {
  const char = text[i];
  const code = text.charCodeAt(i);
  if (code >= 0xd800 && code <= 0xdbff) return false;
  if (NEVER_CUT.test(char) || ATTACHES.test(text[i + 1] || '')) return false;
  if (JOINER.test(char) && ALNUM.test(text[i - 1] || '') && ALNUM.test(text[i + 1] || ''))
    return false;
  return true;
}

function* pieces(text) {
  let start = 0;
  while (text.length - start > PIECE) {
    let cut = -1;
    for (let i = start + PIECE; i > start; i--)
      if (safeCut(text, i)) {
        cut = i;
        break;
      }
    if (cut === -1) {
      cut = start + PIECE + 1;
      while (cut < text.length && !safeCut(text, cut)) cut++;
      if (cut >= text.length) break;
    }
    yield [start, text.slice(start, cut + 1)];
    start = cut + 1;
  }
  if (start < text.length) yield [start, text.slice(start)];
}

function createTokenizer(language, segmenter) {
  const useIntl =
    segmenter !== 'fallback' && typeof Intl === 'object' && typeof Intl.Segmenter === 'function';
  if (segmenter === 'intl' && !useIntl)
    throw new StyleInputError('Intl.Segmenter is not available in this Node.js build.');
  const words = useIntl ? new Intl.Segmenter(language, { granularity: 'word' }) : null;
  const tokenize = (input) => {
    // No-break spaces separate words like ordinary spaces; same length, so offsets hold.
    const text = input.replace(/[\u{a0}\u{2007}\u{202f}]/gu, ' ');
    const raw = [];
    if (words) {
      // Segmenting one long string costs more per segment as the string grows, so the text
      // is cut into short pieces at characters where a word boundary always falls.
      for (const [offset, piece] of pieces(text))
        for (const part of words.segment(piece))
          if (part.isWordLike) raw.push(part.segment, offset + part.index);
    } else {
      const pattern = new RegExp(FALLBACK_WORD.source, 'gu');
      let m;
      while ((m = pattern.exec(text))) raw.push(m[0], m.index);
    }
    const tokens = [];
    for (let r = 0; r < raw.length; r += 2) {
      const value = raw[r];
      const index = raw[r + 1];
      let token = value.normalize('NFC').replace(/’/g, "'").toLowerCase();
      if (language === 'fr') {
        const next = text[index + value.length];
        if (FRENCH_ELIDABLE.test(token) && (next === "'" || next === '’')) token += "'";
        const elided = token.match(FRENCH_ELISION);
        if (elided) {
          tokens.push({ token: elided[1] + "'", index });
          token = token.slice(elided[0].length);
        }
      }
      tokens.push({ token, index });
    }
    return tokens;
  };
  return {
    tokenizeIndexed: tokenize,
    tokenize: (text) => tokenize(text).map((entry) => entry.token),
    kind: useIntl ? 'intl' : 'fallback',
  };
}

const isWord = (token) => /\p{L}/u.test(token);

const CLOSERS = /(?:[ \u00a0\u202f]?[»”"’')\]])*/y;
const NEXT = /\s*(\S)?/uy;
const LAST_WORD = /(?:^|[^\p{L}.])([\p{L}][\p{L}.]{0,7})$/u;

function sentenceRanges(text, language) {
  const abbreviations = new Set(ABBREVIATIONS[language] || []);
  const ranges = [];
  let start = 0;
  for (const m of text.matchAll(/[.!?…]+/g)) {
    let end = m.index + m[0].length;
    CLOSERS.lastIndex = end;
    const closers = CLOSERS.exec(text);
    if (closers) end += closers[0].length;
    if (end < text.length && !/\s/.test(text[end])) continue;
    NEXT.lastIndex = end;
    const nextChar = NEXT.exec(text)[1];
    if (nextChar && /\p{Ll}/u.test(nextChar)) continue;
    if (m[0] === '.') {
      const from = Math.max(0, m.index - 16);
      const before = text.slice(from, m.index).match(LAST_WORD);
      // A match that touches a cut window start may be the tail of a longer word.
      if (before && !(from > 0 && before.index === 0 && /\p{L}/u.test(text[from - 1] || ''))) {
        const word = before[1].toLowerCase();
        if (abbreviations.has(word) || /^\p{Lu}$/u.test(before[1])) continue;
      }
    }
    ranges.push([start, end]);
    start = end;
  }
  if (start < text.length) ranges.push([start, text.length]);
  return ranges;
}

function splitSentences(text, language) {
  return sentenceRanges(text, language)
    .map(([start, end]) => text.slice(start, end).trim())
    .filter((sentence) => /\p{L}/u.test(sentence));
}

// ---------------------------------------------------------------------------
// Measures.

function describe(values, population = true) {
  const n = values.length;
  if (!n) return { n: 0, mean: null, sd: null };
  const mean = values.reduce((a, b) => a + b, 0) / n;
  const divisor = population ? n : n - 1;
  const sd =
    divisor > 0 ? Math.sqrt(values.reduce((a, b) => a + (b - mean) ** 2, 0) / divisor) : null;
  return { n, mean, sd };
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function lengthStats(values, minimum) {
  if (values.length < minimum) return { status: 'insufficient-data', n: values.length, minimum };
  const { n, mean, sd } = describe(values);
  return {
    status: 'ok',
    n,
    mean: round(mean),
    sd: round(sd),
    cv: round(mean > 0 ? sd / mean : null),
    median: round(median(values)),
    min: values.reduce((a, b) => (b < a ? b : a)),
    max: values.reduce((a, b) => (b > a ? b : a)),
  };
}

function mattr(tokens, window = MATTR_WINDOW, minimum = MINIMUMS.lexicalWords) {
  if (tokens.length < Math.max(minimum, window))
    return { status: 'insufficient-data', n: tokens.length, minimum, window };
  const counts = new Map();
  let types = 0;
  const add = (t) => {
    const c = counts.get(t) || 0;
    if (!c) types++;
    counts.set(t, c + 1);
  };
  const remove = (t) => {
    const c = counts.get(t);
    if (c === 1) {
      types--;
      counts.delete(t);
    } else counts.set(t, c - 1);
  };
  for (let i = 0; i < window; i++) add(tokens[i]);
  let sum = types / window;
  for (let i = window; i < tokens.length; i++) {
    remove(tokens[i - window]);
    add(tokens[i]);
    sum += types / window;
  }
  return {
    status: 'ok',
    n: tokens.length,
    window,
    value: round(sum / (tokens.length - window + 1)),
  };
}

function mtldPass(tokens, threshold) {
  let factors = 0;
  let seen = new Set();
  let count = 0;
  for (const token of tokens) {
    seen.add(token);
    count++;
    if (seen.size / count <= threshold) {
      factors++;
      seen = new Set();
      count = 0;
    }
  }
  if (count > 0) factors += (1 - seen.size / count) / (1 - threshold);
  return factors > 0 ? tokens.length / factors : null;
}

function mtld(tokens, threshold = MTLD_THRESHOLD, minimum = MINIMUMS.lexicalWords) {
  if (tokens.length < minimum)
    return { status: 'insufficient-data', n: tokens.length, minimum, threshold };
  const forward = mtldPass(tokens, threshold);
  const backward = mtldPass([...tokens].reverse(), threshold);
  if (forward === null || backward === null)
    return { status: 'insufficient-data', n: tokens.length, minimum, threshold };
  return {
    status: 'ok',
    n: tokens.length,
    threshold,
    value: round((forward + backward) / 2),
    forward: round(forward),
    backward: round(backward),
  };
}

function countPunctuation(text) {
  const count = (pattern) => (text.match(pattern) || []).length;
  return {
    comma: count(/,/g),
    semicolon: count(/;/g),
    colon: count(/(?<!\p{N}):|:(?!\p{N})/gu),
    period: count(/(?<!\.)\.(?![.\p{N}])/gu),
    // An opening Spanish mark is counted only when no closing mark follows it.
    question: count(/\?+/g) + count(/¿(?!¿)(?![^?]{0,400}\?)/g),
    exclamation: count(/!+/g) + count(/¡(?!¡)(?![^!]{0,400}!)/g),
    ellipsis: count(/…|\.{3,}/g),
    dash: count(/[–—]|(?<=\s)-(?=\s)/gu),
    parenthesis: count(/\(/g),
    quote: count(/[«“„]/g) + Math.floor(count(/"/g) / 2),
  };
}

function punctuation(text, words, minimum = MINIMUMS.punctuationWords) {
  if (words < minimum) return { status: 'insufficient-data', n: words, minimum };
  const counts = countPunctuation(text);
  const per1000 = {};
  let total = 0;
  for (const name of PUNCTUATION_CLASSES) {
    per1000[name] = round((counts[name] / words) * 1000, 2);
    total += counts[name];
  }
  let entropy = 0;
  for (const name of PUNCTUATION_CLASSES) {
    if (!counts[name]) continue;
    const p = counts[name] / total;
    entropy -= p * Math.log2(p);
  }
  return { status: 'ok', n: words, counts, per1000, entropy: round(total ? entropy : 0) };
}

function openers(sentenceWords, minimum = MINIMUMS.openerSentences) {
  const firsts = sentenceWords;
  if (firsts.length < minimum) return { status: 'insufficient-data', n: firsts.length, minimum };
  const seen = new Set();
  let repeated = 0;
  const counts = new Map();
  for (const tokens of firsts) {
    const key = tokens.slice(0, 2).join(' ');
    if (seen.has(key)) repeated++;
    seen.add(key);
    counts.set(tokens[0], (counts.get(tokens[0]) || 0) + 1);
  }
  const top = [...counts]
    .filter(([, count]) => count >= 2)
    .sort((a, b) => b[1] - a[1] || compare(a[0], b[0]))
    .slice(0, 5)
    .map(([opener, count]) => ({ opener, count, share: round(count / firsts.length) }));
  return { status: 'ok', n: firsts.length, repeatedShare: round(repeated / firsts.length), top };
}

function ngrams(sentenceWords, words, functionWords, minimum = MINIMUMS.ngramWords) {
  if (words < minimum) return { status: 'insufficient-data', n: words, minimum };
  const byLength = {};
  const repeatedAll = [];
  let extra = 0;
  const tables = new Map(NGRAM_SIZES.map((size) => [size, new Map()]));
  for (const w of sentenceWords) {
    // Run length of function words ending at each position, to skip all-function n-grams.
    let run = 0;
    const runs = w.map((t) => (run = functionWords.has(t) ? run + 1 : 0));
    for (let i = 0; i < w.length; i++) {
      let key = w[i];
      for (
        let size = 2;
        size <= NGRAM_SIZES[NGRAM_SIZES.length - 1] && i + size <= w.length;
        size++
      ) {
        key += ' ' + w[i + size - 1];
        const counts = tables.get(size);
        if (!counts || runs[i + size - 1] >= size) continue;
        counts.set(key, (counts.get(key) || 0) + 1);
      }
    }
  }
  for (const size of NGRAM_SIZES) {
    const counts = tables.get(size);
    let distinct = 0;
    let occurrences = 0;
    for (const [key, count] of counts) {
      if (count < 2) continue;
      distinct++;
      occurrences += count - 1;
      repeatedAll.push({ ngram: key, size, count });
    }
    byLength[size] = { distinctRepeated: distinct, extraOccurrences: occurrences };
    if (size === NGRAM_SIZES[0]) extra = occurrences;
  }
  const top = repeatedAll
    .sort((a, b) => b.size - a.size || b.count - a.count || compare(a.ngram, b.ngram))
    .slice(0, 8);
  return { status: 'ok', n: words, per1000: round((extra / words) * 1000, 2), byLength, top };
}

function addressForms(tokens, language) {
  const forms = ADDRESS_FORMS[language];
  if (!forms) return { status: 'not-applicable' };
  const counts = {};
  const result = { status: 'ok' };
  const byFirst = new Map();
  for (const [group, list] of Object.entries(forms)) {
    result[group] = 0;
    for (const form of list) {
      const parts = form.split(' ');
      if (!byFirst.has(parts[0])) byFirst.set(parts[0], []);
      byFirst.get(parts[0]).push({ group, form, parts });
    }
  }
  for (let i = 0; i < tokens.length; i++) {
    const candidates = byFirst.get(tokens[i]);
    if (!candidates) continue;
    for (const { group, form, parts } of candidates) {
      if (!parts.every((part, k) => tokens[i + k] === part)) continue;
      counts[form] = (counts[form] || 0) + 1;
      result[group]++;
    }
  }
  result.mixed = (result.informal || 0) > 0 && (result.formal || 0) > 0;
  result.forms = Object.fromEntries(Object.entries(counts).sort((a, b) => compare(a[0], b[0])));
  return result;
}

function functionWordProfile(words, set, minimum = MINIMUMS.functionWordWords) {
  const counts = new Map();
  let hits = 0;
  for (const token of words) {
    if (!set.has(token)) continue;
    hits++;
    counts.set(token, (counts.get(token) || 0) + 1);
  }
  const frequencies = Object.fromEntries(
    [...counts]
      .sort((a, b) => compare(a[0], b[0]))
      .map(([word, count]) => [word, round((count / Math.max(words.length, 1)) * 1000, 3)])
  );
  if (words.length < minimum)
    return { status: 'insufficient-data', n: words.length, minimum, frequencies };
  return { status: 'ok', n: words.length, rate: round(hits / words.length), frequencies };
}

function analyse(text, language, options) {
  const format = options.format === 'text' ? 'text' : 'markdown';
  const { blocks, structure } = extractBlocks(text, format);
  const tokenizer = createTokenizer(language, options.segmenter || 'auto');
  const sentenceTokens = [];
  const sentenceWordLists = [];
  const paragraphWords = [];
  const prose = [];
  for (const block of blocks) {
    prose.push(block.text);
    let blockWords = 0;
    // Each block is tokenized once; tokens are then assigned to sentences by offset.
    // A list item is one unit even without final punctuation.
    const tokens = tokenizer.tokenizeIndexed(block.text);
    let k = 0;
    for (const [, end] of sentenceRanges(block.text, language)) {
      const sentence = [];
      while (k < tokens.length && tokens[k].index < end) sentence.push(tokens[k++].token);
      const sentenceWords = sentence.filter(isWord);
      if (!sentenceWords.length) continue;
      sentenceTokens.push(sentence);
      sentenceWordLists.push(sentenceWords);
      blockWords += sentenceWords.length;
    }
    if (block.kind === 'paragraph' && blockWords) paragraphWords.push(blockWords);
  }
  const allTokens = sentenceTokens.flat();
  const words = sentenceWordLists.flat();
  return {
    blocks,
    structure,
    sentenceTokens,
    sentenceWords: sentenceWordLists,
    paragraphWords,
    prose: prose.join('\n'),
    allTokens,
    words,
    tokenizer,
  };
}

function header(language, tokenizerKind) {
  return {
    schemaVersion: SCHEMA_VERSION,
    toolVersion: TOOL_VERSION,
    language,
    segmenter: tokenizerKind,
    icu: (process.versions && process.versions.icu) || null,
  };
}

function styleSignals(input, options = {}) {
  const language = normalizeLanguage(options.language);
  const decoded = decode(input);
  if (decoded.error)
    return { ...header(language, null), status: 'invalid-input', notes: [decoded.error] };
  const a = analyse(decoded.text, language, options);
  const { sets, listVersion } = loadFunctionWords();
  const functionWords = sets[language];
  const words = a.words.length;
  const per1000 = (count) => (words ? round((count / words) * 1000, 2) : null);
  const signals = {
    ...header(language, a.tokenizer.kind),
    status: 'ok',
    counts: {
      words,
      sentences: a.sentenceTokens.length,
      paragraphs: a.paragraphWords.length,
      numbers: a.allTokens.length - words,
    },
    sentenceLength: lengthStats(
      a.sentenceWords.map((w) => w.length),
      MINIMUMS.sentences
    ),
    paragraphLength: lengthStats(a.paragraphWords, MINIMUMS.paragraphs),
    mattr: mattr(a.words),
    mtld: mtld(a.words),
    punctuation: punctuation(a.prose, words),
    openers: openers(a.sentenceWords),
    ngrams: ngrams(a.sentenceWords, words, functionWords),
    addressForms: addressForms(a.words, language),
    structure: {
      ...a.structure,
      headingsPer1000: per1000(a.structure.headings),
      listItemsPer1000: per1000(a.structure.listItems),
      listShare:
        a.structure.listItems + a.structure.paragraphs
          ? round(a.structure.listItems / (a.structure.listItems + a.structure.paragraphs))
          : null,
    },
    functionWords: { listVersion, ...functionWordProfile(a.words, functionWords) },
  };
  const measured = [
    'sentenceLength',
    'paragraphLength',
    'mattr',
    'mtld',
    'punctuation',
    'openers',
    'ngrams',
  ];
  if (!measured.some((key) => signals[key].status === 'ok')) signals.status = 'insufficient-data';
  return signals;
}

// ---------------------------------------------------------------------------
// Over-rewrite guard.

function editDistance(a, b) {
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }
  const n = endA - start;
  const m = endB - start;
  if (!n || !m) return n + m;
  if (n * m > MAX_EDIT_CELLS) return null;
  const ids = new Map();
  const id = (t) => {
    if (!ids.has(t)) ids.set(t, ids.size);
    return ids.get(t);
  };
  const x = Int32Array.from(a.slice(start, endA), id);
  const y = Int32Array.from(b.slice(start, endB), id);
  let prev = new Int32Array(m + 1);
  let curr = new Int32Array(m + 1);
  for (let j = 0; j <= m; j++) prev[j] = j;
  for (let i = 1; i <= n; i++) {
    curr[0] = i;
    const xi = x[i - 1];
    for (let j = 1; j <= m; j++) {
      const cost = xi === y[j - 1] ? 0 : 1;
      const del = prev[j] + 1;
      const ins = curr[j - 1] + 1;
      const sub = prev[j - 1] + cost;
      curr[j] = del < ins ? (del < sub ? del : sub) : ins < sub ? ins : sub;
    }
    [prev, curr] = [curr, prev];
  }
  return prev[m];
}

function rewriteDistance(before, after, options = {}) {
  const language = normalizeLanguage(options.language);
  const thresholds = { ...GUARD_DEFAULTS, ...(options.thresholds || {}) };
  for (const [key, value] of Object.entries(thresholds))
    if (value !== null && (typeof value !== 'number' || !Number.isFinite(value) || value < 0))
      throw new StyleInputError(
        'Guard threshold ' + key + ' must be a non-negative number or null.'
      );
  const left = decode(before);
  const right = decode(after);
  const failure = left.error || right.error;
  if (failure) return { ...header(language, null), status: 'invalid-input', notes: [failure] };
  const a = analyse(left.text, language, options);
  const b = analyse(right.text, language, options);
  const key = (tokens) => tokens.join(' ');
  const afterSentences = new Map();
  for (const tokens of b.sentenceTokens) {
    const k = key(tokens);
    afterSentences.set(k, (afterSentences.get(k) || 0) + 1);
  }
  let preserved = 0;
  for (const tokens of a.sentenceTokens) {
    const k = key(tokens);
    if (afterSentences.get(k)) {
      preserved++;
      afterSentences.set(k, afterSentences.get(k) - 1);
    }
  }
  const total = a.sentenceTokens.length;
  const longest = Math.max(a.allTokens.length, b.allTokens.length);
  const distance = editDistance(a.allTokens, b.allTokens);
  const tokenEditRatio =
    distance === null
      ? { status: 'too-long', maxCells: MAX_EDIT_CELLS }
      : {
          status: longest ? 'ok' : 'insufficient-data',
          distance,
          value: longest ? round(distance / longest) : null,
        };
  const lengthRatio = a.words.length ? round(b.words.length / a.words.length) : null;
  const preservedSentenceShare = {
    status: total ? 'ok' : 'insufficient-data',
    preserved,
    total,
    value: total ? round(preserved / total) : null,
  };
  const guard = {
    status: 'ok',
    thresholds,
    exceeded: false,
    reasons: [],
    requiresJustification: false,
  };
  if (a.words.length < MINIMUMS.guardWords) {
    guard.status = 'insufficient-data';
    guard.minimum = MINIMUMS.guardWords;
  } else {
    if (tokenEditRatio.status !== 'ok') guard.status = 'incomplete';
    else if (thresholds.maxEditRatio !== null && tokenEditRatio.value > thresholds.maxEditRatio)
      guard.reasons.push('edit-ratio-above-ceiling');
    if (thresholds.minLengthRatio !== null && lengthRatio < thresholds.minLengthRatio)
      guard.reasons.push('length-ratio-below-floor');
    if (thresholds.maxLengthRatio !== null && lengthRatio > thresholds.maxLengthRatio)
      guard.reasons.push('length-ratio-above-ceiling');
    if (
      thresholds.minPreservedShare !== null &&
      preservedSentenceShare.status === 'ok' &&
      preservedSentenceShare.value < thresholds.minPreservedShare
    )
      guard.reasons.push('preserved-share-below-floor');
    guard.exceeded = guard.reasons.length > 0;
    guard.requiresJustification = guard.exceeded;
  }
  return {
    ...header(language, a.tokenizer.kind),
    status: 'ok',
    before: { words: a.words.length, tokens: a.allTokens.length, sentences: total },
    after: {
      words: b.words.length,
      tokens: b.allTokens.length,
      sentences: b.sentenceTokens.length,
    },
    tokenEditRatio,
    lengthRatio,
    preservedSentenceShare,
    guard,
  };
}

// ---------------------------------------------------------------------------
// Author baseline.

function readMetric(signals, metric) {
  const [group, ...rest] = metric.split('.');
  const block = signals && signals[group];
  if (!block || block.status !== 'ok') return null;
  let value = block;
  for (const part of rest) value = value === null || value === undefined ? undefined : value[part];
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function frequencyVector(signals) {
  const out = {};
  for (const [word, value] of Object.entries((signals.functionWords || {}).frequencies || {}))
    out[word] = value;
  return out;
}

function selectWords(vectors) {
  const totals = new Map();
  for (const vector of vectors)
    for (const [word, value] of Object.entries(vector))
      totals.set(word, (totals.get(word) || 0) + value);
  return [...totals]
    .sort((a, b) => b[1] - a[1] || compare(a[0], b[0]))
    .slice(0, DELTA_WORDS)
    .map(([word]) => word);
}

function wordStats(vectors, words) {
  const out = [];
  for (const word of words) {
    const { mean, sd } = describe(
      vectors.map((v) => v[word] || 0),
      false
    );
    if (sd > 0) out.push({ word, mean: round(mean, 4), sd: round(sd, 4) });
  }
  return out;
}

function delta(vector, stats) {
  if (!stats.length) return null;
  let sum = 0;
  for (const { word, mean, sd } of stats) sum += Math.abs(((vector[word] || 0) - mean) / sd);
  return sum / stats.length;
}

function buildBaseline(samples, options = {}) {
  const language = normalizeLanguage(options.language);
  if (!Array.isArray(samples)) throw new TypeError('Baseline samples must be an array.');
  const entries = [];
  for (const sample of samples) {
    const input =
      sample && typeof sample === 'object' && !(sample instanceof Uint8Array)
        ? sample.text
        : sample;
    const decoded = decode(input);
    if (decoded.error)
      throw new StyleInputError('A baseline sample is not usable: ' + decoded.error);
    const bytes = Buffer.from(decoded.text, 'utf8');
    entries.push({
      sha256: crypto.createHash('sha256').update(bytes).digest('hex'),
      signals: styleSignals(decoded.text, { ...options, language }),
    });
  }
  const seen = new Set();
  for (const entry of entries) {
    if (seen.has(entry.sha256)) throw new StyleInputError('The same sample was given twice.');
    seen.add(entry.sha256);
  }
  entries.sort((a, b) => compare(a.sha256, b.sha256));
  const totalWords = entries.reduce((sum, e) => sum + e.signals.counts.words, 0);
  const metrics = {};
  for (const metric of BASELINE_METRICS) {
    const values = entries.map((e) => readMetric(e.signals, metric)).filter((v) => v !== null);
    if (values.length < MINIMUMS.baselineSamples) {
      metrics[metric] = { status: 'insufficient-data', n: values.length };
      continue;
    }
    const { n, mean, sd } = describe(values, false);
    metrics[metric] = { status: 'ok', n, mean: round(mean), sd: round(sd) };
  }
  const enough = entries.length >= MINIMUMS.baselineSamples && totalWords >= MINIMUMS.baselineWords;
  const functionWords = {
    status: 'insufficient-data',
    listVersion: loadFunctionWords().listVersion,
    words: [],
    deltaBand: null,
    leaveOneOut: [],
  };
  if (enough) {
    const vectors = entries.map((e) => frequencyVector(e.signals));
    const selected = selectWords(vectors);
    const stats = wordStats(vectors, selected);
    const leaveOneOut = vectors.map((vector, i) => {
      const rest = vectors.filter((_, k) => k !== i);
      return round(delta(vector, wordStats(rest, selected)));
    });
    if (stats.length && leaveOneOut.every((v) => v !== null)) {
      functionWords.status = 'ok';
      functionWords.words = stats;
      functionWords.leaveOneOut = leaveOneOut;
      functionWords.deltaBand = round(Math.max(...leaveOneOut) * DELTA_BAND_FACTOR);
    }
  }
  return {
    schemaVersion: SCHEMA_VERSION,
    kind: 'ghostwriter-style-baseline',
    toolVersion: TOOL_VERSION,
    language,
    segmenter: entries.length ? entries[0].signals.segmenter : null,
    icu: (process.versions && process.versions.icu) || null,
    status: enough ? 'ok' : 'insufficient-data',
    minimums: {
      samples: MINIMUMS.baselineSamples,
      totalWords: MINIMUMS.baselineWords,
      comparedWords: MINIMUMS.distanceWords,
    },
    samples: entries.map((e) => ({ sha256: e.sha256, words: e.signals.counts.words })),
    totalWords,
    metrics,
    functionWords,
  };
}

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isNumber = (value) => typeof value === 'number' && Number.isFinite(value);

function validateBaseline(baseline) {
  const problems = [];
  if (!isObject(baseline)) return ['Baseline must be a JSON object.'];
  const allowed = [
    'schemaVersion',
    'kind',
    'toolVersion',
    'language',
    'segmenter',
    'icu',
    'status',
    'minimums',
    'samples',
    'totalWords',
    'metrics',
    'functionWords',
  ];
  for (const key of Object.keys(baseline))
    if (!allowed.includes(key)) problems.push('Unknown baseline field ' + key + '.');
  if (baseline.schemaVersion !== SCHEMA_VERSION) problems.push('schemaVersion must be 1.');
  if (baseline.kind !== 'ghostwriter-style-baseline')
    problems.push('kind must be ghostwriter-style-baseline.');
  try {
    if (normalizeLanguage(baseline.language) !== baseline.language)
      problems.push('language must be en, fr, es or pt-BR.');
  } catch {
    problems.push('language must be en, fr, es or pt-BR.');
  }
  if (!['ok', 'insufficient-data'].includes(baseline.status)) problems.push('status is invalid.');
  if (typeof baseline.toolVersion !== 'string' || !baseline.toolVersion)
    problems.push('toolVersion must be a string.');
  if (!['intl', 'fallback', null].includes(baseline.segmenter))
    problems.push('segmenter is invalid.');
  if (baseline.icu !== null && typeof baseline.icu !== 'string')
    problems.push('icu must be a string or null.');
  const minimums = baseline.minimums;
  if (
    !isObject(minimums) ||
    Object.keys(minimums).length !== 3 ||
    !['samples', 'totalWords', 'comparedWords'].every(
      (key) => Number.isInteger(minimums[key]) && minimums[key] > 0
    )
  )
    problems.push('minimums is malformed.');
  if (!Array.isArray(baseline.samples) || baseline.samples.length > 256)
    problems.push('samples must be an array of at most 256 entries.');
  else
    for (const sample of baseline.samples)
      if (
        !isObject(sample) ||
        !/^[a-f0-9]{64}$/.test(sample.sha256) ||
        !Number.isInteger(sample.words) ||
        sample.words < 0
      )
        problems.push('Each sample needs a sha256 and a word count.');
  if (!Number.isInteger(baseline.totalWords) || baseline.totalWords < 0)
    problems.push('totalWords must be a non-negative integer.');
  if (!isObject(baseline.metrics)) problems.push('metrics must be an object.');
  else
    for (const [name, metric] of Object.entries(baseline.metrics)) {
      if (!BASELINE_METRICS.includes(name)) problems.push('Unknown metric ' + name + '.');
      else if (
        !isObject(metric) ||
        !['ok', 'insufficient-data'].includes(metric.status) ||
        !Number.isInteger(metric.n) ||
        metric.n < 0
      )
        problems.push('Metric ' + name + ' is malformed.');
      else if (
        metric.status === 'ok' &&
        (!isNumber(metric.mean) || !isNumber(metric.sd) || metric.sd < 0)
      )
        problems.push('Metric ' + name + ' needs a mean and a non-negative sd.');
    }
  const fw = baseline.functionWords;
  if (!isObject(fw) || !['ok', 'insufficient-data'].includes(fw.status) || !Array.isArray(fw.words))
    problems.push('functionWords is malformed.');
  else {
    if (fw.words.length > DELTA_WORDS) problems.push('functionWords.words has too many entries.');
    for (const entry of fw.words)
      if (
        !isObject(entry) ||
        typeof entry.word !== 'string' ||
        !isNumber(entry.mean) ||
        !isNumber(entry.sd) ||
        entry.sd <= 0
      )
        problems.push('Each function word needs a word, a mean and a positive sd.');
    if (fw.status === 'ok' && (!isNumber(fw.deltaBand) || fw.deltaBand < 0))
      problems.push('functionWords.deltaBand must be a non-negative number.');
    if (fw.deltaBand !== null && !isNumber(fw.deltaBand))
      problems.push('functionWords.deltaBand must be a number or null.');
    if (typeof fw.listVersion !== 'string')
      problems.push('functionWords.listVersion must be a string.');
    if (!Array.isArray(fw.leaveOneOut) || !fw.leaveOneOut.every((v) => isNumber(v) && v >= 0))
      problems.push('functionWords.leaveOneOut must list non-negative numbers.');
    const known = ['status', 'listVersion', 'words', 'deltaBand', 'leaveOneOut'];
    for (const key of Object.keys(fw))
      if (!known.includes(key)) problems.push('Unknown functionWords field ' + key + '.');
  }
  return problems;
}

function compareToBaseline(signals, baseline, options = {}) {
  const problems = validateBaseline(baseline);
  if (problems.length) throw new StyleInputError('Invalid style baseline: ' + problems.join(' '));
  const zLimit = options.zLimit === undefined ? Z_LIMIT : options.zLimit;
  if (!isNumber(zLimit) || zLimit <= 0)
    throw new StyleInputError('zLimit must be a positive number.');
  const base = {
    schemaVersion: SCHEMA_VERSION,
    toolVersion: TOOL_VERSION,
    language: baseline.language,
    zLimit,
  };
  if (!signals || signals.status === 'invalid-input')
    return {
      ...base,
      status: 'invalid-input',
      metrics: [],
      outsideCount: 0,
      requiresJustification: false,
    };
  if (signals.language !== baseline.language)
    return {
      ...base,
      status: 'language-mismatch',
      metrics: [],
      outsideCount: 0,
      requiresJustification: false,
    };
  if (baseline.status !== 'ok')
    return {
      ...base,
      status: 'insufficient-data',
      metrics: [],
      outsideCount: 0,
      requiresJustification: false,
    };
  const metrics = [];
  for (const metric of BASELINE_METRICS) {
    const reference = baseline.metrics[metric];
    const value = readMetric(signals, metric);
    const row = { metric, value };
    if (!reference || reference.status !== 'ok' || value === null) row.position = 'not-comparable';
    else if (!(reference.sd > 0)) {
      row.position = 'not-comparable';
      row.mean = reference.mean;
    } else {
      row.mean = reference.mean;
      row.sd = reference.sd;
      row.z = round((value - reference.mean) / reference.sd, 2);
      row.position = Math.abs(row.z) > zLimit ? 'outside' : 'within';
    }
    metrics.push(row);
  }
  const fw = baseline.functionWords;
  const distance = { status: 'insufficient-data', minimum: MINIMUMS.distanceWords };
  if (fw.status === 'ok' && signals.counts.words >= MINIMUMS.distanceWords) {
    distance.status = 'ok';
    distance.value = round(delta(frequencyVector(signals), fw.words));
    distance.band = fw.deltaBand;
    distance.position = distance.value > fw.deltaBand ? 'outside' : 'within';
    delete distance.minimum;
  }
  const outsideCount =
    metrics.filter((m) => m.position === 'outside').length +
    (distance.position === 'outside' ? 1 : 0);
  return {
    ...base,
    status: 'ok',
    metrics,
    functionWordDistance: distance,
    outsideCount,
    requiresJustification: outsideCount > 0,
  };
}

module.exports = {
  styleSignals,
  rewriteDistance,
  compareToBaseline,
  buildBaseline,
  validateBaseline,
  normalizeLanguage,
  StyleInputError,
  TOOL_VERSION,
  MINIMUMS,
  GUARD_DEFAULTS,
  BASELINE_METRICS,
  PUNCTUATION_CLASSES,
  FUNCTION_WORDS_FILE,
  _internal: {
    mattr,
    mtld,
    ngrams,
    openers,
    addressForms,
    functionWordProfile,
    analyse,
    splitSentences,
    sentenceRanges,
    createTokenizer,
    extractBlocks,
    editDistance,
    countPunctuation,
    delta,
  },
};
