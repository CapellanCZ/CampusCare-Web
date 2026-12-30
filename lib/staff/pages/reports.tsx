import { Suspense } from "react"

import { Skeleton } from "@/components/ui/skeleton"
import { ReportsAnalyticsPage } from "@/features/reports/components/reports-analytics-page"
import { loadReportsBundle } from "@/features/reports/data/queries"
import { requireStaffModule } from "@/lib/auth/require-module"
import type { StaffAccess } from "@/lib/auth/types"

function ReportsPageSkeleton() {
  return (
    <div className="flex flex-1 flex-col gap-6 pt-2" role="status" aria-label="Loading reports">
      <div className="space-y-2">
        <Skeleton className="h-7 w-56" />
        <Skeleton className="h-4 w-80" />
      </div>
      <Skeleton className="h-28 w-full rounded-xl" />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Skeleton className="h-24 rounded-xl" />
        <Skeleton className="h-24 rounded-xl" />
        <Skeleton className="h-24 rounded-xl" />
        <Skeleton className="h-24 rounded-xl" />
      </div>
      <Skeleton className="h-64 w-full rounded-xl" />
    </div>
  )
}

async function StaffReportsData({ access }: { access: StaffAccess }) {
  if (access.designation === "admin" || access.designation === "nurse") {
    const { defaultFiltersFor } = await import(
      "@/features/reports/data/apply-filters"
    )
    const { loadAdminReportsAggregates } = await import(
      "@/features/admin/data/reports-aggregates"
    )
    const filters = defaultFiltersFor(access.designation)
    const aggregates = await loadAdminReportsAggregates(
      filters,
      access.designation === "nurse" ? "nurse" : "admin"
    )
    return (
      <ReportsAnalyticsPage
        access={access}
        initialAdminFilters={filters}
        initialAdminAggregates={aggregates}
      />
    )
  }

  const bundle = await loadReportsBundle(access.designation)

  return <ReportsAnalyticsPage access={access} initialBundle={bundle} />
}

export async function StaffReportsPage() {
  const access = await requireStaffModule("reports")

  return (
    <Suspense fallback={<ReportsPageSkeleton />}>
      <StaffReportsData access={access} />
    </Suspense>
  )
}
