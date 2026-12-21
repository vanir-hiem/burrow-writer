'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createBooks } = require('../src/host/books');

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
function setup() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bwn-')), clock = { t: new Date(2026, 11, 21, 9, 0, 0).getTime() };
  const books = createBooks({ root: () => root, now: () => clock.t }), id = books.create({ title: 'A' });
  const dir = path.join(root, id), file = (name, data = PNG) => { const f = path.join(root, name); fs.writeFileSync(f, data); return f; };
  return { root, clock, books, id, dir, file, first: books.open(id), again: () => books.open(id, { force: true }) };
}
const files = (dir, kind) => { try { return fs.readdirSync(path.join(dir, 'notes', kind)).sort(); } catch { return []; } };
const read = (...p) => fs.readFileSync(path.join(...p), 'utf8');

test('a note is a plain file under its heading, named after its title', () => {
  const { books, id, dir, first, again } = setup();
  assert.deepEqual(first.notes, []);
  const n = books.newNote(id, 'people');
  assert.deepEqual({ ...n, id: '' }, { id: '', kind: 'people', title: '', text: '', file: '' });
  assert.deepEqual(books.saveNote(id, n.id, { kind: 'people', title: 'June Pell', text: 'Counts things.\n\nSeventeen.' }), { ok: true });
  assert.deepEqual(files(dir, 'people'), [`june-pell-${n.id}.md`]);
  assert.equal(read(dir, 'notes', 'people', `june-pell-${n.id}.md`), '# June Pell\n\nCounts things.\n\nSeventeen.\n');
  assert.deepEqual(again().notes, [{ id: n.id, kind: 'people', title: 'June Pell', text: 'Counts things.\n\nSeventeen.', file: '' }]);
  assert.ok(!('notes' in JSON.parse(read(dir, 'book.json'))), 'older versions can still open the book');
});
test('whatever is typed in a note comes back exactly', () => {
  const { books, id, again } = setup(), n = books.newNote(id, 'places');
  for (const [title, text] of [['', ''], ['T', ''], ['', '# not a title'], ['', 'plain'], ['T', '\n\nspaced\n\n'], ['#1 fan', '# a\n# b'], ['  ', 'x']]) {
    books.saveNote(id, n.id, { kind: 'places', title, text });
    const [r] = again().notes; assert.deepEqual([r.title, r.text], [title.trim(), text], JSON.stringify([title, text]));
  }
});
test('moving a note to another heading moves its file, picture included', () => {
  const { books, id, dir, file, again } = setup(), n = books.addFile(id, file('Old Map.PNG'));
  assert.deepEqual([n.kind, n.title, n.file], ['research', 'Old Map', 'picture']);
  books.saveNote(id, n.id, { kind: 'places', title: 'The map', text: 'Yellow is ours.' });
  assert.deepEqual(files(dir, 'research'), []); assert.deepEqual(files(dir, 'places'), [`the-map-${n.id}.md`, `the-map-${n.id}.png`]);
  assert.equal(again().notes[0].file, 'picture');
});
test('pictures and PDFs are copied in; anything else is refused', () => {
  const { books, id, file } = setup(), from = file('map.png'), pic = books.addFile(id, from), pdf = books.addFile(id, file('Dam survey, 1961.pdf', '%PDF-'));
  fs.rmSync(from); assert.equal(books.picture(id, pic.id), `data:image/png;base64,${PNG.toString('base64')}`);
  assert.deepEqual([pdf.title, pdf.file], ['Dam survey, 1961', 'pdf']); assert.equal(fs.readFileSync(books.pdfOf(id, pdf.id), 'utf8'), '%PDF-');
  assert.throws(() => books.pdfOf(id, pic.id), /PDF/); assert.throws(() => books.picture(id, pdf.id), /picture/);
  assert.throws(() => books.addFile(id, file('run.exe')), /pictures and PDFs/);
});
test('files put in the folder by hand become notes, and their names and text are kept', () => {
  const { books, id, dir, again } = setup(), at = path.join(dir, 'notes', 'research'); fs.mkdirSync(at, { recursive: true });
  fs.writeFileSync(path.join(at, 'How dams work.md'), '# Part one\r\nWater.\r\n'); fs.writeFileSync(path.join(at, 'Lake, 1961.jpg'), PNG);
  fs.writeFileSync(path.join(at, 'sheet.xlsx'), 'x'); fs.mkdirSync(path.join(at, 'folder.md'));
  const { notes } = again();
  assert.deepEqual(notes.map(n => [n.title, n.text, n.file]), [['How dams work', '# Part one\nWater.', ''], ['Lake, 1961', '', 'picture']]);
  assert.deepEqual(again().notes, notes, 'the same the next time'); assert.ok(files(dir, 'research').includes('sheet.xlsx'));
  const [f] = files(dir, 'research').filter(x => x.startsWith('how-dams')); fs.copyFileSync(path.join(at, f), path.join(dir, 'notes', f)); fs.mkdirSync(path.join(dir, 'notes', 'people'), { recursive: true }); fs.copyFileSync(path.join(at, f), path.join(dir, 'notes', 'people', f));
  const copied = again().notes; assert.equal(copied.length, 3); assert.equal(new Set(copied.map(n => n.id)).size, 3, 'a copied file is its own note');
});
test('a note changed outside is kept beside the one on screen', () => {
  const { books, id, dir, again } = setup(), n = books.newNote(id, 'people');
  books.saveNote(id, n.id, { kind: 'people', title: 'Teo', text: 'mine' });
  fs.writeFileSync(path.join(dir, 'notes', 'people', `teo-${n.id}.md`), '# Teo\n\ntheirs\n');
  const r = books.saveNote(id, n.id, { kind: 'people', title: 'Teo', text: 'mine, longer' });
  assert.equal(r.ok, true); assert.deepEqual([r.other.title, r.other.text, r.other.kind], ['Teo (changed outside)', 'theirs', 'people']);
  assert.deepEqual(again().notes.map(x => x.text), ['mine, longer', 'theirs']);
});
test('a note whose file vanished is written again, not lost', () => {
  const { books, id, dir, again } = setup(), n = books.newNote(id, 'people');
  fs.rmSync(path.join(dir, 'notes', 'people', `note-${n.id}.md`));
  assert.deepEqual(books.saveNote(id, n.id, { kind: 'people', title: 'Teo', text: 'still here' }), { ok: true }); assert.equal(again().notes[0].text, 'still here');
});
test('a deleted note goes to the trash folder with its picture, and comes back', () => {
  const { books, id, dir, file, again } = setup(), n = books.addFile(id, file('map.png'));
  books.saveNote(id, n.id, { kind: 'places', title: 'Map', text: 'x' }); books.trashNote(id, n.id);
  assert.deepEqual(files(dir, 'places'), []); assert.equal(fs.readdirSync(path.join(dir, 'trash')).length, 2); assert.deepEqual(again().notes, []);
  assert.deepEqual(books.untrashNote(id, n.id, 'places'), { id: n.id, kind: 'places', title: 'Map', text: 'x', file: 'picture' });
  assert.equal(again().notes.length, 1);
});
test('backups hold notes, and going back returns them, deleted pictures too', () => {
  const { books, id, dir, file, clock } = setup(), n = books.addFile(id, file('map.png')), p = books.newNote(id, 'people');
  books.saveNote(id, p.id, { kind: 'people', title: 'Gran', text: 'before' }); clock.t += 5000;
  assert.equal(books.backup(id).made, true); assert.equal(books.backup(id).made, false); const [{ name }] = books.backups(id); clock.t += 5000;
  books.trashNote(id, n.id); books.saveNote(id, p.id, { kind: 'places', title: 'Nana', text: 'after' }); const late = books.newNote(id, 'people');
  const { notes } = books.restore(id, name);
  assert.deepEqual(notes.map(x => [x.kind, x.title, x.text, x.file]), [['people', 'Gran', 'before', ''], ['research', 'map', '', 'picture']]);
  assert.ok(fs.readdirSync(path.join(dir, 'trash')).some(f => f.includes(late.id)), 'a newer note is in the trash, not gone');
  const kept = books.backups(id).map(b => path.join(dir, 'backups', b.name, 'notes', 'places', `nana-${p.id}.md`)).find(f => fs.existsSync(f));
  assert.match(read(kept), /after/, 'how it was before going back is a backup too');
});
test('going back to a backup from before there were notes leaves notes alone', () => {
  const { books, id, dir, clock } = setup(), [{ name }] = books.backups(id);
  fs.rmSync(path.join(dir, 'backups', name, 'notes'), { recursive: true, force: true }); clock.t += 5000;
  const n = books.newNote(id, 'people'); books.saveNote(id, n.id, { kind: 'people', title: 'Gran', text: 'kept' });
  assert.equal(books.restore(id, name).notes[0].text, 'kept');
});
test('the screens cannot reach outside the notes folder', () => {
  const { books, id } = setup(), n = books.newNote(id, 'people');
  for (const bad of ['../scenes', 'constructor', '', undefined]) { assert.throws(() => books.newNote(id, bad)); assert.throws(() => books.saveNote(id, n.id, { kind: bad, title: 'x', text: '' })); assert.throws(() => books.untrashNote(id, n.id, bad)); }
  for (const bad of ['../../a', 'zzzzzz', '__proto__', undefined]) { assert.throws(() => books.saveNote(id, bad, { kind: 'people', title: '', text: '' })); assert.throws(() => books.trashNote(id, bad)); assert.throws(() => books.picture(id, bad)); }
  assert.throws(() => books.saveNote(id, n.id, { kind: 'people', title: 'x' }), /text/i);
});
