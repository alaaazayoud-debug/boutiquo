import { createId } from './ids.ts'
import { formatMoney, money, roundMoney, sumMoney } from './money.ts'
import { assertSafeInt } from './numbers.ts'
import { calculateLineTotal, formatQuantity, gramsForValue, type SaleMode } from './quantity.ts'

export type InvoiceType = 'sale' | 'return'
export type PaymentType = 'cash' | 'credit'
export type LineEntryMode = 'piece' | 'weight' | 'value'

export interface InvoiceLine {
  lineId: string
  productId: string
  productName: string
  saleMode: SaleMode
  entryMode: LineEntryMode
  /** Positive integer in base units (pieces or grams). */
  quantityBase: number
  /** Resolved SYP price per piece or per kg in integer piasters. */
  unitPricePiasters: number
  /** Resolved SYP cost per piece or per kg in integer piasters. */
  unitCostPiasters: number
  /** Line total in SYP piasters. */
  lineTotalPiasters: number
  /** Line cost in SYP piasters. */
  lineCostPiasters: number
  /** When entryMode is 'value', stores the original target amount if used. */
  sourceLineId?: string
}

export interface BuildInvoiceLineInput {
  productId: string
  productName: string
  saleMode: SaleMode
  entryMode: LineEntryMode
  unitPriceSypPiasters: number
  unitCostSypPiasters: number
  /** For 'piece' or 'weight', provide quantityBase; for 'value', provide targetAmountPiasters. */
  quantityBase?: number
  targetAmountPiasters?: number
  roundStepPiasters?: number
}

export function buildInvoiceLine(input: BuildInvoiceLineInput): InvoiceLine {
  assertSafeInt(input.unitPriceSypPiasters, 'unitPriceSypPiasters')
  assertSafeInt(input.unitCostSypPiasters, 'unitCostSypPiasters')
  if (input.unitPriceSypPiasters < 0 || input.unitCostSypPiasters < 0) {
    throw new RangeError('Unit price and cost cannot be negative')
  }

  const roundStep = input.roundStepPiasters ?? 1
  const unitPrice = money(input.unitPriceSypPiasters, 'SYP')
  const unitCost = money(input.unitCostSypPiasters, 'SYP')

  let quantityBase: number
  let lineTotalPiasters: number

  if (input.entryMode === 'value') {
    if (input.saleMode !== 'weight') {
      throw new Error('Sale by value is only valid for weight-based products')
    }
    const targetPiasters = assertSafeInt(
      input.targetAmountPiasters ?? 0,
      'targetAmountPiasters',
    )
    if (targetPiasters <= 0) {
      throw new RangeError('Target value amount must be positive')
    }
    quantityBase = gramsForValue(money(targetPiasters, 'SYP'), unitPrice)
    if (quantityBase <= 0) {
      throw new RangeError('Calculated weight is 0 grams for this value')
    }
    lineTotalPiasters = targetPiasters
  } else {
    quantityBase = assertSafeInt(input.quantityBase ?? 0, 'quantityBase')
    if (quantityBase <= 0) {
      throw new RangeError('Line quantity must be positive')
    }
    const rawTotal = calculateLineTotal(unitPrice, input.saleMode, quantityBase)
    lineTotalPiasters =
      roundStep > 1 ? roundMoney(rawTotal, roundStep).amount : rawTotal.amount
  }

  const lineCostPiasters = calculateLineTotal(unitCost, input.saleMode, quantityBase).amount

  return {
    lineId: createId(),
    productId: input.productId,
    productName: input.productName,
    saleMode: input.saleMode,
    entryMode: input.entryMode,
    quantityBase,
    unitPricePiasters: input.unitPriceSypPiasters,
    unitCostPiasters: input.unitCostSypPiasters,
    lineTotalPiasters,
    lineCostPiasters,
  }
}

export interface InvoiceTotals {
  subtotalPiasters: number
  discountPiasters: number
  totalPiasters: number
  totalCostPiasters: number
}

export function calculateInvoiceTotals(
  lines: readonly Pick<InvoiceLine, 'lineTotalPiasters' | 'lineCostPiasters'>[],
  discountPiasters = 0,
): InvoiceTotals {
  assertSafeInt(discountPiasters, 'discountPiasters')
  if (discountPiasters < 0) {
    throw new RangeError('Discount cannot be negative')
  }

  const subtotal = sumMoney(
    lines.map((l) => money(l.lineTotalPiasters, 'SYP')),
    'SYP',
  ).amount
  const totalCost = sumMoney(
    lines.map((l) => money(l.lineCostPiasters, 'SYP')),
    'SYP',
  ).amount

  if (discountPiasters > subtotal) {
    throw new RangeError('Discount cannot exceed invoice subtotal')
  }

  return {
    subtotalPiasters: subtotal,
    discountPiasters,
    totalPiasters: subtotal - discountPiasters,
    totalCostPiasters: totalCost,
  }
}

export interface ReturnableLineInfo {
  line: InvoiceLine
  alreadyReturnedBase: number
  remainingBase: number
}

/**
 * Computes remaining returnable quantity for each line of a sale invoice
 * by subtracting quantities already reversed by prior return invoices.
 */
export function getReturnableLines(
  saleLines: readonly InvoiceLine[],
  priorReturns: readonly { lines: readonly InvoiceLine[] }[],
): ReturnableLineInfo[] {
  const returnedBySourceId = new Map<string, number>()

  for (const ret of priorReturns) {
    for (const line of ret.lines) {
      const key = line.sourceLineId ?? line.productId
      returnedBySourceId.set(key, (returnedBySourceId.get(key) ?? 0) + line.quantityBase)
    }
  }

  return saleLines.map((line) => {
    const returned = returnedBySourceId.get(line.lineId) ?? 0
    const remainingBase = Math.max(0, line.quantityBase - returned)
    return {
      line,
      alreadyReturnedBase: returned,
      remainingBase,
    }
  })
}

export function formatInvoiceNumber(type: InvoiceType, sequence: number): string {
  assertSafeInt(sequence, 'sequence')
  const prefix = type === 'return' ? 'RET' : 'INV'
  return `${prefix}-${String(sequence).padStart(4, '0')}`
}

export interface ReceiptShareData {
  shopName: string
  invoiceNumber: string
  type: InvoiceType
  createdAt: number
  paymentType: PaymentType
  customerName?: string
  lines: readonly InvoiceLine[]
  subtotalPiasters: number
  discountPiasters: number
  totalPiasters: number
  paidPiasters: number
  debtPiasters: number
}

export function formatReceiptText(receipt: ReceiptShareData): string {
  const dateStr = new Date(receipt.createdAt).toLocaleString('ar-SY', {
    dateStyle: 'short',
    timeStyle: 'short',
  })
  const title = receipt.type === 'return' ? 'إشعار مرتجع' : 'فاتورة مبيعات'
  const linesOut: string[] = [
    `${receipt.shopName}`,
    `${title} #${receipt.invoiceNumber}`,
    `التاريخ: ${dateStr}`,
  ]

  if (receipt.customerName) {
    linesOut.push(`الزبون: ${receipt.customerName}`)
  }

  linesOut.push('--------------------')
  for (const line of receipt.lines) {
    linesOut.push(
      `• ${line.productName} (${formatQuantity(line.quantityBase, line.saleMode)}): ${formatMoney(money(line.lineTotalPiasters))}`,
    )
  }
  linesOut.push('--------------------')

  if (receipt.discountPiasters > 0) {
    linesOut.push(`المجموع: ${formatMoney(money(receipt.subtotalPiasters))}`)
    linesOut.push(`الخصم: ${formatMoney(money(receipt.discountPiasters))}`)
  }

  linesOut.push(`الإجمالي: ${formatMoney(money(receipt.totalPiasters))}`)
  linesOut.push(
    receipt.paymentType === 'cash'
      ? 'الدفع: نقدي'
      : `الدفع: آجل (مدفوع ${formatMoney(money(receipt.paidPiasters))} — متبقي ${formatMoney(money(receipt.debtPiasters))})`,
  )

  return linesOut.join('\n')
}

