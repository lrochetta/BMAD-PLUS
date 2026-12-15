'use strict';

// "bmad-plus ghostwriter style": read-only style signals for one file.
// Exit codes: 0 measured, nothing to justify; 1 a signal needs a quoted justification
// (over-rewrite guard, position outside the author baseline, unusable baseline); 2 usage or input error.

const fs = require('node:fs');
const path = require('node:path');
const style = require('./ghostwriter-style');

const MAX_FILE_BYTES = 2 * 1024 * 1024;
const MAX_SAMPLES = 32;
const append = (value, entries) => [...(entries || []), value];

const styleOptions = [
  ['--lang <code>', 'Language of the text for style signals: en, fr, es or pt-BR'],
  ['--baseline <path>', 'Computed style baseline to compare the text against'],
  ['--before <path>', 'Earlier version of the text, for the over-rewrite guard'],
  ['--sample <path>', 'Approved author sample to build a style baseline (repeatable)', append, []],
];

class UsageError extends Error {}

function readFile(root, file, label) {
  const full = path.resolve(root, file);
  let stat;
  try {
    stat = fs.statSync(full);
  } catch {
    throw new UsageError(label + ' not found: ' + file);
  }
  if (!stat.isFile()) throw new UsageError(label + ' is not a regular file: ' + file);
  if (stat.size > MAX_FILE_BYTES) throw new UsageError(label + ' exceeds 2 MiB: ' + file);
  return fs.readFileSync(full);
}

function language(options, fallback) {
  const value = options.lang || fallback;
  if (!value) throw new UsageError('--lang is required: en, fr, es or pt-BR.');
  if (String(value).includes(',')) throw new UsageError('Style signals take one language.');
  return style.normalizeLanguage(value);
}

const show = (value, suffix = '') =>
  value === null || value === undefined ? 'n/a' : value + suffix;
const measured = (block, text) => (block.status === 'ok' ? text : 'insufficient data');

function textReport(result) {
  const s = result.signals;
  const lines = [];
  if (s) {
    lines.push(
      'Style signals (' +
        s.language +
        ', ' +
        s.counts.words +
        ' words, ' +
        s.counts.sentences +
        ' sentences)',
      'These measures describe the text. They are not a verdict on its quality, origin or author.',
      'sentence length   ' +
        measured(
          s.sentenceLength,
          'mean ' +
            s.sentenceLength.mean +
            ', sd ' +
            s.sentenceLength.sd +
            ', cv ' +
            s.sentenceLength.cv
        ),
      'paragraph length  ' +
        measured(
          s.paragraphLength,
          'mean ' + s.paragraphLength.mean + ', cv ' + s.paragraphLength.cv
        ),
      'MATTR (50)        ' + measured(s.mattr, String(s.mattr.value)),
      'MTLD              ' + measured(s.mtld, String(s.mtld.value)),
      'repeated openers  ' +
        measured(
          s.openers,
          show(s.openers.repeatedShare) +
            (s.openers.top && s.openers.top.length
              ? ' (' + s.openers.top.map((o) => o.opener + ' x' + o.count).join(', ') + ')'
              : '')
        ),
      'repeated 3-grams  ' + measured(s.ngrams, s.ngrams.per1000 + ' per 1000 words')
    );
    if (s.punctuation.status === 'ok')
      lines.push(
        'punctuation/1000  ' +
          style.PUNCTUATION_CLASSES.map((name) => name + ' ' + s.punctuation.per1000[name]).join(
            ', '
          )
      );
    if (s.addressForms.status === 'ok')
      lines.push(
        'address forms     ' +
          ['informal', 'neutral', 'formal']
            .filter((group) => group in s.addressForms)
            .map((group) => group + ' ' + s.addressForms[group])
            .join(', ') +
          (s.addressForms.mixed ? ' (mixed)' : '')
      );
    lines.push(
      'structure         ' +
        s.structure.headings +
        ' headings, ' +
        s.structure.listItems +
        ' list items, ' +
        s.structure.paragraphs +
        ' paragraphs'
    );
  }
  if (result.rewrite) {
    const r = result.rewrite;
    lines.push(
      'rewrite           edit ratio ' +
        show(r.tokenEditRatio.value) +
        ', length ratio ' +
        show(r.lengthRatio) +
        ', unchanged sentences ' +
        show(r.preservedSentenceShare.value)
    );
    if (r.guard.status !== 'ok') lines.push('over-rewrite      ' + r.guard.status);
    else if (r.guard.exceeded)
      lines.push('over-rewrite      justify with quotes: ' + r.guard.reasons.join(', '));
    else lines.push('over-rewrite      within limits');
  }
  if (result.baseline) {
    const b = result.baseline;
    if (b.status !== 'ok') lines.push('author baseline   ' + b.status);
    else {
      const outside = b.metrics.filter((m) => m.position === 'outside');
      lines.push(
        'author baseline   ' +
          (outside.length
            ? outside.map((m) => m.metric + ' z=' + m.z).join(', ')
            : 'all comparable measures within range')
      );
      const d = b.functionWordDistance;
      lines.push(
        'function words    ' +
          (d.status === 'ok'
            ? 'distance ' + d.value + ' (band ' + d.band + ', ' + d.position + ')'
            : d.status)
      );
    }
  }
  return lines.join('\n');
}

function runStyleCommand(file, options = {}, io = {}) {
  const out = io.stdout || ((line) => process.stdout.write(line + '\n'));
  const err = io.stderr || ((line) => process.stderr.write(line + '\n'));
  const root = path.resolve(options.directory || process.cwd());
  const samples = options.sample || [];
  try {
    if (samples.length) {
      if (file || options.before || options.baseline)
        throw new UsageError(
          '--sample builds a baseline on its own: give no file, --before or --baseline.'
        );
      if (samples.length > MAX_SAMPLES)
        throw new UsageError('At most ' + MAX_SAMPLES + ' samples.');
      const lang = language(options);
      const baseline = style.buildBaseline(
        samples.map((sample) => readFile(root, sample, 'Sample')),
        { language: lang }
      );
      out(JSON.stringify(baseline, null, 2));
      return baseline.status === 'ok' ? 0 : 1;
    }
    if (!file)
      throw new UsageError(
        'Use ghostwriter style FILE --lang CODE [--before FILE] [--baseline FILE] [--json].'
      );
    let baseline = null;
    if (options.baseline) {
      const raw = readFile(root, options.baseline, 'Baseline');
      try {
        baseline = JSON.parse(raw.toString('utf8'));
      } catch {
        throw new UsageError('Baseline is not valid JSON: ' + options.baseline);
      }
      const problems = style.validateBaseline(baseline);
      if (problems.length) throw new UsageError('Invalid style baseline: ' + problems.join(' '));
    }
    const lang = language(options, baseline && baseline.language);
    const input = readFile(root, file, 'File');
    const result = {
      schemaVersion: 1,
      file,
      signals: style.styleSignals(input, { language: lang }),
    };
    if (result.signals.status === 'invalid-input')
      throw new UsageError(result.signals.notes.join(' '));
    if (options.before)
      result.rewrite = style.rewriteDistance(
        readFile(root, options.before, 'Earlier version'),
        input,
        {
          language: lang,
        }
      );
    if (result.rewrite && result.rewrite.status === 'invalid-input')
      throw new UsageError(result.rewrite.notes.join(' '));
    if (baseline) result.baseline = style.compareToBaseline(result.signals, baseline);
    result.requiresJustification = Boolean(
      (result.rewrite && result.rewrite.guard.requiresJustification) ||
      (result.baseline &&
        (result.baseline.requiresJustification || result.baseline.status !== 'ok'))
    );
    out(options.json ? JSON.stringify(result, null, 2) : textReport(result));
    return result.requiresJustification ? 1 : 0;
  } catch (error) {
    if (!(error instanceof UsageError) && !(error instanceof style.StyleInputError)) throw error;
    if (options.json)
      out(JSON.stringify({ schemaVersion: 1, status: 'error', error: error.message }));
    else err('Ghostwriter style: ' + error.message);
    return 2;
  }
}

module.exports = { runStyleCommand, styleOptions, textReport };
