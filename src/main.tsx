import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import { installDesktopExternalLinkBridge } from './desktop/externalLinks';
import './index.css';

installDesktopExternalLinkBridge();

createRoot(document.getElementById('root')!).render(
  <App />,
);
