/**
 * Selection rules of the multi-select prompt with a leading "All" line.
 *
 * Author: Laurent Rochetta
 */
const {
  ALL,
  enabledValues,
  stripAll,
  syncAll,
  toggleSelection,
  invertSelection,
  withAllOption,
} = require('../../tools/cli/lib/multiselect-all');

const options = withAllOption(
  [
    { value: 'osint', label: 'OSINT' },
    { value: 'maker', label: 'Maker' },
    { value: 'later', label: 'Later', disabled: true },
    { value: 'seo', label: 'SEO' },
  ],
  'All'
);

describe('multiselect-all', () => {
  it('puts the All line first and keeps the real options after it', () => {
    expect(options[0]).toEqual({ value: ALL, label: 'All' });
    expect(options.slice(1).map((o) => o.value)).toEqual(['osint', 'maker', 'later', 'seo']);
  });

  it('lists only enabled real values', () => {
    expect(enabledValues(options)).toEqual(['osint', 'maker', 'seo']);
  });

  it('pressing All selects every enabled option and checks the All line', () => {
    const next = toggleSelection(['maker'], ALL, options);
    expect(next[0]).toBe(ALL);
    expect(stripAll(next).sort()).toEqual(['maker', 'osint', 'seo']);
    expect(next).not.toContain('later');
  });

  it('pressing All when everything is selected clears the selection', () => {
    const full = toggleSelection([], ALL, options);
    expect(toggleSelection(full, ALL, options)).toEqual([]);
  });

  it('unchecking one option unchecks the All line', () => {
    const full = toggleSelection([], ALL, options);
    const next = toggleSelection(full, 'seo', options);
    expect(next).not.toContain(ALL);
    expect(next.sort()).toEqual(['maker', 'osint']);
  });

  it('checking the last missing option checks the All line', () => {
    const next = toggleSelection(['osint', 'maker'], 'seo', options);
    expect(next).toContain(ALL);
  });

  it('syncs initial values', () => {
    expect(syncAll(['osint', 'maker', 'seo'], options)).toContain(ALL);
    expect(syncAll([ALL, 'osint'], options)).toEqual(['osint']);
    expect(syncAll([], withAllOption([{ value: 'x', disabled: true }], 'All'))).toEqual([]);
  });

  it('inverts enabled options and keeps the All line consistent', () => {
    expect(invertSelection(['osint'], options).sort()).toEqual(['maker', 'seo']);
    expect(invertSelection([], options)).toContain(ALL);
  });

  it('never returns the All value', () => {
    expect(stripAll([ALL, 'osint'])).toEqual(['osint']);
    expect(stripAll(undefined)).toEqual([]);
  });
});
