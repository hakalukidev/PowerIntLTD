"use client"

import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import { Plus, Printer, Trash2, X } from 'lucide-react'

import { AdminShell } from '@/components/admin/AdminShell'
import { RefChip } from '@/components/admin/replacement/ComplaintReplacementDialog'
import { brandedDocument, openPrintWindow } from '@/components/admin/credit-sheet/printSheet'
import { SupplierReturnEntryDialog, supplierReturnDirectionLabels } from '@/components/admin/suppliers/SupplierReturns'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Combobox, type ComboboxOption } from '@/components/ui/combobox'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { buildSupplierReplacementSheet, type SupplierReplacementSheetRow } from '@/lib/erp/ledger'
import { useERP } from '@/lib/erp/provider'
import { damageProductRef } from '@/lib/erp/replacementLinks'
import { escapeHtml, formatDate, partyCode, toArray } from '@/lib/erp/utils'
import { cn } from '@/lib/utils'

const ALL = ''

function sumTotals(rows: SupplierReplacementSheetRow[]) {
  const sent = rows.filter((row) => row.type === 'sent').reduce((sum, row) => sum + row.qty, 0)
  const received = rows.reduce((sum, row) => sum + row.received, 0)
  // What each supplier still owes is their last line's "now due".
  const latest = new Map<string, number>()
  rows.forEach((row) => latest.set(row.supplierId, row.nowDue))
  return {
    sent,
    received,
    outstanding: Array.from(latest.values()).reduce((sum, value) => sum + value, 0),
  }
}

function Detail({ label, value, className }: { label: string; value: React.ReactNode; className?: string }) {
  return (
    <div className={cn('space-y-1', className)}>
      <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
      <div className="whitespace-pre-wrap text-sm">{value || '—'}</div>
    </div>
  )
}

export default function SupplierReplacementSheetPage() {
  const { data, hasPermission, deleteSupplierReturn } = useERP()
  const canAdd = hasPermission('suppliers.edit') || hasPermission('suppliers.create')
  const canDelete = hasPermission('suppliers.delete')
  const [supplierId, setSupplierId] = useState(ALL)
  const [feedback, setFeedback] = useState<string | null>(null)
  const [entryDialogKey, setEntryDialogKey] = useState<number | null>(null)
  // "Record replacement received" for a sent line: same supplier, product and damage report.
  const [receiveFor, setReceiveFor] = useState<{
    key: number
    row: SupplierReplacementSheetRow
  } | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  // Opened from a damage report (?damage=<id>): only that report's lines.
  const [damageFilter, setDamageFilter] = useState('')
  useEffect(() => {
    setDamageFilter(new URLSearchParams(window.location.search).get('damage') ?? '')
  }, [])

  function clearDamageFilter() {
    setDamageFilter('')
    window.history.replaceState(null, '', window.location.pathname)
  }

  const sheet = useMemo(() => buildSupplierReplacementSheet(toArray(data?.supplierReturns)), [data?.supplierReturns])
  const rows = sheet.filter(
    (row) => (!supplierId || row.supplierId === supplierId) && (!damageFilter || row.damageProductId === damageFilter),
  )
  const filteredDamage = damageFilter ? data?.damageProducts[damageFilter] : undefined
  const supplier = supplierId ? (data?.suppliers[supplierId] ?? null) : null
  const totals = useMemo(() => sumTotals(rows), [rows])

  const selected = selectedId ? (sheet.find((row) => row.id === selectedId) ?? null) : null
  const selectedProduct = selected?.productId ? data?.products[selected.productId] : undefined
  const selectedSupplier = selected ? data?.suppliers[selected.supplierId] : undefined
  const selectedDamage = selected?.damageProductId ? data?.damageProducts[selected.damageProductId] : undefined
  const history = useMemo(() => (selected ? sheet.filter((row) => row.supplierId === selected.supplierId) : []), [selected, sheet])

  const supplierOptions = useMemo<ComboboxOption[]>(
    () => [
      { value: ALL, label: 'All suppliers' },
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

  async function handleDelete(row: SupplierReplacementSheetRow) {
    if (!window.confirm(`Delete ${row.ref} (${row.qty} × ${row.productName})?`)) return
    try {
      await deleteSupplierReturn(row.id)
      setSelectedId(null)
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : 'Unable to delete the entry.')
    }
  }

  function handlePrint() {
    const body = `
      <table>
        <thead>
          <tr>
            <th>Date</th><th>Ref</th><th>Courier</th><th>Product</th><th class="numeric">Qty</th><th>Problem</th><th>Supplier</th>
            <th class="numeric">Total due</th><th class="numeric">Received</th><th class="numeric">Now due</th>
          </tr>
        </thead>
        <tbody>
          ${rows
            .map(
              (row) => `
            <tr>
              <td>${escapeHtml(formatDate(row.date))}</td>
              <td>${escapeHtml(row.ref)}${row.damageProductId ? `<br/><small>${escapeHtml(damageProductRef(row.damageProductId))}</small>` : ''}</td>
              <td>${escapeHtml(row.courierName)}</td>
              <td>${escapeHtml(row.productName)}${row.serialNumber ? `<br/><small>SL ${escapeHtml(row.serialNumber)}</small>` : ''}</td>
              <td class="numeric">${row.type === 'sent' ? row.qty : ''}</td>
              <td>${escapeHtml(row.type === 'received' ? `Replacement received${row.solution ? ` — ${row.solution}` : ''}` : row.problem)}</td>
              <td>${escapeHtml(row.supplierName)}</td>
              <td class="numeric">${row.totalDue}</td>
              <td class="numeric">${row.received || ''}</td>
              <td class="numeric">${row.nowDue}</td>
            </tr>`,
            )
            .join('')}
          <tr class="grand">
            <td colspan="4">Total</td>
            <td class="numeric">${totals.sent}</td>
            <td colspan="3"></td>
            <td class="numeric">${totals.received}</td>
            <td class="numeric">${totals.outstanding}</td>
          </tr>
        </tbody>
      </table>
    `
    const html = brandedDocument({
      title: supplier ? `Suppliers replacement sheet — ${supplier.name}` : 'Suppliers replacement sheet',
      heading: 'Suppliers replacement sheet',
      badge: supplier ? partyCode(supplier) : undefined,
      body,
    })
    setFeedback(openPrintWindow(html) ? null : 'Allow popups to print the replacement sheet.')
  }

  return (
    <AdminShell active="Suppliers Replacement Sheet">
      <div className="space-y-6">
        <Card>
          <CardHeader className="gap-3 sm:flex-row sm:items-start sm:justify-between sm:space-y-0">
            <div>
              <CardTitle>Suppliers replacement sheet</CardTitle>
              <CardDescription>
                Every faulty product sent to a supplier and every replacement they gave back. Sending adds the pieces the supplier must
                replace; a replacement received takes them off. Click a row for its details.
              </CardDescription>
            </div>
            <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
              <div className="sm:w-72">
                <Combobox
                  options={supplierOptions}
                  value={supplierId}
                  onChange={setSupplierId}
                  placeholder="All suppliers"
                  searchPlaceholder="Search name, ID or phone..."
                />
              </div>
              <Button type="button" variant="outline" className="gap-2" onClick={handlePrint} disabled={rows.length === 0}>
                <Printer className="h-4 w-4" />
                Print
              </Button>
              {canAdd ? (
                <Button type="button" className="gap-2" onClick={() => setEntryDialogKey(Date.now())}>
                  <Plus className="h-4 w-4" />
                  Add entry
                </Button>
              ) : null}
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {feedback ? <p className="text-sm text-destructive">{feedback}</p> : null}
            {damageFilter ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-500/10 p-3 text-sm dark:border-amber-900">
                <p className="flex flex-wrap items-center gap-2">
                  Showing lines for damage report <RefChip value={damageProductRef(damageFilter)} />
                  {filteredDamage ? (
                    <span className="text-muted-foreground">
                      {filteredDamage.quantity} × {filteredDamage.productName} · {filteredDamage.zone} zone
                    </span>
                  ) : null}
                </p>
                <Button type="button" variant="ghost" size="sm" className="gap-1" onClick={clearDamageFilter}>
                  <X className="h-4 w-4" />
                  Show all
                </Button>
              </div>
            ) : null}
            <div className="grid grid-cols-3 gap-3">
              {[
                ['Sent to supplier', totals.sent],
                ['Replacement received', totals.received],
                ['Still due', totals.outstanding],
              ].map(([label, value]) => (
                <div key={label} className="rounded-lg border border-border p-3">
                  <p className="text-xs text-muted-foreground">{label}</p>
                  <p className="mt-1 text-xl font-semibold tabular-nums">{value}</p>
                </div>
              ))}
            </div>
            <div className="overflow-x-auto rounded-2xl border border-border/70">
              <Table>
                <TableHeader>
                  <TableRow className="bg-slate-800 hover:bg-slate-800 [&>th]:text-white">
                    <TableHead>Date</TableHead>
                    <TableHead>Ref</TableHead>
                    <TableHead>Courier</TableHead>
                    <TableHead>Product</TableHead>
                    <TableHead className="text-right">Qty</TableHead>
                    <TableHead>Problem</TableHead>
                    <TableHead>Supplier</TableHead>
                    <TableHead className="text-right">Total due</TableHead>
                    <TableHead className="text-right">Received</TableHead>
                    <TableHead className="text-right">Now due</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((row) => (
                    <TableRow
                      key={row.id}
                      className="cursor-pointer"
                      tabIndex={0}
                      onClick={() => setSelectedId(row.id)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') setSelectedId(row.id)
                      }}
                    >
                      <TableCell className="whitespace-nowrap">{formatDate(row.date)}</TableCell>
                      <TableCell className="whitespace-nowrap">
                        <RefChip value={row.ref} />
                        {row.damageProductId ? (
                          <span className="mt-1 block" title="Linked damage report">
                            <RefChip
                              value={damageProductRef(row.damageProductId)}
                              className="bg-amber-500/10 text-amber-700 dark:text-amber-300"
                            />
                          </span>
                        ) : null}
                      </TableCell>
                      <TableCell>{row.courierName || '—'}</TableCell>
                      <TableCell className="font-medium">
                        {row.productName}
                        {row.serialNumber ? (
                          <span className="block text-xs font-normal text-muted-foreground">SL {row.serialNumber}</span>
                        ) : null}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{row.type === 'sent' ? row.qty : ''}</TableCell>
                      <TableCell className="max-w-60 truncate" title={row.type === 'received' ? row.solution : row.problem}>
                        {row.type === 'received' ? (
                          <span className="text-emerald-700 dark:text-emerald-300">
                            Replacement received
                            {row.solution ? ` — ${row.solution}` : ''}
                          </span>
                        ) : (
                          row.problem || row.note
                        )}
                      </TableCell>
                      <TableCell>{row.supplierName}</TableCell>
                      <TableCell className="text-right tabular-nums">{row.totalDue}</TableCell>
                      <TableCell className="text-right tabular-nums">{row.received || ''}</TableCell>
                      <TableCell className="text-right font-semibold tabular-nums">{row.nowDue}</TableCell>
                    </TableRow>
                  ))}
                  {rows.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={10} className="h-20 text-center text-muted-foreground">
                        No supplier replacements yet.
                      </TableCell>
                    </TableRow>
                  ) : null}
                </TableBody>
                {rows.length > 0 ? (
                  <TableFooter>
                    <TableRow className="font-semibold">
                      <TableCell colSpan={4}>Total</TableCell>
                      <TableCell className="text-right tabular-nums">{totals.sent}</TableCell>
                      <TableCell colSpan={3} />
                      <TableCell className="text-right tabular-nums">{totals.received}</TableCell>
                      <TableCell className="text-right tabular-nums">{totals.outstanding}</TableCell>
                    </TableRow>
                  </TableFooter>
                ) : null}
              </Table>
            </div>
          </CardContent>
        </Card>
      </div>

      <Dialog open={Boolean(selected)} onOpenChange={(open) => (open ? null : setSelectedId(null))}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] max-w-3xl overflow-y-auto">
          {selected ? (
            <>
              <DialogHeader>
                <DialogTitle className="flex flex-wrap items-center gap-2">
                  <RefChip value={selected.ref} className="text-xs" />
                  {supplierReturnDirectionLabels[selected.type]}
                </DialogTitle>
                <DialogDescription>
                  {selected.supplierName}
                  {selectedSupplier ? ` (${partyCode(selectedSupplier)})` : ''} · {formatDate(selected.date)}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4">
                <div className="rounded-2xl border border-border/70 p-4">
                  <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Product details</p>
                  <div className="grid gap-4 sm:grid-cols-3">
                    <Detail label="Product" value={<span className="font-medium">{selected.productName}</span>} />
                    <Detail label="Brand / SKU" value={[selectedProduct?.brand, selectedProduct?.sku].filter(Boolean).join(' · ')} />
                    <Detail label="Serial No." value={selected.serialNumber} />
                    <Detail label="Quantity" value={<span className="font-semibold tabular-nums">{selected.qty}</span>} />
                    <Detail label="Date" value={formatDate(selected.date)} />
                    <Detail label="Courier" value={selected.courierName} />
                  </div>
                </div>
                {selected.damageProductId ? (
                  <div className="rounded-2xl border border-amber-200 bg-amber-500/5 p-4 dark:border-amber-900">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        Damage report <RefChip value={damageProductRef(selected.damageProductId)} />
                      </p>
                      <Link href="/admin/damage-products" className="text-xs font-medium text-primary hover:underline">
                        Open Damage Products
                      </Link>
                    </div>
                    {selectedDamage ? (
                      <div className="grid gap-4 sm:grid-cols-3">
                        <Detail label="Product" value={<span className="font-medium">{selectedDamage.productName}</span>} />
                        <Detail label="Damaged qty" value={<span className="tabular-nums">{selectedDamage.quantity}</span>} />
                        <Detail label="Zone" value={selectedDamage.zone} />
                        <Detail label="Reported" value={formatDate(selectedDamage.reportedDate)} />
                        <Detail label="Serial No." value={selectedDamage.serialNumber} />
                        <Detail label="Status" value={selectedDamage.status.replace(/-/g, ' ')} className="capitalize" />
                        <Detail label="Reason" value={selectedDamage.reason} className="sm:col-span-3" />
                        {selectedDamage.notes ? <Detail label="Notes" value={selectedDamage.notes} className="sm:col-span-3" /> : null}
                      </div>
                    ) : (
                      <p className="text-sm text-muted-foreground">The damage report was deleted.</p>
                    )}
                  </div>
                ) : null}
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="rounded-2xl border border-border/70 p-4">
                    <Detail label="Problem details" value={selected.problem} />
                  </div>
                  <div className="rounded-2xl border border-border/70 p-4">
                    <Detail label="Solution provided" value={selected.solution} />
                  </div>
                </div>
                <div className="grid gap-4 rounded-2xl border border-border/70 p-4 sm:grid-cols-3">
                  <Detail label="Notes" value={selected.note} className="sm:col-span-3" />
                  <Detail label="Due before → after" value={`${selected.totalDue} → ${selected.nowDue}`} />
                  <Detail label="Entered by" value={selected.createdByName} />
                </div>

                <div className="space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    {selected.supplierName} — replacement history
                  </p>
                  <div className="overflow-x-auto rounded-xl border border-border/70">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Date</TableHead>
                          <TableHead>Ref</TableHead>
                          <TableHead>Product</TableHead>
                          <TableHead className="text-right">Sent</TableHead>
                          <TableHead className="text-right">Received</TableHead>
                          <TableHead className="text-right">Now due</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {history.map((row) => (
                          <TableRow
                            key={row.id}
                            className={cn('cursor-pointer', row.id === selected.id && 'bg-muted')}
                            onClick={() => setSelectedId(row.id)}
                          >
                            <TableCell className="whitespace-nowrap">{formatDate(row.date)}</TableCell>
                            <TableCell>
                              <RefChip value={row.ref} />
                            </TableCell>
                            <TableCell>{row.productName}</TableCell>
                            <TableCell className="text-right tabular-nums">{row.type === 'sent' ? row.qty : ''}</TableCell>
                            <TableCell className="text-right tabular-nums">{row.received || ''}</TableCell>
                            <TableCell className="text-right font-semibold tabular-nums">{row.nowDue}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </div>

                {canAdd || canDelete ? (
                  <div className="flex flex-wrap justify-end gap-2">
                    {canAdd && selected.type === 'sent' ? (
                      <Button
                        className="gap-2"
                        onClick={() => {
                          setReceiveFor({ key: Date.now(), row: selected })
                          setSelectedId(null)
                        }}
                      >
                        <Plus className="h-4 w-4" />
                        Record replacement received
                      </Button>
                    ) : null}
                    {canDelete ? (
                      <Button
                        variant="outline"
                        className="gap-2 text-destructive hover:text-destructive"
                        onClick={() => void handleDelete(selected)}
                      >
                        <Trash2 className="h-4 w-4" />
                        Delete entry
                      </Button>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      {receiveFor ? (
        <SupplierReturnEntryDialog
          key={receiveFor.key}
          open
          supplierId={receiveFor.row.supplierId}
          initialDirection="received"
          damageProductId={receiveFor.row.damageProductId || undefined}
          initialValues={{
            productName: receiveFor.row.productName,
            quantity: receiveFor.row.qty,
            serialNumber: receiveFor.row.serialNumber,
          }}
          onOpenChange={(open) => (open ? null : setReceiveFor(null))}
        />
      ) : null}

      {entryDialogKey ? (
        <SupplierReturnEntryDialog
          key={entryDialogKey}
          open
          supplierId={supplierId || undefined}
          onOpenChange={(open) => (open ? null : setEntryDialogKey(null))}
        />
      ) : null}
    </AdminShell>
  )
}
