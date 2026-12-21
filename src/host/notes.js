'use strict';
// A book's notes on disk, with no list of their own: the folder says it all, so files can be added by hand.
//   notes/people, notes/places, notes/research      <title>-<id>.md, "# Title" on the first line
// A picture or PDF sits beside its note and shares the note's id. books.js decides when these may be called.
const fs = require('fs');
const path = require('path');

const KINDS = ['people', 'places', 'research'], FILE = /-([a-z0-9]{6})\.([a-z0-9]+)$/i, BIGGEST = 100 * 1024 * 1024;
const PICTURES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', svg: 'image/svg+xml' };
const extOf = (f) => path.extname(f).slice(1).toLowerCase(), baseOf = (f) => path.basename(f, path.extname(f));
const typeOf = (f) => (!f ? '' : extOf(f) === 'pdf' ? 'pdf' : Object.hasOwn(PICTURES, extOf(f)) ? 'picture' : '');
const known = (kind) => { if (!KINDS.includes(kind)) throw new Error('No such heading for notes.'); return kind; };

const pack = (title, text) => (title || text.startsWith('#') ? `# ${title}\n${text && `\n${text}\n`}` : text && `${text}\n`);
function unpack(raw, file) {
  const s = raw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/\n$/, ''), m = /^#(?: ([^\n]*))?(?:\n\n?([^]*))?$/.exec(s);
  if (m) return { title: (m[1] || '').trim(), text: m[2] || '' };
  const t = path.basename(file).replace(FILE, '').replace(/-+/g, ' ').trim();
  return { title: t === 'note' ? '' : t.charAt(0).toUpperCase() + t.slice(1), text: s };
}

function createNotes({ put, newId, slug, patient }) {
  const folder = (dir, kind) => path.join(dir, 'notes', known(kind));
  const ls = (d) => { try { return fs.readdirSync(d, { withFileTypes: true }).filter(e => e.isFile()).map(e => path.join(d, e.name)); } catch { return []; } };
  const name = (title, id, ext) => `${slug(title) || 'note'}-${id}.${ext}`;
  const read = (f) => patient(() => fs.readFileSync(f, 'utf8'));
  const move = (from, to) => { if (from !== to) { fs.mkdirSync(path.dirname(to), { recursive: true }); patient(() => fs.renameSync(from, to)); } };

  // id -> { kind, md, file }
  function files(dir) {
    const out = new Map();
    for (const kind of KINDS) for (const f of ls(folder(dir, kind))) {
      const id = FILE.exec(f)?.[1], md = extOf(f) === 'md'; if (!id || (!md && !typeOf(f))) continue;
      const n = out.get(id) || out.set(id, { kind, md: '', file: '' }).get(id);
      if (md) { n.md = f; n.kind = kind; } else n.file = f;
    }
    return out;
  }
  const show = (id, n, raw) => ({ id, kind: n.kind, ...unpack(raw, n.md), file: typeOf(n.file) });

  function add(dir, kind, { title = '', text = '', ext, from, data }) {
    const id = newId(), at = folder(dir, kind), file = ext ? path.join(at, name(title, id, ext)) : '', md = path.join(at, name(title, id, 'md')), raw = pack(title, text);
    fs.mkdirSync(at, { recursive: true });
    if (from) patient(() => fs.copyFileSync(from, file, fs.constants.COPYFILE_EXCL)); else if (file) fs.writeFileSync(file, data);
    put(dir, md, raw);
    return { note: { id, kind, title, text, file: typeOf(file) }, raw };
  }
  function addFile(dir, from) {
    if (!typeOf(from)) throw new Error('Research can keep pictures and PDFs. For anything else, write a note about it.');
    if (fs.statSync(from).size > BIGGEST) throw new Error('That file is over 100 MB. Keep it where it is, and write a note about it.');
    return add(dir, 'research', { title: baseOf(from).slice(0, 300), ext: extOf(from), from });
  }

  // Everything in the folders, after giving files put there by hand (or copied) an id, and pictures a note.
  function open(dir) {
    const seen = new Set();
    for (const kind of KINDS) for (const f of ls(folder(dir, kind))) {
      const md = extOf(f) === 'md', id = FILE.exec(f)?.[1]; if (!md && !typeOf(f)) continue;
      if (id && !seen.has(`${id} ${md}`)) { seen.add(`${id} ${md}`); continue; }
      const title = id ? '' : baseOf(f), fresh = newId(), to = path.join(path.dirname(f), name(title || path.basename(f).replace(FILE, ''), fresh, extOf(f)));
      move(f, to); if (title && md) { const raw = read(to), n = unpack(raw, to); if (n.title !== title) put(dir, to, pack(title, unpack(`#\n\n${raw.replace(/^\uFEFF/, '')}`, to).text)); }
      if (title && !md) put(dir, path.join(path.dirname(f), name(title, fresh, 'md')), pack(title, ''));
    }
    const raws = {}, notes = [];
    for (const [id, n] of files(dir)) {
      if (!n.md) { n.md = `${n.file.slice(0, -extOf(n.file).length)}md`; put(dir, n.md, pack(unpack('', n.file).title, '')); }
      raws[id] = read(n.md); notes.push(show(id, n, raws[id]));
    }
    const by = (a, b) => KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind) || a.title.localeCompare(b.title, undefined, { numeric: true }) || (a.id < b.id ? -1 : 1);
    return { notes: notes.sort(by), raws };
  }

  // was: what we last read or wrote. If the file changed outside since, that version is kept as a note of its own.
  function save(dir, id, was, { kind, title, text }) {
    const n = files(dir).get(id) || { md: '', file: '' }, at = folder(dir, kind), next = pack(title, text), disk = n.md ? read(n.md) : null, to = path.join(at, name(title, id, 'md'));
    let other;
    if (disk !== null && disk !== was && disk !== next) { const o = unpack(disk, n.md); other = add(dir, n.kind, { title: `${o.title || 'Untitled note'} (changed outside)`, text: o.text }); }
    if (disk !== next) { fs.mkdirSync(at, { recursive: true }); put(dir, n.md || to, next); }
    if (n.md) { try { move(n.md, to); } catch (e) { if (n.kind !== kind) throw e; /* only a name; tried again on the next save */ } }
    if (n.file) { try { move(n.file, path.join(at, name(title, id, extOf(n.file)))); } catch { /* open in another program; its id still ties it to the note */ } }
    return { raw: next, other };
  }

  const found = (dir, id) => { const n = files(dir).get(id); if (!n) throw new Error('That note is not in this book any more.'); return n; };
  function trash(dir, id) { const n = found(dir, id); for (const f of [n.md, n.file]) if (f) move(f, path.join(dir, 'trash', path.basename(f))); }
  function untrash(dir, id, kind) {
    const to = folder(dir, kind), back = ls(path.join(dir, 'trash')).filter(f => FILE.exec(f)?.[1] === id);
    if (!back.some(f => extOf(f) === 'md')) throw new Error('That note is not in the trash folder any more.');
    for (const f of back) move(f, path.join(to, path.basename(f)));
    const n = found(dir, id), raw = read(n.md); return { note: show(id, n, raw), raw };
  }
  function fileOf(dir, id, type) {
    const f = found(dir, id).file; if (typeOf(f) !== type) throw new Error(`That note has no ${type === 'pdf' ? 'PDF' : 'picture'} any more.`);
    return f;
  }
  const picture = (dir, id) => { const f = fileOf(dir, id, 'picture'); return `data:${PICTURES[extOf(f)]};base64,${patient(() => fs.readFileSync(f)).toString('base64')}`; };

  // For backups: the writing only. Pictures and PDFs never change in the app, so copying them each time would only fill the disk.
  const texts = (dir) => KINDS.flatMap(kind => ls(folder(dir, kind)).filter(f => extOf(f) === 'md' && FILE.test(f)).sort().map(f => ({ kind, name: path.basename(f), id: FILE.exec(f)[1], raw: read(f) })));
  function copyTo(dir, to) { for (const kind of KINDS) fs.mkdirSync(folder(to, kind), { recursive: true }); for (const n of texts(dir)) fs.writeFileSync(path.join(folder(to, n.kind), n.name), n.raw); }
  function restore(dir, list) {
    const ids = new Set(list.map(n => n.id)), binned = ls(path.join(dir, 'trash'));
    for (const id of files(dir).keys()) if (!ids.has(id)) trash(dir, id);
    const now = files(dir);
    for (const n of list) {
      const at = folder(dir, n.kind), to = path.join(at, n.name), have = now.get(n.id); fs.mkdirSync(at, { recursive: true });
      if (have?.md) move(have.md, to);
      put(dir, to, n.raw);
      const pic = have?.file ? null : binned.find(f => FILE.exec(f)?.[1] === n.id && typeOf(f)); if (pic) move(pic, path.join(at, path.basename(pic)));
    }
  }
  return { open, add, addFile, save, trash, untrash, picture, pdf: (dir, id) => fileOf(dir, id, 'pdf'), texts, copyTo, restore };
}

module.exports = { createNotes };
