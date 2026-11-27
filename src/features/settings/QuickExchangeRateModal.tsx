import { ArrowLeftRight, X } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { fromMajorUnits, money, toMajorUnits } from '../../core/index.ts'
import { saveShopSettings, type ShopSettings } from '../../db/index.ts'

interface QuickExchangeRateModalProps {
  settings: ShopSettings
  onClose: () => void
}

export function QuickExchangeRateModal({ settings, onClose }: QuickExchangeRateModalProps) {
  const [rateInput, setRateInput] = useState(
    String(toMajorUnits(money(settings.sypPiastersPerUsd))),
  )
  const [roundingStep, setRoundingStep] = useState(settings.roundingStepPiasters)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setSaving(true)
    try {
      const rateMoney = fromMajorUnits(rateInput, 'SYP', { allowNegative: false })
      if (rateMoney.amount <= 0) {
        throw new Error('سعر الصرف يجب أن يكون أكبر من صفر')
      }
      await saveShopSettings({
        sypPiastersPerUsd: rateMoney.amount,
        roundingStepPiasters: roundingStep,
      })
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر حفظ سعر الصرف')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4">
      <div className="w-full max-w-sm rounded-t-3xl bg-white p-5 shadow-xl sm:rounded-3xl">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ArrowLeftRight className="h-5 w-5 text-pink-700" />
            <h2 className="text-base font-extrabold text-slate-900">تحديث سعر الصرف</h2>
          </div>
          <button
            type="button"
            aria-label="إغلاق"
            onClick={onClose}
            className="rounded-xl p-1.5 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-slate-600">
              سعر صرف 1 دولار (ل.س جديدة)
            </span>
            <input
              required
              autoFocus
              inputMode="decimal"
              value={rateInput}
              onChange={(e) => setRateInput(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-base font-extrabold outline-none focus:border-pink-600 focus:bg-white"
            />
          </label>

          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-slate-600">
              تقريب الأسعار المحولة
            </span>
            <select
              value={roundingStep}
              onChange={(e) => setRoundingStep(Number(e.target.value))}
              className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm outline-none focus:border-pink-600 focus:bg-white"
            >
              <option value={1}>بدون تقريب (قرش)</option>
              <option value={100}>أقرب 1 ل.س</option>
              <option value={500}>أقرب 5 ل.س</option>
              <option value={1000}>أقرب 10 ل.س</option>
            </select>
          </label>

          {error && (
            <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-xl bg-pink-700 px-4 py-3 text-sm font-bold text-white hover:bg-pink-800 disabled:opacity-50"
          >
            {saving ? 'جاري الحفظ...' : 'اعتماد سعر الصرف'}
          </button>
        </form>
      </div>
    </div>
  )
}

