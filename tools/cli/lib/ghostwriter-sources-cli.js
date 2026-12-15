'use strict';

/**
 * Command-line wrapper for the offline source checks:
 *   bmad-plus ghostwriter sources <file> [--json] [--excerpts]
 * Exit codes: 0 no findings, 1 findings, 2 unreadable or invalid input.
 */
const fs = require('node:fs');
const path = require('node:path');
const { checkSources, MAX_INPUT_BYTES } = require('./ghostwriter-sources');

/** Read one regular file without following a race between stat and read. */
function readRegularFile(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile()) throw new Error('Not a regular file.');
    if (stat.size > MAX_INPUT_BYTES) throw new Error('File exceeds ' + MAX_INPUT_BYTES + ' bytes.');
    const buffer = Buffer.alloc(Math.min(stat.size, MAX_INPUT_BYTES) + 1);
    let length = 0;
    for (;;) {
      const read = fs.readSync(fd, buffer, length, buffer.length - length, null);
      if (read === 0) break;
      length += read;
      if (length > MAX_INPUT_BYTES) throw new Error('File exceeds ' + MAX_INPUT_BYTES + ' bytes.');
      if (length === buffer.length) break;
    }
    return buffer.subarray(0, length);
  } finally {
    fs.closeSync(fd);
  }
}

function renderText(result, label) {
  const counts = result.counts;
  const status = counts.referencesByStatus;
  const lines = [
    label +
      ': ' +
      counts.references +
      ' references (' +
      ['format-valid', 'format-invalid', 'needs-human', 'unchecked']
        .map((key) => status[key] + ' ' + key)
        .join(', ') +
      '), ' +
      counts.markers +
      ' markers, ' +
      counts.findings +
      ' findings.',
  ];
  for (const finding of result.findings)
    lines.push(
      label +
        ':' +
        finding.line +
        ':' +
        finding.column +
        '  ' +
        finding.severity +
        '  ' +
        finding.status +
        '  ' +
        finding.code +
        (finding.referenceId ? ' [' + finding.referenceId + ']' : '') +
        '  ' +
        finding.message
    );
  lines.push(...result.notes);
  return lines.join('\n');
}

/**
 * Run the check on one file. io: { stdout(text), stderr(text) }. Returns the exit code.
 * options: { directory, json, excerpts, maxFindings }.
 */
function runSources(file, options = {}, io = {}) {
  const stdout = io.stdout || ((text) => process.stdout.write(text + '\n'));
  const stderr = io.stderr || ((text) => process.stderr.write(text + '\n'));
  const fail = (message) => {
    if (options.json) stdout(JSON.stringify({ schemaVersion: 1, status: 'error', error: message }));
    else stderr('Ghostwriter sources: ' + message);
    return 2;
  };
  if (typeof file !== 'string' || !file) return fail('Name one file: ghostwriter sources <file>.');
  const target = path.resolve(options.directory || process.cwd(), file);
  let bytes;
  try {
    bytes = readRegularFile(target);
  } catch (error) {
    return fail(error.code === 'ENOENT' ? 'File not found.' : error.message);
  }
  const maxFindings = Number(options.maxFindings);
  const result = checkSources(bytes, {
    excerpts: Boolean(options.excerpts),
    ...(Number.isInteger(maxFindings) && maxFindings > 0 ? { maxFindings } : {}),
  });
  if (options.json) stdout(JSON.stringify(result, null, 2));
  else if (result.status === 'invalid-input') stderr('Ghostwriter sources: ' + result.notes[1]);
  else stdout(renderText(result, path.basename(target)));
  if (result.status === 'invalid-input') return 2;
  return result.counts.findings > 0 ? 1 : 0;
}

module.exports = { runSources, readRegularFile, renderText };
