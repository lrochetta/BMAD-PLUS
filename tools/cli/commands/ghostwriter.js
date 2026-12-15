'use strict';

const fs = require('node:fs');
const path = require('node:path');
const ghostwriter = require('../lib/ghostwriter');
const audit = require('../lib/ghostwriter-audit');
const optional = require('../lib/ghostwriter-optional');
const { styleOptions } = require('../lib/ghostwriter-style-cli');

const append = (value, entries) => [...entries, value];

const AUDIT_EXIT = { clean: 0, findings: 1, unusable: 2 };

function readAuditInput(file) {
  const flags = fs.constants.O_RDONLY | (fs.constants.O_NONBLOCK || 0);
  const descriptor = fs.openSync(file, flags);
  try {
    const stat = fs.fstatSync(descriptor);
    if (!stat.isFile()) throw new Error('Expected a regular file.');
    const limit = audit.constants.MAX_INPUT_BYTES;
    if (stat.size > limit) return Buffer.alloc(limit + 1);
    const buffer = Buffer.allocUnsafe(limit + 1);
    let length = 0;
    while (length < buffer.length) {
      const n = fs.readSync(descriptor, buffer, length, buffer.length - length, null);
      if (!n) break;
      length += n;
    }
    return buffer.subarray(0, length);
  } finally {
    fs.closeSync(descriptor);
  }
}

function auditLines(file, result, excerpts) {
  const lines = result.findings.map((f) =>
    [
      file + ':' + f.line + ':' + f.column,
      f.severity,
      f.ruleId,
      f.message + (excerpts && f.excerpt !== undefined ? ' [' + f.excerpt + ']' : ''),
    ].join('  ')
  );
  const severities = Object.entries(result.counts.bySeverity)
    .filter(([, n]) => n)
    .map(([s, n]) => s + ' ' + n)
    .join(', ');
  const skipped = result.coverage.rulesSkipped;
  lines.push(
    (result.counts.total
      ? result.counts.total + ' finding(s) (' + severities + ')'
      : 'No findings') +
      '. Rules run: ' +
      result.coverage.rulesRun +
      ', candidates not run: ' +
      skipped.candidate +
      ', other languages: ' +
      skipped.language +
      '.'
  );
  if (result.status === 'truncated')
    lines.push('Only the first ' + result.counts.reported + ' findings are listed.');
  if (result.notes.length) lines.push('Notes: ' + result.notes.join(', '));
  return lines.join('\n');
}

/** Read-only audit of one file. Exit 0: no findings, 1: findings, 2: unusable input or usage. */
function runAudit(file, options) {
  const json = Boolean(options.json);
  const fail = (message) => {
    process.exitCode = AUDIT_EXIT.unusable;
    if (json) console.log(JSON.stringify({ schemaVersion: 1, status: 'error', error: message }));
    else console.error('Ghostwriter audit: ' + message);
  };
  if (!file)
    return fail('Use audit FILE [--lang fr,en] [--json] [--include-candidates] [--excerpts].');
  const root = path.resolve(options.directory || process.cwd());
  const target = path.resolve(root, file);
  let bytes;
  try {
    bytes = readAuditInput(target);
  } catch (error) {
    return fail(error.code ? 'Cannot read the supplied file.' : error.message);
  }
  let result;
  try {
    const format = options.format || (/\.(?:md|markdown|mdx)$/i.test(target) ? 'markdown' : 'text');
    const maxFindings =
      options.maxFindings === undefined ? undefined : Number.parseInt(options.maxFindings, 10);
    result = audit.audit(bytes, {
      languages: options.lang || options.locale || undefined,
      includeCandidates: Boolean(options.includeCandidates),
      excerpts: Boolean(options.excerpts),
      format,
      maxFindings,
      catalogDir: options.catalog ? path.resolve(root, options.catalog) : undefined,
    });
  } catch (error) {
    return fail(error.message);
  }
  if (json) console.log(JSON.stringify(result, null, 2));
  else if (result.status === 'invalid-input')
    console.error('Ghostwriter audit: the input is not usable (' + result.notes.join(', ') + ').');
  else console.log(auditLines(file, result, options.excerpts));
  process.exitCode =
    result.status === 'invalid-input'
      ? AUDIT_EXIT.unusable
      : result.counts.total
        ? AUDIT_EXIT.findings
        : AUDIT_EXIT.clean;
}

module.exports = {
  command: 'ghostwriter <action> [run-id]',
  description:
    'Prepare an editorial revision, execute it through Nexus and check its evidence; audit, style and sources analyse a file without changing it',
  options: [
    ['-d, --directory <path>', 'Installed project directory'],
    ['--workflow <id>', 'Editorial workflow'],
    ['--input <path>', 'One selected project-relative prose file'],
    ['--source <path>', 'Additional factual source (repeatable)', append, []],
    ['--brief <path>', 'Project-relative editorial brief'],
    ['--profile <id>', 'Versioned voice profile (default preserves the draft voice)'],
    ['--locale <locale>', 'Target locale'],
    ['--source-locale <locale>', 'Locale of the source text'],
    ['--content-type <type>', 'Editorial genre (default documentation)'],
    [
      '--field <pointer>',
      'Editable RFC 6901 field in a JSON or YAML input (repeatable)',
      append,
      [],
    ],
    ['--mode <mode>', 'manual, host_policy or orchestrated'],
    ['--attempt <id>', 'Exact current execution attempt for collection'],
    ['--retry', 'Create a new attempt after a terminal execution'],
    ['--codex <path>', 'Absolute path to the Codex CLI for the orchestrated backend'],
    ['--model <id>', 'Request a model for the observed Codex sessions'],
    ['--lang <codes>', 'Comma-separated language codes of the analysed text (en, fr, es, pt-BR)'],
    ['--before <path>', 'Earlier version of the file, to measure how much a revision rewrote'],
    ['--baseline <path>', 'Computed style profile of the author to compare with'],
    ['--json', 'Print the machine-readable result'],
    ['--include-candidates', 'Audit: also run candidate rules'],
    ['--excerpts', 'Audit: include short excerpts of each finding'],
    ['--format <format>', 'Audit: text or markdown (default from the file extension)'],
    ['--max-findings <n>', 'Audit: list at most n findings (default 500)'],
    ['--catalog <path>', 'Audit: rule catalog directory (maintainers)'],
    // Style-only options the shared list does not already declare (for example --sample).
    ...styleOptions.filter(
      ([flags]) => !['--lang', '--baseline', '--before', '--json'].includes(flags.split(/[ ,]/)[0])
    ),
  ],
  action: async (action, id, options = {}) => {
    if (action === 'audit') return runAudit(id, options);
    const root = path.resolve(options.directory || process.cwd());
    if (optional.ACTIONS.includes(action)) {
      process.exitCode = await optional.dispatch(action, id, options, { root });
      return;
    }
    try {
      let result;
      if (action === 'prepare' && !id && options.input && options.workflow) {
        result = ghostwriter.prepare(root, options);
      } else if (action === 'run' && id) {
        result = await ghostwriter.run(root, id, options);
      } else if (['collect', 'check', 'gate'].includes(action) && id) {
        if (action === 'collect' && !options.attempt)
          throw new Error('collect requires --attempt attempt-N.');
        result = await ghostwriter.evaluate(root, id, action, options.attempt);
      } else {
        throw new Error(
          'Use prepare --workflow ID --input FILE, run ID, collect ID --attempt ATTEMPT, check ID, gate ID or audit FILE.'
        );
      }
      if (options.json) console.log(JSON.stringify(result, null, 2));
      else if (result.status === 'prepared')
        console.log(
          'Prepared ' + result.run_id + '\n' + result.manifest_path + '\nExecution has not started.'
        );
      else
        console.log(
          [result.run_id + ': ' + result.gate.verdict, ...result.gate.reasons, result.receipt_path]
            .filter(Boolean)
            .join('\n')
        );
      // Running a worker and recording evidence are distinct actions; only gate/check assign delivery exit codes.
      if (action === 'run' && result.collection_required === true) process.exitCode = 0;
      else
        process.exitCode = result.gate
          ? { accepted: 0, findings: 1, incomplete: 2 }[result.gate.verdict]
          : 0;
    } catch (error) {
      const verdict = ['check', 'collect', 'gate', 'run'].includes(action) ? 'incomplete' : 'error';
      process.exitCode = verdict === 'error' ? 1 : 2;
      if (options.json)
        console.log(JSON.stringify({ schema_version: 1, status: verdict, error: error.message }));
      else console.error('Ghostwriter: ' + error.message);
    }
  },
};
