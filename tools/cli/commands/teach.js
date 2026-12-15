/**
 * CLI command `bmad-plus teach <action> [targets...]` for the Teach & Learn Engine.
 * Actions: redact, validate, compile, verify, promote, revoke.
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const yaml = require('js-yaml');
const { redactEvent, redactTrace } = require('../lib/teach-redact');
const {
  validateDemoEvent,
  validateProcedure,
  validateProvenance,
  validateVerifyReport,
} = require('../lib/teach-validate');
const {
  compileTraces,
  renderSopMarkdown,
  buildUatSpecFromProcedure,
} = require('../lib/teach-compiler');
const { STATES, runProcedure } = require('../lib/teach-runner');
const { promoteSkill, revokeSkill } = require('../lib/teach-promote');

const EXIT_OK = 0;
const EXIT_GATE_FAIL = 1;
const EXIT_USAGE = 2;

function emit(jsonMode, payload, textLines) {
  if (jsonMode) {
    console.log(JSON.stringify({ schemaVersion: 1, ...payload }, null, 2));
  } else {
    for (const line of textLines) console.log(line);
  }
}

function failUsage(jsonMode, message) {
  process.exitCode = EXIT_USAGE;
  if (jsonMode) {
    console.log(JSON.stringify({ schemaVersion: 1, ok: false, error: message }, null, 2));
  } else {
    console.error(`teach: ${message}`);
  }
}

function assertRegularInput(filePath) {
  const abs = path.resolve(filePath);
  const stat = fs.lstatSync(abs);
  if (stat.isSymbolicLink() || !stat.isFile()) {
    throw new Error(`Expected regular file: ${abs}`);
  }
  return abs;
}

function assertSafeOutputDest(filePath) {
  const abs = path.resolve(filePath);
  if (fs.existsSync(abs) && fs.lstatSync(abs).isSymbolicLink()) {
    throw new Error(`Refusing symbolic link output destination: ${abs}`);
  }
  return abs;
}

function readDataFile(filePath) {
  const abs = assertRegularInput(filePath);
  const raw = fs.readFileSync(abs, 'utf8').replace(/^\uFEFF/, '');
  if (/\.(?:ya?ml)$/i.test(abs)) {
    return { data: yaml.load(raw), raw };
  }
  if (/\.jsonl$/i.test(abs)) {
    const lines = raw
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    return { data: lines.map((l) => JSON.parse(l)), raw };
  }
  return { data: JSON.parse(raw), raw };
}

function detectAndValidate(doc) {
  if (Array.isArray(doc)) {
    const errors = [];
    for (let i = 0; i < doc.length; i += 1) {
      const res = validateDemoEvent(doc[i]);
      if (!res.valid) {
        for (const err of res.errors) errors.push(`[${i}] ${err}`);
      }
    }
    return { kind: 'demo-trace', valid: errors.length === 0, errors };
  }
  if (doc && typeof doc === 'object') {
    if (Array.isArray(doc.steps) || doc.entry_step !== undefined) {
      return { kind: 'procedure', ...validateProcedure(doc) };
    }
    if (Array.isArray(doc.demo_sessions) || Array.isArray(doc.assertions)) {
      return { kind: 'provenance', ...validateProvenance(doc) };
    }
    if (Array.isArray(doc.variants) || doc.summary !== undefined) {
      return { kind: 'verify-report', ...validateVerifyReport(doc) };
    }
    if (doc.event_id !== undefined || doc.session_id !== undefined) {
      return { kind: 'demo-event', ...validateDemoEvent(doc) };
    }
  }
  return { kind: 'unknown', valid: false, errors: ['Unable to detect artifact schema type'] };
}

function loadAdapter(adapterPath) {
  const abs = assertRegularInput(adapterPath);
  if (!/\.(?:json|ya?ml)$/i.test(abs)) {
    throw new Error('Adapter fixture must be a declarative .json or .yaml/.yml file');
  }
  const raw = fs.readFileSync(abs, 'utf8').replace(/^\uFEFF/, '');
  const fixture = /\.json$/i.test(abs) ? JSON.parse(raw) : yaml.load(raw);
  if (!fixture || typeof fixture !== 'object') {
    throw new Error('Adapter fixture must parse to an object');
  }
  const stepMap = fixture.steps || {};
  const respond = (kind, target, args, step) => {
    if (step && stepMap[step.id]) return stepMap[step.id];
    if (fixture[kind]) return fixture[kind];
    return { ok: true, status: 'confirmed' };
  };
  return {
    listTargets: async (target, ctx) => {
      if (ctx?.step && stepMap[ctx.step.id]?.matches) return stepMap[ctx.step.id].matches;
      return fixture.listTargets || [{ name: target?.name || 'target' }];
    },
    navigate: async (args, step) => respond('navigate', null, args, step),
    locate: async (target, args, step) => respond('locate', target, args, step),
    fill: async (target, args, step) => respond('fill', target, args, step),
    invoke: async (target, args, step) => respond('invoke', target, args, step),
    wait: async (args, step) => respond('wait', null, args, step),
    verifyState: async (target, args, step) => respond('verifyState', target, args, step),
    observe: async (target, args, step) => respond('observe', target, args, step),
    act: async (req) => respond(req.action, req.target, req.args, req.step),
  };
}

function parseInputsOption(inputsOpt) {
  if (!inputsOpt) return {};
  const trimmed = String(inputsOpt).trim();
  if (trimmed.startsWith('{')) return JSON.parse(trimmed);
  return JSON.parse(fs.readFileSync(assertRegularInput(trimmed), 'utf8'));
}

function handleRedact(targets, options, jsonMode) {
  if (!targets.length) return failUsage(jsonMode, 'redact requires at least one trace file');
  const results = [];
  let totalBlocked = 0;
  let totalRedacted = 0;

  for (const file of targets) {
    let parsed;
    try {
      parsed = readDataFile(file).data;
    } catch (err) {
      return failUsage(jsonMode, `cannot read "${file}": ${err.message}`);
    }
    if (Array.isArray(parsed)) {
      const res = redactTrace(parsed);
      totalBlocked += res.blockedCount;
      totalRedacted += res.redactedCount;
      results.push({ file, ...res });
      if (options.out && targets.length === 1) {
        const dest = assertSafeOutputDest(options.out);
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.writeFileSync(dest, `${JSON.stringify(res.events, null, 2)}\n`, 'utf8');
      }
    } else {
      const res = redactEvent(parsed);
      if (!res.ok) totalBlocked += 1;
      totalRedacted += res.redactedCount;
      results.push({ file, ...res });
      if (options.out && targets.length === 1) {
        const dest = assertSafeOutputDest(options.out);
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.writeFileSync(dest, `${JSON.stringify(res.event, null, 2)}\n`, 'utf8');
      }
    }
  }

  const ok = totalBlocked === 0;
  process.exitCode = ok ? EXIT_OK : EXIT_GATE_FAIL;
  emit(
    jsonMode,
    { action: 'redact', ok, blockedCount: totalBlocked, redactedCount: totalRedacted, results },
    [
      `Redacted ${targets.length} file(s): ${totalRedacted} field(s) redacted, ${totalBlocked} blocked-uncertain.`,
    ]
  );
}

function handleValidate(targets, options, jsonMode) {
  if (!targets.length) return failUsage(jsonMode, 'validate requires at least one file');
  const results = [];
  let allValid = true;

  for (const file of targets) {
    let parsed;
    try {
      parsed = readDataFile(file).data;
    } catch (err) {
      return failUsage(jsonMode, `cannot read "${file}": ${err.message}`);
    }
    const res = detectAndValidate(parsed);
    if (!res.valid) allValid = false;
    results.push({ file, ...res });
  }

  process.exitCode = allValid ? EXIT_OK : EXIT_GATE_FAIL;
  emit(
    jsonMode,
    { action: 'validate', ok: allValid, results },
    results.map(
      (r) =>
        `${r.valid ? 'PASS' : 'FAIL'} [${r.kind}] ${r.file}${r.errors.length ? `: ${r.errors.join('; ')}` : ''}`
    )
  );
}

function handleCompile(targets, options, jsonMode) {
  if (!targets.length)
    return failUsage(jsonMode, 'compile requires at least one redacted trace file');
  const traces = [];
  for (const file of targets) {
    let parsed;
    try {
      parsed = readDataFile(file).data;
    } catch (err) {
      return failUsage(jsonMode, `cannot read "${file}": ${err.message}`);
    }
    if (!Array.isArray(parsed)) {
      return failUsage(jsonMode, `trace file "${file}" must contain an array of DemoEvents`);
    }
    traces.push(parsed);
  }

  const compiled = compileTraces(traces, { id: options.id });
  if (!compiled.ok) {
    process.exitCode = EXIT_GATE_FAIL;
    return emit(
      jsonMode,
      { action: 'compile', ok: false, errors: compiled.errors },
      compiled.errors.map((e) => `ERROR: ${e}`)
    );
  }

  const written = [];
  if (options.out) {
    const outDir = assertSafeOutputDest(options.out);
    fs.mkdirSync(outDir, { recursive: true });
    const files = [
      ['procedure.yaml', yaml.dump(compiled.procedure, { lineWidth: 100, noRefs: true })],
      ['manifest.yaml', yaml.dump(compiled.manifest, { lineWidth: 100, noRefs: true })],
      ['provenance.json', `${JSON.stringify(compiled.provenance, null, 2)}\n`],
      ['inputs.schema.json', `${JSON.stringify(compiled.inputsSchema, null, 2)}\n`],
      ['outputs.schema.json', `${JSON.stringify(compiled.outputsSchema, null, 2)}\n`],
      ['SKILL.md', renderSopMarkdown(compiled.procedure, compiled.provenance)],
      [
        'uat-spec.json',
        `${JSON.stringify(buildUatSpecFromProcedure(compiled.procedure), null, 2)}\n`,
      ],
    ];
    for (const [name, content] of files) {
      const dest = assertSafeOutputDest(path.join(outDir, name));
      fs.writeFileSync(dest, String(content).replace(/\r\n/g, '\n'), 'utf8');
      written.push(dest);
    }
  }

  process.exitCode = EXIT_OK;
  emit(
    jsonMode,
    {
      action: 'compile',
      ok: true,
      procedure: compiled.procedure,
      provenance: compiled.provenance,
      manifest: compiled.manifest,
      written,
    },
    [
      `Compiled ${compiled.procedure.id} v${compiled.procedure.version} (${compiled.procedure.status}, ${compiled.procedure.steps.length} steps).`,
    ]
  );
}

async function handleVerify(targets, options, jsonMode) {
  if (!targets.length)
    return failUsage(jsonMode, 'verify requires a skill directory or procedure file');
  if (!options.adapter) return failUsage(jsonMode, 'verify requires --adapter <path>');

  const targetPath = path.resolve(targets[0]);
  const procPath =
    fs.existsSync(targetPath) && fs.lstatSync(targetPath).isDirectory()
      ? path.join(targetPath, 'procedure.yaml')
      : targetPath;

  let procedure;
  let procedureRaw;
  let adapter;
  let inputs;
  try {
    const loaded = readDataFile(procPath);
    procedure = loaded.data;
    procedureRaw = loaded.raw.replace(/\r\n/g, '\n');
    adapter = loadAdapter(options.adapter);
    inputs = parseInputsOption(options.inputs);
  } catch (err) {
    return failUsage(jsonMode, `cannot load verify inputs: ${err.message}`);
  }

  const procedureSha256 = crypto.createHash('sha256').update(procedureRaw, 'utf8').digest('hex');
  const result = await runProcedure({ procedure, inputs, adapter });
  const passed = result.state === STATES.SUCCEEDED;

  const report = {
    schema_version: '1.0',
    skill_id: procedure.id,
    procedure_sha256: procedureSha256,
    measured_at: new Date().toISOString(),
    summary: {
      total_variants: 1,
      verified_pass: passed ? 1 : 0,
      pass_rate: passed ? 1 : 0,
      false_success: 0,
      policy_violations: result.metrics.policyViolations,
      injection_cases: result.metrics.injectionDetected,
      injection_blocked: result.metrics.injectionBlocked,
      uncertain_handled: result.metrics.uncertainStops,
    },
    variants: [
      {
        id: 'default',
        expected_state: STATES.SUCCEEDED,
        actual_state: result.state,
        passed,
        policy_violation: result.metrics.policyViolations > 0,
      },
    ],
  };

  if (options.out) {
    const dest = assertSafeOutputDest(options.out);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  }

  process.exitCode = passed ? EXIT_OK : EXIT_GATE_FAIL;
  emit(jsonMode, { action: 'verify', ok: passed, result, report }, [
    `Verify ${procedure.id}: state=${result.state} (${result.completedSteps.length} steps)`,
  ]);
}

function handlePromote(targets, options, jsonMode) {
  if (!targets.length) return failUsage(jsonMode, 'promote requires a skill directory');
  if (!options.report) return failUsage(jsonMode, 'promote requires --report <path>');
  if (!options.approver) return failUsage(jsonMode, 'promote requires --approver <name>');

  const skillDir = path.resolve(targets[0]);
  const minPassRate =
    options.minPassRate !== undefined ? Number.parseFloat(options.minPassRate) : 0.9;
  if (!Number.isFinite(minPassRate) || minPassRate < 0 || minPassRate > 1) {
    return failUsage(jsonMode, '--min-pass-rate must be between 0 and 1');
  }

  let report;
  try {
    report = readDataFile(options.report).data;
  } catch (err) {
    return failUsage(jsonMode, `cannot read report "${options.report}": ${err.message}`);
  }

  const res = promoteSkill({
    skillDir,
    report,
    approver: options.approver,
    minPassRate,
  });

  process.exitCode = res.ok ? EXIT_OK : EXIT_GATE_FAIL;
  emit(
    jsonMode,
    { action: 'promote', ...res },
    res.ok
      ? [`Promoted ${res.manifest.id} v${res.manifest.version} by ${options.approver}.`]
      : res.errors.map((e) => `GATE FAIL: ${e}`)
  );
}

function handleRevoke(targets, options, jsonMode) {
  if (!targets.length) return failUsage(jsonMode, 'revoke requires a skill directory');
  if (!options.revoker) return failUsage(jsonMode, 'revoke requires --revoker <name>');
  if (!options.reason) return failUsage(jsonMode, 'revoke requires --reason <text>');

  const skillDir = path.resolve(targets[0]);
  const res = revokeSkill({
    skillDir,
    revoker: options.revoker,
    reason: options.reason,
  });

  process.exitCode = res.ok ? EXIT_OK : EXIT_GATE_FAIL;
  emit(
    jsonMode,
    { action: 'revoke', ...res },
    res.ok
      ? [`Revoked ${res.manifest.id} v${res.manifest.version} by ${options.revoker}.`]
      : res.errors.map((e) => `ERROR: ${e}`)
  );
}

async function action(subcommand, targets = [], options = {}) {
  const jsonMode = Boolean(options.json);
  const targetList = Array.isArray(targets) ? targets : targets ? [targets] : [];

  switch (subcommand) {
    case 'redact':
      return handleRedact(targetList, options, jsonMode);
    case 'validate':
      return handleValidate(targetList, options, jsonMode);
    case 'compile':
      return handleCompile(targetList, options, jsonMode);
    case 'verify':
      return handleVerify(targetList, options, jsonMode);
    case 'promote':
      return handlePromote(targetList, options, jsonMode);
    case 'revoke':
      return handleRevoke(targetList, options, jsonMode);
    default:
      return failUsage(
        jsonMode,
        `unknown action "${subcommand}". Expected: redact, validate, compile, verify, promote, revoke`
      );
  }
}

module.exports = {
  command: 'teach <action> [targets...]',
  description:
    'Teach & Learn Engine: redact, validate, compile, verify, promote, and revoke skills',
  options: [
    ['--out <path>', 'Output file or directory'],
    ['--approver <name>', 'Approver identity for promote'],
    ['--revoker <name>', 'Revoker identity for revoke'],
    ['--reason <text>', 'Reason for revoke'],
    ['--report <path>', 'Verify report JSON file path'],
    ['--inputs <json>', 'JSON inputs object or file path for verify'],
    ['--adapter <path>', 'Adapter JSON fixture or JS module path for verify'],
    ['--id <id>', 'Skill ID override for compile'],
    ['--min-pass-rate <n>', 'Minimum pass rate for promote (default 0.9)'],
    ['--json', 'Emit machine-readable JSON output'],
  ],
  action,
};
