import assert from 'node:assert/strict';
import type {Client, PoolClient} from 'pg';
import {captureSessionPermissions} from '../../server/sessionPermissions.js';

// Only board candidates are synthetic. Run the actual qualification query on
// disposable PostgreSQL against the v1 shape, including duplicate results.
export async function verifySnapshotBatch(admin:Client) {
  assert.match((await admin.query('SELECT current_database() AS name')).rows[0].name,/^dev139_s3_[a-f0-9]{32}$/);
  await admin.query('BEGIN');
  try {
    await admin.query(`
      CREATE SCHEMA IF NOT EXISTS orgmaster_contract;
      CREATE FUNCTION orgmaster_contract.read_projed_external_qualification_v1(text,text)
      RETURNS TABLE(contract_version text,invitation_id text,principal_id text,google_subject text,board_id text,role text,status text)
      LANGUAGE sql STABLE AS $reader$
        SELECT 'orgmaster.projed-external-qualification.v1',$1,$2,
          CASE WHEN $1='3' THEN 'other' ELSE 'google' END,
          CASE WHEN $1='4' THEN 'wrong' ELSE $1 END,
          CASE WHEN $1='5' THEN 'admin' ELSE 'viewer' END,
          CASE WHEN $1='6' THEN 'INACTIVE' ELSE 'ACTIVE' END
        FROM generate_series(1,CASE WHEN $1='1' THEN 0 WHEN $1='2' THEN 2 ELSE 1 END)
      $reader$;`);
    for (const size of [0,1,10,128]) {
      const rows=Array.from({length:size},(_,i)=>({
        id:String(i),workspace_id:'shared',board_role:'editor',external_invite_id:String(i),
        approved_role:'viewer',owns_workspace:false,external_revoked_at:null,
        capabilities:['read_board','edit_task'],direct_capabilities:['read_board','edit_task'],approved_capabilities:['read_board']
      }));
      let calls=0;
      const client={query:async(sql:string,args:unknown[])=>{
        if(sql.includes('FROM projed_core.tenants tenant'))return {rows:[]};
        if(sql.includes('FROM projed_core.projects board'))return {rows};
        assert.match(sql,/read_projed_external_qualification_v1/);
        calls++;
        return admin.query(sql,args);
      }} as unknown as PoolClient;
      const snapshot=await captureSessionPermissions(client,
        {principalKind:'personal',principalId:'external',googleSubject:'google'},null,'local');
      assert.equal(calls,size===0?0:1);
      for(const row of rows) {
        const legacy=await admin.query(`
          SELECT 1 FROM orgmaster_contract.read_projed_external_qualification_v1($1,'external')
          WHERE contract_version='orgmaster.projed-external-qualification.v1'
           AND invitation_id=$1 AND principal_id='external' AND google_subject='google'
           AND board_id=$2 AND role='viewer' AND status='ACTIVE'`,[row.external_invite_id,row.id]);
        assert.deepEqual(snapshot.boards[row.id]?.capabilities,legacy.rowCount===1?['read_board']:undefined);
      }
    }
  } finally {
    await admin.query('ROLLBACK');
  }
}
