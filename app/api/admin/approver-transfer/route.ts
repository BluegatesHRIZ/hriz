import { NextRequest, NextResponse } from "next/server";
import { authorizeApiRequest } from "@/lib/auth/authorization";
import { readTaskIds, transferFailure } from "@/lib/api/approverTransfer";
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

/**
 * Admins handing one approver's waiting requests to another. Approval chains
 * are not changed. Requires EditEmployee.
 *
 * GET                  everyone with requests waiting for them
 * GET ?from=...&to=... what would move
 * POST                 move the ticked requests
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
    return transferFailure("GET", error);
  }
}

export async function POST(request: NextRequest) {
  const auth = await authorizeApiRequest(request, "apiApproverTransfer");
  if (!auth.ok) return auth.response;
  try {
    const { From, To, TaskIds } = (await request.json()) as Partial<ApproverTransferRequest>;
    const taskIds = readTaskIds(TaskIds);
    if (typeof From !== "string" || typeof To !== "string" || !From || !To || !taskIds) {
      return NextResponse.json({ message: "From, To and TaskIds are required" }, { status: 400 });
    }
    return NextResponse.json<ApproverTransferResponse>(await transferApprover(From, To, taskIds));
  } catch (error) {
    return transferFailure("POST", error);
  }
}
