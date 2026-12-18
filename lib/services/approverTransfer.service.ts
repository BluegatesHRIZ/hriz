import { prisma } from "@/lib/db/prisma";
import type { Prisma } from "../../src/generated/prisma/client";
import { approvalModuleLabel } from "@/lib/requests/approvalModules";
import { planTransfer, type PendingRow } from "@/lib/requests/approverTransfer";
import { ApprovalLevelError } from "@/lib/services/approvalLevels.service";
import type {
  ApproverTransferPreview,
  ApproverTransferResponse,
  CurrentApprover,
  TransferCandidate,
  TransferRequest,
} from "@/lib/types";

/*
 * Handing the requests waiting for one approver to someone else, for example
 * while they are away. Approval chains do not change: anything filed later
 * still goes to the original approver.
 */

/** Nobody has decided yet; approved, rejected and cancelled requests are history. */
const UNDECIDED = { fa_appstat: 0, fa_status: 0 } as const;

const fullName = (e: { emp_last: string | null; emp_first: string | null }) =>
  [e.emp_last, e.emp_first].filter(Boolean).join(", ") || null;

async function employeeNames(ids: Array<string | null>): Promise<Map<string, string | null>> {
  const wanted = [...new Set(ids.filter((id): id is string => !!id))];
  if (!wanted.length) return new Map();
  const rows = await prisma.employee.findMany({
    where: { emp_id: { in: wanted } },
    select: { emp_id: true, emp_last: true, emp_first: true },
  });
  return new Map(rows.map((r) => [r.emp_id, fullName(r)]));
}

/** Everyone with requests waiting for them, other than their own. */
export async function listCurrentApprovers(): Promise<CurrentApprover[]> {
  const pending = await prisma.forapproval.findMany({
    where: { ...UNDECIDED, fa_appvr: { not: null } },
    select: { fa_appvr: true, fa_emp: true },
  });
  const counts = new Map<string, number>();
  for (const p of pending) {
    if (p.fa_appvr && p.fa_appvr !== p.fa_emp) counts.set(p.fa_appvr, (counts.get(p.fa_appvr) ?? 0) + 1);
  }
  const names = await employeeNames([...counts.keys()]);
  return [...counts.entries()]
    .map(([id, n]) => ({ ApproverId: id, ApproverName: names.get(id) ?? null, Pending: n }))
    .sort((a, b) => (a.ApproverName ?? a.ApproverId).localeCompare(b.ApproverName ?? b.ApproverId));
}

/** Requests waiting for this approver at any level, other than their own. */
export async function countWaitingFor(approverId: string): Promise<number> {
  const rows = await prisma.forapproval.findMany({
    where: { ...UNDECIDED, fa_appvr: approverId },
    select: { fa_emp: true },
  });
  return rows.filter((r) => r.fa_emp !== approverId).length;
}

/** Active staff whose name or id matches, for picking who takes the requests. */
export async function searchTransferCandidates(
  search: string,
  exclude: string,
): Promise<TransferCandidate[]> {
  const text = search.trim();
  if (text.length < 2) return [];
  const rows = await prisma.employee.findMany({
    where: {
      emp_status: 1,
      emp_role: { not: "SUPERADMIN" },
      emp_id: { not: exclude },
      OR: [
        { emp_id: { contains: text } },
        { emp_last: { contains: text } },
        { emp_first: { contains: text } },
      ],
    },
    select: { emp_id: true, emp_last: true, emp_first: true },
    orderBy: [{ emp_last: "asc" }, { emp_first: "asc" }],
    take: 10,
  });
  return rows.map((r) => ({ EmpId: r.emp_id, EmpName: fullName(r) ?? r.emp_id }));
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

type Waiting = PendingRow & { fa_menu: string | null; fa_level: number | null };

async function loadPlan(
  db: Prisma.TransactionClient,
  fromId: string,
  toId: string,
  chosen?: Set<string>,
) {
  const pending: Waiting[] = await db.forapproval.findMany({
    where: { fa_appvr: fromId, ...UNDECIDED },
    orderBy: { fa_id: "asc" },
  });
  const taskIds = pending.map((p) => p.fa_taskid).filter((id): id is string => !!id);
  const taken = await db.forapproval.findMany({
    where: { fa_appvr: toId, fa_taskid: { in: taskIds } },
    select: { fa_taskid: true },
  });
  return planTransfer(fromId, toId, pending, new Set(taken.map((t) => t.fa_taskid ?? "")), chosen);
}

/** What a hand-over would move. Changes nothing. */
export async function previewApproverTransfer(
  fromId: string,
  toId: string,
): Promise<ApproverTransferPreview> {
  await checkPeople(fromId, toId);
  const plan = await loadPlan(prisma, fromId, toId);
  const names = await employeeNames(
    [...plan.move, ...plan.drop, ...plan.selfApproval].map((r) => r.fa_emp),
  );
  const describe = (r: Waiting, alreadyOn: boolean): TransferRequest => ({
    TaskId: r.fa_taskid!,
    Type: approvalModuleLabel(r.fa_menu),
    EmpId: r.fa_emp,
    EmpName: (r.fa_emp && names.get(r.fa_emp)) || r.fa_emp,
    Level: r.fa_level,
    AlreadyOn: alreadyOn,
  });
  const byName = (a: TransferRequest, b: TransferRequest) =>
    (a.EmpName ?? "").localeCompare(b.EmpName ?? "") || a.TaskId.localeCompare(b.TaskId);
  return {
    Requests: [
      ...plan.move.map((r) => describe(r, false)),
      ...plan.drop.map((r) => describe(r, true)),
    ].sort(byName),
    SelfRequests: plan.selfApproval.map((r) => describe(r, false)).sort(byName),
  };
}

/**
 * Hand the chosen waiting requests to another approver, all or nothing. The
 * plan is worked out again inside the transaction, so a request decided since
 * the preview keeps the approver who decided it.
 */
export async function transferApprover(
  fromId: string,
  toId: string,
  taskIds: string[],
): Promise<ApproverTransferResponse> {
  await checkPeople(fromId, toId);
  if (!taskIds.length) throw new ApprovalLevelError("Choose at least one request.", 400);

  const requests = await prisma.$transaction(
    async (tx) => {
      const plan = await loadPlan(tx, fromId, toId, new Set(taskIds));
      // UNDECIDED again: a request decided a moment ago keeps the approver who decided it.
      const moved = await tx.forapproval.updateMany({
        where: { fa_id: { in: plan.move.map((p) => p.fa_id) }, ...UNDECIDED },
        data: { fa_appvr: toId },
      });
      const dropped = await tx.forapproval.deleteMany({
        where: { fa_id: { in: plan.drop.map((p) => p.fa_id) }, ...UNDECIDED },
      });
      return moved.count + dropped.count;
    },
    { timeout: 30_000, maxWait: 10_000 },
  );

  if (!requests) {
    throw new ApprovalLevelError("None of these requests are waiting any more.", 409);
  }
  return { message: "Requests handed over", requests };
}
