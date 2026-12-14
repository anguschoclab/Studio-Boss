import { expect } from "vitest";

export function expectDebtBaseline(actual: string[], baseline: string[]): void {
  expect([...actual].sort()).toEqual([...baseline].sort());
}
