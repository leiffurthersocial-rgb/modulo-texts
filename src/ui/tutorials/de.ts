import type { Topic } from './index';

export const de: Topic[] = [
  ['So funktioniert alles', `
Du schreibst den Text und sagst, was jeder Teil ist: eine Überschrift, eine Formel, eine Abbildung. Um das Aussehen kümmert sich Modulo Texts. Schrift, Abstände, Seitenumbrüche und alle Nummern entstehen von selbst.

1. Wähle in deinen Dokumenten ein Format, zum Beispiel [[Paper]].
1. Schreib den Titel, drücke Enter und schreib weiter. Jede neue Zeile sagt dir, was dort hingehört.
1. Öffne die [[Preview]], um die fertigen Seiten zu sehen. Sie folgen deinem Cursor, und ein Tipp auf eine Seite bringt dich im Text dorthin.
1. Drücke **PDF**, um das Dokument zu teilen oder herunterzuladen.

Mit drei Tasten erreichst du fast alles. \`/\` fügt etwas ein, \`@\` verweist auf etwas, und {{palette}} findet jede Aktion nach ihrem Namen.`],
  ['Überschriften und andere Stile', `
Öffne das Menü [[Style]] in der Werkzeugleiste oder beginne eine Zeile mit einem dieser Zeichen und der Leertaste:

: \`#\` \`##\` \`###\` | Überschriften in drei Größen
: \`-\` oder \`1.\` | Eine Liste. Tab rückt eine Zeile weiter ein
: \`>\` | Ein Zitat
: \`\`\` \`\`\` \`\`\` | Ein Codeblock

Um den Stil später zu ändern, setze den Cursor in die Zeile und wähle einen anderen. Sind mehrere Zeilen ausgewählt, ändern sich alle. Die Listentaste oben links zeigt alle Überschriften und bringt dich hin.

Nummern bekommen die Überschriften, wenn du das in den [[Settings]] unter [[Look]] einschaltest. Für eine ohne Nummer, etwa die Danksagung, wähle im Menü **Aa** [[Heading without a number]].`],
  ['Absätze und Einzüge', `
Enter beginnt einen neuen Absatz. Mit {{Shift-Enter}} bekommst du eine neue Zeile im selben Absatz.

Tab am Anfang eines Absatzes rückt die erste Zeile ein, wie in einem Roman. Noch einmal Tab oder die Rücktaste nimmt den Einzug zurück. Für alle Absätze auf einmal gibt es in den [[Settings]] unter [[Look]] die Wahl [[New paragraphs]]: [[Gap]] lässt etwas Platz dazwischen, [[Indent]] rückt die ersten Zeilen ein.`],
  ['Fett, kursiv und Links', `
Wähle ein paar Wörter aus. Darunter erscheint eine kleine Leiste mit fett, kursiv, Code, Link und Formel. Es geht auch mit {{bold}} und {{italic}}, oder du tippst \`**fett**\` und \`*kursiv*\`.

Unterstrichen, Kapitälchen, hoch- und tiefgestellt findest du im Menü **Aa**. Dort ist auch [[Clear formatting]], das alles wieder entfernt.`],
  ['Codeblöcke, und wie du wieder herauskommst', `
Beginne eine Zeile mit \`\`\` \`\`\` \`\`\` und der Leertaste. Enter macht eine neue Zeile im Block. Um darunter weiterzuschreiben, hast du drei Möglichkeiten:

- Drücke am Ende des Codes dreimal Enter.
- Drücke {{Mod-Enter}}.
- Tippe auf [[Continue below]] an der Ecke des Blocks.

Soll nur ein Teil des Blocks zu Text werden, wähle diese Zeilen aus und dann den Stil [[Body]]. Der Rest bleibt Code. Ohne Auswahl ändert sich nur die Zeile mit dem Cursor.`],
  ['Formeln', `
In einem Satz tippst du \`$x^2$\` oder drückst {{formula}}. Für eine Gleichung in einer eigenen Zeile tippst du \`$$\` und die Leertaste oder drückst {{equation}}.

Das Ergebnis siehst du schon beim Tippen. Schreib es einfach, etwa \`sqrt(a/b)\`, oder in LaTeX. Nach einem Backslash und ein paar Buchstaben kommen Vorschläge: \`\\fra\` bietet einen Bruch an. Tab springt zur nächsten Lücke. Die Tasten unter dem Feld haben die häufigsten Zeichen.

: \`\\frac{a}{b}\` | Bruch
: \`x_{i}\` \`x^{2}\` | Tief und hoch
: \`\\sqrt{x}\` | Wurzel
: \`\\sum_{i=1}^{n}\` | Summe mit Grenzen
: \`\\alpha\` \`\\to\` | Griechische Buchstaben und Pfeile

Enter schließt die Formel ab. Klicke sie an, um sie wieder zu ändern.`],
  ['Abbildungen und Tabellen', `
Zieh ein Bild herein, füge es ein oder wähle [[Insert]] und dann [[Figure]]. Schreib die Beschriftung direkt darunter, ohne „Abbildung 1“: Die Nummer kommt von selbst.

Tippe auf das Bild, um die Größe zu ändern, es zu ersetzen oder es für Menschen zu beschreiben, die es nicht sehen können.

In einer Tabelle geht Tab zur nächsten Zelle und fügt am Ende eine Zeile hinzu. Die Leiste, die dabei oben erscheint, fügt Zeilen und Spalten hinzu und verschiebt oder löscht die mit dem Cursor, jeweils mit einem Tippen. Ihre Knöpfe zum Ausrichten ändern die ganze Spalte, wie man es für Zahlen braucht, oder nur die ausgewählten Zellen. {{Mod-Enter}} fügt darunter eine Zeile hinzu. Weitere Arten zu verbinden und die Kopfzeile stehen im Menü [[Table]]. Du kannst auch Zellen aus Excel oder Numbers einfügen.`],
  ['Auf Abbildungen, Gleichungen und Abschnitte verweisen', `
Tippe nie selbst „Abbildung 2“. Tippe \`@\` und einen Teil der Beschriftung, dann Enter. Der Verweis behält die richtige Nummer, egal was du verschiebst, einfügst oder löschst. Im PDF ist er ein Link.

Tippe auf einen Verweis, um zu seinem Ziel zu springen, nur die Nummer zu zeigen oder ein anderes Ziel zu wählen.`],
  ['Fußnoten', `
Drücke {{footnote}} oder tippe \`/fußnote\`. Schreib in das kleine Fenster und drücke Escape, wenn du fertig bist. Im PDF steht die Fußnote unten auf ihrer Seite.`],
  ['Quellen und Zitate', `
Öffne [[Insert]], dann [[Sources and citations]]. Füge die DOI eines Artikels ein oder eine Adresse, die sie enthält, und die Angaben werden ausgefüllt. Dafür braucht es Internet, und es wird nur die DOI an Crossref gesendet. Du kannst auch BibTeX aus Zotero oder Google Scholar einfügen oder eine Quelle selbst eintippen.

Zum Zitieren tippst du \`@\` und den Namen. Tippe auf ein Zitat, um eine Seite anzugeben oder den Namen in den Satz einzubauen. Füge das [[List of sources]] dort ein, wo du es haben willst. Es enthält nur, was du zitierst, in der richtigen Reihenfolge. Ob Nummern oder Autor und Jahr, wählst du in den [[Settings]] unter [[Writing]].`],
  ['Einen Text von anderswo mitbringen', `
**Aus Word, Pages oder von einer Website:** alles auswählen, kopieren und hier einfügen. Überschriften, Listen, Tabellen und Formeln bleiben, was sie sind. Bilder kommen nicht mit. Kopiere sie einzeln.

**LaTeX und Markdown:** Füge den Quelltext ein oder öffne die Datei mit [[Open a file]]. Was nicht übernommen werden konnte, steht beim Öffnen in einer Liste.`],
  ['Das Aussehen ändern', `
In den [[Settings]] unter [[Look]] macht ein Tippen aus demselben Text einen zweispaltigen Zeitschriftenartikel, ein Manuskript mit doppeltem Abstand und Zeilennummern für Gutachten, einen Bericht oder eine Abschlussarbeit mit Titelseite.

Darunter änderst du Schrift, Größe und Abstände. Papier, Ränder und Spalten sind unter [[Page]]. Öffne daneben die Vorschau, um die fertigen Seiten zu sehen.`],
  ['Sprachen', `
In den [[Settings]] unter [[Writing]] gibt es zwei Sprachen. Die **des Dokuments** bestimmt Wörter wie „Abbildung“, die Anführungszeichen und die Silbentrennung. Die **der App** ist die der Menüs. Beide dürfen verschieden sein. Du kannst also einen englischen Artikel mit deutschen Menüs schreiben.`],
  ['Vor der Abgabe', `
Wähle [[Check the document]] im Menü [[More]]. Gefunden werden Verweise ins Leere, Quellen, die du nie zitierst, Abbildungen, die du nie erwähnst, fehlende Beschriftungen, doppelte Wörter und vergessene TODOs. Tippe auf einen Punkt, um hinzuspringen. Die Liste wird kürzer, während du aufräumst.`],
  ['Speichern, Dateien und frühere Versionen', `
Alles wird beim Tippen auf diesem Gerät gespeichert. Es gibt kein Konto, und niemand sonst sieht deinen Text.

Das heißt auch, dass es anderswo keine Kopie gibt. Drücke {{save}}, um eine **.modulo**-Datei zu speichern, zum Beispiel in iCloud Drive, und öffne sie auf einem anderen Gerät mit [[Open a file]]. Darin liegt neben deinen Bildern ein einfacher Text, den du auch ohne Modulo Texts noch lesen könntest. LaTeX und Markdown findest du im Menü [[More]].

[[Earlier versions]] holt einen früheren Stand zurück oder öffnet ihn als Kopie. Beim Schreiben wird etwa alle zehn Minuten eine Version gespeichert. Um etwas auszuprobieren, kannst du in der Liste der Dokumente auf [[Duplicate]] tippen.

**Auf dem Laptop** kannst du Modulo Texts als App installieren. In Chrome und Edge geht das mit dem Knopf auf der Startseite oder in der Adresszeile, in Safari mit **Ablage** und **Zum Dock hinzufügen**. Dann läuft es ohne Internet in einem eigenen Fenster.

**Auf dem iPad** tippst du auf „Teilen“ und **Zum Home-Bildschirm**. Safari löscht die Daten einer Website vielleicht nach einer Woche ohne Besuch, die einer App auf dem Home-Bildschirm nicht. Die App ist am Anfang leer. Bring deine Dokumente deshalb als Dateien mit.`],
  ['Arbeiten ohne Maus', `
{{shortcuts}} zeigt alle Tastenkürzel. Diese lohnt es sich zu merken:

: {{palette}} | [[Find an action]]
: {{preview}} | [[Page preview]]
: {{export}} | [[Export PDF]]
: {{heading1}} | [[Heading 1]]
: {{body}} | [[Body]]
: {{find}} | [[Find and replace]]
: {{undo}} | [[Undo]]
: {{toolbar}} | [[Go to the toolbar]]

Lässt deine Tastatur eines nicht durch, findet {{palette}} dieselbe Aktion nach ihrem Namen.`],
];
