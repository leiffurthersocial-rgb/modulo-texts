import type { Topic } from './index';

export const fr: Topic[] = [
  ['Comment tout fonctionne', `
Vous écrivez le texte et indiquez ce qu’est chaque partie : un titre, une formule, une figure. Modulo Texts s’occupe de l’apparence. Polices, espacements, sauts de page et numéros se font tout seuls.

1. Dans vos documents, choisissez un format, par exemple [[Paper]].
1. Écrivez le titre, appuyez sur Entrée et continuez. Chaque nouvelle ligne indique ce qui y va.
1. Ouvrez l’[[Preview]] pour voir les pages finies. Elles suivent votre curseur, et toucher une page vous mène à cet endroit du texte.
1. Appuyez sur **PDF** pour partager ou télécharger le document.

Trois touches mènent à presque tout. \`/\` insère quelque chose, \`@\` renvoie à quelque chose, et {{palette}} trouve n’importe quelle action par son nom.`],
  ['Titres et autres styles', `
Ouvrez le menu [[Style]] dans la barre d’outils, ou commencez une ligne par l’un de ces signes et une espace :

: \`#\` \`##\` \`###\` | Des titres en trois tailles
: \`-\` ou \`1.\` | Une liste. Tab décale une ligne vers l’intérieur
: \`>\` | Une citation
: \`\`\` \`\`\` \`\`\` | Un bloc de code

Pour changer de style plus tard, placez le curseur dans la ligne et choisissez-en un autre. Si plusieurs lignes sont sélectionnées, toutes changent. Le bouton de liste en haut à gauche montre tous les titres et vous y mène.

Les titres sont numérotés si vous l’activez dans les [[Settings]], sous [[Look]]. Pour un titre sans numéro, comme les remerciements, choisissez [[Heading without a number]] dans le menu **Aa**.`],
  ['Paragraphes et retraits', `
Entrée commence un nouveau paragraphe. {{Shift-Enter}} donne une nouvelle ligne dans le même paragraphe.

Tab au début d’un paragraphe met sa première ligne en retrait, comme dans un roman. Tab à nouveau ou la touche Effacer l’annule. Pour tous les paragraphes à la fois, utilisez [[New paragraphs]] dans les [[Settings]], sous [[Look]] : [[Gap]] laisse un peu de place entre eux, [[Indent]] décale les premières lignes.`],
  ['Gras, italique et liens', `
Sélectionnez quelques mots. Une petite barre apparaît dessous avec gras, italique, code, lien et formule. Vous pouvez aussi utiliser {{bold}} et {{italic}}, ou taper \`**gras**\` et \`*italique*\`.

Souligné, petites capitales, exposant et indice sont dans le menu **Aa**. [[Clear formatting]] s’y trouve aussi et enlève tout.`],
  ['Les blocs de code, et comment en sortir', `
Commencez une ligne par \`\`\` \`\`\` \`\`\` et une espace. Entrée crée une nouvelle ligne dans le bloc. Pour continuer dessous, au choix :

- appuyez trois fois sur Entrée à la fin du code ;
- appuyez sur {{Mod-Enter}} ;
- appuyez sur [[Continue below]] au coin du bloc.

Pour convertir en texte une partie seulement du bloc, sélectionnez ces lignes et choisissez [[Body]]. Le reste demeure du code. Sans sélection, seule la ligne du curseur change.`],
  ['Formules', `
Dans une phrase, tapez \`$x^2$\` ou appuyez sur {{formula}}. Pour une équation sur sa propre ligne, tapez \`$$\` et une espace, ou appuyez sur {{equation}}.

Vous voyez le résultat pendant la saisie. Écrivez simplement, comme \`sqrt(a/b)\`, ou en LaTeX. Une barre oblique inverse et quelques lettres font apparaître des suggestions : \`\\fra\` propose une fraction. Tab passe au vide suivant. Les boutons sous le champ ont les signes les plus courants.

: \`\\frac{a}{b}\` | Fraction
: \`x_{i}\` \`x^{2}\` | En bas et en haut
: \`\\sqrt{x}\` | Racine
: \`\\sum_{i=1}^{n}\` | Somme avec limites
: \`\\alpha\` \`\\to\` | Lettres grecques et flèches

Entrée termine la formule. Cliquez dessus pour la modifier à nouveau.`],
  ['Figures et tableaux', `
Déposez ou collez une image, ou choisissez [[Insert]] puis [[Figure]]. Écrivez la légende juste en dessous, sans « Figure 1 » : le numéro est ajouté pour vous.

Appuyez sur l’image pour changer sa taille, la remplacer ou la décrire aux personnes qui ne la voient pas.

Dans un tableau, Tab passe à la cellule suivante et ajoute une ligne à la fin. La barre qui apparaît alors en haut ajoute, déplace et supprime d’un geste la ligne ou la colonne où se trouve le curseur. Ses boutons d’alignement changent toute la colonne, comme il convient aux nombres, ou seulement les cellules sélectionnées. {{Mod-Enter}} ajoute une ligne au-dessous. D’autres façons de fusionner et la ligne d’en-tête sont dans le menu [[Table]]. Vous pouvez aussi coller des cellules d’Excel ou de Numbers.`],
  ['Renvoyer aux figures, équations et sections', `
Ne tapez jamais « Figure 2 » vous-même. Tapez \`@\` et une partie de la légende, puis Entrée. Le renvoi garde le bon numéro, quoi que vous déplaciez, ajoutiez ou supprimiez, et c’est un lien dans le PDF.

Appuyez sur un renvoi pour aller à sa cible, n’afficher que le numéro ou choisir une autre cible.`],
  ['Notes de bas de page', `
Appuyez sur {{footnote}} ou tapez \`/note\`. Écrivez dans la petite fenêtre et appuyez sur Échap quand vous avez fini. Dans le PDF, la note se trouve en bas de sa page.`],
  ['Sources et citations', `
Ouvrez [[Insert]], puis [[Sources and citations]]. Collez le DOI d’un article, ou une adresse qui le contient, et les détails sont remplis. Il faut Internet pour cela, et seul le DOI est envoyé, à Crossref. Vous pouvez aussi coller du BibTeX de Zotero ou de Google Scholar, ou saisir une source vous-même.

Pour citer, tapez \`@\` et le nom de l’auteur. Appuyez sur une citation pour ajouter une page ou intégrer le nom à la phrase. Insérez la [[List of sources]] où vous voulez. Elle ne contient que ce que vous citez, dans le bon ordre. Numéros ou auteur et année : choisissez dans les [[Settings]], sous [[Writing]].`],
  ['Apporter un texte d’ailleurs', `
**Depuis Word, Pages ou un site web :** sélectionnez tout, copiez et collez ici. Titres, listes, tableaux et formules restent ce qu’ils sont. Les images ne suivent pas : copiez-les une par une.

**LaTeX et Markdown :** collez le code source, ou ouvrez le fichier avec [[Open a file]]. Ce qui n’a pas pu être repris est indiqué à l’ouverture du document.`],
  ['Changer l’apparence', `
Dans les [[Settings]], sous [[Look]], un geste transforme le même texte en article de revue sur deux colonnes, en manuscrit à double interligne avec numéros de ligne pour les relecteurs, en rapport ou en mémoire avec page de titre.

Plus bas, vous pouvez changer la police, la taille et les espacements. Papier, marges et colonnes sont sous [[Page]]. Ouvrez l’aperçu à côté pour voir les pages finies.`],
  ['Langues', `
Les [[Settings]] contiennent deux langues, sous [[Writing]]. Celle **du document** détermine les mots comme « Figure », les guillemets et la coupure des mots. Celle **de l’app** est celle des menus. Elles peuvent différer : vous pouvez écrire un article anglais avec des menus français.`],
  ['Avant de rendre le document', `
Choisissez [[Check the document]] dans le menu [[More]]. Sont trouvés : les renvois qui ne mènent nulle part, les sources jamais citées, les figures jamais mentionnées, les légendes manquantes, les mots doublés et les TODO oubliés. Appuyez sur un point pour y aller. La liste raccourcit à mesure que vous corrigez.`],
  ['Enregistrement, fichiers et versions précédentes', `
Tout est enregistré sur cet appareil pendant que vous écrivez. Il n’y a pas de compte, et personne d’autre ne voit votre texte.

Cela signifie aussi qu’il n’en existe pas de copie ailleurs. Appuyez sur {{save}} pour enregistrer un fichier **.modulo**, par exemple dans iCloud Drive, et ouvrez-le sur un autre appareil avec [[Open a file]]. À l’intérieur, à côté de vos images, se trouve un texte simple que vous pourriez encore lire sans Modulo Texts. LaTeX et Markdown sont dans le menu [[More]].

[[Earlier versions]] rétablit un état antérieur ou l’ouvre comme copie. Une version est conservée environ toutes les dix minutes pendant que vous écrivez. Pour faire un essai, choisissez [[Duplicate]] dans la liste des documents.

**Sur un ordinateur portable,** vous pouvez installer Modulo Texts comme une app. Dans Chrome et Edge, utilisez le bouton de la page d’accueil ou de la barre d’adresse. Dans Safari, choisissez **Fichier** puis **Ajouter au Dock**. L’app fonctionne alors sans Internet, dans sa propre fenêtre.

**Sur un iPad,** appuyez sur Partager puis **Sur l’écran d’accueil**. Safari peut supprimer les données d’un site après une semaine sans visite, mais pas celles d’une app sur l’écran d’accueil. L’app est vide au départ : apportez vos documents sous forme de fichiers.`],
  ['Travailler sans souris', `
{{shortcuts}} montre tous les raccourcis. Ceux-ci méritent d’être retenus :

: {{palette}} | [[Find an action]]
: {{preview}} | [[Page preview]]
: {{export}} | [[Export PDF]]
: {{heading1}} | [[Heading 1]]
: {{body}} | [[Body]]
: {{find}} | [[Find and replace]]
: {{undo}} | [[Undo]]
: {{toolbar}} | [[Go to the toolbar]]

Si votre clavier en bloque un, {{palette}} trouve la même action par son nom.`],
];
