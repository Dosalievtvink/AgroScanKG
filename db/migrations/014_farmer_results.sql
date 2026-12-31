ALTER TABLE agroscan.analysis_requests
 ALTER COLUMN location DROP NOT NULL,
 ADD COLUMN details jsonb NOT NULL DEFAULT '{}',
 ADD COLUMN cancellation text CHECK(length(trim(cancellation)) BETWEEN 1 AND 500);
CREATE TABLE agroscan.farmer_advice (
 organization_id uuid NOT NULL, report_id uuid NOT NULL,
 revision bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 author text NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 approved boolean NOT NULL, plan jsonb NOT NULL,
 FOREIGN KEY (organization_id,report_id) REFERENCES agroscan.laboratory_reports(organization_id,id)
);
CREATE INDEX advice_history ON agroscan.farmer_advice(organization_id,report_id,revision DESC);
