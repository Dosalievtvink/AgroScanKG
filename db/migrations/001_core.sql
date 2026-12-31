CREATE EXTENSION IF NOT EXISTS postgis;

CREATE TABLE agroscan.organizations (
  id uuid PRIMARY KEY,
  name text NOT NULL CHECK (length(btrim(name)) > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE agroscan.memberships (
  organization_id uuid NOT NULL REFERENCES agroscan.organizations(id),
  identity_subject text NOT NULL,
  role text NOT NULL CHECK (role IN ('super-admin', 'organization-admin', 'agronomist',
    'laboratory-specialist', 'field-specialist', 'farmer', 'accountant', 'viewer')),
  PRIMARY KEY (organization_id, identity_subject)
);

CREATE TABLE agroscan.customers (
  organization_id uuid NOT NULL REFERENCES agroscan.organizations(id),
  id uuid NOT NULL,
  name text NOT NULL CHECK (length(btrim(name)) > 0),
  PRIMARY KEY (organization_id, id)
);

CREATE TABLE agroscan.farms (
  organization_id uuid NOT NULL REFERENCES agroscan.organizations(id),
  id uuid NOT NULL,
  customer_id uuid NOT NULL,
  name text NOT NULL CHECK (length(btrim(name)) > 0),
  PRIMARY KEY (organization_id, id),
  FOREIGN KEY (organization_id, customer_id) REFERENCES agroscan.customers(organization_id, id)
);

CREATE TABLE agroscan.fields (
  organization_id uuid NOT NULL REFERENCES agroscan.organizations(id),
  id uuid NOT NULL,
  farm_id uuid NOT NULL,
  code text NOT NULL CHECK (length(btrim(code)) > 0),
  name text NOT NULL CHECK (length(btrim(name)) > 0),
  area_ha numeric CHECK (area_ha > 0),
  boundary geometry(MultiPolygon, 4326),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, id),
  UNIQUE (organization_id, code),
  FOREIGN KEY (organization_id, farm_id) REFERENCES agroscan.farms(organization_id, id),
  CHECK (boundary IS NULL OR (ST_IsValid(boundary) AND NOT ST_IsEmpty(boundary)))
);

CREATE INDEX fields_boundary_spatial_idx ON agroscan.fields USING GIST (boundary);
CREATE INDEX fields_by_farm_idx ON agroscan.fields (organization_id, farm_id);

CREATE TABLE agroscan.samples (
  organization_id uuid NOT NULL REFERENCES agroscan.organizations(id),
  id uuid NOT NULL,
  field_id uuid NOT NULL,
  code text NOT NULL CHECK (length(btrim(code)) > 0),
  material text NOT NULL CHECK (material IN ('soil', 'water', 'plant-tissue')),
  collected_at timestamptz NOT NULL,
  location geometry(Point, 4326),
  PRIMARY KEY (organization_id, id),
  UNIQUE (organization_id, code),
  FOREIGN KEY (organization_id, field_id) REFERENCES agroscan.fields(organization_id, id),
  CHECK (location IS NULL OR (NOT ST_IsEmpty(location) AND
    ST_X(location) BETWEEN -180 AND 180 AND ST_Y(location) BETWEEN -90 AND 90))
);

CREATE INDEX samples_by_field_idx ON agroscan.samples (organization_id, field_id);
CREATE INDEX samples_location_spatial_idx ON agroscan.samples USING GIST (location);

CREATE TABLE agroscan.measurements (
  organization_id uuid NOT NULL REFERENCES agroscan.organizations(id),
  id uuid NOT NULL,
  sample_id uuid NOT NULL,
  analyte text NOT NULL CHECK (length(btrim(analyte)) > 0),
  value numeric NOT NULL,
  unit text NOT NULL CHECK (length(btrim(unit)) > 0),
  method text NOT NULL CHECK (length(btrim(method)) > 0),
  qualifier text NOT NULL DEFAULT 'equals' CHECK (qualifier IN ('equals', 'less-than', 'greater-than')),
  measured_at timestamptz NOT NULL,
  PRIMARY KEY (organization_id, id),
  FOREIGN KEY (organization_id, sample_id) REFERENCES agroscan.samples(organization_id, id)
);

CREATE INDEX measurements_by_sample_idx ON agroscan.measurements (organization_id, sample_id);

REVOKE ALL ON SCHEMA agroscan FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA agroscan FROM PUBLIC;
