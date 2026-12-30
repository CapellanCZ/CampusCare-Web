"use client"

type NotifyPrefs = {
  notifyConsultationRequests: boolean
  notifyQueue: boolean
  notifyAnnouncements: boolean
}

const DEFAULT_PREFS: NotifyPrefs = {
  notifyConsultationRequests: true,
  notifyQueue: true,
  notifyAnnouncements: true,
}

const SESSION_PREFS_TTL_MS = 5 * 60 * 1000

let cached: NotifyPrefs | null = null
let savedAt = 0

export function getSessionNotifyPrefs(): NotifyPrefs | null {
  if (!cached) return null
  if (Date.now() - savedAt > SESSION_PREFS_TTL_MS) {
    cached = null
    savedAt = 0
    return null
  }
  return cached
}

export function getSessionNotifyPrefsOrDefault(): NotifyPrefs {
  return getSessionNotifyPrefs() ?? DEFAULT_PREFS
}

export function saveSessionNotifyPrefs(prefs: NotifyPrefs) {
  cached = prefs
  savedAt = Date.now()
}

export function clearSessionNotifyPrefs() {
  cached = null
  savedAt = 0
}
