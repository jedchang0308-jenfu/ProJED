// Two Cloud Run URLs of the same private service, with separate host-only sessions.
export const mainOrigin='https://projed-stg-1055054506544.asia-east1.run.app';
export const quickOrigin='https://projed-stg-vfdbhti6ua-de.a.run.app';

const platform='https://jenfu-platform-stg-1055054506544.asia-east1.run.app';
const dbUrl='postgresql://dev023-stg-projed-runtime%40jenfu-platform-nonprod.iam@127.0.0.1:5432/jenfu_stg';
const settings={
 PROJED_ENV:'managed',PROJED_APP_ENTRY:'main',PROJED_RUNTIME_BINDING_FILE:'binding.json',
 PROJED_DATABASE_URL:dbUrl,PROJED_PUBLIC_APP_URL:mainOrigin,PROJED_MAIN_PUBLIC_ORIGIN:mainOrigin,PROJED_QUICK_PUBLIC_ORIGIN:quickOrigin,
 PROJED_SSO_BROKER_ORIGIN:platform,PROJED_AI_PLATFORM_ORIGIN:platform,
 PROJED_AI_ENABLED:'1',PORTAL_AI_ENVIRONMENT:'staging',
 PROJED_AI_PLATFORM_SERVICE_SUBJECT:'105366197582286091124',
 PROJED_AI_PLATFORM_SERVICE_EMAIL:'dev010-stg-platform-runtime@jenfu-platform-nonprod.iam.gserviceaccount.com',
};

// The image supplies defaults. Refuse conflicting Cloud Run bindings before
// changing process.env, including the current spelling used during rollout.
export function stagingSettings(input){
 for(const [key,value] of Object.entries(settings)){
  const alias=key.replace(/^PROJED_/,'PROJET_');
  for(const name of alias===key?[key]:[key,alias]){
   if(input[name]!==undefined && input[name]!==value)throw Error('STG_SETTING_CONFLICT:'+name);
  }
 }
 return {...settings};
}
