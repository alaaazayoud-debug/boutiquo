import { Check, CheckCircle2, Copy, KeyRound, MessageCircle, ShieldCheck, X } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import {
  buildWhatsAppActivationUrl,
  LICENSE_PLAN_LABELS,
  SUPPORT_DISPLAY_PHONE,
} from '../../core/index.ts'
import { activateLicenseToken } from '../../db/index.ts'
import { useLicense } from './licenseContextValue.ts'

interface ActivationModalProps {
  shopName: string
}

export function ActivationModal({ shopName }: ActivationModalProps) {
  const { deviceId, status, isActivationOpen, closeActivationModal, refresh } = useLicense()

  const [tokenInput, setTokenInput] = useState('')
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [successMsg, setSuccessMsg] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  if (!isActivationOpen) {
    return null
  }

  const waUrl = buildWhatsAppActivationUrl(deviceId, shopName, status.mode)

  async function handleCopyDeviceId() {
    if (!deviceId || !navigator.clipboard?.writeText) return
    await navigator.clipboard.writeText(deviceId)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 2000)
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setSuccessMsg(null)
    setSubmitting(true)

    try {
      const payload = await activateLicenseToken(tokenInput)
      refresh()
      setTokenInput('')
      setSuccessMsg(`تم التفعيل بنجاح (${LICENSE_PLAN_LABELS[payload.p]})`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تفعيل الكود')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4">
      <div className="max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:rounded-3xl">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-pink-700" />
            <h2 className="text-base font-extrabold text-slate-900">ترخيص وتفعيل بوتيك</h2>
          </div>
          <button
            type="button"
            aria-label="إغلاق"
            onClick={closeActivationModal}
            className="rounded-xl p-1.5 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mb-4 rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-slate-600">حالة الاشتراك</span>
            <span
              className={`rounded-full px-2.5 py-0.5 font-bold ${
                status.mode === 'licensed'
                  ? 'bg-pink-100 text-pink-800'
                  : status.mode === 'trial'
                    ? 'bg-amber-100 text-amber-900'
                    : 'bg-rose-100 text-rose-800'
              }`}
            >
              {status.mode === 'licensed'
                ? status.plan
                  ? LICENSE_PLAN_LABELS[status.plan]
                  : 'مفعّل'
                : status.mode === 'trial'
                  ? `فترة تجريبية (${status.daysRemaining} يوم متبقي)`
                  : 'منتهي — وضع القراءة فقط'}
            </span>
          </div>

          {status.expiresAt !== null && (
            <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500">
              <span>تاريخ الانتهاء</span>
              <span className="font-semibold text-slate-700">
                {new Date(status.expiresAt).toLocaleDateString('ar-SY', { dateStyle: 'medium' })}
              </span>
            </div>
          )}
        </div>

        <div className="mb-4 rounded-2xl border border-pink-200 bg-pink-50/70 p-3.5">
          <div className="text-xs font-bold text-pink-950">1. أرسل رمز جهازك للتفعيل</div>
          <div className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-pink-200 bg-white px-3 py-2">
            <span className="font-mono text-sm font-extrabold tracking-wider text-slate-950" dir="ltr">
              {deviceId || '...'}
            </span>
            <button
              type="button"
              onClick={() => void handleCopyDeviceId()}
              className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-700 hover:bg-slate-200"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-pink-700" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'تم النسخ' : 'نسخ'}
            </button>
          </div>

          <a
            href={waUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-2.5 flex w-full items-center justify-center gap-2 rounded-xl bg-pink-700 px-4 py-2.5 text-xs font-bold text-white hover:bg-pink-800"
          >
            <MessageCircle className="h-4 w-4" />
            إرسال طلب التفعيل على واتساب ({SUPPORT_DISPLAY_PHONE})
          </a>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
          <label className="block">
            <span className="mb-1 flex items-center gap-1.5 text-xs font-bold text-slate-700">
              <KeyRound className="h-3.5 w-3.5 text-pink-700" />
              2. الصق كود التفعيل هنا
            </span>
            <textarea
              required
              rows={3}
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value)}
              placeholder="BTQ1...."
              dir="ltr"
              className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 font-mono text-xs outline-none focus:border-pink-600 focus:bg-white"
            />
          </label>

          {error && (
            <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
              {error}
            </p>
          )}
          {successMsg && (
            <p className="flex items-center gap-1.5 rounded-xl bg-pink-50 px-3 py-2 text-xs font-bold text-pink-800">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              {successMsg}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting || !tokenInput.trim()}
            className="w-full rounded-xl bg-slate-900 px-4 py-3 text-sm font-bold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {submitting ? 'جاري التحقق...' : 'تفعيل الآن'}
          </button>
        </form>
      </div>
    </div>
  )
}

