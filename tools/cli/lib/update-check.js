/** Bounded release discovery. This module never downloads or applies a package. */
const fs = require('node:fs');
const semver = require('semver');
const { safeAdapterPath } = require('./installed-adapters');
const { readInstallManifest } = require('./install-manifest');
const {
  readUpdatePolicy,
  validatePolicy,
  authorizeTarget,
  isExactVersion,
  writeProjectJson,
} = require('./update-policy');

const CACHE_FILE = '.bmad/update-check.json';
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const FAILURE_BACKOFF_MS = 60 * 60 * 1000;
const NOTE_LOCALES = ['en', 'fr', 'es', 'de'];
const NOTE_KINDS = ['added', 'changed', 'fixed', 'security'];
const MAX_NOTES = 12;
const SITE = 'https://bmad-plus.rochetta.fr';
const CHANGELOG_URL = `${SITE}/docs/#changelog`;
// Control and bidirectional-override characters: the text reaches a terminal and a prompt.
// eslint-disable-next-line no-control-regex
const UNSAFE_TEXT = /[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/;

function plainText(value, max) {
  return typeof value === 'string' &&
    value.trim() &&
    value.length <= max &&
    !UNSAFE_TEXT.test(value)
    ? value
    : null;
}

function noteUrl(version, locale) {
  const prefix = locale === 'en' ? '' : `${locale}/`;
  return `${SITE}/${prefix}docs/#release-${version.replaceAll('.', '-')}`;
}

/** The release digest of the published package (package.json bmadPlus.releaseNotes).
 * It is optional: a malformed entry is dropped, never trusted, and never fails the check. */
function validateNotes(value) {
  const list = value?.releaseNotes;
  if (!Array.isArray(list)) return [];
  const notes = [];
  for (const entry of list.slice(0, MAX_NOTES)) {
    if (!entry || typeof entry !== 'object' || !isExactVersion(entry.version)) continue;
    const title = {};
    const summary = {};
    const counts = {};
    let complete = true;
    for (const locale of NOTE_LOCALES) {
      title[locale] = plainText(entry.title?.[locale], 200);
      summary[locale] = plainText(entry.summary?.[locale], 1200);
      if (!title[locale] || !summary[locale]) complete = false;
    }
    for (const kind of NOTE_KINDS) {
      const count = entry.counts?.[kind];
      if (!Number.isInteger(count) || count < 0 || count > 50) complete = false;
      counts[kind] = count;
    }
    if (complete && !notes.some((note) => note.version === entry.version)) {
      notes.push({ version: entry.version, title, summary, counts });
    }
  }
  return notes;
}

/** Notes for every version after the installed one, up to the target, newest first. */
function skippedNotes(notes, installedVersion, targetVersion) {
  return notes
    .filter(
      (note) => semver.gt(note.version, installedVersion) && semver.lte(note.version, targetVersion)
    )
    .sort((a, b) => semver.rcompare(a.version, b.version))
    .map((note) => ({
      ...note,
      url: Object.fromEntries(
        NOTE_LOCALES.map((locale) => [locale, noteUrl(note.version, locale)])
      ),
    }));
}

function validateRelease(value) {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    !isExactVersion(value.version)
  ) {
    throw new Error('Registry returned an invalid exact version.');
  }
  const engines = value.engines === undefined ? {} : value.engines;
  if (
    !engines ||
    typeof engines !== 'object' ||
    Array.isArray(engines) ||
    (engines.node !== undefined &&
      (typeof engines.node !== 'string' ||
        !engines.node.trim() ||
        !semver.validRange(engines.node)))
  ) {
    throw new Error('Registry returned an invalid Node engine requirement.');
  }
  const notes = validateNotes(value.bmadPlus);
  return {
    version: value.version,
    engines: engines.node ? { node: engines.node } : {},
    ...(notes.length ? { bmadPlus: { releaseNotes: notes } } : {}),
  };
}

async function queryNpmRelease({ projectDir, channel, registry }) {
  validatePolicy({ channel, registry });
  const { runNpm } = require('./npm-runner');
  const stdout = await runNpm(
    [
      'view',
      `bmad-plus@${channel}`,
      'version',
      'engines',
      'bmadPlus',
      '--json',
      `--registry=${registry}`,
      '--prefer-online',
      '--fetch-timeout=4000',
      '--fetch-retries=0',
    ],
    { cwd: projectDir, timeout: 6000, maxBuffer: 512 * 1024 }
  );
  return validateRelease(JSON.parse(stdout));
}

function timestamp(value, now) {
  const time = typeof value === 'string' ? Date.parse(value) : NaN;
  return Number.isFinite(time) && time <= now ? time : null;
}

function readCache(projectDir, policy, now) {
  try {
    const cache = JSON.parse(fs.readFileSync(safeAdapterPath(projectDir, CACHE_FILE), 'utf8'));
    if (
      !cache ||
      cache.schemaVersion !== 1 ||
      cache.package !== 'bmad-plus' ||
      cache.registry !== policy.registry ||
      cache.channel !== policy.channel
    )
      return null;
    if (cache.release) {
      cache.release = validateRelease(cache.release);
      if (timestamp(cache.checkedAt, now) === null) return null;
    }
    if (cache.failedAt !== undefined && timestamp(cache.failedAt, now) === null) return null;
    return cache;
  } catch {
    return null;
  }
}

function saveCache(projectDir, cache) {
  try {
    writeProjectJson(projectDir, CACHE_FILE, cache);
  } catch {
    /* A read-only cache is nonfatal. */
  }
}

async function checkForUpdate({
  projectDir,
  runningVersion = require('../../../package.json').version,
  refresh = false,
  offline = false,
  now = Date.now,
  queryRelease = queryNpmRelease,
  checkReadiness,
  nodeVersion = process.version,
}) {
  const time = typeof now === 'function' ? now() : now;
  const result = {
    schemaVersion: 1,
    installedVersion: null,
    runningVersion,
    latestVersion: null,
    targetVersion: null,
    channel: null,
    status: 'unknown',
    checkedAt: null,
    source: 'none',
    stale: false,
    updateAvailable: null,
    releaseEligible: false,
    versionEligible: false,
    canAutoApply: false,
    engineCompatible: null,
    engines: {},
    reason: null,
    releaseNotes: null,
    releaseNotesUrl: null,
  };
  if (
    !isExactVersion(runningVersion) ||
    !Number.isFinite(time) ||
    !Number.isFinite(new Date(time).getTime()) ||
    !semver.valid(nodeVersion)
  ) {
    return { ...result, status: 'invalid-runtime', reason: 'invalid-running-version-or-clock' };
  }
  try {
    const manifest = readInstallManifest(
      safeAdapterPath(projectDir, '_bmad/.bmad-plus-install.json')
    );
    if (!isExactVersion(manifest.version)) throw new Error('Invalid installed version');
    result.installedVersion = manifest.version;
  } catch {
    return {
      ...result,
      status: 'invalid-installation',
      reason: 'missing-or-invalid-installation-manifest',
    };
  }
  let policy;
  try {
    policy = readUpdatePolicy(projectDir);
  } catch {
    return { ...result, status: 'invalid-policy', reason: 'unreadable-or-invalid-update-policy' };
  }
  result.channel = policy.channel;
  if (policy.mode === 'off') return { ...result, status: 'off', reason: 'updates-disabled' };

  let cache = readCache(projectDir, policy, time);
  const cachedAt = cache?.release ? timestamp(cache.checkedAt, time) : null;
  const failedAt = cache?.failedAt === undefined ? null : timestamp(cache.failedAt, time);
  let release;
  if (offline) {
    result.reason = 'offline';
  } else if (!refresh && failedAt !== null && time - failedAt < FAILURE_BACKOFF_MS) {
    result.reason = 'registry-retry-backoff';
  } else if (!refresh && cachedAt !== null && failedAt === null && time - cachedAt < CACHE_TTL_MS) {
    release = cache.release;
    result.source = 'cache';
    result.checkedAt = cache.checkedAt;
  } else {
    try {
      release = validateRelease(
        await queryRelease({ projectDir, channel: policy.channel, registry: policy.registry })
      );
      cache = {
        schemaVersion: 1,
        package: 'bmad-plus',
        registry: policy.registry,
        channel: policy.channel,
        release,
        checkedAt: new Date(time).toISOString(),
      };
      saveCache(projectDir, cache);
      result.source = 'registry';
      result.checkedAt = cache.checkedAt;
    } catch {
      result.reason = 'registry-unavailable';
      saveCache(projectDir, {
        ...cache,
        schemaVersion: 1,
        package: 'bmad-plus',
        registry: policy.registry,
        channel: policy.channel,
        failedAt: new Date(time).toISOString(),
      });
    }
  }
  if (!release) {
    if (cache?.release) {
      result.targetVersion = cache.release.version;
      result.latestVersion = policy.channel === 'latest' ? cache.release.version : null;
      result.engines = cache.release.engines;
      result.checkedAt = cache.checkedAt;
      result.source = 'stale-cache';
      result.stale = true;
    }
    return result;
  }

  result.targetVersion = release.version;
  result.latestVersion = policy.channel === 'latest' ? release.version : null;
  result.engines = release.engines;
  result.engineCompatible =
    !release.engines.node || semver.satisfies(nodeVersion, release.engines.node);
  const comparison = semver.compare(release.version, result.installedVersion);
  result.updateAvailable = comparison > 0;
  if (comparison > 0) {
    result.releaseNotes = skippedNotes(
      release.bmadPlus?.releaseNotes || [],
      result.installedVersion,
      release.version
    );
    result.releaseNotesUrl = CHANGELOG_URL;
  }
  result.status = comparison > 0 ? 'update-available' : comparison === 0 ? 'current' : 'ahead';
  result.reason =
    comparison > 0
      ? null
      : comparison === 0
        ? 'installed-matches-channel'
        : 'installed-ahead-of-channel';
  if (comparison <= 0) return result;
  if (!result.engineCompatible) return { ...result, reason: 'incompatible-node-version' };
  if (!policy.allowPrerelease && semver.prerelease(release.version)) {
    return { ...result, reason: 'prerelease-not-allowed' };
  }
  result.releaseEligible = true;
  const authorization = authorizeTarget(policy, release.version);
  result.versionEligible = authorization.allowed;
  result.reason = authorization.reason;
  if (authorization.allowed) {
    if (!checkReadiness) return { ...result, reason: 'ownership-readiness-not-checked' };
    try {
      const readiness = await checkReadiness({
        projectDir,
        targetVersion: release.version,
        policy,
      });
      result.canAutoApply = readiness?.ready === true;
      result.reason = result.canAutoApply
        ? 'ready-for-authorized-update'
        : readiness?.reason || 'ownership-not-ready';
    } catch {
      result.reason = 'ownership-readiness-failed';
    }
  }
  return result;
}

module.exports = {
  CACHE_FILE,
  CACHE_TTL_MS,
  CHANGELOG_URL,
  FAILURE_BACKOFF_MS,
  checkForUpdate,
  queryNpmRelease,
  validateNotes,
};
