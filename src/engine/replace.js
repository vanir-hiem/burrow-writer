'use strict';
// Find and replace over blocks (see markdown.js), so matches ignore formatting and the formatting survives a replacement.
(function (root, make) { if (typeof module === 'object') module.exports = make(require('./markdown')); else root.BWReplace = make(root.BWMarkdown); }(this, function (md) {
  const QUOTES = [["'", '[\'‘’]'], ['"', '["“”]']], LETTER = '[\\p{L}\\p{N}\\p{M}]';

  // A straight quote also finds a curly one, since the page turns them curly as you type. Null when there is nothing to find.
  function pattern(find, { caps, whole }) {
    if (!find) return null;
    let s = find.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); for (const [q, any] of QUOTES) s = s.replaceAll(q, any);
    return new RegExp(whole ? `(?<!${LETTER})${s}(?!${LETTER})` : s, caps ? 'gu' : 'giu');
  }
  const found = (b, rx) => (rx && b.runs ? [...md.text(b).matchAll(rx)].filter(m => m[0]).map(m => [m.index, m[0]]) : []);

  // Every match in order, with a few whole words either side to show where it is.
  function hits(blocks, rx) {
    const flat = (s) => s.replace(/\s/g, ' ');
    return blocks.flatMap(b => found(b, rx).map(([at, was]) => {
      const t = md.text(b), end = at + was.length;
      return { was, before: at > 45 ? `… ${flat(t.slice(at - 45, at)).replace(/^\S*\s/, '')}` : flat(t.slice(0, at)), after: t.length > end + 55 ? `${flat(t.slice(end, end + 55)).replace(/\s\S*$/, '')} …` : flat(t.slice(end)) };
    }));
  }
  // What a match turns into: when capitals don't matter, a word that had one keeps one.
  const fit = (was, to, { caps }) => (!caps && /^\p{Lu}/u.test(was) ? to.replace(/^./u, c => c.toUpperCase()) : to);

  // make(match) -> its replacement; keep(n) says whether the nth match (counted as in hits) changes.
  function replace(blocks, rx, make, keep = () => true) {
    let n = 0;
    return blocks.map(b => {
      const cuts = found(b, rx).filter(() => keep(n++)); if (!cuts.length) return b;
      const runs = []; let at = 0;
      for (const r of b.runs) {
        const end = at + r.t.length; let t = '', k = at;
        for (const [from, was] of cuts) {
          const to = from + was.length; if (to <= at || from >= end) continue;
          t += r.t.slice(k - at, Math.max(from, at) - at) + (from >= at ? make(was) : ''); k = Math.min(to, end); // the first part carries it
        }
        runs.push({ ...r, t: t + r.t.slice(k - at) }); at = end;
      }
      return { ...b, runs: md.normalize(runs) };
    });
  }
  return { pattern, hits, fit, replace };
}));
