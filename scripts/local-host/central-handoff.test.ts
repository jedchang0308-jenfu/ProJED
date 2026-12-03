import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCentralProof, validateCentralBinding } from './central-handoff.js';
const binding = {brokerOrigin:'http://localhost:22400',callerToken:'a'.repeat(43)};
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
