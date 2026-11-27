import { Percent, X } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { bulkAdjustPrices, type CategoryWithCount } from '../../db/index.ts'

interface BulkPriceModalProps {
  categories: readonly CategoryWithCount[]
  totalProducts: number
  onClose: () => void
}

const ROUNDING_STEPS = [
  { label: 'بدون تقريب (قرش)', value: 1 },
  { label: 'أقرب 1 ل.س', value: 100 },
  { label: 'أقرب 5 ل.س', value: 500 },
  { label: 'أقرب 10 ل.س', value: 1000 },
  { label: 'أقرب 50 ل.س', value: 5000 },
] as const

export function BulkPriceModal({ categories, totalProducts, onClose }: BulkPriceModalProps) {
  const [categoryId, setCategoryId] = useState('')
  const [percent, setPercent] = useState('10')
  const [roundStep, setRoundStep] = useState(100)
  const [error, setError] = useState<string | null>(null)
  const [resultMsg, setResultMsg] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const targetCount = categoryId
    ? (categories.find((c) => c.id === categoryId)?.productCount ?? 0)
    : totalProducts

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setResultMsg(null)
    setSaving(true)

    try {
      const updated = await bulkAdjustPrices({
        categoryId: categoryId || undefined,
        percent,
        roundStepPiasters: roundStep,
      })
      setResultMsg(`تم تحديث أسعار ${updated} صنف بنجاح`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تعديل الأسعار')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-30 flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4">
      <div className="w-full max-w-md rounded-t-3xl bg-white p-5 shadow-xl sm:rounded-3xl">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Percent className="h-5 w-5 text-pink-700" />
            <h2 className="text-base font-extrabold text-slate-900">تعديل الأسعار جماعياً</h2>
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
            <span className="mb-1 block text-xs font-semibold text-slate-600">الأصناف المشمولة</span>
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm outline-none focus:border-pink-600 focus:bg-white"
            >
              <option value="">كل الأصناف ({totalProducts})</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name} ({cat.productCount})
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-slate-600">
              النسبة المئوية (% — استخدم سالب للتخفيض مثل -5)
            </span>
            <input
              required
              inputMode="decimal"
              value={percent}
              onChange={(e) => setPercent(e.target.value)}
              placeholder="10"
              className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm font-bold outline-none focus:border-pink-600 focus:bg-white"
            />
          </label>

          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-slate-600">تقريب السعر الناتج</span>
            <select
              value={roundStep}
              onChange={(e) => setRoundStep(Number(e.target.value))}
              className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm outline-none focus:border-pink-600 focus:bg-white"
            >
              {ROUNDING_STEPS.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>

          {error && (
            <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
              {error}
            </p>
          )}
          {resultMsg && (
            <p className="rounded-xl bg-pink-50 px-3 py-2 text-xs font-bold text-pink-800">
              {resultMsg}
            </p>
          )}

          <div className="flex gap-2 pt-2">
            <button
              type="submit"
              disabled={saving || targetCount === 0}
              className="flex-1 rounded-xl bg-pink-700 px-4 py-3 text-sm font-bold text-white hover:bg-pink-800 disabled:opacity-50"
            >
              {saving ? 'جاري التعديل...' : `تطبيق على ${targetCount} صنف`}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-300 px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              إغلاق
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

