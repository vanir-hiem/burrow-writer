// The parts of ProseMirror the editor uses, exposed as window.PM.
export { Schema, Slice, Fragment } from 'prosemirror-model';
export { EditorState, Plugin, TextSelection } from 'prosemirror-state';
export { Decoration, DecorationSet, EditorView } from 'prosemirror-view';
export { baseKeymap, chainCommands, exitCode, setBlockType, toggleMark } from 'prosemirror-commands';
export { history, undo, redo } from 'prosemirror-history';
export { InputRule, inputRules, smartQuotes, ellipsis, emDash } from 'prosemirror-inputrules';
export { keymap } from 'prosemirror-keymap';
