ALTER TABLE agroscan.fields ADD COLUMN boundary_version integer NOT NULL DEFAULT 0 CHECK (boundary_version >= 0);

CREATE TABLE agroscan.field_boundary_versions (
  organization_id uuid NOT NULL,
  field_id uuid NOT NULL,
  version integer NOT NULL CHECK (version > 0),
  boundary geometry(MultiPolygon,4326) NOT NULL CHECK (ST_IsValid(boundary) AND NOT ST_IsEmpty(boundary)),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  actor_id text NOT NULL,
  actor_name text NOT NULL,
  PRIMARY KEY (organization_id,field_id,version),
  FOREIGN KEY (organization_id,field_id) REFERENCES agroscan.fields (organization_id,id)
);
REVOKE ALL ON agroscan.field_boundary_versions FROM PUBLIC;
