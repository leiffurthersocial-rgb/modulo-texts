# Modulo Texts: plan

Based on [RESEARCH.md](RESEARCH.md). Approved and built.

## Where it stands

| Milestone | State |
|---|---|
| M1 Foundation and iPad check | Done. On the real iPad (Safari 27), a 57-page PDF takes 1.1 s the first time and 0.07 s after that, 20 times in a row. **Typst stays** |
| M2 to M7 | Built and tested in Chromium, Firefox, WebKit and an iPad-sized WebKit |
| M8 Hardening | Stress document, accessibility pass, independent reviews, LaTeX and Markdown export, BibTeX citations |

What turned out differently from the plan:

- **Page-break hints in the editor are left out.** The preview shows the real pages. Hints would have been right only when the document had just been typeset.
- **Formulas in the PDF** come from our own converter, built on KaTeX's parser, instead of MiTeX. Screen and PDF now read a formula the same way, and ruled lines in `array` work.
- **Languages:** the app and its documents can be in English, German or French. Both are chosen in the settings.
- **Readable files:** a `.modulo` file also holds its text as `document.md`, which can be changed in any editor.
- **Plain-text documents** were added: `.modulo` can also be Markdown with LaTeX, so that AI assistants can write it. The rules are in `public/modulo-rules.md`.

## What the requirements update changed

No document or code existed when it arrived, so nothing had to be redone.

| Change | Effect |
|---|---|
| No live pagination | Removes the riskiest part of the project. The editor is one continuous sheet |
| Paged preview | New view showing the exported PDF's own bytes |
| PDF by a real engine | Typst in the browser. Paged.js is out because it can't create a file without the print dialog |
| Engine-independent model | `export/` module, with Typst as the first backend |
| Export tests for every node | Added to each milestone, not left to the end |

**What it costs**

- About 8 MB compressed for the compiler plus a few MB of fonts, downloaded once in the background, then offline.
- A worker that restarts to contain a memory leak in the compiler.
- Two renderings of math, KaTeX on screen and Typst in the PDF, that must be tested against each other.
- No server, no paid service, no account.

---

## Document model

Every block that can be numbered or referenced has a stable `id`. Numbers are **never stored**. They are computed.

**Front matter**, in this order, all optional: `title`, `subtitle`, `authors` (name, affiliation), `abstract`.

**Blocks**

| Node | Content | Attributes |
|---|---|---|
| `paragraph` | inline | |
| `heading` | inline | id, level 1–3, numbered |
| `quote` | paragraphs | |
| `code_block` | text | language |
| `bullet_list`, `ordered_list` | `list_item` (nests) | start |
| `math_block` | none | id, latex, numbered |
| `figure` | `caption` | id, asset, width, alt text |
| `table_figure` | `table`, `caption` | id |
| `table` | rows, cells | column alignment, header row |
| `toc` | none (generated) | depth |
| `page_break` | none | |
| `bibliography` | none (generated) | |

**Inline**

| Node | Attributes |
|---|---|
| text, `hard_break` | |
| `math_inline` | latex |
| `footnote` | contains inline text |
| `cross_ref` | target id, form ("Eq. (3)" or "(3)") |
| `citation` | key of a BibTeX entry |

**Marks:** bold, italic, underline, superscript, subscript (excludes superscript), small caps, code, link.

**Document settings:** template, font, size, line spacing, margins, paper, heading numbering, running header, language, citation style. The sources are kept beside the text, as BibTeX.

**Rules**

- Pasted content is forced into this schema. Unknown styling is dropped, text is kept.
- Pasting a copy of a numbered block gives it a new id.
- A reference to a deleted target shows "missing reference" in the editor and as a warning before export. It never disappears silently.
- Files carry a `schemaVersion`. Older files are migrated. A file from a newer version opens read-only.

## Modules

```
src/
  schema/      document model, migrations, validation
  editor/      ProseMirror setup, commands, input rules, node views
  numbering/   labels and references (pure functions)
  math/        KaTeX, math field, autocomplete, LaTeX checks
  export/      typst/ (serializer, worker, templates, fonts), later markdown/, latex/
  preview/     PDF.js viewer
  storage/     IndexedDB, autosave, versions, .modulo files
  ui/          library, toolbar, palette, settings, shortcut sheet
```

`schema`, `numbering` and the exporters don't touch the browser page, so they can be tested quickly and reused.

---

## Milestones

Each one ends with all tests passing, a commit, a short summary, and a list of things to try on your iPad.

### M1. Foundation and iPad check
Project setup, automated tests, Vercel deployment, and one plain test page for your iPad that:
- compiles a 50-page PDF repeatedly and shows time and memory
- shares the PDF
- shows which shortcuts arrive
- tests Return and autocorrect in a minimal editor
- opens a `.modulo` file

**Go/no-go:** if Typst fails on your iPad, I stop and come back to you with options.

### M2. Editor core
Schema, text styles, marks, lists, quotes, code, links, undo, clean paste, Markdown shortcuts, keyboard shortcuts. The paper-like sheet and overall visual direction. Long-document speed, including stable scrolling.

### M3. Never lose text
Autosave, recovery, version history, library screen, `.modulo` open and save, two-tab protection, word count. Tests that kill the page mid-typing.

### M4. Typst export and preview
Serializer for all M2 nodes, both templates, worker with memory limit, preview panel, download and share, page hints, bookmarks and links.

### M5. Math and references
Inline and display math, live preview, autocomplete, symbol palette, equation numbering, cross-references with search. Side-by-side tests of screen and PDF formulas.

### M6. Figures, tables, footnotes, contents
Images by picker, drag and paste. Table editing. Footnotes edited in a small panel, printed at the page bottom. Table of contents.

### M7. Interface and offline
Contextual toolbar, slash menu, command palette, shortcut sheet, document settings, dark mode, touch and keyboard handling, narrow widths, installable and offline.

### M8. Hardening and release
50+ page stress document, full run in all browsers, accessibility pass, README. Then, only if solid: BibTeX citations, and Markdown and LaTeX export.

---

## Testing

- **Unit:** schema, commands, numbering, migrations, save and load round trips. Random edit sequences, checking that the document stays valid and undo returns exactly to the start.
- **Export, for every node type:** document to Typst source (compared with a stored snapshot), then to a real PDF, then checks on its text, links, bookmarks, fonts and page count.
- **Numbers agree:** the editor and Typst number things separately, so a test asserts they always match.
- **Visual:** PDF pages rendered to images and compared. I also look at them each milestone.
- **End to end:** Playwright on Chromium, WebKit and Firefox, with an iPad-sized WebKit profile.
- **Speed budgets on the 50-page document:** typing within a frame on Chromium, and no long stalls while the PDF compiles.

**What automated tests can't cover:** Playwright's WebKit is not iPad Safari. It has no iPadOS keyboard, memory limits or share sheet. Your hand checks are the real test for those. An iPad simulator on GitHub's Mac machines may help, but I haven't confirmed it works for this.

---

## Risks

| Risk | Likelihood | Response |
|---|---|---|
| Typst runs out of memory on iPad | Medium | Tested first, in M1. Worker restarts, fewer fonts, compile only when the preview is open |
| An iPadOS update breaks Typst | Low | Editing and saving don't depend on it. The `.modulo` file always works. Markdown export as a second way out |
| iPad typing bugs | Medium | Flat document structure, native field for math, iPad check every milestone |
| A formula looks different in the PDF | Medium | Checked while typing, visual tests, clear warnings |
| Scrollbar drift in long documents | Medium | Height estimates per block type, real heights remembered |
| Data deleted by Safari | Low if installed | Encourage Home Screen install, request persistent storage, prompt for file backups |
| Documents "missing" after installing | High if unexplained | Explain before installing, offer a backup file to carry over |

## Limits to accept in v1

- **iPadOS 26 or later** for smooth long documents.
- No chemistry notation (`\ce`) and no commutative diagrams.
- No emoji or Asian scripts in the PDF, with a warning if used.

---

## Decisions made

1. **Math entry:** LaTeX source with live preview, autocomplete and a symbol palette. A visual editor (MathLive) can be added later without changing files.
2. **Minimum iPad version:** iPadOS 26. The target iPad meets it.
