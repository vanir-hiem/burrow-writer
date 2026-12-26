'use strict';
// The screens of a school paper: the page, the sources, the check and the export. app.js shows them in place of a novel's, and does the saving.
// They have the same handles as scriptview.js. The style's own words (citations, first page, list) are worked out by cite.js and essay.js, never typed into the text.
(function () {
  const P = window.PM, MD = window.BWMarkdown, C = window.BWCite, ES = window.BWEssay, { esc, inline } = window.BWManuscript, { ask, toast } = window.UI;
  const { em, strong } = window.BWEditor.marks, num = (n) => Math.round(n).toLocaleString();
  let say = () => ''; // a citation's words as they are on the page now, for copying to another program
  const schema = new P.Schema({
    nodes: {
      doc: { content: 'block+' }, text: { group: 'inline' },
      para: { group: 'block', content: 'inline*', parseDOM: [{ tag: 'p' }], toDOM: () => ['p', 0] },
      head: { group: 'block', content: 'inline*', marks: 'em', attrs: { l: { default: 1 } }, parseDOM: [1, 2, 3, 4, 5, 6].map(n => ({ tag: `h${n}`, attrs: { l: n < 3 ? 1 : 2 } })), toDOM: (n) => [n.attrs.l === 1 ? 'h2' : 'h3', 0] },
      quote: { group: 'block', content: 'inline*', parseDOM: [{ tag: 'blockquote' }], toDOM: () => ['blockquote', 0] },
      br: { group: 'inline', inline: true, selectable: false, parseDOM: [{ tag: 'br' }], toDOM: () => ['br'], leafText: () => '\n' },
      cite: {
        group: 'inline', inline: true, atom: true, selectable: false, marks: '', attrs: { id: {}, p: { default: '' }, named: { default: false } }, leafText: (n) => say(n.attrs),
        parseDOM: [{ tag: 'span[data-cite]', priority: 60, getAttrs: (e) => (/^\w{1,40}$/.test(e.dataset.cite) ? { id: e.dataset.cite, p: (e.dataset.p || '').replace(/[\]\n]/g, '').slice(0, 40), named: 'named' in e.dataset } : false) }],
        toDOM: (n) => ['span', { 'data-cite': n.attrs.id, ...(n.attrs.p && { 'data-p': n.attrs.p }), ...(n.attrs.named && { 'data-named': '' }) }, say(n.attrs)],
      },
    },
    marks: { em, strong },
  });
  const N = schema.nodes, M = schema.marks;

  // ---- our blocks (essay.js) <-> ProseMirror ----
  const kids = (runs, head) => runs.flatMap(r => {
    if (r.c) return [N.cite.create(r.c)];
    const marks = [...(r.i ? [M.em.create()] : []), ...(r.b && !head ? [M.strong.create()] : [])];
    return r.t.split(/(\n)/).filter(Boolean).map(t => (t === '\n' ? N.br.create(null, null, marks) : schema.text(t, marks)));
  });
  function toDoc(md) {
    const list = ES.parse(md).map(b => (b.type === 'h' ? N.head.create({ l: b.level }, kids(b.runs, true)) : (b.type === 'quote' ? N.quote : N.para).create(null, kids(b.runs))));
    return N.doc.create(null, list.length ? list : [N.para.create()]);
  }
  const known = new WeakMap(); // ProseMirror keeps the nodes that didn't change, so only a changed paragraph is read again
  function read(n) {
    let x = known.get(n); if (x) return x;
    const runs = []; n.forEach(c => runs.push(c.type === N.cite ? { c: { ...c.attrs } } : { t: c.isText ? c.text : '\n', b: c.marks.some(m => m.type === M.strong), i: c.marks.some(m => m.type === M.em) }));
    const block = { type: n.type === N.head ? 'h' : n.type === N.quote ? 'quote' : 'p', level: n.attrs.l, runs }, flat = ES.flat(runs);
    known.set(n, x = { block, flat, moves: ES.moves(flat), words: MD.countText(ES.text(block)) }); return x;
  }
  const all = (doc) => { const out = []; doc.forEach(n => out.push(read(n))); return out; };
  const toMd = (doc) => ES.serialize(all(doc).map(x => x.block));
  const LONG = { mla: [60, 'about 60 words (more than four lines)'], apa: [40, '40 words'], chicago: [100, '100 words'] }; // from here a quotation stands on its own

  function create(app) {
    const { $, show, turnTo } = app, S = () => app.S, B = () => S().book, I = () => B().paper, SRC = () => B().sources, style = () => ES.styleOf(B()), uid = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), b => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join('');
    const out = { format: 'word' }, srcOf = (id) => SRC().find(s => s.id === id), label = (s) => `${s.authors.map(a => a.l).filter(Boolean).join(', ') || 'No author'}${s.y ? `, ${s.y}` : ''}`;
    let sv = null, pick = null, cites = [], gone = [], laid = { text: [], notes: [], list: [] }, pages = 0, later, last = 0;

    // ---- the open paper ----
    function pm() {
      const s = S(); if (s.pm) return s.pm;
      s.pm = P.EditorState.create({ doc: toDoc(s.texts[s.sel]), plugins: [P.inputRules({ rules: [...P.smartQuotes, P.ellipsis, P.emDash] }), P.history({ newGroupDelay: 800 }),
        P.keymap({ 'Mod-b': P.toggleMark(M.strong), 'Mod-i': P.toggleMark(M.em), 'Mod-z': P.undo, 'Mod-y': P.redo, 'Shift-Mod-z': P.redo, 'Shift-Mod-k': citeKey, 'Shift-Enter': lineBreak, Enter: after }), P.keymap(P.baseKeymap), marked] });
      pages = 0; last = 0; lay(); return s.pm;
    }
    // Search hits, and in Chicago the letters that print on the other side of a note's number.
    const marked = new P.Plugin({ props: { decorations(s) {
      const q = app.query.toLowerCase(), l = gone.map(([a, z]) => P.Decoration.inline(a, z, { class: 'gone' }));
      if (q) s.doc.descendants((n, pos) => { if (n.isText) { const t = n.text.toLowerCase(); for (let k = t.indexOf(q); k >= 0; k = t.indexOf(q, k + q.length)) l.push(P.Decoration.inline(pos + k, pos + k + q.length, { class: 'hit' })); } });
      return P.DecorationSet.create(s.doc, l);
    } } });
    function after(st, go) { // Enter at the end of a heading or a long quotation carries on with a paragraph
      const { $from, empty } = st.selection; if (!empty || $from.parent.type === N.para || $from.parentOffset < $from.parent.content.size) return false;
      const at = $from.after(), tr = st.tr.insert(at, N.para.create()); go?.(tr.setSelection(P.TextSelection.create(tr.doc, at + 1)).scrollIntoView()); return true;
    }
    function lineBreak(st, go) { if (st.selection.$from.parent.type !== N.head) go?.(st.tr.replaceSelectionWith(N.br.create()).scrollIntoView()); return true; }
    function citeKey(st) { const { $from, empty } = st.selection; app.run(cite, empty && $from.nodeAfter?.type === N.cite ? $from.pos : null); return true; }
    function dispatch(tr) {
      const s = S(), was = tr.docChanged && total(); s.pm = pm().apply(tr); if (tr.docChanged) lay();
      sv?.updateState(s.pm); if (tr.docChanged) { dress(); record(total() - was); app.typed(s.sel); }
      if (app.view === 'write') { drawKind(); app.marks(); }
    }
    const total = () => all(pm().doc).reduce((n, x) => n + x.words, 0);
    // How the paper was written, for every paper: words added and cut, time spent typing, and under which headings. It stays in the paper's own folder.
    function record(n) {
      const now = Date.now(), d = app.day(), log = B().log; let x = log.at(-1); if (x?.d !== d) log.push(x = { d, added: 0, cut: 0, sec: 0, at: [] });
      if (n > 0) x.added += n; else x.cut -= n;
      if (last && now - last < 120e3) x.sec += (now - last) / 1000; last = now;
      const { doc, selection: { $from } } = pm(); let k = $from.index(0), t = ''; if ($from.parent.type === N.head) return;
      while (k >= 0 && doc.maybeChild(k)?.type !== N.head) k--; t = k < 0 ? 'Opening' : doc.child(k).textContent.trim().slice(0, 200);
      if (t && x.at.length < 12 && !x.at.includes(t)) x.at.push(t);
      app.changed();
    }
    // Works out every citation, note and list entry again.
    function lay() {
      const { doc } = S().pm, list = all(doc), chicago = style() === 'chicago'; cites = []; gone = [];
      doc.forEach((n, pos, k) => { const { flat, moves } = list[k]; if (chicago) gone.push(...moves.hide.map(([a, z]) => [pos + 1 + a, pos + 1 + z])); flat.forEach((x, j) => { if (x.c) cites.push({ pos: pos + 1 + j, lead: chicago ? moves.lead.get(j) || '' : '' }); }); });
      ES.citesOf(list.map(x => x.flat)).forEach((c, k) => Object.assign(cites[k], c)); laid = C.paper(style(), SRC(), cites);
      say = (a) => { const k = cites.findIndex(c => c.id === a.id && c.p === a.p && c.named === a.named); return k < 0 ? '' : MD.text({ runs: laid.text[k] }); };
    }
    // Puts them on the page. The document itself only holds which source and which page.
    const put = (e, h) => { if (e && e.shown !== h) { e.innerHTML = h; e.shown = h; } };
    function dress() {
      if (!sv) return;
      document.querySelectorAll('#ed .cite').forEach((e, k) => { const t = laid.text[k] || [], c = cites[k]; put(e, style() === 'chicago' ? `${c?.lead || ''}<sup>${inline(t) || '+'}</sup>` : inline(t) || '<small>cited</small>'); });
      put($('#front'), front()); put($('#back'), back()); clearTimeout(later); later = setTimeout(count, 1500);
    }
    function count() { if (S() && app.isPaper() && app.view === 'write') { pages = print(); app.drawStat(); } }

    // ---- what each style puts before and after the words ----
    function front() {
      const st = style(), t = `<h1>${esc(B().title)}</h1>`, rows = ES.front(B()).map(([v, hint]) => `<span>${v ? esc(v) : `<i class="gap">${hint}</i>`}</span>`).join('');
      if (st === 'mla') return `<button class="fr" data-det title="Change these under Details">${rows}</button>${t}`;
      return `<button class="fr tpg" data-det title="Change these under Details"><b>${esc(B().title)}</b>${rows}</button><div class="pb"><span>The paper starts on a new page</span></div>${st === 'apa' ? t : ''}`;
    }
    function back() {
      const name = C.STYLES[style()][1], list = laid.list.map(e => `<button class="en" data-src="${e.id}" title="Open this source">${inline(e.runs)}</button>`).join('');
      return `${laid.notes.length ? `<div class="pb"><span>Each note prints at the bottom of its page</span></div><ol class="fns">${laid.notes.map(n => `<li>${inline(n)}</li>`).join('')}</ol>` : ''}<div class="pb"><span>${name} gets its own page</span></div><h1 class="wc">${name}</h1>${list || '<p class="mute">Sources show up here by themselves once you cite them.</p>'}`;
    }

    // ---- the page ----
    const KIND = [['para', 'Paragraph'], ['head1', 'Heading'], ['head2', 'Smaller heading'], ['quote', 'Long quotation']], RUN = { undo: P.undo, redo: P.redo, bold: P.toggleMark(M.strong), italic: P.toggleMark(M.em) };
    const styles = (id) => `<select id="${id}" class="bu-field">${Object.entries(C.STYLES).map(([k, [t]]) => `<option value="${k}"${k === style() ? ' selected' : ''}>${t}</option>`).join('')}</select>`;
    function drawPage() {
      sv?.destroy(); const state = pm(); lay();
      $('#view').innerHTML = `<div id="tools" class="pt" role="toolbar" aria-label="Formatting"><label for="pstyle">Style</label>${styles('pstyle')}
<label for="pkind">This is a</label><select id="pkind" class="bu-field">${KIND.map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select><button class="bu-btn3 bu-sq" data-x="bold" aria-label="Bold" title="Bold (Ctrl+B)"><b>B</b></button><button class="bu-btn3 bu-sq" data-x="italic" aria-label="Italic" title="Italic (Ctrl+I)"><i>I</i></button>
<button class="bu-btn2" data-cite title="Ctrl+Shift+K">Cite a source</button><button class="bu-btn3" data-x="undo" title="Ctrl+Z">Undo</button><button class="bu-btn3" data-x="redo" title="Ctrl+Y">Redo</button><span class="sp"></span>
<button class="bu-btn3" data-a="snapshot" title="Ctrl+Shift+S">Take snapshot</button><button class="bu-btn3" data-a="focus" title="Hide everything but the page (Ctrl+Shift+F)">Focus</button><button class="bu-btn3" data-a="split" aria-pressed="false" title="Show a note or a picture beside the page">Split view</button><button class="bu-btn3" data-a="panel" aria-pressed="${show.panel}">Details</button></div>
<div id="paper" data-bu-still><div id="sheet" class="essay ${style()}"><div id="front"></div><div id="ed"></div><div id="back"></div></div></div><div id="stat"></div>`;
      const view = sv = new P.EditorView($('#ed'), { state, dispatchTransaction: dispatch, attributes: { role: 'textbox', 'aria-multiline': 'true', 'aria-label': 'Paper', spellcheck: 'true' },
        nodeViews: { cite: () => { const dom = document.createElement('span'); dom.className = 'cite'; dom.contentEditable = 'false'; dom.title = 'Change this citation'; return { dom, ignoreMutation: () => true }; } },
        handleClickOn(v, pos, n, at) { if (n.type !== N.cite) return false; app.run(cite, at); return true; } });
      dress(); drawKind();
      return {
        current: () => S().sel, park() { if (sv === view) sv = null; view.destroy(); }, focus: () => view.focus(), find() { view.updateState(S().pm); }, run(x) { RUN[x]?.(pm(), dispatch); view.focus(); },
        toEnd() { dispatch(pm().tr.setSelection(P.TextSelection.atEnd(pm().doc))); view.focus(); $('#paper').scrollTop = 0; },
        active(x) { const m = M[{ bold: 'strong', italic: 'em' }[x]], { from, to, empty, $from } = pm().selection; return !!(empty ? m.isInSet(pm().storedMarks || $from.marks()) : pm().doc.rangeHasMark(from, to, m)); },
        spelling(on) { view.dom.spellcheck = on; }, respell() { view.dom.spellcheck = false; requestAnimationFrame(() => { if (sv === view) app.type(); }); },
      };
    }
    function drawKind() { const e = $('#pkind'), n = pm().selection.$from.parent; if (e) e.value = n.type === N.head ? `head${n.attrs.l}` : n.type.name; }
    function toPos(pos) {
      if (app.view !== 'write') turnTo('write');
      dispatch(pm().tr.setSelection(P.TextSelection.near(pm().doc.resolve(Math.min(pos, pm().doc.content.size)))));
      const c = sv.coordsAtPos(pm().selection.from), b = $('#paper'); b.scrollTop += c.top - b.getBoundingClientRect().top - 160; sv.focus();
    }

    // ---- citing ----
    const spot = () => { const { $to, to } = pm().selection; return $to.parent.isTextblock ? $to : P.TextSelection.near(pm().doc.resolve(to), -1).$to; }; // even with the whole paper selected
    const pageOf = (t) => t.replace(/[\]\n]/g, '').trim().replace(/^pp?\.?\s*(?=\d)/i, '').slice(0, 40);
    // at: where the citation being changed is.
    async function cite(at = null) {
      if (app.view !== 'write') turnTo('write');
      if (!SRC().length) { toast('Add the source first. Then you can cite it.'); addSource(); return; }
      const book = S(), old = at === null ? null : pm().doc.nodeAt(at)?.attrs, now = old && srcOf(old.id) ? old : { p: old?.p || '', named: !!old?.named, id: SRC()[0].id }, before = old ? at : spot().pos;
      const preview = (v) => {
        const k = cites.filter(c => c.pos < before).length, l = C.paper(style(), SRC(), [...cites.slice(0, k), v, ...cites.slice(old ? k + 1 : k).map(c => ({ ...c, joins: false }))]), t = l.text[k];
        return style() === 'chicago' ? `A footnote: ${inline(l.notes[t[0]?.t - 1] || [])}` : inline(t) || 'Nothing is needed here: your sentence already names the author, and there is no page number.';
      };
      const r = await ask({ title: old ? 'Change this citation' : 'Cite a source', wide: true, body: `<div class="pickone" role="radiogroup" aria-label="Source">${SRC().map(s => `<label class="bu-check"><input type="radio" name="src" value="${s.id}"${s.id === now.id ? ' checked' : ''}><span>${esc(label(s))}<small>${esc(s.title || 'No title yet')}</small></span></label>`).join('')}</div>
<label for="cp">Page, if it has them</label><input id="cp" name="p" class="bu-field" maxlength="40" value="${esc(now.p)}"><label class="bu-check"><input type="checkbox" name="named"${now.named ? ' checked' : ''}><span>My sentence already says who wrote it</span></label><p class="lb">It will look like this</p><p id="cshow" aria-live="polite"></p>`,
        actions: [['ok', old ? 'Change it' : 'Put it in'], ...(old ? [['rm', 'Take it out']] : [['new', 'Add a new source']]), ['', 'Cancel']],
        ready(d) { const go = () => { d.querySelector('#cshow').innerHTML = preview({ id: d.querySelector('[name=src]:checked').value, p: pageOf(d.querySelector('[name=p]').value), named: d.querySelector('[name=named]').checked }); }; d.addEventListener('input', go); go(); } });
      if (S() !== book || !r.action) { sv?.focus(); return; } if (r.action === 'new') { addSource(); return; }
      const v = N.cite.create({ id: r.src, p: pageOf(r.p), named: !!r.named }), tr = pm().tr;
      if (old) { if (pm().doc.nodeAt(at)?.type !== N.cite) return; if (r.action === 'rm') tr.delete(at - (pm().doc.textBetween(Math.max(0, at - 1), at, '\n', '\uFFFC') === ' ' ? 1 : 0), at + 1); else tr.replaceWith(at, at + 1, v); } else {
        const $to = spot(); let a = $to.pos; const one = (k) => (k > $to.start() ? pm().doc.textBetween(k - 1, k, '\n', '\uFFFC') : '');
        if ($to.parent.type === N.para && /[.,;]/.test(one(a))) a--; // the citation belongs inside the sentence, and Chicago moves it out again
        tr.insert(a, /^[\s(]?$/.test(one(a)) ? v : [schema.text(' '), v]).setSelection(P.TextSelection.create(tr.doc, tr.mapping.map($to.pos)));
      }
      dispatch(tr); sv?.focus();
    }
    // A kept quotation goes in with its marks and its citation, or on its own if the style wants that.
    function putIn(s, n) {
      const words = n.t.trim().replace(/\s+/g, ' ').replace(/^[“"]([^“”"]*)[”"]$/, '$1'), long = words.split(' ').length >= LONG[style()][0], v = N.cite.create({ id: s.id, p: pageOf(n.p) }), $to = spot(), tr = pm().tr, own = $to.parent; let at = $to.pos;
      if (!words) { toast('Type the quotation first.'); return; }
      if (long || own.type === N.head) {
        const node = long ? N.quote.create(null, [schema.text(`${words} `), v]) : N.para.create(null, inText());
        if (own.type === N.para && !own.content.size) { at = $to.before(); tr.replaceWith(at, $to.after(), node); } else { at = $to.after(); tr.insert(at, node); }
        at += node.nodeSize - 1;
      } else { const list = inText(own.textBetween(0, $to.parentOffset, '\n', '\uFFFC').at(-1), own.textBetween($to.parentOffset, own.content.size, '\n', '\uFFFC')[0]); tr.insert(at, list); at += list.reduce((k, x) => k + x.nodeSize, 0); }
      function inText(a, z) { // marks inside the quotation become single ones; a full stop only where the paragraph ends
        const t = words.replace(/[.,]$/, '').replace(/“|"(?=\w)/g, '‘').replace(/[”"]/g, '’'); return [schema.text(`${a && !/[\s(]/.test(a) ? ' ' : ''}“${t}” `), v, ...(!z ? [schema.text('.')] : /[\s.,;:?!)]/.test(z) ? [] : [schema.text(' ')])];
      }
      dispatch(tr); toPos(at); toast(long ? `Put in as a long quotation: it has ${LONG[style()][1]} or more` : 'Put in where your cursor was, with its citation');
    }

    // ---- sources ----
    const used = (id) => cites.filter(c => c.id === id).length, times = (n) => (n === 1 ? 'once' : `${n} times`);
    function addSource() { const s = { id: uid(), type: 'book', authors: [{ f: '', l: '' }], title: '', notes: [] }; SRC().push(s); pick = s.id; app.changed(); turnTo('board'); $('#sf-type')?.focus(); }
    async function openFile() {
      const book = S(), r = await window.host.invoke('openSources'); if (r.cancelled || S() !== book) return;
      const key = (x) => `${x.title}|${x.y || ''}|${x.authors[0]?.l || ''}`.toLowerCase(), same = (a, b) => (a.doi && a.doi === b.doi) || key(a) === key(b), add = r.sources.filter((x, k) => ![...SRC(), ...r.sources.slice(0, k)].some(y => same(x, y))).map(x => C.source(x, uid()));
      if (!add.length) { toast('Those sources are already in this paper.'); return; }
      SRC().push(...add); pick = add[0].id; app.changed(); turnTo('board'); toast(`${add.length === 1 ? 'Source' : `${add.length} sources`} added. Check ${add.length === 1 ? 'it' : 'them'} against the real thing: these files often have mistakes.`);
    }
    const LABEL = { vol: 'Volume', no: 'Issue number', pages: 'Pages', url: 'Web address', doi: 'DOI, if it has one', db: 'Library database, if you used one' };
    const row = (x) => { const m = C.missing(x), n = used(x.id); return `<b>${esc(x.title || 'No title yet')}</b><small>${esc(label(x))} · ${n ? `cited ${times(n)}` : 'not cited yet'}${m.length ? ` · no ${m.join(', no ')}` : ''}</small>`; };
    function drawSources() {
      pm(); lay(); const s = srcOf(pick) || SRC()[0], top = $('#srcs .ls')?.scrollTop || 0; pick = s?.id;
      $('#view').innerHTML = `<div id="srcs"><div class="ls"><div class="hd"><h1 class="bu-say">Sources</h1><div class="bu-acts"><button class="bu-btn2" data-add-source>Add a source</button><button class="bu-btn3" data-ris title="On the library site, look for Cite or Export and choose RIS">Open a file from a library site</button></div></div><div class="bu-rows">${SRC().map(x => `<button class="bu-row sr" data-src="${x.id}" aria-current="${x.id === pick}"><div>${row(x)}</div></button>`).join('')}</div></div><div id="src">${s ? form(s) : '<p class="mute">Add the first book, article or website you’re using.</p>'}</div></div><div id="stat"></div>`;
      $('#srcs .ls').scrollTop = top; app.drawStat();
    }
    function form(s) {
      const f = C.TYPES[s.type][1], box = (k, t) => `<div><label for="sf-${k}">${t}</label><input id="sf-${k}" data-sf="${k}" class="bu-field" maxlength="500" value="${esc(s[k] || '')}"></div>`;
      return `<label for="sf-type">What is it?</label><select id="sf-type" data-sf="type" class="bu-field">${Object.entries(C.TYPES).map(([k, [t]]) => `<option value="${k}"${k === s.type ? ' selected' : ''}>${t}</option>`).join('')}</select>
${s.authors.map((a, i) => `<div class="two"><div><label for="af${i}">${i ? 'Next author’s first name' : 'Author’s first name'}</label><input id="af${i}" data-au="${i}.f" class="bu-field" maxlength="200" value="${esc(a.f)}"></div><div><label for="al${i}">Last name, or an organisation</label><input id="al${i}" data-au="${i}.l" class="bu-field" maxlength="200" value="${esc(a.l)}"></div></div>`).join('')}<button class="bu-btn3" data-more>Add another author</button>
${box('title', 'Title')}<p class="mute">Capitals only for the first word and for names. The styles that want more add them for you.</p>${f.inside ? box('inside', f.inside) : ''}${f.editors ? box('editors', 'Edited by') : ''}${f.publisher ? box('publisher', 'Publisher') : ''}
<div class="four">${box('y', 'Year')}${f.m ? `<div><label for="sf-m">Month</label><select id="sf-m" data-sf="m" class="bu-field"><option value="">None</option>${C.MONTHS.map((t, k) => `<option value="${k + 1}"${s.m === k + 1 ? ' selected' : ''}>${t}</option>`).join('')}</select></div>${box('d', 'Day')}` : ''}${f.vol ? box('vol', LABEL.vol) + box('no', LABEL.no) : ''}${f.pages ? box('pages', LABEL.pages) : ''}</div>${['url', 'doi', 'db'].filter(k => f[k]).map(k => box(k, LABEL[k])).join('')}
<p class="lb">In ${C.STYLES[style()][1]}, ${C.STYLES[style()][0]}</p><p id="entry" class="essay ${style()}" aria-live="polite">${inline(C.entry(style(), s))}</p>
<h2>Quotations and notes from it</h2><div class="qs">${s.notes.map((n, i) => `<div class="qn"><textarea data-nt="${i}" class="bu-field" rows="3" maxlength="20000" aria-label="${n.q ? 'Quotation' : 'Note'}" placeholder="${n.q ? 'Copy it word for word' : 'In your own words'}">${esc(n.t)}</textarea><div class="bu-acts"><label for="np${i}">${n.q ? 'Quotation' : 'Note'}, page</label><input id="np${i}" data-np="${i}" class="bu-field" maxlength="40" value="${esc(n.p)}">${n.q ? `<button class="bu-btn2" data-put="${i}">Put in the paper</button>` : ''}<button class="bu-btn3" data-rmn="${i}">Remove</button></div></div>`).join('')}</div>
<div class="bu-acts"><button class="bu-btn2" data-keep="q">Keep a quotation</button><button class="bu-btn2" data-keep="">Keep a note</button><button class="bu-btn3" data-rms>Remove this source</button></div>`;
    }
    // Takes something out of a list, and offers it back.
    function remove(list, x, text) {
      const at = list.indexOf(x), book = S(), again = () => { app.changed(); if (app.view === 'board') { drawSources(); ($('.sr[aria-current=true]') || $('[data-add-source]')).focus({ preventScroll: true }); } app.drawTree(); }; if (at < 0) return;
      list.splice(at, 1); again();
      toast(text, 'Undo', () => { if (S() !== book) { toast('That paper has been closed. Open it and press Saved to go back to an earlier copy.'); return; } if (list !== SRC()) pick = SRC().find(s => s.notes === list)?.id || pick; else pick = x.id; list.splice(at, 0, x); again(); if (sv) { lay(); sv.updateState(pm()); dress(); } });
    }

    // ---- check: it counts and matches, and never reads for quality ----
    function findings() {
      pm(); lay(); const list = [], i = I(), b = B(), st = style(), n = total(), add = (t, d, act, go) => list.push({ t, d, act, go }), dot = (t) => t.replace(/([^.?!])$/, '$1.');
      const gaps = [[b.author, 'your name'], [i.teacher || st === 'chicago', 'your teacher'], [i.course, 'the class'], [b.due, 'the due date'], [i.school || st !== 'apa', 'your school']].filter(x => !x[0]).map(x => x[1]);
      if (b.title === 'Untitled paper') add('It has no title yet', 'The first page still says “Untitled paper”.', 'Fill it in', 'data-det');
      if (gaps.length) add(`${C.STYLES[st][0]} wants ${gaps.join(', ').replace(/, ([^,]*)$/, ' and $1')} on the first page`, 'Your teacher may want something else.', 'Fill it in', 'data-det');
      pm().doc.forEach((p, pos) => {
        if (p.type !== N.para) return; const t = p.textBetween(0, p.content.size, '\n', (x) => (x.type === N.cite ? '\uFFFC' : '\n')), qs = [...t.matchAll(/[“"][^“”"]{20,}[”"]/g)].filter(q => q[0].split(/\s+/).length > 3); let from = 0;
        qs.forEach((q, k) => { // its citation can come before or after it, up to the next quotation
          const end = q.index + q[0].length, near = t.slice(from, qs[k + 1]?.index), len = q[0].split(/\s+/).length; from = end;
          if (!near.includes('\uFFFC')) add('A quotation with no citation', q[0].length > 90 ? `${q[0].slice(0, 90)}…` : q[0], 'Go there', `data-go="${pos + 1 + end}"`);
          else if (len >= LONG[st][0]) add('A long quotation inside a paragraph', `${C.STYLES[st][0]} sets quotations of ${LONG[st][1]} or more on their own, without quotation marks.`, 'Go there', `data-go="${pos + 1 + q.index}"`);
        });
      });
      for (const c of cites) { const s = srcOf(c.id); if (!s) add('A citation whose source was removed', 'Pick another source or take it out.', 'Go there', `data-go="${c.pos}"`); else if (!c.p && ['book', 'chapter', 'journal'].includes(s.type)) add('A citation with no page number', `${dot(label(s))} Fine if you mean the whole work; a quotation needs the page.`, 'Go there', `data-go="${c.pos}"`); }
      for (const s of SRC()) {
        const m = C.missing(s), on = used(s.id), t = dot(esc(s.title || 'No title yet')), open = `data-src="${s.id}"`;
        if (!on) add('A source you haven’t cited', `${t} It stays out of the ${C.STYLES[st][1]} until you do.`, 'Open it', open); else if (m.length) add(`A source with no ${m.join(', no ')}`, `${t} Leave it if it really has none.`, 'Open it', open);
        if (on && C.shouty(s)) add('A title in capitals', `${t} Keep capitals for the first word and names, or APA will look wrong.`, 'Open it', open);
      }
      if (i.want && n < i.want) add(`${num(i.want - n)} words to go`, `You have ${num(n)} of ${num(i.want)}.`, 'Keep writing', 'data-go="end"');
      return list;
    }
    const clock = (sec) => { const m = Math.round(sec / 60); return sec && m < 1 ? 'under a minute' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`; };
    function drawCheck() {
      const l = findings(), log = B().log, sum = (k) => log.reduce((a, x) => a + x[k], 0), most = Math.max(1, ...log.map(x => x.added)), day = (d) => new Date(`${d}T00:00`).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
      $('#view').innerHTML = `<div id="chk"><div><h1 class="bu-say">${l.length ? `${l.length} thing${l.length > 1 ? 's' : ''} to look at` : 'Nothing left to look at'}</h1><p class="bu-quiet">This counts and matches. It doesn’t judge your writing, and nothing leaves your computer.</p>
<div class="bu-rows">${l.map(x => `<div class="bu-row"><div><b>${esc(x.t)}</b><small>${x.go.startsWith('data-src') ? x.d : esc(x.d)}</small></div><div class="bu-acts"><button class="bu-btn2" ${x.go}>${x.act}</button></div></div>`).join('')}</div>
<h2>How this paper was written</h2><p class="bu-quiet">If someone asks whether you wrote it yourself, this and your snapshots show how it grew. It isn’t proof on its own. Nobody sees it unless you hand it over.</p>
${log.length ? `<table class="bu-table"><thead><tr><th>Day</th><th>Where</th><th data-num>Words added</th><th data-num>Words cut</th><th data-num>Time typing</th></tr></thead><tbody>${log.map(x => `<tr><td>${esc(day(x.d))}</td><td>${esc(x.at.join('; '))}<span class="bu-meter"><i style="width:${x.added / most * 100}%"></i></span></td><td data-num>${num(x.added)}</td><td data-num>${num(x.cut)}</td><td data-num>${clock(x.sec)}</td></tr>`).join('')}<tr class="ch"><td>Together</td><td></td><td data-num>${num(sum('added'))}</td><td data-num>${num(sum('cut'))}</td><td data-num>${clock(sum('sec'))}</td></tr></tbody></table><div class="bu-acts"><button class="bu-btn2" data-rec>Save it as a PDF</button></div>` : '<p class="bu-quiet">It starts with the first words you write.</p>'}</div></div><div id="stat"></div>`;
      app.drawStat();
    }

    // ---- printed pages ----
    const layout = () => ES.layout(B(), toMd(pm().doc));
    // Always filled at the size they print, so that the count, the preview and the PDF agree. box: where to show them; without one they are only counted.
    function print(box) { const m = document.body.appendChild(Object.assign(document.createElement('div'), { id: 'measure' })), n = window.BWPages.fill(m, layout(), app.paper); box?.append(...m.children); m.remove(); return n; }
    function drawExport() {
      pm(); lay(); const kinds = [['word', 'Word document', 'What most teachers and Google Docs ask for'], ['pdf', 'PDF', 'For printing and uploading'], ['md', 'Markdown', 'Plain text that opens anywhere']];
      $('#view').innerHTML = `<div id="export"><form><h1 class="bu-say">Export</h1><fieldset><legend>File type</legend>${kinds.map(([k, t, d]) => `<label class="bu-check"><input type="radio" name="pf" value="${k}"${out.format === k ? ' checked' : ''}><span>${t}<small>${d}</small></span></label>`).join('')}</fieldset><label for="xstyle">Style</label>${styles('xstyle')}<button type="submit" class="bu-btn bu-big">Export</button></form><div id="prev" tabindex="0" role="group" aria-label="Preview"></div></div>`;
      drawPreview();
    }
    function drawPreview() {
      const e = $('#prev'); if (out.format === 'md') { e.innerHTML = `<div class="pg md long" data-bu-object>${esc(ES.toMarkdown(layout()))}</div>`; return; }
      e.innerHTML = '<p class="mute"></p>'; const n = pages = print(e); e.firstChild.textContent = `${n === 1 ? '1 page' : `${n} pages`}, the way ${n === 1 ? 'it' : 'they'} will print.${out.format === 'word' ? ' Word may turn a page a line earlier or later.' : ''}`;
    }

    // ---- the list on the left, details and the bottom line ----
    function tree() {
      const q = app.query.toLowerCase(), rows = []; pm().doc.forEach((n, pos) => { if (n.type === N.head && (!q || n.textContent.toLowerCase().includes(q))) rows.push(`<button class="bu-tab${n.attrs.l > 1 ? ' sub' : ''}" data-go="${pos + 1}"><span>${esc(n.textContent || 'Untitled heading')}</span></button>`); });
      return `<h3><span class="h">Headings</span></h3>${rows.join('') || `<p>${q ? 'None match.' : 'None yet. Short papers often don’t need them.'}</p>`}<h3><span class="h">Sources</span></h3>${SRC().filter(s => !q || `${label(s)} ${s.title}`.toLowerCase().includes(q)).map(s => `<button class="bu-tab" data-src="${s.id}" aria-current="${app.view === 'board' && s.id === pick}" title="${esc(s.title)}"><span>${esc(label(s))}</span><small>${used(s.id) || ''}</small></button>`).join('')}`;
    }
    function panel() {
      const i = I(), b = B(), f = (k, t, v, type = 'text') => `<label for="pi-${k}">${t}</label><input id="pi-${k}" data-pi="${k}" type="${type}" class="bu-field" maxlength="200" value="${esc(v || '')}">`;
      return `<label for="pi-asked">What you were asked to do</label><textarea id="pi-asked" data-pi="asked" class="bu-field" rows="5" maxlength="10000" placeholder="Paste the assignment here, so it’s always beside you">${esc(i.asked)}</textarea>${f('want', 'Words wanted', i.want, 'number')}${f('due', 'Due', b.due, 'date')}<p class="lb">On the first page</p>${f('title', 'Title', b.title)}${f('author', 'Your name', b.author)}${f('teacher', 'Teacher', i.teacher)}${f('course', 'Class', i.course)}${style() === 'apa' ? f('school', 'Department and school', i.school) : ''}`;
    }
    function stat() {
      const n = total(), { want } = I(), { due } = B(), left = due && app.daysUntil(due);
      return `<span>${num(n)}${want ? ` of ${num(want)}` : ''} words</span>${pages ? `<span>${pages === 1 ? '1 page' : `${pages} pages`}</span>` : ''}${due ? `<span>${left > 1 ? `Due in ${left} days` : left === 1 ? 'Due tomorrow' : left === 0 ? 'Due today' : 'Past its due date'}</span>` : ''}<button class="r" data-a="saved"></button>`;
    }

    // ---- events ----
    const on = (t, f) => document.addEventListener(t, (e) => { if (S() && app.isPaper() && e.target.closest) f(e, e.target.dataset); });
    on('click', (e) => {
      const b = e.target.closest('button'); if (!b || b.closest('dialog')) return; const d = b.dataset, s = srcOf(pick);
      if ('det' in d) details();
      else if ('cite' in d) app.run(cite);
      else if (d.go) { app.closeList(); toPos(d.go === 'end' ? pm().doc.content.size : +d.go); } else if (d.src) { pick = d.src; turnTo('board'); $('#src').scrollTop = 0; app.drawTree(); if (!b.closest('#tree')) $('.sr[aria-current=true]').focus(); if (innerWidth <= 760) $('#src').scrollIntoView(); } else if ('addSource' in d) addSource();
      else if ('ris' in d) app.run(openFile);
      else if ('rec' in d) app.run(saveRecord);
      else if (!s) return;
      else if ('more' in d) { s.authors.push({ f: '', l: '' }); app.changed(); drawSources(); $(`#af${s.authors.length - 1}`).focus(); } else if ('keep' in d) { s.notes.push({ q: !!d.keep, t: '', p: '' }); app.changed(); drawSources(); $(`[data-nt="${s.notes.length - 1}"]`).focus(); } else if (d.put) putIn(s, s.notes[+d.put]);
      else if (d.rmn) { const n = s.notes[+d.rmn]; remove(s.notes, n, n.q ? 'Quotation removed' : 'Note removed'); } else if ('rms' in d) { const n = used(s.id); remove(SRC(), s, `Source removed${n ? `. It is still cited ${times(n)}` : ''}`); }
    });
    function details() {
      if (app.view !== 'write') turnTo('write');
      if (S().beside) S().beside = null; show.panel = true; show.tab = 'scene'; app.drawPanel(); app.drawBeside(); $('#tools [data-a=panel]')?.setAttribute('aria-pressed', true);
      const first = B().title === 'Untitled paper' ? 'title' : ['author', 'teacher', 'course', 'school', 'due'].find(k => $(`#pi-${k}`)?.value === '') || 'title'; $(`#pi-${first}`).focus(); if (first === 'title') $('#pi-title').select();
    }
    async function saveRecord() {
      if (!(await app.save())) { toast('Your last changes aren’t saved yet. Try again in a moment.'); return; }
      const r = await window.host.invoke('exportRecord', { id: S().id }); if (!r.cancelled) toast(`Saved ${r.file}`, 'Show it', () => window.host.invoke('showExport'));
    }
    on('input', (e, d) => {
      const s = srcOf(pick), v = e.target.value;
      if (d.pi) {
        if (d.pi === 'title') B().title = v.trim() || 'Untitled paper'; else if (['author', 'due'].includes(d.pi)) B()[d.pi] = v; else I()[d.pi] = d.pi === 'want' ? Math.max(0, Math.round(+v) || 0) : v;
        app.changed(); dress(); app.drawStat(); app.drawTop();
      } else if (!s) return;
      else if (d.au) { const [k, x] = d.au.split('.'); s.authors[k][x] = v.trim(); fresh(s); } else if (d.sf && d.sf !== 'type') { s[d.sf] = d.sf === 'm' ? +v || undefined : v.trim(); fresh(s); } else if (d.nt) { s.notes[+d.nt].t = v; app.changed(); } else if (d.np) { s.notes[+d.np].p = v; app.changed(); }
    });
    function fresh(s) { app.changed(); lay(); $('#entry').innerHTML = inline(C.entry(style(), s)); app.drawTree(); const r = $(`.sr[data-src="${s.id}"] div`); if (r) r.innerHTML = row(s); }
    on('change', (e, d) => {
      const { id, value: v } = e.target;
      if (id === 'pstyle' || id === 'xstyle') {
        I().style = v; app.changed(); pages = 0; lay(); if (id === 'xstyle') { drawExport(); $('#xstyle').focus(); return; }
        $('#sheet').className = `essay ${v}`; sv.updateState(pm()); dress(); app.drawPanel(); app.drawStat(); toast(`Now in ${C.STYLES[v][0]}: first page, ${cites.length === 1 ? '1 citation' : `${cites.length} citations`} and ${C.STYLES[v][1]}`);
      } else if (id === 'pkind') { P.setBlockType(v === 'para' ? N.para : v === 'quote' ? N.quote : N.head, v.startsWith('head') ? { l: +v.at(-1) } : null)(pm(), dispatch); sv.focus(); } else if (e.target.name === 'pf') { out.format = v; drawPreview(); } else if (d.sf === 'type' && srcOf(pick)) { srcOf(pick).type = v; app.changed(); drawSources(); $('#sf-type').focus(); }
    });

    return {
      drawPage, tree, panel, stat, out, text: () => toMd(pm().doc), findings, print,
      draw: () => ({ board: drawSources, outline: drawCheck, export: drawExport })[app.view]?.(),
      // Every place a search can match. A citation goes through as one odd character, and gets its place back afterwards.
      spots(plainOf) {
        const list = [plainOf('title', 'Title', () => B().title, (t) => { B().title = t.trim() || 'Untitled paper'; app.changed(); })];
        pm().doc.forEach((x, _, k) => {
          const runs = () => read(pm().doc.child(k)).block.runs, get = () => JSON.stringify(runs());
          list.push({ key: `p${k}`, where: B().title, get, blocks: [{ type: 'p', runs: runs().map(r => (r.c ? { t: '\uFFFC' } : r)) }],
            join(b) { const was = runs().filter(r => r.c); return JSON.stringify(b[0].runs.flatMap(r => r.t.split(/(\uFFFC)/).filter(Boolean).map(t => (t === '\uFFFC' && was.length ? was.shift() : { ...r, t })))); },
            set(v) { let at = 0; pm().doc.forEach((y, p, j) => { if (j === k) at = p; }); const n = pm().doc.child(k); dispatch(pm().tr.replaceWith(at + 1, at + 1 + n.content.size, kids(JSON.parse(v), n.type === N.head))); } });
        });
        return list;
      },
      reset() { S().pm = null; pm(); sv?.updateState(S().pm); dress(); },
      addScene() { if (app.view !== 'write') turnTo('write'); const $from = spot(), empty = $from.parent.type === N.para && !$from.parent.content.size, at = empty ? $from.before() : $from.after(), tr = pm().tr; if (empty) tr.replaceWith(at, $from.after(), N.head.create()); else tr.insert(at, N.head.create()); dispatch(tr.setSelection(P.TextSelection.create(tr.doc, at + 1)).scrollIntoView()); sv.focus(); },
      addAct: addSource,
    };
  }
  window.BWPaperView = { create, toDoc, toMd };
}());
