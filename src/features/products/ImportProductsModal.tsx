import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Upload,
  X,
  XCircle,
} from 'lucide-react'
import { useMemo, useState, type ChangeEvent } from 'react'
import {
  autoMapHeaders,
  formatMoney,
  formatQuantity,
  IMPORT_FIELDS,
  money,
  validateImportRows,
  type ColumnMapping,
  type ImportFieldKey,
} from '../../core/index.ts'
import {
  commitExcelImport,
  type CommitImportSummary,
  type ProductWithStock,
} from '../../db/index.ts'
import {
  downloadInventoryTemplate,
  parseSpreadsheetFile,
  type ParsedWorkbookData,
} from './excelWorkbook.ts'

interface ImportProductsModalProps {
  existingProducts: readonly ProductWithStock[]
  onClose: () => void
}

export function ImportProductsModal({ existingProducts, onClose }: ImportProductsModalProps) {
  const [workbook, setWorkbook] = useState<ParsedWorkbookData | null>(null)
  const [selectedSheetName, setSelectedSheetName] = useState<string>('')
  const [mapping, setMapping] = useState<ColumnMapping>({})
  const [duplicateStrategy, setDuplicateStrategy] = useState<'skip' | 'update'>('skip')
  const [parseError, setParseError] = useState<string | null>(null)
  const [committing, setCommitting] = useState(false)
  const [summary, setSummary] = useState<CommitImportSummary | null>(null)

  const currentSheet = workbook && selectedSheetName ? workbook.sheets[selectedSheetName] : undefined

  const existingRefs = useMemo(
    () =>
      existingProducts.map((p) => ({
        id: p.id,
        name: p.name,
        categoryName: p.categoryName,
        barcode: p.barcode,
      })),
    [existingProducts],
  )

  const dryRun = useMemo(() => {
    if (!currentSheet) return null
    return validateImportRows(currentSheet.rows, mapping, existingRefs)
  }, [currentSheet, mapping, existingRefs])

  const missingRequiredFields = IMPORT_FIELDS.filter((f) => f.required && !mapping[f.key])

  async function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return

    setParseError(null)
    setSummary(null)

    try {
      const parsed = await parseSpreadsheetFile(file)
      const firstSheet = parsed.sheetNames[0]
      if (!firstSheet || !parsed.sheets[firstSheet]) {
        setParseError('الملف لا يحتوي على أوراق بيانات صالحة')
        return
      }
      setWorkbook(parsed)
      setSelectedSheetName(firstSheet)
      setMapping(autoMapHeaders(parsed.sheets[firstSheet].headers))
    } catch {
      setParseError('تعذر قراءة الملف. تأكد أنه بصيغة .xlsx أو .xls أو .csv صالحة')
    }
  }

  function handleSheetChange(sheetName: string) {
    if (!workbook) return
    const sheet = workbook.sheets[sheetName]
    if (!sheet) return
    setSelectedSheetName(sheetName)
    setMapping(autoMapHeaders(sheet.headers))
  }

  function updateFieldMapping(field: ImportFieldKey, header: string) {
    setMapping((prev) => ({
      ...prev,
      [field]: header || undefined,
    }))
  }

  async function handleCommit() {
    if (!dryRun) return
    setCommitting(true)
    setParseError(null)
    try {
      const res = await commitExcelImport(dryRun, duplicateStrategy)
      setSummary(res)
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'حدث خطأ أثناء حفظ الأصناف')
    } finally {
      setCommitting(false)
    }
  }

  const canImport =
    Boolean(dryRun) &&
    missingRequiredFields.length === 0 &&
    ((dryRun?.validNew.length ?? 0) > 0 ||
      (duplicateStrategy === 'update' && (dryRun?.duplicates.length ?? 0) > 0))

  return (
    <div className="fixed inset-0 z-30 flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4">
      <div className="max-h-[92dvh] w-full max-w-2xl overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:rounded-3xl">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="h-5 w-5 text-pink-700" />
            <h2 className="text-lg font-extrabold text-slate-900">استيراد الجرد من Excel / CSV</h2>
          </div>
          <button
            type="button"
            aria-label="إغلاق"
            onClick={onClose}
            className="rounded-xl p-1.5 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {summary ? (
          <div className="space-y-4 py-4 text-center">
            <CheckCircle2 className="mx-auto h-12 w-12 text-pink-600" />
            <h3 className="text-lg font-extrabold text-slate-900">تم الاستيراد بنجاح</h3>
            <div className="mx-auto grid max-w-md grid-cols-3 gap-2 text-xs">
              <div className="rounded-2xl bg-pink-50 p-3">
                <div className="text-lg font-extrabold text-pink-800">{summary.insertedCount}</div>
                <div className="text-pink-700">أصناف جديدة</div>
              </div>
              <div className="rounded-2xl bg-sky-50 p-3">
                <div className="text-lg font-extrabold text-sky-800">{summary.updatedCount}</div>
                <div className="text-sky-700">تم تحديثها</div>
              </div>
              <div className="rounded-2xl bg-slate-100 p-3">
                <div className="text-lg font-extrabold text-slate-800">{summary.skippedCount}</div>
                <div className="text-slate-600">تم تخطيها</div>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl bg-pink-700 px-6 py-2.5 text-sm font-bold text-white hover:bg-pink-800"
            >
              عرض الأصناف
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-3">
              <div className="text-xs text-slate-600">
                <div className="font-bold text-slate-800">1. جهّز الملف ثم ارفعه</div>
                <div>كل صنف في سطر، وما يُوزَن سعره وكميته بالكيلو.</div>
              </div>
              <button
                type="button"
                onClick={downloadInventoryTemplate}
                className="inline-flex items-center gap-1.5 rounded-xl border border-pink-200 bg-white px-3 py-2 text-xs font-bold text-pink-800 hover:bg-pink-50"
              >
                <Download className="h-4 w-4" />
                تنزيل قالب Excel جاهز
              </button>
            </div>

            <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/50 p-5 text-center transition hover:border-pink-500 hover:bg-pink-50/30">
              <Upload className="h-6 w-6 text-pink-700" />
              <div className="text-sm font-bold text-slate-800">
                {workbook ? `الملف المختار: ${workbook.fileName}` : 'اضغط لاختيار ملف Excel أو CSV'}
              </div>
              <div className="text-xs text-slate-500">يدعم .xlsx و .xls و .csv (يعمل بدون إنترنت)</div>
              <input
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={(e) => void handleFileChange(e)}
                className="hidden"
              />
            </label>

            {parseError && (
              <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                {parseError}
              </p>
            )}

            {workbook && currentSheet && (
              <>
                {workbook.sheetNames.length > 1 && (
                  <label className="block">
                    <span className="mb-1 block text-xs font-bold text-slate-700">ورقة العمل</span>
                    <select
                      value={selectedSheetName}
                      onChange={(e) => handleSheetChange(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                    >
                      {workbook.sheetNames.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                <div>
                  <h3 className="mb-2 text-xs font-bold text-slate-700">
                    2. مطابقة الأعمدة ({currentSheet.rows.length} سطر في الملف)
                  </h3>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    {IMPORT_FIELDS.map((field) => (
                      <label
                        key={field.key}
                        className="rounded-xl border border-slate-200 bg-slate-50 p-2 text-xs"
                      >
                        <span className="mb-1 block font-bold text-slate-700">
                          {field.label} {field.required && <span className="text-rose-600">*</span>}
                        </span>
                        <select
                          value={mapping[field.key] ?? ''}
                          onChange={(e) => updateFieldMapping(field.key, e.target.value)}
                          className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs outline-none focus:border-pink-600"
                        >
                          <option value="">— غير مربوط —</option>
                          {currentSheet.headers.map((header) => (
                            <option key={header} value={header}>
                              {header}
                            </option>
                          ))}
                        </select>
                      </label>
                    ))}
                  </div>
                </div>

                {missingRequiredFields.length > 0 && (
                  <div className="rounded-xl bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">
                    يجب ربط الأعمدة الإلزامية:{' '}
                    {missingRequiredFields.map((f) => f.label).join('، ')}
                  </div>
                )}

                {dryRun && (
                  <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5">
                    <div className="text-xs font-bold text-slate-700">3. نتيجة الفحص المبدئي (Dry-Run)</div>

                    <div className="grid grid-cols-3 gap-2 text-center text-xs">
                      <div className="rounded-xl bg-pink-50 p-2.5 text-pink-900">
                        <div className="text-base font-extrabold">{dryRun.validNew.length}</div>
                        <div>جديد صالح</div>
                      </div>
                      <div className="rounded-xl bg-amber-50 p-2.5 text-amber-900">
                        <div className="text-base font-extrabold">{dryRun.duplicates.length}</div>
                        <div>موجود مسبقاً</div>
                      </div>
                      <div className="rounded-xl bg-rose-50 p-2.5 text-rose-900">
                        <div className="text-base font-extrabold">{dryRun.errors.length}</div>
                        <div>يحتوي أخطاء</div>
                      </div>
                    </div>

                    {dryRun.duplicates.length > 0 && (
                      <div className="rounded-xl border border-amber-200 bg-white p-2.5 text-xs">
                        <div className="mb-1.5 flex items-center gap-1.5 font-bold text-amber-900">
                          <AlertTriangle className="h-4 w-4" />
                          عند وجود أصناف مطابقة للمسجل حالياً:
                        </div>
                        <div className="flex flex-wrap gap-3">
                          <label className="flex cursor-pointer items-center gap-1.5">
                            <input
                              type="radio"
                              name="dupStrategy"
                              checked={duplicateStrategy === 'skip'}
                              onChange={() => setDuplicateStrategy('skip')}
                            />
                            <span>تخطي الموجود (آمن لإعادة الاستيراد)</span>
                          </label>
                          <label className="flex cursor-pointer items-center gap-1.5">
                            <input
                              type="radio"
                              name="dupStrategy"
                              checked={duplicateStrategy === 'update'}
                              onChange={() => setDuplicateStrategy('update')}
                            />
                            <span>تحديث أسعار وبيانات الموجود (بدون تغيير الرصيد)</span>
                          </label>
                        </div>
                      </div>
                    )}

                    {dryRun.errors.length > 0 && (
                      <div className="max-h-36 space-y-1 overflow-y-auto rounded-xl border border-rose-200 bg-white p-2.5 text-xs">
                        <div className="flex items-center gap-1 font-bold text-rose-800">
                          <XCircle className="h-4 w-4" />
                          أسطر بها أخطاء (لن تُستورد حتى تُصحح):
                        </div>
                        {dryRun.errors.slice(0, 20).map((err) => (
                          <div key={err.rowNumber} className="text-rose-700">
                            سطر {err.rowNumber} ({err.namePreview}): {err.reasons.join(' · ')}
                          </div>
                        ))}
                      </div>
                    )}

                    {dryRun.validNew.length > 0 && (
                      <div className="max-h-40 overflow-y-auto rounded-xl border border-slate-200 bg-white p-2.5 text-xs">
                        <div className="mb-1 font-bold text-slate-700">
                          معاينة الأصناف الجديدة (أول {Math.min(5, dryRun.validNew.length)}):
                        </div>
                        <ul className="divide-y divide-slate-100">
                          {dryRun.validNew.slice(0, 5).map((item) => (
                            <li key={item.rowNumber} className="flex items-center justify-between py-1.5">
                              <div>
                                <span className="font-bold text-slate-900">{item.name}</span>
                                <span className="mr-1.5 text-slate-500">({item.categoryName})</span>
                              </div>
                              <div className="flex items-center gap-2 font-semibold">
                                <span className="text-slate-600">
                                  {formatQuantity(item.openingStockBase, item.saleMode)}
                                </span>
                                <span className="text-pink-700">
                                  {formatMoney(money(item.salePricePiasters, item.currency))}
                                </span>
                              </div>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}

                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    disabled={!canImport || committing}
                    onClick={() => void handleCommit()}
                    className="flex-1 rounded-xl bg-pink-700 px-4 py-3 text-sm font-bold text-white hover:bg-pink-800 disabled:opacity-50"
                  >
                    {committing ? 'جاري الاستيراد...' : 'تنفيذ الاستيراد'}
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="rounded-xl border border-slate-300 px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    إلغاء
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

