'use strict';
// A scene's text on disk (Markdown) <-> "blocks", the one shape the editor, exports and imports all share:
//   { type: 'p', runs } | { type: 'h', level, runs } | { type: 'break' }      run = { t: text, b?: true, i?: true }
// A line break inside a paragraph is '\n' in the text. Anything we don't format (lists, quotes) stays as plain text.
// Runs in both the app window and Node.
(function (root, make) { if (typeof module === 'object') module.exports = make(); else root.BWMarkdown = make(); }(this, function () {
  const BREAK = /^\s*(?:(?:\*\s*){3,}|(?:-\s*){3,}|(?:_\s*){3,}|#)$/;
  const HEADING = /^(#{1,6})\s+(.+?)(?:\s+#+)?\s*$/;
  const KEEPS_LINE = /^\s*(?:[-+*]\s|\d+[.)]\s|>)/;
  const BLANK = '&nbsp;'; // how Markdown spells an empty paragraph

  function normalize(runs) {
    const out = [];
    for (const r of runs) {
      if (!r.t) continue;
      const last = out[out.length - 1];
      if (last && !!last.b === !!r.b && !!last.i === !!r.i) { last.t += r.t; continue; }
      out.push({ t: r.t, ...(r.b ? { b: true } : {}), ...(r.i ? { i: true } : {}) });
    }
    return out;
  }

  // ---- reading ----
  function tokens(s) {
    const out = [];
    for (let k = 0; k < s.length;) {
      const c = s[k];
      if (c === '\\' && k + 1 < s.length && /[!-/:-@[-`{-~\n]/.test(s[k + 1])) { out.push({ t: s[k + 1] }); k += 2; continue; }
      if (c !== '*' && c !== '_') { out.push({ t: c }); k++; continue; }
      let n = 1; while (s[k + n] === c) n++;
      const before = s[k - 1] || ' ', after = s[k + n] || ' ';
      const literal = n > 3 || (/\s/.test(before) && /\s/.test(after)) || (c === '_' && /[\p{L}\p{N}]/u.test(before) && /[\p{L}\p{N}]/u.test(after));
      out.push(literal ? { t: c.repeat(n) } : { d: c, n, t: c.repeat(n), canOpen: !/\s/.test(after), canClose: !/\s/.test(before) });
      k += n;
    }
    return out;
  }
  function inline(s) {
    const toks = tokens(s);
    for (;;) { // a mark that never closes is just a star, so drop it and read again
      const open = { b: null, i: null }, runs = [];
      for (const k of toks) {
        const kinds = k.d ? [...(k.n > 1 ? ['b'] : []), ...(k.n !== 2 ? ['i'] : [])] : [];
        if (kinds.length && kinds.every(x => (open[x] ? open[x].d === k.d && k.canClose : k.canOpen))) { for (const x of kinds) open[x] = open[x] ? null : k; } else runs.push({ t: k.t, b: !!open.b, i: !!open.i });
      }
      const stuck = open.b || open.i;
      if (!stuck) return normalize(runs);
      delete stuck.d;
    }
  }
  function parse(md) {
    const blocks = []; let para = null;
    const flush = () => { if (para !== null) { const s = para.trim(); blocks.push({ type: 'p', runs: s === BLANK ? [] : inline(s) }); para = null; } };
    for (const line of String(md || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n')) {
      const h = HEADING.exec(line);
      if (!line.trim()) flush();
      else if (BREAK.test(line)) { flush(); blocks.push({ type: 'break' }); } else if (h) { flush(); blocks.push({ type: 'h', level: h[1].length, runs: inline(h[2]) }); } else if (para === null) para = line;
      else if (/(^|[^\\])(\\\\)*\\$/.test(para)) para += '\n' + line; // "\" at the end of a line is a line break
      else if (/ {2}$/.test(para) || KEEPS_LINE.test(line)) para = para.trimEnd() + '\\\n' + line;
      else para = para.trimEnd() + ' ' + line.trim();
    }
    flush();
    return blocks;
  }

  // ---- writing ----
  function inlineOut(runs) {
    const parts = [];
    for (const r of normalize(runs)) { // Markdown can't start or end italics on a space, so spaces step outside
      const [, a, mid, z] = /^(\s*)([^]*?)(\s*)$/.exec(r.t);
      if (r.b || r.i) parts.push({ t: a }, { ...r, t: mid }, { t: z }); else parts.push(r);
    }
    let s = '', b = false, i = false;
    const to = (nb, ni) => { s += (b !== nb ? '**' : '') + (i !== ni ? '*' : ''); b = nb; i = ni; };
    for (const r of normalize(parts)) { to(!!r.b, !!r.i); s += r.t.replace(/[\\*_]/g, '\\$&'); }
    to(false, false);
    return s.trim().split('\n').map(l => (/^\s*#{1,6}(\s|$)/.test(l) || BREAK.test(l) || l.trim() === BLANK ? l.replace(/\S/, '\\$&') : l)).join('\\\n');
  }
  function serialize(blocks) {
    const out = blocks.map(k => (k.type === 'break' ? '* * *' : k.type === 'h' ? '#'.repeat(k.level || 2) + ' ' + inlineOut(k.runs).replace(/\\?\n/g, ' ').replace(/(^|\s)(#+)$/, '$1\\$2') : inlineOut(k.runs) || BLANK));
    while (out.length && out[out.length - 1] === BLANK) out.pop();
    return out.length ? out.join('\n\n') + '\n' : '';
  }

  const text = (k) => (k.runs || []).map(r => r.t).join('');
  const countText = (s) => (s.match(/[^\s—–]+/g) || []).filter(w => /[\p{L}\p{N}]/u.test(w)).length;
  const count = (md) => parse(md).reduce((n, k) => n + countText(text(k)), 0);
  return { parse, serialize, inline, inlineOut, normalize, count, countText, text };
}));
