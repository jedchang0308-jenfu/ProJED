import type {PoolClient} from 'pg';
import {KernelError} from './errors.js';

/** Called only with the verified callback Principal, inside the app mutex. */
export async function assertLoginPrincipalFence(client:PoolClient,principalId:string) {
  await client.query("SELECT set_config('projed.login_principal_id',$1,true)",[principalId]);
  const result=await client.query('SELECT projed_core.login_principal_fence_valid_v1() AS valid');
  if(result.rows.length!==1||result.rows[0].valid!==true){
    throw new KernelError('IDENTITY_INVALID','Application authorization changed after login started',401);
  }
}
