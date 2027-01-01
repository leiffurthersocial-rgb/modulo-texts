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
// Typst takes a part of the distance between lines off tall formulas in the text, which would make boxes too small.
#let exactly(body) = { set par(leading: 0pt); body }
// How far a formula reaches below the line.
// Never exactly nothing, as Typst then centres a box on the height of the minus sign.
#let depth(body) = calc.max(0.001pt, measure($body#box(height: 100pt)$).height - 100pt)
#let framed(body, fill: none, stroke: 0.4pt) = exactly(context box(fill: fill, stroke: stroke, inset: 0.34em, baseline: depth(body) + 0.34em, $body$))
#let under(arrow, body) = context { let w = measure($body$).width; math.attach(math.limits(body), b: math.stretch(arrow, size: w)) }
#let over(arrow, above, below) = context {
  let w = calc.max(..(above, below).filter(x => x != none).map(x => measure($script(#x)$).width)) + 0.9em
  math.attach(math.limits(math.stretch(arrow, size: w)), t: above, b: below)
}
// Takes no room, and reaches out to one side or both.
#let lap(side, body) = exactly(context {
  let w = measure($body$).width
  let back = if side == "llap" { w } else if side == "clap" { w / 2 } else { 0pt }
  box(width: 0pt, baseline: depth(body), align(left, move(dx: -back, box(width: w + 1pt, $body$))))
})
#let hidden(body) = hide($body$)
#let raised(d, body) = exactly(context box(baseline: depth(body) - d, $body$))
#let text-width = l.textWidthMm * 1mm
// Made smaller if it is wider than a line.
#let fitting(body) = exactly(context {
  let w = measure($body$).width
  if w > text-width { box(baseline: depth(body) * (text-width / w), { set text(size: 1em * (text-width / w) * 0.99); $body$ }) } else { body }
})
#let bar(w, h, d) = box(width: w, height: h, baseline: -d, fill: black)
#let math-scope = (
  gap: h, hidden: hidden, raised: raised, bar: bar, heavy: heavy, paint: paint, sized: sized, big: big, atop: atop, words: words, strut: strut, framed: framed, under: under, over: over, lap: lap, fitting: fitting)

#let from-math(source) = eval(source, mode: "math", scope: math-scope)
#let formula(i) = from-math(formulas.at(i).source)
#let source-text(latex) = text(fill: rgb("#a3282f"), raw(latex))
#let inline-source(latex) = source-text(latex)
#let display-source(latex, number) = block(width: 100%, grid(columns: (1fr, auto), align: (center + horizon, right + horizon), source-text(latex), number))
#let inline-math(i) = if i in broken { inline-source(formulas.at(i).latex) } else { math.equation(block: false, formula(i)) }
#let display-math(i, number) = if i in broken { display-source(formulas.at(i).latex, number) } else {
  // Only equations of several lines can go on over a page break.
  let has-lines = formulas.at(i).source.contains("\\ ")
  // An equation that is larger than the page is made smaller.
  layout(area => {
    let free = area.width - if number != none { 2 * measure(number).width + 2.4em.to-absolute() } else { 0pt }
    let (width, height) = measure(math.equation(block: true, numbering: none, formula(i)))
    let size = calc.min(1, if width > free { free / width } else { 1 }, if not has-lines and height > area.height { 0.99 * area.height / height } else { 1 })
    if size < 0.8 [#metadata("equation")<small>]
    set text(size: size * 1em)
    if has-lines and height * size > area.height / 2 {
      // Typst would repeat the number on every page.
      show math.equation: set block(breakable: true)
      if number != none { place(top + right, text(font: l.font, size: 1em / size, number)) }
      math.equation(block: true, numbering: none, formula(i))
    } else {
      math.equation(block: true, numbering: if number != none { (..n) => text(font: l.font, size: 1em / size, number) }, formula(i))
    }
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
// Typst can put a note on the page before its mark when it moves a line to avoid a single one. It must not do that here.
#let noted(body) = { set text(costs: (widow: 0%, orphan: 0%)); body }
// A paragraph whose first line the writer moved in or out.
#let first-line(moved, body) = par(first-line-indent: if moved { (amount: em(1.3), all: true) } else { 0pt }, body)
// A list inside a list sits as close as its items do.
#let nested(body) = { set block(above: leading(l.lineHeight), below: leading(l.lineHeight)); body }
// STIX Two Text has no root sign, and the one of the math font hangs below the line.
#let root-sign = text(font: if l.font == "STIX Two Text" { "DejaVu Sans Mono" } else { l.font }, "√")
// An empty line the writer left between two paragraphs.
#let blank-line = v(l.lineHeight * body-size)
#let missing-image = rect(width: 60%, height: 3cm, stroke: 0.5pt + luma(150), align(center + horizon, text(fill: luma(90), "Image not found")))

#let picture(path, width, alt) = if path in bad-images { missing-image } else { image(path, width: width, alt: alt) }

// A wide one goes across both columns, to the top or bottom of a page.
#let captioned(kind, name, number, caption, body, wide: false) = {
  // Only the text itself is counted.
  set par.line(numbering: none)
  let whole = figure(
    body,
    kind: kind,
    supplement: name,
    numbering: (..n) => number,
    caption: figure.caption(caption, position: if kind == "table" { top } else { bottom }),
  )
  if wide { return place(auto, scope: "parent", float: true, clearance: em(l.blockGap + 0.6), block(width: 100%, align(center, whole))) }
  if kind != "table" { return whole }
  // Only a table that is long goes on over a page break.
  layout(area => {
    show figure: set block(breakable: measure(width: area.width, whole).height > area.height * 0.5)
    whole
  })
}
// Long words and addresses may break after a sign, or anywhere if they have none.
#let breakable(word) = {
  let parts = word.replace(regex("([/\\\\.,;:_?&=%+@#-])"), m => m.captures.at(0) + "\u{0}").split("\u{0}")
  // A space of exactly nothing would be skipped, and not be a place to break.
  let gap = h(0.001pt)
  // The same lengths as in serialize.ts, where the columns of tables get their widths.
  let stays(part) = part.clusters().len() <= 24 or (part.clusters().len() <= 40 and part.match(regex("^\pL+$")) != none)
  parts.map(part => if stays(part) { part } else { part.clusters().join(gap) }).join(gap)
}

// Rows are lists of cells with their place, so that the columns can be measured.
#let data-table(columns, header, repeated, rows) = {
  let pad = 0.7em
  show regex("\S{25,}"): it => breakable(it.text)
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
      table.hline(y: rows.len(), stroke: 0.8pt),
    )
  }
  layout(area => {
    let single = rows.flatten().filter(c => c.colspan == 1)
    let widest(x, of) = calc.max(0pt, ..single.filter(c => c.x == x).map(of)) + 2 * pad.to-absolute()
    let natural = range(columns).map(x => widest(x, c => measure(c.body).width))
    if natural.sum() <= area.width { return build(columns, 1) }
    // Columns share the width, but never get narrower than their longest word. If the words don't fit, the table gets smaller.
    let least = range(columns).map(x => widest(x, c => calc.max(0pt, ..c.words.map(w => measure(if type(w) == str { strong(w) } else { w }).width))))
    let size = if least.sum() > area.width { area.width / least.sum() } else { 1 }
    let least = least.map(w => w * size)
    let wish = range(columns).map(x => calc.max(0pt, natural.at(x) * size - least.at(x)))
    let spare = calc.max(0pt, area.width - least.sum())
    // Columns that need little more get all of it. The others share the rest.
    let extra = range(columns).map(x => 0pt)
    let open = range(columns)
    while open.len() > 0 {
      let share = spare / open.len()
      let small = open.filter(x => wish.at(x) <= share)
      for x in (if small.len() > 0 { small } else { open }) {
        extra.at(x) = calc.min(wish.at(x), share)
        spare -= extra.at(x)
      }
      if small.len() == 0 { break }
      open = open.filter(x => x not in small)
    }
    if size < 0.7 [#metadata("table")<small>]
    build(range(columns).map(x => least.at(x) + extra.at(x)), size)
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
  set outline.entry(fill: repeat(gap: 0.35em, text(top-edge: "baseline", bottom-edge: "baseline", fill: luma(140), ".")))
  block(above: em(l.headings.at(0).above), below: em(l.headings.at(0).below), sticky: true, text(size: em(l.headings.at(0).size), weight: "bold", name))
  in-contents.update(true)
  block(below: em(1.8), outline(title: none, depth: 3, indent: auto))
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

// Title, authors and abstract. The space below them is part of this.
// Typst drops the footnotes of what stands across both columns, so their marks are drawn by hand and the notes come from the text below.
#let note-mark(n) = super[#n]
#let front-matter(head, abstract, notes: ()) = {
  set par.line(numbering: none)
  let after = em(l.front.after)
  if l.titlePage {
    page(columns: 1, footer: none, header: none, {
      v(1fr)
      head
      abstract
      v(1.7fr)
    })
  } else if l.columns == 2 {
    if head != none { place(top + center, scope: "parent", float: true, clearance: after, block(width: 100%, head)) }
    for body in notes { place(top, hide(footnote(body))) }
    if abstract != none { abstract; v(after * 0.7, weak: true) }
  } else {
    head
    abstract
    v(after, weak: true)
  }
}

#let running-header(pieces, words) = layout(area => {
  let line(body) = emph(body)
  if measure(line(pieces.join())).width <= area.width { return line(pieces.join()) }
  let fits = range(1, pieces.len()).filter(n => measure(line(pieces.slice(0, n).join() + "…")).width <= area.width)
  if fits.len() > 0 { return line(pieces.slice(0, fits.last()).join() + "…") }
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
    columns: l.columns,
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
  set columns(gutter: l.columnGapMm * 1mm)
  set par.line(numbering: n => text(size: em(0.7), fill: luma(110), str(n))) if l.lineNumbers
  set block(above: em(l.blockGap), below: em(l.blockGap))
  // Fonts have raised figures, but no raised comma, and two sizes next to each other look like a mistake.
  set super(typographic: false)
  set sub(typographic: false)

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
  show math.equation.where(block: true): set par(leading: 0.3em)
  // Without this, the number stands a little higher than the equation.
  show math.equation.where(block: true): set text(top-edge: "cap-height", bottom-edge: "baseline")
  show regex("\S{30,}"): it => breakable(it.text)

  show raw: set text(font: "DejaVu Sans Mono", size: em(l.codeSize))
  show link: it => if type(it.dest) == str { text(fill: rgb("#1d4f7c"), it) } else { it }

  show figure: set block(above: em(l.blockGap + 0.3), below: em(l.blockGap + 0.3))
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
  show footnote.entry: set par.line(numbering: none)
  show footnote.entry: set par(leading: leading(1.3), justify: false)

  body
}
