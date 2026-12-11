/** Pure preflight only. Caller must obtain current authoritative records and permissions,
 * and commit using the atomic journal API. Never treat this as authorization by itself. */
export type Proposal = {id:string;studentId:string;classId:string;baseRevision?:string;kind:'student_name';fullName:string}|{id:string;studentId:string;classId:string;baseRevision?:string;kind:'score';subjectId:string;assessmentId:string;score:number};
export type Context = {accountId:string;schoolId:string;branchId:string;role:string;teacherId?:string;studentId:string;classId:string;currentRevision:string;authorized:boolean;assessment?:{id:string;subjectId:string;maximum:number;editable:boolean}};
export function validateStaffMutationPlan(p:Proposal,c:Context):void {
 if(!c.authorized||!c.accountId||!c.schoolId||!c.branchId||p.studentId!==c.studentId||p.classId!==c.classId)throw Error('Unauthorized record');
 if(!p.baseRevision||!/^([a-f0-9]{64}|missing)$/.test(p.baseRevision)||p.baseRevision!==c.currentRevision)throw Error('Revision conflict or missing revision');
 if(p.kind==='student_name') {if(c.role!=='branch_admin'||p.baseRevision==='missing'||typeof p.fullName!=='string'||!p.fullName.trim()||p.fullName.length>300)throw Error('Invalid student update');return;}
 const a=c.assessment;
 if(p.kind!=='score'||c.role!=='teacher'||!a||!a.editable||a.id!==p.assessmentId||a.subjectId!==p.subjectId||!Number.isFinite(a.maximum)||a.maximum<0||!Number.isFinite(p.score)||p.score<0||p.score>a.maximum)throw Error('Invalid assessment update');
}
