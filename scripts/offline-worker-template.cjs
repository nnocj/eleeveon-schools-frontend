/* Generated as a versioned /_next/static/eleeveon-offline-release/*.js worker by build-offline-shell.cjs. No authenticated response caching. */
'use strict';
const PLAN = /*__OFFLINE_PLAN__*/ null;
const CACHE_NAME = 'eleeveon-offline-shell-v2-' + PLAN.version;
const PREFIX = 'eleeveon-offline-shell-v2-';
const PROGRESS_CACHE = 'eleeveon-offline-shell-progress-v1';
const PROGRESS_MARKER = '/__eleeveon_offline_prepare__/' + PLAN.version;
// ELEEVEON_OFFLINE_PROGRESS_V3: client diagnostics and resumable installation.
const ORIGIN = self.location.origin;
const marker = '/__eleeveon_offline_shell_complete__';
const routes = new Set(PLAN.routes);
const assets = new Set(PLAN.assets);
const required = [...routes, ...assets];
const absolute = path => new URL(path, ORIGIN).href;
// Progress is separate from the release cache: an incomplete download can
// never appear ready, but its failure remains visible to the current tab.
let progressWrites = Promise.resolve();
function report(phase, downloaded, error) {
  const record = { version: PLAN.version, phase, downloaded, total: required.length,
    updatedAt: Date.now(), ...(error ? { error: String(error).slice(0, 250) } : {}) };
  progressWrites = progressWrites.catch(() => {}).then(async () => {
    const diagnostics = await caches.open(PROGRESS_CACHE);
    await diagnostics.put(absolute(PROGRESS_MARKER), new Response(JSON.stringify(record), {
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    }));
  }).catch(() => {}); // Diagnosing preparation must not obstruct preparation.
  return progressWrites;
}
async function pause(ms, signal) {
  if (signal.aborted) throw Error('Download timed out or was cancelled');
  await new Promise((resolve, reject) => {
    const abort = () => { clearTimeout(timer); signal.removeEventListener('abort', abort); reject(Error('Download timed out or was cancelled')); };
    const timer = setTimeout(() => { signal.removeEventListener('abort', abort); resolve(); }, ms);
    signal.addEventListener('abort', abort, { once: true });
  });
}


async function complete(cache) {
  if (!await cache.match(absolute(marker))) return false;
  const keys = new Set((await cache.keys()).map(request => request.url));
  return required.every(path => keys.has(absolute(path)));
}
async function fetchPublic(path, signal) {
  // Public prerendered documents and build assets only. Never send cookies,
  // Authorization, RSC headers, or any account-identifying request.
  const canonical = PLAN.trailingSlash && path !== '/' && routes.has(path) ? path + '/' : path;
  let response;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      response = await fetch(absolute(canonical), {
        cache: 'reload', credentials: 'omit', redirect: 'error', signal,
        headers: { Accept: routes.has(path) ? 'text/html' : '*/*' },
      });
    } catch (error) {
      if (signal.aborted || attempt === 2)
        throw Error('Network/redirect error downloading ' + path + ': ' + (error?.message || error));
      await pause(700 * (attempt + 1), signal);
      continue;
    }
    if ((response.status === 429 || response.status >= 500) && attempt < 2) {
      await pause(700 * (attempt + 1), signal);
      continue;
    }
    break;
  }
  if (!response || !response.ok || response.type === 'opaque' || response.redirected)
    throw Error('HTTP ' + (response?.status || 'unavailable') + ' downloading ' + path);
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
let preparationFlight = null;
function prepareRelease() {
  if (preparationFlight) return preparationFlight;
  preparationFlight = (async () => {
    let downloaded = 0;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 300000);
    try {
      await report('checking', 0);
      const cache = await caches.open(CACHE_NAME);
      if (await complete(cache)) {
        await report('downloaded', required.length);
        return;
      }
      // No readiness marker while rebuilding. Keep already validated files
      // for this exact immutable release, so retry resumes instead of restarting.
      await cache.delete(absolute(marker));
      const existing = new Set((await cache.keys()).map(request => request.url));
      const missing = required.filter(path => !existing.has(absolute(path)));
      downloaded = required.length - missing.length;
      await report('downloading', downloaded);
      let index = 0;
      async function download() {
        while (index < missing.length) {
          const path = missing[index++];
          if (controller.signal.aborted) throw Error('Download timed out');
          const response = await fetchPublic(path, controller.signal);
          await cache.put(absolute(path), response);
          downloaded++;
          await report('downloading', downloaded);
        }
      }
      const downloads = Array.from({ length: 6 }, download);
      try { await Promise.all(downloads); }
      catch (error) { controller.abort(); await Promise.allSettled(downloads); throw error; }
      await cache.put(absolute(marker), new Response(PLAN.version));
      if (!await complete(cache)) throw Error('Incomplete offline release');
      await report('downloaded', required.length);
    } catch (error) {
      // This installed attempt is rejected. The previous active worker and any
      // validated files from this new release remain untouched.
      await report('failed', downloaded, error?.message || error);
      throw error;
    } finally { clearTimeout(timeout); }
  })().finally(() => { preparationFlight = null; });
  return preparationFlight;
}
// The new controller serves new navigations. A running tab keeps its current
// JavaScript and may still need a lazy chunk from the release that opened it.
const clientsKey = absolute('/__eleeveon_offline_clients_v1__');
async function retainOpenReleases() {
  const state = await caches.open(PROGRESS_CACHE);
  const previous = await state.match(clientsKey);
  const registry = previous ? await previous.json() : {};
  const old = (await caches.keys()).filter(name =>
    name.startsWith(PREFIX) && name !== CACHE_NAME && /^[a-f0-9]{24}$/.test(name.slice(PREFIX.length)));
  const releases = [];
  for (const name of old) {
    const cache = await caches.open(name);
    const receipt = await cache.match(absolute(marker));
    if (receipt && await receipt.text() === name.slice(PREFIX.length)) releases.push(name);
  }
  // A previous build can have an active release AND a completely downloaded
  // worker stuck in 'waiting'. Only the active worker recorded phase 'ready'.
  // Never pin open tabs to the unactivated download.
  let last = releases.includes(registry.active) ? registry.active : null;
  if (!last) {
    for (const release of [...releases].reverse()) {
      const version = release.slice(PREFIX.length);
      const row = await state.match(absolute('/__eleeveon_offline_prepare__/' + version));
      const progress = row && await row.json().catch(() => null);
      if (progress?.version === version && progress.phase === 'ready') { last = release; break; }
    }
  }
  if (!last) last = releases[releases.length - 1];
  // Retain the immediate predecessor for subresources already in flight, plus
  // any earlier builds that still own live windows across successive updates.
  const keep = new Set(last ? [last] : []);
  const pins = {};
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  for (const client of windows) {
    const prior = registry.pins?.[client.id];
    const release = releases.includes(prior) ? prior : last;
    if (release) {
      pins[client.id] = release;
      keep.add(release);
    }
  }
  await state.put(clientsKey, new Response(JSON.stringify({ active: CACHE_NAME, pins })));
  for (const name of old) {
    if (keep.has(name)) continue;
    await caches.delete(name);
    await state.delete(absolute('/__eleeveon_offline_prepare__/' + name.slice(PREFIX.length)));
  }
}
async function previousChunk(clientId, path) {
  if (!clientId) return;
  const record = await (await caches.open(PROGRESS_CACHE)).match(clientsKey);
  const release = record && (await record.json()).pins?.[clientId];
  if (typeof release !== 'string' || !release.startsWith(PREFIX) ||
      !/^[a-f0-9]{24}$/.test(release.slice(PREFIX.length)) || !await caches.has(release)) return;
  const prior = await caches.open(release);
  if (await prior.match(absolute(marker))) return prior.match(absolute(path));
}
self.addEventListener('install', event => {
  // No early takeover during a partial download or failed upgrade.
  event.waitUntil(prepareRelease().then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    if (!await complete(cache)) throw Error('Offline release was not fully prepared');
    // Metadata failures should retain old caches, never invalidate a working build.
    await retainOpenReleases().catch(error => console.warn('Offline cache cleanup deferred', error));
    await self.clients.claim();
    await report('ready', required.length);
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
  if (url.origin !== ORIGIN || request.headers.has('authorization') ||
      request.headers.has('rsc') || url.searchParams.has('_rsc') || request.headers.has('range')) return;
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
  } else if (assets.has(url.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      return (await cache.match(absolute(url.pathname))) || fetch(request);
    })());
  } else if (event.clientId && url.pathname.startsWith('/_next/static/')) {
    event.respondWith((async () => {
      const saved = await previousChunk(event.clientId, url.pathname).catch(() => undefined);
      return saved || fetch(request);
    })());
  }
});
self.addEventListener('message', event => {
  if (event.data?.type === 'ELEEVEON_OFFLINE_REPAIR_V3') {
    // Active worker repair: same release, public assets only, no unregister or
    // page reload. This covers a browser evicting part of a ready cache.
    event.waitUntil(prepareRelease().then(() => report('ready', required.length)).catch(() => {}));
    return;
  }
  if (event.data?.type !== 'ELEEVEON_OFFLINE_SHELL_STATUS' || !event.ports[0]) return;
  const reply = event.ports[0];
  event.waitUntil((async () => {
    try {
      const ready = await complete(await caches.open(CACHE_NAME));
      reply.postMessage({ ready, version: PLAN.version, routes: ready ? [...routes] : [] });
    } catch { reply.postMessage({ ready: false, routes: [] }); }
  })());
});
