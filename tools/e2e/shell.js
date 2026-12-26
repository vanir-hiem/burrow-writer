'use strict';
// The real app with its native file windows and menus answered from <folder>/picks.json, since nothing can click those.
const { BrowserWindow, dialog, Menu, shell } = require('electron');
const fs = require('fs');
const path = require('path');

const dir = path.dirname(process.env.BURROW_USER_DATA);
const picks = () => { try { return JSON.parse(fs.readFileSync(path.join(dir, 'picks.json'), 'utf8')); } catch { return {}; } };
dialog.showOpenDialog = async (_w, o) => (fs.writeFileSync(path.join(dir, 'asked.json'), JSON.stringify(o)), { filePaths: picks().open ? [picks().open] : [] });
dialog.showSaveDialog = async () => ({ filePath: picks().save });
shell.openPath = async (f) => { fs.writeFileSync(path.join(dir, 'opened.txt'), f); return ''; };
Menu.prototype.popup = function popup() {
  fs.writeFileSync(path.join(dir, 'menu.json'), JSON.stringify(this.items.map(i => i.label)));
  const want = picks().menu; if (want) this.items.find(i => i.label.startsWith(want))?.click();
};
// Same path as the X button; window.close() inside the page would skip the app's chance to save.
setInterval(() => { if (fs.existsSync(path.join(dir, 'close'))) { fs.rmSync(path.join(dir, 'close')); BrowserWindow.getAllWindows()[0]?.close(); } }, 50);
// The window opens far off the screen and never takes the keyboard, so a run doesn't get in the way of whoever is at the computer.
BrowserWindow.prototype.show = function show() { this.setSkipTaskbar(true); this.setPosition(-6000, 0); this.showInactive(); };
// A pretend release on GitHub (picks.release: its version and files), and an installer that is only written down, never run.
const web = globalThis.fetch, childProcess = require('child_process'), spawn = childProcess.spawn;
globalThis.fetch = async (url, o) => {
  const r = picks().release; if (!r || !String(url).includes('github')) return web(url, o);
  if (String(url).includes('api.github.com')) return Response.json({ tag_name: `v${r.version}`, assets: Object.keys(r.files).map(name => ({ name, size: r.files[name].length, browser_download_url: `https://github.com/vanir-hiem/burrow-writer/releases/download/v${r.version}/${name}` })) });
  return new Response(r.files[path.basename(String(url))]);
};
childProcess.spawn = (file, args, o) => {
  if (!/Setup/.test(file)) return spawn(file, args, o);
  fs.writeFileSync(path.join(dir, 'installed.json'), JSON.stringify([path.basename(file), ...args, fs.readFileSync(file, 'utf8')]));
  const c = new (require('events'))(); c.unref = () => {}; setImmediate(() => c.emit('spawn')); return c;
};
// INSIDE=1: the screens as another app shows them. It says how they look (picks.look, sent again when that changes) and may add css, as Burrow Owner does.
if (process.env.INSIDE) {
  const real = require('../../src/shell'), { createShell } = real;
  real.createShell = (o) => {
    const w = createShell({ ...o, embedded: true, quit: undefined }), wire = w.wire; let sent = '', key = null;
    const dress = async () => {
      const p = picks(), now = JSON.stringify([p.look, p.css]), wc = o.contents(); if (!p.look || now === sent || !wc) return;
      sent = now; const old = key; key = p.css ? await wc.insertCSS(p.css) : null; if (old) wc.removeInsertedCSS(old);
      w.tell('look', p.look);
    };
    w.wire = (wc) => { wire(wc); wc.on('did-finish-load', () => { sent = ''; dress(); setInterval(dress, 50); }); };
    return { ...w, updater: { tidy() {} } };
  };
}
require('../../src/main.js');
