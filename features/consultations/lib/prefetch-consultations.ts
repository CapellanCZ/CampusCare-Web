"use client"

import { loadConsultationsPageAction } from "@/features/consultations/actions"
import {
  consultationsCacheKey,
  staffCacheGet,
  staffCacheLoad,
  staffCacheSet,
} from "@/lib/ui/staff-data-cache"
import type { ClinicDesignation } from "@/lib/auth/types"
import type {
  ConsultationListResult,
  ConsultationStats,
} from "@/types/consultation"

export type ConsultationsPageBundle = {
  list: ConsultationListResult
  stats: ConsultationStats
  providers: string[]
  stations: string[]
}

const PAGE_SIZE = 50

export function getCachedConsultations(
  role: ClinicDesignation
): ConsultationsPageBundle | null {
  return staffCacheGet<ConsultationsPageBundle>(consultationsCacheKey(role))
}

export function saveConsultationsCache(
  role: ClinicDesignation,
  bundle: ConsultationsPageBundle
) {
  staffCacheSet(consultationsCacheKey(role), bundle)
}

export async function loadConsultationsBundle(
  role: ClinicDesignation,
  options?: { force?: boolean }
): Promise<ConsultationsPageBundle> {
  return staffCacheLoad(
    consultationsCacheKey(role),
    async () => {
      const result = await loadConsultationsPageAction(PAGE_SIZE)
      if (!result.ok) throw new Error(result.error)
      return result.data
    },
    options
  )
}

/** Warm consultations list before the nav click lands. */
export function prefetchConsultationsPage(role: ClinicDesignation) {
  void loadConsultationsBundle(role)
}
