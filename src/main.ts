import './styles.css';
import { homePage } from './pages/home';
import { testPage } from './pages/test';
import { trainPage } from './pages/train';
import { printPage } from './pages/print';
import { historyPage, sessionPage } from './pages/history';
import { settingsPage } from './pages/settings';
import { replayPage } from './pages/replay';
import { helpPage } from './pages/help';
import { registerServiceWorker } from './pwa';

type Cleanup = void | (() => void) | Promise<void>;
const app = document.getElementById('app')!;
let cleanup: (() => void) | null = null;

function route(): void {
  cleanup?.();
  cleanup = null;
  const [, page = '', arg] = location.hash.replace(/^#/, '').split('/');
  const main = document.createElement('main');
  main.className = `page page-${page || 'home'}`;
  app.replaceChildren(main);
  window.scrollTo(0, 0);
  let r: Cleanup;
  switch (page) {
    case 'test': r = testPage(main); break;
    case 'train': r = trainPage(main, arg); break;
    case 'print': r = printPage(main); break;
    case 'history': r = historyPage(main); break;
    case 'session': r = sessionPage(main, decodeURIComponent(arg ?? '')); break;
    case 'settings': r = settingsPage(main); break;
    case 'replay': r = replayPage(main); break;
    case 'help': r = helpPage(main); break;
    default: r = homePage(main);
  }
  if (typeof r === 'function') cleanup = r;
}

window.addEventListener('hashchange', route);
route();
registerServiceWorker();
