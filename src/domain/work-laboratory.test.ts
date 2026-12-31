import { expect, test } from "vitest";
import { canReceiveWorkSample, workDateTime } from "./work-laboratory";

test("converts Bishkek local timestamps to UTC without accepting overflow dates", () => {
  expect(workDateTime("2026-12-07T02:30")?.toISOString()).toBe(
    "2026-12-06T20:30:00.000Z",
  );
  expect(workDateTime("2026-02-29T02:30")).toBeNull();
  expect(workDateTime("2026-12-07T24:00")).toBeNull();
  expect(workDateTime("2026-12-07T02:30Z")).toBeNull();
});

test("only laboratory writers can receive a working sample", () => {
  expect(canReceiveWorkSample("laboratory-specialist")).toBe(true);
  expect(canReceiveWorkSample("organization-admin")).toBe(true);
  expect(canReceiveWorkSample("field-specialist")).toBe(false);
  expect(canReceiveWorkSample("farmer")).toBe(false);
});
