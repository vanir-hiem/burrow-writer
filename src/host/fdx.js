'use strict';
// Final Draft files. There is no published description of the format, so this keeps to the parts every such file has:
// typed paragraphs, bold and italic, what happens in a scene, and the title page.
const SC = require('../engine/script');
const { normalize } = require('../engine/markdown');
const { plain, attr, x } = require('./docx');

const TYPES = { scene: 'Scene Heading', action: 'Action', character: 'Character', paren: 'Parenthetical', dialogue: 'Dialogue', transition: 'Transition' };
const KINDS = { ...Object.fromEntries(Object.entries(TYPES).map(([k, t]) => [t, k])), 'New Act': 'act', Lyrics: 'dialogue', Singing: 'dialogue' }; // anything else is read as action

// -> { title, author, lines, left }
function read(source) {
  const xml = source.replace(/^\uFEFF/, '').replace(/<!--(?:(?!<!--)[^])*?-->/g, '');
  if (!/<FinalDraft\b/.test(xml)) throw new Error('This is not a Final Draft script, or it is damaged. If it is an older .fdr file, open it in Final Draft and save it as .fdx first.');
  const out = [], front = [], left = new Set(), open = [], within = []; let words = null, scene = null;
  const inside = (n) => within.includes(n);
  function end(p) {
    const runs = normalize(p.runs.map(r => ({ ...r, t: r.t.replace(/\s*\n\s*/g, ' ') }))), t = SC.text({ runs }).trim();
    if (inside('Summary')) { if (scene && t) scene.syn = [scene.syn, t].filter(Boolean).join(' '); return; }
    if (inside('TitlePage')) { if (t) front.push(t); return; }
    if (!p.type) return;
    const k = Object.hasOwn(KINDS, p.type) ? KINDS[p.type] : 'action', syn = p.line.syn;
    if (!t && k !== 'scene') return;
    const line = { k, runs, ...(syn ? { syn } : {}) };
    if (k === 'paren' && /^\(.*\)$/.test(t)) line.runs = normalize(cut(runs, SC.text({ runs }).indexOf('(') + 1, SC.text({ runs }).lastIndexOf(')')));
    out.push(line);
  }
  const cut = (runs, a, z) => { let at = 0; return runs.map(r => { const t = r.t.slice(Math.max(0, a - at), Math.max(0, z - at)); at += r.t.length; return { ...r, t }; }); };
  // Only the script itself and its title page: the rest of the file is Final Draft's own settings.
  for (const [, tag, chars] of xml.matchAll(/<([^<>]+)>|([^<]+)/g)) {
    if (chars !== undefined) { if (words) words.t += plain(chars); continue; }
    const name = /^\/?([\w:]+)/.exec(tag)?.[1], close = tag[0] === '/', self = tag.endsWith('/'); if (!name) continue;
    if (name === 'Paragraph') {
      if (close) { const p = open.pop(); if (p) end(p); } else if (!self && (inside('Content') || inside('Summary')) && !inside('ScriptNote')) { const p = { type: attr(tag, 'Type'), runs: [], line: {} }; open.push(p); if (p.type === 'Scene Heading') { scene = p.line; if (attr(tag, 'Number')) left.add('scene numbers'); } } else if (!self) open.push(null);
    } else if (name === 'Text') {
      if (close || self) words = null; else { const p = open.at(-1), style = attr(tag, 'Style') || ''; words = null; if (p) { words = { t: '', b: /Bold/.test(style), i: /Italic|Underline/.test(style) }; p.runs.push(words); } }
    } else if (['Content', 'TitlePage', 'Summary', 'ScriptNote', 'DualDialogue'].includes(name) && !self) {
      if (close) within.splice(within.lastIndexOf(name), 1); else { within.push(name); if (name === 'ScriptNote') left.add('notes'); if (name === 'DualDialogue') left.add('side-by-side dialogue'); }
    }
  }
  const by = front.findIndex(t => /\bby:?$/i.test(t));
  return { title: front[0] || '', author: by > 0 ? front[by + 1] || '' : '', lines: out.length ? out : SC.read('').lines, left: [...left] };
}

function write(book, lines, { title = true, nums = false } = {}) {
  let n = 0;
  const words = (runs) => runs.map(r => `<Text${r.b || r.i ? ` Style="${[r.b && 'Bold', r.i && 'Italic'].filter(Boolean).join('+')}"` : ''}>${x(r.t)}</Text>`).join('');
  const body = lines.filter(l => TYPES[l.k]).map(l => {
    const runs = normalize(SC.rows(l, 'screen').flatMap((r, k) => [...(k && /\s/.test(SC.text(l)[r.o - 1]) ? [{ t: ' ' }] : []), ...r.runs])); // as printed: capitals, (brackets), no notes
    if (!runs.length) return '';
    return `<Paragraph${l.k === 'scene' && nums ? ` Number="${++n}"` : ''} Type="${TYPES[l.k]}">${l.k === 'scene' && l.syn ? `<SceneProperties><Summary><Paragraph><Text>${x(l.syn)}</Text></Paragraph></Summary></SceneProperties>` : ''}${words(runs)}</Paragraph>\n`;
  }).join('');
  const mid = (t) => `<Paragraph Alignment="Center"><Text>${x(t)}</Text></Paragraph>\n`;
  const front = title ? `<TitlePage><Content>\n${mid('').repeat(18)}${mid(SC.up(book.title))}${mid('')}${mid('Written by')}${mid('')}${mid(book.author)}${book.source ? mid('') + mid(book.source) : ''}${book.contact ? `${mid('').repeat(20)}<Paragraph Alignment="Left"><Text>${x(book.contact)}</Text></Paragraph>\n` : ''}</Content></TitlePage>\n` : '';
  return `<?xml version="1.0" encoding="UTF-8" standalone="no" ?>\n<FinalDraft DocumentType="Script" Template="No" Version="1">\n<Content>\n${body}</Content>\n${front}</FinalDraft>\n`;
}

module.exports = { read, write };
