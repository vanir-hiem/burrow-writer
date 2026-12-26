'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const zip = require('../src/host/zip');
const epub = require('../src/host/epub');
const { parse } = require('../src/engine/markdown');

const book = { title: 'Salt & <Sand>', author: 'Ada "Q" Quill', chapters: [
  { title: 'One & only', scenes: [parse('a *b*\\\nnext line'), parse('c')] }, { title: 'Two', scenes: [parse('d')] }] };
const open = (b) => { const z = zip.read(epub.write(b)); return { ...z, text: (n) => z.get(n).toString('utf8') }; };

test('an ebook starts with the uncompressed type marker readers look for', () => {
  const buf = epub.write(book);
  assert.equal(buf.toString('latin1', 30, 58), 'mimetypeapplication/epub+zip');
  assert.equal(buf.readUInt16LE(8), 0, 'stored, not compressed');
  assert.equal(zip.read(buf).get('mimetype').toString(), 'application/epub+zip');
});
test('every file in the ebook is listed, exists, and is in reading order', () => {
  const z = open(book), opf = z.text('OEBPS/book.opf');
  assert.match(z.text('META-INF/container.xml'), /full-path="OEBPS\/book\.opf"/);
  const items = Object.fromEntries([...opf.matchAll(/<item id="([^"]+)" href="([^"]+)"/g)].map(m => [m[1], m[2]]));
  for (const f of Object.values(items)) assert.ok(z.names.includes(`OEBPS/${f}`), f);
  assert.deepEqual([...opf.matchAll(/<itemref idref="([^"]+)"/g)].map(m => items[m[1]]), ['title.xhtml', 'nav.xhtml', 'chapter-1.xhtml', 'chapter-2.xhtml']);
  assert.match(opf, /<dc:title>Salt &#38; &#60;Sand&#62;<\/dc:title>/); assert.match(opf, /<dc:creator>Ada &#34;Q&#34; Quill<\/dc:creator>/);
  assert.match(opf, /dcterms:modified">\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ</);
});
test('chapters keep their formatting and breaks, and the contents list links to them', () => {
  const z = open(book), one = z.text('OEBPS/chapter-1.xhtml');
  assert.match(one, /<h2>One &#38; only<\/h2><p>a <em>b<\/em><br\/>next line<\/p><p class="brk">\* \* \*<\/p><p>c<\/p>/);
  assert.match(z.text('OEBPS/nav.xhtml'), /<a href="chapter-1\.xhtml">One &#38; only<\/a>.*<a href="chapter-2\.xhtml">Two<\/a>/s);
});
test('the same book keeps its identity between exports, and a book with no author has none', () => {
  const id = (b) => /<dc:identifier id="id">([^<]+)</.exec(open(b).text('OEBPS/book.opf'))[1];
  assert.equal(id(book), id({ ...book, chapters: [] })); assert.notEqual(id(book), id({ ...book, title: 'Other' }));
  assert.doesNotMatch(open({ ...book, author: '' }).text('OEBPS/book.opf'), /dc:creator/);
});
test('characters an ebook may not contain are left out instead of breaking it', () => {
  const z = open({ title: 'T\u0001', author: '', chapters: [{ title: 'A\u000b', scenes: [parse('x\u0002y \ud800 \u{1F30A}')] }] });
  assert.match(z.text('OEBPS/chapter-1.xhtml'), /<h2>A<\/h2><p>xy {2}\u{1F30A}<\/p>/u); assert.match(z.text('OEBPS/book.opf'), /<dc:title>T<\/dc:title>/);
});
test('blank names get a plain one, since readers refuse an empty title', () => {
  const z = open({ title: ' \u0001', author: ' ', chapters: [{ title: '   ', scenes: [parse('x')] }] }), opf = z.text('OEBPS/book.opf');
  assert.match(opf, /<dc:title>Untitled novel</); assert.doesNotMatch(opf, /dc:creator/);
  assert.match(z.text('OEBPS/nav.xhtml'), />Untitled chapter<\/a>/); assert.match(z.text('OEBPS/chapter-1.xhtml'), /<title>Untitled chapter</);
});
