import type {Draft} from './financeAssessmentOutbox';
/** Drain only durable pending drafts belonging to this visible assignment.
 * Uncertain/sending entries are never retried; a conflict stops this pass. */
export async function drainAssessmentDrafts(args:{assignmentId:string;list:()=>Promise<Draft[]>;flushOne:(id:string)=>Promise<boolean>;guard:()=>void;canRun:()=>boolean;limit?:number}){
 const limit=args.limit??10;if(!Number.isSafeInteger(limit)||limit<1||limit>50)throw Error('Invalid drain limit');
 if(!args.assignmentId||!args.canRun())return 0;args.guard();
 const pending=(await args.list()).filter(d=>d.state==='pending'&&d.command.payload.contextSubjectId===args.assignmentId).slice(0,limit);let sent=0;
 for(const d of pending){args.guard();if(!args.canRun())break;if(!await args.flushOne(d.command.localId))break;args.guard();sent++;}
 return sent;
}
