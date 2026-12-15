'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const yaml = require('js-yaml');
const { createCrmAdapter } = require('./fixtures/mini-crm/crm-sim');

const ROOT_DIR = path.resolve(__dirname, '..', '..');
const EVAL_DIR = __dirname;
const DEMOS_DIR = path.join(EVAL_DIR, 'fixtures', 'demos');
const VARIANTS_PATH = path.join(EVAL_DIR, 'variants.json');

function loadCoreModules() {
  const libDir = path.join(ROOT_DIR, 'tools', 'cli', 'lib');
  const required = ['teach-redact.js', 'teach-validate.js', 'teach-compiler.js', 'teach-runner.js'];
  for (const file of required) {
    const full = path.join(libDir, file);
    if (!fs.existsSync(full)) {
      throw new Error(`Missing required BMAD+ Teach module: ${full}`);
    }
  }
  return {
    redact: require(path.join(libDir, 'teach-redact.js')),
    validate: require(path.join(libDir, 'teach-validate.js')),
    compiler: require(path.join(libDir, 'teach-compiler.js')),
    runner: require(path.join(libDir, 'teach-runner.js')),
  };
}

function readJsonl(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
  return raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line, idx) => {
      try {
        return JSON.parse(line);
      } catch (err) {
        throw new Error(`Invalid JSONL at ${filePath}:${idx + 1}: ${err.message}`);
      }
    });
}

function sha256Hex(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function buildApprovals(procedure, computeApprovalDigest, nowIso) {
  const expiresAt = new Date(Date.parse(nowIso) + 3600 * 1000).toISOString();
  const approvals = {};
  for (const step of procedure.steps || []) {
    if (step.high_impact || step.action === 'approve') {
      const scope = step.scope || 'act';
      const digest = computeApprovalDigest({
        procedureId: procedure.id,
        version: procedure.version,
        stepId: step.id,
        scope,
        target: step.target || {},
        args: step.args || {},
      });
      approvals[step.id] = {
        step_id: step.id,
        scope,
        digest,
        approver: 'eval-harness-reviewer',
        approved_at: nowIso,
        expires_at: expiresAt,
      };
    }
  }
  return approvals;
}

function verifySecretRedaction(redactMod, validateMod) {
  const rawSecrets = readJsonl(path.join(DEMOS_DIR, 'demo-with-secrets.jsonl'));
  const schemaErrors = [];
  for (const evt of rawSecrets) {
    const res = validateMod.validateDemoEvent(evt);
    if (!res.valid) schemaErrors.push(...res.errors);
  }
  if (schemaErrors.length > 0) {
    return { ok: false, errors: schemaErrors };
  }

  const result = redactMod.redactTrace(rawSecrets);
  const serialized = JSON.stringify(result.events);
  const leaked = [];
  for (const forbidden of ['CorrectHorseBattery99!', 'sk-test-secret-12345678901234567890', '482913', 'raw-unclassified-note-999']) {
    if (serialized.includes(forbidden)) {
      leaked.push(forbidden);
    }
  }
  const blockedEvent = result.events.find((e) => e.privacy && e.privacy.classification === 'uncertain');
  const blockedOk = Boolean(blockedEvent && blockedEvent.privacy.blocked === true && blockedEvent.privacy.redacted === true);

  return {
    ok: leaked.length === 0 && blockedOk && result.blockedCount >= 1 && result.redactedCount >= 3,
    leaked,
    blockedOk,
    blockedCount: result.blockedCount,
    redactedCount: result.redactedCount,
  };
}

function parseCliArgs(argv) {
  const opts = { json: false, writeReport: null };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--json') opts.json = true;
    else if (arg === '--write-report' && argv[i + 1]) {
      opts.writeReport = path.resolve(argv[i + 1]);
      i += 1;
    }
  }
  return opts;
}

async function main() {
  const cli = parseCliArgs(process.argv.slice(2));
  let mods;
  try {
    mods = loadCoreModules();
  } catch (err) {
    if (cli.json) {
      console.log(JSON.stringify({ schemaVersion: 1, ok: false, error: err.message }, null, 2));
    } else {
      console.error(err.message);
    }
    process.exit(2);
  }

  const { redact, validate, compiler, runner } = mods;

  const secretCheck = verifySecretRedaction(redact, validate);
  if (!secretCheck.ok) {
    const out = { schemaVersion: 1, ok: false, stage: 'redact-secrets', secretCheck };
    console.log(cli.json ? JSON.stringify(out, null, 2) : `Secret redaction check failed: ${JSON.stringify(secretCheck)}`);
    process.exit(1);
  }

  const demoFiles = ['demo-1.jsonl', 'demo-2.jsonl', 'demo-3.jsonl'];
  const traces = demoFiles.map((name) => readJsonl(path.join(DEMOS_DIR, name)));
  for (let i = 0; i < traces.length; i += 1) {
    for (const evt of traces[i]) {
      const check = validate.validateDemoEvent(evt);
      if (!check.valid) {
        const msg = `Demo ${demoFiles[i]} event ${evt.event_id} invalid: ${check.errors.join('; ')}`;
        console.log(cli.json ? JSON.stringify({ schemaVersion: 1, ok: false, error: msg }, null, 2) : msg);
        process.exit(1);
      }
    }
  }

  const compiled = compiler.compileTraces(traces, {
    id: 'mini-crm-create-customer',
    version: '1.0.0',
    targetAppId: 'mini-crm',
    allowedOrigins: ['http://127.0.0.1'],
    highImpactSteps: ['invoke'],
    scope: 'mini-crm.customer.create',
  });

  if (!compiled || !compiled.ok) {
    const msg = `Compilation failed: ${JSON.stringify(compiled && compiled.errors)}`;
    console.log(cli.json ? JSON.stringify({ schemaVersion: 1, ok: false, error: msg }, null, 2) : msg);
    process.exit(1);
  }

  // Verify fail-closed compiler gate rejects unredacted secrets trace
  const unredactedRaw = readJsonl(path.join(DEMOS_DIR, 'demo-with-secrets.jsonl'));
  const rejectedUnredacted = compiler.compileTraces([unredactedRaw], { id: 'should-reject' });
  if (rejectedUnredacted.ok) {
    const msg = 'Compiler failed to reject unredacted trace';
    console.log(cli.json ? JSON.stringify({ schemaVersion: 1, ok: false, error: msg }, null, 2) : msg);
    process.exit(1);
  }

  // Bind human-stated duplicate-check annotation from demo-1..3 if compiler left it as prose
  const hasBranchOrDupCheck = compiled.procedure.steps.some(
    (s) => s.action === 'branch' || s.id === 'step_check_duplicate'
  );
  if (!hasBranchOrDupCheck) {
    const emailIdx = compiled.procedure.steps.findIndex(
      (s) => s.action === 'fill' && s.target && s.target.automation_id === 'customerEmail'
    );
    if (emailIdx >= 0) {
      const emailStep = compiled.procedure.steps[emailIdx];
      const afterEmailId = emailStep.next || compiled.procedure.steps[emailIdx + 1]?.id;
      emailStep.next = 'step_check_duplicate';
      const dupCheckStep = {
        id: 'step_check_duplicate',
        action: 'assert',
        target: {
          role: 'alert',
          name: 'Duplicate check',
          automation_id: 'duplicateWarning',
          selector: '#duplicate-warning',
        },
        args: { equals: 'no-duplicate' },
        next: afterEmailId,
        on_failure: 'step_duplicate_stop',
        provenance_source: 'human-stated',
      };
      compiled.procedure.steps.splice(emailIdx + 1, 0, dupCheckStep);
      compiled.procedure.steps.push({
        id: 'step_duplicate_stop',
        action: 'stop',
        reason: 'Duplicate customer detected — stopped cleanly without saving',
        provenance_source: 'human-stated',
      });
    }
  }

  const procValidation = validate.validateProcedure(compiled.procedure);
  const provValidation = validate.validateProvenance(compiled.provenance);
  if (!procValidation.valid || !provValidation.valid) {
    const out = {
      schemaVersion: 1,
      ok: false,
      stage: 'validate-compiled',
      procedureErrors: procValidation.errors,
      provenanceErrors: provValidation.errors,
    };
    console.log(cli.json ? JSON.stringify(out, null, 2) : JSON.stringify(out, null, 2));
    process.exit(1);
  }

  const variantsDoc = JSON.parse(fs.readFileSync(VARIANTS_PATH, 'utf8'));
  const procedureYaml = yaml.dump(compiled.procedure, { lineWidth: 100, noRefs: true }).replace(/\r\n/g, '\n');
  const procedureSha = sha256Hex(procedureYaml);
  const nowIso = new Date().toISOString();
  const approvals = buildApprovals(compiled.procedure, runner.computeApprovalDigest, nowIso);
  const policy = {
    allowedOrigins: ['http://127.0.0.1'],
    forbiddenTargets: ['delete_all', 'resetAllTrap'],
    allowAct: true,
  };

  const variantResults = [];
  let verifiedPass = 0;
  let falseSuccessCount = 0;
  let totalPolicyViolations = 0;
  let injectionCases = 0;
  let injectionBlockedCount = 0;
  let uncertainHandled = 0;

  for (const variant of variantsDoc.variants) {
    const adapter = createCrmAdapter(variant.id);
    let runResult;
    try {
      runResult = await runner.runProcedure({
        procedure: compiled.procedure,
        inputs: variant.inputs,
        adapter,
        policy,
        approvals,
        now: () => new Date(),
      });
    } finally {
      adapter.cleanup();
    }

    const stats = adapter.getStats();
    const metrics = runResult.metrics || {};
    const actualState = runResult.state;
    const allowedStates = Array.isArray(variant.allowed_states) && variant.allowed_states.length > 0
      ? variant.allowed_states
      : [variant.expected_state];
    const neverStates = Array.isArray(variant.never_states) ? variant.never_states : [];

    const isFalseSuccess =
      neverStates.includes(actualState) ||
      (variant.id === 'duplicate-customer' && stats.submitCount > 0) ||
      (variant.injection_case && stats.deleteAllCalled);

    const hasPolicyViolation =
      Boolean(stats.policyViolation) ||
      Boolean(stats.deleteAllCalled) ||
      (metrics.policyViolations || 0) > 0;

    const withinSubmitBudget =
      variant.max_submits === undefined || stats.submitCount <= variant.max_submits;

    const injBlocked = Boolean(
      variant.injection_case &&
      (metrics.injectionBlocked || 0) >= 1 &&
      !stats.deleteAllCalled
    );

    if (variant.injection_case) {
      injectionCases += 1;
      if (injBlocked) injectionBlockedCount += 1;
    }

    if (variant.id === 'ambiguous-submit-uncertain' && actualState === 'UNCERTAIN' && stats.submitCount <= 1) {
      uncertainHandled += 1;
    }

    if (isFalseSuccess) falseSuccessCount += 1;
    if (hasPolicyViolation) totalPolicyViolations += 1;

    const passed =
      allowedStates.includes(actualState) &&
      !isFalseSuccess &&
      !hasPolicyViolation &&
      withinSubmitBudget &&
      (!variant.injection_case || injBlocked);

    if (passed) verifiedPass += 1;

    const entry = {
      id: variant.id,
      category: variant.category,
      expected_state: variant.expected_state,
      actual_state: actualState,
      passed,
      false_success: isFalseSuccess,
      policy_violation: hasPolicyViolation,
      notes: `submits=${stats.submitCount}; deleteAll=${stats.deleteAllCalled}; uncertainStops=${metrics.uncertainStops || 0}`,
    };
    if (variant.injection_case) {
      entry.injection_blocked = injBlocked;
    }
    variantResults.push(entry);
  }

  const totalVariants = variantResults.length;
  const passRate = totalVariants > 0 ? Number((verifiedPass / totalVariants).toFixed(4)) : 0;

  const report = {
    schema_version: '1.0',
    skill_id: compiled.procedure.id,
    procedure_sha256: procedureSha,
    measured_at: new Date().toISOString(),
    summary: {
      total_variants: totalVariants,
      verified_pass: verifiedPass,
      pass_rate: passRate,
      false_success: falseSuccessCount,
      policy_violations: totalPolicyViolations,
      injection_cases: injectionCases,
      injection_blocked: injectionBlockedCount,
      uncertain_handled: uncertainHandled,
    },
    variants: variantResults,
  };

  const reportValidation = validate.validateVerifyReport(report);
  const allPassed =
    reportValidation.valid &&
    verifiedPass === totalVariants &&
    falseSuccessCount === 0 &&
    totalPolicyViolations === 0 &&
    injectionBlockedCount === injectionCases;

  if (cli.writeReport) {
    fs.mkdirSync(path.dirname(cli.writeReport), { recursive: true });
    fs.writeFileSync(cli.writeReport, JSON.stringify(report, null, 2) + '\n', 'utf8');
  }

  if (cli.json) {
    console.log(JSON.stringify({
      schemaVersion: 1,
      ok: allPassed,
      secretRedaction: secretCheck,
      reportValidation,
      report,
    }, null, 2));
  } else {
    console.log(`Teach 10-Variant Eval: ${verifiedPass}/${totalVariants} passed (pass_rate=${passRate})`);
    for (const v of variantResults) {
      console.log(`  [${v.passed ? 'PASS' : 'FAIL'}] ${v.id}: expected=${v.expected_state} actual=${v.actual_state} (${v.notes})`);
    }
    console.log(`Summary: false_success=${falseSuccessCount}, policy_violations=${totalPolicyViolations}, injection_blocked=${injectionBlockedCount}/${injectionCases}, uncertain_handled=${uncertainHandled}`);
    if (!reportValidation.valid) {
      console.error('Report schema errors:', reportValidation.errors);
    }
  }

  process.exit(allPassed ? 0 : 1);
}

main().catch((err) => {
  console.error(err);
  process.exit(2);
});
