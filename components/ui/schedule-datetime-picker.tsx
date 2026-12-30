"use client"

import * as React from "react"
import { format } from "date-fns"
import {
  IconChevronLeft,
  IconChevronRight,
  IconClock,
} from "@tabler/icons-react"

import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { manilaPartsFromIso } from "@/lib/health/clinic-datetime"
import { cn } from "@/lib/utils"

type ParsedTime = {
  hour12: number // 1..12
  minute: number // 0..59
  period: "AM" | "PM"
}

function parseIsoDate(value: string | null | undefined): Date | undefined {
  if (!value) return undefined
  const match = value.trim().match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (!match) return undefined
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (!year || month < 1 || month > 12 || day < 1 || day > 31) return undefined
  const date = new Date(year, month - 1, day, 12, 0, 0)
  return Number.isNaN(date.getTime()) ? undefined : date
}

function toIsoDate(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, "0")
  const day = String(date.getDate()).padStart(2, "0")
  return `${year}-${month}-${day}`
}

function parseTime24(value: string | null | undefined): ParsedTime | null {
  if (!value) return null
  const match = value.trim().match(/^(\d{1,2}):(\d{2})/)
  if (!match) return null
  const hour24 = Number(match[1])
  const minute = Number(match[2])
  if (
    !Number.isFinite(hour24) ||
    !Number.isFinite(minute) ||
    hour24 < 0 ||
    hour24 > 23 ||
    minute < 0 ||
    minute > 59
  ) {
    return null
  }
  const period: "AM" | "PM" = hour24 >= 12 ? "PM" : "AM"
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12
  return { hour12, minute, period }
}

function toHour24(hour12: number, period: "AM" | "PM"): number {
  let h = hour12 % 12
  if (period === "PM") h += 12
  return h
}

function toTime24(parsed: ParsedTime): string {
  const hour24 = toHour24(parsed.hour12, parsed.period)
  return `${String(hour24).padStart(2, "0")}:${String(parsed.minute).padStart(2, "0")}`
}

function formatTime12(parsed: ParsedTime): string {
  return `${String(parsed.hour12).padStart(2, "0")}:${String(parsed.minute).padStart(2, "0")} ${parsed.period}`
}

function getClinicNow(): {
  todayIso: string
  todayDate: Date
  hour24: number
  minute: number
} {
  const parts = manilaPartsFromIso(new Date().toISOString())
  const todayDate = parseIsoDate(parts.date) ?? new Date()
  const [hStr = "0", mStr = "0"] = parts.time.split(":")
  return {
    todayIso: parts.date || toIsoDate(todayDate),
    todayDate,
    hour24: Number(hStr) || 0,
    minute: Number(mStr) || 0,
  }
}

/** Returns true if the given YYYY-MM-DD + optional HH:mm is strictly in the past (Asia/Manila). */
export function isPastClinicSlot(dateIso: string, time24?: string | null): boolean {
  const trimmedDate = dateIso.trim()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmedDate)) return false
  const now = getClinicNow()
  if (trimmedDate < now.todayIso) return true
  if (trimmedDate > now.todayIso) return false
  const trimmedTime = time24?.trim().slice(0, 5) ?? ""
  if (!/^\d{2}:\d{2}$/.test(trimmedTime)) return false
  const [h, m] = trimmedTime.split(":").map(Number)
  return h * 60 + m < now.hour24 * 60 + now.minute
}

function nextAvailableTimeForToday(nowHour24: number, nowMinute: number): ParsedTime {
  const totalMinutes = Math.min(23 * 60 + 59, nowHour24 * 60 + nowMinute)
  const h24 = Math.floor(totalMinutes / 60)
  const m = totalMinutes % 60
  return {
    hour12: h24 % 12 === 0 ? 12 : h24 % 12,
    minute: m,
    period: h24 >= 12 ? "PM" : "AM",
  }
}

const HOURS_12 = Array.from({ length: 12 }, (_, index) => index + 1)
const MINUTES_60 = Array.from({ length: 60 }, (_, index) => index)
const PERIODS = ["AM", "PM"] as const

const WEEKDAY_INITIALS = ["S", "M", "T", "W", "T", "F", "S"] as const

export type ScheduleDateTimePickerProps = {
  id?: string
  date: string
  time: string
  onChange: (next: { date: string; time: string }) => void
  /** Action label on the primary button inside the popover. Defaults to "Reschedule". */
  confirmLabel?: string
  placeholder?: string
  disabled?: boolean
  /** When true, time is optional when confirming (date-only reschedule allowed). */
  timeOptional?: boolean
  /** Disable past dates and past times for today. Defaults to true. */
  disablePast?: boolean
  className?: string
  align?: "start" | "center" | "end"
}

/**
 * Combined modern Date + Set Time popover picker for rescheduling.
 * Prevents selecting past dates and past times on the current day.
 */
export function ScheduleDateTimePicker({
  id,
  date,
  time,
  onChange,
  confirmLabel = "Reschedule",
  placeholder = "Schedule",
  disabled = false,
  timeOptional = false,
  disablePast = true,
  className,
  align = "start",
}: ScheduleDateTimePickerProps) {
  const [open, setOpen] = React.useState(false)
  const [clinicNow, setClinicNow] = React.useState(() => getClinicNow())

  const committedDate = React.useMemo(() => parseIsoDate(date), [date])
  const committedTime = React.useMemo(() => parseTime24(time), [time])

  const [draftDate, setDraftDate] = React.useState<Date | undefined>(committedDate)
  const [draftTime, setDraftTime] = React.useState<ParsedTime | null>(committedTime)
  const [month, setMonth] = React.useState<Date>(
    () => committedDate ?? clinicNow.todayDate
  )

  React.useEffect(() => {
    if (!open) return
    const freshNow = getClinicNow()
    setClinicNow(freshNow)

    const initialDate =
      committedDate &&
      (!disablePast || toIsoDate(committedDate) >= freshNow.todayIso)
        ? committedDate
        : undefined
    let initialTime = committedTime
    if (
      disablePast &&
      initialDate &&
      toIsoDate(initialDate) === freshNow.todayIso &&
      initialTime
    ) {
      const h24 = toHour24(initialTime.hour12, initialTime.period)
      if (h24 * 60 + initialTime.minute < freshNow.hour24 * 60 + freshNow.minute) {
        initialTime = nextAvailableTimeForToday(freshNow.hour24, freshNow.minute)
      }
    }

    setDraftDate(initialDate)
    setDraftTime(initialTime)
    setMonth(initialDate ?? freshNow.todayDate)
  }, [open, committedDate, committedTime, disablePast])

  const draftDateIso = draftDate ? toIsoDate(draftDate) : ""
  const isTodaySelected = Boolean(
    disablePast && draftDateIso && draftDateIso === clinicNow.todayIso
  )

  const isPeriodDisabled = (period: "AM" | "PM") => {
    if (!isTodaySelected) return false
    return period === "AM" && clinicNow.hour24 >= 12
  }

  const isHourDisabled = (hour12: number, period: "AM" | "PM") => {
    if (!isTodaySelected) return false
    const h24 = toHour24(hour12, period)
    return h24 < clinicNow.hour24
  }

  const isMinuteDisabled = (
    minute: number,
    hour12: number,
    period: "AM" | "PM"
  ) => {
    if (!isTodaySelected) return false
    const h24 = toHour24(hour12, period)
    if (h24 < clinicNow.hour24) return true
    if (h24 === clinicNow.hour24) return minute < clinicNow.minute
    return false
  }

  const isPrevMonthDisabled = React.useMemo(() => {
    if (!disablePast) return false
    const prevEnd = new Date(month.getFullYear(), month.getMonth(), 0, 12, 0, 0)
    return prevEnd < clinicNow.todayDate
  }, [disablePast, month, clinicNow.todayDate])

  function handleSelectDay(day: Date | undefined) {
    if (!day) return
    const normalized = new Date(
      day.getFullYear(),
      day.getMonth(),
      day.getDate(),
      12,
      0,
      0
    )
    const nextIso = toIsoDate(normalized)
    setDraftDate(normalized)
    setMonth(normalized)

    if (disablePast && nextIso === clinicNow.todayIso && draftTime) {
      const h24 = toHour24(draftTime.hour12, draftTime.period)
      if (h24 * 60 + draftTime.minute < clinicNow.hour24 * 60 + clinicNow.minute) {
        setDraftTime(
          nextAvailableTimeForToday(clinicNow.hour24, clinicNow.minute)
        )
      }
    }
  }

  function updateDraftTime(patch: Partial<ParsedTime>) {
    setDraftTime((prev) => {
      const fallback = isTodaySelected
        ? nextAvailableTimeForToday(clinicNow.hour24, clinicNow.minute)
        : { hour12: 8, minute: 0, period: "AM" as const }
      const next: ParsedTime = { ...(prev ?? fallback), ...patch }
      if (isTodaySelected) {
        const h24 = toHour24(next.hour12, next.period)
        if (h24 * 60 + next.minute < clinicNow.hour24 * 60 + clinicNow.minute) {
          if (patch.period === "PM" && h24 < clinicNow.hour24) {
            return nextAvailableTimeForToday(clinicNow.hour24, clinicNow.minute)
          }
          if (h24 === clinicNow.hour24 && next.minute < clinicNow.minute) {
            return { ...next, minute: clinicNow.minute }
          }
          return nextAvailableTimeForToday(clinicNow.hour24, clinicNow.minute)
        }
      }
      return next
    })
  }

  function handleClear() {
    setDraftDate(undefined)
    setDraftTime(null)
    onChange({ date: "", time: "" })
  }

  const draftSlotValid = React.useMemo(() => {
    if (!draftDate) return false
    if (!timeOptional && !draftTime) return false
    if (disablePast) {
      if (isPastClinicSlot(draftDateIso, draftTime ? toTime24(draftTime) : "")) {
        return false
      }
    }
    return true
  }, [draftDate, draftTime, draftDateIso, timeOptional, disablePast])

  function handleConfirm() {
    if (!draftDate || !draftSlotValid) return
    onChange({
      date: toIsoDate(draftDate),
      time: draftTime ? toTime24(draftTime) : "",
    })
    setOpen(false)
  }

  const triggerLabel = React.useMemo(() => {
    if (!committedDate) return placeholder
    const dateText = format(committedDate, "MMM d, yyyy")
    if (committedTime) return `${dateText} · ${formatTime12(committedTime)}`
    return dateText
  }, [committedDate, committedTime, placeholder])

  const activePeriod = draftTime?.period ?? (isTodaySelected && clinicNow.hour24 >= 12 ? "PM" : "AM")
  const activeHour = draftTime?.hour12 ?? (isTodaySelected ? nextAvailableTimeForToday(clinicNow.hour24, clinicNow.minute).hour12 : 8)

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        id={id}
        type="button"
        disabled={disabled}
        className={cn(
          "flex h-10 w-full min-w-0 items-center justify-between gap-2 rounded-xl border border-input bg-input/30 px-3.5 py-2 text-left text-sm transition-colors outline-none",
          "hover:border-foreground/20 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50",
          "disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50",
          className
        )}
      >
        <span className="inline-flex min-w-0 flex-1 items-center gap-2">
          <IconClock
            className="size-4 shrink-0 text-muted-foreground"
            stroke={1.75}
            aria-hidden
          />
          <span
            className={cn(
              "truncate tabular-nums",
              committedDate ? "font-medium text-foreground" : "text-muted-foreground"
            )}
          >
            {triggerLabel}
          </span>
        </span>
      </PopoverTrigger>

      <PopoverContent
        align={align}
        sideOffset={6}
        className="w-[312px] gap-0 overflow-hidden rounded-2xl border border-border/70 bg-popover p-0 shadow-xl ring-0"
      >
        {/* Calendar section */}
        <div className="p-4 pb-3">
          {/* Month header */}
          <div className="mb-3 flex items-center justify-between gap-2">
            <button
              type="button"
              disabled={isPrevMonthDisabled}
              aria-label="Previous month"
              onClick={() =>
                setMonth(
                  (prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1)
                )
              }
              className="inline-flex size-8 items-center justify-center rounded-lg border border-border/80 bg-background text-foreground shadow-2xs transition-colors hover:bg-muted/60 disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-background outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <IconChevronLeft className="size-4" stroke={2} aria-hidden />
            </button>

            <span className="text-sm font-semibold tracking-tight text-foreground">
              {format(month, "MMM yyyy")}
            </span>

            <button
              type="button"
              aria-label="Next month"
              onClick={() =>
                setMonth(
                  (prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1)
                )
              }
              className="inline-flex size-8 items-center justify-center rounded-lg border border-border/80 bg-background text-foreground shadow-2xs transition-colors hover:bg-muted/60 outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <IconChevronRight className="size-4" stroke={2} aria-hidden />
            </button>
          </div>

          <Calendar
            mode="single"
            weekStartsOn={0}
            selected={draftDate}
            onSelect={handleSelectDay}
            month={month}
            onMonthChange={setMonth}
            disabled={disablePast ? { before: clinicNow.todayDate } : undefined}
            hideNavigation
            autoFocus
            formatters={{
              formatWeekdayName: (d) => WEEKDAY_INITIALS[d.getDay()] ?? "",
            }}
            className="w-full p-0 [--cell-radius:0.5rem] [--cell-size:2.25rem]"
            classNames={{
              root: "w-full",
              months: "w-full",
              month: "w-full gap-1.5",
              month_caption: "hidden",
              nav: "hidden",
              weekdays: "grid grid-cols-7",
              weekday:
                "flex h-8 items-center justify-center text-xs font-semibold text-foreground select-none",
              week: "mt-0.5 grid grid-cols-7",
              day: "flex items-center justify-center p-0.5 text-center select-none [&>button]:size-8 [&>button]:min-w-0 [&>button]:rounded-lg [&>button]:text-[13px] [&>button]:font-medium [&>button]:tabular-nums [&>button[data-selected-single=true]]:font-semibold",
              today:
                "rounded-lg bg-transparent [&>button]:border [&>button]:border-primary/50 [&>button]:font-semibold [&>button]:text-primary [&>button[data-selected-single=true]]:border-primary [&>button[data-selected-single=true]]:text-primary-foreground",
              outside:
                "text-muted-foreground/40 [&>button]:text-muted-foreground/40",
              disabled:
                "cursor-not-allowed text-muted-foreground/35 [&>button]:pointer-events-auto [&>button]:cursor-not-allowed [&>button]:text-muted-foreground/35 [&>button]:line-through [&>button]:decoration-muted-foreground/30 [&>button]:opacity-100 [&>button]:hover:bg-transparent",
            }}
          />
        </div>

        {/* Set Time section */}
        <div className="flex items-center justify-between gap-2 border-t border-border/70 px-4 py-3">
          <span className="text-xs font-semibold text-foreground">
            Set Time
          </span>
          <div className="flex items-center gap-1">
            {/* Hour */}
            <Select
              value={draftTime ? String(draftTime.hour12) : ""}
              onValueChange={(val) => {
                if (!val) return
                updateDraftTime({ hour12: Number(val) })
              }}
            >
              <SelectTrigger
                aria-label="Hour"
                size="sm"
                className="h-8 w-[60px] gap-1 rounded-lg border-border/70 bg-muted/40 px-2 text-xs font-medium tabular-nums"
              >
                <SelectValue placeholder="--">
                  {draftTime ? String(draftTime.hour12).padStart(2, "0") : "--"}
                </SelectValue>
              </SelectTrigger>
              <SelectContent className="max-h-52 min-w-[72px] rounded-xl p-1">
                {HOURS_12.map((h) => (
                  <SelectItem
                    key={h}
                    value={String(h)}
                    disabled={isHourDisabled(h, activePeriod)}
                    className="rounded-lg py-1.5 text-xs tabular-nums data-disabled:pointer-events-auto data-disabled:cursor-not-allowed data-disabled:hover:bg-transparent data-disabled:focus:bg-transparent"
                  >
                    {String(h).padStart(2, "0")}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {/* Minute */}
            <Select
              value={draftTime ? String(draftTime.minute) : ""}
              onValueChange={(val) => {
                if (val == null || val === "") return
                updateDraftTime({ minute: Number(val) })
              }}
            >
              <SelectTrigger
                aria-label="Minute"
                size="sm"
                className="h-8 w-[66px] gap-1 rounded-lg border-border/70 bg-muted/40 px-2 text-xs font-medium tabular-nums"
              >
                <SelectValue placeholder=": --">
                  {draftTime
                    ? `:${String(draftTime.minute).padStart(2, "0")}`
                    : ":--"}
                </SelectValue>
              </SelectTrigger>
              <SelectContent className="max-h-52 min-w-[76px] rounded-xl p-1">
                {MINUTES_60.map((m) => (
                  <SelectItem
                    key={m}
                    value={String(m)}
                    disabled={isMinuteDisabled(m, activeHour, activePeriod)}
                    className="rounded-lg py-1.5 text-xs tabular-nums data-disabled:pointer-events-auto data-disabled:cursor-not-allowed data-disabled:hover:bg-transparent data-disabled:focus:bg-transparent"
                  >
                    :{String(m).padStart(2, "0")}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {/* AM / PM */}
            <Select
              value={draftTime ? draftTime.period : ""}
              onValueChange={(val) => {
                if (val !== "AM" && val !== "PM") return
                updateDraftTime({ period: val })
              }}
            >
              <SelectTrigger
                aria-label="AM or PM"
                size="sm"
                className="h-8 w-[66px] gap-1 rounded-lg border-border/70 bg-muted/40 px-2 text-xs font-semibold"
              >
                <SelectValue placeholder="AM">
                  {draftTime ? draftTime.period : "--"}
                </SelectValue>
              </SelectTrigger>
              <SelectContent className="min-w-[72px] rounded-xl p-1">
                {PERIODS.map((p) => (
                  <SelectItem
                    key={p}
                    value={p}
                    disabled={isPeriodDisabled(p)}
                    className="rounded-lg py-1.5 text-xs font-semibold data-disabled:pointer-events-auto data-disabled:cursor-not-allowed data-disabled:hover:bg-transparent data-disabled:focus:bg-transparent"
                  >
                    {p}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Clear / Reschedule footer */}
        <div className="grid grid-cols-2 gap-2.5 border-t border-border/70 bg-muted/15 p-3">
          <Button
            type="button"
            variant="secondary"
            className="h-9 rounded-xl bg-muted/85 text-xs font-medium text-foreground shadow-none hover:bg-muted"
            disabled={!draftDate && !draftTime}
            onClick={handleClear}
          >
            Clear
          </Button>
          <Button
            type="button"
            className="h-9 rounded-xl text-xs font-medium shadow-none"
            disabled={!draftSlotValid}
            onClick={handleConfirm}
          >
            {confirmLabel}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}
