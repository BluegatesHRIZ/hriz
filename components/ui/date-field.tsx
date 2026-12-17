"use client";

import { useId, useState } from "react";
import { CalendarIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { formatDate } from "@/lib/utils/format";

interface DateFieldProps {
  id?: string;
  /** YYYY-MM-DD, or "" when empty. */
  value: string;
  onChange: (value: string) => void;
  /** Earliest and latest selectable dates, YYYY-MM-DD. */
  min?: string;
  max?: string;
  disabled?: boolean;
  /** Offer a Clear button, for optional dates. */
  clearable?: boolean;
  placeholder?: string;
  className?: string;
}

function parse(value: string | undefined): Date | undefined {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value ?? "");
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : undefined;
}

/** The local calendar date as YYYY-MM-DD. */
export function toDateValue(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

/**
 * A stored date as a DateField value. Dates saved from a date input are UTC
 * midnight, so those are read in UTC; anything else is read as local time.
 */
export function dateToValue(value: Date | string | null | undefined): string {
  if (!value) return "";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const isUtcMidnight = date.getTime() % 86_400_000 === 0;
  return isUtcMidnight ? date.toISOString().slice(0, 10) : toDateValue(date);
}

/**
 * A date input that shows dates the way the rest of the app does. The browser's
 * own date input always follows the computer's format, so it can't.
 */
export function DateField({
  id,
  value,
  onChange,
  min,
  max,
  disabled,
  clearable,
  placeholder = "Pick a date",
  className,
}: DateFieldProps) {
  const [open, setOpen] = useState(false);
  const textId = useId();
  const selected = parse(value);
  const before = parse(min);
  const after = parse(max);
  const thisYear = new Date().getFullYear();

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          // The label names the button, so the chosen date is its description.
          aria-describedby={textId}
          type="button"
          variant="outline"
          disabled={disabled}
          className={cn(
            "w-full justify-start px-3 text-left font-normal",
            !selected && "text-muted-foreground",
            className,
          )}
        >
          <CalendarIcon className="h-4 w-4 shrink-0 opacity-60" />
          <span id={textId} className="truncate">{selected ? formatDate(selected) : placeholder}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          captionLayout="dropdown"
          startMonth={new Date(thisYear - 90, 0)}
          endMonth={new Date(thisYear + 10, 11)}
          defaultMonth={selected ?? before}
          selected={selected}
          disabled={[...(before ? [{ before }] : []), ...(after ? [{ after }] : [])]}
          onSelect={(date) => {
            // Clicking the chosen day again unselects it; keep it instead.
            if (date) onChange(toDateValue(date));
            setOpen(false);
          }}
          autoFocus
        />
        {clearable && selected && (
          <div className="border-t p-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="w-full"
              onClick={() => {
                onChange("");
                setOpen(false);
              }}
            >
              Clear
            </Button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
