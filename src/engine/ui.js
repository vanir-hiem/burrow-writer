'use strict';
// Shared pieces with no knowledge of books: escaping, dialogs, messages, theme. Kept apart so they can move into Burrow UI.
(function () {
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

  // ask({ title, body, actions: [[value, label], ...], ready }) -> { action, ...fields by name }, or { action: null } if dismissed.
  // The first action is the main one; Enter in a text box presses it. One dialog at a time; the rest wait their turn.
  let queue = Promise.resolve();
  function ask(o) {
    const next = queue.then(() => new Promise((done) => {
      const d = document.createElement('dialog');
      d.setAttribute('aria-labelledby', 'dlg-title'); d.classList.toggle('wide', !!o.wide);
      d.innerHTML = `<form method="dialog"><h2 id="dlg-title">${esc(o.title)}</h2>${o.body || ''}<div class="row">${o.actions.map(([v, t], k) => `<button class="${k ? 'line' : 'btn'}" value="${esc(v)}">${esc(t)}</button>`).join('')}</div></form>`;
      document.body.append(d);
      let action = null;
      d.querySelector('form').addEventListener('submit', (e) => { action = e.submitter?.value ?? o.actions[0][0]; });
      d.addEventListener('click', (e) => { const b = e.target.closest('[data-v]'); if (b) { action = b.dataset.v; d.close(); } }); // buttons inside the body
      d.addEventListener('close', () => {
        const fields = {};
        for (const el of d.querySelectorAll('[name]')) fields[el.name] = el.type === 'checkbox' ? el.checked : el.value;
        d.remove(); done({ ...fields, action: action === '' ? null : action });
      });
      d.showModal();
      const first = d.querySelector('[autofocus],input,select,textarea') || d.querySelector('.btn');
      first.focus(); if (first.select) first.select();
      o.ready?.(d);
    }));
    queue = next.catch(() => {});
    return next;
  }

  let timer;
  function toast(text, label, act) {
    document.querySelector('#toast')?.remove(); clearTimeout(timer);
    const t = document.createElement('div'); t.id = 'toast'; t.setAttribute('role', 'status'); t.append(text);
    if (label) { const b = document.createElement('button'); b.textContent = label; b.onclick = () => { t.remove(); act(); }; t.append(b); }
    document.body.append(t);
    timer = setTimeout(() => t.remove(), label ? 9000 : 4000);
  }

  const theme = (t) => { document.documentElement.dataset.theme = t === 'light' || t === 'dark' ? t : ''; };
  window.UI = { esc, ask, toast, theme };
}());
