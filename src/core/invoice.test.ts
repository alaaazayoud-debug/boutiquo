import { describe, expect, it } from 'vitest'
import {
  buildInvoiceLine,
  calculateInvoiceTotals,
  formatInvoiceNumber,
  formatReceiptText,
  getReturnableLines,
} from './invoice.ts'

describe('invoice calculations & returns', () => {
  it('builds piece, weight, and value lines accurately', () => {
    const pieceLine = buildInvoiceLine({
      productId: 'p1',
      productName: 'زيت',
      saleMode: 'piece',
      entryMode: 'piece',
      unitPriceSypPiasters: 45000,
      unitCostSypPiasters: 40000,
      quantityBase: 2,
    })
    expect(pieceLine.lineTotalPiasters).toBe(90000)
    expect(pieceLine.lineCostPiasters).toBe(80000)

    const weightLine = buildInvoiceLine({
      productId: 'p2',
      productName: 'كمون',
      saleMode: 'weight',
      entryMode: 'weight',
      unitPriceSypPiasters: 12000,
      unitCostSypPiasters: 9000,
      quantityBase: 250,
    })
    expect(weightLine.lineTotalPiasters).toBe(3000)
    expect(weightLine.lineCostPiasters).toBe(2250)

    // Sale by value: 50 SYP of 120 SYP/kg spices -> 417g and exact 50 SYP line total
    const valueLine = buildInvoiceLine({
      productId: 'p2',
      productName: 'كمون',
      saleMode: 'weight',
      entryMode: 'value',
      unitPriceSypPiasters: 12000,
      unitCostSypPiasters: 9000,
      targetAmountPiasters: 5000,
    })
    expect(valueLine.quantityBase).toBe(417)
    expect(valueLine.lineTotalPiasters).toBe(5000)
  })

  it('computes invoice totals and rejects invalid discount', () => {
    const l1 = buildInvoiceLine({
      productId: 'p1',
      productName: 'زيت',
      saleMode: 'piece',
      entryMode: 'piece',
      unitPriceSypPiasters: 45000,
      unitCostSypPiasters: 40000,
      quantityBase: 2,
    })

    expect(calculateInvoiceTotals([l1], 5000)).toEqual({
      subtotalPiasters: 90000,
      discountPiasters: 5000,
      totalPiasters: 85000,
      totalCostPiasters: 80000,
    })

    expect(() => calculateInvoiceTotals([l1], 95000)).toThrow(RangeError)
  })

  it('tracks remaining returnable quantities across partial returns', () => {
    const originalLine = buildInvoiceLine({
      productId: 'p1',
      productName: 'زيت',
      saleMode: 'piece',
      entryMode: 'piece',
      unitPriceSypPiasters: 45000,
      unitCostSypPiasters: 40000,
      quantityBase: 5,
    })

    const partialReturnLine = {
      ...originalLine,
      lineId: 'ret-l1',
      sourceLineId: originalLine.lineId,
      quantityBase: 2,
      lineTotalPiasters: 90000,
      lineCostPiasters: 80000,
    }

    const returnable = getReturnableLines([originalLine], [{ lines: [partialReturnLine] }])
    expect(returnable[0]?.alreadyReturnedBase).toBe(2)
    expect(returnable[0]?.remainingBase).toBe(3)
  })

  it('formats invoice numbers and shareable Arabic receipt text', () => {
    expect(formatInvoiceNumber('sale', 14)).toBe('INV-0014')
    expect(formatInvoiceNumber('return', 3)).toBe('RET-0003')

    const l1 = buildInvoiceLine({
      productId: 'p1',
      productName: 'زيت',
      saleMode: 'piece',
      entryMode: 'piece',
      unitPriceSypPiasters: 45000,
      unitCostSypPiasters: 40000,
      quantityBase: 1,
    })
    const text = formatReceiptText({
      shopName: 'متجر البركة',
      invoiceNumber: 'INV-0001',
      type: 'sale',
      createdAt: 1700000000000,
      paymentType: 'cash',
      lines: [l1],
      subtotalPiasters: 45000,
      discountPiasters: 0,
      totalPiasters: 45000,
      paidPiasters: 45000,
      debtPiasters: 0,
    })

    expect(text).toContain('متجر البركة')
    expect(text).toContain('INV-0001')
    expect(text).toContain('450 ل.س')
  })
})

