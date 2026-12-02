import { describe, expect, it } from 'vitest'
import {
  addMoney,
  convertCurrency,
  formatMoney,
  fromMajorUnits,
  money,
  multiplyMoney,
  parseMajorUnitsMillis,
  roundMoney,
  scaleMoney,
  subtractMoney,
  sumMoney,
  toMajorUnits,
} from './money.ts'

describe('money', () => {
  it('rejects non-integer amounts to prevent floating-point drift', () => {
    expect(() => money(12.5)).toThrow(RangeError)
    expect(() => money(Number.NaN)).toThrow(RangeError)
  })

  it('parses major units accurately without IEEE-754 drift', () => {
    expect(fromMajorUnits('12500.50')).toEqual({ amount: 1250050, currency: 'SYP' })
    expect(fromMajorUnits('19.99', 'USD')).toEqual({ amount: 1999, currency: 'USD' })
    expect(fromMajorUnits('450')).toEqual({ amount: 45000, currency: 'SYP' })
    expect(fromMajorUnits('١٬٢٥٠٫٥')).toEqual({ amount: 125050, currency: 'SYP' })
    expect(fromMajorUnits(1.005)).toEqual({ amount: 101, currency: 'SYP' })
    expect(toMajorUnits(money(1250050))).toBe(12500.5)
    expect(parseMajorUnitsMillis('0.125', 'USD')).toEqual({ millis: 125, currency: 'USD' })
    expect(parseMajorUnitsMillis('12500.505', 'SYP')).toEqual({
      millis: 12500505,
      currency: 'SYP',
    })
  })

  it('adds, subtracts, sums, and multiplies safely', () => {
    const a = money(45000)
    const b = money(12550)
    expect(addMoney(a, b)).toEqual(money(57550))
    expect(subtractMoney(a, b)).toEqual(money(32450))
    expect(sumMoney([a, b, money(450)])).toEqual(money(58000))
    expect(multiplyMoney(a, 3)).toEqual(money(135000))
    expect(scaleMoney(money(10000), 1, 3)).toEqual(money(3333))
    expect(scaleMoney(money(10000), 2, 3)).toEqual(money(6667))
  })

  it('rejects mismatched currencies', () => {
    expect(() => addMoney(money(100, 'SYP'), money(100, 'USD'))).toThrow()
    expect(() => subtractMoney(money(100, 'SYP'), money(100, 'USD'))).toThrow()
  })

  it('rounds to configurable step in minor units', () => {
    // 500 piasters = 5 SYP step
    expect(roundMoney(money(12340), 500)).toEqual(money(12500))
    expect(roundMoney(money(12240), 500)).toEqual(money(12000))
    // 100 piasters = 1 SYP step
    expect(roundMoney(money(12550), 100)).toEqual(money(12600))
  })

  it('converts between USD and SYP cleanly', () => {
    // 1 USD = 120 New SYP (12000 piasters)
    expect(convertCurrency(money(250, 'USD'), 'SYP', 12000)).toEqual(money(30000, 'SYP'))
    expect(convertCurrency(money(30000, 'SYP'), 'USD', 12000)).toEqual(money(250, 'USD'))
  })

  it('formats SYP and USD clearly', () => {
    expect(formatMoney(money(1250050))).toBe('12,500.50 ل.س')
    expect(formatMoney(money(45000))).toBe('450 ل.س')
    expect(formatMoney(money(45000), { decimals: 'always' })).toBe('450.00 ل.س')
    expect(formatMoney(money(1250005))).toBe('12,500.05 ل.س')
    expect(formatMoney(money(-5000))).toBe('-50 ل.س')
    expect(formatMoney(money(1250, 'USD'))).toBe('12.50 $')
  })
})

