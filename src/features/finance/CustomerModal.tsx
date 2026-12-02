import { useLiveQuery } from 'dexie-react-hooks'
import { Banknote, User, X } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { formatMoney, fromMajorUnits, money, toMajorUnits } from '../../core/index.ts'
import {
  listCustomerInvoices,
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
  const invoices = useLiveQuery(() => listCustomerInvoices(customer.id), [customer.id], [])

  const [activeTab, setActiveTab] = useState<'ledger' | 'invoices'>('ledger')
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

        <div className="mb-4 grid grid-cols-3 gap-2">
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-2.5 text-center">
            <div className="text-[11px] font-semibold text-slate-500">إجمالي السحب</div>
            <div className="mt-0.5 truncate text-xs font-extrabold text-pink-700 sm:text-sm">
              {formatMoney(money(customer.totalPurchasesPiasters))}
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-2.5 text-center">
            <div className="text-[11px] font-semibold text-slate-500">الفواتير</div>
            <div className="mt-0.5 text-sm font-extrabold text-slate-900">
              {customer.invoiceCount}
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-2.5 text-center">
            <div className="text-[11px] font-semibold text-slate-500">الدين المستحق</div>
            <div
              className={`mt-0.5 truncate text-xs font-extrabold sm:text-sm ${
                liveBalance > 0 ? 'text-amber-700' : 'text-pink-700'
              }`}
            >
              {formatMoney(money(liveBalance))}
            </div>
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

        <div className="mb-3 grid grid-cols-2 rounded-2xl bg-slate-100 p-1 text-xs font-bold">
          <button
            type="button"
            onClick={() => setActiveTab('ledger')}
            className={`rounded-xl py-1.5 transition ${
              activeTab === 'ledger' ? 'bg-white text-pink-800 shadow-xs' : 'text-slate-600'
            }`}
          >
            كشف الحساب ({entries.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('invoices')}
            className={`rounded-xl py-1.5 transition ${
              activeTab === 'invoices' ? 'bg-white text-pink-800 shadow-xs' : 'text-slate-600'
            }`}
          >
            فواتير الزبون ({invoices.length})
          </button>
        </div>

        {activeTab === 'ledger' ? (
          entries.length === 0 ? (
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
          )
        ) : invoices.length === 0 ? (
          <p className="py-4 text-center text-xs text-slate-400">لا توجد فواتير مسجلة لهذا الزبون.</p>
        ) : (
          <ul className="divide-y divide-slate-100 text-xs">
            {invoices.map((inv) => (
              <li key={inv.id} className="flex items-center justify-between gap-2 py-2.5">
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono font-bold text-slate-900" dir="ltr">
                      {inv.invoiceNumber}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        inv.type === 'return'
                          ? 'bg-rose-50 text-rose-800'
                          : inv.paymentType === 'credit'
                            ? 'bg-amber-100 text-amber-900'
                            : 'bg-pink-50 text-pink-800'
                      }`}
                    >
                      {inv.type === 'return'
                        ? 'مرتجع'
                        : inv.paymentType === 'credit'
                          ? 'آجل'
                          : 'نقدي'}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500">
                    {new Date(inv.createdAt).toLocaleString('ar-SY', {
                      dateStyle: 'short',
                      timeStyle: 'short',
                    })}{' '}
                    · {inv.lines.length} أصناف
                  </div>
                </div>
                <div className="text-left">
                  <div
                    className={`font-extrabold ${
                      inv.type === 'return' ? 'text-rose-700' : 'text-pink-700'
                    }`}
                  >
                    {inv.type === 'return' ? '-' : ''}
                    {formatMoney(money(inv.totalPiasters))}
                  </div>
                  {inv.debtPiasters > 0 && inv.type === 'sale' && (
                    <div className="text-[10px] font-bold text-amber-700">
                      متبقي {formatMoney(money(inv.debtPiasters))}
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}

