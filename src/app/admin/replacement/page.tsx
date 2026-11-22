"use client"

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Check, Link2, RefreshCcw } from 'lucide-react'

import { AdminShell } from '@/components/admin/AdminShell'
import { CourierInput } from '@/components/admin/replacement/CourierInput'
import {
  PreReplacementBadge,
  RefChip,
  ReplacementChainDialog,
  ReturnStateBadge,
  StatusPill,
  type ChainFocus,
} from '@/components/admin/replacement/ComplaintReplacementDialog'
import { draftFromLine, emptyDraftLine, linesFromDrafts, ProductLinesEditor, type DraftLine } from '@/components/admin/replacement/ProductLinesEditor'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Combobox, type ComboboxOption } from '@/components/ui/combobox'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'
import { useERP } from '@/lib/erp/provider'
import {
  complaintRef,
  findAlreadyReplaced,
  isReplacementComplaint,
  lineItems,
  replacementForComplaint,
  replacementRef,
  returnProgress,
} from '@/lib/erp/replacementLinks'
import type { DepositStatus, ReplacementRecord } from '@/lib/erp/types'
import { useZoneAccess } from '@/lib/erp/useZoneAccess'
import { formatDate, partyCode, sortByCreatedAtDesc, toArray, userRoleIds } from '@/lib/erp/utils'
import { customerZoneName } from '@/lib/erp/zones'
import { cn } from '@/lib/utils'

export default function ReplacementPage() {
  const { data, currentUser, submitReplacement, reviewReplacement, hasPermission } = useERP()
  const { zones, customers } = useZoneAccess()

  const [customerId, setCustomerId] = useState('')
  const [complaintId, setComplaintId] = useState('')
  const [lines, setLines] = useState<DraftLine[]>(() => [emptyDraftLine()])
  const [problem, setProblem] = useState('')
  const [solution, setSolution] = useState('')
  const [note, setNote] = useState('')
  const [courierName, setCourierName] = useState('')
  const [formVersion, setFormVersion] = useState(0)
  const [preReplacement, setPreReplacement] = useState(false)
  const [viewing, setViewing] = useState<ChainFocus | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null)
  const [statusFilter, setStatusFilter] = useState<DepositStatus | 'all'>('pending')
  const [reviewingId, setReviewingId] = useState<string | null>(null)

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
  const replacements = useMemo(() => sortByCreatedAtDesc(toArray(data?.replacements)), [data?.replacements])
  const returns = useMemo(() => toArray(data?.replacementReturns), [data?.replacementReturns])
  const visibleReplacements = statusFilter === 'all' ? replacements : replacements.filter((item) => item.status === statusFilter)
  const complaints = useMemo(() => sortByCreatedAtDesc(toArray(data?.complaints)), [data?.complaints])

  // Return / replacement complaints that can still get a replacement: not rejected, nothing given yet.
  const openComplaints = useMemo(
    () => complaints.filter((item) => isReplacementComplaint(item) && item.status !== 'rejected' && !replacementForComplaint(item.id, replacements)),
    [complaints, replacements]
  )
  const complaintOptions = useMemo<ComboboxOption[]>(
    () =>
      openComplaints
        .filter((item) => !customerId || item.customerId === customerId)
        .map((item) => ({
          value: item.id,
          label: `${complaintRef(item.id)} · ${item.productName}`,
          sublabel: [item.customerName, formatDate(item.createdAt), item.serialNumber && `SL ${item.serialNumber}`, item.status].filter(Boolean).join(' · '),
        })),
    [openComplaints, customerId]
  )
  const linkedComplaint = complaintId ? data?.complaints[complaintId] ?? null : null
  const productLines = linesFromDrafts(lines, data?.products)
  const duplicate = findAlreadyReplaced(productLines, replacements)
  const today = new Date().toISOString().slice(0, 10)
  const dealerOpenComplaints = customer ? openComplaints.filter((item) => item.customerId === customer.id).length : 0
  const dealerAwaitingReturn = customer
    ? replacements.filter((item) => item.customerId === customer.id && item.status === 'approved' && returnProgress(item, returns).state !== 'returned').length
    : 0

  function linkComplaint(id: string) {
    setComplaintId(id)
    const complaint = id ? data?.complaints[id] : null
    if (!complaint) return
    setCustomerId(complaint.customerId)
    setLines(lineItems(complaint).map(draftFromLine))
    if (complaint.problem) setProblem(complaint.problem)
  }

  // Opened from a complaint's "Give replacement" link: /admin/replacement?complaint=<id>
  const prefilled = useRef(false)
  useEffect(() => {
    if (prefilled.current || !data) return
    const id = new URLSearchParams(window.location.search).get('complaint')
    if (!id) return
    prefilled.current = true
    if (data.complaints[id]) linkComplaint(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data])

  function resetForm() {
    setFormVersion((version) => version + 1)
    setCustomerId('')
    setComplaintId('')
    setLines([emptyDraftLine()])
    setProblem('')
    setSolution('')
    setNote('')
    setCourierName('')
    setPreReplacement(false)
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFeedback(null)

    if (!customer) return setFeedback({ tone: 'error', text: 'Select a dealer.' })
    if (productLines.length === 0) return setFeedback({ tone: 'error', text: 'Select at least one product.' })
    if (productLines.length < lines.length) return setFeedback({ tone: 'error', text: 'Select a product on every line, or remove the empty line.' })
    if (productLines.some((line) => !line.guaranteeDate)) return setFeedback({ tone: 'error', text: 'Enter the guarantee date for every product.' })
    if (!problem.trim()) return setFeedback({ tone: 'error', text: 'Describe the problem.' })
    if (preReplacement && productLines.some((line) => !line.serialNumber)) {
      return setFeedback({ tone: 'error', text: 'Enter the SL No. of every product for a pre-replacement.' })
    }
    if (duplicate) return setFeedback({ tone: 'error', text: duplicate.message })

    setIsSaving(true)
    try {
      await submitReplacement({
        customerId: customer.id,
        items: productLines,
        problem,
        solution,
        note,
        courierName,
        complaintId: linkedComplaint && linkedComplaint.customerId === customer.id ? linkedComplaint.id : undefined,
        preReplacement,
      })
      setFeedback({ tone: 'success', text: `${preReplacement ? 'Pre-replacement' : 'Replacement'} for ${customer.name} sent for approval.` })
      resetForm()
    } catch (error) {
      setFeedback({ tone: 'error', text: error instanceof Error ? error.message : 'Could not submit the replacement.' })
    } finally {
      setIsSaving(false)
    }
  }

  async function handleReview(replacement: ReplacementRecord, decision: 'approve' | 'reject') {
    setReviewingId(replacement.id)
    try {
      await reviewReplacement(replacement.id, decision)
    } catch (error) {
      setFeedback({ tone: 'error', text: error instanceof Error ? error.message : 'Could not review the replacement.' })
    } finally {
      setReviewingId(null)
    }
  }

  return (
    <AdminShell active="Replacement Form">
      <div className="space-y-6">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
          <Card>
            <CardHeader>
              <CardTitle>New replacement</CardTitle>
              <CardDescription>
                Raised by the SR, ideally against the dealer&apos;s complaint. Once an admin approves it, it waits in Replacement Return until the faulty
                products come back.
              </CardDescription>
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
                    onChange={(value) => {
                      setCustomerId(value)
                      if (linkedComplaint && linkedComplaint.customerId !== value) setComplaintId('')
                    }}
                    placeholder="Select dealer"
                    searchPlaceholder="Search name, ID or phone..."
                  />
                </div>
                <div className="space-y-2">
                  <p className="flex items-center gap-1.5 text-sm font-medium">
                    <Link2 className="h-3.5 w-3.5" />
                    Complaint <span className="font-normal text-muted-foreground">(reference)</span>
                  </p>
                  <Combobox
                    options={complaintOptions}
                    value={complaintId}
                    onChange={linkComplaint}
                    placeholder={complaintOptions.length ? 'Select the dealer’s complaint' : 'No open return / replacement complaints'}
                    searchPlaceholder="Search CP no., product, dealer or SL..."
                  />
                  {linkedComplaint ? (
                    <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      <RefChip value={complaintRef(linkedComplaint.id)} />
                      filed {formatDate(linkedComplaint.createdAt)}
                      <StatusPill status={linkedComplaint.status} />
                      <button type="button" className="underline hover:text-foreground" onClick={() => setComplaintId('')}>
                        Unlink
                      </button>
                    </p>
                  ) : (
                    <p className="text-xs text-muted-foreground">Picking a complaint copies its products below.</p>
                  )}
                </div>
                <div className="space-y-2 sm:col-span-2">
                  <p className="text-sm font-medium">
                    Products replaced<span className="ml-0.5 text-rose-500">*</span>
                  </p>
                  <ProductLinesEditor
                    lines={lines}
                    onChange={setLines}
                    productOptions={productOptions}
                    guarantee="required"
                    serialRequired={preReplacement}
                    hint={(line) =>
                      line.guaranteeDate && line.guaranteeDate < today ? (
                        <span className="text-amber-600 dark:text-amber-400">This guarantee date has already passed.</span>
                      ) : null
                    }
                  />
                  {duplicate ? <p className="text-xs text-rose-600 dark:text-rose-400">{duplicate.message}</p> : null}
                </div>
                <label
                  className={cn(
                    'flex cursor-pointer items-start gap-3 rounded-lg border p-3 sm:col-span-2',
                    preReplacement ? 'border-violet-500/50 bg-violet-500/10' : 'border-border'
                  )}
                >
                  <input
                    type="checkbox"
                    className="mt-0.5 h-4 w-4 accent-violet-600"
                    checked={preReplacement}
                    onChange={(event) => setPreReplacement(event.target.checked)}
                  />
                  <span className="space-y-0.5">
                    <span className="flex flex-wrap items-center gap-2 text-sm font-medium">
                      Advance replacement given (faulty product not received yet) <PreReplacementBadge />
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      Tick this when the dealer gets the good product before sending the faulty one back. It stays marked as &quot;not returned&quot; until the
                      return is approved. SL No. is required so the same unit can never be claimed again.
                    </span>
                  </span>
                </label>
                <div className="space-y-2">
                  <p className="text-sm font-medium">
                    Courier <span className="font-normal text-muted-foreground">(optional)</span>
                  </p>
                  <CourierInput key={formVersion} value={courierName} onChange={setCourierName} used={usedCouriers} />
                </div>
                <div className="space-y-2 sm:col-span-2">
                  <p className="text-sm font-medium">
                    Problem<span className="ml-0.5 text-rose-500">*</span>
                  </p>
                  <Textarea value={problem} onChange={(event) => setProblem(event.target.value)} placeholder="What is wrong with the product?" rows={3} required />
                </div>
                <div className="space-y-2 sm:col-span-2">
                  <p className="text-sm font-medium">
                    Solution provided <span className="font-normal text-muted-foreground">(optional)</span>
                  </p>
                  <Textarea
                    value={solution}
                    onChange={(event) => setSolution(event.target.value)}
                    placeholder="What was done for the dealer / client? e.g. replaced with a new unit, repaired, refunded..."
                    rows={2}
                  />
                </div>
                <div className="space-y-2 sm:col-span-2">
                  <p className="text-sm font-medium">
                    Note <span className="font-normal text-muted-foreground">(optional)</span>
                  </p>
                  <Textarea value={note} onChange={(event) => setNote(event.target.value)} rows={2} />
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
                  <RefreshCcw className="h-4 w-4" />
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
                    <div className="flex justify-between gap-2 border-t border-border pt-1.5">
                      <dt className="text-muted-foreground">Open complaints</dt>
                      <dd className="tabular-nums">{dealerOpenComplaints}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">Faulty products still due</dt>
                      <dd className="tabular-nums">{dealerAwaitingReturn} replacement(s)</dd>
                    </div>
                    {productLines.length > 0 ? (
                      <div className="flex justify-between gap-2 border-t border-border pt-1.5">
                        <dt className="text-muted-foreground">Pieces on this form</dt>
                        <dd className="tabular-nums">{productLines.reduce((sum, line) => sum + (line.quantity || 0), 0)}</dd>
                      </div>
                    ) : null}
                  </dl>
                ) : (
                  <p className="text-muted-foreground">Select a dealer or a complaint to see the details.</p>
                )}
              </CardContent>
            </Card>
          </aside>
        </div>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0">
            <CardTitle>Replacements</CardTitle>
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
            {visibleReplacements.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">No replacements here.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Submitted</TableHead>
                    <TableHead>Dealer</TableHead>
                    <TableHead>Products</TableHead>
                    <TableHead>Complaint</TableHead>
                    <TableHead>Courier</TableHead>
                    <TableHead>Problem</TableHead>
                    <TableHead>Submitted by</TableHead>
                    <TableHead>Status</TableHead>
                    {isAdmin ? <TableHead className="text-right">Action</TableHead> : null}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visibleReplacements.map((replacement) => {
                    const progress = replacement.status === 'approved' ? returnProgress(replacement, returns) : null
                    return (
                      <TableRow key={replacement.id} className={cn(replacement.preReplacement && 'bg-violet-500/5')}>
                        <TableCell className="whitespace-nowrap">
                          <span className="block">{formatDate(replacement.createdAt)}</span>
                          <RefChip value={replacementRef(replacement.id)} />
                        </TableCell>
                        <TableCell>
                          <span className="block font-medium">{replacement.customerName}</span>
                          <span className="block text-xs text-muted-foreground">ID {partyCode(data?.customers[replacement.customerId] ?? { id: replacement.customerId })}</span>
                        </TableCell>
                        <TableCell>
                          <ul className="space-y-0.5">
                            {lineItems(replacement).map((line, index) => (
                              <li key={index}>
                                <span className="font-medium">{line.productName}</span>
                                <span className="text-muted-foreground"> ×{line.quantity}</span>
                                {line.serialNumber ? <span className="block text-xs text-muted-foreground">SL {line.serialNumber}</span> : null}
                              </li>
                            ))}
                          </ul>
                          {replacement.preReplacement ? <PreReplacementBadge className="mt-1" /> : null}
                        </TableCell>
                        <TableCell>
                          {replacement.complaintId ? <RefChip value={complaintRef(replacement.complaintId)} /> : <span className="text-xs text-muted-foreground">—</span>}
                          <button
                            type="button"
                            className="mt-1 block text-xs font-medium text-primary underline-offset-2 hover:underline"
                            onClick={() => setViewing({ replacementId: replacement.id })}
                          >
                            Track
                          </button>
                        </TableCell>
                        <TableCell>{replacement.courierName || '—'}</TableCell>
                        <TableCell className="max-w-56 truncate" title={[replacement.problem, replacement.note].filter(Boolean).join(' — ')}>
                          {replacement.problem}
                        </TableCell>
                        <TableCell>{replacement.submittedByName}</TableCell>
                        <TableCell>
                          <div className="flex flex-col items-start gap-1">
                            <StatusPill status={replacement.status} />
                            {progress ? <ReturnStateBadge state={progress.state} /> : null}
                          </div>
                        </TableCell>
                        {isAdmin ? (
                          <TableCell className="text-right">
                            {replacement.status === 'pending' ? (
                              <div className="flex justify-end gap-1.5">
                                <Button size="sm" className="gap-1" disabled={reviewingId === replacement.id} onClick={() => void handleReview(replacement, 'approve')}>
                                  <Check className="h-3.5 w-3.5" />
                                  Approve
                                </Button>
                                <Button size="sm" variant="outline" disabled={reviewingId === replacement.id} onClick={() => void handleReview(replacement, 'reject')}>
                                  Reject
                                </Button>
                              </div>
                            ) : (
                              <span className="text-xs text-muted-foreground">{replacement.reviewedByName ?? ''}</span>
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
