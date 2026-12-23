import { proJetSetting } from './proJetSetting.js';
import type {IncomingMessage} from 'node:http';
import {randomUUID} from 'node:crypto';
import {createRemoteJWKSet,jwtVerify,type JWTVerifyGetKey} from 'jose';
import {signLocalAiRequest,verifyLocalAiRequest} from '../vendor/ai-app-v1/local-workload.mjs';
import {AiError,AI_CONTRACT,object,text} from './aiContract.js';
import {createServiceIdentityTokenProvider} from './serviceIdentityToken.js';

/** Shared Google verification policy. Production supplies only Google's remote
 * JWKS resolver; isolated crypto tests supply their own generated public JWKS. */
export async function verifyGoogleAiWorkload(token:string,getKey:JWTVerifyGetKey,env:NodeJS.ProcessEnv,origin:string) {
  const {payload}=await jwtVerify(token,getKey,{algorithms:['RS256'],issuer:['https://accounts.google.com','accounts.google.com'],audience:origin,
    requiredClaims:['iss','sub','aud','iat','exp','email','email_verified'],maxTokenAge:'1h'});
  if(payload.sub!==text(proJetSetting(env, 'AI_PLATFORM_SERVICE_SUBJECT'))||payload.email!==text(proJetSetting(env, 'AI_PLATFORM_SERVICE_EMAIL'))
    ||payload.email_verified!==true||payload.aud!==origin)throw Error('Workload identity mismatch');
}

export function createAiTransport(env: NodeJS.ProcessEnv,origin:string) {
  const environment=env.PORTAL_AI_ENVIRONMENT ?? 'production';
  const platformOrigin=text(proJetSetting(env, 'AI_PLATFORM_ORIGIN'));
  const local=environment==='local';
  const validOrigin=(value:string)=>{
    const u=new URL(value);
    if(u.origin!==value || u.username || u.password || (local
      ? u.protocol!=='http:' || !['localhost','127.0.0.1','[::1]'].includes(u.hostname)
      : u.protocol!=='https:')) throw new AiError('contract_mismatch',503);
  };
  validOrigin(platformOrigin);validOrigin(origin);
  const publicKeys=object(JSON.parse(env.JENFU_AI_LOCAL_WORKLOAD_PUBLIC_KEYS_JSON ?? '{}'));
  const getKey=local ? undefined : createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'),{timeoutDuration:3000});
  const tokenProvider=local ? undefined : createServiceIdentityTokenProvider({brokerOrigin:platformOrigin});
  return {environment,
    async verifyWorkload(request:IncomingMessage,rawBody:string) {
      const header=request.headers.authorization ?? '';
      try {
        if(local) {
          if(!header.startsWith('JenfuLocal '))throw Error();
          verifyLocalAiRequest({proof:header.slice(11),publicKey:pemKey(publicKeys.platform,'PUBLIC'),subject:'platform',audience:origin,
            method:request.method!,url:origin+request.url,body:rawBody});
        }else {
          if(!header.startsWith('Bearer '))throw Error();
          await verifyGoogleAiWorkload(header.slice(7),getKey!,env,origin);
        }
      }catch{throw new AiError('unauthenticated',401);}
    },
    async exchange(handoffCode:string) {
      const url=platformOrigin+'/api/ai/v1/handoffs/exchange';
      const raw=JSON.stringify({contractVersion:AI_CONTRACT,appKey:'projed',handoffCode});
      const authorization=local ? 'JenfuLocal '+signLocalAiRequest({privateKey:textKey(env.JENFU_AI_LOCAL_WORKLOAD_PRIVATE_KEY),subject:'projed',audience:platformOrigin,method:'POST',url,body:raw})
        : 'Bearer '+await tokenProvider!(platformOrigin);
      const response=await fetch(url,{method:'POST',headers:{authorization,'content-type':'application/json','x-request-id':randomUUID()},body:raw,redirect:'error',signal:AbortSignal.timeout(5000)});
      if(!response.ok){
        // Only an explicit rejection from the handoff endpoint is an authentication failure.
        const failure=response.status===400 ? await response.json().catch(()=>null) as {contractVersion?:unknown;error?:{code?:unknown}}|null : null;
        if(response.status===401 || (failure?.contractVersion===AI_CONTRACT && failure?.error?.code==='invalid_grant'))
          throw new AiError('unauthenticated',401);
        throw new AiError('source_unavailable',503);
      }
      const chunks:Uint8Array[]=[];let size=0;
      if(!response.body)throw new AiError('source_unavailable',503);
      for await(const chunk of response.body){size+=chunk.byteLength;if(size>32768)throw new AiError('source_unavailable',503);chunks.push(chunk);}
      return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
    },
  };
}
function textKey(value:unknown):string {
  if(typeof value!=='string'||!value.includes('PRIVATE KEY')||value.length>16384)throw new AiError('source_unavailable',503);
  return value;
}
function pemKey(value:unknown,kind:string):string {
  if(typeof value!=='string'||!value.includes(`${kind} KEY`)||value.length>16384)throw new AiError('source_unavailable',503);
  return value;
}
