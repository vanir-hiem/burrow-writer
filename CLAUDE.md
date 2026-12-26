# Burrow Writer

Writing app for novels, screenplays, stage plays and school papers (Electron 45, plain JS, no build step for `src/`). Part of the Burrow Suite.
Public repo: never add personal details (names, addresses, emails, folder paths, hostnames).

- Run: `npm install`, `npm start`. `BURROW_USER_DATA=<folder>` and `BURROW_DOCUMENTS=<folder>` use throwaway folders. Never test on real books.
- Check: `npm test`, then `node tools/e2e/run.js [screenshot folder]`, which drives the real app (Windows, about a minute). `SKIN=glass` runs it in that look; `INSIDE=1` as inside another app.
- Installer: `tools/release/build-installer.sh`. The Release workflow builds it from a `v*` tag as a pre-release; install and try it, then make it the latest release.

## Layout
- `src/main.js`: the app's window. `src/shell.js`: menus, file pickers, spelling and saving before closing, shared with Burrow Owner's Writer tab. `src/preload.js`: the only bridge to the screens. `src/pdf.js`: PDF printing.
- `src/host/`: Node side, no Electron. `books.js` files on disk, `notes.js` the notes folder (called only by `books.js`), `docx.js` Word, `epub.js` ebooks, `zip.js` the container both use, `fdx.js` Final Draft (no published format: tested only against our own files), `spell.js`, `index.js` everything the screens may ask for.
- `src/engine/`: the screens. No Electron and no Node: they only use `window.host`, so Burrow Owner can host them (it pins a version tag; keep `createShell` compatible or tell Owner). Updating from inside is on only when `createShell` gets `quit`; Owner doesn't pass it.
  `markdown.js`, `manuscript.js`, `replace.js`, `script.js`, `cite.js` and `essay.js` run on both sides. `ui.js` and `ui.css` know nothing about books.
- Scripts: `script.js` reads and writes Fountain, counts pages and lays them out; the screen, the preview and the PDF all use its rows, so they agree. `scriptview.js` has a script's own screens; `app.js` saves for it. On disk a script is a book with one scene, `script-<id>.fountain`, so saving, conflicts, snapshots and backups are the same code as for novels.
- School papers: `cite.js` turns sources into citations, notes and list entries (its tests hold MLA's and APA's own published examples; Chicago is only checked against its written rules). `essay.js` reads and writes the text and makes the finished paper (`layout`), which the screen, Word, PDF and Markdown all use. `pages.js` and `pages.css` fill printed pages on a real page: the preview, the count and the PDF share them, and Word's pages come out the same. `paperview.js` has the screens. The text only ever holds which source and which page, `[@id, p. 23]`, in MLA and APA order; Chicago moves the full stop and quotation mark as it is drawn.
- `src/engine/vendor/burrow-ui/`: the suite's shared look, copied unchanged from its version tag (see its README). Use its parts (`bu-btn`, `bu-btn2`, `bu-btn3`, `bu-tabs`, `bu-rows`, `bu-field`…) and values (`--bu-…`), never a fixed colour, except for things that are paper: the book cover and the export preview. Real objects (covers, index cards, sheets) carry `data-bu-object`. `npm test` fails on old shapes such as pills and boxes in boxes.
  Plain elements are styled in `@layer base`, below the parts. Anything someone writes on carries `data-bu-still`.
- An app that hosts the screens sets their look with `tell('look', { skin, theme, magnetic, colour, calm })` once the page has loaded, and again when it changes. Older hosts may still send `wave` and `ripple`: they are ignored.
- `vendor/prosemirror.js` is generated: see `tools/prosemirror/README.md`.

## Electron
- Burrow Owner still runs these screens on Electron 33, so `src/` has to work on both. To run the checks on another version: `ELECTRON_OVERRIDE_DIST_PATH=<its dist folder> node tools/e2e/run.js`.
- Before moving to Electron 46: burrow-core's `electronCipher` uses `safeStorage` calls that are removed there.
- After any Electron move, run every end-to-end check: 45 broke the right-click menu and spelling while all the unit tests passed.

## Rules
- Users never meet AI: no AI features, no MCP, no "smart" anything. Nothing they write leaves the computer. The daily version check, and the download when they press Update, are the only web calls.
- Never ships with, or depends on, Burrow Buddy.
- Never lose writing: write through `put()` in `books.js`, never overwrite a file that changed outside, move to `trash/` instead of deleting, make a backup before restoring one.
- The screens never send file paths; `books.js` checks every id.
- Notes are not listed in `book.json`: the folder is the list, so older versions can open the book without losing them. Notes never count towards goals and are never exported.
- Nothing is offered or filled in while someone writes, not even names they have used.
- `book.json` has a `format` number: 1 for novels, 2 for scripts, 3 for school papers, so older versions (and an older Burrow Owner on the same folder) keep opening what they know. Raise it, and convert old books, when its shape changes.
- Gentle by design: no streaks, reminders or guilt. Plain words in every message, and say what to do next.
- The Check page counts and matches. It never judges writing, and the record of how a paper was written never leaves its folder unless the writer exports it.
- Any change to saving, backups, import or export needs a test.
- Every session about this app is logged in the owner's Obsidian vault (automatic); decisions go on its project page there.
