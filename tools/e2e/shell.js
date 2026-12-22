'use strict';
// The real app with its native file windows and menus answered from <folder>/picks.json, since nothing can click those.
const { BrowserWindow, dialog, Menu, shell } = require('electron');
const fs = require('fs');
const path = require('path');

const dir = path.dirname(process.env.BURROW_USER_DATA);
const picks = () => { try { return JSON.parse(fs.readFileSync(path.join(dir, 'picks.json'), 'utf8')); } catch { return {}; } };
dialog.showOpenDialog = async () => ({ filePaths: picks().open ? [picks().open] : [] });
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
require('../../src/main.js');
