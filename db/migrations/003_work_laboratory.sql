ALTER TABLE agroscan.samples
  ADD COLUMN status text NOT NULL DEFAULT 'registered'
    CHECK (status IN ('registered','received')),
  ADD COLUMN received_at timestamptz,
  ADD COLUMN received_by text,
  ADD COLUMN collected_by text,
  ADD CONSTRAINT samples_receipt_required CHECK (
    status <> 'received' OR (received_at IS NOT NULL AND received_by IS NOT NULL)
  );

ALTER TABLE agroscan.measurements
  ADD COLUMN recorded_by text,
  ADD COLUMN notes text;

CREATE INDEX work_samples_queue ON agroscan.samples (organization_id, collected_at DESC);
