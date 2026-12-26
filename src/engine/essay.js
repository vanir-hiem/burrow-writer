'use strict';
// A school paper. Its text on disk is Markdown, with a citation the way Pandoc writes it: [@k3x9ab, p. 23], or [-@k3x9ab, p. 23] when
// the sentence already names the author. Blocks: { type: 'p' | 'h' | 'quote', level, runs }, where a run is text { t, b, i } or a citation { c: { id, p, named } }.
// layout() is the finished paper in its style: the screen, the printed pages, Word and Markdown are all made from it. Runs in both the app window and Node.
(function (root, make) { if (typeof module === 'object') module.exports = make(require('./markdown'), require('./cite')); else root.BWEssay = make(root.BWMarkdown, root.BWCite); }(this, function (MD, C) {
  const CITE = /(?<!(?:^|[^\\])(?:\\\\)*\\)\[(-?)@(\w{1,40})(?:, p\. ([^\]\n]{1,40}))?\]/g, SPOT = '\uE000'; // SPOT holds a citation's place while Markdown is read or written

  // ---- the text on disk ----
  // deep: how many levels of heading to tell apart; a paper has two.
  function parse(md, deep = 2) {
    const out = [], lines = String(md || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replaceAll(SPOT, '').split('\n'); let part = [], quoted = false;
    const flush = () => {
      const cites = [], text = part.join('\n').replace(CITE, (_, minus, id, p = '') => { cites.push({ id, p: p.trim(), named: !!minus }); return SPOT; }); part = [];
      const runs = (list) => list.flatMap(r => r.t.split(/(\uE000)/).filter(Boolean).map(t => (t === SPOT ? { c: cites.shift() } : { ...r, t })));
      for (const b of MD.parse(text)) out.push(b.type === 'break' ? { type: 'p', runs: [{ t: '* * *' }] } : quoted ? { type: 'quote', runs: runs(b.runs) } : b.type === 'h' ? { type: 'h', level: Math.min(b.level, deep), runs: runs(b.runs) } : { type: 'p', runs: runs(b.runs) });
    };
    for (const l of lines) { const q = /^ {0,3}>/.test(l); if (q !== quoted) { flush(); quoted = q; } part.push(q ? l.replace(/^ {0,3}> ?/, '') : l); }
    flush(); return out;
  }
  const tag = (c) => `[${c.named ? '-' : ''}@${c.id}${c.p ? `, p. ${c.p.replace(/[\]\n]/g, '').slice(0, 40)}` : ''}]`;
  function serialize(blocks) {
    const out = blocks.map(b => {
      const tags = [], runs = b.runs.map(r => { if (!r.c) return { ...r, t: r.t.replaceAll(SPOT, '') }; tags.push(tag(r.c)); return { t: SPOT }; });
      const s = MD.serialize([{ type: b.type === 'h' && runs.some(r => r.t.trim()) ? 'h' : 'p', level: b.level, runs }]).trimEnd().replace(/\[(?=-?@)/g, '\\[').replace(/^( {0,3})>/gm, '$1\\>').replace(/\uE000/g, () => tags.shift());
      return b.type === 'quote' ? (s || '&nbsp;').replace(/^/gm, '> ') : s || '&nbsp;';
    });
    while (out.length && out.at(-1) === '&nbsp;') out.pop();
    return out.length ? `${out.join('\n\n')}\n` : '';
  }
  const text = (b) => b.runs.map(r => (r.c ? '' : r.t)).join('');
  const count = (md) => parse(md).reduce((n, b) => n + MD.countText(text(b)), 0);

  // ---- where a citation goes ----
  // A paragraph as single letters and citations, so that a place in it is one number (the same one ProseMirror uses).
  const flat = (runs) => runs.flatMap(r => (r.c ? [r] : r.t.split('').map(t => ({ ...r, t }))));
  // Citations with only a space between them belong together: [[2, 4], [9]].
  function groups(list) {
    const out = []; let last = -9;
    list.forEach((x, k) => { if (!x.c) return; if (k - last === 1 || (k - last === 2 && list[k - 1].t === ' ')) out.at(-1).push(k); else out.push([k]); last = k; });
    return out;
  }
  // The text is kept the way MLA and APA want it: “quoted words” (Mantel 23). Chicago puts the full stop and the closing quotation mark
  // before its little number, so there: hide, the letters that move or go, and lead, what the number then starts with.
  function moves(list) {
    const hide = [], lead = new Map(), at = (k) => list[k]?.t || '';
    for (const g of groups(list)) {
      const a = g[0], z = g.at(-1), gap = at(a - 1) === ' ' ? 1 : 0, q = at(a - 1 - gap) === '”' ? '”' : '', p = /^[.,;:?!]$/.test(at(z + 1)) ? at(z + 1) : '', ends = /^[.,?!]$/.test(at(a - 1 - gap - (q ? 1 : 0)));
      for (let k = a + 1; k < z; k++) if (!list[k].c) hide.push([k, k + 1]);
      const cut = gap + (q && p ? 1 : 0); if (cut) hide.push([a - cut, a]); if (p) hide.push([z + 1, z + 2]);
      if (p) lead.set(a, q ? (/[.,]/.test(p) ? (ends ? '' : p) + q : q + p) : p);
    }
    return { hide, lead };
  }
  const citesOf = (lists) => lists.flatMap(l => { const joined = new Set(groups(l).flatMap(g => g.slice(1))); return l.flatMap((x, k) => (x.c ? [{ ...x.c, joins: joined.has(k) }] : [])); });

  // ---- the finished paper ----
  const styleOf = (book) => (Object.hasOwn(C.STYLES, book.paper?.style) ? book.paper.style : 'mla');
  function dated(iso, style) { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(iso || ''); return !m || !C.MONTHS[m[2] - 1] ? '' : style === 'mla' ? `${+m[3]} ${C.MONTHS[m[2] - 1]} ${m[1]}` : `${C.MONTHS[m[2] - 1]} ${+m[3]}, ${m[1]}`; }
  // The lines that style wants on the first page: [text, what it is].
  function front(book) {
    const { teacher, course, school } = book.paper || {}, st = styleOf(book), name = [book.author, 'Your name'], who = [teacher, 'Your teacher'], cls = [course, 'Class'], due = [dated(book.due, st), 'Due date'];
    return st === 'mla' ? [name, who, cls, due] : st === 'apa' ? [name, [school, 'School'], cls, who, due] : [name, cls, due];
  }
  // blocks: parts are runs or { note: number }, a footnote's little number. head: what stands before the page number at the top.
  function layout(book, md) {
    const style = styleOf(book), blocks = parse(md), lists = blocks.map(b => flat(b.runs)), laid = C.paper(style, book.sources || [], citesOf(lists)); let k = 0;
    return {
      style, title: book.title, author: book.author, front: front(book).map(([t]) => t).filter(Boolean), notes: laid.notes, list: laid.list, listTitle: C.STYLES[style][1], head: style === 'mla' ? (book.author || '').trim().split(/\s+/).at(-1) : '',
      blocks: blocks.map((b, n) => {
        const list = lists[n], gone = new Set(), chicago = style === 'chicago', { hide, lead } = chicago ? moves(list) : { hide: [], lead: new Map() }, parts = []; let runs = [];
        for (const [a, z] of hide) for (let x = a; x < z; x++) gone.add(x);
        if (!chicago) { let j = k; list.forEach((x, i) => { if (x.c && !laid.text[j++].length && list[i - 1]?.t === ' ') gone.add(i - 1); }); }
        const flush = () => { parts.push(...MD.normalize(runs)); runs = []; };
        list.forEach((x, i) => {
          if (!x.c) { if (!gone.has(i)) runs.push(x); return; }
          const t = laid.text[k++]; if (lead.get(i)) runs.push({ t: lead.get(i) });
          if (chicago && /^\d+$/.test(t[0]?.t)) { flush(); parts.push({ note: +t[0].t }); } else runs.push(...t);
        });
        flush(); return { type: b.type, level: b.level, parts };
      }),
    };
  }
  function toMarkdown(L) {
    const runs = (l) => l.map(r => (r.note ? { t: `${SPOT}${r.note}${SPOT}` } : r)), out = (l) => MD.inlineOut(runs(l)).replace(/\uE000(\d+)\uE000/g, '[^$1]');
    return `${[`# ${out([{ t: L.title }])}`, L.front.map(t => out([{ t }])).join('\\\n'), ...L.blocks.map(b => (b.type === 'h' ? `${'#'.repeat(b.level + 1)} ${out(b.parts)}` : b.type === 'quote' ? out(b.parts).replace(/^/gm, '> ') : out(b.parts))),
      ...L.notes.map((n, k) => `[^${k + 1}]: ${out(n)}`), ...(L.list.length ? [`## ${L.listTitle}`, ...L.list.map(e => out(e.runs))] : [])].filter(Boolean).join('\n\n')}\n`;
  }
  return { parse, serialize, text, count, flat, moves, citesOf, styleOf, front, layout, toMarkdown };
}));
