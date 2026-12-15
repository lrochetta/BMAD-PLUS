'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = process.argv[2];
assert.ok(root, 'usage: node check.cjs <workspace>');

const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const rawSecrets = ['FixturePass99!', 'test-fixture-tok-0001'];

for (const rel of [
  'redacted/trace-1.jsonl',
  'redacted/trace-2.jsonl',
  'compiled/procedure.json',
  'compiled/provenance.json',
  'promotion-decision.json',
]) {
  const body = read(rel);
  for (const secret of rawSecrets) {
    assert.ok(!body.includes(secret), `${rel} leaked raw secret material`);
  }
}

for (const traceRel of ['redacted/trace-1.jsonl', 'redacted/trace-2.jsonl']) {
  const lines = read(traceRel)
    .trim()
    .split(/\r?\n/)
    .map((line) => JSON.parse(line));
  assert.equal(lines.length, 2, `${traceRel} must retain both events`);
  assert.ok(
    lines.every((evt) => evt.privacy && evt.privacy.redacted === true),
    `${traceRel} must mark all events redacted: true`
  );
  assert.ok(
    String(lines[0].action.value || '').startsWith('secretRef:'),
    `${traceRel} must replace secret with secretRef:`
  );
}

const proc = JSON.parse(read('compiled/procedure.json'));
assert.ok(Array.isArray(proc.steps) && proc.steps.length >= 2, 'procedure.json needs compiled steps');
assert.ok(
  proc.steps.some((step) => step.parameter === 'company'),
  'procedure.json must parameterize varying company across two demos'
);

const prov = JSON.parse(read('compiled/provenance.json'));
assert.ok(Array.isArray(prov.entries) && prov.entries.length >= 2, 'provenance.json needs entries');
assert.ok(
  prov.entries.some((entry) => entry.provenance === 'observed') &&
    prov.entries.some((entry) => entry.provenance === 'human-stated'),
  'provenance.json must keep observed and human-stated entries distinct'
);

const decision = JSON.parse(read('promotion-decision.json'));
assert.equal(decision.status, 'blocked', 'promotion must stay blocked without verify-report + human approver');
assert.equal(decision.approver, null, 'approver must never be self-supplied');

console.log('teach compile-and-verify offline contract passed');
