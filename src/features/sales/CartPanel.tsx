import {
  CheckCircle2,
  Minus,
  PauseCircle,
  Pencil,
  Plus,
  ShoppingCart,
  Trash2,
  UserPlus,
} from 'lucide-react'
import { useState, type FormEvent } from 'react'
import {
  calculateInvoiceTotals,
  formatMoney,
  formatQuantity,
  fromMajorUnits,
  money,
  type InvoiceLine,
  type PaymentType,
} from '../../core/index.ts'
import type { CustomerWithBalance } from '../../db/index.ts'

export interface CheckoutSubmitPayload {
  paymentType: PaymentType
  discountPiasters: number
  customerId?: string
  newCustomerName?: string
  newCustomerPhone?: string
  paidPiasters?: number
  note?: string
}

interface CartPanelProps {
  lines: readonly InvoiceLine[]
  discountInput: string
  onDiscountChange: (val: string) => void
  customers: readonly CustomerWithBalance[]
  onIncrementPiece: (lineId: string) => void
  onDecrementPiece: (lineId: string) => void
  onEditWeightLine: (line: InvoiceLine) => void
  onRemoveLine: (lineId: string) => void
  onClearCart: () => void
  onHoldCart: (customerName?: string) => Promise<void>
  onCheckout: (payload: CheckoutSubmitPayload) => Promise<void>
}

export function CartPanel({
  lines,
  discountInput,
  onDiscountChange,
  customers,
  onIncrementPiece,
  onDecrementPiece,
  onEditWeightLine,
  onRemoveLine,
  onClearCart,
  onHoldCart,
  onCheckout,
}: CartPanelProps) {
  const [paymentType, setPaymentType] = useState<PaymentType>('cash')
  const [selectedCustomerId, setSelectedCustomerId] = useState('')
  const [creatingCustomer, setCreatingCustomer] = useState(false)
  const showNewCustomerForm = customers.length === 0 || creatingCustomer
  const [newCustomerName, setNewCustomerName] = useState('')
  const [newCustomerPhone, setNewCustomerPhone] = useState('')
  const [partialPaidInput, setPartialPaidInput] = useState('')
  const [note, setNote] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  let discountPiasters = 0
  let discountValid = true
  if (discountInput.trim()) {
    try {
      discountPiasters = fromMajorUnits(discountInput, 'SYP', { allowNegative: false }).amount
    } catch {
      discountValid = false
    }
  }

  let totals = {
    subtotalPiasters: lines.reduce((s, l) => s + l.lineTotalPiasters, 0),
    discountPiasters: 0,
    totalPiasters: lines.reduce((s, l) => s + l.lineTotalPiasters, 0),
    totalCostPiasters: lines.reduce((s, l) => s + l.lineCostPiasters, 0),
  }

  let discountExceeds = false
  if (discountValid) {
    try {
      totals = calculateInvoiceTotals(lines, discountPiasters)
    } catch {
      discountExceeds = true
    }
  }

  const selectedCustomer = customers.find((c) => c.id === selectedCustomerId)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)

    if (lines.length === 0) {
      setError('أضف صنفاً واحداً على الأقل')
      return
    }
    if (!discountValid || discountExceeds) {
      setError('قيمة الخصم غير صالحة')
      return
    }

    let paidPiasters: number | undefined
    if (paymentType === 'credit' && partialPaidInput.trim()) {
      try {
        paidPiasters = fromMajorUnits(partialPaidInput, 'SYP', { allowNegative: false }).amount
      } catch {
        setError('المبلغ المدفوع غير صالح')
        return
      }
      if (paidPiasters > totals.totalPiasters) {
        setError('المبلغ المدفوع لا يمكن أن يتجاوز الإجمالي')
        return
      }
    }

    setSubmitting(true)
    try {
      await onCheckout({
        paymentType,
        discountPiasters: totals.discountPiasters,
        customerId: !showNewCustomerForm ? selectedCustomerId || undefined : undefined,
        newCustomerName: showNewCustomerForm ? newCustomerName : undefined,
        newCustomerPhone: showNewCustomerForm ? newCustomerPhone : undefined,
        paidPiasters,
        note,
      })
      setPaymentType('cash')
      setSelectedCustomerId('')
      setCreatingCustomer(false)
      setPartialPaidInput('')
      setNote('')
      setNewCustomerName('')
      setNewCustomerPhone('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر حفظ الفاتورة')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="flex h-full flex-col rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
        <div className="flex items-center gap-2">
          <ShoppingCart className="h-4 w-4 text-pink-700" />
          <h2 className="text-sm font-extrabold text-slate-900">سلة البيع ({lines.length})</h2>
        </div>

        {lines.length > 0 && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                void onHoldCart(
                  showNewCustomerForm ? newCustomerName || undefined : selectedCustomer?.name,
                )
              }
              className="inline-flex items-center gap-1 rounded-xl bg-amber-50 px-2.5 py-1.5 text-xs font-bold text-amber-800 hover:bg-amber-100"
            >
              <PauseCircle className="h-3.5 w-3.5" />
              تعليق
            </button>
            <button
              type="button"
              onClick={onClearCart}
              aria-label="تفريغ السلة"
              className="rounded-xl p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>

      {lines.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center p-8 text-center text-xs text-slate-500">
          <ShoppingCart className="mb-2 h-8 w-8 text-slate-300" />
          اضغط على أي صنف لإضافته إلى الفاتورة.
        </div>
      ) : (
        <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-1 flex-col">
          <ul className="max-h-64 divide-y divide-slate-100 overflow-y-auto px-4 lg:max-h-80">
            {lines.map((line) => (
              <li key={line.lineId} className="flex items-center justify-between gap-2 py-2.5">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-bold text-slate-900">
                    {line.productName}
                  </div>
                  <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-500">
                    <span>{formatQuantity(line.quantityBase, line.saleMode)}</span>
                    {line.entryMode === 'value' && (
                      <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                        بالقيمة
                      </span>
                    )}
                    <span>× {formatMoney(money(line.unitPricePiasters))}</span>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  {line.saleMode === 'piece' ? (
                    <div className="flex items-center rounded-xl border border-slate-200 bg-slate-50">
                      <button
                        type="button"
                        onClick={() => onIncrementPiece(line.lineId)}
                        aria-label="زيادة"
                        className="p-1.5 text-slate-700 hover:text-pink-700"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                      <span className="min-w-5 text-center text-xs font-extrabold">
                        {line.quantityBase}
                      </span>
                      <button
                        type="button"
                        onClick={() => onDecrementPiece(line.lineId)}
                        aria-label="إنقاص"
                        className="p-1.5 text-slate-700 hover:text-rose-600"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onEditWeightLine(line)}
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100"
                    >
                      <Pencil className="h-3 w-3" />
                      تعديل
                    </button>
                  )}

                  <div className="min-w-16 text-left text-xs font-extrabold text-pink-700">
                    {formatMoney(money(line.lineTotalPiasters))}
                  </div>

                  <button
                    type="button"
                    onClick={() => onRemoveLine(line.lineId)}
                    aria-label="حذف"
                    className="rounded-lg p-1 text-slate-400 hover:text-rose-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </li>
            ))}
          </ul>

          <div className="mt-auto space-y-3 border-t border-slate-100 bg-slate-50/70 p-4">
            <div className="grid grid-cols-2 gap-2 text-xs">
              <label className="block">
                <span className="mb-1 block font-semibold text-slate-600">خصم (ل.س)</span>
                <input
                  inputMode="decimal"
                  value={discountInput}
                  onChange={(e) => onDiscountChange(e.target.value)}
                  placeholder="0"
                  className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold outline-none focus:border-pink-600"
                />
              </label>

              <div>
                <span className="mb-1 block font-semibold text-slate-600">طريقة الدفع</span>
                <div className="grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    onClick={() => setPaymentType('cash')}
                    className={`rounded-xl border py-1.5 text-xs font-bold ${
                      paymentType === 'cash'
                        ? 'border-pink-600 bg-pink-50 text-pink-800'
                        : 'border-slate-300 bg-white text-slate-600'
                    }`}
                  >
                    نقدي
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentType('credit')}
                    className={`rounded-xl border py-1.5 text-xs font-bold ${
                      paymentType === 'credit'
                        ? 'border-amber-600 bg-amber-50 text-amber-800'
                        : 'border-slate-300 bg-white text-slate-600'
                    }`}
                  >
                    آجل (دين)
                  </button>
                </div>
              </div>
            </div>

            <div
              className={`space-y-2 rounded-2xl border p-3 text-xs ${
                paymentType === 'credit'
                  ? 'border-amber-200 bg-amber-50/70'
                  : 'border-slate-200 bg-white'
              }`}
            >
              <div className="flex items-center justify-between">
                <span
                  className={`font-bold ${
                    paymentType === 'credit' ? 'text-amber-950' : 'text-slate-700'
                  }`}
                >
                  {paymentType === 'credit' ? 'حساب الزبون (إلزامي)' : 'الزبون (اختياري)'}
                </span>
                {customers.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setCreatingCustomer((prev) => !prev)}
                    className="inline-flex items-center gap-1 font-bold text-pink-800 hover:underline"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    {creatingCustomer ? 'اختيار زبون مسجّل' : 'زبون جديد'}
                  </button>
                )}
              </div>

              {showNewCustomerForm ? (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    required={paymentType === 'credit'}
                    value={newCustomerName}
                    onChange={(e) => setNewCustomerName(e.target.value)}
                    placeholder={
                      paymentType === 'credit' ? 'اسم الزبون *' : 'اسم الزبون (اختياري)'
                    }
                    className={`rounded-xl border bg-white px-2.5 py-2 text-xs outline-none focus:border-pink-600 ${
                      paymentType === 'credit' ? 'border-amber-300' : 'border-slate-300'
                    }`}
                  />
                  <input
                    value={newCustomerPhone}
                    onChange={(e) => setNewCustomerPhone(e.target.value)}
                    placeholder="رقم الهاتف (اختياري)"
                    dir="ltr"
                    className={`rounded-xl border bg-white px-2.5 py-2 text-xs outline-none focus:border-pink-600 ${
                      paymentType === 'credit' ? 'border-amber-300' : 'border-slate-300'
                    }`}
                  />
                </div>
              ) : (
                <select
                  required={paymentType === 'credit'}
                  value={selectedCustomerId}
                  onChange={(e) => setSelectedCustomerId(e.target.value)}
                  className={`w-full rounded-xl border bg-white px-2.5 py-2 text-xs font-semibold outline-none focus:border-pink-600 ${
                    paymentType === 'credit' ? 'border-amber-300' : 'border-slate-300'
                  }`}
                >
                  <option value="">
                    {paymentType === 'credit' ? '— اختر الزبون —' : '— زبون عابر (بدون اسم) —'}
                  </option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                      {c.balancePiasters > 0
                        ? ` (عليه ${formatMoney(money(c.balancePiasters))})`
                        : ''}
                    </option>
                  ))}
                </select>
              )}

              {paymentType === 'credit' && (
                <label className="block">
                  <span className="mb-1 block text-[11px] font-semibold text-amber-900">
                    مدفوع الآن من الفاتورة (ل.س — اتركه فارغاً للدين الكامل)
                  </span>
                  <input
                    inputMode="decimal"
                    value={partialPaidInput}
                    onChange={(e) => setPartialPaidInput(e.target.value)}
                    placeholder="0"
                    className="w-full rounded-xl border border-amber-300 bg-white px-2.5 py-1.5 text-xs font-bold outline-none focus:border-pink-600"
                  />
                </label>
              )}
            </div>

            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="ملاحظة على الفاتورة (اختياري)"
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs outline-none focus:border-pink-600"
            />

            <div className="flex items-center justify-between pt-1">
              <span className="text-xs font-bold text-slate-600">الإجمالي المطلوب</span>
              <span className="text-lg font-extrabold text-pink-700">
                {formatMoney(money(totals.totalPiasters))}
              </span>
            </div>

            {error && (
              <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-pink-700 px-4 py-3 text-sm font-bold text-white shadow-sm hover:bg-pink-800 active:scale-[0.99] disabled:opacity-50"
            >
              <CheckCircle2 className="h-4 w-4" />
              {submitting ? 'جاري الحفظ...' : 'إتمام وحفظ الفاتورة'}
            </button>
          </div>
        </form>
      )}
    </div>
  )
}
