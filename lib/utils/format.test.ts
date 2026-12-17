import { test } from "node:test";
import assert from "node:assert/strict";
import { formatDate, formatDateTime, formatMonthDay, formatWeekdayDate } from "./format";

test("formatDate: month, day, year with no ordinal", () => {
  assert.equal(formatDate("2026-12-15"), "Dec. 15, 2026");
  assert.equal(formatDate("2026-09-01"), "Sep. 1, 2026");
  assert.equal(formatDate("2026-05-03"), "May 3, 2026");
});

test("formatDate: a date with no time never moves to another day", () => {
  for (const v of ["2026-01-01", "2026-01-01T00:00:00", "2026-01-01T00:00:00.000Z", "2026-01-01 00:00:00"]) {
    assert.equal(formatDate(v), "Jan. 1, 2026", v);
  }
});

test("formatDate: fallback for missing and impossible dates", () => {
  assert.equal(formatDate(null), "-");
  assert.equal(formatDate("", ""), "");
  assert.equal(formatDate("2026-02-31", "?"), "?");
  assert.equal(formatDate("not a date", "?"), "?");
});

test("shorter and longer forms", () => {
  assert.equal(formatMonthDay("2026-12-15"), "Dec. 15");
  assert.equal(formatWeekdayDate("2026-12-15"), "Tue, Dec. 15");
  assert.equal(formatDateTime(new Date(2026, 11, 15, 0, 5)), "Dec. 15, 2026 12:05 AM");
  assert.equal(formatDateTime(new Date(2026, 11, 15, 15, 4)), "Dec. 15, 2026 3:04 PM");
});
