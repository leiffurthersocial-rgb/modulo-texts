import { createRoot } from 'react-dom/client';
import '../ui/base.css';
import './check.css';
import { CheckPage } from './CheckPage';

createRoot(document.getElementById('root')!).render(<CheckPage />);
