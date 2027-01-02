# Modulo Texts

A calm, browser-based word processor for scientific writing, for laptops and iPad.

You write on a page that looks like paper. The PDF is typeset by [Typst](https://typst.app) inside the browser, so it has LaTeX-like quality without a server, and the preview shows exactly the pages you will export. Documents stay on your device.

**[Open Modulo Texts](https://modulo-texts.vercel.app)**, or read on to have it on your laptop.

- [Have it on your laptop](#have-it-on-your-laptop)
- [Run it locally](#run-it-locally)
- [The guide to `.modulo` files](docs/MODULO-FILES.md), and [the complete rules for AI assistants](public/modulo-rules.md)
- [Keyboard shortcuts](#keyboard-shortcuts)
- [How it is organised](#how-it-is-organised)

The app and the documents can be in English, German or French. The automatic checks pass in Chrome, Firefox and Safari's engine, and on a real iPad. Background: [the plan](docs/PLAN.md) and [the research behind it](docs/RESEARCH.md).

## Have it on your laptop

The simplest way needs no programming. Open <https://modulo-texts.vercel.app> once and install it from the browser. It then has its own icon and window, and works without internet.

| Browser | How to install it |
|---|---|
| Chrome, Edge | Press **Install Modulo Texts** on the start screen, or the install icon at the right end of the address bar |
| Safari on a Mac (macOS 14 or later) | **File → Add to Dock** |
| Safari on an iPad | **Share → Add to Home Screen** |
| Firefox | It can't install web apps on every system. Use it in a tab; it works offline there too |

Stay online for about a minute the first time, so that the PDF engine can be stored as well (about 11 MB).

**Where your documents are:** only on your device, in the browser you wrote them in. There is no account and no copy elsewhere.

- An app installed with Chrome or Edge shows the same documents as the browser.
- An app installed with Safari starts empty.
- To move a document or keep a backup, press ⌘S (Ctrl+S on Windows). That saves it as a `.modulo` file, which **Open a file** opens anywhere. Clearing the browser's website data deletes the documents.

## Run it locally

This runs your own copy of the app, without the website.

1. Install [Node.js](https://nodejs.org), version 22 or later.
2. Get the code. Without Git: on this GitHub page, choose **Code → Download ZIP** and unpack it. With Git:

   ```bash
   git clone https://github.com/leiffurthersocial-rgb/modulo-texts.git
   ```

3. Open a terminal in that folder and install what the app needs. This is only necessary once, and after an update:

   ```bash
   npm install
   ```

4. Start it:

   ```bash
   npm start
   ```

5. Open <http://localhost:4173>. To stop, press Ctrl+C in the terminal.

After the first visit, the app is stored in your browser. You can install it from there as described above, and it then opens even when the terminal is closed. Documents written at `localhost` are separate from those on the website.

To get a newer version, run `git pull` (or download the ZIP again), then `npm install` and `npm start`. Your documents stay in the browser.

### To change the code

```bash
npm run dev
```

This shows every change at once, at <http://localhost:5173>. It doesn't work offline, and its documents are separate too. The page that checks a device is at `/check.html`.

## Test it

| Command | What it does |
|---|---|
| `npm test` | Unit tests |
| `npm run typecheck` | TypeScript, strict |
| `npm run build` then `npm run e2e` | Browser tests (Chromium, WebKit, iPad-sized WebKit, Firefox) |

The browser tests need Playwright's browsers once: `npx playwright install`. GitHub runs everything on each push.

## Deploy to Vercel

1. In Vercel, choose **Add New → Project** and import this GitHub repository.
2. Keep the detected settings (Vite) and press **Deploy**.

Each push then gets its own preview address. No environment variables or server functions are needed.

## Keyboard shortcuts

On Windows and Linux, use Ctrl for ⌘ and Alt for ⌥. ⌘⌥K shows this list in the app, and ⌘K finds any action by name.

| Keys | Action | Keys | Action |
|---|---|---|---|
| ⌘B, ⌘I, ⌘U | Bold, italic, underline | ⌘E | Formula in the text |
| ⌘⌥↑, ⌘⌥↓ | Superscript, subscript (also ⌘. and ⌘;) | ⌘⌥4 | Equation (also ⌘⇧M) |
| ⌘⇧H | Small caps | ⌘⌥5 | Footnote (also ⌘⌥F) |
| ⌘⇧C | Code in the text | ⌘⇧K | Link |
| ⌘\ | Clear formatting | ⌘P | Page preview |
| ⌘⌥0 to ⌘⌥3 | Body, heading 1 to 3 | ⌘⇧E | Export PDF |
| ⌘⇧7, ⌘⇧8 | Numbered, bulleted list | ⌘S | Save a copy as a file |
| ⌘Z, ⌘⇧Z | Undo, redo | ⌘K, ⌘/ | Find an action, shortcuts (also ⌘⌥K) |
| ⌘F | Find and replace (also ⌘⌥S, as Safari on an iPad keeps ⌘F) | F6 | Go to the toolbar |
| Tab, ⇧Tab | Indent the first line, and back. In lists: a level in or out | ⌘Return | Go on below a code box. In tables: a new row |

While typing:

| Type | Get |
|---|---|
| `# `, `## `, `### ` | Headings |
| `- `, `1. `, `> `, ` ``` ` | Lists, quote, code block |
| `**bold**`, `*italic*`, `` `code` `` | Formatting |
| `$x^2$` | Formula in the text |
| `$$ ` at the start of a line | Equation |
| `/` | Menu of everything you can insert |
| `@` | Reference to an equation, figure, table or section, or a citation |

## Work with the preview

**Preview** shows the finished pages beside the text. It follows the cursor, and a small mark in the margin shows the line you are in. Tap a place on a page to go there in the text.

## Edit tables

Put the cursor into a table, and its tools appear at the top: add, move and delete rows and columns, align a column, merge and split cells. Tab goes to the next cell, and ⌘Return adds a row.

## Cite sources

Choose **Insert → Sources and citations**, then paste a DOI, paste BibTeX, add a `.bib` file (Zotero, Google Scholar and most journals export it) or type a source in. Looking up a DOI needs the internet and sends only the DOI, to Crossref. arXiv's own numbers aren't known there. Cite with `@` and a name, or choose a source in that window. Numbers, brackets and the list of sources are made for you, as [1] or as (Noether, 1918).

## What is in a `.modulo` file

A zip with three parts:

| Part | For |
|---|---|
| `document.json` | The app. Holds the exact document |
| `document.md` | People and other programs. The same document as Markdown with LaTeX formulas, to read without the app or to change in any text editor. If it was changed, the app opens the changed text |
| `assets/` | The pictures. PNGs are packed without loss. Pictures wider or higher than 2480 pixels are made smaller when added, and heavy colour photos are stored as JPEGs |

**[The guide to `.modulo` files](docs/MODULO-FILES.md)** explains how to write and change them by hand, with examples.

The text part takes less room than the same text as a plain `.md` file, because it is compressed. Nearly all of a large file is its pictures.

## Let an AI write a document

Give an AI assistant the file [`public/modulo-rules.md`](public/modulo-rules.md) (once deployed, also at `/modulo-rules.md`) and say what you want written. It answers with a `.modulo` file or a block of text that you save as one. Open it with **Open a file**.

These files are plain text: Markdown with LaTeX formulas, captions, names for cross-references and a short header. `.md` and `.txt` files open too. To include pictures, zip the text as `document.md` together with them and name the zip `.modulo`. Small mistakes are forgiven; the app lists what is worth checking, such as a picture that is still to be added.

## How it is organised

The document model knows nothing about the screen or the PDF. Everything else reads it.

| Folder | Contents |
|---|---|
| `src/schema/` | What a document can contain, its settings, and how it is saved and checked |
| `src/numbering/` | Numbers and reference texts. Computed each time, never stored |
| `src/template/` | One table of sizes and distances, used by both the page on screen and the PDF |
| `src/editor/` | The ProseMirror editor: styles, lists, typing shortcuts, formulas, footnotes |
| `src/math/` | Formulas on screen (KaTeX), LaTeX suggestions, symbols |
| `src/export/` | `typst/` turns a document into Typst source and compiles it in a worker, which is replaced when it uses too much memory. LaTeX, Markdown and the readable text inside `.modulo` files are next to it |
| `src/preview/` | Shows the PDF's pages, and finds the same place in the text and on the page |
| `src/storage/` | Documents, versions and images in IndexedDB, autosave, crash recovery, and the `.modulo` format |
| `src/citations/` | Reads BibTeX, and works out citations and the list of sources |
| `src/import/` | Reads the plain-text form of `.modulo`, Markdown, LaTeX, and zips with pictures |
| `src/checks/` | Finds what is worth a look before handing in |
| `src/i18n/` | The app in German and French, keyed by the English text. A test finds missing ones |
| `src/app/` | Ties these together: an open document, image import, PDF making, offline use |
| `src/ui/` | The interface (React) |
| `src/check/` | The iPad test page |
| `tests/e2e/` | Browser tests |
| `docs/`, `examples/` | The guide to `.modulo` files, the plan and the research; a document to start from |

## Licenses

The bundled fonts are under open licenses, listed in `public/fonts/LICENSES.txt`.
