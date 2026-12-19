import {normalizeExamColor} from "./exam-layout";
import {jpegBytes,jpegDimensions} from "./rich-document";
import {live,sameTenant,type DocumentScope,type Relation} from "./document-model";
export type ExamLogo={data:string;width:number;height:number};
export type ExamBranding={primaryColor:string;motto:string;contact:string;logo?:ExamLogo;watermark?:ExamLogo};
export type LogoOwner={table:"schoolBranchSettings"|"branches"|"schools";id:string;mediaId:string;legacy:string;revision:string;fieldKey?:"logo"|"reportCardWatermark"};
const str=(v:unknown,max=300)=>typeof v==="string"?v.trim().slice(0,max):"";
export function examBrandingFromRows(scope:DocumentScope,school:Relation|undefined,branch:Relation|undefined,settings:Relation[]){
 const s=school&&school.accountId===scope.accountId&&school.id===scope.schoolId&&live(school)?school:undefined;
 const b=branch&&branch.accountId===scope.accountId&&branch.schoolId===scope.schoolId&&branch.id===scope.branchId&&live(branch)?branch:undefined;
 const prefs=settings.filter(r=>sameTenant(r,scope)&&live(r)).sort((a,b)=>Number(b.updatedAt||0)-Number(a.updatedAt||0))[0];
 const contact=[str(b?.address)||str(s?.address),str(b?.phone)||str(s?.phone),str(b?.email)||str(s?.email)].filter(Boolean).join(" · ");
 const owners:LogoOwner[]=[];
 for(const [table,row] of [["schoolBranchSettings",prefs],["branches",b],["schools",s]] as const){
  if(!row||!str(row.id,128))continue;
  // Explicit deletion of an old media ID must not revive a stale legacy URL.
  if(Object.prototype.hasOwnProperty.call(row,"logoMediaId")&&!str(row.logoMediaId,128))continue;
  owners.push({table,id:str(row.id,128),mediaId:str(row.logoMediaId,128),legacy:str(row.logo,16_000_000),revision:String(row.updatedAt??"")});
 }
 const watermarkOwners:LogoOwner[]=[];
 if(prefs&&str(prefs.id,128)&&(!Object.prototype.hasOwnProperty.call(prefs,"reportCardWatermarkMediaId")||str(prefs.reportCardWatermarkMediaId,128))){
  const mediaId=str(prefs.reportCardWatermarkMediaId,128),legacy=str(prefs.reportCardWatermark,16_000_000);
  if(mediaId||legacy)watermarkOwners.push({table:"schoolBranchSettings",id:str(prefs.id,128),mediaId,legacy,revision:String(prefs.updatedAt??""),fieldKey:"reportCardWatermark"});
 }
 return {school:str(s?.name),branch:str(b?.name),branding:{primaryColor:normalizeExamColor(prefs?.primaryColor),motto:str(s?.motto),contact} as ExamBranding,owners,watermarkOwners};
}
export function validatedExamLogo(logo:ExamLogo|undefined):ExamLogo|undefined{
 if(!logo)return undefined;
 try{
  const dims=jpegDimensions(jpegBytes(logo.data));
  return dims.width===logo.width&&dims.height===logo.height?{data:logo.data,...dims}:undefined;
 }catch{return undefined;}
}

/** Explicit branch watermark wins; otherwise the branch logo is used. */
export function examWatermark(branding:ExamBranding|undefined,enabled=true):ExamLogo|undefined{
 return enabled?(validatedExamLogo(branding?.watermark)??validatedExamLogo(branding?.logo)):undefined;
}
