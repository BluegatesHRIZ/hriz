/**
 * Days in a payroll run that cost pay or look incomplete.
 *
 * Follows `quantifyDeductions`, so the list explains the same absences, lates
 * and undertime the payslip deducts.
 */

import type { AttendanceDay } from "./deductions";
import type { AttendanceIssueType } from "@/lib/types/payroll";

export interface DayIssue {
  date: string;
  type: AttendanceIssueType;
  detail: string;
}

const minutes = (n: number) => `${n} minute${n === 1 ? "" : "s"}`;

/**
 * @param day       one `attendance` row
 * @param paidLeave fraction of the day covered by approved paid leave
 * @param today     YYYY-MM-DD; later days count as absent on the payslip, so
 *                  they are listed but say why
 */
export function dayIssues(day: AttendanceDay, paidLeave: number, today: string): DayIssue[] {
  if (!day.scheduled || day.restDay) return [];

  if (day.hasPunch) {
    const out: DayIssue[] = [];
    if (day.lateMinutes > 0) {
      out.push({ date: day.date, type: "late", detail: `${minutes(day.lateMinutes)} late` });
    }
    if (day.undertimeMinutes > 0) {
      out.push({
        date: day.date,
        type: "undertime",
        detail: `Left ${minutes(day.undertimeMinutes)} early`,
      });
    }
    return out;
  }

  const unpaid = day.holiday === "N" ? 1 - Math.min(Math.max(paidLeave, 0), 1) : 0;

  // One log on its own is not a worked day, so payroll counts it as an absence
  // (or as an unworked holiday). Either way someone should look at it.
  if (day.hasIn || day.hasOut) {
    const missing = day.hasIn ? "No time out" : "No time in";
    return [
      {
        date: day.date,
        type: "missing_log",
        detail: unpaid > 0 ? `${missing}, counted as absent` : missing,
      },
    ];
  }

  if (unpaid <= 0) return [];
  if (day.date > today) {
    return [{ date: day.date, type: "absent", detail: "Not reached yet, counted as absent" }];
  }
  return [
    {
      date: day.date,
      type: "absent",
      detail: unpaid < 1 ? "Half day absent" : "Absent",
    },
  ];
}
