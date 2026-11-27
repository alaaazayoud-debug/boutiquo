import { Archive, X } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import {
  convertCurrency,
  formatMoney,
  formatQuantity,
  fromMajorUnits,
  money,
  parseScaledInt,
  productAmountToSyp,
  productAmountToUsd,
  toMajorUnits,
  type Currency,
} from '../../core/index.ts'
import {
  archiveProduct,
  createProductWithOpeningStock,
  updateProduct,
  type CategoryWithCount,
  type ProductWithStock,
  type ShopSettings,
} from '../../db/index.ts'

interface ProductFormModalProps {
  product: ProductWithStock | null
  settings: ShopSettings
  categories: readonly CategoryWithCount[]
  onClose: () => void
}

/** Shows a stored product amount in its entry currency at today's exchange rate. */
function initialAmountString(
  amount: number,
  product: ProductWithStock,
  rate: number,
): string {
  if (!amount) return ''
  const value =
    product.currency === 'USD'
      ? productAmountToUsd(amount, product, rate)
      : productAmountToSyp(amount, product, rate)
  return String(toMajorUnits(value))
}

function convertAmountText(text: string, from: Currency, to: Currency, rate: number): string {
  if (!text.trim() || from === to) return text
  try {
    const parsed = fromMajorUnits(text, from, { allowNegative: false })
    return String(toMajorUnits(convertCurrency(parsed, to, rate)))
  } catch {
    return text
  }
}

/** Live hint: the other-currency equivalent of a typed price. */
function equivalentHint(text: string, currency: Currency, rate: number): string | null {
  if (!text.trim()) return null
  try {
    const parsed = fromMajorUnits(text, currency, { allowNegative: false })
    const other = convertCurrency(parsed, currency === 'USD' ? 'SYP' : 'USD', rate)
    return `≈ ${formatMoney(other)}`
  } catch {
    return null
  }
}

export function ProductFormModal({ product, settings, categories, onClose }: ProductFormModalProps) {
  const isEditing = Boolean(product)
  const rate = settings.sypPiastersPerUsd

  const [name, setName] = useState(product?.name ?? '')
  const [barcode, setBarcode] = useState(product?.barcode ?? '')
  const [categoryName, setCategoryName] = useState(
    product?.categoryName ?? categories[0]?.name ?? 'عام',
  )
  const [currency, setCurrency] = useState<Currency>(product?.currency ?? 'USD')
  const [salePrice, setSalePrice] = useState(
    product ? initialAmountString(product.salePricePiasters, product, rate) : '',
  )
  const [costPrice, setCostPrice] = useState(
    product && product.costPricePiasters > 0
      ? initialAmountString(product.costPricePiasters, product, rate)
      : '',
  )
  const [openingQty, setOpeningQty] = useState('')
  const [minStock, setMinStock] = useState(
    product && product.minStockBase > 0 ? String(product.minStockBase) : '',
  )
  const [confirmArchive, setConfirmArchive] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  function switchCurrency(next: Currency) {
    if (next === currency) return
    setSalePrice((t) => convertAmountText(t, currency, next, rate))
    setCostPrice((t) => convertAmountText(t, currency, next, rate))
    setCurrency(next)
  }

  const saleHint = equivalentHint(salePrice, currency, rate)
  const costHint = equivalentHint(costPrice, currency, rate)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setSaving(true)

    try {
      const saleMoney = fromMajorUnits(salePrice, currency, { allowNegative: false })
      const costMoney = costPrice.trim()
        ? fromMajorUnits(costPrice, currency, { allowNegative: false })
        : money(0, currency)
      const minStockBase = minStock.trim()
        ? parseScaledInt(minStock, 0, { allowNegative: false, label: 'الحد الأدنى' })
        : 0

      if (product) {
        await updateProduct(product.id, {
          name,
          barcode,
          categoryName,
          saleMode: 'piece',
          salePricePiasters: saleMoney.amount,
          costPricePiasters: costMoney.amount,
          currency,
          minStockBase,
        })
      } else {
        const qtyText = openingQty.trim() || '0'
        const openingStockBase = parseScaledInt(qtyText, 0, {
          allowNegative: false,
          label: 'الكمية',
        })

        await createProductWithOpeningStock({
          name,
          barcode,
          categoryName,
          saleMode: 'piece',
          salePricePiasters: saleMoney.amount,
          costPricePiasters: costMoney.amount,
          currency,
          openingStockBase,
          minStockBase,
        })
      }

      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر حفظ الصنف، تحقق من القيم')
    } finally {
      setSaving(false)
    }
  }

  async function handleArchive() {
    if (!product) return
    setSaving(true)
    setError(null)
    try {
      await archiveProduct(product.id)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر أرشفة الصنف')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-30 flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4">
      <div className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:rounded-3xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-extrabold text-slate-900">
            {isEditing ? 'تعديل صنف' : 'إضافة صنف جديد'}
          </h2>
          <button
            type="button"
            aria-label="إغلاق"
            onClick={onClose}
            className="rounded-xl p-1.5 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="block sm:col-span-2">
            <span className="mb-1 block text-xs font-semibold text-slate-600">اسم الصنف *</span>
            <input
              required
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="مثال: زيت دوار الشمس 1.8 لتر"
              className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm outline-none focus:border-pink-600 focus:bg-white"
            />
          </label>

          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-slate-600">القسم *</span>
            <input
              required
              list="boutiquo-categories-list"
              value={categoryName}
              onChange={(e) => setCategoryName(e.target.value)}
              placeholder="بهارات"
              className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm outline-none focus:border-pink-600 focus:bg-white"
            />
            <datalist id="boutiquo-categories-list">
              {categories.map((cat) => (
                <option key={cat.id} value={cat.name} />
              ))}
            </datalist>
          </label>

          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-slate-600">الباركود (اختياري)</span>
            <input
              value={barcode}
              onChange={(e) => setBarcode(e.target.value)}
              placeholder="628100..."
              dir="ltr"
              className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm outline-none focus:border-pink-600 focus:bg-white"
            />
          </label>

          <div>
            <span className="mb-1 block text-xs font-semibold text-slate-600">عملة التسعير</span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => switchCurrency('SYP')}
                className={`rounded-xl border px-3 py-2.5 text-xs font-semibold transition ${
                  currency === 'SYP'
                    ? 'border-pink-600 bg-pink-50 text-pink-800'
                    : 'border-slate-300 bg-white text-slate-600'
                }`}
              >
                ليرة (ل.س)
              </button>
              <button
                type="button"
                onClick={() => switchCurrency('USD')}
                className={`rounded-xl border px-3 py-2.5 text-xs font-semibold transition ${
                  currency === 'USD'
                    ? 'border-pink-600 bg-pink-50 text-pink-800'
                    : 'border-slate-300 bg-white text-slate-600'
                }`}
              >
                دولار ($)
              </button>
            </div>
          </div>

          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-slate-600">
              سعر القطعة *
            </span>
            <input
              required
              inputMode="decimal"
              value={salePrice}
              onChange={(e) => setSalePrice(e.target.value)}
              placeholder="450"
              className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm outline-none focus:border-pink-600 focus:bg-white"
            />
            {saleHint && (
              <span className="mt-1 block text-[11px] font-semibold text-slate-500">{saleHint}</span>
            )}
          </label>

          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-slate-600">
              سعر الشراء (اختياري)
            </span>
            <input
              inputMode="decimal"
              value={costPrice}
              onChange={(e) => setCostPrice(e.target.value)}
              placeholder="400"
              className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm outline-none focus:border-pink-600 focus:bg-white"
            />
            {costHint && (
              <span className="mt-1 block text-[11px] font-semibold text-slate-500">{costHint}</span>
            )}
          </label>

          <p className="rounded-xl bg-pink-50 px-3 py-2 text-[11px] font-medium text-pink-900 sm:col-span-2">
            السعر محفوظ بالدولار كأساس 💵 — إذا أدخلته بالليرة يتحول للدولار بسعر اليوم (
            <span dir="ltr">1$ = {formatMoney(money(rate))}</span>) ويتغيّر سعر البيع بالليرة
            تلقائياً عند تعديل سعر الصرف.
          </p>

          {!isEditing ? (
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-slate-600">
                الكمية الموجودة (قطعة)
              </span>
              <input
                inputMode="decimal"
                value={openingQty}
                onChange={(e) => setOpeningQty(e.target.value)}
                placeholder="24"
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm outline-none focus:border-pink-600 focus:bg-white"
              />
            </label>
          ) : (
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
              <div className="font-semibold text-slate-800">
                الرصيد الحالي: {formatQuantity(product!.stockBase, product!.saleMode)}
              </div>
              <div className="mt-0.5 text-[11px]">لتغيير الرصيد استخدم زر &quot;جرد&quot; لضمان صحة الحركات.</div>
            </div>
          )}

          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-slate-600">
              حد التنبيه (قطعة)
            </span>
            <input
              inputMode="decimal"
              value={minStock}
              onChange={(e) => setMinStock(e.target.value)}
              placeholder="5"
              className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm outline-none focus:border-pink-600 focus:bg-white"
            />
          </label>

          {error && (
            <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 sm:col-span-2">
              {error}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-2 sm:col-span-2">
            <button
              type="submit"
              disabled={saving}
              className="flex-1 rounded-xl bg-pink-700 px-4 py-3 text-sm font-bold text-white shadow-sm hover:bg-pink-800 disabled:opacity-50"
            >
              {saving ? 'جاري الحفظ...' : isEditing ? 'حفظ التعديلات' : 'إضافة الصنف'}
            </button>

            {isEditing && !confirmArchive && (
              <button
                type="button"
                onClick={() => setConfirmArchive(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-3 text-xs font-bold text-rose-700 hover:bg-rose-100"
              >
                <Archive className="h-4 w-4" />
                حذف
              </button>
            )}
          </div>

          {isEditing && confirmArchive && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs sm:col-span-2">
              <span className="font-semibold text-rose-900">تأكيد أرشفة الصنف وإخفائه من القائمة؟</span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleArchive()}
                  className="rounded-lg bg-rose-600 px-3 py-1.5 font-bold text-white hover:bg-rose-700"
                >
                  تأكيد
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmArchive(false)}
                  className="rounded-lg bg-white px-3 py-1.5 font-semibold text-slate-700"
                >
                  إلغاء
                </button>
              </div>
            </div>
          )}
        </form>
      </div>
    </div>
  )
}

