import {
  assertSafeInt,
  calculateLineTotal,
  calculateLineTotalMillis,
  calculateWeightedAverageCost,
  convertCurrency,
  createId,
  formatPurchaseNumber,
  money,
  moneyToProductAmount,
  normalizeSearchText,
  scaleDivRound,
  sumMoney,
  type Currency,
  type PaymentType,
  type SaleMode,
} from '../core/index.ts'
import { db } from './database.ts'
import type { PurchaseLine, PurchaseRecord, StockMovementRecord } from './schema.ts'
import type { ShopSettings } from './settings.ts'

async function nextPurchaseSequence(): Promise<number> {
  const existing = await db.appMeta.get('nextPurchaseSeq')
  const next = typeof existing?.value === 'number' ? existing.value + 1 : 1
  await db.appMeta.put({ key: 'nextPurchaseSeq', value: next, updatedAt: Date.now() })
  return next
}

export interface PurchaseLineInput {
  productId: string
  productName: string
  saleMode: SaleMode
  quantityBase: number
  /** Unit purchase cost in minor units of the purchase invoice currency. */
  unitCostMinor: number
  /** Optional 3-decimal unit purchase cost in 1/1000 of major unit. */
  unitCostMillis?: number
  /** Optional updated sale price in the product's own currency minor units. */
  updatedSalePriceInProductCurrencyMinor?: number
}

export interface CreatePurchaseInvoiceInput {
  supplierId?: string
  newSupplierName?: string
  newSupplierPhone?: string
  supplierInvoiceRef?: string
  currency: Currency
  paymentType: PaymentType
  paidMinor?: number
  /** Currency actually paid out from cash register (defaults to `currency`). */
  cashCurrency?: Currency
  /** Exchange rate (SYP piasters per 1 USD) used when paying across currencies. */
  cashExchangeRateSypPerUsd?: number
  lines: readonly PurchaseLineInput[]
  note?: string
  settings: ShopSettings
}

export async function createPurchaseInvoice(
  input: CreatePurchaseInvoiceInput,
): Promise<PurchaseRecord> {
  if (input.lines.length === 0) {
    throw new Error('فاتورة الشراء فارغة')
  }

  const builtLines: PurchaseLine[] = input.lines.map((line) => {
    assertSafeInt(line.quantityBase, 'quantityBase')
    assertSafeInt(line.unitCostMinor, 'unitCostMinor')
    if (line.quantityBase <= 0) {
      throw new RangeError(`الكمية المشتراة من "${line.productName}" يجب أن تكون أكبر من صفر`)
    }
    if (line.unitCostMinor < 0) {
      throw new RangeError(`سعر الشراء لـ "${line.productName}" لا يمكن أن يكون سالباً`)
    }
    if (line.updatedSalePriceInProductCurrencyMinor !== undefined) {
      assertSafeInt(
        line.updatedSalePriceInProductCurrencyMinor,
        'updatedSalePriceInProductCurrencyMinor',
      )
      if (line.updatedSalePriceInProductCurrencyMinor < 0) {
        throw new RangeError('سعر البيع لا يمكن أن يكون سالباً')
      }
    }

    if (line.unitCostMillis !== undefined) {
      assertSafeInt(line.unitCostMillis, 'unitCostMillis')
      if (line.unitCostMillis < 0) {
        throw new RangeError(`سعر الشراء لـ "${line.productName}" لا يمكن أن يكون سالباً`)
      }
    }

    const lineTotal =
      line.unitCostMillis !== undefined
        ? calculateLineTotalMillis(
            line.unitCostMillis,
            input.currency,
            line.saleMode,
            line.quantityBase,
          ).amount
        : calculateLineTotal(
            money(line.unitCostMinor, input.currency),
            line.saleMode,
            line.quantityBase,
          ).amount

    return {
      lineId: createId(),
      productId: line.productId,
      productName: line.productName,
      saleMode: line.saleMode,
      quantityBase: line.quantityBase,
      unitCostPiasters: line.unitCostMinor,
      unitCostMillis: line.unitCostMillis,
      lineTotalPiasters: lineTotal,
      updatedSalePricePiasters: line.updatedSalePriceInProductCurrencyMinor,
    }
  })

  const totalMinor = sumMoney(
    builtLines.map((l) => money(l.lineTotalPiasters, input.currency)),
    input.currency,
  ).amount

  let paidMinor = totalMinor
  let debtMinor = 0

  if (input.paymentType === 'credit') {
    const requestedPaid = input.paidMinor ?? 0
    assertSafeInt(requestedPaid, 'paidMinor')
    if (requestedPaid < 0 || requestedPaid > totalMinor) {
      throw new RangeError('المبلغ المدفوع يجب أن يكون بين 0 وإجمالي الفاتورة')
    }
    paidMinor = requestedPaid
    debtMinor = totalMinor - paidMinor
  }

  const resolvedCashCurrency: Currency = input.cashCurrency ?? input.currency
  const cashRate =
    input.cashExchangeRateSypPerUsd && input.cashExchangeRateSypPerUsd > 0
      ? assertSafeInt(input.cashExchangeRateSypPerUsd, 'cashExchangeRateSypPerUsd')
      : input.settings.sypPiastersPerUsd

  let cashPaidPiasters: number | undefined
  let cashExchangeRateUsed: number | undefined
  if (paidMinor > 0) {
    if (resolvedCashCurrency === input.currency) {
      cashPaidPiasters = paidMinor
    } else {
      cashPaidPiasters = convertCurrency(
        money(paidMinor, input.currency),
        resolvedCashCurrency,
        cashRate,
      ).amount
      cashExchangeRateUsed = cashRate
    }
  }

  const now = Date.now()
  let createdPurchase!: PurchaseRecord

  await db.transaction(
    'rw',
    [db.purchases, db.suppliers, db.supplierLedger, db.products, db.stockMovements, db.appMeta],
    async () => {
      let resolvedSupplierId = input.supplierId
      let resolvedSupplierName: string

      if (resolvedSupplierId) {
        const existing = await db.suppliers.get(resolvedSupplierId)
        if (!existing || !existing.isActive) {
          throw new Error('المورد المختار غير موجود')
        }
        resolvedSupplierName = existing.name
      } else {
        const newName = input.newSupplierName?.trim()
        if (!newName) {
          throw new Error('اختر مورداً أو اكتب اسم مورد جديد')
        }
        const norm = normalizeSearchText(newName)
        const match = (await db.suppliers.toArray()).find(
          (s) => s.isActive && normalizeSearchText(s.name) === norm,
        )
        if (match) {
          resolvedSupplierId = match.id
          resolvedSupplierName = match.name
        } else {
          resolvedSupplierId = createId()
          resolvedSupplierName = newName
          await db.suppliers.add({
            id: resolvedSupplierId,
            name: newName,
            phone: input.newSupplierPhone?.trim() || undefined,
            isActive: true,
            createdAt: now,
            updatedAt: now,
          })
        }
      }

      const seq = await nextPurchaseSequence()
      const purchaseId = createId()
      const purchaseNumber = formatPurchaseNumber(seq)

      createdPurchase = {
        id: purchaseId,
        purchaseNumber,
        supplierId: resolvedSupplierId,
        supplierName: resolvedSupplierName,
        supplierInvoiceRef: input.supplierInvoiceRef?.trim() || undefined,
        shopNameSnapshot: input.settings.shopName,
        exchangeRateSnapshot: input.settings.sypPiastersPerUsd,
        currency: input.currency,
        paymentType: input.paymentType,
        lines: builtLines,
        totalPiasters: totalMinor,
        paidPiasters: paidMinor,
        debtPiasters: debtMinor,
        cashCurrency: paidMinor > 0 ? resolvedCashCurrency : undefined,
        cashPaidPiasters,
        cashExchangeRateUsed,
        note: input.note?.trim() || undefined,
        createdAt: now,
      }

      await db.purchases.add(createdPurchase)

      const stockCache = new Map<string, number>()
      const costInProductCurrencyCache = new Map<string, number>()
      const movements: StockMovementRecord[] = []

      for (const line of builtLines) {
        const product = await db.products.get(line.productId)
        if (!product) {
          throw new Error(`الصنف "${line.productName}" غير موجود`)
        }

        if (!stockCache.has(product.id)) {
          const productMoves = await db.stockMovements.where('productId').equals(product.id).toArray()
          stockCache.set(
            product.id,
            productMoves.reduce((sum, m) => sum + m.quantityDeltaBase, 0),
          )
        }
        if (!costInProductCurrencyCache.has(product.id)) {
          costInProductCurrencyCache.set(product.id, product.costPricePiasters)
        }

        const currentStockBase = stockCache.get(product.id)!
        const currentCostInProductCurrency = costInProductCurrencyCache.get(product.id)!

        const incomingCostInProductCurrency =
          line.unitCostMillis !== undefined &&
          input.currency === 'USD' &&
          product.currency === 'SYP'
            ? scaleDivRound(
                line.unitCostMillis,
                product.pegRate && product.pegRate > 0
                  ? product.pegRate
                  : input.settings.sypPiastersPerUsd,
                1000,
              )
            : moneyToProductAmount(
                money(line.unitCostPiasters, input.currency),
                product,
                input.settings.sypPiastersPerUsd,
              )

        const nextWeightedCostInProductCurrency = calculateWeightedAverageCost({
          saleMode: product.saleMode,
          currentStockBase,
          currentUnitCostPiasters: currentCostInProductCurrency,
          purchasedQtyBase: line.quantityBase,
          purchaseUnitCostPiasters: incomingCostInProductCurrency,
        })

        stockCache.set(product.id, currentStockBase + line.quantityBase)
        costInProductCurrencyCache.set(product.id, nextWeightedCostInProductCurrency)

        const salePatch: Partial<{ salePricePiasters: number }> = {}
        if (line.updatedSalePricePiasters !== undefined) {
          salePatch.salePricePiasters = line.updatedSalePricePiasters
        }

        await db.products.update(product.id, {
          costPricePiasters: nextWeightedCostInProductCurrency,
          ...salePatch,
          updatedAt: now,
        })

        const unitCostSyp =
          input.currency === 'SYP'
            ? line.unitCostPiasters
            : convertCurrency(
                money(line.unitCostPiasters, 'USD'),
                'SYP',
                input.settings.sypPiastersPerUsd,
              ).amount

        movements.push({
          id: createId(),
          productId: product.id,
          type: 'purchase',
          quantityDeltaBase: line.quantityBase,
          unitCostPiasters: unitCostSyp,
          referenceId: purchaseId,
          note: `شراء ${purchaseNumber} — ${resolvedSupplierName}`,
          createdAt: now,
        })
      }

      await db.stockMovements.bulkAdd(movements)

      if (debtMinor > 0) {
        await db.supplierLedger.add({
          id: createId(),
          supplierId: resolvedSupplierId,
          purchaseId,
          type: 'purchase_debt',
          currency: input.currency,
          amountDeltaPiasters: debtMinor,
          note: `فاتورة شراء ${purchaseNumber}`,
          createdAt: now,
        })
        await db.suppliers.update(resolvedSupplierId, { updatedAt: now })
      }
    },
  )

  return createdPurchase
}

export async function listPurchases(): Promise<PurchaseRecord[]> {
  return db.purchases.orderBy('createdAt').reverse().toArray()
}
