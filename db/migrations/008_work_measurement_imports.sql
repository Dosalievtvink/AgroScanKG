CREATE TABLE agroscan.lab_measurement_imports (
  organization_id uuid NOT NULL REFERENCES agroscan.organizations(id),
  id uuid NOT NULL,
  request_hash text NOT NULL CHECK (request_hash ~ '^[a-f0-9]{64}$'),
  file_name text NOT NULL CHECK (length(btrim(file_name)) BETWEEN 1 AND 255),
  inserted integer NOT NULL CHECK (inserted BETWEEN 1 AND 2000),
  operator_id text NOT NULL,
  operator_role text NOT NULL CHECK (operator_role IN ('super-admin','organization-admin','laboratory-specialist')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (organization_id,id)
);
CREATE INDEX lab_imports_by_date ON agroscan.lab_measurement_imports (organization_id,created_at DESC,id);

ALTER TABLE agroscan.measurements ADD COLUMN import_job_id uuid,
  ADD COLUMN import_row integer,
  ADD CONSTRAINT lab_measurement_import FOREIGN KEY (organization_id,import_job_id)
    REFERENCES agroscan.lab_measurement_imports (organization_id,id),
  ADD CONSTRAINT lab_measurement_import_row CHECK (CASE WHEN import_job_id IS NULL THEN import_row IS NULL
    ELSE import_row IS NOT NULL AND import_row >= 2 END);
CREATE UNIQUE INDEX lab_measurement_import_row_unique ON agroscan.measurements (organization_id,import_job_id,import_row)
  WHERE import_job_id IS NOT NULL;
REVOKE ALL ON agroscan.lab_measurement_imports FROM PUBLIC;
