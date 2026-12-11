// Targeted Phase B tests. Run after npm install: node tests/phase-b-offline-shell.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
function load(rel, deps = {}) {
  const result = ts.transpileModule(fs.readFileSync(path.join(root, rel), 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true },
    reportDiagnostics: true,
    fileName: rel,
  });
  assert.equal(result.diagnostics.filter(d => d.category === ts.DiagnosticCategory.Error).length, 0, rel);
  const m = {exports:{}};
  new Function('module','exports','require', result.outputText)(m,m.exports,p=>p in deps?deps[p]:require(p));
  return m.exports;
}
const storage = () => { const m = new Map(); return { getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k) }; };
const localStorage = storage();
Object.defineProperty(globalThis,'localStorage',{value:localStorage,configurable:true});
Object.defineProperty(globalThis,'window',{value:{localStorage,sessionStorage:storage(),location:{origin:'https://schools.eleeveon.com'}},configurable:true});
Object.defineProperty(globalThis,'sessionStorage',{value:window.sessionStorage,configurable:true});
Object.defineProperty(globalThis,'navigator',{value:{onLine:false,serviceWorker:{controller:{}}},configurable:true});
Object.defineProperty(globalThis,'self',{value:{location:window.location},configurable:true});
const roles=load('app/lib/auth/roleRedirect.ts');
const active=load('app/lib/auth/activeMembership.ts');
const launch=load('app/lib/offline/launchResolver.ts',{'../auth/roleRedirect':roles,'../auth/activeMembership':active});
const routes=load('app/lib/offline/offlineShellRoutes.ts');
const switcher=load('app/lib/offline/roleSwitchCoordinator.ts',{'./offlineShellRoutes':routes});
const teacher={id:'teacher-membership',accountId:'account-A',role:'teacher',schoolId:'school-A',branchId:'branch-A',teacherId:'teacher-A',active:true};
const owner={id:'owner-membership',accountId:'account-A',role:'super_admin',active:true};
const input={accountId:'account-A',user:{memberships:[teacher,owner]},account:{},verifiedOffline:true};
const save=m=>localStorage.setItem('eleeveon_open_workspace',JSON.stringify({membership:m,membershipId:m.id}));
let count=0;
async function test(name,fn){await fn();count++;console.log('PASS',name);}
(async()=>{
  await test('saved signed teacher scope opens teacher portal',()=>{save(teacher);assert.equal(launch.resolveSavedLaunch(input).route,'/teacher');});
  await test('selected owner scope opens owner portal',()=>{save(owner);assert.equal(launch.resolveSavedLaunch(input).route,'/owner');});
  await test('saved role cannot cross account, school, branch or teacher identity',()=>{for(const changes of [{accountId:'B'},{schoolId:'B'},{branchId:'B'},{teacherId:'B'},{role:'super_admin'},{id:'different'}]){save({...teacher,...changes});assert.equal(launch.resolveSavedLaunch(input),null);}});
  await test('account metadata cannot add an offline role; revoked or missing memberships denied',()=>{save(teacher);assert.equal(launch.resolveSavedLaunch({...input,user:{memberships:[]},account:{memberships:[teacher]}}),null);assert.equal(launch.resolveSavedLaunch({...input,user:{memberships:[{...teacher,status:'disabled'}]}}),null);});
  await test('sole-role startup can recover a previously stored active membership',()=>{localStorage.removeItem('eleeveon_open_workspace');active.setStoredActiveMembership(teacher);assert.equal(launch.resolveSavedLaunch(input).route,'/teacher');localStorage.setItem('eleeveon_open_workspace','broken');assert.equal(launch.resolveSavedLaunch(input).route,'/teacher');});
  await test('logout removes launch hints and cannot restore unauthorized role',()=>{active.clearStoredActiveMembership();assert.equal(launch.resolveSavedLaunch(input),null);});
  await test('offline shell list covers supported school portals, launcher, login and Independent host',()=>{for(const route of ['/','/launch','/login','/select-role','/teacher','/branch-admin','/owner','/independent/workspace'])assert(routes.isOfflineShellRoute(route));assert(!routes.isOfflineShellRoute('/developer'));});
  const html=new Response('<html></html>',{headers:{'content-type':'text/html'}});
  const rsc=new Response('RSC',{headers:{'content-type':'text/x-component'}});
  await test('role switch accepts only precached HTML in a controlled browser',async()=>{window.caches={keys:async()=>['others','workbox-precache-v2-test'],open:async name=>({match:async()=>name.startsWith('workbox')?html:undefined})};await switcher.assertSwitchTargetAvailable('/teacher');navigator.serviceWorker.controller=null;await assert.rejects(switcher.assertSwitchTargetAvailable('/teacher'),/not active/);navigator.serviceWorker.controller={};});
  await test('missing HTML, RSC and non-precache documents cannot satisfy role switch',async()=>{window.caches={keys:async()=>['others'],open:async()=>({match:async()=>html})};await assert.rejects(switcher.assertSwitchTargetAvailable('/teacher'),/not been prepared/);window.caches={keys:async()=>['workbox-precache-v2-test'],open:async()=>({match:async()=>rsc})};await assert.rejects(switcher.assertSwitchTargetAvailable('/teacher'),/not been prepared/);await assert.rejects(switcher.assertSwitchTargetAvailable('//example.com'),/Invalid/);await assert.rejects(switcher.assertSwitchTargetAvailable('/developer'),/not supported/);navigator.onLine=true;await switcher.assertSwitchTargetAvailable('/developer');navigator.onLine=false;});
  let options;
  const fakeDefault=[{options:{cacheName:'static-image-assets'}},{options:{cacheName:'cross-origin'}},{options:{cacheName:'apis'}},{options:{cacheName:'others'}}];
  load('next.config.ts',{'next-pwa':opts=>{options=opts;return config=>config;},'next-pwa/cache':fakeDefault,'./app/lib/offline/offlineShellRoutes':routes});
  await test('all public route shells are build-versioned and reconnect does not auto-reload',()=>{for(const route of routes.OFFLINE_SHELL_ROUTES)assert(options.additionalManifestEntries.some(x=>x.url===route&&x.revision));assert.equal(options.cacheStartUrl,false);assert.equal(options.dynamicStartUrl,false);assert.equal(options.reloadOnOnline,false);assert(options.ignoreURLParametersMatching.some(r=>r.test('license')));assert(!options.ignoreURLParametersMatching.some(r=>r.test('_rsc')));});
  await test('API and RSC requests stay network-only, generic response caching removed',()=>{const rule=options.runtimeCaching[1];assert.equal(rule.handler,'NetworkOnly');for(const [url,headers,destination] of [['https://api.example.com/auth/me',{},''],['https://schools.eleeveon.com/api/private',{},''],['https://schools.eleeveon.com/teacher?_rsc=test',{},''],['https://schools.eleeveon.com/teacher',{rsc:'1'},''],['https://api.example.com/a.png',{authorization:'Bearer test'},'image']])assert(rule.urlPattern({url:new URL(url),request:{headers:new Headers(headers),destination}}));assert(!options.runtimeCaching.some(r=>['cross-origin','others','apis'].includes(r.options?.cacheName)));});
  console.log(`Phase B: ${count} isolated test groups passed. Real service-worker/browser tests remain required.`);
})().catch(e=>{console.error(e);process.exitCode=1;});
