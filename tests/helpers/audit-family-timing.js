'use strict';
/**
 * Times one rule family for one language in a fresh process, the way the command line runs
 * an audit, and prints { ms, status } as JSON. Used by tests/unit/ghostwriter-catalog.test.js.
 * Usage: node audit-family-timing.js <catalog-dir> <family> <language>
 */
const { audit, loadCatalog } = require('../../tools/cli/lib/ghostwriter-audit');
const { referenceMs, hostileMiB } = require('./audit-speed');

const [dir, family, language] = process.argv.slice(2);
const catalog = loadCatalog(dir, { strict: false });
const rules = catalog.rules.filter(
  (r) =>
    r.status !== 'deprecated' &&
    r.family === family &&
    (r.language === '*' || r.language === language)
);
const input = hostileMiB(rules);
let status;
const ms = referenceMs(() => {
  status = audit(input, {
    catalog,
    families: [family],
    includeCandidates: true,
    languages: [language],
    format: 'markdown',
  }).status;
});
process.stdout.write(JSON.stringify({ ms, status }) + '\n');
