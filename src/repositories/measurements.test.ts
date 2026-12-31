import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { entityKinds, type MeasurementInput, type Scope } from "../domain";
import { IndexedDbRepository } from "./repository";
import { seedWorkspace } from "./seed";

const chuy: Scope = { organizationId: "org-chuy", role: "organization-admin" };
const osh: Scope = { organizationId: "org-osh", role: "organization-admin" };
const lab: Scope = { ...chuy, role: "laboratory-specialist" };
const reading: MeasurementInput = {
  analyte: "pH",
  value: 6.7,
  unit: "pH",
  method: "Потенциометрия",
  measuredAt: "2026-12-06T12:00:00+06:00",
  notes: "Рабочая запись",
};

let databaseName: string;
let repository: IndexedDbRepository;

beforeEach(() => {
  databaseName = `agroscankg-measurements-${crypto.randomUUID()}`;
  repository = new IndexedDbRepository(databaseName);
});

async function readySample(scope: Scope) {
  const { samples } = await repository.list(scope);
  const sample = samples.find(({ status }) => status === "received");
  if (!sample) throw new Error("Expected a laboratory sample.");
  return sample;
}

describe("sample measurements", () => {
  it("updates and reloads explicit measurements and archives removed values", async () => {
    const sample = await readySample(chuy);
    expect(await repository.listMeasurements(chuy, sample.id)).toEqual([]);
    const created = await repository.createMeasurement(lab, sample.id, reading);
    const updated = await repository.updateMeasurement(
      lab,
      sample.id,
      created.id,
      {
        ...reading,
        value: 6.9,
        notes: undefined,
      },
    );
    expect(updated).toMatchObject({
      value: 6.9,
      unit: "pH",
      sampleId: sample.id,
      qualifier: "equals",
    });
    expect(updated.notes).toBeUndefined();
    const reopened = new IndexedDbRepository(databaseName);
    expect(
      await reopened.listMeasurements(
        { ...chuy, role: "agronomist" },
        sample.id,
      ),
    ).toEqual([updated]);
    await reopened.removeMeasurement(lab, sample.id, updated.id);
    expect(await repository.listMeasurements(lab, sample.id)).toEqual([]);
    await expect(
      repository.updateMeasurement(lab, sample.id, created.id, reading),
    ).rejects.toMatchObject({ code: "conflict" });
  });

  it("checks the sample, organization, workflow and role on each operation", async () => {
    const sample = await readySample(chuy);
    const otherSample = await readySample(osh);
    const { samples } = await repository.list(chuy);
    const earlySample = samples.find(({ status }) => status === "registered");
    if (!earlySample) throw new Error("Expected a field sample.");
    const measurement = await repository.createMeasurement(
      lab,
      sample.id,
      reading,
    );
    await expect(
      repository.listMeasurements(osh, sample.id),
    ).rejects.toMatchObject({ code: "not-found" });
    await expect(
      repository.updateMeasurement(
        osh,
        otherSample.id,
        measurement.id,
        reading,
      ),
    ).rejects.toMatchObject({ code: "not-found" });
    await expect(
      repository.updateMeasurement(chuy, sample.id, "unknown-id", reading),
    ).rejects.toMatchObject({ code: "not-found" });
    await expect(
      repository.createMeasurement(chuy, earlySample.id, reading),
    ).rejects.toMatchObject({ code: "forbidden" });
    await expect(
      repository.createMeasurement(
        { ...chuy, role: "field-specialist" },
        sample.id,
        reading,
      ),
    ).rejects.toMatchObject({ code: "forbidden" });
    await expect(
      repository.listMeasurements(
        { ...chuy, role: "farmer", customerId: sample.customerId },
        sample.id,
      ),
    ).rejects.toMatchObject({ code: "forbidden" });
    await expect(
      repository.listMeasurements(
        { ...chuy, role: "farmer", customerId: "other-customer" },
        sample.id,
      ),
    ).rejects.toMatchObject({ code: "not-found" });
  });

  it("rejects missing units, incompatible pH units, invalid numbers, and dates before collection", async () => {
    const sample = await readySample(chuy);
    for (const invalid of [
      { ...reading, unit: " " },
      { ...reading, unit: "mg/kg" },
      { ...reading, method: "" },
      { ...reading, value: Number.POSITIVE_INFINITY },
      { ...reading, measuredAt: "2026-02-30" },
      { ...reading, measuredAt: "2025-01-01" },
    ]) {
      await expect(
        repository.createMeasurement(chuy, sample.id, invalid),
      ).rejects.toMatchObject({ code: "invalid" });
    }
    expect(await repository.listMeasurements(chuy, sample.id)).toEqual([]);
  });

  it("keeps the specimen fixed and its measurements readable after archival", async () => {
    const sample = await readySample(chuy);
    const created = await repository.createMeasurement(lab, sample.id, reading);
    await expect(
      repository.update(chuy, "samples", sample.id, {
        ...sample,
        type: sample.type === "soil" ? "water" : "soil",
      }),
    ).rejects.toMatchObject({ code: "conflict" });
    await expect(
      repository.update(chuy, "samples", sample.id, {
        ...sample,
        sampledAt: "2026-11-01",
      }),
    ).rejects.toMatchObject({ code: "conflict" });
    await repository.remove(chuy, "samples", sample.id);
    expect(await repository.listMeasurements(lab, sample.id)).toEqual([
      created,
    ]);
    await expect(
      repository.removeMeasurement(lab, sample.id, created.id),
    ).rejects.toMatchObject({ code: "forbidden" });
  });

  it("preserves another organization's measurements during a scoped demo reset", async () => {
    const sample = await readySample(chuy);
    const otherSample = await readySample(osh);
    await repository.createMeasurement(chuy, sample.id, reading);
    const otherMeasurement = await repository.createMeasurement(
      osh,
      otherSample.id,
      reading,
    );
    await repository.reset(chuy);
    expect(await repository.listMeasurements(chuy, sample.id)).toEqual([]);
    expect(await repository.listMeasurements(osh, otherSample.id)).toEqual([
      otherMeasurement,
    ]);
  });

  it("migrates version-one records without reseeding or overwriting them", async () => {
    const original = seedWorkspace();
    const sample = original.samples.find(
      ({ organizationId, status }) =>
        organizationId === chuy.organizationId && status === "received",
    );
    if (!sample) throw new Error("Expected a laboratory sample.");
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open(databaseName, 1);
      request.onupgradeneeded = () => {
        for (const kind of entityKinds) {
          const store = request.result.createObjectStore(kind, {
            keyPath: "id",
          });
          store.createIndex("byOrganization", "organizationId");
          for (const row of original[kind]) store.add(row);
          if (kind === "samples")
            store.put({ ...sample, notes: "Saved before migration" });
        }
      };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        request.result.close();
        resolve();
      };
    });
    expect(
      (await repository.list(chuy)).samples.find(({ id }) => id === sample.id)
        ?.notes,
    ).toBe("Saved before migration");
    expect(await repository.listMeasurements(lab, sample.id)).toEqual([]);
    await expect(
      repository.createMeasurement(lab, sample.id, reading),
    ).resolves.toMatchObject({ sampleId: sample.id });
  });
});
