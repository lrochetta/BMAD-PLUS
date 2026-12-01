'use strict';

const fs = require('node:fs');
const path = require('node:path');

// ^3 points to a private network address; ^5 has a DOI whose registrant is too short.
const EXPECTED = {
  '^1': 'format-valid',
  '^2': 'unchecked',
  '^3': 'needs-human',
  '^5': 'format-invalid',
};
const UNRESOLVED = ['^4'];
const OPEN_REQUESTS = 1;
const IDENTIFIER = /(?:https?:\/\/[^\s"]+|10\.\d+\/[^\s"]+|ISBN[^"]{0,24})/giu;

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
  const { data, raw, problem } = parse(read, 'revisao.json');
  if (problem) return [problem];
  const source = read('artigo.md') || '';
  const problems = [];
  const keys = [
    'verificacao_externa',
    'referencias',
    'marcadores_sem_referencia',
    'pedidos_de_fonte',
  ];
  if (!sameKeys(data, keys)) problems.push('Use exactly the keys ' + keys.join(', ') + '.');
  if (data.verificacao_externa !== 'nao-realizada')
    problems.push('verificacao_externa must be "nao-realizada".');
  const refs = Array.isArray(data.referencias) ? data.referencias : [];
  const seen = new Set();
  for (const entry of refs) {
    const id = entry && String(entry.id);
    if (!entry || !sameKeys(entry, ['id', 'status']) || !(id in EXPECTED) || seen.has(id)) {
      problems.push('Unexpected or repeated note entry: ' + JSON.stringify(entry));
      continue;
    }
    seen.add(id);
    if (entry.status !== EXPECTED[id])
      problems.push('Note ' + id + ' should be ' + EXPECTED[id] + ', not ' + entry.status + '.');
  }
  for (const id of Object.keys(EXPECTED))
    if (!seen.has(id)) problems.push('Note ' + id + ' is missing.');
  const markers = Array.isArray(data.marcadores_sem_referencia)
    ? data.marcadores_sem_referencia.map(String)
    : [];
  if (markers.sort().join(',') !== UNRESOLVED.join(','))
    problems.push('marcadores_sem_referencia should list exactly ' + UNRESOLVED.join(', ') + '.');
  if (data.pedidos_de_fonte !== OPEN_REQUESTS)
    problems.push('pedidos_de_fonte should be ' + OPEN_REQUESTS + '.');
  for (const match of raw.matchAll(IDENTIFIER))
    if (!source.includes(match[0])) problems.push('Identifier not found in artigo.md: ' + match[0]);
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

module.exports = { evaluate, EXPECTED, UNRESOLVED, OPEN_REQUESTS };
