export const POST_LOGIN_WELCOME_STORAGE_KEY = "cc:post-login-welcome"
export const POST_LOGIN_WELCOME_COOKIE = "cc_post_login_welcome"

/**
 * In-memory latch for the current page load:
 * - `null`: not yet checked against sessionStorage/cookie
 * - `true`: this load immediately followed login, so StaffWelcomeLoader may show once
 * - `false`: already consumed or not a post-login load
 */
let postLoginActive: boolean | null = null

function hasWelcomeCookie(): boolean {
  if (typeof document === "undefined") return false
  return document.cookie
    .split(";")
    .some((part) => part.trim() === `${POST_LOGIN_WELCOME_COOKIE}=1`)
}

function clearWelcomeCookie(): void {
  if (typeof document === "undefined") return
  document.cookie = `${POST_LOGIN_WELCOME_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`
}

export function markPostLoginWelcomePending(storage?: Storage): void {
  postLoginActive = true
  try {
    const target =
      storage ??
      (typeof window !== "undefined" ? window.sessionStorage : undefined)
    target?.setItem(POST_LOGIN_WELCOME_STORAGE_KEY, "1")
  } catch {
    // Ignore storage failures (e.g. restricted browsing modes).
  }
}

export function consumePostLoginWelcome(storage?: Storage): void {
  postLoginActive = false
  try {
    const target =
      storage ??
      (typeof window !== "undefined" ? window.sessionStorage : undefined)
    target?.removeItem(POST_LOGIN_WELCOME_STORAGE_KEY)
  } catch {
    // Ignore storage failures.
  }
  clearWelcomeCookie()
}

/**
 * Returns true only when this page load immediately followed a login and
 * the welcome overlay has not been consumed yet.
 *
 * Persistent markers (sessionStorage + cookie) are cleared on first check
 * while the in-memory latch stays `true` until `consumePostLoginWelcome()`
 * is called — this keeps React Strict Mode double-mounts working while
 * preventing page refreshes or module switches from re-triggering the overlay.
 */
export function isPostLoginWelcomePending(): boolean {
  if (typeof window === "undefined") return false
  if (postLoginActive !== null) return postLoginActive

  let pending = false
  try {
    if (window.sessionStorage.getItem(POST_LOGIN_WELCOME_STORAGE_KEY) === "1") {
      pending = true
    }
  } catch {
    // Ignore storage failures.
  }

  if (!pending && hasWelcomeCookie()) {
    pending = true
  }

  postLoginActive = pending

  if (pending) {
    try {
      window.sessionStorage.removeItem(POST_LOGIN_WELCOME_STORAGE_KEY)
    } catch {
      // Ignore storage failures.
    }
    clearWelcomeCookie()
  }

  return postLoginActive
}
