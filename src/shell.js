'use strict';
// The Electron side of the writing screens: their page, bridge, menus, file windows, spelling and PDF printing.
// Burrow Writer's own window (main.js) uses it, and so can another app that shows the screens in a view of its own.
const { BrowserWindow, Menu, app, dialog, ipcMain, safeStorage, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const core = require('burrow-core');
const { createHost, shared, DEFAULTS, FRESH } = require('./host');
const { createSpell } = require('./host/spell');
const { createPdf } = require('./pdf');
const { version } = require('../package.json');

const PAGE = path.join(__dirname, 'engine', 'index.html'), PAGE_URL = pathToFileURL(PAGE).href;
const webPreferences = { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: true };

// contents(): the page's webContents. window(): the window file windows belong to. dir: Burrow Writer's settings folder.
// stateDir and errlog: where the host app keeps its own state and errors. onSettings runs after settings change.
// quit(): closes the app. Give it only when Burrow Writer itself is the app: it turns on updating from inside.
function createShell({ contents, window, dir, stateDir = dir, errlog, documents, embedded = false, resume, quit, onSettings = () => {} }) {
  const fresh = !fs.existsSync(path.join(dir, 'settings.json'));
  const own = core.createConfig({ dir, defaults: DEFAULTS, cipher: core.electronCipher(safeStorage) }); own.init();
  if (fresh) own.save(FRESH);
  const config = shared(own), store = core.createStore({ dir: stateDir }); store.init();
  const log = errlog || core.createErrlog({ store, config });
  const logErr = (label, err) => { try { log.record(label, err); } catch { /* never throw from logging */ } };
  const spell = createSpell(() => config.get().words);
  const paper = ['US', 'CA', 'MX', 'PH', 'CL', 'CO'].includes(app.getLocaleCountryCode()) ? 'letter' : 'a4';
  let last; // Electron 43+ starts every file window in Downloads unless told where
  const file = async (title, name, extensions) => {
    const f = (await dialog.showOpenDialog(window(), { title, defaultPath: last, properties: ['openFile'], filters: [{ name, extensions }] })).filePaths[0];
    if (f) last = path.dirname(f);
    return f;
  };
  const pick = {
    open: () => file('Bring in a file', 'Word, Markdown, Fountain or Final Draft', ['docx', 'doc', 'md', 'markdown', 'txt', 'fountain', 'fdx']),
    note: () => file('Add a picture or PDF', 'Pictures and PDFs', ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg', 'pdf']),
    sources: () => file('Open a file from a library site', 'Citation files (RIS)', ['ris', 'txt']),
    save: async ({ name, ext, label }) => (await dialog.showSaveDialog(window(), { title: 'Export', defaultPath: path.join(app.getPath('documents'), name), filters: [{ name: label, extensions: [ext] }] })).filePath,
    folder: async (from) => (await dialog.showOpenDialog(window(), { title: 'Where to keep your books', defaultPath: from, properties: ['openDirectory', 'createDirectory'] })).filePaths[0],
  };
  const updater = quit && core.createUpdater({
    repo: 'vanir-hiem/burrow-writer', version, dir, asset: /^Burrow-Writer-Setup-[\d.]+\.exe$/, onChange: (v) => { if (['downloading', 'installing'].includes(v.state)) tell('updating', v); },
  });
  const host = createHost({
    config, store, errlog: log, updater: updater && { check: updater.check, install: () => updater.install({ ready: finish, quit }) }, version, paper, pick, documents, embedded, resume,
    pdf: createPdf({ BrowserWindow, dir: app.getPath('temp'), paper }), show: (f) => shell.showItemInFolder(f), openFile: (f) => shell.openPath(f),
  });

  let ready = false, answer = null, asked = null;
  const ours = (e) => e.sender === contents() && e.senderFrame?.url === PAGE_URL;
  const tell = (...a) => { const wc = contents(); if (wc && !wc.isDestroyed()) wc.send('writer:event', ...a); };
  const on = {
    'writer:release': () => shell.openExternal('https://github.com/vanir-hiem/burrow-writer/releases/latest'),
    'writer:problem': (_e, msg) => logErr('Writer window', String(msg).slice(0, 400)),
    'writer:closing': (_e, saved) => answer?.(saved === true),
  };
  for (const [name, fn] of Object.entries(on)) { on[name] = (e, ...a) => { if (ours(e)) fn(e, ...a); }; ipcMain.on(name, on[name]); }
  ipcMain.handle('writer:invoke', async (e, name, arg) => {
    if (!ours(e)) return { error: 'Not allowed.' };
    ready = true;
    try {
      const value = await host.invoke(name, arg);
      if (name === 'settings') onSettings(config.get());
      return { value };
    } catch (err) { logErr(`Writer ${name}`, err); return { error: err.message }; }
  });
  ipcMain.handle('writer:spell', (e, words) => (ours(e) && config.get().spelling && Array.isArray(words) ? spell.wrong(words.filter(w => typeof w === 'string').slice(0, 2000)) : []));

  function contextMenu(_e, p) {
    const word = p.misspelledWord, items = [];
    if (word) {
      const list = spell.suggest(word);
      items.push(...(list.length ? list.map(s => ({ label: s, click: () => contents()?.replaceMisspelling(s) })) : [{ label: 'No suggestions', enabled: false }]), { type: 'separator' },
        { label: `Add “${word}” to your dictionary`, click: async () => { await host.invoke('settings', { words: [...config.get().words, word] }); tell('words'); } }, { type: 'separator' });
    }
    if (p.isEditable) items.push({ role: 'cut', enabled: p.editFlags.canCut }, { role: 'copy', enabled: p.editFlags.canCopy }, { role: 'paste', enabled: p.editFlags.canPaste }, { role: 'pasteAndMatchStyle', label: 'Paste without formatting', enabled: p.editFlags.canPaste }, { type: 'separator' }, { role: 'selectAll' });
    else if (p.selectionText) items.push({ role: 'copy' });
    if (items.length) Menu.buildFromTemplate(items).popup({ window: window() });
  }
  // Call once for the webContents that will show the screens, then load `page` into it.
  function wire(wc) {
    wc.setWindowOpenHandler(() => ({ action: 'deny' }));
    wc.on('will-navigate', (e) => e.preventDefault());
    wc.on('context-menu', contextMenu);
    wc.on('render-process-gone', (_e, d) => { ready = false; answer?.(false); logErr('Writer window stopped', d.reason); if (d.reason !== 'clean-exit') wc.reload(); });
  }

  // Asks the page to save everything. False means some writing isn't on disk, or the page didn't answer in 5 seconds.
  function finish() {
    if (!ready) return Promise.resolve(true); // nothing was opened yet
    asked = asked || new Promise((done) => { const late = setTimeout(() => answer?.(false), 5000); answer = (ok) => { clearTimeout(late); answer = asked = null; done(ok); }; tell('closing'); });
    return asked;
  }
  async function closeAnyway() {
    const box = { type: 'warning', message: 'Some of your writing isn’t saved yet.', detail: 'Burrow Writer couldn’t write to the disk. Go back and copy your scene somewhere safe, or check that the disk has room and the book’s folder is still there.', buttons: ['Go back', 'Close anyway'], defaultId: 0, cancelId: 0 };
    const w = window();
    return (await (w ? dialog.showMessageBox(w, box) : dialog.showMessageBox(box))).response === 1;
  }

  const timers = [
    setInterval(() => host.books.beat(), 30e3),
    setInterval(() => { for (const id of host.books.openIds()) { try { host.books.backup(id); } catch (e) { logErr('Backup', e); } } }, 10 * 60e3),
  ];
  // Closes the books (which backs them up) and lets go of everything. Call finish() first.
  function stop() {
    timers.forEach(clearInterval); host.closeAll(); store.flush();
    for (const [name, fn] of Object.entries(on)) ipcMain.off(name, fn);
    ipcMain.removeHandler('writer:invoke'); ipcMain.removeHandler('writer:spell');
  }
  return { page: PAGE, webPreferences, config, host, updater, logErr, tell, wire, finish, closeAnyway, stop };
}

module.exports = { createShell };
