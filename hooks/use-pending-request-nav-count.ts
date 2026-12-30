"use client"

import { useCallback, useEffect, useRef, useState } from "react"

import { useOptionalStaffAccess } from "@/components/staff-access-provider"
import {
  getCachedRequests,
  REQUESTS_STATS_EVENT,
} from "@/features/requests/lib/prefetch-requests"
import { useStaffRealtimeRefresh } from "@/hooks/use-staff-realtime-refresh"
import { STAFF_REALTIME_TABLES } from "@/lib/health/realtime"
import { loadStaffBootstrapOnce } from "@/lib/staff/bootstrap-client"
import {
  requestsCacheKey,
  staffCacheIsFresh,
} from "@/lib/ui/staff-data-cache"

/** Single-flight deduplication for lightweight pending-count fetches. */
let inflightPendingCount: Promise<number | null> | null = null

function fetchPendingCountOnce(): Promise<number | null> {
  if (inflightPendingCount) return inflightPendingCount
  const request = fetch("/api/staff/requests/stats?scope=pending", {
    method: "GET",
    credentials: "same-origin",
    cache: "no-store",
    headers: { Accept: "application/json" },
  })
    .then(async (response) => {
      if (!response.ok) return null
      const result = (await response.json()) as
        | { ok: true; data: { pending?: number } }
        | { ok: false; error: string }
      return result.ok ? (result.data.pending ?? 0) : null
    })
    .catch(() => null)
    .finally(() => {
      if (inflightPendingCount === request) inflightPendingCount = null
    })
  inflightPendingCount = request
  return request
}

/**
 * Live pending consultation-request count for sidebar nav badges.
 * Uses the lightweight stats action (never fetches the full requests page bundle)
 * and reuses the shared requests cache when already fresh.
 */
export function usePendingRequestNavCount(enabled: boolean) {
  const access = useOptionalStaffAccess()
  const role = access?.designation
  const [count, setCount] = useState(() =>
    role ? (getCachedRequests(role)?.stats.pending ?? 0) : 0
  )
  const [bumped, setBumped] = useState(false)
  const previous = useRef<number | null>(
    role ? (getCachedRequests(role)?.stats.pending ?? null) : null
  )
  const bumpTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const applyCount = useCallback((next: number) => {
    if (previous.current != null && next > previous.current) {
      setBumped(true)
      if (bumpTimer.current) clearTimeout(bumpTimer.current)
      bumpTimer.current = setTimeout(() => setBumped(false), 900)
    }
    previous.current = next
    setCount(next)
  }, [])

  const refresh = useCallback(
    async (options?: { force?: boolean }) => {
      if (!enabled || !role) return

      if (!options?.force && staffCacheIsFresh(requestsCacheKey(role))) {
        const hit = getCachedRequests(role)
        if (hit) {
          applyCount(hit.stats.pending ?? 0)
          return
        }
      }

      // On cold mount, share the consolidated /api/staff/bootstrap call
      // instead of firing a separate /api/staff/requests/stats GET.
      if (!options?.force) {
        const bootstrap = await loadStaffBootstrapOnce()
        if (bootstrap?.requestStats != null) {
          applyCount(bootstrap.requestStats.pending ?? 0)
          return
        }
      }

      const next = await fetchPendingCountOnce()
      if (next !== null) applyCount(next)
    },
    [applyCount, enabled, role]
  )

  useEffect(() => {
    if (!enabled) {
      setCount(0)
      previous.current = null
      return
    }
    void refresh()
    return () => {
      if (bumpTimer.current) clearTimeout(bumpTimer.current)
    }
  }, [enabled, refresh])

  // Keep badge in sync when the requests page optimistically updates cache.
  useEffect(() => {
    if (!enabled || !role) return
    const onStats = (event: Event) => {
      const detail = (event as CustomEvent<{ role?: string; pending?: number }>)
        .detail
      if (detail?.role && detail.role !== role) return
      if (typeof detail?.pending === "number") {
        applyCount(detail.pending)
        return
      }
      const hit = getCachedRequests(role)
      if (hit) applyCount(hit.stats.pending ?? 0)
    }
    window.addEventListener(REQUESTS_STATS_EVENT, onStats)
    return () => window.removeEventListener(REQUESTS_STATS_EVENT, onStats)
  }, [applyCount, enabled, role])

  useStaffRealtimeRefresh(
    "nav-pending-requests",
    enabled ? STAFF_REALTIME_TABLES.requests : [],
    () => {
      void refresh({ force: true })
    },
    450
  )

  return { count, bumped }
}
