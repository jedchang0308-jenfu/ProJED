import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {createManagedBinding,loadManagedBindingFiles,serializeManagedBinding} from '../../scripts/lib/dev139-managed-binding.mjs';
const binding=createManagedBinding({...loadManagedBindingFiles('.'),
  instance:'jenfu-platform-nonprod:asia-east1:jenfu-platform-nonprod-pg',database:'jenfu_stg'});
assert.equal(Object.keys(binding.migrationSha256).length,72);
assert.equal(binding.migrationSha256['db/migrations/0070_external_withdrawal_receipt_v1.sql'],'bb11c5e0673bd69f12eefadc37d4c71017a98023e85ef30a11fc8fb79dbd04f7');
assert.equal(binding.migrationSha256['db/migrations/0069_ai_admission_fence_v1.sql'],'e31457f7a1aa30bd525d4699fc77f703b0e98c66a49d13ddbf895f936420dfb3');
writeFileSync('binding.json',serializeManagedBinding(binding),{flag:'wx'});
