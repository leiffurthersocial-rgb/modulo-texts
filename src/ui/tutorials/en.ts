import type { Topic } from './index';

export const en: Topic[] = [
  ['How it all works', `
You write the text and say what each part is: a heading, a formula, a figure. Modulo Texts takes care of how it looks. Fonts, spacing, page breaks and every number are made for you.

1. In your documents, choose a format such as [[Paper]].
1. Write the title, press Return and go on. Each new line says what belongs there.
1. Open [[Preview]] to see the finished pages. They follow your cursor, and a tap on a page takes you to that place in the text.
1. Press **PDF** to share or download it.

Three keys reach almost everything. \`/\` inserts something, \`@\` refers to something, and {{palette}} finds any action by its name.`],
  ['Headings and other styles', `
Open the [[Style]] menu in the toolbar, or start a line with one of these and a space:

: \`#\` \`##\` \`###\` | Headings in three sizes
: \`-\` or \`1.\` | A list. Tab moves a line further in
: \`>\` | A quote
: \`\`\` \`\`\` \`\`\` | A code box

To change the style later, put the cursor into the line and choose another one. If you select several lines, all of them change. The list button at the top left shows all headings and takes you to them.

Headings are numbered if you switch that on in [[Settings]] under [[Look]]. For one without a number, such as the acknowledgements, choose [[Heading without a number]] in the **Aa** menu.`],
  ['Paragraphs and indents', `
Return starts a new paragraph. Press {{Shift-Enter}} for a new line in the same one.

Tab at the start of a paragraph moves its first line in, as in a novel. Tab again or Backspace moves it back. To change all paragraphs at once, use [[New paragraphs]] in [[Settings]] under [[Look]]: [[Gap]] leaves some space between them, [[Indent]] moves the first lines in.`],
  ['Bold, italic and links', `
Select some words. A small bar appears below them with bold, italic, code, link and formula. You can also use {{bold}} and {{italic}}, or type \`**bold**\` and \`*italic*\`.

Underline, small caps, superscript and subscript are in the **Aa** menu. [[Clear formatting]] is there too and removes all of it.`],
  ['Code boxes, and how to get out of them', `
Start a line with \`\`\` \`\`\` \`\`\` and a space. Return makes a new line inside the box. To go on below it, do any of these:

- press Return three times at the end of the code;
- press {{Mod-Enter}};
- tap [[Continue below]] at the corner of the box.

To turn only part of a box into text, select those lines and choose [[Body]]. The rest stays code. Without a selection, only the line with the cursor changes.`],
  ['Formulas', `
In a sentence, type \`$x^2$\` or press {{formula}}. For an equation on its own line, type \`$$\` and a space, or press {{equation}}.

You see the result while you type. Write it the easy way, such as \`sqrt(a/b)\`, or in LaTeX. A backslash and a few letters bring suggestions: \`\\fra\` offers a fraction. Tab jumps to the next gap. The buttons below the field have the most common signs.

: \`\\frac{a}{b}\` | Fraction
: \`x_{i}\` \`x^{2}\` | Low and high
: \`\\sqrt{x}\` | Root
: \`\\sum_{i=1}^{n}\` | Sum with limits
: \`\\alpha\` \`\\to\` | Greek letters and arrows

Return finishes the formula. Click it to change it again.`],
  ['Figures and tables', `
Drop or paste a picture, or choose [[Insert]] and then [[Figure]]. Write the caption right below it, without “Figure 1”: the number is added for you.

Tap the picture to change its size, replace it, or describe it for people who can’t see it.

In a table, Tab goes to the next cell and adds a row at the end. The bar that appears below the toolbar adds, moves and deletes the row or column with the cursor, one tap each. Its align buttons change the whole column, which is what you want for numbers, or only the cells you selected. {{Mod-Enter}} adds a row below. More ways to merge, and the header row, are in the [[Table]] menu. You can also paste cells from Excel or Numbers.`],
  ['Referring to figures, equations and sections', `
Never type “Figure 2” yourself. Type \`@\` and a part of the caption, then press Return. The reference keeps the right number, whatever you move, add or delete, and it is a link in the PDF.

Tap a reference to go to its place, to show only the number, or to point it somewhere else.`],
  ['Footnotes', `
Press {{footnote}} or type \`/footnote\`. Write in the small window and press Escape when you are done. In the PDF, the note stands at the bottom of its page.`],
  ['Sources and citations', `
Open [[Insert]], then [[Sources and citations]]. Paste the DOI of an article, or an address that contains it, and the details are filled in. This needs the internet and sends only the DOI, to Crossref. You can also paste BibTeX from Zotero or Google Scholar, or type a source in yourself.

To cite, type \`@\` and the author’s name. Tap a citation to add a page or to use the author’s name as part of the sentence. Insert the [[List of sources]] where you want it. It only contains what you cite, in the right order. Numbers or author and year: choose in [[Settings]] under [[Writing]].`],
  ['Bringing in a text from elsewhere', `
**From Word, Pages or a website:** select everything, copy it, and paste it here. Headings, lists, tables and formulas stay what they are. Pictures don’t come along, so copy each one on its own.

**LaTeX and Markdown:** paste the source, or open the file with [[Open a file]]. Anything that could not be taken over is listed when the document opens.`],
  ['Changing how it looks', `
In [[Settings]], under [[Look]], one tap turns the same text into a two-column journal article, a manuscript with double spacing and line numbers for reviewers, a report or a thesis with a title page.

Below that you can change the font, size and spacing. Paper, margins and columns are under [[Page]]. Open the preview beside it to see the finished pages.`],
  ['Languages', `
Under [[Writing]] in [[Settings]] there are two languages. The one **of the document** decides on words such as “Figure”, the quotation marks and how words are divided. The one **of the app** is that of the menus. They can differ, so you can write a French paper with English menus.`],
  ['Before you hand it in', `
Choose [[Check the document]] in the [[More]] menu. It finds references that lead nowhere, sources you never cite, figures you never mention, missing captions, doubled words and forgotten TODOs. Tap one to go there. The list gets shorter as you fix things.`],
  ['Saving, files and earlier versions', `
Everything is saved on this device while you type. There is no account, and nobody else sees your text.

That also means there is no copy elsewhere. Press {{save}} to save a **.modulo** file, for example to iCloud Drive, and open it on another device with [[Open a file]]. Inside, next to your pictures, is a plain text you could still read without Modulo Texts. LaTeX and Markdown are in the [[More]] menu.

[[Earlier versions]] brings back how the text was before, or opens it as a copy. A version is kept about every ten minutes while you write. To try something out, [[Duplicate]] a document in the list.

**On a laptop,** you can install Modulo Texts as an app. In Chrome and Edge, use the install button on the start screen or in the address bar. In Safari, choose **File** and **Add to Dock**. It then works without internet in its own window.

**On an iPad,** tap Share and **Add to Home Screen**. Safari may delete a website’s data after a week without a visit, but not that of an app on the Home Screen. The app starts empty, so bring your documents over as files.`],
  ['Working without a mouse', `
{{shortcuts}} shows all shortcuts. These are worth remembering:

: {{palette}} | [[Find an action]]
: {{preview}} | [[Page preview]]
: {{export}} | [[Export PDF]]
: {{heading1}} | [[Heading 1]]
: {{body}} | [[Body]]
: {{find}} | [[Find and replace]]
: {{undo}} | [[Undo]]
: {{toolbar}} | [[Go to the toolbar]]

If your keyboard doesn’t let one through, {{palette}} finds the same action by its name.`],
];
