'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const SC = require('../src/engine/script');

const L = (k, t = '', more) => ({ k, runs: t ? [{ t }] : [], ...more });
const plain = (lines) => lines.map(l => [l.k, SC.text(l)]);
const page = (rows) => rows.map(r => SC.text({ runs: r }));

test('a screenplay is read from Fountain and written back the same', () => {
  const src = `# Act one

> FADE IN:

EXT. HARROW LAKE - DAY

= June measures the lake.

[[Stage: Revised]]

A *white* post. **Tall.**

JUNE
(quietly)
Eleven feet.

!SILENCE.

CUT TO:

.Someone at the door
`;
  const { lines, left } = SC.read(src);
  assert.deepEqual(plain(lines), [['act', 'Act one'], ['transition', 'FADE IN:'], ['scene', 'EXT. HARROW LAKE - DAY'], ['action', 'A white post. Tall.'], ['character', 'JUNE'], ['paren', 'quietly'], ['dialogue', 'Eleven feet.'], ['action', 'SILENCE.'], ['transition', 'CUT TO:'], ['scene', 'Someone at the door']]);
  assert.equal(lines[2].syn, 'June measures the lake.'); assert.equal(lines[2].st, 2); assert.deepEqual(left, []);
  assert.equal(SC.write(lines), src);
});
test('lines that look like something else come back as what they were', () => {
  const all = [L('action', 'Title: a sign on the door.'), L('scene'), L('action', 'INT. is painted on it'), L('action', '#1 fan'), L('action', '> arrow'), L('action', '...and then'), L('character', 'JUNE'), L('action', '@home'), L('character', 'FADE MAN'), L('dialogue', '~ hm *stars* and_lines'), L('dialogue', 'INT. HOUSE'), L('character', '42'), L('dialogue', 'Hi'), L('scene', '.Dots #2#'), L('act'), L('transition', 'BACK <'), L('action', 'HELLO'), L('action', '= sum')];
  assert.deepEqual(plain(SC.read(SC.write(all)).lines), plain(all));
});
test('any mix of lines keeps every word, and settles after one save', () => {
  let seed = 7; const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 65536) % n; };
  const bits = ['June', 'HELLO', '(', ')', '*', '_', '/', '[', ']', '#', '=', '!', '@', '>', '<', '.', '~', '^', '\\', 'INT.', 'CUT TO:', 'FADE', 'é', '&nbsp;', '-', '1'], kinds = Object.keys(SC.LAY.screen);
  for (let n = 0; n < 4000; n++) {
    const lines = Array.from({ length: 1 + rnd(6) }, () => ({ k: kinds[rnd(7)], runs: Array.from({ length: rnd(4) }, () => ({ t: Array.from({ length: 1 + rnd(4) }, () => bits[rnd(bits.length)]).join(rnd(2) ? ' ' : ''), ...(rnd(4) ? {} : { b: true }), ...(rnd(4) ? {} : { i: true }) })) }));
    const words = (ls) => SC.up(ls.map(SC.text).join(' ')).replace(/[^\p{L}\p{N}]/gu, '').replace(/UNTITLED(ACT|SCENE)/g, ''), once = SC.write(lines), back = SC.read(once).lines;
    assert.equal(words(back), words(lines), JSON.stringify([lines, once])); if (once) for (const k of ['scene', 'act']) assert.equal(back.filter(l => l.k === k).length, lines.filter(l => l.k === k).length, `${k}\n${once}`); assert.equal(words(SC.read(SC.write(back)).lines), words(lines), once);
  }
});
test('half a note, a bold heading and a heading turned into something else lose nothing', () => {
  const b = (k, t) => ({ k, runs: [{ t, b: true }] });
  const all = [L('scene', 'INT. A', { syn: 'She [[ asks /* *why* ]' }), L('action', 'Bob waits. [[fix this'), b('scene', 'INT. B - DAY'), L('character', 'BOB'), L('dialogue', '[[ask Ann'), L('dialogue', 'about this]]'), b('transition', 'CUT TO:'), { k: 'scene', runs: [{ t: 'INT.', i: true }, { t: ' C' }], syn: 'x' }, L('action', 'Then. [[later]] and ]] [[[x]]')];
  const back = SC.read(SC.write(all)).lines; assert.deepEqual(plain(back), plain(all)); assert.deepEqual(back.map(l => l.syn), all.map(l => l.syn)); assert.ok(back[2].runs[0].b);
  assert.deepEqual(plain(SC.read(SC.write([L('action', 'Was a heading', { syn: 'She leaves' })])).lines), [['action', '[[She leaves]]'], ['action', 'Was a heading']]);
  assert.equal(SC.read('One. [[open\n\nINT. B - DAY\n\nTwo. shut]]').lines.length, 3);
});
test('odd files are read quickly, and an emoji is never cut in two', () => {
  const t0 = Date.now(); for (const s of ['INT. x' + ' '.repeat(60000) + 'y', '('.repeat(60000), '[['.repeat(30000)]) SC.read(s); assert.ok(Date.now() - t0 < 2000, `${Date.now() - t0} ms`);
  for (const r of SC.rows(L('action', 'a' + '😀'.repeat(100)), 'screen')) assert.ok(SC.text(r).isWellFormed());
});
test('notes and cut passages stay in the file but never print', () => {
  const { lines } = SC.read('INT. A - DAY\n\nHe waits. [[Too\nlong?]] He goes.\n\n/* Old line.\n\nMore of it. */\n\nEnd.');
  assert.deepEqual(plain(lines).slice(1), [['action', 'He waits. [[Too long?]] He goes.'], ['action', '[[Old line. More of it.]]'], ['action', 'End.']]);
  assert.deepEqual(page(SC.sheets({ kind: 'screen' }, lines, { title: false })[0]).slice(6).map(s => s.trim()), ['INT. A - DAY', '', 'He waits.  He goes.', '', 'End.']);
});
test('files from other apps: title page, numbers, centred lines, two people at once, speeches with a gap', () => {
  const file = 'Title:\n    _**BIG FISH**_\nCredit: written by\nAuthors: A. One\nContact:\n\tStreet 1\n\tTown\n\nINT. BAR - DAY #12A#\n\n> THE END <\n\n===\n\nJUNE (on phone)\nOne.\n  \nTwo.\n\nTEO ^\nThree.\n';
  const t = SC.readTitle(file), { lines, left } = SC.read(t.body);
  assert.deepEqual([t.title, t.author, t.contact], ['BIG FISH', 'A. One', 'Street 1, Town']);
  assert.deepEqual(plain(lines), [['scene', 'INT. BAR - DAY'], ['action', 'THE END'], ['character', 'JUNE (on phone)'], ['dialogue', 'One.'], ['dialogue', 'Two.'], ['character', 'TEO'], ['dialogue', 'Three.']]);
  assert.deepEqual(left, ['scene numbers', 'centring', 'page breaks', 'side-by-side dialogue']);
  assert.equal(SC.readTitle('FADE IN:\n\nHello').title, undefined);
});
test('a play for other apps names its acts where they print, and comes back without doubles', () => {
  const lines = [L('act', 'Act one'), L('scene', 'Scene 1'), L('action', 'Dark.')], book = { kind: 'stage', title: 'The Bell', author: 'Q', source: '', contact: '' };
  const f = SC.toFountain(book, lines); assert.match(f, /^Title: The Bell\nCredit: Written by\nAuthor: Q\n\n# Act one\n\n> ACT ONE </);
  assert.deepEqual(plain(SC.read(SC.readTitle(f).body).lines), plain(lines));
});

test('lines sit where a screenplay and a play have them', () => {
  const lines = [L('scene', 'int. bar - day'), L('character', 'June'), L('paren', 'low'), L('dialogue', 'word '.repeat(12).trim()), L('transition', 'cut to:')];
  const s = page(SC.sheets({ kind: 'screen' }, lines, { title: false, nums: true })[0]);
  assert.equal(s[6], `       1       INT. BAR - DAY${' '.repeat(47)}1`); assert.equal(s[8].indexOf('JUNE'), 37); assert.equal(s[9].indexOf('(low)'), 31);
  assert.equal(s[10], `${' '.repeat(25)}${'word '.repeat(7).trim()}`); assert.equal(s[13].length, 75); assert.match(s[13], / CUT TO:$/);
  const p = page(SC.sheets({ kind: 'stage' }, [L('act', 'Act one'), L('action', 'Dark.'), L('character', 'June'), L('dialogue', 'Hi.')], { title: false })[0]);
  assert.equal(p[6].indexOf('ACT ONE'), 41); assert.equal(p[8].indexOf('(Dark.)'), 30); assert.equal(p[10].indexOf('JUNE'), 41); assert.equal(p[11].indexOf('Hi.'), 15);
});
test('a long speech splits with (MORE), and the name comes again on the next page', () => {
  const lines = [...Array.from({ length: 24 }, () => L('action', 'Rain.')), L('character', 'June'), L('dialogue', 'word '.repeat(70).trim())];
  const { pages, breaks, at } = SC.paginate(lines, 'screen'), t = pages.map(p => p.map(r => SC.text(r)));
  assert.equal(pages.length, 2); assert.equal(t[0].at(-1), '(MORE)'); assert.equal(t[1][0], 'JUNE (CONT’D)'); assert.equal(at[25], 1);
  assert.equal(breaks.length, 1); assert.equal(breaks[0].i, 25); assert.equal(SC.text(lines[25]).slice(breaks[0].o, breaks[0].o + 5), 'word ');
  assert.equal(t.flat().filter(x => x.startsWith('word')).join(' '), 'word '.repeat(70).trim(), 'every word prints once');
});
test('no page is ever too long, ends on a heading or a name, or drops a word', () => {
  let seed = 3; const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 65536) % n; }, kinds = Object.keys(SC.LAY.screen);
  for (let n = 0; n < 80; n++) for (const kind of ['screen', 'stage']) {
    const lines = Array.from({ length: 60 }, (_, i) => { const k = kinds[rnd(7)]; return L(k, Array.from({ length: 1 + rnd(['action', 'dialogue'].includes(k) && !rnd(5) ? 900 : 20) }, (__, n2) => `w${i}x${n2}`).join(' ')); });
    const { pages, at, breaks } = SC.paginate(lines, kind), printed = pages.flat().filter(r => r.i >= 0).map(r => SC.text(r)).join(' ').toLowerCase().replace(/[()]| \(cont’d\)/g, '');
    for (const p of pages) assert.ok(p.reduce((h, r) => h + r.gap + 1, 0) <= 54);
    for (const p of pages.slice(0, -1)) { const r = p.at(-1), next = lines[r.i + 1]?.k; assert.ok(!['character', 'paren'].includes(r.k) || !['paren', 'dialogue'].includes(next) , `${r.k} then ${next}`); assert.ok(!['scene', 'act'].includes(r.k), 'a heading is last'); }
    const want = lines.filter(l => !(kind === 'screen' && l.k === 'act')).map(SC.text).join(' ').replace(/[()]/g, '');
    assert.equal(printed.replace(/ cont’d/g, ''), want); assert.equal(breaks.length, pages.length - 1); assert.ok(at.every((x, i) => !i || x >= at[i - 1]));
  }
});
test('the title page holds everything, however long', () => {
  const book = { kind: 'screen', title: 'Low Water', author: 'M. Quade', source: 'Based on her novel', contact: 'word '.repeat(40) }, [t] = SC.sheets(book, [L('scene')]);
  const s = page(t); assert.ok(s.length <= 66); assert.ok(s.some(x => x.trim() === 'LOW WATER')); assert.equal(s.join(' ').match(/word/g).length, 40);
});
