// The look of the PDF. Sizes come from layout.json (see src/template/layout.ts).
#import "/mitex/specs/mod.typ": mitex-scope
#let mitex = plugin("/mitex/mitex.wasm")
#let l = json("/layout.json")
#let formulas = json("/formulas.json")
#let broken = json("/broken.json")

#let body-size = l.fontSizePt * 1pt
#let em(n) = n * body-size
// Lines are exactly 1em high, so the distance between them is all that line spacing adds.
#let leading(n) = (n - 1) * 1em

// Formulas

#let formula(i) = eval("$" + str(mitex.convert_math(bytes(formulas.at(i)), bytes(()))) + "$", scope: mitex-scope)
#let unreadable(i) = text(fill: rgb("#a3282f"), raw(formulas.at(i)))
#let inline-math(i) = if str(i) in broken { unreadable(i) } else { math.equation(block: false, formula(i)) }
#let display-math(i, number) = if str(i) in broken { align(center, block(unreadable(i))) } else {
  math.equation(block: true, numbering: if number != none { (..n) => "(" + number + ")" }, formula(i))
}

// Blocks

#let front(key, size, body, weight: "regular", style: "normal", lines: l.lineHeight) = block(
  width: 100%,
  above: 0pt,
  below: em(l.front.gap),
  align(if l.front.align == "center" { center } else { left }, {
    set par(leading: leading(lines), justify: false, first-line-indent: 0pt)
    set text(size: em(size), weight: weight, style: style, hyphenate: false)
    body
  }),
)
#let doc-title(body) = front("title", l.front.title.size, body, weight: "bold", lines: l.front.title.lineHeight)
#let doc-subtitle(body) = front("subtitle", l.front.subtitle.size, body, style: if l.front.align == "center" { "italic" } else { "normal" })
#let doc-authors(body) = front("authors", 1, body)
#let doc-affiliation(body) = front("affiliation", 0.92, body, style: if l.front.align == "center" { "italic" } else { "normal" })
#let doc-abstract(name, body) = block(width: 100%, above: em(1.6), below: 0pt, inset: (x: em(l.front.abstract.inset)), {
  set text(size: em(l.front.abstract.size))
  block(below: 0.5em, width: 100%, align(if l.front.align == "center" { center } else { left }, strong(name)))
  body
})

#let heading-block(level, number, body) = heading(
  level: level,
  numbering: if number != none { (..n) => number },
  body,
)
#let quoted(body) = block(width: 100%, inset: (x: em(1.8)), {
  set par(first-line-indent: 0pt, spacing: em(0.6) + leading(l.lineHeight))
  body
})
#let code(lang, body) = block(
  width: 100%,
  fill: luma(246),
  inset: (x: em(0.9), y: em(0.75)),
  radius: 2pt,
  { set par(justify: false, leading: 0.45em); raw(block: true, lang: lang, theme: none, body) },
)
// A list inside a list sits as close as its items do.
#let nested(body) = { set block(above: leading(l.lineHeight), below: leading(l.lineHeight)); body }
#let missing-image = rect(width: 60%, height: 3cm, stroke: 0.5pt + luma(150), align(center + horizon, text(fill: luma(90), "Image not found")))

#let captioned(kind, name, number, caption, body) = figure(
  body,
  kind: kind,
  supplement: name,
  numbering: (..n) => number,
  caption: figure.caption(caption, position: if kind == "table" { top } else { bottom }),
)
#let data-table(columns, lines, ..cells) = table(
  columns: columns,
  stroke: none,
  inset: (x: 0.7em, y: 0.42em),
  table.hline(stroke: 0.8pt),
  ..cells,
  ..lines.map(y => table.hline(y: y, stroke: 0.5pt)),
  table.hline(stroke: 0.8pt),
)

// Headings are repeated in the contents. Their footnotes must not be.
#let in-contents = state("in-contents", false)
#let note(body) = context if not in-contents.get() { footnote(body) }

#let contents(name) = {
  show outline.entry: set block(above: em(0.55), below: 0pt)
  show outline.entry.where(level: 1): set block(above: em(0.9), below: 0pt)
  show outline.entry.where(level: 1): strong
  set outline.entry(fill: repeat(gap: 0.35em, text(fill: luma(140), ".")))
  block(above: em(l.headings.at(0).above), below: em(l.headings.at(0).below), sticky: true, text(size: em(l.headings.at(0).size), weight: "bold", name))
  in-contents.update(true)
  outline(title: none, depth: 3, indent: auto)
  in-contents.update(false)
}

// Page

#let modulo(info, body) = {
  set document(title: info.title, author: info.authors)
  set text(
    font: l.font,
    size: body-size,
    lang: info.lang,
    region: info.region,
    top-edge: 0.76em,
    bottom-edge: -0.24em,
    hyphenate: l.justify,
    fallback: true,
  )
  set par(
    justify: l.justify,
    leading: leading(l.lineHeight),
    spacing: leading(l.lineHeight) + em(l.paragraph.gap),
    first-line-indent: em(l.paragraph.indent),
  )
  set page(
    width: l.paper.widthMm * 1mm,
    height: l.paper.heightMm * 1mm,
    margin: (x: l.margin.xMm * 1mm, y: l.margin.yMm * 1mm),
    header: if info.header != none {
      context if counter(page).get().first() > 1 {
        set text(size: em(0.88))
        set par(justify: false)
        align(if l.front.align == "center" { center } else { left }, block(clip: true, height: 1.1em, emph(info.header)))
      }
    },
    numbering: if info.numbers { "1" },
    footer: if info.numbers {
      align(center, text(size: em(0.88), context counter(page).display("1")))
    },
  )
  set block(above: em(l.blockGap), below: em(l.blockGap))

  show heading: it => {
    let h = l.headings.at(calc.min(it.level, 3) - 1)
    set text(size: em(h.size), weight: "bold", style: if h.italic { "italic" } else { "normal" }, hyphenate: false)
    set par(justify: false, leading: leading(1.25), first-line-indent: 0pt)
    block(above: em(h.above), below: em(h.below), sticky: true, {
      if it.numbering != none and it.body != [] {
        let number = counter(heading).display(it.numbering)
        grid(columns: (auto, 1fr), column-gutter: 0.7em, number, it.body)
      } else { it.body }
    })
  }

  set list(tight: true, indent: 0.6em, body-indent: 0.7em, marker: ([•], [–], [•]))
  set enum(tight: true, indent: 0.6em, body-indent: 0.7em)
  show list: set par(first-line-indent: 0pt, spacing: em(0.35) + leading(l.lineHeight))
  show enum: set par(first-line-indent: 0pt, spacing: em(0.35) + leading(l.lineHeight))

  set math.equation(supplement: none)
  show math.equation: set text(font: ("New Computer Modern Math", l.font))
  show math.equation.where(block: true): set block(breakable: true)

  show raw: set text(font: "DejaVu Sans Mono", size: em(l.codeSize))
  show link: it => if type(it.dest) == str { text(fill: rgb("#1d4f7c"), it) } else { it }

  show figure: set block(above: em(l.blockGap + 0.3), below: em(l.blockGap + 0.3))
  show figure.where(kind: "table"): set block(breakable: true)
  show figure: set par(first-line-indent: 0pt, justify: false)
  set figure(gap: em(0.75))
  show figure.caption: it => {
    set text(size: em(l.captionSize))
    set par(leading: leading(1.3), justify: false)
    block(inset: (x: em(1.5)), {
      strong[#it.supplement #it.counter.display(it.numbering)]
      if it.body != [] [#strong(":") #it.body]
    })
  }

  set footnote.entry(separator: line(length: 24%, stroke: 0.4pt), gap: 0.45em, indent: 0pt)
  show footnote.entry: set text(size: em(l.footnoteSize))
  show footnote.entry: set par(leading: leading(1.3), justify: false)

  body
}
