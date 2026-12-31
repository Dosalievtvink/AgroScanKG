import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import type { MeasurementInput, Scope } from "../domain";
import { IndexedDbRepository } from "./repository";

const admin: Scope = {
  organizationId: "org-chuy",
  role: "organization-admin",
  actorId: "administrator",
};
const lab: Scope = {
  ...admin,
  role: "laboratory-specialist",
  actorId: "lab-operator",
};
const agronomist: Scope = {
  ...admin,
  role: "agronomist",
  actorId: "agronomist-reviewer",
};
const reading: MeasurementInput = {
  analyte: "pH",
  value: 6.7,
  unit: "pH",
  method: "Потенциометрия",
  measuredAt: "2026-12-06T12:00:00+06:00",
};

let databaseName: string;
let repository: IndexedDbRepository;

beforeEach(() => {
  databaseName = `agroscankg-qc-${crypto.randomUUID()}`;
  repository = new IndexedDbRepository(databaseName);
});

async function reviewSample(scope: Scope = admin) {
  const { samples } = await repository.list(scope);
  const sample = samples.find(({ status }) => status === "quality-review");
  if (!sample) throw new Error("Expected a sample in quality review.");
  return sample;
}

describe("laboratory quality review", () => {
  it("requires measurements and a full review decision to change protected statuses", async () => {
    const sample = await reviewSample();
    await expect(
      repository.recordQualityReview(lab, sample.id, {
        decision: "checked",
        reviewer: "Lab technician",
      }),
    ).rejects.toMatchObject({ code: "invalid" });
    for (const status of ["approved", "rejected", "in-analysis"] as const) {
      await expect(
        repository.update(admin, "samples", sample.id, { ...sample, status }),
      ).rejects.toMatchObject({ code: "invalid" });
    }
    expect(await repository.listQualityReviews(admin, sample.id)).toEqual([]);
  });

  it("keeps a reviewed snapshot, locks approval and preserves the original on revision", async () => {
    const sample = await reviewSample();
    const first = await repository.createMeasurement(lab, sample.id, reading);
    await repository.recordQualityReview(lab, sample.id, {
      decision: "checked",
      reviewer: "Lab technician",
    });
    const approved = await repository.recordQualityReview(
      agronomist,
      sample.id,
      { decision: "approved", reviewer: "Agronomist" },
    );
    expect(approved).toMatchObject({
      reviewerId: agronomist.actorId,
      reviewerRole: "agronomist",
      measurements: [first],
    });
    const reopened = new IndexedDbRepository(databaseName);
    expect(
      (await reopened.list(admin)).samples.find(({ id }) => id === sample.id)
        ?.status,
    ).toBe("approved");
    await expect(
      reopened.updateMeasurement(lab, sample.id, first.id, {
        ...reading,
        value: 7.1,
      }),
    ).rejects.toMatchObject({ code: "forbidden" });
    await expect(
      reopened.removeMeasurement(admin, sample.id, first.id),
    ).rejects.toMatchObject({ code: "forbidden" });
    await reopened.recordQualityReview(agronomist, sample.id, {
      decision: "revision-requested",
      reviewer: "Agronomist",
      reason: "Check the transcription against the raw report.",
    });
    const revised = await reopened.updateMeasurement(lab, sample.id, first.id, {
      ...reading,
      value: 7.1,
    });
    expect(revised).toMatchObject({ value: 7.1, revision: 2 });
    const reviews = await reopened.listQualityReviews(admin, sample.id);
    expect(reviews.map(({ decision }) => decision)).toEqual([
      "revision-requested",
      "approved",
      "checked",
    ]);
    expect(reviews[1].measurements).toEqual([first]);
    expect(
      (await reopened.list(admin)).samples.find(({ id }) => id === sample.id)
        ?.status,
    ).toBe("in-analysis");
  });

  it("rejects stale checks and blocks self-approval even when an actor changes roles", async () => {
    const sample = await reviewSample();
    const measurement = await repository.createMeasurement(
      lab,
      sample.id,
      reading,
    );
    await repository.recordQualityReview(lab, sample.id, {
      decision: "checked",
      reviewer: "Lab technician",
    });
    await expect(
      repository.recordQualityReview(
        { ...agronomist, actorId: lab.actorId },
        sample.id,
        {
          decision: "approved",
          reviewer: "Same actor",
        },
      ),
    ).rejects.toMatchObject({ code: "forbidden" });
    await repository.updateMeasurement(lab, sample.id, measurement.id, {
      ...reading,
      value: 7.2,
    });
    await expect(
      repository.recordQualityReview(agronomist, sample.id, {
        decision: "approved",
        reviewer: "Agronomist",
      }),
    ).rejects.toMatchObject({ code: "conflict" });
    await repository.recordQualityReview(lab, sample.id, {
      decision: "checked",
      reviewer: "Lab technician",
    });
    await expect(
      repository.recordQualityReview(agronomist, sample.id, {
        decision: "approved",
        reviewer: "Agronomist",
      }),
    ).resolves.toMatchObject({ decision: "approved" });
  });

  it("requires a reason for rejection and restricts logs to the permitted organization and roles", async () => {
    const sample = await reviewSample();
    await expect(
      repository.recordQualityReview(lab, sample.id, {
        decision: "rejected",
        reviewer: "Lab technician",
        reason: " ",
      }),
    ).rejects.toMatchObject({ code: "invalid" });
    await repository.recordQualityReview(lab, sample.id, {
      decision: "rejected",
      reviewer: "Lab technician",
      reason: "Missing sample label",
    });
    const updated = (await repository.list(lab)).samples.find(
      ({ id }) => id === sample.id,
    );
    expect(updated?.statusHistory?.at(-1)).toMatchObject({
      status: "rejected",
      role: "laboratory-specialist",
    });
    await expect(
      repository.listQualityReviews(
        { ...admin, organizationId: "org-osh" },
        sample.id,
      ),
    ).rejects.toMatchObject({ code: "not-found" });
    await expect(
      repository.listQualityReviews(
        { ...admin, role: "field-specialist" },
        sample.id,
      ),
    ).rejects.toMatchObject({ code: "forbidden" });
    await expect(
      repository.recordQualityReview({ ...admin, role: "viewer" }, sample.id, {
        decision: "checked",
        reviewer: "Viewer",
      }),
    ).rejects.toMatchObject({ code: "forbidden" });
  });

  it("serializes concurrent approval attempts across connections", async () => {
    const sample = await reviewSample();
    await repository.createMeasurement(lab, sample.id, reading);
    await repository.recordQualityReview(lab, sample.id, {
      decision: "checked",
      reviewer: "Lab technician",
    });
    const other = new IndexedDbRepository(databaseName);
    const approval = { decision: "approved", reviewer: "Agronomist" } as const;
    const writes = await Promise.allSettled([
      repository.recordQualityReview(agronomist, sample.id, approval),
      other.recordQualityReview(agronomist, sample.id, approval),
    ]);
    expect(writes.filter(({ status }) => status === "fulfilled")).toHaveLength(
      1,
    );
    const events = await repository.listQualityReviews(admin, sample.id);
    expect(events.map(({ decision }) => decision)).toEqual([
      "approved",
      "checked",
    ]);
  });
});
