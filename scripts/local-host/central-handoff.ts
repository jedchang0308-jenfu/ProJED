export interface CentralBinding {
  brokerOrigin: string;
  callerToken: string;
  googleManifestSha256?: string;
}
export interface CentralProof {
  contractVersion: 'jenfu.local-host-handoff.v1';
  issuer: string;
  audience: 'projed';
  source: 'central-test';
  identity: {identityIssuer:string;identitySubject:string;principalId:string;employeeId:string|null};
  mappingRevision: string;
  authState: {authEpoch:number;revokedBefore:string|null};
  authenticatedAt: string;
  issuedAt: string;
  expiresAt: string;
  sourceSessionExpiresAt: string;
  authorization: null;
}
export function validateCentralBinding(binding: CentralBinding) {
  const origin = new URL(binding.brokerOrigin);
  if (origin.origin !== binding.brokerOrigin || origin.protocol !== 'http:'
    || !['localhost','127.0.0.1'].includes(origin.hostname) || !/^[A-Za-z0-9_-]{43}$/.test(binding.callerToken)) {
    throw Error('Invalid local Portal binding.');
  }
}
function exact(value: unknown, keys: string[]): value is Record<string,unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).sort().join() === keys.sort().join();
}
export function parseCentralProof(value: unknown, binding: CentralBinding): CentralProof {
  if (!exact(value,['contractVersion','issuer','audience','source','identity','mappingRevision','authState',
    'authenticatedAt','issuedAt','expiresAt','sourceSessionExpiresAt','authorization'])
    || value.contractVersion !== 'jenfu.local-host-handoff.v1' || value.issuer !== binding.brokerOrigin + '/api/sso'
    || value.audience !== 'projed' || value.source !== 'central-test' || value.authorization !== null
    || !exact(value.identity,['identityIssuer','identitySubject','principalId','employeeId'])
    || value.identity.identityIssuer !== 'urn:jenfu:local-principal-sandbox'
    || typeof value.identity.identitySubject !== 'string' || !/^[a-zA-Z0-9:._-]{1,255}$/.test(value.identity.identitySubject)
    || typeof value.identity.principalId !== 'string' || !/^[a-zA-Z0-9:._-]{1,255}$/.test(value.identity.principalId)
    || !(value.identity.employeeId === null || typeof value.identity.employeeId === 'string' && value.identity.employeeId.length > 0)
    || typeof value.mappingRevision !== 'string' || !/^[1-9][0-9]{0,18}$/.test(value.mappingRevision)
    || BigInt(value.mappingRevision) > 9223372036854775807n
    || !exact(value.authState,['authEpoch','revokedBefore']) || !Number.isSafeInteger(value.authState.authEpoch)
    || Number(value.authState.authEpoch) < 0) throw Error('Invalid central test identity.');
  const times = ['authenticatedAt','issuedAt','expiresAt','sourceSessionExpiresAt'].map(key =>
    typeof value[key] === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value[key] as string)
      ? Date.parse(value[key] as string) : NaN);
  const [auth,issued,expires,source] = times as [number,number,number,number];
  const revoked = value.authState.revokedBefore === null ? null : Date.parse(String(value.authState.revokedBefore));
  if (!times.every(Number.isSafeInteger) || auth < 0 || auth > issued || issued > Date.now() || expires <= Date.now()
    || source < expires || expires <= issued || expires-issued > 60000
    || revoked !== null && (!Number.isSafeInteger(revoked) || revoked >= auth)) throw Error('Expired central test identity.');
  return value as unknown as CentralProof;
}
