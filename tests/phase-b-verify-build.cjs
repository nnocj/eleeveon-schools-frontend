// Run AFTER npm run build. Verifies actual emitted Workbox manifest, not the config alone.
const fs=require('node:fs');const path=require('node:path');const assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
const worker=fs.readFileSync(path.join(root,'public','sw.js'),'utf8');
const expected=['/','/launch','/login','/select-role','/owner','/branch-admin','/teacher','/independent/workspace','/manifest.json','/icons/icon-192.png','/icons/icon-512.png','/favicon.ico'];
const urls=new Set([...worker.matchAll(/(?:\burl|["']url["'])\s*:\s*["']([^"']+)["']/g)].map(m=>m[1]));
for(const route of expected)assert(urls.has(route),`Missing precache URL ${route}; do not deploy until checked.`);
const staticRoot=path.join(root,'.next','static');
assert(fs.existsSync(staticRoot),'Missing .next/static; run production build first.');
function walk(dir){return fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path.join(dir,e.name)):[path.join(dir,e.name)]);}
const files=walk(staticRoot).filter(p=>/\.(js|css)$/.test(p));
const encoded=p=>p.split(path.sep).map(encodeURIComponent).join('/');
assert(files.length>0,'No JS/CSS output');
const missing=files.filter(p=>{const relative=path.relative(staticRoot,p);return !urls.has('/_next/static/'+relative.split(path.sep).join('/'))&&!urls.has('/_next/static/'+encoded(relative));});
if(missing.length){console.error('Uncached JS/CSS files:',missing.map(p=>path.relative(root,p)));process.exitCode=1;}
else console.log(`PASS: ${expected.length} public resources and ${files.length} emitted JS/CSS files are in the generated precache manifest.`);
