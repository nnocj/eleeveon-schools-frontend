/** Portal audiences are not a user's combined memberships. Owner and super_admin
 * are the two existing internal names for the same Owner portal. */
export const TUTORIAL_AUDIENCES = [
 {role:"owner",label:"Owner"},
 {role:"branch_admin",label:"Branch Admin"},
 {role:"accountant",label:"Accountant"},
 {role:"teacher",label:"Teacher"},
 {role:"admin",label:"School Admin"},
 {role:"developer",label:"Developer"},
 {role:"platform_team",label:"Platform Team"},
 {role:"marketing_manager",label:"Marketing Manager"},
 {role:"marketing_staff",label:"Marketing Staff"},
 {role:"customer_service",label:"Customer Service"},
 {role:"student",label:"Student"},
 {role:"parent",label:"Parent"},
] as const;
export function tutorialAudience(role:unknown):string|undefined {
 if(typeof role!=="string")return undefined;
 const value=role.trim().toLowerCase();
 if(["owner","super_admin","school_owner","account_owner"].includes(value))return "owner";
 if(value==="school_admin")return "admin";
 if(["appdeveloper","app_developer"].includes(value))return "developer";
 return TUTORIAL_AUDIENCES.some(a=>a.role===value)?value:undefined;
}
export function tutorialVisibleTo(roles:unknown,role:unknown):boolean {
 const audience=tutorialAudience(role);
 return !!audience&&Array.isArray(roles)&&(roles.length===0||roles.some(r=>tutorialAudience(r)===audience));
}
// Preserve unknown legacy labels rather than silently changing them to All roles.
export function normalizeTutorialAudiences(roles:string[]):string[]{
 return [...new Set(roles.map(r=>tutorialAudience(r)??r))];
}
export function tutorialAudienceLabel(roles:string[]):string{
 return !roles.length?"All roles":normalizeTutorialAudiences(roles).map(role=>TUTORIAL_AUDIENCES.find(a=>a.role===role)?.label??role).join(", ");
}
