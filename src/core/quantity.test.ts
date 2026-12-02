import { describe, expect, it } from 'vitest'
import { money } from './money.ts'
import {
  calculateLineTotal,
  calculateLineTotalMillis,
  calculateWeightPrice,
  formatQuantity,
  formatWeight,
  gramsForValue,
  gramsToKg,
  kgToGrams,
} from './quantity.ts'

describe('quantity & weight', () => {
  it('converts between kg and integer grams cleanly', () => {
    expect(kgToGrams('3.5')).toBe(3500)
    expect(kgToGrams('٠٫٢٥')).toBe(250)
    expect(kgToGrams(1.255)).toBe(1255)
    expect(gramsToKg(3500)).toBe(3.5)
  })

  it('formats weights and piece quantities in Arabic', () => {
    expect(formatWeight(250)).toBe('250 غ')
    expect(formatWeight(1000)).toBe('1 كغ')
    expect(formatWeight(3500)).toBe('3.5 كغ')
    expect(formatWeight(1250)).toBe('1.25 كغ')
    expect(formatQuantity(4, 'piece')).toBe('4 قطعة')
    expect(formatQuantity(750, 'weight')).toBe('750 غ')
  })

  it('calculates exact price for weight', () => {
    // 120 SYP/kg (12000 piasters/kg) * 250g = 30 SYP (3000 piasters)
    expect(calculateWeightPrice(money(12000), 250)).toEqual(money(3000))
    // 100 SYP/kg * 333g = 33.30 SYP (3330 piasters)
    expect(calculateWeightPrice(money(10000), 333)).toEqual(money(3330))
  })

  it('calculates grams for sale-by-value (البيع بالقيمة)', () => {
    // 200 SYP/kg -> 50 SYP gives 250g
    expect(gramsForValue(money(5000), money(20000))).toBe(250)
    // 120 SYP/kg -> 50 SYP gives 416.666... -> 417g
    expect(gramsForValue(money(5000), money(12000))).toBe(417)
  })

  it('computes line totals uniformly for piece and weight modes', () => {
    expect(calculateLineTotal(money(45000), 'piece', 3)).toEqual(money(135000))
    expect(calculateLineTotal(money(12000), 'weight', 1500)).toEqual(money(18000))
    expect(calculateLineTotal(money(45000), 'piece', 0)).toEqual(money(0))
  })

  it('computes 3-decimal millis line totals accurately for large quantities', () => {
    expect(calculateLineTotalMillis(125, 'USD', 'piece', 10000)).toEqual(money(125000, 'USD'))
    expect(calculateLineTotalMillis(1255, 'USD', 'weight', 2000)).toEqual(money(251, 'USD'))
  })
})

