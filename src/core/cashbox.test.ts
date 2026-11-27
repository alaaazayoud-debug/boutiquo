import { describe, expect, it } from 'vitest'
import { computeCashBoxSummary } from './cashbox.ts'
import { getPeriodBounds } from './reports.ts'

describe('cash box ledger', () => {
  it('tracks SYP drawer balance across sales, USD purchases paid in SYP, supplier settlements, expenses, and manual movements', () => {
    const t0 = new Date('2026-11-25T08:00:00Z').getTime()
    const period = getPeriodBounds('today', t0)

    const summary = computeCashBoxSummary({
      period,
      currentRate: 15500, // 1$ = 155 SYP
      cashMovements: [
        {
          id: 'm1',
          type: 'opening',
          amountDeltaPiasters: 500000, // 5,000 SYP opening float
          exchangeRateSnapshot: 15500,
          createdAt: t0,
        },
        {
          id: 'm2',
          type: 'withdrawal',
          amountDeltaPiasters: -100000, // -1,000 SYP owner draw
          exchangeRateSnapshot: 15500,
          note: 'مصروف بيت',
          createdAt: t0 + 5000,
        },
      ],
      invoices: [
        {
          id: 'i1',
          invoiceNumber: 'INV-0001',
          type: 'sale',
          paidPiasters: 2000000, // +20,000 SYP cash sale
          exchangeRateSnapshot: 15500,
          createdAt: t0 + 1000,
        },
      ],
      purchases: [
        {
          // Supplier gave $100 invoice; shop paid 15,500 SYP from drawer at 155
          id: 'p1',
          purchaseNumber: 'PUR-0001',
          supplierName: 'تاجر الجملة',
          currency: 'USD',
          paidPiasters: 10000, // $100
          cashCurrency: 'SYP',
          cashPaidPiasters: 1550000, // -15,500 SYP out of drawer
          cashExchangeRateUsed: 15500,
          exchangeRateSnapshot: 15500,
          createdAt: t0 + 2000,
        },
      ],
      customerLedger: [
        {
          id: 'c1',
          customerId: 'cust1',
          type: 'payment',
          amountDeltaPiasters: -150000, // +1,500 SYP collected
          createdAt: t0 + 3000,
        },
      ],
      supplierLedger: [
        {
          id: 's1',
          supplierId: 'sup1',
          type: 'payment',
          currency: 'USD',
          amountDeltaPiasters: -2000, // $20 debt settled
          cashCurrency: 'SYP',
          cashAmountPiasters: 310000, // -3,100 SYP paid
          exchangeRateUsed: 15500,
          createdAt: t0 + 4000,
        },
      ],
      expenses: [
        {
          id: 'e1',
          title: 'كهرباء',
          category: 'كهرباء وماء',
          amountPiasters: 40000, // -400 SYP
          exchangeRateSnapshot: 15500,
          incurredAt: t0 + 4500,
        },
      ],
      customerNames: new Map([['cust1', 'أبو رامي']]),
      supplierNames: new Map([['sup1', 'شركة النور']]),
    })

    // Expected drawer:
    // 5000 + 20000 - 15500 + 1500 - 3100 - 400 - 1000 = 6,500 SYP (650000 piasters)
    expect(summary.currentBalancePiasters).toBe(650000)
    // 6500 / 155 = 41.9354... => $41.94 (4194 cents)
    expect(summary.currentBalanceUsdCents).toBe(4194)
    expect(summary.hasOpeningBalance).toBe(true)

    // Period in (excluding opening): 20000 + 1500 = 21,500 SYP
    expect(summary.periodInPiasters).toBe(2150000)
    // Period out: 15500 + 3100 + 400 + 1000 = 20,000 SYP
    expect(summary.periodOutPiasters).toBe(2000000)
    expect(summary.periodNetPiasters).toBe(150000)
    expect(summary.periodExternalUsdOutCents).toBe(0)

    // Entries sorted newest first; top entry balanceAfter should equal current balance
    expect(summary.entries[0]?.balanceAfterPiasters).toBe(650000)
    expect(summary.entries[0]?.category).toBe('withdrawal')
    // Purchase entry mentions the $100 invoice & rate
    const purchaseEntry = summary.entries.find((e) => e.category === 'purchase')
    expect(purchaseEntry?.amountDeltaPiasters).toBe(-1550000)
    expect(purchaseEntry?.subtitle).toContain('100 $')
  })

  it('computes daily cash count adjustments and keeps external physical USD separate', () => {
    const t0 = new Date('2026-11-25T10:00:00Z').getTime()
    const period = getPeriodBounds('today', t0)

    const summary = computeCashBoxSummary({
      period,
      currentRate: 15500,
      invoices: [
        {
          id: 'i1',
          invoiceNumber: 'INV-0002',
          type: 'sale',
          paidPiasters: 100000, // 1,000 SYP
          exchangeRateSnapshot: 15500,
          createdAt: t0,
        },
      ],
      purchases: [
        {
          id: 'p1',
          purchaseNumber: 'PUR-0002',
          supplierName: 'مورد',
          currency: 'USD',
          paidPiasters: 5000, // $50 paid in physical USD outside SYP drawer
          cashCurrency: 'USD',
          cashPaidPiasters: 5000,
          createdAt: t0 + 1000,
        },
      ],
      customerLedger: [],
      supplierLedger: [],
      expenses: [],
      cashMovements: [
        {
          id: 'adj1',
          type: 'adjustment',
          expectedPiasters: 100000,
          actualPiasters: 95000,
          amountDeltaPiasters: -5000, // -50 SYP shortage
          exchangeRateSnapshot: 15500,
          createdAt: t0 + 2000,
        },
      ],
    })

    expect(summary.currentBalancePiasters).toBe(95000)
    expect(summary.periodExternalUsdOutCents).toBe(5000)
    expect(summary.lastCountAt).toBe(t0 + 2000)
    expect(summary.entries[0]?.title).toContain('عجز')
  })
})
