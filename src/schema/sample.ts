import type { Node } from 'prosemirror-model';
import { doc, equation, footnote, h, math, n, p, ref, t, table } from './build';

const item = (...children: Parameters<typeof p>) => n('list_item', null, p(...children));

/** A short paper that uses most elements. Offered as an example in the library. */
export function sampleBody(): Node {
  return doc(
    n('title', null, 'The pendulum that keeps almost perfect time'),
    n('authors', null, 'An example document'),
    n('abstract', null, p('A pendulum is a good clock only while its swings are small. We derive how quickly it falls behind as the swings grow, compare the result with a table of measurements, and find that a swing of 20 degrees costs about eleven minutes a day.')),
    h(1, 'sec-small', 'Small swings'),
    p('Take a mass ', math('m'), ' on a light rod of length ', math('\\ell'), ', displaced by an angle ', math('\\theta'), '. Newton’s second law gives'),
    equation('eq-motion', '\\ddot{\\theta} + \\frac{g}{\\ell}\\sin\\theta = 0.'),
    p('For small angles ', math('\\sin\\theta \\approx \\theta'), ', and equation ', ref('eq-motion', 'number'), ' becomes that of a harmonic oscillator.', footnote('The error of this approximation is below 1% for angles up to 14 degrees.'), ' Its period does not depend on how far the pendulum swings:'),
    equation('eq-period', 'T_0 = 2\\pi\\sqrt{\\frac{\\ell}{g}}.'),
    h(1, 'sec-large', 'Large swings'),
    p('Without the approximation, the period depends on the largest angle ', math('\\theta_0'), ' through an elliptic integral. Expanding it gives'),
    equation('eq-series', '\\frac{T}{T_0} = \\sum_{n=0}^{\\infty} \\left( \\frac{(2n)!}{2^{2n}(n!)^2} \\right)^{\\!2} \\sin^{2n}\\frac{\\theta_0}{2} = 1 + \\frac{1}{16}\\theta_0^2 + \\frac{11}{3072}\\theta_0^4 + \\cdots'),
    h(2, 'sec-clock', 'What it means for a clock'),
    p('Two things follow from ', ref('eq-series'), ':'),
    n('bullet_list', null, item('a pendulum always runs ', t('slower', 'italic'), ' than ', ref('eq-period'), ' predicts;'), item('the error grows with the square of the swing, so halving the swing makes it four times smaller.')),
    p(ref('tab-loss'), ' lists the time a clock loses in a day.'),
    table('tab-loss', 'Time lost per day for different swings', [['Largest angle', 'Period ratio', 'Lost per day'], ['5°', '1.0005', '41 s'], ['10°', '1.0019', '2 min 44 s'], ['20°', '1.0077', '11 min']]),
    h(1, 'sec-conclusion', 'Conclusion'),
    p('Clockmakers keep the swing below about three degrees for the reason given in ', ref('sec-clock'), '. At that size the loss is ', t('small and, above all, constant', 'bold'), ', so it can be corrected by shortening the rod.'),
  );
}
