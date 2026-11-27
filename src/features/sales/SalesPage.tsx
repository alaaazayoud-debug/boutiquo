import { useLiveQuery } from 'dexie-react-hooks'
import {
  AlertTriangle,
  Barcode,
  PauseCircle,
  Package,
  Plus,
  Search,
  ShoppingCart,
  Trash2,
  X,
} from 'lucide-react'
import { useMemo, useState, type FormEvent } from 'react'
import {
  buildInvoiceLine,
  formatMoney,
  formatQuantity,
  fromMajorUnits,
  matchesSearchTokens,
  money,
  productAmountToSyp,
  type InvoiceLine,
} from '../../core/index.ts'
import {
  createSaleInvoice,
  deleteHeldCart,
  listCategoriesWithCounts,
  listCustomersWithBalances,
  listHeldCarts,
  listProductsWithStock,
  saveHeldCart,
  type HeldCartRecord,
  type InvoiceRecord,
  type ProductWithStock,
  type ShopSettings,
} from '../../db/index.ts'
import { ReceiptModal } from '../invoices/ReceiptModal.tsx'
import { useLicense } from '../license/licenseContextValue.ts'
import { CartPanel, type CheckoutSubmitPayload } from './CartPanel.tsx'

interface SalesPageProps {
  settings: ShopSettings
  onGoToProducts: () => void
}

export function SalesPage({ settings, onGoToProducts }: SalesPageProps) {
  const { requireWrite } = useLicense()
  const products = useLiveQuery(() => listProductsWithStock(), [], [])
  const categories = useLiveQuery(() => listCategoriesWithCounts(), [], [])
  const customers = useLiveQuery(() => listCustomersWithBalances(), [], [])
  const heldCarts = useLiveQuery(() => listHeldCarts(), [], [])

  const [query, setQuery] = useState('')
  const [selectedCategoryId, setSelectedCategoryId] = useState('all')
  const [cartLines, setCartLines] = useState<InvoiceLine[]>([])
  const [discountInput, setDiscountInput] = useState('')
  const [mobileCartOpen, setMobileCartOpen] = useState(false)

  const [completedReceipt, setCompletedReceipt] = useState<InvoiceRecord | null>(null)
  const [feedback, setFeedback] = useState<string | null>(null)

  function getResolvedUnitPrice(p: ProductWithStock): number {
    return productAmountToSyp(
      p.salePricePiasters,
      p,
      settings.sypPiastersPerUsd,
      settings.roundingStepPiasters,
    ).amount
  }

  function getResolvedUnitCost(p: ProductWithStock): number {
    if (p.costPricePiasters <= 0) return 0
    return productAmountToSyp(p.costPricePiasters, p, settings.sypPiastersPerUsd, 1).amount
  }

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      if (selectedCategoryId !== 'all' && p.categoryId !== selectedCategoryId) return false
      return matchesSearchTokens(query, p.name, p.categoryName, p.barcode)
    })
  }, [products, selectedCategoryId, query])

  const cartQtyByProduct = useMemo(() => {
    const map = new Map<string, number>()
    for (const line of cartLines) {
      map.set(line.productId, (map.get(line.productId) ?? 0) + line.quantityBase)
    }
    return map
  }, [cartLines])

  function addPieceProduct(product: ProductWithStock) {
    const unitPrice = getResolvedUnitPrice(product)
    const unitCost = getResolvedUnitCost(product)

    setCartLines((prev) => {
      const existingIdx = prev.findIndex(
        (l) => l.productId === product.id && l.saleMode === 'piece',
      )
      if (existingIdx >= 0) {
        const existing = prev[existingIdx]!
        const updated = buildInvoiceLine({
          productId: product.id,
          productName: product.name,
          saleMode: 'piece',
          entryMode: 'piece',
          unitPriceSypPiasters: existing.unitPricePiasters,
          unitCostSypPiasters: existing.unitCostPiasters,
          quantityBase: existing.quantityBase + 1,
        })
        return prev.map((l, idx) =>
          idx === existingIdx ? { ...updated, lineId: existing.lineId } : l,
        )
      }

      return [
        ...prev,
        buildInvoiceLine({
          productId: product.id,
          productName: product.name,
          saleMode: 'piece',
          entryMode: 'piece',
          unitPriceSypPiasters: unitPrice,
          unitCostSypPiasters: unitCost,
          quantityBase: 1,
        }),
      ]
    })
    setFeedback(`تمت إضافة: ${product.name}`)
  }

  function handleProductTap(product: ProductWithStock) {
    addPieceProduct(product)
  }

  function handleSearchSubmit(e: FormEvent) {
    e.preventDefault()
    const trimmed = query.trim()
    if (!trimmed) return

    const exactBarcode = products.find((p) => p.barcode && p.barcode === trimmed)
    const target = exactBarcode ?? (filteredProducts.length === 1 ? filteredProducts[0] : undefined)
    if (target) {
      handleProductTap(target)
      setQuery('')
    }
  }

  function handleIncrementPiece(lineId: string) {
    setCartLines((prev) =>
      prev.map((l) => {
        if (l.lineId !== lineId || l.saleMode !== 'piece') return l
        const updated = buildInvoiceLine({
          productId: l.productId,
          productName: l.productName,
          saleMode: 'piece',
          entryMode: 'piece',
          unitPriceSypPiasters: l.unitPricePiasters,
          unitCostSypPiasters: l.unitCostPiasters,
          quantityBase: l.quantityBase + 1,
        })
        return { ...updated, lineId: l.lineId }
      }),
    )
  }

  function handleDecrementPiece(lineId: string) {
    setCartLines((prev) =>
      prev.flatMap((l) => {
        if (l.lineId !== lineId || l.saleMode !== 'piece') return [l]
        if (l.quantityBase <= 1) return []
        const updated = buildInvoiceLine({
          productId: l.productId,
          productName: l.productName,
          saleMode: 'piece',
          entryMode: 'piece',
          unitPriceSypPiasters: l.unitPricePiasters,
          unitCostSypPiasters: l.unitCostPiasters,
          quantityBase: l.quantityBase - 1,
        })
        return [{ ...updated, lineId: l.lineId }]
      }),
    )
  }

  async function handleHoldCart(customerName?: string) {
    if (cartLines.length === 0) return
    let discountPiasters = 0
    try {
      if (discountInput.trim()) {
        discountPiasters = fromMajorUnits(discountInput, 'SYP', { allowNegative: false }).amount
      }
    } catch {
      discountPiasters = 0
    }
    const timeLabel = new Date().toLocaleTimeString('ar-SY', {
      hour: '2-digit',
      minute: '2-digit',
    })
    const label = customerName?.trim()
      ? `${customerName.trim()} (${timeLabel})`
      : `سلة معلّقة ${timeLabel}`

    await saveHeldCart({
      label,
      customerName,
      discountPiasters,
      lines: cartLines,
    })
    setCartLines([])
    setDiscountInput('')
    setMobileCartOpen(false)
    setFeedback('تم تعليق السلة مؤقتاً')
  }

  async function handleRestoreHeldCart(held: HeldCartRecord) {
    setCartLines(held.lines)
    setDiscountInput(held.discountPiasters > 0 ? String(held.discountPiasters / 100) : '')
    await deleteHeldCart(held.id)
    setMobileCartOpen(true)
  }

  async function handleCheckout(payload: CheckoutSubmitPayload) {
    if (!requireWrite()) return
    const invoice = await createSaleInvoice({
      lines: cartLines,
      discountPiasters: payload.discountPiasters,
      paymentType: payload.paymentType,
      customerId: payload.customerId,
      newCustomerName: payload.newCustomerName,
      newCustomerPhone: payload.newCustomerPhone,
      paidPiasters: payload.paidPiasters,
      note: payload.note,
      settings,
    })

    setCartLines([])
    setDiscountInput('')
    setMobileCartOpen(false)
    setCompletedReceipt(invoice)
  }

  const cartSubtotal = cartLines.reduce((s, l) => s + l.lineTotalPiasters, 0)

  if (products.length === 0) {
    return (
      <div className="space-y-3 rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
        <Package className="mx-auto h-10 w-10 text-slate-300" />
        <h2 className="text-base font-extrabold text-slate-900">لا توجد أصناف للبيع بعد</h2>
        <p className="text-xs text-slate-500">
          أضف أصناف المحل أو استورد ملف Excel أولاً لتظهر هنا على شاشة البيع.
        </p>
        <button
          type="button"
          onClick={onGoToProducts}
          className="inline-flex items-center gap-1.5 rounded-xl bg-pink-700 px-4 py-2.5 text-xs font-bold text-white hover:bg-pink-800"
        >
          <Plus className="h-4 w-4" />
          الانتقال للأصناف
        </button>
      </div>
    )
  }

  return (
    <div className="lg:grid lg:grid-cols-[1fr_360px] lg:items-start lg:gap-4">
      <div className="space-y-3">
        {heldCarts.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            <span className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-amber-800">
              <PauseCircle className="h-4 w-4" />
              المعلّقة:
            </span>
            {heldCarts.map((held) => (
              <div
                key={held.id}
                className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-950"
              >
                <button
                  type="button"
                  onClick={() => void handleRestoreHeldCart(held)}
                  className="hover:underline"
                >
                  {held.label} ({held.lines.length})
                </button>
                <button
                  type="button"
                  aria-label="حذف السلة المعلقة"
                  onClick={() => void deleteHeldCart(held.id)}
                  className="rounded p-0.5 text-amber-700 hover:bg-amber-200"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        )}

        <form onSubmit={handleSearchSubmit} className="relative">
          <Search className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ابحث بالاسم أو امسح الباركود + Enter..."
            className="w-full rounded-2xl border border-slate-200 bg-white py-2.5 pr-9 pl-10 text-sm shadow-xs outline-none focus:border-pink-600"
          />
          {query ? (
            <button
              type="button"
              aria-label="مسح"
              onClick={() => setQuery('')}
              className="absolute top-1/2 left-2.5 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:bg-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
          ) : (
            <Barcode className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          )}
        </form>

        <div className="flex gap-1.5 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setSelectedCategoryId('all')}
            className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-bold transition ${
              selectedCategoryId === 'all'
                ? 'bg-pink-700 text-white'
                : 'bg-white text-slate-600 ring-1 ring-slate-200'
            }`}
          >
            الكل ({products.length})
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCategoryId(cat.id)}
              className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-bold transition ${
                selectedCategoryId === cat.id
                  ? 'bg-pink-700 text-white'
                  : 'bg-white text-slate-600 ring-1 ring-slate-200'
              }`}
            >
              {cat.name}
            </button>
          ))}
        </div>

        {feedback && (
          <div className="rounded-xl bg-pink-50 px-3 py-1.5 text-xs font-bold text-pink-800">
            {feedback}
          </div>
        )}

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {filteredProducts.map((product) => {
            const sypPrice = getResolvedUnitPrice(product)
            const inCartQty = cartQtyByProduct.get(product.id) ?? 0
            const low = product.minStockBase > 0 && product.stockBase <= product.minStockBase

            return (
              <button
                key={product.id}
                type="button"
                onClick={() => handleProductTap(product)}
                className={`relative flex flex-col justify-between rounded-2xl border bg-white p-3 text-right shadow-xs transition active:scale-[0.98] ${
                  inCartQty > 0
                    ? 'border-pink-500 ring-1 ring-pink-200'
                    : 'border-slate-200 hover:border-pink-300'
                }`}
              >
                {inCartQty > 0 && (
                  <span className="absolute top-2 left-2 rounded-full bg-pink-700 px-2 py-0.5 text-[10px] font-extrabold text-white">
                    {formatQuantity(inCartQty, product.saleMode)}
                  </span>
                )}

                <div className="pl-8">
                  <div className="line-clamp-2 text-xs font-extrabold text-slate-900">
                    {product.name}
                  </div>
                  <div className="mt-1 flex items-center gap-1 text-[10px] text-slate-500">
                    <span>{product.categoryName}</span>
                  </div>
                </div>

                <div className="mt-3 flex items-end justify-between gap-1 border-t border-slate-100 pt-2">
                  <div className="text-xs font-extrabold text-pink-700">
                    {formatMoney(money(sypPrice))}
                    <span className="mr-0.5 text-[10px] font-medium text-slate-400">
                      /قطعة
                    </span>
                  </div>
                  <div
                    className={`inline-flex items-center gap-0.5 text-[10px] font-semibold ${
                      product.stockBase <= 0
                        ? 'text-rose-600'
                        : low
                          ? 'text-amber-700'
                          : 'text-slate-400'
                    }`}
                  >
                    {low && <AlertTriangle className="h-3 w-3" />}
                    {formatQuantity(product.stockBase, product.saleMode)}
                  </div>
                </div>
              </button>
            )
          })}
        </div>
      </div>

      {/* Desktop persistent cart panel */}
      <aside className="hidden lg:sticky lg:top-20 lg:block">
        <CartPanel
          lines={cartLines}
          discountInput={discountInput}
          onDiscountChange={setDiscountInput}
          customers={customers}
          onIncrementPiece={handleIncrementPiece}
          onDecrementPiece={handleDecrementPiece}
          onEditWeightLine={() => {}}
          onRemoveLine={(id) => setCartLines((prev) => prev.filter((l) => l.lineId !== id))}
          onClearCart={() => {
            setCartLines([])
            setDiscountInput('')
          }}
          onHoldCart={handleHoldCart}
          onCheckout={handleCheckout}
        />
      </aside>

      {/* Mobile sticky cart summary bar */}
      {cartLines.length > 0 && (
        <div className="fixed inset-x-0 bottom-16 z-20 px-4 lg:hidden">
          <button
            type="button"
            onClick={() => setMobileCartOpen(true)}
            className="mx-auto flex w-full max-w-2xl items-center justify-between rounded-2xl bg-pink-700 px-4 py-3 text-white shadow-lg active:scale-[0.99]"
          >
            <div className="flex items-center gap-2 text-xs font-bold">
              <ShoppingCart className="h-4 w-4" />
              <span>{cartLines.length} بنود في السلة</span>
            </div>
            <div className="text-sm font-extrabold">
              {formatMoney(money(cartSubtotal))} · إتمام البيع
            </div>
          </button>
        </div>
      )}

      {/* Mobile cart sheet */}
      {mobileCartOpen && (
        <div className="fixed inset-0 z-30 flex items-end justify-center bg-slate-900/50 lg:hidden">
          <div className="max-h-[90dvh] w-full overflow-y-auto rounded-t-3xl bg-white p-3">
            <div className="mb-2 flex justify-end">
              <button
                type="button"
                aria-label="إغلاق السلة"
                onClick={() => setMobileCartOpen(false)}
                className="rounded-xl p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <CartPanel
              lines={cartLines}
              discountInput={discountInput}
              onDiscountChange={setDiscountInput}
              customers={customers}
              onIncrementPiece={handleIncrementPiece}
              onDecrementPiece={handleDecrementPiece}
              onEditWeightLine={() => {}}
              onRemoveLine={(id) => setCartLines((prev) => prev.filter((l) => l.lineId !== id))}
              onClearCart={() => {
                setCartLines([])
                setDiscountInput('')
                setMobileCartOpen(false)
              }}
              onHoldCart={handleHoldCart}
              onCheckout={handleCheckout}
            />
          </div>
        </div>
      )}

      {completedReceipt && (
        <ReceiptModal invoice={completedReceipt} onClose={() => setCompletedReceipt(null)} />
      )}
    </div>
  )
}

