import { NextResponse } from 'next/server'

import type { PortalComplaint } from '@/lib/erp/portal'
import { cleanLines, COMPLAINT_TYPE_LABELS, complaintRef, findAlreadyReplaced, lineItems, summarizeLines } from '@/lib/erp/replacementLinks'
import type { ComplaintRecord, ComplaintType, CustomerRecord, ProductLine, ProductRecord, ReplacementRecord } from '@/lib/erp/types'
import { createId } from '@/lib/erp/utils'
import { loadParty, requirePortalAccount } from '@/lib/firebase/portal'
import { AuthorizationError } from '@/lib/firebase/requireAdmin'

export const runtime = 'nodejs'

function fail(reason: unknown, fallback: string) {
  if (reason instanceof AuthorizationError) {
    return NextResponse.json({ error: reason.message }, { status: reason.status })
  }
  if (reason instanceof Error && reason.name === 'ComplaintInputError') {
    return NextResponse.json({ error: reason.message }, { status: 400 })
  }
  console.error(fallback, reason)
  return NextResponse.json({ error: fallback }, { status: 500 })
}

function invalid(message: string) {
  const error = new Error(message)
  error.name = 'ComplaintInputError'
  return error
}

function text(value: unknown, max: number) {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

/** Complaints are a dealer feature; suppliers have no complaint form. */
async function requireDealer(request: Request) {
  const signedIn = await requirePortalAccount(request)
  if (signedIn.account.partyKind !== 'customer') {
    throw new AuthorizationError('The complaint form is only for dealers.', 403)
  }
  return signedIn
}

function toPortal(complaint: ComplaintRecord): PortalComplaint {
  return {
    id: complaint.id,
    complaintType: complaint.complaintType ?? 'replacement',
    items: lineItems(complaint),
    productName: complaint.productName,
    guaranteeDate: complaint.guaranteeDate,
    serialNumber: complaint.serialNumber,
    problem: complaint.problem,
    endCustomerName: complaint.endCustomerName,
    endCustomerPhone: complaint.endCustomerPhone,
    endCustomerAddress: complaint.endCustomerAddress,
    status: complaint.status,
    createdAt: complaint.createdAt,
    ...(complaint.reviewedAt ? { reviewedAt: complaint.reviewedAt } : {}),
    ...(complaint.replacementStatus ? { replacementStatus: complaint.replacementStatus, preReplacement: Boolean(complaint.preReplacement) } : {}),
  }
}

/** The signed-in dealer's own complaints, newest first, whoever filed them. */
export async function GET(request: Request) {
  try {
    const { db, account } = await requireDealer(request)
    const snapshot = await db.ref('erp/complaints').orderByChild('customerId').equalTo(account.partyId).get()
    const complaints = Object.values((snapshot.val() as Record<string, ComplaintRecord> | null) ?? {})
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
      .map(toPortal)
    return NextResponse.json({ complaints })
  } catch (reason) {
    return fail(reason, 'Unable to load complaints right now.')
  }
}

/**
 * A dealer files a complaint from their portal. It lands in the same CRM complaint list as
 * one filed by staff, pending, and the admins are notified to review it.
 */
export async function POST(request: Request) {
  try {
    const { uid, db, account } = await requireDealer(request)
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>

    const customer = (await loadParty(db, 'customer', account.partyId)) as CustomerRecord | null
    if (!customer) throw invalid('Your dealer record was not found. Please contact the office.')

    const complaintType = text(body.complaintType, 40) as ComplaintType
    if (!COMPLAINT_TYPE_LABELS[complaintType]) throw invalid('Select the complaint type.')

    // One or more products; older portal builds send a single productId instead.
    const rawLines: unknown[] = Array.isArray(body.items) ? body.items.slice(0, 50) : [body]
    const products: Record<string, ProductRecord> = {}
    const typedLines: ProductLine[] = []
    for (const raw of rawLines) {
      const line = (raw ?? {}) as Record<string, unknown>
      const productId = text(line.productId, 200)
      if (productId && !products[productId]) {
        const product = (await db.ref(`erp/products/${productId}`).get()).val() as ProductRecord | null
        if (product) products[productId] = product
      }
      const guaranteeRaw = text(line.guaranteeDate, 40)
      typedLines.push({
        productId,
        productName: '',
        quantity: Number(line.quantity ?? 1),
        serialNumber: text(line.serialNumber, 120),
        guaranteeDate: guaranteeRaw && !Number.isNaN(Date.parse(guaranteeRaw)) ? guaranteeRaw.slice(0, 10) : '',
      })
    }
    let items: ProductLine[]
    try {
      items = cleanLines(typedLines, products)
    } catch (reason) {
      throw invalid(reason instanceof Error ? reason.message : 'Check the products.')
    }

    const problem = text(body.problem, 2000)
    const endCustomerName = text(body.endCustomerName, 200)
    const endCustomerPhone = text(body.endCustomerPhone, 40)
    if (!problem) throw invalid('Describe the problem.')
    if (!endCustomerName || !endCustomerPhone) throw invalid('Enter the customer name and phone number.')

    if (items.some((line) => line.serialNumber)) {
      const replacementsSnapshot = await db.ref('erp/replacements').orderByChild('customerId').equalTo(customer.id).get()
      const replacements = Object.values((replacementsSnapshot.val() as Record<string, ReplacementRecord> | null) ?? {})
      const alreadyReplaced = findAlreadyReplaced(items, replacements)
      if (alreadyReplaced) throw invalid(alreadyReplaced.message)
    }
    const summary = summarizeLines(items)

    const now = new Date().toISOString()
    const complaintId = createId('complaint')
    const submittedByName = `${customer.name} (Dealer portal)`
    const complaint: ComplaintRecord = {
      id: complaintId,
      complaintType,
      items,
      customerId: customer.id,
      customerName: customer.name,
      productId: summary.productId,
      productName: summary.productName,
      guaranteeDate: summary.guaranteeDate,
      serialNumber: summary.serialNumber,
      problem,
      endCustomerName,
      endCustomerPhone,
      endCustomerAddress: text(body.endCustomerAddress, 500),
      status: 'pending',
      submittedById: uid,
      submittedByName,
      source: 'portal',
      createdAt: now,
      updatedAt: now,
    }

    const activityId = createId('activity')
    const notificationId = createId('notification')
    await db.ref('erp').update({
      [`complaints/${complaintId}`]: complaint,
      [`activities/${activityId}`]: {
        id: activityId,
        action: 'complaint_submitted',
        module: 'support',
        message: `${customer.name} submitted complaint ${complaintRef(complaintId)} for ${summary.productName} from the dealer portal.`,
        userId: uid,
        userName: submittedByName,
        createdAt: now,
      },
      [`notifications/${notificationId}`]: {
        id: notificationId,
        title: 'Complaint awaiting approval',
        body: `${customer.name} submitted complaint ${complaintRef(complaintId)} for ${summary.productName} from the dealer portal.`,
        level: 'info',
        read: false,
        createdAt: now,
        roles: ['admin'],
        userIds: null,
      },
    })

    return NextResponse.json({ complaint: toPortal(complaint) })
  } catch (reason) {
    return fail(reason, 'Unable to submit the complaint right now.')
  }
}
