"use client"

import {
  saveSessionBreakBundle,
  type SessionBreakBundle,
} from "@/lib/availability/session-duty-cache"
import type { HeaderStaffNotification } from "@/lib/notifications/header-notifications"
import { saveSessionNotifyPrefs } from "@/lib/notifications/session-prefs-cache"

export type StaffBootstrapNotifyPrefs = {
  notifyConsultationRequests: boolean
  notifyQueue: boolean
  notifyAnnouncements: boolean
}

export type StaffBootstrapPayload = {
  duty: SessionBreakBundle
  notifications: HeaderStaffNotification[]
  preferences: StaffBootstrapNotifyPrefs | null
  requestStats: { pending?: number } | null
}

let inflight: Promise<StaffBootstrapPayload | null> | null = null
let cachedBootstrap: { data: StaffBootstrapPayload; savedAt: number } | null =
  null

/** Reuse the initial bootstrap payload across shell components mounting together. */
const BOOTSTRAP_TTL_MS = 15_000

export function clearStaffBootstrapCache() {
  inflight = null
  cachedBootstrap = null
}

/**
 * Single-flight loader for GET /api/staff/bootstrap.
 * Coalesces simultaneous cold-load callers (DutyStatusProvider, BreakModeProvider,
 * HeaderNotifications, and usePendingRequestNavCount) into one HTTP request.
 */
export async function loadStaffBootstrapOnce(): Promise<StaffBootstrapPayload | null> {
  if (
    cachedBootstrap &&
    Date.now() - cachedBootstrap.savedAt < BOOTSTRAP_TTL_MS
  ) {
    return cachedBootstrap.data
  }

  if (inflight) return inflight

  const request = fetch("/api/staff/bootstrap", {
    method: "GET",
    credentials: "same-origin",
    cache: "no-store",
    headers: { Accept: "application/json" },
  })
    .then(async (response) => {
      if (!response.ok) return null
      const payload = (await response.json()) as
        | { ok: true; data: StaffBootstrapPayload }
        | { ok: false; error: string }
      if (!payload.ok) return null

      saveSessionBreakBundle(payload.data.duty)
      if (payload.data.preferences) {
        saveSessionNotifyPrefs({
          notifyConsultationRequests:
            payload.data.preferences.notifyConsultationRequests,
          notifyQueue: payload.data.preferences.notifyQueue,
          notifyAnnouncements: payload.data.preferences.notifyAnnouncements,
        })
      }

      cachedBootstrap = { data: payload.data, savedAt: Date.now() }
      return payload.data
    })
    .catch((error) => {
      console.warn("[bootstrap] /api/staff/bootstrap failed", error)
      return null
    })
    .finally(() => {
      if (inflight === request) inflight = null
    })

  inflight = request
  return request
}
