"use client"

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import {
  PreReplacementBadge,
  RefChip,
  ReturnStateBadge,
  StatusPill,
} from '@/components/admin/replacement/ComplaintReplacementDialog'
import type { ReplacementSheetRow } from '@/lib/erp/ledger'
import {
  COMPLAINT_TYPE_LABELS,
  complaintRef,
  complaintTypeOf,
  lineItems,
  lineReplacementId,
  replacementRef,
  returnProgress,
  returnRef,
  returnsForReplacement,
} from '@/lib/erp/replacementLinks'
import type { ERPData, ProductLine } from '@/lib/erp/types'
import { formatDate, formatDateTime, toArray } from '@/lib/erp/utils'
import { cn } from '@/lib/utils'
import { TableZoomArea } from '@/components/ui/table'

type Data = Pick<ERPData, 'complaints' | 'replacements' | 'replacementReturns'> | null | undefined

function Section({ index, title, children, className }: { index: number; title: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn('rounded-lg border border-border p-4', className)}>
      <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold">
        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary/15 text-[11px] text-primary">{index}</span>
        {title}
      </h3>
      {children}
    </section>
  )
}

function Field({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-3 py-1.5">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className="text-right">{value === '' || value === null || value === undefined ? '—' : value}</dd>
    </div>
  )
}

function TextBlock({ text, empty }: { text?: string; empty: string }) {
  return text?.trim() ? (
    <p className="whitespace-pre-wrap text-sm">{text}</p>
  ) : (
    <p className="text-sm text-muted-foreground">{empty}</p>
  )
}

function ProductTable({ lines, returned }: { lines: ProductLine[]; returned?: (line: ProductLine) => string }) {
  return (
    <TableZoomArea>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-muted-foreground">
            <th className="py-1 font-medium">Faulty product</th>
            <th className="py-1 pl-3 font-medium">Replaced with</th>
            <th className="py-1 pl-3 text-right font-medium">Qty</th>
            <th className="py-1 pl-3 font-medium">SL No.</th>
            <th className="py-1 pl-3 font-medium">Guarantee</th>
            {returned ? <th className="py-1 pl-3 text-right font-medium">Returned</th> : null}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {lines.map((line, index) => (
            <tr key={`${line.productId}-${index}`}>
              <td className="py-1.5">
                {line.productName}
                {line.comment ? <span className="block text-[11px] italic text-muted-foreground">“{line.comment}”</span> : null}
              </td>
              <td className="py-1.5 pl-3 font-medium">New {line.productName}</td>
              <td className="py-1.5 pl-3 text-right tabular-nums">{line.quantity}</td>
              <td className="py-1.5 pl-3 text-muted-foreground">{line.serialNumber || '—'}</td>
              <td className="py-1.5 pl-3 whitespace-nowrap text-muted-foreground">{line.guaranteeDate ? formatDate(line.guaranteeDate) : '—'}</td>
              {returned ? <td className="py-1.5 pl-3 text-right tabular-nums">{returned(line)}</td> : null}
            </tr>
          ))}
        </tbody>
      </table>
    </TableZoomArea>
  )
}

/** Everything about one replacement sheet line: products, problem, solution, quantities and notes. */
export function ReplacementSheetDetailsDialog({ row, data, onOpenChange }: { row: ReplacementSheetRow | null; data: Data; onOpenChange: (open: boolean) => void }) {
  const ret = row?.type === 'return' ? data?.replacementReturns[row.recordId] ?? null : null
  const replacementId = row?.type === 'replacement' ? row.recordId : ret ? lineItems(ret).map((line) => lineReplacementId(line, ret)).find(Boolean) ?? '' : ''
  const replacement = replacementId ? data?.replacements[replacementId] ?? null : null
  const complaint = replacement?.complaintId ? data?.complaints[replacement.complaintId] ?? null : null
  const allReturns = toArray(data?.replacementReturns)
  const progress = replacement && replacement.status === 'approved' ? returnProgress(replacement, allReturns) : null
  const relatedReturns = replacement ? returnsForReplacement(replacement.id, allReturns) : ret ? [ret] : []
  const returnComments = Object.entries(replacement?.returnComments ?? {})

  const lines = replacement ? lineItems(replacement) : ret ? lineItems(ret) : []
  const totalQty = lines.reduce((sum, line) => sum + line.quantity, 0)
  const solution = replacement?.solution?.trim()
    ? replacement.solution
    : replacement
      ? `Faulty product replaced with ${totalQty} new piece${totalQty === 1 ? '' : 's'}${replacement.preReplacement ? ' in advance (pre-replacement), before the faulty product came back' : ''}.`
      : ''

  return (
    <Dialog open={Boolean(row)} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            Replacement details
            {row ? <RefChip value={row.ref} /> : null}
            {replacement?.preReplacement ? <PreReplacementBadge /> : null}
          </DialogTitle>
          <DialogDescription>
            {row?.customerName}
            {row ? ` · ${row.type === 'return' ? 'Faulty product returned' : 'Replacement given'} on ${formatDate(row.date)}` : ''}
          </DialogDescription>
        </DialogHeader>

        {row ? (
          <div className="space-y-3">
            {ret ? (
              <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/5 p-3 text-sm">
                <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                  <span className="flex items-center gap-2 font-medium">
                    Return <RefChip value={returnRef(ret.id)} />
                  </span>
                  <StatusPill status={ret.status} />
                </div>
                <p className="text-muted-foreground">
                  {lineItems(ret)
                    .map((line) => `${line.quantity} × ${line.productName}${line.serialNumber ? ` (SL ${line.serialNumber})` : ''}`)
                    .join(', ')}{' '}
                  came back on {formatDate(ret.date)}
                  {ret.courierName ? ` via ${ret.courierName}` : ''}.
                </p>
              </div>
            ) : null}

            <Section index={1} title="Replacement product details">
              {lines.length > 0 ? (
                <ProductTable
                  lines={lines}
                  returned={
                    progress
                      ? (line) => {
                          const owed = progress.lines.find((item) => item.productId === line.productId)
                          return owed ? `${owed.returned}/${owed.replaced}` : '—'
                        }
                      : undefined
                  }
                />
              ) : (
                <p className="text-sm text-muted-foreground">No product lines.</p>
              )}
            </Section>

            <Section index={2} title="Problem details">
              <TextBlock text={replacement?.problem || complaint?.problem || row.problem} empty="No problem was recorded." />
              {complaint ? (
                <dl className="mt-2 divide-y divide-border border-t border-border text-sm">
                  <Field label="Complaint" value={<RefChip value={complaintRef(complaint.id)} />} />
                  <Field label="Complaint type" value={COMPLAINT_TYPE_LABELS[complaintTypeOf(complaint)]} />
                  <Field label="Filed on" value={formatDate(complaint.createdAt)} />
                  {complaint.problem && complaint.problem !== replacement?.problem ? <Field label="Complaint says" value={complaint.problem} /> : null}
                  <Field label="End customer" value={[complaint.endCustomerName, complaint.endCustomerPhone].filter(Boolean).join(' · ')} />
                  {complaint.endCustomerAddress ? <Field label="Address" value={complaint.endCustomerAddress} /> : null}
                </dl>
              ) : null}
            </Section>

            <Section index={3} title="Solution provided">
              <TextBlock text={solution} empty="No solution recorded." />
              {replacement && !replacement.solution?.trim() ? (
                <p className="mt-1 text-[11px] text-muted-foreground">Summary from the replacement record (no solution was written on the form).</p>
              ) : null}
            </Section>

            <Section index={4} title="Replacement information">
              <dl className="divide-y divide-border text-sm">
                <Field label="Replacement" value={replacement ? <RefChip value={replacementRef(replacement.id)} /> : 'Not linked'} />
                <Field label="Dealer" value={replacement?.customerName ?? row.customerName} />
                <Field label="Quantity" value={replacement ? totalQty : row.qty} />
                <Field label="Type" value={replacement ? (replacement.preReplacement ? <PreReplacementBadge /> : 'Regular (faulty product received first)') : '—'} />
                <Field label="Submitted" value={replacement ? formatDateTime(replacement.createdAt) : ''} />
                <Field label="Approved" value={replacement?.reviewedAt ? formatDateTime(replacement.reviewedAt) : ''} />
                <Field label="Status" value={replacement ? <StatusPill status={replacement.status} /> : ''} />
                <Field label="Courier" value={replacement?.courierName || row.courierName} />
                <Field label="Submitted by" value={replacement?.submittedByName} />
                <Field label="Approved by" value={replacement?.reviewedByName} />
                {progress ? (
                  <Field
                    label="Faulty pieces returned"
                    value={
                      <span className="inline-flex items-center gap-2">
                        {progress.returned}/{progress.replaced}
                        <ReturnStateBadge state={progress.state} />
                      </span>
                    }
                  />
                ) : null}
                <Field label="Dealer still owes (sheet)" value={row.nowReturnable} />
              </dl>
              {relatedReturns.length > 0 ? (
                <div className="mt-3 space-y-1">
                  <p className="text-xs font-medium text-muted-foreground">Returns against this replacement</p>
                  <ul className="space-y-1 text-sm">
                    {relatedReturns.map((item) => (
                      <li key={item.id} className="flex flex-wrap items-center gap-2">
                        <RefChip value={returnRef(item.id)} />
                        <span>{formatDate(item.date)}</span>
                        <span className="text-muted-foreground">
                          {lineItems(item)
                            .filter((line) => !replacement || lineReplacementId(line, item) === replacement.id)
                            .reduce((sum, line) => sum + line.quantity, 0)}{' '}
                          pcs{item.courierName ? ` · ${item.courierName}` : ''}
                        </span>
                        <StatusPill status={item.status} />
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </Section>

            <Section index={5} title="Additional notes">
              {replacement?.note?.trim() || ret?.note?.trim() || returnComments.length > 0 ? (
                <div className="space-y-2 text-sm">
                  {replacement?.note?.trim() ? (
                    <div>
                      <p className="text-xs text-muted-foreground">Replacement note</p>
                      <p className="whitespace-pre-wrap">{replacement.note}</p>
                    </div>
                  ) : null}
                  {ret?.note?.trim() ? (
                    <div>
                      <p className="text-xs text-muted-foreground">Return note</p>
                      <p className="whitespace-pre-wrap">{ret.note}</p>
                    </div>
                  ) : null}
                  {returnComments.map(([productId, comment]) => (
                    <div key={productId}>
                      <p className="text-xs text-muted-foreground">
                        {lines.find((line) => line.productId === productId)?.productName ?? 'Product'} · {comment.byName} · {formatDate(comment.at)}
                      </p>
                      <p className="whitespace-pre-wrap">{comment.text}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">No additional notes.</p>
              )}
            </Section>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}
