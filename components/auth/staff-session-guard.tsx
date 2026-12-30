"use client"

import { useEffect } from "react"

import { clearBrowserForwardStack } from "@/lib/auth/block-browser-forward"
import { allowNextUnload, isUnloadAllowed } from "@/lib/auth/session-unload"
import { createClient } from "@/lib/supabase/client"

const VISIBILITY_RECHECK_MIN_INTERVAL_MS = 30_000

/**
 * Staff-shell session safeguards:
 * - Confirm before closing the tab/window.
 * - After Back, clear Forward so the left page cannot be restored.
 * - Reload bfcache restores; bounce to login if session is gone.
 * - Re-check session when the tab becomes visible again (throttled to avoid
 *   redundant /auth/v1/user round-trips on rapid tab switches or initial load).
 */
export function StaffSessionGuard() {
  useEffect(() => {
    const supabase = createClient()
    // Initial SSR/proxy load just verified the session; seed the throttle clock.
    let lastVerifiedAt = Date.now()
    let inflightCheck: Promise<void> | null = null

    const ensureSession = (options?: { force?: boolean }) => {
      const now = Date.now()
      if (
        !options?.force &&
        now - lastVerifiedAt < VISIBILITY_RECHECK_MIN_INTERVAL_MS
      ) {
        return
      }
      if (inflightCheck) return

      lastVerifiedAt = now
      inflightCheck = (async () => {
        try {
          const {
            data: { user },
            error,
          } = await supabase.auth.getUser()
          if (!error && !user) {
            allowNextUnload()
            window.location.replace("/login?from=logout&reason=history")
          }
        } catch {
          // Ignore transient auth client failures; proxy still enforces access.
        } finally {
          inflightCheck = null
        }
      })()
    }

    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (isUnloadAllowed()) return
      event.preventDefault()
      event.returnValue = ""
    }

    const onPopState = () => {
      clearBrowserForwardStack()
      ensureSession({ force: true })
    }

    const onPageShow = (event: PageTransitionEvent) => {
      // Only bfcache restores need a reload; normal initial loads were just
      // authenticated server-side by proxy.ts + StaffRoleLayout.
      if (event.persisted) {
        window.location.reload()
      }
    }

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        ensureSession()
      }
    }

    window.addEventListener("beforeunload", onBeforeUnload)
    window.addEventListener("popstate", onPopState)
    window.addEventListener("pageshow", onPageShow)
    document.addEventListener("visibilitychange", onVisibility)

    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload)
      window.removeEventListener("popstate", onPopState)
      window.removeEventListener("pageshow", onPageShow)
      document.removeEventListener("visibilitychange", onVisibility)
    }
  }, [])

  return null
}
