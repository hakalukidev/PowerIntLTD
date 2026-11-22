import { brandedDocument } from '@/components/admin/credit-sheet/printSheet'
import type { CourierRecord, CustomerRecord, OrderRecord } from '@/lib/erp/types'
import { escapeHtml, formatCurrency, formatDate, formatDateTime, partyCode } from '@/lib/erp/utils'

export const COURIER_STATUS_LABELS: Record<CourierRecord['status'], string> = {
  'in-transit': 'In transit',
  delivered: 'Delivered',
  'cod-collected': 'COD collected',
  returned: 'Returned',
}

/** A short, readable reference for a shipment, e.g. SH-AB12CD. */
export function courierRef(id: string) {
  return `SH-${id.replace(/[^a-zA-Z0-9]/g, '').slice(-6).toUpperCase()}`
}

/** The dealer and sales order a shipment belongs to, matched by id, then by name / bill number. */
export function courierLinks(courier: CourierRecord, customers: CustomerRecord[], orders: OrderRecord[]) {
  const bill = courier.billNumber.trim().toLowerCase()
  const order = bill ? orders.find((item) => item.billNumber.trim().toLowerCase() === bill) ?? null : null
  const name = courier.customerName.trim().toLowerCase()
  const customer =
    customers.find((item) => item.id === courier.customerId) ??
    (order ? customers.find((item) => item.id === order.customerId) : undefined) ??
    customers.find((item) => item.name.trim().toLowerCase() === name) ??
    null
  return { customer, order }
}

const STATUS_COLORS: Record<CourierRecord['status'], string> = {
  'in-transit': '#0284c7',
  delivered: '#059669',
  'cod-collected': '#059669',
  returned: '#e11d48',
}

/** The branded courier shipment invoice, used for print, PDF and image downloads alike. */
export function buildCourierDocumentHtml(
  courier: CourierRecord,
  { customer, order, currency, autoPrint }: { customer: CustomerRecord | null; order: OrderRecord | null; currency?: string; autoPrint: boolean }
) {
  const money = (value: number) => escapeHtml(formatCurrency(value, currency))
  const cell = (value: string | undefined) => escapeHtml(value?.trim() || '—')

  const orderRows = order
    ? order.items
        .map(
          (item, index) => `
        <tr>
          <td class="numeric">${index + 1}</td>
          <td>${escapeHtml(item.productName)}</td>
          <td class="numeric">${item.quantity}</td>
          <td class="numeric">${money(item.unitPrice)}</td>
          <td class="numeric">${money(item.unitPrice * item.quantity)}</td>
        </tr>`
        )
        .join('')
    : ''

  const body = `
    <style>
      .grid2 { display: grid; gap: 12px; grid-template-columns: 1fr 1fr; margin-bottom: 14px; }
      .panel { border: 1px solid #111827; }
      .panel h2 { background: #1e293b; color: #fff; font-size: 11px; letter-spacing: .08em; margin: 0; padding: 5px 8px; text-transform: uppercase; }
      .panel dl { display: grid; font-size: 11px; gap: 4px 10px; grid-template-columns: auto 1fr; margin: 0; padding: 8px; }
      .panel dt { color: #4b5563; font-weight: 700; white-space: nowrap; }
      .panel dd { margin: 0; }
      .status { border-radius: 999px; color: #fff; display: inline-block; font-size: 10px; font-weight: 700; padding: 1px 10px; }
      .cod { align-items: center; border: 2px solid #111827; display: flex; justify-content: space-between; margin-top: 14px; padding: 8px 12px; }
      .cod span { font-size: 12px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; }
      .cod strong { font-size: 18px; }
      .signatures { display: grid; gap: 40px; grid-template-columns: 1fr 1fr 1fr; margin-top: 56px; }
      .signatures div { border-top: 1px solid #111827; font-size: 10px; padding-top: 4px; text-align: center; }
    </style>

    <div class="grid2">
      <section class="panel">
        <h2>Shipment</h2>
        <dl>
          <dt>Shipment ref</dt><dd>${escapeHtml(courierRef(courier.id))}</dd>
          <dt>Bill number</dt><dd>${cell(courier.billNumber)}</dd>
          <dt>Courier</dt><dd>${cell(courier.courierName)}</dd>
          <dt>Sent date</dt><dd>${escapeHtml(formatDate(courier.sentDate))}</dd>
          <dt>Status</dt><dd><span class="status" style="background:${STATUS_COLORS[courier.status]}">${escapeHtml(COURIER_STATUS_LABELS[courier.status])}</span></dd>
          <dt>Last update</dt><dd>${escapeHtml(formatDateTime(courier.updatedAt || courier.createdAt))}</dd>
        </dl>
      </section>
      <section class="panel">
        <h2>Customer</h2>
        <dl>
          <dt>Name</dt><dd>${cell(customer?.name ?? courier.customerName)}</dd>
          ${customer ? `<dt>Client ID</dt><dd>${escapeHtml(partyCode(customer))}</dd>` : ''}
          ${customer?.company ? `<dt>Company</dt><dd>${escapeHtml(customer.company)}</dd>` : ''}
          <dt>Phone</dt><dd>${cell(customer?.phone)}</dd>
          <dt>Address</dt><dd>${cell(customer?.location)}</dd>
        </dl>
      </section>
    </div>

    <p class="section-title">Parcel contents</p>
    <table>
      <thead><tr><th>Product description</th><th class="numeric">Quantity</th><th class="numeric">COD amount</th></tr></thead>
      <tbody>
        <tr>
          <td>${cell(courier.productDescription)}</td>
          <td class="numeric">${courier.quantity}</td>
          <td class="numeric">${money(courier.codAmount)}</td>
        </tr>
      </tbody>
    </table>

    ${
      order
        ? `
    <p class="section-title">Sales invoice ${escapeHtml(order.billNumber)} · ${escapeHtml(formatDate(order.createdAt))}</p>
    <table>
      <thead><tr><th class="numeric">SL</th><th>Product</th><th class="numeric">Qty</th><th class="numeric">Unit price</th><th class="numeric">Amount</th></tr></thead>
      <tbody>
        ${orderRows}
        <tr class="grand"><td colspan="4">Invoice total</td><td class="numeric">${money(order.total)}</td></tr>
      </tbody>
    </table>`
        : ''
    }

    <div class="cod"><span>Cash on delivery</span><strong>${money(courier.codAmount)}</strong></div>

    <div class="signatures">
      <div>Prepared by</div>
      <div>Courier received by</div>
      <div>Customer signature</div>
    </div>
  `

  return brandedDocument({
    title: `Courier shipment ${courierRef(courier.id)} — ${courier.customerName}`,
    heading: 'Courier shipment invoice',
    badge: courierRef(courier.id),
    body,
    autoPrint,
  })
}

/** File name for a shipment's downloads, without extension. */
export function courierFileName(courier: CourierRecord) {
  const base = [courier.billNumber || courierRef(courier.id), courier.customerName].filter(Boolean).join('-')
  return `courier-${base.replace(/[^a-zA-Z0-9-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').toLowerCase()}`
}

/** The whole courier sheet (every shipment shown on screen) on the company letterhead, for PDF and print. */
export function buildCourierSheetHtml(
  couriers: CourierRecord[],
  { currency, query, autoPrint }: { currency?: string; query?: string; autoPrint: boolean }
) {
  const money = (value: number) => escapeHtml(formatCurrency(value, currency))
  const count = (status: CourierRecord['status']) => couriers.filter((courier) => courier.status === status).length
  const codTotal = couriers.reduce((sum, courier) => sum + courier.codAmount, 0)
  const codPending = couriers.filter((courier) => courier.status !== 'cod-collected').reduce((sum, courier) => sum + courier.codAmount, 0)
  const quantity = couriers.reduce((sum, courier) => sum + courier.quantity, 0)
  const dates = couriers.map((courier) => courier.sentDate).filter(Boolean).sort()
  const period = dates.length ? `${formatDate(dates[0])} – ${formatDate(dates[dates.length - 1])}` : '—'

  const rows = couriers
    .map(
      (courier, index) => `
        <tr>
          <td class="numeric">${index + 1}</td>
          <td class="nowrap">${escapeHtml(formatDate(courier.sentDate))}</td>
          <td>${escapeHtml(courier.customerName)}</td>
          <td>${escapeHtml(courier.billNumber || '—')}</td>
          <td>${escapeHtml(courier.courierName)}</td>
          <td>${escapeHtml(courier.productDescription)}</td>
          <td class="numeric">${courier.quantity}</td>
          <td class="numeric">${money(courier.codAmount)}</td>
          <td class="nowrap"><span class="pill" style="border-color:${STATUS_COLORS[courier.status]};color:${STATUS_COLORS[courier.status]}">${escapeHtml(COURIER_STATUS_LABELS[courier.status])}</span></td>
        </tr>`
    )
    .join('')

  const body = `
    <style>
      table.courier td { overflow-wrap: anywhere; }
      table.courier td.nowrap { white-space: nowrap; }
      table.courier tbody tr:nth-child(even) td { background: #f8fafc; }
      .pill { border: 1px solid; border-radius: 999px; font-size: 9px; font-weight: 700; padding: 1px 7px; }
      .stats { display: grid; gap: 8px; grid-template-columns: repeat(6, 1fr); margin-bottom: 14px; }
      .stat { border: 1px solid #111827; border-top: 3px solid #00b8d4; padding: 6px 8px; }
      .stat p { color: #4b5563; font-size: 9px; font-weight: 700; letter-spacing: .06em; margin: 0; text-transform: uppercase; }
      .stat strong { display: block; font-size: 14px; margin-top: 2px; }
    </style>
    <table class="info">
      <tr>
        <td class="label">Period</td><td>${escapeHtml(period)}</td>
        <td class="label">Filter</td><td>${escapeHtml(query?.trim() ? `Search: “${query.trim()}”` : 'All shipments')}</td>
      </tr>
      <tr>
        <td class="label">Address</td><td colspan="3">92, Wise Market, Nawabpur Road, Dhaka-1100 · +88 01897914480-83</td>
      </tr>
    </table>
    <div class="stats">
      <div class="stat"><p>Shipments</p><strong>${couriers.length}</strong></div>
      <div class="stat"><p>In transit</p><strong>${count('in-transit')}</strong></div>
      <div class="stat"><p>Delivered</p><strong>${count('delivered') + count('cod-collected')}</strong></div>
      <div class="stat"><p>Returned</p><strong>${count('returned')}</strong></div>
      <div class="stat"><p>COD total</p><strong>${money(codTotal)}</strong></div>
      <div class="stat"><p>COD pending</p><strong>${money(codPending)}</strong></div>
    </div>
    <table class="courier">
      <thead>
        <tr>
          <th class="numeric">SL</th><th>Sent date</th><th>Customer</th><th>Bill number</th><th>Courier</th><th>Product</th>
          <th class="numeric">Qty</th><th class="numeric">COD amount</th><th>Status</th>
        </tr>
      </thead>
      <tbody>
        ${rows || '<tr><td colspan="9" style="text-align:center;color:#6b7280">No courier shipments.</td></tr>'}
        <tr class="grand">
          <td colspan="6">Total (${couriers.length} shipment${couriers.length === 1 ? '' : 's'})</td>
          <td class="numeric">${quantity}</td>
          <td class="numeric">${money(codTotal)}</td>
          <td></td>
        </tr>
      </tbody>
    </table>
  `

  return brandedDocument({ title: 'Courier Update Sheet', heading: 'Courier update sheet', body, autoPrint })
}

/**
 * The whole courier sheet as an Excel file with a company header, summary and totals row.
 * SheetJS (community) cannot write images or cell colours, so the letterhead is text here.
 */
export async function downloadCourierSheetXlsx(couriers: CourierRecord[], { currency, query }: { currency?: string; query?: string }) {
  const XLSX = await import('xlsx')
  const codTotal = couriers.reduce((sum, courier) => sum + courier.codAmount, 0)
  const codPending = couriers.filter((courier) => courier.status !== 'cod-collected').reduce((sum, courier) => sum + courier.codAmount, 0)
  const quantity = couriers.reduce((sum, courier) => sum + courier.quantity, 0)
  const count = (...statuses: CourierRecord['status'][]) => couriers.filter((courier) => statuses.includes(courier.status)).length
  const dates = couriers.map((courier) => courier.sentDate).filter(Boolean).sort()
  const period = dates.length ? `${formatDate(dates[0])} – ${formatDate(dates[dates.length - 1])}` : '—'
  const columns = 9

  const header: (string | number)[][] = [
    ['POWER INTERNATIONAL BD'],
    ['92, Wise Market, Nawabpur Road, Dhaka-1100 · +88 01897914480-83'],
    ['COURIER UPDATE SHEET'],
    [],
    ['Period', period, '', 'Filter', query?.trim() ? `Search: "${query.trim()}"` : 'All shipments', '', 'Generated', formatDateTime(new Date().toISOString())],
    ['Shipments', couriers.length, '', 'In transit', count('in-transit'), '', 'Delivered', count('delivered', 'cod-collected')],
    ['Returned', count('returned'), '', `COD total (${currency ?? 'BDT'})`, codTotal, '', `COD pending (${currency ?? 'BDT'})`, codPending],
    [],
  ]
  const tableHeader = ['SL', 'Sent date', 'Customer', 'Bill number', 'Courier', 'Product', 'Qty', `COD amount (${currency ?? 'BDT'})`, 'Status']
  const rows = couriers.map((courier, index) => [
    index + 1,
    formatDate(courier.sentDate),
    courier.customerName,
    courier.billNumber || '—',
    courier.courierName,
    courier.productDescription,
    courier.quantity,
    courier.codAmount,
    COURIER_STATUS_LABELS[courier.status],
  ])
  const total = [`Total (${couriers.length} shipment${couriers.length === 1 ? '' : 's'})`, '', '', '', '', '', quantity, codTotal, '']

  const worksheet = XLSX.utils.aoa_to_sheet([...header, tableHeader, ...rows, total])
  const tableStart = header.length
  const totalRow = tableStart + rows.length + 1
  worksheet['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: columns - 1 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: columns - 1 } },
    { s: { r: 2, c: 0 }, e: { r: 2, c: columns - 1 } },
    { s: { r: totalRow, c: 0 }, e: { r: totalRow, c: 5 } },
  ]
  worksheet['!cols'] = [{ wch: 6 }, { wch: 13 }, { wch: 28 }, { wch: 16 }, { wch: 16 }, { wch: 36 }, { wch: 7 }, { wch: 16 }, { wch: 15 }]
  // Filter buttons on the column titles.
  worksheet['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: tableStart, c: 0 }, e: { r: tableStart + rows.length, c: columns - 1 } }) }

  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Courier Update')
  XLSX.writeFile(workbook, `courier-update-${new Date().toISOString().slice(0, 10)}.xlsx`)
}
