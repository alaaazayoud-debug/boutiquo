import { formatMoney, money, type Currency } from './money.ts'
import { scaleDivRound } from './numbers.ts'
import type { ReportPeriod } from './reports.ts'

export type CashLedgerCategory =
  | 'opening'
  | 'sale'
  | 'return'
  | 'customer_payment'
  | 'purchase'
  | 'supplier_payment'
  | 'expense'
  | 'deposit'
  | 'withdrawal'
  | 'adjustment'

export interface CashBoxInvoiceInput {
  id: string
  invoiceNumber: string
  type: 'sale' | 'return'
  customerName?: string
  paidPiasters: number
  exchangeRateSnapshot?: number
  createdAt: number
}

export interface CashBoxPurchaseInput {
  id: string
  purchaseNumber: string
  supplierName: string
  currency?: Currency
  paidPiasters: number
  cashCurrency?: Currency
  cashPaidPiasters?: number
  cashExchangeRateUsed?: number
  exchangeRateSnapshot?: number
  createdAt: number
}

export interface CashBoxCustomerLedgerInput {
  id: string
  customerId: string
  type: string
  amountDeltaPiasters: number
  exchangeRateSnapshot?: number
  note?: string
  createdAt: number
}

export interface CashBoxSupplierLedgerInput {
  id: string
  supplierId: string
  type: string
  currency?: Currency
  amountDeltaPiasters: number
  cashCurrency?: Currency
  cashAmountPiasters?: number
  exchangeRateUsed?: number
  note?: string
  createdAt: number
}

export interface CashBoxExpenseInput {
  id: string
  title: string
  category: string
  amountPiasters: number
  exchangeRateSnapshot?: number
  voidedAt?: number
  incurredAt: number
  note?: string
}

export interface CashBoxManualMovementInput {
  id: string
  type: 'opening' | 'deposit' | 'withdrawal' | 'adjustment'
  amountDeltaPiasters: number
  exchangeRateSnapshot: number
  expectedPiasters?: number
  actualPiasters?: number
  note?: string
  createdAt: number
}

export interface CashLedgerEntry {
  id: string
  category: CashLedgerCategory
  title: string
  subtitle?: string
  /** Signed SYP piasters: positive = cash into drawer, negative = cash out of drawer. */
  amountDeltaPiasters: number
  /** Equivalent signed USD cents at the entry's own exchange rate. */
  usdCents: number
  /** Exchange rate snapshot (SYP piasters per 1 USD) used for this entry. */
  rateSnapshot: number
  /** Cumulative SYP drawer balance immediately after this movement. */
  balanceAfterPiasters: number
  /** Optional physical count audit fields for 'adjustment' entries. */
  expectedPiasters?: number
  actualPiasters?: number
  createdAt: number
}

export interface CashBoxSummary {
  /** Cumulative physical SYP balance currently expected in the drawer (all time). */
  currentBalancePiasters: number
  /** Current drawer value in USD cents at today's exchange rate. */
  currentBalanceUsdCents: number
  /** Cash inflows within the selected period (excluding opening & zero adjustments). */
  periodInPiasters: number
  periodInUsdCents: number
  /** Cash outflows within the selected period (positive magnitude). */
  periodOutPiasters: number
  periodOutUsdCents: number
  /** Net cash change during the selected period (in - out). */
  periodNetPiasters: number
  periodNetUsdCents: number
  /** Total physical USD paid out outside the SYP drawer in the selected period (if any). */
  periodExternalUsdOutCents: number
  hasOpeningBalance: boolean
  lastCountAt: number | null
  /** Entries within the selected period, newest first. */
  entries: CashLedgerEntry[]
}

interface RawCashEvent {
  id: string
  category: CashLedgerCategory
  title: string
  subtitle?: string
  amountDeltaPiasters: number
  rateSnapshot: number
  expectedPiasters?: number
  actualPiasters?: number
  createdAt: number
}

function inPeriod(ts: number, period: ReportPeriod): boolean {
  return ts >= period.startMs && ts <= period.endMs
}

function toUsdCents(piasters: number, rate: number): number {
  return scaleDivRound(piasters, 100, rate)
}

function safeRate(rate: number | undefined, fallback: number): number {
  return rate && rate > 0 ? rate : fallback
}

export function computeCashBoxSummary(params: {
  period: ReportPeriod
  currentRate: number
  invoices: readonly CashBoxInvoiceInput[]
  purchases: readonly CashBoxPurchaseInput[]
  customerLedger: readonly CashBoxCustomerLedgerInput[]
  supplierLedger: readonly CashBoxSupplierLedgerInput[]
  expenses: readonly CashBoxExpenseInput[]
  cashMovements: readonly CashBoxManualMovementInput[]
  customerNames?: ReadonlyMap<string, string>
  supplierNames?: ReadonlyMap<string, string>
}): CashBoxSummary {
  const fallbackRate = params.currentRate > 0 ? params.currentRate : 15200
  const events: RawCashEvent[] = []
  let periodExternalUsdOutCents = 0
  let hasOpeningBalance = false
  let lastCountAt: number | null = null

  for (const inv of params.invoices) {
    if (inv.paidPiasters <= 0) continue
    const rate = safeRate(inv.exchangeRateSnapshot, fallbackRate)
    if (inv.type === 'sale') {
      events.push({
        id: `inv:${inv.id}`,
        category: 'sale',
        title: `مبيع نقدي ${inv.invoiceNumber}`,
        subtitle: inv.customerName ? `الزبون: ${inv.customerName}` : undefined,
        amountDeltaPiasters: inv.paidPiasters,
        rateSnapshot: rate,
        createdAt: inv.createdAt,
      })
    } else {
      events.push({
        id: `ret:${inv.id}`,
        category: 'return',
        title: `رد نقدي بمرتجع ${inv.invoiceNumber}`,
        subtitle: inv.customerName ? `الزبون: ${inv.customerName}` : undefined,
        amountDeltaPiasters: -inv.paidPiasters,
        rateSnapshot: rate,
        createdAt: inv.createdAt,
      })
    }
  }

  for (const entry of params.customerLedger) {
    if (entry.type !== 'payment') continue
    const amt = Math.abs(entry.amountDeltaPiasters)
    if (amt <= 0) continue
    const customerName = params.customerNames?.get(entry.customerId)
    events.push({
      id: `cust:${entry.id}`,
      category: 'customer_payment',
      title: customerName ? `قبض دين — ${customerName}` : 'قبض دين من زبون',
      subtitle: entry.note,
      amountDeltaPiasters: amt,
      rateSnapshot: safeRate(entry.exchangeRateSnapshot, fallbackRate),
      createdAt: entry.createdAt,
    })
  }

  for (const pur of params.purchases) {
    if (pur.paidPiasters <= 0) continue
    const invCurrency = pur.currency ?? 'SYP'
    const cashCur = pur.cashCurrency ?? invCurrency
    const rate = safeRate(pur.cashExchangeRateUsed ?? pur.exchangeRateSnapshot, fallbackRate)

    if (cashCur === 'USD') {
      if (inPeriod(pur.createdAt, params.period)) {
        periodExternalUsdOutCents += pur.cashPaidPiasters ?? pur.paidPiasters
      }
      continue
    }

    const sypPaid =
      pur.cashPaidPiasters !== undefined
        ? pur.cashPaidPiasters
        : invCurrency === 'SYP'
          ? pur.paidPiasters
          : scaleDivRound(pur.paidPiasters, rate, 100)

    if (sypPaid <= 0) continue

    const subtitle =
      invCurrency === 'USD'
        ? `عن ${formatMoney(money(pur.paidPiasters, 'USD'))} بسعر ${formatMoney(money(rate))}`
        : undefined

    events.push({
      id: `pur:${pur.id}`,
      category: 'purchase',
      title: `شراء ${pur.purchaseNumber} — ${pur.supplierName}`,
      subtitle,
      amountDeltaPiasters: -sypPaid,
      rateSnapshot: rate,
      createdAt: pur.createdAt,
    })
  }

  for (const entry of params.supplierLedger) {
    if (entry.type !== 'payment') continue
    const debtCur = entry.currency ?? 'SYP'
    const cashCur = entry.cashCurrency ?? debtCur
    const cashAmt = entry.cashAmountPiasters ?? Math.abs(entry.amountDeltaPiasters)
    if (cashAmt <= 0) continue

    if (cashCur === 'USD') {
      if (inPeriod(entry.createdAt, params.period)) {
        periodExternalUsdOutCents += cashAmt
      }
      continue
    }

    const rate = safeRate(entry.exchangeRateUsed, fallbackRate)
    const supplierName = params.supplierNames?.get(entry.supplierId)
    const debtPart =
      debtCur === 'USD'
        ? `عن ${formatMoney(money(Math.abs(entry.amountDeltaPiasters), 'USD'))} بسعر ${formatMoney(money(rate))}`
        : undefined
    const subtitle = [debtPart, entry.note].filter(Boolean).join(' · ') || undefined

    events.push({
      id: `sup:${entry.id}`,
      category: 'supplier_payment',
      title: supplierName ? `تسديد للمورد — ${supplierName}` : 'دفعة تسديد لمورد',
      subtitle,
      amountDeltaPiasters: -cashAmt,
      rateSnapshot: rate,
      createdAt: entry.createdAt,
    })
  }

  for (const exp of params.expenses) {
    if (exp.voidedAt) continue
    if (exp.amountPiasters <= 0) continue
    const rate = safeRate(exp.exchangeRateSnapshot, fallbackRate)
    const subtitle = [exp.category, exp.note].filter(Boolean).join(' · ') || undefined
    events.push({
      id: `exp:${exp.id}`,
      category: 'expense',
      title: `مصروف: ${exp.title}`,
      subtitle,
      amountDeltaPiasters: -exp.amountPiasters,
      rateSnapshot: rate,
      createdAt: exp.incurredAt,
    })
  }

  for (const m of params.cashMovements) {
    if (m.type === 'opening') hasOpeningBalance = true
    if (m.type === 'adjustment' && (lastCountAt === null || m.createdAt > lastCountAt)) {
      lastCountAt = m.createdAt
    }

    const rate = safeRate(m.exchangeRateSnapshot, fallbackRate)
    let title: string
    let subtitle = m.note
    if (m.type === 'opening') {
      title = 'رصيد افتتاحي للصندوق'
    } else if (m.type === 'deposit') {
      title = 'إيداع وتغذية صندوق'
    } else if (m.type === 'withdrawal') {
      title = 'سحب شخصي / ترحيل من الصندوق'
    } else {
      title =
        m.amountDeltaPiasters === 0
          ? 'جرد الدرج (مطابق 100%)'
          : m.amountDeltaPiasters > 0
            ? 'تسوية جرد الدرج (زيادة)'
            : 'تسوية جرد الدرج (عجز)'
      if (m.expectedPiasters !== undefined && m.actualPiasters !== undefined) {
        const audit = `الفعلي ${formatMoney(money(m.actualPiasters))} مقابل المتوقع ${formatMoney(money(m.expectedPiasters))}`
        subtitle = [audit, m.note].filter(Boolean).join(' · ')
      }
    }

    events.push({
      id: `cash:${m.id}`,
      category: m.type,
      title,
      subtitle,
      amountDeltaPiasters: m.amountDeltaPiasters,
      rateSnapshot: rate,
      expectedPiasters: m.expectedPiasters,
      actualPiasters: m.actualPiasters,
      createdAt: m.createdAt,
    })
  }

  // Chronological order to compute exact cumulative running balance
  events.sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id))

  let running = 0
  let periodInPiasters = 0
  let periodInUsdCents = 0
  let periodOutPiasters = 0
  let periodOutUsdCents = 0
  const periodEntries: CashLedgerEntry[] = []

  for (const ev of events) {
    running += ev.amountDeltaPiasters
    const usdCents = toUsdCents(ev.amountDeltaPiasters, ev.rateSnapshot)

    if (inPeriod(ev.createdAt, params.period)) {
      if (ev.category !== 'opening') {
        if (ev.amountDeltaPiasters > 0) {
          periodInPiasters += ev.amountDeltaPiasters
          periodInUsdCents += usdCents
        } else if (ev.amountDeltaPiasters < 0) {
          periodOutPiasters += Math.abs(ev.amountDeltaPiasters)
          periodOutUsdCents += Math.abs(usdCents)
        }
      }

      periodEntries.push({
        id: ev.id,
        category: ev.category,
        title: ev.title,
        subtitle: ev.subtitle,
        amountDeltaPiasters: ev.amountDeltaPiasters,
        usdCents,
        rateSnapshot: ev.rateSnapshot,
        balanceAfterPiasters: running,
        expectedPiasters: ev.expectedPiasters,
        actualPiasters: ev.actualPiasters,
        createdAt: ev.createdAt,
      })
    }
  }

  // Present newest first in UI
  periodEntries.reverse()

  return {
    currentBalancePiasters: running,
    currentBalanceUsdCents: toUsdCents(running, fallbackRate),
    periodInPiasters,
    periodInUsdCents,
    periodOutPiasters,
    periodOutUsdCents,
    periodNetPiasters: periodInPiasters - periodOutPiasters,
    periodNetUsdCents: periodInUsdCents - periodOutUsdCents,
    periodExternalUsdOutCents,
    hasOpeningBalance,
    lastCountAt,
    entries: periodEntries,
  }
}
