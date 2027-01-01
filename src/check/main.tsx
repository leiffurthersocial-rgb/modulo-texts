import { createRoot } from 'react-dom/client';
import 'katex/dist/katex.min.css';
import 'prosemirror-view/style/prosemirror.css';
import 'prosemirror-tables/style/tables.css';
import '../ui/fonts.css';
import '../ui/base.css';
import '../ui/sheet.css';
import './check.css';
import { CheckPage } from './CheckPage';

createRoot(document.getElementById('root')!).render(<CheckPage />);
