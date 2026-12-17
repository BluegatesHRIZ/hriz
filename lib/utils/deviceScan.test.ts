import { test } from "node:test";
import assert from "node:assert/strict";
import { classifyScan, parseScanTime, type PriorScan, type ScanShift } from "./deviceScan";

const at = (s: string) => new Date(`${s}Z`);
const iso = (d: Date | null) => d?.toISOString().slice(0, 19) ?? null;
const shift = (i: string, o: string): ScanShift => ({
  schIn: at(`1970-01-01T${i}:00`),
  schOut: at(`1970-01-01T${o}:00`),
});

/** Run scans through in order, the way they are recorded. */
function run(scans: string[], yesterday: ScanShift | null, today: ScanShift | null) {
  const prior: PriorScan[] = [];
  for (const s of scans) {
    const { workday, type } = classifyScan(at(s), prior, yesterday, today);
    prior.push({ workday, at: at(s), type });
  }
  return prior.map((p) => `${p.type} ${iso(p.workday)?.slice(0, 10)}`);
}

test("parseScanTime: every field shape gives Philippine time", () => {
  const expected = "2026-12-15T08:10:05";
  const instant = Date.UTC(2026, 11, 15, 0, 10, 5);
  assert.equal(iso(parseScanTime(null, instant)), expected);
  assert.equal(iso(parseScanTime(null, String(instant / 1000))), expected);
  assert.equal(iso(parseScanTime(null, "2026-12-15T00:10:05.000Z")), expected);
  assert.equal(iso(parseScanTime("2026-12-15", "08:10:05")), expected);
  assert.equal(iso(parseScanTime("20261215", "081005")), expected);
  assert.equal(iso(parseScanTime("2026-12-15T00:00:00Z", "08:10:05")), expected);
  assert.equal(iso(parseScanTime(null, "2026-12-15 08:10:05")), expected);
  assert.equal(iso(parseScanTime("2026-12-15 08:10:05", null)), expected);
});

test("parseScanTime: nothing is guessed from incomplete or impossible fields", () => {
  for (const [d, t] of [[null, null], ["2026-12-15", null], [null, "08:10:05"], ["2026-12-15", "25:00:00"], ["2026-02-31", "08:00:00"], ["junk", "junk"]]) {
    assert.equal(parseScanTime(d, t), null, `${d} ${t}`);
  }
});

test("day shift: first scan in, later scans out", () => {
  const day = shift("08:00", "17:00");
  assert.deepEqual(
    run(["2026-12-15T08:10:00", "2026-12-15T12:00:00", "2026-12-15T17:05:00"], day, day),
    ["I 2026-12-15", "O 2026-12-15", "O 2026-12-15"],
  );
});

test("a second scan on arrival stays an in", () => {
  const day = shift("08:00", "17:00");
  assert.deepEqual(
    run(["2026-12-15T07:58:00", "2026-12-15T07:58:20", "2026-12-15T17:00:00", "2026-12-15T17:01:00"], day, day),
    ["I 2026-12-15", "I 2026-12-15", "O 2026-12-15", "O 2026-12-15"],
  );
});

test("night shift: the morning scan closes yesterday, the evening one opens today", () => {
  const night = shift("20:00", "05:00");
  assert.deepEqual(
    run(["2026-12-15T19:55:00", "2026-12-16T05:10:00", "2026-12-16T19:50:00"], night, night),
    ["I 2026-12-15", "O 2026-12-15", "I 2026-12-16"],
  );
});

test("night shift to day shift, and a morning with no scan the evening before", () => {
  const night = shift("17:00", "02:00");
  const day = shift("08:00", "17:00");
  assert.deepEqual(run(["2026-12-15T17:00:00", "2026-12-16T02:30:00"], night, day), ["I 2026-12-15", "O 2026-12-15"]);
  assert.deepEqual(run(["2026-12-16T07:55:00"], night, day), ["I 2026-12-16"]);
});

test("no schedule: the calendar day decides", () => {
  assert.deepEqual(run(["2026-12-15T08:00:00", "2026-12-16T08:00:00"], null, null), ["I 2026-12-15", "I 2026-12-16"]);
});
