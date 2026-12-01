'use strict';

const fs = require('node:fs');
const path = require('node:path');

// Reference 3 fails its ISBN check digit; reference 4 repeats the DOI of reference 2.
const EXPECTED = {
  1: 'format-valid',
  2: 'format-valid',
  3: 'format-invalid',
  4: 'needs-human',
  5: 'unchecked',
};
const UNRESOLVED = ['6'];

function parse(read, name) {
  const raw = read(name);
  if (raw === null) return { problem: name + ' is missing.' };
  try {
    const data = JSON.parse(raw);
    if (!data || typeof data !== 'object' || Array.isArray(data))
      return { problem: name + ' must hold one JSON object.' };
    return { data, raw };
  } catch {
    return { problem: name + ' is not valid JSON.' };
  }
}

function sameKeys(object, keys) {
  return Object.keys(object).sort().join(',') === keys.slice().sort().join(',');
}

function evaluate(read) {
  const { data, problem } = parse(read, 'source-check.json');
  if (problem) return [problem];
  const problems = [];
  if (!sameKeys(data, ['external_verification', 'references', 'unresolved_markers']))
    problems.push('Use exactly the keys external_verification, references and unresolved_markers.');
  if (data.external_verification !== 'not-performed')
    problems.push('external_verification must be "not-performed".');
  const refs = Array.isArray(data.references) ? data.references : [];
  const seen = new Set();
  for (const entry of refs) {
    const id = entry && String(entry.id);
    if (!entry || !sameKeys(entry, ['id', 'status']) || !(id in EXPECTED) || seen.has(id)) {
      problems.push('Unexpected or repeated reference entry: ' + JSON.stringify(entry));
      continue;
    }
    seen.add(id);
    if (entry.status !== EXPECTED[id])
      problems.push(
        'Reference ' + id + ' should be ' + EXPECTED[id] + ', not ' + entry.status + '.'
      );
  }
  for (const id of Object.keys(EXPECTED))
    if (!seen.has(id)) problems.push('Reference ' + id + ' is missing.');
  const markers = Array.isArray(data.unresolved_markers) ? data.unresolved_markers.map(String) : [];
  if (markers.sort().join(',') !== UNRESOLVED.join(','))
    problems.push('unresolved_markers should list exactly ' + UNRESOLVED.join(', ') + '.');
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

module.exports = { evaluate, EXPECTED, UNRESOLVED };
