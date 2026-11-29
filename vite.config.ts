import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import type { OutputBundle, OutputChunk } from 'rolldown'
import { defineConfig, type Plugin } from 'vite'

function pwaServiceWorker(): Plugin {
  return {
    name: 'creditbridge-pwa-service-worker',
    apply: 'build',
    generateBundle(_options, bundle: OutputBundle) {
      const entry = Object.values(bundle).find(
        (output): output is OutputChunk =>
          output.type === 'chunk' && output.isEntry && output.name === 'index',
      )
      if (!entry) throw new Error('The production app entry chunk is missing.')

      const visited = new Set<string>()
      const visitChunk = (fileName: string) => {
        if (visited.has(fileName)) return
        visited.add(fileName)
        const output = bundle[fileName]
        if (!output || output.type !== 'chunk') return
        for (const cssFile of output.viteMetadata?.importedCss ?? []) visited.add(cssFile)
        for (const importedFile of output.imports) visitChunk(importedFile)
      }
      visitChunk(entry.fileName)
      const precache = [
        '/',
        '/index.html',
        '/pwa.webmanifest',
        '/brand/pwa-icon.svg',
        ...[...visited].map((fileName) => `/${fileName}`),
      ]
      const source = `
const CACHE_PREFIX = 'creditbridge-static-';
const CACHE_FORMAT_VERSION = 'v2';
const CACHE_NAME = CACHE_PREFIX + CACHE_FORMAT_VERSION + '-' + ${JSON.stringify(entry.fileName)};
const PRECACHE = ${JSON.stringify(precache)};
const STATIC_PATHS = ['/assets/', '/brand/', '/favicon.svg', '/pwa.webmanifest'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME)
    .then((cache) => cache.addAll(PRECACHE))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys
      .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
      .map((key) => caches.delete(key))))
    .then(() => self.clients.claim()));
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.endsWith('.pdf') || url.pathname.toLowerCase().includes('receipt')) return;

  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).then((response) => {
      if (response.ok && response.headers.get('content-type')?.includes('text/html')) {
        const copy = response.clone();
        return caches.open(CACHE_NAME)
          .then((cache) => cache.put('/index.html', copy))
          .then(() => response);
      }
      return response;
    }).catch(async () => {
      const cached = await caches.match('/index.html');
      if (cached) return cached;
      return new Response('Offline. Reconnect and reload the application.', {
        status: 503,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      });
    }));
    return;
  }

  if (!STATIC_PATHS.some((path) => url.pathname.startsWith(path))) return;
  event.respondWith(caches.match(request).then(async (cached) => {
    if (cached) return cached;
    const response = await fetch(request);
    if (response.ok && response.type === 'basic') {
      const copy = response.clone();
      await caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
    }
    return response;
  }));
});
`
      this.emitFile({ type: 'asset', fileName: 'sw.js', source })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), pwaServiceWorker()],
})
