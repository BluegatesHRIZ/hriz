import { prisma } from "@/lib/db/prisma";
import type { Prisma } from "../../src/generated/prisma/client";
import { approvalModuleLabel } from "@/lib/requests/approvalModules";
import { planTransfer } from "@/lib/requests/approverTransfer";
import { ApprovalLevelError } from "@/lib/services/approvalLevels.service";
import type {
  ApproverTransferPreview,
  ApproverTransferResponse,
  CurrentApprover,
  TransferEmployee,
} from "@/lib/types";

/** Nobody has decided yet; approved, rejected and cancelled requests are history. */
const UNDECIDED = { fa_appstat: 0, fa_status: 0 } as const;

async function employeeNames(ids: Array<string | null>): Promise<Map<string, string | null>> {
  const wanted = [...new Set(ids.filter((id): id is string => !!id))];
  if (!wanted.length) return new Map();
  const rows = await prisma.employee.findMany({
    where: { emp_id: { in: wanted } },
    select: { emp_id: true, emp_last: true, emp_first: true },
  });
  return new Map(
    rows.map((r) => [r.emp_id, [r.emp_last, r.emp_first].filter(Boolean).join(", ") || null]),
  );
}

/** Everyone who approves for somebody else or has a request waiting for them. */
export async function listCurrentApprovers(): Promise<CurrentApprover[]> {
  const [levels, pending] = await Promise.all([
    prisma.approvallevels.findMany({
      where: { al_appvr: { not: null }, al_emp: { not: null } },
      select: { al_appvr: true, al_emp: true },
      distinct: ["al_appvr", "al_emp"],
    }),
    prisma.forapproval.findMany({
      where: { ...UNDECIDED, fa_appvr: { not: null } },
      select: { fa_appvr: true, fa_emp: true },
    }),
  ]);

  const counts = new Map<string, { employees: number; pending: number }>();
  const entry = (id: string) => {
    const found = counts.get(id) ?? { employees: 0, pending: 0 };
    counts.set(id, found);
    return found;
  };
  for (const l of levels) if (l.al_appvr && l.al_appvr !== l.al_emp) entry(l.al_appvr).employees++;
  for (const p of pending) if (p.fa_appvr && p.fa_appvr !== p.fa_emp) entry(p.fa_appvr).pending++;

  const names = await employeeNames([...counts.keys()]);
  return [...counts.entries()]
    .map(([id, c]) => ({
      ApproverId: id,
      ApproverName: names.get(id) ?? null,
      Employees: c.employees,
      Pending: c.pending,
    }))
    .sort((a, b) => (a.ApproverName ?? a.ApproverId).localeCompare(b.ApproverName ?? b.ApproverId));
}

/** The old approver may have left or been deleted; the new one must be active staff. */
async function checkPeople(fromId: string, toId: string): Promise<void> {
  if (fromId === toId) {
    throw new ApprovalLevelError("Choose two different people.", 400);
  }
  const to = await prisma.employee.findUnique({
    where: { emp_id: toId },
    select: { emp_status: true, emp_role: true },
  });
  if (!to) throw new ApprovalLevelError("New approver not found", 404);
  if (to.emp_status !== 1 || to.emp_role === "SUPERADMIN") {
    throw new ApprovalLevelError("The new approver must be an active employee.", 400);
  }
}

async function loadPlan(db: Prisma.TransactionClient, fromId: string, toId: string) {
  const levels = await db.approvallevels.findMany({ where: { al_appvr: fromId } });
  const pending = await db.forapproval.findMany({ where: { fa_appvr: fromId, ...UNDECIDED } });
  const takenLevels = await db.approvallevels.findMany({
    where: { al_appvr: toId },
    select: { al_id: true },
  });
  const taskIds = pending.map((p) => p.fa_taskid).filter((id): id is string => !!id);
  const takenTasks = await db.forapproval.findMany({
    where: { fa_appvr: toId, fa_taskid: { in: taskIds } },
    select: { fa_taskid: true },
  });
  return planTransfer(fromId, toId, levels, pending, {
    levelIds: new Set(takenLevels.map((l) => l.al_id)),
    taskIds: new Set(takenTasks.map((t) => t.fa_taskid ?? "")),
  });
}

/** What a transfer would change. Changes nothing. */
export async function previewApproverTransfer(
  fromId: string,
  toId: string,
): Promise<ApproverTransferPreview> {
  await checkPeople(fromId, toId);
  const plan = await loadPlan(prisma, fromId, toId);

  const requests = [...plan.pending.move, ...plan.pending.drop];
  const rows = [
    ...plan.levels.move.map((m) => ({ row: m.row, moves: true })),
    ...plan.levels.drop.map((row) => ({ row, moves: false })),
  ];
  const names = await employeeNames([
    ...rows.map((r) => r.row.al_emp),
    ...requests.map((r) => r.fa_emp),
  ]);

  const employees = new Map<string, TransferEmployee>();
  for (const { row, moves } of rows) {
    const id = row.al_emp!;
    const employee = employees.get(id) ?? {
      EmpId: id,
      EmpName: names.get(id) ?? null,
      Levels: [],
      AlreadyCovered: true,
    };
    const level = row.al_level ?? 1;
    if (!employee.Levels.includes(level)) employee.Levels.push(level);
    if (moves) employee.AlreadyCovered = false;
    employees.set(id, employee);
  }

  return {
    Employees: [...employees.values()]
      .map((e) => ({ ...e, Levels: e.Levels.sort((a, b) => a - b) }))
      .sort((a, b) => (a.EmpName ?? a.EmpId).localeCompare(b.EmpName ?? b.EmpId)),
    Requests: requests.map((r) => ({
      TaskId: r.fa_taskid!,
      Type: approvalModuleLabel(r.fa_menu),
      EmpName: (r.fa_emp && names.get(r.fa_emp)) || r.fa_emp,
    })),
    WouldSelfApprove: plan.selfApproval.levels.length > 0,
    SelfRequests: plan.selfApproval.pending.length,
  };
}

/**
 * Hand one approver's chains and undecided requests to another, all or nothing.
 * The plan is worked out again inside the transaction, so requests filed or
 * decided since the preview are handled. Past decisions keep their approver.
 */
export async function transferApprover(
  fromId: string,
  toId: string,
): Promise<ApproverTransferResponse> {
  await checkPeople(fromId, toId);

  const result = await prisma.$transaction(
    async (tx) => {
      const plan = await loadPlan(tx, fromId, toId);
      const { move, drop } = plan.levels;

      await tx.approvallevels.deleteMany({
        where: { al_id: { in: [...move.map((m) => m.row.al_id), ...drop.map((l) => l.al_id)] } },
      });
      if (move.length) {
        await tx.approvallevels.createMany({
          data: move.map(({ row, newId }) => ({
            al_id: newId,
            al_appvr: toId,
            al_emp: row.al_emp,
            al_menu: row.al_menu,
            al_level: row.al_level,
            al_stat: row.al_stat,
          })),
        });
      }
      // UNDECIDED again: a request decided a moment ago keeps the approver who decided it.
      const moved = await tx.forapproval.updateMany({
        where: { fa_id: { in: plan.pending.move.map((p) => p.fa_id) }, ...UNDECIDED },
        data: { fa_appvr: toId },
      });
      const dropped = await tx.forapproval.deleteMany({
        where: { fa_id: { in: plan.pending.drop.map((p) => p.fa_id) }, ...UNDECIDED },
      });

      return {
        employees: new Set([...move.map((m) => m.row.al_emp), ...drop.map((l) => l.al_emp)]).size,
        requests: moved.count + dropped.count,
      };
    },
    { timeout: 30_000, maxWait: 10_000 },
  );

  if (!result.employees && !result.requests) {
    throw new ApprovalLevelError("There is nothing to transfer between these two people.", 409);
  }
  return { message: "Approvals transferred", ...result };
}
