'use strict';

/**
 * Ghostwriter audit: a deterministic, read-only pass of one text against the rule catalog.
 *
 * The engine reports spans and rule identifiers. It never edits the text, never scores it and
 * never estimates who or what wrote it. Offsets are Unicode code points, 0-based and half-open.
 * Lines and columns are 1-based; CRLF, CR, LF, NEL, LS and PS each count as one line break.
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { TextDecoder } = require('node:util');

const PACK_ROOT = path.join(__dirname, '../../../src/bmad-plus/packs/pack-ghostwriter');
const { guidance } = require(path.join(PACK_ROOT, 'tools/inspect-typography.cjs'));
const { version: ENGINE_VERSION } = require('../../../package.json');

const DEFAULT_CATALOG_DIR = path.join(PACK_ROOT, 'catalog');
const MAX_INPUT_BYTES = 2 * 1024 * 1024;
const MAX_CATALOG_FILE_BYTES = 4 * 1024 * 1024;
const DEFAULT_MAX_FINDINGS = 500;
const HARD_MAX_FINDINGS = 5000;
const MAX_MATCHES_PER_RULE = 10000;
const MAX_MATCHES_TOTAL = 100000;
const MAX_PATTERN_LENGTH = 2000;
const MAX_REPEAT = 200;
const MAX_NESTED_REPEAT = 1000;
const MAX_MATCH_LENGTH = 400;
const MAX_TERMS = 500;
const MAX_TERM_LENGTH = 120;
const EXCERPT_LENGTH = 80;

const FAMILIES = [
  'lexicon',
  'phrase',
  'rhetoric',
  'structure',
  'punctuation',
  'typography',
  'unicode',
  'artifact',
  'placeholder',
  'citation',
  'register',
  'repetition',
  'formatting',
];
const SEVERITIES = ['info', 'minor', 'major'];
const ACTIONS = ['report', 'suggest', 'verify'];
const STATUSES = ['active', 'candidate', 'deprecated'];
const MESSAGE_LANGUAGES = ['en', 'fr', 'es', 'pt-BR'];
const ID_PREFIX = { '*': 'COM', fr: 'FR', en: 'EN', 'pt-BR': 'PT', es: 'ES' };
const FILE_LANGUAGE = {
  'common.json': '*',
  'fr.json': 'fr',
  'en.json': 'en',
  'pt-BR.json': 'pt-BR',
  'es.json': 'es',
};
const AUDIT_LANGUAGES = ['fr', 'en', 'pt-BR', 'es'];
const SEVERITY_RANK = { info: 0, minor: 1, major: 2 };
const RAW_FAMILIES = new Set(['artifact', 'formatting', 'citation']);

const WORD = /[\p{L}\p{N}][\p{L}\p{M}\p{N}'\u2019-]{0,60}/gu;
const LETTER_WORD = /\p{L}[\p{L}\p{M}'\u2019-]{0,60}/gu;
const BREAK = /\r\n|[\n\r\u0085\u2028\u2029]/g;
const NOT_BLANK = /\S/u;
const EDGE_BEFORE = '(?<![\\p{L}\\p{N}\\p{M}])';
const EDGE_AFTER = '(?![\\p{L}\\p{N}\\p{M}])';

// ---------------------------------------------------------------------------------------------
// Pattern safety. Catalog patterns are data, so each one is parsed before it is compiled.
// Accepted: bounded quantifiers only ({n,m} with m <= 200), no backreferences, no ASCII-only
// word boundary, no quantified assertion, a finite maximum length within maxMatchLength and a
// bounded product of nested repetitions. The catalog test then times every pattern on hostile
// input, which catches overlapping alternatives that a static reading cannot see.
// ---------------------------------------------------------------------------------------------

function analyzePattern(source) {
  const problems = [];
  let i = 0;
  const fail = (message) => {
    if (problems.length < 10) problems.push(message + ' at offset ' + i);
  };
  const atom = (kind = 'atom') => ({ min: 1, max: 1, repeat: 1, kind });

  function skipBraces() {
    const end = source.indexOf('}', i);
    if (end < 0) {
      fail('unterminated escape');
      i = source.length;
    } else i = end + 1;
  }

  function parseEscape(inClass) {
    i++;
    const c = source[i];
    if (c === undefined) {
      fail('pattern ends with a backslash');
      return atom();
    }
    if (/[1-9]/.test(c) || c === 'k') {
      fail('backreferences are not allowed');
      i++;
      return atom();
    }
    if (!inClass && (c === 'b' || c === 'B')) {
      fail('\\b is ASCII-only under the u flag; use (?<![\\p{L}\\p{N}]) and (?![\\p{L}\\p{N}])');
      i++;
      return atom('assert');
    }
    if ((c === 'p' || c === 'P' || c === 'u') && source[i + 1] === '{') {
      skipBraces();
      return atom();
    }
    i += c === 'u' ? 5 : c === 'x' ? 3 : c === 'c' ? 2 : 1;
    return atom();
  }

  function parseClass() {
    i++;
    if (source[i] === '^') i++;
    while (i < source.length && source[i] !== ']') {
      if (source[i] === '\\') parseEscape(true);
      else i += source.codePointAt(i) > 0xffff ? 2 : 1;
    }
    if (source[i] !== ']') fail('unterminated character class');
    else i++;
    return atom();
  }

  function parseGroup(depth) {
    if (depth > 16) fail('groups nest too deeply');
    i++;
    let kind = 'group';
    if (source[i] === '?') {
      if (source.startsWith('?:', i)) i += 2;
      else if (source.startsWith('?=', i) || source.startsWith('?!', i)) {
        kind = 'lookaround';
        i += 2;
      } else if (source.startsWith('?<=', i) || source.startsWith('?<!', i)) {
        kind = 'lookaround';
        i += 3;
      } else if (/^\?<[A-Za-z_][A-Za-z0-9_]{0,31}>/.test(source.slice(i, i + 36))) {
        i = source.indexOf('>', i) + 1;
      } else {
        fail('unsupported group syntax');
        i++;
      }
    }
    const inner = parseAlternation(depth + 1);
    if (source[i] !== ')') fail('unbalanced parenthesis');
    else i++;
    if (kind === 'lookaround') {
      if (inner.max > MAX_MATCH_LENGTH)
        fail('lookaround can inspect more than ' + MAX_MATCH_LENGTH + ' characters');
      return { min: 0, max: 0, repeat: inner.repeat, kind };
    }
    return { min: inner.min, max: inner.max, repeat: inner.repeat, kind };
  }

  function parseAtom(depth) {
    const c = source[i];
    if (c === '(') return parseGroup(depth);
    if (c === '[') return parseClass();
    if (c === '\\') return parseEscape(false);
    if (c === '^' || c === '$') {
      i++;
      return atom('assert');
    }
    if ('*+?{}'.includes(c)) {
      fail('quantifier without a target');
      i++;
      return atom();
    }
    i += source.codePointAt(i) > 0xffff ? 2 : 1;
    return atom();
  }

  function parseQuantifier(node) {
    const c = source[i];
    let lo;
    let hi;
    if (c === '*' || c === '+') {
      fail('unbounded quantifier "' + c + '"; use a bounded range such as {1,40}');
      i++;
      lo = c === '+' ? 1 : 0;
      hi = MAX_REPEAT;
    } else if (c === '?') {
      i++;
      lo = 0;
      hi = 1;
    } else if (c === '{') {
      const m = /^\{(\d{1,4})(?:(,)(\d{0,4}))?\}/.exec(source.slice(i, i + 12));
      if (!m) {
        fail('malformed quantifier');
        i++;
        return node;
      }
      i += m[0].length;
      lo = Number(m[1]);
      hi = m[2] ? (m[3] === '' ? Infinity : Number(m[3])) : lo;
      if (hi === Infinity) {
        fail('unbounded quantifier "{n,}"; give an upper bound');
        hi = MAX_REPEAT;
      } else if (hi > MAX_REPEAT) fail('quantifier upper bound exceeds ' + MAX_REPEAT);
      if (lo > hi) fail('quantifier lower bound exceeds its upper bound');
    } else return node;
    if (source[i] === '?') i++;
    if (node.kind === 'assert' || node.kind === 'lookaround') fail('quantified assertion');
    return {
      min: node.min * lo,
      max: node.max * hi,
      repeat: node.repeat * Math.max(hi, 1),
      kind: 'quantified',
    };
  }

  function parseSequence(depth) {
    let min = 0;
    let max = 0;
    let repeat = 1;
    while (i < source.length && source[i] !== '|' && source[i] !== ')') {
      const node = parseQuantifier(parseAtom(depth));
      min += node.min;
      max += node.max;
      repeat = Math.max(repeat, node.repeat);
    }
    return { min, max, repeat };
  }

  function parseAlternation(depth) {
    const branches = [parseSequence(depth)];
    while (source[i] === '|') {
      i++;
      branches.push(parseSequence(depth));
    }
    return {
      min: Math.min(...branches.map((b) => b.min)),
      max: Math.max(...branches.map((b) => b.max)),
      repeat: Math.max(...branches.map((b) => b.repeat)),
    };
  }

  if (typeof source !== 'string' || !source.length) return { problems: ['pattern is empty'] };
  if (source.length > MAX_PATTERN_LENGTH)
    return { problems: ['pattern is longer than ' + MAX_PATTERN_LENGTH + ' characters'] };
  const top = parseAlternation(0);
  if (i < source.length) fail('unbalanced parenthesis');
  if (top.repeat > MAX_NESTED_REPEAT)
    problems.push(
      'nested repetition allows ' + top.repeat + ' iterations (limit ' + MAX_NESTED_REPEAT + ')'
    );
  if (top.min === 0) problems.push('pattern can match an empty string');
  return { problems, minLength: top.min, maxLength: top.max };
}

// ---------------------------------------------------------------------------------------------
// Structure checks: named and parameterised here. Catalog data selects them; it never adds code.
// ---------------------------------------------------------------------------------------------

const DEFAULT_OPENERS = {
  en: [
    'in conclusion',
    'in summary',
    'to sum up',
    'to summarize',
    'to summarise',
    'all in all',
    'in a nutshell',
    'ultimately',
    'overall',
  ],
  fr: [
    'en conclusion',
    'en résumé',
    'pour conclure',
    'pour résumer',
    'en somme',
    'en définitive',
    'au final',
    'en bref',
    'somme toute',
    'en fin de compte',
  ],
  es: [
    'en conclusión',
    'en resumen',
    'para concluir',
    'para resumir',
    'en definitiva',
    'en síntesis',
    'en suma',
    'en pocas palabras',
    'a modo de cierre',
  ],
  'pt-BR': [
    'em conclusão',
    'em resumo',
    'para concluir',
    'para resumir',
    'em suma',
    'em síntese',
    'resumindo',
    'concluindo',
    'no fim das contas',
  ],
};
const DEFAULT_CONJUNCTIONS = {
  en: ['and', 'or'],
  fr: ['et', 'ou'],
  es: ['y', 'e', 'o', 'u'],
  'pt-BR': ['e', 'ou'],
};
// Articles, prepositions and conjunctions: their case says nothing about a heading style.
const FUNCTION_WORDS = {
  en: 'a an the and or but nor for of in on at to by with from as into onto via per vs',
  fr: 'le la les l un une des du de d et ou à au aux en dans sur pour par avec sans sous chez',
  es: 'el la los las un una unos unas de del y e o u a al en con por para sin sobre',
  'pt-BR': 'o a os as um uma de do da dos das e ou em no na nos nas por para com sem ao à',
};
// Abbreviations that end with a full stop without ending the sentence (lower case, no dot).
const ABBREVIATIONS = {
  en: 'mr mrs ms dr prof sr jr st vs etc e.g i.e fig no vol approx dept inc ltd co',
  fr: 'm mme mlle mm dr pr me st ste etc cf p pp ex env vol éd',
  es: 'sr sra srta dr dra ud uds etc pág p ej núm vol',
  'pt-BR': 'sr sra srta dr dra prof etc p pág ex vol núm',
};
const wordSets = (table) =>
  Object.fromEntries(Object.entries(table).map(([k, v]) => [k, new Set(v.split(' '))]));
const FUNCTION_SETS = wordSets(FUNCTION_WORDS);
const ABBREVIATION_SETS = wordSets(ABBREVIATIONS);

// Parameter specification: [kind, min, max, default]. For 'strings', min and max bound the
// count. 'language' takes one of the audit languages and overrides the rule file language.
const LANGUAGE_PARAM = ['language', 0, 0, null];
const CHECKS = {
  'heading-colon-title': {
    params: {
      maxWordsBefore: ['int', 1, 20, 8],
      minHeadings: ['int', 1, 50, 1],
      minShare: ['number', 0, 1, 0],
    },
    run: headingColonTitle,
  },
  'bullet-bold-lead': {
    params: { minItems: ['int', 1, 50, 3], minShare: ['number', 0, 1, 0.5] },
    run: bulletBoldLead,
  },
  'emoji-heading': {
    params: { listItems: ['bool', 0, 0, false] },
    run: emojiHeading,
  },
  'closing-summary-paragraph': {
    params: {
      minParagraphs: ['int', 1, 50, 3],
      openers: ['strings', 1, 100, null],
      overlap: ['number', 0, 1, null],
      language: LANGUAGE_PARAM,
    },
    run: closingSummary,
  },
  'rule-of-three-list': {
    params: {
      minOccurrences: ['int', 1, 50, 3],
      minLists: ['int', 1, 50, null],
      minShare: ['number', 0, 1, 0.15],
      windowSentences: ['int', 2, 200, null],
      conjunctions: ['strings', 1, 20, null],
      includeBulletLists: ['bool', 0, 0, false],
      language: LANGUAGE_PARAM,
    },
    run: ruleOfThree,
  },
  'em-dash-density': {
    params: {
      minCount: ['int', 1, 100, 3],
      maxPer1000: ['number', 0, 1000, 8],
      perThousandWords: ['number', 0, 1000, null],
      minWords: ['int', 0, 100000, 0],
      countSpacedEnDash: ['bool', 0, 0, true],
      language: LANGUAGE_PARAM,
    },
    run: emDashDensity,
  },
  'repeated-opener': {
    params: { words: ['int', 1, 3, 1], minRun: ['int', 2, 10, 3], language: LANGUAGE_PARAM },
    run: repeatedOpener,
  },
  'title-case-heading': {
    params: {
      minWords: ['int', 1, 10, 3],
      minLength: ['int', 1, 10, 2],
      minShare: ['number', 0, 1, 0.8],
      language: LANGUAGE_PARAM,
    },
    run: titleCaseHeading,
  },
};

function normalizeForCompare(text, language) {
  return text
    .toLocaleLowerCase(language === '*' ? 'en' : language)
    .replace(/[\u2019\u02bc]/g, "'")
    .replace(/\s/gu, ' ');
}

function ruleLanguage(rule, languages, params) {
  if (params.language) return params.language;
  return rule.language === '*' ? languages[0] || 'en' : rule.language;
}

/** Built-in lists for the rule language, or for every language when a common rule runs. */
function defaultsFor(rule, params, table) {
  const langs = params.language
    ? [params.language]
    : rule.language === '*'
      ? AUDIT_LANGUAGES
      : [rule.language];
  return [
    ...new Set(langs.flatMap((l) => (table[l] instanceof Set ? [...table[l]] : table[l] || []))),
  ];
}

function headingColonTitle(doc, params) {
  const spans = [];
  for (const h of doc.headings) {
    const text = doc.masked.slice(h.start, h.end);
    const colon = text.indexOf(':');
    if (colon < 1) continue;
    const before = text.slice(0, colon);
    const after = text.slice(colon + 1);
    if (!/\p{L}/u.test(before) || !/^[ \t\u00a0\u202f]/u.test(after) || !/\p{L}/u.test(after))
      continue;
    // "Opening hours: 9:00 to 14:00" is a label followed by data, not a two-part title.
    if (/\p{N}/u.test(after)) continue;
    if ((before.match(WORD) || []).length > params.maxWordsBefore) continue;
    spans.push([h.start, h.end]);
  }
  if (spans.length < params.minHeadings) return [];
  if (spans.length / Math.max(doc.headings.length, 1) < params.minShare) return [];
  return spans;
}

const BOLD_LEAD =
  /^(\*\*|__)(?=[^\s*_])([^*_\r\n]{1,80}?)(?<=\S)\1(?=[ \t\u00a0]{0,2}[:.\u2013\u2014-]|[ \t\u00a0]{1,2}\S)/u;

function bulletBoldLead(doc, params) {
  const spans = [];
  for (const list of doc.lists) {
    const hits = [];
    for (const item of list.items) {
      const head = doc.masked.slice(item.contentStart, Math.min(item.end, item.contentStart + 200));
      const m = BOLD_LEAD.exec(head);
      if (m) hits.push([item.contentStart, item.contentStart + m[0].length]);
    }
    if (hits.length >= params.minItems && hits.length / list.items.length >= params.minShare)
      spans.push(...hits);
  }
  return spans;
}

const EMOJI =
  /\p{Extended_Pictographic}(?:\ufe0f|\p{Emoji_Modifier}){0,2}(?:\u200d\p{Extended_Pictographic}(?:\ufe0f|\p{Emoji_Modifier}){0,2}){0,6}/gu;
const NOT_EMOJI = new Set([0xa9, 0xae, 0x2122]);

function itemZones(doc) {
  const zones = [];
  for (const list of doc.lists)
    for (const item of list.items) zones.push({ start: item.contentStart, end: item.end });
  return zones;
}

function emojiHeading(doc, params) {
  const spans = [];
  const zones = params.listItems ? [...doc.headings, ...itemZones(doc)] : doc.headings;
  for (const zone of zones) {
    const text = doc.masked.slice(zone.start, zone.end);
    for (const m of text.matchAll(EMOJI)) {
      if (NOT_EMOJI.has(m[0].codePointAt(0))) continue;
      spans.push([zone.start + m.index, zone.start + m.index + m[0].length]);
    }
  }
  return spans.sort((a, b) => a[0] - b[0]);
}

function contentTokens(text, language) {
  const out = new Set();
  for (const w of text.match(LETTER_WORD) || [])
    if ([...w].length >= 4) out.add(normalizeForCompare(w, language));
  return out;
}

function closingSummary(doc, params, rule, languages) {
  const paragraphs = doc.blocks.filter((b) => b.type === 'paragraph');
  const last = doc.blocks[doc.blocks.length - 1];
  if (paragraphs.length < params.minParagraphs || !last || last.type !== 'paragraph') return [];
  const language = ruleLanguage(rule, languages, params);
  const useOpeners = params.openers !== null || params.overlap === null;
  if (useOpeners) {
    const openers = (params.openers || defaultsFor(rule, params, DEFAULT_OPENERS))
      .map((o) => normalizeForCompare(o, language))
      .sort((a, b) => b.length - a.length);
    const text = doc.masked.slice(last.start, Math.min(last.end, last.start + 200));
    let k = 0;
    while (k < 8 && k < text.length && /[\s*_"\u00ab\u201c(]/u.test(text[k])) k++;
    for (const opener of openers) {
      const candidate = text.slice(k, k + opener.length);
      if (candidate.length !== opener.length) continue;
      if (normalizeForCompare(candidate, language) !== opener) continue;
      if (/[\p{L}\p{N}]/u.test(text[k + opener.length] || '')) continue;
      return [[last.start + k, last.start + k + opener.length]];
    }
  }
  if (params.overlap !== null) {
    // A closing paragraph made mostly of words already used restates rather than adds.
    const own = contentTokens(doc.masked.slice(last.start, last.end), language);
    if (own.size < 4) return [];
    const earlier = contentTokens(doc.masked.slice(paragraphs[0].start, last.start), language);
    let shared = 0;
    for (const t of own) if (earlier.has(t)) shared++;
    if (shared / own.size >= params.overlap) return [[last.start, last.end]];
  }
  return [];
}

const TRIADS = new Map();
function triadPattern(conjunctions) {
  const key = conjunctions.join('|');
  if (!TRIADS.has(key)) {
    const word = "\\p{L}[\\p{L}\\p{M}\\p{N}'\\u2019-]{0,40}";
    const item = word + '(?:[ \\t\\u00a0]' + word + '){0,2}';
    const gap = '[ \\t\\u00a0]{1,2}';
    const source =
      EDGE_BEFORE +
      item +
      ',' +
      gap +
      item +
      ',?' +
      gap +
      '(?:' +
      key +
      ')' +
      gap +
      item +
      EDGE_AFTER;
    TRIADS.set(key, new RegExp(source, 'giu'));
  }
  return TRIADS.get(key);
}

function ruleOfThree(doc, params, rule, languages) {
  const language = ruleLanguage(rule, languages, params);
  const conjunctions = (params.conjunctions || defaultsFor(rule, params, DEFAULT_CONJUNCTIONS)).map(
    (c) => c.toLowerCase()
  );
  const pattern = triadPattern(conjunctions);
  const found = []; // [start, end, sentence index]
  let sentenceBase = 0;
  for (const p of doc.blocks) {
    if (p.type !== 'paragraph') continue;
    const sentences = doc.sentences(p, language);
    const text = doc.masked.slice(p.start, p.end);
    pattern.lastIndex = 0;
    let m;
    let s = 0;
    while ((m = pattern.exec(text)) !== null) {
      // A comma just before the first item means a longer enumeration, not a triad.
      let j = m.index - 1;
      while (j >= 0 && m.index - j <= 3 && /[ \t\u00a0]/u.test(text[j])) j--;
      if (text[j] === ',') continue;
      const start = p.start + m.index;
      while (s + 1 < sentences.length && sentences[s + 1].start <= start) s++;
      found.push([start, p.start + m.index + m[0].length, sentenceBase + s]);
    }
    sentenceBase += sentences.length;
  }
  const lists = params.includeBulletLists
    ? doc.lists.filter((l) => l.items.length === 3).map((l) => [l.items[0].start, l.items[2].end])
    : [];
  const needed = params.minLists === null ? params.minOccurrences : params.minLists;
  if (found.length + lists.length < needed) return [];
  const withTriad = new Set(found.map((f) => f[2])).size;
  if (found.length && withTriad / Math.max(sentenceBase, 1) < params.minShare) return [];
  if (params.windowSentences !== null) {
    const at = found.map((f) => f[2]);
    let dense = false;
    for (let i = 0; i + needed - 1 < at.length && !dense; i++)
      dense = at[i + needed - 1] - at[i] < params.windowSentences;
    if (!dense) return [];
  }
  return [...found.map((f) => [f[0], f[1]]), ...lists].sort((a, b) => a[0] - b[0]);
}

// Elided articles count as words: "l’équipe" is two.
const COUNTED_WORD = /[\p{L}\p{N}][\p{L}\p{M}\p{N}-]{0,60}/gu;
const DASH = /[\u2013\u2014]/g;

function emDashDensity(doc, params) {
  const dashes = [];
  let words = 0;
  const zones = doc.blocks.filter((b) => b.type === 'paragraph').concat(itemZones(doc));
  for (const zone of zones) {
    const text = doc.masked.slice(zone.start, zone.end);
    COUNTED_WORD.lastIndex = 0;
    while (COUNTED_WORD.exec(text)) words++;
    DASH.lastIndex = 0;
    let m;
    while ((m = DASH.exec(text)) !== null) {
      const i = m.index;
      if (m[0] === '\u2013') {
        const spaced = /\s/u.test(text[i - 1] || '') && /\s/u.test(text[i + 1] || '');
        if (!params.countSpacedEnDash || !spaced) continue;
      }
      // A dash that opens a line introduces dialogue or a list entry, not an aside.
      let j = i - 1;
      while (j >= 0 && text[j] !== '\n' && text[j] !== '\r' && /\s/u.test(text[j])) j--;
      if (j < 0 || text[j] === '\n' || text[j] === '\r') continue;
      dashes.push([zone.start + i, zone.start + i + 1]);
    }
  }
  const limit = params.perThousandWords === null ? params.maxPer1000 : params.perThousandWords;
  if (dashes.length < params.minCount || words < params.minWords) return [];
  if ((dashes.length * 1000) / Math.max(words, 1) <= limit) return [];
  return dashes;
}

const OPENER_WORD = /[\p{L}\p{N}][\p{L}\p{M}\p{N}'\u2019-]{0,60}/uy;

function repeatedOpener(doc, params, rule, languages) {
  const language = ruleLanguage(rule, languages, params);
  const spans = [];
  let run = [];
  const flush = () => {
    if (run.length >= params.minRun) spans.push(...run.map((r) => r.span));
    run = [];
  };
  for (const block of doc.blocks) {
    if (block.type !== 'paragraph') {
      flush();
      continue;
    }
    for (const s of doc.sentences(block, language)) {
      const text = doc.masked.slice(s.start, Math.min(s.end, s.start + 400));
      let j = 0;
      while (j < 6 && /[\s"'\u00ab\u201c\u2018(*_[]/u.test(text[j] || 'x')) j++;
      const parts = [];
      let end = j;
      for (let w = 0; w < params.words; w++) {
        let k = end;
        if (w > 0) while (k < text.length && k - end < 3 && /[ \t\u00a0,]/u.test(text[k])) k++;
        if (w > 0 && k === end) break;
        OPENER_WORD.lastIndex = k;
        const m = OPENER_WORD.exec(text);
        if (!m) break;
        parts.push(m[0]);
        end = k + m[0].length;
      }
      if (parts.length < params.words) {
        flush();
        continue;
      }
      const key = normalizeForCompare(parts.join(' '), language);
      if (run.length && run[0].key !== key) flush();
      run.push({ key, span: [s.start + j, s.start + end] });
    }
  }
  flush();
  return spans;
}

function titleCaseHeading(doc, params, rule, languages) {
  const language = ruleLanguage(rule, languages, params);
  const skip = new Set(defaultsFor(rule, params, FUNCTION_SETS));
  const spans = [];
  for (const h of doc.headings) {
    const words = doc.masked.slice(h.start, h.end).match(LETTER_WORD) || [];
    let counted = 0;
    let capitalized = 0;
    for (const word of words.slice(1)) {
      if ([...word].length < params.minLength) continue;
      if (skip.has(normalizeForCompare(word, language))) continue;
      // Acronyms say nothing about the casing style of a heading.
      if (/^\p{Lu}[\p{Lu}\p{N}'\u2019-]*$/u.test(word) && [...word].length > 1) continue;
      counted++;
      if (/^\p{Lu}/u.test(word)) capitalized++;
    }
    if (counted >= params.minWords && capitalized / counted >= params.minShare)
      spans.push([h.start, h.end]);
  }
  return spans;
}

// ---------------------------------------------------------------------------------------------
// Document model, built on the masked text and only when a structure rule runs.
// ---------------------------------------------------------------------------------------------

const LIST_ITEM = /^([ \t]{0,8})([-*+\u2022]|\d{1,3}[.)])[ \t]{1,4}(?=\S)/u;
const HEADING_START = /^ {0,3}#{1,6}(?=[ \t]|$)/u;
const SENTENCE_END = /[.!?\u2026]/g;
const CLOSER = /["'\u00bb\u201d\u2019)\]]/u;

function splitLines(text) {
  const lines = [];
  let start = 0;
  BREAK.lastIndex = 0;
  let m;
  while ((m = BREAK.exec(text)) !== null) {
    lines.push({ start, end: m.index });
    start = m.index + m[0].length;
  }
  lines.push({ start, end: text.length });
  return lines;
}

/**
 * Deterministic sentence split (the same result on every Node build): a run of terminal
 * marks, optional closing quotes or brackets, whitespace, then anything but a lower-case
 * letter. A full stop after an initial or a known abbreviation does not end a sentence.
 */
function splitSentences(text, language) {
  const abbreviations = ABBREVIATION_SETS[language] || ABBREVIATION_SETS.en;
  const out = [];
  let start = 0;
  SENTENCE_END.lastIndex = 0;
  let m;
  while ((m = SENTENCE_END.exec(text)) !== null) {
    let j = m.index + 1;
    while (j < text.length && /[.!?\u2026]/u.test(text[j])) j++;
    let k = j;
    while (k < text.length && k - j < 3 && CLOSER.test(text[k])) k++;
    SENTENCE_END.lastIndex = j;
    if (k < text.length && !/\s/u.test(text[k])) continue;
    if (text[m.index] === '.' && j === m.index + 1) {
      let w = m.index;
      while (w > 0 && m.index - w < 12 && /[\p{L}.]/u.test(text[w - 1])) w--;
      const word = text.slice(w, m.index);
      if (/^\p{Lu}$/u.test(word) || abbreviations.has(word.toLocaleLowerCase('en'))) continue;
    }
    let n = k;
    while (n < text.length && n - k < 20 && /\s/u.test(text[n])) n++;
    if (n < text.length && /\p{Ll}/u.test(text[n])) continue;
    if (NOT_BLANK.test(text.slice(start, k))) out.push([start, k]);
    start = k;
  }
  if (NOT_BLANK.test(text.slice(start))) out.push([start, text.length]);
  return out;
}

function headingSpan(masked, line, marker) {
  let s = line.start + marker;
  let e = line.end;
  while (s < e && /[ \t]/.test(masked[s])) s++;
  while (e > s && /[ \t]/.test(masked[e - 1])) e--;
  let h = e;
  while (h > s && masked[h - 1] === '#') h--;
  if (h < e && (h === s || /[ \t]/.test(masked[h - 1]))) {
    e = h;
    while (e > s && /[ \t]/.test(masked[e - 1])) e--;
  }
  return { type: 'heading', start: s, end: e };
}

function buildDocument(masked) {
  const blocks = [];
  const headings = [];
  const lists = [];
  let paragraph = null;
  let list = null;
  const closeParagraph = () => {
    if (paragraph) blocks.push(paragraph);
    paragraph = null;
  };
  const closeList = () => {
    if (list) {
      lists.push(list);
      blocks.push(list);
    }
    list = null;
  };
  for (const line of splitLines(masked)) {
    const text = masked.slice(line.start, line.end);
    if (!NOT_BLANK.test(text)) {
      closeParagraph();
      continue;
    }
    const heading = HEADING_START.exec(text);
    if (heading) {
      closeParagraph();
      closeList();
      const block = headingSpan(masked, line, heading[0].length);
      headings.push(block);
      blocks.push(block);
      continue;
    }
    if (/^ {0,3}\|/.test(text)) {
      closeParagraph();
      closeList();
      blocks.push({ type: 'table', start: line.start, end: line.end });
      continue;
    }
    const item = LIST_ITEM.exec(text);
    if (item) {
      closeParagraph();
      if (!list) list = { type: 'list', items: [] };
      list.items.push({
        start: line.start,
        contentStart: line.start + item[0].length,
        end: line.end,
      });
      continue;
    }
    if (list && !paragraph && /^[ \t]/.test(text)) {
      list.items[list.items.length - 1].end = line.end;
      continue;
    }
    closeList();
    if (!paragraph) paragraph = { type: 'paragraph', start: line.start, end: line.end };
    else paragraph.end = line.end;
  }
  closeParagraph();
  closeList();
  const cache = new Map();
  const doc = {
    masked,
    blocks,
    headings,
    lists,
    sentences(block, language) {
      const key = language + ':' + block.start;
      if (!cache.has(key)) {
        const parts = splitSentences(masked.slice(block.start, block.end), language);
        cache.set(
          key,
          parts.map(([s, e]) => ({ start: block.start + s, end: block.start + e }))
        );
      }
      return cache.get(key);
    },
    sentenceCount(language) {
      let n = 0;
      for (const b of blocks) if (b.type === 'paragraph') n += doc.sentences(b, language).length;
      return n;
    },
  };
  return doc;
}

// ---------------------------------------------------------------------------------------------
// Masked regions: code (fenced, indented, inline) and front matter. They are blanked with
// spaces of the same length, so offsets never move and the text is never split. Links,
// markup and quotations stay visible: several rules exist precisely to inspect them.
// ---------------------------------------------------------------------------------------------

const FENCE_OPEN = /^[ \t]{0,8}(\x60{3,200}|~{3,200})(.{0,500})$/u;
const FENCE_CLOSE = /^[ \t]{0,8}(\x60{3,200}|~{3,200})[ \t]{0,40}$/u;
const INDENTED = /^(?: {4}|\t)/;

function blockRegions(text, lines, markdown) {
  const regions = [];
  const boundaries = [];
  const notes = [];
  const lineText = (j) => text.slice(lines[j].start, lines[j].end);
  const blankAt = (j) => !/\S/u.test(lineText(j));
  let i = 0;
  if (markdown && lines.length > 1) {
    const first = lineText(0).replace(/^\ufeff/, '');
    if (first === '---' || first === '+++') {
      for (let j = 1; j < lines.length; j++) {
        const t = lineText(j);
        if (t === first || (first === '---' && t === '...')) {
          regions.push([0, lines[j].end]);
          boundaries.push(0);
          i = j + 1;
          break;
        }
      }
    }
  }
  let listOpen = false;
  let previousBlank = true;
  for (; i < lines.length; i++) {
    const line = lines[i];
    const t = lineText(i);
    const blank = !/\S/u.test(t);
    const fence = FENCE_OPEN.exec(t);
    if (fence && !(fence[1][0] === '\x60' && fence[2].includes('\x60'))) {
      let j = i + 1;
      for (; j < lines.length; j++) {
        const close = FENCE_CLOSE.exec(lineText(j));
        if (close && close[1][0] === fence[1][0] && close[1].length >= fence[1].length) break;
      }
      if (j >= lines.length) {
        notes.push('unclosed-code-fence');
        j = lines.length - 1;
      }
      regions.push([line.start, lines[j].end]);
      boundaries.push(line.start);
      i = j;
      previousBlank = false;
      continue;
    }
    if (markdown && !blank && INDENTED.test(t) && previousBlank && !listOpen) {
      let j = i;
      while (j + 1 < lines.length && (INDENTED.test(lineText(j + 1)) || blankAt(j + 1))) j++;
      while (j > i && blankAt(j)) j--;
      regions.push([line.start, lines[j].end]);
      boundaries.push(line.start);
      i = j;
      previousBlank = false;
      continue;
    }
    if (!blank) {
      if (LIST_ITEM.test(t)) listOpen = true;
      else if (!/^[ \t]/.test(t)) listOpen = false;
    }
    if (blank) boundaries.push(line.start);
    previousBlank = blank;
  }
  return { regions, boundaries, notes };
}

function protectedRegions(text, format) {
  const lines = splitLines(text);
  const blocks = blockRegions(text, lines, format === 'markdown');
  // Both lists are produced in text order.
  const blockList = mergeRegions(blocks.regions);
  const boundaries = blocks.boundaries;
  const inBlock = (pos) => overlapIndex(blockList, pos, pos + 1) >= 0;
  // First paragraph boundary strictly after pos: an inline span never crosses one.
  const paragraphEnd = (pos) => {
    let lo = 0;
    let hi = boundaries.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (boundaries[mid] <= pos) lo = mid + 1;
      else hi = mid;
    }
    return lo < boundaries.length ? boundaries[lo] : text.length;
  };
  // Inline code: a backtick run closes only on a run of the same length in the same paragraph.
  // Typed arrays keep this linear and allocation-light on text made of backticks.
  let count = 0;
  for (let p = text.indexOf('\x60'); p !== -1; p = text.indexOf('\x60', p + 1)) count++;
  const runPos = new Int32Array(count);
  const runLen = new Int32Array(count);
  let n = 0;
  for (let p = text.indexOf('\x60'); p !== -1;) {
    let q = p;
    while (text.charCodeAt(q) === 0x60) q++;
    if (!inBlock(p)) {
      runPos[n] = p;
      runLen[n++] = q - p;
    }
    p = text.indexOf('\x60', q);
  }
  const nextSame = new Int32Array(n).fill(-1);
  const seen = new Map();
  for (let r = n - 1; r >= 0; r--) {
    const len = runLen[r];
    if (seen.has(len)) nextSame[r] = seen.get(len);
    seen.set(len, r);
  }
  const inline = [];
  for (let r = 0; r < n; r++) {
    const partner = nextSame[r];
    if (partner < 0 || runPos[partner] >= paragraphEnd(runPos[r])) continue;
    inline.push([runPos[r], runPos[partner] + runLen[partner]]);
    r = partner;
  }
  return { regions: mergeSorted(blockList, inline), notes: blocks.notes };
}

/** Merge two sorted region lists into one sorted, disjoint list. */
function mergeSorted(a, b) {
  const out = [];
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    const next = j >= b.length || (i < a.length && a[i][0] <= b[j][0]) ? a[i++] : b[j++];
    const last = out[out.length - 1];
    if (last && next[0] <= last[1]) last[1] = Math.max(last[1], next[1]);
    else out.push([next[0], next[1]]);
  }
  return out;
}

function mergeRegions(sorted) {
  const out = [];
  for (const [s, e] of sorted) {
    if (e <= s) continue;
    const last = out[out.length - 1];
    if (last && s <= last[1]) last[1] = Math.max(last[1], e);
    else out.push([s, e]);
  }
  return out;
}

/** Index of a region overlapping [s, e), or -1. Regions are sorted and disjoint. */
function overlapIndex(regions, s, e) {
  let lo = 0;
  let hi = regions.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (regions[mid][1] <= s) lo = mid + 1;
    else hi = mid;
  }
  return lo < regions.length && regions[lo][0] < e ? lo : -1;
}

function maskText(text, regions) {
  if (!regions.length) return text;
  // Unit for unit, so a surrogate pair becomes two spaces; line breaks are kept.
  const units = Buffer.from(text, 'utf16le');
  for (const [s, e] of regions)
    for (let i = s; i < e; i++) {
      const u = units[2 * i] | (units[2 * i + 1] << 8);
      if (u !== 0x0a && u !== 0x0d && u !== 0x85 && u !== 0x2028 && u !== 0x2029) {
        units[2 * i] = 0x20;
        units[2 * i + 1] = 0;
      }
    }
  return units.toString('utf16le');
}

// ---------------------------------------------------------------------------------------------
// Offsets: UTF-16 index to code point index, and code point to line and column.
// ---------------------------------------------------------------------------------------------

function buildPositions(text) {
  const cp = new Uint32Array(text.length + 1);
  const lineStarts = [0];
  let c = 0;
  for (let i = 0; i < text.length; i++) {
    const unit = text.charCodeAt(i);
    cp[i] = c;
    if (unit >= 0xd800 && unit <= 0xdbff) {
      const low = text.charCodeAt(i + 1);
      if (low >= 0xdc00 && low <= 0xdfff) cp[++i] = c;
    }
    c++;
    if (unit === 0x0d) {
      if (text.charCodeAt(i + 1) === 0x0a) cp[++i] = c++;
      lineStarts.push(c);
    } else if (unit === 0x0a || unit === 0x85 || unit === 0x2028 || unit === 0x2029) {
      lineStarts.push(c);
    }
  }
  cp[text.length] = c;
  return {
    codePoints: c,
    cp,
    lineOf(point) {
      let lo = 0;
      let hi = lineStarts.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (lineStarts[mid] <= point) lo = mid + 1;
        else hi = mid;
      }
      return { line: lo, column: point - lineStarts[lo - 1] + 1 };
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Catalog validation and compilation.
// ---------------------------------------------------------------------------------------------

const COMPILED = new WeakMap();
const SOURCE = Symbol('ghostwriter.catalog.source');
const RULE_KEYS = [
  'id',
  'status',
  'family',
  'concept',
  'severity',
  'action',
  'title',
  'message',
  'detector',
  'examples',
  'notes',
  'aliases',
  'replacedBy',
];
const REQUIRED_RULE_KEYS = RULE_KEYS.slice(0, 10);

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const length = (v) => [...v].length;
const isText = (v, min, max) => typeof v === 'string' && length(v) >= min && length(v) <= max;
const isLine = (v, min, max) => isText(v, min, max) && !/[\r\n\u2028\u2029]/u.test(v);
const unknownKeys = (value, allowed) => Object.keys(value).filter((k) => !allowed.includes(k));

function parseCodePoint(v) {
  const m = typeof v === 'string' ? /^U\+([0-9A-F]{4,6})$/.exec(v) : null;
  const n = m ? parseInt(m[1], 16) : NaN;
  return n <= 0x10ffff ? n : NaN;
}

function parseRanges(list, label, add, required) {
  if (list === undefined && !required) return [];
  if (!Array.isArray(list) || list.length < (required ? 1 : 0) || list.length > 64) {
    add(label + ' must be a list of 1 to 64 ["U+XXXX", "U+YYYY"] pairs');
    return null;
  }
  const out = [];
  for (const pair of list) {
    const [a, b] = Array.isArray(pair) && pair.length === 2 ? pair.map(parseCodePoint) : [NaN, NaN];
    if (Number.isNaN(a) || Number.isNaN(b) || a > b) {
      add(label + ' holds an invalid range ' + JSON.stringify(pair));
      return null;
    }
    out.push([a, b]);
  }
  return out;
}

/** A literal term as a pattern: flexible spacing, both apostrophes, both hyphen forms. */
function termSource(term) {
  let out = '';
  for (const ch of term) {
    if (/\s/u.test(ch)) {
      if (!out.endsWith('\\s{1,3}')) out += '\\s{1,3}';
    } else if (ch === "'" || ch === '\u2019' || ch === '\u02bc') out += "['\\u2019\\u02bc]";
    else if (ch === '-' || ch === '\u2010' || ch === '\u2011') out += '[-\\u2010\\u2011]';
    else out += ch.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&');
  }
  return out;
}

// A leading "not after a letter" lookbehind is checked in code rather than by the regex
// engine: the pattern then starts with a literal and is scanned far faster. Same matches.
const EDGE_PREFIXES = new Map([
  ['(?<![\\p{L}\\p{N}\\p{M}])', /[\p{L}\p{N}\p{M}]/u],
  ['(?<![\\p{L}\\p{N}])', /[\p{L}\p{N}]/u],
  ['(?<![\\p{L}])', /\p{L}/u],
  ['(?<!\\p{L})', /\p{L}/u],
]);

/** True when source has a top-level alternation (outside groups and classes). */
function hasTopLevelAlternation(source) {
  let depth = 0;
  let inClass = false;
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (c === '\\') i++;
    else if (inClass) inClass = c !== ']';
    else if (c === '[') inClass = true;
    else if (c === '(') depth++;
    else if (c === ')') depth--;
    else if (c === '|' && depth === 0) return true;
  }
  return false;
}

function splitEdge(source) {
  for (const [prefix, test] of EDGE_PREFIXES) {
    const rest = source.slice(prefix.length);
    if (source.startsWith(prefix) && rest && !hasTopLevelAlternation(rest))
      return { body: rest, before: test };
  }
  return { body: source, before: null };
}

function precededBy(subject, index, test) {
  if (!test || index === 0) return false;
  let i = index - 1;
  const unit = subject.charCodeAt(i);
  if (unit >= 0xdc00 && unit <= 0xdfff && i > 0) i--;
  return test.test(String.fromCodePoint(subject.codePointAt(i)));
}

function compileRegex(detector, add) {
  const extra = unknownKeys(detector, ['type', 'pattern', 'flags', 'maxMatchLength']);
  if (extra.length) add('detector has unknown keys: ' + extra.join(', '));
  const flags = detector.flags === undefined ? 'giu' : detector.flags;
  if (
    typeof flags !== 'string' ||
    !/^[gimsu]{0,5}$/.test(flags) ||
    new Set(flags).size !== flags.length ||
    !flags.includes('u')
  ) {
    add('detector.flags may use only g, i, m, s and u, and must include u');
    return null;
  }
  const limit = detector.maxMatchLength === undefined ? null : detector.maxMatchLength;
  if (limit !== null && (!Number.isInteger(limit) || limit < 1 || limit > MAX_MATCH_LENGTH)) {
    add('detector.maxMatchLength must be an integer from 1 to ' + MAX_MATCH_LENGTH);
    return null;
  }
  const analysis = analyzePattern(detector.pattern);
  for (const p of analysis.problems) add('detector.pattern: ' + p);
  if (analysis.problems.length) return null;
  if (analysis.maxLength > MAX_MATCH_LENGTH) {
    add(
      'detector.pattern can match ' +
        analysis.maxLength +
        ' characters (limit ' +
        MAX_MATCH_LENGTH +
        ')'
    );
    return null;
  }
  try {
    const global = flags.includes('g') ? flags : flags + 'g';
    new RegExp(detector.pattern, global);
    const { body, before } = splitEdge(detector.pattern);
    // A declared maxMatchLength is a promise about every match; longer matches are dropped.
    const longest = limit !== null && limit < analysis.maxLength ? limit : null;
    return { type: 'regex', re: new RegExp(body, global), before, longest };
  } catch (error) {
    add('detector.pattern does not compile: ' + error.message);
    return null;
  }
}

function compileTerms(detector, add) {
  const extra = unknownKeys(detector, ['type', 'terms', 'wholeWord', 'caseSensitive', 'inflect']);
  if (extra.length) add('detector has unknown keys: ' + extra.join(', '));
  for (const key of ['wholeWord', 'caseSensitive'])
    if (detector[key] !== undefined && typeof detector[key] !== 'boolean')
      add('detector.' + key + ' must be a boolean');
  if (!Array.isArray(detector.terms) || !detector.terms.length) {
    add('detector.terms must be a non-empty list');
    return null;
  }
  if (detector.inflect !== undefined && !Array.isArray(detector.inflect)) {
    add('detector.inflect must be a list');
    return null;
  }
  const terms = [...detector.terms, ...(detector.inflect || [])];
  if (terms.length > MAX_TERMS) {
    add('detector holds more than ' + MAX_TERMS + ' terms and inflected forms');
    return null;
  }
  const folded = new Set();
  for (const term of terms) {
    if (!isLine(term, 1, MAX_TERM_LENGTH) || term.trim() !== term || /[\p{Cc}\p{Cf}]/u.test(term)) {
      add('detector.terms holds an invalid term ' + JSON.stringify(term));
      return null;
    }
    const nfc = term.normalize('NFC');
    const key = detector.caseSensitive ? nfc : nfc.toLowerCase();
    if (folded.has(key)) add('detector.terms repeats ' + JSON.stringify(term));
    folded.add(key);
  }
  // Both normal forms are listed, so decomposed accents in the input still match.
  const forms = new Set();
  for (const term of terms) {
    forms.add(termSource(term.normalize('NFC')));
    forms.add(termSource(term.normalize('NFD')));
  }
  const ordered = [...forms].sort((a, b) => b.length - a.length || (a < b ? -1 : 1));
  const whole = detector.wholeWord !== false;
  const source = '(?:' + ordered.join('|') + ')' + (whole ? EDGE_AFTER : '');
  return {
    type: 'terms',
    re: new RegExp(source, detector.caseSensitive ? 'gu' : 'giu'),
    before: whole ? EDGE_PREFIXES.get(EDGE_BEFORE) : null,
  };
}

function compileCodepoints(detector, add) {
  const extra = unknownKeys(detector, ['type', 'ranges', 'except', 'preserveContext']);
  if (extra.length) add('detector has unknown keys: ' + extra.join(', '));
  const ranges = parseRanges(detector.ranges, 'detector.ranges', add, true);
  const except = parseRanges(detector.except, 'detector.except', add, false);
  if (detector.preserveContext !== undefined && typeof detector.preserveContext !== 'boolean')
    add('detector.preserveContext must be a boolean');
  if (!ranges || !except) return null;
  const hex = (n) => '\\u{' + n.toString(16) + '}';
  const cls = '[' + ranges.map(([a, b]) => hex(a) + (b > a ? '-' + hex(b) : '')).join('') + ']';
  return {
    type: 'codepoints',
    re: new RegExp(cls, 'gu'),
    except,
    preserveContext: detector.preserveContext !== false,
  };
}

function validParam(kind, min, max, key, v) {
  if (kind === 'int') return Number.isInteger(v) && v >= min && v <= max;
  if (kind === 'number') return typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
  if (kind === 'bool') return typeof v === 'boolean';
  if (kind === 'language') return AUDIT_LANGUAGES.includes(v);
  return (
    Array.isArray(v) &&
    v.length >= min &&
    v.length <= max &&
    new Set(v).size === v.length &&
    v.every(
      (s) =>
        isLine(s, 1, 60) && s.trim() === s && (key !== 'conjunctions' || /^\p{L}{1,12}$/u.test(s))
    )
  );
}

function compileStructure(detector, add) {
  const extra = unknownKeys(detector, ['type', 'check', 'params']);
  if (extra.length) add('detector has unknown keys: ' + extra.join(', '));
  if (typeof detector.check !== 'string' || !Object.hasOwn(CHECKS, detector.check)) {
    add('detector.check must be one of: ' + Object.keys(CHECKS).join(', '));
    return null;
  }
  const spec = CHECKS[detector.check].params;
  const given = detector.params === undefined ? {} : detector.params;
  if (!isObject(given)) {
    add('detector.params must be an object');
    return null;
  }
  let ok = true;
  for (const key of Object.keys(given))
    if (!Object.hasOwn(spec, key)) {
      add('detector.params.' + key + ' is not a parameter of ' + detector.check);
      ok = false;
    }
  const params = {};
  for (const [key, [kind, min, max, fallback]] of Object.entries(spec)) {
    if (given[key] === undefined) params[key] = fallback;
    else if (validParam(kind, min, max, key, given[key])) params[key] = given[key];
    else {
      add('detector.params.' + key + ' is invalid or out of range');
      ok = false;
    }
  }
  return ok ? { type: 'structure', check: detector.check, params } : null;
}

function compileDetector(detector, add) {
  if (!isObject(detector)) {
    add('detector must be an object');
    return null;
  }
  if (detector.type === 'regex') return compileRegex(detector, add);
  if (detector.type === 'terms') return compileTerms(detector, add);
  if (detector.type === 'codepoints') return compileCodepoints(detector, add);
  if (detector.type === 'structure') return compileStructure(detector, add);
  add('detector.type must be regex, terms, codepoints or structure');
  return null;
}

function validateMessage(message, language, add) {
  if (!isObject(message)) {
    add('message must be an object keyed by language');
    return;
  }
  for (const key of Object.keys(message)) {
    if (!MESSAGE_LANGUAGES.includes(key)) add('message has an unsupported language ' + key);
    else if (!isLine(message[key], 1, 300))
      add('message.' + key + ' must be one line of up to 300 characters');
  }
  for (const key of new Set(['en', language === '*' ? 'en' : language]))
    if (!Object.hasOwn(message, key)) add('message.' + key + ' is required');
}

function validateExamples(rule, add) {
  const examples = rule.examples;
  if (
    !isObject(examples) ||
    !Array.isArray(examples.positive) ||
    !Array.isArray(examples.negative) ||
    unknownKeys(examples, ['positive', 'negative']).length
  ) {
    add('examples must be { "positive": [...], "negative": [...] }');
    return;
  }
  for (const kind of ['positive', 'negative']) {
    if (examples[kind].length > 20) add('examples.' + kind + ' holds more than 20 entries');
    if (!examples[kind].every((e) => isText(e, 1, 4000)))
      add('examples.' + kind + ' must hold strings of 1 to 4000 characters');
  }
  if (examples.positive.some((e) => examples.negative.includes(e)))
    add('an example is listed as both positive and negative');
  if (rule.status === 'active' && (examples.positive.length < 2 || examples.negative.length < 2))
    add('an active rule needs at least 2 positive and 2 negative examples');
}

function validateRule(rule, language, add, conceptIds) {
  const extra = unknownKeys(rule, RULE_KEYS);
  if (extra.length) add('unknown keys: ' + extra.join(', '));
  for (const key of REQUIRED_RULE_KEYS) if (!Object.hasOwn(rule, key)) add('missing ' + key);
  const id = typeof rule.id === 'string' ? /^GW-(COM|FR|EN|PT|ES)-\d{3}$/.exec(rule.id) : null;
  if (!id) add('id must look like GW-<COM|FR|EN|PT|ES>-<NNN>');
  else if (id[1] !== ID_PREFIX[language]) add('id prefix does not match the file language');
  if (!STATUSES.includes(rule.status)) add('status must be one of ' + STATUSES.join(', '));
  if (!FAMILIES.includes(rule.family)) add('family must be one of ' + FAMILIES.join(', '));
  if (!SEVERITIES.includes(rule.severity)) add('severity must be one of ' + SEVERITIES.join(', '));
  if (!ACTIONS.includes(rule.action)) add('action must be one of ' + ACTIONS.join(', '));
  if (rule.concept !== null && rule.concept !== undefined) {
    if (typeof rule.concept !== 'string' || !/^GW-CON-\d{3}$/.test(rule.concept))
      add('concept must be GW-CON-<NNN> or null');
    else if (!conceptIds)
      add('concept ' + rule.concept + ' is undefined: concepts.json is missing');
    else if (!conceptIds.has(rule.concept))
      add('concept ' + rule.concept + ' is not in concepts.json');
  }
  if (!isLine(rule.title, 3, 120)) add('title must be one line of 3 to 120 characters');
  validateMessage(rule.message, language, add);
  validateExamples(rule, add);
  if (rule.notes !== undefined && !isText(rule.notes, 1, 2000))
    add('notes must be a string of up to 2000 characters');
  if (
    rule.aliases !== undefined &&
    (!Array.isArray(rule.aliases) ||
      new Set(rule.aliases).size !== rule.aliases.length ||
      !rule.aliases.every(
        (a) => typeof a === 'string' && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/.test(a)
      ))
  )
    add('aliases must be distinct identifiers of up to 64 characters');
  if (
    rule.replacedBy !== undefined &&
    (rule.status !== 'deprecated' || typeof rule.replacedBy !== 'string')
  )
    add('replacedBy is only valid on a deprecated rule');
  const compiled = compileDetector(rule.detector, add);
  if (
    (rule.family === 'unicode' || (compiled && compiled.type === 'codepoints')) &&
    rule.action !== 'report'
  )
    add('invisible-character and code point findings are report-only: action must be "report"');
  return compiled;
}

function validateConcepts(data, add) {
  const ids = new Set();
  if (!isObject(data)) {
    add('concepts.json must hold an object');
    return ids;
  }
  const extra = unknownKeys(data, ['$schema', 'schemaVersion', 'catalogVersion', 'concepts']);
  if (extra.length) add('concepts.json has unknown keys: ' + extra.join(', '));
  if (data.schemaVersion !== 1) add('concepts.json: schemaVersion must be 1');
  if (!Array.isArray(data.concepts)) {
    add('concepts.json: concepts must be a list');
    return ids;
  }
  for (const concept of data.concepts) {
    const name = isObject(concept) && typeof concept.id === 'string' ? concept.id : '?';
    const fail = (m) => add('concepts.json ' + name + ': ' + m);
    if (!isObject(concept)) {
      fail('a concept must be an object');
      continue;
    }
    const more = unknownKeys(concept, ['id', 'title', 'guidance', 'families']);
    if (more.length) fail('unknown keys: ' + more.join(', '));
    if (typeof concept.id !== 'string' || !/^GW-CON-\d{3}$/.test(concept.id))
      fail('id must look like GW-CON-<NNN>');
    else if (ids.has(concept.id)) fail('duplicate id');
    else ids.add(concept.id);
    for (const [key, min, max, check] of [
      ['title', 1, 120, isLine],
      ['guidance', 20, 1200, isText],
    ]) {
      const v = concept[key];
      if (
        !isObject(v) ||
        unknownKeys(v, MESSAGE_LANGUAGES).length ||
        MESSAGE_LANGUAGES.some((l) => !check(v[l], min, max))
      )
        fail(
          key + ' must give en, fr, es and pt-BR texts of ' + min + ' to ' + max + ' characters'
        );
    }
    const families = concept.families;
    if (
      !Array.isArray(families) ||
      !families.length ||
      new Set(families).size !== families.length ||
      !families.every((f) => FAMILIES.includes(f))
    )
      fail('families must list known families without repetition');
  }
  return ids;
}

function validateFileHeader(file, data, problems, versions) {
  const where = file.path || '<memory>';
  const extra = unknownKeys(data, [
    '$schema',
    'schemaVersion',
    'catalogVersion',
    'language',
    'rules',
  ]);
  if (extra.length) problems.push(where + ': unknown keys: ' + extra.join(', '));
  if (data.schemaVersion !== 1) problems.push(where + ': schemaVersion must be 1');
  if (
    typeof data.catalogVersion !== 'string' ||
    !/^\d{4}\.\d{1,2}\.\d{1,3}$/.test(data.catalogVersion)
  )
    problems.push(where + ': catalogVersion must look like 2026.11.0');
  else versions.add(data.catalogVersion);
  if (!Object.hasOwn(ID_PREFIX, data.language)) {
    problems.push(where + ': language must be one of ' + Object.keys(ID_PREFIX).join(', '));
    return false;
  }
  if (file.name && FILE_LANGUAGE[file.name] !== data.language)
    problems.push(where + ': the file name and language "' + data.language + '" disagree');
  if (!Array.isArray(data.rules) || data.rules.length > 2000) {
    problems.push(where + ': rules must be a list of at most 2000 rules');
    return false;
  }
  return true;
}

/** Validate and compile catalog data: { files: [{ path, name?, data | error }], concepts }. */
function buildCatalog(source) {
  const problems = [];
  const versions = new Set();
  let conceptIds = null;
  let concepts = [];
  if (source.concepts !== null && source.concepts !== undefined) {
    conceptIds = validateConcepts(source.concepts, (m) => problems.push(m));
    if (isObject(source.concepts)) {
      if (source.concepts.catalogVersion !== undefined)
        versions.add(source.concepts.catalogVersion);
      if (Array.isArray(source.concepts.concepts)) concepts = source.concepts.concepts;
    }
  }
  const rules = [];
  const files = [];
  const ids = new Map();
  const aliases = new Map();
  const languages = [];
  for (const file of source.files || []) {
    const where = file.path || '<memory>';
    if (file.error) {
      problems.push(where + ': ' + file.error);
      continue;
    }
    const data = file.data;
    if (!isObject(data)) {
      problems.push(where + ': a rules file must hold an object');
      continue;
    }
    if (!validateFileHeader(file, data, problems, versions)) continue;
    const language = data.language;
    if (languages.includes(language)) problems.push(where + ': a second file for ' + language);
    else languages.push(language);
    files.push({ path: where, language, rules: data.rules.length });
    for (const [index, rule] of data.rules.entries()) {
      const name = isObject(rule) && typeof rule.id === 'string' ? rule.id : '#' + index;
      const add = (m) => problems.push(where + ' ' + name + ': ' + m);
      if (!isObject(rule)) {
        add('a rule must be an object');
        continue;
      }
      const compiled = validateRule(rule, language, add, conceptIds);
      if (typeof rule.id === 'string') {
        if (ids.has(rule.id)) add('duplicate id (also in ' + ids.get(rule.id) + ')');
        else ids.set(rule.id, where);
      }
      // A legacy id may name several rules once a broad entry is split, so aliases may repeat.
      for (const alias of Array.isArray(rule.aliases) ? rule.aliases : [])
        if (!aliases.has(alias)) aliases.set(alias, rule.id);
      const record = Object.freeze({ ...rule, language, file: where });
      if (compiled) COMPILED.set(record, compiled);
      rules.push(record);
    }
  }
  for (const [alias, owner] of aliases)
    if (ids.has(alias))
      problems.push('alias ' + alias + ' of ' + owner + ' collides with a rule id');
  for (const rule of rules)
    if (typeof rule.replacedBy === 'string' && !ids.has(rule.replacedBy))
      problems.push(rule.file + ' ' + rule.id + ': replacedBy names an unknown rule');
  if (versions.size > 1)
    problems.push('catalog files disagree on catalogVersion: ' + [...versions].join(', '));
  rules.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const catalog = {
    schemaVersion: 1,
    catalogVersion: versions.size ? [...versions][0] : null,
    languages,
    files,
    concepts,
    rules,
    problems,
    notes: [...(source.notes || [])],
  };
  Object.defineProperty(catalog, SOURCE, { value: source });
  return catalog;
}

function readCatalogFile(file, rel) {
  try {
    const stat = fs.statSync(file);
    if (!stat.isFile()) return { path: rel, error: 'not a regular file' };
    if (stat.size > MAX_CATALOG_FILE_BYTES) return { path: rel, error: 'larger than 4 MiB' };
    const text = new TextDecoder('utf-8', { fatal: true }).decode(fs.readFileSync(file));
    return { path: rel, data: JSON.parse(text) };
  } catch (error) {
    if (error instanceof SyntaxError) return { path: rel, error: 'invalid JSON' };
    if (error instanceof TypeError) return { path: rel, error: 'invalid UTF-8' };
    return { path: rel, error: 'unreadable (' + (error.code || 'error') + ')' };
  }
}

function isDirectory(p) {
  try {
    return fs.statSync(p).isDirectory();
  } catch {
    return false;
  }
}

/**
 * Load the catalog in dir: concepts.json and rules/*.json. A missing language file is not an
 * error (the audit notes it). With strict, the default, any problem throws before a rule runs.
 */
function loadCatalog(dir = DEFAULT_CATALOG_DIR, { strict = true } = {}) {
  const root = path.resolve(dir);
  const source = { files: [], concepts: null, notes: [] };
  if (!isDirectory(root)) source.notes.push('catalog-missing');
  else {
    const conceptsPath = path.join(root, 'concepts.json');
    if (fs.existsSync(conceptsPath)) {
      const read = readCatalogFile(conceptsPath, 'concepts.json');
      if (read.error) source.files.push(read);
      else source.concepts = read.data;
    }
    const rulesDir = path.join(root, 'rules');
    const names = isDirectory(rulesDir)
      ? fs
          .readdirSync(rulesDir)
          .filter((n) => n.endsWith('.json'))
          .sort()
      : [];
    for (const name of names) {
      if (!Object.hasOwn(FILE_LANGUAGE, name))
        source.files.push({ path: 'rules/' + name, error: 'unexpected rules file name' });
      else
        source.files.push({ ...readCatalogFile(path.join(rulesDir, name), 'rules/' + name), name });
    }
  }
  const catalog = buildCatalog(source);
  if (strict) assertValid(catalog);
  return catalog;
}

function assertValid(catalog) {
  if (!catalog.problems.length) return catalog;
  const shown = catalog.problems.slice(0, 20).join('\n  ');
  const more =
    catalog.problems.length > 20 ? '\n  ...and ' + (catalog.problems.length - 20) + ' more' : '';
  throw new Error('The Ghostwriter rule catalog is invalid:\n  ' + shown + more);
}

function asSource(catalog) {
  if (isObject(catalog) && Array.isArray(catalog.files)) return catalog;
  if (isObject(catalog) && Array.isArray(catalog.rules))
    return { files: [{ path: '<memory>', data: catalog }], concepts: null };
  return null;
}

/** Problems in a loaded catalog, in raw { files, concepts } data or in one rules file object. */
function validateCatalog(catalog) {
  if (catalog && catalog[SOURCE]) return buildCatalog(catalog[SOURCE]).problems;
  const source = asSource(catalog);
  if (!source) return ['expected a loaded catalog, { files, concepts } or a rules file object'];
  return buildCatalog(source).problems;
}

let defaultCatalog = null;
function catalogFor(options) {
  if (options.catalog) {
    if (options.catalog[SOURCE]) return options.catalog;
    const source = asSource(options.catalog);
    if (!source) throw new TypeError('catalog must come from loadCatalog or be catalog data');
    return assertValid(buildCatalog(source));
  }
  if (options.catalogDir) return loadCatalog(options.catalogDir);
  if (!defaultCatalog) defaultCatalog = loadCatalog(DEFAULT_CATALOG_DIR);
  return defaultCatalog;
}

// ---------------------------------------------------------------------------------------------
// Audit.
// ---------------------------------------------------------------------------------------------

const OPTION_KEYS = [
  'languages',
  'includeCandidates',
  'families',
  'maxFindings',
  'excerpts',
  'format',
  'messageLanguage',
  'ruleIds',
  'catalog',
  'catalogDir',
];

function resolveLanguage(tag) {
  if (typeof tag !== 'string') return null;
  const t = tag.trim();
  if (AUDIT_LANGUAGES.includes(t)) return t;
  const primary = t.split(/[-_]/)[0].toLowerCase();
  return { fr: 'fr', en: 'en', es: 'es', pt: 'pt-BR' }[primary] || null;
}

function stringList(value, name) {
  if (value === undefined) return [];
  const items = typeof value === 'string' ? value.split(',') : value;
  if (!Array.isArray(items) || !items.every((x) => typeof x === 'string'))
    throw new TypeError(name + ' must be a list of strings');
  return items.map((x) => x.trim()).filter(Boolean);
}

function normalizeOptions(options) {
  if (!isObject(options)) throw new TypeError('audit options must be an object');
  const extra = unknownKeys(options, OPTION_KEYS);
  if (extra.length) throw new TypeError('Unknown audit options: ' + extra.join(', '));
  const families = stringList(options.families, 'families');
  for (const f of families) if (!FAMILIES.includes(f)) throw new TypeError('Unknown family: ' + f);
  const maxFindings =
    options.maxFindings === undefined ? DEFAULT_MAX_FINDINGS : options.maxFindings;
  if (!Number.isInteger(maxFindings) || maxFindings < 1 || maxFindings > HARD_MAX_FINDINGS)
    throw new TypeError('maxFindings must be an integer from 1 to ' + HARD_MAX_FINDINGS);
  const format = options.format === undefined ? 'text' : options.format;
  if (format !== 'text' && format !== 'markdown')
    throw new TypeError('format must be "text" or "markdown"');
  return {
    requested: stringList(options.languages, 'languages'),
    includeCandidates: options.includeCandidates === true,
    families: families.length ? new Set(families) : null,
    ruleIds: options.ruleIds === undefined ? null : new Set(stringList(options.ruleIds, 'ruleIds')),
    maxFindings,
    excerpts: options.excerpts === true,
    format,
    messageLanguage: options.messageLanguage,
    catalog: options.catalog,
    catalogDir: options.catalogDir,
  };
}

function decodeInput(input) {
  if (typeof input === 'string') {
    if (typeof input.isWellFormed === 'function' && !input.isWellFormed())
      return { error: 'ill-formed-utf16' };
    const bytes = Buffer.from(input, 'utf8');
    if (bytes.length > MAX_INPUT_BYTES) return { error: 'input-too-large', bytes: bytes.length };
    return { text: input, bytes };
  }
  if (input instanceof Uint8Array) {
    const bytes = Buffer.from(input.buffer, input.byteOffset, input.byteLength);
    if (bytes.length > MAX_INPUT_BYTES) return { error: 'input-too-large', bytes: bytes.length };
    try {
      const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
      return { text, bytes };
    } catch {
      return { error: 'invalid-utf8', bytes: bytes.length };
    }
  }
  throw new TypeError('audit input must be a string or a Buffer');
}

const HIDDEN = /[\p{C}\p{Zl}\p{Zp}\u00a0\u2000-\u200a\u202f\u205f\u3000]/gu;

/** Excerpts never show an invisible or control character as itself. */
function excerptOf(text) {
  const chars = [...text];
  const clipped =
    chars.length > EXCERPT_LENGTH ? chars.slice(0, EXCERPT_LENGTH - 1).join('') + '\u2026' : text;
  return clipped.replace(HIDDEN, (c) =>
    c === '\n' || c === '\r'
      ? ' '
      : '<U+' + c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0') + '>'
  );
}

function collect(re, subject, rule, context, accept, before = null) {
  const spans = [];
  re.lastIndex = 0;
  let m;
  while ((m = re.exec(subject)) !== null) {
    if (!m[0].length) {
      re.lastIndex++;
      continue;
    }
    if (precededBy(subject, m.index, before)) {
      re.lastIndex = m.index + (subject.codePointAt(m.index) > 0xffff ? 2 : 1);
      continue;
    }
    accept(spans, m);
    if (spans.length >= MAX_MATCHES_PER_RULE) {
      context.notes.add('rule-match-cap:' + rule.id);
      break;
    }
  }
  return spans;
}

function runDetector(rule, compiled, context) {
  if (compiled.type === 'regex' || compiled.type === 'terms') {
    // Leftover tool output, markup and links are what these families look for, so they read
    // the raw text; every other family reads prose with code and front matter blanked out.
    const raw = RAW_FAMILIES.has(rule.family);
    const tooLong = (m) =>
      compiled.longest !== null &&
      m[0].length > compiled.longest &&
      [...m[0]].length > compiled.longest;
    return collect(
      compiled.re,
      raw ? context.text : context.masked,
      rule,
      context,
      (spans, m) => {
        const end = m.index + m[0].length;
        if (tooLong(m)) return;
        if (raw || overlapIndex(context.regions, m.index, end) < 0) spans.push([m.index, end]);
      },
      compiled.before
    );
  }
  if (compiled.type === 'codepoints') {
    // Hidden characters matter inside code and links too, so this scan covers the whole text.
    return collect(compiled.re, context.text, rule, context, (spans, m) => {
      const value = m[0].codePointAt(0);
      if (compiled.except.some(([a, b]) => value >= a && value <= b)) return;
      if (compiled.preserveContext) {
        if (!context.chars) context.chars = Array.from(context.text);
        const advice = guidance(context.chars, context.positions.cp[m.index]);
        if (advice && advice[1] === 'preserve') return;
      }
      const end = m.index + m[0].length;
      const last = spans[spans.length - 1];
      if (last && last[1] === m.index) last[1] = end;
      else spans.push([m.index, end]);
    });
  }
  if (!context.doc) context.doc = buildDocument(context.masked);
  const spans = CHECKS[compiled.check].run(context.doc, compiled.params, rule, context.languages);
  return spans.slice(0, MAX_MATCHES_PER_RULE);
}

function compareFindings(a, b) {
  return (
    a.start - b.start || b.end - a.end || (a.ruleId < b.ruleId ? -1 : a.ruleId > b.ruleId ? 1 : 0)
  );
}

/**
 * Within one family, a finding nested in another of at least the same severity adds nothing
 * for the writer: it is folded into the outer finding, whose related list names its rule.
 */
function dedupe(findings) {
  const byFamily = new Map();
  for (const f of findings) {
    if (!byFamily.has(f.family)) byFamily.set(f.family, []);
    byFamily.get(f.family).push(f);
  }
  const kept = [];
  for (const list of byFamily.values()) {
    list.sort(compareFindings);
    let outer = null;
    for (const f of list) {
      const nested =
        outer && f.end <= outer.end && SEVERITY_RANK[f.severity] <= SEVERITY_RANK[outer.severity];
      if (nested) {
        if (f.ruleId !== outer.ruleId) {
          outer.related = outer.related || [];
          if (!outer.related.includes(f.ruleId)) outer.related.push(f.ruleId);
        }
        continue;
      }
      kept.push(f);
      if (!outer || f.end > outer.end) outer = f;
    }
  }
  return kept.sort(compareFindings);
}

function emptyResult(catalog, opts, languages) {
  return {
    schemaVersion: 1,
    engineVersion: ENGINE_VERSION,
    catalogVersion: catalog.catalogVersion,
    status: 'ok',
    input: { sha256: null, bytes: 0, codePoints: 0, format: opts.format },
    languages,
    counts: { total: 0, reported: 0, byFamily: {}, bySeverity: { info: 0, minor: 0, major: 0 } },
    findings: [],
    coverage: {
      rulesRun: 0,
      rulesSkipped: { candidate: 0, language: 0, family: 0, deprecated: 0, selection: 0 },
      protectedRegions: 0,
      protectedCodePoints: 0,
    },
    notes: [],
  };
}

function selectRules(catalog, opts, languages, skipped) {
  const selected = [];
  for (const rule of catalog.rules) {
    if (opts.ruleIds && !opts.ruleIds.has(rule.id)) skipped.selection++;
    else if (rule.status === 'deprecated') skipped.deprecated++;
    else if (rule.language !== '*' && !languages.includes(rule.language)) skipped.language++;
    else if (opts.families && !opts.families.has(rule.family)) skipped.family++;
    else if (rule.status === 'candidate' && !opts.includeCandidates) skipped.candidate++;
    else if (COMPILED.has(rule)) selected.push(rule);
  }
  return selected;
}

/**
 * Audit one text (a string, or a Buffer of UTF-8). Returns a report shaped as
 * schemas/audit-result.schema.json. Text content never makes it throw: unusable input yields
 * status "invalid-input". Invalid options or an invalid catalog throw.
 */
function audit(input, options = {}) {
  const opts = normalizeOptions(options);
  const catalog = catalogFor(opts);
  const decoded = decodeInput(input);
  const notes = new Set(catalog.notes);
  const languages = [];
  for (const tag of opts.requested) {
    const lang = resolveLanguage(tag);
    if (!lang)
      notes.add(
        'language-unsupported:' + (tag.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32) || 'unknown')
      );
    else if (!languages.includes(lang)) languages.push(lang);
  }
  if (!languages.length) notes.add('no-language-selected');
  for (const lang of languages)
    if (!catalog.languages.includes(lang)) notes.add('language-catalog-missing:' + lang);
  if (!catalog.rules.length) notes.add('catalog-empty');

  const result = emptyResult(catalog, opts, languages);
  if (decoded.error) {
    result.status = 'invalid-input';
    result.input.bytes = decoded.bytes || 0;
    notes.add(decoded.error);
    result.notes = [...notes];
    return result;
  }
  const { text, bytes } = decoded;
  result.input.sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
  result.input.bytes = bytes.length;

  const selected = selectRules(catalog, opts, languages, result.coverage.rulesSkipped);
  result.coverage.rulesRun = selected.length;
  const positions = buildPositions(text);
  result.input.codePoints = positions.codePoints;
  const protection = protectedRegions(text, opts.format);
  for (const n of protection.notes) notes.add(n);
  const regions = protection.regions;
  result.coverage.protectedRegions = regions.length;
  for (const [s, e] of regions)
    result.coverage.protectedCodePoints += positions.cp[e] - positions.cp[s];
  const context = {
    text,
    masked: maskText(text, regions),
    regions,
    positions,
    languages,
    notes,
    chars: null,
    doc: null,
  };
  const messageLanguage = resolveLanguage(opts.messageLanguage) || languages[0] || 'en';

  let findings = [];
  for (const rule of selected) {
    const message = rule.message[messageLanguage] || rule.message.en;
    for (const [s, e] of runDetector(rule, COMPILED.get(rule), context)) {
      const start = positions.cp[s];
      const { line, column } = positions.lineOf(start);
      const finding = {
        ruleId: rule.id,
        family: rule.family,
        severity: rule.severity,
        action: rule.action,
        start,
        end: positions.cp[e],
        line,
        column,
        message,
      };
      if (opts.excerpts) finding.excerpt = excerptOf(text.slice(s, e));
      findings.push(finding);
    }
    if (findings.length >= MAX_MATCHES_TOTAL) {
      notes.add('match-cap');
      break;
    }
  }
  findings = dedupe(findings);
  const counts = result.counts;
  counts.total = findings.length;
  for (const f of findings) {
    counts.byFamily[f.family] = (counts.byFamily[f.family] || 0) + 1;
    counts.bySeverity[f.severity]++;
  }
  if (findings.length > opts.maxFindings) {
    findings = findings.slice(0, opts.maxFindings);
    notes.add('findings-truncated');
  }
  const capped = [...notes].some(
    (n) => n === 'match-cap' || n === 'findings-truncated' || n.startsWith('rule-match-cap:')
  );
  if (capped) result.status = 'truncated';
  counts.reported = findings.length;
  result.findings = findings;
  result.notes = [...notes];
  return result;
}

module.exports = {
  audit,
  loadCatalog,
  validateCatalog,
  analyzePattern,
  constants: Object.freeze({
    FAMILIES,
    SEVERITIES,
    ACTIONS,
    STATUSES,
    CHECKS: Object.keys(CHECKS),
    LANGUAGES: Object.keys(ID_PREFIX),
    MAX_INPUT_BYTES,
    DEFAULT_MAX_FINDINGS,
    HARD_MAX_FINDINGS,
    MAX_MATCH_LENGTH,
    DEFAULT_CATALOG_DIR,
  }),
};
