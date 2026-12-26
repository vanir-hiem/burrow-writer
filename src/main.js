'use strict';
// Burrow Writer: a novel-writing app. This file is its one window; shell.js is everything between that and the screens.
const { app, BrowserWindow, Menu, nativeTheme } = require('electron');
const path = require('path');
const { createShell } = require('./shell');

// BURROW_USER_DATA and BURROW_DOCUMENTS point the app at other folders (tests, demos).
app.setPath('userData', process.env.BURROW_USER_DATA || path.join(app.getPath('appData'), 'burrow-writer'));
// Since Electron 41 a book shows no spelling marks until something is typed, so that websites can't guess at someone's dictionary.
// This app only ever shows its own page, so it checks right away. If the switch goes away, the spelling check in tools/e2e fails.
app.commandLine.appendSwitch('enable-features', 'UnrestrictSpellingAndGrammarForTesting');
if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }

let win = null, writer, mayClose = false, closing = false;
process.on('uncaughtException', (e) => writer?.logErr('uncaughtException', e));
process.on('unhandledRejection', (e) => writer?.logErr('unhandledRejection', e));

function openWindow() {
  const b = writer.config.get().window || {};
  win = new BrowserWindow({
    width: b.width || 1280, height: b.height || 860, x: b.x, y: b.y, minWidth: 420, minHeight: 480, show: false, title: 'Burrow Writer',
    icon: path.join(__dirname, 'engine', 'icon.png'), backgroundColor: nativeTheme.shouldUseDarkColors ? '#191b21' : '#eeeeec', webPreferences: writer.webPreferences,
  });
  if (b.max) win.maximize();
  win.once('ready-to-show', () => win.show());
  writer.wire(win.webContents);
  // Let the page save first.
  win.on('close', async (e) => {
    const { x, y, width, height } = win.getNormalBounds();
    try { writer.config.save({ window: { x, y, width, height, max: win.isMaximized() } }); } catch { /* only the window's place */ }
    if (mayClose || win.webContents.isCrashed()) return;
    e.preventDefault(); if (closing) return;
    closing = true; mayClose = await writer.finish() || await writer.closeAnyway(); closing = false;
    if (mayClose) win.close();
  });
  win.on('closed', () => { win = null; });
  win.loadFile(writer.page);
}

app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.on('window-all-closed', () => app.quit());
app.on('will-quit', () => writer?.stop());

app.whenReady().then(() => {
  if (process.platform !== 'darwin') Menu.setApplicationMenu(null);
  // The title bar and menus match the look. Only Notebook and Paper come in both light and dark.
  const theme = ({ theme: t, skin }) => { nativeTheme.themeSource = ['notebook', 'paper'].includes(skin) ? t : ['daylight', 'sunrise', 'lilac'].includes(skin) ? 'light' : 'dark'; };
  writer = createShell({ contents: () => win?.webContents, window: () => win, dir: app.getPath('userData'), documents: process.env.BURROW_DOCUMENTS || app.getPath('documents'), onSettings: theme, quit: () => win?.close() });
  theme(writer.config.get()); openWindow();
  const check = async () => { const r = await writer.host.dailyCheck(); if (r?.latest) writer.tell('update', r.latest); };
  setTimeout(() => { writer.updater.tidy(); check(); }, 5000); setInterval(check, 6 * 36e5);
});
