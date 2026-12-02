import { assertSafeInt, createId, normalizeSearchText } from '../core/index.ts'
import { db } from './database.ts'
import type { CustomerLedgerRecord, CustomerWithBalance, InvoiceRecord } from './schema.ts'
import { getShopSettings } from './settings.ts'

export interface CreateCustomerInput {
  name: string
  phone?: string
  note?: string
}

export async function createCustomer(input: CreateCustomerInput): Promise<string> {
  const name = input.name.trim()
  if (!name) {
    throw new Error('اسم الزبون مطلوب')
  }

  const norm = normalizeSearchText(name)
  const existing = (await db.customers.toArray()).find(
    (c) => c.isActive && normalizeSearchText(c.name) === norm,
  )
  if (existing) {
    throw new Error(`الزبون "${existing.name}" مسجل مسبقاً`)
  }

  const now = Date.now()
  const id = createId()
  await db.customers.add({
    id,
    name,
    phone: input.phone?.trim() || undefined,
    note: input.note?.trim() || undefined,
    isActive: true,
    createdAt: now,
    updatedAt: now,
  })
  return id
}

export async function listCustomersWithBalances(): Promise<CustomerWithBalance[]> {
  const [customers, entries, invoices] = await Promise.all([
    db.customers.orderBy('name').toArray(),
    db.customerLedger.toArray(),
    db.invoices.toArray(),
  ])

  const balanceMap = new Map<string, number>()
  for (const entry of entries) {
    balanceMap.set(
      entry.customerId,
      (balanceMap.get(entry.customerId) ?? 0) + entry.amountDeltaPiasters,
    )
  }

  const totalPurchasesMap = new Map<string, number>()
  const countMap = new Map<string, number>()
  const lastAtMap = new Map<string, number>()

  for (const inv of invoices) {
    if (!inv.customerId) continue
    const signedTotal = inv.type === 'sale' ? inv.totalPiasters : -inv.totalPiasters
    totalPurchasesMap.set(
      inv.customerId,
      (totalPurchasesMap.get(inv.customerId) ?? 0) + signedTotal,
    )
    if (inv.type === 'sale') {
      countMap.set(inv.customerId, (countMap.get(inv.customerId) ?? 0) + 1)
      const prevLast = lastAtMap.get(inv.customerId) ?? 0
      if (inv.createdAt > prevLast) {
        lastAtMap.set(inv.customerId, inv.createdAt)
      }
    }
  }

  return customers
    .filter((c) => c.isActive)
    .map((c) => ({
      ...c,
      balancePiasters: balanceMap.get(c.id) ?? 0,
      totalPurchasesPiasters: Math.max(0, totalPurchasesMap.get(c.id) ?? 0),
      invoiceCount: countMap.get(c.id) ?? 0,
      lastInvoiceAt: lastAtMap.get(c.id),
    }))
}

export async function listCustomerInvoices(customerId: string): Promise<InvoiceRecord[]> {
  const rows = await db.invoices.where('customerId').equals(customerId).toArray()
  return rows.sort((a, b) => b.createdAt - a.createdAt)
}

export async function recordCustomerPayment(
  customerId: string,
  amountPiasters: number,
  note?: string,
): Promise<void> {
  assertSafeInt(amountPiasters, 'amountPiasters')
  if (amountPiasters <= 0) {
    throw new RangeError('مبلغ التسديد يجب أن يكون أكبر من صفر')
  }

  const now = Date.now()
  const { sypPiastersPerUsd } = await getShopSettings()
  await db.transaction('rw', [db.customers, db.customerLedger], async () => {
    const customer = await db.customers.get(customerId)
    if (!customer || !customer.isActive) {
      throw new Error('الزبون غير موجود')
    }

    await db.customerLedger.add({
      id: createId(),
      customerId,
      type: 'payment',
      amountDeltaPiasters: -amountPiasters,
      exchangeRateSnapshot: sypPiastersPerUsd,
      note: note?.trim() || 'دفعة تسديد',
      createdAt: now,
    })
    await db.customers.update(customerId, { updatedAt: now })
  })
}

export async function listCustomerLedger(customerId: string): Promise<CustomerLedgerRecord[]> {
  const rows = await db.customerLedger.where('customerId').equals(customerId).toArray()
  return rows.sort((a, b) => b.createdAt - a.createdAt)
}

