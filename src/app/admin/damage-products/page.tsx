"use client"

import { useMemo, useState, type FormEvent, type KeyboardEvent } from 'react'
import Link from 'next/link'
import { AlertTriangle, Check, Edit, Link2, Plus, Search, Trash2 } from 'lucide-react'

import { AdminShell } from '@/components/admin/AdminShell'
import { RefChip } from '@/components/admin/replacement/ComplaintReplacementDialog'
import { SupplierReturnEntryDialog } from '@/components/admin/suppliers/SupplierReturns'
import { Button } from '@/components/ui/button'
import { Combobox, type ComboboxOption } from '@/components/ui/combobox'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { DateInput } from '@/components/ui/date-input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useERP } from '@/lib/erp/provider'
import { useZoneAccess } from '@/lib/erp/useZoneAccess'
import { damageProductRef, supplierReturnRef } from '@/lib/erp/replacementLinks'
import type { DamageProductInput, DamageProductRecord, ProductRecord, SupplierReturnDirection, SupplierReturnRecord } from '@/lib/erp/types'
import { exportPdf, exportXlsx, formatDate, partyCode, toArray } from '@/lib/erp/utils'
import { cn } from '@/lib/utils'

type DamageProductFormState = {
  productId: string
  productName: string
  supplierId: string
  serialNumber: string
  /** New reports only: open the Suppliers Replacement Sheet entry right after saving. */
  linkToSupplierSheet: boolean
  quantity: string
  zone: string
  reportedDate: string
  reason: string
  notes: string
}

function emptyDamageProductForm(): DamageProductFormState {
  return {
    productId: '',
    productName: '',
    supplierId: '',
    serialNumber: '',
    linkToSupplierSheet: true,
    quantity: '1',
    zone: '',
    reportedDate: new Date().toISOString().slice(0, 10),
    reason: '',
    notes: '',
  }
}

function formFromDamageProduct(record: DamageProductRecord): DamageProductFormState {
  return {
    productId: record.productId ?? '',
    productName: record.productName,
    supplierId: record.supplierId ?? '',
    serialNumber: record.serialNumber ?? '',
    linkToSupplierSheet: false,
    quantity: String(record.quantity),
    zone: record.zone,
    reportedDate: record.reportedDate.slice(0, 10),
    reason: record.reason,
    notes: record.notes,
  }
}

const statusLabels: Record<DamageProductRecord['status'], string> = {
  pending: 'Pending at zone',
  'sent-to-office': 'Sent to main office',
  received: 'Received at main office',
  resolved: 'Resolved',
}

const nextStatus: Partial<Record<DamageProductRecord['status'], DamageProductRecord['status']>> = {
  pending: 'sent-to-office',
  'sent-to-office': 'received',
  received: 'resolved',
}

const nextStatusButtonLabel: Record<DamageProductRecord['status'], string> = {
  pending: 'Mark sent to office',
  'sent-to-office': 'Mark received',
  received: 'Mark resolved',
  resolved: '',
}

function statusToneClass(status: DamageProductRecord['status']) {
  if (status === 'pending') {
    return 'border-rose-200 bg-rose-500/10 text-rose-700 dark:border-rose-900 dark:text-rose-300'
  }
  if (status === 'sent-to-office') {
    return 'border-sky-200 bg-sky-500/10 text-sky-700 dark:border-sky-900 dark:text-sky-300'
  }
  if (status === 'received') {
    return 'border-amber-200 bg-amber-500/10 text-amber-700 dark:border-amber-900 dark:text-amber-300'
  }
  return 'border-emerald-200 bg-emerald-500/10 text-emerald-700 dark:border-emerald-900 dark:text-emerald-300'
}

type SupplierTracking = {
  sent: number
  received: number
  entries: SupplierReturnRecord[]
}

/** Where a damage report stands with its supplier, from the Suppliers Replacement Sheet lines linked to it. */
function SupplierTrackingCell({
  record,
  tracking,
  canLink,
  onLink,
}: {
  record: DamageProductRecord
  tracking?: SupplierTracking
  canLink: boolean
  onLink: (direction: SupplierReturnDirection) => void
}) {
  const sent = tracking?.sent ?? 0
  const received = tracking?.received ?? 0
  const due = Math.max(sent - received, 0)
  const sheetHref = `/admin/supplier-replacement-sheet?damage=${encodeURIComponent(record.id)}`

  if (!sent && !received) {
    return (
      <div className="space-y-1.5">
        <p className="text-xs text-muted-foreground">Not linked</p>
        {canLink ? (
          <Button variant="outline" size="sm" className="h-8 gap-1.5 rounded-xl whitespace-nowrap" onClick={() => onLink('sent')}>
            <Link2 className="h-3.5 w-3.5" />
            Link to replacement sheet
          </Button>
        ) : null}
      </div>
    )
  }

  return (
    <div className="space-y-1.5">
      <span
        className={cn(
          'inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium',
          due > 0
            ? 'border-amber-200 bg-amber-500/10 text-amber-700 dark:border-amber-900 dark:text-amber-300'
            : 'border-emerald-200 bg-emerald-500/10 text-emerald-700 dark:border-emerald-900 dark:text-emerald-300',
        )}
      >
        {due > 0 ? `${received}/${sent} replaced · ${due} due` : `Replaced ${received}/${sent}`}
      </span>
      <Link href={sheetHref} className="flex flex-wrap gap-1 hover:opacity-80" title="Open in Suppliers Replacement Sheet">
        {tracking?.entries.map((entry) => (
          <RefChip key={entry.id} value={supplierReturnRef(entry.id, entry.direction)} />
        ))}
      </Link>
      {canLink ? (
        <Button
          variant="outline"
          size="sm"
          className="h-8 rounded-xl whitespace-nowrap"
          onClick={() => onLink(due > 0 ? 'received' : 'sent')}
        >
          {due > 0 ? 'Record replacement received' : 'Send more to supplier'}
        </Button>
      ) : null}
    </div>
  )
}

function trackingText(tracking?: SupplierTracking) {
  if (!tracking) return '-'
  return `Sent ${tracking.sent}, received ${tracking.received}`
}

/** The Suppliers Replacement Sheet entry form, filled in from a damage report and linked to it. */
function SupplierLinkDialog({
  damageId,
  direction,
  onClose,
  onSaved,
}: {
  damageId: string
  direction: SupplierReturnDirection
  onClose: () => void
  onSaved: () => void
}) {
  const { data } = useERP()
  const record = data?.damageProducts[damageId]
  if (!record) return null
  const linked = toArray(data?.supplierReturns).filter((entry) => entry.damageProductId === damageId)
  const sent = linked.filter((entry) => entry.direction === 'sent').reduce((sum, entry) => sum + entry.quantity, 0)
  const received = linked.filter((entry) => entry.direction === 'received').reduce((sum, entry) => sum + entry.quantity, 0)
  const quantity = direction === 'received' ? Math.max(sent - received, 1) : Math.max(record.quantity - sent, 1)
  // A replacement comes from the supplier the pieces went to.
  const supplierId =
    (direction === 'received' ? linked.find((entry) => entry.direction === 'sent')?.supplierId : undefined) || record.supplierId

  return (
    <SupplierReturnEntryDialog
      open
      initialDirection={direction}
      damageProductId={record.id}
      initialValues={{
        supplierId: supplierId || undefined,
        productName: record.productName,
        quantity,
        serialNumber: record.serialNumber,
        problem: direction === 'sent' ? record.reason : '',
        note:
          direction === 'sent'
            ? [`Damage report ${damageProductRef(record.id)} (${record.zone})`, record.notes].filter(Boolean).join(' — ')
            : '',
      }}
      onSaved={onSaved}
      onOpenChange={(open) => (open ? null : onClose())}
    />
  )
}

/** A product name field that suggests matching inventory products as you type; picking one fills the name. */
function ProductNameInput({
  value,
  products,
  onChange,
  onPick,
}: {
  value: string
  products: ProductRecord[]
  /** Typed text: no product picked. */
  onChange: (value: string) => void
  onPick: (product: ProductRecord) => void
}) {
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)

  const matches = useMemo(() => {
    const normalized = value.trim().toLowerCase()
    const list = normalized
      ? products.filter((product) =>
          [product.name, product.brand, product.sku, product.category].filter(Boolean).join(' ').toLowerCase().includes(normalized),
        )
      : products
    return list.slice(0, 50)
  }, [products, value])

  const exactMatch = matches.length === 1 && matches[0].name.trim().toLowerCase() === value.trim().toLowerCase()
  const showList = open && matches.length > 0 && !exactMatch

  function pick(product: ProductRecord) {
    onPick(product)
    setOpen(false)
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (!showList) {
      if (event.key === 'ArrowDown') setOpen(true)
      return
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActiveIndex((index) => Math.min(index + 1, matches.length - 1))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveIndex((index) => Math.max(index - 1, 0))
    } else if (event.key === 'Enter') {
      event.preventDefault()
      const product = matches[activeIndex]
      if (product) pick(product)
    } else if (event.key === 'Escape') {
      event.stopPropagation()
      setOpen(false)
    }
  }

  return (
    <div className="relative">
      <Input
        value={value}
        onChange={(event) => {
          onChange(event.target.value)
          setActiveIndex(0)
          setOpen(true)
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={handleKeyDown}
        placeholder={products.length ? 'Search products from inventory' : 'e.g. Two Post Service Lift'}
        autoComplete="off"
        role="combobox"
        aria-expanded={showList}
        aria-autocomplete="list"
        required
      />
      {showList ? (
        <div
          role="listbox"
          className="absolute z-50 mt-1 max-h-60 w-full overflow-y-auto rounded-xl border border-border bg-popover p-1 text-popover-foreground shadow-lg"
        >
          {matches.map((product, index) => (
            <button
              key={product.id}
              type="button"
              role="option"
              aria-selected={index === activeIndex}
              // Keep focus in the input so blur does not close the list before the click lands.
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => pick(product)}
              onMouseEnter={() => setActiveIndex(index)}
              className={cn(
                'flex w-full flex-col items-start rounded-lg px-3 py-2 text-left text-sm',
                index === activeIndex ? 'bg-accent text-accent-foreground' : 'hover:bg-accent/60',
              )}
            >
              <span className="font-medium">{product.name}</span>
              {[product.brand, product.sku].filter(Boolean).length ? (
                <span className="text-xs text-muted-foreground">{[product.brand, product.sku].filter(Boolean).join(' · ')}</span>
              ) : null}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )
}

export default function DamageProductsPage() {
  const { data, hasPermission, saveDamageProduct, updateDamageProductStatus, deleteDamageProduct } = useERP()
  const canLinkSupplier = hasPermission('suppliers.edit') || hasPermission('suppliers.create')
  const damageProducts = useMemo(() => toArray(data?.damageProducts), [data?.damageProducts])
  // Every product in the inventory, offered as suggestions while typing a product name.
  const products = useMemo(
    () =>
      toArray(data?.products)
        .filter((product) => product.name?.trim())
        .sort((a, b) => a.name.localeCompare(b.name)),
    [data?.products],
  )
  const supplierOptions = useMemo<ComboboxOption[]>(
    () => [
      { value: '', label: 'No supplier' },
      ...toArray(data?.suppliers)
        .sort((left, right) => left.name.localeCompare(right.name))
        .map((item) => ({
          value: item.id,
          label: `${item.name} (${partyCode(item)})`,
          sublabel: [item.company, item.phone].filter(Boolean).join(' · '),
        })),
    ],
    [data?.suppliers],
  )
  // Suppliers Replacement Sheet lines per damage report: what went to the supplier and what came back.
  const trackingByDamage = useMemo(() => {
    const map = new Map<string, SupplierTracking>()
    toArray(data?.supplierReturns)
      .filter((entry) => entry.damageProductId)
      .sort((left, right) => left.date.localeCompare(right.date) || left.createdAt.localeCompare(right.createdAt))
      .forEach((entry) => {
        const row = map.get(entry.damageProductId!) ?? {
          sent: 0,
          received: 0,
          entries: [],
        }
        row[entry.direction] += entry.quantity
        row.entries.push(entry)
        map.set(entry.damageProductId!, row)
      })
    return map
  }, [data?.supplierReturns])
  const [supplierLink, setSupplierLink] = useState<{
    key: number
    damageId: string
    direction: SupplierReturnDirection
  } | null>(null)
  // Reports are filed against the zones an admin set up (only the user's own zones when they are zone-limited).
  const { zoneOptions } = useZoneAccess()

  const [query, setQuery] = useState('')
  const [filterZone, setFilterZone] = useState('all')
  const [filterStatus, setFilterStatus] = useState<'all' | DamageProductRecord['status']>('all')
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingRecord, setEditingRecord] = useState<DamageProductRecord | null>(null)
  const [form, setForm] = useState<DamageProductFormState>(emptyDamageProductForm())
  const [feedback, setFeedback] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)

  const sortedRecords = useMemo(
    () => [...damageProducts].sort((left, right) => right.reportedDate.localeCompare(left.reportedDate)),
    [damageProducts],
  )

  const filteredRecords = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase()

    return sortedRecords.filter((record) => {
      const matchesQuery =
        !normalizedQuery ||
        [record.productName, record.zone, record.reason, record.supplierName ?? '', damageProductRef(record.id)]
          .join(' ')
          .toLowerCase()
          .includes(normalizedQuery)
      const matchesZone = filterZone === 'all' || record.zone === filterZone
      const matchesStatus = filterStatus === 'all' || record.status === filterStatus

      return matchesQuery && matchesZone && matchesStatus
    })
  }, [sortedRecords, query, filterZone, filterStatus])

  const metrics = useMemo(() => {
    return {
      total: damageProducts.length,
      pending: damageProducts.filter((record) => record.status === 'pending').length,
      inTransit: damageProducts.filter((record) => record.status === 'sent-to-office').length,
      resolved: damageProducts.filter((record) => record.status === 'resolved').length,
    }
  }, [damageProducts])

  const hasActiveFilters = query.trim() !== '' || filterZone !== 'all' || filterStatus !== 'all'

  function clearFilters() {
    setQuery('')
    setFilterZone('all')
    setFilterStatus('all')
  }

  function openCreateDialog() {
    setEditingRecord(null)
    setForm(emptyDamageProductForm())
    setFeedback(null)
    setFormError(null)
    setDialogOpen(true)
  }

  function openEditDialog(record: DamageProductRecord) {
    setEditingRecord(record)
    setForm(formFromDamageProduct(record))
    setFeedback(null)
    setFormError(null)
    setDialogOpen(true)
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFeedback(null)
    setFormError(null)

    if (!form.zone) {
      setFormError('Please select a zone before saving.')
      return
    }

    const input: DamageProductInput = {
      productId: form.productId || undefined,
      productName: form.productName,
      supplierId: form.supplierId || undefined,
      serialNumber: form.serialNumber,
      quantity: Number(form.quantity),
      zone: form.zone,
      reportedDate: form.reportedDate,
      reason: form.reason,
      notes: form.notes,
    }

    try {
      const savedId = await saveDamageProduct(input, editingRecord?.id)
      setDialogOpen(false)
      setFeedback(editingRecord ? 'Damage report updated.' : 'New damage product reported.')
      if (!editingRecord && savedId && form.linkToSupplierSheet && canLinkSupplier) {
        setSupplierLink({
          key: Date.now(),
          damageId: savedId,
          direction: 'sent',
        })
      }
    } catch (reason) {
      setFormError(reason instanceof Error ? reason.message : 'Unable to save damage report.')
    }
  }

  async function handleDelete(record: DamageProductRecord) {
    setFeedback(null)

    try {
      await deleteDamageProduct(record.id)
      setFeedback(`Damage report for ${record.productName} removed.`)
    } catch (reason) {
      setFeedback(reason instanceof Error ? reason.message : 'Unable to delete damage report.')
    }
  }

  async function handleStatusChange(record: DamageProductRecord, status: DamageProductRecord['status']) {
    if (record.status === status) return
    setFeedback(null)

    try {
      await updateDamageProductStatus(record.id, status)
      setFeedback(`${record.productName} marked as ${statusLabels[status]}.`)
    } catch (reason) {
      setFeedback(reason instanceof Error ? reason.message : 'Unable to update status.')
    }
  }

  function handleExportXlsx() {
    void exportXlsx(
      'damage-products.xlsx',
      'Damage Products',
      [
        'Ref',
        'Product',
        'Supplier',
        'Quantity',
        'Zone',
        'Reported date',
        'Sent date',
        'Received date',
        'Reason',
        'Status',
        'Supplier replacement',
      ],
      filteredRecords.map((record) => [
        damageProductRef(record.id),
        record.productName,
        record.supplierName || '-',
        record.quantity,
        record.zone,
        formatDate(record.reportedDate),
        record.sentDate ? formatDate(record.sentDate) : '-',
        record.receivedDate ? formatDate(record.receivedDate) : '-',
        record.reason,
        statusLabels[record.status],
        trackingText(trackingByDamage.get(record.id)),
      ]),
    )
  }

  function handleExportPdf() {
    void exportPdf(
      'damage-products.pdf',
      'Damage Products',
      ['Product', 'Quantity', 'Zone', 'Reported date', 'Status'],
      filteredRecords.map((record) => [
        record.productName,
        record.quantity,
        record.zone,
        formatDate(record.reportedDate),
        statusLabels[record.status],
      ]),
    )
  }

  return (
    <AdminShell active="Damage Products">
      <div className="space-y-6">
        <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
          {[
            ['Damage reports', metrics.total.toLocaleString('en-BD'), 'All zones combined'],
            ['Pending at zone', metrics.pending.toLocaleString('en-BD'), 'Not yet sent to main office'],
            ['Sent to office', metrics.inTransit.toLocaleString('en-BD'), 'On the way / awaiting receipt'],
            ['Resolved', metrics.resolved.toLocaleString('en-BD'), 'Closed damage cases'],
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
              <CardTitle>Damage products</CardTitle>
              <CardDescription>Track which zone reported the damage and its current status.</CardDescription>
            </div>
            {/* Wraps onto a second line on narrow screens instead of pushing the buttons out of the card. */}
            <div className="flex flex-wrap items-center gap-3 xl:flex-nowrap xl:justify-end">
              <div className="relative w-full sm:w-auto sm:min-w-52 sm:flex-1 xl:w-60 xl:flex-none">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  className="pl-9"
                  placeholder="Search product or reason"
                />
              </div>
              <Select value={filterZone} onValueChange={setFilterZone}>
                <SelectTrigger className="h-10 w-[calc(50%-0.375rem)] rounded-xl sm:w-40">
                  <SelectValue placeholder="All zones" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All zones</SelectItem>
                  {zoneOptions.map((zone) => (
                    <SelectItem key={zone.id} value={zone.name}>
                      {zone.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button variant="outline" className="h-10 shrink-0 rounded-xl" onClick={handleExportXlsx}>
                Export Excel
              </Button>
              <Button variant="outline" className="h-10 shrink-0 rounded-xl" onClick={handleExportPdf}>
                Export PDF
              </Button>
              <Button onClick={openCreateDialog} className="ml-auto h-10 shrink-0 whitespace-nowrap rounded-xl">
                <Plus className="mr-2 h-4 w-4" />
                Report damage
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            <div className="mb-4 flex flex-wrap gap-2">
              <Button
                variant={filterStatus === 'all' ? 'default' : 'outline'}
                size="sm"
                className="rounded-full"
                onClick={() => setFilterStatus('all')}
              >
                All statuses
              </Button>
              {(Object.keys(statusLabels) as DamageProductRecord['status'][]).map((status) => (
                <Button
                  key={status}
                  variant={filterStatus === status ? 'default' : 'outline'}
                  size="sm"
                  className="rounded-full"
                  onClick={() => setFilterStatus(status)}
                >
                  {statusLabels[status]}
                </Button>
              ))}
            </div>
            <div className="overflow-x-auto rounded-2xl border border-border/70">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/40 hover:bg-muted/40">
                    <TableHead>Product</TableHead>
                    <TableHead>Qty</TableHead>
                    <TableHead>Zone</TableHead>
                    <TableHead>Reported</TableHead>
                    <TableHead>Sent to office</TableHead>
                    <TableHead>Received</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Supplier replacement</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredRecords.map((record) => (
                    <TableRow key={record.id}>
                      <TableCell className="min-w-48 font-medium">
                        <div className="flex items-center gap-2">
                          <AlertTriangle className="h-4 w-4 text-muted-foreground" />
                          <span>{record.productName}</span>
                          <RefChip value={damageProductRef(record.id)} />
                        </div>
                        {record.supplierName || record.serialNumber ? (
                          <p className="mt-1 text-xs text-muted-foreground">
                            {[record.supplierName && `Supplier: ${record.supplierName}`, record.serialNumber && `SL ${record.serialNumber}`]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                        ) : null}
                        {record.reason ? <p className="mt-1 text-xs text-muted-foreground">{record.reason}</p> : null}
                      </TableCell>
                      <TableCell>{record.quantity}</TableCell>
                      <TableCell className="min-w-28">{record.zone}</TableCell>
                      <TableCell>{formatDate(record.reportedDate)}</TableCell>
                      <TableCell>{record.sentDate ? formatDate(record.sentDate) : '-'}</TableCell>
                      <TableCell>{record.receivedDate ? formatDate(record.receivedDate) : '-'}</TableCell>
                      <TableCell className="min-w-48">
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              variant="outline"
                              className={cn('h-8 rounded-full px-3 text-sm font-medium', statusToneClass(record.status))}
                            >
                              {statusLabels[record.status]}
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="start" className="w-56">
                            {(Object.keys(statusLabels) as DamageProductRecord['status'][]).map((status) => (
                              <DropdownMenuItem key={status} onClick={() => void handleStatusChange(record, status)}>
                                {record.status === status ? <Check className="h-4 w-4" /> : <span className="h-4 w-4" />}
                                {statusLabels[status]}
                              </DropdownMenuItem>
                            ))}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                      <TableCell className="min-w-52">
                        <SupplierTrackingCell
                          record={record}
                          tracking={trackingByDamage.get(record.id)}
                          canLink={canLinkSupplier}
                          onLink={(direction) =>
                            setSupplierLink({
                              key: Date.now(),
                              damageId: record.id,
                              direction,
                            })
                          }
                        />
                      </TableCell>
                      <TableCell>
                        <div className="flex justify-end gap-2">
                          {nextStatus[record.status] ? (
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-9 rounded-xl whitespace-nowrap"
                              onClick={() => void handleStatusChange(record, nextStatus[record.status]!)}
                            >
                              {nextStatusButtonLabel[record.status]}
                            </Button>
                          ) : null}
                          <Button
                            variant="outline"
                            size="icon"
                            className="h-9 w-9"
                            onClick={() => openEditDialog(record)}
                            aria-label="Edit damage report"
                          >
                            <Edit className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="outline"
                            size="icon"
                            className="h-9 w-9 text-destructive hover:text-destructive"
                            onClick={() => void handleDelete(record)}
                            aria-label="Delete damage report"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                  {filteredRecords.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={9} className="h-32">
                        <div className="flex flex-col items-center justify-center gap-2 text-center">
                          {hasActiveFilters ? (
                            <>
                              <p className="text-sm text-muted-foreground">
                                No damage products match the current filter
                                {filterStatus !== 'all' ? ` ("${statusLabels[filterStatus]}")` : ''}.
                              </p>
                              <p className="text-xs text-muted-foreground">
                                Statuses only change when you open a record&apos;s &quot;Status&quot; dropdown and pick the next stage —
                                filters just narrow what you see, they don&apos;t move anything.
                              </p>
                              <Button variant="outline" size="sm" className="mt-1 rounded-full" onClick={clearFilters}>
                                Clear filters
                              </Button>
                            </>
                          ) : (
                            <p className="text-sm text-muted-foreground">No damage product reports found.</p>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ) : null}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editingRecord ? 'Edit damage report' : 'Report damage product'}</DialogTitle>
            <DialogDescription>Record which zone found the damage and track it until it reaches the main office.</DialogDescription>
          </DialogHeader>
          <form className="space-y-5" onSubmit={handleSubmit}>
            {formError ? (
              <p className="rounded-xl border border-rose-200 bg-rose-500/10 p-3 text-sm text-rose-700 dark:border-rose-900 dark:text-rose-300">
                {formError}
              </p>
            ) : null}
            <div className="space-y-4 rounded-2xl border border-border/70 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">What &amp; where</p>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2 sm:col-span-2">
                  <p className="text-sm font-medium text-foreground">
                    Product name<span className="ml-0.5 text-rose-500">*</span>
                  </p>
                  <ProductNameInput
                    value={form.productName}
                    products={products}
                    onChange={(productName) =>
                      setForm((current) => ({
                        ...current,
                        productName,
                        productId: '',
                      }))
                    }
                    onPick={(product) =>
                      setForm((current) => ({
                        ...current,
                        productId: product.id,
                        productName: product.name,
                        // The product's supplier, unless one was already chosen.
                        supplierId: current.supplierId || (data?.suppliers[product.supplierId] ? product.supplierId : ''),
                      }))
                    }
                  />
                </div>
                <div className="space-y-2">
                  <p className="text-sm font-medium text-foreground">Supplier</p>
                  <Combobox
                    options={supplierOptions}
                    value={form.supplierId}
                    onChange={(supplierId) => setForm((current) => ({ ...current, supplierId }))}
                    placeholder="Select supplier"
                    searchPlaceholder="Search name, ID or phone..."
                  />
                </div>
                <div className="space-y-2">
                  <p className="text-sm font-medium text-foreground">
                    Serial No. <span className="font-normal text-muted-foreground">(optional)</span>
                  </p>
                  <Input
                    value={form.serialNumber}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        serialNumber: event.target.value,
                      }))
                    }
                    placeholder="One or more, comma separated"
                  />
                </div>
                <div className="space-y-2">
                  <p className="text-sm font-medium text-foreground">Quantity</p>
                  <Input
                    type="number"
                    min="1"
                    value={form.quantity}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        quantity: event.target.value,
                      }))
                    }
                    placeholder="1"
                  />
                </div>
                <div className="space-y-2">
                  <p className="text-sm font-medium text-foreground">
                    Zone<span className="ml-0.5 text-rose-500">*</span>
                  </p>
                  <Select value={form.zone || undefined} onValueChange={(value) => setForm((current) => ({ ...current, zone: value }))}>
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Select zone" />
                    </SelectTrigger>
                    <SelectContent>
                      {zoneOptions.map((zone) => (
                        <SelectItem key={zone.id} value={zone.name}>
                          {zone.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2 sm:col-span-2">
                  <p className="text-sm font-medium text-foreground">
                    Reported date<span className="ml-0.5 text-rose-500">*</span>
                  </p>
                  <DateInput
                    value={form.reportedDate}
                    onChange={(value) =>
                      setForm((current) => ({
                        ...current,
                        reportedDate: value,
                      }))
                    }
                    required
                  />
                </div>
              </div>
            </div>

            <div className="space-y-4 rounded-2xl border border-border/70 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Details</p>
              <div className="space-y-2">
                <p className="text-sm font-medium text-foreground">Reason for damage</p>
                <Input
                  value={form.reason}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      reason: event.target.value,
                    }))
                  }
                  placeholder="e.g. Hydraulic cylinder leak found during unboxing"
                />
              </div>
              <div className="space-y-2">
                <p className="text-sm font-medium text-foreground">Notes</p>
                <Input
                  value={form.notes}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      notes: event.target.value,
                    }))
                  }
                  placeholder="Optional internal note"
                />
              </div>
            </div>
            {!editingRecord && canLinkSupplier ? (
              <label className="flex items-start gap-3 rounded-2xl border border-border/70 p-4 text-sm">
                <input
                  type="checkbox"
                  className="mt-0.5 h-4 w-4 accent-primary"
                  checked={form.linkToSupplierSheet}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      linkToSupplierSheet: event.target.checked,
                    }))
                  }
                />
                <span>
                  <span className="font-medium">Link to Suppliers Replacement Sheet after saving</span>
                  <span className="block text-xs text-muted-foreground">
                    Opens a replacement sheet entry with this report&apos;s product and supplier filled in, so the replacement can be
                    tracked.
                  </span>
                </span>
              </label>
            ) : null}
            <div className="flex justify-end gap-3">
              <Button type="button" variant="outline" className="rounded-xl" onClick={() => setDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" className="rounded-xl">
                {editingRecord ? 'Update report' : 'Save report'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
      {supplierLink ? (
        <SupplierLinkDialog
          key={supplierLink.key}
          damageId={supplierLink.damageId}
          direction={supplierLink.direction}
          onClose={() => setSupplierLink(null)}
          onSaved={() => setFeedback('Damage report linked to the Suppliers Replacement Sheet.')}
        />
      ) : null}
    </AdminShell>
  )
}
