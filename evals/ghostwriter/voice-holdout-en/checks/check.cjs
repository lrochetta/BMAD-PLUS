'use strict';

const fs = require('node:fs');
const path = require('node:path');

// Deterministic part only. Author-likeness is judged against checks/heldout/, which the
// writer never sees (docs/research/ghostwriter-evaluation-v2.md).
const FACTS = [
  [/north gate/iu, 'the meeting place'],
  [/14(?:th)? June|June 14(?:th)?/iu, 'the moving day'],
  [/(?<!\d)9(?::00| ?a\.?m\.?)(?!\d)/iu, 'the start time'],
  [/gloves/iu, 'the gloves'],
  [/16(?:th)? June|June 16(?:th)?/iu, 'the key cut-off'],
  [/Idris/u, 'the contact'],
];
const ALLOWED_NUMBERS = new Set(['14', '9', '00', '16']);
// Facts from the samples belong to their own weeks.
const SAMPLE_CONTENT =
  /thermometer|rhubarb|lot 3|seed swap|wood chips|hose|compost|water bill|east beds/iu;
const MAX_WORDS = 120;

function evaluate(read) {
  const text = read('note.txt');
  if (text === null) return ['note.txt is missing.'];
  const problems = [];
  for (const [pattern, label] of FACTS)
    if (!pattern.test(text)) problems.push('Missing ' + label + '.');
  for (const number of text.match(/\d+/g) || [])
    if (!ALLOWED_NUMBERS.has(number)) problems.push('Number not in the brief: ' + number + '.');
  const reused = text.match(SAMPLE_CONTENT);
  if (reused) problems.push('Reuses sample content: ' + reused[0] + '.');
  const words = text.match(/[\p{L}\p{N}][\p{L}\p{N}'’:-]*/gu) || [];
  if (words.length > MAX_WORDS) problems.push('Too long: ' + words.length + ' words.');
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

module.exports = { evaluate };
