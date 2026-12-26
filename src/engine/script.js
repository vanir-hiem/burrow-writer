'use strict';
// Screenplays and stage plays. A script is a list of lines: { k: kind, runs, syn?, st? } (runs: see markdown.js; syn and st, only
// on scenes, are what happens and how far along it is). On disk it is Fountain, plain text that other script apps open.
// Also counts pages and lays them out: every Courier letter is as wide as the next, so the count is exact.
// Runs in both the app window and Node.
(function (root, make) { if (typeof module === 'object') module.exports = make(require('./markdown')); else root.BWScript = make(root.BWMarkdown); }(this, function (md) {
  const STAGES = ['To write', 'First draft', 'Revised', 'Done'];
  const HEAD = /^(?:int|ext|est|i\/e|int\.?\/ext)[. ]/i, CUT = /TO:$|^FADE\b/, SPEECH = ['paren', 'dialogue'], TALK = ['character', ...SPEECH];
  const NO_ACT = 'Untitled act', NO_SCENE = 'Untitled scene';
  const up = (s) => { const all = s.toUpperCase(); return all.length === s.length ? all : s.replace(/./gu, c => { const u = c.toUpperCase(); return u.length === c.length ? u : c; }); }; // keeps the length, so places in the text still fit
  const caps = (s) => { const t = s.replace(/\([^()]*\)/g, ''); return t === up(t) && /\p{Lu}/u.test(t); };
  const text = (l) => md.text(l);
  const line = (k, s, more) => ({ k, runs: md.inline(s), ...more });

  // ---- Fountain ----
  const NOTE = /\[\[(?:(?!\[\[).)*?\]\]/g;
  const bare = (s) => s.replace(/\[\[|\]\]/g, ' ');
  // Runs as they go in the file. A [[ or ]] without its other half on the line is escaped, or it would take in the lines after it.
  function spell(runs) {
    const s = md.inlineOut(runs).replace(/\n/g, ' ').replace(/(?<!\\)\/(?=\*)/g, '\\/'), safe = (t) => t.replace(/[[\]](?=[[\]])|(?<=[[\]])[[\]]/g, '\\$&'); let out = '', at = 0;
    for (const m of s.matchAll(NOTE)) { out += safe(s.slice(at, m.index)) + m[0]; at = m.index + m[0].length; }
    return out + safe(s.slice(at));
  }
  // Notes ([[…]]) stay in the text and never print. What we can't keep is named in `left`; the words themselves always stay.
  function read(source) {
    const left = new Set(), out = []; let talk = false;
    const note = (_, s) => `[[${bare(s).replace(/\s+/g, ' ').trim()}]]`;
    const src = String(source || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/(?<!\\)\/\*([^]*?)\*\//g, note).replace(/(?<!\\)\[\[((?:(?!\[\[|\n[ \t]?\n)[^])*?)\]\]/g, note).split('\n');
    src.forEach((raw, i) => {
      const t = raw.trim(), alone = !src[i - 1]?.trim(), last = out.at(-1);
      if (!t) { if (!(talk && raw.length > 1)) talk = false; return; } // two spaces keep a speech going over an empty line
      if (talk) { if (t[0] === '~') out.push(line('dialogue', t.slice(1))); else out.push(/^\(.*\)$/.test(t) ? line('paren', t.slice(1, -1)) : line('dialogue', t)); return; }
      const stage = /^\[\[Stage: (.+)\]\]$/.exec(t);
      if (stage && last?.k === 'scene' && STAGES.includes(stage[1])) { last.st = STAGES.indexOf(stage[1]); return; }
      if (/^={3,}$/.test(t)) { left.add('page breaks'); return; }
      if (t[0] === '=') { const s = t.slice(1).trim(); if (last?.k === 'scene') last.syn = [last.syn, md.text({ runs: md.inline(s) })].filter(Boolean).join(' '); else if (s) out.push(line('action', `[[${s}]]`)); return; }
      if (t[0] === '#') { const s = t.replace(/^#+\s*/, ''); out.push(line('act', s === NO_ACT ? '' : s)); return; }
      if (/^>.*[^\\]<$/.test(t)) { const l = line('action', t.slice(1, -1).trim()); if (last?.k === 'act' && up(text(last)) === up(text(l))) return; left.add('centring'); out.push(l); return; }
      if (/^\.(?!\.)/.test(t) || HEAD.test(t)) {
        const s = t.replace(/^\./, '').replace(/(?<!\s)\s*#[\w.-]+#$/, () => { left.add('scene numbers'); return ''; }); out.push(line('scene', s === NO_SCENE ? '' : s));
      } else if (t[0] === '!') out.push(line('action', t.slice(1))); else if (t[0] === '>') out.push(line('transition', t.slice(1).trim()));
      else if (alone && caps(t) && CUT.test(t)) out.push(line('transition', t));
      else if (t[0] === '@' || (alone && caps(t) && src[i + 1]?.trim())) {
        if (/\^$/.test(t)) left.add('side-by-side dialogue');
        out.push(line('character', t.replace(/^@/, '').replace(/\s*\^$/, ''))); talk = !!src[i + 1]?.trim();
      } else out.push(line('action', t));
    });
    return { lines: out.length ? out : [{ k: 'scene', runs: [] }], left: [...left] };
  }

  function write(lines) {
    // what happened in a scene whose heading became another kind of line stays, as a note
    const out = [], full = lines.flatMap(l => (l.syn && l.k !== 'scene' ? [{ k: 'action', runs: [{ t: `[[${bare(l.syn)}]]` }] }, l] : [l])).filter(l => l.k === 'scene' || l.k === 'act' || text(l).trim()); let prev = '';
    full.forEach((l, n) => {
      const orphan = SPEECH.includes(l.k) && !TALK.includes(prev), k = orphan ? 'action' : l.k; // a speech nobody says is read back as action
      const runs = orphan && l.k === 'paren' ? [{ t: '(' }, ...l.runs, { t: ')' }] : l.runs, t = text({ runs }).trim(), T = up(t);
      const s = (big) => spell(big ? runs.map(r => ({ ...r, t: up(r.t) })) : runs), S = s(true); // bold and italic marks can hide what a line is, so it is told by how it is written, and forced if it must be
      let o;
      if (k === 'act') o = `# ${s() || NO_ACT}`;
      else if (k === 'scene') o = (HEAD.test(S) ? S : `.${s().replace(/^\./, '\\.') || NO_SCENE}`).replace(/#$/, '\\#');
      else if (k === 'action') o = (caps(t) || HEAD.test(t) || /^(?:[#=.>@!~]|\[\[Stage:)/.test(t) || (!out.length && /^[\w ]+:/.test(t)) ? '!' : '') + s();
      else if (k === 'character') o = (caps(T) && !HEAD.test(T) && !CUT.test(T) && !/^[#=.>@!~[]/.test(T) && SPEECH.includes(full[n + 1]?.k) ? '' : '@') + S.replace(/\^$/, '\\^');
      else if (k === 'paren') o = `(${s()})`;
      else if (k === 'dialogue') o = s().replace(/^~/, '\\~');
      else o = out.length && caps(S) && /TO:$/.test(S) && !/^[#=.>@!~[*_\\]/.test(S) && !HEAD.test(S) ? S : `> ${S.replace(/<$/, '\\<')}`;
      if (out.length && !(SPEECH.includes(k) && TALK.includes(prev))) out.push('');
      out.push(o);
      if (k === 'scene' && l.syn) out.push('', `= ${spell([{ t: l.syn.replace(/\s+/g, ' ').trim() }])}`);
      if (k === 'scene' && l.st != null) out.push('', `[[Stage: ${STAGES[l.st]}]]`);
      prev = k;
    });
    return out.length ? `${out.join('\n')}\n` : '';
  }

  // A file from elsewhere can open with a title page: "Title: …" lines up to the first empty one.
  function readTitle(source) {
    const src = String(source || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n'), KEYS = /^(title|credit|authors?|source|contact|draft date|date|copyright|notes|format)\s*:/i;
    if (!KEYS.test(src)) return { body: src };
    const end = src.search(/\n[ \t]*\n/), head = end < 0 ? src : src.slice(0, end), got = {}; let at = '';
    for (const l of head.split('\n')) { const m = /^([A-Za-z][\w ]*?)\s*:(.*)$/.exec(l); if (m) at = m[1].toLowerCase(); (got[at] ??= []).push((m ? m[2] : l).trim()); }
    const say = (k) => md.text({ runs: md.inline((got[k] || []).filter(Boolean).join(', ')) });
    return { title: say('title'), author: say('author') || say('authors'), source: say('source'), contact: say('contact'), body: end < 0 ? '' : src.slice(end) };
  }
  // A whole file for other apps. A play's act names are also written as centred lines, since headings with # never print.
  function toFountain(book, lines, { title = true } = {}) {
    const one = (s) => md.inlineOut([{ t: s }]).replace(/\s+/g, ' ');
    const page = title ? [['Title', book.title], ['Credit', 'Written by'], ['Author', book.author], ['Source', book.source], ['Contact', book.contact]].filter(([, v]) => v).map(([k, v]) => `${k}: ${one(v)}\n`).join('') + '\n' : '';
    const body = write(lines);
    return page + (book.kind === 'stage' ? body.replace(/^# (.+)$/gm, (all, t) => `${all}\n\n> ${up(t)} <`) : body);
  }

  // ---- pages ----
  // How each kind of line sits on the page, in letters (10 to an inch, 6 lines to an inch): [indent, width, empty lines before]
  const PAGE = 54, LEFT = 15, WIDE = 60;
  const LAY = {
    screen: { act: [0, 60, 2], scene: [0, 60, 2], action: [0, 60, 1], character: [22, 38, 1], paren: [16, 25, 0], dialogue: [10, 35, 0], transition: [0, 60, 1] },
    stage: { act: [0, 60, 2], scene: [0, 60, 2], action: [15, 45, 1], character: [26, 34, 1], paren: [21, 30, 0], dialogue: [0, 60, 0], transition: [0, 60, 1] },
  };
  const speaker = (l) => up(text(l).replace(/\s*\(.*$/, '').trim());
  const kept = new WeakMap(); // line -> its rows, so typing works out one line again and not the whole script
  // The printed rows of a line: { runs, o: where in the line's text the row starts }. None for what doesn't print.
  function rows(l, kind, again = false) {
    const key = kind + again, had = kept.get(l) || {}; if (had[key]) return had[key];
    let s = '', o = 0; const from = [], look = [];
    for (const r of l.runs) { for (const c of r.t.split('')) { s += c; from.push(o++); look.push(r); } }
    const gone = [...s.matchAll(/\[\[.*?\]\]/g)].map(m => [m.index, m.index + m[0].length]);
    let cs = s.split('').map((c, i) => ({ c, o: from[i], r: look[i] })); if (gone.length) cs = cs.filter(x => !gone.some(([a, b]) => x.o >= a && x.o < b));
    while (cs.length && /\s/.test(cs[0].c)) cs.shift(); while (cs.length && /\s/.test(cs.at(-1).c)) cs.pop();
    const out = [];
    if (cs.length && !(l.k === 'act' && kind === 'screen')) { // acts are for the writer: a screenplay doesn't print them
      const extra = (t, at) => t.split('').map(c => ({ c, o: at, r: {} })), big = ['act', 'scene', 'character', 'transition'].includes(l.k);
      if (l.k === 'paren' || (kind === 'stage' && l.k === 'action')) cs = [...extra('(', cs[0].o), ...cs, ...extra(')', o)];
      if (again) cs.push(...extra(' (CONT’D)', o));
      const flat = cs.map(x => x.c).join(''), show = big ? up(flat) : flat, w = LAY[kind][l.k][1]; let a = -1, z = 0;
      const row = (x, y) => out.push({ o: cs[x].o, runs: md.normalize(cs.slice(x, y).map((c, i) => ({ t: show[x + i], b: c.r.b, i: c.r.i }))) });
      for (const m of show.matchAll(/\S+/g)) {
        let x = m.index; const y = x + m[0].length;
        if (a >= 0 && y - a <= w) { z = y; continue; }
        if (a >= 0) row(a, z);
        while (y - x > w) { const c = x + w - (/[\uDC00-\uDFFF]/.test(show[x + w]) ? 1 : 0); row(x, c); x = c; } // never through the middle of an emoji
        a = x; z = y;
      }
      row(a, z);
    }
    had[key] = out; kept.set(l, had); return out;
  }

  // Lines whose speaker carries on after a bit of action, which screenplays mark CONT'D.
  function carriesOn(lines, kind) {
    const out = new Set(); let last = '', broken = false; if (kind !== 'screen') return out;
    lines.forEach((l, i) => {
      if (l.k === 'scene' || l.k === 'act') last = ''; else if (l.k === 'action') broken = broken || !!text(l).trim();
      else if (l.k === 'character') { const who = speaker(l); if (!who) return; if (who === last && broken && !/\(cont/i.test(text(l))) out.add(i); last = who; broken = false; }
    });
    return out;
  }

  // -> { pages: [[row]], at: the page each line starts on, breaks: [{ i, o, page }], again, length }
  // row: { i: its line, k, gap, runs }. A break with o set falls inside line i, at that place in its text.
  function paginate(lines, kind) {
    const lay = LAY[kind], again = carriesOn(lines, kind), at = [], breaks = [], pages = [[]]; let used = 0, fresh = false;
    const items = lines.map((l, i) => ({ i, k: l.k, gap: lay[l.k][2], rows: rows(l, kind, again.has(i)) })).filter(x => x.rows.length);
    const put = (list) => list.forEach(r => {
      if (r.i >= 0) { if (fresh) { breaks.push({ i: r.i, o: r.n ? r.o : null, page: pages.length }); fresh = false; } at[r.i] ??= pages.length; }
      const gap = used ? r.gap : 0; pages.at(-1).push({ ...r, gap }); used += gap + 1;
    });
    const turn = () => { pages.push([]); used = 0; fresh = true; };
    // May a page end just before row c? Never with one row of a paragraph alone, nor straight after a name or "(quietly)".
    const fits = (g, c) => {
      const a = g[c - 1], b = g[c]; if (a.i === b.i && b.k === 'action') return b.n >= 2 && b.of - b.n >= 2;
      return SPEECH.includes(b.k) && a.k === 'dialogue' && g.length - c >= 2 && (a.i !== b.i || b.n >= 2);
    };
    for (let i = 0; i < items.length;) {
      let j = i + 1; // what belongs together: a speech, and a heading with what follows it
      while (j < items.length && (SPEECH.includes(items[j].k) || ['scene', 'act'].includes(items[j - 1].k))) j++;
      const who = items.slice(i, j).find(x => x.k === 'character');
      let g = items.slice(i, j).flatMap(x => x.rows.map((r, n) => ({ ...r, i: x.i, k: x.k, n, of: x.rows.length, gap: n ? 0 : x.gap })));
      while (g.length) {
        let h = 0, cut = 0, most = 0;
        for (let c = 1; c <= g.length; c++) {
          h += (c === 1 && !used ? 0 : g[c - 1].gap) + 1; const end = c === g.length, more = !end && who && SPEECH.includes(g[c].k) ? 1 : 0;
          if (h > PAGE - used) break; if (h + more > PAGE - used) continue;
          most = c; if (end || fits(g, c)) cut = c;
        }
        if (!cut) { if (used) { turn(); continue; } cut = most; } // taller than a page with no good place to split: split where it is full
        put(g.slice(0, cut)); g = g.slice(cut);
        if (!g.length) break;
        const split = who && SPEECH.includes(g[0].k);
        if (split) put([{ i: -1, k: 'more', gap: 0, runs: [{ t: '(MORE)' }] }]);
        turn();
        if (split) g.unshift({ i: -1, k: 'character', gap: 0, runs: [{ t: `${speaker(lines[who.i])} (CONT’D)` }] });
      }
      i = j;
    }
    for (let i = lines.length - 1, p = pages.length; i >= 0; i--) p = at[i] ??= p;
    return { pages, at, breaks, again, length: pages.length - 1 + Math.min(1, used / PAGE) };
  }
  // How much of a page these lines fill.
  const size = (lines, kind) => lines.reduce((n, l) => { const r = rows(l, kind).length; return n + (r ? r + LAY[kind][l.k][2] : 0); }, 0) / PAGE;

  // Whole printed pages, each a list of rows of runs, 85 letters by 66 lines: a US Letter page.
  const wide = (runs) => text({ runs }).length, pad = (n, runs) => (n > 0 ? [{ t: ' '.repeat(n) }, ...runs] : runs);
  const right = (runs) => pad(LEFT + WIDE - wide(runs), runs), middle = (runs) => pad(LEFT + Math.max(0, Math.floor((WIDE - wide(runs)) / 2)), runs);
  function sheets(book, lines, { title = true, nums = false } = {}) {
    const { kind } = book, lay = LAY[kind]; let scene = 0;
    const out = paginate(lines, kind).pages.map((page, p) => {
      const o = [[], [], [], p ? right([{ t: `${p + 1}.` }]) : [], [], []];
      for (const r of page) {
        for (let k = 0; k < r.gap; k++) o.push([]);
        let row = kind === 'stage' && ['act', 'scene'].includes(r.k) ? middle(r.runs) : r.k === 'transition' && !/IN:$/.test(text(r)) ? right(r.runs) : pad(LEFT + lay[r.k === 'more' ? 'character' : r.k][0], r.runs);
        if (nums && r.k === 'scene' && kind === 'screen' && !r.n) { const n = String(++scene); row = [{ t: `       ${n}`.padEnd(LEFT) }, ...r.runs, { t: `${' '.repeat(WIDE + 1 - wide(r.runs))}${n}` }]; }
        o.push(row);
      }
      return o;
    });
    if (title) {
      const say = (t) => rows({ k: 'action', runs: [{ t }] }, 'screen').map(r => middle(r.runs)), top = [...Array(22).fill([]), ...say(up(book.title)), [], [], middle([{ t: kind === 'stage' ? 'by' : 'Written by' }]), [], ...say(book.author), [], [], ...say(book.source)];
      const foot = rows({ k: 'action', runs: [{ t: book.contact }] }, 'screen').map(r => pad(LEFT, r.runs));
      out.unshift([...top, ...Array(Math.max(1, 60 - top.length - foot.length)).fill([]), ...foot]);
    }
    return out;
  }
  return { STAGES, HEAD, LAY, PAGE, read, write, readTitle, toFountain, paginate, rows, size, sheets, speaker, text, up };
}));
