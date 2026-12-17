"use client";

import { useState } from "react";
import { AlertTriangle, CheckCircle2, ClipboardCheck, Clock } from "lucide-react";

import { CardWithHeader } from "@/components/cards/CardWithHeader";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { usePayrollRunReview } from "@/lib/hooks/usePayrollRuns";
import type { AttendanceIssueType, PayrollRunReview, PendingRequestType } from "@/lib/types";
import { cn } from "@/lib/utils";
import { formatDate } from "@/lib/utils/format";

const ISSUE_LABEL: Record<AttendanceIssueType, string> = {
  absent: "Absent",
  missing_log: "Missing log",
  late: "Late",
  undertime: "Undertime",
};

const REQUEST_LABEL: Record<PendingRequestType, string> = {
  leave: "Leave",
  attendance_change: "Attendance change",
  overtime: "Overtime",
  undertime: "Undertime",
  schedule_change: "Schedule change",
};

interface Row {
  key: string;
  employee: string;
  name: string;
  type: string;
  when: string;
  detail: string;
}

/** A filterable list: pick a type to narrow it, pick it again to see all. */
function ReviewList({
  title,
  icon,
  empty,
  labels,
  rows,
}: {
  title: string;
  icon: React.ReactNode;
  empty: string;
  labels: Record<string, string>;
  rows: Row[];
}) {
  const [only, setOnly] = useState<string | null>(null);
  const counts = Object.keys(labels)
    .map((type) => ({ type, count: rows.filter((r) => r.type === type).length }))
    .filter((c) => c.count > 0);
  // The chosen type can disappear once its last row is sorted out.
  const active = counts.some((c) => c.type === only) ? only : null;
  const visible = active ? rows.filter((r) => r.type === active) : rows;

  return (
    <section className="flex min-w-0 flex-col rounded-lg border">
      <header className="space-y-2 border-b px-3 py-2.5">
        <h3 className="flex items-center gap-2 text-sm font-medium">
          {icon}
          {title}
          <span className="tabular-nums text-muted-foreground">{rows.length}</span>
        </h3>
        {counts.length > 1 && (
          <div className="flex flex-wrap gap-1.5">
            {counts.map(({ type, count }) => (
              <button
                key={type}
                type="button"
                aria-pressed={active === type}
                onClick={() => setOnly(active === type ? null : type)}
                className={cn(
                  "rounded-full border px-2.5 py-0.5 text-xs transition-colors",
                  active === type
                    ? "border-primary bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                {labels[type]} <span className="tabular-nums">{count}</span>
              </button>
            ))}
          </div>
        )}
      </header>
      {rows.length === 0 ? (
        <p className="flex items-center gap-2 px-3 py-4 text-sm text-muted-foreground">
          <CheckCircle2 className="h-4 w-4" /> {empty}
        </p>
      ) : (
        <ul className="max-h-72 divide-y overflow-y-auto" tabIndex={0} aria-label={title}>
          {visible.map((r) => (
            <li key={r.key} className="flex items-start justify-between gap-3 px-3 py-2 text-sm">
              <div className="min-w-0">
                <p className="truncate font-medium leading-tight">{r.name}</p>
                <p className="font-mono text-[11px] text-muted-foreground">{r.employee}</p>
              </div>
              <div className="shrink-0 text-right">
                <p className="leading-tight">{r.detail}</p>
                <p className="text-xs text-muted-foreground">{r.when}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function dateSpan(dates: string[]): string {
  if (dates.length <= 2) return dates.map((d) => formatDate(d)).join(", ");
  return `${formatDate(dates[0])} and ${dates.length - 1} more days`;
}

/** One line for the Post dialog, or null when there is nothing to warn about. */
export function reviewWarning(review: PayrollRunReview | undefined): string | null {
  if (!review) return null;
  const parts: string[] = [];
  if (review.issues.length) {
    parts.push(`${review.issues.length} discrepanc${review.issues.length === 1 ? "y" : "ies"}`);
  }
  if (review.pending.length) {
    parts.push(`${review.pending.length} pending approval${review.pending.length === 1 ? "" : "s"}`);
  }
  return parts.length ? parts.join(" and ") : null;
}

export function RunReviewPanel({ code }: { code: string }) {
  const review = usePayrollRunReview(code);

  return (
    <CardWithHeader title="Discrepancies and Pending Approvals" icon={<ClipboardCheck />}>
      {review.isLoading ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Skeleton className="h-32" />
          <Skeleton className="h-32" />
        </div>
      ) : review.isError || !review.data ? (
        <div className="flex items-center justify-between gap-3 text-sm">
          <p className="text-destructive">Could not check this run for discrepancies.</p>
          <Button variant="outline" size="sm" onClick={() => review.refetch()}>
            Try again
          </Button>
        </div>
      ) : (
        <>
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <ReviewList
              title="Discrepancies"
              icon={<AlertTriangle className="h-4 w-4 text-muted-foreground" />}
              empty="No absences, lates, undertime or missing logs."
              labels={ISSUE_LABEL}
              rows={review.data.issues.map((i) => ({
                key: `${i.employee}-${i.date}-${i.type}`,
                employee: i.employee,
                name: i.name,
                type: i.type,
                when: formatDate(i.date),
                detail: i.detail,
              }))}
            />
            <ReviewList
              title="Pending approvals"
              icon={<Clock className="h-4 w-4 text-muted-foreground" />}
              empty="No requests waiting in this period."
              labels={REQUEST_LABEL}
              rows={review.data.pending.map((p) => ({
                key: p.id,
                employee: p.employee,
                name: p.name,
                type: p.type,
                when: dateSpan(p.dates),
                detail: REQUEST_LABEL[p.type],
              }))}
            />
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            Logs are as of the last time this run was generated. Approving a request changes pay only
            after you regenerate.
          </p>
        </>
      )}
    </CardWithHeader>
  );
}
