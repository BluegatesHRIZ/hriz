import { test } from "node:test";
import assert from "node:assert/strict";
import { planTransfer } from "./approverTransfer";

const level = (al_emp: string, al_menu = "M1", al_level = 1) => ({
  al_id: `${al_menu}OLD${al_emp}`,
  al_emp,
  al_menu,
  al_level,
});
const request = (fa_id: number, fa_taskid: string, fa_emp: string) => ({ fa_id, fa_taskid, fa_emp });
const none = { levelIds: new Set<string>(), taskIds: new Set<string>() };

test("rows move to the new approver under a new id", () => {
  const plan = planTransfer("OLD", "NEW", [level("E1"), level("E1", "M2", 2)], [request(1, "LEA-1", "E1")], none);
  assert.deepEqual(plan.levels.move.map((m) => m.newId), ["M1NEWE1", "M2NEWE1"]);
  assert.deepEqual(plan.pending.move.map((p) => p.fa_id), [1]);
});

test("where the new approver is already in, the old row goes and nothing is doubled", () => {
  const plan = planTransfer("OLD", "NEW", [level("E1"), level("E1", "M2")], [request(1, "LEA-1", "E1"), request(2, "COA-1", "E1")], {
    levelIds: new Set(["M1NEWE1"]),
    taskIds: new Set(["LEA-1"]),
  });
  assert.deepEqual(plan.levels.drop.map((l) => l.al_menu), ["M1"]);
  assert.deepEqual(plan.levels.move.map((m) => m.newId), ["M2NEWE1"]);
  assert.deepEqual(plan.pending.drop.map((p) => p.fa_id), [1]);
  assert.deepEqual(plan.pending.move.map((p) => p.fa_id), [2]);
});

test("the new approver never ends up approving themselves", () => {
  const plan = planTransfer("OLD", "NEW", [level("NEW")], [request(1, "LEA-1", "NEW")], none);
  assert.equal(plan.selfApproval.levels.length, 1);
  assert.equal(plan.selfApproval.pending.length, 1);
  assert.equal(plan.levels.move.length + plan.levels.drop.length, 0);
  assert.equal(plan.pending.move.length + plan.pending.drop.length, 0);
});

test("the old approver's own N/A setting stays theirs", () => {
  const plan = planTransfer("OLD", "NEW", [level("OLD")], [request(1, "LEA-1", "OLD")], none);
  assert.deepEqual(plan, {
    levels: { move: [], drop: [] },
    pending: { move: [], drop: [] },
    selfApproval: { levels: [], pending: [] },
  });
});
