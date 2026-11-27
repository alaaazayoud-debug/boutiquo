import { assertSafeInt, createId, normalizeSearchText } from '../core/index.ts'
import { db } from './database.ts'
import type { CustomerLedgerRecord, CustomerWithBalance } from './schema.ts'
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
  const [customers, entries] = await Promise.all([
    db.customers.orderBy('name').toArray(),
    db.customerLedger.toArray(),
  ])

  const balanceMap = new Map<string, number>()
  for (const entry of entries) {
    balanceMap.set(
      entry.customerId,
      (balanceMap.get(entry.customerId) ?? 0) + entry.amountDeltaPiasters,
    )
  }

  return customers
    .filter((c) => c.isActive)
    .map((c) => ({
      ...c,
      balancePiasters: balanceMap.get(c.id) ?? 0,
    }))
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

