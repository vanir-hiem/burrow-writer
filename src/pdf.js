'use strict';
// PDF: lay the book out as a page in a hidden window with scripts off, and let Chromium print it.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { pathToFileURL } = require('url');
const { toHtml, inline, esc } = require('./engine/manuscript');
const { count } = require('./host/docx');

const FONTS = path.join(__dirname, 'engine', 'vendor', 'burrow-ui', 'fonts');
const face = (file, style) => `@font-face{font-family:Literata;font-style:${style};font-weight:200 900;src:url("${pathToFileURL(path.join(FONTS, file)).href}")}`;

// The line at the top or foot of each page. Page 1 is the title page and has none.
const name = (book) => [book.author.trim().split(/\s+/).pop(), book.title.toUpperCase()].filter(Boolean).join(' / ');
const quote = (t) => `"${t.replace(/["\\<\n\r\f]/g, c => `\\${c.charCodeAt(0).toString(16)} `)}"`;
const edges = (book, look) => {
  const [box, text] = look === 'book' ? ['@bottom-center', ''] : ['@top-right', `${name(book)} / `];
  return `@page{margin:1in;${box}{content:${quote(text)} counter(page);font:10pt "Times New Roman",serif}}@page:first{${box}{content:none}}`;
};

function page(book, look) {
  const ms = look !== 'book', words = count(book), about = words < 1000 ? words : Math.round(words / 1000) * 1000;
  const css = ms
    ? `body{font:12pt/2 "Times New Roman",Times,serif}p{text-indent:.5in}h2{font:inherit;padding-top:2.2in;margin-bottom:.4in}h1{font:inherit;padding-top:3in}.top{display:flex;justify-content:space-between;line-height:1.2}`
    : `${face('literata.woff2', 'normal')}${face('literata-italic.woff2', 'italic')}body{font:11pt/1.55 Literata,Georgia,serif;text-align:justify;hyphens:auto}p{text-indent:1.5em}h2{font-size:18pt;line-height:1.2;padding-top:1.5in;margin-bottom:.6in}h1{font-size:30pt;line-height:1.15;padding-top:2.6in}h2+p,.brk+p,h3+p{text-indent:0}.brk{margin:1em 0}`;
  return `<!DOCTYPE html><html lang="en"><meta charset="utf-8"><title>${esc(book.title)}</title><style>${edges(book, look)}*{margin:0}${css}
h1,h2,.by,.brk{text-align:center;text-indent:0}h3{font-size:1em;margin:1em 0 .5em}section{break-before:page}h2,h3,.brk{break-after:avoid}p{orphans:2;widows:2}</style>
${ms ? `<div class="top"><span>${esc(book.author)}</span><span>about ${about.toLocaleString('en-US')} words</span></div>` : ''}<h1>${esc(book.title)}</h1>${book.author ? `<p class="by">by ${esc(book.author)}</p>` : ''}${ms ? toHtml(book, '#') : toHtml(book)}</html>`;
}

// A script comes as whole sheets of Courier (script.js), 85 letters by 66 lines, so each one is exactly a US Letter page.
const scriptPage = ({ title, sheets }) => `<!DOCTYPE html><html lang="en"><meta charset="utf-8"><title>${esc(title)}</title><style>@page{size:8.5in 11in;margin:0}*{margin:0}pre{font:12pt/12pt "Courier Prime","Courier New",Courier,monospace;font-variant-ligatures:none;height:11in;overflow:hidden}pre+pre{break-before:page}</style>${sheets.map(s => `<pre>${s.map(inline).join('\n')}</pre>`).join('')}</html>`;

function createPdf({ BrowserWindow, dir, paper }) {
  return async function pdf(book, look) {
    const file = path.join(dir, `burrow-writer-${crypto.randomBytes(8).toString('hex')}.html`);
    const script = look === 'script';
    fs.writeFileSync(file, script ? scriptPage(book) : page(book, look), { mode: 0o600 });
    const w = new BrowserWindow({ show: false, webPreferences: { javascript: false, sandbox: true, contextIsolation: true, nodeIntegration: false } });
    try {
      await w.loadFile(file);
      if (script) return await w.webContents.printToPDF({ pageSize: 'Letter', margins: { top: 0, bottom: 0, left: 0, right: 0 } });
      const edge = (align, t) => `<div style="width:100%;padding:0 1in;text-align:${align};font:10pt 'Times New Roman',serif">${t}<span class="pageNumber"></span></div>`;
      // shortcut: Chromium before 131 can't draw the @page lines, so there the header also shows on the title page; drop this once Burrow Owner is past Electron 33.
      const old = parseInt(process.versions.chrome, 10) < 131 && {
        displayHeaderFooter: true, headerTemplate: look === 'book' ? '<span></span>' : edge('right', `${esc(name(book))} / `), footerTemplate: look === 'book' ? edge('center', '') : '<span></span>',
      };
      return await w.webContents.printToPDF({ pageSize: paper === 'a4' ? 'A4' : 'Letter', margins: { top: 1, bottom: 1, left: 1, right: 1 }, generateDocumentOutline: true, ...old });
    } finally { w.destroy(); fs.rmSync(file, { force: true }); }
  };
}

module.exports = { createPdf, page, scriptPage };
