/** Generate during Next.js runAfterProductionCompile; verify only after next build. */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = path.resolve(__dirname, '..');
const generating = process.argv[2] === '--generate';
const output = generating ? path.resolve(root, process.argv[3] || '.next') : path.join(root, '.next');
const publicDir = path.join(root, 'public');
const routes = ['/', '/launch', '/login', '/select-role', '/owner', '/branch-admin', '/teacher', '/independent/workspace'];
function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const file = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(file) : entry.isFile() ? [file] : [];
  });
}
function urlPart(relative) { return relative.split(path.sep).map(encodeURIComponent).join('/'); }
const staticDir = path.join(output, 'static');
const releaseDir = path.join(staticDir, 'eleeveon-offline-release');
const chunks = walk(staticDir).filter(file => !file.endsWith('.map') && !file.startsWith(releaseDir + path.sep));
if (!chunks.some(file => file.endsWith('.js'))) throw Error('No compiled Next.js JavaScript found.');
const assets = chunks.map(file => '/_next/static/' + urlPart(path.relative(staticDir, file)));
if (!fs.existsSync(publicDir)) throw Error('Missing public directory; run the offline prebuild loader first.');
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
const template = fs.readFileSync(path.join(__dirname, 'offline-worker-template.cjs'), 'utf8');
const loader = fs.readFileSync(path.join(publicDir, 'sw.js'), 'utf8');
const releaseMatch = loader.match(/importScripts\("\/_next\/static\/eleeveon-offline-release\/([a-f0-9]{24})\.js"\);/);
if (!loader.includes('ELEEVEON_OFFLINE_LOADER_V1') || !releaseMatch) {
  throw Error('Missing Eleeveon prebuild loader: run npm run build.');
}
const release = releaseMatch[1];
const target = path.join(releaseDir, release + '.js');
const url = '/_next/static/eleeveon-offline-release/' + release + '.js';
if (generating) {
  // BUILD_ID and prerender-manifest.json are not yet guaranteed to exist.
  // The prebuild loader's unique release ID binds the plan to this build.
  const trailingSlash = false; // verified against the final Next config below.
  const version = crypto.createHash('sha256').update(JSON.stringify({ release, routes, assets: ordered, template, trailingSlash })).digest('hex').slice(0, 24);
  const plan = { version, routes, assets: ordered, trailingSlash };
  const worker = template.replace('/*__OFFLINE_PLAN__*/ null', JSON.stringify(plan));
  if (worker === template) throw Error('Offline worker template has no plan placeholder.');
  fs.mkdirSync(releaseDir, { recursive: true });
  fs.writeFileSync(target + '.tmp', worker);
  fs.renameSync(target + '.tmp', target);
  console.log('[eleeveon] Offline release emitted BEFORE adapter collection: ' + url);
  console.log('[eleeveon] Offline release ' + version + ': ' + routes.length + ' portal documents, ' + ordered.length + ' compiled assets.');
} else {
  // Read only. No writes to deployment assets after Next's adapter runs.
  if (!fs.existsSync(target)) throw Error('Offline release missing; compilation hook did not run.');
  const worker = fs.readFileSync(target, 'utf8');
  const match = worker.match(/const PLAN = (\{[^\r\n]*\});/);
  if (!match) throw Error('Offline release plan missing.');
  const plan = JSON.parse(match[1]);
  const manifest = JSON.parse(fs.readFileSync(path.join(output, 'prerender-manifest.json'), 'utf8'));
  const requiredServerFiles = path.join(output, 'required-server-files.json');
  const config = fs.existsSync(requiredServerFiles) ? JSON.parse(fs.readFileSync(requiredServerFiles, 'utf8')).config || {} : {};
  if (config.basePath || (config.assetPrefix && config.assetPrefix !== '/') || Boolean(config.trailingSlash) !== plan.trailingSlash) {
    throw Error('Offline opening requires the existing root-origin deployment and unchanged URL format.');
  }
  if (JSON.stringify(plan.routes) !== JSON.stringify(routes)) throw Error('Offline route plan mismatch.');
  const knownAssets = new Set(plan.assets);
  const finalAssets = new Set(ordered);
  const extra = ordered.filter(asset => !knownAssets.has(asset));
  const missing = plan.assets.filter(asset => !finalAssets.has(asset));
  if (missing.length) throw Error('Compiled offline resources disappeared: ' + missing.join(', '));
  if (extra.length) throw Error('Static resources generated too late for the offline plan: ' + extra.join(', '));
  for (const route of routes) {
    const entry = manifest.routes?.[route];
    if (!entry || entry.initialRevalidateSeconds !== false) throw Error('Offline shell must be a fully static public prerender: ' + route);
    const htmlPath = path.join(output, 'server', 'app', (route === '/' ? 'index' : route.slice(1)) + '.html');
    const html = fs.readFileSync(htmlPath, 'utf8');
    const refs = [...html.matchAll(/(?:src|href)="(\/_next\/static\/[^"?#]+)(?:[?#][^"]*)?"/g)].map(match => match[1]);
    if (!refs.length || refs.some(ref => !knownAssets.has(ref))) throw Error('Portal document refers to missing build assets: ' + route);
  }
  // Next 16.2 Vercel adapter may expose a Build Output API directory.
  // Where available, check actual deployment bytes rather than merely .next/static.
  const adapterOutput = path.join(output, 'output');
  if (process.env.VERCEL === '1' && fs.existsSync(path.join(adapterOutput, 'config.json'))) {
    const deployed = path.join(adapterOutput, 'static', url.slice(1));
    // Vercel can copy public/ separately, so inspect the imported static asset here.
    if (!fs.existsSync(deployed) || fs.readFileSync(deployed, 'utf8') !== worker) {
      throw Error('Vercel adapter output is missing or mismatches the offline worker. Deployment stopped to avoid another HTTP 404.');
    }
    console.log('[eleeveon] Vercel adapter output contains the generated release worker.');
  }
  console.log('[eleeveon] Offline release verified (no postbuild writes): ' + url);
}
