import { NextResponse } from "next/server"

import { getStaffAccess } from "@/lib/auth/access"
import { canViewModule } from "@/lib/auth/permissions"
import { ensureStaffDutyRow } from "@/lib/availability/duty-queries"
import {
  getFreshClinicBreakStatus,
  getFreshStaffBreakStatus,
} from "@/lib/availability/queries"
import { createClient } from "@/lib/supabase/server"
import { getPendingAppointmentRequestCount } from "@/services/appointment-requests"
import { listStaffNotifications } from "@/services/notifications"
import { getUserPreferences } from "@/services/staff-profile"

const NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store, no-cache, must-revalidate",
  Pragma: "no-cache",
}

/**
 * Consolidated cold-load bootstrap for the staff app shell.
 * Fetches ONLY genuinely shared shell state (duty/break status, notification
 * inbox + prefs, and the single pending request count for the sidebar badge)
 * using 1 shared Supabase client in 1 parallel wave.
 */
export async function GET() {
  const access = await getStaffAccess()
  if (!access?.hasClinicMembership) {
    return NextResponse.json(
      { ok: false, error: "Not signed in." },
      { status: 401, headers: NO_STORE_HEADERS }
    )
  }

  const canViewRequests = canViewModule(
    access.designation,
    "consultation_requests"
  )

  try {
    const supabase = await createClient()

    const [
      clinicBreak,
      staffBreak,
      dutyStatus,
      notifications,
      preferences,
      pendingRequests,
    ] = await Promise.all([
      getFreshClinicBreakStatus(supabase),
      getFreshStaffBreakStatus(supabase, access.userId),
      ensureStaffDutyRow(access.userId, supabase),
      listStaffNotifications(access.userId, access.designation, 30, supabase),
      getUserPreferences(access.userId, supabase),
      canViewRequests
        ? getPendingAppointmentRequestCount(supabase).catch(() => null)
        : Promise.resolve(null),
    ])

    return NextResponse.json(
      {
        ok: true,
        data: {
          duty: {
            clinicBreak,
            staffBreak,
            dutyStatus,
            role: access.primaryRole,
          },
          notifications,
          preferences,
          requestStats:
            pendingRequests != null ? { pending: pendingRequests } : null,
        },
      },
      { status: 200, headers: NO_STORE_HEADERS }
    )
  } catch (error) {
    console.error("[api/staff/bootstrap] failed:", error)
    return NextResponse.json(
      {
        ok: false,
        error: "Could not load staff workspace bootstrap.",
      },
      { status: 500, headers: NO_STORE_HEADERS }
    )
  }
}
