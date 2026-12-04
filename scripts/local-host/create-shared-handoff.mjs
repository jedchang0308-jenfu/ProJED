import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {randomBytes,randomUUID,createHash} from 'node:crypto';
const root=resolve('output/local-host/shared-private');
const save=(name,value)=>writeFileSync(join(root,name),JSON.stringify(value,null,2),{mode:0o600});
const accountsFile=join(root,'accounts.json');
if(!existsSync(accountsFile))save('accounts.json',[
  ['admin','中央 ProJED 管理員',null],['viewer','中央 ProJED 唯讀','viewer'],['outsider','中央 ProJED 非成員',null],
].map(([key,label,role])=>({identitySubject:'dev021-projed-'+key,principalId:'dev021-projed-'+key,employeeId:'employee-dev021-projed-'+key,
  employeeId:'employee-dev021-projed-'+key,localUserId:randomUUID(),label,mappingRevision:'1',authEpoch:1,role})));
const portalFile=join(root,'portal.json');
if(!existsSync(portalFile))save('portal.json',{brokerOrigin:'http://localhost:12000',callerToken:randomBytes(32).toString('base64url')});
const binding=JSON.parse(readFileSync(portalFile));
const common={PROJED_LOCAL_RUNTIME_ENV_FILE:join(root,'runtime-env.json'),PROJED_LOCAL_DATA_SERVICE_BINDING:join(root,'data-binding.json')};
save('standalone-env.json',{...common,PROJED_LOCAL_PORT:'12041'});
save('integrated-env.json',{...common,PROJED_LOCAL_PORT:'12042',PROJED_LOCAL_PORTAL_BINDING:portalFile});
save('handoff.json',{version:1,worktree:process.cwd(),databasePort:53461,database:'jenfu_local_shared_daily',
  runtimeBinding:join(root,'runtime-binding.json'),accountsFile,portalFile,
  portalClient:{id:'projed',audience:'projed',origin:'http://127.0.0.1:12042',
    callback:'http://127.0.0.1:12042/api/auth/jenfu-sso/callback',
    callerTokenSha256:createHash('sha256').update(binding.callerToken).digest('hex')},
  applications:[{id:'projed',worktree:process.cwd(),origin:'http://127.0.0.1:12042',
    callback:'http://127.0.0.1:12042/api/auth/jenfu-sso/callback',script:'scripts/local-host/run.mjs',
    args:['--integrated'],environmentFile:join(root,'integrated-env.json'),healthPath:'/api/v1/session',
    startPath:'/api/v1/session/login',startMethod:'POST',startBody:{entry:'main',returnPath:'/'},
    authorizationJsonField:'data.authorizationUrl'},
    {id:'projed-standalone',worktree:process.cwd(),origin:'http://localhost:12041',script:'scripts/local-host/run.mjs',
      args:[],environmentFile:join(root,'standalone-env.json'),healthPath:'/health/ready'}],
  administration:{applicationId:'projed',definitionVersion:'projed.administration.2026-12-03.v1',
    profileId:'projed-full-application-administration',definitionSha256:'220d80443398909c4250e4d02e1b19ba7b4c6e03d06d11dd7daba6435a97f35c'},
  centralAppointmentsModified:false});
console.log(JSON.stringify({privateHandoff:join(root,'handoff.json'),accountsFile}));
