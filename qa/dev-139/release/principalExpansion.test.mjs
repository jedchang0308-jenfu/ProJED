import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {applySourceMigrations} from '../../../scripts/lib/dev139-apply-migrations.mjs';

test('altered or CRLF principal expansion fails before any SQL, never falls back to individual commits', async()=>{
 const profile=JSON.parse(readFileSync('config/dev-139/s3-managed.profile.json','utf8'));
 const migrations=profile.migrations.map(({version,path})=>({version,sql:readFileSync(path,'utf8'),
  checksum:createHash('sha256').update(readFileSync(path)).digest('hex')}));
 for(const crlf of [false,true]) {
  const altered=migrations.map(item=>({...item}));
  altered[55].checksum=crlf?createHash('sha256').update(altered[55].sql.replace(/\r?\n/g,'\r\n')).digest('hex'):'0'.repeat(64);
  const queries=[];
  await assert.rejects(applySourceMigrations({query:async sql=>{queries.push(sql);return{rows:[]};}},altered,'projed_owner_disposable'),/exact source-owned/);
  assert.deepEqual(queries,[]);
 }
});
