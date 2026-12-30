import { listStaffUsers } from "@/features/admin/actions/user-management"
import { UserDirectoryPanel } from "@/features/admin/components/user-directory-panel"
import {
  DIRECTORY_CONFIG,
  type UserDirectory,
} from "@/features/admin/lib/user-directory-config"

type UserManagementPageProps = {
  directory: UserDirectory
}

const STAFF_PAGE_SIZE = 10

export async function UserManagementPage({
  directory,
}: UserManagementPageProps) {
  const config = DIRECTORY_CONFIG[directory]
  const listResult = await listStaffUsers({
    roles: [...config.roles],
    page: 1,
    pageSize: STAFF_PAGE_SIZE,
    sortBy: "user",
    sortDir: "asc",
  })

  return (
    <UserDirectoryPanel
      directory={directory}
      config={config}
      initialUsers={listResult.ok ? listResult.users : []}
      initialTotal={listResult.ok ? listResult.total : 0}
      initialTotalPages={listResult.ok ? listResult.totalPages : 1}
      initialSummary={listResult.ok ? listResult.summary : undefined}
      loadError={listResult.ok ? undefined : listResult.error}
    />
  )
}
