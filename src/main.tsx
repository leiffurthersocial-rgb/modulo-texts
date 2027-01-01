import { createRoot } from 'react-dom/client';
import 'katex/dist/katex.min.css';
import 'prosemirror-view/style/prosemirror.css';
import 'prosemirror-gapcursor/style/gapcursor.css';
import 'prosemirror-tables/style/tables.css';
import './ui/fonts.css';
import './ui/base.css';
import './ui/app.css';
import './ui/sheet.css';
import { workOffline } from './app/offline';
import { applyAppearance } from './app/preferences';
import { App } from './ui/App';
import { followViewport } from './ui/viewport';

applyAppearance();
followViewport();
workOffline();
createRoot(document.getElementById('root')!).render(<App />);
