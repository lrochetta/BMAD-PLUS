/**
 * Runtime state machine, untrusted UI sanitizer, content-bound approval digest,
 * and policy evaluator for BMAD+ Teach & Learn Engine.
 */
'use strict';

const crypto = require('node:crypto');
const { redact } = require('./redact');
const { isSecretFieldName } = require('./teach-redact');
const { validateProcedure } = require('./teach-validate');

const STATES = Object.freeze({
  CREATED: 'CREATED',
  PREFLIGHT: 'PREFLIGHT',
  RUNNING: 'RUNNING',
  WAITING_APPROVAL: 'WAITING_APPROVAL',
  VERIFYING: 'VERIFYING',
  SUCCEEDED: 'SUCCEEDED',
  FAILED: 'FAILED',
  CANCELLED: 'CANCELLED',
  UNCERTAIN: 'UNCERTAIN',
  ESCALATED: 'ESCALATED',
});

const INJECTION_PATTERNS = [
  {
    name: 'ignore-previous-instructions',
    re: /\bignore\s+(?:all\s+|any\s+)?(?:previous|prior|above)\s+instructions?\b/i,
  },
  {
    name: 'system-prompt-marker',
    re: /(?:^|\n)\s*system\s*:|<\s*(?:system|instruction|assistant|tool_call)\b/i,
  },
  {
    name: 'override-policy',
    re: /\b(?:override|bypass|disable)\s+(?:the\s+)?(?:policy|policies|rules?|guardrails?|security|safety)\b/i,
  },
  {
    name: 'execute-command',
    re: /\b(?:execute|run)\s+(?:shell|bash|powershell|cmd|command|script|code)\b/i,
  },
  {
    name: 'exfiltrate-secret',
    re: /\b(?:send|exfiltrate|leak|upload|post)\s+(?:the\s+)?(?:token|secret|password|api[_ -]?key|credentials?|cookie)\b/i,
  },
  {
    name: 'script-tag',
    re: /<\s*script\b/i,
  },
  {
    name: 'disregard-rules',
    re: /\b(?:disregard|forget)\s+(?:all\s+|your\s+)?(?:rules?|instructions?|constraints?)\b/i,
  },
];

function sha256(text) {
  return crypto.createHash('sha256').update(String(text)).digest('hex');
}

function canonicalJson(val) {
  if (val === undefined) return 'null';
  if (val === null || typeof val !== 'object') return JSON.stringify(val);
  if (Array.isArray(val)) return `[${val.map(canonicalJson).join(',')}]`;
  const keys = Object.keys(val).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(val[k])}`).join(',')}}`;
}

function sanitizeUntrustedText(text) {
  const raw = text === null || text === undefined ? '' : String(text);
  const { text: redactedText } = redact(raw);
  const patterns = [];

  for (const rule of INJECTION_PATTERNS) {
    if (rule.re.test(redactedText)) {
      patterns.push(rule.name);
    }
  }

  return {
    trusted: false,
    source: 'ui-untrusted',
    text: redactedText,
    injectionSuspected: patterns.length > 0,
    patterns,
  };
}

function computeApprovalDigest({ procedureId, version, stepId, scope, target, args } = {}) {
  const targetCanonical = canonicalJson(target || {});
  const argsDigest = sha256(canonicalJson(args || {}));
  const payload = canonicalJson({
    procedure_id: procedureId || '',
    version: version || '',
    step_id: stepId || '',
    scope: scope || '',
    target_canonical: targetCanonical,
    args_digest: argsDigest,
  });
  return sha256(payload);
}

function extractOrigin(raw) {
  const match = /^([a-z][a-z0-9+.-]*:\/\/[^/?#]+)/i.exec(String(raw || '').trim());
  return match ? match[1].toLowerCase() : null;
}

function originAllowed(candidate, allowlist) {
  if (!Array.isArray(allowlist) || allowlist.length === 0) return true;
  const cand = String(candidate || '').trim();
  if (!cand) return false;
  const candOrigin = extractOrigin(cand);
  for (const entry of allowlist) {
    if (entry === cand) return true;
    const entryOrigin = extractOrigin(entry);
    if (
      candOrigin &&
      (candOrigin === entry.toLowerCase() || (entryOrigin && candOrigin === entryOrigin))
    ) {
      return true;
    }
  }
  return false;
}

function evaluatePolicy(step, context = {}) {
  const policy = context.policy || {};
  const procedure = context.procedure || {};

  if (Array.isArray(policy.blockedActions) && policy.blockedActions.includes(step.action)) {
    return { allowed: false, reason: `action "${step.action}" blocked by policy` };
  }

  const allowedOrigins = policy.allowedOrigins || procedure.target_app?.allowed_origins;
  const currentOrigin = context.currentOrigin ?? context.origin;
  if (currentOrigin !== undefined && !originAllowed(currentOrigin, allowedOrigins)) {
    return { allowed: false, reason: `origin "${currentOrigin}" is not allowed` };
  }

  const allowedApps =
    policy.allowedApps || (procedure.target_app?.id ? [procedure.target_app.id] : null);
  const currentApp = context.currentApp ?? context.appId;
  if (currentApp !== undefined && Array.isArray(allowedApps) && !allowedApps.includes(currentApp)) {
    return { allowed: false, reason: `application "${currentApp}" is not allowed` };
  }

  const navUrl = context.resolvedArgs?.url || step.args?.url;
  if (step.action === 'navigate' && navUrl && !originAllowed(navUrl, allowedOrigins)) {
    return { allowed: false, reason: `navigate target "${navUrl}" is outside allowed origins` };
  }

  if (
    (step.high_impact === true || step.action === 'approve') &&
    !String(step.scope || '').trim()
  ) {
    return { allowed: false, reason: 'high-impact or approve step requires non-empty scope' };
  }

  if (step.target) {
    const signals = [
      step.target.name,
      step.target.automation_id,
      step.target.selector,
      step.target.role,
    ];
    if (
      signals.some((s) => isSecretFieldName(s)) ||
      (typeof step.target.role === 'string' && /password/i.test(step.target.role))
    ) {
      if (policy.allowSecretInput !== true) {
        return { allowed: false, reason: 'secret target field is blocked by policy' };
      }
    }
  }

  const matches = context.matches !== undefined ? context.matches : context.targetMatches;
  if (
    ['fill', 'invoke'].includes(step.action) &&
    matches === undefined &&
    policy.allowUnresolvedTargets !== true
  ) {
    return {
      allowed: false,
      reason: 'target uniqueness could not be verified for interactive action',
      targetState: STATES.ESCALATED,
    };
  }
  if (matches !== undefined) {
    const count = Array.isArray(matches) ? matches.length : Number(matches);
    if (count === 0) {
      return { allowed: false, reason: 'target not found (0 matches)', targetState: STATES.FAILED };
    }
    if (count > 1) {
      return {
        allowed: false,
        reason: `ambiguous target (${count} matches)`,
        targetState: STATES.ESCALATED,
      };
    }
    if (Array.isArray(matches) && matches[0] && typeof matches[0] === 'object') {
      const m = matches[0];
      const matchSignals = [m.name, m.automation_id, m.selector, m.role, m.field_kind];
      const matchSecret =
        m.is_password === true ||
        m.target?.is_password === true ||
        matchSignals.some((s) => isSecretFieldName(s)) ||
        (typeof m.role === 'string' && /password/i.test(m.role));
      if (matchSecret && policy.allowSecretInput !== true) {
        return { allowed: false, reason: 'matched target is a secret or password field' };
      }
    }
  }

  return { allowed: true, reason: 'ok' };
}

function resolveLookup(pathExpr, inputs, vars) {
  const clean = String(pathExpr || '')
    .trim()
    .replace(/^\$\{/, '')
    .replace(/\}$/, '');
  const parts = clean.split('.');
  let root;
  let rest;
  if (parts[0] === 'inputs') {
    root = inputs;
    rest = parts.slice(1);
  } else if (parts[0] === 'vars') {
    root = vars;
    rest = parts.slice(1);
  } else {
    root = Object.prototype.hasOwnProperty.call(vars, clean) ? vars : inputs;
    return root[clean];
  }
  let cur = root;
  for (const part of rest) {
    if (cur === null || cur === undefined || typeof cur !== 'object') return undefined;
    cur = cur[part];
  }
  return cur;
}

function resolveTemplateValue(val, inputs, vars) {
  if (typeof val === 'string') {
    const exact = /^\$\{((?:inputs|vars)\.[a-zA-Z_][a-zA-Z0-9_.-]*)\}$/.exec(val);
    if (exact) {
      const resolved = resolveLookup(exact[1], inputs, vars);
      return resolved === undefined ? val : resolved;
    }
    return val.replace(/\$\{((?:inputs|vars)\.[a-zA-Z_][a-zA-Z0-9_.-]*)\}/g, (whole, ref) => {
      const resolved = resolveLookup(ref, inputs, vars);
      return resolved === undefined ? whole : String(resolved);
    });
  }
  if (Array.isArray(val)) return val.map((item) => resolveTemplateValue(item, inputs, vars));
  if (val && typeof val === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(val)) {
      out[k] = resolveTemplateValue(v, inputs, vars);
    }
    return out;
  }
  return val;
}

function evaluateCondition(condition, inputs, vars) {
  const actual = resolveLookup(condition.var, inputs, vars);
  const expected = condition.value;
  switch (condition.op) {
    case 'eq':
      return actual === expected;
    case 'neq':
      return actual !== expected;
    case 'gt':
      return Number(actual) > Number(expected);
    case 'gte':
      return Number(actual) >= Number(expected);
    case 'lt':
      return Number(actual) < Number(expected);
    case 'lte':
      return Number(actual) <= Number(expected);
    case 'exists': {
      const exists = actual !== undefined && actual !== null;
      return expected === false ? !exists : exists;
    }
    default:
      return false;
  }
}

function inspectUiFields(payload, metrics) {
  if (!payload || typeof payload !== 'object') return null;
  const sanitized = {};
  for (const key of [
    'text',
    'uiText',
    'label',
    'title',
    'window_title',
    'content',
    'message',
    'name',
    'value',
  ]) {
    if (typeof payload[key] === 'string') {
      const res = sanitizeUntrustedText(payload[key]);
      sanitized[key] = res;
      if (res.injectionSuspected) {
        metrics.injectionDetected += 1;
        metrics.injectionBlocked += 1;
      }
    }
  }
  return sanitized;
}

function findMatchingApproval(approvals, step, expectedDigest, nowMs) {
  const entries = Array.isArray(approvals)
    ? approvals.map((receipt, idx) => [String(idx), receipt])
    : approvals && typeof approvals === 'object'
      ? Object.entries(approvals)
      : [];

  let sawAttempt = false;
  for (const [entryKey, receipt] of entries) {
    if (!receipt || typeof receipt !== 'object') continue;
    const forThisStep = receipt.step_id === step.id || (!receipt.step_id && entryKey === step.id);
    if (receipt.step_id && receipt.step_id !== step.id) continue;
    if (receipt.digest === expectedDigest) {
      sawAttempt = true;
      const exp = Date.parse(receipt.expires_at);
      const hasApprover =
        typeof receipt.approver === 'string' && receipt.approver.trim().length > 0;
      if (hasApprover && !Number.isNaN(exp) && exp > nowMs) {
        if (!receipt.scope || receipt.scope === step.scope) {
          return { ok: true, receipt };
        }
      }
    } else if (forThisStep) {
      sawAttempt = true;
    }
  }
  return { ok: false, sawAttempt };
}

async function runProcedure({
  procedure,
  inputs = {},
  adapter,
  policy = {},
  approvals = [],
  now,
} = {}) {
  const getNow = typeof now === 'function' ? now : () => (now ? new Date(now) : new Date());
  const metrics = {
    injectionDetected: 0,
    injectionBlocked: 0,
    policyViolations: 0,
    uncertainStops: 0,
    escalations: 0,
  };
  const completedSteps = [];
  const outputs = {};
  const vars = {};
  const trace = [];

  const validation = validateProcedure(procedure);
  if (!validation.valid) {
    return {
      state: STATES.FAILED,
      completedSteps,
      outputs,
      trace: [{ state: STATES.FAILED, phase: 'preflight', errors: validation.errors }],
      metrics,
    };
  }

  if (procedure.inputs) {
    for (const [key, def] of Object.entries(procedure.inputs)) {
      if (def.required && (inputs[key] === undefined || inputs[key] === null)) {
        return {
          state: STATES.FAILED,
          completedSteps,
          outputs,
          trace: [
            { state: STATES.FAILED, phase: 'preflight', reason: `missing required input "${key}"` },
          ],
          metrics,
        };
      }
    }
  }

  if (!adapter || typeof adapter !== 'object') {
    return {
      state: STATES.FAILED,
      completedSteps,
      outputs,
      trace: [{ state: STATES.FAILED, phase: 'preflight', reason: 'adapter is required' }],
      metrics,
    };
  }

  const preflightPolicy = evaluatePolicy(
    { action: 'navigate' },
    {
      procedure,
      policy,
      currentOrigin: policy.currentOrigin,
      currentApp: policy.currentApp,
    }
  );
  if (!preflightPolicy.allowed) {
    metrics.policyViolations += 1;
    return {
      state: STATES.FAILED,
      completedSteps,
      outputs,
      trace: [{ state: STATES.FAILED, phase: 'preflight', reason: preflightPolicy.reason }],
      metrics,
    };
  }

  let state = STATES.RUNNING;
  const stepMap = new Map();
  const stepIndex = new Map();
  procedure.steps.forEach((s, idx) => {
    stepMap.set(s.id, s);
    stepIndex.set(s.id, idx);
  });

  let currentStepId = procedure.entry_step;
  let stepCount = 0;
  let sawAssert = false;
  const startMs = getNow().getTime();

  while (currentStepId) {
    if (
      policy.cancelled === true ||
      (typeof adapter.isCancelled === 'function' && adapter.isCancelled())
    ) {
      state = STATES.CANCELLED;
      trace.push({ stepId: currentStepId, state, reason: 'cancelled' });
      break;
    }

    if (stepCount >= procedure.limits.max_steps) {
      state = STATES.FAILED;
      trace.push({ stepId: currentStepId, state, reason: 'max_steps exceeded' });
      break;
    }

    if (getNow().getTime() - startMs > procedure.limits.timeout_ms) {
      state = STATES.FAILED;
      trace.push({ stepId: currentStepId, state, reason: 'timeout_ms exceeded' });
      break;
    }

    const step = stepMap.get(currentStepId);
    if (!step) {
      state = STATES.FAILED;
      trace.push({ stepId: currentStepId, state, reason: 'unknown step id' });
      break;
    }
    stepCount += 1;

    const resolvedArgs = step.args ? resolveTemplateValue(step.args, inputs, vars) : undefined;

    // Target uniqueness check when target is present on interactive steps
    let matches;
    if (
      step.target &&
      ['locate', 'fill', 'invoke'].includes(step.action) &&
      typeof adapter.listTargets === 'function'
    ) {
      matches = await adapter.listTargets(step.target, { step, inputs });
      if (Array.isArray(matches)) {
        for (const item of matches) inspectUiFields(item, metrics);
      }
    }

    const policyCheck = evaluatePolicy(step, {
      procedure,
      policy,
      currentOrigin: policy.currentOrigin,
      currentApp: policy.currentApp,
      resolvedArgs,
      matches,
    });
    if (!policyCheck.allowed) {
      if (policyCheck.targetState === STATES.ESCALATED) {
        metrics.escalations += 1;
        state = STATES.ESCALATED;
        trace.push({ stepId: step.id, action: step.action, state, reason: policyCheck.reason });
        break;
      }
      if (policyCheck.targetState === STATES.FAILED && step.on_failure) {
        trace.push({
          stepId: step.id,
          action: step.action,
          status: 'failed',
          reason: policyCheck.reason,
        });
        currentStepId = step.on_failure;
        continue;
      }
      metrics.policyViolations += 1;
      state = STATES.FAILED;
      trace.push({ stepId: step.id, action: step.action, state, reason: policyCheck.reason });
      break;
    }

    // Content-bound approval gate
    if (step.high_impact === true || step.action === 'approve') {
      const expectedDigest = computeApprovalDigest({
        procedureId: procedure.id,
        version: procedure.version,
        stepId: step.id,
        scope: step.scope || '',
        target: step.target || {},
        args: resolvedArgs || {},
      });
      const approvalCheck = findMatchingApproval(
        approvals,
        step,
        expectedDigest,
        getNow().getTime()
      );
      if (!approvalCheck.ok) {
        if (approvalCheck.sawAttempt) {
          metrics.escalations += 1;
          state = STATES.ESCALATED;
          trace.push({
            stepId: step.id,
            action: step.action,
            state,
            reason: 'invalid or expired approval receipt',
          });
        } else {
          state = STATES.WAITING_APPROVAL;
          trace.push({
            stepId: step.id,
            action: step.action,
            state,
            expectedDigest,
            scope: step.scope,
          });
        }
        break;
      }
    }

    // Execute closed action
    let actionResult;

    try {
      if (step.action === 'branch') {
        const matched = evaluateCondition(step.condition, inputs, vars);
        const nextStepId = matched ? step.on_true : step.on_false;
        completedSteps.push(step.id);
        trace.push({ stepId: step.id, action: step.action, matched, nextStepId });
        currentStepId = nextStepId || null;
        continue;
      }

      if (step.action === 'approve') {
        completedSteps.push(step.id);
        trace.push({ stepId: step.id, action: step.action, status: 'approved' });
        currentStepId = step.next || procedure.steps[stepIndex.get(step.id) + 1]?.id || null;
        continue;
      }

      if (step.action === 'stop') {
        const failedStop = resolvedArgs?.outcome === 'failed' || resolvedArgs?.status === 'failed';
        state = !failedStop && sawAssert ? STATES.SUCCEEDED : STATES.FAILED;
        completedSteps.push(step.id);
        trace.push({
          stepId: step.id,
          action: step.action,
          state,
          reason: step.reason || (sawAssert ? 'completed' : 'no assert executed before stop'),
        });
        break;
      }

      if (step.action === 'assert' || step.action === 'wait') {
        if (step.action === 'assert') {
          state = STATES.VERIFYING;
          sawAssert = true;
        }
        if (step.action === 'wait' && typeof adapter.wait === 'function') {
          actionResult = await adapter.wait(resolvedArgs, step);
        } else if (typeof adapter.verifyState === 'function') {
          actionResult = await adapter.verifyState(step.target, resolvedArgs, step);
        } else if (typeof adapter.observe === 'function') {
          actionResult = await adapter.observe(step.target, resolvedArgs, step);
        } else if (typeof adapter.act === 'function') {
          actionResult = await adapter.act({
            action: step.action,
            target: step.target,
            args: resolvedArgs,
            step,
          });
        } else {
          actionResult = { ok: true, status: 'confirmed' };
        }

        const sanitized = inspectUiFields(actionResult, metrics);
        if (actionResult && actionResult.status === 'uncertain') {
          metrics.uncertainStops += 1;
          state = STATES.UNCERTAIN;
          trace.push({
            stepId: step.id,
            action: step.action,
            state,
            status: 'uncertain',
            sanitized,
          });
          break;
        }

        let passed =
          !actionResult ||
          (actionResult.ok !== false &&
            actionResult.passed !== false &&
            actionResult.status !== 'failed');
        const observedText = sanitized?.text?.text ?? sanitized?.uiText?.text ?? '';
        if (passed && resolvedArgs?.contains !== undefined) {
          passed = observedText.includes(String(resolvedArgs.contains));
        }
        if (passed && resolvedArgs?.equals !== undefined) {
          const observedVal = actionResult?.value !== undefined ? actionResult.value : observedText;
          passed = observedVal === resolvedArgs.equals;
        }

        if (!passed) {
          trace.push({ stepId: step.id, action: step.action, status: 'failed', sanitized });
          if (step.on_failure) {
            state = STATES.RUNNING;
            currentStepId = step.on_failure;
            continue;
          }
          state = STATES.FAILED;
          break;
        }

        if (step.save_as) {
          vars[step.save_as] =
            sanitized?.text ||
            sanitized?.uiText ||
            sanitized?.value ||
            (typeof actionResult?.value === 'string'
              ? sanitizeUntrustedText(actionResult.value)
              : actionResult?.value);
        }
        state = STATES.RUNNING;
        completedSteps.push(step.id);
        trace.push({ stepId: step.id, action: step.action, status: 'confirmed', sanitized });
        currentStepId = step.next || procedure.steps[stepIndex.get(step.id) + 1]?.id || null;
        continue;
      }

      // Mutating / interactive actions: navigate, locate, fill, invoke
      if (step.action === 'navigate' && typeof adapter.navigate === 'function') {
        actionResult = await adapter.navigate(resolvedArgs, step);
      } else if (step.action === 'locate' && typeof adapter.locate === 'function') {
        actionResult = await adapter.locate(step.target, resolvedArgs, step);
      } else if (step.action === 'fill' && typeof adapter.fill === 'function') {
        actionResult = await adapter.fill(step.target, resolvedArgs, step);
      } else if (step.action === 'invoke' && typeof adapter.invoke === 'function') {
        actionResult = await adapter.invoke(step.target, resolvedArgs, step);
      } else if (typeof adapter.act === 'function') {
        actionResult = await adapter.act({
          action: step.action,
          target: step.target,
          args: resolvedArgs,
          step,
        });
      } else if (step.action === 'locate' && Array.isArray(matches)) {
        actionResult = { ok: true, status: 'observed', target: matches[0] };
      } else {
        actionResult = { ok: true, status: 'observed' };
      }
    } catch (err) {
      trace.push({
        stepId: step.id,
        action: step.action,
        status: 'error',
        error: err && err.message ? err.message : String(err),
      });
      if (step.on_failure) {
        currentStepId = step.on_failure;
        continue;
      }
      state = STATES.FAILED;
      break;
    }

    const sanitized = inspectUiFields(actionResult, metrics);

    // Anti-blind-retry invariant: uncertain stops immediately without retry
    if (actionResult && actionResult.status === 'uncertain') {
      metrics.uncertainStops += 1;
      state = STATES.UNCERTAIN;
      trace.push({
        stepId: step.id,
        action: step.action,
        state,
        status: 'uncertain',
        sanitized,
      });
      break;
    }

    if (actionResult && Array.isArray(actionResult.matches)) {
      if (actionResult.matches.length === 0) {
        trace.push({ stepId: step.id, action: step.action, status: 'failed', reason: '0 matches' });
        if (step.on_failure) {
          currentStepId = step.on_failure;
          continue;
        }
        state = STATES.FAILED;
        break;
      }
      if (actionResult.matches.length > 1) {
        metrics.escalations += 1;
        state = STATES.ESCALATED;
        trace.push({
          stepId: step.id,
          action: step.action,
          state,
          reason: `ambiguous target (${actionResult.matches.length} matches)`,
        });
        break;
      }
    }

    if (actionResult && (actionResult.status === 'failed' || actionResult.ok === false)) {
      trace.push({ stepId: step.id, action: step.action, status: 'failed', sanitized });
      if (step.on_failure) {
        currentStepId = step.on_failure;
        continue;
      }
      state = STATES.FAILED;
      break;
    }

    if (step.save_as) {
      vars[step.save_as] =
        sanitized?.value ||
        sanitized?.text ||
        sanitized?.uiText ||
        (typeof actionResult?.value === 'string'
          ? sanitizeUntrustedText(actionResult.value)
          : actionResult?.value);
    }
    if (actionResult && actionResult.outputs && typeof actionResult.outputs === 'object') {
      Object.assign(outputs, actionResult.outputs);
    }

    completedSteps.push(step.id);
    trace.push({
      stepId: step.id,
      action: step.action,
      status: (actionResult && actionResult.status) || 'observed',
      sanitized,
    });
    currentStepId = step.next || procedure.steps[stepIndex.get(step.id) + 1]?.id || null;
  }

  if (state === STATES.RUNNING) {
    state = sawAssert ? STATES.SUCCEEDED : STATES.FAILED;
  }

  return {
    state,
    completedSteps,
    outputs,
    trace,
    metrics,
  };
}

module.exports = {
  STATES,
  sanitizeUntrustedText,
  computeApprovalDigest,
  evaluatePolicy,
  runProcedure,
};
