'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const core = require('burrow-core');
const { createHost, DEFAULTS } = require('../src/host');
const { createSpell } = require('../src/host/spell');
const { fromBook } = require('../src/engine/manuscript');

function setup(over = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bwh-')), picks = {};
  const config = core.createConfig({ dir, defaults: DEFAULTS, cipher: core.plainCipher, allowPlain: true }); config.init();
  const store = core.createStore({ dir }); store.init();
  const shown = [];
  const host = createHost({ config, store, version: '0.1.0', documents: dir, pick: { open: async () => picks.open, save: async (o) => { picks.asked = o; return picks.save; }, folder: async () => picks.folder, note: async () => picks.note }, openFile: async (f) => { shown.push(f); return picks.openError || ''; }, pdf: async (book) => Buffer.from(`PDF ${book.title}`), show: (f) => shown.push(f), updater: { check: async () => ({ latest: null, state: 'current' }), install: async () => ({ ok: true }) }, paper: 'letter', ...over });
  return { dir, host, picks, config, shown };
}

test('a book goes from first page to Word file and back', async () => {
  const { dir, host, picks } = setup();
  const { id } = await host.invoke('create', { title: 'Mine', author: 'Me', color: '#a3293d' });
  const { book } = await host.invoke('open', { id }), sid = book.chapters[0].scenes[0].id;
  await host.invoke('saveScene', { id, sid, md: 'Hello *you*.\n' });
  picks.save = path.join(dir, 'out.docx');
  assert.equal((await host.invoke('export', { id, format: 'word', look: 'ms', skip: [] })).file, 'out.docx');
  assert.equal(picks.asked.name, 'Mine.docx');
  picks.open = picks.save;
  const r = await host.invoke('import');
  const again = await host.invoke('open', { id: r.id });
  assert.equal(again.book.title, 'Mine'); assert.equal(again.book.author, 'Me'); assert.deepEqual(Object.values(again.texts), ['Hello *you*.\n']);
});
test('a file with no title takes its own name', async () => {
  const { dir, host, picks } = setup();
  picks.open = path.join(dir, 'My draft.md'); fs.writeFileSync(picks.open, 'Just text.');
  assert.equal((await host.invoke('import')).id, 'My draft');
});
test('cancelling a file window does nothing', async () => {
  const { host } = setup();
  assert.deepEqual(await host.invoke('import'), { cancelled: true });
  const { id } = await host.invoke('create', { title: 'A' }); await host.invoke('open', { id });
  assert.deepEqual(await host.invoke('export', { id, format: 'pdf', skip: [] }), { cancelled: true });
});
test('PDF and Markdown export, leaving out unticked chapters', async () => {
  const { dir, host, picks } = setup();
  const { id } = await host.invoke('sample'); const { book } = await host.invoke('open', { id });
  picks.save = path.join(dir, 'x.md'); await host.invoke('export', { id, format: 'md', skip: [book.chapters[0].id] });
  const md = fs.readFileSync(picks.save, 'utf8');
  assert.match(md, /## Main Street/); assert.doesNotMatch(md, /The steeple/);
  picks.save = path.join(dir, 'x.pdf'); await host.invoke('export', { id, format: 'pdf', skip: [] });
  assert.equal(fs.readFileSync(picks.save, 'utf8'), 'PDF Low Water');
});
test('ebook export', async () => {
  const { dir, host, picks } = setup();
  const { id } = await host.invoke('sample'); const { book } = await host.invoke('open', { id });
  picks.save = path.join(dir, 'x.epub'); await host.invoke('export', { id, format: 'epub', skip: [book.chapters[0].id] });
  assert.equal(picks.asked.name, 'Low Water.epub');
  const z = require('../src/host/zip').read(fs.readFileSync(picks.save));
  assert.match(z.get('OEBPS/chapter-1.xhtml').toString(), /Main Street/); assert.ok(!z.names.includes('OEBPS/chapter-3.xhtml'));
});
test('exporting into the book’s own folder of scenes is refused', async () => {
  const { host, picks } = setup();
  const { id } = await host.invoke('sample'); await host.invoke('open', { id });
  picks.save = path.join(host.books.dirOf(id), 'scenes', 'x.md');
  await assert.rejects(host.invoke('export', { id, format: 'md', skip: [] }), /somewhere else/);
});
test('the window can only call the operations that exist', async () => {
  const { host } = setup();
  for (const n of ['nope', 'constructor', '__proto__', 'toString']) await assert.rejects(host.invoke(n, {}), /Unknown/);
});
test('settings keep only what is known and valid', async () => {
  const { host, config } = setup();
  await host.invoke('settings', { theme: 'dark', size: 900, font: 'evil; url(x)', updates: false, folder: 'C:/Windows', junk: 1, words: ['Harrow', 5, 'June'] });
  const c = config.get();
  assert.deepEqual([c.theme, c.size, c.font, c.updates, c.folder, c.junk, c.words], ['dark', 30, 'Literata', false, '', undefined, ['Harrow', 'June']]);
});
test('changing the books folder closes open books and looks in the new place', async () => {
  const { dir, host, picks } = setup();
  const { id } = await host.invoke('create', { title: 'A' }); await host.invoke('open', { id });
  picks.folder = path.join(dir, 'elsewhere'); fs.mkdirSync(picks.folder);
  assert.equal((await host.invoke('pickFolder')).books.length, 0); assert.deepEqual(host.books.openIds(), []);
});
const updater = (over) => ({ check: async () => ({ latest: '0.2.0', state: 'available' }), install: async () => ({ ok: true }), ...over });
test('the update check says what is new, and why when it can’t tell', async () => {
  const { host } = setup({ updater: updater() });
  assert.deepEqual(await host.invoke('checkUpdate'), { latest: '0.2.0' }); assert.equal((await host.invoke('shelf')).latest, '0.2.0');
  await assert.rejects(setup({ updater: updater({ check: async () => ({ state: 'error', msg: 'Couldn’t reach GitHub.' }) }) }).host.invoke('checkUpdate'), /reach GitHub/);
});
test('a failed update says why, and an app that hosts the screens has no updating at all', async () => {
  await assert.rejects(setup({ updater: updater({ install: async () => ({ ok: false, msg: 'No match.' }) }) }).host.invoke('installUpdate'), /No match/);
  const inside = setup({ updater: undefined, embedded: true }).host;
  await assert.rejects(inside.invoke('installUpdate'), /Unknown/); assert.equal(await inside.dailyCheck(), null);
});
test('the automatic update check respects the setting, runs once a day, and is quiet when offline', async () => {
  let calls = 0; const count = updater({ check: async () => { calls++; return { latest: null, state: 'current' }; } });
  const s = setup({ updater: count }); await s.host.dailyCheck(); await s.host.dailyCheck(); assert.equal(calls, 1);
  const t = setup({ updater: count }); await t.host.invoke('settings', { updates: false }); await t.host.dailyCheck(); assert.equal(calls, 1);
  assert.equal(await setup({ updater: updater({ check: async () => ({ state: 'error', msg: 'x' }) }) }).host.dailyCheck(), null);
});
test('spelling works offline, with curly apostrophes and the writer’s own words', () => {
  let words = []; const sp = createSpell(() => words);
  assert.deepEqual(sp.wrong(['house', 'huose', 'don’t', 'Harroway', '1961', 'June’s', 'NASA']), ['huose', 'Harroway']);
  words = ['Harroway']; assert.deepEqual(sp.wrong(['Harroway', 'Harroway’s']), []);
  assert.ok(sp.suggest('huose').includes('house')); assert.ok(sp.suggest('dont').some(w => w === 'don’t'));
});
test('a book is put together in order, without unticked chapters', () => {
  const book = { title: 'T', author: 'A', chapters: [{ id: 'aaaaaa', title: 'One', scenes: [{ id: 's1' }, { id: 's2' }] }, { id: 'bbbbbb', title: 'Two', scenes: [{ id: 's3' }] }] };
  const d = fromBook(book, { s1: 'x', s2: '', s3: 'y' }, ['bbbbbb']);
  assert.deepEqual(d.chapters.map(c => [c.title, c.scenes.length]), [['One', 2]]);
});
test('inside another app: it says so, and names the book to reopen once', async () => {
  let resume = 'Mine';
  const { host } = setup({ embedded: true, resume: () => { const r = resume; resume = null; return r; } });
  const a = await host.invoke('shelf');
  assert.equal(a.settings.embedded, true); assert.equal(a.resume, 'Mine');
  assert.equal((await host.invoke('shelf')).resume, null);
  assert.equal((await setup().host.invoke('shelf')).settings.embedded, false);
});
test('settings changed by the other app are kept when this one saves', async () => {
  const { shared } = require('../src/host');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bwh-')), make = () => { const c = core.createConfig({ dir, defaults: DEFAULTS, cipher: core.plainCipher, allowPlain: true }); c.init(); return shared(c); };
  const a = make(), b = make();
  a.save({ words: ['Quill'] }); b.save({ size: 22 });
  assert.deepEqual(b.get().words, ['Quill']);
  assert.equal(make().get().size, 22);
});
test('research: add a file, open the PDF, and never export or count notes', async () => {
  const { dir, host, picks, shown } = setup(), { id } = await host.invoke('sample'), { notes } = await host.invoke('open', { id });
  assert.ok(notes.some(n => n.kind === 'people') && notes.some(n => n.kind === 'places') && notes.some(n => n.file === 'picture'), 'the sample shows each kind');
  assert.match((await host.invoke('picture', { id, nid: notes.find(n => n.file).id })).src, /^data:image\/svg\+xml;base64,/);
  assert.deepEqual(await host.invoke('addFile', { id }), { cancelled: true });
  picks.note = path.join(dir, 'Dam.pdf'); fs.writeFileSync(picks.note, '%PDF-');
  const { note } = await host.invoke('addFile', { id }); assert.equal(note.file, 'pdf');
  await host.invoke('openPdf', { id, nid: note.id }); assert.match(shown.at(-1), /dam-[a-z0-9]{6}\.pdf$/);
  picks.openError = 'No application'; await assert.rejects(host.invoke('openPdf', { id, nid: note.id }), /PDF program/);
  picks.save = path.join(dir, 'x.md'); await host.invoke('export', { id, format: 'md', skip: [] }); assert.doesNotMatch(fs.readFileSync(picks.save, 'utf8'), /electric bill/);
});
test('notes are made, saved, deleted and brought back by request', async () => {
  const { host } = setup(), { id } = await host.invoke('create', { title: 'A' }); await host.invoke('open', { id });
  const { note } = await host.invoke('newNote', { id, kind: 'people' });
  assert.deepEqual(await host.invoke('saveNote', { id, nid: note.id, note: { ...note, title: 'Teo', text: 'Twelve.' } }), { ok: true });
  await host.invoke('trashNote', { id, nid: note.id }); assert.equal((await host.invoke('untrashNote', { id, nid: note.id, kind: 'people' })).note.text, 'Twelve.');
  await assert.rejects(host.invoke('saveNote', { id, nid: note.id }));
});
test('the look is kept, and nonsense is ignored', async () => {
  const { host } = setup();
  const s = await host.invoke('settings', { skin: 'midnight', wave: false, colour: '#ff4fd8' });
  assert.deepEqual([s.skin, s.wave, s.magnetic, s.colour], ['midnight', false, true, '#ff4fd8']);
  const t = await host.invoke('settings', { skin: 'x"><b', wave: 'yes', magnetic: 1, colour: 'red;}' });
  assert.deepEqual([t.skin, t.wave, t.magnetic, t.colour], ['midnight', false, true, '#ff4fd8']);
});
