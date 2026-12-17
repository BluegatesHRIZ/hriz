/** Discrepancies and undecided requests for the employees in a payroll run. */

import { prisma } from "@/lib/db/prisma";
import { statusGroupToCodes } from "@/lib/requests/status";
import type { PayrollRunReview, PendingRequest, PendingRequestType } from "@/lib/types/payroll";
import { getAppWallClock } from "@/lib/utils/time";
import { PayrollRequestError } from "./adjustments";
import { paidLeaveByDate } from "./leave";
import { loadAttendance, loadLeave } from "./repository";
import { dayIssues } from "./review";

const ymd = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Reads only. Attendance is as of the last time the run was generated, which is
 * also what its payslips were computed from.
 */
export async function getRunReview(code: string): Promise<PayrollRunReview> {
  const header = await prisma.pay_header.findUnique({
    where: { pyh_code: code },
    select: { pyh_from: true, pyh_to: true },
  });
  if (!header) throw new PayrollRequestError("Payroll run not found", 404);
  if (!header.pyh_from || !header.pyh_to) return { issues: [], pending: [] };

  const details = await prisma.pay_details.findMany({
    where: { pyd_code: code },
    select: { pyd_emp: true },
  });
  const ids = details.flatMap((d) => (d.pyd_emp ? [d.pyd_emp] : []));
  if (ids.length === 0) return { issues: [], pending: [] };

  const from = ymd(header.pyh_from);
  const to = ymd(header.pyh_to);
  const [people, attendance, leave, pending] = await Promise.all([
    prisma.employee.findMany({
      where: { emp_id: { in: ids } },
      select: { emp_id: true, emp_last: true, emp_first: true },
    }),
    loadAttendance(from, to),
    loadLeave(from, to),
    loadPending(ids, header.pyh_from, header.pyh_to),
  ]);
  const nameBy = new Map(
    people.map((p) => [p.emp_id, [p.emp_last, p.emp_first].filter(Boolean).join(", ") || p.emp_id]),
  );
  const nameOf = (id: string) => nameBy.get(id) ?? id;
  const today = ymd(getAppWallClock());

  const issues = ids.flatMap((employee) => {
    const paid = paidLeaveByDate(leave.get(employee) ?? []);
    return (attendance.get(employee)?.days ?? []).flatMap((day) =>
      dayIssues(day, paid.get(day.date) ?? 0, today).map((i) => ({
        employee,
        name: nameOf(employee),
        ...i,
      })),
    );
  });

  const byNameThenDate = (a: { name: string; date: string }, b: { name: string; date: string }) =>
    a.name.localeCompare(b.name) || a.date.localeCompare(b.date);
  return {
    issues: issues.sort(byNameThenDate),
    pending: pending
      .map((p) => ({ ...p, name: nameOf(p.employee) }))
      .sort((a, b) =>
        byNameThenDate({ name: a.name, date: a.dates[0] }, { name: b.name, date: b.dates[0] }),
      ),
  };
}

/** Requests still waiting whose dates overlap the period. Loans carry no work dates. */
async function loadPending(
  ids: string[],
  from: Date,
  to: Date,
): Promise<Array<Omit<PendingRequest, "name">>> {
  const waiting = { in: statusGroupToCodes("pending") };
  const period = { gte: from, lte: to };

  const [leaveDays, coaDays, scheduleDays, overtime, undertime] = await Promise.all([
    prisma.leave_detail.findMany({
      where: { lea_ddate: period },
      select: { lea_dpk: true, lea_ddate: true },
    }),
    prisma.coa_detail.findMany({
      where: { coa_ddate: period },
      select: { coa_dpk: true, coa_ddate: true },
    }),
    prisma.schedadjust_detail.findMany({
      where: { sca_ddate: period },
      select: { sca_dpk: true, sca_ddate: true },
    }),
    prisma.overtime.findMany({
      where: { otm_emp: { in: ids }, otm_status: waiting, otm_date: period },
      select: { otm_id: true, otm_emp: true, otm_date: true },
    }),
    prisma.undertime.findMany({
      where: { utm_emp: { in: ids }, utm_status: waiting, utm_date: period },
      select: { utm_id: true, utm_emp: true, utm_date: true },
    }),
  ]);
  const leaveDates = datesById(leaveDays.map((d) => [d.lea_dpk, d.lea_ddate]));
  const coaDates = datesById(coaDays.map((d) => [d.coa_dpk, d.coa_ddate]));
  const scheduleDates = datesById(scheduleDays.map((d) => [d.sca_dpk, d.sca_ddate]));

  const [leaves, coas, schedules] = await Promise.all([
    prisma.leave_summary.findMany({
      where: { lea_sid: { in: [...leaveDates.keys()] }, lea_semp: { in: ids }, lea_sstatus: waiting },
      select: { lea_sid: true, lea_semp: true },
    }),
    prisma.coa_summary.findMany({
      where: { coa_sid: { in: [...coaDates.keys()] }, coa_semp: { in: ids }, coa_sstatus: waiting },
      select: { coa_sid: true, coa_semp: true },
    }),
    prisma.schedadjust_summary.findMany({
      where: {
        sca_sid: { in: [...scheduleDates.keys()] },
        sca_semp: { in: ids },
        sca_sstatus: waiting,
      },
      select: { sca_sid: true, sca_semp: true },
    }),
  ]);

  const item = (type: PendingRequestType, id: string, employee: string | null, dates: string[]) => ({
    id,
    type,
    employee: employee ?? "",
    dates,
  });
  const single = (d: Date | null) => (d ? [ymd(d)] : []);
  return [
    ...leaves.map((r) => item("leave", r.lea_sid, r.lea_semp, leaveDates.get(r.lea_sid) ?? [])),
    ...coas.map((r) =>
      item("attendance_change", r.coa_sid, r.coa_semp, coaDates.get(r.coa_sid) ?? []),
    ),
    ...schedules.map((r) =>
      item("schedule_change", r.sca_sid, r.sca_semp, scheduleDates.get(r.sca_sid) ?? []),
    ),
    ...overtime.map((r) => item("overtime", r.otm_id, r.otm_emp, single(r.otm_date))),
    ...undertime.map((r) => item("undertime", r.utm_id, r.utm_emp, single(r.utm_date))),
  ];
}

function datesById(rows: Array<[string | null, Date | null]>): Map<string, string[]> {
  const out = new Map<string, Set<string>>();
  for (const [id, date] of rows) {
    if (!id || !date) continue;
    out.set(id, (out.get(id) ?? new Set()).add(ymd(date)));
  }
  return new Map([...out].map(([id, dates]) => [id, [...dates].sort()]));
}
