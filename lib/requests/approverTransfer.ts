/*
 * Works out which waiting requests move when one approver hands them to
 * another, without touching the database, so the preview and the transfer
 * can't disagree.
 *
 * Only requests already waiting move. Approval chains are left alone, so
 * anything filed later still goes to the original approver.
 */

export interface PendingRow {
  fa_id: number;
  fa_taskid: string | null;
  fa_emp: string | null;
}

export interface TransferPlan<P extends PendingRow> {
  /** These go to the new approver. */
  move: P[];
  /** The new approver is already on these requests, so the old entry just goes. */
  drop: P[];
  /** The new approver's own requests: moving them would make them self-approved. */
  selfApproval: P[];
}

/**
 * `pending` is what waits for the old approver; `takenTaskIds` are requests the
 * new approver is already on. `chosen` limits the transfer to those requests;
 * leave it out to take them all. A request filed by the old approver is theirs
 * to approve only under the N/A (approves own requests) setting, so it stays.
 */
export function planTransfer<P extends PendingRow>(
  fromId: string,
  toId: string,
  pending: P[],
  takenTaskIds: Set<string>,
  chosen?: Set<string>,
): TransferPlan<P> {
  const plan: TransferPlan<P> = { move: [], drop: [], selfApproval: [] };
  for (const row of pending) {
    if (!row.fa_taskid || row.fa_emp === fromId) continue;
    if (chosen && !chosen.has(row.fa_taskid)) continue;
    if (row.fa_emp === toId) plan.selfApproval.push(row);
    else if (takenTaskIds.has(row.fa_taskid)) plan.drop.push(row);
    else plan.move.push(row);
  }
  return plan;
}
