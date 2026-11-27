import { Download, Smartphone, X } from 'lucide-react'
import { useEffect, useState } from 'react'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

const DISMISS_KEY = 'boutiquo_install_banner_dismissed_at'
const DISMISS_COOLDOWN_MS = 3 * 24 * 60 * 60 * 1000

function detectStandalone(): boolean {
  if (typeof window === 'undefined') return false
  const iosStandalone = (window.navigator as Navigator & { standalone?: boolean }).standalone
  return Boolean(iosStandalone || window.matchMedia('(display-mode: standalone)').matches)
}

function detectIos(): boolean {
  if (typeof navigator === 'undefined') return false
  return /iphone|ipad|ipod/i.test(navigator.userAgent)
}

function wasRecentlyDismissed(): boolean {
  if (typeof window === 'undefined') return false
  try {
    const raw = window.localStorage.getItem(DISMISS_KEY)
    if (!raw) return false
    const ts = Number(raw)
    return Number.isFinite(ts) && Date.now() - ts < DISMISS_COOLDOWN_MS
  } catch {
    return false
  }
}

export function InstallPwaBanner() {
  const [isStandalone, setIsStandalone] = useState<boolean>(detectStandalone)
  const [dismissed, setDismissed] = useState<boolean>(wasRecentlyDismissed)
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null)
  const [showManualSteps, setShowManualSteps] = useState(false)
  const [installing, setInstalling] = useState(false)
  const isIos = detectIos()

  useEffect(() => {
    function handleBeforeInstallPrompt(event: Event) {
      event.preventDefault()
      setDeferredPrompt(event as BeforeInstallPromptEvent)
    }

    function handleAppInstalled() {
      setIsStandalone(true)
      setDeferredPrompt(null)
    }

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt)
    window.addEventListener('appinstalled', handleAppInstalled)

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt)
      window.removeEventListener('appinstalled', handleAppInstalled)
    }
  }, [])

  if (isStandalone || dismissed) {
    return null
  }

  function handleDismiss() {
    setDismissed(true)
    try {
      window.localStorage.setItem(DISMISS_KEY, String(Date.now()))
    } catch {
      // Ignore storage quota errors
    }
  }

  async function handleInstallClick() {
    if (deferredPrompt) {
      setInstalling(true)
      try {
        await deferredPrompt.prompt()
        const choice = await deferredPrompt.userChoice
        if (choice.outcome === 'accepted') {
          setIsStandalone(true)
        }
        setDeferredPrompt(null)
      } finally {
        setInstalling(false)
      }
      return
    }

    setShowManualSteps((prev) => !prev)
  }

  return (
    <div
      role="region"
      aria-label="تثبيت التطبيق"
      className="mb-4 rounded-2xl border border-pink-200 bg-gradient-to-l from-pink-50 via-white to-teal-50/70 px-4 py-3 text-xs text-pink-950 shadow-xs print:hidden"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-pink-100 text-pink-800">
            <Smartphone className="h-4 w-4" />
          </div>
          <div>
            <div className="font-extrabold text-slate-900">ثبّت تطبيق بوتيك على جهازك</div>
            <div className="text-[11px] text-slate-600">
              يفتح بأيقونة مستقلة ويعمل بسرعة بدون إنترنت.
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            disabled={installing}
            onClick={() => void handleInstallClick()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-pink-700 px-3 py-2 text-xs font-bold text-white shadow-xs hover:bg-pink-800 active:scale-95 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            {installing ? 'جاري...' : deferredPrompt ? 'تثبيت الآن' : 'طريقة التثبيت'}
          </button>
          <button
            type="button"
            aria-label="إخفاء تلميح التثبيت"
            onClick={handleDismiss}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {showManualSteps && (
        <div className="mt-2.5 rounded-xl border border-pink-100 bg-white/90 px-3 py-2 text-[11px] leading-relaxed text-slate-700">
          {isIos ? (
            <span>
              على آيفون/آيباد: اضغط زر <strong>المشاركة (⬆)</strong> في أسفل Safari ثم اختر{' '}
              <strong>إضافة إلى الشاشة الرئيسية (Add to Home Screen)</strong>.
            </span>
          ) : (
            <span>
              على أندرويد أو الكمبيوتر: افتح قائمة المتصفح <strong>(⋮)</strong> في الأعلى ثم اختر{' '}
              <strong>تثبيت التطبيق (Install app)</strong> أو{' '}
              <strong>إضافة إلى الشاشة الرئيسية</strong>.
            </span>
          )}
        </div>
      )}
    </div>
  )
}

