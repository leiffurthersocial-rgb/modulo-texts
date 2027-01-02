# The guide to `.modulo` files

A `.modulo` file is one document for [Modulo Texts](../README.md). You can save one from the app, write one in any text editor, or have an AI assistant write one.

- [Two kinds of file](#two-kinds-of-file)
- [Write one yourself](#write-one-yourself)
- [Let an AI write one](#let-an-ai-write-one)
- [Add pictures](#add-pictures)
- [Change a file that the app saved](#change-a-file-that-the-app-saved)
- [If something looks wrong](#if-something-looks-wrong)
- [All the rules](#all-the-rules)

## Two kinds of file

| | Plain text | Zip |
|---|---|---|
| Comes from | You, or an AI assistant | **Save a copy as a file** in the app (⌘S), or your own zip |
| Contains | The text, and nothing else | The text and its pictures |
| Opens in a text editor | Yes | After unpacking |

Both end in `.modulo`, and the app tells them apart by itself. Open either with **Open a file** on the start screen. The app makes its own copy, so your file stays as it is.

## Write one yourself

1. Copy [`examples/starter.modulo`](../examples/starter.modulo), or make an empty text file whose name ends in `.modulo`.
2. Write in it with any plain text editor. On a Mac, choose **Format → Make Plain Text** in TextEdit first.
3. Open the file in the app.

This is the smallest useful document:

````modulo
---
modulo: 1
title: My first document
---

# Introduction

Some text with a formula, $a^2 + b^2 = c^2$.
````

The lines between the two `---` are the header. Below it comes the text, written in Markdown. These are the parts you need most:

| You want | You write |
|---|---|
| A heading | `# Large`, `## Medium`, `### Small` |
| A new paragraph | An empty line |
| Bold, italic | `**bold**`, `*italic*` |
| A list | `- item` or `1. item` |
| A formula in the text | `$x^2$` |
| A footnote | `^[The note.]` right behind the word |
| A table of contents | `[toc]` in a line of its own |

**Never type a number yourself.** Give a thing a name, and the app numbers it:

````modulo
---
modulo: 1
title: Names instead of numbers
---

# Method {#sec-method}

$$
F = ma
$$ {#eq-newton}

Table: What was measured {#tab-results}

| Mass in kg | Force in N |
|:-----------|-----------:|
| 1          |       9.81 |

By @eq-newton, the values in @tab-results follow. Section [-@sec-method] explains why.
````

The last line prints as “By Eq. (1), the values in Table 1 follow. Section 1 explains why.” If you add another table above, the number changes by itself.

The look is set in the header. `template` can be `paper`, `journal` (two columns), `manuscript` (double spacing, line numbers), `report` or `thesis`. `language` can be `en-GB`, `de-DE` or `fr`. You can change both in the app later.

## Let an AI write one

1. Give the assistant the file [`public/modulo-rules.md`](../public/modulo-rules.md). It holds the complete rules, written for this purpose.
2. Say what you want, for example:

   > Follow the attached rules. Write a lab report of about 1,500 words on measuring g with a pendulum, in German, with one table and two equations. Here are my measurements: …

3. Save the answer as a file that ends in `.modulo`. If the answer is a block of text, paste it into a text editor first.
4. Open the file in the app. It lists what needs a look, such as a picture that is still missing.

Check every source and every number that an AI wrote. They can be made up.

To change a document that already exists, give the assistant the rules and the `document.md` from inside your file (see below).

## Add pictures

The easy way: write the text with a stand-in, and add the picture in the app later.

```markdown
![The caption](placeholder){#fig-setup width=70%}
```

Or pack the text and the pictures together:

1. Put the text into a folder as `document.md`, and the pictures next to it:

   ```text
   document.md
   images/setup.png
   ```

2. Write the path of each picture: `![The caption](images/setup.png){#fig-setup}`. PNG, JPEG, SVG, GIF and WebP work.
3. Zip everything, and change the ending from `.zip` to `.modulo`.

## Change a file that the app saved

Such a file is a zip with three parts:

| Part | For |
|---|---|
| `document.json` | The app. It holds the exact document, so leave it alone |
| `document.md` | You. The same document as text, by the rules of this guide |
| `assets/` | The pictures |

1. Change the ending from `.modulo` to `.zip` and unpack it.
2. Change `document.md`, and nothing else. Keep the names in braces, such as `{#fig-setup}`, and the paths of the pictures.
3. Zip the three parts again and change the ending back to `.modulo`.

The app notices that the text was changed and uses it.

## If something looks wrong

| What you see | Why |
|---|---|
| “This is not a Modulo file” | The file is a Word document, a PDF or something else. Copy the text from Word and paste it into a new document |
| `**` or `$` appear in the text | One of them isn't closed, or there is a space just inside the dollar signs |
| A reference prints as “??” | The name behind `@` has no matching `{#name}` |
| A frame instead of a picture | The path doesn't match a picture in the zip. Choose the picture in the app |
| A formula appears as code | It uses a command the app doesn't know, such as `\ce` or `\SI`. Units work as `9.81\,\mathrm{m/s^2}` |

Small mistakes never stop a file from opening. The app opens what it can and lists the rest.

## All the rules

[`public/modulo-rules.md`](../public/modulo-rules.md) has everything: all header lines, text, formulas, names, tables, figures and sources. It is written for AI assistants, but works just as well as a reference.
