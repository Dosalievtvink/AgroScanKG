ALTER TABLE agroscan.samples DROP CONSTRAINT samples_status_check;
ALTER TABLE agroscan.samples ADD CONSTRAINT samples_status_check
  CHECK (status IN ('registered','received','quality-review','approved','rejected'));
ALTER TABLE agroscan.samples ADD COLUMN submitted_by text;
ALTER TABLE agroscan.samples ADD CONSTRAINT work_review_submitter_check
  CHECK (status NOT IN ('quality-review','approved') OR submitted_by IS NOT NULL);
ALTER TABLE agroscan.samples ADD CONSTRAINT work_sample_received_check
  CHECK (status = 'registered' OR (received_at IS NOT NULL AND received_by IS NOT NULL));

ALTER TABLE agroscan.measurements ADD COLUMN withdrawn_at timestamptz,
  ADD COLUMN withdrawn_by text, ADD COLUMN withdraw_reason text;
ALTER TABLE agroscan.measurements ADD CONSTRAINT work_measurement_withdrawal_check
  CHECK (withdrawn_at IS NULL OR (withdrawn_by IS NOT NULL AND NULLIF(btrim(withdraw_reason),'') IS NOT NULL));

CREATE TABLE agroscan.quality_decisions (
  organization_id uuid NOT NULL,
  id uuid NOT NULL,
  sample_id uuid NOT NULL,
  decision text NOT NULL CHECK (decision IN ('submit','approve','return','reject','reopen')),
  actor_id text NOT NULL,
  actor_name text NOT NULL,
  reason text,
  measurement_snapshot jsonb,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (organization_id,id),
  FOREIGN KEY (organization_id,sample_id) REFERENCES agroscan.samples(organization_id,id),
  CHECK (decision NOT IN ('return','reject','reopen') OR NULLIF(btrim(reason),'') IS NOT NULL),
  CHECK (CASE WHEN decision = 'approve' THEN
    CASE WHEN jsonb_typeof(measurement_snapshot) = 'array' THEN jsonb_array_length(measurement_snapshot) > 0 ELSE false END
    ELSE measurement_snapshot IS NULL END)
);
CREATE INDEX work_quality_sample_history ON agroscan.quality_decisions (organization_id,sample_id,created_at DESC);
REVOKE ALL ON agroscan.quality_decisions FROM PUBLIC;

ALTER TABLE agroscan.work_invites ADD COLUMN role text NOT NULL DEFAULT 'organization-admin'
  CHECK (role IN ('organization-admin','laboratory-specialist','agronomist'));
