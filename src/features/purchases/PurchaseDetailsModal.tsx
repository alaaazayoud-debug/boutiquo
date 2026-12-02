import { Truck, X } from 'lucide-react'
import { CURRENCY_SYMBOLS, formatMoney, formatQuantity, money, type Currency } from '../../core/index.ts'
import type { PurchaseRecord } from '../../db/index.ts'

function formatUnitCost(
  unitCostPiasters: number,
  unitCostMillis: number | undefined,
  currency: Currency,
): string {
  if (unitCostMillis !== undefined && unitCostMillis % 10 !== 0) {
    const major = Math.floor(unitCostMillis / 1000)
    const frac = String(unitCostMillis % 1000).padStart(3, '0')
    return `${major.toLocaleString('en-US')}.${frac} ${CURRENCY_SYMBOLS[currency]}`
  }
  return formatMoney(money(unitCostPiasters, currency))
}

interface PurchaseDetailsModalProps {
  purchase: PurchaseRecord
  onClose: () => void
}

export function PurchaseDetailsModal({ purchase, onClose }: PurchaseDetailsModalProps) {
  const currency = purchase.currency ?? 'SYP'
  const dateText = new Date(purchase.createdAt).toLocaleString('ar-SY', {
    dateStyle: 'medium',
    timeStyle: 'short',
  })

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4">
      <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:rounded-3xl">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Truck className="h-5 w-5 text-pink-700" />
            <h2 className="text-base font-extrabold text-slate-900">
              فاتورة شراء #{purchase.purchaseNumber}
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

        <div className="mb-3 space-y-1 rounded-2xl bg-slate-50 p-3 text-xs text-slate-700">
          <div>
            المورد: <strong className="text-slate-950">{purchase.supplierName}</strong>
          </div>
          {purchase.supplierInvoiceRef && (
            <div>رقم فاتورة المورد: {purchase.supplierInvoiceRef}</div>
          )}
          <div>التاريخ: {dateText}</div>
          {currency === 'USD' && (
            <div>
              سعر الصرف وقت الشراء: {formatMoney(money(purchase.exchangeRateSnapshot))}
            </div>
          )}
          <div>
            الدفع:{' '}
            <strong>
              {purchase.paymentType === 'cash'
                ? 'نقدي'
                : `آجل (مدفوع ${formatMoney(money(purchase.paidPiasters, currency))} · متبقي ${formatMoney(money(purchase.debtPiasters, currency))})`}
            </strong>
          </div>
          {currency === 'USD' &&
            purchase.cashCurrency === 'SYP' &&
            purchase.cashPaidPiasters &&
            purchase.cashPaidPiasters > 0 && (
              <div className="font-semibold text-pink-800">
                المدفوع من صندوق الليرة: {formatMoney(money(purchase.cashPaidPiasters, 'SYP'))}
                {purchase.cashExchangeRateUsed
                  ? ` (بسعر ${formatMoney(money(purchase.cashExchangeRateUsed))})`
                  : ''}
              </div>
            )}
        </div>

        <ul className="divide-y divide-slate-100 text-xs">
          {purchase.lines.map((line) => (
            <li key={line.lineId} className="flex items-center justify-between gap-2 py-2.5">
              <div>
                <div className="font-bold text-slate-900">{line.productName}</div>
                <div className="text-[11px] text-slate-500">
                  {formatQuantity(line.quantityBase, line.saleMode)} ×{' '}
                  {formatUnitCost(line.unitCostPiasters, line.unitCostMillis, currency)}
                </div>
              </div>
              <div className="font-extrabold text-pink-700">
                {formatMoney(money(line.lineTotalPiasters, currency))}
              </div>
            </li>
          ))}
        </ul>

        <div className="mt-3 flex items-center justify-between border-t border-slate-200 pt-3 text-sm font-extrabold">
          <span>الإجمالي</span>
          <span className="text-pink-700">
            {formatMoney(money(purchase.totalPiasters, currency))}
          </span>
        </div>

        {purchase.note && (
          <p className="mt-3 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600">
            ملاحظة: {purchase.note}
          </p>
        )}
      </div>
    </div>
  )
}
