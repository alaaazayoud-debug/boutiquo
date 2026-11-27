import { useLiveQuery } from 'dexie-react-hooks'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { readLicenseState, syncLicenseMetadata } from '../../db/index.ts'
import { DEFAULT_LICENSE_STATUS, LicenseContext } from './licenseContextValue.ts'

export function LicenseProvider({ children }: { children: ReactNode }) {
  const [refreshTick, setRefreshTick] = useState(0)
  const [isActivationOpen, setIsActivationOpen] = useState(false)

  useEffect(() => {
    void syncLicenseMetadata().catch(() => {})
  }, [refreshTick])

  const loaded = useLiveQuery(() => readLicenseState(), [refreshTick])

  const status = loaded?.status ?? DEFAULT_LICENSE_STATUS
  const deviceId = loaded?.deviceId ?? ''
  const isLoaded = Boolean(loaded)

  const openActivationModal = useCallback(() => setIsActivationOpen(true), [])
  const closeActivationModal = useCallback(() => setIsActivationOpen(false), [])
  const refresh = useCallback(() => setRefreshTick((n) => n + 1), [])

  const requireWrite = useCallback(() => {
    if (status.canWrite) return true
    setIsActivationOpen(true)
    return false
  }, [status.canWrite])

  const value = useMemo(
    () => ({
      deviceId,
      status,
      isLoaded,
      isActivationOpen,
      openActivationModal,
      closeActivationModal,
      requireWrite,
      refresh,
    }),
    [
      deviceId,
      status,
      isLoaded,
      isActivationOpen,
      openActivationModal,
      closeActivationModal,
      requireWrite,
      refresh,
    ],
  )

  return <LicenseContext.Provider value={value}>{children}</LicenseContext.Provider>
}
