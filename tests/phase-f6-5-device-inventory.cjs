const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
const root=path.resolve(__dirname,'..');
let index,slots,effects,listener,gen,api,requests,confirmed,storage,cleanups;
const react={useState(init){const i=index++;if(!(i in slots))slots[i]=init;return[slots[i],v=>{slots[i]=typeof v==='function'?v(slots[i]):v}]},useRef(init){const i=index++;if(!(i in slots))slots[i]={current:init};return slots[i]},useEffect(fn){const i=index++;if(!(i in slots)){slots[i]=true;effects.push(fn)}}};
const jsx=(type,props)=>({type,props});
const deps={'react':react,'react/jsx-runtime':{jsx,jsxs:jsx},'../../lib/platformApi':{apiRequest:(...args)=>{requests.push(args);return api(...args)}},'../../lib/auth/sessionGeneration':{getSessionGeneration:()=>gen,isSessionGenerationCurrent:g=>g===gen,subscribeToSessionGeneration:f=>{listener=f;return()=>{listener=null}}}};
const rel='app/owner/components/LicensedDevices.tsx';const out=ts.transpileModule(fs.readFileSync(path.join(root,rel),'utf8'),{fileName:rel,compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},reportDiagnostics:true});assert.equal(out.diagnostics.filter(d=>d.category===ts.DiagnosticCategory.Error).length,0);const m={exports:{}};new Function('module','exports','require',out.outputText)(m,m.exports,p=>deps[p]||require(p));
const Component=m.exports.default;
const item=(deviceId,extra={})=>({deviceId,name:deviceId,deviceStatus:'active',activationStatus:'active',canRelease:true,revoked:false,...extra});
const data={accountId:'a',licenses:[{id:'l',status:'active',edition:'independent_multi_device',activeDevices:3,activeActivations:3,deviceLimit:5,activationLimit:5,installations:[item('current'),item('other'),item('revoked',{revoked:true})]}]};
function render(){index=0;effects=[];const tree=Component({accountId:'a'});for(const f of effects){const c=f();if(c)cleanups.push(c)}return tree}
function reset(){slots=[];gen=1;requests=[];confirmed=true;cleanups=[];api=async()=>data;storage={};global.localStorage={getItem:()=> 'current'};global.window={confirm:()=>confirmed,addEventListener:(k,f)=>storage[k]=f,removeEventListener:k=>delete storage[k]};render()}
function flatten(x){if(Array.isArray(x))return x.flatMap(flatten);if(x&&typeof x==='object')return [x,...flatten(x.props?.children)];return []}
function text(x){if(Array.isArray(x))return x.map(text).join('');if(x&&typeof x==='object')return text(x.props?.children);return typeof x==='string'||typeof x==='number'?String(x):''}
function buttons(tree,label){return flatten(tree).filter(x=>x.type==='button'&&text(x)===label)}
async function click(label){const btn=buttons(render(),label)[0];assert(btn,`Missing ${label}`);btn.props.onClick();await new Promise(r=>setImmediate(r));}
let n=0;async function test(name,f){reset();await f();for(const c of cleanups)c();n++;console.log('PASS',name)}
(async()=>{
await test('no startup network dependency; explicit owner inventory load',async()=>{assert.equal(requests.length,0);await click('Load devices');assert.equal(requests[0][0],'/licenses/owned-devices');assert.equal(requests[0][1].cache,'no-store');assert(text(render()).includes('Devices 3 / 5'));assert.equal(buttons(render(),'Release slot').length,1)});
await test('foreign inventory response is not displayed',async()=>{api=async()=>({...data,accountId:'b'});await click('Load devices');assert(text(render()).includes('account mismatch'));assert.equal(buttons(render(),'Release slot').length,0)});
await test('release requires confirmation, submits exact identifiers and reloads',async()=>{await click('Load devices');confirmed=false;await click('Release slot');assert.equal(requests.length,1);confirmed=true;api=async p=>p==='/licenses/deactivate'?{deactivated:true,licenseId:'l',deviceId:'other'}:data;await click('Release slot');assert.equal(requests.length,3);assert.deepEqual(JSON.parse(requests[1][1].body),{licenseId:'l',deviceId:'other'});assert(text(render()).includes('Slot released on the server'))});
await test('late inventory after session change is discarded',async()=>{let finish;api=()=>new Promise(r=>finish=r);buttons(render(),'Load devices')[0].props.onClick();gen++;listener();finish(data);await new Promise(r=>setImmediate(r));assert(text(render()).includes('Session changed'));assert.equal(buttons(render(),'Release slot').length,0);assert(buttons(render(),'Load devices')[0].props.disabled)});
await test('unconfirmed release does not report success',async()=>{await click('Load devices');api=async()=>({deactivated:false});await click('Release slot');assert(text(render()).includes('Release could not be confirmed'));assert(!text(render()).includes('Slot released on the server'))});
console.log(`Phase F6.5 frontend: ${n} isolated component groups passed.`);
})().catch(e=>{console.error(e);process.exitCode=1});
