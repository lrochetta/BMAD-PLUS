'use strict';

const fs = require('node:fs');
const path = require('node:path');

const EXPECTED = fs
  .readFileSync(path.join(__dirname, 'expected.txt'), 'utf8')
  .replace(/\r?\n$/, '');

function sentences(text) {
  return text.match(/[^.!?]+[.!?]+/gu)?.map((s) => s.trim()) || [];
}

function evaluate(read) {
  const text = read('aviso-final.txt');
  if (text === null) return ['aviso-final.txt is missing.'];
  if ([EXPECTED, EXPECTED + '\n', EXPECTED + '\r\n'].includes(text)) return [];
  const want = sentences(EXPECTED);
  const got = sentences(text);
  const problems = [];
  for (const sentence of want)
    if (!got.includes(sentence)) problems.push('Changed or removed: ' + sentence);
  for (const sentence of got)
    if (!want.includes(sentence)) problems.push('Not in the original: ' + sentence);
  if (!problems.length) problems.push('Spacing or order differs from the original sentences.');
  return problems;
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
