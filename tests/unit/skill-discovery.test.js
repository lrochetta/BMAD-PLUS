/**
 * BMAD+ works without being invoked: every installed skill is discoverable (spec
 * frontmatter, Claude Code envelopes), the spine routes requests to it, and Claude Code
 * receives a session brief through a hook merged into .claude/settings.json.
 *
 * Run: npx jest tests/unit/skill-discovery.test.js --coverage=false
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const yaml = require('js-yaml');

const { DERIVED, PACKS } = require('../../tools/cli/lib/packs');
const adapters = require('../../tools/build/generate-adapters');
const {
  installedSkills,
  skillProblems,
  installedToolFiles,
  readFrontmatter,
  NAME_MAX,
  DESCRIPTION_MAX,
} = require('../../tools/cli/lib/skill-catalog');
const hook = require('../../tools/cli/lib/session-hook');
const { collectInstallationHealth } = require('../../tools/cli/lib/installation-health');
const install = require('../../tools/cli/commands/install');
const uninstall = require('../../tools/cli/commands/uninstall');

const ROOT = path.join(__dirname, '..', '..');
const BRIEF = path.join(ROOT, 'src', 'bmad-plus', 'data', 'session-brief.cjs');
const SPINE_BUDGET = 24 * 1024;
const ALL_PACKS = Object.keys(PACKS).filter((id) => !PACKS[id].disabled);

describe('every skill the installer copies is discoverable', () => {
  const skills = installedSkills({ packs: ALL_PACKS });

  test('the installer copies skills from every pack', () => {
    const packs = new Set(skills.map((skill) => skill.pack));
    for (const id of ALL_PACKS) expect(packs).toContain(id);
  });

  test.each(skills.map((skill) => [skill.name, skill]))(
    '%s: name equals its folder, description present and within limits',
    (_name, skill) => {
      expect(skillProblems(skill)).toEqual([]);
      expect(skill.declaredName).toBe(skill.name);
      expect(skill.name.length).toBeLessThanOrEqual(NAME_MAX);
      expect(skill.description.length).toBeGreaterThan(40);
      expect(skill.description.length).toBeLessThanOrEqual(DESCRIPTION_MAX);
      expect(skill.description).toMatch(/\bUse (?:when|for|at|after|this)\b/);
    }
  );

  test('no two packs install the same skill folder', () => {
    const names = skills.map((skill) => skill.name);
    expect(new Set(names).size).toBe(names.length);
  });

  test('the packs that had no entry point now ship one', () => {
    for (const id of ['memory', 'backup', 'animated', 'shield'])
      expect(skills.find((skill) => skill.name === 'pack-' + id)?.source).toBeTruthy();
    for (const id of ['memory', 'backup', 'animated'])
      expect(DERIVED.packs[id].requiredResources).toContain(
        '.agents/skills/pack-' + id + '/SKILL.md'
      );
  });

  test('skillProblems names each violation', () => {
    expect(skillProblems({ name: 'x', source: null })).toEqual(['has no SKILL.md']);
    const problems = skillProblems({
      name: 'agent-x',
      declaredName: 'bmad-plus-agent-x',
      description: 'd'.repeat(DESCRIPTION_MAX + 1),
      source: 'SKILL.md',
    });
    expect(problems.join(' ')).toMatch(/differs from its folder/);
    expect(problems.join(' ')).toMatch(/longer than 1024/);
  });

  test('no shipped file still names a skill by its former name', () => {
    const former =
      /bmad-plus-agent-(?:strategist|architect-dev|quality|orchestrator|shadow|maker)\b|name: (?:design-engine|seo-engine)$/m;
    const files = [
      'src/bmad-plus/module-help.csv',
      'src/bmad-plus/agents/agent-orchestrator/SKILL.md',
      ...['strategist', 'architect-dev', 'quality', 'orchestrator', 'shadow', 'maker'].map(
        (id) => 'src/bmad-plus/agents/agent-' + id + '/bmad-skill-manifest.yaml'
      ),
    ];
    for (const file of files)
      expect(fs.readFileSync(path.join(ROOT, file), 'utf8')).not.toMatch(former);
  });
});

describe('Claude Code skill envelopes', () => {
  const skill = {
    name: 'agent-quality',
    description: 'Sentinel: tests "and" reviews.\n Use when asked.',
  };

  test('an envelope keeps the name and description and relays to .agents/skills', () => {
    const text = adapters.renderSkillEnvelope(skill);
    const meta = readFrontmatter(text);
    expect(meta).toEqual({
      name: 'agent-quality',
      description: 'Sentinel: tests "and" reviews. Use when asked.',
    });
    expect(text).toContain(adapters.USER_CONFIG_MARKER);
    expect(text).toContain(adapters.GENERATED_MARKER);
    expect(text).toContain('Read `.agents/skills/agent-quality/SKILL.md`');
    expect(text).toContain('from `.agents/skills/agent-quality/`, not from this folder');
  });

  test('invalid names and empty descriptions are refused', () => {
    expect(() => adapters.envelopeFile('../x')).toThrow(/Invalid skill name/);
    expect(() => adapters.renderSkillEnvelope({ name: 'ok', description: ' ' })).toThrow(
      /no description/
    );
    expect(adapters.envelopeSkill('.claude/skills/pack-seo/SKILL.md')).toBe('pack-seo');
    expect(adapters.envelopeSkill('.claude/skills/../SKILL.md')).toBeNull();
    expect(adapters.envelopeSkill('CLAUDE.md')).toBeNull();
  });

  test('only a Claude Code selection renders envelopes', () => {
    const withClaude = adapters.generateUserFiles(DERIVED, {
      packs: ['core'],
      tools: ['claude-code'],
      skills: [skill],
    });
    expect(withClaude.filter((entry) => entry.envelope).map((entry) => entry.file)).toEqual([
      '.claude/skills/agent-quality/SKILL.md',
    ]);
    const cursorOnly = adapters.generateUserFiles(DERIVED, {
      packs: ['core'],
      tools: ['cursor'],
      skills: [skill],
    });
    expect(cursorOnly.some((entry) => entry.envelope)).toBe(false);
    expect(() => adapters.generateUserFiles(DERIVED, { skills: 'x' })).toThrow(
      /skills must be an array/
    );
  });

  test('installedToolFiles covers every installed skill, design skills included', () => {
    const files = installedToolFiles(DERIVED, { packs: ALL_PACKS, tools: ['claude-code'] });
    const envelopes = files
      .filter((entry) => entry.envelope)
      .map((entry) => adapters.envelopeSkill(entry.file));
    expect(envelopes.sort()).toEqual(
      installedSkills({ packs: ALL_PACKS })
        .map((s) => s.name)
        .sort()
    );
    for (const name of [
      'design',
      'design-memory',
      'design-moodboard',
      'design-review',
      'redesign',
      'pack-memory',
      'agent-strategist',
    ])
      expect(envelopes).toContain(name);
    expect(
      installedToolFiles(DERIVED, { packs: ['core'], tools: ['aider'] }).some((e) => e.envelope)
    ).toBe(false);
  });
});

describe('routing without invocation', () => {
  test('every persona of the selected packs has a row that opens an installed skill', () => {
    const spine = adapters.renderUserConfig(DERIVED, { packs: ALL_PACKS });
    expect(spine).toContain('## Routing — no invocation needed');
    const installed = new Set(installedSkills({ packs: ALL_PACKS }).map((skill) => skill.name));
    for (const id of DERIVED.packOrder) {
      for (const route of DERIVED.packs[id].routes) {
        expect(installed).toContain(route.skill);
        const persona = DERIVED.packs[id].personas.find((entry) => entry.id === route.persona);
        expect(spine).toMatch(
          new RegExp(
            '\\| ' + persona.name + ' \\| `\\.agents/skills/' + route.skill + '/SKILL\\.md` \\|'
          )
        );
      }
    }
  });

  test('cues come from curated routing_cues, interleaved across roles, without challenge phrases', () => {
    const atlas = DERIVED.packs.core.routes.find((route) => route.persona === 'agent-strategist');
    expect(atlas.cues).toEqual(expect.arrayContaining(['market research', 'product brief']));
    expect(atlas.cues.length).toBeLessThanOrEqual(8);
    for (const id of DERIVED.packOrder)
      for (const route of DERIVED.packs[id].routes) {
        expect(route.cues.length).toBeGreaterThan(0);
        for (const cue of route.cues) expect(cue).not.toMatch(/challenge|stress-test|^\//i);
      }
  });

  test('Core rows leave the generic words that specialized packs own', () => {
    const generic = ['design', 'ux', 'ui', 'interface', 'code', 'review', 'test', 'document'];
    for (const route of DERIVED.packs.core.routes)
      for (const cue of route.cues) expect(generic).not.toContain(cue.toLowerCase());
    const atelier = DERIVED.packs.design.routes[0].cues.join(' | ');
    expect(atelier).toMatch(/landing page/);
    expect(atelier).toMatch(/accessibility/);
  });

  test('specialized rows come before the Core rows', () => {
    const spine = adapters.renderUserConfig(DERIVED, { packs: ALL_PACKS });
    const firstCore = spine.indexOf('| Atlas |');
    for (const name of ['Atelier', 'Ghostwriter', 'SEO Chief', 'Shield', 'Zecher'])
      expect(spine.indexOf('| ' + name + ' |')).toBeLessThan(firstCore);
    expect(spine).toContain('take precedence over the general Core rows');
  });

  test('a Core-only spine lists only Core personas', () => {
    const spine = adapters.renderUserConfig(DERIVED, { packs: ['core'] });
    expect(spine).toContain('| Atlas |');
    expect(spine).not.toContain('| Zecher |');
  });

  test('the installed spine with every pack stays under the Codex-safe budget', () => {
    const files = adapters.generateUserFiles(DERIVED, {
      userName: 'A'.repeat(40),
      language: 'Français',
    });
    const spine = files.find((entry) => entry.spine);
    expect(Buffer.byteLength(spine.content, 'utf8')).toBeLessThan(SPINE_BUDGET);
    for (const { content } of files)
      expect(Buffer.byteLength(content, 'utf8')).toBeLessThan(SPINE_BUDGET + 2048);
  });
});

describe('session hook settings merge', () => {
  const userHook = {
    matcher: 'startup',
    hooks: [{ type: 'command', command: 'echo mine' }],
  };

  test('adds one entry, keeps every existing key and hook, and is idempotent', () => {
    const settings = {
      permissions: { allow: ['Bash(ls)'] },
      hooks: { SessionStart: [userHook], Stop: [] },
    };
    const first = hook.withSessionHook(settings);
    expect(first.changed).toBe(true);
    expect(settings.hooks.SessionStart).toHaveLength(1);
    expect(first.settings.permissions).toEqual(settings.permissions);
    expect(first.settings.hooks.Stop).toEqual([]);
    expect(first.settings.hooks.SessionStart[0]).toEqual(userHook);
    expect(first.settings.hooks.SessionStart[1]).toEqual({
      matcher: 'startup|resume|clear|compact',
      hooks: [{ type: 'command', command: hook.SESSION_HOOK_COMMAND }],
    });
    expect(hook.withSessionHook(first.settings).changed).toBe(false);
    const removed = hook.withoutSessionHook(first.settings);
    expect(removed.settings).toEqual(settings);
    expect(hook.withoutSessionHook(settings).changed).toBe(false);
  });

  test('removal empties only what the BMAD+ entry filled', () => {
    const shared = {
      hooks: {
        SessionStart: [
          { hooks: [userHook.hooks[0], { type: 'command', command: hook.SESSION_HOOK_COMMAND }] },
        ],
      },
    };
    expect(hook.withoutSessionHook(shared).settings).toEqual({
      hooks: { SessionStart: [{ hooks: [userHook.hooks[0]] }] },
    });
    expect(hook.withoutSessionHook(hook.withSessionHook({}).settings).settings).toEqual({});
  });

  describe('on disk', () => {
    let dir;
    beforeEach(() => {
      dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bmad-hook-'));
    });
    afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));
    const file = () => path.join(dir, '.claude', 'settings.json');

    test('creates, detects and deletes a settings file it created', () => {
      expect(hook.installSessionHook(dir)).toBe('created');
      expect(hook.installSessionHook(dir)).toBe('present');
      expect(hook.uninstallSessionHook(dir, { createdSettings: true })).toBe('deleted');
      expect(fs.existsSync(file())).toBe(false);
      expect(hook.uninstallSessionHook(dir)).toBe('absent');
    });

    test('leaves invalid or non-object settings untouched', () => {
      fs.mkdirSync(path.dirname(file()));
      for (const text of ['{ not json', '[]', '{"hooks": []}', '{"hooks": {"SessionStart": {}}}']) {
        fs.writeFileSync(file(), text);
        expect(hook.installSessionHook(dir)).toBe('invalid');
        expect(hook.uninstallSessionHook(dir)).toBe('invalid');
        expect(fs.readFileSync(file(), 'utf8')).toBe(text);
      }
    });
  });
});

describe('session-brief.cjs', () => {
  let dir;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bmad-brief-'));
    fs.mkdirSync(path.join(dir, '.agents', 'data'), { recursive: true });
    fs.copyFileSync(BRIEF, path.join(dir, '.agents', 'data', 'session-brief.cjs'));
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));
  const put = (relative, text) => {
    fs.mkdirSync(path.dirname(path.join(dir, relative)), { recursive: true });
    fs.writeFileSync(path.join(dir, relative), text);
  };
  const run = () =>
    spawnSync(process.execPath, [path.join(dir, '.agents', 'data', 'session-brief.cjs')], {
      cwd: os.tmpdir(),
      encoding: 'utf8',
      timeout: 20000,
    });

  test('prints nothing and exits 0 outside an installation', () => {
    const result = run();
    expect(result.status).toBe(0);
    expect(result.stdout).toBe('');
  });

  test('prints the SessionStart JSON with packs, memory, handoff and reminder, masked and bounded', () => {
    put(
      '_bmad/.bmad-plus-install.json',
      JSON.stringify({ version: '1.2.3', packs: ['core', 'memory'] })
    );
    put(
      '.agents/memory/context.md',
      '# Context\n\nWorking on billing.\nAPI_KEY=abc123secretvalue\ntoken: ghp_' +
        'a'.repeat(30) +
        '\n' +
        'filler line\n'.repeat(400)
    );
    put('.agents/memory/sessions/2026-11-01-old.md', 'old handoff');
    put(
      '.agents/memory/sessions/2026-11-02-new.md',
      '# Handoff\n\nNext: ship the invoice export.\n'
    );
    const later = new Date(Date.now() + 1000);
    fs.utimesSync(path.join(dir, '.agents/memory/sessions/2026-11-02-new.md'), later, later);
    const result = run();
    expect(result.status).toBe(0);
    const output = JSON.parse(result.stdout);
    expect(output.hookSpecificOutput.hookEventName).toBe('SessionStart');
    const brief = output.hookSpecificOutput.additionalContext;
    expect(brief.length).toBeLessThanOrEqual(2000);
    expect(brief).toContain('BMAD+ v1.2.3');
    expect(brief).toContain('packs: core, memory');
    expect(brief).toContain('open the matching SKILL.md in .agents/skills/ first');
    expect(brief).toContain('specialized packs before Core');
    expect(brief).toContain('Working on billing.');
    expect(brief).toContain('ship the invoice export');
    expect(brief).not.toContain('old handoff');
    expect(brief).toContain('Before ending significant work');
    expect(brief).not.toMatch(/abc123secretvalue|ghp_a/);
  });

  test('without the memory pack, the brief carries no memory', () => {
    put('_bmad/.bmad-plus-install.json', JSON.stringify({ version: '1.2.3', packs: ['core'] }));
    put('.agents/memory/context.md', 'private notes');
    const brief = JSON.parse(run().stdout).hookSpecificOutput.additionalContext;
    expect(brief).not.toContain('private notes');
  });

  test('names the design memory at the project root without quoting it, within the cap', () => {
    put(
      '_bmad/.bmad-plus-install.json',
      JSON.stringify({ version: '1.2.3', packs: ['core', 'memory', 'design'] })
    );
    put('DESIGN.md', '---\nname: secret-palette\n---\n' + 'token line\n'.repeat(500));
    put('PRODUCT.md', '# Product\n\nWho it serves.\n');
    put('.agents/memory/context.md', 'context line\n'.repeat(800));
    put('.agents/memory/sessions/2026-11-02-new.md', 'handoff line\n'.repeat(400));
    const brief = JSON.parse(run().stdout).hookSpecificOutput.additionalContext;
    expect(brief.length).toBeLessThanOrEqual(2000);
    expect(brief).toContain(
      'This project has a design memory (DESIGN.md and PRODUCT.md at its root): read it before any interface work'
    );
    expect(brief).not.toMatch(/secret-palette|token line|Who it serves/);
    expect(brief).toContain('Before ending significant work');
  });

  test('without DESIGN.md or PRODUCT.md, or when one is a directory, no design line', () => {
    put('_bmad/.bmad-plus-install.json', JSON.stringify({ version: '1.2.3', packs: ['core'] }));
    expect(JSON.parse(run().stdout).hookSpecificOutput.additionalContext).not.toContain(
      'design memory'
    );
    fs.mkdirSync(path.join(dir, 'DESIGN.md'));
    put('PRODUCT.md', 'product');
    expect(JSON.parse(run().stdout).hookSpecificOutput.additionalContext).toContain(
      'This project has a design memory (PRODUCT.md at its root)'
    );
  });

  test('a corrupt manifest fails silent', () => {
    put('_bmad/.bmad-plus-install.json', '{');
    const result = run();
    expect([result.status, result.stdout]).toEqual([0, '']);
  });
});

describe('install smoke: envelopes, settings merge, idempotency and uninstall', () => {
  let dir;
  let brain;
  let tty;
  const env = process.env.BMAD_PLUS_BRAIN;
  const read = (relative) => fs.readFileSync(path.join(dir, relative), 'utf8');
  const exists = (relative) => fs.existsSync(path.join(dir, relative));
  const userSettings = {
    permissions: { allow: ['Bash(ls)'] },
    hooks: {
      SessionStart: [{ matcher: 'startup', hooks: [{ type: 'command', command: 'echo mine' }] }],
    },
  };
  const userSkill =
    '---\nname: agent-quality\ndescription: My own reviewer. Use when I ask.\n---\nMine.\n';

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bmad-smoke-'));
    brain = fs.mkdtempSync(path.join(os.tmpdir(), 'bmad-brain-'));
    process.env.BMAD_PLUS_BRAIN = brain;
    tty = Object.getOwnPropertyDescriptor(process.stdin, 'isTTY');
    Object.defineProperty(process.stdin, 'isTTY', { configurable: true, value: true });
  });
  afterEach(() => {
    if (env === undefined) delete process.env.BMAD_PLUS_BRAIN;
    else process.env.BMAD_PLUS_BRAIN = env;
    if (tty) Object.defineProperty(process.stdin, 'isTTY', tty);
    else delete process.stdin.isTTY;
    fs.rmSync(dir, { recursive: true, force: true });
    fs.rmSync(brain, { recursive: true, force: true });
  });

  test('install, re-install, doctor and uninstall keep user content and remove only BMAD+ entries', async () => {
    fs.mkdirSync(path.join(dir, '.claude', 'skills', 'agent-quality'), { recursive: true });
    fs.writeFileSync(
      path.join(dir, '.claude', 'settings.json'),
      JSON.stringify(userSettings, null, 2)
    );
    fs.writeFileSync(path.join(dir, '.claude', 'skills', 'agent-quality', 'SKILL.md'), userSkill);
    const options = { directory: dir, yes: true, packs: 'memory,design', tools: 'claude-code' };
    await install.action(options);

    const skills = installedSkills({ packs: ['core', 'memory', 'design'] }).map((s) => s.name);
    for (const name of skills.filter((name) => name !== 'agent-quality')) {
      const text = read('.claude/skills/' + name + '/SKILL.md');
      expect(readFrontmatter(text).name).toBe(name);
      expect(text).toContain('.agents/skills/' + name + '/SKILL.md');
      expect(exists('.agents/skills/' + name + '/SKILL.md')).toBe(true);
    }
    expect(read('.claude/skills/agent-quality/SKILL.md')).toBe(userSkill);
    expect(exists('.agents/data/session-brief.cjs')).toBe(true);

    const settings = JSON.parse(read('.claude/settings.json'));
    expect(settings.permissions).toEqual(userSettings.permissions);
    expect(settings.hooks.SessionStart[0]).toEqual(userSettings.hooks.SessionStart[0]);
    expect(hook.hasSessionHook(settings)).toBe(true);
    const manifest = JSON.parse(read('_bmad/.bmad-plus-install.json'));
    expect(manifest.sessionHook).toEqual({ enabled: true, createdSettings: false });
    expect(Object.keys(manifest.adapterHashes)).toContain('.claude/skills/pack-memory/SKILL.md');
    expect(Object.keys(manifest.adapterHashes)).not.toContain(
      '.claude/skills/agent-quality/SKILL.md'
    );

    const snapshot = () =>
      Object.fromEntries(
        fs
          .readdirSync(path.join(dir, '.claude', 'skills'))
          .map((name) => [name, read('.claude/skills/' + name + '/SKILL.md')])
          .concat([['settings', read('.claude/settings.json')]])
      );
    const before = snapshot();
    await install.action(options);
    expect(snapshot()).toEqual(before);
    expect(JSON.parse(read('.claude/settings.json')).hooks.SessionStart).toHaveLength(2);

    const report = collectInstallationHealth({ projectDir: dir });
    const envelopeChecks = report.checks.filter((entry) => entry.code.startsWith('envelope.'));
    expect(envelopeChecks.filter((entry) => entry.code === 'envelope.current')).toHaveLength(
      skills.length - 1
    );
    expect(envelopeChecks.find((entry) => entry.code === 'envelope.unowned').path).toBe(
      '.claude/skills/agent-quality/SKILL.md'
    );
    expect(report.checks.some((entry) => entry.code === 'hook.present')).toBe(true);
    expect(report.checks.some((entry) => entry.code === 'adapters.invalid')).toBe(false);

    fs.writeFileSync(path.join(dir, '.claude', 'skills', 'pack-memory', 'SKILL.md'), 'edited');
    fs.rmSync(path.join(dir, '.claude', 'skills', 'redesign'), { recursive: true });
    const after = collectInstallationHealth({ projectDir: dir }).checks;
    expect(after.find((e) => e.path === '.claude/skills/pack-memory/SKILL.md').code).toBe(
      'envelope.unowned'
    );
    expect(after.find((e) => e.path === '.claude/skills/redesign/SKILL.md').code).toBe(
      'envelope.missing'
    );
    await install.action(options);
    expect(exists('.claude/skills/redesign/SKILL.md')).toBe(true);
    expect(read('.claude/skills/pack-memory/SKILL.md')).toBe('edited');

    await uninstall.action({ directory: dir, yes: true });
    expect(fs.readdirSync(path.join(dir, '.claude', 'skills')).sort()).toEqual([
      'agent-quality',
      'pack-memory',
    ]);
    expect(read('.claude/skills/agent-quality/SKILL.md')).toBe(userSkill);
    expect(JSON.parse(read('.claude/settings.json'))).toEqual(userSettings);
    expect(exists('_bmad/.bmad-plus-install.json')).toBe(false);
  });

  test('--no-hooks writes no settings, and uninstall leaves no .claude folder behind', async () => {
    await install.action({
      directory: dir,
      yes: true,
      packs: 'none',
      tools: 'claude-code',
      hooks: false,
    });
    expect(exists('.claude/settings.json')).toBe(false);
    expect(exists('.claude/skills/agent-strategist/SKILL.md')).toBe(true);
    expect(JSON.parse(read('_bmad/.bmad-plus-install.json')).sessionHook.enabled).toBe(false);
    const report = collectInstallationHealth({ projectDir: dir });
    expect(report.checks.some((entry) => entry.code.startsWith('hook.'))).toBe(false);

    await install.action({ directory: dir, yes: true, packs: 'none', tools: 'claude-code' });
    expect(exists('.claude/settings.json')).toBe(false);

    await uninstall.action({ directory: dir, yes: true });
    expect(exists('.claude')).toBe(false);
  });

  test('update refreshes missing envelopes and applies --no-hooks', async () => {
    jest
      .spyOn(require('../../tools/cli/lib/update-check'), 'checkForUpdate')
      .mockResolvedValue({ latestVersion: null });
    const update = require('../../tools/cli/commands/update');
    await install.action({ directory: dir, yes: true, packs: 'none', tools: 'claude-code' });
    const manifestPath = path.join(dir, '_bmad', '.bmad-plus-install.json');
    const older = () => {
      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      fs.writeFileSync(manifestPath, JSON.stringify({ ...manifest, version: '0.0.1' }, null, 2));
    };
    older();
    fs.rmSync(path.join(dir, '.claude', 'skills', 'agent-maker'), { recursive: true, force: true });
    fs.rmSync(path.join(dir, '.claude', 'skills', 'bmad-plus-uat'), { recursive: true });
    await update.action({ directory: dir, yes: true });
    expect(exists('.claude/skills/bmad-plus-uat/SKILL.md')).toBe(true);
    expect(hook.hasSessionHook(JSON.parse(read('.claude/settings.json')))).toBe(true);

    older();
    await update.action({ directory: dir, yes: true, hooks: false });
    expect(JSON.parse(read('_bmad/.bmad-plus-install.json')).sessionHook.enabled).toBe(false);
    expect(exists('.claude/settings.json')).toBe(false);
    jest.restoreAllMocks();
  });

  test('a fresh install creates the settings file, and uninstall deletes what it created', async () => {
    await install.action({ directory: dir, yes: true, packs: 'none', tools: 'claude-code' });
    expect(JSON.parse(read('.claude/settings.json'))).toEqual(hook.withSessionHook({}).settings);
    expect(JSON.parse(read('_bmad/.bmad-plus-install.json')).sessionHook.createdSettings).toBe(
      true
    );
    await uninstall.action({ directory: dir, yes: true });
    expect(exists('.claude')).toBe(false);
  });
});

test('yaml frontmatter of every shipped pack entry parses', () => {
  for (const id of ['memory', 'backup', 'animated', 'shield', 'seo', 'design', 'dev-studio']) {
    const text = fs.readFileSync(
      path.join(ROOT, 'src/bmad-plus/packs/pack-' + id + '/SKILL.md'),
      'utf8'
    );
    const front = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)[1];
    expect(yaml.load(front).name).toBe('pack-' + id);
  }
});
