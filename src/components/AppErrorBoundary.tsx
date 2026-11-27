import { Component, type ErrorInfo, type ReactNode } from 'react'

interface Props {
  children: ReactNode
}

interface State {
  error: Error | null
}

export class AppErrorBoundary extends Component<Props, State> {
  override state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Boutiquo render error:', error, info)
  }

  override render() {
    if (this.state.error) {
      return (
        <div
          dir="rtl"
          className="flex min-h-dvh items-center justify-center bg-slate-50 p-4 text-slate-900"
        >
          <div className="w-full max-w-md rounded-3xl border border-rose-200 bg-white p-6 text-center shadow-sm">
            <h1 className="text-lg font-extrabold text-rose-800">حدث خطأ غير متوقع</h1>
            <p className="mt-2 text-xs text-slate-600">
              بياناتك محفوظة بأمان على جهازك. اضغط إعادة التحميل للمتابعة.
            </p>
            <p
              dir="ltr"
              className="mt-3 rounded-xl bg-slate-100 p-2.5 text-left font-mono text-[11px] text-rose-700"
            >
              {this.state.error.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 w-full rounded-xl bg-pink-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-pink-800"
            >
              إعادة تحميل التطبيق
            </button>
          </div>
        </div>
      )
    }

    return this.props.children
  }
}

