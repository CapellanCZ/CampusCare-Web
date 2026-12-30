import { requireStaffModule } from "@/lib/auth/require-module"

export async function StaffSettingsPage() {
  const access = await requireStaffModule("settings")
  const [{ getStaffProfile, getUserPreferences }, { ProfileSettingsPage }] =
    await Promise.all([
      import("@/services/staff-profile"),
      import("@/components/settings/profile-settings-page"),
    ])

  if (access.primaryRole === "admin") {
    const [
      { loadOfficeHoursBundle },
      { OfficeHoursSettings },
      { adminPageShellClassName },
    ] = await Promise.all([
      import("@/features/availability/actions/availability"),
      import("@/features/admin/components/office-hours-settings"),
      import("@/features/admin/lib/admin-surface"),
    ])
    const [profile, preferences, bundle] = await Promise.all([
      getStaffProfile(access.userId),
      getUserPreferences(access.userId),
      loadOfficeHoursBundle(),
    ])
    if (!profile) {
      return (
        <div className="rounded-xl border border-dashed p-8 text-sm text-muted-foreground">
          Unable to load your profile.
        </div>
      )
    }
    return (
      <div className={adminPageShellClassName("gap-8")}>
        <ProfileSettingsPage
          profile={profile}
          preferences={preferences}
          elevated
        />
        <OfficeHoursSettings
          access={access}
          clinicHours={bundle.clinicHours}
          staff={bundle.staff}
        />
      </div>
    )
  }

  if (access.primaryRole === "physician" || access.primaryRole === "dentist") {
    const [{ getClinicHours, getStaffWeeklyHours }, { StaffSchedulePage }] =
      await Promise.all([
        import("@/lib/availability/queries"),
        import("@/features/availability/components/staff-schedule-page"),
      ])
    const [profile, preferences, availability, clinicHours] = await Promise.all(
      [
        getStaffProfile(access.userId),
        getUserPreferences(access.userId),
        getStaffWeeklyHours(access.userId),
        getClinicHours(),
      ]
    )
    if (!profile) {
      return (
        <div className="rounded-xl border border-dashed p-8 text-sm text-muted-foreground">
          Unable to load your profile.
        </div>
      )
    }
    return (
      <div className="flex flex-1 flex-col gap-8">
        <ProfileSettingsPage
          profile={profile}
          preferences={preferences}
          elevated={false}
        />
        <StaffSchedulePage
          doctorName={access.fullName}
          availability={availability}
          clinicHours={clinicHours}
          embeddedInSettings
        />
      </div>
    )
  }

  if (access.primaryRole === "nurse") {
    const [
      { getClinicCapacities },
      { getClinicHours, getStaffWeeklyHours },
      { ConsultationCapacitySettings },
      { StaffSchedulePage },
    ] = await Promise.all([
      import("@/services/consultation-capacity"),
      import("@/lib/availability/queries"),
      import("@/features/admin/components/consultation-capacity-settings"),
      import("@/features/availability/components/staff-schedule-page"),
    ])
    const [profile, preferences, capacities, availability, clinicHours] =
      await Promise.all([
        getStaffProfile(access.userId),
        getUserPreferences(access.userId),
        getClinicCapacities(),
        getStaffWeeklyHours(access.userId),
        getClinicHours(),
      ])
    if (!profile) {
      return (
        <div className="rounded-xl border border-dashed p-8 text-sm text-muted-foreground">
          Unable to load your profile.
        </div>
      )
    }
    return (
      <div className="flex flex-1 flex-col gap-8">
        <ProfileSettingsPage
          profile={profile}
          preferences={preferences}
          rightColumnExtras={
            <ConsultationCapacitySettings
              initial={capacities}
              elevated={false}
            />
          }
        />
        <StaffSchedulePage
          doctorName={access.fullName}
          availability={availability}
          clinicHours={clinicHours}
          embeddedInSettings
        />
      </div>
    )
  }

  const [profile, preferences] = await Promise.all([
    getStaffProfile(access.userId),
    getUserPreferences(access.userId),
  ])

  if (!profile) {
    return (
      <div className="rounded-xl border border-dashed p-8 text-sm text-muted-foreground">
        Unable to load your profile.
      </div>
    )
  }

  return (
    <ProfileSettingsPage
      profile={profile}
      preferences={preferences}
      elevated={false}
    />
  )
}
