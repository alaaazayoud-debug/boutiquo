import { describe, expect, it } from 'vitest'
import { calculateWeightedAverageCost, formatPurchaseNumber } from './costing.ts'

describe('weighted average costing', () => {
  it('computes weighted average cost for piece items', () => {
    // 10 pieces at 400 SYP (40000) + 10 pieces at 500 SYP (50000) => 450 SYP (45000)
    expect(
      calculateWeightedAverageCost({
        saleMode: 'piece',
        currentStockBase: 10,
        currentUnitCostPiasters: 40000,
        purchasedQtyBase: 10,
        purchaseUnitCostPiasters: 50000,
      }),
    ).toBe(45000)
  })

  it('computes weighted average cost per kg for weight items', () => {
    // 2 kg (2000g) at 100 SYP/kg + 1 kg (1000g) at 130 SYP/kg => 110 SYP/kg (11000)
    expect(
      calculateWeightedAverageCost({
        saleMode: 'weight',
        currentStockBase: 2000,
        currentUnitCostPiasters: 10000,
        purchasedQtyBase: 1000,
        purchaseUnitCostPiasters: 13000,
      }),
    ).toBe(11000)
  })

  it('adopts purchase cost directly when prior stock is zero/negative or uncosted', () => {
    expect(
      calculateWeightedAverageCost({
        saleMode: 'piece',
        currentStockBase: 0,
        currentUnitCostPiasters: 40000,
        purchasedQtyBase: 5,
        purchaseUnitCostPiasters: 52000,
      }),
    ).toBe(52000)

    expect(
      calculateWeightedAverageCost({
        saleMode: 'piece',
        currentStockBase: -2,
        currentUnitCostPiasters: 40000,
        purchasedQtyBase: 10,
        purchaseUnitCostPiasters: 52000,
      }),
    ).toBe(52000)

    expect(
      calculateWeightedAverageCost({
        saleMode: 'piece',
        currentStockBase: 10,
        currentUnitCostPiasters: 0,
        purchasedQtyBase: 10,
        purchaseUnitCostPiasters: 52000,
      }),
    ).toBe(52000)
  })

  it('formats purchase numbers cleanly', () => {
    expect(formatPurchaseNumber(7)).toBe('PUR-0007')
  })
})

