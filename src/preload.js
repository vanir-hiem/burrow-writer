'use strict';
// The writing screens get this narrow bridge and nothing else.
const { contextBridge, ipcRenderer, webFrame } = require('electron');

const spelling = () => webFrame.setSpellCheckProvider('en-US', { spellCheck: (words, done) => { ipcRenderer.invoke('writer:spell', words).then(done, () => done([])); } });
spelling();

contextBridge.exposeInMainWorld('host', {
  invoke: async (name, arg) => { const r = await ipcRenderer.invoke('writer:invoke', name, arg); if (r.error) throw new Error(r.error); return r.value; },
  on: (fn) => { ipcRenderer.on('writer:event', (_e, name, value) => { if (name === 'words') spelling(); fn(name, value); }); },
  closing: (saved) => ipcRenderer.send('writer:closing', !!saved),
  openRelease: () => ipcRenderer.send('writer:release'),
  problem: (msg) => ipcRenderer.send('writer:problem', String(msg)),
});
