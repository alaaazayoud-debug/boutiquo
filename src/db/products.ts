import {
  adjustPriceByPercent,
  assertSafeInt,
  createId,
  money,
  normalizeSearchText,
  productAmountToSyp,
  type Currency,
  type DryRunImportResult,
  type SaleMode,
} from '../core/index.ts'
import { db } from './database.ts'
import { getShopSettings } from './settings.ts'
import type { ProductRecord, ProductWithStock, StockMovementRecord } from './schema.ts'

export interface CreateProductInput {
  name: string
  barcode?: string
  categoryName: string
  saleMode: SaleMode
  salePricePiasters: number
  costPricePiasters: number
  currency?: Currency
  openingStockBase: number
  minStockBase?: number
}

export interface UpdateProductInput {
  name: string
  barcode?: string
  categoryName: string
  saleMode: SaleMode
  salePricePiasters: number
  costPricePiasters: number
  currency: Currency
  minStockBase: number
}

async function resolveOrCreateCategoryInTx(
  rawName: string,
  cache?: Map<string, string>,
): Promise<string> {
  const name = rawName.trim()
  if (!name) {
    throw new Error('اسم القسم مطلوب')
  }

  const norm = normalizeSearchText(name)
  if (cache?.has(norm)) {
    return cache.get(norm)!
  }

  const all = await db.categories.toArray()
  const existing = all.find((c) => normalizeSearchText(c.name) === norm)
  if (existing) {
    cache?.set(norm, existing.id)
    return existing.id
  }

  const now = Date.now()
  const id = createId()
  await db.categories.add({
    id,
    name,
    sortOrder: all.length + 1,
    createdAt: now,
    updatedAt: now,
  })
  cache?.set(norm, id)
  return id
}

async function assertBarcodeUnique(barcode: string | undefined, excludeProductId?: string) {
  const trimmed = barcode?.trim()
  if (!trimmed) return

  const conflict = await db.products
    .where('barcode')
    .equals(trimmed)
    .filter((p) => p.isActive && p.id !== excludeProductId)
    .first()

  if (conflict) {
    throw new Error(`الباركود "${trimmed}" مستخدم بالفعل للصنف "${conflict.name}"`)
  }
}

function validateProductFields(input: {
  name: string
  salePricePiasters: number
  costPricePiasters: number
  minStockBase: number
  openingStockBase?: number
}) {
  if (!input.name.trim()) {
    throw new Error('اسم الصنف مطلوب')
  }
  assertSafeInt(input.salePricePiasters, 'salePricePiasters')
  assertSafeInt(input.costPricePiasters, 'costPricePiasters')
  assertSafeInt(input.minStockBase, 'minStockBase')

  if (input.salePricePiasters < 0 || input.costPricePiasters < 0) {
    throw new RangeError('الأسعار لا يمكن أن تكون سالبة')
  }
  if (input.minStockBase < 0) {
    throw new RangeError('الحد الأدنى لا يمكن أن يكون سالباً')
  }
  if (input.openingStockBase !== undefined) {
    assertSafeInt(input.openingStockBase, 'openingStockBase')
    if (input.openingStockBase < 0) {
      throw new RangeError('الكمية الافتتاحية لا يمكن أن تكون سالبة')
    }
  }
}

export async function getOrCreateCategory(rawName: string): Promise<string> {
  return resolveOrCreateCategoryInTx(rawName)
}

/**
 * Adds a product and records its opening balance as an immutable stock movement.
 */
export async function createProductWithOpeningStock(input: CreateProductInput): Promise<string> {
  const minStockBase = input.minStockBase ?? 0
  validateProductFields({
    name: input.name,
    salePricePiasters: input.salePricePiasters,
    costPricePiasters: input.costPricePiasters,
    minStockBase,
    openingStockBase: input.openingStockBase,
  })

  const now = Date.now()
  const productId = createId()
  const barcode = input.barcode?.trim() || undefined
  const currency = input.currency ?? 'SYP'
  const { sypPiastersPerUsd } = await getShopSettings()

  await db.transaction('rw', [db.categories, db.products, db.stockMovements], async () => {
    await assertBarcodeUnique(barcode)
    const categoryId = await resolveOrCreateCategoryInTx(input.categoryName)

    await db.products.add({
      id: productId,
      name: input.name.trim(),
      barcode,
      categoryId,
      saleMode: input.saleMode,
      salePricePiasters: input.salePricePiasters,
      costPricePiasters: input.costPricePiasters,
      currency,
      pegRate: currency === 'SYP' ? sypPiastersPerUsd : undefined,
      minStockBase,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    })

    if (input.openingStockBase > 0) {
      const unitCostSyp =
        input.costPricePiasters > 0
          ? productAmountToSyp(
              input.costPricePiasters,
              { currency, pegRate: currency === 'SYP' ? sypPiastersPerUsd : undefined },
              sypPiastersPerUsd,
            ).amount
          : 0
      await db.stockMovements.add({
        id: createId(),
        productId,
        type: 'opening',
        quantityDeltaBase: input.openingStockBase,
        unitCostPiasters: unitCostSyp,
        note: 'رصيد افتتاحي',
        createdAt: now,
      })
    }
  })

  return productId
}

export async function updateProduct(productId: string, input: UpdateProductInput): Promise<void> {
  validateProductFields({
    name: input.name,
    salePricePiasters: input.salePricePiasters,
    costPricePiasters: input.costPricePiasters,
    minStockBase: input.minStockBase,
  })

  const barcode = input.barcode?.trim() || undefined
  const now = Date.now()
  const { sypPiastersPerUsd } = await getShopSettings()

  await db.transaction('rw', [db.categories, db.products], async () => {
    const existing = await db.products.get(productId)
    if (!existing) {
      throw new Error('الصنف غير موجود')
    }
    await assertBarcodeUnique(barcode, productId)
    const categoryId = await resolveOrCreateCategoryInTx(input.categoryName)

    await db.products.update(productId, {
      name: input.name.trim(),
      barcode,
      categoryId,
      saleMode: input.saleMode,
      salePricePiasters: input.salePricePiasters,
      costPricePiasters: input.costPricePiasters,
      currency: input.currency,
      pegRate: input.currency === 'SYP' ? sypPiastersPerUsd : undefined,
      minStockBase: input.minStockBase,
      updatedAt: now,
    })
  })
}

export async function archiveProduct(productId: string): Promise<void> {
  await db.products.update(productId, {
    isActive: false,
    updatedAt: Date.now(),
  })
}

/**
 * Adjusts inventory via an append-only 'adjustment' movement matching the physical count.
 */
export async function adjustProductStock(
  productId: string,
  targetCountBase: number,
  note?: string,
): Promise<number> {
  assertSafeInt(targetCountBase, 'targetCountBase')
  if (targetCountBase < 0) {
    throw new RangeError('الكمية الفعلية لا يمكن أن تكون سالبة')
  }

  let delta = 0
  const { sypPiastersPerUsd } = await getShopSettings()
  await db.transaction('rw', [db.products, db.stockMovements], async () => {
    const product = await db.products.get(productId)
    if (!product || !product.isActive) {
      throw new Error('الصنف غير موجود')
    }

    const movements = await db.stockMovements.where('productId').equals(productId).toArray()
    const current = movements.reduce((sum, m) => sum + m.quantityDeltaBase, 0)
    delta = targetCountBase - current

    if (delta !== 0) {
      const now = Date.now()
      const unitCostSyp =
        product.costPricePiasters > 0
          ? productAmountToSyp(product.costPricePiasters, product, sypPiastersPerUsd).amount
          : 0
      await db.stockMovements.add({
        id: createId(),
        productId,
        type: 'adjustment',
        quantityDeltaBase: delta,
        unitCostPiasters: unitCostSyp,
        note: note?.trim() || 'جرد وتسوية يدوية',
        createdAt: now,
      })
      await db.products.update(productId, { updatedAt: now })
    }
  })

  return delta
}

export async function listProductMovements(
  productId: string,
  limit = 25,
): Promise<StockMovementRecord[]> {
  const rows = await db.stockMovements.where('productId').equals(productId).toArray()
  return rows.sort((a, b) => b.createdAt - a.createdAt).slice(0, limit)
}

export async function bulkAdjustPrices(options: {
  categoryId?: string
  percent: string | number
  roundStepPiasters: number
}): Promise<number> {
  let updatedCount = 0
  const now = Date.now()
  const { sypPiastersPerUsd: rate } = await getShopSettings()

  await db.transaction('rw', [db.products], async () => {
    const targets = await db.products
      .filter(
        (p) => p.isActive && (!options.categoryId || p.categoryId === options.categoryId),
      )
      .toArray()

    for (const product of targets) {
      if (product.currency === 'USD') {
        // Dollar prices: adjust in cents (SYP rounding happens at sale time).
        const nextMoney = adjustPriceByPercent(
          money(product.salePricePiasters, 'USD'),
          options.percent,
          1,
        )
        if (nextMoney.amount !== product.salePricePiasters) {
          await db.products.update(product.id, {
            salePricePiasters: nextMoney.amount,
            updatedAt: now,
          })
          updatedCount += 1
        }
        continue
      }

      // SYP-entered prices: re-peg to today's rate, then adjust & round in SYP.
      const basis = { currency: product.currency, pegRate: product.pegRate }
      const saleToday = productAmountToSyp(product.salePricePiasters, basis, rate)
      const costToday = productAmountToSyp(product.costPricePiasters, basis, rate)
      const nextMoney = adjustPriceByPercent(saleToday, options.percent, options.roundStepPiasters)
      await db.products.update(product.id, {
        salePricePiasters: nextMoney.amount,
        costPricePiasters: costToday.amount,
        pegRate: rate,
        updatedAt: now,
      })
      updatedCount += 1
    }
  })

  return updatedCount
}

/**
 * Pegs any SYP product that lacks a `pegRate` (e.g. restored from an old backup)
 * to the current exchange rate so its price starts floating with the dollar.
 */
export async function pegLegacySypProducts(): Promise<number> {
  const { sypPiastersPerUsd } = await getShopSettings()
  return db.products
    .filter((p) => p.currency === 'SYP' && !(p.pegRate && p.pegRate > 0))
    .modify({ pegRate: sypPiastersPerUsd })
}

export interface CommitImportSummary {
  insertedCount: number
  updatedCount: number
  skippedCount: number
}

export async function commitExcelImport(
  dryRun: DryRunImportResult,
  duplicateStrategy: 'skip' | 'update',
): Promise<CommitImportSummary> {
  const summary: CommitImportSummary = {
    insertedCount: 0,
    updatedCount: 0,
    skippedCount: 0,
  }
  const { sypPiastersPerUsd: importRate } = await getShopSettings()

  await db.transaction('rw', [db.categories, db.products, db.stockMovements], async () => {
    const categoryCache = new Map<string, string>()
    const existingCats = await db.categories.toArray()
    for (const cat of existingCats) {
      categoryCache.set(normalizeSearchText(cat.name), cat.id)
    }

    const baseTime = Date.now()
    const newProducts: ProductRecord[] = []
    const newMovements: StockMovementRecord[] = []

    for (let i = 0; i < dryRun.validNew.length; i++) {
      const item = dryRun.validNew[i]!
      const categoryId = await resolveOrCreateCategoryInTx(item.categoryName, categoryCache)
      const productId = createId()
      const ts = baseTime + i

      newProducts.push({
        id: productId,
        name: item.name,
        barcode: item.barcode,
        categoryId,
        saleMode: item.saleMode,
        salePricePiasters: item.salePricePiasters,
        costPricePiasters: item.costPricePiasters,
        currency: item.currency,
        pegRate: item.currency === 'SYP' ? importRate : undefined,
        minStockBase: item.minStockBase,
        isActive: true,
        createdAt: ts,
        updatedAt: ts,
      })

      if (item.openingStockBase > 0) {
        const unitCostSyp =
          item.costPricePiasters > 0
            ? productAmountToSyp(
                item.costPricePiasters,
                { currency: item.currency, pegRate: item.currency === 'SYP' ? importRate : undefined },
                importRate,
              ).amount
            : 0
        newMovements.push({
          id: createId(),
          productId,
          type: 'opening',
          quantityDeltaBase: item.openingStockBase,
          unitCostPiasters: unitCostSyp,
          note: 'استيراد جرد أولي (Excel)',
          createdAt: ts,
        })
      }
    }

    if (newProducts.length > 0) {
      await db.products.bulkAdd(newProducts)
      summary.insertedCount = newProducts.length
    }
    if (newMovements.length > 0) {
      await db.stockMovements.bulkAdd(newMovements)
    }

    if (duplicateStrategy === 'skip') {
      summary.skippedCount = dryRun.duplicates.length
    } else {
      for (const dup of dryRun.duplicates) {
        const categoryId = await resolveOrCreateCategoryInTx(dup.categoryName, categoryCache)
        await db.products.update(dup.existingProductId, {
          name: dup.name,
          barcode: dup.barcode,
          categoryId,
          saleMode: dup.saleMode,
          salePricePiasters: dup.salePricePiasters,
          costPricePiasters: dup.costPricePiasters,
          currency: dup.currency,
          pegRate: dup.currency === 'SYP' ? importRate : undefined,
          minStockBase: dup.minStockBase,
          updatedAt: baseTime,
        })
        summary.updatedCount += 1
      }
    }
  })

  return summary
}

/**
 * Loads all active products along with their category name and computed stock balance.
 */
export async function listProductsWithStock(): Promise<ProductWithStock[]> {
  const [products, categories, movements] = await Promise.all([
    db.products.orderBy('updatedAt').reverse().toArray(),
    db.categories.toArray(),
    db.stockMovements.toArray(),
  ])

  const categoryMap = new Map(categories.map((c) => [c.id, c.name]))
  const stockMap = new Map<string, number>()

  for (const m of movements) {
    stockMap.set(m.productId, (stockMap.get(m.productId) ?? 0) + m.quantityDeltaBase)
  }

  return products
    .filter((p) => p.isActive)
    .map((p) => ({
      ...p,
      categoryName: categoryMap.get(p.categoryId) ?? 'غير مصنف',
      stockBase: stockMap.get(p.id) ?? 0,
    }))
}
