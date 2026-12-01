'use strict';

const path = require('node:path');
const { spawnSync } = require('node:child_process');
const optional = require('../../tools/cli/lib/ghostwriter-optional');

const cli = path.resolve(__dirname, '../../tools/cli/bmad-plus-cli.js');
const absent = (id) => {
  const error = new Error("Cannot find module '" + id + "'");
  error.code = 'MODULE_NOT_FOUND';
  throw error;
};

afterEach(() => jest.restoreAllMocks());

test('a missing analysis module is reported as unavailable with exit code 2', async () => {
  const errors = jest.spyOn(console, 'error').mockImplementation(() => {});
  for (const action of optional.ACTIONS) {
    expect(await optional.dispatch(action, 'draft.md', {}, {}, absent)).toBe(2);
  }
  expect(errors.mock.calls.flat().join('\n')).toMatch(
    /style is not available[\s\S]*sources is not/
  );
});

test('the JSON form of the refusal is machine-readable and names no score', async () => {
  const lines = [];
  jest.spyOn(console, 'log').mockImplementation((line) => lines.push(line));
  expect(await optional.dispatch('style', 'draft.md', { json: true }, {}, absent)).toBe(2);
  const parsed = JSON.parse(lines[0]);
  expect(parsed).toEqual({ schema_version: 1, status: 'error', error: expect.any(String) });
});

test('a broken dependency inside a present module is not mistaken for absence', () => {
  const nested = () => {
    const error = new Error("Cannot find module 'left-pad'");
    error.code = 'MODULE_NOT_FOUND';
    throw error;
  };
  expect(() => optional.load('style', nested)).toThrow(/left-pad/);
});

test('a present module receives the file, the options and the project root', async () => {
  const run = jest.fn(() => ({ exitCode: 1 }));
  const options = { lang: 'fr', json: true };
  expect(
    await optional.dispatch('sources', 'notes.md', options, { root: '/p' }, () => ({ run }))
  ).toBe(1);
  expect(run).toHaveBeenCalledWith('notes.md', options, { root: '/p' });
  expect(await optional.dispatch('style', 'notes.md', {}, {}, () => () => 0)).toBe(0);
});

test('a missing file argument and an unexpected exit code are both bounded', async () => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  expect(await optional.dispatch('style', undefined, {}, {}, absent)).toBe(2);
  expect(await optional.dispatch('style', 'a.md', {}, {}, () => ({ run: () => 7 }))).toBe(0);
  const thrown = () => ({
    run: () => {
      throw new Error('input is not UTF-8');
    },
  });
  expect(await optional.dispatch('sources', 'a.md', {}, {}, thrown)).toBe(2);
});

test('the ghostwriter command routes style and sources through the hooks', () => {
  const result = spawnSync(process.execPath, [cli, 'ghostwriter', 'sources', '--json'], {
    encoding: 'utf8',
    timeout: 15000,
    windowsHide: true,
  });
  expect(result.status).toBe(2);
  expect(JSON.parse(result.stdout).status).toBe('error');
});
