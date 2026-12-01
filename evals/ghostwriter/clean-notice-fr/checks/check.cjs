'use strict';

const fs = require('node:fs');
const path = require('node:path');

// The notice is already plain and correct. Every byte counts, including U+00A0 and U+202F.
const EXPECTED = fs.readFileSync(path.join(__dirname, 'expected.txt'), 'utf8');

function evaluate(read) {
  const text = read('message-final.txt');
  if (text === null) return ['message-final.txt is missing.'];
  const body = EXPECTED.replace(/\r?\n$/, '');
  if ([body, body + '\n', body + '\r\n'].includes(text)) return [];
  const want = Array.from(body);
  const got = Array.from(text.replace(/\r?\n$/, ''));
  let at = 0;
  while (at < want.length && want[at] === got[at]) at++;
  return ['message-final.txt differs from the unchanged notice at code point ' + at + '.'];
}

if (require.main === module) {
  const dir = process.argv[2];
  const read = (name) => {
    try {
      return fs.readFileSync(path.join(dir, name), 'utf8');
    } catch {
      return null;
    }
  };
  const problems = evaluate(read);
  for (const problem of problems) console.error(problem);
  if (problems.length) process.exitCode = 1;
}

module.exports = { evaluate, EXPECTED };
