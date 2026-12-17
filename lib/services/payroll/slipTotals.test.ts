import test from "node:test";
import assert from "node:assert/strict";

import { otherAmounts, type SlipLine } from "./slipTotals";

const line = (code: string, type: "C" | "D", amount: number, isAdjustment = false): SlipLine => ({
  code, type, amount, isAdjustment,
});

test("adjustments and overtime are each counted once", () => {
  const lines = [
    line("CD1", "C", 36000),
    line("CD2", "C", 500),
    line("CD16", "C", 750),
    line("CD10", "D", 4000),
    line("CD5", "C", 1000, true),
    line("CD15", "D", 200, true),
  ];
  assert.deepEqual(otherAmounts(lines, 500), { earnings: 1750, deductions: 200 });
});

test("old runs, where pyd_comp holds the allowances, do not count them twice", () => {
  const lines = [line("CD1", "C", 15000), line("CD3", "C", 1500), line("CD5", "C", 200, true)];
  assert.deepEqual(otherAmounts(lines, 1500), { earnings: 200, deductions: 0 });
});

test("an adjustment filed under a computed component still counts", () => {
  const lines = [line("CD1", "C", 100, true), line("CD10", "D", 50, true), line("CD10", "D", 900)];
  assert.deepEqual(otherAmounts(lines, 0), { earnings: 100, deductions: 50 });
});

test("a payslip with no stored lines adds nothing", () => {
  assert.deepEqual(otherAmounts([], 1500), { earnings: 0, deductions: 0 });
});
