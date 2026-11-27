import {
  convertCurrency,
  money,
  roundMoney,
  scaleMoney,
  type Currency,
  type Money,
} from './money.ts'
import { parseScaledInt, scaleDivRound } from './numbers.ts'

/**
 * Adjusts a monetary price by a signed percentage (e.g. "10", "-5", "12.5")
 * using exact integer basis-points scaling and optional rounding step in minor units.
 */
export function adjustPriceByPercent(
  price: Money,
  percentInput: string | number,
  roundStepMinor = 1,
): Money {
  const bpsDelta = parseScaledInt(percentInput, 2, {
    allowNegative: true,
    label: 'percentage',
  })
  const factorBps = 10000 + bpsDelta
  if (factorBps < 0) {
    throw new RangeError('Percentage reduction cannot exceed 100%')
  }

  const adjusted = scaleMoney(price, factorBps, 10000)
  return roundStepMinor > 1 ? roundMoney(adjusted, roundStepMinor) : adjusted
}

/**
 * Every product price is pegged to the US dollar.
 *
 * - `currency: 'USD'` → amounts are plain USD cents.
 * - `currency: 'SYP'` → amounts are SYP piasters as entered at `pegRate`
 *   (SYP piasters per 1 USD at entry time). Its true USD value is `amount / pegRate`,
 *   so when today's exchange rate changes the SYP price floats with the dollar
 *   while the originally typed SYP value stays exact (no cent rounding loss).
 */
export interface ProductPriceBasis {
  currency: Currency
  pegRate?: number
}

function basisRate(basis: ProductPriceBasis, currentRate: number): number {
  return basis.pegRate && basis.pegRate > 0 ? basis.pegRate : currentRate
}

/** Converts a stored product amount into SYP piasters at today's exchange rate. */
export function productAmountToSyp(
  amount: number,
  basis: ProductPriceBasis,
  currentRate: number,
  roundStepMinor = 1,
): Money {
  if (basis.currency === 'USD') {
    return convertCurrency(money(amount, 'USD'), 'SYP', currentRate, roundStepMinor)
  }
  const value = money(scaleDivRound(amount, currentRate, basisRate(basis, currentRate)), 'SYP')
  return roundStepMinor > 1 ? roundMoney(value, roundStepMinor) : value
}

/** Converts a stored product amount into its USD value (cents). */
export function productAmountToUsd(
  amount: number,
  basis: ProductPriceBasis,
  currentRate: number,
): Money {
  if (basis.currency === 'USD') return money(amount, 'USD')
  return money(scaleDivRound(amount, 100, basisRate(basis, currentRate)), 'USD')
}

/** Converts a money value (SYP at today's rate, or USD) into the product's stored units. */
export function moneyToProductAmount(
  value: Money,
  basis: ProductPriceBasis,
  currentRate: number,
): number {
  if (basis.currency === 'USD') {
    return convertCurrency(value, 'USD', currentRate).amount
  }
  const r0 = basisRate(basis, currentRate)
  return value.currency === 'SYP'
    ? scaleDivRound(value.amount, r0, currentRate)
    : scaleDivRound(value.amount, r0, 100)
}

/**
 * Resolves the effective SYP sale price for a product at today's exchange rate.
 * Kept for backwards compatibility; prefer `productAmountToSyp`.
 */
export function resolveProductSypPrice(
  priceMinorUnits: number,
  currency: Currency,
  sypPiastersPerUsd: number,
  roundStepMinor = 100,
  pegRate?: number,
): Money {
  return productAmountToSyp(
    priceMinorUnits,
    { currency, pegRate },
    sypPiastersPerUsd,
    roundStepMinor,
  )
}

