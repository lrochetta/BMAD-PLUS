'use strict';
/**
 * Timing budgets for the Ghostwriter audit are stated for an unloaded reference machine.
 * A shared runner can be several times slower while other jobs run. referenceMs therefore
 * times the work between two runs of a fixed workload and converts it to reference
 * milliseconds; load that slows both alike cancels out. scaledBudget does the coarser
 * version for loops of many small timings, with a capped factor.
 */
const { audit, loadCatalog } = require('../../tools/cli/lib/ghostwriter-audit');

// One unloaded core of the support-dev runner does this workload in about 55 ms.
const REFERENCE_MS = 60;
const MAX_FACTOR = 4;
const empty = loadCatalog(__dirname + '/no-catalog-here');
const input = 'Une phrase ordinaire, avec des mots. '.repeat(28000);

function workload() {
  const started = process.hrtime.bigint();
  const re = /(?<![\p{L}])\p{L}{2,20}(?:ent|ons) [^.\n]{1,40}?,/gu;
  while (re.exec(input));
  audit(input, { catalog: empty, languages: ['fr'] });
  return Number(process.hrtime.bigint() - started) / 1e6;
}

/** Budget in milliseconds for work that takes at most budgetMs on the reference machine. */
function scaledBudget(budgetMs) {
  const best = Math.min(workload(), workload(), workload());
  return budgetMs * Math.min(MAX_FACTOR, Math.max(1, best / REFERENCE_MS));
}

/** Time fn in reference milliseconds: the best of runs, each bracketed by the workload. */
function referenceMs(fn, runs = 2) {
  let best = Infinity;
  for (let i = 0; i < runs; i++) {
    const before = workload();
    const started = process.hrtime.bigint();
    fn();
    const ms = Number(process.hrtime.bigint() - started) / 1e6;
    const after = workload();
    best = Math.min(best, (ms * REFERENCE_MS) / Math.max(REFERENCE_MS, (before + after) / 2));
  }
  return best;
}

/** Hostile inputs for one rule: long runs, separators, markup and its own examples. */
function hostileInputs(rule, size) {
  const fill = (unit) => unit.repeat(Math.ceil(size / unit.length)).slice(0, size);
  const own = [...rule.examples.positive, ...rule.examples.negative].join('\n') || 'x';
  return [
    fill('a'),
    fill('\u00e9'),
    fill('ab '),
    fill(' '),
    fill('a, b and c, d et e, f y g, '),
    fill('\u2014 \u00ab \u201c " \' ( ) [ ] : ; . ! ? '),
    fill('## A: B C D E\n- **x:** y\n'),
    fill(own + ' '),
    fill(own.replace(/\s/gu, '')),
  ];
}

/** One MiB of hostile input built from a set of rules (cut by bytes, as the engine caps). */
function hostileMiB(rules) {
  let input = rules.flatMap((r) => hostileInputs(r, 12 * 1024)).join('\n\n');
  while (Buffer.byteLength(input) < 1024 * 1024) input += '\n\n' + input;
  // A character cut in two decodes as U+FFFD, so the text stays well formed.
  return Buffer.from(input)
    .subarray(0, 1024 * 1024)
    .toString('utf8');
}

module.exports = { scaledBudget, referenceMs, hostileInputs, hostileMiB };
