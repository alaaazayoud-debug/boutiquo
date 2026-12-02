import { money, multiplyMoney, scaleMoney, type Money } from './money.ts'
import { assertSafeInt, parseScaledInt, scaleDivRound } from './numbers.ts'

export type SaleMode = 'piece' | 'weight'

export const GRAMS_PER_KG = 1000

/**
 * Converts kilograms (e.g. "3.5" or 0.25) into integer grams without float drift.
 */
export function kgToGrams(kg: string | number, options: { allowNegative?: boolean } = {}): number {
  return parseScaledInt(kg, 3, {
    allowNegative: options.allowNegative ?? true,
    label: 'weight (kg)',
  })
}

export function gramsToKg(grams: number): number {
  assertSafeInt(grams, 'grams')
  return grams / GRAMS_PER_KG
}

export function formatWeight(grams: number): string {
  assertSafeInt(grams, 'grams')
  const sign = grams < 0 ? '-' : ''
  const absGrams = Math.abs(grams)

  if (absGrams < GRAMS_PER_KG) {
    return `${sign}${absGrams} غ`
  }

  const wholeKg = Math.floor(absGrams / GRAMS_PER_KG)
  const remGrams = absGrams % GRAMS_PER_KG
  if (remGrams === 0) {
    return `${sign}${wholeKg} كغ`
  }

  const decimal = String(remGrams).padStart(3, '0').replace(/0+$/, '')
  return `${sign}${wholeKg}.${decimal} كغ`
}

export function formatQuantity(quantityBase: number, saleMode: SaleMode): string {
  assertSafeInt(quantityBase, 'quantityBase')
  return saleMode === 'weight' ? formatWeight(quantityBase) : `${quantityBase} قطعة`
}

/**
 * Calculates the price for a given weight in grams given the price per kilogram.
 */
export function calculateWeightPrice(pricePerKg: Money, grams: number): Money {
  assertSafeInt(grams, 'grams')
  if (grams < 0) {
    throw new RangeError(`grams cannot be negative, received: ${grams}`)
  }
  return scaleMoney(pricePerKg, grams, GRAMS_PER_KG)
}

/**
 * Calculates integer grams for a target money amount ("البيع بالقيمة", e.g. 50 SYP worth of spices).
 */
export function gramsForValue(targetAmount: Money, pricePerKg: Money): number {
  if (targetAmount.currency !== pricePerKg.currency) {
    throw new Error(`Currency mismatch: ${targetAmount.currency} vs ${pricePerKg.currency}`)
  }
  assertSafeInt(targetAmount.amount, 'targetAmount.amount')
  assertSafeInt(pricePerKg.amount, 'pricePerKg.amount')

  if (targetAmount.amount < 0) {
    throw new RangeError('targetAmount cannot be negative')
  }
  if (pricePerKg.amount <= 0) {
    throw new RangeError('pricePerKg must be positive')
  }

  return scaleDivRound(targetAmount.amount, GRAMS_PER_KG, pricePerKg.amount)
}

/**
 * Calculates total line price from base quantity (pieces for 'piece', grams for 'weight').
 */
export function calculateLineTotal(
  unitPrice: Money,
  saleMode: SaleMode,
  quantityBase: number,
): Money {
  assertSafeInt(quantityBase, 'quantityBase')
  if (quantityBase < 0) {
    throw new RangeError(`quantityBase cannot be negative, received: ${quantityBase}`)
  }
  if (quantityBase === 0) {
    return money(0, unitPrice.currency)
  }
  return saleMode === 'weight'
    ? calculateWeightPrice(unitPrice, quantityBase)
    : multiplyMoney(unitPrice, quantityBase)
}

/**
 * Calculates line total using millis precision (1/1000 major unit = 1/10 minor unit).
 * Avoids rounding errors on large quantities when the unit cost has 3 decimal places.
 */
export function calculateLineTotalMillis(
  unitCostMillis: number,
  currency: import('./money.ts').Currency,
  saleMode: SaleMode,
  quantityBase: number,
): Money {
  assertSafeInt(unitCostMillis, 'unitCostMillis')
  assertSafeInt(quantityBase, 'quantityBase')
  if (quantityBase < 0) {
    throw new RangeError(`quantityBase cannot be negative, received: ${quantityBase}`)
  }
  if (quantityBase === 0) {
    return money(0, currency)
  }

  if (saleMode === 'weight') {
    const piasters = scaleDivRound(quantityBase, unitCostMillis, 10000)
    return money(piasters, currency)
  }
  const piasters = scaleDivRound(quantityBase, unitCostMillis, 10)
  return money(piasters, currency)
}

