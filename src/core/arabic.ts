const TASHKEEL_REGEX = /[\u064B-\u065F\u0670\u0640]/g

/**
 * Normalizes Arabic and Latin text for forgiving POS/catalog search:
 * removes diacritics/tatweel, unifies alef/taa marbuta/yaa forms, collapses whitespace.
 */
export function normalizeSearchText(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(TASHKEEL_REGEX, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
}

/**
 * Returns true if every space-separated search token appears in at least one target field.
 */
export function matchesSearchTokens(
  rawQuery: string,
  ...fields: ReadonlyArray<string | undefined>
): boolean {
  const normalizedQuery = normalizeSearchText(rawQuery)
  if (!normalizedQuery) return true

  const haystack = fields
    .filter((f): f is string => Boolean(f))
    .map(normalizeSearchText)
    .join(' ')

  if (!haystack) return false
  const tokens = normalizedQuery.split(' ')
  return tokens.every((token) => haystack.includes(token))
}

