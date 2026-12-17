import test from "node:test";
import assert from "node:assert/strict";

import { dayIssues } from "./review";
import { quantifyDeductions, type AttendanceDay } from "./deductions";

const day = (over: Partial<AttendanceDay> = {}): AttendanceDay => ({
  date: "2026-12-01", scheduled: true, restDay: false, holiday: "N", hasPunch: false,
  hasIn: false, hasOut: false, lateMinutes: 0, undertimeMinutes: 0, ...over,
});
const types = (d: AttendanceDay, leave = 0) => dayIssues(d, leave, "2026-12-17").map((i) => i.type);

test("a scheduled day with no logs is an absence unless paid leave covers it", () => {
  assert.deepEqual(types(day()), ["absent"]);
  assert.deepEqual(types(day(), 1), []);
  assert.equal(dayIssues(day(), 0.5, "2026-12-17")[0].detail, "Half day absent");
});

test("rest days, unscheduled days and holidays are not absences", () => {
  assert.deepEqual(types(day({ restDay: true })), []);
  assert.deepEqual(types(day({ scheduled: false })), []);
  assert.deepEqual(types(day({ holiday: "Y2" })), []);
});

test("a single log is a missing log, and says payroll counts it as absent", () => {
  const [issue] = dayIssues(day({ hasIn: true }), 0, "2026-12-17");
  assert.equal(issue.type, "missing_log");
  assert.equal(issue.detail, "No time out, counted as absent");
  assert.equal(dayIssues(day({ hasOut: true, holiday: "Y1" }), 0, "2026-12-17")[0].detail, "No time in");
});

test("a worked day lists late and undertime separately", () => {
  const d = day({ hasPunch: true, hasIn: true, hasOut: true, lateMinutes: 1, undertimeMinutes: 30 });
  assert.deepEqual(dayIssues(d, 0, "2026-12-17").map((i) => i.detail), ["1 minute late", "Left 30 minutes early"]);
});

test("a day after today is flagged as not reached yet", () => {
  assert.match(dayIssues(day({ date: "2026-12-18" }), 0, "2026-12-17")[0].detail, /Not reached yet/);
});

test("the list agrees with the days payroll deducts", () => {
  const days = [
    day(), day({ hasIn: true }), day({ restDay: true }), day({ holiday: "Y1" }),
    day({ hasPunch: true, hasIn: true, hasOut: true, lateMinutes: 12 }),
  ];
  const q = quantifyDeductions(days);
  const issues = days.flatMap((d) => dayIssues(d, 0, "2026-12-17"));
  assert.equal(q.absentDays, issues.filter((i) => i.detail.toLowerCase().includes("absent")).length);
  assert.equal(q.lateMinutes, 12);
});
