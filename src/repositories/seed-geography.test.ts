import "fake-indexeddb/auto";
import { expect, it } from "vitest";
import { fieldAreaHa } from "@/features/gis/geometry";
import { fieldBoundarySchema } from "@/domain/validation";
import type { Field, Sample } from "@/domain";
import { legacySeedWorkspace, seedWorkspace } from "./seed";
import { IndexedDbRepository } from "./repository";

it("keeps seed identities and places every relocated point inside its field", () => {
  const original = legacySeedWorkspace();
  const { fields, samples } = seedWorkspace();
  expect(fields.map(({ id, farmId }) => [id, farmId])).toEqual(
    original.fields.map(({ id, farmId }) => [id, farmId]),
  );
  expect(
    samples.map(({ id, fieldId, orderId, status }) => [
      id,
      fieldId,
      orderId,
      status,
    ]),
  ).toEqual(
    original.samples.map(({ id, fieldId, orderId, status }) => [
      id,
      fieldId,
      orderId,
      status,
    ]),
  );
  expect(fields.filter((field) => field.boundary)).toHaveLength(9);
  const located = samples.filter(({ longitude }) => longitude !== undefined);
  expect(located).toHaveLength(28);
  expect(located.filter(({ type }) => type === "soil")).toHaveLength(21);
  expect(
    samples
      .filter(({ type }) => type === "water")
      .every(
        ({ latitude, longitude }) =>
          latitude === undefined && longitude === undefined,
      ),
  ).toBe(true);
  for (const sample of located) {
    const field = fields.find(({ id }) => id === sample.fieldId)!;
    const boundary = fieldBoundarySchema.parse(field.boundary);
    expect(boundary.type).toBe("Polygon");
    if (boundary.type !== "Polygon") throw new Error("Expected polygon");
    const ring = boundary.coordinates[0];
    const lng = sample.longitude!;
    const lat = sample.latitude!;
    const crossings = ring.slice(1).filter(([x, y], index) => {
      const [px, py] = ring[index];
      return (
        y > lat !== py > lat && lng < x + ((px - x) * (lat - y)) / (py - y)
      );
    });
    expect(crossings.length % 2).toBe(1);
    expect(lng).toBeGreaterThan(74.7597);
    expect(lat).toBeGreaterThan(42.9115);
    expect(field.areaHa).toBeCloseTo(fieldAreaHa(field)!, 3);
  }
});

function value<T>(request: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

it("upgrades only legacy seed geography and preserves edited GPS and measurements", async () => {
  const name = `agro-demo-geography-${crypto.randomUUID()}`;
  const original = legacySeedWorkspace();
  const first = original.fields[0];
  const editedField = { ...original.fields[1], latitude: 42.91 };
  const [firstSample, manualGPS] = original.samples.filter(
    ({ fieldId }) => fieldId === first.id,
  );
  const originalDb = indexedDB.open(name, 6);
  originalDb.onupgradeneeded = () => {
    const db = originalDb.result;
    const fields = db.createObjectStore("fields", { keyPath: "id" });
    fields.add({ ...first, notes: "Редактировал пользователь" });
    fields.add(editedField);
    fields.add(original.fields[13]);
    const samples = db.createObjectStore("samples", { keyPath: "id" });
    samples.add(firstSample);
    samples.add({ ...manualGPS, latitude: 42.92 });
    const measurements = db.createObjectStore("measurements", {
      keyPath: "id",
    });
    measurements.add({
      id: "measurement-1",
      sampleId: firstSample.id,
      value: 6.9,
    });
  };
  (await value(originalDb)).close();
  await new IndexedDbRepository(name).open();
  const db = await value(indexedDB.open(name));
  const tx = db.transaction(["fields", "samples", "measurements"], "readonly");
  const fields = tx.objectStore("fields");
  const samples = tx.objectStore("samples");
  const [field, keptField, unverified, sample, edited, measurement] =
    await Promise.all([
      value<Field>(fields.get(first.id)),
      value<Field>(fields.get(editedField.id)),
      value<Field>(fields.get("field-14")),
      value<Sample>(samples.get(firstSample.id)),
      value<Sample>(samples.get(manualGPS.id)),
      value(tx.objectStore("measurements").get("measurement-1")),
    ]);
  expect(field.notes).toBe("Редактировал пользователь");
  expect(field.boundary).toEqual(seedWorkspace().fields[0].boundary);
  expect(keptField).toEqual(editedField);
  expect(unverified.boundary).toBeUndefined();
  expect(unverified.notes).toContain("не проверена");
  expect(sample).toMatchObject({
    orderId: firstSample.orderId,
    fieldId: first.id,
    status: firstSample.status,
  });
  expect(sample.longitude).toBeGreaterThan(74.7597);
  expect(edited.latitude).toBe(42.92);
  expect(measurement).toEqual({
    id: "measurement-1",
    sampleId: firstSample.id,
    value: 6.9,
  });
  db.close();
});
