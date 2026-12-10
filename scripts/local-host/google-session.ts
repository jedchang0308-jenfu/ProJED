import { createAppSessionService } from '../../server/appSessionService.js';
import { IdentityConsumer } from '../../server/identityConsumer.js';
import { createPlatformIdentityVerifier } from '../../server/platformIdentityVerifier.js';
import { createPlatformPrincipalStateReader, PLATFORM_PROJED_PRINCIPAL_STATE_CONTRACT } from '../../server/platformPrincipalState.js';
import { GooglePrincipalMappingResolver } from '../../server/principalMappings.js';
import type { RuntimeDatabase } from '../../server/db.js';
import { PostgresAppSessionStore } from '../../server/postgresAppSessionStore.js';
import type { PlatformHandoffBinding, PlatformHandoffExchangeInput } from '../../server/platformHandoff.js';
import type { CentralBinding } from './central-handoff.js';
import { readApplicationAdministrator } from '../../server/applicationAdministration.js';

/** Preserve the native Google proof, registration, mapping and permission capture. */
export function googleCallback(database: RuntimeDatabase, origin: string, central: CentralBinding,
  wire: unknown, expected: PlatformHandoffExchangeInput, localCookieMode?: 'joint') {
  if (!central.googleManifestSha256 || !/^[a-f0-9]{64}$/.test(central.googleManifestSha256)) {
    throw Error('The local Google publication binding is missing.');
  }
  const binding: PlatformHandoffBinding = {contractVersion:'jenfu.sso-handoff.v4',
    issuer:central.brokerOrigin+'/api/sso',audience:'projed',manifestSha256:central.googleManifestSha256};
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
      return wire;
    }}});
  const mappings = new GooglePrincipalMappingResolver(database);
  return createAppSessionService({store:new PostgresAppSessionStore(database,{readApplicationAdministrator}),mappings,binding,pins:[binding],
    consumer:new IdentityConsumer({pins:[binding],mappings,verifier}),origins:{main:origin,quick:origin},
    environment:'development',rememberedDeviceEnabled:false,...(localCookieMode?{localCookieMode}:{})});
}
