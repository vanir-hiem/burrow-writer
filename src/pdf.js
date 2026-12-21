'use strict';
// PDF: lay the book out as a page in a hidden window with scripts off, and let Chromium print it.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { pathToFileURL } = require('url');
const { toHtml, esc } = require('./engine/manuscript');
const { count } = require('./host/docx');

const FONTS = path.join(__dirname, 'engine', 'fonts');
const face = (file, style) => `@font-face{font-family:Literata;font-style:${style};font-weight:200 900;src:url("${pathToFileURL(path.join(FONTS, file)).href}")}`;

function page(book, look) {
  const ms = look !== 'book', words = count(book), about = words < 1000 ? words : Math.round(words / 1000) * 1000;
  const css = ms
    ? `body{font:12pt/2 "Times New Roman",Times,serif}p{text-indent:.5in}h2{font:inherit;padding-top:2.2in;margin-bottom:.4in}h1{font:inherit;padding-top:3in}.top{display:flex;justify-content:space-between;line-height:1.2}`
    : `${face('literata-latin-wght-normal.woff2', 'normal')}${face('literata-latin-wght-italic.woff2', 'italic')}body{font:11pt/1.55 Literata,Georgia,serif;text-align:justify;hyphens:auto}p{text-indent:1.5em}h2{font-size:18pt;line-height:1.2;padding-top:1.5in;margin-bottom:.6in}h1{font-size:30pt;line-height:1.15;padding-top:2.6in}h2+p,.brk+p,h3+p{text-indent:0}.brk{margin:1em 0}`;
  return `<!DOCTYPE html><html lang="en"><meta charset="utf-8"><title>${esc(book.title)}</title><style>*{margin:0}${css}
h1,h2,.by,.brk{text-align:center;text-indent:0}h3{font-size:1em;margin:1em 0 .5em}section{break-before:page}h2,h3,.brk{break-after:avoid}p{orphans:2;widows:2}</style>
${ms ? `<div class="top"><span>${esc(book.author)}</span><span>about ${about.toLocaleString('en-US')} words</span></div>` : ''}<h1>${esc(book.title)}</h1>${book.author ? `<p class="by">by ${esc(book.author)}</p>` : ''}${ms ? toHtml(book, '#') : toHtml(book)}</html>`;
}

function createPdf({ BrowserWindow, dir, paper }) {
  return async function pdf(book, look) {
    const file = path.join(dir, `burrow-writer-${crypto.randomBytes(8).toString('hex')}.html`);
    fs.writeFileSync(file, page(book, look), { mode: 0o600 });
    const w = new BrowserWindow({ show: false, webPreferences: { javascript: false, sandbox: true, contextIsolation: true, nodeIntegration: false } });
    try {
      await w.loadFile(file);
      const name = [book.author.trim().split(/\s+/).pop(), book.title.toUpperCase()].filter(Boolean).join(' / ');
      const edge = (align, t) => `<div style="width:100%;padding:0 1in;text-align:${align};font:10pt 'Times New Roman',serif">${t}<span class="pageNumber"></span></div>`;
      // shortcut: the header also shows on the title page; upgrade when Chromium's own page headers (Electron 35+) are in.
      return await w.webContents.printToPDF({
        pageSize: paper === 'a4' ? 'A4' : 'Letter', margins: { top: 1, bottom: 1, left: 1, right: 1 }, displayHeaderFooter: true, generateDocumentOutline: true,
        headerTemplate: look === 'book' ? '<span></span>' : edge('right', `${esc(name)} / `), footerTemplate: look === 'book' ? edge('center', '') : '<span></span>',
      });
    } finally { w.destroy(); fs.rmSync(file, { force: true }); }
  };
}

module.exports = { createPdf, page };
