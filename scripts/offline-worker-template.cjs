/* Generated as public/sw.js by build-offline-shell.cjs. No authenticated response caching. */
'use strict';
const PLAN = /*__OFFLINE_PLAN__*/ null;
const CACHE_NAME = 'eleeveon-offline-shell-v2-' + PLAN.version;
const PREFIX = 'eleeveon-offline-shell-v2-';
const ORIGIN = self.location.origin;
const marker = '/__eleeveon_offline_shell_complete__';
const routes = new Set(PLAN.routes);
const assets = new Set(PLAN.assets);
const required = [...routes, ...assets];
const absolute = path => new URL(path, ORIGIN).href;

async function complete(cache) {
  if (!await cache.match(absolute(marker))) return false;
  const keys = new Set((await cache.keys()).map(request => request.url));
  return required.every(path => keys.has(absolute(path)));
}
async function fetchPublic(path, signal) {
  // Public prerendered documents and build assets only. Never send cookies,
  // Authorization, RSC headers, or any account-identifying request.
  const canonical = PLAN.trailingSlash && path !== '/' && routes.has(path) ? path + '/' : path;
  const response = await fetch(absolute(canonical), {
    cache: 'reload', credentials: 'omit', redirect: 'error', signal,
    headers: { Accept: routes.has(path) ? 'text/html' : '*/*' },
  });
  if (!response.ok || response.type === 'opaque' || response.redirected) throw Error('Cannot prepare ' + path);
  const contentType = response.headers.get('content-type') || '';
  if (routes.has(path)) {
    if (!contentType.includes('text/html')) throw Error('Expected HTML: ' + path);
    const html = await response.clone().text();
    // A deploy must not mix this worker's chunks with another build's document.
    const refs = [...html.matchAll(/(?:src|href)="(\/_next\/static\/[^"?#]+)(?:[?#][^"]*)?"/g)].map(match => match[1]);
    if (!refs.length || refs.some(ref => !assets.has(ref))) throw Error('Build mismatch: ' + path);
  } else {
    if (contentType.includes('text/html')) throw Error('HTML returned instead of asset: ' + path);
  }
  return response;
}
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    if (await complete(cache)) return;
    // The previous active worker's version is untouched on partial failure.
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 300000);
    try {
      let index = 0;
      async function download() {
        while (index < required.length) {
          const path = required[index++];
          const response = await fetchPublic(path, controller.signal);
          await cache.put(absolute(path), response);
        }
      }
      const downloads = Array.from({ length: 6 }, download);
      // Abort peers on failure, then wait for all writes before deleting.
      try { await Promise.all(downloads); }
      catch (error) { controller.abort(); await Promise.allSettled(downloads); throw error; }
      await cache.put(absolute(marker), new Response(PLAN.version));
      if (!await complete(cache)) throw Error('Incomplete offline release');
    } catch (error) {
      await caches.delete(CACHE_NAME);
      throw error;
    } finally { clearTimeout(timeout); }
    // No skipWaiting. Existing tabs continue running their matching build.
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    // Natural activation occurs only after the previous worker's clients close.
    const cache = await caches.open(CACHE_NAME);
    if (!await complete(cache)) throw Error('Offline release was not fully prepared');
    for (const name of await caches.keys()) {
      if (name.startsWith(PREFIX) && name !== CACHE_NAME) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});
const unavailable = () => new Response(
  '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Eleeveon Schools — Offline</title><body style="font:16px system-ui;padding:2rem;max-width:35rem;margin:auto"><h1>Workspace not prepared for offline use</h1><p>Connect once to finish downloading Eleeveon Schools, then reopen your workspace. Your saved school data has not been deleted.</p><p><a href="/launch">Open Eleeveon Schools</a></p></body></html>',
  { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } }
);
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== ORIGIN) return;
  const path = url.pathname.replace(/\/$/, '') || '/';
  // Never intercept API calls, RSC/flight requests, private photos, or
  // other data. Only an allowlisted static HTML navigation and build assets.
  if (request.mode === 'navigate' && routes.has(path)) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(absolute(path));
      if (cached) return cached;
      try { return await fetch(request); } catch { return unavailable(); }
    })());
  } else if (assets.has(url.pathname) && !request.headers.has('range')) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      return (await cache.match(absolute(url.pathname))) || fetch(request);
    })());
  }
});
self.addEventListener('message', event => {
  if (event.data?.type !== 'ELEEVEON_OFFLINE_SHELL_STATUS' || !event.ports[0]) return;
  const reply = event.ports[0];
  event.waitUntil((async () => {
    try {
      const ready = await complete(await caches.open(CACHE_NAME));
      reply.postMessage({ ready, version: PLAN.version, routes: ready ? [...routes] : [] });
    } catch { reply.postMessage({ ready: false, routes: [] }); }
  })());
});
