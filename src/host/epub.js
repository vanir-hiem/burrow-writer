'use strict';
// Ebooks (EPUB 3): write(book) -> buffer. One page per chapter, a title page and a contents list; no cover picture.
const crypto = require('crypto');
const zip = require('./zip');
const { toHtml, esc } = require('../engine/manuscript');

const xml = (s) => s.toWellFormed().replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffd\ufffe\uffff]/g, ''); // XML can't hold these
const CSS = `body{line-height:1.5;margin:0 5%}p{margin:0;text-indent:1.5em}h1,h2,.brk,.by{text-align:center;text-indent:0}
h1{margin-top:30%}h2{margin:15% 0 10%}h2+p,h3+p,.brk+p{text-indent:0}.brk{margin:1em 0}ol{list-style:none;padding:0}
`;
// shortcut: books are marked as English, like the spelling; upgrade when the app offers other languages.
const page = (title, body) => `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="en" xml:lang="en"><head><title>${esc(title)}</title><link rel="stylesheet" href="book.css"/></head><body>${body}</body></html>
`;

function write(book) {
  const h = crypto.createHash('sha256').update(`${book.title}\n${book.author}`).digest('hex'); // the same book replaces itself on a reader
  const id = `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
  const named = (t, other) => xml(t).trim() || other; // readers refuse an empty title
  book = { ...book, title: named(book.title, 'Untitled novel'), author: named(book.author, '') };
  const chapters = book.chapters.map((c, k) => ({ ...c, title: named(c.title, 'Untitled chapter'), file: `chapter-${k + 1}.xhtml` }));
  const pages = [
    ['title.xhtml', page(book.title, `<h1>${esc(book.title)}</h1>${book.author ? `<p class="by">${esc(book.author)}</p>` : ''}`)],
    ['nav.xhtml', page('Contents', `<nav epub:type="toc"><h2>Contents</h2><ol>${chapters.map(c => `<li><a href="${c.file}">${esc(c.title)}</a></li>`).join('')}</ol></nav>`)],
    ...chapters.map(c => [c.file, page(c.title, toHtml({ chapters: [c] }))]),
  ];
  const ref = (f) => f.replace('.xhtml', '');
  const opf = `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id" xml:lang="en"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">urn:uuid:${id}</dc:identifier><dc:title>${esc(book.title)}</dc:title><dc:language>en</dc:language>${book.author ? `<dc:creator>${esc(book.author)}</dc:creator>` : ''}<meta property="dcterms:modified">${new Date().toISOString().slice(0, 19)}Z</meta></metadata>
<manifest>${pages.map(([f]) => `<item id="${ref(f)}" href="${f}" media-type="application/xhtml+xml"${f === 'nav.xhtml' ? ' properties="nav"' : ''}/>`).join('')}<item id="css" href="book.css" media-type="text/css"/></manifest>
<spine>${pages.map(([f]) => `<itemref idref="${ref(f)}"/>`).join('')}</spine></package>
`;
  return zip.write([
    { name: 'mimetype', data: 'application/epub+zip', store: true },
    { name: 'META-INF/container.xml', data: '<?xml version="1.0"?>\n<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>\n' },
    { name: 'OEBPS/book.opf', data: xml(opf) },
    { name: 'OEBPS/book.css', data: CSS },
    ...pages.map(([f, data]) => ({ name: `OEBPS/${f}`, data: xml(data) })),
  ]);
}

module.exports = { write };
