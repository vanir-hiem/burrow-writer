'use strict';
// Books on disk. A book is a folder of ordinary files:
//   book.json                 order of chapters and scenes, goals, title
//   scenes/<title>-<id>.md    the writing, one file per scene; the id ties it to book.json
//   scenes/script-<id>.fountain   a script instead: all of it in one file, which the app treats as the book's only scene
//   scenes/paper-<id>.md      a school paper, in one file as well (essay.js); its sources and details are in book.json
//   notes/<heading>/          people, places and research: see notes.js
//   snapshots/<id>/, backups/, trash/
// Rules: write crash-safe (burrow-core), never overwrite a file that changed outside the app, never delete writing.
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { atomic } = require('burrow-core');
const { createNotes } = require('./notes');
const C = require('../engine/cite');

// Novels stay at format 1, so older versions keep opening them. A script is 2 and a school paper 3, which those politely refuse.
const FORMAT = 3, KINDS = { // what is kept as one file instead of scenes
  screen: { untitled: 'Untitled script', word: 'script', ext: '.fountain', format: 2, color: '#f4f1e6' }, stage: { untitled: 'Untitled play', word: 'script', ext: '.fountain', format: 2, color: '#f4f1e6' },
  paper: { untitled: 'Untitled paper', word: 'paper', ext: '.md', format: 3, color: '#1f6b52' },
};
const ID = /^[a-z0-9]{6}$/, SCENE_FILE = /-([a-z0-9]{6})\.(?:md|fountain)$/, STALE = 2 * 60e3;
const LETTERS = 'abcdefghijkmnpqrstuvwxyz23456789';
const newId = () => Array.from(crypto.randomBytes(6), b => LETTERS[b % LETTERS.length]).join('');
const slug = (s) => String(s || '').normalize('NFKD').replace(/[\u0300-\u036f’']/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 50).replace(/-+$/, '');
const safeName = (s, empty) => {
  const n = String(s || '').replace(/[<>:"/\\|?*\x00-\x1f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80).replace(/^[. ]+|[. ]+$/g, '');
  return !n ? empty : /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(n) ? `${n} book` : n;
};
const two = (n) => String(n).padStart(2, '0');
const stamp = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}`; };
const unstamp = (s) => { const m = /^(\d{4})-(\d\d)-(\d\d) (\d\d)(\d\d)(\d\d)/.exec(s); return m ? new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime() : 0; };
const ls = (dir) => { try { return fs.readdirSync(dir); } catch { return []; } };
const text = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return null; } };
const str = (v, max = 300) => (typeof v === 'string' ? v.slice(0, max) : '');
const whole = (v, empty) => (Number.isFinite(v) && v >= 1 ? Math.round(v) : empty);

// Virus scanners and cloud sync hold files open for a moment on Windows; wait and try again before giving up.
function patient(fn) {
  for (let k = 0; ; k++) {
    try { return fn(); } catch (e) {
      if (k >= 4 || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) throw e;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 40 * (k + 1));
    }
  }
}

// Whatever book.json holds (it can be edited by hand), give the app a shape it can trust.
function clean(raw) {
  const seen = new Set();
  const scene = (s) => {
    if (!s || !ID.test(s.id) || seen.has(s.id)) return null;
    seen.add(s.id);
    return { id: s.id, title: str(s.title), synopsis: str(s.synopsis, 5000), stage: [0, 1, 2, 3].includes(s.stage) ? s.stage : 0 };
  };
  const days = {}, kind = Object.hasOwn(KINDS, raw.kind) ? KINDS[raw.kind] : null;
  for (const [k, v] of Object.entries(raw.days || {})) if (/^\d{4}-\d\d-\d\d$/.test(k) && Number.isFinite(v)) days[k] = v;
  const book = {
    format: kind?.format || 1, ...(kind && { kind: raw.kind }), ...(kind?.word === 'script' && { source: str(raw.source), contact: str(raw.contact) }), ...(raw.kind === 'paper' && paperParts(raw)),
    title: str(raw.title) || kind?.untitled || 'Untitled novel', author: str(raw.author), color: /^#[0-9a-f]{6}$/i.test(raw.color) ? raw.color : kind?.color || '#22252d',
    goal: whole(raw.goal, 300), target: whole(raw.target, 50000), due: /^\d{4}-\d\d-\d\d$/.test(raw.due) ? raw.due : '', days,
    last: ID.test(raw.last) ? raw.last : '',
    chapters: (Array.isArray(raw.chapters) ? raw.chapters : []).filter(c => c && typeof c === 'object')
      .map(c => ({ id: ID.test(c.id) ? c.id : newId(), title: str(c.title) || 'Untitled chapter', scenes: (Array.isArray(c.scenes) ? c.scenes : []).map(scene).filter(Boolean) })),
  };
  if (kind) book.chapters = [{ id: book.chapters[0]?.id || newId(), title: kind.word === 'paper' ? 'Paper' : 'Script', scenes: book.chapters.flatMap(c => c.scenes).slice(0, 1) }];
  return book;
}
// A paper's details, its sources, and the record of how it was written: one line a day, sec being the time spent typing.
function paperParts(raw) {
  const p = raw.paper || {}, seen = new Set(), count = (v) => (Number.isFinite(v) && v > 0 ? Math.round(v) : 0), list = (v) => (Array.isArray(v) ? v : []).filter(x => x && typeof x === 'object');
  const sources = list(raw.sources).filter(s => /^\w{1,40}$/.test(s.id) && !seen.has(s.id) && seen.add(s.id)).map(s => C.source(s, s.id));
  const log = list(raw.log).filter(x => /^\d{4}-\d\d-\d\d$/.test(x.d)).map(x => ({ d: x.d, added: count(x.added), cut: count(x.cut), sec: count(x.sec), at: (Array.isArray(x.at) ? x.at : []).filter(t => typeof t === 'string' && t).map(t => t.slice(0, 200)).slice(0, 12) }));
  return { paper: { style: Object.hasOwn(C.STYLES, p.style) ? p.style : 'mla', teacher: str(p.teacher), course: str(p.course), school: str(p.school), want: count(p.want), asked: str(p.asked, 10000) }, sources, log };
}
const fileName = (book, s) => (book.kind ? `${KINDS[book.kind].word}-${s.id}${KINDS[book.kind].ext}` : `${slug(s.title) || 'scene'}-${s.id}.md`);

function createBooks({ root, now = Date.now, computer = os.hostname(), pid = process.pid }) {
  const me = crypto.randomBytes(8).toString('hex');
  const opened = new Map(); // book id -> { index, texts, notes }: what we last read from or wrote to disk

  function dirOf(id) {
    if (typeof id !== 'string' || !id || /[\\/:]/.test(id) || /^\.+$/.test(id)) throw new Error('No such book.');
    const dir = path.join(root(), id);
    if (!fs.existsSync(path.join(dir, 'scenes'))) throw new Error('That book is not in your books folder any more.');
    return dir;
  }
  const mem = (id) => { const m = opened.get(id); if (!m) throw new Error('Open the book first.'); return m; };
  const sceneFiles = (dir) => new Map(ls(path.join(dir, 'scenes')).map(f => [SCENE_FILE.exec(f)?.[1], f]).filter(([k]) => k).map(([k, f]) => [k, path.join(dir, 'scenes', f)]));
  function fileOf(id, sid) {
    const f = ID.test(sid) && sceneFiles(dirOf(id)).get(sid);
    if (!f) throw new Error('That scene is not in this book any more.');
    return f;
  }
  // Crash-safe write; burrow-core's ".bak" of the previous version moves out of the writer's way.
  function put(dir, file, data) {
    patient(() => atomic.atomicWrite(file, data));
    try { if (fs.existsSync(`${file}.bak`)) { const to = path.join(dir, 'backups', 'last'); fs.mkdirSync(to, { recursive: true }); fs.renameSync(`${file}.bak`, path.join(to, path.basename(file))); } } catch { /* the save itself worked */ }
  }
  const paper = createNotes({ put, newId, slug, patient });
  const pack = (book) => JSON.stringify(clean(book), null, 2) + '\n';

  // ---- the shelf ----
  function list() {
    return ls(root()).filter(d => fs.existsSync(path.join(root(), d, 'scenes'))).map(d => {
      const f = path.join(root(), d, 'book.json'), b = clean(atomic.readJson(f) || { title: d });
      let at = 0; try { at = fs.statSync(f).mtimeMs; } catch { /* rebuilt on open */ }
      return { id: d, title: b.title, author: b.author, color: b.color, ...(b.kind && { kind: b.kind }), at };
    }).sort((a, b) => b.at - a.at);
  }
  // chapters: [{ title, scenes: [{ title, text, synopsis, stage }] }]; without them, one empty chapter and scene.
  // notes: [{ kind, title, text, ext, data }], ext and data for a picture.
  // kind: 'screen' or 'stage' for a script or 'paper' for a school paper, whose whole text is one scene.
  function create({ title, author, color, target, kind, source, contact, log, chapters, notes = [] } = {}) {
    const base = safeName(title, Object.hasOwn(KINDS, kind) ? KINDS[kind].untitled : 'Untitled novel'); let id = base;
    for (let n = 2; fs.existsSync(path.join(root(), id)); n++) id = `${base} ${n}`;
    const dir = path.join(root(), id);
    const from = chapters?.length ? chapters : [{ title: 'Chapter 1', scenes: [{ title: '', text: '' }] }];
    const texts = [];
    const book = clean({ title: str(title).trim(), author, color, target, kind, source, contact, log, chapters: from.map(c => ({ id: newId(), title: c.title, scenes: c.scenes.map(s => { const sid = newId(); texts.push([sid, s]); return { id: sid, title: s.title, synopsis: s.synopsis, stage: s.stage ?? (s.text ? 1 : 0) }; }) })) });
    fs.mkdirSync(path.join(dir, 'scenes'), { recursive: true });
    for (const [sid, s] of texts) put(dir, path.join(dir, 'scenes', fileName(book, { ...s, id: sid })), s.text || '');
    for (const n of notes) paper.add(dir, n.kind, n);
    put(dir, path.join(dir, 'book.json'), pack(book));
    return id;
  }

  // ---- one window at a time ----
  const lockFile = (dir) => path.join(dir, '.open-in-writer.json');
  const alive = (p) => { try { process.kill(p, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
  function lockedBy(dir) {
    const l = atomic.readJson(lockFile(dir));
    if (!l || l.by === me || !(now() - l.at < STALE)) return null;
    return l.computer === computer && l.pid !== pid && !alive(l.pid) ? null : l;
  }
  const lock = (dir) => { try { fs.writeFileSync(lockFile(dir), JSON.stringify({ by: me, computer, pid, at: now() })); } catch { /* a read-only folder fails on the first save instead */ } };
  function beat() { for (const id of opened.keys()) { try { const d = dirOf(id); if (!lockedBy(d)) lock(d); } catch { /* folder gone */ } } }
  function close(id) {
    if (!opened.has(id)) return;
    try { backup(id); } catch { /* closing must not fail */ }
    try { const f = lockFile(dirOf(id)); if (atomic.readJson(f)?.by === me) fs.unlinkSync(f); } catch { /* goes stale by itself */ }
    opened.delete(id);
  }

  // ---- opening ----
  function open(id, { force = false } = {}) {
    const dir = dirOf(id), other = lockedBy(dir);
    if (other && !force) return { locked: true, computer: str(other.computer) };
    const file = path.join(dir, 'book.json'), notices = [];
    let raw = atomic.readJson(file);
    if (raw?.format > FORMAT) throw new Error('This book was made with a newer version of Burrow Writer. Update the app to open it.');
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      atomic.keepBroken(file);
      raw = backups(id).map(b => atomic.readJson(path.join(dir, 'backups', b.name, 'book.json'))).find(Boolean);
      notices.push(raw ? 'The chapter list was damaged, so it was brought back from a backup.' : 'The chapter list was damaged. Every scene is here, but the order may need fixing.');
      const had = ls(path.join(dir, 'scenes')), kind = had.filter(f => /\.md$/i.test(f)).length === 1 && had.some(f => /^paper-[a-z0-9]{6}\.md$/.test(f)) ? 'paper' : had.some(f => /\.fountain$/i.test(f)) && !had.some(f => /\.md$/i.test(f)) ? 'screen' : undefined; // nothing left says whether it was a play; About this script can change it
      raw = raw || { title: id, kind };
    }
    const book = clean(raw), texts = {}, word = book.kind ? KINDS[book.kind].word : 'scene', ext = book.kind ? KINDS[book.kind].ext : '.md', own = ext === '.md' ? /\.md$/i : /\.fountain$/i;
    // Give any file someone dropped in an id, then add everything the list doesn't know about.
    for (const f of ls(path.join(dir, 'scenes'))) {
      if (own.test(f) && !SCENE_FILE.test(f)) patient(() => fs.renameSync(path.join(dir, 'scenes', f), path.join(dir, 'scenes', `${f.slice(0, -ext.length)}-${newId()}${ext}`)));
    }
    const files = sceneFiles(dir);
    if (book.kind && !files.has(book.chapters[0].scenes[0]?.id)) { // its file was renamed or replaced: take the newest one there is
      const at = (f) => fs.statSync(f).mtimeMs, [sid] = [...files].filter(([, f]) => own.test(f)).sort((a, b) => at(b[1]) - at(a[1]))[0] || [];
      if (sid) book.chapters[0].scenes = [{ id: sid, title: '', synopsis: '', stage: 1 }];
    }
    const known = new Set(book.chapters.flatMap(c => c.scenes.map(s => s.id)));
    const found = [...files].filter(([sid]) => !known.has(sid));
    if (found.length && book.kind) notices.push(`This ${word}’s folder has another ${word} in it. Yours is open here, and the other one is still in the “scenes” folder.`);
    else if (found.length) {
      const title = (f) => { const t = path.basename(f).replace(SCENE_FILE, '').replace(/-+/g, ' ').trim(); return t === 'scene' ? '' : t.charAt(0).toUpperCase() + t.slice(1); };
      book.chapters.push({ id: newId(), title: 'Found scenes', scenes: found.map(([sid, f]) => ({ id: sid, title: title(f), synopsis: '', stage: 1 })) });
      notices.push(`${found.length === 1 ? 'A scene' : `${found.length} scenes`} that wasn’t in the chapter list was added at the end, under “Found scenes”.`.replace(/scenes that wasn’t/, 'scenes that weren’t'));
    }
    if (!book.chapters.length) book.chapters.push({ id: newId(), title: 'Chapter 1', scenes: [] });
    for (const c of book.chapters) for (const s of c.scenes) {
      if (!files.has(s.id)) {
        const old = backups(id).map(b => ls(path.join(dir, 'backups', b.name, 'scenes')).filter(f => SCENE_FILE.exec(f)?.[1] === s.id).map(f => text(path.join(dir, 'backups', b.name, 'scenes', f)))[0]).find(t => t != null);
        const f = path.join(dir, 'scenes', fileName(book, s)), what = book.kind ? `The ${word}’s file` : `The file for “${s.title || 'Untitled scene'}”`;
        put(dir, f, old || ''); files.set(s.id, f);
        notices.push(old ? `${what} was missing, so it was brought back from a backup.` : `${what} is missing and no backup has it. The ${word} is empty.`);
      }
      texts[s.id] = patient(() => fs.readFileSync(files.get(s.id), 'utf8'));
    }
    if (!book.chapters.some(c => c.scenes.length)) { const s = { id: newId(), title: '', synopsis: '', stage: 0 }; put(dir, path.join(dir, 'scenes', fileName(book, s)), ''); book.chapters[0].scenes.push(s); texts[s.id] = ''; }
    const { notes, raws } = paper.open(dir);
    lock(dir);
    const index = pack(book);
    if (text(file) !== index) put(dir, file, index);
    opened.set(id, { index, texts: { ...texts }, notes: raws });
    backup(id);
    return { id, book, texts, notes, notices };
  }

  // ---- saving ----
  function saveScene(id, sid, md, { keepMine = false } = {}) {
    const dir = dirOf(id), file = fileOf(id, sid), m = mem(id), disk = patient(() => fs.readFileSync(file, 'utf8'));
    if (disk === md) { m.texts[sid] = md; return { ok: true }; }
    if (disk !== m.texts[sid]) {
      if (!keepMine) { snapshot(id, sid, md, 'Written in Burrow Writer'); return { ok: false, conflict: true, theirs: disk }; }
      snapshot(id, sid, disk, 'Changed outside Burrow Writer');
    }
    put(dir, file, md); m.texts[sid] = md;
    return { ok: true };
  }
  const takeTheirs = (id, sid) => { const t = fs.readFileSync(fileOf(id, sid), 'utf8'); mem(id).texts[sid] = t; return t; };
  function saveBook(id, book, { keepMine = false } = {}) {
    const dir = dirOf(id), file = path.join(dir, 'book.json'), m = mem(id), next = pack(book), disk = text(file);
    if (disk !== null && disk !== m.index && disk !== next) {
      if (!keepMine) return { ok: false, conflict: true };
      const to = path.join(dir, 'backups'); fs.mkdirSync(to, { recursive: true });
      fs.writeFileSync(path.join(to, `book.json changed outside ${stamp(now())}.json`), disk);
    }
    if (disk !== next) put(dir, file, next);
    m.index = next;
    const files = sceneFiles(dir), clear = clean(book); // file names follow the titles, so the folder reads well without the app
    for (const s of clear.chapters.flatMap(c => c.scenes)) {
      const from = files.get(s.id), to = path.join(dir, 'scenes', fileName(clear, s));
      if (from && from !== to) { try { fs.renameSync(from, to); } catch { /* only a name; tried again on the next save */ } }
    }
    return { ok: true };
  }
  function newScene(id) {
    const dir = dirOf(id), s = { id: newId(), title: '', synopsis: '', stage: 0 };
    put(dir, path.join(dir, 'scenes', `scene-${s.id}.md`), ''); mem(id).texts[s.id] = '';
    return s;
  }
  function trash(id, sid) {
    const f = fileOf(id, sid), to = path.join(dirOf(id), 'trash'); fs.mkdirSync(to, { recursive: true });
    patient(() => fs.renameSync(f, path.join(to, path.basename(f)))); delete mem(id).texts[sid];
    return { ok: true };
  }
  function untrash(id, sid) {
    const dir = dirOf(id), f = ID.test(sid) && ls(path.join(dir, 'trash')).find(n => SCENE_FILE.exec(n)?.[1] === sid);
    if (!f) throw new Error('That scene is not in the trash folder any more.');
    patient(() => fs.renameSync(path.join(dir, 'trash', f), path.join(dir, 'scenes', f)));
    return takeTheirs(id, sid);
  }

  // ---- notes: people, places and research ----
  const keepNote = (id, { note, raw }) => { mem(id).notes[note.id] = raw; return note; };
  const newNote = (id, kind) => keepNote(id, paper.add(dirOf(id), kind, {}));
  const addFile = (id, from) => keepNote(id, paper.addFile(dirOf(id), from));
  const noted = (id, nid) => { const { notes } = mem(id); if (typeof nid !== 'string' || !Object.hasOwn(notes, nid)) throw new Error('That note is not in this book any more.'); return notes; };
  // { ok, other }: other is the version found on disk, now a note of its own, if something outside had changed it.
  function saveNote(id, nid, { kind, title, text: t } = {}) {
    const dir = dirOf(id), notes = noted(id, nid); if (typeof t !== 'string') throw new Error('No text to save.');
    const r = paper.save(dir, nid, notes[nid], { kind, title: str(title).replace(/\s+/g, ' ').trim(), text: t }); notes[nid] = r.raw;
    return r.other ? { ok: true, other: keepNote(id, r.other) } : { ok: true };
  }
  function trashNote(id, nid) { const notes = noted(id, nid); paper.trash(dirOf(id), nid); delete notes[nid]; return { ok: true }; }
  const untrashNote = (id, nid, kind) => keepNote(id, paper.untrash(dirOf(id), nid, kind));
  const picture = (id, nid) => { noted(id, nid); return paper.picture(dirOf(id), nid); };
  const pdfOf = (id, nid) => { noted(id, nid); return paper.pdf(dirOf(id), nid); };

  // ---- snapshots: one scene, kept by hand ----
  function snapshot(id, sid, md, name) {
    const ext = path.extname(fileOf(id, sid)), dir = path.join(dirOf(id), 'snapshots', sid), base = `${stamp(now())} ${safeName(name, 'Snapshot').slice(0, 60)}`; fs.mkdirSync(dir, { recursive: true });
    let f = base + ext; for (let n = 2; fs.existsSync(path.join(dir, f)); n++) f = `${base} (${n})${ext}`;
    patient(() => fs.writeFileSync(path.join(dir, f), md, { flag: 'wx', flush: true }));
    return { ok: true };
  }
  function snapshots(id, sid) {
    if (!ID.test(sid)) throw new Error('No such scene.');
    const dir = path.join(dirOf(id), 'snapshots', sid);
    return ls(dir).filter(f => /\.(md|fountain)$/.test(f)).sort().reverse().map(f => ({ name: path.parse(f).name.replace(/^\d{4}-\d\d-\d\d \d{6} /, ''), at: unstamp(f), text: text(path.join(dir, f)) || '' }));
  }

  // ---- backups: the whole book, made by itself ----
  const isBackup = (n) => /^\d{4}-\d\d-\d\d \d{6}$/.test(n);
  const backups = (id) => ls(path.join(dirOf(id), 'backups')).filter(isBackup).sort().reverse().map(name => ({ name, at: unstamp(name) }));
  function contents(dir) { return JSON.stringify([text(path.join(dir, 'book.json')), ls(path.join(dir, 'scenes')).filter(f => SCENE_FILE.test(f)).sort().map(f => [f, text(path.join(dir, 'scenes', f))]), paper.texts(dir)]); }
  function backup(id) {
    const dir = dirOf(id), all = path.join(dir, 'backups'), newest = backups(id)[0];
    if (newest && contents(path.join(all, newest.name)) === contents(dir)) return { made: false };
    let t = now(); while (fs.existsSync(path.join(all, stamp(t)))) t += 1000;
    const part = path.join(all, '.making'); fs.rmSync(part, { recursive: true, force: true }); fs.mkdirSync(path.join(part, 'scenes'), { recursive: true });
    fs.copyFileSync(path.join(dir, 'book.json'), path.join(part, 'book.json'));
    for (const f of ls(path.join(dir, 'scenes')).filter(n => SCENE_FILE.test(n))) fs.copyFileSync(path.join(dir, 'scenes', f), path.join(part, 'scenes', f));
    paper.copyTo(dir, part);
    patient(() => fs.renameSync(part, path.join(all, stamp(t))));
    // Keep the 10 newest, and the last one of each of the 14 newest days.
    const keep = new Set(), days = new Set();
    backups(id).forEach((b, k) => { const day = b.name.slice(0, 10); if (k < 10) keep.add(b.name); if (!days.has(day) && days.size < 14) { days.add(day); keep.add(b.name); } });
    for (const b of backups(id)) if (!keep.has(b.name)) { try { fs.rmSync(path.join(all, b.name), { recursive: true, force: true }); } catch { /* next time */ } }
    return { made: true };
  }
  function restore(id, name) {
    const dir = dirOf(id), from = path.join(dir, 'backups', String(name));
    if (!isBackup(name) || !fs.existsSync(path.join(from, 'book.json'))) throw new Error('That backup is not there any more.');
    // Read it all before the copy below thins old backups, this one maybe among them.
    const index = fs.readFileSync(path.join(from, 'book.json'), 'utf8'), scenes = ls(path.join(from, 'scenes')).map(f => [f, fs.readFileSync(path.join(from, 'scenes', f), 'utf8')]);
    const notes = fs.existsSync(path.join(from, 'notes')) && paper.texts(from); // backups from before 0.3 have none, so they leave notes alone
    backup(id);
    const keep = new Set(scenes.map(([f]) => SCENE_FILE.exec(f)?.[1]));
    for (const [sid, f] of sceneFiles(dir)) if (!keep.has(sid)) trash(id, sid); else if (!scenes.some(([n]) => n === path.basename(f))) patient(() => fs.renameSync(f, path.join(dir, 'scenes', scenes.find(([n]) => SCENE_FILE.exec(n)?.[1] === sid)[0])));
    for (const [f, t] of scenes) put(dir, path.join(dir, 'scenes', f), t);
    if (notes) paper.restore(dir, notes);
    put(dir, path.join(dir, 'book.json'), index);
    return open(id, { force: true });
  }

  // The open book as last saved.
  const read = (id) => { const m = mem(id); return { book: JSON.parse(m.index), texts: { ...m.texts } }; };
  return { list, create, open, close, beat, saveScene, takeTheirs, saveBook, newScene, trash, untrash, newNote, addFile, saveNote, trashNote, untrashNote, picture, pdfOf, snapshot, snapshots, backups, backup, restore, read, dirOf, openIds: () => [...opened.keys()] };
}

module.exports = { createBooks, safeName };
