# Modulo Texts

A calm, browser-based word processor for scientific writing, for laptops and iPad.

You write on a page that looks like paper. The PDF is typeset by [Typst](https://typst.app) inside the browser, so it has LaTeX-like quality without a server, and the preview shows exactly the pages you will export. Documents stay on your device.

**Status:** all main features are built. Still open: the test on a real iPad. Background: [the plan](docs/PLAN.md) and [the research behind it](docs/RESEARCH.md).

## Run it

Needs Node 22 or later.

```bash
npm install
npm run dev
```

Offline use only works in a build (`npm run build`, then `npm run preview`), not with `npm run dev`. The iPad check is at `/check.html`.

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

On Windows and Linux, use Ctrl for ⌘ and Alt for ⌥. ⌘/ shows this list in the app, and ⌘K finds any action by name.

| Keys | Action | Keys | Action |
|---|---|---|---|
| ⌘B, ⌘I, ⌘U | Bold, italic, underline | ⌘E | Formula in the text |
| ⌘⌥↑, ⌘⌥↓ | Superscript, subscript (also ⌘. and ⌘;) | ⌘⌥4 | Equation (also ⌘⇧M) |
| ⌘⇧H | Small caps | ⌘⌥F | Footnote |
| ⌘⇧C | Code in the text | ⌘⇧K | Link |
| ⌘\ | Clear formatting | ⌘P | Page preview |
| ⌘⌥0 to ⌘⌥3 | Body, heading 1 to 3 | ⌘⇧E | Export PDF |
| ⌘⇧7, ⌘⇧8 | Numbered, bulleted list | ⌘S | Save a copy as a file |
| ⌘Z, ⌘⇧Z | Undo, redo | ⌘K, ⌘/ | Find an action, shortcuts (also ⌘⌥K) |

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

## Cite sources

Choose **Insert → Sources and citations**, then paste BibTeX or add a `.bib` file (Zotero, Google Scholar and most journals export it). Cite with `@` and a name, or choose a source in that window. Numbers, brackets and the list of sources are made for you, as [1] or as (Noether, 1918).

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
| `src/export/` | `typst/` turns a document into Typst source and compiles it in a worker, which is replaced when it uses too much memory. Other formats would go next to it |
| `src/preview/` | Shows the PDF's pages |
| `src/storage/` | Documents, versions and images in IndexedDB, autosave, crash recovery, and the `.modulo` format: a zip with `document.json` and an `assets/` folder |
| `src/citations/` | Reads BibTeX, and works out citations and the list of sources |
| `src/import/` | Reads the plain-text form of `.modulo`, Markdown, and zips with pictures |
| `src/app/` | Ties these together: an open document, image import, PDF making, offline use |
| `src/ui/` | The interface (React) |
| `src/check/` | The iPad test page |
| `tests/e2e/` | Browser tests |

## Licenses

The bundled fonts are under open licenses, listed in `public/fonts/LICENSES.txt`.
