// Only compile inside the staging image (or a fresh CI checkout).
// Production source, profiles and database files never change in the owner checkout.
import assert from 'node:assert/strict';
import {existsSync,readFileSync,writeFileSync} from 'node:fs';
assert(!existsSync('.git') && (process.cwd()==='/app'||(process.env.GITHUB_ACTIONS==='true'&&process.cwd().startsWith(process.env.RUNNER_TEMP+'/'))));
const profile='config/dev-139/s3-managed.profile.json';
const origin='https://projed-stg-1055054506544.asia-east1.run.app';
const pins=[
 ['rememberedDeviceEnabled: boolean = true;', 'rememberedDeviceEnabled: boolean = false;'],
 ['https://projed-prod-56gnizku7q-de.a.run.app',origin],
 ['https://projed-cc78d.web.app',origin],['https://projed-cc78d.firebaseapp.com',origin],
 ['https://projed-prod-9536592944.asia-east1.run.app',origin],
 ['https://jenfu-platform-prod-9536592944.asia-east1.run.app','https://jenfu-platform-stg-1055054506544.asia-east1.run.app'],
 ['https://orgmaster-prod-9536592944.asia-east1.run.app','https://orgmaster-stg-1055054506544.asia-east1.run.app'],
 ['jenfu_prod','jenfu_stg'],['projed-prod-runtime@','dev023-stg-projed-runtime@'],
 ['projed-prod-migrator@','dev023-stg-projed-migrator@'],
 ['projed-prod-importer@','disabled-no-importer@'],
 ['jenfu-platform-prod','jenfu-platform-nonprod'],['9536592944','1055054506544'],
 ['projed-release','dev023-projed-staging'],
];
for(const file of [profile,'shared/dev139ManagedDatabase.mjs','shared/dev139DeploymentTarget.mjs',
 'shared/dev139DeploymentTarget.d.mts','server/config.ts','server/agentStatus.ts','server/externalBoardInvites.ts',
 'src/features/quickTaskCapture/origins.ts','src/services/platformLogout.ts','src/services/sessionPolicy.ts']){
 const input=readFileSync(file,'utf8');
 let text=pins.reduce((t,[from,to])=>t.replaceAll(from,to),input);
 assert.notEqual(text,input,file);
 if(file===profile){
  const config=JSON.parse(text);
  config.runtime.pool.max=2;
  text=JSON.stringify(config,null,2)+'\n';
 }
 if(file==='server/agentStatus.ts')text=text.replaceAll("'production'","'staging'");
 assert(!/jenfu_prod|jenfu-platform-prod|9536592944|projed-prod-|projed-cc78d/.test(text),file);
 writeFileSync(file,text);
}
