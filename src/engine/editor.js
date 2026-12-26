'use strict';
// The page you write on: ProseMirror showing one scene at a time. Each scene keeps its own undo history while the book is open.
(function () {
  const MD = window.BWMarkdown, P = window.PM;

  const schema = new P.Schema({
    nodes: {
      doc: { content: 'block+' },
      paragraph: { group: 'block', content: 'inline*', parseDOM: [{ tag: 'p' }], toDOM: () => ['p', 0] },
      heading: { group: 'block', content: 'inline*', marks: '', defining: true, parseDOM: [1, 2, 3, 4, 5, 6].map(n => ({ tag: `h${n}` })), toDOM: () => ['h2', 0] },
      scene_break: { group: 'block', atom: true, selectable: true, parseDOM: [{ tag: 'hr' }], toDOM: () => ['div', { class: 'brk', role: 'separator', 'aria-label': 'Scene break' }, '* * *'] },
      text: { group: 'inline' },
      hard_break: { group: 'inline', inline: true, selectable: false, parseDOM: [{ tag: 'br' }], toDOM: () => ['br'], leafText: () => '\n' },
    },
    marks: {
      em: { parseDOM: [{ tag: 'i' }, { tag: 'em' }, { style: 'font-style=italic' }, { style: 'font-style=normal', clearMark: m => m.type.name === 'em' }], toDOM: () => ['em', 0] },
      strong: { parseDOM: [{ tag: 'b', getAttrs: n => n.style.fontWeight !== 'normal' && null }, { tag: 'strong' }, { style: 'font-weight', getAttrs: v => /^(bold(er)?|[6-9]\d{2})$/.test(v) && null }], toDOM: () => ['strong', 0] },
    },
  });
  const N = schema.nodes, M = schema.marks;

  // ---- our blocks <-> ProseMirror ----
  function toDoc(blocks) {
    const inline = (runs, plain) => runs.flatMap(r => {
      const marks = plain ? [] : [...(r.i ? [M.em.create()] : []), ...(r.b ? [M.strong.create()] : [])];
      return r.t.split(/(\n)/).filter(Boolean).map(t => (t === '\n' ? N.hard_break.create(null, null, marks) : schema.text(t, marks)));
    });
    const nodes = blocks.map(b => (b.type === 'break' ? N.scene_break.create() : b.type === 'h' ? N.heading.create(null, inline(b.runs, true)) : N.paragraph.create(null, inline(b.runs))));
    // Somewhere to type before a leading break and after a closing one.
    if (!nodes.length || nodes.at(-1).type === N.scene_break) nodes.push(N.paragraph.create());
    return N.doc.create(null, nodes);
  }
  function toBlocks(doc) {
    const out = [];
    doc.forEach(n => {
      if (n.type === N.scene_break) { out.push({ type: 'break' }); return; }
      const runs = [];
      n.forEach(c => runs.push({ t: c.isText ? c.text : '\n', b: c.marks.some(m => m.type === M.strong), i: c.marks.some(m => m.type === M.em) }));
      out.push(n.type === N.heading ? { type: 'h', level: 2, runs: MD.normalize(runs) } : { type: 'p', runs: MD.normalize(runs) });
    });
    return out;
  }

  // ---- commands ----
  function sceneBreak(state, dispatch) {
    if (!dispatch) return true;
    const tr = state.tr.deleteSelection(), { $from } = tr.selection;
    let at;
    if (!$from.parent.isTextblock) { at = tr.selection.to; } else if (!$from.parent.content.size) { at = $from.before(); tr.delete(at, $from.after()); } else { tr.split($from.pos); at = $from.pos + 1; }
    tr.insert(at, N.scene_break.create());
    const after = at + 1;
    if (!tr.doc.resolve(after).nodeAfter?.isTextblock) tr.insert(after, N.paragraph.create());
    dispatch(tr.setSelection(P.TextSelection.create(tr.doc, after + 1)).scrollIntoView());
    return true;
  }
  const heading = (state, dispatch) => P.setBlockType(state.selection.$from.parent.type === N.heading ? N.paragraph : N.heading)(state, dispatch);
  const lineBreak = (state, dispatch) => { if (state.selection.$from.parent.type !== N.paragraph) return false; dispatch?.(state.tr.replaceSelectionWith(N.hard_break.create()).scrollIntoView()); return true; };
  const COMMANDS = { bold: P.toggleMark(M.strong), italic: P.toggleMark(M.em), undo: P.undo, redo: P.redo, sceneBreak, heading };

  // Three stars (or #) alone on a line, then Enter, is a scene break.
  function starsThenEnter(state, dispatch) {
    const { $from, empty } = state.selection;
    if (!empty || $from.parent.type !== N.paragraph || !/^(\*\s?\*\s?\*|#)$/.test($from.parent.textContent.trim())) return false;
    const at = $from.before(), tr = state.tr.replaceWith(at, $from.after(), [N.scene_break.create(), N.paragraph.create()]);
    dispatch?.(tr.setSelection(P.TextSelection.create(tr.doc, at + 2)).scrollIntoView());
    return true;
  }

  // ---- finding: light up every match of the search box ----
  const finder = new P.Plugin({
    state: {
      init: () => ({ q: '', set: P.DecorationSet.empty }),
      apply(tr, old) {
        const q = tr.getMeta('find') ?? old.q;
        if (q === old.q && !tr.docChanged) return old;
        return { q, set: q ? P.DecorationSet.create(tr.doc, matches(tr.doc, q).map(([a, b]) => P.Decoration.inline(a, b, { class: 'hit' }))) : P.DecorationSet.empty };
      },
    },
    props: { decorations(s) { return this.getState(s).set; } },
  });
  function matches(doc, q) {
    const out = [], want = q.toLowerCase();
    doc.descendants((n, pos) => {
      if (!n.isTextblock) return true;
      const t = n.textBetween(0, n.content.size, undefined, '\n').toLowerCase();
      for (let k = t.indexOf(want); k >= 0; k = t.indexOf(want, k + want.length)) out.push([pos + 1 + k, pos + 1 + k + want.length]);
      return false;
    });
    return out;
  }

  // states: scene id -> its last editor state, owned by the caller so undo survives leaving this screen.
  function createEditor(el, { states, onChange, onSelect }) {
    let current = null, view = null;
    const plugins = [
      P.inputRules({ rules: [...P.smartQuotes, P.ellipsis, P.emDash] }), P.history({ newGroupDelay: 800 }),
      P.keymap({ 'Mod-b': COMMANDS.bold, 'Mod-i': COMMANDS.italic, 'Mod-z': P.undo, 'Mod-y': P.redo, 'Shift-Mod-z': P.redo, 'Mod-Enter': sceneBreak, 'Shift-Enter': lineBreak, Enter: starsThenEnter }),
      P.keymap(P.baseKeymap), finder,
    ];
    const fresh = (md) => P.EditorState.create({ doc: toDoc(MD.parse(md)), plugins });
    const empty = () => { const d = view.state.doc; el.classList.toggle('empty', d.childCount === 1 && d.firstChild.isTextblock && !d.firstChild.content.size); };

    view = new P.EditorView(el, {
      state: fresh(''),
      attributes: { role: 'textbox', 'aria-multiline': 'true', 'aria-label': 'Scene text', spellcheck: 'true' },
      clipboardTextParser: (t) => { const c = toDoc(MD.parse(t.replace(/\r\n?/g, '\n').replace(/\n+/g, '\n\n').trim())).content; return new P.Slice(c, c.firstChild.isTextblock ? 1 : 0, 1); },
      clipboardTextSerializer: (s) => s.content.textBetween(0, s.content.size, '\n\n', n => (n.type === N.scene_break ? '* * *' : '\n')),
      dispatchTransaction(tr) {
        view.updateState(view.state.apply(tr)); empty();
        if (tr.docChanged) onChange(current);
        onSelect?.();
      },
    });
    return {
      show(sid, md) {
        if (current) states.set(current, view.state);
        current = sid; view.updateState(states.get(sid) || fresh(md)); states.delete(sid);
        empty(); onSelect?.();
      },
      replace(sid, md) { current = sid; states.delete(sid); view.updateState(fresh(md)); empty(); },
      park() { if (current) states.set(current, view.state); },
      current: () => current,
      markdown: () => MD.serialize(toBlocks(view.state.doc)),
      focus() { view.focus(); },
      toEnd() { const { doc } = view.state; view.dispatch(view.state.tr.setSelection(P.TextSelection.atEnd(doc)).scrollIntoView()); view.focus(); },
      run(name) { COMMANDS[name](view.state, view.dispatch, view); view.focus(); },
      active(name) { const t = { bold: M.strong, italic: M.em }[name], { from, to, empty: none, $from } = view.state.selection; return !!(none ? t.isInSet(view.state.storedMarks || $from.marks()) : view.state.doc.rangeHasMark(from, to, t)); },
      find(q, jump) {
        view.dispatch(view.state.tr.setMeta('find', q).setMeta('addToHistory', false));
        const m = q && jump && matches(view.state.doc, q)[0];
        if (m) view.dispatch(view.state.tr.setSelection(P.TextSelection.create(view.state.doc, m[0], m[1])).scrollIntoView());
      },
      respell() { const d = view.dom; d.spellcheck = false; setTimeout(() => { d.spellcheck = true; }, 60); },
      spelling(on) { view.dom.spellcheck = on; },
      view,
    };
  }
  window.BWEditor = { createEditor, toDoc, toBlocks, marks: schema.spec.marks.toObject() };
}());
