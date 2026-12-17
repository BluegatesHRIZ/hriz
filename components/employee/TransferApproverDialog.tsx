"use client";

import { useState } from "react";
import { AlertTriangle, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { useToast } from "@/lib/hooks/use-toast";
import { useEmployees } from "@/lib/hooks/useEmployees";
import {
  useApproverTransferPreview,
  useCurrentApprovers,
  useTransferApprover,
} from "@/lib/hooks/useApproverTransfer";
import type { ApproverTransferPreview } from "@/lib/types";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface Person {
  id: string;
  name: string;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function Preview({ data, from, to }: { data: ApproverTransferPreview; from: string; to: string }) {
  return (
    <div className="space-y-4">
      {(data.WouldSelfApprove || data.SelfRequests > 0) && (
        <p className="flex gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <span>
            {from} approves requests from {to}. That part stays with {from}
            {data.SelfRequests > 0 &&
              `, along with ${plural(data.SelfRequests, "request")} already waiting`}
            , so {to} does not approve their own. Give {to} another approver on their Approval Levels
            tab.
          </span>
        </p>
      )}

      <section>
        <h4 className="text-sm font-medium">{plural(data.Employees.length, "employee")}</h4>
        {data.Employees.length > 0 && (
          <ul className="mt-1 max-h-44 divide-y overflow-y-auto rounded-lg border text-sm">
            {data.Employees.map((e) => (
              <li key={e.EmpId} className="flex items-baseline justify-between gap-3 px-3 py-2">
                <span className="min-w-0 truncate">
                  {e.EmpName ?? "Unknown employee"}{" "}
                  <span className="font-mono text-xs text-muted-foreground">{e.EmpId}</span>
                </span>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {e.AlreadyCovered ? `${to} already approves` : `Level ${e.Levels.join(", ")}`}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h4 className="text-sm font-medium">
          {plural(data.Requests.length, "request")} waiting for a decision
        </h4>
        {data.Requests.length > 0 && (
          <ul className="mt-1 max-h-36 divide-y overflow-y-auto rounded-lg border text-sm">
            {data.Requests.map((r) => (
              <li key={r.TaskId} className="flex items-baseline justify-between gap-3 px-3 py-2">
                <span className="min-w-0 truncate">{r.EmpName}</span>
                <span className="shrink-0 text-xs text-muted-foreground">{r.Type}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function TransferForm({ onDone }: { onDone: () => void }) {
  const { toast } = useToast();
  const confirm = useConfirm();
  const approvers = useCurrentApprovers(true);
  const transfer = useTransferApprover();

  const [from, setFrom] = useState<Person | null>(null);
  const [to, setTo] = useState<Person | null>(null);
  const [search, setSearch] = useState("");
  const results = useEmployees({ search, limit: 10 });
  const candidates = (results.data?.data ?? []).filter(
    (e) => e.emp_id !== from?.id && e.emp_status === 1 && e.emp_role !== "SUPERADMIN",
  );
  const preview = useApproverTransferPreview(from?.id ?? null, to?.id ?? null);
  const nothing = preview.data && !preview.data.Employees.length && !preview.data.Requests.length;

  async function submit() {
    if (!from || !to || !preview.data) return;
    const ok = await confirm({
      title: `Transfer approvals to ${to.name}?`,
      description: `${to.name} takes over from ${from.name} for ${plural(preview.data.Employees.length, "employee")} and ${plural(preview.data.Requests.length, "waiting request")}. Past decisions stay under ${from.name}.`,
      confirmText: "Transfer",
    });
    if (!ok) return;
    try {
      const res = await transfer.mutateAsync({ From: from.id, To: to.id });
      toast({
        title: res.message,
        description: `${plural(res.employees, "employee")} and ${plural(res.requests, "waiting request")} now go to ${to.name}.`,
      });
      onDone();
    } catch (err) {
      toast({
        title: "Could not transfer approvals",
        description: err instanceof Error ? err.message : "Unknown error",
        variant: "destructive",
      });
    }
  }

  return (
    <>
      <div className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="transfer-from">From</Label>
          <Select
            value={from?.id ?? ""}
            onValueChange={(id) => {
              const a = approvers.data?.find((x) => x.ApproverId === id);
              if (!a) return;
              setFrom({ id, name: a.ApproverName ?? id });
              if (to?.id === id) setTo(null);
            }}
          >
            <SelectTrigger id="transfer-from">
              <SelectValue
                placeholder={approvers.isLoading ? "Loading approvers..." : "Current approver"}
              />
            </SelectTrigger>
            <SelectContent>
              {approvers.data?.map((a) => (
                <SelectItem key={a.ApproverId} value={a.ApproverId}>
                  {a.ApproverName ?? "Unknown employee"} ({a.ApproverId}):{" "}
                  {plural(a.Employees, "employee")}, {a.Pending} waiting
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {approvers.isError && (
            <p className="text-sm text-destructive">{approvers.error.message}</p>
          )}
        </div>

        <div className="space-y-2">
          <Label htmlFor="transfer-to">To</Label>
          {to ? (
            <div className="flex h-10 items-center justify-between rounded-md border px-3 text-sm">
              <span className="truncate">
                {to.name} ({to.id})
              </span>
              <Button type="button" variant="link" size="sm" onClick={() => setTo(null)}>
                Change
              </Button>
            </div>
          ) : (
            <>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="transfer-to"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search the new approver by name or ID"
                  className="pl-9"
                  disabled={!from}
                />
              </div>
              {from && search && (
                <ul className="max-h-48 overflow-y-auto rounded-lg border p-1">
                  {candidates.length === 0 ? (
                    <li className="px-3 py-2 text-sm text-muted-foreground">
                      {results.isFetching ? "Searching..." : "No active employees found."}
                    </li>
                  ) : (
                    candidates.map((e) => {
                      const name = [e.emp_last, e.emp_first].filter(Boolean).join(", ") || e.emp_id;
                      return (
                        <li key={e.emp_id}>
                          <button
                            type="button"
                            onClick={() => setTo({ id: e.emp_id, name })}
                            className="w-full rounded-md px-3 py-2 text-left text-sm hover:bg-muted"
                          >
                            {name}{" "}
                            <span className="font-mono text-xs text-muted-foreground">{e.emp_id}</span>
                          </button>
                        </li>
                      );
                    })
                  )}
                </ul>
              )}
            </>
          )}
        </div>

        {from && to && preview.isFetching && (
          <p className="text-sm text-muted-foreground">Checking what would change...</p>
        )}
        {from && to && preview.isError && (
          <p className="text-sm text-destructive">{preview.error.message}</p>
        )}
        {from && to && preview.data && !preview.isFetching && (
          <Preview data={preview.data} from={from.name} to={to.name} />
        )}
      </div>

      <DialogFooter>
        <Button variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button
          onClick={submit}
          disabled={!preview.data || preview.isFetching || nothing || transfer.isPending}
        >
          {transfer.isPending ? "Transferring..." : "Transfer"}
        </Button>
      </DialogFooter>
    </>
  );
}

/** Hand everything one approver handles to someone else. */
export function TransferApproverDialog({ open, onOpenChange }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Transfer approver</DialogTitle>
          <DialogDescription>
            Move everyone an approver handles, and the requests waiting for them, to another person.
          </DialogDescription>
        </DialogHeader>
        {/* Mounted with the dialog, so each opening starts empty. */}
        <TransferForm onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}
