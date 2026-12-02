import { CheckCircle2, Plus, Search, Trash2, Truck, UserPlus, X } from 'lucide-react'
import { useMemo, useState, type FormEvent } from 'react'
import {
  calculateLineTotalMillis,
  calculateWeightedAverageCost,
  convertCurrency,
  createId,
  CURRENCY_SYMBOLS,
  formatMoney,
  formatQuantity,
  fromMajorUnits,
  kgToGrams,
  matchesSearchTokens,
  money,
  moneyToProductAmount,
  parseMajorUnitsMillis,
  parseScaledInt,
  productAmountToSyp,
  productAmountToUsd,
  scaleDivRound,
  toMajorUnits,
  type Currency,
  type Money,
  type PaymentType,
} from '../../core/index.ts'
import {
  createProductWithOpeningStock,
  createPurchaseInvoice,
  listProductsWithStock,
  type ProductWithStock,
  type PurchaseLineInput,
  type ShopSettings,
  type SupplierWithBalance,
} from '../../db/index.ts'
import { useLicense } from '../license/licenseContextValue.ts'

interface DraftPurchaseLine {
  draftId: string
  product: ProductWithStock
  qtyText: string
  costText: string
}

interface NewPurchaseModalProps {
  products: readonly ProductWithStock[]
  suppliers: readonly SupplierWithBalance[]
  settings: ShopSettings
  onClose: () => void
}

function formatAmountInput(
  minorUnits: number,
  fromCurrency: Currency,
  toCurrency: Currency,
  ratePiastersPerUsd: number,
): string {
  if (minorUnits <= 0) return ''
  const converted =
    fromCurrency === toCurrency
      ? money(minorUnits, toCurrency)
      : convertCurrency(money(minorUnits, fromCurrency), toCurrency, ratePiastersPerUsd)
  return String(toMajorUnits(converted))
}

/** Stored product amount -> money in `target` currency at today's rate. */
function productValueIn(
  amount: number,
  product: ProductWithStock,
  target: Currency,
  rate: number,
): Money {
  return target === 'USD'
    ? productAmountToUsd(amount, product, rate)
    : productAmountToSyp(amount, product, rate)
}

function productAmountInput(
  amount: number,
  product: ProductWithStock,
  target: Currency,
  rate: number,
): string {
  if (amount <= 0) return ''
  return String(toMajorUnits(productValueIn(amount, product, target, rate)))
}

export function NewPurchaseModal({
  products,
  suppliers,
  settings,
  onClose,
}: NewPurchaseModalProps) {
  const { requireWrite } = useLicense()

  const [currency, setCurrency] = useState<Currency>('USD')
  const [supplierId, setSupplierId] = useState('')
  const [creatingSupplier, setCreatingSupplier] = useState(false)
  const showNewSupplier = suppliers.length === 0 || creatingSupplier
  const [newSupplierName, setNewSupplierName] = useState('')
  const [newSupplierPhone, setNewSupplierPhone] = useState('')
  const [supplierInvoiceRef, setSupplierInvoiceRef] = useState('')

  const [productQuery, setProductQuery] = useState('')
  const [showPicker, setShowPicker] = useState(true)
  const [showQuickNew, setShowQuickNew] = useState(false)
  const [quickName, setQuickName] = useState('')
  const [quickCategory, setQuickCategory] = useState('')
  const [quickBarcode, setQuickBarcode] = useState('')
  const [quickSaving, setQuickSaving] = useState(false)
  const [quickError, setQuickError] = useState<string | null>(null)
  const [draftLines, setDraftLines] = useState<DraftPurchaseLine[]>([])

  const [paymentType, setPaymentType] = useState<PaymentType>('cash')
  const [partialPaidInput, setPartialPaidInput] = useState('')
  const [cashCurrency, setCashCurrency] = useState<Currency>('SYP')
  const [cashRateInput, setCashRateInput] = useState(
    String(toMajorUnits(money(settings.sypPiastersPerUsd))),
  )
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const categorySuggestions = useMemo(
    () => Array.from(new Set(products.map((p) => p.categoryName).filter(Boolean))),
    [products],
  )

  const matchingProducts = useMemo(() => {
    const q = productQuery.trim()
    if (!q) {
      // Show low-stock/out-of-stock products first so the shopkeeper sees what needs restocking.
      return [...products]
        .sort((a, b) => {
          const aLow = a.stockBase <= a.minStockBase ? 0 : 1
          const bLow = b.stockBase <= b.minStockBase ? 0 : 1
          if (aLow !== bLow) return aLow - bLow
          return a.stockBase - b.stockBase
        })
        .slice(0, 25)
    }
    return products
      .filter((p) => matchesSearchTokens(q, p.name, p.categoryName, p.barcode))
      .slice(0, 20)
  }, [products, productQuery])

  const selectedProductIds = useMemo(
    () => new Set(draftLines.map((l) => l.product.id)),
    [draftLines],
  )

  function handleCurrencySwitch(nextCurrency: Currency) {
    if (nextCurrency === currency) return
    setCurrency(nextCurrency)
    // Convert any existing draft unit cost inputs smoothly to the new purchase currency
    setDraftLines((prev) =>
      prev.map((line) => {
        if (!line.costText.trim()) return line
        try {
          const parsed = fromMajorUnits(line.costText, currency, { allowNegative: false }).amount
          return {
            ...line,
            costText: formatAmountInput(parsed, currency, nextCurrency, settings.sypPiastersPerUsd),
          }
        } catch {
          return line
        }
      }),
    )
  }

  function addProductLine(product: ProductWithStock) {
    setDraftLines((prev) => [
      ...prev,
      {
        draftId: createId(),
        product,
        qtyText: '1',
        costText: productAmountInput(
          product.costPricePiasters,
          product,
          currency,
          settings.sypPiastersPerUsd,
        ),
      },
    ])
    setProductQuery('')
  }

  async function handleQuickCreateProduct() {
    if (!requireWrite()) return
    setQuickError(null)
    if (!quickName.trim()) {
      setQuickError('اسم الصنف مطلوب')
      return
    }
    setQuickSaving(true)
    try {
      const id = await createProductWithOpeningStock({
        name: quickName,
        barcode: quickBarcode,
        categoryName: quickCategory.trim() || categorySuggestions[0] || 'عام',
        saleMode: 'piece',
        salePricePiasters: 0,
        costPricePiasters: 0,
        currency,
        openingStockBase: 0,
        minStockBase: 0,
      })
      const fresh = (await listProductsWithStock()).find((p) => p.id === id)
      if (fresh) {
        addProductLine(fresh)
      }
      setQuickName('')
      setQuickBarcode('')
      setShowQuickNew(false)
    } catch (err) {
      setQuickError(err instanceof Error ? err.message : 'تعذر إضافة الصنف')
    } finally {
      setQuickSaving(false)
    }
  }

  function updateDraft(draftId: string, patch: Partial<DraftPurchaseLine>) {
    setDraftLines((prev) =>
      prev.map((line) => (line.draftId === draftId ? { ...line, ...patch } : line)),
    )
  }

  function removeDraft(draftId: string) {
    setDraftLines((prev) => prev.filter((line) => line.draftId !== draftId))
  }

  function computeLineStats(line: DraftPurchaseLine): {
    qtyBase: number
    costMinor: number
    costMillis: number
    lineTotalMinor: number
    nextAvgCostInProductCurrency: number
  } | null {
    try {
      if (!line.qtyText.trim() || !line.costText.trim()) return null
      const qtyBase =
        line.product.saleMode === 'weight'
          ? kgToGrams(line.qtyText, { allowNegative: false })
          : parseScaledInt(line.qtyText, 0, { allowNegative: false, label: 'الكمية' })
      if (qtyBase <= 0) return null

      const costMillis = parseMajorUnitsMillis(line.costText, currency, {
        allowNegative: false,
      }).millis
      const costMinor = scaleDivRound(costMillis, 1, 10)
      const lineTotalMinor = calculateLineTotalMillis(
        costMillis,
        currency,
        line.product.saleMode,
        qtyBase,
      ).amount

      const incomingCostInProductCurrency =
        currency === 'USD' && line.product.currency === 'SYP'
          ? scaleDivRound(
              costMillis,
              line.product.pegRate && line.product.pegRate > 0
                ? line.product.pegRate
                : settings.sypPiastersPerUsd,
              1000,
            )
          : moneyToProductAmount(
              money(costMinor, currency),
              line.product,
              settings.sypPiastersPerUsd,
            )

      const nextAvgCostInProductCurrency = calculateWeightedAverageCost({
        saleMode: line.product.saleMode,
        currentStockBase: line.product.stockBase,
        currentUnitCostPiasters: line.product.costPricePiasters,
        purchasedQtyBase: qtyBase,
        purchaseUnitCostPiasters: incomingCostInProductCurrency,
      })

      return {
        qtyBase,
        costMinor,
        costMillis,
        lineTotalMinor,
        nextAvgCostInProductCurrency,
      }
    } catch {
      return null
    }
  }

  const totalPurchaseMinor = draftLines.reduce((sum, line) => {
    const stats = computeLineStats(line)
    return sum + (stats?.lineTotalMinor ?? 0)
  }, 0)

  let parsedCashRate = settings.sypPiastersPerUsd
  try {
    if (cashRateInput.trim()) {
      const r = fromMajorUnits(cashRateInput, 'SYP', { allowNegative: false }).amount
      if (r > 0) parsedCashRate = r
    }
  } catch {
    // Keep default rate
  }

  let effectivePaidMinor = paymentType === 'cash' ? totalPurchaseMinor : 0
  if (paymentType === 'credit' && partialPaidInput.trim()) {
    try {
      effectivePaidMinor = fromMajorUnits(partialPaidInput, currency, {
        allowNegative: false,
      }).amount
    } catch {
      effectivePaidMinor = 0
    }
  }

  const effectiveCashCurrency: Currency = currency === 'SYP' ? 'SYP' : cashCurrency
  const sypDeductedPreview =
    currency === 'USD' && effectiveCashCurrency === 'SYP' && effectivePaidMinor > 0
      ? convertCurrency(money(effectivePaidMinor, 'USD'), 'SYP', parsedCashRate)
      : null

  const totalSypEquiv =
    currency === 'USD'
      ? convertCurrency(
          money(totalPurchaseMinor, 'USD'),
          'SYP',
          parsedCashRate,
          settings.roundingStepPiasters,
        )
      : null

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!requireWrite()) return
    setError(null)

    if (draftLines.length === 0) {
      setError('أضف صنفاً واحداً على الأقل لفاتورة الشراء')
      return
    }

    const builtInputs: PurchaseLineInput[] = []
    for (const line of draftLines) {
      const stats = computeLineStats(line)
      if (!stats) {
        setError(`تحقق من الكمية وسعر الشراء للصنف "${line.product.name}"`)
        return
      }
      builtInputs.push({
        productId: line.product.id,
        productName: line.product.name,
        saleMode: line.product.saleMode,
        quantityBase: stats.qtyBase,
        unitCostMinor: stats.costMinor,
        unitCostMillis: stats.costMillis,
      })
    }

    let paidMinor: number | undefined
    if (paymentType === 'credit' && partialPaidInput.trim()) {
      try {
        paidMinor = fromMajorUnits(partialPaidInput, currency, { allowNegative: false }).amount
      } catch {
        setError('المبلغ المدفوع غير صالح')
        return
      }
      if (paidMinor > totalPurchaseMinor) {
        setError('المبلغ المدفوع يتجاوز إجمالي الفاتورة')
        return
      }
    }

    setSaving(true)
    try {
      await createPurchaseInvoice({
        supplierId: !showNewSupplier ? supplierId || undefined : undefined,
        newSupplierName: showNewSupplier ? newSupplierName : undefined,
        newSupplierPhone: showNewSupplier ? newSupplierPhone : undefined,
        supplierInvoiceRef,
        currency,
        paymentType,
        paidMinor,
        cashCurrency: effectiveCashCurrency,
        cashExchangeRateSypPerUsd: parsedCashRate,
        lines: builtInputs,
        note,
        settings,
      })
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر حفظ فاتورة الشراء')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-30 flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4">
      <div className="max-h-[94dvh] w-full max-w-2xl overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:rounded-3xl">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Truck className="h-5 w-5 text-pink-700" />
            <h2 className="text-lg font-extrabold text-slate-900">فاتورة شراء جديدة</h2>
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

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3 text-xs">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="font-bold text-slate-800">عملة فاتورة الشراء</span>
              <span className="text-[11px] text-slate-500">
                1$ = {formatMoney(money(settings.sypPiastersPerUsd))}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => handleCurrencySwitch('USD')}
                className={`rounded-xl border py-2 font-bold transition ${
                  currency === 'USD'
                    ? 'border-pink-600 bg-pink-50 text-pink-800'
                    : 'border-slate-300 bg-white text-slate-600'
                }`}
              >
                دولار ($) — للبضائع المستوردة
              </button>
              <button
                type="button"
                onClick={() => handleCurrencySwitch('SYP')}
                className={`rounded-xl border py-2 font-bold transition ${
                  currency === 'SYP'
                    ? 'border-pink-600 bg-pink-50 text-pink-800'
                    : 'border-slate-300 bg-white text-slate-600'
                }`}
              >
                ليرة (ل.س) — للمحلي
              </button>
            </div>
          </div>

          <div className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50/70 p-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-800">المورد</span>
              {suppliers.length > 0 && (
                <button
                  type="button"
                  onClick={() => setCreatingSupplier((prev) => !prev)}
                  className="inline-flex items-center gap-1 font-bold text-pink-700 hover:underline"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  {showNewSupplier ? 'اختيار مورد مسجّل' : 'مورد جديد'}
                </button>
              )}
            </div>

            {showNewSupplier ? (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  required
                  value={newSupplierName}
                  onChange={(e) => setNewSupplierName(e.target.value)}
                  placeholder="اسم المورد أو الشركة *"
                  className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-pink-600"
                />
                <input
                  value={newSupplierPhone}
                  onChange={(e) => setNewSupplierPhone(e.target.value)}
                  placeholder="رقم الهاتف (اختياري)"
                  dir="ltr"
                  className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-pink-600"
                />
              </div>
            ) : (
              <select
                required
                value={supplierId}
                onChange={(e) => setSupplierId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold outline-none focus:border-pink-600"
              >
                <option value="">— اختر المورد —</option>
                {suppliers.map((s) => {
                  const parts: string[] = []
                  if (s.balanceUsdCents > 0) parts.push(formatMoney(money(s.balanceUsdCents, 'USD')))
                  if (s.balanceSypPiasters > 0) parts.push(formatMoney(money(s.balanceSypPiasters)))
                  return (
                    <option key={s.id} value={s.id}>
                      {s.name}
                      {parts.length > 0 ? ` (له ${parts.join(' + ')})` : ''}
                    </option>
                  )
                })}
              </select>
            )}

            <input
              value={supplierInvoiceRef}
              onChange={(e) => setSupplierInvoiceRef(e.target.value)}
              placeholder="رقم فاتورة المورد الورقية (اختياري)"
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs outline-none focus:border-pink-600"
            />
          </div>

          <div className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50/70 p-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-slate-800">المواد المشتراة</span>
              <div className="flex items-center gap-2">
                {products.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowPicker((prev) => !prev)}
                    className="font-bold text-slate-600 hover:text-slate-900"
                  >
                    {showPicker ? 'إخفاء القائمة' : `عرض الأصناف (${products.length})`}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setShowQuickNew((prev) => !prev)
                    setQuickError(null)
                  }}
                  className="inline-flex items-center gap-1 rounded-xl bg-pink-700 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-pink-800"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {showQuickNew ? 'إغلاق' : 'صنف جديد سريع'}
                </button>
              </div>
            </div>

            {showQuickNew && (
              <div className="space-y-2 rounded-2xl border border-pink-200 bg-white p-3">
                <div className="text-[11px] font-extrabold text-pink-900">
                  إضافة صنف جديد وإدراجه مباشرة في فاتورة الشراء
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    value={quickName}
                    onChange={(e) => setQuickName(e.target.value)}
                    placeholder="اسم الصنف *"
                    className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold outline-none focus:border-pink-600 focus:bg-white"
                  />
                  <input
                    list="boutiquo-purchase-categories"
                    value={quickCategory}
                    onChange={(e) => setQuickCategory(e.target.value)}
                    placeholder={`القسم (افتراضي: ${categorySuggestions[0] ?? 'عام'})`}
                    className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs outline-none focus:border-pink-600 focus:bg-white"
                  />
                  <datalist id="boutiquo-purchase-categories">
                    {categorySuggestions.map((c) => (
                      <option key={c} value={c} />
                    ))}
                  </datalist>
                </div>

                <div>
                  <input
                    value={quickBarcode}
                    onChange={(e) => setQuickBarcode(e.target.value)}
                    placeholder="الباركود (اختياري)"
                    dir="ltr"
                    className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs outline-none focus:border-pink-600 focus:bg-white"
                  />
                </div>

                {quickError && (
                  <p className="rounded-xl bg-rose-50 px-2.5 py-1.5 text-[11px] font-medium text-rose-700">
                    {quickError}
                  </p>
                )}

                <button
                  type="button"
                  disabled={quickSaving}
                  onClick={() => void handleQuickCreateProduct()}
                  className="w-full rounded-xl bg-pink-700 px-3 py-2 text-xs font-bold text-white hover:bg-pink-800 disabled:opacity-50"
                >
                  {quickSaving ? 'جاري الإضافة...' : 'حفظ الصنف وإضافته للفاتورة'}
                </button>
              </div>
            )}

            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                value={productQuery}
                onChange={(e) => {
                  setProductQuery(e.target.value)
                  setShowPicker(true)
                }}
                placeholder="ابحث بالاسم أو الباركود لإضافة صنف..."
                className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pr-9 pl-3 text-sm outline-none focus:border-pink-600"
              />
            </div>

            {products.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-white px-3 py-4 text-center text-xs text-slate-500">
                لا توجد أصناف مسجلة في البوتيك بعد — اضغط{' '}
                <strong className="text-pink-700">«+ صنف جديد سريع»</strong> أعلاه لإضافة أول
                مادة وشرائها فوراً.
              </div>
            ) : (
              (showPicker || productQuery.trim().length > 0) && (
                <>
                  {matchingProducts.length === 0 ? (
                    <div className="rounded-xl border border-slate-200 bg-white px-3 py-3 text-center text-xs text-slate-500">
                      لا يوجد صنف مطابق لـ &quot;{productQuery}&quot; — يمكنك إضافته من{' '}
                      <button
                        type="button"
                        onClick={() => {
                          setQuickName(productQuery.trim())
                          setShowQuickNew(true)
                        }}
                        className="font-bold text-pink-700 underline"
                      >
                        + صنف جديد سريع
                      </button>
                    </div>
                  ) : (
                    <ul className="max-h-48 divide-y divide-slate-100 overflow-y-auto rounded-2xl border border-slate-200 bg-white">
                      {matchingProducts.map((p) => {
                        const isLow = p.stockBase <= p.minStockBase
                        const alreadyAdded = selectedProductIds.has(p.id)
                        return (
                          <li key={p.id}>
                            <button
                              type="button"
                              onClick={() => addProductLine(p)}
                              className="flex w-full items-center justify-between gap-2 px-3 py-2 text-right text-xs hover:bg-pink-50"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="truncate font-bold text-slate-900">{p.name}</span>
                                  <span className="text-[11px] text-slate-500">({p.categoryName})</span>
                                  {isLow && (
                                    <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                                      نقص ({formatQuantity(p.stockBase, p.saleMode)})
                                    </span>
                                  )}
                                </div>
                              </div>
                              <span
                                className={`inline-flex shrink-0 items-center gap-1 font-bold ${
                                  alreadyAdded ? 'text-slate-500' : 'text-pink-700'
                                }`}
                              >
                                <Plus className="h-3.5 w-3.5" />
                                {alreadyAdded ? 'مُضاف (+1)' : 'إضافة'}
                              </span>
                            </button>
                          </li>
                        )
                      })}
                    </ul>
                  )}
                </>
              )
            )}
          </div>

          {draftLines.length > 0 && (
            <div className="space-y-2.5">
              {draftLines.map((line) => {
                const stats = computeLineStats(line)
                const isWeight = line.product.saleMode === 'weight'
                const currSymbol = CURRENCY_SYMBOLS[currency]

                return (
                  <div
                    key={line.draftId}
                    className="rounded-2xl border border-slate-200 bg-slate-50/60 p-3 text-xs"
                  >
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <div>
                        <span className="font-extrabold text-slate-900">{line.product.name}</span>
                        <span className="mr-2 text-[11px] text-slate-500">
                          الرصيد الحالي:{' '}
                          {formatQuantity(line.product.stockBase, line.product.saleMode)}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeDraft(line.draftId)}
                        aria-label="حذف البند"
                        className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <label className="block">
                        <span className="mb-1 block text-[11px] font-semibold text-slate-600">
                          {isWeight ? 'الكمية (كغ) *' : 'الكمية (قطعة) *'}
                        </span>
                        <input
                          required
                          inputMode="decimal"
                          value={line.qtyText}
                          onChange={(e) => updateDraft(line.draftId, { qtyText: e.target.value })}
                          className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold outline-none focus:border-pink-600"
                        />
                      </label>

                      <label className="block">
                        <span className="mb-1 block text-[11px] font-semibold text-slate-600">
                          {isWeight
                            ? `تكلفة الكيلو (${currSymbol}) *`
                            : `تكلفة القطعة (${currSymbol}) *`}
                        </span>
                        <input
                          required
                          inputMode="decimal"
                          value={line.costText}
                          onChange={(e) => updateDraft(line.draftId, { costText: e.target.value })}
                          className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold outline-none focus:border-pink-600"
                        />
                      </label>
                    </div>

                    {stats && (
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                        <span>
                          متوسط التكلفة بعد الشراء:{' '}
                          <strong className="text-slate-900">
                            {formatMoney(
                              productValueIn(
                                stats.nextAvgCostInProductCurrency,
                                line.product,
                                line.product.currency,
                                settings.sypPiastersPerUsd,
                              ),
                            )}
                          </strong>
                        </span>
                        <span className="font-extrabold text-pink-700">
                          الإجمالي: {formatMoney(money(stats.lineTotalMinor, currency))}
                        </span>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}

          <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-xs">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <span className="mb-1 block font-semibold text-slate-600">طريقة الدفع للمورد</span>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPaymentType('cash')}
                    className={`rounded-xl border py-2 font-bold ${
                      paymentType === 'cash'
                        ? 'border-pink-600 bg-pink-50 text-pink-800'
                        : 'border-slate-300 bg-white text-slate-600'
                    }`}
                  >
                    نقدي
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentType('credit')}
                    className={`rounded-xl border py-2 font-bold ${
                      paymentType === 'credit'
                        ? 'border-amber-600 bg-amber-50 text-amber-800'
                        : 'border-slate-300 bg-white text-slate-600'
                    }`}
                  >
                    آجل (ذمة)
                  </button>
                </div>
              </div>

              {paymentType === 'credit' && (
                <label className="block">
                  <span className="mb-1 block font-semibold text-slate-600">
                    مدفوع الآن ({CURRENCY_SYMBOLS[currency]} — اختياري)
                  </span>
                  <input
                    inputMode="decimal"
                    value={partialPaidInput}
                    onChange={(e) => setPartialPaidInput(e.target.value)}
                    placeholder="0"
                    className="w-full rounded-xl border border-amber-300 bg-white px-2.5 py-2 font-bold outline-none focus:border-pink-600"
                  />
                </label>
              )}
            </div>

            {currency === 'USD' && effectivePaidMinor > 0 && (
              <div className="space-y-2 rounded-xl border border-pink-200 bg-pink-50/70 p-2.5">
                <span className="block font-bold text-pink-950">الدفع الفعلي للمورد</span>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setCashCurrency('SYP')}
                    className={`rounded-xl border py-1.5 text-[11px] font-bold transition ${
                      cashCurrency === 'SYP'
                        ? 'border-pink-700 bg-pink-700 text-white'
                        : 'border-slate-300 bg-white text-slate-700'
                    }`}
                  >
                    من صندوق الليرة (ل.س)
                  </button>
                  <button
                    type="button"
                    onClick={() => setCashCurrency('USD')}
                    className={`rounded-xl border py-1.5 text-[11px] font-bold transition ${
                      cashCurrency === 'USD'
                        ? 'border-slate-800 bg-slate-900 text-white'
                        : 'border-slate-300 bg-white text-slate-700'
                    }`}
                  >
                    دولار كاش ($)
                  </button>
                </div>

                {cashCurrency === 'SYP' && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                    <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-700">
                      <span>سعر التصريف:</span>
                      <input
                        inputMode="decimal"
                        value={cashRateInput}
                        onChange={(e) => setCashRateInput(e.target.value)}
                        dir="ltr"
                        className="w-20 rounded-lg border border-pink-300 bg-white px-2 py-1 text-center font-bold text-slate-900 outline-none focus:border-pink-600"
                      />
                    </label>
                    {sypDeductedPreview && (
                      <div className="text-[11px] font-extrabold text-pink-800">
                        يُخصم من الصندوق: {formatMoney(sypDeductedPreview)}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="ملاحظة على فاتورة الشراء (اختياري)"
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 outline-none focus:border-pink-600"
            />

            <div className="flex items-center justify-between pt-1">
              <span className="font-bold text-slate-700">إجمالي فاتورة الشراء</span>
              <div className="text-left">
                <div className="text-lg font-extrabold text-pink-700">
                  {formatMoney(money(totalPurchaseMinor, currency))}
                </div>
                {totalSypEquiv && (
                  <div className="text-[11px] font-semibold text-slate-500">
                    ≈ {formatMoney(totalSypEquiv)}
                  </div>
                )}
              </div>
            </div>
          </div>

          {error && (
            <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
              {error}
            </p>
          )}

          <div className="flex gap-2">
            <button
              type="submit"
              disabled={saving || draftLines.length === 0}
              className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-pink-700 px-4 py-3 text-sm font-bold text-white hover:bg-pink-800 disabled:opacity-50"
            >
              <CheckCircle2 className="h-4 w-4" />
              {saving ? 'جاري الحفظ...' : 'اعتماد فاتورة الشراء'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-300 px-4 py-3 text-sm font-semibold text-slate-700"
            >
              إلغاء
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
