"use client"

import { useMemo, useState, type FormEvent } from 'react'
import { Check, MessageSquareText, Printer } from 'lucide-react'

import { AdminShell } from '@/components/admin/AdminShell'
import { brandedDocument, openPrintWindow } from '@/components/admin/credit-sheet/printSheet'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Combobox, type ComboboxOption } from '@/components/ui/combobox'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'
import { useERP } from '@/lib/erp/provider'
import type { CommentRecord, DepositStatus } from '@/lib/erp/types'
import { useZoneAccess } from '@/lib/erp/useZoneAccess'
import { escapeHtml, formatDate, partyCode, sortByCreatedAtDesc, toArray, userRoleIds } from '@/lib/erp/utils'
import { customerZoneName } from '@/lib/erp/zones'
import { cn } from '@/lib/utils'

const STATUS_STYLES: Record<DepositStatus, string> = {
  pending: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  approved: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  rejected: 'bg-rose-500/15 text-rose-700 dark:text-rose-300',
}

const STATUS_LABELS: Record<DepositStatus, string> = {
  pending: 'Pending',
  approved: 'Authorized',
  rejected: 'Rejected',
}

function Label({ text, optional }: { text: string; optional?: boolean }) {
  return (
    <p className="text-sm font-medium">
      {text}
      {optional ? <span className="ml-1 font-normal text-muted-foreground">(optional)</span> : <span className="ml-0.5 text-rose-500">*</span>}
    </p>
  )
}

export default function CommentPage() {
  const { data, currentUser, submitComment, reviewComment } = useERP()
  const { zones, customers } = useZoneAccess()

  const [customerId, setCustomerId] = useState('')
  const [subject, setSubject] = useState('')
  const [comment, setComment] = useState('')
  const [isSaving, setIsSaving] = useState(false)
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null)
  const [statusFilter, setStatusFilter] = useState<DepositStatus | 'all'>('pending')
  const [reviewingId, setReviewingId] = useState<string | null>(null)

  const isAdmin = currentUser ? userRoleIds(currentUser).includes('admin') : false

  const sortedCustomers = useMemo(() => [...customers].sort((left, right) => left.name.localeCompare(right.name)), [customers])
  const nameOptions = useMemo<ComboboxOption[]>(
    () => sortedCustomers.map((item) => ({ value: item.id, label: item.name, sublabel: `ID ${partyCode(item)} · ${item.phone}` })),
    [sortedCustomers]
  )
  const idOptions = useMemo<ComboboxOption[]>(
    () => sortedCustomers.map((item) => ({ value: item.id, label: partyCode(item), sublabel: `${item.name} · ${item.phone}` })),
    [sortedCustomers]
  )

  const customer = customerId ? data?.customers[customerId] ?? null : null
  const comments = useMemo(() => sortByCreatedAtDesc(toArray(data?.comments)), [data?.comments])
  const visibleComments = statusFilter === 'all' ? comments : comments.filter((item) => item.status === statusFilter)
  const dealerAddress = customer ? [customer.location, customer.thana, customer.district].filter(Boolean).join(', ') : ''

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFeedback(null)

    if (!customer) return setFeedback({ tone: 'error', text: 'Select a dealer.' })
    if (!subject.trim()) return setFeedback({ tone: 'error', text: 'Enter a subject.' })
    if (!comment.trim()) return setFeedback({ tone: 'error', text: 'Write the comment.' })

    setIsSaving(true)
    try {
      await submitComment({ customerId: customer.id, subject, comment })
      setFeedback({ tone: 'success', text: `Comment for ${customer.name} sent for authorization.` })
      setCustomerId('')
      setSubject('')
      setComment('')
    } catch (error) {
      setFeedback({ tone: 'error', text: error instanceof Error ? error.message : 'Could not submit the comment.' })
    } finally {
      setIsSaving(false)
    }
  }

  async function handleReview(item: CommentRecord, decision: 'approve' | 'reject') {
    let note = ''
    if (decision === 'reject') {
      const answer = window.prompt('Reason for rejecting (optional):', '')
      if (answer === null) return
      note = answer
    }
    setReviewingId(item.id)
    try {
      await reviewComment(item.id, decision, note)
    } catch (error) {
      setFeedback({ tone: 'error', text: error instanceof Error ? error.message : 'Could not review the comment.' })
    } finally {
      setReviewingId(null)
    }
  }

  function printComment(item: CommentRecord) {
    const dealer = data?.customers[item.customerId]
    const address = dealer ? [dealer.location, dealer.thana, dealer.district].filter(Boolean).join(', ') : ''
    const row = (label: string, text: string, label2: string, text2: string) =>
      `<tr><td class="label">${escapeHtml(label)}</td><td>${escapeHtml(text)}</td><td class="label">${escapeHtml(label2)}</td><td>${escapeHtml(text2)}</td></tr>`
    const authorization =
      item.status === 'approved'
        ? `Authorized by ${item.reviewedByName ?? ''}${item.reviewedAt ? ` on ${formatDate(item.reviewedAt)}` : ''}`
        : item.status === 'rejected'
          ? `Rejected by ${item.reviewedByName ?? ''}${item.reviewNote ? ` — ${item.reviewNote}` : ''}`
          : 'Pending authorization'

    const body = `
      <p class="section-title">Dealer</p>
      <table class="info">
        ${row('Comment No.', item.commentNo, 'Date', formatDate(item.createdAt))}
        ${row('Dealer', item.customerName, 'Dealer ID', partyCode(dealer ?? { id: item.customerId }))}
        ${row('Phone', dealer?.phone || '—', 'Zone', dealer ? customerZoneName(dealer, zones) : '—')}
        <tr><td class="label">Address</td><td colspan="3">${escapeHtml(address || '—')}</td></tr>
      </table>
      <p class="section-title">Comment</p>
      <table class="info">
        <tr><td class="label">Subject</td><td>${escapeHtml(item.subject)}</td></tr>
        <tr><td class="label">Comment</td><td style="white-space:pre-wrap;height:180px;vertical-align:top">${escapeHtml(item.comment)}</td></tr>
      </table>
      <p class="section-title">Authorization</p>
      <table class="info">
        ${row('Submitted by', item.submittedByName, 'Status', authorization)}
      </table>
      <table style="margin-top:56px;border:0">
        <tr>
          <td style="border:0;border-top:1px solid #111827;text-align:center;width:30%">Prepared by</td>
          <td style="border:0;width:5%"></td>
          <td style="border:0;border-top:1px solid #111827;text-align:center;width:30%">Authorized by</td>
          <td style="border:0;width:5%"></td>
          <td style="border:0;border-top:1px solid #111827;text-align:center;width:30%">Dealer</td>
        </tr>
      </table>
    `
    const html = brandedDocument({ title: `Comment ${item.commentNo}`, heading: 'Comment form', badge: item.commentNo, body })
    if (!openPrintWindow(html)) setFeedback({ tone: 'error', text: 'Allow popups to print the comment.' })
  }

  return (
    <AdminShell active="Comment Form">
      <div className="space-y-6">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
          <Card>
            <CardHeader>
              <CardTitle>New comment</CardTitle>
              <CardDescription>Write a comment for a dealer. An admin authorizes it before it becomes official.</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSubmit} className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label text="Dealer name" />
                  <Combobox options={nameOptions} value={customerId} onChange={setCustomerId} placeholder="Select dealer" searchPlaceholder="Search name or phone..." />
                </div>
                <div className="space-y-2">
                  <Label text="Dealer ID" />
                  <Combobox options={idOptions} value={customerId} onChange={setCustomerId} placeholder="Select ID" searchPlaceholder="Search ID..." />
                </div>
                <div className="space-y-2 sm:col-span-2">
                  <Label text="Subject" />
                  <Input value={subject} onChange={(event) => setSubject(event.target.value)} placeholder="What is this comment about?" required />
                </div>
                <div className="space-y-2 sm:col-span-2">
                  <Label text="Comment" />
                  <Textarea value={comment} onChange={(event) => setComment(event.target.value)} rows={5} required />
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
                  <Button type="submit" disabled={isSaving} className="w-full sm:w-auto">
                    {isSaving ? 'Submitting...' : 'Submit for authorization'}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          <aside className="lg:sticky lg:top-24 lg:self-start">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base">
                  <MessageSquareText className="h-4 w-4" />
                  Dealer
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                {customer ? (
                  <>
                    <div>
                      <p className="font-medium">{customer.name}</p>
                      <p className="text-xs text-muted-foreground">
                        ID {partyCode(customer)} · {customerZoneName(customer, zones)}
                      </p>
                    </div>
                    <dl className="space-y-1.5">
                      <div className="flex justify-between gap-2">
                        <dt className="text-muted-foreground">Phone</dt>
                        <dd>{customer.phone || '—'}</dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="shrink-0 text-muted-foreground">Address</dt>
                        <dd className="text-right">{dealerAddress || '—'}</dd>
                      </div>
                      <div className="flex justify-between gap-2 border-t border-border pt-1.5">
                        <dt className="text-muted-foreground">Pending comments</dt>
                        <dd className="tabular-nums">{comments.filter((item) => item.customerId === customer.id && item.status === 'pending').length}</dd>
                      </div>
                    </dl>
                  </>
                ) : (
                  <p className="text-muted-foreground">Select a dealer to see their details.</p>
                )}
              </CardContent>
            </Card>
          </aside>
        </div>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0">
            <CardTitle>Comments</CardTitle>
            <Select value={statusFilter} onValueChange={(value) => setStatusFilter(value as DepositStatus | 'all')}>
              <SelectTrigger className="w-36">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="pending">Pending</SelectItem>
                <SelectItem value="approved">Authorized</SelectItem>
                <SelectItem value="rejected">Rejected</SelectItem>
                <SelectItem value="all">All</SelectItem>
              </SelectContent>
            </Select>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            {visibleComments.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">No comments here.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>No.</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead>Dealer</TableHead>
                    <TableHead>Subject</TableHead>
                    <TableHead>Comment</TableHead>
                    <TableHead>Submitted by</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visibleComments.map((item) => (
                    <TableRow key={item.id}>
                      <TableCell className="whitespace-nowrap font-medium">{item.commentNo}</TableCell>
                      <TableCell className="whitespace-nowrap">{formatDate(item.createdAt)}</TableCell>
                      <TableCell>
                        <span className="block font-medium">{item.customerName}</span>
                        <span className="block text-xs text-muted-foreground">ID {partyCode(data?.customers[item.customerId] ?? { id: item.customerId })}</span>
                      </TableCell>
                      <TableCell className="max-w-48 truncate" title={item.subject}>
                        {item.subject}
                      </TableCell>
                      <TableCell className="max-w-64 truncate" title={item.comment}>
                        {item.comment}
                      </TableCell>
                      <TableCell>{item.submittedByName}</TableCell>
                      <TableCell>
                        <span className={cn('rounded-full px-2 py-0.5 text-xs font-medium', STATUS_STYLES[item.status])}>{STATUS_LABELS[item.status]}</span>
                        {item.status !== 'pending' && item.reviewedByName ? (
                          <span className="mt-1 block text-xs text-muted-foreground" title={item.reviewNote}>
                            by {item.reviewedByName}
                          </span>
                        ) : null}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1.5">
                          {isAdmin && item.status === 'pending' ? (
                            <>
                              <Button size="sm" className="gap-1" disabled={reviewingId === item.id} onClick={() => void handleReview(item, 'approve')}>
                                <Check className="h-3.5 w-3.5" />
                                Authorize
                              </Button>
                              <Button size="sm" variant="outline" disabled={reviewingId === item.id} onClick={() => void handleReview(item, 'reject')}>
                                Reject
                              </Button>
                            </>
                          ) : null}
                          <Button size="sm" variant="outline" className="gap-1" onClick={() => printComment(item)}>
                            <Printer className="h-3.5 w-3.5" />
                            Print
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>
    </AdminShell>
  )
}
