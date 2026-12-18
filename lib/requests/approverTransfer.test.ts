import { test } from "node:test";
import assert from "node:assert/strict";
import { planTransfer } from "./approverTransfer";

const request = (fa_id: number, fa_taskid: string, fa_emp: string) => ({ fa_id, fa_taskid, fa_emp });
const ids = (rows: Array<{ fa_id: number }>) => rows.map((r) => r.fa_id);

test("waiting requests move to the new approver", () => {
  const plan = planTransfer("OLD", "NEW", [request(1, "LEA-1", "E1"), request(2, "COA-1", "E2")], new Set());
  assert.deepEqual(ids(plan.move), [1, 2]);
});

test("where the new approver is already on a request, the old entry goes and nothing is doubled", () => {
  const plan = planTransfer("OLD", "NEW", [request(1, "LEA-1", "E1"), request(2, "COA-1", "E1")], new Set(["LEA-1"]));
  assert.deepEqual(ids(plan.drop), [1]);
  assert.deepEqual(ids(plan.move), [2]);
});

test("the new approver never ends up approving their own request", () => {
  const plan = planTransfer("OLD", "NEW", [request(1, "LEA-1", "NEW")], new Set());
  assert.deepEqual(ids(plan.selfApproval), [1]);
  assert.equal(plan.move.length + plan.drop.length, 0);
});

test("the old approver's own requests stay theirs", () => {
  const plan = planTransfer("OLD", "NEW", [request(1, "LEA-1", "OLD")], new Set());
  assert.equal(plan.move.length + plan.drop.length + plan.selfApproval.length, 0);
});

test("only the chosen requests move", () => {
  const rows = [request(1, "LEA-1", "E1"), request(2, "COA-1", "E2"), request(3, "LEA-1", "E1")];
  const plan = planTransfer("OLD", "NEW", rows, new Set(), new Set(["LEA-1"]));
  assert.deepEqual(ids(plan.move), [1, 3]);
});
