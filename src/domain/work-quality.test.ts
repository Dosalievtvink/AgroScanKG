import { expect, test } from "vitest";
import {
  isIndependentWorkReviewer,
  workQualityChoices,
  workDecisionNeedsReason,
  workStatusAfterDecision,
} from "./work-quality";

test("only laboratory staff submit and only designated reviewers approve", () => {
  expect(workQualityChoices("laboratory-specialist", "received")).toEqual([
    "submit",
  ]);
  expect(workQualityChoices("laboratory-specialist", "quality-review")).toEqual(
    ["check"],
  );
  expect(workQualityChoices("agronomist", "quality-review")).toEqual([
    "check",
    "approve",
    "return",
    "reject",
  ]);
  expect(workQualityChoices("agronomist", "quality-review", true)).toEqual([
    "approve",
    "return",
    "reject",
  ]);
  expect(workQualityChoices("farmer", "quality-review")).toEqual([]);
  expect(workQualityChoices("viewer", "quality-review")).toEqual([]);
});

test("approval requires a different identity from every operator and the submitter", () => {
  expect(isIndependentWorkReviewer("reviewer", "submitter", ["operator"])).toBe(
    true,
  );
  expect(isIndependentWorkReviewer("reviewer", "reviewer", ["operator"])).toBe(
    false,
  );
  expect(
    isIndependentWorkReviewer("reviewer", "submitter", [
      "operator",
      "reviewer",
    ]),
  ).toBe(false);
  expect(isIndependentWorkReviewer("reviewer", "submitter", [null])).toBe(
    false,
  );
  expect(isIndependentWorkReviewer("reviewer", "submitter", [])).toBe(false);
});

test("a correction reopens work and requires a reason", () => {
  expect(workStatusAfterDecision.reopen).toBe("received");
  expect(workDecisionNeedsReason("reopen")).toBe(true);
  expect(workDecisionNeedsReason("reject")).toBe(true);
  expect(workDecisionNeedsReason("approve")).toBe(false);
});
