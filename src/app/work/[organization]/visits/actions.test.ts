import { expect, it, vi } from "vitest";
import { updateVisit } from "./actions";
const query = vi.hoisted(() => vi.fn());
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/server/work-access", () => ({
  requireWorkSession: async () => ({ user: { id: "worker-a" } }),
}));
vi.mock("@/server/database", () => ({
  withTransaction: (run: (db: { query: typeof query }) => unknown) =>
    run({ query }),
}));
const org = "d3742d50-61ee-4146-bbeb-c504964667fe";
const field = "8dce3ccc-cd93-4e10-83d6-4de24801da4c";
it.each([
  "farmer",
  "laboratory-specialist",
  "agronomist",
  "viewer",
  "field-specialist",
  null,
])("blocks assignment by %s before accessing the request", async (role) => {
  query.mockReset().mockResolvedValueOnce({ rows: role ? [{ role }] : [] });
  await expect(
    updateVisit(org, field, "assign", new FormData()),
  ).rejects.toThrow("Нет доступа");
  expect(query).toHaveBeenCalledTimes(1);
});
it("denies collection after reassignment", async () => {
  query
    .mockReset()
    .mockResolvedValueOnce({ rows: [{ role: "field-specialist" }] })
    .mockResolvedValueOnce({ rowCount: 0 });
  await expect(
    updateVisit(org, field, "collect", new FormData()),
  ).rejects.toThrow("Нет доступа");
  expect(query).toHaveBeenLastCalledWith(
    expect.stringContaining("specialist=$4"),
    [org, field, false, "worker-a"],
  );
  expect(query).toHaveBeenCalledTimes(2);
});
it("allows an assigned specialist to record collection", async () => {
  query
    .mockReset()
    .mockResolvedValueOnce({ rows: [{ role: "field-specialist" }] })
    .mockResolvedValueOnce({ rowCount: 1 });
  await updateVisit(org, field, "collect", new FormData());
  expect(query.mock.calls[2][0]).toContain("INSERT INTO agroscan.samples");
});
it("allows the administrator to assign only an open visit", async () => {
  const form = new FormData();
  form.set("day", "2026-12-23");
  form.set("specialist", "worker-a");
  query
    .mockReset()
    .mockResolvedValueOnce({ rows: [{ role: "organization-admin" }] })
    .mockResolvedValue({ rowCount: 1 });
  await updateVisit(org, field, "assign", form);
  expect(query.mock.calls[2][0]).toContain("AND NOT EXISTS");
  expect(query.mock.calls[2][1]).toEqual([
    org,
    field,
    "2026-12-23",
    "worker-a",
  ]);
});
