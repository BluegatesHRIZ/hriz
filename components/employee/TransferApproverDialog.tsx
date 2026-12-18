"use client";

import { useState } from "react";
import { AlertTriangle, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
import {
  type TransferMode,
  useApproverTransferPreview,
  useCurrentApprovers,
  useTransferApprover,
  useTransferCandidates,
} from "@/lib/hooks/useApproverTransfer";
import type { ApproverTransferPreview } from "@/lib/types";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** "admin": any approver's requests (Employees page). "self": the signed-in approver's own. */
  mode: TransferMode;
}

interface Person {
  id: string;
  name: string;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function RequestList({
  data,
  to,
  skipped,
  onToggle,
  onToggleAll,
}: {
  data: ApproverTransferPreview;
  to: string;
  skipped: Set<string>;
  onToggle: (taskId: string, on: boolean) => void;
  onToggleAll: (on: boolean) => void;
}) {
  const chosen = data.Requests.length - data.Requests.filter((r) => skipped.has(r.TaskId)).length;
  return (
    <div className="space-y-3">
      {data.SelfRequests.length > 0 && (
        <p className="flex gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <span>
            {plural(data.SelfRequests.length, "request")} filed by {to} {data.SelfRequests.length === 1 ? "stays" : "stay"} where{" "}
            {data.SelfRequests.length === 1 ? "it is" : "they are"}, so {to} does not approve their own.
          </span>
        </p>
      )}
      {data.Requests.length === 0 ? (
        <p className="text-sm text-muted-foreground">There are no requests waiting to hand over.</p>
      ) : (
        <section>
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-medium">
              {chosen} of {plural(data.Requests.length, "waiting request")}
            </h4>
            <Button
              type="button"
              variant="link"
              size="sm"
              className="h-auto p-0"
              onClick={() => onToggleAll(chosen < data.Requests.length)}
            >
              {chosen < data.Requests.length ? "Select all" : "Clear all"}
            </Button>
          </div>
          <ul className="mt-1 max-h-64 divide-y overflow-y-auto rounded-lg border text-sm">
            {data.Requests.map((r) => {
              const id = `transfer-${r.TaskId}`;
              return (
                <li key={r.TaskId} className="flex items-center gap-3 px-3 py-2">
                  <Checkbox
                    id={id}
                    checked={!skipped.has(r.TaskId)}
                    onCheckedChange={(v) => onToggle(r.TaskId, v === true)}
                  />
                  <label htmlFor={id} className="flex min-w-0 flex-1 items-baseline justify-between gap-3">
                    <span className="min-w-0 truncate">{r.EmpName ?? "Unknown employee"}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {r.Type}
                      {r.Level != null && ` · level ${r.Level}`}
                      {r.AlreadyOn && ` · ${to} is already on it`}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}

function TransferForm({ mode, onDone }: { mode: TransferMode; onDone: () => void }) {
  const { toast } = useToast();
  const confirm = useConfirm();
  const approvers = useCurrentApprovers(mode === "admin");
  const transfer = useTransferApprover(mode);
  const [from, setFrom] = useState<Person | null>(null);
  const [to, setTo] = useState<Person | null>(null);
  const [search, setSearch] = useState("");
  // Unticked requests; everything else moves, including any that arrive before confirming.
  const [skipped, setSkipped] = useState<Set<string>>(new Set());
  const candidates = useTransferCandidates(search);
  const preview = useApproverTransferPreview(mode, from?.id ?? null, to?.id ?? null);
  const fromName = mode === "admin" ? from?.name : "you";
  const ready = mode === "self" || !!from;
  const chosenIds = (preview.data?.Requests ?? [])
    .map((r) => r.TaskId)
    .filter((id) => !skipped.has(id));

  async function submit() {
    if (!to || !chosenIds.length || (mode === "admin" && !from)) return;
    const ok = await confirm({
      title: `Hand ${plural(chosenIds.length, "request")} to ${to.name}?`,
      description: `${to.name} decides ${chosenIds.length === 1 ? "it" : "them"} instead of ${fromName}. New requests still go to ${fromName}, and nothing else changes.`,
      confirmText: "Hand over",
    });
    if (!ok) return;
    try {
      const res = await transfer.mutateAsync({ from: from?.id ?? null, to: to.id, taskIds: chosenIds });
      toast({
        title: res.message,
        description: `${plural(res.requests, "request")} now ${res.requests === 1 ? "waits" : "wait"} for ${to.name}.`,
      });
      onDone();
    } catch (err) {
      toast({
        title: "Could not hand over the requests",
        description: err instanceof Error ? err.message : "Unknown error",
        variant: "destructive",
      });
    }
  }

  const people = (candidates.data ?? []).filter((c) => c.EmpId !== from?.id);

  return (
    <>
      <div className="space-y-4">
        {mode === "admin" && (
          <div className="space-y-2">
            <Label htmlFor="transfer-from">From</Label>
            <Select
              value={from?.id ?? ""}
              onValueChange={(id) => {
                const a = approvers.data?.find((x) => x.ApproverId === id);
                if (!a) return;
                setFrom({ id, name: a.ApproverName ?? id });
                setSkipped(new Set());
                if (to?.id === id) setTo(null);
              }}
            >
              <SelectTrigger id="transfer-from">
                <SelectValue
                  placeholder={
                    approvers.isLoading
                      ? "Loading approvers..."
                      : approvers.data?.length === 0
                        ? "Nobody has requests waiting"
                        : "Approver who is away"
                  }
                />
              </SelectTrigger>
              <SelectContent>
                {approvers.data?.map((a) => (
                  <SelectItem key={a.ApproverId} value={a.ApproverId}>
                    {a.ApproverName ?? "Unknown employee"} ({a.ApproverId}): {a.Pending} waiting
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {approvers.isError && <p className="text-sm text-destructive">{approvers.error.message}</p>}
          </div>
        )}

        <div className="space-y-2">
          <Label htmlFor="transfer-to">{mode === "admin" ? "To" : "Hand to"}</Label>
          {to ? (
            <div className="flex h-10 items-center justify-between rounded-md border px-3 text-sm">
              <span className="truncate">
                {to.name} ({to.id})
              </span>
              <Button
                type="button"
                variant="link"
                size="sm"
                onClick={() => {
                  setTo(null);
                  setSkipped(new Set());
                }}
              >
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
                  placeholder="Search by name or ID"
                  className="pl-9"
                  disabled={!ready}
                  autoComplete="off"
                />
              </div>
              {ready && search.trim().length >= 2 && (
                <ul className="max-h-48 overflow-y-auto rounded-lg border p-1">
                  {people.length === 0 ? (
                    <li className="px-3 py-2 text-sm text-muted-foreground">
                      {candidates.isFetching ? "Searching..." : "No active employees found."}
                    </li>
                  ) : (
                    people.map((c) => (
                      <li key={c.EmpId}>
                        <button
                          type="button"
                          onClick={() => setTo({ id: c.EmpId, name: c.EmpName })}
                          className="w-full rounded-md px-3 py-2 text-left text-sm hover:bg-muted"
                        >
                          {c.EmpName}{" "}
                          <span className="font-mono text-xs text-muted-foreground">{c.EmpId}</span>
                        </button>
                      </li>
                    ))
                  )}
                </ul>
              )}
            </>
          )}
        </div>

        {to && ready && preview.isFetching && !preview.data && (
          <p className="text-sm text-muted-foreground">Loading waiting requests...</p>
        )}
        {to && ready && preview.isError && <p className="text-sm text-destructive">{preview.error.message}</p>}
        {to && ready && preview.data && (
          <RequestList
            data={preview.data}
            to={to.name}
            skipped={skipped}
            onToggle={(id, on) =>
              setSkipped((s) => {
                const next = new Set(s);
                if (on) next.delete(id);
                else next.add(id);
                return next;
              })
            }
            onToggleAll={(on) =>
              setSkipped(on ? new Set() : new Set(preview.data!.Requests.map((r) => r.TaskId)))
            }
          />
        )}
      </div>

      <DialogFooter>
        <Button variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button onClick={submit} disabled={!chosenIds.length || preview.isFetching || transfer.isPending}>
          {transfer.isPending ? "Handing over..." : "Hand over"}
        </Button>
      </DialogFooter>
    </>
  );
}

/**
 * Hand the requests waiting for an approver to someone else, for example while
 * they are away. Approval chains do not change, so new requests still go to
 * the original approver.
 */
export function TransferApproverDialog({ open, onOpenChange, mode }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{mode === "admin" ? "Transfer approver" : "Hand over my requests"}</DialogTitle>
          <DialogDescription>
            {mode === "admin"
              ? "Move the requests waiting for an approver to someone else, for example while they are away. New requests still go to the original approver."
              : "Let someone else decide the requests waiting for you, for example while you are away. New requests still come to you."}
          </DialogDescription>
        </DialogHeader>
        {/* Mounted with the dialog, so each opening starts empty. */}
        <TransferForm mode={mode} onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}
