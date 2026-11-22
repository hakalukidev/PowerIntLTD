import { NextResponse } from 'next/server'

import type { PortalComplaint } from '@/lib/erp/portal'
import type { ComplaintRecord, CustomerRecord, ProductRecord } from '@/lib/erp/types'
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

    const productId = text(body.productId, 200)
    const product = productId ? ((await db.ref(`erp/products/${productId}`).get()).val() as ProductRecord | null) : null
    if (!product) throw invalid('Select a product.')

    const problem = text(body.problem, 2000)
    const endCustomerName = text(body.endCustomerName, 200)
    const endCustomerPhone = text(body.endCustomerPhone, 40)
    if (!problem) throw invalid('Describe the problem.')
    if (!endCustomerName || !endCustomerPhone) throw invalid('Enter the customer name and phone number.')

    const guaranteeRaw = text(body.guaranteeDate, 40)
    const guaranteeDate = guaranteeRaw && !Number.isNaN(Date.parse(guaranteeRaw)) ? new Date(guaranteeRaw).toISOString() : ''

    const now = new Date().toISOString()
    const complaintId = createId('complaint')
    const submittedByName = `${customer.name} (Dealer portal)`
    const complaint: ComplaintRecord = {
      id: complaintId,
      customerId: customer.id,
      customerName: customer.name,
      productId: product.id,
      productName: product.name,
      guaranteeDate,
      serialNumber: text(body.serialNumber, 120),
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
        message: `${customer.name} submitted a complaint for ${product.name} from the dealer portal.`,
        userId: uid,
        userName: submittedByName,
        createdAt: now,
      },
      [`notifications/${notificationId}`]: {
        id: notificationId,
        title: 'Complaint awaiting approval',
        body: `${customer.name} submitted a complaint for ${product.name} from the dealer portal.`,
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
