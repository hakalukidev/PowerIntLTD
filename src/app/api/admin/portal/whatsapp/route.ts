import { NextResponse } from 'next/server'

import { companyInfo } from '@/lib/firebase/portal'
import { AuthorizationError, callerPermissions, requireSignedIn } from '@/lib/firebase/requireAdmin'
import { getWhatsAppStatus, sendWhatsApp } from '@/lib/server/whatsapp'

export const runtime = 'nodejs'

/** Whoever may message dealers or suppliers may see the WhatsApp setup and send a test. */
const NOTIFY_PERMISSIONS = ['credit_sheet.edit', 'suppliers.edit']

function fail(reason: unknown) {
  if (reason instanceof AuthorizationError) {
    return NextResponse.json({ error: reason.message }, { status: reason.status })
  }
  const message = reason instanceof Error ? reason.message : 'Something went wrong.'
  return NextResponse.json({ error: message }, { status: 400 })
}

async function requireNotifier(request: Request) {
  const signedIn = await requireSignedIn(request)
  const permissions = await callerPermissions(signedIn.db, signedIn.caller)
  if (!NOTIFY_PERMISSIONS.some((permission) => permissions.includes(permission))) {
    throw new AuthorizationError('You do not have permission to do that.', 403)
  }
  return signedIn
}

/** The company WhatsApp connection: set up or not, and the number messages go out from. */
export async function GET(request: Request) {
  try {
    await requireNotifier(request)
    return NextResponse.json({ status: await getWhatsAppStatus() })
  } catch (reason) {
    return fail(reason)
  }
}

/** Sends a test message from the company number to check the connection. */
export async function POST(request: Request) {
  try {
    const { db, caller } = await requireNotifier(request)
    const body = (await request.json().catch(() => ({}))) as { phone?: unknown }
    const phone = typeof body.phone === 'string' ? body.phone.trim() : ''
    if (!phone) throw new Error('Enter the WhatsApp number to send the test to.')
    const company = await companyInfo(db)
    const result = await sendWhatsApp(
      phone,
      `Test message - ${company.name}\nWhatsApp is connected. Dealer notifications and payment reminders will come from this number. (Sent by ${caller.name})`
    )
    return NextResponse.json({ result })
  } catch (reason) {
    return fail(reason)
  }
}
