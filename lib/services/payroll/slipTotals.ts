/**
 * "Other" earnings and deductions on a stored payslip.
 *
 * `pay_details` keeps premiums, tax, contributions and time deductions in their
 * own columns. Everything else (allowances, benefits, adjustments) exists only
 * as `pay_amounts` lines, so it has to be added up from there.
 *
 * Earnings are every credit line except basic salary, less `pyd_comp`, because
 * that column already counts some of those lines: overtime on runs from this
 * app, allowances on runs from the old one.
 */

export interface SlipLine {
  code: string;
  /** "D" is a deduction, anything else an earning. */
  type: string | null;
  amount: number | null;
  isAdjustment: boolean;
}

/** Computed lines that already have their own `pay_details` column. */
const OWN_COLUMN = new Set(["CD1", "CD7", "CD8", "CD9", "CD10", "CD11", "CD12", "CD13"]);

/**
 * @param lines    payslip lines, without the bracket snapshots (`cd_slip = '0'`)
 * @param premiums `pyd_comp`
 */
export function otherAmounts(
  lines: SlipLine[],
  premiums: number,
): { earnings: number; deductions: number } {
  // Some old payslips were kept without their lines; there is nothing to add.
  if (lines.length === 0) return { earnings: 0, deductions: 0 };
  let credits = 0;
  let deductions = 0;
  for (const line of lines) {
    // An adjustment filed under Salary, Tax and so on is not in those columns.
    if (OWN_COLUMN.has(line.code) && !line.isAdjustment) continue;
    if (line.type === "D") deductions += line.amount ?? 0;
    else credits += line.amount ?? 0;
  }
  // Subtracting floats leaves dust like 1e-13, which would show as a figure.
  return { earnings: Math.round((credits - premiums) * 100) / 100, deductions };
}
