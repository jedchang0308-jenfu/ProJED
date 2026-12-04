-- Forward-only local-host extension; never part of the managed release profile.
ALTER TABLE projed_local.people ADD COLUMN employee_id text;
ALTER TABLE projed_local.people ADD COLUMN authority_bound boolean NOT NULL DEFAULT false;
REVOKE ALL ON projed_local.people FROM PUBLIC;
-- Runtime retains SELECT only. Binding is an owner preparation operation.
