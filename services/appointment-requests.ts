import "server-only"

import type { SupabaseClient } from "@supabase/supabase-js"

import { getStaffAccess } from "@/lib/auth/access"
import { CAMPUS_CLINIC_ID } from "@/lib/auth/campus-clinic"
import { can } from "@/lib/auth/permissions"
import type { ClinicDesignation } from "@/lib/auth/types"
import {
  buildAppointmentSearchOrParts,
  isAppointmentRequestStatus,
  normalizeAppointmentStatusFilter,
} from "@/features/requests/lib/status-filter"
import { normalizeConsultationReason } from "@/lib/health/consultation-display"
import {
  consultationServiceLabel,
  parseConsultationProviderType,
  recommendComeEarly,
  resolveConsultationProviderType,
} from "@/lib/health/consultation-workflow"
import { manilaPartsFromIso as manilaParts } from "@/lib/health/clinic-datetime"
import { createClient } from "@/lib/supabase/server"
import {
  declineDuplicateOpenBookings,
  DUPLICATE_DECLINE_REASON,
} from "@/lib/health/appointment-double-booking"
import {
  admitWaitlistedAppointment,
  approveAppointmentReservation,
  releaseAppointmentReservation,
  rescheduleAppointmentReservation,
} from "@/lib/health/appointment-queue-actions"
import {
  APPOINTMENT_REQUEST_STATUSES,
  AppointmentRequestServiceError,
  type AdmitAppointmentRequestInput,
  type AppointmentRequest,
  type AppointmentRequestListParams,
  type AppointmentRequestListResult,
  type AppointmentRequestStats,
  type AppointmentRequestStatus,
  type ApproveAppointmentRequestInput,
  type DeclineAppointmentRequestInput,
  type RescheduleAppointmentRequestInput,
} from "@/types/appointmentRequest"

const DEFAULT_PAGE_SIZE = 20

type AppointmentRow = {
  id: string
  clinic_id: string | null
  doctor_id: string | null
  patient_id: string | null
  starts_at: string
  ends_at: string
  status: string
  reason: string | null
  location: string | null
  cancellation_reason: string | null
  provider_type: string | null
  queue_number: number | null
  queue_ticket_id: string | null
  waitlisted_at: string | null
  created_at: string
  updated_at: string
  patients:
    | {
        full_name: string | null
        student_id: string | null
        employee_id: string | null
        patient_type: string | null
        email: string | null
        phone: string | null
      }
    | {
        full_name: string | null
        student_id: string | null
        employee_id: string | null
        patient_type: string | null
        email: string | null
        phone: string | null
      }[]
    | null
  doctor:
    | { full_name: string | null; email: string | null }
    | { full_name: string | null; email: string | null }[]
    | null
}

function patientJoin(value: AppointmentRow["patients"]) {
  if (!value) return null
  return Array.isArray(value) ? (value[0] ?? null) : value
}

function doctorJoin(value: AppointmentRow["doctor"]) {
  if (!value) return null
  return Array.isArray(value) ? (value[0] ?? null) : value
}

function isStatus(value: string): value is AppointmentRequestStatus {
  return isAppointmentRequestStatus(value)
}

function mapError(error: { message: string; code?: string }): never {
  const message = error.message.toLowerCase()
  if (
    message.includes("fetch failed") ||
    message.includes("network") ||
    message.includes("failed to fetch")
  ) {
    throw new AppointmentRequestServiceError(
      "offline",
      "Unable to reach the database. Check your connection and try again."
    )
  }
  if (
    error.code === "42501" ||
    message.includes("permission denied") ||
    message.includes("row-level security")
  ) {
    throw new AppointmentRequestServiceError(
      "permission",
      "You do not have permission to manage appointment requests."
    )
  }
  if (error.code === "PGRST116" || message.includes("0 rows")) {
    throw new AppointmentRequestServiceError(
      "not_found",
      "Appointment request not found."
    )
  }
  throw new AppointmentRequestServiceError(
    "database",
    error.message || "A database error occurred."
  )
}

async function getClient(client?: SupabaseClient) {
  return client ?? (await createClient())
}

async function requireStaffActor() {
  const access = await getStaffAccess()
  if (!access?.hasClinicMembership) {
    throw new AppointmentRequestServiceError(
      "permission",
      "You must be signed in as clinic staff."
    )
  }
  if (!can(access.designation, "requests.table")) {
    throw new AppointmentRequestServiceError(
      "permission",
      "You do not have permission to manage consultation requests."
    )
  }
  return {
    userId: access.userId,
    fullName: access.fullName || access.email || "Clinic staff",
    designation: access.designation,
  }
}

/** Pending first, then waitlisted → rescheduled → others; soonest start within status. */
const REQUEST_STATUS_SORT_RANK: Record<AppointmentRequestStatus, number> = {
  pending: 0,
  waitlisted: 1,
  rescheduled: 2,
  confirmed: 3,
  in_progress: 4,
  completed: 5,
  cancelled: 6,
  no_show: 7,
}

function compareAppointmentRequestsForList(
  a: AppointmentRequest,
  b: AppointmentRequest
): number {
  const rank =
    (REQUEST_STATUS_SORT_RANK[a.status] ?? 99) -
    (REQUEST_STATUS_SORT_RANK[b.status] ?? 99)
  if (rank !== 0) return rank
  return new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime()
}

function mapRow(row: AppointmentRow): AppointmentRequest {
  if (!isStatus(row.status)) {
    throw new AppointmentRequestServiceError(
      "database",
      `Unexpected appointment status: ${row.status}`
    )
  }
  const patient = patientJoin(row.patients)
  const doctor = doctorJoin(row.doctor)
  const providerType = resolveConsultationProviderType(row.provider_type)
  const campusId =
    patient?.patient_type === "faculty"
      ? (patient.employee_id ?? patient.student_id)
      : (patient?.student_id ?? patient?.employee_id ?? null)
  const { date, time } = manilaParts(row.starts_at)
  // Prefer the patient's submitted chief complaint over the specialty default
  // ("General consultation" / "Dental consultation") written at booking time.
  const reason = normalizeConsultationReason(row.reason)
  const specialtyDefault = consultationServiceLabel(providerType)

  return {
    id: row.id,
    clinicId: row.clinic_id,
    doctorId: row.doctor_id,
    doctorName: doctor?.full_name?.trim() || doctor?.email?.trim() || null,
    patientId: row.patient_id,
    patientName: patient?.full_name?.trim() || "Unknown patient",
    studentId: campusId,
    email: patient?.email ?? null,
    phone: patient?.phone ?? null,
    providerType,
    service: reason || specialtyDefault,
    preferredDate: date,
    preferredTime: time,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    reason,
    status: row.status,
    location: row.location,
    cancellationReason: row.cancellation_reason,
    queueTicketId: row.queue_ticket_id,
    queueNumber: row.queue_number,
    waitlistedAt: row.waitlisted_at,
    recommendComeEarly: recommendComeEarly(row.queue_number),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

const SELECT_WITH_JOINS = `
  id, clinic_id, doctor_id, patient_id, starts_at, ends_at, status, reason,
  location, cancellation_reason, provider_type, queue_number, queue_ticket_id,
  waitlisted_at, created_at, updated_at,
  patients:patient_id ( full_name, student_id, employee_id, patient_type, email, phone ),
  doctor:users!doctor_id ( full_name, email )
`

/** Confirmed requests newest-first by approval time (`updated_at`). */
export async function getRecentlyApprovedRequests(
  limit = 8,
  client?: SupabaseClient
): Promise<AppointmentRequest[]> {
  await requireStaffActor()
  const supabase = await getClient(client)
  const pageSize = Math.min(50, Math.max(1, limit))

  const { data, error } = await supabase
    .from("appointments")
    .select(SELECT_WITH_JOINS)
    .eq("status", "confirmed")
    .order("updated_at", { ascending: false })
    .range(0, pageSize - 1)

  if (error) mapError(error)

  return (data ?? []).map((row) => mapRow(row as unknown as AppointmentRow))
}

export async function getAppointmentRequests(
  params: AppointmentRequestListParams = {},
  client?: SupabaseClient
): Promise<AppointmentRequestListResult> {
  await requireStaffActor()
  const supabase = await getClient(client)
  const page = Math.max(1, params.page ?? 1)
  const pageSize = Math.min(100, Math.max(1, params.pageSize ?? DEFAULT_PAGE_SIZE))
  const status = normalizeAppointmentStatusFilter(params.status)
  const sort = params.sort ?? "priority"
  const queryText = params.query?.trim() ?? ""

  if (status === null) {
    return {
      items: [],
      total: 0,
      page: 1,
      pageSize,
      totalPages: 1,
    }
  }

  let request = supabase
    .from("appointments")
    .select(SELECT_WITH_JOINS, { count: "exact" })

  if (status !== "all") {
    request = request.eq("status", status)
  } else if (params.statuses?.length) {
    const validStatuses = params.statuses
      .map((value) => normalizeAppointmentStatusFilter(value))
      .filter(
        (value): value is AppointmentRequestStatus =>
          value !== null && value !== "all"
      )
    if (validStatuses.length === 0) {
      return {
        items: [],
        total: 0,
        page: 1,
        pageSize,
        totalPages: 1,
      }
    }
    request = request.in("status", validStatuses)
  }

  if (queryText) {
    const escaped = queryText.replace(/[%_,]/g, "")
    if (escaped) {
      const pattern = `%${escaped}%`
      const { data: patientHits, error: patientError } = await supabase
        .from("patients")
        .select("id")
        .or(
          [
            `full_name.ilike.${pattern}`,
            `student_id.ilike.${pattern}`,
            `employee_id.ilike.${pattern}`,
            `email.ilike.${pattern}`,
            `phone.ilike.${pattern}`,
          ].join(",")
        )
        .limit(200)

      if (patientError) mapError(patientError)

      const patientIds = (patientHits ?? []).map((row) => row.id as string)
      const orParts = buildAppointmentSearchOrParts({
        escapedQuery: escaped,
        patientIds,
      })
      request = request.or(orParts.join(","))
    }
  }

  // DB-level ordering matching user-selected sort (no full-table or 300-row over-fetch).
  switch (sort) {
    case "newest":
      request = request.order("updated_at", { ascending: false })
      break
    case "oldest":
      request = request.order("updated_at", { ascending: true })
      break
    case "preferred_asc":
      request = request.order("starts_at", { ascending: true })
      break
    case "preferred_desc":
      request = request.order("starts_at", { ascending: false })
      break
    case "name_asc":
      request = request
        .order("full_name", { referencedTable: "patients", ascending: true })
        .order("starts_at", { ascending: true })
      break
    case "priority":
    default:
      request = request
        .order("status", { ascending: true })
        .order("starts_at", { ascending: true })
      break
  }

  const from = (page - 1) * pageSize
  const to = from + pageSize - 1
  const { data, error, count } = await request.range(from, to)
  if (error) mapError(error)

  const total = count ?? 0
  const totalPages = Math.max(1, Math.ceil(total / pageSize) || 1)
  const safePage = Math.min(page, totalPages)

  if (safePage !== page) {
    return getAppointmentRequests({ ...params, page: safePage, pageSize }, supabase)
  }

  const items = (data ?? []).map((row) =>
    mapRow(row as unknown as AppointmentRow)
  )

  return {
    items,
    total,
    page: safePage,
    pageSize,
    totalPages,
  }
}

/**
 * Lightweight 1-query count for the sidebar nav badge (only displays `pending`).
 * Avoids running all 8 per-status COUNT queries during app-shell bootstrap.
 */
export async function getPendingAppointmentRequestCount(
  client?: SupabaseClient
): Promise<number> {
  const supabase = await getClient(client)
  const { count, error } = await supabase
    .from("appointments")
    .select("id", { count: "exact", head: true })
    .eq("status", "pending")
  if (error) mapError(error)
  return count ?? 0
}

export async function getAppointmentRequestStats(
  client?: SupabaseClient
): Promise<AppointmentRequestStats> {
  await requireStaffActor()
  const supabase = await getClient(client)

  // Parallel index-only HEAD counts transfer 0 row bytes even at 100,000+ appointments.
  const statuses = [
    "pending",
    "confirmed",
    "waitlisted",
    "rescheduled",
    "in_progress",
    "completed",
    "cancelled",
    "no_show",
  ] as const

  const results = await Promise.all(
    statuses.map((status) =>
      supabase
        .from("appointments")
        .select("id", { count: "exact", head: true })
        .eq("status", status)
    )
  )

  for (const res of results) {
    if (res.error) mapError(res.error)
  }

  const [
    pending,
    confirmed,
    waitlisted,
    rescheduled,
    in_progress,
    completed,
    cancelled,
    no_show,
  ] = results.map((res) => res.count ?? 0)

  return {
    pending,
    confirmed,
    waitlisted,
    rescheduled,
    in_progress,
    completed,
    cancelled,
    no_show,
    total:
      pending +
      confirmed +
      waitlisted +
      rescheduled +
      in_progress +
      completed +
      cancelled +
      no_show,
  }
}

export async function getAppointmentRequestById(
  id: string,
  client?: SupabaseClient
): Promise<AppointmentRequest> {
  await requireStaffActor()
  const supabase = await getClient(client)
  const { data, error } = await supabase
    .from("appointments")
    .select(SELECT_WITH_JOINS)
    .eq("id", id)
    .maybeSingle()

  if (error) mapError(error)
  if (!data) {
    throw new AppointmentRequestServiceError(
      "not_found",
      "Appointment request not found."
    )
  }
  return mapRow(data as unknown as AppointmentRow)
}

export async function approveAppointmentRequestRecord(
  input: ApproveAppointmentRequestInput,
  client?: SupabaseClient
): Promise<AppointmentRequest> {
  const actor = await requireStaffActor()
  if (!can(actor.designation as ClinicDesignation, "requests.approve")) {
    throw new AppointmentRequestServiceError(
      "permission",
      "Only nurses can approve appointment requests."
    )
  }

  const supabase = await getClient(client)
  const existing = await getAppointmentRequestById(input.id, supabase)

  const queueResult = await approveAppointmentReservation({
    designation: actor.designation as "nurse",
    appointmentId: existing.id,
    staffName: actor.fullName,
  })

  if (!queueResult.ok) {
    throw new AppointmentRequestServiceError(
      "database",
      queueResult.error || "Failed to approve the appointment."
    )
  }

  const patch: Record<string, unknown> = {
    status: "confirmed",
    location: input.location?.trim() || existing.location,
    updated_at: new Date().toISOString(),
  }
  if (input.doctorId) {
    patch.doctor_id = input.doctorId
    const { data: assignedDoctor } = await supabase
      .from("users")
      .select("primary_role")
      .eq("id", input.doctorId)
      .maybeSingle()
    const fromDoctor = parseConsultationProviderType(
      assignedDoctor?.primary_role
    )
    if (fromDoctor) patch.provider_type = fromDoctor
  }
  if (input.scheduleAt) {
    const start = new Date(input.scheduleAt)
    patch.starts_at = start.toISOString()
    patch.ends_at = new Date(start.getTime() + 30 * 60 * 1000).toISOString()
  }

  const { error } = await supabase
    .from("appointments")
    .update(patch)
    .eq("id", input.id)

  if (error) mapError(error)

  const specialtyForDuplicates = resolveConsultationProviderType(
    typeof patch.provider_type === "string" ? patch.provider_type : null,
    queueResult.suggestedSpecialty,
    existing.providerType
  )

  // Web: auto-decline sibling open requests for the same patient + specialty.
  if (existing.patientId) {
    await declineDuplicateOpenBookings(supabase, {
      clinicId: existing.clinicId || CAMPUS_CLINIC_ID,
      providerType: specialtyForDuplicates,
      patientId: existing.patientId,
      keepAppointmentId: existing.id,
      reason: DUPLICATE_DECLINE_REASON,
    })
  }

  return getAppointmentRequestById(input.id, supabase)
}

export async function declineAppointmentRequestRecord(
  input: DeclineAppointmentRequestInput,
  client?: SupabaseClient
): Promise<AppointmentRequest> {
  const actor = await requireStaffActor()
  if (!can(actor.designation as ClinicDesignation, "requests.decline")) {
    throw new AppointmentRequestServiceError(
      "permission",
      "Only nurses can decline appointment requests."
    )
  }
  const reason = input.reason.trim()
  if (!reason) {
    throw new AppointmentRequestServiceError(
      "validation",
      "A decline reason is required."
    )
  }

  const supabase = await getClient(client)
  const existing = await getAppointmentRequestById(input.id, supabase)
  await releaseAppointmentReservation({
    appointmentId: existing.id,
    ticketId: existing.queueTicketId,
  })

  const { error } = await supabase
    .from("appointments")
    .update({
      status: "cancelled",
      cancellation_reason: reason,
      queue_ticket_id: null,
      queue_number: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", input.id)

  if (error) mapError(error)
  return getAppointmentRequestById(input.id, supabase)
}

export async function rescheduleAppointmentRequestRecord(
  input: RescheduleAppointmentRequestInput,
  client?: SupabaseClient
): Promise<AppointmentRequest> {
  const actor = await requireStaffActor()
  if (!can(actor.designation as ClinicDesignation, "requests.reschedule")) {
    throw new AppointmentRequestServiceError(
      "permission",
      "Only nurses can reschedule appointment requests."
    )
  }
  const reason = input.reason.trim()
  if (!reason) {
    throw new AppointmentRequestServiceError(
      "validation",
      "A reschedule reason is required."
    )
  }
  if (!input.preferredDate.trim()) {
    throw new AppointmentRequestServiceError(
      "validation",
      "A new date is required."
    )
  }

  const supabase = await getClient(client)
  const result = await rescheduleAppointmentReservation({
    appointmentId: input.id,
    preferredDate: input.preferredDate,
    preferredTime: input.preferredTime?.trim() || undefined,
    reason,
    staffName: actor.fullName,
  })

  if (!result.ok) {
    throw new AppointmentRequestServiceError(
      "database",
      result.error || "Failed to reschedule."
    )
  }

  return getAppointmentRequestById(input.id, supabase)
}

export async function admitAppointmentRequestRecord(
  input: AdmitAppointmentRequestInput,
  client?: SupabaseClient
): Promise<AppointmentRequest> {
  const actor = await requireStaffActor()
  if (!can(actor.designation as ClinicDesignation, "requests.approve")) {
    throw new AppointmentRequestServiceError(
      "permission",
      "Only nurses can admit waitlisted appointments."
    )
  }

  const supabase = await getClient(client)
  const result = await admitWaitlistedAppointment({
    designation: actor.designation as "nurse",
    appointmentId: input.id,
    staffName: actor.fullName,
    force: input.force ?? true,
  })

  if (!result.ok) {
    throw new AppointmentRequestServiceError(
      "database",
      result.error || "Failed to admit waitlisted appointment."
    )
  }

  const existing = await getAppointmentRequestById(input.id, supabase)
  if (existing.patientId) {
    await declineDuplicateOpenBookings(supabase, {
      clinicId: existing.clinicId || CAMPUS_CLINIC_ID,
      providerType: resolveConsultationProviderType(existing.providerType),
      patientId: existing.patientId,
      keepAppointmentId: existing.id,
      reason: DUPLICATE_DECLINE_REASON,
    })
  }

  return existing
}

export async function listAssignableDoctorsForAppointments(
  client?: SupabaseClient
): Promise<{ id: string; fullName: string; email: string | null }[]> {
  await requireStaffActor()
  const supabase = await getClient(client)
  const { data, error } = await supabase
    .from("users")
    .select("id, full_name, email")
    .in("primary_role", ["physician", "dentist"])
    .eq("is_active", true)
    .order("full_name", { ascending: true })

  if (error) mapError(error)
  return (data ?? []).map((row) => ({
    id: row.id as string,
    fullName: (row.full_name as string) || (row.email as string),
    email: (row.email as string | null) ?? null,
  }))
}

export async function ensureCampusClinicId() {
  return CAMPUS_CLINIC_ID
}

export {
  manilaDateTimeToIso,
  manilaPartsFromIso,
} from "@/lib/health/clinic-datetime"
