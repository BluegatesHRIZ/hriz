import { approvalLevelId } from "@/lib/requests/approvalModules";

/*
 * Works out what handing one approver's work to another changes, without
 * touching the database, so the preview and the transfer can't disagree.
 */

export interface LevelRow {
  al_id: string;
  al_emp: string | null;
  al_menu: string | null;
  al_level: number | null;
}

export interface PendingRow {
  fa_id: number;
  fa_taskid: string | null;
  fa_emp: string | null;
}

export interface TransferPlan<L extends LevelRow, P extends PendingRow> {
  levels: {
    /** Rows that change hands, with the id they get (it contains the approver). */
    move: Array<{ row: L; newId: string }>;
    /** The new approver already covers these, so the old row just goes. */
    drop: L[];
  };
  pending: { move: P[]; drop: P[] };
  /** The new approver's own requests: moving them would make them self-approved. */
  selfApproval: { levels: L[]; pending: P[] };
}

/**
 * `levels` and `pending` are the old approver's rows; `taken` is what the new
 * approver already has (chain row ids, and the requests waiting for them).
 * Rows where the old approver approves themselves are not theirs to hand over:
 * that is how the N/A (approves own requests) setting is stored.
 */
export function planTransfer<L extends LevelRow, P extends PendingRow>(
  fromId: string,
  toId: string,
  levels: L[],
  pending: P[],
  taken: { levelIds: Set<string>; taskIds: Set<string> },
): TransferPlan<L, P> {
  const plan: TransferPlan<L, P> = {
    levels: { move: [], drop: [] },
    pending: { move: [], drop: [] },
    selfApproval: { levels: [], pending: [] },
  };

  for (const row of levels) {
    if (!row.al_emp || !row.al_menu || row.al_emp === fromId) continue;
    if (row.al_emp === toId) {
      plan.selfApproval.levels.push(row);
      continue;
    }
    const newId = approvalLevelId(row.al_menu, toId, row.al_emp);
    if (taken.levelIds.has(newId)) plan.levels.drop.push(row);
    else plan.levels.move.push({ row, newId });
  }

  for (const row of pending) {
    if (!row.fa_taskid || row.fa_emp === fromId) continue;
    if (row.fa_emp === toId) plan.selfApproval.pending.push(row);
    else if (taken.taskIds.has(row.fa_taskid)) plan.pending.drop.push(row);
    else plan.pending.move.push(row);
  }

  return plan;
}
