/**
 * The skills an installation places in .agents/skills/, read from the executing package,
 * and the instruction files a tool selection renders for them (spine, adapters and the
 * Claude Code skill envelopes). Shared by install, update, uninstall and doctor.
 * Author: Laurent Rochetta
 */
const fs = require('node:fs');
const path = require('node:path');
const yaml = require('js-yaml');
const { PACKS } = require('./packs');
const { listPackFiles } = require('./pack-copy');
const { generateUserFiles } = require('../../build/generate-adapters');

const PACKAGE_ROOT = path.resolve(__dirname, '../../..');
/** Limits shared by the clients that read .agents/skills/ (VS Code is the strictest). */
const NAME_MAX = 64;
const DESCRIPTION_MAX = 1024;

/** The YAML frontmatter of a SKILL.md as a mapping, or null when it has none. */
function readFrontmatter(text) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(String(text));
  if (!match) return null;
  const data = yaml.load(match[1], { schema: yaml.JSON_SCHEMA });
  return data && typeof data === 'object' && !Array.isArray(data) ? data : null;
}

function selectedPackIds(packs) {
  const requested = packs === undefined ? Object.keys(PACKS) : packs;
  return Object.keys(PACKS).filter(
    (id) => !PACKS[id].disabled && (PACKS[id].required || requested.includes(id))
  );
}

/**
 * Every top-level folder the selected packs create under .agents/skills/, in install
 * order, with the frontmatter of its SKILL.md (null fields when the folder has none).
 * A pack that cannot be enumerated (an external module missing or at another version)
 * is skipped: install refuses such a pack before writing anything.
 */
function installedSkills({ packs, packageRoot = PACKAGE_ROOT } = {}) {
  const bmadSrc = path.join(packageRoot, 'src', 'bmad-plus');
  const skillsDir = path.join(packageRoot, '.agents', 'skills');
  const folders = new Map();
  for (const id of selectedPackIds(packs)) {
    let files;
    try {
      ({ files } = listPackFiles({
        bmadSrc,
        projectRoot: packageRoot,
        targetAgentsDir: skillsDir,
        targetDataDir: path.join(packageRoot, '.agents', 'data'),
        pack: PACKS[id],
      }));
    } catch {
      continue;
    }
    for (const { source, target } of files) {
      const parts = path.relative(skillsDir, target).split(path.sep);
      if (parts.length < 2 || parts[0] === '..') continue;
      const folder = parts[0];
      if (!folders.has(folder))
        folders.set(folder, {
          name: folder,
          pack: id,
          declaredName: null,
          description: null,
          source: null,
        });
      if (parts.length !== 2 || parts[1] !== 'SKILL.md') continue;
      const meta = readFrontmatter(fs.readFileSync(source, 'utf8')) || {};
      Object.assign(folders.get(folder), {
        declaredName: typeof meta.name === 'string' ? meta.name : null,
        description:
          typeof meta.description === 'string'
            ? meta.description.replace(/\s+/g, ' ').trim()
            : null,
        source,
      });
    }
  }
  return [...folders.values()];
}

/** Spec problems of one installed skill folder; an empty list means it is discoverable. */
function skillProblems(skill) {
  const problems = [];
  if (!skill.source) return ['has no SKILL.md'];
  if (skill.declaredName !== skill.name)
    problems.push(
      'frontmatter name ' + JSON.stringify(skill.declaredName) + ' differs from its folder'
    );
  if (skill.name.length > NAME_MAX)
    problems.push('name is longer than ' + NAME_MAX + ' characters');
  if (!skill.description) problems.push('has no description');
  else if (skill.description.length > DESCRIPTION_MAX)
    problems.push('description is longer than ' + DESCRIPTION_MAX + ' characters');
  return problems;
}

/**
 * The instruction files of an installation: generateUserFiles plus, when Claude Code is
 * selected, one envelope per installed skill that meets the spec.
 */
function installedToolFiles(derived, options = {}, { packageRoot = PACKAGE_ROOT } = {}) {
  const tools = options.tools;
  const claude = tools === undefined || (Array.isArray(tools) && tools.includes('claude-code'));
  const skills = claude
    ? installedSkills({ packs: options.packs, packageRoot })
        .filter((skill) => skillProblems(skill).length === 0)
        .map(({ name, description }) => ({ name, description }))
    : [];
  return generateUserFiles(derived, { ...options, skills });
}

module.exports = {
  NAME_MAX,
  DESCRIPTION_MAX,
  readFrontmatter,
  installedSkills,
  skillProblems,
  installedToolFiles,
};
