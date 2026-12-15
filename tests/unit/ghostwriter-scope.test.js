'use strict';

// The 0.26 scope limits are product decisions: keep them visible in what ships.
const fs = require('node:fs');
const path = require('node:path');
const yaml = require('js-yaml');

const repo = path.resolve(__dirname, '../..');
const pack = path.join(repo, 'src/bmad-plus/packs/pack-ghostwriter');
const read = (file) => fs.readFileSync(path.join(pack, file), 'utf8');
const registry = yaml.load(fs.readFileSync(path.join(repo, 'registry.yaml'), 'utf8'));
const ghostwriter = registry.packs.ghostwriter;

function files(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? files(full) : [full];
  });
}

test('the audit workflow refuses detector evasion, watermark removal, scores and attribution', () => {
  const scope = read('workflows/audit.md').split('## Out of scope')[1];
  expect(scope).toBeDefined();
  for (const topic of [/detector/, /watermark/, /how human/, /who wrote/]) {
    expect(scope).toMatch(topic);
  }
  expect(read('workflows/audit.md')).toMatch(/no overall score and no verdict/);
});

test('Ghostwriter stays a single persona with seven skills and ships no Python', () => {
  expect(ghostwriter.agents).toEqual(['ghostwriter']);
  expect(ghostwriter.personas).toHaveLength(1);
  expect(ghostwriter.skills).toContain('ghostwriter-audit');
  expect(ghostwriter.personas[0].uses_skills).toEqual(ghostwriter.skills);
  expect(ghostwriter.runtime).toEqual(['node']);
  expect(files(pack).filter((file) => /\.(py|pyc)$|requirements\.txt$/.test(file))).toEqual([]);
});

test('every registered workflow is routed by the shipped catalog and the intake', () => {
  const catalog = JSON.parse(read('shared/catalog.json'));
  const intake = yaml.load(read('intake.yaml'));
  const choices = intake.sections
    .flatMap((section) => section.questions)
    .find((question) => question.id === 'workflow').choices;
  expect(catalog.workflows.map((route) => route.id)).toEqual(ghostwriter.workflows);
  expect(choices).toEqual(ghostwriter.workflows);
  for (const route of catalog.workflows) {
    expect(ghostwriter.skills).toContain(route.skill);
    expect(fs.existsSync(path.join(pack, route.path))).toBe(true);
    expect(read('SKILL.md')).toContain('(' + route.path + ')');
  }
});

test('the audit pipeline waits for approval before any edit', () => {
  const pipeline = ghostwriter.pipelines.find((item) => item.id === 'ghostwriter-audit-and-revise');
  expect(pipeline.steps).toEqual([
    { workflow: 'audit', gate: 'auto' },
    { workflow: 'humanize', gate: 'require_approval' },
    { workflow: 'agent-output-review', gate: 'auto' },
  ]);
});
