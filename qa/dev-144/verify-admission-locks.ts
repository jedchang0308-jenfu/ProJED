import assert from 'node:assert/strict';
import type {Client,PoolClient} from 'pg';
import {ADMISSION_MUTEX_SQL,AiSessions,type AiProof} from '../../server/aiSessions.js';
import type {RuntimeDatabase} from '../../server/db.js';

// Disposable data only. Reproduce the same admission work with and without overlap.
export async function verifyAdmissionLocks(admin:Client,base:AiSessions,proof:(who:string)=>AiProof) {
  assert.match((await admin.query('SELECT current_database() name')).rows[0].name,/^dev139_s3_[a-f0-9]{32}$/);
  const tenant='12222222-2222-4222-8222-222222222222';
  const a='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const b='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  await admin.query(`
    CREATE FUNCTION orgmaster_contract.read_projed_external_qualification_v1(text,text)
    RETURNS TABLE(contract_version text,invitation_id text,principal_id text,google_subject text,board_id text,role text,status text)
    LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
      SELECT 'orgmaster.projed-external-qualification.v1',$1,$2,'synthetic-google-a',i.project_id::text,'member','ACTIVE'
      FROM projed_core.board_invites i WHERE i.id=$1::uuid AND i.external_recipient_principal_id=$2 $$
    ; REVOKE ALL ON FUNCTION orgmaster_contract.read_projed_external_qualification_v1(text,text) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION orgmaster_contract.read_projed_external_qualification_v1(text,text) TO projed_runtime_disposable`);
  // The same intent can only be consumed once. Wait for an in-flight
  // admission, then prove the queued connection revocation covers its session.
  const once=proof('a');
  const intent=await base.prepareAdmission();
  const outcomes=await Promise.allSettled([base.establish(once,intent),base.establish(once,intent)]);
  assert.equal(outcomes.filter(o=>o.status==='fulfilled').length,1);
  assert.equal((await admin.query('SELECT 1 FROM projed_core.ai_sessions WHERE connection_id=$1',[once.connectionId])).rowCount,1);
  const entering=proof('b');
  let markEntered!:()=>void;
  const entered=new Promise<void>(resolve=>{markEntered=resolve;});
  const delayed=new AiSessions(base.database,base.origin,async(client,p)=>{
    markEntered();
    await client.query('SELECT pg_sleep(0.12)');
    return base.resolveNative(client,p);
  },base.administrationReader);
  const inFlight=delayed.establish(entering,await base.prepareAdmission());
  await Promise.race([entered,inFlight]);
  const [issued]=await Promise.all([inFlight,base.revoke(entering.connectionId,1)]);
  await assert.rejects(base.resolve(issued.sessionToken),{aiCode:'unauthenticated'});
  await assert.rejects(base.establish(entering,await base.prepareAdmission()),{aiCode:'connection_revoked'});
  // Exercise both branches on PostgreSQL without modifying the migration
  // ledger. An absent version models the exact pre-0069 fallback.
  for(const [version,expected] of [['absent','ExclusiveLock'],['0069_ai_admission_fence_v1','ShareLock']] as const) {
    await admin.query('BEGIN');
    try {
      await admin.query(ADMISSION_MUTEX_SQL,[version]);
      const locks=await admin.query("SELECT mode FROM pg_locks WHERE pid=pg_backend_pid() AND locktype='advisory' AND granted");
      assert.deepEqual(locks.rows,[{mode:expected}]);
    } finally { await admin.query('ROLLBACK'); }
  }
  const reports:unknown[]=[];
  const failures:unknown[]=[];
  for(const boards of [0,1,10,128]){
    await admin.query(`INSERT INTO projed_core.projects(id,tenant_id,legacy_board_id,title)
      SELECT gen_random_uuid(),$1,'bench-'||n,'bench' FROM generate_series(1,$2::int) n
      ON CONFLICT (tenant_id,legacy_board_id) DO NOTHING`,[tenant,boards]);
    await admin.query(`INSERT INTO projed_core.project_members(tenant_id,project_id,user_id,role)
      SELECT tenant_id,id,$1,'member' FROM projed_core.projects WHERE title='bench' ON CONFLICT DO NOTHING`,[a]);
    await admin.query(`INSERT INTO projed_core.board_role_permissions(tenant_id,project_id,role,capabilities)
      SELECT tenant_id,id,'member',ARRAY['read_board'] FROM projed_core.projects WHERE title='bench' ON CONFLICT DO NOTHING`);
    await admin.query(`INSERT INTO projed_core.actor_scope_access(local_user_id,tenant_id,project_id)
      SELECT $1,tenant_id,id FROM projed_core.projects WHERE title='bench' ON CONFLICT DO NOTHING`,[a]);
    await admin.query(`INSERT INTO projed_core.board_invites(id,tenant_id,project_id,legacy_workspace_id,legacy_board_id,email,token_hash,default_role,status,invited_by,expires_at,accepted_at,
      external_inviter_principal_id,external_recipient_principal_id,external_recipient_user_id)
      SELECT gen_random_uuid(),tenant_id,id,'ws-b',legacy_board_id,'bench@example.invalid',repeat(md5(id::text),2),'member','accepted',$1,now()+interval '1 day',now(),
      'principal:b','principal:a',$2 FROM projed_core.projects p WHERE title='bench'
        AND NOT EXISTS(SELECT FROM projed_core.board_invites i WHERE i.project_id=p.id)`,[b,a]);
    for(const mode of ['serial','pair','triple','writer','mixed-writer','slow-triple']){
      if(mode==='slow-triple' && boards!==128)continue;
      const actors=mode==='pair'?['a','b']:mode==='writer'?['a']:['a','a','b'];
      const prepared=await Promise.all(actors.map(()=>base.prepareAdmission()));
      const total=performance.now();
      const mixed=mode==='mixed-writer';
      const writing=mixed || mode==='writer';
      const setBoardRead=async(enabled:boolean)=>admin.query(`UPDATE projed_core.board_role_permissions m
        SET capabilities=CASE WHEN $1 THEN ARRAY['read_board']::text[] ELSE ARRAY[]::text[] END
        FROM projed_core.projects p WHERE p.id=m.project_id AND p.title='bench'
        AND p.legacy_board_id='bench-2' AND m.role='member'`,[enabled]);
      if(writing){
        // Keep the cancellation and matrix change in the same writer transaction.
        await admin.query("BEGIN; SELECT pg_advisory_xact_lock(hashtextextended('projed:runtime-transaction:v1',0))");
        if(mixed && boards>=2)assert.equal((await setBoardRead(false)).rowCount,1);
        await admin.query("UPDATE projed_core.board_invites SET external_access_revoked_at=clock_timestamp() WHERE legacy_board_id='bench-1'");
      }
      const run=async(who:string,i:number)=>{
        const ms={queue:0,lock:0,boards:0,qualification:0,commit:0};
        let calls=0;
        const measured={checkout:async()=>{
          const start=performance.now();
          const lease=await base.database.checkout();
          ms.queue=performance.now()-start;
          return {...lease,client:{query:async(sql:string,args?:unknown[])=>{
            const field=sql.includes('pg_advisory')?'lock':sql.includes('FROM projed_core.projects board')?'boards':
              sql.includes('read_projed_external_qualification_v1')?'qualification':sql==='COMMIT'?'commit':null;
            if(field==='qualification')calls++;
            const begin=performance.now();
            try{return await lease.client.query(sql,args);} finally{if(field)ms[field]+=performance.now()-begin;}
          }} as PoolClient};
        }} as RuntimeDatabase;
        const sessions=new AiSessions(measured,base.origin,async(client,p)=>{
          if(mode==='slow-triple')await client.query('SELECT pg_sleep(0.54)');
          return base.resolveNative(client,p);
        },base.administrationReader);
        try{
          const p=proof(who);
          const result=await sessions.establish(p,prepared[i]!);
          const row=(await admin.query(`SELECT count(*)::int n, array_agg(p.legacy_board_id) AS ids,
            bool_and((s.permission_snapshot->'boards'->(p.id::text)->'capabilities') IS NOT DISTINCT FROM '["read_board"]'::jsonb) AS read_only
            FROM projed_core.ai_sessions ai
            JOIN projed_core.app_sessions s USING(token_hash) JOIN projed_core.projects p ON s.permission_snapshot->'boards' ? p.id::text
            WHERE ai.connection_id=$1 AND ai.principal_id=$2 AND p.title='bench'`,[p.connectionId,p.principal.principalId])).rows[0];
          assert.equal(typeof result.sessionToken,'string');
          if(who==='a'){
            const qualified=boards-Number(writing && boards>0);
            const expected=Array.from({length:boards},(_,i)=>'bench-'+(i+1))
              .filter(id=>!(writing && id==='bench-1') && !(mixed && id==='bench-2'));
            const count=expected.length;
            assert.equal(calls,Number(qualified>0));assert.equal(row.n,count);
            assert.deepEqual((row.ids??[]).sort(),expected.sort());
            if(count)assert.equal(row.read_only,true);
          }
        } catch(error){failures.push(error);}
        return Object.fromEntries(Object.entries(ms).map(([k,v])=>[k,Math.round(v)]));
      };
      const values=[];
      if(mode==='serial'){for(const [i,actor] of actors.entries())values.push(await run(actor,i));}
      else {
        const jobs=actors.map(run);
        if(writing){
          // Confirm an actual waiting reader before committing. Only observe this disposable database.
          let blocked=false;
          try {
            for(let attempt=0;attempt<40 && !blocked;attempt++){
              const wait=await admin.query(`SELECT EXISTS(SELECT FROM pg_stat_activity
                WHERE datname=current_database() AND pg_backend_pid()=ANY(pg_blocking_pids(pid))) AS blocked`);
              blocked=wait.rows[0].blocked;
              if(!blocked)await new Promise(resolve=>setTimeout(resolve,10));
            }
          } finally { await admin.query('COMMIT'); }
          if(!blocked)failures.push(Error('writer did not overlap admission: '+mode+' '+boards));
        }
        values.push(...await Promise.all(jobs));
      }
      reports.push({boards,mode,elapsed:Math.round(performance.now()-total),values,failures:failures.length});
      if(mixed && boards>=2)assert.equal((await setBoardRead(true)).rowCount,1);
      if(writing)await admin.query("UPDATE projed_core.board_invites SET external_access_revoked_at=NULL WHERE legacy_board_id='bench-1'");
    }
  }
  console.log(JSON.stringify({event:'admission-locks',reports}));
  if(failures.length)throw failures[0];
}
