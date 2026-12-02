import { useLiveQuery } from 'dexie-react-hooks'
import { Plus, Search, Truck, Users, X } from 'lucide-react'
import { useMemo, useState, type FormEvent } from 'react'
import { formatMoney, matchesSearchTokens, money, sumMoney } from '../../core/index.ts'
import {
  createSupplier,
  listProductsWithStock,
  listPurchases,
  listSuppliersWithBalances,
  type PurchaseRecord,
  type ShopSettings,
  type SupplierWithBalance,
} from '../../db/index.ts'
import { useLicense } from '../license/licenseContextValue.ts'
import { NewPurchaseModal } from './NewPurchaseModal.tsx'
import { PurchaseDetailsModal } from './PurchaseDetailsModal.tsx'
import { SupplierModal } from './SupplierModal.tsx'

interface PurchasesPageProps {
  settings: ShopSettings
}

export function PurchasesPage({ settings }: PurchasesPageProps) {
  const { requireWrite } = useLicense()
  const purchases = useLiveQuery(() => listPurchases(), [], [])
  const suppliers = useLiveQuery(() => listSuppliersWithBalances(), [], [])
  const products = useLiveQuery(() => listProductsWithStock(), [], [])

  const [subTab, setSubTab] = useState<'invoices' | 'suppliers'>('invoices')
  const [query, setQuery] = useState('')

  const [showNewPurchase, setShowNewPurchase] = useState(false)
  const [selectedPurchase, setSelectedPurchase] = useState<PurchaseRecord | null>(null)
  const [selectedSupplier, setSelectedSupplier] = useState<SupplierWithBalance | null>(null)

  const [showAddSupplier, setShowAddSupplier] = useState(false)
  const [newSupplierName, setNewSupplierName] = useState('')
  const [newSupplierPhone, setNewSupplierPhone] = useState('')
  const [supplierError, setSupplierError] = useState<string | null>(null)

  const totalPurchasesUsd = useMemo(
    () =>
      sumMoney(
        purchases
          .filter((p) => p.currency === 'USD')
          .map((p) => money(p.totalPiasters, 'USD')),
        'USD',
      ),
    [purchases],
  )

  const totalPurchasesSyp = useMemo(
    () =>
      sumMoney(
        purchases
          .filter((p) => (p.currency ?? 'SYP') === 'SYP')
          .map((p) => money(p.totalPiasters, 'SYP')),
        'SYP',
      ),
    [purchases],
  )

  const totalSupplierDebtUsd = useMemo(
    () =>
      sumMoney(
        suppliers
          .filter((s) => s.balanceUsdCents > 0)
          .map((s) => money(s.balanceUsdCents, 'USD')),
        'USD',
      ),
    [suppliers],
  )

  const totalSupplierDebtSyp = useMemo(
    () =>
      sumMoney(
        suppliers
          .filter((s) => s.balanceSypPiasters > 0)
          .map((s) => money(s.balanceSypPiasters, 'SYP')),
        'SYP',
      ),
    [suppliers],
  )

  const filteredPurchases = useMemo(
    () =>
      purchases.filter((p) =>
        matchesSearchTokens(query, p.purchaseNumber, p.supplierName, p.supplierInvoiceRef, p.note),
      ),
    [purchases, query],
  )

  const filteredSuppliers = useMemo(
    () => suppliers.filter((s) => matchesSearchTokens(query, s.name, s.phone, s.note)),
    [suppliers, query],
  )

  async function handleCreateSupplier(e: FormEvent) {
    e.preventDefault()
    if (!requireWrite()) return
    setSupplierError(null)
    try {
      await createSupplier({ name: newSupplierName, phone: newSupplierPhone })
      setNewSupplierName('')
      setNewSupplierPhone('')
      setShowAddSupplier(false)
    } catch (err) {
      setSupplierError(err instanceof Error ? err.message : 'تعذر إضافة المورد')
    }
  }

  return (
    <div className="space-y-4">
      <section className="grid grid-cols-3 gap-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-xs">
          <div className="text-[11px] font-semibold text-slate-500">فواتير الشراء</div>
          <div className="mt-0.5 text-lg font-extrabold text-slate-900">{purchases.length}</div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-xs">
          <div className="text-[11px] font-semibold text-slate-500">إجمالي المشتريات</div>
          <div className="mt-0.5 truncate text-xs font-extrabold text-pink-700">
            {totalPurchasesUsd.amount > 0 || totalPurchasesSyp.amount === 0
              ? formatMoney(totalPurchasesUsd)
              : formatMoney(totalPurchasesSyp)}
          </div>
          {totalPurchasesUsd.amount > 0 && totalPurchasesSyp.amount > 0 && (
            <div className="truncate text-[10px] font-bold text-slate-600">
              + {formatMoney(totalPurchasesSyp)}
            </div>
          )}
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-xs">
          <div className="text-[11px] font-semibold text-slate-500">علينا للموردين</div>
          <div className="mt-0.5 truncate text-xs font-extrabold text-rose-700">
            {totalSupplierDebtUsd.amount > 0 || totalSupplierDebtSyp.amount === 0
              ? formatMoney(totalSupplierDebtUsd)
              : formatMoney(totalSupplierDebtSyp)}
          </div>
          {totalSupplierDebtUsd.amount > 0 && totalSupplierDebtSyp.amount > 0 && (
            <div className="truncate text-[10px] font-bold text-rose-600">
              + {formatMoney(totalSupplierDebtSyp)}
            </div>
          )}
        </div>
      </section>

      <section className="flex flex-wrap items-center justify-between gap-2">
        <div className="grid grid-cols-2 rounded-2xl bg-slate-200/70 p-1 text-xs font-bold">
          <button
            type="button"
            onClick={() => setSubTab('invoices')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 transition ${
              subTab === 'invoices' ? 'bg-white text-pink-800 shadow-xs' : 'text-slate-600'
            }`}
          >
            <Truck className="h-3.5 w-3.5" />
            فواتير الشراء
          </button>
          <button
            type="button"
            onClick={() => setSubTab('suppliers')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 transition ${
              subTab === 'suppliers' ? 'bg-white text-pink-800 shadow-xs' : 'text-slate-600'
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            الموردون ({suppliers.length})
          </button>
        </div>

        {subTab === 'invoices' ? (
          <button
            type="button"
            onClick={() => {
              if (requireWrite()) setShowNewPurchase(true)
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-pink-700 px-3.5 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-pink-800"
          >
            <Plus className="h-4 w-4" />
            فاتورة شراء
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              if (requireWrite()) setShowAddSupplier((prev) => !prev)
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-pink-700 px-3.5 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-pink-800"
          >
            <Plus className="h-4 w-4" />
            مورد جديد
          </button>
        )}
      </section>

      {subTab === 'suppliers' && showAddSupplier && (
        <form
          onSubmit={(e) => void handleCreateSupplier(e)}
          className="space-y-2.5 rounded-2xl border border-pink-200 bg-white p-4 shadow-xs"
        >
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <input
              required
              value={newSupplierName}
              onChange={(e) => setNewSupplierName(e.target.value)}
              placeholder="اسم المورد *"
              className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-pink-600 focus:bg-white"
            />
            <input
              value={newSupplierPhone}
              onChange={(e) => setNewSupplierPhone(e.target.value)}
              placeholder="رقم الهاتف (اختياري)"
              dir="ltr"
              className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-pink-600 focus:bg-white"
            />
          </div>
          {supplierError && (
            <p className="rounded-xl bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700">
              {supplierError}
            </p>
          )}
          <div className="flex gap-2">
            <button
              type="submit"
              className="rounded-xl bg-pink-700 px-4 py-2 text-xs font-bold text-white hover:bg-pink-800"
            >
              حفظ المورد
            </button>
            <button
              type="button"
              onClick={() => setShowAddSupplier(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600"
            >
              إلغاء
            </button>
          </div>
        </form>
      )}

      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={
            subTab === 'invoices' ? 'ابحث برقم الفاتورة أو اسم المورد...' : 'ابحث عن مورد...'
          }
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

      {subTab === 'invoices' ? (
        filteredPurchases.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
            <Truck className="mx-auto mb-2 h-8 w-8 text-slate-300" />
            لا توجد فواتير شراء بعد.
          </div>
        ) : (
          <div className="space-y-2">
            {filteredPurchases.map((p) => {
              const cur = p.currency ?? 'SYP'
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelectedPurchase(p)}
                  className="flex w-full items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 text-right shadow-xs hover:border-pink-300"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-xs font-extrabold text-slate-900" dir="ltr">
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
                      <span className="truncate text-xs font-bold text-slate-800">
                        · {p.supplierName}
                      </span>
                    </div>
                    <div className="mt-1 text-[11px] text-slate-500">
                      {new Date(p.createdAt).toLocaleString('ar-SY', {
                        dateStyle: 'short',
                        timeStyle: 'short',
                      })}{' '}
                      · {p.lines.length} أصناف
                    </div>
                  </div>
                  <div className="shrink-0 text-left">
                    <div className="text-sm font-extrabold text-pink-700">
                      {formatMoney(money(p.totalPiasters, cur))}
                    </div>
                    {p.debtPiasters > 0 && (
                      <div className="text-[10px] font-bold text-rose-700">
                        متبقي {formatMoney(money(p.debtPiasters, cur))}
                      </div>
                    )}
                  </div>
                </button>
              )
            })}
          </div>
        )
      ) : filteredSuppliers.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
          <Users className="mx-auto mb-2 h-8 w-8 text-slate-300" />
          لا يوجد موردون مسجلون بعد.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs">
          <table className="w-full text-right text-xs">
            <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-bold text-slate-500">
              <tr>
                <th className="px-3.5 py-2.5">المورد</th>
                <th className="px-2.5 py-2.5 text-center">الفواتير</th>
                <th className="px-2.5 py-2.5 text-left">إجمالي المشتريات</th>
                <th className="px-3.5 py-2.5 text-left">المستحق له</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredSuppliers.map((s) => {
                const hasUsd = s.balanceUsdCents > 0
                const hasSyp = s.balanceSypPiasters > 0
                const hasAny = hasUsd || hasSyp
                return (
                  <tr
                    key={s.id}
                    onClick={() => setSelectedSupplier(s)}
                    className="cursor-pointer transition hover:bg-pink-50/40"
                  >
                    <td className="px-3.5 py-3">
                      <div className="text-sm font-extrabold text-slate-900">{s.name}</div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                        {s.phone && <span dir="ltr">{s.phone}</span>}
                        {s.lastPurchaseAt && (
                          <span>
                            آخر شراء:{' '}
                            {new Date(s.lastPurchaseAt).toLocaleDateString('ar-SY', {
                              dateStyle: 'short',
                            })}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-2.5 py-3 text-center font-bold text-slate-700">
                      {s.invoiceCount}
                    </td>
                    <td className="px-2.5 py-3 text-left">
                      {s.totalPurchasesUsdCents > 0 && (
                        <div className="font-bold text-pink-700">
                          {formatMoney(money(s.totalPurchasesUsdCents, 'USD'))}
                        </div>
                      )}
                      {s.totalPurchasesSypPiasters > 0 && (
                        <div className="text-[11px] font-bold text-pink-700">
                          {formatMoney(money(s.totalPurchasesSypPiasters, 'SYP'))}
                        </div>
                      )}
                      {s.totalPurchasesUsdCents === 0 && s.totalPurchasesSypPiasters === 0 && (
                        <div className="font-bold text-slate-400">0</div>
                      )}
                    </td>
                    <td className="px-3.5 py-3 text-left">
                      {hasAny ? (
                        <>
                          {hasUsd && (
                            <div className="font-extrabold text-rose-700">
                              {formatMoney(money(s.balanceUsdCents, 'USD'))}
                            </div>
                          )}
                          {hasSyp && (
                            <div className="text-[11px] font-extrabold text-rose-700">
                              {formatMoney(money(s.balanceSypPiasters, 'SYP'))}
                            </div>
                          )}
                        </>
                      ) : (
                        <>
                          <div className="font-extrabold text-pink-700">0</div>
                          <div className="text-[10px] text-slate-400">مصفر</div>
                        </>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {showNewPurchase && (
        <NewPurchaseModal
          products={products}
          suppliers={suppliers}
          settings={settings}
          onClose={() => setShowNewPurchase(false)}
        />
      )}

      {selectedPurchase && (
        <PurchaseDetailsModal
          purchase={selectedPurchase}
          onClose={() => setSelectedPurchase(null)}
        />
      )}

      {selectedSupplier && (
        <SupplierModal
          supplier={selectedSupplier}
          settings={settings}
          onClose={() => setSelectedSupplier(null)}
        />
      )}
    </div>
  )
}
