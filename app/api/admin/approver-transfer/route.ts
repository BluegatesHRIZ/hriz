import { NextRequest, NextResponse } from "next/server";
import { authorizeApiRequest } from "@/lib/auth/authorization";
import { ApprovalLevelError } from "@/lib/services/approvalLevels.service";
import {
  listCurrentApprovers,
  previewApproverTransfer,
  transferApprover,
} from "@/lib/services/approverTransfer.service";
import type {
  ApproverTransferPreview,
  ApproverTransferRequest,
  ApproverTransferResponse,
  CurrentApprover,
} from "@/lib/types";

function failure(label: string, error: unknown) {
  if (error instanceof ApprovalLevelError) {
    return NextResponse.json({ message: error.message }, { status: error.status });
  }
  console.error(`Approver transfer ${label} error:`, error);
  return NextResponse.json({ message: "Internal server error" }, { status: 500 });
}

/**
 * GET /api/admin/approver-transfer: everyone with approvals to hand over.
 * GET /api/admin/approver-transfer?from=...&to=...: what that transfer would change.
 * Requires EditEmployee.
 */
export async function GET(request: NextRequest) {
  const auth = await authorizeApiRequest(request, "apiApproverTransfer");
  if (!auth.ok) return auth.response;
  try {
    const from = request.nextUrl.searchParams.get("from");
    const to = request.nextUrl.searchParams.get("to");
    if (!from && !to) return NextResponse.json<CurrentApprover[]>(await listCurrentApprovers());
    if (!from || !to) {
      return NextResponse.json({ message: "from and to are required" }, { status: 400 });
    }
    return NextResponse.json<ApproverTransferPreview>(await previewApproverTransfer(from, to));
  } catch (error) {
    return failure("GET", error);
  }
}

/** POST /api/admin/approver-transfer: make the transfer. Requires EditEmployee. */
export async function POST(request: NextRequest) {
  const auth = await authorizeApiRequest(request, "apiApproverTransfer");
  if (!auth.ok) return auth.response;
  try {
    const { From, To } = (await request.json()) as Partial<ApproverTransferRequest>;
    if (typeof From !== "string" || typeof To !== "string" || !From || !To) {
      return NextResponse.json({ message: "From and To are required" }, { status: 400 });
    }
    return NextResponse.json<ApproverTransferResponse>(await transferApprover(From, To));
  } catch (error) {
    return failure("POST", error);
  }
}
