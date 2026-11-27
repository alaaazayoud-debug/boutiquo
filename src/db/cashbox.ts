import {
  assertSafeInt,
  computeCashBoxSummary,
  createId,
  getPeriodBounds,
  type CashBoxSummary,
  type ReportPeriod,
} from '../core/index.ts'
import { db } from './database.ts'
import type { CashMovementType } from './schema.ts'
import { getShopSettings } from './settings.ts'

export async function loadCashBoxSummary(period: ReportPeriod): Promise<CashBoxSummary> {
  const [
    invoices,
    purchases,
    customerLedger,
    supplierLedger,
    expenses,
    cashMovements,
    customers,
    suppliers,
    settings,
  ] = await Promise.all([
    db.invoices.toArray(),
    db.purchases.toArray(),
    db.customerLedger.toArray(),
    db.supplierLedger.toArray(),
    db.expenses.toArray(),
    db.cashMovements.toArray(),
    db.customers.toArray(),
    db.suppliers.toArray(),
    getShopSettings(),
  ])

  const customerNames = new Map(customers.map((c) => [c.id, c.name]))
  const supplierNames = new Map(suppliers.map((s) => [s.id, s.name]))

  return computeCashBoxSummary({
    period,
    currentRate: settings.sypPiastersPerUsd,
    invoices,
    purchases,
    customerLedger,
    supplierLedger,
    expenses,
    cashMovements,
    customerNames,
    supplierNames,
  })
}

export interface RecordCashMovementInput {
  type: Exclude<CashMovementType, 'adjustment'>
  /** Positive SYP piasters magnitude. Sign is applied automatically from `type`. */
  amountPiasters: number
  note?: string
}

export async function recordCashMovement(input: RecordCashMovementInput): Promise<string> {
  assertSafeInt(input.amountPiasters, 'amountPiasters')
  if (input.type === 'opening' && input.amountPiasters < 0) {
    throw new RangeError('الرصيد الافتتاحي لا يمكن أن يكون سالباً')
  }
  if (input.type !== 'opening' && input.amountPiasters <= 0) {
    throw new RangeError('المبلغ يجب أن يكون أكبر من صفر')
  }

  const { sypPiastersPerUsd } = await getShopSettings()
  const now = Date.now()
  const id = createId()
  const delta = input.type === 'withdrawal' ? -input.amountPiasters : input.amountPiasters

  await db.cashMovements.add({
    id,
    type: input.type,
    amountDeltaPiasters: delta,
    exchangeRateSnapshot: sypPiastersPerUsd,
    note: input.note?.trim() || undefined,
    createdAt: now,
  })

  return id
}

export interface RecordCashCountResult {
  expectedPiasters: number
  actualPiasters: number
  diffPiasters: number
}

/**
 * Reconciles the physical SYP cash counted in the drawer against the system ledger
 * and appends an immutable audit adjustment entry.
 */
export async function recordCashCount(input: {
  actualPiasters: number
  note?: string
}): Promise<RecordCashCountResult> {
  assertSafeInt(input.actualPiasters, 'actualPiasters')
  if (input.actualPiasters < 0) {
    throw new RangeError('الرصيد الفعلي لا يمكن أن يكون سالباً')
  }

  const [allSummary, settings] = await Promise.all([
    loadCashBoxSummary(getPeriodBounds('all', Date.now())),
    getShopSettings(),
  ])

  const expectedPiasters = allSummary.currentBalancePiasters
  const diffPiasters = input.actualPiasters - expectedPiasters

  await db.cashMovements.add({
    id: createId(),
    type: 'adjustment',
    amountDeltaPiasters: diffPiasters,
    exchangeRateSnapshot: settings.sypPiastersPerUsd,
    expectedPiasters,
    actualPiasters: input.actualPiasters,
    note: input.note?.trim() || undefined,
    createdAt: Date.now(),
  })

  return {
    expectedPiasters,
    actualPiasters: input.actualPiasters,
    diffPiasters,
  }
}
