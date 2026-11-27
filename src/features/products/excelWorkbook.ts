import * as XLSX from 'xlsx'

export interface ParsedWorkbookSheet {
  sheetName: string
  headers: string[]
  rows: Record<string, unknown>[]
}

export interface ParsedWorkbookData {
  fileName: string
  sheetNames: string[]
  sheets: Record<string, ParsedWorkbookSheet>
}

function normalizeRowKeys(row: Record<string, unknown>): Record<string, unknown> {
  const normalized: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(row)) {
    const trimmedKey = key.trim()
    if (trimmedKey) {
      normalized[trimmedKey] = value
    }
  }
  return normalized
}

/**
 * Parses an Excel (.xlsx/.xls) or CSV file completely client-side into structured rows.
 */
export async function parseSpreadsheetFile(file: File): Promise<ParsedWorkbookData> {
  const buffer = await file.arrayBuffer()
  const workbook = XLSX.read(buffer, { type: 'array', codepage: 65001 })

  const sheets: Record<string, ParsedWorkbookSheet> = {}

  for (const sheetName of workbook.SheetNames) {
    const worksheet = workbook.Sheets[sheetName]
    if (!worksheet) continue

    const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet, {
      defval: '',
      blankrows: false,
    })
    const rows = rawRows.map(normalizeRowKeys)

    const headerSet = new Set<string>()
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(worksheet, {
      header: 1,
      defval: '',
      blankrows: false,
    })
    for (const cell of matrix[0] ?? []) {
      const h = String(cell ?? '').trim()
      if (h) headerSet.add(h)
    }
    for (const row of rows) {
      for (const k of Object.keys(row)) {
        headerSet.add(k)
      }
    }

    sheets[sheetName] = {
      sheetName,
      headers: Array.from(headerSet),
      rows,
    }
  }

  return {
    fileName: file.name,
    sheetNames: workbook.SheetNames.filter((s) => Boolean(sheets[s])),
    sheets,
  }
}

/**
 * Generates and downloads a clean Arabic Excel inventory template matching import validation.
 */
export function downloadInventoryTemplate(): void {
  const headers = [
    'الباركود',
    'اسم الصنف',
    'القسم',
    'طريقة البيع',
    'سعر البيع',
    'عملة السعر',
    'سعر الشراء',
    'الكمية الموجودة',
    'الحد الأدنى',
  ]

  const sampleRows = [
    ['6281000000012', 'تيشيرت قطن أوفرسايز - أسود (L)', 'رجالي', 'قطعة', 12, '$', 8, 15, 3],
    ['6281000000029', 'بنطلون جينز كاجوال - أزرق (32)', 'رجالي', 'قطعة', 18, '$', 13, 10, 3],
    ['6281000000045', 'بلوزة نسائية صيفي - أبيض (M)', 'نسائي', 'قطعة', 14, '$', 9.5, 4, 5],
  ]

  const worksheet = XLSX.utils.aoa_to_sheet([headers, ...sampleRows])
  worksheet['!cols'] = [
    { wch: 16 },
    { wch: 28 },
    { wch: 16 },
    { wch: 14 },
    { wch: 12 },
    { wch: 12 },
    { wch: 12 },
    { wch: 16 },
    { wch: 12 },
  ]

  const workbook = XLSX.utils.book_new()
  workbook.Workbook = { Views: [{ RTL: true }] }
  XLSX.utils.book_append_sheet(workbook, worksheet, 'الجرد الأولي')

  XLSX.writeFile(workbook, 'boutiquo-inventory-template.xlsx')
}
