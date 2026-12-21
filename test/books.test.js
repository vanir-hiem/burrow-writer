'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createBooks } = require('../src/host/books');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'bw-'));
function setup(opts = {}) {
  const root = opts.root || tmp();
  const clock = opts.clock || { t: new Date(2026, 11, 20, 9, 0, 0).getTime() };
  return { root, clock, books: createBooks({ ...opts, root: () => root, now: () => clock.t }) };
}
const read = (...p) => fs.readFileSync(path.join(...p), 'utf8');
const sceneFile = (root, id, sid) => path.join(root, id, 'scenes', fs.readdirSync(path.join(root, id, 'scenes')).find(f => f.includes(sid)));

test('a new book is a folder of ordinary files with one chapter and one scene', () => {
  const { root, books } = setup();
  const id = books.create({ title: 'Low Water', author: 'M. Quade', color: '#233a80' });
  assert.equal(id, 'Low Water');
  const { book, texts } = books.open(id);
  assert.equal(book.chapters.length, 1);
  assert.equal(book.chapters[0].scenes.length, 1);
  assert.equal(book.goal, 300);
  assert.equal(texts[book.chapters[0].scenes[0].id], '');
  assert.equal(JSON.parse(read(root, id, 'book.json')).title, 'Low Water');
  assert.deepEqual(books.list().map(b => [b.id, b.title, b.author]), [['Low Water', 'Low Water', 'M. Quade']]);
});
test('awkward titles still make safe, separate folders', () => {
  const { root, books } = setup();
  assert.equal(books.create({ title: 'What? <A/B>: "yes"..' }), 'What A B yes');
  assert.equal(books.create({ title: 'What A B yes' }), 'What A B yes 2');
  assert.equal(books.create({ title: 'CON' }), 'CON book');
  assert.equal(books.create({ title: '../..' }), 'Untitled novel');
  assert.equal(fs.readdirSync(root).length, 4);
});
test('a saved scene is on disk as Markdown, and its file follows the title', () => {
  const { root, books } = setup();
  const id = books.create({ title: 'A' }), { book } = books.open(id), s = book.chapters[0].scenes[0];
  assert.deepEqual(books.saveScene(id, s.id, 'Hello *there*.\n'), { ok: true });
  s.title = 'Eleven feet down';
  assert.deepEqual(books.saveBook(id, book), { ok: true });
  assert.equal(read(root, id, 'scenes', `eleven-feet-down-${s.id}.md`), 'Hello *there*.\n');
  assert.equal(setup({ root }).books.open(id, { force: true }).texts[s.id], 'Hello *there*.\n');
});
test('saving leaves no stray files beside the scenes; the last good copy goes to backups', () => {
  const { root, books } = setup();
  const id = books.create({ title: 'A' }), sid = books.open(id).book.chapters[0].scenes[0].id;
  books.saveScene(id, sid, 'one\n'); books.saveScene(id, sid, 'two\n');
  assert.deepEqual(fs.readdirSync(path.join(root, id, 'scenes')).filter(f => !f.endsWith('.md')), []);
  assert.deepEqual(fs.readdirSync(path.join(root, id)).filter(f => /\.(bak|tmp)$/.test(f)), []);
  assert.ok(fs.readdirSync(path.join(root, id, 'backups', 'last')).some(f => read(root, id, 'backups', 'last', f) === 'one\n'));
});
test('a scene changed outside is never overwritten silently, and both versions are kept', () => {
  const { root, books } = setup();
  const id = books.create({ title: 'A' }), sid = books.open(id).book.chapters[0].scenes[0].id;
  books.saveScene(id, sid, 'mine 1\n');
  fs.writeFileSync(sceneFile(root, id, sid), 'theirs\n');
  assert.deepEqual(books.saveScene(id, sid, 'mine 2\n'), { ok: false, conflict: true, theirs: 'theirs\n' });
  assert.equal(fs.readFileSync(sceneFile(root, id, sid), 'utf8'), 'theirs\n');
  assert.ok(books.snapshots(id, sid).some(n => n.text === 'mine 2\n'));
  assert.deepEqual(books.saveScene(id, sid, 'mine 2\n', { keepMine: true }), { ok: true });
  assert.equal(fs.readFileSync(sceneFile(root, id, sid), 'utf8'), 'mine 2\n');
  assert.ok(books.snapshots(id, sid).some(n => n.text === 'theirs\n'));
});
test('choosing the outside version lets saving carry on from it', () => {
  const { root, books } = setup();
  const id = books.create({ title: 'A' }), sid = books.open(id).book.chapters[0].scenes[0].id;
  fs.writeFileSync(sceneFile(root, id, sid), 'theirs\n');
  books.saveScene(id, sid, 'mine\n');
  assert.equal(books.takeTheirs(id, sid), 'theirs\n');
  assert.deepEqual(books.saveScene(id, sid, 'theirs and more\n'), { ok: true });
});
test('a chapter list changed outside is reported, not overwritten', () => {
  const { root, books } = setup();
  const id = books.create({ title: 'A' }), { book } = books.open(id), f = path.join(root, id, 'book.json');
  fs.writeFileSync(f, JSON.stringify({ ...book, title: 'Changed' }));
  const r = books.saveBook(id, { ...book, title: 'Mine' });
  assert.equal(r.conflict, true);
  assert.equal(JSON.parse(fs.readFileSync(f)).title, 'Changed');
  assert.equal(books.saveBook(id, { ...book, title: 'Mine' }, { keepMine: true }).ok, true);
  assert.equal(JSON.parse(fs.readFileSync(f)).title, 'Mine');
});
test('a book open in one window cannot be opened in another until it closes or goes quiet', () => {
  const root = tmp(), clock = { t: 1e12 };
  const a = setup({ root, clock, computer: 'one' }).books, b = setup({ root, clock, computer: 'two' }).books;
  const id = a.create({ title: 'A' }); a.open(id);
  assert.deepEqual(b.open(id), { locked: true, computer: 'one' });
  a.close(id); assert.ok(b.open(id).book);
  assert.equal(a.open(id).locked, true);
  clock.t += 3 * 60e3; assert.ok(a.open(id).book, 'a lock nobody refreshed is stale');
});
test('the lock is freed when the program that held it has crashed', () => {
  const root = tmp(), id = setup({ root }).books.create({ title: 'A' });
  setup({ root, pid: 999999, computer: 'pc' }).books.open(id);
  assert.ok(setup({ root, computer: 'pc' }).books.open(id).book);
});
test('scenes found on disk but not in the list are added, never lost', () => {
  const { root, books } = setup();
  const id = books.create({ title: 'A' });
  fs.writeFileSync(path.join(root, id, 'scenes', 'Dropped in.md'), 'found me\n');
  const { book, texts, notices } = books.open(id), last = book.chapters.at(-1);
  assert.equal(last.title, 'Found scenes');
  assert.equal(last.scenes[0].title, 'Dropped in');
  assert.equal(texts[last.scenes[0].id], 'found me\n');
  assert.equal(notices.length, 1);
});
test('a missing scene comes back from the newest backup', () => {
  const { root, clock, books } = setup();
  const id = books.create({ title: 'A' }), sid = books.open(id).book.chapters[0].scenes[0].id;
  books.saveScene(id, sid, 'precious\n'); clock.t += 60e3; books.backup(id); books.close(id);
  fs.unlinkSync(sceneFile(root, id, sid));
  const r = books.open(id);
  assert.equal(r.texts[sid], 'precious\n');
  assert.match(r.notices[0], /backup/);
});
test('a broken book.json is put aside and rebuilt from the backup', () => {
  const { root, clock, books } = setup();
  const id = books.create({ title: 'Keep me' }), sid = books.open(id).book.chapters[0].scenes[0].id;
  books.saveScene(id, sid, 'text\n'); clock.t += 60e3; books.backup(id); books.close(id);
  fs.writeFileSync(path.join(root, id, 'book.json'), '{"title": "Ke');
  const r = books.open(id);
  assert.equal(r.book.title, 'Keep me'); assert.equal(r.texts[sid], 'text\n');
  assert.ok(fs.readdirSync(path.join(root, id)).some(f => f.startsWith('book.json.unreadable')));
});
test('with no backup, a broken book.json still opens with every scene', () => {
  const { root, books } = setup();
  const id = books.create({ title: 'B' }), sid = books.open(id).book.chapters[0].scenes[0].id;
  books.saveScene(id, sid, 'text\n'); books.close(id);
  fs.rmSync(path.join(root, id, 'backups'), { recursive: true }); fs.writeFileSync(path.join(root, id, 'book.json'), 'nope');
  assert.ok(Object.values(books.open(id).texts).includes('text\n'));
});
test('backups are made only when something changed, and old ones are thinned', () => {
  const { clock, books } = setup();
  const id = books.create({ title: 'A' }), sid = books.open(id).book.chapters[0].scenes[0].id;
  const n0 = books.backups(id).length;
  clock.t += 60e3; books.backup(id); assert.equal(books.backups(id).length, n0, 'nothing changed');
  for (let d = 0; d < 30; d++) for (let k = 0; k < 3; k++) { clock.t += 8 * 36e5; books.saveScene(id, sid, `v${d}.${k}\n`); books.backup(id); }
  const all = books.backups(id);
  assert.ok(all.length <= 24 && all.length >= 14, String(all.length));
  assert.ok(all[0].at > all.at(-1).at, 'newest first');
});
test('restoring a backup brings back the book and keeps what was there', () => {
  const { root, clock, books } = setup();
  const id = books.create({ title: 'A' }), { book } = books.open(id), s = book.chapters[0].scenes[0];
  books.saveScene(id, s.id, 'old\n'); clock.t += 60e3; books.backup(id);
  const old = books.backups(id)[0].name;
  const extra = books.newScene(id); book.chapters[0].scenes.push(extra); books.saveBook(id, book); books.saveScene(id, extra.id, 'new scene\n');
  books.saveScene(id, s.id, 'new\n'); clock.t += 60e3;
  const r = books.restore(id, old);
  assert.equal(r.texts[s.id], 'old\n'); assert.equal(Object.keys(r.texts).length, 1);
  assert.ok(fs.readdirSync(path.join(root, id, 'trash')).some(f => f.includes(extra.id)));
  assert.equal(books.restore(id, books.backups(id)[1].name).texts[extra.id], 'new scene\n', 'restoring can be undone');
});
test('snapshots keep a scene as it was, with a name and time', () => {
  const { clock, books } = setup();
  const id = books.create({ title: 'A' }), sid = books.open(id).book.chapters[0].scenes[0].id;
  books.snapshot(id, sid, 'first try\n', 'Before I cut: the/opening?'); clock.t += 1000; books.snapshot(id, sid, 'second\n');
  assert.deepEqual(books.snapshots(id, sid).map(n => [n.name, n.text]), [['Snapshot', 'second\n'], ['Before I cut the opening', 'first try\n']]);
});
test('a deleted scene goes to the trash folder and can come back', () => {
  const { root, books } = setup();
  const id = books.create({ title: 'A' }); books.open(id);
  const s = books.newScene(id); books.saveScene(id, s.id, 'keep\n');
  books.trash(id, s.id); assert.equal(fs.readdirSync(path.join(root, id, 'trash')).length, 1);
  assert.equal(books.untrash(id, s.id), 'keep\n');
  assert.equal(fs.readFileSync(sceneFile(root, id, s.id), 'utf8'), 'keep\n');
});
test('nothing outside the books folder can be reached', () => {
  const { books } = setup();
  const id = books.create({ title: 'A' }); books.open(id);
  for (const bad of ['..', '../x', 'A/../..', 'C:\\Windows', '', null, '.']) assert.throws(() => books.open(bad), /book/i, String(bad));
  for (const bad of ['../../x', 'zzzzzz', '', null]) assert.throws(() => books.saveScene(id, bad, 'x'), /scene/i, String(bad));
  assert.throws(() => books.restore(id, '../../x'), /backup/i);
});
test('a book made by a newer version is left alone', () => {
  const { root, books } = setup();
  const id = books.create({ title: 'A' });
  const f = path.join(root, id, 'book.json'); fs.writeFileSync(f, JSON.stringify({ ...JSON.parse(fs.readFileSync(f)), format: 99 }));
  assert.throws(() => books.open(id), /newer version/);
});
test('a hand-edited book.json with odd values still opens', () => {
  const { root, books } = setup();
  const id = books.create({ title: 'A' }), f = path.join(root, id, 'book.json');
  fs.writeFileSync(f, JSON.stringify({ format: 1, title: 5, goal: 'x', chapters: [null, { scenes: [{ id: '../../evil' }, { id: 'abc123', title: 7, stage: 99 }, { id: 'abc123' }] }] }));
  const { book } = books.open(id), all = book.chapters.flatMap(c => c.scenes);
  assert.ok(all.every(s => /^[a-z0-9]{6}$/.test(s.id) && typeof s.title === 'string'));
  assert.equal(new Set(all.map(s => s.id)).size, all.length); assert.equal(book.goal, 300);
});
test('a failed save says so and leaves the old text in place', () => {
  const { root, books } = setup();
  const id = books.create({ title: 'A' }), sid = books.open(id).book.chapters[0].scenes[0].id;
  books.saveScene(id, sid, 'safe\n');
  const f = sceneFile(root, id, sid); fs.mkdirSync(f + '.tmp'); // the temp file can't be written
  assert.throws(() => books.saveScene(id, sid, 'lost?\n'));
  assert.equal(fs.readFileSync(f, 'utf8'), 'safe\n');
});
