const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  checkForUpdate,
  validateNotes,
  CHANGELOG_URL,
} = require('../../tools/cli/lib/update-check');
const { releaseNotesLines } = require('../../tools/cli/commands/update-check');

jest.mock('../../tools/cli/lib/npm-runner', () => ({ runNpm: jest.fn() }), { virtual: true });

const text = (value) => ({ en: value, fr: `${value} fr`, es: `${value} es`, de: `${value} de` });
const note = (version, counts = { added: 1, changed: 0, fixed: 1, security: 0 }) => ({
  version,
  title: text(`Title ${version}`),
  summary: text(`Summary ${version}`),
  counts,
});

describe('release notes in update-check', () => {
  let project;
  const check = (release, installed = '0.24.0') => {
    fs.writeFileSync(
      path.join(project, '_bmad/.bmad-plus-install.json'),
      JSON.stringify({ version: installed, installed: '2026-11-01T00:00:00Z', packs: ['core'] })
    );
    return checkForUpdate({
      projectDir: project,
      runningVersion: installed,
      now: () => Date.parse('2026-11-29T12:00:00Z'),
      queryRelease: jest.fn().mockResolvedValue(release),
      nodeVersion: 'v20.20.0',
      refresh: true,
    });
  };

  beforeEach(() => {
    project = fs.mkdtempSync(path.join(os.tmpdir(), 'bmad-update-notes-'));
    fs.mkdirSync(path.join(project, '_bmad'));
  });
  afterEach(() => fs.rmSync(project, { recursive: true, force: true }));

  test('lists every skipped version newest first, with a guide link per language', async () => {
    const result = await check({
      version: '0.25.1',
      engines: { node: '>=20' },
      bmadPlus: { releaseNotes: [note('0.24.0'), note('0.25.0'), note('0.25.1'), note('0.23.1')] },
    });
    expect(result.status).toBe('update-available');
    expect(result.releaseNotes.map((item) => item.version)).toEqual(['0.25.1', '0.25.0']);
    expect(result.releaseNotes[0].url).toEqual({
      en: 'https://bmad-plus.rochetta.fr/docs/#release-0-25-1',
      fr: 'https://bmad-plus.rochetta.fr/fr/docs/#release-0-25-1',
      es: 'https://bmad-plus.rochetta.fr/es/docs/#release-0-25-1',
      de: 'https://bmad-plus.rochetta.fr/de/docs/#release-0-25-1',
    });
    expect(result.releaseNotesUrl).toBe(CHANGELOG_URL);
  });

  test('a release without a digest gives an empty list and the changelog link', async () => {
    const result = await check({ version: '0.25.1', engines: {} });
    expect(result.releaseNotes).toEqual([]);
    expect(result.releaseNotesUrl).toBe(CHANGELOG_URL);
    expect(releaseNotesLines(result)).toEqual([`Release notes: ${CHANGELOG_URL}`]);
  });

  test('no notes when the installation is current', async () => {
    const result = await check(
      { version: '0.25.1', engines: {}, bmadPlus: { releaseNotes: [note('0.25.1')] } },
      '0.25.1'
    );
    expect(result.status).toBe('current');
    expect(result.releaseNotes).toBeNull();
    expect(result.releaseNotesUrl).toBeNull();
    expect(releaseNotesLines(result)).toEqual([]);
  });

  test('a malformed digest never changes the status or eligibility', async () => {
    const result = await check({ version: '0.25.1', engines: {}, bmadPlus: 'garbage' });
    expect(result).toMatchObject({
      status: 'update-available',
      releaseEligible: true,
      releaseNotes: [],
    });
  });

  test('entries with unsafe or incomplete text are dropped', () => {
    const bidi = note('0.25.1');
    bidi.title.fr = 'Titre \u202e inversé';
    const control = note('0.25.0');
    control.summary.en = 'line\u001b[31m red';
    const missing = note('0.24.0');
    delete missing.title.de;
    const long = note('0.23.1');
    long.summary.es = 'x'.repeat(1201);
    const badCount = note('0.23.0', { added: -1, changed: 0, fixed: 0, security: 0 });
    const inexact = note('^0.22.0');
    expect(
      validateNotes({
        releaseNotes: [bidi, control, missing, long, badCount, inexact, note('0.22.0')],
      })
    ).toEqual([note('0.22.0')]);
  });

  test('the list is bounded and duplicates are dropped', () => {
    const many = Array.from({ length: 20 }, (_, index) => note(`0.${index + 1}.0`));
    expect(validateNotes({ releaseNotes: many })).toHaveLength(12);
    expect(validateNotes({ releaseNotes: [note('0.25.1'), note('0.25.1')] })).toHaveLength(1);
  });

  test('plain output names each version with its counts, security first', async () => {
    const result = await check({
      version: '0.25.1',
      engines: {},
      bmadPlus: {
        releaseNotes: [
          note('0.25.1', { added: 2, changed: 1, fixed: 0, security: 1 }),
          note('0.25.0', { added: 0, changed: 0, fixed: 0, security: 0 }),
        ],
      },
    });
    expect(releaseNotesLines(result)).toEqual([
      'What changed since 0.24.0:',
      '  0.25.1: Title 0.25.1 (1 security, 2 new, 1 changed)',
      '    https://bmad-plus.rochetta.fr/docs/#release-0-25-1',
      '  0.25.0: Title 0.25.0',
      '    https://bmad-plus.rochetta.fr/docs/#release-0-25-0',
    ]);
  });

  test('npm is asked for the digest in the same single request', async () => {
    const { runNpm } = require('../../tools/cli/lib/npm-runner');
    const { queryNpmRelease } = require('../../tools/cli/lib/update-check');
    runNpm.mockResolvedValue(JSON.stringify({ version: '0.25.1', engines: { node: '>=20.0.0' } }));
    await queryNpmRelease({
      projectDir: project,
      channel: 'latest',
      registry: 'https://registry.npmjs.org/',
    });
    expect(runNpm).toHaveBeenCalledTimes(1);
    expect(runNpm.mock.calls[0][0].slice(0, 5)).toEqual([
      'view',
      'bmad-plus@latest',
      'version',
      'engines',
      'bmadPlus',
    ]);
  });
});
