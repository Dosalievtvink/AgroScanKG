"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { EntityInput, EntityKind, Scope, WorkspaceData } from "@/domain";
import { repository } from "@/repositories";
import { useSettings } from "./settings";

const empty: WorkspaceData = {
  farms: [],
  fields: [],
  samples: [],
  customers: [],
  orders: [],
};

export function useWorkspace() {
  const { organizationId, role, signedIn, hydrated, language } = useSettings();
  const scope: Scope = {
    organizationId,
    role,
    ...(role === "farmer" ? { customerId: "customer-1" } : {}),
  };
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ["workspace", organizationId, role, scope.customerId],
    queryFn: async () => {
      await repository.open();
      return repository.list(scope);
    },
    enabled: hydrated && signedIn,
  });

  const refresh = async () => {
    await client.invalidateQueries({ queryKey: ["workspace", organizationId] });
  };

  return {
    data: query.data ?? empty,
    scope,
    language,
    loading: !hydrated || (signedIn && query.isPending),
    error: query.error?.message ?? null,
    refresh,
    async create<K extends EntityKind>(kind: K, input: EntityInput<K>) {
      const record = await repository.create(scope, kind, input);
      await refresh();
      return record;
    },
    async update<K extends EntityKind>(
      kind: K,
      id: string,
      input: EntityInput<K>,
    ) {
      const record = await repository.update(scope, kind, id, input);
      await refresh();
      return record;
    },
    async remove<K extends EntityKind>(kind: K, id: string) {
      await repository.remove(scope, kind, id);
      await refresh();
    },
  };
}
