'use strict';
// The look: no old shapes in the app's own files, and an update keeps what someone chose.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const Module = require('module');
const os = require('os');
const path = require('path');
const { fileURLToPath } = require('url');
const check = require('../src/engine/vendor/burrow-ui/check.js');

const SRC = path.join(__dirname, '..', 'src');
test('no old shapes, and no part burrow-ui does not have', () => {
  const texts = {};
  for (const f of fs.readdirSync(SRC, { recursive: true })) if (/\.(css|js|html)$/.test(f) && !/vendor/.test(f)) texts[f.replaceAll('\\', '/')] = fs.readFileSync(path.join(SRC, f), 'utf8');
  assert.ok(texts['engine/writer.css']);
  assert.deepEqual(check.files(texts, fs.readFileSync(path.join(SRC, 'engine/vendor/burrow-ui/burrow-ui.css'), 'utf8')), []);
});

// The real shell, with a stand-in for Electron.
const nothing = () => {}, electron = { app: { getLocaleCountryCode: () => 'US', getPath: () => os.tmpdir() }, ipcMain: { on: nothing, off: nothing, handle: nothing, removeHandler: nothing }, safeStorage: { isEncryptionAvailable: () => false } };
const load = Module._load; Module._load = function (id, ...r) { return id === 'electron' ? electron : load.call(this, id, ...r); };
const { createShell } = require('../src/shell');
Module._load = load;
async function start(saved, embedded = false) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bwl-')), file = path.join(dir, 'settings.json');
  if (saved) fs.writeFileSync(file, JSON.stringify(saved));
  const open = () => createShell({ contents: () => null, window: () => null, dir, documents: dir, embedded });
  const w = open(); w.stop();
  return { host: w.host, again: () => { const x = open(); x.stop(); return x.host.settings(); }, disk: () => JSON.parse(fs.readFileSync(file, 'utf8')) };
}
const look = (s) => [s.skin, s.colour, s.magnetic, s.calm];

test('an update keeps the look, the colour and the pull someone chose', async () => {
  const old = { skin: 'sunrise', colour: '#ff4fd8', magnetic: true, wave: false, ripple: true, theme: 'dark', size: 22, words: ['Quill'] };
  const { host, again, disk } = await start(old);
  assert.deepEqual(look(host.settings()), ['sunrise', '#ff4fd8', true, false]);
  await host.invoke('settings', { size: 23 }); // the first change writes the file again
  assert.deepEqual(disk(), { ...disk(), ...old, size: 23 }); assert.deepEqual(look(again()), ['sunrise', '#ff4fd8', true, false]);
});
test('settings from before there were looks keep Notebook and the pull', async () => {
  assert.deepEqual(look((await start({ theme: 'dark' })).host.settings()), ['notebook', '', true, false]);
});
test('a fresh start opens in Burrow, with the pull off, and stays that way', async () => {
  for (const embedded of [false, true]) { const { host, again } = await start(null, embedded); for (const s of [host.settings(), again()]) assert.deepEqual(look(s), ['burrow', '', false, false]); }
});
test('the thread can go back to the look’s own colour, and movement can be turned off', async () => {
  const { host } = await start({ skin: 'glass', colour: '#ff4fd8' });
  assert.deepEqual(look(await host.invoke('settings', { colour: '', calm: true })), ['glass', '', true, true]);
  assert.deepEqual(look(await host.invoke('settings', { colour: 'red', calm: 1 })), ['glass', '', true, true]);
});
test('what lies behind Glass is kept, and Aurora is the usual one', async () => {
  const { host, again } = await start({ skin: 'glass' }), glass = (s) => [s.glassBack, s.glassClear];
  assert.deepEqual(glass(host.settings()), ['aurora', false]);
  await host.invoke('settings', { glassBack: 'tide', glassClear: true }); await host.invoke('settings', { glassBack: '<b>', glassClear: 1 });
  assert.deepEqual(glass(again()), ['tide', true]);
});
test('every font file the screens and the printed book name is there', () => {
  const engine = path.join(SRC, 'engine'), css = fs.readFileSync(path.join(engine, 'ui.css'), 'utf8');
  const files = [...css.matchAll(/url\((fonts[^)]+)\)/g)].map(m => path.join(engine, m[1]));
  const book = require('../src/pdf').page({ title: 'T', author: '', chapters: [] }, 'book');
  files.push(...[...book.matchAll(/url\("(file:[^"]+)"\)/g)].map(m => fileURLToPath(m[1])));
  assert.equal(files.length, 8); assert.deepEqual(files.filter(f => !fs.existsSync(f)), []);
});
