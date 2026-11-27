import Dexie, { type Table } from 'dexie'
import type {
  AppMetaRecord,
  CashMovementRecord,
  CategoryRecord,
  CustomerLedgerRecord,
  CustomerRecord,
  ExpenseRecord,
  HeldCartRecord,
  InvoiceRecord,
  ProductRecord,
  PurchaseRecord,
  StockMovementRecord,
  SupplierLedgerRecord,
  SupplierRecord,
} from './schema.ts'

const V1_STORES = {
  categories: 'id, name, sortOrder',
  products: 'id, name, barcode, categoryId, isActive, updatedAt',
  stockMovements: 'id, productId, type, referenceId, createdAt, [productId+createdAt]',
  appMeta: 'key',
}

const V2_STORES = {
  ...V1_STORES,
  customers: 'id, name, phone, isActive, updatedAt',
  invoices: 'id, invoiceNumber, type, originalInvoiceId, customerId, paymentType, createdAt',
  customerLedger: 'id, customerId, invoiceId, type, createdAt, [customerId+createdAt]',
  heldCarts: 'id, createdAt',
}

const V3_STORES = {
  ...V2_STORES,
  suppliers: 'id, name, phone, isActive, updatedAt',
  purchases: 'id, purchaseNumber, supplierId, paymentType, createdAt',
  supplierLedger: 'id, supplierId, purchaseId, type, createdAt, [supplierId+createdAt]',
}

const V4_STORES = {
  ...V3_STORES,
  expenses: 'id, category, incurredAt, createdAt',
}

const V6_STORES = {
  ...V4_STORES,
  cashMovements: 'id, type, createdAt',
}

export class BoutiquoDatabase extends Dexie {
  categories!: Table<CategoryRecord, string>
  products!: Table<ProductRecord, string>
  stockMovements!: Table<StockMovementRecord, string>
  appMeta!: Table<AppMetaRecord, string>
  customers!: Table<CustomerRecord, string>
  invoices!: Table<InvoiceRecord, string>
  customerLedger!: Table<CustomerLedgerRecord, string>
  heldCarts!: Table<HeldCartRecord, string>
  suppliers!: Table<SupplierRecord, string>
  purchases!: Table<PurchaseRecord, string>
  supplierLedger!: Table<SupplierLedgerRecord, string>
  expenses!: Table<ExpenseRecord, string>
  cashMovements!: Table<CashMovementRecord, string>

  constructor() {
    super('boutiquo_db')

    this.version(1).stores(V1_STORES)
    this.version(2).stores(V2_STORES)
    this.version(3).stores(V3_STORES)
    this.version(4).stores(V4_STORES)
    // v5: peg every SYP-priced product to the dollar at the current exchange rate.
    this.version(5)
      .stores(V4_STORES)
      .upgrade(async (tx) => {
        const rateRow = await tx.table<AppMetaRecord, string>('appMeta').get('sypPiastersPerUsd')
        const rate =
          typeof rateRow?.value === 'number' && rateRow.value > 0 ? rateRow.value : 15200
        await tx
          .table<ProductRecord, string>('products')
          .toCollection()
          .modify((p) => {
            if (p.currency === 'SYP' && !(p.pegRate && p.pegRate > 0)) {
              p.pegRate = rate
            }
          })
      })
    // v6: add cashMovements table for opening float, deposits, withdrawals, and daily drawer counts.
    this.version(6).stores(V6_STORES)
  }
}

export const db = new BoutiquoDatabase()
