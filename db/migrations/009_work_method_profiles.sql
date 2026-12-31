CREATE TABLE agroscan.lab_method_profiles (
  organization_id uuid NOT NULL REFERENCES agroscan.organizations(id),
  id uuid NOT NULL,
  material text NOT NULL CHECK (material IN ('soil','water','plant-tissue')),
  analyte text NOT NULL CHECK (length(btrim(analyte)) BETWEEN 1 AND 120),
  unit text NOT NULL CHECK (length(btrim(unit)) BETWEEN 1 AND 40),
  method text NOT NULL CHECK (length(btrim(method)) BETWEEN 1 AND 200),
  reference text CHECK (length(btrim(reference)) BETWEEN 1 AND 250),
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  archived_by text,
  archived_at timestamptz,
  PRIMARY KEY (organization_id,id),
  CHECK ((archived_by IS NULL) = (archived_at IS NULL))
);
CREATE UNIQUE INDEX lab_method_active_definition ON agroscan.lab_method_profiles
  (organization_id,material,analyte,unit,method) WHERE archived_at IS NULL;

ALTER TABLE agroscan.measurements ADD COLUMN method_profile_id uuid,
  ADD CONSTRAINT lab_measurement_profile FOREIGN KEY (organization_id,method_profile_id)
    REFERENCES agroscan.lab_method_profiles (organization_id,id);
REVOKE ALL ON agroscan.lab_method_profiles FROM PUBLIC;
