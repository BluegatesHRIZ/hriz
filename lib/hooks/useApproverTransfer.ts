import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch, ApiError } from "@/lib/api/client";
import type {
  ApproverTransferPreview,
  ApproverTransferRequest,
  ApproverTransferResponse,
  CurrentApprover,
} from "@/lib/types";

const PATH = "/admin/approver-transfer";

function authHeader() {
  return { Authorization: `Bearer ${localStorage.getItem("auth_token") ?? ""}` };
}

export function useCurrentApprovers(enabled: boolean) {
  return useQuery<CurrentApprover[], ApiError>({
    queryKey: ["approver-transfer", "approvers"],
    queryFn: () => apiFetch<CurrentApprover[]>(PATH, { headers: authHeader() }),
    enabled,
  });
}

export function useApproverTransferPreview(from: string | null, to: string | null) {
  return useQuery<ApproverTransferPreview, ApiError>({
    queryKey: ["approver-transfer", "preview", from, to],
    queryFn: () =>
      apiFetch<ApproverTransferPreview>(
        `${PATH}?from=${encodeURIComponent(from!)}&to=${encodeURIComponent(to!)}`,
        { headers: authHeader() },
      ),
    enabled: !!from && !!to,
    // Requests come and go; never confirm against an old picture.
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
}

export function useTransferApprover() {
  const qc = useQueryClient();
  return useMutation<ApproverTransferResponse, ApiError, ApproverTransferRequest>({
    mutationFn: (data) =>
      apiFetch<ApproverTransferResponse>(PATH, {
        method: "POST",
        headers: authHeader(),
        body: JSON.stringify(data),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["approver-transfer"] });
      qc.invalidateQueries({ queryKey: ["employee", "approvals"] });
      qc.invalidateQueries({ queryKey: ["approval"] });
    },
  });
}
