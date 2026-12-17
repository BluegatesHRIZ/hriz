import test from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";

import {
  buildAdjustmentFile,
  checkAdjustmentRows,
  parseAdjustmentFile,
  type FileComponent,
  type FileEmployee,
  type FileRow,
} from "./adjustmentFile";

const COMPONENTS: FileComponent[] = [
  { code: "CD5", label: "Reimbursement", type: "C" },
  { code: "CD15", label: "Charge", type: "D" },
];
const charge = { ...COMPONENTS[1], description: "Broken phone", amount: 250.5 };
const EMPLOYEES: FileEmployee[] = [
  { id: "000001", name: "Cruz, Ana", branch: "MNL", adjustments: [charge] },
  { id: "000002", name: "Reyes, Ben", branch: null, adjustments: [] },
];
const row = (over: Partial<FileRow>): FileRow => ({
  row: 2, employee: "000002", component: "CD5 - Reimbursement", description: "", amount: 100, ...over,
});
const check = (rows: FileRow[]) => checkAdjustmentRows(rows, EMPLOYEES, COMPONENTS);

test("a downloaded file uploaded untouched changes nothing", async () => {
  const parsed = await parseAdjustmentFile(
    await buildAdjustmentFile("PR122026101", EMPLOYEES, COMPONENTS),
  );
  assert.equal(parsed.run, "PR122026101");
  const result = check(parsed.rows);
  assert.deepEqual(result, { errors: [], changes: [], unchanged: 1 });
});

test("filled rows replace that employee's adjustments and leave the others alone", () => {
  const { errors, changes } = check([
    row({ amount: 100 }),
    row({ row: 3, component: "charge", amount: 20, description: "Late ID" }),
  ]);
  assert.deepEqual(errors, []);
  assert.equal(changes.length, 1);
  assert.equal(changes[0].employee, "000002");
  assert.deepEqual(changes[0].after.map((l) => [l.code, l.type, l.amount]), [["CD5", "C", 100], ["CD15", "D", 20]]);
});

test("amount 0 clears an employee's adjustments", () => {
  const { errors, changes } = check([row({ employee: "000001", component: "", amount: 0 })]);
  assert.deepEqual(errors, []);
  assert.deepEqual(changes[0].before, [charge]);
  assert.deepEqual(changes[0].after, []);
});

test("an ID that lost its leading zeros still matches", () => {
  assert.equal(check([row({ employee: "2" })]).changes[0].employee, "000002");
});

test("bad rows are reported with their row number", () => {
  const messages = (over: Partial<FileRow>) => check([row({ row: 7, ...over })]).errors;
  assert.match(messages({ employee: "999999" })[0].message, /not in this payroll run/);
  assert.match(messages({ employee: "" })[0].message, /Employee ID is missing/);
  assert.match(messages({ component: "Bonus" })[0].message, /not a pay component/);
  assert.match(messages({ component: "" })[0].message, /Component is missing/);
  assert.match(messages({ amount: null })[0].message, /Amount is missing/);
  assert.match(messages({ amount: "ten" })[0].message, /not a number/);
  assert.match(messages({ amount: -5 })[0].message, /negative/);
  assert.match(messages({ description: "x".repeat(101) })[0].message, /longer than 100/);
  assert.equal(messages({ amount: null })[0].row, 7);
});

test("formulas, text amounts and other files are read correctly", async () => {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await buildAdjustmentFile("PR1", EMPLOYEES, COMPONENTS));
  const ws = wb.worksheets[0];
  ws.getCell(3, 1).value = 2;
  ws.getCell(3, 4).value = "CD5 - Reimbursement";
  ws.getCell(3, 6).value = { formula: "100*2", result: 200 };
  ws.getCell(4, 1).value = "000002";
  ws.getCell(4, 4).value = "CD15";
  ws.getCell(4, 6).value = "1,250.75";
  const { errors, changes } = check((await parseAdjustmentFile(await wb.xlsx.writeBuffer() as ArrayBuffer)).rows);
  assert.deepEqual(errors, []);
  assert.deepEqual(changes[0].after.map((l) => l.amount), [200, 1250.75]);

  const other = new ExcelJS.Workbook();
  other.addWorksheet("Sheet1").getCell("A1").value = "Name";
  await assert.rejects(parseAdjustmentFile(await other.xlsx.writeBuffer() as ArrayBuffer), /do not match/);
  await assert.rejects(parseAdjustmentFile(new TextEncoder().encode("hello").buffer as ArrayBuffer), /not an Excel/);
});
