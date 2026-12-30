import "server-only"

import type { StaffAccess } from "@/lib/auth/types"
import {
  computeQueueStats,
  getTodayQueueTickets,
} from "@/lib/health/queue-queries"
import { stationForDesignation } from "@/lib/health/roles"
import type { QueuePageBundle } from "@/features/queue/lib/queue-page-types"

/** RSC + server-action shared loader for the queue page. */
export async function loadQueuePageData(
  access: StaffAccess
): Promise<QueuePageBundle> {
  const station = stationForDesignation(access.designation)
  const allTickets = await getTodayQueueTickets()
  const tickets =
    access.designation === "physician" || access.designation === "dentist"
      ? allTickets.filter((t) => t.station === station)
      : allTickets

  // QueuePage only renders tickets + stats; skip unused boards/recent/activity queries.
  return {
    tickets,
    stats: computeQueueStats(tickets),
    boards: [],
    recent: [],
    activity: [],
  }
}
