import { KeyRound, Lock, MessageCircle, Sparkles } from 'lucide-react'
import { buildWhatsAppActivationUrl, SUPPORT_DISPLAY_PHONE } from '../../core/index.ts'
import { useLicense } from './licenseContextValue.ts'

interface LicenseBannerProps {
  shopName: string
}

export function LicenseBanner({ shopName }: LicenseBannerProps) {
  const { deviceId, status, isLoaded, openActivationModal } = useLicense()

  if (!isLoaded || !status.showReminder) {
    return null
  }

  const isExpired = !status.canWrite
  const waUrl = buildWhatsAppActivationUrl(deviceId, shopName, status.mode)

  return (
    <div
      role="status"
      className={`mb-4 rounded-2xl border px-4 py-3 text-xs shadow-xs print:hidden ${
        isExpired
          ? 'border-rose-300 bg-rose-50 text-rose-950'
          : 'border-amber-200 bg-amber-50 text-amber-950'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-2.5">
          {isExpired ? (
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" />
          ) : (
            <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
          )}
          <div>
            {isExpired ? (
              <>
                <div className="font-extrabold text-rose-950">
                  {status.expiredFrom === 'licensed'
                    ? 'انتهت مدة اشتراكك السنوي — التطبيق بوضع القراءة فقط'
                    : 'انتهت فترة التجربة المجانية (30 يوماً) — التطبيق بوضع القراءة فقط'}
                </div>
                <div className="mt-0.5 text-[11px] text-rose-800">
                  بياناتك وفواتيرك محفوظة بالكامل ويمكنك تصفحها وأخذ نسخة احتياطية بأي وقت. للتفعيل
                  أرسل رمز الجهاز على واتساب: <strong dir="ltr">{SUPPORT_DISPLAY_PHONE}</strong>
                </div>
              </>
            ) : (
              <>
                <div className="font-extrabold text-amber-950">
                  {status.mode === 'licensed'
                    ? `متبقي ${status.daysRemaining} يوم على انتهاء الاشتراك`
                    : `متبقي ${status.daysRemaining} يوم على انتهاء التجربة المجانية`}
                </div>
                <div className="mt-0.5 text-[11px] text-amber-900">
                  إذا أعجبك التطبيق أرسل رمز جهازك على الرقم{' '}
                  <strong dir="ltr">{SUPPORT_DISPLAY_PHONE}</strong> للتفعيل.
                </div>
              </>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <a
            href={waUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded-xl bg-pink-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-pink-800"
          >
            <MessageCircle className="h-3.5 w-3.5" />
            واتساب التفعيل
          </a>
          <button
            type="button"
            onClick={openActivationModal}
            className={`inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-bold ${
              isExpired
                ? 'border-rose-300 bg-white text-rose-900 hover:bg-rose-100'
                : 'border-amber-300 bg-white text-amber-950 hover:bg-amber-100'
            }`}
          >
            <KeyRound className="h-3.5 w-3.5" />
            إدخال كود
          </button>
        </div>
      </div>
    </div>
  )
}

