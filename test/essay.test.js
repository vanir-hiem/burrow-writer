'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), E = require('../src/engine/essay');
const S = [{ id: 'mant', type: 'book', authors: [{ f: 'Hilary', l: 'Mantel' }], title: 'Wolf Hall', publisher: 'Picador', y: '2010' }, { id: 'lam', type: 'web', authors: [{ f: 'Mei', l: 'Lam' }], title: 'Lakes', y: '2020', url: 'https://x.org' }];
const book = (style, o) => ({ title: 'T', author: 'Ada Quill', due: '2027-01-04', paper: { style, teacher: 'Ms. O', course: 'Eng', school: 'HCC' }, sources: S, ...o });
const show = (L) => L.blocks.map(b => b.parts.map(r => (r.note ? `^${r.note}` : r.i ? `_${r.t}_` : r.t)).join(''));
const lay = (style, md) => show(E.layout(book(style), md));

test('what is saved reads back the same', () => {
  const md = '# One\n\nA *b* [@mant, p. 23]. More “words” [-@lam].\n\n> A long one.\\\n> In two lines. [@mant]\n\n## Two\n\nEnd\n';
  assert.equal(E.serialize(E.parse(md)), md); assert.deepEqual(E.parse(md).map(b => b.type), ['h', 'p', 'quote', 'h', 'p']); assert.deepEqual(E.parse(md)[1].runs[3].c, { id: 'mant', p: '23', named: false });
});
test('typed text that looks like a citation, a quote or a heading stays text', () => {
  for (const t of ['[@mant] and [-@lam]', '> not a quote', '# no', 'back\\slash', 'a\n> b', '* * *', '\\', 'x \\[@mant]', '1 < 2 > 0', ' > spaced', 'a\n\nb', '   ', '&nbsp;']) for (const type of ['p', 'quote']) {
    const b = E.parse(E.serialize([{ type, runs: [{ t }] }, { type: 'p', runs: [{ t: 'end' }] }]));
    assert.ok(b.every(x => x.runs.every(r => !r.c)), t); assert.equal(b[0].type, type, t); if (!/^\s|\n\n/.test(t)) assert.equal(E.text(b[0]), t);
  }
  const c = [{ type: 'p', runs: [{ t: 'ends in \\' }, { c: { id: 'mant', p: 'x]y', named: false } }] }]; assert.deepEqual(E.parse(E.serialize(c))[0].runs[1].c, { id: 'mant', p: 'xy', named: false });
});
test('empty paragraphs, soft wraps and old line ends', () => {
  assert.deepEqual(E.parse('a\r\nb\r\n\r\n&nbsp;\r\n\r\nc').map(E.text), ['a b', '', 'c']); assert.equal(E.serialize([]), ''); assert.equal(E.serialize([{ type: 'h', level: 1, runs: [] }, { type: 'p', runs: [{ t: 'x' }] }]), '&nbsp;\n\nx\n'); assert.equal(E.count('Four words here now [@mant, p. 3].'), 4);
});
test('MLA and APA leave the text where it is; Chicago moves the full stop and quotation mark before the number', () => {
  const md = 'He “said so” [@mant, p. 23]. Then [@lam], and “why?” [@mant]. Named [-@mant].';
  assert.deepEqual(lay('mla', md), ['He “said so” (Mantel 23). Then (Lam), and “why?” (Mantel). Named.']);
  assert.deepEqual(lay('apa', md), ['He “said so” (Mantel, 2010, p. 23). Then (Lam, 2020), and “why?” (Mantel, 2010). Named (2010).']);
  assert.deepEqual(lay('chicago', md), ['He “said so.”^1 Then,^2 and “why?”^3 Named.^4']);
  assert.deepEqual(lay('chicago', 'Both [@mant] [@lam]. *It* [@lam]; so. Q “x” [@mant]: y'), ['Both.^1 _It_;^2 so. Q “x”:^3 y']); assert.deepEqual(lay('mla', 'Both [@mant] [@lam].'), ['Both (Mantel; Lam).']);
});
test('a quotation set apart, and a source that was removed', () => {
  assert.deepEqual(lay('chicago', '> Done. [@mant]'), ['Done.^1']); assert.deepEqual(lay('mla', 'x [@gone].'), ['x (source removed).']); assert.deepEqual(lay('chicago', 'x [@gone].'), ['x.(source removed)']);
});
test('first page and list by style, and Markdown out', () => {
  const L = E.layout(book('mla'), 'Hi [@mant].'); assert.deepEqual([L.front, L.head, L.listTitle], [['Ada Quill', 'Ms. O', 'Eng', '4 January 2027'], 'Quill', 'Works Cited']);
  assert.deepEqual(E.layout(book('apa'), '').front, ['Ada Quill', 'HCC', 'Eng', 'Ms. O', 'January 4, 2027']); assert.deepEqual(E.layout(book('zzz', { author: '', due: 'x' }), '').front, ['Ms. O', 'Eng']);
  assert.equal(E.toMarkdown(E.layout(book('chicago'), '# H\n\nHi [@mant].')), '# T\n\nAda Quill\\\nEng\\\nJanuary 4, 2027\n\n## H\n\nHi.[^1]\n\n[^1]: Hilary Mantel, *Wolf Hall* (Picador, 2010).\n\n## Bibliography\n\nMantel, Hilary. *Wolf Hall*. Picador, 2010.\n');
});
test('a heading keeps a # at its end', () => { for (const t of ['Writing in C#', 'Room #', '#', 'The ##']) assert.equal(E.text(E.parse(E.serialize([{ type: 'h', level: 1, runs: [{ t }] }]))[0]), t); assert.equal(E.text(E.parse('# Closed ##\n')[0]), 'Closed'); });
