/**
 * Fail-closed redaction for BMAD+ Teach & Learn demonstration events and traces.
 * Reuses the core `./redact` floor and adds field-level classification, Luhn card
 * detection, OTP/PIN handling, and fail-closed blocking for uncertain events.
 */
'use strict';

const { MARK, redact } = require('./redact');

const BLOCKED_MARK = '[BLOCKED_UNCERTAIN]';

const SECRET_FIELD_NAMES = new Set([
  'password',
  'passwd',
  'pwd',
  'secret',
  'token',
  'otp',
  'mfa',
  'cvv',
  'pin',
  'apikey',
  'api_key',
  'authorization',
  'cookie',
  'ssn',
  'iban',
  'passcode',
  'passphrase',
]);

const LONG_SECRET_SUBSTRINGS = [
  'password',
  'passwd',
  'secret',
  'apikey',
  'api_key',
  'authorization',
  'passphrase',
  'passcode',
];

const DEFAULT_SECRET_PATTERNS = [
  {
    kind: 'private-key',
    pattern:
      /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z0-9 ]*PRIVATE KEY-----|$)/g,
  },
  {
    kind: 'url-credentials',
    pattern: /\b[a-z][a-z0-9+.-]{1,20}:\/\/[^\s/?#@:]+:[^\s/?#@]+@/gi,
  },
  {
    kind: 'authorization',
    pattern:
      /\b(?:authorization|proxy-authorization)\s*[:=]\s*(?:bearer|basic|token|digest)\s+[A-Za-z0-9._~+/=-]{8,}/gi,
  },
  {
    kind: 'bearer',
    pattern: /\bbearer\s+[A-Za-z0-9._~+/=-]{8,}/gi,
  },
  {
    kind: 'jwt',
    pattern: /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g,
  },
  {
    kind: 'sk-token',
    pattern: /\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{16,}\b/g,
  },
  {
    kind: 'gh-token',
    pattern: /\bgh[pousr]_[A-Za-z0-9]{20,}\b/g,
  },
  {
    kind: 'github-pat',
    pattern: /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g,
  },
  {
    kind: 'aws-access-key',
    pattern: /\bAKIA[0-9A-Z]{16}\b/g,
  },
  {
    kind: 'credit-card',
    pattern: /\b(?:\d[ -]?){12,18}\d\b/g,
  },
];

const OTP_CODE_RE = /^\s*\d{4,8}\s*$/;

function cloneValue(value) {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(cloneValue);
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    out[k] = cloneValue(v);
  }
  return out;
}

function passesLuhn(digits) {
  if (digits.length < 13 || digits.length > 19) return false;
  let sum = 0;
  let alternate = false;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    let n = digits.charCodeAt(i) - 48;
    if (n < 0 || n > 9) return false;
    if (alternate) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    alternate = !alternate;
  }
  return sum % 10 === 0;
}

function isSecretFieldName(name) {
  if (typeof name !== 'string' || !name.trim()) return false;
  const normalized = name.trim();
  const lower = normalized.toLowerCase();
  if (SECRET_FIELD_NAMES.has(lower)) return true;

  // Split camelCase and separators to avoid false positives on substrings like "spinner"
  const spaced = normalized.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();
  const tokens = spaced.split(/[^a-z0-9]+/).filter(Boolean);
  for (const token of tokens) {
    const base = token.replace(/\d+$/, '');
    if (SECRET_FIELD_NAMES.has(token) || (base && SECRET_FIELD_NAMES.has(base))) {
      return true;
    }
  }
  // Check adjacent pairs like "api" + "key" -> "api_key"
  for (let i = 0; i < tokens.length - 1; i += 1) {
    const joined = `${tokens[i]}_${tokens[i + 1]}`;
    if (SECRET_FIELD_NAMES.has(joined) || SECRET_FIELD_NAMES.has(tokens[i] + tokens[i + 1])) {
      return true;
    }
  }

  for (const word of LONG_SECRET_SUBSTRINGS) {
    if (lower.includes(word)) return true;
  }
  return false;
}

function classifyField({ name, role, isPassword, classification } = {}) {
  if (isPassword === true) return 'secret';
  if (typeof role === 'string' && role.toLowerCase().includes('password')) return 'secret';
  if (isSecretFieldName(name)) return 'secret';
  if (classification === 'secret') return 'secret';
  if (classification === 'uncertain') return 'uncertain';
  if (classification === 'synthetic') return 'synthetic';
  if (classification === 'safe') return 'safe';
  if (classification !== undefined && classification !== null) return 'uncertain';
  if (name || role) return 'safe';
  return 'uncertain';
}

function redactStringWithPatterns(input) {
  if (typeof input !== 'string') return { text: input, count: 0, kinds: [] };
  const kinds = [];
  let count = 0;

  // First pass: core ./redact floor
  const base = redact(input);
  let text = base.text;
  for (const [kind, n] of Object.entries(base.found)) {
    if (kind === 'truncated' || !n) continue;
    count += n;
    kinds.push(kind);
  }

  // Second pass: Teach-specific patterns (short bearer, Luhn cards, etc.)
  for (const rule of DEFAULT_SECRET_PATTERNS) {
    if (rule.kind === 'private-key' || rule.kind === 'url-credentials') continue;
    const re = new RegExp(rule.pattern.source, rule.pattern.flags);
    text = text.replace(re, (match) => {
      if (match.includes(MARK)) return match;
      if (rule.kind === 'credit-card') {
        const digits = match.replace(/[ -]/g, '');
        if (!passesLuhn(digits)) return match;
        count += 1;
        kinds.push('credit-card');
        return MARK;
      }
      if (rule.kind === 'bearer') {
        count += 1;
        kinds.push('bearer');
        return `Bearer ${MARK}`;
      }
      if (rule.kind === 'authorization') {
        count += 1;
        kinds.push('authorization');
        return `Authorization: ${MARK}`;
      }
      count += 1;
      kinds.push(rule.kind);
      return MARK;
    });
  }

  return { text, count, kinds: [...new Set(kinds)] };
}

function mergeReasons(existing, additions) {
  const set = new Set(Array.isArray(existing) ? existing : []);
  for (const reason of additions) {
    if (reason) set.add(reason);
  }
  return [...set];
}

function redactFreeTextFields(event, reasons) {
  let count = 0;
  const redactField = (obj, key) => {
    if (!obj || typeof obj[key] !== 'string') return;
    const res = redactStringWithPatterns(obj[key]);
    if (res.count > 0) {
      obj[key] = res.text;
      count += res.count;
      for (const k of res.kinds) reasons.push(k);
    }
  };

  redactField(event, 'annotation');
  redactField(event.application, 'window_title');
  redactField(event.application, 'origin');
  redactField(event.action && event.action.target, 'name');
  if (event.outcome && Array.isArray(event.outcome.evidence)) {
    event.outcome.evidence = event.outcome.evidence.map((entry) => {
      if (typeof entry !== 'string') return entry;
      const res = redactStringWithPatterns(entry);
      if (res.count > 0) {
        count += res.count;
        for (const k of res.kinds) reasons.push(k);
      }
      return res.text;
    });
  }
  return count;
}

function redactEvent(rawEvent) {
  const event = cloneValue(rawEvent && typeof rawEvent === 'object' ? rawEvent : {});
  if (!event.privacy || typeof event.privacy !== 'object') {
    event.privacy = { classification: 'uncertain', redacted: false };
  }
  if (!event.outcome || typeof event.outcome !== 'object') {
    event.outcome = { status: 'blocked' };
  }
  if (!event.action || typeof event.action !== 'object') {
    event.action = { type: 'annotate' };
  }

  const reasons = [];
  let redactedCount = 0;

  // Fail-closed on uncertain classification
  const rawClassification = event.privacy.classification;
  if (
    rawClassification === 'uncertain' ||
    !['synthetic', 'safe', 'secret', 'uncertain'].includes(rawClassification)
  ) {
    if (event.action.value !== undefined && event.action.value !== null) {
      if (event.action.value !== BLOCKED_MARK) {
        event.action.value = BLOCKED_MARK;
        redactedCount += 1;
      }
    } else {
      event.action.value = BLOCKED_MARK;
    }
    redactedCount += redactFreeTextFields(event, reasons);
    reasons.push('uncertain-classification');
    event.privacy.classification = 'uncertain';
    event.privacy.redacted = true;
    event.privacy.blocked = true;
    event.privacy.redaction_reasons = mergeReasons(event.privacy.redaction_reasons, reasons);
    event.outcome.status = 'blocked';
    return {
      ok: false,
      status: 'blocked-uncertain',
      event,
      redactedCount,
      reasons: [...new Set(reasons)],
    };
  }

  const target = event.action.target || {};
  const fieldSignals = [
    target.name,
    target.automation_id,
    target.selector,
    target.field_kind,
    event.action.input_key,
  ];
  const anySecretName = fieldSignals.some((signal) => isSecretFieldName(signal));
  const isPassword = target.is_password === true;
  const fieldClass = classifyField({
    name: fieldSignals.find((s) => isSecretFieldName(s)) || target.name || event.action.input_key,
    role: target.role,
    isPassword,
    classification: rawClassification,
  });

  const isSecret = fieldClass === 'secret' || anySecretName || isPassword;
  if (isPassword) reasons.push('password-field');
  if (anySecretName) reasons.push('secret-field-name');
  if (rawClassification === 'secret') reasons.push('secret-classification');

  const val = event.action.value;
  if (val !== undefined && val !== null) {
    if (isSecret) {
      if (typeof val === 'string' && OTP_CODE_RE.test(val)) {
        reasons.push('otp-code');
      }
      if (val !== MARK) {
        event.action.value = MARK;
        redactedCount += 1;
      }
      event.privacy.classification = 'secret';
    } else if (typeof val === 'string') {
      const res = redactStringWithPatterns(val);
      if (res.count > 0) {
        event.action.value = res.text;
        redactedCount += res.count;
        for (const k of res.kinds) reasons.push(k);
        event.privacy.classification = 'secret';
      }
    }
  } else if (isSecret) {
    event.privacy.classification = 'secret';
  }

  redactedCount += redactFreeTextFields(event, reasons);

  event.privacy.redacted = true;
  if (reasons.length > 0) {
    event.privacy.redaction_reasons = mergeReasons(event.privacy.redaction_reasons, reasons);
  }

  return {
    ok: true,
    status: redactedCount > 0 ? 'redacted' : 'clean',
    event,
    redactedCount,
    reasons: [...new Set(reasons)],
  };
}

function redactTrace(events) {
  if (!Array.isArray(events)) {
    return { ok: false, events: [], blockedCount: 0, redactedCount: 0 };
  }
  const redactedEvents = [];
  let blockedCount = 0;
  let redactedCount = 0;

  for (const ev of events) {
    const res = redactEvent(ev);
    redactedEvents.push(res.event);
    redactedCount += res.redactedCount;
    if (!res.ok) blockedCount += 1;
  }

  return {
    ok: blockedCount === 0,
    events: redactedEvents,
    blockedCount,
    redactedCount,
  };
}

module.exports = {
  DEFAULT_SECRET_PATTERNS,
  isSecretFieldName,
  classifyField,
  redactEvent,
  redactTrace,
};
