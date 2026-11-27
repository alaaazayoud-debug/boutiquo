import { useLiveQuery } from 'dexie-react-hooks'
import { Check, Printer, RotateCcw, Share2, X } from 'lucide-react'
import { useState } from 'react'
import {
  formatMoney,
  formatQuantity,
  formatReceiptText,
  getReturnableLines,
  money,
} from '../../core/index.ts'
import { db, type InvoiceRecord } from '../../db/index.ts'

interface ReceiptModalProps {
  invoice: InvoiceRecord
  onClose: () => void
  onRequestReturn?: (invoice: InvoiceRecord) => void
}

export function ReceiptModal({ invoice, onClose, onRequestReturn }: ReceiptModalProps) {
  const [copied, setCopied] = useState(false)

  const priorReturns = useLiveQuery(
    () =>
      invoice.type === 'sale'
        ? db.invoices.where('originalInvoiceId').equals(invoice.id).toArray()
        : Promise.resolve([] as InvoiceRecord[]),
    [invoice.id, invoice.type],
    [] as InvoiceRecord[],
  )

  const canReturn =
    invoice.type === 'sale' &&
    Boolean(onRequestReturn) &&
    getReturnableLines(invoice.lines, priorReturns).some((r) => r.remainingBase > 0)

  const dateText = new Date(invoice.createdAt).toLocaleString('ar-SY', {
    dateStyle: 'medium',
    timeStyle: 'short',
  })

  async function handleShare() {
    const text = formatReceiptText({
      shopName: invoice.shopNameSnapshot,
      invoiceNumber: invoice.invoiceNumber,
      type: invoice.type,
      createdAt: invoice.createdAt,
      paymentType: invoice.paymentType,
      customerName: invoice.customerName,
      lines: invoice.lines,
      subtotalPiasters: invoice.subtotalPiasters,
      discountPiasters: invoice.discountPiasters,
      totalPiasters: invoice.totalPiasters,
      paidPiasters: invoice.paidPiasters,
      debtPiasters: invoice.debtPiasters,
    })

    if (navigator.share) {
      try {
        await navigator.share({
          title: `فاتورة ${invoice.invoiceNumber}`,
          text,
        })
        return
      } catch {
        // Fallback to clipboard if share is cancelled or unsupported
      }
    }

    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    }
  }

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4">
      <div className="max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:rounded-3xl">
        <div className="mb-3 flex items-center justify-between print:hidden">
          <span
            className={`rounded-full px-2.5 py-1 text-xs font-bold ${
              invoice.type === 'return'
                ? 'bg-rose-50 text-rose-800'
                : 'bg-pink-50 text-pink-800'
            }`}
          >
            {invoice.type === 'return' ? 'إشعار مرتجع' : 'فاتورة مبيعات'}
          </span>
          <button
            type="button"
            aria-label="إغلاق"
            onClick={onClose}
            className="rounded-xl p-1.5 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div
          id="boutiquo-receipt-printable"
          className="rounded-2xl border border-slate-200 bg-white p-4 text-xs text-slate-800"
        >
          <div className="border-b border-dashed border-slate-300 pb-3 text-center">
            <h3 className="text-base font-extrabold text-slate-950">{invoice.shopNameSnapshot}</h3>
            <div className="mt-1 font-bold text-slate-700">
              {invoice.type === 'return' ? 'إشعار مرتجع' : 'فاتورة'} #{invoice.invoiceNumber}
            </div>
            {invoice.originalInvoiceNumber && (
              <div className="mt-0.5 text-[11px] text-slate-500">
                مرتبطة بالفاتورة #{invoice.originalInvoiceNumber}
              </div>
            )}
            <div className="mt-0.5 text-[11px] text-slate-500">{dateText}</div>
            {invoice.customerName && (
              <div className="mt-1 font-bold text-slate-900">الزبون: {invoice.customerName}</div>
            )}
          </div>

          <ul className="divide-y divide-slate-100 py-2">
            {invoice.lines.map((line) => (
              <li key={line.lineId} className="flex items-start justify-between gap-2 py-1.5">
                <div>
                  <div className="font-bold text-slate-900">{line.productName}</div>
                  <div className="text-[11px] text-slate-500">
                    {formatQuantity(line.quantityBase, line.saleMode)} ×{' '}
                    {formatMoney(money(line.unitPricePiasters))}
                  </div>
                </div>
                <div className="shrink-0 font-extrabold text-slate-900">
                  {formatMoney(money(line.lineTotalPiasters))}
                </div>
              </li>
            ))}
          </ul>

          <div className="space-y-1 border-t border-dashed border-slate-300 pt-2.5">
            {invoice.discountPiasters > 0 && (
              <>
                <div className="flex justify-between text-slate-600">
                  <span>المجموع قبل الخصم</span>
                  <span>{formatMoney(money(invoice.subtotalPiasters))}</span>
                </div>
                <div className="flex justify-between text-rose-700">
                  <span>الخصم</span>
                  <span>-{formatMoney(money(invoice.discountPiasters))}</span>
                </div>
              </>
            )}

            <div className="flex justify-between text-sm font-extrabold text-slate-950">
              <span>{invoice.type === 'return' ? 'إجمالي المرتجع' : 'الإجمالي'}</span>
              <span>{formatMoney(money(invoice.totalPiasters))}</span>
            </div>

            {invoice.type === 'sale' ? (
              <div className="flex justify-between pt-1 text-[11px] text-slate-600">
                <span>طريقة الدفع</span>
                <span className="font-bold">
                  {invoice.paymentType === 'cash'
                    ? 'نقدي'
                    : `آجل (مدفوع ${formatMoney(money(invoice.paidPiasters))} · باقي ${formatMoney(money(invoice.debtPiasters))})`}
                </span>
              </div>
            ) : (
              <div className="flex justify-between pt-1 text-[11px] text-slate-600">
                <span>تسوية المرتجع</span>
                <span className="font-bold">
                  {invoice.debtPiasters > 0
                    ? `خصم من الدين ${formatMoney(money(invoice.debtPiasters))}${invoice.paidPiasters > 0 ? ` + نقدي ${formatMoney(money(invoice.paidPiasters))}` : ''}`
                    : `مُرجَع نقداً ${formatMoney(money(invoice.paidPiasters))}`}
                </span>
              </div>
            )}

            {invoice.note && (
              <div className="mt-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-600">
                ملاحظة: {invoice.note}
              </div>
            )}
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2 print:hidden">
          <button
            type="button"
            onClick={() => void handleShare()}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-pink-700 px-3 py-2.5 text-xs font-bold text-white hover:bg-pink-800"
          >
            {copied ? <Check className="h-4 w-4" /> : <Share2 className="h-4 w-4" />}
            {copied ? 'تم نسخ النص' : 'مشاركة / واتساب'}
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            <Printer className="h-4 w-4" />
            طباعة / PDF
          </button>

          {canReturn && onRequestReturn && (
            <button
              type="button"
              onClick={() => onRequestReturn(invoice)}
              className="col-span-2 inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-bold text-rose-800 hover:bg-rose-100"
            >
              <RotateCcw className="h-4 w-4" />
              عمل مرتجع من هذه الفاتورة
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
