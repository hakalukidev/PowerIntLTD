import { complaintRef, lineItems, lineReplacementId, replacementRef, returnRef, supplierReturnRef } from './replacementLinks'
import { computeMonthlyPay, currentMonthKey, formatMonthLabel, payrollSchedule, supplierPaymentMethodLabel } from './utils'
import type {
  CreditLedgerEntryRecord,
  EmployeeRecord,
  ERPData,
  OrderRecord,
  ProductRecord,
  PurchaseRecord,
  ReplacementRecord,
  ReplacementReturnRecord,
  SupplierPaymentRecord,
  SupplierReturnRecord,
} from './types'

/**
 * One line of a dealer's or supplier's sheet. Credit is goods given (or received from a
 * supplier) and charges, which raise the balance; debit is money paid, which lowers it.
 */
export type LedgerRow = {
  id: string
  /** The bill (invoice) number the line belongs to; empty for lines without a bill. */
  billNumber: string
  date: string
  particulars: string
  qty: number | null
  unitPrice: number | null
  debit: number
  credit: number
  /** A hand-written ledger entry, which staff may delete. */
  removable: boolean
  /** The submitted delivery document, on the first line of its order. */
  documentUrl?: string
}

export type LedgerRowWithBalance = LedgerRow & { balance: number }

export type LedgerTotals = { qty: number; debit: number; credit: number; balance: number }

/** A dealer's sheet: bills and payments on orders, plus hand-written ledger entries, oldest first. */
export function buildCustomerLedger(customerId: string, orders: OrderRecord[], entries: CreditLedgerEntryRecord[]): LedgerRow[] {
  const rows: LedgerRow[] = []

  for (const order of orders.filter((entry) => entry.customerId === customerId)) {
    ;(order.items ?? []).forEach((item, index) => {
      rows.push({
        id: `${order.id}-${item.productId}`,
        billNumber: order.billNumber ?? '',
        date: order.createdAt,
        particulars: item.productName,
        qty: item.quantity,
        unitPrice: item.unitPrice,
        debit: 0,
        credit: item.quantity * item.unitPrice,
        removable: false,
        documentUrl: index === 0 && order.delivery?.status === 'submitted' ? order.delivery.documentUrl : undefined,
      })
    })
    if ((order.discount ?? 0) > 0) {
      rows.push({
        id: `${order.id}-discount`,
        billNumber: order.billNumber ?? '',
        date: order.createdAt,
        particulars: `Discount (${order.billNumber})`,
        qty: null,
        unitPrice: null,
        debit: order.discount ?? 0,
        credit: 0,
        removable: false,
      })
    }
    if (order.paid > 0) {
      rows.push({
        id: `${order.id}-payment`,
        billNumber: order.billNumber ?? '',
        date: order.createdAt,
        particulars: `Payment received (${order.billNumber})`,
        qty: null,
        unitPrice: null,
        debit: order.paid,
        credit: 0,
        removable: false,
      })
    }
  }

  for (const entry of entries.filter((item) => item.customerId === customerId)) {
    rows.push({
      id: entry.id,
      billNumber: entry.billNumber ?? '',
      date: entry.date,
      particulars: entry.particulars,
      qty: entry.qty || null,
      unitPrice: entry.unitPrice || null,
      debit: entry.debit,
      credit: entry.credit,
      // The opening due follows the customer form, and a cancelled order's line its approval, so neither is deleted here.
      removable: !entry.kind,
    })
  }

  // The opening due comes before everything else on the sheet, even a line dated the same day.
  const openingId = openingDueEntryId(customerId)
  return rows.sort((left, right) => Number(right.id === openingId) - Number(left.id === openingId) || left.date.localeCompare(right.date))
}

/**
 * Orders whose bill is taken off the dealer's sheet right now: more "Cancelled" lines than
 * "Reinstated" ones were written for them.
 */
export function reversedOrderIds(entries: CreditLedgerEntryRecord[]) {
  const net = new Map<string, number>()
  for (const entry of entries) {
    if (!entry.orderId || (entry.kind !== 'order_cancelled' && entry.kind !== 'order_reinstated')) continue
    net.set(entry.orderId, (net.get(entry.orderId) ?? 0) + (entry.kind === 'order_cancelled' ? 1 : -1))
  }
  return new Set([...net].filter(([, count]) => count > 0).map(([orderId]) => orderId))
}

/** The ledger line holding a dealer's opening due; one per dealer, so its id is fixed. */
export function openingDueEntryId(customerId: string) {
  return `credit_entry_opening_${customerId}`
}

/**
 * A dealer's due: the closing balance of their sheet (orders, discounts, payments, deposits,
 * hand-written entries and the opening due). The only place a dealer's due is worked out;
 * `customer.due` is this value, saved alongside every change to the sheet. Negative is an advance.
 */
export function computeCustomerBalance(customerId: string, orders: OrderRecord[], entries: CreditLedgerEntryRecord[]) {
  return ledgerTotalsOf(withRunningBalance(buildCustomerLedger(customerId, orders, entries))).balance
}

/**
 * The dealer's balance going into an order: every line dated on or before the order's day,
 * leaving out the order itself.
 */
export function customerBalanceBefore(customerId: string, orderDate: string, orderId: string, orders: OrderRecord[], entries: CreditLedgerEntryRecord[]) {
  const day = orderDate.slice(0, 10)
  return buildCustomerLedger(
    customerId,
    orders.filter((order) => order.id !== orderId),
    entries
  )
    .filter((row) => row.date.slice(0, 10) <= day)
    .reduce((balance, row) => balance + row.credit - row.debit, 0)
}

/**
 * A supplier's sheet: what was owed before (opening due), goods received from them, and the
 * payments to them an admin approved. Its balance matches `computeSupplierPayables`.
 */
export function buildSupplierLedger(
  supplierId: string,
  purchases: PurchaseRecord[],
  payments: SupplierPaymentRecord[],
  opening?: { amount: number; date: string }
): LedgerRow[] {
  const rows: LedgerRow[] = []

  for (const purchase of purchases.filter((entry) => entry.supplierId === supplierId)) {
    rows.push({
      id: purchase.id,
      billNumber: '',
      date: purchase.createdAt,
      particulars: purchase.productName,
      qty: purchase.quantity,
      unitPrice: purchase.unitCost,
      debit: 0,
      credit: purchase.total,
      removable: false,
    })
  }

  for (const payment of payments.filter((entry) => entry.supplierId === supplierId && entry.status === 'approved')) {
    rows.push({
      id: payment.id,
      billNumber: '',
      date: payment.date || payment.createdAt,
      particulars: [`Payment (${supplierPaymentMethodLabel(payment)})`, payment.purpose].filter(Boolean).join(' — '),
      // Goods given as payment show their quantity and unit price on the sheet.
      qty: payment.method === 'goods' ? payment.goodsQuantity ?? null : null,
      unitPrice: payment.method === 'goods' ? payment.goodsUnitPrice ?? null : null,
      debit: payment.amount,
      credit: 0,
      removable: false,
    })
  }

  rows.sort((left, right) => left.date.localeCompare(right.date))
  if (opening && opening.amount > 0) {
    rows.unshift({
      id: `${supplierId}-opening`,
      billNumber: '',
      date: opening.date,
      particulars: 'Opening credit',
      qty: null,
      unitPrice: null,
      debit: 0,
      credit: opening.amount,
      removable: false,
    })
  }
  return rows
}

export function withRunningBalance(rows: LedgerRow[]): LedgerRowWithBalance[] {
  let balance = 0
  return rows.map((row) => {
    balance += row.credit - row.debit
    return { ...row, balance }
  })
}

export function ledgerTotalsOf(rows: LedgerRowWithBalance[]): LedgerTotals {
  return {
    qty: rows.reduce((sum, row) => sum + (row.qty ?? 0), 0),
    debit: rows.reduce((sum, row) => sum + row.debit, 0),
    credit: rows.reduce((sum, row) => sum + row.credit, 0),
    balance: rows.length ? rows[rows.length - 1].balance : 0,
  }
}

/** The sheet's Dr/Cr mark for a running balance. */
export function balanceSide(balance: number) {
  return balance >= 0 ? 'Cr' : 'Dr'
}

/** A dealer sheet's mark for a running balance: Cr while they owe, Advance once they have paid ahead. */
export function customerBalanceSide(balance: number) {
  return balance >= 0 ? 'Cr' : 'Advance'
}

/** One replacement (or the return of a replaced product) on a party's replacement history. */
export type ReplacementHistoryRow = {
  id: string
  type: 'replacement' | 'return'
  date: string
  customerName: string
  productName: string
  serialNumber: string
  details: string
  status: ReplacementRecord['status']
}

/**
 * Replacement history for a dealer (their own replacements and returns) or a supplier
 * (replacements of the products they supply), newest first.
 */
export function buildReplacementHistory(
  party: { kind: 'customer' | 'supplier'; id: string },
  replacements: ReplacementRecord[],
  returns: ReplacementReturnRecord[],
  products: Record<string, ProductRecord>
): ReplacementHistoryRow[] {
  const belongs = (record: { customerId: string; productId: string }) =>
    party.kind === 'customer' ? record.customerId === party.id : products[record.productId]?.supplierId === party.id

  const rows: ReplacementHistoryRow[] = [
    ...replacements.flatMap((record) =>
      lineItems(record)
        .filter((line) => belongs({ customerId: record.customerId, productId: line.productId }))
        .map((line, index) => ({
          id: `${record.id}#${index}`,
          type: 'replacement' as const,
          date: record.createdAt,
          customerName: record.customerName,
          productName: line.quantity > 1 ? `${line.productName} ×${line.quantity}` : line.productName,
          serialNumber: line.serialNumber ?? '',
          details: [record.preReplacement && 'Pre-Replacement', record.problem, record.note].filter(Boolean).join(' — '),
          status: record.status,
        }))
    ),
    ...returns.flatMap((record) =>
      lineItems(record)
        .filter((line) => belongs({ customerId: record.customerId, productId: line.productId }))
        .map((line, index) => ({
          id: `${record.id}#${index}`,
          type: 'return' as const,
          date: record.date || record.createdAt,
          customerName: record.customerName,
          productName: line.quantity > 1 ? `${line.productName} ×${line.quantity}` : line.productName,
          serialNumber: line.serialNumber ?? '',
          details: [lineReplacementId(line, record) && `Against ${replacementRef(lineReplacementId(line, record))}`, line.comment, record.note]
            .filter(Boolean)
            .join(' — '),
          status: record.status,
        }))
    ),
  ]

  return rows.sort((left, right) => right.date.localeCompare(left.date))
}

/** Payroll months from the employee's joining month up to (not including) `untilMonth`. */
function payrollMonths(joiningDate: string, untilMonth: string) {
  const months: string[] = []
  const start = /^\d{4}-\d{2}/.test(joiningDate) ? joiningDate.slice(0, 7) : untilMonth
  let [year, month] = start.split('-').map(Number)
  // A long-serving employee's sheet shows the last five years.
  for (let guard = 0; guard < 60; guard += 1) {
    const key = `${year}-${String(month).padStart(2, '0')}`
    if (key >= untilMonth) break
    months.push(key)
    month += 1
    if (month > 12) {
      month = 1
      year += 1
    }
  }
  return months
}

/**
 * An employee's sheet. Credit is pay the company owes them — each closed month's salary on the
 * 1st of the next month and its commission on the 16th; debit is what they were given —
 * payments and advances. The balance (Cr) is what is still owed to the employee.
 */
export function buildEmployeeLedger(
  employee: EmployeeRecord,
  data: Pick<ERPData, 'salesTargets' | 'salaries' | 'employeeAdvances' | 'commissionAuthorizations'>,
  untilMonth = currentMonthKey()
): LedgerRow[] {
  const rows: LedgerRow[] = []
  const line = (row: Omit<LedgerRow, 'billNumber' | 'qty' | 'unitPrice' | 'removable'>) =>
    rows.push({ ...row, billNumber: '', qty: null, unitPrice: null, removable: false })

  for (const month of payrollMonths(employee.joiningDate, untilMonth)) {
    const pay = computeMonthlyPay(data, employee, month)
    const schedule = payrollSchedule(month)
    if (pay.fixedPay > 0) {
      line({ id: `${month}-salary`, date: schedule.salaryDate, particulars: `Salary — ${formatMonthLabel(month)}`, debit: 0, credit: pay.fixedPay })
    }
    if (pay.commissionAmount > 0) {
      line({
        id: `${month}-commission`,
        date: schedule.commissionFrom,
        particulars: `Commission — ${formatMonthLabel(month)} (${pay.unitsSold} units)`,
        debit: 0,
        credit: pay.commissionAmount,
      })
    }
  }

  for (const advance of Object.values(data.employeeAdvances ?? {}).filter((item) => item.employeeId === employee.id)) {
    line({ id: advance.id, date: advance.date, particulars: `Advance${advance.note ? ` — ${advance.note}` : ''}`, debit: advance.amount, credit: 0 })
  }

  for (const salary of Object.values(data.salaries ?? {}).filter((item) => item.employeeId === employee.id)) {
    for (const payment of salary.payments ?? []) {
      line({
        id: payment.id,
        date: payment.paidAt,
        particulars: `${payment.kind === 'commission' ? 'Commission' : 'Salary'} paid — ${formatMonthLabel(salary.month)} (${payment.method})`,
        debit: payment.amount,
        credit: 0,
      })
    }
  }

  return rows.sort((left, right) => left.date.localeCompare(right.date))
}

/** One line of the replacement sheet: a replacement sent (raises what the dealer must return) or a faulty piece returned. */
export type ReplacementSheetRow = {
  id: string
  type: 'replacement' | 'return'
  /** The replacement or return record this line comes from. */
  recordId: string
  date: string
  courierName: string
  customerId: string
  customerName: string
  productName: string
  qty: number
  problem: string
  serialNumber: string
  /** This line's own reference (RP-… or RR-…). */
  ref: string
  /** The step before it: the complaint a replacement was given for, or the replacement a return came back against. */
  linkedRef: string
  /** Replacement given before the faulty product came back. */
  preReplacement?: boolean
  /** Pieces the dealer had to return, counting this replacement. */
  totalReturnable: number
  /** Pieces returned on this line. */
  returned: number
  /** Pieces still to be returned after this line. */
  nowReturnable: number
}

/**
 * The replacement sheet: every approved replacement and return, oldest first, with each
 * dealer's running count of faulty pieces they still have to send back.
 */
export function buildReplacementSheet(replacements: ReplacementRecord[], returns: ReplacementReturnRecord[]): ReplacementSheetRow[] {
  const preReplaced = new Set(replacements.filter((record) => record.preReplacement).map((record) => record.id))
  const lines = [
    ...replacements
      .filter((record) => record.status === 'approved')
      .flatMap((record) =>
        lineItems(record).map((line, index) => ({
          id: `${record.id}#${index}`,
          type: 'replacement' as const,
          recordId: record.id,
          date: record.reviewedAt || record.createdAt,
          courierName: record.courierName ?? '',
          customerId: record.customerId,
          customerName: record.customerName,
          productName: line.productName,
          qty: line.quantity,
          problem: record.problem,
          serialNumber: line.serialNumber ?? '',
          ref: replacementRef(record.id),
          linkedRef: record.complaintId ? complaintRef(record.complaintId) : '',
          preReplacement: Boolean(record.preReplacement),
        }))
      ),
    ...returns
      .filter((record) => record.status === 'approved')
      .flatMap((record) =>
        lineItems(record).map((line, index) => ({
          id: `${record.id}#${index}`,
          type: 'return' as const,
          recordId: record.id,
          date: record.date || record.createdAt,
          courierName: record.courierName ?? '',
          customerId: record.customerId,
          customerName: record.customerName,
          productName: line.productName,
          qty: line.quantity,
          problem: [line.comment, record.note].filter(Boolean).join(' — '),
          serialNumber: line.serialNumber ?? '',
          ref: returnRef(record.id),
          linkedRef: lineReplacementId(line, record) ? replacementRef(lineReplacementId(line, record)) : '',
          preReplacement: preReplaced.has(lineReplacementId(line, record)),
        }))
      ),
  ].sort((left, right) => left.date.localeCompare(right.date))

  const outstanding = new Map<string, number>()
  return lines.map((line) => {
    const before = outstanding.get(line.customerId) ?? 0
    const totalReturnable = line.type === 'replacement' ? before + line.qty : before
    const returned = line.type === 'return' ? line.qty : 0
    const nowReturnable = Math.max(totalReturnable - returned, 0)
    outstanding.set(line.customerId, nowReturnable)
    return { ...line, totalReturnable, returned, nowReturnable }
  })
}

export type SupplierReplacementSheetRow = {
  id: string
  type: 'sent' | 'received'
  date: string
  courierName: string
  supplierId: string
  supplierName: string
  productId: string
  productName: string
  qty: number
  problem: string
  solution: string
  note: string
  serialNumber: string
  /** Damage report this line came from, if any. */
  damageProductId: string
  /** This line's own reference (SR-… or SP-…). */
  ref: string
  /** Pieces the supplier had to replace, counting this line. */
  totalDue: number
  /** Replacement pieces received on this line. */
  received: number
  /** Still to be replaced by the supplier after this line. */
  nowDue: number
  createdByName: string
}

/**
 * The suppliers' replacement sheet, built like the dealers' one but only from the supplier return sheet:
 * faulty pieces sent to a supplier add to what they must replace, replacements received take it off.
 */
export function buildSupplierReplacementSheet(entries: SupplierReturnRecord[]): SupplierReplacementSheetRow[] {
  const outstanding = new Map<string, number>()
  return [...entries]
    .sort((left, right) => left.date.localeCompare(right.date) || left.createdAt.localeCompare(right.createdAt))
    .map((entry) => {
      const before = outstanding.get(entry.supplierId) ?? 0
      const totalDue = entry.direction === 'sent' ? before + entry.quantity : before
      const received = entry.direction === 'received' ? entry.quantity : 0
      const nowDue = Math.max(totalDue - received, 0)
      outstanding.set(entry.supplierId, nowDue)
      return {
        id: entry.id,
        type: entry.direction,
        date: entry.date || entry.createdAt,
        courierName: entry.courierName ?? '',
        supplierId: entry.supplierId,
        supplierName: entry.supplierName,
        productId: entry.productId,
        productName: entry.productName,
        qty: entry.quantity,
        problem: entry.problem ?? '',
        solution: entry.solution ?? '',
        note: entry.note ?? '',
        serialNumber: entry.serialNumber ?? '',
        damageProductId: entry.damageProductId ?? '',
        ref: supplierReturnRef(entry.id, entry.direction),
        totalDue,
        received,
        nowDue,
        createdByName: entry.createdByName,
      }
    })
}
