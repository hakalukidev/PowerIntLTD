"use client"

import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Check, Download, Edit, Eye, ExternalLink, FileDown, ImageDown, Loader2, Plus, Printer, Search, Trash2, Truck } from 'lucide-react'

import { AdminShell } from '@/components/admin/AdminShell'
import { downloadDocumentJpg, downloadDocumentPdf, openPrintWindow, renderDocumentJpg } from '@/components/admin/credit-sheet/printSheet'
import { buildCourierDocumentHtml, buildCourierSheetHtml, courierFileName, downloadCourierSheetXlsx, courierLinks, courierRef } from '@/components/admin/courier/courierDocument'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { DateInput } from '@/components/ui/date-input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useERP } from '@/lib/erp/provider'
import { useZoneAccess } from '@/lib/erp/useZoneAccess'
import { courierNameOptions as courierNameOptionsFor } from '@/lib/erp/masterData'
import type { CourierInput, CourierRecord } from '@/lib/erp/types'
import { formatCurrency, formatDate, toArray } from '@/lib/erp/utils'
import { cn } from '@/lib/utils'

type CourierFormState = {
  customerName: string
  billNumber: string
  courierName: string
  productDescription: string
  quantity: string
  codAmount: string
  sentDate: string
}

function emptyCourierForm(): CourierFormState {
  return {
    customerName: '',
    billNumber: '',
    courierName: '',
    productDescription: '',
    quantity: '1',
    codAmount: '0',
    sentDate: new Date().toISOString().slice(0, 10),
  }
}

function formFromCourier(courier: CourierRecord): CourierFormState {
  return {
    customerName: courier.customerName,
    billNumber: courier.billNumber,
    courierName: courier.courierName,
    productDescription: courier.productDescription,
    quantity: String(courier.quantity),
    codAmount: String(courier.codAmount),
    sentDate: courier.sentDate.slice(0, 10),
  }
}

const statusLabels: Record<CourierRecord['status'], string> = {
  'in-transit': 'In transit',
  delivered: 'Delivered',
  'cod-collected': 'COD collected',
  returned: 'Returned',
}

function statusToneClass(status: CourierRecord['status']) {
  if (status === 'in-transit') {
    return 'border-sky-200 bg-sky-500/10 text-sky-700 dark:border-sky-900 dark:text-sky-300'
  }
  if (status === 'delivered' || status === 'cod-collected') {
    return 'border-emerald-200 bg-emerald-500/10 text-emerald-700 dark:border-emerald-900 dark:text-emerald-300'
  }
  return 'border-rose-200 bg-rose-500/10 text-rose-700 dark:border-rose-900 dark:text-rose-300'
}

export default function CourierUpdatePage() {
  const { data, saveCourier, updateCourierStatus, deleteCourier } = useERP()
  const currency = data?.settings.currency
  const couriers = useMemo(() => toArray(data?.couriers), [data?.couriers])
  const { customers } = useZoneAccess()
  const customerNameOptions = useMemo(
    () => Array.from(new Set(customers.map((customer) => customer.name).filter(Boolean))).sort(),
    [customers]
  )
  // Courier companies managed in Central Management, then any other names used on earlier shipments.
  const courierNameOptions = useMemo(
    () => courierNameOptionsFor(data?.settings, couriers.map((courier) => courier.courierName)),
    [couriers, data?.settings]
  )

  const [query, setQuery] = useState('')
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingCourier, setEditingCourier] = useState<CourierRecord | null>(null)
  const [courierForm, setCourierForm] = useState<CourierFormState>(emptyCourierForm())
  const [feedback, setFeedback] = useState<string | null>(null)
  const [viewingId, setViewingId] = useState<string | null>(null)
  const [preview, setPreview] = useState<{ id: string; url: string } | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const orders = useMemo(() => toArray(data?.orders), [data?.orders])
  const allCustomers = useMemo(() => toArray(data?.customers), [data?.customers])
  const viewing = viewingId ? data?.couriers?.[viewingId] ?? null : null
  const viewingLinks = useMemo(() => (viewing ? courierLinks(viewing, allCustomers, orders) : null), [viewing, allCustomers, orders])

  function documentHtml(courier: CourierRecord, autoPrint: boolean) {
    const { customer, order } = courierLinks(courier, allCustomers, orders)
    return buildCourierDocumentHtml(courier, { customer, order, currency, autoPrint })
  }

  // The image preview in the details dialog, rendered from the same document as the downloads.
  const viewingHtml = viewing ? documentHtml(viewing, false) : ''
  useEffect(() => {
    if (!viewing) return
    let cancelled = false
    renderDocumentJpg(viewingHtml)
      .then((url) => {
        if (!cancelled) setPreview({ id: viewing.id, url })
      })
      .catch(() => {
        if (!cancelled) setPreview(null)
      })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewingHtml])

  async function runDownload(courier: CourierRecord, kind: 'pdf' | 'jpg') {
    const key = `${courier.id}:${kind}`
    setBusy(key)
    setFeedback(null)
    try {
      const html = documentHtml(courier, false)
      if (kind === 'pdf') await downloadDocumentPdf(html, `${courierFileName(courier)}.pdf`)
      else await downloadDocumentJpg(html, `${courierFileName(courier)}.jpg`)
    } catch (reason) {
      setFeedback(reason instanceof Error ? reason.message : 'Unable to prepare the download.')
    } finally {
      setBusy((current) => (current === key ? null : current))
    }
  }

  function printCourier(courier: CourierRecord, autoPrint: boolean) {
    if (!openPrintWindow(documentHtml(courier, autoPrint))) setFeedback('Allow popups to view or print the courier invoice.')
  }

  const sortedCouriers = useMemo(
    () => [...couriers].sort((left, right) => right.sentDate.localeCompare(left.sentDate)),
    [couriers]
  )

  const filteredCouriers = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase()
    if (!normalizedQuery) return sortedCouriers

    return sortedCouriers.filter((courier) =>
      [courier.customerName, courier.billNumber, courier.courierName, courier.productDescription]
        .join(' ')
        .toLowerCase()
        .includes(normalizedQuery)
    )
  }, [sortedCouriers, query])

  const metrics = useMemo(() => {
    return {
      total: couriers.length,
      inTransit: couriers.filter((courier) => courier.status === 'in-transit').length,
      codPending: couriers
        .filter((courier) => courier.status !== 'cod-collected')
        .reduce((sum, courier) => sum + courier.codAmount, 0),
      returned: couriers.filter((courier) => courier.status === 'returned').length,
    }
  }, [couriers])

  function openCreateDialog() {
    setEditingCourier(null)
    setCourierForm(emptyCourierForm())
    setFeedback(null)
    setDialogOpen(true)
  }

  function openEditDialog(courier: CourierRecord) {
    setEditingCourier(courier)
    setCourierForm(formFromCourier(courier))
    setFeedback(null)
    setDialogOpen(true)
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFeedback(null)

    const input: CourierInput = {
      customerName: courierForm.customerName,
      billNumber: courierForm.billNumber,
      courierName: courierForm.courierName,
      productDescription: courierForm.productDescription,
      quantity: Number(courierForm.quantity),
      codAmount: Number(courierForm.codAmount),
      sentDate: courierForm.sentDate,
    }

    try {
      await saveCourier(input, editingCourier?.id)
      setDialogOpen(false)
      setFeedback(editingCourier ? 'Courier entry updated.' : 'New courier shipment recorded.')
    } catch (reason) {
      setFeedback(reason instanceof Error ? reason.message : 'Unable to save courier entry.')
    }
  }

  async function handleDelete(courier: CourierRecord) {
    setFeedback(null)

    try {
      await deleteCourier(courier.id)
      setFeedback(`Shipment for ${courier.customerName} removed.`)
    } catch (reason) {
      setFeedback(reason instanceof Error ? reason.message : 'Unable to delete courier entry.')
    }
  }

  async function handleStatusChange(courier: CourierRecord, status: CourierRecord['status']) {
    if (courier.status === status) return
    setFeedback(null)

    try {
      await updateCourierStatus(courier.id, status)
      setFeedback(`${courier.customerName}'s shipment marked as ${statusLabels[status]}.`)
    } catch (reason) {
      setFeedback(reason instanceof Error ? reason.message : 'Unable to update status.')
    }
  }

  function handleExportXlsx() {
    setFeedback(null)
    downloadCourierSheetXlsx(filteredCouriers, { currency, query }).catch((reason) =>
      setFeedback(reason instanceof Error ? reason.message : 'Unable to create the Excel file.')
    )
  }

  async function handleExportPdf() {
    setFeedback(null)
    setBusy('sheet:pdf')
    try {
      await downloadDocumentPdf(
        buildCourierSheetHtml(filteredCouriers, { currency, query, autoPrint: false }),
        `courier-update-${new Date().toISOString().slice(0, 10)}.pdf`,
        'landscape'
      )
    } catch (reason) {
      setFeedback(reason instanceof Error ? reason.message : 'Unable to create the PDF.')
    } finally {
      setBusy((current) => (current === 'sheet:pdf' ? null : current))
    }
  }

  function handlePrintSheet() {
    if (!openPrintWindow(buildCourierSheetHtml(filteredCouriers, { currency, query, autoPrint: true }))) {
      setFeedback('Allow popups to print the courier sheet.')
    }
  }

  return (
    <AdminShell active="Courier Update">
      <div className="space-y-6">
        <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
          {[
            ['Shipments', metrics.total.toLocaleString('en-BD'), 'All courier records'],
            ['In transit', metrics.inTransit.toLocaleString('en-BD'), 'Not yet delivered'],
            ['COD pending', formatCurrency(metrics.codPending, currency), 'Cash on delivery outstanding'],
            ['Returned', metrics.returned.toLocaleString('en-BD'), 'Sent back by courier'],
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

        {feedback ? (
          <Card className="border-border/70 bg-primary/5 shadow-sm">
            <CardContent className="p-4 text-sm text-primary">{feedback}</CardContent>
          </Card>
        ) : null}

        <Card className="border-border/70 shadow-sm">
          <CardHeader className="gap-4 space-y-0 xl:flex-row xl:items-center xl:justify-between">
            <div className="min-w-0">
              <CardTitle>Courier shipments</CardTitle>
              <CardDescription>Search by customer, bill number, courier, or product.</CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-3 xl:flex-nowrap xl:justify-end">
              <div className="relative w-full sm:w-auto sm:min-w-52 sm:flex-1 xl:w-60 xl:flex-none">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  className="pl-9"
                  placeholder="Search shipments"
                />
              </div>
              <Button variant="outline" className="h-10 shrink-0 rounded-xl" onClick={handleExportXlsx}>
                Export Excel
              </Button>
              <Button variant="outline" className="h-10 shrink-0 rounded-xl" onClick={() => void handleExportPdf()} disabled={busy === 'sheet:pdf'}>
                {busy === 'sheet:pdf' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileDown className="mr-2 h-4 w-4" />}
                Export PDF
              </Button>
              <Button variant="outline" className="h-10 shrink-0 rounded-xl" onClick={handlePrintSheet}>
                <Printer className="mr-2 h-4 w-4" />
                Print
              </Button>
              <Button onClick={openCreateDialog} className="ml-auto h-10 shrink-0 whitespace-nowrap rounded-xl">
                <Plus className="mr-2 h-4 w-4" />
                Add shipment
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto rounded-2xl border border-border/70">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/40 hover:bg-muted/40">
                    <TableHead>Customer</TableHead>
                    <TableHead>Bill number</TableHead>
                    <TableHead>Courier</TableHead>
                    <TableHead>Product</TableHead>
                    <TableHead>Sent date</TableHead>
                    <TableHead>COD amount</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredCouriers.map((courier) => (
                    <TableRow key={courier.id}>
                      <TableCell className="min-w-44 font-medium">{courier.customerName}</TableCell>
                      <TableCell className="min-w-32">{courier.billNumber}</TableCell>
                      <TableCell className="min-w-36">
                        <div className="flex items-center gap-2">
                          <Truck className="h-4 w-4 text-muted-foreground" />
                          <span>{courier.courierName}</span>
                        </div>
                      </TableCell>
                      <TableCell className="min-w-48 text-sm text-muted-foreground">
                        {courier.productDescription}
                      </TableCell>
                      <TableCell>{formatDate(courier.sentDate)}</TableCell>
                      <TableCell>{formatCurrency(courier.codAmount, currency)}</TableCell>
                      <TableCell className="min-w-44">
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              variant="outline"
                              className={cn('h-8 rounded-full px-3 text-sm font-medium', statusToneClass(courier.status))}
                            >
                              {statusLabels[courier.status]}
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="start" className="w-48">
                            {(Object.keys(statusLabels) as CourierRecord['status'][]).map((status) => (
                              <DropdownMenuItem key={status} onClick={() => void handleStatusChange(courier, status)}>
                                {courier.status === status ? <Check className="h-4 w-4" /> : <span className="h-4 w-4" />}
                                {statusLabels[status]}
                              </DropdownMenuItem>
                            ))}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                      <TableCell>
                        <div className="flex justify-end gap-2">
                          <Button variant="outline" size="icon" className="h-9 w-9" onClick={() => setViewingId(courier.id)} aria-label="View shipment details" title="Details">
                            <Eye className="h-4 w-4" />
                          </Button>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="outline" size="icon" className="h-9 w-9" aria-label="Download shipment invoice" title="Download" disabled={busy?.startsWith(`${courier.id}:`)}>
                                {busy?.startsWith(`${courier.id}:`) ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-48">
                              <DropdownMenuItem onClick={() => void runDownload(courier, 'pdf')}>
                                <FileDown className="h-4 w-4" />
                                Invoice PDF
                              </DropdownMenuItem>
                              <DropdownMenuItem onClick={() => void runDownload(courier, 'jpg')}>
                                <ImageDown className="h-4 w-4" />
                                Invoice image (JPG)
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem onClick={() => printCourier(courier, false)}>
                                <ExternalLink className="h-4 w-4" />
                                Open document
                              </DropdownMenuItem>
                              <DropdownMenuItem onClick={() => printCourier(courier, true)}>
                                <Printer className="h-4 w-4" />
                                Print
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                          <Button variant="outline" size="icon" className="h-9 w-9" onClick={() => openEditDialog(courier)} aria-label="Edit shipment">
                            <Edit className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="outline"
                            size="icon"
                            className="h-9 w-9 text-destructive hover:text-destructive"
                            onClick={() => void handleDelete(courier)}
                            aria-label="Delete shipment"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                  {filteredCouriers.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={8} className="h-28 text-center text-muted-foreground">
                        No courier shipments found.
                      </TableCell>
                    </TableRow>
                  ) : null}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      </div>

      <Dialog
        open={Boolean(viewing)}
        onOpenChange={(open) => {
          if (!open) {
            setViewingId(null)
            setPreview(null)
          }
        }}
      >
        <DialogContent className="max-h-[92vh] max-w-4xl overflow-y-auto">
          {viewing ? (
            <>
              <DialogHeader>
                <DialogTitle className="flex flex-wrap items-center gap-2">
                  Shipment details
                  <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-muted-foreground">{courierRef(viewing.id)}</span>
                  <span className={cn('rounded-full border px-2.5 py-0.5 text-xs font-medium', statusToneClass(viewing.status))}>{statusLabels[viewing.status]}</span>
                </DialogTitle>
                <DialogDescription>
                  {viewing.customerName} · {viewing.courierName} · sent {formatDate(viewing.sentDate)}
                </DialogDescription>
              </DialogHeader>

              <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
                <div className="space-y-4 text-sm">
                  <section className="rounded-lg border border-border p-4">
                    <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Shipment</h3>
                    <dl className="divide-y divide-border">
                      {[
                        ['Bill number', viewing.billNumber || '—'],
                        ['Courier', viewing.courierName],
                        ['Sent date', formatDate(viewing.sentDate)],
                        ['Product', viewing.productDescription],
                        ['Quantity', String(viewing.quantity)],
                        ['COD amount', formatCurrency(viewing.codAmount, currency)],
                        ['Status', statusLabels[viewing.status]],
                      ].map(([label, value]) => (
                        <div key={label} className="flex justify-between gap-3 py-1.5">
                          <dt className="shrink-0 text-muted-foreground">{label}</dt>
                          <dd className="text-right">{value}</dd>
                        </div>
                      ))}
                    </dl>
                  </section>
                  <section className="rounded-lg border border-border p-4">
                    <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Customer</h3>
                    <dl className="divide-y divide-border">
                      {[
                        ['Name', viewingLinks?.customer?.name ?? viewing.customerName],
                        ['Phone', viewingLinks?.customer?.phone || '—'],
                        ['Address', viewingLinks?.customer?.location || '—'],
                      ].map(([label, value]) => (
                        <div key={label} className="flex justify-between gap-3 py-1.5">
                          <dt className="shrink-0 text-muted-foreground">{label}</dt>
                          <dd className="text-right">{value}</dd>
                        </div>
                      ))}
                    </dl>
                  </section>
                  {viewingLinks?.order ? (
                    <section className="rounded-lg border border-border p-4">
                      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        Sales invoice {viewingLinks.order.billNumber}
                      </h3>
                      <ul className="divide-y divide-border">
                        {viewingLinks.order.items.map((item, index) => (
                          <li key={`${item.productId}-${index}`} className="flex justify-between gap-3 py-1.5">
                            <span>{item.productName}</span>
                            <span className="tabular-nums text-muted-foreground">
                              {item.quantity} × {formatCurrency(item.unitPrice, currency)}
                            </span>
                          </li>
                        ))}
                      </ul>
                      <p className="mt-2 flex justify-between border-t border-border pt-2 font-semibold">
                        <span>Invoice total</span>
                        <span className="tabular-nums">{formatCurrency(viewingLinks.order.total, currency)}</span>
                      </p>
                    </section>
                  ) : null}
                </div>

                <div className="space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Invoice preview</p>
                  <div className="overflow-hidden rounded-lg border border-border bg-white">
                    {preview?.id === viewing.id ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={preview.url} alt={`Courier invoice ${courierRef(viewing.id)}`} className="w-full" />
                    ) : (
                      <div className="flex h-72 items-center justify-center gap-2 text-sm text-slate-500">
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Preparing preview…
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap justify-end gap-2">
                <Button variant="outline" className="rounded-xl" onClick={() => printCourier(viewing, false)}>
                  <ExternalLink className="mr-2 h-4 w-4" />
                  Open
                </Button>
                <Button variant="outline" className="rounded-xl" onClick={() => printCourier(viewing, true)}>
                  <Printer className="mr-2 h-4 w-4" />
                  Print
                </Button>
                <Button variant="outline" className="rounded-xl" disabled={busy === `${viewing.id}:jpg`} onClick={() => void runDownload(viewing, 'jpg')}>
                  {busy === `${viewing.id}:jpg` ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ImageDown className="mr-2 h-4 w-4" />}
                  Image
                </Button>
                <Button className="rounded-xl" disabled={busy === `${viewing.id}:pdf`} onClick={() => void runDownload(viewing, 'pdf')}>
                  {busy === `${viewing.id}:pdf` ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileDown className="mr-2 h-4 w-4" />}
                  PDF
                </Button>
              </div>
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editingCourier ? 'Edit shipment' : 'Add courier shipment'}</DialogTitle>
            <DialogDescription>Track which courier is holding which customer&apos;s product and COD amount.</DialogDescription>
          </DialogHeader>
          <form className="space-y-5" onSubmit={handleSubmit}>
            <div className="space-y-4 rounded-2xl border border-border/70 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Who</p>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <p className="text-sm font-medium text-foreground">
                    Customer name<span className="ml-0.5 text-rose-500">*</span>
                  </p>
                  <Input
                    list="courier-customer-options"
                    value={courierForm.customerName}
                    onChange={(event) => setCourierForm((current) => ({ ...current, customerName: event.target.value }))}
                    placeholder="e.g. Md. Karim Uddin"
                    required
                  />
                  <datalist id="courier-customer-options">
                    {customerNameOptions.map((name) => (
                      <option key={name} value={name} />
                    ))}
                  </datalist>
                </div>
                <div className="space-y-2">
                  <p className="text-sm font-medium text-foreground">
                    Courier service<span className="ml-0.5 text-rose-500">*</span>
                  </p>
                  <Input
                    list="courier-service-options"
                    value={courierForm.courierName}
                    onChange={(event) => setCourierForm((current) => ({ ...current, courierName: event.target.value }))}
                    placeholder="e.g. Pathao, Sundarban"
                    required
                  />
                  <datalist id="courier-service-options">
                    {courierNameOptions.map((name) => (
                      <option key={name} value={name} />
                    ))}
                  </datalist>
                </div>
                <div className="space-y-2 sm:col-span-2">
                  <p className="text-sm font-medium text-foreground">
                    Bill number <span className="font-normal text-muted-foreground">(optional)</span>
                  </p>
                  <Input
                    value={courierForm.billNumber}
                    onChange={(event) => setCourierForm((current) => ({ ...current, billNumber: event.target.value }))}
                    placeholder="Link to a sales invoice, if any"
                  />
                </div>
              </div>
            </div>

            <div className="space-y-4 rounded-2xl border border-border/70 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">What &amp; when</p>
              <div className="space-y-2">
                <p className="text-sm font-medium text-foreground">
                  Product description<span className="ml-0.5 text-rose-500">*</span>
                </p>
                <Input
                  value={courierForm.productDescription}
                  onChange={(event) => setCourierForm((current) => ({ ...current, productDescription: event.target.value }))}
                  placeholder="e.g. 2x Two Post Service Lift"
                  required
                />
              </div>
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="space-y-2">
                  <p className="text-sm font-medium text-foreground">Quantity</p>
                  <Input
                    type="number"
                    min="1"
                    value={courierForm.quantity}
                    onChange={(event) => setCourierForm((current) => ({ ...current, quantity: event.target.value }))}
                    placeholder="1"
                  />
                </div>
                <div className="space-y-2">
                  <p className="text-sm font-medium text-foreground">COD amount ({currency ?? 'BDT'})</p>
                  <Input
                    type="number"
                    min="0"
                    value={courierForm.codAmount}
                    onChange={(event) => setCourierForm((current) => ({ ...current, codAmount: event.target.value }))}
                    placeholder="0"
                  />
                </div>
                <div className="space-y-2">
                  <p className="text-sm font-medium text-foreground">
                    Sent date<span className="ml-0.5 text-rose-500">*</span>
                  </p>
                  <DateInput
                    value={courierForm.sentDate}
                    onChange={(value) => setCourierForm((current) => ({ ...current, sentDate: value }))}
                    required
                  />
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-3">
              <Button type="button" variant="outline" className="rounded-xl" onClick={() => setDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" className="rounded-xl">
                {editingCourier ? 'Update shipment' : 'Save shipment'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </AdminShell>
  )
}
