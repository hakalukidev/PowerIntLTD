"use client"

import { Plus, Trash2 } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Combobox, type ComboboxOption } from '@/components/ui/combobox'
import { DateInput } from '@/components/ui/date-input'
import { Input } from '@/components/ui/input'
import type { ProductLine } from '@/lib/erp/types'

/** One product row as typed on a form; quantity stays a string until submit. */
export type DraftLine = {
  key: string
  productId: string
  quantity: string
  serialNumber: string
  guaranteeDate: string
  /** Return lines: the replacement this piece comes back against. */
  replacementId: string
  comment: string
}

let draftCounter = 0
export function emptyDraftLine(partial: Partial<DraftLine> = {}): DraftLine {
  draftCounter += 1
  return { key: `line-${draftCounter}`, productId: '', quantity: '1', serialNumber: '', guaranteeDate: '', replacementId: '', comment: '', ...partial }
}

export function draftFromLine(line: ProductLine): DraftLine {
  return emptyDraftLine({
    productId: line.productId,
    quantity: String(line.quantity),
    serialNumber: line.serialNumber ?? '',
    guaranteeDate: (line.guaranteeDate ?? '').slice(0, 10),
    replacementId: line.replacementId ?? '',
    comment: line.comment ?? '',
  })
}

/** Lines with a product picked, ready for the provider (which re-checks everything). */
export function linesFromDrafts(drafts: DraftLine[], products: Record<string, { name: string }> | undefined): ProductLine[] {
  return drafts
    .filter((draft) => draft.productId)
    .map((draft) => ({
      productId: draft.productId,
      productName: products?.[draft.productId]?.name ?? '',
      quantity: Number(draft.quantity),
      serialNumber: draft.serialNumber.trim(),
      guaranteeDate: draft.guaranteeDate,
      ...(draft.replacementId ? { replacementId: draft.replacementId } : {}),
      ...(draft.comment.trim() ? { comment: draft.comment.trim() } : {}),
    }))
}

/**
 * Edits the product lines of a complaint, replacement or return. A form starts with one line;
 * "Add product" adds more, so the same form handles a single product or many.
 */
export function ProductLinesEditor({
  lines,
  onChange,
  productOptions,
  guarantee = 'hidden',
  serialRequired = false,
  showComment = false,
  badge,
  hint,
}: {
  lines: DraftLine[]
  onChange: (lines: DraftLine[]) => void
  productOptions: ComboboxOption[]
  guarantee?: 'hidden' | 'optional' | 'required'
  serialRequired?: boolean
  /** Adds a short per-product comment box. */
  showComment?: boolean
  /** Shown next to the line's title, e.g. the replacement it belongs to. */
  badge?: (line: DraftLine) => React.ReactNode
  /** Extra text under a line, e.g. how many pieces are still due back. */
  hint?: (line: DraftLine) => React.ReactNode
}) {
  function patch(key: string, change: Partial<DraftLine>) {
    onChange(lines.map((line) => (line.key === key ? { ...line, ...change } : line)))
  }

  return (
    <div className="space-y-3">
      {lines.map((line, index) => (
        <div key={line.key} className="rounded-lg border border-border p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Product {lines.length > 1 ? index + 1 : ''}</p>
              {badge ? badge(line) : null}
            </div>
            {lines.length > 1 ? (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-7 w-7 text-muted-foreground hover:text-rose-600"
                aria-label={`Remove product ${index + 1}`}
                onClick={() => onChange(lines.filter((item) => item.key !== line.key))}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            ) : null}
          </div>
          <div className="grid gap-3 sm:grid-cols-[minmax(0,2fr)_90px]">
            <div className="space-y-1">
              <p className="text-xs font-medium">
                Product name<span className="ml-0.5 text-rose-500">*</span>
              </p>
              <Combobox
                options={productOptions}
                value={line.productId}
                onChange={(value) => patch(line.key, { productId: value })}
                placeholder="Select product"
                searchPlaceholder="Search product..."
              />
            </div>
            <div className="space-y-1">
              <p className="text-xs font-medium">
                Qty<span className="ml-0.5 text-rose-500">*</span>
              </p>
              <Input type="number" min={1} value={line.quantity} onChange={(event) => patch(line.key, { quantity: event.target.value })} />
            </div>
            <div className="space-y-1">
              <p className="text-xs font-medium">
                Product SL No.
                {serialRequired ? <span className="ml-0.5 text-rose-500">*</span> : <span className="ml-1 font-normal text-muted-foreground">(optional)</span>}
              </p>
              <Input value={line.serialNumber} onChange={(event) => patch(line.key, { serialNumber: event.target.value })} placeholder="e.g. SN-123456" />
            </div>
            {guarantee !== 'hidden' ? (
              <div className="space-y-1 sm:col-span-1">
                <p className="text-xs font-medium">
                  Guarantee date
                  {guarantee === 'required' ? <span className="ml-0.5 text-rose-500">*</span> : <span className="ml-1 font-normal text-muted-foreground">(optional)</span>}
                </p>
                <DateInput value={line.guaranteeDate} onChange={(value) => patch(line.key, { guaranteeDate: value })} />
              </div>
            ) : null}
          </div>
          {showComment ? (
            <div className="mt-3 space-y-1">
              <p className="text-xs font-medium">
                Comment <span className="font-normal text-muted-foreground">(optional)</span>
              </p>
              <Input
                value={line.comment}
                onChange={(event) => patch(line.key, { comment: event.target.value })}
                placeholder="Note about this product, e.g. condition, box missing"
                maxLength={500}
              />
            </div>
          ) : null}
          {hint ? <div className="mt-2 text-xs">{hint(line)}</div> : null}
        </div>
      ))}
      <Button type="button" variant="outline" size="sm" className="gap-1.5" onClick={() => onChange([...lines, emptyDraftLine()])}>
        <Plus className="h-3.5 w-3.5" />
        Add product
      </Button>
    </div>
  )
}
