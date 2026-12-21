'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../src/engine/replace');
const MD = require('../src/engine/markdown');

const opts = { caps: true, whole: true };
const words = (md, find, o = opts) => R.hits(MD.parse(md), R.pattern(find, o)).map(h => h.was);
const swap = (md, find, to, o = opts, keep) => MD.serialize(R.replace(MD.parse(md), R.pattern(find, o), (w) => R.fit(w, to, o), keep));

test('whole words and capitals', () => {
  assert.deepEqual(words('Gran grand Gran’s gran Grandma Gran.', 'Gran'), ['Gran', 'Gran', 'Gran']);
  assert.deepEqual(words('Gran grand gran', 'gran', { caps: false, whole: true }), ['Gran', 'gran']);
  assert.deepEqual(words('Gran grand', 'gran', { caps: false, whole: false }), ['Gran', 'gran']);
  assert.deepEqual(words('Zoë Zoëlle', 'Zoë'), ['Zoë']);
});
test('odd characters are searched for as they are, and nothing finds nothing', () => {
  assert.deepEqual(words('Why (really)? A.B', '(really)?'), ['(really)?']); assert.deepEqual(words('AxB', 'A.B'), []);
  assert.equal(R.pattern('', opts), null); assert.deepEqual(R.hits(MD.parse('x'), null), []);
});
test('a straight apostrophe or quote also finds the curly one', () => {
  assert.deepEqual(words('June’s “no”', "June's"), ['June’s']); assert.deepEqual(words('June’s “no”', '"no"'), ['“no”']);
});
test('replacing keeps the formatting around it', () => {
  assert.equal(swap('*Gran* said **Gran is** here.\n\n# Gran\n\n* * *\n\nGran', 'Gran', 'Nana'), '*Nana* said **Nana is** here.\n\n# Nana\n\n* * *\n\nNana\n');
  assert.equal(swap('Old *Harrow* town', 'Old Harrow', 'New Dayton'), 'New Dayton town\n', 'a match across formatting takes the first part’s');
});
test('stars and hashes typed as the replacement stay ordinary text', () => {
  assert.deepEqual(MD.parse(swap('a b', 'a', '*c* #')).map(MD.text), ['*c* # b']); assert.deepEqual(MD.parse(swap('a', 'a', '# x')), [{ type: 'p', runs: [{ t: '# x' }] }]);
  assert.equal(swap('cost', 'cost', '$& $1'), '$& $1\n');
});
test('only the ticked ones change', () => {
  assert.equal(swap('Gran, Gran\n\nGran', 'Gran', 'Nana', opts, (n) => n !== 1), 'Nana, Gran\n\nNana\n');
});
test('without matching capitals, a capital stays a capital', () => {
  const o = { caps: false, whole: true };
  assert.equal(swap('Gran and gran', 'gran', 'nana', o), 'Nana and nana\n'); assert.equal(swap('Gran', 'Gran', 'nana'), 'nana\n');
});
test('a removed word can leave an empty line', () => { assert.equal(swap('a\n\nGran\n\nb', 'Gran', ''), 'a\n\n&nbsp;\n\nb\n'); });
test('hits say where they are, with whole words around them', () => {
  const text = `${'word '.repeat(30)}Gran ${'more '.repeat(30)}`, [h] = R.hits(MD.parse(text), R.pattern('Gran', opts));
  assert.match(h.before, /^… word .*word $/); assert.match(h.after, /^ more .*more …$/); assert.ok(h.before.length < 60 && h.after.length < 70);
  const [s] = R.hits(MD.parse('A Gran b'), R.pattern('Gran', opts)); assert.deepEqual([s.before, s.after], ['A ', ' b']);
});
