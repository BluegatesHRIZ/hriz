/**
 * The adjustments Excel file: build it, read it back, check every row.
 *
 * No database access here, so the checks can be tested on their own.
 */

import ExcelJS from "exceljs";
import type {
  AdjustmentFileChange,
  AdjustmentFileError,
  AdjustmentLine,
} from "@/lib/types/payroll";

export interface FileComponent {
  code: string;
  label: string;
  type: "C" | "D";
}

/** One employee in the run, with the adjustments saved now. */
export interface FileEmployee {
  id: string;
  name: string;
  branch: string | null;
  adjustments: AdjustmentLine[];
}

export interface FileRow {
  /** Row number as Excel shows it. */
  row: number;
  employee: string;
  component: string;
  description: string;
  /** Text when the cell could not be read as a number, null when empty. */
  amount: number | string | null;
}

export interface ParsedFile {
  /** Run the file was downloaded from, when the cell survived editing. */
  run: string | null;
  rows: FileRow[];
}

export const MAX_FILE_BYTES = 2 * 1024 * 1024;
const MAX_ROWS = 5000;
const MAX_DESCRIPTION = 100;

const HEADERS = ["Employee ID", "Name", "Branch Code", "Component", "Description", "Amount"];
const SHEET = "Adjustments";
const LIST_SHEET = "Components";

const optionLabel = (c: FileComponent) => `${c.code} - ${c.label}`;

/** A file that cannot be read at all, as opposed to one with bad rows. */
export class AdjustmentFileFormatError extends Error {}

export async function buildAdjustmentFile(
  run: string,
  employees: FileEmployee[],
  components: FileComponent[],
): Promise<ArrayBuffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(SHEET, { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = [
    { width: 14 }, { width: 30 }, { width: 14 }, { width: 28 }, { width: 36 }, { width: 14 },
  ];
  ws.getRow(1).values = HEADERS;
  ws.getRow(1).font = { bold: true };

  for (const e of employees) {
    const lines = e.adjustments.length ? e.adjustments : [null];
    for (const a of lines) {
      ws.addRow([
        e.id,
        e.name,
        e.branch ?? "",
        a ? optionLabel(a) : "",
        a?.description ?? "",
        a ? a.amount : null,
      ]);
    }
  }
  // Text, or Excel turns 000123 into 123.
  ws.getColumn(1).numFmt = "@";
  ws.getColumn(6).numFmt = "#,##0.00";

  const list = wb.addWorksheet(LIST_SHEET);
  list.columns = [{ width: 28 }, { width: 14 }, { width: 4 }, { width: 70 }];
  list.getRow(1).values = ["Component", "Type", "", "How to fill in"];
  list.getRow(1).font = { bold: true };
  components.forEach((c, i) => {
    list.getCell(i + 2, 1).value = optionLabel(c);
    list.getCell(i + 2, 2).value = c.type === "D" ? "Deduction" : "Earning";
  });
  [
    "One row per adjustment. Copy an employee's row to add another.",
    "Filled rows replace all of that employee's current adjustments.",
    "Rows left without a component and amount are ignored.",
    "To remove all of an employee's adjustments, keep one row with amount 0.",
  ].forEach((text, i) => {
    list.getCell(i + 2, 4).value = text;
  });
  list.getCell(7, 4).value = `Payroll run: ${run}`;

  // Cover rows people add below the list too.
  const last = Math.max(ws.rowCount + 200, 2);
  for (let r = 2; r <= last; r++) {
    ws.getCell(r, 4).dataValidation = {
      type: "list",
      allowBlank: true,
      formulae: [`${LIST_SHEET}!$A$2:$A$${components.length + 1}`],
      showErrorMessage: true,
      error: "Pick a component from the list.",
    };
  }
  const buffer = await wb.xlsx.writeBuffer();
  return buffer as ArrayBuffer;
}

/** What the cell shows, for text, rich text, links and formulas alike. */
function cellValue(cell: ExcelJS.Cell): string | number | null {
  let v: unknown = cell.value;
  if (v && typeof v === "object" && "result" in v) v = (v as { result: unknown }).result;
  if (v === null || v === undefined) return null;
  if (typeof v === "number") return v;
  if (typeof v === "string") return v.trim() || null;
  if (typeof v === "object" && "richText" in v) {
    const parts = (v as { richText: Array<{ text: string }> }).richText;
    return parts.map((p) => p.text).join("").trim() || null;
  }
  return cell.text.trim() || null;
}

const asText = (v: string | number | null) => (v === null ? "" : String(v));

function asAmount(v: string | number | null): number | string | null {
  if (typeof v !== "string") return v;
  const n = Number(v.replace(/[,\s]/g, ""));
  return Number.isFinite(n) ? n : v;
}

export async function parseAdjustmentFile(data: ArrayBuffer): Promise<ParsedFile> {
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(data);
  } catch {
    throw new AdjustmentFileFormatError("This is not an Excel (.xlsx) file.");
  }
  const ws = wb.getWorksheet(SHEET) ?? wb.worksheets[0];
  const headersMatch =
    ws && HEADERS.every((h, i) => asText(cellValue(ws.getCell(1, i + 1))).toLowerCase() === h.toLowerCase());
  if (!ws || !headersMatch) {
    throw new AdjustmentFileFormatError(
      "The columns do not match the adjustments template. Download it again and fill that in.",
    );
  }
  if (ws.rowCount > MAX_ROWS) {
    throw new AdjustmentFileFormatError(`The file has more than ${MAX_ROWS.toLocaleString("en-US")} rows.`);
  }

  const rows: FileRow[] = [];
  ws.eachRow((row, n) => {
    if (n === 1) return;
    rows.push({
      row: n,
      employee: asText(cellValue(row.getCell(1))),
      component: asText(cellValue(row.getCell(4))),
      description: asText(cellValue(row.getCell(5))),
      amount: asAmount(cellValue(row.getCell(6))),
    });
  });

  const stamp = wb.getWorksheet(LIST_SHEET)?.getCell(7, 4);
  const run = stamp ? /^Payroll run: (\S+)$/.exec(asText(cellValue(stamp)))?.[1] : undefined;
  return { run: run ?? null, rows };
}

const sameLines = (a: AdjustmentLine[], b: AdjustmentLine[]) => {
  const key = (l: AdjustmentLine) => JSON.stringify([l.code, l.type, l.description, l.amount]);
  return JSON.stringify(a.map(key).sort()) === JSON.stringify(b.map(key).sort());
};

/** Check every row and work out what each employee would end up with. */
export function checkAdjustmentRows(
  rows: FileRow[],
  employees: FileEmployee[],
  components: FileComponent[],
): { errors: AdjustmentFileError[]; changes: AdjustmentFileChange[]; unchanged: number } {
  const errors: AdjustmentFileError[] = [];
  const employeeById = new Map(employees.map((e) => [e.id.toUpperCase(), e]));
  const componentBy = new Map<string, FileComponent>();
  for (const c of components) {
    for (const k of [c.code, c.label, optionLabel(c)]) {
      const key = k.toLowerCase();
      if (!componentBy.has(key)) componentBy.set(key, c);
    }
  }

  const after = new Map<string, AdjustmentLine[]>();
  for (const r of rows) {
    // Prefilled rows nobody touched carry only the employee's details.
    if (!r.component && r.amount === null && !r.description) continue;
    const fail = (message: string) => errors.push({ row: r.row, message });

    if (!r.employee) {
      fail("Employee ID is missing.");
      continue;
    }
    // Excel drops leading zeros when a cell loses its text format.
    const employee =
      employeeById.get(r.employee.toUpperCase()) ?? employeeById.get(r.employee.padStart(6, "0"));
    if (!employee) {
      fail(`Employee ${r.employee} is not in this payroll run.`);
      continue;
    }
    if (r.amount === null) {
      fail("Amount is missing.");
      continue;
    }
    if (typeof r.amount === "string") {
      fail(`"${r.amount}" is not a number.`);
      continue;
    }
    if (r.amount < 0) {
      fail("Amount cannot be negative. To take pay away, pick a deduction component.");
      continue;
    }
    const component = componentBy.get(r.component.toLowerCase());
    if (r.component && !component) {
      fail(`"${r.component}" is not a pay component.`);
      continue;
    }
    const amount = Math.round(r.amount * 100) / 100;
    if (!component && amount !== 0) {
      fail("Component is missing.");
      continue;
    }
    if (r.description.length > MAX_DESCRIPTION) {
      fail(`Description is longer than ${MAX_DESCRIPTION} characters.`);
      continue;
    }

    const lines = after.get(employee.id) ?? [];
    if (component && amount !== 0) {
      lines.push({ ...component, description: r.description, amount });
    }
    after.set(employee.id, lines);
  }

  const changes: AdjustmentFileChange[] = [];
  let unchanged = 0;
  for (const e of employees) {
    const lines = after.get(e.id);
    if (!lines) continue;
    if (sameLines(e.adjustments, lines)) unchanged += 1;
    else changes.push({ employee: e.id, name: e.name, before: e.adjustments, after: lines });
  }
  return { errors, changes, unchanged };
}
