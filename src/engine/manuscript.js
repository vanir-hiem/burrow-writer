'use strict';
// A whole book as { title, author, chapters: [{ title, scenes: [blocks] }] } (blocks: see markdown.js).
// split() makes one from an imported file; toMarkdown() and toHtml() are two of the ways out (Word is in host/docx.js).
(function (root, make) { if (typeof module === 'object') module.exports = make(require('./markdown')); else root.BWManuscript = make(root.BWMarkdown); }(this, function (md) {
  const TYPED = /^(?:(?:chapter|part|book)\s+(?:\d+|[ivxlc]+|[a-z]+(?:[- ][a-z]+)?)(?:\s*[:.–—-].{0,80})?|prologue|epilogue|interlude|foreword|afterword)\.?$/i;
  const text = (b) => md.text(b).replace(/\s+/g, ' ').trim();
  const blank = (b) => b.type === 'p' && !text(b);

  function split(blocks, { title = '', author = '' } = {}) {
    let list = blocks;
    const words = list.filter(b => b.type !== 'break' && !blank(b)).length;
    if (list.filter(blank).length >= words / 3) list = list.filter(b => !blank(b)); // blank lines used as spacing
    let heads = list.filter(b => b.type === 'h');
    if (!heads.length) { list = list.map(b => (b.type === 'p' && TYPED.test(text(b)) ? { ...b, type: 'h', level: 1 } : b)); heads = list.filter(b => b.type === 'h'); }
    let top = Math.min(...heads.map(h => h.level));
    if (heads.length > 1 && heads.filter(h => h.level === top).length === 1 && list[0] === heads[0] && list[1] === heads[1]) {
      title = text(heads[0]) || title; list = list.slice(1); top = Math.min(...heads.slice(1).map(h => h.level));
    }
    const chapters = []; let ch = null;
    const chapter = (t) => { ch = { title: t, scenes: [[]] }; chapters.push(ch); };
    for (const b of list) {
      if (b.type === 'h' && b.level === top) { chapter(text(b) || 'Untitled chapter'); continue; }
      if (!ch) chapter(heads.length ? 'Opening' : 'Chapter 1');
      if (b.type === 'break') ch.scenes.push([]); else ch.scenes.at(-1).push(b.type === 'h' ? { ...b, level: 2 } : b);
    }
    if (!ch) chapter('Chapter 1');
    for (const c of chapters) {
      for (const s of c.scenes) { while (s.length && blank(s[0])) s.shift(); while (s.length && blank(s.at(-1))) s.pop(); }
      c.scenes = c.scenes.filter(s => s.length); if (!c.scenes.length) c.scenes.push([]);
    }
    return { title, author, chapters: chapters.filter(c => c.title !== 'Opening' || c.scenes[0].length) };
  }

  // A book from disk ({ chapters: [{ id, scenes: [{ id }] }] } plus the text of each scene) as one of ours.
  const fromBook = (book, texts, skip = []) => ({ title: book.title, author: book.author, chapters: book.chapters.filter(c => !skip.includes(c.id))
    .map(c => ({ title: c.title, scenes: c.scenes.map(s => md.parse(texts[s.id])) })) });

  const head = (level, t) => ({ type: 'h', level, runs: [{ t }] });
  const toMarkdown = (book) => md.serialize([head(1, book.title), ...book.chapters.flatMap(c => [head(2, c.title),
    ...c.scenes.filter(s => s.length).flatMap((s, k) => [...(k ? [{ type: 'break' }] : []), ...s.map(b => (b.type === 'h' ? { ...b, level: 3 } : b))])])]);

  const esc = (s) => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const inline = (runs) => runs.map(r => { let h = esc(r.t).replace(/\n/g, '<br/>'); if (r.i) h = `<em>${h}</em>`; if (r.b) h = `<strong>${h}</strong>`; return h; }).join('');
  const brk = (mark) => `<p class="brk">${mark}</p>`;
  const sceneHtml = (s, mark = '* * *') => s.map(b => (b.type === 'break' ? brk(mark) : b.type === 'h' ? `<h3>${inline(b.runs)}</h3>` : `<p>${inline(b.runs) || '<br/>'}</p>`)).join('');
  const toHtml = (book, mark = '* * *') => book.chapters.map(c => `<section><h2>${esc(c.title)}</h2>${c.scenes.filter(s => s.length).map(s => sceneHtml(s, mark)).join(brk(mark))}</section>`).join('');
  return { split, fromBook, toMarkdown, toHtml, sceneHtml, inline, esc };
}));
