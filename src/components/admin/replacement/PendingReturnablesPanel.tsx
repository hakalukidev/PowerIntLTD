"use client"

import { useState } from 'react'
import { Check, PackageOpen, Plus } from 'lucide-react'

import { PreReplacementBadge, RefChip } from '@/components/admin/replacement/ComplaintReplacementDialog'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Textarea } from '@/components/ui/textarea'
import { replacementRef, type PendingReturnable } from '@/lib/erp/replacementLinks'
import { formatDate } from '@/lib/erp/utils'
import { cn } from '@/lib/utils'

export type PendingPick = { replacementId: string; productId: string; quantity: number; comment: string }

const keyOf = (replacementId: string, productId: string) => `${replacementId}|${productId}`

/**
 * The selected dealer's products still due back, grouped by replacement. Each product shows how
 * many pieces are left, keeps its own comment, and can be dropped into the return form in one click.
 */
export function PendingReturnablesPanel({
  dealerName,
  groups,
  inForm,
  canEdit,
  onAdd,
  onSaveComment,
}: {
  dealerName: string
  groups: PendingReturnable[]
  /** Keys (`replacementId|productId`) already on the return form. */
  inForm: Set<string>
  canEdit: boolean
  onAdd: (picks: PendingPick[]) => void
  onSaveComment: (replacementId: string, productId: string, text: string) => Promise<void>
}) {
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [savingKey, setSavingKey] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const totalPieces = groups.reduce((sum, group) => sum + group.outstanding, 0)
  const textFor = (key: string, saved?: string) => drafts[key] ?? saved ?? ''

  async function save(replacementId: string, productId: string) {
    const key = keyOf(replacementId, productId)
    setSavingKey(key)
    setError(null)
    try {
      await onSaveComment(replacementId, productId, drafts[key] ?? '')
      setDrafts((current) => {
        const next = { ...current }
        delete next[key]
        return next
      })
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not save the comment.')
    } finally {
      setSavingKey(null)
    }
  }

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <PackageOpen className="h-4 w-4" />
          Pending returnable products
        </CardTitle>
        <CardDescription>
          {groups.length === 0
            ? `${dealerName} has nothing left to return.`
            : `${dealerName} still has ${totalPieces} faulty piece${totalPieces === 1 ? '' : 's'} to send back.`}
        </CardDescription>
      </CardHeader>
      {groups.length > 0 ? (
        <CardContent className="space-y-3">
          {error ? <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p> : null}
          {groups.map(({ replacement, lines }) => {
            const missing = lines.filter((line) => !inForm.has(keyOf(replacement.id, line.productId)))
            return (
              <section
                key={replacement.id}
                className={cn('rounded-lg border p-3', replacement.preReplacement ? 'border-violet-500/40 bg-violet-500/5' : 'border-border')}
              >
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <RefChip value={replacementRef(replacement.id)} />
                    <span className="text-[11px] text-muted-foreground">{formatDate(replacement.reviewedAt || replacement.createdAt)}</span>
                    {replacement.preReplacement ? <PreReplacementBadge /> : null}
                  </div>
                  {lines.length > 1 && missing.length > 0 && canEdit ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-7 px-2 text-xs"
                      onClick={() =>
                        onAdd(
                          missing.map((line) => ({
                            replacementId: replacement.id,
                            productId: line.productId,
                            quantity: line.outstanding,
                            comment: textFor(keyOf(replacement.id, line.productId), line.comment?.text),
                          }))
                        )
                      }
                    >
                      Add all
                    </Button>
                  ) : null}
                </div>
                <ul className="space-y-3">
                  {lines.map((line) => {
                    const key = keyOf(replacement.id, line.productId)
                    const added = inForm.has(key)
                    const text = textFor(key, line.comment?.text)
                    const changed = key in drafts && drafts[key] !== (line.comment?.text ?? '')
                    return (
                      <li key={line.productId} className="space-y-1.5 border-t border-border pt-2 first:border-t-0 first:pt-0">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm font-medium leading-tight">{line.productName}</p>
                            <p className="text-xs text-muted-foreground">
                              <span className="font-semibold text-rose-600 tabular-nums dark:text-rose-400">{line.outstanding}</span> of {line.replaced} pcs still to
                              return
                              {line.pending ? ` · ${line.pending} awaiting approval` : ''}
                            </p>
                          </div>
                          {canEdit ? (
                            <Button
                              type="button"
                              size="sm"
                              variant={added ? 'ghost' : 'outline'}
                              className="h-7 shrink-0 gap-1 px-2 text-xs"
                              disabled={added}
                              onClick={() => onAdd([{ replacementId: replacement.id, productId: line.productId, quantity: line.outstanding, comment: text }])}
                            >
                              {added ? <Check className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
                              {added ? 'In form' : 'Add'}
                            </Button>
                          ) : null}
                        </div>
                        <Textarea
                          value={text}
                          onChange={(event) => setDrafts((current) => ({ ...current, [key]: event.target.value }))}
                          placeholder="Comment about this product…"
                          rows={1}
                          maxLength={500}
                          disabled={!canEdit}
                          className="min-h-8 resize-y py-1.5 text-xs"
                          aria-label={`Comment for ${line.productName}`}
                        />
                        <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                          <span className="truncate">{line.comment && !changed ? `${line.comment.byName} · ${formatDate(line.comment.at)}` : ''}</span>
                          {changed ? (
                            <Button
                              type="button"
                              size="sm"
                              className="h-6 px-2 text-[11px]"
                              disabled={savingKey === key}
                              onClick={() => void save(replacement.id, line.productId)}
                            >
                              {savingKey === key ? 'Saving…' : 'Save comment'}
                            </Button>
                          ) : null}
                        </div>
                      </li>
                    )
                  })}
                </ul>
              </section>
            )
          })}
        </CardContent>
      ) : null}
    </Card>
  )
}
