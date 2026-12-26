'use strict';
// Everything the writing screens may ask for, as invoke(name, arg). No Electron in here: the app passes in its file
// windows, PDF printer and so on, so another shell (Burrow Owner) can host the same screens.
const fs = require('fs');
const path = require('path');
const { createBooks, safeName } = require('./books');
const docx = require('./docx');
const epub = require('./epub');
const fdx = require('./fdx');
const markdown = require('../engine/markdown');
const manuscript = require('../engine/manuscript');
const SC = require('../engine/script');
const ES = require('../engine/essay');
const C = require('../engine/cite');
const { newer } = require('burrow-core');

const FONTS = ['Literata', 'Georgia', 'Times New Roman', 'Atkinson Hyperlegible', 'Courier New'];
// Notebook and the pull are for settings from before there were looks; FRESH is what a new install starts with (shell.js).
const FRESH = { skin: 'burrow', magnetic: false };
const DEFAULTS = { skin: 'notebook', magnetic: true, calm: false, colour: '', glassBack: 'aurora', glassClear: false, theme: 'system', font: FONTS[0], size: 19, spelling: true, updates: true, folder: '', words: [], window: null, tipsDone: false, author: '' };
const FORMATS = { word: ['docx', 'Word document'], pdf: ['pdf', 'PDF'], md: ['md', 'Markdown'], epub: ['epub', 'Ebook'] };
const SCRIPTS = { pdf: FORMATS.pdf, word: FORMATS.word, fdx: ['fdx', 'Final Draft'], fountain: ['fountain', 'Fountain'] }, PAPERS = { word: FORMATS.word, pdf: FORMATS.pdf, md: FORMATS.md };

// Burrow Writer and an app that hosts its screens share one settings file, so read it again before each change.
const shared = (config) => ({ ...config, save: (p) => { config.init(); return config.save(p); } });

// embedded: the screens are inside another app, which sets the colours and brings new versions. resume(): a book to reopen.
// updater: { check, install } for the app that brings its own new versions; an embedded one has none.
function createHost({ config, store, errlog, version, documents, pick, pdf, show, openFile, updater, paper, embedded = false, resume = () => null }) {
  const root = () => config.get().folder || path.join(documents, 'Burrow Writer');
  const books = createBooks({ root });
  const settings = () => { const { window, ...s } = config.get(); return { ...s, folder: root(), fonts: FONTS, embedded, paper: paper || 'letter' }; };
  const shelf = () => ({ books: books.list(), settings: settings(), version, latest: newer(store.get('latest'), version) ? store.get('latest') : null });
  const closeAll = () => books.openIds().forEach(id => books.close(id));

  async function checkUpdate() {
    const v = await updater.check();
    if (v.state === 'error') throw new Error(v.msg);
    store.set('checkedAt', Date.now()); store.set('latest', v.latest);
    return { latest: v.latest };
  }
  async function dailyCheck() {
    if (!updater || !config.get().updates || Date.now() - store.get('checkedAt', 0) < 864e5) return null;
    try { return await checkUpdate(); } catch { return null; } // being offline is normal, so it isn't noted as a problem
  }

  function outside(dir, file) {
    if (!path.relative(dir, path.resolve(file)).startsWith('..') && path.parse(dir).root === path.parse(path.resolve(file)).root) throw new Error('That is the folder Burrow Writer keeps this book in. Pick somewhere else for the export.');
  }
  function handOver(file, data) {
    try { fs.writeFileSync(file, data); } catch (e) {
      throw new Error(['EBUSY', 'EPERM', 'EACCES'].includes(e.code) ? 'Couldn’t save there. If the file is open in another program, close it and try again.' : `Couldn’t save the file (${e.code || e.message}).`);
    }
    store.set('lastExport', file);
    return { file: path.basename(file) };
  }
  // A paper someone started elsewhere. Its citations stay plain text, and its footnotes become a note, since Burrow Writer's own come from sources.
  function importPaper({ title, author, blocks, foot = [], left }, name) {
    let list = blocks.filter(b => b.type === 'break' || markdown.text(b).trim());
    if (!title && list[0]?.type === 'h' && !list.some((b, k) => k && b.type === 'h' && b.level <= list[0].level)) { title = markdown.text(list[0]).trim(); list = list.slice(1); }
    const top = Math.min(...list.filter(b => b.type === 'h').map(b => b.level)), text = ES.serialize(list.map(b => (b.type === 'break' ? { type: 'p', runs: [{ t: '* * *' }] } : { type: b.type === 'h' ? 'h' : b.quote || b.type === 'quote' ? 'quote' : 'p', level: b.level <= top ? 1 : 2, runs: b.quote && b.runs.every(r => r.i) ? b.runs.map(r => ({ ...r, i: false })) : b.runs })));
    const d = new Date(), today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const id = books.create({ title: title || name, author, kind: 'paper', chapters: [{ scenes: [{ text }] }], log: [{ d: today, added: ES.count(text), at: [`Brought in from ${name}`] }],
      notes: foot.length ? [{ kind: 'research', title: 'Footnotes from the original', text: foot.map((t, k) => `${k + 1}. ${t}`).join('\n\n') }] : [] });
    return { id, paper: true, foot: foot.length, left: left.filter(t => !foot.length || !/footnote/.test(t)) };
  }

  const ops = {
    shelf: () => ({ ...shelf(), resume: resume() }),
    ...(updater && {
      checkUpdate,
      // Downloads it, saves the book, then starts the installer. Checks first: the list of files isn't kept between starts.
      async installUpdate() {
        await checkUpdate();
        const r = await updater.install(); if (!r.ok) { errlog?.record('Update', r.msg); throw new Error(r.msg); }
        return { ok: true };
      },
    }),
    create: ({ title, author, color, kind }) => { if (author) config.save({ author: String(author).slice(0, 300) }); return { id: books.create({ title, author, color, kind }) }; },
    sample: () => ({ id: books.create(require('./sample')) }),
    open: ({ id, force }) => books.open(id, { force: force === true }),
    close: ({ id }) => { books.close(id); return shelf(); },
    saveScene: ({ id, sid, md, keepMine }) => { if (typeof md !== 'string') throw new Error('No text to save.'); return books.saveScene(id, sid, md, { keepMine: keepMine === true }); },
    takeTheirs: ({ id, sid }) => ({ text: books.takeTheirs(id, sid) }),
    saveBook: ({ id, book, keepMine }) => books.saveBook(id, book, { keepMine: keepMine === true }),
    newScene: ({ id }) => books.newScene(id),
    trash: ({ id, sid }) => books.trash(id, sid),
    untrash: ({ id, sid }) => ({ text: books.untrash(id, sid) }),
    newNote: ({ id, kind }) => ({ note: books.newNote(id, kind) }),
    saveNote: ({ id, nid, note }) => books.saveNote(id, nid, note),
    trashNote: ({ id, nid }) => books.trashNote(id, nid),
    untrashNote: ({ id, nid, kind }) => ({ note: books.untrashNote(id, nid, kind) }),
    async addFile({ id }) { const f = await pick.note(); return f ? { note: books.addFile(id, f) } : { cancelled: true }; },
    picture: ({ id, nid }) => ({ src: books.picture(id, nid) }),
    async openPdf({ id, nid }) {
      if (await openFile(books.pdfOf(id, nid))) throw new Error('Couldn’t open it. Check that this computer has a PDF program, or a web browser set to open PDFs.');
      return { ok: true };
    },
    snapshot: ({ id, sid, md, name }) => books.snapshot(id, sid, String(md), name),
    snapshots: ({ id, sid }) => books.snapshots(id, sid),
    backups: ({ id }) => ({ list: books.backups(id), folder: books.dirOf(id) }),
    backup: ({ id }) => books.backup(id),
    restore: ({ id, name }) => books.restore(id, name),
    openFolder: ({ id }) => { show(books.dirOf(id)); return { ok: true }; },

    // The sources in a library site's file, for the page to add to the paper.
    async openSources() {
      const file = await pick.sources(); if (!file) return { cancelled: true };
      const sources = C.fromRis(fs.readFileSync(file, 'utf8'));
      if (!sources.length) throw new Error('No sources found in that file. On the library site, look for Cite or Export and choose RIS.');
      return { sources };
    },
    async import({ kind: as }) {
      const file = await pick.open();
      if (!file) return { cancelled: true };
      const buf = fs.readFileSync(file);
      if (/\.(fountain|fdx)$/i.test(file)) {
        const f = /\.fdx$/i.test(file) ? fdx.read(buf.toString('utf8')) : (({ body, ...t }) => ({ ...t, ...SC.read(body) }))(SC.readTitle(buf.toString('utf8')));
        const heads = f.lines.filter(l => l.k === 'scene'), kind = heads.length && !heads.some(l => SC.HEAD.test(SC.text(l))) ? 'stage' : 'screen'; // About this script can change it
        const id = books.create({ title: f.title || path.basename(file).replace(/\.\w+$/, ''), author: f.author, source: f.source, contact: f.contact, kind, chapters: [{ scenes: [{ text: SC.write(f.lines) }] }] });
        return { id, left: f.left, script: kind };
      }
      const word = /\.docx?$/i.test(file) || buf.subarray(0, 2).toString() === 'PK';
      const got = word ? docx.read(buf, { marks: as === 'paper' }) : { blocks: (as === 'paper' ? ES : markdown).parse(buf.toString('utf8'), 6), left: [] };
      if (as === 'paper') return importPaper(got, path.basename(file).replace(/\.\w+$/, ''));
      const d = manuscript.split(got.blocks, got);
      const id = books.create({ title: d.title || path.basename(file).replace(/\.\w+$/, ''), author: d.author,
        chapters: d.chapters.map(c => ({ title: c.title, scenes: c.scenes.map(s => ({ title: '', text: markdown.serialize(s) })) })) });
      return { id, left: got.left, chapters: d.chapters.length };
    },
    async export({ id, format, look, skip, title, nums }) {
      const dir = books.dirOf(id), { book, texts } = books.read(id), types = book.kind === 'paper' ? PAPERS : book.kind ? SCRIPTS : FORMATS;
      if (!Object.hasOwn(types, format)) throw new Error('Pick a file type first.');
      const d = manuscript.fromBook(book, texts, Array.isArray(skip) && !book.kind ? skip : []);
      if (!d.chapters.length) throw new Error('Tick at least one chapter to export.');
      const [ext, label] = types[format], lk = look === 'book' ? 'book' : 'ms';
      const file = await pick.save({ name: `${safeName(book.title, 'Untitled novel')}.${ext}`, ext, label });
      if (!file) return { cancelled: true };
      outside(dir, file);
      const script = async () => {
        const { lines } = SC.read(Object.values(texts)[0]), o = { title: title !== false, nums: nums === true, paper };
        return format === 'pdf' ? pdf({ title: book.title, sheets: SC.sheets(book, lines, o) }, 'script') : format === 'word' ? docx.writeScript(book, lines, o) : format === 'fdx' ? fdx.write(book, lines, o) : SC.toFountain(book, lines, o);
      };
      const essay = async () => { const L = ES.layout(book, Object.values(texts)[0]); return format === 'pdf' ? pdf(L, 'paper') : format === 'word' ? docx.writePaper(L, { paper }) : ES.toMarkdown(L); };
      const data = book.kind === 'paper' ? await essay() : book.kind ? await script() : format === 'word' ? docx.write(d, lk, { paper }) : format === 'pdf' ? await pdf(d, lk) : format === 'epub' ? epub.write(d) : manuscript.toMarkdown(d);
      return handOver(file, data);
    },
    // How a paper was written, day by day, with its snapshots: a PDF to hand over if someone asks.
    async exportRecord({ id }) {
      const dir = books.dirOf(id), { book, texts } = books.read(id); if (book.kind !== 'paper') throw new Error('Only school papers have this record.');
      const [sid] = Object.keys(texts), file = await pick.save({ name: `${safeName(book.title, 'Untitled paper')}, how it was written.pdf`, ext: 'pdf', label: 'PDF' });
      if (!file) return { cancelled: true };
      outside(dir, file);
      return handOver(file, await pdf({ title: book.title, author: book.author, log: book.log, words: ES.count(texts[sid]), snaps: books.snapshots(id, sid).map(s => ({ name: s.name, at: s.at, words: ES.count(s.text) })) }, 'record'));
    },
    showExport: () => { const f = store.get('lastExport'); if (f && fs.existsSync(f)) show(f); return { ok: true }; },

    settings(p) {
      const s = {};
      if (['system', 'light', 'dark'].includes(p.theme)) s.theme = p.theme;
      if (/^[a-z]{1,20}$/.test(p.skin)) s.skin = p.skin; // the page draws an unknown one as Classic
      if (/^[a-z]{1,20}$/.test(p.glassBack)) s.glassBack = p.glassBack; // an unknown one is drawn as Aurora
      if (p.colour === '' || /^#[0-9a-f]{6}$/.test(p.colour)) s.colour = p.colour;
      if (FONTS.includes(p.font)) s.font = p.font;
      if (Number.isFinite(p.size)) s.size = Math.min(30, Math.max(14, Math.round(p.size)));
      for (const k of ['spelling', 'updates', 'tipsDone', 'calm', 'magnetic', 'glassClear']) if (typeof p[k] === 'boolean') s[k] = p[k];
      if (Array.isArray(p.words)) s.words = [...new Set(p.words.filter(w => typeof w === 'string' && w.trim()).map(w => w.trim().slice(0, 60)))].slice(0, 5000);
      config.save(s);
      return settings();
    },
    async pickFolder() {
      const dir = await pick.folder(root());
      if (dir) { closeAll(); config.save({ folder: dir }); }
      return shelf();
    },
    problems: () => (errlog ? errlog.list().slice(0, 30) : []),
    clearProblems: () => (errlog ? errlog.clear() : { ok: true }),
  };

  async function invoke(name, arg) {
    if (!Object.hasOwn(ops, name)) throw new Error('Unknown request.');
    return ops[name](arg && typeof arg === 'object' ? arg : {});
  }
  return { invoke, books, dailyCheck, closeAll, settings };
}

module.exports = { createHost, shared, DEFAULTS, FRESH };
