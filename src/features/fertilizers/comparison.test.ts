import { expect, it } from "vitest";
import { budgetDifference } from "./costs";
it("compares costs at currency precision", () => {
  expect(budgetDifference(200, 150)).toBe(50);
  expect(budgetDifference(150, 200)).toBe(-50);
  expect(budgetDifference(0.1 + 0.2, 0.3)).toBe(0);
});
