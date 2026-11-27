import { normalizeSearchText } from './arabic.ts'
import { fromMajorUnits, type Currency } from './money.ts'
import { parseScaledInt } from './numbers.ts'
import { kgToGrams, type SaleMode } from './quantity.ts'

export type ImportFieldKey =
  | 'barcode'
  | 'name'
  | 'categoryName'
  | 'saleMode'
  | 'salePrice'
  | 'currency'
  | 'costPrice'
  | 'openingQty'
  | 'minStock'

export interface ImportFieldDef {
  key: ImportFieldKey
  label: string
  required: boolean
  aliases: readonly string[]
}

export const IMPORT_FIELDS: readonly ImportFieldDef[] = [
  {
    key: 'barcode',
    label: 'الباركود',
    required: false,
    aliases: ['الباركود', 'باركود', 'barcode', 'code', 'sku'],
  },
  {
    key: 'name',
    label: 'اسم الصنف',
    required: true,
    aliases: ['اسم الصنف', 'الصنف', 'الاسم', 'الاسم التجاري', 'name', 'product', 'item'],
  },
  {
    key: 'categoryName',
    label: 'القسم',
    required: true,
    aliases: ['القسم', 'التصنيف', 'الفئة', 'category', 'dept', 'group'],
  },
  {
    key: 'saleMode',
    label: 'طريقة البيع',
    required: true,
    aliases: ['طريقة البيع', 'قطعة/وزن', 'نوع البيع', 'الوحدة', 'unit', 'mode', 'salemode'],
  },
  {
    key: 'salePrice',
    label: 'سعر البيع',
    required: true,
    aliases: ['سعر البيع', 'السعر', 'price', 'saleprice', 'selling price'],
  },
  {
    key: 'currency',
    label: 'العملة',
    required: false,
    aliases: ['عملة السعر', 'العملة', 'currency'],
  },
  {
    key: 'costPrice',
    label: 'سعر الشراء',
    required: false,
    aliases: ['سعر الشراء', 'التكلفة', 'سعر التكلفة', 'cost', 'costprice'],
  },
  {
    key: 'openingQty',
    label: 'الكمية الموجودة',
    required: true,
    aliases: ['الكمية الموجودة', 'الكمية', 'الرصيد', 'qty', 'quantity', 'stock'],
  },
  {
    key: 'minStock',
    label: 'الحد الأدنى',
    required: false,
    aliases: ['الحد الأدنى', 'حد التنبيه', 'min', 'minstock', 'reorder'],
  },
]

export type ColumnMapping = Partial<Record<ImportFieldKey, string>>

export function autoMapHeaders(headers: readonly string[]): ColumnMapping {
  const mapping: ColumnMapping = {}
  const usedHeaders = new Set<string>()
  const normalizedPairs = headers.map((raw) => ({
    raw,
    norm: normalizeSearchText(raw),
  }))

  for (const field of IMPORT_FIELDS) {
    const normalizedAliases = field.aliases.map(normalizeSearchText)

    // Pass 1: exact alias match
    const exact = normalizedPairs.find(
      (h) => !usedHeaders.has(h.raw) && normalizedAliases.includes(h.norm),
    )
    if (exact) {
      mapping[field.key] = exact.raw
      usedHeaders.add(exact.raw)
      continue
    }

    // Pass 2: partial contains match
    const partial = normalizedPairs.find(
      (h) =>
        !usedHeaders.has(h.raw) &&
        h.norm.length > 0 &&
        normalizedAliases.some((a) => h.norm.includes(a) || a.includes(h.norm)),
    )
    if (partial) {
      mapping[field.key] = partial.raw
      usedHeaders.add(partial.raw)
    }
  }

  return mapping
}

export function parseSaleModeCell(raw: string): SaleMode | null {
  const norm = normalizeSearchText(raw)
  if (!norm) return null
  if (
    ['قطعه', 'قطعة', 'حبه', 'حبة', 'علبه', 'علبة', 'عبوه', 'عبوة', 'piece', 'pcs', 'unit'].includes(
      norm,
    )
  ) {
    return 'piece'
  }
  if (
    ['وزن', 'بالوزن', 'كيلو', 'كغ', 'غرام', 'جم', 'kg', 'g', 'gram', 'weight'].includes(norm)
  ) {
    return 'weight'
  }
  return null
}

export function parseCurrencyCell(raw: string): Currency | null {
  const norm = normalizeSearchText(raw)
  if (!norm) return 'SYP'
  if (['ل.س', 'لس', 'ليره', 'ليره سوريه', 'سوري', 'syp'].includes(norm)) {
    return 'SYP'
  }
  if (['$', 'دولار', 'usd', 'us$'].includes(norm)) {
    return 'USD'
  }
  return null
}

export interface ExistingProductRef {
  id: string
  name: string
  categoryName: string
  barcode?: string
}

export interface ParsedImportItem {
  rowNumber: number
  barcode?: string
  name: string
  categoryName: string
  saleMode: SaleMode
  salePricePiasters: number
  costPricePiasters: number
  currency: Currency
  openingStockBase: number
  minStockBase: number
}

export interface DuplicateImportItem extends ParsedImportItem {
  existingProductId: string
  matchReason: 'barcode' | 'name'
}

export interface ImportRowError {
  rowNumber: number
  namePreview: string
  reasons: string[]
}

export interface DryRunImportResult {
  validNew: ParsedImportItem[]
  duplicates: DuplicateImportItem[]
  errors: ImportRowError[]
  totalRows: number
}

function readCell(row: Record<string, unknown>, header: string | undefined): string {
  if (!header) return ''
  const val = row[header]
  if (val === undefined || val === null) return ''
  return String(val).trim()
}

function makeNameKey(name: string, categoryName: string): string {
  return `${normalizeSearchText(categoryName)}::${normalizeSearchText(name)}`
}

export function validateImportRows(
  rows: readonly Record<string, unknown>[],
  mapping: ColumnMapping,
  existingProducts: readonly ExistingProductRef[],
): DryRunImportResult {
  const validNew: ParsedImportItem[] = []
  const duplicates: DuplicateImportItem[] = []
  const errors: ImportRowError[] = []

  const existingByBarcode = new Map<string, ExistingProductRef>()
  const existingByNameKey = new Map<string, ExistingProductRef>()
  for (const p of existingProducts) {
    if (p.barcode?.trim()) {
      existingByBarcode.set(p.barcode.trim(), p)
    }
    existingByNameKey.set(makeNameKey(p.name, p.categoryName), p)
  }

  const seenBarcodesInFile = new Set<string>()
  const seenNameKeysInFile = new Set<string>()

  rows.forEach((row, index) => {
    const rowNumber = index + 2 // +1 for 1-based, +1 for header row
    const barcodeRaw = readCell(row, mapping.barcode)
    const nameRaw = readCell(row, mapping.name)
    const categoryRaw = readCell(row, mapping.categoryName)
    const saleModeRaw = readCell(row, mapping.saleMode)
    const salePriceRaw = readCell(row, mapping.salePrice)
    const currencyRaw = readCell(row, mapping.currency)
    const costPriceRaw = readCell(row, mapping.costPrice)
    const openingQtyRaw = readCell(row, mapping.openingQty)
    const minStockRaw = readCell(row, mapping.minStock)

    // Skip completely blank lines
    if (
      !barcodeRaw &&
      !nameRaw &&
      !categoryRaw &&
      !saleModeRaw &&
      !salePriceRaw &&
      !openingQtyRaw
    ) {
      return
    }

    const rowErrors: string[] = []

    if (!nameRaw) rowErrors.push('اسم الصنف فارغ')
    if (!categoryRaw) rowErrors.push('القسم فارغ')

    const saleMode = saleModeRaw ? parseSaleModeCell(saleModeRaw) : 'piece'
    if (saleMode === null) {
      rowErrors.push(`طريقة البيع غير مفهومة: "${saleModeRaw}" (استخدم قطعة أو وزن)`)
    }

    const currency = parseCurrencyCell(currencyRaw)
    if (currency === null) {
      rowErrors.push(`العملة غير معروفة: "${currencyRaw}" (استخدم ل.س أو $)`)
    }

    let salePricePiasters = 0
    if (!salePriceRaw) {
      rowErrors.push('سعر البيع فارغ')
    } else {
      try {
        salePricePiasters = fromMajorUnits(salePriceRaw, currency ?? 'SYP', {
          allowNegative: false,
        }).amount
      } catch {
        rowErrors.push(`سعر البيع غير صالح: "${salePriceRaw}"`)
      }
    }

    let costPricePiasters = 0
    if (costPriceRaw) {
      try {
        costPricePiasters = fromMajorUnits(costPriceRaw, currency ?? 'SYP', {
          allowNegative: false,
        }).amount
      } catch {
        rowErrors.push(`سعر الشراء غير صالح: "${costPriceRaw}"`)
      }
    }

    const effectiveMode: SaleMode = saleMode ?? 'piece'
    let openingStockBase = 0
    if (openingQtyRaw) {
      try {
        openingStockBase =
          effectiveMode === 'weight'
            ? kgToGrams(openingQtyRaw, { allowNegative: false })
            : parseScaledInt(openingQtyRaw, 0, { allowNegative: false, label: 'الكمية' })
      } catch {
        rowErrors.push(
          effectiveMode === 'piece'
            ? `الكمية بالقطعة يجب أن تكون عدداً صحيحاً: "${openingQtyRaw}"`
            : `الكمية بالوزن غير صالحة: "${openingQtyRaw}"`,
        )
      }
    }

    let minStockBase = 0
    if (minStockRaw) {
      try {
        minStockBase =
          effectiveMode === 'weight'
            ? kgToGrams(minStockRaw, { allowNegative: false })
            : parseScaledInt(minStockRaw, 0, { allowNegative: false, label: 'الحد الأدنى' })
      } catch {
        rowErrors.push(`الحد الأدنى غير صالح: "${minStockRaw}"`)
      }
    }

    // Check duplicates inside the file
    if (barcodeRaw) {
      if (seenBarcodesInFile.has(barcodeRaw)) {
        rowErrors.push(`الباركود "${barcodeRaw}" مكرر داخل الملف`)
      }
      seenBarcodesInFile.add(barcodeRaw)
    }

    const nameKey = nameRaw && categoryRaw ? makeNameKey(nameRaw, categoryRaw) : ''
    if (nameKey) {
      if (seenNameKeysInFile.has(nameKey)) {
        rowErrors.push(`الصنف "${nameRaw}" مكرر في نفس القسم داخل الملف`)
      }
      seenNameKeysInFile.add(nameKey)
    }

    if (rowErrors.length > 0) {
      errors.push({
        rowNumber,
        namePreview: nameRaw || `سطر ${rowNumber}`,
        reasons: rowErrors,
      })
      return
    }

    const item: ParsedImportItem = {
      rowNumber,
      barcode: barcodeRaw || undefined,
      name: nameRaw,
      categoryName: categoryRaw,
      saleMode: effectiveMode,
      salePricePiasters,
      costPricePiasters,
      currency: currency ?? 'SYP',
      openingStockBase,
      minStockBase,
    }

    const byBarcode = barcodeRaw ? existingByBarcode.get(barcodeRaw) : undefined
    if (byBarcode) {
      duplicates.push({
        ...item,
        existingProductId: byBarcode.id,
        matchReason: 'barcode',
      })
      return
    }

    const byName = nameKey ? existingByNameKey.get(nameKey) : undefined
    if (byName) {
      duplicates.push({
        ...item,
        existingProductId: byName.id,
        matchReason: 'name',
      })
      return
    }

    validNew.push(item)
  })

  return {
    validNew,
    duplicates,
    errors,
    totalRows: validNew.length + duplicates.length + errors.length,
  }
}

