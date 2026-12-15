/** Explicit disposable storage fixture. Preserves bytes/generations across an
 * owned runtime restart; never contacts GCS or grants a provider credential. */
import {mkdir,readFile,writeFile,unlink,rmdir,stat} from 'node:fs/promises';
import {resolve,relative} from 'node:path';
import {createHash,randomInt} from 'node:crypto';
import type {MeetingAudioStorage,MeetingAudioReadResult} from '../../server/meetingAudioStorage.js';
import type {RuntimeConfig} from '../../server/config.js';
import {KernelError,type KernelErrorCode} from '../../server/errors.js';

const sha=(value:string|Uint8Array)=>createHash('sha256').update(value).digest('hex');
const uuid='[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const keyPattern=new RegExp(`^${uuid}/${uuid}/${uuid}/${uuid}/v[1-9][0-9]*/(?:0|[1-9][0-9]*)\\.(webm|ogg|m4a|mp3|wav)$`,'i');
const mimeByExt:Record<string,string>={webm:'audio/webm',ogg:'audio/ogg',m4a:'audio/mp4',mp3:'audio/mpeg',wav:'audio/wav'};
const error=(code:KernelErrorCode='MEETING_STORAGE_UNAVAILABLE',status=503)=>new KernelError(code,'Disposable audio fixture unavailable',status);
export async function createDev023FileStorage(root:string):Promise<MeetingAudioStorage>{
 const allowed=resolve('output/dev144/local'),directory=resolve(root),within=relative(allowed,directory);
 if(!/^audio-storage-(?:fixture|unit-[a-f0-9-]{36})$/.test(within))throw error('CONFIG_INVALID');
 await mkdir(directory,{recursive:true});
 const marker=JSON.stringify({format:'projed.dev023.audio-storage-fixture.v1',database:'jenfu_local_dev023',root:directory});
 const markerPath=resolve(directory,'marker.json');
 try{await writeFile(markerPath,marker,{flag:'wx',mode:0o600});}catch(e){if((e as NodeJS.ErrnoException).code!=='EEXIST')throw e;}
 if(await readFile(markerPath,'utf8')!==marker)throw error('CONFIG_INVALID');
 const objects=resolve(directory,'objects');await mkdir(objects,{recursive:true});
 const location=(key:string)=>{const match=keyPattern.exec(key);if(!match)throw error('DOMAIN_DATA_INVALID',400);return {path:resolve(objects,sha(key)),mime:mimeByExt[match[1]!.toLowerCase()]!};};
 const read=async(key:string,signal?:AbortSignal):Promise<MeetingAudioReadResult>=>{
  if(signal?.aborted)throw error();const target=location(key);
  try{
   const metadata=JSON.parse(await readFile(resolve(target.path,'metadata.json'),'utf8'));
   const bytes=await readFile(resolve(target.path,'bytes'));
   if(metadata.key!==key||metadata.contentType!==target.mime||metadata.size!==bytes.length||metadata.sha256!==sha(bytes)
     ||!Number.isSafeInteger(metadata.size)||metadata.size<1||metadata.size>10*1024*1024||!(/^[1-9][0-9]{0,18}$/).test(metadata.generation))throw error();
   return {bytes,contentType:metadata.contentType,size:metadata.size,generation:metadata.generation};
  }catch{throw error();}
 };
 return {
  read,
  async upload(key,bytes,mime,signal){
   if(signal?.aborted)throw error('MEETING_STORAGE_NOT_SENT');const target=location(key);
   if(mime!==target.mime||bytes.length<1||bytes.length>10*1024*1024)throw error('DOMAIN_DATA_INVALID',400);
   try{await mkdir(target.path);}catch(e){if((e as NodeJS.ErrnoException).code==='EEXIST')throw error('MEETING_STORAGE_CONFLICT',409);throw error('MEETING_STORAGE_NOT_SENT');}
   const generation=(BigInt(Date.now())*1000000n+BigInt(randomInt(1000000))).toString();
   const metadata={key,contentType:mime,size:bytes.length,sha256:sha(bytes),generation};
   // Metadata is the commit marker; incomplete writes remain unavailable and
   // cannot be replaced by a guessed second upload.
   await writeFile(resolve(target.path,'bytes'),bytes,{flag:'wx',mode:0o600});
   await writeFile(resolve(target.path,'metadata.json'),JSON.stringify(metadata),{flag:'wx',mode:0o600});
   return {contentType:mime,size:bytes.length,generation};
  },
  async delete(key,generation,signal){
   const target=location(key);
   try{await stat(target.path);}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return;throw error();}
   const existing=await read(key,signal);if(existing.generation!==generation)throw error('MEETING_STORAGE_CONFLICT',409);
   await unlink(resolve(target.path,'metadata.json'));await unlink(resolve(target.path,'bytes'));await rmdir(target.path);
  },
 };
}
export async function createDev023RuntimeStorage(config:RuntimeConfig){
 if(process.env.PROJED_AI_LOCAL_STORAGE_FIXTURE!=='1')return undefined;
 if(config.env!=='disposable'||config.binding.databaseName!=='jenfu_local_dev023'||config.profile.database.host!=='127.0.0.1'
  ||process.env.K_SERVICE||process.env.PORTAL_AI_ENVIRONMENT!=='local')throw error('CONFIG_INVALID');
 return createDev023FileStorage(resolve('output/dev144/local/audio-storage-fixture'));
}
