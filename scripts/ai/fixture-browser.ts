import {createHash,randomBytes,randomUUID} from 'node:crypto';
import type {RuntimeDatabase} from '../../server/db.js';
import {readApplicationAdministrator} from '../../server/applicationAdministration.js';
import {captureSessionPermissions} from '../../server/sessionPermissions.js';
import {setSessionCookie} from '../../server/sessionCookies.js';
import {KernelError} from '../../server/errors.js';

/** Explicit local-only synthetic identity menu uses the same native actor,
 * session and permission capture as the existing local development login. */
export function createFixtureBrowser(database:RuntimeDatabase,origin:string){
  async function choices(){
    const lease=await database.checkout();
    try{return (await lease.client.query("SELECT subject AS id,label FROM projed_local.people WHERE source='central-test' AND authority_bound AND identity_issuer IS NOT NULL ORDER BY subject")).rows;}
    finally{lease.release();}
  }
  async function login(principalId:string){
    const lease=await database.checkout();const c=lease.client;
    try{
      await c.query('BEGIN');await c.query("SELECT pg_advisory_xact_lock(hashtextextended('projed:runtime-transaction:v1',0))");
      const rows=(await c.query("SELECT * FROM projed_local.people WHERE subject=$1 AND principal_id=$1 AND source='central-test' AND authority_bound AND identity_issuer IS NOT NULL",[principalId])).rows;
      const row=rows[0];if(rows.length!==1)throw new KernelError('IDENTITY_INVALID','Fixture is unavailable',401);
      // Owner bootstrap already verified this exact immutable tuple through
      // the canonical contract. Runtime follows the existing DEV021 local
      // mapping/guard; it has no grant to the generic Principal directory.
      const token=randomBytes(32).toString('base64url'),hash=createHash('sha256').update(token).digest('hex'),context=randomUUID();
      await c.query("SELECT set_config('projed.actor_local_user_id',$1,true)",[row.local_user_id]);
      const guard=(await c.query('SELECT revision::text FROM projed_core.account_authorization_guards WHERE local_user_id=$1 AND active',[row.local_user_id])).rows[0];
      if(!guard)throw new KernelError('ACCESS_DENIED','Fixture is disabled',403);
      await c.query(`SELECT set_config('projed.actor_principal_id',$1,true),set_config('projed.actor_context_id',$2,true),
        set_config('projed.actor_guard_revision',$3,true),set_config('projed.actor_entry','main',true),
        set_config('projed.session_token_hash',$4,true),set_config('projed.actor_public_origin',$5,true)`,[principalId,context,guard.revision,hash,origin]);
      const admin=await readApplicationAdministrator(c,{principalId,employeeId:row.employee_id});
      const snapshot=await captureSessionPermissions(c,{principalId,principalKind:'employee',googleSubject:''},admin,'local');
      const expires=Math.min(Date.now()+4*3600000,admin?.expiresAtMs??Infinity);
      await c.query(`INSERT INTO projed_core.app_sessions(token_hash,public_origin,entry,local_user_id,test_subject,context_id,account_guard_revision,identity,expires_at_ms,permission_snapshot)
        VALUES($1,$2,'main',$3,$4,$5,$6,$7,$8,$9)`,[hash,origin,row.local_user_id,principalId,context,guard.revision,
        {contractVersion:'jenfu.dev023.fixture.v1',audience:'projed',principalId,source:'isolated-fixture',sourceSessionExpiresAtMs:expires},expires,snapshot]);
      await c.query('COMMIT');return setSessionCookie({environment:'development',publicOrigin:origin,sessionToken:token,expiresAtMs:expires,sourceSessionExpiresAtMs:expires});
    }catch(error){await c.query('ROLLBACK');throw error;}finally{lease.release();}
  }
  return{choices,login};
}
