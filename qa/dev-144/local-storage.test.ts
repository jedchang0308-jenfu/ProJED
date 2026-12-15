import test from 'node:test';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {randomUUID} from 'node:crypto';
import {unlink,rmdir} from 'node:fs/promises';
import {createDev023FileStorage} from '../../scripts/ai/local-storage.js';
import {KernelError} from '../../server/errors.js';

test('local native storage fixture preserves exact bytes/generation across restart and never overwrites',async()=>{
 const root=resolve('output/dev144/local/audio-storage-unit-'+randomUUID()),key=Array.from({length:4},()=>randomUUID()).join('/')+'/v1/0.webm';
 const storage=await createDev023FileStorage(root),bytes=Buffer.from([0,1,2,3,254,255]);
 const written=await storage.upload(key,bytes,'audio/webm');
 const reopened=await createDev023FileStorage(root),read=await reopened.read(key);
 assert.deepEqual(read.bytes,bytes);assert.equal(read.generation,written.generation);
 await assert.rejects(storage.upload(key,Buffer.from([5]),'audio/webm'),(e:unknown)=>e instanceof KernelError&&e.code==='MEETING_STORAGE_CONFLICT');
 await assert.rejects(storage.delete(key,'1'),(e:unknown)=>e instanceof KernelError&&e.code==='MEETING_STORAGE_CONFLICT');
 assert.deepEqual((await reopened.read(key)).bytes,bytes);
 await reopened.delete(key,written.generation);await storage.delete(key,written.generation);
 await assert.rejects(storage.read(key));
 await unlink(resolve(root,'marker.json'));await rmdir(resolve(root,'objects'));await rmdir(root);
});
test('local native storage fixture rejects paths outside its task and mismatched MIME before writing',async()=>{
 await assert.rejects(createDev023FileStorage(resolve('output/outside-task-storage')));
 const root=resolve('output/dev144/local/audio-storage-unit-'+randomUUID()),storage=await createDev023FileStorage(root);
 await assert.rejects(storage.upload('../escape',Buffer.from([1]),'audio/webm'));
 const key=Array.from({length:4},()=>randomUUID()).join('/')+'/v1/0.webm';
 await assert.rejects(storage.upload(key,Buffer.from([1]),'audio/wav'));
 await unlink(resolve(root,'marker.json'));await rmdir(resolve(root,'objects'));await rmdir(root);
});
