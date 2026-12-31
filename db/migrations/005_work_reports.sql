ALTER TABLE agroscan.quality_decisions ADD CONSTRAINT work_quality_sample_decision_key
  UNIQUE (organization_id,sample_id,id);

CREATE TABLE agroscan.laboratory_reports (
  organization_id uuid NOT NULL,
  id uuid NOT NULL,
  sample_id uuid NOT NULL,
  approval_id uuid NOT NULL,
  version integer NOT NULL CHECK (version > 0),
  context jsonb NOT NULL CHECK (jsonb_typeof(context) = 'object'),
  conclusion text NOT NULL CHECK (length(conclusion) <= 4000),
  limitations text NOT NULL CHECK (length(limitations) <= 2000),
  created_by text NOT NULL,
  creator_name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (organization_id,id),
  UNIQUE (organization_id,sample_id,version),
  FOREIGN KEY (organization_id,sample_id,approval_id)
    REFERENCES agroscan.quality_decisions (organization_id,sample_id,id)
);

CREATE INDEX work_reports_by_date
  ON agroscan.laboratory_reports (organization_id,created_at DESC,id DESC);
REVOKE ALL ON agroscan.laboratory_reports FROM PUBLIC;
