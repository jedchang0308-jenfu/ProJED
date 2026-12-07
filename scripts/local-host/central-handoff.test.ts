import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCentralProof, validateCentralBinding } from './central-handoff.js';
import {assertCentralAuthority,authorityOwnerConnection,authorityDailyOwnerConnection} from './central-authority.js';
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
test('exact local central proof and loopback caller binding',() => {
  validateCentralBinding(binding);
  assert.equal(parseCentralProof(proof(),binding).source,'central-test');
  assert.throws(() => validateCentralBinding({...binding,brokerOrigin:'https://example.com'}));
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


test('daily owner target must match native managed marker, loopback and exact nonproduction database',()=>{
 const connection={host:'127.0.0.1',port:51870,database:'jenfu_local_shared_daily',user:'postgres',password:'synthetic'};
 const native={sandboxId:'shared-daily',host:'127.0.0.1',port:51870,dataDirectory:'C:/owned-daily/data'};
 assert.equal(authorityDailyOwnerConnection({connection},native).port,51870);
 for(const changed of [{database:'jenfu_prod'},{port:53461},{host:'remote.example'},{user:'runtime'},{password:''},{connectionString:'postgresql://remote'}])assert.throws(()=>authorityDailyOwnerConnection({connection:{...connection,...changed}},native));
 for(const changed of [{sandboxId:'synthetic-copy'},{host:'localhost'},{port:5432},{dataDirectory:''}])assert.throws(()=>authorityDailyOwnerConnection({connection},{...native,...changed}));
});
