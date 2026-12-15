'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { lintSpecText, lintSpecFile } = require('../../tools/cli/lib/spec-lint');

const REPO = path.resolve(__dirname, '../..');

describe('spec-lint advisory EARS and traceability checks', () => {
  let tmpDir;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'bmad-spec-lint-'));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  test('reports clean when requirements use EARS obligations and measurable bounds', () => {
    const doc = [
      '# Checkout Spec',
      '- REQ-001: When a customer submits payment, the API shall respond in under 400 ms.',
      '- INV-001: The ledger must keep debit and credit sums equal across settled batches.',
      '```md',
      '- REQ-999: Fast and seamless example inside code fence is ignored.',
      '```',
    ].join('\n');

    const result = lintSpecText(doc, { file: 'docs/spec.md' });
    expect(result.status).toBe('clean');
    expect(result.summary).toEqual({
      requirements: 1,
      invariants: 1,
      findings: 0,
      duplicates: 0,
      uncovered: 0,
      orphanReferences: 0,
    });
    expect(result.ids.declared).toEqual(['REQ-001', 'INV-001']);
  });

  test('flags missing EARS obligation, vague EN/FR qualifiers, and duplicate IDs as advisory', () => {
    const doc = [
      '- REQ-001: The dashboard displays a fast, seamless onboarding flow etc.',
      '- REQ-002: Le système doit fournir une interface intuitive et rapide.',
      '- REQ-001: Duplicate requirement ID must be flagged.',
    ].join('\n');

    const result = lintSpecText(doc, { file: 'spec.md' });
    expect(result.status).toBe('advisory');
    expect(result.findings.some((f) => f.kind === 'ears-pattern' && f.id === 'REQ-001')).toBe(true);
    const terms = result.findings.filter((f) => f.kind === 'vague-qualifier').map((f) => f.term);
    expect(terms).toEqual(
      expect.arrayContaining(['fast', 'seamless', 'etc.', 'intuitif', 'rapide'])
    );
    expect(result.ids.duplicates).toEqual([{ id: 'REQ-001', lines: [1, 3] }]);
  });

  test('checks verbatim REQ/INV traceability against upstream --input files', () => {
    const prd = [
      '- REQ-001: The checkout service shall validate IBAN checksums.',
      '- REQ-002: The system shall emit an audit event per transfer.',
      '- INV-001: The API must never expose secret tokens.',
    ].join('\n');
    const arch = [
      '# Architecture',
      'Implements REQ-001 and INV-001, plus unverified REQ-999.',
    ].join('\n');

    const result = lintSpecText(arch, { file: 'arch.md', sourceTexts: [prd] });
    expect(result.status).toBe('advisory');
    expect(result.ids.uncovered).toEqual(['REQ-002']);
    expect(result.ids.orphanReferences).toEqual(['REQ-999']);
  });

  test('rejects escaping project directory and exposes CLI studio lint --json cleanly', () => {
    fs.writeFileSync(
      path.join(tmpDir, 'prd.md'),
      '- REQ-010: When saving, the server must validate CSRF tokens.\n',
      'utf8'
    );
    fs.writeFileSync(path.join(tmpDir, 'arch.md'), 'Covers REQ-010.\n', 'utf8');

    expect(() => lintSpecFile({ projectDir: tmpDir, file: '../outside.md' })).toThrow(
      /escapes project directory/
    );

    const run = spawnSync(
      process.execPath,
      [
        path.join(REPO, 'tools/cli/bmad-plus-cli.js'),
        'studio',
        'lint',
        'arch.md',
        '--input',
        'prd.md',
        '--directory',
        tmpDir,
        '--json',
      ],
      { encoding: 'utf8', timeout: 15000, windowsHide: true }
    );
    expect(run.status).toBe(0);
    const parsed = JSON.parse(run.stdout);
    expect(parsed.status).toBe('clean');
    expect(parsed.ids.uncovered).toEqual([]);
  });
});
