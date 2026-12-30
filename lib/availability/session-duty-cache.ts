"use client"

import type { BreakStatus, StaffDutyStatus } from "@/lib/availability/types"
import type { WebRole } from "@/lib/auth/types"

export type SessionBreakBundle = {
  clinicBreak: BreakStatus | null
  staffBreak: BreakStatus | null
  dutyStatus: StaffDutyStatus
  role: WebRole | null
}

const DEFAULT_DUTY: StaffDutyStatus = {
  status: "not_available",
  dutyStartedAt: null,
  dutyEndedAt: null,
  updatedAt: null,
}

const SESSION_DUTY_TTL_MS = 60_000

/** Survives AppShell remounts during soft navigations. */
let cached: SessionBreakBundle | null = null
let savedAt = 0

export function getSessionBreakBundle(): SessionBreakBundle | null {
  if (!cached) return null
  if (Date.now() - savedAt > SESSION_DUTY_TTL_MS) {
    cached = null
    savedAt = 0
    return null
  }
  return cached
}

export function getSessionDutyStatus(): StaffDutyStatus {
  return getSessionBreakBundle()?.dutyStatus ?? DEFAULT_DUTY
}

export function saveSessionBreakBundle(bundle: SessionBreakBundle) {
  cached = bundle
  savedAt = Date.now()
}

export function clearSessionBreakBundle() {
  cached = null
  savedAt = 0
}

export function patchSessionDutyStatus(next: StaffDutyStatus) {
  if (!cached) {
    cached = {
      clinicBreak: null,
      staffBreak: null,
      dutyStatus: next,
      role: null,
    }
    savedAt = Date.now()
    return
  }
  cached = { ...cached, dutyStatus: next }
  savedAt = Date.now()
}
