"use client"

/**
 * Single-flight client loader for duty/break status via readable JSON endpoint.
 * DutyStatusProvider and BreakModeProvider both need the same payload —
 * coalesces concurrent callers and reuses fresh session cache on soft navigations.
 */

import {
  getSessionBreakBundle,
  saveSessionBreakBundle,
  type SessionBreakBundle,
} from "@/lib/availability/session-duty-cache"
import { loadStaffBootstrapOnce } from "@/lib/staff/bootstrap-client"

const EMPTY_BUNDLE: SessionBreakBundle = {
  clinicBreak: null,
  staffBreak: null,
  dutyStatus: {
    status: "not_available",
    dutyStartedAt: null,
    dutyEndedAt: null,
    updatedAt: null,
  },
  role: null,
}

let inflight: Promise<SessionBreakBundle> | null = null

/** Always coalesces concurrent callers into one server round-trip. */
export async function loadBreakBundleOnce(options?: {
  force?: boolean
}): Promise<SessionBreakBundle> {
  if (!options?.force) {
    const cached = getSessionBreakBundle()
    if (cached) return cached

    // Share the consolidated cold-load /api/staff/bootstrap call with
    // HeaderNotifications and usePendingRequestNavCount.
    const bootstrap = await loadStaffBootstrapOnce()
    if (bootstrap?.duty) {
      return bootstrap.duty
    }
  }

  if (inflight) return inflight

  const request = fetch("/api/staff/duty", {
    method: "GET",
    credentials: "same-origin",
    cache: "no-store",
    headers: { Accept: "application/json" },
  })
    .then(async (response) => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const payload = (await response.json()) as
        | { ok: true; data: SessionBreakBundle }
        | { ok: false; error: string }
      if (!payload.ok) throw new Error(payload.error)
      saveSessionBreakBundle(payload.data)
      return payload.data
    })
    .catch((error) => {
      // Avoid unhandledRejection when interrupted. Prefer last good session cache.
      console.warn("[duty] /api/staff/duty failed", error)
      return getSessionBreakBundle() ?? EMPTY_BUNDLE
    })
    .finally(() => {
      if (inflight === request) inflight = null
    })

  inflight = request
  return request
}
