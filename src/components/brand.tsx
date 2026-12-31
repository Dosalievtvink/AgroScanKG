import { Sprout } from "lucide-react";

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <div className="brand" aria-label="AgroScanKG">
      <span className="brand-mark">
        <Sprout size={22} strokeWidth={2.05} aria-hidden />
      </span>
      {!compact && (
        <span>
          AgroScan<span className="brand-country">KG</span>
        </span>
      )}
    </div>
  );
}
