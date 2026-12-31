"use client";
import { useSettings } from "@/providers/settings";
import { regionById } from "./catalog";
export function RegionBackdrop() {
  const id = useSettings((s) => s.territory.region);
  const region = regionById(id);
  return region ? (
    <div
      aria-hidden="true"
      className="region-backdrop"
      style={{
        backgroundImage: `linear-gradient(var(--region-veil),var(--region-veil)), url("/regions/${region[0]}.jpg")`,
      }}
    />
  ) : null;
}
