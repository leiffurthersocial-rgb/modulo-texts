import type { LANGUAGES } from '../schema/settings';

export type Language = keyof typeof LANGUAGES;

interface Terms {
  section: string;
  equation: string;
  figure: string;
  table: string;
  contents: string;
  abstract: string;
  bibliography: string;
  quotes: readonly [string, string];
  single: readonly [string, string];
}

const english: Terms = {
  section: 'Section', equation: 'Eq.', figure: 'Figure', table: 'Table',
  contents: 'Contents', abstract: 'Abstract', bibliography: 'References', quotes: ['“', '”'], single: ['‘', '’'],
};
const german: Terms = {
  section: 'Abschnitt', equation: 'Gl.', figure: 'Abbildung', table: 'Tabelle',
  contents: 'Inhalt', abstract: 'Zusammenfassung', bibliography: 'Literatur', quotes: ['„', '“'], single: ['‚', '‘'],
};

const TERMS: Record<Language, Terms> = {
  'en-GB': english,
  'de-DE': german,
  fr: {
    section: 'Section', equation: 'Éq.', figure: 'Figure', table: 'Tableau',
    contents: 'Table des matières', abstract: 'Résumé', bibliography: 'Références', quotes: ['«\u00a0', '\u00a0»'], single: ['‘', '’'],
  },
};

export const termsFor = (language: Language): Terms => TERMS[language];

export const ABSTRACT = new Set(['abstract', 'summary', 'zusammenfassung', 'kurzfassung', 'résumé', 'resume', 'sommario', 'riassunto']);

export const SOURCES = new Set(['references', 'bibliography', 'sources', 'works cited', 'literatur', 'literaturverzeichnis', 'quellen', 'références', 'bibliographie', 'riferimenti', 'bibliografia']);
