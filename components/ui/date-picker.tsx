"use client"

import * as React from "react"
import { addDays, format, isSameDay } from "date-fns"
import {
  IconCalendarEvent,
  IconChevronLeft,
  IconChevronRight,
  IconX,
} from "@tabler/icons-react"

import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { cn } from "@/lib/utils"

function parseIsoDate(value: string | null | undefined): Date | undefined {
  if (!value) return undefined
  const match = value.trim().match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (!match) return undefined
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (!year || month < 1 || month > 12 || day < 1 || day > 31) return undefined
  // Noon avoids DST/timezone edge cases flipping the calendar day.
  const date = new Date(year, month - 1, day, 12, 0, 0)
  return Number.isNaN(date.getTime()) ? undefined : date
}

function toIsoDate(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, "0")
  const day = String(date.getDate()).padStart(2, "0")
  return `${year}-${month}-${day}`
}

function normalizeLocalNoon(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12, 0, 0)
}

const MONTH_LABELS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const

export type DatePickerProps = {
  id?: string
  name?: string
  value?: string
  defaultValue?: string
  onChange?: (value: string) => void
  placeholder?: string
  disabled?: boolean
  required?: boolean
  clearable?: boolean
  min?: string
  max?: string
  className?: string
  align?: "start" | "center" | "end"
  "aria-label"?: string
  "aria-invalid"?: boolean | "true" | "false"
  "aria-describedby"?: string
}

/**
 * Modern calendar date picker backed by react-day-picker + Base UI Popover.
 * Features quick-select preset pills (Today, Tomorrow, In 2 days), rounded
 * square day cells, bordered navigation arrows, and Remove / Done actions.
 * Exposes the same `YYYY-MM-DD` string value contract as `<input type="date">`.
 */
export function DatePicker({
  id,
  name,
  value,
  defaultValue,
  onChange,
  placeholder = "Select date",
  disabled = false,
  required = false,
  clearable,
  min,
  max,
  className,
  align = "start",
  "aria-label": ariaLabel,
  "aria-invalid": ariaInvalid,
  "aria-describedby": ariaDescribedBy,
}: DatePickerProps) {
  const isControlled = value !== undefined
  const [internalValue, setInternalValue] = React.useState(defaultValue ?? "")
  const [open, setOpen] = React.useState(false)

  const currentValue = isControlled ? (value ?? "") : internalValue
  const committedDate = React.useMemo(
    () => parseIsoDate(currentValue),
    [currentValue]
  )
  const minDate = React.useMemo(() => parseIsoDate(min), [min])
  const maxDate = React.useMemo(() => parseIsoDate(max), [max])

  const [draftDate, setDraftDate] = React.useState<Date | undefined>(
    committedDate
  )
  const [month, setMonth] = React.useState<Date>(
    () => committedDate ?? normalizeLocalNoon(new Date())
  )
  const [pickerView, setPickerView] = React.useState<"days" | "months">("days")

  React.useEffect(() => {
    if (open) {
      setDraftDate(committedDate)
      setMonth(committedDate ?? normalizeLocalNoon(new Date()))
      setPickerView("days")
    }
  }, [open, committedDate])

  const canClear = (clearable ?? !required) && Boolean(currentValue) && !disabled

  const disabledMatcher = React.useMemo(() => {
    if (!minDate && !maxDate) return undefined
    return (day: Date) => {
      const normalized = normalizeLocalNoon(day)
      if (minDate && normalized < minDate) return true
      if (maxDate && normalized > maxDate) return true
      return false
    }
  }, [minDate, maxDate])

  const presets = React.useMemo(() => {
    const today = normalizeLocalNoon(new Date())
    return [
      { label: "Today", date: today },
      { label: "Tomorrow", date: addDays(today, 1) },
      { label: "In 2 days", date: addDays(today, 2) },
    ]
  }, [])

  function commit(next: string) {
    if (!isControlled) setInternalValue(next)
    onChange?.(next)
  }

  function handleSelectDay(day: Date | undefined) {
    if (!day) return
    const normalized = normalizeLocalNoon(day)
    setDraftDate(normalized)
    setMonth(normalized)
  }

  function handleSelectPreset(presetDate: Date) {
    if (disabledMatcher?.(presetDate)) return
    setDraftDate(presetDate)
    setMonth(presetDate)
    setPickerView("days")
  }

  function handleDone() {
    if (draftDate) {
      commit(toIsoDate(draftDate))
    }
    setOpen(false)
  }

  function handleRemove() {
    if (!required) {
      setDraftDate(undefined)
      commit("")
    }
    setOpen(false)
  }

  const displayMonth = month.getMonth()
  const displayYear = month.getFullYear()
  const showFooter = Boolean(draftDate || committedDate)

  return (
    <>
      {name ? (
        <input type="hidden" name={name} value={currentValue} />
      ) : null}
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          id={id}
          type="button"
          disabled={disabled}
          aria-label={ariaLabel}
          aria-invalid={ariaInvalid}
          aria-describedby={ariaDescribedBy}
          className={cn(
            "flex h-9 w-full min-w-0 items-center justify-between gap-2 rounded-4xl border border-input bg-input/30 px-3 py-1 text-left text-sm transition-colors outline-none",
            "hover:border-foreground/20 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50",
            "disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50",
            "aria-invalid:border-destructive aria-invalid:ring-[3px] aria-invalid:ring-destructive/20",
            "dark:hover:bg-input/50 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40",
            className
          )}
        >
          <span
            className={cn(
              "min-w-0 flex-1 truncate tabular-nums",
              !committedDate && "text-muted-foreground"
            )}
          >
            {committedDate ? format(committedDate, "MMM d, yyyy") : placeholder}
          </span>
          <span className="flex shrink-0 items-center gap-1">
            {canClear ? (
              <span
                role="button"
                tabIndex={-1}
                aria-label="Clear date"
                onClick={(event) => {
                  event.preventDefault()
                  event.stopPropagation()
                  commit("")
                }}
                className="inline-flex size-4 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <IconX className="size-3" stroke={2} aria-hidden />
              </span>
            ) : null}
            <IconCalendarEvent
              className="size-4 shrink-0 text-muted-foreground"
              stroke={1.75}
              aria-hidden
            />
          </span>
        </PopoverTrigger>

        <PopoverContent
          align={align}
          sideOffset={6}
          className="w-[300px] gap-0 rounded-2xl border border-border/70 bg-popover p-4 shadow-xl ring-0"
        >
          {/* Quick-select preset pills */}
          <div className="mb-3.5 flex items-center gap-1.5">
            {presets.map((preset) => {
              const isPresetDisabled = Boolean(disabledMatcher?.(preset.date))
              const isPresetActive = Boolean(
                draftDate && isSameDay(draftDate, preset.date)
              )
              return (
                <button
                  key={preset.label}
                  type="button"
                  disabled={isPresetDisabled}
                  onClick={() => handleSelectPreset(preset.date)}
                  className={cn(
                    "rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors outline-none",
                    "focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-45",
                    isPresetActive
                      ? "bg-primary/12 text-primary ring-1 ring-primary/30"
                      : "bg-muted/80 text-foreground hover:bg-muted"
                  )}
                >
                  {preset.label}
                </button>
              )
            })}
          </div>

          {/* Month / Year header with bordered square nav arrows */}
          <div className="mb-3 flex items-center justify-between gap-2">
            <button
              type="button"
              aria-label={pickerView === "days" ? "Previous month" : "Previous year"}
              onClick={() =>
                setMonth((prev) =>
                  pickerView === "days"
                    ? new Date(prev.getFullYear(), prev.getMonth() - 1, 1)
                    : new Date(prev.getFullYear() - 1, prev.getMonth(), 1)
                )
              }
              className="inline-flex size-8 items-center justify-center rounded-lg border border-border/80 bg-background text-foreground shadow-2xs transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring outline-none"
            >
              <IconChevronLeft className="size-4" stroke={2} aria-hidden />
            </button>

            <button
              type="button"
              onClick={() =>
                setPickerView((v) => (v === "days" ? "months" : "days"))
              }
              className="rounded-lg px-2.5 py-1 text-sm font-semibold tracking-tight text-foreground transition-colors hover:bg-muted/70 focus-visible:ring-2 focus-visible:ring-ring outline-none"
              title={
                pickerView === "days"
                  ? "Click to pick month or year"
                  : "Back to calendar"
              }
            >
              {pickerView === "days"
                ? format(month, "MMMM yyyy")
                : String(displayYear)}
            </button>

            <button
              type="button"
              aria-label={pickerView === "days" ? "Next month" : "Next year"}
              onClick={() =>
                setMonth((prev) =>
                  pickerView === "days"
                    ? new Date(prev.getFullYear(), prev.getMonth() + 1, 1)
                    : new Date(prev.getFullYear() + 1, prev.getMonth(), 1)
                )
              }
              className="inline-flex size-8 items-center justify-center rounded-lg border border-border/80 bg-background text-foreground shadow-2xs transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring outline-none"
            >
              <IconChevronRight className="size-4" stroke={2} aria-hidden />
            </button>
          </div>

          {pickerView === "months" ? (
            <div className="grid grid-cols-3 gap-1.5 py-2">
              {MONTH_LABELS.map((label, monthIndex) => {
                const isCurrentMonth = monthIndex === displayMonth
                return (
                  <button
                    key={label}
                    type="button"
                    onClick={() => {
                      setMonth(new Date(displayYear, monthIndex, 1))
                      setPickerView("days")
                    }}
                    className={cn(
                      "rounded-lg py-2 text-xs font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      isCurrentMonth
                        ? "bg-primary text-primary-foreground font-semibold"
                        : "text-foreground hover:bg-muted"
                    )}
                  >
                    {label}
                  </button>
                )
              })}
            </div>
          ) : (
            <Calendar
              mode="single"
              weekStartsOn={1}
              selected={draftDate}
              onSelect={handleSelectDay}
              month={month}
              onMonthChange={setMonth}
              disabled={disabledMatcher}
              hideNavigation
              autoFocus
              className="w-full p-0 [--cell-radius:0.5rem] [--cell-size:2.25rem]"
              classNames={{
                root: "w-full",
                months: "w-full",
                month: "w-full gap-2",
                month_caption: "hidden",
                nav: "hidden",
                weekdays: "grid grid-cols-7",
                weekday:
                  "flex h-8 items-center justify-center text-xs font-medium text-muted-foreground/80 select-none",
                week: "mt-1 grid grid-cols-7",
                day: "flex items-center justify-center p-0.5 text-center select-none [&>button]:size-8 [&>button]:min-w-0 [&>button]:rounded-lg [&>button]:text-[13px] [&>button]:font-medium [&>button]:tabular-nums [&>button[data-selected-single=true]]:font-semibold",
                today:
                  "rounded-lg bg-transparent [&>button]:border [&>button]:border-primary/50 [&>button]:font-semibold [&>button]:text-primary [&>button[data-selected-single=true]]:border-primary [&>button[data-selected-single=true]]:text-primary-foreground",
                outside:
                  "text-muted-foreground/45 [&>button]:text-muted-foreground/45",
              }}
            />
          )}

          {/* Remove / Done action buttons */}
          {showFooter ? (
            <div className="mt-4 grid grid-cols-2 gap-2.5">
              <Button
                type="button"
                variant="secondary"
                className="h-9 rounded-xl bg-muted/85 text-xs font-medium text-foreground shadow-none hover:bg-muted"
                onClick={handleRemove}
              >
                {required ? "Cancel" : "Remove"}
              </Button>
              <Button
                type="button"
                className="h-9 rounded-xl text-xs font-medium shadow-none"
                disabled={!draftDate}
                onClick={handleDone}
              >
                Done
              </Button>
            </div>
          ) : null}
        </PopoverContent>
      </Popover>
    </>
  )
}
