import { ReportsAnalyticsPage } from "@/features/reports/components/reports-analytics-page"
import { loadReportsBundle } from "@/features/reports/data/queries"
import { requireStaffModule } from "@/lib/auth/require-module"

export async function StaffReportsPage() {
  const access = await requireStaffModule("reports")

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
