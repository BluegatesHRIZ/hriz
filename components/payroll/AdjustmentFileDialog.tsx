"use client";

import { useRef, useState } from "react";
import { AlertTriangle, Download, Upload } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useToast } from "@/lib/hooks/use-toast";
import { useAdjustmentTemplate, useUploadAdjustments } from "@/lib/hooks/usePayrollRuns";
import type { AdjustmentFileResult, AdjustmentLine } from "@/lib/types";
import { formatAmount } from "@/lib/utils/format";

interface Props {
  code: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called after a save, so the page can offer to regenerate. */
  onSaved: () => void;
}

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

function Lines({ lines }: { lines: AdjustmentLine[] }) {
  if (lines.length === 0) return <span className="text-muted-foreground">None</span>;
  return (
    <ul className="space-y-0.5">
      {lines.map((l, i) => (
        <li key={i} className="flex justify-between gap-3">
          <span className="min-w-0 truncate" title={l.description || undefined}>
            {l.label}
            {l.description && <span className="text-muted-foreground"> {l.description}</span>}
          </span>
          <span className="shrink-0 tabular-nums">
            {l.type === "D" ? "-" : ""}
            {formatAmount(l.amount)}
          </span>
        </li>
      ))}
    </ul>
  );
}

function Preview({ result }: { result: AdjustmentFileResult }) {
  if (result.errors.length > 0) {
    return (
      <div className="space-y-2">
        <p className="flex gap-2 text-sm text-destructive">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          {plural(result.errors.length, "row")} to fix. Nothing is saved until every row is correct.
        </p>
        <ul className="max-h-72 divide-y overflow-y-auto rounded-lg border text-sm" tabIndex={0} aria-label="Rows to fix">
          {result.errors.map((e, i) => (
            <li key={i} className="flex gap-3 px-3 py-2">
              <span className="w-16 shrink-0 text-muted-foreground">Row {e.row}</span>
              <span className="min-w-0 break-words">{e.message}</span>
            </li>
          ))}
        </ul>
      </div>
    );
  }
  if (result.changes.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        This file matches the adjustments already saved, so there is nothing to change.
      </p>
    );
  }
  return (
    <div className="space-y-2">
      <p className="text-sm">
        {plural(result.changes.length, "employee")} will change. Everyone else keeps their current
        adjustments.
      </p>
      <div className="max-h-80 overflow-auto rounded-lg border" tabIndex={0} aria-label="Changes">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-muted">
            <tr className="text-left text-xs text-muted-foreground">
              <th className="px-3 py-2 font-medium">Employee</th>
              <th className="px-3 py-2 font-medium">Now</th>
              <th className="px-3 py-2 font-medium">After upload</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {result.changes.map((c) => (
              <tr key={c.employee} className="align-top">
                <td className="px-3 py-2">
                  <p className="font-medium leading-tight">{c.name}</p>
                  <p className="font-mono text-[11px] text-muted-foreground">{c.employee}</p>
                </td>
                <td className="px-3 py-2">
                  <Lines lines={c.before} />
                </td>
                <td className="px-3 py-2">
                  <Lines lines={c.after} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function AdjustmentFileDialog({ open, onOpenChange, ...props }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[min(94vw,760px)] sm:max-w-[min(94vw,760px)]">
        {open && <AdjustmentFileBody {...props} onClose={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function AdjustmentFileBody({
  code,
  onSaved,
  onClose,
}: Pick<Props, "code" | "onSaved"> & { onClose: () => void }) {
  const { toast } = useToast();
  const download = useAdjustmentTemplate(code);
  const upload = useUploadAdjustments(code);
  const input = useRef<HTMLInputElement>(null);
  const [checked, setChecked] = useState<{ file: File; result: AdjustmentFileResult } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const send = async (file: File, save: boolean) => {
    setError(null);
    try {
      const result = await upload.mutateAsync({ file, save });
      if (result.saved) {
        toast({ title: `Adjustments saved for ${plural(result.changes.length, "employee")}` });
        onClose();
        onSaved();
        return;
      }
      setChecked({ file, result });
    } catch (e) {
      setChecked(null);
      setError(e instanceof Error ? e.message : "Could not read the file.");
    }
  };

  const getTemplate = async () => {
    setError(null);
    try {
      await download.mutateAsync();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not download the template.");
    }
  };

  const canSave =
    checked !== null && checked.result.errors.length === 0 && checked.result.changes.length > 0;

  return (
    <>
      <DialogHeader>
        <DialogTitle>Adjustments template</DialogTitle>
        <DialogDescription>
          Download the employees and current adjustments in this run, fill in the file, then upload it.
          You see every change before it is saved.
        </DialogDescription>
      </DialogHeader>

      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={getTemplate} disabled={download.isPending}>
          <Download className="h-4 w-4" />
          {download.isPending ? "Downloading..." : "Download template"}
        </Button>
        <Button variant="outline" onClick={() => input.current?.click()} disabled={upload.isPending}>
          <Upload className="h-4 w-4" />
          {checked ? "Choose another file" : "Upload filled file"}
        </Button>
        <input
          ref={input}
          type="file"
          accept=".xlsx"
          className="hidden"
          aria-label="Filled adjustments file"
          onChange={(e) => {
            const file = e.target.files?.[0];
            // Cleared so picking the same file again after fixing it still fires.
            e.target.value = "";
            if (file) void send(file, false);
          }}
        />
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}
      {checked ? (
        <>
          <p className="truncate text-xs text-muted-foreground">{checked.file.name}</p>
          <Preview result={checked.result} />
        </>
      ) : (
        <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
          <li>Use one row per adjustment. Copy an employee&apos;s row to add another.</li>
          <li>Filled rows replace all of that employee&apos;s current adjustments.</li>
          <li>Employees whose rows are blank are not touched.</li>
          <li>To remove all of someone&apos;s adjustments, keep one row with amount 0.</li>
        </ul>
      )}

      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button
          disabled={!canSave || upload.isPending}
          onClick={() => checked && void send(checked.file, true)}
        >
          {upload.isPending ? "Working..." : "Save adjustments"}
        </Button>
      </DialogFooter>
    </>
  );
}
