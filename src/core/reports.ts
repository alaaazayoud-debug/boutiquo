import type { Currency } from './money.ts'
import { scaleDivRound } from './numbers.ts'
import { formatQuantity, type SaleMode } from './quantity.ts'

export interface ReportPeriod {
  startMs: number
  endMs: number
}

export interface ReportInvoiceInput {
  type: 'sale' | 'return'
  totalPiasters: number
  paidPiasters: number
  debtPiasters: number
  totalCostPiasters: number
  /** SYP piasters per 1 USD at invoice time (used to compute dollar profit). */
  exchangeRateSnapshot?: number
  createdAt: number
  lines: readonly {
    productId: string
    productName: string
    saleMode: SaleMode
    quantityBase: number
    lineTotalPiasters: number
    lineCostPiasters: number
    unitCostPiasters: number
  }[]
}

export interface ReportPurchaseInput {
  currency?: Currency
  totalPiasters: number
  paidPiasters: number
  debtPiasters: number
  cashCurrency?: Currency
  cashPaidPiasters?: number
  exchangeRateSnapshot?: number
  createdAt: number
}

export interface ReportLedgerInput {
  type: string
  currency?: Currency
  amountDeltaPiasters: number
  cashCurrency?: Currency
  cashAmountPiasters?: number
  createdAt: number
}

export interface ReportExpenseInput {
  amountPiasters: number
  exchangeRateSnapshot?: number
  voidedAt?: number
  incurredAt: number
}

export interface TopProductStat {
  productId: string
  productName: string
  saleMode: SaleMode
  netQuantityBase: number
  formattedQty: string
  netRevenuePiasters: number
  netProfitPiasters: number
  netProfitUsdCents: number
  hasUncostedLines: boolean
}

export interface FinancialReportSummary {
  salesCount: number
  returnsCount: number
  grossSalesPiasters: number
  returnsTotalPiasters: number
  netSalesPiasters: number
  cogsPiasters: number
  grossProfitPiasters: number
  expensesPiasters: number
  netProfitPiasters: number
  /** Dollar equivalents, each amount converted at the exchange rate of its own day. */
  netSalesUsdCents: number
  cogsUsdCents: number
  grossProfitUsdCents: number
  expensesUsdCents: number
  netProfitUsdCents: number
  uncostedLineCount: number
  cashInPiasters: number
  cashOutPiasters: number
  netCashFlowPiasters: number
  usdCashOutCents: number
  purchasesTotalPiasters: number
  purchasesUsdCents: number
  topProducts: TopProductStat[]
}

function inPeriod(ts: number, period: ReportPeriod): boolean {
  return ts >= period.startMs && ts <= period.endMs
}

export function getPeriodBounds(
  preset: 'today' | 'week' | 'month' | 'all',
  nowMs: number,
): ReportPeriod {
  if (preset === 'all') {
    return { startMs: 0, endMs: Number.MAX_SAFE_INTEGER }
  }

  const end = new Date(nowMs)
  end.setHours(23, 59, 59, 999)

  const start = new Date(nowMs)
  start.setHours(0, 0, 0, 0)

  if (preset === 'week') {
    start.setDate(start.getDate() - 6)
  } else if (preset === 'month') {
    start.setDate(1)
  }

  return { startMs: start.getTime(), endMs: end.getTime() }
}

export function computeFinancialReport(params: {
  period: ReportPeriod
  invoices: readonly ReportInvoiceInput[]
  purchases: readonly ReportPurchaseInput[]
  customerLedger: readonly ReportLedgerInput[]
  supplierLedger: readonly ReportLedgerInput[]
  expenses: readonly ReportExpenseInput[]
  /** Today's SYP piasters per 1 USD, used when a record has no rate snapshot. */
  currentRate?: number
}): FinancialReportSummary {
  const { period, invoices, purchases, customerLedger, supplierLedger, expenses } = params
  const fallbackRate = params.currentRate && params.currentRate > 0 ? params.currentRate : 15200
  const toUsd = (piasters: number, rate?: number) =>
    scaleDivRound(piasters, 100, rate && rate > 0 ? rate : fallbackRate)

  let netSalesUsdCents = 0
  let cogsUsdCents = 0
  let expensesUsdCents = 0

  let salesCount = 0
  let returnsCount = 0
  let grossSalesPiasters = 0
  let returnsTotalPiasters = 0
  let cogsPiasters = 0
  let uncostedLineCount = 0
  let cashInPiasters = 0
  let cashOutPiasters = 0
  let usdCashOutCents = 0
  let purchasesTotalPiasters = 0
  let purchasesUsdCents = 0

  const productAgg = new Map<
    string,
    {
      productId: string
      productName: string
      saleMode: SaleMode
      netQuantityBase: number
      netRevenuePiasters: number
      netCostPiasters: number
      netProfitUsdCents: number
      hasUncostedLines: boolean
    }
  >()

  for (const inv of invoices) {
    if (!inPeriod(inv.createdAt, period)) continue
    const sign = inv.type === 'sale' ? 1 : -1
    netSalesUsdCents += sign * toUsd(inv.totalPiasters, inv.exchangeRateSnapshot)
    cogsUsdCents += sign * toUsd(inv.totalCostPiasters, inv.exchangeRateSnapshot)

    if (inv.type === 'sale') {
      salesCount += 1
      grossSalesPiasters += inv.totalPiasters
      cogsPiasters += inv.totalCostPiasters
      cashInPiasters += inv.paidPiasters
    } else {
      returnsCount += 1
      returnsTotalPiasters += inv.totalPiasters
      cogsPiasters -= inv.totalCostPiasters
      cashOutPiasters += inv.paidPiasters
    }

    // Distribute any invoice-level discount proportionally across lines so Top Products
    // revenue and profit match invoice total exactly.
    const linesSubtotal = inv.lines.reduce((s, l) => s + l.lineTotalPiasters, 0)
    const invoiceDiscount = Math.max(0, linesSubtotal - inv.totalPiasters)
    let remainingDiscount = invoiceDiscount

    for (let idx = 0; idx < inv.lines.length; idx++) {
      const line = inv.lines[idx]!
      if (inv.type === 'sale' && line.unitCostPiasters === 0) {
        uncostedLineCount += 1
      }
      let lineDiscount = 0
      if (invoiceDiscount > 0 && linesSubtotal > 0) {
        lineDiscount =
          idx === inv.lines.length - 1
            ? remainingDiscount
            : Math.min(
                remainingDiscount,
                scaleDivRound(invoiceDiscount, line.lineTotalPiasters, linesSubtotal),
              )
        remainingDiscount -= lineDiscount
      }
      const netLineTotal = line.lineTotalPiasters - lineDiscount

      const existing = productAgg.get(line.productId) ?? {
        productId: line.productId,
        productName: line.productName,
        saleMode: line.saleMode,
        netQuantityBase: 0,
        netRevenuePiasters: 0,
        netCostPiasters: 0,
        netProfitUsdCents: 0,
        hasUncostedLines: false,
      }
      existing.netQuantityBase += sign * line.quantityBase
      existing.netRevenuePiasters += sign * netLineTotal
      existing.netCostPiasters += sign * line.lineCostPiasters
      existing.netProfitUsdCents +=
        sign * toUsd(netLineTotal - line.lineCostPiasters, inv.exchangeRateSnapshot)
      if (line.unitCostPiasters === 0) {
        existing.hasUncostedLines = true
      }
      productAgg.set(line.productId, existing)
    }
  }

  for (const pur of purchases) {
    if (!inPeriod(pur.createdAt, period)) continue
    const cur = pur.currency ?? 'SYP'
    if (cur === 'USD') {
      purchasesUsdCents += pur.totalPiasters
    } else {
      purchasesTotalPiasters += pur.totalPiasters
    }

    if (pur.paidPiasters > 0) {
      const cashCur = pur.cashCurrency ?? cur
      const cashPaid = pur.cashPaidPiasters ?? pur.paidPiasters
      if (cashCur === 'USD') {
        usdCashOutCents += cashPaid
      } else {
        cashOutPiasters += cashPaid
      }
    }
  }

  for (const entry of customerLedger) {
    if (!inPeriod(entry.createdAt, period)) continue
    if (entry.type === 'payment') {
      cashInPiasters += Math.abs(entry.amountDeltaPiasters)
    }
  }

  for (const entry of supplierLedger) {
    if (!inPeriod(entry.createdAt, period)) continue
    if (entry.type === 'payment') {
      const cashCur = entry.cashCurrency ?? entry.currency ?? 'SYP'
      const cashAmt = entry.cashAmountPiasters ?? Math.abs(entry.amountDeltaPiasters)
      if (cashCur === 'USD') {
        usdCashOutCents += cashAmt
      } else {
        cashOutPiasters += cashAmt
      }
    }
  }

  let expensesPiasters = 0
  for (const exp of expenses) {
    if (exp.voidedAt) continue
    if (!inPeriod(exp.incurredAt, period)) continue
    expensesPiasters += exp.amountPiasters
    expensesUsdCents += toUsd(exp.amountPiasters, exp.exchangeRateSnapshot)
    cashOutPiasters += exp.amountPiasters
  }

  const netSalesPiasters = grossSalesPiasters - returnsTotalPiasters
  const grossProfitPiasters = netSalesPiasters - cogsPiasters
  const netProfitPiasters = grossProfitPiasters - expensesPiasters
  const grossProfitUsdCents = netSalesUsdCents - cogsUsdCents
  const netProfitUsdCents = grossProfitUsdCents - expensesUsdCents

  const topProducts: TopProductStat[] = Array.from(productAgg.values())
    .filter((p) => p.netQuantityBase > 0 || p.netRevenuePiasters > 0)
    .sort((a, b) => b.netRevenuePiasters - a.netRevenuePiasters)
    .slice(0, 10)
    .map((p) => ({
      productId: p.productId,
      productName: p.productName,
      saleMode: p.saleMode,
      netQuantityBase: p.netQuantityBase,
      formattedQty: formatQuantity(Math.max(0, p.netQuantityBase), p.saleMode),
      netRevenuePiasters: p.netRevenuePiasters,
      netProfitPiasters: p.netRevenuePiasters - p.netCostPiasters,
      netProfitUsdCents: p.netProfitUsdCents,
      hasUncostedLines: p.hasUncostedLines,
    }))

  return {
    salesCount,
    returnsCount,
    grossSalesPiasters,
    returnsTotalPiasters,
    netSalesPiasters,
    cogsPiasters,
    grossProfitPiasters,
    expensesPiasters,
    netProfitPiasters,
    netSalesUsdCents,
    cogsUsdCents,
    grossProfitUsdCents,
    expensesUsdCents,
    netProfitUsdCents,
    uncostedLineCount,
    cashInPiasters,
    cashOutPiasters,
    netCashFlowPiasters: cashInPiasters - cashOutPiasters,
    usdCashOutCents,
    purchasesTotalPiasters,
    purchasesUsdCents,
    topProducts,
  }
}
