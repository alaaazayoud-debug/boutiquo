import { useLiveQuery } from 'dexie-react-hooks'
import { RotateCcw, X } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import {
  formatMoney,
  formatQuantity,
  getReturnableLines,
  gramsToKg,
  kgToGrams,
  money,
  parseScaledInt,
} from '../../core/index.ts'
import {
  createReturnInvoice,
  db,
  listCustomerLedger,
  type InvoiceRecord,
  type ReturnRefundMethod,
  type ShopSettings,
} from '../../db/index.ts'
import { useLicense } from '../license/licenseContextValue.ts'

interface ReturnInvoiceModalProps {
  originalInvoice: InvoiceRecord
  settings: ShopSettings
  onCompleted: (returnInvoice: InvoiceRecord) => void
  onClose: () => void
}

export function ReturnInvoiceModal({
  originalInvoice,
  settings,
  onCompleted,
  onClose,
}: ReturnInvoiceModalProps) {
  const { requireWrite } = useLicense()
  const priorReturns = useLiveQuery(
    () => db.invoices.where('originalInvoiceId').equals(originalInvoice.id).toArray(),
    [originalInvoice.id],
    [],
  )
  const customerEntries = useLiveQuery(
    () => (originalInvoice.customerId ? listCustomerLedger(originalInvoice.customerId) : []),
    [originalInvoice.customerId],
    [],
  )

  const liveCustomerDebt = Math.max(
    0,
    customerEntries.reduce((sum, e) => sum + e.amountDeltaPiasters, 0),
  )

  const returnableLines = getReturnableLines(originalInvoice.lines, priorReturns)

  const [inputs, setInputs] = useState<Record<string, string>>({})
  const [selectedRefundMethod, setSelectedRefundMethod] = useState<'cash' | 'credit' | null>(null)
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const effectiveRefundMethod: ReturnRefundMethod = originalInvoice.customerId
    ? (selectedRefundMethod ?? (liveCustomerDebt > 0 ? 'credit' : 'cash'))
    : 'cash'

  function fillAll() {
    const next: Record<string, string> = {}
    for (const info of returnableLines) {
      if (info.remainingBase <= 0) continue
      next[info.line.lineId] =
        info.line.saleMode === 'weight'
          ? String(gramsToKg(info.remainingBase))
          : String(info.remainingBase)
    }
    setInputs(next)
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!requireWrite()) return
    setError(null)
    setSaving(true)

    try {
      const items: { lineId: string; quantityBase: number }[] = []
      for (const info of returnableLines) {
        const raw = (inputs[info.line.lineId] ?? '').trim()
        if (!raw || raw === '0') continue

        const quantityBase =
          info.line.saleMode === 'weight'
            ? kgToGrams(raw, { allowNegative: false })
            : parseScaledInt(raw, 0, { allowNegative: false, label: 'الكمية' })

        if (quantityBase > 0) {
          items.push({ lineId: info.line.lineId, quantityBase })
        }
      }

      const ret = await createReturnInvoice({
        originalInvoiceId: originalInvoice.id,
        items,
        refundMethod: effectiveRefundMethod,
        note,
        settings,
      })
      onCompleted(ret)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تسجيل المرتجع')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4">
      <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:rounded-3xl">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <RotateCcw className="h-5 w-5 text-rose-700" />
            <h2 className="text-base font-extrabold text-slate-900">
              مرتجع عن #{originalInvoice.invoiceNumber}
            </h2>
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

        <div className="mb-3 flex justify-end">
          <button
            type="button"
            onClick={fillAll}
            className="rounded-xl bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-800 hover:bg-rose-100"
          >
            تحديد المتبقي بالكامل
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
          <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 px-3">
            {returnableLines.map((info) => {
              const disabled = info.remainingBase <= 0
              return (
                <li key={info.line.lineId} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-bold text-slate-900">
                      {info.line.productName}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500">
                      متاح للإرجاع: {formatQuantity(info.remainingBase, info.line.saleMode)}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input
                      disabled={disabled}
                      inputMode="decimal"
                      value={inputs[info.line.lineId] ?? ''}
                      onChange={(e) =>
                        setInputs((prev) => ({
                          ...prev,
                          [info.line.lineId]: e.target.value,
                        }))
                      }
                      placeholder={info.line.saleMode === 'weight' ? 'كغ' : '0'}
                      className="w-20 rounded-xl border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-center text-xs font-bold outline-none focus:border-rose-500 focus:bg-white disabled:opacity-40"
                    />
                    <span className="text-[11px] text-slate-500">
                      {info.line.saleMode === 'weight' ? 'كغ' : 'قطعة'}
                    </span>
                  </div>
                </li>
              )
            })}
          </ul>

          {originalInvoice.customerId && (
            <div className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50 p-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-800">طريقة تسوية قيمة المرتجع</span>
                <span className="text-[11px] font-semibold text-slate-500">
                  دين الزبون الحالي: {formatMoney(money(liveCustomerDebt))}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1.5 font-bold">
                <button
                  type="button"
                  onClick={() => setSelectedRefundMethod('cash')}
                  className={`rounded-xl border py-2 text-[11px] transition ${
                    effectiveRefundMethod === 'cash'
                      ? 'border-rose-600 bg-rose-50 text-rose-800'
                      : 'border-slate-300 bg-white text-slate-600'
                  }`}
                >
                  رد نقدي من الصندوق (كاش)
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedRefundMethod('credit')}
                  className={`rounded-xl border py-2 text-[11px] transition ${
                    effectiveRefundMethod === 'credit'
                      ? 'border-pink-600 bg-pink-50 text-pink-800'
                      : 'border-slate-300 bg-white text-slate-600'
                  }`}
                >
                  خصم من دين الزبون
                </button>
              </div>
            </div>
          )}

          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-slate-600">
              سبب المرتجع (اختياري)
            </span>
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="مثال: استبدال أو بضاعة زائدة"
              className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs outline-none focus:border-rose-500 focus:bg-white"
            />
          </label>

          {error && (
            <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
              {error}
            </p>
          )}

          <div className="flex gap-2 pt-1">
            <button
              type="submit"
              disabled={saving}
              className="flex-1 rounded-xl bg-rose-700 px-4 py-3 text-sm font-bold text-white hover:bg-rose-800 disabled:opacity-50"
            >
              {saving ? 'جاري تسجيل المرتجع...' : 'تأكيد المرتجع'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-300 px-4 py-3 text-sm font-semibold text-slate-700"
            >
              إلغاء
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

