'use strict';
// Draws icon.svg into src/engine/icon.png and installer/icon.ico: npx electron tools/icon/make.js
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

app.whenReady().then(async () => {
  const svg = fs.readFileSync(path.join(__dirname, 'icon.svg')).toString('base64'), w = new BrowserWindow({ show: false });
  await w.loadURL('about:blank');
  const sizes = [16, 24, 32, 48, 256], root = path.join(__dirname, '..', '..');
  const png = await Promise.all(sizes.map(async (n) => Buffer.from(await w.webContents.executeJavaScript(`new Promise(r=>{const i=new Image();i.onload=()=>{const c=document.createElement('canvas');c.width=c.height=${n};c.getContext('2d').drawImage(i,0,0,${n},${n});r(c.toDataURL().split(',')[1])};i.src='data:image/svg+xml;base64,${svg}'})`), 'base64')));
  fs.writeFileSync(path.join(root, 'src', 'engine', 'icon.png'), png.at(-1));
  const head = Buffer.alloc(6 + 16 * sizes.length); head.writeUInt16LE(1, 2); head.writeUInt16LE(sizes.length, 4); let at = head.length;
  sizes.forEach((n, k) => { const o = 6 + 16 * k; head[o] = head[o + 1] = n % 256; head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6); head.writeUInt32LE(png[k].length, o + 8); head.writeUInt32LE(at, o + 12); at += png[k].length; });
  fs.writeFileSync(path.join(root, 'installer', 'icon.ico'), Buffer.concat([head, ...png]));
  app.quit();
});
