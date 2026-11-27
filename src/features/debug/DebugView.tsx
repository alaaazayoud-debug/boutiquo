import { useLiveQuery } from 'dexie-react-hooks'
import {
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  Database,
  HardDrive,
  KeyRound,
  MessageCircle,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Wifi,
  WifiOff,
} from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import {
  buildWhatsAppActivationUrl,
  fromMajorUnits,
  LICENSE_PLAN_LABELS,
  money,
  SUPPORT_DISPLAY_PHONE,
  toMajorUnits,
} from '../../core/index.ts'
import {
  db,
  ensurePersistentStorage,
  getStorageDiagnostics,
  saveShopSettings,
  type ShopSettings,
  type StorageDiagnostics,
} from '../../db/index.ts'
import { useOnlineStatus } from '../../pwa/useNetworkStatus.ts'
import { useLicense } from '../license/licenseContextValue.ts'

interface DebugViewProps {
  settings: ShopSettings
  onOpenGuide: () => void
}

function formatBytes(bytes: number | null): string {
  if (bytes === null) return 'غير متاح'
  if (bytes < 1024) return `${bytes} B`
  const kb = bytes / 1024
  if (kb < 1024) return `${kb.toFixed(1)} KB`
  const mb = kb / 1024
  if (mb < 1024) return `${mb.toFixed(1)} MB`
  return `${(mb / 1024).toFixed(2)} GB`
}

function ShopSettingsCard({ initial }: { initial: ShopSettings }) {
  const [shopName, setShopName] = useState(initial.shopName)
  const [usdRate, setUsdRate] = useState(String(toMajorUnits(money(initial.sypPiastersPerUsd))))
  const [roundingStep, setRoundingStep] = useState(initial.roundingStepPiasters)
  const [savedMsg, setSavedMsg] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function handleSave(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setSavedMsg(null)
    try {
      const rateMoney = fromMajorUnits(usdRate, 'SYP', { allowNegative: false })
      if (rateMoney.amount <= 0) {
        throw new Error('سعر الصرف يجب أن يكون أكبر من صفر')
      }
      await saveShopSettings({
        shopName: shopName.trim() || 'بوتيك',
        sypPiastersPerUsd: rateMoney.amount,
        roundingStepPiasters: roundingStep,
      })
      setSavedMsg('تم حفظ إعدادات المحل')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر حفظ الإعدادات')
    }
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="mb-3 flex items-center gap-2">
        <Settings2 className="h-5 w-5 text-pink-700" />
        <h2 className="text-base font-bold text-slate-900">إعدادات المحل وسعر الصرف</h2>
      </div>

      <form onSubmit={(e) => void handleSave(e)} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="block sm:col-span-2">
          <span className="mb-1 block text-xs font-semibold text-slate-600">اسم المحل</span>
          <input
            value={shopName}
            onChange={(e) => setShopName(e.target.value)}
            placeholder="بوتيك"
            className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-pink-600 focus:bg-white"
          />
        </label>

        <label className="block">
          <span className="mb-1 block text-xs font-semibold text-slate-600">
            سعر صرف 1 دولار (ل.س جديدة)
          </span>
          <input
            required
            inputMode="decimal"
            value={usdRate}
            onChange={(e) => setUsdRate(e.target.value)}
            className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm font-bold outline-none focus:border-pink-600 focus:bg-white"
          />
        </label>

        <label className="block">
          <span className="mb-1 block text-xs font-semibold text-slate-600">
            تقريب الأسعار المحولة
          </span>
          <select
            value={roundingStep}
            onChange={(e) => setRoundingStep(Number(e.target.value))}
            className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-pink-600 focus:bg-white"
          >
            <option value={1}>بدون تقريب (قرش)</option>
            <option value={100}>أقرب 1 ل.س</option>
            <option value={500}>أقرب 5 ل.س</option>
            <option value={1000}>أقرب 10 ل.س</option>
          </select>
        </label>

        {error && (
          <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 sm:col-span-2">
            {error}
          </p>
        )}
        {savedMsg && (
          <p className="rounded-xl bg-pink-50 px-3 py-2 text-xs font-bold text-pink-800 sm:col-span-2">
            {savedMsg}
          </p>
        )}

        <button
          type="submit"
          className="rounded-xl bg-pink-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-pink-800 sm:col-span-2"
        >
          حفظ الإعدادات
        </button>
      </form>
    </section>
  )
}

export function DebugView({ settings, onOpenGuide }: DebugViewProps) {
  const isOnline = useOnlineStatus()
  const { deviceId, status, openActivationModal } = useLicense()
  const [copiedId, setCopiedId] = useState(false)
  const [storage, setStorage] = useState<StorageDiagnostics | null>(null)
  const [swState, setSwState] = useState<string>('جاري الفحص...')

  const counts = useLiveQuery(async () => {
    const [products, invoices, purchases, customers, suppliers, expenses] = await Promise.all([
      db.products.filter((p) => p.isActive).count(),
      db.invoices.count(),
      db.purchases.count(),
      db.customers.filter((c) => c.isActive).count(),
      db.suppliers.filter((s) => s.isActive).count(),
      db.expenses.count(),
    ])
    return { products, invoices, purchases, customers, suppliers, expenses }
  }, [])

  useEffect(() => {
    let active = true

    async function load() {
      const diag = await getStorageDiagnostics()
      if (active) setStorage(diag)

      if ('serviceWorker' in navigator) {
        try {
          const reg = await navigator.serviceWorker.getRegistration()
          if (!active) return
          if (!reg) {
            setSwState('غير مسجّل (طبيعي في وضع dev، يعمل بعد build)')
          } else if (reg.active) {
            setSwState('نشط ويعمل offline')
          } else if (reg.installing) {
            setSwState('قيد التثبيت...')
          } else if (reg.waiting) {
            setSwState('بانتظار التحديث')
          } else {
            setSwState('مسجّل')
          }
        } catch {
          if (active) setSwState('تعذر فحص Service Worker')
        }
      } else {
        if (active) setSwState('المتصفح لا يدعم Service Worker')
      }
    }

    void load()
    return () => {
      active = false
    }
  }, [])

  async function handleRequestPersist() {
    await ensurePersistentStorage()
    const diag = await getStorageDiagnostics()
    setStorage(diag)
  }

  async function handleCopyDeviceId() {
    if (!deviceId || !navigator.clipboard?.writeText) return
    await navigator.clipboard.writeText(deviceId)
    setCopiedId(true)
    window.setTimeout(() => setCopiedId(false), 2000)
  }

  const waUrl = buildWhatsAppActivationUrl(deviceId, settings.shopName, status.mode)

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-pink-700" />
            <h2 className="text-base font-bold text-slate-900">الترخيص والاشتراك</h2>
          </div>
          <span
            className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
              status.mode === 'licensed'
                ? 'bg-pink-100 text-pink-800'
                : status.mode === 'trial'
                  ? 'bg-amber-100 text-amber-900'
                  : 'bg-rose-100 text-rose-800'
            }`}
          >
            {status.mode === 'licensed'
              ? status.plan
                ? LICENSE_PLAN_LABELS[status.plan]
                : 'مفعّل'
              : status.mode === 'trial'
                ? `تجريبي (${status.daysRemaining} يوم متبقي)`
                : 'منتهي — قراءة فقط'}
          </span>
        </div>

        <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
          <div>
            <span className="text-slate-500">رمز الجهاز: </span>
            <strong className="font-mono text-slate-900" dir="ltr">
              {deviceId || '...'}
            </strong>
          </div>
          <button
            type="button"
            onClick={() => void handleCopyDeviceId()}
            className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 font-bold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100"
          >
            {copiedId ? <Check className="h-3.5 w-3.5 text-pink-700" /> : <Copy className="h-3.5 w-3.5" />}
            {copiedId ? 'تم النسخ' : 'نسخ'}
          </button>
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={openActivationModal}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2.5 text-xs font-bold text-white hover:bg-slate-800"
          >
            <KeyRound className="h-4 w-4" />
            {status.mode === 'licensed' ? 'تجديد / تحديث الكود' : 'إدخال كود التفعيل'}
          </button>
          <a
            href={waUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-pink-700 px-3.5 py-2.5 text-xs font-bold text-white hover:bg-pink-800"
          >
            <MessageCircle className="h-4 w-4" />
            واتساب ({SUPPORT_DISPLAY_PHONE})
          </a>
        </div>
      </section>

      <ShopSettingsCard
        key={`${settings.shopName}:${settings.sypPiastersPerUsd}:${settings.roundingStepPiasters}`}
        initial={settings}
      />

      <button
        type="button"
        onClick={onOpenGuide}
        className="flex w-full items-center justify-between gap-3 rounded-2xl border border-pink-200 bg-pink-50/70 p-4 text-right shadow-xs transition hover:bg-pink-50"
      >
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-pink-700 text-white">
            <BookOpen className="h-5 w-5" />
          </span>
          <div>
            <div className="text-sm font-extrabold text-pink-950">دليل استخدام البرنامج</div>
            <div className="text-[11px] font-medium text-pink-800">
              شرح خطوة بخطوة لكل الأقسام — يعمل بدون إنترنت
            </div>
          </div>
        </div>
        <span className="text-xs font-extrabold text-pink-800">فتح ←</span>
      </button>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="mb-3 text-base font-bold text-slate-900">فحص النظام والتخزين</h2>

        <dl className="divide-y divide-slate-100 text-sm">
          <div className="flex items-center justify-between py-2.5">
            <dt className="flex items-center gap-2 text-slate-600">
              {isOnline ? (
                <Wifi className="h-4 w-4 text-pink-600" />
              ) : (
                <WifiOff className="h-4 w-4 text-amber-600" />
              )}
              الاتصال بالإنترنت
            </dt>
            <dd className={`font-bold ${isOnline ? 'text-pink-700' : 'text-amber-700'}`}>
              {isOnline ? 'متصل (Online)' : 'بدون إنترنت (Offline)'}
            </dd>
          </div>

          <div className="flex items-center justify-between py-2.5">
            <dt className="flex items-center gap-2 text-slate-600">
              {storage?.persisted ? (
                <CheckCircle2 className="h-4 w-4 text-pink-600" />
              ) : (
                <ShieldAlert className="h-4 w-4 text-amber-600" />
              )}
              حماية التخزين (storage.persisted)
            </dt>
            <dd className="flex items-center gap-2">
              <span className="font-bold text-slate-900">
                {storage === null
                  ? '...'
                  : storage.persisted === true
                    ? 'true (محمي)'
                    : storage.persisted === false
                      ? 'false'
                      : 'غير مدعوم'}
              </span>
              {storage?.persistSupported && storage.persisted === false && (
                <button
                  type="button"
                  onClick={() => void handleRequestPersist()}
                  className="rounded-lg bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-200"
                >
                  تفعيل
                </button>
              )}
            </dd>
          </div>

          <div className="flex items-center justify-between py-2.5">
            <dt className="flex items-center gap-2 text-slate-600">
              <HardDrive className="h-4 w-4 text-slate-500" />
              المساحة المستخدمة / المتاحة
            </dt>
            <dd className="font-medium text-slate-900" dir="ltr">
              {formatBytes(storage?.usageBytes ?? null)} / {formatBytes(storage?.quotaBytes ?? null)}
            </dd>
          </div>

          <div className="flex items-center justify-between py-2.5">
            <dt className="text-slate-600">Service Worker</dt>
            <dd className="font-medium text-slate-900">{swState}</dd>
          </div>

          <div className="flex items-center justify-between py-2.5">
            <dt className="flex items-center gap-2 text-slate-600">
              <Database className="h-4 w-4 text-slate-500" />
              سجلات Dexie
            </dt>
            <dd className="font-medium text-slate-900">
              {counts
                ? `${counts.products} أصناف · ${counts.invoices} فواتير · ${counts.purchases} شراء · ${counts.customers} زبائن · ${counts.suppliers} موردين · ${counts.expenses} مصاريف`
                : '...'}
            </dd>
          </div>

          <div className="flex items-center justify-between py-2.5">
            <dt className="text-slate-600">الإصدار ووقت البناء</dt>
            <dd className="text-xs font-medium text-slate-600" dir="ltr">
              v{__APP_VERSION__} · {__BUILD_TIME__.slice(0, 19).replace('T', ' ')}Z
            </dd>
          </div>

          <div className="flex items-center justify-between py-2.5">
            <dt className="text-slate-600">المطوّر</dt>
            <dd className="text-xs font-bold text-pink-800" dir="ltr">
              Alaa Zayood
            </dd>
          </div>
        </dl>
      </section>
    </div>
  )
}
