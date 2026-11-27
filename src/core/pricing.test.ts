import { describe, expect, it } from 'vitest'
import { money } from './money.ts'
import {
  adjustPriceByPercent,
  moneyToProductAmount,
  productAmountToSyp,
  productAmountToUsd,
  resolveProductSypPrice,
} from './pricing.ts'

describe('pricing helpers', () => {
  it('adjusts prices by percentage and applies rounding step cleanly', () => {
    // 450 SYP + 10% = 495 SYP
    expect(adjustPriceByPercent(money(45000), 10)).toEqual(money(49500))
    // 120 SYP + 12.5% = 135 SYP
    expect(adjustPriceByPercent(money(12000), '12.5')).toEqual(money(13500))
    // 123 SYP + 10% = 135.3 SYP -> rounded to nearest 5 SYP (500 piasters) = 135 SYP
    expect(adjustPriceByPercent(money(12300), 10, 500)).toEqual(money(13500))
    // -20%
    expect(adjustPriceByPercent(money(10000), -20)).toEqual(money(8000))
  })

  it('rejects percentage drop exceeding 100%', () => {
    expect(() => adjustPriceByPercent(money(10000), -110)).toThrow(RangeError)
  })

  it('resolves USD prices to SYP using exchange rate and rounding step', () => {
    // 2.50 USD * 125 SYP/USD = 312.50 SYP -> rounded to nearest 5 SYP = 315 SYP
    expect(resolveProductSypPrice(250, 'USD', 12500, 500)).toEqual(money(31500, 'SYP'))
  })

  it('pegs SYP-entered prices to the dollar so they float with the exchange rate', () => {
    // Entered 25 SYP when 1$ = 152 SYP
    const basis = { currency: 'SYP' as const, pegRate: 15200 }
    // Same rate -> exact entered value (no cent rounding loss)
    expect(productAmountToSyp(2500, basis, 15200)).toEqual(money(2500, 'SYP'))
    // Rate rises to 160 -> 25 * 160 / 152 = 26.3157 SYP -> 26.32
    expect(productAmountToSyp(2500, basis, 16000)).toEqual(money(2632, 'SYP'))
    // Rounded to nearest 1 SYP
    expect(productAmountToSyp(2500, basis, 16000, 100)).toEqual(money(2600, 'SYP'))
    // USD value = 25 / 152 = 0.1644 $ -> 16 cents
    expect(productAmountToUsd(2500, basis, 16000)).toEqual(money(16, 'USD'))
  })

  it('converts incoming money into product stored units', () => {
    const sypBasis = { currency: 'SYP' as const, pegRate: 15200 }
    // 1 USD into a product pegged at 152 -> 152 SYP in peg units
    expect(moneyToProductAmount(money(100, 'USD'), sypBasis, 16000)).toBe(15200)
    // 160 SYP today (rate 160) = 1$ -> 152 SYP in peg units
    expect(moneyToProductAmount(money(16000, 'SYP'), sypBasis, 16000)).toBe(15200)
    // USD product: 152 SYP today at 152 -> 100 cents
    expect(moneyToProductAmount(money(15200, 'SYP'), { currency: 'USD' }, 15200)).toBe(100)
  })
})

