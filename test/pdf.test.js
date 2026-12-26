'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { page } = require('../src/pdf');

const book = (o) => ({ title: 'Low Water', author: 'June Marsh', chapters: [], ...o });
test('a printed manuscript has a running header on every page but the title page', () => {
  const css = page(book(), 'ms');
  assert.match(css, /@page\{margin:1in;@top-right\{content:"Marsh \/ LOW WATER \/ " counter\(page\)/); assert.match(css, /@page:first\{@top-right\{content:none\}\}/);
});
test('a printed book has page numbers at the foot, and none on the title page', () => {
  const css = page(book(), 'book');
  assert.match(css, /@page\{margin:1in;@bottom-center\{content:"" counter\(page\)/); assert.match(css, /@page:first\{@bottom-center\{content:none\}\}/);
});
test('a title with quotes, slashes or tags in it stays inside the header', () => {
  const css = page(book({ title: 'A "B" \\ </style>', author: '' }), 'ms').split('</style>')[0];
  assert.ok(css.includes('content:"A \\22 B\\22  \\5c  \\3c /STYLE> / " counter(page)'), css.slice(0, 400));
});
