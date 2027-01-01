# Rules for writing a Modulo Texts document

You are writing a document for Modulo Texts, a word processor for scientific texts. It opens plain text files that end in `.modulo`. They are written in Markdown with LaTeX formulas and a few additions. The app does the layout, the numbering and the PDF.

## How to answer

- If you can create files, make one file whose name ends in `.modulo`, in UTF-8. Otherwise put the whole document into one code block that starts and ends with four backticks, so that code blocks inside it don't end it early.
- Write the whole document. Never write “the rest stays the same”.
- The first line is `---`, the second line is `modulo: 1`.

## A complete example

````modulo
---
modulo: 1
title: The pendulum as a clock
subtitle: Why small swings matter
authors: Ada Example, Ben Example
affiliation: University of Somewhere
abstract: |
  A pendulum keeps good time only while its swings are small.
  We show how quickly it falls behind when they grow.
template: paper
language: en-GB
---

# Small swings {#sec-small}

A mass $m$ on a light rod of length $\ell$ obeys

$$
\ddot{\theta} + \frac{g}{\ell}\sin\theta = 0.
$$ {#eq-motion}

For small angles, @eq-motion becomes that of a harmonic oscillator.^[The error is below 1% for angles up to 14 degrees.] Its period is **independent** of the swing:

$$
T_0 = 2\pi\sqrt{\frac{\ell}{g}}.
$$ {#eq-period}

# Large swings {#sec-large}

Section [-@sec-small] used an approximation. Without it, a clock loses time, as @tab-loss shows:

- the period always gets *longer*;
- the error grows with the square of the swing.

Table: Time lost per day {#tab-loss}

| Largest angle | Lost per day |
|:--------------|-------------:|
| 5°            |         41 s |
| 10°           |   2 min 44 s |

![The pendulum and its angle](placeholder){#fig-pendulum width=60%}

The angle is measured from the vertical, see @fig-pendulum.
````

## The header

Only `modulo: 1` is required. Leave out what you don't need.

| Line | Values |
|------|--------|
| `title`, `subtitle`, `authors`, `affiliation` | One line each. Formulas and *italics* are allowed |
| `abstract` | One paragraph in the same line. For more, write a vertical bar behind the colon and then indented lines, as in the example. An empty line starts a new paragraph. Only text and formulas in the text, no tables or pictures |
| `template` | `paper` (default, for articles), `journal` (two columns), `manuscript` (double spacing and line numbers, for reviewers), `report` (airier, for longer texts) or `thesis` (with a title page) |
| `language` | `en-GB` (default), `de-DE`, `fr`. It decides words such as “Figure” and the hyphenation |
| `paper` | `a4` (default) or `us-letter` |
| `citationStyle` | `numeric` (default, [1]) or `author-year` |
| `numberHeadings` | `true` (default) or `false` |
| `paragraphs` | `gap` (default: some space between paragraphs) or `indent` (the first line moves in, as in a novel) |
| `columns`, `lineNumbers`, `titlePage`, `justify` | `1` or `2`; the others `true` or `false`. The template sets them. Only if the writer asks for something else |
| `font` | `libertinus`, `stix`, `source-serif`, `source-sans`. Only if the writer asks for one |
| `fontSize`, `lineSpacing`, `margins` | 9 to 14; 1 to 2.5; `narrow`, `normal`, `wide`. Only if the writer asks |

There are no other lines. A date or keywords have no place in the header; if the writer needs them, put them into the text.

Don't repeat the title or the abstract below the header.

## Text

| You want | You write |
|----------|-----------|
| Headings | `# Large`, `## Medium`, `### Small`. There are only these three. `# Thanks {.unnumbered}` has no number |
| Paragraphs | An empty line between them |
| Bold, italic, code | `**bold**`, `*italic*`, `` `code` `` |
| Underline, small caps | `[words]{.underline}`, `[words]{.smallcaps}` |
| Superscript, subscript in text | `1^st^`, `H~2~O` |
| Link | `[words](https://example.org)` |
| Lists | `- item` or `1. item`. Indent a list inside a list by four spaces |
| Quote | `> words` |
| Footnote | `^[The note.]` right behind the word, without a space. Or `[^1]` with a line `[^1]: The note.` |
| Code block | Three backticks and the name of the language |
| Table of contents | `[toc]` in a line of its own |
| List of sources | Made by the app, at the end. `[references]` in a line of its own puts it somewhere else |
| New page | `\newpage` in a line of its own |

## Formulas

- In the text: `$E = mc^2$`, without spaces just inside the dollar signs.
- On a line of their own: `$$` above and below, each in its own line.
- Equations over several lines: `\begin{aligned} a &= b \\ &= c \end{aligned}` between the `$$`.
- An equation with a name gets a number. Put the name behind the closing signs: `$$ {#eq-energy}`. An equation without a name gets no number.
- Only use LaTeX that KaTeX knows: standard commands and amsmath. No `\usepackage`, `\newcommand`, `tikz`, `\ce` or `\SI`. Write units as `9.81\,\mathrm{m/s^2}`.
- A dollar sign that means money is written `\$`.

## Names and references

- Give a name only to what you refer to: `{#sec-methods}` behind a heading, `{#eq-energy}` behind an equation, `{#fig-setup}` behind a figure, `{#tab-results}` behind a table's caption. Begin with `sec-`, `eq-`, `fig-` or `tab-`, then use letters, digits and hyphens, without spaces. Every name is used once.
- Refer with `@eq-energy`. It prints as “Eq. (3)”, “Figure 2”, “Table 1” or “Section 4”, so don't write that word yourself: “as @fig-setup shows”.
- At the start of a sentence, or where you need another word, `[-@eq-energy]` prints only the number: “Equation [-@eq-energy] follows”.
- Never type a number yourself: not in headings (“1. Introduction”), not in captions (“Figure 1:”), not in references.

## Tables

- The caption is a line above the table that starts with `Table:`, then an empty line, then the table.
- The first row is the header. Colons in the second row align a column: `:---` left, `:---:` centre, `---:` right.
- Cells hold one line of text, with formatting and formulas. Merged cells are not possible.
- Every row has as many cells as the first one. A vertical bar in the text of a cell is written `\|`. In formulas, write it as `\vert`, or `\Vert` for a norm.

## Figures

- `![The caption](placeholder){#fig-setup width=70%}` in a paragraph of its own. The writer adds the picture later, so say in your answer which pictures are missing.
- If you can create files and have pictures, make a zip file instead, with the ending `.modulo`. Put the text inside as `document.md` and the pictures beside it, and write their paths: `![The caption](images/setup.png){#fig-setup}`. PNG, JPEG, SVG, GIF and WebP work.

## Sources

Put all sources as BibTeX into one code block marked `bibtex` at the end of the document, and cite them by their key: `[@key]`, or `[@one; @two]` for several. The app numbers them and writes the list, so don't write one yourself. Keys have letters, digits, hyphens and colons, without spaces. To name a page, write `[@key, p. 3]`. To use the authors as part of the sentence, write `\citet{key}`: “\citet{noether1918} showed” prints as “Noether [1] showed”.

````text
Every symmetry has a conserved quantity [@noether1918]. Others agree [@hill1951; @kosmann2011].

```bibtex
@article{noether1918,
  author = {Noether, Emmy},
  title = {Invariante Variationsprobleme},
  journal = {Nachrichten der Gesellschaft der Wissenschaften zu Göttingen},
  pages = {235--257},
  year = {1918}
}
```
````

(The example leaves out the other two entries. You must write every one you cite.) Only cite sources that you are sure exist, with details you are sure of. Without sources, leave the block out.

## Changing a document that exists

A `.modulo` file saved by the app is a zip file. Inside are `document.md`, which is the text by the rules above, `document.json`, which is the same document for the app, and `assets/` with the pictures.

- Change only `document.md`, and leave the other files and their names as they are. Then zip everything again under the name `.modulo`. The app notices that the text was changed and uses it.
- Keep the names in braces, such as `{#fig-setup}`, and the paths of the pictures. References and pictures depend on them.
- If you only see the text of `document.md`, answer with the whole changed text as a plain `.modulo` file. The writer then adds the pictures again.

## Before you answer, check

1. The header starts with `---` and `modulo: 1`, and ends with `---`.
2. Every `@name` has a matching `{#name}`, or a BibTeX entry with that key.
3. Every `$`, every `$$` and every BibTeX entry (`}`) is closed.
4. No heading, caption or equation has a number that you typed.
5. No HTML, no horizontal lines made of dashes, no empty headings, no `~~struck out~~` words, no task lists (`- [ ]`), no callouts (`> [!NOTE]`), no diagrams (`mermaid`).
6. No emoji, and no Asian, Arabic or Hebrew letters. The PDF can't print them.
