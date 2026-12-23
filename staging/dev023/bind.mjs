import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {writeFileSync} from 'node:fs';
import {createManagedBinding,loadManagedBindingFiles,serializeManagedBinding} from '../../scripts/lib/dev139-managed-binding.mjs';
const binding=createManagedBinding({...loadManagedBindingFiles('.'),
  instance:'jenfu-platform-nonprod:asia-east1:jenfu-platform-nonprod-pg',database:'jenfu_stg'});
const paths=Object.keys(binding.migrationSha256).sort();
assert.equal(paths.length,72);
// Exact path + byte checksums from the 71-entry STG job image a02a4e38.
// Never normalize SQL or accept an alternative digest at runtime.
const legacy=paths.filter(p=>p!=='db/migrations/0070_external_withdrawal_receipt_v1.sql');
assert.equal(legacy.length,71);
const digest=createHash('sha256').update(JSON.stringify(legacy.map(p=>[p,binding.migrationSha256[p]]))).digest('hex');
assert.equal(digest,'49d4118c0728de1463a5397caf11a07dbd83f23b14b6d28538fa2fadbf530302',
 'STG_HISTORICAL_SQL_MISMATCH: export db/migrations via git -c core.autocrlf=true archive');
assert.equal(binding.migrationSha256['db/migrations/0070_external_withdrawal_receipt_v1.sql'],'bb11c5e0673bd69f12eefadc37d4c71017a98023e85ef30a11fc8fb79dbd04f7');
assert.equal(binding.migrationSha256['db/migrations/0069_ai_admission_fence_v1.sql'],'e31457f7a1aa30bd525d4699fc77f703b0e98c66a49d13ddbf895f936420dfb3');
writeFileSync('binding.json',serializeManagedBinding(binding),{flag:'wx'});
