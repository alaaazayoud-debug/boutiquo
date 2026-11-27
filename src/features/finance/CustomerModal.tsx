import { useLiveQuery } from 'dexie-react-hooks'
import { Banknote, User, X } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { formatMoney, fromMajorUnits, money, toMajorUnits } from '../../core/index.ts'
import {
  listCustomerLedger,
  recordCustomerPayment,
  type CustomerWithBalance,
} from '../../db/index.ts'
import { useLicense } from '../license/licenseContextValue.ts'

interface CustomerModalProps {
  customer: CustomerWithBalance
  onClose: () => void
}

const ENTRY_LABELS = {
  sale_debt: 'فاتورة آجل',
  payment: 'دفعة تسديد',
  return_credit: 'مرتجع فاتورة',
} as const

export function CustomerModal({ customer, onClose }: CustomerModalProps) {
  const { requireWrite } = useLicense()
  const entries = useLiveQuery(() => listCustomerLedger(customer.id), [customer.id], [])

  const [payAmount, setPayAmount] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const liveBalance = entries.reduce((sum, e) => sum + e.amountDeltaPiasters, 0)

  async function handlePay(e: FormEvent) {
    e.preventDefault()
    if (!requireWrite()) return
    setError(null)
    setSaving(true)
    try {
      const amount = fromMajorUnits(payAmount, 'SYP', { allowNegative: false }).amount
      await recordCustomerPayment(customer.id, amount, note)
      setPayAmount('')
      setNote('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تسجيل الدفعة')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4">
      <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:rounded-3xl">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <User className="h-5 w-5 text-pink-700" />
            <div>
              <h2 className="text-base font-extrabold text-slate-900">{customer.name}</h2>
              {customer.phone && (
                <p className="text-xs text-slate-500" dir="ltr">
                  {customer.phone}
                </p>
              )}
            </div>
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

        <div className="mb-4 rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-center">
          <div className="text-xs font-semibold text-slate-500">الدين المستحق على الزبون</div>
          <div
            className={`mt-1 text-xl font-extrabold ${
              liveBalance > 0 ? 'text-amber-700' : 'text-pink-700'
            }`}
          >
            {formatMoney(money(liveBalance))}
          </div>
        </div>

        <form
          onSubmit={(e) => void handlePay(e)}
          className="mb-5 space-y-2.5 rounded-2xl border border-pink-200 bg-pink-50/50 p-3"
        >
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-pink-900">
              <Banknote className="h-4 w-4" />
              قبض دفعة من الزبون
            </span>
            {liveBalance > 0 && (
              <button
                type="button"
                onClick={() => setPayAmount(String(toMajorUnits(money(liveBalance))))}
                className="text-[11px] font-bold text-pink-700 hover:underline"
              >
                تسديد كامل الدين
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <input
              required
              inputMode="decimal"
              value={payAmount}
              onChange={(e) => setPayAmount(e.target.value)}
              placeholder="المبلغ (ل.س)"
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold outline-none focus:border-pink-600"
            />
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="ملاحظة (اختياري)"
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-pink-600"
            />
          </div>

          {error && (
            <p className="rounded-xl bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-xl bg-pink-700 px-3 py-2.5 text-xs font-bold text-white hover:bg-pink-800 disabled:opacity-50"
          >
            {saving ? 'جاري التسجيل...' : 'تسجيل الدفعة'}
          </button>
        </form>

        <h3 className="mb-2 text-xs font-bold text-slate-600">كشف الحساب</h3>
        {entries.length === 0 ? (
          <p className="py-4 text-center text-xs text-slate-400">لا توجد حركات مالية بعد.</p>
        ) : (
          <ul className="divide-y divide-slate-100 text-xs">
            {entries.map((entry) => (
              <li key={entry.id} className="flex items-center justify-between gap-2 py-2.5">
                <div>
                  <div className="font-bold text-slate-800">{ENTRY_LABELS[entry.type]}</div>
                  <div className="text-[11px] text-slate-500">
                    {new Date(entry.createdAt).toLocaleString('ar-SY', {
                      dateStyle: 'short',
                      timeStyle: 'short',
                    })}
                    {entry.note ? ` · ${entry.note}` : ''}
                  </div>
                </div>
                <span
                  className={`font-extrabold ${
                    entry.amountDeltaPiasters > 0 ? 'text-amber-700' : 'text-pink-700'
                  }`}
                >
                  {entry.amountDeltaPiasters > 0 ? '+' : ''}
                  {formatMoney(money(entry.amountDeltaPiasters))}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}

