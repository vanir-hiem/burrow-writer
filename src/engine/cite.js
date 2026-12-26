'use strict';
// The sources of a school paper -> citations in MLA 9, APA 7 and Chicago 18 (notes and bibliography). Runs in both the app window and Node.
// A source: { id, type, authors: [{ f, l }], title, inside, editors, publisher, y, m, d, vol, no, pages, db, url, doi }. An organisation has only l.
// Titles are kept the way APA prints them (capitals only for the first word and names): MLA and Chicago add the rest, which is safe; the other way round isn't.
(function (root, make) { if (typeof module === 'object') module.exports = make(); else root.BWCite = make(); }(this, function () {
  const TYPES = {
    book: ['Book', { publisher: 'Publisher', y: 1 }],
    chapter: ['Chapter or essay in a book', { inside: 'Title of the book', editors: 'Edited by', publisher: 'Publisher', y: 1, pages: 1 }],
    journal: ['Journal article', { inside: 'Name of the journal', vol: 1, no: 1, y: 1, pages: 1, db: 1, url: 1, doi: 1 }],
    web: ['Page on a website', { inside: 'Name of the website', y: 1, m: 1, d: 1, url: 1 }],
    news: ['Newspaper or magazine article', { inside: 'Name of the newspaper', y: 1, m: 1, d: 1, pages: 1, url: 1 }],
    video: ['Online video', { inside: 'Where it is, such as YouTube', y: 1, m: 1, d: 1, url: 1 }],
  };
  const STYLES = { mla: ['MLA 9', 'Works Cited'], apa: ['APA 7', 'References'], chicago: ['Chicago 18', 'Bibliography'] };
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const SHORT = ['Jan.', 'Feb.', 'Mar.', 'Apr.', 'May', 'June', 'July', 'Aug.', 'Sept.', 'Oct.', 'Nov.', 'Dec.'];
  const SMALL = /^(?:a|an|the|and|but|or|nor|for|so|yet|as|at|by|in|of|on|to|up|from|into|with|over|under|about|after|before|between|through|without|against|during)$/i;
  const it = (s) => (s ? `\u0001${s}\u0002` : ''); // italic, until runs() turns it into runs
  const runs = (s) => s.split(/(\u0001[^\u0002]*\u0002)/).filter(Boolean).map(t => (t[0] === '\u0001' ? { t: t.slice(1, -1), i: true } : { t }));
  const cap = (w) => w.replace(/^([^\p{L}\p{N}]*)(\p{L})/u, (_, a, b) => a + b.toUpperCase());
  function titleCase(s) {
    const w = (s || '').split(' ');
    return w.map((x, i) => (i && i < w.length - 1 && !/[:?!.—]$/.test(w[i - 1]) && SMALL.test(x) ? x : x.split('-').map(cap).join('-'))).join(' ');
  }
  // Joined with a full stop, unless it already ends in one.
  const stop = (s) => (s && !/[.?!][”\u0002]*$/.test(s) ? `${s}.` : s);
  // A title in quotation marks. Marks inside it become single ones, and what ends it goes inside them all.
  const single = (s) => s.replace(/“|"(?=[\p{L}\p{N}])/gu, '‘').replace(/[”"]/g, '’');
  const quote = (s, end) => { if (!s) return ''; const z = /[”"]$/.test(s) ? '’' : '', t = single(z ? s.slice(0, -1) : s); return `“${t}${/[?!]$/.test(t) ? '' : end}${z}”`; };
  const list = (parts, sep = ', ') => parts.filter(Boolean).join(sep);
  const dash = (p) => (p || '').replace(/\s*[-–]\s*/g, '–'), hyphen = (p) => (p || '').replace(/\s*[-–]\s*/g, '-');
  const doi = (s) => (s.doi ? `https://doi.org/${s.doi.replace(/^(?:(https?:\/\/)?(dx\.)?doi\.org\/|doi:\s*)/i, '')}` : '');
  const first = (a) => list([a.f, a.l], ' '), last = (a) => list([a.l, a.f]), initials = (f) => f.split(/[\s.]+/).filter(Boolean).map(x => x.split('-').map(y => `${y[0]}.`).join('-')).join(' ');
  const who = (s) => (s.authors || []).filter(a => a.l || a.f);
  const and = (l, w = 'and') => (l.length < 3 ? l.join(` ${w} `) : `${l.slice(0, -1).join(', ')}, ${w} ${l.at(-1)}`);

  const NAMES = {
    mla: (l) => (l.length > 2 ? `${last(l[0])}, et al` : l.length === 2 ? `${last(l[0])}, and ${first(l[1])}` : l.length ? last(l[0]) : ''),
    apa(l) {
      const n = l.map(a => (a.f ? `${a.l}, ${initials(a.f)}` : a.l)); if (n.length < 2) return n[0] || '';
      return n.length > 20 ? `${n.slice(0, 19).join(', ')}, . . . ${n.at(-1)}` : `${n.slice(0, -1).join(', ')}, & ${n.at(-1)}`;
    },
    chicago(l) { const n = l.map((a, i) => (i ? first(a) : last(a))); return n.length > 6 ? `${n.slice(0, 3).join(', ')}, et al` : n.length < 2 ? n[0] || '' : `${n.slice(0, -1).join(', ')}, and ${n.at(-1)}`; },
  };
  const LIST = {
    mla(s, letter, again) { // again: the entry before has the same author
      const t = titleCase(s.title), site = titleCase(s.inside), w = again ? '---.' : stop(NAMES.mla(who(s))), date = list([s.d, s.m && SHORT[s.m - 1], s.y], ' '), pp = s.pages ? `${/[-–,]/.test(s.pages) ? 'pp.' : 'p.'} ${hyphen(s.pages)}` : '', at = doi(s) || (s.url || '').replace(/^https?:\/\//, '');
      if (s.type === 'book') return list([w, stop(it(t)), stop(list([s.publisher, s.y]))], ' ');
      if (s.type === 'chapter') return list([w, quote(t, '.'), stop(list([it(site), s.editors && `edited by ${s.editors}`, s.publisher, s.y, pp]))], ' ');
      if (s.type === 'journal') return list([w, quote(t, '.'), stop(list([it(site), s.vol && `vol. ${s.vol}`, s.no && `no. ${s.no}`, date, pp, !s.db && at])), s.db && stop(list([it(s.db), at]))], ' ');
      if (s.type === 'video') return list([quote(t, '.'), stop(list([it(site), who(s).length && `uploaded by ${who(s).map(first).join(' and ')}`, date, at]))], ' ');
      return list([w, quote(t, '.'), stop(list([it(site), date, pp, at]))], ' ');
    },
    apa(s, letter = '') {
      const w = NAMES.apa(who(s)), date = `(${s.y ? `${s.y}${letter}${s.m && !['book', 'chapter', 'journal'].includes(s.type) ? `, ${list([MONTHS[s.m - 1], s.d], ' ')}` : ''}` : `n.d.${letter && `-${letter}`}`}).`, end = doi(s) || s.url || '';
      const own = ['book', 'web', 'video'].includes(s.type), t = stop(own ? it(s.title) + (s.type === 'video' ? ' [Video]' : '') : s.title), head = w ? [stop(w), date, t] : [t, date];
      if (s.type === 'book') return list([...head, stop(s.publisher), end], ' ');
      if (s.type === 'chapter') { const eds = (s.editors || '').split(/,? (?:and|&) |, /).filter(Boolean).map(e => { const p = e.trim().split(' '); return list([initials(p.slice(0, -1).join(' ')), p.at(-1)], ' '); }); return list([...head, stop(`In ${list([eds.length && `${and(eds, '&')} (Ed${eds.length > 1 ? 's' : ''}.)`, `${it(s.inside)}${s.pages ? ` (${/[-–,]/.test(s.pages) ? 'pp.' : 'p.'} ${dash(s.pages)})` : ''}`])}`), stop(s.publisher)], ' '); }
      if (s.type === 'journal') return list([...head, stop(list([it(titleCase(s.inside)), (s.vol ? it(s.vol) : '') + (s.no ? `(${s.no})` : ''), dash(s.pages)])), end], ' ');
      const site = titleCase(s.inside); return list([...head, site && site !== w && stop(s.type === 'news' ? list([it(site), dash(s.pages)]) : site), end], ' ');
    },
    chicago(s) {
      const t = titleCase(s.title), site = titleCase(s.inside), w = stop(NAMES.chicago(who(s))), end = stop(doi(s) || s.url || ''), date = list([list([s.m && MONTHS[s.m - 1], s.m && s.d], ' '), s.y]);
      if (s.type === 'book') return list([w, stop(it(t)), stop(list([s.publisher, s.y]))], ' ');
      if (s.type === 'chapter') return list([w, quote(t, '.'), stop(`In ${list([it(site), s.editors && `edited by ${s.editors}`])}`), stop(list([s.publisher, s.y]))], ' ');
      if (s.type === 'journal') return list([w, quote(t, '.'), stop(`${it(site)}${s.vol ? ` ${s.vol}` : ''}${s.no ? `, no. ${s.no}` : ''}${s.y ? ` (${s.y})` : ''}${s.pages ? `: ${dash(s.pages)}` : ''}`), end], ' ');
      if (s.type === 'video') return list([quote(t, '.'), stop(list([date && `Posted ${date}`, who(s).length && `by ${and(who(s).map(first))}`])), stop(site), end], ' ');
      return list([w, quote(t, '.'), stop(list([s.type === 'news' ? it(site) : site === first(who(s)[0] || {}) ? '' : site, date])), end], ' ');
    },
  };
  const short = (s) => { const t = titleCase(s.title).split(/[:?]/)[0].replace(/^(?:the|an?) /i, '').split(' '), x = t.slice(0, 4).join(' ').replace(/[,;]$/, '').replace(/ (?:\p{Ll}+)$/u, ''); return (x.match(/[“”"]/g) || []).length % 2 ? x.replace(/[“”"]/g, '') : x; };
  const named = (s) => (['book'].includes(s.type) ? it(short(s)) : quote(short(s), ''));
  // The full footnote, and the short one for every time after the first.
  function note(s, page, again) {
    const l = who(s), t = titleCase(s.title), site = titleCase(s.inside), w = l.length > 2 ? `${first(l[0])} et al.` : l.map(first).join(' and '), p = dash(page), date = list([list([s.m && MONTHS[s.m - 1], s.m && s.d], ' '), s.y]), end = doi(s) || s.url || '';
    const q = (x) => quote(x, ','), then = (x, rest) => (rest ? `${q(x)} ${rest}` : quote(x, '.')); // a full stop when nothing follows the title
    if (again) return stop(list([l.length > 2 ? `${l[0].l} et al.` : l.map(a => a.l).join(' and '), s.type === 'book' ? list([it(short(s)), p]) : then(short(s), p)]));
    if (s.type === 'book') return stop(list([w, list([it(t), `(${list([s.publisher, s.y])})`], ' ') + (p ? `, ${p}` : '')]));
    if (s.type === 'chapter') return stop(list([w, `${q(t)} in ${list([it(site), s.editors && `ed. ${s.editors}`])} (${list([s.publisher, s.y])})${p ? `, ${p}` : ''}`]));
    if (s.type === 'journal') return stop(list([w, then(t, list([`${it(site)}${s.vol ? ` ${s.vol}` : ''}${s.no ? `, no. ${s.no}` : ''}${s.y ? ` (${s.y})` : ''}${p ? `: ${p}` : ''}`.trim(), end]))]));
    if (s.type === 'video') return stop(then(t, list([date && `posted ${date}`, w && `by ${w}`, site, end])));
    return stop(list([w, then(t, list([s.type === 'news' ? it(site) : site === w ? '' : site, date, end]))]));
  }

  // A place in a source: a page number gets its p. or pp. where the style wants one; anything else (para. 4, 1:15) stays as typed.
  const place = (p, style) => (style !== 'apa' || !/^(?:\d+(?:\s*[-–,]\s*\d+)*|[ivxlc]+(?:\s*[-–]\s*[ivxlc]+)?)$/i.test(p) ? (style === 'mla' ? hyphen(p) : dash(p)) : `${/[-–,]/.test(p) ? 'pp.' : 'p.'} ${dash(p)}`);
  // The author as brackets name them. A first name's initial tells two people with one surname apart, and APA adds names until two long lists differ.
  function inText(s, all, style) {
    const l = who(s); if (!l.length) return '';
    const twins = all.filter(o => o !== s && who(o)[0]?.l === l[0].l && who(o)[0].f && l[0].f && who(o)[0].f !== l[0].f), lead = twins.length ? `${twins.some(o => initials(who(o)[0].f) === initials(l[0].f)) ? l[0].f : initials(l[0].f)} ` : '', n = [lead + l[0].l, ...l.slice(1).map(a => a.l)];
    if (n.length < 3) return n.join(style === 'apa' ? ' & ' : ' and ');
    let k = 1;
    if (style === 'apa') for (const o of all) { const m = who(o).map(a => a.l), names = l.map(a => a.l); if (o === s || m.length < 3 || (o.y || '') !== (s.y || '') || m.join(';') === names.join(';')) continue; let c = 0; while (c < names.length && m[c] === names[c]) c++; k = Math.max(k, c + 1); }
    return k === 1 ? `${n[0]} et al.` : k >= n.length - 1 ? and(n, '&') : `${n.slice(0, k).join(', ')}, et al.`;
  }
  // Everything a paper needs from its sources and the citations in it, in order:
  // [{ id, p: page, named: the sentence already names the author, joins: directly after another one, so the two share brackets or a note }].
  function paper(style, sources, cites) {
    const by = new Map(sources.map(s => [s.id, s])), used = [...new Set(cites.map(c => c.id))].map(id => by.get(id)).filter(Boolean), plain = (x) => x.replace(/[\u0001\u0002“”]/g, '').replace(/^(?:the|an?) /i, '');
    // By author, then (APA) oldest first with no date before all, then title. A source with no author, or a video in MLA and Chicago, goes by its title.
    const by1 = (s) => (style !== 'apa' && s.type === 'video' ? '' : NAMES[style](who(s))), title = (s) => plain(s.title || '').toLowerCase(), key = (s) => [by1(s).toLowerCase() || title(s), ...(style === 'apa' ? [s.y || '', String(s.y && s.m || 0).padStart(2, '0'), String(s.y && s.d || 0).padStart(2, '0')] : []), title(s)];
    const order = used.map(s => [key(s), s]).sort(([a], [b]) => { for (let k = 0; k < a.length; k++) { const d = a[k].localeCompare(b[k]); if (d) return d; } return 0; }).map(([, s]) => s);
    const sig = (s) => who(s).map(last).join(';') || s.title, letters = new Map();
    for (const s of order) { const same = order.filter(o => sig(o) === sig(s) && (o.y || '') === (s.y || '')); if (same.length > 1) letters.set(s.id, String.fromCharCode(97 + same.indexOf(s))); }
    const called = new Map(used.map(s => [s.id, inText(s, used, style)]));
    const seen = new Set(), notes = [];
    const text = cites.map(c => {
      const s = by.get(c.id); if (!s) return '(source removed)';
      const w = called.get(s.id), p = c.p ? place(c.p, style) : '';
      if (style === 'chicago') {
        const n = note(s, c.p, seen.has(s.id)); seen.add(s.id);
        if (c.joins && notes.length) { notes.push(`${notes.pop().replace(/\.(’?”)?$/, '$1')}; ${n}`); return ''; }
        notes.push(n); return String(notes.length);
      }
      if (style === 'apa') return `(${list([!c.named && (w || (s.type === 'book' || s.type === 'web' ? it(short(s)) : named(s))), s.y ? s.y + (letters.get(s.id) || '') : `n.d.${letters.has(s.id) ? `-${letters.get(s.id)}` : ''}`, p])})`;
      const many = w && used.filter(o => called.get(o.id) === w).length > 1, inner = list([list([!c.named && w, (many || (!w && !c.named)) && named(s)]), p], ' ');
      return inner ? `(${inner})` : '';
    });
    if (style !== 'chicago') cites.forEach((c, i) => { if (c.joins && text[i] && text[i - 1]?.endsWith(')') && text[i][0] === '(') { text[i - 1] = `${text[i - 1].slice(0, -1)};`; text[i] = text[i].slice(1); } });
    return { text: text.map(runs), notes: notes.map(runs), list: order.map((s, k) => ({ id: s.id, runs: runs(LIST[style](s, letters.get(s.id), !!by1(s) && k > 0 && by1(order[k - 1]) === by1(s))) })) };
  }
  const entry = (style, s) => runs(LIST[style](s));
  // What a reader would need to find it again and isn't there. Some sources really have no author or date, so these are only pointed out.
  function missing(s) {
    const f = TYPES[s.type][1], out = []; if (!s.title) out.push('title'); if (!who(s).length) out.push('author'); if (!s.y) out.push('date');
    for (const [k, t] of [['inside', f.inside?.toLowerCase().replace(/^name of the |^title of the |, such as.*$/g, '')], ['publisher', 'publisher'], ['pages', 'pages']]) if (f[k] && !s[k] && !(k === 'pages' && s.type === 'news')) out.push(t);
    if (['web', 'news', 'video'].includes(s.type) && !s.url) out.push('web address'); return out;
  }
  const shouty = (s) => { const w = (s.title || '').replace(/^[^:?]*[:?]\s*\S+/, '').split(' ').concat((s.title || '').split(/[:?]/)[0].split(' ').slice(1)).filter(x => x.length > 3 && /^\p{L}/u.test(x)); return w.length > 2 && w.filter(x => /^\p{Lu}/u.test(x)).length / w.length > 0.7; }; // written like Title Case

  // Whatever book.json holds (it can be edited by hand), a source the rest can trust.
  const str = (v, max = 500) => (typeof v === 'string' ? v.slice(0, max) : typeof v === 'number' ? String(v) : ''), some = (v) => (Array.isArray(v) ? v : []).filter(x => x && typeof x === 'object');
  function source(raw, id) {
    const s = { id, type: Object.hasOwn(TYPES, raw.type) ? raw.type : 'web', authors: some(raw.authors).slice(0, 100).map(a => ({ f: str(a.f), l: str(a.l) })), title: str(raw.title) };
    for (const k of ['inside', 'editors', 'publisher', 'y', 'd', 'vol', 'no', 'pages', 'db', 'url', 'doi']) if (str(raw[k])) s[k] = str(raw[k]);
    if (Number.isInteger(raw.m) && raw.m > 0 && raw.m < 13) s.m = raw.m;
    s.notes = some(raw.notes).map(n => ({ q: n.q === true, t: str(n.t, 20000), p: str(n.p, 40) }));
    return s;
  }

  // The file a library or journal site gives under "Cite" or "Export" (RIS): a two-letter tag, "  - " and a value on each line.
  function fromRis(text) {
    const KIND = { BOOK: 'book', EBOOK: 'book', EDBOOK: 'book', CHAP: 'chapter', ECHAP: 'chapter', JOUR: 'journal', EJOUR: 'journal', JFULL: 'journal', ABST: 'journal', NEWS: 'news', MGZN: 'news', VIDEO: 'video', THES: 'book', RPRT: 'book' };
    const PLAIN = { VL: 'vol', IS: 'no', PB: 'publisher', UR: 'url', DB: 'db', DP: 'db', DO: 'doi' }, out = []; let s = null, start = '', end = '', eds = [];
    const name = (v) => { const [l, f = ''] = v.split(/,\s*/); return { f, l }; };
    const done = () => {
      if (!s) return; if (start) s.pages = start.includes('-') || !end || end === start ? start : `${start}-${end}`;
      if (eds.length) { if (s.type === 'chapter') s.editors = and(eds.map(first)); else if (!s.authors.length) s.authors = eds; }
      if (s.title || s.authors.length) out.push(s); s = null;
    };
    for (const l of String(text).replace(/^\uFEFF/, '').split(/\r\n?|\n/)) {
      const m = /^\s*([A-Z][A-Z0-9])  ?-(?: (.*))?$/.exec(l); if (!m) continue; const k = m[1], v = (m[2] || '').trim();
      if (k === 'TY') { done(); s = { type: KIND[v] || 'web', authors: [], title: '' }; start = end = ''; eds = []; } else if (k === 'ER') done(); else if (!s || !v) continue;
      else if (k === 'AU' || k === 'A1') s.authors.push(name(v)); else if (k === 'ED' || k === 'A2') eds.push(name(v)); else if (k === 'TI' || k === 'T1' || k === 'CT') s.title = s.title || v;
      else if (['T2', 'JO', 'JF', 'BT'].includes(k)) { if (k === 'BT' && s.type === 'book') s.title = s.title || v; else s.inside = s.inside || v; } else if (k === 'PY' || k === 'Y1' || k === 'DA') {
        const [y, mo, d] = v.split(/[/-]/); if (/^\d{4}$/.test(y)) s.y = s.y || y; if (+mo > 0 && +mo < 13) { s.m = +mo; if (+d > 0 && +d < 32) s.d = String(+d); }
      } else if (k === 'SP') start = v.replace(/[–—]/g, '-'); else if (k === 'EP') end = v; else if (PLAIN[k]) s[PLAIN[k]] = s[PLAIN[k]] || v;
    }
    done(); return out;
  }
  return { TYPES, STYLES, MONTHS, paper, entry, missing, shouty, titleCase, fromRis, source };
}));
