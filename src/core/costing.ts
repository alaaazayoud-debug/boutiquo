import { money } from './money.ts'
import { assertSafeInt, scaleDivRound } from './numbers.ts'
import { calculateLineTotal, GRAMS_PER_KG, type SaleMode } from './quantity.ts'

export interface WeightedCostInput {
  saleMode: SaleMode
  /** Current stock in base units (pieces or grams). Can be 0 or negative if oversold prior to purchase entry. */
  currentStockBase: number
  /** Current unit cost in SYP piasters (per piece or per kg). */
  currentUnitCostPiasters: number
  /** Incoming purchased quantity in base units (pieces or grams). Must be > 0. */
  purchasedQtyBase: number
  /** Incoming unit cost in SYP piasters (per piece or per kg). Must be >= 0. */
  purchaseUnitCostPiasters: number
}

/**
 * Computes the new weighted-average unit cost in SYP piasters (per piece or per kg).
 * When prior stock is <= 0 or had no recorded cost (0), adopts the new purchase cost directly.
 */
export function calculateWeightedAverageCost(input: WeightedCostInput): number {
  assertSafeInt(input.currentStockBase, 'currentStockBase')
  assertSafeInt(input.currentUnitCostPiasters, 'currentUnitCostPiasters')
  assertSafeInt(input.purchasedQtyBase, 'purchasedQtyBase')
  assertSafeInt(input.purchaseUnitCostPiasters, 'purchaseUnitCostPiasters')

  if (input.purchasedQtyBase <= 0) {
    throw new RangeError('purchasedQtyBase must be positive')
  }
  if (input.currentUnitCostPiasters < 0 || input.purchaseUnitCostPiasters < 0) {
    throw new RangeError('Unit costs cannot be negative')
  }

  if (input.currentStockBase <= 0 || input.currentUnitCostPiasters === 0) {
    return input.purchaseUnitCostPiasters
  }

  const existingValue = calculateLineTotal(
    money(input.currentUnitCostPiasters, 'SYP'),
    input.saleMode,
    input.currentStockBase,
  ).amount
  const incomingValue = calculateLineTotal(
    money(input.purchaseUnitCostPiasters, 'SYP'),
    input.saleMode,
    input.purchasedQtyBase,
  ).amount

  const totalValue = existingValue + incomingValue
  const totalQtyBase = input.currentStockBase + input.purchasedQtyBase

  return input.saleMode === 'weight'
    ? scaleDivRound(totalValue, GRAMS_PER_KG, totalQtyBase)
    : scaleDivRound(totalValue, 1, totalQtyBase)
}

export function formatPurchaseNumber(sequence: number): string {
  assertSafeInt(sequence, 'sequence')
  return `PUR-${String(sequence).padStart(4, '0')}`
}

