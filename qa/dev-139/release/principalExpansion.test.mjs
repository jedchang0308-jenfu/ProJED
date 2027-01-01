import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import { matchesMigrationList, S3_MIGRATION_PATHS } from '../../../shared/dev139MigrationPaths.mjs';
import {applySourceMigrations} from '../../../scripts/lib/dev139-apply-migrations.mjs';

test('altered or CRLF principal expansion fails before any SQL, never falls back to individual commits', async()=>{
 const migrations=sourceMigrations();
 for(const fault of ['checksum','CRLF','version','missing-version']) {
  const altered=migrations.map(item=>({...item}));
  if(fault==='CRLF')altered[55].checksum=createHash('sha256').update(altered[55].sql.replace(/\r?\n/g,'\r\n')).digest('hex');
  else if(fault==='version')altered[56].version='0057_other';
  else if(fault==='missing-version')delete altered[58].version;
  else altered[55].checksum='0'.repeat(64);
  const queries=[];
  await assert.rejects(applySourceMigrations({query:async sql=>{queries.push(sql);return{rows:[]};}},altered,'projed_owner_disposable'),/exact source-owned/);
  assert.deepEqual(queries,[]);
 }
});

function sourceMigrations() {
  const profile = JSON.parse(readFileSync('config/dev-139/s3-managed.profile.json', 'utf8'));
  return profile.migrations.map(({ version, path }) => ({
    version, sql: readFileSync(path, 'utf8'),
    checksum: createHash('sha256').update(readFileSync(path)).digest('hex'),
  }));
}

test('appending a migration never removes the principal or device checksum fences', async () => {
  const original = sourceMigrations();
  for (const index of [55, 58, 59, 60]) {
    const altered = [...original, { version: '0062_test', sql: 'SELECT 1', checksum: '0'.repeat(64) }];
    altered[index] = { ...altered[index], checksum: '0'.repeat(64) };
    await assert.rejects(applySourceMigrations({ query: assert.fail }, altered, 'projed_owner_disposable'),
      /exact source-owned/);
  }
});

test('partial principal expansion is neither an approved target nor a resumable ledger', async () => {
  const source = sourceMigrations();
  for (const count of [56, 57, 58]) {
    await assert.rejects(applySourceMigrations({ query: assert.fail }, source.slice(0, count), 'projed_owner_disposable'),
      /exact source-owned/);
    const client = { async query(sql) {
      if (sql.startsWith('SELECT to_regclass')) return { rows: [{ ledger: true }] };
      if (sql.startsWith('SELECT version')) return { rows: source.slice(0, count) };
      assert.ok(['BEGIN', 'SET LOCAL ROLE projed_owner_disposable', 'ROLLBACK'].includes(sql));
    } };
    await assert.rejects(applySourceMigrations(client, source, 'projed_owner_disposable'), /prefix mismatch/);
  }
});

test('empty, resumable and replay plans preserve the atomic group even after a new suffix', async () => {
  const source = [...sourceMigrations(), { version: '0062_test', sql: 'SELECT 1', checksum: '0'.repeat(64) }];
  for (const count of [0, 55, 59, 60, 61, 62, 68, 69, 70]) {
    const ledger = source.slice(0, count);
    const writes = [];
    let inTransaction;
    const client = { async query(sql, values) {
      if (sql === 'BEGIN') inTransaction = [];
      if (sql === 'COMMIT' && inTransaction.length) writes.push(inTransaction);
      if (sql.startsWith('SELECT to_regclass')) return { rows: [{ ledger: ledger.length > 0 }] };
      if (sql.startsWith('SELECT version')) return { rows: ledger };
      if (sql.startsWith('INSERT INTO projed_core.schema_migrations')) {
        const [version, checksum] = values;
        ledger.push({ version, checksum });
        inTransaction.push(ledger.length);
      }
    } };
    await applySourceMigrations(client, source, 'projed_owner_disposable');
    assert.deepEqual(writes.flat(), source.slice(count).map((_, i) => i + count + 1));
    const groups=[];if(count<=55)groups.push([56,57,58,59]);
    const continuity=[60,61,62,63,64,65].filter(n=>n>count);if(continuity.length>1)groups.push(continuity);
    if (count <= 68) groups.push([69,70]);
    assert.deepEqual(writes.filter(batch=>batch.length>1),groups);
  }
});

test('all S3 profiles require the exact ordered paths and matching version names', () => {
  for (const name of ['managed', 'read-disposable', 'local-shared']) {
    const { migrations } = JSON.parse(readFileSync('config/dev-139/s3-' + name + '.profile.json', 'utf8'));
    assert.equal(matchesMigrationList(migrations, S3_MIGRATION_PATHS), true);
    for (const invalid of [migrations.slice(1), [...migrations, migrations[0]], migrations.toReversed(),
      [{ ...migrations[0], version: migrations[1].version }, ...migrations.slice(1)],
      [{ ...migrations[0], path: migrations[1].path }, ...migrations.slice(1)]]) {
      assert.equal(matchesMigrationList(invalid, S3_MIGRATION_PATHS), false);
    }
  }
});


test('the original complete DEV144 ledger upgrades without reset, duplicate writes or loss of main continuity',async()=>{
 const source=sourceMigrations();
 const excluded=new Set(['0060_local_persistent_session_policy_v1','0061_remembered_device_continuity_v1','0063_ai_session_continuity_compat_v1','0064_board_scope_and_invite_rotation_v1','0065_recipient_inbox_v1','0066_invitation_letter_v1','0067_release_notice_v1','0068_meeting_asr_budget_lookup_v1','0069_ai_admission_fence_v1','0070_external_withdrawal_receipt_v1','0071_direct_board_authority_v1','0072_board_ownership_transfer_v1']);
 const original=source.filter(item=>!excluded.has(item.version));assert.equal(original.length,62);
 for(const fault of [undefined,'missing','checksum']){
  const ledger=original.map(item=>({version:item.version,checksum:item.checksum}));const applied=[];
  if(fault==='missing')ledger.splice(60,1);if(fault==='checksum')ledger[59].checksum='0'.repeat(64);
  const client={async query(sql,values){
   if(sql.startsWith('SELECT to_regclass'))return {rows:[{ledger:true}]};
   if(sql.startsWith('SELECT version'))return {rows:[...ledger].sort((a,b)=>a.version.localeCompare(b.version))};
   if(sql.startsWith('INSERT INTO projed_core.schema_migrations')){assert.ok(!ledger.some(row=>row.version===values[0]));ledger.push({version:values[0],checksum:values[1]});applied.push(values[0]);}
   return {rows:[]};
  }};
  if(fault){await assert.rejects(applySourceMigrations(client,source,'projed_owner_disposable'),/prefix mismatch/);assert.deepEqual(applied,[]);}
  else{await applySourceMigrations(client,source,'projed_owner_disposable');assert.deepEqual(applied,[...excluded]);assert.equal(ledger.length,74);assert.deepEqual(ledger.filter(row=>!excluded.has(row.version)),original.map(({version,checksum})=>({version,checksum})));}
 }
});
