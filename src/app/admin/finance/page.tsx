"use client"

import { useMemo, useState, type FormEvent } from 'react'
import {
  ArrowDownLeft,
  ArrowUpRight,
  BarChart3,
  FileDown,
  LayoutGrid,
  ListChecks,
  Plus,
  Printer,
  ReceiptText,
  Trash2,
  Truck,
  Wallet,
} from 'lucide-react'

import { AdminShell } from '@/components/admin/AdminShell'
import { FinancePieChart, foldSlices } from '@/components/admin/finance/FinancePieChart'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { DateInput, DateRangeInput, MonthInput } from '@/components/ui/date-input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import type { ExpenseInput, OrderRecord, SupplierPaymentMethod } from '@/lib/erp/types'
import { useERP } from '@/lib/erp/provider'
import { useZoneAccess } from '@/lib/erp/useZoneAccess'
import { countedOrders, formatCurrency, formatDate, formatTableAmount, getExpenseCategories, isApprovedExpense, receivableOf, toArray } from '@/lib/erp/utils'
import { cn } from '@/lib/utils'

/** Local calendar day as `YYYY-MM-DD`. */
function dateInputValue(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function monthInputValue(date = new Date()) {
  return dateInputValue(date).slice(0, 7)
}

/** The local day of a stored value: plain `YYYY-MM-DD` dates as they are, timestamps in local time. */
function recordDay(value: string) {
  if (!value) return ''
  if (value.length <= 10) return value
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value.slice(0, 10) : dateInputValue(date)
}

function isSameMonth(value: string, target: string) {
  return recordDay(value).slice(0, 7) === target
}

type PeriodMode = 'daily' | 'last7' | 'last15' | 'monthly' | 'lastMonth' | 'yearly' | 'custom'

const periodLabels: Record<PeriodMode, string> = {
  daily: 'Today',
  last7: 'Last 7 days',
  last15: 'Last 15 days',
  monthly: 'Monthly',
  lastMonth: 'Last month',
  yearly: 'Yearly',
  custom: 'Custom range',
}

function addDays(date: Date, days: number) {
  const next = new Date(date)
  next.setDate(next.getDate() + days)
  return next
}

/** Inclusive `YYYY-MM-DD` bounds of the chosen reporting period. */
function periodRange(
  mode: PeriodMode,
  options: { date: string; month: string; year: string; customStart: string; customEnd: string }
): { start: string; end: string } {
  const today = new Date()
  switch (mode) {
    case 'daily':
      return { start: options.date, end: options.date }
    case 'last7':
      // Today and the 6 days before it.
      return { start: dateInputValue(addDays(today, -6)), end: dateInputValue(today) }
    case 'last15':
      return { start: dateInputValue(addDays(today, -14)), end: dateInputValue(today) }
    case 'monthly':
    case 'lastMonth': {
      const [year, month] =
        mode === 'monthly'
          ? options.month.split('-').map(Number)
          : [today.getMonth() === 0 ? today.getFullYear() - 1 : today.getFullYear(), today.getMonth() === 0 ? 12 : today.getMonth()]
      const lastDay = new Date(year, month, 0).getDate()
      const key = `${year}-${String(month).padStart(2, '0')}`
      return { start: `${key}-01`, end: `${key}-${String(lastDay).padStart(2, '0')}` }
    }
    case 'yearly':
      return { start: `${options.year}-01-01`, end: `${options.year}-12-31` }
    case 'custom': {
      const start = options.customStart || options.customEnd
      const end = options.customEnd || options.customStart
      return start <= end ? { start, end } : { start: end, end: start }
    }
  }
}

function inRange(value: string, range: { start: string; end: string }) {
  const day = recordDay(value)
  return Boolean(day) && day >= range.start && day <= range.end
}

function escapeHtml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;')
}

function getOrderCost(order: OrderRecord) {
  return order.items.reduce((sum, item) => sum + item.purchasePrice * item.quantity, 0)
}

const emptyExpenseForm = { category: '', amount: '0', note: '', date: dateInputValue() }

const supplierPaymentMethodLabels: Record<SupplierPaymentMethod, string> = {
  bank: 'Bank',
  cash: 'Cash',
  goods: 'Goods',
}

function SectionHeader({
  icon: Icon,
  title,
  description,
}: {
  icon: typeof ArrowUpRight
  title: string
  description: string
}) {
  return (
    <div className="flex items-center gap-3">
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
        <Icon className="h-4.5 w-4.5" />
      </div>
      <div>
        <h2 className="text-base font-semibold tracking-tight">{title}</h2>
        <p className="text-xs text-muted-foreground">{description}</p>
      </div>
    </div>
  )
}

export default function FinancePage() {
  const { data, saveExpense, deleteExpense, changesNeedApproval } = useERP()
  const [mode, setMode] = useState<PeriodMode>('daily')
  const [selectedDate] = useState(dateInputValue())
  const [selectedMonth, setSelectedMonth] = useState(monthInputValue())
  const [selectedYear, setSelectedYear] = useState(String(new Date().getFullYear()))
  const [customStart, setCustomStart] = useState(() => dateInputValue(addDays(new Date(), -29)))
  const [customEnd, setCustomEnd] = useState(dateInputValue())
  const range = useMemo(
    () => periodRange(mode, { date: selectedDate, month: selectedMonth, year: selectedYear, customStart, customEnd }),
    [mode, selectedDate, selectedMonth, selectedYear, customStart, customEnd]
  )
  /** From / To date edits: keeps the other end of the current period and switches to a custom range. */
  function setRange(start: string, end: string) {
    if (!start || !end) return
    setCustomStart(start)
    setCustomEnd(end)
    setMode('custom')
  }
  const rangeLabel = range.start === range.end ? formatDate(range.start) : `${formatDate(range.start)} – ${formatDate(range.end)}`
  const [feedback, setFeedback] = useState<string | null>(null)
  const [expenseForm, setExpenseForm] = useState(emptyExpenseForm)

  // Cancelled orders are no sale.
  const orders = useMemo(
    () => countedOrders(data).sort((left, right) => right.createdAt.localeCompare(left.createdAt)),
    [data]
  )
  const purchases = useMemo(
    () => toArray(data?.purchases).sort((left, right) => right.createdAt.localeCompare(left.createdAt)),
    [data?.purchases]
  )
  const expenses = useMemo(
    () => toArray(data?.expenses).filter(isApprovedExpense).sort((left, right) => right.date.localeCompare(left.date)),
    [data?.expenses]
  )
  const { customers } = useZoneAccess()
  const suppliers = useMemo(() => toArray(data?.suppliers), [data?.suppliers])
  const currency = data?.settings.currency
  const expenseCategories = useMemo(
    () =>
      Array.from(
        new Set([...getExpenseCategories(data?.settings.expenseCategories), ...expenses.map((expense) => expense.category).filter(Boolean)])
      ),
    [data?.settings.expenseCategories, expenses]
  )

  // Years that have any orders, purchases or expenses, plus the current year.
  const yearOptions = useMemo(() => {
    const years = new Set([String(new Date().getFullYear()), selectedYear])
    ;[...orders.map((order) => order.createdAt), ...purchases.map((purchase) => purchase.createdAt), ...expenses.map((expense) => expense.date)].forEach(
      (value) => {
        const year = recordDay(value).slice(0, 4)
        if (/^\d{4}$/.test(year)) years.add(year)
      }
    )
    return Array.from(years).sort((left, right) => right.localeCompare(left))
  }, [orders, purchases, expenses, selectedYear])

  const filteredExpenses = useMemo(() => {
    return expenses.filter((expense) => inRange(expense.date, range))
  }, [expenses, range])

  const expenseTotal = useMemo(
    () => filteredExpenses.reduce((sum, expense) => sum + expense.amount, 0),
    [filteredExpenses]
  )

  async function handleExpenseSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFeedback(null)

    try {
      const input: ExpenseInput = {
        category: expenseForm.category,
        amount: Number(expenseForm.amount),
        note: expenseForm.note,
        date: expenseForm.date,
      }
      await saveExpense(input)
      setExpenseForm({ ...emptyExpenseForm, date: expenseForm.date })
      setFeedback(changesNeedApproval ? 'Expense sent for approval (Authorizer, then Chairman).' : 'Expense recorded.')
    } catch (reason) {
      setFeedback(reason instanceof Error ? reason.message : 'Unable to record expense.')
    }
  }

  async function handleDeleteExpense(expenseId: string) {
    setFeedback(null)

    try {
      await deleteExpense(expenseId)
      setFeedback(changesNeedApproval ? 'Removing the expense was sent for approval (Authorizer, then Chairman).' : 'Expense removed.')
    } catch (reason) {
      setFeedback(reason instanceof Error ? reason.message : 'Unable to delete expense.')
    }
  }

  const filteredOrders = useMemo(() => {
    return orders.filter((order) => inRange(order.createdAt, range))
  }, [orders, range])

  const filteredPurchases = useMemo(() => {
    return purchases.filter((purchase) => inRange(purchase.createdAt, range))
  }, [purchases, range])

  // Supplier payments come straight from the payment records (Suppliers sheet / payment form), one row per
  // record id, so a payment can never be counted twice. Only approved payments count; pending ones are shown apart.
  const periodSupplierPayments = useMemo(
    () =>
      toArray(data?.supplierPayments)
        .filter((payment) => payment.status !== 'rejected' && inRange(payment.date || payment.createdAt, range))
        .sort((left, right) => (right.date || right.createdAt).localeCompare(left.date || left.createdAt)),
    [data?.supplierPayments, range]
  )
  const approvedSupplierPayments = useMemo(
    () => periodSupplierPayments.filter((payment) => payment.status === 'approved'),
    [periodSupplierPayments]
  )
  const supplierPaymentTotal = useMemo(
    () => approvedSupplierPayments.reduce((sum, payment) => sum + payment.amount, 0),
    [approvedSupplierPayments]
  )
  const pendingSupplierPayments = useMemo(() => {
    const pending = periodSupplierPayments.filter((payment) => payment.status === 'pending')
    return { count: pending.length, total: pending.reduce((sum, payment) => sum + payment.amount, 0) }
  }, [periodSupplierPayments])
  const supplierPaymentsBySupplier = useMemo(() => {
    const totals = new Map<string, { supplierId: string; name: string; count: number; total: number }>()
    approvedSupplierPayments.forEach((payment) => {
      const row = totals.get(payment.supplierId) ?? {
        supplierId: payment.supplierId,
        name: data?.suppliers[payment.supplierId]?.name ?? payment.supplierName,
        count: 0,
        total: 0,
      }
      row.count += 1
      row.total += payment.amount
      totals.set(payment.supplierId, row)
    })
    return Array.from(totals.values()).sort((left, right) => right.total - left.total)
  }, [approvedSupplierPayments, data?.suppliers])
  const expensesByCategory = useMemo(() => {
    const totals = new Map<string, number>()
    filteredExpenses.forEach((expense) => totals.set(expense.category || 'Other', (totals.get(expense.category || 'Other') ?? 0) + expense.amount))
    return Array.from(totals.entries()).sort((left, right) => right[1] - left[1])
  }, [filteredExpenses])

  const finance = useMemo(() => {
    const revenue = filteredOrders.reduce((sum, order) => sum + order.total, 0)
    const cashIn = filteredOrders.reduce((sum, order) => sum + order.paid, 0)
    const receivable = filteredOrders.reduce((sum, order) => sum + order.due, 0)
    const cogs = filteredOrders.reduce((sum, order) => sum + getOrderCost(order), 0)
    const purchaseExpense = filteredPurchases.reduce((sum, purchase) => sum + purchase.total, 0)
    const importCharges = suppliers.reduce(
      (sum, supplier) => sum + supplier.shippingCost + supplier.customsDuty + supplier.otherCost,
      0
    )
    const grossProfit = revenue - cogs
    const netCashFlow = cashIn - purchaseExpense - expenseTotal

    return {
      revenue,
      cashIn,
      receivable,
      cogs,
      purchaseExpense,
      importCharges,
      grossProfit,
      netCashFlow,
      invoices: filteredOrders.length,
      unitsSold: filteredOrders.reduce(
        (sum, order) => sum + order.items.reduce((itemSum, item) => itemSum + item.quantity, 0),
        0
      ),
    }
  }, [filteredOrders, filteredPurchases, suppliers, expenseTotal])

  const monthlyRows = useMemo(() => {
    // The year the selected period ends in.
    const year = Number(range.end.slice(0, 4)) || new Date().getFullYear()

    return Array.from({ length: 12 }).map((_, index) => {
      const monthKey = `${year}-${String(index + 1).padStart(2, '0')}`
      const monthOrders = orders.filter((order) => isSameMonth(order.createdAt, monthKey))
      const monthPurchases = purchases.filter((purchase) => isSameMonth(purchase.createdAt, monthKey))
      const revenue = monthOrders.reduce((sum, order) => sum + order.total, 0)
      const cash = monthOrders.reduce((sum, order) => sum + order.paid, 0)
      const due = monthOrders.reduce((sum, order) => sum + order.due, 0)
      const cogs = monthOrders.reduce((sum, order) => sum + getOrderCost(order), 0)
      const expense = monthPurchases.reduce((sum, purchase) => sum + purchase.total, 0)

      return {
        key: monthKey,
        month: new Date(`${monthKey}-01`).toLocaleDateString('en-BD', { month: 'long' }),
        invoices: monthOrders.length,
        revenue,
        cash,
        due,
        cogs,
        expense,
        profit: revenue - cogs,
      }
    })
  }, [orders, purchases, range.end])

  function buildInvoiceHtml(order: OrderRecord) {
    const customer = customers.find((entry) => entry.id === order.customerId)
    const invoiceNumber = (order.billNumber || order.id).replace(/\D/g, '').slice(-8).padStart(8, '0')
    const rows = order.items
      .map(
        (item, index) => `
          <tr>
            <td>${index + 1}</td>
            <td>${escapeHtml(item.productName)}</td>
            <td class="numeric">${item.quantity}</td>
            <td class="numeric">${formatCurrency(item.unitPrice, currency)}</td>
            <td class="numeric">${formatCurrency(item.unitPrice * item.quantity, currency)}</td>
          </tr>
        `
      )
      .join('')

    return `
      <!doctype html>
      <html>
        <head>
          <meta charset="utf-8" />
          <title>Invoice ${escapeHtml(order.id)}</title>
          <style>
            * { box-sizing: border-box; }
            @page { size: A4; margin: 0; }
            body { color: #111827; font-family: Arial, sans-serif; margin: 0; padding: 14mm 12mm 18mm; }
            .header { border-bottom: 2px solid #111827; display: flex; justify-content: space-between; padding-bottom: 18px; }
            h1 { font-size: 24px; margin: 0; }
            p { color: #4b5563; font-size: 13px; margin: 5px 0 0; }
            .title { font-size: 28px; font-weight: 700; text-align: right; text-transform: uppercase; }
            .grid { display: grid; gap: 20px; grid-template-columns: 1fr 1fr; margin-top: 26px; }
            .box { border: 1px solid #d1d5db; border-radius: 8px; padding: 14px; }
            table { border-collapse: collapse; margin-top: 18px; width: 100%; }
            th { background: #f3f4f6; color: #374151; font-size: 12px; text-align: left; text-transform: uppercase; }
            th, td { border: 1px solid #d1d5db; padding: 10px; }
            td { font-size: 13px; }
            .numeric { text-align: right; }
            .totals { margin-left: auto; margin-top: 18px; width: 320px; }
            .totals div { display: flex; justify-content: space-between; padding: 7px 0; }
            .totals .grand { border-top: 2px solid #111827; font-size: 18px; font-weight: 700; }
            .print-date { bottom: 8mm; color: #4b5563; font-size: 11px; position: fixed; right: 12mm; }
            @media screen { body { padding: 32px; } .print-date { bottom: 20px; right: 32px; } }
          </style>
        </head>
        <body>
          <div class="header">
            <div>
              <h1>${escapeHtml(data?.settings.companyName ?? 'ERP')}</h1>
              <p>Accounting & Finance</p>
              <p>92, Wise Market, Nawabpur Road, Dhaka-1100</p>
              <p>+88 01897914480-83</p>
            </div>
            <div>
              <p class="title">Invoice</p>
              <p><strong>No:</strong> ${invoiceNumber}</p>
              <p><strong>Date:</strong> ${formatDate(order.createdAt)}</p>
              <p><strong>Due date:</strong> ${formatDate(order.deliveryDate)}</p>
            </div>
          </div>
          <div class="grid">
            <div class="box">
              <strong>Bill To</strong>
              <p>${escapeHtml(order.customerName)}</p>
              <p><strong>Mobile:</strong> ${escapeHtml(customer?.phone || 'N/A')}</p>
              <p><strong>Location:</strong> ${escapeHtml(customer?.location || 'N/A')}</p>
            </div>
            <div class="box">
              <strong>Payment</strong>
              <p>Cash: ${formatCurrency(order.paid, currency)}</p>
              <p>Credit: ${formatCurrency(order.due, currency)}</p>
            </div>
          </div>
          <table>
            <thead><tr><th>#</th><th>Item</th><th class="numeric">Qty</th><th class="numeric">Rate</th><th class="numeric">Amount</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
          <div class="totals">
            <div><span>Total amount</span><strong>${formatCurrency(order.subtotal ?? order.total, currency)}</strong></div>
            <div><span>Discount</span><strong>${formatCurrency(order.discount ?? 0, currency)}</strong></div>
            <div><span>Payable amount</span><strong>${formatCurrency(order.total, currency)}</strong></div>
            <div><span>Cash</span><strong>${formatCurrency(order.paid, currency)}</strong></div>
            <div class="grand"><span>Credit amount</span><strong>${formatCurrency(order.due, currency)}</strong></div>
          </div>
          <p class="print-date">${formatDate(order.createdAt)}</p>
          <script>
            window.addEventListener('load', () => {
              window.focus();
              window.print();
            });
          </script>
        </body>
      </html>
    `
  }

  function printInvoice(order: OrderRecord) {
    setFeedback(null)
    const popup = window.open('', '_blank', 'width=920,height=720')

    if (!popup) {
      setFeedback('Allow popups to print or save invoice as PDF.')
      return
    }

    popup.document.open()
    popup.document.write(buildInvoiceHtml(order))
    popup.document.close()
  }

  return (
    <AdminShell active="Accounting & Finance">
      <div className="space-y-8">
        <div className="flex flex-col gap-3 rounded-2xl border border-border/70 bg-muted/30 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-medium text-foreground">Reporting period</p>
            <p className="text-xs text-muted-foreground">
              Every figure, invoice and expense below is for <span className="font-medium text-foreground">{rangeLabel}</span>.
            </p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end sm:justify-end">
            <Select value={mode} onValueChange={(value) => setMode(value as PeriodMode)}>
              <SelectTrigger className="w-full sm:w-44"><SelectValue /></SelectTrigger>
              <SelectContent>
                {(Object.keys(periodLabels) as PeriodMode[]).map((key) => (
                  <SelectItem key={key} value={key}>
                    {periodLabels[key]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {mode === 'monthly' ? (
              <MonthInput className="w-full sm:w-48" value={selectedMonth} onChange={setSelectedMonth} />
            ) : null}
            {mode === 'yearly' ? (
              <Select value={selectedYear} onValueChange={setSelectedYear}>
                <SelectTrigger className="w-full sm:w-32"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {yearOptions.map((year) => (
                    <SelectItem key={year} value={year}>
                      {year}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : null}
            {/* Always shows the period's dates; changing either one makes it a custom range. */}
            <label className="block space-y-1">
              <span className="block text-xs font-medium text-muted-foreground">Date range</span>
              <DateRangeInput className="w-full sm:w-64" from={range.start} to={range.end} onChange={setRange} clearable={false} />
            </label>
          </div>
        </div>

        {feedback ? (
          <Card className="border-border/70 bg-primary/5 shadow-sm">
            <CardContent className="p-4 text-sm text-primary">{feedback}</CardContent>
          </Card>
        ) : null}

        {/* Section: Overview */}
        <section className="space-y-4">
          <SectionHeader icon={LayoutGrid} title="Overview" description="Key figures for the selected period." />

          <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
            {[
              ['Revenue / Sales', formatCurrency(finance.revenue, currency), ArrowUpRight, 'Total invoice value'],
              ['Cash received', formatCurrency(finance.cashIn, currency), Wallet, 'Debit amount collected'],
              ['Customer credit', formatCurrency(finance.receivable, currency), ReceiptText, 'Receivable balance'],
              ['Gross profit/loss', formatCurrency(finance.grossProfit, currency), finance.grossProfit >= 0 ? ArrowUpRight : ArrowDownLeft, 'Sales minus product cost'],
            ].map(([label, value, Icon, note]) => {
              const MetricIcon = Icon as typeof ArrowUpRight

              return (
                <Card key={label as string} className="border-border/70 shadow-sm">
                  <CardContent className="p-4 sm:p-5">
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                      <MetricIcon className="h-4 w-4" />
                      {label as string}
                    </div>
                    <p className="mt-1.5 break-words text-lg font-semibold tracking-tight sm:mt-2 sm:text-2xl">{value as string}</p>
                    <p className="mt-1 text-xs text-muted-foreground">{note as string}</p>
                  </CardContent>
                </Card>
              )
            })}
          </div>

          <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
            {[
              ['Invoices', finance.invoices.toLocaleString('en-BD'), `${finance.unitsSold} units sold`],
              ['COGS', formatCurrency(finance.cogs, currency), 'Product purchase cost'],
              ['Purchase expense', formatCurrency(finance.purchaseExpense, currency), 'Inventory purchases in period'],
              ['Net cash flow', formatCurrency(finance.netCashFlow, currency), 'Cash received minus purchases'],
            ].map(([label, value, note]) => (
              <Card key={label} className="border-border/70 shadow-sm">
                <CardContent className="p-4 sm:p-5">
                  <p className="text-sm text-muted-foreground">{label}</p>
                  <p className="mt-1.5 break-words text-lg font-semibold tracking-tight sm:mt-2 sm:text-2xl">{value}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{note}</p>
                </CardContent>
              </Card>
            ))}
          </div>

          <div className="grid gap-3 sm:gap-4 md:grid-cols-2">
            <a href="#finance-expenses" className="block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <Card className="h-full border-border/70 shadow-sm transition-colors hover:border-primary/40">
                <CardContent className="p-4 sm:p-5">
                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <ListChecks className="h-4 w-4" />
                    Expense
                  </div>
                  <p className="mt-1.5 break-words text-lg font-semibold tracking-tight sm:mt-2 sm:text-2xl">{formatCurrency(expenseTotal, currency)}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {filteredExpenses.length.toLocaleString('en-BD')} {filteredExpenses.length === 1 ? 'expense' : 'expenses'} in period
                    {expensesByCategory.length ? ` · most on ${expensesByCategory[0][0]}` : ''}
                  </p>
                </CardContent>
              </Card>
            </a>
            <a href="#finance-supplier-payments" className="block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <Card className="h-full border-border/70 shadow-sm transition-colors hover:border-primary/40">
                <CardContent className="p-4 sm:p-5">
                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Truck className="h-4 w-4" />
                    Suppliers payment
                  </div>
                  <p className="mt-1.5 break-words text-lg font-semibold tracking-tight sm:mt-2 sm:text-2xl">{formatCurrency(supplierPaymentTotal, currency)}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {approvedSupplierPayments.length.toLocaleString('en-BD')} approved {approvedSupplierPayments.length === 1 ? 'payment' : 'payments'} to{' '}
                    {supplierPaymentsBySupplier.length.toLocaleString('en-BD')} {supplierPaymentsBySupplier.length === 1 ? 'supplier' : 'suppliers'}
                    {pendingSupplierPayments.count ? ` · ${formatCurrency(pendingSupplierPayments.total, currency)} awaiting approval` : ''}
                  </p>
                </CardContent>
              </Card>
            </a>
          </div>

          {/* Financial performance: each chart follows the reporting period. */}
          <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">
            <FinancePieChart
              title="Sales vs Purchase"
              description="Invoiced sales against inventory purchases in the period."
              currency={currency}
              slices={[
                { key: 'sales', label: 'Sales', value: finance.revenue },
                { key: 'purchase', label: 'Purchase', value: finance.purchaseExpense },
              ]}
              emptyText="No sales or purchases in this period."
            />
            <FinancePieChart
              title="Total expense breakdown"
              description="Approved expenses by category in the period."
              currency={currency}
              slices={foldSlices(expensesByCategory.map(([category, total]) => ({ key: `cat:${category}`, label: category, value: total })))}
              emptyText="No expenses in this period."
            />
            <FinancePieChart
              title="Debit vs Credit"
              description="Amount collected (debit) against amount still on credit for the period's invoices."
              currency={currency}
              slices={[
                { key: 'debit', label: 'Debit (collected)', value: finance.cashIn },
                { key: 'credit', label: 'Credit (receivable)', value: finance.receivable },
              ]}
              emptyText="No invoices in this period."
            />
          </div>
        </section>

        <Separator />

        {/* Section: Sales & Receivables */}
        <section className="space-y-4">
          <SectionHeader
            icon={ReceiptText}
            title="Sales & receivables"
            description="Invoice ledger alongside expense, import, and payable balances."
          />

          <div className="grid gap-6 xl:grid-cols-[1.15fr_0.85fr]">
            <Card className="border-border/70 shadow-sm">
              <CardHeader>
                <CardTitle>Sales and invoice ledger</CardTitle>
                <CardDescription>Download invoices as PDF from the browser print dialog.</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="overflow-x-auto rounded-2xl border border-border/70">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-muted/40 hover:bg-muted/40">
                        <TableHead>Invoice</TableHead>
                        <TableHead>Date</TableHead>
                        <TableHead>Client</TableHead>
                        <TableHead>Sales</TableHead>
                        <TableHead>Cash</TableHead>
                        <TableHead>Credit</TableHead>
                        <TableHead>Profit</TableHead>
                        <TableHead className="text-right">PDF</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredOrders.map((order) => {
                        const profit = order.total - getOrderCost(order)

                        return (
                          <TableRow key={order.id} className={cn(order.due > 0 && 'bg-rose-500/10 text-rose-700 hover:bg-rose-500/15 dark:text-rose-300')}>
                            <TableCell className="font-medium">{order.id}</TableCell>
                            <TableCell>{formatDate(order.createdAt)}</TableCell>
                            <TableCell>{order.customerName}</TableCell>
                            <TableCell>{formatTableAmount(order.total, currency)}</TableCell>
                            <TableCell>{formatTableAmount(order.paid, currency)}</TableCell>
                            <TableCell>{formatTableAmount(order.due, currency)}</TableCell>
                            <TableCell>{formatTableAmount(profit, currency)}</TableCell>
                            <TableCell>
                              <div className="flex justify-end gap-2">
                                <Button variant="outline" size="icon" className="h-9 w-9" onClick={() => printInvoice(order)} aria-label={`Print invoice ${order.id}`}>
                                  <Printer className="h-4 w-4" />
                                </Button>
                                <Button variant="outline" size="icon" className="h-9 w-9" onClick={() => printInvoice(order)} aria-label={`Download invoice ${order.id}`}>
                                  <FileDown className="h-4 w-4" />
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                        )
                      })}
                      {filteredOrders.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={8} className="h-28 text-center text-muted-foreground">
                            No invoices found for this period.
                          </TableCell>
                        </TableRow>
                      ) : null}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>

            <Card className="border-border/70 shadow-sm">
              <CardHeader>
                <CardTitle>Expense and payable view</CardTitle>
                <CardDescription>Purchase expenses, supplier import charges, and outstanding receivables.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="rounded-2xl border border-border/70 bg-muted/30 p-4">
                  <p className="text-sm text-muted-foreground">Supplier import charges</p>
                  <p className="mt-2 text-2xl font-semibold">{formatCurrency(finance.importCharges, currency)}</p>
                  <p className="mt-1 text-xs text-muted-foreground">Shipping + customs + other costs</p>
                </div>
                <div className="rounded-2xl border border-border/70 bg-muted/30 p-4">
                  <p className="text-sm text-muted-foreground">Total customer ledger credit</p>
                  <p className="mt-2 text-2xl font-semibold">{formatCurrency(customers.reduce((sum, customer) => sum + receivableOf(customer.due), 0), currency)}</p>
                </div>
                <div className="rounded-2xl border border-border/70 bg-muted/30 p-4">
                  <p className="text-sm text-muted-foreground">Total supplier landed cost</p>
                  <p className="mt-2 text-2xl font-semibold">
                    {formatCurrency(
                      suppliers.reduce(
                        (sum, supplier) =>
                          sum + supplier.productCost + supplier.shippingCost + supplier.customsDuty + supplier.otherCost,
                        0
                      ),
                      currency
                    )}
                  </p>
                </div>
              </CardContent>
            </Card>
          </div>
        </section>

        <Separator />

        {/* Section: Expenses */}
        <section id="finance-expenses" className="scroll-mt-24 space-y-4">
          <SectionHeader
            icon={ListChecks}
            title="Expenses"
            description="Record and review day-to-day running costs."
          />

          <div className="grid gap-6 xl:grid-cols-[0.85fr_1.15fr]">
            <Card className="border-border/70 shadow-sm">
              <CardHeader>
                <CardTitle>Record expense</CardTitle>
                <CardDescription>Daily or monthly running costs (rent, transport, utilities, etc.).</CardDescription>
              </CardHeader>
              <CardContent>
                <form className="space-y-4" onSubmit={handleExpenseSubmit}>
                  <div className="space-y-2">
                    <p className="text-sm font-medium text-foreground">
                      Category<span className="ml-0.5 text-rose-500">*</span>
                    </p>
                    <Input
                      list="expense-category-options"
                      value={expenseForm.category}
                      onChange={(event) => setExpenseForm((current) => ({ ...current, category: event.target.value }))}
                      placeholder="e.g. Rent, Transport, Utilities"
                      required
                    />
                    <datalist id="expense-category-options">
                      {expenseCategories.map((category) => (
                        <option key={category} value={category} />
                      ))}
                    </datalist>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-2">
                      <p className="text-sm font-medium text-foreground">
                        Amount ({currency ?? 'BDT'})<span className="ml-0.5 text-rose-500">*</span>
                      </p>
                      <Input
                        type="number"
                        min="1"
                        value={expenseForm.amount}
                        onChange={(event) => setExpenseForm((current) => ({ ...current, amount: event.target.value }))}
                        placeholder="0"
                        required
                      />
                    </div>
                    <div className="space-y-2">
                      <p className="text-sm font-medium text-foreground">
                        Date<span className="ml-0.5 text-rose-500">*</span>
                      </p>
                      <DateInput
                        value={expenseForm.date}
                        onChange={(value) => setExpenseForm((current) => ({ ...current, date: value }))}
                        required
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <p className="text-sm font-medium text-foreground">
                      Note <span className="font-normal text-muted-foreground">(optional)</span>
                    </p>
                    <Input
                      value={expenseForm.note}
                      onChange={(event) => setExpenseForm((current) => ({ ...current, note: event.target.value }))}
                      placeholder="Short note about this expense"
                    />
                  </div>
                  <Button type="submit" className="rounded-xl">
                    <Plus className="mr-2 h-4 w-4" />
                    Save expense
                  </Button>
                </form>
              </CardContent>
            </Card>

            <Card className="border-border/70 shadow-sm">
              <CardHeader>
                <CardTitle>Expenses this period</CardTitle>
                <CardDescription>Total: {formatCurrency(expenseTotal, currency)}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {expensesByCategory.length ? (
                  <div className="flex flex-wrap gap-2">
                    {expensesByCategory.map(([category, total]) => (
                      <span key={category} className="rounded-full border border-border/70 bg-muted/30 px-3 py-1 text-xs">
                        {category}: <span className="font-semibold tabular-nums">{formatCurrency(total, currency)}</span>
                      </span>
                    ))}
                  </div>
                ) : null}
                <div className="overflow-x-auto rounded-2xl border border-border/70">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-muted/40 hover:bg-muted/40">
                        <TableHead>Date</TableHead>
                        <TableHead>Category</TableHead>
                        <TableHead>Amount</TableHead>
                        <TableHead>Note</TableHead>
                        <TableHead className="text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredExpenses.map((expense) => (
                        <TableRow key={expense.id}>
                          <TableCell>{formatDate(expense.date)}</TableCell>
                          <TableCell className="font-medium">{expense.category}</TableCell>
                          <TableCell>{formatTableAmount(expense.amount, currency)}</TableCell>
                          <TableCell className="text-sm text-muted-foreground">{expense.note || '-'}</TableCell>
                          <TableCell>
                            <div className="flex justify-end">
                              <Button
                                variant="outline"
                                size="icon"
                                className="h-9 w-9 text-destructive hover:text-destructive"
                                onClick={() => void handleDeleteExpense(expense.id)}
                                aria-label="Delete expense"
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                      {filteredExpenses.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={5} className="h-24 text-center text-muted-foreground">
                            No expenses recorded for this period.
                          </TableCell>
                        </TableRow>
                      ) : null}
                    </TableBody>
                    {filteredExpenses.length > 0 ? (
                      <TableFooter>
                        <TableRow className="font-semibold">
                          <TableCell colSpan={2}>Total</TableCell>
                          <TableCell>{formatTableAmount(expenseTotal, currency)}</TableCell>
                          <TableCell colSpan={2} />
                        </TableRow>
                      </TableFooter>
                    ) : null}
                  </Table>
                </div>
              </CardContent>
            </Card>
          </div>
        </section>

        <Separator />

        {/* Section: Suppliers payment */}
        <section id="finance-supplier-payments" className="scroll-mt-24 space-y-4">
          <SectionHeader
            icon={Truck}
            title="Suppliers payment"
            description="Every payment recorded to a supplier, added here automatically from the supplier payment records."
          />

          <div className="grid gap-6 xl:grid-cols-[0.85fr_1.15fr]">
            <Card className="border-border/70 shadow-sm">
              <CardHeader>
                <CardTitle>Paid by supplier</CardTitle>
                <CardDescription>Total paid: {formatCurrency(supplierPaymentTotal, currency)}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {pendingSupplierPayments.count ? (
                  <p className="rounded-xl border border-amber-200 bg-amber-500/10 p-3 text-xs text-amber-800 dark:border-amber-900 dark:text-amber-300">
                    {pendingSupplierPayments.count} {pendingSupplierPayments.count === 1 ? 'payment' : 'payments'} worth{' '}
                    {formatCurrency(pendingSupplierPayments.total, currency)} {pendingSupplierPayments.count === 1 ? 'is' : 'are'} awaiting approval and
                    not counted yet.
                  </p>
                ) : null}
                <div className="overflow-x-auto rounded-2xl border border-border/70">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-muted/40 hover:bg-muted/40">
                        <TableHead>Supplier</TableHead>
                        <TableHead className="text-right">Payments</TableHead>
                        <TableHead className="text-right">Amount</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {supplierPaymentsBySupplier.map((row) => (
                        <TableRow key={row.supplierId}>
                          <TableCell className="font-medium">{row.name}</TableCell>
                          <TableCell className="text-right tabular-nums">{row.count}</TableCell>
                          <TableCell className="text-right">{formatTableAmount(row.total, currency)}</TableCell>
                        </TableRow>
                      ))}
                      {supplierPaymentsBySupplier.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={3} className="h-24 text-center text-muted-foreground">
                            No supplier payments in this period.
                          </TableCell>
                        </TableRow>
                      ) : null}
                    </TableBody>
                    {supplierPaymentsBySupplier.length > 0 ? (
                      <TableFooter>
                        <TableRow className="font-semibold">
                          <TableCell>Total</TableCell>
                          <TableCell className="text-right tabular-nums">{approvedSupplierPayments.length}</TableCell>
                          <TableCell className="text-right">{formatTableAmount(supplierPaymentTotal, currency)}</TableCell>
                        </TableRow>
                      </TableFooter>
                    ) : null}
                  </Table>
                </div>
              </CardContent>
            </Card>

            <Card className="border-border/70 shadow-sm">
              <CardHeader>
                <CardTitle>Supplier payments this period</CardTitle>
                <CardDescription>Details of each payment. Record new ones from the Suppliers sheet or Supplier Payment form.</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="overflow-x-auto rounded-2xl border border-border/70">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-muted/40 hover:bg-muted/40">
                        <TableHead>Date</TableHead>
                        <TableHead>Supplier</TableHead>
                        <TableHead>Method</TableHead>
                        <TableHead>Details</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="text-right">Amount</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {periodSupplierPayments.map((payment) => {
                        const details =
                          payment.method === 'goods'
                            ? [payment.goodsQuantity && payment.goodsProductName ? `${payment.goodsQuantity} × ${payment.goodsProductName}` : payment.goodsProductName, payment.purpose]
                            : [
                                payment.method === 'bank'
                                  ? [payment.fromLabel, payment.toLabel].filter(Boolean).join(' → ')
                                  : payment.cashReceiver && `Received by ${payment.cashReceiver}`,
                                payment.purpose,
                                payment.note,
                              ]
                        return (
                          <TableRow key={payment.id} className={cn(payment.status === 'pending' && 'text-muted-foreground')}>
                            <TableCell className="whitespace-nowrap">{formatDate(payment.date || payment.createdAt)}</TableCell>
                            <TableCell className="font-medium">{data?.suppliers[payment.supplierId]?.name ?? payment.supplierName}</TableCell>
                            <TableCell>{supplierPaymentMethodLabels[payment.method] ?? payment.method}</TableCell>
                            <TableCell className="max-w-64 text-sm text-muted-foreground">{details.filter(Boolean).join(' · ') || '-'}</TableCell>
                            <TableCell>
                              <span
                                className={cn(
                                  'rounded-full border px-2 py-0.5 text-xs font-medium',
                                  payment.status === 'approved'
                                    ? 'border-emerald-200 bg-emerald-500/10 text-emerald-700 dark:border-emerald-900 dark:text-emerald-300'
                                    : 'border-amber-200 bg-amber-500/10 text-amber-700 dark:border-amber-900 dark:text-amber-300'
                                )}
                              >
                                {payment.status === 'approved' ? 'Paid' : 'Awaiting approval'}
                              </span>
                            </TableCell>
                            <TableCell className="text-right">{formatTableAmount(payment.amount, currency)}</TableCell>
                          </TableRow>
                        )
                      })}
                      {periodSupplierPayments.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={6} className="h-24 text-center text-muted-foreground">
                            No supplier payments in this period.
                          </TableCell>
                        </TableRow>
                      ) : null}
                    </TableBody>
                    {approvedSupplierPayments.length > 0 ? (
                      <TableFooter>
                        <TableRow className="font-semibold">
                          <TableCell colSpan={5}>Total paid</TableCell>
                          <TableCell className="text-right">{formatTableAmount(supplierPaymentTotal, currency)}</TableCell>
                        </TableRow>
                      </TableFooter>
                    ) : null}
                  </Table>
                </div>
              </CardContent>
            </Card>
          </div>
        </section>

        <Separator />

        {/* Section: Reports */}
        <section className="space-y-4">
          <SectionHeader icon={BarChart3} title="Reports" description="Full 12-month profit and loss breakdown." />

          <Card className="border-border/70 shadow-sm">
            <CardHeader>
              <CardTitle>Monthly profit/loss report</CardTitle>
              <CardDescription>Full 12-month view for the selected year.</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto rounded-2xl border border-border/70">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/40 hover:bg-muted/40">
                      <TableHead>Month</TableHead>
                      <TableHead>Invoices</TableHead>
                      <TableHead>Revenue</TableHead>
                      <TableHead>Cash</TableHead>
                      <TableHead>Credit</TableHead>
                      <TableHead>COGS</TableHead>
                      <TableHead>Purchases</TableHead>
                      <TableHead>Profit/Loss</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {monthlyRows.map((row) => (
                      <TableRow key={row.key}>
                        <TableCell className="font-medium">{row.month}</TableCell>
                        <TableCell>{row.invoices}</TableCell>
                        <TableCell>{formatTableAmount(row.revenue, currency)}</TableCell>
                        <TableCell>{formatTableAmount(row.cash, currency)}</TableCell>
                        <TableCell>{formatTableAmount(row.due, currency)}</TableCell>
                        <TableCell>{formatTableAmount(row.cogs, currency)}</TableCell>
                        <TableCell>{formatTableAmount(row.expense, currency)}</TableCell>
                        <TableCell className={cn(row.profit < 0 && 'text-destructive')}>{formatTableAmount(row.profit, currency)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </section>
      </div>
    </AdminShell>
  )
}
