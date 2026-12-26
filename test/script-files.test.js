'use strict';
// Scripts on disk, and the ways in and out.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const core = require('burrow-core');
const { createBooks } = require('../src/host/books');
const { createHost, DEFAULTS } = require('../src/host');
const fdx = require('../src/host/fdx');
const zip = require('../src/host/zip');
const SC = require('../src/engine/script');
const { scriptPage } = require('../src/pdf');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'bws-'));
const TEXT = 'INT. BAR - DAY\n\n= They meet.\n\nHe *waits*. [[why?]]\n\nJUNE\n(low)\nHi & bye.\n\nCUT TO:\n\nEXT. LAKE - NIGHT\n';
const plain = (t) => SC.read(t).lines.map(l => [l.k, SC.text(l)]);
function setup() { const root = tmp(), clock = { t: new Date(2026, 11, 20, 9).getTime() }; return { root, clock, books: createBooks({ root: () => root, now: () => clock.t }) }; }
const start = (s, o = {}) => { const id = s.books.create({ title: 'Film', kind: 'screen', chapters: [{ scenes: [{ text: TEXT }] }], ...o }), r = s.books.open(id); return { id, r, sid: r.book.chapters[0].scenes[0].id, dir: path.join(s.root, id) }; };

test('a script is one Fountain file, and novels keep the format older versions can open', () => {
  const s = setup(), { r, sid, dir } = start(s, { source: 'Her novel', contact: 'x' });
  assert.deepEqual(fs.readdirSync(path.join(dir, 'scenes')), [`script-${sid}.fountain`]); assert.equal(r.texts[sid], TEXT);
  assert.deepEqual([r.book.format, r.book.kind, r.book.source, r.book.color], [2, 'screen', 'Her novel', '#f4f1e6']);
  const n = s.books.create({ title: 'N' }), book = JSON.parse(fs.readFileSync(path.join(s.root, n, 'book.json'), 'utf8')); assert.equal(book.format, 1); assert.ok(!('kind' in book));
  assert.deepEqual(s.books.list().map(b => b.kind).sort(), ['screen', undefined]); assert.equal(s.books.create({ kind: 'stage' }), 'Untitled play');
});
test('saving, changes from outside, snapshots and going back to a backup work for a script', () => {
  const s = setup(), { id, sid, dir, r } = start(s), file = path.join(dir, 'scenes', `script-${sid}.fountain`), { books } = s;
  assert.deepEqual(books.saveScene(id, sid, 'One.\n'), { ok: true }); books.saveBook(id, { ...r.book, title: 'New name' }); assert.equal(fs.readFileSync(file, 'utf8'), 'One.\n');
  fs.writeFileSync(file, 'Theirs.\n'); assert.equal(books.saveScene(id, sid, 'Mine.\n').conflict, true); assert.equal(fs.readFileSync(file, 'utf8'), 'Theirs.\n');
  assert.deepEqual(books.saveScene(id, sid, 'Mine.\n', { keepMine: true }), { ok: true });
  assert.deepEqual(books.snapshots(id, sid).map(x => [x.name, x.text]).sort(), [['Changed outside Burrow Writer', 'Theirs.\n'], ['Written in Burrow Writer', 'Mine.\n']]);
  assert.ok(fs.readdirSync(path.join(dir, 'snapshots', sid)).every(f => f.endsWith('.fountain')));
  const first = books.backups(id).at(-1).name; s.clock.t += 5000; assert.equal(books.restore(id, first).texts[sid], TEXT); assert.equal(books.backups(id).length, 3);
});
test('a script survives a lost file, a renamed file, a damaged list and a second copy', () => {
  const s = setup(), { id, sid, dir } = start(s), at = path.join(dir, 'scenes'), file = path.join(at, `script-${sid}.fountain`); s.books.close(id);
  const again = () => { const r = s.books.open(id); s.books.close(id); return { r, t: r.texts[r.book.chapters[0].scenes[0].id] }; };
  fs.rmSync(file); let x = again(); assert.equal(x.t, TEXT); assert.match(x.r.notices[0], /The script’s file was missing, so it was brought back/);
  fs.renameSync(file, path.join(at, 'Draft two.fountain')); x = again(); assert.equal(x.t, TEXT); assert.deepEqual(x.r.notices, []); assert.equal(fs.readdirSync(at).length, 1);
  fs.writeFileSync(path.join(at, 'other.fountain'), 'Other.\n'); x = again(); assert.equal(x.t, TEXT); assert.match(x.r.notices[0], /another script in it/); assert.equal(fs.readdirSync(at).length, 2);
  fs.rmSync(path.join(dir, 'backups'), { recursive: true }); fs.rmSync(path.join(at, fs.readdirSync(at).find(f => f.startsWith('other')))); fs.writeFileSync(path.join(dir, 'book.json'), '{oops');
  x = again(); assert.equal(x.t, TEXT); assert.equal(x.r.book.kind, 'screen');
});

function app(over = {}) {
  const dir = tmp(), picks = {}, config = core.createConfig({ dir, defaults: DEFAULTS, cipher: core.plainCipher, allowPlain: true }); config.init();
  const store = core.createStore({ dir }); store.init(); const printed = [];
  const host = createHost({ config, store, version: '2.0.0', documents: dir, paper: 'letter', show() {}, openFile: async () => '', pick: { open: async () => picks.open, save: async (o) => { picks.asked = o; return picks.save; } }, pdf: async (d, look) => { printed.push([d, look]); return Buffer.from('PDF'); }, ...over });
  return { dir, host, picks, printed };
}
test('a script goes out as each kind of file, and Fountain and Final Draft come back the same', async () => {
  const { dir, host, picks, printed } = app(); const { id } = await host.invoke('create', { title: 'Film', author: 'M. Quade', kind: 'screen' });
  const { book } = await host.invoke('open', { id }), sid = book.chapters[0].scenes[0].id; await host.invoke('saveScene', { id, sid, md: TEXT }); await host.invoke('saveBook', { id, book: { ...book, contact: 'me' } });
  const out = async (format, o) => { picks.save = path.join(dir, `out.${format}`); await host.invoke('export', { id, format, ...o }); return fs.readFileSync(picks.save); };
  for (const f of ['fountain', 'fdx']) {
    await out(f); assert.equal(picks.asked.name, `Film.${f}`); picks.open = picks.save; const r = await host.invoke('import'), b = await host.invoke('open', { id: r.id });
    assert.deepEqual([r.script, r.left, b.book.title.toLowerCase(), b.book.author], ['screen', [], 'film', 'M. Quade']);
    assert.deepEqual(plain(Object.values(b.texts)[0]), plain(f === 'fdx' ? TEXT.replace(' [[why?]]', '') : TEXT)); assert.match(Object.values(b.texts)[0], /= They meet\.[^]*He \*waits\*/);
  }
  await out('pdf', { nums: true }); assert.equal(printed[0][1], 'script'); assert.equal(printed[0][0].sheets.length, 2); assert.match(SC.text({ runs: printed[0][0].sheets[1][6] }), /^ {7}1 +INT\. BAR/);
  await out('pdf', { title: false }); assert.equal(printed[1][0].sheets.length, 1);
  await assert.rejects(host.invoke('export', { id, format: 'epub' }), /Pick a file type/);
  const doc = zip.read(await out('word')).get('word/document.xml').toString(); assert.match(doc, /w:left="3168"[^>]*\/><w:jc w:val="left"\/><\/w:pPr><w:r><w:t xml:space="preserve">JUNE</); assert.match(doc, /Hi &#38; bye\./); assert.doesNotMatch(doc, /why/);
});
test('a play is known by its headings', async () => {
  const { dir, host, picks } = app(); picks.open = path.join(dir, 'The Bell.fountain'); fs.writeFileSync(picks.open, '# Act one\n\n.Scene 1\n\nDark.\n');
  const r = await host.invoke('import'); assert.deepEqual([r.id, r.script], ['The Bell', 'stage']);
});
test('Final Draft files: two people at once, notes, odd types, and what isn’t one', () => {
  const f = `<?xml version="1.0"?><FinalDraft DocumentType="Script" Version="5"><Content>
<Paragraph Number="3" Type="Scene Heading"><SceneProperties Length="1/8"><Summary><Paragraph><Text>They </Text><Text>meet.</Text></Paragraph></Summary></SceneProperties><Text>INT. BAR</Text></Paragraph>
<Paragraph Type="Shot"><Text Style="Bold+Underline">CLOSE</Text><Text> on &quot;her&quot;</Text><ScriptNote><Paragraph><Text>cut?</Text></Paragraph></ScriptNote></Paragraph>
<Paragraph><DualDialogue><Paragraph Type="Character"><Text>A</Text></Paragraph><Paragraph Type="Parenthetical"><Text>(low)</Text></Paragraph><Paragraph Type="Dialogue"><Text>Hi</Text></Paragraph></DualDialogue></Paragraph>
</Content><TitlePage><Content><Paragraph><Text>BIG</Text></Paragraph><Paragraph><Text>written by</Text></Paragraph><Paragraph><Text>Q</Text></Paragraph></Content></TitlePage><SmartType><Characters><Character>A</Character></Characters></SmartType></FinalDraft>`;
  const r = fdx.read(f); assert.deepEqual(r.lines.map(l => [l.k, SC.text(l)]), [['scene', 'INT. BAR'], ['action', 'CLOSE on "her"'], ['character', 'A'], ['paren', 'low'], ['dialogue', 'Hi']]);
  assert.equal(r.lines[0].syn, 'They meet.'); assert.deepEqual([r.title, r.author], ['BIG', 'Q']); assert.deepEqual(r.left, ['scene numbers', 'notes', 'side-by-side dialogue']);
  assert.throws(() => fdx.read('<html>'), /not a Final Draft script/);
});
test('a printed script can’t carry markup', () => assert.ok(scriptPage({ title: '<b>', sheets: [[[{ t: '<script>' }]]] }).includes('&#60;script&#62;')));
