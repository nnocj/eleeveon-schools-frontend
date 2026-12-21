/** Run after next build, from the frontend repository root. */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = path.resolve(__dirname, '..');
const output = path.join(root, '.next');
const publicDir = path.join(root, 'public');
const routes = ['/', '/launch', '/login', '/select-role', '/owner', '/branch-admin', '/teacher', '/independent/workspace'];
function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const file = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(file) : entry.isFile() ? [file] : [];
  });
}
function urlPart(relative) { return relative.split(path.sep).map(encodeURIComponent).join('/'); }
const manifest = JSON.parse(fs.readFileSync(path.join(output, 'prerender-manifest.json'), 'utf8'));
const requiredServerFiles = path.join(output, 'required-server-files.json');
const config = fs.existsSync(requiredServerFiles) ? JSON.parse(fs.readFileSync(requiredServerFiles, 'utf8')).config || {} : {};
if (config.basePath || (config.assetPrefix && config.assetPrefix !== '/')) {
  throw Error('Offline opening requires the existing root-origin Next.js deployment without an external asset prefix.');
}
const trailingSlash = config.trailingSlash === true;
for (const route of routes) {
  const entry = manifest.routes?.[route];
  if (!entry || entry.initialRevalidateSeconds !== false) {
    throw Error('Offline shell must be a fully static public prerender: ' + route);
  }
}
const staticDir = path.join(output, 'static');
const releaseDir = path.join(staticDir, 'eleeveon-offline-release');
const chunks = walk(staticDir).filter(file => !file.endsWith('.map') && !file.startsWith(releaseDir + path.sep));
if (!chunks.some(file => file.endsWith('.js'))) throw Error('No compiled Next.js JavaScript found.');
const assets = chunks.map(file => '/_next/static/' + urlPart(path.relative(staticDir, file)));
fs.mkdirSync(publicDir, { recursive: true });
// Include public branding and fonts. Never include server files, scripts,
// manifests with user data, uploads, generated SW files or media downloads.
for (const file of walk(publicDir)) {
  const relative = path.relative(publicDir, file);
  if (/^(?:icons|fonts|branding|logos)[\\/]/i.test(relative) &&
      /\.(?:png|jpe?g|webp|ico|svg|woff2?|ttf|otf)$/i.test(file) &&
      fs.statSync(file).size <= 2 * 1024 * 1024) assets.push('/' + urlPart(relative));
  else if (/^(?:favicon\.ico|apple-touch-icon\.png|manifest\.json|browserconfig\.xml)$/i.test(relative)) assets.push('/' + urlPart(relative));
}
const ordered = [...new Set(assets)].sort();
const knownAssets = new Set(ordered);
// Fail the build, not a user's next offline launch, if a prerender refers to
// an asset outside this exact release. The same check runs at installation.
for (const route of routes) {
  const htmlPath = path.join(output, 'server', 'app', (route === '/' ? 'index' : route.slice(1)) + '.html');
  const html = fs.readFileSync(htmlPath, 'utf8');
  const refs = [...html.matchAll(/(?:src|href)="(\/_next\/static\/[^"?#]+)(?:[?#][^"]*)?"/g)].map(match => match[1]);
  if (!refs.length || refs.some(ref => !knownAssets.has(ref))) throw Error('Portal document refers to missing build assets: ' + route);
}
const template = fs.readFileSync(path.join(__dirname, 'offline-worker-template.cjs'), 'utf8');
const build = fs.readFileSync(path.join(output, 'BUILD_ID'), 'utf8').trim();
const version = crypto.createHash('sha256').update(JSON.stringify({ build, routes, assets: ordered, template, trailingSlash })).digest('hex').slice(0, 24);
const plan = { version, routes, assets: ordered, trailingSlash };
const worker = template.replace('/*__OFFLINE_PLAN__*/ null', JSON.stringify(plan));
const loader = fs.readFileSync(path.join(publicDir, 'sw.js'), 'utf8');
const releaseMatch = loader.match(/importScripts\("\/_next\/static\/eleeveon-offline-release\/([a-f0-9]{24})\.js"\);/);
if (!loader.includes('ELEEVEON_OFFLINE_LOADER_V1') || !releaseMatch) {
  throw Error('Missing Eleeveon prebuild loader: Workbox must not generate public/sw.js. Run npm run build.');
}
fs.mkdirSync(releaseDir, { recursive: true });
const target = path.join(releaseDir, releaseMatch[1] + '.js');
fs.writeFileSync(target + '.tmp', worker);
fs.renameSync(target + '.tmp', target);
console.log('[eleeveon] Offline release URL /_next/static/eleeveon-offline-release/' + releaseMatch[1] + '.js');
console.log('[eleeveon] Offline release ' + version + ': ' + routes.length + ' static portals, ' + ordered.length + ' build/branding assets.');
