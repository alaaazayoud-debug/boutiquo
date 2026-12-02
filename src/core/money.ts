import { assertSafeInt, parseScaledInt, scaleDivRound } from './numbers.ts'

export type Currency = 'SYP' | 'USD'

/** Money represented strictly as an integer in minor units (piasters for SYP, cents for USD). */
export interface Money {
  readonly amount: number
  readonly currency: Currency
}

export const CURRENCY_SYMBOLS: Record<Currency, string> = {
  SYP: 'ل.س',
  USD: '$',
}

export const MINOR_UNITS_PER_MAJOR = 100

function assertSameCurrency(a: Money, b: Money): void {
  if (a.currency !== b.currency) {
    throw new Error(`Currency mismatch: ${a.currency} vs ${b.currency}`)
  }
}

export function money(minorUnits: number, currency: Currency = 'SYP'): Money {
  return {
    amount: assertSafeInt(minorUnits, 'money.amount'),
    currency,
  }
}

/**
 * Parses a major-unit value (e.g. "12500.50" SYP -> 1250050 piasters).
 */
export function fromMajorUnits(
  input: string | number,
  currency: Currency = 'SYP',
  options: { allowNegative?: boolean } = {},
): Money {
  const minorUnits = parseScaledInt(input, 2, {
    allowNegative: options.allowNegative ?? true,
    label: `${currency} amount`,
  })
  return { amount: minorUnits, currency }
}

/**
 * Parses a major-unit value with **3** decimal places (millis), returning the value
 * in 1/1000 of the major unit. Useful for high-precision purchase cost entry.
 */
export function parseMajorUnitsMillis(
  input: string | number,
  currency: Currency = 'SYP',
  options: { allowNegative?: boolean } = {},
): { millis: number; currency: Currency } {
  const millis = parseScaledInt(input, 3, {
    allowNegative: options.allowNegative ?? true,
    label: `${currency} amount (millis)`,
  })
  return { millis, currency }
}

export function toMajorUnits(value: Money): number {
  assertSafeInt(value.amount, 'money.amount')
  return value.amount / MINOR_UNITS_PER_MAJOR
}

export function addMoney(a: Money, b: Money): Money {
  assertSameCurrency(a, b)
  assertSafeInt(a.amount, 'a.amount')
  assertSafeInt(b.amount, 'b.amount')
  return money(a.amount + b.amount, a.currency)
}

export function subtractMoney(a: Money, b: Money): Money {
  assertSameCurrency(a, b)
  assertSafeInt(a.amount, 'a.amount')
  assertSafeInt(b.amount, 'b.amount')
  return money(a.amount - b.amount, a.currency)
}

export function sumMoney(items: readonly Money[], currency: Currency = 'SYP'): Money {
  let total = 0
  for (const item of items) {
    if (item.currency !== currency) {
      throw new Error(`Currency mismatch in sumMoney: expected ${currency}, got ${item.currency}`)
    }
    assertSafeInt(item.amount, 'item.amount')
    total = assertSafeInt(total + item.amount, 'sumMoney total')
  }
  return money(total, currency)
}

export function multiplyMoney(value: Money, integerFactor: number): Money {
  assertSafeInt(value.amount, 'value.amount')
  assertSafeInt(integerFactor, 'integerFactor')
  return money(value.amount * integerFactor, value.currency)
}

export function scaleMoney(value: Money, numerator: number, denominator: number): Money {
  assertSafeInt(value.amount, 'value.amount')
  return money(scaleDivRound(value.amount, numerator, denominator), value.currency)
}

/**
 * Rounds an amount to the nearest multiple of `stepMinorUnits` (e.g. 100 = 1 SYP, 50000 = 500 SYP).
 */
export function roundMoney(value: Money, stepMinorUnits: number): Money {
  assertSafeInt(value.amount, 'value.amount')
  assertSafeInt(stepMinorUnits, 'stepMinorUnits')
  if (stepMinorUnits <= 0) {
    throw new RangeError(`stepMinorUnits must be positive, received: ${stepMinorUnits}`)
  }
  if (stepMinorUnits === 1) return value
  const roundedUnits = scaleDivRound(value.amount, 1, stepMinorUnits)
  return money(assertSafeInt(roundedUnits * stepMinorUnits, 'rounded amount'), value.currency)
}

/**
 * Converts between USD and SYP using `sypPiastersPerUsd` (how many SYP piasters equal 1 USD).
 * Example: if 1 USD = 150 New SYP, pass sypPiastersPerUsd = 15000.
 */
export function convertCurrency(
  value: Money,
  targetCurrency: Currency,
  sypPiastersPerUsd: number,
  roundStepMinor = 1,
): Money {
  assertSafeInt(value.amount, 'value.amount')
  assertSafeInt(sypPiastersPerUsd, 'sypPiastersPerUsd')
  if (sypPiastersPerUsd <= 0) {
    throw new RangeError('Exchange rate must be positive')
  }
  if (value.currency === targetCurrency) {
    return roundStepMinor > 1 ? roundMoney(value, roundStepMinor) : value
  }

  // 1 USD (100 cents) = sypPiastersPerUsd piasters
  const converted =
    value.currency === 'USD'
      ? money(scaleDivRound(value.amount, sypPiastersPerUsd, 100), 'SYP')
      : money(scaleDivRound(value.amount, 100, sypPiastersPerUsd), 'USD')

  return roundStepMinor > 1 ? roundMoney(converted, roundStepMinor) : converted
}

export interface FormatMoneyOptions {
  /** 'auto' omits .00 when minor units are divisible by 100; 'always' always shows 2 decimals. */
  decimals?: 'auto' | 'always'
  includeSymbol?: boolean
}

const intFormatter = new Intl.NumberFormat('en-US')

/**
 * Formats integer minor units cleanly.
 * Example: 1250050 SYP -> "12,500.50 ل.س"
 */
export function formatMoney(value: Money, options: FormatMoneyOptions = {}): string {
  assertSafeInt(value.amount, 'money.amount')
  const { decimals = 'auto', includeSymbol = true } = options

  const isNegative = value.amount < 0
  const absAmount = Math.abs(value.amount)
  const major = Math.floor(absAmount / MINOR_UNITS_PER_MAJOR)
  const minor = absAmount % MINOR_UNITS_PER_MAJOR

  const majorFormatted = intFormatter.format(major)
  const showMinor = decimals === 'always' || minor !== 0
  const numberPart = showMinor
    ? `${majorFormatted}.${String(minor).padStart(2, '0')}`
    : majorFormatted

  const signedNumber = isNegative && absAmount > 0 ? `-${numberPart}` : numberPart
  return includeSymbol ? `${signedNumber} ${CURRENCY_SYMBOLS[value.currency]}` : signedNumber
}

