import { createAppSessionService } from '../../server/appSessionService.js';
import { IdentityConsumer } from '../../server/identityConsumer.js';
import { createPlatformIdentityVerifier } from '../../server/platformIdentityVerifier.js';
import { createPlatformPrincipalStateReader, PLATFORM_PROJED_PRINCIPAL_STATE_CONTRACT } from '../../server/platformPrincipalState.js';
import { GooglePrincipalMappingResolver } from '../../server/principalMappings.js';
import type { RuntimeDatabase } from '../../server/db.js';
import { PostgresAppSessionStore } from '../../server/postgresAppSessionStore.js';
import type { PlatformHandoffBinding, PlatformHandoffExchangeInput, PlatformHandoffV4 } from '../../server/platformHandoff.js';
import {parseLocalGoogleProof,type CentralBinding} from './central-handoff.js';
import { readApplicationAdministrator } from '../../server/applicationAdministration.js';

/** A 60-second qualification proof for the existing native verification pipeline.
 * The separate stored Session policy carries the unbounded source semantics. */
export function localGoogleVerificationProof(wire:unknown,central:CentralBinding):PlatformHandoffV4 {
  const proof=parseLocalGoogleProof(wire,central);
  return {contractVersion:'jenfu.sso-handoff.v4',issuer:proof.issuer,audience:'projed',
    identity:{...proof.identity,googleSubject:proof.googleSubject,principalKind:proof.principalKind},
    authentication:{...proof.googleProof,authenticatedAt:proof.authenticatedAt,
      assuranceLevel:proof.googleProof.secondFactor==='totp'?'aal2':'aal1'},
    authState:proof.authState,mappingRevision:proof.mappingRevision,
    sourceSessionExpiresAt:proof.expiresAt,issuedAt:proof.issuedAt,expiresAt:proof.expiresAt};
}

/** Preserve the native Google proof, registration, mapping and permission capture. */
export function googleCallback(database: RuntimeDatabase, origin: string, central: CentralBinding,
  wire: unknown, expected: PlatformHandoffExchangeInput, localCookieMode?: 'joint', localPersistent?: true) {
  if (!central.googleManifestSha256 || !/^[a-f0-9]{64}$/.test(central.googleManifestSha256)) {
    throw Error('The local Google publication binding is missing.');
  }
  const binding: PlatformHandoffBinding = {contractVersion:'jenfu.sso-handoff.v4',
    issuer:central.brokerOrigin+'/api/sso',audience:'projed',manifestSha256:central.googleManifestSha256};
  if(localPersistent&&!localCookieMode)throw Error('Local Google policy requires a qualified joint runtime.');
  // Reuse the native v4 verifier's canonical *internal proof format*. This
  // short qualification horizon is the exchange proof, not the source Session
  // lifetime. Only the separate owner policy below owns Session continuity.
  const verifierWire=localPersistent?localGoogleVerificationProof(wire,central):wire;
  const stateReader = createPlatformPrincipalStateReader({contractBinding:PLATFORM_PROJED_PRINCIPAL_STATE_CONTRACT,
    handoffBinding:binding,environment:'development',query:{async query(text,values) {
      const lease = await database.checkout();
      try { return await lease.client.query(text,[...values]); } finally { lease.release(); }
    }}});
  let consumed = false;
  const verifier = createPlatformIdentityVerifier({binding,stateReader,environment:'development',
    handoffs:{async exchange(input) {
      if (consumed || input.code !== expected.code || input.codeVerifier !== expected.codeVerifier
        || input.entry !== expected.entry || input.callbackOrigin !== expected.callbackOrigin) throw Error('Handoff binding changed.');
      consumed = true;
      return verifierWire;
    }}});
  const mappings = new GooglePrincipalMappingResolver(database);
  return createAppSessionService({store:new PostgresAppSessionStore(database,{readApplicationAdministrator}),mappings,binding,pins:[binding],
    consumer:new IdentityConsumer({pins:[binding],mappings,verifier}),origins:{main:origin,quick:origin},
    environment:'development',rememberedDeviceEnabled:false,...(localCookieMode?{localCookieMode}:{}),
    ...(localPersistent?{localSessionMode:'joint' as const}:{})});
}
