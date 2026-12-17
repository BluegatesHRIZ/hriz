import { NextRequest, NextResponse } from "next/server";
import { verifyToken } from "@/lib/auth/jwt-edge";
import { otherAmounts, type SlipLine } from "@/lib/services/payroll/slipTotals";
import { prisma } from "@/lib/db/prisma";
import { parsePagination, paginate } from "@/lib/pagination";

export interface UserPayslipDTO {
  pyd_pk: string;
  pyd_code: string;
  pyh_desc: string | null;
  pyh_posteddate: string | null;
  pyd_salary: number;
  pyd_comp: number;
  pyd_tadjc: number;
  pyd_deduct: number;
  pyd_tadjd: number;
  pyd_tax: number;
  pyd_sss: number;
  pyd_phic: number;
  pyd_hdmf: number;
  pyd_tloan: number;
  otherEarnings: number;
  otherDeductions: number;
}

/**
 * GET /api/payroll/payslips
 * Returns all payslip records for the currently authenticated employee.
 */
export async function GET(request: NextRequest) {
  try {
    const authHeader = request.headers.get("authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    let payload: { name?: string };
    try {
      payload = await verifyToken(authHeader.substring(7)) as { name?: string };
    } catch {
      return NextResponse.json({ message: "Invalid token" }, { status: 401 });
    }

    const empId = payload.name;
    if (!empId) {
      return NextResponse.json({ message: "Invalid token payload" }, { status: 401 });
    }

    const { page, limit, skip, take } = parsePagination(request.nextUrl.searchParams);

    // Fetch a page of pay_details rows for this employee
    const where = { pyd_emp: empId };
    const [total, details] = await Promise.all([
      prisma.pay_details.count({ where }),
      prisma.pay_details.findMany({
        where,
        orderBy: { pyd_code: "desc" },
        skip,
        take,
      }),
    ]);

    if (details.length === 0) {
      return NextResponse.json(paginate<UserPayslipDTO>([], total, page, limit));
    }

    // Collect all unique payroll codes to batch-fetch headers and amounts
    const codes = [...new Set(details.map((d) => d.pyd_code))];

    const [headers, amounts] = await Promise.all([
      prisma.pay_header.findMany({ where: { pyh_code: { in: codes } } }),
      // Payslip lines are keyed by payslip, not by run.
      prisma.pay_amounts.findMany({ where: { pya_code: { in: details.map((d) => d.pyd_pk) } } }),
    ]);
    const slipComponents = await prisma.comded.findMany({
      where: { cd_slip: "1", cd_code: { in: [...new Set(amounts.map((a) => a.pya_def))] } },
      select: { cd_code: true },
    });
    const onSlip = new Set(slipComponents.map((c) => c.cd_code));

    const headerMap = new Map(headers.map((h) => [h.pyh_code, h]));

    const linesByPayslip = new Map<string, SlipLine[]>();
    for (const a of amounts) {
      if (!onSlip.has(a.pya_def)) continue;
      const list = linesByPayslip.get(a.pya_code) ?? [];
      list.push({ code: a.pya_def, type: a.pya_cd, amount: a.pya_amt, isAdjustment: a.pya_adj === 1 });
      linesByPayslip.set(a.pya_code, list);
    }

    const result: UserPayslipDTO[] = details.map((d) => {
      const header = headerMap.get(d.pyd_code ?? "");
      const other = otherAmounts(linesByPayslip.get(d.pyd_pk) ?? [], d.pyd_comp ?? 0);

      return {
        pyd_pk: d.pyd_pk,
        pyd_code: d.pyd_code ?? "",
        pyh_desc: header?.pyh_desc ?? null,
        pyh_posteddate: header?.pyh_posteddate?.toISOString() ?? null,
        pyd_salary: d.pyd_salary ?? 0,
        pyd_comp: d.pyd_comp ?? 0,
        pyd_tadjc: d.pyd_tadjc ?? 0,
        pyd_deduct: d.pyd_deduct ?? 0,
        pyd_tadjd: d.pyd_tadjd ?? 0,
        pyd_tax: d.pyd_tax ?? 0,
        pyd_sss: d.pyd_sss ?? 0,
        pyd_phic: d.pyd_phic ?? 0,
        pyd_hdmf: d.pyd_hdmf ?? 0,
        pyd_tloan: d.pyd_tloan ?? 0,
        otherEarnings: other.earnings,
        otherDeductions: other.deductions,
      };
    });

    return NextResponse.json(paginate(result, total, page, limit));
  } catch (error) {
    console.error("Payslips GET error:", error);
    return NextResponse.json({ message: "Internal server error" }, { status: 500 });
  }
}
