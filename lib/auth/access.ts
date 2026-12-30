import { cache } from "react"
import { cookies } from "next/headers"

import { hasCampusAccess } from "@/lib/auth/campus-access"
import {
  canUseWebApp,
  hasApprovedClinicAccess,
  resolveClinicRole,
} from "@/lib/auth/resolve-role"
import {
  decodeStaffAccessGate,
  STAFF_ACCESS_GATE_COOKIE,
} from "@/lib/auth/staff-access-gate"
import type { StaffAccess } from "@/lib/auth/types"
import { isStaleRefreshTokenError } from "@/lib/supabase/auth-errors"
import { createClient } from "@/lib/supabase/server"

type ProfileRow = {
  id: string
  email: string | null
  full_name: string | null
  avatar_url: string | null
  primary_role: string | null
  is_active: boolean | null
}

const PROFILE_CACHE_TTL_MS = 30_000
const profileCache = new Map<
  string,
  { row: ProfileRow; savedAt: number }
>()

/** Evict cached staff profile row after role/status/profile edits. */
export function invalidateStaffProfileCache(userId?: string) {
  if (!userId) {
    profileCache.clear()
    return
  }
  profileCache.delete(userId)
}

function displayName(profile: ProfileRow) {
  return profile.full_name?.trim() || profile.email || "Staff"
}

async function loadStaffAccess(): Promise<StaffAccess | null> {
  const supabase = await createClient()

  let userId: string | null = null
  let userEmail: string | null = null
  let userMetadata: Record<string, unknown> | null = null

  // Fast path: local JWT verification via getClaims() avoids a remote
  // /auth/v1/user round-trip on every RSC, API route, and Server Action.
  // Falls back to getUser() if claims are unavailable or near expiry.
  try {
    const claimsResult = await supabase.auth.getClaims()
    const claims = claimsResult.data?.claims
    if (
      !claimsResult.error &&
      claims &&
      typeof claims.sub === "string" &&
      claims.sub.length > 0
    ) {
      const exp = typeof claims.exp === "number" ? claims.exp : 0
      const nowSec = Math.floor(Date.now() / 1000)
      if (exp > nowSec + 30) {
        userId = claims.sub
        userEmail = typeof claims.email === "string" ? claims.email : null
        userMetadata =
          claims.user_metadata && typeof claims.user_metadata === "object"
            ? (claims.user_metadata as Record<string, unknown>)
            : null
      }
    }
  } catch {
    // Fall through to remote getUser() verification.
  }

  if (!userId) {
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser()

    if (isStaleRefreshTokenError(authError)) {
      await supabase.auth.signOut({ scope: "local" })
      return null
    }

    if (!user) return null
    userId = user.id
    userEmail = user.email ?? null
    userMetadata = (user.user_metadata as Record<string, unknown> | null) ?? null
  }

  const cachedProfile = profileCache.get(userId)
  let row: ProfileRow | null =
    cachedProfile && Date.now() - cachedProfile.savedAt < PROFILE_CACHE_TTL_MS
      ? cachedProfile.row
      : null

  if (!row) {
    const { data: profile, error } = await supabase
      .from("users")
      .select("id, email, full_name, avatar_url, primary_role, is_active")
      .eq("id", userId)
      .maybeSingle()

    if (error || !profile) {
      return null
    }
    row = profile as ProfileRow
    profileCache.set(userId, { row, savedAt: Date.now() })
  }

  if (!canUseWebApp(row)) {
    return null
  }

  const clinicRole = resolveClinicRole(row)

  if (!clinicRole) {
    return null
  }

  // Prefer proxy-issued gate cookie (same navigation) to skip a second membership query.
  let hasClinicMembership: boolean | null = null
  try {
    const jar = await cookies()
    const gate = await decodeStaffAccessGate(
      jar.get(STAFF_ACCESS_GATE_COOKIE)?.value
    )
    if (gate && gate.u === userId && gate.r === clinicRole) {
      hasClinicMembership = gate.m === 1
    }
  } catch {
    // cookies() can throw outside a request context; fall through to DB.
  }

  if (hasClinicMembership == null) {
    hasClinicMembership = await hasCampusAccess(
      supabase,
      userId,
      row.primary_role
    )
  }

  if (!hasApprovedClinicAccess(row)) {
    return null
  }

  const metaAvatar =
    typeof userMetadata?.avatar_url === "string"
      ? userMetadata.avatar_url
      : typeof userMetadata?.picture === "string"
        ? userMetadata.picture
        : null

  return {
    userId: row.id,
    email: row.email ?? userEmail ?? "",
    fullName: displayName(row),
    avatarUrl: row.avatar_url?.trim() || metaAvatar,
    primaryRole: clinicRole,
    designation: clinicRole,
    hasClinicMembership,
  }
}

/** Request-scoped: layout + page share one auth resolve per navigation. */
export const getStaffAccess = cache(loadStaffAccess)
