import { runSync } from './runSync';
import { getSessionGeneration, isSessionGenerationCurrent } from '../auth/sessionGeneration';
import { assertAccountId } from './syncConfig';

const status=(e:unknown)=>Number((e as {status?:number;statusCode?:number}|null)?.status??(e as {statusCode?:number}|null)?.statusCode);
const details=(e:unknown)=>e instanceof Error?e.message:String(e??'');
export function temporaryFinanceError(e:unknown){
 return Boolean((e as {isNetworkError?:boolean}|null)?.isNetworkError)||[408,429,500,502,503,504].includes(status(e))||/Concurrent (write|requirement update)|Network synchronization is unavailable offline/i.test(details(e));
}
export const missingFinanceRelations=(e:unknown)=>/Missing candidate identity|Missing or ambiguous (students|academicPeriods|classes|subjects|classSubjects|assessmentStructures|gradingStructures)|Missing class or subject identity|Missing academic period|Each class must have eligible candidates|Each assigned subject must have eligible candidates|Roster requires reconciliation|Academic period unavailable|Assessment structure has no scoreable items|Grading structure has no active grades|Invalid assessment candidate or subject/i.test(details(e));
export function financeActionMessage(e:unknown){
 const message=details(e).replace(/\s*\[(GET|POST|PATCH|PUT|DELETE) https?:[^\]]+\]$/,'').trim();
 if(temporaryFinanceError(e))return 'Connection interrupted. Please try again.';
 if(missingFinanceRelations(e))return 'Some class or student records are unavailable. Check the class list and assessment setup.';
 if(/version conflict|stale record|record changed|notice changed|changed while it was being edited|concurrent write/i.test(message))return 'This record was changed on another device.';
 if(status(e)===401)return 'Your session has expired. Sign in again.';
 if(status(e)===403)return 'You do not have permission for this action.';
 return message.replace(/\s*(Refresh (and try again|before retrying|and reconcile)\.?|reconcile before (opening|writing)\.?)/ig,'').trim()||'Unable to complete this action.';
}
// Only call on a missing relationship. Use the normal coordinator; do not upload
// candidate data via a special endpoint or bypass the established sync policy.
export async function syncFinanceRelations(guard:()=>void){
 guard();const generation=getSessionGeneration(),accountId=assertAccountId();
 await runSync({trigger:'local-write',priority:'interactive',includePlatformCache:false,pullTableNames:['students','studentEnrollments','classes','subjects','classSubjects','academicPeriods','assessmentStructures','assessmentStructureItems','gradingStructures','gradeRules']});
 if(!isSessionGenerationCurrent(generation)||assertAccountId()!==accountId)throw Error('Session changed.');
 guard();
}
export async function recoverFinanceRequest<T>(send:()=>Promise<T>,guard:()=>void,options:{relations?:boolean;reconcile?:()=>Promise<T|undefined>}={}):Promise<T>{
 let repaired=false;
 for(let attempt=0;;attempt++){
  guard();
  try{return await send();}catch(e){
   guard();
   if(!repaired&&options.relations&&missingFinanceRelations(e)&&typeof navigator!=='undefined'&&navigator.onLine){repaired=true;await syncFinanceRelations(guard);continue;}
   // Assessment writes have stable ID/version; requirement writes have a durable
   // requestId. Never generate another ID or blindly overwrite a newer version.
   if(options.reconcile&&(temporaryFinanceError(e)||status(e)===409)){
    try{const found=await options.reconcile();guard();if(found)return found;}catch(readError){guard();if(!temporaryFinanceError(readError))throw readError;}
   }
   if(attempt>=2||!temporaryFinanceError(e)||typeof navigator!=='undefined'&&!navigator.onLine)throw e;
   await new Promise<void>(resolve=>setTimeout(resolve,500*(attempt+1)));
  }
 }
}
