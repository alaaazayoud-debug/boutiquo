import { Check, FolderKanban, Pencil, Plus, Trash2, X } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import {
  createCategory,
  deleteCategoryIfEmpty,
  renameCategory,
  type CategoryWithCount,
} from '../../db/index.ts'

interface CategoriesModalProps {
  categories: readonly CategoryWithCount[]
  onClose: () => void
}

export function CategoriesModal({ categories, onClose }: CategoriesModalProps) {
  const [newName, setNewName] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editingName, setEditingName] = useState('')
  const [error, setError] = useState<string | null>(null)

  async function handleAdd(e: FormEvent) {
    e.preventDefault()
    setError(null)
    try {
      await createCategory(newName)
      setNewName('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إضافة القسم')
    }
  }

  async function handleSaveEdit(id: string) {
    setError(null)
    try {
      await renameCategory(id, editingName)
      setEditingId(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تعديل القسم')
    }
  }

  async function handleDelete(id: string) {
    setError(null)
    try {
      await deleteCategoryIfEmpty(id)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر حذف القسم')
    }
  }

  return (
    <div className="fixed inset-0 z-30 flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4">
      <div className="max-h-[85dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:rounded-3xl">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FolderKanban className="h-5 w-5 text-pink-700" />
            <h2 className="text-base font-extrabold text-slate-900">إدارة الأقسام</h2>
          </div>
          <button
            type="button"
            aria-label="إغلاق"
            onClick={onClose}
            className="rounded-xl p-1.5 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={(e) => void handleAdd(e)} className="mb-4 flex gap-2">
          <input
            required
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="اسم قسم جديد (مثلاً: مكسرات)"
            className="flex-1 rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-pink-600 focus:bg-white"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-1 rounded-xl bg-pink-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-pink-800"
          >
            <Plus className="h-4 w-4" />
            إضافة
          </button>
        </form>

        {error && (
          <p className="mb-3 rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
            {error}
          </p>
        )}

        {categories.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-500">لا توجد أقسام بعد.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {categories.map((cat) => (
              <li key={cat.id} className="flex items-center justify-between gap-2 py-2.5">
                {editingId === cat.id ? (
                  <div className="flex flex-1 items-center gap-2">
                    <input
                      autoFocus
                      value={editingName}
                      onChange={(e) => setEditingName(e.target.value)}
                      className="flex-1 rounded-lg border border-pink-500 px-2.5 py-1.5 text-sm outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => void handleSaveEdit(cat.id)}
                      className="rounded-lg bg-pink-700 p-1.5 text-white"
                      aria-label="حفظ"
                    >
                      <Check className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      className="rounded-lg bg-slate-100 p-1.5 text-slate-600"
                      aria-label="إلغاء"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                ) : (
                  <>
                    <div>
                      <span className="text-sm font-bold text-slate-900">{cat.name}</span>
                      <span className="mr-2 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                        {cat.productCount} صنف
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(cat.id)
                          setEditingName(cat.name)
                        }}
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                        aria-label="تعديل"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        disabled={cat.productCount > 0}
                        onClick={() => void handleDelete(cat.id)}
                        title={cat.productCount > 0 ? 'يجب تفريغ القسم أولاً' : 'حذف القسم'}
                        className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-30"
                        aria-label="حذف"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}

