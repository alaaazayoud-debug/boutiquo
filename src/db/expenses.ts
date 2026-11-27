import { assertSafeInt, createId } from '../core/index.ts'
import { db } from './database.ts'
import { getShopSettings } from './settings.ts'
import type { ExpenseCategory, ExpenseRecord } from './schema.ts'

export const EXPENSE_CATEGORIES: readonly ExpenseCategory[] = [
  'إيجار',
  'كهرباء وماء',
  'رواتب',
  'نقل',
  'صيانة',
  'نثرية',
]

export interface CreateExpenseInput {
  title: string
  category: ExpenseCategory
  amountPiasters: number
  incurredAt?: number
  note?: string
}

export async function createExpense(input: CreateExpenseInput): Promise<string> {
  const title = input.title.trim()
  if (!title) {
    throw new Error('وصف المصروف مطلوب')
  }
  assertSafeInt(input.amountPiasters, 'amountPiasters')
  if (input.amountPiasters <= 0) {
    throw new RangeError('مبلغ المصروف يجب أن يكون أكبر من صفر')
  }

  const now = Date.now()
  const id = createId()
  const { sypPiastersPerUsd } = await getShopSettings()
  await db.expenses.add({
    id,
    title,
    category: input.category,
    amountPiasters: input.amountPiasters,
    exchangeRateSnapshot: sypPiastersPerUsd,
    incurredAt: input.incurredAt ?? now,
    note: input.note?.trim() || undefined,
    createdAt: now,
  })
  return id
}

/**
 * Marks an expense as voided instead of deleting it so the audit trail stays intact.
 * Blocks voiding expenses recorded before the latest drawer count reconciliation.
 */
export async function voidExpense(id: string): Promise<void> {
  await db.transaction('rw', [db.expenses, db.cashMovements], async () => {
    const exp = await db.expenses.get(id)
    if (!exp || exp.voidedAt) return

    const counts = await db.cashMovements.where('type').equals('adjustment').toArray()
    const lastCountAt = counts.reduce((max, c) => (c.createdAt > max ? c.createdAt : max), 0)
    if (lastCountAt > 0 && exp.incurredAt < lastCountAt) {
      throw new Error(
        'لا يمكن إلغاء مصروف مسجّل قبل آخر جرد للدرج حفاظاً على مطابقة الصندوق — سجّل إيداعاً بالصندوق بدلاً من ذلك.',
      )
    }

    await db.expenses.update(id, { voidedAt: Date.now() })
  })
}

export async function listExpenses(): Promise<ExpenseRecord[]> {
  return db.expenses.orderBy('incurredAt').reverse().toArray()
}

