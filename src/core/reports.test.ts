import { describe, expect, it } from 'vitest'
import { computeFinancialReport, getPeriodBounds } from './reports.ts'

describe('financial reports', () => {
  it('computes net sales, COGS, expenses, net profit, cash flow, and top products', () => {
    const now = new Date('2026-11-23T12:00:00Z').getTime()
    const period = getPeriodBounds('today', now)

    const report = computeFinancialReport({
      period,
      invoices: [
        {
          type: 'sale',
          totalPiasters: 90000, // 900 SYP
          paidPiasters: 50000, // 500 cash, 400 credit
          debtPiasters: 40000,
          totalCostPiasters: 70000, // 700 cost => 200 gross profit
          createdAt: now,
          lines: [
            {
              productId: 'p1',
              productName: 'زيت',
              saleMode: 'piece',
              quantityBase: 2,
              lineTotalPiasters: 90000,
              lineCostPiasters: 70000,
              unitCostPiasters: 35000,
            },
          ],
        },
        {
          type: 'return',
          totalPiasters: 45000,
          paidPiasters: 45000,
          debtPiasters: 0,
          totalCostPiasters: 35000,
          createdAt: now,
          lines: [
            {
              productId: 'p1',
              productName: 'زيت',
              saleMode: 'piece',
              quantityBase: 1,
              lineTotalPiasters: 45000,
              lineCostPiasters: 35000,
              unitCostPiasters: 35000,
            },
          ],
        },
      ],
      purchases: [
        {
          totalPiasters: 100000,
          paidPiasters: 30000,
          debtPiasters: 70000,
          createdAt: now,
        },
      ],
      customerLedger: [
        {
          type: 'payment',
          amountDeltaPiasters: -20000,
          createdAt: now,
        },
      ],
      supplierLedger: [
        {
          type: 'payment',
          amountDeltaPiasters: -10000,
          createdAt: now,
        },
      ],
      expenses: [
        {
          amountPiasters: 5000,
          incurredAt: now,
        },
      ],
    })

    expect(report.salesCount).toBe(1)
    expect(report.returnsCount).toBe(1)
    expect(report.netSalesPiasters).toBe(45000)
    expect(report.cogsPiasters).toBe(35000)
    expect(report.grossProfitPiasters).toBe(10000)
    expect(report.expensesPiasters).toBe(5000)
    expect(report.netProfitPiasters).toBe(5000)

    // Cash in: 50000 (sale paid) + 20000 (debt collection) = 70000
    expect(report.cashInPiasters).toBe(70000)
    // Cash out: 45000 (return refund) + 30000 (purchase paid) + 10000 (supplier pay) + 5000 (expense) = 90000
    expect(report.cashOutPiasters).toBe(90000)
    expect(report.netCashFlowPiasters).toBe(-20000)

    expect(report.topProducts).toHaveLength(1)
    expect(report.topProducts[0]).toMatchObject({
      productId: 'p1',
      netQuantityBase: 1,
      formattedQty: '1 قطعة',
      netRevenuePiasters: 45000,
      netProfitPiasters: 10000,
    })
  })

  it('tracks USD purchases and SYP-settled USD supplier payments separately', () => {
    const now = new Date('2026-11-23T12:00:00Z').getTime()
    const period = getPeriodBounds('today', now)

    const report = computeFinancialReport({
      period,
      invoices: [],
      purchases: [
        {
          currency: 'USD',
          totalPiasters: 10000, // $100
          paidPiasters: 4000, // $40 paid in USD cash
          debtPiasters: 6000, // $60 owed
          createdAt: now,
        },
      ],
      customerLedger: [],
      supplierLedger: [
        {
          type: 'payment',
          currency: 'USD',
          amountDeltaPiasters: -2000, // reduces $20 debt
          cashCurrency: 'SYP',
          cashAmountPiasters: 304000, // paid 3,040 SYP (at 152)
          createdAt: now,
        },
      ],
      expenses: [],
    })

    expect(report.purchasesUsdCents).toBe(10000)
    expect(report.usdCashOutCents).toBe(4000)
    expect(report.cashOutPiasters).toBe(304000)
  })

  it('computes dollar profit using each invoice exchange rate snapshot', () => {
    const now = new Date('2026-11-23T12:00:00Z').getTime()
    const period = getPeriodBounds('today', now)
    const line = (total: number, cost: number) => ({
      productId: 'p1',
      productName: 'شاي',
      saleMode: 'piece' as const,
      quantityBase: 1,
      lineTotalPiasters: total,
      lineCostPiasters: cost,
      unitCostPiasters: cost,
    })

    const report = computeFinancialReport({
      period,
      currentRate: 16000,
      invoices: [
        {
          // 152 SYP sale, 76 SYP cost at 152 => $0.50 profit
          type: 'sale',
          totalPiasters: 15200,
          paidPiasters: 15200,
          debtPiasters: 0,
          totalCostPiasters: 7600,
          exchangeRateSnapshot: 15200,
          createdAt: now,
          lines: [line(15200, 7600)],
        },
        {
          // 160 SYP sale, 80 SYP cost at 160 => $0.50 profit
          type: 'sale',
          totalPiasters: 16000,
          paidPiasters: 16000,
          debtPiasters: 0,
          totalCostPiasters: 8000,
          exchangeRateSnapshot: 16000,
          createdAt: now,
          lines: [line(16000, 8000)],
        },
      ],
      purchases: [],
      customerLedger: [],
      supplierLedger: [],
      expenses: [{ amountPiasters: 1520, exchangeRateSnapshot: 15200, incurredAt: now }],
    })

    expect(report.netSalesUsdCents).toBe(200)
    expect(report.grossProfitUsdCents).toBe(100)
    expect(report.expensesUsdCents).toBe(10)
    expect(report.netProfitUsdCents).toBe(90)
    expect(report.topProducts[0]?.netProfitUsdCents).toBe(100)
  })

  it('allocates invoice-level discounts proportionally to top products and excludes voided expenses', () => {
    const now = new Date('2026-11-25T12:00:00Z').getTime()
    const period = getPeriodBounds('today', now)

    const report = computeFinancialReport({
      period,
      currentRate: 15000,
      invoices: [
        {
          type: 'sale',
          // 1000 SYP subtotal - 100 SYP discount = 900 SYP total
          totalPiasters: 90000,
          paidPiasters: 90000,
          debtPiasters: 0,
          totalCostPiasters: 60000,
          exchangeRateSnapshot: 15000,
          createdAt: now,
          lines: [
            {
              productId: 'p1',
              productName: 'زيت',
              saleMode: 'piece',
              quantityBase: 1,
              lineTotalPiasters: 60000, // 60% => 60 SYP discount => 540 net
              lineCostPiasters: 40000,
              unitCostPiasters: 40000,
            },
            {
              productId: 'p2',
              productName: 'سكر',
              saleMode: 'piece',
              quantityBase: 1,
              lineTotalPiasters: 40000, // 40% => 40 SYP discount => 360 net
              lineCostPiasters: 20000,
              unitCostPiasters: 20000,
            },
          ],
        },
      ],
      purchases: [],
      customerLedger: [],
      supplierLedger: [],
      expenses: [
        { amountPiasters: 5000, incurredAt: now },
        { amountPiasters: 20000, incurredAt: now, voidedAt: now + 1000 },
      ],
    })

    expect(report.expensesPiasters).toBe(5000)
    const p1 = report.topProducts.find((p) => p.productId === 'p1')
    const p2 = report.topProducts.find((p) => p.productId === 'p2')
    expect(p1?.netRevenuePiasters).toBe(54000)
    expect(p1?.netProfitPiasters).toBe(14000)
    expect(p2?.netRevenuePiasters).toBe(36000)
    expect(p2?.netProfitPiasters).toBe(16000)
    expect((p1?.netProfitPiasters ?? 0) + (p2?.netProfitPiasters ?? 0)).toBe(
      report.grossProfitPiasters,
    )
  })
})

