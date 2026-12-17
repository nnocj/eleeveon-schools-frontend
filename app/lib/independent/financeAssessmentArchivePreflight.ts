import {nativeLayout,rehearseAdditiveUpgrade} from './financeAssessmentUpgradePreflight';
/** Archive metadata is not proof of authenticity or restore authority. Caller
 * must decrypt/verify the archive through the existing recovery workflow first.
 * This function only rehearses the additive target; no archive is rewritten. */
export type ArchiveMetadata={format:string;version:number;accountId?:string;database:string;indexedDBVersion:number;tables:readonly {name:string;keyPath:string|string[]|null;autoIncrement:boolean;rows:readonly unknown[]}[];journalBaseline?:unknown};
export function rehearseFinanceAssessmentArchive(args:{archive:ArchiveMetadata;accountId:string;databaseName:string;source:Readonly<Record<string,string>>;target:Readonly<Record<string,string>>}){
 const {archive:a,source,target}=args;
 if(!args.accountId||!args.databaseName.startsWith('EleeveonIndependentDB')||a.accountId!==args.accountId||a.database!==args.databaseName||a.format!=='eleeveon-independent-snapshot'||a.version!==1||a.indexedDBVersion!==10||!Array.isArray(a.tables))throw Error('Archive identity or version mismatch');
 const layout=nativeLayout(source);const expected=new Map(layout.map(s=>[s.name,s]));const seen=new Set<string>();let records=0;
 for(const t of a.tables){const s=expected.get(t.name);if(!s||seen.has(t.name)||JSON.stringify(t.keyPath)!==JSON.stringify(s.keyPath)||t.autoIncrement!==s.autoIncrement||!Array.isArray(t.rows))throw Error('Archive store mismatch: '+t.name);seen.add(t.name);records+=t.rows.length;}
 if(seen.size!==expected.size)throw Error('Archive is not a complete released-schema snapshot');
 // Archive v1 does not encode indexes; use the RELEASED layout, not a claim
 // about the archive or live DB. Live schema inspection is a separate gate.
 const plan=rehearseAdditiveUpgrade({source,target,sourceVersion:1,targetVersion:2,liveVersion:10,liveStores:layout});
 return {...plan,archiveRecordCount:records,journalBaselinePresent:a.journalBaseline!==undefined&&a.journalBaseline!==null,requiresVerifiedRecovery:true as const,archiveRewritten:false as const};
}
