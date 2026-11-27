import { createContext, useContext } from 'react'
import type { LicenseStatus } from '../../core/index.ts'

export interface LicenseContextValue {
  deviceId: string
  status: LicenseStatus
  isLoaded: boolean
  isActivationOpen: boolean
  openActivationModal: () => void
  closeActivationModal: () => void
  requireWrite: () => boolean
  refresh: () => void
}

export const DEFAULT_LICENSE_STATUS: LicenseStatus = {
  mode: 'trial',
  canWrite: true,
  expiresAt: null,
  daysRemaining: 30,
  showReminder: false,
}

export const LicenseContext = createContext<LicenseContextValue>({
  deviceId: '',
  status: DEFAULT_LICENSE_STATUS,
  isLoaded: false,
  isActivationOpen: false,
  openActivationModal: () => {},
  closeActivationModal: () => {},
  requireWrite: () => true,
  refresh: () => {},
})

export function useLicense(): LicenseContextValue {
  return useContext(LicenseContext)
}

