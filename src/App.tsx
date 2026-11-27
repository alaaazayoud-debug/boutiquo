import { useLiveQuery } from 'dexie-react-hooks'
import {
  ArrowLeftRight,
  CircleHelp,
  FileText,
  Package,
  Settings,
  ShoppingBag,
  Truck,
  Wallet,
} from 'lucide-react'
import { lazy, Suspense, useRef, useState } from 'react'
import { BoutiquoLogo } from './components/BoutiquoLogo.tsx'
import { formatMoney, money } from './core/index.ts'
import { DEFAULT_SHOP_SETTINGS, getShopSettings } from './db/index.ts'
import { DebugView } from './features/debug/DebugView.tsx'
import { BackupReminderBanner } from './features/finance/BackupReminderBanner.tsx'
import { FinancePage } from './features/finance/FinancePage.tsx'
import { UserGuideModal } from './features/guide/UserGuideModal.tsx'
import { InvoicesPage } from './features/invoices/InvoicesPage.tsx'
import { ActivationModal } from './features/license/ActivationModal.tsx'
import { LicenseBanner } from './features/license/LicenseBanner.tsx'
import { LicenseProvider } from './features/license/LicenseContext.tsx'
import { ProductsPage } from './features/products/ProductsPage.tsx'
import { PurchasesPage } from './features/purchases/PurchasesPage.tsx'
import { SalesPage } from './features/sales/SalesPage.tsx'
import { QuickExchangeRateModal } from './features/settings/QuickExchangeRateModal.tsx'
import { InstallPwaBanner } from './pwa/InstallPwaBanner.tsx'
import { UpdatePromptBanner } from './pwa/UpdatePromptBanner.tsx'
import { useOnlineStatus } from './pwa/useNetworkStatus.ts'

const KeygenPage = lazy(() =>
  import('./features/license/KeygenPage.tsx').then((m) => ({ default: m.KeygenPage })),
)

type Tab = 'sales' | 'invoices' | 'purchases' | 'products' | 'finance' | 'debug' | 'keygen'

function getInitialTab(): Tab {
  if (typeof window === 'undefined') return 'sales'
  const path = window.location.pathname
  if (path === '/keygen') return 'keygen'
  if (path === '/debug') return 'debug'
  if (path === '/invoices') return 'invoices'
  if (path === '/purchases') return 'purchases'
  if (path === '/products') return 'products'
  if (path === '/finance') return 'finance'
  return 'sales'
}

function AppShell() {
  const [tab, setTab] = useState<Tab>(getInitialTab)
  const [showQuickRate, setShowQuickRate] = useState(false)
  const [showGuide, setShowGuide] = useState(false)
  const devTapRef = useRef<{ count: number; lastAt: number }>({ count: 0, lastAt: 0 })
  const isOnline = useOnlineStatus()
  const settings = useLiveQuery(() => getShopSettings(), [], DEFAULT_SHOP_SETTINGS)

  function navigateTab(next: Tab) {
    setTab(next)
    const pathMap: Record<Tab, string> = {
      sales: '/',
      invoices: '/invoices',
      purchases: '/purchases',
      products: '/products',
      finance: '/finance',
      debug: '/debug',
      keygen: '/keygen',
    }
    const targetPath = pathMap[next]
    if (window.location.pathname !== targetPath) {
      window.history.replaceState(null, '', targetPath)
    }
  }

  function handleDeveloperSignatureTap() {
    const now = Date.now()
    const prev = devTapRef.current
    const count = now - prev.lastAt < 2500 ? prev.count + 1 : 1
    devTapRef.current = { count, lastAt: now }
    if (count >= 5) {
      devTapRef.current = { count: 0, lastAt: 0 }
      navigateTab('keygen')
    }
  }

  const containerWidth = tab === 'sales' ? 'max-w-5xl' : 'max-w-2xl'

  return (
    <div className="flex min-h-dvh flex-col bg-gradient-to-b from-pink-50/50 via-slate-50 to-fuchsia-50/30 pb-24">
      <header className="sticky top-0 z-10 border-b border-pink-100/80 bg-white/90 shadow-2xs backdrop-blur-md print:hidden">
        <div className={`mx-auto flex items-center justify-between px-4 py-3 ${containerWidth}`}>
          <button
            type="button"
            onClick={() => navigateTab('sales')}
            className="flex items-center gap-2.5 text-right"
          >
            <BoutiquoLogo className="h-9 w-9 shrink-0 drop-shadow-xs" />
            <div>
              <h1 className="text-lg font-extrabold leading-tight text-slate-900">
                {settings.shopName}
              </h1>
              <p className="text-[11px] font-medium text-slate-500">مبيعات ومخزون ملابس بدون إنترنت</p>
            </div>
          </button>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowQuickRate(true)}
              title="تحديث سعر الصرف"
              className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:border-pink-300 hover:bg-pink-50 hover:text-pink-800"
            >
              <ArrowLeftRight className="h-3 w-3 text-pink-700" />
              <span dir="ltr">1$ = {formatMoney(money(settings.sypPiastersPerUsd))}</span>
            </button>

            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
                isOnline ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-800'
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${isOnline ? 'bg-emerald-500' : 'bg-amber-500'}`}
              />
              <span className="hidden sm:inline">{isOnline ? 'متصل' : 'وضع محلي'}</span>
            </span>

            <button
              type="button"
              aria-label="دليل الاستخدام"
              title="دليل الاستخدام"
              onClick={() => setShowGuide(true)}
              className="rounded-xl p-2 text-slate-500 transition hover:bg-slate-100 hover:text-pink-700"
            >
              <CircleHelp className="h-5 w-5" />
            </button>

            <button
              type="button"
              aria-label="الإعدادات وفحص النظام"
              onClick={() => navigateTab(tab === 'debug' ? 'sales' : 'debug')}
              className={`rounded-xl p-2 transition ${
                tab === 'debug'
                  ? 'bg-pink-100 text-pink-800'
                  : 'text-slate-500 hover:bg-slate-100'
              }`}
            >
              <Settings className="h-5 w-5" />
            </button>
          </div>
        </div>
      </header>

      <main className={`mx-auto w-full flex-1 px-4 py-4 ${containerWidth}`}>
        <UpdatePromptBanner />
        <InstallPwaBanner />
        <LicenseBanner shopName={settings.shopName} />
        <BackupReminderBanner />
        {tab === 'sales' && (
          <SalesPage settings={settings} onGoToProducts={() => navigateTab('products')} />
        )}
        {tab === 'invoices' && <InvoicesPage settings={settings} />}
        {tab === 'purchases' && <PurchasesPage settings={settings} />}
        {tab === 'products' && <ProductsPage settings={settings} />}
        {tab === 'finance' && <FinancePage settings={settings} />}
        {tab === 'debug' && (
          <DebugView settings={settings} onOpenGuide={() => setShowGuide(true)} />
        )}
        {tab === 'keygen' && (
          <Suspense
            fallback={
              <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
                جاري فتح مولّد التراخيص...
              </div>
            }
          >
            <KeygenPage onBackToApp={() => navigateTab('sales')} />
          </Suspense>
        )}
      </main>

      <footer className="mx-auto w-full max-w-2xl px-4 pb-3 pt-4 text-center print:hidden">
        <p className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
          <span>بوتيك</span>
          <span className="h-1 w-1 rounded-full bg-pink-500/70" />
          <button
            type="button"
            onClick={handleDeveloperSignatureTap}
            className="cursor-default select-none text-[11px] font-medium text-slate-400"
          >
            تطوير <strong className="font-semibold text-slate-500">Alaa Zayood</strong>
          </button>
        </p>
      </footer>

      <nav
        aria-label="التنقل الرئيسي"
        className="fixed inset-x-0 bottom-0 z-10 border-t border-pink-100/80 bg-white/95 backdrop-blur-md print:hidden"
      >
        <div className="mx-auto grid max-w-2xl grid-cols-5 px-1 py-1">
          <button
            type="button"
            onClick={() => navigateTab('sales')}
            className={`flex flex-col items-center gap-1 rounded-2xl py-2 text-[11px] font-bold transition ${
              tab === 'sales' ? 'bg-pink-50/90 text-pink-700' : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            <ShoppingBag className="h-5 w-5" />
            البيع
          </button>
          <button
            type="button"
            onClick={() => navigateTab('invoices')}
            className={`flex flex-col items-center gap-1 rounded-2xl py-2 text-[11px] font-bold transition ${
              tab === 'invoices' ? 'bg-pink-50/90 text-pink-700' : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            <FileText className="h-5 w-5" />
            الفواتير
          </button>
          <button
            type="button"
            onClick={() => navigateTab('purchases')}
            className={`flex flex-col items-center gap-1 rounded-2xl py-2 text-[11px] font-bold transition ${
              tab === 'purchases' ? 'bg-pink-50/90 text-pink-700' : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            <Truck className="h-5 w-5" />
            المشتريات
          </button>
          <button
            type="button"
            onClick={() => navigateTab('products')}
            className={`flex flex-col items-center gap-1 rounded-2xl py-2 text-[11px] font-bold transition ${
              tab === 'products' ? 'bg-pink-50/90 text-pink-700' : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            <Package className="h-5 w-5" />
            الأصناف
          </button>
          <button
            type="button"
            onClick={() => navigateTab('finance')}
            className={`flex flex-col items-center gap-1 rounded-2xl py-2 text-[11px] font-bold transition ${
              tab === 'finance' ? 'bg-pink-50/90 text-pink-700' : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            <Wallet className="h-5 w-5" />
            المالية
          </button>
        </div>
      </nav>

      <ActivationModal shopName={settings.shopName} />

      {showQuickRate && (
        <QuickExchangeRateModal
          settings={settings}
          onClose={() => setShowQuickRate(false)}
        />
      )}

      {showGuide && <UserGuideModal onClose={() => setShowGuide(false)} />}
    </div>
  )
}

export default function App() {
  return (
    <LicenseProvider>
      <AppShell />
    </LicenseProvider>
  )
}
