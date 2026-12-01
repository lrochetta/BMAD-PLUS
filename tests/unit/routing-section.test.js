/**
 * Kept instruction files and the routing table: detection, the warning that explains how to
 * add the table by hand, and the read-only `doctor --routing` call that prints it.
 *
 * Run: npx jest tests/unit/routing-section.test.js --coverage=false
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const clack = require('@clack/prompts');
const { generateUserFiles, renderUserRouting } = require('../../tools/build/generate-adapters');
const { DERIVED } = require('../../tools/cli/lib/packs');
const {
  ROUTING_HEADING,
  hasRoutingSection,
  lacksRouting,
  routingCommand,
  routingWarning,
  writeIDEConfigs,
} = require('../../tools/cli/lib/installed-adapters');
const doctor = require('../../tools/cli/commands/doctor');

const VERSION = require('../../package.json').version;
let tmp;

function generated(packs = ['core']) {
  return generateUserFiles(DERIVED, { packs, tools: ['claude-code'], userName: 'Test' });
}
function claudeFile(packs) {
  return generated(packs).find((entry) => entry.file === 'CLAUDE.md').content;
}
/** The routing section as it sits in a generated file: its heading up to the next heading. */
function sectionOf(text) {
  const start = text.indexOf(ROUTING_HEADING);
  const end = text.indexOf('\n## ', start + ROUTING_HEADING.length);
  return text.slice(start, end).trimEnd();
}

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bmad-routing-'));
  clack.log = { warn: jest.fn(), info: jest.fn(), success: jest.fn(), error: jest.fn() };
});
afterEach(() => {
  jest.restoreAllMocks();
  process.exitCode = undefined;
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe('routing section detection', () => {
  test('generated instruction files carry the section and skill envelopes do not', () => {
    const files = generateUserFiles(DERIVED, {
      packs: ['core'],
      tools: ['claude-code'],
      skills: [{ name: 'agent-strategist', description: 'Strategist' }],
    });
    expect(hasRoutingSection(files.find((entry) => entry.file === 'AGENTS.md').content)).toBe(true);
    expect(hasRoutingSection(files.find((entry) => entry.envelope).content)).toBe(false);
  });

  test('a hand-written file lacks it; CRLF and trailing spaces still count as present', () => {
    const content = claudeFile();
    expect(lacksRouting('# My project rules\n', content)).toBe(true);
    expect(lacksRouting(content.replace(/\n/g, '\r\n'), content)).toBe(false);
    expect(lacksRouting('Intro\n' + ROUTING_HEADING + '  \n', content)).toBe(false);
    expect(lacksRouting('Mentions ' + ROUTING_HEADING + ' inline only', content)).toBe(true);
    // Nothing to add when the generated file has no table either.
    expect(lacksRouting('# My rules', '# Envelope')).toBe(false);
  });
});

describe('routing warning', () => {
  test('names the file, the section and an exact read-only command, in English and French', () => {
    const en = routingWarning('CLAUDE.md', { projectDir: process.cwd() });
    expect(en).toBe(
      'CLAUDE.md was kept as it is because it was edited locally, so the routing table (section "' +
        ROUTING_HEADING +
        '") was not added to it. Without that table the assistant does not open the right agent or skill by itself.\n' +
        'To add it: run npx bmad-plus@' +
        VERSION +
        ' doctor --routing and paste what it prints into CLAUDE.md (generated files place it right after the agent list).'
    );
    const fr = routingWarning('CLAUDE.md', { projectDir: process.cwd(), lang: 'fr' });
    expect(fr).toContain("la table d'aiguillage (section « " + ROUTING_HEADING + ' »)');
    expect(fr).toContain('lancez npx bmad-plus@' + VERSION + ' doctor --routing et collez');
    expect(routingWarning('CLAUDE.md', { projectDir: process.cwd(), lang: 'de' })).toBe(en);
  });

  test('the command names the project folder when it is not the current one', () => {
    expect(routingCommand(tmp, '1.2.3')).toBe(
      'npx bmad-plus@1.2.3 doctor --routing --directory "' + path.resolve(tmp) + '"'
    );
    expect(routingCommand(tmp, '1.2.3', tmp)).toBe('npx bmad-plus@1.2.3 doctor --routing');
  });
});

describe('install keeps edited files and explains the missing table once', () => {
  test('warns for a kept file without the table, not for kept files that have it', () => {
    const files = generated();
    fs.writeFileSync(path.join(tmp, 'CLAUDE.md'), '# My project rules\n');
    const spine = files.find((entry) => entry.file === 'AGENTS.md').content;
    fs.writeFileSync(path.join(tmp, 'AGENTS.md'), spine + '\nMy extra rule\n');
    const outcome = writeIDEConfigs({ projectDir: tmp, files, lang: 'fr' });
    expect(outcome.skipped).toEqual(['AGENTS.md', 'CLAUDE.md']);
    expect(fs.readFileSync(path.join(tmp, 'CLAUDE.md'), 'utf8')).toBe('# My project rules\n');
    const routingWarnings = clack.log.warn.mock.calls
      .map(([message]) => message)
      .filter((message) => message.includes(ROUTING_HEADING));
    expect(routingWarnings).toEqual([routingWarning('CLAUDE.md', { projectDir: tmp, lang: 'fr' })]);
  });
});

describe('bmad-plus doctor --routing', () => {
  function installed(packs) {
    fs.mkdirSync(path.join(tmp, '_bmad'), { recursive: true });
    fs.writeFileSync(
      path.join(tmp, '_bmad', '.bmad-plus-install.json'),
      JSON.stringify({ version: VERSION, installed: '2026-12-01T00:00:00Z', packs })
    );
  }

  test('prints exactly the section the generated files carry for the installed packs', async () => {
    installed(['core', 'seo']);
    const log = jest.spyOn(console, 'log').mockImplementation(() => {});
    await doctor.action({ directory: tmp, routing: true });
    expect(log).toHaveBeenCalledTimes(1);
    const printed = log.mock.calls[0][0];
    expect(printed).toBe(sectionOf(claudeFile(['core', 'seo'])));
    expect(printed).toContain('SEO Chief');
    expect(printed).not.toContain('Shadow');
    expect(fs.readdirSync(tmp)).toEqual(['_bmad']);
  });

  test('skips installed packs this package no longer ships', async () => {
    installed(['osint', 'retired-pack']);
    const log = jest.spyOn(console, 'log').mockImplementation(() => {});
    await doctor.action({ directory: tmp, routing: true });
    expect(log.mock.calls[0][0]).toBe(renderUserRouting(DERIVED, { packs: ['osint'] }).join('\n'));
    expect(log.mock.calls[0][0]).toContain('Shadow');
  });

  test('refuses a folder without an installation', async () => {
    const error = jest.spyOn(console, 'error').mockImplementation(() => {});
    await doctor.action({ directory: tmp, routing: true });
    expect(process.exitCode).toBe(1);
    expect(error.mock.calls[0][0]).toMatch(/No BMAD\+ installation found/);
  });
});
