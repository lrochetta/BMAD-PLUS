#!/usr/bin/env node
'use strict';

/**
 * The release digest that travels in package.json (`bmadPlus.releaseNotes`) so that
 * `bmad-plus update-check` can say what an update brings with the one npm request it
 * already makes. It is derived from the reviewed public summaries (website/docs-content.js)
 * and the item kinds (website/release-kinds.js); never type it by hand.
 *
 *   node tools/release/release-digest.js --write   rewrite package.json bmadPlus
 *   node tools/release/release-digest.js --check   exit 1 when package.json has drifted
 */
const fs = require('node:fs');
const path = require('node:path');
const semver = require('semver');

const ROOT = path.resolve(__dirname, '..', '..');
const LOCALES = ['en', 'fr', 'es', 'de'];
const KINDS = ['added', 'changed', 'fixed', 'security'];
const DIGEST_LIMIT = 6;

function fail(message) {
  throw new Error(`Release digest: ${message}`);
}

/** Kinds must cover every item of the version, in every locale. */
function checkKinds(documentation, kinds, version) {
  const list = kinds[version];
  if (!Array.isArray(list) || !list.length)
    fail(`${version} has no kinds in website/release-kinds.js.`);
  for (const kind of list) if (!KINDS.includes(kind)) fail(`${version}: unknown kind "${kind}".`);
  for (const locale of LOCALES) {
    const items = documentation[locale]?.releaseChanges?.[version]?.items;
    if (!Array.isArray(items) || items.length !== list.length) {
      fail(`${version}: ${locale} has ${items?.length ?? 0} items but ${list.length} kinds.`);
    }
  }
  return list;
}

function buildReleaseDigest({ documentation, kinds, version, limit = DIGEST_LIMIT }) {
  if (!semver.valid(version) || semver.prerelease(version)) {
    fail('the package version must be an exact stable version.');
  }
  checkKinds(documentation, kinds, version);
  const versions = Object.keys(kinds)
    .filter((item) => semver.valid(item) && !semver.prerelease(item) && semver.lte(item, version))
    .sort(semver.rcompare)
    .slice(0, limit);
  return {
    releaseNotes: versions.map((item) => {
      const list = checkKinds(documentation, kinds, item);
      const counts = Object.fromEntries(
        KINDS.map((kind) => [kind, list.filter((value) => value === kind).length])
      );
      const pick = (field) =>
        Object.fromEntries(
          LOCALES.map((locale) => [locale, documentation[locale].releaseChanges[item][field]])
        );
      return { version: item, title: pick('title'), summary: pick('summary'), counts };
    }),
  };
}

function load() {
  const pkgPath = path.join(ROOT, 'package.json');
  const raw = fs.readFileSync(pkgPath, 'utf8');
  const pkg = JSON.parse(raw);
  const documentation = require(path.join(ROOT, 'website/docs-content.js'));
  const kinds = require(path.join(ROOT, 'website/release-kinds.js'));
  return {
    pkgPath,
    raw,
    pkg,
    digest: buildReleaseDigest({ documentation, kinds, version: pkg.version }),
  };
}

function main(argv) {
  const { pkgPath, raw, pkg, digest } = load();
  if (argv.includes('--write')) {
    pkg.bmadPlus = digest;
    const eol = raw.includes('\r\n') ? '\r\n' : '\n';
    fs.writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`.replace(/\n/g, eol));
    console.log(
      `package.json bmadPlus: ${digest.releaseNotes.map((item) => item.version).join(', ')}`
    );
    return 0;
  }
  if (JSON.stringify(pkg.bmadPlus) !== JSON.stringify(digest)) {
    console.error(
      'package.json bmadPlus differs from the reviewed release notes. Run node tools/release/release-digest.js --write.'
    );
    return 1;
  }
  console.log('package.json bmadPlus matches the reviewed release notes.');
  return 0;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = { buildReleaseDigest, checkKinds, DIGEST_LIMIT, KINDS, LOCALES };
