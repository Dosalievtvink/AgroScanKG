import { Showcase } from "@/components/showcase";
import type { ReactNode } from "react";
import { WorkspaceShell } from "@/components/layout/workspace-shell";

export default function WorkspaceLayout({ children }: { children: ReactNode }) {
  return (
    <WorkspaceShell>
      {children}
      <Showcase />
    </WorkspaceShell>
  );
}
