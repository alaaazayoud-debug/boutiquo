import { useLiveQuery } from 'dexie-react-hooks'
import { ShieldAlert, X } from 'lucide-react'
import { useState } from 'react'
import { createBackupBlob, getBackupStatus, shareOrDownloadBackup } from '../../db/index.ts'

export function BackupReminderBanner() {
  const [referenceNow] = useState(() => Date.now())
  const [dismissed, setDismissed] = useState(false)
  const [busy, setBusy] = useState(false)

  const status = useLiveQuery(() => getBackupStatus(referenceNow), [referenceNow])

  if (dismissed || !status?.shouldRemind) {
    return null
  }

  async function handleQuickBackup() {
    setBusy(true)
    try {
      const blob = await createBackupBlob()
      await shareOrDownloadBackup(blob)
      setDismissed(true)
    } catch {
      // User cancelled share or transient failure; keep banner accessible
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      role="status"
      className="mb-4 flex items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-950 shadow-xs print:hidden"
    >
      <div className="flex items-center gap-2 font-semibold">
        <ShieldAlert className="h-4 w-4 shrink-0 text-amber-700" />
        <span>
          {status.lastBackupAt === null
            ? 'لم تأخذ نسخة احتياطية لبيانات المحل بعد — احفظ نسخة لحماية حساباتك.'
            : 'مرّ أكثر من يومين على آخر نسخة احتياطية للبيانات.'}
        </span>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleQuickBackup()}
          className="rounded-xl bg-amber-700 px-3 py-1.5 font-bold text-white hover:bg-amber-800 disabled:opacity-50"
        >
          {busy ? 'جاري...' : 'حفظ نسخة'}
        </button>
        <button
          type="button"
          aria-label="تجاهل الآن"
          onClick={() => setDismissed(true)}
          className="rounded-lg p-1 text-amber-700 hover:bg-amber-100"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  )
}

