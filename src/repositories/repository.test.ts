import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import type { FieldBoundary, Scope } from "../domain";
import { IndexedDbRepository } from "./repository";
import { seedWorkspace } from "./seed";

const chuy: Scope = { organizationId: "org-chuy", role: "organization-admin" };
const osh: Scope = { organizationId: "org-osh", role: "organization-admin" };
let databaseName: string;
let repository: IndexedDbRepository;

beforeEach(() => {
  databaseName = `agroscankg-test-${crypto.randomUUID()}`;
  repository = new IndexedDbRepository(databaseName);
});

describe("IndexedDB workspace", () => {
  it("updates only the field boundary and rejects concurrent or cross-organization changes", async () => {
    const [field] = (await repository.list(chuy)).fields;
    const boundary: FieldBoundary = {
      type: "Polygon",
      coordinates: [[[74.5, 42.8], [74.51, 42.8], [74.5, 42.81], [74.5, 42.8]]],
    };
    const saved = await repository.updateFieldBoundary(chuy, field.id, boundary, field.boundary);
    expect(saved).toMatchObject({ boundary, areaHa: field.areaHa, farmId: field.farmId });
    await expect(repository.updateFieldBoundary(chuy, field.id, boundary, field.boundary))
      .rejects.toMatchObject({ code: "conflict" });
    await expect(repository.updateFieldBoundary(osh, field.id, boundary, field.boundary))
      .rejects.toMatchObject({ code: "not-found" });
  });

  it("seeds deterministic field, order and sample links in every organization", () => {
    const fixture = seedWorkspace();
    expect(fixture).toEqual(seedWorkspace());
    expect(fixture.samples).toHaveLength(150);
    for (const sample of fixture.samples) {
      const field = fixture.fields.find(({ id }) => id === sample.fieldId);
      const order = fixture.orders.find(({ id }) => id === sample.orderId);
      expect(field).toMatchObject({
        organizationId: sample.organizationId,
        farmId: sample.farmId,
      });
      expect(order).toMatchObject({
        organizationId: sample.organizationId,
        customerId: sample.customerId,
      });
      expect(order?.fieldIds).toContain(sample.fieldId);
      expect(sample.sampledAt >= (order?.createdAt ?? "")).toBe(true);
    }
  });

  it("creates a linked customer → farm → field → order → sample and reloads it", async () => {
    const customer = await repository.create(chuy, "customers", {
      name: "Demo customer",
      region: "Chuy",
      status: "active",
    });
    const farm = await repository.create(chuy, "farms", {
      name: "Demo farm",
      customerId: customer.id,
      region: "Chuy",
      type: "family",
      status: "active",
    });
    const field = await repository.create(chuy, "fields", {
      name: "Demo field",
      code: "TEST-FLD",
      crop: "Wheat",
      farmId: farm.id,
      areaHa: 22,
      region: "Chuy",
      status: "new",
    });
    const order = await repository.create(chuy, "orders", {
      code: "TEST-ORD",
      customerId: customer.id,
      farmId: farm.id,
      fieldIds: [field.id],
      items: [{ name: "Analysis", quantity: 1, unitPrice: 1200 }],
      discount: 0,
      currency: "KGS",
      status: "new",
      paymentStatus: "unpaid",
      sampleCount: 1,
    });
    const sample = await repository.create(chuy, "samples", {
      code: "TEST-SMP",
      customerId: customer.id,
      farmId: farm.id,
      fieldId: field.id,
      orderId: order.id,
      type: "soil",
      status: "collected",
      sampledAt: "2026-12-06",
      latitude: 42.8,
      longitude: 74.5,
    });
    await repository.update(chuy, "samples", sample.id, {
      ...sample,
      status: "received",
    });
    const reloaded = await new IndexedDbRepository(databaseName).list(chuy);
    expect(reloaded.customers).toContainEqual(customer);
    expect(reloaded.farms).toContainEqual(farm);
    expect(reloaded.fields).toContainEqual(field);
    expect(reloaded.orders).toContainEqual(order);
    expect(
      reloaded.samples
        .find(({ id }) => id === sample.id)
        ?.statusHistory?.map(({ status }) => status),
    ).toEqual(["collected", "received"]);
  });

  it("protects organizations and filters a farmer to the assigned customer", async () => {
    const data = await repository.list(chuy);
    expect(data.farms.length).toBe(5);
    const field = data.fields[0];
    await expect(
      repository.update(osh, "fields", field.id, { ...field, areaHa: 25 }),
    ).rejects.toMatchObject({ code: "not-found" });
    await expect(
      repository.create(osh, "fields", { ...field, code: "OUTSIDE" }),
    ).rejects.toMatchObject({ code: "invalid" });
    const farmerScope: Scope = {
      ...chuy,
      role: "farmer",
      customerId: data.farms[0].customerId,
    };
    const farmer = await repository.list(farmerScope);
    expect(farmer.farms.map(({ id }) => id)).toEqual([data.farms[0].id]);
    expect(farmer.samples.length).toBeGreaterThan(0);
    expect(
      farmer.samples.every(
        ({ customerId }) => customerId === farmerScope.customerId,
      ),
    ).toBe(true);
    expect(farmer.customers).toEqual([]);
    await expect(
      repository.remove(farmerScope, "fields", field.id),
    ).rejects.toMatchObject({ code: "forbidden" });
  });

  it("preserves samples when archiving a field and rejects new links to archived fields", async () => {
    const data = await repository.list(chuy);
    const sample = data.samples[0];
    await repository.remove(chuy, "fields", sample.fieldId);
    const archived = await repository.list(chuy);
    expect(
      archived.fields.find(({ id }) => id === sample.fieldId),
    ).toMatchObject({ status: "archived" });
    expect(archived.samples.find(({ id }) => id === sample.id)?.fieldId).toBe(
      sample.fieldId,
    );
    await expect(
      repository.create(chuy, "samples", {
        ...sample,
        code: "NO-LINK",
        status: "registered",
      }),
    ).rejects.toMatchObject({ code: "invalid" });
  });

  it("prevents a farm change that would invalidate historical references", async () => {
    const data = await repository.list(chuy);
    const farm = data.farms[0];
    const otherCustomer = data.customers.find(
      ({ id }) => id !== farm.customerId,
    );
    expect(otherCustomer).toBeDefined();
    await expect(
      repository.update(chuy, "farms", farm.id, {
        ...farm,
        customerId: otherCustomer!.id,
      }),
    ).rejects.toMatchObject({ code: "conflict" });
    expect((await repository.list(chuy)).farms[0].customerId).toBe(
      farm.customerId,
    );
  });

  it("serializes duplicate and case-insensitive writes across connections", async () => {
    const first = await repository.list(chuy);
    const values = { ...first.fields[0], code: "TEST-UNIQUE" };
    const secondRepository = new IndexedDbRepository(databaseName);
    const attempts = await Promise.allSettled([
      repository.create(chuy, "fields", values),
      secondRepository.create(chuy, "fields", {
        ...values,
        code: "test-unique",
      }),
    ]);
    expect(
      attempts.filter(({ status }) => status === "fulfilled"),
    ).toHaveLength(1);
    expect(attempts.find(({ status }) => status === "rejected")).toMatchObject({
      reason: { code: "duplicate" },
    });
  });

  it("restores scoped seed data without clearing another organization", async () => {
    const data = {
      name: "Demo customer",
      region: "Chuy",
      status: "active",
    } as const;
    await repository.create(chuy, "customers", data);
    await repository.create(osh, "customers", { ...data, region: "Osh" });
    await repository.reset(chuy);
    expect((await repository.list(chuy)).customers).toHaveLength(10);
    expect((await repository.list(osh)).customers).toHaveLength(11);
  });
});
