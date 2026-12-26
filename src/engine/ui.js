'use strict';
// Shared pieces with no knowledge of books: escaping, dialogs, messages, the look.
(function () {
  const BurrowUI = window.BurrowUI;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

  // ask({ title, body, actions: [[value, label], ...], ready }) -> { action, ...fields by name }, or { action: null } if dismissed.
  // The first action is the main one and an empty value is words only; Enter in a text box presses it. One dialog at a time; the rest wait their turn.
  let queue = Promise.resolve();
  function ask(o) {
    const next = queue.then(() => new Promise((done) => {
      const d = document.createElement('dialog');
      d.setAttribute('aria-labelledby', 'dlg-title'); d.className = `bu-pop${o.wide ? ' wide' : ''}`;
      d.innerHTML = `<form method="dialog"><h2 id="dlg-title" class="bu-title">${esc(o.title)}</h2>${o.body || ''}<div class="bu-acts">${o.actions.map(([v, t], k) => `<button class="${!k ? 'bu-btn' : v ? 'bu-btn2' : 'bu-btn3'}" value="${esc(v)}">${esc(t)}</button>`).join('')}</div></form>`;
      document.body.append(d);
      let action = null;
      d.querySelector('form').addEventListener('submit', (e) => { action = e.submitter?.value ?? o.actions[0][0]; });
      d.addEventListener('click', (e) => { const b = e.target.closest('[data-v],.bu-head'); if (b?.matches('.bu-head')) BurrowUI.fold(b); else if (b) { action = b.dataset.v; d.close(); } }); // buttons inside the body
      d.addEventListener('close', () => {
        const fields = {};
        for (const el of d.querySelectorAll('[name]:not([type=radio]:not(:checked))')) fields[el.name] = el.type === 'checkbox' ? el.checked : el.value;
        d.remove(); done({ ...fields, action: action === '' ? null : action });
      });
      d.showModal();
      const first = d.querySelector('input:not([type=radio]:not(:checked)),select,textarea') || d.querySelector('.bu-btn');
      first.focus(); if (first.select) first.select();
      o.ready?.(d);
    }));
    queue = next.catch(() => {});
    return next;
  }

  let timer;
  function toast(text, label, act) {
    document.querySelector('#toast')?.gone(); clearTimeout(timer);
    const t = document.createElement('div'); let from; // where the focus was before it went to the button: it goes back there
    t.gone = () => { const had = t.contains(document.activeElement); t.remove(); if (had) from?.focus({ preventScroll: true }); }; t.id = 'toast'; t.className = 'bu-msg'; t.setAttribute('role', 'status'); t.append(text);
    if (label) { const b = document.createElement('button'); b.className = 'bu-btn2'; b.textContent = label; b.onfocus = (e) => { from = e.relatedTarget; }; b.onclick = () => { t.gone(); act(); }; t.append(b); }
    document.body.append(t); t.offsetWidth; t.dataset.open = ''; // so it rises instead of just being there
    timer = setTimeout(() => t.gone(), label ? 9000 : 4000);
  }

  // The look: its name, the thread's colour, movement, and light or dark for the two looks that have both. Kept for the next start, so the right colours show at once.
  function look(o) {
    const html = document.documentElement;
    if (o.skin) localStorage.setItem('skin', BurrowUI.setSkin(o.skin));
    localStorage.setItem('glass', BurrowUI.setGlass(o.glassBack, o.glassClear)); localStorage.setItem('clear', o.glassClear ? '1' : '');
    html.dataset.theme = o.theme === 'light' || o.theme === 'dark' ? o.theme : '';
    BurrowUI.start({ ...o, pull: '.bu-btn:not([aria-disabled=true]),.bu-btn2,.bu-btn3,.bu-tab:not(#tree *)' }); // it leaves alone what it doesn't know
  }
  BurrowUI.setSkin(localStorage.getItem('skin') || 'burrow'); BurrowUI.setGlass(localStorage.getItem('glass'), localStorage.getItem('clear'));
  // While someone writes, everything holds still, even with the pointer resting on a button. Moving the pointer brings it back.
  document.addEventListener('keydown', (e) => {
    const html = document.documentElement; if ('buStill' in html.dataset || !e.target.closest?.('[data-bu-still]')) return;
    html.dataset.buStill = ''; html.dispatchEvent(new PointerEvent('pointerleave'));
  });
  document.addEventListener('pointermove', (e) => { if (e.movementX || e.movementY) delete document.documentElement.dataset.buStill; });
  window.UI = { esc, ask, toast, look };
}());
