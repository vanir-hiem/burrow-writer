'use strict';
// The screens: the shelf (first run and all books), the writing page, the corkboard, the outline, notes, find and replace, and export.
// A script's own screens are in scriptview.js, a school paper's in paperview.js. Talks to the outside only through window.host, so another app can show the same screens.
(function () {
  const { esc, ask, toast, look } = window.UI, MD = window.BWMarkdown, MS = window.BWManuscript, RP = window.BWReplace, SC = window.BWScript, ES = window.BWEssay, host = window.host;
  const $ = (s) => document.querySelector(s), num = (n) => Math.round(n).toLocaleString();
  const STAGES = ['To write', 'First draft', 'Revised', 'Done'];
  const COLOURS = [['#22252d', 'Black'], ['#233a80', 'Blue'], ['#a3293d', 'Red'], ['#1f6b52', 'Green']];
  // A script is punched pages between card covers, held by two brass fasteners. These are its card colours.
  const STOCK = [['#f4f1e6', 'White'], ['#bcd3e6', 'Blue'], ['#f3dc8e', 'Yellow'], ['#eebfc4', 'Pink']];
  // A school paper is stapled inside a clear folder. These are its spine.
  const FOLDERS = [['#1f6b52', 'Green'], ['#233a80', 'Blue'], ['#a02c2c', 'Red'], ['#26282e', 'Black']];
  const coloursOf = (kind) => (kind === 'paper' ? FOLDERS : kind ? STOCK : COLOURS), thing = (kind) => (kind === 'paper' ? 'paper' : kind ? 'script' : 'book');
  const WHAT = { '': ['A novel', 'Novel', 'Untitled novel'], screen: ['A screenplay', 'Screenplay', 'Untitled script'], stage: ['A stage play', 'Stage play', 'Untitled play'], paper: ['A school paper', 'School paper', 'Untitled paper'] };
  const STACK = { Literata: 'Literata,Georgia,serif', Georgia: 'Georgia,serif', 'Times New Roman': '"Times New Roman",Times,serif', 'Atkinson Hyperlegible': '"Atkinson Hyperlegible",Verdana,sans-serif', 'Courier New': '"Courier New",monospace' };
  const THREADS = [['', 'The look’s own'], ['#ff4fd8', 'Pink'], ['#ffb347', 'Amber'], ['#7dff6a', 'Lime'], ['#c78bff', 'Violet'], ['#ff7a90', 'Rose']];
  const SAMPLE = 'Low Water';

  let shelf = { books: [], settings: {}, version: '', latest: null };
  let S = null; // the open book: { id, book, texts, notes, counts, sel, states, stale, note, beside, pics }. A script's or paper's text is its one scene, and pm its page
  let view = 'shelf', editor = null, query = '', tip = 0, focus = false;
  const inBook = () => ['write', 'board', 'outline', 'note', 'replace', 'title'].includes(view), isScript = () => !!S?.book.kind, isPaper = () => S?.book.kind === 'paper'; // isScript: one long page, so a paper too
  const show = { binder: innerWidth > 900, panel: innerWidth > 1300, tab: 'scene', list: 'scenes' };
  const out = { format: 'word', look: 'ms', skip: [] };
  const blank = () => ({ title: '', color: COLOURS[2][0], kind: '' });
  let draft = blank();

  const day = (t = new Date()) => `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
  const midnight = (d) => new Date(`${d}T00:00`).getTime();
  const daysUntil = (d) => Math.round((midnight(d) - midnight(day())) / 864e5);
  function when(ms) {
    const d = new Date(ms), ago = -daysUntil(day(d)), time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    return `${ago === 0 ? 'Today' : ago === 1 ? 'Yesterday' : d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })}, ${time}`;
  }
  const countOf = (md) => (isPaper() ? ES : MD).count(md);
  const scenes = () => S.book.chapters.flatMap(c => c.scenes);
  const cur = () => scenes().find(s => s.id === S.sel);
  const place = (sid) => { for (const c of S.book.chapters) { const k = c.scenes.findIndex(s => s.id === sid); if (k >= 0) return [c, k]; } return null; };
  const total = (list) => list.reduce((n, s) => n + (S.counts[s.id] || 0), 0);
  const name = (s) => s.title || (isScript() ? S.book.title : 'Untitled scene');
  const fail = (e) => toast(e.message);
  const sv = () => (isPaper() ? PAPER : SCRIPT); // the screens of a book that is one long page

  // ---- saving: whatever changed goes to disk under a second after a pause, and at least every 3 seconds ----
  const dirty = new Set(), dirtyNotes = new Set();
  let bookDirty = false, saving = Promise.resolve(true), timer, since = 0, state = 'Saved', asking = false;

  function changed(sid) { if (sid) dirty.add(sid); else bookDirty = true; soon(); }
  function noteChanged(nid) { dirtyNotes.add(nid); soon(); }
  function soon() {
    since = since || Date.now(); clearTimeout(timer);
    timer = setTimeout(save, Math.max(0, Math.min(800, since + 3000 - Date.now())));
    if (state !== 'failed') { state = 'Saving…'; drawState(); }
  }
  function save() { clearTimeout(timer); saving = saving.then(write); return saving; }
  // Resolves to true once everything is on disk.
  async function write() {
    if (!S) return true;
    if (asking) return false;
    tally(); since = 0;
    const { id } = S;
    try {
      for (const sid of [...dirty]) {
        dirty.delete(sid);
        try {
          const r = await host.invoke('saveScene', { id, sid, md: S.texts[sid] });
          if (r.conflict) { asking = true; settleScene(id, sid); return false; }
        } catch (e) { dirty.add(sid); throw e; }
      }
      await writeNotes(id);
      if (bookDirty) {
        bookDirty = false;
        try {
          const r = await host.invoke('saveBook', { id, book: S.book });
          if (r.conflict) { asking = true; settleBook(id); return false; }
        } catch (e) { bookDirty = true; throw e; }
      }
      if (!dirty.size && !dirtyNotes.size && !bookDirty) state = 'Saved';
      drawState(); return true;
    } catch (e) {
      state = 'failed'; S.why = e.message; drawState();
      clearTimeout(timer); timer = setTimeout(save, 3000);
      return false;
    }
  }
  async function writeNotes(id) {
    for (const nid of [...dirtyNotes]) {
      dirtyNotes.delete(nid); const n = noteOf(nid); if (!n) continue;
      try {
        const { other } = await host.invoke('saveNote', { id, nid, note: { kind: n.kind, title: n.title, text: n.text } });
        if (other) { S.notes.push(other); drawTree(); toast(`“${noteName(n)}” was also changed outside Burrow Writer. That version is in your notes too.`); }
      } catch (e) { dirtyNotes.add(nid); throw e; }
    }
  }
  async function settleScene(id, sid) {
    const s = scenes().find(x => x.id === sid);
    const r = await ask({ title: `“${s ? name(s) : 'This scene'}” changed outside Burrow Writer`, body: '<p>Another program, or another computer sharing this folder, changed the file while you had it open. Pick the version to carry on with. The other one is kept under Snapshots.</p>', actions: [['mine', 'Keep what’s on my screen'], ['theirs', 'Use the other version']] });
    try {
      tally();
      if (r.action === 'theirs') { await host.invoke('snapshot', { id, sid, md: S.texts[sid], name: 'Written in Burrow Writer' }); setText(sid, (await host.invoke('takeTheirs', { id, sid })).text); } else await host.invoke('saveScene', { id, sid, md: S.texts[sid], keepMine: true });
    } catch (e) { dirty.add(sid); fail(e); }
    asking = false; drawPanel(); changed();
  }
  async function settleBook(id) {
    const r = await ask(isPaper() ? { title: 'This paper’s sources or details changed outside Burrow Writer', body: '<p>Another program or another computer changed them. The text of your paper is safe either way.</p>', actions: [['mine', 'Keep what’s on my screen'], ['theirs', 'Load the other version']] }
      : { title: 'This book changed outside Burrow Writer', body: '<p>Its chapter list was changed by another program or another computer. No writing is lost either way.</p>', actions: [['mine', 'Keep the list on my screen'], ['theirs', 'Load the other list']] });
    try {
      if (r.action === 'theirs') {
        tally();
        for (const sid of dirty) await host.invoke('saveScene', { id, sid, md: S.texts[sid], keepMine: true });
        await writeNotes(id);
        load(await host.invoke('open', { id, force: true }));
      } else await host.invoke('saveBook', { id, book: S.book, keepMine: true });
    } catch (e) { bookDirty = true; fail(e); }
    asking = false; changed();
  }

  // Bring texts, word counts and today's total up to date with the page.
  let counting = null;
  function tally() {
    clearTimeout(counting); counting = null;
    if (!S?.stale) return; const sid = isScript() ? S.sel : editor?.current(); if (!sid) return; // a script also changes on its beat board
    S.stale = false; S.texts[sid] = isScript() ? sv().text() : editor.markdown();
    const n = countOf(S.texts[sid]), d = day(), was = S.counts[sid] || 0;
    if (n !== was) { S.counts[sid] = n; S.book.days[d] = Math.max(0, (S.book.days[d] || 0) + n - was); bookDirty = true; }
    const s = cur();
    if (s && !s.stage && n) { s.stage = 1; bookDirty = true; drawPanel(); }
    if (isScript() && show.tab === 'scene' && !$('#panel').contains(document.activeElement)) drawPanel();
    drawTree(); drawStat(); if (S.beside === sid) drawBeside();
  }
  function typed(sid) { S.stale = true; changed(sid); counting = counting || setTimeout(tally, 250); }
  function setText(sid, md) {
    S.texts[sid] = md; S.counts[sid] = countOf(md);
    if (isScript()) { S.stale = false; sv().reset(); if (!editor && inBook()) draw(); } else if (S.sel === sid && view === 'write') { S.stale = false; editor.replace(sid, md); } else S.states.delete(sid);
    drawTree(); drawStat(); if (S.beside === sid) drawBeside();
  }

  // ---- opening and closing books ----
  function load(r) {
    S = { id: r.id, book: r.book, texts: r.texts, notes: r.notes, counts: {}, states: new Map(), stale: false, note: null, beside: null, pics: {} };
    for (const [k, t] of Object.entries(r.texts)) S.counts[k] = countOf(t);
    S.sel = r.texts[r.book.last] !== undefined ? r.book.last : scenes()[0].id;
    query = ''; $('#find').value = ''; out.skip = []; view = 'write'; show.list = 'scenes'; Object.assign(fr, { find: '', to: '' });
    state = 'Saved'; dirty.clear(); dirtyNotes.clear(); bookDirty = false; editor = null; draw();
    if (r.notices?.length) ask({ title: 'Something needed fixing', body: r.notices.map(n => `<p>${esc(n)}</p>`).join(''), actions: [['ok', 'Got it']] });
  }
  async function openBook(id, isNew) {
    let r = await host.invoke('open', { id });
    if (r.locked) {
      const a = await ask({ title: 'This book is open somewhere else', body: `<p>It looks open on ${esc(r.computer || 'another computer')}. Writing in two places at once can leave you with two versions of a scene. Close it there first if you can.</p>`, actions: [['', 'Leave it closed'], ['open', 'Open it anyway']] });
      if (a.action !== 'open') return;
      r = await host.invoke('open', { id, force: true });
    }
    tip = isNew && !r.book.kind && !shelf.settings.tipsDone ? 1 : 0; load(r);
    if (isNew) editor.focus(); else editor.toEnd();
  }
  async function leaveBook() {
    if (!(await save())) { toast(asking ? 'Pick a version first.' : 'Your last changes aren’t saved yet, so the book stays open.'); return; }
    shelf = await host.invoke('close', { id: S.id }); S = null; editor = null; view = 'shelf'; draw();
  }

  // ---- drawing ----
  const cover = (c, inner = '', kind = '') => `<span class="cover${kind === 'paper' ? ' folder' : kind && ' stock'}" data-bu-object style="--c:${esc(c)}">${inner}</span>`;
  function draw() {
    document.title = S ? `${S.book.title} – Burrow Writer` : 'Burrow Writer';
    drawTop(); $('#binder').hidden = !inBook() || !show.binder; setFocus(false);
    if (inBook()) drawTree();
    if (isScript() && view === 'write') { editor = sv().drawPage(); type(); drawStat(); marks(); } else if (isScript() && ['board', 'outline', 'title', 'export'].includes(view)) sv().draw(); else if (view === 'write') drawWrite(); else if (view === 'note') drawNote(); else if (view === 'replace') drawReplace(); else if (inBook()) drawPlan(); else if (view === 'export') drawExport(); else drawShelf();
    $('#first,#outline,#export,#fr,#srcs,#chk')?.classList.add('bu-page'); // pages rise in, except where someone writes
    drawPanel(); drawBeside();
  }
  function drawTop() {
    const t = $('#top'), on = inBook(); t.hidden = !S; if (!S) return;
    for (const e of t.querySelectorAll('[data-book]')) e.hidden = !on;
    t.querySelector('[data-a=write]').hidden = on; t.querySelector('[data-a=binder]').setAttribute('aria-pressed', show.binder); t.querySelector('.name').textContent = S.book.title;
    const put = (q, book, script, paper) => { $(q).textContent = isPaper() ? paper : isScript() ? script : book; };
    put('#views [data-v=board]', 'Corkboard', 'Beat board', 'Sources'); put('#views [data-v=outline]', 'Outline', 'Outline', 'Check'); put('#top [data-a=binder]', 'Chapters', 'Scenes', 'Headings'); put('#listing [data-list=scenes]', 'Scenes', 'Scenes', 'Paper');
    put('#binder [data-a=addScene]', 'Add scene', 'Add scene', 'Add heading'); put('#binder [data-a=addChapter]', 'Add chapter', 'Add act', 'Add source'); put('#panel [data-tab=scene]', 'This scene', 'This scene', 'This paper');
    for (const b of t.querySelectorAll('[data-v]')) b.setAttribute('aria-current', b.dataset.v === view);
    t.querySelector('[data-a=export]').className = view === 'replace' ? 'bu-btn2' : 'bu-btn'; // there, Replace is the page's one filled button
  }
  const plainCache = new Map(); // scene id -> [markdown, plain text], so searching doesn't re-read every scene per key
  function plain(sid) {
    const md = S.texts[sid], c = plainCache.get(sid); if (c && c[0] === md) return c[1];
    const t = MD.parse(md).map(MD.text).join('\n'); plainCache.set(sid, [md, t]); return t;
  }
  function drawTree() {
    if (!S) return;
    const t = $('#tree'), on = document.activeElement?.closest?.('#tree [data-s],#tree [data-n],#tree [data-p]')?.dataset, at = on?.s || on?.n || on?.p, isNotes = show.list === 'notes';
    for (const b of document.querySelectorAll('#listing button')) b.setAttribute('aria-current', b.dataset.list === show.list);
    $('#binder footer').hidden = isNotes; $('#find').placeholder = isNotes ? 'Find in your notes' : isScript() ? `Find in the ${thing(S.book.kind)}` : 'Find in the whole book'; $('#find').setAttribute('aria-label', $('#find').placeholder);
    t.innerHTML = isNotes ? drawNotes() : isScript() ? sv().tree() : sceneList();
    if (at) t.querySelector(`[data-s="${at}"],[data-n="${at}"],[data-p="${at}"]`)?.focus();
  }
  function sceneList() {
    const q = query.toLowerCase(); let hits = 0;
    const row = (s) => `<button class="bu-tab" draggable="true" data-s="${s.id}" aria-current="${s.id === S.sel}" title="Drag to move, or press Alt with the up and down arrows"><span>${esc(name(s))}</span><small>${num(S.counts[s.id] || 0)}</small></button>`;
    const html = S.book.chapters.map(c => {
      const list = c.scenes.filter(s => !q || `${s.title}\n${s.synopsis}\n${plain(s.id)}`.toLowerCase().includes(q)); hits += list.length;
      return q && !list.length ? '' : `<h3 data-ch="${c.id}"><button data-chapter="${c.id}" title="Rename or move this chapter"><span>${esc(c.title)}</span></button><small>${num(total(c.scenes))}</small></h3>${list.map(row).join('')}`;
    }).join('');
    return hits || !q ? html : '<p>Nothing in this book matches. Try a shorter word.</p>';
  }

  const TIPS = ['Just type. Your words save themselves as you go.', 'Give each scene a title. Drag scenes in the list, or on the corkboard, to change their order.', 'Before a big rewrite, take a snapshot. You can always go back.'];
  function drawWrite() {
    const s = cur();
    $('#view').innerHTML = `${tip ? `<div id="tip"><p>${TIPS[tip - 1]}</p><button class="bu-btn2" data-a="tip">Next tip</button><button class="bu-btn3" data-a="noTips">Skip</button></div>` : ''}
<div id="tools" role="toolbar" aria-label="Formatting">
<button class="bu-btn3 bu-sq" data-x="bold" aria-label="Bold" title="Bold (Ctrl+B)"><b>B</b></button><button class="bu-btn3 bu-sq" data-x="italic" aria-label="Italic" title="Italic (Ctrl+I)"><i>I</i></button>
<button class="bu-btn3" data-x="heading" title="Turn this line into a heading, or back">Heading</button><button class="bu-btn3" data-x="sceneBreak" title="Ctrl+Enter, or type *** and press Enter">Scene break</button>
<button class="bu-btn3" data-x="undo" title="Ctrl+Z">Undo</button><button class="bu-btn3" data-x="redo" title="Ctrl+Y">Redo</button><span class="sp"></span>
<button class="bu-btn3" data-a="smaller" aria-label="Smaller text">A−</button><button class="bu-btn3" data-a="bigger" aria-label="Larger text">A+</button>
<button class="bu-btn3" data-a="snapshot" title="Ctrl+Shift+S">Take snapshot</button><button class="bu-btn3" data-a="focus" title="Hide everything but the page (Ctrl+Shift+F)">Focus</button><button class="bu-btn3" data-a="split" aria-pressed="false" title="Show a note, a picture or another scene beside the page">Split view</button><button class="bu-btn3" data-a="panel" aria-pressed="${show.panel}">Details</button></div>
<div id="paper" data-bu-still><div id="sheet"><input id="stitle" aria-label="Scene title" placeholder="Untitled scene" maxlength="200" value="${esc(s.title)}"><div id="ed"></div></div></div><div id="stat"></div>`;
    editor = window.BWEditor.createEditor($('#ed'), { states: S.states, onChange: typed, onSelect: marks });
    type(); editor.show(s.id, S.texts[s.id]); drawStat();
  }
  // The corkboard and the outline: the same scenes as the list, seen as cards or as a table.
  function drawPlan() {
    const at = $('#board,#outline')?.scrollTop || 0;
    const card = (s) => `<article class="ic" data-bu-object draggable="true" data-s="${s.id}"><input data-title="${s.id}" aria-label="Scene title" placeholder="Untitled scene" maxlength="200" value="${esc(s.title)}"><textarea data-syn="${s.id}" aria-label="What happens" placeholder="What happens?" maxlength="5000">${esc(s.synopsis)}</textarea>
<footer><span>${STAGES[s.stage]}</span><button class="bu-btn3" data-mv="-1" title="Move earlier">Earlier</button><button class="bu-btn3" data-mv="1" title="Move later">Later</button><button class="bu-btn2" data-s="${s.id}">Open</button></footer></article>`;
    const row = (s) => `<tr><td><button class="lk" data-s="${s.id}">${esc(name(s))}</button></td><td>${esc(s.synopsis)}</td><td><span class="bu-state" data-s="${['off', '', 'ok', 'ok'][s.stage]}">${STAGES[s.stage]}</span></td><td data-num>${num(S.counts[s.id] || 0)}</td></tr>`;
    const sum = (t, list) => `<tr class="ch"><td>${esc(t)}</td><td></td><td></td><td data-num>${num(total(list))}</td></tr>`;
    $('#view').innerHTML = `${view === 'board'
      ? `<div id="board" data-bu-still>${S.book.chapters.map(c => `<h2>${esc(c.title)}</h2><div class="cards">${c.scenes.map(card).join('')}<button class="addc bu-btn3" data-add="${c.id}">Add a card</button></div>`).join('')}</div>`
      : `<div id="outline" tabindex="0"><table class="bu-table"><thead><tr><th>Scene</th><th>What happens</th><th>Stage</th><th data-num>Words</th></tr></thead><tbody>${S.book.chapters.map(c => sum(c.title, c.scenes) + c.scenes.map(row).join('')).join('')}${sum('Whole book', scenes())}</tbody></table></div>`}<div id="stat"></div>`;
    $('#board,#outline').scrollTop = at; drawStat();
  }
  function moved() { changed(); drawTree(); if (view === 'board' || view === 'outline') drawPlan(); }
  function setFocus(on) { focus = on; $('#app').classList.toggle('focus', on); $('#unfocus').hidden = !on; }
  function type() {
    if (!editor || view !== 'write') return;
    const s = shelf.settings; const p = $('#sheet').style; p.setProperty('--type', STACK[s.font]); p.setProperty('--fs', `${s.size}px`); editor.spelling(s.spelling);
  }
  function marks() { for (const k of ['bold', 'italic']) $(`#tools [data-x=${k}]`)?.setAttribute('aria-pressed', !!editor?.active(k)); }
  function drawStat() {
    const e = $('#stat'); if (!e || !S) return;
    if (isScript()) { e.innerHTML = sv().stat(); drawState(); return; }
    const t = S.book.days[day()] || 0, g = S.book.goal;
    e.innerHTML = `<span>${view === 'write' ? `${num(S.counts[S.sel] || 0)} words in this scene` : `${num(total(scenes()))} words in the book`}</span><button class="goal" data-a="goals"><span class="bu-meter"><i style="width:${Math.min(100, t / g * 100)}%"></i></span>${t >= g ? `Today’s goal met: ${num(t)} words` : `${num(t)} of ${num(g)} words today`}</button><button class="r" data-a="saved"></button>`;
    drawState();
  }
  function drawState() { const b = $('#stat .r'); if (b) { b.textContent = state === 'failed' ? 'Not saved. Trying again…' : state; for (const c of ['bad', 'bu-state']) b.classList.toggle(c, state === 'failed'); if (state === 'failed') b.dataset.s = 'bad'; else delete b.dataset.s; } }

  async function drawPanel() {
    const e = $('#panel'); e.hidden = !(S && view === 'write' && show.panel); if (e.hidden) return;
    const s = cur(), put = (html) => { for (const b of e.querySelectorAll('[data-tab]')) b.setAttribute('aria-selected', b.dataset.tab === show.tab); $('#detail').innerHTML = html; };
    if (show.tab === 'scene' && isScript()) { put(sv().panel()); return; }
    if (show.tab === 'scene') {
      put(`<label for="syn">What happens</label><textarea id="syn" class="bu-field" rows="5" maxlength="5000">${esc(s.synopsis)}</textarea>
<label for="stage">Stage</label><select id="stage" class="bu-field">${STAGES.map((t, k) => `<option value="${k}"${k === s.stage ? ' selected' : ''}>${t}</option>`).join('')}</select>
<button class="bu-btn3" data-a="deleteScene">Delete scene</button>`);
      return;
    }
    let list; try { list = await host.invoke('snapshots', { id: S.id, sid: s.id }); } catch (x) { fail(x); return; }
    if (!S || cur() !== s || show.tab !== 'snaps') return; // moved on while reading
    S.snaps = list;
    put(`${list.length ? `<div class="bu-rows">${list.map((n, k) => `<div class="bu-row"><div><b>${esc(n.name)}</b><small>${esc(when(n.at))}, ${num(countOf(n.text))} words</small></div><div class="bu-acts"><button class="bu-btn2" data-compare="${k}">Compare</button></div></div>`).join('')}</div>` : `<p class="mute">No snapshots of this ${isScript() ? thing(S.book.kind) : 'scene'} yet. Take one before a rewrite and you can always return to it.</p>`}<button class="bu-btn2" data-a="snapshot">Take snapshot</button>`);
  }

  // ---- notes: people, places and research ----
  const KINDS = [['people', 'People', 'Add a person', 'Name'], ['places', 'Places', 'Add a place', 'Place'], ['research', 'Research', 'Add a note', 'Title']];
  const FILES = { picture: 'Picture', pdf: 'PDF' }, noteOf = (id) => S.notes.find(n => n.id === id), noteName = (n) => n.title || 'Untitled note';
  function drawNotes() {
    const q = query.toLowerCase(), hit = (n) => !q || `${n.title}\n${n.text}`.toLowerCase().includes(q);
    const row = (n) => `<button class="bu-tab" data-n="${n.id}" aria-current="${view === 'note' && n.id === S.note}"><span>${esc(noteName(n))}</span><small>${FILES[n.file] || ''}</small></button>`;
    return KINDS.filter(([k]) => !isPaper() || k === 'research' || S.notes.some(n => n.kind === k)).map(([k, t, add]) => `<h3><span class="h">${t}</span></h3>${S.notes.filter(n => n.kind === k && hit(n)).map(row).join('')}${q ? '' : `<button class="bu-tab add" data-new="${k}">${add}</button>${k === 'research' ? '<button class="bu-tab add" data-a="addFile">Add a picture or PDF</button>' : ''}`}`).join('');
  }
  const noteBody = (n) => `${n.file === 'picture' ? `<img data-pic="${n.id}" alt="${esc(noteName(n))}">` : n.file === 'pdf' ? `<div class="pdf"><b>${esc(noteName(n))}</b><p>Opens in the PDF program you already use.</p><button class="bu-btn2" data-pdf="${n.id}">Open the PDF</button></div>` : ''}<textarea data-ntext="${n.id}" aria-label="Note" placeholder="${n.file ? 'Where it came from, and why you kept it' : 'Anything you want to remember'}">${esc(n.text)}</textarea>`;
  async function drawPictures() {
    for (const e of document.querySelectorAll('img[data-pic]:not([src])')) {
      const book = S, id = e.dataset.pic;
      try { book.pics[id] = book.pics[id] || (await host.invoke('picture', { id: book.id, nid: id })).src; e.src = book.pics[id]; } catch (x) { fail(x); }
    }
  }
  function openNote(id) { S.note = id; show.list = 'notes'; turnTo('note'); }
  function drawNote() {
    const n = noteOf(S.note);
    $('#view').innerHTML = `<div id="tools" class="note"><label for="nkind">Kept under</label><select id="nkind" class="bu-field">${KINDS.map(([k, t]) => `<option value="${k}"${k === n.kind ? ' selected' : ''}>${t}</option>`).join('')}</select><span class="sp"></span><button class="bu-btn3" data-a="besideThis">Show beside the draft</button><button class="bu-btn3" data-a="deleteNote">Delete</button></div>
<div id="paper" data-bu-still><div id="sheet" class="note"><input id="ntitle" aria-label="Note title" placeholder="${KINDS.find(k => k[0] === n.kind)[3]}" maxlength="300" value="${esc(n.title)}">${noteBody(n)}</div></div><div id="stat"></div>`;
    drawPictures(); drawStat();
  }

  // ---- split view: one note, picture or other scene beside the page ----
  function drawBeside() {
    const e = $('#beside'), on = !!(S && view === 'write' && S.beside), n = on && noteOf(S.beside), s = on && !n && scenes().find(x => x.id === S.beside);
    if (on && !n && !s) { S.beside = null; drawBeside(); return; }
    e.hidden = $('#split').hidden = !on; $('#tools [data-a=split]')?.setAttribute('aria-pressed', on);
    if (!on) { e.innerHTML = ''; e.dataset.shown = ''; return; }
    const opt = (id, t) => `<option value="${id}"${id === S.beside ? ' selected' : ''}>${esc(t)}</option>`, group = (t, list) => (list.length ? `<optgroup label="${esc(t)}">${list.join('')}</optgroup>` : '');
    const list = KINDS.map(([k, t]) => group(t, S.notes.filter(x => x.kind === k).map(x => opt(x.id, noteName(x))))).join('') + (isScript() ? [] : S.book.chapters).map(c => group(c.title, c.scenes.map(x => opt(x.id, name(x))))).join('');
    if (e.dataset.shown === S.beside) { // keep the note's cursor and the scroll where they are
      $('#bpick').innerHTML = list; const r = $('#beside .read'); if (r) r.innerHTML = readable(s.id); return;
    }
    e.dataset.shown = S.beside;
    e.innerHTML = `<header><select id="bpick" class="bu-field" aria-label="What to show beside the page">${list}</select><button class="bu-btn3" data-a="split">Close</button></header>
<div class="bd note">${n ? noteBody(n) : `<p class="mute">Read only here. <button class="lk" data-s="${s.id}">Open this scene</button> to change it.</p><div class="read">${readable(s.id)}</div>`}</div>`;
    drawPictures();
  }
  const readable = (sid) => MS.sceneHtml(MD.parse(S.texts[sid])) || '<p>Nothing written here yet.</p>';
  function setSplit(id) {
    S.beside = id; if (id) show.panel = false;
    $('#tools [data-a=panel]')?.setAttribute('aria-pressed', show.panel); drawPanel(); drawBeside();
  }

  // ---- find and replace: scenes, notes, titles and what happens ----
  const fr = { find: '', to: '', caps: true, whole: true, notes: true, skip: new Set() }, MOST = 500;
  const parsed = new Map(); // scene id -> [markdown, blocks], so a search doesn't read every scene again per key
  function blocksOf(sid) { const md = S.texts[sid], c = parsed.get(sid); if (c && c[0] === md) return c[1]; const b = MD.parse(md); parsed.set(sid, [md, b]); return b; }
  // Every place a match can be: { key, where, blocks, get, set }. Everything but a scene's text is plain text.
  function spots() {
    const plainOf = (key, where, get, set) => ({ key, where, get, set, blocks: [{ type: 'p', runs: [{ t: get() }] }], plain: true });
    return [...(isScript() ? sv().spots(plainOf) : S.book.chapters.flatMap(c => [
      plainOf(`c${c.id}`, `${c.title} (chapter name)`, () => c.title, (t) => { c.title = t.trim() || 'Untitled chapter'; changed(); }),
      ...c.scenes.flatMap(s => {
        const at = `${c.title}, ${name(s)}`;
        return [plainOf(`t${s.id}`, `${at} (title)`, () => s.title, (t) => { s.title = t; changed(); }),
          plainOf(`y${s.id}`, `${at} (what happens)`, () => s.synopsis, (t) => { s.synopsis = t; changed(); }),
          { key: `s${s.id}`, where: at, get: () => S.texts[s.id], set: (md) => { setText(s.id, md); changed(s.id); }, blocks: blocksOf(s.id) }];
      })])),
    ...(fr.notes ? S.notes.flatMap(n => [plainOf(`h${n.id}`, `Notes, ${noteName(n)} (title)`, () => n.title, (t) => { n.title = t; noteChanged(n.id); }),
      plainOf(`n${n.id}`, `Notes, ${noteName(n)}`, () => n.text, (t) => { n.text = t; noteChanged(n.id); })]) : [])];
  }
  function matches() { const rx = RP.pattern(fr.find, fr); return rx ? spots().map(p => ({ ...p, hits: RP.hits(p.blocks, rx) })).filter(p => p.hits.length) : []; }
  const ticked = (list) => list.reduce((n, p) => n + p.hits.filter((h, k) => !fr.skip.has(`${p.key}:${k}`)).length, 0);
  // The page turns apostrophes curly as you type, so a replacement in a scene does too.
  const turned = (p, was) => RP.fit(was, p.plain ? fr.to : fr.to.replace(/'/g, '’'), fr);
  function drawReplace() {
    const box = (k, t) => `<label class="bu-check"><input type="checkbox" data-fr="${k}"${fr[k] ? ' checked' : ''}><span>${t}</span></label>`;
    $('#view').innerHTML = `<div id="fr"><form><h1 class="bu-say">Find and replace</h1><div class="two"><div><label for="fr1">Find</label><input id="fr1" data-fr="find" class="bu-field" autocomplete="off" spellcheck="false" value="${esc(fr.find)}"></div><div><label for="fr2">Replace with</label><input id="fr2" data-fr="to" class="bu-field" autocomplete="off" spellcheck="false" value="${esc(fr.to)}"></div></div><div>${box('caps', 'Match capitals')}${box('whole', 'Whole words only')}${box('notes', 'Look in notes too')}</div><div class="bu-acts"><button class="bu-btn" type="button" data-a="replaceAll"></button><span class="mute">A copy of the whole book is kept first, so you can always go back.</span></div></form><div id="hits" tabindex="0" role="group" aria-label="Matches"></div></div><div id="stat"></div>`;
    fr.skip.clear(); drawHits(); drawStat();
  }
  function drawCount(list) { const n = fr.n = ticked(list); $('#fr .bu-btn').textContent = n ? `${fr.to ? 'Replace' : 'Remove'} ${num(n)}` : 'Replace'; drawReady(); }
  const drawReady = () => $('#fr .bu-btn')?.setAttribute('aria-disabled', !!fr.busy || !fr.n);
  function drawHits() {
    const list = matches(), all = list.reduce((n, p) => n + p.hits.length, 0); let left = MOST; drawCount(list);
    const row = (p, h, k) => `<label class="bu-check"><input type="checkbox" data-hit="${p.key}:${k}"${fr.skip.has(`${p.key}:${k}`) ? '' : ' checked'}><span>${esc(h.before)}<del>${esc(h.was)}</del>${fr.to ? ` <ins>${esc(turned(p, h.was))}</ins>` : ''}${esc(h.after)}</span></label>`;
    const html = list.map(p => { const some = p.hits.slice(0, left); left -= some.length; return some.length ? `<h2 class="lb">${esc(p.where)}</h2>${some.map((h, k) => row(p, h, k)).join('')}` : ''; }).join('');
    $('#hits').innerHTML = !fr.find ? '<p>Type a word or name to see everywhere it appears.</p>' : !all ? `<p>“${esc(fr.find)}” isn’t in this book.</p>`
      : `<p role="status"><b>${num(all)} ${all === 1 ? 'match' : 'matches'}.</b> ${all > MOST ? `The first ${MOST} are shown. The rest will change too.` : 'Untick any you want to leave alone.'}</p>${html}`;
  }
  async function doReplace() {
    if (fr.busy || !ticked(matches())) return;
    fr.busy = true; drawReady(); // busy is kept here, not on the button: the page can be drawn again meanwhile
    try { await replaceAll(); } finally { fr.busy = false; drawReady(); }
  }
  async function replaceAll() {
    const book = S;
    if (!(await save())) { toast('Your last changes aren’t saved yet, so nothing was replaced. Try again in a moment.'); return; }
    await host.invoke('backup', { id: S.id });
    if (S !== book) return;
    const rx = RP.pattern(fr.find, fr), list = matches(), n = ticked(list), was = [];
    for (const p of list) {
      const blocks = RP.replace(p.blocks, rx, (w) => turned(p, w), (k) => !fr.skip.has(`${p.key}:${k}`)); if (blocks.every((x, k) => x === p.blocks[k])) continue;
      const old = p.get(); p.set(p.join ? p.join(blocks) : p.plain ? MD.text(blocks[0]) : MD.serialize(blocks)); was.push([p, old, p.get()]);
    }
    fr.skip.clear(); if (view === 'replace') drawHits(); drawTop(); drawTree();
    toast(`${fr.to ? 'Replaced' : 'Removed'} ${num(n)}`, 'Undo', () => {
      if (S !== book) { toast('That book has been closed. Open it and press Saved to go back to the copy from before.'); return; }
      tally(); const same = was.filter(([p, , now]) => p.get() === now); for (const [p, old] of same) p.set(old);
      draw(); if (view === 'replace') $('#fr .bu-btn').focus(); toast(same.length === was.length ? 'Put back as it was' : 'Put back, except where you had changed the text since');
    });
  }

  function drawShelf() {
    // It is also drawn again under someone's hands, when there is news of a version: what they typed and where they are stays.
    if ($('#nt')) draft = { ...draft, title: $('#nt').value, author: $('#na').value };
    const at = $('#view').contains(document.activeElement) ? document.activeElement : null, caret = [at?.selectionStart, at?.selectionEnd, at?.selectionDirection], top = $('#first')?.scrollTop;
    const same = at && (at.id ? `#${at.id}` : ['a', 'b', 'c'].filter(k => at.dataset[k]).map(k => `[data-${k}="${CSS.escape(at.dataset[k])}"]`)[0]);
    const any = shelf.books.length, sc = draft.kind, book = (at, color, title, more = '', kind = '') => `<button ${at} title="${esc(title)}">${cover(color, '', kind)}<span><b>${esc(title)}</b>${more}</span></button>`;
    $('#view').innerHTML = `<div id="first"><div id="big">${cover(draft.color, `<span class="label"><input id="nt" aria-label="Title" maxlength="120" placeholder="${WHAT[sc][2]}" value="${esc(draft.title)}"><input id="na" aria-label="Written by" maxlength="120" placeholder="Your name" value="${esc(draft.author ?? shelf.settings.author)}"></span>`, sc)}</div>
<div id="start"><h1 class="bu-say">${any ? `Start a new ${thing(sc)}.` : 'Put your name on it.'}</h1><p class="bu-quiet">Fill in the ${sc ? 'title' : 'label'}, pick a cover and start writing. ${sc === 'paper' ? 'You pick MLA, APA or Chicago on the page, and can switch at any time.' : 'You can change all of it later.'}</p>
<p class="lb" id="what">What are you writing?</p><div id="kinds" role="radiogroup" aria-labelledby="what">${Object.entries(WHAT).map(([k, [t]]) => `<label class="bu-check"><input type="radio" name="nk" id="nk-${k}" value="${k}"${k === sc ? ' checked' : ''}><span>${t}</span></label>`).join('')}</div>
<p class="lb">Cover colour</p><div class="bu-swatches" role="group" aria-label="Cover colour">${coloursOf(sc).map(([c, n]) => `<button data-c="${c}" style="background:${c}" aria-label="${n}" title="${n}" aria-pressed="${c === draft.color}"></button>`).join('')}</div><button class="bu-btn bu-big" data-a="create">Open the ${thing(sc)}</button>
<h2>${any ? 'Or carry on with' : 'Or look around first'}</h2><div class="shelf">${shelf.books.map(b => book(`data-b="${esc(b.id)}"`, b.color, b.title, `<small>${WHAT[b.kind || ''][1]}</small>`, b.kind)).join('')}${shelf.books.some(b => b.title === SAMPLE && !b.kind) ? '' : book('data-a="sample"', '#233a80', SAMPLE, '<small>Sample novel</small>')}</div>
<div class="bu-acts"><button class="bu-btn2" data-a="import">${sc === 'paper' ? 'Bring in a paper from Word or Markdown' : 'Bring in a Word, Markdown, Fountain or Final Draft file'}</button>${shelf.latest ? `<button class="bu-btn2" data-a="update">Version ${esc(shelf.latest)} is out</button>` : ''}<button class="bu-btn3" data-a="settings">Settings</button></div>
<p class="mute">No account, no AI, no internet needed. Each book is a folder of ordinary files in ${esc(shelf.settings.folder)}.</p></div></div>`;
    if (top) $('#first').scrollTop = top;
    const now = same && $('#view').querySelector(same); if (now) { now.focus({ preventScroll: true }); if (at.id && at.type !== 'radio') now.setSelectionRange(...caret); }
  }

  const styled = () => ['word', 'pdf'].includes(out.format);
  function drawExport() {
    const kinds = [['word', 'Word document', 'For teachers, editors and agents'], ['pdf', 'PDF', 'For printing and sharing'], ['epub', 'Ebook (EPUB)', 'For phones and e-readers'], ['md', 'Markdown', 'Plain text that opens anywhere']];
    $('#view').innerHTML = `<div id="export"><form><h1 class="bu-say">Export</h1><fieldset><legend>File type</legend>${kinds.map(([k, t, d]) => `<label class="bu-check"><input type="radio" name="format" value="${k}"${out.format === k ? ' checked' : ''}><span>${t}<small>${d}</small></span></label>`).join('')}</fieldset>
<div id="looks"${styled() ? '' : ' hidden'}><label for="look">Style</label><select id="look" class="bu-field"><option value="ms">Standard manuscript</option><option value="book"${out.look === 'book' ? ' selected' : ''}>Like a printed book</option></select></div>
<fieldset><legend>Chapters</legend>${S.book.chapters.map(c => `<label class="bu-check"><input type="checkbox" name="ch" value="${c.id}"${out.skip.includes(c.id) ? '' : ' checked'}><span>${esc(c.title)}</span></label>`).join('')}</fieldset><button type="submit" class="bu-btn bu-big">Export</button></form><div id="prev"></div></div>`;
    drawPreview();
  }
  function drawPreview() {
    const d = MS.fromBook(S.book, S.texts, out.skip), e = $('#prev');
    if (!d.chapters.length) { e.innerHTML = '<p>Tick at least one chapter to see a preview.</p>'; return; }
    const first = { ...d, chapters: d.chapters.slice(0, 1) }, ms = styled() && out.look === 'ms', md = out.format === 'md';
    const words = total(S.book.chapters.filter(c => !out.skip.includes(c.id)).flatMap(c => c.scenes));
    const head = [d.author.trim().split(/\s+/).pop(), d.title.toUpperCase()].filter(Boolean).join(' / ');
    e.innerHTML = `${md ? `<div class="pg md" data-bu-object>${esc(MS.toMarkdown(first).slice(0, 4000))}</div>` : `<div class="pg ${ms ? 'ms' : styled() ? 'book' : 'eb'}" data-bu-object>${ms ? `<div class="hd">${esc(head)} / 2</div>` : ''}${MS.toHtml(first, ms ? '#' : undefined)}</div>`}
<p class="mute">Start of the first chapter. ${num(words)} words in this export${ms ? `, about ${num(Math.max(1, Math.ceil(words / 250)))} pages` : ''}.</p>`;
  }

  // ---- moving around, and moving scenes ----
  function go(sid, jump) {
    if (S.texts[sid] === undefined) return;
    tally(); S.sel = sid; S.book.last = sid; show.list = 'scenes'; changed();
    if (view !== 'write') { view = 'write'; draw(); } else {
      $('#stitle').value = cur().title; editor.show(sid, S.texts[sid]); $('#paper').scrollTop = 0; drawTree(); drawStat(); drawPanel(); drawBeside();
    }
    editor.find(query, jump);
  }
  function nudge(sid, d) {
    const [c, k] = place(sid), cs = S.book.chapters, near = cs[cs.indexOf(c) + d], s = c.scenes[k];
    if (c.scenes[k + d]) { c.scenes.splice(k, 1); c.scenes.splice(k + d, 0, s); } else if (near) { c.scenes.splice(k, 1); if (d > 0) near.scenes.unshift(s); else near.scenes.push(s); } else return;
    moved();
  }
  async function newScene(chapter, stay) {
    const [c, k] = place(S.sel), to = chapter || c, s = await host.invoke('newScene', { id: S.id });
    S.texts[s.id] = ''; S.counts[s.id] = 0; to.scenes.splice(chapter ? to.scenes.length : k + 1, 0, s);
    query = ''; $('#find').value = '';
    if (stay) { moved(); $(`[data-title="${s.id}"]`).focus(); } else { go(s.id); $('#stitle').focus(); }
  }
  const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), b => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join('');

  // ---- what the buttons do ----
  async function setting(p) { shelf.settings = await host.invoke('settings', p); dress(); type(); }
  const dress = () => { if (!shelf.settings.embedded) look(shelf.settings); }; // inside another app, that app says how it looks
  function turnTo(v) {
    if (editor) { tally(); editor.park(); editor = null; }
    $('#beside').dataset.shown = '';
    if (innerWidth <= 760) show.binder = false; // there it lies over the page
    view = v; draw(); editor?.focus();
  }
  const A = {
    books: leaveBook,
    export: () => turnTo('export'),
    write: () => turnTo('write'),
    focus() { setFocus(!focus); editor.focus(); },
    binder() { show.binder = !show.binder; if (show.binder && innerWidth <= 760 && show.panel) A.panel(); $('#binder').hidden = !show.binder; drawTop(); },
    panel() { if (S.beside) { S.beside = null; show.panel = false; drawBeside(); } show.panel = !show.panel; if (show.panel && innerWidth <= 760 && show.binder) A.binder(); $('#tools [data-a=panel]')?.setAttribute('aria-pressed', show.panel); drawPanel(); },
    addScene: () => (isScript() ? sv().addScene() : newScene()),
    // Its button is not the form's own, so that Enter elsewhere in the form can't press it.
    replaceAll() { clearTimeout(looking); return doReplace(); },
    replace() { turnTo('replace'); $('#fr1').focus(); $('#fr1').select(); },
    split() {
      if (!S.beside && isScript() && !S.notes.length) { toast('Nothing to show beside it yet. Add a note, a picture or a PDF under Notes first.'); return; }
      if (S.beside) { setSplit(null); editor.focus(); return; }
      setSplit((noteOf(S.lastBeside) || S.notes[0] || scenes().find(s => s.id !== S.sel) || cur()).id);
    },
    besideThis() { S.beside = S.lastBeside = S.note; show.panel = false; turnTo('write'); },
    async addFile() { const { note } = await host.invoke('addFile', { id: S.id }); if (note) { S.notes.push(note); openNote(note.id); } },
    async deleteNote() {
      const n = noteOf(S.note); if (!(await save())) { toast('Your last changes aren’t saved yet. Try again in a moment.'); return; }
      const book = S; await host.invoke('trashNote', { id: S.id, nid: n.id });
      const k = S.notes.indexOf(n); S.notes.splice(k, 1); if (S.beside === n.id) S.beside = null;
      const next = S.notes[k] || S.notes[k - 1]; if (next) openNote(next.id); else turnTo('write');
      toast(`“${noteName(n)}” moved to the trash folder`, 'Undo', async () => {
        if (S !== book) { toast('That book has been closed. The note is in its trash folder.'); return; }
        try { S.notes.splice(k, 0, (await host.invoke('untrashNote', { id: S.id, nid: n.id, kind: n.kind })).note); openNote(n.id); $('#ntitle').focus(); } catch (e) { fail(e); }
      });
    },
    async addChapter() {
      if (isScript()) { sv().addAct(); return; }
      const r = await ask({ title: 'Add a chapter', body: `<label for="cn">Chapter name</label><input class="bu-field" id="cn" name="title" maxlength="200" value="Chapter ${S.book.chapters.length + 1}">`, actions: [['ok', 'Add chapter'], ['', 'Cancel']] });
      if (!r.action) return;
      const c = { id: newId(), title: r.title.trim() || 'Untitled chapter', scenes: [] };
      S.book.chapters.splice(S.book.chapters.indexOf(place(S.sel)[0]) + 1, 0, c); await newScene(c);
    },
    async deleteScene() {
      const s = cur(), [c, k] = place(s.id), next = c.scenes[k + 1] || c.scenes[k - 1] || scenes().find(x => x !== s);
      if (!next) { toast('A book needs at least one scene.'); return; }
      const r = await ask({ title: `Delete “${name(s)}”?`, body: '<p>It goes to the book’s trash folder, where you can still find it.</p>', actions: [['ok', 'Delete scene'], ['', 'Keep scene']] });
      if (!r.action || !(await save())) return;
      const book = S, count = S.counts[s.id];
      go(next.id); await host.invoke('trash', { id: S.id, sid: s.id });
      c.scenes.splice(c.scenes.indexOf(s), 1); delete S.texts[s.id]; delete S.counts[s.id]; S.states.delete(s.id); changed(); drawTree();
      toast('Scene moved to the trash folder', 'Undo', async () => {
        if (S !== book) { toast('That book has been closed. The scene is in its trash folder.'); return; }
        try {
          S.texts[s.id] = (await host.invoke('untrash', { id: S.id, sid: s.id })).text; S.counts[s.id] = count;
          (S.book.chapters.includes(c) ? c : S.book.chapters[0]).scenes.splice(k, 0, s); go(s.id); editor.focus();
        } catch (e) { fail(e); }
      });
    },
    smaller: () => setting({ size: shelf.settings.size - 1 }),
    bigger: () => setting({ size: shelf.settings.size + 1 }),
    async snapshot() {
      tally(); const s = cur();
      if (!S.counts[s.id]) { toast(`This ${isScript() ? thing(S.book.kind) : 'scene'} is empty, so there is nothing to keep yet.`); return; }
      const r = await ask({ title: 'Take a snapshot', body: `<p>Keeps ${isScript() ? `the whole ${thing(S.book.kind)}` : 'this scene'} exactly as it is now, so you can come back to it.</p><label for="sn">Name</label><input class="bu-field" id="sn" name="name" maxlength="60" value="Snapshot">`, actions: [['ok', 'Take snapshot'], ['', 'Cancel']] });
      if (!r.action) return;
      await host.invoke('snapshot', { id: S.id, sid: s.id, md: S.texts[s.id], name: r.name });
      S.beside = null; drawBeside(); show.panel = true; show.tab = 'snaps'; $('#tools [data-a=panel]')?.setAttribute('aria-pressed', true); drawPanel(); toast('Snapshot taken');
    },
    tip() {
      if (tip === TIPS.length) { A.noTips(); return; }
      $('#tip p').textContent = TIPS[tip++];
      if (tip === TIPS.length) { $('#tip [data-a=tip]').textContent = 'Done'; $('#tip [data-a=noTips]').remove(); }
    },
    noTips() { tip = 0; $('#tip')?.remove(); editor.focus(); return setting({ tipsDone: true }); },
    async goals() {
      tally(); const b = S.book, n = total(scenes());
      const r = await ask({
        title: 'Goals', actions: [['ok', 'Save goals'], ['', 'Cancel']],
        body: `<label for="g1">Words a day</label><input class="bu-field" id="g1" name="goal" type="number" min="1" max="100000" value="${b.goal}"><label for="g2">Words in the finished book</label><input class="bu-field" id="g2" name="target" type="number" min="1" max="10000000" value="${b.target}"><label for="g3">Finish by (optional)</label><input class="bu-field" id="g3" name="due" type="date" value="${b.due}"><p id="pace" class="mute" aria-live="polite"></p>`,
        ready(d) {
          const say = () => {
            const t = +d.querySelector('#g2').value || b.target, due = d.querySelector('#g3').value, left = Math.max(0, t - n), days = due ? daysUntil(due) + 1 : 0;
            d.querySelector('#pace').textContent = `${num(n)} words so far, ${Math.min(100, Math.floor(n / t * 100))}% of the book.${!due ? '' : days < 1 ? ' That date has passed.' : left ? ` To finish by then, write about ${num(Math.ceil(left / days))} words a day.` : ' You’re there.'}`;
          };
          d.addEventListener('input', say); say();
        },
      });
      if (!r.action) return;
      b.goal = Math.max(1, Math.round(+r.goal) || 300); b.target = Math.max(1, Math.round(+r.target) || 50000); b.due = r.due; changed(); drawStat(); toast('Goals saved');
    },
    async saved() {
      if (state === 'failed') {
        await ask({ title: 'Your latest changes aren’t saved', body: `<p>Burrow Writer keeps trying every few seconds. Leave this window open, and check that the disk isn’t full and the book’s folder is still there.</p><p class="mute">${esc(S.why)}</p>`, actions: [['ok', 'Got it']] });
        return;
      }
      await save(); const { list, folder } = await host.invoke('backups', { id: S.id });
      const r = await ask({ title: 'Your work is saved', body: `<p>Every change is saved as you type. Burrow Writer also keeps older copies of the whole book: the last ten, and one a day for two weeks.</p><div class="scroll" tabindex="0"><div class="bu-rows">${list.map(b => `<div class="bu-row"><div><b>${esc(when(b.at))}</b></div><div class="bu-acts"><button type="button" class="bu-btn3" data-v="${esc(b.name)}">Go back to this</button></div></div>`).join('')}</div></div><p class="mute">Kept in ${esc(folder)}</p>`, actions: [['', 'Close'], ['folder', 'Show the folder']] });
      if (r.action === 'folder') { await host.invoke('openFolder', { id: S.id }); return; }
      const b = list.find(x => x.name === r.action); if (!b) return;
      const sure = await ask({ title: `Go back to ${when(b.at)}?`, body: '<p>The whole book returns to how it was then. A copy of how it is now is kept, so you can change your mind.</p>', actions: [['ok', 'Go back'], ['', 'Stay here']] });
      if (sure.action && await save()) { load(await host.invoke('restore', { id: S.id, name: b.name })); toast('Book restored. Your newer version is in the list too.'); }
    },
    async aboutBook() {
      const b = S.book, r = await ask({ title: `About this ${thing(b.kind)}`, body: `${b.kind && b.kind !== 'paper' ? `<label for="bk">Kind</label><select class="bu-field" id="bk" name="kind">${['screen', 'stage'].map(k => `<option value="${k}"${k === b.kind ? ' selected' : ''}>${WHAT[k][1]}</option>`).join('')}</select>` : ''}<label for="bt">Title</label><input class="bu-field" id="bt" name="title" maxlength="120" value="${esc(b.title)}"><label for="ba">Written by</label><input class="bu-field" id="ba" name="author" maxlength="120" value="${esc(b.author)}"><label for="bc">Cover</label><select class="bu-field" id="bc" name="color">${coloursOf(b.kind).map(([c, n]) => `<option value="${c}"${c === b.color ? ' selected' : ''}>${n}</option>`).join('')}</select>`, actions: [['ok', 'Save'], ['', 'Cancel']] });
      if (!r.action) return;
      b.title = r.title.trim() || WHAT[b.kind || ''][2]; b.author = r.author.trim(); b.color = r.color; changed();
      if (!b.kind) { drawTop(); if (view === 'export') drawPreview(); return; }
      tally(); if (r.kind && r.kind !== b.kind) { b.kind = r.kind; S.pm = null; } draw(); editor?.focus();
    },
    async create() {
      const author = $('#na').value.trim(), { id } = await host.invoke('create', { title: $('#nt').value.trim(), author, color: draft.color, kind: draft.kind });
      shelf.settings.author = author || shelf.settings.author; draft = blank(); await openBook(id, true);
    },
    async sample() { await openBook((await host.invoke('sample')).id); },
    async import() {
      const r = await host.invoke('import', { kind: draft.kind }); if (r.cancelled) return;
      await openBook(r.id);
      const what = r.script ? `a ${WHAT[r.script][1].toLowerCase()}` : r.chapters === 1 ? '1 chapter' : `${r.chapters} chapters`;
      if (r.paper) {
        const more = [...(r.foot ? ['Its footnotes are in a note, under Notes, called “Footnotes from the original”. Where each one was, the text says [note 1], [note 2] and so on.'] : []), ...(r.left.length ? [`Left out: ${r.left.join(', ')}.`] : [])];
        await ask({ title: 'Brought in as a school paper', body: `<p>Citations came in as ordinary text. Add your sources and cite them again, and the paper formats itself. If your name, the title or a list of sources is in the text, take it out: the page adds its own.</p>${more.map(t => `<p>${esc(t)}</p>`).join('')}<p>Your original file hasn’t changed.</p>`, actions: [['ok', 'Got it']] });
      } else if (r.left.length) await ask({ title: 'Brought in, with a few things left out', body: `<p>${r.script ? 'Every spoken and described word is here.' : 'Burrow Writer keeps text, headings, bold, italics and breaks.'} Left out: ${esc(r.left.join(', '))}. Your original file hasn’t changed.</p>`, actions: [['ok', 'Got it']] });
      else toast(`Brought in ${what}. Your original file hasn’t changed.`);
    },
    async update() {
      const r = await ask({ title: `Version ${shelf.latest} is out`, body: '<p>Burrow Writer downloads it, saves your book, and opens again in the new version. It takes about a minute.</p>', actions: [['ok', 'Update and restart'], ['news', 'See what’s new'], ['', 'Not now']] });
      if (r.action === 'news') host.openRelease();
      if (r.action === 'ok') await host.invoke('installUpdate');
    },
    async settings() {
      const s = shelf.settings, probs = await host.invoke('problems');
      const keys = [['Ctrl B, Ctrl I', 'Bold, italic'], ['Ctrl Z, Ctrl Y', 'Undo, redo'], ['Ctrl Enter', 'Scene break'], ['Ctrl Shift N', 'New scene'], ['Ctrl Shift S', 'Take snapshot'], ['Ctrl Shift F, Esc', 'Focus mode on, off'], ['Ctrl F', 'Find in the whole book'], ['Ctrl H', 'Find and replace'], ['Alt ↑, Alt ↓', 'Move the selected scene in the list'], ['Enter, Tab', 'In a script: the next kind of line'], ['Ctrl 1 to Ctrl 7', 'In a script: heading, action, character, parenthetical, dialogue, transition, act'], ['[[ and ]]', 'In a script: a note to yourself that never prints'], ['Ctrl Shift K', 'In a school paper: cite a source, or change the citation after the cursor']];
      const pick = (id, label, field, list, now) => `<label class="bu-opt"><span>${label}</span><select id="${id}" name="${field}" class="bu-field">${list.map(([k, t]) => `<option value="${esc(k)}"${k === now ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
      const onOff = (field, label, more = '') => `<label class="bu-opt"><span>${label}${more && `<small>${more}</small>`}</span><input type="checkbox" role="switch" class="bu-switch" name="${field}"${s[field] ? ' checked' : ''}></label>`;
      const fold = (label, body, more = '') => `<div class="bu-fold"><button type="button" class="bu-head" aria-expanded="false">${label}${more && `<small>${more}</small>`}</button><div class="bu-body"><div>${body}</div></div></div>`;
      const skins = Object.entries(window.BurrowUI.SKINS), thread = window.BurrowUI.readColour(s.colour), backs = window.BurrowUI.BACKS, back = Object.hasOwn(backs, s.glassBack) ? s.glassBack : 'aurora';
      const r = await ask({
        ready(d) { // shows the look as you pick it; Cancel puts it back
          if (s.embedded) return;
          const now = () => ({ skin: d.querySelector('[name=skin]:checked')?.value, theme: d.querySelector('[name=theme]').value, glassBack: d.querySelector('[name=glassBack]').value, glassClear: d.querySelector('[name=glassClear]').checked, colour: d.querySelector('[name=colour]').value, calm: d.querySelector('[name=calm]').checked, magnetic: d.querySelector('[name=magnetic]').checked });
          const fit = (o) => { d.querySelector('#lightdark').hidden = !['notebook', 'paper'].includes(o.skin); d.querySelector('#behind').hidden = o.skin !== 'glass'; look(o); };
          fit(now()); d.addEventListener('change', (e) => { if (e.target.closest('#looking')) fit(now()); });
          for (const w of d.querySelectorAll('.bu-swatches')) w.addEventListener('click', (e) => {
            const b = e.target.closest('button'); if (!b) return;
            for (const x of b.parentElement.children) x.setAttribute('aria-pressed', x === b);
            w.nextElementSibling.value = b.dataset.buGlass ?? b.dataset.colour; fit(now());
          });
        },
        title: 'Settings', actions: [['ok', 'Save settings'], ['', 'Cancel']],
        body: `${s.embedded ? '' : `<div id="looking"><p class="lb">Look</p><div id="s0" role="radiogroup" aria-label="Look">${skins.map(([k, t]) => `<label class="bu-check"><input type="radio" name="skin" value="${k}"${k === s.skin ? ' checked' : ''}><span>${t}</span></label>`).join('')}</div>
<div id="lightdark">${pick('s1', 'Light or dark', 'theme', [['system', 'Same as Windows'], ['light', 'Light'], ['dark', 'Dark']], s.theme)}</div>
<div id="behind"><div class="bu-opt"><span>Behind the glass</span><span id="s5" class="bu-swatches" role="group" aria-label="Behind the glass">${Object.entries(backs).map(([k, n]) => `<button type="button" data-bu-glass="${k}" aria-label="${n}" title="${n}" aria-pressed="${k === back}"></button>`).join('')}</span><input type="hidden" name="glassBack" value="${back}"></div>
${onOff('glassClear', 'Clear glass', 'A lighter tint, so more of the colour shows')}</div>
<div class="bu-opt"><span>The thread’s colour<small>The line that marks where you are</small></span><span id="s4" class="bu-swatches" role="group" aria-label="The thread’s colour">${THREADS.map(([c, n]) => `<button type="button" data-colour="${c}"${c && ` style="background:${c}"`} aria-label="${n}" title="${n}" aria-pressed="${c === thread}"></button>`).join('')}</span><input type="hidden" name="colour" value="${esc(s.colour)}"></div>
${onOff('calm', 'No movement', 'Everything jumps straight to where it ends up')}${onOff('magnetic', 'Magnetic pull', 'Buttons lean toward the pointer')}</div><p class="lb">Writing</p>`}
${pick('s2', 'Writing font', 'font', s.fonts.map(f => [f, f]), s.font)}<label class="bu-opt"><span>Text size<small>14 to 30</small></span><input id="s3" name="size" class="bu-field" type="number" min="14" max="30" value="${s.size}"></label>
${onOff('spelling', 'Underline spelling mistakes', 'Checked on this computer')}${s.embedded ? '' : onOff('updates', 'Look for new versions once a day')}
${fold('Your dictionary', `<textarea name="words" class="bu-field" rows="5" aria-label="Words you added, one per line">${esc(s.words.join('\n'))}</textarea><p class="mute">One word per line. Names from your book are good ones to add.</p>`)}
${fold('Keyboard shortcuts', `<dl class="keys">${keys.map(([k, t]) => `<dt>${k}</dt><dd>${t}</dd>`).join('')}</dl>`)}
${fold('Books folder and version', `<p>${esc(s.folder)}</p><p>Version ${esc(shelf.version)}</p><div class="bu-acts"><button type="button" class="bu-btn2" data-v="folder">Change folder</button>${s.embedded ? '' : '<button type="button" class="bu-btn2" data-v="check">Check for a new version</button>'}</div>`, esc(shelf.version))}
${probs.length ? fold('Recent problems', `<div class="scroll" tabindex="0"><div class="bu-rows">${probs.map(p => `<div class="bu-row"><div>${esc(p.where)}: ${esc(p.msg)}<small>${esc(when(p.last))}</small></div></div>`).join('')}</div></div><div class="bu-acts"><button type="button" class="bu-btn2" data-v="clear">Clear the list</button></div>`) : ''}`,
      });
      if (!r.action) { dress(); return; }
      await setting({ skin: r.skin, glassBack: r.glassBack, glassClear: r.glassClear, calm: r.calm, magnetic: r.magnetic, colour: r.colour, theme: r.theme, font: r.font, size: +r.size, spelling: r.spelling, updates: r.updates, words: r.words.split('\n') }); editor?.respell();
      if (r.action === 'clear') await host.invoke('clearProblems');
      else if (r.action === 'check') {
        shelf.latest = (await host.invoke('checkUpdate')).latest;
        if (shelf.latest) toast(`Version ${shelf.latest} is out.`, 'Update', () => run(A.update)); else toast('You have the newest version.');
        if (!S) drawShelf();
      } else if (r.action === 'folder') {
        if (S) { toast('Close this book first (Books, top left), then change the folder.'); return; }
        shelf = await host.invoke('pickFolder'); drawShelf();
      }
    },
  };
  async function chapterDialog(cid) {
    const cs = S.book.chapters, c = cs.find(x => x.id === cid), k = cs.indexOf(c);
    const r = await ask({ title: 'Chapter', body: `<label for="cn">Chapter name</label><input class="bu-field" id="cn" name="title" maxlength="200" value="${esc(c.title)}">`, actions: [['ok', 'Save'], ...(k ? [['up', 'Move earlier']] : []), ...(k < cs.length - 1 ? [['down', 'Move later']] : []), ...(!c.scenes.length && cs.length > 1 ? [['delete', 'Delete this empty chapter']] : []), ['', 'Cancel']] });
    if (!r.action) return;
    c.title = r.title.trim() || 'Untitled chapter';
    if (r.action !== 'ok') { cs.splice(k, 1); if (r.action === 'up') cs.splice(k - 1, 0, c); if (r.action === 'down') cs.splice(k + 1, 0, c); }
    moved();
  }
  async function compare(k) {
    tally(); const s = cur(), n = S.snaps[k], split = (t) => (isPaper() ? ES.parse(t).map(b => b.runs.map(r => (r.c ? `[${S.book.sources.find(x => x.id === r.c.id)?.title || 'source'}${r.c.p && `, ${r.c.p}`}]` : r.t)).join('')) : isScript() ? SC.read(t).lines.map(SC.text) : MD.parse(t).map(b => (b.type === 'break' ? '* * *' : MD.text(b)))), a = split(n.text), z = split(S.texts[s.id]);
    const col = (x, y) => x.map(p => `<p class="${y.includes(p) ? '' : 'new'}">${esc(p)}</p>`).join('');
    const r = await ask({ title: n.name, wide: true, body: `<p class="mute">Highlighted paragraphs differ between the two.</p><div class="cmp"><div tabindex="0"><h3>Snapshot</h3>${col(a, z)}</div><div tabindex="0"><h3>Now</h3>${col(z, a)}</div></div>`, actions: [['', 'Keep what I have'], ['back', 'Go back to this snapshot']] });
    if (r.action !== 'back') return;
    if (S.counts[s.id]) await host.invoke('snapshot', { id: S.id, sid: s.id, md: S.texts[s.id], name: 'Before going back' });
    setText(s.id, n.text); changed(s.id); drawPanel(); toast('Snapshot restored. Your newer version is kept as a snapshot too.');
  }
  async function doExport(form) {
    const b = form.querySelector('.bu-btn'); if (b.ariaDisabled === 'true') return; b.ariaDisabled = 'true';
    try {
      if (!(await save())) { toast('Your last changes aren’t saved yet. Try again in a moment.'); return; }
      const r = await host.invoke('export', { id: S.id, ...(isScript() ? sv().out : out) });
      if (!r.cancelled) toast(`Exported ${r.file}`, 'Show it', () => host.invoke('showExport'));
    } finally { b.ariaDisabled = 'false'; }
  }

  // ---- events ----
  const run = (f, ...a) => Promise.resolve().then(() => f(...a)).catch(fail);
  document.addEventListener('mousedown', (e) => { if (e.target.closest('#tools [data-x]')) e.preventDefault(); // keep the cursor in the text
    const c = e.target.closest('.ic'); if (c) c.draggable = e.target !== document.activeElement; // while you edit a card, dragging selects text
  });
  document.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || b.closest('dialog')) return;
    if (b.form && e.detail > 1) { e.preventDefault(); return; } // Replace and Export: a double click is one press
    const d = b.dataset;
    if (d.a) run(A[d.a]);
    else if (d.list) { show.list = d.list; drawTree(); } else if (d.n) openNote(d.n);
    else if (d.new) run(async () => { const { note } = await host.invoke('newNote', { id: S.id, kind: d.new }); S.notes.push(note); openNote(note.id); $('#ntitle').focus(); });
    else if (d.pdf) run(() => host.invoke('openPdf', { id: S.id, nid: d.pdf }));
    else if (d.v) turnTo(d.v);
    else if (d.mv) { const { s } = b.closest('.ic').dataset; nudge(s, +d.mv); $(`.ic[data-s="${s}"] [data-mv="${d.mv}"]`).focus(); } else if (d.add) run(newScene, S.book.chapters.find(c => c.id === d.add), true);
    else if (d.x) editor.run(d.x);
    else if (d.s) {
      if (innerWidth <= 760) { show.binder = false; $('#binder').hidden = true; drawTop(); }
      go(d.s, true); if (!query) editor.toEnd();
    } else if (d.chapter) run(chapterDialog, d.chapter);
    else if (d.tab) { show.tab = d.tab; drawPanel(); } else if (d.compare) run(compare, +d.compare);
    else if (d.b) run(openBook, d.b);
    else if (d.c) { draft.color = d.c; drawShelf(); }
  });
  let looking;
  document.addEventListener('input', (e) => {
    const t = e.target;
    if (t.id === 'ntitle') { noteOf(S.note).title = t.value; noteChanged(S.note); drawTree(); } else if (t.dataset.ntext) { noteOf(t.dataset.ntext).text = t.value; noteChanged(t.dataset.ntext); } else if (t.dataset.hit) { fr.skip[t.checked ? 'delete' : 'add'](t.dataset.hit); drawCount(matches()); } else if (t.dataset.fr) {
      fr[t.dataset.fr] = t.type === 'checkbox' ? t.checked : t.value; fr.skip.clear(); clearTimeout(looking); looking = setTimeout(() => { if (S && view === 'replace') drawHits(); }, 120);
    } else if (t.id === 'stitle') { cur().title = t.value; changed(); drawTree(); } else if (t.id === 'syn') { cur().synopsis = t.value; changed(); } else if (t.dataset.title) { scenes().find(s => s.id === t.dataset.title).title = t.value; changed(); drawTree(); } else if (t.dataset.syn) { scenes().find(s => s.id === t.dataset.syn).synopsis = t.value; changed(); } else if (t.id === 'find') { tally(); query = t.value.trim(); drawTree(); editor?.find(query); }
  });
  document.addEventListener('change', (e) => {
    const t = e.target;
    if (t.name === 'nk') { draft.kind = t.value; draft.color = coloursOf(t.value)[t.value ? 0 : 2][0]; drawShelf(); } else if (t.id === 'nkind') { noteOf(S.note).kind = t.value; noteChanged(S.note); draw(); $('#nkind').focus(); } else if (t.id === 'bpick') { S.beside = S.lastBeside = t.value; drawBeside(); $('#bpick').focus(); } else if (t.id === 'stage') { cur().stage = +t.value; changed(); } else if (t.name === 'format') { out.format = t.value; $('#looks').hidden = !styled(); drawPreview(); } else if (t.id === 'look') { out.look = t.value; drawPreview(); } else if (t.name === 'ch') { out.skip = t.checked ? out.skip.filter(x => x !== t.value) : [...out.skip, t.value]; drawPreview(); }
  });
  document.addEventListener('submit', (e) => { if (e.target.closest('dialog')) return; e.preventDefault(); if (e.target.closest('#export')) run(doExport, e.target); });
  document.addEventListener('keydown', (e) => {
    if ($('dialog[open]')) return;
    if (e.repeat && e.key === 'Enter' && e.target.matches('form button')) { e.preventDefault(); return; } // and so is a key held down
    if (e.key === 'Enter' && ['nt', 'na'].includes(e.target.id)) { run(A.create); return; }
    if (!S || !inBook()) return;
    if (e.key === 'Escape' && focus) { A.focus(); return; }
    if (e.key === 'Enter' && ['fr1', 'fr2'].includes(e.target.id)) { e.preventDefault(); $(e.target.id === 'fr1' ? '#fr2' : '#fr .bu-btn').focus(); return; } // one key shouldn't change the whole book
    if (e.key === 'Enter' && e.target.id === 'ntitle') { e.preventDefault(); $('#sheet textarea').focus(); return; }
    if (e.key === 'Enter' && e.target.id === 'stitle') { e.preventDefault(); editor.focus(); return; }
    if (e.key === 'Escape' && e.target.id === 'find') { query = ''; e.target.value = ''; drawTree(); editor?.find(''); editor?.focus(); return; }
    const k = e.key.toLowerCase(), row = e.target.closest?.('#tree [data-s]');
    if (row && e.altKey && /^arrow(up|down)$/.test(k)) { e.preventDefault(); nudge(row.dataset.s, k === 'arrowup' ? -1 : 1); return; }
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const act = e.shiftKey ? { n: A.addScene, ...(view === 'write' ? { s: A.snapshot, f: A.focus } : {}) }[k] : {
      f() { setFocus(false); if (!show.binder) A.binder(); $('#find').focus(); $('#find').select(); },
      h: A.replace,
      async s() { if (await save()) toast('Saved. It also saves by itself as you type.'); },
    }[k];
    if (act) { e.preventDefault(); run(act); }
  });

  // The bar between the page and the split view: drag it, or use the arrow keys.
  { const bar = $('#split'), wide = (px) => { $('#beside').style.width = `${Math.min($('#main').clientWidth * .6, Math.max(240, px))}px`; };
    bar.addEventListener('pointerdown', (e) => { bar.setPointerCapture(e.pointerId); bar.onpointermove = (m) => wide($('#beside').getBoundingClientRect().right - m.clientX); });
    bar.addEventListener('lostpointercapture', () => { bar.onpointermove = null; });
    bar.addEventListener('keydown', (e) => { const by = { ArrowLeft: 24, ArrowRight: -24 }[e.key]; if (by) { e.preventDefault(); wide($('#beside').offsetWidth + by); } }); }

  // Dragging scenes in the list. Anything else dragged onto the window, such as a file, is ignored outside the page.
  let dragging = null;
  const clear = () => document.querySelectorAll('.over,.overb').forEach(x => x.classList.remove('over', 'overb'));
  const past = (t, e) => { const r = t.getBoundingClientRect(); return t.matches('.ic') ? e.clientX > r.left + r.width / 2 : e.clientY > r.top + r.height / 2; };
  const SPOTS = '#tree [data-s],#tree [data-ch],.ic[data-s],.addc[data-add]';
  document.addEventListener('dragstart', (e) => { const t = e.target.matches?.('#tree [data-s],.ic[data-s]') && e.target; if (t) { dragging = t.dataset.s; e.dataTransfer.setData('text/x-scene', dragging); e.dataTransfer.effectAllowed = 'move'; } });
  document.addEventListener('dragover', (e) => {
    clear(); if (!dragging && e.target.closest?.('#ed')) return;
    e.preventDefault(); const t = dragging && e.target.closest?.(SPOTS);
    if (!t) e.dataTransfer.dropEffect = 'none'; else t.classList.add(t.dataset.add || (t.dataset.s && !past(t, e)) ? 'over' : 'overb');
  });
  document.addEventListener('drop', (e) => {
    if (!dragging && e.target.closest?.('#ed')) return;
    e.preventDefault(); const t = dragging && e.target.closest?.(SPOTS);
    if (!t || t.dataset.s === dragging) return;
    const after = past(t, e), [c, k] = place(dragging), [s] = c.scenes.splice(k, 1);
    if (t.dataset.s) { const [to, j] = place(t.dataset.s); to.scenes.splice(j + (after ? 1 : 0), 0, s); } else if (t.dataset.add) S.book.chapters.find(x => x.id === t.dataset.add).scenes.push(s); else S.book.chapters.find(x => x.id === t.dataset.ch).scenes.unshift(s);
    moved();
  });
  document.addEventListener('dragend', () => { dragging = null; clear(); });

  const kit = (more) => ({ ...more, $, show, turnTo, typed, changed, marks, drawTop, drawTree, drawStat, drawPanel, get S() { return S; }, get view() { return view; }, get query() { return query; }, get paper() { return shelf.settings.paper; } }), closeList = () => { show.binder = false; $('#binder').hidden = true; drawTop(); };
  const SCRIPT = window.BWScriptView.create(kit({ past, closeList, isScript: () => isScript() && !isPaper() })), PAPER = window.BWPaperView.create(kit({ closeList: () => { if (innerWidth <= 760) closeList(); }, isPaper, drawBeside, type, save, run, day, daysUntil }));

  host.on(async (what, value) => {
    if (what === 'closing') host.closing(await save());
    else if (what === 'words') { shelf.settings = (await host.invoke('shelf')).settings; editor?.respell(); } else if (what === 'look') look(value); else if (what === 'update') { shelf.latest = value; if (!S) drawShelf(); }
    else if (what === 'updating' && (value.state === 'installing' || value.pct % 20 === 0)) toast(value.state === 'installing' ? 'Saving your book and updating. Burrow Writer opens again by itself.' : `Downloading version ${value.latest}: ${value.pct}%`);
  });
  addEventListener('error', (e) => host.problem(`${e.message} (${(e.filename || '').split('/').pop()}:${e.lineno})`));
  addEventListener('unhandledrejection', (e) => host.problem(e.reason?.message || e.reason));

  run(async () => { shelf = await host.invoke('shelf'); dress(); draw(); if (shelf.books.some(b => b.id === shelf.resume)) await openBook(shelf.resume); });
}());
