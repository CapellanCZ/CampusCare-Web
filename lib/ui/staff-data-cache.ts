/**
 * Session-scoped in-memory cache for staff list/detail payloads.
 * Survives client navigations so revisits paint instantly while enforcing
 * user-scoped isolation, per-module TTLs, and single-flight deduplication.
 */

type CacheEntry<T> = {
  data: T
  savedAt: number
}

const store = new Map<string, CacheEntry<unknown>>()
const inflight = new Map<string, Promise<unknown>>()
let activeOwnerUserId: string | null = null

const DEFAULT_TTL_MS = 3 * 60 * 1000
/** Default soft TTL when a key does not match a module policy. */
export const STAFF_CACHE_SOFT_TTL_MS = 30_000

/**
 * Per-module freshness policy:
 * - Dynamic clinical queues/requests/consultations use short TTLs to avoid stale state.
 * - Slower-changing directory/documents/announcements use bounded multi-minute TTLs.
 */
const MODULE_TTL_POLICY: Record<string, { softTtlMs: number; maxTtlMs: number }> = {
  queue: { softTtlMs: 10_000, maxTtlMs: 45_000 },
  requests: { softTtlMs: 15_000, maxTtlMs: 60_000 },
  consultations: { softTtlMs: 15_000, maxTtlMs: 60_000 },
  dashboard: { softTtlMs: 20_000, maxTtlMs: 90_000 },
  patients: { softTtlMs: 30_000, maxTtlMs: 180_000 },
  certificates: { softTtlMs: 30_000, maxTtlMs: 180_000 },
  announcements: { softTtlMs: 30_000, maxTtlMs: 300_000 },
  "patient-history": { softTtlMs: 20_000, maxTtlMs: 120_000 },
}

function policyForKey(key: string): { softTtlMs: number; maxTtlMs: number } {
  const prefix = key.split(":")[0] ?? ""
  return (
    MODULE_TTL_POLICY[prefix] ?? {
      softTtlMs: STAFF_CACHE_SOFT_TTL_MS,
      maxTtlMs: DEFAULT_TTL_MS,
    }
  )
}

/**
 * Bind the client cache to the signed-in userId.
 * Switching accounts (or clearing on sign-out) immediately wipes cached data
 * and in-flight entries so shared clinic PCs never leak data across users.
 */
export function syncStaffCacheOwner(userId: string | null): boolean {
  if (activeOwnerUserId === userId) return false
  activeOwnerUserId = userId
  store.clear()
  inflight.clear()
  return true
}

export function staffCacheGet<T>(key: string, ttlMs?: number): T | null {
  const entry = store.get(key)
  if (!entry) return null
  const limit = ttlMs ?? policyForKey(key).maxTtlMs
  if (Date.now() - entry.savedAt > limit) {
    store.delete(key)
    return null
  }
  return entry.data as T
}

/** Age of a cache entry in ms, or null when missing / expired under ttl. */
export function staffCacheAgeMs(key: string, ttlMs?: number): number | null {
  const entry = store.get(key)
  if (!entry) return null
  const limit = ttlMs ?? policyForKey(key).maxTtlMs
  const age = Date.now() - entry.savedAt
  if (age > limit) {
    store.delete(key)
    return null
  }
  return age
}

/** True when cache hit is fresh enough to skip forced remount refetch. */
export function staffCacheIsFresh(key: string, softTtlMs?: number): boolean {
  const age = staffCacheAgeMs(key)
  const limit = softTtlMs ?? policyForKey(key).softTtlMs
  return age != null && age < limit
}

export function staffCacheSet<T>(key: string, data: T): void {
  store.set(key, { data, savedAt: Date.now() })
}

export function staffCacheInvalidate(prefix?: string): void {
  if (!prefix) {
    store.clear()
    inflight.clear()
    return
  }
  for (const key of store.keys()) {
    if (key.startsWith(prefix)) store.delete(key)
  }
  for (const key of inflight.keys()) {
    if (key.startsWith(prefix)) inflight.delete(key)
  }
}

/** Dedupe concurrent fetches (including forced refreshes); always refresh cache on success. */
export async function staffCacheLoad<T>(
  key: string,
  loader: () => Promise<T>,
  options?: { ttlMs?: number; force?: boolean }
): Promise<T> {
  if (!options?.force) {
    const cached = staffCacheGet<T>(key, options?.ttlMs)
    if (cached != null) return cached
  }

  // Always coalesce simultaneous in-flight requests for the same key.
  const pending = inflight.get(key)
  if (pending) return pending as Promise<T>

  const ownerAtStart = activeOwnerUserId
  const request = loader()
    .then((data) => {
      // Drop stale responses if the signed-in user changed mid-flight.
      if (activeOwnerUserId === ownerAtStart) {
        staffCacheSet(key, data)
      }
      return data
    })
    .finally(() => {
      if (inflight.get(key) === request) {
        inflight.delete(key)
      }
    })

  inflight.set(key, request)
  return request
}

export function consultationsCacheKey(role: string): string {
  return `consultations:v1:${role}`
}

export function dashboardCacheKey(role: string): string {
  return `dashboard:v1:${role}`
}

export function queueCacheKey(role: string): string {
  return `queue:v1:${role}`
}

export function requestsCacheKey(role: string): string {
  return `requests:v1:${role}`
}

export function patientsCacheKey(role: string): string {
  return `patients:v1:${role}`
}

export function certificatesCacheKey(role: string): string {
  return `certificates:v1:${role}`
}

export function announcementsCacheKey(role: string): string {
  return `announcements:v1:${role}`
}

export function patientHistoryCacheKey(
  patientId: string,
  stationFilter: string,
  documentScope: string
): string {
  return `patient-history:v1:${patientId}:${stationFilter}:${documentScope}`
}

/** True when this route already has a session payload (including empty lists). */
export function staffRouteHasWarmCache(path: string, role: string): boolean {
  const parts = path.split("/").filter(Boolean)
  const segment = parts.length < 2 ? "dashboard" : (parts[1] ?? "dashboard")
  const kind = segment === "dashboard" ? "dashboard" : segment

  switch (kind) {
    case "queue":
    case "queue-management":
      return staffCacheGet(queueCacheKey(role)) != null
    case "consultations":
      return staffCacheGet(consultationsCacheKey(role)) != null
    case "requests":
      return staffCacheGet(requestsCacheKey(role)) != null
    case "patients":
    case "bin":
      return staffCacheGet(patientsCacheKey(role)) != null
    case "certificates":
    case "medical-certificates":
      return staffCacheGet(certificatesCacheKey(role)) != null
    case "announcements":
      return staffCacheGet(announcementsCacheKey(role)) != null
    case "dashboard":
    default:
      if (parts.length < 2 || segment === "dashboard") {
        return staffCacheGet(dashboardCacheKey(role)) != null
      }
      return false
  }
}
