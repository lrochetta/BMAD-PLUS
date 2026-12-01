const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const style = require('../../tools/cli/lib/ghostwriter-style');
const { runStyleCommand } = require('../../tools/cli/lib/ghostwriter-style-cli');

const { styleSignals, rewriteDistance, compareToBaseline, buildBaseline, validateBaseline } = style;
const { mattr, mtld, splitSentences, createTokenizer, editDistance } = style._internal;
const pack = path.resolve(__dirname, '../../src/bmad-plus/packs/pack-ghostwriter');
const NNBSP = String.fromCharCode(0x202f);
const hasIntl = typeof Intl === 'object' && typeof Intl.Segmenter === 'function';

// Original fixture prose, written for these tests. "~" stands for a narrow no-break space.
const FIXTURES = {
  fr: [
    'Le vélo de ma voisine dormait au fond de la cour depuis trois hivers. Les pneus avaient perdu leur forme, la chaîne avait pris une teinte orange et la selle se fendait au milieu. Elle m’a demandé un samedi s’il valait encore la peine de le sauver.',
    'J’ai d’abord regardé le cadre, parce que tout le reste se remplace. L’acier n’était pas percé, seulement taché. Nous avons donc démonté les roues, trempé la chaîne dans un bain de pétrole et brossé chaque maillon avec une vieille brosse à dents.',
    'Le plus long a été le dérailleur arrière. Un ressort manquait, et le magasin du quartier n’en vendait plus de ce modèle. Vous connaissez sans doute ce moment où l’on hésite entre bricoler et racheter une pièce entière~? Nous avons fini par en commander une d’occasion, livrée en quatre jours.',
    'Le dimanche suivant, elle a fait le tour du pâté de maisons sans un grincement. Elle a dit~: «~Il roule mieux que l’année où je l’ai acheté.~» Je n’en suis pas sûr, mais je n’ai pas contredit une cliente aussi satisfaite.',
    'Il reste à changer les patins de frein avant l’automne~; la pluie arrive vite ici.',
  ]
    .join('\n\n')
    .replace(/~/g, NNBSP),
  en: [
    'The bus from the station was forty minutes late on Tuesday, which is not unusual in February. Most of us waited under the shelter and pretended to read. A man in a green coat kept checking the timetable as if it might change its mind.',
    'When the bus finally arrived, the driver apologised and explained that a lorry had shed its load near the bridge. Nobody complained. We were too cold to argue, and he looked more tired than we did.',
    'I sat behind two students who were planning a trip to the coast. One wanted to camp; the other wanted a bed and a hot shower. They settled on a hostel with a kitchen, which seemed fair to me.',
    'By the time we reached the market square, the sky had cleared and the heaters had finally warmed up. I almost missed my stop. The man in the green coat got off with me, nodded, and walked the other way.',
    'I still don’t know why the man in the green coat cared so much about the timetable. Maybe he had a train to catch.',
  ].join('\n\n'),
  es: [
    'La panadería de la esquina abre a las seis, aunque el horno se enciende mucho antes. Rosa llega a las cuatro, prepara la masa madre y deja que repose mientras barre la acera. Dice que esa hora de silencio es la mejor del día.',
    'Los clientes de primera hora casi siempre piden lo mismo. El cartero quiere dos barras y un café solo; la enfermera del turno de noche se lleva una ensaimada para el camino. Rosa los conoce por su nombre y por sus manías.',
    '¿Sabe usted cuántas barras vende un sábado normal? Unas trescientas, me contestó, y el doble en las fiestas del barrio. El año pasado tuvo que contratar a su sobrino para que la ayudara con los repartos.',
    'Cuando le pregunté si pensaba jubilarse, se rió y siguió amasando. Su hija estudia ingeniería en otra ciudad y no quiere el negocio. Rosa no parece preocupada: cree que alguien del barrio tomará el relevo.',
    'Si pasa usted por allí, pruebe el pan de centeno. Se acaba antes de las diez.',
  ].join('\n\n'),
  'pt-BR': [
    'A feira do bairro começa cedo, quando o asfalto ainda está molhado da chuva da madrugada. Seu Antônio monta a barraca de frutas sempre no mesmo lugar, ao lado do poste pintado de azul. Ele diz que os fregueses se perdem quando ele muda de canto.',
    'As bananas chegam do interior em caixas de madeira. Ele separa as maduras das verdes, arruma as laranjas em pirâmide e deixa um facão à mão para abrir os abacaxis. Tudo leva uns quarenta minutos.',
    'Uma senhora de chapéu parou e perguntou o preço das mangas. O senhor faz desconto se eu levar uma dúzia? Ele riu, pegou uma sacola e colocou treze mangas dentro. Disse que a última era para o neto dela.',
    'Perto do meio-dia, o movimento diminui e os vendedores começam a trocar mercadorias entre si. Antônio leva para casa um queijo, dois pés de alface e uma conversa comprida com o vizinho do pastel.',
    'Na semana que vem, ele promete trazer jabuticaba. Ninguém acredita, mas todos voltam para conferir.',
  ].join('\n\n'),
};

// Deterministic pseudo-random generator for synthetic authors.
function generator(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const CONTENT =
  'river window market lantern copper meadow harbour pencil engine garden ladder orchard canvas signal valley mirror basket tunnel kettle saddle compass blanket chimney ribbon anchor pillow ticket hammer violin carpet marble parcel wagon cellar beacon falcon timber quarry bucket helmet mitten scarf glacier cabin barrel needle thimble trumpet walnut pepper cotton silver cobalt saffron granite velvet plaster'.split(
    ' '
  );
const AUTHORS = {
  a: { the: 5, of: 4, which: 3, in: 2, is: 2, and: 1 },
  b: { a: 5, and: 4, that: 3, on: 2, was: 2, the: 1 },
  c: { this: 4, but: 3, so: 3, with: 2, are: 2, to: 2 },
};

function syntheticText(author, seed, words = 400) {
  const random = generator(seed);
  const habits = Object.entries(AUTHORS[author]).flatMap(([word, weight]) =>
    Array(weight).fill(word)
  );
  const sentences = [];
  let total = 0;
  while (total < words) {
    const length = 8 + Math.floor(random() * 7);
    const sentence = [];
    for (let i = 0; i < length; i++)
      sentence.push(
        random() < 0.45
          ? habits[Math.floor(random() * habits.length)]
          : CONTENT[Math.floor(random() * CONTENT.length)]
      );
    sentence[0] = sentence[0][0].toUpperCase() + sentence[0].slice(1);
    sentences.push(sentence.join(' ') + '.');
    total += length;
  }
  const paragraphs = [];
  for (let i = 0; i < sentences.length; i += 4)
    paragraphs.push(sentences.slice(i, i + 4).join(' '));
  return paragraphs.join('\n\n');
}

function words(count, prefix = 't') {
  return Array.from(
    { length: count },
    (_, i) =>
      prefix + String.fromCharCode(97 + (i % 26)) + String.fromCharCode(97 + Math.floor(i / 26))
  );
}

function forbiddenKeys(value, found = []) {
  if (Array.isArray(value)) value.forEach((item) => forbiddenKeys(item, found));
  else if (value && typeof value === 'object')
    for (const [key, item] of Object.entries(value)) {
      if (/^(ai|human)|score|verdict|likelihood|perplex|humanity|probability/i.test(key))
        found.push(key);
      // Keys of these maps are words of the text (French "ai" is a verb), not field names.
      if (key !== 'frequencies' && key !== 'forms') forbiddenKeys(item, found);
    }
  return found;
}

describe('styleSignals', () => {
  test('measures each fixture language and stays byte-identical across runs and input types', () => {
    for (const [language, text] of Object.entries(FIXTURES)) {
      const first = styleSignals(text, { language });
      const second = styleSignals(Buffer.from(text, 'utf8'), { language });
      expect(JSON.stringify(second)).toBe(JSON.stringify(first));
      expect(first.status).toBe('ok');
      expect(first.language).toBe(language);
      expect(first.counts.paragraphs).toBe(5);
      expect(first.counts.words).toBeGreaterThanOrEqual(150);
      for (const key of [
        'sentenceLength',
        'paragraphLength',
        'mattr',
        'mtld',
        'punctuation',
        'openers',
        'ngrams',
      ])
        expect([language, key, first[key].status]).toEqual([language, key, 'ok']);
      expect(first.mattr.value).toBeGreaterThan(0.6);
      expect(first.mattr.value).toBeLessThanOrEqual(1);
      expect(first.functionWords.rate).toBeGreaterThan(0.25);
      expect(forbiddenKeys(first)).toEqual([]);
    }
  });

  test('abstains on short texts instead of reporting unstable values', () => {
    const short =
      'Le colis est arrivé ce matin. Il manquait une vis, mais le reste était en ordre. Nous avons écrit au vendeur, qui a promis un envoi rapide. La réponse est arrivée en une heure, avec des excuses polies.';
    const result = styleSignals(short, { language: 'fr' });
    expect(result.status).toBe('insufficient-data');
    expect(result.counts.words).toBeLessThan(100);
    for (const key of [
      'sentenceLength',
      'paragraphLength',
      'mattr',
      'mtld',
      'punctuation',
      'openers',
      'ngrams',
      'functionWords',
    ])
      expect(result[key].status).toBe('insufficient-data');
    expect(result.mattr).toMatchObject({ n: result.counts.words, minimum: 100, window: 50 });
    expect(result.mattr.value).toBeUndefined();
    expect(result.addressForms.status).toBe('ok');
  });

  test('computes MATTR and MTLD exactly on hand-checked sequences', () => {
    const distinct = words(100);
    expect(mattr(distinct)).toMatchObject({ status: 'ok', value: 1 });
    const cycle = Array.from({ length: 100 }, (_, i) => distinct[i % 25]);
    expect(mattr(cycle).value).toBe(0.5);
    expect(mattr(distinct.slice(0, 99)).status).toBe('insufficient-data');
    // "a b a b ...": the type-token ratio falls to 2/3 at every third token, so each factor spans 3 tokens.
    const alternating = Array.from({ length: 120 }, (_, i) => (i % 2 ? 'b' : 'a'));
    expect(mtld(alternating)).toMatchObject({ status: 'ok', value: 3, forward: 3, backward: 3 });
    expect(mtld(alternating.slice(0, 99)).status).toBe('insufficient-data');
  });

  test('counts punctuation per 1000 words and repeated sentence openers', () => {
    const base = 'Alpha beta gamma delta epsilon zeta eta theta iota kappa.';
    const text = [
      Array(8).fill(base).join(' '),
      'Lambda, mu; nu: xi (omicron) pi — rho? Sigma! Tau… upsilon « phi » chi psi omega one two three four ok yes.',
    ].join(' ');
    const result = styleSignals(text, { language: 'en' });
    expect(result.counts.words).toBe(100);
    expect(result.punctuation.counts).toEqual({
      comma: 1,
      semicolon: 1,
      colon: 1,
      period: 9,
      question: 1,
      exclamation: 1,
      ellipsis: 1,
      dash: 1,
      parenthesis: 1,
      quote: 1,
    });
    expect(result.punctuation.per1000.period).toBe(90);
    expect(result.punctuation.per1000.comma).toBe(10);
    expect(result.punctuation.entropy).toBeGreaterThan(0);
    expect(result.counts.sentences).toBe(11);
    expect(result.openers.repeatedShare).toBe(0.6364);
    expect(result.openers.top[0]).toEqual({ opener: 'alpha', count: 8, share: 0.7273 });
    expect(
      styleSignals('Il pleut. Comptez 10,5 kilos et 3.25 euros.', { language: 'fr' }).counts.numbers
    ).toBe(2);
  });

  test('reports repeated word sequences but ignores sequences made only of function words', () => {
    const result = styleSignals(FIXTURES.en, { language: 'en' });
    expect(result.ngrams.top.map((entry) => entry.ngram)).toContain('man in the green coat');
    const set = new Set(
      JSON.parse(fs.readFileSync(style.FUNCTION_WORDS_FILE, 'utf8')).languages.en
    );
    for (const entry of result.ngrams.top)
      expect(entry.ngram.split(' ').some((word) => !set.has(word))).toBe(true);
    expect(result.ngrams.byLength['5'].distinctRepeated).toBeGreaterThanOrEqual(1);
  });

  test('counts address forms per language and flags mixed registers', () => {
    const fr = styleSignals(
      'Tu viens ce soir' + NNBSP + '? Vous êtes tous invités, avec votre famille.',
      { language: 'fr' }
    ).addressForms;
    expect(fr).toMatchObject({ status: 'ok', informal: 1, formal: 2, mixed: true });
    expect(styleSignals(FIXTURES.es, { language: 'es' }).addressForms).toMatchObject({
      formal: 2,
      informal: 0,
      mixed: false,
    });
    expect(styleSignals(FIXTURES['pt-BR'], { language: 'pt-BR' }).addressForms).toMatchObject({
      formal: 1,
      forms: { 'o senhor': 1 },
    });
    expect(styleSignals(FIXTURES.en, { language: 'en' }).addressForms).toEqual({
      status: 'not-applicable',
    });
  });

  test('ignores code, links, placeholders and markup when measuring prose', () => {
    const plain = styleSignals(FIXTURES.en, { language: 'en' });
    const decorated = [
      '---',
      'title: Bus notes',
      '---',
      '# Bus notes',
      FIXTURES.en
        .replace('Most of us waited', 'Most of us waited `npm run timetable --late`')
        .replace('the bridge', 'the bridge https://example.org/roads/closures?id=12 {driver_name}')
        .replace('to the coast', 'to the [coast](https://example.org/coast)'),
      '```js\nconst late = minutes > 30; // Long code comment with many words that are not prose at all.\n```',
      '    indented code line that should not count as prose either',
      '| col | col |\n| --- | --- |\n| a b c | d e f |',
      '> A quotation from someone else, which is not the writer’s own prose.',
    ].join('\n\n');
    const result = styleSignals(decorated, { language: 'en' });
    for (const key of ['counts', 'sentenceLength', 'mattr', 'mtld', 'openers'])
      expect(result[key]).toEqual(key === 'counts' ? { ...plain.counts } : plain[key]);
    expect(result.structure).toMatchObject({
      headings: 1,
      codeBlocks: 2,
      tableRows: 3,
      quotedLines: 1,
    });
  });

  test('separates list items from paragraphs and reports structure density', () => {
    const text =
      '## Plan\n\nNous partirons tôt.\n\n- Prendre les billets\n- Vérifier les horaires\n1. Réserver la table\n\nSuite du texte ici.';
    const result = styleSignals(text, { language: 'fr' });
    expect(result.structure).toMatchObject({
      headings: 1,
      listItems: 3,
      paragraphs: 2,
      listShare: 0.6,
    });
    expect(result.counts.sentences).toBe(5);
  });

  test('rejects invalid input without throwing and refuses unsupported languages', () => {
    expect(styleSignals(Buffer.from([0x61, 0xff, 0xfe]), { language: 'en' })).toMatchObject({
      status: 'invalid-input',
    });
    expect(styleSignals('a'.repeat(2 * 1024 * 1024 + 1), { language: 'en' }).status).toBe(
      'invalid-input'
    );
    expect(() => styleSignals('text', { language: 'de' })).toThrow(style.StyleInputError);
    expect(() => styleSignals('text', { language: 'pt-PT' })).toThrow('Unsupported language');
    expect(() => styleSignals('text', {})).toThrow(style.StyleInputError);
    expect(styleSignals('text', { language: 'fr-FR' }).language).toBe('fr');
    expect(styleSignals('text', { language: 'pt' }).language).toBe('pt-BR');
  });

  // The bound is loose on purpose: a shared test machine can be heavily loaded, while a
  // quadratic regression on 1 MiB would take minutes, not seconds.
  test('stays linear on adversarial 1 MiB inputs', () => {
    const size = 1024 * 1024;
    const inputs = [
      ['a. '.repeat(size / 3), 'en'],
      ['M. '.repeat(size / 3), 'fr'],
      ['`a``'.repeat(size / 4), 'en'],
      ['[x'.repeat(size / 2), 'en'],
      ['a'.repeat(size), 'es'],
      ['x@'.repeat(size / 2), 'pt-BR'],
      ['¿'.repeat(size / 2), 'es'],
      ['{'.repeat(size), 'en'],
      ['word '.repeat(size / 5), 'en'],
    ];
    for (const [input, language] of inputs) {
      const started = Date.now();
      const result = styleSignals(input, { language });
      expect(['ok', 'insufficient-data']).toContain(result.status);
      expect([input.slice(0, 8), Date.now() - started < 20000]).toEqual([input.slice(0, 8), true]);
    }
  }, 240000);
});

describe('tokens and sentences', () => {
  test('splits French elisions with either apostrophe and agrees across segmenters', () => {
    const modes = hasIntl ? ['intl', 'fallback'] : ['fallback'];
    for (const mode of modes) {
      const { tokenize } = createTokenizer('fr', mode);
      expect(tokenize("L’homme qu'on attendait jusqu’à midi, aujourd’hui")).toEqual([
        "l'",
        'homme',
        "qu'",
        'on',
        'attendait',
        "jusqu'",
        'à',
        'midi',
        "aujourd'hui",
      ]);
      expect(createTokenizer('en', mode).tokenize('I don’t think so')).toEqual([
        'i',
        "don't",
        'think',
        'so',
      ]);
    }
  });

  (hasIntl ? test : test.skip)(
    'Intl.Segmenter and the fallback tokenizer count the same words on every fixture',
    () => {
      for (const [language, text] of Object.entries(FIXTURES)) {
        const intl = styleSignals(text, { language, segmenter: 'intl' });
        const fallback = styleSignals(text, { language, segmenter: 'fallback' });
        expect(intl.segmenter).toBe('intl');
        expect(fallback.segmenter).toBe('fallback');
        expect([language, fallback.counts]).toEqual([language, intl.counts]);
        expect(fallback.mattr).toEqual(intl.mattr);
      }
    }
  );

  test('keeps abbreviations, initials, decimals and inner ellipses inside a sentence', () => {
    expect(splitSentences('M. Dupont est arrivé hier. Il pleuvait.', 'fr')).toHaveLength(2);
    expect(
      splitSentences('Dr. Smith left at noon. She took the 5 p.m. train home.', 'en')
    ).toHaveLength(2);
    expect(splitSentences('¿Vienes mañana? Sí, a las ocho.', 'es')).toEqual([
      '¿Vienes mañana?',
      'Sí, a las ocho.',
    ]);
    const quoted =
      'Elle a dit' + NNBSP + ': «' + NNBSP + 'Viens.' + NNBSP + '» Puis elle est partie.';
    expect(splitSentences(quoted, 'fr')).toEqual([
      'Elle a dit' + NNBSP + ': «' + NNBSP + 'Viens.' + NNBSP + '»',
      'Puis elle est partie.',
    ]);
    expect(splitSentences('Il hésita… puis il entra. Fin.', 'fr')).toHaveLength(2);
    expect(splitSentences('Le taux est de 3.5 pour cent. Voilà.', 'fr')).toHaveLength(2);
    expect(splitSentences('J. Martin a signé. Le reste suit.', 'fr')).toEqual([
      'J. Martin a signé.',
      'Le reste suit.',
    ]);
    expect(splitSentences('O Sr. Lima chegou. Todos aplaudiram.', 'pt-BR')).toHaveLength(2);
    expect(splitSentences('No title', 'en')).toEqual(['No title']);
  });
});

describe('rewriteDistance and the over-rewrite guard', () => {
  const before = words(40).join(' ') + '.';
  const replace = (count) => [...words(count, 'z'), ...words(40).slice(count)].join(' ') + '.';

  test('reports zero distance for an unchanged text', () => {
    const result = rewriteDistance(FIXTURES.fr, FIXTURES.fr, { language: 'fr' });
    expect(result.tokenEditRatio).toMatchObject({ status: 'ok', distance: 0, value: 0 });
    expect(result.preservedSentenceShare.value).toBe(1);
    expect(result.lengthRatio).toBe(1);
    expect(result.guard).toMatchObject({
      status: 'ok',
      exceeded: false,
      reasons: [],
      requiresJustification: false,
    });
    expect(forbiddenKeys(result)).toEqual([]);
  });

  test('flags an edit ratio strictly above the ceiling and not at it', () => {
    expect(rewriteDistance(before, replace(1), { language: 'en' }).tokenEditRatio.value).toBe(
      0.025
    );
    const atCeiling = rewriteDistance(before, replace(20), { language: 'en' });
    expect(atCeiling.tokenEditRatio.value).toBe(0.5);
    expect(atCeiling.guard.exceeded).toBe(false);
    const above = rewriteDistance(before, replace(21), { language: 'en' });
    expect(above.tokenEditRatio.value).toBe(0.525);
    expect(above.guard).toMatchObject({
      exceeded: true,
      reasons: ['edit-ratio-above-ceiling'],
      requiresJustification: true,
    });
    expect(above.preservedSentenceShare).toMatchObject({ preserved: 0, total: 1, value: 0 });
  });

  test('flags a length ratio outside the band', () => {
    const grow = (extra) => before.slice(0, -1) + ' ' + words(extra, 'y').join(' ') + '.';
    expect(rewriteDistance(before, grow(12), { language: 'en' })).toMatchObject({
      lengthRatio: 1.3,
      guard: { exceeded: false },
    });
    expect(rewriteDistance(before, grow(13), { language: 'en' }).guard.reasons).toEqual([
      'length-ratio-above-ceiling',
    ]);
    const shrink = (kept) => words(40).slice(0, kept).join(' ') + '.';
    expect(rewriteDistance(before, shrink(20), { language: 'en' }).guard.exceeded).toBe(false);
    expect(rewriteDistance(before, shrink(19), { language: 'en' }).guard.reasons).toEqual([
      'edit-ratio-above-ceiling',
      'length-ratio-below-floor',
    ]);
  });

  test('accepts custom thresholds, including a preserved-sentence floor, and validates them', () => {
    const result = rewriteDistance(before, replace(5), {
      language: 'en',
      thresholds: { maxEditRatio: 0.1, minPreservedShare: 0.5 },
    });
    expect(result.guard.reasons).toEqual([
      'edit-ratio-above-ceiling',
      'preserved-share-below-floor',
    ]);
    expect(() =>
      rewriteDistance(before, before, { language: 'en', thresholds: { maxEditRatio: -1 } })
    ).toThrow(style.StyleInputError);
  });

  test('abstains on short originals and stays bounded on long rewrites', () => {
    const short = rewriteDistance(
      'Une phrase brève.',
      'Une autre phrase, bien plus longue que la première.',
      { language: 'fr' }
    );
    expect(short.guard).toMatchObject({
      status: 'insufficient-data',
      exceeded: false,
      minimum: 30,
    });
    expect(editDistance(['a', 'b', 'c'], ['a', 'x', 'c'])).toBe(1);
    expect(editDistance(['a', 'b', 'c'], [])).toBe(3);
    expect(editDistance(['a', 'b'], ['x', 'a', 'b'])).toBe(1);
    const big = words(676).join(' ');
    const left = Array(10).fill(big).join('. ') + '.';
    const right = Array(10).fill(words(676, 'q').join(' ')).join('. ') + '.';
    const started = Date.now();
    const result = rewriteDistance(left, right, { language: 'en' });
    expect(Date.now() - started).toBeLessThan(20000);
    expect(result.tokenEditRatio.status).toBe('too-long');
    expect(result.guard.status).toBe('incomplete');
    const fullRewrite = rewriteDistance(FIXTURES.en, FIXTURES.es, { language: 'en' });
    expect(fullRewrite.guard.reasons).toContain('edit-ratio-above-ceiling');
  });
});

describe('author baseline', () => {
  const samples = (author, from, count) =>
    Array.from({ length: count }, (_, i) =>
      syntheticText(author, 1000 * (author.charCodeAt(0) - 96) + from + i)
    );

  test('builds a deterministic baseline of hashes and aggregates, without sample text', () => {
    const texts = samples('a', 1, 5);
    const baseline = buildBaseline(texts, { language: 'en' });
    expect(JSON.stringify(buildBaseline([...texts].reverse(), { language: 'en' }))).toBe(
      JSON.stringify(baseline)
    );
    expect(baseline.status).toBe('ok');
    expect(validateBaseline(baseline)).toEqual([]);
    expect(baseline.samples.map((s) => s.sha256).sort()).toEqual(
      texts.map((t) => crypto.createHash('sha256').update(t).digest('hex')).sort()
    );
    const serialized = JSON.stringify(baseline);
    expect(serialized).not.toContain(texts[0].split(' ').slice(0, 4).join(' '));
    expect(baseline.metrics['mattr.value']).toMatchObject({ status: 'ok', n: 5 });
    expect(baseline.functionWords.status).toBe('ok');
    expect(baseline.functionWords.words.length).toBeGreaterThan(5);
    expect(baseline.functionWords.leaveOneOut).toHaveLength(5);
    expect(forbiddenKeys(baseline)).toEqual([]);
  });

  test('matches the published baseline schema field for field', () => {
    const schema = JSON.parse(
      fs.readFileSync(path.join(pack, 'schemas/style-baseline.schema.json'), 'utf8')
    );
    const baseline = buildBaseline(samples('b', 1, 3), { language: 'en' });
    expect(schema.$schema).toBe('https://json-schema.org/draft/2020-12/schema');
    expect(Object.keys(baseline).sort()).toEqual([...schema.required].sort());
    expect(Object.keys(baseline).sort()).toEqual(Object.keys(schema.properties).sort());
    expect([...schema.properties.metrics.propertyNames.enum].sort()).toEqual(
      [...style.BASELINE_METRICS].sort()
    );
    expect(Object.keys(baseline.functionWords).sort()).toEqual(
      [...schema.properties.functionWords.required].sort()
    );
    expect(Object.keys(baseline.minimums).sort()).toEqual(
      [...schema.properties.minimums.required].sort()
    );
  });

  test('abstains below three samples or too few words, and refuses duplicates', () => {
    const two = buildBaseline(samples('a', 1, 2), { language: 'en' });
    expect(two.status).toBe('insufficient-data');
    expect(two.functionWords).toMatchObject({
      status: 'insufficient-data',
      deltaBand: null,
      words: [],
    });
    expect(validateBaseline(two)).toEqual([]);
    const tiny = buildBaseline(
      [1, 2, 3].map((seed) => syntheticText('a', seed, 120)),
      { language: 'en' }
    );
    expect(tiny.status).toBe('insufficient-data');
    const text = syntheticText('a', 7);
    expect(() => buildBaseline([text, text, syntheticText('a', 8)], { language: 'en' })).toThrow(
      'twice'
    );
    expect(() => buildBaseline([Buffer.from([0xc3]), text, text], { language: 'en' })).toThrow(
      style.StyleInputError
    );
  });

  test('ranks a held-out sample closest to its own author by function-word distance', () => {
    const baselines = Object.fromEntries(
      Object.keys(AUTHORS).map((author) => [
        author,
        buildBaseline(samples(author, 1, 5), { language: 'en' }),
      ])
    );
    for (const author of Object.keys(AUTHORS)) {
      const heldOut = styleSignals(samples(author, 50, 1)[0], { language: 'en' });
      const distances = Object.fromEntries(
        Object.entries(baselines).map(([name, baseline]) => [
          name,
          compareToBaseline(heldOut, baseline).functionWordDistance,
        ])
      );
      for (const [name, distance] of Object.entries(distances)) {
        expect(distance.status).toBe('ok');
        if (name !== author) {
          expect(distance.value).toBeGreaterThan(distances[author].value);
          expect(distance.position).toBe('outside');
        }
      }
      expect(distances[author].position).toBe('within');
    }
  });

  test('positions each measure against the author mean and standard deviation', () => {
    const baseline = buildBaseline(samples('c', 1, 4), { language: 'en' });
    baseline.metrics['sentenceLength.mean'] = { status: 'ok', n: 3, mean: 10, sd: 2 };
    baseline.metrics['mattr.value'] = { status: 'ok', n: 3, mean: 0.7, sd: 0 };
    const signals = styleSignals(FIXTURES.en, { language: 'en' });
    const result = compareToBaseline(signals, baseline);
    const row = result.metrics.find((m) => m.metric === 'sentenceLength.mean');
    expect(row.z).toBe(Math.round(((signals.sentenceLength.mean - 10) / 2) * 100) / 100);
    expect(row.position).toBe(Math.abs(row.z) > 2 ? 'outside' : 'within');
    expect(result.metrics.find((m) => m.metric === 'mattr.value').position).toBe('not-comparable');
    expect(result.requiresJustification).toBe(result.outsideCount > 0);
    expect(forbiddenKeys(result)).toEqual([]);
    const short = compareToBaseline(styleSignals('Court texte.', { language: 'en' }), baseline);
    expect(short.functionWordDistance.status).toBe('insufficient-data');
    expect(short.metrics.every((m) => m.position === 'not-comparable')).toBe(true);
  });

  test('refuses a tampered baseline and reports a language mismatch', () => {
    const baseline = buildBaseline(samples('a', 1, 4), { language: 'en' });
    const fr = styleSignals(FIXTURES.fr, { language: 'fr' });
    expect(compareToBaseline(fr, baseline).status).toBe('language-mismatch');
    expect(validateBaseline({ ...baseline, extra: 1 })).toContain('Unknown baseline field extra.');
    expect(
      validateBaseline({ ...baseline, samples: [{ sha256: 'x', words: 1 }] }).length
    ).toBeGreaterThan(0);
    const broken = JSON.parse(JSON.stringify(baseline));
    broken.functionWords.words[0].sd = 0;
    expect(() => compareToBaseline(fr, broken)).toThrow(style.StyleInputError);
    expect(validateBaseline(null)).toEqual(['Baseline must be a JSON object.']);
  });
});

describe('function-word lists', () => {
  const data = JSON.parse(fs.readFileSync(style.FUNCTION_WORDS_FILE, 'utf8'));

  test('cover every supported language with 150 to 300 unique, normalized entries', () => {
    expect(Object.keys(data.languages).sort()).toEqual(['en', 'es', 'fr', 'pt-BR']);
    for (const [language, list] of Object.entries(data.languages)) {
      expect([language, list.length >= 150 && list.length <= 300]).toEqual([language, true]);
      expect(new Set(list).size).toBe(list.length);
      for (const word of list) {
        expect(word).toBe(word.normalize('NFC').toLocaleLowerCase(language));
        expect(word).not.toMatch(/[\s\-’]/u);
      }
    }
  });

  test('contain only entries the tokenizer can produce', () => {
    const modes = hasIntl ? ['intl', 'fallback'] : ['fallback'];
    for (const mode of modes)
      for (const [language, list] of Object.entries(data.languages)) {
        const { tokenize } = createTokenizer(language, mode);
        for (const word of list)
          expect([mode, language, tokenize(word)]).toEqual([mode, language, [word]]);
      }
  });
});

describe('ghostwriter style command helper', () => {
  let dir;
  const run = (file, options = {}) => {
    const out = [];
    const err = [];
    const code = runStyleCommand(
      file,
      { directory: dir, ...options },
      {
        stdout: (line) => out.push(line),
        stderr: (line) => err.push(line),
      }
    );
    return { code, out: out.join('\n'), err: err.join('\n') };
  };
  const put = (name, content) => {
    fs.writeFileSync(path.join(dir, name), content);
    return name;
  };

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bmad ghostwriter style '));
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  test('prints a readable report and exits 0 when nothing needs justification', () => {
    const file = put('draft.md', FIXTURES.fr);
    const before = fs.readFileSync(path.join(dir, file));
    const result = run(file, { lang: 'fr' });
    expect(result.code).toBe(0);
    expect(result.out).toContain('Style signals (fr,');
    expect(result.out).toContain('not a verdict');
    expect(fs.readFileSync(path.join(dir, file)).equals(before)).toBe(true);
    expect(fs.readdirSync(dir)).toEqual(['draft.md']);
  });

  test('returns JSON with the over-rewrite guard and exits 1 when it is exceeded', () => {
    put('before.md', FIXTURES.en);
    put('after.md', FIXTURES.es);
    const result = run('after.md', { lang: 'en', before: 'before.md', json: true });
    expect(result.code).toBe(1);
    const parsed = JSON.parse(result.out);
    expect(parsed.rewrite.guard).toMatchObject({ exceeded: true, requiresJustification: true });
    expect(parsed.requiresJustification).toBe(true);
    expect(run('before.md', { lang: 'en', before: 'before.md' }).out).toContain('within limits');
  });

  test('builds a baseline from samples and compares a text against it', () => {
    const names = [1, 2, 3].map((seed) => put('s' + seed + '.md', syntheticText('a', seed, 600)));
    const built = run(undefined, { lang: 'en', sample: names });
    expect(built.code).toBe(0);
    put('baseline.json', built.out);
    put('draft.md', syntheticText('a', 99, 500));
    const compared = run('draft.md', { baseline: 'baseline.json', json: true });
    expect([0, 1]).toContain(compared.code);
    expect(JSON.parse(compared.out).baseline.status).toBe('ok');
    expect(run('draft.md', { baseline: 'baseline.json' }).out).toContain('function words');
  });

  test('distinguishes usage and input errors with exit code 2', () => {
    put('draft.md', FIXTURES.en);
    put('bad.txt', Buffer.from([0x61, 0xff]));
    put('baseline.json', '{"schemaVersion": 1}');
    put('broken.json', '{');
    fs.mkdirSync(path.join(dir, 'folder'));
    const cases = [
      [undefined, { lang: 'en' }],
      ['draft.md', {}],
      ['draft.md', { lang: 'en,fr' }],
      ['draft.md', { lang: 'de' }],
      ['missing.md', { lang: 'en' }],
      ['folder', { lang: 'en' }],
      ['bad.txt', { lang: 'en' }],
      ['draft.md', { lang: 'en', baseline: 'baseline.json' }],
      ['draft.md', { lang: 'en', baseline: 'broken.json' }],
      ['draft.md', { lang: 'en', sample: ['draft.md'] }],
    ];
    for (const [file, options] of cases) {
      const result = run(file, options);
      expect([file, options, result.code]).toEqual([file, options, 2]);
      expect(result.err).toMatch(/^Ghostwriter style: /);
    }
    expect(JSON.parse(run('missing.md', { lang: 'en', json: true }).out)).toMatchObject({
      status: 'error',
    });
  });
});
