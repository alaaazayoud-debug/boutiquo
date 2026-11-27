import type { DexieExportJsonMeta } from 'dexie-export-import'
import { db } from './database.ts'
import { pegLegacySypProducts } from './products.ts'

const TWO_DAYS_MS = 2 * 24 * 60 * 60 * 1000

export interface BackupStatus {
  lastBackupAt: number | null
  totalRecords: number
  shouldRemind: boolean
}

export async function getBackupStatus(nowMs: number): Promise<BackupStatus> {
  const [meta, productsCount, invoicesCount, purchasesCount, expensesCount] = await Promise.all([
    db.appMeta.get('lastBackupAt'),
    db.products.count(),
    db.invoices.count(),
    db.purchases.count(),
    db.expenses.count(),
  ])

  const lastBackupAt = typeof meta?.value === 'number' ? meta.value : null
  const totalRecords = productsCount + invoicesCount + purchasesCount + expensesCount
  const shouldRemind =
    totalRecords > 0 && (lastBackupAt === null || nowMs - lastBackupAt >= TWO_DAYS_MS)

  return {
    lastBackupAt,
    totalRecords,
    shouldRemind,
  }
}

export async function createBackupBlob(): Promise<Blob> {
  const { exportDB } = await import('dexie-export-import')
  const blob = await exportDB(db, { prettyJson: true })
  await db.appMeta.put({
    key: 'lastBackupAt',
    value: Date.now(),
    updatedAt: Date.now(),
  })
  return blob
}

export async function shareOrDownloadBackup(blob: Blob): Promise<'shared' | 'downloaded'> {
  const dateStamp = new Date().toISOString().slice(0, 10)
  const fileName = `boutiquo-backup-${dateStamp}.json`
  const file = new File([blob], fileName, { type: 'application/json' })

  if (typeof navigator !== 'undefined' && navigator.share && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({
        title: 'نسخة احتياطية — بوتيك',
        files: [file],
      })
      return 'shared'
    } catch (err) {
      // If user explicitly aborted share sheet, don't force download; otherwise fallback
      if (err instanceof Error && err.name === 'AbortError') {
        throw err
      }
    }
  }

  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  return 'downloaded'
}

export interface BackupInspection {
  databaseName: string
  databaseVersion: number
  tables: { name: string; rowCount: number }[]
  totalRows: number
}

export async function inspectBackupFile(file: File): Promise<BackupInspection> {
  const { peakImportFile } = await import('dexie-export-import')
  const meta: DexieExportJsonMeta = await peakImportFile(file)
  if (meta.formatName !== 'dexie' || meta.data.databaseName !== 'boutiquo_db') {
    throw new Error('هذا الملف لا يخص قاعدة بيانات بوتيك')
  }

  const tables = meta.data.tables.map((t) => ({ name: t.name, rowCount: t.rowCount }))
  const totalRows = tables.reduce((s, t) => s + t.rowCount, 0)

  return {
    databaseName: meta.data.databaseName,
    databaseVersion: meta.data.databaseVersion,
    tables,
    totalRows,
  }
}

export async function restoreBackupFile(file: File): Promise<void> {
  await inspectBackupFile(file)
  const { importInto } = await import('dexie-export-import')
  await importInto(db, file, {
    clearTablesBeforeImport: true,
    acceptMissingTables: true,
    acceptVersionDiff: true,
    acceptNameDiff: false,
    overwriteValues: true,
  })
  // Old backups may contain SYP products without a dollar peg.
  await pegLegacySypProducts()
}
