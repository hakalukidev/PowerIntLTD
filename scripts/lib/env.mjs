/** Shared setup for the maintenance scripts: env files and the Firebase Admin service account. */
import { readFileSync } from 'node:fs'

/** Reads KEY=value lines into process.env. Variables already set win; a missing file is fine. */
export function loadEnvFile(file) {
  try {
    for (const rawLine of readFileSync(file, 'utf8').split('\n')) {
      const line = rawLine.trim()
      if (!line || line.startsWith('#')) continue
      const separator = line.indexOf('=')
      if (separator === -1) continue
      const key = line.slice(0, separator).trim()
      const value = line.slice(separator + 1).trim().replace(/^["']|["']$/g, '')
      if (!(key in process.env)) process.env[key] = value
    }
  } catch {
    // Missing env files are fine; the variables may already be set.
  }
}

/** Loads `.env`, then `.env.local`. */
export function loadEnv() {
  loadEnvFile('.env')
  loadEnvFile('.env.local')
}

/** initializeApp options for the service account in the environment. Pass firebase-admin's `cert`. */
export function adminAppOptions(cert) {
  return {
    credential: cert({
      projectId: process.env.FIREBASE_PROJECT_ID,
      clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
      privateKey: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n'),
    }),
    databaseURL: process.env.NEXT_PUBLIC_FIREBASE_DATABASE_URL,
  }
}
