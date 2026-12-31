import "server-only";

// The sample row is aliased as `s` at each call site. The latest decision,
// including a return or re-opening, determines whether a snapshot is current.
export const currentWorkApproval = `JOIN LATERAL (
  SELECT id,decision,created_at,measurement_snapshot FROM agroscan.quality_decisions
  WHERE organization_id=s.organization_id AND sample_id=s.id ORDER BY created_at DESC,id DESC LIMIT 1
) q ON s.status='approved' AND q.decision='approve'`;
