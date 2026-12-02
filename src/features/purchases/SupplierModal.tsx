import { useLiveQuery } from 'dexie-react-hooks'
import { Banknote, User, X } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import {
  convertCurrency,
  CURRENCY_SYMBOLS,
  formatMoney,
  fromMajorUnits,
  money,
  toMajorUnits,
  type Currency,
} from '../../core/index.ts'
import {
  listSupplierLedger,
  listSupplierPurchases,
  recordSupplierPayment,
  type ShopSettings,
  type SupplierWithBalance,
} from '../../db/index.ts'
import { useLicense } from '../license/licenseContextValue.ts'

interface SupplierModalProps {
  supplier: SupplierWithBalance
  settings: ShopSettings
  onClose: () => void
}

export function SupplierModal({ supplier, settings, onClose }: SupplierModalProps) {
  const { requireWrite } = useLicense()
  const entries = useLiveQuery(() => listSupplierLedger(supplier.id), [supplier.id], [])
  const purchases = useLiveQuery(() => listSupplierPurchases(supplier.id), [supplier.id], [])

  const [activeTab, setActiveTab] = useState<'ledger' | 'purchases'>('ledger')

  const initialDebtCurrency: Currency =
    supplier.balanceUsdCents > 0
      ? 'USD'
      : supplier.balanceSypPiasters > 0
        ? 'SYP'
        : 'USD'

  const [debtCurrency, setDebtCurrency] = useState<Currency>(initialDebtCurrency)
  const [cashCurrency, setCashCurrency] = useState<Currency>('SYP')
  const [rateInput, setRateInput] = useState(
    String(toMajorUnits(money(settings.sypPiastersPerUsd))),
  )
  const [payAmount, setPayAmount] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const liveUsdBalance = entries
    .filter((e) => e.currency === 'USD')
    .reduce((sum, e) => sum + e.amountDeltaPiasters, 0)
  const liveSypBalance = entries
    .filter((e) => (e.currency ?? 'SYP') === 'SYP')
    .reduce((sum, e) => sum + e.amountDeltaPiasters, 0)

  const activeDebtBalance = debtCurrency === 'USD' ? liveUsdBalance : liveSypBalance

  let parsedRatePiasters = settings.sypPiastersPerUsd
  try {
    if (rateInput.trim()) {
      const r = fromMajorUnits(rateInput, 'SYP', { allowNegative: false }).amount
      if (r > 0) parsedRatePiasters = r
    }
  } catch {
    // Keep fallback rate
  }

  let convertedPreview: string | null = null
  if (debtCurrency !== cashCurrency && payAmount.trim()) {
    try {
      const cashMinor = fromMajorUnits(payAmount, cashCurrency, { allowNegative: false }).amount
      if (cashMinor > 0 && parsedRatePiasters > 0) {
        const reduced = convertCurrency(
          money(cashMinor, cashCurrency),
          debtCurrency,
          parsedRatePiasters,
        )
        convertedPreview = formatMoney(reduced)
      }
    } catch {
      convertedPreview = null
    }
  }

  function handleSelectDebtCurrency(next: Currency) {
    setDebtCurrency(next)
    setCashCurrency('SYP')
    setPayAmount('')
    setError(null)
  }

  function fillFullBalance() {
    if (activeDebtBalance <= 0) return
    if (debtCurrency === cashCurrency) {
      setPayAmount(String(toMajorUnits(money(activeDebtBalance, debtCurrency))))
    } else {
      const equiv = convertCurrency(
        money(activeDebtBalance, debtCurrency),
        cashCurrency,
        parsedRatePiasters,
      )
      setPayAmount(String(toMajorUnits(equiv)))
    }
  }

  async function handlePay(e: FormEvent) {
    e.preventDefault()
    if (!requireWrite()) return
    setError(null)
    setSaving(true)

    try {
      const cashAmountMinor = fromMajorUnits(payAmount, cashCurrency, {
        allowNegative: false,
      }).amount
      await recordSupplierPayment({
        supplierId: supplier.id,
        debtCurrency,
        cashCurrency,
        cashAmountMinor,
        exchangeRateSypPerUsd: parsedRatePiasters,
        note,
      })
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
      <div className="max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:rounded-3xl">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <User className="h-5 w-5 text-pink-700" />
            <div>
              <h2 className="text-base font-extrabold text-slate-900">{supplier.name}</h2>
              {supplier.phone && (
                <p className="text-xs text-slate-500" dir="ltr">
                  {supplier.phone}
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

        <div className="mb-4 grid grid-cols-2 gap-2">
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-2.5 text-center">
            <div className="text-[11px] font-semibold text-slate-500">إجمالي المشتريات</div>
            {supplier.totalPurchasesUsdCents > 0 && (
              <div className="mt-0.5 truncate text-xs font-extrabold text-pink-700">
                {formatMoney(money(supplier.totalPurchasesUsdCents, 'USD'))}
              </div>
            )}
            {supplier.totalPurchasesSypPiasters > 0 && (
              <div className="mt-0.5 truncate text-[11px] font-extrabold text-pink-700">
                {formatMoney(money(supplier.totalPurchasesSypPiasters, 'SYP'))}
              </div>
            )}
            {supplier.totalPurchasesUsdCents === 0 && supplier.totalPurchasesSypPiasters === 0 && (
              <div className="mt-0.5 text-sm font-extrabold text-slate-400">0</div>
            )}
          </div>
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-2.5 text-center">
            <div className="text-[11px] font-semibold text-slate-500">الفواتير</div>
            <div className="mt-0.5 text-sm font-extrabold text-slate-900">{supplier.invoiceCount}</div>
          </div>
        </div>

        <div className="mb-4 grid grid-cols-2 gap-2">
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3 text-center">
            <div className="text-[11px] font-semibold text-slate-500">المستحق بالدولار</div>
            <div
              className={`mt-1 text-lg font-extrabold ${
                liveUsdBalance > 0 ? 'text-rose-700' : 'text-pink-700'
              }`}
            >
              {formatMoney(money(liveUsdBalance, 'USD'))}
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3 text-center">
            <div className="text-[11px] font-semibold text-slate-500">المستحق بالليرة</div>
            <div
              className={`mt-1 text-lg font-extrabold ${
                liveSypBalance > 0 ? 'text-rose-700' : 'text-pink-700'
              }`}
            >
              {formatMoney(money(liveSypBalance, 'SYP'))}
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
              تسديد دفعة للمورد
            </span>
            {activeDebtBalance > 0 && (
              <button
                type="button"
                onClick={fillFullBalance}
                className="text-[11px] font-bold text-pink-700 hover:underline"
              >
                تسديد كامل الحساب
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-1.5 text-[11px] font-bold">
            <button
              type="button"
              onClick={() => handleSelectDebtCurrency('USD')}
              className={`rounded-xl border py-1.5 ${
                debtCurrency === 'USD'
                  ? 'border-pink-600 bg-white text-pink-800'
                  : 'border-slate-200 bg-slate-100 text-slate-600'
              }`}
            >
              حساب الدولار ($)
            </button>
            <button
              type="button"
              onClick={() => handleSelectDebtCurrency('SYP')}
              className={`rounded-xl border py-1.5 ${
                debtCurrency === 'SYP'
                  ? 'border-pink-600 bg-white text-pink-800'
                  : 'border-slate-200 bg-slate-100 text-slate-600'
              }`}
            >
              حساب الليرة (ل.س)
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1.5 text-[11px] font-bold">
            <button
              type="button"
              onClick={() => setCashCurrency(debtCurrency)}
              className={`rounded-xl border py-1.5 ${
                cashCurrency === debtCurrency
                  ? 'border-slate-800 bg-slate-900 text-white'
                  : 'border-slate-300 bg-white text-slate-700'
              }`}
            >
              الدفع بـ {CURRENCY_SYMBOLS[debtCurrency]}
            </button>
            <button
              type="button"
              onClick={() => setCashCurrency(debtCurrency === 'USD' ? 'SYP' : 'USD')}
              className={`rounded-xl border py-1.5 ${
                cashCurrency !== debtCurrency
                  ? 'border-slate-800 bg-slate-900 text-white'
                  : 'border-slate-300 bg-white text-slate-700'
              }`}
            >
              الدفع بـ {debtCurrency === 'USD' ? 'الليرة حسب الصرف' : 'الدولار حسب الصرف'}
            </button>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <input
              required
              inputMode="decimal"
              value={payAmount}
              onChange={(e) => setPayAmount(e.target.value)}
              placeholder={`المبلغ المدفوع (${CURRENCY_SYMBOLS[cashCurrency]})`}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold outline-none focus:border-pink-600"
            />
            {debtCurrency !== cashCurrency ? (
              <input
                required
                inputMode="decimal"
                value={rateInput}
                onChange={(e) => setRateInput(e.target.value)}
                placeholder="سعر الصرف (ل.س)"
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold outline-none focus:border-pink-600"
              />
            ) : (
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="ملاحظة (اختياري)"
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-pink-600"
              />
            )}
          </div>

          {debtCurrency !== cashCurrency && (
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="ملاحظة (اختياري)"
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-pink-600"
            />
          )}

          {convertedPreview && (
            <div className="rounded-xl bg-white px-3 py-1.5 text-[11px] font-bold text-pink-800 ring-1 ring-pink-200">
              يُخصم من دين المورد: {convertedPreview}
            </div>
          )}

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
            onClick={() => setActiveTab('purchases')}
            className={`rounded-xl py-1.5 transition ${
              activeTab === 'purchases' ? 'bg-white text-pink-800 shadow-xs' : 'text-slate-600'
            }`}
          >
            فواتير الشراء ({purchases.length})
          </button>
        </div>

        {activeTab === 'ledger' ? (
          entries.length === 0 ? (
            <p className="py-4 text-center text-xs text-slate-400">لا توجد حركات مالية بعد.</p>
          ) : (
            <ul className="divide-y divide-slate-100 text-xs">
              {entries.map((entry) => {
                const entryCurrency = entry.currency ?? 'SYP'
                return (
                  <li key={entry.id} className="flex items-center justify-between gap-2 py-2.5">
                    <div>
                      <div className="font-bold text-slate-800">
                        {entry.type === 'purchase_debt' ? 'ذمة فاتورة شراء' : 'تسديد دفعة'}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {new Date(entry.createdAt).toLocaleString('ar-SY', {
                          dateStyle: 'short',
                          timeStyle: 'short',
                        })}
                        {entry.note ? ` · ${entry.note}` : ''}
                      </div>
                      {entry.cashCurrency &&
                        entry.cashCurrency !== entryCurrency &&
                        entry.cashAmountPiasters && (
                          <div className="text-[10px] font-semibold text-slate-500">
                            مدفوع نقداً:{' '}
                            {formatMoney(money(entry.cashAmountPiasters, entry.cashCurrency))}
                          </div>
                        )}
                    </div>
                    <span
                      className={`font-extrabold ${
                        entry.amountDeltaPiasters > 0 ? 'text-rose-700' : 'text-pink-700'
                      }`}
                    >
                      {entry.amountDeltaPiasters > 0 ? '+' : ''}
                      {formatMoney(money(entry.amountDeltaPiasters, entryCurrency))}
                    </span>
                  </li>
                )
              })}
            </ul>
          )
        ) : purchases.length === 0 ? (
          <p className="py-4 text-center text-xs text-slate-400">لا توجد فواتير شراء لهذا المورد.</p>
        ) : (
          <ul className="divide-y divide-slate-100 text-xs">
            {purchases.map((p) => {
              const cur = p.currency ?? 'SYP'
              return (
                <li key={p.id} className="flex items-center justify-between gap-2 py-2.5">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono font-bold text-slate-900" dir="ltr">
                        {p.purchaseNumber}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          p.paymentType === 'credit'
                            ? 'bg-amber-100 text-amber-900'
                            : 'bg-pink-50 text-pink-800'
                        }`}
                      >
                        {p.paymentType === 'credit' ? 'آجل' : 'نقدي'}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500">
                      {new Date(p.createdAt).toLocaleString('ar-SY', {
                        dateStyle: 'short',
                        timeStyle: 'short',
                      })}{' '}
                      · {p.lines.length} أصناف
                    </div>
                  </div>
                  <div className="text-left">
                    <div className="font-extrabold text-pink-700">
                      {formatMoney(money(p.totalPiasters, cur))}
                    </div>
                    {p.debtPiasters > 0 && (
                      <div className="text-[10px] font-bold text-rose-700">
                        متبقي {formatMoney(money(p.debtPiasters, cur))}
                      </div>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </div>
  )
}
