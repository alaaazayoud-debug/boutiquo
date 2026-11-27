import {
  assertSafeInt,
  calculateInvoiceTotals,
  createId,
  formatInvoiceNumber,
  getReturnableLines,
  normalizeSearchText,
  scaleDivRound,
  type InvoiceLine,
  type PaymentType,
} from '../core/index.ts'
import { db } from './database.ts'
import type { HeldCartRecord, InvoiceRecord, StockMovementRecord } from './schema.ts'
import type { ShopSettings } from './settings.ts'

async function nextInvoiceSequence(key: 'nextSaleSeq' | 'nextReturnSeq'): Promise<number> {
  const existing = await db.appMeta.get(key)
  const next = typeof existing?.value === 'number' ? existing.value + 1 : 1
  await db.appMeta.put({ key, value: next, updatedAt: Date.now() })
  return next
}

export interface CreateSaleInvoiceInput {
  lines: readonly InvoiceLine[]
  discountPiasters: number
  paymentType: PaymentType
  /** For credit sales: either select existing customerId or pass newCustomerName to create inline. */
  customerId?: string
  newCustomerName?: string
  newCustomerPhone?: string
  /** Partial cash paid on a credit sale (ignored for 'cash', where full total is paid). */
  paidPiasters?: number
  note?: string
  settings: ShopSettings
}

export async function createSaleInvoice(input: CreateSaleInvoiceInput): Promise<InvoiceRecord> {
  if (input.lines.length === 0) {
    throw new Error('الفاتورة فارغة')
  }

  const totals = calculateInvoiceTotals(input.lines, input.discountPiasters)
  const now = Date.now()

  let paidPiasters = totals.totalPiasters
  let debtPiasters = 0

  if (input.paymentType === 'credit') {
    const requestedPaid = input.paidPiasters ?? 0
    assertSafeInt(requestedPaid, 'paidPiasters')
    if (requestedPaid < 0 || requestedPaid > totals.totalPiasters) {
      throw new RangeError('المبلغ المدفوع يجب أن يكون بين 0 وإجمالي الفاتورة')
    }
    paidPiasters = requestedPaid
    debtPiasters = totals.totalPiasters - paidPiasters
  }

  let createdInvoice!: InvoiceRecord

  await db.transaction(
    'rw',
    [db.invoices, db.stockMovements, db.customers, db.customerLedger, db.appMeta],
    async () => {
      let resolvedCustomerId = input.customerId
      let resolvedCustomerName: string | undefined

      if (input.paymentType === 'credit') {
        if (resolvedCustomerId) {
          const cust = await db.customers.get(resolvedCustomerId)
          if (!cust || !cust.isActive) {
            throw new Error('الزبون المختار غير موجود')
          }
          resolvedCustomerName = cust.name
        } else {
          const newName = input.newCustomerName?.trim()
          if (!newName) {
            throw new Error('يجب اختيار زبون أو كتابة اسمه للبيع الآجل')
          }
          const norm = normalizeSearchText(newName)
          const existing = (await db.customers.toArray()).find(
            (c) => c.isActive && normalizeSearchText(c.name) === norm,
          )
          if (existing) {
            resolvedCustomerId = existing.id
            resolvedCustomerName = existing.name
          } else {
            resolvedCustomerId = createId()
            resolvedCustomerName = newName
            await db.customers.add({
              id: resolvedCustomerId,
              name: newName,
              phone: input.newCustomerPhone?.trim() || undefined,
              isActive: true,
              createdAt: now,
              updatedAt: now,
            })
          }
        }
      }

      const seq = await nextInvoiceSequence('nextSaleSeq')
      const invoiceId = createId()
      const invoiceNumber = formatInvoiceNumber('sale', seq)

      createdInvoice = {
        id: invoiceId,
        invoiceNumber,
        type: 'sale',
        customerId: resolvedCustomerId,
        customerName: resolvedCustomerName,
        shopNameSnapshot: input.settings.shopName,
        exchangeRateSnapshot: input.settings.sypPiastersPerUsd,
        paymentType: input.paymentType,
        lines: [...input.lines],
        subtotalPiasters: totals.subtotalPiasters,
        discountPiasters: totals.discountPiasters,
        totalPiasters: totals.totalPiasters,
        paidPiasters,
        debtPiasters,
        totalCostPiasters: totals.totalCostPiasters,
        note: input.note?.trim() || undefined,
        createdAt: now,
      }

      await db.invoices.add(createdInvoice)

      const movements: StockMovementRecord[] = input.lines.map((line) => ({
        id: createId(),
        productId: line.productId,
        type: 'sale',
        quantityDeltaBase: -line.quantityBase,
        unitCostPiasters: line.unitCostPiasters,
        referenceId: invoiceId,
        note: `فاتورة ${invoiceNumber}`,
        createdAt: now,
      }))
      await db.stockMovements.bulkAdd(movements)

      if (resolvedCustomerId && debtPiasters > 0) {
        await db.customerLedger.add({
          id: createId(),
          customerId: resolvedCustomerId,
          invoiceId,
          type: 'sale_debt',
          amountDeltaPiasters: debtPiasters,
          note: `دين فاتورة ${invoiceNumber}`,
          createdAt: now,
        })
        await db.customers.update(resolvedCustomerId, { updatedAt: now })
      }
    },
  )

  return createdInvoice
}

export interface ReturnLineRequest {
  lineId: string
  quantityBase: number
}

export type ReturnRefundMethod = 'auto' | 'cash' | 'credit'

export interface CreateReturnInvoiceInput {
  originalInvoiceId: string
  items: readonly ReturnLineRequest[]
  /** How to settle the return value: 'cash' (from drawer), 'credit' (reduce customer debt), or 'auto'. */
  refundMethod?: ReturnRefundMethod
  note?: string
  settings: ShopSettings
}

export async function createReturnInvoice(input: CreateReturnInvoiceInput): Promise<InvoiceRecord> {
  const requested = input.items.filter((i) => i.quantityBase > 0)
  if (requested.length === 0) {
    throw new Error('اختر صنفاً واحداً على الأقل للإرجاع')
  }

  let createdReturn!: InvoiceRecord

  await db.transaction(
    'rw',
    [db.invoices, db.stockMovements, db.customerLedger, db.customers, db.appMeta],
    async () => {
      const original = await db.invoices.get(input.originalInvoiceId)
      if (!original || original.type !== 'sale') {
        throw new Error('الفاتورة الأصلية غير موجودة')
      }

      const priorReturns = await db.invoices
        .where('originalInvoiceId')
        .equals(original.id)
        .toArray()
      const returnable = getReturnableLines(original.lines, priorReturns)
      const returnableMap = new Map(returnable.map((r) => [r.line.lineId, r]))

      const returnLines: InvoiceLine[] = []
      for (const req of requested) {
        assertSafeInt(req.quantityBase, 'return quantityBase')
        const info = returnableMap.get(req.lineId)
        if (!info) {
          throw new Error('بند غير موجود في الفاتورة الأصلية')
        }
        if (req.quantityBase > info.remainingBase) {
          throw new Error(`الكمية المرتجعة تتجاوز المتبقي من "${info.line.productName}"`)
        }

        const isFullLine =
          req.quantityBase === info.line.quantityBase && info.alreadyReturnedBase === 0
        const lineTotalPiasters = isFullLine
          ? info.line.lineTotalPiasters
          : scaleDivRound(info.line.lineTotalPiasters, req.quantityBase, info.line.quantityBase)
        const lineCostPiasters = isFullLine
          ? info.line.lineCostPiasters
          : scaleDivRound(info.line.lineCostPiasters, req.quantityBase, info.line.quantityBase)

        returnLines.push({
          lineId: createId(),
          sourceLineId: info.line.lineId,
          productId: info.line.productId,
          productName: info.line.productName,
          saleMode: info.line.saleMode,
          entryMode: info.line.entryMode,
          quantityBase: req.quantityBase,
          unitPricePiasters: info.line.unitPricePiasters,
          unitCostPiasters: info.line.unitCostPiasters,
          lineTotalPiasters,
          lineCostPiasters,
        })
      }

      // Preserve proportional discount share if original invoice had a discount
      const subtotalPiasters = returnLines.reduce((s, l) => s + l.lineTotalPiasters, 0)
      const discountShare =
        original.discountPiasters > 0 && original.subtotalPiasters > 0
          ? scaleDivRound(
              original.discountPiasters,
              subtotalPiasters,
              original.subtotalPiasters,
            )
          : 0
      const clampedDiscount = Math.min(discountShare, subtotalPiasters)
      const totalPiasters = subtotalPiasters - clampedDiscount
      const totalCostPiasters = returnLines.reduce((s, l) => s + l.lineCostPiasters, 0)

      // Determine how much reduces customer debt vs. refunds cash from the drawer
      const priorCreditReduced = priorReturns.reduce((s, r) => s + r.debtPiasters, 0)
      const remainingInvoiceDebt = Math.max(0, original.debtPiasters - priorCreditReduced)
      const refundMethod = input.refundMethod ?? 'auto'

      let creditReduction = 0
      if (original.customerId) {
        if (refundMethod === 'credit') {
          creditReduction = totalPiasters
        } else if (refundMethod === 'auto' && remainingInvoiceDebt > 0) {
          const custEntries = await db.customerLedger
            .where('customerId')
            .equals(original.customerId)
            .toArray()
          const liveCustomerDebt = Math.max(
            0,
            custEntries.reduce((sum, e) => sum + e.amountDeltaPiasters, 0),
          )
          creditReduction = Math.min(totalPiasters, remainingInvoiceDebt, liveCustomerDebt)
        }
      }
      const cashRefunded = totalPiasters - creditReduction

      const now = Date.now()
      const seq = await nextInvoiceSequence('nextReturnSeq')
      const invoiceId = createId()
      const invoiceNumber = formatInvoiceNumber('return', seq)

      createdReturn = {
        id: invoiceId,
        invoiceNumber,
        type: 'return',
        originalInvoiceId: original.id,
        originalInvoiceNumber: original.invoiceNumber,
        customerId: original.customerId,
        customerName: original.customerName,
        shopNameSnapshot: input.settings.shopName,
        exchangeRateSnapshot: original.exchangeRateSnapshot,
        paymentType: original.paymentType,
        lines: returnLines,
        subtotalPiasters,
        discountPiasters: clampedDiscount,
        totalPiasters,
        paidPiasters: cashRefunded,
        debtPiasters: creditReduction,
        totalCostPiasters,
        note: input.note?.trim() || undefined,
        createdAt: now,
      }

      await db.invoices.add(createdReturn)

      const movements: StockMovementRecord[] = returnLines.map((line) => ({
        id: createId(),
        productId: line.productId,
        type: 'return',
        quantityDeltaBase: line.quantityBase,
        unitCostPiasters: line.unitCostPiasters,
        referenceId: invoiceId,
        note: `مرتجع ${invoiceNumber} (عن ${original.invoiceNumber})`,
        createdAt: now,
      }))
      await db.stockMovements.bulkAdd(movements)

      if (original.customerId && creditReduction > 0) {
        await db.customerLedger.add({
          id: createId(),
          customerId: original.customerId,
          invoiceId,
          type: 'return_credit',
          amountDeltaPiasters: -creditReduction,
          note: `تخفيض دين بمرتجع ${invoiceNumber}`,
          createdAt: now,
        })
        await db.customers.update(original.customerId, { updatedAt: now })
      }
    },
  )

  return createdReturn
}

export async function listInvoices(): Promise<InvoiceRecord[]> {
  return db.invoices.orderBy('createdAt').reverse().toArray()
}

export async function listHeldCarts(): Promise<HeldCartRecord[]> {
  return db.heldCarts.orderBy('createdAt').reverse().toArray()
}

export async function saveHeldCart(cart: Omit<HeldCartRecord, 'id' | 'createdAt'>): Promise<string> {
  const id = createId()
  await db.heldCarts.add({
    ...cart,
    id,
    createdAt: Date.now(),
  })
  return id
}

export async function deleteHeldCart(id: string): Promise<void> {
  await db.heldCarts.delete(id)
}

