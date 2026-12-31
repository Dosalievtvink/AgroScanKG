ALTER TABLE agroscan.work_invites DROP CONSTRAINT work_invites_role_check;
ALTER TABLE agroscan.work_invites ADD CHECK (role IN ('organization-admin','laboratory-specialist','agronomist','field-specialist'));
ALTER TABLE agroscan.analysis_requests ADD COLUMN specialist text, ADD COLUMN visit_date date,
 ADD FOREIGN KEY (organization_id,specialist) REFERENCES agroscan.memberships(organization_id,identity_subject);
