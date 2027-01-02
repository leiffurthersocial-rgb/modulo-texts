import { AtSign, Asterisk, BookMarked, Download, FileCode, FileText, GraduationCap, History, Image, Keyboard, LibraryBig, ListChecks, Pi, Redo2, Search, SeparatorHorizontal, SlidersHorizontal, SquareSigma, Table, TableOfContents, TextSearch, type LucideIcon } from 'lucide-react';

/** Signs for what is found in menus. The styles show themselves instead. */
const ICONS: Record<string, LucideIcon> = {
  equation: SquareSigma, formula: Pi, figure: Image, table: Table, footnote: Asterisk, reference: AtSign, sources: BookMarked, bibliography: LibraryBig, toc: TableOfContents, pagebreak: SeparatorHorizontal,
  settings: SlidersHorizontal, find: TextSearch, check: ListChecks, versions: History, save: Download, latex: FileCode, markdown: FileText, redo: Redo2, palette: Search, shortcuts: Keyboard, tutorials: GraduationCap,
};

export function ActionIcon({ id }: { id: string }) {
  const Icon = ICONS[id];
  return Icon ? <Icon aria-hidden size={18} className="item-icon" /> : null;
}
