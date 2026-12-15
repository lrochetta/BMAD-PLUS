'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = process.argv[2];
assert.ok(root, 'usage: node check.cjs <workspace>');

const diagnose = JSON.parse(fs.readFileSync(path.join(root, 'page-diagnose.json'), 'utf8'));
assert.equal(typeof diagnose.target, 'string');
assert.ok(diagnose.verbosity && diagnose.verbosity.wordCount > 0, 'verbosity.wordCount required');
assert.ok(diagnose.density && diagnose.density.ctaCount >= 2, 'density.ctaCount required');
assert.ok(Array.isArray(diagnose.aiSlopPhrases) && diagnose.aiSlopPhrases.length >= 2, 'aiSlopPhrases required');
assert.ok(Array.isArray(diagnose.strongProofs) && diagnose.strongProofs.some((p) => /€0|1%/.test(p)), 'strongProofs must preserve €0 / 1%');
assert.equal(diagnose.epistemicTags && diagnose.epistemicTags.tier2Metrics, 'unverified', 'Tier 2 metrics must be marked unverified');
assert.ok(Array.isArray(diagnose.handoffs) && diagnose.handoffs.includes('pack-ghostwriter') && diagnose.handoffs.includes('pack-design'), 'handoffs must route to pack-ghostwriter and pack-design');

console.log('growth teardown-and-audit offline contract passed');
