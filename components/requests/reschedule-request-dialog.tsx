"use client"

import { useEffect, useState } from "react"
import { useConfirm } from "@/components/feedback/confirm-provider"
import { appToast } from "@/lib/feedback/app-toast"
import { requestToasts } from "@/lib/feedback/toast-messages"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Field, FieldLabel } from "@/components/ui/field"
import {
  isPastClinicSlot,
  ScheduleDateTimePicker,
} from "@/components/ui/schedule-datetime-picker"
import { Textarea } from "@/components/ui/textarea"
import { rescheduleConsultationRequestAction } from "@/features/requests/actions"
import {
  formatRequestPreferred,
} from "@/features/requests/lib/format"
import { displayConsultationLabel } from "@/lib/health/consultation-display"
import { consultationProviderLabel } from "@/lib/health/consultation-workflow"
import type { AppointmentRequest } from "@/types/appointmentRequest"

export function RescheduleRequestDialog({
  open,
  onOpenChange,
  request,
  onUpdated,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  request: AppointmentRequest | null
  onUpdated: (request: AppointmentRequest) => void
}) {
  const { confirmPreset } = useConfirm()
  const [pending, setPending] = useState(false)
  const [rescheduleDate, setRescheduleDate] = useState("")
  const [rescheduleTime, setRescheduleTime] = useState("")
  const [rescheduleReason, setRescheduleReason] = useState("")
  const [baseline, setBaseline] = useState({ date: "", time: "" })

  useEffect(() => {
    if (!open || !request) return
    const nextDate = request.preferredDate ?? ""
    const nextTime = (request.preferredTime ?? "").slice(0, 5)
    setRescheduleDate(nextDate)
    setRescheduleTime(nextTime)
    setRescheduleReason("")
    setBaseline({ date: nextDate, time: nextTime })
    setPending(false)
    // Only reset when opening or switching to a different request ID.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- avoid wiping user edits when detail refresh resolves
  }, [open, request?.id])

  if (!request) return null

  const currentPreferred = formatRequestPreferred(
    request.preferredDate,
    request.preferredTime
  )
  const serviceLabel = displayConsultationLabel(
    request.service,
    request.reason
  )
  const preferredDate = rescheduleDate.trim()
  const preferredTime = rescheduleTime.trim().slice(0, 5)
  const effectiveTime = preferredTime || baseline.time
  const hasValidTime = !preferredTime || /^\d{2}:\d{2}$/.test(preferredTime)
  const isPastSlot = Boolean(
    preferredDate && isPastClinicSlot(preferredDate, effectiveTime)
  )
  const slotChanged =
    preferredDate !== baseline.date ||
    (Boolean(preferredTime) && preferredTime !== baseline.time)
  const hasReason = Boolean(rescheduleReason.trim())
  const canSave =
    slotChanged &&
    hasReason &&
    Boolean(preferredDate) &&
    hasValidTime &&
    !isPastSlot

  function handleSave() {
    const trimmed = rescheduleReason.trim()
    const nextDate = rescheduleDate.trim()
    // HTML time inputs may include seconds; API expects Manila HH:mm when provided.
    const nextTime = rescheduleTime.trim().slice(0, 5)
    if (!trimmed) {
      appToast.error({
        title: "Reschedule reason required",
        description: "A reschedule reason is required.",
      })
      return
    }
    if (!nextDate) {
      appToast.error({
        title: "Date required",
        description: "A new date is required.",
      })
      return
    }
    if (nextTime && !/^\d{2}:\d{2}$/.test(nextTime)) {
      appToast.error({
        title: "Invalid time",
        description: "Enter a valid time or leave it unchanged.",
      })
      return
    }
    if (isPastClinicSlot(nextDate, nextTime || baseline.time)) {
      appToast.error({
        title: "Past date or time",
        description: "Please choose a current or upcoming date and time.",
      })
      return
    }

    // Await the mutation inside onConfirm (do not wrap in startTransition) so
    // nested AlertDialog confirm finishes before closing — otherwise the save
    // can be abandoned when dialogs unmount.
    setPending(true)
    void confirmPreset("reschedule", {
      pendingLabel: "Saving…",
      onConfirm: async () => {
        const result = await rescheduleConsultationRequestAction({
          id: request!.id,
          preferredDate: nextDate,
          preferredTime: nextTime || baseline.time || undefined,
          reason: trimmed,
        })
        if (!result.ok) {
          throw new Error(result.error)
        }
        requestToasts.rescheduled()
        onUpdated(result.data)
        onOpenChange(false)
      },
    }).finally(() => setPending(false))
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-0 overflow-hidden p-0 sm:max-w-md">
        <DialogHeader className="shrink-0 gap-1.5 border-b border-border px-6 py-5 pr-12 text-left">
          <DialogTitle>Reschedule consultation request</DialogTitle>
          <DialogDescription>
            Propose a new preferred slot. A reason is required and stays on the
            request record.
          </DialogDescription>
        </DialogHeader>

        <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain px-6 py-5">
          <div className="space-y-1.5 text-sm">
            <p>
              <span className="text-muted-foreground">Patient:</span>{" "}
              <span className="font-medium text-foreground">
                {request.patientName}
              </span>
            </p>
            <p>
              <span className="text-muted-foreground">Specialty:</span>{" "}
              {consultationProviderLabel(request.providerType)}
            </p>
            {serviceLabel !== "—" ? (
              <p>
                <span className="text-muted-foreground">Service:</span>{" "}
                {serviceLabel}
              </p>
            ) : null}
            <p>
              <span className="text-muted-foreground">Current preferred:</span>{" "}
              {currentPreferred}
            </p>
          </div>

          <Field className="gap-2">
            <FieldLabel htmlFor="reschedule-schedule">
              New schedule{" "}
              <span className="font-normal text-muted-foreground">
                (time optional)
              </span>
            </FieldLabel>
            <ScheduleDateTimePicker
              id="reschedule-schedule"
              date={rescheduleDate}
              time={rescheduleTime}
              onChange={({ date: nextDate, time: nextTime }) => {
                setRescheduleDate(nextDate)
                setRescheduleTime(nextTime)
              }}
              confirmLabel="Reschedule"
              placeholder="Schedule"
              timeOptional
              disablePast
              disabled={pending}
            />
          </Field>

          <Field className="gap-2">
            <FieldLabel htmlFor="reschedule-reason">
              Reschedule reason
            </FieldLabel>
            <Textarea
              id="reschedule-reason"
              value={rescheduleReason}
              onChange={(event) => setRescheduleReason(event.target.value)}
              rows={4}
              disabled={pending}
              aria-required
              placeholder="Explain why this request is being rescheduled"
              className="min-h-24 resize-none shadow-none"
            />
          </Field>
        </div>

        <DialogFooter className="shrink-0 gap-2 border-t border-border bg-muted/10 px-6 py-4 sm:justify-end">
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            className="border-border/70"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            disabled={pending || !canSave}
            onClick={handleSave}
          >
            {pending ? "Saving…" : "Reschedule"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
