import type Dexie from 'dexie';
import { apiClient } from '../api/apiClient';
import { prepareReceivingTransfer, completeReceivingTransfer } from './cooperativeWriterTransfer';
import { writerCredential } from './journalWriter';
import { readWriterRecoveryStatus } from './writerRecoveryEvidence';
export const LOSS_ACKNOWLEDGEMENT = 'LOCAL_ONLY_RECORDS_MAY_BE_LOST';
/** Test account only. Caller must independently restore and verify the latest backup.
 * Never clears unresolved reservations or resumes writes after an ambiguous response. */
export async function recoverAbandonedWriter(db:Dexie,accountId:string,key:CryptoKey,password:string,acknowledgement:string){
 if(acknowledgement!==LOSS_ACKNOWLEDGEMENT)throw Error('Explicit local-only data loss acknowledgement required');
 const status=await readWriterRecoveryStatus(accountId);
 if(!status.transferEnabled||!status.registered||status.credentialMatches||status.pendingReservations||!status.leaseExpiresAt||Date.parse(status.leaseExpiresAt)>Date.now())throw Error('Abandoned writer recovery unavailable');
 const evidence=await prepareReceivingTransfer(db,accountId,key);
 if(evidence.generation!==status.generation)throw Error('Writer generation changed');
 await apiClient('/drive-connection/journal-writer/recover',{method:'POST',body:{password,generation:evidence.generation,targetSecret:writerCredential(accountId),acknowledgement}});
 // Explicit completion rechecks receipts, fingerprint and authority before resuming.
 await completeReceivingTransfer(db,accountId,key);
}
export { completeReceivingTransfer as completeInterruptedAbandonedRecovery };
