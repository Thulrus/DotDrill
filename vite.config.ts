import { defineConfig, type Plugin } from 'vite';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

/**
 * Writes dist/sw.js: precaches every built file so the app works offline after the first visit.
 * The cache name is a hash of the build, so a new deploy replaces the old cache.
 */
function serviceWorker(): Plugin {
  let outDir = 'dist';
  return {
    name: 'dotdrill-sw',
    apply: 'build',
    configResolved(c) { outDir = c.build.outDir; },
    closeBundle() {
      const files: string[] = [];
      const walk = (d: string) => readdirSync(d).forEach((f) => { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else files.push(relative(outDir, p).split('\\').join('/')); });
      walk(outDir);
      const list = files.filter((f) => f !== 'sw.js' && !f.endsWith('.map')).sort();
      const hash = createHash('sha256');
      for (const f of list) hash.update(f).update(readFileSync(join(outDir, f)));
      const version = hash.digest('hex').slice(0, 12);
      const sw = `// Generated at build time. Precaches the app for offline use.
const CACHE = 'dotdrill-${version}';
const FILES = ${JSON.stringify(['./', ...list])};
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('dotdrill-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    // Network first for the page so updates arrive; the cached copy when offline.
    e.respondWith(fetch(req).then((res) => { const copy = res.clone(); caches.open(CACHE).then((c) => c.put('./', copy)); return res; }).catch(() => caches.match('./', { ignoreSearch: true, ignoreVary: true })));
    return;
  }
  e.respondWith(caches.match(req, { ignoreSearch: true, ignoreVary: true }).then((hit) => hit || fetch(req)));
});
`;
      writeFileSync(join(outDir, 'sw.js'), sw);
      console.log(`sw.js: ${list.length} files precached, cache ${version}`);
    },
  };
}

export default defineConfig(async () => {
  const plugins: Plugin[] = [serviceWorker()];
  // HTTPS=1 npm run dev serves over HTTPS so a phone on the same network can use the camera.
  if (process.env.HTTPS) plugins.push((await import('@vitejs/plugin-basic-ssl')).default());
  return {
    // The Pages workflow sets BASE_PATH to the site path (/<repo>/). Relative paths work everywhere else.
    base: process.env.BASE_PATH || './',
    plugins,
    worker: { format: 'es' as const },
    build: { target: 'es2020', sourcemap: false },
  };
});
