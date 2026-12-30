import { Suspense } from "react"
import { redirect } from "next/navigation"

import { RoleDashboard } from "@/components/dashboard/role-dashboard"
import { loadDashboardPageData } from "@/features/dashboard/lib/load-dashboard-page.server"
import { getStaffAccess } from "@/lib/auth/access"
import type { StaffAccess } from "@/lib/auth/types"

async function StaffHomeData({ access }: { access: StaffAccess }) {
  const data = await loadDashboardPageData(access)
  return (
    <RoleDashboard
      access={access}
      kpis={data.kpis}
      tickets={data.tickets}
      boards={data.boards}
      activity={data.activity}
      recent={data.recent}
      stats={data.stats}
      summary={data.summary}
      ops={data.ops}
    />
  )
}

/**
 * Streaming RSC dashboard: paints the shell/skeleton immediately via Suspense
 * and streams role-scoped data in the same HTTP response, eliminating the
 * post-hydration client Server Action waterfall on cold loads.
 */
export default async function StaffHomePage() {
  const access = await getStaffAccess()
  if (!access?.hasClinicMembership) redirect("/login")

  return (
    <Suspense fallback={<RoleDashboard access={access} initialLoading />}>
      <StaffHomeData access={access} />
    </Suspense>
  )
}
