'use strict';
// Fills printed pages with a school paper (essay.js layout), word by word, so that a footnote lands under the page that cites it.
// The preview, the page count and the PDF all use this, so they agree. It needs a real page to measure on, and pages.css.
(function () {
  const { esc, inline } = window.BWManuscript;
  // Pieces a page can end after: words, single Chinese and Japanese letters, and parts of anything endless.
  const ONE = '[\\p{sc=Han}\\p{sc=Hira}\\p{sc=Kana}ー]\\p{P}*', PIECES = new RegExp(`${ONE}\\s*|(?:(?!${ONE})\\S){1,80}\\s*|\\s+`, 'gu'), ENDS = new RegExp(`(?:\\s|<br/>|${ONE})(?:</\\w+>)*$`, 'u');
  const words = (runs) => runs.flatMap(r => (r.t.match(PIECES) || []).map(t => inline([{ ...r, t }])));
  function items(L) {
    const apa = L.style === 'apa', mla = L.style === 'mla', one = (cls, t, more) => ({ cls, w: words([{ t }]), ...more }), b = apa ? ' b' : '';
    const top = mla ? [...L.front.map(t => one('nl', t)), one('mid', L.title)] : [one('mid t', L.title), ...L.front.map((t, k) => one(k ? 'mid' : 'mid first', t)), ...(apa ? [one('mid b', L.title, { fresh: true })] : [])];
    const body = L.blocks.map((x, k) => ({ cls: x.type === 'h' ? `h${x.level}` : x.type === 'quote' ? 'bq' : 'pp', fresh: !k && L.style === 'chicago', w: x.parts.flatMap(r => (r.note ? [{ h: `<sup>${r.note}</sup>`, note: r.note }] : words([r]))) }));
    return [...top, ...body, ...(L.list.length ? [one(`mid lt${b}`, L.listTitle, { fresh: true }), ...L.list.map(e => ({ cls: 'ref', w: words(e.runs) }))] : [])];
  }
  // Adds the pages to box and returns how many there are. paper: 'letter' or 'a4'.
  function fill(box, L, paper) {
    let page, body, notes, no = 0;
    const open = () => {
      no++; const n = L.style === 'chicago' ? no - 1 : no; page = document.createElement('div'); page.className = `pg ess ${L.style}${paper === 'a4' ? ' a4' : ''}`; page.dataset.buObject = '';
      page.innerHTML = `<div class="no">${L.head ? `${esc(L.head)} ` : ''}${n || ''}</div><div class="in"><div class="bd"></div><div class="fn"></div></div>`; box.append(page); body = page.querySelector('.bd'); notes = page.querySelector('.fn');
    };
    const over = () => body.offsetHeight + notes.offsetHeight > body.parentElement.clientHeight + 1;
    const set = (e, w) => {
      e.innerHTML = w.map(x => x.h || x).join(''); e.fns?.forEach(x => x.remove());
      e.fns = w.filter(x => x.h).map(x => { const p = document.createElement('p'); p.innerHTML = `${x.note}. ${inline(L.notes[x.note - 1])}`; notes.append(p); return p; });
    };
    open();
    for (const it of items(L)) {
      if (it.fresh) open(); let { w, cls } = it; if (!w.length) w = ['&nbsp;'];
      for (;;) {
        const e = document.createElement('p'); e.className = cls; body.append(e); set(e, w); if (!over()) break;
        let a = 0, z = w.length - 1; while (a < z) { const m = Math.ceil((a + z) / 2); set(e, w.slice(0, m)); if (over()) z = m - 1; else a = m; } // the most words that fit
        while (a > 0 && !ENDS.test(w[a - 1].h || w[a - 1])) a--; // never inside a word, or between a word and its note
        const alone = body.children.length === 1; if (!a && alone) a = Math.max(1, z); // longer than a page by itself: let it run over
        if (alone && a >= w.length) break;
        if (a) { set(e, w.slice(0, a)); w = w.slice(a); if (!/ on$/.test(cls)) cls += ' on'; } else { set(e, []); e.remove(); }
        const head = !a && body.children.length > 1 && /^(?:h1|h2)$/.test(body.lastElementChild.className) ? body.lastElementChild : null; open(); if (head) body.append(head); // a heading stays with what follows
      }
    }
    return no;
  }
  window.BWPages = { fill };
}());
