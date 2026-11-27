import {
  Check,
  Copy,
  KeyRound,
  Lock,
  MessageCircle,
  Send,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react'
import { useState, type ChangeEvent, type FormEvent } from 'react'
import {
  extractDeviceIdFromText,
  LICENSE_PLAN_LABELS,
  signLicenseToken,
  type LicensePlan,
} from '../../core/index.ts'

const SIGNER_KEY_STORAGE = 'boutiquo_dev_signer_jwk_v1'
const ISSUED_HISTORY_STORAGE = 'boutiquo_dev_issued_history_v1'

interface IssuedLicenseEntry {
  id: string
  deviceId: string
  shopName: string
  plan: LicensePlan
  issuedAt: number
  expiresAt: number | null
  token: string
}

function loadSavedPrivateKey(): JsonWebKey | null {
  try {
    const raw = window.localStorage.getItem(SIGNER_KEY_STORAGE)
    if (!raw) return null
    const parsed = JSON.parse(raw) as JsonWebKey
    if (parsed.kty === 'EC' && parsed.crv === 'P-256' && typeof parsed.d === 'string') {
      return parsed
    }
    return null
  } catch {
    return null
  }
}

function loadIssuedHistory(): IssuedLicenseEntry[] {
  try {
    const raw = window.localStorage.getItem(ISSUED_HISTORY_STORAGE)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as IssuedLicenseEntry[]) : []
  } catch {
    return []
  }
}

function extractShopNameFromText(raw: string): string | null {
  const match = /اسم\s+المحل\s*[:：]\s*(.+)/i.exec(raw)
  return match?.[1]?.trim() || null
}

function buildCustomerReply(entry: IssuedLicenseEntry): string {
  const expiryText =
    entry.expiresAt === null
      ? 'دائم (بدون تاريخ انتهاء)'
      : new Date(entry.expiresAt).toLocaleDateString('ar-SY', { dateStyle: 'medium' })
  const greeting = entry.shopName ? `أهلاً بك (${entry.shopName})` : 'أهلاً بك'
  return `${greeting}، تم تفعيل تطبيق بوتيك لجهازك (${entry.deviceId}).\nالباقة: ${LICENSE_PLAN_LABELS[entry.plan]}\nالصلاحية حتى: ${expiryText}\n\nانسخ الكود التالي وألصقه في التطبيق:\n\n${entry.token}`
}

interface KeygenPageProps {
  onBackToApp: () => void
}

export function KeygenPage({ onBackToApp }: KeygenPageProps) {
  const [privateKey, setPrivateKey] = useState<JsonWebKey | null>(() => loadSavedPrivateKey())
  const [keyPasteInput, setKeyPasteInput] = useState('')
  const [keyError, setKeyError] = useState<string | null>(null)
  const [importingKey, setImportingKey] = useState(false)

  const [rawInput, setRawInput] = useState('')
  const [shopName, setShopName] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')
  const [plan, setPlan] = useState<LicensePlan>('yearly')
  const [customDaysInput, setCustomDaysInput] = useState('')
  const [genError, setGenError] = useState<string | null>(null)
  const [generating, setGenerating] = useState(false)

  const [latestEntry, setLatestEntry] = useState<IssuedLicenseEntry | null>(null)
  const [history, setHistory] = useState<IssuedLicenseEntry[]>(() => loadIssuedHistory())
  const [copiedFlag, setCopiedFlag] = useState<'token' | 'reply' | string | null>(null)

  const detectedDeviceId = extractDeviceIdFromText(rawInput)

  async function validateAndSaveKey(rawJson: string) {
    setKeyError(null)
    setImportingKey(true)
    try {
      const parsed = JSON.parse(rawJson.trim()) as JsonWebKey
      if (parsed.kty !== 'EC' || parsed.crv !== 'P-256' || typeof parsed.d !== 'string') {
        throw new Error('الملف ليس مفتاح ECDSA P-256 سرياً صالحاً')
      }
      // Self-test signing against the app's embedded public key before saving
      await signLicenseToken({ deviceId: 'BTQ-TEST-01', plan: 'monthly' }, parsed)
      window.localStorage.setItem(SIGNER_KEY_STORAGE, JSON.stringify(parsed))
      setPrivateKey(parsed)
      setKeyPasteInput('')
    } catch (err) {
      setKeyError(err instanceof Error ? err.message : 'تعذر قراءة أو التحقق من المفتاح السري')
    } finally {
      setImportingKey(false)
    }
  }

  async function handleFileUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const text = await file.text()
    await validateAndSaveKey(text)
  }

  function handleClearPrivateKey() {
    window.localStorage.removeItem(SIGNER_KEY_STORAGE)
    setPrivateKey(null)
    setLatestEntry(null)
  }

  function handleRawInputChange(value: string) {
    setRawInput(value)
    const foundShop = extractShopNameFromText(value)
    if (foundShop && !shopName.trim()) {
      setShopName(foundShop)
    }
  }

  async function handleGenerate(e: FormEvent) {
    e.preventDefault()
    if (!privateKey) return
    setGenError(null)

    const deviceId = detectedDeviceId ?? rawInput.trim().toUpperCase()
    if (!deviceId) {
      setGenError('أدخل رمز الجهاز أو ألصق رسالة الزبون من واتساب')
      return
    }

    let customDays: number | undefined
    if (plan !== 'lifetime' && customDaysInput.trim()) {
      const n = Number(customDaysInput.trim())
      if (!Number.isInteger(n) || n <= 0) {
        setGenError('عدد الأيام المخصص يجب أن يكون رقماً صحيحاً أكبر من صفر')
        return
      }
      customDays = n
    }

    setGenerating(true)
    try {
      const { token, payload } = await signLicenseToken(
        { deviceId, plan, customDays },
        privateKey,
      )
      const entry: IssuedLicenseEntry = {
        id: `${payload.d}-${payload.i}`,
        deviceId: payload.d,
        shopName: shopName.trim(),
        plan: payload.p,
        issuedAt: payload.i,
        expiresAt: payload.e,
        token,
      }
      setLatestEntry(entry)
      const nextHistory = [entry, ...history].slice(0, 100)
      setHistory(nextHistory)
      window.localStorage.setItem(ISSUED_HISTORY_STORAGE, JSON.stringify(nextHistory))
    } catch (err) {
      setGenError(err instanceof Error ? err.message : 'تعذر توليد كود التفعيل')
    } finally {
      setGenerating(false)
    }
  }

  async function copyText(text: string, flag: string) {
    await navigator.clipboard.writeText(text)
    setCopiedFlag(flag)
    window.setTimeout(() => setCopiedFlag(null), 2000)
  }

  async function shareReply(entry: IssuedLicenseEntry) {
    const reply = buildCustomerReply(entry)
    const digits = customerPhone.replace(/\D+/g, '')
    if (digits.length >= 8) {
      const normalized = digits.startsWith('09')
        ? `963${digits.slice(1)}`
        : digits.startsWith('9') && digits.length === 9
          ? `963${digits}`
          : digits
      window.open(`https://wa.me/${normalized}?text=${encodeURIComponent(reply)}`, '_blank')
      return
    }

    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: `تفعيل بوتيك — ${entry.deviceId}`, text: reply })
        return
      } catch {
        // User cancelled or unsupported — fall back to WhatsApp share URL
      }
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(reply)}`, '_blank')
  }

  function removeHistoryItem(id: string) {
    const next = history.filter((item) => item.id !== id)
    setHistory(next)
    window.localStorage.setItem(ISSUED_HISTORY_STORAGE, JSON.stringify(next))
  }

  return (
    <div className="mx-auto max-w-xl space-y-4 pb-8">
      <section className="rounded-3xl bg-slate-900 p-4 text-white shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <KeyRound className="h-5 w-5 text-pink-400" />
            <div>
              <h1 className="text-base font-extrabold">مولّد أكواد تفعيل بوتيك</h1>
              <p className="text-[11px] text-slate-300">
                أداة المطور الخاصة — يعمل أوفلاين من موبايلك بأمان تام
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onBackToApp}
            className="rounded-xl bg-white/10 px-3 py-1.5 text-xs font-bold text-white hover:bg-white/20"
          >
            العودة للتطبيق
          </button>
        </div>
      </section>

      {!privateKey ? (
        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-start gap-2 rounded-2xl bg-amber-50 p-3 text-xs text-amber-950">
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <div>
              <p className="font-bold">استيراد المفتاح السري (مرة واحدة فقط على جهازك)</p>
              <p className="mt-0.5 text-[11px] text-amber-900">
                المفتاح السري غير موجود في كود التطبيق أبداً. اختر ملف{' '}
                <code className="font-mono" dir="ltr">
                  license-private.jwk.json
                </code>{' '}
                أو ألصق محتواه هنا ليُحفظ محلياً في متصفحك فقط.
              </p>
            </div>
          </div>

          <label className="flex cursor-pointer items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-pink-300 bg-pink-50/50 px-4 py-4 text-xs font-extrabold text-pink-800 hover:bg-pink-50">
            <Upload className="h-4 w-4" />
            اختيار ملف license-private.jwk.json من الجهاز
            <input
              type="file"
              accept=".json,application/json"
              onChange={(e) => void handleFileUpload(e)}
              className="hidden"
            />
          </label>

          <div className="text-center text-[11px] font-semibold text-slate-400">
            أو ألصق محتوى ملف المفتاح مباشرة
          </div>

          <textarea
            rows={4}
            dir="ltr"
            value={keyPasteInput}
            onChange={(e) => setKeyPasteInput(e.target.value)}
            placeholder='{"kty":"EC","crv":"P-256","d":"...","x":"...","y":"..."}'
            className="w-full rounded-xl border border-slate-300 bg-slate-50 p-3 font-mono text-[11px] outline-none focus:border-pink-600 focus:bg-white"
          />

          {keyError && (
            <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
              {keyError}
            </p>
          )}

          <button
            type="button"
            disabled={importingKey || !keyPasteInput.trim()}
            onClick={() => void validateAndSaveKey(keyPasteInput)}
            className="w-full rounded-xl bg-pink-700 px-4 py-3 text-sm font-bold text-white hover:bg-pink-800 disabled:opacity-50"
          >
            {importingKey ? 'جاري التحقق من المفتاح...' : 'حفظ المفتاح السري على هذا الجهاز'}
          </button>
        </section>
      ) : (
        <>
          <section className="flex items-center justify-between gap-2 rounded-2xl border border-pink-200 bg-pink-50 px-3.5 py-2.5 text-xs">
            <span className="flex items-center gap-1.5 font-bold text-pink-900">
              <ShieldCheck className="h-4 w-4 text-pink-700" />
              المفتاح السري محفوظ ومطابق 100% على هذا الجهاز
            </span>
            <button
              type="button"
              onClick={handleClearPrivateKey}
              className="rounded-lg px-2 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-100"
            >
              مسح المفتاح
            </button>
          </section>

          <form
            onSubmit={(e) => void handleGenerate(e)}
            className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
          >
            <label className="block">
              <span className="mb-1 block text-xs font-bold text-slate-700">
                ألصق رسالة الزبون من واتساب أو رمز الجهاز *
              </span>
              <textarea
                rows={3}
                required
                value={rawInput}
                onChange={(e) => handleRawInputChange(e.target.value)}
                placeholder="مثال: BTQ-4K8P-9X — أو ألصق رسالة الواتساب كاملة وسيتم استخراج الرمز تلقائياً"
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-xs font-semibold outline-none focus:border-pink-600 focus:bg-white"
              />
              {detectedDeviceId && (
                <div className="mt-1 flex items-center gap-1.5 text-[11px] font-bold text-pink-700">
                  <Check className="h-3.5 w-3.5" />
                  تم استخراج رمز الجهاز:{' '}
                  <span className="font-mono" dir="ltr">
                    {detectedDeviceId}
                  </span>
                </div>
              )}
            </label>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-slate-600">
                  اسم الزبون / المحل (للسجل)
                </span>
                <input
                  value={shopName}
                  onChange={(e) => setShopName(e.target.value)}
                  placeholder="مثال: سمانة أبو أحمد"
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs outline-none focus:border-pink-600 focus:bg-white"
                />
              </label>

              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-slate-600">
                  رقم واتساب الزبون (اختياري للإرسال المباشر)
                </span>
                <input
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="09xxxxxxxx"
                  dir="ltr"
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs outline-none focus:border-pink-600 focus:bg-white"
                />
              </label>
            </div>

            <div>
              <span className="mb-1.5 block text-xs font-bold text-slate-700">اختر الباقة</span>
              <div className="grid grid-cols-2 gap-1.5 text-xs font-bold">
                {(
                  [
                    ['monthly', 'شهري (30 يوم)'],
                    ['semiannual', '6 أشهر (183 يوم)'],
                    ['yearly', 'سنوي (365 يوم)'],
                    ['lifetime', 'دائم (مدى الحياة)'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setPlan(key)}
                    className={`rounded-xl border py-2.5 transition ${
                      plan === key
                        ? 'border-pink-700 bg-pink-50 text-pink-800'
                        : 'border-slate-300 bg-white text-slate-600'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {plan !== 'lifetime' && (
              <label className="block">
                <span className="mb-1 block text-[11px] font-semibold text-slate-500">
                  عدد أيام مخصص (اختياري — اتركه فارغاً لمدة الباقة الافتراضية)
                </span>
                <input
                  inputMode="numeric"
                  value={customDaysInput}
                  onChange={(e) => setCustomDaysInput(e.target.value)}
                  placeholder="مثال: 15 أو 90"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs outline-none focus:border-pink-600 focus:bg-white"
                />
              </label>
            )}

            {genError && (
              <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                {genError}
              </p>
            )}

            <button
              type="submit"
              disabled={generating}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-pink-700 px-4 py-3 text-sm font-bold text-white shadow-xs hover:bg-pink-800 disabled:opacity-50"
            >
              <KeyRound className="h-4 w-4" />
              {generating ? 'جاري التوقيع والتحقق...' : 'توليد كود التفعيل'}
            </button>
          </form>

          {latestEntry && (
            <section className="space-y-3 rounded-2xl border-2 border-pink-500 bg-pink-50/40 p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs">
                <span className="font-extrabold text-pink-900">✅ كود التفعيل جاهز وموثّق</span>
                <span className="font-mono font-bold text-slate-700" dir="ltr">
                  {latestEntry.deviceId}
                </span>
              </div>

              <div
                dir="ltr"
                className="break-all rounded-xl border border-pink-200 bg-white p-3 font-mono text-[11px] text-slate-800 select-all"
              >
                {latestEntry.token}
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <button
                  type="button"
                  onClick={() => void shareReply(latestEntry)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-pink-700 px-3 py-2.5 text-xs font-bold text-white hover:bg-pink-800"
                >
                  <MessageCircle className="h-4 w-4" />
                  إرسال عبر واتساب
                </button>
                <button
                  type="button"
                  onClick={() => void copyText(buildCustomerReply(latestEntry), 'reply')}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2.5 text-xs font-bold text-white hover:bg-slate-800"
                >
                  {copiedFlag === 'reply' ? (
                    <Check className="h-4 w-4 text-pink-400" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                  {copiedFlag === 'reply' ? 'تم النسخ!' : 'نسخ الرسالة'}
                </button>
                <button
                  type="button"
                  onClick={() => void copyText(latestEntry.token, 'token')}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  {copiedFlag === 'token' ? (
                    <Check className="h-4 w-4 text-pink-700" />
                  ) : (
                    <Copy className="h-4 w-4" />
                  )}
                  {copiedFlag === 'token' ? 'تم النسخ!' : 'نسخ الكود فقط'}
                </button>
              </div>
            </section>
          )}

          {history.length > 0 && (
            <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <h2 className="mb-2.5 text-sm font-extrabold text-slate-900">
                سجل التراخيص الصادرة ({history.length})
              </h2>
              <ul className="divide-y divide-slate-100 text-xs">
                {history.map((item) => (
                  <li key={item.id} className="flex items-center justify-between gap-2 py-2.5">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-slate-900">
                          {item.shopName || 'بدون اسم محل'}
                        </span>
                        <span
                          className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-700"
                          dir="ltr"
                        >
                          {item.deviceId}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500">
                        {LICENSE_PLAN_LABELS[item.plan]} ·{' '}
                        {item.expiresAt === null
                          ? 'دائم'
                          : `ينتهي ${new Date(item.expiresAt).toLocaleDateString('ar-SY', { dateStyle: 'short' })}`}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void copyText(buildCustomerReply(item), item.id)}
                        className="rounded-lg bg-slate-100 px-2 py-1 text-[11px] font-bold text-slate-700 hover:bg-pink-50 hover:text-pink-800"
                      >
                        {copiedFlag === item.id ? 'نُسخ ✓' : 'نسخ'}
                      </button>
                      <button
                        type="button"
                        aria-label="حذف من السجل"
                        onClick={() => removeHistoryItem(item.id)}
                        className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  )
}
