import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {mainOrigin} from './origins.mjs';
import {createManagedBinding,loadManagedBindingFiles,serializeManagedBinding} from '../../scripts/lib/dev139-managed-binding.mjs';
// Both the live shell and retained offline copies must return to this STG service.
const releases=readdirSync('dist/app-releases');
assert(releases.length>0);
for(const dir of ['dist',...releases.map(id=>'dist/app-releases/'+id)]){
  const html=readFileSync(dir+'/pwa-update-bridge.html','utf8');
  assert.deepEqual([...html.matchAll(/(?:url=|href=")([^"]+)"/gi)].map(m=>m[1]),
    [mainOrigin+'/',mainOrigin+'/'],'STG update bridge destination mismatch');
}
const source=loadManagedBindingFiles('.');
const binding=createManagedBinding({...source,
  instance:'jenfu-platform-nonprod:asia-east1:jenfu-platform-nonprod-pg',database:'jenfu_stg'});
const paths=Object.keys(binding.migrationSha256).sort();
const manifest=source.profile.migrations.map(m=>m.path);
assert.deepEqual(paths,manifest.toSorted());
// The supported upgrade remains exactly the sealed predecessor plus receipt, board privacy and handoff.
assert.equal(manifest.at(-1),'db/migrations/0072_board_ownership_transfer_v1.sql');
assert.equal(manifest.at(-2),'db/migrations/0071_direct_board_authority_v1.sql');
assert.equal(manifest.at(-3),'db/migrations/0070_external_withdrawal_receipt_v1.sql');
assert.equal(manifest.at(-4),'db/migrations/0069_ai_admission_fence_v1.sql');
// Exact path + byte checksums from the 71-entry STG job image a02a4e38.
// Never normalize SQL or accept an alternative digest at runtime.
const legacy=manifest.slice(0,-3).sort();
const digest=createHash('sha256').update(JSON.stringify(legacy.map(p=>[p,binding.migrationSha256[p]]))).digest('hex');
assert.equal(digest,'49d4118c0728de1463a5397caf11a07dbd83f23b14b6d28538fa2fadbf530302',
 'STG_HISTORICAL_SQL_MISMATCH: export db/migrations via git -c core.autocrlf=true archive');
assert.equal(binding.migrationSha256['db/migrations/0070_external_withdrawal_receipt_v1.sql'],'bb11c5e0673bd69f12eefadc37d4c71017a98023e85ef30a11fc8fb79dbd04f7');
assert.equal(binding.migrationSha256['db/migrations/0069_ai_admission_fence_v1.sql'],'e31457f7a1aa30bd525d4699fc77f703b0e98c66a49d13ddbf895f936420dfb3');
assert.equal(binding.migrationSha256['db/migrations/0071_direct_board_authority_v1.sql'],'7feacada9deb1ec0dedca5fab8bde4bf9823e47ea35ff4fdc1aac821f1c79cee');
assert.equal(binding.migrationSha256['db/migrations/0072_board_ownership_transfer_v1.sql'],'0792b3b265046d0e75dddf851387a6279ca15cc3abac5eca0f36d56014fc9812');
writeFileSync('binding.json',serializeManagedBinding(binding),{flag:'wx'});
