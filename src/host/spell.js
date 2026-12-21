'use strict';
// Spell checking that never leaves the computer: a Hunspell word list read by nspell.
const fs = require('fs');
const path = require('path');
const nspell = require('nspell');

function createSpell(ownWords) {
  let sp = null;
  const load = () => { if (!sp) { const dir = path.dirname(require.resolve('dictionary-en')); sp = nspell(fs.readFileSync(path.join(dir, 'index.aff')), fs.readFileSync(path.join(dir, 'index.dic'))); } return sp; };
  const straight = (w) => w.replace(/[‘’]/g, "'");
  const stem = (w) => straight(w).replace(/'s$|'$/i, '').toLowerCase();
  function wrong(list) {
    const own = new Set(ownWords().map(stem));
    return list.filter(w => /\p{L}/u.test(w) && !/\d/.test(w) && !own.has(stem(w)) && !load().correct(straight(w)) && !load().correct(straight(w).replace(/'s$/i, '')));
  }
  // The word list doesn't think of a forgotten apostrophe (dont, isnt, Im), the likeliest slip of all, so try that first.
  const suggest = (w) => {
    const s = straight(w), missed = [2, 1, 3].filter(n => s.length > n).map(n => `${s.slice(0, -n)}'${s.slice(-n)}`).concat(/t$/.test(s) ? `${s.slice(0, -1)}'t` : []).filter(x => load().correct(x));
    return [...new Set([...missed, ...load().suggest(s)])].slice(0, 5).map(x => x.replace(/'/g, '’'));
  };
  return { wrong, suggest };
}

module.exports = { createSpell };
