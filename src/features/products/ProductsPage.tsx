import { useLiveQuery } from "dexie-react-hooks";
import {
  AlertTriangle,
  ClipboardCheck,
  FileSpreadsheet,
  FolderKanban,
  Pencil,
  Percent,
  Plus,
  Search,
  Sparkles,
  Tag,
  X,
} from "lucide-react";
import { lazy, Suspense, useMemo, useState } from "react";
import {
  formatMoney,
  formatQuantity,
  fromMajorUnits,
  matchesSearchTokens,
  money,
  productAmountToSyp,
  productAmountToUsd,
  sumMoney,
  type Money,
} from "../../core/index.ts";
import {
  createProductWithOpeningStock,
  listCategoriesWithCounts,
  listProductsWithStock,
  type ProductWithStock,
  type ShopSettings,
} from "../../db/index.ts";
import { BulkPriceModal } from "./BulkPriceModal.tsx";
import { CategoriesModal } from "./CategoriesModal.tsx";
import { ProductFormModal } from "./ProductFormModal.tsx";
import { StockAdjustModal } from "./StockAdjustModal.tsx";
import { useLicense } from "../license/licenseContextValue.ts";

const ImportProductsModal = lazy(() =>
  import("./ImportProductsModal.tsx").then((m) => ({
    default: m.ImportProductsModal,
  })),
);

interface ProductsPageProps {
  settings: ShopSettings;
}

function isLowStock(p: ProductWithStock): boolean {
  return p.minStockBase > 0 && p.stockBase <= p.minStockBase;
}

export function ProductsPage({ settings }: ProductsPageProps) {
  const { requireWrite } = useLicense();
  const products = useLiveQuery(() => listProductsWithStock(), [], []);
  const categories = useLiveQuery(() => listCategoriesWithCounts(), [], []);

  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>("all");
  const [onlyLowStock, setOnlyLowStock] = useState(false);

  const [formTarget, setFormTarget] = useState<{
    open: boolean;
    product: ProductWithStock | null;
  }>({
    open: false,
    product: null,
  });
  const [adjustProduct, setAdjustProduct] = useState<ProductWithStock | null>(
    null,
  );
  const [showCategories, setShowCategories] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [showBulkPrice, setShowBulkPrice] = useState(false);

  const lowStockCount = useMemo(
    () => products.filter(isLowStock).length,
    [products],
  );

  const estimatedInventorySyp = useMemo(() => {
    const items: Money[] = products.map((p) => {
      const unitBase =
        p.costPricePiasters > 0 ? p.costPricePiasters : p.salePricePiasters;
      const sypUnit = productAmountToSyp(
        unitBase,
        p,
        settings.sypPiastersPerUsd,
        settings.roundingStepPiasters,
      );
      return money(sypUnit.amount * Math.max(0, p.stockBase), "SYP");
    });
    return sumMoney(items, "SYP");
  }, [products, settings.sypPiastersPerUsd, settings.roundingStepPiasters]);

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      if (selectedCategoryId !== "all" && p.categoryId !== selectedCategoryId) {
        return false;
      }
      if (onlyLowStock && !isLowStock(p)) {
        return false;
      }
      return matchesSearchTokens(
        searchQuery,
        p.name,
        p.categoryName,
        p.barcode,
      );
    });
  }, [products, selectedCategoryId, onlyLowStock, searchQuery]);

  async function handleSeedSamples() {
    if (!requireWrite()) return;
    await createProductWithOpeningStock({
      name: "تيشيرت قطن أوفرسايز - أسود (L)",
      barcode: "6281000000012",
      categoryName: "رجالي",
      saleMode: "piece",
      salePricePiasters: fromMajorUnits("12", "USD").amount,
      costPricePiasters: fromMajorUnits("8", "USD").amount,
      currency: "USD",
      openingStockBase: 15,
      minStockBase: 3,
    });
    await createProductWithOpeningStock({
      name: "بنطلون جينز كاجوال - أزرق (32)",
      barcode: "6281000000029",
      categoryName: "رجالي",
      saleMode: "piece",
      salePricePiasters: fromMajorUnits("18", "USD").amount,
      costPricePiasters: fromMajorUnits("13", "USD").amount,
      currency: "USD",
      openingStockBase: 10,
      minStockBase: 3,
    });
    await createProductWithOpeningStock({
      name: "بلوزة نسائية صيفي - أبيض (M)",
      barcode: "6281000000045",
      categoryName: "نسائي",
      saleMode: "piece",
      salePricePiasters: fromMajorUnits("14", "USD").amount,
      costPricePiasters: fromMajorUnits("9.5", "USD").amount,
      currency: "USD",
      openingStockBase: 4,
      minStockBase: 5,
    });
  }

  return (
    <div className="space-y-4">
      <section className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-xs">
          <div className="text-[11px] font-semibold text-slate-500">
            الأصناف
          </div>
          <div className="mt-0.5 text-lg font-extrabold text-slate-900">
            {products.length}
          </div>
        </div>

        <button
          type="button"
          onClick={() => setOnlyLowStock((prev) => !prev)}
          className={`rounded-2xl border p-3 text-right shadow-xs transition ${
            onlyLowStock
              ? "border-amber-400 bg-amber-50"
              : "border-slate-200 bg-white hover:bg-slate-50"
          }`}
        >
          <div className="text-[11px] font-semibold text-slate-500">
            نقص مخزون
          </div>
          <div
            className={`mt-0.5 text-lg font-extrabold ${
              lowStockCount > 0 ? "text-amber-700" : "text-slate-900"
            }`}
          >
            {lowStockCount}
          </div>
        </button>

        <div className="col-span-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-xs sm:col-span-1">
          <div className="text-[11px] font-semibold text-slate-500">
            قيمة المخزون
          </div>
          <div className="mt-0.5 break-words text-base font-extrabold text-pink-700 sm:text-sm">
            {formatMoney(estimatedInventorySyp)}
          </div>
        </div>
      </section>

      <section className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => {
            if (requireWrite()) setFormTarget({ open: true, product: null });
          }}
          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-pink-700 px-3.5 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-pink-800 active:scale-[0.99] sm:flex-none"
        >
          <Plus className="h-4 w-4" />
          صنف جديد
        </button>

        <button
          type="button"
          onClick={() => {
            if (requireWrite()) setShowImport(true);
          }}
          className="inline-flex items-center gap-1.5 rounded-xl border border-pink-200 bg-pink-50 px-3 py-2.5 text-xs font-bold text-pink-800 hover:bg-pink-100"
        >
          <FileSpreadsheet className="h-4 w-4" />
          استيراد Excel
        </button>

        <button
          type="button"
          onClick={() => {
            if (requireWrite()) setShowCategories(true);
          }}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
        >
          <FolderKanban className="h-4 w-4" />
          الأقسام
        </button>

        <button
          type="button"
          onClick={() => {
            if (requireWrite()) setShowBulkPrice(true);
          }}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
        >
          <Percent className="h-4 w-4" />
          تعديل أسعار
        </button>
      </section>

      <section className="space-y-2.5">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="ابحث بالاسم، القسم، أو الباركود..."
            className="w-full rounded-2xl border border-slate-200 bg-white py-2.5 pr-9 pl-9 text-sm shadow-xs outline-none focus:border-pink-600"
          />
          {searchQuery && (
            <button
              type="button"
              aria-label="مسح البحث"
              onClick={() => setSearchQuery("")}
              className="absolute top-1/2 left-2.5 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:bg-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="flex gap-1.5 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => {
              setSelectedCategoryId("all");
              setOnlyLowStock(false);
            }}
            className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-bold transition ${
              selectedCategoryId === "all" && !onlyLowStock
                ? "bg-pink-700 text-white"
                : "bg-white text-slate-600 ring-1 ring-slate-200"
            }`}
          >
            الكل ({products.length})
          </button>

          {lowStockCount > 0 && (
            <button
              type="button"
              onClick={() => setOnlyLowStock((prev) => !prev)}
              className={`inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-xs font-bold transition ${
                onlyLowStock
                  ? "bg-amber-600 text-white"
                  : "bg-amber-50 text-amber-800 ring-1 ring-amber-200"
              }`}
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              قارب على النفاد ({lowStockCount})
            </button>
          )}

          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCategoryId(cat.id)}
              className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-bold transition ${
                selectedCategoryId === cat.id
                  ? "bg-pink-700 text-white"
                  : "bg-white text-slate-600 ring-1 ring-slate-200"
              }`}
            >
              {cat.name} ({cat.productCount})
            </button>
          ))}
        </div>
      </section>

      {products.length === 0 ? (
        <div className="space-y-3 rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
          <div className="text-sm font-bold text-slate-800">
            قائمة الأصناف فارغة
          </div>
          <p className="text-xs text-slate-500">
            ابدأ بإضافة صنف جديد، أو استورد ملف جرد Excel من المحل، أو أضف
            أصنافاً تجريبية.
          </p>
          <div className="flex flex-wrap justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                if (requireWrite()) setShowImport(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-pink-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-pink-800"
            >
              <FileSpreadsheet className="h-4 w-4" />
              استيراد Excel
            </button>
            <button
              type="button"
              onClick={() => void handleSeedSamples()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-pink-50 px-3.5 py-2 text-xs font-bold text-pink-800 ring-1 ring-pink-200 hover:bg-pink-100"
            >
              <Sparkles className="h-4 w-4" />
              إضافة أصناف تجريبية
            </button>
          </div>
        </div>
      ) : filteredProducts.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          لا توجد أصناف تطابق البحث أو التصفية الحالية.
        </div>
      ) : (
        <div className="space-y-2">
          {filteredProducts.map((product) => {
            const low = isLowStock(product);
            const outOfStock = product.stockBase <= 0;
            const sypToday = productAmountToSyp(
              product.salePricePiasters,
              product,
              settings.sypPiastersPerUsd,
              settings.roundingStepPiasters,
            );
            const usdValue = productAmountToUsd(
              product.salePricePiasters,
              product,
              settings.sypPiastersPerUsd,
            );

            return (
              <article
                key={product.id}
                className={`rounded-2xl border bg-white p-3.5 shadow-xs ${
                  low ? "border-amber-300" : "border-slate-200"
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h3 className="truncate text-sm font-extrabold text-slate-900">
                        {product.name}
                      </h3>
                      {low && (
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            outOfStock
                              ? "bg-rose-100 text-rose-800"
                              : "bg-amber-100 text-amber-800"
                          }`}
                        >
                          <AlertTriangle className="h-3 w-3" />
                          {outOfStock ? "نفد" : "قارب على النفاد"}
                        </span>
                      )}
                    </div>

                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                      <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
                        <Tag className="h-3 w-3" />
                        {product.categoryName}
                      </span>
                      <span>بالقطعة</span>
                      <span>•</span>
                      <span
                        className={`font-bold ${
                          outOfStock
                            ? "text-rose-700"
                            : low
                              ? "text-amber-700"
                              : "text-slate-800"
                        }`}
                      >
                        المتاح:{" "}
                        {formatQuantity(product.stockBase, product.saleMode)}
                      </span>
                      {product.barcode && (
                        <>
                          <span>•</span>
                          <span className="font-mono text-[11px]" dir="ltr">
                            {product.barcode}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="shrink-0 text-left">
                    <div className="text-sm font-extrabold text-pink-700">
                      {formatMoney(sypToday)}
                    </div>
                    <div
                      className="text-[11px] font-semibold text-slate-500"
                      dir="ltr"
                    >
                      {formatMoney(usdValue)}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      للقطعة
                    </div>
                  </div>
                </div>

                <div className="mt-2.5 flex items-center justify-end gap-1.5 border-t border-slate-100 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (requireWrite()) setAdjustProduct(product);
                    }}
                    className="inline-flex items-center gap-1 rounded-xl bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-200"
                  >
                    <ClipboardCheck className="h-3.5 w-3.5" />
                    جرد
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (requireWrite())
                        setFormTarget({ open: true, product });
                    }}
                    className="inline-flex items-center gap-1 rounded-xl bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-200"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    تعديل
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {formTarget.open && (
        <ProductFormModal
          product={formTarget.product}
          settings={settings}
          categories={categories}
          onClose={() => setFormTarget({ open: false, product: null })}
        />
      )}

      {adjustProduct && (
        <StockAdjustModal
          product={adjustProduct}
          onClose={() => setAdjustProduct(null)}
        />
      )}

      {showCategories && (
        <CategoriesModal
          categories={categories}
          onClose={() => setShowCategories(false)}
        />
      )}

      {showBulkPrice && (
        <BulkPriceModal
          categories={categories}
          totalProducts={products.length}
          onClose={() => setShowBulkPrice(false)}
        />
      )}

      {showImport && (
        <Suspense
          fallback={
            <div className="fixed inset-0 z-30 flex items-center justify-center bg-slate-900/50 p-4">
              <div className="rounded-2xl bg-white px-5 py-4 text-sm font-bold text-slate-700 shadow-lg">
                جاري تجهيز أداة الاستيراد...
              </div>
            </div>
          }
        >
          <ImportProductsModal
            existingProducts={products}
            onClose={() => setShowImport(false)}
          />
        </Suspense>
      )}
    </div>
  );
}
