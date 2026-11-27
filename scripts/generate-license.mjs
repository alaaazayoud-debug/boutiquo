import { readFileSync } from 'node:fs'
import { stdin as input, stdout as output } from 'node:process'
import { createInterface } from 'node:readline/promises'

const DAY_MS = 86_400_000

const PLAN_DURATIONS_DAYS = {
  monthly: 30,
  semiannual: 183,
  yearly: 365,
  lifetime: null,
}

const PLAN_LABELS = {
  monthly: 'شهر واحد (30 يوم)',
  semiannual: '6 أشهر (183 يوم)',
  yearly: 'سنة كاملة (365 يوم)',
  lifetime: 'دائم (مدى الحياة)',
}

function toBase64Url(bytes) {
  return Buffer.from(bytes)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '')
}

function parseCliArgs(argv) {
  const args = {}
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i]
    if (token === '--device' && argv[i + 1]) {
      args.device = argv[i + 1]
      i += 1
    } else if (token === '--plan' && argv[i + 1]) {
      args.plan = argv[i + 1]
      i += 1
    }
  }
  return args
}

async function main() {
  const keyPath = new URL('../.secrets/license-private.jwk.json', import.meta.url)
  let privateJwk
  try {
    privateJwk = JSON.parse(readFileSync(keyPath, 'utf-8'))
  } catch {
    console.error('Error: Private key not found at .secrets/license-private.jwk.json')
    process.exit(1)
  }

  const cli = parseCliArgs(process.argv.slice(2))
  let deviceId = cli.device
  let plan = cli.plan

  if (!deviceId || !plan) {
    const rl = createInterface({ input, output })
    try {
      if (!deviceId) {
        deviceId = await rl.question('أدخل رمز الجهاز (مثال BTQ-4K8P-9X): ')
      }
      if (!plan) {
        console.log('الباقات المتاحة: monthly | semiannual | yearly | lifetime')
        plan = (await rl.question('اختر الباقة [yearly]: ')).trim() || 'yearly'
      }
    } finally {
      rl.close()
    }
  }

  const normalizedDevice = String(deviceId).trim().toUpperCase()
  if (!/^BTQ-[A-Z0-9]{4}-[A-Z0-9]{2}$/.test(normalizedDevice)) {
    console.error(`تنسيق رمز الجهاز غير متوقع: "${normalizedDevice}" (المتوقع BTQ-XXXX-XX)`)
    process.exit(1)
  }

  if (!Object.hasOwn(PLAN_DURATIONS_DAYS, plan)) {
    console.error(`باقة غير معروفة: "${plan}". المتاح: monthly, semiannual, yearly, lifetime`)
    process.exit(1)
  }

  const issuedAt = Date.now()
  const durationDays = PLAN_DURATIONS_DAYS[plan]
  const expiresAt = durationDays === null ? null : issuedAt + durationDays * DAY_MS

  const payload = {
    v: 1,
    d: normalizedDevice,
    i: issuedAt,
    e: expiresAt,
    p: plan,
  }

  const payloadB64 = toBase64Url(new TextEncoder().encode(JSON.stringify(payload)))
  const signingInput = new TextEncoder().encode(`BTQ1.${payloadB64}`)

  const privateKey = await globalThis.crypto.subtle.importKey(
    'jwk',
    privateJwk,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  )

  const sigBuffer = await globalThis.crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    privateKey,
    signingInput,
  )

  const token = `BTQ1.${payloadB64}.${toBase64Url(new Uint8Array(sigBuffer))}`
  const expiryText =
    expiresAt === null
      ? 'بدون تاريخ انتهاء'
      : new Date(expiresAt).toLocaleDateString('ar-SY', { dateStyle: 'medium' })

  console.log('\n=== كود التفعيل جاهز ===')
  console.log(`الجهاز: ${normalizedDevice}`)
  console.log(`الباقة: ${PLAN_LABELS[plan]}`)
  console.log(`الانتهاء: ${expiryText}`)
  console.log('\nالكود:\n')
  console.log(token)
  console.log('\n=== رسالة جاهزة للنسخ على واتساب ===\n')
  console.log(
    `أهلاً بك، تم تفعيل تطبيق بوتيك لجهازك (${normalizedDevice}) باقة: ${PLAN_LABELS[plan]}.\nانسخ الكود التالي وألصقه في التطبيق:\n\n${token}`,
  )
}

void main()

