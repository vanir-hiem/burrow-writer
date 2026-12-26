'use strict';
// The examples the guides themselves publish (style.mla.org, apastyle.apa.org), and Chicago's rules from chicagomanualofstyle.org
const test = require('node:test'), assert = require('node:assert/strict'), C = require('../src/engine/cite');
const flat = (r) => r.map(x => (x.i ? `_${x.t}_` : x.t)).join(''), A = (...n) => n.map(x => { const [l, f = ''] = x.split(', '); return { l, f }; });
const mantel = { id: 'a', type: 'book', authors: A('Mantel, Hilary'), title: 'Wolf Hall', publisher: 'Picador', y: '2010' };
const goldman = { id: 'b', type: 'journal', authors: A('Goldman, Anne'), title: 'Questions of transport: Reading Primo Levi reading Dante', inside: 'The Georgia Review', vol: '64', no: '1', y: '2010', pages: '69-88', db: 'JSTOR', url: 'https://www.jstor.org/stable/41403188' };
const grady = { id: 'c', type: 'journal', authors: A('Grady, J. S.', 'Her, M.', 'Moreno, G.', 'Perez, C.', 'Yelinek, J.'), title: 'Emotions in storybooks: A comparison of storybooks that represent ethnic and racial groups in the United States', inside: 'Psychology of Popular Media Culture', vol: '8', no: '3', y: '2019', pages: '207-217', doi: '10.1037/ppm0000185' };
const ryb = { id: 'd', type: 'journal', authors: A('Rybaczewska, M.', 'Sparks, L.'), title: 'Ageing consumers and e-commerce activities', inside: 'Ageing and Society', vol: '42', no: '8', y: '2022', pages: '1879-1898', doi: '10.1017/S0144686X20001932' };
const bologna = { id: 'e', type: 'web', authors: A('Bologna, Caroline'), title: 'Why some people with anxiety love watching horror movies', inside: 'HuffPost', y: '2019', m: 10, d: '31', url: 'https://www.huffpost.com/x' };
const nimh = { id: 'f', type: 'web', authors: A('National Institute of Mental Health'), title: 'Anxiety disorders', inside: '', y: '2018', m: 7, url: 'https://www.nimh.nih.gov/x' };
test('MLA', () => {
  assert.equal(flat(C.entry('mla', mantel)), 'Mantel, Hilary. _Wolf Hall_. Picador, 2010.');
  assert.equal(flat(C.entry('mla', goldman)), 'Goldman, Anne. “Questions of Transport: Reading Primo Levi Reading Dante.” _The Georgia Review_, vol. 64, no. 1, 2010, pp. 69-88. _JSTOR_, www.jstor.org/stable/41403188.');
  assert.equal(flat(C.entry('mla', { type: 'web', authors: A('Deresiewicz, William'), title: 'The death of the artist—and the birth of the creative entrepreneur', inside: 'The Atlantic', y: '2014', m: 12, d: '28', url: 'https://theatlantic.com/x/' })), 'Deresiewicz, William. “The Death of the Artist—and the Birth of the Creative Entrepreneur.” _The Atlantic_, 28 Dec. 2014, theatlantic.com/x/.');
  assert.match(flat(C.entry('mla', ryb)), /pp\. 1879-1898, https:\/\/doi\.org\/10\.1017\/S0144686X20001932\.$/); // no database: one container
  const { text } = C.paper('mla', [mantel, ryb, grady], [{ id: 'a', p: '23' }, { id: 'd', p: '1880-81' }, { id: 'c' }, { id: 'a', p: '9', named: true }]);
  assert.deepEqual(text.map(flat), ['(Mantel 23)', '(Rybaczewska and Sparks 1880-81)', '(Grady et al.)', '(9)']);
});
test('APA', () => {
  assert.equal(flat(C.entry('apa', grady)), 'Grady, J. S., Her, M., Moreno, G., Perez, C., & Yelinek, J. (2019). Emotions in storybooks: A comparison of storybooks that represent ethnic and racial groups in the United States. _Psychology of Popular Media Culture_, _8_(3), 207–217. https://doi.org/10.1037/ppm0000185');
  assert.equal(flat(C.entry('apa', ryb)), 'Rybaczewska, M., & Sparks, L. (2022). Ageing consumers and e-commerce activities. _Ageing and Society_, _42_(8), 1879–1898. https://doi.org/10.1017/S0144686X20001932');
  assert.equal(flat(C.entry('apa', bologna)), 'Bologna, C. (2019, October 31). _Why some people with anxiety love watching horror movies_. HuffPost. https://www.huffpost.com/x');
  assert.equal(flat(C.entry('apa', nimh)), 'National Institute of Mental Health. (2018, July). _Anxiety disorders_. https://www.nimh.nih.gov/x');
  const p = C.paper('apa', [ryb, grady, nimh, { ...mantel, id: 'z', title: 'Bring up' }, mantel], [{ id: 'd', p: '1880' }, { id: 'c', named: true }, { id: 'f' }, { id: 'a' }, { id: 'z' }]);
  assert.deepEqual(p.text.map(flat), ['(Rybaczewska & Sparks, 2022, p. 1880)', '(2019)', '(National Institute of Mental Health, 2018)', '(Mantel, 2010b)', '(Mantel, 2010a)']);
  assert.deepEqual(p.list.map(x => x.id), ['c', 'z', 'a', 'f', 'd']);
});
test('Chicago notes: full first, short after, no city, names as the 18th edition has them', () => {
  const p = C.paper('chicago', [mantel, ryb, grady], [{ id: 'a', p: '23' }, { id: 'd', p: '1880-81' }, { id: 'a', p: '30' }, { id: 'c' }]);
  assert.deepEqual(p.notes.map(flat), ['Hilary Mantel, _Wolf Hall_ (Picador, 2010), 23.', 'M. Rybaczewska and L. Sparks, “Ageing Consumers and E-Commerce Activities,” _Ageing and Society_ 42, no. 8 (2022): 1880–81, https://doi.org/10.1017/S0144686X20001932.', 'Mantel, _Wolf Hall_, 30.', p.notes.length && flat(p.notes[3])]);
  assert.match(flat(p.notes[3]), /^J\. S\. Grady et al\., “Emotions/);
  assert.equal(flat(p.list[1].runs), 'Mantel, Hilary. _Wolf Hall_. Picador, 2010.'); assert.match(flat(p.list[0].runs), /^Grady, J\. S\., M\. Her, G\. Moreno, C\. Perez, and J\. Yelinek\. “/);
});
test('gaps, title case and library files', () => {
  assert.deepEqual(C.missing({ type: 'web', authors: [], title: 'X', inside: 'Y' }), ['author', 'date', 'web address']);
  assert.ok(C.shouty({ title: 'The Death of the Artist and the Birth of Money' })); assert.ok(!C.shouty(goldman)); assert.ok(!C.shouty(grady));
  assert.deepEqual(C.fromRis('TY  - JOUR\r\nAU  - Goldman, Anne\r\nTI  - Questions\r\nJO  - Review\r\nPY  - 2010/03/02\r\nVL  - 64\r\nSP  - 69\r\nEP  - 88\r\nDO  - 10.1/x\r\nER  - \r\n'), [{ type: 'journal', authors: [{ l: 'Goldman', f: 'Anne' }], title: 'Questions', inside: 'Review', y: '2010', m: 3, d: '2', vol: '64', doi: '10.1/x', pages: '69-88' }]);
  for (const st of Object.keys(C.STYLES)) for (const type of Object.keys(C.TYPES)) assert.doesNotMatch(flat(C.entry(st, { type, authors: [], title: 'Lost' })), /undefined|null|\.\.|,,|, \.|\(\)/, `${st} ${type}`);
});
test('two citations side by side share their brackets, or their footnote', () => {
  const two = [{ id: 'a', p: '23' }, { id: 'd', joins: true }];
  assert.deepEqual(C.paper('mla', [mantel, ryb], two).text.map(flat), ['(Mantel 23;', 'Rybaczewska and Sparks)']);
  const c = C.paper('chicago', [mantel, ryb], two); assert.equal(c.notes.length, 1); assert.match(flat(c.notes[0]), /2010\), 23; M\. Ryb/); assert.deepEqual(c.text.map(flat), ['1', '']);
});
test('a place that is not a page stays as typed', () => {
  assert.deepEqual(C.paper('apa', [mantel], ['23-25', 'xii', 'para. 4', '1:15'].map(p => ({ id: 'a', p }))).text.map(flat), ['(Mantel, 2010, pp. 23–25)', '(Mantel, 2010, p. xii)', '(Mantel, 2010, para. 4)', '(Mantel, 2010, 1:15)']);
});
test('library files: several records, editors, a book, dashes in dates and odd lines', () => {
  const r = C.fromRis('\uFEFFTY  - CHAP\nA1  - World Health Organization\nT1  - Water\nBT  - Big book\nED  - Lee, Sam\nED  - Ng, Ann\nPB  - Press\nPY  - 2001///\nER  -\nnoise\nTY  - BOOK\nA2  - Lee, Sam\nT1  - Dams\nDA  - 1999-05-01\nTY  - WEIRD\nTI  - Last\n');
  assert.deepEqual(r.map(x => [x.type, x.title, x.y]), [['chapter', 'Water', '2001'], ['book', 'Dams', '1999'], ['web', 'Last', undefined]]);
  assert.deepEqual([r[0].authors, r[0].inside, r[0].editors, r[1].authors], [[{ f: '', l: 'World Health Organization' }], 'Big book', 'Sam Lee and Ann Ng', [{ f: 'Sam', l: 'Lee' }]]); assert.deepEqual(C.fromRis('hello'), []);
});
test('a source edited by hand is made safe', () => {
  assert.deepEqual(C.source({ type: 'x', title: 5, y: 2001, m: 40, authors: [null, { l: 'A' }], notes: 'no', junk: 1 }, 'q'), { id: 'q', type: 'web', authors: [{ f: '', l: 'A' }], title: '5', y: '2001', notes: [] });
});
const src = (id, type, names, title, y, more) => ({ id, type, authors: names.map(n => { const [l, f = ''] = n.split(', '); return { l, f }; }), title, y, ...more }), cite = (style, list) => { const p = C.paper(style, list, list.map(s => ({ id: s.id }))); return { text: p.text.map(flat), list: p.list.map(e => flat(e.runs)), notes: p.notes.map(flat) }; };
test('two people with one surname, and long lists that begin alike', () => {
  const two = [src('a', 'book', ['Smith, Ann'], 'One', '2020'), src('b', 'book', ['Smith, Bob'], 'Two', '2020')]; assert.deepEqual(cite('mla', two).text, ['(A. Smith)', '(B. Smith)']); assert.deepEqual(cite('apa', two).text, ['(A. Smith, 2020)', '(B. Smith, 2020)']);
  const long = [src('a', 'book', ['Lee, A', 'Kim, B', 'Ng, C', 'Orr, D'], 'One', '2020'), src('b', 'book', ['Lee, A', 'Ray, B', 'Fox, C'], 'Two', '2020')]; assert.deepEqual(cite('apa', long).text, ['(Lee, Kim, et al., 2020)', '(Lee, Ray, & Fox, 2020)']); assert.deepEqual(cite('mla', long).text, ['(Lee et al., _One_)', '(Lee et al., _Two_)']);
});
test('the order of the list, and one author twice', () => {
  const l = [src('a', 'web', ['Smith, Ann'], 'Zed', '2020', { m: 3, d: '1' }), src('b', 'web', ['Smith, Ann'], 'Alpha', '2020', { m: 4, d: '1' }), src('c', 'web', ['Smith, Ann'], 'No date'), src('d', 'web', ['Smith, Ann'], 'Old', '2019')];
  assert.deepEqual(cite('apa', l).list.map(x => /\((.*?)\)/.exec(x)[1]), ['n.d.', '2019', '2020a, March 1', '2020b, April 1']); assert.deepEqual(cite('mla', l.slice(0, 2)).list, ['Smith, Ann. “Alpha.” 1 Apr. 2020.', '---. “Zed.” 1 Mar. 2020.']);
});
test('odd titles, editors and gaps', () => {
  const g = src('a', 'journal', ['Lam, Mei'], 'The “green light” in Gatsby', '2020', { inside: 'J', no: '3', pages: '1-2', doi: 'doi:10.1/x' }); assert.match(cite('mla', [g]).list[0], /“The ‘Green Light’ in Gatsby\.”/); assert.match(cite('apa', [g]).list[0], /_J_, \(3\), 1–2\. https:\/\/doi\.org\/10\.1\/x/);
  assert.match(cite('mla', [{ ...g, title: 'On “light”' }]).list[0], /“On ‘Light\.’”/); const again = C.paper('chicago', [g], [{ id: 'a' }, { id: 'a' }]).notes.map(flat); assert.equal(again[1], 'Lam, “‘Green Light’ in Gatsby.”'.replace('‘Green Light’ in Gatsby', C.titleCase('‘green light’ in Gatsby')));
  assert.deepEqual(C.paper('chicago', [src('w', 'web', [], 'Bare page')], [{ id: 'w' }, { id: 'w' }]).notes.map(flat), ['“Bare Page.”', '“Bare Page.”']);
  const ch = src('c', 'chapter', ['Lam, Mei'], 'X', '2001', { inside: 'Big', editors: 'Jane Doe & John Roe', pages: '5' }); assert.match(cite('apa', [ch]).list[0], /In J\. Doe & J\. Roe \(Eds\.\), _Big_ \(p\. 5\)/);
});
