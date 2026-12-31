CREATE TABLE agroscan.lab_instruments (
  organization_id uuid NOT NULL REFERENCES agroscan.organizations(id),
  id uuid NOT NULL,
  code text NOT NULL CHECK (length(btrim(code)) BETWEEN 1 AND 48),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
  serial_number text,
  PRIMARY KEY (organization_id,id),
  UNIQUE (organization_id,code)
);

CREATE TABLE agroscan.lab_instrument_events (
  organization_id uuid NOT NULL,
  id uuid NOT NULL,
  instrument_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('calibration','maintenance')),
  outcome text,
  details text NOT NULL CHECK (length(btrim(details)) BETWEEN 3 AND 1500),
  performed_at timestamptz NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  actor_id text NOT NULL,
  actor_name text NOT NULL,
  PRIMARY KEY (organization_id,id),
  FOREIGN KEY (organization_id,instrument_id) REFERENCES agroscan.lab_instruments (organization_id,id),
  CHECK (CASE WHEN kind='calibration' THEN COALESCE(outcome IN ('pass','fail'),false) ELSE outcome IS NULL END)
);
CREATE INDEX lab_events_by_date ON agroscan.lab_instrument_events (organization_id,performed_at DESC,id);

ALTER TABLE agroscan.samples ADD COLUMN control_kind text,
  ADD COLUMN control_reference text,
  ADD CONSTRAINT lab_control_definition CHECK (
    CASE WHEN control_kind IS NULL THEN control_reference IS NULL
      ELSE control_kind IN ('blank','reference','duplicate')
        AND COALESCE(length(btrim(control_reference)) BETWEEN 3 AND 500,false) END
  );

ALTER TABLE agroscan.measurements ADD COLUMN instrument_id uuid,
  ADD COLUMN replicate_number integer CHECK (replicate_number > 0),
  ADD CONSTRAINT lab_measurement_instrument FOREIGN KEY (organization_id,instrument_id)
    REFERENCES agroscan.lab_instruments (organization_id,id);
CREATE UNIQUE INDEX lab_measurement_replicate ON agroscan.measurements
  (organization_id,sample_id,analyte,unit,method,replicate_number) WHERE replicate_number IS NOT NULL;

CREATE TABLE agroscan.lab_method_deviations (
  organization_id uuid NOT NULL,
  id uuid NOT NULL,
  sample_id uuid NOT NULL,
  details text NOT NULL CHECK (length(btrim(details)) BETWEEN 3 AND 1500),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by text NOT NULL,
  creator_name text NOT NULL,
  resolved_at timestamptz,
  resolved_by text,
  resolver_name text,
  resolution text,
  PRIMARY KEY (organization_id,id),
  FOREIGN KEY (organization_id,sample_id) REFERENCES agroscan.samples (organization_id,id),
  CHECK (CASE WHEN resolved_at IS NULL THEN resolved_by IS NULL AND resolver_name IS NULL AND resolution IS NULL
    ELSE resolved_by IS NOT NULL AND resolver_name IS NOT NULL
      AND COALESCE(length(btrim(resolution)) BETWEEN 3 AND 1500,false) END)
);
CREATE INDEX lab_deviation_sample ON agroscan.lab_method_deviations (organization_id,sample_id,created_at DESC);

ALTER TABLE agroscan.quality_decisions DROP CONSTRAINT quality_decisions_decision_check;
ALTER TABLE agroscan.quality_decisions ADD CONSTRAINT quality_decisions_decision_check
  CHECK (decision IN ('submit','check','approve','return','reject','reopen'));

REVOKE ALL ON agroscan.lab_instruments, agroscan.lab_instrument_events, agroscan.lab_method_deviations FROM PUBLIC;
