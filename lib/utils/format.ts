/**
 * Display formatters shared across the app, so every screen shows dates and
 * money the same way: dates as "Dec. 15, 2026", amounts as 1,500.00.
 */

type DateInput = Date | string | number | null | undefined;

/** Abbreviated months. May is already whole, so it takes no period. */
const MONTHS = [
  "Jan.", "Feb.", "Mar.", "Apr.", "May", "Jun.",
  "Jul.", "Aug.", "Sep.", "Oct.", "Nov.", "Dec.",
] as const;

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

/**
 * A calendar date with no time: "2026-12-15", or the midnight a MySQL DATE
 * column serializes to. Read as written, so no timezone can shift the day.
 */
const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})(?:[T ]00:00:00(?:\.0+)?Z?)?$/;

/** The value as a Date whose local parts are the day to show; null when unusable. */
function toLocalDate(value: DateInput): Date | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "string") {
    const m = DATE_ONLY.exec(value.trim());
    if (m) {
      const [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])];
      const date = new Date(year, month - 1, day);
      return date.getMonth() === month - 1 && date.getDate() === day ? date : null;
    }
  }
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** `Dec. 15, 2026`; `fallback` for null, empty or unparseable input. */
export function formatDate(value: DateInput, fallback = "-"): string {
  const d = toLocalDate(value);
  return d ? `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}` : fallback;
}

/** `Dec. 15`, where the year is already clear from context. */
export function formatMonthDay(value: DateInput, fallback = "-"): string {
  const d = toLocalDate(value);
  return d ? `${MONTHS[d.getMonth()]} ${d.getDate()}` : fallback;
}

/** `Tue, Dec. 15`, for schedule columns and prompts. */
export function formatWeekdayDate(value: DateInput, fallback = "-"): string {
  const d = toLocalDate(value);
  return d ? `${WEEKDAYS[d.getDay()]}, ${formatMonthDay(d)}` : fallback;
}

/** `Dec. 15, 2026 3:04 PM`. */
export function formatDateTime(value: DateInput, fallback = "-"): string {
  const d = toLocalDate(value);
  if (!d) return fallback;
  const hours = d.getHours();
  const minutes = String(d.getMinutes()).padStart(2, "0");
  return `${formatDate(d)} ${hours % 12 || 12}:${minutes} ${hours < 12 ? "AM" : "PM"}`;
}

/** `1,500.00`; `fallback` for null or non-finite input. */
export function formatAmount(
  value: number | null | undefined,
  fallback = "-",
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return fallback;
  }
  return value.toLocaleString("en-PH", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}
