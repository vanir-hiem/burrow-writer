'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { parse } = require('../src/engine/markdown');
const { split, toMarkdown, toHtml } = require('../src/engine/manuscript');

const shape = (doc) => doc.chapters.map(c => [c.title, c.scenes.map(s => s.map(b => (b.runs || []).map(r => r.t).join('')).join('|'))]);

test('top headings become chapters and breaks become scenes', () => {
  const d = split(parse('# One\n\na\n\nb\n\n***\n\nc\n\n# Two\n\nd'));
  assert.deepEqual(shape(d), [['One', ['a|b', 'c']], ['Two', ['d']]]);
});
test('a single top heading over smaller ones is the title of the book', () => {
  const d = split(parse('# Low Water\n\n## One\n\na\n\n## Two\n\nb'));
  assert.equal(d.title, 'Low Water'); assert.deepEqual(shape(d), [['One', ['a']], ['Two', ['b']]]);
});
test('smaller headings inside a chapter stay in the text', () => {
  const d = split(parse('# One\n\na\n\n## Later\n\nb\n\n# Two\n\nc'));
  assert.deepEqual(shape(d), [['One', ['a|Later|b']], ['Two', ['c']]]);
});
test('typed chapter lines count when there are no headings', () => {
  const d = split(parse('CHAPTER ONE\n\na\n\nChapter 2: The Bell\n\nb\n\nEpilogue\n\nc'));
  assert.deepEqual(shape(d), [['CHAPTER ONE', ['a']], ['Chapter 2: The Bell', ['b']], ['Epilogue', ['c']]]);
  assert.equal(split(parse('Chapter and verse, she knew it all by heart, and she said so.')).chapters.length, 1);
});
test('nothing is dropped: text before the first chapter, or no chapters at all', () => {
  assert.deepEqual(shape(split(parse('For Ana\n\n# One\n\na'))), [['Opening', ['For Ana']], ['One', ['a']]]);
  assert.deepEqual(shape(split(parse('a\n\nb'))), [['Chapter 1', ['a|b']]]);
  assert.deepEqual(shape(split([])), [['Chapter 1', ['']]]);
  assert.deepEqual(shape(split(parse('# One\n\n# Two'))), [['One', ['']], ['Two', ['']]]);
});
test('blank lines used as paragraph spacing go; a rare blank line stays', () => {
  const p = (t) => ({ type: 'p', runs: t ? [{ t }] : [] });
  assert.deepEqual(shape(split([p('a'), p(), p('b'), p(), p('c')])), [['Chapter 1', ['a|b|c']]]);
  assert.deepEqual(shape(split([p('a'), p('b'), p('c'), p('d'), p(), p('e')])), [['Chapter 1', ['a|b|c|d||e']]]);
});
test('Markdown export reads back as the same book', () => {
  const d = split(parse('# T\n\n## One\n\na *b*\n\n***\n\nc\n\n## Two\n\nd'));
  assert.deepEqual(split(parse(toMarkdown(d))), d);
  const one = { title: 'T', author: '', chapters: [{ title: 'Only', scenes: [parse('x')] }] };
  assert.deepEqual(split(parse(toMarkdown(one))), one);
});
test('HTML output escapes the text and keeps formatting and breaks', () => {
  const h = toHtml({ title: 'A<b>', author: 'x', chapters: [{ title: 'One & only', scenes: [parse('a <script> *b* **c**'), parse('d')] }] });
  assert.match(h, /One &#38; only/); assert.match(h, /&#60;script&#62; <em>b<\/em> <strong>c<\/strong>/);
  assert.equal(h.match(/class="brk"/g).length, 1); assert.doesNotMatch(h, /<script/);
});
