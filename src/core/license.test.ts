import { describe, expect, it } from 'vitest'
import {
  DAY_MS,
  encodeBase64Url,
  evaluateLicenseStatus,
  extractDeviceIdFromText,
  generateDeviceId,
  signLicenseToken,
  verifyLicenseToken,
  type LicensePayload,
} from './license.ts'

async function createTestSignedToken(payload: LicensePayload) {
  const kp = await globalThis.crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify'],
  )
  const publicJwk = await globalThis.crypto.subtle.exportKey('jwk', kp.publicKey)
  const payloadB64 = encodeBase64Url(new TextEncoder().encode(JSON.stringify(payload)))
  const signingData = new TextEncoder().encode(`BTQ1.${payloadB64}`)
  const sigBuffer = await globalThis.crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    kp.privateKey,
    signingData,
  )
  const token = `BTQ1.${payloadB64}.${encodeBase64Url(new Uint8Array(sigBuffer))}`
  return { token, publicJwk }
}

describe('offline ECDSA licensing', () => {
  it('generates well-formed device IDs', () => {
    const id = generateDeviceId()
    expect(id).toMatch(/^BTQ-[A-Z2-9]{4}-[A-Z2-9]{2}$/)
  })

  it('verifies valid signed tokens and rejects wrong device or tampered payload', async () => {
    const issuedAt = 1_700_000_000_000
    const expiresAt = issuedAt + 365 * DAY_MS
    const { token, publicJwk } = await createTestSignedToken({
      v: 1,
      d: 'BTQ-ABCD-12',
      i: issuedAt,
      e: expiresAt,
      p: 'yearly',
    })

    const ok = await verifyLicenseToken(`  ${token}\n`, 'btq-abcd-12', publicJwk)
    expect(ok).toEqual({
      valid: true,
      payload: {
        v: 1,
        d: 'BTQ-ABCD-12',
        i: issuedAt,
        e: expiresAt,
        p: 'yearly',
      },
    })

    const wrongDevice = await verifyLicenseToken(token, 'BTQ-ZZZZ-99', publicJwk)
    expect(wrongDevice.valid).toBe(false)

    // Tamper payload expiry while keeping original signature
    const parts = token.split('.')
    const tamperedPayload = encodeBase64Url(
      new TextEncoder().encode(
        JSON.stringify({ v: 1, d: 'BTQ-ABCD-12', i: issuedAt, e: null, p: 'lifetime' }),
      ),
    )
    const tampered = await verifyLicenseToken(
      `BTQ1.${tamperedPayload}.${parts[2]!}`,
      'BTQ-ABCD-12',
      publicJwk,
    )
    expect(tampered.valid).toBe(false)

    const malformed = await verifyLicenseToken('not-a-token', 'BTQ-ABCD-12', publicJwk)
    expect(malformed.valid).toBe(false)
  })

  it('evaluates trial, reminder, expiry, and lifetime states accurately', () => {
    const start = 1_700_000_000_000

    // Day 1 of trial -> active, no reminder
    expect(
      evaluateLicenseStatus({
        originInstalledAt: start,
        effectiveNow: start + 1 * DAY_MS,
        activeLicense: null,
      }),
    ).toMatchObject({
      mode: 'trial',
      canWrite: true,
      daysRemaining: 29,
      showReminder: false,
    })

    // Day 27 of trial (3 days left) -> active with reminder
    expect(
      evaluateLicenseStatus({
        originInstalledAt: start,
        effectiveNow: start + 27 * DAY_MS,
        activeLicense: null,
      }),
    ).toMatchObject({
      mode: 'trial',
      canWrite: true,
      daysRemaining: 3,
      showReminder: true,
    })

    // Day 31 of trial -> expired (read-only)
    expect(
      evaluateLicenseStatus({
        originInstalledAt: start,
        effectiveNow: start + 31 * DAY_MS,
        activeLicense: null,
      }),
    ).toMatchObject({
      mode: 'expired',
      canWrite: false,
      daysRemaining: 0,
      showReminder: true,
      expiredFrom: 'trial',
    })

    // Licensed yearly with 10 days left -> reminder shown
    expect(
      evaluateLicenseStatus({
        originInstalledAt: start,
        effectiveNow: start + 355 * DAY_MS,
        activeLicense: {
          v: 1,
          d: 'BTQ-ABCD-12',
          i: start,
          e: start + 365 * DAY_MS,
          p: 'yearly',
        },
      }),
    ).toMatchObject({
      mode: 'licensed',
      canWrite: true,
      daysRemaining: 10,
      showReminder: true,
      plan: 'yearly',
    })

    // Lifetime license -> never reminds or expires
    expect(
      evaluateLicenseStatus({
        originInstalledAt: start,
        effectiveNow: start + 2000 * DAY_MS,
        activeLicense: {
          v: 1,
          d: 'BTQ-ABCD-12',
          i: start,
          e: null,
          p: 'lifetime',
        },
      }),
    ).toMatchObject({
      mode: 'licensed',
      canWrite: true,
      daysRemaining: null,
      showReminder: false,
      plan: 'lifetime',
    })
  })

  it('extracts device IDs from WhatsApp messages and signs verified tokens round-trip', async () => {
    expect(
      extractDeviceIdFromText('مرحباً، اسم المحل: سمانة الخير\nرمز الجهاز: btq-4k8p-9x\nشكراً'),
    ).toBe('BTQ-4K8P-9X')
    expect(extractDeviceIdFromText('لا يوجد رمز هنا')).toBeNull()

    const kp = await globalThis.crypto.subtle.generateKey(
      { name: 'ECDSA', namedCurve: 'P-256' },
      true,
      ['sign', 'verify'],
    )
    const privateJwk = await globalThis.crypto.subtle.exportKey('jwk', kp.privateKey)
    const publicJwk = await globalThis.crypto.subtle.exportKey('jwk', kp.publicKey)

    const { token, payload } = await signLicenseToken(
      { deviceId: 'BTQ-4K8P-9X', plan: 'yearly' },
      privateJwk,
      publicJwk,
    )

    expect(token.startsWith('BTQ1.')).toBe(true)
    expect(payload.p).toBe('yearly')
    const verified = await verifyLicenseToken(token, 'BTQ-4K8P-9X', publicJwk)
    expect(verified).toEqual({ valid: true, payload })
  })
})

