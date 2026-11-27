import { computeFinancialReport, type FinancialReportSummary, type ReportPeriod } from '../core/index.ts'
import { db } from './database.ts'
import { getShopSettings } from './settings.ts'

export async function loadFinancialReportForPeriod(
  period: ReportPeriod,
): Promise<FinancialReportSummary> {
  const [invoices, purchases, customerLedger, supplierLedger, expenses, settings] =
    await Promise.all([
      db.invoices.toArray(),
      db.purchases.toArray(),
      db.customerLedger.toArray(),
      db.supplierLedger.toArray(),
      db.expenses.toArray(),
      getShopSettings(),
    ])

  return computeFinancialReport({
    period,
    invoices,
    purchases,
    customerLedger,
    supplierLedger,
    expenses,
    currentRate: settings.sypPiastersPerUsd,
  })
}

