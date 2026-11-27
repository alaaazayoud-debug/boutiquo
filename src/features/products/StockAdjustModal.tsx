import { useLiveQuery } from 'dexie-react-hooks'
import { ClipboardCheck, X } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { formatQuantity, parseScaledInt } from '../../core/index.ts'
import { adjustProductStock, listProductMovements, type ProductWithStock } from '../../db/index.ts'

interface StockAdjustModalProps {
  product: ProductWithStock
  onClose: () => void
}

const MOVEMENT_LABELS = {
  opening: 'رصيد أولي',
  purchase: 'مشتريات',
  sale: 'مبيع',
  return: 'مرتجع',
  adjustment: 'تسوية جرد',
} as const

export function StockAdjustModal({ product, onClose }: StockAdjustModalProps) {
  const [countedQty, setCountedQty] = useState(String(product.stockBase))
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const movements = useLiveQuery(() => listProductMovements(product.id, 10), [product.id], [])

  let previewDelta: number | null = null
  try {
    if (countedQty.trim()) {
      const targetBase = parseScaledInt(countedQty, 0, { allowNegative: false, label: 'الكمية' })
      previewDelta = targetBase - product.stockBase
    }
  } catch {
    previewDelta = null
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setSaving(true)

    try {
      const targetBase = parseScaledInt(countedQty, 0, { allowNegative: false, label: 'الكمية' })

      await adjustProductStock(product.id, targetBase, note)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تسجيل التسوية')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-30 flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4">
      <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:rounded-3xl">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ClipboardCheck className="h-5 w-5 text-pink-700" />
            <h2 className="text-base font-extrabold text-slate-900">جرد وتسوية: {product.name}</h2>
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

        <div className="mb-4 rounded-2xl bg-slate-50 p-3 text-xs text-slate-700">
          الرصيد المسجّل حالياً:{' '}
          <span className="font-bold text-slate-950">
            {formatQuantity(product.stockBase, product.saleMode)}
          </span>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-slate-600">
              الكمية الفعلية الموجودة (قطعة)
            </span>
            <input
              required
              autoFocus
              inputMode="decimal"
              value={countedQty}
              onChange={(e) => setCountedQty(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm font-bold outline-none focus:border-pink-600 focus:bg-white"
            />
          </label>

          {previewDelta !== null && previewDelta !== 0 && (
            <div
              className={`rounded-xl px-3 py-2 text-xs font-bold ${
                previewDelta > 0 ? 'bg-pink-50 text-pink-800' : 'bg-amber-50 text-amber-800'
              }`}
            >
              الفرق المسجّل كحركة تسوية:{' '}
              {previewDelta > 0 ? '+' : ''}
              {formatQuantity(previewDelta, product.saleMode)}
            </div>
          )}

          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-slate-600">سبب التسوية (اختياري)</span>
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="مثال: جرد دوري أو تلف"
              className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-pink-600 focus:bg-white"
            />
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
            {saving ? 'جاري الحفظ...' : 'اعتماد الرصيد الفعلي'}
          </button>
        </form>

        {movements.length > 0 && (
          <div className="mt-5 border-t border-slate-100 pt-4">
            <h3 className="mb-2 text-xs font-bold text-slate-500">آخر الحركات على الصنف</h3>
            <ul className="space-y-1.5 text-xs">
              {movements.map((m) => (
                <li
                  key={m.id}
                  className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2"
                >
                  <div>
                    <span className="font-semibold text-slate-800">{MOVEMENT_LABELS[m.type]}</span>
                    {m.note && <span className="mr-1.5 text-slate-500">({m.note})</span>}
                  </div>
                  <span
                    className={`font-bold ${
                      m.quantityDeltaBase >= 0 ? 'text-pink-700' : 'text-rose-700'
                    }`}
                  >
                    {m.quantityDeltaBase > 0 ? '+' : ''}
                    {formatQuantity(m.quantityDeltaBase, product.saleMode)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  )
}

