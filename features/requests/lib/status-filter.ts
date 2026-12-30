import { consultationRequestStatusLabel } from "./format"
import {
  APPOINTMENT_REQUEST_STATUSES,
  type AppointmentRequestStatus,
} from "../../../types/appointmentRequest"

export function isAppointmentRequestStatus(
  value: string
): value is AppointmentRequestStatus {
  return (APPOINTMENT_REQUEST_STATUSES as readonly string[]).includes(value)
}

/**
 * Normalize and validate a requested status filter value.
 * Returns `"all"` when unset or `"all"`, the canonical enum value when valid,
 * or `null` when unrecognized (callers should return 0 rows rather than all).
 */
export function normalizeAppointmentStatusFilter(
  status: string | undefined
): AppointmentRequestStatus | "all" | null {
  if (!status) return "all"
  const normalized = status.trim().toLowerCase()
  if (!normalized || normalized === "all") return "all"
  return isAppointmentRequestStatus(normalized) ? normalized : null
}

/**
 * Resolve stored `appointment_status` enum values that match a free-text search
 * by either raw enum value (e.g. `rescheduled`, `cancelled`) or displayed label
 * (e.g. `Rescheduled`, `Declined`, `Approved`). Avoids `status.ilike` which
 * fails on Postgres enum columns (`42883`).
 */
export function matchAppointmentStatusesForSearch(
  query: string
): AppointmentRequestStatus[] {
  const needle = query.trim().toLowerCase()
  if (!needle) return []
  return APPOINTMENT_REQUEST_STATUSES.filter((status) => {
    const label = consultationRequestStatusLabel(status).toLowerCase()
    return status.includes(needle) || label.includes(needle)
  })
}

/**
 * Build PostgREST `.or(...)` filter clauses for consultation request search.
 * Never emits `status.ilike.*` against the Postgres `appointment_status` enum.
 */
export function buildAppointmentSearchOrParts(params: {
  escapedQuery: string
  patientIds: readonly string[]
}): string[] {
  const { escapedQuery, patientIds } = params
  if (!escapedQuery) return []

  const pattern = `%${escapedQuery}%`
  const matchingStatuses = matchAppointmentStatusesForSearch(escapedQuery)
  const orParts = [
    `reason.ilike.${pattern}`,
    `location.ilike.${pattern}`,
  ]
  if (matchingStatuses.length > 0) {
    orParts.push(`status.in.(${matchingStatuses.join(",")})`)
  }
  if (/^\d+$/.test(escapedQuery)) {
    orParts.push(`queue_number.eq.${escapedQuery}`)
  }
  if (patientIds.length > 0) {
    orParts.push(`patient_id.in.(${patientIds.join(",")})`)
  }
  return orParts
}
