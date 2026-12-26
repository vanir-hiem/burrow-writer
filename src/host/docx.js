'use strict';
// Word files. read(buffer) -> { title, author, blocks, left }; write(book, look) -> buffer.
// Reads what a novel needs (headings, paragraphs, bold, italic, breaks) and says in `left` what it had to leave out. foot: the words of its footnotes and endnotes, in order; marks: [note 1] and so on where each one was.
const zip = require('./zip');
const { normalize, text, countText } = require('../engine/markdown');
const SC = require('../engine/script');

const NAMED = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
const char = (n) => { try { return String.fromCodePoint(n); } catch { return ''; } };
const plain = (s) => s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (all, hex, dec, name) => (hex ? char(parseInt(hex, 16)) : dec ? char(+dec) : NAMED[name] ?? all));
const attr = (tag, name) => { const m = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(tag); return m ? plain(m[1] ?? m[2]) : null; };
const on = (tag) => !['0', 'false', 'off', 'none'].includes(attr(tag, 'w:val'));
const BREAK = /^(?:(?:[*•·~#⁂§❦☙❧–—_=-]\s*)+)$/;
const DETAILS = 'Manuscript details', BYLINE = 'Manuscript byline'; // our own title page, not part of the story

function styleMap(xml) {
  const own = new Map();
  for (const [, tag, body] of xml.matchAll(/<w:style\b([^>]*)>([^]*?)<\/w:style>/g)) {
    const find = (n) => (new RegExp(`<w:${n}\\b[^>]*>`).exec(body) || [])[0];
    const pr = (/<w:rPr>([^]*?)<\/w:rPr>/.exec(body) || [])[1] || '', flag = (n) => { const t = new RegExp(`<w:${n}(?:\\s[^>]*)?/?>`).exec(pr); return t ? on(t[0]) : undefined; };
    const name = attr(find('name') || '', 'w:val') || '', lvl = attr(find('outlineLvl') || '', 'w:val');
    const heading = /^heading (\d)$/i.exec(name);
    own.set(attr(tag, 'w:styleId'), { name, base: attr(find('basedOn') || '', 'w:val'), level: heading ? +heading[1] : lvl !== null && +lvl < 9 ? +lvl + 1 : undefined, b: flag('b'), i: flag('i') });
  }
  return (id) => {
    const out = { name: own.get(id)?.name || '' };
    for (let s = own.get(id), n = 0; s && n < 20; s = own.get(s.base), n++) for (const k of ['level', 'b', 'i']) out[k] ??= s[k];
    if (!own.has(id) && /^heading\d$/i.test(id || '')) out.level = +id.slice(-1);
    return out;
  };
}

function read(buf, { marks = false } = {}) {
  if (buf.length > 3 && buf.readUInt32BE(0) === 0xd0cf11e0) throw new Error('This is an older Word file (.doc). Open it in Word, choose Save As, pick “Word Document (.docx)”, then bring that in.');
  const z = zip.read(buf), part = (n) => z.get(n)?.toString('utf8') || '';
  const xml = part('word/document.xml');
  if (!xml) throw new Error('This is not a Word document.');
  const style = styleMap(part('word/styles.xml')), core = part('docProps/core.xml');
  const prop = (n) => plain((new RegExp(`<${n}\\b[^>]*>([^<]*)</${n}>`).exec(core) || [])[1] || '').trim();
  const blocks = [], foot = [], notes = new Map(['foot', 'end'].flatMap(k => [...part(`word/${k}notes.xml`).matchAll(/<w:(?:foot|end)note\b([^>]*)>([^]*?)<\/w:(?:foot|end)note>/g)].map(([, tag, body]) => [k + attr(tag, 'w:id'), plain([...body.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<\/w:p>|<w:tab\/>/g)].map(m => m[1] ?? ' ').join('')).replace(/\s+/g, ' ').replace(/^[.\s]+/, '').trim()]))), left = { footnote: 0, picture: 0, table: 0, 'text box': 0 }; let title = '';
  let p = null, r = null, inPPr = false, inT = false, skip = 0;
  const SKIP = /^(?:w:del|w:moveFrom|mc:Fallback|w:txbxContent|w:pict|w:object)$/;

  function endPara() {
    const s = style(p.style), body = normalize(p.runs.map(x => ({ t: x.t, b: x.b ?? s.b, i: x.i ?? s.i })));
    if (body.length) { body[0].t = body[0].t.replace(/^\s+/, ''); body.at(-1).t = body.at(-1).t.replace(/\s+$/, ''); }
    const runs = normalize(body), t = text({ runs }).trim();
    if (s.name === DETAILS || s.name === BYLINE) return;
    if (/^title$/i.test(s.name || p.style || '') && t) { title = title || t.replace(/\s+/g, ' '); return; }
    const level = p.level ?? s.level;
    if (t && level && level < 10) blocks.push({ type: 'h', level, runs: [{ t: t.replace(/\s+/g, ' ') }] });
    else if (t && BREAK.test(t)) blocks.push({ type: 'break' });
    else blocks.push({ type: 'p', runs, ...(/quote/i.test(s.name) && { quote: true }) });
  }

  for (const [, tag, chars] of xml.matchAll(/<([^>]+)>|([^<]+)/g)) {
    if (chars !== undefined) { if (inT && r && !skip) r.t += plain(chars); continue; }
    const name = /^\/?([\w:]+)/.exec(tag)?.[1], close = tag[0] === '/', self = tag.endsWith('/');
    if (SKIP.test(name) && !self) { if (!close && name === 'w:txbxContent' && !skip) left['text box']++; skip += close ? -1 : 1; continue; }
    if (skip) continue;
    const put = (t) => { if (r && p) p.runs.push({ ...r, t }); };
    switch (name) {
      case 'w:p': if (close) { if (p) endPara(); p = null; } else if (self) blocks.push({ type: 'p', runs: [] }); else p = { runs: [], style: null }; break;
      case 'w:pPr': inPPr = !close && !self; break;
      case 'w:pStyle': if (p) p.style = attr(tag, 'w:val'); break;
      case 'w:outlineLvl': if (p && inPPr) p.level = +attr(tag, 'w:val') + 1; break;
      case 'w:r': r = close || self ? null : { t: '' }; break;
      case 'w:rStyle': if (r) { const s = style(attr(tag, 'w:val')); r.b ??= s.b; r.i ??= s.i; } break;
      case 'w:b': if (r) r.b = on(tag); break;
      case 'w:i': if (r) r.i = on(tag); break;
      case 'w:t': inT = !close && !self; if (close && r) { put(r.t); r.t = ''; } break;
      case 'w:tab': if (r) put('\t'); break;
      case 'w:br': if (!['page', 'column'].includes(attr(tag, 'w:type'))) put('\n'); break;
      case 'w:cr': put('\n'); break;
      case 'w:noBreakHyphen': put('-'); break;
      case 'w:footnoteReference': case 'w:endnoteReference': left.footnote++; foot.push(notes.get((name === 'w:footnoteReference' ? 'foot' : 'end') + attr(tag, 'w:id')) || ''); if (marks) put(` [note ${foot.length}]`); break;
      case 'w:drawing': if (!close) left.picture++; break;
      case 'w:tbl': if (!close) left.table++; break;
      default:
    }
  }
  return { title: title || prop('dc:title'), author: prop('dc:creator'), blocks, foot, left: Object.entries(left).filter(([, n]) => n).map(([k, n]) => `${n} ${n === 1 ? k : k === 'text box' ? 'text boxes' : `${k}s`}`) };
}

// ---- writing ----
// XML allows almost no control characters and no half emoji; Word calls a file with one "corrupt".
const x = (s) => String(s).toWellFormed().replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffd\ufffe\uffff]/g, '').replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const DOC = 'application/vnd.openxmlformats-officedocument.wordprocessingml.';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/';

const FIELD = '<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>1</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r>'; // the page number
const SIZE = (paper) => (paper === 'a4' ? 'w:w="11906" w:h="16838"' : 'w:w="12240" w:h="15840"');
const run = (r) => `<w:r>${r.b || r.i ? `<w:rPr>${r.b ? '<w:b/>' : ''}${r.i ? '<w:i/>' : ''}</w:rPr>` : ''}${r.t.split(/([\n\t])/).map(t => (t === '\n' ? '<w:br/>' : t === '\t' ? '<w:tab/>' : t ? `<w:t xml:space="preserve">${x(t)}</w:t>` : '')).join('')}</w:r>`;
const para = (style, runs) => `<w:p>${style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : ''}${runs.map(run).join('')}</w:p>`;

function styles(ms) {
  const font = ms ? 'Times New Roman' : 'Georgia';
  const st = (id, name, ppr, rpr = '', kind = '') => `<w:style w:type="paragraph" ${kind} w:styleId="${id}"><w:name w:val="${name}"/>${id === 'Normal' ? '' : '<w:basedOn w:val="Normal"/><w:next w:val="Normal"/>'}<w:qFormat/><w:pPr>${ppr}</w:pPr><w:rPr>${rpr}</w:rPr></w:style>`;
  const line = ms ? '<w:spacing w:before="0" w:after="0" w:line="480" w:lineRule="auto"/>' : '<w:spacing w:before="0" w:after="0" w:line="324" w:lineRule="auto"/>';
  const mid = (before, after) => `<w:spacing w:before="${before}" w:after="${after}"/><w:ind w:firstLine="0"/><w:jc w:val="center"/>`;
  return `${HEAD}<w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${font}" w:hAnsi="${font}" w:cs="${font}" w:eastAsia="${font}"/><w:sz w:val="${ms ? 24 : 22}"/><w:szCs w:val="${ms ? 24 : 22}"/></w:rPr></w:rPrDefault></w:docDefaults>`
    + st('Normal', 'Normal', `<w:widowControl${ms ? ' w:val="0"' : ''}/>${line}<w:ind w:firstLine="${ms ? 720 : 360}"/>`, '', 'w:default="1"')
    + st('Heading1', 'heading 1', `<w:keepNext/><w:pageBreakBefore/>${mid(ms ? 2880 : 2000, ms ? 480 : 720)}<w:outlineLvl w:val="0"/>`, ms ? '' : '<w:b/><w:sz w:val="36"/>')
    + st('Heading2', 'heading 2', `<w:keepNext/><w:spacing w:before="240" w:after="120"/><w:ind w:firstLine="0"/><w:outlineLvl w:val="1"/>`, '<w:b/>')
    + st('Title', 'Title', mid(ms ? 4320 : 3600, 240), ms ? '' : '<w:b/><w:sz w:val="56"/>')
    + st('Details', DETAILS, `<w:tabs><w:tab w:val="right" w:pos="9360"/></w:tabs><w:spacing w:line="240" w:lineRule="auto"/><w:ind w:firstLine="0"/>`)
    + st('Byline', BYLINE, mid(0, 0))
    + st('SceneBreak', 'Scene break', mid(ms ? 0 : 200, ms ? 0 : 200)) + '</w:styles>';
}

const count = (book) => book.chapters.reduce((n, c) => n + c.scenes.flat().reduce((m, b) => m + countText(text(b)), 0), 0);

function write(book, look = 'ms', { paper = 'letter' } = {}) {
  const ms = look === 'ms', brk = para('SceneBreak', [{ t: ms ? '#' : '* * *' }]);
  const words = count(book), about = words < 1000 ? words : Math.round(words / 1000) * 1000;
  const block = (b) => (b.type === 'break' ? brk : para(b.type === 'h' ? 'Heading2' : '', b.runs));
  const body = (ms ? para('Details', [{ t: `${book.author}\tabout ${about.toLocaleString('en-US')} words` }]) : '')
    + para('Title', [{ t: book.title }]) + (book.author ? para('Byline', [{ t: `by ${book.author}` }]) : '')
    + book.chapters.map(c => para('Heading1', [{ t: c.title }]) + c.scenes.filter(s => s.length).map(s => s.map(block).join('')).join(brk)).join('');
  const size = SIZE(paper);
  const head = `${[book.author.trim().split(/\s+/).pop(), book.title.toUpperCase()].filter(Boolean).join(' / ')}${ms ? ' / ' : ''}`;
  const line = `<w:p><w:pPr><w:ind w:firstLine="0"/><w:jc w:val="${ms ? 'right' : 'center'}"/></w:pPr>${ms ? run({ t: head }) : ''}${FIELD}</w:p>`;
  return pack({ book, styles: styles(ms), body, line, edge: ms ? 'header' : 'footer', size, left: 1440 });
}
// The files inside every Word file. line: what the header or footer (edge) says; count: the number of the first page; cover: it doesn't show there; notes: footnotes.xml.
function pack({ book, styles: look, body, line, edge, size, left, count: first, cover = true, notes }) {
  const tag = edge === 'header' ? 'hdr' : 'ftr';
  return zip.write([
    { name: '[Content_Types].xml', data: `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="${DOC}document.main+xml"/><Override PartName="/word/styles.xml" ContentType="${DOC}styles+xml"/><Override PartName="/word/${edge}1.xml" ContentType="${DOC}${edge}+xml"/>${notes ? `<Override PartName="/word/footnotes.xml" ContentType="${DOC}footnotes+xml"/>` : ''}<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>` },
    { name: '_rels/.rels', data: `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>` },
    { name: 'docProps/core.xml', data: `${HEAD}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${x(book.title)}</dc:title><dc:creator>${x(book.author)}</dc:creator></cp:coreProperties>` },
    { name: 'word/_rels/document.xml.rels', data: `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}styles" Target="styles.xml"/><Relationship Id="rId2" Type="${REL}${edge}" Target="${edge}1.xml"/>${notes ? `<Relationship Id="rId3" Type="${REL}footnotes" Target="footnotes.xml"/>` : ''}</Relationships>` },
    ...(notes ? [{ name: 'word/footnotes.xml', data: notes }] : []),
    { name: 'word/styles.xml', data: look },
    { name: `word/${edge}1.xml`, data: `${HEAD}<w:${tag} ${NS}>${line}</w:${tag}>` },
    { name: 'word/document.xml', data: `${HEAD}<w:document ${NS}><w:body>${body}<w:sectPr><w:${edge}Reference w:type="default" r:id="rId2"/><w:pgSz ${size}/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="${left}" w:header="720" w:footer="720" w:gutter="0"/>${first === undefined ? '' : `<w:pgNumType w:start="${first}"/>`}${cover ? '<w:titlePg/>' : ''}</w:sectPr></w:body></w:document>` },
  ]);
}

// A script: every line where the printed page has it, with Word turning the pages.
function writeScript(book, lines, { paper = 'letter', title = true } = {}) {
  const lay = SC.LAY[book.kind], font = 'Courier New', letter = 144; // a letter is a tenth of an inch, in Word's units
  const at = (runs, { indent = 0, width = 60, gap = 0, jc = 'left', keep = false, turn = false } = {}) => `<w:p><w:pPr>${keep ? '<w:keepNext/>' : ''}${turn ? '<w:pageBreakBefore/>' : ''}<w:spacing w:before="${gap * 240}" w:after="0" w:line="240" w:lineRule="exact"/><w:ind w:left="${indent * letter}" w:right="${(60 - indent - width) * letter}"/><w:jc w:val="${jc}"/></w:pPr>${runs.map(run).join('')}</w:p>`;
  const mid = (t, gap) => (t ? at([{ t }], { gap, jc: 'center' }) : ''), show = lines.map(l => ({ l, rows: SC.rows(l, book.kind) })).filter(x => x.rows.length);
  const front = title ? mid(SC.up(book.title), 16) + mid(book.kind === 'stage' ? 'by' : 'Written by', 2) + mid(book.author, 1) + mid(book.source, 2) + (book.contact ? at([{ t: book.contact }], { gap: 20 }) : '') : '';
  const body = front + show.map(({ l, rows }, n) => {
    const [indent, width, gap] = lay[l.k], runs = normalize(rows.flatMap((r, k) => [...(k && /\s/.test(SC.text(l)[r.o - 1]) ? [{ t: ' ' }] : []), ...r.runs]));
    const centred = book.kind === 'stage' && ['act', 'scene'].includes(l.k), next = show[n + 1]?.l.k;
    return at(runs, { indent, width, gap: n ? gap : 0, turn: !n && title, jc: centred ? 'center' : l.k === 'transition' && !/IN:$/i.test(SC.text(l)) ? 'right' : 'left', keep: ['act', 'scene'].includes(l.k) || (['character', 'paren'].includes(l.k) && ['paren', 'dialogue'].includes(next)) });
  }).join('');
  const look = `${HEAD}<w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${font}" w:hAnsi="${font}" w:cs="${font}" w:eastAsia="${font}"/><w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr></w:rPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>`;
  const line = `<w:p><w:pPr><w:jc w:val="right"/></w:pPr>${FIELD}${run({ t: '.' })}</w:p>`;
  return pack({ book, styles: look, body: body || at([]), line, edge: 'header', size: SIZE(paper), left: 2160, count: title ? 0 : 1 });
}

// A school paper (essay.js layout), with real Word headings, footnotes and page numbers, so it can be finished in Word.
function writePaper(L, { paper = 'letter' } = {}) {
  const { style } = L, apa = style === 'apa', chicago = style === 'chicago', b = apa ? '<w:b/>' : '', space = (before, after, line = 480) => `<w:spacing w:before="${before}" w:after="${after}" w:line="${line}" w:lineRule="auto"/>`, mid = '<w:ind w:firstLine="0"/><w:jc w:val="center"/>';
  const st = (id, name, ppr, rpr = '') => `<w:style w:type="paragraph" ${id === 'Normal' ? 'w:default="1" ' : ''}w:styleId="${id}"><w:name w:val="${name}"/>${id === 'Normal' ? '' : '<w:basedOn w:val="Normal"/><w:next w:val="Normal"/>'}<w:qFormat/><w:pPr>${ppr}</w:pPr><w:rPr>${rpr}</w:rPr></w:style>`;
  const look = `${HEAD}<w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman" w:eastAsia="Times New Roman"/><w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr></w:rPrDefault></w:docDefaults>`
    + st('Normal', 'Normal', `<w:widowControl w:val="0"/>${space(0, 0)}<w:ind w:firstLine="720"/>`)
    + st('Heading1', 'heading 1', `<w:keepNext/>${style === 'mla' ? '<w:ind w:firstLine="0"/>' : mid}<w:outlineLvl w:val="0"/>`, '<w:b/>')
    + st('Heading2', 'heading 2', `<w:keepNext/>${chicago ? mid : '<w:ind w:firstLine="0"/>'}<w:outlineLvl w:val="1"/>`, apa ? '<w:b/>' : chicago ? '' : '<w:i/>')
    + st('Title', 'Title', `${space(apa ? 1440 : chicago ? 2880 : 0, apa ? 480 : chicago ? 2400 : 0)}${mid}`, b)
    + st('TextTitle', 'Title above the text', `<w:pageBreakBefore/>${mid}`, b)
    + st('FirstPage', 'First page', style === 'mla' ? '<w:ind w:firstLine="0"/>' : mid)
    + st('Quote', 'Quote', `${chicago ? space(0, 240, 240) : ''}<w:ind w:left="720" w:firstLine="0"/>`)
    + st('ListTitle', 'List of sources title', `<w:keepNext/><w:pageBreakBefore/>${chicago ? space(0, 240) : ''}${mid}`, b)
    + st('Bibliography', 'Bibliography', `${chicago ? space(0, 240, 240) : ''}<w:ind w:left="720" w:hanging="720"/>`)
    + st('FootnoteText', 'footnote text', `${space(0, 120, 240)}<w:ind w:firstLine="720"/>`, '<w:sz w:val="20"/><w:szCs w:val="20"/>')
    + '<w:style w:type="character" w:styleId="FootnoteReference"><w:name w:val="footnote reference"/><w:rPr><w:vertAlign w:val="superscript"/></w:rPr></w:style></w:styles>';
  const at = (s, parts, turn) => `<w:p><w:pPr>${s ? `<w:pStyle w:val="${s}"/>` : ''}${turn ? '<w:pageBreakBefore/>' : ''}</w:pPr>${parts.map(r => (r.note ? `<w:r><w:rPr><w:rStyle w:val="FootnoteReference"/></w:rPr><w:footnoteReference w:id="${r.note}"/></w:r>` : run(r))).join('')}</w:p>`;
  const top = L.front.map(t => at('FirstPage', [{ t }])).join(''), title = at('Title', [{ t: L.title }]);
  const body = (style === 'mla' ? top + title : title + top + (apa ? at('TextTitle', [{ t: L.title }]) : ''))
    + (L.blocks.length ? L.blocks : [{ type: 'p', parts: [] }]).map((x, k) => at(x.type === 'h' ? `Heading${x.level}` : x.type === 'quote' ? 'Quote' : '', x.parts, chicago && !k)).join('')
    + (L.list.length ? at('ListTitle', [{ t: L.listTitle }]) + L.list.map(e => at('Bibliography', e.runs)).join('') : '');
  const line = `<w:p><w:pPr><w:ind w:firstLine="0"/><w:jc w:val="right"/></w:pPr>${L.head ? run({ t: `${L.head} ` }) : ''}${FIELD}</w:p>`;
  const rule = (id, type, what) => `<w:footnote w:type="${type}" w:id="${id}"><w:p><w:pPr>${space(0, 0, 240)}<w:ind w:firstLine="0"/></w:pPr><w:r><w:${what}/></w:r></w:p></w:footnote>`;
  const notes = L.notes.length ? `${HEAD}<w:footnotes ${NS}>${rule(-1, 'separator', 'separator')}${rule(0, 'continuationSeparator', 'continuationSeparator')}${L.notes.map((n, k) => `<w:footnote w:id="${k + 1}"><w:p><w:pPr><w:pStyle w:val="FootnoteText"/></w:pPr><w:r><w:footnoteRef/></w:r>${[{ t: '. ' }, ...n].map(run).join('')}</w:p></w:footnote>`).join('')}</w:footnotes>` : '';
  return pack({ book: { title: L.title, author: L.author || '' }, styles: look, body, line, edge: 'header', size: SIZE(paper), left: 1440, cover: chicago, count: chicago ? 0 : undefined, notes });
}

module.exports = { read, write, writeScript, writePaper, count, plain, attr, x };
