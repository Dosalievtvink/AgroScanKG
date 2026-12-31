-- Public submissions go only to the explicitly designated receiving laboratory.
ALTER TABLE agroscan.organizations ADD COLUMN public_intake boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX single_public_intake ON agroscan.organizations (public_intake) WHERE public_intake;

CREATE TABLE agroscan.intake_clients (
  organization_id uuid NOT NULL,
  subject text NOT NULL REFERENCES agroscan_auth."user"(id),
  farm_id uuid NOT NULL,
  PRIMARY KEY (organization_id,subject),
  FOREIGN KEY (organization_id,farm_id) REFERENCES agroscan.farms(organization_id,id)
);
CREATE TABLE agroscan.analysis_requests (
  organization_id uuid NOT NULL,
  field_id uuid NOT NULL,
  subject text NOT NULL,
  region text NOT NULL,
  district text NOT NULL,
  village_id text NOT NULL,
  village_name text NOT NULL,
  phone text NOT NULL,
  location geometry(Point,4326) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id,field_id),
  FOREIGN KEY (organization_id,subject) REFERENCES agroscan.intake_clients(organization_id,subject),
  FOREIGN KEY (organization_id,field_id) REFERENCES agroscan.fields(organization_id,id)
);
CREATE INDEX analysis_dispatch_region ON agroscan.analysis_requests (organization_id,region,created_at);
