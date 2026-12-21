'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { parse } = require('../src/engine/markdown');
const { split } = require('../src/engine/manuscript');
const zip = require('../src/host/zip');
const docx = require('../src/host/docx');

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const file = (body, extra = []) => zip.write([{ name: 'word/document.xml', data: `<?xml version="1.0"?><w:document ${W}><w:body>${body}</w:body></w:document>` }, ...extra]);
const para = (inner, style) => `<w:p>${style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : ''}${inner}</w:p>`;
const run = (t, pr = '') => `<w:r><w:rPr>${pr}</w:rPr><w:t xml:space="preserve">${t}</w:t></w:r>`;
const runs = (body, extra) => docx.read(file(body, extra)).blocks.map(b => b.runs);

const BOOK = () => ({ title: 'Low & Water', author: 'Marisol Quade', chapters: [
  { title: 'The steeple', scenes: [parse('June *counted* **nine**.\n\n“Tea & <cake>?”\n\nline one\\\nline two'), parse('Later that ***day***.')] },
  { title: 'High water', scenes: [parse('Rain.\n\n## A letter\n\nDear June,')] }] });

test('a zip reads back what was written, and spots damage', () => {
  const z = zip.write([{ name: 'a.txt', data: 'hello' }, { name: 'b/é.bin', data: Buffer.alloc(5000, 7) }]);
  assert.equal(zip.read(z).get('a.txt').toString(), 'hello'); assert.equal(zip.read(z).get('b/é.bin').length, 5000);
  assert.throws(() => zip.read(Buffer.from('not a zip at all, sorry')), /not a Word/i);
  assert.throws(() => zip.read(z.subarray(0, 40)), /not a Word|damaged/i);
});
test('a tiny file that unpacks to something huge is refused', () => {
  const z = zip.read(zip.write([{ name: 'x', data: Buffer.alloc(3e6) }]), 1e6);
  assert.throws(() => z.get('x'), /too large/i);
});
for (const look of ['ms', 'book']) test(`a book exported to Word (${look}) comes back the same`, () => {
  const d = docx.read(docx.write(BOOK(), look));
  assert.deepEqual(split(d.blocks, d), BOOK());
});
test('reads formatting, including turned-off formatting and named styles', () => {
  const styles = { name: 'word/styles.xml', data: `<w:styles ${W}><w:style w:type="character" w:styleId="Em"><w:name w:val="Emphasis"/><w:rPr><w:i/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="L"><w:name w:val="Letter"/><w:rPr><w:i/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="L2"><w:name w:val="Letter 2"/><w:basedOn w:val="L"/></w:style></w:styles>` };
  assert.deepEqual(runs(para(run('a', '<w:b/>') + run('b', '<w:b w:val="0"/>') + run('c', '<w:i w:val="true"/>') + run('d', '<w:rStyle w:val="Em"/>'))
    + para(run('e') + run('f', '<w:i w:val="false"/>'), 'L2'), [styles]),
  [[{ t: 'a', b: true }, { t: 'b' }, { t: 'cd', i: true }], [{ t: 'e', i: true }, { t: 'f' }]]);
});
test('formatting of the paragraph mark does not leak into the text', () => {
  assert.deepEqual(runs(`<w:p><w:pPr><w:rPr><w:b/></w:rPr></w:pPr>${run('plain')}</w:p>`), [[{ t: 'plain' }]]);
});
test('tracked deletions, field codes and duplicate fallbacks stay out; insertions and links stay in', () => {
  assert.deepEqual(runs(para(run('a') + `<w:del><w:r><w:delText>gone</w:delText></w:r></w:del><w:moveFrom>${run('moved')}</w:moveFrom><w:ins>${run('b')}</w:ins><w:r><w:instrText>PAGE</w:instrText></w:r><w:hyperlink>${run('c')}</w:hyperlink><mc:Fallback>${run('twice')}</mc:Fallback>`)), [[{ t: 'abc' }]]);
});
test('entities, tabs, hyphens and line breaks come through', () => {
  assert.deepEqual(runs(para(`<w:r><w:t>&lt;a&gt; &amp;amp; &#8220;q&#x201D;</w:t><w:br/><w:tab/><w:t>x</w:t><w:noBreakHyphen/><w:t>y</w:t><w:br w:type="page"/></w:r>`)), [[{ t: '<a> &amp; “q”\n\tx-y' }]]);
});
test('Word headings are found by style name in any language, and by outline level', () => {
  const styles = { name: 'word/styles.xml', data: `<w:styles ${W}><w:style w:type="paragraph" w:styleId="Titre1"><w:name w:val="heading 1"/></w:style><w:style w:type="paragraph" w:styleId="Mine"><w:name w:val="My chapter"/><w:pPr><w:outlineLvl w:val="0"/></w:pPr></w:style><w:style w:type="paragraph" w:styleId="T"><w:name w:val="Title"/></w:style></w:styles>` };
  const d = docx.read(file(para(run('Book'), 'T') + para(run('One', '<w:b/>'), 'Titre1') + para(run('a')) + para(run('Two'), 'Mine') + para(run('b')), [styles]));
  assert.equal(d.title, 'Book');
  assert.deepEqual(split(d.blocks, d).chapters.map(c => c.title), ['One', 'Two']);
});
test('every common scene break is recognised', () => {
  for (const s of ['***', '* * *', '#', '# # #', '⁂', '~', '* * * * *', '• • •', '---', '—', '§'])
    assert.equal(docx.read(file(para(run('a')) + para(run(s)) + para(run('b')))).blocks[1].type, 'break', s);
});
test('says what could not be brought in', () => {
  assert.deepEqual(docx.read(file(para(run('a') + '<w:r><w:footnoteReference w:id="2"/></w:r><w:r><w:drawing/></w:r>'))).left, ['1 footnote', '1 picture']);
  assert.deepEqual(docx.read(file(para(run('a')))).left, []);
});
test('an old .doc or a random file gets a useful message', () => {
  assert.throws(() => docx.read(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 1, 2, 3])), /older Word/);
  assert.throws(() => docx.read(zip.write([{ name: 'x', data: 'y' }])), /not a Word/i);
});
test('characters Word refuses are left out of the file', () => {
  const d = docx.read(docx.write({ title: 'T', author: '', chapters: [{ title: 'One', scenes: [[{ type: 'p', runs: [{ t: 'a\u0001\u000bb\ud800c' }] }]] }] }, 'ms'));
  assert.equal(d.blocks.at(-1).runs[0].t, 'abc');
});
