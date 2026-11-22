import { NextResponse } from 'next/server'

import { AuthorizationError } from '@/lib/firebase/requireAdmin'

/** The caller's sign-in or permission failure as a response, or null for any other error. */
export function authErrorResponse(reason: unknown) {
  return reason instanceof AuthorizationError ? NextResponse.json({ error: reason.message }, { status: reason.status }) : null
}

/** A 400 carrying the error's own message: for routes whose thrown errors are written for the user. */
export function badRequestResponse(reason: unknown, fallback = 'Something went wrong.') {
  return authErrorResponse(reason) ?? NextResponse.json({ error: reason instanceof Error ? reason.message : fallback }, { status: 400 })
}

/** A 500 with a fixed message, logging the real error under `logLabel`. */
export function serverErrorResponse(reason: unknown, message: string, logLabel?: string) {
  const authError = authErrorResponse(reason)
  if (authError) return authError
  if (logLabel) console.error(logLabel, reason)
  return NextResponse.json({ error: message }, { status: 500 })
}
