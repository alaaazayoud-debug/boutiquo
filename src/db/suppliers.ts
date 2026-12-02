import {
  assertSafeInt,
  convertCurrency,
  createId,
  money,
  normalizeSearchText,
  type Currency,
} from '../core/index.ts'
import { db } from './database.ts'
import type { PurchaseRecord, SupplierLedgerRecord, SupplierWithBalance } from './schema.ts'

export interface CreateSupplierInput {
  name: string
  phone?: string
  note?: string
}

export async function createSupplier(input: CreateSupplierInput): Promise<string> {
  const name = input.name.trim()
  if (!name) {
    throw new Error('اسم المورد مطلوب')
  }

  const norm = normalizeSearchText(name)
  const existing = (await db.suppliers.toArray()).find(
    (s) => s.isActive && normalizeSearchText(s.name) === norm,
  )
  if (existing) {
    throw new Error(`المورد "${existing.name}" مسجل مسبقاً`)
  }

  const now = Date.now()
  const id = createId()
  await db.suppliers.add({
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

export async function listSuppliersWithBalances(): Promise<SupplierWithBalance[]> {
  const [suppliers, entries, purchases] = await Promise.all([
    db.suppliers.orderBy('name').toArray(),
    db.supplierLedger.toArray(),
    db.purchases.toArray(),
  ])

  const sypMap = new Map<string, number>()
  const usdMap = new Map<string, number>()

  for (const entry of entries) {
    const currency = entry.currency ?? 'SYP'
    if (currency === 'USD') {
      usdMap.set(entry.supplierId, (usdMap.get(entry.supplierId) ?? 0) + entry.amountDeltaPiasters)
    } else {
      sypMap.set(entry.supplierId, (sypMap.get(entry.supplierId) ?? 0) + entry.amountDeltaPiasters)
    }
  }

  const totalUsdMap = new Map<string, number>()
  const totalSypMap = new Map<string, number>()
  const countMap = new Map<string, number>()
  const lastAtMap = new Map<string, number>()

  for (const p of purchases) {
    if (!p.supplierId) continue
    const cur = p.currency ?? 'SYP'
    if (cur === 'USD') {
      totalUsdMap.set(p.supplierId, (totalUsdMap.get(p.supplierId) ?? 0) + p.totalPiasters)
    } else {
      totalSypMap.set(p.supplierId, (totalSypMap.get(p.supplierId) ?? 0) + p.totalPiasters)
    }
    countMap.set(p.supplierId, (countMap.get(p.supplierId) ?? 0) + 1)
    const prevLast = lastAtMap.get(p.supplierId) ?? 0
    if (p.createdAt > prevLast) {
      lastAtMap.set(p.supplierId, p.createdAt)
    }
  }

  return suppliers
    .filter((s) => s.isActive)
    .map((s) => ({
      ...s,
      balanceSypPiasters: sypMap.get(s.id) ?? 0,
      balanceUsdCents: usdMap.get(s.id) ?? 0,
      totalPurchasesUsdCents: totalUsdMap.get(s.id) ?? 0,
      totalPurchasesSypPiasters: totalSypMap.get(s.id) ?? 0,
      invoiceCount: countMap.get(s.id) ?? 0,
      lastPurchaseAt: lastAtMap.get(s.id),
    }))
}

export async function listSupplierPurchases(supplierId: string): Promise<PurchaseRecord[]> {
  const rows = await db.purchases.where('supplierId').equals(supplierId).toArray()
  return rows.sort((a, b) => b.createdAt - a.createdAt)
}

export interface RecordSupplierPaymentInput {
  supplierId: string
  debtCurrency: Currency
  cashCurrency: Currency
  cashAmountMinor: number
  exchangeRateSypPerUsd: number
  note?: string
}

export async function recordSupplierPayment(input: RecordSupplierPaymentInput): Promise<void> {
  assertSafeInt(input.cashAmountMinor, 'cashAmountMinor')
  assertSafeInt(input.exchangeRateSypPerUsd, 'exchangeRateSypPerUsd')
  if (input.cashAmountMinor <= 0) {
    throw new RangeError('مبلغ التسديد يجب أن يكون أكبر من صفر')
  }
  if (input.exchangeRateSypPerUsd <= 0) {
    throw new RangeError('سعر الصرف يجب أن يكون أكبر من صفر')
  }

  const debtReductionMinor =
    input.debtCurrency === input.cashCurrency
      ? input.cashAmountMinor
      : convertCurrency(
          money(input.cashAmountMinor, input.cashCurrency),
          input.debtCurrency,
          input.exchangeRateSypPerUsd,
        ).amount

  if (debtReductionMinor <= 0) {
    throw new RangeError('المبلغ المحوّل أصغر من أن يخصم من الدين')
  }

  const defaultNote =
    input.debtCurrency === input.cashCurrency
      ? 'دفعة تسديد للمورد'
      : input.cashCurrency === 'SYP'
        ? 'تسديد بالليرة عن دين بالدولار'
        : 'تسديد بالدولار عن دين بالليرة'

  const now = Date.now()
  await db.transaction('rw', [db.suppliers, db.supplierLedger], async () => {
    const supplier = await db.suppliers.get(input.supplierId)
    if (!supplier || !supplier.isActive) {
      throw new Error('المورد غير موجود')
    }

    await db.supplierLedger.add({
      id: createId(),
      supplierId: input.supplierId,
      type: 'payment',
      currency: input.debtCurrency,
      amountDeltaPiasters: -debtReductionMinor,
      cashCurrency: input.cashCurrency,
      cashAmountPiasters: input.cashAmountMinor,
      exchangeRateUsed:
        input.debtCurrency !== input.cashCurrency ? input.exchangeRateSypPerUsd : undefined,
      note: input.note?.trim() || defaultNote,
      createdAt: now,
    })
    await db.suppliers.update(input.supplierId, { updatedAt: now })
  })
}

export async function listSupplierLedger(supplierId: string): Promise<SupplierLedgerRecord[]> {
  const rows = await db.supplierLedger.where('supplierId').equals(supplierId).toArray()
  return rows.sort((a, b) => b.createdAt - a.createdAt)
}
