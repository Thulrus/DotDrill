import { h } from './ui/dom';

interface BeforeInstallPromptEvent extends Event { prompt(): Promise<void>; userChoice: Promise<{ outcome: string }> }
let deferred: BeforeInstallPromptEvent | null = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e as BeforeInstallPromptEvent; });

export function registerServiceWorker(): void {
  if (!('serviceWorker' in navigator) || import.meta.env.DEV) return;
  window.addEventListener('load', () => { void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`); });
}

const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true;

/** An "Install app" button when the browser offers one, or iOS instructions. */
export function installPrompt(): HTMLElement | null {
  if (isStandalone()) return null;
  if (deferred) {
    const btn = h('button', { class: 'btn', onclick: async () => { await deferred?.prompt(); deferred = null; btn.remove(); } }, 'Install app');
    return h('div', { class: 'row center' }, btn);
  }
  if (/iphone|ipad|ipod/i.test(navigator.userAgent)) return h('p', { class: 'muted small center' }, 'To install: tap Share, then "Add to Home Screen".');
  return null;
}
