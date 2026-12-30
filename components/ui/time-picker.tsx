"use client"

import * as React from "react"
import { IconClock, IconX } from "@tabler/icons-react"

import { Button } from "@/components/ui/button"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { cn } from "@/lib/utils"

type ParsedTime = {
  hour12: number // 1..12
  minute: number // 0..59
  period: "AM" | "PM"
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

function toTime24(parsed: ParsedTime): string {
  let hour24 = parsed.hour12 % 12
  if (parsed.period === "PM") hour24 += 12
  return `${String(hour24).padStart(2, "0")}:${String(parsed.minute).padStart(2, "0")}`
}

function formatTime12(parsed: ParsedTime): string {
  return `${String(parsed.hour12).padStart(2, "0")}:${String(parsed.minute).padStart(2, "0")} ${parsed.period}`
}

const HOURS_12 = Array.from({ length: 12 }, (_, index) => index + 1)
const MINUTES_60 = Array.from({ length: 60 }, (_, index) => index)
const PERIODS = ["AM", "PM"] as const

export type TimePickerProps = {
  id?: string
  name?: string
  value?: string
  defaultValue?: string
  onChange?: (value: string) => void
  placeholder?: string
  disabled?: boolean
  required?: boolean
  clearable?: boolean
  className?: string
  align?: "start" | "center" | "end"
  "aria-label"?: string
  "aria-invalid"?: boolean | "true" | "false"
  "aria-describedby"?: string
}

/**
 * Standard 3-column (Hour / Minute / AM-PM) time picker styled with the
 * modern rounded surface and primary theme colors matching `DatePicker`.
 * Exposes the same 24-hour `HH:mm` value contract as `<input type="time">`.
 */
export function TimePicker({
  id,
  name,
  value,
  defaultValue,
  onChange,
  placeholder = "Select time",
  disabled = false,
  required = false,
  clearable,
  className,
  align = "start",
  "aria-label": ariaLabel,
  "aria-invalid": ariaInvalid,
  "aria-describedby": ariaDescribedBy,
}: TimePickerProps) {
  const isControlled = value !== undefined
  const [internalValue, setInternalValue] = React.useState(defaultValue ?? "")
  const [open, setOpen] = React.useState(false)

  const currentValue = isControlled ? (value ?? "") : internalValue
  const committedTime = React.useMemo(
    () => parseTime24(currentValue),
    [currentValue]
  )

  const [draft, setDraft] = React.useState<ParsedTime | null>(committedTime)
  const hourListRef = React.useRef<HTMLDivElement>(null)
  const minuteListRef = React.useRef<HTMLDivElement>(null)

  React.useEffect(() => {
    if (!open) return
    setDraft(committedTime)
    // Center currently selected hour and minute in their scroll columns.
    const frame = window.requestAnimationFrame(() => {
      hourListRef.current
        ?.querySelector<HTMLElement>('[data-selected="true"]')
        ?.scrollIntoView({ block: "center" })
      minuteListRef.current
        ?.querySelector<HTMLElement>('[data-selected="true"]')
        ?.scrollIntoView({ block: "center" })
    })
    return () => window.cancelAnimationFrame(frame)
  }, [open, committedTime])

  const canClear =
    (clearable ?? !required) && Boolean(currentValue) && !disabled

  function commit(next: string) {
    if (!isControlled) setInternalValue(next)
    onChange?.(next)
  }

  function updateDraft(patch: Partial<ParsedTime>) {
    setDraft((prev) => {
      const base: ParsedTime = prev ?? { hour12: 8, minute: 0, period: "AM" }
      return { ...base, ...patch }
    })
  }

  function handleDone() {
    if (draft) {
      commit(toTime24(draft))
    }
    setOpen(false)
  }

  function handleRemove() {
    if (!required) {
      setDraft(null)
      commit("")
    }
    setOpen(false)
  }

  const showFooter = Boolean(draft || committedTime)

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
              !committedTime && "text-muted-foreground"
            )}
          >
            {committedTime ? formatTime12(committedTime) : placeholder}
          </span>
          <span className="flex shrink-0 items-center gap-1">
            {canClear ? (
              <span
                role="button"
                tabIndex={-1}
                aria-label="Clear time"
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
            <IconClock
              className="size-4 shrink-0 text-muted-foreground"
              stroke={1.75}
              aria-hidden
            />
          </span>
        </PopoverTrigger>

        <PopoverContent
          align={align}
          sideOffset={6}
          className="w-[244px] gap-0 rounded-2xl border border-border/70 bg-popover p-3 shadow-xl ring-0"
        >
          {/* Column headers */}
          <div className="mb-1.5 grid grid-cols-3 gap-1.5 text-center text-[11px] font-medium text-muted-foreground">
            <span>Hour</span>
            <span>Min</span>
            <span>Period</span>
          </div>

          {/* Standard 3-column scrollable picker */}
          <div className="grid grid-cols-3 gap-1.5">
            {/* Hours 01..12 */}
            <div
              ref={hourListRef}
              role="listbox"
              aria-label="Hour"
              className="flex h-52 flex-col gap-0.5 overflow-y-auto overscroll-contain rounded-xl bg-muted/30 p-1 [scrollbar-width:thin]"
            >
              {HOURS_12.map((hour) => {
                const selected = draft?.hour12 === hour
                return (
                  <button
                    key={hour}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    data-selected={selected ? "true" : undefined}
                    onClick={() => updateDraft({ hour12: hour })}
                    className={cn(
                      "flex h-8 w-full shrink-0 items-center justify-center rounded-lg text-[13px] font-medium tabular-nums transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      selected
                        ? "bg-primary font-semibold text-primary-foreground shadow-xs"
                        : "text-foreground hover:bg-muted"
                    )}
                  >
                    {String(hour).padStart(2, "0")}
                  </button>
                )
              })}
            </div>

            {/* Minutes 00..59 */}
            <div
              ref={minuteListRef}
              role="listbox"
              aria-label="Minute"
              className="flex h-52 flex-col gap-0.5 overflow-y-auto overscroll-contain rounded-xl bg-muted/30 p-1 [scrollbar-width:thin]"
            >
              {MINUTES_60.map((minute) => {
                const selected = draft?.minute === minute
                return (
                  <button
                    key={minute}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    data-selected={selected ? "true" : undefined}
                    onClick={() => updateDraft({ minute })}
                    className={cn(
                      "flex h-8 w-full shrink-0 items-center justify-center rounded-lg text-[13px] font-medium tabular-nums transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      selected
                        ? "bg-primary font-semibold text-primary-foreground shadow-xs"
                        : "text-foreground hover:bg-muted"
                    )}
                  >
                    {String(minute).padStart(2, "0")}
                  </button>
                )
              })}
            </div>

            {/* AM / PM */}
            <div
              role="listbox"
              aria-label="AM or PM"
              className="flex h-52 flex-col gap-1 rounded-xl bg-muted/30 p-1"
            >
              {PERIODS.map((period) => {
                const selected = (draft?.period ?? null) === period
                return (
                  <button
                    key={period}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    onClick={() => updateDraft({ period })}
                    className={cn(
                      "flex h-8 w-full shrink-0 items-center justify-center rounded-lg text-xs font-semibold transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      selected
                        ? "bg-primary text-primary-foreground shadow-xs"
                        : "text-foreground hover:bg-muted"
                    )}
                  >
                    {period}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Remove / Done footer matching DatePicker */}
          {showFooter ? (
            <div className="mt-3 grid grid-cols-2 gap-2 border-t border-border/60 pt-3">
              <Button
                type="button"
                variant="secondary"
                className="h-8 rounded-xl bg-muted/85 text-xs font-medium text-foreground shadow-none hover:bg-muted"
                onClick={handleRemove}
              >
                {required ? "Cancel" : "Remove"}
              </Button>
              <Button
                type="button"
                className="h-8 rounded-xl text-xs font-medium shadow-none"
                disabled={!draft}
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
