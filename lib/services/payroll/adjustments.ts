/**
 * Reading and replacing a run's keyed-in adjustments.
 *
 * Adjustments are `pay_amounts` rows flagged `pya_adj = 1`. Saving replaces an
 * employee's whole set, as the old app did. Totals and tax only catch up when
 * the run is regenerated.
 */

import type { Prisma } from "../../../src/generated/prisma/client";

import { prisma } from "@/lib/db/prisma";
import { branchCode } from "@/lib/utils/branch";
import type { AdjustmentFileResult, AdjustmentLine } from "@/lib/types/payroll";
import {
  AdjustmentFileFormatError,
  buildAdjustmentFile,
  checkAdjustmentRows,
  parseAdjustmentFile,
  type FileComponent,
  type FileEmployee,
} from "./adjustmentFile";
import { RUN_POSTED } from "./post";

const ADJUSTMENT_FLAG = 1;

/** A request the user can fix; the message is shown as is. */
export class PayrollRequestError extends Error {
  constructor(message: string, readonly status: 400 | 404 | 409 = 400) {
    super(message);
  }
}

export interface AdjustmentRow {
  code: string;
  type: "C" | "D";
  description: string;
  amount: number;
  taxable: boolean;
}

/** Replace one payslip's adjustments inside the caller's transaction. */
export async function replaceAdjustments(
  tx: Prisma.TransactionClient,
  pk: string,
  rows: AdjustmentRow[],
): Promise<void> {
  await tx.pay_amounts.deleteMany({ where: { pya_code: pk, pya_adj: ADJUSTMENT_FLAG } });
  if (rows.length === 0) return;
  // Keep adjustment counters clear of the computed lines' range.
  const top = await tx.pay_amounts.aggregate({ where: { pya_code: pk }, _max: { pya_ctr: true } });
  const first = (top._max.pya_ctr ?? 0) + 1;
  await tx.pay_amounts.createMany({
    data: rows.map((r, i) => ({
      pya_code: pk,
      pya_ctr: first + i,
      pya_def: r.code,
      pya_desc: r.description,
      pya_cd: r.type,
      pya_amt: r.amount,
      pya_eramt: 0,
      pya_tax: r.taxable ? 1 : 0,
      pya_adj: ADJUSTMENT_FLAG,
    })),
  });
}

interface RunAdjustments {
  employees: FileEmployee[];
  components: FileComponent[];
  taxable: Set<string>;
  pkByEmployee: Map<string, string>;
}

/** Everyone in an unposted run with their current adjustments. */
async function loadRun(code: string): Promise<RunAdjustments> {
  const header = await prisma.pay_header.findUnique({
    where: { pyh_code: code },
    select: { pyh_status: true },
  });
  if (!header) throw new PayrollRequestError("Payroll run not found", 404);
  if (header.pyh_status === RUN_POSTED) {
    throw new PayrollRequestError("This run is posted. Unpost it before changing adjustments.", 409);
  }

  const details = await prisma.pay_details.findMany({
    where: { pyd_code: code, pyd_emp: { not: null } },
    select: { pyd_pk: true, pyd_emp: true },
  });
  if (details.length === 0) {
    throw new PayrollRequestError("This run has no payslips yet. Generate it first.");
  }
  const pkByEmployee = new Map(details.map((d) => [d.pyd_emp ?? "", d.pyd_pk]));
  const [people, locations, comded, rows] = await Promise.all([
    prisma.employee.findMany({
      where: { emp_id: { in: [...pkByEmployee.keys()] } },
      select: { emp_id: true, emp_last: true, emp_first: true, emp_loc: true },
    }),
    prisma.location.findMany({ select: { loc_id: true, loc_code: true } }),
    prisma.comded.findMany({
      where: { cd_slip: "1" },
      orderBy: [{ cd_type: "asc" }, { cd_ord: "asc" }],
    }),
    prisma.pay_amounts.findMany({
      where: { pya_code: { in: details.map((d) => d.pyd_pk) }, pya_adj: ADJUSTMENT_FLAG },
      orderBy: { pya_ctr: "asc" },
    }),
  ]);

  const components: FileComponent[] = comded.map((c) => ({
    code: c.cd_code,
    label: c.cd_desc ?? c.cd_code,
    type: c.cd_type === "D" ? "D" : "C",
  }));
  const labelBy = new Map(components.map((c) => [c.code, c.label]));
  const branchBy = new Map(locations.map((l) => [l.loc_id, branchCode(l)]));
  const personBy = new Map(people.map((p) => [p.emp_id, p]));
  const linesBy = new Map<string, AdjustmentLine[]>();
  for (const r of rows) {
    const list = linesBy.get(r.pya_code) ?? [];
    list.push({
      code: r.pya_def,
      label: labelBy.get(r.pya_def) ?? r.pya_def,
      type: r.pya_cd === "D" ? "D" : "C",
      description: r.pya_desc ?? "",
      amount: r.pya_amt ?? 0,
    });
    linesBy.set(r.pya_code, list);
  }

  const employees = [...pkByEmployee].map(([id, pk]): FileEmployee => {
    const p = personBy.get(id);
    return {
      id,
      name: [p?.emp_last, p?.emp_first].filter(Boolean).join(", ") || id,
      branch: p?.emp_loc ? branchBy.get(p.emp_loc) ?? p.emp_loc : null,
      adjustments: linesBy.get(pk) ?? [],
    };
  });
  employees.sort((a, b) => a.name.localeCompare(b.name));

  return {
    employees,
    components,
    taxable: new Set(comded.filter((c) => c.cd_tax === 1).map((c) => c.cd_code)),
    pkByEmployee,
  };
}

export async function exportAdjustments(code: string): Promise<ArrayBuffer> {
  const run = await loadRun(code);
  return buildAdjustmentFile(code, run.employees, run.components);
}

/**
 * Check an uploaded file and, when `save` is set and every row is good, replace
 * the adjustments of the employees it changes. Nobody else is touched.
 */
export async function importAdjustments(
  code: string,
  data: ArrayBuffer,
  save: boolean,
): Promise<AdjustmentFileResult> {
  const run = await loadRun(code);
  let parsed;
  try {
    parsed = await parseAdjustmentFile(data);
  } catch (e) {
    if (e instanceof AdjustmentFileFormatError) throw new PayrollRequestError(e.message);
    throw e;
  }
  if (parsed.run && parsed.run !== code) {
    throw new PayrollRequestError(
      `This file was downloaded from run ${parsed.run}, not ${code}. Download the template from this run.`,
    );
  }

  const result = checkAdjustmentRows(parsed.rows, run.employees, run.components);
  if (!save || result.errors.length > 0 || result.changes.length === 0) {
    return { saved: false, ...result };
  }

  await prisma.$transaction(
    async (tx) => {
      // Locks the run so it cannot be posted while its adjustments change.
      const locked = await tx.$queryRaw<Array<{ pyh_status: string | null }>>`
        SELECT pyh_status FROM pay_header WHERE pyh_code = ${code} FOR UPDATE`;
      if (!locked[0] || locked[0].pyh_status === RUN_POSTED) {
        throw new PayrollRequestError("This run was posted or deleted in the meantime.", 409);
      }
      for (const change of result.changes) {
        const pk = run.pkByEmployee.get(change.employee);
        if (!pk) continue;
        await replaceAdjustments(
          tx,
          pk,
          change.after.map((l) => ({
            code: l.code,
            type: l.type,
            description: l.description,
            amount: l.amount,
            taxable: run.taxable.has(l.code),
          })),
        );
      }
    },
    { timeout: 60_000, maxWait: 20_000 },
  );
  return { saved: true, ...result };
}
