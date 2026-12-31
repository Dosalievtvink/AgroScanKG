import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import type { MeasurementInput, Sample, Scope } from "../domain";
import { IndexedDbRepository } from "./repository";

const admin: Scope = {
  organizationId: "org-chuy",
  role: "organization-admin",
  actorId: "field-manager",
};
const lab: Scope = {
  ...admin,
  role: "laboratory-specialist",
  actorId: "lab-operator",
};
const agronomist: Scope = {
  ...admin,
  role: "agronomist",
  actorId: "agronomist",
};
const reading: MeasurementInput = {
  analyte: "pH",
  value: 6.7,
  unit: "pH",
  method: "Потенциометрия",
  measuredAt: "2026-12-06T12:00:00+06:00",
};

let name: string;
let repository: IndexedDbRepository;

beforeEach(() => {
  name = `agroscankg-field-reports-${crypto.randomUUID()}`;
  repository = new IndexedDbRepository(name);
});

async function readySample(scope: Scope = admin): Promise<Sample> {
  const { samples } = await repository.list(scope);
  const sample = samples.find(({ status }) => status === "quality-review");
  if (!sample) throw new Error("Expected sample under quality review");
  return sample;
}

async function approve(sample: Sample) {
  const measurement = await repository.createMeasurement(
    lab,
    sample.id,
    reading,
  );
  await repository.recordQualityReview(lab, sample.id, {
    decision: "checked",
    reviewer: "Lab operator",
  });
  const decision = await repository.recordQualityReview(agronomist, sample.id, {
    decision: "approved",
    reviewer: "Agronomist",
  });
  return { measurement, decision };
}

describe("approved results and field report versions", () => {
  it("protects approved sampling provenance while allowing notes and reasoned corrections", async () => {
    const initial = await readySample();
    const sample = await repository.update(admin, "samples", initial.id, {
      ...initial, latitude: 42.81, longitude: 74.6, gpsAccuracyM: 5,
    });
    await approve(sample);
    const [approved] = await repository.listApprovedResults(
      admin,
      sample.fieldId,
    );
    const original = approved.sample;
    const correctedLatitude = (original.latitude ?? 42) + 0.001;
    for (const change of [
      { latitude: correctedLatitude },
      { longitude: (original.longitude ?? 74) + 0.001 },
      { gpsAccuracyM: (original.gpsAccuracyM ?? 5) + 1 },
      { depthCm: (original.depthCm ?? 0) + 1 },
      { method: "Corrected sampling method" },
    ]) {
      await expect(
        repository.update(admin, "samples", original.id, {
          ...original,
          ...change,
        }),
      ).rejects.toMatchObject({ code: "conflict" });
    }
    await repository.update(admin, "samples", original.id, {
      ...original,
      notes: "Field notes updated",
    });
    const [unchanged] = await repository.listApprovedResults(
      admin,
      sample.fieldId,
    );
    expect(unchanged.sample.latitude).toBe(original.latitude);
    expect(unchanged.sample.notes).toBe("Field notes updated");

    await repository.recordQualityReview(agronomist, original.id, {
      decision: "revision-requested",
      reviewer: "Agronomist",
      reason: "Corrected field GPS record",
    });
    const current = (await repository.list(admin)).samples.find(
      ({ id }) => id === original.id,
    );
    if (!current) throw new Error("Missing specimen after revision");
    const corrected = await repository.update(admin, "samples", original.id, {
      ...current,
      latitude: correctedLatitude,
    });
    expect(corrected.latitude).toBe(correctedLatitude);
    expect(await repository.listApprovedResults(admin, sample.fieldId)).toEqual(
      [],
    );
  });

  it("only exposes approved QC snapshots and restricts farmer and organization scope", async () => {
    const sample = await readySample();
    const measured = await repository.createMeasurement(
      lab,
      sample.id,
      reading,
    );
    await repository.recordQualityReview(lab, sample.id, {
      decision: "checked",
      reviewer: "Lab operator",
    });
    expect(await repository.listApprovedResults(admin)).toEqual([]);
    const approval = await repository.recordQualityReview(
      agronomist,
      sample.id,
      { decision: "approved", reviewer: "Agronomist" },
    );
    const results = await repository.listApprovedResults(admin, sample.fieldId);
    expect(results).toEqual([
      expect.objectContaining({
        sample: expect.objectContaining({ id: sample.id, status: "approved" }),
        review: expect.objectContaining({ id: approval.id }),
        measurements: [measured],
      }),
    ]);
    expect(
      await repository.listApprovedResults({
        ...admin,
        role: "farmer",
        customerId: sample.customerId,
      }),
    ).toEqual(results);
    expect(
      await repository.listApprovedResults({
        ...admin,
        role: "farmer",
        customerId: "other-customer",
      }),
    ).toEqual([]);
    expect(
      await repository.listApprovedResults(
        { ...admin, organizationId: "org-osh" },
        sample.fieldId,
      ),
    ).toEqual([]);
    await expect(
      repository.listApprovedResults({ ...admin, role: "field-specialist" }),
    ).rejects.toMatchObject({ code: "forbidden" });
  });

  it("requires approved results and authorized authors and advances the sample to report generated", async () => {
    const sample = await readySample();
    await expect(
      repository.createFieldReport(admin, sample.fieldId),
    ).rejects.toMatchObject({ code: "invalid" });
    await approve(sample);
    await expect(
      repository.createFieldReport(lab, sample.fieldId),
    ).rejects.toMatchObject({ code: "forbidden" });
    await expect(
      repository.createFieldReport(
        { ...admin, organizationId: "org-osh" },
        sample.fieldId,
      ),
    ).rejects.toMatchObject({ code: "not-found" });
    await expect(
      repository.createFieldReport(admin, sample.fieldId, {
        title: "X".repeat(161),
      }),
    ).rejects.toMatchObject({ code: "invalid" });
    const report = await repository.createFieldReport(
      agronomist,
      sample.fieldId,
      {
        title: "  Field report  ",
        notes: "Demo conclusion",
        limitations: "Single sampling visit",
      },
    );
    expect(report).toMatchObject({
      demo: true,
      version: 1,
      title: "Field report",
      notes: "Demo conclusion",
      limitations: "Single sampling visit",
      field: { id: sample.fieldId },
      customerId: sample.customerId,
      createdByRole: "agronomist",
    });
    expect(report.number).toBe(`AS-${report.field.code}-001`);
    expect(report.customerName).toBeTruthy();
    expect(
      (await repository.list(admin)).samples.find(({ id }) => id === sample.id)
        ?.status,
    ).toBe("report-generated");
  });

  it("preserves earlier reports through edits, quality revisions, archival and reload", async () => {
    const sample = await readySample();
    const { measurement, decision } = await approve(sample);
    const advice = {
      conclusion: "Проверено",
      problems: "",
      actions: "Повторить отбор",
      priority: "normal",
    } as const;
    await expect(
      repository.saveFieldRecommendation(lab, sample.fieldId, advice),
    ).rejects.toMatchObject({ code: "forbidden" });
    await repository.saveFieldRecommendation(
      agronomist,
      sample.fieldId,
      advice,
    );
    expect(
      await repository.getFieldRecommendations(lab, sample.fieldId),
    ).not.toMatchObject({ draft: advice });
    await expect(
      repository.saveFieldRecommendation(
        agronomist,
        sample.fieldId,
        advice,
        [],
      ),
    ).rejects.toMatchObject({ code: "conflict" });
    await repository.saveFieldRecommendation(
      agronomist,
      sample.fieldId,
      advice,
      [decision.id],
    );
    const first = await repository.createFieldReport(admin, sample.fieldId);
    expect(first.recommendation).toMatchObject(advice);
    const reopened = new IndexedDbRepository(name);
    const customer = (await reopened.list(admin)).customers.find(
      ({ id }) => id === first.customerId,
    );
    if (!customer) throw new Error("Missing report customer");
    await reopened.update(admin, "customers", customer.id, {
      ...customer,
      name: "Renamed customer",
    });
    await reopened.update(admin, "fields", first.field.id, {
      ...first.field,
      name: "Renamed field",
    });
    await reopened.recordQualityReview(agronomist, sample.id, {
      decision: "revision-requested",
      reviewer: "Agronomist",
      reason: "Verify transcription",
    });
    expect(await reopened.listApprovedResults(admin, sample.fieldId)).toEqual(
      [],
    );
    expect(await reopened.getFieldReport(admin, first.id)).toEqual(first);
    await reopened.updateMeasurement(lab, sample.id, measurement.id, {
      ...reading,
      value: 7.1,
    });
    await reopened.update(lab, "samples", sample.id, {
      ...sample,
      status: "quality-review",
    });
    await reopened.recordQualityReview(lab, sample.id, {
      decision: "checked",
      reviewer: "Lab operator",
    });
    await reopened.recordQualityReview(agronomist, sample.id, {
      decision: "approved",
      reviewer: "Agronomist",
    });
    const second = await reopened.createFieldReport(admin, sample.fieldId);
    expect(second.recommendation).toBeUndefined();
    expect(second).toMatchObject({
      version: 2,
      field: { name: "Renamed field" },
      customerName: "Renamed customer",
    });
    expect(second.samples[0].measurements[0].value).toBe(7.1);
    expect(
      (await reopened.getFieldReport(admin, first.id)).samples[0]
        .measurements[0].value,
    ).toBe(6.7);
    await reopened.remove(admin, "fields", sample.fieldId);
    expect(await reopened.listApprovedResults(admin, sample.fieldId)).toEqual(
      [],
    );
    expect(await reopened.listFieldReports(admin, sample.fieldId)).toEqual([
      second,
      first,
    ]);
  });

  it("scopes saved report history and direct retrieval to the farmer and organization", async () => {
    const sample = await readySample();
    await approve(sample);
    const report = await repository.createFieldReport(admin, sample.fieldId);
    const farmer: Scope = {
      ...admin,
      role: "farmer",
      customerId: sample.customerId,
    };
    expect(await repository.listFieldReports(farmer)).toEqual([report]);
    expect(await repository.getFieldReport(farmer, report.id)).toEqual(report);
    const another = { ...farmer, customerId: "different-customer" };
    expect(await repository.listFieldReports(another, sample.fieldId)).toEqual(
      [],
    );
    await expect(
      repository.getFieldReport(another, report.id),
    ).rejects.toMatchObject({ code: "not-found" });
    await expect(
      repository.getFieldReport(
        { ...admin, organizationId: "org-osh" },
        report.id,
      ),
    ).rejects.toMatchObject({ code: "not-found" });
    await expect(
      repository.listFieldReports({ ...admin, role: "accountant" }),
    ).rejects.toMatchObject({ code: "forbidden" });
    await expect(
      repository.createFieldReport(farmer, sample.fieldId),
    ).rejects.toMatchObject({ code: "forbidden" });
  });

  it("allocates unique versions atomically across browser connections", async () => {
    const sample = await readySample();
    await approve(sample);
    const second = new IndexedDbRepository(name);
    const reports = await Promise.all([
      repository.createFieldReport(admin, sample.fieldId),
      second.createFieldReport(agronomist, sample.fieldId),
    ]);
    expect(reports.map(({ version }) => version).sort()).toEqual([1, 2]);
    expect(new Set(reports.map(({ number }) => number)).size).toBe(2);
    expect(
      (await repository.listFieldReports(admin, sample.fieldId)).map(
        ({ version }) => version,
      ),
    ).toEqual([2, 1]);
  });
});

