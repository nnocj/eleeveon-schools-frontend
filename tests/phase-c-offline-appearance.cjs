// Isolated checks of the existing appearance functions and actual settings resolver.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
function load(rel, deps = {}, extra = '') {
  const result = ts.transpileModule(fs.readFileSync(path.join(root, rel), 'utf8') + '\n' + extra, {
    compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React,esModuleInterop:true},
    reportDiagnostics:true,fileName:rel,
  });
  assert.equal(result.diagnostics.filter(d=>d.category===ts.DiagnosticCategory.Error).length,0,rel);
  const m={exports:{}};
  new Function('module','exports','require',result.outputText)(m,m.exports,p=>p in deps?deps[p]:require(p));
  return m.exports;
}
const storage=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k),clear:()=>m.clear()};};
const localStorage=storage(), sessionStorage=storage();
Object.defineProperty(globalThis,'window',{value:{localStorage,sessionStorage,dispatchEvent:()=>{}},configurable:true});
Object.defineProperty(globalThis,'navigator',{value:{onLine:false},configurable:true});
const style=()=>{const m=new Map();return {setProperty:(k,v,p)=>m.set(k,[String(v),p||'']),getPropertyValue:k=>m.get(k)?.[0]||'',getPropertyPriority:k=>m.get(k)?.[1]||'',removeProperty:k=>m.delete(k)};};
const classes=new Set(), attrs=new Map();
const el={style:style(),dataset:{},classList:{add:(...v)=>v.forEach(x=>classes.add(x)),remove:(...v)=>v.forEach(x=>classes.delete(x)),toggle:(v,on)=>on?classes.add(v):classes.delete(v)},setAttribute:(k,v)=>attrs.set(k,v),removeAttribute:k=>attrs.delete(k)};
const meta={setAttribute:()=>{}};
Object.defineProperty(globalThis,'document',{value:{documentElement:el,body:{style:style()},querySelector:()=>meta},configurable:true});
globalThis.getComputedStyle=()=>el.style;
globalThis.CustomEvent=class {constructor(type,options){this.type=type;this.detail=options?.detail;}};
const scope=load('app/lib/theme/appearanceScope.ts');
const scoped=load('app/lib/theme/applyScopedAppearance.ts',{'./appearanceScope':scope});
const local=load('app/lib/theme/localPortalAppearance.ts');
const react={createContext:()=>({Provider:'provider'}),useState:v=>[v,()=>{}],useCallback:f=>f,useEffect:()=>{},useMemo:f=>f(),useRef:v=>({current:v}),createElement:(type,props)=>({type,props})};
const runtime=load('app/components/LocalAppearanceRuntime.tsx',{react,'../context/active-membership-context':{},'../context/account-context':{},'../context/settings-context':{},'../context/theme-context':{},'../lib/design':{},'../lib/theme/localPortalAppearance':local},'export { applyWorkspaceBrandAccent };');
let rows=[], writes=0;
const db={schoolBranchSettings:{toArray:async()=>rows,put:async()=>{writes++;},add:async()=>{writes++;}}};
const settings=load('app/context/settings-context.tsx',{react,'../lib/db':{db},'../lib/auth/activeMembership':{getStoredActiveMembership:()=>null},'../lib/sync/syncUtils':{},'../lib/constants/syncStatus':{SyncStatus:{PENDING:0,SYNCED:1,FAILED:2,CONFLICT:3}},'../lib/theme/appearanceScope':scope,'../lib/theme/applyScopedAppearance':scoped},'export { findExactBranchSettings };');
const a={accountId:'account-A',schoolId:'school-A',branchId:'branch-A'};
const teacher={...a,role:'teacher',id:'membership-A'};
const row={...a,id:'settings-A',primaryColor:'#9224bc',theme:'dark',fontSize:17,updatedAt:100,version:1,synced:1};
const cacheKey='eleeveon_cached_settings:account-A:school-A:branch-A';
const cache=r=>localStorage.setItem(cacheKey,JSON.stringify(r));
const reset=()=>{rows=[];localStorage.clear();sessionStorage.clear();};
let count=0;
async function test(name,fn){reset();await fn();console.log('PASS',name);count++;}
(async()=>{
 await test('exact UUID branch scope; owner/developer exclude branch scope',()=>{const x=scope.appearanceIdentityFor({...teacher,schoolId:'b66d170d-35e7-4c68-9c98-0497a7bb90f4'});assert.equal(x.schoolId,'b66d170d-35e7-4c68-9c98-0497a7bb90f4');for(const role of ['owner','developer'])assert.equal(scope.appearanceIdentityFor({...teacher,role}).branchId,null);});
 await test('offline Dexie data wins over stale cache and other tenant rows',async()=>{rows=[{...row,accountId:'B',updatedAt:1000,primaryColor:'#ff0000'},row];cache({settings:{...row,primaryColor:'#0000ff'}});assert.equal((await settings.findExactBranchSettings(a)).primaryColor,row.primaryColor);});
 await test('valid exact cached row restores when Dexie row absent; legacy flat row remains supported',async()=>{for(const shape of [{...a,settings:row},row]){cache(shape);assert.equal((await settings.findExactBranchSettings(a)).primaryColor,row.primaryColor);}});
 await test('wrong tenant, branch, missing id and deleted cache rows rejected',async()=>{for(const changed of [{accountId:'B'},{schoolId:'B'},{branchId:'B'},{accountId:undefined},{id:undefined},{isDeleted:true}]){cache({settings:{...row,...changed}});assert.equal(await settings.findExactBranchSettings(a),null);}});
 await test('null, malformed and incomplete envelopes do not fabricate settings',async()=>{for(const shape of [{...a,settings:null},{...a,settings:'invalid'},{...a,settings:[]},{...a}]){cache(shape);assert.equal(await settings.findExactBranchSettings(a),null);}localStorage.setItem(cacheKey,'broken');assert.equal(await settings.findExactBranchSettings(a),null);});
 await test('cached row cannot resurrect a locally deleted settings row',async()=>{rows=[{...row,isDeleted:true}];cache({settings:row});assert.equal(await settings.findExactBranchSettings(a),null);});
 await test('provider displays temporary default without persisting a synthetic settings record',async()=>{cache({...a,settings:null});const provider=settings.SettingsProvider({children:null}).props.value;const result=await provider.hydrateSettingsForMembership(teacher);assert.equal(result.primaryColor,scoped.PLATFORM_APPEARANCE_DEFAULTS.primaryColor);assert.equal(JSON.parse(localStorage.getItem(cacheKey)).settings,null);assert.equal(JSON.parse(localStorage.getItem('eleeveon_current_workspace_settings')).settings,null);assert.equal(writes,0);});
 await test('provider restores and caches real branding without writing school records',async()=>{rows=[row];const provider=settings.SettingsProvider({children:null}).props.value;const result=await provider.hydrateSettingsForMembership(teacher);assert.equal(result.primaryColor,row.primaryColor);assert.equal(JSON.parse(localStorage.getItem(cacheKey)).settings.id,row.id);assert.equal(writes,0);});
 await test('personal mode survives reopening and is scoped to user, account, role, school and branch',()=>{const context={...a,userId:'teacher-A',roleKey:'branch-admin'};const key=local.getLocalSettingsStorageKey(context);local.saveLocalPortalSettings(key,{...local.DEFAULT_LOCAL_PORTAL_SETTINGS,appearanceMode:'dark',density:'compact'});assert.equal(local.readLocalPortalSettings(local.getLocalSettingsStorageKey({...context,roleKey:'branch_admin'})).appearanceMode,'dark');for(const changed of [{userId:'B'},{accountId:'B'},{schoolId:'B'},{branchId:'B'},{roleKey:'teacher'}])assert.equal(local.readLocalPortalSettings(local.getLocalSettingsStorageKey({...context,...changed})).appearanceMode,'system');});
 await test('Light, Dark and Default mode keep branch accent and respect default mode',()=>{scoped.applyAppearanceForRole({...teacher,settings:row});for(const mode of ['light','dark','system']){const result=local.applyLocalPortalSettings({...local.DEFAULT_LOCAL_PORTAL_SETTINGS,appearanceMode:mode},{sharedDefaultMode:row.theme,sharedPrimaryColor:row.primaryColor,sharedFontSize:row.fontSize});runtime.applyWorkspaceBrandAccent(row.primaryColor);assert.equal(result.resolvedMode,mode==='system'?'dark':mode);for(const key of ['--primary-color','--eds-primary','--branch-primary','--ba-primary'])assert.equal(el.style.getPropertyValue(key),row.primaryColor);}});
 await test('switching to another branch or platform replaces prior brand',()=>{for(const [membership,color] of [[teacher,row.primaryColor],[{...teacher,branchId:'B'},'#16834b'],[{role:'developer',accountId:'B'},scoped.PLATFORM_APPEARANCE_DEFAULTS.primaryColor]]){const result=scoped.applyAppearanceForRole({...membership,settings:{primaryColor:color}});runtime.applyWorkspaceBrandAccent(result.primaryColor);assert.equal(el.style.getPropertyValue('--eds-primary'),color);}});
 console.log(`Phase C: ${count} isolated test groups passed. Actual browser offline appearance remains to be verified.`);
})().catch(error=>{console.error(error);process.exitCode=1;});
