'use strict';
// School papers on disk, and the ways in and out.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const core = require('burrow-core');
const { createBooks } = require('../src/host/books');
const { createHost, DEFAULTS } = require('../src/host');
const docx = require('../src/host/docx');
const zip = require('../src/host/zip');
const ES = require('../src/engine/essay');
const { recordPage } = require('../src/pdf');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'bwp-'));
const TEXT = '# Water\n\nIt “rose” [@mantel, p. 23]. Again [@mantel, p. 30].\n\n> Long & slow. [@mantel]\n';
const SOURCES = [{ id: 'mantel', type: 'book', authors: [{ f: 'Hilary', l: 'Mantel' }], title: 'Wolf Hall', publisher: 'Picador', y: '2010', notes: [{ q: true, t: 'rose', p: '23' }] }];
function setup() { const root = tmp(), clock = { t: new Date(2026, 11, 20, 9).getTime() }; return { root, clock, books: createBooks({ root: () => root, now: () => clock.t }) }; }

test('a paper is one Markdown file with its sources beside it, in a format older versions refuse', () => {
  const s = setup(), id = s.books.create({ title: 'Lake', kind: 'paper', chapters: [{ scenes: [{ text: TEXT }] }] }), dir = path.join(s.root, id), r = s.books.open(id), sid = r.book.chapters[0].scenes[0].id;
  assert.deepEqual(fs.readdirSync(path.join(dir, 'scenes')), [`paper-${sid}.md`]); assert.deepEqual([r.book.format, r.book.kind, r.book.color, r.book.paper.style], [3, 'paper', '#1f6b52', 'mla']); assert.equal(s.books.create({ kind: 'paper' }), 'Untitled paper');
  s.books.saveBook(id, { ...r.book, title: 'New', sources: [...SOURCES, { id: 'mantel' }, { id: '../x' }, null], paper: { style: 'apa', want: 700, junk: 1 }, log: [{ d: '2026-12-20', added: 5, sec: 90, at: ['Water', 3] }, { d: 'x' }] }); s.books.close(id);
  const { book } = s.books.open(id); assert.deepEqual(book.sources.map(x => x.id), ['mantel']); assert.equal(book.sources[0].notes[0].p, '23'); assert.deepEqual(book.paper, { style: 'apa', teacher: '', course: '', school: '', want: 700, asked: '' }); assert.deepEqual(book.log, [{ d: '2026-12-20', added: 5, cut: 0, sec: 90, at: ['Water'] }]);
  assert.equal(JSON.parse(fs.readFileSync(path.join(s.root, s.books.create({ title: 'N' }), 'book.json'), 'utf8')).format, 1);
});
test('a paper survives a renamed file, a lost file, a damaged list and going back to a backup', () => {
  const s = setup(), id = s.books.create({ title: 'Lake', kind: 'paper', chapters: [{ scenes: [{ text: TEXT }] }] }), at = path.join(s.root, id, 'scenes'), { book } = s.books.open(id), sid = book.chapters[0].scenes[0].id;
  s.books.saveBook(id, { ...book, sources: SOURCES }); s.clock.t += 5000; s.books.close(id);
  const again = () => { const r = s.books.open(id); s.books.close(id); return { r, t: r.texts[r.book.chapters[0].scenes[0].id] }; };
  fs.renameSync(path.join(at, `paper-${sid}.md`), path.join(at, 'Draft.md')); let x = again(); assert.equal(x.t, TEXT); assert.deepEqual(x.r.notices, []);
  fs.rmSync(path.join(at, fs.readdirSync(at)[0])); x = again(); assert.match(x.r.notices[0], /The paper’s file/);
  s.books.open(id); const old = s.books.backups(id).find(b => fs.readFileSync(path.join(s.root, id, 'backups', b.name, 'book.json'), 'utf8').includes('Picador')).name; s.clock.t += 5000; assert.equal(s.books.restore(id, old).book.sources[0].title, 'Wolf Hall'); s.books.close(id);
  const id2 = s.books.create({ kind: 'paper', chapters: [{ scenes: [{ text: TEXT }] }] }); fs.writeFileSync(path.join(s.root, id2, 'book.json'), '{oops'); const r = s.books.open(id2); assert.equal(r.book.kind, 'paper'); assert.equal(Object.values(r.texts)[0], TEXT);
});

function app() {
  const dir = tmp(), picks = {}, config = core.createConfig({ dir, defaults: DEFAULTS, cipher: core.plainCipher, allowPlain: true }); config.init(); const store = core.createStore({ dir }); store.init(); const printed = [], open = async () => picks.open;
  return { dir, picks, printed, host: createHost({ config, store, version: '3.0.0', documents: dir, paper: 'letter', show() {}, openFile: async () => '', pick: { open, sources: open, save: async (o) => { picks.asked = o; return picks.save; } }, pdf: async (d, look) => { printed.push([d, look]); return Buffer.from('PDF'); } }) };
}
async function paper(a, style) {
  const { id } = await a.host.invoke('create', { title: 'Lake', author: 'Ada Quill', kind: 'paper' }), { book } = await a.host.invoke('open', { id }), sid = book.chapters[0].scenes[0].id;
  await a.host.invoke('saveScene', { id, sid, md: TEXT }); await a.host.invoke('saveBook', { id, book: { ...book, due: '2027-01-04', sources: SOURCES, paper: { style, teacher: 'Ms. O' }, log: [{ d: '2026-12-20', added: 9, sec: 90, at: ['Water'] }] } }); return { id, sid };
}
test('a paper goes to Word with headings, footnotes and page numbers of Word’s own', async () => {
  const a = app(), out = async (id, format) => { a.picks.save = path.join(a.dir, `out.${format}`); await a.host.invoke('export', { id, format }); return fs.readFileSync(a.picks.save); };
  const c = zip.read(await out((await paper(a, 'chicago')).id, 'word')), doc = c.get('word/document.xml').toString(), foot = c.get('word/footnotes.xml').toString();
  assert.match(doc, /“rose.”<\/w:t><\/w:r><w:r><w:rPr><w:rStyle w:val="FootnoteReference"\/><\/w:rPr><w:footnoteReference w:id="1"\/>/); assert.equal(foot.match(/<w:footnote /g).length, 5); assert.match(foot, /Picador, 2010\), 23\./); assert.match(foot, /Wolf Hall<\/w:t><\/w:r><w:r><w:t xml:space="preserve">, 30\./); assert.match(doc, /<w:titlePg\/>/); assert.match(doc, /Long &#38; slow\./);
  const { id } = await paper(a, 'mla'), m = zip.read(await out(id, 'word')), md = m.get('word/document.xml').toString(); assert.ok(!m.get('word/footnotes.xml')); assert.doesNotMatch(md, /titlePg/); assert.match(m.get('word/header1.xml').toString(), /Quill <\/w:t>/); assert.match(md, /Ada Quill[^]*Ms\. O[^]*4 January 2027[^]*Lake[^]*\(Mantel 23\)[^]*Works Cited/);
  assert.match((await out(id, 'md')).toString(), /^# Lake\n[^]*## Works Cited\n/); await out(id, 'pdf'); assert.deepEqual([a.printed[0][1], a.printed[0][0].listTitle], ['paper', 'Works Cited']); await assert.rejects(a.host.invoke('export', { id, format: 'epub' }), /Pick a file type/);
});
test('a Word file comes in as a paper: headings, long quotations, and footnotes as a note', async () => {
  const a = app(), { id } = await paper(a, 'chicago'); a.picks.save = path.join(a.dir, 'x.docx'); await a.host.invoke('export', { id, format: 'word' }); a.picks.open = a.picks.save;
  const r = await a.host.invoke('import', { kind: 'paper' }), b = await a.host.invoke('open', { id: r.id }), t = Object.values(b.texts)[0];
  assert.deepEqual([r.paper, r.foot, r.left, b.book.kind, b.book.title, b.book.author], [true, 3, [], 'paper', 'Lake', 'Ada Quill']); assert.match(t, /^# Water$/m); assert.match(t, /^> Long & slow\. \[note 3\]$/m); assert.match(b.notes[0].text, /^1\. Hilary Mantel/); assert.match(t, /It “rose.” \[note 1\] Again\. \[note 2\]/); assert.doesNotMatch(t, /\*Long/); assert.match(b.book.log[0].at[0], /Brought in from x/);
  const n = await a.host.invoke('import', {}); assert.ok(!n.paper && n.chapters); // without asking for a paper, it is a novel as before
  a.picks.open = path.join(a.dir, 'm.md'); fs.writeFileSync(a.picks.open, '# My title\n\n## Part\n\n### Sub\n\n> Q\n\nText.\n'); const k = await a.host.invoke('open', { id: (await a.host.invoke('import', { kind: 'paper' })).id });
  assert.equal(k.book.title, 'My title'); assert.equal(Object.values(k.texts)[0], '# Part\n\n## Sub\n\n> Q\n\nText.\n');
});
test('library files and the record', async () => {
  const a = app(), { id, sid } = await paper(a, 'mla'); a.picks.open = path.join(a.dir, 'c.ris'); fs.writeFileSync(a.picks.open, 'TY  - BOOK\nTI  - Dams\nER  - \n'); assert.equal((await a.host.invoke('openSources')).sources[0].title, 'Dams');
  fs.writeFileSync(a.picks.open, 'no'); await assert.rejects(a.host.invoke('openSources'), /No sources found/); a.picks.open = undefined; assert.deepEqual(await a.host.invoke('openSources'), { cancelled: true });
  await a.host.invoke('snapshot', { id, sid, md: TEXT, name: 'First <draft>' }); a.picks.save = path.join(a.dir, 'r.pdf'); await a.host.invoke('exportRecord', { id }); const [d, look] = a.printed[0]; assert.equal(look, 'record');
  const html = recordPage(d); assert.match(html, /2026-12-20<\/td><td>Water<\/td><td class="n">9<\/td><td class="n">0<\/td><td class="n">2 min/); assert.match(html, /First draft|First &#60;draft&#62;/);
});
