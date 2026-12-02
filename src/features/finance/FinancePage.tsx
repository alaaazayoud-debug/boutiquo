import { useLiveQuery } from 'dexie-react-hooks'
import {
  AlertTriangle,
  BarChart3,
  Download,
  HardDriveDownload,
  Plus,
  Receipt,
  Search,
  Trash2,
  Upload,
  Users,
  Vault,
  Wallet,
  X,
} from 'lucide-react'
import { useMemo, useState, type ChangeEvent, type FormEvent } from 'react'
import {
  convertCurrency,
  formatMoney,
  fromMajorUnits,
  getPeriodBounds,
  matchesSearchTokens,
  money,
  sumMoney,
  type Currency,
} from '../../core/index.ts'
import {
  createBackupBlob,
  createCustomer,
  createExpense,
  EXPENSE_CATEGORIES,
  getBackupStatus,
  inspectBackupFile,
  listCustomersWithBalances,
  listExpenses,
  listSuppliersWithBalances,
  loadCashBoxSummary,
  loadFinancialReportForPeriod,
  restoreBackupFile,
  shareOrDownloadBackup,
  voidExpense,
  type BackupInspection,
  type CustomerWithBalance,
  type ExpenseCategory,
  type ShopSettings,
} from '../../db/index.ts'
import { useLicense } from '../license/licenseContextValue.ts'
import { CashBoxPanel } from './CashBoxPanel.tsx'
import { CustomerModal } from './CustomerModal.tsx'

type FinanceSubTab = 'reports' | 'cashbox' | 'debts' | 'expenses' | 'backup'
type PeriodPreset = 'today' | 'week' | 'month' | 'all'

function UsdLine({ cents, strong = false }: { cents: number; strong?: boolean }) {
  return (
    <span
      dir="ltr"
      className={`block text-right ${strong ? 'text-xs font-bold' : 'text-[10px] font-semibold'} text-slate-500`}
    >
      {formatMoney(money(cents, 'USD'))}
    </span>
  )
}

interface FinancePageProps {
  settings: ShopSettings
}

export function FinancePage({ settings }: FinancePageProps) {
  const { requireWrite } = useLicense()
  const [subTab, setSubTab] = useState<FinanceSubTab>('reports')
  const [periodPreset, setPeriodPreset] = useState<PeriodPreset>('today')
  const [referenceNow] = useState(() => Date.now())

  const period = useMemo(
    () => getPeriodBounds(periodPreset, referenceNow),
    [periodPreset, referenceNow],
  )

  const report = useLiveQuery(() => loadFinancialReportForPeriod(period), [period])
  const cashBoxPreview = useLiveQuery(() => loadCashBoxSummary(period), [period])
  const customers = useLiveQuery(() => listCustomersWithBalances(), [], [])
  const suppliers = useLiveQuery(() => listSuppliersWithBalances(), [], [])
  const expenses = useLiveQuery(() => listExpenses(), [], [])
  const backupStatus = useLiveQuery(() => getBackupStatus(referenceNow), [referenceNow])

  // Debts / Customers tab state
  const [customerQuery, setCustomerQuery] = useState('')
  const [customerFilter, setCustomerFilter] = useState<'all' | 'debt'>('all')
  const [selectedCustomer, setSelectedCustomer] = useState<CustomerWithBalance | null>(null)
  const [showAddCustomer, setShowAddCustomer] = useState(false)
  const [newCustomerName, setNewCustomerName] = useState('')
  const [newCustomerPhone, setNewCustomerPhone] = useState('')
  const [customerError, setCustomerError] = useState<string | null>(null)

  // Expenses tab state
  const [expTitle, setExpTitle] = useState('')
  const [expCategory, setExpCategory] = useState<ExpenseCategory>('نثرية')
  const [expCurrency, setExpCurrency] = useState<Currency>('SYP')
  const [expAmount, setExpAmount] = useState('')
  const [expNote, setExpNote] = useState('')
  const [expError, setExpError] = useState<string | null>(null)
  const [confirmDeleteExpId, setConfirmDeleteExpId] = useState<string | null>(null)

  // Backup tab state
  const [backupMessage, setBackupMessage] = useState<string | null>(null)
  const [backupError, setBackupError] = useState<string | null>(null)
  const [backupBusy, setBackupBusy] = useState(false)
  const [pendingRestore, setPendingRestore] = useState<{
    file: File
    inspection: BackupInspection
  } | null>(null)

  const totalCustomerDebt = useMemo(
    () =>
      sumMoney(
        customers.filter((c) => c.balancePiasters > 0).map((c) => money(c.balancePiasters)),
        'SYP',
      ),
    [customers],
  )

  const totalCustomerPurchases = useMemo(
    () =>
      sumMoney(
        customers.map((c) => money(c.totalPurchasesPiasters)),
        'SYP',
      ),
    [customers],
  )

  const debtorCount = useMemo(
    () => customers.filter((c) => c.balancePiasters > 0).length,
    [customers],
  )

  const totalSupplierDebtUsd = useMemo(
    () =>
      sumMoney(
        suppliers.filter((s) => s.balanceUsdCents > 0).map((s) => money(s.balanceUsdCents, 'USD')),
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

  const sortedFilteredCustomers = useMemo(() => {
    return customers
      .filter((c) => {
        if (customerFilter === 'debt' && c.balancePiasters <= 0) return false
        return matchesSearchTokens(customerQuery, c.name, c.phone, c.note)
      })
      .sort((a, b) => {
        if (b.balancePiasters !== a.balancePiasters) return b.balancePiasters - a.balancePiasters
        return b.totalPurchasesPiasters - a.totalPurchasesPiasters
      })
  }, [customers, customerQuery, customerFilter])

  const activeExpenses = useMemo(() => expenses.filter((e) => !e.voidedAt), [expenses])

  const totalExpensesAll = useMemo(
    () =>
      sumMoney(
        activeExpenses.map((e) => money(e.amountPiasters)),
        'SYP',
      ),
    [activeExpenses],
  )

  async function handleCreateCustomer(e: FormEvent) {
    e.preventDefault()
    if (!requireWrite()) return
    setCustomerError(null)
    try {
      await createCustomer({ name: newCustomerName, phone: newCustomerPhone })
      setNewCustomerName('')
      setNewCustomerPhone('')
      setShowAddCustomer(false)
    } catch (err) {
      setCustomerError(err instanceof Error ? err.message : 'تعذر إضافة الزبون')
    }
  }

  async function handleAddExpense(e: FormEvent) {
    e.preventDefault()
    if (!requireWrite()) return
    setExpError(null)
    try {
      const parsed = fromMajorUnits(expAmount, expCurrency, { allowNegative: false })
      const amount =
        expCurrency === 'SYP'
          ? parsed.amount
          : convertCurrency(parsed, 'SYP', settings.sypPiastersPerUsd).amount
      const usdNotePrefix =
        expCurrency === 'USD'
          ? `(${formatMoney(parsed)} بسعر ${formatMoney(money(settings.sypPiastersPerUsd))})`
          : ''
      const combinedNote = [usdNotePrefix, expNote.trim()].filter(Boolean).join(' · ')
      await createExpense({
        title: expTitle,
        category: expCategory,
        amountPiasters: amount,
        note: combinedNote || undefined,
      })
      setExpTitle('')
      setExpAmount('')
      setExpNote('')
    } catch (err) {
      setExpError(err instanceof Error ? err.message : 'تعذر حفظ المصروف')
    }
  }

  async function handleVoidExpense(id: string) {
    if (!requireWrite()) return
    setExpError(null)
    try {
      await voidExpense(id)
      setConfirmDeleteExpId(null)
    } catch (err) {
      setExpError(err instanceof Error ? err.message : 'تعذر إلغاء المصروف')
      setConfirmDeleteExpId(null)
    }
  }

  async function handleExportBackup() {
    setBackupError(null)
    setBackupMessage(null)
    setBackupBusy(true)
    try {
      const blob = await createBackupBlob()
      const mode = await shareOrDownloadBackup(blob)
      setBackupMessage(
        mode === 'shared'
          ? 'تم تجهيز ومشاركة النسخة الاحتياطية بنجاح'
          : 'تم تنزيل ملف النسخة الاحتياطية بنجاح',
      )
    } catch (err) {
      if (!(err instanceof Error && err.name === 'AbortError')) {
        setBackupError(err instanceof Error ? err.message : 'تعذر إنشاء النسخة الاحتياطية')
      }
    } finally {
      setBackupBusy(false)
    }
  }

  async function handlePickRestoreFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return

    setBackupError(null)
    setBackupMessage(null)
    try {
      const inspection = await inspectBackupFile(file)
      setPendingRestore({ file, inspection })
    } catch (err) {
      setBackupError(err instanceof Error ? err.message : 'الملف غير صالح لاستعادة بيانات بوتيك')
    }
  }

  async function handleConfirmRestore() {
    if (!pendingRestore || !requireWrite()) return
    setBackupBusy(true)
    setBackupError(null)
    setBackupMessage(null)
    try {
      await restoreBackupFile(pendingRestore.file)
      setPendingRestore(null)
      setBackupMessage('تمت استعادة البيانات بنجاح بالكامل')
    } catch (err) {
      setBackupError(err instanceof Error ? err.message : 'تعذر استعادة النسخة الاحتياطية')
    } finally {
      setBackupBusy(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-5 gap-1 rounded-2xl bg-slate-200/70 p-1 text-[11px] font-bold">
        <button
          type="button"
          onClick={() => setSubTab('reports')}
          className={`flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 transition sm:flex-row sm:gap-1 sm:py-2 ${
            subTab === 'reports' ? 'bg-white text-pink-800 shadow-xs' : 'text-slate-600'
          }`}
        >
          <BarChart3 className="h-3.5 w-3.5" />
          التقارير
        </button>
        <button
          type="button"
          onClick={() => setSubTab('cashbox')}
          className={`flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 transition sm:flex-row sm:gap-1 sm:py-2 ${
            subTab === 'cashbox' ? 'bg-white text-pink-800 shadow-xs' : 'text-slate-600'
          }`}
        >
          <Vault className="h-3.5 w-3.5" />
          الصندوق
        </button>
        <button
          type="button"
          onClick={() => setSubTab('debts')}
          className={`flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 transition sm:flex-row sm:gap-1 sm:py-2 ${
            subTab === 'debts' ? 'bg-white text-pink-800 shadow-xs' : 'text-slate-600'
          }`}
        >
          <Users className="h-3.5 w-3.5" />
          الزبائن
        </button>
        <button
          type="button"
          onClick={() => setSubTab('expenses')}
          className={`flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 transition sm:flex-row sm:gap-1 sm:py-2 ${
            subTab === 'expenses' ? 'bg-white text-pink-800 shadow-xs' : 'text-slate-600'
          }`}
        >
          <Receipt className="h-3.5 w-3.5" />
          المصاريف
        </button>
        <button
          type="button"
          onClick={() => setSubTab('backup')}
          className={`flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 transition sm:flex-row sm:gap-1 sm:py-2 ${
            subTab === 'backup' ? 'bg-white text-pink-800 shadow-xs' : 'text-slate-600'
          }`}
        >
          <HardDriveDownload className="h-3.5 w-3.5" />
          النسخ
        </button>
      </div>

      {subTab === 'cashbox' && <CashBoxPanel settings={settings} />}

      {subTab === 'reports' && (
        <div className="space-y-4">
          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {(
              [
                ['today', 'اليوم'],
                ['week', 'آخر 7 أيام'],
                ['month', 'هذا الشهر'],
                ['all', 'الكل'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setPeriodPreset(key)}
                className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                  periodPreset === key
                    ? 'bg-pink-700 text-white'
                    : 'bg-white text-slate-600 ring-1 ring-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {report && (
            <>
              <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="text-sm font-extrabold text-slate-900">ملخص الأرباح والخسائر</h2>
                  <span className="text-[11px] font-semibold text-slate-500">
                    {report.salesCount} فواتير · {report.returnsCount} مرتجع
                  </span>
                </div>

                <dl className="divide-y divide-slate-100 text-xs">
                  <div className="flex justify-between py-2">
                    <dt className="text-slate-600">صافي المبيعات</dt>
                    <dd className="text-left font-bold text-slate-900">
                      {formatMoney(money(report.netSalesPiasters))}
                      <UsdLine cents={report.netSalesUsdCents} />
                    </dd>
                  </div>
                  <div className="flex justify-between py-2">
                    <dt className="text-slate-600">تكلفة البضاعة المباعة</dt>
                    <dd className="text-left font-bold text-slate-700">
                      -{formatMoney(money(report.cogsPiasters))}
                      <UsdLine cents={-report.cogsUsdCents} />
                    </dd>
                  </div>
                  <div className="flex justify-between py-2">
                    <dt className="text-slate-600">إجمالي الربح (قبل المصاريف)</dt>
                    <dd className="text-left font-bold text-pink-700">
                      {formatMoney(money(report.grossProfitPiasters))}
                      <UsdLine cents={report.grossProfitUsdCents} />
                    </dd>
                  </div>
                  <div className="flex justify-between py-2">
                    <dt className="text-slate-600">المصاريف التشغيلية</dt>
                    <dd className="text-left font-bold text-rose-700">
                      -{formatMoney(money(report.expensesPiasters))}
                      <UsdLine cents={-report.expensesUsdCents} />
                    </dd>
                  </div>
                  <div className="flex justify-between pt-3 text-sm font-extrabold">
                    <dt className="text-slate-950">صافي الربح</dt>
                    <dd
                      className={`text-left ${
                        report.netProfitPiasters >= 0 ? 'text-pink-700' : 'text-rose-700'
                      }`}
                    >
                      {formatMoney(money(report.netProfitPiasters))}
                      <UsdLine cents={report.netProfitUsdCents} strong />
                    </dd>
                  </div>
                </dl>
                <p className="mt-2 text-[10px] text-slate-400">
                  قيمة الدولار محسوبة بسعر صرف يوم كل فاتورة/مصروف.
                </p>

                {report.uncostedLineCount > 0 && (
                  <p className="mt-3 flex items-center gap-1.5 rounded-xl bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-900">
                    <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" />
                    يوجد {report.uncostedLineCount} بنود مباعة بدون سعر شراء مسجّل، أدخل التكلفة
                    لدقة الربح.
                  </p>
                )}
              </section>

              <section className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setSubTab('cashbox')}
                  className="rounded-2xl border border-slate-200 bg-white p-3.5 text-right shadow-xs transition hover:border-pink-300"
                >
                  <div className="flex items-center justify-between gap-1 text-[11px] font-semibold text-slate-500">
                    <span className="flex items-center gap-1.5">
                      <Wallet className="h-3.5 w-3.5 text-pink-700" />
                      رصيد صندوق الكاش
                    </span>
                    <span className="text-[10px] font-bold text-pink-700">فتح ←</span>
                  </div>
                  <div
                    className={`mt-1 text-base font-extrabold ${
                      (cashBoxPreview?.currentBalancePiasters ?? 0) >= 0
                        ? 'text-pink-700'
                        : 'text-rose-700'
                    }`}
                  >
                    {formatMoney(money(cashBoxPreview?.currentBalancePiasters ?? 0))}
                  </div>
                  <div className="text-[10px] font-bold text-slate-500" dir="ltr">
                    ≈ {formatMoney(money(cashBoxPreview?.currentBalanceUsdCents ?? 0, 'USD'))}
                  </div>
                  <div className="mt-1 text-[10px] text-slate-500">
                    الفترة: +{formatMoney(money(report.cashInPiasters))} · -
                    {formatMoney(money(report.cashOutPiasters))}
                  </div>
                  {report.usdCashOutCents > 0 && (
                    <div className="mt-0.5 text-[10px] font-semibold text-rose-700">
                      خارج نقداً بالدولار: {formatMoney(money(report.usdCashOutCents, 'USD'))}
                    </div>
                  )}
                </button>

                <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs">
                  <div className="text-[11px] font-semibold text-slate-500">الذمم القائمة (الكل)</div>
                  <div className="mt-1 text-xs font-bold text-amber-800">
                    لنا: {formatMoney(totalCustomerDebt)}
                  </div>
                  <div className="mt-0.5 text-xs font-bold text-rose-700">
                    علينا: {formatMoney(totalSupplierDebtUsd)}
                    {totalSupplierDebtSyp.amount > 0
                      ? ` + ${formatMoney(totalSupplierDebtSyp)}`
                      : ''}
                  </div>
                </div>
              </section>

              <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
                <h3 className="mb-2.5 text-sm font-extrabold text-slate-900">
                  الأصناف الأكثر مبيعاً
                </h3>
                {report.topProducts.length === 0 ? (
                  <p className="py-4 text-center text-xs text-slate-400">
                    لا توجد مبيعات في هذه الفترة.
                  </p>
                ) : (
                  <ul className="divide-y divide-slate-100 text-xs">
                    {report.topProducts.map((item) => (
                      <li key={item.productId} className="flex items-center justify-between py-2.5">
                        <div>
                          <div className="font-bold text-slate-900">{item.productName}</div>
                          <div className="text-[11px] text-slate-500">{item.formattedQty}</div>
                        </div>
                        <div className="text-left">
                          <div className="font-extrabold text-pink-700">
                            {formatMoney(money(item.netRevenuePiasters))}
                          </div>
                          {!item.hasUncostedLines && (
                            <div className="text-[10px] text-slate-500">
                              ربح {formatMoney(money(item.netProfitPiasters))} ·{' '}
                              <span dir="ltr">{formatMoney(money(item.netProfitUsdCents, 'USD'))}</span>
                            </div>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </>
          )}
        </div>
      )}

      {subTab === 'debts' && (
        <div className="space-y-4">
          <section className="grid grid-cols-3 gap-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-xs">
              <div className="text-[11px] font-semibold text-slate-500">عدد الزبائن</div>
              <div className="mt-0.5 text-lg font-extrabold text-slate-900">{customers.length}</div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-xs">
              <div className="text-[11px] font-semibold text-slate-500">إجمالي المسحوبات</div>
              <div className="mt-0.5 truncate text-xs font-extrabold text-pink-700 sm:text-sm">
                {formatMoney(totalCustomerPurchases)}
              </div>
            </div>
            <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-3 shadow-xs">
              <div className="text-[11px] font-semibold text-amber-900">الديون المستحقة</div>
              <div className="mt-0.5 truncate text-xs font-extrabold text-amber-950 sm:text-sm">
                {formatMoney(totalCustomerDebt)}
              </div>
            </div>
          </section>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="grid grid-cols-2 rounded-2xl bg-slate-200/70 p-1 text-xs font-bold">
              <button
                type="button"
                onClick={() => setCustomerFilter('all')}
                className={`rounded-xl px-3 py-1.5 transition ${
                  customerFilter === 'all' ? 'bg-white text-pink-800 shadow-xs' : 'text-slate-600'
                }`}
              >
                كل الزبائن ({customers.length})
              </button>
              <button
                type="button"
                onClick={() => setCustomerFilter('debt')}
                className={`rounded-xl px-3 py-1.5 transition ${
                  customerFilter === 'debt' ? 'bg-white text-amber-800 shadow-xs' : 'text-slate-600'
                }`}
              >
                عليهم دين ({debtorCount})
              </button>
            </div>
            <button
              type="button"
              onClick={() => setShowAddCustomer((prev) => !prev)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-pink-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-pink-800"
            >
              <Plus className="h-4 w-4" />
              زبون جديد
            </button>
          </div>

          {showAddCustomer && (
            <form
              onSubmit={(e) => void handleCreateCustomer(e)}
              className="space-y-2.5 rounded-2xl border border-pink-200 bg-white p-4 shadow-xs"
            >
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  required
                  value={newCustomerName}
                  onChange={(e) => setNewCustomerName(e.target.value)}
                  placeholder="اسم الزبون *"
                  className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-pink-600 focus:bg-white"
                />
                <input
                  value={newCustomerPhone}
                  onChange={(e) => setNewCustomerPhone(e.target.value)}
                  placeholder="رقم الهاتف (اختياري)"
                  dir="ltr"
                  className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-pink-600 focus:bg-white"
                />
              </div>
              {customerError && (
                <p className="rounded-xl bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700">
                  {customerError}
                </p>
              )}
              <div className="flex gap-2">
                <button
                  type="submit"
                  className="rounded-xl bg-pink-700 px-4 py-2 text-xs font-bold text-white hover:bg-pink-800"
                >
                  حفظ الزبون
                </button>
                <button
                  type="button"
                  onClick={() => setShowAddCustomer(false)}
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
              value={customerQuery}
              onChange={(e) => setCustomerQuery(e.target.value)}
              placeholder="ابحث عن زبون..."
              className="w-full rounded-2xl border border-slate-200 bg-white py-2.5 pr-9 pl-9 text-sm shadow-xs outline-none focus:border-pink-600"
            />
            {customerQuery && (
              <button
                type="button"
                aria-label="مسح"
                onClick={() => setCustomerQuery('')}
                className="absolute top-1/2 left-2.5 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {sortedFilteredCustomers.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
              {customerFilter === 'debt'
                ? 'لا يوجد زبائن عليهم دين حالياً.'
                : 'لا يوجد زبائن مسجلون بعد.'}
            </div>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs">
              <table className="w-full text-right text-xs">
                <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-bold text-slate-500">
                  <tr>
                    <th className="px-3.5 py-2.5">الزبون</th>
                    <th className="px-2.5 py-2.5 text-center">الفواتير</th>
                    <th className="px-2.5 py-2.5 text-left">إجمالي السحب</th>
                    <th className="px-3.5 py-2.5 text-left">الدين المتبقي</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sortedFilteredCustomers.map((c) => (
                    <tr
                      key={c.id}
                      onClick={() => setSelectedCustomer(c)}
                      className="cursor-pointer transition hover:bg-pink-50/40"
                    >
                      <td className="px-3.5 py-3">
                        <div className="text-sm font-extrabold text-slate-900">{c.name}</div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                          {c.phone && <span dir="ltr">{c.phone}</span>}
                          {c.lastInvoiceAt && (
                            <span>
                              آخر سحب:{' '}
                              {new Date(c.lastInvoiceAt).toLocaleDateString('ar-SY', {
                                dateStyle: 'short',
                              })}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-2.5 py-3 text-center font-bold text-slate-700">
                        {c.invoiceCount}
                      </td>
                      <td className="px-2.5 py-3 text-left font-bold text-pink-700">
                        {formatMoney(money(c.totalPurchasesPiasters))}
                      </td>
                      <td className="px-3.5 py-3 text-left">
                        <div
                          className={`font-extrabold ${
                            c.balancePiasters > 0 ? 'text-amber-700' : 'text-pink-700'
                          }`}
                        >
                          {formatMoney(money(c.balancePiasters))}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {c.balancePiasters > 0 ? 'دين مستحق' : 'خالص'}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {subTab === 'expenses' && (
        <div className="space-y-4">
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <h2 className="mb-3 text-sm font-extrabold text-slate-900">تسجيل مصروف جديد</h2>
            <form onSubmit={(e) => void handleAddExpense(e)} className="space-y-3">
              <div className="flex flex-wrap gap-1.5">
                {EXPENSE_CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setExpCategory(cat)}
                    className={`rounded-full px-3 py-1 text-xs font-bold transition ${
                      expCategory === cat
                        ? 'bg-pink-700 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  required
                  value={expTitle}
                  onChange={(e) => setExpTitle(e.target.value)}
                  placeholder="البيان (مثال: فاتورة كهرباء) *"
                  className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-pink-600 focus:bg-white"
                />
                <div className="flex gap-1.5">
                  <input
                    required
                    inputMode="decimal"
                    value={expAmount}
                    onChange={(e) => setExpAmount(e.target.value)}
                    placeholder={expCurrency === 'SYP' ? 'المبلغ (ل.س) *' : 'المبلغ ($) *'}
                    className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm font-bold outline-none focus:border-pink-600 focus:bg-white"
                  />
                  <div className="flex shrink-0 overflow-hidden rounded-xl border border-slate-300 text-xs font-bold">
                    <button
                      type="button"
                      onClick={() => setExpCurrency('SYP')}
                      className={`px-2.5 py-2 ${
                        expCurrency === 'SYP'
                          ? 'bg-pink-700 text-white'
                          : 'bg-white text-slate-600'
                      }`}
                    >
                      ل.س
                    </button>
                    <button
                      type="button"
                      onClick={() => setExpCurrency('USD')}
                      className={`px-2.5 py-2 ${
                        expCurrency === 'USD'
                          ? 'bg-pink-700 text-white'
                          : 'bg-white text-slate-600'
                      }`}
                    >
                      $
                    </button>
                  </div>
                </div>
              </div>

              {expCurrency === 'USD' && expAmount.trim() && (() => {
                try {
                  const parsed = fromMajorUnits(expAmount, 'USD', { allowNegative: false })
                  const sypVal = convertCurrency(parsed, 'SYP', settings.sypPiastersPerUsd)
                  return (
                    <p className="text-[11px] font-semibold text-pink-700">
                      يُخصم من صندوق الليرة: {formatMoney(sypVal)} (بسعر{' '}
                      {formatMoney(money(settings.sypPiastersPerUsd))})
                    </p>
                  )
                } catch {
                  return null
                }
              })()}

              <input
                value={expNote}
                onChange={(e) => setExpNote(e.target.value)}
                placeholder="ملاحظة (اختياري)"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs outline-none focus:border-pink-600 focus:bg-white"
              />

              {expError && (
                <p className="rounded-xl bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700">
                  {expError}
                </p>
              )}

              <button
                type="submit"
                className="w-full rounded-xl bg-pink-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-pink-800"
              >
                حفظ المصروف
              </button>
            </form>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-slate-900">
                سجل المصاريف ({activeExpenses.length})
              </h3>
              <span className="text-xs font-extrabold text-rose-700">
                الإجمالي: {formatMoney(totalExpensesAll)}
              </span>
            </div>

            {expenses.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-400">لا توجد مصاريف مسجلة بعد.</p>
            ) : (
              <ul className="divide-y divide-slate-100 text-xs">
                {expenses.map((exp) => {
                  const isVoided = Boolean(exp.voidedAt)
                  return (
                    <li
                      key={exp.id}
                      className={`flex items-center justify-between gap-2 py-2.5 ${
                        isVoided ? 'opacity-55' : ''
                      }`}
                    >
                      <div>
                        <div className="font-bold text-slate-900">
                          <span className={isVoided ? 'line-through' : ''}>{exp.title}</span>{' '}
                          <span className="mr-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                            {exp.category}
                          </span>
                          {isVoided && (
                            <span className="mr-1 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                              ملغي
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-500">
                          {new Date(exp.incurredAt).toLocaleString('ar-SY', {
                            dateStyle: 'short',
                            timeStyle: 'short',
                          })}
                          {exp.note ? ` · ${exp.note}` : ''}
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <span
                          className={`font-extrabold ${
                            isVoided ? 'text-slate-400 line-through' : 'text-rose-700'
                          }`}
                        >
                          {formatMoney(money(exp.amountPiasters))}
                        </span>
                        {!isVoided &&
                          (confirmDeleteExpId === exp.id ? (
                            <button
                              type="button"
                              onClick={() => void handleVoidExpense(exp.id)}
                              className="rounded-lg bg-rose-600 px-2 py-1 text-[10px] font-bold text-white"
                            >
                              تأكيد الإلغاء
                            </button>
                          ) : (
                            <button
                              type="button"
                              aria-label="إلغاء المصروف"
                              title="إلغاء المصروف"
                              onClick={() => setConfirmDeleteExpId(exp.id)}
                              className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          ))}
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
        </div>
      )}

      {subTab === 'backup' && (
        <div className="space-y-4">
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <h2 className="text-base font-extrabold text-slate-900">
              النسخ الاحتياطي للبيانات
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              كل بيانات المحل محفوظة على جهازك فقط. خذ نسخة احتياطية بانتظام وأرسلها لنفسك على
              واتساب أو Google Drive.
            </p>

            <div className="mt-3 rounded-xl bg-slate-50 px-3 py-2.5 text-xs text-slate-700">
              آخر نسخة احتياطية:{' '}
              <strong>
                {backupStatus?.lastBackupAt
                  ? new Date(backupStatus.lastBackupAt).toLocaleString('ar-SY', {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })
                  : 'لم يتم أخذ نسخة احتياطية بعد'}
              </strong>
            </div>

            <div className="mt-4 space-y-2.5">
              <button
                type="button"
                disabled={backupBusy}
                onClick={() => void handleExportBackup()}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-pink-700 px-4 py-3 text-sm font-bold text-white hover:bg-pink-800 disabled:opacity-50"
              >
                <Download className="h-4 w-4" />
                {backupBusy ? 'جاري التجهيز...' : 'حفظ / مشاركة نسخة احتياطية الآن'}
              </button>

              <label className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-bold text-slate-700 hover:bg-slate-50">
                <Upload className="h-4 w-4" />
                استعادة بيانات من ملف نسخة احتياطية
                <input
                  type="file"
                  accept=".json,application/json"
                  onChange={(e) => void handlePickRestoreFile(e)}
                  className="hidden"
                />
              </label>
            </div>

            {backupMessage && (
              <p className="mt-3 rounded-xl bg-pink-50 px-3 py-2 text-xs font-bold text-pink-800">
                {backupMessage}
              </p>
            )}
            {backupError && (
              <p className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                {backupError}
              </p>
            )}
          </section>

          {pendingRestore && (
            <section className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs">
              <h3 className="font-extrabold text-amber-950">تأكيد استعادة النسخة الاحتياطية</h3>
              <p className="mt-1 text-amber-900">
                الملف: <strong>{pendingRestore.file.name}</strong> (يحتوي على{' '}
                {pendingRestore.inspection.totalRows} سجل).
              </p>
              <p className="mt-1 font-bold text-rose-700">
                تحذير: الاستعادة ستحذف البيانات الموجودة حالياً على هذا الجهاز وتستبدلها ببيانات
                الملف.
              </p>
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  disabled={backupBusy}
                  onClick={() => void handleConfirmRestore()}
                  className="rounded-xl bg-rose-700 px-4 py-2 font-bold text-white hover:bg-rose-800 disabled:opacity-50"
                >
                  {backupBusy ? 'جاري الاستعادة...' : 'تأكيد الاستبدال والاستعادة'}
                </button>
                <button
                  type="button"
                  onClick={() => setPendingRestore(null)}
                  className="rounded-xl bg-white px-4 py-2 font-semibold text-slate-700"
                >
                  إلغاء
                </button>
              </div>
            </section>
          )}
        </div>
      )}

      {selectedCustomer && (
        <CustomerModal customer={selectedCustomer} onClose={() => setSelectedCustomer(null)} />
      )}
    </div>
  )
}

