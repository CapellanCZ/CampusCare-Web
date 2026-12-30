import { NextResponse, type NextRequest } from "next/server"

import { getStaffAccess } from "@/lib/auth/access"
import { listStaffNotifications } from "@/services/notifications"
import { getUserPreferences } from "@/services/staff-profile"

const NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store, no-cache, must-revalidate",
  Pragma: "no-cache",
}

export async function GET(request: NextRequest) {
  const access = await getStaffAccess()
  if (!access?.hasClinicMembership) {
    return NextResponse.json(
      { ok: false, error: "Not signed in." },
      { status: 401, headers: NO_STORE_HEADERS }
    )
  }

  const includePrefs =
    request.nextUrl.searchParams.get("includePrefs") === "1" ||
    request.nextUrl.searchParams.get("includePrefs") === "true"

  try {
    const [notifications, preferences] = await Promise.all([
      listStaffNotifications(access.userId, access.designation),
      includePrefs ? getUserPreferences(access.userId) : Promise.resolve(null),
    ])

    return NextResponse.json(
      { ok: true, data: { notifications, preferences } },
      { status: 200, headers: NO_STORE_HEADERS }
    )
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error:
          error instanceof Error
            ? error.message
            : "Could not load notifications.",
      },
      { status: 500, headers: NO_STORE_HEADERS }
    )
  }
}
