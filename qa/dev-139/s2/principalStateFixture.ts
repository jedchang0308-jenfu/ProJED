import assert from 'node:assert/strict';
import pg from 'pg';
import type { RuntimeConfig } from '../../../server/config.js';
import type { ProducerVerifiedIdentity } from '../../../server/identityConsumer.js';

const installed = new Set<string>();

/** Synthetic producer only in the nonce QA cluster; never imported by server. */
export async function publishSyntheticPrincipalState(config: RuntimeConfig, proof: ProducerVerifiedIdentity): Promise<void> {
  assert.equal(config.profile.environment,'disposable');
  assert.match(config.binding.databaseName,/^dev139_s3_[a-f0-9]{32}$/u);
  const url = new URL(process.env.PROJED_QA_MEETING_ADMIN_URL!);
  assert.equal(url.hostname,'127.0.0.1');
  assert.equal(Number(url.port),config.binding.databasePort);
  assert.equal(url.pathname,`/${config.binding.databaseName}`);
  const admin = new pg.Client({connectionString:url.toString()});
  await admin.connect();
  try {
    if (!installed.has(config.binding.databaseName)) {
      await admin.query(`CREATE SCHEMA platform_contract;
        CREATE TABLE platform_contract.synthetic_projed_states (principal_id text PRIMARY KEY, proof jsonb NOT NULL);
        CREATE FUNCTION platform_contract.read_projed_principal_state_v1(p_issuer text,p_subject text,p_principal text)
        RETURNS TABLE(contract_version text,principal_id text,principal_kind text,employee_id text,
          identity_issuer text,identity_subject text,google_subject text,mapping_revision bigint,
          auth_epoch bigint,revoked_before timestamptz,read_at timestamptz)
        LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
          SELECT 'jenfu.platform.projed-principal-state.v1'::text,s.principal_id,s.proof->>'principalKind',s.proof->>'employeeId',
            s.proof->>'identityIssuer',s.proof->>'identitySubject',s.proof->>'googleSubject',
            (s.proof->>'mappingRevision')::bigint,(s.proof->>'authEpoch')::bigint,
            CASE WHEN s.proof->>'revokedBeforeMs' IS NOT NULL THEN to_timestamp((s.proof->>'revokedBeforeMs')::double precision/1000) END,
            -- Windows PostgreSQL and Node expose different clock precision.
            -- Keep this synthetic read safely in the past; production retains
            -- its strict future-time rejection and the ten-second horizon.
            clock_timestamp()-interval '100 milliseconds'
          FROM platform_contract.synthetic_projed_states s WHERE s.principal_id=p_principal
            AND s.proof->>'identityIssuer'=p_issuer AND s.proof->>'identitySubject'=p_subject;
        $$;
        REVOKE ALL ON FUNCTION platform_contract.read_projed_principal_state_v1(text,text,text) FROM PUBLIC;
        GRANT USAGE ON SCHEMA platform_contract TO projed_runtime_disposable;
        GRANT EXECUTE ON FUNCTION platform_contract.read_projed_principal_state_v1(text,text,text) TO projed_runtime_disposable;
        CREATE SCHEMA IF NOT EXISTS orgmaster_contract;
        CREATE TABLE orgmaster_contract.synthetic_employment(principal_id text PRIMARY KEY,google_subject text NOT NULL,employee_id text);
        CREATE FUNCTION orgmaster_contract.read_projed_employee_relationship_v1(p_principal text,p_google text)
        RETURNS TABLE(contract_version text,principal_id text,google_subject text,employee_id text,status text,
          relationship_source text,revision bigint,valid_until timestamptz)
        LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
          SELECT 'orgmaster.projed-employee-relationship.v1',e.principal_id,e.google_subject,e.employee_id,
           CASE WHEN e.employee_id IS NULL THEN 'NONE' ELSE 'ACTIVE' END,
           CASE WHEN e.employee_id IS NOT NULL THEN 'CENTRAL' END,
           CASE WHEN e.employee_id IS NOT NULL THEN 1::bigint END,NULL::timestamptz
          FROM orgmaster_contract.synthetic_employment e WHERE e.principal_id=p_principal AND e.google_subject=p_google;
        $$;
        REVOKE ALL ON FUNCTION orgmaster_contract.read_projed_employee_relationship_v1(text,text) FROM PUBLIC;
        GRANT USAGE ON SCHEMA orgmaster_contract TO projed_runtime_disposable;
        GRANT EXECUTE ON FUNCTION orgmaster_contract.read_projed_employee_relationship_v1(text,text) TO projed_runtime_disposable;`);
      installed.add(config.binding.databaseName);
    }
    await admin.query(`INSERT INTO platform_contract.synthetic_projed_states VALUES($1,$2::jsonb)
      ON CONFLICT(principal_id) DO UPDATE SET proof=EXCLUDED.proof`,[proof.principalId,JSON.stringify(proof)]);
    // Explicit synthetic owner fact, not a production fallback to the kind label.
    await admin.query(`INSERT INTO orgmaster_contract.synthetic_employment VALUES($1,$2,$3)
      ON CONFLICT(principal_id) DO UPDATE SET google_subject=EXCLUDED.google_subject,employee_id=EXCLUDED.employee_id`,
      [proof.principalId,proof.googleSubject,proof.employeeId]);
  } finally { await admin.end(); }
}

export async function publishAiTestPrincipals(config: RuntimeConfig) {
  for(const who of ['a','b']){
    const now=Date.now();
    await publishSyntheticPrincipalState(config,{contractVersion:'jenfu.sso-handoff.v4',manifestSha256:'a'.repeat(64),issuer:'https://platform.example.test/api/sso',audience:'projed',
      principalId:`principal:${who}`,principalKind:'employee',employeeId:`employee-${who}`,googleSubject:`synthetic-google-${who}`,
      identityIssuer:'https://securetoken.google.com/local-test',identitySubject:`firebase-${who}`,mappingRevision:'12',authEpoch:1,
      authenticatedAtMs:now-60000,revokedBeforeMs:null,sourceSessionExpiresAtMs:now+3600000,issuedAtMs:now,expiresAtMs:now+60000,currentStateExpiresAtMs:now+10000});
  }
}
