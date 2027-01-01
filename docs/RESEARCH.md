# Modulo Texts: research

Status: 1 January 2027. Includes the requirements update (no live pagination, PDF from a real typesetting engine).

**How to read the evidence.** Each important claim carries one of these tags:

- **[measured]**: I ran it in this project's cloud container with throwaway scripts (not in the repo).
- **[source]**: from official docs, source code, compatibility data or an issue tracker. Most I read directly. A few official pages I could only read through search extracts (Butterick, Quarto, WebKit's user activation post). Links are at the end.
- **[reported]**: a user report, blog, or search summary. Plausible, not confirmed.
- **[device]**: can only be settled on a real iPad. The results so far are in section 5 and in PLAN.md.

The Safari-engine measurements use WebKitGTK 2.52.6, which is WebKit on Linux. It shares Safari's layout and WebAssembly engine, but not iPadOS memory limits, its keyboard, or its share sheet.

---

## Summary

| Question | Answer |
|---|---|
| Editor engine | **ProseMirror**, used directly |
| Math input | **LaTeX source with live KaTeX preview**, in a native text field |
| PDF and paged preview | **Typst**, compiled in the browser with WebAssembly. No server |
| LaTeX to Typst math | **Own converter on KaTeX's parser** (MiTeX at first, see below) |
| Preview display | **PDF.js** showing the same PDF bytes that get exported |
| Storage | IndexedDB, plus a `.modulo` file (zip: JSON and images) |
| UI and build | React for the interface around the editor, Vite, TypeScript strict |
| Minimum iPad version | **iPadOS 26** for smooth long documents |

Three findings shaped this:

1. **Safari cannot print page numbers or running headers**, on iPad or Mac. That rules out browser printing.
2. **Typst works in the WebKit engine.** A 57-page document compiles in 1.6 s from cold and 0.14 s after an edit.
3. **The Typst compiler leaks memory.** It is containable, but must be designed for from the start.

---

## 1. Editor engine

| | ProseMirror | Tiptap | Lexical | Slate | Wordgard |
|---|---|---|---|---|---|
| Version | view 1.46.0 (27 Dec 2026) | 3.35.4 | 0.54.0 | 0.148.6 | 0.8.0 |
| License | MIT | MIT (some paid extras) | MIT | MIT | MIT |
| Strict schema | Yes, enforced on every change | Yes (is ProseMirror) | Partial: node classes, no document grammar | No, you write normalizers | Has a schema, not examined |
| Custom nodes | Mature | Mature | Good | Good | New |
| Status | Stable 1.x, several fixes a month | Very active | Active, still 0.x | Active, still 0.x | First release July 2026 |

**ProseMirror wins** because its schema makes invalid documents impossible rather than merely discouraged, and because every edit is an invertible step, which is what makes undo trustworthy. It also has the most accumulated Safari fixes: the last two months of its changelog alone include Safari composition, focus and selection repairs. [source]

- **GitHub shows it as archived. It is not abandoned.** Development moved to the author's own server, code.haverbeke.berlin. npm releases continue. [source]
- **Wordgard** is a new editor from the same author. He says ProseMirror stays maintained, and expects Wordgard to remain 0.x for at least a year [reported]. Too young for "never loses text". Worth revisiting in 2028.
- **Tiptap** is a layer over ProseMirror. It would save some setup, but adds a layer to debug on iPad, and has an open high-impact report of taps freezing across the page on iPad Safari (#7514, cause unconfirmed) [source]. Its MIT-licensed extensions are still useful as reference code.
- **Lexical** has many iOS fixes landing, including a regression around Return on iOS in late 2026 [reported]. I did not benchmark it. Claims that it is much faster come from blogs without published data.

### Long documents

Test: 48,300 words with 360 formulas in ProseMirror, typing in the middle. [measured]

| | Chromium, key to paint | WebKit, key to paint |
|---|---|---|
| Plain setup | 335 ms (unusable) | 93 ms |
| With `content-visibility: auto` on blocks | **4.7 ms** | **18 ms** |

ProseMirror itself used under 1 ms per key. The cost was the browser repainting a 90,000-pixel page. Skipping off-screen blocks fixes it. These runs had no graphics card, so absolute numbers on real devices should differ. The ratio is the point.

- Safari supports `content-visibility: auto` from **26.0** [source]. Older iPads would work but feel slow in long documents.
- **Side effect to solve:** off-screen blocks have estimated heights, so the scrollbar can drift. In the test the page was estimated at half its true height. We need good per-block estimates and remembered real heights.
- WebKit's first keystroke took 318 ms. To be looked at in the editor milestone.

### iPad typing bugs to design around

- **Return during autocorrect.** Two reports describe Return on iPad inserting the new line *above* when autocorrect is active, because WebKit performs the split itself. The reporter used BlockNote, which nests extra wrappers around each paragraph. Our flat schema avoids that, but we test for it. [reported, device]
- **Composition next to links or math.** A Japanese-input bug on iPad hardware keyboards was traced to a third-party plugin (`prosemirror-safari-ime-span`), not ProseMirror [reported]. We won't use that plugin.
- **Safari 27.0 and 27.3** fixed composition event order, dead keys and selection loss, so staying current helps. [source]

---

## 2. Math

| | LaTeX source + live preview | MathLive (visual) | MathJax |
|---|---|---|---|
| Speed for LaTeX users | Fastest | Good | n/a (renderer) |
| Speed for non-LaTeX users | Needs autocomplete and a symbol palette | Best | n/a |
| iPad on-screen keyboard | Normal keyboard works | **Apple's keyboard never appears** | n/a |
| Size | KaTeX, small | 854 KB script | Larger than KaTeX |

- **MathLive on iPad:** its source hard-codes `inputmode=none` on the input element [source]. That suppresses Apple's on-screen keyboard and substitutes its own. Hardware keys should work, but it means a second keyboard, focus hand-offs and popovers inside the most fragile part of the app.
- **Recommendation: LaTeX source in a real text field**, opened in place by `$` or a shortcut, with live KaTeX preview, `\` autocomplete and a small symbol palette. A native text field sidesteps the `contenteditable` bugs entirely. Quarto's visual editor works this way and is well documented. [source]
- MathLive can be added later as an optional visual mode, because both store LaTeX.
- **KaTeX** over MathJax: faster, synchronous (no layout jumps). Its font is a Computer Modern design, which matches New Computer Modern Math in the PDF.

### LaTeX to Typst conversion

I ran 38 formulas chosen to be awkward. [measured]

- **MiTeX 0.2.8** (Apache-2.0, Rust compiled to WebAssembly, 284 KB): 36 of 38 compiled. The failures were `\ce{H2O}` (chemistry) and a made-up command, both with a **clear error**. 432 formulas converted and typeset in 0.25 s.
- **tex2typst 0.6.4**: I tested 32 formulas. For `\color`, `\xrightarrow`, `\stackrel`, `\ce` and `\hline` it **returned broken Typst code without reporting an error** (`\color{red}{x}` became `color r e d x`). We couldn't tell the user which formula is wrong, or why.
- **Replaced after review:** comparing printed pages with the editor showed differences in spacing, arrays and limits. `src/export/typst/formula.ts` now builds the Typst formula from KaTeX's own parse tree, so the PDF and the screen read a formula the same way. More than 500 test formulas compile, and contact sheets of both were compared by eye.
- **Known MiTeX gap:** `array` loses its vertical and horizontal rules. Compiling isn't the same as being right, so visual comparison tests are needed.
- **One bad formula would fail the whole PDF.** So every formula is checked as it is typed. If MiTeX rejects it, the editor says so there, and export prints the source in red and lists the problem instead of failing.

---

## 3. Pagination and PDF

### Why not browser printing

MDN's compatibility data lists **no support for any `@page` margin box in Safari, macOS or iOS, through 27.x** [source]. WebKit bug 85062 for this feature is still open, and WebKit's own test list marks those tests as failing [source]. Several blog posts claim Safari 18.2 added it. They are wrong: 18.2 added page *margins*, not margin *boxes*.

So Safari can't print our page numbers or running headers. Printing would also go through the print dialog, which the requirements exclude.

### Engines compared on the same kind of 57-page document

Content: headings, 48 display equations, tables, footnotes. The Typst version also has a table of contents and cross-references.

| | Typst in the browser | Paged.js 0.5.0 | Server with headless Chrome |
|---|---|---|---|
| First result | 1.5 s Chromium, **1.6 s WebKit** [measured] | 2.0 s Chromium [measured] | Not tested |
| After an edit | 0.2–0.5 s Chromium, **0.14 s WebKit** [measured] | Full re-layout | Full re-layout |
| Produces a PDF file itself | **Yes** | **No**, needs the print dialog | Yes |
| Works on iPad without the dialog | Yes [device to confirm] | **No** | Yes, online only |
| Offline | Yes | Yes | No |
| Text leaves the device | No | No | Yes |
| Typesetting | LaTeX-like justification, hyphenation, real math | Browser quality | Browser quality |

**Typst wins.** Paged.js fails a hard requirement, since it lays out pages but can't make a file. No server is needed.

### What the Typst PDF contains [measured]

774 KB, 57 A4 pages. Selectable text, 3 embedded subset fonts, all vector with no images, 96 bookmarks from headings, 289 clickable internal links, tagged for accessibility. Footnotes at the page bottom, running header, page numbers. I rendered pages to images and checked them by eye. Bibliographies also work from BibTeX: an APA test came out right with no extra library.

### Costs and problems

- **Download size.** The compiler is 28 MB raw, about **8 MB compressed**. Fonts add roughly 3.5 MB for one text family plus math and code. It loads in the background after the editor is ready and is cached for offline use. The editor never waits for it.
- **Memory leak.** Each compile adds about 13 MB that is never released: 90 MB after one, 606 MB after forty. The library's `reset()` doesn't help [measured], and another project reports the same [source]. An iPad would kill the tab.
  **Fix:** run the compiler in a worker and discard it past a limit. Tested in WebKit: memory returned to 72 MB every time, and a restart costs about 2 s [measured]. Edits are debounced, so this happens in the background.
- **iPadOS 26.2 broke Typst's own web app** in 2025. The cause was a WebKit bug with *shared* WebAssembly memory, since fixed [source]. The build we'd use has no shared memory, so that bug shouldn't apply. It does show that an iPadOS update can break this, hence the fallback in PLAN.md.
- **Version.** typst.ts 0.7.0 contains Typst 0.14.2. A 0.8.0 release candidate exists. We pin 0.7.0 and upgrade deliberately.
- **Characters outside our fonts** (emoji, Chinese, and so on) have no glyph in the PDF. v1 warns about them before export.

### Preview

The preview renders **the exported PDF's own bytes** with PDF.js. What you see is the file, not a second rendering. In WebKit it opened in 0.1 s and drew pages in 0.1–0.4 s at 2x [measured]. Only visible pages are drawn.

### Page-break hints while editing

**Cheap and accurate enough to include.** Typst can report the page of every block: 240 positions in 2 ms after a compile [measured]. So the sheet can show a faint "page 4" mark in the margin at the first block on each page. They come from the real layout, but refresh only after a pause in typing, and they mark blocks, not lines inside a long paragraph. Easy to switch off.

### Getting the PDF out on iPad

- Sharing files works in iPadOS Safari [source] and opens the sheet with "Save to Files".
- **Trap:** Safari only allows sharing right after a tap. If we compile first and share afterwards, permission can expire [source]. So the PDF is prepared first, and the **Share** button becomes active when it is ready.
- Desktop browsers get a normal download.

---

## 4. UI and UX

This section rests on product docs and dated reports, not user testing.

| Tool | Worth taking | Worth avoiding |
|---|---|---|
| Word | Named styles, familiar shortcuts | Ribbon density. For years equation numbering needed tab or table workarounds, and references need bookmarks [reported] |
| Google Docs | Simplicity | No automatic equation numbers or references, by MathType's account [reported] |
| Pages | LaTeX entry on iPad, clean defaults | Users report no equation numbering [reported] |
| Overleaf | Output quality, visual mode | Two modes, source always nearby |
| Typora | Typing `$$` opens the block and closes it for you | |
| iA Writer | Focus and typewriter modes, very few settings | |
| Notion | Slash menu | The `/` menu appearing mid-sentence is a repeated complaint [reported] |
| Craft | Arrow-key slash menu praised on iPad [reported] | |
| Quarto visual editor | Reference search by label, equation preview under the source | |

What this means for us:

- **Automatic numbering and references are where this app can clearly beat Word, Docs and Pages.**
- The `/` menu opens only at the start of an empty block or after a space, and never traps the character: Escape leaves a plain `/`.
- Styles only. No font or size control on selections.
- A toolbar that changes with context, a command palette for everything else, and a shortcut sheet.

**Typography defaults.** Body 10–12 pt, line spacing 120–145 %, 45–90 characters per line (Butterick, *Practical Typography*) [source]. Starting point: 11 pt, about 135 %, 26 mm side margins on A4, clear space above headings, captions smaller than body, tables without vertical rules.

**Fonts** (all free, open licenses, no download needed from you): Libertinus Serif (Paper), Source Serif 4 and STIX Two Text as alternatives, a sans for Report. Math: New Computer Modern Math. The editor and PDF use the same text fonts.

---

## 5. iPad

| Topic | Finding |
|---|---|
| Shortcuts Safari keeps | Cmd+T, N, W, L, R are reported as unavailable to pages [reported]. We don't use them |
| Measured on the real iPad | Cmd+K, B, I, U, E, S, P, Enter and Cmd+Option+1, 2 arrive. Cmd+. and Cmd+Shift+M didn't, so superscript and equation have other shortcuts [device] |
| German and Swiss keyboards | Cmd+/ is the same press as Cmd+Shift+7, and Cmd+; can't be pressed on a Mac or iPad. Both have a second shortcut |
| Cmd+F | A page can take it over on iPadOS [source, via a third party's research] |
| Cmd+K, Cmd+/, Cmd+B, I, U | Expected to work. [device] Every command also has a button and a palette entry |
| Option combinations | Type special characters on many layouts. We match physical keys and avoid bare Option |
| On-screen keyboard | Covers the page. Safari 27.3 adds `interactive-widget`; older versions need `visualViewport` [source] |
| Split View, Stage Manager | Layout must work from about 320 pt wide. Side panels become overlays |
| Touch | 44 pt targets, no hover-only features, `touchend` tested after fast selection (see Tiptap #7514) |
| Install | From iPadOS 26 any site added to the Home Screen opens as an app [source] |
| `beforeunload` | Does not exist on iOS [source]. "Save on close" can't be relied on |

---

## 6. Storage

- **Safari deletes a site's stored data after 7 days of Safari use without visiting it.** Apps on the Home Screen are exempt [source].
- **The Home Screen app's storage is separate from Safari's** [source]. Documents written in a Safari tab will *not* appear in the installed app. The app must say so, and offer a file backup to carry over.
- Persistent storage can be requested, and WebKit's decision considers whether the site is a Home Screen app [source].
- Quota is up to 60 % of disk, so space is not a concern [source].

**Choice: IndexedDB.** It is transactional and universally supported. OPFS offers no benefit at this size.

**Saving:** 300 ms after typing pauses, at least every second while typing, and immediately when the page is hidden. Recent versions of each document are kept, so a bad state can be rolled back. A lock stops two tabs from overwriting each other.

**File format:** `.modulo` is a zip with `document.json` (versioned) and an `assets/` folder. Anyone can open it without this app. Safari has no save picker [source], so saving is a download or share. Whether iPadOS lets you pick `.modulo` files needs checking. [device]

---

## 7. Recommended stack

| Part | Choice | License | Rejected |
|---|---|---|---|
| Editor | ProseMirror modules, `prosemirror-tables` | MIT | Tiptap, Lexical, Slate, Wordgard |
| Math on screen | KaTeX | MIT | MathLive (maybe later), MathJax |
| PDF | typst.ts 0.7.0 in a worker | Apache-2.0 | Paged.js, server Chrome, pdf-lib/jsPDF (no math layout) |
| Math to PDF | Own converter, `src/export/typst/formula.ts` | | MiTeX 0.2.8, tex2typst |
| Preview | PDF.js | Apache-2.0 | A second renderer that could disagree with the PDF |
| Interface | React 19 | MIT | Svelte and Solid are good too. React has the most ready-made accessible parts to reuse |
| Build | Vite 8, TypeScript strict, Vitest, Playwright, vite-plugin-pwa | MIT / Apache-2.0 | |
| Storage | `idb`, `fflate` | ISC / MIT | Dexie, JSZip: larger than needed |

### Reused from GitHub and npm

Following your request to copy what we can:

- **Used as libraries:** everything in the table above.
- **Copied in, with license kept:** font files from `typst-assets` and `google/fonts`.
- **Used as a starting point:** `prosemirror-math` (MIT) for cursor behaviour around formulas, ProseMirror's official footnote example, the Typst templates `charged-ieee` (MIT-0) and `arkheion` (MIT) for the PDF design.
- **Avoided:** `Erickv8589/premirror`, which appears in searches as a ProseMirror layout library. Its page pushes a Windows zip and looks like malware. Don't download it. Also Vivliostyle and a Typst bundle called `kdoc`: both AGPL, which could force this whole app under the same license.

**You don't need to download anything.**

### Architecture

```
editor (ProseMirror) ── document model (JSON, no engine knowledge)
                              │
        ┌─────────────────────┼────────────────────┐
     storage               numbering             export/
  IndexedDB, .modulo   labels, references     typst │ later: markdown, latex, docx
                                                    │
                                              worker: Typst → PDF bytes
                                                    │
                                        preview (PDF.js) and share/download
```

The document model never mentions Typst. Each exporter is a function from document to output.

---

## 8. Still unproven

These need your iPad, and the first milestone is built to answer them:

1. Typst compiles on a real iPad within its memory limits.
2. Sharing the PDF works, in Safari and as a Home Screen app.
3. Cmd+K, Cmd+/ and the formatting shortcuts reach the page.
4. Return and autocorrect behave, with hardware and on-screen keyboards.
5. `.modulo` files can be picked in the Files dialog.

Not researched in depth: LyX, TeXmacs, Curvenote and Authorea, because searches returned little usable material.

---

## Sources

**Apple / WebKit:** [Tracking prevention](https://webkit.org/tracking-prevention/) · [Storage policy](https://webkit.org/blog/14403/updates-to-storage-policy/) · [Safari 18.2](https://webkit.org/blog/16301/webkit-features-in-safari-18-2/) · [26.0](https://webkit.org/blog/17333/webkit-features-in-safari-26-0/) · [27.0](https://webkit.org/blog/18325/webkit-features-for-safari-27-0/) · [27.3](https://webkit.org/blog/18661/webkit-features-for-safari-27-3/) · [Bug 85062, margin boxes](https://bugs.webkit.org/show_bug.cgi?id=85062) · [Bug 303387, WebAssembly memory](https://bugs.webkit.org/show_bug.cgi?id=303387) · [User activation](https://webkit.org/blog/13862/the-user-activation-api/) · [WebKit test expectations](https://github.com/WebKit/WebKit/blob/main/LayoutTests/TestExpectations)

**Compatibility:** [@mdn/browser-compat-data 8.1.14](https://github.com/mdn/browser-compat-data) · [MDN storage quotas](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria)

**Editors:** [ProseMirror changelog](https://prosemirror.net/docs/changelog/) · [ProseMirror source](https://code.haverbeke.berlin/prosemirror/prosemirror-view) · [Wordgard announcement](https://marijnhaverbeke.nl/blog/wordgard-0.1.html) (read through search only) · [Tiptap #7514](https://github.com/ueberdosis/tiptap/issues/7514) · [Lexical #9751](https://github.com/meta/lexical/issues/9751) (search only) · [Return on iPad](https://github.com/fulviodenza/selfnote/issues/107) · [Japanese input on iPad](https://github.com/prosekit/meowdown/issues/795)

**Math and PDF:** [typst.ts](https://github.com/Myriad-Dreamin/typst.ts) · [Typst](https://github.com/typst/typst) · [Typst on iPadOS 26.2](https://github.com/typst/webapp-issues/issues/734) · [Compiler memory growth](https://github.com/ian-hoang/resumezip/issues/216) · [MiTeX](https://github.com/mitex-rs/mitex) · [tex2typst](https://github.com/qwinsi/tex2typst) · [MathLive](https://github.com/arnog/mathlive) · [KaTeX](https://github.com/KaTeX/KaTeX) · [prosemirror-math](https://github.com/benrbray/prosemirror-math) · [Paged.js](https://github.com/pagedjs/pagedjs)

**UX:** [Practical Typography](https://practicaltypography.com/summary-of-key-rules.html) · [iA Writer focus mode](https://ia.net/writer/support/editor/focus-mode) · [Craft shortcuts](https://support.craft.do/en/introduction/shortcuts) · [Quarto technical writing](https://quarto.org/docs/visual-editor/technical) · [Word equation numbering](https://learn.microsoft.com/en-nz/archive/blogs/murrays/equation-numbering-in-office-2016) · [Pages and LaTeX](https://support.apple.com/102138) · [Notion complaints](https://news.ycombinator.com/item?id=25521487) · [Browser-reserved shortcuts](https://github.com/Larront/grimoire/issues/256)
