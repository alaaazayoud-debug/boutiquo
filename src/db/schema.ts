import type {
  Currency,
  InvoiceLine,
  InvoiceType,
  PaymentType,
  SaleMode,
} from '../core/index.ts'

export interface CategoryRecord {
  id: string
  name: string
  sortOrder: number
  createdAt: number
  updatedAt: number
}

export interface ProductRecord {
  id: string
  name: string
  barcode?: string
  categoryId: string
  saleMode: SaleMode
  /** Sale price in integer piasters (or cents): per piece for 'piece', per kg for 'weight'. */
  salePricePiasters: number
  /** Cost price in integer piasters (or cents): per piece for 'piece', per kg for 'weight'. */
  costPricePiasters: number
  /** Entry currency. Prices are always pegged to USD (see `pegRate`). */
  currency: Currency
  /**
   * For SYP-entered prices: SYP piasters per 1 USD at the moment the price was set.
   * USD value = amount / pegRate, so SYP display floats with today's exchange rate.
   */
  pegRate?: number
  /** Low-stock threshold in base units (pieces or grams). */
  minStockBase: number
  isActive: boolean
  createdAt: number
  updatedAt: number
}

export type StockMovementType = 'opening' | 'purchase' | 'sale' | 'return' | 'adjustment'

export interface StockMovementRecord {
  id: string
  productId: string
  type: StockMovementType
  /** Signed integer delta in base units (pieces or grams). Positive increases stock, negative reduces it. */
  quantityDeltaBase: number
  unitCostPiasters?: number
  referenceId?: string
  note?: string
  createdAt: number
}

export interface AppMetaRecord {
  key: string
  value: string | number | boolean
  updatedAt: number
}

export interface ProductWithStock extends ProductRecord {
  categoryName: string
  /** Computed solely as the sum of stockMovements for this product. */
  stockBase: number
}

export interface CustomerRecord {
  id: string
  name: string
  phone?: string
  note?: string
  isActive: boolean
  createdAt: number
  updatedAt: number
}

export interface CustomerWithBalance extends CustomerRecord {
  /** Positive means customer owes the shop (in SYP piasters). */
  balancePiasters: number
  /** Net total withdrawn/purchased by this customer (sales - returns, in SYP piasters). */
  totalPurchasesPiasters: number
  /** Number of sale invoices linked to this customer. */
  invoiceCount: number
  /** Timestamp of the most recent sale invoice for this customer. */
  lastInvoiceAt?: number
}

export interface InvoiceRecord {
  id: string
  invoiceNumber: string
  type: InvoiceType
  originalInvoiceId?: string
  originalInvoiceNumber?: string
  customerId?: string
  customerName?: string
  shopNameSnapshot: string
  exchangeRateSnapshot: number
  paymentType: PaymentType
  lines: InvoiceLine[]
  subtotalPiasters: number
  discountPiasters: number
  totalPiasters: number
  paidPiasters: number
  debtPiasters: number
  totalCostPiasters: number
  note?: string
  createdAt: number
}

export type CustomerLedgerEntryType = 'sale_debt' | 'payment' | 'return_credit'

export interface CustomerLedgerRecord {
  id: string
  customerId: string
  invoiceId?: string
  type: CustomerLedgerEntryType
  /** Signed SYP piasters: positive increases customer debt, negative decreases debt. */
  amountDeltaPiasters: number
  /** SYP piasters per 1 USD at the time of payment/entry. */
  exchangeRateSnapshot?: number
  note?: string
  createdAt: number
}

export interface HeldCartRecord {
  id: string
  label: string
  customerId?: string
  customerName?: string
  discountPiasters: number
  lines: InvoiceLine[]
  createdAt: number
}

export interface SupplierRecord {
  id: string
  name: string
  phone?: string
  note?: string
  isActive: boolean
  createdAt: number
  updatedAt: number
}

export interface SupplierWithBalance extends SupplierRecord {
  /** Positive means the shop owes this supplier in SYP piasters. */
  balanceSypPiasters: number
  /** Positive means the shop owes this supplier in USD cents. */
  balanceUsdCents: number
  /** Total purchased from this supplier in USD cents. */
  totalPurchasesUsdCents: number
  /** Total purchased from this supplier in SYP piasters. */
  totalPurchasesSypPiasters: number
  /** Number of purchase invoices linked to this supplier. */
  invoiceCount: number
  /** Timestamp of the most recent purchase invoice from this supplier. */
  lastPurchaseAt?: number
}

export interface PurchaseLine {
  lineId: string
  productId: string
  productName: string
  saleMode: SaleMode
  /** Purchased quantity in base units (pieces or grams). */
  quantityBase: number
  /** Unit purchase cost in minor units of purchase currency (per piece or per kg). */
  unitCostPiasters: number
  /** Exact unit purchase cost in thousandths (1/1000) of purchase currency major unit when entered with 3 decimals. */
  unitCostMillis?: number
  /** Line total cost in minor units of purchase currency. */
  lineTotalPiasters: number
  /** Optional updated sale price in product's own currency minor units. */
  updatedSalePricePiasters?: number
}

export interface PurchaseRecord {
  id: string
  purchaseNumber: string
  supplierId: string
  supplierName: string
  supplierInvoiceRef?: string
  shopNameSnapshot: string
  exchangeRateSnapshot: number
  /** Currency of the purchase invoice (defaults to 'SYP' for legacy rows). */
  currency?: Currency
  paymentType: PaymentType
  lines: PurchaseLine[]
  totalPiasters: number
  paidPiasters: number
  debtPiasters: number
  /** Actual cash currency paid out at purchase time (defaults to `currency` for legacy rows). */
  cashCurrency?: Currency
  /** Actual cash minor units paid out from drawer at purchase time. */
  cashPaidPiasters?: number
  /** Exchange rate (SYP piasters per 1 USD) used when paying across currencies. */
  cashExchangeRateUsed?: number
  note?: string
  createdAt: number
}

export type SupplierLedgerEntryType = 'purchase_debt' | 'payment'

export interface SupplierLedgerRecord {
  id: string
  supplierId: string
  purchaseId?: string
  type: SupplierLedgerEntryType
  /** Debt currency ('SYP' | 'USD', defaults to 'SYP' for legacy rows). */
  currency?: Currency
  /** Signed minor units in `currency`: positive increases what the shop owes, negative decreases debt. */
  amountDeltaPiasters: number
  /** Actual cash currency paid out when settling across currencies. */
  cashCurrency?: Currency
  /** Actual cash minor units paid out from register when `type === 'payment'`. */
  cashAmountPiasters?: number
  /** Exchange rate (SYP piasters per 1 USD) when settled cross-currency. */
  exchangeRateUsed?: number
  note?: string
  createdAt: number
}

export type ExpenseCategory = 'إيجار' | 'كهرباء وماء' | 'رواتب' | 'نقل' | 'صيانة' | 'نثرية'

export interface ExpenseRecord {
  id: string
  title: string
  category: ExpenseCategory
  amountPiasters: number
  /** SYP piasters per 1 USD at the time the expense was recorded. */
  exchangeRateSnapshot?: number
  /** Set when an expense is voided/reversed (append-only audit trail; excluded from P&L and cash). */
  voidedAt?: number
  incurredAt: number
  note?: string
  createdAt: number
}

export type CashMovementType = 'opening' | 'deposit' | 'withdrawal' | 'adjustment'

export interface CashMovementRecord {
  id: string
  type: CashMovementType
  /** Signed SYP piasters: positive increases drawer balance, negative decreases it. */
  amountDeltaPiasters: number
  /** SYP piasters per 1 USD at the moment the movement was recorded. */
  exchangeRateSnapshot: number
  /** For 'adjustment' (daily cash count): system-expected balance before reconciliation. */
  expectedPiasters?: number
  /** For 'adjustment' (daily cash count): physical counted cash in drawer. */
  actualPiasters?: number
  note?: string
  createdAt: number
}
