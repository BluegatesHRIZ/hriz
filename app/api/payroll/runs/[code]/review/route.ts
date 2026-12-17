import { NextRequest, NextResponse } from "next/server";
import { authorizeApiRequest } from "@/lib/auth/authorization";
import { PayrollRequestError } from "@/lib/services/payroll/adjustments";
import { getRunReview } from "@/lib/services/payroll/runReview";
import type { PayrollRunReview } from "@/lib/types/payroll";

/** GET: attendance discrepancies and undecided requests in the run's period. */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ code: string }> },
) {
  const auth = await authorizeApiRequest(request, "apiPayrollReview");
  if (!auth.ok) return auth.response;

  try {
    const { code } = await context.params;
    const review: PayrollRunReview = await getRunReview(code);
    return NextResponse.json(review);
  } catch (e) {
    if (e instanceof PayrollRequestError) {
      return NextResponse.json({ message: e.message }, { status: e.status });
    }
    console.error("GET payroll run review", e);
    return NextResponse.json({ message: "Failed to load the run review" }, { status: 500 });
  }
}
