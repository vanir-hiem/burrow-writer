'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { parse, serialize, count, normalize } = require('../src/engine/markdown');

const p = (...runs) => ({ type: 'p', runs });
const t = (text, m = {}) => ({ t: text, ...m });
const same = (blocks) => assert.deepEqual(parse(serialize(blocks)), blocks);

test('reads paragraphs, headings and scene breaks', () => {
  assert.deepEqual(parse('One.\n\n## Part two\n\n* * *\n\nThree.\n'), [
    p(t('One.')), { type: 'h', level: 2, runs: [t('Part two')] }, { type: 'break' }, p(t('Three.'))]);
});
test('the usual ways to write a scene break all count', () => {
  for (const s of ['***', '* * *', '---', '___', '#']) assert.deepEqual(parse(`a\n\n${s}\n\nb`)[1], { type: 'break' }, s);
});
test('reads bold and italic, with stars or underscores', () => {
  assert.deepEqual(parse('a *b* **c** ***d*** _e_ __f__')[0].runs,
    [t('a '), t('b', { i: true }), t(' '), t('c', { b: true }), t(' '), t('d', { b: true, i: true }), t(' '), t('e', { i: true }), t(' '), t('f', { b: true })]);
});
test('stars and underscores that are not formatting stay as typed', () => {
  for (const s of ['5 * 3 = 15', 'a *lonely star', 'snake_case_name', 'two ** stars']) assert.deepEqual(parse(s), [p(t(s))], s);
});
test('text that looks like Markdown survives a save', () => {
  for (const s of ['5 * 3 * 2', '*not italic*', '_nor this_', 'back\\slash', '# not a heading', '---', '***', '#', '&nbsp;', '\\', '* * *', '1. one', '- item', '> quote'])
    same([p(t(s))]);
});
test('formatting survives a save, including touching and spaced runs', () => {
  same([p(t('a', { b: true }), t('b', { i: true }), t('c', { b: true, i: true }), t('d'))]);
  same([p(t('one '), t('two', { i: true }), t(' three'))]);
  same([p(t('all', { i: true }))]);
});
test('spaces at the edge of italics move outside the stars', () => {
  assert.equal(serialize([p(t('a'), t(' b ', { i: true }), t('c'))]), 'a *b* c\n');
});
test('line breaks and blank paragraphs survive a save', () => {
  same([p(t('one\ntwo')), p(), p(t('three'))]);
});
test('hard-wrapped files from other apps join up, lists keep their lines', () => {
  assert.deepEqual(parse('a long line\nthat wraps'), [p(t('a long line that wraps'))]);
  assert.deepEqual(parse('- a\n- b'), [p(t('- a\n- b'))]);
});
test('Windows line endings and a byte-order mark are fine', () => {
  assert.deepEqual(parse('\uFEFFa\r\n\r\nb\r\n'), [p(t('a')), p(t('b'))]);
});
test('counts words the way people do', () => {
  assert.equal(count('“Don’t,” she said—twice.\n\n* * *\n\nWell-known *word*.'), 6);
  assert.equal(count(''), 0);
});
test('normalize merges neighbours and drops empty runs', () => {
  assert.deepEqual(normalize([t('a'), t(''), t('b')]), [t('ab')]);
});
test('any mix of text and formatting reads back the same', () => {
  let seed = 7; const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 2147483648 * n); };
  const bits = ['a', 'word', '*', '**', '_', '\\', ' ', '\n', '#', '-', '---', '“q”', '1.', '>', '&nbsp;', 'é'];
  for (let k = 0; k < 20000; k++) {
    const runs = normalize(Array.from({ length: 1 + rnd(5) }, () => t(Array.from({ length: 1 + rnd(4) }, () => bits[rnd(bits.length)]).join(''), { b: rnd(3) === 0, i: rnd(3) === 0 })));
    const once = parse(serialize([p(...runs), p(t('end'))])), twice = parse(serialize(once));
    assert.deepEqual(twice, once, JSON.stringify(runs));
    const plain = (b) => b.map(x => (x.runs || []).map(r => r.t).join('')).join('|').replace(/\s+/g, '');
    assert.equal(plain(once), plain([p(...runs), p(t('end'))]), JSON.stringify(runs));
  }
});
