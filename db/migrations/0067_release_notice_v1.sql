CREATE TABLE projed_core.release_notice_v1 (
  singleton boolean PRIMARY KEY CHECK (singleton),
  generation bigint NOT NULL CHECK (generation >= 0),
  owner_ref text CHECK (owner_ref ~ '^[a-f0-9]{64}$'),
  event_id uuid,
  scope text CHECK (scope IN ('all','writes')),
  starts_at timestamptz,
  updated_at timestamptz NOT NULL,
  expires_at timestamptz,
  CHECK ((owner_ref IS NULL AND event_id IS NULL AND expires_at IS NULL AND scope IS NULL AND starts_at IS NULL)
      OR (owner_ref IS NOT NULL AND event_id IS NOT NULL AND scope IS NOT NULL AND starts_at IS NOT NULL
          AND expires_at IS NOT NULL AND starts_at < expires_at AND expires_at > updated_at
          AND expires_at <= updated_at + interval '24 hours'))
);
INSERT INTO projed_core.release_notice_v1(singleton,generation,updated_at) VALUES (true,0,clock_timestamp());
REVOKE ALL ON projed_core.release_notice_v1 FROM PUBLIC, projed_runtime_disposable;
GRANT SELECT (event_id,scope,starts_at,updated_at,expires_at) ON projed_core.release_notice_v1 TO projed_runtime_disposable;
