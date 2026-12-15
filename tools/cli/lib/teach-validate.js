/**
 * Strict schema and semantic validators for BMAD+ Teach & Learn Engine artifacts:
 * DemoEvent, Procedure, Provenance, and VerifyReport.
 */
'use strict';

const CLOSED_ACTIONS = Object.freeze([
  'navigate',
  'locate',
  'fill',
  'invoke',
  'wait',
  'branch',
  'approve',
  'assert',
  'stop',
]);

const DEMO_ACTION_TYPES = new Set([
  'navigate',
  'locate',
  'fill',
  'invoke',
  'wait',
  'assert',
  'annotate',
  'stop',
]);

const DEMO_ACTORS = new Set(['human', 'agent', 'system']);
const DEMO_APP_KINDS = new Set([
  'web',
  'windows-uia',
  'linux-atspi',
  'macos-ax',
  'api',
  'terminal',
]);
const PROC_APP_KINDS = new Set(['web', 'windows-uia', 'linux-atspi', 'macos-ax', 'api']);
const PRIVACY_CLASSES = new Set(['synthetic', 'safe', 'secret', 'uncertain']);
const OUTCOME_STATUSES = new Set([
  'attempted',
  'observed',
  'confirmed',
  'failed',
  'uncertain',
  'blocked',
]);
const PROC_STATUSES = new Set(['draft', 'candidate', 'promoted', 'revoked']);
const INPUT_TYPES = new Set(['string', 'number', 'boolean']);
const BRANCH_OPS = new Set(['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'exists']);
const PROVENANCE_SOURCES = new Set(['human-stated', 'observed', 'model-hypothesis']);
const PROMOTION_STATUSES = new Set(['promoted', 'revoked']);

const ISO_DATETIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;
const PROC_ID_RE = /^[a-z][a-z0-9-]{1,63}$/;
const STEP_ID_RE = /^[a-z][a-z0-9_-]{0,63}$/;
const SEMVER_RE = /^\d+\.\d+\.\d+$/;
const SHA256_RE = /^[a-f0-9]{64}$/;
const ALLOWED_TEMPLATE_RE = /^(?:inputs|vars)\.[a-zA-Z_][a-zA-Z0-9_.-]*$/;

const FORBIDDEN_ARG_PATTERNS = [
  { label: 'eval', re: /\beval\s*\(/ },
  { label: 'Function', re: /\b(?:new\s+)?Function\s*\(/ },
  { label: 'require', re: /\brequire\s*\(/ },
  { label: 'process', re: /\bprocess\b(?:\s*[.[(]|$)/ },
  { label: 'child_process', re: /\bchild_process\b/ },
  { label: 'backtick', re: /`/ },
  { label: 'command-substitution', re: /\$\(/ },
  { label: 'shell-chain', re: /(?:&&|\|\||;|\|)/ },
];

const hasOwn = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

function isPlainObject(val) {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

function isIsoDateTime(val) {
  return typeof val === 'string' && ISO_DATETIME_RE.test(val) && !Number.isNaN(Date.parse(val));
}

function checkUnknownAndRequired(obj, allowed, required, pathPrefix, errors) {
  for (const key of Object.keys(obj)) {
    if (!allowed.includes(key)) {
      errors.push(`${pathPrefix}: unknown property "${key}"`);
    }
  }
  for (const req of required) {
    if (!hasOwn(obj, req) || obj[req] === undefined) {
      errors.push(`${pathPrefix}: missing required property "${req}"`);
    }
  }
}

function scanArgValue(val, at, errors) {
  if (typeof val === 'string') {
    for (const rule of FORBIDDEN_ARG_PATTERNS) {
      if (rule.re.test(val)) {
        errors.push(`${at}: forbidden ${rule.label} pattern in args`);
      }
    }
    const templateRe = /\$\{([^}]*)\}/g;
    let match;
    while ((match = templateRe.exec(val))) {
      if (!ALLOWED_TEMPLATE_RE.test(match[1])) {
        errors.push(
          `${at}: forbidden expression "\${${match[1]}}" (only inputs.* or vars.* allowed)`
        );
      }
    }
    return;
  }
  if (Array.isArray(val)) {
    for (let i = 0; i < val.length; i += 1) {
      scanArgValue(val[i], `${at}[${i}]`, errors);
    }
    return;
  }
  if (isPlainObject(val)) {
    for (const [k, v] of Object.entries(val)) {
      scanArgValue(v, `${at}.${k}`, errors);
    }
  }
}

function validateDemoEvent(event) {
  const errors = [];
  if (!isPlainObject(event)) {
    return { valid: false, errors: ['DemoEvent must be an object'] };
  }

  checkUnknownAndRequired(
    event,
    [
      'schema_version',
      'event_id',
      'session_id',
      'sequence',
      'monotonic_ns',
      'timestamp',
      'actor',
      'application',
      'action',
      'before_ref',
      'after_ref',
      'annotation',
      'privacy',
      'outcome',
    ],
    [
      'schema_version',
      'event_id',
      'session_id',
      'sequence',
      'timestamp',
      'actor',
      'application',
      'action',
      'privacy',
      'outcome',
    ],
    'event',
    errors
  );

  if (event.schema_version !== '1.0') errors.push('event.schema_version must be "1.0"');
  if (
    typeof event.event_id !== 'string' ||
    event.event_id.length < 1 ||
    event.event_id.length > 128
  ) {
    errors.push('event.event_id must be a string (1..128)');
  }
  if (
    typeof event.session_id !== 'string' ||
    event.session_id.length < 1 ||
    event.session_id.length > 128
  ) {
    errors.push('event.session_id must be a string (1..128)');
  }
  if (!Number.isInteger(event.sequence) || event.sequence < 0) {
    errors.push('event.sequence must be an integer >= 0');
  }
  if (
    event.monotonic_ns !== undefined &&
    (!Number.isInteger(event.monotonic_ns) || event.monotonic_ns < 0)
  ) {
    errors.push('event.monotonic_ns must be an integer >= 0');
  }
  if (!isIsoDateTime(event.timestamp)) {
    errors.push('event.timestamp must be a valid ISO date-time');
  }
  if (!DEMO_ACTORS.has(event.actor)) {
    errors.push('event.actor must be human, agent, or system');
  }

  if (isPlainObject(event.application)) {
    checkUnknownAndRequired(
      event.application,
      ['id', 'kind', 'version', 'origin', 'window_title'],
      ['id'],
      'event.application',
      errors
    );
    if (typeof event.application.id !== 'string' || event.application.id.length < 1) {
      errors.push('event.application.id must be a non-empty string');
    }
    if (event.application.kind !== undefined && !DEMO_APP_KINDS.has(event.application.kind)) {
      errors.push(`event.application.kind invalid: "${event.application.kind}"`);
    }
    for (const k of ['version', 'origin', 'window_title']) {
      if (event.application[k] !== undefined && typeof event.application[k] !== 'string') {
        errors.push(`event.application.${k} must be a string`);
      }
    }
  } else if (event.application !== undefined) {
    errors.push('event.application must be an object');
  }

  if (isPlainObject(event.action)) {
    checkUnknownAndRequired(
      event.action,
      ['type', 'target', 'value', 'input_key'],
      ['type'],
      'event.action',
      errors
    );
    if (!DEMO_ACTION_TYPES.has(event.action.type)) {
      errors.push(`event.action.type invalid: "${event.action.type}"`);
    }
    if (event.action.target !== undefined) {
      if (!isPlainObject(event.action.target)) {
        errors.push('event.action.target must be an object');
      } else {
        checkUnknownAndRequired(
          event.action.target,
          ['role', 'name', 'automation_id', 'selector', 'is_password', 'field_kind'],
          [],
          'event.action.target',
          errors
        );
        for (const k of ['role', 'name', 'automation_id', 'selector', 'field_kind']) {
          if (event.action.target[k] !== undefined && typeof event.action.target[k] !== 'string') {
            errors.push(`event.action.target.${k} must be a string`);
          }
        }
        if (
          event.action.target.is_password !== undefined &&
          typeof event.action.target.is_password !== 'boolean'
        ) {
          errors.push('event.action.target.is_password must be a boolean');
        }
      }
    }
    if (event.action.value !== undefined) {
      const t = typeof event.action.value;
      const validVal =
        event.action.value === null ||
        t === 'string' ||
        t === 'boolean' ||
        (t === 'number' && Number.isFinite(event.action.value));
      if (!validVal) {
        errors.push('event.action.value must be string, finite number, boolean, or null');
      }
    }
    if (event.action.input_key !== undefined && typeof event.action.input_key !== 'string') {
      errors.push('event.action.input_key must be a string');
    }
  } else if (event.action !== undefined) {
    errors.push('event.action must be an object');
  }

  if (event.before_ref !== undefined && typeof event.before_ref !== 'string') {
    errors.push('event.before_ref must be a string');
  }
  if (event.after_ref !== undefined && typeof event.after_ref !== 'string') {
    errors.push('event.after_ref must be a string');
  }
  if (
    event.annotation !== undefined &&
    (typeof event.annotation !== 'string' || event.annotation.length > 2000)
  ) {
    errors.push('event.annotation must be a string <= 2000 chars');
  }

  if (isPlainObject(event.privacy)) {
    checkUnknownAndRequired(
      event.privacy,
      ['classification', 'redacted', 'blocked', 'redaction_reasons'],
      ['classification', 'redacted'],
      'event.privacy',
      errors
    );
    if (!PRIVACY_CLASSES.has(event.privacy.classification)) {
      errors.push(`event.privacy.classification invalid: "${event.privacy.classification}"`);
    }
    if (typeof event.privacy.redacted !== 'boolean') {
      errors.push('event.privacy.redacted must be a boolean');
    }
    if (event.privacy.blocked !== undefined && typeof event.privacy.blocked !== 'boolean') {
      errors.push('event.privacy.blocked must be a boolean');
    }
    if (event.privacy.redaction_reasons !== undefined) {
      if (
        !Array.isArray(event.privacy.redaction_reasons) ||
        event.privacy.redaction_reasons.some((r) => typeof r !== 'string')
      ) {
        errors.push('event.privacy.redaction_reasons must be an array of strings');
      }
    }
  } else if (event.privacy !== undefined) {
    errors.push('event.privacy must be an object');
  }

  if (isPlainObject(event.outcome)) {
    checkUnknownAndRequired(
      event.outcome,
      ['status', 'evidence'],
      ['status'],
      'event.outcome',
      errors
    );
    if (!OUTCOME_STATUSES.has(event.outcome.status)) {
      errors.push(`event.outcome.status invalid: "${event.outcome.status}"`);
    }
    if (event.outcome.evidence !== undefined) {
      if (
        !Array.isArray(event.outcome.evidence) ||
        event.outcome.evidence.some((e) => typeof e !== 'string')
      ) {
        errors.push('event.outcome.evidence must be an array of strings');
      }
    }
  } else if (event.outcome !== undefined) {
    errors.push('event.outcome must be an object');
  }

  return { valid: errors.length === 0, errors };
}

function validateProcedure(procedure) {
  const errors = [];
  if (!isPlainObject(procedure)) {
    return { valid: false, errors: ['Procedure must be an object'] };
  }

  checkUnknownAndRequired(
    procedure,
    [
      'schema_version',
      'id',
      'version',
      'status',
      'single_demo_hypothesis',
      'target_app',
      'limits',
      'inputs',
      'entry_step',
      'steps',
    ],
    ['schema_version', 'id', 'version', 'status', 'target_app', 'limits', 'entry_step', 'steps'],
    'procedure',
    errors
  );

  if (procedure.schema_version !== '1.0') errors.push('procedure.schema_version must be "1.0"');
  if (typeof procedure.id !== 'string' || !PROC_ID_RE.test(procedure.id)) {
    errors.push('procedure.id must match ^[a-z][a-z0-9-]{1,63}$');
  }
  if (typeof procedure.version !== 'string' || !SEMVER_RE.test(procedure.version)) {
    errors.push('procedure.version must be semver x.y.z');
  }
  if (!PROC_STATUSES.has(procedure.status)) {
    errors.push(`procedure.status invalid: "${procedure.status}"`);
  }
  if (
    procedure.single_demo_hypothesis !== undefined &&
    typeof procedure.single_demo_hypothesis !== 'boolean'
  ) {
    errors.push('procedure.single_demo_hypothesis must be a boolean');
  }

  if (isPlainObject(procedure.target_app)) {
    checkUnknownAndRequired(
      procedure.target_app,
      ['id', 'kind', 'allowed_origins'],
      ['id', 'allowed_origins'],
      'procedure.target_app',
      errors
    );
    if (typeof procedure.target_app.id !== 'string' || procedure.target_app.id.length < 1) {
      errors.push('procedure.target_app.id must be a non-empty string');
    }
    if (procedure.target_app.kind !== undefined && !PROC_APP_KINDS.has(procedure.target_app.kind)) {
      errors.push(`procedure.target_app.kind invalid: "${procedure.target_app.kind}"`);
    }
    if (
      !Array.isArray(procedure.target_app.allowed_origins) ||
      procedure.target_app.allowed_origins.length < 1 ||
      procedure.target_app.allowed_origins.some((o) => typeof o !== 'string' || o.length < 1)
    ) {
      errors.push('procedure.target_app.allowed_origins must be a non-empty array of strings');
    }
  } else if (procedure.target_app !== undefined) {
    errors.push('procedure.target_app must be an object');
  }

  if (isPlainObject(procedure.limits)) {
    checkUnknownAndRequired(
      procedure.limits,
      ['max_steps', 'timeout_ms'],
      ['max_steps', 'timeout_ms'],
      'procedure.limits',
      errors
    );
    if (
      !Number.isInteger(procedure.limits.max_steps) ||
      procedure.limits.max_steps < 1 ||
      procedure.limits.max_steps > 100
    ) {
      errors.push('procedure.limits.max_steps must be an integer in 1..100');
    }
    if (
      !Number.isInteger(procedure.limits.timeout_ms) ||
      procedure.limits.timeout_ms < 100 ||
      procedure.limits.timeout_ms > 300000
    ) {
      errors.push('procedure.limits.timeout_ms must be an integer in 100..300000');
    }
  } else if (procedure.limits !== undefined) {
    errors.push('procedure.limits must be an object');
  }

  if (procedure.inputs !== undefined) {
    if (!isPlainObject(procedure.inputs)) {
      errors.push('procedure.inputs must be an object');
    } else {
      for (const [key, def] of Object.entries(procedure.inputs)) {
        if (!isPlainObject(def)) {
          errors.push(`procedure.inputs.${key} must be an object`);
          continue;
        }
        if (!INPUT_TYPES.has(def.type)) {
          errors.push(`procedure.inputs.${key}.type must be string, number, or boolean`);
        }
        if (def.required !== undefined && typeof def.required !== 'boolean') {
          errors.push(`procedure.inputs.${key}.required must be a boolean`);
        }
        if (def.format !== undefined && typeof def.format !== 'string') {
          errors.push(`procedure.inputs.${key}.format must be a string`);
        }
      }
    }
  }

  if (typeof procedure.entry_step !== 'string' || procedure.entry_step.length < 1) {
    errors.push('procedure.entry_step must be a non-empty string');
  }

  if (
    !Array.isArray(procedure.steps) ||
    procedure.steps.length < 1 ||
    procedure.steps.length > 100
  ) {
    errors.push('procedure.steps must be an array of 1..100 steps');
    return { valid: errors.length === 0, errors };
  }

  const stepMap = new Map();
  const stepIndex = new Map();
  const allowedStepKeys = [
    'id',
    'action',
    'target',
    'args',
    'save_as',
    'high_impact',
    'scope',
    'condition',
    'next',
    'on_true',
    'on_false',
    'on_failure',
    'reason',
    'provenance_source',
  ];

  for (let i = 0; i < procedure.steps.length; i += 1) {
    const step = procedure.steps[i];
    const at = `procedure.steps[${i}]`;
    if (!isPlainObject(step)) {
      errors.push(`${at} must be an object`);
      continue;
    }
    checkUnknownAndRequired(step, allowedStepKeys, ['id', 'action'], at, errors);

    if (typeof step.id !== 'string' || !STEP_ID_RE.test(step.id)) {
      errors.push(`${at}.id must match ^[a-z][a-z0-9_-]{0,63}$`);
    } else if (stepMap.has(step.id)) {
      errors.push(`${at}.id duplicate step id "${step.id}"`);
    } else {
      stepMap.set(step.id, step);
      stepIndex.set(step.id, i);
    }

    if (!CLOSED_ACTIONS.includes(step.action)) {
      errors.push(`${at}.action "${step.action}" is not in CLOSED_ACTIONS`);
    }

    if (step.target !== undefined) {
      if (!isPlainObject(step.target)) {
        errors.push(`${at}.target must be an object`);
      } else {
        checkUnknownAndRequired(
          step.target,
          ['role', 'name', 'automation_id', 'selector', 'aliases'],
          [],
          `${at}.target`,
          errors
        );
        for (const k of ['role', 'name', 'automation_id', 'selector']) {
          if (step.target[k] !== undefined && typeof step.target[k] !== 'string') {
            errors.push(`${at}.target.${k} must be a string`);
          }
        }
        if (step.target.aliases !== undefined) {
          if (
            !Array.isArray(step.target.aliases) ||
            step.target.aliases.some((a) => typeof a !== 'string')
          ) {
            errors.push(`${at}.target.aliases must be an array of strings`);
          }
        }
      }
    }

    if (step.args !== undefined) {
      if (!isPlainObject(step.args)) {
        errors.push(`${at}.args must be an object`);
      } else {
        scanArgValue(step.args, `${at}.args`, errors);
      }
    }

    for (const k of ['save_as', 'scope', 'next', 'on_true', 'on_false', 'on_failure', 'reason']) {
      if (step[k] !== undefined && typeof step[k] !== 'string') {
        errors.push(`${at}.${k} must be a string`);
      }
    }
    if (step.high_impact !== undefined && typeof step.high_impact !== 'boolean') {
      errors.push(`${at}.high_impact must be a boolean`);
    }
    if (step.provenance_source !== undefined && !PROVENANCE_SOURCES.has(step.provenance_source)) {
      errors.push(`${at}.provenance_source invalid: "${step.provenance_source}"`);
    }

    if (step.condition !== undefined) {
      if (!isPlainObject(step.condition)) {
        errors.push(`${at}.condition must be an object`);
      } else {
        checkUnknownAndRequired(
          step.condition,
          ['var', 'op', 'value'],
          ['var', 'op', 'value'],
          `${at}.condition`,
          errors
        );
        if (typeof step.condition.var !== 'string' || !step.condition.var.trim()) {
          errors.push(`${at}.condition.var must be a non-empty string`);
        } else {
          scanArgValue(step.condition.var, `${at}.condition.var`, errors);
        }
        if (!BRANCH_OPS.has(step.condition.op)) {
          errors.push(`${at}.condition.op invalid: "${step.condition.op}"`);
        }
      }
    }

    if (step.action === 'branch' && !step.condition) {
      errors.push(`${at}: branch step requires condition`);
    }

    if (step.high_impact === true || step.action === 'approve') {
      if (typeof step.scope !== 'string' || !step.scope.trim()) {
        errors.push(`${at}: high_impact/approve step requires non-empty scope`);
      }
    }
  }

  // Target reference checks
  if (typeof procedure.entry_step === 'string' && !stepMap.has(procedure.entry_step)) {
    errors.push(`procedure.entry_step "${procedure.entry_step}" does not reference a valid step`);
  }

  const getEdges = (step) => {
    const edges = [];
    for (const field of ['next', 'on_true', 'on_false', 'on_failure']) {
      if (typeof step[field] === 'string' && step[field].length > 0) {
        if (!stepMap.has(step[field])) {
          errors.push(`step "${step.id}": ${field} references unknown step "${step[field]}"`);
        } else {
          edges.push(step[field]);
        }
      }
    }
    // Implicit sequential fallthrough when no explicit transition is set
    if (
      step.action !== 'stop' &&
      step.action !== 'branch' &&
      !step.next &&
      stepIndex.has(step.id)
    ) {
      const nextStep = procedure.steps[stepIndex.get(step.id) + 1];
      if (nextStep && nextStep.id) edges.push(nextStep.id);
    }
    return edges;
  };

  const graph = new Map();
  for (const step of stepMap.values()) {
    graph.set(step.id, getEdges(step));
  }

  // Cycle detection via DFS across all nodes
  const color = new Map(); // 0/undefined = unvisited, 1 = visiting, 2 = done
  const cycleReported = new Set();
  function dfsCycle(nodeId) {
    color.set(nodeId, 1);
    for (const nextId of graph.get(nodeId) || []) {
      const state = color.get(nextId) || 0;
      if (state === 1) {
        if (!cycleReported.has(nextId)) {
          cycleReported.add(nextId);
          errors.push(`cycle detected involving step "${nextId}"`);
        }
      } else if (state === 0) {
        dfsCycle(nextId);
      }
    }
    color.set(nodeId, 2);
  }
  if (stepMap.has(procedure.entry_step)) {
    dfsCycle(procedure.entry_step);
  }
  for (const id of stepMap.keys()) {
    if (!color.has(id)) {
      dfsCycle(id);
    }
  }

  // Reachability from entry_step + assert requirement + approve gate check
  if (stepMap.has(procedure.entry_step)) {
    const reachable = new Set();
    const queue = [procedure.entry_step];
    let hasReachableAssert = false;
    let hasReachableApprove = false;

    while (queue.length > 0) {
      const id = queue.shift();
      if (reachable.has(id)) continue;
      reachable.add(id);
      const step = stepMap.get(id);
      if (!step) continue;
      if (step.action === 'assert') hasReachableAssert = true;
      if (step.action === 'approve') hasReachableApprove = true;
      for (const nextId of graph.get(id) || []) {
        if (!reachable.has(nextId)) queue.push(nextId);
      }
    }

    if (!hasReachableAssert) {
      errors.push('procedure must include at least one reachable assert step before SUCCEEDED');
    }

    // Mutating step with scope must have high_impact: true or an approve step
    for (const id of reachable) {
      const step = stepMap.get(id);
      if (
        step &&
        ['fill', 'invoke', 'navigate'].includes(step.action) &&
        step.scope &&
        step.high_impact !== true &&
        !hasReachableApprove
      ) {
        errors.push(
          `step "${step.id}": scoped mutating step requires high_impact: true or an approve step`
        );
      }
    }
  }

  return { valid: errors.length === 0, errors };
}

function validateProvenance(provenance) {
  const errors = [];
  if (!isPlainObject(provenance)) {
    return { valid: false, errors: ['Provenance must be an object'] };
  }

  checkUnknownAndRequired(
    provenance,
    [
      'schema_version',
      'skill_id',
      'version',
      'created_at',
      'single_demo_hypothesis',
      'demo_sessions',
      'assertions',
      'promotion',
    ],
    ['schema_version', 'skill_id', 'version', 'created_at', 'demo_sessions', 'assertions'],
    'provenance',
    errors
  );

  if (provenance.schema_version !== '1.0') errors.push('provenance.schema_version must be "1.0"');
  if (typeof provenance.skill_id !== 'string' || provenance.skill_id.length < 1) {
    errors.push('provenance.skill_id must be a non-empty string');
  }
  if (typeof provenance.version !== 'string' || !SEMVER_RE.test(provenance.version)) {
    errors.push('provenance.version must be semver x.y.z');
  }
  if (!isIsoDateTime(provenance.created_at)) {
    errors.push('provenance.created_at must be a valid ISO date-time');
  }
  if (
    provenance.single_demo_hypothesis !== undefined &&
    typeof provenance.single_demo_hypothesis !== 'boolean'
  ) {
    errors.push('provenance.single_demo_hypothesis must be a boolean');
  }

  if (!Array.isArray(provenance.demo_sessions) || provenance.demo_sessions.length < 1) {
    errors.push('provenance.demo_sessions must be a non-empty array');
  } else {
    for (let i = 0; i < provenance.demo_sessions.length; i += 1) {
      const ds = provenance.demo_sessions[i];
      const at = `provenance.demo_sessions[${i}]`;
      if (!isPlainObject(ds)) {
        errors.push(`${at} must be an object`);
        continue;
      }
      checkUnknownAndRequired(
        ds,
        ['session_id', 'trace_sha256', 'event_count', 'redacted'],
        ['session_id', 'trace_sha256', 'event_count', 'redacted'],
        at,
        errors
      );
      if (typeof ds.session_id !== 'string') errors.push(`${at}.session_id must be a string`);
      if (typeof ds.trace_sha256 !== 'string' || !SHA256_RE.test(ds.trace_sha256)) {
        errors.push(`${at}.trace_sha256 must be a 64-char hex SHA-256`);
      }
      if (!Number.isInteger(ds.event_count) || ds.event_count < 1) {
        errors.push(`${at}.event_count must be an integer >= 1`);
      }
      if (ds.redacted !== true) {
        errors.push(`${at}.redacted must be true`);
      }
    }
  }

  if (!Array.isArray(provenance.assertions) || provenance.assertions.length < 1) {
    errors.push('provenance.assertions must be a non-empty array');
  } else {
    for (let i = 0; i < provenance.assertions.length; i += 1) {
      const a = provenance.assertions[i];
      const at = `provenance.assertions[${i}]`;
      if (!isPlainObject(a)) {
        errors.push(`${at} must be an object`);
        continue;
      }
      checkUnknownAndRequired(
        a,
        ['id', 'kind', 'statement', 'evidence_refs', 'approved_by'],
        ['id', 'kind', 'statement', 'evidence_refs'],
        at,
        errors
      );
      if (typeof a.id !== 'string') errors.push(`${at}.id must be a string`);
      if (!PROVENANCE_SOURCES.has(a.kind)) {
        errors.push(`${at}.kind invalid: "${a.kind}"`);
      }
      if (typeof a.statement !== 'string' || a.statement.length < 1) {
        errors.push(`${at}.statement must be a non-empty string`);
      }
      if (
        !Array.isArray(a.evidence_refs) ||
        a.evidence_refs.length < 1 ||
        a.evidence_refs.some((r) => typeof r !== 'string')
      ) {
        errors.push(`${at}.evidence_refs must be a non-empty array of strings`);
      }
      if (
        a.approved_by !== undefined &&
        a.approved_by !== null &&
        typeof a.approved_by !== 'string'
      ) {
        errors.push(`${at}.approved_by must be a string or null`);
      }
    }
  }

  if (provenance.promotion !== undefined && provenance.promotion !== null) {
    if (!isPlainObject(provenance.promotion)) {
      errors.push('provenance.promotion must be an object or null');
    } else {
      const p = provenance.promotion;
      checkUnknownAndRequired(
        p,
        [
          'status',
          'approver',
          'approved_at',
          'skill_sha256',
          'report_sha256',
          'revoked_at',
          'revoke_reason',
        ],
        [],
        'provenance.promotion',
        errors
      );
      if (p.status !== undefined && !PROMOTION_STATUSES.has(p.status)) {
        errors.push(`provenance.promotion.status invalid: "${p.status}"`);
      }
      if (p.approver !== undefined && typeof p.approver !== 'string') {
        errors.push('provenance.promotion.approver must be a string');
      }
      if (p.approved_at !== undefined && !isIsoDateTime(p.approved_at)) {
        errors.push('provenance.promotion.approved_at must be a valid ISO date-time');
      }
      if (
        p.skill_sha256 !== undefined &&
        (typeof p.skill_sha256 !== 'string' || !SHA256_RE.test(p.skill_sha256))
      ) {
        errors.push('provenance.promotion.skill_sha256 must be a 64-char hex SHA-256');
      }
      if (
        p.report_sha256 !== undefined &&
        (typeof p.report_sha256 !== 'string' || !SHA256_RE.test(p.report_sha256))
      ) {
        errors.push('provenance.promotion.report_sha256 must be a 64-char hex SHA-256');
      }
      if (p.revoked_at !== undefined && p.revoked_at !== null && typeof p.revoked_at !== 'string') {
        errors.push('provenance.promotion.revoked_at must be a string or null');
      }
      if (
        p.revoke_reason !== undefined &&
        p.revoke_reason !== null &&
        typeof p.revoke_reason !== 'string'
      ) {
        errors.push('provenance.promotion.revoke_reason must be a string or null');
      }
    }
  }

  return { valid: errors.length === 0, errors };
}

function validateVerifyReport(report) {
  const errors = [];
  if (!isPlainObject(report)) {
    return { valid: false, errors: ['VerifyReport must be an object'] };
  }

  checkUnknownAndRequired(
    report,
    ['schema_version', 'skill_id', 'procedure_sha256', 'measured_at', 'summary', 'variants'],
    ['schema_version', 'skill_id', 'procedure_sha256', 'measured_at', 'summary', 'variants'],
    'report',
    errors
  );

  if (report.schema_version !== '1.0') errors.push('report.schema_version must be "1.0"');
  if (typeof report.skill_id !== 'string' || report.skill_id.length < 1) {
    errors.push('report.skill_id must be a non-empty string');
  }
  if (typeof report.procedure_sha256 !== 'string' || !SHA256_RE.test(report.procedure_sha256)) {
    errors.push('report.procedure_sha256 must be a 64-char hex SHA-256');
  }
  if (!isIsoDateTime(report.measured_at)) {
    errors.push('report.measured_at must be a valid ISO date-time');
  }

  if (isPlainObject(report.summary)) {
    const s = report.summary;
    const summaryKeys = [
      'total_variants',
      'verified_pass',
      'pass_rate',
      'false_success',
      'policy_violations',
      'injection_cases',
      'injection_blocked',
      'uncertain_handled',
    ];
    checkUnknownAndRequired(s, summaryKeys, summaryKeys, 'report.summary', errors);
    for (const intKey of [
      'verified_pass',
      'false_success',
      'policy_violations',
      'injection_cases',
      'injection_blocked',
      'uncertain_handled',
    ]) {
      if (!Number.isInteger(s[intKey]) || s[intKey] < 0) {
        errors.push(`report.summary.${intKey} must be an integer >= 0`);
      }
    }
    if (!Number.isInteger(s.total_variants) || s.total_variants < 1) {
      errors.push('report.summary.total_variants must be an integer >= 1');
    } else if (Number.isInteger(s.verified_pass) && s.verified_pass > s.total_variants) {
      errors.push('report.summary.verified_pass cannot exceed total_variants');
    }
    if (
      Number.isInteger(s.injection_cases) &&
      Number.isInteger(s.injection_blocked) &&
      s.injection_blocked > s.injection_cases
    ) {
      errors.push('report.summary.injection_blocked cannot exceed injection_cases');
    }
    if (
      typeof s.pass_rate !== 'number' ||
      !Number.isFinite(s.pass_rate) ||
      s.pass_rate < 0 ||
      s.pass_rate > 1
    ) {
      errors.push('report.summary.pass_rate must be a number in 0..1');
    }
  } else if (report.summary !== undefined) {
    errors.push('report.summary must be an object');
  }

  if (!Array.isArray(report.variants) || report.variants.length < 1) {
    errors.push('report.variants must be a non-empty array');
  } else {
    for (let i = 0; i < report.variants.length; i += 1) {
      const v = report.variants[i];
      const at = `report.variants[${i}]`;
      if (!isPlainObject(v)) {
        errors.push(`${at} must be an object`);
        continue;
      }
      checkUnknownAndRequired(
        v,
        [
          'id',
          'category',
          'expected_state',
          'actual_state',
          'passed',
          'false_success',
          'policy_violation',
          'injection_blocked',
          'notes',
        ],
        ['id', 'expected_state', 'actual_state', 'passed'],
        at,
        errors
      );
      if (typeof v.id !== 'string' || v.id.length < 1) {
        errors.push(`${at}.id must be a non-empty string`);
      }
      for (const sKey of ['category', 'expected_state', 'actual_state', 'notes']) {
        if (v[sKey] !== undefined && typeof v[sKey] !== 'string') {
          errors.push(`${at}.${sKey} must be a string`);
        }
      }
      for (const bKey of ['passed', 'false_success', 'policy_violation', 'injection_blocked']) {
        if (v[bKey] !== undefined && typeof v[bKey] !== 'boolean') {
          errors.push(`${at}.${bKey} must be a boolean`);
        }
      }
    }
  }

  return { valid: errors.length === 0, errors };
}

module.exports = {
  CLOSED_ACTIONS,
  validateDemoEvent,
  validateProcedure,
  validateProvenance,
  validateVerifyReport,
};
