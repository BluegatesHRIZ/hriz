"use client";

import { DateField } from "@/components/ui/date-field";
import { Label } from "@/components/ui/label";

interface DateRangeFilterProps {
  from: string;
  to: string;
  onFromChange: (value: string) => void;
  onToChange: (value: string) => void;
  disabled?: boolean;
}

/**
 * Two paired date inputs used by attendance / leave / overtime reports.
 */
export function DateRangeFilter({
  from,
  to,
  onFromChange,
  onToChange,
  disabled,
}: DateRangeFilterProps) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <div className="space-y-1.5">
        <Label htmlFor="report-from">Date from</Label>
        <DateField
          id="report-from"
          value={from}
          disabled={disabled}
          onChange={onFromChange}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="report-to">Date to</Label>
        <DateField
          id="report-to"
          value={to}
          disabled={disabled}
          onChange={onToChange}
        />
      </div>
    </div>
  );
}
