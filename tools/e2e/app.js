'use strict';
// Starts the real app on throwaway folders and drives it through Chromium's debugging port. Used by run.js.
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const wait = (ms) => new Promise(r => setTimeout(r, ms));
const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'bw-e2e-'));

async function start({ dir = temp(), docs = path.join(dir, 'docs'), shell = false, inside = false, skin = process.env.SKIN, exe } = {}) {
  const env = { ...process.env, BURROW_USER_DATA: path.join(dir, 'settings'), BURROW_DOCUMENTS: docs, INSIDE: inside ? '1' : '' };
  const settings = path.join(dir, 'settings', 'settings.json'); // no update checks: test runs would use up GitHub's hourly limit
  if (!fs.existsSync(settings)) { fs.mkdirSync(path.dirname(settings), { recursive: true }); fs.writeFileSync(settings, JSON.stringify({ updates: false, ...(skin && !inside && { skin }) })); }
  if (inside && skin && !fs.existsSync(path.join(dir, 'picks.json'))) fs.writeFileSync(path.join(dir, 'picks.json'), JSON.stringify({ look: { skin, wave: false, ripple: false, magnetic: true, colour: '#ff4fd8' } }));
  const active = path.join(dir, 'settings', 'DevToolsActivePort'); fs.rmSync(active, { force: true }); // Chromium picks a free port and writes it here
  delete env.ELECTRON_RUN_AS_NODE;
  const child = spawn(exe || require('electron'), [...(exe ? [] : [shell ? path.join(__dirname, 'shell.js') : ROOT]), '--remote-debugging-port=0', `--user-data-dir=${path.dirname(active)}`, '--disable-features=CalculateNativeWinOcclusion', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'], { env, stdio: 'ignore' });
  const gone = new Promise(r => child.once('exit', r));
  let page;
  for (let k = 0; k < 100 && !page; k++) { await wait(100); try { page = (await (await fetch(`http://127.0.0.1:${fs.readFileSync(active, 'utf8').split('\n')[0]}/json`)).json()).find(t => t.type === 'page' && t.url.includes('index.html')); } catch { /* not up yet */ } }
  if (!page) { child.kill(); throw new Error('The app did not start.'); }
  const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise(r => { ws.onopen = r; });
  let n = 0; const waiting = new Map(), errors = [];
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id) { waiting.get(d.id)?.(d); waiting.delete(d.id); } else if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text);
    else if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') errors.push(d.params.args.map(a => a.value).join(' '));
    else if (d.method === 'Log.entryAdded' && d.params.entry.level === 'error') errors.push(d.params.entry.text);
  };
  const send = (method, params = {}) => new Promise((r, no) => { const id = ++n, late = setTimeout(() => no(new Error(`No answer to ${method} ${(params.expression || '').slice(0, 80)}`)), 10e3); waiting.set(id, (d) => (clearTimeout(late), d.error ? no(new Error(d.error.message)) : r(d.result))); ws.send(JSON.stringify({ id, method, params })); });
  await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable'); await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  const js = async (code) => { const r = await send('Runtime.evaluate', { expression: code, awaitPromise: true, returnByValue: true, userGesture: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
  const until = async (code, ms = 5000) => { for (const end = Date.now() + ms; Date.now() < end; await wait(40)) if (await js(`!!(${code})`)) return true; throw new Error(`Waited ${ms} ms for: ${code}`); };
  const KEYS = { Enter: 13, Tab: 9, Backspace: 8, Escape: 27, ArrowUp: 38, ArrowDown: 40, ArrowRight: 39, End: 35, Home: 36 };
  const key = async (k, mods = 0) => {
    const p = { key: k, code: k.length === 1 ? `Key${k.toUpperCase()}` : k, windowsVirtualKeyCode: KEYS[k] || k.toUpperCase().charCodeAt(0), modifiers: mods };
    await send('Input.dispatchKeyEvent', { type: 'keyDown', ...p, ...(k === 'Enter' && !mods ? { text: '\r' } : {}) }); await send('Input.dispatchKeyEvent', { type: 'keyUp', ...p });
  };
  const type = async (t) => { for (const c of t) { if (c === '\n') await key('Enter'); else await send('Input.dispatchKeyEvent', { type: 'char', text: c }); } };
  // Clicks the first visible match, once it holds still; `text` narrows it down.
  const click = async (sel, text = '') => {
    const at = await js(`(()=>{const e=[...document.querySelectorAll(${JSON.stringify(sel)})].find(e=>e.offsetParent&&e.textContent.includes(${JSON.stringify(text)}));if(!e)return null;e.scrollIntoView({block:'nearest'});const at=()=>{const r=e.getBoundingClientRect();return[r.x+r.width/2,r.y+r.height/2]};return(async()=>{for(let was='',k=0;k<40&&was!==''+at();k++){was=''+at();await new Promise(r=>setTimeout(r,40))}return at()})()})()`);
    if (!at) throw new Error(`Nothing to click: ${sel} ${text}`);
    for (const t of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type: t, x: at[0], y: at[1], button: 'left', clickCount: 1 });
    await wait(60);
  };
  const move = (x, y) => send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  const shot = async (file) => fs.writeFileSync(file, Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  const size = (width, height) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  return { dir, child, gone, errors, send, js, until, key, type, click, move, shot, size, books: path.join(docs, 'Burrow Writer'), kill: async () => { child.kill('SIGKILL'); await gone; }, close: async () => { fs.writeFileSync(path.join(dir, 'close'), ''); return Promise.race([gone.then(() => true), wait(8000).then(() => false)]); } };
}

module.exports = { start, temp, wait };
