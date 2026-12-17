import { decryptSchoolArchive, type EncryptedArchive } from './archive';
import { validateAccountBoundSnapshot } from './backupVerification';
import { SNAPSHOT_SCHOOL_STORES } from './accountScopedSnapshot';
import { inspectMedia } from './mediaIntegrity';
import { INDEPENDENT_SCHEMA_STORES, INDEPENDENT_FINANCE_ASSESSMENT_CANDIDATE_STORES } from '../db/schema/build-schema';
import { inspectExistingNativeLayout } from './financeAssessmentUpgradePreflight';
import { rehearseScopedFinanceAssessmentRecovery } from './financeAssessmentRecoveryCompatibility';

/** Developer-only read-only preview. The guard must be provided by the verified
 * owner recovery session, not a persisted membership hint. Does not upload,
 * restore, create, upgrade or delete any database. */
export async function previewFinanceAssessmentDriveUpgrade(args:{encryptedFile:string;passphrase:string;databaseName:string;verifiedAccountId:string;guard:()=>void;factory?:IDBFactory}){
  args.guard();
  if(!args.verifiedAccountId||!args.databaseName.startsWith('EleeveonIndependentDB_')||!args.encryptedFile||args.encryptedFile.length>250_000_000)throw Error('Invalid recovery preview request');
  const envelope=JSON.parse(args.encryptedFile) as EncryptedArchive;
  const archive=await decryptSchoolArchive(envelope,args.passphrase);args.guard();
  validateAccountBoundSnapshot(archive,args.databaseName,args.verifiedAccountId);
  const live=await inspectExistingNativeLayout(args.databaseName,args.guard,args.factory);args.guard();
  const plan=rehearseScopedFinanceAssessmentRecovery({archive,accountId:args.verifiedAccountId,databaseName:args.databaseName,source:INDEPENDENT_SCHEMA_STORES,target:INDEPENDENT_FINANCE_ASSESSMENT_CANDIDATE_STORES,schoolStores:SNAPSHOT_SCHOOL_STORES,...live});
  const media=await inspectMedia(archive);args.guard();if(media.corrupted)throw Error('Recovery preview blocked: corrupted media');
  return {...plan,media,archiveCreatedAt:archive.createdAt};
}
