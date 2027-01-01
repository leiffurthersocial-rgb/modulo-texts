const PROSE =
  'We study the relationship between the observed amplitude and the underlying curvature of the manifold, and show that the office efficiently affords a difficult but flexible estimate under mild assumptions on the data. ';

const SETUP = `#set document(title: "On the Stability of Things")
#set page(paper: "a4", margin: (x: 2.6cm, y: 2.8cm), numbering: "1", header: context {
  if counter(page).get().first() > 1 { smallcaps[On the Stability of Things] }
})
#set text(font: "Libertinus Serif", size: 11pt, lang: "en")
#set par(justify: true, leading: 0.68em)
#set heading(numbering: "1.1")
#set math.equation(numbering: "(1)")
#show math.equation: set text(font: "New Computer Modern Math")
#align(center, text(20pt, weight: "bold")[On the Stability of Things])
#outline()
`;

const section = (i: number) => `
= Section ${i}
${PROSE.repeat(4)}#footnote[Remark ${i}: see also $alpha_${i}$.]

${PROSE.repeat(3)} See @eq${i} and @tab${i}.
$ integral_0^infinity e^(-x^2) dif x = sqrt(pi)/2 + sum_(k=1)^n binom(n, k) (partial^2 f)/(partial x_k^2) mat(a, b; c, d) $ <eq${i}>

== Detail
${PROSE.repeat(5)}
#figure(table(columns: 3, [a], [b], [$x^2$], [1], [2], [3]), caption: [Values ${i}]) <tab${i}>

${PROSE.repeat(5)} where $hat(beta)_${i} = (X^top X)^(-1) X^top y$.
`;

/** A 50+ page scientific document. `edit` changes one paragraph, as typing would. */
export function stressDocument(edit: number): string {
  const sections = Array.from({ length: 48 }, (_, i) => section(i + 1));
  sections[20] += `\nEdit number ${edit}.\n`;
  return SETUP + sections.join('');
}
