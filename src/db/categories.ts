import { createId, normalizeSearchText } from '../core/index.ts'
import { db } from './database.ts'
import type { CategoryRecord } from './schema.ts'

export interface CategoryWithCount extends CategoryRecord {
  productCount: number
}

export async function listCategoriesWithCounts(): Promise<CategoryWithCount[]> {
  const [categories, products] = await Promise.all([
    db.categories.orderBy('sortOrder').toArray(),
    db.products.toArray(),
  ])

  const counts = new Map<string, number>()
  for (const product of products) {
    if (!product.isActive) continue
    counts.set(product.categoryId, (counts.get(product.categoryId) ?? 0) + 1)
  }

  return categories.map((cat) => ({
    ...cat,
    productCount: counts.get(cat.id) ?? 0,
  }))
}

export async function createCategory(rawName: string): Promise<string> {
  const name = rawName.trim()
  if (!name) throw new Error('اسم القسم مطلوب')

  const norm = normalizeSearchText(name)
  const existing = (await db.categories.toArray()).find(
    (c) => normalizeSearchText(c.name) === norm,
  )
  if (existing) {
    throw new Error(`القسم "${existing.name}" موجود مسبقاً`)
  }

  const now = Date.now()
  const count = await db.categories.count()
  const id = createId()
  await db.categories.add({
    id,
    name,
    sortOrder: count + 1,
    createdAt: now,
    updatedAt: now,
  })
  return id
}

export async function renameCategory(id: string, rawNewName: string): Promise<void> {
  const name = rawNewName.trim()
  if (!name) throw new Error('اسم القسم مطلوب')

  const norm = normalizeSearchText(name)
  const all = await db.categories.toArray()
  const conflict = all.find((c) => c.id !== id && normalizeSearchText(c.name) === norm)
  if (conflict) {
    throw new Error(`يوجد قسم آخر بنفس الاسم "${conflict.name}"`)
  }

  await db.categories.update(id, { name, updatedAt: Date.now() })
}

export async function deleteCategoryIfEmpty(id: string): Promise<void> {
  const activeCount = await db.products
    .where('categoryId')
    .equals(id)
    .filter((p) => p.isActive)
    .count()

  if (activeCount > 0) {
    throw new Error(`لا يمكن حذف القسم لأن فيه ${activeCount} أصناف فعالة`)
  }

  await db.categories.delete(id)
}

