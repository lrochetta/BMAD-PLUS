'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  checkSources,
  checkReferenceList,
  checkIsbn,
  checkDoi,
  checkUrl,
  STATUSES,
  FINDING_CODES,
  MAX_INPUT_BYTES,
} = require('../../tools/cli/lib/ghostwriter-sources');
const { runSources } = require('../../tools/cli/lib/ghostwriter-sources-cli');

const ROOT = path.join(__dirname, '..', '..');
const SCHEMA = JSON.parse(
  fs.readFileSync(
    path.join(ROOT, 'src/bmad-plus/packs/pack-ghostwriter/schemas/source-check.schema.json'),
    'utf8'
  )
);

// A small validator for the JSON Schema keywords the source-check schema uses.
function validate(schema, value, at = '$', root = schema) {
  if (schema.$ref) return validate(resolveRef(root, schema.$ref), value, at, root);
  const errors = [];
  const type = value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value;
  if (schema.const !== undefined && value !== schema.const) errors.push(at + ' const');
  if (schema.enum && !schema.enum.includes(value)) errors.push(at + ' enum ' + value);
  if (schema.anyOf && !schema.anyOf.some((s) => validate(s, value, at, root).length === 0))
    errors.push(at + ' anyOf');
  if (schema.type) {
    const ok = schema.type === 'integer' ? Number.isInteger(value) : schema.type === type;
    if (!ok) return [at + ' type ' + schema.type];
  }
  if (type === 'string') {
    if (schema.minLength !== undefined && [...value].length < schema.minLength)
      errors.push(at + ' minLength');
    if (schema.maxLength !== undefined && [...value].length > schema.maxLength)
      errors.push(at + ' maxLength');
    if (schema.pattern && !new RegExp(schema.pattern, 'u').test(value))
      errors.push(at + ' pattern');
  }
  if (type === 'number' && schema.minimum !== undefined && value < schema.minimum)
    errors.push(at + ' minimum');
  if (type === 'array') {
    if (schema.minItems !== undefined && value.length < schema.minItems)
      errors.push(at + ' minItems');
    if (schema.items)
      value.forEach((item, i) =>
        errors.push(...validate(schema.items, item, at + '[' + i + ']', root))
      );
  }
  if (type === 'object') {
    for (const key of schema.required || [])
      if (!(key in value)) errors.push(at + ' missing ' + key);
    for (const [key, item] of Object.entries(value)) {
      if (schema.propertyNames)
        errors.push(...validate(schema.propertyNames, key, at + '.' + key, root));
      if (schema.properties && key in schema.properties)
        errors.push(...validate(schema.properties[key], item, at + '.' + key, root));
      else if (schema.additionalProperties === false) errors.push(at + ' extra ' + key);
      else if (typeof schema.additionalProperties === 'object')
        errors.push(...validate(schema.additionalProperties, item, at + '.' + key, root));
    }
  }
  return errors;
}

function resolveRef(root, ref) {
  return ref
    .replace(/^#\//, '')
    .split('/')
    .reduce((node, part) => node[part], root);
}

function expectValid(result) {
  expect(validate(SCHEMA, result)).toEqual([]);
  return result;
}

const codes = (result) => result.findings.map((f) => f.code);
const ref = (result, id) => result.references.find((r) => r.id === id);

describe('identifier checks', () => {
  test('ISBN-13 and ISBN-10 checksums, with and without separators', () => {
    expect(checkIsbn('978-2-84123-456-1')).toMatchObject({ valid: true, isbn13: '9782841234561' });
    expect(checkIsbn('979 10 234 5678 3')).toMatchObject({ valid: true });
    expect(checkIsbn('2-84123-456-8')).toMatchObject({ valid: true, isbn13: '9782841234561' });
    expect(checkIsbn('1-00-000001-x')).toMatchObject({ valid: true });
    expect(checkIsbn('978-2-84123-456-2')).toMatchObject({ valid: false, code: 'isbn-checksum' });
    expect(checkIsbn('2-84123-456-7')).toMatchObject({ valid: false, code: 'isbn-checksum' });
    expect(checkIsbn('97828412345')).toMatchObject({ valid: false, code: 'isbn-length' });
    expect(checkIsbn('10000X0010')).toMatchObject({ valid: false, code: 'isbn-character' });
    expect(checkIsbn('977284123456X')).toMatchObject({ valid: false, code: 'isbn-character' });
    expect(checkIsbn('9772841234561')).toMatchObject({ valid: false, code: 'isbn-prefix' });
  });

  test('DOI shape: numeric registrant, slash and a suffix with letters or digits', () => {
    expect(checkDoi('10.5555/ghost.2026.14')).toMatchObject({ valid: true });
    expect(checkDoi('10.12345.6/x-1')).toMatchObject({ valid: true });
    expect(checkDoi('10.5555/ghost.2026.14).')).toMatchObject({
      valid: true,
      value: '10.5555/ghost.2026.14',
    });
    for (const bad of ['10.55/abc', '11.5555/abc', '10.5555/', '10.5555/..', '10.5555abc', 'doi'])
      expect(checkDoi(bad)).toMatchObject({ valid: false, code: 'doi-syntax' });
  });

  test('URL syntax with the WHATWG parser, schemes and host classes', () => {
    expect(checkUrl('https://example.org/guide_(draft)')).toMatchObject({
      valid: true,
      issues: [],
    });
    expect(checkUrl('www.example.org/a')).toMatchObject({ valid: true });
    expect(checkUrl('https:example.org')).toMatchObject({ valid: false, code: 'url-syntax' });
    expect(checkUrl('https://exa mple.org')).toMatchObject({ valid: false });
    expect(checkUrl('https://example/a')).toMatchObject({ valid: false, code: 'url-syntax' });
    expect(checkUrl('https://example.org/%zz')).toMatchObject({ valid: false, code: 'url-syntax' });
    expect(checkUrl('https://example.org:99999/')).toMatchObject({
      valid: false,
      code: 'url-syntax',
    });
    expect(checkUrl('javascript:alert(1)')).toMatchObject({ code: 'url-scheme-unsafe' });
    expect(checkUrl('file:///etc/passwd')).toMatchObject({ code: 'url-scheme-unsafe' });
    expect(checkUrl('ftp://files.example.org/a')).toMatchObject({ code: 'url-scheme-other' });
    expect(checkUrl('http://127.0.0.1:8080/x').issues).toEqual(['url-local-host']);
    expect(checkUrl('http://[::1]/x').issues).toEqual(['url-local-host']);
    expect(checkUrl('https://intranet.internal/x').issues).toEqual(['url-local-host']);
    expect(checkUrl('https://exämple.org/').issues).toEqual(['url-idn']);
  });

  test('a URL display never carries credentials, query values or a fragment', () => {
    const check = checkUrl('https://ana:s3cret@example.org/doc?token=abc123&lang=fr#part');
    expect(check.issues).toEqual(['url-credentials']);
    expect(check.display).toBe('https://example.org/doc?token=\u2026&lang=\u2026');
    expect(JSON.stringify(check)).not.toMatch(/s3cret|abc123|ana|part/);
  });
});

describe('document checks', () => {
  const doc = [
    '# Field notes',
    '',
    'Cold storage lowers losses [1]. Two later surveys agree [2, 3]. The harvest',
    'figure comes from the cooperative report [4].',
    '',
    '## References',
    '',
    '[1] Moreau, L. Keeping roots in winter. ISBN 978-2-84123-456-1.',
    '[2] Teixeira, R. Silo moisture. doi:10.5555/silo.2025.7',
    '[3] Okafor, B. Notes on cellars. ISBN 978-2-84123-456-2 (2019).',
    '',
  ].join('\n');

  test('statuses per reference and claim markers without a matching reference', () => {
    const result = expectValid(checkSources(doc));
    expect(result.status).toBe('ok');
    expect(result.verification).toEqual({ network: false, scope: 'format-only' });
    expect(ref(result, '1')).toMatchObject({ status: 'format-valid', citedBy: 1 });
    expect(ref(result, '2')).toMatchObject({ status: 'format-valid', citedBy: 1 });
    expect(ref(result, '3')).toMatchObject({ status: 'format-invalid', citedBy: 1 });
    expect(ref(result, '3').identifiers[0]).toMatchObject({ kind: 'isbn', value: '9782841234562' });
    expect(codes(result).sort()).toEqual(['isbn-checksum', 'marker-without-reference']);
    const missing = result.findings.find((f) => f.code === 'marker-without-reference');
    expect(missing).toMatchObject({ line: 4, status: 'needs-human', severity: 'major' });
    expect(missing.message).toContain('4');
    expect(result.counts.referencesByStatus).toEqual({
      unchecked: 0,
      'format-valid': 2,
      'format-invalid': 1,
      'needs-human': 0,
    });
  });

  test('a trailing year is not read as part of an ISBN', () => {
    const result = checkSources('## Sources\n\n- A book. ISBN 2-84123-456-8 2009.\n');
    expect(result.references[0].identifiers[0]).toMatchObject({
      value: '2841234568',
      status: 'format-valid',
      normalized: '9782841234561',
    });
  });

  test('a reference with no identifier stays unchecked rather than valid', () => {
    const result = expectValid(
      checkSources(
        'Text [1].\n\n## Bibliografía\n\n1. Ruiz, M. Cartas del puerto. Sevilla, 2004.\n'
      )
    );
    expect(result.references[0]).toMatchObject({ id: '1', status: 'unchecked', citedBy: 1 });
    expect(result.findings).toEqual([]);
  });

  test('duplicates by ISBN form, DOI case, URL form and text', () => {
    const result = expectValid(
      checkSources(
        [
          'A [1], B [2], C [3], D [4], E [5], F [6], G [7], H [8].',
          '',
          '## Referências',
          '',
          '1. Lima, C. Rios do sul. ISBN 2-84123-456-8.',
          '2. Lima, C. Rios do sul, 2a ed. ISBN 978-2-84123-456-1.',
          '3. Prado, J. doi:10.5555/AbC.1',
          '4. Prado, J. https://doi.org/10.5555/abc.1',
          '5. Página do arquivo. https://www.example.org/arquivo/',
          '6. Arquivo municipal. http://example.org/arquivo',
          '7. Souza, T. Mapas antigos da cidade velha. Recife, 1999.',
          '8. Souza, T. Mapas antigos da cidade velha, Recife, 1999',
        ].join('\n')
      )
    );
    const dupes = result.findings.filter((f) => f.code === 'duplicate-reference');
    expect(dupes.map((f) => [f.referenceId, f.relatedId])).toEqual([
      ['2', '1'],
      ['4', '3'],
      ['6', '5'],
      ['8', '7'],
    ]);
    expect(ref(result, '4')).toMatchObject({ status: 'needs-human', duplicateOf: '3' });
  });

  test('footnotes, ranges, author-date pairing and uncited references', () => {
    const text = [
      'First claim.[^a] Second claim [1-3]. As shown before (Martín, 2021), and again',
      '(Ferreira et al., 2018, p. 12). Unknown work (Castro, 2011). Bad range [9-70].',
      '',
      '[^a]: Field diary, entry of 2 March.',
      '[^b]: Never used.',
      '',
      '## Notas',
      '',
      '1. Martín, A. Un año en la costa. 2021.',
      '2. Ferreira, P.; Gomes, L. Correntes. 2018.',
      '3. Ibarra, S. Mareas. 2015.',
      '4. Unused, Q. Extra. 2000.',
    ].join('\n');
    const result = expectValid(checkSources(text));
    expect(ref(result, '^a')).toMatchObject({ kind: 'footnote', citedBy: 1 });
    expect(ref(result, '1').citedBy).toBe(2);
    expect(ref(result, '2').citedBy).toBe(2);
    expect(codes(result).sort()).toEqual([
      'author-date-unmatched',
      'marker-range',
      'marker-without-reference',
      'reference-not-cited',
      'reference-not-cited',
    ]);
    const uncited = result.findings.filter((f) => f.code === 'reference-not-cited');
    expect(uncited.map((f) => f.referenceId).sort()).toEqual(['4', '^b']);
  });

  test('open requests for a source in four languages', () => {
    const text =
      'Claim one [source needed]. Deux [à sourcer]. Tres [falta fuente]. Quatro [fonte pendente].';
    const result = expectValid(checkSources(text));
    expect(codes(result)).toEqual(Array(4).fill('source-request-open'));
    expect(
      result.markers.every((m) => m.kind === 'source-request' && m.status === 'needs-human')
    ).toBe(true);
  });

  test('links, checkboxes, code and comments are not citation markers', () => {
    const text = [
      '---',
      'title: [3]',
      '---',
      'See [1](https://example.org/one) and [the guide][2]. Done: [x] [ ]',
      'Inline \u0060array[4]\u0060 stays code.',
      '<!-- draft note [5] -->',
      '\u0060\u0060\u0060',
      'const x = list[6]; // doi:10.1/bad ISBN 123',
      '\u0060\u0060\u0060',
      '[2]: https://example.org/guide',
    ].join('\n');
    const result = expectValid(checkSources(text));
    expect(result.markers).toEqual([]);
    expect(codes(result)).toEqual([]);
  });

  test('identifiers in running text are syntax-checked without becoming references', () => {
    const result = expectValid(
      checkSources('Read doi:10.12/x first, then visit javascript:alert(1) or https:/broken.')
    );
    expect(result.references).toEqual([]);
    expect(codes(result)).toEqual(['doi-syntax', 'url-scheme-unsafe', 'url-syntax']);
  });

  test('offsets count code points and lines count CR, LF and CRLF', () => {
    const emoji = String.fromCodePoint(0x1f9ea);
    const text = emoji + ' Note.\r\nSecond' + emoji + ' line [7].\rThird.';
    const result = expectValid(checkSources(text));
    const finding = result.findings[0];
    expect(finding).toMatchObject({ code: 'marker-without-reference', line: 2, column: 14 });
    expect(Array.from(text).slice(finding.start, finding.end).join('')).toBe('[7]');
    expect(result.input).toEqual({
      bytes: Buffer.byteLength(text),
      codePoints: Array.from(text).length,
    });
  });

  test('French spacing and guillemets around a reference do not break it', () => {
    const nnbsp = String.fromCodePoint(0x202f);
    const text =
      'Le chiffre vient du rapport [1]' +
      nnbsp +
      '!\n\n## Références\n\n[1] « Rapport annuel », ISBN' +
      String.fromCodePoint(0xa0) +
      ': 978-2-84123-456-1' +
      nnbsp +
      ';\n';
    const result = expectValid(checkSources(text));
    expect(ref(result, '1')).toMatchObject({ status: 'format-valid', citedBy: 1 });
  });

  test('excerpts are opt-in and bounded', () => {
    expect(checkSources('## Sources\n\n- Some book, 2001.').references[0].excerpt).toBeUndefined();
    const long = '## Sources\n\n- ' + 'a'.repeat(1000);
    expect(checkSources(long, { excerpts: true }).references[0].excerpt).toHaveLength(300);
  });

  test('a section ends at the next heading of the same or a higher level', () => {
    const text = '## References\n\n1. A, 2000.\n\n## Appendix\n\n1. Step one [1].\n';
    const result = expectValid(checkSources(text));
    expect(result.references.map((r) => r.id)).toEqual(['1']);
    expect(ref(result, '1').citedBy).toBe(1);
  });

  test('an introduction paragraph in a list section is not a reference', () => {
    const text =
      'Claim [1].\n\n## Sources\n\nThe works below were read in 2026.\n\n1. Vale, D. Ponte. 2010.\n';
    const result = expectValid(checkSources(text));
    expect(result.references.map((r) => r.id)).toEqual(['1']);
  });

  test('duplicate labels and empty entries need a person', () => {
    const result = expectValid(
      checkSources('Claim [1].\n\n## References\n\n[1] First, 2001.\n[1]\n')
    );
    expect(codes(result).sort()).toEqual([
      'duplicate-reference-label',
      'reference-empty',
      'reference-not-cited',
    ]);
    expect(ref(result, '1').citedBy).toBe(1);
  });
});

describe('input safety and limits', () => {
  test('invalid UTF-8, oversize input and unsupported types are reported, not thrown', () => {
    expect(expectValid(checkSources(Buffer.from([0x61, 0xff, 0x62]))).status).toBe('invalid-input');
    expect(checkSources(Buffer.alloc(MAX_INPUT_BYTES + 1, 0x61)).status).toBe('invalid-input');
    expect(checkSources('a'.repeat(MAX_INPUT_BYTES + 1)).status).toBe('invalid-input');
    expect(checkSources(42).status).toBe('invalid-input');
    expect(checkReferenceList('nope').status).toBe('invalid-input');
    expect(checkReferenceList([{ text: 3 }]).status).toBe('invalid-input');
  });

  test('a UTF-8 byte order mark is kept in the offsets', () => {
    const text = String.fromCodePoint(0xfeff) + 'Claim [2].\n\n## References\n\n1. A, 2001.\n';
    const result = expectValid(checkSources(Buffer.from(text, 'utf8')));
    expect(result.references).toHaveLength(1);
    expect(result.findings[0]).toMatchObject({
      code: 'marker-without-reference',
      line: 1,
      column: 8,
      start: 7,
    });
  });

  test('findings are capped and the result says so', () => {
    const result = expectValid(checkSources('x [9] '.repeat(50), { maxFindings: 10 }));
    expect(result.status).toBe('truncated');
    expect(result.findings).toHaveLength(10);
    expect(result.counts.findings).toBe(50);
    expect(result.counts.byCode['marker-without-reference']).toBe(50);
  });

  test('the module opens no network connection', () => {
    const source = fs.readFileSync(path.join(ROOT, 'tools/cli/lib/ghostwriter-sources.js'), 'utf8');
    expect(source).not.toMatch(
      /require\(['"](?:node:)?(?:https?|net|tls|dns|dgram|http2|child_process)['"]\)/
    );
    expect(source).not.toMatch(/\bfetch\s*\(/);
    const original = global.fetch;
    global.fetch = jest.fn();
    try {
      checkSources('[1] https://example.org doi:10.5555/a ISBN 978-2-84123-456-1');
      expect(global.fetch).not.toHaveBeenCalled();
    } finally {
      global.fetch = original;
    }
  });

  test('results are deterministic and carry no score, verdict or authorship field', () => {
    const text = fs.readFileSync(path.join(__dirname, 'ghostwriter-sources.test.js'), 'utf8');
    const a = JSON.stringify(checkSources(text));
    expect(JSON.stringify(checkSources(text))).toBe(a);
    expect(a).not.toMatch(/"(?:score|verdict|ai|humanity|likelihood|probability|verified)"\s*:/);
    expect(STATUSES).toEqual(['unchecked', 'format-valid', 'format-invalid', 'needs-human']);
    expect(SCHEMA.$defs.code.enum.slice().sort()).toEqual(FINDING_CODES.slice().sort());
  });

  test('adversarial input stays fast', () => {
    const pieces = [
      '[',
      '[1-',
      '\u0060',
      'doi:10.',
      'ISBN 9',
      'https://a',
      '(Name, 20',
      '[^',
      '<!--',
      '\u0060\u0060',
      '10.1234/',
      '((((',
      ' ',
    ];
    let text = '';
    for (let i = 0; text.length < 1024 * 1024; i++)
      text += pieces[i % pieces.length] + 'x'.repeat(i % 7);
    const withSection = '## References\n\n' + text;
    for (const input of [text, withSection, 'https://' + 'a'.repeat(1024 * 1024)]) {
      const started = Date.now();
      const result = checkSources(input);
      expect(Date.now() - started).toBeLessThan(2000);
      expect(['ok', 'truncated']).toContain(result.status);
    }
  });
});

describe('reference lists', () => {
  test('statuses, duplicates and offsets relative to each entry', () => {
    const result = expectValid(
      checkReferenceList([
        'Moreau, L. Keeping roots in winter. ISBN 978-2-84123-456-1.',
        { id: 'S2', text: 'Same book, other print. ISBN 2-84123-456-8' },
        { id: 'S3', text: 'Teixeira, R. doi:10.55/silo' },
        'Interview notes, 2026.',
      ])
    );
    expect(result.mode).toBe('list');
    expect(result.references.map((r) => r.status)).toEqual([
      'format-valid',
      'needs-human',
      'format-invalid',
      'unchecked',
    ]);
    expect(result.findings.map((f) => [f.referenceId, f.code])).toEqual([
      ['S2', 'duplicate-reference'],
      ['S3', 'doi-syntax'],
    ]);
    expect(result.findings[1].start).toBe('Teixeira, R. '.length);
  });
});

describe('command-line helper', () => {
  let dir;
  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gw-sources-'));
    fs.writeFileSync(path.join(dir, 'clean.md'), 'Claim [1].\n\n## References\n\n1. A, 2001.\n');
    fs.writeFileSync(
      path.join(dir, 'issues.md'),
      'Claim [2].\n\n## References\n\n1. A https://u:pw-123@example.org/x?k=secret\n'
    );
    fs.writeFileSync(path.join(dir, 'bad.md'), Buffer.from([0xc3, 0x28]));
  });
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

  const run = (file, options = {}) => {
    const out = [];
    const err = [];
    const code = runSources(
      file,
      { directory: dir, ...options },
      {
        stdout: (t) => out.push(t),
        stderr: (t) => err.push(t),
      }
    );
    return { code, out: out.join('\n'), err: err.join('\n') };
  };

  test('exit codes: 0 clean, 1 findings, 2 invalid or unreadable input', () => {
    expect(run('clean.md').code).toBe(0);
    expect(run('issues.md').code).toBe(1);
    expect(run('bad.md').code).toBe(2);
    expect(run('missing.md')).toMatchObject({ code: 2, err: expect.stringContaining('not found') });
    expect(run('.')).toMatchObject({ code: 2, err: expect.stringContaining('regular file') });
    expect(run('').code).toBe(2);
  });

  test('JSON output follows the schema and text output withholds secrets', () => {
    const json = run('issues.md', { json: true });
    expectValid(JSON.parse(json.out));
    const text = run('issues.md');
    expect(text.out).toContain('url-credentials');
    expect(text.out).toContain('marker-without-reference');
    expect(json.out + text.out).not.toMatch(/pw-123|secret/);
    expect(JSON.parse(run('missing.md', { json: true }).out)).toMatchObject({ status: 'error' });
  });
});
