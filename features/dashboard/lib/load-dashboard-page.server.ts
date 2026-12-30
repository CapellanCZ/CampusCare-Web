import "server-only"

import { loadAdminOpsSnapshot } from "@/features/admin/data/ops-snapshot"
import type { DashboardPageBundle } from "@/features/dashboard/lib/dashboard-page-types"
import { emptyDashboardBundle } from "@/features/dashboard/lib/empty-dashboard"
import type { StaffAccess } from "@/lib/auth/types"
import {
  buildDashboardBundleFromTickets,
  enrichDashboardKpis,
} from "@/lib/health/dashboard-queries"
import { loadRoleDashboardSummary } from "@/lib/health/load-role-dashboard-summary"
import {
  computeQueueStats,
  getNurseRecentlyServed,
  getTodayQueueTickets,
} from "@/lib/health/queue-queries"
import { stationForDesignation } from "@/lib/health/roles"

/** RSC + server-action shared loader for the role dashboard. */
export async function loadDashboardPageData(
  access: StaffAccess
): Promise<DashboardPageBundle> {
  // Admin dashboard only renders AdminDashboardView(ops) — skip unused KPIs,
  // staff directory, and announcement stats queries.
  if (access.designation === "admin") {
    const ops = await loadAdminOpsSnapshot()
    return {
      ...emptyDashboardBundle("admin"),
      ops,
    }
  }

  // Fetch today's queue tickets once, then run KPI/boards + role summary +
  // recently served concurrently instead of waiting for getDashboardBundle
  // before starting loadRoleDashboardSummary.
  const allTickets = await getTodayQueueTickets()
  const stationFilter = stationForDesignation(access.designation)
  const scopedTickets =
    access.designation === "physician" || access.designation === "dentist"
      ? allTickets.filter((t) => t.station === stationFilter)
      : allTickets
  const scopedStats = computeQueueStats(scopedTickets)

  const [bundle, summary, recent] = await Promise.all([
    buildDashboardBundleFromTickets(access.designation, allTickets),
    loadRoleDashboardSummary({
      designation: access.designation,
      userId: access.userId,
      allTickets,
      checkedIn: scopedStats.checkedIn,
    }),
    access.designation === "nurse"
      ? getNurseRecentlyServed(6, allTickets)
      : Promise.resolve(null),
  ])

  const kpis = enrichDashboardKpis(
    access.designation,
    bundle.kpis,
    summary,
    bundle.allTickets
  )

  return {
    kpis,
    tickets: bundle.tickets,
    boards: bundle.boards,
    activity: bundle.activity,
    recent: recent ?? bundle.recent,
    stats: bundle.stats,
    summary,
    ops: null,
  }
}
