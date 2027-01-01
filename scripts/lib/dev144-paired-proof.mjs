import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createManagedBinding } from './dev139-managed-binding.mjs';
import { MANAGED_DATABASE } from '../../shared/dev139ManagedDatabase.mjs';
import { S3_MIGRATION_PATHS } from './dev139-migration-paths.mjs';
import { CLOUD_RUN_TARGET } from './dev139-cloud-run-plan.mjs';

// Render the node -e argument of each existing network-disabled image check.
// Git blobs, not the working tree or the provider's own reported file count,
// define the immutable profile and migration checksums.
export function pairedProofProgram(target, sourceRevision, releaseId) {
  assert.ok(['runtime','asr-job'].includes(target));
  assert.match(sourceRevision,/^[a-f0-9]{40}$/);
  assert.match(releaseId,/^[a-z][a-z0-9-]{0,33}$/);
  const blob=path=>execFileSync('git',['show',sourceRevision+':'+path]);
  const profilePath='config/dev-139/s3-managed.profile.json';
  const profileBytes=blob(profilePath),profile=JSON.parse(profileBytes);
  assert.deepEqual(profile.migrations.map(x=>x.path),S3_MIGRATION_PATHS);
  const binding=createManagedBinding({instance:MANAGED_DATABASE.cloudSqlInstance,profileBytes,profile,
    migrationBytesByPath:new Map(S3_MIGRATION_PATHS.map(p=>[p,blob(p)])),staticFixtureBytes:Buffer.alloc(0)});
  delete binding.staticFixtureSha256; // Measured inside each image below.
  const expected={ [profilePath]:binding.profileSha256,...binding.migrationSha256 };
  return 'const input='+JSON.stringify({target,sourceRevision,releaseId,binding,expected})+';('+inspectImage.toString()+')(input)';
}

async function inspectImage({target,sourceRevision,releaseId,binding,expected}) {
  const {readFileSync:read}=await import('node:fs');
  const {createHash:hash}=await import('node:crypto');
  const sha=bytes=>hash('sha256').update(bytes).digest('hex');
  for(const [path,digest] of Object.entries(expected))if(sha(read(path))!==digest)throw Error('Installed source mismatch');
  const bytes=read('dist/dev139-cloud-run-meta.json'),meta=JSON.parse(bytes);
  const manifest=JSON.parse(read('http-artifact-manifest.json'));
  if(process.getuid()!==1000||meta.previousAssets!=='VERIFIED_AND_RETAINED'||meta.backend!=='http'
    ||[manifest,meta].some(m=>m.sourceRevision!==sourceRevision||m.releaseId!==releaseId))throw Error('Image metadata mismatch');
  const {WEB_CONNECTION_LIMIT:web,MEETING_CONNECTION_LIMIT:analysis}=await import('./dist-server/server/db.js');
  if(web!==4||analysis!==1)throw Error('Capacity mismatch');
  for(const f of manifest.artifact.entries)if(sha(read('dist/'+f.path))!==f.sha256)throw Error('Asset mismatch');
  binding.staticFixtureSha256=sha(bytes);
  console.log('PLACEMENT_RELEASE_PROOF='+JSON.stringify({target,web,analysis,previous:meta.previousAssets,
    sourceRevision,releaseId,staticFixtureSha256:binding.staticFixtureSha256,tree:manifest.artifact.treeSha256,
    installedFileCount:Object.keys(expected).length,binding}));
}

// A predecessor may be used for readback only. Recompute all hashes
// against the immutable predecessor Git tree before accepting either proof.
export function verifyInstalledBaseline(evidence) {
  const binding=evidence.buildProof[0].binding;
  const count=Object.keys(binding.migrationSha256).length;
  if(count!==65 && count!==66 && count!==68 && count!==70 && count!==72)return verifyPairedEvidence(evidence);
  const paths=S3_MIGRATION_PATHS.slice(0,count);
  assert.equal(binding.profileSha256,count===72?'88146a6c570a98a2b519058b82b60b6be4d1a92096f5479253e916d128484fee':count===70?'87bf41ce1ca5a244d3af0f9ffc00beba80349a4ef5bd8e8c29ea131e0db663b9':count===68?'289b28676fcbcab9ea2b1e77be03e9323cd4e1c3b5ba052fbcdced3a255ae30a':
    count===66?'77fa27856821bc4592a8360753ce7cc161b4fedfa7e87c297a458748abdd4369':'c0786f1aad997b27248fc19c65b8f07b04cdccebc23a50ef102bbf1e9b6649c9');
  assert.match(evidence.sourceRevision,/^[0-9a-f]{40}$/);
  const read=path=>execFileSync('git',['show',evidence.sourceRevision+':'+path]);
  const digest=path=>createHash('sha256').update(read(path)).digest('hex');
  assert.equal(digest('config/dev-139/s3-managed.profile.json'),binding.profileSha256);
  for(const path of paths)assert.equal(digest(path),binding.migrationSha256[path]);
  return verifyPair(evidence,paths);
}
export function verifyPairedEvidence(evidence) {
  return verifyPair(evidence,S3_MIGRATION_PATHS);
}
function verifyPair(evidence,paths) {
  const proofs=evidence.buildProof;
  assert.deepEqual(proofs.map(x=>x.target).sort(),['asr-job','runtime']);
  const images=evidence.provider.buildImages;
  assert.equal(images.length,2);
  for(const proof of proofs){
    const repo=CLOUD_RUN_TARGET.repository+'/projed-prod'+(proof.target==='runtime'?'':'-asr-job');
    const rows=images.filter(x=>x.name===repo+':'+proof.releaseId);
    assert.equal(rows.length,1);
    assert.match(rows[0].digest,/^sha256:[a-f0-9]{64}$/);
    const uri=repo+'@'+rows[0].digest;
    assert.equal(uri,proof.target==='runtime'?evidence.imageDigest:evidence.projectedPair.job);
    assert.equal(proof.previous,'VERIFIED_AND_RETAINED');
    assert.equal(proof.installedFileCount,paths.length+1);
    assert.equal(proof.tree,proofs[0].tree);
    assert.match(proof.tree,/^[a-f0-9]{64}$/);
    assert.deepEqual(proof.binding,proofs[0].binding);
    assert.deepEqual(Object.keys(proof.binding.migrationSha256),paths);
    assert.equal(proof.binding.staticFixtureSha256,proof.staticFixtureSha256);
  }
  return proofs[0].binding;
}

if(import.meta.main)process.stdout.write(pairedProofProgram(...process.argv.slice(2)));
