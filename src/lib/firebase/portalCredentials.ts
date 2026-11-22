import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'

import type { Database } from 'firebase-admin/database'

/**
 * The office keeps a copy of each portal login's current password so staff can copy it for a
 * dealer who forgot it. Firebase Auth only holds a hash, so the copy lives here, encrypted with
 * AES-256-GCM, in its own path that browsers cannot read and that the account list never returns.
 * Every place that sets a portal password (register, staff reset, the dealer's own change) calls
 * `savePortalPassword`, so the office copy always matches the password that signs in.
 */
export const PORTAL_CREDENTIALS_PATH = 'portal/credentials'

type StoredCredential = { iv: string; tag: string; data: string; updatedAt: string }

function secretKey() {
  const secret =
    process.env.PORTAL_PASSWORD_SECRET ||
    process.env.FIREBASE_PRIVATE_KEY ||
    // Emulator runs have no service account; their data is throwaway.
    `emulator:${process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? 'local'}`
  return createHash('sha256').update(`portal-credentials:${secret}`).digest()
}

export async function savePortalPassword(db: Database, accountId: string, password: string) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', secretKey(), iv)
  const data = Buffer.concat([cipher.update(password, 'utf8'), cipher.final()])
  const stored: StoredCredential = {
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
    data: data.toString('base64'),
    updatedAt: new Date().toISOString(),
  }
  await db.ref(`${PORTAL_CREDENTIALS_PATH}/${accountId}`).set(stored)
}

/** The current password, or null when it was set before the office kept a copy (or the key changed). */
export async function readPortalPassword(db: Database, accountId: string) {
  const stored = (await db.ref(`${PORTAL_CREDENTIALS_PATH}/${accountId}`).get()).val() as StoredCredential | null
  if (!stored) return null
  try {
    const decipher = createDecipheriv('aes-256-gcm', secretKey(), Buffer.from(stored.iv, 'base64'))
    decipher.setAuthTag(Buffer.from(stored.tag, 'base64'))
    return Buffer.concat([decipher.update(Buffer.from(stored.data, 'base64')), decipher.final()]).toString('utf8')
  } catch {
    return null
  }
}

export async function removePortalPassword(db: Database, accountId: string) {
  await db.ref(`${PORTAL_CREDENTIALS_PATH}/${accountId}`).remove()
}
