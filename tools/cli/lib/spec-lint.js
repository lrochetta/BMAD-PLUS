/** Advisory EARS, vague-qualifier, and verbatim REQ/INV traceability lint for BMAD+ specs. */
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const ID_RE = /\b((?:REQ|INV|CAP|OKR)-\d+)\b/g;
const REQ_OR_INV_RE = /^(REQ|INV)-\d+$/;
const DECL_RE =
  /^\s*(?:[-*+]|\d+\.|#{1,6}|\|)?\s*\*{0,2}((?:REQ|INV|CAP|OKR)-\d+)\*{0,2}\s*(?:[:|—–)\]-]|$)/;
const EARS_OBLIGATION_RE = /\b(?:shall|must|doit|devra)\b/i;

const VAGUE_PATTERNS = [
  { term: 'fast', re: /\bfast\b/i },
  { term: 'quickly', re: /\bquickly\b/i },
  { term: 'easy', re: /\beasy\b/i },
  { term: 'easily', re: /\beasily\b/i },
  { term: 'user-friendly', re: /\buser-friendly\b/i },
  { term: 'seamless', re: /\bseamless(?:ly)?\b/i },
  { term: 'robust', re: /\brobust\b/i },
  { term: 'scalable', re: /\bscalable\b/i },
  { term: 'appropriate', re: /\bappropriate(?:ly)?\b/i },
  { term: 'adequate', re: /\badequate(?:ly)?\b/i },
  { term: 'as needed', re: /\bas needed\b/i },
  { term: 'and/or', re: /\band\/or\b/i },
  { term: 'etc.', re: /\betc\./i },
  { term: 'rapide', re: /\brapide(?:ment)?\b/i },
  { term: 'facile', re: /\bfacile(?:ment)?\b/i },
  { term: 'intuitif', re: /\bintuiti(?:f|ve)\b/i },
  { term: 'robuste', re: /\brobuste\b/i },
  { term: 'approprié', re: /\bappropriée?\b/i },
  { term: 'adapté', re: /\badaptée?\b/i },
  { term: 'au besoin', re: /\bau besoin\b/i },
];

function resolveSafeProjectFile(projectDir, relPath) {
  if (typeof relPath !== 'string' || !relPath.trim()) {
    throw new Error('Spec file path is required.');
  }
  if (path.isAbsolute(relPath)) {
    throw new Error(`Spec path must be project-relative: ${relPath}`);
  }
  const rootReal = fs.realpathSync(path.resolve(projectDir));
  const candidate = path.resolve(rootReal, relPath);
  if (candidate !== rootReal && !candidate.startsWith(rootReal + path.sep)) {
    throw new Error(`Spec path escapes project directory: ${relPath}`);
  }
  if (!fs.existsSync(candidate)) {
    throw new Error(`Spec file not found: ${relPath}`);
  }
  const real = fs.realpathSync(candidate);
  if (real !== rootReal && !real.startsWith(rootReal + path.sep)) {
    throw new Error(`Spec symlink escapes project directory: ${relPath}`);
  }
  if (!fs.statSync(real).isFile()) {
    throw new Error(`Spec path is not a file: ${relPath}`);
  }
  return {
    fullPath: real,
    relativePath: path.relative(rootReal, real).replace(/\\/g, '/'),
  };
}

function scanSpecIds(text) {
  const declaredLines = new Map();
  const referencedSet = new Set();
  const lines = String(text || '').split(/\r?\n/);
  let inFence = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*```/.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;

    const declMatch = DECL_RE.exec(line);
    const declaredId = declMatch ? declMatch[1] : null;
    if (declaredId) {
      if (!declaredLines.has(declaredId)) declaredLines.set(declaredId, []);
      declaredLines.get(declaredId).push(i + 1);
    }

    ID_RE.lastIndex = 0;
    let m;
    while ((m = ID_RE.exec(line)) !== null) {
      const id = m[1];
      if (
        id !== declaredId ||
        line.indexOf(id, (declMatch?.[0].indexOf(id) ?? 0) + id.length) !== -1
      ) {
        if (id !== declaredId) referencedSet.add(id);
      }
    }
  }

  const declared = [...declaredLines.keys()];
  const duplicates = [];
  for (const [id, lineNumbers] of declaredLines.entries()) {
    if (lineNumbers.length > 1) duplicates.push({ id, lines: lineNumbers });
  }
  return {
    declared,
    declaredLines,
    duplicates,
    referenced: [...referencedSet],
  };
}

function lintSpecText(text, { file = 'spec.md', sourceTexts = [] } = {}) {
  const lines = String(text || '').split(/\r?\n/);
  const { declared, duplicates, referenced } = scanSpecIds(text);
  const findings = [];
  let requirements = 0;
  let invariants = 0;
  let inFence = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*```/.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;

    const declMatch = DECL_RE.exec(line);
    const id = declMatch ? declMatch[1] : null;
    if (!id || !REQ_OR_INV_RE.test(id)) continue;

    if (id.startsWith('REQ-')) requirements++;
    else if (id.startsWith('INV-')) invariants++;

    const lineNumber = i + 1;
    if (!EARS_OBLIGATION_RE.test(line)) {
      findings.push({
        kind: 'ears-pattern',
        severity: 'advisory',
        line: lineNumber,
        id,
        message: `${id}: missing EARS obligation keyword (shall, must, doit) or explicit trigger-response structure.`,
      });
    }

    for (const { term, re } of VAGUE_PATTERNS) {
      if (re.test(line)) {
        findings.push({
          kind: 'vague-qualifier',
          severity: 'advisory',
          line: lineNumber,
          id,
          term,
          message: `${id}: vague qualifier "${term}" cannot be verified objectively; replace with a measurable threshold.`,
        });
      }
    }
  }

  const targetMentioned = new Set([...declared, ...referenced]);
  const sourceReqInv = new Set();
  for (const src of sourceTexts) {
    const parsed = scanSpecIds(src);
    const pool = parsed.declared.length > 0 ? parsed.declared : parsed.referenced;
    for (const id of pool) {
      if (REQ_OR_INV_RE.test(id)) sourceReqInv.add(id);
    }
  }

  const uncovered = [...sourceReqInv].filter((id) => !targetMentioned.has(id));
  const orphanReferences =
    sourceTexts.length > 0
      ? referenced.filter(
          (id) => REQ_OR_INV_RE.test(id) && !declared.includes(id) && !sourceReqInv.has(id)
        )
      : [];

  const clean =
    findings.length === 0 &&
    duplicates.length === 0 &&
    uncovered.length === 0 &&
    orphanReferences.length === 0;

  return {
    schemaVersion: 1,
    status: clean ? 'clean' : 'advisory',
    file,
    ids: {
      declared,
      duplicates,
      referenced,
      uncovered,
      orphanReferences,
    },
    findings,
    summary: {
      requirements,
      invariants,
      findings: findings.length,
      duplicates: duplicates.length,
      uncovered: uncovered.length,
      orphanReferences: orphanReferences.length,
    },
  };
}

function lintSpecFile({ projectDir, file, inputs = [] }) {
  const target = resolveSafeProjectFile(projectDir, file);
  const text = fs.readFileSync(target.fullPath, 'utf8');
  const sourceTexts = [];
  for (const inputPath of inputs) {
    const src = resolveSafeProjectFile(projectDir, inputPath);
    sourceTexts.push(fs.readFileSync(src.fullPath, 'utf8'));
  }
  return lintSpecText(text, { file: target.relativePath, sourceTexts });
}

module.exports = {
  VAGUE_PATTERNS,
  resolveSafeProjectFile,
  scanSpecIds,
  lintSpecText,
  lintSpecFile,
};
