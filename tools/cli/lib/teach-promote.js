/**
 * Deterministic skill digest, evidence-gated promotion, and revocation
 * for BMAD+ Teach & Learn Engine.
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const yaml = require('js-yaml');
const { validateProcedure, validateProvenance, validateVerifyReport } = require('./teach-validate');

const DIGEST_FILES = [
  'SKILL.md',
  'inputs.schema.json',
  'manifest.yaml',
  'outputs.schema.json',
  'procedure.yaml',
  'provenance.json',
].sort();

function normalizeLf(text) {
  return String(text).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

function sha256(text) {
  return crypto.createHash('sha256').update(String(text), 'utf8').digest('hex');
}

function canonicalJson(val) {
  if (val === undefined) return 'null';
  if (val === null || typeof val !== 'object') return JSON.stringify(val);
  if (Array.isArray(val)) return `[${val.map(canonicalJson).join(',')}]`;
  const keys = Object.keys(val).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(val[k])}`).join(',')}}`;
}

function readRegularFileLf(filePath) {
  const stat = fs.lstatSync(filePath);
  if (stat.isSymbolicLink()) {
    throw new Error(`Refusing symbolic link: ${filePath}`);
  }
  if (!stat.isFile()) {
    throw new Error(`Expected regular file: ${filePath}`);
  }
  return normalizeLf(fs.readFileSync(filePath, 'utf8'));
}

function assertNotSymlink(targetPath) {
  if (!fs.existsSync(targetPath)) return;
  const stat = fs.lstatSync(targetPath);
  if (stat.isSymbolicLink()) {
    throw new Error(`Refusing symbolic link: ${targetPath}`);
  }
}

function computeSkillDigest(skillDir) {
  if (!skillDir || !fs.existsSync(skillDir)) {
    throw new Error(`Skill directory does not exist: ${skillDir}`);
  }
  assertNotSymlink(skillDir);
  const hash = crypto.createHash('sha256');
  const files = [];

  for (const name of DIGEST_FILES) {
    const full = path.join(skillDir, name);
    if (!fs.existsSync(full)) continue;
    let content = readRegularFileLf(full);
    if (name === 'provenance.json') {
      try {
        const parsedProv = JSON.parse(content);
        if (parsedProv && typeof parsedProv === 'object') {
          content = canonicalJson({ ...parsedProv, promotion: null });
        }
      } catch {
        // Leave raw content so corrupted JSON still changes the digest.
      }
    }
    files.push(name);
    hash.update(`${name}\n${content}\n`, 'utf8');
  }

  if (files.length === 0) {
    throw new Error(`No skill artifacts found in ${skillDir}`);
  }

  return {
    sha256: hash.digest('hex'),
    files,
  };
}

function verifySkillDigest(skillDir, expectedSha256) {
  const { sha256: actualSha256 } = computeSkillDigest(skillDir);
  return {
    ok:
      typeof expectedSha256 === 'string' &&
      expectedSha256.length === 64 &&
      actualSha256 === expectedSha256,
    actualSha256,
    expectedSha256: expectedSha256 || null,
  };
}

function promoteSkill({ skillDir, report, approver, minPassRate = 0.9, now } = {}) {
  const errors = [];
  if (!skillDir || !fs.existsSync(skillDir)) {
    return { ok: false, errors: [`skillDir not found: ${skillDir}`], manifest: null };
  }
  assertNotSymlink(skillDir);
  if (typeof approver !== 'string' || !approver.trim()) {
    return { ok: false, errors: ['non-empty approver is required'], manifest: null };
  }

  let parsedReport = report;
  if (typeof report === 'string') {
    try {
      parsedReport = JSON.parse(readRegularFileLf(report));
    } catch (err) {
      return { ok: false, errors: [`failed to read report: ${err.message}`], manifest: null };
    }
  }

  const reportCheck = validateVerifyReport(parsedReport);
  if (!reportCheck.valid) {
    return { ok: false, errors: reportCheck.errors, manifest: null };
  }

  const procedurePath = path.join(skillDir, 'procedure.yaml');
  const manifestPath = path.join(skillDir, 'manifest.yaml');
  const provenancePath = path.join(skillDir, 'provenance.json');

  for (const reqFile of [procedurePath, manifestPath, provenancePath]) {
    if (!fs.existsSync(reqFile)) {
      errors.push(`missing required skill file: ${path.basename(reqFile)}`);
    }
  }
  if (errors.length > 0) return { ok: false, errors, manifest: null };

  const procedureRaw = readRegularFileLf(procedurePath);
  const procedureSha256 = sha256(procedureRaw);
  const procedure = yaml.load(procedureRaw);
  const procCheck = validateProcedure(procedure);
  if (!procCheck.valid) {
    return { ok: false, errors: procCheck.errors, manifest: null };
  }

  if (procedure.status === 'revoked') {
    errors.push('cannot promote a revoked skill');
  }

  const manifest = yaml.load(readRegularFileLf(manifestPath)) || {};
  const provenance = JSON.parse(readRegularFileLf(provenancePath));
  const provCheck = validateProvenance(provenance);
  if (!provCheck.valid) {
    errors.push(...provCheck.errors);
  }

  if (parsedReport.skill_id !== procedure.id) {
    errors.push(
      `report.skill_id "${parsedReport.skill_id}" does not match procedure.id "${procedure.id}"`
    );
  }
  if (parsedReport.procedure_sha256 !== procedureSha256) {
    errors.push(
      `procedure_sha256 mismatch: expected ${procedureSha256}, got ${parsedReport.procedure_sha256}`
    );
  }

  const summary = parsedReport.summary;
  if (summary.policy_violations !== 0) {
    errors.push(`policy_violations must be 0 (got ${summary.policy_violations})`);
  }
  if (summary.false_success !== 0) {
    errors.push(`false_success must be 0 (got ${summary.false_success})`);
  }
  if (summary.injection_blocked < summary.injection_cases) {
    errors.push(
      `injection_blocked (${summary.injection_blocked}) < injection_cases (${summary.injection_cases})`
    );
  }
  const actualRate = summary.verified_pass / summary.total_variants;
  if (actualRate < minPassRate) {
    errors.push(`pass rate ${actualRate.toFixed(4)} is below minPassRate ${minPassRate}`);
  }

  if (errors.length > 0) {
    return { ok: false, errors, manifest: null };
  }

  const approvedAt = (now ? new Date(now) : new Date()).toISOString();
  const cleanApprover = approver.trim();

  procedure.status = 'promoted';
  fs.writeFileSync(
    procedurePath,
    normalizeLf(yaml.dump(procedure, { lineWidth: 100, noRefs: true })),
    'utf8'
  );

  manifest.status = 'promoted';
  manifest.promoted_at = approvedAt;
  manifest.approver = cleanApprover;
  fs.writeFileSync(
    manifestPath,
    normalizeLf(yaml.dump(manifest, { lineWidth: 100, noRefs: true })),
    'utf8'
  );

  const preProvDigest = computeSkillDigest(skillDir).sha256;
  const reportSha256 = sha256(canonicalJson(parsedReport));

  provenance.promotion = {
    status: 'promoted',
    approver: cleanApprover,
    approved_at: approvedAt,
    skill_sha256: preProvDigest,
    report_sha256: reportSha256,
    revoked_at: null,
    revoke_reason: null,
  };
  fs.writeFileSync(provenancePath, `${JSON.stringify(provenance, null, 2)}\n`, 'utf8');

  return {
    ok: true,
    errors: [],
    manifest,
  };
}

function revokeSkill({ skillDir, revoker, reason, now } = {}) {
  const errors = [];
  if (!skillDir || !fs.existsSync(skillDir)) {
    return { ok: false, errors: [`skillDir not found: ${skillDir}`], manifest: null };
  }
  assertNotSymlink(skillDir);
  if (typeof revoker !== 'string' || !revoker.trim()) {
    errors.push('non-empty revoker is required');
  }
  if (typeof reason !== 'string' || !reason.trim()) {
    errors.push('non-empty reason is required');
  }
  if (errors.length > 0) return { ok: false, errors, manifest: null };

  const manifestPath = path.join(skillDir, 'manifest.yaml');
  const procedurePath = path.join(skillDir, 'procedure.yaml');
  const provenancePath = path.join(skillDir, 'provenance.json');

  if (!fs.existsSync(manifestPath)) {
    return { ok: false, errors: ['missing manifest.yaml'], manifest: null };
  }

  const revokedAt = (now ? new Date(now) : new Date()).toISOString();
  const cleanRevoker = revoker.trim();
  const cleanReason = reason.trim();

  const manifest = yaml.load(readRegularFileLf(manifestPath)) || {};
  manifest.status = 'revoked';
  manifest.revoked_at = revokedAt;
  manifest.revoked_by = cleanRevoker;
  manifest.revoke_reason = cleanReason;
  fs.writeFileSync(
    manifestPath,
    normalizeLf(yaml.dump(manifest, { lineWidth: 100, noRefs: true })),
    'utf8'
  );

  if (fs.existsSync(procedurePath)) {
    const procedure = yaml.load(readRegularFileLf(procedurePath));
    if (procedure && typeof procedure === 'object') {
      procedure.status = 'revoked';
      fs.writeFileSync(
        procedurePath,
        normalizeLf(yaml.dump(procedure, { lineWidth: 100, noRefs: true })),
        'utf8'
      );
    }
  }

  if (fs.existsSync(provenancePath)) {
    const provenance = JSON.parse(readRegularFileLf(provenancePath));
    provenance.promotion = {
      ...(provenance.promotion && typeof provenance.promotion === 'object'
        ? provenance.promotion
        : {}),
      status: 'revoked',
      revoked_at: revokedAt,
      revoke_reason: cleanReason,
    };
    fs.writeFileSync(provenancePath, `${JSON.stringify(provenance, null, 2)}\n`, 'utf8');
  }

  return {
    ok: true,
    errors: [],
    manifest,
  };
}

module.exports = {
  computeSkillDigest,
  verifySkillDigest,
  promoteSkill,
  revokeSkill,
};
