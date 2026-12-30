import { NextResponse } from "next/server"

import { getStaffAccess } from "@/lib/auth/access"
import { ensureStaffDutyRow } from "@/lib/availability/duty-queries"
import {
  getFreshClinicBreakStatus,
  getFreshStaffBreakStatus,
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
    // Single parallel wave: each loader reads once and only writes if expired/missing.
    const [clinicBreak, staffBreak, dutyStatus] = await Promise.all([
      getFreshClinicBreakStatus(supabase),
      getFreshStaffBreakStatus(supabase, access.userId),
      ensureStaffDutyRow(access.userId, supabase),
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
    console.error("[api/staff/duty] failed:", error)
    return NextResponse.json(
      {
        ok: false,
        error: "Could not load duty status.",
      },
      { status: 500, headers: NO_STORE_HEADERS }
    )
  }
}
