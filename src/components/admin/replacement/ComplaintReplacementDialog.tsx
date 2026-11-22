"use client"

import Link from 'next/link'
import { ArrowDown, CircleCheck } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import {
  COMPLAINT_TYPE_LABELS,
  complaintRef,
  complaintTypeOf,
  isReplacementComplaint,
  lineItems,
  replacementForComplaint,
  replacementRef,
  RETURN_STATE_LABELS,
  returnProgress,
  returnRef,
  returnsForReplacement,
  type ReturnState,
} from '@/lib/erp/replacementLinks'
import type { ComplaintRecord, DepositStatus, ERPData, ProductLine, ReplacementRecord, ReplacementReturnRecord } from '@/lib/erp/types'
import { formatDate, toArray } from '@/lib/erp/utils'
import { cn } from '@/lib/utils'
import { TableZoomArea } from '@/components/ui/table'

export const STATUS_STYLES: Record<DepositStatus, string> = {
  pending: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  approved: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  rejected: 'bg-rose-500/15 text-rose-700 dark:text-rose-300',
}

export function StatusPill({ status }: { status: DepositStatus }) {
  return <span className={cn('rounded-full px-2 py-0.5 text-xs font-medium capitalize', STATUS_STYLES[status])}>{status}</span>
}

/** Marks a replacement given before the dealer sent the faulty product back. */
export function PreReplacementBadge({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-violet-500/15 px-2 py-0.5 text-[11px] font-semibold text-violet-700 dark:text-violet-300',
        className
      )}
      title="Advance replacement: given before the faulty product was returned"
    >
      <CircleCheck className="h-3 w-3" />
      Pre-Replacement
    </span>
  )
}

const RETURN_STATE_STYLES: Record<ReturnState, string> = {
  awaiting: 'bg-rose-500/15 text-rose-700 dark:text-rose-300',
  partial: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  returned: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
}

export function ReturnStateBadge({ state, className }: { state: ReturnState; className?: string }) {
  return (
    <span className={cn('inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium', RETURN_STATE_STYLES[state], className)}>
      {RETURN_STATE_LABELS[state]}
    </span>
  )
}

/** A reference number such as CP-AB12CD, in monospace so it reads as an ID. */
export function RefChip({ value, className }: { value: string; className?: string }) {
  return <span className={cn('whitespace-nowrap rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground', className)}>{value}</span>
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-3 py-1">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className="text-right">{value || '—'}</dd>
    </div>
  )
}

function LinesTable({ lines, extra }: { lines: ProductLine[]; extra?: (line: ProductLine) => React.ReactNode }) {
  return (
    <TableZoomArea>
    <table className="w-full text-sm">
      <thead>
        <tr className="text-left text-xs text-muted-foreground">
          <th className="py-1 font-medium">Product</th>
          <th className="py-1 text-right font-medium">Qty</th>
          <th className="py-1 pl-3 font-medium">SL No.</th>
          {extra ? <th className="py-1 pl-3 text-right font-medium">Returned</th> : null}
        </tr>
      </thead>
      <tbody className="divide-y divide-border">
        {lines.map((line, index) => (
          <tr key={`${line.productId}-${index}`}>
            <td className="py-1.5">
              {line.productName}
              {line.guaranteeDate ? <span className="block text-[11px] text-muted-foreground">Guarantee {formatDate(line.guaranteeDate)}</span> : null}
              {line.replacementId ? <span className="block text-[11px] text-muted-foreground">Against {replacementRef(line.replacementId)}</span> : null}
              {line.comment ? <span className="block text-[11px] italic text-muted-foreground">“{line.comment}”</span> : null}
            </td>
            <td className="py-1.5 text-right tabular-nums">{line.quantity}</td>
            <td className="py-1.5 pl-3 text-muted-foreground">{line.serialNumber || '—'}</td>
            {extra ? <td className="py-1.5 pl-3 text-right tabular-nums">{extra(line)}</td> : null}
          </tr>
        ))}
      </tbody>
    </table>
    </TableZoomArea>
  )
}

function Step({
  title,
  refValue,
  status,
  tone,
  children,
}: {
  title: string
  refValue?: string
  status?: DepositStatus
  tone?: 'violet'
  children: React.ReactNode
}) {
  return (
    <section className={cn('rounded-lg border p-4', tone === 'violet' ? 'border-violet-500/40 bg-violet-500/5' : 'border-border')}>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-semibold">
          {title}
          {refValue ? <RefChip value={refValue} /> : null}
        </h3>
        {status ? <StatusPill status={status} /> : null}
      </div>
      {children}
    </section>
  )
}

function Connector() {
  return (
    <div className="flex justify-center text-muted-foreground">
      <ArrowDown className="h-4 w-4" />
    </div>
  )
}

export type ChainFocus = { complaintId?: string; replacementId?: string; returnId?: string }

/** Finds every record on the chain that `focus` belongs to. */
export function resolveChain(focus: ChainFocus | null, data: Pick<ERPData, 'complaints' | 'replacements' | 'replacementReturns'> | null | undefined) {
  if (!focus || !data) return null
  const replacements = toArray(data.replacements)
  const returns = toArray(data.replacementReturns)
  const ret = focus.returnId ? data.replacementReturns[focus.returnId] ?? null : null
  let replacement: ReplacementRecord | null = focus.replacementId ? data.replacements[focus.replacementId] ?? null : null
  if (!replacement && ret?.replacementId) replacement = data.replacements[ret.replacementId] ?? null
  let complaint: ComplaintRecord | null = focus.complaintId ? data.complaints[focus.complaintId] ?? null : null
  if (!complaint && replacement?.complaintId) complaint = data.complaints[replacement.complaintId] ?? null
  if (!replacement && complaint) replacement = replacementForComplaint(complaint.id, replacements)
  const chainReturns = replacement ? returnsForReplacement(replacement.id, returns) : ret ? [ret] : []
  return { complaint, replacement, returns: chainReturns, allReturns: returns }
}

/**
 * The whole trail for one case: the complaint, the replacement given against it, and every return
 * of the faulty products. Any step may be missing (e.g. a replacement with no complaint).
 */
export function ReplacementChainDialog({
  focus,
  data,
  onOpenChange,
  canCreateReplacement,
  canCreateReturn,
}: {
  focus: ChainFocus | null
  data: Pick<ERPData, 'complaints' | 'replacements' | 'replacementReturns'> | null | undefined
  onOpenChange: (open: boolean) => void
  canCreateReplacement?: boolean
  canCreateReturn?: boolean
}) {
  const chain = resolveChain(focus, data)
  const complaint = chain?.complaint ?? null
  const replacement = chain?.replacement ?? null
  const returns: ReplacementReturnRecord[] = chain?.returns ?? []
  const progress = replacement ? returnProgress(replacement, chain?.allReturns ?? []) : null
  const dealer = complaint?.customerName ?? replacement?.customerName ?? returns[0]?.customerName ?? ''

  return (
    <Dialog open={Boolean(chain)} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            Replacement tracking
            {replacement?.preReplacement ? <PreReplacementBadge /> : null}
          </DialogTitle>
          <DialogDescription>{dealer} · Complaint → Replacement → Return → Replacement sheet</DialogDescription>
        </DialogHeader>

        <div className="space-y-2">
          <Step title="1. Complaint" refValue={complaint ? complaintRef(complaint.id) : undefined} status={complaint?.status}>
            {complaint ? (
              <div className="space-y-2">
                <LinesTable lines={lineItems(complaint)} />
                <dl className="divide-y divide-border border-t border-border text-sm">
                  <Row label="Type" value={COMPLAINT_TYPE_LABELS[complaintTypeOf(complaint)]} />
                  <Row label="Filed" value={formatDate(complaint.createdAt)} />
                  <Row label="Problem" value={complaint.problem} />
                  <Row label="Customer" value={[complaint.endCustomerName, complaint.endCustomerPhone].filter(Boolean).join(' · ')} />
                  <Row label="Submitted by" value={complaint.submittedByName} />
                  {complaint.reviewedByName ? <Row label="Reviewed by" value={complaint.reviewedByName} /> : null}
                </dl>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">Not linked to a complaint.</p>
            )}
          </Step>

          <Connector />

          <Step
            title="2. Replacement"
            refValue={replacement ? replacementRef(replacement.id) : undefined}
            status={replacement?.status}
            tone={replacement?.preReplacement ? 'violet' : undefined}
          >
            {replacement ? (
              <div className="space-y-2">
                <LinesTable
                  lines={lineItems(replacement)}
                  extra={
                    replacement.status === 'approved' && progress
                      ? (line) => {
                          const owed = progress.lines.find((item) => item.productId === line.productId)
                          return owed ? `${owed.returned}/${owed.replaced}` : '—'
                        }
                      : undefined
                  }
                />
                <dl className="divide-y divide-border border-t border-border text-sm">
                  <Row label="Type" value={replacement.preReplacement ? <PreReplacementBadge /> : 'Regular (faulty product received first)'} />
                  <Row label="Submitted" value={formatDate(replacement.createdAt)} />
                  <Row label="Courier" value={replacement.courierName} />
                  <Row label="Problem" value={replacement.problem} />
                  {replacement.solution ? <Row label="Solution" value={replacement.solution} /> : null}
                  <Row label="Note" value={replacement.note} />
                  <Row label="Submitted by" value={replacement.submittedByName} />
                  {replacement.reviewedByName ? <Row label="Reviewed by" value={replacement.reviewedByName} /> : null}
                </dl>
              </div>
            ) : (
              <div className="space-y-3 text-sm text-muted-foreground">
                <p>
                  {complaint && !isReplacementComplaint(complaint)
                    ? 'This complaint is not a product return / replacement complaint.'
                    : 'No replacement has been given against this complaint yet.'}
                </p>
                {complaint && isReplacementComplaint(complaint) && complaint.status !== 'rejected' && canCreateReplacement ? (
                  <Button asChild size="sm">
                    <Link href={`/admin/replacement?complaint=${encodeURIComponent(complaint.id)}`}>Give replacement</Link>
                  </Button>
                ) : null}
              </div>
            )}
          </Step>

          <Connector />

          <Step title="3. Faulty product return">
            {replacement && progress && replacement.status === 'approved' ? (
              <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
                <ReturnStateBadge state={progress.state} />
                <span className="text-muted-foreground">
                  {progress.returned} of {progress.replaced} returned
                  {progress.outstanding > 0 ? ` · ${progress.outstanding} not yet filed` : ''}
                </span>
                {progress.outstanding > 0 && canCreateReturn ? (
                  <Button asChild size="sm" variant="outline" className="ml-auto">
                    <Link href={`/admin/replacement-return?replacement=${encodeURIComponent(replacement.id)}`}>Record return</Link>
                  </Button>
                ) : null}
              </div>
            ) : null}
            {returns.length > 0 ? (
              <ul className="space-y-2">
                {returns.map((item) => (
                  <li key={item.id} className="rounded-md border border-border p-3">
                    <div className="mb-1 flex flex-wrap items-center justify-between gap-2 text-sm">
                      <span className="flex items-center gap-2">
                        <RefChip value={returnRef(item.id)} />
                        {formatDate(item.date)}
                        {item.courierName ? <span className="text-muted-foreground">· {item.courierName}</span> : null}
                      </span>
                      <StatusPill status={item.status} />
                    </div>
                    <LinesTable lines={lineItems(item)} />
                    {item.note ? <p className="mt-1 text-xs text-muted-foreground">{item.note}</p> : null}
                    {item.status === 'approved' ? <p className="mt-1 text-xs text-emerald-700 dark:text-emerald-300">✓ Added to the replacement sheet</p> : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">
                {replacement?.status === 'approved' ? 'No faulty product has come back yet.' : 'Returns start once the replacement is approved.'}
              </p>
            )}
          </Step>
        </div>
      </DialogContent>
    </Dialog>
  )
}
