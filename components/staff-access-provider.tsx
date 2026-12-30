"use client"

import { createContext, useContext } from "react"

import { clearSessionBreakBundle } from "@/lib/availability/session-duty-cache"
import type { StaffAccess } from "@/lib/auth/types"
import { clearSessionNotifications } from "@/lib/notifications/session-notifications-cache"
import { clearSessionNotifyPrefs } from "@/lib/notifications/session-prefs-cache"
import { clearStaffBootstrapCache } from "@/lib/staff/bootstrap-client"
import { syncStaffCacheOwner } from "@/lib/ui/staff-data-cache"

const StaffAccessContext = createContext<StaffAccess | null>(null)

export function StaffAccessProvider({
  access,
  children,
}: {
  access: StaffAccess
  children: React.ReactNode
}) {
  // Synchronously wipe all client session caches before children read them
  // whenever the authenticated user changes on a shared clinic browser.
  if (syncStaffCacheOwner(access.userId)) {
    clearStaffBootstrapCache()
    clearSessionBreakBundle()
    clearSessionNotifications()
    clearSessionNotifyPrefs()
  }

  return (
    <StaffAccessContext.Provider value={access}>
      {children}
    </StaffAccessContext.Provider>
  )
}

export function useStaffAccess() {
  const value = useContext(StaffAccessContext)
  if (!value) {
    throw new Error("useStaffAccess must be used within StaffAccessProvider")
  }
  return value
}

export function useOptionalStaffAccess() {
  return useContext(StaffAccessContext)
}
