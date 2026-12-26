# Burrow Writer

A free, open-source app for writing novels, screenplays, stage plays and school papers. It can look like a composition notebook, works offline, and keeps your book
as ordinary files you can open with anything.

**Built with AI coding tools. Contains no AI, and never sends your writing anywhere.**

- **Chapters and scenes** you can drag into order, each with a note on what happens
- **Corkboard and outline** to see the whole book as index cards or as a table, and **focus mode** for only the page
- **People, places and research**: plain notes, pictures and PDFs, with a **split view** to keep one beside the page
- **Find and replace** across the whole book, showing every match before anything changes
- **Saves as you type**, keeps older copies of the whole book, and takes snapshots of a scene before a big rewrite
- **Word goals**: words a day, words in the book, and a date to finish by. No streaks and no nagging
- **Eleven looks**, light and dark. The page itself always stays still
- **Spelling** checked on your computer, with your own dictionary for names
- **Screenplays and stage plays** on one long page: Enter and Tab pick the next kind of line, and page breaks show where they will print
- **Beat board** with cards by act, and a **title page**
- **School papers** in MLA 9, APA 7 or Chicago 18: the first page, citations, footnotes and list of sources format themselves, and switch style in one press
- **Sources** with the quotations and notes you took from them, typed in or from a library site's RIS file, and a **Check** page for missing citations. It never comments on your writing
- **A record of how a paper was written**, kept only on your computer, in case someone asks
- **Brings in** Word and Markdown files, turning headings into chapters and breaks into scenes, and Fountain and Final Draft scripts
- **Exports** to Word and PDF (standard manuscript, or like a printed book), ebook (EPUB) and Markdown. Scripts go to PDF, Fountain, and Final Draft or Word; papers to Word, PDF and Markdown

## Install

Windows 10 or 11: download `Burrow-Writer-Setup-<version>.exe` from
[Releases](https://github.com/vanir-hiem/burrow-writer/releases/latest) and run it. No admin rights needed.
The installer isn't signed yet, so Windows may show a "Windows protected your PC" screen; choose **More info**, then
**Run anyway**. Each release lists a SHA-256 checksum if you want to check your download first.

A Mac version comes once the Windows one is finished.

## Where your writing lives

`Documents\Burrow Writer\<your book>\`

| | |
|---|---|
| `scenes/` | Your writing, one Markdown file per scene. A script is one [Fountain](https://fountain.io) file, plain text that other script apps open. A school paper is one Markdown file, with citations the way [Pandoc](https://pandoc.org) writes them |
| `book.json` | The title, goals, and the order of chapters and scenes. For a school paper, its sources and the record of how it was written |
| `notes/` | People, places and research: one Markdown file per note, with pictures and PDFs beside them |
| `snapshots/` | Snapshots you took |
| `backups/` | Copies of the whole book: the last ten, and one a day for two weeks |
| `trash/` | Deleted scenes and notes |

To share a book or move it to another computer, copy its folder. Uninstalling the app leaves your books alone.
Backups hold your scenes and notes, but not the pictures and PDFs, which the app never changes.
Backups sit beside the book, so they won't survive a lost laptop: copy the folder somewhere else now and then.

## What goes over the internet

One thing: once a day the app asks GitHub whether a newer version exists. Turn it off in Settings. If there is one, it
downloads only when you press Update, and installs only if it matches the checksum published with it. There is no
account, no analytics, and no sync.

## Build it yourself

Needs [Node.js](https://nodejs.org) 22.12 or newer.

```
npm install
npm start
npm test
```

See [CONTRIBUTING.md](CONTRIBUTING.md). Part of the Burrow Suite, open-source apps for people who make things.

## Licence

[MIT](LICENSE). Uses [ProseMirror](https://prosemirror.net) (MIT), [nspell](https://github.com/wooorm/nspell) (MIT) with
the [SCOWL](http://wordlist.aspell.net) English word list (MIT and BSD), [Electron](https://www.electronjs.org) (MIT),
[burrow-ui](https://github.com/vanir-hiem/burrow-ui) (MIT)
and the fonts Literata and Atkinson Hyperlegible (SIL Open Font License, texts in `src/engine/fonts`).
