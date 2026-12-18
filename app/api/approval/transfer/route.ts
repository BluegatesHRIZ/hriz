import { NextRequest, NextResponse } from "next/server";
import { verifyToken } from "@/lib/auth/jwt-edge";
import {
  countWaitingFor,
  previewApproverTransfer,
  searchTransferCandidates,
  transferApprover,
} from "@/lib/services/approverTransfer.service";
import type {
  ApproverTransferPreview,
  ApproverTransferResponse,
  MyTransferRequest,
  MyWaitingCount,
  TransferCandidate,
} from "@/lib/types";
import { readTaskIds, transferFailure } from "@/lib/api/approverTransfer";

/**
 * The signed-in approver hands their own waiting requests to someone else, for
 * example before going on leave. Only requests already waiting move; anything
 * filed later still comes to them.
 *
 * GET              how many requests wait for me
 * GET ?search=...  active staff to hand to
 * GET ?to=...      what would move
 * POST             move the ticked requests
 */

async function signedIn(request: NextRequest): Promise<string | null> {
  const header = request.headers.get("authorization");
  if (!header?.startsWith("Bearer ")) return null;
  try {
    return (await verifyToken(header.substring(7))).name || null;
  } catch {
    return null;
  }
}

const unauthorized = () => NextResponse.json({ message: "Unauthorized" }, { status: 401 });

export async function GET(request: NextRequest) {
  const me = await signedIn(request);
  if (!me) return unauthorized();
  try {
    const search = request.nextUrl.searchParams.get("search");
    if (search !== null) {
      return NextResponse.json<TransferCandidate[]>(await searchTransferCandidates(search, me));
    }
    const to = request.nextUrl.searchParams.get("to");
    if (!to) return NextResponse.json<MyWaitingCount>({ Pending: await countWaitingFor(me) });
    return NextResponse.json<ApproverTransferPreview>(await previewApproverTransfer(me, to));
  } catch (error) {
    return transferFailure("own GET", error);
  }
}

export async function POST(request: NextRequest) {
  const me = await signedIn(request);
  if (!me) return unauthorized();
  try {
    const { To, TaskIds } = (await request.json()) as Partial<MyTransferRequest>;
    const taskIds = readTaskIds(TaskIds);
    if (typeof To !== "string" || !To || !taskIds) {
      return NextResponse.json({ message: "To and TaskIds are required" }, { status: 400 });
    }
    return NextResponse.json<ApproverTransferResponse>(await transferApprover(me, To, taskIds));
  } catch (error) {
    return transferFailure("own POST", error);
  }
}
