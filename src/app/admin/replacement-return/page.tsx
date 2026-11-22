"use client"

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Check, Link2, PackageOpen, Undo2 } from 'lucide-react'

import { AdminShell } from '@/components/admin/AdminShell'
import { CourierImagesCell } from '@/components/admin/replacement/CourierImagesCell'
import { CourierInput } from '@/components/admin/replacement/CourierInput'
import {
  PreReplacementBadge,
  RefChip,
  ReplacementChainDialog,
  ReturnStateBadge,
  StatusPill,
  type ChainFocus,
} from '@/components/admin/replacement/ComplaintReplacementDialog'
import { PendingReturnablesPanel, type PendingPick } from '@/components/admin/replacement/PendingReturnablesPanel'
import { emptyDraftLine, linesFromDrafts, ProductLinesEditor, type DraftLine } from '@/components/admin/replacement/ProductLinesEditor'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Combobox, type ComboboxOption } from '@/components/ui/combobox'
import { DateInput } from '@/components/ui/date-input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'
import { useERP } from '@/lib/erp/provider'
import { complaintRef, lineItems, pendingReturnables, replacementIdsOfReturn, replacementRef, returnProgress, returnRef } from '@/lib/erp/replacementLinks'
import type { DepositStatus, ReplacementReturnRecord } from '@/lib/erp/types'
import { useZoneAccess } from '@/lib/erp/useZoneAccess'
import { formatDate, partyCode, sortByCreatedAtDesc, toArray, userRoleIds } from '@/lib/erp/utils'
import { customerZoneName } from '@/lib/erp/zones'
import { cn } from '@/lib/utils'

function todayInput() {
  const now = new Date()
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
}

export default function ReplacementReturnPage() {
  const { data, currentUser, submitReplacementReturn, reviewReplacementReturn, saveReturnComment, hasPermission } = useERP()
  const { zones, customers } = useZoneAccess()

  const [customerId, setCustomerId] = useState('')
  const [lines, setLines] = useState<DraftLine[]>(() => [emptyDraftLine()])
  const [date, setDate] = useState(todayInput)
  const [note, setNote] = useState('')
  const [courierName, setCourierName] = useState('')
  const [formVersion, setFormVersion] = useState(0)
  const [isSaving, setIsSaving] = useState(false)
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null)
  const [statusFilter, setStatusFilter] = useState<DepositStatus | 'all'>('pending')
  const [reviewingId, setReviewingId] = useState<string | null>(null)
  const [viewing, setViewing] = useState<ChainFocus | null>(null)
  const formRef = useRef<HTMLDivElement>(null)

  const isAdmin = currentUser ? userRoleIds(currentUser).includes('admin') : false
  const canCreate = hasPermission('customers.create')

  const dealerOptions = useMemo<ComboboxOption[]>(
    () =>
      [...customers]
        .sort((left, right) => left.name.localeCompare(right.name))
        .map((item) => ({ value: item.id, label: `${item.name} (${partyCode(item)})`, sublabel: item.phone })),
    [customers]
  )
  const productOptions = useMemo<ComboboxOption[]>(
    () =>
      toArray(data?.products)
        .sort((left, right) => left.name.localeCompare(right.name))
        .map((item) => ({ value: item.id, label: item.name, sublabel: [item.brand, item.sku].filter(Boolean).join(' · ') })),
    [data?.products]
  )

  const customer = customerId ? data?.customers[customerId] ?? null : null
  const usedCouriers = useMemo(
    () => [...toArray(data?.replacements), ...toArray(data?.replacementReturns)].map((item) => item.courierName ?? '').filter(Boolean),
    [data?.replacements, data?.replacementReturns]
  )
  const returns = useMemo(() => sortByCreatedAtDesc(toArray(data?.replacementReturns)), [data?.replacementReturns])
  const visibleReturns = statusFilter === 'all' ? returns : returns.filter((item) => item.status === statusFilter)

  // Approved replacements whose faulty products have not all come back: the Replacement Return queue.
  const awaiting = useMemo(
    () =>
      sortByCreatedAtDesc(toArray(data?.replacements))
        .filter((item) => item.status === 'approved')
        .map((replacement) => ({ replacement, progress: returnProgress(replacement, returns) }))
        .filter(({ progress }) => progress.state !== 'returned'),
    [data?.replacements, returns]
  )
  const replacementOptions = useMemo<ComboboxOption[]>(
    () =>
      awaiting
        .filter(({ replacement, progress }) => progress.outstanding > 0 && (!customerId || replacement.customerId === customerId))
        .filter(({ replacement }) => !lines.some((line) => line.replacementId === replacement.id))
        .map(({ replacement, progress }) => ({
          value: replacement.id,
          label: `${replacementRef(replacement.id)} · ${replacement.productName}`,
          sublabel: [replacement.customerName, formatDate(replacement.createdAt), `${progress.outstanding} due`, replacement.preReplacement && 'Pre-Replacement']
            .filter(Boolean)
            .join(' · '),
        })),
    [awaiting, customerId, lines]
  )
  const productLines = linesFromDrafts(lines, data?.products)
  const pendingGroups = useMemo(
    () => (customerId ? pendingReturnables(customerId, toArray(data?.replacements), returns) : []),
    [customerId, data?.replacements, returns]
  )
  const inForm = new Set(lines.filter((line) => line.replacementId && line.productId).map((line) => `${line.replacementId}|${line.productId}`))

  /** Switching dealer drops lines that belong to another dealer's replacements. */
  function changeDealer(value: string) {
    setCustomerId(value)
    setLines((current) => {
      const kept = current.filter((line) => !line.replacementId || data?.replacements[line.replacementId]?.customerId === value)
      return kept.length ? kept : [emptyDraftLine()]
    })
  }

  /** Puts pending products on the form (skipping any already there), with their serials and comments. */
  function addPicks(picks: PendingPick[]) {
    setLines((current) => {
      const next = current.filter((line) => line.productId || line.replacementId)
      for (const pick of picks) {
        if (next.some((line) => line.replacementId === pick.replacementId && line.productId === pick.productId)) continue
        const replacement = data?.replacements[pick.replacementId]
        next.push(
          emptyDraftLine({
            productId: pick.productId,
            quantity: String(pick.quantity),
            replacementId: pick.replacementId,
            comment: pick.comment,
            serialNumber: replacement
              ? lineItems(replacement)
                  .filter((item) => item.productId === pick.productId)
                  .map((item) => item.serialNumber)
                  .filter(Boolean)
                  .join(', ')
              : '',
          })
        )
      }
      return next.length ? next : [emptyDraftLine()]
    })
  }

  /** Every piece still due on one replacement goes onto the form. */
  function addFromReplacement(id: string) {
    const replacement = id ? data?.replacements[id] : null
    if (!replacement) return
    if (replacement.customerId !== customerId) changeDealer(replacement.customerId)
    addPicks(
      returnProgress(replacement, returns)
        .lines.filter((line) => line.outstanding > 0)
        .map((line) => ({
          replacementId: replacement.id,
          productId: line.productId,
          quantity: line.outstanding,
          comment: replacement.returnComments?.[line.productId]?.text ?? '',
        }))
    )
  }

  // Opened from "Record return": /admin/replacement-return?replacement=<id>
  const prefilled = useRef(false)
  useEffect(() => {
    if (prefilled.current || !data) return
    const id = new URLSearchParams(window.location.search).get('replacement')
    if (!id) return
    prefilled.current = true
    if (data.replacements[id]) addFromReplacement(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data])

  function startReturn(id: string) {
    addFromReplacement(id)
    setFeedback(null)
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  function resetForm() {
    setFormVersion((version) => version + 1)
    setCustomerId('')
    setLines([emptyDraftLine()])
    setDate(todayInput())
    setNote('')
    setCourierName('')
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFeedback(null)

    if (!customer) return setFeedback({ tone: 'error', text: 'Select a dealer.' })
    if (productLines.length === 0) return setFeedback({ tone: 'error', text: 'Select at least one product.' })
    if (productLines.length < lines.length) return setFeedback({ tone: 'error', text: 'Select a product on every line, or remove the empty line.' })
    if (!date) return setFeedback({ tone: 'error', text: 'Enter the return date.' })

    setIsSaving(true)
    try {
      await submitReplacementReturn({
        customerId: customer.id,
        items: productLines,
        date,
        note,
        courierName,
      })
      setFeedback({ tone: 'success', text: `Return from ${customer.name} sent for approval.` })
      resetForm()
    } catch (error) {
      setFeedback({ tone: 'error', text: error instanceof Error ? error.message : 'Could not submit the return.' })
    } finally {
      setIsSaving(false)
    }
  }

  async function handleReview(item: ReplacementReturnRecord, decision: 'approve' | 'reject') {
    setReviewingId(item.id)
    try {
      await reviewReplacementReturn(item.id, decision)
    } catch (error) {
      setFeedback({ tone: 'error', text: error instanceof Error ? error.message : 'Could not review the return.' })
    } finally {
      setReviewingId(null)
    }
  }

  const visibleAwaiting = awaiting.filter(({ replacement }) => customers.some((item) => item.id === replacement.customerId))

  return (
    <AdminShell active="Replacement Return">
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <PackageOpen className="h-5 w-5" />
              Awaiting faulty product return
            </CardTitle>
            <CardDescription>Approved replacements land here until every faulty piece has come back and the return is approved.</CardDescription>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            {visibleAwaiting.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">Nothing is waiting. Every approved replacement has been returned.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Replacement</TableHead>
                    <TableHead>Dealer</TableHead>
                    <TableHead>Products (returned / replaced)</TableHead>
                    <TableHead>Complaint</TableHead>
                    <TableHead>Return status</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visibleAwaiting.map(({ replacement, progress }) => (
                    <TableRow key={replacement.id} className={cn(replacement.preReplacement && 'bg-violet-500/5')}>
                      <TableCell className="whitespace-nowrap">
                        <RefChip value={replacementRef(replacement.id)} />
                        <span className="block text-xs text-muted-foreground">Approved {formatDate(replacement.reviewedAt || replacement.createdAt)}</span>
                        {replacement.preReplacement ? <PreReplacementBadge className="mt-1" /> : null}
                      </TableCell>
                      <TableCell className="font-medium">{replacement.customerName}</TableCell>
                      <TableCell>
                        <ul className="space-y-0.5 text-sm">
                          {progress.lines.map((line) => (
                            <li key={line.productId}>
                              {line.productName}{' '}
                              <span className="tabular-nums text-muted-foreground">
                                {line.returned}/{line.replaced}
                                {line.pending ? ` · ${line.pending} pending approval` : ''}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </TableCell>
                      <TableCell>
                        {replacement.complaintId ? <RefChip value={complaintRef(replacement.complaintId)} /> : <span className="text-xs text-muted-foreground">—</span>}
                      </TableCell>
                      <TableCell>
                        <ReturnStateBadge state={progress.state} />
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1.5">
                          <Button size="sm" variant="ghost" onClick={() => setViewing({ replacementId: replacement.id })}>
                            Track
                          </Button>
                          {progress.outstanding > 0 && canCreate ? (
                            <Button size="sm" onClick={() => startReturn(replacement.id)}>
                              Record return
                            </Button>
                          ) : null}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <div ref={formRef} className="grid scroll-mt-24 gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
          <Card>
            <CardHeader>
              <CardTitle>New replacement return</CardTitle>
              <CardDescription>Faulty products the dealer sends back, one or many in a single form. An admin approves it and it goes on the Replacement Sheet.</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSubmit} className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <p className="text-sm font-medium">
                    Dealer name / ID<span className="ml-0.5 text-rose-500">*</span>
                  </p>
                  <Combobox
                    options={dealerOptions}
                    value={customerId}
                    onChange={changeDealer}
                    placeholder="Select dealer"
                    searchPlaceholder="Search name, ID or phone..."
                  />
                </div>
                <div className="space-y-2">
                  <p className="flex items-center gap-1.5 text-sm font-medium">
                    <Link2 className="h-3.5 w-3.5" />
                    Approved replacement <span className="font-normal text-muted-foreground">(reference)</span>
                  </p>
                  <Combobox
                    options={replacementOptions}
                    value=""
                    onChange={addFromReplacement}
                    placeholder={replacementOptions.length ? 'Add products from a replacement' : 'No replacements awaiting return'}
                    searchPlaceholder="Search RP no., product or dealer..."
                  />
                  <p className="text-xs text-muted-foreground">Or pick products one by one from the pending list beside the form.</p>
                </div>
                <div className="space-y-2 sm:col-span-2">
                  <p className="text-sm font-medium">
                    Products returned<span className="ml-0.5 text-rose-500">*</span>
                  </p>
                  <ProductLinesEditor
                    lines={lines}
                    onChange={setLines}
                    productOptions={productOptions}
                    showComment
                    badge={(line) => {
                      const replacement = line.replacementId ? data?.replacements[line.replacementId] : null
                      if (!replacement) return null
                      return (
                        <>
                          <RefChip value={replacementRef(replacement.id)} />
                          {replacement.preReplacement ? <PreReplacementBadge /> : null}
                        </>
                      )
                    }}
                    hint={(line) => {
                      const replacement = line.replacementId ? data?.replacements[line.replacementId] : null
                      if (!replacement || !line.productId) return null
                      const owed = returnProgress(replacement, returns).lines.find((item) => item.productId === line.productId)
                      if (!owed) return <span className="text-rose-600 dark:text-rose-400">Not on {replacementRef(replacement.id)}.</span>
                      const over = Number(line.quantity) > owed.outstanding
                      return (
                        <span className={over ? 'text-rose-600 dark:text-rose-400' : 'text-muted-foreground'}>
                          {owed.outstanding} of {owed.replaced} still due back
                          {owed.pending ? ` (${owed.pending} on returns awaiting approval)` : ''}
                        </span>
                      )
                    }}
                  />
                </div>
                <div className="space-y-2">
                  <p className="text-sm font-medium">
                    Date<span className="ml-0.5 text-rose-500">*</span>
                  </p>
                  <DateInput value={date} onChange={(value) => setDate(value)} required />
                </div>
                <div className="space-y-2">
                  <p className="text-sm font-medium">
                    Courier <span className="font-normal text-muted-foreground">(optional)</span>
                  </p>
                  <CourierInput key={formVersion} value={courierName} onChange={setCourierName} used={usedCouriers} />
                </div>
                <div className="space-y-2 sm:col-span-2">
                  <p className="text-sm font-medium">
                    Note <span className="font-normal text-muted-foreground">(optional)</span>
                  </p>
                  <Textarea value={note} onChange={(event) => setNote(event.target.value)} placeholder="e.g. Condition of the returned products" rows={3} />
                </div>
                {feedback ? (
                  <p
                    className={cn(
                      'rounded-lg border px-4 py-3 text-sm sm:col-span-2',
                      feedback.tone === 'success'
                        ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                        : 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                    )}
                  >
                    {feedback.text}
                  </p>
                ) : null}
                <div className="flex justify-end sm:col-span-2">
                  <Button type="submit" disabled={!canCreate || isSaving} className="w-full sm:w-auto">
                    {isSaving ? 'Submitting...' : 'Submit for approval'}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base">
                  <Undo2 className="h-4 w-4" />
                  Summary
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                {customer ? (
                  <dl className="space-y-1.5">
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">Dealer</dt>
                      <dd className="text-right font-medium">{customer.name}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">ID · Zone</dt>
                      <dd className="text-right">
                        {partyCode(customer)} · {customerZoneName(customer, zones)}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">Phone</dt>
                      <dd>{customer.phone || '—'}</dd>
                    </div>
                    {productLines.length > 0 ? (
                      <div className="flex justify-between gap-2 border-t border-border pt-1.5">
                        <dt className="text-muted-foreground">Pieces on this form</dt>
                        <dd className="tabular-nums">{productLines.reduce((sum, line) => sum + (line.quantity || 0), 0)}</dd>
                      </div>
                    ) : null}
                  </dl>
                ) : (
                  <p className="text-muted-foreground">Select a dealer to see the products they still have to return.</p>
                )}
              </CardContent>
            </Card>
            {customer ? (
              <PendingReturnablesPanel
                dealerName={customer.name}
                groups={pendingGroups}
                inForm={inForm}
                canEdit={canCreate}
                onAdd={addPicks}
                onSaveComment={saveReturnComment}
              />
            ) : null}
          </aside>
        </div>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0">
            <CardTitle>Replacement returns</CardTitle>
            <Select value={statusFilter} onValueChange={(value) => setStatusFilter(value as DepositStatus | 'all')}>
              <SelectTrigger className="w-36">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="pending">Pending</SelectItem>
                <SelectItem value="approved">Approved</SelectItem>
                <SelectItem value="rejected">Rejected</SelectItem>
                <SelectItem value="all">All</SelectItem>
              </SelectContent>
            </Select>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            {visibleReturns.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">No replacement returns here.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Dealer</TableHead>
                    <TableHead>Products</TableHead>
                    <TableHead>Replacement</TableHead>
                    <TableHead>Courier</TableHead>
                    <TableHead>Courier image</TableHead>
                    <TableHead>Note</TableHead>
                    <TableHead>Submitted by</TableHead>
                    <TableHead>Status</TableHead>
                    {isAdmin ? <TableHead className="text-right">Action</TableHead> : null}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visibleReturns.map((item) => {
                    const linkedIds = replacementIdsOfReturn(item)
                    const anyPre = linkedIds.some((id) => data?.replacements[id]?.preReplacement)
                    return (
                      <TableRow key={item.id} className={cn(anyPre && 'bg-violet-500/5')}>
                        <TableCell className="whitespace-nowrap">
                          <span className="block">{formatDate(item.date)}</span>
                          <RefChip value={returnRef(item.id)} />
                        </TableCell>
                        <TableCell>
                          <span className="block font-medium">{item.customerName}</span>
                          <span className="block text-xs text-muted-foreground">ID {partyCode(data?.customers[item.customerId] ?? { id: item.customerId })}</span>
                        </TableCell>
                        <TableCell>
                          <ul className="space-y-0.5">
                            {lineItems(item).map((line, index) => (
                              <li key={index}>
                                <span className="font-medium">{line.productName}</span>
                                <span className="text-muted-foreground"> ×{line.quantity}</span>
                                {line.serialNumber ? <span className="block text-xs text-muted-foreground">SL {line.serialNumber}</span> : null}
                                {line.comment ? <span className="block text-xs italic text-muted-foreground">“{line.comment}”</span> : null}
                              </li>
                            ))}
                          </ul>
                        </TableCell>
                        <TableCell>
                          {linkedIds.length > 0 ? (
                            <>
                              <div className="flex flex-wrap gap-1">
                                {linkedIds.map((id) => (
                                  <RefChip key={id} value={replacementRef(id)} />
                                ))}
                              </div>
                              {anyPre ? <PreReplacementBadge className="mt-1" /> : null}
                              <button
                                type="button"
                                className="mt-1 block text-xs font-medium text-primary underline-offset-2 hover:underline"
                                onClick={() => setViewing({ returnId: item.id })}
                              >
                                Track
                              </button>
                            </>
                          ) : (
                            <span className="text-xs text-muted-foreground">Not linked</span>
                          )}
                        </TableCell>
                        <TableCell>{item.courierName || '—'}</TableCell>
                        <TableCell>
                          <CourierImagesCell item={item} canEdit={canCreate || isAdmin} />
                        </TableCell>
                        <TableCell className="max-w-56 truncate" title={item.note}>
                          {item.note || '—'}
                        </TableCell>
                        <TableCell>{item.submittedByName}</TableCell>
                        <TableCell>
                          <StatusPill status={item.status} />
                        </TableCell>
                        {isAdmin ? (
                          <TableCell className="text-right">
                            {item.status === 'pending' ? (
                              <div className="flex justify-end gap-1.5">
                                <Button size="sm" className="gap-1" disabled={reviewingId === item.id} onClick={() => void handleReview(item, 'approve')}>
                                  <Check className="h-3.5 w-3.5" />
                                  Approve
                                </Button>
                                <Button size="sm" variant="outline" disabled={reviewingId === item.id} onClick={() => void handleReview(item, 'reject')}>
                                  Reject
                                </Button>
                              </div>
                            ) : (
                              <span className="text-xs text-muted-foreground">{item.reviewedByName ?? ''}</span>
                            )}
                          </TableCell>
                        ) : null}
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>
      <ReplacementChainDialog
        focus={viewing}
        data={data}
        onOpenChange={(open) => !open && setViewing(null)}
        canCreateReplacement={canCreate}
        canCreateReturn={canCreate}
      />
    </AdminShell>
  )
}
