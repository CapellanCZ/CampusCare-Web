import { NextResponse } from "next/server"

import { ensurePatientSignInByEmail } from "@/lib/patients/provision-patient-auth"

const NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store, no-cache, must-revalidate",
  Pragma: "no-cache",
}

const RATE_WINDOW_MS = 15 * 60 * 1000
const RATE_MAX_REQUESTS = 10
const ipHits = new Map<string, number[]>()

function isRateLimited(ip: string): boolean {
  const now = Date.now()
  const cutoff = now - RATE_WINDOW_MS
  const recent = (ipHits.get(ip) ?? []).filter((ts) => ts > cutoff)
  if (recent.length >= RATE_MAX_REQUESTS) {
    ipHits.set(ip, recent)
    return true
  }
  recent.push(now)
  ipHits.set(ip, recent)
  // Keep map bounded in long-lived server processes.
  if (ipHits.size > 2000) {
    for (const [key, timestamps] of ipHits) {
      if (timestamps.every((ts) => ts <= cutoff)) ipHits.delete(key)
    }
  }
  return false
}

function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")
  if (forwarded) return forwarded.split(",")[0]?.trim() || "unknown"
  return request.headers.get("x-real-ip")?.trim() || "unknown"
}

export async function POST(request: Request) {
  if (isRateLimited(clientIp(request))) {
    return NextResponse.json(
      { ok: false, error: "Too many sign-in attempts. Try again later." },
      { status: 429, headers: NO_STORE_HEADERS }
    )
  }

  try {
    const body = (await request.json()) as { email?: string }
    const email = String(body.email ?? "")
      .trim()
      .toLowerCase()

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json(
        { ok: false, error: "Enter a valid email address." },
        { status: 400, headers: NO_STORE_HEADERS }
      )
    }

    const result = await ensurePatientSignInByEmail(email)
    if (!result) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "This email is not on the clinic patient roster. Ask the clinic to import your record first.",
        },
        { status: 404, headers: NO_STORE_HEADERS }
      )
    }

    return NextResponse.json(
      { ok: true, prepared: true },
      { status: 200, headers: NO_STORE_HEADERS }
    )
  } catch (error) {
    console.error("[api/patient/auth/prepare] failed:", error)
    return NextResponse.json(
      { ok: false, error: "Could not prepare patient sign-in. Please try again." },
      { status: 500, headers: NO_STORE_HEADERS }
    )
  }
}
