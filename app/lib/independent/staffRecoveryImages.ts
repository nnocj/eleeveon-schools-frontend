import {getStoredActiveMembership} from '../auth/activeMembership';
import {isIndependentPwaRoute} from './runtimeMode';
export function staffImageSize(text:unknown):number{
 if(typeof text!=='string'||text.length>174800)throw Error('Unexpected staff image');
 const match=/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(text);
 if(!match||match[2].length%4!==0)throw Error('Unexpected staff image');
 const raw=atob(match[2]),size=raw.length;if(btoa(raw)!==match[2]||!size||size>128*1024)throw Error('Unexpected staff image');
 const valid=match[1]==='image/png'?size>=24&&raw.startsWith('\x89PNG\r\n\x1a\n'):match[1]==='image/jpeg'?size>=4&&raw.startsWith('\xff\xd8\xff')&&raw.endsWith('\xff\xd9'):size>=16&&raw.startsWith('RIFF')&&raw.slice(8,12)==='WEBP';
 if(!valid)throw Error('Unexpected staff image');return size;
}
/** Presentation only, never grants recovery or database access. Only in the
 * existing Independent staff pilot, and never for an external URL or asset ID. */
export function staffDisplayImage(row:Record<string,unknown>|null|undefined,field:string):string{
 if(!row||!['photo','logo'].includes(field)||!isIndependentPwaRoute()||row[field+'MediaId']!=null)return '';
 const m=getStoredActiveMembership();if(!m||!['teacher','branch_admin'].includes(m.role)||row.accountId!==m.accountId||process.env.NEXT_PUBLIC_ELEEVEON_STAFF_RECOVERY_TEST_ACCOUNT!==m.accountId)return '';
 if(!(row.schoolId===m.schoolId&&row.branchId===m.branchId||field==='logo'&&(row.id===m.schoolId||row.id===m.branchId&&row.schoolId===m.schoolId)))return '';
 try{staffImageSize(row[field]);return row[field] as string;}catch{return '';}
}
