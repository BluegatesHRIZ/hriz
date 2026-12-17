/** Payroll run review and adjustment file types. */

/** Why a day costs the employee pay, or needs a second look before posting. */
export type AttendanceIssueType = "absent" | "missing_log" | "late" | "undertime";

export interface AttendanceIssue {
  employee: string;
  name: string;
  /** YYYY-MM-DD */
  date: string;
  type: AttendanceIssueType;
  /** Plain words, e.g. "12 minutes late". */
  detail: string;
}

export type PendingRequestType =
  | "leave"
  | "attendance_change"
  | "overtime"
  | "undertime"
  | "schedule_change";

/** A request still waiting for a decision whose dates fall inside the run. */
export interface PendingRequest {
  id: string;
  employee: string;
  name: string;
  type: PendingRequestType;
  /** Dates inside the run's period, YYYY-MM-DD, oldest first. */
  dates: string[];
}

/** GET /api/payroll/runs/{code}/review */
export interface PayrollRunReview {
  issues: AttendanceIssue[];
  pending: PendingRequest[];
}

/** One adjustment line, as keyed in or read from the Excel file. */
export interface AdjustmentLine {
  code: string;
  /** Component name, e.g. "Commission". */
  label: string;
  type: "C" | "D";
  description: string;
  amount: number;
}

export interface AdjustmentFileError {
  /** Row number as Excel shows it. */
  row: number;
  message: string;
}

/** What the file would change for one employee. */
export interface AdjustmentFileChange {
  employee: string;
  name: string;
  before: AdjustmentLine[];
  after: AdjustmentLine[];
}

/** POST /api/payroll/runs/{code}/adjustments */
export interface AdjustmentFileResult {
  /** False for a preview, or when a row has an error. */
  saved: boolean;
  errors: AdjustmentFileError[];
  /** Employees whose adjustments differ from what is saved now. */
  changes: AdjustmentFileChange[];
  /** Employees with filled rows that already match. */
  unchanged: number;
}
