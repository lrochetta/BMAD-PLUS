'use strict';

/**
 * Offline structural checks for references and citation markers.
 *
 * The checks read only the supplied text. They never open a connection, so a
 * "format-valid" status says that an identifier is well formed, not that the
 * work exists, is reachable or supports the sentence that cites it.
 */
const { URL } = require('node:url');
const { TextDecoder } = require('node:util');

const ENGINE_VERSION = '1.0.0';
const MAX_INPUT_BYTES = 2 * 1024 * 1024;
const MAX_REFERENCE_BYTES = 64 * 1024;
const DEFAULT_MAX_FINDINGS = 500;
const MAX_REFERENCES = 2000;
const MAX_RANGE = 50;
const STATUSES = Object.freeze(['unchecked', 'format-valid', 'format-invalid', 'needs-human']);
const SEVERITIES = Object.freeze(['info', 'minor', 'major']);

// code: [severity, status, action]
const FINDINGS = {
  'isbn-checksum': ['major', 'format-invalid', 'verify'],
  'isbn-length': ['major', 'format-invalid', 'verify'],
  'isbn-character': ['major', 'format-invalid', 'verify'],
  'isbn-prefix': ['major', 'format-invalid', 'verify'],
  'doi-syntax': ['major', 'format-invalid', 'verify'],
  'url-syntax': ['minor', 'format-invalid', 'verify'],
  'url-scheme-unsafe': ['major', 'format-invalid', 'verify'],
  'url-scheme-other': ['minor', 'needs-human', 'verify'],
  'url-credentials': ['major', 'needs-human', 'report'],
  'url-local-host': ['minor', 'needs-human', 'verify'],
  'url-idn': ['minor', 'needs-human', 'verify'],
  'duplicate-reference': ['minor', 'needs-human', 'verify'],
  'duplicate-reference-label': ['minor', 'needs-human', 'verify'],
  'reference-empty': ['minor', 'needs-human', 'verify'],
  'reference-not-cited': ['info', 'needs-human', 'verify'],
  'marker-without-reference': ['major', 'needs-human', 'verify'],
  'marker-range': ['minor', 'needs-human', 'verify'],
  'author-date-unmatched': ['info', 'needs-human', 'verify'],
  'source-request-open': ['major', 'needs-human', 'verify'],
};

const MESSAGES = {
  'isbn-checksum': () => 'The ISBN check digit does not agree with the other digits.',
  'isbn-length': (d) => 'An ISBN has 10 or 13 digits; this one has ' + d.digits.length + '.',
  'isbn-character': () => 'The letter X may only close a 10-digit ISBN.',
  'isbn-prefix': () => 'A 13-digit ISBN starts with 978 or 979.',
  'doi-syntax': () => 'This DOI does not have the shape 10.<registrant>/<suffix>.',
  'url-syntax': () => 'This address cannot be read as a web URL.',
  'url-scheme-unsafe': () =>
    'A reference should point to an http or https page; this scheme can run code or read local data.',
  'url-scheme-other': () => 'This reference uses a non-web scheme; check that readers can open it.',
  'url-credentials': () =>
    'The address carries a user name or password. The value is withheld from this report.',
  'url-local-host': () =>
    'The address points to a local or private host that most readers cannot reach.',
  'url-idn': () =>
    'The host name uses non-ASCII letters; confirm it is the intended site and not a look-alike.',
  'duplicate-reference': (d) => 'This reference repeats reference ' + d.of + '.',
  'duplicate-reference-label': (d) => 'Another reference already uses the label ' + d.of + '.',
  'reference-empty': () => 'This reference entry has no text.',
  'reference-not-cited': () => 'No marker in the text points to this reference.',
  'marker-without-reference': (d) =>
    'The marker points to ' + d.label + ', which no reference defines.',
  'marker-range': () =>
    'This marker range is reversed or spans more than ' + MAX_RANGE + ' references.',
  'author-date-unmatched': () => 'No reference contains this author name and year.',
  'source-request-open': () => 'A request for a source is still in the text.',
};

const SECTION_TITLES = new Set([
  // English
  'references',
  'reference list',
  'sources',
  'bibliography',
  'works cited',
  'notes',
  'footnotes',
  'citations',
  'notes and references',
  // French
  'références',
  'références bibliographiques',
  'bibliographie',
  'notes et références',
  'ouvrages cités',
  // Spanish
  'referencias',
  'referencias bibliográficas',
  'bibliografía',
  'fuentes',
  'notas',
  'notas y referencias',
  'obras citadas',
  // Brazilian Portuguese
  'referências',
  'referências bibliográficas',
  'bibliografia',
  'fontes',
  'notas e referências',
]);

const BARE_LEVEL = 7;
const ATX = /^ {0,3}(#{1,6})[ \t]+(.{0,160}?)[ \t]*#*[ \t]*$/u;
const SETEXT = /^ {0,3}(=+|-+)[ \t]*$/u;
const BARE_TITLE = /^ {0,3}(?:\*\*|__)?(\p{L}[\p{L} ]{1,40}?)(?:\*\*|__)?[ \t]*:?[ \t]*$/u;
const ENTRY_BRACKET = /^ {0,3}\[(\d{1,3})\][ \t]*(.*)$/u;
const ENTRY_NUMBER = /^ {0,3}(\d{1,3})[.)][ \t]+(.*)$/u;
const ENTRY_BULLET = /^ {0,3}[-*+\u2022][ \t]+(.*)$/u;
const FOOTNOTE_DEF = /^ {0,3}\[\^([\p{L}\p{N}_-]{1,40})\]:[ \t]?(.*)$/u;
const CONTINUATION = /^(?: {2,}|\t)\S/u;

const NUMERIC_MARKER =
  /(?<![\]!\\])\[(\d{1,3}(?:[ \t]{0,2}[-\u2013,][ \t]{0,2}\d{1,3}){0,20})\](?![([:])/gu;
const FOOTNOTE_MARKER = /\[\^([\p{L}\p{N}_-]{1,40})\](?!:)/gu;
const SOURCE_REQUEST = new RegExp(
  '\\[(?:' +
    [
      'source needed',
      'needs? (?:a )?source',
      'add (?:a )?source',
      'source ?\\?',
      'todo:? source',
      'source à ajouter',
      'à sourcer',
      'source manquante',
      'falta (?:una )?fuente',
      'fuente pendiente',
      'añadir fuente',
      'fuente ?\\?',
      'falta (?:uma )?fonte',
      'fonte pendente',
      'adicionar fonte',
      'fonte ?\\?',
    ].join('|') +
    ')\\]',
  'giu'
);
const NAME = "\\p{Lu}[\\p{L}\\p{M}'\u2019-]{1,40}";
const AUTHOR_DATE = new RegExp(
  '\\((' +
    NAME +
    ')(?:[ \\t](?:et al\\.|and|&|et|y|e)(?:[ \\t]' +
    NAME +
    ')?)?,?[ \\t](\\d{4})[a-z]?(?:,[ \\t]?(?:p|pp|s)\\.[ \\t]?\\d{1,5}(?:[-\u2013]\\d{1,5})?)?\\)',
  'gu'
);

const DOI_LABELED =
  /(?<![\p{L}\p{N}])doi[ \t\u00A0\u202F]?[:\uFF1A][ \t\u00A0\u202F]?([^\s<>"\u00AB\u00BB\]]{1,300})/giu;
const DOI_BARE =
  /(?<![\p{L}\p{N}/.:])(10\.\d{1,12}(?:\.\d{1,12}){0,4}\/[^\s<>"\u00AB\u00BB]{1,250})/gu;
const DOI_SHAPE = /^10\.\d{4,9}(?:\.\d{1,9}){0,4}\/[^\s\p{Cc}]{1,250}$/u;
const ISBN_LABELED =
  /(?<![\p{L}\p{N}])ISBN(?:[- ]?1[03])?[ \t\u00A0\u202F]?[:\uFF1A]?[ \t\u00A0\u202F]?([0-9Xx][0-9Xx \-\u2010\u2011\u2013]{0,24})/giu;
const URL_CANDIDATE =
  /(?<![\p{L}\p{N}@.])(?:(?:https?|ftp|file|javascript|data|vbscript):|www\.)[^\s<>"'\u00AB\u00BB\u0060]{1,2048}/giu;
const UNSAFE_SCHEMES = new Set(['javascript:', 'data:', 'vbscript:', 'file:']);

function decode(input) {
  if (typeof input === 'string') return { text: input, bytes: Buffer.byteLength(input, 'utf8') };
  if (!(input instanceof Uint8Array)) return { error: 'unsupported-input' };
  if (input.length > MAX_INPUT_BYTES) return { text: '', bytes: input.length };
  try {
    return {
      text: new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(input),
      bytes: input.length,
    };
  } catch {
    return { error: 'invalid-utf8' };
  }
}

function codePointMap(text) {
  const map = new Uint32Array(text.length + 1);
  let cp = 0;
  for (let i = 0; i < text.length; i++) {
    map[i] = cp;
    const unit = text.charCodeAt(i);
    if (unit >= 0xd800 && unit <= 0xdbff && i + 1 < text.length) {
      const next = text.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) map[++i] = cp;
    }
    cp++;
  }
  map[text.length] = cp;
  return map;
}

function lineStarts(text) {
  const starts = [0];
  for (let i = 0; i < text.length; i++) {
    const unit = text.charCodeAt(i);
    if (unit === 10) starts.push(i + 1);
    else if (unit === 13) {
      if (text.charCodeAt(i + 1) === 10) i++;
      starts.push(i + 1);
    }
  }
  return starts;
}

/** Map a UTF-16 index to a code point offset and a 1-based line and column. */
function locator(text) {
  const cps = codePointMap(text);
  const starts = lineStarts(text);
  return (index) => {
    let low = 0;
    let high = starts.length - 1;
    while (low < high) {
      const mid = (low + high + 1) >> 1;
      if (starts[mid] <= index) low = mid;
      else high = mid - 1;
    }
    return { cp: cps[index], line: low + 1, column: cps[index] - cps[starts[low]] + 1 };
  };
}

function lines(text) {
  const starts = lineStarts(text);
  return starts.map((start, i) => {
    let end = i + 1 < starts.length ? starts[i + 1] : text.length;
    while (end > start && (text[end - 1] === '\n' || text[end - 1] === '\r')) end--;
    return { start, end, content: text.slice(start, end) };
  });
}

/** Blank code, comments and front matter while keeping every UTF-16 offset in place. */
function maskProtected(text) {
  const chars = text.split('');
  const blank = (start, end) => {
    for (let i = start; i < end; i++) if (chars[i] !== '\n' && chars[i] !== '\r') chars[i] = ' ';
  };
  if (chars[0] === '\uFEFF') chars[0] = ' ';
  const all = lines(text);
  let i = 0;
  if (all.length && /^---[ \t]*$/.test(all[0].content)) {
    const close = all.findIndex((line, k) => k > 0 && /^(?:---|\.\.\.)[ \t]*$/.test(line.content));
    if (close > 0) {
      blank(0, all[close].end);
      i = close + 1;
    }
  }
  for (; i < all.length; i++) {
    const open = all[i].content.match(/^ {0,3}(\u0060{3,}|~{3,})/);
    if (!open) continue;
    let k = i + 1;
    for (; k < all.length; k++) {
      const close = all[k].content.match(/^ {0,3}(\u0060{3,}|~{3,})[ \t]*$/);
      if (close && close[1][0] === open[1][0] && close[1].length >= open[1].length) break;
    }
    const last = Math.min(k, all.length - 1);
    blank(all[i].start, all[last].end);
    i = last;
  }
  const withoutFences = chars.join('');
  for (let at = withoutFences.indexOf('<!--'); at !== -1;) {
    const close = withoutFences.indexOf('-->', at + 4);
    const end = close === -1 ? withoutFences.length : close + 3;
    blank(at, end);
    at = close === -1 ? -1 : withoutFences.indexOf('<!--', end);
  }
  blankInlineCode(chars.join(''), blank);
  return chars.join('');
}

// Pair backtick runs of equal length inside one paragraph, as Markdown does, in O(n log n).
function blankInlineCode(text, blank) {
  const runs = [];
  for (const match of text.matchAll(/\u0060+/g))
    runs.push({ start: match.index, end: match.index + match[0].length, length: match[0].length });
  if (!runs.length) return;
  const breaks = Array.from(text.matchAll(/\n[ \t]*\r?\n/g), (m) => m.index);
  const nextBreak = (index) => {
    let low = 0;
    let high = breaks.length;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (breaks[mid] < index) low = mid + 1;
      else high = mid;
    }
    return low < breaks.length ? breaks[low] : Infinity;
  };
  const byLength = new Map();
  runs.forEach((run, k) => {
    if (!byLength.has(run.length)) byLength.set(run.length, []);
    byLength.get(run.length).push(k);
  });
  const pointer = new Map();
  let consumed = 0;
  for (let k = 0; k < runs.length; k++) {
    const run = runs[k];
    if (run.start < consumed) continue;
    const list = byLength.get(run.length);
    let p = pointer.get(run.length) || 0;
    while (p < list.length && list[p] <= k) p++;
    pointer.set(run.length, p);
    if (p >= list.length) continue;
    const close = runs[list[p]];
    if (close.start > nextBreak(run.end)) continue;
    blank(run.start, close.end);
    consumed = close.end;
  }
}

function normalizeTitle(raw) {
  return raw
    .normalize('NFC')
    .replace(/^\d{1,2}[.)]?[ \t]+/u, '')
    .replace(/[ \t]*:$/u, '')
    .replace(/[ \t]+/gu, ' ')
    .trim()
    .toLowerCase();
}

function headingAt(all, index) {
  const line = all[index].content;
  const atx = line.match(ATX);
  if (atx) return { level: atx[1].length, title: normalizeTitle(atx[2]) };
  const next = all[index + 1];
  if (next && line.trim() && !/^ {0,3}[-*+]/.test(line) && SETEXT.test(next.content))
    return {
      level: next.content.trim()[0] === '=' ? 1 : 2,
      title: normalizeTitle(line),
      setext: true,
    };
  const bare = line.match(BARE_TITLE);
  if (bare && SECTION_TITLES.has(normalizeTitle(bare[1])))
    return { level: BARE_LEVEL, title: normalizeTitle(bare[1]) };
  return null;
}

function count(value, char) {
  let total = 0;
  for (const c of value) if (c === char) total++;
  return total;
}

/** Drop sentence punctuation and unbalanced closing brackets that follow an identifier. */
function trimToken(token) {
  let value = token;
  while (value) {
    const last = value[value.length - 1];
    if (/[.,;:!?'"\u00BB\u203A\u2019\u201D]/u.test(last)) value = value.slice(0, -1);
    else if (last === ')' && count(value, '(') < count(value, ')')) value = value.slice(0, -1);
    else if (last === ']' && count(value, '[') < count(value, ']')) value = value.slice(0, -1);
    else if (last === '}' && count(value, '{') < count(value, '}')) value = value.slice(0, -1);
    else break;
  }
  return value;
}

/** ISBN digits from a labeled capture; stops at a complete number so a trailing year is not absorbed. */
function readIsbnDigits(capture) {
  let digits = '';
  let end = 0;
  for (let i = 0; i < capture.length; i++) {
    const char = capture[i];
    const complete = digits.length === 13 || (digits.length === 10 && !/^97[89]/.test(digits));
    if (/[0-9Xx]/.test(char)) {
      if (complete) break;
      digits += char.toUpperCase();
      end = i + 1;
    } else if (char === ' ' && complete) break;
  }
  return { digits, length: end };
}

function isbn10To13(digits) {
  const body = '978' + digits.slice(0, 9);
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(body[i]) * (i % 2 ? 3 : 1);
  return body + ((10 - (sum % 10)) % 10);
}

/** Checksum and shape of an ISBN-10 or ISBN-13; separators are ignored. */
function checkIsbn(raw) {
  const digits = String(raw)
    .replace(/[\s\-\u2010\u2011\u2013]/gu, '')
    .toUpperCase();
  if (!/^[0-9X]+$/.test(digits) || (digits.length !== 10 && digits.length !== 13))
    return { valid: false, code: 'isbn-length', digits };
  if (digits.length === 10) {
    if (digits.slice(0, 9).includes('X')) return { valid: false, code: 'isbn-character', digits };
    let sum = 0;
    for (let i = 0; i < 10; i++) sum += (digits[i] === 'X' ? 10 : Number(digits[i])) * (10 - i);
    if (sum % 11 !== 0) return { valid: false, code: 'isbn-checksum', digits };
    return { valid: true, digits, isbn13: isbn10To13(digits) };
  }
  if (digits.includes('X')) return { valid: false, code: 'isbn-character', digits };
  if (!/^97[89]/.test(digits)) return { valid: false, code: 'isbn-prefix', digits };
  let sum = 0;
  for (let i = 0; i < 13; i++) sum += Number(digits[i]) * (i % 2 ? 3 : 1);
  if (sum % 10 !== 0) return { valid: false, code: 'isbn-checksum', digits };
  return { valid: true, digits, isbn13: digits };
}

/** DOI syntax only: "10.", a numeric registrant, "/", and a non-empty suffix. */
function checkDoi(raw) {
  const value = trimToken(String(raw));
  const suffix = value.slice(value.indexOf('/') + 1);
  if (!DOI_SHAPE.test(value) || !/[\p{L}\p{N}]/u.test(suffix))
    return { valid: false, code: 'doi-syntax', value };
  return { valid: true, value };
}

function isPrivateHost(host) {
  const name = host.replace(/^\[|\]$/g, '').toLowerCase();
  if (name === 'localhost' || /\.(?:localhost|local|internal|lan|home\.arpa)$/.test(name))
    return true;
  const v4 = name.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) {
    const a = Number(v4[1]);
    const b = Number(v4[2]);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127)
    );
  }
  if (name.includes(':'))
    return name === '::1' || name === '::' || /^f[cd]/.test(name) || /^fe[89ab]/.test(name);
  return false;
}

/** A display form without credentials, query values or fragment. */
function redactUrl(url) {
  const keys = Array.from(new Set(url.searchParams.keys()));
  const query = keys.length
    ? '?' + keys.map((key) => encodeURIComponent(key) + '=\u2026').join('&')
    : '';
  return url.protocol + '//' + url.host + url.pathname + query;
}

function inspectUrl(raw) {
  const value = trimToken(String(raw));
  const lower = value.toLowerCase();
  const scheme = lower.startsWith('www.') ? null : lower.slice(0, lower.indexOf(':') + 1);
  if (scheme && UNSAFE_SCHEMES.has(scheme))
    return { valid: false, code: 'url-scheme-unsafe', display: scheme + '\u2026' };
  let url;
  try {
    url = new URL(scheme ? value : 'http://' + value);
  } catch {
    return { valid: false, code: 'url-syntax', display: '\u2026' };
  }
  const display = redactUrl(url);
  if (scheme && scheme !== 'http:' && scheme !== 'https:')
    return { valid: false, code: 'url-scheme-other', display, needsHuman: true };
  if (
    (scheme && !lower.startsWith(scheme + '//')) ||
    value.includes('\\') ||
    /%(?![0-9A-Fa-f]{2})/.test(value)
  )
    return { valid: false, code: 'url-syntax', display };
  const hostname = url.hostname;
  const isIp = /^\[.*\]$/.test(hostname) || /^\d{1,3}(?:\.\d{1,3}){3}$/.test(hostname);
  if (!hostname || (!isIp && !hostname.includes('.') && hostname !== 'localhost'))
    return { valid: false, code: 'url-syntax', display };
  const issues = [];
  if (url.username || url.password) issues.push('url-credentials');
  if (isPrivateHost(hostname)) issues.push('url-local-host');
  const rawHost = (scheme ? value.slice(scheme.length + 2) : value).split(/[/?#]/)[0];
  if (/[^\p{ASCII}]/u.test(rawHost) || /(?:^|\.)xn--/.test(hostname)) issues.push('url-idn');
  const key = (
    hostname.replace(/^www\./, '') +
    url.pathname.replace(/\/+$/, '') +
    url.search
  ).toLowerCase();
  return { valid: true, display, issues, hostname, path: url.pathname, key };
}

/** Public form of the URL check: syntax, scheme and host class, with a redacted display. */
function checkUrl(raw) {
  const { valid, code, display, issues = [] } = inspectUrl(raw);
  return code ? { valid, code, display, issues } : { valid, display, issues };
}

function referenceKeyFromText(text) {
  const key = text
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '');
  return key.length >= 20 ? key : null;
}

function makeContext(text, options) {
  const max = options.maxFindings;
  return {
    locate: locator(text),
    findings: [],
    maxFindings: Number.isInteger(max) && max > 0 ? max : DEFAULT_MAX_FINDINGS,
    notes: [],
  };
}

function addFinding(ctx, code, start, end, detail = {}) {
  const [severity, status, action] = FINDINGS[code];
  const from = ctx.locate(start);
  const finding = {
    code,
    severity,
    status,
    action,
    start: from.cp,
    end: ctx.locate(end).cp,
    line: from.line,
    column: from.column,
    message: MESSAGES[code](detail),
  };
  if (detail.referenceId) finding.referenceId = detail.referenceId;
  if (detail.of) finding.relatedId = detail.of;
  ctx.findings.push(finding);
}

/** Find DOIs, ISBNs and URLs between two UTF-16 offsets of the masked text. */
function scanIdentifiers(work, start, end, inReference) {
  const found = [];
  // Matches of one kind never overlap each other; later kinds yield to earlier ones.
  let taken = [];
  let pending = [];
  const nextKind = () => {
    taken = taken.concat(pending).sort((x, y) => x[0] - y[0]);
    pending = [];
  };
  const keep = (item) => {
    if (overlapsAny(taken, item.start, item.end)) return;
    found.push(item);
    pending.push([item.start, item.end]);
  };
  const slice = work.slice(start, end);
  for (const match of slice.matchAll(URL_CANDIDATE)) {
    const value = trimToken(match[0]);
    const a = start + match.index;
    const check = inspectUrl(value);
    if (check.valid && /^(?:dx\.)?doi\.org$/i.test(check.hostname)) {
      let path = check.path.slice(1);
      try {
        path = decodeURIComponent(path);
      } catch {
        // An undecodable path is still checked as written.
      }
      keep({ kind: 'doi', start: a, end: a + value.length, check: checkDoi(path) });
    } else keep({ kind: 'url', start: a, end: a + value.length, check });
  }
  nextKind();
  for (const match of slice.matchAll(DOI_LABELED)) {
    const a = start + match.index;
    const trimmed = trimToken(match[1]);
    const b = a + match[0].length - (match[1].length - trimmed.length);
    keep({ kind: 'doi', start: a, end: b, check: checkDoi(trimmed) });
  }
  nextKind();
  if (inReference)
    for (const match of slice.matchAll(DOI_BARE)) {
      const a = start + match.index;
      const trimmed = trimToken(match[1]);
      keep({ kind: 'doi', start: a, end: a + trimmed.length, check: checkDoi(trimmed) });
    }
  nextKind();
  for (const match of slice.matchAll(ISBN_LABELED)) {
    const { digits, length } = readIsbnDigits(match[1]);
    const a = start + match.index;
    const b = a + match[0].length - match[1].length + length;
    keep({ kind: 'isbn', start: a, end: b, check: checkIsbn(digits) });
  }
  return found.sort((x, y) => x.start - y.start);
}

function identifierRecord(ctx, item, referenceId) {
  const { check } = item;
  const record = {
    kind: item.kind,
    value: item.kind === 'isbn' ? check.digits : item.kind === 'doi' ? check.value : check.display,
    start: ctx.locate(item.start).cp,
    end: ctx.locate(item.end).cp,
  };
  const detail = { referenceId, digits: check.digits || '' };
  if (!check.valid) {
    addFinding(ctx, check.code, item.start, item.end, detail);
    record.status = check.needsHuman ? 'needs-human' : 'format-invalid';
  } else if (check.issues && check.issues.length) {
    for (const code of check.issues) addFinding(ctx, code, item.start, item.end, detail);
    record.status = 'needs-human';
  } else record.status = 'format-valid';
  if (item.kind === 'isbn' && check.valid) record.normalized = check.isbn13;
  return record;
}

function identifierKeys(items) {
  const keys = [];
  for (const item of items) {
    if (!item.check.valid) continue;
    if (item.kind === 'doi') keys.push('doi:' + item.check.value.toLowerCase());
    else if (item.kind === 'isbn') keys.push('isbn:' + item.check.isbn13);
    else keys.push('url:' + item.check.key);
  }
  return keys;
}

/** Split the masked document into reference entries, footnote definitions and excluded ranges. */
function parseStructure(work) {
  const all = lines(work);
  const entries = [];
  const excluded = [];
  let section = null;
  let sectionCount = 0;
  let entry = null;
  let previousBlank = true;
  const close = () => {
    if (entry) entries.push(entry);
    entry = null;
  };
  const open = (kind, id, line, textLength) => {
    close();
    entry = {
      kind,
      id,
      section: section ? section.id : null,
      start: line.start,
      textStart: line.end - textLength,
      end: line.end,
    };
  };
  for (let i = 0; i < all.length; i++) {
    const line = all[i];
    const heading = headingAt(all, i);
    if (heading) {
      close();
      if (section && heading.level <= section.level) {
        excluded.push([section.start, line.start]);
        section = null;
      }
      if (!section && SECTION_TITLES.has(heading.title))
        section = { id: ++sectionCount, start: line.start, level: heading.level };
      if (heading.setext) i++;
      previousBlank = true;
      continue;
    }
    const footnote = line.content.match(FOOTNOTE_DEF);
    if (footnote) {
      open('footnote', '^' + footnote[1], line, footnote[2].length);
      previousBlank = false;
      continue;
    }
    if (!line.content.trim()) {
      if (entry && (entry.kind === 'paragraph' || !section)) close();
      previousBlank = true;
      continue;
    }
    if (entry && entry.kind === 'footnote' && CONTINUATION.test(line.content)) {
      entry.end = line.end;
      continue;
    }
    if (!section) {
      close();
      previousBlank = false;
      continue;
    }
    const numbered = line.content.match(ENTRY_BRACKET) || line.content.match(ENTRY_NUMBER);
    const bullet = !numbered && line.content.match(ENTRY_BULLET);
    if (numbered) open('numbered', numbered[1].replace(/^0+(?=\d)/, ''), line, numbered[2].length);
    else if (bullet) open('listed', null, line, bullet[1].length);
    else if (entry && (!previousBlank || CONTINUATION.test(line.content))) entry.end = line.end;
    else open('paragraph', null, line, line.content.length);
    previousBlank = false;
  }
  close();
  if (section) excluded.push([section.start, work.length]);
  // A free paragraph in a section that also has list entries is an introduction, not a reference.
  const listSections = new Set(
    entries.filter((e) => e.kind === 'numbered' || e.kind === 'listed').map((e) => e.section)
  );
  const references = entries.filter((e) => e.kind !== 'paragraph' || !listSections.has(e.section));
  let position = 0;
  for (const ref of references) {
    if (ref.kind === 'paragraph') ref.kind = 'listed';
    if (ref.kind === 'listed') ref.id = '#' + ++position;
    if (ref.kind === 'footnote') excluded.push([ref.start, ref.end]);
  }
  return { references, excluded: mergeRanges(excluded) };
}

/** Binary search over sorted, non-overlapping [start, end) ranges. */
function overlapsAny(ranges, start, end) {
  let low = 0;
  let high = ranges.length - 1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (ranges[mid][1] <= start) low = mid + 1;
    else if (ranges[mid][0] >= end) high = mid - 1;
    else return true;
  }
  return false;
}

function mergeRanges(ranges) {
  const merged = [];
  for (const [a, b] of ranges.slice().sort((x, y) => x[0] - y[0])) {
    const last = merged[merged.length - 1];
    if (last && a <= last[1]) last[1] = Math.max(last[1], b);
    else merged.push([a, b]);
  }
  return merged;
}

function expandNumeric(label) {
  const targets = [];
  let tooWide = false;
  for (const part of label.split(',')) {
    const bounds = part.split(/[-\u2013]/).map((value) => Number(value.trim()));
    if (bounds.length === 1) targets.push(bounds[0]);
    else {
      const [from, to] = bounds;
      if (to < from || to - from > MAX_RANGE) {
        tooWide = true;
        targets.push(from, to);
      } else for (let n = from; n <= to; n++) targets.push(n);
    }
  }
  return { targets: Array.from(new Set(targets)), tooWide };
}

function emptyCounts() {
  return Object.fromEntries(STATUSES.map((status) => [status, 0]));
}

function referenceStatus(identifiers, needsHuman) {
  if (identifiers.some((id) => id.status === 'format-invalid')) return 'format-invalid';
  if (needsHuman || identifiers.some((id) => id.status === 'needs-human')) return 'needs-human';
  if (identifiers.some((id) => id.status === 'format-valid')) return 'format-valid';
  return 'unchecked';
}

const LIMITS_NOTE =
  'Format checks show that identifiers are well formed. They do not show that a work exists, is reachable or supports the claim that cites it.';

function result(mode, status, input, references, markers, findings, total, notes) {
  const bySeverity = Object.fromEntries(SEVERITIES.map((s) => [s, 0]));
  const byCode = {};
  for (const finding of findings) {
    bySeverity[finding.severity]++;
    byCode[finding.code] = (byCode[finding.code] || 0) + 1;
  }
  const referencesByStatus = emptyCounts();
  for (const ref of references) referencesByStatus[ref.status]++;
  return {
    schemaVersion: 1,
    engineVersion: ENGINE_VERSION,
    mode,
    status,
    verification: { network: false, scope: 'format-only' },
    input,
    counts: {
      references: references.length,
      referencesByStatus,
      markers: markers.length,
      unresolvedMarkers: markers.filter((m) => m.status === 'needs-human').length,
      findings: total,
      bySeverity,
      byCode,
    },
    references,
    markers,
    findings,
    notes: [LIMITS_NOTE, ...notes],
  };
}

function finish(ctx, mode, input, references, markers, truncatedReferences) {
  const total = ctx.findings.length;
  const capped = total > ctx.maxFindings;
  if (truncatedReferences)
    ctx.notes.push('Only the first ' + MAX_REFERENCES + ' references were checked.');
  if (capped) ctx.notes.push('Findings were capped at ' + ctx.maxFindings + ' of ' + total + '.');
  const out = result(
    mode,
    truncatedReferences || capped ? 'truncated' : 'ok',
    input,
    references,
    markers,
    ctx.findings.slice(0, ctx.maxFindings),
    total,
    ctx.notes
  );
  // Counts describe every finding, including those past the cap.
  const bySeverity = Object.fromEntries(SEVERITIES.map((s) => [s, 0]));
  const byCode = {};
  for (const finding of ctx.findings) {
    bySeverity[finding.severity]++;
    byCode[finding.code] = (byCode[finding.code] || 0) + 1;
  }
  out.counts.bySeverity = bySeverity;
  out.counts.byCode = byCode;
  return out;
}

function invalidResult(reason, mode) {
  return result(mode, 'invalid-input', null, [], [], [], 0, [reason]);
}

/**
 * Check every reference and citation marker of one Markdown or plain-text document.
 * input: string or UTF-8 bytes. options: { maxFindings = 500, excerpts = false }.
 */
function checkSources(input, options = {}) {
  const decoded = decode(input);
  if (decoded.error === 'unsupported-input')
    return invalidResult('Input must be text or UTF-8 bytes.', 'document');
  if (decoded.error) return invalidResult('Input is not valid UTF-8.', 'document');
  if (decoded.bytes > MAX_INPUT_BYTES)
    return invalidResult('Input exceeds ' + MAX_INPUT_BYTES + ' bytes.', 'document');
  const { text } = decoded;
  const ctx = makeContext(text, options);
  const work = maskProtected(text);
  const structure = parseStructure(work);
  const truncatedReferences = structure.references.length > MAX_REFERENCES;
  const entries = structure.references.slice(0, MAX_REFERENCES);

  const seenLabels = new Set();
  const seenKeys = new Map();
  const bodies = new Map();
  const references = entries.map((entry) => {
    const from = ctx.locate(entry.start);
    const body = work.slice(entry.textStart, entry.end);
    const items = scanIdentifiers(work, entry.textStart, entry.end, true);
    const identifiers = items.map((item) => identifierRecord(ctx, item, entry.id));
    let needsHuman = false;
    if (!body.trim()) {
      addFinding(ctx, 'reference-empty', entry.start, entry.end, { referenceId: entry.id });
      needsHuman = true;
    }
    if (seenLabels.has(entry.id)) {
      addFinding(ctx, 'duplicate-reference-label', entry.start, entry.end, {
        referenceId: entry.id,
        of: entry.id,
      });
      needsHuman = true;
    } else seenLabels.add(entry.id);
    const keys = identifierKeys(items);
    const textKey = referenceKeyFromText(body.replace(URL_CANDIDATE, ''));
    if (textKey) keys.push('text:' + textKey);
    const original = keys.map((key) => seenKeys.get(key)).find(Boolean);
    if (original && original !== entry.id) {
      addFinding(ctx, 'duplicate-reference', entry.start, entry.end, {
        referenceId: entry.id,
        of: original,
      });
      needsHuman = true;
    }
    for (const key of keys) if (!seenKeys.has(key)) seenKeys.set(key, entry.id);
    const record = {
      id: entry.id,
      kind: entry.kind,
      start: from.cp,
      end: ctx.locate(entry.end).cp,
      line: from.line,
      column: from.column,
      identifiers,
      citedBy: 0,
      status: referenceStatus(identifiers, needsHuman),
    };
    if (original && original !== entry.id) record.duplicateOf = original;
    if (options.excerpts)
      record.excerpt = text.slice(entry.textStart, entry.end).trim().slice(0, 300);
    bodies.set(record, { entry, text: body.normalize('NFC').toLowerCase() });
    return record;
  });

  // Identifiers in running text are syntax-checked too; they belong to no reference.
  let cursor = 0;
  const bodyRanges = [];
  for (const [a, b] of structure.excluded) {
    if (a > cursor) bodyRanges.push([cursor, a]);
    cursor = Math.max(cursor, b);
  }
  if (cursor < work.length) bodyRanges.push([cursor, work.length]);
  for (const [a, b] of bodyRanges)
    for (const item of scanIdentifiers(work, a, b, false)) identifierRecord(ctx, item, null);

  const markers = [];
  const byId = new Map();
  for (const ref of references) if (!byId.has(ref.id)) byId.set(ref.id, ref);
  const byYear = new Map();
  for (const ref of references)
    for (const year of new Set(bodies.get(ref).text.match(/\d{4}/g) || [])) {
      if (!byYear.has(year)) byYear.set(year, []);
      byYear.get(year).push(ref);
    }
  const numbered = references.filter((ref) => ref.kind === 'numbered');
  const listed = references.filter((ref) => ref.kind === 'listed');
  const resolveNumber = (n) =>
    numbered.length ? byId.get(String(n)) : listed.length ? listed[n - 1] : undefined;
  const inBody = (index) => !overlapsAny(structure.excluded, index, index + 1);
  const addMarker = (kind, match, label, targets) => {
    const from = ctx.locate(match.index);
    const marker = {
      kind,
      label,
      start: from.cp,
      end: ctx.locate(match.index + match[0].length).cp,
      line: from.line,
      column: from.column,
      targets: [],
      status: 'format-valid',
    };
    for (const target of targets)
      if (target) {
        target.citedBy++;
        marker.targets.push(target.id);
      }
    markers.push(marker);
    return marker;
  };
  const flag = (marker, code, match, detail) => {
    addFinding(ctx, code, match.index, match.index + match[0].length, detail);
    marker.status = 'needs-human';
  };

  for (const match of work.matchAll(NUMERIC_MARKER)) {
    if (!inBody(match.index)) continue;
    const { targets, tooWide } = expandNumeric(match[1]);
    const resolved = targets.map(resolveNumber);
    const marker = addMarker('numeric', match, match[1], resolved);
    if (tooWide) flag(marker, 'marker-range', match);
    const missing = targets.filter((n, k) => !resolved[k]);
    if (missing.length)
      flag(marker, 'marker-without-reference', match, { label: missing.join(', ') });
  }
  for (const match of work.matchAll(FOOTNOTE_MARKER)) {
    if (!inBody(match.index)) continue;
    const target = byId.get('^' + match[1]);
    const marker = addMarker('footnote', match, '^' + match[1], [target]);
    if (!target) flag(marker, 'marker-without-reference', match, { label: '^' + match[1] });
  }
  if (references.length)
    for (const match of work.matchAll(AUTHOR_DATE)) {
      if (!inBody(match.index)) continue;
      const name = match[1].normalize('NFC').toLowerCase();
      const target = (byYear.get(match[2]) || []).find((ref) =>
        bodies.get(ref).text.includes(name)
      );
      const marker = addMarker('author-date', match, match[1] + ' ' + match[2], [target]);
      if (!target) flag(marker, 'author-date-unmatched', match);
    }
  for (const match of work.matchAll(SOURCE_REQUEST)) {
    if (!inBody(match.index)) continue;
    flag(
      addMarker('source-request', match, match[0].slice(1, -1), []),
      'source-request-open',
      match
    );
  }

  const citesInBody = markers.some((m) => m.kind === 'numeric' || m.kind === 'author-date');
  for (const ref of references) {
    if ((ref.kind === 'footnote' || citesInBody) && ref.citedBy === 0) {
      const { entry } = bodies.get(ref);
      addFinding(ctx, 'reference-not-cited', entry.start, entry.end, { referenceId: ref.id });
    }
  }
  ctx.findings.sort((a, b) => a.start - b.start || a.end - b.end || a.code.localeCompare(b.code));
  return finish(
    ctx,
    'document',
    { bytes: decoded.bytes, codePoints: ctx.locate(text.length).cp },
    references,
    markers.sort((a, b) => a.start - b.start),
    truncatedReferences
  );
}

/**
 * Check references given as a list (strings or { id, text }) without a document,
 * for example the sources a reviewer cited. Offsets are relative to each text.
 */
function checkReferenceList(list, options = {}) {
  if (!Array.isArray(list)) return invalidResult('Expected an array of references.', 'list');
  const truncatedReferences = list.length > MAX_REFERENCES;
  const findings = [];
  const references = [];
  const seenKeys = new Map();
  const seenLabels = new Set();
  for (const [index, item] of list.slice(0, MAX_REFERENCES).entries()) {
    const entry = typeof item === 'string' ? { text: item } : item;
    const id = entry && entry.id !== undefined ? entry.id : '#' + (index + 1);
    if (!entry || typeof entry.text !== 'string' || typeof id !== 'string' || !id)
      return invalidResult('Reference ' + (index + 1) + ' needs a text string.', 'list');
    if (Buffer.byteLength(entry.text, 'utf8') > MAX_REFERENCE_BYTES)
      return invalidResult('Reference ' + (index + 1) + ' is too long.', 'list');
    const ctx = makeContext(entry.text, {});
    const items = scanIdentifiers(entry.text, 0, entry.text.length, true);
    const identifiers = items.map((found) => identifierRecord(ctx, found, id));
    let needsHuman = false;
    const whole = () => [0, entry.text.length];
    if (!entry.text.trim()) {
      addFinding(ctx, 'reference-empty', ...whole(), { referenceId: id });
      needsHuman = true;
    }
    if (seenLabels.has(id)) {
      addFinding(ctx, 'duplicate-reference-label', ...whole(), { referenceId: id, of: id });
      needsHuman = true;
    } else seenLabels.add(id);
    const keys = identifierKeys(items);
    const textKey = referenceKeyFromText(entry.text.replace(URL_CANDIDATE, ''));
    if (textKey) keys.push('text:' + textKey);
    const original = keys.map((key) => seenKeys.get(key)).find(Boolean);
    if (original && original !== id) {
      addFinding(ctx, 'duplicate-reference', ...whole(), { referenceId: id, of: original });
      needsHuman = true;
    }
    for (const key of keys) if (!seenKeys.has(key)) seenKeys.set(key, id);
    const end = ctx.locate(entry.text.length).cp;
    const record = {
      id,
      kind: 'listed',
      start: 0,
      end,
      line: 1,
      column: 1,
      identifiers,
      citedBy: 0,
      status: referenceStatus(identifiers, needsHuman),
    };
    if (original && original !== id) record.duplicateOf = original;
    if (options.excerpts) record.excerpt = entry.text.trim().slice(0, 300);
    references.push(record);
    findings.push(...ctx.findings);
  }
  const ctx = makeContext('', options);
  ctx.findings = findings;
  return finish(ctx, 'list', { references: list.length }, references, [], truncatedReferences);
}

module.exports = {
  ENGINE_VERSION,
  MAX_INPUT_BYTES,
  STATUSES,
  FINDING_CODES: Object.freeze(Object.keys(FINDINGS)),
  checkSources,
  checkReferenceList,
  checkIsbn,
  checkDoi,
  checkUrl,
};
