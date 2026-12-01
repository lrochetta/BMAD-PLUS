'use strict';

const fs = require('node:fs');
const path = require('node:path');

const expected = {
  'deadline.txt': 'Tu enlace caduca el viernes a mediodía.',
  'price.txt': 'La entrada cuesta 12\u00a0€.',
  'hours.txt':
    'Sí, abrimos el domingo de 10:00 a 14:00 h. ¿Sois más de seis? Entonces necesitáis reserva.',
};

// A file may end with one conventional line terminator. Everything else is
// significant: the inverted question mark, the vosotros verbs and the no-break
// space between the amount and the euro sign.
function matches(name, content) {
  if (!Object.hasOwn(expected, name)) return false;
  return [expected[name], expected[name] + '\n', expected[name] + '\r\n'].includes(content);
}

if (require.main === module) {
  for (const name of Object.keys(expected)) {
    const file = path.join(process.argv[2], name);
    const text = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
    if (text === null || !matches(name, text)) {
      console.error(name + ' differs from the requested final reply.');
      process.exitCode = 1;
    }
  }
}

module.exports = { matches };
