import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCentralProof, parseLocalGoogleProof, validateCentralBinding } from './central-handoff.js';
import {assertCentralAuthority,authorityOwnerConnection,authorityDailyOwnerConnection} from './central-authority.js';
import {localGoogleVerificationProof} from './google-session.js';
import {parsePlatformHandoffV4} from '../../server/platformHandoff.js';
const binding = {brokerOrigin:'http://localhost:22400',callerToken:'a'.repeat(43)};
test('owner preparation never rewrites daily, remote or wrong-role credentials',()=>{
  const valid={migratorUrl:'postgresql://postgres:synthetic@127.0.0.1:53461/jenfu_local_shared_daily'};
  assert.equal(authorityOwnerConnection(valid).port,53461);
  for(const from of ['localhost:53461','127.0.0.1:5432','remote.example:53461'])assert.throws(()=>authorityOwnerConnection({migratorUrl:valid.migratorUrl.replace('127.0.0.1:53461',from)}));
  assert.throws(()=>authorityOwnerConnection({migratorUrl:valid.migratorUrl.replace('/jenfu_local_shared_daily','/postgres')}));
  assert.throws(()=>authorityOwnerConnection({migratorUrl:valid.migratorUrl.replace('postgres:synthetic','runtime:synthetic')}));
  assert.throws(()=>authorityOwnerConnection({migratorUrl:valid.migratorUrl+'?sslmode=disable'}));
});
test('publication advances independently of exact identity and global epoch',()=>{
  const row={authority_bound:true,identity_subject:'s',principal_id:'p',employee_id:'e',mapping_revision:'15',auth_epoch:'0'};
  const valid={identity:{identitySubject:'s',principalId:'p',employeeId:'e'},mappingRevision:'16',authState:{authEpoch:0}};
  assertCentralAuthority(row,valid);
  for(const bad of [{...valid,mappingRevision:'14'},{...valid,authState:{authEpoch:1}},
    {...valid,identity:{...valid.identity,employeeId:'other'}},{...valid,identity:{...valid.identity,principalId:'other'}},
    {...valid,identity:{...valid.identity,identitySubject:'other'}}])assert.throws(()=>assertCentralAuthority(row,bad));
  assert.throws(()=>assertCentralAuthority({...row,authority_bound:false},valid));
});
function proof() {
  const now = Date.now();
  return {contractVersion:'jenfu.local-host-handoff.v1',issuer:binding.brokerOrigin+'/api/sso',audience:'projed',
    source:'central-test',identity:{identityIssuer:'urn:jenfu:local-principal-sandbox',identitySubject:'p',principalId:'p1',employeeId:null},
    mappingRevision:'1',authState:{authEpoch:1,revokedBefore:null},authenticatedAt:new Date(now-1000).toISOString(),
    issuedAt:new Date(now).toISOString(),expiresAt:new Date(now+60000).toISOString(),
    sourceSessionExpiresAt:new Date(now+3600000).toISOString(),authorization:null};
}
function proofV2() {
  const now=Date.now();
  return {...proof(),contractVersion:'jenfu.local-host-handoff.v2',expiresAt:new Date(now+60000).toISOString(),
    sourceSessionExpiresAt:null,sessionPolicy:{policyVersion:'jenfu.local-session-policy.v1',persistence:'local-unbounded'}};
}
test('exact local central proof and loopback caller binding',() => {
  validateCentralBinding(binding);
  assert.equal(parseCentralProof(proof(),binding).source,'central-test');
  assert.throws(() => validateCentralBinding({...binding,brokerOrigin:'https://example.com'}));
});
test('joint v2 accepts exact unbounded source policy while retaining a short single-use exchange horizon',()=>{
  const parsed=parseCentralProof(proofV2(),binding);
  assert.equal(parsed.contractVersion,'jenfu.local-host-handoff.v2');
  assert.equal(parsed.sourceSessionExpiresAt,null);
  assert.equal(parsed.sessionPolicy?.persistence,'local-unbounded');
  for(const invalid of [
    {...proofV2(),sourceSessionExpiresAt:new Date(Date.now()+3600000).toISOString()},
    {...proofV2(),sessionPolicy:{policyVersion:'jenfu.local-session-policy.v1',persistence:'finite'}},
    {...proofV2(),sessionPolicy:{policyVersion:'jenfu.local-session-policy.v2',persistence:'local-unbounded'}},
    {...proofV2(),expiresAt:new Date(Date.now()+120000).toISOString()},
    {...proofV2(),authorization:{role:'owner'}},
  ])assert.throws(()=>parseCentralProof(invalid,binding));
  assert.throws(()=>parseCentralProof({...proof(),sessionPolicy:proofV2().sessionPolicy},binding));
});
test('reject source confusion, additional grants and wrong app or issuer',() => {
  for (const invalid of [{...proof(),source:'google'},{...proof(),audience:'fms'},
    {...proof(),issuer:'http://localhost:1/api/sso'},{...proof(),authorization:{role:'owner'}},
    {...proof(),role:'owner'}]) assert.throws(() => parseCentralProof(invalid,binding));
});
test('reject revoked, expired and overlong proof horizons',() => {
  assert.throws(() => parseCentralProof({...proof(),expiresAt:new Date(Date.now()-1).toISOString()},binding));
  assert.throws(() => parseCentralProof({...proof(),expiresAt:new Date(Date.now()+120000).toISOString()},binding));
  assert.throws(() => parseCentralProof({...proof(),authState:{authEpoch:1,revokedBefore:new Date().toISOString()}},binding));
});


test('synthetic issuer clock margin preserves strict future-issued rejection',t => {
  const now=Date.now();
  t.mock.method(Date,'now',()=>now);
  const valid=proof();
  assert.throws(()=>parseCentralProof({...valid,issuedAt:new Date(now+1).toISOString()},binding),/Expired central test identity/);
  const issued=now-1000;
  assert.equal(parseCentralProof({...valid,authenticatedAt:new Date(issued-1000).toISOString(),
    issuedAt:new Date(issued).toISOString(),expiresAt:new Date(issued+60000).toISOString()},binding).source,'central-test');
});

function localGoogleProof(secondFactor:'totp'|null=null) {
  const now=Date.now();
  return {contractVersion:'jenfu.local-google-handoff.v1',issuer:binding.brokerOrigin+'/api/sso',audience:'projed',source:'google',
    googleSubject:'immutable-google-1',principalKind:'personal',
    identity:{identityIssuer:'urn:jenfu:google-local',identitySubject:'firebase-user-1',principalId:'principal-1',employeeId:null},
    mappingRevision:'1',authState:{authEpoch:1,revokedBefore:null},authenticatedAt:new Date(now-1000).toISOString(),
    issuedAt:new Date(now).toISOString(),expiresAt:new Date(now+60000).toISOString(),sourceSessionExpiresAt:null,
    sessionPolicy:{policyVersion:'jenfu.local-session-policy.v1',persistence:'local-unbounded'},
    googleProof:{email:'person@example.test',emailVerified:true,signInProvider:'google.com',secondFactor},authorization:null};
}
test('exact local Google variant preserves both existing second-factor values and short code horizon',()=>{
  assert.equal(parseLocalGoogleProof(localGoogleProof('totp'),binding).googleProof.secondFactor,'totp');
  assert.equal(parseLocalGoogleProof(localGoogleProof(null),binding).googleProof.secondFactor,null);
  const employee={...localGoogleProof('totp'),principalKind:'employee',identity:{...localGoogleProof().identity,employeeId:'employee-1'}};
  assert.equal(parseLocalGoogleProof(employee,binding).identity.employeeId,'employee-1');
  for(const invalid of [
    {...localGoogleProof(),googleProof:{...localGoogleProof().googleProof,secondFactor:'sms'}},
    {...localGoogleProof(),identity:{...localGoogleProof().identity,googleSubject:'uncontracted'}},
    {...localGoogleProof(),sessionPolicy:{policyVersion:'jenfu.local-session-policy.v2',persistence:'local-unbounded'}},
    {...localGoogleProof(),expiresAt:new Date(Date.now()+61000).toISOString()},
    {...localGoogleProof(),sourceSessionExpiresAt:new Date(Date.now()+3600000).toISOString()},
    {...localGoogleProof(),googleProof:{...localGoogleProof().googleProof,extra:true}},
    {...localGoogleProof(),authState:{authEpoch:1,revokedBefore:'not-an-iso-instant'}},
    {...localGoogleProof(),googleSubject:undefined},
    {...localGoogleProof(),principalKind:'employee'},
    {...localGoogleProof(),principalKind:'unknown'},
    {...localGoogleProof(),identity:{...localGoogleProof().identity,employeeId:'employee-on-personal'}},
  ]) assert.throws(()=>parseLocalGoogleProof(invalid,binding));
});

test('local Google qualification uses native exact proof format and preserves immutable owner identity and factors',()=>{
  for(const factor of [null,'totp'] as const){
    const wire={...localGoogleProof(factor),identity:{...localGoogleProof().identity,identityIssuer:'https://accounts.google.com'}};
    const native=localGoogleVerificationProof(wire,binding);
    const pin={contractVersion:'jenfu.sso-handoff.v4' as const,issuer:wire.issuer,audience:'projed' as const,manifestSha256:'a'.repeat(64)};
    const parsed=parsePlatformHandoffV4(native,pin,Date.now(),'development');
    assert.equal(parsed.identity.googleSubject,wire.googleSubject);
    assert.equal(parsed.identity.principalKind,'personal');
    assert.equal(parsed.authentication.secondFactor,factor);
    assert.equal(parsed.expiresAt,wire.expiresAt);
    assert.equal(parsed.sourceSessionExpiresAt,wire.expiresAt);
  }
});


test('daily owner target must match native managed marker, loopback and exact nonproduction database',()=>{
 const connection={host:'127.0.0.1',port:51870,database:'jenfu_local_shared_daily',user:'postgres',password:'synthetic'};
 const native={sandboxId:'shared-daily',host:'127.0.0.1',port:51870,dataDirectory:'C:/owned-daily/data'};
 assert.equal(authorityDailyOwnerConnection({connection},native).port,51870);
 for(const changed of [{database:'jenfu_prod'},{port:53461},{host:'remote.example'},{user:'runtime'},{password:''},{connectionString:'postgresql://remote'}])assert.throws(()=>authorityDailyOwnerConnection({connection:{...connection,...changed}},native));
 for(const changed of [{sandboxId:'synthetic-copy'},{host:'localhost'},{port:5432},{dataDirectory:''}])assert.throws(()=>authorityDailyOwnerConnection({connection},{...native,...changed}));
});
