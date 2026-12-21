'use strict';
// Burrow Writer: a novel-writing app. This file is the Electron shell: one window, native menus and file pickers.
// The writing screens are in src/engine and reach the disk only through src/host.
const { app, BrowserWindow, Menu, clipboard, dialog, ipcMain, nativeTheme, safeStorage, shell } = require('electron');
const path = require('path');
const { pathToFileURL } = require('url');
const core = require('burrow-core');
const { createHost, DEFAULTS } = require('./host');
const { createSpell } = require('./host/spell');
const { createPdf } = require('./pdf');

// BURROW_USER_DATA and BURROW_DOCUMENTS point the app at other folders (tests, demos).
app.setPath('userData', process.env.BURROW_USER_DATA || path.join(app.getPath('appData'), 'burrow-writer'));
if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }

const PAGE = path.join(__dirname, 'engine', 'index.html'), PAGE_URL = pathToFileURL(PAGE).href;
let win = null, ctx, host, spell, mayClose = false, askedAt = 0;
const logErr = (label, err) => { try { ctx?.errlog.record(label, err); } catch { /* never throw from logging */ } };
process.on('uncaughtException', (e) => logErr('uncaughtException', e));
process.on('unhandledRejection', (e) => logErr('unhandledRejection', e));

const ours = (e) => e.senderFrame?.url === PAGE_URL && e.sender === win?.webContents;
const parent = () => win; // file windows belong to the app window
const pick = {
  open: async () => (await dialog.showOpenDialog(parent(), { title: 'Bring in a file', properties: ['openFile'], filters: [{ name: 'Word or Markdown', extensions: ['docx', 'doc', 'md', 'markdown', 'txt'] }] })).filePaths[0],
  save: async ({ name, ext, label }) => (await dialog.showSaveDialog(parent(), { title: 'Export', defaultPath: path.join(app.getPath('documents'), name), filters: [{ name: label, extensions: [ext] }] })).filePath,
  folder: async (from) => (await dialog.showOpenDialog(parent(), { title: 'Where to keep your books', defaultPath: from, properties: ['openDirectory', 'createDirectory'] })).filePaths[0],
};

function theme() { nativeTheme.themeSource = ctx.config.get().theme; }

ipcMain.handle('writer:invoke', async (e, name, arg) => {
  if (!ours(e)) return { error: 'Not allowed.' };
  try {
    const value = await host.invoke(name, arg);
    if (name === 'settings') theme();
    return { value };
  } catch (err) { logErr(`Writer ${name}`, err); return { error: err.message }; }
});
ipcMain.handle('writer:spell', (e, words) => (ours(e) && ctx.config.get().spelling && Array.isArray(words) ? spell.wrong(words.filter(w => typeof w === 'string').slice(0, 2000)) : []));
ipcMain.on('writer:release', (e) => { if (ours(e)) shell.openExternal(host.releases); });
ipcMain.on('writer:problem', (e, msg) => { if (ours(e)) logErr('Window', String(msg).slice(0, 400)); });
ipcMain.on('writer:closing', async (e, saved) => {
  if (!ours(e) || !win) return;
  if (!saved) {
    const { response } = await dialog.showMessageBox(win, { type: 'warning', message: 'Some of your writing isn’t saved yet.', detail: 'Burrow Writer couldn’t write to the disk. Go back and copy your scene somewhere safe, or check that the disk has room and the book’s folder is still there.', buttons: ['Go back', 'Close anyway'], defaultId: 0, cancelId: 0 });
    if (response === 0) { askedAt = 0; return; }
  }
  mayClose = true; win.close();
});

function contextMenu(_e, p) {
  const word = p.misspelledWord, items = [];
  if (word) {
    const list = spell.suggest(word);
    items.push(...(list.length ? list.map(s => ({ label: s, click: () => win.webContents.replaceMisspelling(s) })) : [{ label: 'No suggestions', enabled: false }]), { type: 'separator' },
      { label: `Add “${word}” to your dictionary`, click: async () => { await host.invoke('settings', { words: [...ctx.config.get().words, word] }); win.webContents.send('writer:event', 'words'); } }, { type: 'separator' });
  }
  if (p.isEditable) items.push({ role: 'cut', enabled: p.editFlags.canCut }, { role: 'copy', enabled: p.editFlags.canCopy }, { role: 'paste', enabled: p.editFlags.canPaste }, { role: 'pasteAndMatchStyle', label: 'Paste without formatting', enabled: p.editFlags.canPaste && clipboard.availableFormats().includes('text/html') }, { type: 'separator' }, { role: 'selectAll' });
  else if (p.selectionText) items.push({ role: 'copy' });
  if (items.length) Menu.buildFromTemplate(items).popup({ window: win });
}

function openWindow() {
  const b = ctx.config.get().window || {};
  win = new BrowserWindow({
    width: b.width || 1280, height: b.height || 860, x: b.x, y: b.y, minWidth: 420, minHeight: 480, show: false, title: 'Burrow Writer',
    icon: path.join(__dirname, 'engine', 'icon.png'), backgroundColor: nativeTheme.shouldUseDarkColors ? '#191b21' : '#eeeeec',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: true },
  });
  if (b.max) win.maximize();
  win.once('ready-to-show', () => win.show());
  const wc = win.webContents;
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));
  wc.on('will-navigate', (e) => e.preventDefault());
  wc.on('context-menu', contextMenu);
  wc.on('render-process-gone', (_e, d) => { logErr('Window stopped', d.reason); if (d.reason !== 'clean-exit') win.reload(); });
  // Let the window save first. If it hasn't answered by a second press, close anyway.
  win.on('close', (e) => {
    const { x, y, width, height } = win.getNormalBounds();
    try { ctx.config.save({ window: { x, y, width, height, max: win.isMaximized() } }); } catch { /* only the window's place */ }
    if (mayClose || wc.isCrashed() || (askedAt && Date.now() - askedAt > 5000)) return;
    e.preventDefault(); askedAt = askedAt || Date.now(); wc.send('writer:event', 'closing');
  });
  win.on('closed', () => { win = null; });
  win.loadFile(PAGE);
}

app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.on('window-all-closed', () => app.quit());
app.on('will-quit', () => { host?.closeAll(); ctx?.store.flush(); });

app.whenReady().then(() => {
  if (process.platform !== 'darwin') Menu.setApplicationMenu(null);
  ctx = core.createApp({ dir: app.getPath('userData'), defaults: DEFAULTS, cipher: core.electronCipher(safeStorage) }).init();
  spell = createSpell(() => ctx.config.get().words);
  const paper = ['US', 'CA', 'MX', 'PH', 'CL', 'CO'].includes(app.getLocaleCountryCode()) ? 'letter' : 'a4';
  host = createHost({
    config: ctx.config, store: ctx.store, errlog: ctx.errlog, http: core.createHttp({ userAgent: 'burrow-writer' }), version: app.getVersion(), paper, pick,
    documents: process.env.BURROW_DOCUMENTS || app.getPath('documents'),
    pdf: createPdf({ BrowserWindow, dir: app.getPath('temp'), paper }), show: (f) => shell.showItemInFolder(f),
  });
  theme(); openWindow();
  setInterval(() => host.books.beat(), 30e3);
  setInterval(() => { for (const id of host.books.openIds()) { try { host.books.backup(id); } catch (e) { logErr('Backup', e); } } }, 10 * 60e3);
  const check = async () => { const r = await host.dailyCheck(); if (r?.latest) win?.webContents.send('writer:event', 'update', r.latest); };
  setTimeout(check, 5000); setInterval(check, 6 * 36e5);
});
