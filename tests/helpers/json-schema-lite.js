'use strict';
/**
 * A small JSON Schema (draft 2020-12) validator for the keywords the pack schemas use.
 * Test support only: it lets suites check shipped schemas without a new dependency.
 * Unknown keywords are reported, so a schema cannot silently rely on an unchecked rule.
 */

const KNOWN = new Set([
  '$schema',
  '$id',
  '$ref',
  '$defs',
  'title',
  'description',
  'type',
  'enum',
  'const',
  'properties',
  'required',
  'additionalProperties',
  'propertyNames',
  'items',
  'prefixItems',
  'minItems',
  'maxItems',
  'uniqueItems',
  'minLength',
  'maxLength',
  'pattern',
  'minimum',
  'maximum',
  'oneOf',
  'anyOf',
  'allOf',
  'not',
  'if',
  'then',
  'else',
]);

const typeOf = (v) =>
  v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v;

function matchesType(value, type) {
  const actual = typeOf(value);
  return type === actual || (type === 'number' && actual === 'integer');
}

function validate(root, data) {
  const errors = [];
  const resolve = (ref) => {
    if (!ref.startsWith('#/')) throw new Error('Only local references are supported: ' + ref);
    return ref
      .slice(2)
      .split('/')
      .reduce((node, key) => node[key], root);
  };
  function check(schema, value, at) {
    if (schema === true) return [];
    if (schema === false) return [at + ': no value is allowed here'];
    const out = [];
    for (const key of Object.keys(schema))
      if (!KNOWN.has(key)) throw new Error('Unsupported schema keyword ' + key + ' at ' + at);
    if (schema.$ref) out.push(...check(resolve(schema.$ref), value, at));
    if (schema.type !== undefined) {
      const types = Array.isArray(schema.type) ? schema.type : [schema.type];
      if (!types.some((t) => matchesType(value, t))) return [at + ': expected ' + types.join('|')];
    }
    if (schema.enum && !schema.enum.some((e) => JSON.stringify(e) === JSON.stringify(value)))
      out.push(at + ': not one of ' + JSON.stringify(schema.enum));
    if ('const' in schema && JSON.stringify(schema.const) !== JSON.stringify(value))
      out.push(at + ': expected ' + JSON.stringify(schema.const));
    if (typeof value === 'string') {
      const n = [...value].length;
      if (schema.minLength !== undefined && n < schema.minLength) out.push(at + ': too short');
      if (schema.maxLength !== undefined && n > schema.maxLength) out.push(at + ': too long');
      if (schema.pattern && !new RegExp(schema.pattern, 'u').test(value))
        out.push(at + ': does not match ' + schema.pattern);
    }
    if (typeof value === 'number') {
      if (schema.minimum !== undefined && value < schema.minimum) out.push(at + ': below minimum');
      if (schema.maximum !== undefined && value > schema.maximum) out.push(at + ': above maximum');
    }
    if (Array.isArray(value)) {
      if (schema.minItems !== undefined && value.length < schema.minItems)
        out.push(at + ': too few items');
      if (schema.maxItems !== undefined && value.length > schema.maxItems)
        out.push(at + ': too many items');
      if (schema.uniqueItems && new Set(value.map((v) => JSON.stringify(v))).size !== value.length)
        out.push(at + ': items repeat');
      const prefix = schema.prefixItems || [];
      value.forEach((item, i) => {
        if (i < prefix.length) out.push(...check(prefix[i], item, at + '/' + i));
        else if (schema.items !== undefined) out.push(...check(schema.items, item, at + '/' + i));
      });
    }
    if (typeOf(value) === 'object') {
      for (const key of schema.required || [])
        if (!Object.hasOwn(value, key)) out.push(at + ': missing ' + key);
      for (const [key, item] of Object.entries(value)) {
        const where = at + '/' + key;
        if (schema.propertyNames) out.push(...check(schema.propertyNames, key, where + ' (name)'));
        if (schema.properties && Object.hasOwn(schema.properties, key))
          out.push(...check(schema.properties[key], item, where));
        else if (schema.additionalProperties !== undefined)
          out.push(...check(schema.additionalProperties, item, where));
      }
    }
    for (const sub of schema.allOf || []) out.push(...check(sub, value, at));
    if (schema.anyOf && !schema.anyOf.some((sub) => !check(sub, value, at).length))
      out.push(at + ': matches none of anyOf');
    if (schema.oneOf && schema.oneOf.filter((sub) => !check(sub, value, at).length).length !== 1)
      out.push(at + ': must match exactly one of oneOf');
    if (schema.not && !check(schema.not, value, at).length)
      out.push(at + ': matches a forbidden schema');
    if (schema.if) {
      const branch = check(schema.if, value, at).length ? schema.else : schema.then;
      if (branch) out.push(...check(branch, value, at));
    }
    return out;
  }
  errors.push(...check(root, data, '#'));
  return errors;
}

module.exports = { validate };
