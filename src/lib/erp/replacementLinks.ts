import type { ComplaintRecord, ComplaintType, ProductLine, ReplacementRecord, ReplacementReturnRecord, ReturnComment } from './types'

/**
 * The complaint → replacement → replacement return chain.
 *
 * A complaint of type "Product Return / Replacement" can be linked to one replacement. Once that
 * replacement is approved it waits in the Replacement Return section until the dealer has sent every
 * faulty piece back; each approved return then lands on the Replacement Sheet.
 */

export const COMPLAINT_TYPE_LABELS: Record<ComplaintType, string> = {
  replacement: 'Product Return / Replacement',
  service: 'Service / Repair',
  other: 'Other',
}

export function complaintTypeOf(complaint: Pick<ComplaintRecord, 'complaintType'>): ComplaintType {
  return complaint.complaintType ?? 'replacement'
}

/** Only return / replacement complaints (and older, untyped ones) can get a replacement. */
export function isReplacementComplaint(complaint: Pick<ComplaintRecord, 'complaintType'>) {
  return complaintTypeOf(complaint) === 'replacement'
}

/** Short, stable reference numbers shown on every form so each step can point at the one before it. */
function shortRef(prefix: string, id: string) {
  const tail = id.split('_').pop() ?? id
  return `${prefix}-${tail.slice(-6).toUpperCase()}`
}
export const complaintRef = (id: string) => shortRef('CP', id)
export const replacementRef = (id: string) => shortRef('RP', id)
export const returnRef = (id: string) => shortRef('RR', id)
/** Supplier return sheet lines: `SR` faulty pieces sent to the supplier, `SP` replacement received from them. */
/** Reference of a damage report from the Damage Products section. */
export const damageProductRef = (id: string) => shortRef('DMG', id)

export const supplierReturnRef = (id: string, direction: 'sent' | 'received') => shortRef(direction === 'sent' ? 'SR' : 'SP', id)

type LineSource = {
  items?: ProductLine[]
  productId: string
  productName: string
  quantity?: number
  serialNumber?: string
  guaranteeDate?: string
}

/** The product lines on a record; older single-product records become one line. */
export function lineItems(record: LineSource): ProductLine[] {
  if (record.items && record.items.length > 0) return record.items
  return [
    {
      productId: record.productId,
      productName: record.productName,
      quantity: record.quantity ?? 1,
      serialNumber: record.serialNumber ?? '',
      guaranteeDate: record.guaranteeDate ?? '',
    },
  ]
}

/** Top-level fields written next to `items`, so screens that show one product still read sensibly. */
export function summarizeLines(lines: ProductLine[]) {
  const first = lines[0]
  return {
    productId: first?.productId ?? '',
    productName: lines.map((line) => (line.quantity > 1 ? `${line.productName} ×${line.quantity}` : line.productName)).join(', '),
    quantity: lines.reduce((sum, line) => sum + line.quantity, 0),
    serialNumber: lines
      .map((line) => line.serialNumber?.trim())
      .filter(Boolean)
      .join(', '),
    guaranteeDate: first?.guaranteeDate ?? '',
  }
}

/** Serial numbers are compared without case or surrounding spaces. */
export function normalizeSerial(serial: string | undefined) {
  return (serial ?? '').trim().toUpperCase()
}

function newestFirst<T extends { createdAt: string }>(left: T, right: T) {
  return right.createdAt.localeCompare(left.createdAt)
}

/** The replacement (pending or approved) given against a complaint, if any. Rejected ones don't count. */
export function replacementForComplaint(complaintId: string, replacements: ReplacementRecord[]) {
  return replacements.filter((item) => item.complaintId === complaintId && item.status !== 'rejected').sort(newestFirst)[0] ?? null
}

/**
 * A replacement (pending or approved) already given for this exact product unit, matched by
 * product and serial number. Used to stop the same unit being claimed twice.
 */
export function replacementForSerial(productId: string, serial: string | undefined, replacements: ReplacementRecord[]) {
  const wanted = normalizeSerial(serial)
  if (!wanted) return null
  return (
    replacements
      .filter(
        (item) =>
          item.status !== 'rejected' && lineItems(item).some((line) => line.productId === productId && normalizeSerial(line.serialNumber) === wanted)
      )
      .sort(newestFirst)[0] ?? null
  )
}

/** The first line in `lines` whose unit already has a replacement, with a message saying so. */
export function findAlreadyReplaced(lines: ProductLine[], replacements: ReplacementRecord[]) {
  for (const line of lines) {
    const replacement = replacementForSerial(line.productId, line.serialNumber, replacements)
    if (replacement) {
      const when = new Date(replacement.createdAt).toLocaleDateString('en-GB')
      const kind = replacement.preReplacement ? 'pre-replaced' : 'replaced'
      return {
        line,
        replacement,
        message: `SL ${line.serialNumber?.trim()} of ${line.productName} was already ${kind} (${replacementRef(replacement.id)}) for ${replacement.customerName} on ${when}. It cannot be claimed again.`,
      }
    }
  }
  return null
}

/** The replacement a return line counts against: its own link, else the return's. */
export function lineReplacementId(line: ProductLine, record: Pick<ReplacementReturnRecord, 'replacementId'>) {
  return line.replacementId || record.replacementId || ''
}

/** Every replacement a return touches. */
export function replacementIdsOfReturn(record: ReplacementReturnRecord) {
  return Array.from(new Set(lineItems(record).map((line) => lineReplacementId(line, record)).filter(Boolean)))
}

/** Returns (pending or approved) with at least one line against a replacement, oldest first. */
export function returnsForReplacement(replacementId: string, returns: ReplacementReturnRecord[]) {
  return returns
    .filter((item) => item.status !== 'rejected' && replacementIdsOfReturn(item).includes(replacementId))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
}

export type ReturnProgressLine = {
  productId: string
  productName: string
  replaced: number
  /** Faulty pieces back in, from approved returns. */
  returned: number
  /** Faulty pieces on returns still awaiting approval. */
  pending: number
  /** Pieces nobody has filed a return for yet. */
  outstanding: number
}

export type ReturnState = 'awaiting' | 'partial' | 'returned'

/** Per product: how many faulty pieces of a replacement have come back and how many are still due. */
export function returnProgress(replacement: ReplacementRecord, returns: ReplacementReturnRecord[]) {
  const byProduct = new Map<string, ReturnProgressLine>()
  for (const line of lineItems(replacement)) {
    const current = byProduct.get(line.productId) ?? { productId: line.productId, productName: line.productName, replaced: 0, returned: 0, pending: 0, outstanding: 0 }
    current.replaced += line.quantity
    byProduct.set(line.productId, current)
  }
  for (const item of returnsForReplacement(replacement.id, returns)) {
    for (const line of lineItems(item)) {
      if (lineReplacementId(line, item) !== replacement.id) continue
      const current = byProduct.get(line.productId)
      if (!current) continue
      if (item.status === 'approved') current.returned += line.quantity
      else current.pending += line.quantity
    }
  }
  const lines = Array.from(byProduct.values()).map((line) => ({ ...line, outstanding: Math.max(line.replaced - line.returned - line.pending, 0) }))
  const replaced = lines.reduce((sum, line) => sum + line.replaced, 0)
  const returned = lines.reduce((sum, line) => sum + Math.min(line.returned, line.replaced), 0)
  const outstanding = lines.reduce((sum, line) => sum + line.outstanding, 0)
  const state: ReturnState = returned >= replaced ? 'returned' : returned > 0 ? 'partial' : 'awaiting'
  return { lines, replaced, returned, outstanding, state }
}

export const RETURN_STATE_LABELS: Record<ReturnState, string> = {
  awaiting: 'Faulty product not returned',
  partial: 'Partly returned',
  returned: 'Fully returned',
}

/**
 * Checks and tidies the product lines typed on a form: every line needs a known product and a
 * whole quantity of at least 1. Names are taken from the product list, not from the form.
 */
export function cleanLines(lines: ProductLine[] | undefined, products: Record<string, { id: string; name: string }>, options: { requireGuarantee?: boolean } = {}) {
  const cleaned = (lines ?? []).map((line, index) => {
    const product = products[line.productId]
    if (!product) throw new Error(`Select a product on line ${index + 1}.`)
    const quantity = Math.floor(Number(line.quantity))
    if (!(quantity >= 1)) throw new Error(`Quantity on line ${index + 1} must be at least 1.`)
    const guaranteeDate = (line.guaranteeDate ?? '').trim()
    if (options.requireGuarantee && !guaranteeDate) throw new Error(`Enter the guarantee date for ${product.name}.`)
    const replacementId = (line.replacementId ?? '').trim()
    const comment = (line.comment ?? '').trim().slice(0, 500)
    return {
      productId: product.id,
      productName: product.name,
      quantity,
      serialNumber: (line.serialNumber ?? '').trim(),
      guaranteeDate,
      ...(replacementId ? { replacementId } : {}),
      ...(comment ? { comment } : {}),
    }
  })
  if (cleaned.length === 0) throw new Error('Add at least one product.')
  const seen = new Set<string>()
  for (const line of cleaned) {
    const serial = normalizeSerial(line.serialNumber)
    if (!serial) continue
    const key = `${line.productId}|${serial}`
    if (seen.has(key)) throw new Error(`SL ${line.serialNumber} of ${line.productName} is listed twice.`)
    seen.add(key)
  }
  return cleaned
}

export type PendingReturnable = {
  replacement: ReplacementRecord
  lines: (ReturnProgressLine & { comment?: ReturnComment })[]
  outstanding: number
}

/**
 * Everything a dealer still has to send back: each approved replacement with pieces nobody has
 * filed a return for yet, oldest first, with the product notes kept on it.
 */
export function pendingReturnables(customerId: string, replacements: ReplacementRecord[], returns: ReplacementReturnRecord[]): PendingReturnable[] {
  return replacements
    .filter((item) => item.customerId === customerId && item.status === 'approved')
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map((replacement) => {
      const progress = returnProgress(replacement, returns)
      const lines = progress.lines
        .filter((line) => line.outstanding > 0)
        .map((line) => ({ ...line, comment: replacement.returnComments?.[line.productId] }))
      return { replacement, lines, outstanding: progress.outstanding }
    })
    .filter((group) => group.lines.length > 0)
}
