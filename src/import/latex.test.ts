import { describe, expect, test } from 'vitest';
import { kindOfText, latexToText } from './latex';
import { readText } from './text';

const read = (latex: string) => {
  const { document, notes } = readText(latexToText(latex));
  return { blocks: document.body.children.map(String), document, notes };
};

describe('LaTeX becomes a document', () => {
  test('sections, emphasis, formulas and references', () => {
    const { document: { body } } = read(String.raw`
\section{Introduction}\label{sec:intro}
We write \emph{stress} and \textbf{force} for $\sigma$ and $F_{max}$. % a remark
It was 50\,\% of 3 \& 4, see Eq.~\eqref{eq:x} and \ref{sec:intro}.

\begin{align}
a &= b \\
c &= d \label{eq:x}
\end{align}
where $a$ is GOOD.
\subsection*{Details}
Done --- or not.`.replace('GOOD', "``good''"));
    expect(body.children.map((node) => node.type.name)).toEqual(['heading', 'paragraph', 'math_block', 'paragraph', 'heading', 'paragraph']);
    expect(body.child(0).attrs).toMatchObject({ id: 'sec:intro', level: 1 });
    expect(body.child(1).textContent).not.toMatch(/remark|\\/);
    const marks = body.child(1).children.flatMap((node) => node.marks.map((mark) => `${mark.type.name}: ${node.text}`));
    expect(marks).toEqual(['italic: stress', 'bold: force']);
    const refs = body.child(1).children.filter((node) => node.type.name === 'cross_ref').map((node) => node.attrs);
    expect(refs).toEqual([{ target: 'eq:x', form: 'number' }, { target: 'sec:intro', form: 'number' }]);
    expect(body.child(2).attrs.latex).toBe('\\begin{align}\na &= b \\\\\nc &= d \n\\end{align}');
    expect(body.child(3).textContent).toContain('“good”');
    expect(body.child(5).textContent).toBe('Done — or not.');
  });
  test('lists, also inside each other', () => {
    const { blocks } = read(String.raw`\begin{itemize}
  \item One
  \item Two
  \begin{enumerate}
    \item Inner
  \end{enumerate}
\end{itemize}`);
    expect(blocks).toEqual(['bullet_list(list_item(paragraph("One")), list_item(paragraph("Two"), ordered_list(list_item(paragraph("Inner")))))']);
  });
  test('a table with its caption', () => {
    const { document: { body }, notes } = read(String.raw`\begin{table}[ht]
\centering
\caption{Results of \emph{all} runs}
\label{tab:r}
\begin{tabular}{l|cr}
\hline
Name & Time & 50\% \\ \hline
A \& B & $x_1$ & 2 \\
\multicolumn{2}{c}{both} & 3 \\
\end{tabular}
\end{table}`);
    expect(notes).toEqual([]);
    expect(body.child(0).type.name).toBe('table_figure');
    expect(body.child(0).attrs.id).toBe('tab:r');
    expect(body.child(0).firstChild!.textContent).toBe('Results of all runs');
    expect(body.child(0).child(1).children.map((row) => row.children.map((cell) => cell.textContent))).toEqual([['Name', 'Time', '50%'], ['A & B', '', '2'], ['both', '', '3']]);
  });
  test('figures, code, quotes, links and notes', () => {
    const { document: { body } } = read(String.raw`\begin{figure}
\includegraphics[width=\textwidth]{plots/a.pdf}
\caption{The setup}\label{fig:a}
\end{figure}

\begin{verbatim}
x = 1 % not a remark
\end{verbatim}

\begin{quote}
So it goes.
\end{quote}

See \url{https://example.org/a_b} and \href{https://example.org}{this}\footnote{A note with $x$.}.`);
    expect(body.children.map((node) => node.type.name)).toEqual(['figure', 'code_block', 'quote', 'paragraph']);
    expect(body.child(1).textContent).toBe('x = 1 % not a remark');
    expect(body.child(3).textContent).toContain('https://example.org/a_b');
    expect(body.child(3).children.some((node) => node.type.name === 'footnote')).toBe(true);
  });
  test('a whole file, with its title and citations', () => {
    const { document: { body } } = read(String.raw`\documentclass{article}
\usepackage{amsmath}
\title{On: things}
\author{A. One \and B. Two}
\date{\today}
\begin{document}
\maketitle
\begin{abstract}
In short.
\end{abstract}
\section{One}
As shown \cite{a,b}.
\bibliographystyle{plain}
\bibliography{refs}
\end{document}`);
    expect(body.children.map((node) => node.type.name)).toEqual(['title', 'authors', 'abstract', 'heading', 'paragraph', 'bibliography']);
    expect(body.child(0).textContent).toBe('On: things');
    expect(body.child(1).textContent).toBe('A. One, B. Two');
  });
  test('accents, and commands nobody knows stay readable', () => {
    const { document: { body } } = read(String.raw`\section{X}
Schr\"odinger and Ampl\`ere use \foo{bar} here.`);
    expect(body.child(1).textContent).toBe('Schrödinger and Amplère use \\foo{bar} here.');
  });
});

test('line breaks, theorems and addresses with a percent sign', () => {
  const { document: { body } } = read(String.raw`\section{X}
One.\\ Two\ three.
\begin{theorem}[Noether] So \emph{it} is. \end{theorem}
See \url{https://a.org/%7E} now.`);
  expect(body.child(1).children.map((node) => node.text ?? node.type.name)).toEqual(['One.', 'hard_break', 'Two three.']);
  expect(body.child(2).textContent).toBe('Theorem (Noether). So it is.');
  expect(body.child(3).child(1).marks[0]!.attrs.href).toBe('https://a.org/%7E');
});

describe('what a pasted text is', () => {
  test.each([
    ['latex', '\\section{A}\nText'], ['latex', 'Let $x^2$ be \\emph{real}'], ['latex', '\\begin{align}a\\end{align}'],
    ['markdown', '# Title\n\nText'], ['markdown', '| a | b |\n|---|---|\n| 1 | 2 |'], ['markdown', 'It is **bold** and $x^2$.'], ['markdown', 'With $\\alpha$ only'],
    ['table', 'a\tb\n1\t2'], ['table', 'a\tb\tc\n1\t\t2\n'],
    [null, 'Just a text.\nAnd more.'], [null, 'It costs $5 and $6 each'], [null, 'a\tb'], [null, 'C:\\section'], [null, '#hashtag'], [null, 'x = a_b * c_d ** 2 ** 3'], [null, 'a\tb\nc'],
  ])('%s: %j', (kind, text) => expect(kindOfText(text)).toBe(kind));
});

test('a second abstract stays in the text, and thanks leave the title', () => {
  const { document: { body } } = read(String.raw`\documentclass{article}
\title{Clocks\thanks{Funded by X}}
\begin{document}\maketitle
\begin{abstract}English one.\end{abstract}
\begin{abstract}Deutsch zwei.\end{abstract}
\section{One}
Text
\end{document}`);
  expect(body.children.slice(0, 2).map((node) => `${node.type.name}: ${node.textContent}`)).toEqual(['title: Clocks', 'abstract: English one.Deutsch zwei.']);
});

describe('French and German sources', () => {
  const PREAMBLE = '\\documentclass{article}\n\\usepackage[french]{babel}\n\\begin{document}\n';
  const open = (latex: string) => {
    const notes: string[] = [];
    const result = readText(latexToText(latex, (note) => notes.push(note)));
    return { ...result, notes: [...notes, ...result.notes] };
  };
  test('the language, and sections without a title', () => {
    const { document } = open(`${PREAMBLE}\\section{Méthode}\nIl fait \\og beau\\fg{} et \`\`chaud''.\n\\end{document}`);
    expect(document.settings.language).toBe('fr');
    expect(document.body.children.map(String)).toEqual(['heading("Méthode")', 'paragraph("Il fait «\u00a0beau\u00a0» et «\u00a0chaud\u00a0».")']);
    expect(open(PREAMBLE.replace('french', 'english,ngerman')).document.settings.language).toBe('de-DE');
  });
  test('numbers with units', () => {
    const { document: { body }, notes } = open(String.raw`\documentclass{article}\begin{document}
À \SI{28}{\celsius}, \num{1.5e-3}, \ang{45} et \qty{3}{\micro\mole\per\litre\per\second}; \SI{5}{m/s}, \SIrange{2}{4}{\kilo\metre\squared}, $v = \SI{3}{\metre\per\second}$.
\end{document}`);
    expect(body.textContent).toBe('À 28\u202f°C, 1.5\u202f×\u202f10−3, 45° et 3\u202fµmol\u202fL−1\u202fs−1; 5\u202fm/s, 2–4\u202fkm2, .');
    expect(body.firstChild!.children.filter((node) => node.marks.some((mark) => mark.type.name === 'superscript')).map((node) => node.text)).toEqual(['−3', '−1', '−1', '2']);
    expect(body.firstChild!.children.find((node) => node.type.name === 'math_inline')!.attrs.latex).toBe('v = 3\\,\\mathrm{m\\,s^{-1}}');
    expect(notes).toEqual([]);
  });
  test('what stays as it was is said', () => {
    const { document: { body }, notes } = open(String.raw`\documentclass{article}\begin{document}
\input{methods}
The \foo{bar} and \baz.
\begin{figure}\begin{tikzpicture}\draw (0,0);\end{tikzpicture}\caption{A drawing}\end{figure}
\end{document}`);
    expect(body.children.map((node) => node.type.name)).toEqual(['paragraph', 'figure']);
    expect(body.lastChild!.textContent).toBe('A drawing');
    expect(notes.join(' ')).toMatch(/methods/);
    expect(notes.join(' ')).toMatch(/\\foo, \\baz/);
  });
});
