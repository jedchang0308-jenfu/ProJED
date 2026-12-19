import test from 'node:test';
import { verifiedBaseline } from '../../../scripts/plan-dev139-maintenance.mjs';
const {structuredClone}=globalThis;
import assert from 'node:assert/strict';
import {verifyPairedEvidence} from '../../../scripts/lib/dev144-paired-proof.mjs';
import {S3_MIGRATION_PATHS} from '../../../scripts/lib/dev139-migration-paths.mjs';
import {CLOUD_RUN_TARGET} from '../../../scripts/lib/dev139-cloud-run-plan.mjs';

test('pair evidence binds exact provider images, full migrations and retained asset tree',()=>{
  const repo=CLOUD_RUN_TARGET.repository+'/projed-prod';
  const images=['','-asr-job'].map((suffix,i)=>({name:repo+suffix+':test',digest:'sha256:'+String(i).repeat(64)}));
  const binding={migrationSha256:Object.fromEntries(S3_MIGRATION_PATHS.map(p=>[p,'a'.repeat(64)])),staticFixtureSha256:'b'.repeat(64)};
  const evidence={provider:{buildImages:images},imageDigest:repo+'@'+images[0].digest,projectedPair:{job:repo+'-asr-job@'+images[1].digest},
    buildProof:['runtime','asr-job'].map(target=>({target,releaseId:'test',previous:'VERIFIED_AND_RETAINED',installedFileCount:S3_MIGRATION_PATHS.length+1,
      staticFixtureSha256:binding.staticFixtureSha256,binding:structuredClone(binding),tree:'c'.repeat(64)}))};
  assert.deepEqual(verifyPairedEvidence(evidence),binding);
  const release = sourceRevision => ({
    ...evidence, sourceRevision, provider: { ...evidence.provider, status: 'SUCCESS' },
    buildProof: evidence.buildProof.map(p => ({ ...structuredClone(p), sourceRevision, web: 4, analysis: 1 })),
  });
  const web = release('a'.repeat(40));
  const job = release('b'.repeat(40));
  assert.equal(verifiedBaseline(web, job).analysisBaseline.sourceRevision, job.sourceRevision);
  assert.throws(() => verifiedBaseline(web, { ...job, sourceRevision: web.sourceRevision }));
  for (const proof of job.buildProof) proof.binding.migrationSha256[S3_MIGRATION_PATHS[0]] = 'd'.repeat(64);
  assert.throws(() => verifiedBaseline(web, job));
  for(const mutate of [x=>x.provider.buildImages.reverse().pop(),x=>x.projectedPair.job=x.imageDigest,
    x=>x.buildProof[1].tree='e'.repeat(64),x=>x.buildProof[0].binding.migrationSha256[S3_MIGRATION_PATHS[0]]='d'.repeat(64),
    x=>x.buildProof[1].target='runtime',x=>x.buildProof[0].staticFixtureSha256='a'.repeat(64)]){
    const bad=structuredClone(evidence);mutate(bad);assert.throws(()=>verifyPairedEvidence(bad));
  }
});
