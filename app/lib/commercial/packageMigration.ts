import {assertNoUnmappedFinanceAssessmentStores} from "../independent/financeAssessmentRecoveryCompatibility";
/** Read-only migration staging. This file never opens, writes or activates a destination database. */
import {DOMAIN_STORES} from '../db/modules';
import {encryptSchoolArchive,decryptSchoolArchive,type SchoolArchive,type EncryptedArchive,type TableArchive} from '../independent/archive';
import {validateAccountBoundSnapshot} from '../independent/backupVerification';
import {assertDriveSnapshotIsolation} from '../independent/driveIsolation';
import {inspectMedia} from '../independent/mediaIntegrity';
import {validateSnapshotJournalBaseline} from '../independent/snapshotJournalBaseline';
import {SNAPSHOT_SCHOOL_STORES} from '../independent/accountScopedSnapshot';
const digest=async(value:unknown)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(value)))),b=>b.toString(16).padStart(2,'0')).join('');
export const MIGRATION_TABLES = ['schools','branches','organizations','academicStructures','academicPeriods','classes','subjects','programs','curriculums','curriculumPathways','curriculumSubjects','classSubjects','subjectPrerequisites','studentCurriculums','subjectOfferings','assignments','classTeachers','studentEnrollments','students','teachers','parents','studentParents','gradingStructures','gradeRules','assessmentStructures','assessmentStructureItems','assessmentApplicabilities','assessmentComponents','assessmentEntries','computedResults','attendance','studentAttendanceSummaries','teacherAttendance','reportCards','reportCardItems','reportCardTemplates','reportCardTemplateSettings','reportCardTemplateAssignments','studentReportSnapshots','studentPromotions','schoolCurrencySettings','feeStructures','payments','incomes','expenses','studentFeeInvoices','studentFeeInvoiceItems','studentFeePayments','staffPayrollProfiles','payrollRuns','payrollItems','staffPaymentRecords'] as const;
export type Deployment='cloud'|'essential'|'multi';
export type SourceIdentity={kind:'package_migration_source_v1';accountId:string;userId:string;membershipId:string;entitlementId:string;entitlementVersion:number;source:Deployment;licenseId:string|null;studentLimit:number|null;activationAllowed:false};
type Row=Record<string,unknown>;
type Inventory={table:string;deleted:boolean;count:number};
type CloudRow={id:string;accountId:string;tableName:string;localId:string;cloudId:string|null;version:number;updatedAt:number;isDeleted:boolean;payload:Row};
export type CloudSource=SourceIdentity&{inventory:Inventory[];records:CloudRow[];capturedAt:string;consistentServerSnapshot:true};
const names=new Set<string>(MIGRATION_TABLES),limit=5000,maxBytes=8*1024*1024;
const plain=(v:unknown):v is Row=>!!v&&typeof v==='object'&&!Array.isArray(v);
const id=(v:unknown):v is string=>typeof v==='string'&&v.length>0&&v.length<=160;
const safe=(v:unknown,depth=0):boolean=>depth<=40&&(Array.isArray(v)?v.every(x=>safe(x,depth+1)):plain(v)?Object.entries(v).every(([k,x])=>!(/^(?:__proto__|prototype|constructor|__eleeveonType|password|passwordHash|refreshToken|refreshTokenHash|accessToken|secret|secretHash|keyHash|apiKey|privateKey|licenseKey|credentials)$/i.test(k))&&safe(x,depth+1)):v===null||typeof v==='string'||typeof v==='boolean'||typeof v==='number'&&Number.isFinite(v));
const check=(v:unknown,m:string)=>{if(!v)throw Error(m);};
export function validateMigrationIdentity(raw:unknown):SourceIdentity{
 check(plain(raw),'Invalid source identity');const x=raw as SourceIdentity;
 check(x.kind==='package_migration_source_v1'&&x.activationAllowed===false&&[x.accountId,x.userId,x.membershipId,x.entitlementId].every(id)&&Number.isSafeInteger(x.entitlementVersion)&&x.entitlementVersion>=1&&(x.studentLimit===null||Number.isSafeInteger(x.studentLimit)&&x.studentLimit>0)&&['cloud','essential','multi'].includes(x.source)&&(x.source==='cloud'?x.licenseId===null:typeof x.licenseId==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x.licenseId)),'Invalid source identity');return x;
}
export function sameMigrationIdentity(a:SourceIdentity,b:SourceIdentity){return (['accountId','userId','membershipId','entitlementId','entitlementVersion','source','licenseId','studentLimit'] as const).every(k=>a[k]===b[k]);}
const refTable:Record<string,string>={schoolId:'schools',branchId:'branches',organizationId:'organizations',currentClassId:'classes',classId:'classes',subjectId:'subjects',studentId:'students',teacherId:'teachers',parentId:'parents',academicStructureId:'academicStructures',academicPeriodId:'academicPeriods',curriculumId:'curriculums',curriculumSubjectId:'curriculumSubjects',classSubjectId:'classSubjects',programId:'programs',pathwayId:'curriculumPathways',gradingStructureId:'gradingStructures',assessmentStructureId:'assessmentStructures',assessmentStructureItemId:'assessmentStructureItems',reportCardId:'reportCards',parentOrganizationId:'organizations',invoiceId:'studentFeeInvoices',feeStructureId:'feeStructures',payrollRunId:'payrollRuns',payrollProfileId:'staffPayrollProfiles',payrollItemId:'payrollItems'};
type Candidate={table:string;id:string;row:Row;sourceCloud?:{id:string;cloudId:string|null;version:number;updatedAt:number;isDeleted:boolean}};
export type MigrationReport={source:Deployment;destination:Deployment;accountId:string;sourceDigest:string;candidateDigest:string;sourceRows:number;stagedRows:number;deletedRows:number;students:number;unsupported:Array<{table:string;count:number}>;issues:string[];preservedMediaCount?:number;preservedIndependentCount?:number;sourceStillWritable:true;activationAllowed:false};
export type MigrationStage={identity:SourceIdentity;report:MigrationReport;candidate:Array<{table:string;key:string;value:Row;cloudPush?:{tableName:string;localId:string;version:number;updatedAt:number;isDeleted:boolean;payload:Row};sourceCloud?:Candidate['sourceCloud']}>;journalBaseline?:SchoolArchive['journalBaseline'];preservedMedia?:{tables:TableArchive[];verified:number;digest:string};preservedIndependent?:{tables:TableArchive[];rows:number;digest:string}};
/** Preserve verified local media as a separate, non-installable attachment. No
 * remote URL is fetched, no binary is posted to the backend, and unresolved media
 * still blocks future cutover. */
const mediaSafe=(v:unknown,depth=0):boolean=>depth<=40&&(Array.isArray(v)?v.every(x=>mediaSafe(x,depth+1)):plain(v)?(v.__eleeveonType==='undefined'?Object.keys(v).length===1:v.__eleeveonType==='blob'?Object.keys(v).length===3&&typeof v.mime==='string'&&typeof v.data==='string':Object.entries(v).every(([k,x])=>!(/^(?:__proto__|prototype|constructor|__eleeveonType|password|passwordHash|refreshToken|refreshTokenHash|accessToken|secret|secretHash|keyHash|apiKey|privateKey|licenseKey|credentials)$/i.test(k))&&mediaSafe(x,depth+1))):safe(v,depth));
async function preserveLocalMedia(tables:TableArchive[],accountId:string):Promise<MigrationStage['preservedMedia']>{
 const selected=tables.filter(t=>['mediaAssets','mediaBlobs'].includes(t.name)&&t.rows.length>0);
 if(!selected.length)return undefined;
 if(selected.length!==2)return undefined;
 for(const t of selected){const seen=new Set<unknown>();if(t.keyPath!=='id'||t.autoIncrement!==(t.name==='mediaBlobs'))return undefined;for(const r of t.rows){if(!plain(r.value)||r.value.accountId!==accountId||r.value.id!==r.key||seen.has(r.key)||!mediaSafe(r.value)||!(t.name==='mediaAssets'?id(r.key):Number.isSafeInteger(r.key)&&Number(r.key)>0))return undefined;seen.add(r.key);}}
 const inspection=await inspectMedia({format:'eleeveon-independent-snapshot',version:1,createdAt:'1970-01-01T00:00:00.000Z',database:'migration-media-preservation',indexedDBVersion:1,accountId,tables:selected,notes:[]});
 if(inspection.corrupted||inspection.missing||inspection.unverified||inspection.verified!==selected.find(t=>t.name==='mediaAssets')!.rows.length)return undefined;
 const copy=structuredClone(selected);return {tables:copy,verified:inspection.verified,digest:await digest(copy)};
}
const localEncodedSafe=(v:unknown,depth=0):boolean=>{
 if(depth>40)return false;if(Array.isArray(v))return v.every(x=>localEncodedSafe(x,depth+1));if(!plain(v))return safe(v,depth);
 const k=v.__eleeveonType;if(k!==undefined){if(k==='undefined')return Object.keys(v).length===1;if(k==='date')return Object.keys(v).length===2&&typeof v.value==='string'&&Number.isFinite(Date.parse(v.value));return false;}
 return Object.entries(v).every(([key,x])=>!(/^(?:__proto__|prototype|constructor|__eleeveonType|password|passwordHash|refreshToken|refreshTokenHash|accessToken|secret|secretHash|keyHash|apiKey|privateKey|licenseKey|credentials)$/i.test(key))&&localEncodedSafe(x,depth+1));
};
async function preserveIndependentTables(tables:TableArchive[],accountId:string){
 const selected=tables.filter(t=>t.rows.length&&!names.has(t.name)&&!['mediaAssets','mediaBlobs'].includes(t.name)&&SNAPSHOT_SCHOOL_STORES.has(t.name)&&DOMAIN_STORES[t.name]?.split(',')[0]==='id');
 if(!selected.length)return undefined;const seen=new Set<string>();let rows=0;
 for(const t of selected){check(t.keyPath==='id'&&!t.autoIncrement&&!seen.has(t.name),'Independent-only store schema mismatch');seen.add(t.name);const keys=new Set<string>();for(const r of t.rows){check(id(r.key)&&plain(r.value)&&r.value.id===r.key&&r.value.accountId===accountId&&!keys.has(r.key)&&localEncodedSafe(r.value),'Independent-only row requires reconciliation');keys.add(r.key as string);rows++;check(rows<=100000,'Independent attachment row limit exceeded');}}
 const copy=structuredClone(selected);return {tables:copy,rows,digest:await digest(copy)};
}
async function verifyPreservedIndependent(stage:MigrationStage){
 if(!stage.preservedIndependent){check(stage.report.preservedIndependentCount===undefined,'Missing Independent attachment');return;}
 check(stage.identity.source!=='cloud'&&stage.report.destination!=='cloud','Independent-only attachment cannot enter Cloud');const p=await preserveIndependentTables(stage.preservedIndependent.tables,stage.identity.accountId);
 check(p&&p.tables.length===stage.preservedIndependent.tables.length&&p.rows===stage.preservedIndependent.rows&&p.digest===stage.preservedIndependent.digest&&stage.report.preservedIndependentCount===p.rows,'Independent-only attachment integrity changed');
}
const stageFingerprint=(stage:Pick<MigrationStage,'candidate'|'journalBaseline'|'preservedMedia'|'preservedIndependent'>)=>digest({candidate:stage.candidate,journalBaseline:stage.journalBaseline??null,...(stage.preservedMedia?{preservedMedia:stage.preservedMedia}:{}),...(stage.preservedIndependent?{preservedIndependent:stage.preservedIndependent}:{})});
async function verifyPreservedMedia(stage:MigrationStage){if(!stage.preservedMedia)return;const p=await preserveLocalMedia(stage.preservedMedia.tables,stage.identity.accountId);check(p&&p.verified===stage.preservedMedia.verified&&p.digest===stage.preservedMedia.digest&&stage.report.preservedMediaCount===p.verified,'Media preservation integrity changed');}
function checkRow(table:string,key:unknown,value:unknown,accountId:string,localEncoded=false){
 check(names.has(table)&&DOMAIN_STORES[table]?.split(',')[0]==='id','Destination table or key requires mapping');check(id(key)&&plain(value)&&value.id===key&&value.accountId===accountId&&(localEncoded?localEncodedSafe(value):safe(value)),'Record identity or payload requires reconciliation');return value as Row;
}
export async function stagePackageMigration(identityRaw:unknown,destination:Deployment,source:CloudSource|SchoolArchive,destinationLimit:number|null):Promise<MigrationStage>{
 const identity=validateMigrationIdentity(identityRaw);check(['cloud','essential','multi'].includes(destination)&&destination!==identity.source,'Select a different deployment');check(destinationLimit===null||Number.isSafeInteger(destinationLimit)&&destinationLimit>0,'Invalid illustrative student capacity');
 check(new TextEncoder().encode(JSON.stringify(source)).length<=maxBytes,'Migration source exceeds staging size limit');
 const rows:Candidate[]=[],counts=new Map<string,number>(),issues=new Set<string>();let total=0,journalBaseline:SchoolArchive['journalBaseline'],preservedMedia:MigrationStage['preservedMedia'],preservedIndependent:MigrationStage['preservedIndependent'];
 if(identity.source==='cloud'){
  const x=source as CloudSource;check(sameMigrationIdentity(identity,validateMigrationIdentity(x))&&x.consistentServerSnapshot===true&&Number.isFinite(Date.parse(x.capturedAt))&&Array.isArray(x.inventory)&&Array.isArray(x.records),'Cloud source identity mismatch');
  const seen=new Set<string>(),expected=new Map<string,number>();
  for(const item of x.inventory){check(id(item.table)&&typeof item.deleted==='boolean'&&Number.isSafeInteger(item.count)&&item.count>0,'Invalid Cloud inventory');const k=JSON.stringify([item.table,item.deleted]);check(!seen.has(k),'Duplicate Cloud inventory');seen.add(k);total+=item.count;counts.set(item.table,(counts.get(item.table)??0)+item.count);if(names.has(item.table))expected.set(k,item.count);}
  for(const r of x.records){const p=checkRow(r.tableName,r.localId,r.payload,identity.accountId);check(r.accountId===identity.accountId&&id(r.id)&&(r.cloudId===null||id(r.cloudId))&&Number.isSafeInteger(r.version)&&r.version>=1&&Number.isSafeInteger(r.updatedAt)&&r.updatedAt>=0&&typeof r.isDeleted==='boolean','Invalid Cloud revision');const k=JSON.stringify([r.tableName,r.isDeleted]);check((expected.get(k)??0)>0,'Cloud inventory mismatch');expected.set(k,expected.get(k)!-1);rows.push({table:r.tableName,id:r.localId,row:{...p,version:r.version,updatedAt:r.updatedAt,isDeleted:r.isDeleted},sourceCloud:{id:r.id,cloudId:r.cloudId,version:r.version,updatedAt:r.updatedAt,isDeleted:r.isDeleted}});}
  check([...expected.values()].every(n=>n===0),'Cloud inventory incomplete');issues.add('Cloud offline queues and non-SyncRecord data are not verified.');
 }else{
  const x=source as SchoolArchive;const expected=`EleeveonIndependentDB_${identity.licenseId}_baseline_v1`;
  validateAccountBoundSnapshot(x,expected,identity.accountId);assertDriveSnapshotIsolation(x,identity.accountId);check(x.indexedDBVersion===10,'Source is not the current Independent baseline');
  preservedMedia=await preserveLocalMedia(x.tables,identity.accountId);if(preservedMedia)issues.add('Verified local media retained in encrypted staging attachment; destination installation and external media transfer remain unresolved.');
  if(destination!=='cloud')preservedIndependent=await preserveIndependentTables(x.tables,identity.accountId);
  if(x.journalBaseline)journalBaseline=validateSnapshotJournalBaseline(x.journalBaseline,identity.accountId);else issues.add('Managed journal checkpoint evidence missing.');
  for(const t of x.tables){total+=t.rows.length;counts.set(t.name,t.rows.length);if(!names.has(t.name))continue;check(t.keyPath==='id'&&!t.autoIncrement,'Source store key differs');for(const r of t.rows){const p=checkRow(t.name,r.key,r.value,identity.accountId,destination!=='cloud');rows.push({table:t.name,id:r.key as string,row:p});}}
  if(!Array.isArray(x.notes)||x.notes.some(n=>typeof n==='string'&&n.includes('excluded populated stores:')&&!n.endsWith('none')))issues.add('Source archive reports excluded populated stores.');
  issues.add('Archive age, current device queues and authoritative writer state are not verified.');
 }
 // Dedicated records require explicit mapping and preservation before staging.
 assertNoUnmappedFinanceAssessmentStores([...counts].filter(([,count])=>count>0).map(([table])=>table));
 check(rows.length<=limit&&total<=100000,'Migration row limit exceeded');
 const byTable=new Map<string,Map<string,Candidate>>(),cloudIds=new Set<string>();
 for(const r of rows){const table=byTable.get(r.table)??new Map<string,Candidate>();check(!table.has(r.id),'Duplicate local record identity');table.set(r.id,r);byTable.set(r.table,table);if(r.sourceCloud){const k=JSON.stringify([r.table,r.sourceCloud.cloudId??r.sourceCloud.id]);check(!cloudIds.has(k),'Ambiguous Cloud record identity');cloudIds.add(k);}}
 let dangling=0,crossScope=0;for(const r of rows){if(r.row.isDeleted===true)continue;for(const [field,table] of Object.entries(refTable)){const v=r.row[field];if(v==null||v==='')continue;if(!id(v)){dangling++;continue;}const target=byTable.get(table)?.get(v);if(!target||target.row.isDeleted===true){dangling++;continue;}if(field!=='schoolId'&&r.row.schoolId&&target.row.schoolId&&r.row.schoolId!==target.row.schoolId)crossScope++;if(field!=='branchId'&&r.row.branchId&&target.row.branchId&&r.row.branchId!==target.row.branchId)crossScope++;}}
 if(dangling)issues.add(`${dangling} unresolved indexed relationship(s).`);if(crossScope)issues.add(`${crossScope} conflicting school/branch relationship(s).`);
 if(rows.some(r=>r.table==='studentFeePayments'&&(r.row.paymentIntentId||r.row.paymentTransactionId||r.row.providerReference)))issues.add('Provider-linked school fee payments require separate provider reconciliation; no payment operation is authorized.');
 if(rows.some(r=>['staffPayrollProfiles','payrollItems','staffPaymentRecords'].includes(r.table)&&r.row.staffUserId))issues.add('Payroll staff user links require destination membership reconciliation.');
 const preservedLocalNames=new Set(preservedIndependent?.tables.map(t=>t.name)??[]);if(destination!=='cloud'&&preservedMedia)for(const t of preservedMedia.tables)preservedLocalNames.add(t.name);const unsupported=[...counts].filter(([table,count])=>!names.has(table)&&!preservedLocalNames.has(table)&&count>0).map(([table,count])=>({table,count}));if(unsupported.length)issues.add('Populated unsupported stores require separate mapping and preservation.');
 const students=rows.filter(r=>r.table==='students'&&r.row.isDeleted!==true).length;if(destinationLimit!==null&&students>destinationLimit)issues.add('Proposed destination student capacity is insufficient.');
 const candidate:MigrationStage['candidate']=rows.map(r=>({table:r.table,key:r.id,value:r.row,...(r.sourceCloud?{sourceCloud:r.sourceCloud}:{}),...(destination==='cloud'?(()=>{check(Number.isSafeInteger(r.row.version)&&Number(r.row.version)>=1&&Number.isSafeInteger(r.row.updatedAt)&&Number(r.row.updatedAt)>=0&&typeof r.row.isDeleted==='boolean','Missing local revision metadata');return {cloudPush:{tableName:r.table,localId:r.id,version:Number(r.row.version),updatedAt:Number(r.row.updatedAt),isDeleted:r.row.isDeleted as boolean,payload:r.row}};})():{})})).sort((a,b)=>a.table.localeCompare(b.table)||a.key.localeCompare(b.key));
 issues.add('No source write suspension, media transfer, destination entitlement or cutover authorization has been verified.');
 const report:MigrationReport={source:identity.source,destination,accountId:identity.accountId,sourceDigest:await digest(source),candidateDigest:await stageFingerprint({candidate,journalBaseline,preservedMedia,preservedIndependent}),sourceRows:total,stagedRows:rows.length,deletedRows:rows.filter(r=>r.row.isDeleted===true).length,students,unsupported,issues:[...issues],...(preservedMedia?{preservedMediaCount:preservedMedia.verified}:{}),...(preservedIndependent?{preservedIndependentCount:preservedIndependent.rows}:{}),sourceStillWritable:true,activationAllowed:false};
 return {identity,report,candidate,...(journalBaseline?{journalBaseline}:{}),...(preservedMedia?{preservedMedia}:{}),...(preservedIndependent?{preservedIndependent}:{})};
}
/** Separate staging-only archive namespace; never a restorable school DB. */
export async function encryptMigrationStage(stage:MigrationStage,passphrase:string){
 check(passphrase.length>=12&&passphrase.length<=256,'Passphrase must contain 12–256 characters');check(stage.report.activationAllowed===false&&stage.identity.activationAllowed===false,'Invalid staging boundary');
 await verifyPreservedMedia(stage);await verifyPreservedIndependent(stage);check(await stageFingerprint(stage)===stage.report.candidateDigest,'Candidate integrity changed');
 const snapshot:SchoolArchive={format:'eleeveon-independent-snapshot',version:1,createdAt:new Date().toISOString(),database:'eleeveon-migration-staging-not-a-workspace',indexedDBVersion:1,accountId:stage.identity.accountId,tables:[{name:'migrationStagingV1',keyPath:'id',autoIncrement:false,rows:[{key:'staging',value:{id:'staging',accountId:stage.identity.accountId,stage}}]}],notes:['Staging only. Not a school restore archive. No activation or destination write authorization.']};
 check(new TextEncoder().encode(JSON.stringify(snapshot)).length<=maxBytes,'Staging bundle exceeds byte limit');const encrypted=await encryptSchoolArchive(snapshot,passphrase);const text=JSON.stringify(encrypted);check(text.length<=16*1024*1024,'Encrypted staging bundle exceeds limit');
 check(JSON.stringify(await decryptSchoolArchive(encrypted,passphrase))===JSON.stringify(snapshot),'Encrypted staging verification failed');return {content:text,filename:'eleeveon-package-migration-'+crypto.randomUUID()+'.eleeveonmigration'};
}
export async function readMigrationSourceArchive(content:string,passphrase:string){check(content.length<=maxBytes&&passphrase.length>=12&&passphrase.length<=256,'Invalid archive size or passphrase');return decryptSchoolArchive(JSON.parse(content) as EncryptedArchive,passphrase);}

/** Verify the exact mapped subset again before an isolated, always-aborted rehearsal.
 * This is not a signature, destination entitlement or activation proof. */
export async function verifyMigrationRehearsalStage(stage:MigrationStage,identity:SourceIdentity){
 check(sameMigrationIdentity(validateMigrationIdentity(stage.identity),validateMigrationIdentity(identity)), 'Migration source changed');
 const r=stage.report;check(r.accountId===identity.accountId&&r.source===identity.source&&['cloud','essential','multi'].includes(r.destination)&&r.source!==r.destination&&r.activationAllowed===false&&r.sourceStillWritable===true&&Array.isArray(stage.candidate)&&stage.candidate.length<=limit&&r.stagedRows===stage.candidate.length,'Invalid staging report');
 await verifyPreservedMedia(stage);await verifyPreservedIndependent(stage);check(await stageFingerprint(stage)===r.candidateDigest,'Candidate integrity changed');
 if(stage.journalBaseline)validateSnapshotJournalBaseline(stage.journalBaseline,identity.accountId);
 const seen=new Set<string>();for(const c of stage.candidate){checkRow(c.table,c.key,c.value,identity.accountId,identity.source!=='cloud'&&r.destination!=='cloud');const key=JSON.stringify([c.table,c.key]);check(!seen.has(key),'Duplicate staged identity');seen.add(key);if(r.destination==='cloud'){const p=c.cloudPush;check(p&&p.tableName===c.table&&p.localId===c.key&&p.version===c.value.version&&p.updatedAt===c.value.updatedAt&&p.isDeleted===c.value.isDeleted&&JSON.stringify(p.payload)===JSON.stringify(c.value),'Cloud rehearsal shape mismatch');}else check(c.cloudPush===undefined,'Unexpected Cloud candidate');}
 return stage;
}
