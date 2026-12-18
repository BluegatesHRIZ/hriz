/**
 * Approval chain types (the `approvallevels` table).
 *
 * An approver approves every request type. The table still stores one row per
 * request type (al_menu M1 to M6) because request routing looks rows up by
 * type, so the API adds and removes all six together.
 */

export interface ChainApprover {
  ApproverId: string;
  /** "Last, First", null when the employee no longer exists. */
  ApproverName: string | null;
  /**
   * False when this approver is set for only some request types at this level
   * (older data). Adding them again fills in the rest.
   */
  CoversAllTypes: boolean;
  /** Request types missing at this level, as readable labels. */
  MissingTypes: string[];
}

export interface ChainLevel {
  /** 1 is asked first. */
  Level: number;
  Approvers: ChainApprover[];
}

/** GET /api/employee/{id}/approval-levels */
export interface ApprovalChain {
  EmpId: string;
  Levels: ChainLevel[];
  /**
   * True when the employee's only approver is themselves (N/A), e.g. a CEO:
   * their requests come back to them to approve.
   */
  SelfApproved: boolean;
}

/** PUT /api/employee/{id}/approval-levels/self */
export interface SetSelfApprovalResponse {
  message: string;
}

/** POST /api/employee/{id}/approval-levels */
export interface AddApproverRequest {
  ApproverId: string;
  Level: number;
}

export interface AddApproverResponse {
  message: string;
  /** Request types newly covered (0 when the approver was already fully set). */
  addedTypes: number;
}

/** DELETE /api/employee/{id}/approval-levels?approver=...&level=... */
export interface RemoveApproverResponse {
  message: string;
}

/** GET /api/admin/approver-transfer: people with requests waiting for them. */
export interface CurrentApprover {
  ApproverId: string;
  /** "Last, First", null when the employee no longer exists. */
  ApproverName: string | null;
  /** Requests waiting for their decision, not counting their own. */
  Pending: number;
}

/** A request waiting for the approver who hands it over. */
export interface TransferRequest {
  TaskId: string;
  /** Request type, e.g. "Leave". */
  Type: string;
  EmpId: string | null;
  EmpName: string | null;
  /** The approver's level on this request; 1 is asked first. */
  Level: number | null;
  /** The new approver is already on this request, so it simply leaves the old approver's list. */
  AlreadyOn: boolean;
}

/** Preview of a hand-over: GET /api/admin/approver-transfer?from=&to= or /api/approval/transfer?to= */
export interface ApproverTransferPreview {
  Requests: TransferRequest[];
  /** The new approver's own requests, which stay with the old approver. */
  SelfRequests: TransferRequest[];
}

/** POST /api/admin/approver-transfer */
export interface ApproverTransferRequest {
  From: string;
  To: string;
  /** The requests to hand over, as ticked in the preview. */
  TaskIds: string[];
}

/** POST /api/approval/transfer: the signed-in approver hands over their own requests. */
export interface MyTransferRequest {
  To: string;
  TaskIds: string[];
}

export interface ApproverTransferResponse {
  message: string;
  /** Requests that left the old approver's list. */
  requests: number;
}

/** GET /api/approval/transfer: how many requests wait for the signed-in approver, at any level. */
export interface MyWaitingCount {
  Pending: number;
}

/** GET /api/approval/transfer?search=: who requests can be handed to. */
export interface TransferCandidate {
  EmpId: string;
  EmpName: string;
}
