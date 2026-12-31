import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import type { MeasurementImportRow, Scope } from "../domain";
import { IndexedDbRepository } from "./repository";

const lab: Scope = {
  organizationId: "org-chuy",
  role: "laboratory-specialist",
  actorId: "demo-lab",
};
const admin: Scope = { ...lab, role: "organization-admin" };
const osh: Scope = { ...admin, organizationId: "org-osh" };

let databaseName: string;
let repository: IndexedDbRepository;

beforeEach(() => {
  databaseName = `agroscankg-import-${crypto.randomUUID()}`;
  repository = new IndexedDbRepository(databaseName);
});

async function specimen(scope: Scope, status = "in-analysis") {
  const { samples } = await repository.list(scope);
  const sample = samples.find((item) => item.status === status);
  if (!sample) throw new Error("Expected a sample for the import test.");
  return sample;
}

function row(
  sampleCode: string,
  rowNumber = 2,
  value = 6.7,
): MeasurementImportRow {
  return {
    sampleCode,
    rowNumber,
    input: {
      analyte: "pH",
      value,
      unit: "pH",
      method: "Потенциометрия",
      measuredAt: "2026-12-06T12:00:00+06:00",
    },
  };
}

describe("measurement spreadsheet import", () => {
  it("previews real validation and commits no rows or history when any row is invalid", async () => {
    const sample = await specimen(lab);
    const otherOrganization = await specimen(osh);
    const earlySample = await specimen(lab, "registered");
    const valid = row(sample.code);
    const badUnit = row(sample.code, 5);
    badUnit.input.unit = "кг";
    const batch = [
      valid,
      row(otherOrganization.code, 3),
      row(earlySample.code, 4),
      badUnit,
    ];
    const preview = await repository.previewMeasurementImport(lab, batch);
    expect(preview).toMatchObject({
      valid: 1,
      issues: [
        { rowNumber: 3, code: "not-found" },
        { rowNumber: 4, code: "forbidden" },
        { rowNumber: 5, code: "invalid" },
      ],
    });
    expect(await repository.listMeasurements(lab, sample.id)).toEqual([]);
    await expect(
      repository.importMeasurements(lab, batch, "measurements.csv"),
    ).rejects.toMatchObject({
      name: "MeasurementImportError",
      code: "not-found",
      rowNumber: 3,
    });
    expect(await repository.listMeasurements(lab, sample.id)).toEqual([]);
    expect(await repository.listMeasurementImports(lab)).toEqual([]);
  });

  it("detects normalized batch and saved duplicates without suppressing distinct measurements", async () => {
    const sample = await specimen(lab);
    const first = row(sample.code);
    const duplicate: MeasurementImportRow = {
      ...row(sample.code.toLowerCase(), 6),
      input: {
        ...first.input,
        analyte: " PH ",
        measuredAt: "2026-12-06T06:00:00Z",
        notes: "Another comment",
      },
    };
    const distinct = row(sample.code, 7, 7.1);
    expect(
      await repository.previewMeasurementImport(lab, [
        first,
        duplicate,
        distinct,
      ]),
    ).toMatchObject({
      valid: 2,
      issues: [{ rowNumber: 6, code: "duplicate" }],
    });
    await repository.createMeasurement(lab, sample.id, first.input);
    await expect(
      repository.importMeasurements(lab, [distinct, duplicate], "repeat.xlsx"),
    ).rejects.toMatchObject({ code: "duplicate", rowNumber: 6 });
    expect(await repository.listMeasurements(lab, sample.id)).toHaveLength(1);
    expect(await repository.listMeasurementImports(lab)).toEqual([]);
  });

  it("persists shared source provenance and a scoped success journal", async () => {
    const sample = await specimen(lab);
    const { inserted, measurements, job } = await repository.importMeasurements(
      lab,
      [row(`  ${sample.code.toLowerCase()}  `), row(sample.code, 3, 7.1)],
      "C:\\private\\field-results.xlsx",
    );
    expect(inserted).toBe(2);
    expect(job).toMatchObject({
      fileName: "field-results.xlsx",
      inserted: 2,
      operatorId: lab.actorId,
      operatorRole: "laboratory-specialist",
    });
    expect(measurements).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          sampleId: sample.id,
          source: "import",
          importJobId: job.id,
          value: 6.7,
        }),
        expect.objectContaining({
          sampleId: sample.id,
          source: "import",
          importJobId: job.id,
          value: 7.1,
        }),
      ]),
    );
    const reopened = new IndexedDbRepository(databaseName);
    expect(await reopened.listMeasurementImports(lab)).toEqual([job]);
    expect(await reopened.listMeasurementImports(osh)).toEqual([]);
    expect(await reopened.listMeasurements(lab, sample.id)).toEqual(
      expect.arrayContaining(measurements),
    );
  });

  it("revalidates on commit and serializes concurrent duplicate imports", async () => {
    const sample = await specimen(lab);
    const rows = [row(sample.code)];
    const otherTab = new IndexedDbRepository(databaseName);
    expect(await otherTab.previewMeasurementImport(lab, rows)).toEqual({
      valid: 1,
      issues: [],
    });
    const results = await Promise.allSettled([
      repository.importMeasurements(lab, rows, "first.csv"),
      otherTab.importMeasurements(lab, rows, "second.xlsx"),
    ]);
    expect(results.filter(({ status }) => status === "fulfilled")).toHaveLength(
      1,
    );
    expect(results.find(({ status }) => status === "rejected")).toMatchObject({
      reason: { code: "duplicate", rowNumber: 2 },
    });
    expect(await repository.listMeasurementImports(lab)).toHaveLength(1);
    expect(await repository.listMeasurements(lab, sample.id)).toHaveLength(1);
  });

  it("restricts importer roles and restores only the active tenant journal", async () => {
    const sample = await specimen(lab);
    const other = await specimen(osh);
    const field: Scope = { ...lab, role: "field-specialist" };
    const rows = [row(sample.code)];
    await expect(
      repository.previewMeasurementImport(field, rows),
    ).rejects.toMatchObject({ code: "forbidden" });
    await expect(
      repository.importMeasurements(field, rows),
    ).rejects.toMatchObject({ code: "forbidden" });
    await expect(
      repository.listMeasurementImports({ ...lab, role: "viewer" }),
    ).rejects.toMatchObject({ code: "forbidden" });
    await repository.importMeasurements(lab, rows, "local.csv");
    const { job } = await repository.importMeasurements(
      osh,
      [row(other.code)],
      "other.csv",
    );
    await repository.reset(admin);
    expect(await repository.listMeasurementImports(lab)).toEqual([]);
    expect(await repository.listMeasurementImports(osh)).toEqual([job]);
  });
});
