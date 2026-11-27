const ARABIC_INDIC_OFFSET = '٠'.charCodeAt(0)
const EXTENDED_ARABIC_INDIC_OFFSET = '۰'.charCodeAt(0)

/**
 * Throws a RangeError when a numeric argument is not a safe integer.
 * Enforces the invariant that money (piasters) and weights (grams) never hold floats.
 */
export function assertSafeInt(value: number, label = 'value'): number {
  if (!Number.isSafeInteger(value)) {
    throw new RangeError(`${label} must be a safe integer, received: ${String(value)}`)
  }
  return value
}

/**
 * Normalizes Arabic-Indic / Eastern Arabic numerals and separators into plain ASCII.
 */
export function normalizeNumericString(raw: string): string {
  let out = ''
  for (const ch of raw.trim()) {
    const code = ch.charCodeAt(0)
    if (code >= ARABIC_INDIC_OFFSET && code <= ARABIC_INDIC_OFFSET + 9) {
      out += String(code - ARABIC_INDIC_OFFSET)
    } else if (code >= EXTENDED_ARABIC_INDIC_OFFSET && code <= EXTENDED_ARABIC_INDIC_OFFSET + 9) {
      out += String(code - EXTENDED_ARABIC_INDIC_OFFSET)
    } else if (ch === '٫') {
      out += '.'
    } else if (ch === ',' || ch === '٬' || ch === '_' || ch === ' ') {
      continue
    } else {
      out += ch
    }
  }
  return out
}

/**
 * Parses a decimal string or number into an integer scaled by 10^decimals without float drift.
 * Extra fractional digits beyond `decimals` are rounded half-away-from-zero.
 */
export function parseScaledInt(
  input: string | number,
  decimals: number,
  options: { allowNegative?: boolean; label?: string } = {},
): number {
  const { allowNegative = true, label = 'number' } = options
  assertSafeInt(decimals, 'decimals')
  if (decimals < 0 || decimals > 6) {
    throw new RangeError(`decimals must be between 0 and 6, received: ${decimals}`)
  }

  if (typeof input === 'number' && !Number.isFinite(input)) {
    throw new RangeError(`${label} must be finite, received: ${String(input)}`)
  }

  const normalized = normalizeNumericString(typeof input === 'number' ? String(input) : input)
  if (!normalized) {
    throw new RangeError(`${label} cannot be empty`)
  }

  const match = /^([+-])?(\d+)(?:\.(\d+))?$/.exec(normalized)
  if (!match) {
    throw new RangeError(`Invalid ${label}: "${String(input)}"`)
  }

  const sign = match[1] === '-' ? -1 : 1
  if (sign < 0 && !allowNegative) {
    throw new RangeError(`${label} cannot be negative`)
  }

  const wholePart = match[2] ?? '0'
  const fracPart = match[3] ?? ''

  const paddedFrac = fracPart.padEnd(decimals + 1, '0')
  const keptFrac = decimals === 0 ? '' : paddedFrac.slice(0, decimals)
  const nextDigit = Number(paddedFrac[decimals] ?? '0')

  const baseMagnitude = Number(`${wholePart}${keptFrac}`)
  const magnitude = nextDigit >= 5 ? baseMagnitude + 1 : baseMagnitude

  const result = magnitude === 0 ? 0 : sign * magnitude
  return assertSafeInt(result, label)
}

/**
 * Computes round((value * numerator) / denominator) using BigInt intermediates
 * with exact half-away-from-zero rounding and zero floating-point inaccuracy.
 */
export function scaleDivRound(value: number, numerator: number, denominator: number): number {
  assertSafeInt(value, 'value')
  assertSafeInt(numerator, 'numerator')
  assertSafeInt(denominator, 'denominator')
  if (denominator <= 0) {
    throw new RangeError(`denominator must be positive, received: ${denominator}`)
  }

  const product = BigInt(value) * BigInt(numerator)
  const den = BigInt(denominator)
  const sign = product < 0n ? -1n : 1n
  const absProduct = product < 0n ? -product : product

  const quotient = absProduct / den
  const twiceRemainder = (absProduct % den) * 2n
  const roundedAbs = twiceRemainder >= den ? quotient + 1n : quotient

  const result = roundedAbs === 0n ? 0 : Number(sign * roundedAbs)
  return assertSafeInt(result, 'scaled result')
}

