#!/usr/bin/env node
/**
 * BMAD+ session brief, run by the Claude Code SessionStart hook the installer registers.
 *
 * Read-only and offline: it reads the install manifest, notes whether the project keeps a
 * design memory (DESIGN.md or PRODUCT.md at its root, named but never quoted) and, when the
 * memory pack is installed, the start of .agents/memory/context.md and the end of the latest
 * handoff in .agents/memory/sessions/, then prints the SessionStart JSON. Values that look like
 * credentials are masked. On any error it prints nothing and exits 0, so a session never
 * fails because of it. No dependency: it runs from .agents/data/ in any project.
 *
 * Author: Laurent Rochetta
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const LIMIT = 2000;
const MAX_READ = 256 * 1024;
const ROOT = path.resolve(__dirname, '..', '..');

const SECRETS = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g, '[redacted]'],
  [/\b(?:sk|pk|rk)-[A-Za-z0-9_-]{16,}/g, '[redacted]'],
  [/\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})/g, '[redacted]'],
  [/\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g, '[redacted]'],
  [/\bxox[abprs]-[A-Za-z0-9-]{10,}/g, '[redacted]'],
  [/\bAIza[0-9A-Za-z_-]{30,}/g, '[redacted]'],
  [/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g, '[redacted]'],
  [/(\/\/[^\s:/@]+:)[^\s@/]+@/g, '$1[redacted]@'],
  [
    /\b((?:api[_-]?key|access[_-]?key|secret|token|password|passwd|pwd|bearer|authorization)["']?\s*[:=]\s*["']?)[^\s"',;]+/gi,
    '$1[redacted]',
  ],
];

const mask = (text) => SECRETS.reduce((value, [pattern, by]) => value.replace(pattern, by), text);

/** A regular file inside the project, never followed through a link; '' otherwise. */
function readText(relative) {
  const file = path.join(ROOT, ...relative.split('/'));
  let current = ROOT;
  for (const part of relative.split('/')) {
    current = path.join(current, part);
    if (fs.lstatSync(current).isSymbolicLink()) return '';
  }
  const stat = fs.statSync(file);
  if (!stat.isFile()) return '';
  const fd = fs.openSync(file, 'r');
  try {
    const buffer = Buffer.alloc(Math.min(stat.size, MAX_READ));
    const read = fs.readSync(fd, buffer, 0, buffer.length, 0);
    return buffer.subarray(0, read).toString('utf8').replace(/\r\n/g, '\n');
  } finally {
    fs.closeSync(fd);
  }
}

function tryRead(relative) {
  try {
    return readText(relative);
  } catch {
    return '';
  }
}

/** The most recent Markdown handoff of .agents/memory/sessions/, by modification time. */
function latestHandoff() {
  const dir = '.agents/memory/sessions';
  try {
    const entries = fs
      .readdirSync(path.join(ROOT, ...dir.split('/')), { withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name.endsWith('.md'))
      .map((entry) => ({
        name: entry.name,
        mtime: fs.statSync(path.join(ROOT, ...dir.split('/'), entry.name)).mtimeMs,
      }))
      .sort((a, b) => b.mtime - a.mtime || b.name.localeCompare(a.name));
    return entries.length ? dir + '/' + entries[0].name : null;
  } catch {
    return null;
  }
}

/** The design memory files at the project root: regular files only, never through a link. */
function designMemory() {
  return ['DESIGN.md', 'PRODUCT.md'].filter((name) => {
    try {
      return fs.lstatSync(path.join(ROOT, name)).isFile();
    } catch {
      return false;
    }
  });
}

const lines = (text) => text.split('\n').filter((line) => line.trim());
const clip = (text, size) =>
  size <= 0 ? '' : text.length <= size ? text : text.slice(0, Math.max(0, size - 1)) + '…';

function brief() {
  const manifest = JSON.parse(readText('_bmad/.bmad-plus-install.json'));
  const packs = Array.isArray(manifest.packs)
    ? manifest.packs.filter((id) => typeof id === 'string' && /^[a-z0-9-]+$/.test(id))
    : [];
  const version = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(manifest.version)
    ? ' v' + manifest.version
    : '';
  const head = [
    'BMAD+' + version + ' is installed in this project (packs: ' + packs.join(', ') + ').',
    'Before answering any non-trivial request, check the routing table in AGENTS.md or CLAUDE.md and open the matching SKILL.md in .agents/skills/ first (specialized packs before Core), without waiting to be asked.',
  ];
  const design = designMemory();
  if (design.length)
    head.push(
      'This project has a design memory (' +
        design.join(' and ') +
        ' at its root): read it before any interface work, and keep new screens consistent with it.'
    );
  if (!packs.includes('memory')) return head.join('\n');
  const tail =
    'Before ending significant work, update .agents/memory/context.md, add decisions and lessons, and write a handoff in .agents/memory/sessions/ (skill pack-memory).';
  const context = lines(tryRead('.agents/memory/context.md')).slice(0, 20).join('\n');
  const handoffFile = latestHandoff();
  const handoff = handoffFile ? lines(tryRead(handoffFile)).slice(-12).join('\n') : '';
  const fixed = head.join('\n').length + tail.length + 160;
  const room = Math.max(0, LIMIT - fixed);
  const contextRoom = handoff ? Math.floor(room / 2) : room;
  const sections = [...head];
  if (context)
    sections.push('', 'Project memory (start of .agents/memory/context.md):', clip(mask(context), contextRoom));
  if (handoff)
    sections.push('', 'Latest handoff (end of ' + handoffFile + '):', clip(mask(handoff), room - Math.min(contextRoom, context.length)));
  sections.push('', tail);
  return sections.join('\n');
}

try {
  const text = brief().slice(0, LIMIT);
  if (text)
    process.stdout.write(
      JSON.stringify({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: text } }) + '\n'
    );
} catch {
  // Fail silent: no brief is better than a broken session start.
}
process.exitCode = 0;
