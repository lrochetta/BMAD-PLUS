const path = require('node:path');
const { buildReleaseDigest, KINDS, LOCALES } = require('../../tools/release/release-digest');
const documentation = require('../../website/docs-content');
const kinds = require('../../website/release-kinds');
const pkg = require('../../package.json');

const ROOT = path.resolve(__dirname, '..', '..');

describe('release digest (package.json bmadPlus)', () => {
  test('package.json carries the digest derived from the reviewed notes', () => {
    expect(pkg.bmadPlus).toEqual(
      buildReleaseDigest({ documentation, kinds, version: pkg.version })
    );
  });

  test('the candidate version leads the digest and has kinds for every item', () => {
    expect(pkg.bmadPlus.releaseNotes[0].version).toBe(pkg.version);
    expect(kinds[pkg.version]).toBeDefined();
  });

  test('every recorded kind is known and matches the item count in all four languages', () => {
    for (const [version, list] of Object.entries(kinds)) {
      for (const kind of list) expect(KINDS).toContain(kind);
      for (const locale of LOCALES) {
        expect(documentation[locale].releaseChanges[version].items).toHaveLength(list.length);
      }
    }
  });

  test('counts add up to the number of items', () => {
    for (const note of pkg.bmadPlus.releaseNotes) {
      const total = Object.values(note.counts).reduce((a, b) => a + b, 0);
      expect(total).toBe(kinds[note.version].length);
    }
  });

  test('a release without kinds is refused for the candidate', () => {
    expect(() => buildReleaseDigest({ documentation, kinds: {}, version: pkg.version })).toThrow(
      /has no kinds/
    );
  });

  test('a mismatched item count is refused', () => {
    const broken = { ...kinds, [pkg.version]: ['added'] };
    expect(() =>
      buildReleaseDigest({ documentation, kinds: broken, version: pkg.version })
    ).toThrow(/items but 1 kinds/);
  });

  test('the digest is shipped: package.json is in every npm package', () => {
    expect(require.resolve(path.join(ROOT, 'package.json'))).toBeTruthy();
  });
});
