import {
  BarChart3,
  BookOpen,
  HardDriveDownload,
  Package,
  ShoppingBag,
  Smartphone,
  Truck,
  Vault,
  X,
} from 'lucide-react'
import { SUPPORT_DISPLAY_PHONE } from '../../core/index.ts'

interface UserGuideModalProps {
  onClose: () => void
}

const GUIDE_SECTIONS = [
  {
    icon: Smartphone,
    title: '1. البداية السريعة وتثبيت التطبيق',
    points: [
      'اضغط على زر «تثبيت» أو من قائمة المتصفح اختر «إضافة إلى الشاشة الرئيسية» ليعمل التطبيق بدون إنترنت كأنه تطبيق عادي.',
      'من شريط الأعلى اضغط على سعر الصرف (مثل 1$ = 152 ل.س) لتعديله يومياً في أي لحظة.',
      'من أيقونة الإعدادات (الترس) يمكنك تغيير اسم المحل وتفعيل اشتراكك.',
    ],
  },
  {
    icon: Package,
    title: '2. الأصناف وربط الأسعار بالدولار',
    points: [
      'أضف أصناف الملابس بالقطعة (مع المقاس واللون في الاسم أو القسم)، أو استورد قائمة كاملة دفعة واحدة من ملف Excel.',
      'الدولار هو المعيار: حتى لو كتبت السعر بالليرة، يُربط تلقائياً بسعر صرف اليوم ويتحدّث سعر البيع بالليرة تلقائياً عند تغيير سعر الصرف.',
      'استخدم زر «جرد» لتعديل الكمية الفعلية الموجودة في المحل بدقة دون تلاعب بالسجل.',
    ],
  },
  {
    icon: ShoppingBag,
    title: '3. البيع السريع والمرتجعات',
    points: [
      'اضغط على الصنف لإضافته للسلة بالقطعة، أو امسح الباركود لإضافته فوراً.',
      'يمكنك تعليق سلة زبون مؤقتاً لخدمة زبون آخر، أو البيع آجل (دين) مع دفعة جزئية.',
      'بعد الحفظ يمكنك مشاركة الفاتورة على واتساب أو طباعتها، ومن تبويب «الفواتير» يمكنك عمل مرتجع كلي أو جزئي واختيار رد المبلغ كاش من الصندوق أو خصمه من دين الزبون.',
    ],
  },
  {
    icon: Truck,
    title: '4. المشتريات والموردين',
    points: [
      'سجّل فواتير الشراء بالدولار (للمستورد) أو بالليرة (للمحلي) — يحسب البرنامج متوسط التكلفة الجديد ويزيد المخزون تلقائياً.',
      'عند دفع فاتورة دولار نقداً أو تسديد دين مورد بالدولار، الافتراضي هو الخصم من صندوق الليرة حسب سعر الصرف (مع إمكانية اختيار دفع دولار كاش).',
    ],
  },
  {
    icon: Vault,
    title: '5. صندوق الكاش (الدرج) وجرد نهاية اليوم',
    points: [
      'ابدأ بتعيين «الرصيد الافتتاحي» الموجود في الدرج ليطابق النظام الواقع بدقة.',
      'استخدم «سحب شخصي» عند أخذ مصروف للبيت أو ترحيل الغلة للخزنة (ينقّص الصندوق بدون أن ينقّص صافي الربح).',
      'في نهاية اليوم أو عند تسليم الشيفت، اضغط «جرد الدرج» واكتب المبلغ الذي عددته بيدك ليظهر فوراً إن كان الدرج مطابقاً 100% أو فيه زيادة/عجز.',
    ],
  },
  {
    icon: BarChart3,
    title: '6. التقارير والأرباح',
    points: [
      'من «المالية ← التقارير» راقب صافي المبيعات، التكلفة، المصاريف، وصافي الربح الحقيقي بالليرة وبالدولار معاً (محسوباً بسعر صرف يوم كل فاتورة).',
      'تابع «الأصناف الأكثر مبيعاً» والذمم القائمة لك على الزبائن وعليك للموردين.',
    ],
  },
  {
    icon: HardDriveDownload,
    title: '7. حماية بياناتك (النسخ الاحتياطي)',
    points: [
      'بياناتك محفوظة على جهازك فقط ليعمل التطبيق بدون إنترنت.',
      'اضغط «إنشاء ومشاركة نسخة احتياطية» من «المالية ← النسخ» مرة كل يومين وأرسل الملف لنفسك على واتساب — هكذا لو ضاع الهاتف أو بدّلته تستعيد كل حساباتك بضغطة زر!',
    ],
  },
] as const

export function UserGuideModal({ onClose }: UserGuideModalProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/55 p-0 sm:items-center sm:p-4">
      <div className="flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl bg-white shadow-xl sm:rounded-3xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-2">
            <BookOpen className="h-5 w-5 text-pink-700" />
            <div>
              <h2 className="text-base font-extrabold text-slate-900">دليل استخدام بوتيك</h2>
              <p className="text-[11px] text-slate-500">شرح سريع وعملي لكل أقسام البرنامج</p>
            </div>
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

        <div className="space-y-3 overflow-y-auto p-5 text-xs">
          {GUIDE_SECTIONS.map((sec) => {
            const Icon = sec.icon
            return (
              <section
                key={sec.title}
                className="rounded-2xl border border-slate-200 bg-slate-50/60 p-3.5"
              >
                <h3 className="mb-2 flex items-center gap-2 text-sm font-extrabold text-slate-900">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-pink-100 text-pink-800">
                    <Icon className="h-4 w-4" />
                  </span>
                  {sec.title}
                </h3>
                <ul className="space-y-1.5 pr-2 text-slate-700">
                  {sec.points.map((pt) => (
                    <li key={pt} className="leading-relaxed">
                      • {pt}
                    </li>
                  ))}
                </ul>
              </section>
            )
          })}

          <div className="rounded-2xl border border-pink-200 bg-pink-50 p-3 text-center text-[11px] font-semibold text-pink-950">
            للدعم الفني أو التفعيل، تواصل عبر واتساب على الرقم{' '}
            <strong dir="ltr">{SUPPORT_DISPLAY_PHONE}</strong>
          </div>
        </div>

        <div className="border-t border-slate-100 p-4">
          <button
            type="button"
            onClick={onClose}
            className="w-full rounded-xl bg-pink-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-pink-800"
          >
            فهمت، إغلاق الدليل
          </button>
        </div>
      </div>
    </div>
  )
}
