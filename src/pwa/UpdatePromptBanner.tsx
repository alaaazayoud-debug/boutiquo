import { RefreshCw, X } from 'lucide-react'
import { useRegisterSW } from 'virtual:pwa-register/react'

export function UpdatePromptBanner() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    offlineReady: [offlineReady, setOfflineReady],
    updateServiceWorker,
  } = useRegisterSW()

  if (!needRefresh && !offlineReady) {
    return null
  }

  return (
    <div
      role="status"
      className="mx-auto mb-4 flex max-w-2xl items-center justify-between gap-3 rounded-2xl border border-pink-200 bg-pink-50 px-4 py-3 text-sm text-pink-950 shadow-sm"
    >
      <div className="font-medium">
        {needRefresh ? 'يوجد تحديث جديد للبرنامج جاهز للتثبيت' : 'البرنامج جاهز للعمل بدون إنترنت'}
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {needRefresh && (
          <button
            type="button"
            onClick={() => void updateServiceWorker(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-pink-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-pink-800 active:scale-95"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            تحديث الآن
          </button>
        )}
        <button
          type="button"
          aria-label="إغلاق"
          onClick={() => {
            setNeedRefresh(false)
            setOfflineReady(false)
          }}
          className="rounded-lg p-1 text-pink-700 hover:bg-pink-100"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  )
}

