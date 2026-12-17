import { NextRequest, NextResponse } from "next/server";
import { authorizeApiRequest } from "@/lib/auth/authorization";
import {
  exportAdjustments,
  importAdjustments,
  PayrollRequestError,
} from "@/lib/services/payroll/adjustments";
import { MAX_FILE_BYTES } from "@/lib/services/payroll/adjustmentFile";
import type { AdjustmentFileResult } from "@/lib/types/payroll";

/**
 * GET  downloads the run's adjustments as an Excel file to fill in.
 * POST checks a filled-in file (multipart `file`). It only saves when
 *      `save=1` is sent and every row is good; otherwise it returns a preview.
 *
 * Saving does not recompute, so the run has to be regenerated afterwards.
 */

function failure(label: string, e: unknown, fallback: string) {
  if (e instanceof PayrollRequestError) {
    return NextResponse.json({ message: e.message }, { status: e.status });
  }
  console.error(label, e);
  return NextResponse.json({ message: fallback }, { status: 500 });
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ code: string }> },
) {
  const auth = await authorizeApiRequest(request, "apiPayrollAdjustments");
  if (!auth.ok) return auth.response;

  try {
    const { code } = await context.params;
    const file = await exportAdjustments(code);
    return new Response(file, {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="adjustments_${code}.xlsx"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    return failure("GET payroll adjustments file", e, "Failed to create the template");
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ code: string }> },
) {
  const auth = await authorizeApiRequest(request, "apiPayrollAdjustments");
  if (!auth.ok) return auth.response;

  try {
    const { code } = await context.params;
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ message: "Choose a file to upload." }, { status: 400 });
    }
    if (file.size > MAX_FILE_BYTES) {
      return NextResponse.json({ message: "The file is larger than 2 MB." }, { status: 400 });
    }
    const result: AdjustmentFileResult = await importAdjustments(
      code,
      await file.arrayBuffer(),
      form.get("save") === "1",
    );
    return NextResponse.json(result);
  } catch (e) {
    return failure("POST payroll adjustments file", e, "Failed to read the file");
  }
}
