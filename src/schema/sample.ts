import type { Node } from 'prosemirror-model';
import type { Language } from '../numbering/terms';
import { doc, equation, footnote, h, math, n, p, ref, t, table } from './build';

interface Texts {
  title: string;
  authors: string;
  abstract: string;
  /** Headings. */
  small: string;
  large: string;
  clock: string;
  conclusion: string;
  /** Sentences with gaps: {m} and the like are formulas and references, and {*…*} and {_…_} are bold and italic. */
  start: string;
  angles: string;
  note: string;
  series: string;
  follow: string;
  points: [string, string];
  lists: string;
  loss: string;
  rows: string[][];
  end: string;
}

const ENGLISH: Texts = {
  title: 'The pendulum that keeps almost perfect time',
  authors: 'An example document',
  abstract: 'A pendulum is a good clock only while its swings are small. We derive how quickly it falls behind as the swings grow, compare the result with a table of measurements, and find that a swing of 20 degrees costs about eleven minutes a day.',
  small: 'Small swings', large: 'Large swings', clock: 'What it means for a clock', conclusion: 'Conclusion',
  start: 'Take a mass {m} on a light rod of length {l}, displaced by an angle {theta}. Newton’s second law gives',
  angles: 'For small angles {approx}, and equation {motion} becomes that of a harmonic oscillator.{note} Its period does not depend on how far the pendulum swings:',
  note: 'The error of this approximation is below 1% for angles up to 14 degrees.',
  series: 'Without the approximation, the period depends on the largest angle {theta0} through an elliptic integral. Expanding it gives',
  follow: 'Two things follow from {series}:',
  points: ['a pendulum always runs {_slower_} than {period} predicts;', 'the error grows with the square of the swing, so halving the swing makes it four times smaller.'],
  lists: '{loss} lists the time a clock loses in a day.',
  loss: 'Time lost per day for different swings',
  rows: [['Largest angle', 'Period ratio', 'Lost per day'], ['5°', '1.0005', '41 s'], ['10°', '1.0019', '2 min 44 s'], ['20°', '1.0077', '11 min']],
  end: 'Clockmakers keep the swing below about three degrees for the reason given in {clock}. At that size the loss is {*small and, above all, constant*}, so it can be corrected by shortening the rod.',
};
const TEXTS: Record<Language, Texts> = {
  'en-GB': ENGLISH,
  'de-DE': {
    title: 'Das Pendel, das fast genau geht',
    authors: 'Ein Beispieldokument',
    abstract: 'Ein Pendel ist nur dann eine gute Uhr, wenn es wenig ausschlägt. Wir leiten her, wie schnell es mit wachsendem Ausschlag nachgeht, vergleichen das Ergebnis mit einer Tabelle von Messwerten und finden, dass ein Ausschlag von 20 Grad rund elf Minuten am Tag kostet.',
    small: 'Kleine Ausschläge', large: 'Große Ausschläge', clock: 'Was das für eine Uhr bedeutet', conclusion: 'Fazit',
    start: 'Eine Masse {m} hängt an einer leichten Stange der Länge {l} und ist um den Winkel {theta} ausgelenkt. Das zweite newtonsche Gesetz ergibt',
    angles: 'Für kleine Winkel gilt {approx}, und aus Gleichung {motion} wird die eines harmonischen Oszillators.{note} Seine Periode hängt nicht davon ab, wie weit das Pendel ausschlägt:',
    note: 'Bei Winkeln bis 14 Grad ist der Fehler dieser Näherung kleiner als 1\u00a0%.',
    series: 'Ohne die Näherung hängt die Periode über ein elliptisches Integral vom größten Winkel {theta0} ab. Als Reihe geschrieben lautet sie',
    follow: 'Aus {series} folgt zweierlei:',
    points: ['Ein Pendel geht immer {_langsamer_}, als {period} vorhersagt.', 'Der Fehler wächst mit dem Quadrat des Ausschlags. Halb so weit ausgelenkt, ist er also viermal kleiner.'],
    lists: '{loss} zeigt, wie viel eine Uhr am Tag verliert.',
    loss: 'Verlust pro Tag bei verschiedenen Ausschlägen',
    rows: [['Größter Winkel', 'Verhältnis der Perioden', 'Verlust pro Tag'], ['5°', '1,0005', '41 s'], ['10°', '1,0019', '2 min 44 s'], ['20°', '1,0077', '11 min']],
    end: 'Aus dem in {clock} genannten Grund lassen Uhrmacher das Pendel höchstens etwa drei Grad ausschlagen. Dann ist der Verlust {*klein und vor allem gleichbleibend*} und lässt sich durch eine kürzere Stange ausgleichen.',
  },
  fr: {
    title: 'Le pendule qui donne presque l’heure exacte',
    authors: 'Un document d’exemple',
    abstract: 'Un pendule n’est une bonne horloge que si ses oscillations sont petites. Nous calculons à quelle vitesse il prend du retard quand elles grandissent, comparons le résultat à un tableau de mesures et trouvons qu’une amplitude de 20 degrés coûte environ onze minutes par jour.',
    small: 'Petites oscillations', large: 'Grandes oscillations', clock: 'Ce que cela signifie pour une horloge', conclusion: 'Conclusion',
    start: 'Une masse {m}, au bout d’une tige légère de longueur {l}, est écartée d’un angle {theta}. La deuxième loi de Newton donne',
    angles: 'Pour de petits angles, {approx}, et l’équation {motion} devient celle d’un oscillateur harmonique.{note} Sa période ne dépend pas de l’amplitude\u00a0:',
    note: 'L’erreur de cette approximation reste inférieure à 1\u00a0% pour des angles allant jusqu’à 14 degrés.',
    series: 'Sans cette approximation, la période dépend de l’angle maximal {theta0} par une intégrale elliptique. Son développement donne',
    follow: 'Deux choses découlent de l’équation {seriesNo}\u00a0:',
    points: ['un pendule est toujours {_plus lent_} que ne le prévoit l’équation {periodNo}\u00a0;', 'l’erreur croît avec le carré de l’amplitude\u00a0: une amplitude deux fois plus petite la divise par quatre.'],
    lists: 'Le tableau {lossNo} indique le temps qu’une horloge perd en un jour.',
    loss: 'Retard par jour selon l’amplitude',
    rows: [['Angle maximal', 'Rapport des périodes', 'Retard par jour'], ['5°', '1,0005', '41 s'], ['10°', '1,0019', '2 min 44 s'], ['20°', '1,0077', '11 min']],
    end: 'Les horlogers gardent l’amplitude au-dessous de trois degrés environ, pour la raison donnée à la section {clockNo}. Le retard est alors {*faible et surtout constant*}, et il se corrige en raccourcissant la tige.',
  },
};

/** A short paper that uses most elements. Offered as an example in the library. */
export function sampleBody(language: Language = 'en-GB'): Node {
  const own = TEXTS[language];
  const gaps: Record<string, () => Node> = {
    m: () => math('m'), l: () => math('\\ell'), theta: () => math('\\theta'), theta0: () => math('\\theta_0'), approx: () => math('\\sin\\theta \\approx \\theta'),
    motion: () => ref('eq-motion', 'number'), note: () => footnote(own.note),
    series: () => ref('eq-series'), seriesNo: () => ref('eq-series', 'number'), period: () => ref('eq-period'), periodNo: () => ref('eq-period', 'number'),
    loss: () => ref('tab-loss'), lossNo: () => ref('tab-loss', 'number'), clock: () => ref('sec-clock'), clockNo: () => ref('sec-clock', 'number'),
  };
  const line = (text: string) => p(...text.split(/(\{[^}]+\})/).filter(Boolean).map((part) => {
    if (!part.startsWith('{')) return part;
    const inside = part.slice(1, -1);
    if (inside.startsWith('*')) return t(inside.slice(1, -1), 'bold');
    return inside.startsWith('_') ? t(inside.slice(1, -1), 'italic') : gaps[inside]!();
  }));
  return doc(
    n('title', null, own.title),
    n('authors', null, own.authors),
    n('abstract', null, p(own.abstract)),
    h(1, 'sec-small', own.small),
    line(own.start),
    equation('eq-motion', '\\ddot{\\theta} + \\frac{g}{\\ell}\\sin\\theta = 0.'),
    line(own.angles),
    equation('eq-period', 'T_0 = 2\\pi\\sqrt{\\frac{\\ell}{g}}.'),
    h(1, 'sec-large', own.large),
    line(own.series),
    equation('eq-series', '\\frac{T}{T_0} = \\sum_{n=0}^{\\infty} \\left( \\frac{(2n)!}{2^{2n}(n!)^2} \\right)^{\\!2} \\sin^{2n}\\frac{\\theta_0}{2} = 1 + \\frac{1}{16}\\theta_0^2 + \\frac{11}{3072}\\theta_0^4 + \\cdots'),
    h(2, 'sec-clock', own.clock),
    line(own.follow),
    n('bullet_list', null, ...own.points.map((point) => n('list_item', null, line(point)))),
    line(own.lists),
    table('tab-loss', own.loss, own.rows),
    h(1, 'sec-conclusion', own.conclusion),
    line(own.end),
  );
}
