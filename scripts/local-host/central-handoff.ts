export interface CentralBinding {
  brokerOrigin: string;
  callerToken: string;
  googleManifestSha256?: string;
}
export interface CentralProof {
  contractVersion: 'jenfu.local-host-handoff.v1' | 'jenfu.local-host-handoff.v2';
  issuer: string;
  audience: 'projed';
  source: 'central-test';
  identity: {identityIssuer:string;identitySubject:string;principalId:string;employeeId:string|null};
  mappingRevision: string;
  authState: {authEpoch:number;revokedBefore:string|null};
  authenticatedAt: string;
  issuedAt: string;
  expiresAt: string;
  sourceSessionExpiresAt: string | null;
  sessionPolicy?: { policyVersion: 'jenfu.local-session-policy.v1'; persistence: 'local-unbounded' };
  authorization: null;
}
export interface LocalGoogleProof {
  contractVersion: 'jenfu.local-google-handoff.v1';
  issuer: string;
  audience: 'projed';
  source: 'google';
  googleSubject: string;
  principalKind: 'employee'|'personal';
  identity: {identityIssuer:string;identitySubject:string;principalId:string;employeeId:string|null};
  mappingRevision: string;
  authState: {authEpoch:number;revokedBefore:string|null};
  authenticatedAt: string;
  issuedAt: string;
  expiresAt: string;
  sourceSessionExpiresAt: null;
  sessionPolicy: {policyVersion:'jenfu.local-session-policy.v1';persistence:'local-unbounded'};
  googleProof: {email:string;emailVerified:true;signInProvider:'google.com';secondFactor:'totp'|null};
  authorization: unknown;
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
function instant(value: unknown): number {
  return typeof value==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)
    ?Date.parse(value):NaN;
}
export function parseCentralProof(value: unknown, binding: CentralBinding): CentralProof {
  const version=(value as Record<string,unknown>|null)?.contractVersion;
  if (!value || typeof value !== 'object' || Array.isArray(value)
    || (version !== 'jenfu.local-host-handoff.v1' && version !== 'jenfu.local-host-handoff.v2')) {
    throw Error('Invalid central test identity.');
  }
  const v2 = version === 'jenfu.local-host-handoff.v2';
  if (!exact(value,v2
    ? ['contractVersion','issuer','audience','source','identity','mappingRevision','authState','authenticatedAt','issuedAt','expiresAt','sourceSessionExpiresAt','sessionPolicy','authorization']
    : ['contractVersion','issuer','audience','source','identity','mappingRevision','authState','authenticatedAt','issuedAt','expiresAt','sourceSessionExpiresAt','authorization'])
    || value.issuer !== binding.brokerOrigin + '/api/sso'
    || value.audience !== 'projed' || value.source !== 'central-test' || value.authorization !== null
    || !exact(value.identity,['identityIssuer','identitySubject','principalId','employeeId'])
    || value.identity.identityIssuer !== 'urn:jenfu:local-principal-sandbox'
    || typeof value.identity.identitySubject !== 'string' || !/^[a-zA-Z0-9:._-]{1,255}$/.test(value.identity.identitySubject)
    || typeof value.identity.principalId !== 'string' || !/^[a-zA-Z0-9:._-]{1,255}$/.test(value.identity.principalId)
    || !(value.identity.employeeId === null || typeof value.identity.employeeId === 'string' && value.identity.employeeId.length > 0)
    || typeof value.mappingRevision !== 'string' || !/^[1-9][0-9]{0,18}$/.test(value.mappingRevision)
    || BigInt(value.mappingRevision) > 9223372036854775807n
    || !exact(value.authState,['authEpoch','revokedBefore']) || !Number.isSafeInteger(value.authState.authEpoch)
    || (v2 && (!exact(value.sessionPolicy,['policyVersion','persistence'])
      || value.sessionPolicy.policyVersion !== 'jenfu.local-session-policy.v1'
      || value.sessionPolicy.persistence !== 'local-unbounded'))
    || Number(value.authState.authEpoch) < 0) throw Error('Invalid central test identity.');
  const times = ['authenticatedAt','issuedAt','expiresAt'].map(key =>
    typeof value[key] === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value[key] as string)
      ? Date.parse(value[key] as string) : NaN);
  const [auth,issued,expires] = times as [number,number,number];
  const source = v2 ? null : (typeof value.sourceSessionExpiresAt === 'string'
    && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value.sourceSessionExpiresAt)
    ? Date.parse(value.sourceSessionExpiresAt) : NaN);
  const revoked = value.authState.revokedBefore === null ? null : instant(value.authState.revokedBefore);
  if (!times.every(Number.isSafeInteger) || auth < 0 || auth > issued || issued > Date.now() || expires <= Date.now()
    || (!v2 && (!Number.isSafeInteger(source) || source! < expires)) || (v2 && value.sourceSessionExpiresAt !== null)
    || expires <= issued || expires-issued > 60000
    || revoked !== null && (!Number.isSafeInteger(revoked) || revoked >= auth)) throw Error('Expired central test identity.');
  return value as unknown as CentralProof;
}

/** Exact parser for the separate local Google variant. It deliberately does not
 * translate identitySubject into ProJet's immutable googleSubject mapping key. */
export function parseLocalGoogleProof(value: unknown, binding: CentralBinding): LocalGoogleProof {
  if (!exact(value, ['contractVersion','issuer','audience','source','identity','mappingRevision',
    'authState','authenticatedAt','issuedAt','expiresAt','sourceSessionExpiresAt','sessionPolicy','googleProof','googleSubject','principalKind','authorization'])
    || value.contractVersion!=='jenfu.local-google-handoff.v1' || value.issuer!==binding.brokerOrigin+'/api/sso'
    || value.audience!=='projed' || value.source!=='google' || value.sourceSessionExpiresAt!==null
    || !exact(value.identity,['identityIssuer','identitySubject','principalId','employeeId'])
    || typeof value.identity.identityIssuer!=='string' || !value.identity.identityIssuer || value.identity.identityIssuer.length>2048
    || value.authorization!==null || typeof value.googleSubject!=='string' || !value.googleSubject
    // eslint-disable-next-line no-control-regex -- Intentionally reject control characters in untrusted input.
    || value.googleSubject.length>255 || value.googleSubject.trim()!==value.googleSubject || /[\u0000-\u001f\u007f]/.test(value.googleSubject)
    || (value.principalKind!=='employee'&&value.principalKind!=='personal')
    || (value.principalKind==='employee'?!(typeof value.identity.employeeId==='string'&&value.identity.employeeId.length>0):value.identity.employeeId!==null)
    || typeof value.identity.identitySubject!=='string' || !/^[A-Za-z0-9:._-]{1,255}$/.test(value.identity.identitySubject)
    || typeof value.identity.principalId!=='string' || !/^[A-Za-z0-9:._-]{1,255}$/.test(value.identity.principalId)
    || !(value.identity.employeeId===null || typeof value.identity.employeeId==='string' && value.identity.employeeId.length>0)
    || typeof value.mappingRevision!=='string' || !/^[1-9][0-9]{0,18}$/.test(value.mappingRevision)
    || BigInt(value.mappingRevision)>9223372036854775807n
    || !exact(value.authState,['authEpoch','revokedBefore'])
    || !Number.isSafeInteger(value.authState.authEpoch) || Number(value.authState.authEpoch)<0
    || !(value.authState.revokedBefore===null || typeof value.authState.revokedBefore==='string')
    || !exact(value.sessionPolicy,['policyVersion','persistence'])
    || value.sessionPolicy.policyVersion!=='jenfu.local-session-policy.v1'
    || value.sessionPolicy.persistence!=='local-unbounded'
    || !exact(value.googleProof,['email','emailVerified','signInProvider','secondFactor'])
    || typeof value.googleProof.email!=='string' || value.googleProof.email.trim()!==value.googleProof.email
    // eslint-disable-next-line no-control-regex -- Intentionally reject control characters in untrusted input.
    || !value.googleProof.email || value.googleProof.email.length>320 || /[\u0000-\u001f\u007f]/.test(value.googleProof.email)
    || value.googleProof.emailVerified!==true || value.googleProof.signInProvider!=='google.com'
    || !(value.googleProof.secondFactor===null || value.googleProof.secondFactor==='totp')) {
    throw Error('Invalid local Google identity.');
  }
  const authenticated=instant(value.authenticatedAt),issued=instant(value.issuedAt),expires=instant(value.expiresAt);
  const revoked=value.authState.revokedBefore===null?null:instant(value.authState.revokedBefore);
  if (![authenticated,issued,expires].every(Number.isSafeInteger) || authenticated>issued || issued>Date.now()
    || expires<=Date.now() || expires<=issued || expires-issued>60000
    || revoked!==null && (!Number.isSafeInteger(revoked)||revoked>=authenticated)) throw Error('Expired local Google identity.');
  return value as unknown as LocalGoogleProof;
}
