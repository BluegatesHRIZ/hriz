import { getAppWallClock } from "@/lib/utils/time";

/*
 * Face scanner punches. As everywhere in attendance, a Date here holds the
 * Philippine wall clock in its UTC components (see getAppWallClock).
 */

const MINUTE = 60_000;
const DAY = 86_400_000;

/** Scans this close together are one visit to the scanner, not an in and an out. */
const SAME_VISIT = 5 * MINUTE;

function wallClock(y: number, mo: number, d: number, h: number, mi: number, s: number): Date | null {
  const date = new Date(Date.UTC(y, mo - 1, d, h, mi, s));
  const valid =
    date.getUTCMonth() === mo - 1 && date.getUTCDate() === d && h < 24 && mi < 60 && s < 60;
  return valid ? date : null;
}

/**
 * When a scan happened, from the date and time fields a scanner sends:
 * a Unix timestamp, an ISO instant, a full "YYYY-MM-DD HH:MM:SS", or a date
 * ("YYYY-MM-DD" or "YYYYMMDD") with a time ("HH:MM[:SS]" or "HHMMSS"). Times
 * without an offset are the scanner's own clock, taken as Philippine time.
 * Null when the fields do not add up to a date and time.
 */
export function parseScanTime(
  date: string | number | null | undefined,
  time: string | number | null | undefined,
): Date | null {
  const t = String(time ?? "").trim();
  const d = String(date ?? "").trim();

  for (const value of [t, d]) {
    // Unix time: 10 digits in seconds, 13 in milliseconds.
    if (/^(\d{10}|\d{13})$/.test(value)) {
      return getAppWallClock(new Date(Number(value) * (value.length === 10 ? 1000 : 1)));
    }
    if (/^\d{4}-\d{2}-\d{2}T.*(Z|[+-]\d{2}:?\d{2})$/.test(value)) {
      const instant = new Date(value);
      // A date field at midnight only carries the day; the time field has the rest.
      if (Number.isNaN(instant.getTime()) || (value === d && t)) continue;
      return getAppWallClock(instant);
    }
  }

  const full = /^(\d{4})[-/]?(\d{2})[-/]?(\d{2})[T ]+(\d{2}):?(\d{2}):?(\d{2})?/;
  const whole = full.exec(t) ?? (t ? null : full.exec(d));
  if (whole) {
    const [, y, mo, day, h, mi, s] = whole;
    return wallClock(+y, +mo, +day, +h, +mi, +(s ?? 0));
  }

  const day = /^(\d{4})[-/]?(\d{2})[-/]?(\d{2})/.exec(d);
  const clock = /^(\d{2}):?(\d{2}):?(\d{2})?(?:\.\d+)?$/.exec(t);
  if (!day || !clock) return null;
  return wallClock(+day[1], +day[2], +day[3], +clock[1], +clock[2], +(clock[3] ?? 0));
}

/** A time of day placed on the date of `day`. */
function onDay(day: Date, time: Date): number {
  return Math.floor(day.getTime() / DAY) * DAY + (time.getTime() % DAY);
}

export interface PriorScan {
  /** Workday the punch was filed under, at midnight. */
  workday: Date;
  at: Date;
  type: string;
}

export interface ScanShift {
  schIn: Date | null;
  schOut: Date | null;
}

/**
 * The workday and direction of a scan. Scanners only say who and when, so the
 * first scan of a workday is the IN and later ones are OUTs; attendance keeps
 * the last OUT. A repeat within a few minutes keeps the direction of the scan
 * before it, so scanning twice on arrival does not clock anyone out.
 *
 * A scan after midnight belongs to yesterday while yesterday's night shift is
 * still the closer one: up to halfway between its end and today's start.
 */
export function classifyScan(
  at: Date,
  prior: PriorScan[],
  yesterday: ScanShift | null,
  today: ScanShift | null,
): { workday: Date; type: "I" | "O" } {
  const todayDate = new Date(Math.floor(at.getTime() / DAY) * DAY);
  const yesterdayDate = new Date(todayDate.getTime() - DAY);
  const on = (workday: Date) =>
    prior.filter((p) => p.workday.getTime() === workday.getTime() && p.at <= at);

  let workday = todayDate;
  if (yesterday?.schIn && yesterday.schOut) {
    const isNightShift = onDay(todayDate, yesterday.schOut) <= onDay(todayDate, yesterday.schIn);
    const shiftEnd = onDay(todayDate, yesterday.schOut);
    const nextStart = onDay(todayDate, today?.schIn ?? yesterday.schIn);
    if (
      isNightShift &&
      at.getTime() < (shiftEnd + nextStart) / 2 &&
      on(yesterdayDate).some((p) => p.type === "I")
    ) {
      workday = yesterdayDate;
    }
  }

  const last = on(workday).sort((a, b) => b.at.getTime() - a.at.getTime())[0];
  if (!last) return { workday, type: "I" };
  if (at.getTime() - last.at.getTime() <= SAME_VISIT) {
    return { workday, type: last.type === "I" ? "I" : "O" };
  }
  return { workday, type: "O" };
}
