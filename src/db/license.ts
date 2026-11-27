import {
  evaluateLicenseStatus,
  generateDeviceId,
  normalizeDeviceId,
  verifyLicenseToken,
  type LicensePayload,
  type LicenseStatus,
} from '../core/index.ts'
import { db } from './database.ts'

const LS_KEYS = {
  deviceId: 'boutiquo_device_id',
  originInstalledAt: 'boutiquo_origin_installed_at',
  maxSeenAt: 'boutiquo_max_seen_at',
  licenseToken: 'boutiquo_license_token',
} as const

export interface LoadedLicenseState {
  deviceId: string
  originInstalledAt: number
  effectiveNow: number
  status: LicenseStatus
  activeLicense: LicensePayload | null
}

function readLocalString(key: string): string | null {
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

function writeLocalString(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value)
  } catch {
    // Ignore storage quota errors
  }
}

function readLocalNumber(key: string): number | null {
  const raw = readLocalString(key)
  if (!raw) return null
  const num = Number(raw)
  return Number.isFinite(num) && num > 0 ? num : null
}

async function getEarliestBusinessTimestamp(): Promise<number | null> {
  const [firstProduct, firstInvoice, firstPurchase] = await Promise.all([
    db.products.orderBy('updatedAt').first(),
    db.invoices.orderBy('createdAt').first(),
    db.purchases.orderBy('createdAt').first(),
  ])

  const candidates = [
    firstProduct?.createdAt,
    firstInvoice?.createdAt,
    firstPurchase?.createdAt,
  ].filter((ts): ts is number => typeof ts === 'number' && ts > 0)

  return candidates.length > 0 ? Math.min(...candidates) : null
}

async function readRawSnapshot() {
  const now = Date.now()
  const [metaRows, earliestBusinessTs] = await Promise.all([
    db.appMeta
      .where('key')
      .anyOf(['deviceId', 'originInstalledAt', 'maxSeenAt', 'licenseToken'])
      .toArray(),
    getEarliestBusinessTimestamp(),
  ])

  const metaMap = new Map(metaRows.map((r) => [r.key, r.value]))
  const metaDeviceId =
    typeof metaMap.get('deviceId') === 'string' && String(metaMap.get('deviceId')).trim()
      ? normalizeDeviceId(String(metaMap.get('deviceId')))
      : null
  const lsDeviceId = readLocalString(LS_KEYS.deviceId)

  const storedOrigin =
    typeof metaMap.get('originInstalledAt') === 'number'
      ? Number(metaMap.get('originInstalledAt'))
      : null
  const originCandidates = [
    storedOrigin,
    readLocalNumber(LS_KEYS.originInstalledAt),
    earliestBusinessTs,
    now,
  ].filter((v): v is number => typeof v === 'number' && v > 0)
  const originInstalledAt = Math.min(...originCandidates)

  const storedMaxSeen =
    typeof metaMap.get('maxSeenAt') === 'number' ? Number(metaMap.get('maxSeenAt')) : 0
  const maxSeenCandidates = [now, storedMaxSeen, readLocalNumber(LS_KEYS.maxSeenAt) ?? 0]
  const effectiveNow = Math.max(...maxSeenCandidates)

  const storedToken =
    typeof metaMap.get('licenseToken') === 'string' && String(metaMap.get('licenseToken')).trim()
      ? String(metaMap.get('licenseToken'))
      : readLocalString(LS_KEYS.licenseToken)

  return {
    now,
    metaMap,
    metaDeviceId,
    lsDeviceId,
    storedOrigin,
    originInstalledAt,
    storedMaxSeen,
    effectiveNow,
    storedToken,
  }
}

async function safeVerifyStoredToken(
  storedToken: string | null,
  deviceId: string,
): Promise<LicensePayload | null> {
  if (!storedToken) return null
  try {
    const verification = await verifyLicenseToken(storedToken, deviceId)
    return verification.valid ? verification.payload : null
  } catch {
    return null
  }
}

/**
 * Strictly READ-ONLY state loader safe for Dexie `useLiveQuery`.
 * Returns `null` if `deviceId` has not yet been initialized by `syncLicenseMetadata()`.
 */
export async function readLicenseState(): Promise<LoadedLicenseState | null> {
  const snap = await readRawSnapshot()
  const deviceId =
    snap.metaDeviceId ?? (snap.lsDeviceId ? normalizeDeviceId(snap.lsDeviceId) : null)
  if (!deviceId) {
    return null
  }

  const activeLicense = await safeVerifyStoredToken(snap.storedToken, deviceId)
  const status = evaluateLicenseStatus({
    originInstalledAt: snap.originInstalledAt,
    effectiveNow: snap.effectiveNow,
    activeLicense,
  })

  return {
    deviceId,
    originInstalledAt: snap.originInstalledAt,
    effectiveNow: snap.effectiveNow,
    status,
    activeLicense,
  }
}

/**
 * Initializes `deviceId`, reconciles `originInstalledAt` and `maxSeenAt` across
 * IndexedDB and `localStorage`, and persists updates outside `useLiveQuery`.
 */
export async function syncLicenseMetadata(): Promise<LoadedLicenseState> {
  const snap = await readRawSnapshot()
  const deviceId =
    snap.metaDeviceId ??
    (snap.lsDeviceId ? normalizeDeviceId(snap.lsDeviceId) : generateDeviceId())

  const activeLicense = await safeVerifyStoredToken(snap.storedToken, deviceId)

  writeLocalString(LS_KEYS.deviceId, deviceId)
  writeLocalString(LS_KEYS.originInstalledAt, String(snap.originInstalledAt))
  writeLocalString(LS_KEYS.maxSeenAt, String(snap.effectiveNow))
  if (activeLicense && snap.storedToken) {
    writeLocalString(LS_KEYS.licenseToken, snap.storedToken)
  }

  const metaUpdates: { key: string; value: string | number; updatedAt: number }[] = []
  if (snap.metaDeviceId !== deviceId) {
    metaUpdates.push({ key: 'deviceId', value: deviceId, updatedAt: snap.now })
  }
  if (snap.storedOrigin !== snap.originInstalledAt) {
    metaUpdates.push({
      key: 'originInstalledAt',
      value: snap.originInstalledAt,
      updatedAt: snap.now,
    })
  }
  if (snap.storedMaxSeen === 0 || snap.effectiveNow - snap.storedMaxSeen >= 60_000) {
    metaUpdates.push({ key: 'maxSeenAt', value: snap.effectiveNow, updatedAt: snap.now })
  }
  if (
    activeLicense &&
    snap.storedToken &&
    snap.metaMap.get('licenseToken') !== snap.storedToken
  ) {
    metaUpdates.push({ key: 'licenseToken', value: snap.storedToken, updatedAt: snap.now })
  }

  if (metaUpdates.length > 0) {
    await db.appMeta.bulkPut(metaUpdates)
  }

  const status = evaluateLicenseStatus({
    originInstalledAt: snap.originInstalledAt,
    effectiveNow: snap.effectiveNow,
    activeLicense,
  })

  return {
    deviceId,
    originInstalledAt: snap.originInstalledAt,
    effectiveNow: snap.effectiveNow,
    status,
    activeLicense,
  }
}

export async function activateLicenseToken(rawToken: string): Promise<LicensePayload> {
  const current = await syncLicenseMetadata()
  const result = await verifyLicenseToken(rawToken, current.deviceId)
  if (!result.valid) {
    throw new Error(result.reason)
  }

  const cleaned = rawToken.replace(/\s+/g, '')
  const now = Date.now()
  writeLocalString(LS_KEYS.licenseToken, cleaned)
  await db.appMeta.put({
    key: 'licenseToken',
    value: cleaned,
    updatedAt: now,
  })

  return result.payload
}
