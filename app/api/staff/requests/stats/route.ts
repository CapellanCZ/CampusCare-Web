import { NextResponse } from "next/server"

import { getStaffAccess } from "@/lib/auth/access"
import { canViewModule } from "@/lib/auth/permissions"
import { getAppointmentRequestStats } from "@/services/appointment-requests"

const NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store, no-cache, must-revalidate",
  Pragma: "no-cache",
}

export async function GET() {
  const access = await getStaffAccess()
  if (!access?.hasClinicMembership) {
    return NextResponse.json(
      { ok: false, error: "Sign in with an approved clinic account." },
      { status: 401, headers: NO_STORE_HEADERS }
    )
  }

  if (!canViewModule(access.designation, "consultation_requests")) {
    return NextResponse.json(
      { ok: false, error: "You do not have permission to view request stats." },
      { status: 403, headers: NO_STORE_HEADERS }
    )
  }

  try {
    const data = await getAppointmentRequestStats()
    return NextResponse.json(
      { ok: true, data },
      { status: 200, headers: NO_STORE_HEADERS }
    )
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error:
          error instanceof Error
            ? error.message
            : "Could not load consultation request stats.",
      },
      { status: 500, headers: NO_STORE_HEADERS }
    )
  }
}
