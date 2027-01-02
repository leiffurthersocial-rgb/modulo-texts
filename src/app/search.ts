/** A text as it is compared in searches: without capitals and accents, and with ß as ss. */
export const fold = (text: string): string =>
  text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/ß/g, 'ss').replace(/œ/g, 'oe').replace(/æ/g, 'ae').replace(/[‘’]/g, "'");

/** The words of a search. */
export const searchWords = (query: string): string[] => fold(query).split(/\s+/).filter(Boolean);
