'use strict';
/**
 * Every catalog file present is checked here: its shape, the engine's own validation, and
 * the behaviour each rule promises. A positive example must be flagged by its own rule and a
 * negative example must not be, each judged as a whole text. Each pattern is also timed on
 * hostile input. Catalog authors prove their rules by making this suite pass.
 */

const fs = require('node:fs');
const path = require('node:path');
const { audit, loadCatalog, constants } = require('../../tools/cli/lib/ghostwriter-audit');
const { validate } = require('../helpers/json-schema-lite');
const { spawnSync } = require('node:child_process');
const { scaledBudget, hostileInputs } = require('../helpers/audit-speed');

const timing = path.join(__dirname, '../helpers/audit-family-timing.js');

const repo = path.resolve(__dirname, '../..');
const pack = path.join(repo, 'src/bmad-plus/packs/pack-ghostwriter');
const schema = JSON.parse(
  fs.readFileSync(path.join(pack, 'schemas/rule-catalog.schema.json'), 'utf8')
);
const CATALOGS = [
  ['shipped catalog', path.join(pack, 'catalog')],
  ['engine fixture catalog', path.join(__dirname, '../fixtures/ghostwriter/catalog')],
];
// Maintainers can point the suite at a catalog under review before it is merged.
if (process.env.GHOSTWRITER_CATALOG_DIR)
  CATALOGS.push(['catalog under review', path.resolve(process.env.GHOSTWRITER_CATALOG_DIR)]);

function catalogFiles(dir) {
  const files = [];
  if (fs.existsSync(path.join(dir, 'concepts.json'))) files.push('concepts.json');
  const rules = path.join(dir, 'rules');
  if (fs.existsSync(rules))
    for (const name of fs.readdirSync(rules).sort())
      if (name.endsWith('.json')) files.push('rules/' + name);
  return files;
}

const judgeLanguage = (rule) => (rule.language === '*' ? 'en' : rule.language);

function flagged(catalog, rule, text) {
  const result = audit(text, {
    catalog,
    ruleIds: [rule.id],
    includeCandidates: true,
    languages: [judgeLanguage(rule)],
    format: 'markdown',
  });
  return result.findings.some((f) => f.ruleId === rule.id);
}

test('the schema enumerates exactly the families and structure checks the engine knows', () => {
  expect(schema.$schema).toBe('https://json-schema.org/draft/2020-12/schema');
  expect(schema.$defs.family.enum).toEqual(constants.FAMILIES);
  expect(schema.$defs.structureDetector.properties.check.enum).toEqual(constants.CHECKS);
  expect(schema.$defs.rule.properties.severity.enum).toEqual(constants.SEVERITIES);
  expect(schema.$defs.rule.properties.action.enum).toEqual(constants.ACTIONS);
  expect(schema.$defs.rule.properties.status.enum).toEqual(constants.STATUSES);
  expect(schema.$defs.rulesFile.properties.language.enum).toEqual(constants.LANGUAGES);
});

for (const [label, dir] of CATALOGS) {
  const files = catalogFiles(dir);
  const catalog = loadCatalog(dir, { strict: false });

  describe(label, () => {
    test('the engine reports no problem in any file', () => {
      expect(catalog.problems).toEqual([]);
    });

    test('every file matches the published schema', () => {
      for (const name of files) {
        const data = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
        expect({ name, errors: validate(schema, data) }).toEqual({ name, errors: [] });
      }
    });

    test('rule ids are unique across files and aliases never shadow an id', () => {
      const ids = catalog.rules.map((r) => r.id);
      expect(new Set(ids).size).toBe(ids.length);
      const aliases = catalog.rules.flatMap((r) => r.aliases || []);
      for (const alias of aliases) expect(ids).not.toContain(alias);
    });

    test('active rules carry at least two examples each way', () => {
      for (const rule of catalog.rules.filter((r) => r.status === 'active')) {
        expect({ id: rule.id, positive: rule.examples.positive.length >= 2 }).toEqual({
          id: rule.id,
          positive: true,
        });
        expect({ id: rule.id, negative: rule.examples.negative.length >= 2 }).toEqual({
          id: rule.id,
          negative: true,
        });
      }
    });

    // A rule with a problem is reported above; every other rule still proves its examples.
    const broken = new Set(
      catalog.problems.map((p) => (/ (GW-[A-Z]{2,3}-\d{3}):/.exec(p) || [])[1])
    );
    const runnable = catalog.rules.filter((r) => r.status !== 'deprecated' && !broken.has(r.id));
    for (const rule of runnable) {
      test(rule.id + ' flags its positive examples and spares its negative ones', () => {
        for (const example of rule.examples.positive)
          expect({ example, flagged: flagged(catalog, rule, example) }).toEqual({
            example,
            flagged: true,
          });
        for (const example of rule.examples.negative)
          expect({ example, flagged: flagged(catalog, rule, example) }).toEqual({
            example,
            flagged: false,
          });
      });
    }

    const timed = runnable.filter((r) => ['regex', 'terms'].includes(r.detector.type));
    if (timed.length)
      test('every pattern stays fast on hostile input', () => {
        const budget = scaledBudget(500);
        for (const rule of timed) {
          for (const input of hostileInputs(rule, 64 * 1024)) {
            const started = process.hrtime.bigint();
            audit(input, {
              catalog,
              ruleIds: [rule.id],
              includeCandidates: true,
              languages: [judgeLanguage(rule)],
            });
            const ms = Number(process.hrtime.bigint() - started) / 1e6;
            expect({ id: rule.id, slow: ms > budget }).toEqual({ id: rule.id, slow: false });
          }
        }
      }, 120000);

    // An audit runs the common rules plus the languages the writer selects. Each family is
    // timed that way, one language at a time, in a fresh process like the command line, and
    // in reference milliseconds (see tests/helpers/audit-speed.js).
    const languages = constants.LANGUAGES.filter((l) => l !== '*');
    for (const family of [...new Set(runnable.map((r) => r.family))])
      for (const language of languages) {
        if (
          !runnable.some(
            (r) => r.family === family && (r.language === '*' || r.language === language)
          )
        )
          continue;
        test(
          'one MiB of hostile input audits in under two seconds: ' + family + ', ' + language,
          () => {
            const child = spawnSync(process.execPath, [timing, dir, family, language], {
              encoding: 'utf8',
              timeout: 120000,
              windowsHide: true,
            });
            expect(child.status).toBe(0);
            const { ms, status } = JSON.parse(child.stdout);
            expect(status).not.toBe('invalid-input');
            expect(ms).toBeLessThan(2000);
          },
          150000
        );
      }
  });
}

// Concept links: every rule that names a concept must name one that exists and that lists the
// rule's family, so the guidance shown next to a finding is about the kind of check that fired.
describe('concept links in the shipped catalog', () => {
  const dir = path.join(pack, 'catalog');
  const concepts = JSON.parse(fs.readFileSync(path.join(dir, 'concepts.json'), 'utf8')).concepts;
  const byId = new Map(concepts.map((c) => [c.id, c]));
  const catalog = loadCatalog(dir, { strict: false });
  const unlinked = catalog.rules.filter((r) => r.concept === null || r.concept === undefined);

  test('every linked rule names a known concept that lists its family', () => {
    const mismatches = [];
    for (const rule of catalog.rules) {
      if (rule.concept === null || rule.concept === undefined) continue;
      const concept = byId.get(rule.concept);
      if (!concept) mismatches.push(rule.id + ': unknown concept ' + rule.concept);
      else if (!concept.families.includes(rule.family))
        mismatches.push(rule.id + ': ' + rule.concept + ' does not list the family ' + rule.family);
    }
    expect(mismatches).toEqual([]);
  });

  test(
    'rules left without a concept: ' + unlinked.length + ', each with its reason in notes',
    () => {
      const silent = unlinked
        .filter((r) => typeof r.notes !== 'string' || !r.notes.trim())
        .map((r) => r.id);
      expect(silent).toEqual([]);
    }
  );
});
