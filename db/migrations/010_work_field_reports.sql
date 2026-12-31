CREATE TABLE agroscan.field_reports (
  organization_id uuid NOT NULL,
  id uuid NOT NULL,
  field_id uuid NOT NULL,
  version integer NOT NULL CHECK (version > 0),
  context jsonb NOT NULL CHECK (jsonb_typeof(context) = 'object'),
  conclusion text NOT NULL CHECK (length(conclusion) <= 4000),
  limitations text NOT NULL CHECK (length(limitations) <= 2000),
  created_by text NOT NULL,
  creator_name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (organization_id,id),
  UNIQUE (organization_id,field_id,version),
  FOREIGN KEY (organization_id,field_id) REFERENCES agroscan.fields (organization_id,id)
);

CREATE TABLE agroscan.field_report_samples (
  organization_id uuid NOT NULL,
  report_id uuid NOT NULL,
  sample_id uuid NOT NULL,
  approval_id uuid NOT NULL,
  context jsonb NOT NULL CHECK (jsonb_typeof(context) = 'object'),
  PRIMARY KEY (organization_id,report_id,sample_id),
  FOREIGN KEY (organization_id,report_id) REFERENCES agroscan.field_reports (organization_id,id),
  FOREIGN KEY (organization_id,sample_id,approval_id)
    REFERENCES agroscan.quality_decisions (organization_id,sample_id,id)
);

CREATE INDEX work_field_reports_by_date ON agroscan.field_reports (organization_id,created_at DESC,id DESC);
CREATE INDEX work_field_report_samples_by_approval ON agroscan.field_report_samples (organization_id,sample_id,approval_id);
REVOKE ALL ON agroscan.field_reports,agroscan.field_report_samples FROM PUBLIC;
