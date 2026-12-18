import { NextResponse } from "next/server";
import { ApprovalLevelError } from "@/lib/services/approvalLevels.service";

/** Shared by the admin and the approver's own hand-over routes. */

export function transferFailure(label: string, error: unknown) {
  if (error instanceof ApprovalLevelError) {
    return NextResponse.json({ message: error.message }, { status: error.status });
  }
  console.error(`Approver transfer ${label} error:`, error);
  return NextResponse.json({ message: "Internal server error" }, { status: 500 });
}

/** Task ids from a request body: a non-empty list of strings, or null. */
export function readTaskIds(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > 5000) return null;
  if (!value.every((v) => typeof v === "string" && v.length > 0 && v.length <= 50)) return null;
  return [...new Set(value as string[])];
}
