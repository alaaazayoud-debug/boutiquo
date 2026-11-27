import { useLiveQuery } from 'dexie-react-hooks'
import {
  ArrowDownLeft,
  ArrowUpRight,
  Calculator,
  CheckCircle2,
  Coins,
  MinusCircle,
  PlusCircle,
  Scale,
  Vault,
  X,
} from 'lucide-react'
import { useMemo, useState, type FormEvent } from 'react'
import {
  convertCurrency,
  CURRENCY_SYMBOLS,
  formatMoney,
  fromMajorUnits,
  getPeriodBounds,
  money,
  type CashLedgerEntry,
  type Currency,
} from '../../core/index.ts'
import {
  loadCashBoxSummary,
  recordCashCount,
  recordCashMovement,
  type ShopSettings,
} from '../../db/index.ts'
import { useLicense } from '../license/licenseContextValue.ts'

type PeriodPreset = 'today' | 'week' | 'month' | 'all'
type MovementFilter = 'all' | 'in' | 'out' | 'manual'
type ActiveModal = 'opening' | 'deposit' | 'withdrawal' | 'count' | null

interface CashBoxPanelProps {
  settings: ShopSettings
}

function isManualCategory(cat: CashLedgerEntry['category']): boolean {
  return cat === 'opening' || cat === 'deposit' || cat === 'withdrawal' || cat === 'adjustment'
}

export function CashBoxPanel({ settings }: CashBoxPanelProps) {
  const { requireWrite } = useLicense()
  const [periodPreset, setPeriodPreset] = useState<PeriodPreset>('today')
  const [filter, setFilter] = useState<MovementFilter>('all')
  const [referenceNow] = useState(() => Date.now())

  const period = useMemo(
    () => getPeriodBounds(periodPreset, referenceNow),
    [periodPreset, referenceNow],
  )
  const summary = useLiveQuery(() => loadCashBoxSummary(period), [period])

  const [activeModal, setActiveModal] = useState<ActiveModal>(null)
  const [inputCurrency, setInputCurrency] = useState<Currency>('SYP')
  const [amountInput, setAmountInput] = useState('')
  const [noteInput, setNoteInput] = useState('')
  const [modalError, setModalError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [toast, setToast] = useState<string | null>(null)

  const rate = settings.sypPiastersPerUsd

  function openModal(kind: Exclude<ActiveModal, null>) {
    if (!requireWrite()) return
    setActiveModal(kind)
    setInputCurrency('SYP')
    setAmountInput('')
    setNoteInput('')
    setModalError(null)
  }

  function closeModal() {
    setActiveModal(null)
    setModalError(null)
  }

  const parsedSypPiasters = useMemo(() => {
    if (!amountInput.trim()) return null
    try {
      const parsed = fromMajorUnits(amountInput, inputCurrency, { allowNegative: false })
      if (inputCurrency === 'SYP') return parsed.amount
      return convertCurrency(parsed, 'SYP', rate).amount
    } catch {
      return null
    }
  }, [amountInput, inputCurrency, rate])

  const equivalentHint = useMemo(() => {
    if (parsedSypPiasters === null) return null
    if (inputCurrency === 'USD') {
      return `يُسجّل في الصندوق: ${formatMoney(money(parsedSypPiasters, 'SYP'))}`
    }
    const usd = convertCurrency(money(parsedSypPiasters, 'SYP'), 'USD', rate)
    return `≈ ${formatMoney(usd)}`
  }, [parsedSypPiasters, inputCurrency, rate])

  const filteredEntries = useMemo(() => {
    if (!summary) return []
    return summary.entries.filter((e) => {
      if (filter === 'in') return e.amountDeltaPiasters > 0
      if (filter === 'out') return e.amountDeltaPiasters < 0
      if (filter === 'manual') return isManualCategory(e.category)
      return true
    })
  }, [summary, filter])

  async function handleModalSubmit(e: FormEvent) {
    e.preventDefault()
    if (!activeModal || !requireWrite()) return
    setModalError(null)

    if (parsedSypPiasters === null) {
      setModalError('أدخل مبلغاً صحيحاً')
      return
    }

    setSaving(true)
    try {
      if (activeModal === 'count') {
        const res = await recordCashCount({
          actualPiasters: parsedSypPiasters,
          note: noteInput,
        })
        if (res.diffPiasters === 0) {
          setToast('تم تسجيل الجرد — الصندوق مطابق 100% ✅')
        } else if (res.diffPiasters > 0) {
          setToast(`تمت التسوية بزيادة +${formatMoney(money(res.diffPiasters))}`)
        } else {
          setToast(`تمت التسوية بعجز ${formatMoney(money(res.diffPiasters))}`)
        }
      } else {
        await recordCashMovement({
          type: activeModal,
          amountPiasters: parsedSypPiasters,
          note: noteInput,
        })
        const msgMap = {
          opening: 'تم حفظ الرصيد الافتتاحي للصندوق ✅',
          deposit: `تم إيداع ${formatMoney(money(parsedSypPiasters))} في الصندوق ✅`,
          withdrawal: `تم تسجيل سحب ${formatMoney(money(parsedSypPiasters))} من الصندوق ✅`,
        }
        setToast(msgMap[activeModal])
      }
      closeModal()
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'تعذر حفظ الحركة')
    } finally {
      setSaving(false)
    }
  }

  if (!summary) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
        جاري تحميل صندوق الكاش...
      </div>
    )
  }

  const countDiffPiasters =
    activeModal === 'count' && parsedSypPiasters !== null
      ? parsedSypPiasters - summary.currentBalancePiasters
      : null

  return (
    <div className="space-y-4">
      {toast && (
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-pink-200 bg-pink-50 px-3.5 py-2.5 text-xs font-bold text-pink-900">
          <span className="flex items-center gap-1.5">
            <CheckCircle2 className="h-4 w-4 text-pink-700" />
            {toast}
          </span>
          <button
            type="button"
            aria-label="إغلاق"
            onClick={() => setToast(null)}
            className="rounded-lg p-1 text-pink-700 hover:bg-pink-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Hero Cash Drawer Balance Card */}
      <section className="overflow-hidden rounded-3xl bg-gradient-to-br from-pink-800 via-pink-700 to-teal-800 p-4 text-white shadow-sm">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-1.5 text-xs font-semibold text-pink-100">
              <Vault className="h-4 w-4" />
              الرصيد الحالي في صندوق الكاش (الدرج)
            </div>
            <div className="mt-1.5 text-2xl font-extrabold tracking-tight sm:text-3xl">
              {formatMoney(money(summary.currentBalancePiasters))}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-pink-100">
              <span className="rounded-full bg-white/15 px-2.5 py-0.5 font-bold" dir="ltr">
                ≈ {formatMoney(money(summary.currentBalanceUsdCents, 'USD'))}
              </span>
              <span className="text-[11px] opacity-90" dir="ltr">
                (1$ = {formatMoney(money(rate))})
              </span>
            </div>
          </div>

          {!summary.hasOpeningBalance && (
            <button
              type="button"
              onClick={() => openModal('opening')}
              className="shrink-0 rounded-xl bg-white/15 px-3 py-1.5 text-[11px] font-bold text-white ring-1 ring-white/25 hover:bg-white/25"
            >
              + رصيد افتتاحي
            </button>
          )}
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2 rounded-2xl bg-black/15 p-2.5 text-center">
          <div>
            <div className="text-[10px] font-medium text-pink-100">داخل (الفترة)</div>
            <div className="mt-0.5 text-xs font-extrabold text-pink-200">
              +{formatMoney(money(summary.periodInPiasters))}
            </div>
            <div className="text-[10px] text-pink-100/80" dir="ltr">
              {formatMoney(money(summary.periodInUsdCents, 'USD'))}
            </div>
          </div>
          <div className="border-x border-white/15">
            <div className="text-[10px] font-medium text-pink-100">خارج (الفترة)</div>
            <div className="mt-0.5 text-xs font-extrabold text-rose-200">
              -{formatMoney(money(summary.periodOutPiasters))}
            </div>
            <div className="text-[10px] text-pink-100/80" dir="ltr">
              {formatMoney(money(summary.periodOutUsdCents, 'USD'))}
            </div>
          </div>
          <div>
            <div className="text-[10px] font-medium text-pink-100">صافي الفترة</div>
            <div className="mt-0.5 text-xs font-extrabold text-white">
              {summary.periodNetPiasters > 0 ? '+' : ''}
              {formatMoney(money(summary.periodNetPiasters))}
            </div>
            <div className="text-[10px] text-pink-100/80" dir="ltr">
              {formatMoney(money(summary.periodNetUsdCents, 'USD'))}
            </div>
          </div>
        </div>

        {summary.lastCountAt && (
          <div className="mt-2.5 text-[10px] text-pink-100/85">
            آخر جرد للدرج:{' '}
            {new Date(summary.lastCountAt).toLocaleString('ar-SY', {
              dateStyle: 'short',
              timeStyle: 'short',
            })}
          </div>
        )}
      </section>

      {!summary.hasOpeningBalance && (
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950">
          <div className="flex items-center gap-2">
            <Coins className="h-4 w-4 shrink-0 text-amber-700" />
            <span>ابدأ بإدخال المبلغ الموجود حالياً بالدرج (الرصيد الافتتاحي) ليكون الجرد دقيقاً.</span>
          </div>
          <button
            type="button"
            onClick={() => openModal('opening')}
            className="shrink-0 rounded-xl bg-amber-700 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-amber-800"
          >
            تعيين الآن
          </button>
        </div>
      )}

      {/* Primary Cash Drawer Actions */}
      <section className="grid grid-cols-3 gap-2">
        <button
          type="button"
          onClick={() => openModal('deposit')}
          className="flex flex-col items-center justify-center gap-1 rounded-2xl border border-pink-200 bg-white px-2 py-3 text-pink-800 shadow-xs transition hover:bg-pink-50 active:scale-[0.98]"
        >
          <PlusCircle className="h-5 w-5 text-pink-700" />
          <span className="text-xs font-extrabold">إيداع / تغذية</span>
        </button>

        <button
          type="button"
          onClick={() => openModal('withdrawal')}
          className="flex flex-col items-center justify-center gap-1 rounded-2xl border border-rose-200 bg-white px-2 py-3 text-rose-800 shadow-xs transition hover:bg-rose-50 active:scale-[0.98]"
        >
          <MinusCircle className="h-5 w-5 text-rose-600" />
          <span className="text-xs font-extrabold">سحب شخصي</span>
        </button>

        <button
          type="button"
          onClick={() => openModal('count')}
          className="flex flex-col items-center justify-center gap-1 rounded-2xl border border-slate-300 bg-slate-900 px-2 py-3 text-white shadow-xs transition hover:bg-slate-800 active:scale-[0.98]"
        >
          <Calculator className="h-5 w-5 text-pink-300" />
          <span className="text-xs font-extrabold">جرد الدرج</span>
        </button>
      </section>

      {summary.periodExternalUsdOutCents > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-slate-100/80 px-3.5 py-2 text-[11px] font-semibold text-slate-700">
          ملاحظة: يوجد دفعات نقدية بالدولار الكاش (خارج درج الليرة) خلال الفترة بقيمة{' '}
          <strong dir="ltr">{formatMoney(money(summary.periodExternalUsdOutCents, 'USD'))}</strong>.
        </div>
      )}

      {/* Period & Filter Controls */}
      <div className="space-y-2">
        <div className="flex gap-1.5 overflow-x-auto pb-0.5">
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

        <div className="flex gap-1.5 overflow-x-auto pb-0.5">
          {(
            [
              ['all', 'كل الحركات'],
              ['in', 'الداخل فقط (+)'],
              ['out', 'الخارج فقط (-)'],
              ['manual', 'حركات الصندوق اليدوية'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`shrink-0 rounded-xl px-2.5 py-1 text-[11px] font-bold transition ${
                filter === key
                  ? 'bg-slate-800 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Cash Ledger List */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-extrabold text-slate-900">
            دفتر حركات الصندوق ({filteredEntries.length})
          </h3>
          <span className="text-[10px] font-semibold text-slate-400">مع الرصيد التراكمي</span>
        </div>

        {filteredEntries.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-400">
            لا توجد حركات كاش في هذه الفترة.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100 text-xs">
            {filteredEntries.map((entry) => {
              const isIn = entry.amountDeltaPiasters > 0
              const isOut = entry.amountDeltaPiasters < 0
              const isCount = entry.category === 'adjustment'

              return (
                <li key={entry.id} className="flex items-start justify-between gap-2.5 py-2.5">
                  <div className="flex min-w-0 items-start gap-2">
                    <span
                      className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-xl ${
                        isCount
                          ? 'bg-slate-100 text-slate-700'
                          : isIn
                            ? 'bg-pink-50 text-pink-700'
                            : 'bg-rose-50 text-rose-700'
                      }`}
                    >
                      {isCount ? (
                        <Scale className="h-3.5 w-3.5" />
                      ) : isIn ? (
                        <ArrowDownLeft className="h-4 w-4" />
                      ) : (
                        <ArrowUpRight className="h-4 w-4" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900">{entry.title}</div>
                      {entry.subtitle && (
                        <div className="mt-0.5 text-[11px] text-slate-600">{entry.subtitle}</div>
                      )}
                      <div className="mt-0.5 text-[10px] text-slate-400">
                        {new Date(entry.createdAt).toLocaleString('ar-SY', {
                          dateStyle: 'short',
                          timeStyle: 'short',
                        })}
                      </div>
                    </div>
                  </div>

                  <div className="shrink-0 text-left">
                    <div
                      className={`font-extrabold ${
                        isIn ? 'text-pink-700' : isOut ? 'text-rose-700' : 'text-slate-600'
                      }`}
                    >
                      {isIn ? '+' : ''}
                      {formatMoney(money(entry.amountDeltaPiasters))}
                    </div>
                    <div className="text-[10px] font-semibold text-slate-400" dir="ltr">
                      {formatMoney(money(entry.usdCents, 'USD'))}
                    </div>
                    <div className="mt-0.5 text-[10px] font-semibold text-slate-500">
                      الرصيد: {formatMoney(money(entry.balanceAfterPiasters))}
                    </div>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      {/* Action Modal: Opening / Deposit / Withdrawal / Cash Count */}
      {activeModal && (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4">
          <div className="w-full max-w-md rounded-t-3xl bg-white p-5 shadow-xl sm:rounded-3xl">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-base font-extrabold text-slate-900">
                {activeModal === 'opening' && 'تعيين الرصيد الافتتاحي للدرج'}
                {activeModal === 'deposit' && 'إيداع / تغذية الصندوق'}
                {activeModal === 'withdrawal' && 'سحب شخصي / ترحيل من الصندوق'}
                {activeModal === 'count' && 'جرد وإغلاق الصندوق اليومي'}
              </h2>
              <button
                type="button"
                aria-label="إغلاق"
                onClick={closeModal}
                className="rounded-xl p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {activeModal === 'withdrawal' && (
              <p className="mb-3 rounded-xl bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-900">
                السحب الشخصي أو ترحيل الغلة للخزنة ينقّص رصيد الكاش في الدرج <strong>بدون</strong>{' '}
                أن ينقّص صافي ربح المحل.
              </p>
            )}

            {activeModal === 'count' && (
              <div className="mb-3 rounded-2xl border border-slate-200 bg-slate-50 p-3 text-xs">
                <div className="text-[11px] font-semibold text-slate-500">
                  الرصيد المتوقع حسب النظام الآن
                </div>
                <div className="mt-0.5 flex items-baseline justify-between">
                  <strong className="text-base font-extrabold text-slate-950">
                    {formatMoney(money(summary.currentBalancePiasters))}
                  </strong>
                  <span className="text-xs font-bold text-slate-500" dir="ltr">
                    ≈ {formatMoney(money(summary.currentBalanceUsdCents, 'USD'))}
                  </span>
                </div>
              </div>
            )}

            <form onSubmit={(e) => void handleModalSubmit(e)} className="space-y-3">
              {activeModal !== 'count' && (
                <div>
                  <span className="mb-1 block text-xs font-semibold text-slate-600">
                    إدخال المبلغ بـ
                  </span>
                  <div className="grid grid-cols-2 gap-1.5 text-xs font-bold">
                    <button
                      type="button"
                      onClick={() => setInputCurrency('SYP')}
                      className={`rounded-xl border py-2 ${
                        inputCurrency === 'SYP'
                          ? 'border-pink-700 bg-pink-50 text-pink-800'
                          : 'border-slate-300 bg-white text-slate-600'
                      }`}
                    >
                      ليرة سورية (ل.س)
                    </button>
                    <button
                      type="button"
                      onClick={() => setInputCurrency('USD')}
                      className={`rounded-xl border py-2 ${
                        inputCurrency === 'USD'
                          ? 'border-pink-700 bg-pink-50 text-pink-800'
                          : 'border-slate-300 bg-white text-slate-600'
                      }`}
                    >
                      ما يعادل دولار ($)
                    </button>
                  </div>
                </div>
              )}

              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-slate-600">
                  {activeModal === 'count'
                    ? 'المبلغ الفعلي الذي عددته بالدرج الآن (ل.س) *'
                    : `المبلغ (${CURRENCY_SYMBOLS[inputCurrency]}) *`}
                </span>
                <input
                  required
                  autoFocus
                  inputMode="decimal"
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                  placeholder={activeModal === 'count' ? 'مثال: 15500' : '0'}
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-base font-extrabold outline-none focus:border-pink-600 focus:bg-white"
                />
                {equivalentHint && (
                  <span className="mt-1 block text-[11px] font-semibold text-pink-700">
                    {equivalentHint}
                  </span>
                )}
              </label>

              {activeModal === 'count' && countDiffPiasters !== null && (
                <div
                  className={`rounded-2xl border p-3 text-xs font-bold ${
                    countDiffPiasters === 0
                      ? 'border-pink-200 bg-pink-50 text-pink-800'
                      : countDiffPiasters > 0
                        ? 'border-sky-200 bg-sky-50 text-sky-900'
                        : 'border-rose-200 bg-rose-50 text-rose-800'
                  }`}
                >
                  {countDiffPiasters === 0 ? (
                    <span>✅ الدرج مطابق 100% مع حسابات النظام!</span>
                  ) : countDiffPiasters > 0 ? (
                    <div className="flex items-center justify-between">
                      <span>زيادة بالدرج (فائض):</span>
                      <span>
                        +{formatMoney(money(countDiffPiasters))} (
                        <span dir="ltr">
                          {formatMoney(convertCurrency(money(countDiffPiasters), 'USD', rate))}
                        </span>
                        )
                      </span>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between">
                      <span>عجز بالدرج (نقص):</span>
                      <span>
                        {formatMoney(money(countDiffPiasters))} (
                        <span dir="ltr">
                          {formatMoney(convertCurrency(money(countDiffPiasters), 'USD', rate))}
                        </span>
                        )
                      </span>
                    </div>
                  )}
                </div>
              )}

              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-slate-600">
                  ملاحظة (اختياري)
                </span>
                <input
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                  placeholder={
                    activeModal === 'withdrawal'
                      ? 'مثال: مصروف بيت / ترحيل للخزنة'
                      : activeModal === 'deposit'
                        ? 'مثال: فكة للدرج / راس مال'
                        : activeModal === 'count'
                          ? 'مثال: إغلاق مساء اليوم'
                          : 'مثال: بداية العمل بالبرنامج'
                  }
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs outline-none focus:border-pink-600 focus:bg-white"
                />
              </label>

              {modalError && (
                <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                  {modalError}
                </p>
              )}

              <div className="flex gap-2 pt-1">
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 rounded-xl bg-pink-700 px-4 py-3 text-sm font-bold text-white hover:bg-pink-800 disabled:opacity-50"
                >
                  {saving
                    ? 'جاري الحفظ...'
                    : activeModal === 'count'
                      ? 'اعتماد الجرد والتسوية'
                      : 'حفظ في الصندوق'}
                </button>
                <button
                  type="button"
                  onClick={closeModal}
                  className="rounded-xl border border-slate-300 px-4 py-3 text-sm font-semibold text-slate-700"
                >
                  إلغاء
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
