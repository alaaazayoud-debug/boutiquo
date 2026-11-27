import { describe, expect, it } from 'vitest'
import { matchesSearchTokens, normalizeSearchText } from './arabic.ts'

describe('arabic search normalization', () => {
  it('normalizes alef, taa marbuta, yaa, and diacritics', () => {
    expect(normalizeSearchText('أَرْز بَسْمَتِي')).toBe('ارز بسمتي')
    expect(normalizeSearchText('قهوة عربية')).toBe('قهوه عربيه')
    expect(normalizeSearchText('شاي أخضر  ممتاز')).toBe('شاي اخضر ممتاز')
  })

  it('matches multi-token queries across product name, category, and barcode', () => {
    expect(matchesSearchTokens('ارز', 'أرز بسمتي 1 كغ', 'حبوب')).toBe(true)
    expect(matchesSearchTokens('بهار كمون', 'كمون مطحون', 'بهارات')).toBe(true)
    expect(matchesSearchTokens('628100', 'زيت', 'زيوت', '62810000123')).toBe(true)
    expect(matchesSearchTokens('سكر', 'كمون مطحون', 'بهارات')).toBe(false)
  })
})

