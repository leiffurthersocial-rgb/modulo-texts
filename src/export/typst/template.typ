// The look of the PDF. Sizes come from layout.json (see src/template/layout.ts).
#let l = json("/layout.json")
#let formulas = json("/formulas.json")
#let broken = json("/broken.json")
#let bad-images = json("/bad-images.json")

#let body-size = l.fontSizePt * 1pt
#let em(n) = n * body-size
// Lines are exactly 1em high, so the distance between them is all that line spacing adds.
#let leading(n) = (n - 1) * 1em

// Formulas

// What src/export/typst/formula.ts uses besides Typst's own functions.
#let heavy(body) = { set text(stroke: 0.035em); body }
#let paint(c, body) = { set text(fill: rgb(c)); body }
#let sized(n, body) = { set text(size: n); body }
#let big(n, body) = math.lr(size: n, body)
#let atop(a, b) = math.mat(delim: none, row-gap: 0.25em, (a,), (b,))
#let words(s, bold: false, italic: false, mono: false, sans: false) = text(font: if mono { "DejaVu Sans Mono" } else { l.font }, size: if mono { 0.82em } else { 1em }, weight: if bold { "bold" } else { "regular" }, style: if italic { "italic" } else { "normal" }, s)
#let strut(h, d) = { box(height: h); box(height: d, baseline: 100%) }
#let framed(body, fill: none, stroke: 0.4pt) = box(fill: fill, stroke: stroke, inset: 0.34em, $body$)
#let under(arrow, body) = context { let w = measure($body$).width; math.attach(math.limits(body), b: math.stretch(arrow, size: w)) }
#let over(arrow, above, below) = context {
  let w = calc.max(..(above, below).filter(x => x != none).map(x => measure($script(#x)$).width)) + 0.9em
  math.attach(math.limits(math.stretch(arrow, size: w)), t: above, b: below)
}
#let lap(side, body) = box(width: 0pt, align(if side == "llap" { right } else if side == "clap" { center } else { left }, $body$))
#let hidden(body) = hide($body$)
#let raised(d, body) = box(baseline: -d, $body$)
#let bar(w, h, d) = box(width: w, height: h, baseline: -d, fill: black)
#let math-scope = (
  gap: h, hidden: hidden, raised: raised, bar: bar, heavy: heavy, paint: paint, sized: sized, big: big, atop: atop, words: words, strut: strut, framed: framed, under: under, over: over, lap: lap)

#let from-math(source) = eval(source, mode: "math", scope: math-scope)
#let formula(i) = from-math(formulas.at(i).source)
#let source-text(latex) = text(fill: rgb("#a3282f"), raw(latex))
#let inline-source(latex) = source-text(latex)
#let display-source(latex, number) = block(width: 100%, grid(columns: (1fr, auto), align: (center + horizon, right + horizon), source-text(latex), number))
#let inline-math(i) = if i in broken { inline-source(formulas.at(i).latex) } else { math.equation(block: false, formula(i)) }
#let display-math(i, number) = if i in broken { display-source(formulas.at(i).latex, number) } else {
  let equation(size) = {
    set text(size: size * 1em)
    math.equation(block: true, numbering: if number != none { (..n) => text(size: 1em / size, number) }, formula(i))
  }
  // An equation that is wider than the page is made smaller.
  layout(area => {
    let free = area.width - if number != none { 2 * measure(number).width + 1em.to-absolute() } else { 0pt }
    let width = measure(math.equation(block: true, numbering: none, formula(i))).width
    equation(if width > free { free / width } else { 1 })
  })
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

#let heading-block(level, number, has-text, body) = heading(
  level: level,
  numbering: if number != none { (..n) => number },
  outlined: has-text,
  bookmarked: has-text,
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
// An empty line the writer left between two paragraphs.
#let blank-line = v(l.lineHeight * body-size)
#let missing-image = rect(width: 60%, height: 3cm, stroke: 0.5pt + luma(150), align(center + horizon, text(fill: luma(90), "Image not found")))

#let picture(path, width, alt) = if path in bad-images { missing-image } else { image(path, width: width, alt: alt) }

#let captioned(kind, name, number, caption, body) = figure(
  body,
  kind: kind,
  supplement: name,
  numbering: (..n) => number,
  caption: figure.caption(caption, position: if kind == "table" { top } else { bottom }),
)
// Rows are lists of cells with their place, so that the columns can be measured.
#let data-table(columns, header, repeated, rows) = {
  let pad = 0.7em
  let build(widths, size) = {
    set text(size: size * 1em)
    let cells(row) = row.map(c => table.cell(x: c.x, colspan: c.colspan, rowspan: c.rowspan, align: c.align, c.body))
    table(
      columns: widths,
      stroke: none,
      inset: (x: pad, y: 0.42em),
      table.hline(stroke: 0.8pt),
      ..if repeated { (table.header(..rows.slice(0, header).map(cells).flatten()),) } else { rows.slice(0, header).map(cells).flatten() },
      ..if header > 0 { (table.hline(y: header, stroke: 0.5pt),) },
      ..rows.slice(header).map(cells).flatten(),
      table.hline(stroke: 0.8pt),
    )
  }
  layout(area => {
    let single = rows.flatten().filter(c => c.colspan == 1)
    let widest(x, of) = calc.max(0pt, ..single.filter(c => c.x == x).map(of)) + 2 * pad.to-absolute()
    let natural = range(columns).map(x => widest(x, c => measure(c.body).width))
    if natural.sum() <= area.width { return build(columns, 1) }
    // Columns share the width, but never get narrower than their longest word. If the words don't fit, the table gets smaller.
    let least = range(columns).map(x => widest(x, c => calc.max(0pt, ..c.words.map(w => measure(strong(w)).width))))
    let size = if least.sum() > area.width { area.width / least.sum() } else { 1 }
    let least = least.map(w => w * size)
    let wish = range(columns).map(x => calc.max(0pt, natural.at(x) * size - least.at(x)))
    let spare = calc.max(0pt, area.width - least.sum())
    let total = wish.sum()
    build(range(columns).map(x => least.at(x) + if total > 0pt { calc.min(wish.at(x), spare * (wish.at(x) / total)) } else { 0pt }), size)
  })
}

// Headings are repeated in the contents. Their footnotes must not be.
#let in-contents = state("in-contents", false)
#let note(body) = context if not in-contents.get() { footnote(body) }
#let note-comma = context if not in-contents.get() { super[,] }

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

// The cited sources, as (number or none, text)
#let sources(name, entries) = {
  heading-block(1, none, true, name)
  set text(size: 0.93em)
  set par(justify: false)
  if entries.first().at(0) != none {
    grid(columns: (auto, 1fr), column-gutter: 0.6em, row-gutter: 0.8em, ..entries.flatten())
  } else {
    set par(hanging-indent: 1.5em, first-line-indent: 0pt, spacing: 0.8em)
    entries.map(entry => entry.at(1)).join(parbreak())
  }
}

// Page

// Long words and addresses may break after a sign, or anywhere if they have none.
#let breakable(word) = {
  let parts = word.replace(regex("([/\\\\.,;:_?&=%+@#-])"), m => m.captures.at(0) + "\u{0}").split("\u{0}")
  // A space of exactly nothing would be skipped, and not be a place to break.
  let gap = h(0.001pt)
  parts.map(part => if part.clusters().len() <= 28 { part } else { part.clusters().join(gap) }).join(gap)
}

#let running-header(content, words) = layout(area => {
  let line(body) = emph(body)
  if measure(line(content)).width <= area.width { return line(content) }
  let letters = words.clusters()
  let (low, high) = (0, letters.len())
  while low < high {
    let middle = calc.ceil((low + high) / 2)
    if measure(line(letters.slice(0, middle).join() + "…")).width <= area.width { low = middle } else { high = middle - 1 }
  }
  line(letters.slice(0, low).join("").trim() + "…")
})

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
        align(if l.front.align == "center" { center } else { left }, running-header(info.header, info.title))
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
  // The lines of an equation bring their own height, see "strut".
  show math.equation.where(block: true): set block(breakable: true)
  show math.equation.where(block: true): set par(leading: 0.3em)
  // Without this, the number stands a little higher than the equation.
  show math.equation.where(block: true): set text(top-edge: "cap-height", bottom-edge: "baseline")
  show regex("\S{30,}"): it => breakable(it.text)

  show raw: set text(font: "DejaVu Sans Mono", size: em(l.codeSize))
  show link: it => if type(it.dest) == str { text(fill: rgb("#1d4f7c"), it) } else { it }

  show figure: set block(above: em(l.blockGap + 0.3), below: em(l.blockGap + 0.3))
  show figure.where(kind: "table"): set block(breakable: true)
  show figure: set par(first-line-indent: 0pt, justify: false)
  set figure(gap: em(0.75))
  show figure.caption: it => {
    set text(size: em(l.captionSize))
    set par(leading: leading(1.3), justify: false)
    block(inset: (x: em(1.5)), sticky: it.kind == "table", {
      strong[#it.supplement #it.counter.display(it.numbering)]
      if it.body != [] [#strong(".") #it.body]
    })
  }

  set footnote.entry(separator: line(length: 24%, stroke: 0.4pt), gap: 0.45em, indent: 0pt)
  show footnote.entry: set text(size: em(l.footnoteSize))
  show footnote.entry: set par(leading: leading(1.3), justify: false)

  body
}
