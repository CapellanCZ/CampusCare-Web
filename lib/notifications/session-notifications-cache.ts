"use client"

import type { HeaderStaffNotification } from "@/lib/notifications/header-notifications"

const SESSION_NOTIFICATIONS_TTL_MS = 60_000

/** Survives header remounts during soft navigations. */
let cachedItems: HeaderStaffNotification[] | null = null
let savedAt = 0

export function getSessionNotifications(): HeaderStaffNotification[] | null {
  if (!cachedItems) return null
  if (Date.now() - savedAt > SESSION_NOTIFICATIONS_TTL_MS) {
    cachedItems = null
    savedAt = 0
    return null
  }
  return cachedItems
}

export function saveSessionNotifications(items: HeaderStaffNotification[]) {
  cachedItems = items
  savedAt = Date.now()
}

export function clearSessionNotifications() {
  cachedItems = null
  savedAt = 0
}
