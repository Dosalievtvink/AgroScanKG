ALTER TABLE agroscan.field_reports
  ADD COLUMN kind text NOT NULL DEFAULT 'summary' CHECK (kind IN ('summary','passport')),
  DROP CONSTRAINT field_reports_organization_id_field_id_version_key,
  ADD CONSTRAINT work_field_report_kind_version_key UNIQUE (organization_id,field_id,kind,version);
