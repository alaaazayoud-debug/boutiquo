import { useLiveQuery } from 'dexie-react-hooks'
import { FileText, RotateCcw, Search, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { formatMoney, matchesSearchTokens, money } from '../../core/index.ts'
import { listInvoices, type InvoiceRecord, type ShopSettings } from '../../db/index.ts'
import { ReceiptModal } from './ReceiptModal.tsx'
import { ReturnInvoiceModal } from './ReturnInvoiceModal.tsx'

interface InvoicesPageProps {
  settings: ShopSettings
}

type InvoiceFilter = 'all' | 'cash' | 'credit' | 'return'

function isSameLocalDay(ts: number, referenceMs: number): boolean {
  const a = new Date(ts)
  const b = new Date(referenceMs)
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}

export function InvoicesPage({ settings }: InvoicesPageProps) {
  const invoices = useLiveQuery(() => listInvoices(), [], [])

  const [filter, setFilter] = useState<InvoiceFilter>('all')
  const [query, setQuery] = useState('')
  const [selectedInvoice, setSelectedInvoice] = useState<InvoiceRecord | null>(null)
  const [returnTarget, setReturnTarget] = useState<InvoiceRecord | null>(null)
  const [referenceDay] = useState(() => Date.now())

  const todayStats = useMemo(() => {
    let salesCount = 0
    let netSalesPiasters = 0
    let cashInPiasters = 0
    let creditDebtPiasters = 0

    for (const inv of invoices) {
      if (!isSameLocalDay(inv.createdAt, referenceDay)) continue
      if (inv.type === 'sale') {
        salesCount += 1
        netSalesPiasters += inv.totalPiasters
        cashInPiasters += inv.paidPiasters
        creditDebtPiasters += inv.debtPiasters
      } else {
        netSalesPiasters -= inv.totalPiasters
        cashInPiasters -= inv.paidPiasters
        creditDebtPiasters -= inv.debtPiasters
      }
    }

    return { salesCount, netSalesPiasters, cashInPiasters, creditDebtPiasters }
  }, [invoices, referenceDay])

  const filteredInvoices = useMemo(() => {
    return invoices.filter((inv) => {
      if (filter === 'return' && inv.type !== 'return') return false
      if (filter === 'cash' && (inv.type !== 'sale' || inv.paymentType !== 'cash')) return false
      if (filter === 'credit' && (inv.type !== 'sale' || inv.paymentType !== 'credit')) return false

      return matchesSearchTokens(query, inv.invoiceNumber, inv.customerName, inv.note)
    })
  }, [invoices, filter, query])

  return (
    <div className="space-y-4">
      <section className="grid grid-cols-3 gap-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-xs">
          <div className="text-[11px] font-semibold text-slate-500">فواتير اليوم</div>
          <div className="mt-0.5 text-lg font-extrabold text-slate-900">
            {todayStats.salesCount}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-xs">
          <div className="text-[11px] font-semibold text-slate-500">صافي المبيعات</div>
          <div className="mt-0.5 truncate text-sm font-extrabold text-pink-700">
            {formatMoney(money(todayStats.netSalesPiasters))}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-xs">
          <div className="text-[11px] font-semibold text-slate-500">دين اليوم</div>
          <div className="mt-0.5 truncate text-sm font-extrabold text-amber-700">
            {formatMoney(money(todayStats.creditDebtPiasters))}
          </div>
        </div>
      </section>

      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="ابحث برقم الفاتورة أو اسم الزبون..."
          className="w-full rounded-2xl border border-slate-200 bg-white py-2.5 pr-9 pl-9 text-sm shadow-xs outline-none focus:border-pink-600"
        />
        {query && (
          <button
            type="button"
            aria-label="مسح"
            onClick={() => setQuery('')}
            className="absolute top-1/2 left-2.5 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:bg-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {(
          [
            ['all', 'الكل'],
            ['cash', 'نقدي'],
            ['credit', 'آجل'],
            ['return', 'مرتجعات'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
              filter === key
                ? 'bg-pink-700 text-white'
                : 'bg-white text-slate-600 ring-1 ring-slate-200'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {filteredInvoices.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
          <FileText className="mx-auto mb-2 h-8 w-8 text-slate-300" />
          لا توجد فواتير مطابقة.
        </div>
      ) : (
        <div className="space-y-2">
          {filteredInvoices.map((inv) => {
            const isReturn = inv.type === 'return'
            const timeText = new Date(inv.createdAt).toLocaleString('ar-SY', {
              dateStyle: 'short',
              timeStyle: 'short',
            })

            return (
              <button
                key={inv.id}
                type="button"
                onClick={() => setSelectedInvoice(inv)}
                className="flex w-full items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 text-right shadow-xs transition hover:border-pink-300"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono text-xs font-extrabold text-slate-900" dir="ltr">
                      {inv.invoiceNumber}
                    </span>
                    {isReturn ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-800">
                        <RotateCcw className="h-3 w-3" />
                        مرتجع
                      </span>
                    ) : inv.paymentType === 'credit' ? (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                        آجل
                      </span>
                    ) : (
                      <span className="rounded-full bg-pink-50 px-2 py-0.5 text-[10px] font-bold text-pink-800">
                        نقدي
                      </span>
                    )}
                    {inv.customerName && (
                      <span className="truncate text-xs font-bold text-slate-700">
                        · {inv.customerName}
                      </span>
                    )}
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500">
                    {timeText} · {inv.lines.length} بنود
                  </div>
                </div>

                <div className="shrink-0 text-left">
                  <div
                    className={`text-sm font-extrabold ${
                      isReturn ? 'text-rose-700' : 'text-pink-700'
                    }`}
                  >
                    {isReturn ? '-' : ''}
                    {formatMoney(money(inv.totalPiasters))}
                  </div>
                  {!isReturn && inv.debtPiasters > 0 && (
                    <div className="text-[10px] font-bold text-amber-700">
                      باقي {formatMoney(money(inv.debtPiasters))}
                    </div>
                  )}
                </div>
              </button>
            )
          })}
        </div>
      )}

      {selectedInvoice && (
        <ReceiptModal
          invoice={selectedInvoice}
          onClose={() => setSelectedInvoice(null)}
          onRequestReturn={(inv) => {
            setSelectedInvoice(null)
            setReturnTarget(inv)
          }}
        />
      )}

      {returnTarget && (
        <ReturnInvoiceModal
          originalInvoice={returnTarget}
          settings={settings}
          onClose={() => setReturnTarget(null)}
          onCompleted={(ret) => {
            setReturnTarget(null)
            setSelectedInvoice(ret)
          }}
        />
      )}
    </div>
  )
}

