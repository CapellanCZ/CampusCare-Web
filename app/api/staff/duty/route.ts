import { NextResponse } from "next/server"

import { getStaffAccess } from "@/lib/auth/access"
import {
  ensureStaffDutyRow,
  getStaffDutyStatus,
} from "@/lib/availability/duty-queries"
import {
  clearExpiredClinicBreak,
  clearExpiredStaffBreak,
  getClinicBreakStatus,
  getStaffBreakStatus,
} from "@/lib/availability/queries"
import { createClient } from "@/lib/supabase/server"

const NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store, no-cache, must-revalidate",
  Pragma: "no-cache",
}

export async function GET() {
  const access = await getStaffAccess()
  if (!access?.hasClinicMembership) {
    return NextResponse.json(
      { ok: false, error: "Not signed in." },
      { status: 401, headers: NO_STORE_HEADERS }
    )
  }

  try {
    const supabase = await createClient()
    await Promise.all([
      clearExpiredClinicBreak(supabase),
      clearExpiredStaffBreak(supabase, access.userId),
      ensureStaffDutyRow(access.userId, supabase),
    ])

    const [clinicBreak, staffBreak, dutyStatus] = await Promise.all([
      getClinicBreakStatus(supabase),
      getStaffBreakStatus(access.userId, supabase),
      getStaffDutyStatus(access.userId, supabase),
    ])

    return NextResponse.json(
      {
        ok: true,
        data: {
          clinicBreak,
          staffBreak,
          dutyStatus,
          role: access.primaryRole,
        },
      },
      { status: 200, headers: NO_STORE_HEADERS }
    )
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error:
          error instanceof Error
            ? error.message
            : "Could not load duty status.",
      },
      { status: 500, headers: NO_STORE_HEADERS }
    )
  }
}
