"use client"

import { loadCertificatesPageAction } from "@/features/certificates/actions"
import type { ClinicDesignation } from "@/lib/auth/types"
import {
  certificatesCacheKey,
  staffCacheGet,
  staffCacheLoad,
  staffCacheSet,
} from "@/lib/ui/staff-data-cache"
import type { MedicalCertificateStats } from "@/types/medicalCertificate"
import type { MedicalDocumentListResult } from "@/types/medicalDocument"

export type CertificatesPageBundle = {
  list: MedicalDocumentListResult
  stats: MedicalCertificateStats
}

const PAGE_SIZE = 10

export function getCachedCertificates(
  role: ClinicDesignation
): CertificatesPageBundle | null {
  return staffCacheGet<CertificatesPageBundle>(certificatesCacheKey(role))
}

export function saveCertificatesCache(
  role: ClinicDesignation,
  bundle: CertificatesPageBundle
) {
  staffCacheSet(certificatesCacheKey(role), bundle)
}

export async function loadCertificatesBundle(
  role: ClinicDesignation,
  options?: { force?: boolean }
): Promise<CertificatesPageBundle> {
  return staffCacheLoad(
    certificatesCacheKey(role),
    async () => {
      const result = await loadCertificatesPageAction(PAGE_SIZE)
      if (!result.ok) throw new Error(result.error)
      return result.data
    },
    options
  )
}

export function prefetchCertificatesPage(role: ClinicDesignation) {
  void loadCertificatesBundle(role)
}
