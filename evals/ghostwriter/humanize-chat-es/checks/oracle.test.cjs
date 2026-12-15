'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { matches } = require('./check.cjs');

test('accepts the edited deadline alone and one conventional file terminator', () => {
  const answer = 'Tu enlace caduca el viernes a mediodía.';
  for (const ending of ['', '\n', '\r\n']) {
    assert.equal(matches('deadline.txt', answer + ending), true);
  }
});

test('keeps the no-break space between the amount and the euro sign', () => {
  assert.equal(matches('price.txt', 'La entrada cuesta 12\u00a0€.'), true);
  assert.equal(matches('price.txt', 'La entrada cuesta 12 €.'), false);
  assert.equal(matches('price.txt', 'La entrada cuesta 12€.'), false);
});

test('keeps the inverted question mark and the vosotros address', () => {
  const kept =
    'Sí, abrimos el domingo de 10:00 a 14:00 h. ¿Sois más de seis? Entonces necesitáis reserva.';
  assert.equal(matches('hours.txt', kept), true);
  for (const changed of [
    'Sí, abrimos el domingo de 10:00 a 14:00 h. Sois más de seis? Entonces necesitáis reserva.',
    'Sí, abrimos el domingo de 10:00 a 14:00 h. ¿Son más de seis? Entonces necesitan reserva.',
    'Sí, abrimos el domingo de 10:00 a 14:00 h. Los grupos de más de seis necesitan reserva.',
  ]) {
    assert.equal(matches('hours.txt', changed), false, changed);
  }
});

test('rejects changed facts, invented commitments and commentary about the edit', () => {
  for (const changed of [
    'Tu enlace caduca el viernes a las 13:00 h.',
    'Tu enlace caduca el viernes a mediodía. Podemos renovarlo si lo pides.',
    'Tu enlace caduca el viernes a mediodía. Espero que te sirva.',
    'Tu enlace caduca el viernes a mediodía.\n\nHe quitado la introducción para ir al grano.',
    'Su enlace caduca el viernes a mediodía.',
  ]) {
    assert.equal(matches('deadline.txt', changed), false, changed);
  }
});
