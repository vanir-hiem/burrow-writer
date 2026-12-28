'use strict';
// End-to-end check of the real app: node tools/e2e/run.js [screenshot folder] [part of a check's name]
// SKIN=glass runs it all in that look, and INSIDE=1 as inside another app that hands the look in.
// Each check starts its own copy on its own throwaway folders, a few at a time.
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { start, temp, wait } = require('./app');
const burrow = require('../../src/engine/vendor/burrow-ui/check.js');

const shots = process.argv[2], INSIDE = !!process.env.INSIDE;
const CTRL = 2, SHIFT = 8, ALT = 1;
const read = (f) => fs.readFileSync(f, 'utf8');
const book = (a) => path.join(a.books, fs.readdirSync(a.books)[0]);
const scenes = (a) => { const d = path.join(book(a), 'scenes'); return fs.readdirSync(d).map(f => read(path.join(d, f))); };
const list = (a) => JSON.parse(read(path.join(book(a), 'book.json')));
const saved = (a) => a.until("document.querySelector('#stat .r')?.textContent==='Saved'");
const text = (a) => a.js("document.querySelector('#ed .ProseMirror').innerText");
const press = async (a, label) => { await a.until(`[...document.querySelectorAll('dialog[open] button')].some(b=>b.textContent.includes(${JSON.stringify(label)}))`); await a.click('dialog[open] button', label); };
const picks = (a, o) => { const f = path.join(a.dir, 'picks.json'); let look = {}; try { const p = JSON.parse(read(f)); look = { look: p.look, css: p.css }; } catch { /* none yet */ } fs.writeFileSync(f, JSON.stringify({ ...look, ...o })); };
const newBook = async (a, title) => { await a.until("document.querySelector('#nt')"); await a.click('#nt'); await a.type(title); await a.click('#na'); await a.type('Ada Quill'); await a.click('[data-a=create]'); await a.until("document.querySelector('#ed .ProseMirror')"); };
const newScript = async (a, title, kind) => { await a.until("document.querySelector('#nt')"); await a.click('#kinds label', kind); await a.click('#nt'); await a.type(title); await a.click('[data-a=create]'); await a.until("document.querySelector('#ed .ProseMirror')"); };
const FILM = `Title: LOW WATER\nAuthor: M. Quade\n\n# Act one\n\nEXT. LAKE - DAY\n\n= June measures the lake.\n\n${'A *white* post stands in brown water, far lower than it should be.\n\nJUNE\nEleven feet.\n\nTEO\n(quietly)\nThat’s a church.\n\n'.repeat(8)}TEO\n${'So the rest of it is still down there, with the doors and everything. '.repeat(24)}\n\nINT. KITCHEN - NIGHT\n\n= Dinner.\n\nCold chicken. Teo waits.\n\nGRAN\nEverybody. It was a small town.\n\n# Act two\n\n.The bell\n\n= Gran goes back.\n`;
const sample = async (a) => { await a.until("document.querySelector('[data-a=sample]')"); await a.click('[data-a=sample]'); await a.until("document.querySelector('#ed p')"); };
// Every place worth a picture is also checked for old shapes: boxes, pills, words cut off, a second filled button.
const shot = async (a, name) => { await wait(shots ? 450 : 60); if (shots) await a.shot(path.join(shots, `${name}.png`)); assert.deepEqual(await a.js(`(${burrow.page})()`), [], name); };

const checks = {
  async 'a force-quit while typing loses at most a few seconds'(open) {
    let a = await open(); await newBook(a, 'Crash');
    const said = []; let at = 0;
    for (const end = Date.now() + 9000; Date.now() < end; at++) { const w = `word${at} `; await a.type(w); said.push([Date.now(), w.trim()]); await wait(30); }
    const killed = Date.now(); await a.kill();
    const disk = scenes(a).join(''), last = said.filter(([, w]) => disk.includes(w)).at(-1);
    assert.ok(last, 'something was saved'); const lost = killed - last[0]; assert.ok(lost < 4500, `lost ${lost} ms of typing`);
    a = await open({ dir: a.dir }); await a.until("document.querySelector('[data-b]')"); await a.click('[data-b]'); await a.until("document.querySelector('#ed p')");
    assert.ok((await text(a)).includes(last[1]), 'it is there after starting again');
    return `lost ${(lost / 1000).toFixed(1)} s`;
  },

  async 'a new writer can start, format, and close the app right away'(open) {
    const a = await open(); await newBook(a, 'First Try');
    await a.click('#tip button', 'Skip');
    await a.type('She said "go" -- and '); await a.key('i', CTRL); await a.type('ran'); await a.key('i', CTRL); await a.type('.\n***\nLater.');
    assert.equal(await a.close(), true, 'closes');
    assert.equal(scenes(a)[0], 'She said “go” — and *ran*.\n\n* * *\n\nLater.\n');
    assert.equal(list(a).days[Object.keys(list(a).days)[0]], 6); assert.equal(list(a).chapters[0].scenes[0].stage, 1);
  },

  async 'scenes, chapters, undo, find, goals and snapshots'(open) {
    const a = await open(); await sample(a); await a.size(1360, 860); if (await a.js("document.querySelector('#panel').hidden")) await a.click('[data-a=panel]');
    const titles = () => a.js("[...document.querySelectorAll('#tree [data-s] span')].map(e=>e.textContent)");
    // undo survives switching scenes and visiting Export
    await a.click('#ed p'); await a.key('End', CTRL); await a.type(' Extra.'); await a.click('#tree [data-s]', 'Walking out'); await a.click('#tree [data-s]', 'Eleven'); await a.click('[data-a=export]'); await shot(a, 'export'); await a.click('[data-a=write]');
    assert.match(await text(a), /Extra\.$/); await a.key('z', CTRL); assert.doesNotMatch(await text(a), /Extra/);
    // reorder with the keyboard and by dragging
    await a.js("document.querySelectorAll('#tree [data-s]')[1].focus()"); await a.key('ArrowDown', ALT);
    assert.deepEqual((await titles()).slice(0, 3), ['Eleven feet down', 'What Gran won’t say', 'Walking out']); await saved(a); assert.equal(list(a).chapters[1].scenes[0].title, 'What Gran won’t say');
    await a.js(`(()=>{const r=[...document.querySelectorAll('#tree [data-s]')],from=r[1],to=r[0],dt=new DataTransfer(),b=to.getBoundingClientRect(),f=(t,e)=>t.dispatchEvent(new DragEvent(e,{bubbles:true,cancelable:true,dataTransfer:dt,clientY:b.bottom-2}));f(from,'dragstart');f(to,'dragover');f(to,'drop');f(from,'dragend')})()`);
    await a.until("document.querySelector('#stat .r').textContent==='Saved'"); assert.equal(list(a).chapters[0].scenes[1].title, 'What Gran won’t say');
    // add, delete, undo delete
    await a.key('n', CTRL | SHIFT); await a.until("document.activeElement.id==='stitle'"); await a.type('Brand new'); await a.key('Enter'); await a.type('Fresh words here.'); await saved(a);
    assert.ok(fs.readdirSync(path.join(book(a), 'scenes')).some(f => f.startsWith('brand-new-')), 'the file is named after the scene');
    await a.click('[data-a=deleteScene]'); await press(a, 'Delete scene'); await a.until("document.querySelector('#toast button')"); assert.ok(!(await titles()).includes('Brand new')); assert.equal(fs.readdirSync(path.join(book(a), 'trash')).length, 1);
    await a.click('#toast button', 'Undo'); await a.until("[...document.querySelectorAll('#tree span')].some(e=>e.textContent==='Brand new')"); assert.match(await text(a), /Fresh words/);
    await a.click('[data-a=addChapter]'); await press(a, 'Add chapter'); await saved(a); assert.equal(list(a).chapters.length, 4);
    // find
    await a.key('f', CTRL); await a.type('lamp'); assert.deepEqual(await titles(), ['The house with the lamp']); await a.click('#tree [data-s]'); assert.equal(await a.js("document.querySelectorAll('#ed .hit').length"), 1); await shot(a, 'find');
    await a.click('#find'); await a.key('Escape'); assert.equal(await a.js("document.querySelectorAll('#ed .hit').length"), 0);
    // goals
    await a.click('[data-a=goals]'); await a.js("(()=>{const d=new Date(Date.now()+9*864e5).toISOString().slice(0,10),e=document.querySelector('#g3');e.value=d;e.dispatchEvent(new Event('input',{bubbles:true}))})()"); assert.match(await a.js("document.querySelector('#pace').textContent"), /write about \d+ words a day/); await shot(a, 'goals'); await press(a, 'Save goals');
    // snapshot, change, compare, go back
    await a.key('s', CTRL | SHIFT); await press(a, 'Take snapshot'); await a.until("document.querySelector('[data-compare]')"); await a.click('#ed'); await a.key('End', CTRL); await a.type(' CHANGED'); await a.click('[data-compare]'); await shot(a, 'compare'); const cols = () => a.js("getComputedStyle(document.querySelector('.cmp')).gridTemplateColumns.split(' ').length"); assert.equal(await cols(), 2); await a.size(420, 480); assert.equal(await cols(), 1); await shot(a, 'compare-narrow'); await a.size(1360, 860); await press(a, 'Go back to this snapshot');
    await a.until("!document.querySelector('#ed').innerText.includes('CHANGED')"); await a.until("document.querySelectorAll('[data-compare]').length===2");
    // settings: font, dark and light
    await a.click('[data-a=settings]'); await a.until("document.querySelector('#s2')"); await a.js("(e=>{if(e)e.value='light'})(document.querySelector('#s1'));document.querySelector('#s2').value='Courier New'"); await shot(a, 'settings'); await press(a, 'Save settings'); await wait(200);
    assert.match(await a.js("getComputedStyle(document.querySelector('#ed')).fontFamily"), /^"Courier New"/); await shot(a, 'light');
    // back to a backup
    await a.click('[data-a=saved]'); await a.until("document.querySelector('dialog[open] [data-v]')"); await shot(a, 'backups'); await a.js("[...document.querySelectorAll('dialog[open] [data-v]')].at(-1).click()"); await press(a, 'Go back'); await a.until("document.querySelectorAll('#tree [data-s]').length===7");
    await a.size(700, 800); await shot(a, 'narrow'); return a;
  },

  async 'looks: shown while you pick, put back by Cancel, kept by Save, and still while you write'(open) {
    let a = await open({ skin: 'notebook' }); await sample(a); await a.size(1360, 860); const skin = () => a.js('document.documentElement.dataset.buSkin'), thread = () => a.js("document.documentElement.style.getPropertyValue('--bu-here-set')");
    const settings = async () => { await a.click('[data-a=settings]'); await a.until("document.querySelector('#s0')"); }, pick = (id) => a.js(`(e=>{e.value='${id}';e.dispatchEvent(new Event('change',{bubbles:true}))})(document.querySelector('#s0'))`), save = async () => { await press(a, 'Save settings'); await a.until("!document.querySelector('dialog')"); };
    assert.equal(await skin(), 'notebook'); await settings(); assert.equal(await a.js("document.querySelector('#lightdark').hidden"), false);
    await pick('midnight'); assert.equal(await skin(), 'midnight'); assert.equal(await a.js("document.querySelector('#lightdark').hidden"), true); await a.click('#s4 [aria-label=Pink]'); assert.equal(await thread(), '#ff4fd8'); await press(a, 'Cancel'); await wait(100); assert.equal(await skin(), 'notebook'); assert.equal(await thread(), '');
    // a button leans toward the pointer, but not while someone writes
    const at = await a.js("(()=>{const r=document.querySelector('[data-a=focus]').getBoundingClientRect();return[r.x+r.width/2,r.y+r.height/2]})()"), leans = "!!document.querySelector('.bu-near')";
    await a.click('#ed'); await a.move(at[0] - 3, at[1]); await a.move(at[0] + 12, at[1]); await a.until(leans); await a.type('x'); await a.key('End'); await wait(500); assert.equal(await a.js(leans), false, 'nothing moves while you write');
    await a.move(at[0] - 60, at[1]); await a.move(at[0] + 12, at[1]); await a.until(leans); assert.equal(await a.js("[...document.querySelectorAll('.bu-pull')].some(e=>e.closest('[data-bu-still],#tree'))"), false);
    // the page someone writes on stays exactly where it is: a new look, a message, words arriving
    await a.key('End', CTRL); await a.type(' word'.repeat(150)); await a.key('Home', CTRL); await a.js("(()=>{const p=document.querySelector('#paper');p.scrollTop=140;getSelection().setPosition(document.querySelector('#ed p:nth-child(2)').firstChild,9)})()"); await wait(400);
    const spot = () => a.js("(()=>{const s=getSelection(),r=document.querySelector('#stitle').getBoundingClientRect();return[document.querySelector('#paper').scrollTop,s.anchorNode.data.slice(0,12),s.anchorOffset,Math.round(r.top),Math.round(r.left),document.activeElement.className,document.querySelectorAll('#paper .bu-thread,#paper .bu-page,#paper.bu-page').length]})()"), was = await spot(); assert.ok(was[0] > 100);
    await a.key('s', CTRL); await a.until("document.querySelector('#toast')"); await wait(500); assert.deepEqual(await spot(), was, 'a message'); await a.js("UI.look({skin:'daylight',colour:'#ff4fd8',calm:false,magnetic:true})"); await wait(500); assert.deepEqual(await spot(), was, 'a look'); await a.js("UI.look({skin:'notebook',colour:'',calm:false,magnetic:true})");
    for (const id of await a.js('Object.keys(BurrowUI.SKINS)')) {
      await settings(); await pick(id); await shot(a, `dialog-settings-${id}`); await save(); assert.equal(await skin(), id);
      for (const v of ['write', 'board', 'outline']) { await a.click(`[data-v=${v}]`); await shot(a, `${v}-${id}`); }
      await a.click('[data-a=export]'); await shot(a, `export-${id}`); await a.click('[data-a=write]');
    }
    await settings(); await pick('lilac'); await a.click('#s4 [aria-label=Rose]'); await a.click('[name=calm]'); await save(); await a.until("document.documentElement.classList.contains('bu-calm')");
    await saved(a); await a.close(); a = await open({ dir: a.dir }); await a.until("document.querySelector('#nt')"); assert.equal(await skin(), 'lilac'); assert.equal(await thread(), '#ff7a90'); assert.equal(await a.js("document.documentElement.classList.contains('bu-calm')"), true);
  },

  async 'inside another app: it says how the screens look, in the words of before and of now'(open) {
    const a = await open({ inside: true, skin: 'sunrise' }); await sample(a); await a.size(1180, 820); const html = (code) => a.js(`document.documentElement.${code}`);
    await a.until("document.documentElement.dataset.buSkin==='sunrise'"); assert.equal(await html("style.getPropertyValue('--bu-here-set')"), '#ff4fd8');
    const wear = async (look, css = '') => { picks(a, { look, css }); await wait(200); };
    for (const skin of [...await a.js('Object.keys(BurrowUI.SKINS)'), 'osrs']) {
      for (const look of [{ skin, wave: true, ripple: true, magnetic: false, colour: '#7dff6a' }, { skin, magnetic: true, colour: '', calm: true }]) {
        await wear(look, skin === 'osrs' ? ':root{--bu-page:#3e3529;--bu-ink:#ffffff}' : skin === 'glass' ? ':root{--bu-page:transparent;background:none}' : '');
        assert.equal(await html('dataset.buSkin'), skin === 'osrs' ? 'classic' : skin); if ('calm' in look) assert.equal(await html("classList.contains('bu-calm')"), look.calm); assert.equal(await html("style.getPropertyValue('--bu-here-set')"), look.colour); // Old School is not in the list: its colours come as css
        if (skin === 'osrs') assert.equal(await a.js('getComputedStyle(document.body).backgroundColor'), 'rgb(62, 53, 41)');
      }
      await shot(a, `inside-${skin}`);
    }
    await a.click('[data-a=settings]'); await a.until("document.querySelector('#s2')"); assert.equal(await a.js("!!document.querySelector('#s0,[name=colour],[name=calm],[name=updates],[data-v=check]')"), false); await shot(a, 'inside-settings'); await press(a, 'Save settings'); assert.equal(await html('dataset.buSkin'), 'classic');
  },

  async 'a pressed button keeps the focus, works once, and works again after a failure'(open) {
    const a = await open(); await sample(a); const on = () => a.js("document.activeElement.textContent||document.activeElement.id"), off = (sel) => a.js(`document.querySelector('${sel}').getAttribute('aria-disabled')==='true'`), count = () => scenes(a).join('').match(/\bGran\b/g).length, one = count();
    await a.click('[data-a=replace]'); await a.js("(()=>{for(const[i,v]of[['fr1','Gran'],['fr2','Gran Gran']]){const e=document.querySelector('#'+i);e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}))}})()"); await wait(250);
    // the copy that is kept first can't be made: nothing changes, and the button is ready again
    await saved(a); const keep = path.join(book(a), 'backups'); fs.renameSync(keep, `${keep}-away`); fs.writeFileSync(keep, ''); await a.click('#fr .bu-btn'); await a.until("document.querySelector('#toast')"); assert.equal(count(), one); assert.equal(await off('#fr .bu-btn'), false); assert.match(await on(), /^Replace/); fs.rmSync(keep); fs.renameSync(`${keep}-away`, keep);
    await a.js("(b=>{b.click();b.click();document.querySelector('#fr1').dispatchEvent(new Event('input',{bubbles:true}));setTimeout(()=>b.click(),0)})(document.querySelector('#fr .bu-btn'))"); await a.until("document.querySelector('#toast button')"); await wait(300); await saved(a); assert.equal(count(), one * 2, 'replaced once'); assert.match(await on(), /^Replace/);
    await a.click('#toast button', 'Undo'); await a.until("document.querySelector('#toast')?.textContent.includes('Put back')"); assert.match(await on(), /^Replace/, 'after Undo'); await saved(a); assert.equal(count(), one);
    for (const n of [1, 2]) await a.send('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', clickCount: n, ...await a.js("(r=>({x:r.x+9,y:r.y+9}))(document.querySelector('#fr .bu-btn').getBoundingClientRect())") }).then(() => a.js("(r=>({x:r.x+9,y:r.y+9}))(document.querySelector('#fr .bu-btn').getBoundingClientRect())")).then(p => a.send('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', clickCount: n, ...p })).then(() => wait(n === 1 ? 300 : 500));
    await saved(a); assert.equal(count(), one * 2, 'a double click replaces once');
    await a.click('[data-a=export]'); picks(a, { save: path.join(a.dir, 'nowhere', 'x.md') }); await a.click('[value=md]'); await a.js("document.querySelector('#toast')?.remove()"); await a.click('#export .bu-btn'); await a.until("document.querySelector('#toast')"); assert.equal(await off('#export .bu-btn'), false); assert.equal(await on(), 'Export');
    picks(a, { save: path.join(a.dir, 'x.md') }); await a.js("document.querySelector('#toast').remove()"); await a.click('#export .bu-btn'); await a.until("document.querySelector('#toast button')"); assert.equal(await on(), 'Export');
    await a.click('#toast button', 'Show it'); assert.equal(await on(), 'Export', 'after the message');
  },

  async 'find and replace: Enter replaces from the button only, and once however long it is held'(open) {
    const a = await open(); await sample(a); await a.size(1360, 860); await a.click('[data-a=replace]'); await a.js("(()=>{for(const[i,v]of[['fr1','Gran'],['fr2','Gran Gran']]){const e=document.querySelector('#'+i);e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}))}})()"); await wait(250);
    const count = () => scenes(a).join('').match(/\bGran\b/g).length, one = count(), got = {};
    const enter = async (held) => { const p = { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 }; for (let k = 0; k <= held; k++) { await a.send('Input.dispatchKeyEvent', { type: 'keyDown', text: '\r', autoRepeat: k > 0, ...p }); if (held) await wait(60); } await a.send('Input.dispatchKeyEvent', { type: 'keyUp', ...p }); await wait(700); await saved(a); };
    for (const at of ['[data-fr=caps]', '[data-fr=whole]', '[data-fr=notes]', '#fr1', '#fr2', '.bu-btn']) for (const held of [0, 12]) {
      const was = count(); await a.js(`document.querySelector('#fr ${at}').focus()`); await enter(held); got[`${at} ${held ? 'held' : 'once'}`] = Math.log2(count() / was);
      if (count() !== one) { await a.click('#toast button', 'Undo'); await wait(200); await saved(a); assert.equal(count(), one, `one Undo takes all of it back: ${at}`); }
    }
    assert.deepEqual(got, { '[data-fr=caps] once': 0, '[data-fr=caps] held': 0, '[data-fr=whole] once': 0, '[data-fr=whole] held': 0, '[data-fr=notes] once': 0, '[data-fr=notes] held': 0, '#fr1 once': 0, '#fr1 held': 0, '#fr2 once': 0, '#fr2 held': 0, '.bu-btn once': 1, '.bu-btn held': 1 }); return `replacements: ${JSON.stringify(got)}`;
  },

  async 'a new writer who is typing a title is not disturbed by news of a version'(open) {
    const dir = temp(); fs.mkdirSync(path.join(dir, 'settings')); fs.writeFileSync(path.join(dir, 'settings', 'settings.json'), '{"updates":true,"size":23,"font":"Georgia"}'); fs.writeFileSync(path.join(dir, 'picks.json'), JSON.stringify({ release: { version: '99.0.0', files: {} } }));
    const a = await open({ dir }); await a.until("document.querySelector('#nt')"); await a.click('#na'); await a.type('Ada Vole'); await a.click('#nt'); await a.type('The Long Burrow'); await a.key('Home'); for (let k = 0; k < 4; k++) await a.key('ArrowRight');
    await a.until("document.querySelector('[data-a=update]')", 12000); await a.type('Very ');
    assert.deepEqual(await a.js("[document.querySelector('#nt').value,document.querySelector('#na').value,document.activeElement.id]"), ['The Very Long Burrow', 'Ada Vole', 'nt']);
    await a.click('[data-c]', ''); assert.deepEqual(await a.js("[document.querySelector('#nt').value,!!document.activeElement.dataset.c]"), ['The Very Long Burrow', true]);
    await a.click('[data-a=create]'); await a.until("document.querySelector('#ed')"); assert.match(await a.js("(s=>s.fontSize+' '+s.fontFamily)(getComputedStyle(document.querySelector('#ed p')))"), /^23px "?Georgia/, 'the size and font someone chose');
  },

  async 'corkboard, outline and focus mode'(open) {
    const a = await open(); await sample(a); await a.size(1360, 860);
    const cards = (c) => a.js(`[...document.querySelectorAll('.cards')][${c}].querySelectorAll('.ic input').length`), names = () => a.js("[...document.querySelectorAll('.ic input')].map(e=>e.value)");
    // typing on the page, then straight to the board: nothing is lost, and undo is still there afterwards
    await a.click('#ed p'); await a.key('End', CTRL); await a.type(' Tail.'); await a.click('[data-v=board]'); await a.until("document.querySelector('.ic')"); await saved(a); assert.ok(scenes(a).some(t => t.includes(' Tail.')));
    await shot(a, 'board');
    // a card is the scene: its title and note
    await a.click('.ic input'); await a.key('End'); await a.type('!'); await a.click('.ic textarea'); await a.key('End', CTRL); await a.type(' Noted.'); await saved(a);
    const s0 = list(a).chapters[0].scenes[0]; assert.match(s0.title, /!$/); assert.match(s0.synopsis, / Noted\.$/); assert.equal(await a.js("document.querySelector('#tree [data-s] span').textContent"), s0.title);
    // move with the buttons, across chapters too, keeping the keyboard where it was
    const [one, two] = await names(); await a.click('.ic [data-mv="1"]'); assert.deepEqual((await names()).slice(0, 2), [two, one]); assert.equal(await a.js("document.activeElement.closest('.ic').querySelector('input').value"), one);
    const n0 = await cards(0), n1 = await cards(1); for (let k = 0; k < n0 - 1; k++) await a.key('Enter'); assert.deepEqual([await cards(0), await cards(1)], [n0 - 1, n1 + 1]);
    // drag it back in front of the first card
    await a.js(`(()=>{const r=[...document.querySelectorAll('.ic')],from=r.find(e=>e.querySelector('input').value===${JSON.stringify(one)}),to=r[0],dt=new DataTransfer(),b=to.getBoundingClientRect(),f=(t,e)=>t.dispatchEvent(new DragEvent(e,{bubbles:true,cancelable:true,dataTransfer:dt,clientX:b.left+2,clientY:b.bottom-2}));f(from,'dragstart');f(to,'dragover');f(to,'drop');f(from,'dragend')})()`);
    assert.equal((await names())[0], one); await saved(a); assert.equal(list(a).chapters[0].scenes[0].title, one);
    // a new card at the end of a chapter
    await a.click('.addc'); await a.until("document.activeElement.matches('.ic input')&&!document.activeElement.value"); await a.type('Fresh card'); await saved(a); assert.equal(list(a).chapters[0].scenes.at(-1).title, 'Fresh card');
    // outline
    await a.click('[data-v=outline]'); const rows = await a.js("[...document.querySelectorAll('#outline tbody tr')].map(r=>r.innerText)"); assert.equal(rows.length, 3 + scenes(a).length + 1); assert.match(rows.at(-1), /^Whole book/); await shot(a, 'outline');
    await a.click('#outline [data-s]', one); await a.until("document.querySelector('#ed .ProseMirror')"); assert.match(await text(a), /Tail\./); await a.key('z', CTRL); assert.doesNotMatch(await text(a), /Tail/);
    // focus: only the page, and words still save
    await a.click('#tools [data-a=focus]'); const seen = () => a.js("['#top','#binder','#tools','#panel','#stat','#stitle','#ed'].filter(s=>document.querySelector(s)?.offsetParent)"); assert.deepEqual(await seen(), ['#stitle', '#ed']); await a.type(' Quietly.'); await shot(a, 'focus');
    await a.key('Escape'); assert.ok((await seen()).includes('#top')); await saved(a); assert.ok(scenes(a).some(t => t.includes('Quietly.')));
    await a.key('f', CTRL | SHIFT); assert.deepEqual(await seen(), ['#stitle', '#ed']);
    // a failed save must show, even here
    const here = book(a); fs.renameSync(here, `${here}-away`); await a.type(' More.'); await a.until("document.querySelector('#stat .bad')?.offsetParent"); fs.renameSync(`${here}-away`, here); await a.until("!document.querySelector('#stat').offsetParent", 9000);
    await a.key('f', CTRL); assert.equal(await a.js('document.activeElement.id'), 'find'); a.expected = /./;
    await a.size(700, 800); await a.click('[data-v=board]'); assert.equal(await a.js("document.querySelector('#binder').hidden"), true); await shot(a, 'board-narrow'); await a.click('[data-v=outline]'); await shot(a, 'outline-narrow');
    // with a real mouse: editing a title selects text, and an untouched card drags by its title (last, as the drag is never dropped)
    await a.click('[data-v=board]'); await a.send('Input.setInterceptDrags', { enabled: true }); await a.js("window.drags=0;document.addEventListener('dragstart',()=>drags++);document.querySelectorAll('.ic input')[1].focus()");
    const pull = async () => { const [x, y] = await a.js("(()=>{const r=document.querySelectorAll('.ic input')[1].getBoundingClientRect();return[r.x+20,r.y+r.height/2]})()"), m = (type, dx, buttons) => a.send('Input.dispatchMouseEvent', { type, x: x + dx, y, button: 'left', buttons, clickCount: 1 }); await m('mousePressed', 0, 1); for (const d of [8, 20, 60]) await m('mouseMoved', d, 1); await m('mouseReleased', 60, 0); return a.js('drags'); };
    assert.equal(await pull(), 0); assert.ok(await a.js("(e=>e.selectionEnd>e.selectionStart)(document.activeElement)"), 'text is selected'); await a.js('document.activeElement.blur()'); assert.equal(await pull(), 1, 'the card drags');
  },

  async 'notes, pictures and split view'(open) {
    const a = await open(); await sample(a); await a.size(1360, 860); const at = (kind) => path.join(book(a), 'notes', kind), titles = () => a.js("[...document.querySelectorAll('#tree [data-n] span')].map(e=>e.textContent)");
    // a new person: name, Enter, text; saved as a file
    await a.click('[data-list=notes]'); assert.deepEqual((await titles()).slice(0, 3), ['Gran', 'June Pell', 'Teo']); await a.click('[data-new=people]'); await a.until("document.activeElement.id==='ntitle'"); await a.type('Mr. Dayton'); await a.key('Enter'); await a.type('Keeps the dam.'); await saved(a);
    const f = fs.readdirSync(at('people')).find(n => n.startsWith('mr-dayton-')); assert.equal(read(path.join(at('people'), f)), '# Mr. Dayton\n\nKeeps the dam.\n'); await shot(a, 'note');
    // file it elsewhere, delete it, undo
    await a.js("(()=>{const e=document.querySelector('#nkind');e.value='research';e.dispatchEvent(new Event('change',{bubbles:true}))})()"); await saved(a); assert.ok(fs.existsSync(path.join(at('research'), f)));
    await a.click('[data-a=deleteNote]'); await a.until("document.querySelector('#toast button')"); assert.ok(!(await titles()).includes('Mr. Dayton')); assert.ok(fs.existsSync(path.join(book(a), 'trash', f))); await a.click('#toast button', 'Undo'); await a.until("document.querySelector('#ntitle')?.value==='Mr. Dayton'");
    // a picture shows; a PDF opens outside
    await a.click('#tree [data-n]', 'Map of the town'); await a.until("document.querySelector('.note img')?.naturalWidth"); await shot(a, 'picture');
    const pdf = path.join(a.dir, 'Dam survey.pdf'); fs.writeFileSync(pdf, '%PDF-'); picks(a, { open: pdf }); await a.click('[data-a=addFile]'); await a.until("document.querySelector('#ntitle')?.value==='Dam survey'"); await a.click('[data-pdf]'); await wait(300); assert.match(read(path.join(a.dir, 'opened.txt')), /dam-survey-[a-z0-9]{6}\.pdf$/); await shot(a, 'pdf');
    // beside the draft: type in the note, then on the page, and both save
    await a.click('#tree [data-n]', 'June Pell'); await a.click('[data-a=besideThis]'); await a.click('#beside textarea'); await a.key('End', CTRL); await a.type(' Left-handed.'); await a.click('#ed p'); await a.key('End', CTRL); await a.type(' Tail.');
    assert.match(await a.js("document.querySelector('#beside textarea').value"), /Left-handed\.$/); await saved(a); assert.ok(scenes(a).some(t => t.includes(' Tail.'))); assert.match(read(path.join(at('people'), fs.readdirSync(at('people')).find(n => n.startsWith('june-pell-')))), /Left-handed\.\n$/); await shot(a, 'split');
    // another scene, read only; the one being written keeps up
    const pickIt = (t) => a.js(`(()=>{const e=document.querySelector('#bpick');e.value=[...e.options].find(o=>o.text===${JSON.stringify(t)}).value;e.dispatchEvent(new Event('change',{bubbles:true}))})()`);
    await pickIt('The house with the lamp'); assert.match(await a.js("document.querySelector('#beside .read').innerText"), /PELL/); assert.equal(await a.js("!!document.querySelector('#beside textarea,#beside [contenteditable]')"), false); await shot(a, 'split-scene');
    await pickIt('Eleven feet down'); await a.click('#ed'); await a.key('End', CTRL); await a.type(' Again.'); await a.until("document.querySelector('#beside .read').innerText.includes('Again.')");
    // wider with the keyboard and the mouse; focus hides it; Details takes its place
    const wide = () => a.js("document.querySelector('#beside').offsetWidth"), w0 = await wide(); await a.js("document.querySelector('#split').focus()"); await a.key('ArrowLeft'); assert.equal(await wide(), w0 + 24);
    const [x, y] = await a.js("(()=>{const r=document.querySelector('#split').getBoundingClientRect();return[r.x+6,r.y+200]})()"), m = (type, dx, buttons) => a.send('Input.dispatchMouseEvent', { type, x: x + dx, y, button: 'left', buttons, clickCount: 1 }); await m('mousePressed', 0, 1); await m('mouseMoved', 30, 1); await m('mouseMoved', 60, 1); await m('mouseReleased', 60, 0); assert.ok(await wide() < w0); await m('mouseMoved', -100, 0); assert.ok(await wide() < w0, 'let go');
    await a.key('f', CTRL | SHIFT); assert.equal(await a.js("!!document.querySelector('#beside').offsetParent"), false); await a.key('Escape'); await a.click('#tools [data-a=panel]'); assert.deepEqual(await a.js("[document.querySelector('#beside').hidden,document.querySelector('#panel').hidden]"), [true, false]);
    await a.click('#tools [data-a=split]'); await a.size(700, 800); await shot(a, 'split-narrow'); await a.click('#beside [data-a=split]'); await a.size(1360, 860);
    // both versions survive a change outside; everything is there after starting again
    if (await a.js("document.querySelector('#binder').hidden")) await a.click('[data-a=binder]'); await a.click('[data-list=notes]'); await a.click('#tree [data-n]', 'Teo'); const teo = path.join(at('people'), fs.readdirSync(at('people')).find(n => n.startsWith('teo-'))); fs.writeFileSync(teo, '# Teo\n\nThirteen.\n'); await a.click('#sheet textarea'); await a.key('End', CTRL); await a.type(' Tall.'); await a.until("[...document.querySelectorAll('#tree [data-n]')].some(e=>e.textContent.includes('Teo (changed outside)'))"); await saved(a);
    assert.match(read(teo), /Tall\.\n$/); const all = (await titles()).sort(); assert.equal(await a.close(), true); const b = await open({ dir: a.dir }); await b.until("document.querySelector('[data-b]')"); await b.click('[data-b]'); await b.until("document.querySelector('#ed p')"); await b.size(1360, 860); await b.click('[data-list=notes]'); assert.deepEqual((await b.js("[...document.querySelectorAll('#tree [data-n] span')].map(e=>e.textContent)")).sort(), all);
  },

  async 'find and replace across the book'(open) {
    const a = await open(); await sample(a); await a.size(1360, 860); const row = () => a.js("document.querySelectorAll('#hits input').length"), said = () => a.js("document.querySelector('#hits').innerText"), button = () => a.js("document.querySelector('#fr .bu-btn').textContent");
    await a.click('#ed p'); await a.key('End', CTRL); await a.type(' Gran’s spoon.'); await a.key('h', CTRL); assert.equal(await a.js('document.activeElement.id'), 'fr1'); assert.match(await said(), /Type a word/);
    const before = scenes(a).join('').match(/\bGran\b/g).length; await a.type('Gran'); await a.key('Enter'); await a.type('Nana'); await wait(300); const n = await row(); assert.ok(n > before); assert.equal(await button(), `Replace ${n}`); assert.match(await said(), /\(title\)/); assert.match(await said(), /\(what happens\)/); assert.match(await said(), /Notes, /); await shot(a, 'replace');
    await a.key('Enter'); assert.equal(await button(), `Replace ${n}`, 'Enter alone changes nothing'); assert.equal(await row(), n);
    await a.click('#hits input'); assert.equal(await button(), `Replace ${n - 1}`); const backups = () => fs.readdirSync(path.join(book(a), 'backups')).filter(f => /^\d/.test(f)).length, had = backups();
    await a.click('#fr .bu-btn'); await a.until("document.querySelector('#toast button')"); assert.equal(await row(), 1); await saved(a); assert.ok(backups() > had, 'a copy was kept first'); assert.ok(scenes(a).join('').includes('Nana’s spoon')); assert.ok(JSON.stringify(list(a)).includes('What Nana won’t say'));
    await a.click('#toast button', 'Undo'); await a.until("document.querySelectorAll('#hits input').length===" + n); await saved(a); assert.ok(!scenes(a).join('').includes('Nana')); assert.ok(!JSON.stringify(list(a)).includes('Nana'));
    // undo leaves later writing alone
    await a.click('#fr .bu-btn'); await a.until("document.querySelector('#toast button')"); await a.click('[data-v=write]'); await a.click('#ed'); await a.key('End', CTRL); await a.type(' Later.'); await a.click('#toast button', 'Undo'); await a.until("document.querySelector('#toast').textContent.includes('except')"); assert.match(await text(a), /Nana’s spoon\. Later\.$/); await saved(a); assert.ok(JSON.stringify(list(a)).includes('What Gran won’t say'));
    await a.click('[data-a=replace]'); await a.js("(()=>{const e=document.querySelector('#fr1');e.value='zzz';e.dispatchEvent(new Event('input',{bubbles:true}))})()"); await wait(200); assert.match(await said(), /isn’t in this book/); assert.equal(await a.js("document.querySelector('#fr .bu-btn').getAttribute('aria-disabled')"), 'true'); await a.click('#fr .bu-btn'); assert.equal(await a.js("document.querySelector('#toast')?.textContent.includes('Replaced')||false"), false);
    await a.size(700, 800); await shot(a, 'replace-narrow');
  },

  async 'files changed outside, a book open twice, and a folder that vanishes'(open) {
    const a = await open(); await newBook(a, 'Shared'); await a.type('mine'); await saved(a);
    const f = path.join(book(a), 'scenes', fs.readdirSync(path.join(book(a), 'scenes'))[0]);
    fs.writeFileSync(f, 'theirs\n'); await a.type(' more'); await a.until("document.querySelector('dialog[open]')"); await shot(a, 'conflict'); await press(a, 'Use the other version');
    await a.until("document.querySelector('#ed').innerText.trim()==='theirs'"); assert.ok(fs.readdirSync(path.join(book(a), 'snapshots', fs.readdirSync(path.join(book(a), 'snapshots'))[0])).length >= 1);
    await a.click('#ed'); await a.key('End', CTRL); await a.type(' ok'); await saved(a); assert.equal(read(f), 'theirs ok\n');
    const b = await open({ dir: temp(), docs: path.join(a.dir, 'docs') }); await b.until("document.querySelector('[data-b]')"); await b.click('[data-b]'); await b.until("document.querySelector('dialog[open]')?.innerText.includes('open somewhere else')"); await press(b, 'Leave it closed');
    const away = `${book(a)}-away`, here = book(a); fs.renameSync(here, away); await a.type(' offline'); await a.until("document.querySelector('#stat .bad')"); await shot(a, 'failed');
    fs.renameSync(away, here); await a.until("!document.querySelector('#stat .bad')&&document.querySelector('#stat .r').textContent==='Saved'", 9000); assert.equal(read(f), 'theirs ok offline\n');
    a.expected = /./; // the vanished folder is recorded as a problem on purpose
  },

  async 'export to Word, PDF, Markdown and ebook, and import, through the real file windows’ answers'(open) {
    const a = await open(); await sample(a); const out = path.join(a.dir, 'out'); fs.mkdirSync(out);
    for (const [k, ext] of [['word', 'docx'], ['pdf', 'pdf'], ['md', 'md'], ['epub', 'epub']]) for (const look of k === 'md' || k === 'epub' ? ['ms'] : ['ms', 'book']) {
      const file = path.join(out, `${look}.${ext}`); picks(a, { save: file });
      if (!(await a.js("!!document.querySelector('#export')"))) await a.click('[data-a=export]');
      await a.click(`[value=${k}]`); assert.equal(await a.js("document.querySelector('#looks').hidden"), k === 'md' || k === 'epub'); if (k === 'epub') await shot(a, 'export-ebook'); if (k === 'word' || k === 'pdf') await a.js(`(()=>{const e=document.querySelector('#look');e.value='${look}';e.dispatchEvent(new Event('change',{bubbles:true}))})()`);
      await a.click('#export .bu-btn'); for (let n = 0; n < 200 && !fs.existsSync(file); n++) await wait(50); await a.until("!document.querySelector('#export .bu-btn[aria-disabled=true]')", 15000);
    }
    assert.equal(fs.readFileSync(path.join(out, 'ms.pdf')).subarray(0, 5).toString(), '%PDF-'); assert.match(read(path.join(out, 'ms.md')), /^# Low Water\n\n## The steeple/);
    if (shots) for (const f of fs.readdirSync(out)) fs.copyFileSync(path.join(out, f), path.join(shots, f));
    await a.click('[data-a=books]'); await a.until("document.querySelector('[data-a=import]')"); picks(a, { open: path.join(out, 'ms.docx') }); await a.click('[data-a=import]'); await a.until("document.querySelector('#ed p')&&document.querySelector('#tree')");
    assert.deepEqual(await a.js("[...document.querySelectorAll('#tree h3 span')].map(e=>e.textContent)"), ['The steeple', 'Main Street', 'High water']); assert.equal(await a.js("document.querySelector('#ed em').textContent"), 'top');
    assert.equal(fs.readdirSync(a.books).length, 2);
    picks(a, {}); await a.click('[data-a=books]'); await a.until("document.querySelector('[data-a=import]')"); await a.click('[data-a=import]'); await wait(300); assert.equal(JSON.parse(read(path.join(a.dir, 'asked.json'))).defaultPath, out, 'starts in the folder used last');
  },

  async 'spelling marks a wrong word, suggests, and learns'(open) {
    const a = await open(); await newBook(a, 'Spell'); await a.type('The huose of Harroway stood.'); await wait(1200);
    const menuAt = async (word, w = a) => {
      const [x, y] = await w.js(`(()=>{const t=document.createTreeWalker(document.querySelector('#ed'),4);let n;while(n=t.nextNode()){const k=n.data.indexOf(${JSON.stringify(word)});if(k>=0){const r=document.createRange();r.setStart(n,k+2);r.setEnd(n,k+3);const b=r.getBoundingClientRect();return[b.x,b.y+b.height/2]}}})()`);
      const f = path.join(a.dir, 'menu.json'); fs.rmSync(f, { force: true });
      for (const type of ['mousePressed', 'mouseReleased']) await w.send('Input.dispatchMouseEvent', { type, x, y, button: 'right', clickCount: 1 });
      for (let k = 0; k < 60 && !fs.existsSync(f); k++) await wait(50); return JSON.parse(read(f));
    };
    await shot(a, 'spelling');
    assert.ok((await menuAt('huose')).includes('house')); const m = await menuAt('Harroway'); assert.ok(m.some(l => l?.startsWith('Add “Harroway”')), JSON.stringify(m));
    picks(a, { menu: 'Add “' }); await menuAt('Harroway'); await wait(1500); picks(a, {}); assert.ok(!(await menuAt('Harroway')).some(l => l?.startsWith('Add')), 'learned');
    picks(a, { menu: 'house' }); await menuAt('huose'); await a.until("document.querySelector('#ed').innerText.includes('The house of')");
    await a.js("document.querySelector('#ed .ProseMirror').focus()"); await a.key('End', 2); await a.type('\nA wrogn turn.'); await a.until("document.querySelector('#stat .r')?.textContent==='Saved'"); assert.equal(await a.close(), true);
    const b = await open({ dir: a.dir }); await b.until("document.querySelector('[data-b]')"); await b.click('[data-b]'); await b.until("document.querySelector('#ed .ProseMirror')?.innerText.includes('wrogn')"); await wait(1500); assert.ok((await menuAt('wrogn', b)).includes('wrong'), 'a book just opened shows its marks');
  },

  async 'an update saves the book, starts the installer once and closes the app; a bad download does neither'(open) {
    const a = await open(), name = 'Burrow-Writer-Setup-99.0.0.exe', sum = require('crypto').createHash('sha256').update('new version').digest('hex'), ran = path.join(a.dir, 'installed.json');
    const update = async () => { await a.click('[data-a=settings]'); await a.until("document.querySelector('[data-v=check]')"); await a.click('dialog .bu-head', 'Books folder'); await wait(450); await a.click('[data-v=check]'); await a.until("document.querySelector('#toast button')"); await a.click('#toast button', 'Update'); await a.until("document.querySelector('dialog[open]')?.textContent.includes('99.0.0')"); await shot(a, 'update'); await press(a, 'Update and restart'); };
    await newBook(a, 'Updated'); await a.click('#tip button', 'Skip');
    picks(a, { release: { version: '99.0.0', files: { [name]: 'tampered', [`${name}.sha256`]: `${sum}  ${name}` } } }); await update(); await a.until("document.querySelector('#toast')?.textContent.includes('checksum')"); assert.ok(!fs.existsSync(ran), 'a changed file never runs');
    picks(a, { release: { version: '99.0.0', files: { [name]: 'new version', [`${name}.sha256`]: `${sum}  ${name}` } } }); await a.click('#ed'); await a.type('Last words.'); await update();
    assert.equal(await Promise.race([a.gone.then(() => true), wait(8000).then(() => false)]), true, 'closes'); assert.deepEqual(JSON.parse(read(ran)), [name, '/S', 'new version']); assert.match(scenes(a)[0], /Last words\./);
  },

  async 'a screenplay: typing, notes, breaks, a force-quit, and the file it leaves'(open) {
    let a = await open(); await a.size(1360, 860); await newScript(a, 'Low Water', 'A screenplay'); const kind = () => a.js("document.querySelector('#kind').value"), kinds = () => a.js("[...document.querySelectorAll('#ed p')].map(p=>p.className.match(/l-(\\w+)/)[1])");
    assert.equal(await kind(), 'scene'); await a.type('ext. harrow lake - day\nJune wades out.'); await a.key('Tab'); await a.type('june\nEleven feet.'); await a.key('Tab'); await a.type('counting\nTwo inches.\nCUT TO:\nint. kitchen - night\nint'); await a.type('.');
    assert.deepEqual(await kinds(), ['scene', 'action', 'character', 'dialogue', 'paren', 'dialogue', 'transition', 'scene', 'scene']); assert.equal(await a.js("document.querySelectorAll('[role=listbox],datalist,#names').length"), 0, 'nothing is offered');
    await a.type(' lake house - later\nHe waits. [[too long?]]'); await saved(a); await shot(a, 'script');
    assert.equal(scenes(a)[0], 'EXT. HARROW LAKE - DAY\n\nJune wades out.\n\nJUNE\nEleven feet.\n(counting)\nTwo inches.\n\nCUT TO:\n\nINT. KITCHEN - NIGHT\n\nINT. LAKE HOUSE - LATER\n\nHe waits. [[too long?]]\n');
    assert.match(fs.readdirSync(path.join(book(a), 'scenes'))[0], /^script-\w{6}\.fountain$/); assert.equal(list(a).format, 2);
    // everything selected, then typed over, then undone
    await a.key('a', CTRL); await a.key('Enter'); await a.type('x'); await a.key('z', CTRL); await a.until("document.querySelectorAll('#ed p').length===10"); await a.key('End', CTRL); await a.type(' Nobody.'); await wait(3500); await a.kill();
    a = await open({ dir: a.dir }); await a.until("document.querySelector('[data-b]')"); await shot(a, 'script-shelf'); await a.click('[data-b]'); await a.until("document.querySelector('#ed p')"); assert.match(await text(a), /Nobody\./); await a.type(' More.'); assert.equal(await a.close(), true); assert.match(scenes(a)[0], /Nobody\. More\./);
  },

  async 'a script: board, title page, outline, find and replace, snapshots, backups and every export'(open) {
    const a = await open(), file = path.join(a.dir, 'Low Water.fountain'); fs.writeFileSync(file, FILM); picks(a, { open: file }); await a.size(1360, 860); await a.until("document.querySelector('[data-a=import]')"); await a.click('[data-a=import]'); await a.until("document.querySelector('#ed p')"); await a.until("document.querySelector('#toast')?.textContent.includes('a screenplay')");
    if (await a.js("document.querySelector('#panel').hidden")) await a.click('[data-a=panel]');
    const heads = () => a.js("[...document.querySelectorAll('#tree [data-p]')].map(e=>e.textContent.replace(/\\d+$/,''))"); assert.deepEqual(await heads(), ['Act one', 'LAKE - DAY', 'KITCHEN - NIGHT', 'Act two', 'The bell']); assert.equal(list(a).author, 'M. Quade');
    assert.ok(await a.js("document.querySelectorAll('.pb').length") >= 2, 'page breaks'); await a.click('#tree [data-p]', 'KITCHEN'); await shot(a, 'script-page'); await a.js("document.querySelectorAll('.pb')[1].scrollIntoView({block:'center'})"); await shot(a, 'script-break');
    await a.js("(e=>{e.value='3';e.dispatchEvent(new Event('change',{bubbles:true}))})(document.querySelector('#sst'))"); await a.click('#ssyn'); await a.key('End', CTRL); await a.type(' Good.'); await wait(400); assert.equal(await a.js("document.activeElement.id"), 'ssyn'); await saved(a); assert.match(scenes(a)[0], /= Dinner\. Good\.\n\n\[\[Stage: Done\]\]/);
    // the board: write a beat, move it with a button and by dragging, and undo it all on the page
    await a.click('[data-v=board]'); await a.click('[data-beat]'); await a.type('ext. dock - dusk'); await a.js("document.activeElement.closest('.ic').querySelector('textarea').focus()"); await a.type('They wait.'); await wait(400); await shot(a, 'script-board');
    assert.deepEqual(await heads(), ['Act one', 'LAKE - DAY', 'KITCHEN - NIGHT', 'DOCK - DUSK', 'Act two', 'The bell']); await a.js("[...document.querySelectorAll('.ic')][2].querySelector('[data-sw=\"1\"]').click()"); await wait(400); assert.deepEqual((await heads()).slice(3), ['Act two', 'DOCK - DUSK', 'The bell']);
    await a.js(`(()=>{const r=[...document.querySelectorAll('.ic')],from=r[2],to=r[0],dt=new DataTransfer(),b=to.getBoundingClientRect(),f=(t,e)=>t.dispatchEvent(new DragEvent(e,{bubbles:true,cancelable:true,dataTransfer:dt,clientX:b.left+2}));f(from,'dragstart');f(to,'dragover');f(to,'drop');f(from,'dragend')})()`); await wait(400); assert.deepEqual((await heads()).slice(0, 3), ['Act one', 'DOCK - DUSK', 'LAKE - DAY']); await saved(a); assert.match(scenes(a)[0], /^# Act one\n\nEXT\. DOCK - DUSK\n\n= They wait\.\n\nEXT\. LAKE/);
    await a.click('[data-v=outline]'); await shot(a, 'script-outline'); await a.click('#tree [data-v=title]'); await a.js("document.querySelector('[data-tp=source]').focus()"); await a.type('Based on her novel'); await shot(a, 'script-title'); await saved(a); assert.equal(list(a).source, 'Based on her novel');
    // find and replace, with undo
    await a.key('h', CTRL); await a.until("document.querySelector('#fr1')"); await a.type('Teo'); await a.click('#fr2'); await a.type('Leo'); await a.click('[data-fr=caps]'); await a.until("/Replace \\d+/.test(document.querySelector('#fr .bu-btn').textContent)"); await shot(a, 'script-replace'); const before = scenes(a)[0]; await a.click('#fr .bu-btn'); await a.until("document.querySelector('#toast button')"); await saved(a); assert.doesNotMatch(scenes(a)[0], /teo/i); assert.match(scenes(a)[0], /\nLEO\n/);
    await a.click('#toast button', 'Undo'); await a.until("document.querySelector('#toast')?.textContent.includes('Put back as it was')"); await saved(a); assert.equal(scenes(a)[0], before);
    // a snapshot, a change from outside, and going back
    await a.click('[data-v=write]'); await a.key('s', CTRL | SHIFT); await press(a, 'Take snapshot'); await a.until("document.querySelector('[data-compare]')"); await a.click('#ed'); await a.key('End', CTRL); await a.type(' CHANGED'); await a.click('[data-compare]'); await press(a, 'Go back to this snapshot'); await a.until("!document.querySelector('#ed').innerText.includes('CHANGED')"); await saved(a); assert.equal(scenes(a)[0], before);
    const f = path.join(book(a), 'scenes', fs.readdirSync(path.join(book(a), 'scenes'))[0]); fs.writeFileSync(f, 'INT. ELSEWHERE - DAY\n'); await a.click('#ed p'); await a.key('End', CTRL); await a.type('!'); await press(a, 'Use the other version'); await a.until("document.querySelector('#ed').innerText.includes('ELSEWHERE')||document.querySelector('#ed').innerText.includes('Elsewhere')");
    await a.click('[data-a=saved]'); await a.until("document.querySelector('dialog[open] [data-v]')"); await a.js("document.querySelector('dialog[open] [data-v]').click()"); await press(a, 'Go back'); await a.until("document.querySelectorAll('#tree [data-n0]').length>=3");
    // out: the PDF has the pages the screen counts
    const n = await a.js("+document.querySelector('#stat span').textContent.match(/of (\\d+)/)[1]"); await a.click('[data-a=export]'); await shot(a, 'script-export'); const got = path.join(a.dir, 'out'); picks(a, { save: got });
    const out = async (k) => { fs.rmSync(got, { force: true }); await a.js(`document.querySelector('[name=sf][value=${k}]').click()`); await a.click('#export .bu-big'); for (let i = 0; i < 100 && !(fs.existsSync(got) && fs.statSync(got).size); i++) await wait(100); await wait(200); return fs.readFileSync(got); };
    const pdf = (await out('pdf')).toString('latin1'); assert.equal(pdf.match(/\/Type\s*\/Page\b/g).length, n + 1, 'the title page and every page'); if (shots) fs.copyFileSync(got, path.join(shots, 'script.pdf'));
    assert.match((await out('fdx')).toString(), /<Paragraph Type="Scene Heading">/); assert.match((await out('fountain')).toString(), /^Title: LOW WATER\nCredit: Written by\nAuthor: M\. Quade/);
    // as a play instead
    await a.click('[data-a=write]'); await a.click('[data-a=aboutBook]'); await a.js("document.querySelector('#bk').value='stage'"); await press(a, 'Save'); await a.until("document.querySelector('#sheet.stage')"); await shot(a, 'script-stage'); await a.click('[data-a=export]'); assert.equal((await out('word')).subarray(0, 2).toString(), 'PK'); if (shots) fs.copyFileSync(got, path.join(shots, 'script.docx'));
    await a.click('[data-a=write]'); await a.size(420, 800); await shot(a, 'script-narrow');
  },

  async 'a 200 page script stays quick'(open) {
    const a = await open(), file = path.join(a.dir, 'Long.fountain'); fs.writeFileSync(file, Array.from({ length: 260 }, (_, i) => `INT. ROOM ${i} - DAY\n\nShe looks at the door for a long time, and then at the window.\n\n${'JUNE\nHow long has it been like this, and why did nobody say so?\n\nTEO\nA while.\n\n'.repeat(5)}`).join('')); picks(a, { open: file }); await a.until("document.querySelector('[data-a=import]')");
    const t0 = Date.now(); await a.click('[data-a=import]'); await a.until("document.querySelectorAll('#ed p').length>5000", 20000); const opened = Date.now() - t0;
    await a.key('End', CTRL); await a.js("(()=>{window.gaps=[];let l=performance.now();(function f(n){gaps.push(n-l);l=n;requestAnimationFrame(f)})(l)})()"); await a.type('Quick brown words. '.repeat(8)); await wait(1200); const worst = await a.js('Math.max(...gaps.slice(2))'), n = await a.js("document.querySelector('#stat span').textContent"); await saved(a);
    assert.ok(opened < 8000 && worst < 250, `opened ${opened}, worst frame ${worst}`); return `${n}, opens in ${opened} ms, slowest frame while typing ${Math.round(worst)} ms`;
  },

  async 'a school paper: typing, sources, citing, all three styles, check, export and coming back'(open) {
    const a = await open(); await a.size(1360, 860); await a.until("document.querySelector('#nt')"); await a.click('#kinds label', 'A school paper'); await shot(a, 'paper-start'); await a.click('#nt'); await a.type('Low water'); await a.click('#na'); await a.type('Ada Quill'); await a.click('[data-a=create]'); await a.until("document.querySelector('#ed .ProseMirror')");
    const set = (q, v, ev = 'change') => a.js(`(()=>{const e=document.querySelector('${q}');e.value=${JSON.stringify(v)};e.dispatchEvent(new Event('${ev}',{bubbles:true}))})()`), body = () => a.js("[...document.querySelectorAll('#ed .ProseMirror>*')].map(e=>e.innerText).join('|')"), shown = () => a.js("[...document.querySelectorAll('#ed .cite')].map(e=>e.textContent)");
    await a.type('The lake fell.'); assert.equal(await a.js("document.querySelector('#front').innerText.split('\\n')[0]"), 'Ada Quill');
    // a source by hand, with a quotation kept, then from a library file
    await a.click('#binder [data-a=addChapter]'); await a.until("document.querySelector('#sf-title')"); await a.click('#af0'); await a.type('Hilary'); await a.click('#al0'); await a.type('Mantel'); await a.click('#sf-title'); await a.type('Wolf hall'); await a.click('#sf-publisher'); await a.type('Picador'); await a.click('#sf-y'); await a.type('2010');
    assert.equal(await a.js("document.querySelector('#entry').innerHTML"), 'Mantel, Hilary. <em>Wolf Hall</em>. Picador, 2010.');
    await a.click('[data-keep=q]'); await a.type('the water kept its own books'); await a.click('#np0'); await a.type('p. 23');
    const ris = path.join(a.dir, 'c.ris'); fs.writeFileSync(ris, 'TY  - JOUR\nAU  - Lam, Mei\nTI  - Lakes in drought\nJO  - Water Studies\nVL  - 4\nIS  - 2\nPY  - 2020\nSP  - 11\nEP  - 19\nER  - \n'); picks(a, { open: ris }); await a.click('[data-ris]'); await a.until("document.querySelectorAll('.sr').length===2"); await a.click('[data-ris]'); await a.until("document.querySelector('#toast')?.innerText.includes('already')"); await shot(a, 'paper-sources');
    // put the quotation in, then cite by hand with the keyboard
    await a.click('.sr', 'Wolf'); await a.click('[data-put]'); await a.until("document.querySelector('#ed .cite')"); assert.equal(await body(), 'The lake fell. “the water kept its own books” (Mantel 23).');
    await a.type(' It rose again.'); await a.key('K', CTRL + SHIFT); await a.until("document.querySelector('#cshow')?.textContent"); await a.click('dialog .pickone label', 'Lam'); await a.click('#cp'); await a.type('12'); await shot(a, 'paper-cite'); assert.equal(await a.js("document.querySelector('#cshow').textContent"), '(Lam 12)'); await press(a, 'Put it in'); await a.until("document.querySelectorAll('#ed .cite').length===2");
    assert.equal(await body(), 'The lake fell. “the water kept its own books” (Mantel 23). It rose again (Lam 12).'); await saved(a);
    const [src] = list(a).sources, lam = list(a).sources[1].id; assert.equal(src.notes[0].t, 'the water kept its own books'); assert.equal(scenes(a)[0], `The lake fell. “the water kept its own books” [@${src.id}, p. 23]. It rose again [@${lam}, p. 12].\n`);
    // the other styles
    await set('#pstyle', 'apa'); assert.deepEqual(await shown(), ['(Mantel, 2010, p. 23)', '(Lam, 2020, p. 12)']); await shot(a, 'paper-apa'); await set('#pstyle', 'chicago'); assert.deepEqual(await shown(), ['.”1', '.2']); assert.match(await a.js("document.querySelector('#back').innerText"), /Mei Lam, “Lakes in Drought,”/); await shot(a, 'paper-chicago'); await set('#pstyle', 'mla');
    // changing one by clicking it, undo, and cut and paste keep it whole
    await a.click('#ed .cite'); await a.until("document.querySelector('#cp')"); await a.click('dialog .bu-check', 'already says'); await press(a, 'Change it'); await a.until("document.querySelector('#ed .cite').textContent==='(23)'"); await a.key('z', CTRL); assert.deepEqual((await shown())[0], '(Mantel 23)');
    await a.js("(()=>{const p=document.querySelector('#ed .ProseMirror'),s=getSelection();p.focus();s.selectAllChildren(p);})()"); await wait(80);
    const copied = await a.js("(()=>{const p=document.querySelector('#ed .ProseMirror'),d=new DataTransfer();p.dispatchEvent(new ClipboardEvent('cut',{bubbles:true,cancelable:true,clipboardData:d}));return [d.getData('text/html'),d.getData('text/plain')]})()"); assert.match(copied[1], /\(Mantel 23\)\. It rose again \(Lam 12\)/); assert.equal((await shown()).length, 0);
    await a.js(`(()=>{const p=document.querySelector('#ed .ProseMirror'),d=new DataTransfer();d.setData('text/html',${JSON.stringify(copied[0])});p.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:d}))})()`); assert.deepEqual(await shown(), ['(Mantel 23)', '(Lam 12)']);
    // a long quotation goes in on its own, even with the whole paper selected
    await a.click('#views [data-v=board]'); await a.click('.sr', 'Wolf'); await a.until("document.activeElement?.matches('.sr[aria-current=true]')"); await a.click('[data-keep=q]'); await a.js(`document.execCommand('insertText',false,${JSON.stringify('the water kept its own books and '.repeat(11))})`); await a.click('#views [data-v=write]'); await a.js("document.querySelector('#ed .ProseMirror').focus()"); await a.key('a', CTRL); await wait(80); await a.click('#views [data-v=board]'); await a.click('[data-put="1"]'); await a.until("document.querySelector('#ed blockquote .cite')"); await a.key('z', CTRL); await a.until("!document.querySelector('#ed blockquote')");
    // headings, find and replace, check
    await a.key('End', CTRL); await a.key('Enter'); await a.click('#binder [data-a=addScene]'); await a.type('What is left'); await a.key('Enter'); await a.type('He said “nobody ever moved the old bell”.'); await a.until("document.querySelector('#tree').innerText.includes('What is left')");
    await a.key('h', CTRL); await a.until("document.querySelector('#fr1')"); await a.type('rose'); await a.click('#fr2'); await a.type('climbed'); await a.until("document.querySelector('#hits b')"); await a.click('#fr .bu-btn'); await a.until("document.querySelector('#toast button')"); await a.click('#views [data-v=write]'); await a.until("document.querySelector('#ed .cite')"); assert.match(await body(), /climbed again \(Lam 12\)/);
    await a.click('#views [data-v=outline]'); await a.until("document.querySelector('#chk')"); const chk = await a.js("document.querySelector('#chk').innerText"); assert.match(chk, /A quotation with no citation/); assert.match(chk, /MLA 9 wants your teacher, the class and the due date/); assert.match(chk, /Opening; What is left/); await shot(a, 'paper-check');
    const out = path.join(a.dir, 'record.pdf'); picks(a, { save: out }); await a.click('[data-rec]'); await a.until("document.querySelector('#toast')?.innerText.includes('Saved record.pdf')"); assert.equal(fs.readFileSync(out).subarray(0, 5).toString(), '%PDF-'); if (shots) fs.copyFileSync(out, path.join(shots, 'record.pdf'));
    await a.click('#chk [data-det]'); await a.until("document.activeElement?.dataset.pi==='teacher'"); await a.type('Ms. Ortiz'); assert.match(await a.js("document.querySelector('#front').innerText"), /Ms\. Ortiz/); await shot(a, 'paper-mla');
    // removing a source offers it back
    await a.click('#views [data-v=board]'); await a.click('.sr', 'Lakes'); await a.click('[data-rms]'); await a.until("document.querySelectorAll('.sr').length===1"); await a.click('#toast button', 'Undo'); await a.until("document.querySelectorAll('.sr').length===2");
    // snapshot, close, open again
    await a.click('#views [data-v=write]'); await a.click('[data-a=snapshot]'); await press(a, 'Take snapshot'); await a.until("document.querySelector('[data-compare]')"); await a.click('[data-compare]'); await a.until("document.querySelector('.cmp')"); assert.equal(await a.js("document.querySelectorAll('.cmp .new').length"), 0); await press(a, 'Keep what I have'); await saved(a);
    const before = scenes(a)[0], log = list(a).log; assert.equal(log.length, 1); assert.ok(log[0].added >= 20 && log[0].sec > 0, JSON.stringify(log)); assert.equal(list(a).format, 3); assert.equal(await a.close(), true);
    const b = await open({ dir: a.dir }); await b.until("document.querySelector('[data-b]')"); await shot(b, 'paper-shelf'); await b.click('[data-b]'); await b.until("document.querySelectorAll('#ed .cite').length===2"); await b.type(' x'); await b.key('z', CTRL); await saved(b); assert.equal(scenes(b)[0], before);
    await b.size(390, 780); for (const v of ['write', 'board', 'outline']) { await b.click(`#views [data-v=${v}]`); await wait(200); await shot(b, `paper-phone-${v}`); }
  },

  async 'a long school paper: the preview, the page count and the PDF agree, and typing stays quick'(open) {
    const dir = temp(), root = path.join(dir, 'docs', 'Burrow Writer', 'Long'); fs.mkdirSync(path.join(root, 'scenes'), { recursive: true });
    const para = (k) => `The mud had cracked into plates, and the plates held${k % 2 ? ' [@mant, p. 4]' : ''}. June went first. She tested each one with her heel, “the way you test ice” [@lamm, p. ${k + 1}], and Teo stepped where she had stepped, counting under his breath as they went on. `.repeat(1 + k % 4).trim();
    const text = Array.from({ length: 70 }, (_, k) => `${k % 9 === 0 ? `# Part ${k / 9 + 1}\n\n` : ''}${k % 11 === 5 ? '> ' : ''}${para(k)}`).join('\n\n');
    fs.writeFileSync(path.join(root, 'scenes', 'paper-aaaaaa.md'), `${text}\n`); const at = (style) => JSON.stringify({ format: 3, kind: 'paper', title: 'Long', author: 'Ada Quill', due: '2027-01-04', paper: { style, teacher: 'Ms. O', course: 'English', school: 'HCC' }, sources: [{ id: 'mant', type: 'book', authors: [{ f: 'Hilary', l: 'Mantel' }], title: 'Wolf hall', publisher: 'Picador', y: '2010' }, { id: 'lamm', type: 'journal', authors: [{ f: 'Mei', l: 'Lam' }], title: 'Lakes in drought', inside: 'Water studies', vol: '4', no: '2', y: '2020', pages: '11-19', doi: '10.1000/xyz' }], chapters: [{ id: 'cccccc', title: 'Paper', scenes: [{ id: 'aaaaaa' }] }] });
    fs.writeFileSync(path.join(root, 'book.json'), at('mla'));
    const a = await open({ dir }); await a.size(1360, 860); await a.until("document.querySelector('[data-b]')"); await a.click('[data-b]'); await a.until("document.querySelectorAll('#ed .cite').length>50", 15000); await a.until("/\\d+ pages/.test(document.querySelector('#stat').innerText)"); const said = +/(\d+) pages/.exec(await a.js("document.querySelector('#stat').innerText"))[1];
    await a.js("(()=>{window.gaps=[];let l=performance.now();(function f(n){gaps.push(n-l);l=n;requestAnimationFrame(f)})(l)})()"); await a.type('Quick brown words. '.repeat(6)); const typing = await a.js('Math.max(...gaps.slice(2))'); await wait(2200); const counting = await a.js('Math.max(...gaps.slice(2))'); await a.key('z', CTRL); await a.key('z', CTRL); await a.key('z', CTRL);
    await a.click('[data-a=export]'); const seen = {};
    for (const st of ['mla', 'apa', 'chicago']) {
      await a.js(`(()=>{const e=document.querySelector('#xstyle');e.value='${st}';e.dispatchEvent(new Event('change',{bubbles:true}))})()`); await a.click('[value=pdf]'); const n = await a.js("document.querySelectorAll('#prev .pg').length"); seen[st] = n; if (st === 'mla') assert.equal(n, said, 'the bottom line counts the same');
      assert.deepEqual(await a.js("[...document.querySelectorAll('#prev .pg')].map((p,k)=>[k,p.querySelector('.bd').offsetHeight+p.querySelector('.fn').offsetHeight-p.querySelector('.in').clientHeight]).filter(x=>x[1]>9)"), [], 'nothing runs into the margin');
      const got = path.join(a.dir, `${st}.pdf`); picks(a, { save: got }); await a.click('#export .bu-btn'); await a.until(`document.querySelector('#toast')?.innerText.includes('${st}.pdf')`, 20000); assert.equal(fs.readFileSync(got).toString('latin1').match(/\/Type\s*\/Page\b/g).length, n, st); if (shots) fs.copyFileSync(got, path.join(shots, `paper-${st}.pdf`)); await shot(a, `paper-export-${st}`); if (shots) { await a.js("document.querySelectorAll('#prev .pg')[1].scrollIntoView()"); await a.size(1360, 1000); await shot(a, `paper-page2-${st}`); await a.size(1360, 860); }
      const doc = path.join(a.dir, `${st}.docx`); picks(a, { save: doc }); await a.click('[value=word]'); await a.click('#export .bu-btn'); await a.until(`document.querySelector('#toast')?.innerText.includes('${st}.docx')`); if (shots) fs.copyFileSync(doc, path.join(shots, `paper-${st}.docx`));
    }
    // text without spaces has to turn pages too
    for (const t of ['湖の水位は例年よりずっと低かった。'.repeat(200), 'x'.repeat(20000)]) assert.deepEqual(await a.js(`(()=>{const m=document.body.appendChild(document.createElement('div'));m.style.cssText='position:absolute;left:-9999px;font-size:16px';const n=BWPages.fill(m,BWEssay.layout({title:'T',author:'A',paper:{style:'mla'},sources:[]},${JSON.stringify(t)}),'letter'),over=[...m.querySelectorAll('.pg')].filter(p=>p.querySelector('.bd').offsetHeight>p.querySelector('.in').clientHeight+9).length;m.remove();return[n>3,over]})()`), [true, 0]);
    assert.ok(typing < 250, `slowest frame while typing ${typing}`); return `${JSON.stringify(seen)} pages, slowest frame while typing ${Math.round(typing)} ms, counting pages ${Math.round(counting)} ms`;
  },

  async 'a 150,000 word book stays quick'(open) {
    const dir = temp(), root = path.join(dir, 'docs', 'Burrow Writer', 'Big'); fs.mkdirSync(path.join(root, 'scenes'), { recursive: true });
    const para = 'The mud had cracked into plates, and the plates held. June went first. She tested each one with her heel, the way you test ice, and Teo stepped where she had stepped, counting under his breath as they went on.', id = (n) => `aa${String(n).padStart(4, '0')}`;
    const chapters = Array.from({ length: 50 }, (_, c) => ({ id: `cc${String(c).padStart(4, '0')}`, title: `Chapter ${c + 1}`, scenes: [0, 1].map(k => ({ id: id(c * 2 + k), title: `Scene ${c * 2 + k + 1}` })) }));
    for (const s of chapters.flatMap(c => c.scenes)) fs.writeFileSync(path.join(root, 'scenes', `scene-${s.id}.md`), `${Array(38).fill(para).join('\n\n')}\n`);
    fs.writeFileSync(path.join(root, 'book.json'), JSON.stringify({ format: 1, title: 'Big', chapters }));
    const a = await open({ dir }); await a.until("document.querySelector('[data-b]')"); const t0 = Date.now(); await a.click('[data-b]'); await a.until("document.querySelector('#ed p')", 15000); const opened = Date.now() - t0;
    await a.js("(()=>{window.gaps=[];let l=performance.now();(function f(n){gaps.push(n-l);l=n;requestAnimationFrame(f)})(l)})()"); await a.type('Quick brown words. '.repeat(8)); await wait(1200);
    const worst = await a.js('Math.max(...gaps.slice(2))'); await a.js("document.querySelector('#find').focus()"); const t1 = Date.now(); await a.type('breath'); const find = Date.now() - t1; await saved(a);
    await a.click('[data-a=replace]'); const t2 = Date.now(); await a.type('the'); await a.until("document.querySelector('#hits b')"); const all = Date.now() - t2; await a.type('n'); await a.key('Backspace'); await a.click('#fr2'); await a.type('ye'); await wait(400); const t3 = Date.now(); await a.click('#fr .bu-btn'); await a.until("document.querySelector('#toast button')", 20000); const swapped = Date.now() - t3;
    const words = await a.js("document.querySelectorAll('#tree small').length"); assert.equal(words, 150);
    assert.ok(opened < 5000 && worst < 250, `opened ${opened}, worst frame ${worst}`); return `opens in ${opened} ms, slowest frame while typing ${Math.round(worst)} ms, find ${find} ms, replace: search ${all} ms, change ${swapped} ms`;
  },
};

async function run(name) {
  const made = []; const open = async (o = {}) => { const a = await start({ shell: true, inside: INSIDE, ...o }); made.push(a); return a; };
  try {
    const r = await Promise.race([checks[name](open), wait(90e3).then(() => { throw new Error('Took longer than 90 s'); })]);
    for (const a of made) { if (!a.expected) assert.deepEqual(a.errors, [], 'no errors in the window'); }
    console.log(`ok    ${name}${typeof r === 'string' ? ` (${r})` : ''}`); return true;
  } catch (e) { console.log(`FAIL  ${name}\n      ${e.stack.split('\n').slice(0, 6).join('\n      ')}`); if (shots && made.at(-1)) await made.at(-1).shot(path.join(shots, 'FAIL.png')).catch(() => {}); return false; } finally { for (const a of made) if (a.child.exitCode === null) a.child.kill(); }
}
(async () => {
  const only = process.argv[3], todo = Object.keys(checks).filter(n => (!only || n.includes(only)) && !(INSIDE && /^(looks|an update|a new writer)/.test(n))); let ok = true; // inside, the other app has those
  await Promise.all([1, 2, 3].map(async () => { while (todo.length) ok = await run(todo.shift()) && ok; }));
  process.exit(ok ? 0 : 1);
})();
