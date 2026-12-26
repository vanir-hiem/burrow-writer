'use strict';
// The screens of a screenplay or stage play: the page, the beat board, the outline, the title page and the export.
// app.js shows them in place of a novel's, and does the saving. A script is one long page; its scenes are found from its headings.
(function () {
  const P = window.PM, MD = window.BWMarkdown, SC = window.BWScript, { esc, inline } = window.BWManuscript;
  const LABEL = { scene: 'Scene heading', action: 'Action', character: 'Character', paren: 'Parenthetical', dialogue: 'Dialogue', transition: 'Transition', act: 'Act' };
  const KINDS = Object.keys(LABEL);
  // What Enter and Tab give you after a line with words, and (enter0, tab0) what they turn an empty one into. As in Final Draft.
  const KEYS = {
    screen: {
      enter: { act: 'scene', scene: 'action', action: 'action', character: 'dialogue', paren: 'dialogue', dialogue: 'action', transition: 'scene' }, tab: { act: 'scene', scene: 'action', action: 'character', character: 'paren', paren: 'dialogue', dialogue: 'paren', transition: 'scene' },
      enter0: { act: 'action', scene: 'action', action: 'scene', character: 'action', paren: 'dialogue', dialogue: 'action', transition: 'action' }, tab0: { act: 'scene', scene: 'action', action: 'character', character: 'transition', paren: 'dialogue', dialogue: 'paren', transition: 'scene' },
    },
    stage: {
      enter: { act: 'scene', scene: 'action', action: 'character', character: 'dialogue', paren: 'dialogue', dialogue: 'character', transition: 'scene' }, tab: { act: 'scene', scene: 'action', action: 'action', character: 'paren', paren: 'dialogue', dialogue: 'paren', transition: 'scene' },
      enter0: { act: 'action', scene: 'action', action: 'scene', character: 'action', paren: 'dialogue', dialogue: 'character', transition: 'action' }, tab0: { act: 'scene', scene: 'action', action: 'character', character: 'action', paren: 'dialogue', dialogue: 'paren', transition: 'scene' },
    },
  };
  const { em, strong } = window.BWEditor.marks;
  const schema = new P.Schema({
    nodes: {
      doc: { content: 'line+' }, text: {},
      line: {
        content: 'text*', attrs: { k: { default: 'action' }, syn: { default: '' }, st: { default: null } },
        parseDOM: ['p', 'div', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6'].map(tag => ({ tag, getAttrs: (e) => ({ k: KINDS.find(k => e.classList.contains(`l-${k}`)) || 'action', syn: e.dataset.syn || '' }) })),
        toDOM: (n) => ['p', { class: `l-${n.attrs.k}`, ...(n.attrs.syn ? { 'data-syn': n.attrs.syn } : {}) }, 0],
      },
    },
    marks: { em, strong },
  });
  const L = schema.nodes.line, line = (k, more) => L.create({ k, ...more });
  const content = (runs) => runs.filter(r => r.t).map(r => schema.text(r.t, [...(r.i ? [schema.marks.em.create()] : []), ...(r.b ? [schema.marks.strong.create()] : [])]));
  const toDoc = (lines) => schema.nodes.doc.create(null, lines.map(({ k, syn = '', st = null, runs }) => L.create({ k, syn, st }, content(runs))));
  const known = new WeakMap(); // ProseMirror keeps the nodes that didn't change, so only a changed line is read and laid out again
  function lineOf(n) {
    let l = known.get(n);
    if (!l) { const runs = []; n.forEach(c => runs.push({ t: c.text, b: c.marks.some(m => m.type.name === 'strong'), i: c.marks.some(m => m.type.name === 'em') })); known.set(n, l = { ...n.attrs, runs: MD.normalize(runs) }); }
    return l;
  }
  const linesOf = (doc) => { const out = []; doc.forEach(n => out.push(lineOf(n))); return out; };

  function create(app) {
    const { $, show, turnTo } = app, S = () => app.S, stage = () => S().book.kind === 'stage';
    const label = (k) => (stage() && k === 'action' ? 'Stage direction' : LABEL[k]), kindsOf = () => KINDS.filter(k => !stage() || k !== 'transition');
    const HINT = () => ({ scene: stage() ? 'Scene 1' : 'Int. or ext. The place - the time', action: stage() ? 'What we see on stage' : 'What we see and hear', character: 'Who speaks', paren: 'how they say it', dialogue: 'What they say', transition: 'Cut to:', act: 'Act one' });
    const out = { format: 'pdf', title: true, nums: false };
    let sv = null; // the page, while it is on the screen

    // ---- page breaks, CONT'D and the hint on an empty line ----
    const info = new P.Plugin({
      state: { init: (_, s) => measure(s.doc), apply: (tr, old) => (tr.docChanged ? measure(tr.doc) : old) },
      props: { decorations(s) {
        const { set } = this.getState(s), at = here(s), q = app.query.toLowerCase(), more = [P.Decoration.node(at.pos, at.pos + at.node.nodeSize, { class: 'now', ...(at.node.content.size ? {} : { 'data-ph': HINT()[at.node.attrs.k] }) })];
        if (q) s.doc.forEach((x, pos) => { const t = x.textContent.toLowerCase(); for (let k = t.indexOf(q); k >= 0; k = t.indexOf(q, k + q.length)) more.push(P.Decoration.inline(pos + 1 + k, pos + 1 + k + q.length, { class: 'hit' })); });
        return set.add(s.doc, more);
      } },
    });
    function measure(doc) {
      const p = SC.paginate(linesOf(doc), S().book.kind), deco = [], breaks = new Map(p.breaks.map(b => [b.i, []])); for (const b of p.breaks) breaks.get(b.i).push(b);
      doc.forEach((n, pos, i) => {
        for (const b of breaks.get(i) || []) {
          deco.push(P.Decoration.widget(b.o === null ? pos : pos + 1 + b.o, () => { const d = document.createElement('span'); d.className = 'pb'; d.contentEditable = 'false'; d.innerHTML = `<span>Page ${b.page}</span>`; return d; }, { side: -1, key: `pb${b.page}${b.o === null}` }));
        }
        const t = n.textContent, mark = [p.again.has(i) && 'again', /in:$/i.test(t) && 'in', !n.content.size && 'none'].filter(Boolean).join(' ');
        if (mark) deco.push(P.Decoration.node(pos, pos + n.nodeSize, { class: mark }));
        for (const m of t.matchAll(/\[\[.*?\]\]/g)) deco.push(P.Decoration.inline(pos + 1 + m.index, pos + 1 + m.index + m[0].length, { class: 'nt' }));
      });
      return { ...p, set: P.DecorationSet.create(doc, deco) };
    }

    // ---- the open script: one editor state that every screen reads and changes, so undo works across them ----
    // The line the cursor is in. With everything selected there is none, so the first.
    function here(s) { const { $from } = s.selection; return $from.depth ? { node: $from.parent, pos: $from.before(), i: $from.index(0) } : { node: s.doc.firstChild, pos: 0, i: 0 }; }
    function pm() {
      const s = S(); if (s.pm) return s.pm;
      const { lines } = SC.read(s.texts[s.sel]); if (lines.length === 1 && !s.texts[s.sel].trim() && stage()) lines[0].k = 'act';
      s.pm = P.EditorState.create({ doc: toDoc(lines), plugins: [
        P.inputRules({ rules: [...P.smartQuotes, P.ellipsis] }), P.history({ newGroupDelay: 800 }),
        P.keymap({ Enter: enter, Tab: tab, 'Mod-b': P.toggleMark(schema.marks.strong), 'Mod-i': P.toggleMark(schema.marks.em), 'Mod-z': P.undo, 'Mod-y': P.redo, 'Shift-Mod-z': P.redo, ...Object.fromEntries(KINDS.map((k, i) => [`Mod-${i + 1}`, become(k)])) }),
        P.keymap(P.baseKeymap), info] });
      return s.pm;
    }
    const pages = () => info.getState(pm()), lines = () => linesOf(pm().doc);
    function dispatch(tr) {
      const s = S(), was = sceneNow()?.n; s.pm = pm().apply(tr); sv?.updateState(s.pm);
      if (tr.docChanged) app.typed(s.sel);
      if (app.view !== 'write') return;
      markTree(); drawKind(); app.drawStat(); app.marks(); if (show.tab === 'scene' && sceneNow()?.n !== was) app.drawPanel();
    }
    const become = (k) => (state, go) => { const tr = state.tr, { from, to } = state.selection; state.doc.nodesBetween(from, to, (n, pos) => { if (n.type === L) tr.setNodeMarkup(pos, null, { ...n.attrs, k }); return false; }); go?.(tr); return true; };
    function after(state, go, k) { const { node, pos } = here(state), at = pos + node.nodeSize, tr = state.tr.insert(at, line(k)); go?.(tr.setSelection(P.TextSelection.create(tr.doc, at + 1)).scrollIntoView()); return true; }
    function enter(state, go) {
      const K = KEYS[S().book.kind], { $from, empty } = state.selection;
      if (!empty) { const tr = state.tr.deleteSelection(), at = tr.selection.$from; if (at.parent.type === L) tr.split(at.pos); go?.(tr.scrollIntoView()); return true; }
      const { node: n, pos } = here(state), { k } = n.attrs, t = n.textContent.trim(), end = pos + n.nodeSize;
      if (!t) return become(K.enter0[k])(state, go);
      if (!$from.parentOffset) { go?.(state.tr.insert(pos, line(k === 'scene' ? 'action' : k)).scrollIntoView()); return true; } // room above, without moving the heading's own notes
      if ($from.parentOffset < n.content.size) { go?.(state.tr.split($from.pos, 1, [{ type: L, attrs: { k: k === 'scene' ? 'action' : k } }]).scrollIntoView()); return true; }
      if (!stage() && k === 'action' && /^[A-Z ]+TO:$/.test(t)) { const tr = state.tr.setNodeMarkup(pos, null, { k: 'transition' }).insert(end, line('scene')); go?.(tr.setSelection(P.TextSelection.create(tr.doc, end + 1)).scrollIntoView()); return true; }
      return after(state, go, K.enter[k]);
    }
    function tab(state, go) { const K = KEYS[S().book.kind], { node: n } = here(state), { k } = n.attrs; return n.content.size ? after(state, go, K.tab[k]) : become(K.tab0[k])(state, go); }

    // ---- scenes, found from the headings ----
    // Pieces in order: an act (or whatever comes before the first heading) or a scene, each up to the next piece.
    function pieces() {
      const list = [], { at } = pages(); let n = 0;
      pm().doc.forEach((node, pos, i) => {
        const { k, syn, st } = node.attrs, t = node.textContent.trim(), head = k === 'act' || k === 'scene';
        if (head || !list.length) list.push({ act: k !== 'scene', k, t: !head ? '' : SC.HEAD.test(t) ? SC.up(t) : t, syn, st, pos, from: i, page: at[i], who: new Set(), p: list.length, ...(k === 'scene' ? { n: n++ } : {}) });
        const x = list.at(-1); x.end = pos + node.nodeSize; x.to = i; if (!head && t) x.written = true; if (k === 'character' && t) x.who.add(SC.speaker(lineOf(node)));
      });
      return list;
    }
    const scenes = () => pieces().filter(x => !x.act), sceneNow = () => { const { i } = here(pm()); return scenes().find(x => x.from <= i && i <= x.to); };
    const placeOf = (t) => t.replace(/^((int|ext|est|i\/e)\.?(\/(int|ext)\.?)?)\s+/i, '').trim() || 'Untitled scene';
    const names = (x) => [...x.who].map(w => w.toLowerCase().replace(/(^|[\s'’.-])\p{L}/gu, c => c.toUpperCase())).join(', ');
    const sizeOf = (x) => SC.size(lines().slice(x.from, x.to + 1), S().book.kind);
    const inPages = (v) => { const e = Math.max(1, Math.round(v * 8)); return `${Math.floor(e / 8) || ''}${['', '⅛', '¼', '⅜', '½', '⅝', '¾', '⅞'][e % 8]}`; };
    const pagesOf = (x) => { const v = sizeOf(x); return `${inPages(v)} page${v > 1.06 ? 's' : ''}`; };
    const far = (x) => x.st ?? (x.written ? 1 : 0); // how far along: only kept when someone picks it
    // A scene trades places with the piece before or after it; past an act's name, it joins that act.
    function swap(p, d) {
      const all = pieces(), q = p + d; if (!all[q] || (!q && all[q].act)) return p;
      const [a, b] = d < 0 ? [all[q], all[p]] : [all[p], all[q]], { doc } = pm();
      dispatch(pm().tr.replaceWith(a.pos, b.end, doc.slice(b.pos, b.end).content.append(doc.slice(a.pos, a.end).content))); return q;
    }
    function moveTo(p, q, below) {
      if (p === q) return; const all = pieces(), x = all[p], y = all[q], { doc } = pm(), to = below ? y.end : y.pos; if (to === x.pos || to === x.end) return;
      const moved = doc.slice(x.pos, x.end).content; // one replacement, so the page is never without a line
      dispatch(to < x.pos ? pm().tr.replaceWith(to, x.end, moved.append(doc.slice(to, x.pos).content)) : pm().tr.replaceWith(x.pos, to, doc.slice(x.end, to).content.append(moved)));
    }
    function goTo(p) {
      const x = pieces()[p]; if (app.view !== 'write') turnTo('write');
      const { doc } = pm(), q = app.query.toLowerCase(); let from = x.pos + 1 + doc.nodeAt(x.pos).content.size, to = from;
      if (q) doc.nodesBetween(x.pos, x.end, (n, pos) => { const k = to === from && n.type === L ? n.textContent.toLowerCase().indexOf(q) : -1; if (k >= 0) { from = pos + 1 + k; to = from + q.length; } return false; });
      dispatch(pm().tr.setSelection(P.TextSelection.create(doc, from, to)));
      const e = sv.nodeDOM(doc.resolve(from).before()), box = $('#paper'); box.scrollTop += e.getBoundingClientRect().top - box.getBoundingClientRect().top - 40; sv.focus();
    }
    const attr = (n, a) => { const x = scenes()[n]; dispatch(pm().tr.setNodeMarkup(x.pos, null, { ...pm().doc.nodeAt(x.pos).attrs, ...a })); };
    function heading(n, t) { const { pos } = scenes()[n], at = pos + 1, end = at + pm().doc.nodeAt(pos).content.size; dispatch(t ? pm().tr.insertText(t, at, end) : pm().tr.delete(at, end)); }
    const add = (k, at) => { dispatch(pm().tr.insert(at, line(k))); return pieces().find(x => x.pos === at).p; };

    // ---- the list on the left ----
    function tree() {
      const q = app.query.toLowerCase(), all = pieces(), { doc } = pm(), hit = (x) => !q || `${x.syn}\n${doc.textBetween(x.pos, x.end, '\n')}`.toLowerCase().includes(q), now = app.view === 'write' ? sceneNow()?.n : -1;
      if (q && !all.some(hit)) return '<p>Nothing in this script matches. Try a shorter word.</p>';
      return (q ? '' : `<button class="bu-tab tp" data-v="title" aria-current="${app.view === 'title'}"><span>Title page</span></button>`) + all.map(x => (x.act
        ? ((x.k === 'act' && !q) || (q && hit(x)) ? `<h3><button data-p="${x.p}"><span>${esc(x.t || (x.k === 'act' ? 'Untitled act' : 'Opening'))}</span></button></h3>` : '')
        : hit(x) ? `<button class="bu-tab" draggable="true" data-p="${x.p}" data-n0="${x.n}" aria-current="${x.n === now}" title="${esc(x.t || 'Untitled scene')}"><span>${esc(placeOf(x.t))}</span><small>${x.written ? x.page : ''}</small></button>` : '')).join('');
    }
    function markTree() { const n = sceneNow()?.n; for (const b of document.querySelectorAll('#tree [data-n0]')) { const v = String(+b.dataset.n0 === n); if (b.getAttribute('aria-current') !== v) b.setAttribute('aria-current', v); } }

    // ---- the page. Gives back the same handles as a novel's editor. ----
    function drawPage() {
      sv?.destroy();
      $('#view').innerHTML = `<div id="tools" role="toolbar" aria-label="Formatting"><label for="kind">This line is</label><select id="kind" class="bu-field">${kindsOf().map(k => `<option value="${k}">${label(k)}</option>`).join('')}</select>
<button class="bu-btn3 bu-sq" data-x="bold" aria-label="Bold" title="Bold (Ctrl+B)"><b>B</b></button><button class="bu-btn3 bu-sq" data-x="italic" aria-label="Italic" title="Italic (Ctrl+I)"><i>I</i></button>
<button class="bu-btn3" data-x="undo" title="Ctrl+Z">Undo</button><button class="bu-btn3" data-x="redo" title="Ctrl+Y">Redo</button><span class="sp"></span>
<button class="bu-btn3" data-a="smaller" aria-label="Smaller text">A−</button><button class="bu-btn3" data-a="bigger" aria-label="Larger text">A+</button><button class="bu-btn3" data-a="snapshot" title="Ctrl+Shift+S">Take snapshot</button><button class="bu-btn3" data-a="focus" title="Hide everything but the page (Ctrl+Shift+F)">Focus</button><button class="bu-btn3" data-a="split" aria-pressed="false" title="Show a note or a picture beside the page">Split view</button><button class="bu-btn3" data-a="panel" aria-pressed="${show.panel}">Details</button></div>
<div id="paper" data-bu-still><div id="sheet" class="script ${S().book.kind}"><div id="ed"></div></div></div><div id="stat"></div>`;
      const view = sv = new P.EditorView($('#ed'), {
        state: pm(), dispatchTransaction: dispatch, attributes: { role: 'textbox', 'aria-multiline': 'true', 'aria-label': 'Script. Tab changes the kind of line; Shift and Tab leaves the page.', spellcheck: 'true' },
        handleTextInput(v, from, to, t) { // "int." or "ext." starts a scene
          const { node: n, pos } = here(v.state); if (t !== '.' || stage() || n.attrs.k !== 'action' || !/^(int|ext|i\/e)$/i.test(n.textContent)) return false;
          dispatch(v.state.tr.insertText('.', from, to).setNodeMarkup(pos, null, { ...n.attrs, k: 'scene' })); return true;
        },
        clipboardTextParser: (t) => /[\r\n]/.test(t) && new P.Slice(toDoc(SC.read(t).lines).content, 1, 1),
        clipboardTextSerializer: (s) => (s.content.childCount > 1 ? SC.write(linesOf(s.content)) : s.content.textBetween(0, s.content.size)),
      });
      drawKind();
      const RUN = { undo: P.undo, redo: P.redo, bold: P.toggleMark(schema.marks.strong), italic: P.toggleMark(schema.marks.em) };
      return {
        current: () => S().sel, park() { if (sv === view) sv = null; view.destroy(); }, focus: () => view.focus(),
        toEnd() { dispatch(pm().tr.setSelection(P.TextSelection.atEnd(pm().doc)).scrollIntoView()); view.focus(); },
        find: () => view.updateState(S().pm), run(x) { RUN[x](pm(), dispatch); view.focus(); },
        active(x) { const m = schema.marks[{ bold: 'strong', italic: 'em' }[x]], { from, to, empty, $from } = pm().selection; return !!(empty ? m.isInSet(pm().storedMarks || $from.marks()) : pm().doc.rangeHasMark(from, to, m)); },
        respell() { const d = view.dom; d.spellcheck = false; setTimeout(() => { d.spellcheck = true; }, 60); }, spelling(on) { view.dom.spellcheck = on; },
      };
    }
    function drawKind() { const e = $('#kind'); if (e) e.value = here(pm()).node.attrs.k; }

    // ---- the beat board, the outline and the title page ----
    function drawBoard() {
      const top = $('#board')?.scrollTop || 0, acts = []; for (const x of pieces()) if (x.act) acts.push({ ...x, list: [] }); else { if (!acts.length) acts.push({ t: '', list: [] }); acts.at(-1).list.push(x); acts.at(-1).end = x.end; }
      const card = (x) => `<article class="ic" data-bu-object draggable="true" data-p="${x.p}"><input data-h="${x.n}" aria-label="Scene heading" placeholder="No heading yet" maxlength="200" value="${esc(x.t)}"><textarea data-y="${x.n}" aria-label="What happens" placeholder="What happens?" maxlength="5000">${esc(x.syn)}</textarea>
<footer><span>${x.written ? pagesOf(x) : 'Not written yet'}</span><button class="bu-btn3" data-sw="-1" title="Move earlier">Earlier</button><button class="bu-btn3" data-sw="1" title="Move later">Later</button><button class="bu-btn2" data-p="${x.p}">${x.written ? 'Open' : 'Write it'}</button></footer></article>`;
      $('#view').innerHTML = `<div id="board" data-bu-still>${acts.map(a => `${a.k === 'act' ? `<h2>${esc(a.t || 'Untitled act')}</h2>` : ''}<div class="cards">${a.list.map(card).join('')}<button class="addc bu-btn3" data-beat="${a.end}">Add a beat</button></div>`).join('')}</div><div id="stat"></div>`;
      $('#board').scrollTop = top; app.drawStat();
    }
    function drawOutline() {
      const all = pieces(), row = (t, syn, who, v, c = '') => `<tr${c}><td>${t}</td><td>${esc(syn)}</td><td>${esc(who)}</td><td data-num>${v ? inPages(v) : ''}</td></tr>`;
      const act = (p) => { let v = 0; for (let i = p; i === p || (all[i] && !all[i].act); i++) if (all[i].written) v += sizeOf(all[i]); return v; };
      $('#view').innerHTML = `<div id="outline" tabindex="0"><table class="bu-table"><thead><tr><th>Scene</th><th>What happens</th><th>Who speaks</th><th data-num>Pages</th></tr></thead><tbody>${all.map(x => (x.act ? row(esc(x.t || (x.k === 'act' ? 'Untitled act' : 'Opening')), '', '', act(x.p), ' class="ch"') : row(`<button class="lk" data-p="${x.p}">${esc(x.t || 'Untitled scene')}</button>`, x.syn, names(x), x.written && sizeOf(x)))).join('')}</tbody></table></div><div id="stat"></div>`;
      app.drawStat();
    }
    function drawTitle() {
      const b = S().book, f = (k, l, ph) => `<input data-tp="${k}" aria-label="${l}" placeholder="${ph}" maxlength="200" value="${esc(b[k])}">`;
      $('#view').innerHTML = `<div id="paper" data-bu-still><div id="tpage" class="pg" data-bu-object>${f('title', 'Title', 'Title')}<p>${stage() ? 'by' : 'Written by'}</p>${f('author', 'Written by', 'Your name')}${f('source', 'Based on', 'Based on… (optional)')}<div>${f('contact', 'How to reach you', 'How to reach you (optional)')}</div></div></div><div id="stat"></div>`;
      app.drawStat();
    }

    // ---- details, and the line at the bottom ----
    function panel() {
      const x = sceneNow(); if (!x) return '<p class="mute">Put the cursor in a scene to see its details.</p>';
      return `<h2 class="bu-title">${esc(placeOf(x.t))}</h2><label for="ssyn">What happens</label><textarea id="ssyn" data-y="${x.n}" class="bu-field" rows="4" maxlength="5000">${esc(x.syn)}</textarea><label for="sst">How far along</label><select id="sst" data-st="${x.n}" class="bu-field">${SC.STAGES.map((t, k) => `<option value="${k}"${k === far(x) ? ' selected' : ''}>${t}</option>`).join('')}</select><p class="lb">Who speaks</p><p>${esc(names(x)) || 'Nobody yet'}</p><p class="lb">Length</p><p>${x.written ? pagesOf(x) : 'Not written yet'}</p>`;
    }
    function stat() {
      const { at, pages: all, length } = pages(), K = KEYS[S().book.kind], { node: n, i } = here(pm()), z = n.content.size ? '' : '0', gives = (key) => `<span class="next"><kbd>${key}</kbd> ${label(K[key.toLowerCase() + z][n.attrs.k])}</span>`;
      return `${app.view === 'write' ? `<span>Page ${at[i]} of ${all.length}</span>${gives('Enter')}${gives('Tab')}` : `<span>${(Math.floor(length * 10 + 0.001) / 10).toLocaleString()} pages</span>`}<button class="r" data-a="saved"></button>`;
    }

    // ---- export: the pages exactly as they will print ----
    function drawExport() {
      const kinds = [['pdf', 'PDF', 'For reading, printing and sending in'], ...(stage() ? [['word', 'Word document', 'For teachers and theatres that ask for one']] : [['fdx', 'Final Draft (FDX)', 'For people who work in Final Draft']]), ['fountain', 'Fountain', 'Plain text that other script apps open']];
      if (!kinds.some(k => k[0] === out.format)) out.format = 'pdf';
      const box = (k, t) => `<label class="bu-check"><input type="checkbox" data-os="${k}"${out[k] ? ' checked' : ''}><span>${t}</span></label>`;
      $('#view').innerHTML = `<div id="export"><form><h1 class="bu-say">Export</h1><fieldset><legend>File type</legend>${kinds.map(([k, t, d]) => `<label class="bu-check"><input type="radio" name="sf" value="${k}"${out.format === k ? ' checked' : ''}><span>${t}<small>${d}</small></span></label>`).join('')}</fieldset>
<fieldset><legend>Include</legend>${box('title', 'Title page')}<div id="numbers">${box('nums', 'Scene numbers<small>Only needed once filming is planned</small>')}</div></fieldset><button type="submit" class="bu-btn bu-big">Export</button></form><div id="prev" tabindex="0" role="group" aria-label="Preview"></div></div>`;
      drawSheets();
    }
    function drawSheets() {
      const { book } = S(), n = pages().pages.length, all = SC.sheets(book, lines(), { ...out, nums: out.nums && !stage() }), MOST = 12; $('#numbers').hidden = stage() || out.format === 'fountain';
      $('#prev').innerHTML = out.format === 'fountain' ? `<div class="pg md long" data-bu-object>${esc(SC.toFountain(book, lines(), out))}</div>`
        : `<p class="mute">${n} page${n > 1 ? 's' : ''}, laid out as ${stage() ? 'the Dramatists Guild’s traditional play format' : 'a standard US screenplay'}.${all.length > MOST ? ` The first ${MOST} are shown.` : ''}</p>${all.slice(0, MOST).map(s => `<pre class="pg sc" data-bu-object>${s.map(inline).join('\n')}</pre>`).join('')}`;
    }

    // ---- find and replace: each scene's lines, and what happens in it ----
    function spots(plainOf) {
      return pieces().flatMap(x => {
        const where = x.act ? x.t || 'Opening' : placeOf(x.t), now = () => lines().slice(x.from, x.to + 1).map(l => l.runs), blocks = now().map(runs => ({ type: 'p', runs }));
        const text = { key: `l${x.p}`, where, blocks, get: () => JSON.stringify(now()), join: (bs) => JSON.stringify(bs.map(b => b.runs)), set(v) {
          const tr = pm().tr, want = JSON.parse(v), is = now(); pm().doc.forEach((n, pos, i) => { const k = i - x.from; if (k >= 0 && k < want.length && JSON.stringify(want[k]) !== JSON.stringify(is[k])) tr.replaceWith(tr.mapping.map(pos + 1), tr.mapping.map(pos + 1 + n.content.size, -1), content(want[k])); }); dispatch(tr);
        } };
        return x.act ? [text] : [text, plainOf(`y${x.p}`, `${where} (what happens)`, () => scenes()[x.n].syn, (t) => attr(x.n, { syn: t }))];
      });
    }

    // ---- events ----
    document.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!app.isScript() || !b || b.closest('dialog')) return;
      const d = b.dataset;
      if (d.sw) { const p = swap(+b.closest('.ic').dataset.p, +d.sw); drawBoard(); $(`.ic[data-p="${p}"] [data-sw="${d.sw}"]`)?.focus(); } else if (d.beat) { const p = add('scene', +d.beat); drawBoard(); $(`.ic[data-p="${p}"] input`).focus(); } else if (d.p) { if (innerWidth <= 760) app.closeList(); goTo(+d.p); }
    });
    document.addEventListener('input', (e) => {
      if (!app.isScript()) return; const t = e.target, d = t.dataset;
      if (d.h) heading(+d.h, t.value); else if (d.y) attr(+d.y, { syn: t.value.replace(/\n/g, ' ') }); else if (d.tp) { S().book[d.tp] = t.value; app.changed(); app.drawTop(); }
    });
    document.addEventListener('change', (e) => {
      if (!app.isScript()) return; const t = e.target, d = t.dataset;
      if (t.id === 'kind') { become(t.value)(pm(), dispatch); sv.focus(); } else if (d.st) attr(+d.st, { st: +t.value }); else if (d.os) { out[d.os] = t.checked; drawSheets(); } else if (t.name === 'sf') { out.format = t.value; drawSheets(); }
    });
    document.addEventListener('keydown', (e) => {
      const row = app.isScript() && e.altKey && /^Arrow(Up|Down)$/.test(e.key) && e.target.closest?.('#tree [data-n0]'); if (!row) return;
      e.preventDefault(); const p = swap(+row.dataset.p, e.key === 'ArrowUp' ? -1 : 1); app.drawTree(); if (app.view === 'board') drawBoard(); $(`#tree [data-p="${p}"]`)?.focus();
    });
    let from = null; const CARD = '.ic[data-p],#tree [data-n0]', spot = (e) => from !== null && e.target.closest?.(CARD);
    document.addEventListener('dragstart', (e) => { const t = app.isScript() && e.target.matches?.(CARD) && e.target; if (t) { from = +t.dataset.p; e.dataTransfer.setData('text/x-scene', 'x'); e.dataTransfer.effectAllowed = 'move'; } });
    document.addEventListener('dragover', (e) => { const t = spot(e); if (t) { e.dataTransfer.dropEffect = 'move'; t.classList.add(app.past(t, e) ? 'overb' : 'over'); } });
    document.addEventListener('drop', (e) => { const t = spot(e); if (t) { moveTo(from, +t.dataset.p, app.past(t, e)); from = null; app.drawTree(); if (app.view === 'board') drawBoard(); } });
    document.addEventListener('dragend', () => { from = null; });

    return {
      drawPage, tree, panel, stat, spots, out,
      draw: () => ({ board: drawBoard, outline: drawOutline, title: drawTitle, export: drawExport }[app.view]()),
      text: () => SC.write(lines()),
      reset() { S().pm = null; sv?.updateState(pm()); }, // after its text or kind was changed from elsewhere
      addScene: () => goTo(add('scene', app.view === 'write' && sceneNow() ? sceneNow().end : pm().doc.content.size)),
      addAct: () => goTo(add('act', pm().doc.content.size)),
    };
  }
  window.BWScriptView = { create };
}());
