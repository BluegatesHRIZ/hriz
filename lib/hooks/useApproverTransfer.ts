import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch, ApiError } from "@/lib/api/client";
import type {
  ApproverTransferPreview,
  ApproverTransferResponse,
  CurrentApprover,
  MyWaitingCount,
  TransferCandidate,
} from "@/lib/types";

/** "admin" hands over anyone's requests; "self" hands over the signed-in person's own. */
export type TransferMode = "admin" | "self";

const ADMIN_PATH = "/admin/approver-transfer";
const SELF_PATH = "/approval/transfer";

function authHeader() {
  return { Authorization: `Bearer ${localStorage.getItem("auth_token") ?? ""}` };
}

export function useCurrentApprovers(enabled: boolean) {
  return useQuery<CurrentApprover[], ApiError>({
    queryKey: ["approver-transfer", "approvers"],
    queryFn: () => apiFetch<CurrentApprover[]>(ADMIN_PATH, { headers: authHeader() }),
    enabled,
  });
}

/** How many requests wait for the signed-in approver, at any level. */
export function useMyWaitingCount() {
  return useQuery<MyWaitingCount, ApiError>({
    queryKey: ["approval", "waiting-for-me"],
    queryFn: () => apiFetch<MyWaitingCount>(SELF_PATH, { headers: authHeader() }),
  });
}

/** Active staff to hand requests to, by name or id. */
export function useTransferCandidates(search: string) {
  const text = search.trim();
  return useQuery<TransferCandidate[], ApiError>({
    queryKey: ["approver-transfer", "candidates", text],
    queryFn: () =>
      apiFetch<TransferCandidate[]>(`${SELF_PATH}?search=${encodeURIComponent(text)}`, {
        headers: authHeader(),
      }),
    enabled: text.length >= 2,
    placeholderData: (previous) => previous,
  });
}

/** `from` is only used by admins; the approver's own hand-over always starts from them. */
export function useApproverTransferPreview(mode: TransferMode, from: string | null, to: string | null) {
  return useQuery<ApproverTransferPreview, ApiError>({
    queryKey: ["approver-transfer", "preview", mode, from, to],
    queryFn: () =>
      apiFetch<ApproverTransferPreview>(
        mode === "admin"
          ? `${ADMIN_PATH}?from=${encodeURIComponent(from!)}&to=${encodeURIComponent(to!)}`
          : `${SELF_PATH}?to=${encodeURIComponent(to!)}`,
        { headers: authHeader() },
      ),
    enabled: !!to && (mode === "self" || !!from),
    // Requests come and go; never confirm against an old picture.
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
}

export function useTransferApprover(mode: TransferMode) {
  const qc = useQueryClient();
  return useMutation<
    ApproverTransferResponse,
    ApiError,
    { from: string | null; to: string; taskIds: string[] }
  >({
    mutationFn: ({ from, to, taskIds }) =>
      apiFetch<ApproverTransferResponse>(mode === "admin" ? ADMIN_PATH : SELF_PATH, {
        method: "POST",
        headers: authHeader(),
        body: JSON.stringify(
          mode === "admin" ? { From: from, To: to, TaskIds: taskIds } : { To: to, TaskIds: taskIds },
        ),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["approver-transfer"] });
      qc.invalidateQueries({ queryKey: ["approval"] });
    },
  });
}
