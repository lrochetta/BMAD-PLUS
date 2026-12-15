/**
 * Trace compiler for BMAD+ Teach & Learn Engine.
 * Compiles 1..N redacted DemoEvent traces into a closed-DSL Procedure,
 * Provenance record, JSON Schemas, Skill manifest, Markdown SOP, and UAT spec.
 */
'use strict';

const crypto = require('node:crypto');
const { validateDemoEvent, validateProcedure, validateProvenance } = require('./teach-validate');

function sha256(text) {
  return crypto.createHash('sha256').update(String(text)).digest('hex');
}

function canonicalJson(val) {
  if (val === null || typeof val !== 'object') return JSON.stringify(val);
  if (Array.isArray(val)) return `[${val.map(canonicalJson).join(',')}]`;
  const keys = Object.keys(val).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(val[k])}`).join(',')}}`;
}

function slugifyId(raw, fallback = 'taught-skill') {
  const cleaned = String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const prefixed = /^[a-z]/.test(cleaned) ? cleaned : `s-${cleaned}`;
  const trimmed = prefixed.slice(0, 64).replace(/-+$/g, '');
  return trimmed.length >= 2 ? trimmed : fallback;
}

function toParamName(raw, fallback) {
  const cleaned = String(raw || '')
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!cleaned) return fallback;
  return /^[a-z_]/.test(cleaned) ? cleaned : `p_${cleaned}`;
}

function targetSignature(target) {
  if (!target) return '';
  return [target.role || '', target.automation_id || '', target.name || '', target.selector || '']
    .join('|')
    .toLowerCase();
}

function normalizeTrace(events) {
  const sorted = [...events].sort((a, b) => a.sequence - b.sequence);
  const annotations = [];
  const actionable = [];

  for (const ev of sorted) {
    if (ev.action.type === 'annotate') {
      annotations.push({
        event_id: ev.event_id,
        session_id: ev.session_id,
        text: ev.annotation || (typeof ev.action.value === 'string' ? ev.action.value : ''),
      });
      continue;
    }
    if (ev.annotation) {
      annotations.push({
        event_id: ev.event_id,
        session_id: ev.session_id,
        text: ev.annotation,
      });
    }

    const prev = actionable[actionable.length - 1];
    // Deduplicate consecutive wait events
    if (ev.action.type === 'wait' && prev && prev.action.type === 'wait') {
      continue;
    }
    // Deduplicate consecutive locate on identical target
    if (
      ev.action.type === 'locate' &&
      prev &&
      prev.action.type === 'locate' &&
      targetSignature(ev.action.target) === targetSignature(prev.action.target)
    ) {
      continue;
    }
    // Deduplicate consecutive stop events
    if (ev.action.type === 'stop' && prev && prev.action.type === 'stop') {
      continue;
    }
    actionable.push(ev);
  }

  return { actionable, annotations };
}

function inferValueType(values) {
  if (values.every((v) => typeof v === 'boolean')) return 'boolean';
  if (values.every((v) => typeof v === 'number' && Number.isFinite(v))) return 'number';
  return 'string';
}

function buildTargetObject(targets) {
  const valid = targets.filter(Boolean);
  if (valid.length === 0) return undefined;
  const base = valid[0];
  const out = {};
  if (base.role) out.role = base.role;
  if (base.name) out.name = base.name;
  if (base.automation_id) out.automation_id = base.automation_id;
  if (base.selector) out.selector = base.selector;

  const aliases = new Set();
  for (const t of valid.slice(1)) {
    if (t.name && t.name !== out.name) aliases.add(t.name);
    if (t.selector && t.selector !== out.selector) aliases.add(t.selector);
  }
  if (aliases.size > 0) out.aliases = [...aliases];
  return Object.keys(out).length > 0 ? out : undefined;
}

function compileTraces(traces, options = {}) {
  const fail = (errors) => ({
    ok: false,
    errors,
    procedure: null,
    provenance: null,
    inputsSchema: null,
    outputsSchema: null,
    manifest: null,
  });

  if (!Array.isArray(traces) || traces.length === 0) {
    return fail(['traces must be a non-empty array of event arrays']);
  }

  const errors = [];
  for (let tIdx = 0; tIdx < traces.length; tIdx += 1) {
    const trace = traces[tIdx];
    if (!Array.isArray(trace) || trace.length === 0) {
      errors.push(`traces[${tIdx}] must be a non-empty array of DemoEvents`);
      continue;
    }
    for (let eIdx = 0; eIdx < trace.length; eIdx += 1) {
      const ev = trace[eIdx];
      const check = validateDemoEvent(ev);
      if (!check.valid) {
        for (const err of check.errors) {
          errors.push(`traces[${tIdx}][${eIdx}]: ${err}`);
        }
        continue;
      }
      if (ev.privacy.redacted !== true) {
        errors.push(`traces[${tIdx}][${eIdx}]: event refused because privacy.redacted !== true`);
      }
      if (ev.privacy.blocked === true || ev.privacy.classification === 'uncertain') {
        errors.push(
          `traces[${tIdx}][${eIdx}]: event refused because privacy classification is uncertain/blocked`
        );
      }
      if (ev.outcome.status === 'blocked') {
        errors.push(`traces[${tIdx}][${eIdx}]: event refused because outcome.status is blocked`);
      }
    }
  }

  if (errors.length > 0) return fail(errors);

  const normalized = traces.map(normalizeTrace);
  const baseEvents = normalized[0].actionable;
  if (baseEvents.length === 0) {
    return fail(['traces contain no actionable events after normalization']);
  }

  // Align steps across 1..N traces against the base trace
  const alignedGroups = [];
  const cursors = normalized.map(() => 0);

  for (let i = 0; i < baseEvents.length; i += 1) {
    const baseEv = baseEvents[i];
    const baseSig = `${baseEv.action.type}:${targetSignature(baseEv.action.target)}`;
    const group = [baseEv];

    for (let tIdx = 1; tIdx < normalized.length; tIdx += 1) {
      const list = normalized[tIdx].actionable;
      let matchIdx = -1;
      for (let j = cursors[tIdx]; j < list.length; j += 1) {
        const sig = `${list[j].action.type}:${targetSignature(list[j].action.target)}`;
        if (sig === baseSig || list[j].action.type === baseEv.action.type) {
          matchIdx = j;
          break;
        }
      }
      if (matchIdx >= 0) {
        group.push(list[matchIdx]);
        cursors[tIdx] = matchIdx + 1;
      }
    }
    alignedGroups.push(group);
  }

  const singleDemo = traces.length === 1;
  const firstEvent = traces[0][0];
  const skillId = slugifyId(options.id || options.skillId || firstEvent.application.id);
  const version = options.version || '0.1.0';
  const createdAt = (options.now ? new Date(options.now) : new Date()).toISOString();

  const origins = new Set(Array.isArray(options.allowedOrigins) ? options.allowedOrigins : []);
  for (const trace of traces) {
    for (const ev of trace) {
      if (ev.application.origin) origins.add(ev.application.origin);
    }
  }
  if (origins.size === 0) origins.add(firstEvent.application.id);

  const procKind = ['web', 'windows-uia', 'linux-atspi', 'macos-ax', 'api'].includes(
    firstEvent.application.kind
  )
    ? firstEvent.application.kind
    : undefined;

  const inputs = {};
  const usedParamNames = new Set();
  const steps = [];
  const assertions = [];
  const highImpactStepSet = new Set(
    Array.isArray(options.highImpactSteps) ? options.highImpactSteps : []
  );
  let hasAssertStep = false;

  for (let idx = 0; idx < alignedGroups.length; idx += 1) {
    const group = alignedGroups[idx];
    const rep = group[0];
    const stepId = `step_${idx + 1}_${rep.action.type}`;
    const action = rep.action.type;
    const target = buildTargetObject(group.map((g) => g.action.target));

    const values = group.map((g) => g.action.value).filter((v) => v !== undefined && v !== null);
    const distinctValues = new Set(values.map((v) => String(v)));
    const explicitKey = group.map((g) => g.action.input_key).find(Boolean);
    const shouldParameterize =
      Boolean(explicitKey) || (!singleDemo && distinctValues.size >= 2 && values.length > 0);

    let args;
    if (shouldParameterize) {
      let paramName = toParamName(
        explicitKey || (target && (target.name || target.automation_id)) || `param_${idx + 1}`,
        `param_${idx + 1}`
      );
      if (usedParamNames.has(paramName)) {
        paramName = `${paramName}_${idx + 1}`;
      }
      usedParamNames.add(paramName);
      inputs[paramName] = {
        type: values.length > 0 ? inferValueType(values) : 'string',
        required: true,
      };
      if (action === 'navigate') {
        args = { url: `\${inputs.${paramName}}` };
      } else {
        args = { value: `\${inputs.${paramName}}` };
      }
    } else if (action === 'navigate') {
      const urlVal = values[0] || rep.application.origin;
      if (urlVal !== undefined) args = { url: urlVal };
    } else if (action === 'wait') {
      args = { ms: typeof values[0] === 'number' ? values[0] : 500 };
    } else if (action === 'assert') {
      args = values[0] !== undefined ? { equals: values[0] } : { status: 'confirmed' };
    } else if (values.length > 0) {
      args = { value: values[0] };
    }

    const step = {
      id: stepId,
      action,
      ...(target ? { target } : {}),
      ...(args ? { args } : {}),
      provenance_source: rep.actor === 'human' && rep.annotation ? 'human-stated' : 'observed',
    };

    if (highImpactStepSet.has(stepId) || highImpactStepSet.has(action)) {
      step.high_impact = true;
      step.scope = options.scope || `${skillId}.${action}`;
    }

    if (action === 'assert') {
      hasAssertStep = true;
      assertions.push({
        id: `assert-${assertions.length + 1}`,
        kind: step.provenance_source,
        statement: `Verify ${target?.name || target?.selector || 'application state'}`,
        evidence_refs: group.map((g) => `${g.session_id}:${g.event_id}`),
        approved_by: null,
      });
    }

    steps.push(step);
  }

  // Ensure at least one reachable assert step before SUCCEEDED
  if (!hasAssertStep) {
    const stopIdx = steps.findIndex((s) => s.action === 'stop');
    const assertStep = {
      id: `step_${steps.length + 1}_assert`,
      action: 'assert',
      args: { status: 'confirmed' },
      provenance_source: 'model-hypothesis',
    };
    if (stopIdx >= 0) {
      steps.splice(stopIdx, 0, assertStep);
    } else {
      steps.push(assertStep);
    }
    assertions.push({
      id: `assert-${assertions.length + 1}`,
      kind: 'model-hypothesis',
      statement: `Confirm final state for ${skillId}`,
      evidence_refs: traces.map((t) => `${t[0].session_id}:${t[t.length - 1].event_id}`),
      approved_by: null,
    });
  }

  // Ensure a trailing stop step
  if (steps[steps.length - 1].action !== 'stop') {
    steps.push({
      id: `step_${steps.length + 1}_stop`,
      action: 'stop',
      provenance_source: 'observed',
    });
  }

  // Link next pointers cleanly
  for (let i = 0; i < steps.length - 1; i += 1) {
    if (steps[i].action !== 'stop' && steps[i].action !== 'branch') {
      steps[i].next = steps[i + 1].id;
    }
  }

  // Collect human-stated annotations into provenance assertions
  for (const norm of normalized) {
    for (const note of norm.annotations) {
      if (!note.text || !note.text.trim()) continue;
      assertions.push({
        id: `note-${assertions.length + 1}`,
        kind: 'human-stated',
        statement: note.text.trim(),
        evidence_refs: [`${note.session_id}:${note.event_id}`],
        approved_by: null,
      });
    }
  }

  const procedure = {
    schema_version: '1.0',
    id: skillId,
    version,
    status: singleDemo ? 'draft' : 'candidate',
    single_demo_hypothesis: singleDemo,
    target_app: {
      id: options.targetAppId || firstEvent.application.id,
      ...(procKind ? { kind: procKind } : {}),
      allowed_origins: [...origins],
    },
    limits: {
      max_steps: Math.min(100, Math.max(steps.length * 2, 20)),
      timeout_ms: options.timeoutMs || 30000,
    },
    ...(Object.keys(inputs).length > 0 ? { inputs } : {}),
    entry_step: steps[0].id,
    steps,
  };

  const provenance = {
    schema_version: '1.0',
    skill_id: skillId,
    version,
    created_at: createdAt,
    single_demo_hypothesis: singleDemo,
    demo_sessions: traces.map((trace) => ({
      session_id: trace[0].session_id,
      trace_sha256: sha256(canonicalJson(trace)),
      event_count: trace.length,
      redacted: true,
    })),
    assertions,
    promotion: null,
  };

  const procVal = validateProcedure(procedure);
  const provVal = validateProvenance(provenance);
  if (!procVal.valid || !provVal.valid) {
    return fail([...procVal.errors, ...provVal.errors]);
  }

  const inputsSchema = {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    type: 'object',
    additionalProperties: false,
    required: Object.entries(inputs)
      .filter(([, def]) => def.required)
      .map(([name]) => name),
    properties: Object.fromEntries(
      Object.entries(inputs).map(([name, def]) => [
        name,
        { type: def.type, ...(def.format ? { format: def.format } : {}) },
      ])
    ),
  };

  const outputsSchema = {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    type: 'object',
    additionalProperties: false,
    properties: {
      state: { type: 'string' },
      completedSteps: { type: 'array', items: { type: 'string' } },
      outputs: { type: 'object' },
    },
  };

  const manifest = {
    schema_version: '1.0',
    id: procedure.id,
    version: procedure.version,
    status: procedure.status,
    single_demo_hypothesis: procedure.single_demo_hypothesis,
    target_app: procedure.target_app,
    entry_step: procedure.entry_step,
    step_count: procedure.steps.length,
    created_at: createdAt,
    promotion: null,
  };

  return {
    ok: true,
    errors: [],
    procedure,
    provenance,
    inputsSchema,
    outputsSchema,
    manifest,
  };
}

function renderSopMarkdown(procedure, provenance) {
  const lines = [
    `# SOP: ${procedure.id} (v${procedure.version})`,
    '',
    `- **Status:** \`${procedure.status}\``,
    `- **Single-demo hypothesis:** ${Boolean(procedure.single_demo_hypothesis)}`,
    `- **Target App:** \`${procedure.target_app.id}\`${procedure.target_app.kind ? ` (${procedure.target_app.kind})` : ''}`,
    `- **Allowed Origins:** ${procedure.target_app.allowed_origins.map((o) => `\`${o}\``).join(', ')}`,
    `- **Limits:** max_steps=${procedure.limits.max_steps}, timeout_ms=${procedure.limits.timeout_ms}`,
    '',
  ];

  if (procedure.inputs && Object.keys(procedure.inputs).length > 0) {
    lines.push('## Inputs', '');
    lines.push('| Name | Type | Required |');
    lines.push('| --- | --- | --- |');
    for (const [name, def] of Object.entries(procedure.inputs)) {
      lines.push(`| \`${name}\` | \`${def.type}\` | ${def.required ? 'yes' : 'no'} |`);
    }
    lines.push('');
  }

  lines.push('## Steps', '');
  procedure.steps.forEach((step, idx) => {
    const targetDesc = step.target
      ? [step.target.role, step.target.name, step.target.automation_id, step.target.selector]
          .filter(Boolean)
          .join(' / ')
      : '';
    const argsDesc = step.args ? ` args=\`${JSON.stringify(step.args)}\`` : '';
    const impactDesc = step.high_impact ? ` **[HIGH IMPACT: ${step.scope || 'scoped'}]**` : '';
    const sourceDesc = step.provenance_source ? ` _(${step.provenance_source})_` : '';
    lines.push(
      `${idx + 1}. **\`${step.id}\`** — \`${step.action}\`${targetDesc ? ` on ${targetDesc}` : ''}${argsDesc}${impactDesc}${sourceDesc}`
    );
  });

  if (provenance && Array.isArray(provenance.assertions) && provenance.assertions.length > 0) {
    lines.push('', '## Provenance & Assertions', '');
    for (const item of provenance.assertions) {
      lines.push(
        `- **${item.id}** [${item.kind}]: ${item.statement} (refs: ${item.evidence_refs.join(', ')})`
      );
    }
  }

  lines.push('');
  return lines.join('\n');
}

function escapeUatText(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function buildUatSpecFromProcedure(procedure, options = {}) {
  const rawId = `${procedure.id}-${procedure.version}`.toLowerCase().replace(/[^a-z0-9.-]+/g, '-');
  const specId = /^[a-z0-9][a-z0-9.-]{2,80}$/.test(rawId)
    ? rawId
    : `teach-${procedure.id}`.slice(0, 80);

  const firstOrigin = procedure.target_app.allowed_origins[0];
  const hasHttpUrl = /^https?:\/\//.test(String(firstOrigin || ''));

  const steps = procedure.steps.map((step, idx) => {
    const cleanStepId = step.id
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .slice(0, 60);
    const targetLabel =
      (step.target && (step.target.name || step.target.automation_id || step.target.selector)) ||
      procedure.target_app.id;
    const isMutating =
      ['fill', 'invoke', 'navigate'].includes(step.action) || Boolean(step.high_impact);

    const out = {
      id: cleanStepId || `step-${idx + 1}`,
      title: `${step.action} ${escapeUatText(targetLabel)}`.slice(0, 120),
      writes: isMutating,
      where: [`In application <code>${escapeUatText(procedure.target_app.id)}</code>`],
      do: [`Perform <code>${escapeUatText(step.action)}</code> on ${escapeUatText(targetLabel)}`],
      expect: [
        {
          id: 'a',
          text: `Step <code>${escapeUatText(step.id)}</code> completes without policy or target errors`,
        },
      ],
    };

    if (step.high_impact) {
      out.warning = `High-impact action (${escapeUatText(step.scope || 'scoped')}) requires explicit approval.`;
    }
    if (isMutating) {
      out.verify = {
        kind: 'manual',
        text: `Verify state change after ${step.action} on ${escapeUatText(targetLabel)}`,
      };
    }
    return out;
  });

  return {
    schema: 'bmad-plus/uat-spec/2',
    id: specId,
    product: options.product || procedure.target_app.id,
    versions: [procedure.version],
    language: options.language || 'en',
    title: options.title || `Teach Verification: ${procedure.id}`,
    environment: {
      name: options.environmentName || procedure.target_app.id,
      ...(hasHttpUrl ? { url: firstOrigin } : {}),
    },
    steps,
  };
}

module.exports = {
  compileTraces,
  renderSopMarkdown,
  buildUatSpecFromProcedure,
};
