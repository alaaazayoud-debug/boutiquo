export const DAY_MS = 86_400_000
export const TRIAL_DAYS = 30
export const TRIAL_REMINDER_DAYS = 5
export const LICENSE_REMINDER_DAYS = 15

export const SUPPORT_WHATSAPP_PHONE = '963966262458'
export const SUPPORT_DISPLAY_PHONE = '0966262458'

export const LICENSE_PUBLIC_KEY_JWK: JsonWebKey = {
  key_ops: ['verify'],
  ext: true,
  kty: 'EC',
  crv: 'P-256',
  x: 'I74CGGbpHdepV1TDGhS7Ekv2wIY1NJ2bgSub8ANoyvQ',
  y: 's6crDMIkl_tP_OtqI1lMRKxWZRAU_CNCYYYQ9DayXKY',
}

export type LicensePlan = 'monthly' | 'semiannual' | 'yearly' | 'lifetime'

export const LICENSE_PLAN_LABELS: Record<LicensePlan, string> = {
  monthly: 'اشتراك شهري',
  semiannual: 'اشتراك 6 أشهر',
  yearly: 'اشتراك سنوي',
  lifetime: 'تفعيل دائم',
}

export const LICENSE_PLAN_DAYS: Record<LicensePlan, number | null> = {
  monthly: 30,
  semiannual: 183,
  yearly: 365,
  lifetime: null,
}

export interface LicensePayload {
  v: 1
  d: string
  i: number
  e: number | null
  p: LicensePlan
}

export type LicenseMode = 'trial' | 'licensed' | 'expired'

export interface LicenseStatus {
  mode: LicenseMode
  canWrite: boolean
  expiresAt: number | null
  daysRemaining: number | null
  showReminder: boolean
  plan?: LicensePlan
  expiredFrom?: 'trial' | 'licensed'
}

const DEVICE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

export function normalizeDeviceId(raw: string): string {
  return raw.trim().toUpperCase()
}

/** Extracts a Boutiquo device ID (e.g. BTQ-4K8P-9X) from any raw text or WhatsApp message. */
export function extractDeviceIdFromText(raw: string): string | null {
  const match = /\bBTQ-[A-Z0-9]{4}-[A-Z0-9]{2}\b/i.exec(raw)
  return match ? match[0].toUpperCase() : null
}

export function generateDeviceId(): string {
  const bytes = new Uint8Array(6)
  globalThis.crypto.getRandomValues(bytes)
  const chars = Array.from(bytes, (b) => DEVICE_ALPHABET[b % DEVICE_ALPHABET.length] ?? 'A').join(
    '',
  )
  return `BTQ-${chars.slice(0, 4)}-${chars.slice(4, 6)}`
}

export function encodeBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) {
    binary += String.fromCharCode(byte)
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

export function decodeBase64Url(str: string): Uint8Array {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (str.length % 4)) % 4)
  const binary = atob(padded)
  const out = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i)
  }
  return out
}

export type VerifyLicenseResult =
  | { valid: true; payload: LicensePayload }
  | { valid: false; reason: string }

function isValidPlan(value: unknown): value is LicensePlan {
  return value === 'monthly' || value === 'semiannual' || value === 'yearly' || value === 'lifetime'
}

export async function verifyLicenseToken(
  rawToken: string,
  expectedDeviceId: string,
  publicKeyJwk: JsonWebKey = LICENSE_PUBLIC_KEY_JWK,
): Promise<VerifyLicenseResult> {
  const cleaned = rawToken.replace(/\s+/g, '')
  const parts = cleaned.split('.')
  if (parts.length !== 3 || parts[0] !== 'BTQ1') {
    return { valid: false, reason: 'كود التفعيل غير صالح أو تنسيقه غير صحيح' }
  }

  const payloadB64 = parts[1]!
  const sigB64 = parts[2]!

  let sigBytes: Uint8Array
  let payloadBytes: Uint8Array
  try {
    sigBytes = decodeBase64Url(sigB64)
    payloadBytes = decodeBase64Url(payloadB64)
  } catch {
    return { valid: false, reason: 'كود التفعيل تالف' }
  }

  try {
    const publicKey = await globalThis.crypto.subtle.importKey(
      'jwk',
      publicKeyJwk,
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['verify'],
    )
    const signingData = new TextEncoder().encode(`BTQ1.${payloadB64}`)
    const ok = await globalThis.crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      publicKey,
      sigBytes as BufferSource,
      signingData as BufferSource,
    )
    if (!ok) {
      return { valid: false, reason: 'توقيع كود التفعيل غير صحيح' }
    }
  } catch {
    return { valid: false, reason: 'تعذر التحقق من كود التفعيل' }
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(new TextDecoder().decode(payloadBytes))
  } catch {
    return { valid: false, reason: 'بيانات كود التفعيل غير صالحة' }
  }

  if (typeof parsed !== 'object' || parsed === null) {
    return { valid: false, reason: 'بيانات كود التفعيل غير صالحة' }
  }

  const rec = parsed as Record<string, unknown>
  if (
    rec.v !== 1 ||
    typeof rec.d !== 'string' ||
    typeof rec.i !== 'number' ||
    (rec.e !== null && typeof rec.e !== 'number') ||
    !isValidPlan(rec.p)
  ) {
    return { valid: false, reason: 'بنية كود التفعيل غير مدعومة' }
  }

  if (normalizeDeviceId(rec.d) !== normalizeDeviceId(expectedDeviceId)) {
    return { valid: false, reason: 'هذا الكود مخصص لجهاز آخر' }
  }

  return {
    valid: true,
    payload: {
      v: 1,
      d: normalizeDeviceId(rec.d),
      i: rec.i,
      e: rec.e,
      p: rec.p,
    },
  }
}

export function evaluateLicenseStatus(input: {
  originInstalledAt: number
  effectiveNow: number
  activeLicense: LicensePayload | null
}): LicenseStatus {
  const { originInstalledAt, effectiveNow, activeLicense } = input
  const trialEndsAt = originInstalledAt + TRIAL_DAYS * DAY_MS

  if (activeLicense) {
    if (activeLicense.e === null) {
      return {
        mode: 'licensed',
        canWrite: true,
        expiresAt: null,
        daysRemaining: null,
        showReminder: false,
        plan: activeLicense.p,
      }
    }

    if (effectiveNow < activeLicense.e) {
      const daysRemaining = Math.max(1, Math.ceil((activeLicense.e - effectiveNow) / DAY_MS))
      return {
        mode: 'licensed',
        canWrite: true,
        expiresAt: activeLicense.e,
        daysRemaining,
        showReminder: daysRemaining <= LICENSE_REMINDER_DAYS,
        plan: activeLicense.p,
      }
    }

    return {
      mode: 'expired',
      canWrite: false,
      expiresAt: activeLicense.e,
      daysRemaining: 0,
      showReminder: true,
      plan: activeLicense.p,
      expiredFrom: 'licensed',
    }
  }

  if (effectiveNow < trialEndsAt) {
    const daysRemaining = Math.max(1, Math.ceil((trialEndsAt - effectiveNow) / DAY_MS))
    return {
      mode: 'trial',
      canWrite: true,
      expiresAt: trialEndsAt,
      daysRemaining,
      showReminder: daysRemaining <= TRIAL_REMINDER_DAYS,
    }
  }

  return {
    mode: 'expired',
    canWrite: false,
    expiresAt: trialEndsAt,
    daysRemaining: 0,
    showReminder: true,
    expiredFrom: 'trial',
  }
}

export function buildWhatsAppActivationUrl(
  deviceId: string,
  shopName: string,
  mode: LicenseMode,
): string {
  const actionText =
    mode === 'licensed'
      ? 'أرغب بتجديد اشتراك تطبيق بوتيك'
      : 'أرغب بتفعيل اشتراك تطبيق بوتيك'
  const text = `مرحباً، ${actionText}.\nاسم المحل: ${shopName}\nرمز الجهاز: ${deviceId}`
  return `https://wa.me/${SUPPORT_WHATSAPP_PHONE}?text=${encodeURIComponent(text)}`
}

export interface SignLicenseTokenInput {
  deviceId: string
  plan: LicensePlan
  customDays?: number
  issuedAt?: number
}

/**
 * Signs an offline ECDSA P-256 activation token using the developer's private JWK
 * and immediately verifies it against the embedded public key (or custom public key).
 */
export async function signLicenseToken(
  input: SignLicenseTokenInput,
  privateKeyJwk: JsonWebKey,
  verifyPublicKeyJwk: JsonWebKey = LICENSE_PUBLIC_KEY_JWK,
): Promise<{ token: string; payload: LicensePayload }> {
  const normalizedDevice = normalizeDeviceId(input.deviceId)
  if (!/^BTQ-[A-Z0-9]{4}-[A-Z0-9]{2}$/.test(normalizedDevice)) {
    throw new Error(`تنسيق رمز الجهاز غير صحيح: "${normalizedDevice}" (المتوقع BTQ-XXXX-XX)`)
  }

  const issuedAt = input.issuedAt ?? Date.now()
  let durationDays: number | null = LICENSE_PLAN_DAYS[input.plan]
  if (input.customDays !== undefined && input.plan !== 'lifetime') {
    if (!Number.isInteger(input.customDays) || input.customDays <= 0) {
      throw new RangeError('عدد الأيام المخصص يجب أن يكون رقماً صحيحاً أكبر من صفر')
    }
    durationDays = input.customDays
  }

  const expiresAt = durationDays === null ? null : issuedAt + durationDays * DAY_MS
  const payload: LicensePayload = {
    v: 1,
    d: normalizedDevice,
    i: issuedAt,
    e: expiresAt,
    p: input.plan,
  }

  const payloadB64 = encodeBase64Url(new TextEncoder().encode(JSON.stringify(payload)))
  const signingData = new TextEncoder().encode(`BTQ1.${payloadB64}`)

  const privateKey = await globalThis.crypto.subtle.importKey(
    'jwk',
    privateKeyJwk,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  )
  const sigBuffer = await globalThis.crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    privateKey,
    signingData as BufferSource,
  )

  const token = `BTQ1.${payloadB64}.${encodeBase64Url(new Uint8Array(sigBuffer))}`
  const check = await verifyLicenseToken(token, normalizedDevice, verifyPublicKeyJwk)
  if (!check.valid) {
    throw new Error('المفتاح السري المستورد لا يطابق مفتاح التحقق في التطبيق')
  }

  return { token, payload }
}

