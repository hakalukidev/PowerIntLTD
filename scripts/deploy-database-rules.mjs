/**
 * Publishes database.rules.json to the Realtime Database using the service
 * account in .env.local, so no interactive `firebase login` is needed.
 *
 *   node scripts/deploy-database-rules.mjs
 */
import { readFileSync } from 'node:fs'
import { cert, initializeApp } from 'firebase-admin/app'
import { adminAppOptions, loadEnvFile } from './lib/env.mjs'

loadEnvFile('.env.local')

const app = initializeApp(adminAppOptions(cert))

const rules = readFileSync('database.rules.json', 'utf8')
JSON.parse(rules) // fail early on a typo rather than shipping broken rules

const { access_token: token } = await app.options.credential.getAccessToken()
const base = process.env.NEXT_PUBLIC_FIREBASE_DATABASE_URL.replace(/\/$/, '')

const response = await fetch(`${base}/.settings/rules.json?access_token=${token}`, {
  method: 'PUT',
  headers: { 'Content-Type': 'application/json' },
  body: rules,
})

const body = await response.text()

if (!response.ok) {
  console.error(`Failed (${response.status}): ${body}`)
  process.exit(1)
}

console.log('Database rules published.')
process.exit(0)
