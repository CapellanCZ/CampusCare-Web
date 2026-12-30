/**
 * Run: npx --yes tsx features/requests/lib/status-filter.test.ts
 */
import {
  buildAppointmentSearchOrParts,
  matchAppointmentStatusesForSearch,
  normalizeAppointmentStatusFilter,
} from "./status-filter"
import { consultationRequestStatusLabel } from "./format"
import {
  APPOINTMENT_REQUEST_STATUSES,
  NURSE_REQUEST_TAB_STATUSES,
} from "../../../types/appointmentRequest"

function assert(condition: boolean, message: string) {
  if (!condition) throw new Error(message)
}

function assertDeepEqual(actual: unknown, expected: unknown, message: string) {
  const a = JSON.stringify(actual)
  const b = JSON.stringify(expected)
  if (a !== b) {
    throw new Error(`${message}: expected ${b}, got ${a}`)
  }
}

let passed = 0

function test(name: string, fn: () => void) {
  try {
    fn()
    passed += 1
    console.log(`ok — ${name}`)
  } catch (error) {
    console.error(`FAIL — ${name}`)
    throw error
  }
}

test("normalizes rescheduled and all valid statuses", () => {
  assert(
    normalizeAppointmentStatusFilter("rescheduled") === "rescheduled",
    "rescheduled"
  )
  assert(
    normalizeAppointmentStatusFilter(" Rescheduled ") === "rescheduled",
    "Rescheduled with casing/whitespace"
  )
  for (const status of APPOINTMENT_REQUEST_STATUSES) {
    assert(
      normalizeAppointmentStatusFilter(status) === status,
      `status ${status}`
    )
  }
  assert(normalizeAppointmentStatusFilter("all") === "all", "all")
  assert(normalizeAppointmentStatusFilter(undefined) === "all", "undefined")
  assert(normalizeAppointmentStatusFilter("unknown_status") === null, "unknown")
})

test("nurse tab statuses include rescheduled and exclude confirmed", () => {
  assert(
    NURSE_REQUEST_TAB_STATUSES.includes("rescheduled"),
    "rescheduled must be in nurse tab statuses"
  )
  assert(
    !NURSE_REQUEST_TAB_STATUSES.includes("confirmed"),
    "confirmed stays in Recently Approved"
  )
})

test("display labels stay consistent with stored enum values", () => {
  assert(consultationRequestStatusLabel("rescheduled") === "Rescheduled", "rescheduled")
  assert(consultationRequestStatusLabel("pending") === "Pending", "pending")
  assert(consultationRequestStatusLabel("waitlisted") === "Waitlisted", "waitlisted")
  assert(consultationRequestStatusLabel("in_progress") === "In Progress", "in_progress")
  assert(consultationRequestStatusLabel("confirmed") === "Approved", "confirmed")
  assert(consultationRequestStatusLabel("cancelled") === "Declined", "cancelled")
})

test("status search matches both stored enum values and display labels", () => {
  assertDeepEqual(
    matchAppointmentStatusesForSearch("resched"),
    ["rescheduled"],
    "partial rescheduled"
  )
  assertDeepEqual(
    matchAppointmentStatusesForSearch("Rescheduled"),
    ["rescheduled"],
    "label Rescheduled"
  )
  assertDeepEqual(
    matchAppointmentStatusesForSearch("declined"),
    ["cancelled"],
    "label Declined -> cancelled"
  )
  assertDeepEqual(
    matchAppointmentStatusesForSearch("approved"),
    ["confirmed"],
    "label Approved -> confirmed"
  )
  assertDeepEqual(
    matchAppointmentStatusesForSearch("2024-0001"),
    [],
    "student ID does not match statuses"
  )
})

test("buildAppointmentSearchOrParts never emits status.ilike on enum column", () => {
  const partsForId = buildAppointmentSearchOrParts({
    escapedQuery: "2024-0001",
    patientIds: ["p-1"],
  })
  assert(
    !partsForId.some((part) => part.startsWith("status.ilike")),
    "must not emit status.ilike"
  )
  assert(
    partsForId.includes("patient_id.in.(p-1)"),
    "includes matched patient IDs"
  )

  const partsForRescheduled = buildAppointmentSearchOrParts({
    escapedQuery: "rescheduled",
    patientIds: [],
  })
  assert(
    partsForRescheduled.includes("status.in.(rescheduled)"),
    "uses enum-safe status.in.(rescheduled)"
  )
  assert(
    !partsForRescheduled.some((part) => part.startsWith("status.ilike")),
    "must not emit status.ilike"
  )

  const partsForQueue = buildAppointmentSearchOrParts({
    escapedQuery: "12",
    patientIds: [],
  })
  assert(
    partsForQueue.includes("queue_number.eq.12"),
    "supports numeric queue search"
  )
})

console.log(`\n${passed} passed`)
