/** Report release status without applying updates. */
const path = require('node:path');
const { checkForUpdate } = require('../lib/update-check');
const { notInstalledMessage, hasInstallManifest } = require('../lib/install-manifest');

const KIND_LABELS = [
  ['security', 'security'],
  ['added', 'new'],
  ['changed', 'changed'],
  ['fixed', 'fixed'],
];

/** What an available update brings, newest version first, in English (JSON carries all four languages). */
function releaseNotesLines(result) {
  if (!result.updateAvailable || !Array.isArray(result.releaseNotes)) return [];
  if (!result.releaseNotes.length) return [`Release notes: ${result.releaseNotesUrl}`];
  const lines = [`What changed since ${result.installedVersion}:`];
  for (const note of result.releaseNotes) {
    const counts = KIND_LABELS.filter(([kind]) => note.counts[kind] > 0)
      .map(([kind, label]) => `${note.counts[kind]} ${label}`)
      .join(', ');
    lines.push(`  ${note.version}: ${note.title.en}${counts ? ` (${counts})` : ''}`);
    lines.push(`    ${note.url.en}`);
  }
  return lines;
}

module.exports = {
  releaseNotesLines,
  command: 'update-check',
  description: 'Check the published BMAD+ release without applying it',
  options: [
    ['-d, --directory <path>', 'Project directory (default: current directory)'],
    ['--refresh', 'Bypass the release cache and retry backoff'],
    ['--offline', 'Report local state without network access'],
    ['--json', 'Print machine-readable JSON'],
  ],
  action: async (options = {}) => {
    const projectDir = path.resolve(options.directory || process.cwd());
    const result = await checkForUpdate({
      projectDir,
      runningVersion: require('../../../package.json').version,
      refresh: Boolean(options.refresh),
      offline: Boolean(options.offline),
      checkReadiness: ({ projectDir }) => {
        const { evaluateUpdateReadiness } = require('../lib/update-transaction');
        return evaluateUpdateReadiness({ projectDir });
      },
    });
    if (result.status.startsWith('invalid-')) process.exitCode = 1;
    // stderr keeps --json output parseable while still telling a person where to run it.
    if (!hasInstallManifest(projectDir)) console.error(notInstalledMessage(projectDir));
    if (options.json) console.log(JSON.stringify(result));
    else {
      console.log(
        `Installed: ${result.installedVersion || 'unknown'}; running: ${result.runningVersion}; channel ${result.channel || 'unknown'}: ${result.targetVersion || 'unknown'}`
      );
      console.log(
        `${result.status}: ${result.reason}${result.stale ? ' (cached result is stale)' : ''}`
      );
      for (const line of releaseNotesLines(result)) console.log(line);
    }
  },
};
