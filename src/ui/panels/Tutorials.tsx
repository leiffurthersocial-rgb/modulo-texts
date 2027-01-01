import type { ReactNode } from 'react';
import { actionById, keysOf, showKeys } from '../actions';

/** The shortcut of an action, as it is on this device. */
const Keys = ({ of }: { of: string }) => <kbd>{showKeys(keysOf(actionById(of))[0]!)}</kbd>;
/** Something to type exactly like this. */
const Typed = ({ children }: { children: ReactNode }) => <code>{children}</code>;

interface Topic {
  title: string;
  content: ReactNode;
}

const TOPICS: Topic[] = [
  {
    title: 'How it all works',
    content: (
      <>
        <p>You write the text and say what each part is: a heading, a formula, a figure. Modulo Texts takes care of how it looks. Fonts, spacing, page breaks and every number are made for you.</p>
        <ol>
          <li>In your documents, choose a format such as <b>Paper</b>.</li>
          <li>Write the title, press Return and go on. Each new line says what belongs there.</li>
          <li>Open <b>Preview</b> to see the finished pages.</li>
          <li>Press <b>PDF</b> to share or download it.</li>
        </ol>
        <p>Three keys reach almost everything. <Typed>/</Typed> inserts something, <Typed>@</Typed> refers to something, and <Keys of="palette" /> finds any action by its name.</p>
      </>
    ),
  },
  {
    title: 'Headings and other styles',
    content: (
      <>
        <p>Open the <b>Style</b> menu in the toolbar, or start a line with one of these and a space:</p>
        <dl>
          <div><dt><Typed>#</Typed> <Typed>##</Typed> <Typed>###</Typed></dt><dd>Headings in three sizes</dd></div>
          <div><dt><Typed>-</Typed> or <Typed>1.</Typed></dt><dd>A list. Tab moves a line further in</dd></div>
          <div><dt><Typed>&gt;</Typed></dt><dd>A quote</dd></div>
          <div><dt><Typed>```</Typed></dt><dd>A code box</dd></div>
        </dl>
        <p>To change the style later, put the cursor into the line and choose another one. If you select several lines, all of them change. The list button at the top left shows all headings and takes you to them.</p>
      </>
    ),
  },
  {
    title: 'Bold, italic and links',
    content: (
      <>
        <p>Select some words. A small bar appears next to them with bold, italic, code, link and formula. You can also use <Keys of="bold" /> and <Keys of="italic" />, or type <Typed>**bold**</Typed> and <Typed>*italic*</Typed>.</p>
        <p>Underline, small caps, superscript and subscript are in the <b>Aa</b> menu. <b>Clear formatting</b> is there too and removes all of it.</p>
      </>
    ),
  },
  {
    title: 'Code boxes, and how to get out of them',
    content: (
      <>
        <p>Start a line with <Typed>```</Typed> and a space. Return makes a new line inside the box. To go on below it, do any of these:</p>
        <ul>
          <li>press Return three times at the end of the code;</li>
          <li>press <kbd>{showKeys('Mod-Enter')}</kbd>;</li>
          <li>tap <b>Continue below</b> at the corner of the box.</li>
        </ul>
        <p>To turn only part of a box into text, select those lines and choose <b>Body</b>. The rest stays code. Without a selection, only the line with the cursor changes.</p>
      </>
    ),
  },
  {
    title: 'Formulas',
    content: (
      <>
        <p>In a sentence, type <Typed>$x^2$</Typed> or press <Keys of="formula" />. For an equation on its own line, type <Typed>$$</Typed> and a space, or press <Keys of="equation" />.</p>
        <p>Formulas are written in LaTeX, and you see the result while you type. Type a backslash and a few letters for suggestions: <Typed>\fra</Typed> offers a fraction. Tab jumps to the next gap. The buttons below the field have the most common signs.</p>
        <dl>
          <div><dt><Typed>{'\\frac{a}{b}'}</Typed></dt><dd>Fraction</dd></div>
          <div><dt><Typed>{'x_{i}'}</Typed> <Typed>{'x^{2}'}</Typed></dt><dd>Low and high</dd></div>
          <div><dt><Typed>{'\\sqrt{x}'}</Typed></dt><dd>Root</dd></div>
          <div><dt><Typed>{'\\sum_{i=1}^{n}'}</Typed></dt><dd>Sum with limits</dd></div>
          <div><dt><Typed>\alpha</Typed> <Typed>\to</Typed></dt><dd>Greek letters and arrows</dd></div>
        </dl>
        <p>Return finishes the formula. Click it to change it again.</p>
      </>
    ),
  },
  {
    title: 'Figures and tables',
    content: (
      <>
        <p>Drop or paste a picture, or choose <b>Insert</b> and then <b>Figure</b>. Write the caption right below it. The number is added for you.</p>
        <p>While the figure is selected, its own menu in the toolbar sets the size and a description for people who can’t see it.</p>
        <p>In a table, Tab goes to the next cell and adds a row at the end. The <b>Table</b> menu adds, removes and merges cells and aligns numbers to the right.</p>
      </>
    ),
  },
  {
    title: 'Referring to figures, equations and sections',
    content: (
      <>
        <p>Never type “Figure 2” yourself. Type <Typed>@</Typed> and a part of the caption, then press Return. The reference keeps the right number, whatever you move, add or delete, and it is a link in the PDF.</p>
      </>
    ),
  },
  {
    title: 'Footnotes',
    content: <p>Press <Keys of="footnote" /> or type <Typed>/footnote</Typed>. Write in the small window and press Escape when you are done. In the PDF, the note stands at the bottom of its page.</p>,
  },
  {
    title: 'Sources and citations',
    content: (
      <>
        <p>Open <b>Insert</b>, then <b>Sources and citations</b>. Paste the DOI of an article, or an address that contains it, and the details are filled in. This needs the internet and sends only the DOI, to Crossref. You can also paste BibTeX from Zotero or Google Scholar.</p>
        <p>To cite, type <Typed>@</Typed> and the author’s name. Insert the <b>List of sources</b> where you want it. It only contains what you cite, in the right order. Numbers or author and year: choose in <b>Settings</b> under <b>Writing</b>.</p>
      </>
    ),
  },
  {
    title: 'Changing how it looks',
    content: (
      <>
        <p>In <b>Settings</b>, under <b>Look</b>, one tap turns the same text into a two-column journal article, a manuscript with double spacing and line numbers for reviewers, a report or a thesis with a title page.</p>
        <p>Below that you can change the font, size and spacing. Paper, margins and columns are under <b>Page</b>. Open the preview beside it to see the finished pages.</p>
      </>
    ),
  },
  {
    title: 'Before you hand it in',
    content: <p>Choose <b>Check the document</b> in the <b>More</b> menu. It finds references that lead nowhere, sources you never cite, figures you never mention, missing captions, doubled words and forgotten TODOs. Tap one to go there. The list gets shorter as you fix things.</p>,
  },
  {
    title: 'Saving, files and earlier versions',
    content: (
      <>
        <p>Everything is saved on this device while you type. There is no account, and nobody else sees your text.</p>
        <p>That also means there is no copy elsewhere. Press <Keys of="save" /> to save a <b>.modulo</b> file, for example to iCloud Drive, and open it on another device with <b>Open a file</b>. LaTeX and Markdown are in the <b>More</b> menu.</p>
        <p><b>Earlier versions</b> brings back how the text was before. A version is kept about every ten minutes while you write.</p>
        <p><b>On an iPad,</b> tap Share and <b>Add to Home Screen</b>. Safari may delete a website’s data after a week without a visit, but not that of an app on the Home Screen. The app starts empty, so bring your documents over as files.</p>
      </>
    ),
  },
  {
    title: 'Working without a mouse',
    content: (
      <>
        <p><Keys of="shortcuts" /> shows all shortcuts. These are worth remembering:</p>
        <dl>
          {['palette', 'preview', 'export', 'heading1', 'body', 'undo', 'toolbar'].map((id) => <div key={id}><dt><Keys of={id} /></dt><dd>{actionById(id).name}</dd></div>)}
        </dl>
        <p>If your keyboard doesn’t let one through, <Keys of="palette" /> finds the same action by its name.</p>
      </>
    ),
  },
];

export function Tutorials() {
  return (
    <div className="tutorials">
      {TOPICS.map(({ title, content }, i) => (
        <details key={title} name="tutorial" open={i === 0}>
          <summary>{title}</summary>
          <div>{content}</div>
        </details>
      ))}
    </div>
  );
}
